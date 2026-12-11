// MICRO-PT37 (E.D., 11 Dec 2026: the checks on the scene) · the Palimpsest and
// the Landscape Matrix are SCENES on the Matrix's engine: no SVG of theirs is in
// the page. The checks read them through the lab hooks — `__EM_DRAG__.fmFind`
// (the hits of the drawings under a scope, with the facts their SVG groups
// carried: `data-fm-*` → `facts`), `fmGeomAll`, `lmGeom` — as the Matrix's
// checks read `matrixGeom()`. Same checks, new source.
//
// A query `q`: { scope: ".pt-layer" | ".tile-fmbody" | …, kind: "unit" (a
// bubble or braces: the old `[data-fm-unit]`) | "bubble" | "brace" | "sub" |
// "inst" | "row", id, fu (an instance's work), in (drawn inside that work: the
// old `[data-fm-unit=X] [data-fm-…]`), facts: { key: value | true } }.

/** the hits answering `q` (an array; [] when the hook is not there) */
export const find = (page, q) => page.evaluate((q) => window.__EM_DRAG__.fmFind?.(q) ?? [], q);
/** how many */
export const count = async (page, q) => (await find(page, q)).length;
/** is there one */
export const has = async (page, q) => (await count(page, q)) > 0;
/** wait until the hits answering `q` are `op` `n` (">=" 1: at least one; "==" 0: none) */
export const waitHits = (page, q, { op = ">=", n = 1, timeout = 20000 } = {}) =>
  page.waitForFunction(([q, op, n]) => {
    const l = (window.__EM_DRAG__.fmFind?.(q) ?? []).length;
    return op === "==" ? l === n : op === "<=" ? l <= n : l >= n;
  }, [q, op, n], { timeout });
/** the geometries of the Palimpsest drawings under a scope (window, lanes, hits, curves, live) */
export const geoms = (page, scope) => page.evaluate((s) => window.__EM_DRAG__.fmGeomAll?.(s) ?? [], scope);
/** the Landscape Matrix drawn on the engine under a scope (null: none) */
export const lm = (page, scope) => page.evaluate((s) => window.__EM_DRAG__.lmGeom?.(s) ?? null, scope);
/** wait for a Landscape Matrix with rows under a scope */
export const waitLm = (page, scope, pred = "(g) => g.rows.length > 0", timeout = 60000) =>
  page.waitForFunction(([s, p]) => { const g = window.__EM_DRAG__.lmGeom?.(s); return !!g && (0, eval)(p)(g); }, [scope, pred], { timeout });
/** the rows of a Landscape Matrix by id → their facts (the old `[data-lm-row]` attributes) */
export const lmRows = async (page, scope) => {
  const g = await lm(page, scope);
  return g ? Object.fromEntries(g.rows.filter((r) => !r.appearance).map((r) => [r.id, r.facts])) : {};
};
/** a click (n clicks) at a hit's point — `at`: "grab" (a circle's rim, a brace's
 *  head row: the default), "fold" (its «−»), "centre" — dispatched on the drawing
 *  under that point, asked again before each click (a selection redraws it) */
export const clickHit = (page, q, { n = 1, at = "grab", mods = {} } = {}) => page.evaluate(([q, n, at, mods]) => {
  const h = (window.__EM_DRAG__.fmFind?.(q) ?? [])[0];
  const p = !h ? null : at === "fold" ? h.fold : at === "centre" ? { x: h.sx, y: h.sy } : h.grab;
  if (!p) return false;
  const scope = q.scope ? `${q.scope} .fm-scroll` : ".fm-scroll";
  for (let i = 0; i < n; i++) {
    const w = [...document.querySelectorAll(scope)].find((x) => x.__fmScene && x.offsetWidth > 0 && (() => { const r = x.getBoundingClientRect(); return p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom; })())
      ?? [...document.querySelectorAll(scope)].find((x) => x.__fmScene && x.offsetWidth > 0);
    w?.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: p.x, clientY: p.y, ...mods }));
  }
  return true;
}, [q, n, at, mods]);
