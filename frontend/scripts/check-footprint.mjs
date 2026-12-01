// MICRO-TR1 · the terrain's cut on the models' outline (`src/footprint.ts`), pure:
//   1. the hull: a square, a cloud, collinear and repeated points, the turn;
//   2. a rotated strip (the Basilica's case): the outline is far tighter than the
//      box, the box's corners are NOT cut, every point of the strip IS;
//   3. simplification: a circle of 400 points to 16 edges, every original point
//      still inside (the push-out), the push-out small;
//   4. the margin: a point at margin − ε cut, at margin + ε not;
//   5. the box's edges = the old cut (x0 z0 x1 z1) exactly;
//   6. thinning: the thinned hull within its tolerance of the whole cloud's;
//   7. the planes as three reads them: n·p + constant < 0 ⇔ cut.
//
//   node scripts/check-footprint.mjs
import * as esbuild from "esbuild";
import assert from "node:assert/strict";

const SRC = new URL("../src/", import.meta.url).pathname;
const bundle = await esbuild.build({ stdin: { contents: `export * from "./footprint";`, resolveDir: SRC, loader: "ts" }, bundle: true, format: "esm", write: false });
const M = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const near = (a, b, tol, m) => { assert.ok(Math.abs(a - b) <= tol, `${m} — got ${a}, want ${b} ± ${tol}`); checks++; };

// 1 · hull
{
  const sq = M.convexHull([[0, 0], [1, 0], [1, 1], [0, 1], [0.5, 0.5], [0.5, 0], [1, 1]]);
  ok(sq.length === 4, `a square with an inner, an edge and a repeated point: 4 vertices (${sq.length})`);
  near(Math.abs(M.polygonArea(sq)), 1, 1e-12, "its area");
  ok(M.polygonArea(sq) > 0, "the hull turns positively in x/z");
  ok(M.convexHull([[0, 0], [1, 1], [2, 2]]).length === 2, "collinear points: no area (2 left)");
  ok(M.footprintCut([[0, 0], [1, 1], [2, 2]], 1) === null, "no area: no cut (the box takes over)");
  ok(M.convexHull([[0, 0], [NaN, 1], [1, 0], [0, 1]]).length === 3, "a NaN point is dropped");
}

// 2 · a rotated strip: 120 × 30 m turned 35° (a Basilica-like footprint)
const rot = (x, z, a) => [x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)];
const strip = [];
for (let i = 0; i <= 60; i++) for (let j = 0; j <= 15; j++) strip.push(rot(-60 + 2 * i, -15 + 2 * j, (35 * Math.PI) / 180));
{
  const c = M.footprintCut(strip, 0);
  near(c.area, 3600, 1, "the strip's outline: 120 × 30 m");
  ok(c.boxArea > 2.5 * c.area, `its box is much larger (${c.boxArea.toFixed(0)} m² against ${c.area.toFixed(0)})`);
  ok(c.edges.length <= 16 && c.simplifiedBy < 1e-3, `few edges (${c.edges.length}: the rotation leaves near-collinear points), nothing lost`);
  const bx = c.box;
  // the box's corners (where the old cut left nothing under them) are kept
  ok(![[bx[0] + 1, bx[1] + 1], [bx[2] - 1, bx[1] + 1], [bx[2] - 1, bx[3] - 1], [bx[0] + 1, bx[3] - 1]].some(([x, z]) => M.insideCut(c.edges, x, z)),
    "the box's corners are NOT cut (the terrain stays there)");
  ok(strip.filter(([x, z]) => !M.insideCut(M.footprintCut(strip, 0.01).edges, x, z)).length === 0, "every point of the strip IS cut (with 1 cm)");
}

// 3 · simplification: a circle of 400 points, r 50 m, to 16 edges
{
  const circle = Array.from({ length: 400 }, (_, i) => [50 * Math.cos((2 * Math.PI * i) / 400), 50 * Math.sin((2 * Math.PI * i) / 400)]);
  const c = M.footprintCut(circle, 0, 16);
  ok(c.edges.length === 16, `16 edges (${c.edges.length})`);
  ok(c.simplifiedBy > 0 && c.simplifiedBy < 2.5, `the push-out is small (${c.simplifiedBy.toFixed(2)} m for r 50)`);
  ok(circle.every(([x, z]) => M.insideCut(c.edges, x * 0.99999, z * 0.99999)), "every original point is still cut after the simplification");
  ok(!M.insideCut(c.edges, 60, 0), "a point 10 m out is not");
  const s = M.simplifyConvex(M.convexHull(circle), 3);
  ok(s.poly.length === 3 && s.outside > 0, "down to a triangle, with its push-out");
}

// 4 · the margin
{
  const sq = [[0, 0], [10, 0], [10, 10], [0, 10]];
  const c = M.footprintCut(sq, 2);
  ok(M.insideCut(c.edges, -1.99, 5) && !M.insideCut(c.edges, -2.01, 5), "a margin of 2 m: cut at 1.99 m out, not at 2.01");
  near(c.box[0], -2, 1e-9, "the cut's box carries the margin (x0)");
  near(c.box[3], 12, 1e-9, "…and (z1)");
}

// 5 · the box's edges: the old cut
{
  const b = [-10, -20, 30, 40];
  const E = M.boxEdges(b);
  ok(M.insideCut(E, 0, 0) && M.insideCut(E, 29.9, 39.9) && !M.insideCut(E, 30.1, 0) && !M.insideCut(E, 0, -20.1), "the box's edges cut the box and only it");
}

// 6 · thinning
{
  const n = 300000;
  const xs = new Float64Array(n), zs = new Float64Array(n);
  let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let i = 0; i < n; i++) { const p = rot(-100 + 200 * rnd(), -20 + 40 * rnd(), 0.6); xs[i] = p[0]; zs[i] = p[1]; }
  const { idx, tol } = M.thinForHull(xs, zs, n);
  ok(idx.length < 2100, `300 000 points thinned to ${idx.length}`);
  const full = M.footprintCut(Array.from({ length: n }, (_, i) => [xs[i], zs[i]]), 0, 64);
  const thin = M.footprintCut(idx.map((i) => [xs[i], zs[i]]), tol, 64);
  let miss = 0;
  for (let i = 0; i < n; i += 7) if (!M.insideCut(thin.edges, xs[i], zs[i]) && M.insideCut(full.edges, xs[i] * 0.9999, zs[i] * 0.9999)) miss++;
  ok(miss === 0, `the thinned cut (with its tolerance ${tol.toFixed(3)} m) still covers the cloud (${miss} missed)`);
  ok(tol < 0.25, "the tolerance is a fraction of a metre on 200 m");
}

// 7 · as three reads a plane: normal (nx, 0, nz), constant −d; cut where n·p + c < 0 for all
{
  const c = M.footprintCut(strip, 1);
  const planes = c.edges.map((e) => ({ n: [e.nx, 0, e.nz], c: -e.d }));
  const three = (x, y, z) => planes.every((p) => p.n[0] * x + p.n[1] * y + p.n[2] * z + p.c < 0);
  let same = 0;
  for (let i = 0; i < 2000; i++) { const x = -150 + (i % 50) * 6, z = -150 + Math.floor(i / 50) * 7.5; if (three(x, 123, z) === M.insideCut(c.edges, x, z)) same++; }
  ok(same === 2000, "three's rule and the probes' agree, whatever the height");
}

console.log(`footprint: ${checks} checks passed`);
