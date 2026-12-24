/**
 * MICRO-GIS-BASE (6 Nov 2026) · the GIS layers of the graph in the Space.
 *
 * What the graph says is what is drawn: every `gis_layer` resource (a
 * shapefile, a GeoPackage's layer, a GeoJSON — a GeoTIFF is a raster, drawn as
 * the ground) and every `landscape_surface` node (its DEM as a mesh, its image
 * draped on it). Nothing of it lives in the preferences but what a person
 * hides; a layer enters the graph through the bridge (`/graph/gis-ingest`,
 * s3Dgraphy's readers, no GDAL) as a delta, one undo step.
 *
 *   · the FRAME: the features come back from the bridge in the scene's CRS —
 *     reprojected by PROJ, or the same numbers when the two codes name one
 *     grid (31700 ↔ 3844) — and go into three's axes the way a raster on a
 *     plane does (`globe3d.ts`): minus the GeoPositionNode's shift, turned by
 *     its rotation, x east, y up, z south. Shift Z = 0 by convention: the
 *     heights are the true ones (a vertex without one lies on the ground —
 *     the surface under it when there is one, else the foot of the models);
 *   · the LABELS: the `feature_key` of the layer, one per feature, a DOM label
 *     over the scene (at most `MAX_LABELS`, the nearest to the camera first);
 *   · the GROUND: `/gis/surface` gives a grid of heights in the scene's CRS
 *     and the image's texture coordinates; the image is the bridge's preview
 *     of the GeoTIFF as it is — the reprojection is in the coordinates, never
 *     in a resampled picture;
 *   · the CONTOURS: «Curve di livello» on a DEM layer asks the bridge
 *     (`/graph/gis-contours`): a GeoJSON beside the DEM, a derived layer with
 *     its DTC step (vectorization) and its stamp, drawn like any other layer.
 */
import { dirname, join, normalize } from "./paths";
import type { GeoCtx, GeoDriver } from "./scene3d";
import { nodeBytes, ownedByNode } from "./node-road";
import { typeKeyOf } from "./file-type";
import { digestLocator } from "./store-url";

type V3 = [number, number, number];
type Doc = { graph?: { nodes?: Array<Record<string, any>>; edges?: Array<Record<string, any>>; graph_id?: string } } | null;

export const MAX_LABELS = 200;
const PALETTE = [0xff6600, 0x1f9bd1, 0xd13f9b, 0x2fa84f, 0xe0b000, 0x7a5cd6, 0x00a6a6];

export interface GisLayerRef {
  id: string;
  name: string;
  format: string;
  crs: string | null;
  url: string;
  featureKey: string | null;
  zField: string | null;
  layer: string | null;
  raster: string | null;
  derived: boolean;
  /** MICRO-D-GIS-DOCUMENTI · a SHEET of a document (a ResourceFileNode of its
   *  GIS set): the document it is under, the frame's shift (a DXF's) */
  sheet?: boolean;
  docId?: string | null;
  docName?: string | null;
  shift?: [number, number, number] | null;
  /** MICRO-FILE-DELLA-STANZA · the file's sha256 (`data.checksum`) and the name
   *  its type is read from (file-type.ts): what a file of a ROOM is handed to
   *  the bridge's cache by */
  checksum?: string | null;
  typeKey?: string;
}
export interface SurfaceRef { id: string; name: string; dem: string | null; image: string | null; step: number | null }
export interface SceneFrame { epsg: number; x: number; y: number; z: number; rotation: number }

const dataOf = (n: Record<string, any> | undefined): Record<string, any> => (n && typeof n.data === "object" && n.data ? n.data : {});

/** The GIS layers of the graph, in the graph's order: the layers of before
 *  (a `gis_layer` resource) and the SHEETS of the GIS documents
 *  (MICRO-D-GIS-DOCUMENTI: Document → set → `has_file` → a file node with its
 *  `gis_format` and frame), each sheet with its document. */
export function gisLayersOf(doc: Doc): GisLayerRef[] {
  const nodes = doc?.graph?.nodes ?? [];
  const edges = doc?.graph?.edges ?? [];
  const derived = new Set(edges.filter((e) => e.edge_type === "dtc_derived_from").map((e) => String(e.source)));
  const byId = new Map(nodes.map((n) => [String(n.id), n]));
  const sheets: GisLayerRef[] = [];
  for (const set of nodes) {
    if (set.node_type !== "resource" || !dataOf(set).gis_document) continue;
    const docE = edges.find((e) => e.edge_type === "has_linked_resource" && e.target === set.id && byId.get(String(e.source))?.node_type === "document");
    const dn = docE ? byId.get(String(docE.source)) : undefined;
    for (const e of edges) {
      if (e.edge_type !== "has_file" || e.source !== set.id) continue;
      const f = byId.get(String(e.target));
      const d = dataOf(f);
      if (!f || !d.gis_format || d.removed) continue;
      const sh = Array.isArray(d.frame?.shift) ? (d.frame.shift as number[]).map(Number) : null;
      sheets.push({ id: String(f.id), name: String(f.name ?? f.id), format: String(d.gis_format), crs: d.crs ? String(d.crs) : (d.frame?.crs ? String(d.frame.crs) : null),
        url: String(d.url ?? ""), featureKey: d.feature_key ? String(d.feature_key) : null, zField: d.z_field ? String(d.z_field) : null,
        layer: d.layer ? String(d.layer) : null, raster: d.raster?.kind ? String(d.raster.kind) : null, derived: false,
        sheet: true, docId: dn ? String(dn.id) : null, docName: dn ? String(dn.name ?? dn.id) : null,
        shift: sh && sh.some((v) => v) ? [sh[0] || 0, sh[1] || 0, sh[2] || 0] : null,
        checksum: d.checksum ? String(d.checksum) : null, typeKey: typeKeyOf(f) });
    }
  }
  return nodes.filter((n) => n.node_type === "resource" && dataOf(n).url_type === "gis_layer" && !dataOf(n).gis_document).map((n): GisLayerRef => {
    const d = dataOf(n);
    let url = String(d.url ?? "");
    if (!url) {
      // a shapefile: its entry point among its files
      for (const e of edges) {
        if (e.edge_type !== "has_file" || e.source !== n.id) continue;
        const f = nodes.find((x) => x.id === e.target);
        const fd = dataOf(f);
        const u = String(fd.url ?? fd.path ?? "");
        if (fd.role === "entry_point" || /\.shp$/i.test(u)) { url = u; if (/\.shp$/i.test(u)) break; }
      }
    }
    return { id: String(n.id), name: String(n.name ?? n.id), format: String(d.gis_format ?? ""), crs: d.crs ? String(d.crs) : null,
      url, featureKey: d.feature_key ? String(d.feature_key) : null, zField: d.z_field ? String(d.z_field) : null,
      layer: d.layer ? String(d.layer) : null, raster: d.raster?.kind ? String(d.raster.kind) : null, derived: derived.has(String(n.id)),
      checksum: d.checksum ? String(d.checksum) : null, typeKey: typeKeyOf(n) };
  }).concat(sheets);
}

/** MICRO-D-GIS-DOCUMENTI · a sheet drawn as a picture (a GeoTIFF image, a JPEG / PNG with its world file) */
export const isPictureSheet = (l: GisLayerRef): boolean => !!l.sheet && (l.format === "worldfile_image" || (l.format === "geotiff" && l.raster === "image"));

/** The grounds of the landscape (LandscapeSurfaceNode): their DEM and image layers. */
export function surfacesOf(doc: Doc): SurfaceRef[] {
  const nodes = doc?.graph?.nodes ?? [];
  const edges = doc?.graph?.edges ?? [];
  const byId = new Map(nodes.map((n) => [String(n.id), n]));
  return nodes.filter((n) => n.node_type === "landscape_surface").map((n) => {
    let dem: string | null = null;
    let image: string | null = null;
    for (const e of edges) {
      if (e.edge_type !== "has_linked_resource" || e.source !== n.id) continue;
      const kind = dataOf(byId.get(String(e.target))).raster?.kind;
      if (kind === "dem" && !dem) dem = String(e.target);
      else if (kind === "image" && !image) image = String(e.target);
    }
    const st = Number(dataOf(n).step_m);
    return { id: String(n.id), name: String(n.name ?? n.id), dem, image, step: Number.isFinite(st) && st > 0 ? st : null };
  });
}

/** The scene's frame: the GeoPositionNode's EPSG, shift and rotation; null without one. */
export function frameOf(doc: Doc): SceneFrame | null {
  const gp = (doc?.graph?.nodes ?? []).find((n) => n.node_type === "geo_position");
  const d = dataOf(gp);
  const epsg = Number(d.epsg);
  if (!gp || !epsg) return null;
  return { epsg, x: Number(d.shift_x) || 0, y: Number(d.shift_y) || 0, z: Number(d.shift_z) || 0, rotation: Number(d.rotation) || 0 };
}

/** A point of the scene's CRS in three's axes (as a raster on a plane: minus the shift, turned, z = −north). */
export function toThree(f: SceneFrame, X: number, Y: number, Z: number): V3 {
  const th = (f.rotation * Math.PI) / 180;
  const dx = X - f.x, dy = Y - f.y;
  const x = dx * Math.cos(th) - dy * Math.sin(th);
  const y = dx * Math.sin(th) + dy * Math.cos(th);
  return [x, Z - f.z, -y];
}

/** The file of a layer on this disk: its url against the em.json's folder. */
export function fileOf(url: string, docPath: string | null): string {
  if (!url) return "";
  if (/^([a-zA-Z]:[\\/]|\/|~)/.test(url) || !docPath) return url;
  return normalize(join(dirname(docPath), url));
}

/** MICRO-FILE-DELLA-STANZA · the extension the bridge reads a ROOM's GIS file
 *  by (its `/gis/store` cache): the file's type (media_type → name → addresses),
 *  else its `gis_format`; "" for what the cache does not take (a shapefile is
 *  several files, a picture needs its world file beside it). */
const STORE_EXT: Record<string, string> = { geojson: "geojson", json: "geojson", gpkg: "gpkg", tif: "tif", tiff: "tif", dxf: "dxf" };
const EXT_OF_FORMAT: Record<string, string> = { geojson: "geojson", geopackage: "gpkg", geotiff: "tif", dxf: "dxf" };
export function storeExtOf(l: Pick<GisLayerRef, "typeKey" | "format">): string {
  const m = /\.([a-z0-9]+)$/i.exec((l.typeKey ?? "").split(/[?#]/)[0]);
  return (m && STORE_EXT[m[1].toLowerCase()]) || EXT_OF_FORMAT[l.format] || "";
}
/** the sha256 of a room's file: its checksum, else the one its store address names */
export function storeHexOf(l: Pick<GisLayerRef, "checksum" | "url">): string {
  const m = /^(?:sha256:)?([0-9a-f]{64})$/i.exec((l.checksum ?? "").trim()) ?? /\/asset\/sha256:([0-9a-f]{64})/i.exec(l.url);
  if (m) return m[1].toLowerCase();
  // MICRO-PT109 · the short forms (`sha256:…`, `asset/sha256:…`), through the one reader
  return (digestLocator(l.url) ?? "").replace(/^sha256:/, "");
}

/** Features (in the scene's CRS) → the segments, points and labels to draw; `ground(X, Y)` for a vertex without a height. */
export function geometryOf(f: SceneFrame, feats: Array<{ type: string; label: string | null; coords: any }>,
                           ground: (X: number, Y: number) => number): { points: number[]; segments: number[]; labels: Array<{ at: V3; text: string }> } {
  const points: number[] = [];
  const segments: number[] = [];
  const labels: Array<{ at: V3; text: string }> = [];
  const v = (p: Array<number | null>): V3 => toThree(f, p[0] as number, p[1] as number, typeof p[2] === "number" ? p[2] : ground(p[0] as number, p[1] as number));
  for (const ft of feats) {
    const c = ft.coords;
    if (!c) continue;
    if (typeof c[0] === "number") {
      const p = v(c);
      points.push(...p);
      if (ft.label) labels.push({ at: p, text: ft.label });
      continue;
    }
    let first: V3 | null = null;
    for (const part of c as Array<Array<Array<number | null>>>) {
      if (ft.type === "MultiPoint") { for (const q of part) { const p = v(q); points.push(...p); first ??= p; } continue; }
      const pts = part.map(v);
      first ??= pts[0] ?? null;
      for (let i = 0; i + 1 < pts.length; i++) segments.push(...pts[i], ...pts[i + 1]);
    }
    if (ft.label && first) labels.push({ at: first, text: ft.label });
  }
  return { points, segments, labels };
}

export interface GisDriverOptions {
  bridge: string;
  frame: SceneFrame;
  docPath: string | null;
  /** a line in the Log */
  log?: (s: string) => void;
  /** MICRO-FILE-DELLA-STANZA · a file of the CONNECTED node's room: its bytes,
   *  fetched with the session's token (node-road: the bearer only to that node);
   *  `owns` false for any other address. Default: node-road. */
  store?: { owns: (url: string) => boolean; bytes: (url: string) => Promise<ArrayBuffer> };
}

export interface GisDriver extends GeoDriver {
  /** what to draw: the layers shown and the surfaces shown */
  set(layers: GisLayerRef[], surfaces: SurfaceRef[], all: GisLayerRef[]): void;
  /** MICRO-RIFINITURE p.6 · a layer's (or a surface's) opacity, 0–1, from the data panel */
  setOpacity(id: string, v: number): void;
  /** the probes' seam */
  state(): Record<string, unknown>;
}

export function createGisDriver(o: GisDriverOptions): GisDriver {
  let ctx: GeoCtx | null = null;
  let group: any = null;
  let labelsEl: HTMLDivElement | null = null;
  const drawn = new Map<string, { obj: any; labels: Array<{ at: V3; text: string; el: HTMLElement }>; sig: string; info: Record<string, unknown> }>();
  const grids = new Map<string, { x0: number; y0: number; step: number; nx: number; ny: number; heights: Array<number | null> }>();
  let want: { layers: GisLayerRef[]; surfaces: SurfaceRef[]; all: GisLayerRef[] } = { layers: [], surfaces: [], all: [] };
  let frames = 0;
  const opacities = new Map<string, number>();
  const applyOpacity = (id: string) => {
    const d = drawn.get(id);
    const v = opacities.get(id);
    if (!d?.obj || v === undefined) return;
    d.obj.traverse((x: any) => {
      const m = x.material;
      if (!m) return;
      if (m.userData.baseOpacity === undefined) m.userData.baseOpacity = m.opacity ?? 1;
      m.transparent = true;
      m.opacity = m.userData.baseOpacity * v;
      m.needsUpdate = true;
    });
    for (const l of d.labels) l.el.style.opacity = String(v);
  };
  const sceneCrs = `EPSG:${o.frame.epsg}`;
  const store = o.store ?? { owns: ownedByNode, bytes: nodeBytes };
  /** MICRO-FILE-DELLA-STANZA · the path the bridge reads a layer from: the file
   *  on this disk, or — for a file of the room — the bridge's own copy, kept by
   *  its sha256 (`/gis/store`): asked first, downloaded with the token and handed
   *  over only when the bridge does not have it. Once per sha256 per driver. */
  const stored = new Map<string, Promise<string>>();
  const pathOf = (l: GisLayerRef): Promise<string> => {
    if (!/^https?:/i.test(l.url) || !store.owns(l.url)) return Promise.resolve(fileOf(l.url, o.docPath));
    const hex = storeHexOf(l), ext = storeExtOf(l);
    if (!hex) return Promise.reject(new Error("a file of the room without its sha256"));
    if (!ext) return Promise.reject(new Error(`a file of the room the bridge cannot read alone (${l.format || "?"})`));
    const key = `${hex}.${ext}`;
    let p = stored.get(key);
    if (!p) {
      p = (async () => {
        const at = `${o.bridge}/gis/store?sha256=${hex}&ext=${ext}`;
        const ask = await fetch(at, { method: "POST" });
        const j = await ask.json().catch(() => ({}));
        if (ask.ok && j.ok) { o.log?.(`GIS: ${l.name} — from the bridge's cache (sha256:${hex.slice(0, 12)}…)`); return String(j.path); }
        if (ask.status !== 404 || !j.missing) throw new Error(j.error ?? `HTTP ${ask.status}`);
        const bytes = await store.bytes(l.url);
        const put = await fetch(at, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: bytes });
        const k = await put.json().catch(() => ({}));
        if (!put.ok || !k.ok) throw new Error(k.error ?? `HTTP ${put.status}`);
        o.log?.(`GIS: ${l.name} — fetched from the room (${k.bytes} bytes), kept by the bridge`);
        return String(k.path);
      })();
      stored.set(key, p);
      p.catch(() => { if (stored.get(key) === p) stored.delete(key); });
    }
    return p;
  };
  const post = async (route: string, body: Record<string, unknown>) => {
    const r = await fetch(`${o.bridge}${route}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    return { ...j, status: r.status };
  };

  /** the ground under a point of the scene's CRS: a surface drawn, else the foot of the models, else 0 */
  const ground = (X: number, Y: number): number => {
    for (const g of grids.values()) {
      const i = (X - g.x0) / g.step, j = (g.y0 - Y) / g.step;
      if (i < 0 || j < 0 || i > g.nx - 1 || j > g.ny - 1) continue;
      const h = g.heights[Math.round(j) * g.nx + Math.round(i)];
      if (typeof h === "number") return h;
    }
    const box = ctx?.contentBox?.();
    return box ? box[0][1] + o.frame.z : o.frame.z;
  };

  const dispose = (obj: any) => {
    obj?.removeFromParent?.();
    obj?.traverse?.((x: any) => { x.geometry?.dispose?.(); const m = x.material; if (m) { m.map?.dispose?.(); m.dispose?.(); } });
  };
  const drop = (id: string) => {
    const d = drawn.get(id);
    if (!d) return;
    dispose(d.obj);
    for (const l of d.labels) l.el.remove();
    drawn.delete(id);
    grids.delete(id);
  };

  const label = (text: string, color: number) => {
    const el = document.createElement("div");
    el.className = "gis-label";
    el.textContent = text;
    el.style.borderColor = `#${color.toString(16).padStart(6, "0")}`;
    labelsEl?.appendChild(el);
    return el;
  };

  /** MICRO-D-GIS-DOCUMENTI · a picture sheet: its grid of nodes converted by
   *  the bridge (PROJ), drawn as a mesh at the ground, the picture on it */
  const drawPicture = async (l: GisLayerRef) => {
    const sig = `${l.id}|${l.url}|${l.crs}|${o.frame.epsg}|${o.frame.x}|${o.frame.y}|${o.frame.rotation}`;
    if (drawn.get(l.id)?.sig === sig || !ctx) return;
    let path: string;
    try { path = await pathOf(l); } catch (e) { const error = (e as Error).message; o.log?.(`GIS: ${l.name} — ${error}`); drawn.set(l.id, { obj: null, labels: [], sig, info: { error } }); return; }
    const j = await post("/gis/raster-grid", { path, scene_crs: sceneCrs, crs: l.crs, n: 16 });
    if (!ctx || !group) return;
    if (!j.ok) { o.log?.(`GIS: ${l.name} — ${j.error ?? j.status}`); drawn.set(l.id, { obj: null, labels: [], sig, info: { error: j.error ?? j.status } }); return; }
    drop(l.id);
    const { THREE } = ctx;
    const n = Number(j.n);
    const pos = new Float32Array((n + 1) * (n + 1) * 3);
    for (let k = 0; k < (n + 1) * (n + 1); k++) pos.set(toThree(o.frame, j.xs[k], j.ys[k], ground(j.xs[k], j.ys[k]) + 0.02), k * 3);
    const idx: number[] = [];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const a = r * (n + 1) + c, b = a + 1, d = a + n + 1, e = d + 1;
      idx.push(a, d, b, b, d, e);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(j.uv, 2));
    g.setIndex(idx);
    let map = null;
    try {
      map = await new THREE.TextureLoader().loadAsync(`${o.bridge}/geo/raster-preview?path=${encodeURIComponent(path)}&max=4096`);
      map.colorSpace = THREE.SRGBColorSpace;
    } catch { map = null; o.log?.(`GIS: ${l.name} — the picture did not come`); }
    if (!ctx || !group) return;
    const m = new THREE.MeshBasicMaterial({ color: map ? 0xffffff : 0xd8c9a0, map, side: THREE.DoubleSide, transparent: true, opacity: 0.95,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const mesh = new THREE.Mesh(g, m);
    mesh.userData.gisLayer = l.id;
    mesh.userData.helper = true;
    mesh.renderOrder = 4;
    group.add(mesh);
    queueMicrotask(() => applyOpacity(l.id));
    drawn.set(l.id, { obj: mesh, labels: [], sig, info: { picture: true, cells: n * n, how: j.how, said: j.said, layer_crs: j.from, textured: !!map, bbox: j.bbox } });
  };

  const drawLayer = async (l: GisLayerRef, color: number) => {
    if (isPictureSheet(l)) { await drawPicture(l); return; }
    const sig = `${l.id}|${l.url}|${l.crs}|${(l.shift ?? []).join(",")}|${o.frame.epsg}|${o.frame.x}|${o.frame.y}|${o.frame.rotation}`;
    if (drawn.get(l.id)?.sig === sig || !ctx) return;
    let path: string;
    try { path = await pathOf(l); } catch (e) { const error = (e as Error).message; o.log?.(`GIS: ${l.name} — ${error}`); drawn.set(l.id, { obj: null, labels: [], sig, info: { error } }); return; }
    const dxf = l.format === "dxf";
    const j = await post("/gis/features", { path, scene_crs: sceneCrs, layer: l.layer, z_field: l.zField, feature_key: l.featureKey, crs: l.crs,
      ...(l.shift ? { shift: l.shift } : {}), ...(dxf ? { group_key: "layer" } : {}) });
    if (!ctx || !group) return;
    if (!j.ok) { o.log?.(`GIS: ${l.name} — ${j.error ?? j.status}`); drawn.set(l.id, { obj: null, labels: [], sig, info: { error: j.error ?? j.status } }); return; }
    drop(l.id);
    const { THREE } = ctx;
    const holder = new THREE.Group();
    holder.userData.gisLayer = l.id;
    holder.userData.helper = true;
    // MICRO-D-GIS-DOCUMENTI · a DXF's layers are groups: one colour each
    const groups = dxf ? [...new Set((j.features as Array<{ group?: string | null }>).map((f) => f.group ?? "0"))].sort() : [null];
    const allLabels: Array<{ at: V3; text: string; el: HTMLElement }> = [];
    let nSeg = 0, nPts = 0;
    groups.forEach((gname, gi) => {
      const feats = dxf ? (j.features as Array<{ group?: string | null; type: string; label: string | null; coords: any }>).filter((f) => (f.group ?? "0") === gname) : j.features;
      const col = dxf ? PALETTE[(gi + 1) % PALETTE.length] : color;
      const geo = geometryOf(o.frame, feats, ground);
      const sub = new THREE.Group();
      sub.userData.dxfLayer = gname;
      sub.userData.helper = true;
      if (geo.segments.length) {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(geo.segments, 3));
        const ls = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.95, depthTest: true }));
        ls.renderOrder = 5;
        sub.add(ls);
      }
      if (geo.points.length && !(dxf && geo.labels.length === geo.points.length / 3)) {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(geo.points, 3));
        const ps = new THREE.Points(g, new THREE.PointsMaterial({ color: col, size: 7, sizeAttenuation: false, depthTest: false, transparent: true }));
        ps.renderOrder = 6;
        sub.add(ps);
      }
      holder.add(sub);
      nSeg += geo.segments.length / 6;
      nPts += geo.points.length / 3;
      for (const x of geo.labels.slice(0, 5000)) allLabels.push({ ...x, el: label(x.text, col) });
    });
    group.add(holder);
    queueMicrotask(() => applyOpacity(l.id));
    drawn.set(l.id, { obj: holder, labels: allLabels, sig, info: { features: j.count, vertices: j.vertices, how: j.how, said: j.said, layer_crs: j.layer_crs,
      truncated: j.truncated, points: nPts, segments: nSeg, ...(dxf ? { groups } : {}) } });
  };

  const drawSurface = async (s: SurfaceRef) => {
    const dem = want.all.find((x) => x.id === s.dem);
    if (!dem || !ctx) return;
    const img = s.image ? want.all.find((x) => x.id === s.image) : undefined;
    const sig = `${s.id}|${dem.url}|${img?.url ?? ""}|${s.step ?? ""}|${o.frame.epsg}|${o.frame.x}|${o.frame.y}|${o.frame.rotation}`;
    if (drawn.get(s.id)?.sig === sig) return;
    let demPath: string, imgPath: string | null;
    try { demPath = await pathOf(dem); imgPath = img ? await pathOf(img) : null; }
    catch (e) { const error = (e as Error).message; o.log?.(`GIS: ${s.name} — ${error}`); drawn.set(s.id, { obj: null, labels: [], sig, info: { error } }); return; }
    const j = await post("/gis/surface", { dem: demPath, image: imgPath, scene_crs: sceneCrs, step: s.step, dem_crs: dem.crs, image_crs: img?.crs ?? null });
    if (!ctx || !group) return;
    if (!j.ok) { o.log?.(`GIS: ${s.name} — ${j.error ?? j.status}`); drawn.set(s.id, { obj: null, labels: [], sig, info: { error: j.error ?? j.status } }); return; }
    drop(s.id);
    const { THREE } = ctx;
    const { nx, ny, x0, y0, step, heights } = j;
    const pos = new Float32Array(nx * ny * 3);
    for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
      const k = r * nx + c;
      const h = heights[k];
      const p = toThree(o.frame, x0 + c * step, y0 - r * step, typeof h === "number" ? h : o.frame.z);
      pos.set(p, k * 3);
    }
    const idx: number[] = [];
    const ok = (k: number) => typeof heights[k] === "number";
    for (let r = 0; r + 1 < ny; r++) for (let c = 0; c + 1 < nx; c++) {
      const a = r * nx + c, b = a + 1, d = a + nx, e = d + 1;
      if (ok(a) && ok(b) && ok(d) && ok(e)) idx.push(a, d, b, b, d, e);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    if (j.uv) g.setAttribute("uv", new THREE.Float32BufferAttribute(j.uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    let map = null;
    if (imgPath) {
      try {
        map = await new THREE.TextureLoader().loadAsync(`${o.bridge}/geo/raster-preview?path=${encodeURIComponent(imgPath)}&max=4096`);
        map.colorSpace = THREE.SRGBColorSpace;
      } catch { map = null; o.log?.(`GIS: ${s.name} — the image did not come`); }
    }
    const m = new THREE.MeshLambertMaterial({ color: map ? 0xffffff : 0xb9a98a, map, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const mesh = new THREE.Mesh(g, m);
    mesh.userData.gisSurface = s.id;
    mesh.userData.helper = true;
    group.add(mesh);
    queueMicrotask(() => applyOpacity(s.id));
    grids.set(s.id, { x0, y0, step, nx, ny, heights });
    drawn.set(s.id, { obj: mesh, labels: [], sig, info: { nx, ny, step, how: j.how, z_range: j.z_range, triangles: idx.length / 3, textured: !!map } });
  };

  const sync = async () => {
    if (!ctx) return;
    const ids = new Set([...want.layers.map((l) => l.id), ...want.surfaces.map((s) => s.id)]);
    for (const id of [...drawn.keys()]) if (!ids.has(id)) drop(id);
    // the ground first: a 2D layer lies on it
    for (const s of want.surfaces) await drawSurface(s);
    let i = 0;
    for (const l of want.layers) await drawLayer(l, PALETTE[i++ % PALETTE.length]);
  };

  return {
    attach(c: GeoCtx) {
      ctx = c;
      group = new c.THREE.Group();
      group.userData.helper = true;
      group.name = "gis";
      c.scene.add(group);
      labelsEl = document.createElement("div");
      labelsEl.className = "gis-labels";
      c.host.appendChild(labelsEl);
      (c.host as unknown as { __gis?: () => unknown }).__gis = () => this.state();
      void sync();
    },
    detach() {
      for (const id of [...drawn.keys()]) drop(id);
      group?.removeFromParent();
      labelsEl?.remove();
      group = null;
      labelsEl = null;
      ctx = null;
    },
    update() {
      if (!ctx || !labelsEl || ++frames % 2) return;
      const cam = ctx.camera();
      const r = ctx.renderer.domElement.getBoundingClientRect();
      const W = r.width, H = r.height;
      const v = new ctx.THREE.Vector3();
      const all: Array<{ el: HTMLElement; x: number; y: number; d: number }> = [];
      for (const d of drawn.values()) for (const l of d.labels) {
        v.set(l.at[0], l.at[1], l.at[2]);
        const dist = v.distanceTo(cam.position);
        v.project(cam);
        if (!(v.z < 1) || v.x < -1.05 || v.x > 1.05 || v.y < -1.05 || v.y > 1.05) { l.el.style.display = "none"; continue; }
        all.push({ el: l.el, x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H, d: dist });
      }
      all.sort((a, b) => a.d - b.d);
      all.forEach((a, i) => {
        if (i >= MAX_LABELS) { a.el.style.display = "none"; return; }
        a.el.style.display = "";
        a.el.style.transform = `translate(${a.x.toFixed(1)}px, ${a.y.toFixed(1)}px)`;
      });
    },
    ownsPointer: () => false,
    // MICRO-D-GIS-DOCUMENTI · the far plane reaches the layers drawn (a sheet a km away)
    far: () => {
      if (!ctx || !group || !group.children.length) return null;
      const b = new ctx.THREE.Box3().setFromObject(group);
      if (b.isEmpty()) return null;
      const cam = ctx.camera();
      return cam.position.distanceTo(b.getCenter(new ctx.THREE.Vector3())) + b.getSize(new ctx.THREE.Vector3()).length();
    },
    setCamera() { /* the labels read the camera each frame */ },
    set(layers, surfaces, all) {
      want = { layers, surfaces, all };
      void sync();
    },
    setOpacity(id, v) {
      const x = Math.min(1, Math.max(0, Number(v)));
      if (!Number.isFinite(x)) return;
      opacities.set(id, x);
      applyOpacity(id);
    },
    state() {
      const box = ctx && group?.children.length ? new ctx.THREE.Box3().setFromObject(group) : null;
      return { epsg: o.frame.epsg, inScene: !!group?.parent, visible: group?.visible ?? false,
        box: box && !box.isEmpty() ? [box.min.toArray(), box.max.toArray()] : null, drawn: [...drawn.entries()].map(([id, d]) => ({ id, ...d.info, labels: d.labels.length,
        shownLabels: d.labels.filter((l) => l.el.style.display !== "none").length })) };
    },
  };
}
