// MICRO-PX3 · executable check of the pure geometry of «Annota superficie» /
// «Annotate surface» (src/surface-annotation.ts), the areal cut out of the RM:
//   · a contour on a PLANE: the area exact (the contour's own, wherever its
//     corners fall on the mesh), the border on the plane, the triangles inside
//     kept whole, the crossing ones clipped, the offset along the normal;
//   · a contour on a CURVED surface (a half cylinder): the area of the patch
//     (r · 2θ · L), the border DRAPED (every point on the cylinder, the sides
//     split at the mesh's step, never a chord over the relief);
//   · a contour that LEAVES the model refused (a click off the mesh; a contour
//     around a hole of the mesh: the coverage said), a crossing contour, too
//     few points; two layers under the contour: only the clicks' one; a seam
//     of two meshes (tiles) welded;
//   · EM Tools' classifier (A / B / C), the offset stacked (× overlaps + 1, at
//     most × 5), the draped preview path, the edits, the inputs read back, the
//     mesh packed for the layout and read back.
//
//   node scripts/check-surface-annotation.mjs
import * as esbuild from "esbuild";
import assert from "node:assert/strict";

const SRC = new URL("../src/", import.meta.url).pathname;
const load = async (f) => {
  const b = await esbuild.build({ entryPoints: [`${SRC}${f}`], bundle: true, format: "esm", write: false, logLevel: "silent" });
  return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
};
const S = await load("surface-annotation.ts");

let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };
const near = (a, b, eps, msg) => { assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} vs ${b} (±${eps})`); n++; };

// ── meshes (scene frame, Y up), triangle soups ──────────────────────────────
/** a grid on y = h, x ∈ [x0, x1], z ∈ [z0, z1], step s, normal +Y; `hole`: cells skipped */
function plane({ x0 = -2, x1 = 2, z0 = -2, z1 = 2, s = 0.1, h = 0, hole = null, down = false } = {}) {
  const out = [];
  const nx = Math.round((x1 - x0) / s), nz = Math.round((z1 - z0) / s);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const xa = x0 + i * s, xb = xa + s, za = z0 + j * s, zb = za + s;
    if (hole && xa >= hole[0] - 1e-9 && xb <= hole[1] + 1e-9 && za >= hole[2] - 1e-9 && zb <= hole[3] + 1e-9) continue;
    // counter-clockwise seen from +Y: (x, z) → normal +Y needs (a, c, b) order in x–z
    const A = [xa, h, za], B = [xb, h, za], C = [xb, h, zb], D = [xa, h, zb];
    const tri = down ? [[A, B, C], [A, C, D]] : [[A, C, B], [A, D, C]];
    for (const t of tri) out.push(...t.flat());
  }
  return { positions: out };
}
/** the upper half of a cylinder of radius r along x (y up), from x0 to x1, `seg` sides over 180° */
function halfCylinder({ r = 2, x0 = -1, x1 = 2, seg = 180, sx = 0.1 } = {}) {
  const out = [];
  const nx = Math.round((x1 - x0) / sx);
  const pt = (x, k) => { const a = (Math.PI * k) / seg; return [x, r * Math.sin(a), r * Math.cos(a)]; };
  for (let i = 0; i < nx; i++) for (let k = 0; k < seg; k++) {
    const xa = x0 + i * sx, xb = xa + sx;
    const A = pt(xa, k), B = pt(xb, k), C = pt(xb, k + 1), D = pt(xa, k + 1);
    // outward normal: from (xa,k) → (xb,k) → (xb,k+1)
    const tris = [[A, B, C], [A, C, D]];
    for (const t of tris) {
      const e1 = t[1].map((c, q) => c - t[0][q]), e2 = t[2].map((c, q) => c - t[0][q]);
      const nn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const mid = t.reduce((s, p) => s.map((c, q) => c + p[q] / 3), [0, 0, 0]);
      const outward = nn[1] * mid[1] + nn[2] * mid[2] > 0;
      out.push(...(outward ? t : [t[0], t[2], t[1]]).flat());
    }
  }
  return { positions: out };
}
const merge = (...ms) => ({ positions: ms.flatMap((m) => m.positions) });
const P = (x, y, z, extra = {}) => ({ p: [x, y, z], rm: "rm1", doc: "d1", ...extra });
const UP = [0, 1, 0];
const ups = (k) => Array(k).fill(UP);

function meshChecks(m, label) {
  const nv = m.positions.length / 3;
  ok(m.indices.every((i) => Number.isInteger(i) && i >= 0 && i < nv), `${label}: indices in range`);
  const use = new Map();
  for (let i = 0; i < m.indices.length; i += 3) for (let k = 0; k < 3; k++) {
    const a = m.indices[i + k], b = m.indices[i + (k + 1) % 3];
    const key = a < b ? `${a}_${b}` : `${b}_${a}`;
    use.set(key, (use.get(key) ?? 0) + 1);
  }
  ok([...use.values()].every((u) => u <= 2), `${label}: every edge in at most two triangles (a surface, no fold)`);
  ok(m.boundary.length >= 1 && m.boundary[0].length >= 3, `${label}: a closed border`);
}

// ── 1 · a square on a plane ─────────────────────────────────────────────────
{
  const sq = [P(-0.43, 0, -0.37), P(0.57, 0, -0.37), P(0.57, 0, 0.63), P(-0.43, 0, 0.63)];
  const r = S.cutSurface({ contour: sq, normals: ups(4) }, plane());
  ok(r.ok, `square on the plane is cut (${r.ok ? "" : JSON.stringify(r.error)})`);
  const m = r.mesh;
  near(m.area, 1, 1e-9, "square: area 1 m²");
  near(m.polygonArea, 1, 1e-9, "square: the contour's area");
  near(m.coverage, 1, 1e-9, "square: coverage 1");
  near(m.perimeter, 4, 1e-9, "square: the border 4 m");
  ok(m.stats.loops === 1 && m.stats.turned === 0, "square: one border, nothing turned away");
  ok(m.stats.whole > 0 && m.stats.clipped > 0, "square: triangles kept whole inside, clipped across");
  // 10 × 10 cells inside, the border cells clipped: 9 × 9 whole cells = 162 triangles
  ok(m.stats.whole === 162, `square: 162 triangles of the mesh kept whole (${m.stats.whole})`);
  ok(m.boundary[0].every((p) => Math.abs(p[1]) < 1e-12), "square: the border on the RM (no offset)");
  // the border split at the mesh's step: 10 crossings per side at least
  ok(m.boundary[0].length >= 40, `square: the border split at the mesh's edges (${m.boundary[0].length} points)`);
  const ys = [];
  for (let i = 1; i < m.positions.length; i += 3) ys.push(m.positions[i] + m.origin[1]);
  ok(ys.every((y) => Math.abs(y - S.SURF_TOL.offset) < 1e-9), "square: every vertex 2 mm above the plane (the offset)");
  near(m.offset, 0.002, 1e-12, "square: offset 2 mm");
  ok(m.classification.scenario === "A" && m.classification.strategy === "PROJECTIVE", "square: EM Tools' scenario A (projective)");
  meshChecks(m, "square");
  // the RM's orientation kept: the normals up
  const p = (i) => [0, 1, 2].map((k) => m.positions[i * 3 + k]);
  let up = 0;
  for (let i = 0; i < m.indices.length; i += 3) {
    const a = p(m.indices[i]), b = p(m.indices[i + 1]), c = p(m.indices[i + 2]);
    const e1 = b.map((x, k) => x - a[k]), e2 = c.map((x, k) => x - a[k]);
    if (e1[2] * e2[0] - e1[0] * e2[2] > 0) up++;
  }
  ok(up === m.indices.length / 3, "square: every triangle faces up, as the RM's");
}

// ── 2 · a rotated, concave contour (corners anywhere) ────────────────────────
{
  const L = [[0, 0], [2, 0], [2, 1], [1, 1], [1, 2], [0, 2]];       // area 3
  const a = 0.4, c = Math.cos(a), s = Math.sin(a);
  const pts = L.map(([x, z]) => P(-1.03 + x * c - z * s, 0, -0.71 + x * s + z * c));
  // clockwise in plan from above: the contour may be either way
  const r = S.cutSurface({ contour: pts, normals: ups(6) }, plane({ s: 0.13 }));
  ok(r.ok, "L shape rotated: cut");
  near(r.mesh.area, 3, 1e-9, "L shape: area 3 m² (its own, not the mesh's cells)");
  near(r.mesh.perimeter, 8, 1e-9, "L shape: border 8 m");
  meshChecks(r.mesh, "L");
  const rr = S.cutSurface({ contour: [...pts].reverse(), normals: ups(6) }, plane({ s: 0.13 }));
  near(rr.mesh.area, 3, 1e-9, "L shape the other way round: the same area");
}

// ── 3 · a curved surface: the half cylinder ─────────────────────────────────
{
  const r0 = 2, th = 0.6, Lx = 1;
  const cyl = halfCylinder({ r: r0 });
  // four clicks on the surface: x ∈ [0, 1], angle ± θ from the top
  const on = (x, a) => [x, r0 * Math.cos(a), r0 * Math.sin(a)];
  const nrm = (a) => [0, Math.cos(a), Math.sin(a)];
  const contour = [P(...on(0, -th)), P(...on(Lx, -th)), P(...on(Lx, th)), P(...on(0, th))];
  const r = S.cutSurface({ contour, normals: [nrm(-th), nrm(-th), nrm(th), nrm(th)] }, cyl);
  ok(r.ok, `cylinder: cut (${r.ok ? "" : JSON.stringify(r.error)})`);
  const exact = r0 * 2 * th * Lx;
  // the polyhedral mesh (180 sides) is a little under the true surface: the chords
  const poly = exact * Math.sin(Math.PI / 360) / (Math.PI / 360);
  near(r.mesh.area, poly, 2e-3, `cylinder: area of the patch r·2θ·L = ${exact.toFixed(4)} m² (on the mesh's facets ${poly.toFixed(4)})`);
  ok(r.mesh.area > 2.39 * Lx, "cylinder: the area of the surface, not of its projection (2·r·sinθ·L = 2.258)");
  // the border draped: every point ON the mesh (within the facets' sagitta), none on a chord
  const sag = r0 * (1 - Math.cos(Math.PI / 360));
  const dev = Math.max(...r.mesh.boundary[0].map((p) => Math.abs(Math.hypot(p[1], p[2]) - r0)));
  ok(dev <= sag + 1e-9, `cylinder: the border lies on the surface (max ${dev.toExponential(2)} m ≤ facet sagitta ${sag.toExponential(2)})`);
  const chordSag = r0 * (1 - Math.cos(th));
  ok(chordSag > 100 * dev, `cylinder: a stretched chord would stand ${chordSag.toFixed(3)} m off the surface`);
  ok(r.mesh.boundary[0].length > 60, `cylinder: the curved sides split at the mesh's step (${r.mesh.boundary[0].length} points)`);
  // offset along the normal: every vertex 2 mm outside the cylinder (± facet)
  let mx = 0;
  for (let i = 0; i < r.mesh.positions.length; i += 3) {
    const y = r.mesh.positions[i + 1] + r.mesh.origin[1], z = r.mesh.positions[i + 2] + r.mesh.origin[2];
    mx = Math.max(mx, Math.abs(Math.hypot(y, z) - r0 - 0.002));
  }
  ok(mx < sag + 1e-6, `cylinder: the offset along the surface's normal (${mx.toExponential(2)})`);
  ok(["A", "B"].includes(r.mesh.classification.scenario), `cylinder: EM Tools' scenario ${r.mesh.classification.scenario} (normals ${r.mesh.classification.normalVariation.toFixed(1)}°)`);
  meshChecks(r.mesh, "cylinder");
  // the draped preview path of a side across the curve: split and on the surface
  const path = S.drapePath([on(0.5, -th), on(0.5, th)], false, cyl, S.surfaceFrame(contour.map((w) => w.p), [nrm(-th), nrm(th)]));
  ok(path.length > 30, `drape: a side across the curve split at the mesh's step (${path.length} points)`);
  const pdev = Math.max(...path.map((p) => Math.abs(Math.hypot(p[1], p[2]) - r0)));
  ok(pdev <= sag + 1e-9, "drape: the preview path on the surface");
}

// ── 4 · refused: off the model, a hole, crossing, too few ───────────────────
{
  const off = S.cutSurface({ contour: [P(1.5, 0, 1.5), P(2.6, 0, 1.5), P(2.6, 0, 1.9), P(1.5, 0, 1.9)], normals: ups(4) }, plane());
  ok(!off.ok && off.error.code === "off_model", "a contour leaving the model: refused (off_model)");
  ok(!off.ok && JSON.stringify(off.error.at) === "[1,2]", "…the clicks off the mesh named (2nd, 3rd)");
  const holed = plane({ hole: [-0.2, 0.2, -0.2, 0.2] });
  const h = S.cutSurface({ contour: [P(-0.5, 0, -0.5), P(0.5, 0, -0.5), P(0.5, 0, 0.5), P(-0.5, 0, 0.5)], normals: ups(4) }, holed);
  ok(!h.ok && h.error.code === "off_model", "a contour around a hole of the mesh: refused");
  near(h.ok ? 0 : h.error.coverage, 0.84, 1e-9, "…its coverage said (84 %)");
  const x = S.cutSurface({ contour: [P(0, 0, 0), P(1, 0, 1), P(1, 0, 0), P(0, 0, 1)], normals: ups(4) }, plane());
  ok(!x.ok && x.error.code === "self_intersect", "a crossing contour: refused with its sides");
  const two = S.cutSurface({ contour: [P(0, 0, 0), P(1, 0, 0)], normals: ups(2) }, plane());
  ok(!two.ok && two.error.code === "too_few", "two points: too few");
  const same = S.cutSurface({ contour: [P(0, 0, 0), P(0.001, 0, 0), P(1, 0, 0), P(1, 0, 1), P(0, 0, 0.0005)], normals: ups(5) }, plane());
  ok(same.ok && same.mesh.warnings.some((w) => w.code === "merged" && w.n === 2), "coinciding clicks merged and said");
  const empty = S.cutSurface({ contour: [P(0, 0, 0), P(1, 0, 0), P(1, 0, 1)], normals: ups(3) }, { positions: [] });
  ok(!empty.ok && empty.error.code === "no_mesh", "no triangle: no_mesh");
}

// ── 5 · two layers under the contour; a seam of two tiles ───────────────────
{
  const two = merge(plane({ h: 0 }), plane({ h: -1 }));
  const r = S.cutSurface({ contour: [P(0, 0, 0), P(1, 0, 0), P(1, 0, 1), P(0, 0, 1)], normals: ups(4) }, two);
  ok(r.ok, "two layers: cut");
  near(r.mesh.area, 1, 1e-9, "two layers: only the layer the clicks are on (1 m², not 2)");
  const r2 = S.cutSurface({ contour: [P(0, -1, 0), P(1, -1, 0), P(1, -1, 1), P(0, -1, 1)], normals: ups(4) }, two);
  ok(r2.ok && r2.mesh.boundary[0].every((p) => Math.abs(p[1] + 1) < 1e-9), "two layers: clicks on the lower one cut the lower one");
  const back = merge(plane({ h: 0 }), plane({ h: 0.5, down: true }));
  const r3 = S.cutSurface({ contour: [P(0, 0, 0), P(1, 0, 0), P(1, 0, 1), P(0, 0, 1)], normals: ups(4) }, back);
  near(r3.ok ? r3.mesh.area : 0, 1, 1e-9, "a surface turned away above the clicks is not cut");
  // two «tiles» with their own copies of the seam's vertices
  const tiles = merge(plane({ x0: -2, x1: 0.5 }), plane({ x0: 0.5, x1: 2 }));
  const r4 = S.cutSurface({ contour: [P(0, 0, 0), P(1.2, 0, 0), P(1.2, 0, 1), P(0, 0, 1)], normals: ups(4) }, tiles);
  near(r4.ok ? r4.mesh.area : 0, 1.2, 1e-9, "two tiles: the seam welded, the whole contour cut (1.2 m²)");
  ok(r4.ok && r4.mesh.boundary.length === 1, "two tiles: one border");
}

// ── 5b · slits: triangles turned away inside the contour (a stone's underside) joined; a wall's back never ──
{
  // a plane whose cells in [0.3, 0.5]² are wound the other way (turned away, on the same surface)
  const pl = plane();
  const P2 = pl.positions;
  for (let t = 0; t < P2.length / 9; t++) {
    const cx = (P2[t * 9] + P2[t * 9 + 3] + P2[t * 9 + 6]) / 3, cz = (P2[t * 9 + 2] + P2[t * 9 + 5] + P2[t * 9 + 8]) / 3;
    if (cx > 0.3 && cx < 0.5 && cz > 0.3 && cz < 0.5) for (let k = 0; k < 3; k++) { const a = P2[t * 9 + 3 + k]; P2[t * 9 + 3 + k] = P2[t * 9 + 6 + k]; P2[t * 9 + 6 + k] = a; }
  }
  const sq = [P(0, 0, 0), P(1, 0, 0), P(1, 0, 1), P(0, 0, 1)];
  const r = S.cutSurface({ contour: sq, normals: ups(4) }, pl);
  ok(r.ok && r.mesh.stats.turned === 8, `slits: the 8 triangles turned away joined (${r.ok && r.mesh.stats.turned})`);
  near(r.ok ? r.mesh.area : 0, 1, 1e-9, "slits: the areal whole (1 m²)");
  ok(r.ok && r.mesh.stats.loops === 1, "slits: one border, no hole");
  near(r.ok ? r.mesh.perimeter : 0, 4, 1e-9, "slits: the border is the contour's (4 m)");
  const r0 = S.cutSurface({ contour: sq, normals: ups(4) }, pl, { slits: false });
  ok(!r0.ok && r0.error.code === "off_model" && Math.abs(r0.error.coverage - 0.96) < 1e-9, "…without joining them: a hole (96 % covered), refused");
  // a smaller turned patch (0.1 m², 2 triangles of 0.005): kept as a hole without joining, the perimeter the OUTER border
  const pl2 = plane();
  const Q = pl2.positions;
  for (let t = 0; t < Q.length / 9; t++) {
    const cx = (Q[t * 9] + Q[t * 9 + 3] + Q[t * 9 + 6]) / 3, cz = (Q[t * 9 + 2] + Q[t * 9 + 5] + Q[t * 9 + 8]) / 3;
    if (cx > 0.4 && cx < 0.5 && cz > 0.4 && cz < 0.5) for (let k = 0; k < 3; k++) { const a = Q[t * 9 + 3 + k]; Q[t * 9 + 3 + k] = Q[t * 9 + 6 + k]; Q[t * 9 + 6 + k] = a; }
  }
  const r1 = S.cutSurface({ contour: sq, normals: ups(4) }, pl2, { slits: false });
  ok(r1.ok && r1.mesh.stats.loops === 2 && Math.abs(r1.mesh.area - 0.99) < 1e-9, "…a small one not joined: a hole of 0.01 m², two borders");
  near(r1.ok ? r1.mesh.perimeter : 0, 4, 1e-9, "…the perimeter is the OUTER border's");
  // a slab 60 cm thick: top up, sides, bottom down — the contour on the top covers the bottom in plan
  const slab = merge(plane({ x0: -1, x1: 1, z0: -1, z1: 1, h: 0 }), plane({ x0: -1, x1: 1, z0: -1, z1: 1, h: -0.6, down: true }));
  const side = [];
  for (let i = 0; i < 20; i++) { const za = -1 + i * 0.1, zb = za + 0.1;   // the side x = 1, facing +x, joining the two faces
    side.push(1, 0, za, 1, -0.6, za, 1, -0.6, zb, 1, 0, za, 1, -0.6, zb, 1, 0, zb); }
  const r2 = S.cutSurface({ contour: [P(-0.9, 0, -0.9), P(0.999, 0, -0.9), P(0.999, 0, 0.9), P(-0.9, 0, 0.9)], normals: ups(4) }, merge(slab, { positions: side }));
  near(r2.ok ? r2.mesh.area : 0, 1.899 * 1.8, 1e-9, "a slab: only its top (its side and its back face, 60 cm behind, never joined)");
}

// ── 6 · the offset stacked (EM Tools: × overlaps + 1, at most × 5) ──────────
{
  const sq = [P(0, 0, 0), P(1, 0, 0), P(1, 0, 1), P(0, 0, 1)];
  const r2 = S.cutSurface({ contour: sq, normals: ups(4), stack: 2 }, plane());
  near(r2.mesh.offset, 0.006, 1e-12, "two areals already there: 3 × 2 mm");
  const r9 = S.cutSurface({ contour: sq, normals: ups(4), stack: 9 }, plane());
  near(r9.mesh.offset, 0.01, 1e-12, "nine already there: at most × 5");
  const r0 = S.cutSurface({ contour: sq, normals: ups(4), offset: 0 }, plane());
  near(r0.mesh.offset, 0, 0, "offset 0: on the RM");
  const big = S.cutSurface({ contour: sq, normals: ups(4), offset: 0.5 }, plane());
  near(big.mesh.offset, S.SURF_TOL.offsetMax, 0, "offset capped at 1 cm");
}

// ── 7 · EM Tools' classifier ────────────────────────────────────────────────
{
  const a = S.classifySurface([[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], ups(4));
  ok(a.scenario === "A" && a.planarity < 1e-12, "classifier: a flat square is A");
  const b = S.classifySurface([[0, 0, 0], [1, 0, 0], [1, 0.2, 1], [0, 0.2, 1]], [[0, 1, 0], [0, 1, 0], [0, 0.6, 0.8], [0, 0.6, 0.8]]);
  ok(b.scenario === "B" && b.strategy === "SHRINKWRAP", `classifier: a bent strip is B (${b.normalVariation.toFixed(1)}°)`);
  const c = S.classifySurface([[0, 0, 0], [1, 0, 0], [1, 1, 1], [0, 1, 1], [0.5, 2, 0]], [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0]]);
  ok(c.scenario === "C" && c.strategy === "BOOLEAN", "classifier: normals opposed is C");
}

// ── 8 · edits, inputs read back, signature, models, the mesh packed ─────────
{
  const inp = { contour: [P(0, 0, 0, { note: "angolo" }), P(1, 0, 0), P(1, 0, 1), P(0, 0, 1)], normals: ups(4), offset: 0.002 };
  const e1 = S.editSurface(inp, { op: "set", k: 0, to: P(-0.1, 0, 0) });
  ok(e1.ok && e1.input.contour[0].p[0] === -0.1 && e1.input.contour[0].note === "angolo", "edit: a point moved keeps its note");
  const e2 = S.editSurface(inp, { op: "insert", after: 1, at: P(1.2, 0, 0.5), normal: UP });
  ok(e2.ok && e2.input.contour.length === 5 && e2.input.contour[2].p[0] === 1.2 && e2.input.normals.length === 5, "edit: a point inserted after the 2nd");
  const e3 = S.editSurface(e2.input, { op: "remove", k: 2 });
  ok(e3.ok && e3.input.contour.length === 4, "edit: a point taken away");
  const e4 = S.editSurface(inp, { op: "remove", k: 0 });
  const e5 = S.editSurface(e4.input, { op: "remove", k: 0 });
  ok(e4.ok && !e5.ok && e5.why === "too_few", "edit: three points stay");
  ok(!S.editSurface(inp, { op: "set", k: 9, to: P(0, 0, 0) }).ok, "edit: out of range refused");
  // a point inserted on a side across the cylinder's curve: lifted onto the surface
  {
    const cyl = halfCylinder({ r: 2 });
    const fr = S.surfaceFrame([[0, 2 * Math.cos(-0.6), 2 * Math.sin(-0.6)], [1, 2 * Math.cos(-0.6), 2 * Math.sin(-0.6)], [1, 2 * Math.cos(0.6), 2 * Math.sin(0.6)], [0, 2 * Math.cos(0.6), 2 * Math.sin(0.6)]], [[0, 0.8, -0.6], [0, 0.8, 0.6]]);
    const mid = [0.5, 2 * Math.cos(0.6), 0];            // the chord's midpoint, 0.35 m inside the curve
    const up2 = S.surfaceLift(mid, cyl, fr);
    ok(up2 && Math.abs(Math.hypot(up2[1], up2[2]) - 2) < 1e-3 && Math.abs(up2[0] - 0.5) < 1e-9, "a point inserted on a side: lifted onto the surface under it");
    ok(S.surfaceLift([9, 0, 0], cyl, fr) === null, "…none under it: null");
  }
  ok(S.surfaceSides(inp.contour).length === 4 && S.surfaceSides(inp.contour)[3].p[2] === 0.5, "the sides' midpoints (the «+» handles)");
  const back = S.readSurfaceInput(JSON.parse(JSON.stringify(inp)));
  ok(back && back.contour.length === 4 && back.contour[0].note === "angolo" && back.offset === 0.002 && back.normals.length === 4, "inputs read back");
  ok(S.readSurfaceInput({ contour: [{ p: [0, 0] }] }) === null && S.readSurfaceInput(null) === null, "not an areal: null");
  ok(S.surfaceSig(inp) !== S.surfaceSig(e1.input) && S.surfaceSig(inp) === S.surfaceSig(JSON.parse(JSON.stringify(inp))), "signature");
  ok(JSON.stringify(S.surfaceModels([P(0, 0, 0), P(1, 0, 0, { rm: "rm2" }), P(1, 0, 1)])) === '["rm1","rm2"]', "the models under the contour (two: refused by the tool)");
  const r = S.cutSurface(inp, plane());
  const pk = S.packMesh(r.mesh.positions, r.mesh.indices);
  const up = S.unpackMesh(JSON.parse(JSON.stringify(pk)));
  ok(up && up.indices.length === r.mesh.indices.length && up.indices.every((v, i) => v === r.mesh.indices[i]), "the mesh packed and read back: triangles");
  ok(up && up.positions.every((v, i) => Math.abs(v - r.mesh.positions[i]) < 1e-6), "…vertices (float32, local)");
  ok(pk.nt === r.mesh.stats.triangles && pk.nv === r.mesh.stats.vertices, "…its counts");
  ok(S.unpackMesh({ p: "AAAA", i: "AAAA" }) === null, "a broken packed mesh: null");
}

// ── 9 · a heavy RM: time ────────────────────────────────────────────────────
{
  const big = plane({ s: 0.01 });                   // 400 × 400 × 2 = 320 000 triangles
  const t0 = performance.now();
  const r = S.cutSurface({ contour: [P(-0.5, 0, -0.5), P(0.5, 0, -0.5), P(0.7, 0, 0.3), P(0, 0, 0.6), P(-0.6, 0, 0.2)], normals: ups(5) }, big);
  const ms = performance.now() - t0;
  ok(r.ok, "320 000 triangles: cut");
  ok(ms < 4000, `320 000 triangles: ${ms.toFixed(0)} ms, ${r.mesh.stats.triangles} triangles in the areal`);
  console.log(`  · heavy RM: ${r.mesh.stats.source} triangles given, ${r.mesh.stats.candidates} under the contour, areal ${r.mesh.stats.triangles} triangles (${r.mesh.stats.whole} whole, ${r.mesh.stats.clipped} clipped), ${ms.toFixed(0)} ms`);
}


// ── 10 · MICRO-PT126 · the preview's side, on a wall's face (measured) ──────
// A synthetic facing 4 × 3 m (relief of a few cm, mortar joints 3 cm deep, a
// 2 cm mesh, normal +z). Before: the elastic side was draped on the plane of
// its own three points (last, pointer, first) — nearly aligned after every
// click, the plane turned up to 89° and the side ran across far triangles (68
// of 936 previews astray, up to 80 cm off, 94 × the chord). Now: the
// contour's frame (or the clicked normals'), the pointer on the model, the
// side continuous in depth: no preview longer than 1.6 × its chord, with 1 to
// 4 points and the pointer in every direction.
{
  let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const N = 200, M = 150, W = 4, H = 3, z = [];
  for (let i = 0; i <= N; i++) { z[i] = []; for (let j = 0; j <= M; j++) { const x = i * W / N, y = j * H / M;
    const jx = Math.abs((x % 0.5) - 0.25) > 0.235, jy = Math.abs((y % 0.3) - 0.15) > 0.135;
    z[i][j] = 0.03 * Math.sin(3 * x) * Math.cos(2 * y) + (jx || jy ? -0.03 : 0) + 0.004 * rnd(); } }
  const Pw = []; const v = (i, j) => [i * W / N, j * H / M, z[i][j]];
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) Pw.push(...v(i, j), ...v(i + 1, j), ...v(i + 1, j + 1), ...v(i, j), ...v(i + 1, j + 1), ...v(i, j + 1));
  const wall = { positions: new Float64Array(Pw) };
  const on = (x, y) => v(Math.min(N, Math.round(x / W * N)), Math.min(M, Math.round(y / H * M)));
  const plen = (p) => { let l = 0; for (let i = 1; i < p.length; i++) l += Math.hypot(...p[i].map((c, k) => c - p[i - 1][k])); return l; };
  const cont = [on(1, 1), on(2.5, 1.1), on(2.9, 2.0), on(1.4, 2.3)], nz = cont.map(() => [0, 0, 1]);
  let tot = 0, worst = 0, worstOld = 0, astrayOld = 0, worstTri = 0, offModel = 0;
  for (const np of [1, 2, 3, 4]) {
    const pts = cont.slice(0, np), no = nz.slice(0, np), last = pts[np - 1];
    const fr = S.surfaceFrame(pts, no);
    ok(fr && Math.abs(fr.n[2]) > 0.95, `${np} point(s): the contour's frame faces the wall (n·z ${fr && fr.n[2].toFixed(3)})`);
    for (let r = 0.02; r <= 0.9; r *= 1.35) for (let a = 0; a < 360; a += 5) {
      const x = last[0] + r * Math.cos(a * Math.PI / 180), y = last[1] + r * Math.sin(a * Math.PI / 180);
      if (x < .1 || y < .1 || x > 3.9 || y > 2.9) continue;
      tot++;
      // the pointer: the ray from the viewer (2 m in front, a little aside) through the plane's point, ON the model
      const eye = [x + 0.3, y - 0.2, 2];
      const tgt = [x, y, 0];
      const d0 = tgt.map((c, k) => c - eye[k]); const dl = Math.hypot(...d0); const dir = d0.map((c) => c / dl);
      const hit = S.surfaceRayHit(eye, dir, wall, fr);
      if (!hit) { offModel++; continue; }
      const h = hit.p;
      const c1 = Math.hypot(...h.map((q, k) => q - last[k]));
      const side = S.drapePath([last, h], false, wall, fr);
      worst = Math.max(worst, plen(side) / Math.max(c1, 1e-9));
      if (np >= 2) {
        const c2 = Math.hypot(...h.map((q, k) => q - pts[0][k]));
        const closing = S.drapePath([h, pts[0]], false, wall, fr);
        worst = Math.max(worst, plen(closing) / Math.max(c2, 1e-9));
      }
      // surfaceFrame itself made robust: even the elastic side's three points give a sound plane now
      const el = np > 1 ? [last, h, pts[0]] : [last, h];
      const f3 = S.surfaceFrame(el, no);
      worstTri = Math.max(worstTri, plen(S.drapePath([last, h], false, wall, f3)) / Math.max(c1, 1e-9));
      // what it was: the plane of the three points, no normals guard
      if (el.length >= 3) {
        const c = el.reduce((q, p) => q.map((cc, k) => cc + p[k] / 3), [0, 0, 0]);
        const e1 = el[0].map((q, k) => q - el[1][k]), e2 = el[2].map((q, k) => q - el[1][k]);
        let nn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const L = Math.hypot(...nn);
        if (L > 1e-12) {
          nn = nn.map((q) => q / L); if (nn[2] < 0) nn = nn.map((q) => -q);
          let u = [nn[2], 0, -nn[0]]; const lu = Math.hypot(...u) || 1; u = u.map((q) => q / lu);
          const vv = [nn[1] * u[2] - nn[2] * u[1], nn[2] * u[0] - nn[0] * u[2], nn[0] * u[1] - nn[1] * u[0]];
          const old = S.drapePath([last, h], false, wall, { c, n: nn, u, v: vv, rms: 0, max: 0 });
          const ratio = plen(old) / Math.max(c1, 1e-9);
          worstOld = Math.max(worstOld, ratio);
          if (ratio > 1.6) astrayOld++;
        }
      }
    }
  }
  ok(offModel === 0, `the pointer on the model in every probe (${offModel} off)`);
  // a click INSIDE a mortar joint: its triangle's normal is tilted, the surface's around it is not
  {
    const j = on(2.5, 1.1);                    // x = 2.5: a vertical joint
    const tilted = [[0.83, 0, 0.56], [0.83, 0, 0.56]];
    const nn = S.surfaceNormalNear([j], wall, 0.15, tilted[0]);
    ok(nn && nn[2] > 0.97, `a click in a joint: the mean normal around it faces the wall (n·z ${nn && nn[2].toFixed(3)}; the click's own 56° off)`);
    const two = [on(1, 1), j];
    const fBad = S.surfaceFrame(two, tilted), fGood = S.surfaceFrame(two, two.map(() => nn));
    const hp = on(2.5, 1.45);
    const bad = plen(S.drapePath([j, hp], false, wall, fBad)) / Math.hypot(...hp.map((q, k) => q - j[k]));
    const good = plen(S.drapePath([j, hp], false, wall, fGood)) / Math.hypot(...hp.map((q, k) => q - j[k]));
    ok(good <= 1.6, `…the side along the joint drawn in that plane: ${good.toFixed(2)} × the chord (in the click's own plane ${bad.toFixed(2)} ×)`);
  }
  ok(worst <= 1.6, `no preview longer than 1.6 × its chord: worst ${worst.toFixed(3)} over ${tot} pointers (1–4 points, every direction)`);
  ok(worstTri <= 1.6, `surfaceFrame of the elastic side's own points, made robust: worst ${worstTri.toFixed(3)}`);
  ok(astrayOld > 0, `the old plane of three points measured astray (${astrayOld} previews over 1.6 ×, worst ${worstOld.toFixed(1)} ×)`);
  console.log(`  · preview on the facing: ${tot} pointers, worst ${worst.toFixed(3)} × the chord (before: ${astrayOld} over 1.6 ×, worst ${worstOld.toFixed(1)} ×)`);

  // surfaceFrame: aligned points (a thin strip) or a plane turned from the normals → the normals' plane
  const fa = S.surfaceFrame([[0, 0, 0], [1, 0.001, 0.02], [2, 0, 0]], [[0, 0, 1], [0, 0, 1], [0, 0, 1]]);
  ok(fa && fa.n[2] > 0.999, "aligned points: the plane of the clicked normals");
  const fb = S.surfaceFrame([[0, 0, 0], [1, 0, 0], [0, 1, 0]], [[0, 0.95, 0.31], [0, 0.95, 0.31], [0, 0.95, 0.31]]);
  ok(fb && fb.n[1] > 0.9, "a fitted plane 72° from the normals clicked: the normals' plane");
  const fc = S.surfaceFrame([[0, 0, 0], [1, 0, 0], [0, 1, 0]], [[0, 0.3, 0.95], [0, 0.3, 0.95], [0, 0.3, 0.95]]);
  ok(fc && fc.n[2] > 0.999, "…17° from them: the contour's own mean plane");

  // the ray: the nearest of two layers, null off the triangles
  const two = merge(plane({ h: 0 }), plane({ h: 0.5 }));
  const fr2 = S.surfaceFrame([[0, 0, 0], [1, 0, 0], [0, 0, 1]], ups(3));
  const hh = S.surfaceRayHit([0.2, 3, 0.3], [0, -1, 0], two, fr2);
  ok(hh && Math.abs(hh.p[1] - 0.5) < 1e-9 && hh.n[1] > 0.99, "the ray: the nearest layer, its normal towards the viewer");
  ok(S.surfaceRayHit([9, 3, 9], [0, -1, 0], two, fr2) === null, "…off the triangles: null");
  const slant = [0.6, -0.8, 0];
  const hs = S.surfaceRayHit([-0.5, 2, 0.1], slant, plane({ h: 0 }), fr2);
  ok(hs && Math.abs(hs.p[1]) < 1e-9 && Math.abs(hs.p[0] - 1.0) < 1e-9, "…a slanting ray: where it crosses the surface, not under its plane point");

  // continuity: a side over a ledge 3 cm above a lower layer does not hop between them
  {
    const low = plane({ h: 0, x0: -2, x1: 2 });
    const ledge = plane({ h: 0.004, x0: 0.3, x1: 0.6, z0: -2, z1: 2 });   // a thin plate 4 mm above, under the middle of the side
    const p2 = S.drapePath([[-1, 0, 0.05], [1.5, 0, 0.05]], false, merge(low, ledge), fr2);
    ok(p2.every((p) => Math.abs(p[1]) < 1e-9), "continuity: the side stays on the layer it started on (a plate 4 mm above under it is not hopped onto)");
    const step = merge(plane({ h: 0, x0: -2, x1: 0.5 }), plane({ h: 0.2, x0: 0.5, x1: 2 }));
    const p3 = S.drapePath([[-1, 0, 0.05], [1.5, 0.2, 0.05]], false, step, fr2);
    ok(p3[0][1] === 0 && p3[p3.length - 1][1] === 0.2 && p3.length >= 3, "…a real step (20 cm): the side reaches the other layer, straight across the edge");
  }

  // fluid: the time of one move (a ray, two sides draped) on a heavy wall, the index built once
  {
    const big = plane({ s: 0.006, x0: -1.2, x1: 1.2, z0: -1.2, z1: 1.2 });   // 400 × 400 × 2 = 320 000 triangles
    const frB = S.surfaceFrame([[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.4, 0, 0.4]], ups(3));
    const t0 = performance.now();
    S.surfaceRayHit([0, 2, 0], [0, -1, 0], big, frB);
    const first = performance.now() - t0;
    const t1 = performance.now();
    const K = 60;
    for (let k = 0; k < K; k++) {
      const a = (k / K) * 2 * Math.PI, x = 0.8 * Math.cos(a), zz = 0.8 * Math.sin(a);
      const hp = S.surfaceRayHit([x, 2, zz], [0, -1, 0], big, frB).p;
      S.drapePath([[0.4, 0, 0.4], hp], false, big, frB);
      S.drapePath([hp, [-0.5, 0, -0.5]], false, big, frB);
    }
    const per = (performance.now() - t1) / K;
    ok(per < 25, `a move on 320 000 triangles: ${per.toFixed(1)} ms (the index built once, ${first.toFixed(0)} ms)`);
    console.log(`  · a move of the pointer on 320 000 triangles: ${per.toFixed(1)} ms (index once: ${first.toFixed(0)} ms)`);
  }
}

// ---------- 11 · MICRO-PT126 p.3: separate and join, on triangles ----------
{
  // a grid of w × h unit squares on the plane z = 0 (two triangles each), shifted by (ox, oy)
  const grid = (w, h, ox = 0, oy = 0, z = 0) => {
    const positions = [], indices = [];
    for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) positions.push(ox + i, oy + j, z);
    const id = (i, j) => j * (w + 1) + i;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) indices.push(id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j), id(i + 1, j + 1), id(i, j + 1));
    return { positions, indices };
  };
  const fr = { c: [0, 0, 0], n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], rms: 0, max: 0 };
  const A = grid(4, 3);
  const mA = S.meshMeasures(A);
  ok(mA.area === 12 && mA.triangles === 24 && mA.islands === 1 && mA.loops === 1 && mA.perimeter === 14, "measures of a 4 × 3 sheet: 12 m², 24 triangles, one island, one border of 14 m");
  // separate the left column (triangles of i = 0)
  const sel = []; for (let j = 0; j < 3; j++) sel.push(j * 8, j * 8 + 1);
  const sp = S.separateMesh(A, sel);
  const mp = S.meshMeasures(sp.part), mr = S.meshMeasures(sp.rest);
  ok(mp.area + mr.area === 12 && mp.triangles + mr.triangles === 24 && mp.area === 3, `separate: ${mp.area} + ${mr.area} = 12 m², ${mp.triangles} + ${mr.triangles} triangles (no hole, no overlap)`);
  ok(S.separateMesh(A, []) === null && S.separateMesh(A, Array.from({ length: 24 }, (_, i) => i)) === null, "separate: nothing chosen, or everything, is not a separation");
  // join the two back: one sheet again, nothing doubled
  const j1 = S.joinMeshes([sp.rest, sp.part], fr);
  const mj = S.meshMeasures(j1);
  ok(Math.abs(mj.area - 12) < 1e-9 && mj.triangles === 24 && mj.islands === 1 && j1.overlap < 1e-9, `join of the two parts: one island, 12 m², 24 triangles, overlap ${j1.overlap}`);
  ok(S.contoursOfMesh(j1).length === 1 && S.contoursOfMesh(j1)[0].length === 4, "its contour read off the triangles: one ring, the four corners (the collinear points simplified away)");
  // two islands far apart stay two islands
  const j2 = S.joinMeshes([grid(2, 2), grid(2, 2, 5, 0)], fr);
  const m2 = S.meshMeasures(j2);
  ok(m2.islands === 2 && m2.area === 8 && S.contoursOfMesh(j2).length === 2, "join of two islands apart: one shape, two islands, two contours, 8 m²");
  // an area covered twice is kept once (the second sheet overlaps the first by 1 × 2)
  const j3 = S.joinMeshes([grid(2, 2), grid(2, 2, 1, 0)], fr);
  const m3 = S.meshMeasures(j3);
  ok(Math.abs(m3.area - 6) < 1e-9 && Math.abs(j3.overlap - 2) < 1e-9 && m3.islands === 1, `join with an overlap: ${m3.area.toFixed(3)} m² (4 + 4 − 2), the 2 m² covered twice kept once`);
  // the same footprint on another layer (10 cm in front) is not an overlap: both kept
  const j4 = S.joinMeshes([grid(2, 2), grid(2, 2, 0, 0, 0.1)], fr);
  ok(Math.abs(S.meshMeasures(j4).area - 8) < 1e-9 && j4.overlap === 0, "join of two layers 10 cm apart: both kept (another surface, not a double cover)");
  // islands found by shared position (welded), not by index
  const isl = S.meshIslands(j2);
  ok(isl.count === 2, "meshIslands: two");
}

// ---------- 12 · MICRO-PT129: the rings of an areal, as s3Dgraphy 1.6.0.dev245 reads them ----------
{
  const R = await load("surface-rings.ts");
  const { spawnSync } = await import("node:child_process");
  const fs = await import("node:fs");
  const S3D = new URL("../../../s3Dgraphy/src", import.meta.url).pathname;
  const grid = (w, h, ox = 0, oy = 0, z = 0, skip = null) => {
    const positions = [], indices = [];
    for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) positions.push(ox + i, oy + j, z);
    const id = (i, j) => j * (w + 1) + i;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      if (skip && skip(i, j)) continue;
      indices.push(id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j), id(i + 1, j + 1), id(i, j + 1));
    }
    return { positions, indices };
  };
  const along = (r, n) => { const v = R.ringVectorArea(r); return v[0] * n[0] + v[1] * n[1] + v[2] * n[2]; };
  ok(R.datamodelHasRings() && R.ringCrossTolerance() === 0.01 && R.inlineMax() === 500 && R.stitchTolerance() === 1e-6,
    "the datamodel 1.6.93 declares rings; ring_cross_tolerance 0.01, inline_max_vertices 500, stitch_tolerance 1e-6 read from it");
  // an annulus: a 4 × 4 sheet without its central 2 × 2 → one island, one hole
  const ann = grid(4, 4, 0, 0, 0, (i, j) => i >= 1 && i <= 2 && j >= 1 && j <= 2);
  const ra = R.meshRings(ann, [0, 0, 1]);
  ok(ra.rings.length === 2 && ra.holes === 1 && along(ra.rings[0], [0, 0, 1]) > 0 && along(ra.rings[1], [0, 0, 1]) < 0,
    "the rings of an annulus: the outer counter-clockwise around the facing, the hole clockwise");
  near(R.ringsArea(ra.rings), 12, 1e-9, "its area: the island less the hole");
  near(R.ringsPerimeter(ra.rings), 24, 1e-9, "its perimeter: both borders");
  ok(R.ringProblems(ra.rings).length === 0, "one surface for s3Dgraphy's rules");
  // seen from behind: the windings follow the facing given
  const rb = R.meshRings(ann, [0, 0, -1]);
  ok(along(rb.rings[0], [0, 0, -1]) > 0 && along(rb.rings[1], [0, 0, -1]) < 0, "facing −z: the largest counter-clockwise around −z, the hole the other way");
  // two islands and a hole in the larger: islands from the largest, each followed by its holes
  const two = { positions: [...ann.positions, ...grid(1, 1, 6, 0).positions], indices: [...ann.indices, ...grid(1, 1, 6, 0).indices.map((i) => i + 25)] };
  const r2 = R.meshRings(two, [0, 0, 1]);
  ok(r2.rings.length === 3 && Math.abs(R.ringArea(r2.rings[0]) - 16) < 1e-9 && Math.abs(R.ringArea(r2.rings[1]) - 4) < 1e-9 && Math.abs(R.ringArea(r2.rings[2]) - 1) < 1e-9,
    "two islands, a hole: the order WKT writes (16 m² island, its 4 m² hole, the 1 m² island)");
  // a dense border over the budget: simplified until ≤ 500 vertices
  const disc = { positions: [0, 0, 0], indices: [] };
  const N = 1200;
  for (let k = 0; k < N; k++) { const a = 2 * Math.PI * k / N; disc.positions.push(Math.cos(a), Math.sin(a), 0); }
  for (let k = 0; k < N; k++) disc.indices.push(0, 1 + k, 1 + ((k + 1) % N));
  const rd = R.meshRings(disc, [0, 0, 1], { tol: 0.00001 });
  ok(rd.rings[0].length <= 500 && rd.rings[0].length >= 16 && rd.tol > 0.00001, `a border of ${N} vertices: ${rd.rings[0].length} kept (tolerance ${rd.tol.toFixed(5)} m), under inline_max_vertices`);
  // what is refused, in s3Dgraphy's words, and what is written instead
  const sq = [[0, 0, 0], [4, 0, 0], [4, 4, 0], [0, 4, 0]];
  const crossing = [[3, 3, 0], [6, 3, 0], [6, 6, 0], [3, 6, 0]];
  ok(R.ringProblems([sq, crossing])[0]?.startsWith("rings 0 and 1 cross"), "two rings that cross: refused");
  ok(R.ringProblems([sq, crossing.map((p) => [p[0], p[1], 0.1])]).length === 0, "the same 10 cm in front: another layer, not a crossing");
  ok(R.ringProblems([sq, [[10, 10, 0], [10, 11, 0], [11, 11, 0], [11, 10, 0]]])[0] === "ring 1 is a hole (clockwise) that lies in no island", "a hole in no island: refused");
  const wr = R.writableRings([sq, crossing]);
  ok(wr.rings.length === 1 && wr.dropped === 1 && wr.why.length === 1, "writable: the crossing ring left out, said");
  const wh = R.writableRings([...ra.rings, [[10, 10, 0], [10, 11, 0], [11, 11, 0], [11, 10, 0]]]);
  ok(wh.rings.length >= 1 && wh.dropped >= 1, "writable: a stray hole left out");
  // the region's data and id, and read back
  const d1 = R.surfaceRegionData("RM", r2.rings);
  ok(Array.isArray(d1.rings) && d1.rings.length === 3 && d1.coords === d1.rings[0] && d1.vertex_count === r2.rings.reduce((s, r) => s + r.length, 0) && Math.abs(d1.area - 13) < 1e-9,
    "the region's data: coords the first ring, rings all three, vertex_count every ring's, area 16 − 4 + 1");
  ok(JSON.stringify(R.regionRings(JSON.parse(JSON.stringify(d1)))) === JSON.stringify(r2.rings), "read back: the same rings");
  const d0 = R.surfaceRegionData("RM", [sq]);
  ok(!("rings" in d0) && JSON.stringify(Object.keys(d0)) === JSON.stringify(["geometry_kind", "coords", "vertex_count", "area", "perimeter", "unit", "area_unit", "crs", "resource_id"]),
    "one ring: written as before, without rings, the keys in place_reading's order");
  // parity with s3Dgraphy (the sibling checkout): place_reading's node and id, ring_problems, the em.json reader
  if (fs.existsSync(`${S3D}/s3dgraphy/annotation/reading.py`)) {
    const cases = { one: [sq], three: r2.rings, ann: ra.rings, disc: rd.rings, wkt: [ra.rings[1], ra.rings[0]] };
    const py = `
import sys, json
sys.path.insert(0, ${JSON.stringify(S3D)})
from s3dgraphy.graph import Graph
from s3dgraphy.nodes.extractor_node import ExtractorNode
from s3dgraphy.annotation.reading import place_reading
from s3dgraphy.nodes.annotation_region_node import ring_problems
from s3dgraphy import api
cases = json.loads(sys.stdin.read())
out = {}
for k, rings in cases["rings"].items():
    g = Graph("g"); g.add_node(ExtractorNode(node_id="x", name="D.01"))
    geo = {"geometry_kind": "surface", "vertices": rings[0]}
    if len(rings) > 1: geo["rings"] = rings
    r = place_reading(g, "x", "RM", geo)
    n = g.find_node_by_id(r.region_id)
    out[k] = {"id": r.region_id, "data": n.data}
out["problems"] = [ring_problems(x) for x in cases["problems"]]
doc = cases["doc"]
g, w = api.load_emjson(doc)
n = g.find_node_by_id(cases["rid"])
out["reread"] = {"type": getattr(n, "node_type", None), "rings": n.data.get("rings"), "coords": n.data.get("coords"), "warnings": [x for x in w if "annotation" in x or "ring" in x]}
again = api.graph_to_emjson(g)["graph"]
out["again"] = [x for x in again["nodes"] if x["id"] == cases["rid"]][0]["data"]
print(json.dumps(out))
`;
    const tsOf = Object.fromEntries(Object.entries(cases).map(([k, rs]) => { const o = R.orderRings(rs) ?? rs; return [k, { id: R.surfaceRegionId("RM", o), data: R.surfaceRegionData("RM", o) }]; }));
    const rid = tsOf.three.id;
    const doc = JSON.parse(fs.readFileSync(new URL("../testdata/TempluMare.em.json", import.meta.url), "utf8"));
    const gg = doc.graph ?? Object.values(doc.graphs ?? {})[0];
    gg.nodes.push({ id: "PT129-X", node_type: "extractor", name: "PT129.01", description: "", data: { point_type: "surface", purpose: "3D drawing on surface" } },
      { id: rid, node_type: "annotation_region", name: "PT129.01 · surface", description: "", data: { ...tsOf.three.data, resource_id: null } });
    delete gg.nodes[gg.nodes.length - 1].data.resource_id;
    gg.edges.push({ id: "PT129-E", source: "PT129-X", target: rid, edge_type: "extracted_from" });
    const problems = [[sq, crossing], [sq, crossing.map((p) => [p[0], p[1], 0.1])], [sq, [[10, 10, 0], [10, 11, 0], [11, 11, 0], [11, 10, 0]]], ra.rings];
    const r = spawnSync("python3", ["-I", "-c", py], { input: JSON.stringify({ rings: cases, problems, doc, rid }), env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" }, maxBuffer: 64 << 20 });
    if (r.status !== 0) console.log(String(r.stderr).slice(-2000));
    ok(r.status === 0, "s3Dgraphy answered");
    const P = JSON.parse(String(r.stdout));
    for (const k of Object.keys(cases)) {
      ok(P[k].id === tsOf[k].id, `${k}: the region's id is s3Dgraphy's (${P[k].id})`);
      const a = P[k].data, b = tsOf[k].data;
      ok(JSON.stringify(Object.keys(a)) === JSON.stringify(Object.keys(b)) && JSON.stringify(a.coords) === JSON.stringify(b.coords)
        && JSON.stringify(a.rings ?? null) === JSON.stringify(b.rings ?? null) && a.vertex_count === b.vertex_count
        && Math.abs(a.area - b.area) < 1e-9 && Math.abs(a.perimeter - b.perimeter) < 1e-9, `${k}: the region's data key for key as place_reading writes it`);
    }
    ok(JSON.stringify(P.problems) === JSON.stringify(problems.map((x) => R.ringProblems(x))), "ring_problems: the same sentences in both");
    ok(P.reread.type === "annotation_region" && JSON.stringify(P.reread.rings) === JSON.stringify(r2.rings) && P.reread.warnings.length === 0,
      "an em.json with the rings EMStudio writes, read by s3Dgraphy: the same rings, no warning");
    ok(JSON.stringify(P.again.rings) === JSON.stringify(r2.rings) && JSON.stringify(P.again.coords) === JSON.stringify(r2.rings[0]), "…and written back by it: the same");
  } else console.log("  · s3Dgraphy checkout not found: the parity half skipped");
}

console.log(`check-surface-annotation: ${n} checks passed`);
