// MICRO-PT6 (E.D., 7 Dec 2026) · THE PATTERNS AS NODES, THE RELATIONS BETWEEN
// PATTERNS, THE SCALE «REGION», THE PROPOSED LIFE, THE DTC OF THE ARCHIVE —
// the rules, read in the sources (the page is measured by the bench of the
// report: s3Dgraphy/.claude/wip/reports/2026-12-07-pt6/scripts/probe.mjs).
//
//   node scripts/check-pattern-nodes.mjs
//
//   1 · the texts `pt6.*`, `fm.rel.*`, `fm.proposed.*`, `fm.legend.rel.*` only
//       in the LAB_TEXTS blocks, EN and IT both (the embargo of the pattern);
//   2 · the scale «region» first in every list of scales (s3Dgraphy
//       FUNCTIONAL_SCALES, node datamodel 1.6.62), with its words;
//   3 · the circles as nodes: a click selects, two in time open, the lasso,
//       the right click, out by a drag — and the hooks main.ts binds;
//   4 · the relations drawn by status (derived · declared · consolidated ·
//       conflict), the conflict among the warnings, the proposed life drawn
//       and accepted (one step);
//   5 · the Archive's DTC window keeps `chain` (its other tabs hidden), no
//       other graph window does;
//   6 · the synced datamodels carry the versions of s3Dgraphy.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const FE = new URL("..", import.meta.url).pathname;
const ROOT = path.resolve(FE, "..");
let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; };
const eq = (a, b, what) => { assert.deepEqual(a, b, `${what} — got ${JSON.stringify(a)}`); checks++; };
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

const main = read("frontend/src/main.ts");
const fm = read("frontend/src/functional-matrix.ts");
const ws = read("frontend/src/workspace.ts");
const i18n = read("frontend/src/i18n.ts");
const css = read("frontend/src/style.css");

// ── 1 · the texts, under embargo ─────────────────────────────────────────────
const labBlocks = [...i18n.matchAll(/^  \.\.\.\(LAB_TEXTS \? \{([\s\S]*?)\n  \} : \{\}\),/gm)].map((m) => m[1]);
const openI18n = i18n.replace(/^  \.\.\.\(LAB_TEXTS \? \{[\s\S]*?\n  \} : \{\}\),/gm, "");
const used = [...new Set([...`${main}\n${fm}`.matchAll(/["`]((?:pt6|fm\.rel|fm\.proposed|fm\.legend\.rel)\.[A-Za-z_.]+)["`]/g)].map((m) => m[1]))];
// the keys built with a template: fm.rel.st.<status>, fm.rel.kind.<kind>, fm.legend.rel.<status>
const built = ["derived", "declared", "consolidated", "conflict"].flatMap((s) => [`fm.rel.st.${s}`, `fm.legend.rel.${s}`])
  .concat(["order", "same_time", "succession", "contact"].map((k) => `fm.rel.kind.${k}`));
// MICRO-PT25 · a key said with `tn` is a FAMILY: its members `.one` / `.other`
const fams = new Set([...`${main}\n${fm}`.matchAll(/\btn\("([\w.]+)"/g)].map((m) => m[1]));
const keys = [...new Set([...used.filter((k) => !k.endsWith(".")), ...built, "fm.scale.region", "pt5.groupHowTo", "fm.issue.relation"]
  .flatMap((k) => (fams.has(k) ? [`${k}.one`, `${k}.other`] : [k])))];
ok(keys.length >= 35, `the PT6 texts (${keys.length})`);
eq(labBlocks.length >= 2, true, "two LAB_TEXTS blocks (EN, IT)");
for (const k of keys) {
  ok(labBlocks.slice(0, 2).every((b) => b.includes(`"${k}":`)), `«${k}» in the LAB blocks of EN and IT`);
  ok(!openI18n.includes(`"${k}":`), `«${k}» in no open dictionary (embargo)`);
}

// ── 2 · the scale «region» ───────────────────────────────────────────────────
for (const [file, re] of [["frontend/src/functional-matrix.ts", /FM_SCALES = \[([^\]]+)\]/],
                          ["frontend/src/functional-jar.ts", /export const SCALES = \[([^\]]+)\]/],
                          ["frontend/src/landscape-cube.ts", /LC_FSCALES: readonly LcFScale\[\] = \[([^\]]+)\]/]]) {
  const m = re.exec(read(file));
  // MICRO-PT10 · «settlement» between territory and complex (adjusted on purpose)
  eq(m && m[1].replace(/\s|"/g, "").split(","), ["region", "territory", "settlement", "complex", "building", "room", "component"],
     `${file}: the scales from «region», «settlement» between territory and complex (PT10)`);
}
ok(/RANK: Record<LcFScale, number> = \{ region: 0, territory: 1,/.test(read("frontend/src/landscape-cube.ts")), "the Cube's ranks follow its list (region 0)");
ok(/"fm\.scale\.region": "region"/.test(i18n) && /"fm\.scale\.region": "regione"/.test(i18n), "«region» / «regione» are words");

// ── 3 · the circles as nodes ─────────────────────────────────────────────────
// MICRO-PT36 · the circle is a hit of the scene (palimpsest-scene.ts `palPick`), no longer an SVG element (adjusted on purpose)
ok(/if \(top\.kind === "bubble"\) \{/.test(fm) && /DOUBLE_MS/.test(fm),
   "a click on a circle selects it; two in time open it (the double click by time)");
ok(/function armLasso\(/.test(fm) && /h\.create\?\.selectMany\?\.\(ids, add\)/.test(fm), "the lasso on the empty selects the circles, braces and members inside");
ok(/addEventListener\("contextmenu"/.test(fm) && /cr\.menu!\(id, ev\.clientX, ev\.clientY/.test(fm), "the right click on a pattern opens its menu");
ok(/if \(!to && holder\) h\.create\?\.unnest\?\.\(member, holder\)/.test(fm), "a circle dragged out of its pattern, onto no pattern, is taken out of it");
ok(/g\.title = g\.disabled \? t\("pt5\.groupHowTo"\)/.test(fm), "«Group into a pattern…» grey: its title says how to select");
for (const hook of ["selectMany:", "menu:", "unnest:", "acceptLife:"])
  ok(main.includes(`    ${hook} (`), `main.ts binds create.${hook.slice(0, -1)}`);
for (const cmd of ["pt6-group", "pt6-new", "pt6-fold", "pt6-into:", "pt6-out:"])
  ok(main.includes(`"${cmd}`) || main.includes(`\`${cmd}`), `the menu has «${cmd}»`);
ok(/ptMenuItems\(item, ids\[0\]\)/.test(main), "a pattern in the Matrix / Liquid Graph has «Put inside…» / «Take out of…» in its menu too");

// ── 4 · the relations and the proposed life ─────────────────────────────────
ok(/function relationsSvg\(/.test(fm) && /fm-rel-\$\{r\.status\}/.test(fm), "the relations drawn by status");
for (const st of ["derived", "declared", "consolidated", "conflict"])
  ok(css.includes(`.fm-rel-${st} .fm-rel-line`), `the style of a ${st} relation`);
ok(/functional:relation:\$\{x\.id\}/.test(fm), "a conflict is a warning of the functional rule («to verify»)");
ok(/function proposedBox\(/.test(fm) && css.includes(".fm-proposed-band"), "the proposed life: a dashed band in its lane");
ok(/data-fm-accept-life|dataset\.fmAcceptLife/.test(fm) && /function ptAcceptLife\(/.test(main) && /st\.batch\(\(\) => \{\n    st\.addEdge\(id, first, "has_first_epoch"\);/.test(main),
   "«Accept the proposed life» writes the epochs in one step");
ok(/data-pt6-proposed|dataset\.pt6Proposed/.test(main), "the creation dialog proposes the members' proposed life");

// ── 5 · the DTC of the Archive ───────────────────────────────────────────────
ok(/name: "chain", type: "graph", state: \{ mode: "dtc", chain: true \}/.test(ws), "the Archive's DTC window hides the other tabs");
ok(/export const ARCHIVE_DTC_WIN = "assets:chain";/.test(ws) && /state\["chain"\] !== undefined && w\.id !== ARCHIVE_DTC_WIN/.test(ws),
   "every other saved graph window loses `chain` (PT4), the Archive's keeps it");
ok(!/value: "chain"|"win\.chainType"/.test(main.match(/function typeMenuEntries[\s\S]{0,2000}/)?.[0] ?? ""), "no «Chain» entry back in the type menu");

// ── 6 · the synced datamodels ────────────────────────────────────────────────
const nodes = JSON.parse(read("frontend/src/assets/s3Dgraphy_node_datamodel.json"));
const conns = JSON.parse(read("frontend/src/assets/s3Dgraphy_connections_datamodel.json"));
ok(nodes.s3Dgraphy_data_model_version.localeCompare("1.6.62", "en", { numeric: true }) >= 0, `node datamodel ≥ 1.6.62 (${nodes.s3Dgraphy_data_model_version})`);
ok(conns.s3Dgraphy_connections_model_version.localeCompare("1.6.63", "en", { numeric: true }) >= 0, `connections ≥ 1.6.63 (${conns.s3Dgraphy_connections_model_version})`);
const scale = nodes.group_nodes.GroupNode.subtypes.FunctionalUnitNodeGroup.properties.scale;
eq(Object.keys(scale.values)[0], "region", "the synced scale vocabulary starts with «region»");

console.log(`check-pattern-nodes: ${checks} checks passed`);
