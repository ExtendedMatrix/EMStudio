"""MICRO-PT146 (E.D., 28 Dec 2026) · the pieces of the simulation of an event:
s3Dgraphy says which are found, hypothesised, still, missing
(``api.simulation_pieces``), this route carries it. Nothing is written.

* ``POST /simulation/pieces``  ``{doc, event, glb}`` → ``{ok, pieces}``;
  ``glb`` in base64: the page sends the head of the file (its JSON), never the
  geometry, which the library does not read.
"""

from __future__ import annotations

import base64
import json

from s3dgraphy import api


def pieces(body):
    graph, _warnings = api.load_emjson(body["doc"])
    return {"ok": True, "pieces": api.simulation_pieces(graph, str(body["event"]), base64.b64decode(body["glb"]))}


def route(handler, name, raw):
    try:
        handler._json(pieces(json.loads(raw.decode("utf-8")) if raw else {}), 200)
    except (KeyError, ValueError) as exc:
        handler._fail(400, str(exc.args[0] if exc.args else exc))
    except Exception as exc:  # pragma: no cover — surface to the UI
        import traceback
        traceback.print_exc()
        handler._fail(500, f"{type(exc).__name__}: {exc}")
