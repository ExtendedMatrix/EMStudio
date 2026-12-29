// MICRO-PT133 · what the manual found in dev.222 — executable check, one part per point.
//
//   node scripts/check-pt133.mjs            (PT133_PURE=1: the pure part only)
//
//  1 · rip.ref.noneFound tells the truth (desktop: EMStudio keeps the version
//      before; web: rip.ref.noneFoundWeb), chosen by RepairDeps.keepsCopies.
//  2 · openDialog({ ok: null }): equal choices, no main button, no Enter
//      default, Cancel the secondary way out (linkedom); no dialog passes a
//      cancel word as its OK.
//  3 · ONE question for the join among different units (askJoinUnit), the
//      proxy line only with proxies.
//  4 · the Python Log: a step refused is written refused, with its reason,
//      never as applied; a step applied in part says so, with the reasons.
//  5 · «Declare a derivation…» at the foot of «Where the files are» (one door),
//      with or without a room; in the page: the window opens offline.
//  6 · the identity card: the reason of a withdrawal written and read back
//      (s3Dgraphy's fixed sentence only when nothing is written, in the
//      reader's language); the unit of the file asked when the file does not
//      say it (glb: metres by norm).
//  7 · one word per component in Italian, the labels agreeing; German.
//  8 · the Matrix's cycle warning reads time as the guardian: the same fact
//      told twice is not a cycle; where the layout engine reads otherwise
//      (emstudio layout), said.
//  9 · knotRoad: two units already in one cycle — written, and said with the road.
// 10 · the case number of a 502 and of a 503 with only the header, read by the
//      Log from another origin (the header exposed by CORS, stratigraph-server
//      7eebff0) — and not readable when the node does not expose it.
// 11 · no raw button: every button class added since PT126 measured in the
//      built page, light and dark (the ones that were raw before the theme's
//      base said); the main button of a group visible in the dark theme;
//      shots in .claude/wip/reports/pt133.
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { parseHTML } from "linkedom";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { part } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const FE = new URL("..", import.meta.url).pathname;
const ROOT = path.resolve(FE, "..");
const SRC = path.join(FE, "src");
const SHOTS = path.join(ROOT, ".claude/wip/reports/pt133");

let checks = 0;
const fails = [];
const eq = (a, b, what) => { checks++; try { assert.deepStrictEqual(a, b); } catch { fails.push(`${what}\n      got ${JSON.stringify(a)?.slice(0, 500)}\n      want ${JSON.stringify(b)?.slice(0, 500)}`); } };
const ok = (c, what, got) => { checks++; if (!c) fails.push(`${what}${got !== undefined ? `\n      got ${JSON.stringify(got)?.slice(0, 500)}` : ""}`); };

const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const { window, document } = parseHTML(`<!doctype html><html><body></body></html>`);
globalThis.window = window;
globalThis.document = document;
globalThis.Event = window.Event;
globalThis.HTMLElement = window.HTMLElement;
globalThis.HTMLTextAreaElement = window.HTMLTextAreaElement ?? class {};
globalThis.HTMLButtonElement = window.HTMLButtonElement ?? class {};
globalThis.requestAnimationFrame = (f) => setTimeout(f, 0);
// linkedom's <select> has no value setter: the form sets one
{
  const P = window.HTMLSelectElement?.prototype;
  if (P) Object.defineProperty(P, "value", { configurable: true,
    get() { const o = [...this.querySelectorAll("option")].find((x) => x.selected || x.hasAttribute("selected")); return o ? o.value : (this.querySelector("option")?.value ?? ""); },
    set(v) { for (const o of this.querySelectorAll("option")) { if (o.value === String(v)) o.setAttribute("selected", ""); else o.removeAttribute("selected"); } } });
}
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });

const load = async (what) => {
  const b = await esbuild.build({ stdin: { contents: what, resolveDir: SRC, loader: "ts" },
    bundle: true, format: "esm", write: false, logLevel: "silent", define: { __EM_LAB__: "false" },
    loader: { ".svg": "text", ".png": "dataurl" } });
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pt133-mod-")), "m.mjs");
  fs.writeFileSync(f, b.outputFiles[0].text);
  return import(f);
};
const read = (f) => fs.readFileSync(path.join(SRC, f), "utf8");
const main = read("main.ts");
const M = await load(`
  export { dictionaryOf, setLocale, t } from "./i18n";
  export { openDialog } from "./app-dialog";
  export { PySession } from "./py-session";
  export { buildModelCardDelta, placementWithdrawnOf, withdrawalReason, WITHDRAWAL_FIXED_WHY, emptyCard } from "./model-card";
  export { drawCardForm } from "./model-card-ui";
  export { stillToAsk } from "./ingress-card";
  export { componentChip, originWord, measuredWord } from "./component-words";
  export { orderContradictions } from "./issues";
  export { epochOrderContradictions } from "./source-copy";
  export { CycleIndex, checkRelations, knotRoad, cycleWords } from "./no-cycle";
`);
const EN = M.dictionaryOf("en"), IT = M.dictionaryOf("it"), DE = M.dictionaryOf("de");
const tIn = (D) => (k, v) => String(D[k] ?? EN[k] ?? k).replace(/\{(\w+)\}/g, (w, n) => (v && n in v ? String(v[n]) : w));

// ── 1 · the copies ──────────────────────────────────────────────────────────
{
  ok(!/no backups|non tiene backup/i.test(EN["rip.ref.noneFound"] + IT["rip.ref.noneFound"]), "1 · rip.ref.noneFound no longer denies the copies");
  ok(/keeps the version before at each save/.test(EN["rip.ref.noneFound"]) && /tiene la versione di prima a ogni salvataggio/.test(IT["rip.ref.noneFound"]), "1 · …it says EMStudio keeps the version before, and has none of this file yet");
  ok(/browser/i.test(EN["rip.ref.noneFoundWeb"]) && /download/.test(EN["rip.ref.noneFoundWeb"]) && /browser/i.test(IT["rip.ref.noneFoundWeb"]), "1 · the web has its own sentence (a save is a download)");
  const rf = read("repair-file.ts");
  ok(/t\(deps\.keepsCopies \? "rip\.ref\.noneFound" : "rip\.ref\.noneFoundWeb"\)/.test(rf) && /keepsCopies: boolean/.test(rf), "1 · the window chooses by RepairDeps.keepsCopies");
  ok(/keepsCopies: isTauri\(\)/.test(main), "1 · …true on the desktop only");
  const deny = Object.entries({ ...EN, ...Object.fromEntries(Object.entries(IT).map(([k, v]) => [`it:${k}`, v])) })
    .filter(([, v]) => /EMStudio (keeps no|does not keep) (backups|copies)|EMStudio non tiene (backup|copie)/i.test(String(v)) && !/browser/i.test(String(v)));
  eq(deny.map(([k]) => k), [], "1 · no other text denies the copies (outside the browser's)");
}

// ── 2 · equal choices ───────────────────────────────────────────────────────
{
  const p = M.openDialog({ title: "Join", message: "Which?", ok: null, cancel: "Cancel", kind: "probe-equal",
    choices: [{ key: "u1", label: "US1" }, { key: "u2", label: "US2" }] });
  const back = document.querySelector("[data-app-dialog=probe-equal]");
  ok(!!back, "2 · the dialog opens");
  const foot = back?.querySelector(".modal-foot");
  eq([...foot.querySelectorAll("button")].map((b) => [b.textContent, b.className || "", b.dataset.dialogOk ? "ok" : b.dataset.dialogCancel ? "cancel" : b.dataset.dialogChoice]),
    [["Cancel", "", "cancel"], ["US1", "", "u1"], ["US2", "", "u2"]], "2 · Cancel first (the secondary way out), the two units equal, no OK, no main button");
  eq(back.dataset.equalChoices, "1", "2 · marked as equal choices");
  const ev = new window.Event("keydown", { bubbles: true }); ev.key = "Enter";
  document.dispatchEvent(ev);
  ok(!!document.querySelector("[data-app-dialog=probe-equal]"), "2 · Enter chooses nothing");
  foot.querySelector("[data-dialog-choice=u2]").dispatchEvent(new window.Event("click"));
  const a = await p;
  eq([a.ok, a.choice], [true, "u2"], "2 · a unit answers");
  const p2 = M.openDialog({ message: "x", ok: null, cancel: "Cancel", kind: "probe-equal2", choices: [{ key: "a", label: "A" }] });
  document.querySelector("[data-app-dialog=probe-equal2] [data-dialog-cancel]").dispatchEvent(new window.Event("click"));
  eq((await p2).choice, undefined, "2 · Cancel answers no unit");
  // a notice without a way out keeps its OK
  const p3 = M.openDialog({ message: "x", ok: null, cancel: null, kind: "probe-notice", choices: [{ key: "a", label: "A" }] });
  ok(!!document.querySelector("[data-app-dialog=probe-notice] [data-dialog-ok]"), "2 · without Cancel, OK stays (a dialog always has a way out)");
  document.querySelector("[data-app-dialog=probe-notice] [data-dialog-ok]").dispatchEvent(new window.Event("click"));
  await p3;
  const cancelAsOk = [...fs.readdirSync(SRC).filter((f) => f.endsWith(".ts"))].flatMap((f) =>
    [...read(f).matchAll(/ok: t\("([a-zA-Z0-9_.]*(?:cancel|Cancel))"\)/g)].map((m) => `${f}: ${m[1]}`));
  eq(cancelAsOk, [], "2 · no dialog passes a cancel word as its OK");
  ok(/ok: null, cancel: t\("al\.containerClose"\)/.test(main), "2 · the container's menu: Close is the way out, not the main button");
}

// ── 3 · one question ────────────────────────────────────────────────────────
{
  const asks = [...main.matchAll(/askJoinUnit\(/g)].length;
  eq(asks, 3, "3 · askJoinUnit: defined once, asked by the sketches' join and the proxies' join");
  ok(!main.includes("pt129.joinWhich") && !EN["pt129.joinWhich"] && !IT["pt129.joinWhich"], "3 · the second sentence is gone");
  const body = main.slice(main.indexOf("async function askJoinUnit"), main.indexOf("async function askJoinUnit") + 700);
  ok(/proxies \? `\$\{t\("edit\.joinUnits"\)\}\\n\\n\$\{t\("pt129\.joinLoseProxy"\)\}` : t\("edit\.joinUnits"\)/.test(body), "3 · the same sentence; the proxy line only when proxies are joined");
  ok(/ok: null, cancel: t\("edit\.cancel"\)/.test(body), "3 · …as equal choices, Cancel the way out");
  ok(/askJoinUnit\(byUnit\.map/.test(main) && /askJoinUnit\(infos\.map\(\(i\) => \(\{ key: i\.unitId, label: i\.unitName \}\)\), true\)/.test(main), "3 · one choice per unit, sketches (false) and proxies (true)");
  ok(EN["pt129.joinLoseProxy"] && IT["pt129.joinLoseProxy"], "3 · the proxy line in EN and IT");
}

// ── 4 · the Python Log ──────────────────────────────────────────────────────
{
  const logs = [];
  const mk = (answer) => ({ applyStep: () => answer, log: (level, message, ids) => logs.push({ level, message, ids }), t: tIn(EN), host: {} });
  const step = (o = {}) => ({ label: "connect US1 US2", delta: {}, process: null, dtc: null, ids: ["US1"], volatile: false, refused: [], ...o });
  const out = () => ({ ok: true, status: "done", output: "", steps: [], proofs: [], requests: [] });
  let s = new M.PySession(mk({ refused: "US1 cannot come after US2: US2 already comes after US1" }));
  let o = out();
  s.applyStep("r1", step(), o);
  eq([logs[0]?.level, logs[0]?.message, o.steps.length, s.ack], ["warn", "Python · «connect US1 US2» refused, nothing written: US1 cannot come after US2: US2 already comes after US1", 0, { run: "r1", revision: -1 }],
     "4 · a step refused: written as refused with the guardian's reason, not among the steps, the ack poisoned");
  logs.length = 0; s = new M.PySession(mk(-1)); o = out();
  s.applyStep("r1", step(), o);
  eq([logs[0]?.level, logs[0]?.message, o.steps.length], ["warn", "Python · «connect US1 US2» refused, nothing written: the document refused it", 0], "4 · …a bare -1 too (an older page)");
  logs.length = 0; s = new M.PySession(mk(12)); o = out();
  s.applyStep("r1", step({ refused: [{ edge: "e1", why: "unknown edge type" }, { node: "n2", why: "already there" }, { op: 3, why: "unknown edge type" }] }), o);
  eq([logs[0]?.level, logs[0]?.message, o.steps.length], ["warn", "Python · «connect US1 US2» applied in part · 3 part(s) not written: unknown edge type; already there", 1], "4 · a step applied in part: said, with the reasons of the parts not written");
  logs.length = 0; s = new M.PySession(mk(13)); o = out();
  s.applyStep("r1", step(), o);
  eq([logs[0]?.level, logs[0]?.message, o.steps.length, s.ack], ["info", "Python · «connect US1 US2»", 1, { run: "r1", revision: 13 }], "4 · a step applied: the usual line");
  ok(IT["py.stepRefused"]?.includes("rifiutato") && IT["py.stepPartial"]?.includes("in parte"), "4 · the words in Italian");
  ok(/refused: st\.lastCycleRefusal \? cycleWords\(st\.lastCycleRefusal/.test(main), "4 · the page hands the guardian's sentence");
}

// ── 5 · one door to the derivation ─────────────────────────────────────────
{
  const wf = read("where-files-ui.ts");
  ok(/btn\(t\("wf\.derivation"\), "wf-btn", \(\) => h\.onDerivation\(\)/.test(wf) && /d\.dataset\.wf = "derivation"/.test(wf), "5 · «Declare a derivation…» at the foot of «Where the files are»");
  const body = main.slice(main.indexOf("async function openDerivationWindow"), main.indexOf("async function openDerivationWindow") + 900);
  ok(/ingestLots\(\)/.test(body) && /ingestDerivation\(\)/.test(body) && !/sync\.room/.test(body), "5 · the window: the corpus's documentation and the form, no room asked");
  eq([...main.matchAll(/openDerivationWindow\(\)/g)].length, 2, "5 · one door (defined once, opened from one place)");
  ok(EN["wf.derivation"] && IT["wf.derivation"] === "Dichiara una derivazione…", "5 · its words");
}

// ── 6 · the identity card ───────────────────────────────────────────────────
{
  const at0 = "2026-12-01T10:00:00Z";
  const g = { nodes: [], edges: [] };
  const card = { ...M.emptyCard(), placement: { scale: { origin: "prior", sensor: "lidar" } }, sources: {} };
  const first = M.buildModelCardDelta(card, { checksum: "sha256:" + "a".repeat(64), node_id: "RM1", author: "0000-0000-0000-0001", at: at0, graph: g });
  ok(first.ok && first.transform_id, "6 · a measured placement written", first.message);
  const apply = (gr, d) => ({ nodes: [...gr.nodes, ...d.delta.nodes.map((n) => ({ ...n, attributes: n.data }))], edges: [...gr.edges, ...d.delta.edges] });
  const g1 = apply(g, first);
  const none = { ...M.emptyCard(), placement: { scale: { origin: "arbitrary" } }, sources: {} };
  const said = M.buildModelCardDelta(none, { checksum: "sha256:" + "a".repeat(64), node_id: "RM1", author: "0000-0000-0000-0001", at: "2026-12-02T10:00:00Z", graph: g1, reason: "the scale bar was misread" });
  ok(said.ok && said.withdrawn_id, "6 · nothing measured any more: withdrawn", said.message);
  const g2 = apply(g1, said);
  const w2 = M.placementWithdrawnOf(g2, "RM1");
  eq(M.withdrawalReason(g2, w2), { said: "the scale bar was misread", fixed: false }, "6 · the person's reason read back from s3Dgraphy's description");
  const silent = M.buildModelCardDelta(none, { checksum: "sha256:" + "a".repeat(64), node_id: "RM1", author: "0000-0000-0000-0001", at: "2026-12-02T10:00:00Z", graph: g1 });
  const g3 = apply(g1, silent);
  eq(M.withdrawalReason(g3, M.placementWithdrawnOf(g3, "RM1")), { said: null, fixed: true }, "6 · nothing written: s3Dgraphy's fixed sentence, recognised");
  ok(IT["mc.withdrawnFixedWhy"] && IT["mc.withdrawnFixedWhy"] !== M.WITHDRAWAL_FIXED_WHY, "6 · …said in the reader's language (Italian)");
  eq(M.withdrawalReason(g3, { ...M.placementWithdrawnOf(g3, "RM1"), why: "written by hand elsewhere" }), { said: "written by hand elsewhere", fixed: false }, "6 · a description of another shape is given back whole");
  ok(/if \(correctionWithdraws\(st, resId, read, work, placementMay\)\)/.test(main) && /reason: reason\.trim\(\) \|\| null/.test(main), "6 · the correction asks why only when it would withdraw, and passes it to s3Dgraphy");
  // the unit of the file
  const form = (src, value, format) => {
    const host = document.createElement("div");
    M.drawCardForm(host, { get: (f) => (f === "unit" ? { value, source: src } : { value: null, source: "ask" }), set() {}, units: () => [], changed() {}, t: tIn(EN), format: () => format });
    return host.querySelector("[data-card-field=unit]");
  };
  const asked = form("ask", null, "obj");
  ok(asked?.querySelector("select[data-card=unit]") && [...asked.querySelectorAll("option")].map((o) => o.value).join(",") === ",m,cm,mm", "6 · an obj that does not say its unit: asked (m / cm / mm / I don't know)");
  const glb = form("file", "m", "glb");
  ok(glb && !glb.querySelector("select") && glb.querySelector(".mc-said")?.textContent === "m" && /metres by norm/.test(glb.querySelector(".mc-said").title), "6 · a glb: metres, read from the file (by norm), not asked");
  eq(M.stillToAsk({ ...M.emptyCard(), sources: { made_by: "declared", date: "declared", method: "declared", device: "declared", app: "declared", software: "declared", represents: "declared",
    "placement.scale": "declared", "placement.levelling": "declared", "placement.orientation": "declared", "placement.position": "declared" } }), ["unit"], "6 · stillToAsk counts the unit (s3Dgraphy to_ask word for word)");
  ok(/\["unit", card\.unit \?\? ""\]/.test(main), "6 · the Inspector's card has a row for the unit");
}

// ── 7 · one word per component ─────────────────────────────────────────────
{
  const itAll = Object.values(IT).join(" ");
  ok(!/orizzontament|raddrizz/i.test(itAll), "7 · neither «orizzontamento» nor «raddrizza» is left in Italian");
  eq([IT["pm.step.level"], IT["gcp.comp.levelling"], IT["mc.field.placement.levelling"]], ["Metti in piano", "Messa in piano", "messa in piano"], "7 · the gesture and the component: one pair, the same in the bar, the desk and the card");
  const tIt = tIn(IT);
  eq(["scale", "levelling", "orientation", "position"].map((c) => M.componentChip(tIt, c, null)),
     ["Scala: non nota", "Messa in piano: non nota", "Orientamento: non noto", "Posizione: non nota"], "7 · «…: non nota / non noto» agree with the component");
  eq(["scale", "levelling", "orientation", "position"].map((c) => M.originWord(tIt, "arbitrary", c)), ["arbitraria", "arbitraria", "arbitrario", "arbitraria"], "7 · «arbitraria / arbitrario» agree");
  eq([M.measuredWord(tIt, "compass", "orientation"), M.measuredWord(tIt, "imu_gravity", "levelling")], [`misurato: ${IT["gcp.sensor.compass"]}`, `misurata: ${IT["gcp.sensor.imu_gravity"]}`], "7 · «misurato / misurata» agree");
  eq(M.componentChip(tIn(EN), "orientation", "control", "compass"), "Orientation: control points (compass)", "7 · English unchanged");
  ok(!/(t\("gcp\.comp\." \+ c\) \+ ": " \+ t\("gcp\.origin\.)/.test(main + read("gcp-desk-ui.ts")), "7 · no sentence glued from two labels any more");
  eq(DE["pm.step.level"], "Horizontieren", "7 · German: «Horizontieren» (not «Ausrichten», which reads as orienting)");
}

// ── 8 · the Matrix reads time as the guardian ──────────────────────────────
{
  const N = (id, t = "US") => ({ id, node_type: t, name: id });
  const nodes = [N("A"), N("B"), N("C"), N("P", "property")];
  const E = (s, t, ty) => ({ source: s, target: t, edge_type: ty });
  eq(M.orderContradictions(nodes, [E("A", "B", "is_after"), E("B", "A", "is_before")]), [], "8 · «A is_after B» + «B is_before A»: the same fact told twice, not a cycle");
  eq(M.orderContradictions(nodes, [E("A", "B", "is_after"), E("A", "B", "is_before")]).map((c) => c.kind), ["cycle"], "8 · «A is_after B» + «A is_before B»: a cycle");
  eq(M.orderContradictions(nodes, [E("A", "B", "cuts"), E("C", "B", "is_cut_by"), E("C", "A", "overlies")]).map((c) => c.kind), ["cycle"], "8 · an inverse in a longer road (B is_cut_by → B newer than C)");
  eq(M.orderContradictions(nodes, [E("A", "B", "is_after"), E("A", "B", "contrasts_with")]), [], "8 · contrasts_with is not a contemporaneity");
  eq(M.orderContradictions(nodes, [E("A", "B", "is_after"), E("A", "B", "has_same_time")]).map((c) => c.kind), ["same_time"], "8 · has_same_time against an order: said");
  eq(M.orderContradictions(nodes, [E("A", "P", "has_property"), E("P", "A", "has_property")]), [], "8 · a relation that says nothing in time orders nothing");
  const ix = new M.CycleIndex(nodes, [E("A", "B", "is_after")]);
  eq(M.checkRelations(ix, [E("B", "A", "is_before")]), null, "8 · …the guardian lets the same pair pass: the two agree");
  // the copy's check of the epochs reads the inverse the same way
  const ep = { graph: { nodes: [...nodes, { id: "E1", node_type: "EpochNode", name: "E1", data: { start_time: 0, end_time: 10 } }, { id: "E2", node_type: "EpochNode", name: "E2", data: { start_time: 20, end_time: 30 } }],
    edges: [E("A", "E1", "has_first_epoch"), E("B", "E2", "has_first_epoch"), E("B", "A", "is_before")] } };
  eq(M.epochOrderContradictions(ep).length, 1, "8 · «B is_before A» (B older) while B's epoch is the newer: said — the inverse read the right way (it passed before)");
  ep.graph.edges[2] = E("A", "B", "is_before");
  eq(M.epochOrderContradictions(ep).length, 0, "8 · «A is_before B», A in the older epoch: agreeing");
  ep.graph.edges[2] = E("B", "A", "is_after");
  eq(M.epochOrderContradictions(ep).length, 0, "8 · «B is_after A», B in the newer epoch: agreeing");
  ep.graph.edges[2] = E("A", "B", "is_after");
  eq(M.epochOrderContradictions(ep).length, 1, "8 · «A is_after B» against the epochs: said");
  // the layout engine keeps its reading of the drawing: on the same pair it draws one inverse upwards
  const cli = path.join(ROOT, "target/release/emstudio");
  if (fs.existsSync(cli)) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pt133-"));
    const header = JSON.parse(fs.readFileSync(path.join(FE, "testdata/TempluMare.em.json"), "utf8")).header;
    fs.writeFileSync(path.join(tmp, "inv.em.json"), JSON.stringify({ header, graph: { graph_id: "g", nodes: [N("A"), N("B"), { id: "E", node_type: "EpochNode", name: "E", data: { start_time: 0, end_time: 100 } }],
      edges: [{ id: "h1", ...E("A", "E", "has_first_epoch") }, { id: "h2", ...E("B", "E", "has_first_epoch") }, { id: "e1", ...E("A", "B", "is_after") }, { id: "e2", ...E("B", "A", "is_before") }] } }));
    let said = "";
    try { said = execFileSync(cli, ["layout", path.join(tmp, "inv.em.json"), "-o", path.join(tmp, "out.em.json")], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); } catch (e) { said = String(e.stdout ?? "") + String(e.stderr ?? ""); }
    try { said += execFileSync("sh", ["-c", `"${cli}" layout "${path.join(tmp, "inv.em.json")}" -o "${path.join(tmp, "out.em.json")}" 2>&1`], { encoding: "utf8" }); } catch (e) { said += String(e.stdout ?? ""); }
    ok(/B --is_before--> A/.test(said), "8 · the divergence, measured: layered.rs draws «B is_before A» upwards (emstudio layout warns), the Matrix no longer calls it a cycle", said.slice(0, 300));
  } else part("build", "8 · the layout engine: target/release/emstudio (cargo build --release)");
}

// ── 9 · already in one cycle ────────────────────────────────────────────────
{
  const N = (id) => ({ id, node_type: "US", name: id });
  const E = (s, t, ty) => ({ source: s, target: t, edge_type: ty });
  const nodes = [N("U39"), N("U55"), N("U1"), N("U2")];
  const ix = new M.CycleIndex(nodes, [E("U39", "U55", "is_after"), E("U55", "U39", "is_after"), E("U1", "U2", "is_after")]);
  eq(M.checkRelations(ix, [E("U39", "U55", "overlies")]), null, "9 · a relation between two units already in one knot is written (as before)");
  const k = M.knotRoad(ix, E("U39", "U55", "overlies"));
  ok(k && k.kind === "order" && k.newer === "U39" && k.older === "U55" && k.road.length >= 1 && k.road[0].from === "U55", "9 · …and knotRoad gives the road that ties them", k);
  eq(M.knotRoad(ix, E("U1", "U2", "overlies")), null, "9 · two units not in a knot: nothing to say");
  eq(M.knotRoad(ix, E("U39", "U55", "is_part_of")), null, "9 · a relation that says nothing in time: nothing to say");
  const ks = M.knotRoad(ix, E("U39", "U55", "has_same_time"));
  ok(ks && ks.kind === "same" && ks.road.length >= 1, "9 · a contemporaneity inside the knot: said too", ks);
  ok(EN["cycle.inKnot"].includes("these two units are already in a cycle") && IT["cycle.inKnot"].includes("queste due unità sono già in un ciclo"), "9 · the sentence");
  ok(/const knot = timeKnot\(store, source, target, edgeType\);\s*store\.addEdge\(source, target, edgeType\);/.test(main) && /if \(knot\) sayInKnot\(store, knot, drawnWords\)/.test(main), "9 · createEdge writes, then says it with «Show the road»");
  ok(/label: t\("cycle\.show"\), run: \(\) => showCycleRoad\(st, k\)/.test(main), "9 · «Show the road» shows the knot's road");
  ok(/if \(add && knot\) sayInKnot\(st, knot/.test(main), "9 · …the unit's sheet too");
}

const pure = checks;

// ── the built page: 5, 10, 11 ───────────────────────────────────────────────
async function loadPw() {
  for (const x of [process.env.PLAYWRIGHT_CORE, "playwright-core",
    new URL("../../.claude/wip/reports/2026-10-08-audit-interazioni/node_modules/playwright-core/index.js", import.meta.url).pathname]) {
    if (!x) continue;
    try { const m = await import(x); return m.chromium ? m : m.default; } catch { /* next */ }
  }
  return null;
}
const DIST = path.join(freshDist(), "index.html");
const pw = process.env.PT133_PURE ? null : await loadPw();
let raws = null;
if (pw && fs.existsSync(DIST)) {
  fs.mkdirSync(SHOTS, { recursive: true });
  // the classes of the buttons added since PT126, read off the history (the added lines)
  const since = execFileSync("git", ["log", "--format=%h", "--reverse", "--grep=MICRO-PT126"], { cwd: ROOT, encoding: "utf8" }).trim().split("\n")[0];
  const patch = execFileSync("git", ["log", "--format=", "-p", `${since}^..HEAD`, "--", "frontend/src/*.ts"], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 30 });
  const classes = new Set(["btn", "ghost", "errrep-answer", "errrep-see", "errrep-x", "wf-btn", "wf-mini", "wf-act", "wf-btn quiet", ""]);
  let file = "", lastButton = -99, n = 0;
  for (const line of patch.split("\n")) {
    n++;
    if (line.startsWith("+++ ")) { file = line.slice(6); continue; }
    if (!line.startsWith("+")) continue;
    for (const m of line.matchAll(/(?:el|ing)\("button", "([^"]*)"/g)) classes.add(m[1]);
    if (file.endsWith("where-files-ui.ts")) for (const m of line.matchAll(/\bbtn\([^,]+, "([^"]*)"/g)) classes.add(m[1]);
    if (/createElement\("button"\)/.test(line)) lastButton = n;
    const cn = /\.className = "([^"]*)"/.exec(line);
    if (cn && n - lastButton <= 4) classes.add(cn[1]);
  }
  const node = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
    if (req.method === "OPTIONS") { res.writeHead(204, cors); res.end(); return; }
    // as stratigraph-server since 7eebff0: X-EM-Problem among the headers CORS shows; a deliberate 502/503 carries ONLY the header
    if (u.pathname === "/v1/pt133/bad-gateway") { res.writeHead(502, { ...cors, "Access-Control-Expose-Headers": "X-EM-Problem", "X-EM-Problem": "P-0BAD0502" }); res.end(); return; }
    if (u.pathname === "/v1/pt133/unavailable") { res.writeHead(503, { ...cors, "Access-Control-Expose-Headers": "X-EM-Problem", "X-EM-Problem": "P-0BAD0503", "Retry-After": "30" }); res.end(); return; }
    // a node before 7eebff0: the header is there, the page may not read it
    if (u.pathname === "/v1/pt133/hidden") { res.writeHead(503, { ...cors, "X-EM-Problem": "P-0BAD0599" }); res.end(); return; }
    res.writeHead(404, cors); res.end();
  });
  const page0 = http.createServer((req, res) => { res.writeHead(200, { "Content-Type": "text/html" }); res.end(fs.readFileSync(DIST)); });
  await new Promise((r) => node.listen(0, "127.0.0.1", r));
  await new Promise((r) => page0.listen(0, "127.0.0.1", r));
  const NODE = `http://127.0.0.1:${node.address().port}`, PAGE = `http://127.0.0.1:${page0.address().port}`;
  const CHR = `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
  const browser = await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const doc = JSON.parse(fs.readFileSync(path.join(FE, "testdata/TempluMare.em.json"), "utf8"));
  try {
    for (const R of [{ name: "en-light", lang: "en", theme: "light", w: 1600 }, { name: "it-dark", lang: "it", theme: "dark", w: 1180 }]) {
      console.log(`· ${R.name}`);
      const ctx = await browser.newContext({ viewport: { width: R.w, height: 900 }, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
      await page.addInitScript(([l, th]) => { localStorage.clear(); localStorage.setItem("emstudio.locale", l); localStorage.setItem("emstudio.theme", th); }, [R.lang, R.theme]);
      await page.goto(`${PAGE}/?bridge=${encodeURIComponent("http://127.0.0.1:9")}`);
      await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });
      await page.evaluate((d) => window.__EM_DRAG__.openAt(d, "/tmp/pt133/TempluMare.em.json"), doc);
      await page.waitForTimeout(800);
      // 11 · «Where the files are», the web road (no bridge)
      await page.evaluate(() => window.__EM_DRAG__.openWhere("graph_files"));
      await page.waitForSelector(".wf-view .wf-foot", { timeout: 60000 });
      await page.waitForTimeout(600);
      await page.screenshot({ path: path.join(SHOTS, `where-${R.name}.png`) });
      // every class, measured inside the real window (its real background), with and without the theme's base
      const probe = await page.evaluate((cls) => {
        const host = document.querySelector(".wf-view");
        const box = document.createElement("div");
        box.className = "pt133-probe";
        host.appendChild(box);
        const rgb = (c) => (c.match(/[\d.]+/g) ?? []).slice(0, 4).map(Number);
        const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
        const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
        const behind = (el) => { for (let e = el.parentElement; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; const v = rgb(c); if (v.length && (v.length < 4 || v[3] > 0.5)) return v; } return [255, 255, 255]; };
        const measure = () => [...box.querySelectorAll("button")].map((b) => {
          const s = getComputedStyle(b);
          const bg = rgb(s.backgroundColor), back = behind(b);
          const own = bg.length && (bg.length < 4 || bg[3] > 0.5);
          const raw = s.borderTopStyle === "outset" || /^rgb\((239, 239, 239|107, 107, 107)\)$/.test(s.backgroundColor);
          return { cls: b.className, raw, text: own ? +contrast(rgb(s.color), bg).toFixed(2) : +contrast(rgb(s.color), back).toFixed(2),
                   edge: +Math.max(own ? contrast(bg, back) : 1, contrast(rgb(s.borderTopColor), back) * (parseFloat(s.borderTopWidth) > 0 ? 1 : 0)).toFixed(2) };
        });
        for (const c of cls) { const b = document.createElement("button"); b.type = "button"; if (c) b.className = c; b.textContent = c || "(no class)"; box.appendChild(b); }
        const after = measure();
        const sheets = [...document.styleSheets];
        const pulled = [];
        for (const sh of sheets) { let rules; try { rules = sh.cssRules; } catch { continue; }
          for (let i = rules.length - 1; i >= 0; i--) if (/^:where\(button\)/.test(rules[i].selectorText ?? "")) { pulled.push([sh, rules[i].cssText, i]); sh.deleteRule(i); } }
        const before = measure();
        for (const [sh, text, i] of pulled.reverse()) sh.insertRule(text, i);
        box.remove();
        return { after, before, pulled: pulled.length };
      }, [...classes]);
      raws ??= probe.before.filter((x) => x.raw).map((x) => x.cls || "(no class)");
      ok(probe.pulled >= 1, `${R.name} · 11 · the theme's base is in the built stylesheet`);
      eq(probe.after.filter((x) => x.raw).map((x) => x.cls), [], `${R.name} · 11 · no raw button among the ${probe.after.length} classes added since PT126`);
      eq(probe.after.filter((x) => x.text < 3).map((x) => [x.cls, x.text]), [], `${R.name} · 11 · every button's words readable (contrast ≥ 3)`);
      const act = probe.after.find((x) => x.cls === "wf-act");
      ok(act && act.edge >= 1.6, `${R.name} · 11 · a group's main button stands out from the window (contrast ${act?.edge})`, act);
      for (const sel of [".wf-foot .wf-btn", ".wf-card.add .wf-mini"]) {
        const raw = await page.evaluate((q) => [...document.querySelectorAll(q)].filter((b) => getComputedStyle(b).borderTopStyle === "outset").length, sel);
        eq(raw, 0, `${R.name} · 11 · ${sel}: styled in the real window`);
      }
      // 5 · the door, offline
      ok(await page.locator(".wf-foot [data-wf=derivation]").count() === 1, `${R.name} · 5 · «Declare a derivation…» at the foot, no room`);
      await page.click(".wf-foot [data-wf=derivation]");
      await page.waitForSelector("[data-app-dialog=derivation] [data-derivation-window]", { timeout: 10000 });
      const dtext = await page.locator("[data-app-dialog=derivation]").textContent();
      ok(dtext.includes(R.lang === "it" ? "Dichiara una derivazione" : "Declare a derivation"), `${R.name} · 5 · the window opens outside a room`, dtext.slice(0, 200));
      await page.screenshot({ path: path.join(SHOTS, `derivation-${R.name}.png`) });
      await page.click("[data-app-dialog=derivation] [data-dialog-ok]");
      // 10 · the case number from another origin, the header alone
      eq(await page.evaluate((u) => window.__EM_DRAG__.pt128NodeFetch(`${u}/v1/pt133/bad-gateway`), NODE), 502, `${R.name} · 10 · a 502 of the node (another origin)`);
      eq(await page.evaluate((u) => window.__EM_DRAG__.pt128NodeFetch(`${u}/v1/pt133/unavailable`), NODE), 503, `${R.name} · 10 · a 503`);
      eq(await page.evaluate((u) => window.__EM_DRAG__.pt128NodeFetch(`${u}/v1/pt133/hidden`), NODE), 503, `${R.name} · 10 · a 503 of a node that does not expose the header`);
      await page.waitForTimeout(300);
      const log = await page.evaluate(() => JSON.stringify(window.__EM_DRAG__.log().map((e) => e.message)));
      ok(log.includes("P-0BAD0502") && log.includes("/v1/pt133/bad-gateway"), `${R.name} · 10 · the 502's case number in the Log, from the header alone`);
      ok(log.includes("P-0BAD0503"), `${R.name} · 10 · the 503's case number in the Log, from the header alone`);
      ok(!log.includes("P-0BAD0599"), `${R.name} · 10 · not exposed, not readable: why the node had to show it (7eebff0)`);
      eq(errors, [], `${R.name} · no page error`);
      await ctx.close();
    }
  } finally {
    await browser.close();
    node.close(); page0.close();
  }
} else part(process.env.PT133_PURE ? "option" : [!pw && "playwright", !fs.existsSync(DIST) && "build"], "the page");

if (fails.length) {
  console.error(`check-pt133: ${fails.length} of ${checks} checks FAILED`);
  for (const f of fails) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log(`check-pt133: ${checks} checks OK (${pure} pure, ${checks - pure} page)`);
if (raws) console.log(`  raw before the theme's base (11): ${raws.join(", ") || "none"}`);
