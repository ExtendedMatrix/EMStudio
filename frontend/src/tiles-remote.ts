/**
 * MICRO-ME4 · THE TILESETS OF THE SPACE IN A THREAD OF THEIR OWN — the page's side.
 *
 * `remoteTilesEngine` puts a second canvas UNDER the Space's (`.scn-tiles-canvas`,
 * z-index −1 in an isolated host: the scene's canvas, transparent where it
 * draws nothing, lies over it), hands it to the worker (`space-tiles-worker.ts`)
 * and gives `scene3d.ts` a `TilesLayer` for each tileset the worker draws: the
 * same interface as `tiles3d.ts createTilesLayer`, answered from the worker's
 * last STATUS (five a second, and at every change), its verbs sent as messages.
 *
 * The layer's `object` is a GHOST: a group of meshes with the geometry of the
 * tiles drawn now (positions and index, no texture), drawn by the page into the
 * DEPTH only (`colorWrite: false`, first in the opaque pass). So the page keeps
 * everything it did with the tiles' meshes, at the cost of their geometry:
 *  · a proxy behind a wall of the model stays hidden (the depth);
 *  · a click, a double click, the 3D cursor, the tools of PX (wall, box,
 *    surface), a handle sliding on the model, «Annota superficie» cast their
 *    rays on the ghost exactly as on the tiles (synchronously, as before);
 *  · the gizmo, the labels, the marks, the outline of the selection are the
 *    page's and never left it.
 * What the page no longer pays: the downloads, the parsing, the pictures'
 * decoding and upload, the textured drawing of the tiles, the traversal of the
 * tree at every frame — all in the worker.
 *
 * The camera goes to the worker at every frame the page draws (`flush`), with
 * the ghost groups' matrices: the worker draws the tiles with that camera,
 * a frame later at most.
 */
/** MICRO-ME5 · step 5: the worker's code. The single file (the desktop, `file://`) carries it inline,
 *  as before; the WEB build (`__EM_LAZY_3D__`) leaves it a file beside the page, fetched only when the
 *  switch is on — the page no longer pays its 4.8 MB with the switch off. A constant condition: the
 *  other arm is not in the build. */
async function spaceWorker(): Promise<Worker> {
  if (__EM_LAZY_3D__) return new Worker(new URL("./space-tiles-worker.ts", import.meta.url));
  const W = (await import("./space-tiles-worker.ts?worker&inline")).default;
  return new W();
}
import type { CamMsg, FromWorker, GhostAdd, GhostShow, LayerFrame, MirrorFrame, RemoteOpenOpts, RemoteSnap, ToWorker } from "./tiles-remote-protocol";
import type { RelocateFn, TilesLayer, TilesStatus } from "./tiles3d";
import { syncTarget } from "./tiles-remote-protocol";
import type { ErrorChoice } from "./tiles-error";

export { spaceThreadDefault, spaceThreadWanted, threadSupport, tilesThread, type ThreadSupport } from "./tiles-remote-protocol";

/** the last word of a worker on this machine, for the Preferences' line */
export const THREAD_RESULT_LS = "emstudio.spaceThread.result";
export interface ThreadResult { ok: boolean; why?: string; gpu?: string; at: string }
export function lastThreadResult(): ThreadResult | null {
  try { return JSON.parse(localStorage.getItem(THREAD_RESULT_LS) ?? "null"); } catch { return null; }
}
/** a worker that failed on this page is not tried again until it reloads */
let pageFailed: string | null = null;
export function threadFailed(): string | null { return pageFailed; }

export interface RemoteEngine {
  /** true when the worker answered with its WebGL2; false: the page draws */
  ready: Promise<boolean>;
  failed(): string | null;
  open(url: string, opts: RemoteOpenOpts, relocate: { key: string; fn: RelocateFn } | null): TilesLayer & { thread: "worker" };
  /** the camera and the ghost groups, once per frame the page draws */
  flush(camera: any, w: number, h: number, dpr: number, ceilingMb: number, opacity: number): void;
  dispose(): void;
  /** MICRO-ME5 · the whole Space drawn by the worker: the page's scene changes (`space-mirror.ts`) */
  full: boolean;
  scene(f: MirrorFrame, transfer: Transferable[]): void;
  /** the page draws from now on: the worker keeps its tiles only */
  mirrorOff(why: string): void;
  /** MICRO-PT31 · the worker draws the whole Space again (a new mirror: the page's must be new too) */
  mirrorOn(why: string): void;
  /** MICRO-PT31 · the worker draws the whole Space now */
  mirroring(): boolean;
  /** the worker's WebGL extensions (KTX2's `detectSupport` on the page reads them) */
  exts(): Set<string>;
  /** what the worker drew in its last frame (the page's `renderer.info`) */
  info(): Extract<FromWorker, { t: "info" }> | null;
  /** the worker stopped (a failure): the page must draw */
  onFail(cb: (why: string) => void): void;
  /** the page's wheel or pointer is busy: the worker holds its uploads */
  input(ms: number): void;
  /** MICRO-ME5 · the scene's ONE cache of tiles, the worker's: its bytes and ceiling (the probes' `__spaceTilesKept`) */
  cacheState(): { bytes: number; maxBytes: number } | null;
  /** MICRO-PT29 · the camera the worker's tiles are drawn with in the frame the page is drawing now (its last
   *  word and its lag), for the page's own scene; null: the page's camera (no tiles, the worker silent, in step) */
  drawnCamera(): CamMsg | null;
  /** MICRO-PT29 · the frames the worker drew so far (its FPS, beside the page's) */
  draws(): number;
  /** the probe's: the worker's GPU, its last frames, the ghosts' weight */
  stats(): { gpu: string; failed: string | null; layers: number; ghostMeshes: number; ghostGeoms: number; ghostMB: number; sent: number; frames: { n: number; avg: number; max: number } | null };
}

const box3 = (THREE: any, a: number[] | null | undefined) => a ? new THREE.Box3(new THREE.Vector3(a[0], a[1], a[2]), new THREE.Vector3(a[3], a[4], a[5])) : null;

export function remoteTilesEngine(THREE: any, host: HTMLElement, o: { full?: boolean } = {}): RemoteEngine {
  const full = !!o.full;
  const canvas = document.createElement("canvas");
  canvas.className = "scn-tiles-canvas";
  canvas.setAttribute("aria-hidden", "true");
  host.classList.add("scn-tiles-worker");
  host.prepend(canvas);
  const dpr0 = Math.min(globalThis.devicePixelRatio || 1, 2);
  const w0 = Math.max(1, host.clientWidth), h0 = Math.max(1, host.clientHeight);
  let worker: Worker | null = null;
  let failed: string | null = null, gpu = "";
  let sent = 0, lastFrames: RemoteSnap["frameMs"] = null;
  let exts = new Set<string>(), lastInfo: Extract<FromWorker, { t: "info" }> | null = null, mirrorOn = full;
  const failCbs: Array<(why: string) => void> = [];
  const post = (m: ToWorker, tr: Transferable[] = []) => { if (worker && !failed) worker.postMessage(m, tr); };
  const facades = new Map<number, ReturnType<typeof makeLayer>>();
  // the scene's ONE cache, as the governor sees it (`governTiles` counts a cache once)
  let refusedAcc = 0;
  const cacheStub = { __emGuard: { usedBytes: () => [...facades.values()].reduce((a, f) => Math.max(a, f.snap()?.guard?.used ?? f.snap()?.status.bytes ?? 0), 0),
    takeRefusals: () => { const r = refusedAcc; refusedAcc = 0; return r; }, stats: () => null } };
  const ghostMats = new Map<number, any>();
  const ghostMat = (side: number) => {
    let m = ghostMats.get(side);
    if (!m) { m = new THREE.MeshBasicMaterial({ colorWrite: false, side }); m.userData.ghost = true; ghostMats.set(side, m); }
    return m;
  };
  // MICRO-PT138 · a cloud's ghost: points in the depth, points under the ray
  const ghostPointMats = new Map<string, any>();
  const ghostPointMat = (p: { size: number; attenuate: boolean }) => {
    const k = `${p.size}|${p.attenuate}`;
    let m = ghostPointMats.get(k);
    if (!m) { m = new THREE.PointsMaterial({ colorWrite: false, size: p.size, sizeAttenuation: p.attenuate }); m.userData.ghost = true; ghostPointMats.set(k, m); }
    return m;
  };
  const geoms = new Map<number, any>();
  let ghostBytes = 0;
  const fail = (why: string) => {
    if (failed) return;
    failed = pageFailed = why;
    try { localStorage.setItem(THREAD_RESULT_LS, JSON.stringify({ ok: false, why, at: new Date().toISOString() })); } catch { /* full */ }
    for (const f of facades.values()) f.failNow(why);
    // the page draws from now on: the worker's canvas leaves the Space
    try { worker?.terminate(); } catch { /* gone */ }
    canvas.remove();
    host.classList.remove("scn-tiles-worker");
    resolveReady(false);
    for (const cb of failCbs) { try { cb(why); } catch { /* the caller's */ } }
  };
  let resolveReady!: (ok: boolean) => void;
  const ready = new Promise<boolean>((res) => { resolveReady = res; });
  const tmo = setTimeout(() => fail("timeout"), 15000);
  ready.then(() => clearTimeout(tmo));
  void (async () => {
   try {
    const off = canvas.transferControlToOffscreen();
    worker = await spaceWorker();
    if (failed) { worker.terminate(); return; }
    worker.onerror = (e) => fail(`worker: ${e.message || "error"}`);
    worker.onmessage = (ev: MessageEvent<FromWorker>) => onMessage(ev.data);
    const ls: Array<[string, string]> = [];
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k?.startsWith("emstudio.footprint.")) ls.push([k, localStorage.getItem(k) ?? ""]); } } catch { /* none */ }
    worker.postMessage({ t: "init", canvas: off, baseURI: document.baseURI, w: w0, h: h0, dpr: dpr0, ls,
      ghosts: (globalThis as { __EM_TILES_GHOST__?: boolean }).__EM_TILES_GHOST__ !== false, full,
      tune: (globalThis as { __EM_UPLOAD_TUNE__?: { stripPx?: number; budgetMs?: number } }).__EM_UPLOAD_TUNE__ ?? undefined } satisfies ToWorker, [off]);
   } catch (e) { fail(String((e as Error)?.message ?? e)); }
  })();

  const rpcWait = new Map<number, (v: any) => void>();
  let rpcN = 1;
  // MICRO-PT29 (E.D., 9 Dec 2026: the proxy «scivola» on the relief while the view turns) · the page draws its scene
  // at once, the worker its tiles at its next frame: measured, the tiles one frame late at 60 FPS, more when the worker
  // is slower. The cameras sent are kept by number; the worker says which one each frame of its was drawn with, and
  // the page draws its scene with the camera the worker is drawing in that same frame
  let camSeq = 0, drawnSeq = 0, drawnAt = 0, workerDraws = 0;
  const camRing = new Map<number, CamMsg>();
  const lags: number[] = [];
  const call = (id: number, m: string, args: any[] = [], wantReply = false): Promise<any> | void => {
    if (!wantReply) { post({ t: "call", id, m, args }); return; }
    return new Promise((res) => {
      if (failed) { res(null); return; }
      const n = rpcN++;
      rpcWait.set(n, res);
      post({ t: "call", id, m, args, n });
    });
  };

  function onMessage(m: FromWorker): void {
    switch (m.t) {
      case "ready":
        if (m.ok) {
          gpu = m.gpu;
          exts = new Set(m.exts ?? []);
          try { localStorage.setItem(THREAD_RESULT_LS, JSON.stringify({ ok: true, gpu: m.gpu, at: new Date().toISOString() })); } catch { /* full */ }
          resolveReady(true);
        } else fail(m.why);
        return;
      case "frame": {
        for (const a of m.adds) addGeom(a);
        const f = facades.get(m.id);
        if (f) f.apply(m.shows, m.hides, m.snap);
        if (m.snap) { refusedAcc += m.snap.guard?.refused ?? 0; lastFrames = m.snap.frameMs ?? lastFrames; }
        // MICRO-ME5 · what the worker fetched, beside the page's Resource Timing (the probes', capped)
        if (m.snap?.fetched?.length) {
          const all = ((globalThis as { __EM_WORKER_FETCHED__?: string[] }).__EM_WORKER_FETCHED__ ??= []);
          if (all.length < 20000) all.push(...m.snap.fetched.slice(0, 20000 - all.length));
        }
        return;
      }
      case "drop":
        for (const gid of m.gids) { const g = geoms.get(gid); if (g) { ghostBytes -= g.userData.bytes ?? 0; g.dispose(); geoms.delete(gid); } }
        for (const f of facades.values()) f.dropped(m.gids);
        return;
      case "changed": facades.get(m.id)?.changed(); return;
      case "rpc": {
        const f = facades.get(m.id);
        const fn = f?.relocFn();
        const done = (value: any) => post({ t: "reply", n: m.n, value });
        if (!fn) { done({ ok: false, error: "no frame" }); return; }
        fn(m.args[0]).then(done, (e) => done({ ok: false, error: String(e?.message ?? e) }));
        return;
      }
      case "reply": { const r = rpcWait.get(m.n); rpcWait.delete(m.n); r?.(m.value); return; }
      case "ls": try { localStorage.setItem(m.k, m.v); } catch { /* full */ } return;
      case "error": console.warn("[space-tiles-worker]", m.why); return;
      case "info": lastInfo = m; return;
      case "drawn": {
        workerDraws = m.draws;
        if (m.seq !== drawnSeq) {
          drawnSeq = m.seq; drawnAt = performance.now();
          // how many cameras the page had sent beyond it when the word came: the last eight, their largest
          lags.push(Math.max(0, Math.min(4, camSeq - m.seq)));
          if (lags.length > 8) lags.shift();
        }
        return;
      }
    }
  }

  function addGeom(a: GhostAdd): void {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(a.array, a.itemSize, a.normalized));
    if (a.index) g.setIndex(new THREE.BufferAttribute(a.index, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(a.sphere[0], a.sphere[1], a.sphere[2]), a.sphere[3]);
    g.boundingBox = box3(THREE, a.box);
    g.userData.side = a.side;
    g.userData.points = a.points;
    g.userData.bytes = a.array.byteLength + (a.index?.byteLength ?? 0);
    ghostBytes += g.userData.bytes;
    geoms.set(a.gid, g);
  }

  let nextId = 1;
  function makeLayer(id: number, url: string, opts: RemoteOpenOpts, reloc: { key: string; fn: RelocateFn } | null) {
    const object = new THREE.Group();
    object.name = "tiles-ghost";
    object.userData.remoteTiles = id;
    const ghosts = new Map<number, any>();
    const focusCache = new Map<number, any>();
    let snap: RemoteSnap | null = null;
    let mode = opts.mode ?? "auto";
    let errChoice: ErrorChoice = opts.errorChoice ?? "auto";
    let relocFnNow: RelocateFn | null = reloc?.fn ?? null;
    let relocKey = reloc?.key ?? "";
    let pending = false, failedHere: string | null = null, rootWas = false;
    /** «Annota superficie» asks the focus and reads its state at once: until the
     *  worker's status answers THIS focus, the leaves are said to be on their way */
    let focusSeq = 0, focusOn = false;
    const listeners: Array<() => void> = [];
    const fire = () => { for (const cb of listeners.slice()) { try { cb(); } catch { /* a listener's own */ } } };
    let refusals = 0;
    const meshFor = (s: GhostShow, into: Map<number, any>): any => {
      const geom = geoms.get(s.gid);
      if (!geom) return null;
      let mesh = into.get(s.mid);
      if (!mesh) {
        mesh = geom.userData.points ? new THREE.Points(geom, ghostPointMat(geom.userData.points)) : new THREE.Mesh(geom, ghostMat(geom.userData.side ?? 0));
        mesh.matrixAutoUpdate = false;
        mesh.renderOrder = -10;
        mesh.userData.ghostMid = s.mid;
        into.set(s.mid, mesh);
      } else if (mesh.geometry !== geom) { mesh.geometry = geom; mesh.material = geom.userData.points ? ghostPointMat(geom.userData.points) : ghostMat(geom.userData.side ?? 0); }
      mesh.userData.gid = s.gid;
      mesh.matrix.fromArray(s.m);
      mesh.matrixWorldNeedsUpdate = true;
      return mesh;
    };
    const statusNow = (): TilesStatus => snap?.status ?? ({
      mode, level: null, depth: 0, loaded: 0, visible: 0, bytes: 0, missing: [], tileError: null,
      failed: failedHere, asked: 0, busy: !failedHere, maxBytes: 0, placed: "written", ge: null,
      textures: { reduced: 0, largest: 0, max: 0 }, error: { px: opts.errorTarget ?? 16, choice: errChoice, reason: "" },
      merge: { tiles: 0, before: 0, after: 0, ms: 0 },
    } as unknown as TilesStatus);
    const f = {
      snap: () => snap,
      relocFn: () => relocFnNow,
      changed: () => { pending = true; },
      failNow: (why: string) => { failedHere = `worker: ${why}`; if (snap) snap = { ...snap, status: { ...snap.status, failed: failedHere }, rootReady: false, busy: false }; fire(); },
      dropped: (gids: number[]) => {
        const gone = new Set(gids);
        for (const [mid, mesh] of ghosts) if (gone.has(mesh.userData.gid)) { mesh.removeFromParent(); ghosts.delete(mid); }
        for (const [mid, mesh] of focusCache) if (gone.has(mesh.userData.gid)) focusCache.delete(mid);
      },
      apply: (shows: GhostShow[], hides: number[], s?: RemoteSnap) => {
        for (const mid of hides) { const mesh = ghosts.get(mid); if (mesh) { mesh.removeFromParent(); ghosts.delete(mid); } }
        for (const sh of shows) { const mesh = meshFor(sh, ghosts); if (mesh && mesh.parent !== object) object.add(mesh); }
        if (s) {
          snap = s;
          mode = s.mode; errChoice = s.errorChoice;
          refusals += s.refusals;
          // the tiles' own frame (a relocation) on the ghost group; else the page's pose rules
          if (s.group) { object.matrixAutoUpdate = false; object.matrix.fromArray(s.group); object.matrixWorldNeedsUpdate = true; }
          else if (!object.matrixAutoUpdate) { object.matrixAutoUpdate = true; object.matrix.decompose(object.position, object.quaternion, object.scale); }
          if (pending || s.rootReady !== rootWas) { pending = false; rootWas = s.rootReady; fire(); }
        }
      },
      frame: (): LayerFrame | null => {
        if (!object.parent) return null;
        let vis = true;
        for (let q = object; q; q = q.parent) if (q.visible === false) { vis = false; break; }
        object.parent.updateWorldMatrix(true, false);
        if (object.matrixAutoUpdate) object.updateMatrix();
        // MICRO-ME5 · the tiles' own frame is the worker's (as written or relocated): the page sends only the parent's
        return { id, parent: Array.from(object.parent.matrixWorld.elements), local: null, visible: vis, opacity: 1 };
      },
      layer: null as unknown as TilesLayer & { thread: "worker" },
    };
    const layer: TilesLayer & { thread: "worker" } = {
      thread: "worker",
      object,
      update() { /* the camera goes with the page's frame (`flush`) */ },
      setMode(m) { mode = m; call(id, "setMode", [m]); },
      mode: () => mode,
      refineAt(hit: any) {
        const mid = hit?.userData?.ghostMid;
        if (mid == null) return "none";
        call(id, "refineAt", [mid]);
        // the worker's answer comes later: a click on a tile asks it to refine
        return "refined";
      },
      coarsen() { call(id, "coarsen"); return (snap?.status.asked ?? 0) > 0; },
      status: statusNow,
      bounds: () => box3(THREE, snap?.bounds),
      rootBox: () => box3(THREE, snap?.rootBox),
      resize() { /* the size goes with the page's frame */ },
      setCamera() { /* the camera goes with the page's frame */ },
      onChange(cb) { listeners.push(cb); return () => { const i = listeners.indexOf(cb); if (i >= 0) listeners.splice(i, 1); }; },
      busy: () => !failedHere && (snap ? snap.busy : true),
      dispose() {
        listeners.length = 0;
        post({ t: "close", id });
        for (const mesh of ghosts.values()) mesh.removeFromParent();
        ghosts.clear(); focusCache.clear();
        object.removeFromParent();
        facades.delete(id);
      },
      rest() { post({ t: "rest", id }); object.removeFromParent(); },
      cache: () => cacheStub,
      loadedFiles: () => snap?.loadedFiles.slice() ?? [],
      centreOf(uri) { const b = box3(THREE, snap?.tileBoxes[uri]); return b ? b.getCenter(new THREE.Vector3()) : null; },
      contentBox: () => box3(THREE, snap?.contentBox),
      boxOf: (uri) => box3(THREE, snap?.tileBoxes[uri]),
      rootReady: () => !failedHere && !!snap?.rootReady,
      asking: () => snap?.asking.slice() ?? [],
      leaves: () => (call(id, "leaves", [], true) as Promise<any>),
      relocate(key, fn) {
        const k = fn ? key : "";
        if (k === relocKey && fn === relocFnNow) return;
        relocKey = k; relocFnNow = fn;
        call(id, "relocate", [k, !!fn]);
      },
      relocated: () => snap?.relocated ?? (relocKey ? { key: relocKey, residual_max_m: null, error: "pending" } : null),
      up: () => snap?.up ?? null,
      setErrorScale(v) { call(id, "setErrorScale", [v]); },
      setSmooth(on) { call(id, "setSmooth", [!!on]); },   // MICRO-PT28 H · the worker's tiles
      setErrorChoice(v) { errChoice = v; call(id, "setErrorChoice", [v]); },
      errorChoice: () => errChoice,
      setAutoError(px, reason, info) { call(id, "setAutoError", [px, reason, info]); },
      takeRefusals() { const r = refusals; refusals = 0; return r; },
      drawCalls: () => snap?.drawCalls ?? 0,
      focus(box) {
        focusSeq++; focusOn = !!box;
        call(id, "focus", [box ? [box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z] : null, focusSeq]);
      },
      focusState: () => {
        if (!focusOn) return null;
        if (!snap || snap.focusSeq !== focusSeq) return { leaves: 0, loaded: 0, pending: 1, levelLoaded: -1, levelMax: -1 };
        return snap.focusState;
      },
      focusMeshes() {
        // the leaves under the focus, ghosts apart (not in the scene): their world matrix by hand
        const out: any[] = [];
        object.updateWorldMatrix(true, false);
        for (const s of (snap && snap.focusSeq === focusSeq ? snap.focusMeshes : null) ?? []) {
          const mesh = meshFor(s, focusCache);
          if (!mesh) continue;
          mesh.matrixWorld.multiplyMatrices(object.matrixWorld, mesh.matrix);
          out.push(mesh);
        }
        return out;
      },
      footprint: () => snap?.footprint ?? null,
      footprintState: () => snap?.footprintState ?? ({ state: "waiting", key: url } as any),
    };
    f.layer = layer;
    return f;
  }

  return {
    ready,
    failed: () => failed,
    open(url, opts, relocate) {
      const id = nextId++;
      const f = makeLayer(id, url, opts, relocate);
      facades.set(id, f);
      post({ t: "open", id, url: new URL(url, document.baseURI).href, opts, relocateKey: relocate ? relocate.key : null });
      if (failed) f.failNow(failed);
      return f.layer;
    },
    full,
    scene(f, transfer) { if (mirrorOn) post({ t: "scene", ...f }, transfer); },
    mirrorOff(why) { if (!mirrorOn) return; mirrorOn = false; post({ t: "mirrorOff", why }); },
    mirrorOn(why) { if (mirrorOn || !full || failed) return; mirrorOn = true; drawnAt = 0; lags.length = 0; post({ t: "mirrorOn", why }); },
    mirroring: () => mirrorOn,
    exts: () => exts,
    info: () => lastInfo,
    onFail(cb) { failCbs.push(cb); },
    input(ms) { post({ t: "input", ms }); },
    flush(camera, w, h, dpr, ceilingMb, opacity) {
      // MICRO-ME5 · drawing the whole Space, the worker needs the camera with no tileset too
      if (failed || (!facades.size && !mirrorOn)) return;
      const layers: LayerFrame[] = [];
      for (const f of facades.values()) { const fr = f.frame(); if (fr) { fr.opacity = opacity; layers.push(fr); } }
      camera.updateMatrixWorld();
      const ortho = !!camera.isOrthographicCamera;
      const cam: CamMsg = { ortho, mw: Array.from(camera.matrixWorld.elements), pm: Array.from(camera.projectionMatrix.elements),
        near: camera.near, far: camera.far, zoom: camera.zoom ?? 1,
        ...(ortho ? { left: camera.left, right: camera.right, top: camera.top, bottom: camera.bottom } : { fov: camera.fov, aspect: camera.aspect }) };
      camSeq++;
      camRing.set(camSeq, { ...cam, seq: camSeq });
      camRing.delete(camSeq - 16);
      post({ t: "frame", w, h, dpr, ceilingMb, layers, cam, seq: camSeq });
      sent++;
      // with the models faded, the ghosts hide nothing (as see-through tiles would not)
      for (const m of ghostMats.values()) { const dw = opacity >= 1; if (m.depthWrite !== dw) { m.depthWrite = dw; m.needsUpdate = true; } }
    },
    dispose() {
      for (const f of [...facades.values()]) f.layer.dispose();
      try { worker?.terminate(); } catch { /* gone */ }
      worker = null;
      for (const g of geoms.values()) g.dispose();
      geoms.clear();
      for (const m of ghostMats.values()) m.dispose();
      canvas.remove();
      host.classList.remove("scn-tiles-worker");
    },
    drawnCamera: () => {
      // the whole Space drawn there (nothing of the page's to keep in step), no tileset, or a worker silent for a
      // quarter of a second (at rest, hidden, failed): the page's camera
      if (failed || mirrorOn || !facades.size || !drawnAt || performance.now() - drawnAt > 250) return null;
      const want = syncTarget(camSeq, drawnSeq, lags);
      return want == null ? null : camRing.get(want) ?? null;
    },
    draws: () => workerDraws,
    cacheState: () => {
      let bytes = 0, maxBytes = 0, any = false;
      for (const f of facades.values()) { const sn = f.snap(); if (!sn) continue; any = true;
        bytes = Math.max(bytes, sn.guard?.used ?? sn.status.bytes ?? 0); maxBytes = Math.max(maxBytes, sn.status.maxBytes ?? 0); }
      return any ? { bytes, maxBytes } : null;
    },
    stats: () => {
      let meshes = 0;
      for (const f of facades.values()) meshes += f.layer.object.children.length;
      return { gpu, failed, layers: facades.size, ghostMeshes: meshes, ghostGeoms: geoms.size, ghostMB: +(ghostBytes / 1048576).toFixed(1), sent, frames: lastFrames };
    },
  };
}
