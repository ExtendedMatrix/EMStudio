/**
 * MICRO-3DTILES · a 3D Tiles tileset in EMStudio's own three.js viewer — to
 * annotate and check an asset, not to publish it (that is Heriverse's job).
 *
 * **The engine comes after three, never with it.** 3DTilesRendererJS
 * (NASA-AMMOS, `3d-tiles-renderer`) is loaded the first time a TILESET opens:
 * in the web build as `tiles3d.js`, beside the page and taking three from
 * `engine3d.js` (one three on the page); in the single file (desktop, `file://`)
 * inlined like three is. Measured in the MICRO's report.
 *
 * **The frame.** A tileset is Z-up (3D Tiles, and 3D Survey Collection writes
 * its bounding volumes in Blender's frame); the glb in its tiles is Y-up, and
 * the renderer turns it to Z-up for the tileset. So ONE rotation, −90° about X,
 * puts the whole tileset in three's Y-up frame — the frame of a glTF exported
 * from the same Blender scene (`export_yup`: x, y, z → x, z, −y) and of the
 * proxies. `root.transform` stays the tileset's own and is honoured under that
 * rotation. Measured, not deduced: `scripts/check-tiles3d.mjs` (the fixture) and
 * the report (a real 3DSC tileset against one of its own tiles as a glTF).
 *
 * **Two ways to refine** (E.D., 30 set: «si carica il livello più basso, poi i
 * più alti su richiesta, tile per tile»):
 *
 *   · `manual` (the starting one) — the error the renderer reads is 0 for
 *     every tile except those asked for, so it stays at the root. «Più
 *     dettaglio qui» on a zone adds THAT tile to the asked set: its children
 *     load, and no other tile's. «Meno dettaglio» takes the last one back.
 *   · `auto` — the renderer's own screen-space error, under a memory ceiling.
 *     Leaving it for `manual` keeps what is shown: the tiles refined at that
 *     moment become the asked set.
 *
 * **Upright, always** (MICRO tileset dritto e nitido, E.D. 25 Oct 2026). A
 * root whose transform puts the tileset on the Earth (a translation over 1 km:
 * an ECEF frame, `tileset-drop.ts position`) is relocated by its frame when it
 * has one (`relocate`); when it has none, or the relocation is refused, it is
 * CENTRED — the root's transform taken out whole, translation AND rotation, so
 * the geometry stands in its own local frame (East-North-Up for RealityScan),
 * up along three's Y. Drawn as written, the Basilica's floor stood at 88° (its
 * up along the Earth's radius on the equator, three's X).
 *
 * **Memory at a steady level** (same MICRO). RealityScan's second export of the
 * Basilica has an 8192² texture in every tile: 325 MB the root alone, 582 MB
 * with one child — over the 400 MB ceiling, the renderer discarded every new
 * tile and «Più dettaglio qui» stayed at level 0. Now (1) a tile's textures are
 * reduced, as it arrives, to what the canvas and the ceiling can use
 * (`textureMax`: the canvas's side to the next power of two, and no more than a
 * sixteenth of the ceiling per texture); GPU compression (KTX2/Basis) is not
 * possible here: the tiles carry JPEG/PNG and an encoder in the page would cost
 * more than it saves (tiles that ARRIVE as KTX2 are read since MICRO-OTTIMIZZA-1,
 * `ktx2For`: encoding is the producer's, decoding the page's — since MICRO-ME3
 * EMStudio's own packing into .3tz is such a producer, and a KTX2 texture
 * enters at the same side with its larger mip levels dropped); (2) the ancestors are not kept loaded under their
 * children (`loadAncestors` off) and a tile whose children are shown leaves the
 * memory at once; (3) the ceiling's default is the machine's (settings.ts).
 *
 * **Geometric errors too small for the extent** (same MICRO). The renderer
 * refines a tile when its error, seen from the camera, is over 16 pixels; the
 * `-2` export says 0.245 m for a root 214 m across — at that rate the root
 * refines only from 16 m away. `errorScale` multiplies every error the
 * renderer reads in automatic mode; «auto» estimates it from the root (an error
 * under 1/600 of its diagonal is taken as written for another viewer: the
 * scale that brings it to 1/60, to the next power of two) and the status says so.
 */
import { applySmooth } from "./smooth-normals";
import { decodeAtSidePlugin, decodeAtSideSupported, decodePool, workerDecodeStats } from "./tile-image-side";
import { canStripFor, uploaderFor, type UploadStats } from "./tile-gpu-upload";
import { engine } from "./three-engine";
import { NodeRoadTilesPlugin, roadFetch } from "./node-road";
import { tileCache, TileCachePlugin } from "./tile-cache";
import { readLeaves, type Box, type LeafResult } from "./tileset-leaves";
import { convexHull, thinForHull, type P2 } from "./footprint";
import type { RelocationHeights } from "./file-frame";
import { compressedBaseLevel, estimateErrorScale, onEarth, textureEntryFor, volumeDiagonal, type GeErrors } from "./tiles-budget";
export { estimateErrorScale, onEarth, textureEntryFor, textureSideFor, volumeDiagonal, type GeErrors } from "./tiles-budget";
import { mergeTilePages, type MergeStats } from "./tile-merge";
import { ERROR_MANUAL_MAX, ERROR_MANUAL_MIN, normaliseErrorChoice, type ErrorChoice, type ErrorGovernor } from "./tiles-error";
import { cameraMark, guardCache, sameCameraView, tileDistance, type CacheGuard, type CacheGuardStats } from "./tiles-cache-guard";
export { cameraMark, guardCache, sameCameraView, tileDistance, type CacheGuard, type CacheGuardStats } from "./tiles-cache-guard";

export type RefineMode = "manual" | "auto";

let tilesPromise: Promise<any> | null = null;

/** 3DTilesRendererJS, loaded once — after three. RISORSA-FILE: with it, the
 *  `.3tz` reader (`tiles3tz.ts`), so an archive costs nothing until the first
 *  tileset opens — the same moment the renderer itself arrives. */
export async function tilesEngine(): Promise<{ TilesRenderer: any; ImplicitTilingPlugin: any;
    Archive3tz: any; Tiles3tzPlugin: any; sourceFor: any; archiveBase: any;
    DRACOLoader: any; GLTFExtensionsPlugin: any; DRACO_FILES: Record<string, string>;
    /** MICRO-OTTIMIZZA-1 · gltfpack's variants: meshopt geometry, KTX2 textures */
    KTX2Loader: any; MeshoptDecoder: any; BASIS_FILES: Record<string, string>;
    /** MICRO-GEOGLOBO · the globe's parts (`globe3d.ts`) */
    TerrariumMeshPlugin: any; ImageOverlayPlugin: any; XYZTilesOverlay: any;
    LRUCache: any; PriorityQueue: any; DownloadPriorityQueue: any }> {
  if (!tilesPromise) {
    // a CONSTANT condition, as in `engine()`: the other arm leaves the build
    tilesPromise = __EM_LAZY_3D__
      ? engine().then(() => import(/* @vite-ignore */ new URL("./tiles3d.js", document.baseURI).href))
      : (async () => {
          const [r, p, z, d, x, w, m, tr, io, co, k, mo, bj, bw] = await Promise.all([import("3d-tiles-renderer/three"),
            import("3d-tiles-renderer/core/plugins"), import("./tiles3tz"),
            import("three/examples/jsm/loaders/DRACOLoader.js"), import("3d-tiles-renderer/src/three/plugins/GLTFExtensionsPlugin.js"),
            import("../node_modules/three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js?url"),
            import("../node_modules/three/examples/jsm/libs/draco/gltf/draco_decoder.wasm?url"),
            import("3d-tiles-renderer/src/three/plugins/images/terrain-rgb/TerrariumMeshPlugin.js"),
            import("3d-tiles-renderer/src/three/plugins/images/ImageOverlayPlugin.js"), import("3d-tiles-renderer/core"),
            import("three/examples/jsm/loaders/KTX2Loader.js"), import("three/examples/jsm/libs/meshopt_decoder.module.js"),
            import("../node_modules/three/examples/jsm/libs/basis/basis_transcoder.js?url"),
            import("../node_modules/three/examples/jsm/libs/basis/basis_transcoder.wasm?url")]);
          return { TilesRenderer: r.TilesRenderer, ImplicitTilingPlugin: p.ImplicitTilingPlugin,
                   TerrariumMeshPlugin: tr.TerrariumMeshPlugin,
                   ImageOverlayPlugin: io.ImageOverlayPlugin, XYZTilesOverlay: io.XYZTilesOverlay,
                   LRUCache: co.LRUCache, PriorityQueue: co.PriorityQueue, DownloadPriorityQueue: co.DownloadPriorityQueue,
                   Archive3tz: z.Archive3tz, Tiles3tzPlugin: z.Tiles3tzPlugin,
                   sourceFor: z.sourceFor, archiveBase: z.archiveBase,
                   DRACOLoader: d.DRACOLoader, GLTFExtensionsPlugin: x.GLTFExtensionsPlugin,
                   DRACO_FILES: { "draco_wasm_wrapper.js": w.default, "draco_decoder.wasm": m.default },
                   KTX2Loader: k.KTX2Loader, MeshoptDecoder: mo.MeshoptDecoder,
                   BASIS_FILES: { "basis_transcoder.js": bj.default, "basis_transcoder.wasm": bw.default } };
        })();
    tilesPromise.catch(() => { tilesPromise = null; });
    tilesPromise.then(() => { tilesLoaded = true; }, () => { /* asked again next time */ });
  }
  return tilesPromise;
}
let tilesLoaded = false;
/** MICRO-SEG25 · whether the tiles engine is already in hand (the Viewer's
 *  «preparing» says its phase without waiting for it). */
export function tilesEngineReady(): boolean { return tilesLoaded; }

/** MICRO-SEG25 · ONE opening per archive for the page: a `.3tz` over HTTP is
 *  opened once (its tail, its central directory) and its `tileset.json` read
 *  once, whoever asks first — the read-ahead after a file opens, the Space, the
 *  Viewer. Measured on Templu Mare v11 (Survey2015, TempluMare.3tz, 190 MB):
 *  three sequential round trips before the first tile, each behind the bridge
 *  while it answers the geometry summary. A failed opening is forgotten (the
 *  next layer asks again: the desktop's bridge may still be starting). */
const sharedArchives = new Map<string, { p: Promise<{ src: any; archive: any }>; at: number; tag: string | null }>();
const SHARED_FRESH_MS = 30_000;
/** what says an archive is still the same file: its ETag, else its size and date */
const tagOf = (h: Headers): string | null => h.get("etag") ?? ((h.get("content-length") || h.get("last-modified")) ? `${h.get("content-length") ?? ""}|${h.get("last-modified") ?? ""}` : null);
export async function openArchiveShared(T: any, url: string, fetchFn: typeof fetch = roadFetch as typeof fetch): Promise<{ src: any; archive: any }> {
  // a blob (a file dropped) is the caller's, and a room's signed road may change its token: not kept
  const keep = /^https?:/i.test(url) && fetchFn === (roadFetch as typeof fetch);
  const had = keep ? sharedArchives.get(url) : undefined;
  if (had) {
    // opened a moment ago (the read-ahead, the other scene): the same; older: still the same file?
    // (a .3tz packed again at the same address must not be read by its old directory)
    if (performance.now() - had.at < SHARED_FRESH_MS) return had.p;
    const now = await fetch(url, { method: "HEAD", cache: "no-store" }).then((r) => (r.ok ? tagOf(r.headers) : null), () => null);
    if (now && had.tag && now === had.tag) { had.at = performance.now(); return had.p; }
    if (sharedArchives.get(url) === had) sharedArchives.delete(url);
  }
  const entry = { p: null as unknown as Promise<{ src: any; archive: any }>, at: performance.now(), tag: null as string | null };
  entry.p = T.sourceFor(url, fetchFn).then(async (src: any) => {
    const archive = await T.Archive3tz.open(src);
    const d = src.describe?.() ?? {};
    entry.tag = d.etag ?? null;
    // no ETag from the tail's answer: the HEAD's tag, asked once now, is the reference
    if (!entry.tag && keep) entry.tag = await fetch(url, { method: "HEAD", cache: "no-store" }).then((r) => (r.ok ? tagOf(r.headers) : null), () => null);
    // the root, read once: the read-ahead's and the layer's are the same bytes
    const read = archive.readEntry.bind(archive);
    let root: Promise<Uint8Array | null> | null = null;
    archive.readEntry = (path: string) => {
      if (path !== "tileset.json") return read(path);
      if (!root) { const r: Promise<Uint8Array | null> = read(path); root = r; r.catch(() => { if (root === r) root = null; }); }
      return root as Promise<Uint8Array | null>;
    };
    return { src, archive };
  });
  if (keep) {
    sharedArchives.set(url, entry);
    entry.p.catch(() => { if (sharedArchives.get(url) === entry) sharedArchives.delete(url); });
  }
  return entry.p;
}
/** MICRO-SEG25 · the root of a tileset read ahead, never its tiles: a `.3tz`
 *  opened and its tileset.json read (kept for the layer, `openArchiveShared`);
 *  a folder's tileset.json asked once (the browser's cache keeps it). */
export async function prefetchTilesetRoot(url: string): Promise<{ ok: boolean; bytes: number; ms: number; why?: string }> {
  const t0 = performance.now();
  try {
    const T = await tilesEngine();
    if (isArchive3tzUrl(url)) {
      const { archive } = await openArchiveShared(T, url);
      const b: Uint8Array | null = await archive.readEntry("tileset.json");
      return { ok: !!b, bytes: b?.byteLength ?? 0, ms: Math.round(performance.now() - t0), ...(b ? {} : { why: "no tileset.json" }) };
    }
    const r = await fetch(url);
    const n = r.ok ? (await r.arrayBuffer()).byteLength : 0;
    return { ok: r.ok, bytes: n, ms: Math.round(performance.now() - t0), ...(r.ok ? {} : { why: String(r.status) }) };
  } catch (e) {
    return { ok: false, bytes: 0, ms: Math.round(performance.now() - t0), why: String((e as Error)?.message ?? e).slice(0, 200) };
  }
}

/** A locator of a tileset: its entry point, `tileset.json` (the `_link`
 *  distribution EMtools writes, `packaging: directory`). */
export function isTilesetUrl(url: string | null | undefined): boolean {
  return !!url && (/(^|\/)tileset\.json(\?|#|$)/i.test(String(url)) || isArchive3tzUrl(url));
}

/** MICRO-PX7 · a tileset's own `tileset.json`, read BEFORE its layer is made
 *  (whether its tiles are Gaussian splats decides a plugin): a folder over
 *  HTTP, a `.3tz` (the archive opened once for the page, `openArchiveShared`),
 *  a dropped tileset (its reader). Null when it cannot be read: the layer is
 *  made as before and says its own failure. */
export async function readTilesetJson(T: any, url: string, archive: boolean,
                                      source?: { readEntry(path: string): Promise<Uint8Array | null> }): Promise<unknown | null> {
  try {
    let bytes: Uint8Array | null = null;
    if (source) bytes = await source.readEntry("tileset.json");
    else if (archive || isArchive3tzUrl(url)) {
      const { archive: a } = await openArchiveShared(T, url);
      bytes = await a.readEntry("tileset.json");
    } else {
      const r = await (roadFetch as typeof fetch)(url);
      if (!r.ok) return null;
      return await r.json();
    }
    return bytes ? JSON.parse(new TextDecoder().decode(bytes)) : null;
  } catch { return null; }
}

/** RISORSA-FILE · a 3D Tiles ARCHIVE (`.3tz`): a tileset in one file, read
 *  without extracting it. Also through the bridge's `/fs/file?path=…3tz`. */
export function isArchive3tzUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const s = String(url);
  return /\.3tz(\?|#|&|$)/i.test(s) || /\.3tz(%23|%3F|$)/i.test(s);
}

export interface TilesStatus {
  mode: RefineMode;
  /** MICRO-PT28 H · the smooth surfaces on, and the bytes of normal they hold */
  smooth?: boolean; smoothBytes?: number;
  /** the levels shown (0 = the root's content), or null before the first tile */
  level: [number, number] | null;
  /** the deepest level the tree has, as far as it is known */
  depth: number;
  /** tiles whose content is loaded, and shown */
  loaded: number;
  visible: number;
  /** bytes the loaded tiles hold (the renderer's own count) */
  bytes: number;
  /** the tiles that did not load: their file */
  missing: string[];
  /** MICRO-TILE-METASHAPE · the first of them and the renderer's reason (its
   *  `load-error`: a fetch, a parse, a decoder), for the Log */
  tileError: { file: string; message: string } | null;
  /** the tileset itself did not load */
  failed: string | null;
  /** tiles asked for in manual mode */
  asked: number;
  /** a download or a parse is under way */
  busy: boolean;
  /** the memory ceiling, bytes (the renderer discards a new tile over it) */
  maxBytes: number;
  /** where the tileset stands: moved by its frame, centred (its root's
   *  transform put it on the Earth and nothing relocated it), or as written */
  placed: "relocated" | "centred" | "written";
  /** the geometric errors: the root's, its diagonal, the scale applied (auto or chosen) */
  ge: GeErrors | null;
  /** the textures reduced as the tiles arrived: how many, the largest seen, the side allowed */
  textures: { reduced: number; largest: number; max: number;
    /** MICRO-ME2 · what set the side at the entry (the ceiling's step, the canvas, the GPU, or a caller's value), and the ceiling read */
    by?: "memory" | "screen" | "gpu" | "chosen"; ceilingMB?: number;
    /** …where the pictures were decoded: workers (how many) or the page, and why not in workers */
    workers?: number; workerOff?: string; inWorker?: number; stripped?: number };
  /** MICRO-ME2 · the GPU queue of this renderer (`tile-gpu-upload.ts`) */
  upload?: UploadStats;
  /** MICRO-ERRORE-GEOMETRICO · the screen-space error the renderer refines to:
   *  its pixels, whose choice (the viewer's governor, or the person's), and why
   *  the governor put it there */
  error: { px: number; choice: ErrorChoice; reason: string;
    /** MICRO-ME1 · the profile's start, and whether the error is over it because the memory is full */
    start?: number; memoryBound?: boolean };
  /** …the pages of a tile drawn as one (`tile-merge.ts`) */
  merge: MergeStats;
  /** MICRO-ME1 · the cache's guard: what it let go and refused (`tiles-cache-guard.ts`); the bytes the view uses */
  guard?: CacheGuardStats;
  usedBytes?: number;
}



export interface TilesLayer {
  /** add this to the scene: the tileset, turned to Y-up */
  object: any;
  /** once per frame, after the camera moved */
  update(): void;
  setMode(m: RefineMode): void;
  mode(): RefineMode;
  /** «Più dettaglio qui»: the tile of a hit object gets its children. Returns
   *  what happened, for the status line. */
  refineAt(hitObject: any): "refined" | "leaf" | "none";
  /** «Meno dettaglio»: the last refinement taken back */
  coarsen(): boolean;
  status(): TilesStatus;
  /** the world box of what to FRAME: the root's CONTENT volume (MICRO-FOTO-
   *  DOCUMENTI-BBOX D; null until the tileset.json loads) */
  bounds(): any | null;
  /** …and the root's own volume as written (a Metashape cube): the probes' */
  rootBox(): any | null;
  /** the resolution changed (the canvas was resized) */
  resize(): void;
  /** MICRO-SPAZIO-3D-2 · the scene's camera changed (perspective ⇄ orthographic) */
  setCamera(camera: any): void;
  /** a listener of every change; the function returned takes it away (MICRO-SPAZIO-COMPATTO:
   *  a second bar of the same tileset, the Inspector's, comes and goes) */
  onChange(cb: () => void): () => void;
  /** MICRO-PF3 · a tile is queued, downloading or parsing (cheap: no walk of the
   *  tiles) — the scene keeps drawing while it is, and rests when nothing is */
  busy(): boolean;
  dispose(): void;
  /** MICRO-TIL06 (T5) · the layer leaves the scene but stays loaded (an epoch
   *  that does not use it): its tiles become the first the cache lets go */
  rest(): void;
  /** …the cache its tiles are counted in (shared by a scene's layers) */
  cache(): any;
  /** the probes' seam: the content files loaded now (relative to the tileset) */
  loadedFiles(): string[];
  /** …and the world centre of the tile whose content is `uri`, when known */
  centreOf(uri: string): any | null;
  /** …and the world box of what is loaded (the tiles' own meshes) */
  contentBox(): any | null;
  /** …and of one tile's content, by its file */
  boxOf(uri: string): any | null;
  /** the tileset.json has arrived: `bounds()` is the root's volume */
  rootReady(): boolean;
  /** MICRO-DROP-3TZ-GRANDE · the byte ranges of its archive asked and not yet
   *  answered (`bytes=a-b`): what the Log names when the root does not come */
  asking(): string[];
  /** MICRO-PROVA-DEV48 p.2 · the LEAF tiles' boxes in the world (three's frame),
   *  read from the tileset.json and its external ones through the renderer's
   *  own road (a `.3tz`, a room's store) — no tile loaded; once per layer */
  leaves(): Promise<(Omit<LeafResult, "boxes"> & { boxes: Box[] }) | null>;
  /** MICRO tileset, shift e epoche · the tileset's FRAME (its coordinates are a
   *  CRS minus a shift: `file-frame.ts`): `fn`, given the root's written
   *  transform and volume, answers the transform from the tileset's own frame to
   *  the study's (Z-up, column-major) and the layer is moved there — the file
   *  untouched. Asked again only when `key` changes; `""` / null puts it back
   *  as written. */
  relocate(key: string, fn: RelocateFn | null): void;
  /** …what the last relocation did: its key, the fit's residual, or why not,
   *  who computed it, and where the tileset stands */
  relocated(): { key: string; residual_max_m: number | null; error?: string; via?: string; bridgeError?: string; heights?: RelocationHeights; placed?: TilesStatus["placed"] } | null;
  /** MICRO tileset dritto e nitido · the tileset's own up (its +Z) in the world, unit */
  up(): [number, number, number] | null;
  /** the multiplier of the errors in automatic mode: a number, or "auto" (estimated from the root) */
  setErrorScale(v: number | "auto"): void;
  /** MICRO-PT28 H · smooth vertex normals on the tiles (now and as they come) */
  setSmooth(on: boolean): void;
  /** MICRO-ERRORE-GEOMETRICO · the person's choice of the error: "auto" (the
   *  viewer's governor) or pixels («Manuale») */
  setErrorChoice(v: ErrorChoice): void;
  errorChoice(): ErrorChoice;
  /** …the governor's error, applied only while the choice is "auto" */
  setAutoError(px: number, reason?: string, info?: { start: number; memoryBound: boolean }): void;
  /** MICRO-ME1 · the tiles the renderer could not ask (the cache full) since the last call */
  takeRefusals?(): number;
  /** …the draw calls the tileset's visible tiles cost (a mesh, a call) */
  drawCalls(): number;
  /** MICRO-PX3 · «Annota superficie»: the tiles whose volume meets this WORLD box
   *  are refined down to their LEAVES (the full resolution) whatever the error
   *  says, in both modes, until the focus is taken away (null) */
  focus(box: any | null): void;
  /** …where the focus stands: the leaves under it, how many are loaded, the
   *  tiles still waiting (a leaf not loaded, an external tileset not read), the
   *  deepest level loaded and the deepest level there is */
  focusState(): { leaves: number; loaded: number; pending: number; levelLoaded: number; levelMax: number } | null;
  /** …the scenes of the LEAVES under it that are loaded (their meshes are the full resolution) */
  focusMeshes(): any[];
  /** MICRO-TR1 · the tileset's outline in plan: its convex hull in the WORLD's
   *  x/z, read once from the vertices of its coarsest tiles (the shallowest level
   *  with content, all of it loaded) and kept under the relocation's key; null
   *  while it cannot be read (the terrain's cut falls back on the box) */
  footprint(): { pts: [number, number][]; tol: number; minY: number } | null;
  /** …how it stands: read from the tiles (ms, vertices, the level), from the cache, or why not yet */
  footprintState(): FootprintState;
}

/** MICRO-TR1 · the footprint's reading, for the probes and the report */
export interface FootprintState {
  state: "tiles" | "cache" | "waiting" | "none";
  key: string;
  ms?: number;
  vertices?: number;
  hull?: number;
  level?: number;
  tiles?: number;
  tol?: number;
  why?: string;
}

/** MICRO-TR1 · the hulls read, for the page: a Space opened again (or a second
 *  view of the same tileset) does not read them again. Key: the tileset's
 *  source, the relocation's key, the root's volume as written. Values: the
 *  hull's vertices in the TILESET's own frame (the group's local), so a layer
 *  moved by its item (a translation, a turn about the vertical) reuses them */
const footprintCache = new Map<string, { local: number[]; low?: number[]; level: number; tiles: number; vertices: number; ms: number; tol: number }>();
const FOOTPRINT_LS = "emstudio.footprint.v2.";
const fpHash = (s: string): string => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + s.length.toString(36); };

export type RelocateFn = (root: { transform: number[] | null; boundingVolume: unknown }) =>
  Promise<{ ok: boolean; transform?: number[]; residual_max_m?: number; error?: string; via?: string; bridgeError?: string; heights?: RelocationHeights }>;

export interface TilesOptions {
  mode?: RefineMode;
  /** the memory ceiling of the automatic mode, MB (the preferences) */
  memoryMB?: number;
  /** MICRO-TIL06 (T5) · the SCENE's cache of tiles (`sceneTilesCache`): every
   *  layer of a scene shares it, and its ceiling is the scene's — a layer born
   *  later does not rewrite it. Without it, the renderer's page-wide cache and
   *  `memoryMB` as its ceiling (as before) */
  lruCache?: any;
  /** TEMPLU MARE v2 · C1 · `url` is a `.3tz` though it does not say so (a
   *  store URL: the archive's digest); the graph declared it */
  archive?: boolean;
  /** MICRO-TILESET-CARTELLA · the files come from a READER, not from `url`: a
   *  folder or a zip dropped on the Viewer or the Scene, the RealityScan pair
   *  served as one tree (`tileset-drop.ts servedSource`). Asked under a base
   *  nobody serves, as an archive is. */
  source?: { readEntry(path: string): Promise<Uint8Array | null> };
  /** MICRO tileset, shift e epoche · the frame from the start (`relocate`) */
  relocate?: { key: string; fn: RelocateFn } | null;
  /** MICRO tileset dritto e nitido · the errors' multiplier (default "auto") */
  errorScale?: number | "auto";
  /** …the longest side a tile's texture keeps (default: `textureSideFor`) */
  textureMax?: number;
  /** MICRO-ERRORE-GEOMETRICO · the error: "auto" (default, the viewer's
   *  governor) or the person's pixels; and the governor's error to start from */
  errorChoice?: ErrorChoice;
  errorTarget?: number;
  /** …the pages of one tile drawn as one (default on; the probes' way to
   *  measure without: `globalThis.__EM_TILES_MERGE__ = false`) */
  mergePages?: boolean;
  /** MICRO-PX7 · plugins of the tiles renderer the caller brings (the Gaussian
   *  splat plugin, for a tileset that declares splat tiles), registered after
   *  the glTF decoders' */
  plugins?: any[];
}

/** 3d-tiles-renderer's LOADED (`core/renderer/constants.js`): a tile whose content is in */
const LOADED_STATE = 4;

/** MICRO tileset dritto e nitido · every texture of a tile's scene over `side`
 *  reduced to side² texels (the aspect kept: `textureSideFor`), BEFORE the renderer
 *  counts the tile's bytes and before the GPU sees it. An ImageBitmap through
 *  `createImageBitmap` (resized off the page's thread), anything else through a
 *  canvas. */
async function reduceTextures(scene: any, side: number, stats: { reduced: number; largest: number }): Promise<void> {
  // one reduction per IMAGE (two textures of a tile may share one)
  const byImage = new Map<any, Promise<any>>();
  // never fails the tile: a reduction that cannot be made leaves the texture as it came
  const reduce = async (img: any, nw: number, nh: number): Promise<any> => {
    try { return await reduceOne(img, nw, nh); } catch { return null; }
  };
  const reduceOne = async (img: any, nw: number, nh: number): Promise<any> => {
    let out: any = null;
    try {
      if (typeof createImageBitmap === "function") {
        const b = await createImageBitmap(img, { resizeWidth: nw, resizeHeight: nh, resizeQuality: "high",
          premultiplyAlpha: "none", colorSpaceConversion: "none" });
        if (b.width === nw && b.height === nh) out = b; else b.close?.();
      }
    } catch { /* the canvas, below */ }
    if (!out && typeof document !== "undefined") {
      const c = document.createElement("canvas");
      c.width = nw; c.height = nh;
      c.getContext("2d")?.drawImage(img, 0, 0, nw, nh);
      out = c;
    }
    if (out) { img.close?.(); stats.reduced++; }
    return out;
  };
  const jobs: Promise<void>[] = [];
  const seen = new Set<any>();
  scene.traverse((o: any) => {
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) for (const k of Object.keys(m)) {
      const tex = m[k];
      if (!tex?.isTexture || seen.has(tex)) continue;
      seen.add(tex);
      // a KTX2 texture is already the GPU's: its mipmaps are its reduction.
      // MICRO-ME3 · the levels over the side are dropped (the first level kept
      // is the largest within it): the same pixels on screen as a reduced
      // JPEG, 4–8 times less video memory — a 4096² kept whole would take
      // MORE than the 1024² picture this page draws from a JPEG
      if (tex.isCompressedTexture) {
        const mm = tex.mipmaps;
        const w0 = Number(tex.image?.width ?? 0), h0 = Number(tex.image?.height ?? 0);
        stats.largest = Math.max(stats.largest, w0, h0);
        if (Array.isArray(mm) && mm.length > 1) {
          const k = compressedBaseLevel(mm, side);
          if (k > 0) {
            tex.mipmaps = mm.slice(k);
            tex.image = { ...tex.image, width: mm[k].width, height: mm[k].height };
            tex.needsUpdate = true;
            stats.reduced++;
            (stats as { trimmed?: number }).trimmed = ((stats as { trimmed?: number }).trimmed ?? 0) + 1;
          }
        }
        continue;
      }
      const img = tex.image;
      const w = Number(img?.width ?? 0), h = Number(img?.height ?? 0);
      stats.largest = Math.max(stats.largest, w, h);
      if (!(w * h > side * side)) continue;
      const f = side / Math.sqrt(w * h);
      let job = byImage.get(img);
      if (!job) { job = reduce(img, Math.max(1, Math.round(w * f)), Math.max(1, Math.round(h * f))); byImage.set(img, job); }
      jobs.push(job.then((out) => { if (out) { tex.image = out; tex.needsUpdate = true; } }));
    }
  });
  await Promise.all(jobs);
}

let draco: any = null;
/** The one Draco decoder (wasm, the files bundled with three): tilesets, and
 *  the Space's glb models (a web version is Draco-compressed). */
export function dracoFor(E: any, T: any): any {
  if (draco) return draco;
  const manager = new E.THREE.LoadingManager();
  manager.setURLModifier((u: string) => T.DRACO_FILES[String(u).split("/").pop() ?? ""] ?? u); // paths:url
  draco = new T.DRACOLoader(manager);
  draco.setDecoderPath("draco/");
  // MICRO-PX7 · no `setDecoderConfig({ type: "wasm" })` any more: deprecated
  // since r185 (a warning on every page, removed in r194), and wasm is
  // DRACOLoader's own choice wherever WebAssembly exists (r187 `_initDecoder`)
  return draco;
}

let ktx2: any = null;
/** MICRO-OTTIMIZZA-1 · the one KTX2 loader of the page (`KHR_texture_basisu`,
 *  gltfpack's `-tc`): its Basis transcoder served as the Draco decoder is —
 *  bundled with three, asked beside tiles3d.js, never a CDN. What the GPU can
 *  take (ASTC, ETC, BC…) is asked once, of the first renderer: every renderer
 *  of a page sits on the same GPU. */
export function ktx2For(E: any, T: any, renderer: any): any {
  if (ktx2 || !T.KTX2Loader || !T.BASIS_FILES) return ktx2;
  const manager = new E.THREE.LoadingManager();
  manager.setURLModifier((u: string) => T.BASIS_FILES[String(u).split("/").pop() ?? ""] ?? u); // paths:url
  ktx2 = new T.KTX2Loader(manager);
  ktx2.setTranscoderPath("basis/");
  try { ktx2.detectSupport(renderer); } catch { /* no WebGL here: the textures will say so */ }
  return ktx2;
}

/** MICRO-OTTIMIZZA-1 · a glTF loader that reads what gltfpack writes: Draco
 *  (EM Tools' web versions), meshopt (`EXT_meshopt_compression`), KTX2
 *  (`KHR_texture_basisu`); quantised attributes (`KHR_mesh_quantization`) need
 *  nothing, three reads them. */
export function withDecoders(loader: any, E: any, T: any, renderer: any): any {
  if (T.DRACOLoader) loader.setDRACOLoader(dracoFor(E, T));
  if (T.MeshoptDecoder) loader.setMeshoptDecoder(T.MeshoptDecoder);
  const k = renderer ? ktx2For(E, T, renderer) : null;
  if (k) loader.setKTX2Loader(k);
  return loader;
}

/** A tile's level: an implicit tile's own (`{level}` of its URI, 0 = the root
 *  of the octree/quadtree); in an explicit tree, 0 for the first tile with
 *  content. Measured on 3DSC's `sarcofago_v3_baseline`: content only at level 2
 *  (`native_backend_info.txt`: «LOD mode: False») — the level says so. */
const levelOf = (tile: any): number => tile?.implicitTilingData
  ? Number(tile.implicitTilingData.level ?? 0)
  : Math.max(0, (tile?.internal?.depthFromRenderedParent ?? 1) - 1);

/**
 * The tileset at `url`, for a scene whose camera and renderer are given.
 * `E` is the engine (`engine()`), `T` the tiles engine (`tilesEngine()`).
 */
export function createTilesLayer(E: any, T: any, url: string, camera0: any, renderer: any,
                                 opts: TilesOptions = {}): TilesLayer {
  const { THREE } = E;
  /** MICRO-TR1 · the source as given (the footprint's cache key; `url` becomes the archive's base) */
  const srcUrl = url;
  // RISORSA-FILE · a `.3tz`: the tileset is asked under a base nobody serves,
  // and the plugin answers every file of it from the archive — opened from its
  // end (the index), then each tile at its offset (tiles3tz.ts)
  let archivePlugin: any = null;
  let archiveSrc: any = null;
  if (opts.source && T.Tiles3tzPlugin) {
    const base = T.archiveBase();
    archivePlugin = new T.Tiles3tzPlugin(Promise.resolve(opts.source), base);
    url = `${base}tileset.json`;
  } else if ((opts.archive || isArchive3tzUrl(url)) && T.Tiles3tzPlugin) {
    const base = T.archiveBase();
    // MICRO-SPAZIO-FIRMATO · a .3tz of the room's store is read signed
    // MICRO-SEG25 · opened once for the page (the read-ahead may have done it)
    const archive = openArchiveShared(T, url).then(({ src, archive: a }) => { archiveSrc = src; return a; });
    // MICRO-OTTIMIZZA-3 · its tiles kept on disk under the archive's identity
    archivePlugin = new T.Tiles3tzPlugin(archive, base, tileCache());
    url = `${base}tileset.json`;
  }
  const tiles = new T.TilesRenderer(url);
  if (archivePlugin) tiles.registerPlugin(archivePlugin);
  // MICRO-OTTIMIZZA-3 · a folder's files over HTTP: from the persistent tile
  // cache when fresh or still the same (a HEAD on the ETag) — after the
  // archive's plugin, before the room's road, whose signed fetch it is handed
  else if (!opts.source && /^https?:/i.test(url)) tiles.registerPlugin(new TileCachePlugin(tileCache(), roadFetch));
  // MICRO-SPAZIO-FIRMATO · a tileset in the room's store: its files signed
  tiles.registerPlugin(new NodeRoadTilesPlugin());
  tiles.registerPlugin(new T.ImplicitTilingPlugin());
  // RISORSA-FILE · Draco-compressed tiles (TempluMare's b3dm): ONE decoder for
  // the page, its two files served from the engine's own (never a CDN)
  // MICRO-OTTIMIZZA-1 · …and meshopt and KTX2 tiles, the same decoders as the
  // models'; the plugin must not dispose the page's shared loaders
  // MICRO-PF1 · the side of a tile's textures, known before the first tile: its
  // JPEG/PNG pictures are decoded at that side (`tile-image-side.ts`)
  const mb = Math.max(64, opts.memoryMB ?? 400);
  // MICRO-ME2 · the side at the entry: the ceiling's step (1024 / 2048 / 4096), bounded by canvas and GPU.
  // Read at each picture from the cache the layer has NOW: the scene's shared cache
  // takes the machine's ceiling when the bridge says it, after the layer was built
  const canvasSide = () => Math.max(renderer?.domElement?.width ?? 0, renderer?.domElement?.height ?? 0, 1024);
  const gpuMax = Number(renderer?.capabilities?.maxTextureSize ?? 16384);
  const texStats: TilesStatus["textures"] & { decodedReduced?: number } = { reduced: 0, largest: 0, max: 0, ceilingMB: mb };
  const texSide = (): number => {
    if (opts.textureMax) { texStats.max = opts.textureMax; texStats.by = "chosen"; return opts.textureMax; }
    const ceiling = Number(tiles.lruCache?.maxBytesSize) > 0 ? Number(tiles.lruCache.maxBytesSize) : mb * 1024 * 1024;
    const e = textureEntryFor(canvasSide(), ceiling, gpuMax);
    texStats.max = e.side; texStats.by = e.by; texStats.ceilingMB = Math.round(ceiling / 1048576);
    return e.side;
  };
  // MICRO-ME2 · the pictures decoded and reduced in workers (every engine), in
  // strips when this renderer can take them; the old way where workers cannot
  const decodeOff = (globalThis as { __EM_TILES_DECODE_AT_SIDE__?: boolean }).__EM_TILES_DECODE_AT_SIDE__ === false;
  const uploadOn = (globalThis as { __EM_TILES_UPLOAD__?: boolean }).__EM_TILES_UPLOAD__ !== false;
  const stripsOk = uploadOn && canStripFor(renderer);
  if (T.DRACOLoader && T.GLTFExtensionsPlugin) tiles.registerPlugin(new T.GLTFExtensionsPlugin({
    dracoLoader: dracoFor(E, T), meshoptDecoder: T.MeshoptDecoder ?? null,
    ktxLoader: ktx2For(E, T, renderer), autoDispose: false,
    plugins: decodeOff || (!decodePool() && !decodeAtSideSupported())
      ? [] : [decodeAtSidePlugin(texSide, texStats, () => stripsOk)] }));
  // MICRO-PX7 · a tileset of Gaussian splats: their plugin parses the glTF
  // tiles that carry KHR_gaussian_splatting (the others it leaves to the loader)
  for (const p of opts.plugins ?? []) tiles.registerPlugin(p);
  // Z-up → Y-up: the one rotation (see the header)
  tiles.group.rotation.x = -Math.PI / 2;
  let camera = camera0;
  tiles.setCamera(camera);
  tiles.setResolutionFromRenderer(camera, renderer);
  if (opts.lruCache) {
    // MICRO-TIL06 (T5) · the scene's cache: its ceiling is not this layer's to set
    opts.lruCache.unloadPriorityCallback ??= tiles.lruCache.unloadPriorityCallback;
    tiles.lruCache = opts.lruCache;
  } else {
    tiles.lruCache.maxBytesSize = mb * 1024 * 1024;
    tiles.lruCache.minBytesSize = Math.round(mb * 0.75) * 1024 * 1024;
    // MICRO-ME1 · the layer's own cache guarded as the scene's is (a band, the
    // tiles on their way counted, a tile let go not taken back for the same view)
    guardCache(tiles.lruCache, { view: () => cameraMark(camera.matrixWorld.elements),
      sameView: (a, b, t) => sameCameraView(a, b, tileDistance(t)) });
  }
  /** MICRO-ME1 · the renderer's refusals (the cache full), summed between two governor's samples */
  let refusedAcc = 0;
  // MICRO tileset dritto e nitido · the ancestors are not kept loaded under
  // their children: with it on (the renderer's default) every tile on the way
  // down was downloaded and held — 1.1 GB for 3 tiles of the Basilica
  tiles.loadAncestors = false;
  // the textures, reduced as each tile arrives (before the renderer counts its bytes)
  // (texSide, texStats: above, with the glTF plugins)
  // MICRO-ERRORE-GEOMETRICO p.3 · …then the pages of the tile stacked into one primitive
  const mergeOn = opts.mergePages ?? (globalThis as { __EM_TILES_MERGE__?: boolean }).__EM_TILES_MERGE__ !== false;
  const mergeStats: MergeStats = { tiles: 0, before: 0, after: 0, ms: 0 };
  tiles.registerPlugin({ name: "EM_TEXTURE_SIDE", processTileModel: async (scene: any) => {
    await reduceTextures(scene, texSide(), texStats);
    if (mergeOn) { try { mergeTilePages(THREE, scene, mergeStats); } catch { /* the tile as it came */ } }
    // MICRO-ME2 · its textures on the GPU a few ms per frame, before it is shown
    if (uploadOn && renderer) await uploaderFor(renderer).upload(scene, THREE);
  } });
  // MICRO-ERRORE-GEOMETRICO · the error: the governor's unless the person chose
  let errChoice: ErrorChoice = normaliseErrorChoice(opts.errorChoice);
  let autoPx = Number(opts.errorTarget) > 0 ? Number(opts.errorTarget) : 16;
  let autoWhy = "start";
  let autoInfo: { start: number; memoryBound: boolean } | null = null;
  const applyError = () => { tiles.errorTarget = errChoice === "auto" ? autoPx : errChoice; };
  applyError();

  let mode: RefineMode = opts.mode ?? "manual";
  // MICRO-PX3 · the focus: a box in the group's frame (the tiles' volumes are there)
  let focusLocal: any = null;
  const focusTmp = new THREE.Box3();
  const meetsFocus = (tile: any): boolean => {
    const bv = tile?.engineData?.boundingVolume;
    if (!bv || !focusLocal) return false;
    try { bv.getAABB(focusTmp); } catch { return true; }
    return focusTmp.intersectsBox(focusLocal);
  };
  let leafRead: ReturnType<TilesLayer["leaves"]> | null = null;
  const asked = new Set<any>();
  const history: any[] = [];
  /** every tile whose model is loaded, by its scene (`load-model` / `dispose-model`).
   *  MICRO-PF4b · what is loaded is read HERE, never by `tiles.forEachLoadedModel`:
   *  that walks the whole tree the renderer knows (Templu Mare 2013: 11 ms a call
   *  in the desktop app, 25 at most) and `status()` runs three times or more at
   *  every tile that comes or goes — a close orbit held the page 15 s after the
   *  camera stopped, the tiles downloaded and waiting for it */
  const sceneToTile = new Map<any, any>();
  /** MICRO-PT28 H · the smooth surfaces: on, and the bytes each tile's normals hold */
  let smoothOn = false;
  const smoothBytes = new Map<any, number>();
  const missing: string[] = [];
  let tileError: TilesStatus["tileError"] = null;
  let failed: string | null = null;
  let deepest = 0;
  let rootReady = false;
  const listeners: Array<() => void> = [];
  const changed = () => { for (const l of listeners) l(); };
  const base = url.replace(/[^/]*$/, "");
  const rel = (u: string) => {
    const s = String(u);
    const abs = new URL(base, document.baseURI).href;
    return s.startsWith(abs) ? s.slice(abs.length) : s;
  };

  // MANUAL: the error the traversal reads — 0 (stay) unless the tile was asked
  // for; frustum and distance stay the renderer's, so a tile out of view is
  // still culled and the nearest still loads first
  // …and a tile with NOTHING TO SHOW goes on down by itself: the root of what
  // is seen is the first level with content (a 3DSC tileset without LODs has
  // it only at the leaves — measured, `sarcofago_v3_baseline`)
  const viewError = tiles.calculateTileViewError.bind(tiles);
  // MICRO tileset dritto e nitido · the errors' multiplier (automatic mode)
  let scaleChoice: number | "auto" = opts.errorScale ?? "auto";
  let ge: GeErrors | null = null;
  const geOf = (rootTile: any): GeErrors | null => {
    if (!rootTile) return null;
    const root = Number(rootTile.geometricError ?? 0);
    const diagonal = volumeDiagonal(rootTile.boundingVolume);
    const est = estimateErrorScale(root, diagonal);
    return { root, diagonal, small: est.small, scale: scaleChoice === "auto" ? est.scale : scaleChoice, auto: scaleChoice === "auto" };
  };
  tiles.calculateTileViewError = (tile: any, target: any) => {
    viewError(tile, target);
    if (mode === "manual") {
      target.error = asked.has(tile) || !tile.internal?.hasRenderableContent ? 1e9 : 0;
      // MICRO-OTTIMIZZA-2 · a child of an EMPTY root that refines by ADD (the
      // form of Obj2Tiles with --no-root-content): the renderer skips a child
      // of an ADD tile whose error, scaled by its parent's, meets the target
      // (Cesium's optimisation) — with 0 here the first level never came, and
      // the Viewer showed nothing. Under the target, over it once scaled: the
      // child is drawn and not refined.
      const parent = tile.parent;
      if (target.error === 0 && parent?.refine === "ADD" && !parent.internal?.hasRenderableContent) {
        target.error = (tiles.errorTarget ?? 16) * 0.75;
      }
    }
    else if (ge && ge.scale !== 1) target.error *= ge.scale;
    // MICRO-PX3 · under the focus every tile with children refines: the leaves come
    if (focusLocal && (tile.children?.length || tile.internal?.hasUnrenderableContent) && meetsFocus(tile)) target.error = 1e9;
  };

  tiles.addEventListener("load-model", (e: any) => {
    sceneToTile.set(e.scene, e.tile);
    // MICRO-PT28 H · a tile that comes while the surfaces are smooth is smoothed
    if (smoothOn) smoothBytes.set(e.scene, applySmooth(e.scene, true, THREE.BufferAttribute));
    deepest = Math.max(deepest, levelOf(e.tile));
    // MICRO-TR1 · a coarse tile come: the footprint is read now, before a finer
    // level lets it go (a REPLACE parent leaves the memory once its children are in)
    if (levelOf(e.tile) <= 2 && !fpLocal) setTimeout(() => { try { footprintNow(true); } catch { /* the box stays */ } }, 0);
    changed();
  });
  tiles.addEventListener("dispose-model", (e: any) => { sceneToTile.delete(e.scene); smoothBytes.delete(e.scene); changed(); });
  tiles.addEventListener("load-error", (e: any) => {
    if (e.tile == null) failed = rel(String(e.url ?? url));
    else {
      const f = rel(String(e.url ?? ""));
      if (f && !missing.includes(f)) missing.push(f);
      const why = e.error instanceof Error ? e.error.message : String(e.error ?? "");
      tileError ??= { file: f || String(e.tile?.content?.uri ?? "?"), message: why.slice(0, 300) };
    }
    changed();
  });
  tiles.addEventListener("tiles-load-end", changed);
  // the root's VOLUME is known before any tile: the viewer frames it then — a
  // camera that does not see the root would never ask for a tile (measured:
  // 3DSC's `blocco_v13_real_lod` sits behind a camera left at the origin)
  tiles.addEventListener("load-root-tileset", (e: any) => {
    rootReady = true;
    const r = e?.tileset?.root ?? {};
    ge = geOf(r);
    rootJson = { transform: Array.isArray(r.transform) && r.transform.length === 16 ? r.transform.map(Number) : null,
                 boundingVolume: r.boundingVolume ?? null };
    applyRelocation();
    changed();
  });
  // MICRO tileset, shift e epoche · the frame: the group's matrix becomes
  // Rx(−90°)·A·W⁻¹ — W the root's written transform, A the true one in the
  // study's frame — so a tile lands at Rx·A·p; three composes in doubles, and
  // W⁻¹·W cancels the 6 000 km of a geocentric root to the nanometre
  let rootJson: { transform: number[] | null; boundingVolume: unknown } | null = null;
  let relocKey = opts.relocate?.key ?? "";
  let relocFn: RelocateFn | null = opts.relocate?.fn ?? null;
  let relocState: { key: string; residual_max_m: number | null; error?: string; via?: string; bridgeError?: string; heights?: RelocationHeights } | null = null;
  let placed: TilesStatus["placed"] = "written";
  /** MICRO-PF3 · the bridge is computing where the tileset stands: no tile is
   *  asked meanwhile. Measured (the Basilica in the desktop app, WebKit): the
   *  frames of that wait saw it CENTRED around the camera still at its start,
   *  asked its finer tiles, and those came for 12–40 s more (17 tiles, 8192²
   *  textures decoded on the page's thread, 846 MB) though none was ever shown */
  let relocPending = false;
  const setGroup = (m: any) => {
    tiles.group.matrixAutoUpdate = false;
    tiles.group.matrix.copy(m);
    tiles.group.matrix.decompose(tiles.group.position, tiles.group.quaternion, tiles.group.scale);
    tiles.group.matrixWorldNeedsUpdate = true;
    tiles.group.updateMatrixWorld(true);
  };
  /** as written, unless the root puts it on the Earth: then CENTRED — Rx(−90°)·W⁻¹,
   *  the root's frame out whole (translation and rotation), the geometry upright in its own */
  const asWritten = () => {
    if (rootJson && onEarth(rootJson.transform)) {
      setGroup(new THREE.Matrix4().makeRotationX(-Math.PI / 2).multiply(new THREE.Matrix4().fromArray(rootJson.transform).invert()));
      placed = "centred";
      return;
    }
    tiles.group.matrixAutoUpdate = true;
    tiles.group.position.set(0, 0, 0);
    tiles.group.rotation.set(-Math.PI / 2, 0, 0);
    tiles.group.scale.set(1, 1, 1);
    tiles.group.updateMatrix();
    tiles.group.updateMatrixWorld(true);
    placed = "written";
  };
  const applyRelocation = () => {
    const key = relocKey;
    relocPending = false;
    if (!key || !relocFn) { asWritten(); relocState = null; return; }
    if (!rootJson) return;
    if (!rootJson.transform) { asWritten(); relocState = { key, residual_max_m: null, error: "no-transform" }; changed(); return; }
    const W = new THREE.Matrix4().fromArray(rootJson.transform);
    // until the answer: centred (upright), not on the equator — and nothing asked
    asWritten();
    relocPending = true;
    void relocFn(rootJson).then((res) => {
      if (key !== relocKey) return;
      relocPending = false;
      if (!res.ok || !res.transform || res.transform.length !== 16) {
        asWritten();
        relocState = { key, residual_max_m: null, error: res.error ?? "refused" };
      } else {
        setGroup(new THREE.Matrix4().makeRotationX(-Math.PI / 2)
          .multiply(new THREE.Matrix4().fromArray(res.transform))
          .multiply(W.clone().invert()));
        placed = "relocated";
        relocState = { key, residual_max_m: typeof res.residual_max_m === "number" ? res.residual_max_m : null,
          ...(res.via ? { via: res.via } : {}), ...(res.bridgeError ? { bridgeError: res.bridgeError } : {}),
          ...(res.heights ? { heights: res.heights } : {}) };
      }
      leafRead = null;
      changed();
    }, () => {
      // a fit that threw: centred, as a refusal (never a layer that waits for ever)
      if (key !== relocKey) return;
      relocPending = false;
      asWritten();
      relocState = { key, residual_max_m: null, error: "refused" };
      changed();
    });
  };
  tiles.addEventListener("load-tileset", changed);

  const tileOf = (obj: any): any | null => {
    for (let o = obj; o; o = o.parent) {
      const t = sceneToTile.get(o);
      if (t) return t;
    }
    return null;
  };
  const descends = (t: any, from: any): boolean => {
    for (let p = t?.parent; p; p = p.parent) if (p === from) return true;
    return false;
  };

  // MICRO tileset dritto e nitido · a loaded tile the view no longer uses,
  // whose children are loaded and used, leaves the memory now — not when the
  // cache overflows (REPLACE: the children cover it)
  let frame = 0;
  const releaseAncestors = () => {
    const c = tiles.lruCache;
    if (!c?.itemList) return;
    const loaded = (t: any) => !t.internal?.hasContent || t.internal?.loadingState === LOADED_STATE;
    for (const t of [...c.itemList]) {
      if (c.isUsed(t) || t.refine === "ADD" || !t.internal?.hasRenderableContent || t.internal?.loadingState !== LOADED_STATE) continue;
      const kids = t.children ?? [];
      if (!kids.length || !kids.every(loaded) || !kids.some((k: any) => c.isUsed(k))) continue;
      c.remove(t);
    }
  };

  /** a tile's CONTENT volume (`content.boundingVolume`) as a box in the
   *  tileset's group, or null when it declares none (its tile's transform:
   *  `engineData.transform`; a region is read by the renderer's own volume) */
  const contentAabb = (t: any, world: any): any | null => {
    const bv = t?.content?.boundingVolume;
    const tm = t?.engineData?.transform;
    if (!bv || !tm) return null;
    // the corners carried into the WORLD before the box is taken: a box aligned
    // in its tile's frame (east-north-up) is not aligned in ECEF, and an AABB
    // taken there swells by the rotation (123×132×134 m for 72×86×10, measured)
    const m = world.clone().multiply(tm);
    const out = new THREE.Box3();
    if (Array.isArray(bv.box) && bv.box.length === 12) {
      const [cx, cy, cz, ...h] = bv.box as number[];
      for (let i = 0; i < 8; i++) {
        const s = [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1];
        out.expandByPoint(new THREE.Vector3(
          cx + s[0] * h[0] + s[1] * h[3] + s[2] * h[6],
          cy + s[0] * h[1] + s[1] * h[4] + s[2] * h[7],
          cz + s[0] * h[2] + s[1] * h[5] + s[2] * h[8]).applyMatrix4(m));
      }
      return out;
    }
    if (Array.isArray(bv.sphere) && bv.sphere.length === 4) {
      const [x, y, z, r] = bv.sphere as number[];
      const c = new THREE.Vector3(x, y, z).applyMatrix4(m);
      const k = r * m.getMaxScaleOnAxis();
      return out.set(c.clone().subScalar(k), c.clone().addScalar(k));
    }
    return null;
  };

  // MICRO-TR1 · the footprint in plan: the hull of the coarsest tiles' vertices
  let fpState: FootprintState = { state: "waiting", key: "" };
  let fpLocal: { key: string; local: number[]; tol: number; low: number[] | null } | null = null;
  let fpWorld: { sig: string; out: { pts: [number, number][]; tol: number; minY: number } } | null = null;
  let fpTry = 0;
  const fpKey = () => `${srcUrl}|${relocKey}|${rootJson ? JSON.stringify(rootJson.boundingVolume ?? null) : ""}`;
  /** the coarsest cover: from the root down, a tile with content is taken (its
   *  children not visited), one without is passed through; null while a branch
   *  is not known yet (an external tileset not read) */
  const coarsest = (): { tiles: any[]; level: number } | null => {
    const out: any[] = [];
    let level = 0, pending = false;
    const walk = (t: any, d: number) => {
      if (pending || out.length > 64 || d > 8) { pending = true; return; }
      if (t.internal?.hasRenderableContent) { out.push(t); level = Math.max(level, d); return; }
      const kids = t.children ?? [];
      if (!kids.length) { if (t.internal?.hasUnrenderableContent) pending = true; return; }
      for (const c of kids) walk(c, d + 1);
    };
    if (!tiles.root) return null;
    walk(tiles.root, 0);
    return pending || !out.length ? null : { tiles: out, level };
  };
  const readFootprint = (key: string) => {
    const cover = coarsest();
    if (!cover) { fpState = { state: "waiting", key, why: "cover" }; return; }
    // a coarse tile not loaded is taken through its children when THEY are (the
    // renderer may go past a root it never needs: Templu Mare's Survey 2015 asks
    // level 1 at once); a REPLACE level covers its parent, an ADD parent's own
    // content is coarse enough, so a loaded cut through the tree is the outline
    const isIn = (t: any) => t.internal?.loadingState === LOADED_STATE && !!t.engineData?.scene;
    const through = (t: any, d: number): any[] | null => {
      if (isIn(t)) return [t];
      const kids = t.children ?? [];
      if (d >= 3 || !kids.length) return null;
      const out: any[] = [];
      for (const c of kids) {
        if (!c.internal?.hasRenderableContent) { if (c.children?.length) { const r = through(c, d + 1); if (!r) return null; out.push(...r); } continue; }
        const r = through(c, d + 1);
        if (!r) return null;
        out.push(...r);
      }
      return out.length ? out : null;
    };
    const taken: any[] = [];
    let deeper = 0;
    for (const t of cover.tiles) {
      const r = through(t, 0);
      if (!r) { fpState = { state: "waiting", key, why: "loading", level: cover.level, tiles: cover.tiles.length }; return; }
      if (r.length !== 1 || r[0] !== t) deeper++;
      taken.push(...r);
      if (taken.length > 256) { fpState = { state: "waiting", key, why: "too-many", level: cover.level, tiles: taken.length }; return; }
    }
    cover.tiles = taken;
    if (deeper) cover.level += 1;
    const t0 = performance.now();
    tiles.group.updateMatrixWorld(true);
    const gw = tiles.group.matrixWorld;
    const inv = gw.clone().invert();
    const meshes: { mesh: any; local: any; ix: any; a: number; b: number }[] = [];
    let total = 0;
    for (const t of cover.tiles) {
      const sc = t.engineData.scene;
      sc.updateMatrixWorld(true);
      sc.traverse((m: any) => {
        const pos = m.isMesh || m.isPoints ? m.geometry?.attributes?.position : null;
        if (!pos?.count || m.visible === false) return;
        // the group's local: a scene in the group has the world above it, one out of it starts at its tile's transform
        const local = sc.parent ? inv.clone().multiply(m.matrixWorld) : m.matrixWorld.clone();
        // only the vertices DRAWN: those the indices name, inside the draw range (a
        // buffer may carry vertices no triangle uses — measured on the Basilica's root)
        const ix = m.geometry.index;
        const dr = m.geometry.drawRange ?? { start: 0, count: Infinity };
        const len = ix ? ix.count : pos.count;
        const a = Math.max(0, dr.start | 0), b = Math.min(len, a + (Number.isFinite(dr.count) ? dr.count : len));
        if (b <= a) return;
        meshes.push({ mesh: m, local, ix, a, b });
        total += b - a;
      });
    }
    if (!total) { fpState = { state: "none", key, why: "no-vertices", level: cover.level, tiles: cover.tiles.length }; fpLocal = { key, local: [], tol: 0, low: null }; return; }
    // at most ~400 000 vertices read: a coarse tile's outline does not need them all
    const stride = Math.max(1, Math.ceil(total / 400000));
    const n = Math.ceil(total / stride) + meshes.length;
    const L = new Float64Array(n * 3), xs = new Float64Array(n), zs = new Float64Array(n);
    const v = new THREE.Vector3();
    let k = 0;
    for (const { mesh, local, ix, a, b } of meshes) {
      const pos = mesh.geometry.attributes.position;
      for (let j = a; j < b && k < n; j += stride) {
        const i = ix ? ix.getX(j) : j;
        v.fromBufferAttribute(pos, i).applyMatrix4(local);
        L[k * 3] = v.x; L[k * 3 + 1] = v.y; L[k * 3 + 2] = v.z;
        v.applyMatrix4(gw);
        xs[k] = v.x; zs[k] = v.z;
        k++;
      }
    }
    // the lowest vertex too (the pit's floor goes under it), by its world height
    let lowI = 0, lowY = Infinity;
    for (let i = 0; i < k; i++) { const y = gw.elements[1] * L[i * 3] + gw.elements[5] * L[i * 3 + 1] + gw.elements[9] * L[i * 3 + 2] + gw.elements[13]; if (y < lowY) { lowY = y; lowI = i; } }
    const low = [L[lowI * 3], L[lowI * 3 + 1], L[lowI * 3 + 2]];
    const { idx, tol } = thinForHull(xs, zs, k);
    const pts = idx.map((i) => Object.assign([xs[i], zs[i]] as P2, { i }));
    const hull = convexHull(pts) as (P2 & { i: number })[];
    const local: number[] = [];
    for (const p of hull) local.push(L[p.i * 3], L[p.i * 3 + 1], L[p.i * 3 + 2]);
    const ms = performance.now() - t0;
    fpLocal = { key, local, tol, low };
    fpState = { state: "tiles", key, ms: +ms.toFixed(1), vertices: k, hull: hull.length, level: cover.level, tiles: cover.tiles.length, tol: +tol.toFixed(3) };
    const rec = { local, low, level: cover.level, tiles: cover.tiles.length, vertices: k, ms: fpState.ms!, tol };
    footprintCache.set(key, rec);
    if (!/^blob:/.test(srcUrl)) try { localStorage.setItem(FOOTPRINT_LS + fpHash(key), JSON.stringify({ ...rec, local: local.map((x) => Math.round(x * 1000) / 1000) })); } catch { /* full: the page's cache */ }
  };
  const footprintNow = (force = false): { pts: [number, number][]; tol: number; minY: number } | null => {
    if (!rootJson || relocPending || (relocKey && relocState?.key !== relocKey)) return null;
    const key = fpKey();
    if (fpLocal?.key !== key) {
      fpLocal = null; fpWorld = null;
      const hit = footprintCache.get(key) ?? (() => {
        try { const r = JSON.parse(localStorage.getItem(FOOTPRINT_LS + fpHash(key)) ?? "null"); return r && Array.isArray(r.local) ? r : null; } catch { return null; }
      })();
      if (hit) {
        footprintCache.set(key, hit);
        fpLocal = { key, local: hit.local, tol: Number(hit.tol) || 0, low: Array.isArray(hit.low) && hit.low.length === 3 ? hit.low : null };
        fpState = { state: "cache", key, ms: hit.ms, vertices: hit.vertices, hull: hit.local.length / 3, level: hit.level, tiles: hit.tiles, tol: hit.tol };
      } else if (fpState.key !== key || fpState.state === "waiting") {
        // read a few times a second at most, not every frame
        if (force || ++fpTry % 10 === 1 || fpState.key !== key) readFootprint(key);
      }
      if (!fpLocal) return null;
    }
    if (fpLocal.local.length < 9) return null;
    // the group and its parents only: its tiles' matrices are not needed here
    tiles.group.updateWorldMatrix(true, false);
    const gw = tiles.group.matrixWorld;
    const sig = gw.elements.map((x: number) => x.toFixed(4)).join(",");
    const was = fpWorld;
    if (was && was.sig === sig) return was.out;
    const v = new THREE.Vector3();
    const pts: [number, number][] = [];
    let minY = Infinity;
    for (let i = 0; i < fpLocal.local.length; i += 3) { v.set(fpLocal.local[i], fpLocal.local[i + 1], fpLocal.local[i + 2]).applyMatrix4(gw); pts.push([v.x, v.z]); minY = Math.min(minY, v.y); }
    if (fpLocal.low) minY = Math.min(minY, v.set(fpLocal.low[0], fpLocal.low[1], fpLocal.low[2]).applyMatrix4(gw).y);
    const out = { pts, tol: fpLocal.tol, minY };
    fpWorld = { sig, out };
    return out;
  };

  const layer: TilesLayer = {
    object: tiles.group,
    update() {
      camera.updateMatrixWorld();
      if (relocPending) return;
      tiles.update();
      refusedAcc += Number(tiles.stats?.refused ?? 0);
      if (++frame % 10 === 0) releaseAncestors();
    },
    setMode(m) {
      if (m === mode) return;
      if (m === "manual") {
        // «si resta al livello caricato»: what is refined now is what was asked
        asked.clear();
        history.length = 0;
        const walk = (t: any) => {
          const kids = t.children ?? [];
          const shown = kids.some((c: any) => c.traversal?.used);
          if (t.traversal?.used && shown) { asked.add(t); history.push(t); }
          for (const c of kids) walk(c);
        };
        if (tiles.root) walk(tiles.root);
      }
      mode = m;
      changed();
    },
    mode: () => mode,
    refineAt(obj) {
      const t = tileOf(obj);
      if (!t) return "none";
      // an implicit tile's children are made when its subtree is read: a tile
      // whose level is below the tree's declared depth can still have them
      const implicitMore = !!t.implicitTilingData
        && levelOf(t) < ((t.implicitTilingData.root?.implicitTiling?.availableLevels ?? 1) - 1);
      if (!(t.children?.length) && !implicitMore) return "leaf";
      if (asked.has(t)) return "refined";
      asked.add(t);
      history.push(t);
      changed();
      return "refined";
    },
    coarsen() {
      const t = history.pop();
      if (!t) return false;
      asked.delete(t);
      // what was asked under it goes with it
      for (const x of [...asked]) if (descends(x, t)) asked.delete(x);
      for (let i = history.length - 1; i >= 0; i--) if (!asked.has(history[i])) history.splice(i, 1);
      changed();
      return true;
    },
    status() {
      let lo = Infinity, hi = -Infinity, visible = 0;
      for (const t of tiles.visibleTiles as Set<any>) {
        if (!t.engineData?.scene) continue;
        visible++;
        const l = levelOf(t);
        lo = Math.min(lo, l); hi = Math.max(hi, l);
      }
      const loaded = sceneToTile.size;
      const s = tiles.stats ?? {};
      let sb = 0;
      for (const b of smoothBytes.values()) sb += b;
      return {
        smooth: smoothOn, smoothBytes: sb,
        mode, level: visible ? [lo, hi] : null, depth: deepest, loaded, visible,
        bytes: Number(tiles.lruCache?.cachedBytes ?? 0), missing: missing.slice(), tileError, failed,
        asked: asked.size, busy: (s.downloading ?? 0) + (s.parsing ?? 0) + (s.queued ?? 0) > 0,
        maxBytes: Number(tiles.lruCache?.maxBytesSize ?? 0), placed, ge, textures: { ...(texSide(), texStats), ...(() => { const w = workerDecodeStats(); return w ? { workers: w.workers, workerOff: w.off, inWorker: w.inWorker, stripped: w.stripped } : {}; })() },
        ...(uploadOn && renderer ? { upload: { ...uploaderFor(renderer).stats } } : {}),
        error: { px: Number(tiles.errorTarget), choice: errChoice, reason: errChoice === "auto" ? autoWhy : "manual",
          ...(autoInfo && errChoice === "auto" ? { start: autoInfo.start, memoryBound: autoInfo.memoryBound } : {}) },
        merge: { ...mergeStats },
        ...((tiles.lruCache as any)?.__emGuard ? { guard: (tiles.lruCache as any).__emGuard.stats() as CacheGuardStats,
          usedBytes: Number((tiles.lruCache as any).__emGuard.usedBytes()) } : {}),
      };
    },
    bounds() {
      // MICRO-FOTO-DOCUMENTI-BBOX D · Metashape's Cesium export is a cubic
      // octree: the ROOT's volume is a cube that holds the region (124.6 m for
      // TempluMare_2013 against ~70×58×19 m of geometry, its centre ~51 m above).
      // What a frame wants is the CONTENT's volume: the root's, else the union of
      // the first level of children that has one; the cube only as a last resort
      const b = new THREE.Box3();
      tiles.group.updateMatrixWorld(true);
      const world = tiles.group.matrixWorld;
      const root = tiles.root;
      let level: any[] = root ? [root] : [];
      for (let depth = 0; level.length && depth < 4; depth++) {
        for (const t of level) { const cb = contentAabb(t, world); if (cb) b.union(cb); }
        if (!b.isEmpty()) return b;
        level = level.flatMap((t) => t.children ?? []);
      }
      if (!tiles.getBoundingBox(b)) return null;
      return b.applyMatrix4(world);
    },
    rootBox() {
      const b = new THREE.Box3();
      if (!tiles.getBoundingBox(b)) return null;
      tiles.group.updateMatrixWorld(true);
      return b.applyMatrix4(tiles.group.matrixWorld);
    },
    resize() { tiles.setResolutionFromRenderer(camera, renderer); },
    setCamera(next: any) {
      if (next === camera) return;
      tiles.deleteCamera?.(camera);
      camera = next;
      tiles.setCamera(camera);
      tiles.setResolutionFromRenderer(camera, renderer);
    },
    onChange(cb) { listeners.push(cb); return () => { const i = listeners.indexOf(cb); if (i >= 0) listeners.splice(i, 1); }; },
    busy() { const s = tiles.stats ?? {}; return (s.downloading ?? 0) + (s.parsing ?? 0) + (s.queued ?? 0) > 0; },
    dispose() {
      listeners.length = 0;
      tiles.dispose();
      tiles.group.removeFromParent?.();
    },
    rest() {
      // a renderer that is not updated keeps its tiles «used» in the cache for
      // ever: they are given back as unused, the first to go when room is needed
      const c = tiles.lruCache;
      tiles.usedSet?.forEach?.((t: any) => c?.markUnused?.(t));
      tiles.usedSet?.clear?.();
      tiles.group.removeFromParent?.();
    },
    cache() { return tiles.lruCache; },
    loadedFiles() {
      const out: string[] = [];
      for (const t of sceneToTile.values()) {
        const u = t?.content?.uri;
        if (u) out.push(String(u));
      }
      return out.sort();
    },
    centreOf(uri) {
      let found: any = null;
      const walk = (t: any) => {
        if (found || !t) return;
        if (t.content?.uri === uri) { found = t; return; }
        for (const c of t.children ?? []) walk(c);
      };
      walk(tiles.root);
      const bv = found?.engineData?.boundingVolume;
      if (!bv) return null;
      const b = new THREE.Box3();
      bv.getAABB(b);
      tiles.group.updateMatrixWorld(true);
      return b.applyMatrix4(tiles.group.matrixWorld).getCenter(new THREE.Vector3());
    },
    contentBox() {
      const b = new THREE.Box3();
      tiles.group.updateMatrixWorld(true);
      // only the tiles IN the scene: a loaded tile that is not shown has no
      // parent, and its box would be read in its own glTF frame
      for (const sc of sceneToTile.keys()) if (sc.parent) b.expandByObject(sc);
      return b.isEmpty() ? null : b;
    },
    boxOf(uri) {
      let box: any = null;
      tiles.group.updateMatrixWorld(true);
      for (const [sc, t] of sceneToTile) if (t?.content?.uri === uri && sc.parent) box = new THREE.Box3().setFromObject(sc);
      return box;
    },
    // with a frame, the root is ready where it will stay: once relocated (or refused)
    rootReady: () => rootReady && !(relocKey && relocState?.key !== relocKey),
    footprint: () => footprintNow(),
    footprintState: () => ({ ...fpState }),
    asking: () => [...(archiveSrc?.describe?.().asking ?? [])],
    relocate(key, fn) {
      const k = fn ? key : "";
      if (k === relocKey) return;
      relocKey = k;
      relocFn = fn;
      applyRelocation();
    },
    relocated: () => {
      const r = relocState ?? (relocKey ? { key: relocKey, residual_max_m: null, error: rootJson ? "pending" : "waiting-root" } : null);
      return r ? { ...r, placed } : null;
    },
    up() {
      if (!rootJson) return null;
      tiles.group.updateMatrixWorld(true);
      const m = tiles.group.matrixWorld.clone();
      if (rootJson.transform) m.multiply(new THREE.Matrix4().fromArray(rootJson.transform));
      const v = new THREE.Vector3(0, 0, 1).transformDirection(m);
      return [v.x, v.y, v.z];
    },
    setSmooth(on) {
      if (smoothOn === !!on) return;
      smoothOn = !!on;
      smoothBytes.clear();
      for (const sc of sceneToTile.keys()) { const b = applySmooth(sc, smoothOn, THREE.BufferAttribute); if (smoothOn) smoothBytes.set(sc, b); }
      changed();
    },
    setErrorScale(v) {
      scaleChoice = v === "auto" || !(Number(v) > 0) ? "auto" : Number(v);
      ge = geOf(tiles.root);
      changed();
    },
    setErrorChoice(v) {
      const c = normaliseErrorChoice(v);
      if (c === errChoice) return;
      errChoice = c;
      applyError();
      changed();
    },
    errorChoice: () => errChoice,
    setAutoError(px, reason, info) {
      if (!(px > 0)) return;
      const moved = Math.abs(px - autoPx) > 1e-6 || (!!info && info.memoryBound !== autoInfo?.memoryBound);
      autoPx = px;
      if (reason) autoWhy = reason;
      if (info) autoInfo = { ...info };
      applyError();
      if (moved && errChoice === "auto") changed();
    },
    takeRefusals() { const r = refusedAcc; refusedAcc = 0; return r; },
    drawCalls() {
      let n = 0;
      for (const t of tiles.visibleTiles as Set<any>) {
        const sc = t.engineData?.scene;
        if (!sc?.parent) continue;
        sc.traverseVisible((o: any) => {
          if (!(o.isMesh || o.isPoints || o.isLine)) return;
          n += Array.isArray(o.material) ? Math.max(1, o.geometry?.groups?.length ?? 1) : 1;
        });
      }
      return n;
    },
    focus(box: any | null) {
      if (!box) { focusLocal = null; changed(); return; }
      tiles.group.updateMatrixWorld(true);
      focusLocal = box.clone().applyMatrix4(tiles.group.matrixWorld.clone().invert());
      changed();
    },
    focusState() {
      const root = tiles.root;
      if (!focusLocal || !root) return null;
      let leaves = 0, loaded = 0, pending = 0, levelLoaded = -1, levelMax = -1;
      const walk = (t: any, depth: number) => {
        if (depth > 64 || !meetsFocus(t)) return;
        const kids = t.children ?? [];
        if (kids.length) { for (const c of kids) walk(c, depth + 1); return; }
        // an external tileset not read yet: its children are still to come
        if (t.internal?.hasUnrenderableContent) { pending++; return; }
        leaves++;
        const lv = levelOf(t);
        levelMax = Math.max(levelMax, lv);
        if (!t.internal?.hasRenderableContent) return;
        if (t.internal.loadingState === LOADED_STATE && t.engineData?.scene) { loaded++; levelLoaded = Math.max(levelLoaded, lv); }
        else pending++;
      };
      walk(root, 0);
      return { leaves, loaded, pending, levelLoaded, levelMax };
    },
    focusMeshes() {
      const out: any[] = [];
      const root = tiles.root;
      if (!focusLocal || !root) return out;
      const walk = (t: any, depth: number) => {
        if (depth > 64 || !meetsFocus(t)) return;
        const kids = t.children ?? [];
        if (kids.length) { for (const c of kids) walk(c, depth + 1); return; }
        const sc = t.engineData?.scene;
        if (sc && t.internal?.loadingState === LOADED_STATE) out.push(sc);
      };
      walk(root, 0);
      return out;
    },
    leaves() {
      leafRead ??= (async () => {
        // the renderer's road: its plugins turn the URL (an archive's base) and fetch it (signed, from the archive)
        const readJson = async (u: string): Promise<Record<string, unknown> | null> => {
          let pu = u;
          tiles.invokeAllPlugins((p: any) => { pu = p.preprocessURL ? p.preprocessURL(pu, null) : pu; });
          try {
            const res = await tiles.invokeOnePlugin((p: any) => p.fetchData && p.fetchData(pu, tiles.fetchOptions));
            if (!(res instanceof Response)) return res ?? null;
            return res.ok ? await res.json() : null;
          } catch { return null; }
        };
        const r = await readLeaves(new URL(url, document.baseURI).href, readJson);
        if (!r) return null;
        tiles.group.updateMatrixWorld(true);
        const m = tiles.group.matrixWorld;
        const world = r.boxes.map((b): Box => {
          const w = new THREE.Box3(new THREE.Vector3(...b[0]), new THREE.Vector3(...b[1])).applyMatrix4(m);
          return [[w.min.x, w.min.y, w.min.z], [w.max.x, w.max.y, w.max.z]];
        });
        return { ...r, boxes: world };
      })();
      return leafRead;
    },
  };
  return layer;
}

/** MICRO-ERRORE-GEOMETRICO · one step of the governor over a scene's tilesets,
 *  after the frame was drawn (`calls`: the renderer's, the whole frame). It
 *  steers the layers refining by themselves whose error is the viewer's; the
 *  others' calls (a layer in «Manuale», the proxies, the globe) are the rest
 *  of the frame, paid first. */
export function governTiles(gov: ErrorGovernor, layers: TilesLayer[], calls: number, now: number): void {
  const governed = layers.filter((l) => l.mode() === "auto" && l.errorChoice() === "auto");
  if (!governed.length) return;
  let tileCalls = 0, bytes = 0, maxBytes = 0, busy = false, refused = 0;
  // MICRO-TIL06 (T5) · layers sharing a cache count its bytes once
  const counted = new Set<unknown>();
  for (const l of governed) {
    tileCalls += l.drawCalls();
    const s = l.status();
    refused += l.takeRefusals?.() ?? 0;
    const c = l.cache?.() ?? l;
    if (!counted.has(c)) {
      counted.add(c);
      // MICRO-ME1 · the bytes the VIEW uses (the guarded cache keeps the others
      // up to its ceiling), and the tiles it held back
      const g = (c as { __emGuard?: CacheGuard }).__emGuard;
      bytes += g ? g.usedBytes() : s.bytes; maxBytes += s.maxBytes;
      if (g) refused += g.takeRefusals();
    }
    busy ||= s.busy;
  }
  const px = gov.sample({ calls, tileCalls, bytes, maxBytes, busy, now, refused });
  const st = gov.state();
  for (const l of governed) l.setAutoError(px, st.reason, { start: st.profile.start, memoryBound: st.memoryBound });
}

/** Bytes as a person reads them. */
export function formatBytes(n: number): string {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} kB`;
  return `${n} B`;
}

export interface TilesBarTexts {
  manual: string;
  auto: string;
  modeTitle: string;
  more: string;
  moreTitle: string;
  less: string;
  lessTitle: string;
  /** the status line, every detail (the tooltip of the short one, and under «Fine tuning») */
  status: (s: TilesStatus) => string;
  /** MICRO-UI2 · the status a person reads: levels · memory used of the
   *  ceiling · the textures' reduction (and what went wrong) */
  statusShort?: (s: TilesStatus) => string;
  /** MICRO-UI2 · the fold of the error's controls (Automatic only): its words,
   *  its tooltip, and the mark when something is set by hand */
  fine?: string;
  fineTitle?: string;
  fineByHand?: string;
  leaf: string;
  noTile: string;
  /** MICRO tileset dritto e nitido · the errors' multiplier: its title, «auto (×16)», «×4» */
  geTitle: string;
  geAuto: (scale: number) => string;
  /** MICRO-ERRORE-GEOMETRICO · the error's control: «auto» (the governor's), the
   *  cursor of «Manuale», the value as read («16 px», with the governor's why),
   *  and the «?»'s words */
  errAuto: string;
  errAutoTitle: string;
  errCursorTitle: string;
  errValue: (px: number, auto: boolean, reason: string) => string;
  errHelp: string;
}

/**
 * The tileset's own controls. MICRO-UI2 (E.D., 1 Dec 2026) · ONE quality
 * command: Automatico | Manuale; in «Manuale» «Più dettaglio qui» (armed: the
 * next click on the model refines the tile under it, and it stays armed to go
 * further down) and «Meno dettaglio» — they are not drawn in «Automatico». The
 * error's own controls (the errors' multiplier, «errore auto» and its cursor),
 * which said «auto» twice more beside the mode, are folded under «Regolazione
 * fine», in «Automatico» only. Then ONE readable status line (levels · memory
 * used of the ceiling · textures reduced), every detail in its tooltip and
 * under the fold. `armed()` is what the viewer asks on a click.
 */
export interface TilesBarHandle { el: HTMLElement; armed(): boolean; picked(what: "refined" | "leaf" | "none"): void; refresh(): void; dispose(): void }
export function tilesBar(layer: TilesLayer, texts: TilesBarTexts): TilesBarHandle {
  const el = document.createElement("div");
  el.className = "tl-bar";
  const seg = document.createElement("span");
  seg.className = "tl-seg";
  seg.setAttribute("role", "group");
  seg.title = texts.modeTitle;
  const modeBtn = (m: RefineMode, label: string) => {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.mode = m;
    b.textContent = label;
    b.addEventListener("click", (e) => { e.stopPropagation(); layer.setMode(m); refresh(); });
    seg.appendChild(b);
    return b;
  };
  const bAuto = modeBtn("auto", texts.auto);
  const bMan = modeBtn("manual", texts.manual);
  const more = document.createElement("button");
  more.type = "button";
  more.className = "tl-more";
  more.dataset.tiles = "more";
  more.textContent = texts.more;
  more.title = texts.moreTitle;
  let armed = false;
  more.addEventListener("click", (e) => { e.stopPropagation(); armed = !armed; refresh(); });
  const less = document.createElement("button");
  less.type = "button";
  less.className = "tl-less";
  less.dataset.tiles = "less";
  less.textContent = texts.less;
  less.title = texts.lessTitle;
  less.addEventListener("click", (e) => { e.stopPropagation(); layer.coarsen(); refresh(); });
  // MICRO tileset dritto e nitido · the errors' multiplier (automatic mode)
  const ge = document.createElement("select");
  ge.className = "tl-ge";
  ge.dataset.tiles = "error-scale";
  ge.title = texts.geTitle;
  for (const v of ["auto", "1", "2", "4", "8", "16", "32", "64"]) {
    const o = document.createElement("option");
    o.value = v;
    o.textContent = v === "auto" ? texts.geAuto(1) : `×${v}`;
    ge.appendChild(o);
  }
  ge.addEventListener("click", (e) => e.stopPropagation());
  ge.addEventListener("change", (e) => { e.stopPropagation(); layer.setErrorScale(ge.value === "auto" ? "auto" : Number(ge.value)); refresh(); });
  // MICRO-ERRORE-GEOMETRICO · the error: the viewer's (the box ticked, the
  // cursor shows its value and cannot be moved) or the person's («Manuale»:
  // the box unticked, the cursor theirs). The cursor runs on log₂ of the pixels.
  const err = document.createElement("span");
  err.className = "tl-err";
  err.dataset.tiles = "error";
  const errLab = document.createElement("label");
  errLab.className = "tl-err-auto";
  errLab.title = texts.errAutoTitle;
  const errBox = document.createElement("input");
  errBox.type = "checkbox";
  errBox.dataset.tiles = "error-auto";
  errLab.append(errBox, document.createTextNode(` ${texts.errAuto}`));
  const errRange = document.createElement("input");
  errRange.type = "range";
  errRange.dataset.tiles = "error-px";
  errRange.min = String(Math.log2(ERROR_MANUAL_MIN));
  errRange.max = String(Math.log2(ERROR_MANUAL_MAX));
  errRange.step = "0.05";
  errRange.title = texts.errCursorTitle;
  const errVal = document.createElement("span");
  errVal.className = "tl-err-v";
  const errQ = document.createElement("button");
  errQ.type = "button";
  errQ.className = "win-help";
  errQ.textContent = "?";
  errQ.title = texts.errHelp;
  errQ.setAttribute("aria-label", texts.errHelp);
  err.append(errLab, errRange, errVal, errQ);
  for (const x of [errLab, errBox, errRange, errQ]) x.addEventListener("click", (e) => e.stopPropagation());
  for (const x of [errRange, errBox]) x.addEventListener("pointerdown", (e) => e.stopPropagation());
  errBox.addEventListener("change", () => {
    // unticked: «Manuale» from the error shown now
    layer.setErrorChoice(errBox.checked ? "auto" : Math.round(layer.status().error.px));
    refresh();
  });
  errRange.addEventListener("input", () => {
    const px = Math.round(2 ** Number(errRange.value));
    layer.setErrorChoice(px);
    errVal.textContent = texts.errValue(px, false, "manual");
  });
  // MICRO-UI2 · the fold: the error's controls and the whole status
  const fine = document.createElement("details");
  fine.className = "tl-fine";
  fine.dataset.tiles = "fine";
  const fineSum = document.createElement("summary");
  fineSum.title = texts.fineTitle ?? "";
  fine.addEventListener("click", (e) => e.stopPropagation());
  fine.addEventListener("pointerdown", (e) => e.stopPropagation());
  const full = document.createElement("p");
  full.className = "tl-status-full";
  const ctl = document.createElement("div");
  ctl.className = "tl-fine-ctl";
  ctl.append(ge, err);
  fine.append(fineSum, ctl, full);
  const line = document.createElement("span");
  line.className = "tl-status";
  line.setAttribute("role", "status");
  let note = "";
  el.append(seg, more, less, line, fine);
  const refresh = () => {
    const s = layer.status();
    const manual = s.mode === "manual";
    bMan.setAttribute("aria-pressed", String(manual));
    bAuto.setAttribute("aria-pressed", String(!manual));
    if (!manual) armed = false;
    more.disabled = !manual;
    less.disabled = !manual || s.asked === 0;
    // MICRO-UI2 · «more / less» belong to «Manuale», the fold to «Automatico»
    more.hidden = less.hidden = !manual;
    fine.hidden = manual;
    more.setAttribute("aria-pressed", String(armed));
    el.classList.toggle("armed", armed);
    el.dataset.mode = s.mode;
    const whole = texts.status(s) + (note ? ` · ${note}` : "");
    line.textContent = (texts.statusShort ? texts.statusShort(s) : texts.status(s)) + (note ? ` · ${note}` : "");
    line.title = whole;
    full.textContent = whole;
    const byHand = s.error.choice !== "auto" || !(s.ge?.auto ?? true);
    fineSum.textContent = `${texts.fine ?? "…"}${byHand && texts.fineByHand ? ` · ${texts.fineByHand}` : ""}`;
    fine.dataset.byHand = String(byHand);
    ge.disabled = manual;
    const autoOpt = ge.options[0];
    if (autoOpt) autoOpt.textContent = texts.geAuto(s.ge?.auto ? s.ge.scale : 1);
    el.dataset.errorScale = String(s.ge?.scale ?? 1);
    const autoErr = s.error.choice === "auto";
    errBox.checked = autoErr;
    errBox.disabled = manual;
    errRange.disabled = manual || autoErr;
    // the cursor only in «Manuale»: the strip stays one line shorter over the scene
    errRange.hidden = autoErr;
    if (document.activeElement !== errRange) errRange.value = String(Math.log2(Math.max(ERROR_MANUAL_MIN, s.error.px)));
    errVal.textContent = texts.errValue(s.error.px, false, s.error.reason);
    errVal.title = texts.errValue(s.error.px, autoErr, s.error.reason);
    el.dataset.errorPx = String(Math.round(s.error.px * 10) / 10);
    el.dataset.errorChoice = String(s.error.choice);
    el.dataset.placed = s.placed;
    line.classList.toggle("bad", !!(s.missing.length || s.failed));
    el.dataset.level = s.level ? `${s.level[0]}-${s.level[1]}` : "";
    el.dataset.loaded = String(s.loaded);
    el.dataset.missing = String(s.missing.length);
  };
  const off = layer.onChange(() => { note = ""; refresh(); });
  refresh();
  return {
    el,
    dispose: () => { off(); armed = false; },
    armed: () => armed,
    picked(what) {
      note = what === "leaf" ? texts.leaf : what === "none" ? texts.noTile : "";
      refresh();
    },
    refresh,
  };
}
