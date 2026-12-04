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
 *    canvas and everything goes to it from then on (a Proxy): the page draws,
 *    as in ME4, the worker keeps the tilesets it had.
 */
import { emptyMirrorFrame, type SceneMirror } from "./space-mirror";
import type { RemoteEngine } from "./tiles-remote";

export interface DrawState { thread: "worker" | "page"; why: string; since: number }

export interface SpaceRendererParts {
  renderer: any;
  /** the page draws from now on (once: the WebGL renderer made on the scene's canvas) */
  toPage(why: string): any;
  state(): DrawState;
}

export function spaceRenderer(THREE: any, remote: RemoteEngine | null, mirror: SceneMirror | null,
    refuse: () => string | null): SpaceRendererParts {
  const canvas = document.createElement("canvas");
  let gl: any = null;
  let dpr = 1, w = 1, h = 1;
  const state: DrawState = { thread: "worker", why: "worker", since: performance.now() };
  const toPage = (why: string): any => {
    if (gl) return gl;
    gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, logarithmicDepthBuffer: true });
    gl.setPixelRatio(dpr);
    gl.setSize(w, h);
    gl.localClippingEnabled = stub.localClippingEnabled;
    Object.assign(state, { thread: "page", why, since: performance.now() });
    remote?.mirrorOff(why);
    return gl;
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
      if (why) { toPage(why).render(scene, camera); return; }
      scene.updateMatrixWorld();
      if (camera.parent === null) camera.updateMatrixWorld();
      const r = mirror!.collect(scene);
      if (r.refused) { toPage(r.refused).render(scene, camera); return; }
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
  return { renderer, toPage, state: () => ({ ...state }) };
}
