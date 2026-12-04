/**
 * MICRO-ME2 (1 Dec 2026) · a tile's textures sent to the GPU IN SMALL PIECES,
 * a few milliseconds per frame, BEFORE the tile is shown.
 *
 * three uploads a texture the first time a frame draws it: a tile that arrives
 * with three 2048² pictures cost that frame 30–40 ms of `texImage2D` in WebKit
 * (the desktop app), and a 4096² one 38–47 ms alone. Here the tile's
 * `processTileModel` (tiles3d.ts) waits for its textures to be on the GPU,
 * sent by a queue that spends at most `BUDGET_MS` per animation frame (always
 * at least one step, so the queue moves):
 * - a picture that came from the worker as **strips** (`StripImage`,
 *   tile-image-worker.ts) becomes a WebGL texture of our own — its storage
 *   allocated once (`texStorage2D`), one strip per step (`texSubImage2D`), the
 *   mipmaps at the end — handed to three as an `ExternalTexture` (three binds
 *   it and never uploads it; 3d-tiles-renderer counts its bytes from
 *   `userData.byteLength`). Its GL texture is deleted when three disposes it
 *   (the tile unloaded): three does not own it;
 * - any other texture (small, KTX2, an engine without strips) is one step:
 *   `renderer.initTexture`.
 * A frame of the page that has nothing to upload costs nothing: the pump runs
 * only while the queue has work. When the page is hidden (no animation frames)
 * a timer moves the queue, so a tile never waits for the tab to come back.
 */

/** a picture the worker cut in strips of `rows` rows (the last may be shorter) */
export interface StripImage {
  isStripImage: true;
  width: number;
  height: number;
  rows: number;
  strips: ImageBitmap[];
  close(): void;
}

export const isStripImage = (x: unknown): x is StripImage => !!x && (x as StripImage).isStripImage === true;

export function stripImage(w: number, h: number, rows: number, strips: ImageBitmap[]): StripImage {
  return { isStripImage: true, width: w, height: h, rows, strips,
    close() { for (const s of this.strips) s?.close?.(); this.strips = []; } };
}

/** a picture over this many pixels goes in strips (2048² does, 1024² does not) */
export const STRIP_OVER_PX = 1 << 21;
/** …of about this many pixels each: 2048 × 512, 4096 × 256 */
export const STRIP_PX = 1 << 20;
/** the rows of a strip for a picture `w` wide, 0 = whole */
export const stripRows = (w: number, h: number): number =>
  w * h > STRIP_OVER_PX ? Math.max(1, Math.min(h, Math.floor(uploadTune.stripPx / Math.max(1, w)))) : 0;

/** the milliseconds a frame may spend uploading (the rest is the frame's own) */
export const BUDGET_MS = 6;

/** MICRO-ME5 · the queue's knobs, per thread (the Space's worker sets them at its start, `space-tiles-worker.ts`):
 *  the strip's pixels, the ms a frame may spend, and a hold while the page's wheel or pointer is busy */
export const uploadTune = { stripPx: STRIP_PX, budgetMs: BUDGET_MS, holdUntil: 0, held: 0 };
/** the page is being wheeled or dragged: no upload for `ms` (one step at least every `HOLD_MAX_MS`, the queue moves) */
export const HOLD_MAX_MS = 250;
export function holdUploads(ms: number): void {
  const t = (typeof performance !== "undefined" ? performance.now() : Date.now()) + Math.min(ms, HOLD_MAX_MS);
  if (t > uploadTune.holdUntil) uploadTune.holdUntil = t;
}

export interface UploadStats {
  /** textures sent (whole + made of strips) */
  textures: number;
  whole: number;
  striped: number;
  strips: number;
  /** frames that uploaded something; of these, frames whose uploads passed 16 ms */
  frames: number;
  over16: number;
  /** the longest frame's uploads, the longest single step (ms) */
  frameMax: number;
  stepMax: number;
  /** steps waiting now */
  pending: number;
  /** total ms spent uploading */
  ms: number;
  /** per kind of step (alloc, strip, mip, whole): count, ms summed, the longest */
  kinds: Record<string, { n: number; ms: number; max: number }>;
}

interface Step { run: () => void; kind: string; cancelled?: boolean; done: () => void }

interface Uploader {
  stats: UploadStats;
  /** every texture of the scene on the GPU (strip textures swapped in) */
  upload(scene: any, THREE: any): Promise<void>;
}

/** whether this renderer can take strips (WebGL2's immutable storage) */
export function canStripFor(renderer: any): boolean {
  const gl: any = renderer?.getContext?.() ?? null;
  return !!gl && typeof gl.texStorage2D === "function" && typeof gl.texSubImage2D === "function";
}

const byRenderer = new WeakMap<object, Uploader>();
/** the uploaders' stats, for the probes (`__spaceTiles` reads them through the layer) */
export function uploaderFor(renderer: any): Uploader {
  let u = byRenderer.get(renderer);
  if (!u) { u = makeUploader(renderer); byRenderer.set(renderer, u); }
  return u;
}

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

function makeUploader(renderer: any): Uploader {
  const stats: UploadStats = { textures: 0, whole: 0, striped: 0, strips: 0, frames: 0, over16: 0, frameMax: 0, stepMax: 0, pending: 0, ms: 0, kinds: {} };
  const queue: Step[] = [];
  let scheduled = false;
  let lastPump = now();
  const gl: any = renderer?.getContext?.() ?? null;
  const canStrip = canStripFor(renderer);

  let lastStep = now();
  const pump = () => {
    scheduled = false;
    // MICRO-ME5 · held while the page's wheel or pointer is busy (but never longer than HOLD_MAX_MS without a step)
    if (now() < uploadTune.holdUntil && now() - lastStep < HOLD_MAX_MS) { uploadTune.held++; schedule(); return; }
    lastPump = now();
    lastStep = lastPump;
    const t0 = now();
    let did = false;
    while (queue.length) {
      const s = queue.shift()!;
      if (s.cancelled) { s.done(); continue; }
      const a = now();
      try { s.run(); } catch { /* a step that fails leaves its texture to three */ }
      const d = now() - a;
      stats.stepMax = Math.max(stats.stepMax, d);
      const k = (stats.kinds[s.kind] ??= { n: 0, ms: 0, max: 0 });
      k.n++; k.ms += d; k.max = Math.max(k.max, d);
      did = true;
      s.done();
      if (now() - t0 >= uploadTune.budgetMs) break;
    }
    const spent = now() - t0;
    if (did) {
      stats.frames++; stats.ms += spent;
      stats.frameMax = Math.max(stats.frameMax, spent);
      if (spent > 16) stats.over16++;
    }
    stats.pending = queue.length;
    if (queue.length) schedule();
  };
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(pump);
    // a hidden page has no frames: a timer moves the queue (at most 4 times a second)
    setTimeout(() => { if (scheduled && now() - lastPump > 200) pump(); }, 250);
  };
  const push = (kind: string, run: () => void, cancelled?: () => boolean): Promise<void> => new Promise((done) => {
    const s: Step = { kind, run: () => { if (!cancelled?.()) run(); }, done };
    queue.push(s); stats.pending = queue.length; schedule();
  });

  /** a strip picture → a texture of ours, sent strip by strip */
  const striped = (orig: any, img: StripImage, THREE: any): { tex: any; steps: Promise<void>[] } => {
    const w = img.width, h = img.height;
    const mipmapped = orig.generateMipmaps !== false && orig.minFilter !== THREE.NearestFilter && orig.minFilter !== THREE.LinearFilter;
    const levels = mipmapped ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1;
    const srgb = orig.colorSpace === THREE.SRGBColorSpace;
    const ext = new THREE.ExternalTexture(null);
    for (const k of ["name", "mapping", "channel", "wrapS", "wrapT", "magFilter", "minFilter", "anisotropy", "format", "type",
      "colorSpace", "flipY", "premultiplyAlpha", "generateMipmaps", "matrixAutoUpdate", "rotation"]) ext[k] = orig[k];
    ext.offset.copy(orig.offset); ext.repeat.copy(orig.repeat); ext.center.copy(orig.center); ext.matrix.copy(orig.matrix);
    ext.userData = { ...orig.userData, byteLength: Math.round(w * h * 4 * (levels > 1 ? 4 / 3 : 1)), emStrips: img.strips.length };
    ext.image = { width: w, height: h };
    let glTex: any = null;
    let gone = false;
    const bind = () => renderer.state.bindTexture(gl.TEXTURE_2D, glTex);
    const filter = (f: number): number => ({
      [THREE.NearestFilter]: gl.NEAREST, [THREE.LinearFilter]: gl.LINEAR,
      [THREE.NearestMipmapNearestFilter]: gl.NEAREST_MIPMAP_NEAREST, [THREE.LinearMipmapNearestFilter]: gl.LINEAR_MIPMAP_NEAREST,
      [THREE.NearestMipmapLinearFilter]: gl.NEAREST_MIPMAP_LINEAR, [THREE.LinearMipmapLinearFilter]: gl.LINEAR_MIPMAP_LINEAR,
    } as Record<number, number>)[f] ?? gl.LINEAR;
    const wrap = (m: number): number => m === THREE.ClampToEdgeWrapping ? gl.CLAMP_TO_EDGE : m === THREE.MirroredRepeatWrapping ? gl.MIRRORED_REPEAT : gl.REPEAT;
    const isGone = () => gone;
    const steps: Promise<void>[] = [];
    steps.push(push("alloc", () => {
      glTex = gl.createTexture();
      bind();
      gl.texStorage2D(gl.TEXTURE_2D, levels, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap(ext.wrapS));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap(ext.wrapT));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter(ext.magFilter));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels > 1 ? filter(ext.minFilter) : gl.LINEAR);
      const an = renderer.extensions?.get?.("EXT_texture_filter_anisotropic");
      if (an && ext.anisotropy > 1) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(ext.anisotropy, renderer.capabilities.getMaxAnisotropy()));
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      ext.sourceTexture = glTex;
    }, isGone));
    img.strips.forEach((bm, i) => {
      // the first strip apart: the driver may allocate the storage only then
      steps.push(push(i ? "strip" : "strip0", () => {
        bind();
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, i * img.rows, w, bm.height, gl.RGBA, gl.UNSIGNED_BYTE, bm);
        bm.close();
        stats.strips++;
      }, isGone));
    });
    steps.push(push("mip", () => {
      bind();
      if (levels > 1) gl.generateMipmap(gl.TEXTURE_2D);
      img.strips = [];
    }, isGone));
    ext.addEventListener("dispose", () => {
      gone = true;
      img.close();
      if (glTex) { try { gl.deleteTexture(glTex); } catch { /* the context is gone */ } glTex = null; ext.sourceTexture = null; }
    });
    stats.striped++; stats.textures++;
    return { tex: ext, steps };
  };

  return {
    stats,
    upload(scene: any, THREE: any): Promise<void> {
      const steps: Promise<void>[] = [];
      const made = new Map<any, any>();
      scene.traverse((o: any) => {
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        for (const m of mats) for (const k of Object.keys(m)) {
          const tex = m[k];
          if (!tex?.isTexture || tex.isExternalTexture) continue;
          // two textures of one picture (glTF clones share the source) share its GPU texture
          const key = isStripImage(tex.image) ? tex.image : tex;
          let out = made.get(key);
          if (out === undefined) {
            if (isStripImage(tex.image)) {
              if (canStrip && THREE.ExternalTexture) {
                const r = striped(tex, tex.image, THREE);
                steps.push(...r.steps);
                out = r.tex;
              } else {
                out = null; // cannot happen with WebGL2: the loader asks strips only when it can
              }
            } else {
              out = null;
              const t = tex;
              steps.push(push("whole", () => { renderer.initTexture(t); }, () => t.__emGone === true));
              t.addEventListener?.("dispose", () => { t.__emGone = true; });
              stats.whole++; stats.textures++;
            }
            made.set(key, out);
          }
          if (out) m[k] = out;
        }
      });
      // the originals of strip textures were never on the GPU: nothing of theirs to free but the reference
      return Promise.all(steps).then(() => undefined);
    },
  };
}
