// MICRO-ME2 (E.D., 1 Dec 2026) · a tile's textures sent to the GPU in small
// pieces, a few ms per frame, before the tile is shown.
//
//   node scripts/check-tile-upload.mjs
//
// `tile-gpu-upload.ts` with three's real Texture/ExternalTexture and a WebGL2
// context that only records (each call costs the ms we say): the strips (the
// rows for a picture's size), a strip picture made into an ExternalTexture of
// ours (storage once, one strip per step, mipmaps at the end, its bytes for
// 3d-tiles-renderer), the budget per frame (at least one step, never past
// BUDGET_MS but for that one), a small texture through `initTexture`, two
// textures of one picture sharing one GPU texture, a texture disposed before
// its turn (nothing sent; its GL texture deleted), the hidden page's timer;
// and the worker side's choices (`tile-image-side.ts`: workers per machine).
// In the browser: `scripts/me2.mjs` of the MICRO-ME2 report (Basilica).
import * as esbuild from "esbuild";
import assert from "node:assert/strict";

const SRC = new URL("../src/", import.meta.url).pathname;
const load = async (what) => {
  const b = await esbuild.build({ stdin: { contents: what, resolveDir: SRC, loader: "ts" },
    bundle: true, format: "esm", write: false, logLevel: "silent",
    // the worker import of tile-image-side.ts: a stand-in (no Worker in node)
    plugins: [{ name: "worker", setup(bb) { bb.onResolve({ filter: /\?worker/ }, () => ({ path: "w", namespace: "w" }));
      bb.onLoad({ filter: /.*/, namespace: "w" }, () => ({ contents: "export default class {}", loader: "js" })); } }] });
  return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
};
const U = await load(`export * from "./tile-gpu-upload";`);
const S = await load(`export { workerCount, sideFor, imageSize } from "./tile-image-side";`);
const THREE = await import(new URL("../node_modules/three/build/three.module.js", import.meta.url).href);
let n = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, `${m} — got ${JSON.stringify(a)}`); n++; };
const ok = (c, m) => { assert.ok(c, m); n++; };

// a clock we move, frames we run, timers we hold
let clock = 0;
performance.now = () => clock;
let frames = [];
globalThis.requestAnimationFrame = (cb) => { frames.push(cb); return frames.length; };
let timers = [];
globalThis.setTimeout = (cb) => { timers.push(cb); return timers.length; };
const frame = () => { const f = frames; frames = []; for (const cb of f) cb(clock); };
const settle = () => new Promise((r) => setImmediate(r));

/** a WebGL2 context that records; `cost` ms per call kind */
const cost = { texSubImage2D: 4, texStorage2D: 0.5, generateMipmap: 0.2 };
const fakeGL = () => {
  const calls = []; let ids = 0; const live = new Set();
  const gl = new Proxy({ TEXTURE_2D: 0xde1, RGBA8: 0x8058, SRGB8_ALPHA8: 0x8c43, RGBA: 0x1908, UNSIGNED_BYTE: 0x1401,
    LINEAR: 0x2601, NEAREST: 0x2600, LINEAR_MIPMAP_LINEAR: 0x2703, REPEAT: 0x2901, CLAMP_TO_EDGE: 0x812f, MIRRORED_REPEAT: 0x8370 }, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === "createTexture") return () => { const x = { id: ++ids }; live.add(x); calls.push(["createTexture"]); return x; };
      if (k === "deleteTexture") return (x) => { live.delete(x); calls.push(["deleteTexture", x?.id]); };
      return (...a) => { calls.push([k, ...a.map((v) => (v && typeof v === "object" && "rowsOf" in v ? `strip${v.rowsOf}` : v))]); clock += cost[k] ?? 0; };
    } });
  return { gl, calls, live };
};
const fakeRenderer = () => {
  const g = fakeGL(); const inits = [];
  return { g, inits, getContext: () => g.gl, state: { bindTexture: () => {} }, extensions: { get: () => null },
    capabilities: { getMaxAnisotropy: () => 1 }, initTexture: (t) => { inits.push(t); clock += 3; } };
};
const strip = (w, rows, i) => ({ width: w, height: rows, rowsOf: i, closed: false, close() { this.closed = true; } });
const stripsFor = (w, h) => { const r = U.stripRows(w, h); const out = []; for (let y = 0, i = 0; y < h; y += r, i++) out.push(strip(w, Math.min(r, h - y), i)); return { r, out }; };
const meshWith = (maps) => { const sc = new THREE.Scene(); for (const m of maps) sc.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ map: m }))); return sc; };

// the strips: over 2 M pixels, about 1 M pixels each
eq([U.stripRows(1024, 1024), U.stripRows(2048, 2048), U.stripRows(4096, 4096), U.stripRows(2048, 1024), U.stripRows(1448, 1448)],
  [0, 512, 256, 0, 0], "1024² whole; 2048² in strips of 512 rows; 4096² of 256; 2048 × 1024 (2 M) whole; 1448² whole");
eq(U.stripRows(8192, 1024), 128, "a RealityScan strip atlas 8192 × 1024 (8 M): 128 rows a strip");

// a 2048² strip picture: storage, 4 strips, mipmaps — an ExternalTexture with its bytes
{
  clock = 0; frames = []; timers = [];
  const R = fakeRenderer(); const up = U.uploaderFor(R);
  const { r, out } = stripsFor(2048, 2048);
  const t = new THREE.Texture(U.stripImage(2048, 2048, r, out));
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.ClampToEdgeWrapping; t.flipY = false; t.name = "atlas";
  const scene = meshWith([t]);
  let done = false; const p = up.upload(scene, THREE).then(() => { done = true; });
  const m = scene.children[0].material;
  ok(m.map.isExternalTexture && m.map !== t, "the material's map is swapped for an ExternalTexture at once (before the tile is shown)");
  eq([m.map.name, m.map.colorSpace, m.map.flipY, m.map.wrapS, m.map.image.width, m.map.image.height], ["atlas", THREE.SRGBColorSpace, false, THREE.ClampToEdgeWrapping, 2048, 2048],
    "it keeps the original's name, colour space, flipY, wrapping and size");
  eq(m.map.userData.byteLength, Math.round(2048 * 2048 * 4 * 4 / 3), "its bytes for 3d-tiles-renderer: RGBA with mipmaps (21 MB)");
  ok(R.g.calls.length === 0 && !done, "nothing is sent outside a frame");
  // frame 1: alloc (0.5 ms) + strip 0 (4) + strip 1 (4) → 8.5 ≥ 6: stop
  frame(); await settle();
  eq(R.g.calls.filter((c) => c[0] === "texSubImage2D").length, 2, "frame 1: the storage and two strips, then the budget (6 ms) is spent");
  const st = R.g.calls.find((c) => c[0] === "texStorage2D");
  eq([st[2], st[3], st[4], st[5]], [12, R.g.gl.SRGB8_ALPHA8, 2048, 2048], "storage once: 12 levels, sRGB, 2048²");
  ok(!done && frames.length === 1, "the tile still waits; the next frame is asked");
  frame(); await settle();
  frame(); await settle();
  ok(done, "frame 2 sends the last strips and the mipmaps: the tile is ready");
  const subs = R.g.calls.filter((c) => c[0] === "texSubImage2D");
  eq(subs.map((c) => c[4]), [0, 512, 1024, 1536], "the strips at their rows");
  ok(R.g.calls.at(-1)[0] === "generateMipmap", "the mipmaps after the last strip");
  ok(out.every((s) => s.closed), "every strip's bitmap closed once sent");
  eq([up.stats.striped, up.stats.strips, up.stats.whole, up.stats.pending], [1, 4, 0, 0], "the counters");
  ok(up.stats.frameMax <= 6 + 4, "no frame went past the budget by more than one step");
  m.map.dispose();
  ok(R.g.calls.at(-1)[0] === "deleteTexture" && R.g.live.size === 0, "disposed (the tile unloaded): our GL texture is deleted");
  await p;
}

// a small texture: one step, initTexture; at least one step per frame even over budget
{
  clock = 0; frames = []; timers = [];
  const R = fakeRenderer(); const up = U.uploaderFor(R);
  const a = new THREE.Texture({ width: 1024, height: 1024 }), b = new THREE.Texture({ width: 1024, height: 1024 });
  const scene = meshWith([a, b]);
  let done = false; up.upload(scene, THREE).then(() => { done = true; });
  cost.texSubImage2D = 4;
  frame(); await settle();
  eq(R.inits.length, 2, "two 1024² textures (3 ms each) in one frame (6 ms)");
  ok(done && scene.children[0].material.map === a, "ready; a small texture stays three's own");
  // a single step over the budget still runs (the queue moves)
  const big = U.stripImage(4096, 4096, 256, stripsFor(4096, 4096).out);
  cost.texSubImage2D = 9;
  up.upload(meshWith([new THREE.Texture(big)]), THREE);
  frame(); await settle();
  eq(R.g.calls.filter((c) => c[0] === "texSubImage2D").length, 1, "a 9 ms strip: one per frame, never none");
  for (let i = 0; i < 20; i++) { frame(); await settle(); }
  eq(up.stats.strips, 16, "4096² in 16 strips over 16 frames");
  cost.texSubImage2D = 4;
}

// two textures of one picture share one GPU texture; a texture disposed before its turn sends nothing
{
  clock = 0; frames = []; timers = [];
  const R = fakeRenderer(); const up = U.uploaderFor(R);
  const img = U.stripImage(2048, 2048, 512, stripsFor(2048, 2048).out);
  const t1 = new THREE.Texture(img), t2 = t1.clone();
  const scene = meshWith([t1, t2]);
  up.upload(scene, THREE);
  const [m1, m2] = scene.children.map((c) => c.material.map);
  ok(m1 === m2 && m1.isExternalTexture, "one ExternalTexture for the two clones of one picture");
  m1.dispose();
  for (let i = 0; i < 6; i++) { frame(); await settle(); }
  eq(R.g.calls.filter((c) => c[0] === "texSubImage2D").length, 0, "disposed before its turn: no strip sent");
  ok(img.strips.length === 0, "…and its bitmaps closed");
}

// the hidden page: no frames, the timer moves the queue
{
  clock = 0; frames = []; timers = [];
  const R = fakeRenderer(); const up = U.uploaderFor(R);
  let done = false; up.upload(meshWith([new THREE.Texture({ width: 512, height: 512 })]), THREE).then(() => { done = true; });
  frames = []; // the page is hidden: the frame never comes
  clock += 300; for (const cb of timers.splice(0)) cb(); await settle();
  ok(done, "hidden: after 250 ms the timer sends the step");
}

// the worker side: how many workers; the side kept
eq([S.workerCount(4), S.workerCount(8), S.workerCount(16), S.workerCount(2)], [1, 2, 2, 1], "workers: 2 from 8 threads, else 1 (an 8K JPEG decoded whole holds 256 MB)");
eq(S.sideFor(8192, 8192, 2048), { w: 2048, h: 2048 }, "8192² at 2048");
eq(S.sideFor(8192, 1024, 2048), { w: 5793, h: 724 }, "a strip atlas keeps its aspect within 2048² texels");

console.log(`check-tile-upload: ${n} checks passed`);
