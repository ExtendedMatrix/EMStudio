// MICRO-PT118 (E.D., 25 Dec 2026) · ONE NAME PER THING, AND TEXTS THAT SAY WHAT IS.
//
//   node scripts/check-un-nome.mjs
//
// Node only (no browser), over the dictionary of the lab (every text) and the sources:
//   1 · «Settings» / «Impostazioni» everywhere, never «Preferences» / «Preferenze»
//       (one closed exception: Blender's own Edit ▸ Preferences ▸ Add-ons); every
//       «Settings ▸ X ▸ Y» names a real tab, and its section a real heading;
//   2 · the spellings: Optimize, EM Tools, Python console, «Save as…», «Is after»;
//   3 · the chip's words on screen (On this computer · With an app · In a room),
//       never Standalone / Sidecar;
//   4 · out of the dictionary no more: the Graph's layouts, the qualia's search and
//       facts, the dialog that leaves an app;
//   5 · the Tools menu is gone: no text sends there;
//   8 · one command, one name (E.D., 25 Dec, 07:49), the old names still found by F3;
//   7 · the dead keys removed stay removed; and a sweep that LISTS the keys no source
//       names (literally or through a composed prefix): a report, not a failure.
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const SRC = new URL("../src/", import.meta.url).pathname;
const ROOT = new URL("../", import.meta.url).pathname;
let checks = 0;
const ok = (cond, what) => { assert.ok(cond, what); checks++; };
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; };
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.navigator ??= { language: "en", platform: "MacIntel", userAgent: "node" };
const bundle = await esbuild.build({
  stdin: { contents: `export { dictionaryOf, LOCALES } from "./i18n"; export * from "./command-search";`, resolveDir: SRC, loader: "ts" },
  bundle: true, format: "esm", write: false, logLevel: "silent", define: { __EM_LAB__: "true" },
});
const M = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
const EN = M.dictionaryOf("en"), IT = M.dictionaryOf("it");
const LOCS = M.LOCALES.map((l) => l.code ?? l.id ?? l);
const html = readFileSync(`${ROOT}index.html`, "utf8");
const main = readFileSync(`${SRC}main.ts`, "utf8");
const hits = (d, re, except = []) => Object.entries(d).filter(([k, v]) => re.test(v) && !except.includes(k)).map(([k, v]) => `${k}: ${v}`);

// ── 1 · Settings ────────────────────────────────────────────────────────────
const BLENDER_OWN = ["files.bl.why.disabled"];   // Blender's Edit ▸ Preferences ▸ Add-ons
eq(hits(EN, /\bPreferences\b/, BLENDER_OWN), [], "no English value says «Preferences»");
eq(hits(IT, /\bPreferenze\b/, BLENDER_OWN), [], "no Italian value says «Preferenze»");
ok(/in Blender, Edit ▸ Preferences ▸ Add-ons/.test(EN["files.bl.why.disabled"]), "the one «Preferences» left is Blender's, and says so");
eq(hits(EN, /Settings\s*[›→]/), [], "«Settings ▸», one separator");
eq(hits(IT, /Impostazioni\s*[›→]/), [], "«Impostazioni ▸», one separator");
// the tabs, from the dictionary; the sections, from the headings the page draws
const tabsOf = (d) => Object.keys(d).filter((k) => /^settings\.tab\.[a-z]+$/.test(k) && k !== "settings.tab.sync").map((k) => d[k]);
const modal = html.slice(html.indexOf('id="settings-modal"'), html.indexOf('id="settings-save"'));
const headKeys = [...modal.matchAll(/data-i18n="([^"]+)"/g)].map((m) => m[1])   // its headings and its fields
  .concat(["settings.embargo", "plg.menu"]);
for (const [lang, d, word] of [["en", EN, "Settings"], ["it", IT, "Impostazioni"]]) {
  const tabs = tabsOf(d), heads = headKeys.map((k) => d[k]).filter(Boolean).map((h) => h.replace(/ \(.*\)$/, ""));
  const bad = [];
  for (const [k, v] of Object.entries(d)) {
    for (const m of v.matchAll(new RegExp(`${word} ▸ ([^.;,)»—:]+)`, "g"))) {
      const rest = m[1];
      const tab = tabs.find((x) => rest === x || rest.startsWith(`${x} `));
      if (!tab) { bad.push(`${k}: «${word} ▸ ${rest}» — no tab`); continue; }
      const after = rest.slice(tab.length).replace(/^ ▸ /, "");
      if (rest.slice(tab.length).startsWith(" ▸ ") && !heads.some((h) => after.startsWith(h))) bad.push(`${k}: «${word} ▸ ${rest}» — no section «${after}»`);
    }
  }
  eq(bad, [], `${lang}: every «${word} ▸ …» names a real tab and section`);
}
ok(/Connections ▸ Orphan assets/.test(EN["room.deleteStays"]) && /Connessioni ▸ Asset orfani/.test(IT["room.deleteStays"]), "room.deleteStays: the orphans' real page");
ok(/Me ▸ Node and account/.test(EN["idw.noNode"]) && /Io ▸ Nodo e account/.test(IT["idw.noNode"]), "idw.noNode: the chip's tab and section");

// ── 2 · spellings ───────────────────────────────────────────────────────────
eq(hits(EN, /Optimise/), [], "Optimize, not Optimise");
eq(hits(EN, /Save As…/), [], "«Save as…», as the rest of the menus");
eq([EN["toolbar.saveAs"], EN["keys.saveAs"], IT["toolbar.saveAs"], IT["sce.saveAs"]], ["Save as…", "Save as…", "Salva con nome…", "Salva con nome…"], "one «Save as…» per language");
eq([...hits(EN, /EMtools/), ...hits(IT, /EMtools/)], [], "EM Tools, two words");
ok(!/EMtools/.test(html) && !/"Blender · EMtools"/.test(readFileSync(`${SRC}settings.ts`, "utf8")), "…in the page and the settings too");
eq([EN["win.console"], EN["pyc.title"]], ["Python console", "Python console"], "Python console, one spelling");
ok(!/\bCatalog\b/.test(EN["nv.pub.liveNeedsStudy"]) && /catalogue/.test(EN["read.catalogAnswered"]), "the catalogue, a common noun");
ok(/label: "Is after"/.test(readFileSync(`${SRC}palette.ts`, "utf8")), "palette.ts says «Is after», as the datamodel");

// ── 3 · the chip's words ────────────────────────────────────────────────────
eq([...hits(EN, /\b(Standalone|Sidecar)\b/), ...hits(IT, /\b(Standalone|Sidecar)\b/)], [], "no Standalone / Sidecar on screen");
eq([EN["mode.standalone"], EN["mode.sidecar"], EN["mode.hub"]], [EN["conn.modeChoice.standalone"], EN["conn.modeChoice.sidecar"], EN["conn.modeChoice.hub"]], "mode.* say the chip's words (en)");
eq([IT["mode.standalone"], IT["mode.sidecar"], IT["mode.hub"]], [IT["conn.modeChoice.standalone"], IT["conn.modeChoice.sidecar"], IT["conn.modeChoice.hub"]], "mode.* say the chip's words (it)");
ok(EN["dtc.standaloneShort"].startsWith(EN["conn.modeChoice.standalone"]), "the status bar of the DTC with the chip's word");

// ── 4 · out of the dictionary ───────────────────────────────────────────────
ok(!/Leave Sidecar mode|confirmLeaveSidecar\("/.test(main), "the dialog that leaves an app: in the dictionary, its actions too");
ok(!/"Search qualia…"|`type: \$\{|`units: \$\{|`values: \$\{/.test(main), "the qualia's search and facts: in the dictionary");
ok(!/label: "Layout",/.test(main) && /t\(`gview\.algo\.\$\{a\}`\)/.test(main), "the Graph's layouts: in the dictionary");
ok(["layered", "radial", "force"].every((a) => new RegExp(`<option value="${a}" data-i18n="gview.algo.${a}">`).test(html)), "…and the hidden select of the page");
for (const k of ["leave.title", "leave.body", "leave.hint", "leave.act.open", "leave.act.new", "leave.act.graphml", "l.searchQualia", "l.fact.type", "gview.algo.layered"])
  ok(!!EN[k] && !!IT[k] && EN[k] !== IT[k], `${k}: English and Italian`);

// ── 5 · the Tools menu is gone ──────────────────────────────────────────────
eq([...hits(EN, /Tools ▸|Tools menu/).filter((x) => !/EM Tools ▸/.test(x)), ...hits(IT, /Strumenti ▸|menù Strumenti/)], [], "no text sends to the Tools menu");

// ── 8 · one command, one name ───────────────────────────────────────────────
eq(EN["fs.reorder"], EN["fs.reorderItem"], "Arrange the project's folders… (en), one name");
eq(IT["fs.reorder"], IT["fs.reorderItem"], "Sistema le cartelle del progetto… (it), one name");
ok(EN["fs.collect"] === "Collect the files from outside…" && !hits(EN, /Collect resources/).length && !hits(IT, /Raccogli le risorse/).length, "Collect the files from outside…, one name");
ok(EN["fs.check"] === "Check the files" && !hits(EN, /Check files/).length, "Check the files, one name");
eq([EN["who.tab.where"], IT["who.tab.where"]], [EN["who.sect.where"], IT["who.sect.where"]], "Where you work / Dove lavori");
eq([EN["who.tab.where"], IT["who.tab.where"]], ["Where you work", "Dove lavori"], "…as E.D. decided");
eq([EN["doors.title"] + "…", IT["doors.title"] + "…"], [EN["doors.menu"], IT["doors.menu"]], "What do you want to do?, one name");
eq([EN["me.tool"], IT["me.tool"], EN["ms.title"]], ["Read with a mapping", "Leggi con una mappatura", "Mapping editor"], "two windows, two names");
// MICRO-PT120 (E.D., 25 Dec 2026, 11:24) · the small window mi.* takes the same name; its button and the menu entry stay
eq([EN["mi.title"], IT["mi.title"]], [EN["me.tool"], IT["me.tool"]], "the small window of File ▸ Import ▸ Table with a mapping… is «Read with a mapping» too");
ok(EN["mi.outLog"].startsWith("Read with a mapping:") && IT["mi.outLog"].startsWith("Leggi con una mappatura:"), "…and its line in the log");
eq([EN["mi.import"], IT["mi.import"], EN["impmap.menu"], IT["impmap.menu"]], ["Import", "Importa", "Table with a mapping…", "Tabella con mappatura…"], "…the gesture and the place stay");
eq(Object.keys(IT).filter((k) => k.startsWith("mi.") && k !== "mi.openInEditor" && /\bmapping\b/i.test(IT[k])), [], "…in Italian mi.* says «mappatura» (the editor of mapping, ms.*, keeps its name)");
eq([IT["mi.proposed"], IT["mi.chooseMapping"]], ["proposta", "Scegli la mappatura."], "…with the agreements");
ok(!hits(EN, /Import with a mapping/).length && !hits(IT, /Importa con un mapping/).length, "…the old name is gone");
// MICRO-PT120 · who.authorEdit in Italian names the real tab of Settings, with ▸ (done by PT118, held here)
eq(IT["who.authorEdit"], `Modifica in Impostazioni ▸ ${IT["settings.tab.identity"]}`, "who.authorEdit (it): Impostazioni ▸ Identità, the tab's own label");
ok(!/Identity|›/.test(IT["who.authorEdit"]), "…no English «Identity», no ›");
eq([EN["vw.tool.elevation"], IT["vw.tool.elevation"]], ["Height of a point", "Quota di un punto"], "the viewer's tool is not the survey's spot height");
const fill = (d) => (k, v = {}) => (d[k] ?? k).replace(/\{(\w+)\}/g, (_, n) => v[n] ?? `{${n}}`);
for (const [lang, d, o] of [["en", EN, IT], ["it", IT, EN]]) {
  const es = M.commandEntries({ platform: "web", t: fill(d), dicts: [d, o].map((x) => (k) => x[k]) });
  const top = (q) => M.searchCommands(es, q, 5).map((e) => e.id);
  ok(top("Reorder by the EM standard").includes("reorderProject") && top("Riordina secondo lo standard").includes("reorderProject"), `${lang}: F3 finds the old name of «Arrange the project's folders…»`);
  ok(top("Collect resources").includes("collect") && top("Raccogli le risorse").includes("collect"), `${lang}: F3 finds «Collect resources»`);
  ok(top("today").includes("doors") && top("oggi").includes("doors"), `${lang}: F3 finds «… today?»`);
}

// ── 9 · MICRO-PT135 p.3 (E.D., 27 Dec 2026, 08:22) · the placement's words: the gesture is
// «Metti in piano», the component «messa in piano»; «orizzontamento» / «raddrizza» nowhere in it
const placeKeys = (d) => Object.entries(d).filter(([k]) => /^(pm|gcp|mc\.place|mc\.field\.placement|pt13\d)\./.test(k));
eq(placeKeys(IT).filter(([, v]) => /orizzontament|raddrizz|livellament/i.test(v)).map(([k, v]) => `${k}: ${v}`), [], "it: no «orizzontamento» / «raddrizza» in the placement");
eq(hits(IT, /orizzontament|raddrizz/i), [], "it: …nor anywhere else in the dictionary");
eq([IT["pm.step.level"], IT["pm.comp.levelling"], IT["gcp.comp.levelling"], IT["mc.field.placement.levelling"]], ["Metti in piano", "Messa in piano", "Messa in piano", "messa in piano"], "it: the gesture «Metti in piano», the component «messa in piano», one pair everywhere");
ok(IT["pm.miss.levelling"] === "la messa in piano" && /manca \{c\}/.test(IT["pm.miss.single"]) && /mancano \{c\}/.test(IT["pm.miss.several"]), "it: «manca la messa in piano», «mancano …» (article and number agree)");
ok(!/\bstraighten/i.test(EN["pm.viewerButtonTitle"]) && /metti in piano/.test(IT["pm.viewerButtonTitle"]), "the viewer's «Place…» says the gesture by its name");
// ── 7 · the dead keys ───────────────────────────────────────────────────────
const DEAD = ["ninsp.lane", "win.defaultLayout", "win.doc", "win.table", "ws.studio", "ws.studioHint", "ws.acquisition",
  "ws.annotator", "ws.provenance", "inspect.origin.cloud", "conn.title"];
for (const code of LOCS) {
  const d = M.dictionaryOf(code);
  eq(DEAD.filter((k) => k in d), [], `${code}: the dead keys stay removed`);
}
// the sweep: the keys no source names, literally or through a composed `prefix.${…}`
const files = readdirSync(SRC, { recursive: true }).filter((f) => /\.ts$/.test(f) && !/i18n\.ts$/.test(f)).map((f) => readFileSync(`${SRC}${f}`, "utf8"));
const corpus = files.join("\n") + html;
const literal = new Set([...corpus.matchAll(/["'`]([a-zA-Z][\w-]*(?:\.[\w-]+)+)["'`]/g)].map((m) => m[1]));
const prefixes = [...new Set([...corpus.matchAll(/[`"']([a-zA-Z][\w.-]*\.)(?:\$\{|["'`]\s*\+)/g)].map((m) => m[1]))];
const plural = (k) => k.replace(/\.(one|other|few|many|two|zero)$/, "");
const unnamed = Object.keys(EN).filter((k) => !literal.has(k) && !literal.has(plural(k)) && !prefixes.some((p) => k.startsWith(p))
  && !/^cmds\.syn\./.test(k));
// MICRO-PT123 p.11 · «Ispettore» in Italian, the identity card's texts (`mc.*`) included:
// mc.left still said «nell'Inspector» after PT117 (check-ispettore caught it, this check did not)
eq(hits(IT, /\binspector\b/i), [], "no Italian value says «Inspector» (the window is «Ispettore»)");
ok(Object.entries(IT).filter(([k]) => k.startsWith("mc.")).length > 20, "the identity card's Italian texts are read (mc.*)");
ok(/nell'Ispettore\./.test(IT["mc.left"]), "mc.left: «la carta si corregge poi nell'Ispettore»");
console.log(`check-un-nome: ${unnamed.length} English keys no source names (literal or composed) — candidates, to look at one by one before removing:`);
console.log("  " + unnamed.slice(0, 40).join(" · ") + (unnamed.length > 40 ? ` · … (${unnamed.length - 40} more)` : ""));
console.log(`check-un-nome: ${checks} checks passed`);
