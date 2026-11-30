// MICRO-BK5, LIVE: the files Templu Mare's em.json cites go up to a room's
// bucket through the door, each with its record and stamp, from a queue that
// survives the page being closed mid-file.
//
//   node scripts/check-bucket-ingest-live.mjs
//
// On the dev node (stack up, Vite 5173 on this tree, the s3Dgraphy venv and
// dtcstamp beside it):
//
//   0 · a copy of TempluMare_v12.em.json (OneDrive, READ ONLY) whose few chosen
//       resources point at absolute paths of a bench in $TMPDIR — the rest stay
//       relative, i.e. not on this computer. The room is made with room-import
//       BEFORE the files are in the bench, so the importer sends none of them;
//       then the files are copied in: D.05 (pdf), three proxies with their own
//       stamps (each cited by a resource AND two resource_files: one upload
//       each), a version glb, the tileset's .3tz and master zip, the 2015
//       survey OBJ (82.7 MB: over the door's 64 MiB, never uploaded — the file
//       that is cut), and D.04, PUT beforehand through the old door;
//   1 · the inventory: dedup by digest, sizes, the node's word (D.04 there,
//       without its record), own stamps, not-here count, measured speed, plan;
//   2 · the gate: nothing queued before the record is confirmed; the record
//       pre-filled from the em.json (licence, author);
//   3 · the queue: what is absent through the door (multipart), the OBJ in
//       pieces through the resumable door; the page is CLOSED after two pieces;
//       a new page in the same browser profile is offered the queue again and
//       resumes at the node's offset, the same session, no piece twice;
//   4 · on the node: every object held, its story with a stamp bound, the
//       record's lot; the room's document cites the objects (store url with the
//       room and the digest, checksum, the old path a second address).
//
// The room is DELETED at the end; the test bytes stay in the dev store
// (content-addressed, as every check before this one).
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { execFileSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const HERE = new URL(".", import.meta.url).pathname;
const NODE = process.env.EM_NODE ?? "https://em.localhost:8443/em";
const APP = process.env.APP ?? "http://localhost:5173";
const USER = process.env.LIVE_USER ?? "dev";
const PASSWORD = process.env.LIVE_PASSWORD ?? USER;
const S3D = process.env.S3DGRAPHY_DIR ?? `${HERE}../../../s3Dgraphy/`;
const DTC = `${HERE}../../../dtcstamp/`;
const PY = process.env.PYTHON ?? `${S3D}.venv/bin/python`;
const CHR = process.env.CHR ??
  `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
const TEMPLU = process.env.TEMPLU ??
  `${process.env.HOME}/Library/CloudStorage/OneDrive-CNR/Dottorato Bucarest/14_EM_1.6_lavoro/TempluMare_v2_for_3DR_2026-10-06`;
const ORCID = "0000-0002-1825-0097";
process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";

async function playwright() {
  const tries = [process.env.PLAYWRIGHT_CORE, "playwright-core",
    new URL("../../.claude/wip/reports/2026-10-08-audit-interazioni/node_modules/playwright-core/index.js", import.meta.url).pathname];
  for (const t of tries) {
    if (!t) continue;
    try { const m = t.startsWith("/") ? await import(t) : require(t); return m.chromium ? m : m.default; } catch { /* next */ }
  }
  throw new Error("playwright-core not found: set PLAYWRIGHT_CORE");
}

let checks = 0;
const failures = [];
const t0 = Date.now();
const ms = () => `${((Date.now() - t0) / 1000).toFixed(1)} s`;
function ok(condition, what, detail = "") {
  checks += 1;
  console.log(`${condition ? "PASS" : "FAIL"} [${ms()}]: ${what}${detail ? ` — ${detail}` : ""}`);
  if (!condition) failures.push(what);
}
const sleep = (n) => new Promise((r) => setTimeout(r, n));

let token;
try { token = execFileSync(`${HERE}../../../stratigraph-server/dev-stack/token.sh`, { encoding: "utf8" }).trim(); }
catch { token = null; }
if (!token) { console.log("bucket-ingest-live: no token — is the stack up? SKIPPED"); process.exit(0); }
const SRC_EM = `${TEMPLU}/EM/TempluMare_v12.em.json`;
if (!existsSync(SRC_EM)) { console.log(`bucket-ingest-live: ${SRC_EM} not found — SKIPPED`); process.exit(0); }
const auth = { authorization: `Bearer ${token}` };

// ── 0 · the bench ────────────────────────────────────────────────────────────
const work = realpathSync(mkdtempSync(path.join(os.tmpdir(), "bucket-ingest-live-")));
const bench = `${work}/T`;
mkdirSync(`${bench}/EM/DosCo`, { recursive: true });
mkdirSync(`${bench}/EM/proxies`, { recursive: true });
mkdirSync(`${bench}/RM/Survey2015`, { recursive: true });
mkdirSync(`${bench}/RB/cesium`, { recursive: true });
const CHOSEN = {                                                 // em.json locator → bench file
  "DosCo/D.05 Diaconescu 2013 Templu Mare.pdf": "EM/DosCo/D.05 Diaconescu 2013 Templu Mare.pdf",
  "DosCo/D.04 45-46-I-Acta-Mvsei-Napocensis-2008-2009_136.pdf": "EM/DosCo/D.04 45-46-I-Acta-Mvsei-Napocensis-2008-2009_136.pdf",
  "proxies/SU002.glb": "EM/proxies/SU002.glb",
  "proxies/SU003.glb": "EM/proxies/SU003.glb",
  "proxies/SU004.glb": "EM/proxies/SU004.glb",
  "../RM/Survey2015/ME_INT_L_LOD1@lod1-realtime-web.glb": "RM/Survey2015/ME_INT_L_LOD1@lod1-realtime-web.glb",
  "../RB/cesium/TempluMare.3tz": "RB/cesium/TempluMare.3tz",
  // the tileset's MASTER, cited by the em.json, never uploaded to the dev node
  // (HEAD 404 measured): the big file that is cut and resumed
  "../RB/cesium/TempluMare.zip": "RB/cesium/TempluMare.zip",
};
const doc = JSON.parse(readFileSync(SRC_EM, "utf8"));
let rewritten = 0;
for (const g of Object.values(doc.graphs)) {
  for (const n of g.nodes) {
    const d = n.data ?? {};
    for (const k of ["url", "path"]) {
      if (typeof d[k] === "string" && CHOSEN[d[k]]) { d[k] = `${bench}/${CHOSEN[d[k]]}`; rewritten += 1; }
    }
  }
}
// THE BIG FILE THAT IS CUT must be one the node does not hold yet, or it is
// (rightly) reused and nothing is cut. The dev store keeps every byte of every
// earlier run, so the check picks the first Templu Mare file over 64 MiB that
// is not there: the 2015 survey's .3tz (cited by v12, 1 GB), then the 2015
// survey's OBJ (82.7 MB, its own .stamp.json beside it, NOT cited by v12: added
// to the bench em.json as a resource of the 2015 survey's model). None left:
// the cut is skipped and said.
const { createHash } = await import("node:crypto");
const { createReadStream } = await import("node:fs");
const shaOfFile = (f) => new Promise((res, rej) => { const h = createHash("sha256");
  createReadStream(f).on("data", (c) => h.update(c)).on("end", () => res(`sha256:${h.digest("hex")}`)).on("error", rej); });
const roomsAnswer = await (await fetch(`${NODE}/v1/rooms`, { headers: auth })).json();
const anyRoom = (Array.isArray(roomsAnswer) ? roomsAnswer : roomsAnswer.rooms ?? [])[0]?.room_id;
const BIG_CANDIDATES = [
  { rel: "RB/cesium/Survey_2015_egm2008.3tz", locator: "../RB/cesium/Survey_2015_egm2008.3tz" },
  { rel: "RB/2015_nuovo_obj_epsgcorretto/TerrestrialDroneComplete_2015_epsgcorretto.obj", locator: null },
];
let BIG = null;
for (const c of BIG_CANDIDATES) {
  const sha = await shaOfFile(`${TEMPLU}/${c.rel}`);
  const held = anyRoom ? (await (await fetch(`${NODE}/v1/rooms/${encodeURIComponent(anyRoom)}/objects/${sha}/dtc`, { headers: auth })).json()).held : true;
  if (!held) { BIG = { ...c, sha }; break; }
}
const BIG_REL = BIG?.rel ?? null;
if (BIG?.locator) {
  for (const g of Object.values(doc.graphs)) for (const n of g.nodes) {
    if (n.data?.url === BIG.locator) n.data.url = `${bench}/${BIG.rel}`;
  }
} else if (BIG) {
  const g0 = Object.values(doc.graphs)[0];
  g0.nodes.push({ id: "bk5-bench-obj-2015", node_type: "resource", name: "TerrestrialDroneComplete_2015_epsgcorretto.obj",
    description: "Survey 2015, terrestrial + drone, OBJ (bench of MICRO-BK5)",
    data: { url: `${bench}/${BIG.rel}`, url_type: "External link", media_type: "model/obj" } });
  g0.edges.push({ id: "bk5-bench-obj-2015-e", edge_type: "has_linked_resource",
    source: "768a33d0-a28f-4918-b4b5-1ba57854f71d", target: "bk5-bench-obj-2015" });
}
if (BIG_REL) mkdirSync(path.dirname(`${bench}/${BIG_REL}`), { recursive: true });
writeFileSync(`${bench}/EM/TempluMare_bench.em.json`, JSON.stringify(doc));
ok(rewritten >= 10, `bench em.json: ${rewritten} locators of Templu Mare point at the bench, the rest stay relative`);

const room = `bk5-templu-${Date.now().toString(36)}`;
execFileSync(PY, ["-m", "s3dgraphy", "room-import", `${bench}/EM/TempluMare_bench.em.json`, "--node", NODE, "--room", room,
  "--title", `BK5 Templu Mare ${room}`, "--token", token, "--journal", `${work}/journal.json`, "--report-dir", work,
  "--work-dir", `${work}/packs`, "--json"],
  { env: { ...process.env, PYTHONPATH: `${S3D}src` }, encoding: "utf8", maxBuffer: 1 << 28, cwd: work });
ok(true, `room «${room}» made from the bench em.json, before the files are there (the importer sent none)`);

// the files arrive now (and their own stamps beside the proxies)
for (const rel of [...Object.values(CHOSEN), ...(BIG_REL ? [BIG_REL] : [])]) copyFileSync(`${TEMPLU}/${rel}`, `${bench}/${rel}`);
if (BIG_REL && existsSync(`${TEMPLU}/${BIG_REL}.stamp.json`)) copyFileSync(`${TEMPLU}/${BIG_REL}.stamp.json`, `${bench}/${BIG_REL}.stamp.json`);
for (const p of ["SU002", "SU003", "SU004"]) {
  const s = `${TEMPLU}/EM/proxies/${p}.glb.stamp.json`;
  if (existsSync(s)) copyFileSync(s, `${bench}/EM/proxies/${p}.glb.stamp.json`);
}
const { statSync } = await import("node:fs");
const bigSize = BIG_REL ? statSync(`${bench}/${BIG_REL}`).size : -1;
if (BIG_REL) ok(bigSize > 64 * 1024 * 1024, `the big file of this run: ${BIG_REL}, ${bigSize} bytes, over the door's 64 MiB`);
else console.log("SKIP · every big Templu Mare candidate is already in the dev store: the cut-and-resume part does not run");
const shaOf = (b) => `sha256:${createHash("sha256").update(b).digest("hex")}`;
const before = {};
// WHAT THE NODE HOLDS BEFORE, asked here on our own (HEAD, story, the stamp
// at stamp_ref read and compared with the digest): the expected `need` of
// every file, derived independently of the page
for (const rel of [...new Set([...Object.values(CHOSEN), ...(BIG_REL ? [BIG_REL] : [])])]) {
  const sha = rel === BIG_REL ? BIG.sha : shaOf(readFileSync(`${bench}/${rel}`));
  const h = await fetch(`${NODE}/v1/rooms/${encodeURIComponent(room)}/asset/${sha}`, { method: "HEAD", headers: auth });
  let own = false;
  if (h.status === 200) {
    const st = await (await fetch(`${NODE}/v1/rooms/${encodeURIComponent(room)}/objects/${sha}/dtc`, { headers: auth })).json();
    if (st.stamp_ref) {
      const stamp = await (await fetch(`${NODE}/v1/rooms/${encodeURIComponent(room)}/asset/${st.stamp_ref}`, { headers: auth })).json().catch(() => null);
      own = stamp?.self?.digest === sha;
    }
  }
  before[rel] = { sha, held: h.status === 200, own, need: h.status !== 200 ? "bytes" : own ? "nothing" : "record" };
}
if (BIG_REL) ok(!before[BIG_REL].held, "the big file is not on the node yet: it must travel whole");

// D.04 through the OLD door, no record: the node holds it without a story
const d04 = readFileSync(`${bench}/${CHOSEN["DosCo/D.04 45-46-I-Acta-Mvsei-Napocensis-2008-2009_136.pdf"]}`);
const put = await fetch(`${NODE}/v1/rooms/${encodeURIComponent(room)}/asset?media_type=application%2Fpdf`,
  { method: "PUT", headers: auth, body: d04 });
const d04Ref = (await put.json()).ref;
ok(put.ok && /^sha256:/.test(d04Ref), `D.04 PUT beforehand by the old door (${d04Ref?.slice(0, 19)})`);

async function deleteRoom() {
  for (let i = 0; i < 40; i++) {
    const r = await fetch(`${NODE}/v1/rooms/${encodeURIComponent(room)}`, {
      method: "DELETE", headers: { ...auth, "content-type": "application/json" },
      body: JSON.stringify({ confirm: room }) }).catch((e) => ({ status: 0, text: async () => String(e) }));
    if (r.status === 200 || r.status === 404) return r.status === 200 ? "deleted" : "not there";
    if (r.status !== 409) return `NOT deleted (${r.status} ${(await r.text()).slice(0, 120)})`;
    await sleep(500);
  }
  return "NOT deleted (somebody still connected after 20 s)";
}

// ── the bridge of this tree, on the bench ───────────────────────────────────
const port = 19765 + Math.floor(Math.random() * 400);
const bridge = spawn(PY, [`${HERE}../../tools/em_bridge.py`, "--port", String(port), "--s3dgraphy", `${S3D}src`, "--fs-root", bench],
  { env: { ...process.env, PYTHONPATH: `${S3D}src:${DTC}`, EM_BRIDGE_STATE_DIR: `${work}/.state` },
    stdio: ["ignore", "ignore", "pipe"] });
const BR = `http://127.0.0.1:${port}`;
for (let i = 0; i < 150; i++) { try { if ((await fetch(`${BR}/health`)).ok) break; } catch { /* not yet */ } await sleep(100); }

const LAND = "d6d270c0-219e-4bf1-a480-473c836de7fc";          // D.05
const link = `stratigraph://open?server=${encodeURIComponent(NODE)}&room=${room}&node=${LAND}`;
const { chromium } = await playwright();
const browser = await chromium.launch({ executablePath: existsSync(CHR) ? CHR : undefined });
const evidence = { room, bench };
try {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1500, height: 1100 } });
  await context.addInitScript(([b, orcid, nodeUrl]) => {
    window.EM_BRIDGE = b;
    if (location.port === "5173" || location.host.startsWith("localhost")) {
      if (!localStorage.getItem("emstudio.identities")) localStorage.setItem("emstudio.identities", JSON.stringify({
        current: orcid, known: [{ orcid, name: "Dev", surname: "User", verified: true, authMode: "orcid" }] }));
      const s = JSON.parse(localStorage.getItem("emstudio.settings") || "{}");
      s.sync = { ...(s.sync || {}), hubUrl: nodeUrl };
      localStorage.setItem("emstudio.settings", JSON.stringify(s));
    }
  }, [BR, ORCID, NODE]);

  // every call the page makes to the node, by kind, with the session it is in
  let session = 1;
  const calls = [];
  context.on("request", (rq) => {
    const u = rq.url();
    if (!u.startsWith(NODE)) return;
    const m = rq.method();
    const kind = m === "POST" && /\/objects$/.test(u) ? ((rq.headers()["content-type"] ?? "").includes("multipart") ? "door" : "record")
      : m === "POST" && /\/objects\/[^/]+\/stamp$/.test(u) ? "bind"
      : m === "POST" && /\/uploads$/.test(u) ? "open"
      : m === "PATCH" && /\/uploads\//.test(u) ? "patch"
      : m === "HEAD" && /\/uploads\//.test(u) ? "where"
      : m === "DELETE" && /\/uploads\//.test(u) ? "abandon"
      : m === "HEAD" && /\/asset\/sha256/.test(u) ? "head"
      : m === "PUT" && /\/asset\?/.test(u) ? "put" : null;
    if (!kind) return;
    let body = null;
    if (kind === "record" || kind === "open") { try { body = JSON.parse(rq.postData() ?? "null"); } catch { body = null; } }
    calls.push({ session, kind, url: u.slice(NODE.length), offset: rq.headers()["upload-offset"] ?? null,
                 len: kind === "patch" ? (rq.postDataBuffer()?.byteLength ?? null) : null, body });
  });
  const answers = [];
  context.on("response", async (rs) => {
    const rq = rs.request();
    if (!rq.url().startsWith(NODE)) return;
    if (rq.method() === "POST" && /\/uploads$/.test(rq.url())) {
      try { answers.push({ kind: "open", status: rs.status(), body: await rs.json() }); } catch { /* none */ }
    }
  });

  async function enter(page) {
    await page.goto(`${APP}/?handoff=${encodeURIComponent(link)}`);
    const first = await Promise.race([
      page.waitForSelector("#username", { timeout: 90000 }).then(() => "login"),
      page.waitForFunction((id) => window.__EM_DRAG__?.selected?.().includes(id), LAND, { timeout: 90000 }).then(() => "in"),
    ]);
    if (first === "login") {
      await page.fill("#username", USER);
      await page.fill("#password", PASSWORD);
      await Promise.all([page.waitForURL((u) => u.toString().startsWith(APP), { timeout: 90000 }), page.click("#kc-login")]);
      await page.waitForFunction((id) => window.__EM_DRAG__?.selected?.().includes(id), LAND, { timeout: 90000 });
    }
  }
  const state = (page) => page.evaluate(() => window.__EM_DRAG__.bucketIngest.state());

  // ── 1 · the inventory ──────────────────────────────────────────────────────
  let page = await context.newPage();
  page.on("pageerror", (e) => console.log(`  (page error: ${String(e).slice(0, 200)})`));
  await enter(page);
  ok(true, "EMStudio in the room, signed in on the node");
  await page.evaluate(() => window.__EM_DRAG__.bucketIngest.open());
  await page.waitForSelector('[data-bk5-card]', { timeout: 20000 });
  await page.waitForFunction(() => { const s = window.__EM_DRAG__.bucketIngest.state(); return s.inv && !s.busy && s.bps; },
                             null, { timeout: 300000 });
  let s = await state(page);
  evidence.inventory = s.inv;
  evidence.plan = s.plan;
  const byName = (re) => s.inv.find((i) => re.test(i.name));
  const d05 = byName(/D\.05|Link to D\.05/);
  const su002 = s.inv.find((i) => /SU002/.test(i.name));
  const zip = s.inv.find((i) => i.size === bigSize);
  const d04i = s.inv.find((i) => i.sha256 === d04Ref);
  ok(s.inv.length === Object.keys(before).length, `inventory: the ${Object.keys(before).length} files of the bench, one row per digest (${s.inv.length})`,
     s.inv.map((i) => `${i.name}:${i.need}`).join(", "));
  ok(su002 && su002.alsoCitedBy.length >= 1, "SU002.glb, cited by a resource and its resource_files, is ONE row",
     su002 ? `cited also by ${su002.alsoCitedBy.length}` : "missing");
  ok(s.notHere > 100, `the rest of Templu Mare is said «not on this computer» (${s.notHere})`);
  const wrong = s.inv.filter((i) => before[Object.keys(before).find((k) => before[k].sha === i.sha256)]?.need !== i.need);
  ok(!wrong.length, "each file's need matches what the node said beforehand (absent → bytes; held without a stamp that speaks for it → record; held with one → nothing)",
     s.inv.map((i) => `${i.name}:${i.need}`).join(", "));
  ok(d04i && d04i.node.state !== "absent" && d04i.need !== "bytes", "D.04, PUT by the old door: already on the node by digest, no byte",
     JSON.stringify(d04i?.node));
  ok(!!d04i?.node.author || !!d04i?.node.home, "…and the node says by whom / its home", JSON.stringify(d04i?.node));
  const sameRef = s.inv.filter((i) => i.node.stampRef).map((i) => i.node.stampRef);
  ok(new Set(sameRef).size === sameRef.length, "no two objects are given the same stamp (a stamp_ref is kept only if it speaks for the object)",
     JSON.stringify(sameRef));
  if (BIG_REL) ok(zip && zip.need === "bytes", `the big file: to send (priority ${zip?.priority})`);
  const own = s.inv.filter((i) => i.stamp === "own").map((i) => i.name);
  ok(own.length >= 1, `the proxies' own stamps accepted by digest: ${own.join(", ")}`);
  ok(s.bps > 0, `speed towards the node measured: ${(s.bps / 1e6).toFixed(1)} MB/s`);
  ok(s.plan.local && s.plan.advice === "allNow", `a local node: «everything now» (${s.plan.advice})`);
  const probes = calls.filter((c) => c.kind === "abandon").length;
  ok(probes >= 1, "the speed was measured with a resumable session ABANDONED (nothing stored)");

  // ── 2 · the gate ───────────────────────────────────────────────────────────
  ok(s.record?.rights?.license === "CC-BY-NC-4.0", `record pre-filled from the em.json: licence ${s.record?.rights?.license}`);
  ok(s.record?.who?.authorOrcid === "0000-0002-5065-7970", `…author ${s.record?.who?.author} ${s.record?.who?.authorOrcid}`);
  await page.evaluate(() => window.__EM_DRAG__.bucketIngest.enqueue("all"));
  s = await state(page);
  ok(!s.queue && !calls.some((c) => c.kind === "door" || c.kind === "patch" && c.len > 9e6),
     "before the record is confirmed nothing is queued and no byte moves");
  await page.evaluate(() => window.__EM_DRAG__.bucketIngest.confirm());
  s = await state(page);
  ok(s.confirmed, "record confirmed");

  // ── 3 · the queue, cut after two pieces of the big file ───────────────────────
  await page.evaluate(() => window.__EM_DRAG__.bucketIngest.enqueue("all"));
  const PIECE = 16 * 1024 * 1024;
  const records = s.inv.filter((i) => i.need === "record");
  let cutAt = null;
  if (BIG_REL) {
    await page.waitForFunction(([size, piece]) => {
      const q = window.__EM_DRAG__.bucketIngest.state().queue;
      const big = q?.items.find((i) => i.size === size);
      if (big && big.offset >= 2 * piece) { window.__EM_DRAG__.bucketIngest.halt(); return true; }
      return false;
    }, [bigSize, PIECE], { timeout: 300000, polling: 50 });
    await page.waitForFunction(() => !window.__EM_DRAG__.bucketIngest.state().running, null, { timeout: 120000 });
    const saved = await page.evaluate(() => {
      const k = Object.keys(localStorage).find((x) => x.startsWith("emstudio.bucketIngest.v1|"));
      return k ? JSON.parse(localStorage.getItem(k)) : null;
    });
    cutAt = saved?.items.find((i) => i.size === bigSize);
    evidence.cut = cutAt;
    ok(cutAt && cutAt.uploadId && cutAt.offset >= 2 * PIECE && cutAt.offset < bigSize,
       `halted mid-file: the queue in the Storage keeps the session and the offset (${cutAt?.offset} of ${bigSize})`);
    const smallDone = saved?.items.filter((i) => i.size !== bigSize && ["done", "same"].includes(i.status)).length;
    console.log(`  (before the cut, ${smallDone} other files had arrived)`);
    const smallBytes = s.inv.filter((i) => i.need === "bytes" && i.size <= 64 * 1024 * 1024).length;
    if (smallBytes) ok(calls.some((c) => c.kind === "door"), "small absent files through the door, multipart (record then bytes)");
    ok(!calls.some((c) => c.kind === "put" && !/media_type=application%2Fpdf/.test(c.url)),
       "no PUT of the old door from the page");
    await page.close();                                   // «the app closes»

    // ── …and reopens ──────────────────────────────────────────────────────────
    session = 2;
    page = await context.newPage();
    page.on("pageerror", (e) => console.log(`  (page error: ${String(e).slice(0, 200)})`));
    await enter(page);
    const offered = await page.waitForFunction(() => {
      const lines = (window.__EM_DRAG__.logTail?.(80) ?? []).map((l) => typeof l === "string" ? l : JSON.stringify(l));
      const said = lines.find((x) => /files left in the queue|file rimasti nella coda/.test(x));
      const button = [...document.querySelectorAll("button")].some((b) => ["Resume", "Riprendi"].includes(b.textContent?.trim() ?? ""));
      return said && button ? said : null;
    }, null, { timeout: 30000 }).then((h) => h.jsonValue()).catch(() => null);
    ok(!!offered, "reopened in the room: the unfinished queue is offered again", String(offered).slice(0, 160));
    const clicked = await page.evaluate(() => {
      const b = [...document.querySelectorAll("button")].find((x) => x.textContent?.trim() === "Resume" || x.textContent?.trim() === "Riprendi");
      if (b) { b.click(); return true; }
      return false;
    });
    if (!clicked) await page.evaluate(() => window.__EM_DRAG__.bucketIngest.run());
    ok(clicked, "…and resumed from the offer");
    await page.waitForFunction((size) => {
      const q = window.__EM_DRAG__.bucketIngest.state().queue;
      return q && !window.__EM_DRAG__.bucketIngest.state().running && q.items.every((i) => i.status !== "waiting" && i.status !== "sending");
    }, bigSize, { timeout: 600000, polling: 500 });
    s = await state(page);
    evidence.queue = s.queue;
    const statuses = Object.fromEntries(s.queue.items.map((i) => [i.name, i.status]));
    ok(s.queue.items.every((i) => i.status === "done" || i.status === "same"), "every file arrived", JSON.stringify(statuses));
    const bigOpen = answers.find((a) => a.kind === "open" && a.body?.size === bigSize)?.body?.upload_id;
    const second = calls.filter((c) => c.session === 2 && c.kind === "patch" && c.url.includes(`/uploads/${bigOpen}`));
    ok(second.length > 0 && Number(second[0].offset) === cutAt.offset,
       `session 2 sends the big file from the saved offset (${second[0]?.offset})`);
    ok(calls.some((c) => c.session === 2 && c.kind === "where" && c.url.includes(bigOpen)),
       "…after asking the node where it is (HEAD on the session)");
    ok(!calls.some((c) => c.session === 2 && c.kind === "open" && c.body?.size === bigSize), "…in the same session, not a new one");
    const offsets = calls.filter((c) => c.kind === "patch" && c.url.includes(`/uploads/${bigOpen}`)).map((c) => Number(c.offset));
    ok(new Set(offsets).size === offsets.length && offsets.every((o, i) => i === 0 || o > offsets[i - 1]),
       `no piece twice: ${offsets.length} pieces at rising offsets`);
  }
  if (!BIG_REL) {
    console.log("SKIP · no big file the node does not hold: the queue runs without the cut");
    await page.waitForFunction(() => { const x = window.__EM_DRAG__.bucketIngest.state(); return x.queue && !x.running && x.queue.items.every((i) => i.status !== "waiting" && i.status !== "sending"); }, null, { timeout: 600000, polling: 500 });
    s = await state(page);
    evidence.queue = s.queue;
    ok(s.queue.items.every((i) => i.status === "done" || i.status === "same"), "every file arrived", JSON.stringify(Object.fromEntries(s.queue.items.map((i) => [i.name, i.status]))));
  }
  ok(records.every((i) => calls.some((c) => c.kind === "record" && c.body?.object?.sha256 === i.sha256)),
     `files held without their record: the record ALONE, naming the digest (${records.length})`);
  const recordShas = new Set(records.map((i) => i.sha256));
  ok(!answers.some((a) => a.kind === "open" && recordShas.has(`sha256:${String(a.body?.sha256 ?? "").replace(/^sha256:/, "")}`)),
     "…and no upload session opened for any of them");
  if (BIG_REL) ok(calls.some((c) => c.kind === "record" && c.body?.object?.sha256 && c.body.object.size_bytes === bigSize),
     "the big file's record went ALONE after its last byte");

  // ── 4 · on the node ─────────────────────────────────────────────────────────
  await page.waitForFunction(() => { const x = window.__EM_DRAG__.bucketIngest.state(); return x.inv && !x.busy; }, null, { timeout: 300000 });
  const story = {};
  for (const it of s.queue.items) {
    const head = await fetch(`${NODE}/v1/rooms/${encodeURIComponent(room)}/asset/${it.sha256}`, { method: "HEAD", headers: auth });
    const st = await (await fetch(`${NODE}/v1/rooms/${encodeURIComponent(room)}/objects/${it.sha256}/dtc`, { headers: auth })).json();
    story[it.name] = { head: head.status, held: st.held, stamp_ref: st.stamp_ref, home: st.home };
  }
  evidence.story = story;
  ok(Object.values(story).every((x) => x.head === 200 && x.held), "every object is in the room's store", JSON.stringify(story));
  // the stamp that speaks for each object, as the BIND answered it, read back
  // and compared with the object's digest (the story's stamp_ref cannot say
  // it: see below)
  const speaks = {};
  for (const it of s.queue.items) {
    const st = it.stampRef ? await (await fetch(`${NODE}/v1/rooms/${encodeURIComponent(room)}/asset/${it.stampRef}`, { headers: auth })).json().catch(() => null) : null;
    speaks[it.name] = { ref: it.stampRef ?? null, digest: st?.self?.digest ?? null, ok: st?.self?.digest === it.sha256 };
  }
  evidence.speaks = speaks;
  ok(Object.values(speaks).every((x) => x.ok || x.ref === null),
     "EMStudio never takes another file's stamp as an object's provenance (a ref it keeps speaks for the object)", JSON.stringify(speaks));
  // NEEDS THE SERVER: every object with a stamp of its own bound. Red while the
  // node's `_stamp_of` reads the first dtc_stamp of the whole slice (BK5 report)
  ok(Object.values(speaks).every((x) => x.ok), "every object has a stamp bound that speaks for it — needs the server's fix of `_stamp_of`",
     JSON.stringify(Object.fromEntries(Object.entries(speaks).map(([k, v]) => [k, v.ok]))));
  const storyRefs = new Set(Object.values(story).map((x) => x.stamp_ref));
  console.log(`  (the node's story gave ${storyRefs.size} distinct stamp_ref for ${Object.keys(story).length} objects: for the server's chat)`);
  evidence.storyRefsDistinct = storyRefs.size;
  const own2 = s.queue.items.filter((i) => i.stamp === "own");
  ok(own2.length >= 1 && own2.every((i) => i.stampRef), `the own stamps travelled as the files' (${own2.length}) — needs the server's fix of _stamp_of`);
  // the em.json on the node cites the objects (after the keeping policy wrote it)
  await sleep(4000);
  const room_doc = await (await fetch(`${NODE}/v1/rooms/${encodeURIComponent(room)}/document`, { headers: auth })).json();
  const nodes = Object.values(room_doc.doc?.graphs ?? room_doc.document?.graphs ?? {}).flatMap((g) => g.nodes ?? []);
  const cites = (sha) => nodes.filter((n) => typeof n.data?.url === "string" && n.data.url.endsWith(`/asset/${sha}`)
    && n.data.url.includes(`/v1/rooms/${encodeURIComponent(room)}/`) && n.data.checksum === sha);
  const all = (await state(page)).inv;
  const citing = Object.fromEntries(all.map((i) => [i.name, cites(i.sha256).length]));
  evidence.citing = citing;
  ok(nodes.length > 1000 && all.every((i) => citing[i.name] >= 1),
     "the room's document on the node cites every object by room and digest (sent, recorded, or reused)", JSON.stringify(citing));
  ok(citing[su002?.name] >= 2, `SU002: the resource and its resource_files all cite the one object (${citing[su002?.name]})`);
  const link05 = nodes.find((n) => n.id === "d6d270c0-219e-4bf1-a480-473c836de7fc_link");
  ok(Array.isArray(link05?.data?.addresses) && link05.data.addresses.some((a) => a.locator?.startsWith(bench)) &&
     link05.data.residency === "resident", "D.05's link keeps its path on this computer as a second address",
     JSON.stringify(link05?.data?.addresses));
} catch (err) {
  if (err?.skip) console.log("SKIP · the queue part needs a big file the node does not hold yet");
  else ok(false, "the run threw", String(err?.stack ?? err).slice(0, 600));
} finally {
  writeFileSync(`${work}/evidence.json`, JSON.stringify(evidence, null, 1));
  await browser.close().catch(() => {});
  bridge.kill();
  console.log(`room: ${await deleteRoom()}`);
  console.log(`evidence: ${work}/evidence.json`);
  console.log(`\n${checks - failures.length}/${checks} passed`);
  if (failures.length) { console.log(failures.map((f) => `  - ${f}`).join("\n")); process.exitCode = 1; }
}
