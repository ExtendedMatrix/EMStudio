"""MICRO-LF3 · a FAKE node on the loopback for check-where-files-bridge.mjs: one
room (`r1`) whose document and store are given on the command line —
GET /v1/rooms/r1/document, GET|HEAD /v1/rooms/r1/asset/sha256:<hex>,
POST /v1/assets/held (MICRO-LF2 p.6). Nothing else; never a real node."""
import hashlib, json, os, sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

port, doc_path, store_dir = int(sys.argv[1]), sys.argv[2], sys.argv[3]
STORE = {}
for name in os.listdir(store_dir):
    p = os.path.join(store_dir, name)
    STORE[hashlib.sha256(open(p, "rb").read()).hexdigest()] = p


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _send(self, code, body=b"", ctype="application/json"):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        if self.path == "/v1/rooms/r1/document":
            self._send(200, json.dumps({"doc": json.load(open(doc_path)), "cursor": 1}).encode())
            return
        if self.path.startswith("/v1/rooms/r1/asset/sha256:"):
            hexd = self.path.rsplit(":", 1)[1]
            if hexd in STORE:
                self._send(200, open(STORE[hexd], "rb").read(), "application/octet-stream")
                return
        self._send(404, b'{"detail":"not here"}')

    def do_POST(self):
        if self.path == "/v1/assets/held":
            n = int(self.headers.get("Content-Length", 0))
            refs = json.loads(self.rfile.read(n) or b"{}").get("refs") or []
            held = [{"ref": r, "size": os.path.getsize(STORE[r.split(":")[-1]])} for r in refs if r.split(":")[-1] in STORE]
            missing = [r for r in refs if r.split(":")[-1] not in STORE]
            self._send(200, json.dumps({"asked": len(refs), "held": held, "missing": missing, "refused": [], "unread": [], "invalid": []}).encode())
            return
        self._send(404, b"{}")


ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()
