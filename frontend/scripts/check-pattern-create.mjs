// MICRO-PT5 (E.D., 7 Dec 2026: «Come posso creare nuovi pattern o scale più
// alte? Ad esempio "Tempio", Città, Provincia Romana») · CREATING A PATTERN,
// OF A WIDER SCALE TOO — under embargo (features.ts: functional-matrix), the
// lab build only.
//
//   node scripts/check-pattern-create.mjs
//   (own Vite + own bridge, or PORT=<a lab Vite>; PLAYWRIGHT_CORE / CHR as
//    check-pattern; the page skipped, and said, without them)
//
//   1 · the RULES: the module reached only behind FM_ON, its texts (`pt5.*`)
//       only in the LAB_TEXTS blocks (EN + IT);
//   2 · the PURE parts (in the page, the module as Vite serves it): the scale
//       proposed (the step above the widest of the members), the patterns a
//       pattern may enter (no cycle, not twice), the echo rule of the scale
//       from the distance (a wider step measuring only what the step under it
//       measures holds to half the threshold);
//   3 · the PAGE (villa → castle + stable, testdata): ⇧-click two circles of
//       the tab Pattern, «Group into a pattern…», the dialog (scale proposed,
//       role exemplar), ONE step (undo, redo), the head's step list follows;
//       «New pattern…» in the Add menu and on the tab, empty (the circle «?»);
//       a circle dropped on another one (nesting); the Inspector's «Part of…»
//       (search, in, ✕ out, undo); a cycle refused; the file saved and opened
//       again with everything; embargo off: none of it.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
// MICRO-PT37 · the Palimpsest is read from its scene (lab hooks), no longer from an SVG
import { count, find, geoms, waitHits } from "./scene-probe.mjs";
import { gatedLines } from "./gate-blocks.mjs";
import { part } from "./esito.mjs";

const FE = new URL("..", import.meta.url).pathname;
const ROOT = path.resolve(FE, "..");
let checks = 0;
const trace = process.env.CHECK_TRACE ? (w) => console.error(`· ${w}`) : () => {};
const ok = (c, what) => { assert.ok(c, what); checks++; trace(what); };
const eq = (a, b, what) => { assert.deepEqual(a, b, `${what} — got ${JSON.stringify(a)}`); checks++; trace(what); };
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

// ── 1 · the rules ────────────────────────────────────────────────────────────
const main = read("frontend/src/main.ts");
const mod = read("frontend/src/pattern-create.ts");
ok(/EMBARGO \(MICRO-SEG30\): part of the function `functional-matrix`/.test(mod), "pattern-create.ts says it is under the embargo of functional-matrix");
{
  const imp = /import \{([^}]+)\} from "\.\/pattern-create";/.exec(main);
  ok(!!imp, "main.ts imports pattern-create once");
  const names = imp[1].split(",").map((s) => s.trim().split(/\s+as\s+/).pop()).filter(Boolean);
  const lines = main.replace(imp[0], "").split("\n");
  const bad = [];
  // MICRO-PT49 · also inside a gated spread `...(FM_ON ? { … } : {})` however
  // long it has grown (the test hooks: pt5New sits 49 lines below its FM_ON)
  const inside = gatedLines(lines, "FM_ON");
  for (const n of [...names, "ptCreate", "ptNest", "ptUnnest", "renderPatternParents"])
    lines.forEach((l, i) => {
      if (!new RegExp(`\\b${n}\\b`).test(l)) return;
      if (!inside.has(i) && !/FM_ON/.test(lines.slice(Math.max(0, i - 40), i + 1).join("\n"))) bad.push(`${n} @${i + 1}`);
    });
  eq(bad, [], "every use of PT5 in main.ts sits behind FM_ON");
}
const i18n = read("frontend/src/i18n.ts");
const labBlocks = [...i18n.matchAll(/^  \.\.\.\(LAB_TEXTS \? \{([\s\S]*?)\n  \} : \{\}\),/gm)].map((m) => m[1]);
const openI18n = i18n.replace(/^  \.\.\.\(LAB_TEXTS \? \{[\s\S]*?\n  \} : \{\}\),/gm, "");
const keys = [...new Set([...`${main}\n${mod}\n${read("frontend/src/functional-matrix.ts")}`.matchAll(/["`](pt5\.[A-Za-z.]+)["`]/g)].map((m) => m[1]))];
ok(keys.length >= 25, `the PT5 texts used (${keys.length})`);
eq(keys.filter((k) => !(labBlocks.length === 2 && labBlocks.every((b) => b.includes(`"${k}":`)))), [], "PT5's texts in both LAB_TEXTS blocks (EN + IT)");
eq(keys.filter((k) => openI18n.includes(`"${k}"`)), [], "…and none in the open dictionaries");

// ── 2 · 3 · the page ─────────────────────────────────────────────────────────
const S3D = process.env.S3D ?? path.resolve(ROOT, "../s3Dgraphy");
const py = path.join(S3D, ".venv/bin/python");
let pw = null;
for (const t of [process.env.PLAYWRIGHT_CORE, "playwright-core",
  path.join(ROOT, ".claude/wip/reports/2026-10-08-audit-interazioni/node_modules/playwright-core/index.js")]) {
  if (!t) continue;
  try { const m = await import(t); pw = m.chromium ? m : m.default; break; } catch { /* next */ }
}
if (!fs.existsSync(py) || !pw) {
  part([!pw && "playwright", !fs.existsSync(py) && "venv"], "the page");
  console.log(`check-pattern-create: ${checks} checks passed`);
  process.exit(0);
}
const CHR = process.env.CHR ?? `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "pattern-create-")));
const DOC = path.join(dir, "villa-castello.em.json");
fs.copyFileSync(path.join(FE, "testdata/functional-matrix.em.json"), DOC);
const SAVED = path.join(dir, "villa-castello-pt5.em.json");
const SHOTS = process.env.SHOTS ?? null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const machine = { S3DGRAPHY_CONSOLE_DIR: path.join(dir, "m/console"), S3DGRAPHY_PROFILES_DIR: path.join(dir, "m/profiles"),
  S3DGRAPHY_EXTENSIONS_DIR: path.join(dir, "m/extensions"), S3DGRAPHY_PLUGINS_DIR: path.join(dir, "m/plugins"),
  EM_VOCABULARIES_DIR: path.join(dir, "m/vocab"), EM_BRIDGE_STATE_DIR: path.join(dir, "m/state") };
const bport = await freePort();
const bridge = spawn(py, [path.join(ROOT, "tools/em_bridge.py"), "--port", String(bport), "--fs-root", dir, "--s3dgraphy", path.join(S3D, "src")],
  { env: { ...process.env, ...machine }, stdio: ["ignore", "ignore", "pipe"] });
const B = `http://127.0.0.1:${bport}`;
let vite = null;
let PORT = process.env.PORT;
if (!PORT) {
  PORT = String(await freePort());
  vite = spawn(process.execPath, [path.join(FE, "node_modules/vite/bin/vite.js"), "--port", PORT, "--strictPort"],
    { cwd: FE, stdio: "ignore", env: { ...process.env, EM_PROFILE: "lab" } });
}
const stop = () => { try { bridge.kill(); } catch { /* gone */ } try { vite?.kill(); } catch { /* gone */ } };
process.on("exit", stop);
for (let i = 0; i < 240; i++) {
  let up = 0;
  try { if ((await fetch(`${B}/health`)).ok) up++; } catch { /* not yet */ }
  try { if ((await fetch(`http://localhost:${PORT}/em/studio/`)).ok) up++; } catch { /* not yet */ }
  if (up === 2) break;
  await new Promise((r) => setTimeout(r, 500));
}
const browser = await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
async function open(file, { embargo = true, lang = "it" } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
  await page.addInitScript(([on, l]) => {
    if (on) window.__EM_EMBARGO__ = true;
    if (!sessionStorage.getItem("pt5-probe")) { localStorage.clear(); localStorage.setItem("emstudio.locale", l); sessionStorage.setItem("pt5-probe", "1"); }
  }, [embargo, lang]);
  await page.goto(`http://localhost:${PORT}/em/studio/?bridge=${encodeURIComponent(B)}`);
  await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 120000 });
  const doc = JSON.parse(fs.readFileSync(file, "utf8"));
  await page.evaluate(([d, p]) => window.__EM_DRAG__.openAt(d, p), [doc, file]);
  await page.waitForFunction(() => (window.__EM_SCENE__?.()?.nodes?.length ?? 0) > 5, null, { timeout: 120000 });
  return { ctx, page, errors };
}
const H = (page, fn, arg) => page.evaluate(fn, arg);
const W = (page, ms) => page.waitForTimeout(ms);
const shot = async (page, name, sel = ".pt-layer") => {
  if (!SHOTS) return;
  const box = await page.evaluate((q) => { const r = document.querySelector(q)?.getBoundingClientRect();
    return r && r.width && r.height ? { x: Math.max(0, r.x), y: Math.max(0, r.y), width: r.width, height: r.height } : null; }, sel);
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), ...(box ? { clip: box } : {}) });
};
const units = (page) => H(page, () => window.__EM_DRAG__.functionalMatrix()?.answer?.units?.length ?? -1);
const waitUnits = (page, n) => page.waitForFunction((k) => (window.__EM_DRAG__.functionalMatrix()?.answer?.units?.length ?? -1) === k, n, { timeout: 30000 });
const idOf = (page, name) => H(page, (x) => window.__EM_DRAG__.functionalMatrix().answer.units.find((u) => u.name === x)?.id ?? null, name);
const unitOf = (page, name) => H(page, (x) => window.__EM_DRAG__.functionalMatrix().answer.units.find((u) => u.name === x) ?? null, name);
const stepList = (page) => H(page, () => [...(document.querySelector(".pt-on [data-fm-scale-pick]")?.options ?? [])].map((o) => o.value));
const goStep = async (page, sc) => {
  await H(page, (v) => { const s = document.querySelector(".pt-on [data-fm-scale-pick]"); if (s && s.value !== v) { s.value = v; s.dispatchEvent(new Event("change", { bubbles: true })); } }, sc);
  await page.waitForSelector(`.pt-layer .fm-scroll[data-fm-scale-step="${sc}"]`, { timeout: 15000 });
  await W(page, 300);
};
const DLG = '[data-app-dialog="pt5-create"]';
const dialogSeen = (page) => H(page, (q) => { const f = document.querySelector(q);
  return f ? { form: f.querySelector("[data-pt5-form]")?.dataset.pt5Form, scale: f.querySelector("[data-pt5-scale]")?.value,
    role: f.querySelector("[data-pt5-role]")?.value, who: f.querySelector("[data-pt5-who]")?.dataset.pt5Who,
    parents: [...f.querySelectorAll("[data-pt5-parent] option")].map((o) => o.value).filter(Boolean) } : null; }, DLG);

try {
  {
    const { ctx, page, errors } = await open(DOC);
    const win = await H(page, () => window.__EM_DRAG__.activeWinId());
    // MICRO-PT143 · Pattern is the Work facet's second view: the facet in the bar, the view in the second row
    await page.locator(`[data-win="${win}"] > .tile-bar .facet-chip[data-facet="work"]`).first().click();
    await page.locator(`[data-win="${win}"] > .facet-row-host [data-facet-view-to="pattern"]`).first().click();
    await waitHits(page, { scope: ".pt-layer", kind: "bubble" }, { timeout: 60000 });
    await W(page, 800);
    // ── 2 · the pure parts ──
    const pure = await H(page, async () => {
      const m = await import("/em/studio/src/pattern-create.ts");
      const doc = { nodes: [
        { id: "R1", node_type: "FunctionalUnitNodeGroup", name: "r1", data: { scale: "room" } },
        { id: "R2", node_type: "FunctionalUnitNodeGroup", name: "r2", data: { scale: "room" } },
        { id: "B", node_type: "FunctionalUnitNodeGroup", name: "b", data: { scale: "building" } },
        { id: "T", node_type: "FunctionalUnitNodeGroup", name: "t", data: { scale: "territory" } },
        { id: "U", node_type: "US", name: "US1" } ],
        edges: [{ edge_type: "is_in_functional_unit", source: "R1", target: "B" }, { edge_type: "is_in_functional_unit", source: "B", target: "T" }] };
      return {
        scale: [m.proposedScale(doc, ["R1", "R2"]), m.proposedScale(doc, ["R1", "B"]), m.proposedScale(doc, ["T"]),
                m.proposedScale(doc, ["U"]), m.proposedScale(doc, [], "complex")],
        choicesR1: m.parentChoices(doc, "R1").map((c) => c.id),
        choicesT: m.parentChoices(doc, "T").map((c) => c.id),
        parentsR1: m.parentsOf(doc, "R1"),
        free: m.freeName(doc, "Pattern"),
        search: m.searchChoices(m.parentChoices(doc, null), "terr", (s) => ({ territory: "territorio" }[s] ?? s)).map((c) => c.id),
      };
    });
    eq(pure.scale, ["building", "complex", "region", "room", "complex"],
       "2 · the scale proposed: the step above the widest member (rooms → building, a building → complex), a territory → region (PT6), units → room, none → the fallback");
    // MICRO-PT10 (deliberate, E.D.): by default only WIDER scales are offered — R2 (a room
    // like R1) is no longer a choice for R1, nor for T (a territory) anything narrower
    eq([pure.choicesR1, pure.choicesT, pure.parentsR1], [["T"], [], ["B"]],
       "2 · «Part of…»: never itself, never what it holds (a cycle), never twice, only a wider scale (PT10); the widest first");
    eq([pure.free, pure.search], ["Pattern 1", ["T"]], "2 · a free name; the search by name or by the scale's word");
    const echo = await H(page, async () => {
      const m = await import("/em/studio/src/functional-matrix.ts");
      const st = ["territory", "building", "room"];
      const same = (v) => ({ territory: [v], building: [v], room: [v] });
      return [m.fmStepFromShares(st, same(0.3), "room"), m.fmStepFromShares(st, same(0.17), "room"),
              m.fmStepFromShares(st, same(0.09), "building"), m.fmStepFromShares(st, same(0.14), "territory"),
              m.fmStepFromShares(st, same(0.17), "territory"), m.fmStepFromShares(st, same(0.35), "territory"),
              // not an echo: a wider step with a footprint of its own climbs as before
              m.fmStepFromShares(st, { territory: [0.9], building: [0.12], room: [0.05] }, "room")];
    });
    eq(echo, ["room", "building", "territory", "territory", "building", "room", "territory"],
       "2 · the echo: a wider step measuring only what the step under it measures holds to half the threshold (room → building → territory), back with a margin");
    // ── 3 · group two circles into a pattern ──
    eq(await stepList(page), ["building", "room"], "3 · the steps before: building · room (PT11: «Matrix» is no option of the scales, ← still lands there)");
    const villa = await idOf(page, "villa"), stalla = await idOf(page, "stalla");
    // the circle's name row, a point of the scene (fmFind), clicked by the pointer
    const nameAt = async (id) => (await find(page, { scope: ".pt-layer", kind: "bubble", id }))[0]?.name;
    { const p = await nameAt(villa); await page.mouse.click(p.x, p.y); }
    await W(page, 300);
    ok(await H(page, () => document.querySelector(".pt-layer [data-pt5-group]")?.disabled === false), "3 · «Group into a pattern…» on the tab, enabled with a selection");
    { const p = await nameAt(stalla); await page.keyboard.down("Shift"); await page.mouse.click(p.x, p.y); await page.keyboard.up("Shift"); }
    await W(page, 500);
    eq((await find(page, { scope: ".pt-layer", kind: "bubble", facts: { selected: true } })).map((h) => h.id).sort(),
       [stalla, villa].sort(), "3 · ⇧-click: both circles marked (the multiple selection)");
    eq(await count(page, { scope: ".pt-layer", kind: "bubble", facts: { selected: true, dim: true } }), 0, "3 · …neither of them dimmed");
    await shot(page, "pt5-1-two-selected");
    await page.click(".pt-layer [data-pt5-group]");
    await page.waitForSelector(`${DLG} [data-pt5-form]`, { timeout: 10000 });
    const d1 = await dialogSeen(page);
    eq([d1.form, d1.who, d1.scale, d1.role], ["group", "2", "complex", "exemplar"], "3 · the dialog: two members, the scale proposed one step above (complex), role exemplar");
    ok(!d1.parents.includes(villa) && !d1.parents.includes(stalla), "3 · …«Part of» never offers a member (a cycle)");
    await shot(page, "pt5-2-dialog", `${DLG} .modal-card`);
    await page.fill(`${DLG} [data-pt5-name]`, "complesso");
    await page.click(`${DLG} [data-dialog-ok]`);
    await waitUnits(page, 7);
    const cx = await unitOf(page, "complesso");
    eq([cx.scale, cx.role, [...cx.children].sort()], ["complex", "exemplar", [stalla, villa].sort()],
       "3 · the new pattern: complex, exemplar, the two as members (is_in_functional_unit)");
    await page.waitForFunction(() => [...(document.querySelector(".pt-on [data-fm-scale-pick]")?.options ?? [])].some((o) => o.value === "complex"), null, { timeout: 15000 });
    eq(await stepList(page), ["complex", "building", "room"], "3 · the head's steps see the new scale at once");
    await H(page, () => window.__EM_DRAG__.undo());
    await waitUnits(page, 6);
    ok(true, "3 · ONE step: undo takes the pattern and its memberships away");
    await H(page, () => window.__EM_DRAG__.redo());
    await waitUnits(page, 7);
    ok(true, "3 · …redo gives it back");
    // ── «New pattern…»: the Add menu and the tab, empty ──
    await H(page, () => window.__EM_DRAG__.select(null));
    const addBtn = page.locator(`[data-win="${win}"] [data-act="add-menu"]`).first();
    if (await addBtn.isVisible().catch(() => false)) await addBtn.click();
    else { await page.mouse.move(700, 500); await page.keyboard.press("Shift+A"); }
    await page.waitForSelector(".addm", { timeout: 10000 });
    ok(await H(page, () => !!document.querySelector('.addm [data-key="pt5-new-pattern"]')), "3 · «New pattern…» in the window's Add menu");
    await page.click('.addm [data-key="pt5-new-pattern"]');
    await page.waitForSelector(`${DLG} [data-pt5-form="new"]`, { timeout: 10000 });
    const d2 = await dialogSeen(page);
    // MICRO-PT10 (deliberate): the step above «complex» is now «settlement»
    eq([d2.who, d2.scale], ["0", "settlement"], "3 · an empty pattern: no member, the step above the widest of the graph proposed (settlement since PT10)");
    // MICRO-PT10 (deliberate): «settlement» is proposed now; the flow keeps «città» a territory
    await page.selectOption(`${DLG} [data-pt5-scale]`, "territory");
    await page.fill(`${DLG} [data-pt5-name]`, "città");
    await page.click(`${DLG} [data-dialog-ok]`);
    await waitUnits(page, 8);
    await goStep(page, "territory");
    const empty = (await find(page, { scope: ".pt-layer", kind: "bubble", facts: { empty: true } })).map((h) => h.facts.count);
    eq(empty, ["?"], "3 · «città»: the empty circle with «?» (the content not known) at its step");
    await page.click(".pt-layer [data-pt5-new]");
    await page.waitForSelector(`${DLG} [data-pt5-form="new"]`, { timeout: 10000 });
    // MICRO-PT6: above a territory the vocabulary has «region», and the dialog proposes it
    eq((await dialogSeen(page)).scale, "region", "3 · a second empty pattern above «città» (territory): «region» proposed (PT6)");
    // …chosen «territory» here, so the two sit on the same step for the drop that follows
    await page.selectOption(`${DLG} [data-pt5-scale]`, "territory");
    await page.fill(`${DLG} [data-pt5-name]`, "provincia");
    await page.click(`${DLG} [data-dialog-ok]`);
    await waitUnits(page, 9);
    await goStep(page, "territory");
    // ── a circle dropped on a circle ──
    const citta = await idOf(page, "città"), prov = await idOf(page, "provincia");
    const at = async (id) => { const h = (await find(page, { scope: ".pt-layer", kind: "bubble", id }))[0]; return { x: h.sx, y: h.sy }; };
    const a = await at(citta), z = await at(prov);
    // MICRO-PT10 (deliberate): a plain drag MOVES a circle (and pins it); ⌥ + drag puts it inside
    await page.mouse.move(a.x, a.y); await page.keyboard.down("Alt"); await page.mouse.down();
    for (let k = 1; k <= 10; k++) { await page.mouse.move(a.x + (z.x - a.x) * k / 10, a.y + (z.y - a.y) * k / 10); await W(page, 25); }
    eq((await geoms(page, ".pt-layer")).map((g) => g.live.drop).find(Boolean)?.unit === prov && (await geoms(page, ".pt-layer")).some((g) => g.live.drop?.ok) ? "1" : null, "1", "3 · ⌥ + dragging «città»: «provincia» lights up");
    await page.mouse.up(); await page.keyboard.up("Alt");
    await page.waitForFunction(([c, p]) => window.__EM_DRAG__.functionalMatrix().answer.units.find((u) => u.id === c)?.parents?.includes(p), [citta, prov], { timeout: 15000 });
    ok(true, "3 · dropped: «città» inside «provincia» (is_in_functional_unit)");
    await shot(page, "pt5-3-territory");
    // a cycle refused
    ok(await H(page, ([p, c]) => window.__EM_DRAG__.pt5Nest(p, c) === false, [prov, citta]), "3 · «provincia» into «città»: refused (a cycle)");
    // ── the Inspector's «Part of…» ──
    await H(page, (x) => window.__EM_DRAG__.select(x), cx.id);
    await page.waitForSelector("[data-insp-pattern-parents] [data-pt5-search]", { timeout: 15000 });
    await page.click("[data-insp-pattern-parents] [data-pt5-search]");
    await page.keyboard.type("citt");
    await page.waitForSelector(`[data-insp-pattern-parents] [data-pt5-choice="${citta}"]`, { timeout: 5000 });
    ok(!(await H(page, (x) => !!document.querySelector(`[data-insp-pattern-parents] [data-pt5-choice="${x}"]`), villa)), "3 · the search offers no member of its own");
    await page.click(`[data-insp-pattern-parents] [data-pt5-choice="${citta}"]`);
    await page.waitForSelector(`[data-insp-pattern-parents] [data-pt5-parent="${citta}"]`, { timeout: 10000 });
    ok(true, "3 · «Part of…»: «complesso» inside «città», listed");
    await shot(page, "pt5-4-inspector", ".insp-pattern-wrap");
    await page.click(`[data-insp-pattern-parents] [data-pt5-remove="${citta}"]`);
    await page.waitForFunction((x) => !document.querySelector(`[data-insp-pattern-parents] [data-pt5-parent="${x}"]`), citta, { timeout: 10000 });
    ok(true, "3 · ✕ takes it out");
    await H(page, () => window.__EM_DRAG__.undo());
    await page.waitForFunction((x) => !!document.querySelector(`[data-insp-pattern-parents] [data-pt5-parent="${x}"]`), citta, { timeout: 10000 });
    ok(true, "3 · …undo puts it back");
    fs.writeFileSync(SAVED, await H(page, () => window.__EM_DRAG__.docJson()));
    eq(errors, [], "3 · no page error");
    await ctx.close();
  }
  {
    // the saved file, opened again
    const { ctx, page, errors } = await open(SAVED);
    await waitUnits(page, 9);
    const u = await H(page, () => Object.fromEntries(window.__EM_DRAG__.functionalMatrix().answer.units.map((x) => [x.name, { scale: x.scale, parents: x.parents.length, members: x.members.length, children: x.children.length }])));
    eq([u.complesso, u["città"], u.provincia], [{ scale: "complex", parents: 1, members: 0, children: 2 }, { scale: "territory", parents: 1, members: 0, children: 1 },
      { scale: "territory", parents: 0, members: 0, children: 1 }], "3 · saved and opened again: the three new patterns and their memberships");
    eq(errors, [], "3 · …no page error");
    await ctx.close();
  }
  {
    // embargo off: none of it
    const { ctx, page } = await open(DOC, { embargo: false });
    ok(await H(page, () => typeof window.__EM_DRAG__.pt5Group === "undefined" && !document.querySelector("[data-pt5-group], [data-pt5-new]")),
       "embargo off: no hook, no command");
    await ctx.close();
  }
} finally {
  await browser.close();
  stop();
}
console.log(`✓ check-pattern-create: ${checks} checks passed`);
process.exit(0);
