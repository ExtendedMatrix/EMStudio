// MICRO-PT132 · parity of src/space-admission.ts with s3Dgraphy COL1 (the 58 shared cases).
//   node scripts/check-space-admission.mjs
import * as esbuild from "esbuild"; import fs from "node:fs";
import { skip } from "./esito.mjs";
const SRC = new URL("../src/", import.meta.url).pathname;
const b = await esbuild.build({ stdin: { contents: `export * from "./space-admission";`, resolveDir: SRC, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent" });
const M = await import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
if (!fs.existsSync(new URL("../../../s3Dgraphy/tests/fixtures/space-admission-parity.json", import.meta.url))) skip("venv", "the shared cases, which are s3Dgraphy's");
const F = JSON.parse(fs.readFileSync(new URL("../../../s3Dgraphy/tests/fixtures/space-admission-parity.json", import.meta.url),"utf8"));
let bad=0;
for (const c of F.cases) {
  const [gid, g] = Object.entries(c.graph.graphs)[0];
  const tr = c.ask.transform ? { origins: Object.fromEntries(["scale","levelling","orientation","position"].map(k=>[k, c.ask.transform[k+"_origin"] ?? null])) } : null;
  const a = M.spaceAdmission(g, { modelId: c.ask.model ?? null, transform: tr, graphId: gid });
  const got = { verdict:a.verdict, system:a.system, state:a.state, placement:a.placement, missing:a.missing.map(m=>[m.component,m.origin]), signals:a.signals.map(s=>s.code), transform_id: c.ask.transform ? "new" : a.transform_id };
  const e = c.expect;
  const exp = { verdict:e.verdict, system:e.system, state:e.state, placement:e.placement, missing:e.missing, signals:(e.signals||[]).map(s=>typeof s==="string"?s:s.code), transform_id:e.transform_id };
  if (JSON.stringify(got)!==JSON.stringify(exp)) { bad++; console.log(c.name, JSON.stringify(got), JSON.stringify(exp)); }
}
console.log(`check-space-admission: ${F.cases.length} shared cases, ${bad} different`); process.exit(bad ? 1 : 0);
