"""MICRO-AI3 (E.D., 22 Dec 2026) · ``em.ai`` — the models, from EM Python.

Why: StratiMiner (Luca Dini, CNR-ILC) is born as an extension of EMStudio. It
must find in EM Python everything it needs to talk to the models WITHOUT a
client of its own, without touching a key and without writing into the graph
by itself. So the HOST gives it ``em.ai`` (s3Dgraphy stays pure: it only
declares the interface, :mod:`s3dgraphy.em.host` ``AI``), the same way the
host gives ``em.app``:

* ``em.ai.sources()`` and ``em.ai.models(role=None)`` — the three sources of
  MICRO-AI2 (the node, an OpenAI-compatible server, Ollama): roles,
  sovereign/signalled, licence; the Qwen family apart, never offered;
* ``em.ai.ask(text, role=None, model=None, system=None, context=None,
  job=None, json_schema=None)`` → ``{answer, answered_by, call_ref, seconds,
  tokens, warning, …}``: through the node's ``POST /v1/ask`` when EMStudio is
  connected to one (by role, counted, the node's receipt), otherwise through
  the provider chosen in Settings (``llm_provider``) with the same fields and
  a LOCAL receipt;
* ``em.ai.job(name, max_calls, max_tokens)`` → the fence of a round
  (``POST /v1/ask/jobs``, or its offline equivalent), ``em.ai.usage()``;
* ``em.ai.deposit(path, dtc, call_ref)`` → the door to deposit a result on the
  node (``POST /v1/rooms/{room}/objects``, profile ``em-bucket-dtc/1``, the
  model's receipt in ``transformation.model_call``).

**Nothing here writes into the graph.** What a model produced becomes an
``em.write`` of the script or the plugin (one undo step): its DTC process
names the model, the ``call_ref`` and the plugin by itself, because the run
keeps the calls it made (``Run.ai_calls``, read by ``Run.dtc_node``).

**The key is never here.** The plugin asks, the bridge calls: the node's
token and the providers' keys stay in ``llm_provider``'s memory; no result,
no error sentence and no repr carries them.
"""
from __future__ import annotations

import datetime
import hashlib
import json
import mimetypes
import os
import pathlib
import re
import threading
import time
import uuid
from typing import Any, Dict, List, Optional, Tuple

import llm_provider as L

#: the role asked when the caller names none (the node's roles: NODE_ROLES)
DEFAULT_ROLE = "long_reasoning"
#: what a deposit carries in one piece (the node refuses more, naming the door that resumes)
DEPOSIT_MAX = 64 * 1024 * 1024
#: the local receipts, the calls kept in a run's DTC
CALLS_IN_DTC = 20

DEFAULT_SYSTEM = (
    "You are helping an archaeologist who works with the Extended Matrix in "
    "EMStudio. Answer only what is asked, from what is given; do not invent "
    "sources, units or dates.")
JSON_SYSTEM = (
    " Answer with ONE JSON value and nothing else (no prose, no code fence), "
    "valid against the JSON Schema given in the context as `answer_schema`.")

# ── the words, EN + IT ──────────────────────────────────────────────────────

WORDS: Dict[str, Dict[str, str]] = {
    "no_text": {"en": "em.ai.ask: the text to ask is empty",
                "it": "em.ai.ask: il testo da chiedere è vuoto"},
    "qwen": {"en": "«{model}» is a Qwen model, and the Qwen family is excluded from StratiGraph: choose another model",
             "it": "«{model}» è un modello Qwen, e la famiglia Qwen è esclusa da StratiGraph: scegline un altro"},
    "not_json_context": {"en": "em.ai.ask: the context must be JSON (a dict of strings, numbers, lists): {why}",
                         "it": "em.ai.ask: il contesto deve essere JSON (un dict di stringhe, numeri, liste): {why}"},
    "provider": {"en": "the model could not be asked: {why}",
                 "it": "non è stato possibile chiedere al modello: {why}"},
    "external": {"en": "{why}. The «yes» is the person's: EMStudio asks it in its window, em.ai never "
                       "gives it — after «Send» run again (the yes holds for this session, this service and "
                       "this study), or choose a role a sovereign model covers",
                 "it": "{why}. Il «sì» è della persona: EMStudio lo chiede nella sua finestra, em.ai non lo dà "
                       "mai — dopo «Manda» esegui di nuovo (il sì vale per questa sessione, questo servizio e "
                       "questo studio), o scegli un ruolo coperto da un modello sovrano"},
    # MICRO-PT101 · decision 2: the permission «models»
    # MICRO-PT119 · ONE code for this fact, the library's (s3dgraphy em.ai: no_models_permission)
    "no_models_permission": {"en": "em.ai.{what}: the plugin «{plugin}» did not declare the permission «models» (may send "
                        "text to the language models) — its author adds it to [code.permissions] and the trust "
                        "is asked again",
                  "it": "em.ai.{what}: il plugin «{plugin}» non ha dichiarato il permesso «models» (può mandare "
                        "testo ai modelli linguistici) — il suo autore lo aggiunge a [code.permissions] e la "
                        "fiducia si richiede"},
    # MICRO-PT101 · decision 1: on this machine, the warning said BEFORE the first call of the session
    "w_local_first": {"en": "em.ai: before the first call of this session — {warning}",
                      "it": "em.ai: prima della prima chiamata di questa sessione — {warning}"},
    "not_json": {"en": "the answer of {model} is not the JSON the schema asks ({why}); the call is counted "
                       "all the same (receipt {call_ref})",
                 "it": "la risposta di {model} non è il JSON che lo schema chiede ({why}); la chiamata è contata "
                       "lo stesso (ricevuta {call_ref})"},
    "job_spent": {"en": "the round «{name}» has spent what it had (ceiling {ceiling}; spent {spent}): another job "
                        "with a new ceiling opens if the round is worth going on with",
                  "it": "il giro «{name}» ha speso quello che aveva (tetto {ceiling}; speso {spent}): si apre "
                        "un altro job con un nuovo tetto, se vale la pena di andare avanti"},
    "job_unknown": {"en": "no job «{job}» on this machine: open it with em.ai.job(…)",
                    "it": "nessun job «{job}» su questa macchina: aprilo con em.ai.job(…)"},
    "job_bad": {"en": "em.ai.job: a name and a ceiling (max_calls or max_tokens greater than 0) are needed",
                "it": "em.ai.job: servono un nome e un tetto (max_calls o max_tokens maggiore di 0)"},
    "no_node": {"en": "em.ai.{what}: EMStudio is not connected to a StratiGraph node (or not logged in)",
                "it": "em.ai.{what}: EMStudio non è collegato a un nodo StratiGraph (o l'accesso non è fatto)"},
    "no_room": {"en": "em.ai.deposit: this session is not bound to a room of the node: open the document "
                      "from its room, then deposit",
                "it": "em.ai.deposit: questa sessione non è legata a una stanza del nodo: apri il documento "
                      "dalla sua stanza, poi deposita"},
    "local_receipt": {"en": "em.ai.deposit: «{call_ref}» is a LOCAL receipt — the node writes a provenance only "
                            "from its own receipts (ask through the node, then deposit)",
                      "it": "em.ai.deposit: «{call_ref}» è una ricevuta LOCALE — il nodo scrive la provenienza "
                            "solo dalle sue ricevute (chiedi passando dal nodo, poi deposita)"},
    "no_file": {"en": "em.ai.deposit: «{path}» is not a file on this machine",
                "it": "em.ai.deposit: «{path}» non è un file su questa macchina"},
    "too_big": {"en": "em.ai.deposit: «{path}» is over 64 MiB — the node takes it through its uploads door "
                      "(POST /v1/rooms/{{room}}/uploads), which em.ai does not drive yet",
                "it": "em.ai.deposit: «{path}» supera 64 MiB — il nodo lo prende dalla porta dei caricamenti "
                      "(POST /v1/rooms/{{room}}/uploads), che em.ai non guida ancora"},
    "bad_dtc": {"en": "em.ai.deposit: the dtc is a dict in the profile em-bucket-dtc/1 (who, when, source, "
                      "transformation, rights.license…)",
                "it": "em.ai.deposit: il dtc è un dict nel profilo em-bucket-dtc/1 (who, when, source, "
                      "transformation, rights.license…)"},
    "node_said": {"en": "the node said: {why}", "it": "il nodo ha detto: {why}"},
    # the warnings (decision 4): said, not a gate
    "w_unvalidated": {"en": "{model} is not validated: nothing left the ecosystem, but nobody has checked "
                            "this model — say so wherever its answer goes",
                      "it": "{model} non è validato: niente è uscito dall'ecosistema, ma nessuno ha controllato "
                            "questo modello — dillo ovunque vada la sua risposta"},
    "w_external": {"en": "{model} is a third party's service ({provider}): what you send leaves the ecosystem "
                         "and is read by whoever runs it",
                   "it": "{model} è un servizio di terzi ({provider}): ciò che mandi esce dall'ecosistema "
                         "e lo legge chi lo gestisce"},
    "w_embargo": {"en": " This document holds material still under embargo, deposited by {holders}.",
                  "it": " Questo documento contiene materiale ancora sotto embargo, depositato da {holders}."},
}


def words(key: str, **kw: Any) -> Dict[str, str]:
    return {lang: text.format(**kw) for lang, text in WORDS[key].items()}


def _error_class():
    from s3dgraphy.em.errors import EmError

    class AIError(EmError):
        """What ``em.ai`` raises: the sentence in EN and IT (``str()`` is the
        host's language), ``code`` the kind, ``warning`` the node's pieces."""

    return AIError


_AIError = None


def AIError(key: str, *, warning: Optional[Dict[str, Any]] = None, call_ref: str = "",
            consent: Optional[Dict[str, Any]] = None, **kw: Any) -> Exception:
    """An :class:`EmError` with the words of ``key`` (made once: s3Dgraphy is
    imported when the first error is raised, as em_py imports it)."""
    global _AIError
    if _AIError is None:
        _AIError = _error_class()
    exc = _AIError(words(key, call_ref=call_ref, **kw), code=key, warning=warning, call_ref=call_ref)
    exc.code, exc.warning, exc.call_ref, exc.consent = key, warning, call_ref, consent
    return exc


def require_models(what: str) -> None:
    """MICRO-PT101 · decision 2: ``ask``, ``job`` and ``deposit`` on behalf of a
    plugin that did not declare ``models`` are refused (s3Dgraphy ≥ em 1.3 says
    the same in ``em.ai``; kept here for an older one, whose ``em.ai`` is
    :class:`AIProxy`). The person's console and Script Editor run on no
    plugin's behalf: nothing to declare."""
    try:
        from s3dgraphy.em import plugins as P
    except Exception:                                # noqa: BLE001
        return
    calling = P.calling_now() if hasattr(P, "calling_now") else None
    if calling is None:
        return
    plugin = calling.plugin
    if hasattr(P, "declares"):
        ok = P.declares(plugin, "models")
    else:
        code = (getattr(plugin, "meta", None) or {}).get("code") or {}
        ok = isinstance(code.get("permissions"), dict) and "models" in code["permissions"]
    if not ok:
        raise AIError("no_models_permission", what=what, plugin=plugin.id)


def record_consent(answer: str, request: Dict[str, Any], called_by: str = "",
                   call_ref: str = "") -> str:
    """MICRO-PT101 · the person's yes or no, written in the local receipts
    (``receipts.jsonl``) with nothing more than the question: the node, the
    service, the study, the embargo's list, who asked, when — and, for a yes,
    the node's receipt of the call it sent. Returns the line's ``call_ref``."""
    request = request if isinstance(request, dict) else {}
    return _local_receipt({
        "kind": "consent", "consent": "yes" if answer == "yes" else "no",
        "node": request.get("node"), "service": request.get("service"), "study": request.get("study"),
        "embargo": request.get("embargo"), "called_by": called_by or "",
        "at": time.strftime("%Y-%m-%dT%H:%M:%S"),
        **({"for_call": call_ref} if call_ref else {})})


def _lang_pick(msgs: Dict[str, str], lang: Optional[str]) -> str:
    return msgs.get("it" if str(lang or "").startswith("it") else "en") or msgs["en"]


# ── the local book: receipts, jobs, the count ──────────────────────────────

_lock = threading.Lock()
_jobs: Dict[str, Dict[str, Any]] = {}
_usage: Dict[Tuple[str, str, str, bool], Dict[str, Any]] = {}


def ai_dir() -> pathlib.Path:
    """``~/.s3dgraphy/ai`` (``EM_AI_DIR`` in the checks): the local receipts."""
    env = os.environ.get("EM_AI_DIR")
    return pathlib.Path(env).expanduser() if env else pathlib.Path.home() / ".s3dgraphy" / "ai"


def _local_receipt(entry: Dict[str, Any]) -> str:
    """Keep one local receipt (``receipts.jsonl``: the model, where it runs, who
    called, the tokens, the prompt's sha256 — never the prompt) and return its
    ``call_ref``: ``local:<day>:<16 hex>``. A receipt that cannot be written
    still has its ref (the call happened); the DTC carries it all the same."""
    ref = f"local:{datetime.date.today().isoformat()}:{uuid.uuid4().hex[:16]}"
    try:
        folder = ai_dir()
        folder.mkdir(parents=True, exist_ok=True)
        with _lock, (folder / "receipts.jsonl").open("a", encoding="utf-8") as fh:
            fh.write(json.dumps({"call_ref": ref, **entry}, ensure_ascii=False) + "\n")
    except OSError:
        pass
    return ref


def local_receipts(limit: int = 200) -> List[Dict[str, Any]]:
    """The local receipts of this machine, the oldest first."""
    try:
        lines = (ai_dir() / "receipts.jsonl").read_text("utf-8").splitlines()
    except OSError:
        return []
    out = []
    for line in lines[-limit:]:
        try:
            out.append(json.loads(line))
        except ValueError:
            continue
    return out


def _count(model: str, role: str, called_by: str, sovereign: bool, *, failed: bool,
           tokens_in: int, tokens_out: int, seconds: float) -> None:
    with _lock:
        row = _usage.setdefault((model, role, called_by, sovereign), {
            "model": model, "role": role, "called_by": called_by, "sovereign": sovereign,
            "calls": 0, "failed": 0, "tokens_in": 0, "tokens_out": 0, "seconds": 0.0})
        row["calls"] += 1
        row["failed"] += int(failed)
        row["tokens_in"] += int(tokens_in)
        row["tokens_out"] += int(tokens_out)
        row["seconds"] = round(row["seconds"] + seconds, 3)


def _tokens_of(text: str) -> int:
    """An ESTIMATE (a token ≈ 4 characters): a local provider does not say how
    many it used, and a local job's ceiling needs a number. Said as estimated."""
    return max(1, (len(text or "") + 3) // 4)


def _job_id(job: Any) -> str:
    if isinstance(job, dict):
        return str(job.get("id") or "")
    return str(job or "")


def _local_job_check(job_id: str) -> Dict[str, Any]:
    with _lock:
        j = _jobs.get(job_id)
    if j is None:
        raise AIError("job_unknown", job=job_id)
    over_calls = j["max_calls"] and j["calls"] >= j["max_calls"]
    over_tokens = j["max_tokens"] and j["tokens"] >= j["max_tokens"]
    if over_calls or over_tokens:
        ceiling = " · ".join(x for x in (f"{j['max_calls']} calls" if j["max_calls"] else "",
                                         f"{j['max_tokens']} tokens" if j["max_tokens"] else "") if x)
        raise AIError("job_spent", name=j["name"], ceiling=ceiling,
                      spent=f"{j['calls']} calls · {j['tokens']} tokens")
    return j


def _local_job_spend(job_id: str, tokens: int) -> Dict[str, Any]:
    with _lock:
        j = _jobs[job_id]
        j["calls"] += 1
        j["tokens"] += int(tokens)
        left = {"calls": (j["max_calls"] - j["calls"]) if j["max_calls"] else None,
                "tokens": (j["max_tokens"] - j["tokens"]) if j["max_tokens"] else None}
        return {**j, "left": left}


# ── what the document holds under embargo ───────────────────────────────────

def embargo_holders(graph: Any, today: Optional[datetime.date] = None) -> List[str]:
    """Who deposited the material of this document that is still under
    embargo: the study's own embargo (its authors), and every node whose
    declared rights carry an ``embargo_until`` still to come (its author, else
    its name). Empty when nothing is under embargo — or when this s3Dgraphy
    cannot say."""
    if graph is None:
        return []
    try:
        from s3dgraphy import study
    except Exception:                                # noqa: BLE001
        return []
    holders: List[str] = []

    def add(who: Any) -> None:
        who = str(who or "").strip()
        if who and who not in holders:
            holders.append(who)

    try:
        value = study._member_value(graph, "embargo", "embargo", "embargo_until")
        if value and study.embargo_active(value, today):
            for a in study._authors_of(graph):
                add(a.get("name") or a.get("orcid"))
            if not holders:
                add(getattr(graph, "name", None) or getattr(graph, "graph_id", None))
    except Exception:                                # noqa: BLE001 — an older study module
        pass
    for n in getattr(graph, "nodes", []) or []:
        data = getattr(n, "data", None) or {}
        declared = data.get("declared") if isinstance(data.get("declared"), dict) else {}
        until = declared.get("embargo_until") or data.get("embargo_until")
        try:
            active = bool(until) and study.embargo_active(until, today)
        except Exception:                            # noqa: BLE001
            active = False
        if active:
            add(declared.get("author") or declared.get("authors") or data.get("author") or _author_of(graph, n)
                or getattr(n, "name", None) or getattr(n, "node_id", None))
    return holders


def _author_of(graph: Any, node: Any) -> Optional[str]:
    """MICRO-PT153 · the author of a node as the graph says it (``has_author``);
    None with an older s3Dgraphy."""
    try:
        from s3dgraphy.data_to_nodes import author_name
        return author_name(graph, node)
    except Exception:                                # noqa: BLE001
        return None


def embargo_material(graph: Any, today: Optional[datetime.date] = None) -> List[str]:
    """MICRO-PT101 · WHAT of this document is under embargo: the ids of the
    nodes whose ``embargo_until`` (declared, or in data) is still to come — the
    same rule as the page's ``embargoMaterial`` (frontend/src/ai-consent.ts).
    A person's yes holds for this list (with the holders the node names) and
    is asked again when it changes. The study's own embargo is the node's to
    say (its holders)."""
    if graph is None:
        return []
    try:
        from s3dgraphy import study
    except Exception:                                # noqa: BLE001
        return []
    out: List[str] = []
    for n in getattr(graph, "nodes", []) or []:
        data = getattr(n, "data", None) or {}
        declared = data.get("declared") if isinstance(data.get("declared"), dict) else {}
        until = declared.get("embargo_until") or data.get("embargo_until")
        try:
            active = bool(until) and study.embargo_active(until, today)
        except Exception:                            # noqa: BLE001
            active = False
        if active:
            out.append(str(getattr(n, "node_id", "") or getattr(n, "name", "")))
    return sorted(set(out))


# ── JSON answers ────────────────────────────────────────────────────────────

_FENCE = re.compile(r"^\s*```(?:json)?\s*(.*?)\s*```\s*$", re.S)


def parse_json_answer(text: str) -> Any:
    """The JSON of an answer — a code fence around it forgiven (models add
    one even when told not to)."""
    m = _FENCE.match(text or "")
    return json.loads(m.group(1) if m else (text or "").strip())


def check_schema(value: Any, schema: Dict[str, Any], where: str = "$") -> Optional[str]:
    """A small JSON Schema check (``type``, ``enum``, ``required``,
    ``properties``, ``items``): the first problem, or None. Enough to refuse an
    answer of the wrong shape before a plugin builds rows from it — not a full
    validator (no new dependency, MICRO-AI3)."""
    if not isinstance(schema, dict):
        return None
    kinds = {"object": dict, "array": list, "string": str, "boolean": bool,
             "integer": int, "number": (int, float), "null": type(None)}
    t = schema.get("type")
    if isinstance(t, str) and t in kinds:
        ok = isinstance(value, kinds[t]) and not (t in ("integer", "number") and isinstance(value, bool))
        if not ok:
            return f"{where} is not {t}"
    if "enum" in schema and value not in schema["enum"]:
        return f"{where} is not one of {schema['enum']}"
    if isinstance(value, dict):
        for k in schema.get("required") or []:
            if k not in value:
                return f"{where}.{k} is missing"
        for k, sub in (schema.get("properties") or {}).items():
            if k in value:
                why = check_schema(value[k], sub, f"{where}.{k}")
                if why:
                    return why
    if isinstance(value, list) and isinstance(schema.get("items"), dict):
        for i, item in enumerate(value):
            why = check_schema(item, schema["items"], f"{where}[{i}]")
            if why:
                return why
    return None


# ── the host's em.ai ────────────────────────────────────────────────────────

class EMStudioAI:
    """``em.ai`` in EMStudio, for one run (a console script, a plugin's
    command). The plugin asks, the bridge calls."""

    def __init__(self, run: Any):
        self._run = run

    # who and where
    @property
    def _session(self) -> Any:
        return self._run.session

    def _lang(self) -> str:
        return "it" if str(getattr(self._session, "lang", "en")).startswith("it") else "en"

    def _called_by(self) -> str:
        inv = getattr(self._run, "invoke", None)
        if inv:
            return f"plugin:{inv[0]}/{inv[1]}"
        if getattr(self._run, "event", None):
            return f"listener:{self._run.event[0]}"
        return "console"

    @property
    def where(self) -> str:
        """``"node"`` when EMStudio is connected to a StratiGraph node and
        signed in (every ask goes through it), else ``"local"``."""
        return "node" if L.node_connected() else "local"

    @property
    def room(self) -> Optional[str]:
        """The room of the node this session is bound to, or None. A plugin
        that writes what a model produced writes a PROPOSAL when it is set
        (``em.write(…, volatile=True)``), a step otherwise."""
        return getattr(self._session, "room", None) or None

    @property
    def calls(self) -> List[Dict[str, Any]]:
        """The calls this run made so far (what its ``em.write`` DTC names)."""
        return [dict(c) for c in getattr(self._run, "ai_calls", [])]

    def _choice(self) -> Dict[str, str]:
        c = getattr(self._session, "ai", None) or {}
        return {"provider": str(c.get("provider") or os.environ.get("EM_LLM_PROVIDER") or "claude"),
                "model": str(c.get("model") or "")}

    # the sources and the models (MICRO-AI2's lists)
    def sources(self) -> List[Dict[str, Any]]:
        """The three sources and which one asks: ``[{source, address,
        connected, asks}]`` (``asks`` true for the one ``em.ai.ask`` uses
        now), with the provider chosen in Settings for the local path."""
        node = L.node_url()
        base = L.endpoint_url()
        choice = self._choice()
        on_node = L.node_connected()
        return [
            {"source": "node", "address": node, "connected": on_node, "asks": on_node},
            {"source": "openai", "address": base, "connected": bool(base),
             "key": bool(L._openai_key()),
             "asks": (not on_node) and choice["provider"] == "openai-compatible"},
            {"source": "ollama", "address": base or "http://localhost:11434/v1", "connected": bool(base),
             "asks": False},
            {"source": "local", "provider": choice["provider"], "model": choice["model"],
             "sovereignty": getattr(L._PROVIDERS.get(choice["provider"]), "sovereignty", ""),
             "asks": not on_node},
        ]

    def models(self, role: Optional[str] = None) -> List[Dict[str, Any]]:
        """The models there are, from the node when connected, else from the
        OpenAI-compatible server, else from Ollama (the first that answers):
        each ``{id, roles?, standing: sovereign|signalled|excluded, licence?,
        sovereign?, max_input_tokens?, source}``. The Qwen family is listed
        apart (``standing: excluded`` with its reason) and never asked.
        ``role`` keeps the entries that cover it (an entry that declares no
        roles — a local server's — is kept)."""
        sources = ["node"] if L.node_connected() else ["openai", "ollama"]
        got: Dict[str, Any] = {}
        for src in sources:
            got = L.list_models(src)
            if got.get("ok"):
                break
        if not got.get("ok"):
            raise AIError("provider", why=got.get("error") or "no list")
        out = []
        for e in list(got.get("models") or []) + list(got.get("excluded") or []):
            e = {k: v for k, v in dict(e).items() if not k.startswith("_")}
            e.setdefault("standing", "excluded" if e.get("excluded") else
                         ("sovereign" if e.get("sovereign") is True else "signalled"))
            e["source"] = got.get("source")
            roles = e.get("roles")
            if role and roles and role not in roles:
                continue
            out.append(e)
        return out

    # the question
    def ask(self, text: str, role: Optional[str] = None, model: Optional[str] = None,
            system: Optional[str] = None, context: Optional[Dict[str, Any]] = None,
            job: Any = None, json_schema: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """Ask a model. Through the node when connected (by ``role``; a
        ``model`` of its list when there is a reason to pick one), otherwise
        through the provider chosen in EMStudio's Settings.

        Returns ``{answer, text, answered_by, attribution, call_ref, seconds,
        tokens, warning, where, role, job}``: ``answer`` is the parsed JSON
        when ``json_schema`` is given (checked against it), else the text.
        ``warning`` is the sentence to show before the answer travels further
        (a model nobody validated, a third party's service — stronger when the
        document holds material under embargo, with who deposited it), None
        for a sovereign model. Raises an ``em.EmError`` with its sentence:
        Qwen named, a job spent, the node's 409 (a third party's service: the
        yes is the person's, never the script's), a provider not configured.
        """
        require_models("ask")
        text = str(text or "")
        if not text.strip():
            raise AIError("no_text")
        role = (role or DEFAULT_ROLE).strip()
        model = (model or "").strip()
        if model and L.is_excluded_model(model):
            raise AIError("qwen", model=model)
        ctx: Dict[str, Any] = dict(context or {})
        sys_text = (system or DEFAULT_SYSTEM).strip()
        if json_schema is not None:
            ctx["answer_schema"] = json_schema
            sys_text += JSON_SYSTEM
        try:
            ctx_json = json.dumps(ctx, ensure_ascii=False, indent=2)
        except (TypeError, ValueError) as exc:
            raise AIError("not_json_context", why=str(exc))
        job_id = _job_id(job)
        holders = embargo_holders(getattr(self._session, "graph", None))
        called_by = self._called_by()
        if L.node_connected():
            out = self._ask_node(text, role, model, sys_text, ctx_json, job_id, holders)
        else:
            out = self._ask_local(text, role, model, sys_text, ctx, job_id, holders, called_by)
        if json_schema is not None:
            try:
                value = parse_json_answer(out["text"])
            except ValueError as exc:
                raise AIError("not_json", model=out["attribution"], why=str(exc), call_ref=out["call_ref"])
            why = check_schema(value, json_schema)
            if why:
                raise AIError("not_json", model=out["attribution"], why=why, call_ref=out["call_ref"])
            out["answer"] = value
        else:
            out["answer"] = out["text"]
        # what the run's em.write DTC names (decision 3): never the text
        calls = getattr(self._run, "ai_calls", None)
        if isinstance(calls, list):
            calls.append({"call_ref": out["call_ref"], "model": out["answered_by"].get("id"),
                          "runs_at": out["answered_by"].get("runs_at"),
                          "sovereign": bool(out["answered_by"].get("sovereign")),
                          "standing": out["answered_by"].get("standing"),
                          "role": role, "where": out["where"], "called_by": called_by,
                          "attribution": out["attribution"],
                          # MICRO-PT101 · the person's yes, when it sent this call
                          **({"consent": out["consent"]} if out.get("consent") else {})})
        return out

    def _warning(self, standing: str, model: str, provider: str, holders: List[str],
                 node_caveat: Optional[str] = None) -> Optional[Dict[str, str]]:
        if standing in ("sovereign", "local-echo"):
            return None
        if node_caveat:
            msgs = {"en": node_caveat, "it": node_caveat}
        elif standing == "external":
            msgs = words("w_external", model=model, provider=provider or "?")
        else:
            msgs = words("w_unvalidated", model=model)
        if holders:
            tail = words("w_embargo", holders=", ".join(holders))
            msgs = {k: v + tail[k] for k, v in msgs.items()}
        return msgs

    def _ask_node(self, text: str, role: str, model: str, system: str, ctx_json: str,
                  job_id: str, holders: List[str]) -> Dict[str, Any]:
        user = text if ctx_json in ("{}", "") else f"{text}\n\n<context>\n{ctx_json}\n</context>"
        graph = getattr(self._session, "graph", None)
        # MICRO-PT101 · the person's yeses come from the page with the request
        # (never from here): the node's 409 goes on only with one that matches
        # this node, this service, this study and this embargo
        scope = L.consent_scope(getattr(self._session, "consents", None),
                                study=self.room or getattr(graph, "graph_id", "") or "",
                                material=embargo_material(graph))
        try:
            with scope:
                got = L.node_ask(role, [{"role": "system", "content": system},
                                        {"role": "user", "content": user}],
                                 model=model, room=self.room or "", job=job_id)
        except L.LLMError as exc:
            if exc.status == 409:
                # the page opens its window with this question (the run's answer carries it)
                self._run.consent_asked = getattr(exc, "consent", None)
                raise AIError("external", why=str(exc), warning=exc.warning,
                              consent=getattr(exc, "consent", None))
            raise AIError("node_said", why=str(exc))
        by = dict(got.get("answered_by") or {})
        sovereign = by.get("sovereign") is True
        by["standing"] = "sovereign" if sovereign else "signalled"
        mid = str(by.get("id") or model or role)
        attribution = f"{mid} @ {L.node_url()} · {'sovrano' if sovereign else L.UNVALIDATED}"
        caveat = got.get("caveat") if isinstance(got.get("caveat"), dict) else None
        warning = self._warning("sovereign" if sovereign else "unvalidated", mid, by.get("provider", ""),
                                holders, node_caveat=(caveat or {}).get("sentence"))
        tokens = dict(got.get("tokens") or {})
        return {"text": str(got.get("answer") or ""), "answered_by": by, "attribution": attribution,
                "call_ref": str(got.get("call_ref") or ""), "seconds": got.get("seconds"),
                "tokens": tokens, "warning": _lang_pick(warning, self._lang()) if warning else None,
                "warnings": warning, "where": "node", "role": got.get("role") or role,
                "job": got.get("job"), "room": self.room,
                **({"consent": "yes"} if got.get("consent") == "yes" else {})}

    def _ask_local(self, text: str, role: str, model: str, system: str, ctx: Dict[str, Any],
                   job_id: str, holders: List[str], called_by: str) -> Dict[str, Any]:
        if job_id:
            _local_job_check(job_id)
        choice = self._choice()
        opts = {"model": model or choice["model"]} if (model or choice["model"]) else {}
        try:
            provider = L.get_provider(choice["provider"], **opts)
        except L.LLMError as exc:
            raise AIError("provider", why=str(exc))
        standing_of = {"sovereign": "sovereign", "node": "signalled", "external": "external",
                       "unvalidated": "unvalidated", "local": "local-echo"}
        standing = standing_of.get(getattr(provider, "sovereignty", ""), "unvalidated")
        mid = getattr(provider, "model_id", "") or getattr(provider, "model", "") or provider.name
        if standing in ("external", "unvalidated"):
            # MICRO-PT101 · on this machine the warning of today, said BEFORE the
            # first call of the session (once per provider and model), not asked
            said = getattr(self._session, "ai_said", None)
            if isinstance(said, set) and (provider.name, mid) not in said:
                said.add((provider.name, mid))
                first = self._warning(standing, mid, provider.name, holders)
                if first:
                    print(_lang_pick(words("w_local_first", warning=_lang_pick(first, self._lang())),
                                     self._lang()))
        started = time.monotonic()
        try:
            answer = provider.generate(system, text, ctx)
        except L.LLMError as exc:
            _count(mid, role, called_by, False, failed=True, tokens_in=0, tokens_out=0,
                   seconds=time.monotonic() - started)
            if exc.status == 409:
                raise AIError("external", why=str(exc), warning=exc.warning)
            raise AIError("provider", why=str(exc))
        seconds = round(time.monotonic() - started, 3)
        t_in = _tokens_of(system) + _tokens_of(text) + _tokens_of(json.dumps(ctx, ensure_ascii=False))
        t_out = _tokens_of(answer)
        _count(mid, role, called_by, False, failed=False, tokens_in=t_in, tokens_out=t_out, seconds=seconds)
        runs_at = getattr(provider, "base_url", "") or ("this machine" if standing == "local-echo" else provider.name)
        by = {"id": mid, "runs_at": runs_at, "sovereign": False, "provider": provider.name,
              "standing": standing}
        attribution = getattr(provider, "model", "") or mid
        spent = _local_job_spend(job_id, t_in + t_out) if job_id else None
        ref = _local_receipt({
            "model": mid, "provider": provider.name, "runs_at": runs_at, "standing": standing,
            "role": role, "called_by": called_by, "graph": getattr(getattr(self._session, "graph", None),
                                                                     "graph_id", None),
            "at": time.strftime("%Y-%m-%dT%H:%M:%S"), "seconds": seconds,
            "tokens_in": t_in, "tokens_out": t_out, "tokens_estimated": True,
            "prompt_sha256": hashlib.sha256((system + "\n" + text).encode("utf-8")).hexdigest(),
            **({"job": job_id} if job_id else {})})
        warning = self._warning(standing, mid, provider.name, holders)
        return {"text": str(answer or ""), "answered_by": by, "attribution": attribution,
                "call_ref": ref, "seconds": seconds,
                "tokens": {"in": t_in, "out": t_out, "estimated": True},
                "warning": _lang_pick(warning, self._lang()) if warning else None,
                "warnings": warning, "where": "local", "role": role, "job": spent, "room": self.room}

    # the fence and the count
    def job(self, name: str, max_calls: int = 0, max_tokens: int = 0, what: str = "") -> Dict[str, Any]:
        """Open the fence of one round of work: ``POST /v1/ask/jobs`` on the
        node, or its equivalent on this machine (kept while the bridge runs).
        Pass what it returns (or its ``id``) as ``job=`` to every ask of the
        round: past the ceiling the next ask is refused with a sentence."""
        require_models("job")
        name = str(name or "").strip()
        if not name or (int(max_calls or 0) <= 0 and int(max_tokens or 0) <= 0):
            raise AIError("job_bad")
        if L.node_connected():
            try:
                got = L.node_open_job(name, what, int(max_calls or 0), int(max_tokens or 0))
            except L.LLMError as exc:
                raise AIError("node_said", why=str(exc))
            return {**got, "where": "node"}
        jid = f"local-job-{uuid.uuid4().hex[:12]}"
        j = {"id": jid, "name": name, "what": str(what or ""), "max_calls": int(max_calls or 0),
             "max_tokens": int(max_tokens or 0), "calls": 0, "tokens": 0, "since": time.time(),
             "where": "local", "person": getattr(self._session, "author", None) or ""}
        with _lock:
            _jobs[jid] = j
        return dict(j)

    def usage(self) -> Dict[str, Any]:
        """How much was asked: the node's count of this person
        (``GET /v1/ask/usage``) when connected, else this bridge's count since
        it started (tokens estimated) and its local jobs."""
        if L.node_connected():
            try:
                return {**L.node_usage(), "where": "node"}
            except L.LLMError as exc:
                raise AIError("node_said", why=str(exc))
        with _lock:
            return {"where": "local", "rows": [dict(r) for r in _usage.values()],
                    "jobs": [dict(j) for j in _jobs.values()], "tokens_estimated": True}

    # the deposit
    def deposit(self, path: str, dtc: Dict[str, Any], call_ref: str) -> Dict[str, Any]:
        """Deposit a file a model produced on the node, in the room this session
        is bound to: ``POST /v1/rooms/{room}/objects`` with the record
        (profile ``em-bucket-dtc/1``) first and the bytes after it. The
        ``call_ref`` goes into ``transformation.model_call``: the NODE then
        writes the provenance from its own receipt (model, where it ran, who
        called, when). Returns the node's answer (``ref``, ``acts``…)."""
        require_models("deposit")
        if not L.node_connected():
            raise AIError("no_node", what="deposit")
        room = self.room
        if not room:
            raise AIError("no_room")
        call_ref = str(call_ref or "").strip()
        if call_ref.startswith("local:"):
            raise AIError("local_receipt", call_ref=call_ref)
        if not isinstance(dtc, dict):
            raise AIError("bad_dtc")
        p = pathlib.Path(str(path)).expanduser()
        if not p.is_file():
            raise AIError("no_file", path=str(path))
        if p.stat().st_size > DEPOSIT_MAX:
            raise AIError("too_big", path=str(path))
        record = json.loads(json.dumps(dtc))
        record.setdefault("profile", "em-bucket-dtc/1")
        record.setdefault("formalism", "dtc")
        media = mimetypes.guess_type(p.name)[0] or "application/octet-stream"
        obj = record.setdefault("object", {})
        obj.setdefault("name", p.name)
        obj.setdefault("media_type", media)
        if call_ref:
            record.setdefault("transformation", {})["model_call"] = call_ref
        record.setdefault("target", {}).setdefault("room", room)
        try:
            return L.node_deposit(room, record, p.name, p.read_bytes(), obj["media_type"])
        except L.LLMError as exc:
            raise AIError("node_said", why=str(exc))

    def __repr__(self) -> str:
        return f"<em.ai of emstudio · {self.where}{' · room ' + self.room if self.room else ''}>"


class AIProxy:
    """``em.ai`` for an s3Dgraphy that does not declare it yet (the pinned
    release, before the interface): forwards to the CURRENT host's ``ai``,
    else says it is not there — the same shape as s3Dgraphy's own."""

    def _a(self) -> Any:
        from s3dgraphy.em import host
        h = host.current()
        a = getattr(h, "ai", None)
        if a is None:
            from s3dgraphy.em.errors import NotAvailable
            raise NotAvailable("ai", h.name)
        return a

    @property
    def available(self) -> bool:
        """True when the current host gives ``em.ai``."""
        from s3dgraphy.em import host
        return getattr(host.current(), "ai", None) is not None

    def __getattr__(self, name: str) -> Any:
        if name.startswith("_"):
            raise AttributeError(name)
        return getattr(self._a(), name)

    def __dir__(self) -> List[str]:
        return ["available", "sources", "models", "ask", "job", "usage", "deposit", "where", "room", "calls"]

    def __repr__(self) -> str:
        try:
            return repr(self._a())
        except Exception:                            # noqa: BLE001
            return "<em.ai: not given by this host>"


def install(em: Any) -> None:
    """Give ``em`` its ``ai`` when this s3Dgraphy does not declare it.

    MICRO-PT119 · the permission ``models`` is the library's own
    (``s3dgraphy.profiles.package.PERMISSIONS``, since em 1.3): this module no
    longer writes it into the library at run time (``ensure_models_permission``
    did, for an older s3Dgraphy — today a no-op that rewrote a constant of
    somebody else's). An older library refuses such a manifest and says why."""
    if not hasattr(em, "ai"):
        em.ai = AIProxy()
