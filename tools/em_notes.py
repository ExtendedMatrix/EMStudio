"""MICRO-PT145 (E.D., 28 Dec 2026) · the working notes behind the page: s3Dgraphy
does it (``api.write_notes``, ``api.plan_notes_recovery``, ``api.recover_notes``),
these routes carry it. Nothing is written on the disk.

* ``POST /notes/export``  ``{doc, format: xlsx|csv, state?}`` → the file's bytes;
* ``POST /notes/plan``    ``{doc, graphml, graph_id?, include?, filename?}`` → the plan;
* ``POST /notes/recover`` the same → ``{plan, nodes, edges, imported_notes}``: what is
  added to the study, for the page to write in one step that can be undone, and the
  list of the notes already taken (s3Dgraphy MICRO-COL12), for the file.
"""

from __future__ import annotations

import inspect
import json
import os
import tempfile

from s3dgraphy import api

MIME = {"csv": "text/csv; charset=utf-8",
        "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}


def export(body):
    """→ ``(bytes, how many notes)``"""
    fmt = str(body.get("format") or "xlsx").lower()
    if fmt not in MIME:
        raise ValueError(f"notes are written to xlsx or csv, not {fmt!r}")
    graph, _warnings = api.load_emjson(body["doc"])
    with tempfile.TemporaryDirectory(prefix="em-notes-") as d:
        path = os.path.join(d, f"notes.{fmt}")
        n = api.write_notes(graph, path, state=body.get("state") or None)
        with open(path, "rb") as fh:
            return fh.read(), n


def _section(doc, gid):
    graphs = doc.get("graphs")
    return graphs[gid] if isinstance(graphs, dict) and gid in graphs else doc["graph"]


def _args(body):
    out = {"graph_id": body.get("graph_id") or None, "include": body.get("include") or ()}
    # an older s3Dgraphy keeps no name of the file
    if body.get("filename") and "filename" in inspect.signature(api.recover_notes).parameters:
        out["filename"] = os.path.basename(str(body["filename"]))
    return out


def plan(body):
    return {"ok": True, "plan": api.plan_notes_recovery(body["doc"], body["graphml"], **_args(body))}


def recover(body):
    doc = body["doc"]
    out, report = api.recover_notes(doc, body["graphml"], **_args(body))
    if not report["counts"].get("add"):
        return {"ok": True, "plan": report, "nodes": [], "edges": [], "imported_notes": out.get("imported_notes") or []}
    old, new = _section(doc, report["graph_id"]), _section(out, report["graph_id"])
    k, e = len(old.get("nodes") or []), len(old.get("edges") or [])
    return {"ok": True, "plan": report, "nodes": new["nodes"][k:], "edges": new["edges"][e:],
            "imported_notes": out.get("imported_notes") or []}


def route(handler, name, raw):
    try:
        body = json.loads(raw.decode("utf-8")) if raw else {}
        if name == "/notes/export":
            data, n = export(body)
            fmt = str(body.get("format") or "xlsx").lower()
            handler.send_response(200)
            handler._cors()
            handler.send_header("Content-Type", MIME[fmt])
            handler.send_header("X-EM-Notes", str(n))
            handler.send_header("Access-Control-Expose-Headers", "X-EM-Notes")
            handler.send_header("Content-Length", str(len(data)))
            handler.end_headers()
            handler.wfile.write(data)
            return
        handler._json(plan(body) if name == "/notes/plan" else recover(body), 200)
    except ImportError as exc:
        handler._fail(501, f"this bridge cannot write the table: {exc}")
    except (KeyError, ValueError) as exc:
        handler._fail(400, str(exc.args[0] if exc.args else exc))
    except Exception as exc:  # pragma: no cover — surface to the UI
        import traceback
        traceback.print_exc()
        handler._fail(500, f"notes failed: {exc}")
