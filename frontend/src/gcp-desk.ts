/**
 * MICRO-PT114 (E.D., 23–24 Dec 2026) · THE GROUND CONTROL POINTS AT THE DESK,
 * AND THE STATE OF THE PLACEMENT OF EVERY MODEL. Pure: `check-gcp-desk.mjs`.
 *
 * What this module keeps, said once:
 *  · a control set is BORN FROM A SURVEY (s3Dgraphy 1.6.86 «gli stati della
 *    collocazione»): the points of a total station's file or a CSV read as
 *    s3Dgraphy reads them (`parsePoints` = `geometry.registration.parse_points`,
 *    the same header rules, the decimal comma with `;`, the names twice said in
 *    `skipped`), each point its name and world coordinates and no observation
 *    (`gcpSetFromSurvey` = `api.gcp_set_from_survey`); the set
 *    `-has_linked_resource->` the ResourceNode of the survey's file;
 *  · where a point was SEEN on a photograph of the series is added after
 *    (`addObservation` = `GCPSetNode.add_observation`: validated, the same one
 *    twice is one; the image is the photograph's NAME, as the node finds it);
 *    where it is ON THE MODEL (clicked in the Space) is its `local`;
 *  · the registration by points is s3Dgraphy's (`fitPoints` = `fit_points`:
 *    Horn's quaternion, Umeyama's scale only when asked, the residual of every
 *    point — an excluded one too, against the fitted transform — mean, RMS,
 *    max; fewer than three used points or points on one line are REFUSED with
 *    the sentence, never computed); the nodes written are
 *    `registration_nodes`' (`registrationNodes`): levelling, orientation and
 *    position `control`, the scale `control` only when it was fitted;
 *  · the four components of a placement are read as s3Dgraphy reads them
 *    (`placementOriginsOf` = `photogrammetry.placement_origins_of`, `isPlaced`
 *    = `is_placed`, `isMetric4` = `is_metric`): the declaration wins, a
 *    transform with a control set is `control` (the scale not when
 *    `scaled: false`), the rest «I don't know»;
 *  · when the calculation is the ENGINE's (points seen on the photographs, no
 *    model coordinate), the page prepares the request the node's
 *    `POST /v1/photogrammetry` takes (`photogrammetryRequest`: mode absolute,
 *    the set with its CRS, three points seen at least) and says what is missing;
 *  · the precision of the click: the view of a photograph (`fitView`,
 *    `zoomAt`, `toImage`, `toScreen`), a pixel at a time with the arrows
 *    (`nudge`), the point taken ABOVE the fingertip (`fingerTarget`), the lens
 *    around it (`lensRect`); the desk's own history, ONE undo per gesture
 *    (`DeskHistory`: a run of arrow presses on one point is one gesture).
 */

export type V3 = [number, number, number];
export type V2 = [number, number];
interface N { id: string; node_type?: string; name?: unknown; description?: unknown; data?: Record<string, unknown> | null; removed?: unknown }
interface E { id?: string; source: string; target: string; edge_type: string }
export interface G { nodes: N[]; edges: E[] }

const str = (v: unknown): string => (v == null ? "" : String(v));
const alive = (n: N | undefined): n is N => !!n && !n.removed;

export class GcpError extends Error {}

// ── the points of a survey's file (s3Dgraphy parse_points) ──────────────────

const HEADER_X = /^(x|e|east|easting|est)$/i;
const HEADER_Y = /^(y|n|north|northing|nord)$/i;
const HEADER_Z = /^(z|h|q|height|elev|elevation|quota|alt|altitude)$/i;
const HEADER_ID = /^(id|name|nome|label|point|punto|pt|marker|code|codice|#)$/i;   // ALLOW-IT: the Italian headers of a survey file, as s3Dgraphy reads them

/** Python's float(): a number written as Python reads it, else null. */
function pyFloat(s: string): number | null {
  const t = s.trim().replace(/_/g, "");
  if (!t) return null;
  if (!/^[+-]?((\d+\.?\d*|\.\d+)([eE][+-]?\d+)?|inf(inity)?|nan)$/i.test(t)) return null;
  const f = Number(t.replace(/^([+-]?)inf(inity)?$/i, "$1Infinity"));
  return Number.isFinite(f) ? f : null;
}
const num = (s: string, decimalComma: boolean): number | null => pyFloat(decimalComma ? s.trim().replace(/,/g, ".") : s);

export interface ParsedPoint { id: string; xyz: V3; line: number }
export interface Parsed { points: ParsedPoint[]; skipped: Array<{ line: number; why: string }>; delimiter: string; columns: Record<string, number> | null }

export function parsePoints(text: string): Parsed {
  const lines = (text || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const body: Array<[number, string]> = [];
  lines.forEach((ln, i) => { const s = ln.trim(); if (s && !s.startsWith("#") && !s.startsWith("//")) body.push([i + 1, s]); });
  const sample = body.slice(0, 20).map(([, l]) => l).join(" ");
  const delim = sample.includes("\t") ? "\t" : sample.includes(";") ? ";" : sample.includes(",") ? "," : " ";
  const decimalComma = delim === ";" || delim === "\t" || delim === " ";
  const strip = (p: string): string => p.trim().replace(/^"+|"+$/g, "").replace(/^'+|'+$/g, "");
  const split = (ln: string): string[] => (delim === " " ? ln.split(/\s+/).filter(Boolean) : ln.split(delim)).map(strip);
  let cols: Record<string, number> | null = null;
  const points: ParsedPoint[] = [];
  const skipped: Parsed["skipped"] = [];
  const seen = new Map<string, number>();
  for (const [n, ln] of body) {
    const f = split(ln);
    const nums = f.map((x) => num(x, decimalComma));
    if (cols == null && !points.length && nums.filter((x) => x != null).length < 3) {
      const named: Record<string, number> = {};
      f.forEach((name, i) => {
        const key = name.trim().toLowerCase();
        for (const [role, rx] of [["id", HEADER_ID], ["x", HEADER_X], ["y", HEADER_Y], ["z", HEADER_Z]] as const)
          if (!(role in named) && rx.test(key)) named[role] = i;
      });
      if ("x" in named && "y" in named && "z" in named) { cols = named; continue; }
      skipped.push({ line: n, why: "not a point (no three numbers)" });
      continue;
    }
    let xyz: Array<number | null>, pid: string;
    if (cols != null) {
      if (cols.x >= f.length || cols.y >= f.length || cols.z >= f.length) { skipped.push({ line: n, why: "fewer columns than the header" }); continue; }
      xyz = [nums[cols.x], nums[cols.y], nums[cols.z]];
      pid = "id" in cols && cols.id < f.length ? f[cols.id] : "";
    } else if (f.length >= 4 && nums.slice(1, 4).every((x) => x != null)) { xyz = nums.slice(1, 4); pid = f[0]; }
    else if (f.length >= 3 && nums.slice(0, 3).every((x) => x != null)) { xyz = nums.slice(0, 3); pid = ""; }
    else { skipped.push({ line: n, why: "not a point (no three numbers)" }); continue; }
    if (xyz.some((x) => x == null)) { skipped.push({ line: n, why: "a coordinate is not a number" }); continue; }   // ALLOW-IT: s3Dgraphy's English sentence
    pid = (pid || `P${n}`).trim();
    if (seen.has(pid)) { skipped.push({ line: n, why: `the name ${pid} again (line ${seen.get(pid)} kept)` }); continue; }
    seen.set(pid, n);
    points.push({ id: pid, xyz: xyz as V3, line: n });
  }
  return { points, skipped, delimiter: delim === "\t" ? "tab" : delim === " " ? "space" : delim, columns: cols };
}

/** s3Dgraphy `geometry.frame.normalise_crs` */
export function normaliseCrs(crs: unknown): string | null {
  if (crs == null || crs === "") return null;
  if (typeof crs === "number" && Number.isFinite(crs)) return `EPSG:${Math.trunc(crs)}`;
  const s = String(crs).trim();
  if (!s) return null;
  if (/^\d+$/.test(s)) return `EPSG:${Number(s)}`;
  const i = s.indexOf(":");
  if (i >= 0) return `${s.slice(0, i).trim().toUpperCase()}:${s.slice(i + 1).trim()}`;
  return s;
}

// ── the control set ─────────────────────────────────────────────────────────

export interface Observation { image: string; pixel: V2 }
export interface GcpPoint { id: string; world: V3; observations: Observation[]; local?: V3; excluded?: boolean; uncertainty?: number }

export interface SurveyRead {
  gcp_set: { id: string; node_type: "gcp_set"; name: string; description: string; data: { points: GcpPoint[]; crs: string | null } };
  edges: Array<{ source: string; target: string; edge_type: string }>;
  skipped: Parsed["skipped"]; delimiter: string; columns: Parsed["columns"];
}

/** s3Dgraphy `api.gcp_set_from_survey` */
export function gcpSetFromSurvey(text: string, nodeId: string, o: { crs?: string | null; survey?: string | null; name?: string } = {}): SurveyRead {
  const read = parsePoints(text);
  if (!read.points.length)
    throw new GcpError("no point in this survey: a control set is born from measured points, a name and three coordinates each");
  const points: GcpPoint[] = read.points.map((p) => ({ id: p.id, world: [...p.xyz] as V3, observations: [] }));
  const edges = o.survey ? [{ source: nodeId, target: String(o.survey), edge_type: "has_linked_resource" }] : [];
  return {
    gcp_set: { id: nodeId, node_type: "gcp_set", name: o.name ?? "Ground control points", description: "",
      data: { points, crs: o.crs ? normaliseCrs(o.crs) : null } },
    edges, skipped: read.skipped, delimiter: read.delimiter, columns: read.columns,
  };
}

const isNum = (c: unknown): c is number => typeof c === "number" && Number.isFinite(c);

/** s3Dgraphy `GCPSetNode.add_observation`, without changing the points given:
 *  the new list. The same observation twice is one. */
export function addObservation(points: readonly GcpPoint[], pointId: string, image: string, pixel: unknown): GcpPoint[] {
  const pid = str(pointId).trim();
  const i = points.findIndex((p) => p.id === pid);
  if (i < 0) throw new GcpError(`no control point '${pid}' in this set: an observation of a point the survey did not measure controls nothing`);
  const img = str(image).trim();
  if (!img) throw new GcpError(`an observation of '${pid}' names no image: a pixel without a photograph cannot be re-measured`);
  if (!Array.isArray(pixel) || pixel.length !== 2 || !pixel.every(isNum))
    throw new GcpError(`an observation of '${pid}' on '${img}' has no [x, y] pixel`);
  const obs: Observation = { image: img, pixel: [Number(pixel[0]), Number(pixel[1])] };
  const p = points[i];
  if (p.observations.some((o) => o.image === obs.image && o.pixel[0] === obs.pixel[0] && o.pixel[1] === obs.pixel[1])) return points.slice();
  const out = points.slice();
  out[i] = { ...p, observations: [...p.observations, obs] };
  return out;
}

/** the observation of a point on a photograph moved (or set): one per photograph at the desk */
export function setObservation(points: readonly GcpPoint[], pointId: string, image: string, pixel: V2 | null): GcpPoint[] {
  const i = points.findIndex((p) => p.id === pointId);
  if (i < 0) return points.slice();
  const out = points.slice();
  out[i] = { ...points[i], observations: points[i].observations.filter((o) => o.image !== image) };
  return pixel ? addObservation(out, pointId, image, [pixel[0], pixel[1]]) : out;
}

export function setLocal(points: readonly GcpPoint[], pointId: string, local: V3 | null): GcpPoint[] {
  return points.map((p) => {
    if (p.id !== pointId) return p;
    const q: GcpPoint = { ...p };
    if (local) q.local = [local[0], local[1], local[2]]; else delete q.local;
    return q;
  });
}
export function setExcluded(points: readonly GcpPoint[], pointId: string, excluded: boolean): GcpPoint[] {
  return points.map((p) => {
    if (p.id !== pointId) return p;
    const q: GcpPoint = { ...p };
    if (excluded) q.excluded = true; else delete q.excluded;
    return q;
  });
}

/** s3Dgraphy `GCPSetNode.solvable` (ground control) */
export function solvable(points: readonly GcpPoint[]): boolean {
  return points.filter((p) => p.observations.length || (p.local && !p.excluded)).length >= 3;
}
/** points seen on the photographs at least once, the engine's road */
export const seenOnPhotos = (points: readonly GcpPoint[]): GcpPoint[] => points.filter((p) => p.observations.length > 0 && !p.excluded);

// ── the registration by points (s3Dgraphy fit_points) ───────────────────────

export const MINIMUM_POINTS = 3;
export class RegistrationError extends Error {}

type M = number[][];
const centroid = (ps: readonly V3[]): V3 => {
  const n = ps.length;
  return [ps.reduce((a, p) => a + p[0], 0) / n, ps.reduce((a, p) => a + p[1], 0) / n, ps.reduce((a, p) => a + p[2], 0) / n];
};
const vsub = (a: readonly number[], b: readonly number[]): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const matvec = (m: M, p: readonly number[]): V3 => [
  m[0][0] * p[0] + m[0][1] * p[1] + m[0][2] * p[2],
  m[1][0] * p[0] + m[1][1] * p[1] + m[1][2] * p[2],
  m[2][0] * p[0] + m[2][1] * p[1] + m[2][2] * p[2]];

/** eigenvalues and eigenvectors (as COLUMNS) of a small symmetric matrix — s3Dgraphy's `_jacobi` */
function jacobi(a0: M, sweeps = 60): [number[], M] {
  const n = a0.length;
  const a = a0.map((r) => r.slice());
  const v: M = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  for (let s = 0; s < sweeps; s++) {
    let off = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j) off += a[i][j] ** 2;
    if (off < 1e-30) break;
    for (let p = 0; p < n - 1; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(a[p][q]) < 1e-300) continue;
      const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1), sn = t * c;
      for (let k = 0; k < n; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = c * akp - sn * akq; a[k][q] = sn * akp + c * akq; }
      for (let k = 0; k < n; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = c * apk - sn * aqk; a[q][k] = sn * apk + c * aqk; }
      for (let k = 0; k < n; k++) { const vkp = v[k][p], vkq = v[k][q]; v[k][p] = c * vkp - sn * vkq; v[k][q] = sn * vkp + c * vkq; }
    }
  }
  return [a.map((_, i) => a[i][i]), v];
}
function spread(ps: readonly V3[]): number[] {
  const c = centroid(ps);
  const d = ps.map((p) => vsub(p, c));
  const cov: M = [0, 1, 2].map((i) => [0, 1, 2].map((j) => d.reduce((acc, x) => acc + x[i] * x[j], 0) / d.length));
  return jacobi(cov)[0].map((x) => Math.max(0, x)).sort((x, y) => y - x);
}
export function rotationFromQuaternion(q: readonly number[]): M {
  let [w, x, y, z] = q.map(Number);
  const n = Math.sqrt(w * w + x * x + y * y + z * z) || 1;
  w /= n; x /= n; y /= n; z /= n;
  return [[1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
          [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
          [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)]];
}
export function applyParts(R: M, t: readonly number[], s: number, p: readonly number[]): V3 {
  const r = matvec(R, p);
  return [s * r[0] + t[0], s * r[1] + t[1], s * r[2] + t[2]];
}
export const applyFit = (f: { rotation: M; translation: readonly number[]; scale?: number }, p: readonly number[]): V3 =>
  applyParts(f.rotation, f.translation, Number(f.scale || 1), p);

export interface Fit {
  ok: true; rotation: M; translation: V3; scale: number; scaled: boolean; quaternion: number[];
  residuals: Record<string, number>; vectors: Record<string, V3>; used: string[]; excluded: string[];
  mean: number; rms: number; max: number; n: number; warnings: string[];
}

const pointOf = (p: unknown): V3 => {
  if (!Array.isArray(p) || p.length !== 3) throw new RegistrationError(`a point is [x, y, z], not ${JSON.stringify(p)}`);
  const out = p.map(Number) as V3;
  if (!out.every(Number.isFinite)) throw new RegistrationError(`a point has a coordinate that is not a number: ${JSON.stringify(p)}`);   // ALLOW-IT: s3Dgraphy's English sentence
  return out;
};

/** s3Dgraphy `geometry.registration.fit_points`: world ≈ s · R · local + t */
export function fitPoints(local: readonly unknown[], world: readonly unknown[], o: { scale?: boolean; ids?: readonly string[]; use?: readonly boolean[] } = {}): Fit {
  const L = local.map(pointOf), W = world.map(pointOf);
  if (L.length !== W.length) throw new RegistrationError(`${L.length} points on the model and ${W.length} in the world: they go in pairs`);
  const names = o.ids ? o.ids.map(String) : L.map((_, i) => `P${i + 1}`);
  if (names.length !== L.length) throw new RegistrationError("one name per pair");
  const on = o.use ? o.use.map(Boolean) : L.map(() => true);
  if (on.length !== L.length) throw new RegistrationError("one switch per pair");
  const idx = L.map((_, i) => i).filter((i) => on[i]);
  if (idx.length < MINIMUM_POINTS)
    throw new RegistrationError(`${idx.length} pairs: a rototranslation needs at least ${MINIMUM_POINTS} points that are not on one line`);
  const Lu = idx.map((i) => L[i]), Wu = idx.map((i) => W[i]);
  for (const [name, pts] of [["on the model", Lu], ["in the world", Wu]] as const) {
    const sp = spread(pts);
    if (sp[0] <= 0 || sp[1] <= 1e-12 * sp[0])
      throw new RegistrationError(`the points ${name} lie on one line: the turn about that line is not determined`);
  }
  const cl = centroid(Lu), cw = centroid(Wu);
  const a = Lu.map((p) => vsub(p, cl)), b = Wu.map((p) => vsub(p, cw));
  const S: M = [0, 1, 2].map((i) => [0, 1, 2].map((j) => a.reduce((acc, x, k) => acc + x[i] * b[k][j], 0)));
  const [[Sxx, Sxy, Sxz], [Syx, Syy, Syz], [Szx, Szy, Szz]] = S;
  const Nm: M = [[Sxx + Syy + Szz, Syz - Szy, Szx - Sxz, Sxy - Syx],
                 [Syz - Szy, Sxx - Syy - Szz, Sxy + Syx, Szx + Sxz],
                 [Szx - Sxz, Sxy + Syx, -Sxx + Syy - Szz, Syz + Szy],
                 [Sxy - Syx, Szx + Sxz, Syz + Szy, -Sxx - Syy + Szz]];
  const [vals, vecs] = jacobi(Nm);
  let k = 0;
  for (let i = 1; i < 4; i++) if (vals[i] > vals[k]) k = i;
  let q = [0, 1, 2, 3].map((r) => vecs[r][k]);
  if (q[0] < 0) q = q.map((c) => -c);
  const R = rotationFromQuaternion(q);
  let s = 1;
  if (o.scale) {
    let numr = 0, den = 0;
    a.forEach((x, i) => { const ra = matvec(R, x); numr += b[i][0] * ra[0] + b[i][1] * ra[1] + b[i][2] * ra[2]; den += x[0] ** 2 + x[1] ** 2 + x[2] ** 2; });
    if (den <= 0 || numr <= 0) throw new RegistrationError("the scale is not determined by these points");
    s = numr / den;
  }
  const rc = matvec(R, cl);
  const t: V3 = [cw[0] - s * rc[0], cw[1] - s * rc[1], cw[2] - s * rc[2]];
  const residuals: Record<string, number> = {}, vectors: Record<string, V3> = {};
  L.forEach((p, i) => {
    const d = vsub(applyParts(R, t, s, p), W[i]);
    vectors[names[i]] = d;
    residuals[names[i]] = Math.sqrt(d[0] ** 2 + d[1] ** 2 + d[2] ** 2);
  });
  const used = idx.map((i) => names[i]);
  const errs = used.map((nm) => residuals[nm]);
  const warnings: string[] = [];
  if (idx.length === MINIMUM_POINTS) warnings.push("three points: the fit has no redundancy, the residuals say little about its error");
  if (o.scale && Math.abs(s - 1) > 0.05)
    warnings.push(`the scale is ${s.toFixed(4)}: the model is ${(Math.abs(s - 1) * 100).toFixed(1)}% ${s > 1 ? "smaller" : "larger"} than the world`);
  return {
    ok: true, rotation: R, translation: t, scale: s, scaled: !!o.scale, quaternion: q, residuals, vectors, used,
    excluded: names.filter((_, i) => !on[i]),
    mean: errs.reduce((x, y) => x + y, 0) / errs.length,
    rms: Math.sqrt(errs.reduce((x, y) => x + y * y, 0) / errs.length),
    max: Math.max(...errs), n: idx.length, warnings,
  };
}

export type DeskFit = { ok: true; fit: Fit } | { ok: false; why: "few" | "line" | "scale" | "other"; n: number; message: string };
/** The fit of the desk's points: those with a place on the model; an excluded
 *  one stays in the table, out of the fit, its residual still said. Fewer than
 *  three used, or on one line: SAID, not computed. */
export function fitDesk(points: readonly GcpPoint[], o: { scale?: boolean } = {}): DeskFit {
  const paired = points.filter((p) => p.local);
  const n = paired.filter((p) => !p.excluded).length;
  if (n < MINIMUM_POINTS) return { ok: false, why: "few", n, message: `${n} pairs: a rototranslation needs at least ${MINIMUM_POINTS} points that are not on one line` };
  try {
    return { ok: true, fit: fitPoints(paired.map((p) => p.local!), paired.map((p) => p.world), { scale: !!o.scale, ids: paired.map((p) => p.id), use: paired.map((p) => !p.excluded) }) };
  } catch (e) {
    const m = (e as Error).message;
    return { ok: false, why: /one line/.test(m) ? "line" : /scale/.test(m) ? "scale" : "other", n, message: m };
  }
}

/** The points to doubt: each used point left out in turn, the fit of the
 *  others, and its distance from where that fit puts it — a point is doubted
 *  when it lands more than `k` times the others' RMS away (and more than `floor`
 *  metres). Needs four used points (three remain). A wrong point pulls the
 *  common fit towards itself, so its residual there is not the test. */
export function suspects(points: readonly GcpPoint[], o: { scale?: boolean; k?: number; floor?: number } = {}): Record<string, number> {
  const k = o.k ?? 3, floor = o.floor ?? 0.01;
  const used = points.filter((p) => p.local && !p.excluded);
  const out: Record<string, number> = {};
  if (used.length < MINIMUM_POINTS + 1) return out;
  for (const p of used) {
    const rest = used.filter((q) => q !== p);
    let f: Fit;
    try { f = fitPoints(rest.map((q) => q.local!), rest.map((q) => q.world), { scale: !!o.scale, ids: rest.map((q) => q.id) }); } catch { continue; }
    const d = applyFit(f, p.local!);
    const off = Math.hypot(d[0] - p.world[0], d[1] - p.world[1], d[2] - p.world[2]);
    if (off > floor && off > k * Math.max(f.rms, 1e-9)) out[p.id] = off;
  }
  return out;
}

// ── the nodes (s3Dgraphy registration_nodes) ────────────────────────────────

export interface EmNodeShape { id: string; node_type: string; name: string; description: string; data: Record<string, unknown> }
/** The two nodes of a registration by points and the edge between them, as
 *  `registration_nodes` writes them. The points keep their observations on
 *  the photographs too (a GCPSetNode carries both). The edge from the
 *  resource (`has_registration_transform`) is the caller's. */
export function registrationNodes(fit: Fit, points: readonly GcpPoint[], o: { crs: string | null; transformId: string; gcpId: string; name?: string; gcpName?: string; description?: string }): { nodes: EmNodeShape[]; edges: Array<{ source: string; target: string; edge_type: string }> } {
  const crs = normaliseCrs(o.crs);
  const used = new Set(fit.used);
  const gcpPoints = points.map((p) => {
    const e: GcpPoint = { id: p.id, world: p.world.map(Number) as V3, observations: p.observations.map((x) => ({ image: x.image, pixel: [x.pixel[0], x.pixel[1]] as V2 })) };
    if (p.uncertainty != null) e.uncertainty = Number(p.uncertainty);
    if (p.local) e.local = p.local.map(Number) as V3;
    if (p.local && used.size && !used.has(p.id)) e.excluded = true;
    return e;
  });
  const data: Record<string, unknown> = {};
  if (fit.scaled) data.scale_origin = "control";
  data.levelling_origin = "control"; data.orientation_origin = "control"; data.position_origin = "control";
  Object.assign(data, { rotation: fit.rotation.map((r) => r.slice()), translation: fit.translation.slice(), scale: Number(fit.scale || 1),
    crs, rms: fit.rms, residuals: { ...fit.residuals }, mean: fit.mean, scaled: !!fit.scaled, method: "points" });
  return {
    nodes: [
      { id: o.transformId, node_type: "registration_transform", name: o.name ?? "Registration", description: o.description ?? "", data },
      { id: o.gcpId, node_type: "gcp_set", name: o.gcpName ?? "Control points", description: "", data: { points: gcpPoints, crs } },
    ],
    edges: [{ source: o.transformId, target: o.gcpId, edge_type: "has_gcp_set" }],
  };
}

// ── the four components (s3Dgraphy photogrammetry.placement_origins_of …) ───

export const PLACEMENT_COMPONENTS = ["scale", "levelling", "orientation", "position"] as const;
export type Component = typeof PLACEMENT_COMPONENTS[number];
export type Origin = "control" | "prior" | "arbitrary";
const ORIGINS = new Set(["control", "prior", "arbitrary"]);
const MEASURED = new Set(["control", "prior"]);

export function placementOriginsOf(g: G, transformId: string): Record<Component, Origin | null> {
  const out = { scale: null, levelling: null, orientation: null, position: null } as Record<Component, Origin | null>;
  const node = g.nodes.find((n) => n.id === transformId);
  if (!node) return out;
  const d = node.data ?? {};
  let controlled: boolean | null = null;
  for (const c of PLACEMENT_COMPONENTS) {
    const declared = str(d[`${c}_origin`]).trim();
    if (ORIGINS.has(declared)) { out[c] = declared as Origin; continue; }
    if (controlled == null) controlled = g.edges.some((e) => e.edge_type === "has_gcp_set" && e.source === transformId);
    if (!controlled) continue;
    if (c === "scale" && d.scaled === false) continue;
    out[c] = "control";
  }
  return out;
}
const transformsOf = (g: G, modelId: string): string[] =>
  g.edges.filter((e) => e.edge_type === "has_registration_transform" && e.source === modelId).map((e) => e.target);

/** s3Dgraphy `is_placed`: ONE placement with its four components measured */
export function isPlaced(g: G, modelId: string): boolean {
  return transformsOf(g, modelId).some((t) => Object.values(placementOriginsOf(g, t)).every((o) => o != null && MEASURED.has(o)));
}
/** s3Dgraphy `is_metric`, with the four-component reading of the scale */
export function isMetric4(g: G, modelId: string): boolean {
  return transformsOf(g, modelId).some((t) => { const o = placementOriginsOf(g, t).scale; return o != null && MEASURED.has(o); });
}

export interface PlacementState {
  /** the resource whose placements are read (an RM is followed to its file) */
  resourceId: string;
  /** the placement in force (the last added, s3Dgraphy `registration_of`) */
  transformId: string | null;
  transforms: number;
  origins: Record<Component, Origin | null>;
  sensors: Partial<Record<Component, string>>;
  placed: boolean;
  metric: boolean;
  crs: string | null;
  rms: number | null;
}
/** What a model says of its placement: the four components of the placement
 *  in force, and whether one of its placements places it. */
export function placementStateOf(g: G, id: string): PlacementState {
  const n = g.nodes.find((x) => x.id === id);
  const nt = str(n?.node_type);
  let res = id;
  if (nt.startsWith("representation_model")) res = g.edges.find((e) => e.source === id && e.edge_type === "has_linked_resource")?.target ?? id;
  else if (nt === "document") res = g.edges.filter((e) => e.source === id && e.edge_type === "has_linked_resource").map((e) => e.target)
    .find((r) => transformsOf(g, r).length) ?? id;
  const ts = transformsOf(g, res).filter((t) => alive(g.nodes.find((x) => x.id === t)));
  const tid = ts.length ? ts[ts.length - 1] : null;
  const td = tid ? g.nodes.find((x) => x.id === tid)?.data ?? {} : {};
  const sensors: Partial<Record<Component, string>> = {};
  for (const c of PLACEMENT_COMPONENTS) if (td[`${c}_sensor`]) sensors[c] = str(td[`${c}_sensor`]);
  return {
    resourceId: res, transformId: tid, transforms: ts.length,
    origins: tid ? placementOriginsOf(g, tid) : { scale: null, levelling: null, orientation: null, position: null },
    sensors, placed: isPlaced(g, res), metric: isMetric4(g, res),
    crs: td.crs ? str(td.crs) : null, rms: typeof td.rms === "number" ? td.rms : null,
  };
}

// ── the photographs of the series ───────────────────────────────────────────

const IMAGE_RX = /\.(jpe?g|png|tiff?|webp|heic|bmp|gif)$/i;
export const isImageResource = (n: N | undefined): boolean => {
  if (!n || n.node_type !== "resource") return false;
  const d = n.data ?? {};
  const mt = str(d.media_type);
  if (/^image\//i.test(mt)) return true;
  if (mt) return false;
  return IMAGE_RX.test(str(d.url ?? d.filename ?? d.path)) || IMAGE_RX.test(str(n.name)) || /^data:image\//i.test(str(d.url));
};

/** The photographs a model was made from: the inputs of the act that produced
 *  it (`dtc_had_input` of its `dtc_had_output`, `dtc_derived_from`), else the
 *  photographs linked to the same units or document (`has_linked_resource`),
 *  in the graph's order. */
export function photosOfSeries(g: G, resourceId: string): Array<{ id: string; name: string }> {
  const byId = new Map(g.nodes.filter(alive).map((n) => [n.id, n]));
  const out: string[] = [];
  const take = (id: string) => { if (!out.includes(id) && isImageResource(byId.get(id))) out.push(id); };
  for (const e of g.edges) {
    if (e.edge_type === "dtc_derived_from" && e.source === resourceId) take(e.target);
    if (e.edge_type === "dtc_had_output" && e.target === resourceId)
      for (const x of g.edges) if (x.edge_type === "dtc_had_input" && x.source === e.source) take(x.target);
  }
  if (!out.length) {
    const holders = g.edges.filter((e) => e.edge_type === "has_linked_resource" && e.target === resourceId).map((e) => e.source);
    for (const h of holders) for (const e of g.edges) if (e.edge_type === "has_linked_resource" && e.source === h) take(e.target);
  }
  return out.map((id) => ({ id, name: str(byId.get(id)?.name) || id }));
}

// ── the request to the engine (stratigraph-server POST /v1/photogrammetry) ──

export interface EngineAsk { room_id: string; cluster: string; subject: string | string[] | null; mode: "absolute"; gcps: { points: Array<{ id: string; world: V3; observations: Observation[] }>; crs: string; id?: string; name: string } }
export type EngineVerdict = { ok: true; body: EngineAsk } | { ok: false; why: "room" | "cluster" | "crs" | "seen"; seen: number };
/** The body the node's photogrammetry takes to solve the model again against
 *  the points seen on the photographs (mode absolute). Refused here as the node
 *  refuses it: no room, nothing to reconstruct, no CRS (absolute into an
 *  unnamed frame is not absolute), fewer than three points seen. */
export function photogrammetryRequest(o: { room: string | null; cluster: string | null; subject?: string[]; crs: string | null; points: readonly GcpPoint[]; setId?: string; name?: string }): EngineVerdict {
  const seen = seenOnPhotos(o.points);
  if (!o.room) return { ok: false, why: "room", seen: seen.length };
  if (!o.cluster) return { ok: false, why: "cluster", seen: seen.length };
  const crs = normaliseCrs(o.crs);
  if (!crs) return { ok: false, why: "crs", seen: seen.length };
  if (seen.length < MINIMUM_POINTS) return { ok: false, why: "seen", seen: seen.length };
  const subject = o.subject && o.subject.length ? (o.subject.length === 1 ? o.subject[0] : o.subject.slice()) : null;
  return { ok: true, body: { room_id: o.room, cluster: o.cluster, subject, mode: "absolute",
    gcps: { points: seen.map((p) => ({ id: p.id, world: p.world.slice() as V3, observations: p.observations.map((x) => ({ image: x.image, pixel: [x.pixel[0], x.pixel[1]] as V2 })) })),
      crs, ...(o.setId ? { id: o.setId } : {}), name: o.name ?? "Ground control points" } } };
}
/** what the engine is asked to reconstruct: the act's acquisition, else the
 *  first unit of the series (present or named), else the model's resource */
export function clusterOf(g: G, resourceId: string, units: readonly string[]): string | null {
  for (const e of g.edges) {
    if (e.edge_type !== "dtc_had_output" || e.target !== resourceId) continue;
    const acq = g.edges.find((x) => x.edge_type === "dtc_had_input" && x.source === e.source
      && /acquisition|dtc_acquisition/i.test(str(g.nodes.find((n) => n.id === x.target)?.node_type)));
    if (acq) return acq.target;
  }
  return units[0] ?? null;
}

/** s3Dgraphy `GCPSetNode.gcp_list` — the ODM file, for the report and a download */
export function gcpList(points: readonly GcpPoint[], crs: string | null): string {
  if (!crs) throw new GcpError("a gcp_list.txt needs a CRS on its first line: this set has none, which means it is a local grid — pass one explicitly if the engine should treat it as absolute");
  // Python's repr of a float: an integral value keeps its «.0»
  const f = (x: number): string => (Number.isInteger(x) && Math.abs(x) < 1e16 ? x.toFixed(1) : String(x));
  const lines = [crs];
  for (const p of points) for (const o of p.observations) lines.push(`${f(p.world[0])} ${f(p.world[1])} ${f(p.world[2])} ${f(o.pixel[0])} ${f(o.pixel[1])} ${o.image} ${p.id}`);
  return lines.join("\n") + "\n";
}

// ── the precision of the click ──────────────────────────────────────────────

/** the view of a photograph: screen = image · k + [x, y] */
export interface View { k: number; x: number; y: number }
export const ZOOM_MIN_FACTOR = 0.5, ZOOM_MAX_K = 32;
export function fitView(imgW: number, imgH: number, w: number, h: number): View {
  const k = Math.min(w / imgW, h / imgH) || 1;
  return { k, x: (w - imgW * k) / 2, y: (h - imgH * k) / 2 };
}
export const toImage = (v: View, p: readonly number[]): V2 => [(p[0] - v.x) / v.k, (p[1] - v.y) / v.k];
export const toScreen = (v: View, p: readonly number[]): V2 => [p[0] * v.k + v.x, p[1] * v.k + v.y];
/** zoom by `factor` keeping the image point under `at` (screen) still */
export function zoomAt(v: View, factor: number, at: readonly number[], kMin = 0, kMax = ZOOM_MAX_K): View {
  const k = Math.min(kMax, Math.max(kMin, v.k * factor));
  const ip = toImage(v, at);
  return { k, x: at[0] - ip[0] * k, y: at[1] - ip[1] * k };
}
/** a point moved by whole image pixels (the arrows: one, Shift ten), inside the photograph */
export function nudge(p: readonly number[], dx: number, dy: number, imgW: number, imgH: number): V2 {
  return [Math.min(imgW, Math.max(0, p[0] + dx)), Math.min(imgH, Math.max(0, p[1] + dy))];
}
/** a pixel as it is kept: a hundredth of a pixel */
export const roundPixel = (p: readonly number[]): V2 => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100];
/** where a FINGER points: the point is above the fingertip by `offset` CSS px
 *  (the fingertip hides what is under it), the mouse and the pen where they are */
export const FINGER_OFFSET = 56;
export function fingerTarget(p: readonly number[], pointerType: string, offset = FINGER_OFFSET): V2 {
  return pointerType === "touch" ? [p[0], p[1] - offset] : [p[0], p[1]];
}
/** the lens: a square of `size` CSS px showing the photograph magnified ×`mag`
 *  around the image point `ip`; placed beside the pointer, never under it, and
 *  inside the box. Returns where it goes and which image rectangle it shows. */
export function lensRect(ip: readonly number[], screen: readonly number[], box: { w: number; h: number }, v: View, size = 140, mag = 4, pointerType = "mouse"): { left: number; top: number; src: [number, number, number, number] } {
  const side = size / (v.k * mag);   // image pixels across the lens
  const src: [number, number, number, number] = [ip[0] - side / 2, ip[1] - side / 2, side, side];
  const gap = pointerType === "touch" ? 70 : 24;
  let left = screen[0] + gap, top = screen[1] - size - gap;
  if (left + size > box.w) left = screen[0] - gap - size;
  if (top < 0) top = screen[1] + gap;
  left = Math.max(0, Math.min(box.w - size, left));
  top = Math.max(0, Math.min(box.h - size, top));
  return { left, top, src };
}

// ── the desk's history: one undo per gesture ────────────────────────────────

export class DeskHistory<T> {
  private past: Array<{ s: T; key: string | null }> = [];
  private future: T[] = [];
  constructor(public now: T) {}
  /** a gesture: the state after it. A `key` equal to the last gesture's (a run
   *  of arrow presses on one point of one photograph) is the SAME gesture. */
  push(next: T, key: string | null = null): void {
    const last = this.past[this.past.length - 1];
    if (key != null && last && last.key === key && !this.future.length) { this.now = next; return; }
    this.past.push({ s: this.now, key });
    this.now = next;
    this.future = [];
  }
  /** ends a run: the next gesture is a new one even with the same key */
  seal(): void { const last = this.past[this.past.length - 1]; if (last) last.key = null; }
  undo(): boolean { const p = this.past.pop(); if (!p) return false; this.future.push(this.now); this.now = p.s; return true; }
  redo(): boolean { const f = this.future.pop(); if (f === undefined) return false; this.past.push({ s: this.now, key: null }); this.now = f; return true; }
  get canUndo(): boolean { return this.past.length > 0; }
  get canRedo(): boolean { return this.future.length > 0; }
  get gestures(): number { return this.past.length; }
}

// ── words ───────────────────────────────────────────────────────────────────

/** a residual in the survey's unit (metres): mm under a metre */
export function residualWords(m: number | null | undefined): string {
  if (m == null || !Number.isFinite(m)) return "—";
  if (Math.abs(m) < 1) return `${(m * 1000).toFixed(1)} mm`;
  return `${m.toFixed(3)} m`;
}
