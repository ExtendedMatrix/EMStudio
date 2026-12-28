// MICRO-PT130 · parity of src/proxy-measures.ts with s3Dgraphy MIS1/MIS2
// (geometry.proxy_recipe: measure_conflicts, measure_cycle,
// proxy_measure_cycles, proxy_recipe, proxy_measure_changes) on the shared
// cases of s3Dgraphy/tests/fixtures/proxy-measures-parity.json; then the
// proposals of the page (unitMeasures, measureSourceOf) on the same graphs.
//   node scripts/check-proxy-measures.mjs
import * as esbuild from "esbuild"; import fs from "node:fs";
import { skip } from "./esito.mjs";
const SRC = new URL("../src/", import.meta.url).pathname;
const b = await esbuild.build({ stdin: { contents: `export * from "./proxy-measures"; export { ancestorsOf } from "./rules";`, resolveDir: SRC, loader: "ts" },
  bundle: true, format: "esm", write: false, logLevel: "silent", platform: "neutral", mainFields: ["module", "main"],
  define: { __EM_LAB__: "false" }, loader: { ".json": "json", ".svg": "text", ".css": "text", ".png": "dataurl" } });
globalThis.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.navigator ??= { language: "en" };
const M = await import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
const isA = (t, cls) => M.ancestorsOf(t).includes(cls);
if (!fs.existsSync(new URL("../../../s3Dgraphy/tests/fixtures/proxy-measures-parity.json", import.meta.url))) skip("venv", "the shared cases, which are s3Dgraphy's");
const F = JSON.parse(fs.readFileSync(new URL("../../../s3Dgraphy/tests/fixtures/proxy-measures-parity.json", import.meta.url), "utf8"));
let bad = 0, n = 0;
const norm = (v) => JSON.parse(JSON.stringify(v, (k, x) => (typeof x === "number" && Number.isInteger(x) ? x + 0 : x)));
for (const c of F.cases) {
  n++;
  const g = c.graph.graph ?? Object.values(c.graph.graphs)[0];
  const a = c.args ?? {};
  let got;
  if (c.ask === "measure_conflicts" || c.ask === "proxy_measure_conflicts") got = M.measureConflicts(g, a.unit_id, a.measures, isA);
  else if (c.ask === "measure_cycle") got = M.measureCycle(g, a.unit_id, a.start_id, isA);
  else if (c.ask === "proxy_measure_cycles") got = M.proxyMeasureCycles(g, isA);
  else if (c.ask === "proxy_recipe") got = M.proxyRecipe(g, a.unit_id, isA);
  else if (c.ask === "proxy_measure_changes") got = M.proxyMeasureChanges(g, a.unit_id ?? null, isA);
  else { console.log(`  ? ${c.name}: ask ${c.ask} unknown`); bad++; continue; }
  const same = JSON.stringify(norm(got)) === JSON.stringify(norm(c.expect));
  if (!same) { bad++; console.log(`  ✗ ${c.name}\n    got    ${JSON.stringify(got)}\n    expect ${JSON.stringify(c.expect)}`); }
  else console.log(`  ✓ ${c.name}`);
}
// the proposals: the measures the unit has, each with its source
let extra = 0;
const ok = (cond, what) => { if (!cond) { bad++; console.log(`  ✗ ${what}`); } else { extra++; console.log(`  ✓ ${what}`); } };
{
  const c = F.cases.find((x) => x.ask === "proxy_recipe" && x.expect?.measures?.thickness);
  const g = c.graph.graph ?? Object.values(c.graph.graphs)[0];
  const ms = M.unitMeasures(g, c.args.unit_id, isA);
  const th = ms.find((m) => m.quale === "thickness");
  ok(th && th.value === 60 && th.unit === "cm", "unitMeasures: the unit's thickness, 60 cm");
  ok(th && th.source.kind === "author", `unitMeasures: its source said (${th?.source.kind} ${th?.source.names.join(", ")})`);
  ok(M.proxyParameterKeys().join() === "head_reading,pivot,view_side,offset,height,thickness,depth", "the keys of proxy_construction from the datamodel");
  ok(M.qualeUnits("thickness").join() === "mm,cm,m", "the units of thickness from the qualia");
  ok(M.sameMeasure(60, "cm", "0,60 m", null) && !M.sameMeasure(60, "cm", 0.55, "m"), "60 cm are «0,60 m», not 0.55 m");
}
console.log(`check-proxy-measures: ${n} shared cases + ${extra} proposals, ${bad} different`);
process.exit(bad ? 1 : 0);
