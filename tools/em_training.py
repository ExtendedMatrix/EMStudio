"""MICRO-PT61 (E.D., 18 Dec 2026) · THE TRAINING OF EMSTUDIO, THE BRIDGE'S HALF.

The lessons are data (em-academy ``training/``: a ``percorso.yaml``, one folder
per lesson with its ``lezione.yaml``, ``partenza.em.json``, ``immagini/``),
packed into one ``.emtraining`` zip. EMStudio's engine is written once; the
bridge does two things for it, and only these:

* :func:`read_package` — the zip (from the page's bytes, or fetched from an
  address by :func:`fetch_package`) read into JSON: the manifest, the
  percorso, each lesson with its starting graph and its images as data URLs.
  The page has no YAML and no zip reader, and does not need one.
* :func:`check` — the SEVEN CONDITIONS of the specification (§5) asked of
  s3Dgraphy on the graph the student is drawing: ``nodo``, ``arco`` (read in
  s3Dgraphy's canonical form — ``is_before`` is ``is_after`` with the ends
  swapped, a symmetric edge holds both ways: the connections datamodel's
  ``get_connections_datamodel``), ``arco_assente``, ``in_epoca`` (the birth
  epoch, ``unit_life``), ``vive_in`` (``unit_life.lives_in``, the rule of the
  continuity node), ``catena`` (property → combiner? → extractor → document,
  each step an edge the datamodel reads canonically) and ``selezione``.

s3Dgraphy says whether a condition is TRUE; the words said to the student
(«bravo», «correggi») are the lesson's, in the page's language. Nothing here
writes the graph.
"""
from __future__ import annotations

import base64
import io
import json
import mimetypes
import posixpath
import re
import zipfile
from typing import Any, Dict, Iterable, List, Optional, Tuple

#: the seven conditions the engine knows (specification §5); a lesson that
#: names another is refused when the package is read, not at the student's
#: first gesture
CONDITIONS = ("nodo", "arco", "arco_assente", "in_epoca", "vive_in", "catena", "selezione")
#: the three kinds of step (specification §4)
STEP_KINDS = ("gesto", "rappresenta", "domanda")

MAX_PACKAGE = 64 * 1024 * 1024
MAX_IMAGE = 12 * 1024 * 1024
IMAGE_EXT = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"}


# ── YAML ─────────────────────────────────────────────────────────────────────
#
# PyYAML when this Python has it (the desktop's sidecar does: build-bridge.sh
# requires it); otherwise the small reader below, enough for the lessons'
# YAML — block mappings and sequences, flow mappings and sequences on one or
# more lines, plain and quoted scalars, ``|`` and ``>`` blocks, comments. A
# construct it does not know is an error with its line, never a guess.

class YamlError(ValueError):
    pass


def load_yaml(text: str) -> Any:
    try:
        import yaml  # type: ignore
    except Exception:  # pragma: no cover — depends on the machine
        return MiniYaml(text).load()
    return yaml.safe_load(text)


_INT = re.compile(r"^[-+]?\d+$")
_FLOAT = re.compile(r"^[-+]?(\d+\.\d*|\.\d+|\d+)([eE][-+]?\d+)?$")


def _plain(s: str) -> Any:
    v = s.strip()
    if v in ("", "~", "null", "Null", "NULL"):
        return None
    if v in ("true", "True", "TRUE"):
        return True
    if v in ("false", "False", "FALSE"):
        return False
    if _INT.match(v):
        return int(v)
    if _FLOAT.match(v) and any(c.isdigit() for c in v):
        return float(v)
    return v


def _strip_comment(line: str) -> str:
    """The line without its ``# comment`` (a ``#`` at the start or after a
    blank, outside quotes)."""
    q = None
    for i, c in enumerate(line):
        if q:
            if c == q:
                # '' inside single quotes is an escaped quote
                if q == "'" and i + 1 < len(line) and line[i + 1] == "'":
                    continue
                q = None
            elif c == "\\" and q == '"':
                continue
        elif c in ("'", '"'):
            # a quote opens a scalar only at its start (after a blank, [ { , : -)
            prev = line[:i].rstrip()[-1:] if line[:i].strip() else ""
            if not line[:i].strip() or prev in ("[", "{", ",", ":", "-") or line[i - 1] in " \t":
                q = c
        elif c == "#" and (i == 0 or line[i - 1] in " \t"):
            return line[:i].rstrip()
    return line.rstrip()


class _Flow:
    """A flow collection (``{…}`` / ``[…]``) or a quoted scalar, char by char."""

    def __init__(self, text: str, line: int):
        self.s, self.i, self.line = text, 0, line

    def err(self, msg: str) -> YamlError:
        return YamlError(f"line {self.line}: {msg} (near «{self.s[max(0, self.i - 12):self.i + 12]}»)")

    def ws(self) -> None:
        while self.i < len(self.s) and self.s[self.i] in " \t\n\r":
            self.i += 1

    def value(self, stops: str) -> Any:
        self.ws()
        if self.i >= len(self.s):
            return None
        c = self.s[self.i]
        if c == "{":
            return self.mapping()
        if c == "[":
            return self.sequence()
        if c in ("'", '"'):
            return self.quoted()
        start = self.i
        while self.i < len(self.s):
            c = self.s[self.i]
            if c == ":":
                # a colon ends a key only before a blank or the end of the
                # value: «palette:US» is one plain scalar
                if ":" in stops and (self.i + 1 >= len(self.s) or self.s[self.i + 1] in " \n,]}"):
                    break
            elif c in stops:
                break
            self.i += 1
        return _plain(self.s[start:self.i])

    def quoted(self) -> str:
        q = self.s[self.i]
        self.i += 1
        out = []
        while True:
            if self.i >= len(self.s):
                raise self.err("a quoted text is not closed")
            c = self.s[self.i]
            if q == "'" and c == "'":
                if self.s[self.i + 1:self.i + 2] == "'":
                    out.append("'")
                    self.i += 2
                    continue
                self.i += 1
                return "".join(out)
            if q == '"' and c == '"':
                self.i += 1
                return "".join(out)
            if q == '"' and c == "\\":
                n = self.s[self.i + 1:self.i + 2]
                if n == "u":
                    out.append(chr(int(self.s[self.i + 2:self.i + 6], 16)))
                    self.i += 6
                    continue
                out.append({"n": "\n", "t": "\t", '"': '"', "\\": "\\", "/": "/", "0": "\0"}.get(n, n))
                self.i += 2
                continue
            if c == "\n":
                # a folded line inside quotes: one space
                out.append(" ")
                self.i += 1
                self.ws()
                continue
            out.append(c)
            self.i += 1

    def mapping(self) -> Dict[str, Any]:
        self.i += 1
        out: Dict[str, Any] = {}
        while True:
            self.ws()
            if self.i >= len(self.s):
                raise self.err("a { is not closed")
            if self.s[self.i] == "}":
                self.i += 1
                return out
            key = self.value(":,}")
            self.ws()
            if self.i < len(self.s) and self.s[self.i] == ":":
                self.i += 1
                val = self.value(",}")
            else:
                val = None
            out[str(key)] = val
            self.ws()
            if self.i < len(self.s) and self.s[self.i] == ",":
                self.i += 1

    def sequence(self) -> List[Any]:
        self.i += 1
        out: List[Any] = []
        while True:
            self.ws()
            if self.i >= len(self.s):
                raise self.err("a [ is not closed")
            if self.s[self.i] == "]":
                self.i += 1
                return out
            start = self.i
            val = self.value(":,]")
            self.ws()
            # a single-pair mapping inside a sequence: [a: 1, b]
            if self.i < len(self.s) and self.s[self.i] == ":" and not isinstance(val, (dict, list)):
                self.i += 1
                val = {str(val): self.value(",]")}
            out.append(val)
            self.ws()
            if self.i < len(self.s) and self.s[self.i] == ",":
                self.i += 1
            elif self.i == start:
                raise self.err("unexpected character")


def _balanced(text: str) -> bool:
    depth, q = 0, None
    i = 0
    while i < len(text):
        c = text[i]
        if q:
            if c == "\\" and q == '"':
                i += 2
                continue
            if c == q:
                q = None
        elif c in "'\"":
            q = c
        elif c in "[{":
            depth += 1
        elif c in "]}":
            depth -= 1
        i += 1
    return depth <= 0 and q is None


class MiniYaml:
    def __init__(self, text: str):
        self.rows: List[Tuple[int, str, int]] = []   # (indent, content, line number)
        self.raw = text.replace("\r\n", "\n").replace("\t", "  ").split("\n")
        for n, line in enumerate(self.raw, 1):
            if line.strip() in ("---", "..."):
                continue
            body = _strip_comment(line)
            if not body.strip():
                continue
            self.rows.append((len(body) - len(body.lstrip(" ")), body.strip(), n))
        self.k = 0

    def load(self) -> Any:
        if not self.rows:
            return None
        v = self.block(self.rows[0][0])
        if self.k < len(self.rows):
            raise YamlError(f"line {self.rows[self.k][2]}: unexpected indentation")
        return v

    def block(self, indent: int) -> Any:
        ind, content, _ = self.rows[self.k]
        if content.startswith("- ") or content == "-":
            return self.seq(indent)
        if self._key(content) is None:
            # a bare scalar or a flow collection standing alone
            self.k += 1
            return self.scalar_or_flow(content, self.rows[self.k - 1][2])
        return self.map(indent)

    def _key(self, content: str) -> Optional[Tuple[str, str]]:
        if content[:1] in ("'", '"'):
            f = _Flow(content, 0)
            try:
                key = f.quoted()
            except YamlError:
                return None
            rest = content[f.i:]
            if rest.startswith(":") and (len(rest) == 1 or rest[1] == " "):
                return key, rest[1:].strip()
            return None
        if content[:1] in ("[", "{"):
            return None
        m = re.match(r"^([^:#]+?|[^:#]*:[^ ][^:]*?):(?: (.*)|$)", content)
        if not m:
            return None
        return m.group(1).strip(), (m.group(2) or "").strip()

    def map(self, indent: int) -> Dict[str, Any]:
        out: Dict[str, Any] = {}
        while self.k < len(self.rows):
            ind, content, line = self.rows[self.k]
            if ind < indent:
                break
            if ind > indent:
                raise YamlError(f"line {line}: unexpected indentation")
            kv = self._key(content)
            if kv is None:
                raise YamlError(f"line {line}: a «key: value» was expected")
            key, rest = kv
            self.k += 1
            out[key] = self.after_key(rest, indent, line)
        return out

    def after_key(self, rest: str, indent: int, line: int) -> Any:
        if rest in ("|", ">", "|-", ">-", "|+", ">+"):
            return self.block_scalar(rest, indent)
        if rest:
            return self.scalar_or_flow(rest, line)
        if self.k < len(self.rows):
            nind, ncontent, _ = self.rows[self.k]
            if nind > indent:
                return self.block(nind)
            # «key:» followed by a sequence at the same indentation
            if nind == indent and (ncontent.startswith("- ") or ncontent == "-"):
                return self.seq(indent)
        return None

    def seq(self, indent: int) -> List[Any]:
        out: List[Any] = []
        while self.k < len(self.rows):
            ind, content, line = self.rows[self.k]
            if ind != indent or not (content.startswith("- ") or content == "-"):
                if ind > indent:
                    raise YamlError(f"line {line}: unexpected indentation")
                break
            item = content[1:].strip()
            self.k += 1
            if not item:
                if self.k < len(self.rows) and self.rows[self.k][0] > indent:
                    out.append(self.block(self.rows[self.k][0]))
                else:
                    out.append(None)
                continue
            kv = self._key(item) if item[:1] not in ("[", "{") else None
            if kv is not None:
                # «- key: value» opens a mapping whose other keys sit under it
                sub_indent = indent + 2 + (len(content[1:]) - len(content[1:].lstrip(" ")) - 1)
                key, rest = kv
                m: Dict[str, Any] = {key: self.after_key(rest, sub_indent, line)}
                if self.k < len(self.rows) and self.rows[self.k][0] == sub_indent and self._key(self.rows[self.k][1]):
                    m.update(self.map(sub_indent))
                out.append(m)
            else:
                out.append(self.scalar_or_flow(item, line))
        return out

    def scalar_or_flow(self, text: str, line: int) -> Any:
        if text[:1] in ("[", "{", "'", '"'):
            # a flow collection may go on over the next lines
            while not _balanced(text) and self.k < len(self.rows):
                text += "\n" + self.rows[self.k][1]
                self.k += 1
            f = _Flow(text, line)
            v = f.value(",]}")
            f.ws()
            if f.i < len(f.s):
                raise YamlError(f"line {line}: something after a closed value: «{f.s[f.i:f.i + 20]}»")
            return v
        return _plain(text)

    def block_scalar(self, style: str, indent: int) -> str:
        # the raw lines under the key, as written (comments are text here)
        start_line = self.rows[self.k - 1][2]
        lines: List[str] = []
        n = start_line
        block_ind = None
        while n < len(self.raw):
            ln = self.raw[n]
            if ln.strip() == "":
                lines.append("")
                n += 1
                continue
            li = len(ln) - len(ln.lstrip(" "))
            if li <= indent:
                break
            if block_ind is None:
                block_ind = li
            lines.append(ln[block_ind:])
            n += 1
        while self.k < len(self.rows) and self.rows[self.k][2] <= n:
            self.k += 1
        while lines and lines[-1] == "":
            lines.pop()
        if style.startswith(">"):
            text = re.sub(r"(?<!\n)\n(?!\n)", " ", "\n".join(lines))
        else:
            text = "\n".join(lines)
        return text if style.endswith("-") else text + "\n"


# ── the package ──────────────────────────────────────────────────────────────

class PackageError(ValueError):
    pass


def _text(z: zipfile.ZipFile, name: str) -> str:
    return z.read(name).decode("utf-8-sig")


def _yaml_or_json(z: zipfile.ZipFile, base: str) -> Tuple[Optional[str], Any]:
    for ext in (".yaml", ".yml", ".json"):
        n = base + ext
        if n in z.namelist():
            t = _text(z, n)
            try:
                return n, (json.loads(t) if ext == ".json" else load_yaml(t))
            except (YamlError, ValueError) as exc:
                raise PackageError(f"{n}: {exc}") from exc
    return None, None


def _lang_text(v: Any) -> bool:
    return isinstance(v, str) or (isinstance(v, dict) and any(isinstance(v.get(k), str) for k in ("it", "en")))


def lesson_problems(lesson: Dict[str, Any], where: str) -> List[str]:
    """What makes a lesson unreadable by the engine: a step kind or a
    condition it does not know, a step with nothing to check."""
    out: List[str] = []
    passi = lesson.get("passi")
    if not isinstance(passi, list) or not passi:
        return [f"{where}: no «passi»"]
    for i, p in enumerate(passi, 1):
        if not isinstance(p, dict):
            out.append(f"{where}, step {i}: not a mapping")
            continue
        if p.get("tipo") not in STEP_KINDS:
            out.append(f"{where}, step {i}: tipo «{p.get('tipo')}» is not one of {', '.join(STEP_KINDS)}")
        if not _lang_text(p.get("testo")):
            out.append(f"{where}, step {i}: no «testo»")
        ver = p.get("verifica")
        if not isinstance(ver, list) or not ver:
            out.append(f"{where}, step {i}: no «verifica»")
            continue
        for c in ver:
            kind = next(iter(c), None) if isinstance(c, dict) and len(c) == 1 else None
            if kind not in CONDITIONS:
                out.append(f"{where}, step {i}: condition {json.dumps(c, ensure_ascii=False)} is not one of {', '.join(CONDITIONS)}")
    return out


def read_package(data: bytes) -> Dict[str, Any]:
    """The ``.emtraining`` zip as the page wants it. Raises PackageError."""
    if len(data) > MAX_PACKAGE:
        raise PackageError("over 64 MB: not a training package")
    try:
        z = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile as exc:
        raise PackageError("not a zip (.emtraining is a zip)") from exc
    names = [n for n in z.namelist() if not n.endswith("/") and "__MACOSX" not in n]
    # a package zipped with its folder: one common top folder is stripped
    root = ""
    if names and "percorso.yaml" not in names and "percorso.yml" not in names and "percorso.json" not in names:
        tops = {n.split("/", 1)[0] for n in names if "/" in n}
        if len(tops) == 1:
            root = tops.pop() + "/"
    for n in names:
        if n.startswith("/") or ".." in n.split("/"):
            raise PackageError(f"a name that leaves the package: {n}")
    pname, percorso = _yaml_or_json(z, root + "percorso")
    if not isinstance(percorso, dict):
        raise PackageError("no percorso.yaml in the package")
    _, manifest = _yaml_or_json(z, root + "manifest")
    manifest = manifest if isinstance(manifest, dict) else {}
    ids = percorso.get("lezioni")
    if not isinstance(ids, list) or not ids:
        raise PackageError(f"{pname}: no «lezioni»")
    problems: List[str] = []
    lessons: List[Dict[str, Any]] = []
    for lid in ids:
        lid = str(lid)
        base = next((b for b in (f"{root}lezioni/{lid}/", f"{root}{lid}/") if any(n.startswith(b) for n in names)), None)
        if base is None:
            problems.append(f"lesson {lid}: no folder lezioni/{lid}/")
            continue
        lname, lesson = _yaml_or_json(z, base + "lezione")
        if not isinstance(lesson, dict):
            problems.append(f"lesson {lid}: no lezione.yaml")
            continue
        problems += lesson_problems(lesson, lname or lid)
        start = None
        if base + "partenza.em.json" in names:
            try:
                start = json.loads(_text(z, base + "partenza.em.json"))
            except ValueError as exc:
                problems.append(f"lesson {lid}: partenza.em.json is not JSON ({exc})")
        images: Dict[str, str] = {}
        for n in names:
            if not n.startswith(base + "immagini/"):
                continue
            ext = posixpath.splitext(n)[1].lower()
            if ext not in IMAGE_EXT:
                continue
            info = z.getinfo(n)
            if info.file_size > MAX_IMAGE:
                problems.append(f"lesson {lid}: {n[len(base):]} over 12 MB, left out")
                continue
            mime = mimetypes.guess_type(n)[0] or ("image/svg+xml" if ext == ".svg" else "application/octet-stream")
            images[n[len(base):]] = f"data:{mime};base64," + base64.b64encode(z.read(n)).decode("ascii")
        lessons.append({"id": lid, "lezione": lesson, "partenza": start, "immagini": images,
                        # the solution travels in the package (specification §11): the
                        # engine does not read it today, it only says it is there
                        "soluzione": (base + "soluzione.em.json") in names})
    if problems:
        raise PackageError("; ".join(problems))
    return {"ok": True, "manifest": manifest, "percorso": percorso, "lezioni": lessons}


def fetch_package(url: str, opener=None) -> bytes:
    """The package at an address (a release of the repository, a static page):
    http(s) only, at most 64 MB."""
    import urllib.request
    if not re.match(r"^https?://", url or "", re.I):
        raise PackageError("an address http:// or https:// is wanted")
    req = urllib.request.Request(url, headers={"User-Agent": "EMStudio-training"})
    if opener is None:
        import em_net
        opener = em_net.urlopen
    with opener(req, timeout=60) as res:
        data = res.read(MAX_PACKAGE + 1)
    if len(data) > MAX_PACKAGE:
        raise PackageError("over 64 MB: not a training package")
    return data


# ── the seven conditions, asked of s3Dgraphy ─────────────────────────────────

def _graph_of(doc: Dict[str, Any]):
    from s3dgraphy import api
    graph, _warnings = api.load_emjson(doc)
    return graph


def _live(graph):
    from s3dgraphy.dissemination import is_removed_edge, is_removed_node
    nodes = [n for n in graph.nodes if not is_removed_node(n)]
    ids = {n.node_id for n in nodes}
    edges = [e for e in graph.edges if not is_removed_edge(e)
             and e.edge_source in ids and e.edge_target in ids]
    return nodes, edges


def _name(n) -> str:
    return str(getattr(n, "name", "") or "").strip()


class _Reading:
    """The graph read once for a batch of conditions."""

    def __init__(self, graph):
        from s3dgraphy.edges.connections_loader import get_connections_datamodel
        self.graph = graph
        self.dm = get_connections_datamodel()
        self.nodes, self.edges = _live(graph)
        self.by_id = {n.node_id: n for n in self.nodes}
        self.by_name: Dict[str, List[Any]] = {}
        for n in self.nodes:
            self.by_name.setdefault(_name(n), []).append(n)
        # every edge in its canonical reading: (type, source, target)
        self.canon: List[Tuple[str, str, str]] = []
        for e in self.edges:
            self.canon.append(self.canonical(e.edge_type, e.edge_source, e.edge_target))

    def canonical(self, et: str, s: str, t: str) -> Tuple[str, str, str]:
        name = self.dm.normalize_edge_name(et, prefer_canonical=False) or et
        if self.dm.edge_exists(name) and not self.dm.is_symmetric(name) and not self.dm.is_canonical(name):
            return self.dm.normalize_edge_name(name) or name, t, s
        return name, s, t

    def symmetric(self, et: str) -> bool:
        return self.dm.is_symmetric(self.dm.normalize_edge_name(et) or et)

    def named(self, name: Any, types: Optional[Iterable[str]] = None) -> List[Any]:
        got = self.by_name.get(str(name).strip(), [])
        if types:
            want = set(types)
            got = [n for n in got if getattr(n, "node_type", "") in want]
        return got

    def epochs_named(self, name: Any) -> List[str]:
        from s3dgraphy.nodes.epoch_node import EpochNode
        return [n.node_id for n in self.named(name) if isinstance(n, EpochNode)]

    def has_edge(self, et: str, a: Any, b: Any) -> Tuple[bool, Dict[str, Any]]:
        """Is there an edge of type ``et`` from the node named ``a`` to the
        node named ``b``, read canonically? The facts beside the answer say what
        the graph holds between the two instead (the reversed arrow, another
        type) — the engine's «correggi» can be chosen on them."""
        want, ws, wt = self.canonical(et, "A", "B")
        A = {n.node_id for n in self.named(a)}
        B = {n.node_id for n in self.named(b)}
        facts: Dict[str, Any] = {}
        if not A:
            facts["missing"] = [str(a)]
        if not B:
            facts.setdefault("missing", []).append(str(b))
        if not A or not B:
            return False, facts
        # the canonical reading may have swapped the ends (asking is_before)
        src, dst = (A, B) if (ws, wt) == ("A", "B") else (B, A)
        sym = self.symmetric(want)
        ok = False
        between: List[str] = []
        reversed_ = False
        for (t, s, d) in self.canon:
            if (s in src and d in dst) or (sym and s in dst and d in src):
                if t == want:
                    ok = True
                else:
                    between.append(t)
            elif s in dst and d in src:
                if t == want:
                    reversed_ = True
                else:
                    between.append(t)
        if reversed_:
            facts["reversed"] = True
        if between:
            facts["between"] = sorted(set(between))
        return ok, facts


def _cond_nodo(r: _Reading, arg: Dict[str, Any], _sel) -> Tuple[bool, Dict[str, Any]]:
    name, tipo = arg.get("nome"), arg.get("tipo")
    got = r.named(name)
    if not got:
        return False, {"missing": [str(name)]}
    if tipo and not any(getattr(n, "node_type", "") == tipo for n in got):
        return False, {"type": sorted({str(getattr(n, "node_type", "")) for n in got})}
    return True, {}


def _cond_arco(r: _Reading, arg, _sel):
    return r.has_edge(str(arg.get("tipo")), arg.get("da"), arg.get("a"))


def _cond_arco_assente(r: _Reading, arg, _sel):
    ok, facts = r.has_edge(str(arg.get("tipo")), arg.get("da"), arg.get("a"))
    facts.pop("missing", None)
    return (not ok), facts


def _units(r: _Reading, name) -> List[Any]:
    from s3dgraphy.nodes.stratigraphic_node import StratigraphicNode
    return [n for n in r.named(name) if isinstance(n, StratigraphicNode)]


def _cond_in_epoca(r: _Reading, arg, _sel):
    from s3dgraphy.unit_life import unit_life
    units = _units(r, arg.get("nodo"))
    if not units:
        return False, {"missing": [str(arg.get("nodo"))]}
    want = set(r.epochs_named(arg.get("epoca")))
    if not want:
        return False, {"missing_epoch": str(arg.get("epoca"))}
    births = []
    for u in units:
        b = unit_life(r.graph, u.node_id)["birth"]
        if b in want:
            return True, {}
        births.append(_name(r.by_id[b]) if b in r.by_id else None)
    return False, {"born_in": [b for b in births if b] or None}


def _cond_vive_in(r: _Reading, arg, _sel):
    from s3dgraphy.unit_life import lives_in
    units = _units(r, arg.get("nodo"))
    if not units:
        return False, {"missing": [str(arg.get("nodo"))]}
    names = arg.get("epoche")
    names = names if isinstance(names, list) else [names]
    missing = []
    for ep in names:
        eids = r.epochs_named(ep)
        if not eids or not any(lives_in(r.graph, u.node_id, e) for u in units for e in eids):
            missing.append(str(ep))
    return (not missing), ({"not_in": missing} if missing else {})


def _cond_catena(r: _Reading, arg, _sel):
    """unit N —has_property→ property X —has_data_provenance→ (combiner
    —combines→)* extractor —extracted_from→ document. Each step an edge read
    canonically; the class of each node is s3Dgraphy's."""
    from s3dgraphy.nodes.combiner_node import CombinerNode
    from s3dgraphy.nodes.document_node import DocumentNode
    from s3dgraphy.nodes.extractor_node import ExtractorNode
    from s3dgraphy.nodes.property_node import PropertyNode
    units = _units(r, arg.get("nodo"))
    if not units:
        return False, {"missing": [str(arg.get("nodo"))]}
    out: Dict[str, List[str]] = {}
    for (t, s, d) in r.canon:
        out.setdefault(s, []).append((t, d))  # type: ignore[arg-type]
    prop_name = str(arg.get("proprieta") or "").strip()
    props = [d for u in units for (t, d) in out.get(u.node_id, []) if t == "has_property"
             and isinstance(r.by_id.get(d), PropertyNode) and _name(r.by_id[d]) == prop_name]
    if not props:
        return False, {"stops_at": "proprieta"}
    want_doc = str(arg.get("documento") or "").strip()
    best = "proprieta"
    for p in props:
        seen = set()
        frontier = [d for (t, d) in out.get(p, []) if t == "has_data_provenance"]
        if frontier:
            best = max(best, "estrattore", key=["proprieta", "estrattore", "documento"].index)
        while frontier:
            cur = frontier.pop()
            if cur in seen:
                continue
            seen.add(cur)
            n = r.by_id.get(cur)
            if isinstance(n, CombinerNode):
                frontier += [d for (t, d) in out.get(cur, []) if t == "combines"]
            elif isinstance(n, ExtractorNode):
                docs = [d for (t, d) in out.get(cur, []) if t == "extracted_from"
                        and isinstance(r.by_id.get(d), DocumentNode)]
                if docs:
                    best = "documento"
                    if not want_doc or any(_name(r.by_id[d]) == want_doc for d in docs):
                        return True, {}
    return False, {"stops_at": best}


def _cond_selezione(r: _Reading, arg, selected):
    want = arg if not isinstance(arg, dict) else arg.get("nodo")
    sel = [r.by_id[i] for i in (selected or []) if i in r.by_id]
    names = [_name(n) for n in sel]
    if len(sel) == 1 and names[0] == str(want).strip():
        return True, {}
    return False, {"selected": names}


_CHECKS = {"nodo": _cond_nodo, "arco": _cond_arco, "arco_assente": _cond_arco_assente,
           "in_epoca": _cond_in_epoca, "vive_in": _cond_vive_in, "catena": _cond_catena,
           "selezione": _cond_selezione}


def check(doc: Dict[str, Any], conditions: List[Dict[str, Any]], selected: Optional[List[str]] = None) -> Dict[str, Any]:
    """Each condition ``{kind: arg}`` → ``{kind, ok, facts}`` in order."""
    r = _Reading(_graph_of(doc))
    results = []
    for c in conditions or []:
        if not isinstance(c, dict) or len(c) != 1:
            results.append({"kind": None, "ok": False, "facts": {"error": "not a condition"}})
            continue
        kind, arg = next(iter(c.items()))
        fn = _CHECKS.get(kind)
        if fn is None:
            results.append({"kind": kind, "ok": False, "facts": {"error": f"unknown condition {kind}"}})
            continue
        ok, facts = fn(r, arg if arg is not None else {}, selected)
        results.append({"kind": kind, "ok": bool(ok), "facts": facts})
    return {"ok": True, "results": results, "all": all(x["ok"] for x in results)}


# ── the routes ───────────────────────────────────────────────────────────────

def route(handler, path: str, raw: bytes) -> None:
    """``POST /training/open``: the body is the package's bytes (a zip), or
    JSON ``{url}``. ``POST /training/check``: ``{doc, conditions, selected}``."""
    try:
        if path == "/training/open":
            if raw[:2] == b"PK":
                data = raw
            else:
                body = json.loads(raw.decode("utf-8") or "{}")
                data = fetch_package(str(body.get("url") or ""))
            handler._json(read_package(data))
        elif path == "/training/check":
            body = json.loads(raw.decode("utf-8") or "{}")
            handler._json(check(body.get("doc") or {}, body.get("conditions") or [], body.get("selected") or []))
        else:
            handler._json({"ok": False, "error": "unknown training route"}, 404)
    except PackageError as exc:
        handler._json({"ok": False, "error": str(exc)}, 422)
    except Exception as exc:  # pragma: no cover — said to the page, not swallowed
        handler._json({"ok": False, "error": f"{type(exc).__name__}: {exc}"}, 400)
