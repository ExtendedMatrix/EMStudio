"""MICRO-RIP3 · «Repair the file…»: the bridge's door to s3Dgraphy's repairer.

The repairer is s3Dgraphy's (``s3dgraphy.repair``, MICRO-RIP1): this module
only carries bytes to it and its answer back. It WRITES NOTHING — the page
writes the new file beside the old one (the desktop's own file system, a
download on the web), so the bridge never needs to serve the folder of a file
that does not open.

Two routes:

* ``POST /repair/check`` ``{data_b64, name?}`` → ``{ok, findings, counts}``:
  the diagnosis alone, fast (the page asks it after every open, to say when a
  file opened but lost something).
* ``POST /repair/make`` ``{data_b64, name?, reference_b64?, reference_name?,
  choices?, at?}`` → ``{ok, result, data_b64, saved, reference}``: the repair
  with the person's choices and the good copy beside, the repaired bytes
  (base64) and what is in them per graph. What the page shows is what it
  writes: the bytes of this answer, never a second run.

501 with a sentence when the s3Dgraphy beside the bridge has no repairer
(older than MICRO-RIP1).
"""
from __future__ import annotations

import base64
import json
from typing import Any, Dict, Optional, Tuple

#: a file larger than this is not carried (the largest study measured is 4.7 MB)
MAX_BYTES = 256 * 1024 * 1024


def _module():
    try:
        from s3dgraphy import repair  # noqa: PLC0415
    except ImportError:
        return None
    return repair


def _bytes(body: Dict[str, Any], key: str) -> Optional[bytes]:
    raw = body.get(key)
    if raw is None or raw == "":
        return None
    if not isinstance(raw, str):
        raise ValueError(f"{key} must be base64 text")
    data = base64.b64decode(raw.encode("ascii"), validate=False)
    if len(data) > MAX_BYTES:
        raise ValueError(f"{key}: more than {MAX_BYTES // (1024 * 1024)} MB")
    return data


def _name(body: Dict[str, Any], key: str = "name") -> Optional[str]:
    v = body.get(key)
    return str(v) if isinstance(v, str) and v.strip() else None


def _choices(body: Dict[str, Any]) -> Dict[str, str]:
    raw = body.get("choices")
    if not isinstance(raw, dict):
        return {}
    return {str(k): str(v) for k, v in raw.items() if isinstance(v, str) and v}


def _label(node: Dict[str, Any]) -> str:
    """A node as the person knows it: its name, else nothing (an unnamed unit
    stays unnamed — never a number made up for it)."""
    name = node.get("name")
    return str(name) if isinstance(name, str) and name.strip() else ""


def inventory(doc: Any) -> Dict[str, Dict[str, Any]]:
    """What a document holds, per graph: nodes, edges, and how many of its
    stratigraphic units have no name — said, never filled."""
    out: Dict[str, Dict[str, Any]] = {}
    if not isinstance(doc, dict):
        return out
    graphs = doc.get("graphs")
    sections = []
    if isinstance(graphs, dict):
        sections = [(str(k), v) for k, v in graphs.items() if isinstance(v, dict)]
    elif isinstance(doc.get("graph"), dict):
        g = doc["graph"]
        sections = [(str(g.get("graph_id") or "graph"), g)]
    for key, sec in sections:
        nodes = [n for n in (sec.get("nodes") or []) if isinstance(n, dict)]
        edges = [e for e in (sec.get("edges") or []) if isinstance(e, dict)]
        unnamed = sum(1 for n in nodes if not _label(n))
        out[str(sec.get("graph_id") or key)] = {
            "name": str(sec.get("name") or ""),
            "nodes": len(nodes), "edges": len(edges), "unnamed": unnamed,
        }
    return out


def _counts(findings) -> Dict[str, int]:
    c = {"does_not_open": 0, "opens_with_losses": 0, "to_review": 0}
    for f in findings:
        sev = f.get("severity") if isinstance(f, dict) else getattr(f, "severity", None)
        if sev in c:
            c[sev] += 1
    return c


def check_answer(body: Dict[str, Any]) -> Tuple[int, Dict[str, Any]]:
    mod = _module()
    if mod is None:
        return 501, {"ok": False, "error": "this s3Dgraphy has no repairer (older than MICRO-RIP1)"}
    try:
        data = _bytes(body, "data_b64")
    except ValueError as exc:
        return 400, {"ok": False, "error": str(exc)}
    if data is None:
        return 400, {"ok": False, "error": "{data_b64} wanted: the bytes of the file"}
    findings = [f.as_dict() for f in mod.diagnose(data, name=_name(body))]
    return 200, {"ok": True, "findings": findings, "counts": _counts(findings)}


def make_answer(body: Dict[str, Any]) -> Tuple[int, Dict[str, Any]]:
    mod = _module()
    if mod is None:
        return 501, {"ok": False, "error": "this s3Dgraphy has no repairer (older than MICRO-RIP1)"}
    try:
        data = _bytes(body, "data_b64")
        reference = _bytes(body, "reference_b64")
    except ValueError as exc:
        return 400, {"ok": False, "error": str(exc)}
    if data is None:
        return 400, {"ok": False, "error": "{data_b64} wanted: the bytes of the file"}
    at = body.get("at") if isinstance(body.get("at"), str) and body.get("at") else None
    result = mod.repair(data, choices=_choices(body), reference=reference,
                        name=_name(body), at=at)
    out = result.as_dict()
    out.pop("document", None)
    saved = inventory(result.document) if result.document is not None else {}
    ref_info = None
    if reference is not None:
        try:
            ref_doc = json.loads(reference.decode("utf-8-sig"))
        except Exception:  # noqa: BLE001 — the repairer says it in its findings
            ref_doc = None
        ref_info = {"name": _name(body, "reference_name"), "bytes": len(reference),
                    "graphs": inventory(ref_doc)}
    return 200, {
        "ok": True,
        "result": out,
        "counts": _counts(out.get("findings") or []),
        "data_b64": base64.b64encode(result.data).decode("ascii") if result.data is not None else None,
        "bytes": len(result.data) if result.data is not None else 0,
        "saved": saved,
        "before": len(data),
        "reference": ref_info,
    }


ROUTES = {"/repair/check": check_answer, "/repair/make": make_answer}


def route(handler, route_name, raw):
    """The bridge's POST_ROUTES entry: fn(handler, route, raw)."""
    try:
        body = json.loads(raw.decode("utf-8")) if raw else {}
    except Exception as exc:  # noqa: BLE001
        handler._json({"ok": False, "error": f"invalid JSON body: {exc}"}, 400)
        return
    if not isinstance(body, dict):
        handler._json({"ok": False, "error": "a JSON object wanted"}, 400)
        return
    try:
        status, out = ROUTES[route_name](body)
    except Exception as exc:  # pragma: no cover — the repairer never raises; surfaced anyway
        status, out = 500, {"ok": False, "error": f"repair failed: {exc}"}
    handler._json(out, status)
