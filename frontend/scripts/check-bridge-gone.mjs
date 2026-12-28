// MICRO-PT119 (E.D., 25 Dec 2026) · THE WORK OF THE PAGES THAT HAVE GONE.
//
//   node scripts/check-bridge-gone.mjs
//
// A bridge of its own on a free port (never 8765, the stack is not touched):
//   1 · /proxy-status: six pages that ask a heavy scouting and close at once
//       cost about ONE scouting, not six (one computation at a time, a page
//       waiting its turn that has gone is dropped) — measured in CPU seconds of
//       the bridge; no BrokenPipeError in its log;
//   2 · two pages asking the same thing at the same time get one computation
//       and the same answer (shared, then reused a while);
//   3 · the model's address: a page of another site is refused (403) even with
//       a simple body, and nothing changes; this bridge has no secret, so a
//       local page keeps the Origin gate (check-em-ai proves the secret's gate).
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { skip } from "./esito.mjs";

const HERE = path.dirname(new URL(import.meta.url).pathname);
const ROOT = path.resolve(HERE, "../..");
const S3D = path.resolve(ROOT, "../s3Dgraphy");
const PY = process.env.PYTHON ?? (fs.existsSync(path.join(S3D, ".venv/bin/python")) ? path.join(S3D, ".venv/bin/python") : "python3");
if (!fs.existsSync(path.join(S3D, "src"))) skip("venv", "the whole check");
let n = 0;
const ok = (c, m) => { if (!c) { console.error(`check-bridge-gone: FAIL ${m}`); process.exit(1); } n++; console.log(`  ✓ ${m}`); };

const port = await new Promise((res) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
if (port === 8765) throw new Error("not on 8765");
const logFile = path.join(os.tmpdir(), `bridge-gone-${port}.log`);
const out = fs.openSync(logFile, "w");
const env = { ...process.env }; delete env.EM_BRIDGE_TOKEN;
const child = spawn(PY, [path.join(ROOT, "tools/em_bridge.py"), "--port", String(port), "--s3dgraphy", path.join(S3D, "src")],
  { stdio: ["ignore", out, out], env });
const B = `http://127.0.0.1:${port}`;
const stop = () => { try { child.kill(); } catch { /* gone */ } };
process.on("exit", stop);
for (let i = 0; i < 120; i++) { try { if ((await fetch(`${B}/health`)).ok) break; } catch { /* not yet */ } await new Promise((r) => setTimeout(r, 250)); }

// a heavy document: the fixture, fifteen times
const base = JSON.parse(fs.readFileSync(path.join(ROOT, "frontend/testdata/TempluMare.em.json"), "utf8"));
const g = base.graph;
const nodes = [], edges = [];
for (let k = 0; k < 15; k++) {
  for (const x of g.nodes) nodes.push({ ...x, id: `${x.id}__${k}` });
  for (const e of g.edges) edges.push({ ...e, id: `${e.id ?? "e"}__${k}`, source: `${e.source}__${k}`, target: `${e.target}__${k}` });
}
const doc = { ...base, graph: { ...g, nodes, edges } };
const cpu = () => {
  const t = execFileSync("ps", ["-o", "cputime=", "-p", String(child.pid)], { encoding: "utf8" }).trim().replace("-", ":");
  return t.split(":").map(Number).reduce((a, x) => a * 60 + x, 0);
};
const ask = async (body) => { const r = await fetch(`${B}/proxy-status`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); return [r.status, await r.text()]; };

// 1 · one honest scouting: how long it takes
let t0 = Date.now(), c0 = cpu();
const [st1] = await ask({ doc, mode: "scout", lang: "en" });
const one = cpu() - c0, oneS = (Date.now() - t0) / 1000;
ok(st1 === 200 && one > 0.5, `one scouting of ${nodes.length} nodes: ${oneS.toFixed(1)} s, ${one.toFixed(1)} s of CPU`);
// six pages asking six DIFFERENT scoutings, gone at once
c0 = cpu();
for (let i = 0; i < 6; i++) {
  const body = Buffer.from(JSON.stringify({ doc, mode: "scout", lang: `en-${i}` }));
  await new Promise((res) => {
    const s = net.connect(port, "127.0.0.1", () => {
      s.write(`POST /proxy-status HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: ${body.length}\r\n\r\n`);
      s.write(body);
      setTimeout(() => { s.destroy(); res(); }, 50);
    });
  });
}
const t1 = Date.now();
await fetch(`${B}/health`);
const health = (Date.now() - t1) / 1000;
await new Promise((r) => setTimeout(r, Math.max(3000, oneS * 2500)));
const gone = cpu() - c0;
ok(gone < one * 2, `six pages gone: ${gone.toFixed(1)} s of CPU, not six scoutings (${(one * 6).toFixed(1)} s): at most the one already started`);
ok(health < 2, `…and /health answers at once meanwhile (${health.toFixed(3)} s)`);

// 2 · two pages, the same question at the same time: one computation, the same answer
c0 = cpu();
const same = { doc, mode: "scout", lang: "it" };
const [a, b] = await Promise.all([ask(same), ask(same)]);
const both = cpu() - c0;
ok(a[0] === 200 && a[1] === b[1], "two pages asking the same get the same answer");
ok(both < one * 1.6, `…computed once (${both.toFixed(1)} s of CPU for both, one is ${one.toFixed(1)} s)`);
c0 = cpu();
const [c] = await ask(same);
ok(c === 200 && cpu() - c0 < one / 2, "…and reused a while after (a third asking costs no scouting)");

// 3 · the model's address and another site
const before = await (await fetch(`${B}/llm-endpoint`)).json();
const r3 = await fetch(`${B}/set-llm-endpoint`, { method: "POST", headers: { Origin: "https://elsewhere.example", "Content-Type": "text/plain" }, body: JSON.stringify({ base_url: "http://10.9.9.9/v1" }) });
const after = await (await fetch(`${B}/llm-endpoint`)).json();
ok(r3.status === 403 && after.base_url === before.base_url, "a page of another site cannot change the model's address (403, a simple body too; nothing changed)");
const r4 = await fetch(`${B}/set-llm-key`, { method: "OPTIONS", headers: { Origin: "https://elsewhere.example", "Access-Control-Request-Method": "POST" } });
ok(r4.status === 403, "…its preflight is refused too");

stop();
await new Promise((r) => setTimeout(r, 300));
const log = fs.readFileSync(logFile, "utf8");
ok(!/BrokenPipeError/.test(log), "no BrokenPipeError in the bridge's log");
console.log(`check-bridge-gone: ${n} checks passed`);
process.exit(0);
