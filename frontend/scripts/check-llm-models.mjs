// MICRO-AI2 · EMStudio finds by itself the models that are there.
//   1. an OpenAI-compatible provider (PSNC, RECORDED answer: 22 entries, 5 Qwen
//      by name + Nanonets-OCR-s declared Qwen by LiteLLM's /model/info): the
//      ids exactly as they arrive, max_input_tokens, the six excluded apart
//      with their reason, the session's key as a Bearer and never in the answer;
//   2. a StratiGraph node (a test manifest): roles, runs_at, licence, «sovereign»
//      only where the node says sovereign: true, the person's token as a Bearer;
//   3. a local Ollama: /v1/models missing → /api/tags, a Qwen by its family;
//   4. a list that does not arrive (unreachable, 401, 404) said with its
//      sentence, and the field left to the hand;
//   5. the `stratigraph-node` provider: POST /v1/ask by ROLE (from the task),
//      by a role chosen, by a model wanted; the attribution «id @ node · …»;
//      the node's 409 passed on with its sentence; no node / no sign-in / Qwen;
//   6. echo still answers with no network;
//   7. Settings' module (llm-models.ts): sources in order, the options (roles
//      first, excluded last and disabled), the summary line;
//   8. the wiring: /llm-models, /set-llm-node, level 110 in three places, EN + IT.
//
//   node scripts/check-llm-models.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import * as esbuild from "esbuild";

const TOOLS = process.env.TOOLS_DIR ?? new URL("../../tools/", import.meta.url).pathname;
const SRC = new URL("../src/", import.meta.url).pathname;
const FIX = new URL("../testdata/llm-models/", import.meta.url).pathname;
const S3D = process.env.S3DGRAPHY_DIR ?? new URL("../../../s3Dgraphy/", import.meta.url).pathname;
const PY = process.env.PYTHON ?? (existsSync(`${S3D}.venv/bin/python`) ? `${S3D}.venv/bin/python` : "python3");
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, `${m} — got ${JSON.stringify(a)}`); checks++; };
const run = (code, env = {}) => {
  const r = spawnSync(PY, ["-c", `import json, sys, os\nsys.path.insert(0, ${JSON.stringify(TOOLS)})\n${code}`],
    { encoding: "utf8", env: { ...process.env, EM_LLM_BASE_URL: "", EM_LLM_MODEL: "", EM_LLM_OPENAI_API_KEY: "",
                               EM_LLM_NODE_URL: "", ...env }, timeout: 120000 });
  if (r.status !== 0) throw new Error(r.stderr);
  return JSON.parse(r.stdout.trim().split("\n").pop());
};

// one fake server, three faces: /psnc (OpenAI + LiteLLM), /node (StratiGraph),
// /ollama (no /v1/models, /api/tags) — the recorded answers from testdata
const FAKE = `
import threading, http.server
FIX = ${JSON.stringify(FIX)}
load = lambda n: json.load(open(FIX + n))
seen = []
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def _send(self, code, obj):
        out = json.dumps(obj).encode() if not isinstance(obj, bytes) else obj
        self.send_response(code); self.send_header("content-type", "application/json"); self.end_headers(); self.wfile.write(out)
    def do_GET(self):
        auth = self.headers.get("authorization")
        seen.append({"m": "GET", "path": self.path, "auth": auth})
        p = self.path
        if p.startswith("/psnc/"):
            if auth != "Bearer sk-psnc-test": return self._send(401, {"error": "unauthorized"})
            if p == "/psnc/v1/models": return self._send(200, load("psnc-models.json"))
            if p == "/psnc/model/info": return self._send(200, load("psnc-model-info.json"))
            return self._send(404, b"not found")
        if p == "/node/v1/models":
            if auth != "Bearer tok-person": return self._send(401, {"detail": "sign in"})
            return self._send(200, load("node-manifest.json"))
        if p == "/ollama/api/tags": return self._send(200, load("ollama-tags.json"))
        return self._send(404, b"404 page not found")
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["content-length"])))
        auth = self.headers.get("authorization")
        seen.append({"m": "POST", "path": self.path, "auth": auth, "body": body})
        if self.path != "/node/v1/ask": return self._send(404, b"no")
        if auth != "Bearer tok-person": return self._send(401, {"detail": "sign in"})
        if body.get("model") == "claude-sonnet":
            return self._send(409, {"detail": {"message": "claude-sonnet is a third party's service (anthropic): what you send leaves the ecosystem. Repeat with accept_external: true to go on", "warning": {"external": True}}})
        sov = body["role"] != "long_reasoning"
        mid = body.get("model") or ("mistral-small:24b" if sov else "MichelRosselli/apertus:8b-instruct-2509-q4_k_m")
        return self._send(200, {"answer": "node says: " + body["role"], "answered_by": {"id": mid, "runs_at": "node", "sovereign": sov, "provider": "ollama"}, "role": body["role"], "call_ref": "2026-12-22:abc"})
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()
ROOT = f"http://127.0.0.1:{srv.server_address[1]}"
import socket
_s = socket.socket(); _s.bind(("127.0.0.1", 0)); DEAD = f"http://127.0.0.1:{_s.getsockname()[1]}/v1"; _s.close()
import llm_provider as L
def err(f):
    try:
        f(); return None
    except L.LLMError as e:
        return [e.status, str(e)]
`;

// ── 1 · PSNC, recorded: 22 entries, 6 out ───────────────────────────────────
{
  const r = run(`${FAKE}
L.take_env_key()
out = L.list_models("openai", ROOT + "/psnc/v1")
print(json.dumps({"out": out, "seen": seen, "raw": json.dumps(out)}))`, { EM_LLM_OPENAI_API_KEY: "sk-psnc-test" });
  const o = r.out;
  ok(o.ok, "PSNC: the list arrives");
  eq(o.models.length + o.excluded.length, 22, "PSNC: 22 entries in all");
  eq(o.excluded.length, 6, "PSNC: 5 Qwen + Nanonets excluded");
  eq(o.excluded.filter((e) => e.excluded === "qwen-name").length, 5, "PSNC: five Qwen by name");
  eq(o.excluded.filter((e) => e.excluded === "qwen-declared").map((e) => e.id), ["Nanonets-OCR-s"],
     "PSNC: Nanonets-OCR-s excluded because /model/info declares it Qwen");
  ok(o.excluded.every((e) => e.standing === "excluded" && e.sovereign === false), "PSNC: the excluded carry standing excluded");
  ok(o.models.some((e) => e.id === "bielik:11b-v2.6-Q8_0"), "PSNC: an id with capitals and «:» exactly as it arrived");
  ok(o.models.some((e) => e.id === "meta-llama/Llama-3.3-70B-Instruct"), "PSNC: case kept");
  ok(o.models.every((e) => e.standing === "signalled" && !e.sovereign), "PSNC: nothing sovereign without a node");
  ok(o.models.some((e) => e.max_input_tokens === 131072), "PSNC: max_input_tokens from the list");
  ok(o.models.find((e) => e.id === "swiss-ai/Apertus-8B-Instruct-2509")?.max_input_tokens === 32768,
     "PSNC: max_input_tokens from /model/info when the list has none");
  ok(r.seen.filter((s) => s.path.startsWith("/psnc")).every((s) => s.auth === "Bearer sk-psnc-test"),
     "PSNC: the session's key as a Bearer on every call");
  ok(!r.raw.includes("sk-psnc-test"), "PSNC: the key is never in the answer");
  eq(o.source, "openai", "PSNC: source said");
}

// ── 2 · a node's manifest ───────────────────────────────────────────────────
{
  const r = run(`${FAKE}
L.set_node(ROOT + "/node/", "tok-person")
out = L.list_models("node")
L.set_node(ROOT + "/node", "")
nosign = L.list_models("node")
L.set_node("", "")
none = L.list_models("node")
print(json.dumps({"out": out, "nosign": nosign, "none": none, "raw": json.dumps([out, nosign]), "seen": seen}))`);
  const o = r.out;
  ok(o.ok, "node: the manifest arrives");
  eq(o.roles, ["translation", "sheet_and_commands", "long_reasoning"], "node: its roles");
  eq(o.models.map((e) => e.id), ["mistral-small:24b", "MichelRosselli/apertus:8b-instruct-2509-q4_k_m"], "node: its models");
  const ms = o.models[0], ap = o.models[1];
  ok(ms.sovereign && ms.standing === "sovereign", "node: sovereign where the node says sovereign: true");
  ok(!ap.sovereign && ap.standing === "signalled", "node: signalled otherwise");
  eq([ms.licence, ms.runs_at, ms.provider], ["Apache-2.0", "node", "ollama"], "node: licence, runs_at, provider");
  eq(ap.note, "da misurare sul banco europeo prima di validarlo", "node: the note");
  eq(o.excluded.map((e) => [e.id, e.excluded]), [["qwen2.5:7b", "qwen-name"]], "node: a Qwen in a manifest is excluded too");
  ok(r.seen.some((s) => s.path === "/node/v1/models" && s.auth === "Bearer tok-person"), "node: the person's token as a Bearer");
  ok(!r.raw.includes("tok-person"), "node: the token is never in the answer");
  eq([r.nosign.ok, r.nosign.code, r.nosign.status], [false, "refused", 401], "node: not signed in → refused (401)");
  ok(/sign-in/.test(r.nosign.error) && /by hand/.test(r.nosign.error), "node: the 401 said with its sentence");
  eq([r.none.ok, r.none.code], [false, "no-node"], "node: no node connected → said");
}

// ── 3 · a local Ollama ──────────────────────────────────────────────────────
{
  const r = run(`${FAKE}
out = L.list_models("ollama", ROOT + "/ollama/v1")
print(json.dumps({"out": out, "seen": [s["path"] for s in seen]}))`);
  const o = r.out;
  ok(o.ok, "ollama: the list arrives");
  ok(r.seen.includes("/ollama/v1/models") && r.seen.includes("/ollama/api/tags"), "ollama: /models first, then /api/tags");
  eq(o.models.map((e) => e.id), ["ministral-3:8b", "MichelRosselli/apertus:8b-instruct-2509-q4_k_m"], "ollama: the models kept");
  eq(o.excluded.map((e) => [e.id, e.excluded]).sort(), [["deepseek-r1:7b", "qwen-declared"], ["qwen3:8b", "qwen-name"]],
     "ollama: a Qwen by name, and one whose family Ollama declares qwen2");
  ok(o.models.every((e) => e.runs_at === "local" && e.standing === "signalled"), "ollama: local, signalled");
}

// ── 4 · a list that does not arrive ─────────────────────────────────────────
{
  const r = run(`${FAKE}
print(json.dumps({
  "dead": L.list_models("openai", DEAD),
  "locked": L.list_models("openai", ROOT + "/psnc/v1"),
  "nolist": L.list_models("openai", ROOT + "/nothing/v1"),
  "noaddr": L.list_models("openai"),
  "ftp": L.list_models("openai", "ftp://x/v1"),
  "bad": L.list_models("gpt"),
  "dead_ollama": L.list_models("ollama", DEAD)}))`);
  eq([r.dead.ok, r.dead.code], [false, "unreachable"], "unreachable said");
  ok(/is the server running\? Write the model by hand/.test(r.dead.error), "unreachable: its sentence, the hand");
  eq([r.locked.code, r.locked.status], ["refused", 401], "no key → 401 said");
  eq([r.nolist.code, r.nolist.status], ["no-list", 404], "no list → 404 said");
  ok(/Write the model by hand/.test(r.nolist.error), "404: the hand");
  eq(r.noaddr.code, "no-address", "no address said");
  eq(r.ftp.code, "bad-address", "an address that is not http(s)");
  eq(r.bad.code, "bad-source", "an unknown source");
  eq([r.dead_ollama.ok, r.dead_ollama.code], [false, "unreachable"], "ollama unreachable said");
}

// ── 5 · the node asked by role ──────────────────────────────────────────────
{
  const r = run(`${FAKE}
L.set_node(ROOT + "/node", "tok-person")
p = L.get_provider("stratigraph-node")
t1 = p.generate("sys", "translate", {"translation": {"text": "strato", "to_lang": "en"}})
a1 = p.model
p2 = L.get_provider("stratigraph-node", model="role:long_reasoning")
t2 = p2.generate("sys", "write", {"sheets": [1]})
a2 = p2.model
p3 = L.get_provider("stratigraph-node", model="ministral-3:8b")
t3 = p3.generate("sys", "fill", {"reading": {"text": "x"}})
p4 = L.get_provider("stratigraph-node")
t4 = p4.generate("sys", "tell", {"activity": {"name": "A"}})
e409 = err(lambda: L.get_provider("stratigraph-node", model="claude-sonnet").generate("s", "p", {}))
eqwen = err(lambda: L.get_provider("stratigraph-node", model="Qwen/Qwen3-8B"))
posts = [s for s in seen if s["m"] == "POST"]
L.set_node(ROOT + "/node", "")
nosign = err(lambda: L.get_provider("stratigraph-node"))
L.set_node("", "")
nonode = err(lambda: L.get_provider("stratigraph-node"))
print(json.dumps({"t": [t1, t2, t3, t4], "a": [a1, a2, p3.model, p4.model], "posts": posts, "e409": e409,
                  "eqwen": eqwen, "nosign": nosign, "nonode": nonode, "sov": p.sovereignty}))`);
  eq(r.t, ["node says: translation", "node says: long_reasoning", "node says: sheet_and_commands", "node says: long_reasoning"],
     "node: the role from the task, or the one chosen");
  eq(r.posts[0].body.role, "translation", "node: a translation asks the role translation");
  eq(r.posts[0].body.messages.map((m) => m.role), ["system", "user"], "node: system + user messages");
  ok(!("model" in r.posts[0].body), "node: no model named when asking by role");
  eq(r.posts[2].body.model, "ministral-3:8b", "node: a model chosen travels as model (AskIn reads model, MICRO-AI3)");
  ok(r.posts.every((s) => s.auth === "Bearer tok-person"), "node: the token as a Bearer on /v1/ask");
  ok(/^mistral-small:24b @ http:\/\/127\.0\.0\.1:\d+\/node · sovrano$/.test(r.a[0]), "node: «sovrano» only when the node answers sovereign");
  ok(/^MichelRosselli\/apertus:8b-instruct-2509-q4_k_m @ .+ · non validato$/.test(r.a[1]), "node: «non validato» otherwise");
  eq(r.e409?.[0], 409, "node: the 409 passed on");
  ok(/leaves the ecosystem/.test(r.e409?.[1] ?? ""), "node: the 409 with the node's sentence");
  eq(r.eqwen?.[0], 400, "node: a Qwen named is refused");
  eq(r.nosign?.[0], 501, "node: not signed in → 501");
  eq(r.nonode?.[0], 501, "node: no node → 501");
  eq(r.sov, "node", "node: its sovereignty is the node's to say");
}

// ── 6 · echo still answers ──────────────────────────────────────────────────
{
  const r = run(`import llm_provider as L
p = L.get_provider("echo")
print(json.dumps({"t": p.generate("s", "p", {"translation": {"text": "x", "to_lang": "en"}}), "names": L.available_providers()}))`);
  eq(r.t, "[en · echo] x", "echo: no network");
  ok(r.names.includes("stratigraph-node") && r.names.includes("openai-compatible"), "the registry carries both");
}

// ── 7 · Settings' module ────────────────────────────────────────────────────
{
  const b = await esbuild.build({ entryPoints: [`${SRC}llm-models.ts`], bundle: true, format: "esm",
                                  write: false, logLevel: "silent" });
  const M = await import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
  eq(M.sourcesFor("stratigraph-node"), ["node"], "sources: node");
  eq(M.sourcesFor("openai-compatible"), ["openai", "ollama"], "sources: openai, then ollama");
  eq(M.sourcesFor("claude"), [], "sources: none for claude");
  ok(M.listUrl("http://b:8765/", "openai", " http://x/v1 ") === "http://b:8765/llm-models?source=openai&base=http%3A%2F%2Fx%2Fv1",
     "listUrl: the bridge's route, the address as a parameter");
  const t = (k, v) => k + (v ? JSON.stringify(v) : "");
  const asked = [];
  const got = await M.fetchModels("http://b", "openai-compatible", "http://x/v1", async (u) => {
    asked.push(u);
    return u.includes("source=openai") ? { ok: false, source: "openai", address: "http://x/v1", code: "no-list", error: "no list" }
      : { ok: true, source: "ollama", address: "http://x/v1", models: [], excluded: [] };
  });
  eq(asked.length, 2, "fetch: openai, then ollama");
  eq([got.list?.source, got.failures.map((f) => f.code)], ["ollama", ["no-list"]], "fetch: the first that answers, the failures kept");
  const node = JSON.parse(readFileSync(`${FIX}node-manifest.json`, "utf8"));
  const list = { ok: true, source: "node", address: "https://n", roles: node.roles,
    models: [{ id: "mistral-small:24b", roles: ["translation"], runs_at: "node", provider: "ollama", licence: "Apache-2.0",
               sovereign: true, standing: "sovereign", note: "", max_input_tokens: 32768 }],
    excluded: [{ id: "qwen2.5:7b", roles: [], runs_at: "", provider: "", licence: "", sovereign: false,
                 standing: "excluded", note: "", excluded: "qwen-name" }] };
  const opts = M.modelOptions(list, t);
  eq(opts.map((o) => o.group), ["roles", "roles", "roles", "models", "excluded"], "options: roles, models, excluded last");
  eq(opts[0].value, "role:translation", "options: a role is role:<r>");
  ok(opts[3].label.includes("ai.models.standing.sovereign") && opts[3].label.includes("Apache-2.0")
     && opts[3].label.includes("ai.models.tokens"), "options: standing, licence, tokens");
  ok(opts[4].disabled && opts[4].label.includes("ai.models.excluded.qwen-name"), "options: excluded disabled, with the reason");
  ok(M.listSummary(null, [{ ok: false, source: "openai", address: "", error: "boom" }], t).startsWith("boom"),
     "summary: the failure's sentence");
  ok(M.listSummary(null, [{ ok: false, source: "openai", address: "", error: "boom" }], t).includes("ai.models.byHand"),
     "summary: the hand when nothing arrived");
}

// ── 8 · the wiring ──────────────────────────────────────────────────────────
{
  const bridge = readFileSync(`${TOOLS}em_bridge.py`, "utf8");
  const emPy = readFileSync(`${TOOLS}em_py.py`, "utf8");
  const main = readFileSync(`${SRC}main.ts`, "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const i18n = readFileSync(`${SRC}i18n.ts`, "utf8");
  ok(/route == "\/llm-models"/.test(bridge) && /route == "\/set-llm-node"/.test(bridge), "bridge: /llm-models and /set-llm-node");
  // MICRO-AI3 moved the level on (111, em.ai): AI2's routes stay, at 110 or after
  { const lv = [/^BRIDGE_LEVEL = (\d+)/m.exec(bridge)?.[1], /^LEVEL = (\d+)/m.exec(emPy)?.[1], /BRIDGE_LEVEL_WANTED = (\d+)/.exec(main)?.[1]].map(Number);
    ok(lv.every((x) => x === lv[0]) && lv[0] >= 110, `level ≥ 110, the same in bridge, em_py, page: ${lv}`); }
  ok(/"node": \{"base_url": _lp\.node_url\(\),\s+"token": bool/.test(bridge), "bridge: /llm-endpoint says whether a token is held, never which");
  ok(html.includes('id="set-ai-model-list"') && html.includes('id="set-ai-model-refresh"'), "Settings: the list and «Ask again»");
  ok(/\/set-llm-node`/.test(main) && /fetchModels\(/.test(main), "page: hands the node over, asks the list");
  ok(!/set-ai-model-list[\s\S]{0,4000}EM_LLM_OPENAI_API_KEY/.test(main.slice(main.indexOf("function refreshModelList"))),
     "page: the list never names the key");
  for (const k of ["settings.aiProvider.stratigraph-node", "ai.models.byRole", "ai.models.excluded.qwen-declared",
                   "ai.models.standing.sovereign", "ai.role.image_reading", "ai.sovereignty.node"]) {
    eq((i18n.match(new RegExp(`"${k.replace(/\./g, "\\.")}":`, "g")) ?? []).length, 2, `i18n: ${k} in EN and IT`);
  }
}

console.log(`check-llm-models: ${checks} checks passed`);
