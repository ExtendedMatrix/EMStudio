// MICRO-PT145 · the working notes in a room: two people, two pages (E.D., 28 Dec
// 2026: «creare, attaccare, modificare, risolvere arrivano agli altri»).
//
// The bench is check-pt136-room.mjs's: a stratigraph-server of this check (the
// checkout beside this one, its .venv; STRATIGRAPH_SERVER_DIR overrides) on a free
// port, its data in a temporary folder, stopped at the end by its pid. The
// development stack is not touched.
//
//   A writes a note on US1, attaches it to US2, moves it, edits it, resolves it;
//   B sees each, with its place; B reopens it and A sees it; A removes US2: the
//   note stays in both. The two graphs are equal at the end.
//
//   node scripts/check-notes-room.mjs     (the page: fresh-dist.mjs, or EM_DIST=<folder>; SHOTS=<folder>)
import { createServer } from "node:http";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { skip } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const FE = new URL("..", import.meta.url).pathname;
const DIST = path.join(freshDist(), "index.html");
const SHOTS = process.env.SHOTS || null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const SRV = process.env.STRATIGRAPH_SERVER_DIR ?? new URL("../../../stratigraph-server/", import.meta.url).pathname;
const SPY = path.join(SRV, ".venv/bin/python");
let checks = 0;
const failures = [];
const ok = (c, what, detail) => {
  checks++;
  console.log(`  ${c ? "✓" : "✗"} ${what}${!c && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 600)}` : ""}`);
  if (!c) failures.push(what);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function loadPw() {
  for (const t of [process.env.PLAYWRIGHT_CORE, "playwright-core",
    new URL("../../.claude/wip/reports/2026-10-08-audit-interazioni/node_modules/playwright-core/index.js", import.meta.url).pathname]) {
    if (!t) continue;
    try { const m = await import(t); return m.chromium ? m : m.default; } catch { /* next */ }
  }
  return null;
}
const pw = await loadPw();
if (!pw || !fs.existsSync(DIST)) skip([!pw && "playwright", !fs.existsSync(DIST) && "build"], "the whole check");
if (!fs.existsSync(SPY)) skip("sibling", "stratigraph-server with its .venv");

const html = fs.readFileSync(DIST);
const web = createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "text/html" }); res.end(html);
});
await new Promise((r) => web.listen(0, "127.0.0.1", r));
const APP = `http://127.0.0.1:${web.address().port}/`;
const freePort = () => new Promise((res) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });

// ── the two people: an iD each (valid checksums, not test iDs) ──────────────
const PEOPLE = {
  A: { orcid: "0000-0002-1361-0014", name: "Anna", surname: "Prima" },
  B: { orcid: "0000-0003-4477-2013", name: "Bruno", surname: "Secondo" },
};

// ── the study of the room ─────────────────────────────────────────────────
function fixture() {
  const nodes = [
    { id: "US1", node_type: "US", name: "US1", description: "a floor" },
    { id: "US2", node_type: "US", name: "US2", description: "a wall" },
    { id: "US3", node_type: "US", name: "US3", description: "a layer" },
    { id: "EP", node_type: "EpochNode", name: "Period 1", description: "", data: { start_time: 0, end_time: 100 } },
  ];
  const e = (s, t, ty) => ({ id: `${s}__${ty}__${t}`, source: s, target: t, edge_type: ty });
  const edges = [e("US1", "US2", "is_after"), e("US2", "US3", "is_after"), ...["US1", "US2", "US3"].map((u) => e(u, "EP", "has_first_epoch"))];
  return { header: { format: "em.json", version: "1.0" }, graph: { graph_id: "pt145", name: "PT145 · notes in a room", nodes, edges } };
}

// ── the server of this check ────────────────────────────────────────────────
const RD = fs.mkdtempSync(path.join(os.tmpdir(), "pt145-room-"));
const SP = await freePort();
const env = { HOME: process.env.HOME, PATH: "/usr/bin:/bin", EM_SERVER_ALLOW_ANON: "1",
  EM_SNAPSHOT_DIR: `${RD}/snap`, EM_ROOM_DIR: `${RD}/rooms`, EM_DATA_DIR: `${RD}/data`,
  EM_SCORTA_LOOP: "0", EM_SCORTA_AUTO: "0", EM_ROOM_SWEEP: "0", EM_PROBLEMS: "0", EM_STORE_CHECK: "0",
  EM_TRASH_SWEEP: "0", EM_SYNC_AUTO_LOOP: "0", PYTHONDONTWRITEBYTECODE: "1" };
const srv = spawn(SPY, ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", String(SP)], { cwd: SRV, env, stdio: ["ignore", "ignore", "pipe"] });
let srvErr = "";
srv.stderr.on("data", (x) => { srvErr = (srvErr + String(x)).slice(-6000); });
const NODE = `http://127.0.0.1:${SP}`;
const ROOM = `pt145-test-${Date.now().toString(36)}`;
let browser = null;
const stopAll = async () => {
  try { await browser?.close(); } catch { /* */ }
  try { process.kill(srv.pid, "SIGTERM"); } catch { /* gone */ }
  await sleep(600);
  try { process.kill(srv.pid, 0); process.kill(srv.pid, "SIGKILL"); } catch { /* stopped */ }
  web.close();
  fs.rmSync(RD, { recursive: true, force: true });
};

try {
  let on = false;
  for (let i = 0; i < 160 && !on; i++) { try { on = (await fetch(`${NODE}/v1/health`)).ok; } catch { await sleep(250); } }
  if (!on) { console.log(srvErr); throw new Error("the check's server did not start"); }
  const health = await (await fetch(`${NODE}/v1/health`)).json();
  ok(true, `a stratigraph-server of this check on :${SP} (pid ${srv.pid}, ${health.version ?? "?"}, auth ${health.auth ?? "?"}), data in ${RD}`);
  // ── the room, seated by the engine ─────────────────────────────────────────
  const work = path.join(RD, "seat");
  fs.mkdirSync(work, { recursive: true });
  const src = path.join(work, "pt145.em.json");
  fs.writeFileSync(src, JSON.stringify(fixture()));
  const seat = spawnSync(SPY, ["-m", "s3dgraphy", "room-import", src, "--node", NODE, "--room", ROOM, "--title", ROOM,
    "--token", "anon", "--journal", `${work}/journal.json`, "--report-dir", work, "--work-dir", `${work}/packs`, "--json"],
    { env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" }, encoding: "utf-8", maxBuffer: 1 << 26 });
  let seated = null; try { seated = JSON.parse(seat.stdout); } catch { console.log(seat.stderr.slice(-2000)); }
  ok(seated?.seeded?.applied > 0 && seated.seeded.refused === 0, `the room ${ROOM} seated (${seated?.seeded?.applied} operations, ${seated?.seeded?.refused} refused)`);

  // ── the two pages ──────────────────────────────────────────────────────────
  const CHR = `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
  browser = await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const pages = {};
  const errors = { A: [], B: [] };
  for (const who of ["A", "B"]) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => { if (!/ResizeObserver loop/.test(String(e))) errors[who].push(String(e).slice(0, 300)); });
    await page.route(/:(8765)\//, (r) => r.abort());
    const p = PEOPLE[who];
    await page.addInitScript(([orcid, name, surname]) => {
      if (sessionStorage.getItem("pt145")) return;
      localStorage.clear();
      localStorage.setItem("emstudio.locale", "en");
      localStorage.setItem("emstudio.identities", JSON.stringify({ current: orcid, known: [{ orcid, name, surname, verified: false }] }));
      sessionStorage.setItem("pt145", "1");
    }, [p.orcid, p.name, p.surname]);
    await page.goto(`${APP}?server=${encodeURIComponent(NODE)}&room=${encodeURIComponent(ROOM)}`);
    pages[who] = page;
  }
  const { A, B } = pages;
  const inRoom = (page) => page.waitForFunction(() => {
    const r = window.__EM_DRAG__?.pt136?.room();
    return r && r.connected && JSON.parse(window.__EM_DRAG__.graphJson()).nodes.some((n) => n.id === "US1");
  }, null, { timeout: 90000 }).then(() => true, () => false);
  const [inA, inB] = await Promise.all([inRoom(A), inRoom(B)]);
  ok(inA && inB, "two pages in the same room (the web door ?server=&room=, the node runs open)",
    { A: await A.evaluate(() => window.__EM_DRAG__?.pt136?.room?.() ?? null), B: await B.evaluate(() => window.__EM_DRAG__?.pt136?.room?.() ?? null), log: (await A.evaluate(() => window.__EM_DRAG__?.logTail?.(20) ?? [])) });
  if (!inA || !inB) throw new Error("the pages did not enter the room");

  const G = async (page) => JSON.parse(await page.evaluate(() => window.__EM_DRAG__.pt136.liveGraph()));
  const until = (page, fn, arg, ms = 20000) => page.waitForFunction(`((g, a, D) => (${fn.toString()})(g, a, D))(JSON.parse(window.__EM_DRAG__.pt136.liveGraph()), ${JSON.stringify(arg ?? null)}, window.__EM_DRAG__)`, null, { timeout: ms }).then(() => true, () => false);
  const box = (page, id) => page.evaluate((id) => {
    const cv = [...document.querySelectorAll("canvas")].filter((c) => c.offsetWidth > 300).sort((a, b) => b.offsetWidth * b.offsetHeight - a.offsetWidth * a.offsetHeight)[0]?.getBoundingClientRect();
    const x = window.__EM_SCENE__()?.boxes.find((n) => n.id === id);
    return x && cv ? { x: x.x + cv.left, y: x.y + cv.top, w: x.w, h: x.h } : null;
  }, id);
  const drag = async (page, from, to) => {
    await page.mouse.move(from.x, from.y); await sleep(100); await page.mouse.down();
    for (let k = 1; k <= 8; k++) await page.mouse.move(from.x + (to.x - from.x) * k / 8, from.y + (to.y - from.y) * k / 8);
    await sleep(60); await page.mouse.up(); await sleep(300);
  };
  const note = (g) => g.nodes.find((n) => n.node_type === "comment");
  const aboutOf = (g) => g.edges.filter((e) => e.edge_type === "is_about").map((e) => e.target).sort();
  const shot = (page, n) => (SHOTS ? page.screenshot({ path: path.join(SHOTS, `room-${n}.png`) }) : null);
  await sleep(2500);
  for (const p of [A, B]) { await p.evaluate(() => { const D = window.__EM_DRAG__, a = D.sceneOf("US1"), z = D.sceneOf("US3"); if (a && z) D.frameWorld(Math.min(a.x, z.x), Math.min(a.y, z.y), Math.abs(a.x - z.x) + 420, Math.abs(z.y - a.y) + z.h, 110); }); }
  await sleep(600);

  console.log("· A writes a note, B sees it");
  const u = await box(A, "US1");
  ok(!!u, "US1 is drawn in A");
  await A.mouse.click(u.x + u.w / 2, u.y + u.h / 2, { button: "right" });
  await A.locator('.ctx-menu [data-cmd="note-add"]').click();
  await A.locator(".note-form .note-text").fill("Check the joint with US2");
  await A.locator('.note-form [data-note-act="save"]').click();
  ok(await until(B, (g) => g.nodes.some((n) => n.node_type === "comment" && n.description === "Check the joint with US2") && g.edges.some((e) => e.edge_type === "is_about" && e.target === "US1")), "B has the note, about US1");
  const id = note(await G(A)).id;
  ok(note(await G(B))?.id === id && note(await G(B)).data?.state === "open", "…the same note, open");
  const place = (page) => page.evaluate((id) => { const p = window.__EM_DRAG__.stored(id); return p ? [p.x, p.y, p.w ?? p.width, p.h ?? p.height].map((v) => Math.round(v)) : null; }, id);
  const samePlace = async () => { for (let i = 0; i < 50; i++) { const [a, b] = [await place(A), await place(B)]; if (a && JSON.stringify(a) === JSON.stringify(b)) return true; await sleep(200); } return false; };
  ok(await samePlace(), "…in the same place", [await place(A), await place(B)]);
  ok(!!(await box(B, id)), "…and drawn");

  console.log("· attached, moved, resized");
  let n = await box(A, id), t2 = await box(A, "US2");
  await A.mouse.move(n.x + n.w / 2, n.y + n.h / 2); await sleep(150);
  await drag(A, { x: n.x + n.w + 6, y: n.y + n.h / 2 }, { x: t2.x + t2.w / 2, y: t2.y + t2.h / 2 });
  ok(await until(B, (g) => g.edges.filter((e) => e.edge_type === "is_about").length === 2), "A attaches it to US2: B has the two lines", aboutOf(await G(A)));
  n = await box(A, id);
  await drag(A, { x: n.x + 14, y: n.y + 8 }, { x: n.x + 74, y: n.y + 38 });
  n = await box(A, id);
  await drag(A, { x: n.x + n.w - 3, y: n.y + n.h - 3 }, { x: n.x + n.w + 37, y: n.y + n.h + 27 });
  ok(await samePlace(), "moved and resized in A: the same place and size in B", [await place(A), await place(B)]);

  console.log("· edited, resolved, reopened");
  n = await box(A, id);
  await A.mouse.dblclick(n.x + n.w / 2, n.y + n.h / 2);
  await A.locator(".note-form .note-text").fill("The joint with US2 is clear: it leans on it");
  await A.locator('.note-form [data-note-act="save"]').click();
  ok(await until(B, (g) => g.nodes.some((n) => n.node_type === "comment" && /leans/.test(n.description))), "B reads the new text");
  await shot(B, "B-sees-the-note");
  const state = async (page) => { await page.evaluate((id) => window.__EM_DRAG__.select(id), id); await page.locator(`.insp-notes[data-notes-of="${id}"] [data-note-act="state"]`).click(); };
  await state(A);
  ok(await until(B, (g) => g.nodes.some((n) => n.node_type === "comment" && n.data?.state === "resolved")), "A resolves it: resolved in B");
  await shot(B, "B-resolved");
  await state(B);
  ok(await until(A, (g) => g.nodes.some((n) => n.node_type === "comment" && n.data?.state === "open")), "B reopens it: open in A");

  console.log("· the unit goes, the note stays");
  await A.evaluate(() => { window.__EM_DRAG__.select("US2"); window.__EM_DRAG__.pt136.deleteSelected(); });
  await sleep(500);
  const c = A.locator('[data-role="delete-confirm"] [data-action="trace"]'); if (await c.count()) await c.click();
  ok(await until(B, (g) => !g.nodes.some((n) => n.id === "US2") && g.nodes.some((n) => n.node_type === "comment")), "US2 removed: the note is still in B");
  const sig = (g) => JSON.stringify([g.nodes.map((n) => n.id).sort(), g.edges.map((e) => `${e.source}|${e.edge_type}|${e.target}`).sort()]);
  let same = false; for (let i = 0; i < 50 && !same; i++) { same = sig(await G(A)) === sig(await G(B)); if (!same) await sleep(200); }
  ok(same, "the two graphs are the same", [sig(await G(A)), sig(await G(B))]);
  ok(!errors.A.length && !errors.B.length, "no error on the two pages", errors);
} catch (e) {
  failures.push(String(e?.stack ?? e).slice(0, 800));
  console.log(`  ✗ ${String(e?.stack ?? e).slice(0, 800)}`);
} finally {
  await stopAll();
  let alive = true;
  try { process.kill(srv.pid, 0); } catch { alive = false; }
  console.log(`  · the check's server (pid ${srv.pid}) ${alive ? "STILL RUNNING" : "stopped"}; its folder removed`);
}
if (failures.length) { console.log(`check-notes-room: ${failures.length} FAILED of ${checks}`); process.exit(1); }
console.log(`check-notes-room: ${checks} checks passed`);
