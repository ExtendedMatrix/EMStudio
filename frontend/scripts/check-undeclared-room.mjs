// MICRO-PYA4 (E.D., 29 Dec 2026) · the data nobody declared, in a ROOM: it is where
// pyArchInit's `add_unit_records` put it. A stratigraph-server of this check (as in
// check-pt136-room: a free port, its data in a temporary folder, no OIDC), a bridge of this
// check, two pages:
//   · both are told, once, on entering, and not again at a reconnection;
//   · A takes a key out: it goes from B too; A undoes: it is back in both.
// The development stack is not touched.
//
//   node scripts/check-undeclared-room.mjs
import { spawn, spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import { bench } from "./page-bench.mjs";
import { skip } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const url = (p) => new URL(p, import.meta.url).pathname;
const SRV = process.env.STRATIGRAPH_SERVER_DIR ?? url("../../../stratigraph-server/"), SPY = path.join(SRV, ".venv/bin/python");
const S3D = url("../../../s3Dgraphy/"), PY = `${S3D}.venv/bin/python`;
if (!fs.existsSync(SPY)) skip("sibling", "stratigraph-server with its .venv");
if (!fs.existsSync(PY) || !fs.existsSync(`${S3D}src/s3dgraphy/undeclared.py`)) skip("venv", "s3dgraphy.undeclared (MICRO-PYA1)");
let checks = 0;
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (read, want, what) => { let got; for (let i = 0; i < 150; i++) { got = await read(); if (JSON.stringify(got) === JSON.stringify(want)) break; await sleep(200); } eq(got, want, what); };

const html = fs.readFileSync(path.join(freshDist(), "index.html"));
const web = createServer((_q, a) => { a.writeHead(200, { "Content-Type": "text/html" }); a.end(html); });
await new Promise((go) => web.listen(0, "localhost", go));
process.env.PORT = String(web.address().port);
const freePort = () => new Promise((res) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
const RD = fs.mkdtempSync(path.join(os.tmpdir(), "pya4-room-"));
const kids = [];
process.on("exit", () => { for (const k of kids) k.kill(); fs.rmSync(RD, { recursive: true, force: true }); });
const up = async (at, what) => { for (let i = 0; i < 200; i++) { try { if ((await fetch(at)).ok) return; } catch { /* not yet */ } await sleep(250); } throw new Error(`${what} did not start`); };
const [SP, BP] = [await freePort(), await freePort()];
const NODE = `http://127.0.0.1:${SP}`, BRIDGE = `http://127.0.0.1:${BP}`, ROOM = `pya4-test-${Date.now().toString(36)}`;
kids.push(spawn(SPY, ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", String(SP)], { cwd: SRV, stdio: "ignore",
  env: { HOME: process.env.HOME, PATH: "/usr/bin:/bin", EM_SERVER_ALLOW_ANON: "1", EM_SNAPSHOT_DIR: `${RD}/snap`, EM_ROOM_DIR: `${RD}/rooms`, EM_DATA_DIR: `${RD}/data`,
    EM_SCORTA_LOOP: "0", EM_SCORTA_AUTO: "0", EM_ROOM_SWEEP: "0", EM_PROBLEMS: "0", EM_STORE_CHECK: "0", EM_TRASH_SWEEP: "0", EM_SYNC_AUTO_LOOP: "0", PYTHONDONTWRITEBYTECODE: "1" } }));
kids.push(spawn(PY, [url("../../tools/em_bridge.py"), "--port", String(BP), "--fs-root", RD, "--s3dgraphy", `${S3D}src`],
  { env: { ...process.env, EM_BRIDGE_STATE_DIR: `${RD}/state`, PYTHONDONTWRITEBYTECODE: "1" }, stdio: "ignore" }));
await Promise.all([up(`${NODE}/v1/health`, "the server"), up(`${BRIDGE}/health`, "the bridge")]);

const N = (id, node_type, data = {}) => ({ id, node_type, name: id, description: "", data });
const file = path.join(RD, "scavo.em.json");
fs.writeFileSync(file, JSON.stringify({ header: { format: "em.json", version: "1.0" }, graph: { graph_id: "pya4", name: "Scavo", edges: [],
  nodes: [N("US1", "US", { saggio: "A", quota_rel: 12 }), N("US2", "US", { saggio: "B" }), N("EP", "EpochNode", { start_time: 0, end_time: 300 })] } }));
const seat = spawnSync(SPY, ["-m", "s3dgraphy", "room-import", file, "--node", NODE, "--room", ROOM, "--title", ROOM, "--token", "anon",
  "--journal", `${RD}/journal.json`, "--report-dir", RD, "--work-dir", `${RD}/packs`, "--json"], { env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" }, encoding: "utf8", maxBuffer: 1 << 26 });
eq(JSON.parse(seat.stdout).seeded.refused, 0, "the room is seated, its undeclared data with it");

const P = await bench("undeclared-room");
const errors = [];
const enter = async (orcid, name) => {
  const page = await (await P.browser.newContext({ viewport: { width: 1280, height: 860 } })).newPage();
  page.on("pageerror", (e) => { if (!/ResizeObserver loop/.test(String(e))) errors.push(String(e).slice(0, 300)); });
  await page.addInitScript(([orcid, name]) => {
    const WS = window.WebSocket; window.__ws = [];   // to break the line as a network does
    window.WebSocket = class extends WS { constructor(...a) { super(...a); window.__ws.push(this); } };
    if (sessionStorage.getItem("pya4")) return;
    localStorage.clear();
    localStorage.setItem("emstudio.locale", "en");
    localStorage.setItem("emstudio.identities", JSON.stringify({ current: orcid, known: [{ orcid, name, surname: "Prova", verified: false }] }));
    sessionStorage.setItem("pya4", "1");
  }, [orcid, name]);
  await page.goto(`http://localhost:${process.env.PORT}/?server=${encodeURIComponent(NODE)}&room=${encodeURIComponent(ROOM)}&bridge=${encodeURIComponent(BRIDGE)}`);
  await page.waitForFunction(() => window.__EM_DRAG__?.pt136?.room()?.connected && JSON.parse(window.__EM_DRAG__.graphJson())?.nodes?.some((n) => n.id === "US2"), null, { timeout: 90000 });
  return page;
};
const [A, B] = await Promise.all([enter("0000-0002-1361-0014", "Anna"), enter("0000-0003-4477-2013", "Bruno")]);
const NOTE = '#notices .notice[data-notice^="undeclared:"]', W = '.modal[data-app-dialog="undeclared"]', C = '.modal[data-app-dialog="undeclared-confirm"]';
await Promise.all([A, B].map((p) => p.locator(NOTE).waitFor({ timeout: 20000 })));
eq([await A.locator(NOTE).count(), await B.locator(NOTE).count()], [1, 1], "both are told on entering, once");
const data = (page) => page.evaluate(() => { const g = JSON.parse(window.__EM_DRAG__.pt136.liveGraph()), d = (id) => g.nodes.find((n) => n.id === id)?.data ?? {};
  return [d("US1").saggio ?? null, d("US1").quota_rel ?? null, d("US2").saggio ?? null]; });
eq(await data(B), ["A", 12, "B"], "the data is in the room");
await A.locator(`${NOTE} [data-notice-action]`).click();
await A.locator(`${W} tr[data-und-key="saggio"] input`).check();
await A.locator(`${W} [data-dialog-ok]`).click();
await A.locator(`${C} [data-dialog-ok]`).click();
await until(() => data(A), [null, 12, null], "A takes one key out");
await until(() => data(B), [null, 12, null], "…and it is out for B too");
await until(() => A.evaluate(() => document.getElementById("btn-undo").disabled), false, "Undo is offered");
await A.evaluate(() => document.getElementById("btn-undo").click());
await until(() => data(A), ["A", 12, "B"], "A undoes: the values are back");
await until(() => data(B), ["A", 12, "B"], "…for B too");
// the room comes again (a reconnection sends its whole document): not told twice
await B.locator(`${NOTE} .notice-close:not([data-notice-action])`).click();
const lines = await B.evaluate(() => { const n = window.__ws.length; for (const w of window.__ws) w.close(); return n; });
await B.waitForFunction((n) => window.__ws.length > n && window.__EM_DRAG__.pt136.room()?.connected, lines, { timeout: 60000 });
await sleep(2500);
eq(await B.locator(NOTE).count(), 0, "closed, it does not come back with a reconnection");
eq(errors, [], "no error of the pages");
await P.close();
console.log(`undeclared-room: ${checks} checks passed`);
process.exit();
