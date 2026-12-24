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
 *    covering the date of the shots; else the newest, «current state», which
 *    the person confirms);
 *  · what is written, in ONE undo step, is s3Dgraphy's own shape
 *    (`hat_as_representation_model` + `registration_transform`, composed — no
 *    promotion function exists there): an RM (`representation_model`, its
 *    `data.transform` the drawing's), `RM -has_linked_resource-> resource` (the
 *    SAME resource: no copy of the file), `RM -has_first_epoch-> epoch`,
 *    `document -has_representation_model-> RM` and `US -has_representation_model->
 *    RM` for the document and the units of the series present in the graph, and
 *    a `registration_transform` (`resource -has_registration_transform->`)
 *    carrying rotation, translation, scale, rms, residuals, `scale_origin` and
 *    who placed it, when (`created_by`, `created_at`, as the photogrammetry's
 *    delta writes them). Its id is derived from the RM's: placing again updates
 *    it, «back to a document» removes RM and transform, never the document nor
 *    the resource;
 *  · `scale_origin` tells the truth: a measured distance or a known factor =
 *    `prior`, pairs with coordinates = `control`, «not known» = `arbitrary`
 *    (the model is then labelled «not to scale»).
 */
import { similarityFit } from "./space-pose";
import { mediaKindOf } from "./media";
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
const NOT_UNIT = new Set(["resource", "resource_file", "document", "extractor", "combiner", "property", "EpochNode", "graph",
  "author", "author_ai", "license", "embargo", "geo_position", "registration_transform", "gcp_set", "dtc_process",
  "representation_model", "representation_model_doc", "representation_model_sf", "annotation_region", "semantic_shape"]);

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
    if (!NOT_UNIT.has(str(s.node_type)) && !units.includes(s.id)) units.push(s.id);
  }
  const existingRm = into.map((e) => byId.get(e.source)).find((x) => x && RM_TYPES.has(str(x.node_type)))?.id ?? null;
  return { ok: true, placeable: { resourceId: rid, name: str(res.name) || rid, documentId, units, absentUnits: [...new Set(absentUnits)], existingRm } };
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
  /** true: the epoch covers that year; false: «current state», the newest, proposed for the person to confirm */
  covers: boolean;
}
/** The epoch of a model: the one covering the date of the shots (the
 *  photographs it was derived from, `dtc_derived_from` / the act's inputs,
 *  their `taken_at`), else of its acquisition (`data.acquired` of the resource or
 *  its document), else of its making (`created_at`); none covering it: the
 *  newest epoch, as «current state» — a proposal, the person confirms. */
export function proposeEpoch(g: G, resourceId: string, documentId: string | null = null): EpochProposal {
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
    if (hit) return { epochId: hit.id, year, from, covers: true };
  }
  const newest = epochs.slice().sort((x, y) => (Number.isFinite(y.b) ? y.b : Number.isFinite(y.a) ? y.a : -Infinity)
    - (Number.isFinite(x.b) ? x.b : Number.isFinite(x.a) ? x.a : -Infinity))[0];
  return { epochId: newest?.id ?? null, year, from, covers: false };
}

// ── the shape written ───────────────────────────────────────────────────────

/** the id of the transform an RM's placement writes: placing again updates it */
export const registrationIdOf = (rmId: string): string => `${rmId}-registration`;

export interface PlacementInput {
  placeable: Placeable;
  rmId: string;
  placement: Placement;
  scaleOrigin: "control" | "prior" | "arbitrary" | null;
  epochId: string | null;
  rms?: number | null;
  residuals?: Record<string, number> | null;
  author?: string | null;
  at: string;
}
export interface PlacementDelta { nodes: N[]; edges: Array<E & { id: string }> }

const r10 = (x: number): number => { const r = Math.round(x * 1e10) / 1e10; return Math.abs(r) < 1e-15 ? 0 : r; };

/** The RM and its transform as s3Dgraphy writes them
 *  (`hat_as_representation_model` + `registration_transform`), nothing else. */
export function placementDelta(i: PlacementInput): PlacementDelta {
  const p = i.placeable;
  const rgt = registrationIdOf(i.rmId);
  const edge = (source: string, target: string, edge_type: string) => ({ id: `${source}__${edge_type}__${target}`, source, target, edge_type });
  const rm: N = { id: i.rmId, node_type: "representation_model", name: p.name, description: "",
    data: { transform: transformData(placementToXf(i.placement)) } };
  const data: Record<string, unknown> = {
    rotation: i.placement.R.map((row) => row.map(r10)), translation: i.placement.t.map(r10), scale: r10(i.placement.s),
    crs: null, rms: i.rms ?? null, residuals: i.residuals ?? {},
    created_by: i.author || null, created_at: i.at,
  };
  if (i.scaleOrigin) data.scale_origin = i.scaleOrigin;
  const t: N = { id: rgt, node_type: "registration_transform", name: "Registration (placed by hand)",
    description: "scaled and placed in the Space by hand", data };
  const edges = [edge(i.rmId, p.resourceId, "has_linked_resource"), edge(p.resourceId, rgt, "has_registration_transform")];
  if (i.epochId) edges.push(edge(i.rmId, i.epochId, "has_first_epoch"));
  if (p.documentId) edges.push(edge(p.documentId, i.rmId, "has_representation_model"));
  for (const u of p.units) edges.push(edge(u, i.rmId, "has_representation_model"));
  return { nodes: [rm, t], edges };
}

/** «Back to a document»: what goes (the RM, its transform, their edges); the document and the resource stay. */
export function unplaceIds(g: G, rmId: string): { nodes: string[]; edges: string[] } {
  const rgt = registrationIdOf(rmId);
  const nodes = [rmId, rgt].filter((id) => g.nodes.some((n) => n.id === id));
  const edges = g.edges.filter((e) => nodes.includes(e.source) || nodes.includes(e.target)).map((e) => e.id ?? `${e.source}__${e.edge_type}__${e.target}`);
  return { nodes, edges };
}

/** The transform an RM placed by hand carries, read back: its placement, scale origin, residual. */
export function placedOf(g: G, rmId: string): { placement: Placement | null; scaleOrigin: string | null; rms: number | null; by: string | null; at: string | null } | null {
  const rm = g.nodes.find((n) => n.id === rmId && alive(n));
  if (!rm) return null;
  const xf = readTransform(rm.data ?? null);
  const t = g.nodes.find((n) => n.id === registrationIdOf(rmId) && alive(n));
  const d = t?.data ?? {};
  return { placement: xf ? xfToPlacement(xf) : null, scaleOrigin: d.scale_origin ? str(d.scale_origin) : null,
           rms: typeof d.rms === "number" ? d.rms : null, by: d.created_by ? str(d.created_by) : null, at: d.created_at ? str(d.created_at) : null };
}

/** s3Dgraphy `photogrammetry.is_metric`, read in the page: one of the
 *  resource's placements has a measured scale (control or prior, declared or
 *  deduced from a control set). The RM is followed to its resource. */
export function isMetric(g: G, id: string): boolean {
  const res = g.nodes.find((n) => n.id === id)?.node_type === "representation_model"
    ? g.edges.find((e) => e.source === id && e.edge_type === "has_linked_resource")?.target ?? id : id;
  for (const e of g.edges) {
    if (e.edge_type !== "has_registration_transform" || e.source !== res) continue;
    const t = g.nodes.find((n) => n.id === e.target);
    const so = str(t?.data?.scale_origin);
    const origin = so === "control" || so === "prior" || so === "arbitrary" ? so
      : g.edges.some((x) => x.edge_type === "has_gcp_set" && x.source === e.target) ? "control" : null;
    if (origin === "control" || origin === "prior") return true;
  }
  return false;
}

/** «not to scale»: an RM whose resource has a placement by hand declared arbitrary,
 *  or no measured one at all while one of its placements is declared. */
export function notToScale(g: G, rmId: string): boolean {
  const t = g.nodes.find((n) => n.id === registrationIdOf(rmId) && alive(n));
  if (t) return str(t.data?.scale_origin) === "arbitrary" && !isMetric(g, rmId);
  // MICRO-PT109 · a placement written elsewhere (the server's, a D7's): the
  // resource has registrations and none measured its scale — s3Dgraphy reads
  // an undeclared scale as «I don't know», never as metric. A model with no
  // registration at all (placed by hand, data.transform only) says nothing.
  const res = g.edges.find((e) => e.source === rmId && e.edge_type === "has_linked_resource")?.target;
  if (!res) return false;
  const regs = g.edges.filter((e) => e.source === res && e.edge_type === "has_registration_transform"
    && alive(g.nodes.find((n) => n.id === e.target)));
  return regs.length > 0 && !isMetric(g, rmId);
}
