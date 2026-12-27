/**
 * MICRO-PT137 point 6 (E.D., 27 Dec 2026; PT130, question 4) · THE CORNER THAT
 * FLIES AWAY. A handle dragged where there is no model lands on a plane through
 * the point (horizontal for a plan's corner, facing the camera for the others).
 * Seen edge-on, that plane meets the ray very far away — 10⁹ m, measured in a
 * front view. Such a landing is refused: the corner stays where it was and the
 * page says it. One rule for every tool that uses that fallback (scene3d.ts
 * `handleAt`). Pure: `check-pt137.mjs`.
 */
export type V3 = readonly [number, number, number] | readonly number[];
export type Refusal = "edge_on" | "far";

/** below this angle between the ray and the plane (degrees), the plane is seen edge-on [scelta] */
export const EDGE_ON_DEG = 5;
/** how far outside the models' box a point may land, in diagonals of that box [scelta] */
export const FAR_DIAGONALS = 1;

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);

/** May a handle off any model land at `point`? `box` the models drawn (null:
 *  none), `start` where the handle was, `eye` the camera's place. */
export function landingRefused(o: { dir: V3; normal: V3; point: V3 | null; start: V3; eye: V3; box: readonly [V3, V3] | null }): Refusal | null {
  const sin = Math.abs(dot(o.dir, o.normal)) / ((len(o.dir) * len(o.normal)) || 1);
  if (sin < Math.sin((EDGE_ON_DEG * Math.PI) / 180)) return "edge_on";
  if (!o.point || o.point.some((c) => !Number.isFinite(c))) return "edge_on";
  const p = o.point;
  if (o.box) {
    // the handle's own place is part of what is there: a corner already off the model may slide near itself
    const lo = [0, 1, 2].map((i) => Math.min(o.box![0][i], o.start[i])), hi = [0, 1, 2].map((i) => Math.max(o.box![1][i], o.start[i]));
    const diag = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
    const out = Math.hypot(...[0, 1, 2].map((i) => Math.max(lo[i] - p[i], 0, p[i] - hi[i])));
    return out > FAR_DIAGONALS * diag ? "far" : null;
  }
  const reach = Math.max(len([o.start[0] - o.eye[0], o.start[1] - o.eye[1], o.start[2] - o.eye[2]]), 1e-6);
  return len([p[0] - o.start[0], p[1] - o.start[1], p[2] - o.start[2]]) > 5 * reach ? "far" : null;
}
