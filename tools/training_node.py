"""MICRO-PT110 (E.D., 25 Dec 2026) · THE NODE'S HALF OF THE TRAINING, AS A
REFERENCE: the contract of ``sistema/handoff/2026-12-23-per-la-chat-del-server-
la-scorta-del-nodo.md`` served by a small HTTP server, so that EMStudio's page
can be proved against it without the bridge (``frontend/scripts/
check-training-web.mjs``) and the server's chat has a model that runs.

It is NOT the server. The StratiGraph node implements these routes in its own
app (FastAPI), with the same engine file (``tools/em_training.py``, taken as
it is) and the same fixture (``frontend/testdata/training-contract.json``).

    python tools/training_node.py --store <folder> [--port 0] [--prefix /em]
                                  [--dist frontend/dist] [--old]

``<folder>`` holds the node's copy: ``catalogo.json`` (em-training's shape)
and the ``<id>.emtraining`` packages beside it, plus ``scorta.meta.json``
``{taken_at, online: {<id>: {sha256, release}}}`` (what the copy is of, and
what the network has that is newer: written by whoever fills the store).

Routes (under ``--prefix``, the node's ``/em``):

* ``GET  /v1/training/catalog`` — the catalogue, each ``url`` pointing at the
  node, with ``taken_at`` and ``source`` (``node``) and, per path, ``newer``
  when the network has another release;
* ``GET  /v1/training/<id>.emtraining`` — the package, byte for byte;
* ``POST /v1/training/open`` and ``/v1/training/check`` — ``em_training.answer``
  with ``resolve`` (the store) and NO ``fetch``: an address is refused;
* ``GET  /v1/scorta`` — what the store holds (this reference: the training);
* ``GET  /studio/…`` — EMStudio's built page (``--dist``), as the node serves it.

``--old``: a node before the contract — every ``/v1/training/*`` and
``/v1/scorta`` answer 404. Reading is public; a bearer, when sent, is only
counted (``X-Seen-Bearer`` in the log), never required: the corrections stay
sealed whoever asks.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import mimetypes
import os
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import em_training  # noqa: E402

LOG: list = []


def load_store(folder: str) -> dict:
    cat = json.load(open(os.path.join(folder, "catalogo.json"), encoding="utf-8"))
    meta_p = os.path.join(folder, "scorta.meta.json")
    meta = json.load(open(meta_p, encoding="utf-8")) if os.path.exists(meta_p) else {}
    return {"folder": folder, "catalogue": cat, "meta": meta}


def package_bytes(store: dict, pid: str):
    e = em_training.entry_of(store["catalogue"], pid)
    if not e:
        return None
    f = os.path.join(store["folder"], f"{pid}.emtraining")
    if not os.path.exists(f):
        return None
    return open(f, "rb").read(), e.get("sha256")


def make_handler(store: dict, prefix: str, dist: str | None, old: bool):
    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):  # quiet
            pass

        def _cors(self):
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")

        def _json(self, obj, status=200):
            b = json.dumps(obj, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(b)))
            self._cors()
            self.end_headers()
            self.wfile.write(b)

        def _seen(self, method):
            LOG.append({"method": method, "path": self.path, "bearer": bool(self.headers.get("Authorization")),
                        "token_in_url": "token=" in self.path or "access_token" in self.path})

        def do_OPTIONS(self):
            self.send_response(204)
            self._cors()
            self.end_headers()

        def _base(self, origin_path: str) -> str:
            host = self.headers.get("Host") or "127.0.0.1"
            return f"http://{host}{prefix}"

        def do_GET(self):
            self._seen("GET")
            p = self.path.split("?", 1)[0]
            if p == "/__log":
                return self._json({"log": LOG})
            if not p.startswith(prefix + "/"):
                return self._json({"ok": False, "error": "not here"}, 404)
            p = p[len(prefix):]
            if p.startswith("/studio"):
                return self._static(p[len("/studio"):])
            if old and (p.startswith("/v1/training") or p == "/v1/scorta"):
                return self._json({"detail": "Not Found"}, 404)
            if p == "/v1/training/catalog":
                base = self._base(p)
                meta = store["meta"]
                paths = []
                for e in store["catalogue"].get("paths") or []:
                    e2 = dict(e)
                    e2["url"] = f"{base}/v1/training/{e['id']}.emtraining"
                    e2["origin_url"] = e.get("url")
                    on = (meta.get("online") or {}).get(e["id"])
                    if on and on.get("sha256") and on["sha256"] != e.get("sha256"):
                        e2["newer"] = {"release": on.get("release"), "sha256": on["sha256"]}
                    paths.append(e2)
                return self._json({"paths": paths, "taken_at": meta.get("taken_at"), "source": "node",
                                   "engine": em_training.ENGINE_VERSION})
            if p.startswith("/v1/training/") and p.endswith(".emtraining"):
                pid = p[len("/v1/training/"):-len(".emtraining")]
                got = package_bytes(store, pid)
                if not got:
                    return self._json({"ok": False, "error": f"no path «{pid}» here", "code": "unknown_id", "engine": em_training.ENGINE_VERSION}, 404)
                b = got[0]
                self.send_response(200)
                self.send_header("Content-Type", "application/zip")
                self.send_header("Content-Length", str(len(b)))
                self._cors()
                self.end_headers()
                self.wfile.write(b)
                return
            if p == "/v1/scorta":
                items = []
                for e in store["catalogue"].get("paths") or []:
                    got = package_bytes(store, e["id"])
                    items.append({"id": f"training:{e['id']}", "kind": "training", "version": e.get("release"),
                                  "bytes": len(got[0]) if got else 0, "sha256": e.get("sha256"),
                                  "taken_at": store["meta"].get("taken_at"), "state": "ok" if got else "missing"})
                return self._json({"items": items, "taken_at": store["meta"].get("taken_at"), "missing": [],
                                   "list": "scorta.json"})
            return self._json({"ok": False, "error": "not here"}, 404)

        def do_POST(self):
            self._seen("POST")
            p = self.path.split("?", 1)[0]
            n = int(self.headers.get("Content-Length") or 0)
            raw = self.rfile.read(n) if n else b""
            if not p.startswith(prefix + "/"):
                return self._json({"ok": False, "error": "not here"}, 404)
            p = p[len(prefix):]
            if old and p.startswith("/v1/training"):
                return self._json({"detail": "Not Found"}, 404)
            if p in ("/v1/training/open", "/v1/training/check"):
                status, out = em_training.answer(p, raw, fetch=None, resolve=lambda pid: package_bytes(store, pid))
                return self._json(out, status)
            return self._json({"ok": False, "error": "not here"}, 404)

        def _static(self, rel: str):
            if not dist:
                return self._json({"ok": False}, 404)
            rel = rel.lstrip("/") or "index.html"
            f = os.path.normpath(os.path.join(dist, rel))
            if not f.startswith(os.path.normpath(dist)) or not os.path.isfile(f):
                return self._json({"ok": False}, 404)
            b = open(f, "rb").read()
            self.send_response(200)
            self.send_header("Content-Type", mimetypes.guess_type(f)[0] or "application/octet-stream")
            self.send_header("Content-Length", str(len(b)))
            self.end_headers()
            self.wfile.write(b)

    return H


def main(argv=None) -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--store", required=True)
    ap.add_argument("--port", type=int, default=0)
    ap.add_argument("--prefix", default="/em")
    ap.add_argument("--dist", default=None)
    ap.add_argument("--old", action="store_true")
    ap.add_argument("--s3dgraphy", default=None, help="s3Dgraphy's src/, when it is not installed")
    a = ap.parse_args(argv)
    if a.s3dgraphy:
        sys.path.insert(0, a.s3dgraphy)
    srv = ThreadingHTTPServer(("127.0.0.1", a.port), make_handler(load_store(a.store), a.prefix.rstrip("/"), a.dist, a.old))
    print(json.dumps({"port": srv.server_address[1], "engine": em_training.ENGINE_VERSION}), flush=True)
    srv.serve_forever()


def sha256_of(path: str) -> str:
    return hashlib.sha256(open(path, "rb").read()).hexdigest()


if __name__ == "__main__":
    main()
