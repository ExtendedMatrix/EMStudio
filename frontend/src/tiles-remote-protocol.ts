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
      ghosts: boolean }
  | { t: "frame"; cam: CamMsg; w: number; h: number; dpr: number; layers: LayerFrame[]; ceilingMb: number }
  | { t: "open"; id: number; url: string; opts: RemoteOpenOpts; relocateKey: string | null }
  | { t: "close"; id: number }
  | { t: "rest"; id: number }
  | { t: "call"; id: number; m: string; args: any[]; n?: number }
  | { t: "reply"; n: number; value: any };

export interface GhostAdd {
  gid: number;
  array: Float32Array | Int16Array | Int8Array | Uint16Array | Uint8Array;
  itemSize: number;
  normalized: boolean;
  index: Uint16Array | Uint32Array | null;
  /** the material's side (three's FrontSide 0, BackSide 1, DoubleSide 2) */
  side: number;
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
}

export type FromWorker =
  | { t: "ready"; ok: true; gpu: string; raf: boolean }
  | { t: "ready"; ok: false; why: string }
  | { t: "frame"; id: number; adds: GhostAdd[]; shows: GhostShow[]; hides: number[]; snap?: RemoteSnap }
  | { t: "drop"; gids: number[] }
  | { t: "changed"; id: number }
  | { t: "rpc"; n: number; id: number; m: "relocate"; args: any[] }
  | { t: "reply"; n: number; value: any }
  | { t: "ls"; k: string; v: string }
  | { t: "error"; why: string };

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
