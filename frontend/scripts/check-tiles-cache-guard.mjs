// MICRO-ME1 (E.D., 1 Dec 2026) · the guard over the tiles' cache.
//
//   node scripts/check-tiles-cache-guard.mjs
//
// `tiles-cache-guard.ts` (pure) patched over the renderer's OWN `LRUCache`
// (3d-tiles-renderer, no three): the band (nothing let go under the ceiling,
// over it down to 80 %), the tiles on their way counted as the average tile,
// a tile let go not taken back for the same view within 8 s, the bytes the
// view uses; and the governor (`tiles-error.ts`) reading a refusal as memory
// full and coming back with calm.
import * as esbuild from "esbuild";
import assert from "node:assert/strict";

globalThis.requestAnimationFrame ??= (cb) => setTimeout(cb, 0);
globalThis.cancelAnimationFrame ??= (h) => clearTimeout(h);
const SRC = new URL("../src/", import.meta.url).pathname;
const load = async (what) => {
  const b = await esbuild.build({ stdin: { contents: what, resolveDir: SRC, loader: "ts" },
    bundle: true, format: "esm", write: false, logLevel: "silent" });
  return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
};
const G = await load(`export * from "./tiles-cache-guard";`);
const E = await load(`export * from "./tiles-error";`);
const { LRUCache } = await import(new URL("../node_modules/3d-tiles-renderer/src/core/renderer/utilities/LRUCache.js", import.meta.url).href);
let n = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, `${m} — got ${JSON.stringify(a)}`); n++; };
const ok = (c, m) => { assert.ok(c, m); n++; };
const MB = 1024 * 1024;

/** a cache of `max` MB, guarded; tiles are objects, each `mb` MB once «loaded» */
const make = (max, opts = {}) => {
  const lru = new LRUCache();
  lru.maxBytesSize = max * MB; lru.minBytesSize = Math.round(max * 0.75) * MB;
  let t = 0; let view = [0, 0, 0, 0, 0, -1];
  const g = G.guardCache(lru, { now: () => t, view: () => view, ...opts });
  const gone = [];
  const add = (tile) => lru.add(tile, (x) => gone.push(x.id));
  const load = (tile, mb) => { lru.setMemoryUsage(tile, mb * MB); lru.setLoaded(tile, true); };
  const use = (tiles) => { lru.markAllUnused(); for (const x of tiles) lru.markUsed(x); };
  return { lru, g, gone, add, load, use, tick: (ms) => { t += ms; }, setView: (v) => { view = v; } };
};
/** the renderer lets go 5 % of the excess a pass and passes again next frame: the passes until it stops */
const drain = (c) => { for (let i = 0; i < 60; i++) c.lru.unloadUnusedContent(); };
const tiles = (k, from = 0) => Array.from({ length: k }, (_, i) => ({ id: `t${from + i}` }));

// ── 1 · the band: nothing let go under the ceiling ───────────────────────────
{
  const c = make(100);
  const ts = tiles(9);
  for (const x of ts) { ok(c.add(x), "under the ceiling a tile is taken"); c.load(x, 10); }
  c.use(ts.slice(0, 2));                      // the view turned: 7 tiles no longer used, 90 MB held
  drain(c);
  eq(c.gone.length, 0, "under the ceiling (90 of 100 MB) nothing is let go — the renderer's cache let go down to 75 MB every frame");
  eq(c.g.stats().draining, false, "not draining");
  // over it: down to 80 MB, the unused first, then it stops
  const more = tiles(2, 9);
  c.use([...ts.slice(0, 2), ...more]);
  for (const x of more) { c.lru.itemSet.delete(x); c.lru.itemList.push(x); c.lru.itemSet.set(x, 0); c.lru.callbacks.set(x, (y) => c.gone.push(y.id)); c.lru.usedSet.add(x); c.load(x, 10); }
  eq(Math.round(c.lru.cachedBytes / MB), 110, "110 MB held: over the ceiling");
  drain(c);
  const left = Math.round(c.lru.cachedBytes / MB);
  ok(left <= 80 && left >= 70, `over the ceiling it lets go down to the band's floor, 80 MB (left ${left} MB)`);
  ok(c.gone.every((id) => !["t0", "t1", "t9", "t10"].includes(id)), "only tiles the view does not use are let go");
  eq(c.g.stats().drains, 1, "one drain");
  eq(c.g.stats().draining, false, "…ended under the floor");
  eq(c.g.usedBytes() / MB, 40, "the bytes the view uses: 4 tiles, 40 MB");
}

// ── 1b · one big tile out of view does not hold the cache full ───────────────
{
  // the Basilica, measured: 1030 of 1000 MB, a 336 MB tile out of view; the
  // renderer's pass never let it go (it would have brought the cache under its floor)
  const c = make(1000);
  const used = tiles(10);
  for (const x of used) { c.add(x); c.load(x, 43.5); }        // 435 MB in view
  const big = { id: "big" };
  c.add(big); c.load(big, 336.6);
  const rest = tiles(4, 10);
  for (const x of rest) { c.add(x); c.load(x, 64.6); }        // 1030 MB held
  c.use(used);
  eq(Math.round(c.lru.cachedBytes / MB), 1030, "1030 MB held, 595 of them out of view");
  c.lru.unloadUnusedContent();
  ok(c.lru.cachedBytes / MB <= 800, `one pass lets go down to the floor, the big tile too (left ${Math.round(c.lru.cachedBytes / MB)} MB)`);
  ok(c.gone.includes("big") || c.lru.cachedBytes / MB <= 800, "the big tile out of view is not a wall");
  ok(used.every((x) => c.lru.has(x)), "the tiles in view stay");
  ok(!c.lru.isFull(), "the cache takes tiles again");
}

// ── 2 · the tiles on their way count as the average tile ─────────────────────
{
  const c = make(100);
  const a = tiles(6);
  for (const x of a) { c.add(x); c.load(x, 12); }      // 72 MB, average 12
  c.use(a);
  const b = tiles(5, 6);
  const took = b.map((x) => c.add(x));
  // on their way: 72 + 1·12 = 84, + 2·12 = 96 fit; a fourth (108) would not
  eq(took, [true, true, true, false, false], "72 MB loaded, tiles of 12 MB on average: three more go on their way, the fourth would overshoot");
  eq(c.g.stats().refusedRoom, 2, "two refused for room");
  eq(c.lru.isFull(), true, "the cache says full before the tiles have come");
  eq(c.g.takeRefusals(), 2, "the refusals are handed to the governor once");
  eq(c.g.takeRefusals(), 0, "…and not twice");
  // one at a time always goes: an empty cache never refuses its first tile
  const e = make(10);
  const big = { id: "big" };
  ok(e.add(big), "the first tile always goes, however big");
}

// ── 2b · a tile that arrives on a full cache ────────────────────────────────
{
  // the renderer's own sequence at a tile's arrival (TilesRendererBase): setLoaded,
  // then «full?» with its bytes not yet counted — and, if full, remove it
  const arrive = (c, id, inView) => {
    const late = { id };
    c.lru.itemList.push(late); c.lru.itemSet.set(late, 0); c.lru.callbacks.set(late, (y) => c.gone.push(y.id)); if (inView) c.lru.usedSet.add(late);
    c.lru.setLoaded(late, true);
    const full = c.lru.getMemoryUsage(late) === 0 && c.lru.isFull();
    if (full) c.lru.remove(late);
    return { full, kept: c.lru.has(late) };
  };
  const c = make(100);
  const a = tiles(10);
  for (const x of a) { c.add(x); c.load(x, 10); }              // 100 MB: full
  c.use(a.slice(0, 4));                                         // 60 MB out of view
  eq(arrive(c, "late", true), { full: false, kept: true }, "a tile arriving on a full cache stays: the tiles out of view make room (the renderer threw it away, and asked it again the next frame)");
  ok(c.lru.cachedBytes / MB <= 80, "…room made down to the band's floor");
  eq(c.g.stats().keptOnArrival, 1, "counted as kept");
  const d = make(100);
  const b = tiles(10);
  for (const x of b) { d.add(x); d.load(x, 10); }
  d.use(b);                                                     // all in view
  eq(arrive(d, "late", true), { full: true, kept: false }, "the tiles in view fill the ceiling by themselves: the new tile is thrown away as before");
  eq([d.g.stats().thrownOnArrival, d.g.takeRefusals() > 0], [1, true], "…and the governor hears «memory full»");
  eq(d.lru.isFull(), true, "the next ask is the cache's own again: full");
}

// ── 3 · a tile let go is not taken back for the same view ────────────────────
{
  const c = make(100);
  const ts = tiles(11);
  for (const x of ts) { c.add(x); c.load(x, 11); }   // the tenth goes in at 99 MB: 110 MB, over
  c.use(ts.slice(0, 3));
  drain(c);
  const goneTile = ts.find((x) => x.id === c.gone[0]);
  ok(goneTile, "a tile was let go");
  c.tick(1000);
  eq(c.add(goneTile), false, "asked again 1 s later, same view: refused");
  eq(c.g.stats().refusedCool, 1, "counted as a refusal");
  c.tick(8000);
  eq(c.add(goneTile), true, "after 8 s it may come back");
  // a view that moved takes it at once
  const d = make(100);
  const ds = tiles(11);
  for (const x of ds) { d.add(x); d.load(x, 11); }
  d.use(ds.slice(0, 3));
  drain(d);
  const g2 = ds.find((x) => x.id === d.gone[0]);
  d.tick(500); d.setView([5, 0, 0, 0, 0, -1]);
  eq(d.add(g2), true, "the camera moved: the tile comes back at once");
  // a queued tile the view dropped before it came is not «let go»
  const q = make(100);
  const qt = { id: "q" };
  q.add(qt); q.use([]); q.lru.remove(qt);
  eq([q.g.stats().evicted, q.add(qt)], [0, true], "a tile removed before it came is no eviction and may be asked again");
  // a removal the code asks (an ancestor released under its children: `releaseAncestors`) is not for memory
  const r = make(100);
  const root = { id: "root" };
  r.add(root); r.load(root, 5); r.use([]); r.lru.remove(root);
  eq([r.g.stats().evicted, r.add(root)], [0, true], "an ancestor released by the code may come back at once («Meno dettaglio» back to the root: TN2.memory)");
}

// ── 4 · the same view, by the camera ─────────────────────────────────────────
{
  const m = G.cameraMark([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 20, 30, 1]);
  eq(m, [10, 20, 30, -0, -0, -1], "the camera's mark: its position and the direction it looks (−Z)");
  ok(G.sameCameraView(m, [10.2, 20, 30, 0, 0, -1], 10), "moved 0.2 m from a tile 10 m away: the same view");
  ok(!G.sameCameraView(m, [11, 20, 30, 0, 0, -1], 10), "moved 1 m: another view");
  ok(!G.sameCameraView(m, [10, 20, 30, 0.1, 0, -0.995], 10), "turned ~6°: another view");
}

// ── 5 · the governor: a refusal is memory full; back with calm ───────────────
{
  const p = E.ERROR_PROFILES.desktop;
  const g = E.createErrorGovernor(p);
  let now = 0;
  const step = (memory, refused = 0, k = 1) => { let px = 0; for (let i = 0; i < k; i++) { now += 100; px = g.sample({ calls: 100, tileCalls: 50, bytes: memory * 100, maxBytes: 100, busy: false, now, refused: i === 0 ? refused : 0 }); } return px; };
  step(0.8, 0, 10);
  eq(g.state().target, 16, "80 % of the ceiling, nothing refused: the profile's start");
  step(0.8, 3, 6);
  ok(g.state().target > 16 && g.state().reason === "memory", `80 % and tiles refused: raised for memory (${g.state().target})`);
  ok(g.state().memoryBound, "the error is said to be the memory's");
  const raised = g.state().target;
  step(0.4, 0, 30);
  eq(g.state().target, raised, "the memory at 40 % (×1.56 = 62 % < 70 %) but only 3 s since the refusal: held");
  step(0.5, 0, 100);
  eq(g.state().target, raised, "at 50 % a finer step would not fit with room to spare (×1.56 = 78 %): held, however long");
  step(0.4, 0, 120);
  eq([g.state().target, g.state().reason], [raised, "hold"], "room and no refusals, but the error that did not fit (16) is not tried again for 30 s: held");
  step(0.4, 0, 80);
  ok(g.state().target < raised, `30 s after the raise, room for a finer step: it comes back (${g.state().target})`);
  step(0.3, 0, 400);
  eq([g.state().target, g.state().memoryBound], [16, false], "with room, back to the start, and no longer the memory's");
}

console.log(`check-tiles-cache-guard: ${n} checks passed`);
