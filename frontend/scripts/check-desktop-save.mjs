// MICRO-PT128 p.6 · THE SAVE ON THE REAL DESKTOP (PT127, question 3: tried only
// with a disk made of a Map). This drives the REAL webview of a TEST build of
// the desktop, through the real Tauri fs plugin and its capabilities:
//
//  · the build: apps/desktop/src-tauri with its own identifier
//    (`org.extendedmatrix.emstudio.test`: its own <app data>, its own
//    single-instance lock — never E.D.'s EMStudio.app, never installed):
//      CARGO_TARGET_DIR=/tmp/pt128-desk/target cargo tauri build --debug \
//        --no-bundle --config <tauri.test.conf.json without its "//" key>
//  · the page is driven by the script a debug build runs after the load
//    (`EMSTUDIO_SELFTEST_JS`, as check-desktop-detach.mjs): it asks this
//    process for commands over HTTP;
//  · every file is a temporary one (WORK); <app data> is the test app's.
//
// The steps, each on the disk:
//  1 · a save writes the file, and what was there goes to <app data>/save-keep
//      (one copy per file, index.json beside it);
//  2 · the next save replaces the copy with the version just before;
//  3 · a file damaged on the disk never replaces the good copy;
//  4 · «Delete» in the Settings takes the copy away (fs:allow-remove, scoped
//      to $APPDATA/save-keep/**);
//  5 · a disk that refuses the copy (save-keep read-only): the question; «Do
//      not save» leaves the file as it was and the work in the window; «Save
//      without the copy» writes it;
//  6 · a disk that refuses the file itself (read-only): nothing lost — the
//      file as it was, the work in the window, the copy of before in save-keep;
//      writable again, the save goes.
//
//   DESKTOP_BIN=/tmp/pt128-desk/target/debug/emstudio-desktop node scripts/check-desktop-save.mjs
//
// macOS (the app data path below is macOS's).
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { skip } from "./esito.mjs";

// the real path: a sidecar is not found through a symlink (/tmp → /private/tmp)
const BIN = process.env.DESKTOP_BIN && fs.existsSync(process.env.DESKTOP_BIN) ? fs.realpathSync(process.env.DESKTOP_BIN) : null;
if (!BIN) skip("option", "the installed app: DESKTOP_BIN, a debug test build");
const ID = "org.extendedmatrix.emstudio.test";
const APP = path.join(os.homedir(), "Library/Application Support", ID);
const KEEP = path.join(APP, "save-keep");
const appExisted = fs.existsSync(APP);
const WORK = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "pt128-save-")));
const FILE = path.join(WORK, "Prova salvataggio.em.json");
const AGENT_PORT = Number(process.env.AGENT_PORT ?? 8798);
const BRIDGE_PORT = String(process.env.BRIDGE_PORT ?? 8782);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let checks = 0;
const fails = [];
const ok = (c, what, got) => { checks++; console.log(`  ${c ? "✓" : "✗"} ${what}${!c && got !== undefined ? `\n      got ${JSON.stringify(got)?.slice(0, 400)}` : ""}`); if (!c) fails.push(what); };

const doc = (name) => ({ header: { format: "em.json", version: "1.1" }, graphs: { gp: { graph_id: "gp", name: "Prova", nodes: [
  { id: "US1", node_type: "US", name },
  { id: "US2", node_type: "US", name: "US2" }], edges: [{ id: "e1", source: "US1", target: "US2", edge_type: "is_after" }] } } });
fs.writeFileSync(FILE, JSON.stringify(doc("versione-1"), null, 1));

// ── the page's side: commands over HTTP (as check-desktop-detach) ───────────
const queue = [];
const waiting = new Map();
let seq = 0;
const server = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.url === "/cmd") { res.end(JSON.stringify(queue.shift() ?? {})); return; }
  if (req.url === "/res") {
    let b = "";
    req.on("data", (d) => (b += d));
    req.on("end", () => { const r = JSON.parse(b); waiting.get(r.id)?.(r); waiting.delete(r.id); res.end("{}"); });
    return;
  }
  if (req.url === "/doc") { res.end(fs.readFileSync(FILE)); return; }
  res.end("{}");
});
await new Promise((r) => server.listen(AGENT_PORT, "127.0.0.1", r));
function page(js, timeout = 20000) {
  const id = ++seq;
  queue.push({ id, js });
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => { waiting.delete(id); reject(new Error(`page: no answer (${js.slice(0, 60)})`)); }, timeout);
    waiting.set(id, (r) => { clearTimeout(t); r.ok ? resolve(r.value) : reject(new Error(r.value)); });
  });
}
const AGENT = `(() => {
  if (window.__EMSELF__) return; window.__EMSELF__ = 1;
  const base = "http://127.0.0.1:${AGENT_PORT}";
  const loop = async () => {
    for (;;) {
      try {
        const c = await (await fetch(base + "/cmd", { cache: "no-store" })).json();
        if (c && c.id) {
          let out;
          try { out = { id: c.id, ok: true, value: await (0, eval)("(async () => {" + c.js + "\\n})()") }; }
          catch (e) { out = { id: c.id, ok: false, value: String((e && e.stack) || e) }; }
          await fetch(base + "/res", { method: "POST", body: JSON.stringify(out) });
          continue;
        }
      } catch { /* not yet */ }
      await new Promise((r) => setTimeout(r, 120));
    }
  };
  loop();
})();`;
fs.writeFileSync(path.join(WORK, "selftest.js"), AGENT);
const waitFor = async (js, ms = 15000) => {
  const t0 = Date.now();
  for (;;) {
    const v = await page(js).catch(() => null);
    if (v) return v;
    if (Date.now() - t0 > ms) return v;
    await sleep(250);
  }
};
const waitDisk = async (fn, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (fn()) return true; } catch { /* not yet */ } await sleep(200); } return false; };
const onDisk = () => fs.readFileSync(FILE, "utf8");
const keptFiles = () => (fs.existsSync(KEEP) ? fs.readdirSync(KEEP).filter((f) => f.endsWith(".em.json")) : []);
const keptText = () => keptFiles().map((f) => fs.readFileSync(path.join(KEEP, f), "utf8")).join("\n");
const indexOf = () => { try { return JSON.parse(fs.readFileSync(path.join(KEEP, "index.json"), "utf8")); } catch { return null; } };
const rename = (n) => page(`window.__EM_DRAG__.renameNode("US1", ${JSON.stringify(n)}); return true;`);
const US1_IN_PAGE = `(() => { const d = JSON.parse(window.__EM_DRAG__.docJson()); const g = d.graph ?? Object.values(d.graphs ?? {})[0]; return g?.nodes?.find((n) => n.id === "US1")?.name ?? null; })()`;
const inWindow = () => page(`return ${US1_IN_PAGE};`);
const clickSave = () => page(`document.getElementById("btn-save").click(); return true;`);
const dialogOpen = (kind) => waitFor(`return !!document.querySelector("[data-app-dialog=${kind}]");`, 10000);
const answer = (kind, which) => page(`document.querySelector("[data-app-dialog=${kind}] [data-dialog-${which}]").click(); return true;`);

// ── the app ─────────────────────────────────────────────────────────────────
const app = spawn(BIN, [], {
  env: { ...process.env, EMSTUDIO_SELFTEST_JS: path.join(WORK, "selftest.js"), EMSTUDIO_BRIDGE_PORT: BRIDGE_PORT, EMSTUDIO_NO_KEYCHAIN: "1" },
  stdio: ["ignore", "pipe", "pipe"],
});
let log = "";
app.stdout.on("data", (d) => (log += d));
app.stderr.on("data", (d) => (log += d));
const cleanup = () => {
  try { fs.chmodSync(KEEP, 0o755); for (const f of fs.readdirSync(KEEP)) fs.chmodSync(path.join(KEEP, f), 0o644); } catch { /* gone */ }
  try { fs.chmodSync(FILE, 0o644); } catch { /* gone */ }
  try { app.kill("SIGTERM"); } catch { /* gone */ }
};
process.on("exit", cleanup);

try {
  ok(await waitFor("return !!window.__EM_DRAG__ && !!window.__TAURI_INTERNALS__", 90000), "the test app's page answers, inside Tauri");
  await page(`localStorage.clear(); localStorage.setItem("emstudio.locale", "en"); setTimeout(() => location.reload(), 50); return true`);
  await sleep(3000);
  ok(await waitFor("return !!window.__EM_DRAG__", 60000), "…started again from nothing (English)");
  await page(`const d = await (await fetch("http://127.0.0.1:${AGENT_PORT}/doc")).json(); window.__EM_DRAG__.openAt(d, ${JSON.stringify(FILE)}); return true;`);
  ok(await waitFor(`return ${US1_IN_PAGE} === "versione-1"`, 20000), "the temporary file opened at its path");

  // 1 · the save, and the copy of before
  await rename("versione-2");
  await clickSave();
  ok(await waitDisk(() => onDisk().includes("versione-2")), "1 · Save wrote the file on the disk (versione-2)");
  ok(await waitDisk(() => keptText().includes("versione-1")), `1 · …and what was there (versione-1) is in ${KEEP.replace(os.homedir(), "~")}`);
  const ix = indexOf();
  ok(keptFiles().length === 1 && !!ix && JSON.stringify(ix).includes("Prova salvataggio.em.json"), "1 · one copy, and index.json names the file", { files: keptFiles(), ix });
  ok(!fs.readdirSync(WORK).some((f) => /keep|~|\.bak/i.test(f)), "1 · nothing written beside the file");

  // 2 · the next save: the copy is the version just before
  await rename("versione-3");
  await clickSave();
  ok(await waitDisk(() => onDisk().includes("versione-3")), "2 · the next save wrote versione-3");
  ok(await waitDisk(() => keptText().includes("versione-2") && !keptText().includes("versione-1")) && keptFiles().length === 1, "2 · …the copy is now versione-2, still one per file");

  // 3 · a file damaged on the disk never replaces the good copy
  fs.writeFileSync(FILE, "{\"header\": {\"format\": \"em.json\", \"vers");
  await rename("versione-4");
  await clickSave();
  ok(await waitDisk(() => onDisk().includes("versione-4")), "3 · the save over a damaged file wrote versione-4");
  await sleep(500);
  ok(keptText().includes("versione-2") && keptFiles().length === 1, "3 · …and the good copy (versione-2) was not replaced by the damaged bytes");

  // 4 · «Delete» in the Settings
  await page(`document.getElementById("btn-settings").click(); return true;`);
  ok(await waitFor(`return document.querySelectorAll("#set-keep-list [data-keep-key]").length === 1`, 15000), "4 · the Settings list the copy");
  const listed = await page(`return document.getElementById("set-keep-list").innerText`);
  ok(/Prova salvataggio\.em\.json/.test(listed), "4 · …by its file", listed);
  await page(`document.querySelector("#set-keep-list [data-keep-key] [data-a=keep-delete]").click(); return true;`);
  ok(await waitDisk(() => keptFiles().length === 0), "4 · «Delete»: the copy is gone from the disk (fs:allow-remove on $APPDATA/save-keep/**)");
  ok(await waitFor(`return document.querySelectorAll("#set-keep-list [data-keep-key]").length === 0`, 10000), "4 · …and from the list");
  ok(!/forbidden|not allowed|denied/i.test(await page(`return JSON.stringify(window.__EM_DRAG__.log().slice(-6).map((e) => e.message))`)), "4 · no permission refused in the Log");
  await page(`document.getElementById("settings-cancel")?.click(); return true;`);

  // 5 · a disk that refuses the copy
  await rename("versione-5");
  await clickSave();                      // a copy made again (of versione-4)
  ok(await waitDisk(() => onDisk().includes("versione-5") && keptText().includes("versione-4")), "5 · (a save that keeps versione-4)");
  // the disk refuses: the folder and what is in it read-only (a folder alone
  // still lets a file in it be overwritten)
  for (const f of fs.readdirSync(KEEP)) fs.chmodSync(path.join(KEEP, f), 0o444);
  fs.chmodSync(KEEP, 0o555);
  await rename("versione-6");
  await clickSave();
  ok(await dialogOpen("keep-failed"), "5 · save-keep read-only: the question «The copy before saving»");
  const ask = await page(`return document.querySelector("[data-app-dialog=keep-failed]").innerText`);
  ok(/Save without the copy/.test(ask) && /Do not save/.test(ask), "5 · …with «Save without the copy» and «Do not save»", ask);
  await answer("keep-failed", "cancel");
  await sleep(800);
  ok(onDisk().includes("versione-5") && !onDisk().includes("versione-6"), "5 · «Do not save»: the file on the disk as it was (versione-5)");
  ok((await inWindow()) === "versione-6", "5 · …and the work is still in the window (versione-6): nothing lost");
  await clickSave();
  ok(await dialogOpen("keep-failed"), "5 · Save again: asked again");
  await answer("keep-failed", "ok");
  ok(await waitDisk(() => onDisk().includes("versione-6")), "5 · «Save without the copy»: written (versione-6)");
  ok(keptText().includes("versione-4"), "5 · …the copy of before stays as it was (versione-4)");
  fs.chmodSync(KEEP, 0o755);
  for (const f of fs.readdirSync(KEEP)) fs.chmodSync(path.join(KEEP, f), 0o644);

  // 6 · a disk that refuses the file itself
  fs.chmodSync(FILE, 0o444);
  await rename("versione-7");
  await clickSave();
  await sleep(2500);
  ok(onDisk().includes("versione-6") && !onDisk().includes("versione-7"), "6 · the file read-only: the file on the disk as it was (versione-6)");
  ok((await inWindow()) === "versione-7", "6 · …the work in the window (versione-7)");
  ok(keptText().includes("versione-6"), "6 · …and the version of before in save-keep (versione-6): nothing lost anywhere");
  const said6 = await page(`return [document.getElementById("toast")?.textContent ?? "", ...window.__EM_DRAG__.log().slice(-4).map((e) => e.message)].join(" | ")`);
  ok(/fail|not|could|denied|permission/i.test(said6), "6 · the failure is said", said6);
  fs.chmodSync(FILE, 0o644);
  await clickSave();
  ok(await waitDisk(() => onDisk().includes("versione-7")), "6 · writable again: the save goes (versione-7)");
} catch (e) {
  ok(false, `the run stopped: ${String(e.message ?? e).slice(0, 300)}`);
} finally {
  cleanup();
  await sleep(1500);
  server.close();
  // the test app's <app data> did not exist before this run: it goes with it
  if (!appExisted) fs.rmSync(APP, { recursive: true, force: true });
  if (fails.length) console.log(`--- app log (tail) ---\n${log.slice(-2500)}`);
}
console.log(`check-desktop-save: ${checks - fails.length}/${checks} checks${fails.length ? ` — ${fails.length} red` : " ✓"}`);
process.exit(fails.length ? 1 : 0);
