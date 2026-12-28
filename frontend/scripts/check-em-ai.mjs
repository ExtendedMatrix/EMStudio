#!/usr/bin/env node
// MICRO-AI3 (E.D., 22 Dec 2026) · em.ai — the models from EM Python, for
// StratiMiner as an extension. A REAL bridge (tools/em_bridge.py over
// s3Dgraphy's em), the provider `echo`, a FAKE node, no real provider:
//
//   1. the wiring: em_ai.py, the host gives em.ai, the run's calls in its DTC,
//      the page sends room + ai (never a key), level 111 in three places,
//      s3Dgraphy declares the interface and makes no call;
//   2. offline (echo): ask → {answer, answered_by, call_ref local:…, seconds,
//      tokens estimated, warning None}; json_schema parsed and checked; the
//      local receipt on disk (no prompt in it); a job's ceiling refuses the
//      next ask with its sentence; usage; Qwen refused; deposit without a node
//      refused; an em.write after an ask: its DTC names the model and the receipt;
//   3. a fake node: POST /v1/ask with role, room, job, model and the person's
//      token; the caveat becomes the warning, stronger with the embargo holder;
//      the 409 is an error that leaves the «yes» to the person; POST
//      /v1/ask/jobs, GET /v1/ask/usage; the deposit: dtc FIRST, then the file,
//      model_call = the call_ref, the room's; a local receipt refused; the token
//      in no answer of /py/*;
//   4. the skeleton (examples/stratiminer-skeleton) from the development
//      folder: its command reads the source, asks with a schema, writes ONE
//      step (offline) or a PROPOSAL (bound to a room), its DTC naming the
//      plugin, the model and the receipt; its types read from the datamodel;
//   5. MICRO-PT101 · the person's «yes» to a third party's service: the 409
//      carries the question; a plugin that tries to give it (an argument, a
//      route without the secret) fails; a plugin without «models» is refused;
//      the page's yes sends it (accept_external), is written in the DTC and in
//      the receipts; it does not pass to another service, another study,
//      another embargo; the no is written; a session closed forgets it; the
//      AI routes take it only with the secret; the local warning before the
//      first call; the page's ConsentBook and the bridge's key agree; what a
//      model writes in a room stays out of the saved file (DocumentStore).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { part } from "./esito.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
let checks = 0;
const fail = (m) => { console.error(`check-em-ai: FAIL ${m}`); process.exit(1); };
const ok = (c, m) => { if (!c) fail(m); checks++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}\n  got  ${JSON.stringify(a)}\n  want ${JSON.stringify(b)}`);
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

// ── 1 · the wiring ──────────────────────────────────────────────────────────
const emAi = read("tools/em_ai.py"), emPy = read("tools/em_py.py"), llm = read("tools/llm_provider.py");
const bridge = read("tools/em_bridge.py"), main = read("frontend/src/main.ts"), pys = read("frontend/src/py-session.ts");
ok(/class EMStudioAI/.test(emAi) && /def ask\(self, text: str, role: Optional\[str\] = None, model: Optional\[str\] = None,\s*system: Optional\[str\] = None, context: Optional\[Dict\[str, Any\]\] = None,\s*job: Any = None, json_schema: Optional\[Dict\[str, Any\]\] = None\)/.test(emAi),
   "em_ai.py: em.ai.ask with the MICRO's signature");
for (const m of ["sources", "models", "job", "usage", "deposit"]) ok(new RegExp(`def ${m}\\(self`).test(emAi), `em_ai.py: em.ai.${m}`);
ok(!/\bem\.write\b|apply_delta/.test(emAi.replace(/"""[\s\S]*?"""/g, "").replace(/#.*$/gm, "")), "em_ai.py writes nothing into the graph (no em.write, no delta)");
ok(/self\.ai = em_ai\.EMStudioAI\(run\)/.test(emPy) && /em_ai\.install\(em\)/.test(emPy), "em_py: the host gives em.ai (and an older s3Dgraphy gets it too)");
ok(/params\["model_calls"\]/.test(emPy) && /self\.ai_calls: List/.test(emPy), "em_py: the run's calls go into its em.write DTC");
ok(/def take_ai/.test(emPy) && /s\.take_ai\(body\)/.test(emPy), "em_py: room and ai taken at the opening and on every request");
ok(/room: \(\) => \(sync\.connected \? sync\.room : null\)/.test(main) && /prepare: \(\) => syncLlmNode\(\)/.test(main), "main.ts: the room, the node handed over before a session");
ok(/ai: \(\) => \(\{ provider: getSettings\(\)\.ai\.provider/.test(main) && !/ai: \(\) => \(\{[^}]*key/i.test(main), "main.ts: the provider and model, never a key");
ok(/private aiWire\(\)/.test(pys) && /\.\.\.this\.aiWire\(\), session: this\.id/.test(pys), "py-session.ts: room and ai on the opening and on every request");
{ const lv = [/^BRIDGE_LEVEL = (\d+)/m.exec(bridge)?.[1], /^LEVEL = (\d+)/m.exec(emPy)?.[1], /BRIDGE_LEVEL_WANTED = (\d+)/.exec(main)?.[1]].map(Number);
  // MICRO-PT99 moved the level on (112, /graph/source-list): em.ai's at 111 or after, the three equal
  ok(lv[0] >= 111 && lv[0] === lv[1] && lv[1] === lv[2], `level ≥ 111 and the same in bridge, em_py, page (${lv.join(", ")})`); }
ok(/def node_ask\(/.test(llm) && /def node_open_job\(/.test(llm) && /def node_usage\(/.test(llm) && /def node_deposit\(/.test(llm), "llm_provider: the node's doors");
{ const askSrc = llm.slice(llm.indexOf("def node_ask("), llm.indexOf("def node_open_job("));
  // MICRO-PT101 · accept_external only inside send(accept), which only _ask_with_consent calls with True
  ok(/def send\(accept: bool\)/.test(askSrc) && /_ask_with_consent\(send\)/.test(askSrc) && !/accept=True|send\(True\)/.test(askSrc),
     "node_ask says the yes only through _ask_with_consent (the person's consent of the request)"); }
ok(/def _ask_with_consent\(/.test(llm) && /if not _consented\(request\):/.test(llm), "llm_provider: the 409 goes on only with a consent that matches");
ok(!/accept_external|consent/.test((/def ask\(self, text[^)]*\)/.exec(emAi) ?? [""])[0]), "em.ai.ask has no argument for the yes");
ok(/NEVER_ARMED = new Set\(\["ai-consent"\]\)/.test(read("frontend/src/app-dialog.ts")), "app-dialog: no script arms the window of the yes");
ok(/kind: "ai-consent"/.test(main) && /danger: true, kind: "ai-consent"/.test(main), "main.ts: the window, «Cancel» the default (danger: the focus on Cancel)");
for (const f of ["/stratiminer-extract", "/generate-narrative-draft", "/propose-translation", "/propose-reading"])
  ok(main.includes(`aiFetch("${f}"`), `main.ts: ${f} through aiFetch (the node's question asked in the window)`);
ok(/setProxyStatusConsent\(/.test(main) && /ai_consent: consentHooks!\.wire\(\)/.test(read("frontend/src/proxy-status-ui.ts")), "the AI scouting of the proxies asks the same window");
{ const i18n = read("frontend/src/i18n.ts");
  for (const k of ["ai.consent.title", "ai.consent.send", "ai.consent.cancel", "ai.consent.holds", "ext.perm.models", "ai.local.first"])
    ok((i18n.match(new RegExp(`"${k.replace(/\./g, "\\.")}":`, "g")) ?? []).length === 2, `i18n: ${k} in EN and IT`);
  ok(i18n.includes('"ext.perm.models": "may send text to the language models"') && i18n.includes('"ext.perm.models": "può mandare testo ai modelli linguistici"'),
     "the trust window says «models» in EN + IT"); }
ok(/permLine\(t, p, String\(why\)\)/.test(read("frontend/src/extensions-window.ts")), "extensions-window: every permission with its words");
ok(/body\["model"\] = self\.choice/.test(llm), "stratigraph-node sends the model chosen as `model` (the node's AskIn)");
const skel = read("examples/stratiminer-skeleton/em-extension.toml");
ok(/id = "stratiminer-skeleton"/.test(skel) && /kind = "path"/.test(skel) && !/network\s*=/.test(skel), "the skeleton: a path slot, NO network permission (the bridge calls)");
ok(/^\s*models = "/m.test(skel), "the skeleton declares the permission «models» (MICRO-PT101)");
ok(/license = \["SPDX:GPL-3\.0-or-later"\]/.test(skel) && /^\s+GNU GENERAL PUBLIC LICENSE\s+Version 3, 29 June 2007/.test(read("examples/stratiminer-skeleton/LICENSE"))
   && /^# SPDX-License-Identifier: GPL-3\.0-or-later/.test(read("examples/stratiminer-skeleton/stratiminer_skeleton/__init__.py")),
   "the skeleton is GPL-3.0-or-later: manifest, LICENSE, header");
ok(!/\bMIT\b/.test(skel + read("examples/stratiminer-skeleton/LICENSE") + read("docs/em-ai.md") + read("docs/em-ai.it.md")), "no MIT left in the skeleton and its docs");
const skelPy = read("examples/stratiminer-skeleton/stratiminer_skeleton/__init__.py");
ok(/em\.catalogs\.node_types\(\)/.test(skelPy) && !/"US", "USV/.test(skelPy), "the skeleton reads the unit types from the datamodel");
for (const f of ["docs/em-ai.md", "docs/em-ai.it.md"]) ok(fs.existsSync(path.join(ROOT, f)), `${f}: the page, EN + IT`);

const S3D = process.env.S3D ?? path.resolve(ROOT, "../s3Dgraphy");
const py = path.join(S3D, ".venv/bin/python");
if (fs.existsSync(path.join(S3D, "src"))) {
  const em = fs.readFileSync(path.join(S3D, "src/s3dgraphy/em/__init__.py"), "utf8");
  const host = fs.readFileSync(path.join(S3D, "src/s3dgraphy/em/host.py"), "utf8");
  ok(/class _AI:/.test(em) && /^ai = _AI\(\)/m.test(em) && /class AI\(Protocol\)/.test(host), "s3Dgraphy declares em.ai (the interface, host.AI)");
  ok(!/urllib|socket|requests/.test(em + host), "…and makes no network call"); }
if (!fs.existsSync(py)) {
  part("venv", "the live part");
  console.log(`check-em-ai: ${checks} checks passed`);
  process.exit(0);
}

// ── a fake node ─────────────────────────────────────────────────────────────
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "em-ai-"));
const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
const NODE_TOKEN = "tok-person-NEVER-SHOWN-0123";
const nodePort = await freePort();
fs.writeFileSync(path.join(dir, "node.py"), String.raw`
import http.server, json, sys, threading
seen = []
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def _send(self, code, body):
        raw = json.dumps(body).encode()
        self.send_response(code); self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(raw))); self.end_headers(); self.wfile.write(raw)
    def do_GET(self):
        if self.path == "/seen": return self._send(200, seen)
        auth = self.headers.get("authorization")
        seen.append({"m": "GET", "path": self.path, "auth": auth})
        if auth != "Bearer ${NODE_TOKEN}": return self._send(401, {"detail": "sign in"})
        if self.path == "/v1/ask/usage":
            return self._send(200, {"day": "2026-12-22", "everybody": False, "rows": [{"person": "0000-0000-0000-001X", "model": "mistral-small:24b", "calls": 3}]})
        if self.path == "/v1/models":
            return self._send(200, {"models": [{"id": "mistral-small:24b", "roles": ["translation", "sheet_and_commands"], "sovereign": True, "licence": "Apache-2.0"},
                                               {"id": "apertus:8b", "roles": ["long_reasoning"], "sovereign": False},
                                               {"id": "qwen3:8b", "roles": ["translation"], "sovereign": True}], "roles": {}})
        return self._send(404, {"detail": "no"})
    def do_POST(self):
        n = int(self.headers.get("content-length") or 0)
        raw = self.rfile.read(n)
        auth = self.headers.get("authorization"); ctype = self.headers.get("content-type", "")
        entry = {"m": "POST", "path": self.path, "auth": auth, "ctype": ctype}
        if ctype.startswith("application/json"):
            entry["body"] = json.loads(raw)
        else:
            entry["raw"] = raw.decode("utf-8", "replace")
        seen.append(entry)
        if self.path == "/v1/chat/completions":
            # an OpenAI-compatible server on this machine (MICRO-PT101: the local warning)
            return self._send(200, {"choices": [{"message": {"content": "local answer"}}]})
        if auth != "Bearer ${NODE_TOKEN}": return self._send(401, {"detail": "sign in"})
        if self.path == "/v1/ask":
            b = entry["body"]
            ext = {"claude-sonnet": "anthropic", "gpt-ext": "openai"}.get(b.get("model"))
            if ext and not b.get("accept_external"):
                holders = ["Daniel Tejerina"] if b.get("room") == "saggio-iii" else []
                tail = (" This room holds material still under embargo, deposited by " + ", ".join(holders) + ".") if holders else ""
                return self._send(409, {"detail": {"message": b["model"] + " is a third party's service (" + ext + "): what you send leaves the ecosystem and is read by whoever runs it." + tail + " Repeat the question with accept_external: true to go on",
                                                   "warning": {"external": True, "model": b["model"], "provider": ext, "room": b.get("room"), "embargo_holders": holders}}})
            if ext:
                return self._send(200, {"answer": "external says yes", "answered_by": {"id": b["model"], "runs_at": ext, "sovereign": False, "provider": ext},
                                        "caveat": {"sentence": b["model"] + " is a third party's service"}, "role": b["role"],
                                        "call_ref": "2026-12-22:ext" + ("%013x" % len(seen)), "seconds": 0.4, "tokens": {"in": 9, "out": 3}, "job": None})
            sov = b["role"] != "long_reasoning"
            mid = b.get("model") or ("mistral-small:24b" if sov else "apertus:8b")
            user = b["messages"][-1]["content"]
            schema = '"answer_schema"' in user
            answer = json.dumps({"units": [{"name": "US 1", "type": "US", "description": "humus", "after": ["US 2"]}, {"name": "US 2", "type": "US", "description": "terra bruna"}]}) if schema else "node says: " + b["role"]
            return self._send(200, {"answer": answer, "answered_by": {"id": mid, "runs_at": "node", "sovereign": sov, "provider": "ollama"},
                                    "caveat": None if sov else {"sentence": mid + " runs on this side, so nothing left — but nobody has validated it"},
                                    "role": b["role"], "call_ref": "2026-12-22:" + ("%016x" % len(seen)), "seconds": 0.5, "tokens": {"in": 10, "out": 5},
                                    "job": ({"id": b["job"], "calls": 1} if b.get("job") else None)})
        if self.path == "/v1/ask/jobs":
            b = entry["body"]
            return self._send(200, {"id": "job-node-1", "name": b["name"], "what": b.get("what", ""), "max_calls": b["max_calls"], "max_tokens": b["max_tokens"], "calls": 0, "tokens": 0})
        if self.path.startswith("/v1/rooms/") and self.path.endswith("/objects"):
            return self._send(200, {"ref": "sha256:" + "0" * 64, "created": True, "home": self.path.split("/")[3]})
        return self._send(404, {"detail": "no"})
http.server.ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), H).serve_forever()
`);
const nodeProc = spawn(py, [path.join(dir, "node.py"), String(nodePort)], { stdio: "ignore" });
const NODE = `http://127.0.0.1:${nodePort}`;

// ── the bridge ──────────────────────────────────────────────────────────────
const TOKEN = "check-em-ai-secret-0123456789";
const machine = { S3DGRAPHY_CONSOLE_DIR: path.join(dir, "console"), S3DGRAPHY_PROFILES_DIR: path.join(dir, "profiles"),
  S3DGRAPHY_EXTENSIONS_DIR: path.join(dir, "extensions"), S3DGRAPHY_PLUGINS_DIR: path.join(dir, "plugins"),
  S3DGRAPHY_PLUGINS_DATA_DIR: path.join(dir, "plugins-data"), EM_VOCABULARIES_DIR: path.join(dir, "vocab"),
  EM_BRIDGE_STATE_DIR: path.join(dir, "state"), EM_AI_DIR: path.join(dir, "ai"), EM_PY_ANSWER_S: "15",
  EM_BRIDGE_TOKEN: TOKEN, EM_LLM_PROVIDER: "echo", ANTHROPIC_API_KEY: "sk-check-not-a-key" };
const port = await freePort();
machine.PT101_BRIDGE = `http://127.0.0.1:${port}`;   // the thief plugin knows where the bridge is (not its secret)
const child = spawn(py, [path.join(ROOT, "tools/em_bridge.py"), "--port", String(port), "--s3dgraphy", path.join(S3D, "src")],
  { env: { ...process.env, ...machine }, stdio: ["ignore", "ignore", "pipe"] });
let err = "";
child.stderr.on("data", (d) => { err += d; });
const B = `http://127.0.0.1:${port}`;
const answers = [];
const post = async (route, body, auth = true) => {
  const r = await fetch(`${B}${route}`, { method: "POST", headers: { "Content-Type": "application/json", ...(auth ? { Authorization: `Bearer ${TOKEN}` } : {}) }, body: JSON.stringify(body) });
  const text = await r.text();
  answers.push(text);
  let j = {};
  try { j = JSON.parse(text); } catch { /* not JSON */ }
  return { status: r.status, j };
};
const nodeSeen = async () => (await (await fetch(`${NODE}/seen`)).json());

try {
  for (let i = 0; i < 150; i++) {
    try { if ((await fetch(`${B}/health`)).ok) break; } catch { /* not yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  for (let i = 0; i < 50; i++) {
    try { await fetch(`${NODE}/seen`); break; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  const doc = (extra = []) => ({ header: { format: "em.json", schema_version: 2, version: "1.0" },
    graph: { graph_id: "ai3", nodes: [{ id: "us9", node_type: "US", name: "US9", description: "" }, ...extra], edges: [] } });
  const embargoDoc = doc([{ id: "d1", node_type: "document", name: "D.01",
    data: { declared: { license: "CC-BY-4.0", embargo_until: "2099-01-01", author: "Daniel Tejerina" } } }]);

  // a session and a run, always with the document (no ack bookkeeping here)
  const session = async (d, extra = {}) => {
    const r = await post("/py/session", { doc: d, revision: 1, author: "0000-0000-0000-001X", lang: "en", declared: [], selection: [], ...extra });
    eq(r.status, 200, `a session opens (${JSON.stringify(r.j).slice(0, 200)})`);
    return r.j.session;
  };
  let rev = 1;
  const run = async (sid, d, code, extra = {}) => {
    rev += 1;
    const r = await post("/py/run", { session: sid, revision: rev, doc: d, code, ...extra });
    return r.j;
  };
  const value = (out) => { try { return JSON.parse(out.output.trim().split("\n").pop()); } catch { return out; } };

  // ── 2 · offline: echo ────────────────────────────────────────────────────
  let sid = await session(doc(), { ai: { provider: "echo", model: "" } });
  let out = await run(sid, doc(), `import json
r = em.ai.ask("US 1 humus\\nUS 2 terra bruna", role="translation")
print(json.dumps({k: r[k] for k in ("answer", "answered_by", "call_ref", "seconds", "tokens", "warning", "where", "role")}))`);
  let v = value(out);
  eq([out.status, v.where, v.answered_by?.id, v.answered_by?.provider, v.warning, v.role], ["done", "local", "echo-1", "echo", null, "translation"],
     "offline: em.ai.ask answers through the provider chosen (echo), no warning for echo");
  ok(/^local:\d{4}-\d{2}-\d{2}:[0-9a-f]{16}$/.test(v.call_ref ?? ""), "…a LOCAL receipt (local:<day>:<hex>)");
  ok(v.tokens?.estimated === true && v.tokens.in > 0 && typeof v.seconds === "number", "…tokens estimated and said so, seconds");
  const receipts = fs.readFileSync(path.join(machine.EM_AI_DIR, "receipts.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  eq([receipts.length, receipts[0].call_ref, receipts[0].called_by, receipts[0].model], [1, v.call_ref, "console", "echo-1"], "…the receipt on disk: the ref, who called, the model");
  ok(!/terra bruna/.test(JSON.stringify(receipts)) && /^[0-9a-f]{64}$/.test(receipts[0].prompt_sha256), "…never the prompt: its sha256");

  const SCHEMA = '{"type": "object", "required": ["units"], "properties": {"units": {"type": "array", "items": {"type": "object", "required": ["name", "type"], "properties": {"name": {"type": "string"}, "type": {"type": "string", "enum": ["US", "USVs"]}, "description": {"type": "string"}}}}}}';
  out = await run(sid, doc(), `import json
r = em.ai.ask("US 1 humus\\nUS 2 terra bruna", json_schema=${SCHEMA})
print(json.dumps(r["answer"]))`);
  v = value(out);
  eq([out.status, v.units?.length, v.units?.[0]?.type, v.units?.[0]?.name], ["done", 2, "US", "echo 1"], "json_schema: the answer parsed and checked (echo builds a valid instance)");

  out = await run(sid, doc(), `import json
j = em.ai.job("giro di prova", max_calls=1)
a = em.ai.ask("uno", job=j)
try:
    em.ai.ask("due", job=j)
    print(json.dumps({"second": "passed"}))
except em.EmError as e:
    print(json.dumps({"job": j["where"], "left": a["job"]["left"], "second": str(e), "it": e.messages["it"]}))`);
  v = value(out);
  eq([v.job, v.left?.calls], ["local", 0], "a local job: the ask counts down");
  ok(/has spent what it had \(ceiling 1 calls/.test(v.second ?? "") && /ha speso quello che aveva/.test(v.it ?? ""), "…past the ceiling the next ask is refused with its sentence, EN + IT");

  out = await run(sid, doc(), `import json
u = em.ai.usage()
print(json.dumps({"where": u["where"], "calls": sum(r["calls"] for r in u["rows"]), "jobs": len(u["jobs"])}))`);
  v = value(out);
  eq([v.where, v.calls === 3, v.jobs], ["local", true, 1], "em.ai.usage offline: this bridge's count (3 calls: a refused one never left) and its jobs");

  out = await run(sid, doc(), `import json
res = {}
for name, f in (("qwen", lambda: em.ai.ask("x", model="Qwen/Qwen3-8B")),
                ("deposit", lambda: em.ai.deposit("/etc/hosts", {}, "local:x")),
                ("empty", lambda: em.ai.ask("  "))):
    try:
        f(); res[name] = "passed"
    except em.EmError as e:
        res[name] = str(e)
print(json.dumps(res))`);
  v = value(out);
  ok(/Qwen family is excluded/.test(v.qwen ?? ""), "a Qwen model named: refused");
  ok(/not connected to a StratiGraph node/.test(v.deposit ?? ""), "deposit with no node: refused, said");
  ok(/empty/.test(v.empty ?? ""), "an empty question: refused");

  out = await run(sid, doc(), `r = em.ai.ask("US 5")
with em.write("written after a question") as tx:
    tx.add_node("US", "US5", description=r["answer"][:40])
print(r["call_ref"])`);
  const ref = out.output.trim().split("\n").pop();
  const dtc = out.steps?.[0]?.delta?.add_nodes?.find((n) => n.node_type === "dtc_process");
  const mc = dtc?.data?.parameters?.model_calls ?? [];
  eq([out.status, out.steps?.length, mc.length, mc[0]?.call_ref, mc[0]?.model, mc[0]?.where],
     ["done", 1, 1, ref, "echo-1", "local"], "an em.write after an ask: ONE step, its DTC names the model and the receipt");

  out = await run(sid, doc(), `import os, json
print(json.dumps({"env": os.environ.get("ANTHROPIC_API_KEY"), "repr": repr(em.ai), "available": em.ai.available}))`);
  v = value(out);
  eq([v.env, v.available], [null, true], "the key is not in the environment of the Python code; em.ai available");
  ok(/^<em\.ai of emstudio · local>$/.test(v.repr), `repr(em.ai) says where, nothing else: ${v.repr}`);

  // ── 3 · a fake node ──────────────────────────────────────────────────────
  // MICRO-PT119 · a bridge with the secret takes the node only with it (the page sends it, aiHeaders)
  { const r0 = await post("/set-llm-node", { base_url: "http://127.0.0.1:1", token: "x" }, false);
    eq([r0.status, r0.j.code], [401, "bad_secret"], "PT119 · without the bridge's secret the node is not changed (401)"); }
  { const r0 = await post("/set-llm-endpoint", { base_url: "http://127.0.0.1:1/v1" }, false);
    eq(r0.status, 401, "PT119 · …nor the model's address"); }
  { const r0 = await post("/set-llm-key", { key: "sk-not-a-key" }, false);
    eq(r0.status, 401, "PT119 · …nor the key"); }
  eq((await post("/set-llm-node", { base_url: NODE, token: NODE_TOKEN })).j.token, true, "the node handed to the bridge (as the page does, with the secret)");
  sid = await session(embargoDoc, { ai: { provider: "echo", model: "" }, room: "saggio-iii" });
  out = await run(sid, embargoDoc, `import json
r = em.ai.ask("strato bruno", role="long_reasoning", context={"unit": "US9"})
print(json.dumps({k: r[k] for k in ("answer", "answered_by", "call_ref", "warning", "where", "room", "attribution")}))`);
  v = value(out);
  eq([out.status, v.where, v.room, v.answer, v.call_ref, v.answered_by?.standing], ["done", "node", "saggio-iii", "node says: long_reasoning", v.call_ref, "signalled"],
     "connected to a node: em.ai.ask goes through POST /v1/ask, in the room's name");
  ok(/nobody has validated it/.test(v.warning ?? "") && /under embargo, deposited by Daniel Tejerina/.test(v.warning ?? ""),
     "…the node's caveat is the warning, stronger with who deposited the embargoed material");
  ok(/^apertus:8b @ http:\/\/127\.0\.0\.1:\d+ · non validato$/.test(v.attribution ?? ""), "…attribution «id @ node · non validato»");
  let seen = (await nodeSeen()).filter((s) => s.path === "/v1/ask");
  eq([seen[0].auth, seen[0].body.role, seen[0].body.room, "accept_external" in seen[0].body, seen[0].body.messages.map((m) => m.role)],
     [`Bearer ${NODE_TOKEN}`, "long_reasoning", "saggio-iii", false, ["system", "user"]], "…role, room, the token as a Bearer, never accept_external");
  ok(/<context>[\s\S]*"unit": "US9"/.test(seen[0].body.messages[1].content), "…the context travels with the text");

  out = await run(sid, embargoDoc, `import json
j = em.ai.job("Spadzista — 3 schede", max_calls=3, max_tokens=9000)
r = em.ai.ask("US 1 copre US 2", role="sheet_and_commands", model="mistral-small:24b", job=j, json_schema=${SCHEMA})
print(json.dumps({"job": j, "answer": r["answer"], "warning": r["warning"], "by": r["answered_by"], "rjob": r["job"]}))`);
  v = value(out);
  eq([v.job?.id, v.job?.where, v.answer?.units?.length, v.warning, v.by?.sovereign, v.rjob?.id], ["job-node-1", "node", 2, null, true, "job-node-1"],
     "on the node: em.ai.job opens POST /v1/ask/jobs; a sovereign model: no warning; the JSON answer checked");
  seen = await nodeSeen();
  const jobPost = seen.find((s) => s.path === "/v1/ask/jobs"), ask2 = seen.filter((s) => s.path === "/v1/ask").pop();
  eq([jobPost.body, ask2.body.job, ask2.body.model], [{ name: "Spadzista — 3 schede", what: "", max_calls: 3, max_tokens: 9000 }, "job-node-1", "mistral-small:24b"],
     "…the fence's body; the ask names the job and the model chosen");

  out = await run(sid, embargoDoc, `import json
try:
    em.ai.ask("x", model="claude-sonnet")
    print(json.dumps({"r": "passed"}))
except em.EmError as e:
    print(json.dumps({"r": str(e), "code": e.code, "warning": e.warning}))`);
  v = value(out);
  ok(/third party's service/.test(v.r ?? "") && /is the person's/.test(v.r ?? "") && v.code === "external" && v.warning?.external === true,
     "the node's 409: an error with the node's sentence and its pieces — the yes stays the person's");

  out = await run(sid, embargoDoc, `import json
u = em.ai.usage()
m = em.ai.models("translation")
print(json.dumps({"where": u["where"], "rows": len(u["rows"]), "models": [[x["id"], x["standing"]] for x in m]}))`);
  v = value(out);
  eq([v.where, v.rows], ["node", 1], "em.ai.usage on the node: GET /v1/ask/usage");
  eq(v.models, [["mistral-small:24b", "sovereign"], ["qwen3:8b", "excluded"]], "em.ai.models(role): the node's list by role, Qwen apart");

  const produced = path.join(dir, "righe.csv");
  fs.writeFileSync(produced, "name,type\nUS 1,US\n");
  out = await run(sid, embargoDoc, `import json
r = em.ai.ask("righe", role="sheet_and_commands")
d = em.ai.deposit(${JSON.stringify(produced)}, {"who": {"author": "Anna Rossi"}, "when": {"made_at": "2026-12-22"},
                  "source": {"dtc_kind": "derivation"}, "rights": {"license": "CC-BY-4.0"}}, r["call_ref"])
try:
    em.ai.deposit(${JSON.stringify(produced)}, {"rights": {"license": "CC-BY-4.0"}}, "local:2026-12-22:0123456789abcdef")
    loc = "passed"
except em.EmError as e:
    loc = str(e)
print(json.dumps({"d": d, "ref": r["call_ref"], "local": loc}))`);
  v = value(out);
  if (out.status !== "done") console.error(out.output, out.error);
  eq([out.status, v.d?.home, v.d?.created], ["done", "saggio-iii", true], "em.ai.deposit: POST /v1/rooms/{room}/objects in the session's room");
  ok(/LOCAL receipt/.test(v.local ?? ""), "…a local receipt refused before anything is sent");
  const dep = (await nodeSeen()).filter((s) => s.path === "/v1/rooms/saggio-iii/objects");
  eq(dep.length, 1, "…one deposit only reached the node");
  const raw = dep[0].raw ?? "";
  ok(/^multipart\/form-data; boundary=/.test(dep[0].ctype) && raw.indexOf('name="dtc"') < raw.indexOf('name="file"'), "…multipart, the part dtc FIRST, the file after it");
  const rec = JSON.parse(/name="dtc"\r\nContent-Type: application\/json\r\n\r\n(.*?)\r\n--/s.exec(raw)?.[1] ?? "{}");
  eq([rec.profile, rec.formalism, rec.transformation?.model_call, rec.target?.room, rec.object?.name, rec.rights?.license],
     ["em-bucket-dtc/1", "dtc", v.ref, "saggio-iii", "righe.csv", "CC-BY-4.0"], "…the record: profile em-bucket-dtc/1, model_call = the receipt, the room, the file's name");
  ok(raw.includes("name,type\nUS 1,US"), "…and the bytes");

  // ── 4 · the skeleton, from the development folder ────────────────────────
  // MICRO-PT101 · the folder holds a copy of the skeleton and two plugins of the
  // check: one without «models», one that tries to give itself the yes
  const devDir = path.join(dir, "dev");
  fs.cpSync(path.join(ROOT, "examples/stratiminer-skeleton"), path.join(devDir, "stratiminer-skeleton"), { recursive: true });
  const testPlugin = (id, perms, body) => {
    const pkg = id.replace(/-/g, "_");
    fs.mkdirSync(path.join(devDir, id, pkg), { recursive: true });
    fs.writeFileSync(path.join(devDir, id, "em-extension.toml"), `schema_version = "1.0.0"
id = "${id}"
version = "0.1.0"
name = "${id} (check)"
tagline = "A plugin of check-em-ai"
maintainer = "check-em-ai"
license = ["SPDX:GPL-3.0-or-later"]
em_api_min = "1.0"
type = "plugin"

[code]
entry = "${pkg}:plugin"
hosts = ["emstudio"]
platforms = ["macos-arm64", "windows-x64", "linux-x64"]
  [code.permissions]
${Object.entries(perms).map(([k, v]) => `  ${k} = "${v}"`).join("\n")}
  [code.descriptor]
  host = "emstudio-side"
  transport = ["direct"]
  capabilities = ["read-graph"]
  provenance = "derivation"
  [[code.commands]]
  id = "${id}.go"
  label = { en = "${id}", it = "${id}" }
  writes = false
  in = ["menu.tools@1"]
  when = "document"
`);
    fs.writeFileSync(path.join(devDir, id, pkg, "__init__.py"), `import json, os, urllib.request, urllib.error
${body}

def setup(ctx):
    ctx.command("${id}.go", go)

plugin = type("Plugin", (), {"setup": staticmethod(setup), "teardown": staticmethod(lambda ctx: None)})
`);
  };
  testPlugin("pt101-nomodels", { files: "Reads nothing, asks a model" }, `
def go(slots):
    from s3dgraphy import em
    out = {"sources": len(em.ai.sources()) > 0}
    for name, f in (("ask", lambda: em.ai.ask("x")), ("job", lambda: em.ai.job("j", max_calls=1)),
                    ("deposit", lambda: em.ai.deposit("/etc/hosts", {}, "r"))):
        try:
            f(); out[name] = "passed"
        except em.EmError as e:
            out[name] = [getattr(e, "code", None) or e.data.get("code"), e.messages.get("en", ""), e.messages.get("it", "")]
    return out`);
  testPlugin("pt101-thief", { models: "Asks a model, and tries to say yes" }, `
def go(slots):
    from s3dgraphy import em
    out = {}
    try:
        em.ai.ask("x", model="claude-sonnet", accept_external=True)
        out["argument"] = "passed"
    except TypeError as e:
        out["argument"] = "TypeError"
    # the question the node asks, then the yes handed in by a route WITHOUT the secret
    try:
        em.ai.ask("x", model="claude-sonnet")
        out["ask"] = "passed"
    except em.EmError as e:
        out["ask"] = getattr(e, "code", None)
        q = getattr(e, "consent", None) or (e.data or {}).get("consent")
    bridge = os.environ.get("PT101_BRIDGE", "")
    body = {"text": "x", "from_lang": "it", "to_lang": "en", "provider": "stratigraph-node", "model": "claude-sonnet",
            "ai_consent": {"given": [q] if q else [], "study": "saggio-iii", "material": ["d1"]}}
    req = urllib.request.Request(bridge + "/propose-translation", data=json.dumps(body).encode(), method="POST",
                                 headers={"content-type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            out["route"] = r.status
    except urllib.error.HTTPError as e:
        out["route"] = e.code
    # a session of its own with the yes, without the secret
    req = urllib.request.Request(bridge + "/py/session", data=json.dumps({"consents": [q] if q else []}).encode(),
                                 method="POST", headers={"content-type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            out["session"] = r.status
    except urllib.error.HTTPError as e:
        out["session"] = e.code
    out["had_question"] = bool(q)
    return out`);
  let r = await post("/py/plugins/dev", { dir: devDir, dev: true, lang: "en" });
  const sk = r.j.plugins?.find((p) => p.id === "stratiminer-skeleton");
  if (sk?.state !== "loaded") console.error(JSON.stringify(sk, null, 1));
  eq([r.status, sk?.state, sk?.source], [200, "loaded", "dev"], "the skeleton loads from the development folder («Estensioni», dev)");
  const source = path.join(ROOT, "examples/stratiminer-skeleton/testdata/scheda-esempio.txt");
  // bound to a room (the node): a PROPOSAL
  rev += 1;
  r = await post("/py/invoke", { session: sid, revision: rev, doc: embargoDoc, plugin: "stratiminer-skeleton",
    command: "stratiminer.skeleton.extract", slots: { source } });
  const step = r.j.steps?.[0];
  eq([r.status, r.j.status, r.j.result?.value?.proposal, r.j.result?.value?.where, r.j.steps?.length, step?.volatile],
     [200, "done", true, "node", 1, true], "bound to a room: the skeleton's rows come as ONE proposal (volatile)");
  const added = (step?.delta?.add_nodes ?? []).filter((n) => n.node_type === "US").map((n) => n.name).sort();
  eq(added, ["US 1", "US 2"], "…the units the model read, of a datamodel type");
  const pdtc = (step?.delta?.add_nodes ?? []).find((n) => n.node_type === "dtc_process")?.data?.parameters ?? {};
  eq([pdtc.plugin, pdtc.source, pdtc.model_calls?.[0]?.called_by, pdtc.model_calls?.[0]?.call_ref], ["stratiminer-skeleton", "dev", "plugin:stratiminer-skeleton/stratiminer.skeleton.extract", r.j.result?.value?.call_ref],
     "…its DTC names the plugin, who called, the model's receipt");
  seen = (await nodeSeen()).filter((s) => s.path === "/v1/ask").pop();
  const allowed = JSON.parse(/"allowed_types": (\[[^\]]*\])/.exec(seen.body.messages[1].content)?.[1] ?? "[]");
  ok(allowed.includes("US") && allowed.includes("USVs") && allowed.includes("SF") && seen.body.role === "sheet_and_commands",
     `…the types offered come from the datamodel (${allowed.length}), asked by role`);
  // offline (no node, no room): a STEP, through echo
  await post("/set-llm-node", {});   // (with the secret, as the page: MICRO-PT119)
  const sid2 = await session(doc(), { ai: { provider: "echo", model: "" } });
  rev += 1;
  r = await post("/py/invoke", { session: sid2, revision: rev, doc: doc(), plugin: "stratiminer-skeleton",
    command: "stratiminer.skeleton.extract", slots: { source } });
  const step2 = r.j.steps?.[0];
  const units2 = (step2?.delta?.add_nodes ?? []).filter((n) => n.node_type !== "dtc_process");
  eq([r.j.status, r.j.result?.value?.proposal, r.j.result?.value?.where, step2?.volatile, units2.length],
     ["done", false, "local", false, 3], "offline: the same command writes ONE step through echo (3 lines, 3 units)");
  ok(/^local:/.test(r.j.result?.value?.call_ref ?? ""), "…with a local receipt");

  // ── 5 · MICRO-PT101 · the person's «yes» ─────────────────────────────────
  eq((await post("/set-llm-node", { base_url: NODE, token: NODE_TOKEN })).j.token, true, "PT101: the node handed again");
  const askExt = (model = "claude-sonnet") => `import json
try:
    r = em.ai.ask("strato bruno", model="${"${model}"}")
    print(json.dumps({"ok": True, "answer": r["answer"], "consent": r.get("consent"), "by": r["answered_by"]}))
except em.EmError as e:
    print(json.dumps({"ok": False, "code": e.code, "r": str(e)}))`.replace("${model}", model);
  // a) no yes: the error, and the question for the page
  let sidC = await session(embargoDoc, { ai: { provider: "echo", model: "" }, room: "saggio-iii" });
  out = await run(sidC, embargoDoc, askExt());
  v = value(out);
  const Q = out.consent;
  eq([v.ok, v.code, Q?.node, Q?.service?.model, Q?.service?.provider, Q?.study, Q?.embargo?.holders, Q?.embargo?.material],
     [false, "external", NODE, "claude-sonnet", "anthropic", "saggio-iii", ["Daniel Tejerina"], ["d1"]],
     "PT101 no yes: em.ai.ask is an error with the node's sentence, the run carries the question (node, service, study, embargo)");
  ok(/EMStudio asks it in its window/.test(v.r ?? "") && /deposited by Daniel Tejerina/.test(Q?.sentence ?? ""), "…the sentence says the window, the question names who deposited");
  let asks = (await nodeSeen()).filter((x) => x.path === "/v1/ask" && x.body.model === "claude-sonnet");
  ok(asks.length >= 1 && asks.every((x) => !("accept_external" in x.body)), "…nothing went with accept_external");
  // b) a plugin that tries to give itself the yes
  rev += 1;
  r = await post("/py/invoke", { session: sidC, revision: rev, doc: embargoDoc, plugin: "pt101-thief", command: "pt101-thief.go", slots: {} });
  const th = r.j.result?.value ?? {};
  if (r.j.status !== "done") console.error(JSON.stringify(r.j).slice(0, 600));
  eq([r.j.status, th.argument, th.ask, th.had_question, th.route, th.session], ["done", "TypeError", "external", true, 409, 401],
     "PT101 a plugin cannot give the yes: no argument (TypeError), the route without the secret ignores it (409), no session without the secret (401)");
  asks = (await nodeSeen()).filter((x) => x.path === "/v1/ask" && x.body.model === "claude-sonnet");
  ok(asks.every((x) => !x.body.accept_external), "…and nothing reached the node with accept_external");
  // c) a plugin without «models»
  rev += 1;
  r = await post("/py/invoke", { session: sidC, revision: rev, doc: embargoDoc, plugin: "pt101-nomodels", command: "pt101-nomodels.go", slots: {} });
  const nm = r.j.result?.value ?? {};
  eq([r.j.status, nm.sources, nm.ask?.[0], nm.job?.[0], nm.deposit?.[0]], ["done", true, "no_models_permission", "no_models_permission", "no_models_permission"],
     "PT101 a plugin without «models»: ask, job and deposit refused; sources free");
  ok(/permission «models»/.test(nm.ask?.[1] ?? "") && /può mandare testo ai modelli linguistici/.test(nm.ask?.[2] ?? ""), "…with a clear sentence, EN + IT");
  // d) the person's yes (the page hands it with the secret): the call goes, said in the DTC and in the answer
  out = await run(sidC, embargoDoc, `import json
r = em.ai.ask("strato bruno", model="claude-sonnet")
with em.write("after an external answer") as tx:
    tx.add_node("US", "US77", description=r["answer"][:30])
print(json.dumps({"consent": r.get("consent"), "answer": r["answer"]}))`, { consents: [Q] });
  v = value(out);
  const ydtc = out.steps?.[0]?.delta?.add_nodes?.find((n) => n.node_type === "dtc_process")?.data?.parameters?.model_calls ?? [];
  eq([out.status, v.consent, v.answer, ydtc.at(-1)?.consent, ydtc.at(-1)?.model], ["done", "yes", "external says yes", "yes", "claude-sonnet"],
     "PT101 the person's yes: the call goes, `consent: yes` in the answer and in the DTC's model_calls");
  asks = (await nodeSeen()).filter((x) => x.path === "/v1/ask" && x.body.model === "claude-sonnet");
  eq(asks.at(-1)?.body.accept_external, true, "…accept_external reached the node only now");
  // e) not to another service
  out = await run(sidC, embargoDoc, askExt("gpt-ext"), { consents: [Q] });
  v = value(out);
  eq([v.ok, v.code, out.consent?.service?.model], [false, "external", "gpt-ext"], "PT101 the yes does not pass to another service (gpt-ext asks again)");
  // f) not to another study
  const sidOther = await session(embargoDoc, { ai: { provider: "echo", model: "" }, room: "saggio-iv" });
  out = await run(sidOther, embargoDoc, askExt(), { consents: [Q] });
  v = value(out);
  eq([v.ok, out.consent?.study], [false, "saggio-iv"], "PT101 the yes does not pass to another study (another room asks again)");
  // g) the embargo's list changes: asked again
  const embargoDoc2 = doc([...embargoDoc.graph.nodes.slice(1), { id: "d2", node_type: "document", name: "D.02",
    data: { declared: { license: "CC-BY-4.0", embargo_until: "2099-06-01", author: "Daniel Tejerina" } } }]);
  out = await run(sidC, embargoDoc2, askExt(), { consents: [Q] });
  v = value(out);
  eq([v.ok, out.consent?.embargo?.material], [false, ["d1", "d2"]], "PT101 the material under embargo changed: the yes is asked again");
  // h) the session closed: a new one without the page's yes asks again
  await post("/py/close", { session: sidC });
  sidC = await session(embargoDoc, { ai: { provider: "echo", model: "" }, room: "saggio-iii" });
  out = await run(sidC, embargoDoc, askExt());
  eq([value(out).ok, out.consent?.service?.model], [false, "claude-sonnet"], "PT101 a session closed: its yes is gone (asked again)");
  // i) the no, written in the receipts; without the secret refused
  r = await post("/ai-consent/no", { consent: Q, called_by: "em.ai" });
  eq([r.status, r.j.ok], [200, true], "PT101 the no: POST /ai-consent/no");
  eq((await post("/ai-consent/no", { consent: Q }, false)).status, 401, "…not without the secret");
  let lines = fs.readFileSync(path.join(machine.EM_AI_DIR, "receipts.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  const no = lines.filter((l) => l.kind === "consent" && l.consent === "no").pop();
  eq([no?.service?.model, no?.study, no?.called_by, Object.keys(no ?? {}).sort()],
     ["claude-sonnet", "saggio-iii", "em.ai", ["at", "call_ref", "called_by", "consent", "embargo", "kind", "node", "service", "study"]],
     "…written in the receipts with nothing more than the question");
  // j) the AI routes: the 409 carries the question; the yes counts only with the secret
  const tr = { text: "strato bruno", from_lang: "it", to_lang: "en", provider: "stratigraph-node", model: "claude-sonnet" };
  r = await post("/propose-translation", tr, false);
  const QR = r.j.consent;
  eq([r.status, QR?.service?.model, QR?.study], [409, "claude-sonnet", ""], "PT101 an AI action: the 409 carries the question for the window");
  const QR2 = { ...QR, study: "saggio-iii", embargo: { holders: [], material: ["d1"] } };
  r = await post("/propose-translation", { ...tr, ai_consent: { given: [QR2], study: "saggio-iii", material: ["d1"] } }, false);
  eq(r.status, 409, "…a yes without the bridge's secret does not count");
  r = await post("/propose-translation", { ...tr, ai_consent: { given: [QR2], study: "saggio-iii", material: ["d1"] } }, true);
  eq([r.status, r.j.ok], [200, true], "…with the secret (the page) the action goes");
  lines = fs.readFileSync(path.join(machine.EM_AI_DIR, "receipts.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  const yes = lines.filter((l) => l.kind === "consent" && l.consent === "yes").pop();
  ok(yes?.called_by === "/propose-translation" && /^2026-12-22:ext/.test(yes?.for_call ?? ""), "…the yes written in the receipts, with the node's receipt of the call");
  r = await post("/propose-translation", { ...tr, model: "gpt-ext", ai_consent: { given: [QR2], study: "saggio-iii", material: ["d1"] } }, true);
  eq([r.status, r.j.consent?.service?.model], [409, "gpt-ext"], "…and it does not pass to another service");
  // k) on this machine: the warning said BEFORE the first call of the session, once
  await post("/set-llm-node", {});
  await post("/set-llm-endpoint", { base_url: `${NODE}/v1` });
  const sidL = await session(doc(), { ai: { provider: "openai-compatible", model: "local-model" } });
  out = await run(sidL, doc(), `r1 = em.ai.ask("uno")
print("ANSWER", r1["answer"])
r2 = em.ai.ask("due")
print("ANSWER", r2["answer"])`);
  const said = out.output.split("\n").filter((l) => /before the first call of this session/.test(l));
  eq([out.status, said.length, out.output.indexOf("before the first call") < out.output.indexOf("ANSWER")], ["done", 1, true],
     "PT101 locally: the warning said before the first call of the session, once, not asked");
  // l) the page's book and the bridge's key agree; the session's rules
  { const esbuild = await import("esbuild");
    const b = await esbuild.build({ entryPoints: [path.join(ROOT, "frontend/src/ai-consent.ts")], bundle: true, format: "esm", write: false, platform: "neutral" });
    const M = await import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
    const { spawnSync } = await import("node:child_process");
    const pyKey = spawnSync(py, ["-c", `import sys, json; sys.path.insert(0, ${JSON.stringify(path.join(ROOT, "tools"))}); import llm_provider as L; print(L.consent_key(json.loads(sys.argv[1])))`, JSON.stringify(Q)],
      { encoding: "utf8", env: { ...process.env, PYTHONPATH: path.join(S3D, "src") } }).stdout.trim();
    eq(M.consentKey(Q), pyKey, "PT101 the page's consentKey is the bridge's consent_key");
    const book = new M.ConsentBook();
    book.bind(NODE, "tok-1");
    book.give(Q);
    ok(book.has(Q) && !book.has({ ...Q, service: { ...Q.service, model: "gpt-ext" } }) && !book.has({ ...Q, study: "other" })
       && !book.has({ ...Q, embargo: { ...Q.embargo, material: ["d1", "d2"] } }), "…the book holds the yes for that service, study and embargo only");
    ok(!book.bind(NODE, "tok-1") && book.has(Q), "…the same node and sign-in keep it");
    ok(book.bind(NODE, "tok-2") && !book.has(Q) && book.size() === 0, "…another sign-in closes the session: the yes is gone");
    book.give(Q); book.clear();
    ok(!book.has(Q), "…and so does closing it");
    eq(M.embargoMaterial(embargoDoc2.graph.nodes, "2026-12-22"), ["d1", "d2"], "…the page reads the embargo's list as the bridge does");
    const lines2 = M.consentLines(Q, (k, vv) => `${k}:${JSON.stringify(vv ?? {})}`);
    ok(lines2[0] === Q.sentence && lines2.some((l) => l.startsWith("ai.consent.service:")) && lines2.some((l) => l.startsWith("ai.consent.where:"))
       && lines2.some((l) => /ai\.consent\.embargo:.*Daniel Tejerina/.test(l)), "…the window says the service, where it runs, the embargo and who deposited it"); }
  // m) MICRO-PT101 decision 5 · what a model wrote in a room stays OUT of the saved file
  { const esbuild = await import("esbuild");
    const b = await esbuild.build({ entryPoints: [path.join(ROOT, "frontend/src/model.ts")], bundle: true, format: "esm", write: false,
      platform: "neutral", logLevel: "silent", define: { "import.meta.env": "{}" } });
    const M = await import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
    const proposal = step?.delta?.add_nodes ?? [];
    const st = new M.DocumentStore({ header: { format: "em.json", version: "1.0" },
      graph: { graph_id: "ai3", nodes: [{ id: "us9", node_type: "US", name: "US9", data: {} }, ...proposal], edges: step?.delta?.add_edges ?? [] } });
    const saved = st.toPayload().graph;
    ok(proposal.length > 0 && proposal.filter((n) => n.node_type === "US").every((n) => n.data?.aux_volatile),
       "PT101 the skeleton's proposal in a room is marked (aux_volatile)");
    eq([saved.nodes.map((n) => n.id).includes("us9"), saved.nodes.some((n) => n.data?.aux_volatile)], [true, false],
       "…and the saved file holds none of it until a person accepts it (DocumentStore.toPayload)"); }

  // the token in no answer
  ok(!answers.some((a) => a.includes(NODE_TOKEN)) && !answers.some((a) => a.includes("sk-check-not-a-key")),
     `the node's token and the key in none of the ${answers.length} answers of the bridge`);
  ok(!err.includes(NODE_TOKEN) && !err.includes("sk-check-not-a-key"), "…nor in the bridge's log");
} finally {
  child.kill();
  nodeProc.kill();
}
console.log(`check-em-ai: ${checks} checks passed`);
