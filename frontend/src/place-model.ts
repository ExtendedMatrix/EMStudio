/**
 * MICRO-PT113 (E.D., 23 Dec 2026) · FROM THE DOCUMENT TO THE SPACE: a model
 * that landed neither scaled nor georeferenced (StratiField's series: a
 * resource linked to the units of the series, no RM) becomes a representation
 * model when the person DRAGS it into the Space, scales it and places it. The
 * drag is the explicit act. Pure: `check-place-model.mjs`.
 *
 * What this module keeps, said once:
 *  · the placement is a similarity in the data's frame (Blender's, Z up, the
 *    study's metres): world = s · R · local + t — `Placement`; the scene's
 *    points (three's axes, Y up) are turned with `threeToData` / `dataToThree`;
 *  · the four steps, each skippable: the SCALE (two points on the model and
 *    the true distance between them, or a factor typed, or «scale not known»),
 *    the LEVEL (three points of a horizontal plane on the model: their normal
 *    goes up), the POSITION (the gizmo; or three or more pairs model → scene,
 *    `similarityFit` of space-pose.ts, the residual said), the EPOCH (the one
 *    covering the date of the shots; else a «current state» already in the
 *    graph, else «current state» created from that date — MICRO-PT116 — which
 *    the person confirms);
 *  · what is written, in ONE undo step, is s3Dgraphy's own shape
 *    (`hat_as_representation_model` + `registration_transform`, composed — no
 *    promotion function exists there): an RM (`representation_model`, its
 *    `data.transform` the drawing's), `RM -has_linked_resource-> resource` (the
 *    SAME resource: no copy of the file), `epoch -has_representation_model-> RM`,
 *    `document -has_representation_model-> RM` (no unit is bound to the RM since
 *    MICRO-PT137: a unit is visible in a model, visible-in.ts), and
 *    a `registration_transform` (`resource -has_registration_transform->`)
 *    carrying rotation, translation, scale, rms, residuals, `scale_origin` and
 *    who placed it, when (`created_by`, `created_at`, as the photogrammetry's
 *    delta writes them). Its id is derived from the RM's; placing again writes
 *    a NEW one (`<rm>-registration-<n>`, MICRO-PT116: the history kept, the
 *    last in force), «back to a document» removes the RM and the transforms
 *    this gesture wrote, never the document, the resource, nor a transform
 *    of StratiField's or of the control points;
 *  · `scale_origin` tells the truth: a measured distance or a known factor =
 *    `prior`, pairs with coordinates = `control`, «not known» = `arbitrary`
 *    (the model is then labelled «not to scale»).
 */
import { isMetric as isMetricInForce, PLACEMENT_COMPONENTS, placementOriginsOf, registrationInForce, registrationsOn } from "./in-force";
import type { Component, Origin } from "./in-force";
import { pyFloatRepr, pyRepr, stableId } from "./model-card";
import { similarityFit } from "./space-pose";
import { mediaKindOf } from "./media";
import { isUnitType } from "./visible-in";
import type { Xf } from "./transform3d";
import { blenderEulerFromQuat, quatFromBlenderEuler, readTransform, transformData } from "./transform3d";

export type V3 = [number, number, number];
export type M3 = [V3, V3, V3];
interface N { id: string; node_type?: string; name?: unknown; description?: unknown; data?: Record<string, unknown> | null; removed?: unknown }
interface E { id?: string; source: string; target: string; edge_type: string }
export interface G { nodes: N[]; edges: E[] }

// ── the similarity ──────────────────────────────────────────────────────────

/** world = s · R · local + t, in the data's frame (Z up) */
export interface Placement { s: number; R: M3; t: V3 }
export const IDENTITY_PLACEMENT: Placement = { s: 1, R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0] };

const sub = (a: readonly number[], b: readonly number[]): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: readonly number[], b: readonly number[]): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scl = (a: readonly number[], k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: readonly number[], b: readonly number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: readonly number[], b: readonly number[]): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: readonly number[]): number => Math.hypot(a[0], a[1], a[2]);
const mv = (R: readonly (readonly number[])[], p: readonly number[]): V3 =>
  [R[0][0] * p[0] + R[0][1] * p[1] + R[0][2] * p[2], R[1][0] * p[0] + R[1][1] * p[1] + R[1][2] * p[2], R[2][0] * p[0] + R[2][1] * p[1] + R[2][2] * p[2]];
const mt = (R: M3): M3 => [[R[0][0], R[1][0], R[2][0]], [R[0][1], R[1][1], R[2][1]], [R[0][2], R[1][2], R[2][2]]];
const mm = (A: M3, B: M3): M3 => [0, 1, 2].map((i) => [0, 1, 2].map((j) => A[i][0] * B[0][j] + A[i][1] * B[1][j] + A[i][2] * B[2][j])) as M3;
const mean = (ps: readonly V3[]): V3 => scl(ps.reduce((a, p) => add(a, p), [0, 0, 0] as V3), 1 / ps.length);

export function applyPlacement(p: Placement, local: readonly number[]): V3 { return add(scl(mv(p.R, local), p.s), p.t); }
export function toLocal(p: Placement, world: readonly number[]): V3 { return scl(mv(mt(p.R), sub(world, p.t)), 1 / p.s); }

/** three's axes (Y up) → the data's (Z up), the glTF exporter's rule reversed */
export const threeToData = (v: readonly number[]): V3 => [v[0], -v[2], v[1]];
export const dataToThree = (v: readonly number[]): V3 => [v[0], v[2], -v[1]];

/** a rotation matrix from a quaternion [w, x, y, z] */
function matOfQuat(q: readonly number[]): M3 {
  const [w, x, y, z] = q;
  return [[1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
          [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
          [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)]];
}
/** a quaternion [w, x, y, z] from a rotation matrix (Shepperd) */
function quatOfMat(R: M3): [number, number, number, number] {
  const tr = R[0][0] + R[1][1] + R[2][2];
  let w: number, x: number, y: number, z: number;
  if (tr > 0) { const S = Math.sqrt(tr + 1) * 2; w = S / 4; x = (R[2][1] - R[1][2]) / S; y = (R[0][2] - R[2][0]) / S; z = (R[1][0] - R[0][1]) / S; }
  else if (R[0][0] > R[1][1] && R[0][0] > R[2][2]) { const S = Math.sqrt(1 + R[0][0] - R[1][1] - R[2][2]) * 2; w = (R[2][1] - R[1][2]) / S; x = S / 4; y = (R[0][1] + R[1][0]) / S; z = (R[0][2] + R[2][0]) / S; }
  else if (R[1][1] > R[2][2]) { const S = Math.sqrt(1 + R[1][1] - R[0][0] - R[2][2]) * 2; w = (R[0][2] - R[2][0]) / S; x = (R[0][1] + R[1][0]) / S; y = S / 4; z = (R[1][2] + R[2][1]) / S; }
  else { const S = Math.sqrt(1 + R[2][2] - R[0][0] - R[1][1]) * 2; w = (R[1][0] - R[0][1]) / S; x = (R[0][2] + R[2][0]) / S; y = (R[1][2] + R[2][1]) / S; z = S / 4; }
  const n = Math.hypot(w, x, y, z) || 1;
  return [w / n, x / n, y / n, z / n];
}

/** The placement as `data.transform` reads it: about the file's origin (pivot [0, 0, 0]), uniform scale. */
export function placementToXf(p: Placement): Xf {
  return { position: [...p.t] as V3, rotation: blenderEulerFromQuat(quatOfMat(p.R)) as V3, scale: [p.s, p.s, p.s], up_axis: "Z", pivot: [0, 0, 0] };
}
/** …and back. A transform with a pivot is folded about the origin; a scale
 *  that is not uniform is read as its geometric mean (a placement is a similarity). */
export function xfToPlacement(xf: Xf, pivot: V3 | null = null): Placement {
  const R = matOfQuat(quatFromBlenderEuler(xf.rotation));
  const s = Math.cbrt(Math.abs(xf.scale[0] * xf.scale[1] * xf.scale[2])) || 1;
  const pv = xf.pivot ?? pivot ?? [0, 0, 0];
  // v' = position + pivot + R·S·(v − pivot) → t = position + pivot − s·R·pivot
  const t = sub(add(xf.position, pv), scl(mv(R, pv), s));
  return { s, R, t };
}

// ── the steps ───────────────────────────────────────────────────────────────

/** SCALE by two points ON THE MODEL (its own frame) and the true distance
 *  between them: the factor, the world of the first point kept. Null when the
 *  two points are one or the distance is not a positive number. */
export function scaleByTwoPoints(p: Placement, a: V3, b: V3, trueDistance: number): { placement: Placement; factor: number; measured: number } | null {
  const measured = len(sub(b, a));
  if (!(measured > 1e-12) || !(trueDistance > 0) || !Number.isFinite(trueDistance)) return null;
  const factor = trueDistance / measured;
  return { placement: rescale(p, factor, a), factor, measured };
}
/** SCALE by a factor typed (the model's units × factor = metres), about a point of the model kept still. */
export function rescale(p: Placement, factor: number, anchorLocal: V3 = [0, 0, 0]): Placement {
  const w = applyPlacement(p, anchorLocal);
  const s = factor;
  return { s, R: p.R, t: sub(w, scl(mv(p.R, anchorLocal), s)) };
}

/** LEVEL: three points of a horizontal plane on the model → the rotation that
 *  turns the plane's normal UP (+Z), the shortest one; their centroid kept.
 *  Null when the three are on one line. */
export function levelByThree(p: Placement, p1: V3, p2: V3, p3: V3): Placement | null {
  const nLocal = cross(sub(p2, p1), sub(p3, p1));
  const size = Math.max(len(sub(p2, p1)), len(sub(p3, p1)), 1e-12);
  if (len(nLocal) < 1e-9 * size * size) return null;
  let n = mv(p.R, nLocal);
  n = scl(n, 1 / len(n));
  if (n[2] < 0) n = scl(n, -1);   // a plane has two faces: up is the nearer one
  const up: V3 = [0, 0, 1];
  const axis = cross(n, up), sin = len(axis), cos = dot(n, up);
  let Q: M3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  if (sin > 1e-12) {
    const k = scl(axis, 1 / sin), ang = Math.atan2(sin, cos);
    const h = Math.sin(ang / 2);
    Q = matOfQuat([Math.cos(ang / 2), k[0] * h, k[1] * h, k[2] * h]);
  }
  const c = mean([p1, p2, p3]);
  const w = applyPlacement(p, c);
  const R = mm(Q, p.R);
  return { s: p.s, R, t: sub(w, scl(mv(R, c), p.s)) };
}

export interface PairFit { placement: Placement; rms: number; residuals: Record<string, number> }
/** POSITION by pairs: points on the model (its own frame) and the same points
 *  in the scene (the graph's coordinates) — three or more, not on one line. */
export function fitPairs(pairs: ReadonlyArray<{ id: string; local: V3; world: V3 }>): PairFit | null {
  if (pairs.length < 3) return null;
  const f = similarityFit(pairs.map((x) => x.local), pairs.map((x) => x.world));
  if (!f) return null;
  const placement: Placement = { s: f.s, R: f.R as M3, t: f.t };
  const residuals: Record<string, number> = {};
  for (const x of pairs) residuals[x.id] = len(sub(applyPlacement(placement, x.local), x.world));
  return { placement, rms: f.rms, residuals };
}

export type ScaleWay = "points" | "factor" | "unknown" | null;
/** Where the scale comes from (s3Dgraphy `RegistrationTransformNode.SCALE_ORIGINS`):
 *  pairs with coordinates = control; a measured distance or a known factor =
 *  prior; «not known» = arbitrary; nothing said = not declared (null). */
export function scaleOriginOf(way: ScaleWay, pairs: boolean): "control" | "prior" | "arbitrary" | null {
  if (pairs) return "control";
  if (way === "points" || way === "factor") return "prior";
  if (way === "unknown") return "arbitrary";
  return null;
}

// ── what is placed ──────────────────────────────────────────────────────────

const str = (v: unknown): string => (v == null ? "" : String(v));
const alive = (n: N | undefined): n is N => !!n && !n.removed;
const RM_TYPES = new Set(["representation_model"]);

/** A 3D file the Space draws: a glTF / glb, an OBJ, a PLY, a tileset, a splat —
 *  by its locator, its media type or its declared kind. */
export function drawable3d(d: Record<string, unknown>, name = ""): boolean {
  const loc = str(d.url ?? d.filename ?? d.path);
  const mt = str(d.media_type);
  if (str(d.resource_type) === "3d_model" || str(d.kind) === "3d_model") return true;
  if (/^model\//i.test(mt)) return true;
  if (/\.(3tz|ply|splat|ksplat|spz)$/i.test(loc) || /(^|\/)tileset\.json$/i.test(loc)) return true;
  return mediaKindOf(loc || name, mt) === "3d";
}

export interface Placeable {
  resourceId: string;
  name: string;
  /** the document that records it (`document -has_linked_resource-> resource`), when there is one */
  documentId: string | null;
  /** the units of the series present in the graph (`US -has_linked_resource-> resource`) */
  units: string[];
  /** …and those NAMED by an edge but absent from the graph: said, never invented */
  absentUnits: string[];
  /** an RM already placed on this resource: one goes to it, never a duplicate */
  existingRm: string | null;
  /** MICRO-PT132 · the units the document documents (`unit -has_documentation-> document`), as promote_model_to_rm links them */
  documented?: string[];
}
export type PlaceableVerdict = { ok: true; placeable: Placeable } | { ok: false; why: "none" | "not3d" };

/** What a node offers to be placed: a resource (a 3D file), a document with
 *  one, a resource file of a set. */
export function placeableOf(g: G, id: string): PlaceableVerdict {
  const byId = new Map(g.nodes.filter(alive).map((n) => [n.id, n]));
  const n = byId.get(id);
  if (!n) return { ok: false, why: "none" };
  const nt = str(n.node_type);
  const is3d = (r: N | undefined) => !!r && r.node_type === "resource" && drawable3d(r.data ?? {}, str(r.name));
  let res: N | undefined;
  if (nt === "resource") res = n;
  else if (nt === "resource_file") res = byId.get(g.edges.find((e) => e.target === id && e.edge_type === "has_file")?.source ?? "");
  else if (RM_TYPES.has(nt)) res = byId.get(g.edges.find((e) => e.source === id && e.edge_type === "has_linked_resource")?.target ?? "");
  else res = g.edges.filter((e) => e.source === id && e.edge_type === "has_linked_resource").map((e) => byId.get(e.target)).find(is3d);
  if (!res) return { ok: false, why: nt === "resource" || nt === "document" ? "not3d" : "none" };
  if (!is3d(res)) return { ok: false, why: "not3d" };
  const rid = res.id;
  const into = g.edges.filter((e) => e.target === rid && e.edge_type === "has_linked_resource");
  const documentId = nt === "document" ? id : into.map((e) => byId.get(e.source)).find((x) => x?.node_type === "document")?.id ?? null;
  const units: string[] = [], absentUnits: string[] = [];
  for (const e of into) {
    const s = byId.get(e.source);
    if (!s) { if (!g.nodes.some((x) => x.id === e.source)) absentUnits.push(e.source); continue; }
    if (isUnitType(s.node_type) && !units.includes(s.id)) units.push(s.id);
  }
  const existingRm = into.map((e) => byId.get(e.source)).find((x) => x && RM_TYPES.has(str(x.node_type)))?.id ?? null;
  const documented = documentId ? g.edges.filter((e) => e.edge_type === "has_documentation" && e.target === documentId && byId.has(e.source)).map((e) => e.source)
    .filter((u, i, a) => a.indexOf(u) === i && isUnitType(byId.get(u)?.node_type)) : [];
  return { ok: true, placeable: { resourceId: rid, name: str(res.name) || rid, documentId, units, absentUnits: [...new Set(absentUnits)], existingRm, documented } };
}

// ── the epoch ───────────────────────────────────────────────────────────────

const yearOf = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  const m = /^(-?\d{1,4})/.exec(str(v).trim());
  return m ? Number(m[1]) : null;
};
export interface EpochProposal {
  epochId: string | null;
  /** the year it is read from, and from what */
  year: number | null;
  from: "shots" | "acquired" | "created" | null;
  /** true: the epoch covers that year; false: a proposal for the person to confirm */
  covers: boolean;
  /** MICRO-PT116 · none covers it and the date is known: «current state» to CREATE from that year (only with the confirmation) */
  create: { year: number } | null;
  /** the epoch proposed is a «current state» already in the graph (used, never a second one) */
  current: boolean;
}
/** The epoch of a model: the one covering the date of the shots (the
 *  photographs it was derived from, `dtc_derived_from` / the act's inputs,
 *  their `taken_at`), else of its acquisition (`data.acquired` of the resource or
 *  its document), else of its making (`created_at`); none covering it: the
 *  newest epoch, as «current state» — a proposal, the person confirms. */
/** MICRO-PT116 (E.D., 24 Dec 2026) · none covering it: a «current state» epoch
 *  already in the graph (its name in any of the app's languages,
 *  `currentNames`) is the one; else, the date known, «current state» to create
 *  from it — the caller names it in the graph's language and creates it only
 *  with the confirmation; the date unknown: nothing proposed, nothing created
 *  (it is said). The newest epoch is no longer proposed. */
export function proposeEpoch(g: G, resourceId: string, documentId: string | null = null, currentNames: readonly string[] = []): EpochProposal {
  const byId = new Map(g.nodes.filter(alive).map((n) => [n.id, n]));
  const res = byId.get(resourceId);
  const inputs = new Set<string>();
  for (const e of g.edges) {
    if (e.edge_type === "dtc_derived_from" && e.source === resourceId) inputs.add(e.target);
    if (e.edge_type === "dtc_had_output" && e.target === resourceId)
      for (const x of g.edges) if (x.edge_type === "dtc_had_input" && x.source === e.source) inputs.add(x.target);
  }
  const shots = [...inputs].map((i) => yearOf(byId.get(i)?.data?.taken_at)).filter((y): y is number => y != null);
  let year: number | null = null, from: EpochProposal["from"] = null;
  if (shots.length) { year = Math.max(...shots); from = "shots"; }
  else {
    const acq = yearOf(res?.data?.acquired) ?? (documentId ? yearOf(byId.get(documentId)?.data?.acquired) : null);
    if (acq != null) { year = acq; from = "acquired"; }
    else { const c = yearOf(res?.data?.created_at); if (c != null) { year = c; from = "created"; } }
  }
  const epochs = g.nodes.filter(alive).filter((n) => n.node_type === "EpochNode")
    .map((n) => ({ id: n.id, a: Number(n.data?.start_time), b: Number(n.data?.end_time) }));
  if (year != null) {
    const hit = epochs.filter((e) => Number.isFinite(e.a) && Number.isFinite(e.b) && e.a <= year! && year! <= e.b)
      .sort((x, y) => (x.b - x.a) - (y.b - y.a))[0];
    if (hit) return { epochId: hit.id, year, from, covers: true, create: null, current: false };
  }
  const names = new Set(currentNames.map((x) => x.trim().toLowerCase()).filter(Boolean));
  const cur = g.nodes.filter(alive).find((n) => n.node_type === "EpochNode" && names.has(str(n.name).trim().toLowerCase()));
  if (cur) return { epochId: cur.id, year, from, covers: false, create: null, current: true };
  return { epochId: null, year, from, covers: false, create: year != null ? { year } : null, current: false };
}

/** the «current state» epoch to create (EpochNode's declared properties: name, description, start_time, end_time) [scelta: from the year of the acquisition to that same year] */
export const currentStateEpoch = (year: number, name: string): { name: string; start: number; end: number } => ({ name, start: year, end: year });

// ── the shape written ───────────────────────────────────────────────────────

/** MICRO-PT116 (E.D., 24 Dec 2026: «sì a tutto») · placing again keeps the
 *  history. Every placement by hand writes a NEW transform, as the datamodel
 *  says (`has_registration_transform`: a re-registration adds a node, the old
 *  one stays as provenance, s3Dgraphy's `registration_of` takes the LAST
 *  added). The transforms this gesture writes are known by their id, derived
 *  from the RM's — `<rm>-registration-<n>` — and by nothing in `data`; the id
 *  of before, `<rm>-registration` (no number), is still one of them. Those of
 *  StratiField's landing or of the control points are in the same history
 *  and are never touched. */
export const registrationIdOf = (rmId: string, n?: number): string => (n ? `${rmId}-registration-${n}` : `${rmId}-registration`);
const reEsc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** the number of a transform written by this gesture (0 for the id of before), else null */
export function byHandNumber(rmId: string, transformId: string): number | null {
  const m = new RegExp(`^${reEsc(rmId)}-registration(?:-(\\d+))?$`).exec(transformId);
  return m ? (m[1] ? Number(m[1]) : 0) : null;
}
export const isByHand = (rmId: string, transformId: string): boolean => byHandNumber(rmId, transformId) != null;
/** the id of the next placement by hand: one more than any written (removed ones too: an id is never reused) */
export function nextRegistrationIdOf(g: G, rmId: string): string {
  let n = 0;
  for (const x of g.nodes) { const k = byHandNumber(rmId, x.id); if (k != null && k > n) n = k; }
  return registrationIdOf(rmId, n + 1);
}
const resourceOfRm = (g: G, rmId: string): string | null =>
  g.edges.find((e) => e.source === rmId && e.edge_type === "has_linked_resource")?.target ?? null;

export interface RegistrationEntry {
  id: string;
  /** written by «Place» / «Place again» / «Go back to this one» on this RM */
  byHand: boolean;
  /** by control points (a `has_gcp_set`) */
  gcp: boolean;
  /** the last added: the one in force (s3Dgraphy `registration_of`) */
  current: boolean;
  at: string | null; by: string | null; rms: number | null; scaleOrigin: string | null;
}
/** The placements of an RM's resource, in the order they were added; `current`
 *  is the one in force (MICRO-PT120: in-force.ts, s3Dgraphy `registration_in_force`). */
export function registrationsOf(g: G, rmId: string): RegistrationEntry[] {
  const res = resourceOfRm(g, rmId);
  if (!res) return [];
  const byId = new Map(g.nodes.filter(alive).map((n) => [n.id, n]));
  const cur = registrationInForce(g, res);
  return registrationsOn(g, res).map((id) => {
    const d = byId.get(id)!.data ?? {};
    return { id, byHand: isGestureTransform(g, res, rmId, byId.get(id)!), gcp: g.edges.some((e) => e.edge_type === "has_gcp_set" && e.source === id),
      current: id === cur, at: d.created_at ? str(d.created_at) : null, by: d.created_by ? str(d.created_by) : null,
      rms: typeof d.rms === "number" ? d.rms : null, scaleOrigin: d.scale_origin ? str(d.scale_origin) : null };
  });
}
/** the entry of the placement in force (null when none) */
export const inForceOf = (g: G, rmId: string): RegistrationEntry | null => registrationsOf(g, rmId).find((r) => r.current) ?? null;
/** the placement in force: s3Dgraphy `registration_of`, on the resource */
export const currentRegistrationOf = (g: G, rmId: string): string | null => inForceOf(g, rmId)?.id ?? null;

/** the drawing of a transform: its similarity in the study's frame — minus the
 *  study's shift when it is written in the study's CRS (as the desk draws a
 *  registration by points); a placement by hand (`crs` null) is the drawing's own */
export function placementOfRegistration(d: Record<string, unknown> | null | undefined, frame: { crs: string | null; shift: V3 } = { crs: null, shift: [0, 0, 0] }): Placement | null {
  if (!d) return null;
  const R = d.rotation as number[][] | undefined, t = d.translation as number[] | undefined;
  if (!Array.isArray(R) || R.length !== 3 || !Array.isArray(t) || t.length !== 3) return null;
  const s = Number(d.scale ?? 1) || 1;
  const crs = d.crs ? str(d.crs) : null;
  const sh = crs && (!frame.crs || crs === frame.crs) ? frame.shift : [0, 0, 0];
  return { s, R: R.map((r) => r.map(Number)) as M3, t: [Number(t[0]) - sh[0], Number(t[1]) - sh[1], Number(t[2]) - sh[2]] };
}

/** «Go back to this one»: a NEW transform equal to that one (who and when are
 *  of now), last in the history, its control set followed when it had one; the
 *  RM drawn by it. Nothing else moves. */
export function goBackDelta(g: G, rmId: string, fromId: string, o: { author?: string | null; at: string; frame?: { crs: string | null; shift: V3 } }): { node: N; edges: Array<E & { id: string }>; transform: Record<string, unknown> } | null {
  const res = resourceOfRm(g, rmId);
  const from = g.nodes.find((n) => n.id === fromId && alive(n));
  const P = placementOfRegistration(from?.data, o.frame);
  if (!res || !from || !P) return null;
  const id = nextRegistrationIdOf(g, rmId);
  const data: Record<string, unknown> = { ...JSON.parse(JSON.stringify(from.data ?? {})), created_by: o.author || null, created_at: o.at };
  const node: N = { id, node_type: "registration_transform", name: str(from.name) || "Registration",
    description: `the placement ${fromId} chosen again`, data };
  const edge = (source: string, target: string, edge_type: string) => ({ id: `${source}__${edge_type}__${target}`, source, target, edge_type });
  const edges = [edge(res, id, "has_registration_transform"),
    ...g.edges.filter((e) => e.edge_type === "has_gcp_set" && e.source === fromId).map((e) => edge(id, e.target, "has_gcp_set"))];
  return { node, edges, transform: transformData(placementToXf(P)) as unknown as Record<string, unknown> };
}

// ── MICRO-PT132 · the four components, each with its origin ───────────────────
// (E.D., 26 Dec 2026, 23:05; confirmed 27 Dec, 00:12) The placement says,
// for each of its four components, where it comes from — in words: «measured»
// (`prior`), «from control points» (`control`), «arbitrary», «I don't know»
// (not declared). A position or an orientation given by hand is a measure only
// when the person says what it rests on: «it matches a model or a survey already
// placed» (which one) or «I know where it is» (how); their words go into the
// description of the placement. Nothing is taken silently from the placement of
// before: it is shown («before it was…») and taking it back is a gesture.

export type RestsOn = "model" | "known";
export interface Declared {
  origin: Origin | null;
  /** s3Dgraphy `PRIOR_SENSORS`, only on a prior (`measured_distance` for two points and a distance) */
  sensor?: string | null;
  /** a position / orientation by hand: what it rests on */
  rests?: RestsOn | null;
  /** «matches»: the id of the model or survey already placed */
  on?: string | null;
  /** the person's words: how it is known, how it was measured */
  how?: string | null;
  /** taken back from the placement of before, by a gesture (its words are there) */
  kept?: boolean;
}
export type Declaration = Record<Component, Declared>;
export const undeclared = (): Declaration => ({ scale: { origin: null }, levelling: { origin: null }, orientation: { origin: null }, position: { origin: null } });
export const originsOfDecl = (d: Declaration): Record<Component, Origin | null> =>
  Object.fromEntries(PLACEMENT_COMPONENTS.map((c) => [c, d[c]?.origin ?? null])) as Record<Component, Origin | null>;
export function sensorsOfDecl(d: Declaration): Partial<Record<Component, string>> {
  const out: Partial<Record<Component, string>> = {};
  for (const c of PLACEMENT_COMPONENTS) if (d[c]?.origin === "prior" && d[c]?.sensor) out[c] = d[c].sensor!;
  return out;
}
/** a prior given by hand on the position or the orientation is a measure only when it says what it rests on */
export function declaredEnough(x: Declared): boolean {
  if (x.origin !== "prior" || x.sensor || x.kept) return true;
  if (x.rests === "model") return !!x.on;
  if (x.rests === "known") return !!str(x.how).trim();
  return !!str(x.how).trim();
}

/** The description of the placement: what each measured component rests on, the person's words kept as typed. */
export function placementWords(d: Declaration, nameOf: (id: string) => string = (id) => id): string {
  const parts: string[] = [];
  for (const c of PLACEMENT_COMPONENTS) {
    const x = d[c];
    if (!x || x.origin == null) continue;
    let w = `${c}: ${x.origin}`;
    if (x.sensor) w += ` (${x.sensor})`;
    if (x.rests === "model" && x.on) w += ` — matches ${nameOf(x.on)} [${x.on}], already placed`;
    else if (x.rests === "known") w += " — I know where it is";
    else if (x.kept) w += " — as declared in the placement before";
    if (str(x.how).trim()) w += `: «${str(x.how).trim()}»`;
    parts.push(w);
  }
  return parts.length ? `placed by hand · ${parts.join("; ")}` : "placed by hand · nothing declared";
}

/** s3Dgraphy `rm_id_for(model_id)`: the RM of a model, the same id the node writes */
export const rmIdFor = (modelId: string): string => stableId("representation_model", modelId);

const pyF = (x: number): string => pyFloatRepr(Number(x));
const pyQ = (v: string | null | undefined): string => (v == null ? "None" : pyRepr(v));
/** s3Dgraphy `promote_model_to_rm`'s transform id (MICRO-COL1 point 4): its
 *  numbers AND its origins and sensors — the same placement written by EMStudio
 *  and by the node is one node. */
export function placementTransformId(modelId: string, R: readonly (readonly number[])[], t: readonly number[], s: number, crs: string | null,
  origins: Record<Component, Origin | null>, sensors: Partial<Record<Component, string>>): string {
  const params = `([${R.map((r) => `[${r.map(pyF).join(", ")}]`).join(", ")}], [${t.map(pyF).join(", ")}], ${pyF(s)}, ${pyQ(crs)})`;
  const stated = `(${[...PLACEMENT_COMPONENTS].sort().map((c) => `(${pyRepr(c)}, ${pyQ(origins[c])})`).join(", ")})`;
  const sens = `[${Object.keys(sensors).sort().map((c) => `(${pyRepr(c)}, ${pyRepr(sensors[c as Component]!)})`).join(", ")}]`;
  return stableId("registration", modelId, "placed", params, stated, sens);
}

export interface PlacementInput {
  placeable: Placeable;
  rmId: string;
  placement: Placement;
  /** MICRO-PT132 · the four components, each with its origin (and what it rests on) */
  decl: Declaration;
  epochId: string | null;
  rms?: number | null;
  residuals?: Record<string, number> | null;
  author?: string | null;
  at: string;
  /** names for the words of the description (the model a placement matches) */
  nameOf?: (id: string) => string;
  /** the id of before (`<rm>-registration-<n>`, versions ≤ 222) — only to rebuild such a history; the gesture never passes it */
  registrationId?: string;
}
export interface PlacementDelta { nodes: N[]; edges: Array<E & { id: string }> }

const r10 = (x: number): number => { const r = Math.round(x * 1e10) / 1e10; return Math.abs(r) < 1e-15 ? 0 : r; };
const edgeOf = (source: string, target: string, edge_type: string) => ({ id: `${source}__${edge_type}__${target}`, source, target, edge_type });

/** The registration transform of a placement by hand, as s3Dgraphy writes it
 *  (`RegistrationTransformNode`: rotation, translation, scale, crs, rms,
 *  residuals, the four `<component>_origin`, the `<component>_sensor` of a
 *  prior; who and when), its id `placementTransformId`. */
export function placementTransform(i: Omit<PlacementInput, "rmId" | "epochId">): N {
  const P = i.placement;
  const R = P.R.map((row) => row.map(r10)), t = P.t.map(r10), s = r10(P.s);
  const origins = originsOfDecl(i.decl), sensors = sensorsOfDecl(i.decl);
  const data: Record<string, unknown> = {};
  for (const c of PLACEMENT_COMPONENTS) if (origins[c]) data[`${c}_origin`] = origins[c];
  for (const c of PLACEMENT_COMPONENTS) if (sensors[c]) data[`${c}_sensor`] = sensors[c];
  Object.assign(data, { rotation: R, translation: t, scale: s, crs: null, rms: i.rms ?? null, residuals: i.residuals ?? {},
    created_by: i.author || null, created_at: i.at });
  return { id: i.registrationId ?? placementTransformId(i.placeable.resourceId, R, t, s, null, origins, sensors), node_type: "registration_transform",
    name: "Registration (placed by hand)", description: placementWords(i.decl, i.nameOf), data };
}

/** The RM and its transform — the shape of s3Dgraphy `promote_model_to_rm`: the
 *  RM (`rm_id_for`, its `data.transform` the drawing's), `document
 *  -has_representation_model-> RM`, `RM -has_linked_resource-> model`, `model
 *  -has_registration_transform-> transform`, `epoch -has_representation_model->
 *  RM` (the canonical edge, epoch-moves.ts). NO unit is bound to the RM
 *  (MICRO-PT137; s3Dgraphy MICRO-COL3, E.D. 27 Dec 2026: an RM is the model of
 *  an EPOCH, a unit is VISIBLE in a model): the units keep their
 *  `has_documentation` and `has_linked_resource`, read by visible-in.ts. */
export function placementDelta(i: PlacementInput): PlacementDelta {
  const p = i.placeable;
  const rm: N = { id: i.rmId, node_type: "representation_model", name: p.name, description: "",
    data: { transform: transformData(placementToXf(i.placement)) } };
  const t = placementTransform(i);
  const edges = [edgeOf(i.rmId, p.resourceId, "has_linked_resource"), edgeOf(p.resourceId, t.id, "has_registration_transform")];
  if (p.documentId) edges.push(edgeOf(p.documentId, i.rmId, "has_representation_model"));
  if (i.epochId) edges.push(edgeOf(i.epochId, i.rmId, "has_representation_model"));
  return { nodes: [rm, t], edges };
}

/** MICRO-PT132 point 4 · a placement that does not let the model in: NO RM —
 *  the model stays a document; the work done is kept as an incomplete
 *  placement on the model (its transform, `model -has_registration_transform->`)
 *  and taken up again from there. */
export function incompleteDelta(i: Omit<PlacementInput, "rmId" | "epochId">): PlacementDelta {
  const t = placementTransform(i);
  return { nodes: [t], edges: [edgeOf(i.placeable.resourceId, t.id, "has_registration_transform")] };
}

/** MICRO-PT137 point 10a · the same placement chosen AGAIN: its id is its
 *  content, alive in the graph, while ANOTHER placement is in force — the old
 *  node keeps its birth stamp and could not come back in force. As «Go back to
 *  this one» and as the node's route (`chosen_again`): a copy born now,
 *  `<rm>-registration-<n>`. Given back as it is when the id is new, or in force
 *  already. */
export function chosenAgain(g: G, delta: PlacementDelta, modelId: string, rmId: string): { delta: PlacementDelta; again: boolean } {
  const t = delta.nodes.find((n) => n.node_type === "registration_transform");
  const there = t && g.nodes.find((n) => n.id === t.id);
  if (!t || !there || !alive(there) || (there.data as Record<string, unknown> | null)?.removed) return { delta, again: false };
  // in force already, itself or as its own copy: nothing to write
  const cur = registrationInForce(g as never, modelId);
  if (cur === t.id || (cur && contentIdOf(g, modelId, g.nodes.find((n) => n.id === cur)) === t.id)) return { delta, again: false };
  const id = nextRegistrationIdOf(g, rmId);
  return { again: true, delta: {
    nodes: delta.nodes.map((n) => (n === t ? { ...t, id } : n)),
    edges: delta.edges.map((e) => (e.target === t.id ? edgeOf(e.source, id, e.edge_type) : e)) } };
}

/** MICRO-PT137 point 10b · where an RM is DRAWN. Its `data.transform` is the
 *  drawing EMStudio writes; an RM born of the node's route
 *  (`promote_model_to_rm`) has none, and one placed again by the node keeps the
 *  drawing of an EARLIER placement: both are read from the registration in
 *  force. A drawing that no placement explains is the person's (the gizmo moved
 *  it) and stays. Null: nothing says where it is. */
export function drawnXfOf(g: G, rmId: string, frame: { crs: string | null; shift: V3 } = { crs: null, shift: [0, 0, 0] }): Xf | null {
  const rm = g.nodes.find((n) => n.id === rmId && alive(n));
  if (!rm) return null;
  const own = readTransform(rm.data ?? null);
  const model = g.edges.filter((e) => e.source === rmId && e.edge_type === "has_linked_resource").map((e) => e.target).find((m) => registrationInForce(g as never, m));
  if (!model) return own;
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const cur = registrationInForce(g as never, model)!;
  const at = (id: string): Placement | null => {
    const d = byId.get(id)?.data ?? {};
    // a placement in ANOTHER system than the study's cannot be laid here
    if (d.crs && frame.crs && str(d.crs) !== frame.crs) return null;
    return placementOfRegistration(d, frame);
  };
  const now = at(cur);
  if (!now) return own;
  if (!own) return placementToXf(now);
  const mine = xfToPlacement(own);
  const same = (p: Placement | null): boolean => {
    if (!p) return false;
    const near = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
    return near(p.s, mine.s) && p.t.every((v, i) => near(v, mine.t[i])) && p.R.every((r, i) => r.every((v, j) => near(v, mine.R[i][j])));
  };
  if (same(now)) return own;
  return registrationsOn(g as never, model).some((id) => id !== cur && same(at(id))) ? placementToXf(now) : own;
}

/** a transform this gesture wrote on that model: the ids of before
 *  (`<rm>-registration[-n]`), or one whose id is its own numbers and origins
 *  (`placementTransformId`, as the node writes it too) — never one with a control set */
export function isGestureTransform(g: G, modelId: string, rmId: string | null, n: N): boolean {
  if (n.node_type !== "registration_transform") return false;
  if (rmId && isByHand(rmId, n.id)) return true;
  if (g.edges.some((e) => e.edge_type === "has_gcp_set" && e.source === n.id)) return false;
  return contentIdOf(g, modelId, n) === n.id;
}
/** the id a placement's own numbers, origins and sensors give it (null: not a placement) */
function contentIdOf(g: G, modelId: string, n: N | undefined): string | null {
  const d = n?.data ?? {};
  const R = d.rotation as number[][] | undefined, t = d.translation as number[] | undefined;
  if (!n || !Array.isArray(R) || !Array.isArray(t)) return null;
  const origins = placementOriginsOf(g as never, n.id);
  const sensors: Partial<Record<Component, string>> = {};
  for (const c of PLACEMENT_COMPONENTS) if (d[`${c}_sensor`]) sensors[c] = str(d[`${c}_sensor`]);
  try { return placementTransformId(modelId, R, t, Number(d.scale ?? 1), d.crs ? str(d.crs) : null, origins, sensors); }
  catch { return null; }
}

/** «Back to a document»: what goes — the RM and ONLY the transforms this
 *  gesture wrote on it, with their edges; the document, the resource and the
 *  transforms of StratiField or of the control points stay. */
export function unplaceIds(g: G, rmId: string): { nodes: string[]; edges: string[] } {
  const res = resourceOfRm(g, rmId);
  const mine = res ? registrationsOn(g as never, res).map((id) => g.nodes.find((n) => n.id === id)!).filter((n) => isGestureTransform(g, res, rmId, n)).map((n) => n.id) : [];
  const nodes = [rmId, ...g.nodes.filter((n) => isByHand(rmId, n.id)).map((n) => n.id), ...mine].filter((id, i, a) => a.indexOf(id) === i && g.nodes.some((n) => n.id === id));
  const edges = g.edges.filter((e) => nodes.includes(e.source) || nodes.includes(e.target)).map((e) => e.id ?? `${e.source}__${e.edge_type}__${e.target}`);
  return { nodes, edges };
}

/** «Before it was…»: the components of the placement in force on the model, to SHOW (never taken by themselves) */
export function placementBefore(g: G, resourceId: string): { id: string; origins: Record<Component, Origin | null>; declared: Declaration; words: string; placement: Placement | null; at: string | null } | null {
  const id = registrationInForce(g as never, resourceId);
  if (!id) return null;
  const n = g.nodes.find((x) => x.id === id && alive(x));
  if (!n) return null;
  const origins = placementOriginsOf(g as never, id);
  const d = n.data ?? {};
  const declared = undeclared();
  for (const c of PLACEMENT_COMPONENTS) declared[c] = { origin: origins[c], sensor: d[`${c}_sensor`] ? str(d[`${c}_sensor`]) : null };
  return { id, origins, declared, words: str(n.description), placement: placementOfRegistration(d), at: d.created_at ? str(d.created_at) : null };
}

/** The placement of an RM read back: its drawing (the RM's transform) and the
 *  one in force (the last added) — its scale origin, residual, who and when. */
export function placedOf(g: G, rmId: string, frame?: { crs: string | null; shift: V3 }): { placement: Placement | null; scaleOrigin: string | null; rms: number | null; by: string | null; at: string | null; current: string | null } | null {
  const rm = g.nodes.find((n) => n.id === rmId && alive(n));
  if (!rm) return null;
  const xf = drawnXfOf(g, rmId, frame);
  const cur = inForceOf(g, rmId);
  return { placement: xf ? xfToPlacement(xf) : null, scaleOrigin: cur?.scaleOrigin ?? null,
           rms: cur?.rms ?? null, by: cur?.by ?? null, at: cur?.at ?? null, current: cur?.id ?? null };
}

/** s3Dgraphy `photogrammetry.is_metric`, read in the page: the placement IN
 *  FORCE has a measured scale (MICRO-PT120, s3Dgraphy 1.6.0.dev240 — the older
 *  placements lend nothing). The RM is followed to its resource. One reading:
 *  in-force.ts. */
export const isMetric = (g: G, id: string): boolean => isMetricInForce(g, id);

/** «not to scale» looks only at the placement in force (MICRO-PT120): by hand
 *  and declared arbitrary, or written elsewhere with no measured scale. */
export function notToScale(g: G, rmId: string): boolean {
  // MICRO-PT120 · only the placement in force speaks (in-force.ts)
  const cur = inForceOf(g, rmId);
  if (cur?.byHand) return cur.scaleOrigin === "arbitrary";
  // MICRO-PT109 · a placement written elsewhere (the server's, a D7's): the
  // resource has registrations and none measured its scale — s3Dgraphy reads
  // an undeclared scale as «I don't know», never as metric. A model with no
  // registration at all (placed by hand, data.transform only) says nothing.
  const res = g.edges.find((e) => e.source === rmId && e.edge_type === "has_linked_resource")?.target;
  if (!res) return false;
  return registrationsOn(g, res).length > 0 && !isMetric(g, rmId);
}
