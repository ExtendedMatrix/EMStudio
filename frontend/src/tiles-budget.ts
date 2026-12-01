/**
 * MICRO tileset dritto e nitido (E.D., 25 Oct 2026) · the numbers a tiles layer
 * decides by, pure (no three, no DOM): `scripts/check-tiles-budget.mjs`.
 * Where they are used, and why: `tiles3d.ts`'s header.
 */

export interface GeErrors {
  root: number;
  diagonal: number;
  /** the root's error is under 1/600 of its diagonal */
  small: boolean;
  /** the multiplier the automatic mode applies */
  scale: number;
  /** …estimated (true) or chosen */
  auto: boolean;
}

/** MICRO tileset dritto e nitido · the multiplier of a root's errors: 1 when
 *  the error is in proportion to the extent (over 1/600 of the diagonal),
 *  else the power of two that brings it to about 1/60 (the error at which the
 *  root refines when it fills the view, at the renderer's 16 pixels). */
export function estimateErrorScale(rootError: number, diagonal: number): { small: boolean; scale: number } {
  if (!(diagonal > 0) || !(rootError >= 0)) return { small: false, scale: 1 };
  const small = rootError < diagonal / 600;
  if (!small) return { small, scale: 1 };
  const want = diagonal / 60 / Math.max(rootError, diagonal / 1e5);
  return { small, scale: Math.min(1024, 2 ** Math.round(Math.log2(want))) };
}

/** The diagonal of a bounding volume (box or sphere), metres; 0 when unknown */
export function volumeDiagonal(bv: unknown): number {
  const v = (bv ?? {}) as Record<string, unknown>;
  if (Array.isArray(v.box) && v.box.length === 12) {
    const b = v.box.map(Number);
    const h = [3, 6, 9].map((i) => Math.hypot(b[i], b[i + 1], b[i + 2]));
    return 2 * Math.hypot(h[0], h[1], h[2]);
  }
  if (Array.isArray(v.sphere) && v.sphere.length === 4) return 2 * Math.abs(Number(v.sphere[3]));
  return 0;
}

/** The side of the SQUARE a tile's texture is reduced to, in texels: a texture
 *  keeps at most side² of them, its aspect kept (RealityScan's atlases are
 *  strips, 8192 × 1024: their longest side alone would cut them eight times).
 *
 *  MICRO-ME2 (1 Dec 2026) · the side at the ENTRY is the memory ceiling's
 *  (MICRO-ME1), in three steps, and no more than the canvas can show or the
 *  GPU take:
 *  | ceiling            | side |
 *  |--------------------|------|
 *  | under 900 MB       | 1024 |
 *  | 900 MB – 3.5 GB    | 2048 |
 *  | 3.5 GB and over    | 4096 |
 *  The steps fall where the machine's ceilings fall (settings.ts): 512 MB on a
 *  phone and 1 GB in Safari/Firefox without a bridge, ⅛ of the RAM in a
 *  browser (at most 2 GB), ¼ in the desktop app (4 GB on 16 GB and more).
 *  About thirteen tiles of the Basilica (three or four textures each, with
 *  their mipmaps) fit at every step: 1 GB at 2048, 4 GB at 4096. The canvas's
 *  longest side to the next power of two still bounds it (a tile filling the
 *  view cannot show more), and so does the GPU's largest texture. */
export function textureEntryFor(canvasPx: number, ceilingBytes: number, gpuMax = 16384): { side: number; by: "memory" | "screen" | "gpu" } {
  const MB = 1024 * 1024;
  const pow2 = (x: number) => 2 ** Math.ceil(Math.log2(Math.max(1, x)));
  const byMemory = ceilingBytes >= 3.5 * 1024 * MB ? 4096 : ceilingBytes >= 900 * MB ? 2048 : 1024;
  const byScreen = pow2(Math.max(1024, canvasPx));
  const gpu = 2 ** Math.floor(Math.log2(Math.max(512, gpuMax)));
  const side = Math.min(byMemory, byScreen, gpu);
  return { side, by: side === byMemory ? "memory" : side === byScreen ? "screen" : "gpu" };
}

/** MICRO-ME3 · the first mip level of a compressed (KTX2) texture to keep at
 *  the entry side: the largest level whose w·h fits side² (the last one if
 *  none does). 0 = keep it whole. Dropping the levels above gives the same
 *  pixels on screen as a JPEG reduced to the side, at a quarter or an eighth of
 *  its memory (ASTC/BC7 1 B/px, ETC1/BC1 0.5 B/px against RGBA 4 B/px). */
export function compressedBaseLevel(levels: ReadonlyArray<{ width: number; height: number }>, side: number): number {
  let k = 0;
  while (k < levels.length - 1 && Number(levels[k].width) * Number(levels[k].height) > side * side) k++;
  return k;
}

/** the side alone (`textureEntryFor`) */
export function textureSideFor(canvasPx: number, ceilingBytes: number, gpuMax = 16384): number {
  return textureEntryFor(canvasPx, ceilingBytes, gpuMax).side;
}

/** A root transform that puts the tileset on the Earth: a translation over 1 km */
export const onEarth = (m: number[] | null | undefined): boolean =>
  !!m && m.length === 16 && Math.hypot(Number(m[12]), Number(m[13]), Number(m[14])) >= 1000;
