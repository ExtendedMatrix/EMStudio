/**
 * MICRO-SPAZIO-3D · the navigation of the Space, as Blender does it — pure.
 *
 * The defect measured on 16 Oct 2026: the Space used three's `OrbitControls`
 * as it comes. Its dolly divides the distance from a FIXED target by 0.95 per
 * wheel event, toward the centre of the view and not the cursor, and once the
 * distance shrinks the steps shrink with it: from the first frame of Templu Mare
 * the camera never got nearer than the target, which sat in the middle of the
 * temple. Here the wheel and the pinch move the camera toward the POINT UNDER
 * THE CURSOR («Zoom to Mouse Position»), and the orbit centre is put at that
 * point's depth along the view («Auto Depth»): the pivot travels with the zoom,
 * so there is no wall to hit — the distance to the surface falls by the same
 * factor at every step, as close as one wants.
 *
 * Everything here is arithmetic on plain arrays, so `scripts/check-space-nav.mjs`
 * runs it in node: the camera, the gestures' table, the modal G/R/S of the
 * sketches. The scene (`scene3d.ts`) holds three.js and calls these.
 */

export type V3 = [number, number, number];

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** A camera as the controls see it: where it is and the orbit centre. */
export interface CamState { pos: V3; target: V3 }

/** The nearest the pivot may sit in front of the camera, in metres: under it the
 *  orbit centre is pushed ahead along the view (the dolly), never stopped. */
export const MIN_PIVOT = 0.002;

/**
 * One step of zoom toward `point` (the surface under the cursor, or the point
 * of the cursor's ray at the pivot's depth when nothing is under it).
 * `factor` < 1 comes nearer, > 1 goes away. The view direction does not turn:
 * the camera slides toward the point, and the pivot is put at the point's depth
 * along the view (Blender's Auto Depth) — or, when that depth is behind or too
 * near, pushed ahead by the old distance times the factor.
 */
export function zoomTowards(cam: CamState, point: V3, factor: number, minPivot = MIN_PIVOT): CamState {
  const dir = norm(sub(cam.target, cam.pos));
  const pos = add(point, mul(sub(cam.pos, point), factor));
  const depth = dot(sub(point, pos), dir);
  const old = len(sub(cam.target, cam.pos));
  const d = depth > minPivot ? depth : Math.max(minPivot, old * factor);
  return { pos, target: add(pos, mul(dir, d)) };
}

/** The factor of a wheel event: a pinch (ctrl, as Chrome and Firefox deliver it)
 *  is stronger per unit than a mouse's notch — the graph's numbers (G5). */
export function wheelFactor(deltaY: number, deltaMode: number, pinch: boolean, pageH = 800): number {
  const unit = deltaMode === 1 ? 16 : deltaMode === 2 ? pageH : 1;
  return Math.exp(deltaY * unit * (pinch ? 0.01 : 0.0016));
}

/** The distance from which a sphere of radius `r` fills a view of vertical
 *  field `fovDeg` and aspect `aspect`, with a margin. */
export function frameDistance(r: number, fovDeg: number, aspect: number, margin = 1.15): number {
  const v = (fovDeg * Math.PI) / 360;
  const h = Math.atan(Math.tan(v) * Math.min(1, aspect));
  return (Math.max(r, 1e-4) / Math.sin(h)) * margin;
}

/** Frame a sphere without turning the view. */
export function frameSphere(cam: CamState, centre: V3, r: number, fovDeg: number, aspect: number): CamState {
  const dir = norm(sub(cam.target, cam.pos));
  const d = frameDistance(r, fovDeg, aspect);
  return { pos: sub(centre, mul(dir, d)), target: centre };
}

/**
 * Shift+B · the zoom to a box: `rect` in normalised device coordinates
 * ([x0, y0, x1, y1], −1…1), `point` the surface under its centre (or the
 * centre's ray at the pivot's depth). The view does not turn: the camera slides
 * so the point is in the middle, at the distance where the box fills the view.
 */
export function boxZoom(cam: CamState, rect: [number, number, number, number], point: V3): CamState {
  const dir = norm(sub(cam.target, cam.pos));
  const depth = Math.max(MIN_PIVOT, dot(sub(point, cam.pos), dir));
  const w = Math.abs(rect[2] - rect[0]) / 2;
  const h = Math.abs(rect[3] - rect[1]) / 2;
  const k = Math.min(1, Math.max(w, h, 1e-3));
  const d = Math.max(MIN_PIVOT, depth * k);
  return { pos: sub(point, mul(dir, d)), target: point };
}

/** The double click: the width of the view at the detail, in metres. */
export const DETAIL_SPAN = 0.5;

/** Double click · frame tight the point under the cursor: the view does not
 *  turn, and a strip of `DETAIL_SPAN` metres fills its height — or the camera
 *  stays where it is when it is already nearer. */
export function detailZoom(cam: CamState, point: V3, fovDeg: number): CamState {
  const dir = norm(sub(cam.target, cam.pos));
  const want = DETAIL_SPAN / (2 * Math.tan((fovDeg * Math.PI) / 360));
  const depth = dot(sub(point, cam.pos), dir);
  const d = depth > 0 ? Math.min(depth, want) : want;
  return { pos: sub(point, mul(dir, d)), target: point };
}

/** The near and far planes for a camera whose pivot is `pivotDist` away: the
 *  near shrinks with the zoom (a millimetre detail is not clipped), the far
 *  keeps the whole scene. The renderer's depth buffer is logarithmic. */
export function clipPlanes(pivotDist: number, sceneSpan: number): { near: number; far: number } {
  const near = Math.min(0.5, Math.max(1e-4, pivotDist / 400));
  const far = Math.max(1000, sceneSpan * 50, pivotDist * 50);
  return { near, far };
}

// ── the gestures ─────────────────────────────────────────────────────────────

/** What a press means, as decided by E.D. on 11 Oct 2026. */
export type PointerIntent =
  | "pick-proxy" | "pick-rm"
  | "menu-proxy" | "menu-rm"
  | "cursor" | "none";

export interface PointerLike {
  button: number;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

/** macOS (and iOS), where Ctrl + click is the system's right click. */
export function isMacPlatform(nav: { platform?: string; userAgent?: string } | undefined = globalThis.navigator): boolean {
  const s = `${nav?.platform ?? ""} ${nav?.userAgent ?? ""}`;
  return /Mac|iPhone|iPad|iPod/i.test(s);
}

/**
 * The table of the clicks. On a Mac Ctrl + click IS the right click (WebKit
 * and Chrome deliver it as a `contextmenu`, with `button` 0 and `ctrlKey`), so
 * it opens the proxy's menu like any right click.
 *
 * | press                         | Mac          | Windows / Linux |
 * |-------------------------------|--------------|-----------------|
 * | left                          | pick-proxy   | pick-proxy      |
 * | left + Alt                    | pick-rm      | pick-rm         |
 * | left + ⌘ (Mac) / Ctrl         | pick-rm      | pick-rm         |
 * | left + Ctrl (Mac)             | menu-proxy   | —               |
 * | right                         | menu-proxy   | menu-proxy      |
 * | right + ⌘ (Mac) / Ctrl        | menu-rm      | menu-rm         |
 * | right + Shift                 | cursor       | cursor          |
 *
 * MICRO-VIEWER-SPAZIO-EMTREE p.1 (E.D.'s rule from the start, 21 Oct 2026) ·
 * a click selects the PROXY under the pointer (a sketch too: it becomes one),
 * Alt + click the MESH (the representation model, a tileset); ⌘ / Ctrl + click
 * stays a second way to the mesh. The double click only moves the view
 * (`detailZoom`): it picks nothing — the scene holds its first click back
 * (`PICK_WAIT_MS`). A left drag with Alt is the orbit while «Emulate 3 button
 * mouse» is on (`dragIntent`): a press that moves is never a click.
 */
export function pointerIntent(e: PointerLike, mac: boolean): PointerIntent {
  const model = mac ? e.metaKey : e.ctrlKey;
  if (e.button === 0) {
    if (mac && e.ctrlKey) return model ? "menu-rm" : "menu-proxy";
    return model || e.altKey ? "pick-rm" : "pick-proxy";
  }
  if (e.button === 2) {
    if (e.shiftKey) return "cursor";
    return model ? "menu-rm" : "menu-proxy";
  }
  return "none";
}

/** MICRO-VIEWER-SPAZIO-EMTREE p.1 · how long a click waits before it picks: a
 *  second press on the same spot within it makes a double click, which moves
 *  the view and picks nothing. A slower double click (the system's interval is
 *  longer) undoes the pick of its first click instead. */
export const PICK_WAIT_MS = 250;
/** …and the interval within which a second press on the spot is a double click's */
export const DOUBLE_MS = 500;

/** A press that moves more than this is a drag (an orbit, a pan), not a click —
 *  the graph's threshold. */
export const DRAG_PX = 4;

/** The keys of the Space, with the 3D in focus. The value is the action. */
export type SpaceKeyAction =
  | "frame-selection" | "frame-all" | "box-zoom" | "cursor-reset"
  | "add-menu" | "grab" | "rotate" | "scale" | "delete" | "cancel" | "back"
  /** MICRO-SPAZIO-3D-2 · N, the «Vista» panel on the right (MICRO-SEG19: the sidebar of tabs) */
  | "sidebar"
  /** MICRO-SEG19 · T, the toolbar on the left (freed by MICRO-SEG14) */
  | "toolbar"
  /** MICRO-SPAZIO-3D-3 · A, Alt+A; H, Alt+H, Shift+H; B (box select) */
  | "select-all" | "select-none" | "hide" | "reveal" | "hide-unselected" | "box-select"
  /** MICRO-SEG26 · Shift+N, «Bring into the Narrative…»: the view as it is now into the active block */
  | "to-narrative"
  /** MICRO-PX1 · Enter: a tool's trace closes its phase («Muro da pianta») */
  | "confirm"
  /** MICRO-PT126 · «Modifica forma», as Blender's: Tab enters / leaves the edit
   *  mode of the drawn shape selected; P separates the triangles chosen; L
   *  takes in the whole islands of those chosen; ⌘J (Ctrl+J) joins the areals selected */
  | "edit-mode" | "separate" | "select-linked" | "join";

export function spaceKeyAction(e: { key: string; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean },
                               mac: boolean): SpaceKeyAction | null {
  const k = e.key;
  const cmd = mac ? e.metaKey : e.ctrlKey;
  if (cmd && (k === "[")) return "back";
  if (cmd && !e.altKey && !e.shiftKey && ((e as { code?: string }).code === "KeyJ" || k === "j" || k === "J")) return "join";
  if (e.altKey && k === "ArrowLeft") return "back";
  // MICRO-SPAZIO-3D-3 · Alt+A, Alt+H by the key's place: on a Mac Alt+A types «å»
  const code = (e as { code?: string }).code ?? "";
  if (e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
    if (code === "KeyA" || k === "a" || k === "A") return "select-none";
    if (code === "KeyH" || k === "h" || k === "H") return "reveal";
    return null;
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return null;
  if (e.shiftKey) {
    if (k === "B" || k === "b") return "box-zoom";
    if (k === "H" || k === "h") return "hide-unselected";
    if (k === "C" || k === "c") return "cursor-reset";
    if (k === "A" || k === "a") return "add-menu";
    if (k === "N" || k === "n") return "to-narrative";
    return null;
  }
  switch (k) {
    case ".": case "f": case "F": return "frame-selection";
    case "Home": return "frame-all";
    // MICRO-SEG14 p.2 · T opened the scene's own Outliner: retired with it.
    // MICRO-SEG19 · T is the toolbar's now, as Blender's
    case "t": case "T": return "toolbar";
    case "n": case "N": return "sidebar";
    case "a": case "A": return "select-all";
    case "h": case "H": return "hide";
    case "b": case "B": return "box-select";
    case "g": case "G": return "grab";
    case "r": case "R": return "rotate";
    case "s": case "S": return "scale";
    case "x": case "X": case "Delete": case "Backspace": return "delete";
    case "Escape": return "cancel";
    case "Enter": return "confirm";
    case "Tab": return "edit-mode";
    case "p": case "P": return "separate";
    case "l": case "L": return "select-linked";
    default: return null;
  }
}

// ── the modal G / R / S of a sketched shape ──────────────────────────────────

export type ModalMode = "grab" | "rotate" | "scale";
export type Axis = "x" | "y" | "z";

export interface ModalState {
  mode: ModalMode;
  axis: Axis | null;
  /** MICRO-SPAZIO-3D-3 p.4b · Shift + the axis: the PLANE that excludes it
   *  (Shift+Z: the XY plane), as Blender */
  plane?: boolean;
  /** the axis (or the plane) in the object's own frame: the letter pressed twice */
  local?: boolean;
  /** the axis was chosen with the middle button (a second click takes it away) */
  chosen?: boolean;
  /** the number typed so far ("" none) */
  typed: string;
  done: "" | "confirm" | "cancel";
}

export function startModal(mode: ModalMode): ModalState {
  return { mode, axis: null, plane: false, local: false, typed: "", done: "" };
}

/**
 * MICRO-SPAZIO-3D-3 p.4b · an axis key, as Blender cycles it: X = the global
 * X axis, X again = the local X, X again = no constraint; Shift+X = the plane
 * without X (YZ), again its local, again none. Another letter (or the other
 * kind) starts its own cycle from the global. Measured before (16 Oct 2026):
 * the same letter twice took the constraint away, there was no local and no
 * plane.
 */
export function axisKey(st: ModalState, ax: Axis, shift: boolean): ModalState {
  const same = st.axis === ax && !!st.plane === shift;
  if (!same) return { ...st, axis: ax, plane: shift, local: false, chosen: false };
  if (!st.local) return { ...st, local: true, chosen: false };
  return { ...st, axis: null, plane: false, local: false, chosen: false };
}

/** The axes a constraint lets move: one, two (a plane), or the three. */
export function freeAxes(st: Pick<ModalState, "axis" | "plane">): Axis[] {
  if (!st.axis) return ["x", "y", "z"];
  if (!st.plane) return [st.axis];
  return (["x", "y", "z"] as Axis[]).filter((a) => a !== st.axis);
}

/** The plane's name, Blender's order: «XY», «YZ», «XZ». */
export function planeName(ax: Axis): string {
  return ax === "z" ? "XY" : ax === "x" ? "YZ" : "XZ";
}

/** One key of the modal: an axis (Shift: its plane), a digit, a sign, a
 *  point, Backspace, Enter, Esc. G, R, S switch the mode as in Blender.
 *  Unknown keys change nothing. */
export function modalKey(st: ModalState, key: string, shift = false): ModalState {
  if (st.done) return st;
  const k = key.length === 1 ? key.toLowerCase() : key;
  if (k === "x" || k === "y" || k === "z") return axisKey(st, k, shift);
  if (k === "g") return { ...st, mode: "grab" };
  if (k === "r") return { ...st, mode: "rotate" };
  if (k === "s") return { ...st, mode: "scale" };
  if (/^[0-9]$/.test(k)) return { ...st, typed: st.typed + k };
  if (k === "." && !st.typed.includes(".")) return { ...st, typed: st.typed + "." };
  if (k === "-") return { ...st, typed: st.typed.startsWith("-") ? st.typed.slice(1) : `-${st.typed}` };
  if (k === "Backspace") return { ...st, typed: st.typed.slice(0, -1) };
  if (k === "Enter") return { ...st, done: "confirm" };
  if (k === "Escape") return { ...st, done: "cancel" };
  return st;
}

/** The number typed, or null. */
export function modalValue(st: ModalState): number | null {
  if (!st.typed || st.typed === "-" || st.typed === "." || st.typed === "-.") return null;
  const v = Number(st.typed);
  return Number.isFinite(v) ? v : null;
}

/**
 * Blender's axes in the Space. Blender is Z-up, glTF and three.js are Y-up, and
 * the exporter turns (x, y, z) into (x, z, −y): so the X typed is three's x,
 * the Y typed (Blender's depth) is three's −z, the Z typed (up) is three's y.
 * A person who learned G Z 2 in Blender lifts the shape by two metres here too.
 */
export const AXIS_VECTOR: Record<Axis, V3> = { x: [1, 0, 0], y: [0, 0, -1], z: [0, 1, 0] };
/** …and the component of three's vectors (a scale) that each of Blender's axes is */
export const AXIS_INDEX: Record<Axis, 0 | 1 | 2> = { x: 0, y: 2, z: 1 };

export interface Pose { position: V3; rotation: V3; scale: V3 }

/**
 * A typed modal applied to the pose it started from. G n: n metres along the
 * axis (X when none). R n: n degrees around the axis (Z, the vertical, when
 * none). S n: the scale multiplied by n along the axis (all three when none).
 */
export function applyTyped(start: Pose, st: ModalState): Pose {
  const v = modalValue(st);
  if (v == null) return start;
  const ax = st.axis ?? (st.mode === "rotate" ? "z" : st.mode === "grab" ? "x" : null);
  if (st.mode === "grab") return { ...start, position: add(start.position, mul(AXIS_VECTOR[ax ?? "x"], v)) };
  if (st.mode === "rotate") {
    const r = (v * Math.PI) / 180;
    const a = AXIS_VECTOR[ax ?? "z"];
    // an Euler about three's own axis (x, y or z): Blender's Y is three's −z
    const i = a[0] ? 0 : a[1] ? 1 : 2;
    const sign = a[i] < 0 ? -1 : 1;
    const rot: V3 = [...start.rotation] as V3;
    rot[i] += r * sign;
    return { ...start, rotation: rot };
  }
  const s: V3 = [...start.scale] as V3;
  if (!ax) return { ...start, scale: mul(s, v) };
  const i = AXIS_VECTOR[ax][0] ? 0 : AXIS_VECTOR[ax][1] ? 1 : 2;
  s[i] *= v;
  return { ...start, scale: s };
}

/** What the modal says in the status line, as Blender's header does. */
export function modalLabel(st: ModalState): string {
  const m = st.mode === "grab" ? "G" : st.mode === "rotate" ? "R" : "S";
  const c = st.axis ? (st.plane ? ` ⇧${st.axis.toUpperCase()}` : ` ${st.axis.toUpperCase()}`) + (st.local ? " local" : "") : "";
  return `${m}${c}${st.typed ? ` ${st.typed}` : ""}`;
}

export interface ModalWords { grab: string; rotate: string; scale: string; plane: string; local: string; free: string }
export const MODAL_WORDS_EN: ModalWords = { grab: "Move", rotate: "Rotate", scale: "Scale", plane: "plane", local: "local", free: "free" };

/**
 * MICRO-SPAZIO-3D-3 p.4b · the gesture's header, as Blender's: «Move · plane
 * XY · D 0.5120 0.1030 0.0000», «Rotate · Z · 45.0°», «Scale · plane XY ·
 * 1.520 1.520 1.000». `values` are in Blender's axes (Z up): the move's
 * metres, the angle's degrees (one), the scale's factors.
 */
export function modalHeader(st: ModalState, values: number[], w: ModalWords = MODAL_WORDS_EN, fmt = (v: number, d: number) => v.toFixed(d)): string {
  const what = st.mode === "grab" ? w.grab : st.mode === "rotate" ? w.rotate : w.scale;
  const c = !st.axis ? w.free : st.plane ? `${w.plane} ${planeName(st.axis)}` : st.axis.toUpperCase();
  const loc = st.axis && st.local ? ` (${w.local})` : "";
  const vals = st.mode === "grab" ? `D ${values.map((v) => fmt(v, 4)).join(" ")}`
    : st.mode === "rotate" ? `${fmt(values[0] ?? 0, 1)}°` : values.map((v) => fmt(v, 3)).join(" ");
  return `${what} · ${c}${loc} · ${vals}${st.typed ? ` [${st.typed}]` : ""}`;
}

/**
 * A shape laid on a surface: the rotation (Euler XYZ, three.js's order) that
 * turns its up (+Y) onto the surface's normal — Rodrigues' rotation about
 * up × n, read as XYZ angles.
 */
export function eulerFromUp(normal: V3): V3 {
  const n = norm(normal);
  const up: V3 = [0, 1, 0];
  const c = dot(up, n);
  if (c > 0.999999) return [0, 0, 0];
  if (c < -0.999999) return [Math.PI, 0, 0];
  const axis = norm([up[1] * n[2] - up[2] * n[1], up[2] * n[0] - up[0] * n[2], up[0] * n[1] - up[1] * n[0]]);
  const s = Math.sqrt(Math.max(0, 1 - c * c));
  const t = 1 - c;
  const [x, y, z] = axis;
  const m11 = t * x * x + c, m12 = t * x * y - s * z, m13 = t * x * z + s * y;
  const m22 = t * y * y + c, m23 = t * y * z - s * x;
  const m32 = t * y * z + s * x, m33 = t * z * z + c;
  const ry = Math.asin(Math.max(-1, Math.min(1, m13)));
  if (Math.abs(m13) < 0.9999999) return [Math.atan2(-m23, m33), ry, Math.atan2(-m12, m11)];
  return [Math.atan2(m32, m22), ry, 0];
}

// ── MICRO-SPAZIO-3D-2 · Shift+C: the centre of what is really there ──────────

/** A world box as [minx, miny, minz, maxx, maxy, maxz]. */
export type Box6 = [number, number, number, number, number, number];

function quantile(xs: number[], q: number): number {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return NaN;
  const i = (s.length - 1) * q;
  const lo = Math.floor(i), hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
}

/**
 * Shift+C, as E.D. asked on 16 Oct 2026 («non come Blender»: in a georeferenced
 * study the world's origin shows nothing). `boxes` are the world boxes of the
 * geometries in the scene (proxies, models, tilesets, as the overlays and the
 * epoch draw them). The CURSOR goes to the per-axis MEDIAN of their centres;
 * the VIEW frames the box from the 5th to the 95th percentile, per axis, of
 * their mins and maxes — one object far away does not widen everything. The
 * world's origin never enters. No box: null (the cursor stays where it is).
 */
export function sceneCentre(boxes: Box6[]): { cursor: V3; frame: Box6 } | null {
  const ok = boxes.filter((b) => b.every((v) => Number.isFinite(v)) && b[0] <= b[3] && b[1] <= b[4] && b[2] <= b[5]);
  if (!ok.length) return null;
  const cursor = [0, 1, 2].map((a) => quantile(ok.map((b) => (b[a] + b[a + 3]) / 2), 0.5)) as V3;
  const lo = [0, 1, 2].map((a) => quantile(ok.map((b) => b[a]), 0.05));
  const hi = [0, 1, 2].map((a) => quantile(ok.map((b) => b[a + 3]), 0.95));
  // a percentile box that does not hold the median (two far clusters) is
  // widened to hold it: the cursor is always in the view
  for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], cursor[a]); hi[a] = Math.max(hi[a], cursor[a]); }
  return { cursor, frame: [lo[0], lo[1], lo[2], hi[0], hi[1], hi[2]] };
}

// ── MICRO-SPAZIO-3D-2 · the views of the numeric keypad ──────────────────────

/**
 * The scene's axes. The data and Blender are Z-up; glTF, three.js and so the
 * Space are Y-up, and the glTF exporter turns Blender's (x, y, z) into three's
 * (x, z, −y) — the tilesets get the same turn (`tiles3d.ts`, rotation.x −π/2).
 * So Blender's +X is three's +x, Blender's +Y is three's −z, Blender's +Z
 * (up) is three's +y.
 */
export function blenderToThree(p: V3): V3 { return [p[0], p[2], -p[1]]; }
export function threeToBlender(p: V3): V3 { return [p[0], -p[2], p[1]]; }

export type AlignedView = "front" | "back" | "right" | "left" | "top" | "bottom";

/**
 * Where the camera sits for each of Blender's six views, as a unit vector from
 * the target, in three's axes — Front (keypad 1) looks along Blender's +Y from
 * −Y, Right (3) along −X from +X, Top (7) down from +Z; Ctrl gives the
 * opposite. Top and Bottom are a hair off the vertical so that three's Y-up
 * `lookAt` gives Blender's screen: Top with Blender's +Y up the screen
 * (three's −z), Bottom with −Y up.
 */
const VIEW_FROM: Record<AlignedView, V3> = {
  front: blenderToThree([0, -1, 0]),
  back: blenderToThree([0, 1, 0]),
  right: blenderToThree([1, 0, 0]),
  left: blenderToThree([-1, 0, 0]),
  top: norm([0, 1, 1e-4]),
  bottom: norm([0, -1, 1e-4]),
};

/** The camera of an aligned view around the same target at the same distance. */
export function alignedView(cam: CamState, view: AlignedView): CamState {
  const d = len(sub(cam.pos, cam.target)) || 1;
  return { pos: add(cam.target, mul(VIEW_FROM[view], d)), target: cam.target };
}

/** Which aligned view a camera is in (its direction within a tenth of a degree), or null. */
export function viewOf(cam: CamState): AlignedView | null {
  const dir = norm(sub(cam.pos, cam.target));
  for (const v of Object.keys(VIEW_FROM) as AlignedView[]) if (dot(dir, VIEW_FROM[v]) > 0.999998) return v;
  return null;
}

/** The opposite of an aligned view (Ctrl on the keypad). */
export const OPPOSITE_VIEW: Record<AlignedView, AlignedView> = { front: "back", back: "front", right: "left", left: "right", top: "bottom", bottom: "top" };

/**
 * MICRO-GIZMO-ASSI · Blender's navigation gizmo: the six ends of the axes of
 * the DATA's frame (Z up), as the camera sees them. A click on an end looks
 * along that axis from its side: X = Right (keypad 3), −X = Left (Ctrl+3),
 * Y = Back (Ctrl+1: the Front looks along +Y), −Y = Front (1), Z = Top (7),
 * −Z = Bottom (Ctrl+7) — the keypad's views, one function (`alignedView`).
 */
export type GizmoAxis = "x" | "y" | "z" | "-x" | "-y" | "-z";
export const GIZMO_AXES: readonly GizmoAxis[] = ["x", "y", "z", "-x", "-y", "-z"];
export const GIZMO_VIEW: Record<GizmoAxis, AlignedView> = { x: "right", "-x": "left", y: "back", "-y": "front", z: "top", "-z": "bottom" };
const GIZMO_DIR: Record<GizmoAxis, V3> = {
  x: blenderToThree([1, 0, 0]), "-x": blenderToThree([-1, 0, 0]),
  y: blenderToThree([0, 1, 0]), "-y": blenderToThree([0, -1, 0]),
  z: blenderToThree([0, 0, 1]), "-z": blenderToThree([0, 0, -1]),
};

/** The view a click on an end gives: its own, or — when the camera is already
 *  in it — the opposite, as Blender's. */
export function gizmoView(axis: GizmoAxis, current: AlignedView | null): AlignedView {
  const v = GIZMO_VIEW[axis];
  return current === v ? OPPOSITE_VIEW[v] : v;
}

/** The camera's screen frame (three's Y-up `lookAt`): right, up, toward the viewer. */
export function cameraFrame(cam: CamState): { right: V3; up: V3; back: V3 } {
  const back = norm(sub(cam.pos, cam.target));
  const f: V3 = [-back[0], -back[1], -back[2]];
  let right = norm([f[1] * 0 - f[2] * 1, f[2] * 0 - f[0] * 0, f[0] * 1 - f[1] * 0]);   // f × (0,1,0)
  if (len(right) < 1e-9 || !Number.isFinite(right[0])) right = [1, 0, 0];
  const up: V3 = [right[1] * f[2] - right[2] * f[1], right[2] * f[0] - right[0] * f[2], right[0] * f[1] - right[1] * f[0]];
  return { right, up: norm(up), back };
}

/** Where each end sits in the gizmo (x right, y DOWN, from its centre, `r` the
 *  arm's length) and how near it is (`depth` > 0: toward the viewer), drawn
 *  far first so that the nearest is in front. */
export function gizmoLayout(cam: CamState, r: number): Array<{ axis: GizmoAxis; x: number; y: number; depth: number }> {
  const { right, up, back } = cameraFrame(cam);
  return GIZMO_AXES.map((axis) => {
    const d = GIZMO_DIR[axis];
    return { axis, x: dot(d, right) * r, y: -dot(d, up) * r, depth: dot(d, back) };
  }).sort((a, b) => a.depth - b.depth);
}

/** The end under a point of the gizmo (from its centre), the nearest first; null on none. */
export function gizmoHit(layout: ReturnType<typeof gizmoLayout>, x: number, y: number, ballR: number): GizmoAxis | null {
  for (let i = layout.length - 1; i >= 0; i--) {
    const e = layout[i];
    if (Math.hypot(x - e.x, y - e.y) <= ballR) return e.axis;
  }
  return null;
}

/** MICRO-GIZMO-ASSI · the passage between two views (Blender's «Smooth View»,
 *  about 200 ms): the direction turned on the sphere around the same pivot,
 *  the distance between the two; `t` in [0, 1], eased. Opposite directions
 *  turn about the vertical (or, from Top to Bottom, about the screen's right). */
export function viewBetween(from: CamState, to: CamState, t: number): CamState {
  if (t <= 0) return from;
  if (t >= 1) return to;
  const e = t * t * (3 - 2 * t);
  const target = add(from.target, mul(sub(to.target, from.target), e));
  const a = sub(from.pos, from.target), b = sub(to.pos, to.target);
  const la = len(a) || 1, lb = len(b) || 1;
  return { pos: add(target, mul(turnBetween(norm(a), norm(b), e), la + (lb - la) * e)), target };
}

/** the direction `e` of the way from `ua` to `ub` on the unit sphere; opposite
 *  directions turn through the side (about the vertical) or, Top ⇄ Bottom,
 *  through the front */
function turnBetween(ua: V3, ub: V3, e: number): V3 {
  const c = Math.max(-1, Math.min(1, dot(ua, ub)));
  if (c > 0.9999995) return ub;
  // a unit vector ⟂ ua in the plane of the turn
  const through = (p: V3): V3 => norm(sub(p, mul(ua, dot(p, ua))));
  const w: V3 = c >= -0.9999 ? through(ub) : Math.abs(ua[1]) < 0.9 ? norm([ua[2], 0, -ua[0]]) : through(blenderToThree([0, -1, 0]));
  const ang = Math.acos(c) * e;
  return norm(add(mul(ua, Math.cos(ang)), mul(w, Math.sin(ang))));
}

// ── the flight (MICRO-SEG14 p.1) ─────────────────────────────────────────────
// E.D., 21 Nov 2026: «quando faccio doppio clic per volare in un punto voglio
// una transizione di viaggio, non teletrasporto, altrimenti perdo la
// percezione dello spostamento». The double click, «frame the selection»,
// «go to the node» from the Matrix and the Outliner fly: position and pivot
// together, eased in and out, 0.6–1.5 s by the way travelled.

/** The double click's arrival: this fraction of the depth of the point clicked. */
export const FLY_FRACTION = 0.3;
export const FLY_MIN_MS = 600;
export const FLY_MAX_MS = 1500;

/** The nearest a flight comes to a surface: the distance at which a strip of
 *  `DETAIL_SPAN` metres fills the view (≈ 0.69 m at 40°). */
export function flyMinDistance(fovDeg: number): number {
  return DETAIL_SPAN / (2 * Math.tan((fovDeg * Math.PI) / 360));
}

/**
 * The double click · where a flight to a surface point ends: the view does not
 * turn, the point is the new pivot, and the camera stops at a fraction
 * (`FLY_FRACTION`) of the point's depth — never nearer than `flyMinDistance`.
 * A double click after another comes nearer each time (110 m → 33 → 10 → 3 →
 * 0.9 → 0.69). A camera already nearer than the minimum keeps its distance (it
 * is only recentred). The size of the object clicked is NOT a floor: measured
 * on Templu Mare v11 (MICRO-SEG14), a large proxy «kept whole in view» held the
 * camera where it was (110.8 m → 109.8 m) — no journey at all.
 */
export function flyArrival(cam: CamState, point: V3, fovDeg: number): CamState {
  const dir = norm(sub(cam.target, cam.pos));
  const minD = flyMinDistance(fovDeg);
  const depth = dot(sub(point, cam.pos), dir);
  const d = !(depth > 0) ? minD : depth <= minD ? depth : Math.max(minD, depth * FLY_FRACTION);
  return { pos: sub(point, mul(dir, d)), target: point };
}

/** How long a flight lasts: by the way the pivot travels and by the zoom, both
 *  measured against the nearer of the two distances — 0.6 s for a short hop,
 *  1.5 s at most. */
export function flightMs(from: CamState, to: CamState): number {
  const la = len(sub(from.pos, from.target)), lb = len(sub(to.pos, to.target));
  const ref = Math.max(1e-3, Math.min(la, lb));
  const slide = len(sub(to.target, from.target)) / ref;
  const zoom = Math.abs(Math.log2(Math.max(1e-3, la) / Math.max(1e-3, lb)));
  const turn = Math.acos(Math.max(-1, Math.min(1, dot(norm(sub(from.pos, from.target)), norm(sub(to.pos, to.target))))));
  const ms = FLY_MIN_MS + 120 * Math.log2(1 + slide) + 110 * zoom + 200 * turn;
  return Math.round(Math.min(FLY_MAX_MS, Math.max(FLY_MIN_MS, ms)));
}

/** ease in and out (cubic) */
export function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * A flight's camera at `t` in [0, 1]: eased in and out; the pivot slides on a
 * straight line, the direction turns on the sphere (as `viewBetween`), the
 * distance from the pivot changes GEOMETRICALLY — a flight from 60 m to 2 m
 * halves it at a steady pace, so the last metres are not a jump.
 */
export function flightBetween(from: CamState, to: CamState, t: number): CamState {
  if (t <= 0) return from;
  if (t >= 1) return to;
  const e = easeInOut(t);
  const target = add(from.target, mul(sub(to.target, from.target), e));
  const a = sub(from.pos, from.target), b = sub(to.pos, to.target);
  const la = len(a) || 1e-6, lb = len(b) || 1e-6;
  const dist = la * Math.pow(lb / la, e);
  return { pos: add(target, mul(turnBetween(norm(a), norm(b), e), dist)), target };
}

export type KeypadAction = { view: AlignedView } | "toggle-ortho" | "camera" | "frame-selection";

/**
 * The numeric keypad, as Blender reads it: 1 front, 3 right, 7 top, Ctrl + the
 * same the opposite (on a Mac too: Ctrl, as Blender), 5 perspective ⇄
 * orthographic, 0 the camera, «.» frame the selection. `emulate` («Emula
 * tastierino», the Preferences) lets the digits of the top row stand for the
 * keypad; a modal G/R/S takes its digits before this is asked.
 */
export function keypadAction(e: { code?: string; key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean },
                             emulate: boolean): KeypadAction | null {
  if (e.metaKey || e.altKey) return null;
  const code = e.code ?? "";
  let k: string | null = null;
  const m = /^Numpad([0-9])$/.exec(code);
  if (m) k = m[1];
  else if (code === "NumpadDecimal") k = ".";
  else if (emulate && /^Digit[0-9]$/.test(code)) k = code.slice(5);
  if (k == null) return null;
  const opposite = e.ctrlKey;
  switch (k) {
    case "1": return { view: opposite ? "back" : "front" };
    case "3": return { view: opposite ? "left" : "right" };
    case "7": return { view: opposite ? "bottom" : "top" };
    case "5": return opposite ? null : "toggle-ortho";
    case "0": return opposite ? null : "camera";
    case ".": return opposite ? null : "frame-selection";
    default: return null;
  }
}

/**
 * The orthographic camera is drawn from the same CamState as the perspective:
 * the half-height of its view is the perspective's at the pivot,
 * `|pos − target| · tan(fov/2)`, so ⇄ keeps what is seen at the pivot.
 */
export function orthoHalf(cam: CamState, fovDeg: number): number {
  return len(sub(cam.pos, cam.target)) * Math.tan((fovDeg * Math.PI) / 360);
}

/**
 * One step of zoom in ORTHOGRAPHIC: the scale changes, not the camera's place
 * along the view. The half-height is multiplied by `factor`, the target slides
 * sideways so that `point` stays under the cursor, and the pivot goes to the
 * point's depth along the view (Auto Depth).
 */
export function orthoZoom(cam: CamState, point: V3, factor: number, minDist = MIN_PIVOT): CamState {
  const dir = norm(sub(cam.target, cam.pos));
  const t = len(sub(cam.target, cam.pos));
  const rel = sub(point, cam.target);
  const along = dot(rel, dir);
  const lateral = sub(rel, mul(dir, along));
  const target = add(add(cam.target, mul(lateral, 1 - factor)), mul(dir, along));
  const d = Math.max(minDist, t * factor);
  return { pos: sub(target, mul(dir, d)), target };
}

/** Shift+B in orthographic: the box fills the view, the scale shrinks by it. */
export function orthoBoxZoom(cam: CamState, rect: [number, number, number, number], point: V3): CamState {
  const dir = norm(sub(cam.target, cam.pos));
  const t = len(sub(cam.target, cam.pos));
  const w = Math.abs(rect[2] - rect[0]) / 2;
  const h = Math.abs(rect[3] - rect[1]) / 2;
  const k = Math.min(1, Math.max(w, h, 1e-3));
  return { pos: sub(point, mul(dir, Math.max(MIN_PIVOT, t * k))), target: point };
}

// ── MICRO-SPAZIO-3D-2 · the buttons, as Blender's ────────────────────────────

export type DragIntent = "orbit" | "pan" | "zoom" | "box-select" | null;

export interface NavPrefs {
  /** «Emula mouse a 3 tasti»: Alt + left is the middle button */
  emulate3: boolean;
  /** the left drag selects with a box, as Blender (the Preferences: always,
   *  never, or «automatic» — once a middle button was seen on this device, or
   *  with the emulation on) */
  leftSelects: boolean;
  /** MICRO-SPAZIO-3D-3 · the left drag pans (the Preferences' «Pan»: macOS's
   *  three-finger drag is a left drag) */
  leftPans?: boolean;
}

/** «Trascinamento sinistro»: the Preferences' choice, read with what the device showed. */
export function leftSelects(choice: "auto" | "orbit" | "select", emulate3: boolean, middleSeen: boolean): boolean {
  return choice === "select" || (choice === "auto" && (emulate3 || middleSeen));
}

/**
 * What a drag means (E.D., 16 Oct 2026: «voglio ricopiare come avviene già in
 * Blender»):
 *
 * | press                        | drag       |
 * |------------------------------|------------|
 * | middle                       | orbit      |
 * | Shift + middle               | pan        |
 * | Ctrl + middle (Mac too)      | zoom       |
 * | Alt + left, «Emula 3 tasti»  | as middle  |
 * | left, while the left does not select | orbit (Shift / ⌘ / Ctrl: pan), as before |
 * | left, once it selects (`leftSelects`) | box selection, as Blender |
 *
 * | right, dragged (> 4 px)      | pan (MICRO-SPAZIO-3D-3; a two-finger press on a trackpad) |
 * | left, the Preferences' «Pan» | pan (macOS's three-finger drag) |
 *
 * The right button released without moving is the menu's.
 */
export function dragIntent(e: PointerLike, prefs: NavPrefs): DragIntent {
  let button = e.button;
  let alt = e.altKey;
  if (button === 0 && alt && prefs.emulate3) { button = 1; alt = false; }
  if (button === 1) {
    if (e.shiftKey) return "pan";
    if (e.ctrlKey) return "zoom";
    return "orbit";
  }
  if (button === 0) {
    if (prefs.leftPans) return "pan";
    if (!prefs.leftSelects) return e.shiftKey || e.metaKey || e.ctrlKey ? "pan" : "orbit";
    return "box-select";
  }
  // MICRO-SPAZIO-3D-3 · the right button dragged pans (a trackpad's two-finger
  // press and drag arrives as one); released without moving it is the menu's
  if (button === 2) return "pan";
  return null;
}

/**
 * MICRO-SPAZIO-3D-3 p.3 · the pan GRABS THE SCENE, as Blender's: the point
 * grabbed stays under the pointer. `depth` is the grabbed point's distance
 * along the view (the surface under the pointer, else the orbit centre's);
 * `pxAtUnitDepth` the world length of a screen pixel one metre away (an
 * orthographic view: the length of a pixel, `ortho` true). The camera moves
 * OPPOSITE to the mouse: dragged right, the scene goes right. Returns the
 * camera's (and the pivot's) displacement in camera axes: [right, up].
 * Measured on 16 Oct 2026 before: −0.936 scene pixels per mouse pixel (the
 * scene went the other way, at the pivot's depth).
 */
export function grabPan(dx: number, dy: number, depth: number, pxAtUnitDepth: number, ortho = false): [number, number] {
  const k = ortho ? pxAtUnitDepth : Math.max(1e-6, depth) * pxAtUnitDepth;
  return [-dx * k || 0, dy * k || 0];
}

/** The continuous zoom of Ctrl + middle drag: up comes nearer, as Blender. */
export function dragZoomFactor(dy: number): number {
  return Math.exp(dy * 0.006);
}
