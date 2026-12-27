/**
 * MICRO-ME4 (E.D., 1 Dec 2026: «se lo Spazio rallenta per motivi suoi, il grafo
 * e il resto dell'interfaccia devono restare fluidi») · THE TILESETS OF THE
 * SPACE IN A THREAD OF THEIR OWN — the worker's side.
 *
 * The Space's canvas stays on the page (the pointer, the keys, the gizmo, the
 * labels: all of it is the page's, unchanged). A second canvas UNDER it is
 * handed to this worker (`transferControlToOffscreen`): here three.js and
 * 3DTilesRendererJS fetch, parse, decode, upload and DRAW the tilesets —
 * through the same `createTilesLayer` of `tiles3d.ts` the page uses, so the
 * 3tz archive, the relocation, the memory guard, the pictures' workers, the
 * GPU's strips and the error governor are the ones of always.
 *
 * What the page still needs of the tiles comes back as a GHOST (`tiles-remote.ts`):
 * the geometry of every mesh drawn (positions and index only, no texture), which
 * the page draws into the depth buffer only — the proxies behind a wall stay
 * hidden — and casts its rays on: a click, a tool of PX, the surface under a
 * handle, «Annota superficie» read the ghost exactly as they read the tiles.
 * And a STATUS, a few times a second: what `TilesLayer.status()`, `bounds()`,
 * `loadedFiles()`… answer on the page.
 *
 * The protocol is in `tiles-remote.ts` (`ToWorker`, `FromWorker`).
 */
/// <reference lib="webworker" />
import type { FromWorker, ToWorker, CamMsg, GhostAdd, GhostShow, RemoteSnap, LayerFrame } from "./tiles-remote-protocol";
import { createMirrorApply, type MirrorApply } from "./space-mirror-apply";
import { holdUploads, uploadTune } from "./tile-gpu-upload";
import { cameraMark, createTilesLayer, guardCache, sameCameraView, tileDistance, type TilesLayer } from "./tiles3d";
// MICRO-ME4 · every module `tiles3d.ts` (`tilesEngine`) and `three-engine.ts` (`engine`)
// import dynamically is imported here STATICALLY: in one chunk their `import()`
// needs no split, and a worker of the single-file build cannot be split
import * as THREE_NS from "three";
import * as GLTF_NS from "three/examples/jsm/loaders/GLTFLoader.js";
import * as DRACO_NS from "three/examples/jsm/loaders/DRACOLoader.js";
import * as KTX2_NS from "three/examples/jsm/loaders/KTX2Loader.js";
import * as MESHOPT_NS from "three/examples/jsm/libs/meshopt_decoder.module.js";
import "three/examples/jsm/controls/OrbitControls.js";
import "three/examples/jsm/geometries/ConvexGeometry.js";
import "three/examples/jsm/loaders/OBJLoader.js";
import "three/examples/jsm/loaders/MTLLoader.js";
import "three/examples/jsm/controls/TransformControls.js";
import "three/examples/jsm/exporters/GLTFExporter.js";
import * as TR_NS from "3d-tiles-renderer/three";
import * as PLG_NS from "3d-tiles-renderer/core/plugins";
import * as CO_NS from "3d-tiles-renderer/core";
import * as Z_NS from "./tiles3tz";
import * as X_NS from "3d-tiles-renderer/src/three/plugins/GLTFExtensionsPlugin.js";
import "3d-tiles-renderer/src/three/plugins/images/terrain-rgb/TerrariumMeshPlugin.js";
import "3d-tiles-renderer/src/three/plugins/images/ImageOverlayPlugin.js";
import DRACO_JS from "../node_modules/three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js?url";
import DRACO_WASM from "../node_modules/three/examples/jsm/libs/draco/gltf/draco_decoder.wasm?url";
import BASIS_JS from "../node_modules/three/examples/jsm/libs/basis/basis_transcoder.js?url";
import BASIS_WASM from "../node_modules/three/examples/jsm/libs/basis/basis_transcoder.wasm?url";

// ── what a page module expects of `window` / `document` / `localStorage` ──
const g = self as any;
g.window ??= self;
let baseURI = "";
g.document ??= {
  get baseURI() { return baseURI; },
  // tiles3d's reduction of a picture when createImageBitmap cannot: a 2D OffscreenCanvas
  createElement: (tag: string) => {
    if (tag === "canvas" && typeof OffscreenCanvas === "function") return new OffscreenCanvas(1, 1);
    throw new Error(`no ${tag} in a worker`);
  },
};
// the footprints' cache (tiles3d, `emstudio.footprint.v2.*`): seeded by the
// page at the start, every write sent back to the page's localStorage
const ls = new Map<string, string>();
g.localStorage ??= {
  getItem: (k: string) => ls.get(k) ?? null,
  setItem: (k: string, v: string) => { ls.set(k, String(v)); post({ t: "ls", k, v: String(v) }); },
  removeItem: (k: string) => { ls.delete(k); },
};
g.__EM_SPACE_WORKER__ = true;

const post = (m: FromWorker, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

let E: any = null, T: any = null, THREE: any = null;
let renderer: any = null, scene: any = null, persp: any = null, ortho: any = null, camera: any = null;
let lru: any = null;
let size = { w: 1, h: 1, dpr: 1 };
interface WL {
  id: number;
  layer: TilesLayer;
  pose: any;
  changedAt: number;
  snapAt: number;
  /** the meshes the page holds a ghost of: mesh id → matrix sent */
  shown: Map<number, string>;
  focusSent: string;
  focusSeq: number;
  opacity: number;
}
const layers = new Map<number, WL>();
const meshIds = new WeakMap<object, number>();
const geomIds = new WeakMap<object, number>();
const geomSent = new Set<number>();
let nextMesh = 1, nextGeom = 1;
let dirty = true, ceilingMb = 0, ghostsOn = true;
const rpcWait = new Map<number, (v: any) => void>();
let rpcN = 1;
let frameMs = { n: 0, sum: 0, max: 0 };
/** MICRO-ME5 · the page's scene, mirrored (the whole Space drawn here); the worker's own lights stand aside meanwhile */
let mirror: MirrorApply | null = null;
let ownLights: any[] = [];
let infoAt = 0, lastMs = 0;
/** MICRO-PT29 · the number of the last camera applied, of the last one said drawn; the frames drawn */
let camSeq = 0, saidSeq = -1, saidAt = 0, draws = 0;

async function boot(m: Extract<ToWorker, { t: "init" }>): Promise<void> {
  baseURI = m.baseURI;
  ghostsOn = m.ghosts !== false;
  // MICRO-ME5 · what the worker fetched, for the page's probes (its Resource Timing is the worker's own)
  try { performance.setResourceTimingBufferSize(20000); } catch { /* old engine */ }
  // MICRO-ME5 · the GPU queue's knobs in this thread (a probe's, or the defaults)
  if (m.tune) Object.assign(uploadTune, Object.fromEntries(Object.entries(m.tune).filter(([, v]) => typeof v === "number" && v > 0)));
  for (const [k, v] of m.ls) ls.set(k, v);
  // the engine, bundled INTO the worker (static imports, above: a worker is
  // one IIFE file, never split — whatever the page's build, inline or the web's lazy engine3d.js)
  const [three, gltf, draco, ktx2, meshopt, tr, plg, z, x, co] = [THREE_NS, GLTF_NS, DRACO_NS, KTX2_NS, MESHOPT_NS, TR_NS, PLG_NS, Z_NS, X_NS, CO_NS];
  const [w, wasm, bj, bw] = [{ default: DRACO_JS }, { default: DRACO_WASM }, { default: BASIS_JS }, { default: BASIS_WASM }];
  THREE = three;
  // a `?url` of the page's build is relative to the PAGE (or a data: URL in the single file)
  const abs = (u: string) => { try { return new URL(u, baseURI).href; } catch { return u; } };
  E = { THREE, GLTFLoader: gltf.GLTFLoader };
  T = { TilesRenderer: tr.TilesRenderer, ImplicitTilingPlugin: plg.ImplicitTilingPlugin,
        LRUCache: co.LRUCache, PriorityQueue: co.PriorityQueue, DownloadPriorityQueue: co.DownloadPriorityQueue,
        Archive3tz: z.Archive3tz, Tiles3tzPlugin: z.Tiles3tzPlugin, sourceFor: z.sourceFor, archiveBase: z.archiveBase,
        DRACOLoader: draco.DRACOLoader, GLTFExtensionsPlugin: x.GLTFExtensionsPlugin,
        DRACO_FILES: { "draco_wasm_wrapper.js": abs(w.default), "draco_decoder.wasm": abs(wasm.default) },
        KTX2Loader: ktx2.KTX2Loader, MeshoptDecoder: meshopt.MeshoptDecoder,
        BASIS_FILES: { "basis_transcoder.js": abs(bj.default), "basis_transcoder.wasm": abs(bw.default) } };
  const canvas: OffscreenCanvas = m.canvas;
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true }) as WebGL2RenderingContext | null;
  if (!gl) throw new Error("webgl2: none in this worker");
  // the page's renderer, as `scene3d.ts` makes it (the same depth, the same colours)
  renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true, alpha: true, logarithmicDepthBuffer: true });
  size = { w: m.w, h: m.h, dpr: m.dpr };
  renderer.setPixelRatio(m.dpr);
  renderer.setSize(m.w, m.h, false);
  scene = new THREE.Scene();
  const hemi = new THREE.HemisphereLight(0xffffff, 0x8a7a60, 2.2);
  const key = new THREE.DirectionalLight(0xffffff, 1.2);
  key.position.set(4, 8, 6);
  ownLights = [hemi, key];
  // MICRO-ME5 · the whole Space here: the page's lights come with its scene
  if (m.full) { mirror = createMirrorApply(THREE); scene.add(mirror.root); }
  else scene.add(hemi, key);
  persp = new THREE.PerspectiveCamera(40, m.w / m.h, 0.01, 2000);
  ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 2000);
  for (const c of [persp, ortho]) c.matrixAutoUpdate = false;
  camera = persp;
  let name = "";
  try { const d = gl.getExtension("WEBGL_debug_renderer_info"); name = String(d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); } catch { /* unknown */ }
  let exts: string[] = [];
  try { exts = gl.getSupportedExtensions() ?? []; } catch { /* none */ }
  post({ t: "ready", ok: true, gpu: name, raf: typeof requestAnimationFrame === "function", exts });
  loop();
}

/** the scene's ONE cache of tiles, as `scene3d.ts sceneCache` (MICRO-TIL06, ME1's guard) */
function sceneLru(): any {
  if (!lru) {
    lru = new T.LRUCache();
    guardCache(lru, { view: () => cameraMark(camera.matrixWorld.elements), sameView: (a, b, t) => sameCameraView(a, b, tileDistance(t)) });
  }
  if (ceilingMb > 0) { lru.maxBytesSize = ceilingMb * 1048576; lru.minBytesSize = Math.round(ceilingMb * 0.75) * 1048576; }
  return lru;
}

function applyCam(c: CamMsg): void {
  const cam = c.ortho ? ortho : persp;
  if (c.ortho) Object.assign(ortho, { left: c.left, right: c.right, top: c.top, bottom: c.bottom, zoom: c.zoom });
  else Object.assign(persp, { fov: c.fov, aspect: c.aspect, zoom: c.zoom });
  cam.near = c.near; cam.far = c.far;
  cam.matrixWorld.fromArray(c.mw);
  cam.matrix.copy(cam.matrixWorld);
  cam.matrix.decompose(cam.position, cam.quaternion, cam.scale);
  cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
  cam.projectionMatrix.fromArray(c.pm);
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  if (cam !== camera) { camera = cam; for (const l of layers.values()) l.layer.setCamera(camera); }
}

function openLayer(m: Extract<ToWorker, { t: "open" }>): void {
  const pose = new THREE.Group();
  pose.matrixAutoUpdate = false;
  scene.add(pose);
  const relocate = m.relocateKey != null ? { key: m.relocateKey, fn: relocFn(m.id) } : null;
  const layer = createTilesLayer(E, T, m.url, camera, renderer, { ...m.opts, ...(relocate ? { relocate } : {}), lruCache: sceneLru() });
  pose.add(layer.object);
  const wl: WL = { id: m.id, layer, pose, changedAt: 0, snapAt: 0, shown: new Map(), focusSent: "", focusSeq: 0, opacity: 1 };
  layer.onChange(() => { wl.changedAt = performance.now(); dirty = true; post({ t: "changed", id: m.id }); });
  layers.set(m.id, wl);
  dirty = true;
}

/** the relocation asks the PAGE (the bridge, the graph's frame): a round trip */
const relocFn = (id: number) => (root: { transform: number[] | null; boundingVolume: unknown }) => new Promise<any>((res) => {
  const n = rpcN++;
  rpcWait.set(n, res);
  post({ t: "rpc", n, id, m: "relocate", args: [JSON.parse(JSON.stringify(root))] });
});

function setFrame(wl: WL, f: LayerFrame): void {
  wl.pose.matrix.fromArray(f.parent);
  wl.pose.matrixWorldNeedsUpdate = true;
  wl.pose.visible = f.visible;
  const o = wl.layer.object;
  // a layer that rested (out of the scene, still loaded) comes back
  if (o.parent !== wl.pose) wl.pose.add(o);
  // the page's pose of the tileset, unless the tiles hold their own frame (MICRO-ME5: the page sends none — a
  // tileset's pose is its tileset.json's, G / R / S leave it — so the worker's frame always rules)
  if (f.local && o.matrixAutoUpdate) {
    const m = new THREE.Matrix4().fromArray(f.local);
    m.decompose(o.position, o.quaternion, o.scale);
  }
  if (f.opacity !== wl.opacity) { wl.opacity = f.opacity; fade(wl); }
}

/** Overlays ▸ «Modelli»: the models' opacity, on the tiles' materials (as `scene3d.ts tag`) */
function fade(wl: WL): void {
  const op = wl.opacity;
  wl.layer.object.traverse((o: any) => {
    if (!o.isMesh || !o.material) return;
    for (const mt of Array.isArray(o.material) ? o.material : [o.material]) {
      if (mt.userData.baseOpacity === undefined) mt.userData.baseOpacity = mt.opacity ?? 1;
      if (mt.userData.baseTransparent === undefined) mt.userData.baseTransparent = !!mt.transparent;
      const want = mt.userData.baseOpacity * op, tr = op < 1 || mt.userData.baseTransparent;
      if (mt.opacity !== want || mt.transparent !== tr) { mt.opacity = want; mt.transparent = tr; mt.needsUpdate = true; }
    }
  });
}

// ── the ghost: what the page draws into its depth and casts its rays on ──
const inv = { m: null as any, r: null as any };
function ghosts(wl: WL, adds: GhostAdd[], shows: GhostShow[], hides: number[], transfer: Transferable[]): void {
  const o = wl.layer.object;
  if (!inv.m) { inv.m = new THREE.Matrix4(); inv.r = new THREE.Matrix4(); }
  o.updateMatrixWorld(true);
  inv.m.copy(o.matrixWorld).invert();
  const seen = new Set<number>();
  const visit = (mesh: any) => {
    const mid = idOf(meshIds, mesh, () => nextMesh++);
    seen.add(mid);
    const gid = sendGeom(mesh, adds, transfer);
    if (gid == null) return;
    inv.r.multiplyMatrices(inv.m, mesh.matrixWorld);
    const key = `${gid}|${inv.r.elements.join(",")}`;
    if (wl.shown.get(mid) === key) return;
    wl.shown.set(mid, key);
    shows.push({ mid, gid, m: Array.from(inv.r.elements) });
  };
  if (wl.pose.visible) o.traverseVisible((x: any) => { if ((x.isMesh || x.isPoints) && !x.isSplatMesh && x.geometry?.attributes?.position) visit(x); });
  for (const mid of [...wl.shown.keys()]) if (!seen.has(mid)) { wl.shown.delete(mid); hides.push(mid); }
}
const idOf = (map: WeakMap<object, number>, o: object, next: () => number): number => {
  let id = map.get(o);
  if (id == null) { id = next(); map.set(o, id); }
  return id;
};
/** a geometry's positions and index, copied once (the worker keeps its own) */
function sendGeom(mesh: any, adds: GhostAdd[], transfer: Transferable[]): number | null {
  const geom = mesh.geometry;
  const gid = idOf(geomIds, geom, () => nextGeom++);
  if (geomSent.has(gid)) return gid;
  const pos = geom.attributes.position;
  let array: any, itemSize = 3, normalized = false;
  if (pos.isInterleavedBufferAttribute) {
    array = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) { array[i * 3] = pos.getX(i); array[i * 3 + 1] = pos.getY(i); array[i * 3 + 2] = pos.getZ(i); }
  } else {
    array = pos.array.slice(0, pos.count * pos.itemSize);
    itemSize = pos.itemSize; normalized = !!pos.normalized;
  }
  const index = geom.index ? geom.index.array.slice() : null;
  if (!geom.boundingSphere) geom.computeBoundingSphere();
  if (!geom.boundingBox) geom.computeBoundingBox();
  const bs = geom.boundingSphere, bb = geom.boundingBox;
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  adds.push({ gid, array, itemSize, normalized, index, side: Number(mat?.side ?? 0),
    // MICRO-PT138 · a cloud's ghost is a cloud: a mesh made of its points had no face to hit
    points: mesh.isPoints ? { size: Number(mat?.size ?? 1), attenuate: mat?.sizeAttenuation !== false } : null,
    sphere: [bs.center.x, bs.center.y, bs.center.z, bs.radius], box: [bb.min.x, bb.min.y, bb.min.z, bb.max.x, bb.max.y, bb.max.z] });
  transfer.push(array.buffer);
  if (index) transfer.push(index.buffer);
  geomSent.add(gid);
  // the tile let go: the page lets its ghost go too
  geom.addEventListener("dispose", () => { geomSent.delete(gid); post({ t: "drop", gids: [gid] }); });
  return gid;
}

/** MICRO-ME5 · the names of the resources fetched since the last status (the page's probes read them) */
let fetchedN = 0;
const newFetches = (): string[] => {
  try { const e = performance.getEntriesByType("resource"); const out = e.slice(fetchedN).map((x) => x.name); fetchedN = e.length; return out; }
  catch { return []; }
};

// ── the status the page reads (`TilesLayer`'s synchronous answers) ──
const box6 = (b: any): number[] | null => (b && !b.isEmpty?.() ? [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z] : null);
function snapshot(wl: WL, adds: GhostAdd[], transfer: Transferable[]): RemoteSnap {
  const l = wl.layer;
  const fs = l.focusState();
  let focusMeshes: GhostShow[] | undefined;
  if (fs) {
    // «Annota superficie»: the leaves under its box, hidden ones too, as ghosts apart
    focusMeshes = [];
    const o = l.object; o.updateWorldMatrix(true, false);
    const im = new THREE.Matrix4().copy(o.matrixWorld).invert(), r = new THREE.Matrix4();
    for (const sc of l.focusMeshes()) {
      // a leaf not shown has no parent: placed under the layer for its matrices (as `scene3d.ts surfaceTriangles`)
      const was = sc.parent;
      if (!was) sc.parent = o;
      sc.updateMatrixWorld(true);
      if (!was) sc.parent = null;
      sc.traverse((x: any) => {
        if (!x.isMesh || !x.geometry?.attributes?.position) return;
        const gid = sendGeom(x, adds, transfer);
        if (gid == null) return;
        r.multiplyMatrices(im, x.matrixWorld);
        focusMeshes!.push({ mid: idOf(meshIds, x, () => nextMesh++), gid, m: Array.from(r.elements) });
      });
    }
  }
  const tileBoxes: Record<string, number[]> = {};
  for (const u of l.loadedFiles()) { const b = box6(l.boxOf(u)); if (b) tileBoxes[u] = b; }
  const o = l.object;
  return {
    status: l.status(), mode: l.mode(), errorChoice: l.errorChoice(), busy: l.busy(), rootReady: l.rootReady(),
    bounds: box6(l.bounds()), rootBox: box6(l.rootBox()), contentBox: box6(l.contentBox()),
    loadedFiles: l.loadedFiles(), tileBoxes, asking: l.asking(), relocated: l.relocated(), up: l.up(),
    drawCalls: l.drawCalls(), focusState: fs, focusMeshes, focusSeq: wl.focusSeq, footprint: l.footprint(), footprintState: l.footprintState(),
    refusals: l.takeRefusals?.() ?? 0,
    guard: (() => { const gd = (l.cache?.() as any)?.__emGuard; return gd ? { used: Number(gd.usedBytes()), refused: Number(gd.takeRefusals()) } : null; })(),
    // the tiles' own frame — a relocation, or as written (Z-up → Y-up): the page's ghost group carries it.
    // MICRO-ME5 · always: as written, the page's identity used to overwrite the −90° on X (T1.frame red with the switch on)
    group: (o.matrixAutoUpdate && o.updateMatrix(), Array.from(o.matrix.elements)),
    frameMs: frameMs.n ? { n: frameMs.n, avg: frameMs.sum / frameMs.n, max: frameMs.max } : null,
    fetched: newFetches(),
    tune: { ...uploadTune },
    calls: renderer.info.render.calls, textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries,
  };
}

// ── the loop: drawn when the page sent a camera, or while tiles come ──
const raf: (cb: () => void) => void = typeof requestAnimationFrame === "function"
  ? (cb) => { requestAnimationFrame(cb); } : (cb) => { setTimeout(cb, 16); };
function loop(): void {
  raf(loop);
  if (!renderer) return;
  const busy = [...layers.values()].some((l) => l.pose.visible && l.layer.busy());
  if (!dirty && !busy) return;
  dirty = false;
  const t0 = performance.now();
  for (const wl of layers.values()) if (wl.pose.visible && wl.layer.object.parent === wl.pose) wl.layer.update();
  renderer.render(scene, camera);
  // MICRO-PT29 · which camera this frame was drawn with: the page draws its own scene with the same one
  draws++;
  if (camSeq !== saidSeq || t0 - saidAt > 250) { saidSeq = camSeq; saidAt = t0; post({ t: "drawn", seq: camSeq, draws }); }
  const ms = performance.now() - t0;
  frameMs.n++; frameMs.sum += ms; frameMs.max = Math.max(frameMs.max, ms);
  lastMs = ms;
  // MICRO-ME5 · the page's `renderer.info`, read from here
  if (mirror && t0 - infoAt > 100) {
    infoAt = t0;
    const r = renderer.info.render, mm = renderer.info.memory;
    post({ t: "info", calls: r.calls, triangles: r.triangles, points: r.points, lines: r.lines, geometries: mm.geometries,
      textures: mm.textures, programs: renderer.info.programs?.length ?? 0, ms: lastMs, mirror: mirror.count() });
  }
  // the ghosts, every frame; the status, five times a second or at a change
  const adds: GhostAdd[] = [], transfer: Transferable[] = [];
  const now = performance.now();
  for (const wl of layers.values()) {
    const shows: GhostShow[] = [], hides: number[] = [];
    if (ghostsOn) ghosts(wl, adds, shows, hides, transfer);
    const snapDue = now - wl.snapAt > 200 || wl.changedAt > wl.snapAt;
    const snap = snapDue ? snapshot(wl, adds, transfer) : undefined;
    if (snapDue) { wl.snapAt = now; frameMs = { n: 0, sum: 0, max: 0 }; }
    if (adds.length || shows.length || hides.length || snap) {
      post({ t: "frame", id: wl.id, adds: adds.splice(0), shows, hides, ...(snap ? { snap } : {}) }, transfer.splice(0));
    }
  }
}

self.onmessage = (ev: MessageEvent<ToWorker>) => {
  const m = ev.data;
  try {
    switch (m.t) {
      case "init": boot(m).catch((e) => post({ t: "ready", ok: false, why: String(e?.message ?? e).slice(0, 300) })); return;
      case "frame": {
        if (!renderer) return;
        if (m.ceilingMb && m.ceilingMb !== ceilingMb) { ceilingMb = m.ceilingMb; if (lru) sceneLru(); }
        if (m.w !== size.w || m.h !== size.h || m.dpr !== size.dpr) {
          size = { w: m.w, h: m.h, dpr: m.dpr };
          renderer.setPixelRatio(m.dpr); renderer.setSize(m.w, m.h, false);
          for (const l of layers.values()) l.layer.resize();
        }
        applyCam(m.cam);
        if (m.seq) camSeq = m.seq;
        for (const f of m.layers) { const wl = layers.get(f.id); if (wl) setFrame(wl, f); }
        dirty = true;
        return;
      }
      case "open": openLayer(m); return;
      case "scene": if (mirror) { mirror.apply(m); dirty = true; } return;
      case "mirrorOff": {
        if (!mirror) return;
        mirror.clear(); mirror.root.removeFromParent(); mirror = null;
        scene.add(...ownLights);
        dirty = true;
        return;
      }
      case "mirrorOn": {
        // MICRO-PT31 · the page let its WebGL go: the whole Space here again, from a new mirror (the page's is new too)
        if (mirror) { mirror.clear(); mirror.root.removeFromParent(); }
        mirror = createMirrorApply(THREE);
        scene.add(mirror.root);
        for (const l of ownLights) l.removeFromParent();
        dirty = true;
        return;
      }
      case "input": holdUploads(m.ms); return;
      case "close": { const wl = layers.get(m.id); if (!wl) return; layers.delete(m.id); wl.layer.dispose(); wl.pose.removeFromParent(); return; }
      case "rest": { const wl = layers.get(m.id); if (!wl) return; wl.layer.rest(); wl.pose.visible = false; return; }
      case "reply": { const f = rpcWait.get(m.n); rpcWait.delete(m.n); f?.(m.value); return; }
      case "call": {
        const wl = layers.get(m.id); if (!wl) { if (m.n) post({ t: "reply", n: m.n, value: null }); return; }
        const l = wl.layer as any;
        let value: any = null;
        if (m.m === "refineAt") {
          let hit: any = null;
          wl.layer.object.traverse((x: any) => { if (!hit && (x.isMesh || x.isPoints) && meshIds.get(x) === m.args[0]) hit = x; });
          value = hit ? l.refineAt(hit) : "none";
        } else if (m.m === "focus") {
          wl.focusSeq = Number(m.args[1] ?? 0);
          value = l.focus(m.args[0] ? new THREE.Box3(new THREE.Vector3(...m.args[0].slice(0, 3)), new THREE.Vector3(...m.args[0].slice(3))) : null);
        } else if (m.m === "relocate") {
          value = l.relocate(m.args[0], m.args[1] ? relocFn(m.id) : null);
        } else if (m.m === "leaves") {
          void l.leaves().then((v: any) => post({ t: "reply", n: m.n!, value: v }));
          return;
        } else if (typeof l[m.m] === "function") value = l[m.m](...m.args);
        wl.changedAt = performance.now(); dirty = true;
        // MICRO-ME5 · a verb changes what the page's bar shows (asked, level): its listeners fire with the next status
        // (a resting scene never refreshed the bar: «Meno dettaglio» stayed grey, T1.refine red with the switch on)
        post({ t: "changed", id: m.id });
        if (m.n) post({ t: "reply", n: m.n, value: value ?? null });
        return;
      }
    }
  } catch (e) {
    post({ t: "error", why: String((e as Error)?.stack ?? e).slice(0, 600) });
  }
};
