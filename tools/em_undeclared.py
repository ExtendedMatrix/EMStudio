"""MICRO-PYA4 (E.D., 29 Dec 2026) · the keys of ``node.data`` the datamodel does
not declare: s3Dgraphy says which (``s3dgraphy.undeclared``, MICRO-PYA1), these
routes carry it. No file and no document is written: the page takes the keys out
of its own graph, as one step of undo.

* ``POST /undeclared/list`` ``{graphs: {<id>: [node, …]}}`` → ``{ok, rows}``, a row
  ``{graph, node_type, key, nodes, names}`` per graph, type of node and key
  (``undeclared_in_payloads``);
* ``POST /undeclared/remove`` ``{graphs, entries: [[node_type, key], …]}`` →
  ``{ok, rows}``: what ``remove_undeclared`` took out of a copy of those nodes. A key
  that is declared, or known to the library, is never in the answer.

501 when the s3Dgraphy of the bridge has no ``undeclared`` (1.6.0.dev251 and older).
"""

from __future__ import annotations

import json
from types import SimpleNamespace


def _module():
    try:
        from s3dgraphy import undeclared  # noqa: PLC0415
    except ImportError:
        return None
    return undeclared


def _graphs(body):
    graphs = body.get("graphs") if isinstance(body, dict) else None
    if not isinstance(graphs, dict) or not all(isinstance(v, list) for v in graphs.values()):
        raise ValueError("{graphs: {id: [node, …]}} wanted")
    return {str(g): [n for n in nodes if isinstance(n, dict)] for g, nodes in graphs.items()}


def listed(body, lib):
    return [{"graph": gid, **row} for gid, nodes in _graphs(body).items()
            for row in lib.undeclared_in_payloads(nodes)]


def removed(body, lib):
    by_type = {}
    for entry in body.get("entries") or []:
        node_type, key = entry
        by_type.setdefault(str(node_type), set()).add(str(key))
    rows = []
    for gid, nodes in _graphs(body).items():
        for node_type, keys in sorted(by_type.items()):
            # the library filters by key alone: it is given the nodes of one type at a time.
            # What it reads of a graph is `nodes`, and of a node these five
            graph = SimpleNamespace(nodes=[
                SimpleNamespace(node_id=n.get("id"), name=n.get("name"), node_type=node_type,
                                data=n["data"], attributes=None)
                for n in nodes if n.get("node_type") == node_type and isinstance(n.get("data"), dict)])
            rows += [{"graph": gid, **row} for row in lib.remove_undeclared(graph, keys)]
    return rows


def route(handler, name, raw):
    lib = _module()
    if lib is None:
        handler._json({"ok": False, "error": "this s3Dgraphy has no `undeclared` (MICRO-PYA1, after 1.6.0.dev251)"}, 501)
        return
    try:
        body = json.loads(raw.decode("utf-8")) if raw else {}
        rows = removed(body, lib) if name.endswith("/remove") else listed(body, lib)
        handler._json({"ok": True, "rows": rows}, 200)
    except (KeyError, TypeError, ValueError) as exc:
        handler._json({"ok": False, "error": str(exc)}, 400)
    except Exception as exc:  # pragma: no cover — surface to the UI
        import traceback
        traceback.print_exc()
        handler._json({"ok": False, "error": f"{type(exc).__name__}: {exc}"}, 500)
