// MICRO-PT7 · the representation of a pattern in space (`src/pattern-representation.ts`
// and its wiring), pure and on the sources:
//   1. the rules come from s3Dgraphy's visual rules (1.6.53), no number of them cabled;
//   2. the form by the share: members · volume · areal · point, the hysteresis
//      both ways, nothing measurable = point; the members' fade;
//   3. the nesting top-down: a pattern drawn stands for its sub-patterns, a
//      pattern read lets them be measured, a declared point alone is a point,
//      a network reached twice is decided once;
//   4. the WKT of a declared one: POINT / POINT Z / POLYGON / MULTIPOLYGON read,
//      the CRS out of its IRI; written back closed;
//   5. the sources: the Space option, the overlay section only in the lab, the
//      texts only in the LAB blocks EN + IT, the bridge route, the onTool arm,
//      the word «proxy» never used for the representation in the texts.
//
//   node scripts/check-pattern-representation.mjs
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = new URL("../src/", import.meta.url).pathname;
const bundle = await esbuild.build({ stdin: { contents: `export * from "./pattern-representation";`, resolveDir: SRC, loader: "ts" },
  bundle: true, format: "esm", write: false, loader: { ".json": "json" } });
const M = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

// 1 · the rules
const rules = JSON.parse(read("../src/assets/em_visual_rules.json"));
const rep = rules.node_styles.FunctionalUnitNodeGroup.pattern.representation;
const R = M.repRules();
ok(rules.version >= "1.6.53", `visual rules 1.6.53 or later (${rules.version})`);
ok(R.volumeFrom === rep.volume_from && R.arealFrom === rep.areal_from && R.pointFrom === rep.point_from, "the thresholds are the rules'");
ok(R.hysteresis === rep.hysteresis && R.membersMin === rep.members_min_opacity, "hysteresis and the members' minimum are the rules'");
ok(R.point.icon === "FunctionalUnitNodeGroup" && R.declaredStyle === "dashed", "the point's icon is the pattern's, a declared one dashed");
const src = read("../src/pattern-representation.ts");
ok(!/=\s*0\.25\b(?![^\n]*num\()/.test(src.replace(/num\([^)]*\)/g, "")), "no threshold cabled outside the defaults of num()");

// 2 · the form by the share
ok(M.repFormFor(0.6) === "members", "a pattern filling the view: its members are read");
ok(M.repFormFor(0.2) === "volume" && M.repFormFor(0.05) === "areal" && M.repFormFor(0.01) === "point", "volume, areal, point as it shrinks");
ok(M.repFormFor(null) === "point", "nothing measurable: a point");
const under = R.arealFrom * (1 - R.hysteresis / 2), over = R.arealFrom * (1 + R.hysteresis / 2);
ok(M.repFormFor(under) === "areal" && M.repFormFor(under, "volume") === "volume", "just under a threshold the drawn form holds (hysteresis)");
ok(M.repFormFor(over) === "volume" && M.repFormFor(over, "areal") === "areal", "…and just over it, coming back");
ok(M.repFormFor(R.arealFrom * (1 - 2 * R.hysteresis), "volume") === "areal", "past the hysteresis the form changes");
ok(M.repMembersOpacity(0.5) === 1 && M.repMembersOpacity(R.arealFrom / 2) === 0, "the members whole when read, gone under the areal");
ok(Math.abs(M.repMembersOpacity(R.arealFrom) - R.membersMin) < 1e-9, "at the areal's threshold the members' minimum");
ok(M.repMembersOpacity((R.volumeFrom + R.arealFrom) / 2) > R.membersMin && M.repMembersOpacity((R.volumeFrom + R.arealFrom) / 2) < 1, "between, a fade");

// 3 · the nesting (Province ⊃ City ⊃ Temple ⊃ rooms)
const node = (id, share, children = [], pointOnly = false) => [id, { id, share, children, pointOnly }];
{
  const near = new Map([node("PROV", 1e9, ["CITY"]), node("CITY", 1e9, ["TEMPLE"], false), node("TEMPLE", 0.6, ["R1", "R2"]), node("R1", 0.3), node("R2", 0.15)]);
  const c = M.repChoose(near, ["PROV"]);
  ok(!c.has("PROV") && !c.has("CITY") && !c.has("TEMPLE"), "near the temple: province, city, temple are read");
  ok(!c.has("R1") && c.get("R2") === "volume", "…a room at 0.3 read, a room at 0.15 a volume");
  const mid = new Map([node("PROV", 1e9, ["CITY"]), node("CITY", 0.5, ["TEMPLE"]), node("TEMPLE", 0.05, ["R1", "R2"]), node("R1", 0.02), node("R2", 0.02)]);
  const c2 = M.repChoose(mid, ["PROV"]);
  ok(c2.get("TEMPLE") === "areal" && !c2.has("R1") && !c2.has("R2"), "farther: the temple an areal, standing for its rooms");
  const far = new Map([node("PROV", 0.5, ["CITY"]), node("CITY", 0.01, ["TEMPLE"]), node("TEMPLE", 0.002, [])]);
  const c3 = M.repChoose(far, ["PROV"]);
  ok(c3.get("CITY") === "point" && !c3.has("TEMPLE"), "from afar: the city a point, the temple inside it");
  // a declared point (the City) over the temple: never the temple's volume, a point after the temple's point
  const dp = (id, share, children) => [id, { id, share, children, declaredPoint: true }];
  const cityNear = M.repChoose(new Map([dp("CITY", 0.2, ["TEMPLE"]), node("TEMPLE", 0.2)]), ["CITY"]);
  ok(!cityNear.has("CITY") && cityNear.get("TEMPLE") === "volume", "a declared point never takes its sub-pattern's volume");
  const cityMid = M.repChoose(new Map([dp("CITY", R.pointFrom * 0.8, ["TEMPLE"]), node("TEMPLE", R.pointFrom * 0.8)]), ["CITY"]);
  ok(!cityMid.has("CITY") && cityMid.get("TEMPLE") === "point", "the temple a point first");
  const cityFar = M.repChoose(new Map([dp("CITY", R.point.declaredFrom * 0.8, ["TEMPLE"]), node("TEMPLE", R.point.declaredFrom * 0.8)]), ["CITY"]);
  ok(cityFar.get("CITY") === "point" && !cityFar.has("TEMPLE"), "…then the city a point, standing for the temple");
  ok(R.point.declaredFrom === rep.point.declared_point_from && R.point.declaredFrom < R.pointFrom, "declared_point_from is the rules', under point_from");
  // a declared areal (the Province): never a volume — an areal where a volume would be, read nearer
  const da = (id, share, children = []) => [id, { id, share, children, declaredAreal: true }];
  ok(M.repChoose(new Map([da("PROV", (R.volumeFrom + R.arealFrom) / 2)]), ["PROV"]).get("PROV") === "areal", "a declared areal never a volume: an areal");
  ok(!M.repChoose(new Map([da("PROV", R.volumeFrom * 1.5)]), ["PROV"]).has("PROV"), "…near, its members are read");
  ok(M.repChoose(new Map([da("PROV", R.volumeFrom * 1.05)]), ["PROV"], new Map([["PROV", "areal"]])).get("PROV") === "areal", "…with the volume's hysteresis");
  ok(M.repChoose(new Map([da("PROV", R.pointFrom * 0.5)]), ["PROV"]).get("PROV") === "point", "…from afar a point");
  const lone = new Map([node("CITY", null, [], true)]);
  ok(M.repChoose(lone, ["CITY"]).get("CITY") === "point", "a declared point with nothing under it: always a point");
  const empty = new Map([node("P", null, ["Q"]), node("Q", 0.05)]);
  const c4 = M.repChoose(empty, ["P"]);
  ok(!c4.has("P") && c4.get("Q") === "areal", "a pattern with nothing to draw passes the turn to its children");
  const net = new Map([node("A", 0.5, ["S"]), node("B", 0.5, ["S"]), node("S", 0.05)]);
  const c5 = M.repChoose(net, ["A", "B"]);
  ok(c5.get("S") === "areal" && c5.size === 1, "a network: a shared sub-pattern decided once");
  const prev = new Map([["T", "volume"]]);
  ok(M.repChoose(new Map([node("T", under)]), ["T"], prev).get("T") === "volume", "the choice keeps the hysteresis of the form drawn");
}

// 4 · the WKT
{
  const p = M.parseWkt("<http://www.opengis.net/def/crs/EPSG/0/3844> POINT (327372.5 448682.6)");
  ok(p && p.crs === "EPSG:3844" && p.point[0] === 327372.5 && p.point.length === 2, "a POINT and its CRS");
  const pz = M.parseWkt("<http://www.opengis.net/def/crs/EPSG/0/3844> POINT Z (1 2 3)");
  ok(pz && pz.point.length === 3 && pz.point[2] === 3, "a POINT Z");
  const poly = M.parseWkt("<http://www.opengis.net/def/crs/EPSG/0/3844> POLYGON ((0 0, 4 0, 4 3, 0 0))");
  ok(poly && poly.polygons.length === 1 && poly.polygons[0][0].length === 4, "a POLYGON: one polygon, one ring");
  const holes = M.parseWkt("<http://www.opengis.net/def/crs/EPSG/0/3844> POLYGON ((0 0, 9 0, 9 9, 0 0), (1 1, 2 1, 2 2, 1 1))");
  ok(holes && holes.polygons[0].length === 2, "a POLYGON with a hole: two rings");
  const multi = M.parseWkt("<http://www.opengis.net/def/crs/EPSG/0/3844> MULTIPOLYGON (((0 0, 1 0, 1 1, 0 0)), ((5 5, 6 5, 6 6, 5 5)))");
  ok(multi && multi.polygons.length === 2, "a MULTIPOLYGON: two polygons");
  ok(M.parseWkt("LINESTRING (0 0, 1 1)") === null && M.parseWkt("") === null && M.parseWkt("POINT (a b)") === null, "anything else: null");
  ok(M.pointWkt("EPSG:3844", [1.23456, 2]) === "<http://www.opengis.net/def/crs/EPSG/0/3844> POINT (1.235 2)", "a point written, millimetres");
  ok(M.pointWkt("EPSG:3844", [1, 2, 3]).includes("POINT Z (1 2 3)"), "a point with its height");
  const w = M.polygonWkt("EPSG:3844", [[0, 0], [1, 0], [1, 1]]);
  ok(w.endsWith("POLYGON ((0 0, 1 0, 1 1, 0 0))"), "a ring written closed");
  ok(M.parseWkt(w).polygons[0][0].length === 4, "…and read back");
}

// 5 · the sources
{
  const scene = read("../src/scene3d.ts"), main = read("../src/main.ts"), ov = read("../src/overlays.ts"), i18n = read("../src/i18n.ts"),
    bridge = read("../../tools/em_bridge.py");
  ok(/patterns\?: \(\) => ScenePatterns \| null;/.test(scene) && /placePatterns\(\);\n\s+\/\/ the camera moved/.test(scene), "the Space reads the patterns at every drawn frame, before the render");
  ok(/repSigDrawn\) \{/.test(scene), "a change of the patterns wakes a resting Space");
  ok(/__spacePatterns = \(\) =>/.test(scene), "the probe of the forms");
  ok(/m\.opacity = base \*/.test(scene) && /content\.traverse\(\(x: any\) => \{ const id = x\.userData\?\.unitId/.test(scene) && !/o\.visible = false[^\n]*rep/.test(scene), "the members fade by their material (all their parts, wherever they hang), never by their visibility");
  ok(/\.\.\.\(LAB \? \[\{ key: "s3_patterns"/.test(ov), "the section «Pattern» only in the lab build");
  ok(/patterns: FM_ON \? \(\) => ptRepPatterns\(win\.id\) : undefined/.test(main), "the main Space is given the patterns behind FM_ON");
  ok(/if \(FM_ON && ptRepArmed && !dbl && ptRepClick\(hit\)\) return true;/.test(main), "«Put the pattern's point» takes the next click");
  ok(/if \(!FM_ON \|\| !store\) return null;\n\s+if \(!space3dShown\("s3_patterns", winId\)\) return null;/.test(main), "the overlay off: nothing represented");
  ok(/"\/graph\/pattern-representation"/.test(bridge) && /PRp\.write_declared\(/.test(bridge) && /PRp\.remove_declared\(/.test(bridge), "the bridge writes through s3Dgraphy");
  // texts: only inside the LAB blocks, EN and IT
  const labBlocks = [...i18n.matchAll(/\.\.\.\(LAB_TEXTS \? \{([\s\S]*?)\n {2}\} : \{\}\),/g)].map((m) => m[1]);
  const keys = [...new Set([...i18n.matchAll(/"(pt7\.[\w.]+|ov\.(?:group|item)\.s3_patterns)":/g)].map((m) => m[1]))];
  ok(keys.length >= 30, `the PT7 keys (${keys.length})`);
  for (const k of keys) {
    const inLab = labBlocks.filter((b) => b.includes(`"${k}":`)).length;
    const all = (i18n.match(new RegExp(`"${k.replace(/\./g, "\\.")}":`, "g")) ?? []).length;
    ok(inLab === 2 && all === 2, `${k}: in two LAB blocks (EN + IT), nowhere else (${inLab}/${all})`);
  }
  const words = keys.map((k) => (new RegExp(`"${k.replace(/\./g, "\\.")}": "([^"]*)"`).exec(labBlocks.join("\n")) ?? [])[1] ?? "");
  ok(!words.some((w) => /\bproxy\b(?!\s+dei|\s+of|'s|\s+dello)/i.test(w) && /rappresentazione.*proxy|representation.*proxy/i.test(w)), "the representation is never called a proxy");
  ok(main.includes("ptRepWrite") && main.includes("renderPatternRepresentation"), "the Inspector's «Representation»");
}

console.log(`check-pattern-representation: ${checks} checks passed`);
