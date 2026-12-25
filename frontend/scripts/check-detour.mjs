// MICRO-PT115 §3 · executable check of the detour in src/routing.ts — a
// connector of the Matrix does not pass behind a unit (E.D., PT107).
//
//   node scripts/check-detour.mjs            (TEMPLU=<an .em.json> to add a real Matrix)
//
//  1 · three units in a row, the edge between the two at the ends: around the
//      middle one, above it, inside the lane; same ends, same last direction
//      (the arrowhead points the same way), the new route crosses no unit;
//  2 · the same in a column (a vertical run through a unit): around it, sideways;
//  3 · nothing crossed: the route of before, point for point (also a fan, a
//      symmetric edge, an edge into a group's member, a continuity glyph);
//  4 · a dense lane (units above and below, the lane too low), and a long edge
//      across more than three units: the route of before — the rule is
//      LIMITED where going around would not help;
//  5 · a scene without lanes (the Graph, the DTC): untouched;
//  6 · the time: 3 000 units in rows of 30 with their edges, routed under 250 ms.
import * as esbuild from "esbuild";
import assert from "node:assert/strict";

const SRC = new URL("../src/", import.meta.url).pathname;
globalThis.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
const b = await esbuild.build({ entryPoints: [`${SRC}routing.ts`], bundle: true, format: "esm", write: false, logLevel: "silent",
  loader: { ".json": "json" }, banner: { js: "const __noGlob = () => ({});" },
  define: { "import.meta.glob": "__noGlob" } });
const R = await import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));

let checks = 0;
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; };
const ok = (c, what) => { assert.ok(c, what); checks++; };

const N = (id, x, y, t = "US", extra = {}) => ({ id, x, y, w: 100, h: 40, node: { id, node_type: t, name: id, data: {} }, ...extra });
const E = (s, t, et = "is_after") => ({ source: s, target: t, edge: { source: s, target: t, edge_type: et } });
const S = (nodes, edges, lanes = [{ id: "L", label: "L", y: 0, height: 400 }], extra = {}) =>
  ({ nodes, byId: new Map(nodes.map((n) => [n.id, n])), edges, lanes, ...extra });
const route = (sc, i = 0) => R.routeScene(sc, sc.edges.map(() => true))[i].pts;
const before = (sc, i = 0) => route({ ...sc, lanes: [] }, i);   // no lanes: the router of before
const boxes = (sc) => sc.nodes;
const crosses = (pts, sc, skip) => sc.nodes.filter((n) => !skip.includes(n.id)).filter((n) => {
  for (let s = 0; s < pts.length - 1; s++) {
    const p = pts[s], q = pts[s + 1];
    const x0 = Math.min(p.x, q.x), x1 = Math.max(p.x, q.x), y0 = Math.min(p.y, q.y), y1 = Math.max(p.y, q.y);
    if (x1 > n.x + 1 && x0 < n.x + n.w - 1 && y1 > n.y + 1 && y0 < n.y + n.h - 1) return true;
  }
  return false;
}).map((n) => n.id);
const lastDir = (pts) => { const a = pts[pts.length - 2], b = pts[pts.length - 1]; return [Math.sign(b.x - a.x), Math.sign(b.y - a.y)]; };
const firstDir = (pts) => { const a = pts[0], b = pts[1]; return [Math.sign(b.x - a.x), Math.sign(b.y - a.y)]; };
void boxes;

// 1 · the row
{
  const sc = S([N("A", 0, 180), N("B", 200, 180), N("C", 400, 180)], [E("A", "C")]);
  const old = before(sc), now = route(sc);
  eq(crosses(old, sc, ["A", "C"]), ["B"], "row: the route of before runs behind B");
  eq(crosses(now, sc, ["A", "C"]), [], "row: the new one crosses no unit");
  eq([now[0], now[now.length - 1]], [old[0], old[old.length - 1]], "row: the same two ends");
  eq([firstDir(now), lastDir(now)], [firstDir(old), lastDir(old)], "row: leaves and enters the same way (the arrowhead points the same way)");
  ok(now.every((p) => p.y >= 0 && p.y <= 400), "row: inside the lane");
  ok(Math.min(...now.map((p) => p.y)) < 180, "row: above B (the nearer side when both are free)");
  ok(now.slice(1, -1).every((p, i, a) => i === 0 || p.x === a[i - 1].x || p.y === a[i - 1].y), "row: orthogonal");
  // the other way round, and a symmetric edge
  const back = S([N("A", 0, 180), N("B", 200, 180), N("C", 400, 180)], [E("C", "A", "has_same_time")]);
  eq(crosses(route(back), back, ["A", "C"]), [], "row, C → A (symmetric): around too");
  eq(lastDir(route(back)), lastDir(before(back)), "row, C → A: the same last direction");
}
// 2 · the column
{
  const sc = S([N("A", 100, 20), N("B", 100, 120), N("C", 100, 220)], [E("A", "C")]);
  const old = before(sc), now = route(sc);
  eq(crosses(old, sc, ["A", "C"]), ["B"], "column: the route of before runs behind B");
  eq(crosses(now, sc, ["A", "C"]), [], "column: the new one crosses no unit");
  eq([now[0], now[now.length - 1]], [old[0], old[old.length - 1]], "column: the same two ends");
  eq([firstDir(now), lastDir(now)], [[0, 1], [0, 1]], "column: leaves A downwards, enters C downwards");
  ok(now.some((p) => p.x < 100 || p.x > 200), "column: sideways past B");
}
// 3 · nothing crossed: point for point
{
  const sc = S([N("A", 0, 20), N("B", 0, 120), N("C", 200, 120), N("D", 400, 20), N("G", 140, 260, "ActivityNodeGroup"),
    N("M", 160, 300), N("BR", 30, 90, "BR", { continuity: { unit: "B", kind: "end" } })],
    [E("A", "B"), E("A", "C"), E("D", "C"), E("A", "D", "has_same_time"), E("C", "M")],
    undefined, { groupsById: new Map([["G", {}]]) });
  for (let i = 0; i < sc.edges.length; i++)
    eq(route(sc, i), before(sc, i), `nothing crossed: ${sc.edges[i].source} → ${sc.edges[i].target} as before`);
}
// 4 · a dense lane: the route of before
{
  const row = (y, p) => [0, 1, 2].map((k) => N(`${p}${k}`, k * 200, y));
  const sc = S([...row(12, "U"), N("A", 0, 58), N("B", 200, 58), N("C", 400, 58), ...row(104, "D")], [E("A", "C")],
    [{ id: "L", label: "L", y: 8, height: 140 }]);
  eq(route(sc), before(sc), "dense: no channel inside the lane — the route of before (limited)");
}
// 4b · a long edge across a crowd (four units in its way): its line is kept
{
  const sc = S([0, 1, 2, 3, 4, 5].map((k) => N(`R${k}`, k * 150, 180)), [E("R0", "R5")]);
  eq(crosses(before(sc), sc, ["R0", "R5"]).length, 4, "crowd: the straight run crosses four units");
  eq(route(sc), before(sc), "crowd: more than three units in the way — the route of before (limited)");
  const three = S([0, 1, 2, 3, 4].map((k) => N(`R${k}`, k * 150, 180)), [E("R0", "R4")]);
  eq(crosses(route(three), three, ["R0", "R4"]), [], "three units in the way: around them");
}
// 5 · no lanes: untouched
{
  const sc = S([N("A", 0, 180), N("B", 200, 180), N("C", 400, 180)], [E("A", "C")], []);
  eq(route(sc), before(sc), "a scene without lanes (Graph, DTC): untouched");
}
// 6 · the time on a Basilica-sized Matrix
{
  const nodes = [], edges = [], lanes = [];
  const COLS = 30, ROWS = 100;
  for (let r = 0; r < ROWS; r++) {
    if (r % 10 === 0) lanes.push({ id: `L${r}`, label: "", y: r * 90 - 10, height: 900 });
    for (let c = 0; c < COLS; c++) nodes.push(N(`n${r}_${c}`, c * 140, r * 90));
  }
  for (let r = 0; r < ROWS - 1; r++) for (let c = 0; c < COLS; c++) {
    edges.push(E(`n${r}_${c}`, `n${r + 1}_${c}`));
    if (c + 2 < COLS && (r + c) % 7 === 0) edges.push(E(`n${r}_${c}`, `n${r}_${c + 2}`));
    if (r + 3 < ROWS && (r * c) % 11 === 0) edges.push(E(`n${r}_${c}`, `n${r + 3}_${c}`));
  }
  const sc = S(nodes, edges, lanes);
  const vis = edges.map(() => true);
  R.routeScene({ ...sc, lanes: [] }, vis);
  let t0 = performance.now();
  for (let k = 0; k < 3; k++) R.routeScene({ ...sc, lanes: [] }, vis);
  const tBefore = (performance.now() - t0) / 3;
  R.routeScene(sc, vis);
  t0 = performance.now();
  let routes;
  for (let k = 0; k < 3; k++) routes = R.routeScene(sc, vis);
  const tNow = (performance.now() - t0) / 3;
  const old = R.routeScene({ ...sc, lanes: [] }, vis);
  const changed = routes.filter((r, i) => JSON.stringify(r.pts) !== JSON.stringify(old[i].pts)).length;
  console.log(`  ${nodes.length} units, ${edges.length} edges: routed in ${tNow.toFixed(1)} ms (before ${tBefore.toFixed(1)} ms), ${changed} taken around`);
  ok(tNow < 250, `3 000 units routed under 250 ms (${tNow.toFixed(1)} ms)`);
  ok(changed > 0, "the long edges through a unit are taken around");
}
console.log(`detour: ${checks} checks passed`);
