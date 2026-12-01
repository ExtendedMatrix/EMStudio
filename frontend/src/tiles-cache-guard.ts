/**
 * MICRO-ME1 (E.D., 1 Dec 2026: «quando la memoria dei tileset supera il tetto,
 * lo Spazio carica e scarica tile di continuo e tutta l'interfaccia rallenta»)
 * · a guard over the tiles' cache (3DTilesRendererJS's `LRUCache`), pure (no
 * three, no DOM): `scripts/check-tiles-cache-guard.mjs` drives the renderer's
 * own cache with it.
 *
 * What the cache did by itself, measured on the Basilica (8192² textures,
 * 1 GB, the desktop app's WebKit): tiles in and out while the camera stood
 * still, the memory up to 1.33 GB, frames of 5.6 s. Three causes:
 *
 *   1. NO TOLERANCE BAND. Every frame the cache let go of the tiles not in
 *      view down to 75 % of its ceiling, even far under it: turning the camera
 *      threw away what had just been seen, and turning back loaded it again.
 *      Now nothing is let go under the ceiling; over it, the tiles not in view
 *      go until the memory is under `low` (80 %) — and then it stops.
 *   2. A CEILING READ TOO LATE. A tile's bytes are known when it has arrived:
 *      under the ceiling every tile the view asked was requested at once (each
 *      «0 bytes» until parsed) and the cache overshot by half again; the tiles
 *      still arriving were then thrown away, downloaded and decoded for
 *      nothing. Now the tiles on their way count as the average tile, and the
 *      cache says «full» before they come (one at a time always goes).
 *   0. A TILE THROWN AWAY ON ARRIVAL. When a tile had been downloaded and
 *      parsed (on WebKit: its 8192² pictures decoded on the page's thread) and
 *      the cache was full, the renderer discarded it at once («it will be
 *      loaded again later») — and the next frame asked it again: the cycle
 *      itself (`TilesRendererBase`, the `isFull()` after `setLoaded`). The
 *      band (1) keeps the cache near its ceiling, so that happened MORE. Now,
 *      at an arrival on a full cache, the tiles not in view go first; the new
 *      tile is thrown away only when the tiles in view fill the ceiling by
 *      themselves — then the governor hears «memory full» and lowers the
 *      detail. (Keeping every arrival was tried and measured: 1.77 GB on a
 *      1 GB ceiling, all of it in view, the coarser tiles never finding room.)
 *   3. THE SAME TILE AGAIN. A tile thrown away is asked again by the next
 *      frame for the same view. Now a tile let go is not taken back for
 *      `coolMs` (8 s) while the view is the same (`sameView`): the refusal is
 *      counted, and the governor of the error (`tiles-error.ts`) reads it as
 *      memory full — the detail goes down instead of the tiles going round.
 *
 * The guard patches ONE cache instance (the scene's, or a layer's own); the
 * class is the renderer's, untouched.
 */

/** where the camera was: the guard compares two of them (`sameView`) */
export type ViewMark = readonly number[];

export interface CacheGuardOptions {
  /** the band's floor, a fraction of the ceiling: over the ceiling the cache lets go down to it */
  low?: number;
  /** a tile let go is not taken back for this long while the view is the same, ms */
  coolMs?: number;
  now?: () => number;
  /** the camera now (null: unknown — then a let-go tile is never held back) */
  view?: () => ViewMark | null;
  /** is the view `b` the one of `a`? (default: every number within 1 %) */
  sameView?: (a: ViewMark, b: ViewMark, item: unknown) => boolean;
}

export interface CacheGuardStats {
  /** tiles let go FOR MEMORY (the band's pass, or thrown on arrival) — not the
   *  removals the code asks (an ancestor released under its children, a queued
   *  tile the view dropped, a tileset closed) */
  evicted: number;
  /** …of them, asked by the view (used) when they went */
  evictedUsed: number;
  /** a tile let go, asked again for the same view within `coolMs`: refused */
  refusedCool: number;
  /** a tile refused because the tiles on their way would not fit */
  refusedRoom: number;
  /** times the cache went over its ceiling and let go down to the band's floor */
  drains: number;
  /** tiles that arrived on a full cache and were KEPT, room made by letting go of tiles not in view */
  keptOnArrival: number;
  /** …and thrown away all the same: the tiles in view fill the ceiling */
  thrownOnArrival: number;
  /** draining now (a pass lets go down to the floor at once: false between passes) */
  draining: boolean;
}

export interface CacheGuard {
  stats(): CacheGuardStats;
  /** refusals since the last call (cool + room): the governor's memory signal */
  takeRefusals(): number;
  /** the band's floor in bytes (the ceiling × `low`) */
  lowBytes(): number;
  /** the bytes of the tiles the view uses now (the cache holds more: the band keeps the others) */
  usedBytes(): number;
  /** forget the let-go tiles (a tileset closed, the ceiling changed) */
  forget(): void;
}

const defaultSame = (a: ViewMark, b: ViewMark): boolean => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const s = Math.max(1, Math.abs(a[i]!), Math.abs(b[i]!));
    if (Math.abs(a[i]! - b[i]!) > s * 0.01) return false;
  }
  return true;
};

/** Guard `lru` (an `LRUCache` of 3DTilesRendererJS) in place; a second call answers the same guard. */
export function guardCache(lru: any, opts: CacheGuardOptions = {}): CacheGuard {
  if (lru.__emGuard) return lru.__emGuard as CacheGuard;
  const low = Math.min(0.95, Math.max(0.3, opts.low ?? 0.8));
  const coolMs = opts.coolMs ?? 8000;
  const now = opts.now ?? (() => (typeof performance !== "undefined" ? performance.now() : Date.now()));
  const view = opts.view ?? (() => null);
  const same = opts.sameView ?? defaultSame;
  const st: CacheGuardStats = { evicted: 0, evictedUsed: 0, refusedCool: 0, refusedRoom: 0, drains: 0, keptOnArrival: 0, thrownOnArrival: 0, draining: false };
  let refusals = 0;
  /** let-go tiles: when, and the view then */
  let cool = new WeakMap<object, { at: number; mark: ViewMark | null }>();

  const origAdd = lru.add.bind(lru);
  const origIsFull = lru.isFull.bind(lru);
  const lowBytes = () => Math.round(Number(lru.maxBytesSize) * low);
  const pending = (): number => Math.max(0, lru.itemList.length - lru.loadedSet.size);

  // 0 · a tile that has just arrived: the renderer asks «full?» right after
  // `setLoaded(tile, true)`, in the same turn, to throw it away — it stays
  let arriving: object | null = null;
  /** a removal for memory is under way: the tiles it lets go are held back (3) */
  let forMemory = false;
  /** the renderer is about to throw away the tile that just arrived */
  let throwing: object | null = null;
  const origSetLoaded = lru.setLoaded.bind(lru);
  lru.setLoaded = function setLoaded(item: any, value: boolean): void {
    origSetLoaded(item, value);
    if (value === true && item && typeof item === "object") {
      arriving = item;
      queueMicrotask(() => { if (arriving === item) arriving = null; });
    }
  };
  // 2 · the tiles on their way count as the average tile
  lru.isFull = function isFull(): boolean {
    if (arriving) {
      const a0 = arriving;
      arriving = null;
      if (!origIsFull()) return false;
      letGo(lowBytes());
      if (!origIsFull()) { st.keptOnArrival++; return false; }
      st.thrownOnArrival++; refusals++;
      throwing = a0;
      queueMicrotask(() => { throwing = null; });
      return true;
    }
    if (origIsFull()) return true;
    const p = pending();
    if (p === 0) return false;
    const loaded = lru.loadedSet.size;
    if (!loaded) return false;
    const avg = lru.cachedBytes / loaded;
    return lru.cachedBytes + p * avg >= lru.maxBytesSize;
  };

  lru.add = function add(item: any, removeCb: (t: any) => void): boolean {
    if (lru.itemSet.has(item)) return false;
    // 3 · the same tile again, for the same view: not yet
    const c = item && typeof item === "object" ? cool.get(item) : undefined;
    if (c) {
      const v = view();
      if (now() - c.at < coolMs && c.mark && v && same(c.mark, v, item)) { st.refusedCool++; refusals++; return false; }
      cool.delete(item);
    }
    if (!origIsFull() && lru.isFull()) { st.refusedRoom++; refusals++; return false; }
    return origAdd(item, (t: any) => {
      // a tile the view no longer asked, still queued, is not «let go»: it never came
      const wasLoaded = lru.loadedSet.has(t), wasUsed = lru.usedSet.has(t);
      const memory = forMemory || (throwing !== null && throwing === t);
      if (throwing === t) throwing = null;
      if (memory && (wasLoaded || wasUsed)) {
        st.evicted++;
        if (wasUsed) st.evictedUsed++;
        if (t && typeof t === "object") cool.set(t, { at: now(), mark: view() });
      }
      removeCb(t);
    });
  };

  // 1 · the band: nothing let go under the ceiling; over it, down to `low`.
  // The renderer's own pass is not used: it never lets a tile go when that
  // would bring the cache under its floor, so ONE big tile not in view (336 MB
  // on the Basilica) held the cache full for ever and nothing more was loaded
  // (measured: 1030 of 1000 MB, 595 MB of them not in view). Here the tiles not
  // in view go, those still on their way first, then by the renderer's own
  // priority (the least wanted first), until the floor; the tiles in view stay.
  const priority = (a: any, b: any): number => {
    const cb = lru._unloadPriorityCallback as ((x: any, y: any) => number) | null | undefined;
    // the renderer's comparator: «higher priority further to the left», and the left goes first
    if (cb) return -cb(a, b);
    return Number(lru.itemSet.get(a) ?? 0) - Number(lru.itemSet.get(b) ?? 0);
  };
  lru.unloadUnusedContent = function unloadUnusedContent(): void {
    const max = Number(lru.maxBytesSize);
    const over = lru.cachedBytes > max || lru.itemList.length > lru.maxSize;
    if (!over) return;
    st.draining = true; st.drains++;
    letGo(lowBytes());
    // one pass: under the floor, or nothing left to let go (only tiles in view:
    // then the governor's turn — the detail goes down)
    st.draining = false;
  };
  /** the tiles not in view go — on their way first, then the least wanted — until `floor` */
  function letGo(floor: number): void {
    const cands = (lru.itemList as any[]).filter((t) => !lru.usedSet.has(t));
    cands.sort((a, b) => {
      const la = lru.loadedSet.has(a), lb = lru.loadedSet.has(b);
      return la !== lb ? (la ? 1 : -1) : priority(a, b);
    });
    forMemory = true;
    try {
      for (const t of cands) {
        if (lru.cachedBytes <= floor && lru.itemList.length <= lru.maxSize) break;
        lru.remove(t);
      }
    } finally { forMemory = false; }
  }

  const guard: CacheGuard = {
    stats: () => ({ ...st }),
    takeRefusals: () => { const r = refusals; refusals = 0; return r; },
    lowBytes,
    usedBytes: () => { let b = 0; for (const t of lru.usedSet) b += lru.bytesMap.get(t) || 0; return b; },
    forget: () => { cool = new WeakMap(); },
  };
  lru.__emGuard = guard;
  return guard;
}

/** The camera as a mark: its position and the direction it looks, from its
 *  world matrix (three's column-major `elements`: the position in 12–14, the
 *  view along −Z, column 8–10). */
export function cameraMark(elements: ArrayLike<number>): ViewMark {
  const dx = -Number(elements[8]), dy = -Number(elements[9]), dz = -Number(elements[10]);
  const n = Math.hypot(dx, dy, dz) || 1;
  return [Number(elements[12]), Number(elements[13]), Number(elements[14]), dx / n, dy / n, dz / n];
}

/** The same view for a tile: the camera moved less than 5 % of its distance
 *  from the tile (1 cm at least) and turned less than ~3.6° (the cosine 0.998).
 *  `distance`: the tile's from the camera, when the renderer knows it. */
export function sameCameraView(a: ViewMark, b: ViewMark, distance?: number | null): boolean {
  if (a.length < 6 || b.length < 6) return false;
  const moved = Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
  const tol = Math.max(0.01, 0.05 * (Number(distance) > 0 ? Number(distance) : Math.hypot(a[0]!, a[1]!, a[2]!) * 0.1));
  const dot = a[3]! * b[3]! + a[4]! * b[4]! + a[5]! * b[5]!;
  return moved <= tol && dot >= 0.998;
}

/** a tile's distance from the camera as the renderer last measured it */
export const tileDistance = (tile: any): number | null => {
  const d = Number(tile?.traversal?.distanceFromCamera ?? tile?.__distanceFromCamera);
  return Number.isFinite(d) && d >= 0 ? d : null;
};
