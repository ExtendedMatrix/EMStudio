/**
 * MICRO-PF1 (30 Nov 2026) · a tile's pictures DECODED at the side the scene
 * allows, not decoded whole and reduced afterwards.
 *
 * The Basilica Iulia (RealityScan, 908 b3dm) carries JPEG textures of
 * 8192×8192 in every tile. `tiles3d.ts › reduceTextures` brought each one down
 * to the side allowed (1024–2048) — but only after three's loader had decoded
 * it whole: 64 M pixels per picture, then a second `createImageBitmap` to
 * resize it. Measured with Chrome's profiler, a close look at the Basilica
 * (40 tiles, 136 pictures) spent 4.5 s of the page's thread in
 * `createImageBitmap`, with frames of 800 ms.
 *
 * This glTF plugin answers `loadTexture` for a JPEG or PNG held in the glTF
 * (a bufferView) and without an extension of its own: it reads the picture's
 * size from its header (a few bytes), and asks `createImageBitmap(blob, {
 * resizeWidth, resizeHeight })` for the reduced bitmap at once — the decoder
 * works from the compressed bytes. The texture is then made by three's own
 * `loadTextureImage` (sampler, flipY, name, as for any other). Anything it
 * cannot do — no size in the header, a picture already small enough, an engine
 * without the resize options — goes the usual way, and `reduceTextures` still
 * catches what came whole.
 *
 * MICRO-ME2 (1 Dec 2026) · the decoding and the reduction moved into Web
 * Workers (`tile-image-worker.ts`): the picture's bytes go to a worker
 * (transferred), an ImageBitmap of the reduced size comes back (transferred),
 * cut in strips when the GPU will take it in pieces (`tile-gpu-upload.ts`).
 * The page's thread reads only the header. This is now the way for EVERY
 * engine, WebKit too: measured in a worker, WebKit decodes 160 pictures 8192²
 * at 2048² with the resize options without hanging (24 s, 1 worker; 13 s, 2),
 * while on the page it hung after ~110 (PF1). Where workers cannot do it (no
 * Worker, no createImageBitmap in a worker — Safari before 15) the old way
 * stays: Chromium on the page, the others three's own and `reduceTextures`.
 */

import { stripImage, stripRows } from "./tile-gpu-upload";
// the same way as the force layout's worker (main.ts): inline, a classic worker —
// no module worker needed (Firefox before 114), no file to serve beside the page
import TileImageWorker from "./tile-image-worker.ts?worker&inline";

/** width × height of a JPEG (its SOF marker) or a PNG (IHDR), null if unknown */
export function imageSize(b: Uint8Array): { w: number; h: number } | null {
  if (b.length >= 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const w = dv.getUint32(16), h = dv.getUint32(20);
    return w > 0 && h > 0 ? { w, h } : null;
  }
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    // fill bytes, standalone markers (RSTn, TEM)
    if (m === 0xff) { i++; continue; }
    if ((m >= 0xd0 && m <= 0xd7) || m === 0x01) { i += 2; continue; }
    const len = (b[i + 2] << 8) | b[i + 3];
    // SOF0–SOF15, not DHT (C4), JPG (C8), DAC (CC)
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      const h = (b[i + 5] << 8) | b[i + 6], w = (b[i + 7] << 8) | b[i + 8];
      return w > 0 && h > 0 ? { w, h } : null;
    }
    if (m === 0xda) return null; // the scan began before any frame header
    i += 2 + len;
  }
  return null;
}

/** the reduced size: w·h ≤ side² with the aspect kept (`reduceTextures`' rule), or null when it fits */
export function sideFor(w: number, h: number, side: number): { w: number; h: number } | null {
  if (!(side > 0) || !(w * h > side * side)) return null;
  const f = side / Math.sqrt(w * h);
  return { w: Math.max(1, Math.round(w * f)), h: Math.max(1, Math.round(h * f)) };
}

export interface ImageSideStats { reduced: number; largest: number; decodedReduced?: number }

/** an image loader three's `loadImageSource` drives like its ImageBitmapLoader */
function reducingLoader(side: () => number, stats: ImageSideStats) {
  return {
    isImageBitmapLoader: true,
    load(url: string, onLoad: (b: ImageBitmap) => void, _p?: unknown, onError?: (e: unknown) => void) {
      const base: ImageBitmapOptions = { premultiplyAlpha: "none", colorSpaceConversion: "none" };
      (async () => {
        const blob = await (await fetch(url)).blob();
        const head = new Uint8Array(await blob.slice(0, 1 << 16).arrayBuffer());
        const size = imageSize(head);
        const to = size ? sideFor(size.w, size.h, side()) : null;
        if (size) stats.largest = Math.max(stats.largest, size.w, size.h);
        if (to) {
          try {
            const bm = await createImageBitmap(blob, { ...base, resizeWidth: to.w, resizeHeight: to.h, resizeQuality: "high" });
            if (bm.width === to.w && bm.height === to.h) {
              stats.reduced++; stats.decodedReduced = (stats.decodedReduced ?? 0) + 1;
              return bm;
            }
            bm.close?.();
          } catch { /* the whole picture, below */ }
        }
        return createImageBitmap(blob, base);
      })().then(onLoad, (e) => onError?.(e));
    },
  };
}

export interface WorkerDecodeStats {
  /** pictures decoded in a worker; of these, reduced there; answered as strips */
  inWorker: number;
  stripped: number;
  /** the worker's ms, summed and the longest */
  workerMs: number;
  workerMax: number;
  /** "resize" | "canvas" | "whole" → count */
  how: Record<string, number>;
  /** the workers of the page and why there are none, if none */
  workers: number;
  off?: string;
}

/** the decoding workers of the page: 2 on a machine of 8 threads or more, else 1
 *  (a worker decoding an 8K JPEG whole, WebKit's way, holds 256 MB while it works) */
export const workerCount = (threads = typeof navigator !== "undefined" ? Number(navigator.hardwareConcurrency ?? 4) : 4): number =>
  threads >= 8 ? 2 : 1;

/** "resize" where the decoder reduces as it decodes (Chromium, Firefox), WebKit too
 *  in a worker (measured); the worker falls to the canvas when a resize is ignored */
export const decodeMode = (): "resize" | "canvas" =>
  (globalThis as { __EM_DECODE_MODE__?: "resize" | "canvas" }).__EM_DECODE_MODE__ ?? "resize";

interface Pending { resolve: (r: any) => void; reject: (e: unknown) => void }
interface Pool { decode(a: { buf: ArrayBuffer; type: string; w: number; h: number; rows: number }): Promise<any>; stats: WorkerDecodeStats }
let pool: Pool | null | undefined;

/** the page's pool, or null when workers cannot decode here (the old way, then) */
export function decodePool(): Pool | null {
  if (pool !== undefined) return pool;
  const stats: WorkerDecodeStats = { inWorker: 0, stripped: 0, workerMs: 0, workerMax: 0, how: {}, workers: 0 };
  if ((globalThis as { __EM_TILES_WORKER__?: boolean }).__EM_TILES_WORKER__ === false) { stats.off = "probe"; poolStats = stats; return (pool = null); }
  if (typeof Worker !== "function") { stats.off = "no-worker"; poolStats = stats; return (pool = null); }
  const workers: { w: Worker; busy: number }[] = [];
  const pending = new Map<number, Pending>();
  let id = 0;
  let broken: string | null = null;
  const fail = (why: string) => {
    broken = why; stats.off = why;
    for (const p of pending.values()) p.reject(new Error(why));
    pending.clear();
  };
  try {
    for (let i = 0; i < workerCount(); i++) {
      const w: Worker = new TileImageWorker();
      const slot = { w, busy: 0 };
      w.onmessage = (ev: MessageEvent<any>) => {
        const d = ev.data;
        if (d?.ready) { if (!d.bitmap) fail("no-bitmap-in-worker"); return; }
        const p = pending.get(d?.id);
        if (!p) return;
        pending.delete(d.id); slot.busy--;
        if (d.error) { p.reject(new Error(d.error)); return; }
        stats.inWorker++; stats.workerMs += d.ms ?? 0; stats.workerMax = Math.max(stats.workerMax, d.ms ?? 0);
        stats.how[d.how] = (stats.how[d.how] ?? 0) + 1;
        if (d.strips) stats.stripped++;
        p.resolve(d);
      };
      w.onerror = (e) => { e.preventDefault?.(); fail("worker-error"); };
      workers.push(slot);
    }
  } catch (e) {
    stats.off = "worker-refused"; poolStats = stats;
    for (const s of workers) s.w.terminate();
    return (pool = null);
  }
  stats.workers = workers.length;
  poolStats = stats;
  pool = {
    stats,
    decode(a) {
      if (broken) return Promise.reject(new Error(broken));
      const slot = workers.reduce((x, y) => (y.busy < x.busy ? y : x));
      const i = ++id;
      slot.busy++;
      return new Promise((resolve, reject) => {
        pending.set(i, { resolve, reject });
        slot.w.postMessage({ id: i, buf: a.buf, type: a.type, w: a.w, h: a.h, rows: a.rows, mode: decodeMode() }, [a.buf]);
      });
    },
  };
  return pool;
}
let poolStats: WorkerDecodeStats | null = null;
/** what the workers did (the probes, the Inspector's line) */
export const workerDecodeStats = (): WorkerDecodeStats | null => poolStats;

/** an image loader backed by the workers; `strips()` says whether the GPU side can
 *  take strips (WebGL2). A picture the workers refuse goes the old way (`fallback`). */
function workerLoader(P: Pool, side: () => number, stats: ImageSideStats, strips: () => boolean, fallback: { load: ReturnType<typeof reducingLoader>["load"] } | null) {
  return {
    isImageBitmapLoader: true,
    load(url: string, onLoad: (b: any) => void, p?: unknown, onError?: (e: unknown) => void) {
      (async () => {
        const buf = await (await fetch(url)).arrayBuffer();
        const head = new Uint8Array(buf, 0, Math.min(buf.byteLength, 1 << 16));
        const size = imageSize(head);
        const type = head[0] === 0x89 ? "image/png" : "image/jpeg";
        const to = size ? sideFor(size.w, size.h, side()) : null;
        if (size) stats.largest = Math.max(stats.largest, size.w, size.h);
        const fw = to?.w ?? size?.w ?? 0, fh = to?.h ?? size?.h ?? 0;
        const rows = strips() && fw > 0 ? stripRows(fw, fh) : 0;
        const r = await P.decode({ buf, type, w: to?.w ?? 0, h: to?.h ?? 0, rows });
        if (r.reduced) { stats.reduced++; stats.decodedReduced = (stats.decodedReduced ?? 0) + 1; }
        return r.strips ? stripImage(r.w, r.h, r.rows, r.strips) : r.bm;
      })().then(onLoad, (e) => {
        if (fallback) fallback.load(url, onLoad, p, onError);
        else onError?.(e);
      });
    },
  };
}

/** the picture whole, decoded on the page (a worker that broke, in WebKit) */
function wholeLoader() {
  return {
    isImageBitmapLoader: true,
    load(url: string, onLoad: (b: ImageBitmap) => void, _p?: unknown, onError?: (e: unknown) => void) {
      (async () => createImageBitmap(await (await fetch(url)).blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" }))()
        .then(onLoad, (e) => onError?.(e));
    },
  };
}

/** WebKit (Safari, and the desktop app's WKWebView) is left out: there
 *  `createImageBitmap(blob, {resizeWidth, resizeHeight})` decodes on the page's
 *  thread, and on the Basilica the page HUNG after ~110 pictures, with any
 *  resize quality and with two decodes at a time (measured, Playwright WebKit
 *  2272); without the plugin the same view completes. Chromium decodes a Blob
 *  off the page's thread. */
export function decodeAtSideSupported(ua = typeof navigator !== "undefined" ? navigator.userAgent : ""): boolean {
  if (typeof createImageBitmap !== "function") return false;
  return !(/AppleWebKit/.test(ua) && !/(Chrome|Chromium|CriOS|Edg)\//.test(ua));
}

/** The glTF plugin (GLTFLoader.register's callback). `side()` is read at each
 *  picture: the layer may know its side only after it is built. */
export function decodeAtSidePlugin(side: () => number, stats: ImageSideStats, strips: () => boolean = () => false) {
  return (parser: any) => {
    const P = decodePool();
    // the workers' fallback: Chromium reduces as it decodes on the page; elsewhere the
    // whole picture on the page, then `reduceTextures` (the way before MICRO-PF1)
    const onPage = decodeAtSideSupported() ? reducingLoader(side, stats) : wholeLoader();
    const loader = P ? workerLoader(P, side, stats, strips, onPage) : onPage;
    return {
      name: "EM_decode_at_side",
      loadTexture(textureIndex: number) {
        const json = parser.json;
        const tex = json.textures?.[textureIndex];
        // a texture with an extension (basisu, webp, avif) is its plugin's
        if (!tex || tex.source == null || (tex.extensions && Object.keys(tex.extensions).length)) return null;
        const src = json.images?.[tex.source];
        if (!src || src.bufferView == null || !/^image\/(jpeg|png)$/.test(String(src.mimeType ?? ""))) return null;
        if (!loader || typeof createImageBitmap !== "function" || !(side() > 0)) return null;
        return parser.loadTextureImage(textureIndex, tex.source, loader);
      },
    };
  };
}
