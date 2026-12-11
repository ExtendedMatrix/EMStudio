/**
 * MICRO-PT33 (E.D., 11 Dec 2026: la vista del Palinsesto «sembra avere un
 * motore grafico diverso e mediocre rispetto al Matrix») · ONE ENGINE for the
 * lanes of the views drawn in SVG — the Palimpsest (`functional-matrix.ts`)
 * and the Landscape Matrix (`landscape-matrix.ts`): their lanes are drawn by
 * the Matrix's renderer (`renderer.ts::renderLanes`), on two canvases laid
 * under and over the SVG of the view, with the SAME viewport (`scene.ts`
 * Viewport): the washes and borders pan and zoom with the drawing, the rails
 * and the epoch chips stay pinned to the left edge and readable when the
 * drawing pans (before they were «printed in the canvas»).
 *
 * The SVG keeps the content (works, members, braces, relations); its lane
 * groups carry their geometry and words as data (`data-lane-*`), and the
 * engine reads them: nothing is computed twice, nothing is saved.
 *
 * The renderer is GIVEN by main.ts (`setLaneRenderer`), never imported: the
 * views under embargo stay bundles of their own (the checks build them with
 * stubs), and without it the SVG draws its own lanes as before.
 */
import type { Lane } from "./scene";

type LaneRenderer = (ctx: CanvasRenderingContext2D, lanes: Lane[], vp: { x: number; y: number; scale: number },
                     viewW: number, viewH: number,
                     opts: { selectedId?: string | null; front?: CanvasRenderingContext2D | null;
                             boxes?: ReadonlyArray<{ x: number; y: number; w: number; h: number }> }) =>
                     Array<{ id: string; x: number; y: number; w: number; h: number }>;
let render: LaneRenderer | null = null;
/** main.ts gives the Matrix's `renderer.ts::renderLanes` */
export function setLaneRenderer(r: LaneRenderer | null): void { render = r; }
/** MICRO-PT37 · is the engine there (a view drawn as a scene leaves its SVG out of the page) */
export function laneEngineOn(): boolean { return !!render; }

export interface EngineView { k: number; x: number; y: number }

/** the Matrix's zoom bounds (`Viewport.zoomAt`) */
export const ENGINE_MIN_K = 0.02;
export const ENGINE_MAX_K = 8;

/** «Fit» as the Matrix's: the whole drawing in the panel, centred, 40 px of
 *  margin, never past ×2 — the arithmetic of `scene.ts::Viewport.fit`, kept
 *  in step with it */
export function fitView(w: number, h: number, viewW: number, viewH: number, pad = 40): EngineView {
  const sw = (viewW - pad * 2) / Math.max(w, 1);
  const sh = (viewH - pad * 2) / Math.max(h, 1);
  if (w / Math.max(h, 1) > 4 * (viewW / Math.max(viewH, 1))) {
    const k = Math.min(2, Math.max(ENGINE_MIN_K, sh));
    return { k, x: pad, y: (viewH - h * k) / 2 };
  }
  const k = Math.min(2, Math.max(ENGINE_MIN_K, Math.min(sw, sh)));
  return { k, x: (viewW - w * k) / 2, y: (viewH - h * k) / 2 };
}

/** the lanes of an SVG view, read from its lane groups (`data-lane-*`) */
export function lanesOfSvg(svg: SVGSVGElement, colour?: (id: string) => string | undefined): Lane[] {
  const out: Lane[] = [];
  for (const g of svg.querySelectorAll<SVGGElement>("g[data-lane-y]")) {
    const id = g.getAttribute("data-lane-id") ?? "";
    const kind = g.getAttribute("data-lane-kind");
    const start = g.getAttribute("data-lane-start") || undefined;
    const end = g.getAttribute("data-lane-end") || undefined;
    out.push({
      id: id || "\u0000none",
      label: g.getAttribute("data-lane-name") ?? "",
      y: Number(g.getAttribute("data-lane-y")) || 0,
      height: Number(g.getAttribute("data-lane-h")) || 0,
      color: (id && colour?.(id)) || undefined,
      start, end,
      ...(kind === "horizon" || kind === "undated" ? { horizon: kind as "horizon" | "undated" } : {}),
    });
  }
  return out;
}

export interface EngineOpts {
  colour?: (id: string) => string | undefined;
  selectedId?: string | null;
  /** the selector of the content's boxes (world rects in `data-*-x/y/w/h`) */
  boxes?: { sel: string; x: string; y: string; w: string; h: string };
  /** MICRO-PT36 · a view drawn as a scene gives its lanes and boxes itself
   *  (the Palimpsest): nothing is read from its SVG */
  lanes?: () => Lane[];
  boxList?: () => ReadonlyArray<{ x: number; y: number; w: number; h: number }>;
}
const optsOf = new WeakMap<HTMLElement, EngineOpts>();

/** Arm `wrap` (the view's canvas, holding its `svg.fm-svg`) with the engine's
 *  two lane canvases; `paintLanes` draws them for a view. */
export function armLanes(wrap: HTMLElement, opts: EngineOpts = {}): void {
  if (!render) return;
  optsOf.set(wrap, opts);
  wrap.classList.add("fm-engine");
  for (const cls of ["fm-lanes-back", "fm-lanes-front"]) {
    if (wrap.querySelector(`:scope > canvas.${cls}`)) continue;
    const cv = document.createElement("canvas");
    cv.className = `fm-lanes-cv ${cls}`;
    cv.setAttribute("aria-hidden", "true");
    if (cls === "fm-lanes-back") wrap.prepend(cv); else wrap.append(cv);
  }
}

/** the chips as last drawn (screen, wrap-relative): for the checks */
export function drawnEngineChips(wrap: HTMLElement): Array<{ id: string; x: number; y: number; w: number; h: number }> {
  return ((wrap as unknown as { __laneChips?: Array<{ id: string; x: number; y: number; w: number; h: number }> }).__laneChips ?? []).map((r) => ({ ...r }));
}

/** Draw the lanes of `wrap` for the view `v` (the transform of its SVG). */
export function paintLanes(wrap: HTMLElement, v: EngineView): void {
  const svg = wrap.querySelector<SVGSVGElement>(":scope > svg.fm-svg");
  const back = wrap.querySelector<HTMLCanvasElement>(":scope > canvas.fm-lanes-back");
  const front = wrap.querySelector<HTMLCanvasElement>(":scope > canvas.fm-lanes-front");
  if (!back || !front || !render) return;
  const o = optsOf.get(wrap) ?? {};
  if (!svg && !o.lanes) return;
  const w = Math.max(1, wrap.clientWidth), h = Math.max(1, wrap.clientHeight);
  const dpr = window.devicePixelRatio || 1;
  for (const cv of [back, front]) {
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    }
    cv.style.width = `${w}px`; cv.style.height = `${h}px`;
  }
  const bctx = back.getContext("2d"), fctx = front.getContext("2d");
  if (!bctx || !fctx) return;
  const lanes = o.lanes ? o.lanes().map((l) => ({ ...l, color: o.colour?.(l.id) ?? l.color })) : lanesOfSvg(svg!, o.colour);
  const boxes: Array<{ x: number; y: number; w: number; h: number }> = o.boxList ? o.boxList().map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h })) : [];
  if (o.boxes && svg && !o.boxList) {
    const b = o.boxes;
    for (const el of svg.querySelectorAll<SVGElement>(b.sel))
      boxes.push({ x: Number(el.getAttribute(b.x)) || 0, y: Number(el.getAttribute(b.y)) || 0,
                   w: Number(el.getAttribute(b.w)) || 0, h: Number(el.getAttribute(b.h)) || 0 });
  }
  const chips = render(bctx, lanes, { x: v.x, y: v.y, scale: v.k }, w, h, { selectedId: o.selectedId ?? null, front: fctx, boxes });
  (wrap as unknown as { __laneChips?: unknown }).__laneChips = chips;
  wrap.dataset.fmEngine = String(lanes.length);
}
