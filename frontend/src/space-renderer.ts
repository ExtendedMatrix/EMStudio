/**
 * MICRO-ME5 · THE SPACE'S RENDERER, WHEREVER IT DRAWS.
 *
 * `scene3d.ts` was written around one `THREE.WebGLRenderer`: its canvas takes
 * the pointer and the keys, its `info` feeds the stats and the governor, its
 * size follows the host. With the whole Space drawn in its worker
 * (`space-mirror.ts`, `tiles-remote.ts`), the page must not open WebGL at all —
 * any command of the page waits in WebKit's one GPU process behind the
 * worker's uploads (ME4 §C). This is a renderer with the same face:
 *  · its canvas (`.scn-canvas`) is a plain one, never given a context while
 *    the worker draws: transparent, over the worker's, it takes the events as
 *    before (the gizmo, the tools, the navigation are the page's, unchanged);
 *  · `render(scene, camera)` sends the scene's changes to the worker;
 *  · `info` is the worker's last frame, `extensions` the worker's (KTX2's
 *    detectSupport on the page);
 *  · the first time something the mirror cannot carry is in the scene (a
 *    tileset the page draws, the splats, the globe, a material of its own), or
 *    the worker fails, `toPage(why)` makes the WebGLRenderer on that same
 *    canvas and everything goes to it (a Proxy): the page draws, as in ME4,
 *    the worker keeps the tilesets it had.
 *  · MICRO-PT31 (E.D., 11 Dec 2026: «accendo il globo → flippa; spengo il globo
 *    → flippa lo stesso») · the move is REVERSIBLE: when what made the page
 *    draw is gone (the globe off, no splats, no tileset of the page's),
 *    `toWorker()` hands the whole Space back to the worker — a NEW mirror on
 *    both sides (`mirrorOn`: the worker drops its own lights again), the
 *    page's WebGL let go (disposed, its context lost: the GPU process holds
 *    nothing of the page's) and the canvas plain and transparent again. One
 *    loop, one camera. A later `toPage` asks the lost context back
 *    (`restoreContext`, asynchronous): until it comes the worker keeps
 *    drawing the mirror as it is. What cannot come back (the worker failed,
 *    the mirror refused an object, a Space with no worker) stays on the page.
 */
import { createSceneMirror, emptyMirrorFrame, type SceneMirror } from "./space-mirror";
import type { RemoteEngine } from "./tiles-remote";

export interface DrawState {
  thread: "worker" | "page"; why: string; since: number;
  /** MICRO-PT31 · the hand-overs so far (page ← worker, worker ← page), the page's context asked back and not there yet */
  toPage: number; toWorker: number; restoring: boolean;
  /** MICRO-PT31 · why the page draws for good (no way back), else null */
  final: string | null;
}

/** MICRO-PT31 · the causes that end (the globe, splats, a tileset of the page's): the others keep the page drawing */
export const returnableWhy = (why: string): boolean => why === "the globe" || why === "Gaussian splats" || why.startsWith("tiles on the page");

export interface SpaceRendererParts {
  renderer: any;
  /** the page draws (the WebGL renderer made on the scene's canvas; null while a lost context comes back) */
  toPage(why: string): any;
  /** MICRO-PT31 · the worker draws the whole Space again (false: it cannot: no worker, failed, refused for good) */
  toWorker(why: string): boolean;
  /** the page's mirror now (a new one at each return to the worker) */
  mirror(): SceneMirror | null;
  state(): DrawState;
}

export function spaceRenderer(THREE: any, remote: RemoteEngine | null, mirror0: SceneMirror | null,
    refuse: () => string | null): SpaceRendererParts {
  const canvas = document.createElement("canvas");
  let gl: any = null;
  let mirror = mirror0;
  let dpr = 1, w = 1, h = 1;
  const state: DrawState = { thread: "worker", why: "worker", since: performance.now(), toPage: 0, toWorker: 0, restoring: false, final: null };
  /** MICRO-PT31 · the page's context once let go (WEBGL_lose_context), to ask it back */
  let lose: { restoreContext(): void } | null = null;
  let lost = false, pendingWhy: string | null = null;
  // a lost context can come back only if its loss was cancelled
  canvas.addEventListener("webglcontextlost", (e) => { if (lost) e.preventDefault(); });
  canvas.addEventListener("webglcontextrestored", () => {
    if (!lost) return;
    lost = false; state.restoring = false;
    const why = pendingWhy; pendingWhy = null;
    if (why) make(why);
  });
  const make = (why: string): any => {
    gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, logarithmicDepthBuffer: true });
    gl.setPixelRatio(dpr);
    gl.setSize(w, h);
    gl.localClippingEnabled = stub.localClippingEnabled;
    try { lose = gl.getContext().getExtension("WEBGL_lose_context"); } catch { lose = null; }
    Object.assign(state, { thread: "page", why, since: performance.now() });
    state.toPage++;
    if (!returnableWhy(why)) state.final ??= why;
    remote?.mirrorOff(why);
    return gl;
  };
  const toPage = (why: string): any => {
    if (gl) { if (!returnableWhy(why)) state.final ??= why; return gl; }
    if (lost) {
      // the context asked back: until it comes, the worker keeps the mirror (as it was)
      if (!pendingWhy) { pendingWhy = why; state.restoring = true; try { lose?.restoreContext(); } catch { /* not cancelled */ } }
      if (!returnableWhy(why)) state.final ??= why;
      return null;
    }
    return make(why);
  };
  const toWorker = (why: string): boolean => {
    if (!gl || !remote || remote.failed() || state.final || refuse()) return false;
    // the page's size and flags, as the page's renderer had them
    dpr = gl.getPixelRatio();
    const v = gl.getSize(new THREE.Vector2());
    w = v.x; h = v.y;
    stub.localClippingEnabled = gl.localClippingEnabled;
    // the canvas plain again: cleared (transparent over the worker's), the renderer and its context let go
    try { gl.setClearColor(0x000000, 0); gl.clear(true, true, true); } catch { /* lost already */ }
    lost = !!lose;
    try { gl.dispose(); } catch { /* gone */ }
    try { if (lose) gl.forceContextLoss(); } catch { lost = false; }
    gl = null;
    mirror?.dispose();
    mirror = createSceneMirror();
    remote.mirrorOn(why);
    Object.assign(state, { thread: "worker", why, since: performance.now() });
    state.toWorker++;
    return true;
  };
  const info = { render: { calls: 0, triangles: 0, points: 0, lines: 0, frame: 0 }, memory: { geometries: 0, textures: 0 }, programs: [] as unknown[],
    autoReset: true, reset() { /* the worker's */ } };
  const stub: Record<string, any> = {
    domElement: canvas,
    localClippingEnabled: false,
    setPixelRatio(v: number) { dpr = v; stub.setSize(w, h, false); },
    getPixelRatio: () => dpr,
    setSize(W: number, H: number, updateStyle = true) {
      w = W; h = H;
      canvas.width = Math.max(1, Math.floor(W * dpr)); canvas.height = Math.max(1, Math.floor(H * dpr));
      if (updateStyle) { canvas.style.width = `${W}px`; canvas.style.height = `${H}px`; }
    },
    getSize: (t: any) => t.set(w, h),
    getDrawingBufferSize: (t: any) => t.set(Math.floor(w * dpr), Math.floor(h * dpr)),
    info,
    extensions: { has: (n: string) => remote?.exts().has(n) ?? false, get: () => null },
    capabilities: { isWebGL2: true, getMaxAnisotropy: () => 16, maxTextureSize: 16384, logarithmicDepthBuffer: true },
    getContext: () => null,
    initTexture() { /* the worker uploads */ },
    compile() { /* the worker compiles */ },
    render(scene: any, camera: any) {
      const why = refuse();
      if (why) { toPage(why)?.render(scene, camera); return; }
      scene.updateMatrixWorld();
      if (camera.parent === null) camera.updateMatrixWorld();
      if (!mirror) return;
      const r = mirror.collect(scene);
      if (r.refused) { toPage(r.refused)?.render(scene, camera); return; }
      if (!emptyMirrorFrame(r.frame)) remote!.scene(r.frame, r.transfer);
      const i = remote!.info();
      if (i) {
        info.render.calls = i.calls; info.render.triangles = i.triangles; info.render.points = i.points; info.render.lines = i.lines;
        info.memory.geometries = i.geometries; info.memory.textures = i.textures;
        if (info.programs.length !== i.programs) info.programs = new Array(i.programs).fill(null);
      }
      info.render.frame++;
    },
    dispose() { /* nothing of the page's on the GPU */ },
  };
  if (!remote || !mirror) toPage("off");
  remote?.onFail((why) => toPage(`failed: ${why}`));
  const renderer = new Proxy(stub, {
    get(t, k) {
      if (gl) { const v = gl[k]; return typeof v === "function" ? v.bind(gl) : v; }
      return t[k as string];
    },
    set(t, k, v) { if (gl) gl[k] = v; else t[k as string] = v; return true; },
  });
  return { renderer, toPage, toWorker, mirror: () => mirror, state: () => ({ ...state }) };
}
