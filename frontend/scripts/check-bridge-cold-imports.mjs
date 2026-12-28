// MICRO-PT20 · a bridge just started, asked many things at once: no route
// fails because two threads imported the same cycle of s3dgraphy's packages
// for the first time together (importlib's _DeadlockError, seen in the
// verifica PT10/11 as a 500 of /landscape-cube: s3dgraphy.gis → geometry →
// geometry.migrate). The bridge imports the library whole before it serves
// (`_warm_s3dgraphy`); this check starts fresh bridges, fires the routes that
// import lazily in parallel at the first instant and reads the answers and the
// stderr. With EM_BRIDGE_WARM=0 (the old behaviour) the race CAN show up: the
// check reports it as information, it does not require it (a race).
//
//   node scripts/check-bridge-cold-imports.mjs            (ROUNDS=6)
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, realpathSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { skip } from "./esito.mjs";

const TOOLS = new URL("../../tools/", import.meta.url).pathname;
const FRONT = new URL("../", import.meta.url).pathname;
const S3D = process.env.S3DGRAPHY_DIR ?? new URL("../../../s3Dgraphy/", import.meta.url).pathname;
const PY = process.env.PYTHON ?? `${S3D}.venv/bin/python`;
if (!existsSync(`${S3D}src`)) skip("venv", "the whole check");
const ROUNDS = Number(process.env.ROUNDS ?? 6);
let checks = 0;
const fails = [];
const ok = (cond, what) => { checks++; if (!cond) fails.push(what); else console.log(`  ✓ ${what}`); };
const freePort = () => new Promise((res) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const doc = JSON.parse(readFileSync(`${FRONT}testdata/TempluMare.em.json`, "utf8"));
const ROUTES = ["/landscape-cube", "/functional-matrix", "/validate", "/graph/paleosurface", "/proxy-status", "/files-state"];

async function round(warm) {
  const dir = realpathSync(mkdtempSync(`${tmpdir()}/cold-`));
  const port = await freePort();
  let err = "";
  const br = spawn(PY, [`${TOOLS}em_bridge.py`, "--port", String(port), "--s3dgraphy", `${S3D}src`, "--fs-root", dir],
    { env: { ...process.env, EM_BRIDGE_STATE_DIR: `${dir}/.state`, EM_BRIDGE_WARM: warm ? "1" : "0", EM_BRIDGE_PARENT_PID: "" }, stdio: ["ignore", "ignore", "pipe"] });
  br.stderr.on("data", (d) => { err += d; });
  // wait for the socket only (not /health: the race is at the first requests)
  const t0 = Date.now();
  for (;;) {
    try { await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(500) }); break; } catch { /* not yet */ }
    if (Date.now() - t0 > 30000) break;
    await sleep(20);
  }
  const body = JSON.stringify({ doc, doc_path: "" });
  const asks = [];
  for (let i = 0; i < 4; i++) for (const r of ROUTES)
    asks.push(fetch(`http://127.0.0.1:${port}${r}`, { method: "POST", headers: { "content-type": "application/json" }, body, signal: AbortSignal.timeout(60000) })
      .then((x) => x.status, (e) => `error ${e.name}`));
  const st = await Promise.all(asks);
  br.kill("SIGTERM");
  await sleep(200);
  const deadlocks = (err.match(/_DeadlockError/g) ?? []).length;
  const warmed = /s3dgraphy warmed: (\d+) modules in (\d+) ms/.exec(err);
  return { st, deadlocks, five: st.filter((s) => s === 500).length, warmed: warmed ? { n: +warmed[1], ms: +warmed[2] } : null };
}

let total = 0, five = 0, warmedOnce = null;
for (let i = 0; i < ROUNDS; i++) {
  const r = await round(true);
  total += r.deadlocks; five += r.five; warmedOnce ??= r.warmed;
}
ok(!!warmedOnce && warmedOnce.n > 100, `the bridge imports s3dgraphy before it serves (${warmedOnce?.n} modules, ${warmedOnce?.ms} ms)`);
ok(total === 0, `${ROUNDS} cold bridges × ${ROUTES.length * 4} parallel requests: no _DeadlockError (${total})`);
ok(five === 0 || total === 0, `no 500 from an import (${five} answers 500, none a deadlock)`);
// for information: the old behaviour (no warm-up) under the same race
let old = 0;
for (let i = 0; i < Math.min(ROUNDS, 4); i++) old += (await round(false)).deadlocks;
console.log(`  · without the warm-up (EM_BRIDGE_WARM=0): ${old} _DeadlockError in ${Math.min(ROUNDS, 4)} rounds (a race: 0 is possible)`);

console.log(fails.length ? `\n✗ ${fails.length}/${checks} failed:\n  - ${fails.join("\n  - ")}` : `\n✓ ${checks}/${checks} cold-import checks passed`);
process.exit(fails.length ? 1 : 0);
