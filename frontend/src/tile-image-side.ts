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
 */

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
export function decodeAtSidePlugin(side: () => number, stats: ImageSideStats) {
  return (parser: any) => {
    const loader = reducingLoader(side, stats);
    return {
      name: "EM_decode_at_side",
      loadTexture(textureIndex: number) {
        const json = parser.json;
        const tex = json.textures?.[textureIndex];
        // a texture with an extension (basisu, webp, avif) is its plugin's
        if (!tex || tex.source == null || (tex.extensions && Object.keys(tex.extensions).length)) return null;
        const src = json.images?.[tex.source];
        if (!src || src.bufferView == null || !/^image\/(jpeg|png)$/.test(String(src.mimeType ?? ""))) return null;
        if (typeof createImageBitmap !== "function" || !(side() > 0)) return null;
        return parser.loadTextureImage(textureIndex, tex.source, loader);
      },
    };
  };
}
