/**
 * MICRO-PT112 · THE FINGERS ON THE CANVAS (E.D., 23 Dec 2026, iPad, Safari,
 * the Basilica open: «non so come fare pan con le gesture»).
 *
 * The pure half of the graph canvas's touch: the same hands as the map's
 * (`geo-hands.ts`: one finger grabs, two move, the pinch zooms around the
 * point between the fingers), written once so every graph window — Matrix,
 * Graph, Paradata, DTC, Works, Narrative's graph, the functional overlay —
 * moves the same way. `main.ts` (`wireGraphCanvas`) binds it; the mouse, the
 * trackpad and the Pencil never come here.
 *
 *   · one finger on the empty canvas, dragged: moves the view;
 *   · two fingers, anywhere (over the nodes too): move the view, the pinch
 *     zooms around the point between them;
 *   · one finger on a node ALREADY selected: moves the node; on a node not
 *     selected it moves the view (a scroll never spoils the arrangement);
 *   · a tap selects, two taps are the double click;
 *   · the long press stays what it was (empty: «Add»; a node: its handle), and
 *     a long press on the empty canvas then dragged is the selection rectangle.
 *
 * Checked in node by `scripts/check-touch-hands.mjs`.
 */

export interface Pt { x: number; y: number }

/** what a finger pressed alone is going to be, decided at the press */
export type TouchPress =
  /** the canvas's own gesture, as a mouse's: a node already selected (moved), a chip, a handle */
  | "native"
  /** a pan once the finger moves past the threshold; a tap if it does not */
  | "pan";

/**
 * A single finger at the press: a small target (chip, «+», handle) and a node
 * already selected keep the canvas's gesture; the empty canvas and a node not
 * selected become a pan when the finger moves.
 */
export function classifyPress(o: { smallTarget: boolean; onNode: boolean; nodeSelected: boolean }): TouchPress {
  if (o.smallTarget) return "native";
  if (o.onNode && o.nodeSelected) return "native";
  return "pan";
}

/** the point between two fingers and how far apart they are */
export function pairOf(a: Pt, b: Pt): { mx: number; my: number; dist: number } {
  return { mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, dist: Math.hypot(a.x - b.x, a.y - b.y) };
}

/**
 * Two fingers moved from `prev` to `now`: the view slides by the midpoint's
 * move and is scaled by the ratio of the distances around the NEW midpoint —
 * so the point between the fingers stays between them. A factor is clamped
 * per step (a finger that jumps does not throw the view away).
 */
export function pinchStep(prev: [Pt, Pt], now: [Pt, Pt]): { dx: number; dy: number; factor: number; cx: number; cy: number } {
  const p = pairOf(prev[0], prev[1]);
  const n = pairOf(now[0], now[1]);
  let factor = p.dist > 1 && n.dist > 1 ? n.dist / p.dist : 1;
  factor = Math.min(1.5, Math.max(1 / 1.5, factor));
  return { dx: n.mx - p.mx, dy: n.my - p.my, factor, cx: n.mx, cy: n.my };
}

/**
 * Apply a step to a camera that maps world → screen as `screen = world·s + t`:
 * first the slide, then the zoom around (cx, cy). Pure: the same numbers in
 * node as in the page.
 */
export function applyStep(cam: { x: number; y: number; scale: number }, st: { dx: number; dy: number; factor: number; cx: number; cy: number },
                          min = 0.02, max = 8): { x: number; y: number; scale: number } {
  let { x, y, scale } = cam;
  x += st.dx;
  y += st.dy;
  const ns = Math.min(max, Math.max(min, scale * st.factor));
  const k = ns / scale;
  x = st.cx - (st.cx - x) * k;
  y = st.cy - (st.cy - y) * k;
  return { x, y, scale: ns };
}

/** the taps that make a double tap: close in time and in place */
export const DOUBLE_TAP_MS = 350;
export const DOUBLE_TAP_PX = 30;
export class TapCounter {
  private last: { t: number; x: number; y: number } | null = null;
  /** a tap at (x, y) at time t: true when it is the second of a double tap (and then forgets it) */
  tap(t: number, x: number, y: number): boolean {
    const l = this.last;
    if (l && t - l.t <= DOUBLE_TAP_MS && Math.hypot(x - l.x, y - l.y) <= DOUBLE_TAP_PX) {
      this.last = null;
      return true;
    }
    this.last = { t, x, y };
    return false;
  }
  reset(): void { this.last = null; }
}

/**
 * A fingertip's target: about 44 px across (Apple's least), so a small target
 * — a chip, the «+», a handle — is found within 22 px of the touch without
 * being drawn any bigger. The probe: the point itself, then rings at 8, 15
 * and 22 px (8 directions each), the nearest first.
 */
export const FINGER_RADIUS_PX = 22;
export function fingerProbe(): Pt[] {
  const out: Pt[] = [{ x: 0, y: 0 }];
  for (const r of [8, 15, FINGER_RADIUS_PX])
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      out.push({ x: Math.round(r * Math.cos(a)), y: Math.round(r * Math.sin(a)) });
    }
  return out;
}
/** the first offset of the probe at which `hits` answers true, or null */
export function nearestTarget(x: number, y: number, hits: (x: number, y: number) => boolean): Pt | null {
  for (const o of fingerProbe()) if (hits(x + o.x, y + o.y)) return o;
  return null;
}

/** the node hit tolerance for a finger, on screen (the mouse's is 3 px) */
export const HIT_TOL_TOUCH_PX = 10;

/** «Drag to move · pinch to zoom · tap to select»: once, the first time a finger touches a canvas */
export const TOUCH_HINT_KEY = "em.touchHint.seen";
export function touchHintDue(store: Pick<Storage, "getItem"> | null): boolean {
  try { return !store?.getItem(TOUCH_HINT_KEY); } catch { return false; }
}
