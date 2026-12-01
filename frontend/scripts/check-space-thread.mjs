// MICRO-ME4 (E.D., 1 Dec 2026) · the Space's tilesets in a thread of their own.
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

console.log(`check-space-thread: ${n} ok`);
