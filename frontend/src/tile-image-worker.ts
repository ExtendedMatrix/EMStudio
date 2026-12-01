/**
 * MICRO-ME2 (1 Dec 2026) · a tile's picture DECODED AND REDUCED away from the
 * page's thread.
 *
 * The page sends the picture's bytes (a JPEG or PNG, transferred) and the side
 * it may keep; this worker answers with an ImageBitmap of that size,
 * transferred back. The page's thread then only hands the bitmap to the GPU
 * (`tile-gpu-upload.ts`).
 *
 * Two ways, the page chooses (`tile-image-side.ts › decodeMode`):
 * - **resize**: `createImageBitmap(blob, { resizeWidth, resizeHeight })` — the
 *   decoder works from the compressed bytes at the reduced size (Chromium: a
 *   JPEG 8192² decoded at 2048² never holds 64 M pixels);
 * - **canvas**: the picture decoded whole, then drawn smaller on an
 *   OffscreenCanvas in halving steps (a single 4× step aliases). It is WebKit's
 *   way: there the resize options hang the decoder on 8K JPEGs (MICRO-PF1,
 *   measured on the page; measured again in a worker by MICRO-ME2).
 * A resize the engine ignores (a bitmap of the wrong size) falls to the canvas;
 * an engine without OffscreenCanvas answers the whole picture and the page
 * reduces it the old way (`tiles3d.ts › reduceTextures`).
 *
 * **Strips** (`rows` > 0): a picture over 2 M pixels is answered as horizontal
 * strips of about 1 M pixels each (2048 × 512, 4096 × 256), so that the page
 * can send it to the GPU one strip per frame (`tile-gpu-upload.ts`). Measured
 * in WebKit (the desktop app): one 4096² `texImage2D` takes 38–47 ms of the
 * page's thread, a 4096 × 256 strip 7–9 ms; a sub-rectangle of ONE big bitmap
 * (UNPACK_SKIP_ROWS) still costs 29 ms a strip — WebKit converts the whole
 * bitmap each time — so the strips are cut here, as bitmaps of their own.
 */

interface Ask { id: number; buf: ArrayBuffer; type: string; w: number; h: number; mode: "resize" | "canvas"; rows?: number }

const post = (m: unknown, transfer: Transferable[] = []) => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(m, transfer);

const base: ImageBitmapOptions = { premultiplyAlpha: "none", colorSpaceConversion: "none" };
const hasCanvas = typeof OffscreenCanvas === "function";

async function viaCanvas(src: ImageBitmap, w: number, h: number): Promise<ImageBitmap | null> {
  if (!hasCanvas) return null;
  let cur: ImageBitmap | OffscreenCanvas = src;
  let cw = src.width, ch = src.height;
  // halving steps while the picture is over twice the target, then the last step
  while (cw > 2 * w && ch > 2 * h) {
    const nw = Math.round(cw / 2), nh = Math.round(ch / 2);
    const c = new OffscreenCanvas(nw, nh);
    const g = c.getContext("2d");
    if (!g) return null;
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
    g.drawImage(cur, 0, 0, nw, nh);
    if (cur !== src) (cur as OffscreenCanvas).width = 0;
    cur = c; cw = nw; ch = nh;
  }
  const c = new OffscreenCanvas(w, h);
  const g = c.getContext("2d");
  if (!g) return null;
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
  g.drawImage(cur, 0, 0, w, h);
  if (cur !== src) (cur as OffscreenCanvas).width = 0;
  return c.transferToImageBitmap();
}

async function decode(a: Ask): Promise<{ bm: ImageBitmap; reduced: boolean; how: string }> {
  const blob = new Blob([a.buf], { type: a.type || "image/jpeg" });
  if (!(a.w > 0 && a.h > 0)) return { bm: await createImageBitmap(blob, base), reduced: false, how: "whole" };
  if (a.mode === "resize") {
    try {
      const bm = await createImageBitmap(blob, { ...base, resizeWidth: a.w, resizeHeight: a.h, resizeQuality: "high" });
      if (bm.width === a.w && bm.height === a.h) return { bm, reduced: true, how: "resize" };
      bm.close();
    } catch { /* the canvas, below */ }
  }
  const whole = await createImageBitmap(blob, base);
  const small = await viaCanvas(whole, a.w, a.h).catch(() => null);
  if (small) { whole.close(); return { bm: small, reduced: true, how: "canvas" }; }
  return { bm: whole, reduced: false, how: "whole" };
}

async function strips(bm: ImageBitmap, rows: number): Promise<ImageBitmap[]> {
  const out: ImageBitmap[] = [];
  for (let y = 0; y < bm.height; y += rows)
    out.push(await createImageBitmap(bm, 0, y, bm.width, Math.min(rows, bm.height - y), base));
  return out;
}

self.onmessage = async (ev: MessageEvent<Ask>) => {
  const a = ev.data;
  const t0 = performance.now();
  try {
    const r = await decode(a);
    const rows = Math.floor(Number(a.rows ?? 0));
    if (rows > 0 && rows < r.bm.height) {
      const w = r.bm.width, h = r.bm.height;
      const parts = await strips(r.bm, rows);
      r.bm.close();
      post({ id: a.id, strips: parts, rows, w, h, reduced: r.reduced, how: r.how, ms: performance.now() - t0 }, parts);
      return;
    }
    post({ id: a.id, bm: r.bm, reduced: r.reduced, how: r.how, ms: performance.now() - t0 }, [r.bm]);
  } catch (e) {
    post({ id: a.id, error: String((e as Error)?.message ?? e) });
  }
};

post({ ready: true, canvas: hasCanvas, bitmap: typeof createImageBitmap === "function" });
export {};
