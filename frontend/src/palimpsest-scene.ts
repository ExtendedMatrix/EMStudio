/**
 * MICRO-PT36 (E.D., 11 Dec 2026: Palinsesto, Landscape Matrix e Matrix su UN
 * SOLO MOTORE) · THE PALIMPSEST AS A SCENE.
 *
 * EMBARGO (MICRO-SEG30): imported only by `functional-matrix.ts` (lab); no
 * text of its own.
 *
 * Until PT35 the Palimpsest was an SVG, its gestures read from its elements.
 * Now the layout of `functional-matrix.ts` (`placeLane` / `fmLaneRanks`, the
 * boxes of the patterns, unchanged) is written ONCE into a `Scene` in the
 * scene's world coordinates:
 *
 *  * the works are `SceneNode`s with `pattern` (the `PatternFacts` the Matrix
 *    already reads with `patternCircle`): a closed work is the circle the
 *    Matrix's rule places in its box; its sub-works are nodes too;
 *  * the members are INSTANCES (`instanceOf` the member, `functional` the work
 *    whose braces hold it); the open braces are the `FoDrawing` of the
 *    functional overlay (`FoBrace`, the same record `drawFunctionalBraces`
 *    reads);
 *  * the relations and the chain are `SceneEdge`s of types of their own
 *    (`fm_rel_<kind>`, `fm_chain`), their curves kept with them;
 *  * the lanes are the scene's `Lane`s: the Matrix's renderer draws them
 *    (`lane-engine.ts`, PT33) from here, no longer from the SVG.
 *
 * The scene is DRAWN on a canvas under the same viewport as the lanes (the
 * Matrix's bounds, `Viewport`), and it is TOUCHED by hit tests on its own
 * geometry (`palPick`): the circle of `patternCircle`, the rect of an
 * instance, the head row of a pair of braces — never by the element under the
 * pointer. Nothing new is drawn: the painter reproduces the SVG's marks one
 * by one (the same strings, the same dashes, the same colours of the page's
 * CSS), so the change on the screen is the engine's own (sharpness at every
 * zoom, one canvas instead of thousands of elements).
 *
 * MICRO-PT37 · the SVG is no longer in the page on the engine: every hit
 * carries what its SVG group said (`facts`: the `data-fm-*` / `data-lm-*` of
 * before, read by the checks through `fmGeom` / `lmGeom`) and its tooltip
 * (`tip`, the `<title>` of before, shown by the view under the pointer). The
 * SVG string is still produced (`fmSvg` / `lmSvg`) for the panel drawn
 * without the engine and for the drawing exported alone.
 *
 * The Landscape Matrix (`landscape-matrix.ts`) is a scene of the same kind:
 * its rows are hits of kind `row` (an identity a pattern's circle, a UT / −UT
 * the glyph of its type), its columns and chains kept in `pal.lm`.
 */
import type { Lane, Scene, SceneEdge, SceneNode } from "./scene";
import type { FoBrace, FoDrawing } from "./functional-overlay";
import type { PatternFacts } from "./pattern-canvas";
import { drawGlyph, glyphByKey } from "./glyphs";

/** a colour, or `--name|fallback`: a CSS variable of the page, read at paint */
export type Ink = string;
export interface PalFont { w: number; px: number; mono?: boolean; it?: boolean }

interface ItemBase {
  /** the opacity of the groups it is drawn in (dimmed, a declared chain…) */
  a: number;
  /** the top-level box it belongs to (moved by a drag, culled out of view) */
  box: string | null;
  /** an instance's key `fu:member` (faded while it is dragged) */
  inst?: string;
  /** a closed work's disc (its shadow while it is moved) */
  disc?: boolean;
}
export type PalItem = ItemBase & (
  | { k: "path"; d: string; stroke?: Ink; width?: number; dash?: number[]; cap?: CanvasLineCap;
      fill?: Ink; fillA?: number; strokeA?: number }
  | { k: "circle"; cx: number; cy: number; r: number; stroke?: Ink; width?: number; dash?: number[];
      fill?: Ink; fillA?: number; strokeA?: number }
  | { k: "text"; x: number; y: number; s: string; font: PalFont; ink: Ink; align?: CanvasTextAlign; rot?: boolean }
  /** where a unit is dropped (the jar): drawn only while a drop would land there */
  | { k: "area"; unit: string; d?: string; circle?: { cx: number; cy: number; r: number } }
  /** MICRO-PT43 · a glyph of the datamodel (`2d_glyphs.<key>`) in a box: the
   *  crown of a work is the HC1's, small */
  | { k: "glyph"; key: string; x: number; y: number; w: number; h: number }
);

export type PalHitKind = "bubble" | "sub" | "brace" | "inst" | "row" | "col";
/** MICRO-PT37 · what an SVG group said of a thing (its `data-*`), for the probes */
export type PalFacts = Record<string, string | number | boolean | null>;
/** a touchable thing of the scene, in draw order (the last on top) */
export interface PalHit {
  kind: PalHitKind;
  /** the work (bubble, sub, brace) or the member (inst) */
  id: string;
  /** inst: the work whose braces hold it */
  fu?: string;
  /** the work whose drawing holds this one (a sub's bubble, nested braces) */
  holder: string | null;
  /** the key of the top-level box it is drawn in */
  box: string | null;
  appearance: boolean;
  x: number; y: number; w: number; h: number;
  cx?: number; cy?: number; r?: number;
  /** bubble: the name's row under the circle */
  name?: { x: number; y: number; w: number; h: number };
  /** brace: the head row (taken to drag), the «−» */
  head?: number;
  fold?: { x: number; y: number; w: number; h: number } | null;
  /** a closed work (bubble) or a sub: the circle has a halo when selected */
  halo?: number;
  /** the words drawn for it (a drag's ghost) */
  label?: string;
  /** MICRO-PT37 · its tooltip (the SVG's `<title>` of before) */
  tip?: string;
  /** MICRO-PT37 · what its SVG group said (`data-fm-*` / `data-lm-*`) */
  facts?: PalFacts;
}
/** a top-level box of a lane, as `placeLane` placed it */
export interface PalBox {
  key: string; id: string; lane: string; x: number; y: number; w: number; h: number;
  pinned: boolean; appearance: boolean;
}
export interface PalEdgeGeo { d: string; temporal: boolean; hitW: number; pts: Array<[number, number]>;
  /** MICRO-PT37 · its tooltip and what its SVG group said */
  tip?: string; facts?: PalFacts }

/** the scene of a Palimpsest drawing */
export interface PalScene extends Scene {
  pal: {
    width: number; height: number;
    items: PalItem[];
    hits: PalHit[];
    boxes: Map<string, PalBox>;
    /** edge id → its curve (hit and paint) */
    curves: Map<string, PalEdgeGeo>;
    /** the drawing's left and right where boxes may be moved (fmSvg's L0 … L1) */
    left: number; right: number;
    /** MICRO-PT37 · the Landscape Matrix's own: its columns and its chains */
    lm?: PalLm;
  };
}
/** MICRO-PT37 · the columns (a site each) and the chains of a Landscape Matrix */
export interface PalLm {
  columns: Array<{ id: string; code: string; name: string; x: number }>;
  chains: Array<{ id: string; kind: string; former: string; latter: string; label: string }>;
  after: Array<{ id: string; earlier: string; later: string }>;
  spans: string[];
  /** the identities / UT drawn (rows, appearances included) */
  shown: number;
}

/** what a gesture is doing now (the painter shows it) */
export interface PalLive {
  moving?: Map<string, { dx: number; dy: number }>;
  drop?: { unit: string; ok: boolean } | null;
  dragging?: string | null;
  /** MICRO-PT37 · a moved box held at its lane's edge (the probes read it) */
  edge?: { lane: string; side: "top" | "bottom" } | null;
}

// ── the build (functional-matrix.ts's draw calls push here) ─────────────────

export class PalBuild {
  items: PalItem[] = [];
  hits: PalHit[] = [];
  nodes: SceneNode[] = [];
  braces: FoBrace[] = [];
  edges: SceneEdge[] = [];
  boxes = new Map<string, PalBox>();
  curves = new Map<string, PalEdgeGeo>();
  lanes: Lane[] = [];
  /** the state of the group being drawn */
  a = 1;
  box: string | null = null;
  holder: string | null = null;
  depth = 0;
  push(it: Omit<ItemBase, "a" | "box"> & Partial<ItemBase> & Record<string, unknown>): void {
    this.items.push({ a: this.a, box: this.box, ...it } as PalItem);
  }
  /** run `f` inside a group of opacity `alpha` (nested groups multiply) */
  group<T>(alpha: number, f: () => T): T {
    const a0 = this.a;
    this.a = a0 * alpha;
    try { return f(); } finally { this.a = a0; }
  }
  hit(h: Omit<PalHit, "holder" | "box"> & Partial<Pick<PalHit, "holder" | "box">>): void {
    this.hits.push({ holder: this.holder, box: this.box, ...h });
  }
  lm?: PalLm;
  scene(width: number, height: number, left: number, right: number): PalScene {
    const byId = new Map<string, SceneNode>();
    for (const n of this.nodes) if (!byId.has(n.id)) byId.set(n.id, n);
    const functional: FoDrawing = { braces: this.braces, borders: [], placed: 0, instances: [], rest: 0, stats: null };
    return {
      nodes: this.nodes, byId, edges: this.edges, lanes: this.lanes, functional,
      pal: { width, height, items: this.items, hits: this.hits, boxes: this.boxes, curves: this.curves, left, right,
             ...(this.lm ? { lm: this.lm } : {}) },
    };
  }
}

/** the numbers of an SVG `stroke-dasharray="…"` attribute ("" → solid) */
export function dashOfAttr(attr: string): number[] {
  const m = /stroke-dasharray="([^"]+)"/.exec(attr);
  return m ? m[1].trim().split(/[\s,]+/).map(Number).filter((n) => Number.isFinite(n)) : [];
}

/** a rect with rounded corners as path data (the SVG's `rx`) */
export function roundRectD(x: number, y: number, w: number, h: number, r: number): string {
  const q = Math.max(0, Math.min(r, w / 2, h / 2));
  if (!q) return `M${x},${y}H${x + w}V${y + h}H${x}Z`;
  return `M${x + q},${y}H${x + w - q}A${q},${q} 0 0 1 ${x + w},${y + q}V${y + h - q}A${q},${q} 0 0 1 ${x + w - q},${y + h}` +
    `H${x + q}A${q},${q} 0 0 1 ${x},${y + h - q}V${y + q}A${q},${q} 0 0 1 ${x + q},${y}Z`;
}
/** an ellipse as path data */
export function ellipseD(cx: number, cy: number, rx: number, ry: number): string {
  return `M${cx - rx},${cy}A${rx},${ry} 0 1 0 ${cx + rx},${cy}A${rx},${ry} 0 1 0 ${cx - rx},${cy}Z`;
}

/** points along a cubic (for the hit test of a curve) */
export function cubicPts(x1: number, y1: number, c1x: number, c1y: number, c2x: number, c2y: number, x2: number, y2: number, n = 24): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push([u * u * u * x1 + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * x2,
              u * u * u * y1 + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * y2]);
  }
  return out;
}

/** the PatternFacts of a work as the Palimpsest counts it (its radius: the
 *  members and the sub-works, `bubbleRadius` = `patternRadius`) */
export function palFacts(countAll: number, kids: number, evidence: PatternFacts["evidence"], role: string | null, empty: boolean): PatternFacts {
  return { units: countAll, sources: countAll + kids, subs: kids, evidence, role, unknown: empty };
}

// ── the hit test ───────────────────────────────────────────────────────────

export interface PalPick {
  /** the topmost thing under the point: a sub, an instance, a bubble, braces */
  top: PalHit | null;
  /** the innermost WORK under the point (a bubble or braces; a sub's bubble) */
  unit: PalHit | null;
  /** braces taken by their head row */
  head: PalHit | null;
  /** the «−» of a pair of braces */
  fold: string | null;
  /** on the line of a relation or of the chain */
  rel: string | null;
}

const inRect = (r: { x: number; y: number; w: number; h: number }, x: number, y: number, t = 0): boolean =>
  x >= r.x - t && x <= r.x + r.w + t && y >= r.y - t && y <= r.y + r.h + t;

function touches(h: PalHit, x: number, y: number, t: number): boolean {
  if (h.kind === "bubble" || h.kind === "sub") {
    const r = (h.r ?? 0) + (h.halo ?? 0);
    if (Math.hypot(x - h.cx!, y - h.cy!) <= r + t) return true;
    return !!h.name && inRect(h.name, x, y, t);
  }
  return inRect(h, x, y, t);
}

/** What is under the world point (wx, wy): the topmost first, as the SVG's
 *  element under the pointer was — `tol` (world units) a second pass for a
 *  near miss, as the Matrix's `hitTest`. */
export function palPick(s: PalScene, wx: number, wy: number, tol = 0): PalPick {
  const hits = s.pal.hits;
  const out: PalPick = { top: null, unit: null, head: null, fold: null, rel: null };
  for (const t of tol > 0 ? [0, tol] : [0]) {
    for (let i = hits.length - 1; i >= 0; i--) {
      const h = hits[i];
      if (!touches(h, wx, wy, t)) continue;
      if (!out.top) out.top = h;
      if (h.kind === "brace" && h.fold && inRect(h.fold, wx, wy, t) && !out.fold && out.top === h) out.fold = h.id;
      if (h.kind === "brace" && !out.head && out.top === h && wy <= h.y + (h.head ?? 0) + t) out.head = h;
      if (!out.unit) {
        if (h.kind === "bubble" || h.kind === "brace") out.unit = h;
        else if (h.kind === "sub" && h.holder) out.unit = hits.find((b) => b.kind === "bubble" && b.id === h.holder && b.box === h.box && touches(b, wx, wy, t + (b.r ?? 0))) ?? null;
      }
      if (out.top && out.unit) break;
    }
    if (out.top) break;
  }
  // the inst inside braces: its braces are the unit
  if (out.top?.kind === "inst" && (!out.unit || out.unit.kind !== "brace")) {
    out.unit = hits.find((b) => b.kind === "brace" && b.id === out.top!.fu && b.box === out.top!.box && inRect(b, wx, wy)) ?? out.unit;
  }
  // the lines of the relations and of the chain (over everything, never a drop)
  for (const [id, g] of s.pal.curves) {
    const r = g.hitW / 2 + tol;
    for (let i = 1; i < g.pts.length; i++) {
      const [ax, ay] = g.pts[i - 1], [bx, by] = g.pts[i];
      const dx = bx - ax, dy = by - ay;
      const L = dx * dx + dy * dy || 1;
      const u = Math.max(0, Math.min(1, ((wx - ax) * dx + (wy - ay) * dy) / L));
      if (Math.hypot(wx - (ax + u * dx), wy - (ay + u * dy)) <= r) { out.rel = id; break; }
    }
    if (out.rel) break;
  }
  return out;
}

/** the screen centre (relative to the view's origin) of a hit — the lasso */
export function hitCentre(h: PalHit): { x: number; y: number } {
  if (h.cx != null && h.cy != null) return { x: h.cx, y: h.cy };
  return { x: h.x + h.w / 2, y: h.y + h.h / 2 };
}

// ── the painter ────────────────────────────────────────────────────────────

const pathCache = new WeakMap<object, Path2D>();
function pathOf(it: { d?: string }): Path2D | null {
  if (!it.d || typeof Path2D === "undefined") return null;
  let p = pathCache.get(it);
  if (!p) { p = new Path2D(it.d); pathCache.set(it, p); }
  return p;
}

/** the page's colours and fonts, read once per paint */
function inkReader(el: HTMLElement): (ink: Ink | undefined) => string {
  const cs = getComputedStyle(el);
  const memo = new Map<string, string>();
  return (ink) => {
    if (!ink) return "transparent";
    if (!ink.startsWith("--")) return ink;
    let v = memo.get(ink);
    if (v === undefined) {
      const [name, fb] = ink.split("|");
      v = cs.getPropertyValue(name).trim() || fb || "#000";
      memo.set(ink, v);
    }
    return v;
  };
}

/** the layer of a scene's canvas: the scene painted once, at one zoom, over
 *  the panel and a margin; a pan only moves it (the paths are rasterised once,
 *  not at every frame — measured: the first pan of an open drawing fell to
 *  ~24 fps when every frame re-rasterised thousands of paths) */
interface PalLayer { cv: HTMLCanvasElement; s: PalScene; k: number; dpr: number; W: number; H: number; theme: string; vx: number; vy: number }
const layerOf = new WeakMap<HTMLCanvasElement, PalLayer>();
/** the layer the canvas holds now, at the layer's size (moved, not repainted) */
const layerShown = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
/** the zoom of the last paint: a layer is built only when the zoom holds
 *  (a zoom in progress paints the panel directly, frame by frame) */
const lastKOf = new WeakMap<HTMLCanvasElement, number>();
const LAYER_MARGIN = 200;            // CSS px around the panel
const LAYER_MAX_PX = 16e6;           // device pixels: beyond, painted directly

/** Paint a Palimpsest scene on `cv` (sized to `wrap`), view `v` (k, x, y).
 *  Says how: «layer» (the cached layer copied), «direct» (painted item by
 *  item), «scaled» (MICRO-PT37: a zoom in progress shows the layer scaled —
 *  the caller paints again when the zoom holds, crisp), «zoom» (a zoom in
 *  progress painted directly: the same, once it holds, builds the layer). */
export function paintPalimpsest(cv: HTMLCanvasElement, wrap: HTMLElement, s: PalScene, v: { k: number; x: number; y: number }, live: PalLive = {}): "layer" | "direct" | "scaled" | "zoom" {
  const W = Math.max(1, wrap.clientWidth), H = Math.max(1, wrap.clientHeight);
  const dpr = window.devicePixelRatio || 1;
  const m = LAYER_MARGIN, LW = W + 2 * m, LH = H + 2 * m;
  // MICRO-PT37 · the canvas has two sizes: the panel's (painted every frame:
  // a zoom, a gesture) or the layer's (painted once, MOVED by a CSS
  // transform while panning: the compositor moves it, nothing is painted —
  // measured on the Landscape Matrix magnified, copying the layer at every
  // frame cost a third of the frames of the SVG it replaced)
  const panel = () => {
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    cv.style.width = `${W}px`; cv.style.height = `${H}px`;
    if (cv.style.transform) cv.style.transform = "";
    layerShown.delete(cv);
  };
  const ctx = cv.getContext("2d");
  if (!ctx) return "direct";
  const ink = inkReader(wrap);
  const isLive = !!(live.moving?.size || live.drop || live.dragging);
  const showLayer = (Ly: PalLayer, lw: number, lh: number) => {
    if (layerShown.get(cv) === Ly.cv && cv.width === Ly.cv.width && cv.height === Ly.cv.height) return;
    cv.width = Ly.cv.width; cv.height = Ly.cv.height;
    cv.style.width = `${lw}px`; cv.style.height = `${lh}px`;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.drawImage(Ly.cv, 0, 0);
    layerShown.set(cv, Ly.cv);
  };
  const zooming = lastKOf.get(cv) !== v.k;
  lastKOf.set(cv, v.k);
  const theme = `${ink("--text|#222")}|${ink("--bg|#fff")}|${ink("--accent|#4a7bd0")}|${ink("--font-ui|system-ui, sans-serif")}`;
  let L = layerOf.get(cv);
  // MICRO-PT37 · a zoom in progress: the layer painted at the zoom that held,
  // scaled (measured: a pan + zoom at every frame of the Landscape Matrix fell
  // to ~32 fps when every frame painted thousands of words and paths). Only
  // while the scaled layer still covers the panel and is not stretched past
  // ×3 / ÷2; else painted directly, as before
  if (zooming && !isLive && L && L.s === s && L.dpr === dpr && L.W === W && L.H === H && L.theme === theme) {
    const f = v.k / L.k;
    const dx = v.x - (m + L.vx) * f, dy = v.y - (m + L.vy) * f;
    if (f >= 0.5 && f <= 3 && dx <= 0 && dy <= 0 && dx + LW * f >= W && dy + LH * f >= H) {
      // the layer on the canvas, scaled by the compositor (nothing painted)
      showLayer(L, LW, LH);
      cv.style.transformOrigin = "0 0";
      cv.style.transform = `translate(${dx}px, ${dy}px) scale(${f})`;
      return "scaled";
    }
  }
  if (isLive || zooming || LW * LH * dpr * dpr > LAYER_MAX_PX || typeof document === "undefined") {
    if (!zooming || isLive) layerOf.delete(cv);
    panel();
    drawScene(ctx, W, H, dpr, s, v, live, ink);
    return zooming && !isLive ? "zoom" : "direct";
  }
  const ox = L ? v.x - L.vx : 0, oy = L ? v.y - L.vy : 0;
  if (!L || L.s !== s || L.k !== v.k || L.dpr !== dpr || L.W !== W || L.H !== H || L.theme !== theme
      || ox > m || ox < -m || oy > m || oy < -m) {
    const lcv = L?.cv ?? document.createElement("canvas");
    lcv.width = Math.round(LW * dpr); lcv.height = Math.round(LH * dpr);
    const lctx = lcv.getContext("2d");
    if (!lctx) { panel(); drawScene(ctx, W, H, dpr, s, v, live, ink); return "direct"; }
    // the layer's view: the panel's, moved by the margin
    drawScene(lctx, LW, LH, dpr, s, { k: v.k, x: v.x + m, y: v.y + m }, {}, ink);
    layerShown.delete(cv);
    L = { cv: lcv, s, k: v.k, dpr, W, H, theme, vx: v.x, vy: v.y };
    layerOf.set(cv, L);
  }
  // the layer shown once on the canvas (at the layer's size), then only moved;
  // whole device pixels: the layer is copied, never resampled
  showLayer(L, LW, LH);
  cv.style.transform = `translate(${Math.round(dpr * (v.x - L.vx - m)) / dpr}px, ${Math.round(dpr * (v.y - L.vy - m)) / dpr}px)`;
  return "layer";
}

function drawScene(ctx: CanvasRenderingContext2D, W: number, H: number, dpr: number, s: PalScene, v: { k: number; x: number; y: number }, live: PalLive, ink: (i: Ink | undefined) => string): void {
  const ui = ink("--font-ui|system-ui, sans-serif"), mono = ink("--font-mono|ui-monospace, monospace");
  const fontOf = (f: PalFont) => `${f.it ? "italic " : ""}${f.w} ${f.px}px ${f.mono ? mono : ui}`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";
  ctx.setTransform(dpr * v.k, 0, 0, dpr * v.k, dpr * v.x, dpr * v.y);
  // the world in view (culling by box)
  const x0 = -v.x / v.k, y0 = -v.y / v.k, x1 = (W - v.x) / v.k, y1 = (H - v.y) / v.k;
  const M = 40 / v.k;
  const visible = new Map<string, boolean>();
  const seen = (key: string | null): boolean => {
    if (!key) return true;
    let on = visible.get(key);
    if (on === undefined) {
      const b = s.pal.boxes.get(key);
      const mv = live.moving?.get(key);
      on = !b || (b.x + (mv?.dx ?? 0) < x1 + M && b.x + b.w + (mv?.dx ?? 0) > x0 - M && b.y + (mv?.dy ?? 0) < y1 + M && b.y + b.h + (mv?.dy ?? 0) > y0 - M);
      visible.set(key, on);
    }
    return on;
  };
  // the state is set only when it changes (no save/restore per item: a pan
  // repaints thousands of items each frame)
  const base = (tx: number, ty: number) => ctx.setTransform(dpr * v.k, 0, 0, dpr * v.k, dpr * (v.x + tx * v.k), dpr * (v.y + ty * v.k));
  let font = "", align = "", dash: number[] | null = null, cap = "", lw = -1;
  const setDash = (d: number[]) => { if (dash !== d && (dash == null || dash.length !== d.length || dash.some((n, i) => n !== d[i]))) { ctx.setLineDash(d); dash = d; } };
  const NONE: number[] = [];
  let tx = 0, ty = 0;
  for (const it of s.pal.items) {
    if (!seen(it.box)) continue;
    const mv = it.box ? live.moving?.get(it.box) : undefined;
    const a = it.a * (mv ? 0.88 : 1) * (it.inst && live.dragging === it.inst ? 0.35 : 1);
    if (a <= 0) continue;
    const dx = mv?.dx ?? 0, dy = mv?.dy ?? 0;
    if (dx !== tx || dy !== ty) { tx = dx; ty = dy; base(tx, ty); }
    if (it.k === "area") {
      const d = live.drop;
      if (d && d.unit === it.unit) {
        const col = ink(d.ok ? "--accent|#4a7bd0" : "--danger|#c0392b");
        ctx.beginPath();
        if (it.circle) ctx.arc(it.circle.cx, it.circle.cy, it.circle.r, 0, Math.PI * 2);
        const p = it.d ? pathOf(it) : null;
        ctx.fillStyle = col;
        ctx.globalAlpha = a * (d.ok ? 0.14 : 0.10);
        if (p) ctx.fill(p); else ctx.fill();
        ctx.globalAlpha = a;
        ctx.strokeStyle = col;
        if (lw !== 2) { ctx.lineWidth = 2; lw = 2; }
        setDash(d.ok ? [5, 3] : [2, 3]);
        if (p) ctx.stroke(p); else ctx.stroke();
      }
      continue;
    }
    if (it.k === "glyph") {
      const g = glyphByKey(it.key);
      if (g) { ctx.globalAlpha = a; drawGlyph(ctx, g, it.x, it.y, it.w, it.h, null, it.w * v.k); }
      continue;
    }
    if (it.k === "text") {
      ctx.globalAlpha = a;
      const f = fontOf(it.font);
      if (f !== font) { ctx.font = f; font = f; }
      ctx.fillStyle = ink(it.ink);
      const al = it.align ?? "left";
      if (al !== align) { ctx.textAlign = al; align = al; }
      if (it.rot) {
        ctx.translate(it.x, it.y); ctx.rotate(Math.PI / 2); ctx.fillText(it.s, 0, 0);
        base(tx, ty);
      } else ctx.fillText(it.s, it.x, it.y);
      continue;
    }
    let p: Path2D | null = null;
    if (it.k === "path") p = pathOf(it);
    else { ctx.beginPath(); ctx.arc(it.cx, it.cy, it.r, 0, Math.PI * 2); }
    const shadow = !!(it.disc && mv);
    if (shadow) { ctx.shadowColor = "rgba(0,0,0,.25)"; ctx.shadowBlur = 4 * v.k; ctx.shadowOffsetY = 2 * v.k; }
    if (it.fill) {
      ctx.globalAlpha = a * (it.fillA ?? 1);
      ctx.fillStyle = ink(it.fill);
      if (p) ctx.fill(p); else ctx.fill();
    }
    if (shadow) { ctx.shadowColor = "transparent"; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; }
    if (it.stroke) {
      ctx.globalAlpha = a * (it.strokeA ?? 1);
      ctx.strokeStyle = ink(it.stroke);
      const w = it.width ?? 1;
      if (w !== lw) { ctx.lineWidth = w; lw = w; }
      setDash(it.dash ?? NONE);
      const c = it.k === "path" ? it.cap ?? "butt" : "butt";
      if (c !== cap) { ctx.lineCap = c; cap = c; }
      if (p) ctx.stroke(p); else ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
}
