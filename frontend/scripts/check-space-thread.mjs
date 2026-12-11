// MICRO-ME4 (E.D., 1 Dec 2026) · the Space's tilesets in a thread of their own.
// MICRO-ME5 (4 Dec 2026) · …and the whole Space: the scene's mirror, the upload knobs, the web build's worker file.
//
//   node scripts/check-space-thread.mjs
//
// `tiles-remote-protocol.ts` (pure): which thread draws a tileset — the worker
// only when it is wanted, the page has the parts (Worker, OffscreenCanvas,
// transferControlToOffscreen), no worker failed on this page, and the tileset
// is one the worker can read alone (not a dropped folder, not the node's
// store, not Gaussian splats). And the worker's bundle: `space-tiles-worker.ts`
// must not drag the page's texts (`i18n.ts`) nor the viewer (`embed3d-native.ts`).
// In the browser: s3Dgraphy/.claude/wip/reports/2026-12-01-me4-thread/scripts
// (me4.mjs SPACE_THREAD=worker, quick.mjs, tools.mjs).
import * as esbuild from "esbuild";
import assert from "node:assert/strict";

const SRC = new URL("../src/", import.meta.url).pathname;
const load = async (what) => {
  const b = await esbuild.build({ stdin: { contents: what, resolveDir: SRC, loader: "ts" },
    bundle: true, format: "esm", write: false, logLevel: "silent" });
  return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
};
const P = await load(`export * from "./tiles-remote-protocol";`);
let n = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, `${m} — got ${JSON.stringify(a)}`); n++; };

const all = { worker: true, offscreen: true, transfer: true };
const base = { wanted: true, support: all, failed: null, source: false, nodeOwned: false, splats: false };
eq(P.tilesThread(base), { thread: "worker", why: "worker" }, "wanted, supported, a tileset of the bridge: the worker");
eq(P.tilesThread({ ...base, wanted: false }), { thread: "page", why: "off" }, "the switch off (the default): the page, as before");
for (const k of ["worker", "offscreen", "transfer"])
  eq(P.tilesThread({ ...base, support: { ...all, [k]: false } }).why, "unsupported", `no ${k}: the page draws (the automatic fallback)`);
eq(P.tilesThread({ ...base, failed: "webgl2: none in this worker" }).why, "failed", "a worker that failed on this page: the page, not tried again");
eq(P.tilesThread({ ...base, source: true }).why, "source", "a dropped folder (its reader is the page's): the page");
eq(P.tilesThread({ ...base, nodeOwned: true }).why, "node", "a file of the node's store (the bearer is the page's): the page");
eq(P.tilesThread({ ...base, splats: true }).why, "splats", "a tileset of Gaussian splats: the page");
eq(P.tilesThread({ ...base, wanted: false, failed: "x", source: true }).why, "off", "off says off first");

// MICRO-PT29 · the camera the page draws its scene with while the worker draws the tiles
eq(P.syncTarget(10, 9, [1, 1, 1]), 9, "the worker one frame late: the page draws the camera before its newest");
eq(P.syncTarget(10, 9, [0, 0]), null, "the worker in step: the page's own camera");
eq(P.syncTarget(10, 9, [0, 1, 0]), 9, "a jitter between 0 and 1: the larger (the tiles never behind the scene)");
eq(P.syncTarget(10, 6, [3, 2]), 7, "three late: three back");
eq(P.syncTarget(10, 9, [9]), 9, "never older than the camera the worker last drew");
eq(P.syncTarget(20, 5, [12]), 16, "a lag counted at most 4");
eq(P.syncTarget(10, 9, []), null, "no word yet: the page's own camera");
eq(P.syncTarget(1, 0, [1]), null, "no camera drawn yet: the page's own");

// what the page can tell without a worker
class Canvas {}
Canvas.prototype.transferControlToOffscreen = function () {};
eq(P.threadSupport({ Worker: function () {}, OffscreenCanvas: function () {}, HTMLCanvasElement: Canvas }), all, "a browser with the three parts");
eq(P.threadSupport({ Worker: function () {}, HTMLCanvasElement: class {} }), { worker: true, offscreen: false, transfer: false },
  "an old Safari (no OffscreenCanvas, no transfer)");
eq(P.threadSupport({}), { worker: false, offscreen: false, transfer: false }, "no browser at all (node)");

// the worker's bundle: tiles3d and its helpers, never the page's texts or the viewer
const ext = { name: "ext", setup(b) { b.onResolve({ filter: /\?|^three|^3d-tiles-renderer/ }, (a) => ({ path: a.path, external: true })); } };
const r = await esbuild.build({ entryPoints: [SRC + "space-tiles-worker.ts"], bundle: true, format: "esm", write: false,
  metafile: true, logLevel: "silent", plugins: [ext] });
const inputs = Object.keys(r.metafile.inputs).map((p) => p.replace(/^.*src\//, ""));
eq(["i18n.ts", "embed3d-native.ts", "main.ts", "scene3d.ts"].filter((f) => inputs.includes(f)), [],
  "the worker brings neither the texts nor the viewer nor the page");
eq(["tiles3d.ts", "three-engine.ts", "tile-image-side.ts", "tile-gpu-upload.ts", "tiles-cache-guard.ts"].every((f) => inputs.includes(f)), true,
  "…and does bring the tiles' own code (the same layer as the page's)");
const ref = await esbuild.build({ entryPoints: [SRC + "embed3d-native.ts"], bundle: true, format: "esm", write: false,
  metafile: true, logLevel: "silent", plugins: [ext] });
eq(Object.keys(ref.metafile.inputs).some((p) => p.endsWith("three-engine.ts")), true, "embed3d-native re-exports engine() from three-engine.ts");

// ── MICRO-ME5 · the whole Space in the worker: the scene's mirror (space-mirror.ts → space-mirror-apply.ts) ──
const THREE = await import("three");
const M = await load(`export * from "./space-mirror"; export * from "./space-mirror-apply"; export * from "./tile-gpu-upload";`);
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a60, 2.2));
const key = new THREE.DirectionalLight(0xffffff, 1.2); key.position.set(4, 8, 6); scene.add(key);
const box = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 3), new THREE.MeshLambertMaterial({ color: 0xd9822b, transparent: true, opacity: 0.5 }));
box.position.set(1, 2, 3); scene.add(box);
const grp = new THREE.Group(); grp.position.x = 10; scene.add(grp);
const line = new THREE.LineSegments(new THREE.EdgesGeometry(box.geometry), new THREE.LineBasicMaterial({ color: 0x7a3d00 })); grp.add(line);
const tex = new THREE.DataTexture(new Uint8Array([255, 0, 0, 255]), 1, 1); tex.needsUpdate = true;
const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex })); scene.add(plane);
const ghost = new THREE.Group(); ghost.userData.remoteTiles = 1; ghost.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial())); scene.add(ghost);
const mir = M.createSceneMirror(), app = M.createMirrorApply(THREE);
const step = () => { scene.updateMatrixWorld(); const mr = mir.collect(scene); if (!mr.refused) app.apply(mr.frame); return mr; };
let mr = step();
eq(mr.refused, null, "a scene of the Space (lights, a Lambert proxy, edges, a textured plane): nothing refused");
eq(app.count(), 5, "five objects in the worker (2 lights, the proxy, its edges, the plane); the ghosts of the worker's own tiles are not sent");
const wbox = app.root.children.find((o) => o.isMesh && o.geometry.attributes.position.count === box.geometry.attributes.position.count);
app.root.updateMatrixWorld(true);
eq(wbox.matrixWorld.elements.map((x) => +x.toFixed(6)), box.matrixWorld.elements.map((x) => +x.toFixed(6)), "the proxy's world matrix, as on the page");
eq([wbox.material.type, wbox.material.color.getHex(), wbox.material.opacity, wbox.material.transparent], ["MeshLambertMaterial", 0xd9822b, 0.5, true], "its material, type and values");
const wline = app.root.children.find((o) => o.isLineSegments);
app.root.updateMatrixWorld(true);
eq(+wline.matrixWorld.elements[12].toFixed(6), 10, "a child of a moved group carries the group's matrix (flat in the worker)");
eq(app.root.children.find((o) => o.isMesh && o.material.map)?.material.map.image.data[0], 255, "a data texture, its pixels copied");
mr = step();
eq([mr.frame.objs.length, mr.frame.mats.length, mr.frame.geoms.length], [0, 0, 0], "nothing changed: nothing sent");
box.material.color.set(0x00ff00); mr = step();
eq([mr.frame.mats.length, mr.frame.objs.length, wbox.material.color.getHex()], [1, 0, 0x00ff00], "a colour changed (no version): the material alone, again");
box.position.y = 5; mr = step();
eq([mr.frame.objs.length, mr.frame.geoms.length], [1, 0], "a proxy moved: its matrix alone");
grp.visible = false; mr = step();
eq(wline.visible, false, "a hidden group hides its children in the worker");
box.geometry.attributes.position.needsUpdate = true; mr = step();
eq(mr.frame.geoms.length, 1, "an attribute's version moved: the geometry sent again");
const g0 = plane.geometry; scene.remove(plane); g0.dispose(); mr = step();
eq([mr.frame.gone.length, mr.frame.dropGeoms.length, app.count()], [1, 1, 4], "an object removed and its geometry disposed: gone in the worker too");
const sh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.ShaderMaterial()); scene.add(sh); mr = step();
eq(mr.refused, "the material ShaderMaterial", "a shader of its own: refused by name (the page draws from then on)");
scene.remove(sh);
const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 2); scene.add(inst); mr = step();
eq(typeof mr.refused, "string", "an instanced mesh: refused");
scene.remove(inst);
eq(M.emptyMirrorFrame(step().frame), true, "back to a scene it carries: an empty frame, no message");

// step 4 · the GPU queue's knobs
eq(M.stripRows(4096, 4096), 256, "a 4096² picture in strips of 4096 × 256 (1 Mpx, ME2's default)");
M.uploadTune.stripPx = 1 << 19;
eq(M.stripRows(4096, 4096), 128, "…of 128 rows with 512 Kpx strips");
M.uploadTune.stripPx = 1 << 20;
const t0 = performance.now(); M.holdUploads(10000);
eq(M.uploadTune.holdUntil - t0 <= M.HOLD_MAX_MS + 5, true, "a hold never longer than HOLD_MAX_MS (the queue moves)");

// step 5 · the worker in the web build is a file beside the page (no static import of the inline one)
const rem = (await import("node:fs")).readFileSync(SRC + "tiles-remote.ts", "utf8");
eq(/^import [^\n]*space-tiles-worker\.ts\?worker&inline/m.test(rem), false, "the inline worker is imported only in the single file's arm");

// step 6 · on by default where measured (a Mac: the app, Safari, Chrome/Edge), off elsewhere; a choice wins
const UA = { app: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)",
  safari: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15",
  chrome: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36",
  firefox: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:148.0) Gecko/20100101 Firefox/148.0",
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36 Edg/146.0.0.0",
  linux: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko)" };
eq(Object.fromEntries(Object.entries(UA).map(([k, ua]) => [k, P.spaceThreadDefault({ userAgent: ua, maxTouchPoints: 0 })])),
  { app: true, safari: true, chrome: true, firefox: false, windows: false, linux: false }, "on by default on a Mac (app, Safari, Chrome), off on Firefox, Windows, Linux");
eq(P.spaceThreadDefault({ userAgent: UA.safari, maxTouchPoints: 5 }), false, "an iPad (it says Macintosh): off, not measured");
eq([P.spaceThreadWanted({}, true), P.spaceThreadWanted({ spaceWorker: false }, true), P.spaceThreadWanted({ spaceThread: "off" }, true),
  P.spaceThreadWanted({ spaceWorker: true }, false), P.spaceThreadWanted({ spaceThread: "on" }, false), P.spaceThreadWanted(null, false)],
  [true, true, false, true, true, false], "the default unless chosen: ME4's false (its default) is no choice, its true is; «off» stays off");

// MICRO-PT31 (E.D., 11 Dec 2026: «spengo il globo → flippa lo stesso») · the page's drawing is REVERSIBLE:
// the globe (or splats, a tileset of the page's) gone, the whole Space goes back to the worker — a new mirror on
// both sides, the page's WebGL let go (disposed, context lost); a later cause asks the context back (async).
{
  class Canvas extends EventTarget { constructor() { super(); this.width = 1; this.height = 1; this.style = {}; } }
  globalThis.document ??= { createElement: () => new Canvas() };
  const R = await load(`export * from "./space-renderer";`);
  const made = [];
  class FakeGL {
    constructor(o) { this.o = o; this.domElement = o.canvas; this.calls = []; this.localClippingEnabled = false; this.pr = 1; this.sz = [1, 1]; made.push(this);
      this.lose = { lost: 0, restored: 0, restoreContext: () => { this.lose.restored++; } }; }
    getContext() { return { getExtension: (n) => (n === "WEBGL_lose_context" ? this.lose : null) }; }
    setPixelRatio(v) { this.pr = v; } getPixelRatio() { return this.pr; }
    setSize(w, h) { this.sz = [w, h]; } getSize(t) { return t.set(...this.sz); }
    setClearColor() { this.calls.push("clearColor"); } clear() { this.calls.push("clear"); }
    dispose() { this.calls.push("dispose"); } forceContextLoss() { this.calls.push("lose"); this.lose.lost++; }
    render() { this.calls.push("render"); }
  }
  const T = { WebGLRenderer: FakeGL, Vector2: class { set(x, y) { this.x = x; this.y = y; return this; } } };
  const said = [];
  let failed = null;
  const remote = { mirrorOff: (w) => said.push("off:" + w), mirrorOn: (w) => said.push("on:" + w), failed: () => failed,
    scene: () => said.push("scene"), info: () => null, exts: () => new Set(), onFail: () => {} };
  let refusal = null;
  const d = R.spaceRenderer(T, remote, M.createSceneMirror(), () => refusal);
  const m0 = d.mirror();
  eq(d.state().thread, "worker", "PT31 · the Space starts in the worker");
  d.renderer.setPixelRatio(2); d.renderer.setSize(300, 200);
  const cv = d.renderer.domElement;
  const g1 = d.toPage("the globe");
  eq([d.state().thread, d.state().why, d.state().final, said.at(-1), g1.pr, g1.sz], ["page", "the globe", null, "off:the globe", 2, [300, 200]],
    "PT31 · the globe: the page draws (its size), the worker told, a cause that ends (not final)");
  d.renderer.setSize(320, 210);
  eq([g1.o.canvas === cv, d.renderer.domElement === cv], [true, true], "PT31 · one canvas: the page's renderer is made on the Space's own");
  eq(d.toWorker("the globe off"), true, "PT31 · the globe off: back to the worker");
  eq([d.state().thread, d.state().toPage, d.state().toWorker, said.at(-1), g1.calls.slice(-3)], ["worker", 1, 1, "on:the globe off", ["clear", "dispose", "lose"]],
    "PT31 · …the worker told (mirrorOn), the page's renderer cleared, disposed, its context lost");
  eq([d.mirror() !== m0, d.renderer.getSize({ set: (w, h) => [w, h] })], [true, [320, 210]], "PT31 · a NEW mirror (the worker's is new), the size the page had");
  // the stub draws again: the new mirror sends the whole scene
  const sc = new THREE.Scene(); sc.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()));
  d.renderer.render(sc, new THREE.PerspectiveCamera());
  eq(said.at(-1), "scene", "PT31 · back in the worker, the scene goes to it again");
  // a cause again: the lost context is asked back; meanwhile nothing of the page's draws
  const r2 = d.toPage("the globe");
  eq([r2, d.state().restoring, g1.lose.restored, d.state().thread, made.length], [null, true, 1, "worker", 1],
    "PT31 · the globe again: the context asked back (async), the worker keeps drawing meanwhile");
  d.renderer.domElement.dispatchEvent(new Event("webglcontextrestored"));
  eq([d.state().thread, d.state().restoring, made.length, d.state().toPage, said.at(-1)], ["page", false, 2, 2, "off:the globe"],
    "PT31 · the context back: a new renderer, the page draws");
  refusal = "Gaussian splats";
  eq(d.toWorker("x"), false, "PT31 · something only the page draws still there: no way back");
  refusal = null;
  d.toPage("failed: webgl2");
  eq([d.toWorker("x"), d.state().final], [false, "failed: webgl2"], "PT31 · a failure (or a refusal of the mirror) keeps the page for good");
  eq([R.returnableWhy("the globe"), R.returnableWhy("Gaussian splats"), R.returnableWhy("tiles on the page (source)"), R.returnableWhy("a ShaderMaterial"), R.returnableWhy("off")],
    [true, true, true, false, false], "PT31 · the causes that end, the ones that do not");
  const d2 = R.spaceRenderer(T, null, null, () => null);
  eq([d2.state().thread, d2.state().final, d2.toWorker("x")], ["page", "off", false], "PT31 · no worker: the page, for good");
  failed = "lost";
  const d3 = R.spaceRenderer(T, remote, M.createSceneMirror(), () => null);
  d3.toPage("the globe");
  eq(d3.toWorker("x"), false, "PT31 · a worker that failed: the page stays");
}
// the wiring: the globe off hands the Space back; the FPS line says who draws
{
  const sc3 = (await import("node:fs")).readFileSync(SRC + "scene3d.ts", "utf8");
  eq(/if \(!g\) pageLeaves\("the globe off"\)/.test(sc3), true, "PT31 · setGeo(null) asks the worker back");
  eq(/fpsEl\.dataset\.fpsDraw = th/.test(sc3), true, "PT31 · the FPS line carries who draws");
  const wk = (await import("node:fs")).readFileSync(SRC + "space-tiles-worker.ts", "utf8");
  eq(/case "mirrorOn":/.test(wk), true, "PT31 · the worker takes the mirror back");
}

console.log(`check-space-thread: ${n} ok`);
