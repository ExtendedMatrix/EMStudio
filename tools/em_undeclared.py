"""MICRO-PYA4 (E.D., 29 Dec 2026) · the keys of ``node.data`` the datamodel does
not declare: s3Dgraphy says which (``s3dgraphy.undeclared``, MICRO-PYA1), these
routes carry it. No file and no document is written: the page takes the keys out
of its own graph, as one step of undo.

* ``POST /undeclared/list`` ``{graphs: {<id>: [node, …]}}`` → ``{ok, rows}``, a row
  ``{graph, node_type, key, nodes, names}`` per graph, type of node and key
  (``undeclared_in_payloads``);
* ``POST /undeclared/remove`` ``{graphs, entries: [[node_type, key], …]}`` →
  ``{ok, rows}``: what ``remove_undeclared`` took out of a copy of those nodes. A key
  that is declared, or known to the library, is never in the answer;
* ``POST /undeclared/move`` ``{graphs: {<id>: {nodes, edges}}, entries}`` →
  ``{ok, rows, deltas: {<id>: delta}, noted}`` (MICRO-PYA8): the information of those
  keys as nodes and edges, by ``s3dgraphy.data_to_nodes.migrate`` on a copy; ``rows``
  as ``list`` says them, ``delta`` in the shape of /property-source.

A row of ``list`` says ``movable`` when the library has a place in the graph for the
key: such a key is moved, and ``remove`` never takes it out.

It says ``held`` when the library has a place for that key on OTHER types of node (an
author, a date, a licence… on a node that cannot carry one): it stays where it is,
neither moved nor taken out (MICRO-PT153: no click removes such a datum).

501 when the s3Dgraphy of the bridge has no ``undeclared`` (1.6.0.dev251 and
older); a library without ``data_to_nodes`` (1.6.0.dev252 and older) lists no key as
``movable``, and ``move`` answers 501.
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


def _movable():
    try:
        from s3dgraphy.data_to_nodes import movable  # noqa: PLC0415
    except ImportError:
        return lambda _type, _key: False
    return movable


def _placed():
    """Every key the library has a place for, on some type of node."""
    try:
        from s3dgraphy.data_to_nodes import MOVES  # noqa: PLC0415
    except ImportError:
        return frozenset()
    return frozenset(k for moves in MOVES.values() for k in moves) | {"author"}


def listed(body, lib):
    movable, placed = _movable(), _placed()

    def how(node_type, key):
        can = movable(node_type, key)
        return {"movable": can, "held": not can and key in placed}

    return [{"graph": gid, **row, **how(row["node_type"], row["key"])}
            for gid, nodes in _graphs(body).items() for row in lib.undeclared_in_payloads(nodes)]


def moved(body, lib, maps, changes):
    """The deltas that bring the asked keys into nodes and edges. ``maps`` and
    ``changes``: the bridge's own em.json maps and field diff."""
    from s3dgraphy import api  # noqa: PLC0415
    from s3dgraphy.data_to_nodes import migrate, movable  # noqa: PLC0415
    wanted = {(str(t), str(k)) for t, k in body.get("entries") or []}
    wanted = {e for e in wanted if movable(*e)}
    sections = body.get("graphs")
    if not isinstance(sections, dict) or not all(
            isinstance(s, dict) and isinstance(s.get("nodes"), list) for s in sections.values()):
        raise ValueError("{graphs: {id: {nodes, edges}}} wanted")
    rows, deltas, noted = [], {}, 0
    for gid, section in sections.items():
        here = [r for r in lib.undeclared_in_payloads(section["nodes"]) if (r["node_type"], r["key"]) in wanted]
        if not here:
            continue
        graph, _warnings = api.load_emjson({"header": {"format": "em.json", "version": "1.1"},
                                            "graph": {"graph_id": gid, **section}})
        nodes0, edges0 = maps(api, graph)
        noted += len(migrate(graph, wanted)["noted"])
        nodes1, edges1 = maps(api, graph)
        delta = {
            "add_nodes": [nodes1[i] for i in nodes1 if i not in nodes0],
            "remove_nodes": [i for i in nodes0 if i not in nodes1],
            "set_fields": [{"node": i, **c} for i in nodes1 if i in nodes0 for c in changes(nodes0[i], nodes1[i])],
            "add_edges": [edges1[i] for i in edges1 if i not in edges0],
            "remove_edges": [edges0[i] for i in edges0 if i not in edges1],
            "edge_attributes": [{"edge": edges1[i], "attributes": edges1[i].get("attributes") or {},
                                 "before": edges0[i].get("attributes") or {}}
                                for i in edges1 if i in edges0
                                and (edges0[i].get("attributes") or {}) != (edges1[i].get("attributes") or {})],
        }
        # what the page would write must stand on nodes the page has
        there = {n.get("id") for n in section["nodes"] if isinstance(n, dict)} | {n["id"] for n in delta["add_nodes"]}
        loose = [e["id"] for e in delta["add_edges"] if e["source"] not in there or e["target"] not in there]
        if loose:
            raise ValueError(f"{gid}: relations towards nodes that are not in the page: {', '.join(loose[:3])}")
        rows += [{"graph": gid, **r} for r in here]
        deltas[gid] = delta
    return {"rows": rows, "deltas": deltas, "noted": noted}


def removed(body, lib):
    by_type, movable, placed = {}, _movable(), _placed()
    for entry in body.get("entries") or []:
        node_type, key = entry
        # it has a place, here or on other types of node: never deleted
        if not movable(str(node_type), str(key)) and str(key) not in placed:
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


def route(handler, name, raw, maps=None, changes=None):
    lib = _module()
    if lib is None:
        handler._json({"ok": False, "error": "this s3Dgraphy has no `undeclared` (MICRO-PYA1, after 1.6.0.dev251)"}, 501)
        return
    try:
        body = json.loads(raw.decode("utf-8")) if raw else {}
        if name.endswith("/move"):
            try:
                import s3dgraphy.data_to_nodes  # noqa: F401, PLC0415
            except ImportError:
                handler._json({"ok": False, "error": "this s3Dgraphy has no `data_to_nodes` (MICRO-PYA8, after 1.6.0.dev252)"}, 501)
                return
            handler._json({"ok": True, **moved(body, lib, maps, changes)}, 200)
            return
        rows = removed(body, lib) if name.endswith("/remove") else listed(body, lib)
        handler._json({"ok": True, "rows": rows}, 200)
    except (KeyError, TypeError, ValueError) as exc:
        handler._json({"ok": False, "error": str(exc)}, 400)
    except Exception as exc:  # pragma: no cover — surface to the UI
        import traceback
        traceback.print_exc()
        handler._json({"ok": False, "error": f"{type(exc).__name__}: {exc}"}, 500)
