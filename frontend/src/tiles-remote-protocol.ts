/**
 * MICRO-ME4 · the messages between the page (`tiles-remote.ts`) and the tiles'
 * worker (`space-tiles-worker.ts`). Types only, and the pure helpers both
 * sides and the node checks share (`scripts/check-space-thread.mjs`).
 */
import type { ErrorChoice } from "./tiles-error";
import type { RefineMode, TilesStatus, FootprintState } from "./tiles3d";

export interface CamMsg {
  ortho: boolean;
  /** the camera's world matrix and projection, column-major (three's `elements`) */
  mw: number[];
  pm: number[];
  near: number; far: number; zoom: number;
  fov?: number; aspect?: number;
  left?: number; right?: number; top?: number; bottom?: number;
  /** MICRO-PT29 · its number, in the page's own record (not sent) */
  seq?: number;
}

export interface LayerFrame {
  id: number;
  /** the world matrix of the ghost group's parent (the scene's `content`, or a frame group) */
  parent: number[];
  /** the ghost group's own matrix (the page's pose of the tileset): applied
   *  unless the tiles hold their own frame (a relocation) */
  local: number[] | null;
  visible: boolean;
  /** Overlays ▸ «Modelli» */
  opacity: number;
}

export interface RemoteOpenOpts {
  mode?: RefineMode;
  memoryMB?: number;
  archive?: boolean;
  errorScale?: number | "auto";
  errorChoice?: ErrorChoice;
  errorTarget?: number;
}

export type ToWorker =
  | { t: "init"; canvas: OffscreenCanvas; baseURI: string; w: number; h: number; dpr: number; ls: Array<[string, string]>;
      /** a probe's `__EM_TILES_GHOST__ = false`: no ghost sent (to measure what it costs; picking on the tiles is lost) */
      ghosts: boolean;
      /** MICRO-ME5 · the whole Space drawn here: the page sends its scene (`space-mirror.ts`) and keeps no WebGL */
      full?: boolean;
      /** MICRO-ME5 · the GPU queue's knobs in the worker (`tile-gpu-upload.ts uploadTune`) */
      tune?: { stripPx?: number; budgetMs?: number } }
  /** `seq` (MICRO-PT29): the camera's number, the worker says which one it drew (`drawn`) */
  | { t: "frame"; cam: CamMsg; w: number; h: number; dpr: number; layers: LayerFrame[]; ceilingMb: number; seq?: number }
  | { t: "open"; id: number; url: string; opts: RemoteOpenOpts; relocateKey: string | null }
  | { t: "close"; id: number }
  | { t: "rest"; id: number }
  | { t: "call"; id: number; m: string; args: any[]; n?: number }
  | { t: "reply"; n: number; value: any }
  /** MICRO-ME5 · the page's scene: what changed since the last one */
  | ({ t: "scene" } & MirrorFrame)
  /** MICRO-ME5 · the page draws from now on (something the mirror cannot carry): the worker keeps the tiles only */
  | { t: "mirrorOff"; why: string }
  /** MICRO-PT31 · the worker draws the whole Space again (the page let its WebGL go): a NEW mirror, its own lights aside */
  | { t: "mirrorOn"; why: string }
  /** MICRO-ME5 · the page's wheel or pointer is busy: the worker holds its texture uploads for `ms` */
  | { t: "input"; ms: number };

// ── MICRO-ME5 · THE MIRROR: the page's scene, carried to the worker that draws it ──
export type MirrorArray = Float32Array | Float64Array | Int8Array | Int16Array | Int32Array | Uint8Array | Uint16Array | Uint32Array;
export interface MirrorGeom {
  id: number;
  attrs: Array<{ name: string; array: MirrorArray; itemSize: number; normalized: boolean }>;
  index: MirrorArray | null;
  groups: Array<[number, number, number]>;
  drawRange: [number, number];
}
export interface MirrorTex {
  id: number;
  kind: "bitmap" | "data" | "compressed";
  image?: ImageBitmap;
  data?: MirrorArray;
  width?: number; height?: number;
  mipmaps?: Array<{ data: MirrorArray; width: number; height: number }>;
  format?: number; type?: number;
  /** wrapS, wrapT, magFilter, minFilter, anisotropy, colorSpace, generateMipmaps, flipY, premultiplyAlpha, offset, repeat, rotation, center, channel… */
  params: Record<string, any>;
}
/** a material: its three type and its own values (a colour `{c:[r,g,b]}`, a texture `{t:id}`, a vector `{v:[x,y]}`) */
export interface MirrorMat { id: number; type: string; props: Record<string, any> }
export interface MirrorObj {
  id: number;
  kind: "Mesh" | "LineSegments" | "LineLoop" | "Line" | "Points" | "HemisphereLight" | "DirectionalLight" | "AmbientLight" | "PointLight";
  /** geometry; material(s) */
  g?: number; m?: number | number[];
  /** the world matrix, column-major */
  mw: number[];
  vis: boolean;
  ro: number;
  fc: boolean;
  /** a light's colour(s), intensity, the directional's target (world), distance/decay */
  light?: { color: number[]; ground?: number[]; intensity: number; target?: number[]; distance?: number; decay?: number };
}
export interface MirrorFrame {
  geoms: MirrorGeom[];
  texs: MirrorTex[];
  mats: MirrorMat[];
  objs: MirrorObj[];
  /** objects no longer in the scene */
  gone: number[];
  /** disposed on the page: the worker lets its copies go */
  dropGeoms: number[]; dropMats: number[]; dropTexs: number[];
}

export interface GhostAdd {
  gid: number;
  array: Float32Array | Int16Array | Int8Array | Uint16Array | Uint8Array;
  itemSize: number;
  normalized: boolean;
  index: Uint16Array | Uint32Array | null;
  /** the material's side (three's FrontSide 0, BackSide 1, DoubleSide 2) */
  side: number;
  /** MICRO-PT138 · the content is a point cloud (pnts, glTF POINTS): drawn and picked as points, at its size */
  points: { size: number; attenuate: boolean } | null;
  sphere: number[];
  box: number[];
}
/** a mesh shown: its geometry and its matrix relative to the layer's object */
export interface GhostShow { mid: number; gid: number; m: number[] }

export interface RemoteSnap {
  status: TilesStatus;
  mode: RefineMode;
  errorChoice: ErrorChoice;
  busy: boolean;
  rootReady: boolean;
  /** world boxes (the worker's matrices, as the page last sent them): [minx, miny, minz, maxx, maxy, maxz] */
  bounds: number[] | null;
  rootBox: number[] | null;
  contentBox: number[] | null;
  loadedFiles: string[];
  tileBoxes: Record<string, number[]>;
  asking: string[];
  relocated: any;
  up: [number, number, number] | null;
  drawCalls: number;
  focusState: { leaves: number; loaded: number; pending: number; levelLoaded: number; levelMax: number } | null;
  /** the last `focus` call this status answers (the page waits for its own) */
  focusSeq: number;
  focusMeshes?: GhostShow[];
  footprint: { pts: [number, number][]; tol: number; minY: number } | null;
  footprintState: FootprintState;
  refusals: number;
  guard: { used: number; refused: number } | null;
  /** the tiles' own matrix (a relocation), null when the page's pose rules */
  group: number[] | null;
  /** the worker's frames since the last status: how many, their average and longest ms */
  frameMs: { n: number; avg: number; max: number } | null;
  calls: number; textures: number; geometries: number;
  /** MICRO-ME5 · the resources the worker fetched since its last status (names only; the page keeps them for its probes) */
  fetched?: string[];
  /** MICRO-ME5 · the worker's upload knobs, and how many pumps a hold skipped */
  tune?: { stripPx: number; budgetMs: number; holdUntil: number; held: number };
}

export type FromWorker =
  | { t: "ready"; ok: true; gpu: string; raf: boolean; exts?: string[] }
  | { t: "ready"; ok: false; why: string }
  | { t: "frame"; id: number; adds: GhostAdd[]; shows: GhostShow[]; hides: number[]; snap?: RemoteSnap }
  | { t: "drop"; gids: number[] }
  | { t: "changed"; id: number }
  | { t: "rpc"; n: number; id: number; m: "relocate"; args: any[] }
  | { t: "reply"; n: number; value: any }
  | { t: "ls"; k: string; v: string }
  | { t: "error"; why: string }
  /** MICRO-PT29 · a frame drawn: the number of the camera it was drawn with, and the frames drawn so far
   *  (sent when the camera changed, else at most four times a second) */
  | { t: "drawn"; seq: number; draws: number }
  /** MICRO-ME5 · what the worker's renderer drew in its last frame (the page's `renderer.info`), ≤ 10 a second */
  | { t: "info"; calls: number; triangles: number; points: number; lines: number; geometries: number; textures: number; programs: number; ms: number; mirror: number };

/** MICRO-PT29 · which camera the page draws its own scene with while the worker draws the tiles: the one the
 *  worker will draw in this same frame — the page's newest (`camSeq`) less the worker's lag (the largest of its
 *  last words: how many cameras beyond the one it drew the page had sent), never older than the last it drew.
 *  null: the page's own camera (the worker in step). */
export function syncTarget(camSeq: number, drawnSeq: number, lags: readonly number[]): number | null {
  const lag = lags.length ? Math.max(0, Math.min(4, Math.max(...lags))) : 0;
  const want = Math.max(drawnSeq, camSeq - lag);
  return want >= camSeq || want <= 0 ? null : want;
}

/** What the page can tell without starting a worker: the parts a tileset in a
 *  worker needs. WebGL2 on an OffscreenCanvas is known only by trying (the
 *  worker's `ready`). */
export interface ThreadSupport { worker: boolean; offscreen: boolean; transfer: boolean }
export function threadSupport(g: any = globalThis): ThreadSupport {
  return {
    worker: typeof g.Worker === "function",
    offscreen: typeof g.OffscreenCanvas === "function",
    transfer: typeof g.HTMLCanvasElement === "function" && typeof g.HTMLCanvasElement.prototype?.transferControlToOffscreen === "function",
  };
}

/** Which thread draws a tileset: the worker only when it is wanted (the
 *  Preferences, or a probe's `__EM_SPACE_THREAD__`), the page has the parts,
 *  the worker did not fail, and the tileset is one the worker can read by
 *  itself — not a dropped folder (its reader is the page's), not a file of the
 *  node's store (its bearer is the page's), not a tileset of Gaussian splats
 *  (their renderer and sort are the page's). */
export function tilesThread(o: { wanted: boolean; support: ThreadSupport; failed: string | null;
    source: boolean; nodeOwned: boolean; splats: boolean }): { thread: "worker" | "page"; why: string } {
  if (!o.wanted) return { thread: "page", why: "off" };
  if (!o.support.worker || !o.support.offscreen || !o.support.transfer) return { thread: "page", why: "unsupported" };
  if (o.failed) return { thread: "page", why: "failed" };
  if (o.source) return { thread: "page", why: "source" };
  if (o.nodeOwned) return { thread: "page", why: "node" };
  if (o.splats) return { thread: "page", why: "splats" };
  return { thread: "worker", why: "worker" };
}

/** MICRO-ME5 · step 6: where the Space is drawn in its thread BY DEFAULT — where it was measured a net gain
 *  with no regression (4 Dec 2026, the Basilica): a Mac, in the desktop app (WKWebView), Safari and Chrome/Edge.
 *  Not Firefox (not measured: Playwright's Firefox did not start on the bench), not Windows nor Linux (not
 *  measured), not an iPad (it says «Macintosh» too: told apart by its touch points). */
export function spaceThreadDefault(nav: { userAgent?: string; maxTouchPoints?: number } | undefined = (globalThis as any).navigator): boolean {
  const ua = nav?.userAgent ?? "";
  if (!/Macintosh|Mac OS X/.test(ua) || (nav?.maxTouchPoints ?? 0) > 1) return false;
  if (/Firefox\//.test(ua)) return false;
  return /AppleWebKit\//.test(ua);
}
/** …and the switch as the person left it: `spaceThread` "on"/"off" (a choice), else ME4's `spaceWorker`
 *  turned on by hand (it was off by default: `true` is a choice), else the default */
export function spaceThreadWanted(v: { spaceThread?: "on" | "off"; spaceWorker?: boolean } | null | undefined, def: boolean): boolean {
  if (v?.spaceThread === "on") return true;
  if (v?.spaceThread === "off") return false;
  if (v?.spaceWorker === true) return true;
  return def;
}
