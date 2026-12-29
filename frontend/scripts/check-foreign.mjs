// MICRO-PT144 (E.D., 28 Dec 2026) · nothing is lost (MICRO-EXT1, EXT2): a file
// written with an extension EMStudio does not have is read and written back as
// it was — container.ts (top-level keys, members that are not graphs, the
// presentation and vocabularies nobody here reads, `set_aside`) and crdt.ts
// (the unknown keys of a node through a merge, an edge's `extra`, never over a
// key of the format). Parity with s3Dgraphy `tests/fixtures/foreign/` (copied
// to testdata/foreign/): `unknown`, `round_trip`, the four `ops` cases in both
// orders. Plus the one sentence of the opening and the export summary.
//
//   node scripts/check-foreign.mjs
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { repoFile } from "./esito.mjs";
import { bench } from "./page-bench.mjs";

// i18n sets the page's direction when the language changes: a stand-in root
globalThis.document ??= { documentElement: { setAttribute() {}, removeAttribute() {}, style: {}, dir: "", lang: "" },
  querySelectorAll: () => [], querySelector: () => null, getElementById: () => null, addEventListener() {} };
const SRC = new URL("../src/", import.meta.url).pathname;
const b = await esbuild.build({ stdin: { contents:
  `export { parseContainer, buildContainer } from "./container";
   export { applyOps } from "./crdt";
   export * from "./foreign";
   export { setLocale } from "./i18n";`,
  resolveDir: SRC, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent",
  loader: { ".json": "json", ".svg": "text", ".png": "dataurl", ".css": "text" },
  define: { __EM_LAB__: "false" } });
const F = await import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));

const simx = JSON.parse(readFileSync(repoFile(new URL("../testdata/foreign/simx.em.json", import.meta.url)), "utf8"));
const parity = JSON.parse(readFileSync(repoFile(new URL("../testdata/foreign/parity.json", import.meta.url)), "utf8"));

let checks = 0;
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`); checks++; };
const clone = (v) => JSON.parse(JSON.stringify(v));
const sortKeys = (v) => Array.isArray(v) ? v.map(sortKeys)
  : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v;

// ── 1 · what a reader without the extension counts ─────────────────────────
F.setLocale?.("en");
const parsed = F.parseContainer(clone(simx));
const u = parsed.unknown;
eq(sortKeys(u.nodes), sortKeys(parity.unknown.nodes), "unknown node types");
eq(sortKeys(u.edges), sortKeys(parity.unknown.edges), "unknown edge types");
eq([...u.sections].sort(), [...parity.unknown.sections].sort(), "unknown sections");
// one warning, the library's words with EMStudio in s3Dgraphy's place
const said = parsed.warnings.filter((w) => w.includes("does not know"));
eq(said.length, 1, "one sentence at the opening");
assert.ok(said[0].startsWith("this file holds content this EMStudio does not know: 1 node of type 'pluginX:Simulation', 2 nodes of type 'simx:simulation'"), said[0]); checks++;
assert.ok(said[0].includes("The 'simx:' types were written with the extension https://example.org/em-profiles/simx 0.3.0, not installed here"), said[0]); checks++;
eq(parsed.warnings.some((w) => /not a graph; skipped/.test(w)), false, "a member that is not a graph is not skipped");

// ── 2 · read and saved: the document as it was ─────────────────────────────
const graphs = parsed.members.map((m) => ({ id: m.id, doc: clone(m.doc) }));
const out = F.buildContainer({ graphs, activeGraphId: parsed.activeGraphId,
  presentation: parsed.presentation, vocabularies: null, kept: parsed.kept });
const strip = (d) => {
  const x = clone(d);
  for (const k of ["generator", "datamodel_versions", "ontology_versions", "schema_version", "last_editor", "version"])
    delete x.header?.[k];
  delete x.layout; delete x.version;
  return sortKeys(x);
};
const want = strip(parity.round_trip), got = strip(out);
for (const k of new Set([...Object.keys(want), ...Object.keys(got)])) {
  if (k === "graphs") continue;
  eq(got[k], want[k], `round trip · ${k}`);
}
for (const gid of new Set([...Object.keys(want.graphs), ...Object.keys(got.graphs)])) {
  const g = got.graphs[gid], w = want.graphs[gid];
  if (!w || !g || Array.isArray(w) || typeof w !== "object") { eq(g, w, `round trip · graphs.${gid}`); continue; }
  for (const k of new Set([...Object.keys(w), ...Object.keys(g)])) {
    if (k !== "nodes") { eq(g[k], w[k], `round trip · graphs.${gid}.${k}`); continue; }
    // the reading of s3Dgraphy adds the class label of a US and `data.lang`;
    // EMStudio keeps the node as written: compared on the written keys
    const byId = Object.fromEntries((g.nodes ?? []).map((n) => [n.id, n]));
    for (const n of w.nodes) {
      const mine = clone(byId[n.id] ?? null);
      eq(!!mine, true, `round trip · graphs.${gid} node ${n.id} kept`);
      if (mine?.data) delete mine.data.lang;
      const theirs = clone(n);
      if (theirs.data) delete theirs.data.lang;
      eq(sortKeys(mine), sortKeys(theirs), `round trip · graphs.${gid} node ${n.id}`);
    }
    eq((g.nodes ?? []).length, w.nodes.length, `round trip · graphs.${gid} node count`);
  }
}
// what is set aside travels too (EXT2): a file with a `set_aside` section
const aside = { ...clone(simx), set_aside: { G1: { nodes: [{ id: "x", node_type: "US" }], edges: [{ id: "e9", source: "a", target: "b", edge_type: "is_after" }] } } };
const pa = F.parseContainer(aside);
const oa = F.buildContainer({ graphs: pa.members.map((m) => ({ id: m.id, doc: clone(m.doc) })), activeGraphId: pa.activeGraphId,
  presentation: pa.presentation, vocabularies: null, kept: pa.kept });
eq(oa.set_aside, aside.set_aside, "set_aside written back as it was");
const one = pa.warnings.filter((w) => w.includes("does not know") || w.includes("set aside"));
eq(one.length, 1, "one warning at the opening, set_aside included");
assert.ok(one[0].includes("this file keeps 1 node, 1 edge set aside, outside its graphs"), one[0]); checks++;
// a plain file is quiet
const plain = F.parseContainer(JSON.parse(readFileSync(repoFile(new URL("../testdata/TempluMare.em.json", import.meta.url)), "utf8")));
eq(plain.warnings.filter((w) => w.includes("does not know") || w.includes("set aside")), [], "TempluMare: nothing unknown");

// ── 3 · the operations of a room ───────────────────────────────────────────
const norm = (s) => sortKeys({ nodes: [...(s.nodes ?? [])].sort((a, b) => String(a.id).localeCompare(String(b.id))),
                               edges: [...(s.edges ?? [])].sort((a, b) => String(a.id).localeCompare(String(b.id))) });
for (const c of parity.ops) {
  for (const order of ["forward", "reversed"]) {
    const sec = clone(c.before);
    const ops = clone(order === "forward" ? c.ops : [...c.ops].reverse());
    F.applyOps(sec, ops);
    eq(norm(sec), norm(c.after), `ops · ${c.name} (${order})`);
  }
}

// ── 4 · the export summary: a loss, a choice, what is set aside ────────────
const rep = { format: "RDF", not_carried: { nodes: { "simx:simulation": 2 }, edges: { "simx:follows": 1 } },
  without_type: { nodes: {}, edges: {} }, by_choice: { working_notes: 3 }, set_aside: { nodes: 1 } };
eq(F.exportReportSentences(rep, "Turtle"), [
  "Not carried by Turtle: 2 nodes of type 'simx:simulation', 1 edge of type 'simx:follows'.",
  "Left out by choice, not lost: 3 working notes.",
  "Set aside in the em.json, in no export: 1 node."], "export summary (en)");
F.setLocale?.("it");
eq(F.exportReportSentences(rep, "Turtle"), [
  "Non portato da Turtle: 2 nodi di tipo 'simx:simulation', 1 arco di tipo 'simx:follows'.",
  "Lasciati fuori per scelta, non persi: 3 note di lavoro.",
  "Messi da parte nell'em.json, in nessuna esportazione: 1 nodo."], "export summary (it)");
eq(F.exportReportSentences({ format: "RDF", not_carried: { nodes: {}, edges: {} }, by_choice: {}, set_aside: {} }), [], "nothing to say");
eq(F.readExportReport("{bad"), null, "an unreadable header is no report");

// ── 5 · the page: simx opened, one warning, saved (⌘S → the download) ─────
// nothing of the file missing from what EMStudio writes (its own additions —
// the graph's root, study and paradata, a code, the layout — are not losses)
let pageSaid = "the page: not looked at";
const B = await bench("foreign", { only: "the page (open simx, save, compare)" });
if (B) {
  const page = await (await B.browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })).newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
  await page.addInitScript(() => {
    localStorage.clear(); localStorage.setItem("emstudio.locale", "it");
    window.__toasts = [];
    document.addEventListener("DOMContentLoaded", () => new MutationObserver((recs) => {
      const el = document.getElementById("toast");
      for (const r of recs) if (el && (r.target === el || el.contains(r.target)))
        for (const n of r.addedNodes) if (n.textContent?.trim()) window.__toasts.push(n.textContent);
    }).observe(document.body, { subtree: true, childList: true }));
  });
  await page.goto(B.url);
  await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });
  await page.evaluate((d) => window.__EM_DRAG__.openAt(d, "/tmp/simx.em.json"), clone(simx));
  // the file's graphs in the Outliner (the canvas of a study of six nodes may hold
  // fewer than two drawn: the unknown types are not the Matrix's)
  await page.waitForFunction(() => /non conosce/.test(document.getElementById("notices")?.textContent ?? ""), null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const toasts = await page.evaluate(() => window.__toasts);
  // MICRO-PT148 p.5 · the warning is a notice that stays, no longer a toast
  const notices = await page.evaluate(() => [...document.querySelectorAll("#notices .notice")].map((x) => x.textContent));
  eq(notices.filter((x) => x.includes("non conosce")).length, 1, "the page: one warning at the opening");
  // MICRO-PT149 · in the language of the interface, as the rest of the warning
  eq(notices.some((x) => /non conosce.*schema di colori attivo «simx:stress» non è nel file; non usato, conservato/s.test(x)), true, "the page: the kept scheme said in the same warning, in Italian");
  eq(notices.some((x) => /colour scheme|not used, kept/.test(x)), false, "the page: …and nothing of it in English");
  eq(toasts.some((x) => /non conosce|non usato, conservato/.test(x)), false, "the page: …and not in a toast too");
  const dl = page.waitForEvent("download", { timeout: 20000 });
  await page.keyboard.press("Meta+s");
  const saved = JSON.parse(readFileSync(await (await dl).path(), "utf8"));
  const lost = [];
  const walk = (mine, theirs, at) => {
    if (typeof theirs === "number" && mine === theirs) return;
    if (Array.isArray(theirs) && theirs.every((x) => x && typeof x === "object" && "id" in x)) {
      const byId = new Map((Array.isArray(mine) ? mine : []).map((x) => [x?.id, x]));
      for (const x of theirs) byId.has(x.id) ? walk(byId.get(x.id), x, `${at}[${x.id}]`) : lost.push(`${at}[${x.id}]`);
      return;
    }
    if (theirs && typeof theirs === "object") {
      if (!mine || typeof mine !== "object") { lost.push(at); return; }
      for (const k of Object.keys(theirs)) k in mine ? walk(mine[k], theirs[k], `${at}.${k}`) : lost.push(`${at}.${k}`);
      return;
    }
    if (JSON.stringify(mine) !== JSON.stringify(theirs)) lost.push(`${at} (${JSON.stringify(theirs)} → ${JSON.stringify(mine)})`);
  };
  const want = clone(simx);
  for (const k of ["generator", "datamodel_versions", "ontology_versions", "schema_version", "version"]) delete want.header[k];
  walk(saved, want, "");
  eq(lost, [], "the page: nothing of simx lost in the saved file");
  eq(errors, [], "the page: no error");
  await B.close();
  pageSaid = "the page: opened, one warning, saved, nothing lost";
}

console.log(`foreign: ${checks} checks passed (unknown ${Object.keys(u.nodes).length}+${Object.keys(u.edges).length} types, ` +
  `${u.sections.length} sections, round trip, ${parity.ops.length} op cases × 2 orders = s3Dgraphy; ${pageSaid})`);
