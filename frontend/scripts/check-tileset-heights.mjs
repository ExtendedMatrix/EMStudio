// MICRO-PF3b (E.D., 1 Dec 2026: «da notare anche il datum») · the heights of a
// tileset whose root is a TRUE ECEF frame. The 3D Tiles standard wants them
// ellipsoidal; RealityScan with «Altitude: Unmodified» writes the project's
// heights there as they are — orthometric. The Basilica Iulia's root (its
// numbers, copied from `tileset_Basilica_ver10_lock_merge.3tz`): read as
// ellipsoidal, the geoid (48.4 m at the Forum, EGM2008) subtracted, its middle
// stands at −21.4 m and the whole volume under the sea; its floor at h 14–15 m
// is the Basilica's pavement, orthometric. The bridge (`em_gis.relocate_true_ecef`)
// gives both readings and the doubt, and reads the declaration
// (`ecef_heights`); nothing is corrected undeclared. A true ellipsoidal root
// (Sarmizegetusa, 521.6 m over the ellipsoid) is not doubted.
//
//   node scripts/check-tileset-heights.mjs
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { skip } from "./esito.mjs";

const TOOLS = new URL("../../tools/", import.meta.url).pathname;
const S3D = new URL("../../../s3Dgraphy/", import.meta.url).pathname;
const SRC = new URL("../src/", import.meta.url).pathname;
const PY = [`${S3D}.venv/bin/python`, "python3"].find((p) => p === "python3" || existsSync(p));
if (!existsSync(`${S3D}src`)) skip("venv", "the whole check");
const py = `
import json, math, sys
sys.path[:0] = [${JSON.stringify(TOOLS)}, ${JSON.stringify(S3D + "src")}]
import em_gis
from pyproj import Transformer
T = [-0.21617614, 0.97635438, -0.0, 0.0, -0.65194054, -0.14434717, 0.74440407, 0.0, 0.72680218, 0.1609224, 0.66772942, 0.0,
     4642591.42956967, 1027924.83169468, 4236696.44969581, 1.0]
bv = {"box": [3.30642096, 2.59297593, 9.7177389, 69.75353111, -31.77369457, 0.0, 13.1276562, 28.81937378, 0.0, 0.0, 0.0, 15.86338903]}
target = {"crs": "EPSG:6708", "shift": [291407, 4640813, 0]}
lon, lat, h = 22.787762, 45.515966, 521.557
x, y, z = Transformer.from_crs("EPSG:4979", "EPSG:4978", always_xy=True).transform(lon, lat, h)
L, P = math.radians(lon), math.radians(lat)
e = [-math.sin(L), math.cos(L), 0.0]
n = [-math.sin(P) * math.cos(L), -math.sin(P) * math.sin(L), math.cos(P)]
u = [math.cos(P) * math.cos(L), math.cos(P) * math.sin(L), math.sin(P)]
TS = [*e, 0, *n, 0, *u, 0, x, y, z, 1]
bs = {"box": [0, 0, 5, 30, 0, 0, 0, 30, 0, 0, 0, 5]}
print(json.dumps({
  "undeclared": em_gis.relocate_true_ecef(T, bv, target),
  "ellipsoidal": em_gis.relocate_true_ecef(T, bv, target, ecef_heights="ellipsoidal"),
  "orthometric": em_gis.relocate_true_ecef(T, bv, target, ecef_heights="Orthometric"),
  "bogus": em_gis.relocate_true_ecef(T, bv, target, ecef_heights="msl"),
  "sarmi": em_gis.relocate_true_ecef(TS, bs, {"crs": 3844, "shift": [327372.56, 448682.65, 0]}),
}))
`;
const out = JSON.parse(execFileSync(PY, ["-W", "ignore", "-c", py], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim().split("\n").pop());
let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const U = out.undeclared, E = out.ellipsoidal, O = out.orthometric;
ok(U.ok && E.ok && O.ok, "the Basilica's root is placed in all three readings");
ok(U.heights && U.heights.declared === null && U.heights.read_as === "ellipsoidal", "undeclared: read as ellipsoidal, said");
ok(near(U.heights.undulation_m, 48.4, 0.2), `the geoid at the Forum: ${U.heights.undulation_m} m (EGM2008)`);
ok(near(U.heights.as_ellipsoidal[1], -21.4, 0.1), `read as ellipsoidal, the middle at ${U.heights.as_ellipsoidal[1]} m — E.D.'s «−21.4 m»`);
ok(U.heights.as_ellipsoidal[2] < 0, `read as ellipsoidal, the whole volume under the sea (top ${U.heights.as_ellipsoidal[2]} m)`);
ok(near(U.heights.as_orthometric[1], 27.0, 0.1) && near(U.heights.as_orthometric[0], 11.2, 0.1), `read as orthometric: ${U.heights.as_orthometric.join(" / ")} m`);
ok(U.heights.suspect === true && /orthometric/.test(U.heights.why), "undeclared and under the sea: doubted, in words");
ok(near(U.true.z, -21.375, 0.01), "undeclared: drawn as before (nothing corrected in silence)");
ok(E.heights.declared === "ellipsoidal" && !E.heights.suspect && near(E.true.z, U.true.z, 1e-6), "declared ellipsoidal: the same numbers, no doubt");
ok(O.heights.declared === "orthometric" && O.heights.read_as === "orthometric" && !O.heights.suspect, "declared orthometric (any case): read so");
ok(near(O.true.z - U.true.z, 48.4, 0.2), `declared orthometric: ${(O.true.z - U.true.z).toFixed(2)} m higher — the geoid`);
ok(near(O.true.x, U.true.x, 1e-6) && near(O.true.y, U.true.y, 1e-6), "the plan untouched by the heights");
ok(near(O.true.x, -85.92, 0.05) && near(O.true.y, 38.88, 0.05), `the root's centre ${O.true.x.toFixed(2)} E, ${O.true.y.toFixed(2)} N of the shift (RDN2008 / UTM 33N, axes E-N as PROJ's always_xy)`);
ok(O.residual_max_m < 0.01, `the fit within a centimetre (${O.residual_max_m})`);
ok(!out.bogus.ok && /neither/.test(out.bogus.error), `an unknown declaration refused (${out.bogus.error})`);
const S = out.sarmi;
ok(S.ok && S.heights && !S.heights.suspect && S.heights.as_ellipsoidal[1] > 400, `a true ellipsoidal root (Sarmizegetusa, ${S.heights.as_ellipsoidal[1]} m): not doubted`);

// the pure side: the declaration read, and in the relocation's key
const b = await esbuild.build({ stdin: { contents: `export * from "./file-frame";`, resolveDir: SRC, loader: "ts" },
  bundle: true, format: "esm", write: false, logLevel: "silent" });
const ff = await import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
ok(ff.ecefHeightsOf({ ecef_heights: " Orthometric " }) === "orthometric" && ff.ecefHeightsOf({ ecef_heights: "ellipsoidal" }) === "ellipsoidal", "ecefHeightsOf reads both");
ok(ff.ecefHeightsOf({ ecef_heights: "msl" }) === null && ff.ecefHeightsOf({}) === null && ff.ecefHeightsOf(null) === null, "anything else: not declared");
const f = { crs: "EPSG:4978", shift: [0, 0, 0] }, t0 = { crs: "EPSG:6708", shift: [291407, 4640813, 0] };
ok(ff.frameKey(f, t0) !== ff.frameKey(f, { ...t0, ecef_heights: "orthometric" }), "the declaration changes the key: the layer is placed again");
ok(ff.frameKey(f, t0) === "EPSG:4978|0,0,0>EPSG:6708|291407,4640813,0", "undeclared: the key as before");
console.log(`check-tileset-heights: ${checks} checks passed`);
