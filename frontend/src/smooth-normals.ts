/**
 * MICRO-PT28 H (E.D., 9 Dec 2026, 184 p.2: «Buona resa però serve poter
 * attivare modalità smooth») · THE SMOOTH SURFACES of the Space: a switch that
 * gives the meshes of the tilesets and of the models SMOOTH vertex normals.
 *
 * A photogrammetric tile written without normals is drawn by three with
 * `flatShading` (GLTFLoader's rule when a primitive has none): each triangle
 * its own shade, the facets of the screenshots. Smooth = one normal per
 * POSITION, the area-weighted mean of the faces that touch it — by position
 * and not by vertex, so the seams of the UV atlas (the same point written
 * twice, with two uv) do not show as creases. Nothing of the data changes: a
 * view of the Space, on the page (and in the tiles' worker, same module).
 *
 * Reversible: a normal the file had is kept aside and given back when the
 * switch goes off; one that was not there is taken away again, and the
 * material's `flatShading` restored. The cost is one Float32 normal per vertex
 * (12 bytes) while on, and the time of one pass when a mesh comes.
 */

interface SmoothMark { own: any | null; flat: boolean[] }
const MARK = "__emSmooth";

/** the smooth normals of a geometry: per position (quantised to 1e-5 of
 *  the box's diagonal), area-weighted (pure: the checks call it) */
export function smoothNormalsOf(pos: ArrayLike<number>, count: number, index: ArrayLike<number> | null): Float32Array {
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < count; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const diag = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) || 1;
  // a numeric key per position (1e5 steps a side: 1e15 keys, exact in a double)
  const Q = 100000, q = Q / diag, K = Q + 1;
  const slot = new Int32Array(count);
  const keys = new Map<number, number>();
  let slots = 0;
  for (let i = 0; i < count; i++) {
    const k = (Math.round((pos[i * 3] - minX) * q) * K + Math.round((pos[i * 3 + 1] - minY) * q)) * K + Math.round((pos[i * 3 + 2] - minZ) * q);
    let s = keys.get(k);
    if (s === undefined) { s = slots++; keys.set(k, s); }
    slot[i] = s;
  }
  const sum = new Float64Array(slots * 3);
  const tris = index ? Math.floor(index.length / 3) : Math.floor(count / 3);
  for (let t = 0; t < tris; t++) {
    const a = index ? index[t * 3] : t * 3, b = index ? index[t * 3 + 1] : t * 3 + 1, c = index ? index[t * 3 + 2] : t * 3 + 2;
    const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2];
    const e1x = pos[b * 3] - ax, e1y = pos[b * 3 + 1] - ay, e1z = pos[b * 3 + 2] - az;
    const e2x = pos[c * 3] - ax, e2y = pos[c * 3 + 1] - ay, e2z = pos[c * 3 + 2] - az;
    // the cross product: its length is twice the area (the weight)
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    let s = slot[a] * 3; sum[s] += nx; sum[s + 1] += ny; sum[s + 2] += nz;
    s = slot[b] * 3; sum[s] += nx; sum[s + 1] += ny; sum[s + 2] += nz;
    s = slot[c] * 3; sum[s] += nx; sum[s + 1] += ny; sum[s + 2] += nz;
  }
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const s = slot[i] * 3;
    const x = sum[s], y = sum[s + 1], z = sum[s + 2];
    const l = Math.hypot(x, y, z);
    if (l > 0) { out[i * 3] = x / l; out[i * 3 + 1] = y / l; out[i * 3 + 2] = z / l; }
    else out[i * 3 + 2] = 1;
  }
  return out;
}

const matsOf = (m: any): any[] => (Array.isArray(m) ? m : m ? [m] : []);

/** smooth (or give back) every mesh under `root`; `BufferAttribute` is three's.
 *  → the bytes of normal it holds now beyond the file's (what the switch costs) */
export function applySmooth(root: any, on: boolean, BufferAttribute: any): number {
  let bytes = 0;
  if (!root?.traverse) return 0;
  root.traverse((o: any) => {
    if (!o.isMesh || o.isInstancedMesh || o.userData?.helper) return;
    const g = o.geometry;
    const pos = g?.attributes?.position;
    if (!pos || pos.itemSize !== 3 || pos.isInterleavedBufferAttribute) return;
    const mark: SmoothMark | undefined = g.userData?.[MARK];
    if (on) {
      if (!mark) {
        const n = smoothNormalsOf(pos.array, pos.count, g.index ? g.index.array : null);
        const own = g.attributes.normal ?? null;
        g.userData = g.userData ?? {};
        g.userData[MARK] = { own, flat: matsOf(o.material).map((m) => !!m.flatShading) } as SmoothMark;
        g.setAttribute("normal", new BufferAttribute(n, 3));
      }
      for (const m of matsOf(o.material)) if (m.flatShading) { m.flatShading = false; m.needsUpdate = true; }
      bytes += pos.count * 12;
    } else if (mark) {
      if (mark.own) g.setAttribute("normal", mark.own); else g.deleteAttribute("normal");
      delete g.userData[MARK];
      matsOf(o.material).forEach((m, i) => { if (mark.flat[i] && !m.flatShading) { m.flatShading = true; m.needsUpdate = true; } });
    }
  });
  return bytes;
}

/** the switch, per person on this machine (off by default) */
const PREF = "emstudio.space.smooth";
export function smoothPref(): boolean {
  try { return globalThis.localStorage?.getItem(PREF) === "1"; } catch { return false; }
}
export function setSmoothPref(on: boolean): void {
  try { if (on) globalThis.localStorage?.setItem(PREF, "1"); else globalThis.localStorage?.removeItem(PREF); } catch { /* storage refused */ }
}
