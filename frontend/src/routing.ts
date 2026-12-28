// Orthogonal edge routing, yEd-style: squared polylines, arrowheads at the
// target, and "bridge" arcs where a horizontal run crosses a vertical run of
// another edge. Routes are cached per scene + edge-filter key and recomputed
// on any document mutation (scenes are rebuilt then).
import { visibleBoxOf, type Scene, type SceneEdge } from "./scene";
import { continuityRoute } from "./continuity";
import { outlineInset, type Box } from "./shape-geom";
import { nodeStyle } from "./palette";

/**
 * TOCCARE · an edge starts and ends on what is DRAWN (`visibleBoxOf`), not on the
 * node box: for a document the box is 90 wide around a 23 px sheet, and ports
 * spread along the box put the connector's foot in empty canvas. For every other
 * type the two rects coincide, so their routes do not change.
 */
function boxesOf(scene: Scene): Map<string, Box> {
  const m = new Map<string, Box>();
  for (const n of scene.byId.values()) m.set(n.id, visibleBoxOf(n));
  return m;
}

export interface EdgeRoute {
  /** polyline points, world space (first = source anchor, last = target) */
  pts: { x: number; y: number }[];
  /** per-segment bridge crossings: bridges[i] = xs on segment i (sorted) */
  bridges: number[][];
}

/** Edge types with no inherent direction — drawn without arrowheads. */
export const SYMMETRIC_EDGES = new Set([
  "has_same_time",
  "is_physically_equal_to",
  "equals",
  "bonded_to",
  "is_bonded_to",
  "contrasts_with",
]);

const EPS = 0.5;

/** MICRO-GLIFI-OVERLAY-CONTINUITA p.3 · the line of a continuity node to its
 *  unit (the BR's `continuity`): drawn straight, outside the routing of the
 *  other edges — it takes no port and makes no bridge. */
export function isContinuityEdge(scene: Scene, e: SceneEdge): boolean {
  return scene.byId.get(e.source)?.continuity?.unit === e.target
    || scene.byId.get(e.target)?.continuity?.unit === e.source;
}

/**
 * Port assignment: multiple edges leaving/entering the same node side get
 * distinct anchor positions spread along the side (yEd-style ports),
 * ordered by the position of the opposite endpoint so fans don't cross.
 */
function computePorts(scene: Scene, vb: Map<string, Box>): Map<string, number> {
  interface Slot {
    edge: number;
    end: "s" | "t";
    otherPos: number;
  }
  const sides = new Map<string, Slot[]>(); // `${nodeId}|${side}` → slots
  const push = (
    nodeId: string,
    side: string,
    edge: number,
    end: "s" | "t",
    otherPos: number,
  ): void => {
    const key = `${nodeId}|${side}`;
    if (!sides.has(key)) sides.set(key, []);
    sides.get(key)!.push({ edge, end, otherPos });
  };

  for (let i = 0; i < scene.edges.length; i++) {
    const e = scene.edges[i];
    if (isContinuityEdge(scene, e)) continue;
    const a = vb.get(e.source)!;
    const b = vb.get(e.target)!;
    if (b.y >= a.y + a.h - 2) {
      push(e.source, "bottom", i, "s", b.x + b.w / 2);
      push(e.target, "top", i, "t", a.x + a.w / 2);
    } else if (a.y >= b.y + b.h - 2) {
      push(e.source, "top", i, "s", b.x + b.w / 2);
      push(e.target, "bottom", i, "t", a.x + a.w / 2);
    } else if (b.x + b.w / 2 >= a.x + a.w / 2) {
      push(e.source, "right", i, "s", b.y + b.h / 2);
      push(e.target, "left", i, "t", a.y + a.h / 2);
    } else {
      push(e.source, "left", i, "s", b.y + b.h / 2);
      push(e.target, "right", i, "t", a.y + a.h / 2);
    }
  }

  // MICRO-GLIFI-OVERLAY-CONTINUITA p.3 · the side of a unit its continuity line
  // leaves from keeps its middle for that line: the other edges spread around it
  const reserved = new Set<string>();
  for (const n of scene.byId.values()) {
    const c = n.continuity;
    const u = c ? vb.get(c.unit) : undefined;
    if (!c || !u) continue;
    reserved.add(`${c.unit}|${n.y + n.h <= u.y ? "top" : "bottom"}`);
  }
  // distribute anchors along each side
  const ports = new Map<string, number>(); // `${edge}|${end}` → coordinate
  for (const [key, slots] of sides) {
    const nodeId = key.slice(0, key.lastIndexOf("|"));
    const side = key.slice(key.lastIndexOf("|") + 1);
    const n = vb.get(nodeId)!;
    slots.sort(
      (a, b) => a.otherPos - b.otherPos || a.edge - b.edge,
    );
    const m = slots.length;
    // with the middle reserved: m + 1 places, the one nearest the middle skipped
    const fs = reserved.has(key)
      ? (() => { const all = Array.from({ length: m + 1 }, (_, j) => (j + 1) / (m + 2));
          let mid = 0; all.forEach((f, j) => { if (Math.abs(f - 0.5) < Math.abs(all[mid] - 0.5)) mid = j; });
          return all.filter((_, j) => j !== mid); })()
      : null;
    slots.forEach((slot, k) => {
      const f = fs ? fs[k] : (k + 1) / (m + 1);
      const coord =
        side === "top" || side === "bottom" ? n.x + n.w * f : n.y + n.h * f;
      ports.set(`${slot.edge}|${slot.end}`, coord);
    });
  }
  return ports;
}

function routeOne(
  scene: Scene,
  si: number,
  ports: Map<string, number>,
  vb: Map<string, Box>,
): { x: number; y: number }[] {
  const e = scene.edges[si];
  const a = vb.get(e.source)!;
  const b = vb.get(e.target)!;
  const sp = ports.get(`${si}|s`);
  const tp = ports.get(`${si}|t`);
  const acx = sp ?? a.x + a.w / 2;
  const bcx = tp ?? b.x + b.w / 2;
  const acy = sp ?? a.y + a.h / 2;
  const bcy = tp ?? b.y + b.h / 2;

  // predominantly vertical when there is a real vertical gap
  if (b.y >= a.y + a.h - 2) {
    const y0 = a.y + a.h;
    const y1 = b.y;
    if (Math.abs(acx - bcx) < EPS)
      return [
        { x: acx, y: y0 },
        { x: bcx, y: y1 },
      ];
    const my = (y0 + y1) / 2;
    return [
      { x: acx, y: y0 },
      { x: acx, y: my },
      { x: bcx, y: my },
      { x: bcx, y: y1 },
    ];
  }
  if (a.y >= b.y + b.h - 2) {
    const y0 = a.y;
    const y1 = b.y + b.h;
    if (Math.abs(acx - bcx) < EPS)
      return [
        { x: acx, y: y0 },
        { x: bcx, y: y1 },
      ];
    const my = (y0 + y1) / 2;
    return [
      { x: acx, y: y0 },
      { x: acx, y: my },
      { x: bcx, y: my },
      { x: bcx, y: y1 },
    ];
  }
  // same vertical band → horizontal route (ports are y coordinates here)
  const sy = acy;
  const ty = bcy;
  // MICRO-PT144 · the foot on the OUTLINE, not on the box side (the hourglass)
  const inset = (id: string, bx: Box, side: "left" | "right", y: number): number =>
    outlineInset(nodeStyle(scene.byId.get(id)?.node.node_type).shape, bx, side, y);
  if (b.x + b.w / 2 >= a.x + a.w / 2) {
    const x0 = a.x + a.w - inset(e.source, a, "right", sy);
    const x1 = b.x + inset(e.target, b, "left", ty);
    if (Math.abs(sy - ty) < EPS || x1 <= x0)
      return [
        { x: x0, y: sy },
        { x: Math.max(x1, x0 + 4), y: ty },
      ];
    const mx = (x0 + x1) / 2;
    return [
      { x: x0, y: sy },
      { x: mx, y: sy },
      { x: mx, y: ty },
      { x: x1, y: ty },
    ];
  }
  const x0 = a.x + inset(e.source, a, "left", sy);
  const x1 = b.x + b.w - inset(e.target, b, "right", ty);
  if (Math.abs(sy - ty) < EPS || x0 <= x1)
    return [
      { x: x0, y: sy },
      { x: Math.min(x1, x0 - 4), y: ty },
    ];
  const mx = (x0 + x1) / 2;
  return [
    { x: x0, y: sy },
    { x: mx, y: sy },
    { x: mx, y: ty },
    { x: x1, y: ty },
  ];
}

// ───────────────────────── MICRO-PT115 §3 · a connector does not pass behind a unit

/**
 * E.D. (PT107, 23 Dec 2026): three units in a row, the edge between the two at
 * the ends ran straight behind the middle one and read as a chain A → B → C.
 * In the MATRIX (a scene with lanes) a route whose straight run crosses another
 * drawn node is taken AROUND it: the same side of the source it left from, the
 * same side of the target it enters (so the arrowhead points the same way), a
 * short stub into the free gap, a channel past the obstacles, the stub back.
 * Drawing only: nothing in the graph, nothing in the file; a route that
 * crosses nothing is the one of before, point for point.
 *
 * LIMITED where it would not help: the straight run crosses at most three
 * units (E.D.'s case is one; a long edge across a crowd keeps its line), the
 * channel must stay inside the band of
 * the lane(s) the two ends are in (a horizontal route), cross nothing itself
 * after a few tries, and not be much longer than the straight run (dense
 * Matrices: then the route of before, bridges and all). Groups (their outline
 * is meant to be entered) and the continuity glyphs (drawn on their unit) are
 * not obstacles, nor a node whose box holds one of the two ends or is held
 * by one (an edge INTO a group's box does not go around its members).
 */
const DETOUR_CLEAR = 10;      // the channel's distance from the obstacles
const DETOUR_TRIES = 4;       // obstacles added to the set, at most, per side
const DETOUR_CELL = 160;      // the grid of the obstacles' index
/** a straight run through more units than this is a long edge across a crowd:
 *  going around them all is a long excursion that reads worse (measured on the
 *  Basilica) — it keeps the route of before */
const DETOUR_MAX_CROSSED = 3;

interface Obstacles {
  boxes: Box[];
  ids: string[];
  grid: Map<string, number[]>;
}
function obstaclesOf(scene: Scene, vb: Map<string, Box>): Obstacles {
  const boxes: Box[] = [];
  const ids: string[] = [];
  const grid = new Map<string, number[]>();
  for (const n of scene.nodes) {
    if (scene.groupsById?.has(n.id) || n.continuity || (n as { collapsed?: boolean }).collapsed) continue;
    const b = vb.get(n.id);
    if (!b || !(b.w > 0 && b.h > 0)) continue;
    const k = boxes.length;
    boxes.push(b);
    ids.push(n.id);
    for (let gx = Math.floor(b.x / DETOUR_CELL); gx <= Math.floor((b.x + b.w) / DETOUR_CELL); gx++)
      for (let gy = Math.floor(b.y / DETOUR_CELL); gy <= Math.floor((b.y + b.h) / DETOUR_CELL); gy++) {
        const key = `${gx},${gy}`;
        const c = grid.get(key);
        if (c) c.push(k); else grid.set(key, [k]);
      }
  }
  return { boxes, ids, grid };
}

const inside = (o: Box, i: Box): boolean =>
  i.x >= o.x - 1 && i.y >= o.y - 1 && i.x + i.w <= o.x + o.w + 1 && i.y + i.h <= o.y + o.h + 1;

/** the obstacles an orthogonal polyline runs through (not those it touches) */
function hitsOf(pts: { x: number; y: number }[], ob: Obstacles, skip: (k: number) => boolean): number[] {
  const out = new Set<number>();
  for (let s = 0; s < pts.length - 1; s++) {
    const p = pts[s], q = pts[s + 1];
    const x0 = Math.min(p.x, q.x), x1 = Math.max(p.x, q.x), y0 = Math.min(p.y, q.y), y1 = Math.max(p.y, q.y);
    for (let gx = Math.floor(x0 / DETOUR_CELL); gx <= Math.floor(x1 / DETOUR_CELL); gx++)
      for (let gy = Math.floor(y0 / DETOUR_CELL); gy <= Math.floor(y1 / DETOUR_CELL); gy++)
        for (const k of ob.grid.get(`${gx},${gy}`) ?? []) {
          if (out.has(k) || skip(k)) continue;
          const b = ob.boxes[k];
          // strictly inside, 1 px in: a run along a border is not «behind»
          if (x1 > b.x + 1 && x0 < b.x + b.w - 1 && y1 > b.y + 1 && y0 < b.y + b.h - 1) out.add(k);
        }
  }
  return [...out];
}

const lengthOf = (pts: { x: number; y: number }[]): number => {
  let l = 0;
  for (let i = 0; i < pts.length - 1; i++) l += Math.abs(pts[i + 1].x - pts[i].x) + Math.abs(pts[i + 1].y - pts[i].y);
  return l;
};

/** the route around, or null (then the straight one stays) */
function detour(
  pts: { x: number; y: number }[], ob: Obstacles, skip: (k: number) => boolean,
  band: { y0: number; y1: number } | null,
): { x: number; y: number }[] | null {
  const first = hitsOf(pts, ob, skip);
  if (!first.length || first.length > DETOUR_MAX_CROSSED) return null;
  const P0 = pts[0], P1 = pts[pts.length - 1];
  // which side the route leaves from: vertical (top/bottom) or horizontal (left/right)
  const vertical = Math.abs(pts[1].x - P0.x) < EPS && Math.abs(pts[1].y - P0.y) > EPS;
  const base = lengthOf(pts);
  let best: { x: number; y: number }[] | null = null;
  for (const side of [-1, 1]) {
    const set = new Set(first);
    for (let t = 0; t < DETOUR_TRIES; t++) {
      const hb = [...set].map((k) => ob.boxes[k]);
      let cand: { x: number; y: number }[];
      if (vertical) {
        const down = P1.y > P0.y ? 1 : -1;
        // the stubs, in the free gap after the source and before the target
        const near = down > 0 ? Math.min(...hb.map((h) => h.y)) : Math.max(...hb.map((h) => h.y + h.h));
        const far = down > 0 ? Math.max(...hb.map((h) => h.y + h.h)) : Math.min(...hb.map((h) => h.y));
        const gapA = Math.abs(near - P0.y), gapB = Math.abs(P1.y - far);
        const sy = P0.y + down * Math.max(3, Math.min(16, gapA / 2));
        const ey = P1.y - down * Math.max(3, Math.min(16, gapB / 2));
        const xc = side < 0 ? Math.min(...hb.map((h) => h.x)) - DETOUR_CLEAR : Math.max(...hb.map((h) => h.x + h.w)) + DETOUR_CLEAR;
        cand = [P0, { x: P0.x, y: sy }, { x: xc, y: sy }, { x: xc, y: ey }, { x: P1.x, y: ey }, P1];
      } else {
        const right = P1.x > P0.x ? 1 : -1;
        const near = right > 0 ? Math.min(...hb.map((h) => h.x)) : Math.max(...hb.map((h) => h.x + h.w));
        const far = right > 0 ? Math.max(...hb.map((h) => h.x + h.w)) : Math.min(...hb.map((h) => h.x));
        const gapA = Math.abs(near - P0.x), gapB = Math.abs(P1.x - far);
        const sx = P0.x + right * Math.max(3, Math.min(16, gapA / 2));
        const ex = P1.x - right * Math.max(3, Math.min(16, gapB / 2));
        const yc = side < 0 ? Math.min(...hb.map((h) => h.y)) - DETOUR_CLEAR : Math.max(...hb.map((h) => h.y + h.h)) + DETOUR_CLEAR;
        if (band && (yc < band.y0 || yc > band.y1)) break;   // out of the lane: not this side
        cand = [P0, { x: sx, y: P0.y }, { x: sx, y: yc }, { x: ex, y: yc }, { x: ex, y: P1.y }, P1];
      }
      const more = hitsOf(cand, ob, skip);
      if (!more.length) {
        if (lengthOf(cand) <= 2 * base + 160 && (!best || lengthOf(cand) < lengthOf(best))) best = cand;
        break;
      }
      let grew = false;
      for (const k of more) if (!set.has(k)) { set.add(k); grew = true; }
      if (!grew) break;
    }
  }
  return best;
}

interface VSeg {
  x: number;
  y0: number;
  y1: number;
  owner: number;
}

export function routeScene(scene: Scene, visible: boolean[]): EdgeRoute[] {
  const vb = boxesOf(scene);
  const ports = computePorts(scene, vb);
  const cont = scene.edges.map((e) => isContinuityEdge(scene, e));
  // MICRO-PT115 §3 · the Matrix: a route through a unit goes around it
  const ob = scene.lanes.length ? obstaclesOf(scene, vb) : null;
  const laneOf = (bx: Box): { y0: number; y1: number } | null => {
    const cy = bx.y + bx.h / 2;
    const l = scene.lanes.find((x) => cy >= x.y && cy < x.y + x.height);
    return l ? { y0: l.y, y1: l.y + l.height } : null;
  };
  const routes: EdgeRoute[] = scene.edges.map((e, i) => {
    if (!cont[i]) {
      const pts = routeOne(scene, i, ports, vb);
      if (ob && visible[i] && e.source !== e.target) {
        const a = vb.get(e.source)!, b = vb.get(e.target)!;
        const skip = (k: number): boolean => {
          const id = ob.ids[k];
          if (id === e.source || id === e.target) return true;
          const o = ob.boxes[k];
          // a box holding an end (a container), or held by one (a group's member)
          return inside(o, a) || inside(o, b) || inside(a, o) || inside(b, o);
        };
        const la = laneOf(a), lb = laneOf(b);
        const band = la && lb ? { y0: Math.min(la.y0, lb.y0), y1: Math.max(la.y1, lb.y1) } : la ?? lb;
        const around = detour(pts, ob, skip, band);
        if (around) return { pts: around, bridges: [] };
      }
      return { pts, bridges: [] };
    }
    const brId = scene.byId.get(e.source)?.continuity ? e.source : e.target;
    const unitId = brId === e.source ? e.target : e.source;
    const pts = continuityRoute(vb.get(unitId)!, vb.get(brId)!);
    return { pts: brId === e.source ? pts : [...pts].reverse(), bridges: pts.map(() => []) };
  });

  // vertical segments of visible edges, sorted by x for fast range lookup
  const verticals: VSeg[] = [];
  routes.forEach((r, i) => {
    if (!visible[i] || cont[i]) return;
    for (let s = 0; s < r.pts.length - 1; s++) {
      const p = r.pts[s];
      const q = r.pts[s + 1];
      if (Math.abs(p.x - q.x) < EPS && Math.abs(p.y - q.y) > EPS) {
        verticals.push({
          x: p.x,
          y0: Math.min(p.y, q.y),
          y1: Math.max(p.y, q.y),
          owner: i,
        });
      }
    }
  });
  verticals.sort((a, b) => a.x - b.x);
  const xs = verticals.map((v) => v.x);
  const lowerBound = (x: number): number => {
    let lo = 0,
      hi = xs.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (xs[mid] < x) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };

  const MARGIN = 4; // don't draw bridges glued to a corner
  routes.forEach((r, i) => {
    if (!visible[i] || cont[i]) return;
    r.bridges = r.pts.map(() => []);
    for (let s = 0; s < r.pts.length - 1; s++) {
      const p = r.pts[s];
      const q = r.pts[s + 1];
      if (Math.abs(p.y - q.y) > EPS) continue; // not horizontal
      const y = p.y;
      const xlo = Math.min(p.x, q.x) + MARGIN;
      const xhi = Math.max(p.x, q.x) - MARGIN;
      if (xhi <= xlo) continue;
      const found: number[] = [];
      for (let k = lowerBound(xlo); k < verticals.length && xs[k] <= xhi; k++) {
        const v = verticals[k];
        if (v.owner === i) continue;
        if (y > v.y0 + MARGIN && y < v.y1 - MARGIN) found.push(v.x);
      }
      // sort along drawing direction
      found.sort(p.x <= q.x ? (a, b) => a - b : (a, b) => b - a);
      r.bridges[s] = found;
    }
  });

  return routes;
}

/** Trace a routed edge into the current path, with bridge bumps. */
export function traceRoute(
  ctx: CanvasRenderingContext2D,
  r: EdgeRoute,
  bridgeRadius: number,
  /** GRAFO REATTIVO · G8 · the world rect on screen [x0, y0, x1, y1]: a bump
   *  outside it is not drawn (a long edge of the layered Graph crosses hundreds
   *  of verticals, and its bumps off screen were the paint at 1:1) */
  view?: readonly [number, number, number, number],
): void {
  const pts = r.pts;
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let s = 0; s < pts.length - 1; s++) {
    const p = pts[s];
    const q = pts[s + 1];
    let xsOn = bridgeRadius > 0 ? (r.bridges[s] ?? []) : [];
    if (view && xsOn.length) {
      xsOn = p.y < view[1] || p.y > view[3] ? [] : xsOn.filter((bx) => bx >= view[0] && bx <= view[2]);
    }
    if (!xsOn.length || Math.abs(p.y - q.y) > EPS) {
      ctx.lineTo(q.x, q.y);
      continue;
    }
    const ltr = p.x <= q.x;
    // the bump: one quadratic whose apex is `bridgeRadius` above the line, as
    // the half circle's was (G8: an arc per crossing was the dearest call of a
    // dense paint; the curve is one segment and reads the same at this size)
    for (const bx of xsOn) {
      const r = ltr ? bridgeRadius : -bridgeRadius;
      ctx.lineTo(bx - r, p.y);
      ctx.quadraticCurveTo(bx, p.y - 2 * bridgeRadius, bx + r, p.y);
    }
    ctx.lineTo(q.x, q.y);
  }
}

/** The arrowhead's triangle added to the current path (a batch fills once). */
export function arrowheadPath(ctx: CanvasRenderingContext2D, r: EdgeRoute, size: number): void {
  const pts = r.pts;
  const tip = pts[pts.length - 1];
  const prev = pts[pts.length - 2];
  if (!tip || !prev) return;
  const dx = tip.x - prev.x;
  const dy = tip.y - prev.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  ctx.moveTo(tip.x, tip.y);
  ctx.lineTo(tip.x - ux * size - uy * size * 0.45, tip.y - uy * size + ux * size * 0.45);
  ctx.lineTo(tip.x - ux * size + uy * size * 0.45, tip.y - uy * size - ux * size * 0.45);
  ctx.closePath();
}

/** Filled arrowhead at the route end, pointing along the last segment. */
export function drawArrowhead(
  ctx: CanvasRenderingContext2D,
  r: EdgeRoute,
  size: number,
  color: string,
): void {
  const pts = r.pts;
  const tip = pts[pts.length - 1];
  const prev = pts[pts.length - 2];
  const dx = tip.x - prev.x;
  const dy = tip.y - prev.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  ctx.beginPath();
  ctx.moveTo(tip.x, tip.y);
  ctx.lineTo(tip.x - ux * size - uy * size * 0.45, tip.y - uy * size + ux * size * 0.45);
  ctx.lineTo(tip.x - ux * size + uy * size * 0.45, tip.y - uy * size - ux * size * 0.45);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}
