// MICRO-AI1 · an OpenAI-compatible model in EMStudio's bridge (`llm_provider`
// `openai-compatible`: Ollama, llama.cpp, vLLM, LiteLLM, PSNC), for the work
// WITHOUT a node — with one, the node's switchboard (`POST /v1/ask`) is the road.
//   1. a fake compatible server in the same process: the request is
//      `POST {base}/chat/completions` with the system + user messages and the
//      bare model id; the reply's text comes back; the provider's `model` — what
//      every caller records as the author — is «id @ address · non validato»;
//   2. the keys: no Authorization when there is none; the endpoint's own key
//      (`EM_LLM_OPENAI_API_KEY`, taken out of the environment at start) as a
//      Bearer; the Anthropic key NEVER sent to that address; no key in an error;
//   3. the sentences a person understands: no address / no model (501), an
//      address that is not http(s), a model the server lacks, a wrong path, a
//      server that is not running, a reply with no text;
//   4. Qwen excluded: refused by name (`qwen3:8b`, `Qwen/Qwen3-8B`, `qwq:32b`),
//      and the same test in Settings (`isExcludedModel`);
//   5. echo still answers with no network; the sovereignty of each provider;
//   6. the wiring: the bridge's /llm-endpoint and /set-llm-endpoint, the level,
//      Settings' entry, its address field, the key row only for Claude, EN + IT;
//   7. (EM_CHECK_OLLAMA=1) the real thing: Ollama on this Mac, ministral-3:8b.
//
//   node scripts/check-llm-openai.mjs
//   EM_CHECK_OLLAMA=1 node scripts/check-llm-openai.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const TOOLS = process.env.TOOLS_DIR ?? new URL("../../tools/", import.meta.url).pathname;
const SRC = new URL("../src/", import.meta.url).pathname;
const S3D = process.env.S3DGRAPHY_DIR ?? new URL("../../../s3Dgraphy/", import.meta.url).pathname;
const PY = process.env.PYTHON ?? (existsSync(`${S3D}.venv/bin/python`) ? `${S3D}.venv/bin/python` : "python3");
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, `${m} — got ${JSON.stringify(a)}`); checks++; };
const run = (code, env = {}) => {
  const r = spawnSync(PY, ["-c", `import json, sys, os\nsys.path.insert(0, ${JSON.stringify(TOOLS)})\n${code}`],
    { encoding: "utf8", env: { ...process.env, EM_LLM_BASE_URL: "", EM_LLM_MODEL: "", EM_LLM_OPENAI_API_KEY: "", ...env }, timeout: 300000 });
  if (r.status !== 0) throw new Error(r.stderr);
  return JSON.parse(r.stdout.trim().split("\n").pop());
};

// a compatible server that records what it was sent and answers per path/model
const FAKE = `
import threading, http.server
seen = []
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["content-length"])))
        seen.append({"path": self.path, "auth": self.headers.get("authorization"),
                     "xkey": self.headers.get("x-api-key"), "body": body})
        if not self.path.endswith("/v1/chat/completions"):
            self.send_response(404); self.end_headers(); self.wfile.write(b"404 page not found"); return
        if body["model"] == "missing:1b":
            self.send_response(404); self.end_headers()
            self.wfile.write(b'{"error":{"message":"model \\\\"missing:1b\\\\" not found, try pulling it first"}}'); return
        if body["model"] == "broken:1b":
            self.send_response(500); self.end_headers()
            self.wfile.write(b'{"error":{"message":"llama-server process has terminated: exit status 1"}}'); return
        if body["model"] == "copier:1b":
            out = json.dumps({"choices": [{"message": {"content": "the answer\\n<context>\\n{}\\n</context>"}}]}).encode()
            self.send_response(200); self.end_headers(); self.wfile.write(out); return
        if body["model"] == "locked:1b":
            self.send_response(401); self.end_headers(); self.wfile.write(b'{"error":"unauthorized"}'); return
        text = "" if body["model"] == "mute:1b" else "fake prose for " + body["model"]
        out = json.dumps({"choices": [{"message": {"role": "assistant", "content": text}}]}).encode()
        self.send_response(200); self.send_header("content-type", "application/json"); self.end_headers(); self.wfile.write(out)
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f"http://127.0.0.1:{srv.server_address[1]}/v1"
import llm_provider as L
def err(f):
    try:
        f(); return None
    except L.LLMError as e:
        return [e.status, str(e)]
`;

// ── 1 · the request, the reply, the attribution ─────────────────────────────
{
  const r = run(`${FAKE}
L.set_endpoint(BASE + "/")
p = L.get_provider("openai-compatible", model="ministral-3:8b")
text = p.generate("SYS", "PROMPT", {"activity": {"name": "A"}})
print(json.dumps({"text": text, "model": p.model, "id": p.model_id, "sov": p.sovereignty, "seen": seen, "base": L.endpoint_url()}))`);
  eq(r.text, "fake prose for ministral-3:8b", "the reply's text comes back");
  ok(/^http:\/\/127\.0\.0\.1:\d+\/v1$/.test(r.base), `the address held without its trailing slash — got ${r.base}`);
  eq(r.seen[0].path, "/v1/chat/completions", "POST {base}/chat/completions");
  eq(r.seen[0].body.model, "ministral-3:8b", "the bare model id is what the server receives");
  eq(r.seen[0].body.messages.map((m) => m.role), ["system", "user"], "system + user messages");
  ok(r.seen[0].body.messages[1].content.includes("PROMPT") && r.seen[0].body.messages[1].content.includes("<context>"), "the prompt and the context in the user message");
  ok(/^ministral-3:8b @ http:\/\/127\.0\.0\.1:\d+\/v1 · non validato$/.test(r.model), `the attribution: model @ address · non validato — got ${r.model}`);
  eq(r.sov, "unvalidated", "sovereignty: unvalidated");
}

// ── 2 · the keys ────────────────────────────────────────────────────────────
{
  const r = run(`${FAKE}
L.set_endpoint(BASE)
L.set_session_key("sk-ant-SESSION")
p = L.get_provider("openai-compatible", model="ministral-3:8b")
p.generate("S", "P", {})
print(json.dumps({"seen": seen}))`, { ANTHROPIC_API_KEY: "sk-ant-ENV" });
  eq(r.seen[0].auth, null, "no endpoint key: no Authorization header");
  eq(r.seen[0].xkey, null, "the Anthropic key is never sent to the address");
  ok(!JSON.stringify(r.seen).includes("sk-ant"), "no Anthropic key anywhere in the request");
}
{
  const r = run(`${FAKE}
L.take_env_key()
gone = "EM_LLM_OPENAI_API_KEY" not in os.environ
L.set_endpoint(BASE)
L.get_provider("openai-compatible", model="ministral-3:8b").generate("S", "P", {})
e = err(lambda: L.get_provider("openai-compatible", model="locked:1b").generate("S", "P", {}))
print(json.dumps({"seen": seen, "gone": gone, "err": e}))`, { EM_LLM_OPENAI_API_KEY: "oa-SECRET" });
  ok(r.gone, "the endpoint's key is taken out of the environment at start (Python run in the bridge cannot print it)");
  eq(r.seen[0].auth, "Bearer oa-SECRET", "the endpoint's own key as a Bearer");
  ok(r.err && !r.err[1].includes("oa-SECRET") && r.err[1].includes("EM_LLM_OPENAI_API_KEY"), `a refused key: said, never quoted — got ${r.err}`);
}

// ── 3 · the sentences ───────────────────────────────────────────────────────
{
  const r = run(`${FAKE}
out = {}
out["noaddr"] = err(lambda: L.get_provider("openai-compatible", model="m"))
L.set_endpoint(BASE)
out["nomodel"] = err(lambda: L.get_provider("openai-compatible"))
out["scheme"] = err(lambda: L.get_provider("openai-compatible", model="m", base_url="localhost:11434/v1"))
out["missing"] = err(lambda: L.get_provider("openai-compatible", model="missing:1b").generate("S", "P", {}))
out["path"] = err(lambda: L.get_provider("openai-compatible", model="m", base_url=BASE[:-3]).generate("S", "P", {}))
out["broken"] = err(lambda: L.get_provider("openai-compatible", model="broken:1b").generate("S", "P", {}))
out["copier"] = L.get_provider("openai-compatible", model="copier:1b").generate("S", "P", {})
out["mute"] = err(lambda: L.get_provider("openai-compatible", model="mute:1b").generate("S", "P", {}))
srv.shutdown(); srv.server_close()
out["down"] = err(lambda: L.get_provider("openai-compatible", model="m", timeout=5).generate("S", "P", {}))
print(json.dumps(out))`);
  ok(r.noaddr?.[0] === 501 && /Settings/.test(r.noaddr[1]) && /11434\/v1/.test(r.noaddr[1]), `no address: 501, where to write it — got ${r.noaddr}`);
  ok(r.nomodel?.[0] === 501 && /no model named/.test(r.nomodel[1]), `no model: 501 — got ${r.nomodel}`);
  ok(r.scheme?.[0] === 400 && /not an http/.test(r.scheme[1]), `an address without http(s) — got ${r.scheme}`);
  ok(r.missing?.[0] === 502 && /does not have the model «missing:1b»/.test(r.missing[1]) && /ollama pull missing:1b/.test(r.missing[1]), `a model the server lacks — got ${r.missing}`);
  ok(r.path?.[0] === 502 && /does not exist.*\/v1/.test(r.path[1]), `a wrong path: «often it ends in /v1» — got ${r.path}`);
  eq(r.mute, [502, "the model returned no text"], "a reply with no text");
  ok(r.broken?.[0] === 502 && /could not run the model «broken:1b» \(500\): llama-server process has terminated/.test(r.broken[1]), `a model the server cannot load — got ${r.broken}`);
  eq(r.copier, "the answer", "the <context> block a small model copies back is cut");
  ok(r.down?.[0] === 502 && /could not reach .*is the model server running\?/.test(r.down[1]), `a server not running — got ${r.down}`);
}
{
  const r = run(`import llm_provider as L
p = L.get_provider("openai-compatible")
print(json.dumps({"m": p.model}))`, { EM_LLM_BASE_URL: "http://example.invalid/v1/", EM_LLM_MODEL: "gemma3:12b" });
  eq(r.m, "gemma3:12b @ http://example.invalid/v1 · non validato", "a headless bridge: address and model from the environment");
}

// ── 4 · Qwen excluded ───────────────────────────────────────────────────────
{
  const r = run(`import llm_provider as L
L.set_endpoint("http://127.0.0.1:9/v1")
out = {}
for m in ["qwen3:8b", "Qwen/Qwen3-8B", "qwq:32b", "qwen3.6:35b-a3b", "ministral-3:8b", "gemma3:12b"]:
    try:
        L.get_provider("openai-compatible", model=m); out[m] = None
    except L.LLMError as e:
        out[m] = [e.status, str(e)]
print(json.dumps(out))`);
  for (const m of ["qwen3:8b", "Qwen/Qwen3-8B", "qwq:32b", "qwen3.6:35b-a3b"])
    ok(r[m]?.[0] === 400 && /Qwen family is excluded from StratiGraph/.test(r[m][1]), `${m} refused, saying why — got ${r[m]}`);
  eq([r["ministral-3:8b"], r["gemma3:12b"]], [null, null], "other families pass");
  const settings = readFileSync(`${SRC}settings.ts`, "utf8");
  const fn = /export function isExcludedModel[\s\S]*?\n}/.exec(settings)?.[0] ?? "";
  // the TypeScript function as JavaScript: its two annotations dropped
  // eslint-disable-next-line no-new-func
  const isExcluded = new Function(`return ${fn.replace("export ", "").replace(": string)", ")").replace("): boolean", ")")}`)();
  eq(["qwen3:8b", "Qwen/Qwen3-8B", "qwq:32b", "ministral-3:8b"].map(isExcluded), [true, true, true, false], "Settings: the same test (isExcludedModel)");
}

// ── 5 · echo, and what each provider is ─────────────────────────────────────
{
  const r = run(`import llm_provider as L
p = L.get_provider("echo", model="x")
print(json.dumps({"t": p.generate("S", "P", {"activity": {"name": "Scavo"}}), "prov": L.available_providers(),
  "sov": {n: L._PROVIDERS[n].sovereignty for n in L.available_providers()}}))`);
  eq(r.t, "[bozza generata] Scavo.", "echo answers with no network");
  // MICRO-AI2 · the node asked by role is the fourth
  eq(r.prov, ["claude", "echo", "openai-compatible", "stratigraph-node"], "four providers registered");
  eq(r.sov, { claude: "external", echo: "local", "openai-compatible": "unvalidated", "stratigraph-node": "node" },
     "Claude flagged as external, the node's to say");
}

// ── 6 · the wiring ──────────────────────────────────────────────────────────
{
  const bridge = readFileSync(`${TOOLS}em_bridge.py`, "utf8");
  const main = readFileSync(`${SRC}main.ts`, "utf8"), settings = readFileSync(`${SRC}settings.ts`, "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8"), i18n = readFileSync(`${SRC}i18n.ts`, "utf8");
  ok(/route == "\/llm-endpoint"/.test(bridge) && /route == "\/set-llm-endpoint"/.test(bridge) && /def _llm_endpoint/.test(bridge), "the bridge answers /llm-endpoint and /set-llm-endpoint");
  ok(Number(/^BRIDGE_LEVEL = (\d+)/m.exec(bridge)?.[1]) >= 100 && Number(/const BRIDGE_LEVEL_WANTED = (\d+)/.exec(main)?.[1]) >= 100, "level 100 or later, page and bridge");
  ok(/value: "openai-compatible"/.test(settings) && /baseUrl: ""/.test(settings), "Settings: the entry and its address, kept");
  ok(/id="set-ai-base-url"/.test(html) && /id="set-ai-key-row"/.test(html) && /id="set-ai-sovereignty"/.test(html), "the form: address, the key row, the sovereignty line");
  ok(/row\("set-ai-key-row", p === "claude"\)/.test(main), "the key of Settings (Anthropic's) offered only for Claude");
  ok(/\/set-llm-endpoint/.test(main) && /syncLlmEndpoint\(next\.ai\.baseUrl\)/.test(main), "the address handed to the bridge at save (and at start)");
  ok(/ai\.provider === "openai-compatible"/.test(main), "aiConfigured: an address and a model, no key asked");
  for (const k of ["settings.aiProvider.openai-compatible", "settings.aiBaseUrl", "ai.sovereignty.unvalidated", "ai.sovereignty.external", "ai.qwenExcluded"])
    ok(i18n.split(`"${k}":`).length - 1 >= 2, `${k} in EN and IT`);
}

// ── 7 · Ollama, for real ────────────────────────────────────────────────────
if (process.env.EM_CHECK_OLLAMA === "1") {
  const model = process.env.EM_CHECK_OLLAMA_MODEL ?? "ministral-3:8b";
  const t0 = Date.now();
  const r = run(`import llm_provider as L
L.set_endpoint("http://localhost:11434/v1")
p = L.get_provider("openai-compatible", model=${JSON.stringify(model)}, max_tokens=200, timeout=280)
t = p.generate(L.TRANSLATION_SYSTEM_PROMPT, L.build_translation_prompt({"from_lang": "it", "to_lang": "en",
    "text": "Lo strato US 3014 copre il muro USM 12 ed è datato al II secolo d.C."}), {"translation": {}})
print(json.dumps({"t": t, "m": p.model}))`);
  ok(r.t.length > 10 && /3014/.test(r.t) && !r.t.includes("<context>"), `Ollama ${model} answered — got ${JSON.stringify(r.t)}`);
  eq(r.m, `${model} @ http://localhost:11434/v1 · non validato`, "Ollama: the attribution");
  console.log(`  ollama ${model} (${((Date.now() - t0) / 1000).toFixed(1)} s): ${r.t.replace(/\s+/g, " ").slice(0, 160)}`);
}

console.log(`check-llm-openai: ${checks} checks passed${process.env.EM_CHECK_OLLAMA === "1" ? " (with Ollama)" : ""}`);
