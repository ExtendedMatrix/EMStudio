// MICRO-PF1 · tile-image-side.ts: a picture's size from its header (JPEG SOF,
// progressive too, PNG IHDR) and the reduced size (w·h ≤ side², aspect kept).
//   node scripts/check-tile-image-side.mjs
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
const SRC = new URL("../src/", import.meta.url).pathname;
// MICRO-PT125 · Vite's `?worker&inline` (the worker PF1 added) as check-tile-upload does: a constructor never called here
const worker = { name: "vite-worker", setup(bb) {
  bb.onResolve({ filter: /\?worker/ }, () => ({ path: "w", namespace: "vite-worker" }));
  bb.onLoad({ filter: /.*/, namespace: "vite-worker" }, () => ({ contents: "export default class W {}", loader: "js" })); } };
const b = await esbuild.build({ entryPoints: [`${SRC}tile-image-side.ts`], bundle: true, format: "esm", write: false, logLevel: "silent", plugins: [worker] });
const M = await import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
let n = 0;
const eq = (a, e, what) => { assert.deepEqual(a, e, what); n++; };
const seg = (m, body) => [0xff, m, ((body.length + 2) >> 8) & 255, (body.length + 2) & 255, ...body];
const sof = (m, w, h) => seg(m, [8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
const jpeg = (...segs) => new Uint8Array([0xff, 0xd8, ...segs.flat(), 0xff, 0xd9]);
// baseline 8192×4096 after APP0, DQT, a fill byte
eq(M.imageSize(jpeg(seg(0xe0, [0x4a, 0x46, 0x49, 0x46, 0]), seg(0xdb, new Array(65).fill(1)), [0xff], sof(0xc0, 8192, 4096))), { w: 8192, h: 4096 }, "baseline SOF0");
// progressive (SOF2) after a DHT (C4, not a frame header)
eq(M.imageSize(jpeg(seg(0xc4, new Array(20).fill(0)), sof(0xc2, 2048, 512))), { w: 2048, h: 512 }, "progressive SOF2 after DHT");
// no frame before the scan, not a JPEG, too short
eq(M.imageSize(jpeg(seg(0xda, [1, 2, 3]))), null, "scan before frame");
eq(M.imageSize(new Uint8Array([1, 2, 3, 4])), null, "not an image");
// PNG IHDR
const png = new Uint8Array(33); png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
new DataView(png.buffer).setUint32(16, 300); new DataView(png.buffer).setUint32(20, 7000);
eq(M.imageSize(png), { w: 300, h: 7000 }, "png");
// the reduced size: reduceTextures' rule
eq(M.sideFor(8192, 8192, 1024), { w: 1024, h: 1024 }, "8k square → 1024");
eq(M.sideFor(8192, 4096, 1024), { w: 1448, h: 724 }, "8k×4k → same pixels as 1024²");
eq(M.sideFor(1024, 1024, 1024), null, "fits");
eq(M.sideFor(512, 2048, 1024), null, "w·h = side²: fits");
eq(M.sideFor(100, 100, 0), null, "no side");
// where the plugin runs: Chromium yes, WebKit (Safari, WKWebView) no
const CH = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const WK = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const SF = WK + " Version/26.0 Safari/605.1.15";
globalThis.createImageBitmap ??= () => {};
eq(M.decodeAtSideSupported(CH), true, "Chrome");
eq(M.decodeAtSideSupported(CH + " Edg/140.0.0.0"), true, "Edge");
eq(M.decodeAtSideSupported(WK), false, "WKWebView (the desktop app)");
eq(M.decodeAtSideSupported(SF), false, "Safari");
console.log(`tile-image-side: ${n} checks passed`);
