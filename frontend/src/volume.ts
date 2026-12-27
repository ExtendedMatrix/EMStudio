/**
 * MICRO-PT131 · THE VOLUME a reading's place measures, as `api.measure` does.
 *
 * A volume region reaches a SemanticShape (`has_semantic_shape`); the shape
 * holds convex hulls (`data.convexshapes`, flat [x,y,z, x,y,z, …]) and spheres
 * (`data.spheres`, [x, y, z, r]). Each part is measured and the parts are
 * SUMMED — two parts that overlap are counted twice, and
 * `overlap_not_removed` says so: the client twin of s3Dgraphy
 * `annotation.reading.hull_volume` / `volume_of_shape` (the hull is
 * `geometry.gltf.convex_hull_triangles`, the same incremental algorithm, the
 * same tolerance), so the numbers are s3Dgraphy's.
 *
 * A shape whose geometry is a .glb (its `proxy_model` resource, or the legacy
 * `data.url`) is measured from the FILE, and only when its surface is CLOSED:
 * every edge shared by exactly two triangles, walked in opposite directions
 * (one orientation). Otherwise the answer says why and gives no number — an
 * open mesh has no inside to measure. s3Dgraphy does not read a .glb for a
 * volume (yet): see the report of MICRO-PT131.
 */

type V = [number, number, number];
const EPS = 1e-9;
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm2 = (a: V): number => dot(a, a);

/** s3Dgraphy `convex_hull_triangles`, without the planar fan (a flat hull has
 *  no volume: `[]` here, 0 in `hullVolume` either way). Python's `max(range,
 *  key)` keeps the FIRST of equal keys: so does this. */
function hullTriangles(pts: V[]): Array<[number, number, number]> {
  const n = pts.length;
  if (n < 3) return [];
  const argmax = (f: (i: number) => number): number => { let bi = 0, bv = -Infinity; for (let i = 0; i < n; i++) { const v = f(i); if (v > bv) { bv = v; bi = i; } } return bi; };
  const i0 = 0;
  const i1 = argmax((i) => norm2(sub(pts[i], pts[i0])));
  if (norm2(sub(pts[i1], pts[i0])) <= EPS) return [];
  const d01 = sub(pts[i1], pts[i0]);
  const i2 = argmax((i) => norm2(cross(d01, sub(pts[i], pts[i0]))));
  const normal = cross(d01, sub(pts[i2], pts[i0]));
  if (norm2(normal) <= EPS) return [];
  const i3 = argmax((i) => Math.abs(dot(normal, sub(pts[i], pts[i0]))));
  const scale = Math.max(1, Math.sqrt(norm2(d01)));
  if (Math.abs(dot(normal, sub(pts[i3], pts[i0]))) <= EPS * scale * Math.sqrt(norm2(normal))) return [];
  const c: V = [0, 1, 2].map((k) => (pts[i0][k] + pts[i1][k] + pts[i2][k] + pts[i3][k]) / 4) as V;
  const oriented = (a: number, b: number, cc: number): [number, number, number] => {
    const nr = cross(sub(pts[b], pts[a]), sub(pts[cc], pts[a]));
    return dot(nr, sub(pts[a], c)) > 0 ? [a, b, cc] : [a, cc, b];
  };
  let faces = [oriented(i0, i1, i2), oriented(i0, i1, i3), oriented(i0, i2, i3), oriented(i1, i2, i3)];
  const sees = (f: [number, number, number], p: V): boolean => {
    const nr = cross(sub(pts[f[1]], pts[f[0]]), sub(pts[f[2]], pts[f[0]]));
    return dot(nr, sub(p, pts[f[0]])) > EPS * Math.max(1, Math.sqrt(norm2(nr)));
  };
  const seed = new Set([i0, i1, i2, i3]);
  for (let i = 0; i < n; i++) {
    if (seed.has(i)) continue;
    const visible = faces.filter((f) => sees(f, pts[i]));
    if (!visible.length) continue;
    const edges = new Set<string>();
    for (const [a, b, cc] of visible) { edges.add(`${a},${b}`); edges.add(`${b},${cc}`); edges.add(`${cc},${a}`); }
    const horizon: Array<[number, number]> = [];
    for (const e of edges) { const [a, b] = e.split(",").map(Number); if (!edges.has(`${b},${a}`)) horizon.push([a, b]); }
    const vis = new Set(visible);
    faces = faces.filter((f) => !vis.has(f));
    for (const [a, b] of horizon) faces.push([a, b, i]);
  }
  return faces;
}

/** s3Dgraphy `hull_volume`: the convex hull's triangles summed as signed
 *  tetrahedra from the first vertex of the first triangle. Flat: 0. */
export function hullVolume(points: ReadonlyArray<ReadonlyArray<number>>): number {
  const pts = points.map((p) => [Number(p[0]), Number(p[1]), Number(p[2])] as V);
  const tris = hullTriangles(pts);
  if (!tris.length) return 0;
  const o = pts[tris[0][0]];
  let vol = 0;
  for (const [a, b, c] of tris) vol += dot(sub(pts[a], o), cross(sub(pts[b], o), sub(pts[c], o)));
  return Math.abs(vol) / 6;
}

export interface ShapeVolume { volume: number; parts: number[]; hulls: number; spheres: number; overlap_not_removed: boolean }

/** s3Dgraphy `volume_of_shape` over a SemanticShape's data. */
export function volumeOfShape(data: Record<string, unknown> | undefined): ShapeVolume {
  const hulls = Array.isArray(data?.convexshapes) ? (data!.convexshapes as unknown[]) : [];
  const spheres = Array.isArray(data?.spheres) ? (data!.spheres as unknown[]) : [];
  const parts: number[] = [];
  for (const h of hulls) {
    const flat = (Array.isArray(h) ? h : []).map(Number);
    const pts: V[] = [];
    for (let k = 0; k + 2 < flat.length; k += 3) pts.push([flat[k], flat[k + 1], flat[k + 2]]);
    parts.push(hullVolume(pts));
  }
  for (const s of spheres) if (Array.isArray(s) && s.length >= 4) parts.push((4 / 3) * Math.PI * Math.abs(Number(s[3])) ** 3);
  return { volume: parts.reduce((a, b) => a + b, 0), parts, hulls: hulls.length, spheres: spheres.length, overlap_not_removed: parts.length > 1 };
}

// ── a volume in a .glb: only a closed surface has one ───────────────────────

export type MeshWhy = "unreadable" | "no_triangles" | "open" | "non_manifold" | "not_oriented";
export type MeshVolume =
  | { closed: true; volume: number; triangles: number; shells: number; overlap_not_removed: boolean }
  | { closed: false; volume: null; why: MeshWhy; triangles: number; boundary_edges?: number; detail?: string };

type M4 = number[];
const I4: M4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a: M4, b: M4): M4 {   // column-major, as glTF
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
function trs(n: { matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] }): M4 {
  if (Array.isArray(n.matrix) && n.matrix.length === 16) return n.matrix.map(Number);
  const [tx, ty, tz] = n.translation ?? [0, 0, 0];
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = n.scale ?? [1, 1, 1];
  return [
    (1 - 2 * (y * y + z * z)) * sx, (2 * (x * y + z * w)) * sx, (2 * (x * z - y * w)) * sx, 0,
    (2 * (x * y - z * w)) * sy, (1 - 2 * (x * x + z * z)) * sy, (2 * (y * z + x * w)) * sy, 0,
    (2 * (x * z + y * w)) * sz, (2 * (y * z - x * w)) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1];
}

/** The triangles of a .glb, in the scene's frame (every node's transform
 *  applied), TRIANGLES primitives only (strips and fans unrolled). */
export function glbTriangles(bytes: Uint8Array): { tris: Array<[V, V, V]>; other: number } {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 20 || dv.getUint32(0, true) !== 0x46546c67 || dv.getUint32(4, true) !== 2) throw new Error("not a glTF 2.0 binary");
  let off = 12, doc: any = null, bin: Uint8Array | null = null;
  const total = Math.min(dv.getUint32(8, true), bytes.length);
  while (off + 8 <= total) {
    const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true);
    const chunk = bytes.subarray(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) doc = JSON.parse(new TextDecoder().decode(chunk));
    else if (type === 0x004e4942 && !bin) bin = chunk;
    off += 8 + len;
  }
  if (!doc) throw new Error("GLB without a JSON chunk");
  const bdv = bin ? new DataView(bin.buffer, bin.byteOffset, bin.byteLength) : null;
  const SIZE: Record<number, number> = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 };
  const read = (ai: number, comps: number): number[][] => {
    const acc = doc.accessors?.[ai];
    const view = doc.bufferViews?.[acc?.bufferView];
    if (!acc || !view || !bdv) throw new Error("an accessor with no data (sparse or external buffers are not read)");
    const sz = SIZE[acc.componentType];
    if (!sz) throw new Error(`component type ${acc.componentType}`);
    const start = Number(view.byteOffset ?? 0) + Number(acc.byteOffset ?? 0);
    const stride = Number(view.byteStride || sz * comps);
    const get = (o: number): number => acc.componentType === 5126 ? bdv.getFloat32(o, true)
      : acc.componentType === 5125 ? bdv.getUint32(o, true) : acc.componentType === 5123 ? bdv.getUint16(o, true) : bdv.getUint8(o);
    const out: number[][] = [];
    for (let i = 0; i < Number(acc.count); i++) { const row: number[] = []; for (let c = 0; c < comps; c++) row.push(get(start + i * stride + c * sz)); out.push(row); }
    return out;
  };
  const tris: Array<[V, V, V]> = [];
  let other = 0;
  const visit = (ni: number, parent: M4, seen: Set<number>): void => {
    if (seen.has(ni)) return;
    seen.add(ni);
    const node = doc.nodes?.[ni] ?? {};
    const m = mul(parent, trs(node));
    const mesh = node.mesh != null ? doc.meshes?.[node.mesh] : null;
    for (const p of mesh?.primitives ?? []) {
      const mode = p.mode ?? 4;
      if (![4, 5, 6].includes(mode) || p.attributes?.POSITION == null) { other++; continue; }
      const pos = read(p.attributes.POSITION, 3).map((q) => [
        m[0] * q[0] + m[4] * q[1] + m[8] * q[2] + m[12],
        m[1] * q[0] + m[5] * q[1] + m[9] * q[2] + m[13],
        m[2] * q[0] + m[6] * q[1] + m[10] * q[2] + m[14]] as V);
      const idx = p.indices != null ? read(p.indices, 1).map((r) => r[0]) : pos.map((_, i) => i);
      if (mode === 4) for (let i = 0; i + 2 < idx.length; i += 3) tris.push([pos[idx[i]], pos[idx[i + 1]], pos[idx[i + 2]]]);
      else if (mode === 5) for (let i = 0; i + 2 < idx.length; i++) tris.push(i % 2 ? [pos[idx[i + 1]], pos[idx[i]], pos[idx[i + 2]]] : [pos[idx[i]], pos[idx[i + 1]], pos[idx[i + 2]]]);
      else for (let i = 1; i + 1 < idx.length; i++) tris.push([pos[idx[0]], pos[idx[i]], pos[idx[i + 1]]]);
    }
    for (const c of node.children ?? []) visit(c, m, seen);
  };
  const scene = doc.scenes?.[doc.scene ?? 0];
  const roots: number[] = scene?.nodes ?? (doc.nodes ?? []).map((_: unknown, i: number) => i);
  const seen = new Set<number>();
  for (const r of roots) visit(r, I4, seen);
  return { tris, other };
}

/** The volume a triangle soup encloses, when it is CLOSED. Vertices are
 *  welded by position (a .glb splits them for normals and UVs); degenerate
 *  triangles (two equal corners) are left out. Closed = every edge in exactly
 *  two triangles, in opposite directions. The volume is the divergence sum
 *  (signed tetrahedra from the origin) over every shell, its absolute value: a
 *  cavity walked inwards is taken away; a file of several closed shells says
 *  `overlap_not_removed`, as a shape of several parts does. */
export function meshVolume(tris: ReadonlyArray<readonly [V, V, V]>): MeshVolume {
  const key = new Map<string, number>();
  const id = (p: V): number => { const k = `${p[0]},${p[1]},${p[2]}`; let i = key.get(k); if (i == null) { i = key.size; key.set(k, i); } return i; };
  const faces: Array<[number, number, number]> = [];
  for (const t of tris) {
    const f: [number, number, number] = [id(t[0] as V), id(t[1] as V), id(t[2] as V)];
    if (f[0] === f[1] || f[1] === f[2] || f[0] === f[2]) continue;
    faces.push(f);
  }
  if (!faces.length) return { closed: false, volume: null, why: "no_triangles", triangles: 0 };
  const directed = new Map<string, number>();
  const undirected = new Map<string, number>();
  for (const [a, b, c] of faces) for (const [x, y] of [[a, b], [b, c], [c, a]]) {
    directed.set(`${x},${y}`, (directed.get(`${x},${y}`) ?? 0) + 1);
    const u = x < y ? `${x},${y}` : `${y},${x}`;
    undirected.set(u, (undirected.get(u) ?? 0) + 1);
  }
  let boundary = 0, over = 0;
  for (const n of undirected.values()) { if (n === 1) boundary++; else if (n > 2) over++; }
  if (boundary) return { closed: false, volume: null, why: "open", triangles: faces.length, boundary_edges: boundary };
  if (over) return { closed: false, volume: null, why: "non_manifold", triangles: faces.length, detail: `${over} edges in more than two triangles` };
  for (const n of directed.values()) if (n !== 1) return { closed: false, volume: null, why: "not_oriented", triangles: faces.length };
  // the shells (connected by edges), each one's signed volume
  const parent = Array.from({ length: key.size }, (_, i) => i);
  const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  for (const [a, b, c] of faces) { parent[find(b)] = find(a); parent[find(c)] = find(a); }
  const pts: V[] = new Array(key.size);
  for (const [k, i] of key) pts[i] = k.split(",").map(Number) as V;
  const byShell = new Map<number, number>();
  for (const [a, b, c] of faces) { const r = find(a); byShell.set(r, (byShell.get(r) ?? 0) + dot(pts[a], cross(pts[b], pts[c]))); }
  // the signed sum of all shells: a cavity (a shell walked inwards) is taken
  // away from the shell around it, a whole file walked inwards is turned
  const sv = [...byShell.values()];
  const signed = sv.reduce((x, y) => x + y, 0);
  // shells walked the same way may overlap (counted twice); mixed ways: a cavity
  const sameWay = sv.every((v) => v > 0) || sv.every((v) => v < 0);
  return { closed: true, volume: Math.abs(signed) / 6, triangles: faces.length, shells: sv.length, overlap_not_removed: sv.length > 1 && sameWay };
}

/** A .glb's bytes → its volume, or why there is none. */
export function glbVolume(bytes: Uint8Array): MeshVolume {
  let t: ReturnType<typeof glbTriangles>;
  try { t = glbTriangles(bytes); } catch (e) {
    return { closed: false, volume: null, why: "unreadable", triangles: 0, detail: String((e as Error).message ?? e) };
  }
  return meshVolume(t.tris);
}
