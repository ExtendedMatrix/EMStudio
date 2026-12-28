// MICRO-PT144 (E.D., 28 Dec 2026) · a value between two limits: src/value-range.ts
// against s3Dgraphy's `value_range` (MICRO-COL10) on the same properties — the
// text of a range in Italian and English, with and without its unit, the value a
// reader shows, the five warnings with their sentences; and what the page writes
// (a range in place of the value, a value in place of the range), the mirror
// of the description that must not fill `data.value`, and the readers that show
// it (one function: `displayValue`).
//
//   node scripts/check-value-range.mjs
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { part } from "./esito.mjs";

const SRC = new URL("../src/", import.meta.url).pathname;
const b = await esbuild.build({ stdin: { contents: `export * from "./value-range"; export { mirrorExempt, alignPropertyAtBirth } from "./property-value";`,
  resolveDir: SRC, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", loader: { ".json": "json" } });
const V = await import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));

let checks = 0;
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); checks++; };

const P = (id, data, extra = {}) => ({ id, node_type: "property", name: extra.name ?? id, description: extra.description ?? "", data });
const props = [
  P("h", { property_type: "height", range: { min: 2.7, max: 3.2 }, unit: "m" }),
  P("lo", { property_type: "height", range: { min: 2.7 }, unit: "m" }),
  P("hi", { property_type: "height", range: { max: 3.2 }, unit: "m" }),
  P("neg", { property_type: "elevation_max_absolute", range: { min: -3.2, max: -2.7 }, unit: "m" }),
  P("int", { property_type: "width", range: { min: 2, max: 3 }, unit: "m" }),
  P("cm", { property_type: "width", range: { min: 270, max: 320 }, unit: "cm" }),
  P("dec3", { property_type: "width", range: { min: 0.125, max: 0.5 }, unit: "m" }),
  P("same", { property_type: "width", range: { min: 3, max: 3 }, unit: "m" }),
  P("nounit", { property_type: "count", range: { min: 10, max: 12 } }),
  P("year", { property_type: "absolute_time_start", range: { min: 380, max: 410 } }),
  P("empty", { property_type: "height", range: {} }),
  P("nan", { property_type: "height", range: { min: "due", max: 3.2 }, unit: "m" }),
  P("rev", { property_type: "height", range: { min: 3.2, max: 2.7 }, unit: "m" }),
  P("both", { property_type: "height", range: { min: 2.7, max: 3.2 }, unit: "m", value: "3" }),
  P("bad", { property_type: "height", range: { min: 2.7, max: 3.2 }, unit: "m", value: "4" }),
  P("badcm", { property_type: "height", range: { min: 2.7, max: 3.2 }, unit: "m", value: "250 cm" }),
  P("okcm", { property_type: "height", range: { min: 2.7, max: 3.2 }, unit: "m", value: "300 cm" }),
  P("mirror", { property_type: "height", range: { min: 2.7, max: 3.2 }, unit: "m", value: "as it was laid" }, { description: "as it was laid" }),
  P("mtext", { property_type: "height", range: { min: 2.7, max: 3.2 }, unit: "m", value: "2,70–3,20 m" }),
  P("measure", { property_type: "height", range: { min: 1.5, max: 2 }, measure: { value_unit: "m" } }),
  P("plain", { property_type: "height", value: "3.10", unit: "m" }),
];
const owner = { id: "VSF1", node_type: "VSF", name: "Soffitto", data: {} };
const graph = { nodes: [owner, ...props], edges: props.map((p) => ({ id: `e_${p.id}`, source: "VSF1", target: p.id, edge_type: "has_property" })) };

const mine = {};
for (const p of props) {
  const r = V.rangeOf(p), u = V.rangeUnit(p);
  mine[p.id] = {
    range: r, unit: u,
    text: ["it", "en"].flatMap((lang) => [true, false].map((s) => V.rangeText(r, u, lang, s))),
    shown: [V.shownValue(p, "it", true), V.shownValue(p, "en", false)],
    own: V.ownValue(p),
    problems: V.rangeProblems(p).map((x) => [x.rule, x.it, x.en]),
  };
}
const warnings = V.rangeWarnings(graph).map((w) => [w.rule, w.id, w.owner, w.message, w.message_en]);

// ── the library on the same properties ──────────────────────────────────────
const S3D = new URL("../../../s3Dgraphy/", import.meta.url).pathname;
const PY = `${S3D}.venv/bin/python`;
if (!existsSync(PY) || !existsSync(`${S3D}src/s3dgraphy/value_range.py`)) part("venv", "the comparison with s3Dgraphy's value_range");
else {
  const out = JSON.parse(execFileSync(PY, ["-c", `
import json, sys
from s3dgraphy import api
from s3dgraphy import value_range as V
doc = json.loads(sys.stdin.read())
g, _ = api.load_emjson({"header": {"format": "em.json", "version": "1.0"}, "graphs": {"g": {"graph_id": "g", "name": "g", **doc}}})
res = {}
for n in doc["nodes"]:
    if n["node_type"] != "property":
        continue
    p = g.find_node_by_id(n["id"])
    r, u = V.range_of(p), V.range_unit(p)
    res[n["id"]] = {"range": r, "unit": u,
        "text": [V.range_text(r, u, lang=l, show_unit=s) for l in ("it", "en") for s in (True, False)],
        "shown": [V.shown_value(p, lang="it", unit=True), V.shown_value(p, lang="en", unit=False)],
        "own": V.own_value(p),
        "problems": [list(x) for x in V.problems_of(p)]}
w = [[x["rule"], x["id"], x["owner"], x["message"], x["message_en"]] for x in V.range_warnings(g)]
print(json.dumps({"props": res, "warnings": w}))`], { input: JSON.stringify(graph), env: { ...process.env, PYTHONPATH: `${S3D}src` }, maxBuffer: 1 << 26 }).toString().trim().split("\n").pop());
  for (const p of props) for (const k of Object.keys(out.props[p.id])) eq(mine[p.id][k], out.props[p.id][k], `${p.id} · ${k} = s3Dgraphy`);
  eq(warnings, out.warnings, "the warnings of the graph = s3Dgraphy");
}

// ── what the page shows and writes ──────────────────────────────────────────
const h = props[0];
eq(V.displayValue(h, "it", true), "2,70–3,20 m", "a range is shown as the library's text, never as empty");
eq(V.displayValue(props.find((p) => p.id === "plain")), "3.10", "a value without a range: as it is");
eq(V.displayValue({ id: "d", node_type: "property", name: "x", description: "a text", data: {} }), "a text", "…a description alone: the description");
eq(V.mirrorExempt(h), true, "a property with a range does not mirror its description into data.value");
{
  const born = { ...props.find((p) => p.id === "lo"), description: "the height of the vault", data: { ...props.find((p) => p.id === "lo").data } };
  V.alignPropertyAtBirth(born);
  eq(born.data.value, undefined, "born with a range and a description: no value is invented");
}
{
  const p = P("w", { property_type: "height", value: "3", unit: "m" }, { description: "3" });
  const patch = V.rangePatch(p, 2.7, null, "m");
  eq([patch.data.range, "value" in patch.data, patch.description], [{ min: 2.7 }, false, ""], "a range written: the value goes, and the description that mirrored it");
  eq(V.rangePatch(p, null, null), null, "a range needs one limit at least");
  eq("range" in V.withoutRange({ range: { min: 1 }, value: "2" }), false, "a value written: the range goes");
}
console.log(`value-range: ${checks} checks passed`);
