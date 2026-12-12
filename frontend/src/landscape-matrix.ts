/**
 * MICRO-MF03 (E.D., 22 Nov 2026) · THE LANDSCAPE MATRIX — a type of area — and
 * the SEMANTIC ZOOM of the Functional Matrix, from the room to the city.
 *
 * EMBARGO (MICRO-SEG30): the function `landscape-matrix` of the register
 * (features.ts) is under embargo. This module is reached ONLY through
 * `featureOn("landscape-matrix")` / `LAB` (rule 4 of the register); its texts
 * live in the `LAB_TEXTS` blocks of i18n.ts.
 *
 * What it draws (E.D.'s «scrivania», cc-runs/scrivania): a COLUMN per site, the
 * LANES of the container's horizons (H0–H7 at Sarmizegetusa, «no horizon»
 * last), the highest identities (the handles) as compact braces coloured by
 * their degree of evidence, the UT as hexagons, the `changed_from` (dotted)
 * and `is_after` (thin) chains, the alternative readings marked; it scrolls
 * sideways. P6: «the Landscape Matrix is the Functional Matrix seen from far
 * away» — so the Functional Matrix has a slider of four steps (variant B of
 * the scrivania): inside the building → the building in time → the site with
 * its neighbours → the whole city, which IS this drawing. The same lanes at
 * every step.
 *
 * Point C: a cited graph is bound to a site FROM HERE (the bar «Graphs cited»):
 * the bond is written in the LANDSCAPE file's header (`composition[i].site`,
 * s3Dgraphy `functional_zoom.bind_site`), never in the cited graph's file.
 *
 * NOTHING IS COMPUTED HERE (invariant 2): `POST /landscape-matrix` (tools/
 * em_py_lab.py) answers s3Dgraphy's `functional_zoom.landscape_view` — the
 * lanes of each row, the members it takes from the bound graph, its degree,
 * the neighbours of a site. This module asks, keeps the answer, draws it.
 */
import { armEngineView, esc, evidenceColour, fit, fmArmLasso, fmFit, fmPanJustEnded, fmPickIn, setEngineScene, type Evidence } from "./functional-matrix";
import { patternRole, patternRules, roleInnerDash } from "./pattern-rules";
import { nodeStyle } from "./palette";
import { shapeGlyph } from "./landscape-footprints";
import { PalBuild, dashOfAttr, palFacts, type PalScene } from "./palimpsest-scene";
import { laneAtPoint, lightLane, type LaneHit } from "./lane-drop";
import { laneEngineOn as engineOn } from "./lane-engine";

/** the UT's glyph colours (em_visual_rules «UT», a draft: E.D. decides);
 *  MICRO-PT34 · «UT0» (−UT): the same hexagon, dashed and white (its rule).
 *  MICRO-PT37 · the legend's swatches; the rows draw the type's glyph
 *  (`shapeGlyph`, the footprint's of PT35) */
function utStyle(type: string = "UT"): { stroke: string; fill: string; dashed: boolean } {
  const st = nodeStyle(type === "UT0" ? "UT0" : "UT");
  return { stroke: st.border, fill: st.fill, dashed: type === "UT0" };
}

// ── the answer of the bridge (s3dgraphy.functional_zoom) ────────────────────

type Span = [number | null, number | null];
export interface LmLane { id: string; name: string; start: number | null; end: number | null; codes: number[] }
export interface LmRow {
  id: string; kind: "identity" | "ut"; name: string; site: string | null;
  lanes: string[]; lane: string | null; lane_rule: "dated" | "dated_declared" | "declared_horizon" | null;
  uncertain: boolean; scale: string | null; evidence: Evidence | null; members: number;
  /** MICRO-PT2 · data.pattern_role (an open vocabulary); absent: an older bridge */
  role?: string | null;
  members_rule: "own" | "identity" | "alive" | null;
  members_from: Array<{ graph_id: string; rule: string | null; handle: string | null; handle_name: string | null; members: number }>;
  rooms: string[]; alternative: string | null; life: Span; declared_horizon: string | null;
  /** MICRO-MF09 · every lane of `lanes` with the share of the overlap (null:
   *  named only by the declared horizon); absent: an older bridge */
  present?: Array<{ id: string; share: number | null }>;
}
export interface LmColumn { id: string; name: string | null; code: string; rows: string[] }
export interface LmBinding {
  graph_id: string; title: string | null; path: string | null; site: string | null; site_name: string | null;
  origin: string | null; loaded: boolean; by: "declared" | "hdto" | null; cited: boolean;
}
export interface LmAnswer {
  lanes: LmLane[]; columns: LmColumn[]; rows: LmRow[];
  chain: Array<{ former: string; latter: string; kind: string | null; label: string; edge_id: string }>;
  after: Array<{ later: string; earlier: string; edge_id: string }>;
  bindings: LmBinding[]; sites: Array<{ id: string; name: string; code: string }>;
  neighbours: Record<string, string[]>; focus: string | null;
  /** MICRO-PT34 · a study read alone (mode observations): the node_type of
   *  each row (UT / UT0 / FunctionalUnitNodeGroup) and the districts — the
   *  frame of the question; absent for a landscape file */
  types?: Record<string, string | null>;
  districts?: Array<{ id: string; name: string; kind: string | null }>;
}

type Lanes = Array<{ id: string; name: string; start: number | null; end: number | null }>;

/** What the page gives this module (main.ts binds it). */
export interface LmHost {
  bridge(): Promise<string>;
  /** the LANDSCAPE the page reads: an open graph whose file is a landscape
   *  (kind landscape, or a composition) — the active one's first */
  landscape(): null | { graphId: string; sig: string; json(): string; header(): Record<string, unknown>; base: string | null };
  /** the open graphs the landscape may cite (fresher than their files) */
  sources(): Array<{ graphId: string; sig: string; json(): string; name: string; path: string | null }>;
  /** the active graph */
  active(): null | { graphId: string; sig: string; json(): string; name: string; path: string | null; has(id: string): boolean };
  /** the container's horizons, newest first (null: none) */
  lanes(): Lanes | null;
  lang(): string;
  selected(): string | null;
  select(id: string): void;
  t(key: string, vars?: Record<string, string | number>): string;
  /** write the bond graph ↔ site in the landscape's header (null: removed) */
  bind(graphId: string, siteId: string | null, entry: { path: string | null; title: string | null }): void;
  changed(): void;
  /** MICRO-PT11 · the rows to light with the selection: a pattern selected,
   *  its UT (and its sub-patterns'); absent, nothing lit beyond the selection */
  lit?(): ReadonlySet<string>;
  /** MICRO-PT37 · a row dragged onto a lane (PT35's rules: «Move here», Alt
   *  «Extend here too»; a horizon refused) — main.ts's `dropOnLane` */
  dropOnLane?(ids: string[], hit: LaneHit, extend: boolean): void;
  /** MICRO-PT39 · the multiple selection of the page (node ids of the active graph) */
  selection?(): ReadonlySet<string>;
  /** MICRO-PT39 · the lasso and ⇧ / ⌘ click, as the Palimpsest's: these nodes
   *  become the selection (`add`: added to it) */
  selectMany?(ids: string[], add: boolean): void;
  /** MICRO-PT39 · the right click on a row (`row` set) or on the empty of a
   *  lane: main.ts builds the menu (Open, Select in the Space, Read as… the
   *  geometries, Remove from the view) */
  menu?(m: LmMenu): void;
  /** MICRO-PT39 · «Open» a node of the active graph: its Inspector */
  open?(id: string): void;
  /** MICRO-PT41 · where a view keeps the rows removed from it: the layout of
   *  its WINDOW (never the graph), per graph id — `get` the view's record
   *  (`{ graphId: rowIds }`, null: none), `set` it (null: forget it) */
  viewMemory?: {
    get(view: string): Record<string, string[]> | null;
    set(view: string, byGraph: Record<string, string[]> | null): void;
  };
}

/** MICRO-PT39 · what the right click gives the page's menu */
export interface LmMenu {
  x: number; y: number;
  /** the row under the pointer (null: the empty of a lane) and its words */
  row: string | null; kind: "identity" | "ut" | null; name: string;
  /** the node of the active graph the row stands for (null: a row of a cited graph) */
  node: string | null;
  /** the nodes the verbs act on: the selection when the row's node is in it, else the row's node */
  nodes: string[];
  /** the rows «Remove from the view» takes away (the selection's rows, else this one) */
  rows: string[];
  /** the lane under the pointer (its epoch proposed to «Read as…») */
  lane: LaneHit | null;
  /** rows removed from this view so far */
  hidden: number;
  /** «Open»: the node's Inspector, or the row's card (a row of a cited graph) */
  open(): void;
  /** «Remove from the view»: `rows` no longer drawn here (nothing removed from the graph) */
  hide(): void;
  /** «Show the removed rows» */
  showAll(): void;
}

let host: LmHost | null = null;
export function setLandscapeMatrixHost(h: LmHost): void { host = h; }

// ── the askers: the landscape, and one graph read alone (step 2) ────────────

type Status = "idle" | "loading" | "ok" | "off" | "missing" | "error" | "none";
interface Ask { status: Status; answer: LmAnswer | null; error?: string; stale: boolean;
                sig: string | null; seq: number; timer: ReturnType<typeof setTimeout> | null; tried: number }
const fresh = (): Ask => ({ status: "idle", answer: null, stale: false, sig: null, seq: 0, timer: null, tried: 0 });
type AskKind = "landscape" | "identities" | "observations";
const asks: Record<AskKind, Ask> = { landscape: fresh(), identities: fresh(), observations: fresh() };
const DEBOUNCE_MS = 400;
const RETRY_MS = 5000;

export function lmState(kind: AskKind = "landscape"): Readonly<Ask> { return asks[kind]; }

function lang(): string { return host && host.lang().toLowerCase().startsWith("it") ? "it" : "en"; }

/** the composition ids of a header (the graphs it cites) */
export function composition(header: Record<string, unknown> | null | undefined): Array<Record<string, unknown>> {
  const raw = header?.composition;
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? [raw] : [];
  return list.map((x) => (typeof x === "string" ? { id: x } : (x && typeof x === "object" ? { ...(x as Record<string, unknown>) } : null)))
    .filter((x): x is Record<string, unknown> => !!x && !!String(x.id ?? "").trim());
}

/** Point C · the header with the bond — the same rule as s3Dgraphy's
 *  `functional_zoom.bind_site`: the entry of the graph gets `site` (null:
 *  the key removed, the citation kept); a graph not cited yet is cited with
 *  its path and title. A NEW header: the one given is not touched. */
export function bindSite(header: Record<string, unknown> | null | undefined, graphId: string, siteId: string | null,
                         entry: { path?: string | null; title?: string | null } = {}): Record<string, unknown> {
  const entries = composition(header);
  let e = entries.find((x) => String(x.id).trim() === graphId);
  if (!e) {
    e = { id: graphId };
    if (entry.path) e.path = entry.path;
    if (entry.title) e.title = entry.title;
    entries.push(e);
  }
  if (siteId) e.site = siteId; else delete e.site;
  return { ...(header ?? {}), composition: entries };
}

function schedule(kind: AskKind, sig: string, body: () => string): void {
  const a = asks[kind];
  const retry = (a.status === "off" || a.status === "error") && Date.now() - a.tried > RETRY_MS && a.timer == null;
  if (sig === a.sig && !retry) return;
  a.sig = sig;
  if (a.status === "ok") a.stale = true;
  if (a.timer != null) clearTimeout(a.timer);
  const wait = a.status === "idle" || a.status === "none" ? 0 : DEBOUNCE_MS;
  a.timer = setTimeout(() => { a.timer = null; void ask(kind, body()); }, wait);
}

async function ask(kind: AskKind, body: string): Promise<void> {
  if (!host) return;
  const a = asks[kind];
  const mine = ++a.seq;
  a.tried = Date.now();
  if (a.status === "idle" || a.status === "off" || a.status === "none") a.status = "loading";
  let next: Partial<Ask>;
  try {
    const res = await fetch(`${await host.bridge()}/landscape-matrix`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body,
    });
    if (res.status === 404) next = { status: "missing", answer: null };
    else if (!res.ok) {
      let msg = `bridge error ${res.status}`;
      try { const j = await res.json(); if (j?.error) msg = String(j.error); } catch { /* not JSON */ }
      next = { status: "error", answer: null, error: msg };
    } else next = { status: "ok", answer: (await res.json()) as LmAnswer, error: undefined };
  } catch {
    next = { status: "off", answer: null };
  }
  if (mine !== a.seq) return;
  Object.assign(a, next, { stale: false });
  host.changed();
}

/** Ask again when what the drawings depend on changed. Cheap otherwise. */
export function lmAsk(): void {
  if (!host) return;
  const h = host;
  const lanes = h.lanes();
  const L = lang();
  const land = h.landscape();
  if (!land) {
    const a = asks.landscape;
    if (a.status !== "none") { Object.assign(a, fresh(), { status: "none" }); }
  } else {
    const cited = new Set(composition(land.header()).map((e) => String(e.id).trim()));
    const srcs = h.sources().filter((s) => cited.has(s.graphId) && s.graphId !== land.graphId);
    const sig = [land.graphId, land.sig, JSON.stringify(land.header().composition ?? null), land.base ?? "",
                 JSON.stringify(lanes), L, ...srcs.map((s) => `${s.graphId}:${s.sig}`)].join("|");
    schedule("landscape", sig, () =>
      `{"landscape":${land.json()},"lanes":${JSON.stringify(lanes ?? [])},"lang":"${L}","base":${JSON.stringify(land.base)},` +
      `"sources":[${srcs.map((s) => `{"origin":${JSON.stringify(s.path ?? "open")},"doc":${s.json()}}`).join(",")}]}`);
  }
  const act = h.active();
  if (act && (!land || act.graphId !== land.graphId)) {
    const sig = [act.graphId, act.sig, JSON.stringify(lanes), L].join("|");
    schedule("identities", sig, () =>
      `{"mode":"identities","graph":${act.json()},"lanes":${JSON.stringify(lanes)},"lang":"${L}"}`);
  }
  // MICRO-PT34 (Correzioni_183 p.6: «non ho modo di aggiungere nodi qui») · no
  // landscape open: the Landscape Matrix reads the STUDY open — its UT and −UT
  // by the lanes of its epochs (a drop on a lane is «Move here»)
  if (act && !land) {
    const sig = [act.graphId, act.sig, L].join("|");
    schedule("observations", sig, () => `{"mode":"observations","graph":${act.json()},"lang":"${L}"}`);
  }
}

/** For a test or a reload: forget the answers. */
export function lmReset(): void {
  for (const k of ["landscape", "identities", "observations"] as const) {
    if (asks[k].timer != null) clearTimeout(asks[k].timer!);
    asks[k] = fresh();
  }
}

// ── what a step of the zoom shows ────────────────────────────────────────────

export type ZoomLevel = 1 | 2 | 3 | 4;

/** The site the active graph is bound to in the landscape (the building's),
 *  else — the landscape itself active — the site of the selection, else the
 *  first bound site. */
export function lmFocus(a: LmAnswer | null = asks.landscape.answer): string | null {
  if (!a || !host) return null;
  const act = host.active();
  const sel = host.selected();
  if (act) {
    const b = a.bindings.find((x) => x.graph_id === act.graphId && x.site);
    if (b?.site) return b.site;
  }
  if (sel) {
    if (a.sites.some((s) => s.id === sel)) return sel;
    const r = a.rows.find((x) => x.id === sel);
    if (r?.site) return r.site;
  }
  return a.bindings.find((x) => x.site)?.site ?? null;
}

/** The columns a step shows (null = all): 2 the building's site, 3 it and its
 *  neighbours (s3Dgraphy's), 4 the city. */
export function lmColumnsOf(level: ZoomLevel, a: LmAnswer | null = asks.landscape.answer): string[] | null {
  if (!a || level >= 4) return null;
  const f = lmFocus(a);
  if (!f) return null;
  return level === 3 ? (a.neighbours[f] ?? [f]) : [f];
}

// ── the drawing ──────────────────────────────────────────────────────────────

/** MICRO-PT1 · the radius of a handle's bubble in a 30 px row (8–13 px) */
export function lmBubbleRadius(members: number): number {
  return Math.max(8, Math.min(13, 7 + 1.2 * Math.sqrt(Math.max(0, members))));
}

const NS = "http://www.w3.org/2000/svg";
const RAIL = 96;
const TOP = 30;          // the columns' names
const ROW_H = 36;        // an identity: the braces 30 + a gap
const ROW_H2 = 46;       // with the line of its rooms
const LANE_PAD = 8;
const NOLANE = "\u0000none";

export interface LmDrawOpts {
  columns?: string[] | null;   // only these columns
  colW?: number;               // a column's width
  counts?: boolean;            // «name · n» and the rooms (steps 2–4)
  sel?: string | null;
  /** MICRO-PT11 · rows lit (the UT of the selected pattern) */
  lit?: ReadonlySet<string> | null;
  /** MICRO-PT39 · the multiple selection (node ids: a row selected when it, or its handle, is in it) */
  selSet?: ReadonlySet<string> | null;
  /** MICRO-PT39 · rows removed from this view («Remove from the view»): not drawn */
  hidden?: ReadonlySet<string> | null;
  t: LmHost["t"];
}

/** The SVG of a Landscape Matrix (exported for the checks; the panel drawn
 *  without the engine). */
export function lmSvg(a: LmAnswer, o: LmDrawOpts): string { return lmDraw(a, o, false).svg; }
/** MICRO-PT37 · the drawing AND its scene, from the same layout (pure:
 *  exported for the checks) — the scene is what the engine paints and what
 *  the gestures touch */
export function lmScene(a: LmAnswer, o: LmDrawOpts): { svg: string; scene: PalScene } {
  const r = lmDraw(a, o, true);
  return { svg: r.svg, scene: r.scene! };
}
const TEXT = "--text|#222";
const ACCENT = "--accent|#4a7bd0";
function lmDraw(a: LmAnswer, o: LmDrawOpts, withScene: boolean): { svg: string; scene: PalScene | null } {
  const t = o.t;
  const sc = withScene ? new PalBuild() : null;
  const keep = o.columns ? new Set(o.columns) : null;
  const cols = a.columns.filter((c) => !keep || keep.has(c.id));
  // MICRO-PT39 · a row removed from the view is not drawn (its chains with it)
  const rows = new Map(a.rows.filter((r) => !o.hidden?.has(r.id)).map((r) => [r.id, r]));
  const lanes: Array<{ id: string; name: string; start: number | null; end: number | null }> = [...a.lanes];
  const shown = cols.flatMap((c) => c.rows.map((id) => rows.get(id)!).filter(Boolean));
  if (shown.some((r) => !r.lane || !a.lanes.some((l) => l.id === r.lane)))
    lanes.push({ id: NOLANE, name: t("lm.noHorizon"), start: null, end: null });
  const laneOf = (r: LmRow) => (r.lane && a.lanes.some((l) => l.id === r.lane) ? r.lane : NOLANE);
  // MICRO-MF09 · a row in EVERY lane its life touches: the home lane (the
  // earliest) holds the master, the others its instances
  const lanesOf = (r: LmRow): string[] => {
    const home = laneOf(r);
    const out = [home];
    if (r.present) for (const l of r.lanes) if (l !== home && a.lanes.some((x) => x.id === l)) out.push(l);
    return out;
  };
  const colW = Math.max(110, o.colW ?? 150);
  const rowH = (r: LmRow) => (o.counts && r.kind === "identity" && r.rooms.length ? ROW_H2 : ROW_H);
  // lane heights: the tallest stack of any column in it
  const need = new Map<string, number>();
  for (const ln of lanes) {
    let max = 0;
    for (const c of cols) {
      const h = c.rows.map((id) => rows.get(id)!).filter((r) => r && lanesOf(r).includes(ln.id))
        .reduce((s, r) => s + rowH(r), 0);
      max = Math.max(max, h);
    }
    need.set(ln.id, Math.max(34, max + 2 * LANE_PAD + 4));
  }
  const W = RAIL + cols.length * colW + 12;
  const laneY = new Map<string, { y0: number; y1: number }>();
  let y = TOP;
  for (const ln of lanes) { const h = need.get(ln.id)!; laneY.set(ln.id, { y0: y, y1: y + h }); y += h; }
  const H = y + 6;
  let s = "";
  lanes.forEach((ln, i) => {
    const { y0, y1 } = laneY.get(ln.id)!;
    // MICRO-PT33 · the lane as data for the Matrix's engine (lane-engine.ts):
    // the horizons are drawn as the Matrix draws a reading by horizons
    const lid = ln.id === NOLANE ? "" : ln.id;
    s += `<g class="fm-lane" data-lm-lane="${esc(lid)}" data-lane-id="${esc(lid)}" data-lane-name="${esc(ln.name)}"` +
      ` data-lane-y="${y0.toFixed(1)}" data-lane-h="${(y1 - y0).toFixed(1)}" data-lane-kind="${lid ? "horizon" : "undated"}"` +
      `${ln.start != null ? ` data-lane-start="${esc(String(ln.start))}"` : ""}${ln.end != null ? ` data-lane-end="${esc(String(ln.end))}"` : ""}>` +
      `<rect class="${i % 2 ? "fm-lanebg" : "fm-lanebg2"}" x="0" y="${y0}" width="${W}" height="${y1 - y0}"/>` +
      `<line class="fm-laneline" x1="0" x2="${W}" y1="${y0}" y2="${y0}"/>` +
      `<text class="fm-lanetxt" x="8" y="${y0 + 15}">${esc(fit(ln.name, RAIL - 12, 5.4))}<title>${esc(ln.name)}</title></text>` +
      (ln.start != null || ln.end != null ? `<text class="fm-lanedate" x="8" y="${y0 + 28}">${ln.start ?? "…"}–${ln.end ?? "…"}</text>` : "") +
      `</g>`;
    // MICRO-PT37 · the lane of the scene: a horizon a neutral dashed lane (PT33)
    if (sc) sc.lanes.push({ id: ln.id === NOLANE ? "\u0000none" : ln.id, label: ln.name, y: y0, height: y1 - y0,
                            ...(ln.start != null ? { start: String(ln.start) } : {}), ...(ln.end != null ? { end: String(ln.end) } : {}),
                            horizon: lid ? "horizon" : "undated" });
  });
  // the columns: a dashed separator, the site's code and name on top
  const pos = new Map<string, { x: number; y: number; w: number; h: number }>();
  const apps: Array<{ id: string; lane: string; p: { x: number; y: number; w: number; h: number }; instance: boolean }> = [];
  cols.forEach((c, ci) => {
    const x = RAIL + ci * colW;
    const name = c.id ? `${c.code ? c.code + " · " : ""}${c.name ?? ""}` : t("lm.noSite");
    s += `<g class="lm-col" data-lm-col="${esc(c.id)}" data-lm-code="${esc(c.code)}">` +
      `<line class="lm-colline" x1="${x}" x2="${x}" y1="${TOP - 4}" y2="${H - 4}"/>` +
      `<text class="lm-coltxt" x="${x + 6}" y="${TOP - 10}">${esc(fit(name, colW - 10, 5.2))}<title>${esc(name)}</title></text></g>`;
    if (sc) {
      sc.push({ k: "path", d: `M${x},${TOP - 4}V${H - 4}`, stroke: "--border|#ccc", width: 1, dash: [3, 3] });
      sc.push({ k: "text", x: x + 6, y: TOP - 10, s: fit(name, colW - 10, 5.2), font: { w: 600, px: 10.5 }, ink: TEXT });
      sc.hit({ kind: "col", id: c.id, appearance: false, x, y: 0, w: colW, h: TOP - 4, tip: name, facts: { col: c.id, code: c.code } });
      (sc.lm ??= { columns: [], chains: [], after: [], spans: [], shown: 0 }).columns.push({ id: c.id, code: c.code, name, x });
    }
    const stack = new Map<string, number>();
    for (const id of c.rows) {
      const r = rows.get(id);
      if (!r) continue;
      for (const ln of lanesOf(r)) {
        const ly = laneY.get(ln)!;
        const off = stack.get(ln) ?? 0;
        stack.set(ln, off + rowH(r));
        const box = { x: x + 6, y: ly.y0 + LANE_PAD + off, w: colW - 12, h: rowH(r) - 6 };
        if (ln === laneOf(r)) pos.set(id, box);
        apps.push({ id, lane: ln, p: box, instance: ln !== laneOf(r) });
      }
    }
  });
  // the life above the home lane: a dotted line up to the newest lane it meets
  let spans = "";
  for (const [id, p] of pos) {
    const r = rows.get(id)!;
    // MF09: an answer with `present` draws the instances instead of the line
    if (r.present || r.lanes.length < 2) continue;
    const top = laneY.get(r.lanes[0]);
    if (!top || top.y0 + 14 >= p.y) continue;
    spans += `<line class="lm-span" data-lm-span="${esc(id)}" x1="${p.x + p.w - 4}" x2="${p.x + p.w - 4}" y1="${p.y}" y2="${top.y0 + 10}"/>`;
    if (sc) { sc.push({ k: "path", d: `M${p.x + p.w - 4},${p.y}V${top.y0 + 10}`, stroke: "--text-faint|#999", width: 1, dash: [2, 3] }); sc.lm!.spans.push(id); }
  }
  // MICRO-PT37 · the chains under the rows, as in the SVG (spans, chains, rows)
  const chainScene = (): void => {
    if (!sc) return;
    for (const c of a.chain) {
      const p = pos.get(c.former), q = pos.get(c.latter);
      if (!p || !q) continue;
      const d = `M${q.x + q.w / 2},${q.y + 30}L${p.x + p.w / 2},${p.y}`;
      sc.push({ k: "path", d, stroke: TEXT, width: 2, cap: "round", dash: [0.1, 5] });
      sc.edges.push({ source: c.former, target: c.latter, edge: { id: c.edge_id, source: c.former, target: c.latter, edge_type: "lm_chain" } });
      sc.curves.set(`chain:${c.edge_id}`, { d, temporal: true, hitW: 4, pts: [[q.x + q.w / 2, q.y + 30], [p.x + p.w / 2, p.y]], tip: c.label,
                                            facts: { chain: c.edge_id, kind: c.kind ?? "", former: c.former, latter: c.latter } });
      sc.lm!.chains.push({ id: c.edge_id, kind: c.kind ?? "", former: c.former, latter: c.latter, label: c.label });
    }
    for (const c of a.after) {
      const p = pos.get(c.earlier), q = pos.get(c.later);
      if (!p || !q) continue;
      sc.push({ k: "path", d: `M${q.x + q.w / 2},${q.y + 30}L${p.x + p.w / 2},${p.y}`, stroke: "--text-muted|#777", width: 1 });
      sc.edges.push({ source: c.later, target: c.earlier, edge: { id: c.edge_id, source: c.later, target: c.earlier, edge_type: "lm_after" } });
      sc.lm!.after.push({ id: c.edge_id, earlier: c.earlier, later: c.later });
    }
  };
  chainScene();
  let body = "";
  for (const { id, p, lane: inLane, instance } of apps) {
    const r = rows.get(id)!;
    const selected = o.sel === id || r.members_from.some((m) => m.handle && m.handle === o.sel) ||
      // MICRO-PT39 · the multiple selection (the lasso, ⇧ / ⌘ click)
      !!o.selSet?.has(id) || r.members_from.some((m) => !!m.handle && !!o.selSet?.has(m.handle));
    const lit = !selected && !!o.lit?.has(id);
    const share = r.present?.find((x) => x.id === inLane)?.share ?? null;
    // MICRO-PT33 · the box (world) the engine's chips read: a chip stuck over it is see-through
    const attrs = `data-lm-row="${esc(id)}" data-lm-kind="${r.kind}" data-lm-lane="${esc(r.lane ?? "")}" ` +
      `data-lm-x="${p.x.toFixed(1)}" data-lm-y="${p.y.toFixed(1)}" data-lm-w="${p.w.toFixed(1)}" data-lm-h="${p.h.toFixed(1)}" ` +
      `data-lm-in="${esc(inLane === NOLANE ? "" : inLane)}"${instance ? ` data-lm-appearance="${esc(r.lane ?? "")}"` : ""}` +
      `${share !== null ? ` data-lm-share="${share}"` : ""} ` +
      `data-lm-site="${esc(r.site ?? "")}" data-lm-members="${r.members}"` +
      `${r.evidence ? ` data-lm-evidence="${r.evidence}"` : ""}${r.members_rule ? ` data-lm-rule="${r.members_rule}"` : ""}` +
      `${r.uncertain ? ' data-lm-uncertain="1"' : ""}${r.alternative ? ' data-lm-alt="1"' : ""}${selected ? ' data-lm-selected="1"' : ""}${lit ? ' data-lm-lit="1"' : ""}`;
    const homeName = a.lanes.find((l) => l.id === r.lane)?.name ?? r.lane ?? "";
    // MICRO-PT37 · what the row's SVG group says (its data-lm-*), for the probes
    const facts: Record<string, string | number | boolean | null> = {
      row: id, kind: r.kind, lane: r.lane ?? "", in: inLane === NOLANE ? "" : inLane, appearance: instance ? r.lane ?? "" : null,
      share, site: r.site ?? "", members: r.members, evidence: r.evidence ?? null, rule: r.members_rule ?? null,
      uncertain: r.uncertain, alt: !!r.alternative, selected, lit, name: r.name };
    const tip = [r.name, r.declared_horizon ? `${t("lm.horizon")}: ${r.declared_horizon}` : "",
                 r.evidence ? t(`fm.ev.${r.evidence}`) : "", r.members ? t("lm.members", { n: r.members }) : "",
                 r.alternative ?? "", instance ? t("fm.appearance", { lane: homeName }) : "",
                 share !== null ? t("fm.share", { pct: Math.round(share * 100) }) : ""].filter(Boolean).join(" · ");
    if (r.kind === "ut") {
      const h = 22, cy = p.y + 4, w = p.w;
      const us = utStyle(a.types?.[id] ?? "UT");
      if (sc) {
        // MICRO-PT37 · the UT / −UT as its TYPE's glyph (em_visual_rules node_styles,
        // `shapeGlyph`: the footprint's of PT35), its name beside it; an
        // appearance in a later horizon dashed (MF09)
        const type = a.types?.[id] ?? "UT";
        const G = 22;
        const gl = shapeGlyph(nodeStyle(type), p.x, cy, G);
        if (selected) sc.push({ k: "path", d: `M${p.x - 2},${cy - 2}h${w + 4}v${h + 4}h${-(w + 4)}Z`, fill: ACCENT, fillA: 0.28 });
        if (lit) sc.push({ k: "path", d: `M${p.x - 2},${cy - 2}h${w + 4}v${h + 4}h${-(w + 4)}Z`, fill: ACCENT, fillA: 0.28, stroke: ACCENT, width: 2, strokeA: 0.28 });
        sc.push({ k: "path", d: gl.d, fill: gl.fill, stroke: gl.stroke, width: gl.width, dash: instance ? [3.5, 2] : gl.dash, cap: gl.cap });
        const nm = fit(r.name, w - G - 8, 5.4);
        sc.push({ k: "text", x: p.x + G + 6, y: cy + 15, s: nm, font: { w: 400, px: 10, it: instance }, ink: TEXT });
        sc.hit({ kind: "row", id, appearance: instance, x: p.x, y: cy, w, h, label: r.name, tip,
                 facts: { ...facts, type, glyph: nodeStyle(type).shape ?? null, stroke: gl.stroke, fill: gl.fill,
                          dash: (instance ? [3.5, 2] : gl.dash).join(" "), label: nm } });
        sc.nodes.push({ id: `row:${id}#${sc.nodes.length}`, x: p.x, y: cy, w, h, node: { id, node_type: type, name: r.name } });
        sc.lm!.shown++;
      }
      const dashU = instance ? ' stroke-dasharray="3.5 2"' : us.dashed ? ' stroke-dasharray="4 2.5"' : "";
      body += `<g class="lm-ut${instance ? " fm-appearance" : ""}" ${attrs} data-lm-type="${esc(a.types?.[id] ?? "UT")}"><title>${esc(tip)}</title>` +
        (selected ? `<rect class="fm-hl" x="${p.x - 2}" y="${cy - 2}" width="${w + 4}" height="${h + 4}" rx="4"/>` : "") +
        (lit ? `<rect class="fm-hl lm-lit-ring" x="${p.x - 2}" y="${cy - 2}" width="${w + 4}" height="${h + 4}" rx="4" fill="none"/>` : "") +
        `<polygon class="lm-hex" stroke="${esc(us.stroke)}" fill="${esc(us.fill)}"${dashU} points="${p.x + 6},${cy} ${p.x + w - 6},${cy} ${p.x + w},${cy + h / 2} ${p.x + w - 6},${cy + h} ${p.x + 6},${cy + h} ${p.x},${cy + h / 2}"/>` +
        `<text class="lm-uttxt" x="${p.x + w / 2}" y="${cy + 15}" text-anchor="middle">${esc(fit(r.name, w - 14, 5.4))}</text></g>`;
      continue;
    }
    const col = evidenceColour(r.evidence ?? "symbol");
    // MF09 · an instance dashed; a symbol's instance dashed and dotted (the
    // rules' dotted degree: em_visual_rules FunctionalUnitNodeGroup, PT2)
    const pr = patternRules();
    const sym = pr.evidence[r.evidence ?? "symbol"]?.style === "dotted";
    const dash = instance ? (sym ? ' stroke-dasharray="3.5 2 1 2"' : ' stroke-dasharray="3.5 2"') : sym ? ' stroke-dasharray="1.5 3"' : "";
    // MICRO-PT1 · the handle (a pattern seen from far) is a BUBBLE: the radius
    // grows with its members, the border its evidence (dotted a symbol, dashed
    // an instance), empty when no member is known; the name beside it, in the
    // row (a row is 30 px: «nome sotto o dentro» would double the lanes)
    const h = 30, x = p.x, yy = p.y, w = p.w;
    const R = lmBubbleRadius(r.members);
    const cx = x + 3 + R, cy = yy + h / 2;
    const empty = !r.members;
    let label = r.name;
    if (o.counts && r.members) label = `${r.name} · ${r.members}`;
    const tx = x + 2 * R + 10;
    if (sc) {
      // MICRO-PT37 · the identity a pattern node of the scene (its circle as the
      // Palimpsest's closed work: radius by its members, border by its degree)
      const dd = dashOfAttr(dash);
      const rl = patternRole(r.role);
      if (selected) sc.push({ k: "circle", cx, cy, r: R + 3.5, fill: ACCENT, fillA: 0.28 });
      if (lit) sc.push({ k: "circle", cx, cy, r: R + 3.5, fill: ACCENT, fillA: 0.28, stroke: ACCENT, width: 2, strokeA: 0.28 });
      sc.push({ k: "circle", cx, cy, r: R, disc: true, ...(empty ? {} : { fill: col, fillA: pr.closedFillOpacity }), stroke: col, width: 1.6, dash: dd });
      if (rl.line === "double")
        sc.push({ k: "circle", cx, cy, r: Math.max(3, R - Math.min(rl.gap, R / 3)), stroke: col, width: 1, dash: dashOfAttr(roleInnerDash(r.role, dash)) });
      if (empty) sc.push({ k: "text", x: cx, y: cy + 3.5, s: pr.unknownLabel, font: { w: 400, px: 12 }, ink: TEXT, align: "center" });
      const lab = fit(label + (r.uncertain ? " ?" : ""), w - (tx - x) - 4, 5.6);
      sc.push({ k: "text", x: tx, y: yy + 13, s: lab, font: { w: 600, px: 11, it: instance }, ink: TEXT });
      if (r.alternative) sc.push({ k: "text", x: x + w - 11, y: yy + 25, s: t("lm.alternative"), font: { w: 400, px: 9 }, ink: TEXT, align: "right" });
      else if (r.scale) sc.push({ k: "text", x: tx, y: yy + 25, s: t(`fm.scale.${r.scale}`), font: { w: 400, px: 9.5 }, ink: TEXT });
      const rooms = o.counts && r.rooms.length ? fit(r.rooms.map((n) => n.split(/[ (]/)[0]).join(" · "), w - 16, 5) : null;
      if (rooms) sc.push({ k: "text", x: x + 12, y: yy + 39, s: rooms, font: { w: 400, px: 9 }, ink: TEXT });
      sc.hit({ kind: "row", id, appearance: instance, x, y: yy, w, h, cx, cy, r: R, label, tip,
               facts: { ...facts, bubble: true, empty, double: rl.line === "double", colour: col, dash: dd.join(" "), label: lab, rooms } });
      sc.nodes.push({ id: `row:${id}#${sc.nodes.length}`, x: cx - R, y: cy - R, w: 2 * R, h: 2 * R,
                      node: { id, node_type: "FunctionalUnitNodeGroup", name: r.name },
                      pattern: palFacts(r.members, 0, (r.evidence ?? "symbol") as never, r.role ?? null, empty) });
      sc.lm!.shown++;
    }
    body += `<g class="lm-id fm-unit${instance ? " fm-appearance" : ""}" ${attrs} data-lm-bubble="1"${empty ? ' data-lm-empty="1"' : ""}><title>${esc(tip)}</title>` +
      (selected ? `<circle class="fm-hl" cx="${cx}" cy="${cy}" r="${R + 3.5}"/>` : "") +
      (lit ? `<circle class="fm-hl lm-lit-ring" cx="${cx}" cy="${cy}" r="${R + 3.5}" fill="none"/>` : "") +
      `<rect class="fm-hit" x="${x}" y="${yy}" width="${w}" height="${h}" fill="transparent"/>` +
      `<circle class="lm-bubble" cx="${cx}" cy="${cy}" r="${R}" fill="${empty ? "none" : col}" fill-opacity="${empty ? 0 : pr.closedFillOpacity}" stroke="${col}" stroke-width="1.6"${dash}/>` +
      // the role (PT2, role_modifiers): a type a double border, here too
      (patternRole(r.role).line === "double" ? `<circle class="fm-bubble-type" data-lm-double="1" cx="${cx}" cy="${cy}" r="${Math.max(3, R - Math.min(patternRole(r.role).gap, R / 3))}" fill="none" stroke="${col}" stroke-width="1" pointer-events="none"${roleInnerDash(r.role, dash)}/>` : "") +
      (empty ? `<text class="fm-count fm-count-empty" x="${cx}" y="${cy + 3.5}" text-anchor="middle">${esc(pr.unknownLabel)}</text>` : "") +
      `<text class="fm-label lm-label" x="${tx}" y="${yy + 13}">${esc(fit(label + (r.uncertain ? " ?" : ""), w - (tx - x) - 4, 5.6))}</text>`;
    if (r.alternative) body += `<text class="lm-alt" x="${x + w - 11}" y="${yy + 25}" text-anchor="end">${esc(t("lm.alternative"))}</text>`;
    else if (r.scale) body += `<text class="fm-scale" x="${tx}" y="${yy + 25}">${esc(t(`fm.scale.${r.scale}`))}</text>`;
    if (o.counts && r.rooms.length)
      body += `<text class="lm-rooms" data-lm-rooms="${esc(id)}" x="${x + 12}" y="${yy + 39}">${esc(fit(r.rooms.map((n) => n.split(/[ (]/)[0]).join(" · "), w - 16, 5))}</text>`;
    body += "</g>";
  }
  // the chains: changed_from dotted, is_after thin
  let chains = "";
  for (const c of a.chain) {
    const p = pos.get(c.former), q = pos.get(c.latter);
    if (!p || !q) continue;
    chains += `<g class="lm-chain" data-lm-chain="${esc(c.edge_id)}" data-lm-kind="${esc(c.kind ?? "")}"><title>${esc(c.label)}</title>` +
      `<line class="fm-chainline" x1="${q.x + q.w / 2}" y1="${q.y + 30}" x2="${p.x + p.w / 2}" y2="${p.y}"/></g>`;
  }
  for (const c of a.after) {
    const p = pos.get(c.earlier), q = pos.get(c.later);
    if (!p || !q) continue;
    chains += `<line class="lm-after" data-lm-after="${esc(c.edge_id)}" x1="${q.x + q.w / 2}" y1="${q.y + 30}" x2="${p.x + p.w / 2}" y2="${p.y}"/>`;
  }
  const svg = `<svg xmlns="${NS}" class="fm-svg lm-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t("feat.landscapeMatrix.title"))}">` +
    s + spans + chains + body + "</svg>";
  if (sc && !sc.lm) sc.lm = { columns: [], chains: [], after: [], spans: [], shown: 0 };
  return { svg, scene: sc ? sc.scene(W, H, RAIL, W) : null };
}

// ── the window ──────────────────────────────────────────────────────────────

/** the row picked here when it is not a node of the active graph (the card) */
let localSel: string | null = null;
export function lmLocalSelection(): string | null { return localSel; }

function note(key: string, vars?: Record<string, string | number>, state = ""): HTMLElement {
  const p = document.createElement("p");
  p.className = "fm-note";
  p.dataset.lmState = state;
  p.textContent = host ? host.t(key, vars) : key;
  return p;
}

function legend(t: LmHost["t"]): HTMLElement {
  const el = document.createElement("div");
  el.className = "fm-legend";
  const sw = (ev: Evidence) => `<span class="fm-sw" style="border-color:${evidenceColour(ev)}${ev === "symbol" ? ";border-style:dotted" : ""}"></span>`;
  el.innerHTML = (["stratigraphic", "documentary", "reconstructive", "symbol"] as Evidence[])
    .map((ev) => `<span class="fm-legend-item" data-lm-legend="${ev}">${sw(ev)}${esc(t(`fm.ev.${ev}`))}</span>`).join("") +
    `<span class="fm-legend-item"><span class="lm-sw-hex" style="border-color:${esc(utStyle().stroke)}"></span>${esc(t("lm.legend.ut"))}</span>` +
    `<span class="fm-legend-item" data-lm-legend="UT0"><span class="lm-sw-hex" style="border-color:${esc(utStyle("UT0").stroke)};border-style:dashed"></span>${esc(t("pt34.legend.ut0"))}</span>` +
    `<span class="fm-legend-item">${esc(t("lm.legend.chain"))}</span>` +
    `<span class="fm-legend-item" data-lm-legend="appearance">${esc(t("fm.legend.appearance"))}</span>`;
  return el;
}

/** C · the bar of the graphs cited: each with its site, a select to bind it */
function bindingsBar(a: LmAnswer, t: LmHost["t"]): HTMLElement {
  const bar = document.createElement("div");
  bar.className = "lm-bindings";
  const head = document.createElement("span");
  head.className = "lm-bindings-title";
  head.textContent = t("lm.bind.title");
  head.title = t("lm.bind.hint");
  bar.appendChild(head);
  const act = host?.active() ?? null;
  const rows = [...a.bindings];
  const land = host?.landscape() ?? null;
  // an open graph the landscape does not cite yet can be bound (and so cited)
  if (act && land && act.graphId !== land.graphId && !rows.some((b) => b.graph_id === act.graphId))
    rows.push({ graph_id: act.graphId, title: act.name, path: act.path, site: null, site_name: null,
                origin: null, loaded: true, by: null, cited: false });
  if (!rows.length) { bar.appendChild(document.createTextNode(t("lm.bind.none"))); return bar; }
  for (const b of rows) {
    const lab = document.createElement("label");
    lab.className = "lm-binding";
    lab.dataset.lmBinding = b.graph_id;
    lab.dataset.lmBy = b.by ?? "";
    const name = document.createElement("span");
    name.textContent = (b.title || b.graph_id) + (b.loaded ? "" : ` (${t("lm.bind.notLoaded")})`) + (b.cited ? "" : ` (${t("lm.bind.notCited")})`);
    name.title = b.path ?? b.origin ?? b.graph_id;
    const sel = document.createElement("select");
    sel.dataset.lmBind = b.graph_id;
    sel.setAttribute("aria-label", t("lm.bind.aria", { graph: b.title || b.graph_id }));
    const none = document.createElement("option");
    none.value = "";
    none.textContent = t("lm.bind.noSite");
    sel.appendChild(none);
    for (const s of a.sites) {
      const o = document.createElement("option");
      o.value = s.id;
      o.textContent = `${s.code ? s.code + " · " : ""}${s.name}`;
      sel.appendChild(o);
    }
    sel.value = b.site ?? "";
    if (b.by === "hdto") { sel.disabled = true; sel.title = t("lm.bind.byHdto"); }
    sel.addEventListener("change", () => {
      host?.bind(b.graph_id, sel.value || null, { path: b.cited ? null : b.path, title: b.cited ? null : b.title });
    });
    lab.append(name, sel);
    bar.appendChild(lab);
  }
  return bar;
}

/** the card of a row: the scrivania's «scheda» */
function card(a: LmAnswer, id: string, t: LmHost["t"]): HTMLElement | null {
  const r = a.rows.find((x) => x.id === id);
  if (!r) return null;
  const box = document.createElement("div");
  box.className = "lm-card fm-insp";
  box.dataset.lmCard = id;
  const kv = (k: string, v: string, key: string) => {
    const row = document.createElement("div");
    row.className = "fm-kv";
    row.dataset.lmRowKey = key;
    const a1 = document.createElement("span"); a1.className = "fm-k"; a1.textContent = k;
    const b1 = document.createElement("span"); b1.className = "fm-v"; b1.textContent = v;
    row.append(a1, b1);
    box.appendChild(row);
  };
  const h = document.createElement("h3");
  h.className = "insp-sect";
  h.textContent = r.kind === "ut" ? t(a.types?.[id] === "UT0" ? "pt34.card.ut0" : "lm.card.ut") : t("lm.card.identity");
  box.appendChild(h);
  const site = a.sites.find((s) => s.id === r.site);
  kv(t("lm.card.name"), r.name, "name");
  kv(t("lm.card.site"), site ? `${site.code} · ${site.name}` : "—", "site");
  const laneName = (id2: string) => a.lanes.find((l) => l.id === id2)?.name ?? id2;
  kv(t("lm.card.horizons"), (r.lanes.length ? r.lanes.map(laneName).reverse().join(", ") : t("lm.noHorizon")) +
     (r.lane_rule ? ` — ${t(`lm.rule.${r.lane_rule}`)}` : "") + (r.uncertain ? " (?)" : ""), "horizons");
  if (r.kind === "identity") {
    kv(t("lm.card.scale"), r.scale ? t(`fm.scale.${r.scale}`) : "—", "scale");
    kv(t("lm.card.evidence"), t(`fm.ev.${r.evidence ?? "symbol"}`), "evidence");
    const from = r.members_from.map((m) => {
      const b = a.bindings.find((x) => x.graph_id === m.graph_id);
      const g = b?.title || m.graph_id;
      return m.rule === "identity" ? t("lm.card.fromIdentity", { graph: g, unit: m.handle_name ?? "", n: m.members })
        : t("lm.card.fromAlive", { graph: g, n: m.members });
    });
    kv(t("lm.card.members"), r.members ? [String(r.members), ...from].join(" — ") : t("lm.card.noMembers"), "members");
    if (r.rooms.length) kv(t("lm.card.rooms"), r.rooms.join(" · "), "rooms");
    if (r.alternative) kv(t("lm.card.note"), r.alternative, "alternative");
  }
  return box;
}

/** the node of the active graph a row stands for: the identity's handle in
 *  it (the unit it took its members from), or the row itself; null: none */
function nodeOfRow(a: LmAnswer, id: string): string | null {
  const r = a.rows.find((x) => x.id === id);
  const act = host?.active() ?? null;
  const mine = r?.members_from.find((m) => m.handle && act && m.graph_id === act.graphId && act.has(m.handle));
  if (mine?.handle) return mine.handle;
  return act?.has(id) ? id : null;
}

/** the row under a page point: the scene's hit test on the engine
 *  (MICRO-PT37), the SVG's element in a panel drawn without it */
function rowAt(wrap: HTMLElement, ev: MouseEvent): string | null {
  const p = fmPickIn(wrap, ev.clientX, ev.clientY);
  if (p) return p.top?.kind === "row" ? p.top.id : null;
  return (ev.target as Element).closest<SVGElement>("[data-lm-row]")?.getAttribute("data-lm-row") ?? null;
}

let rowDragJustEnded = false;

// ── MICRO-PT39 · «Remove from the view»: rows not drawn in ONE view ─────────
// (E.D., PT37 q.3: the Palimpsest's gestures here too). Nothing leaves the
// graph: the view forgets the row until «Show the removed rows», per view
// (`lm:<win>`, `lmz:<win>`, the panel).
// MICRO-PT41 (E.D., PT39 q.3: «procedi») · kept in the layout of the view's
// window (`host.viewMemory`, never the graph), per graph id: the page or the
// file opened again finds the view as it was left; another graph in the same
// window does not inherit the rows removed from this one.
const hiddenOf = new Map<string, Set<string>>();
const viewKey = (key: string | null): string => key ?? "lm:panel";
/** the graph the Landscape Matrix draws: the landscape, else the active graph
 *  (the observations) — the rows removed are this graph's */
function drawnGraph(): string {
  return host?.landscape()?.graphId ?? host?.active()?.graphId ?? "";
}
const memoKey = (view: string, graph: string): string => `${view}\u0000${graph}`;
/** the set of a view for the graph drawn now, read from the window's layout once */
function hiddenSet(key: string | null): Set<string> | null {
  const view = viewKey(key), graph = drawnGraph();
  const mk = memoKey(view, graph);
  let set = hiddenOf.get(mk);
  if (!set) {
    const rows = host?.viewMemory?.get(view)?.[graph];
    set = new Set(Array.isArray(rows) ? rows.filter((r): r is string => typeof r === "string") : []);
    hiddenOf.set(mk, set);
  }
  return set.size ? set : null;
}
/** write the view's set for the graph drawn now back into the window's layout */
function keepHidden(key: string | null): void {
  const mem = host?.viewMemory;
  if (!mem) return;
  const view = viewKey(key), graph = drawnGraph();
  const all = { ...(mem.get(view) ?? {}) };
  const set = hiddenOf.get(memoKey(view, graph));
  if (set?.size) all[graph] = [...set]; else delete all[graph];
  mem.set(view, Object.keys(all).length ? all : null);
}
/** the rows removed from a view, for the graph drawn now (probes, checks) */
export function lmHidden(key: string | null): string[] { return [...(hiddenSet(key) ?? [])]; }
export function lmHide(key: string | null, rows: string[]): void {
  const mk = memoKey(viewKey(key), drawnGraph());
  const set = new Set(hiddenSet(key) ?? []);
  for (const r of rows) set.add(r);
  hiddenOf.set(mk, set);
  keepHidden(key);
}
export function lmShowAll(key: string | null): void {
  hiddenOf.set(memoKey(viewKey(key), drawnGraph()), new Set());
  keepHidden(key);
}
/** MICRO-PT41 · forget what was read from the windows' layouts (probes: a
 *  reload without reloading the page) */
export function lmForgetHiddenCache(): void { hiddenOf.clear(); }
/** how many of the rows removed from a view this drawing still has (a node
 *  gone from the graph is not counted) */
function hiddenCount(key: string | null, a: LmAnswer): number {
  const set = hiddenSet(key);
  return set ? a.rows.filter((r) => set.has(r.id)).length : 0;
}

/** MICRO-PT39 · the nodes a row's verbs act on and the rows that go with
 *  them: the selection when the row's node is in it, else the row alone */
function verbsOf(a: LmAnswer, row: string): { nodes: string[]; rows: string[] } {
  const node = nodeOfRow(a, row);
  const sel = host?.selection?.() ?? new Set<string>();
  if (!node || !sel.has(node) || sel.size < 2) return { nodes: node ? [node] : [], rows: [row] };
  const nodes = [...sel];
  const rows = a.rows.filter((r) => r.id === row || nodes.includes(nodeOfRow(a, r.id) ?? "\u0000")).map((r) => r.id);
  return { nodes, rows };
}

function wire(wrap: HTMLElement, a: LmAnswer, key: string | null = null): void {
  wrap.addEventListener("click", (ev) => {
    if (!host || fmPanJustEnded() || rowDragJustEnded) return;
    const id = rowAt(wrap, ev);
    if (!id) return;
    // MICRO-PT39 · ⇧ / ⌘ click: the row's node in or out of the multiple selection
    if ((ev.shiftKey || ev.metaKey || ev.ctrlKey) && host.selectMany) {
      const node = nodeOfRow(a, id);
      if (!node) return;
      const sel = new Set(host.selection?.() ?? []);
      if (sel.has(node)) { sel.delete(node); host.selectMany([...sel], false); }
      else host.selectMany([node], true);
      return;
    }
    // the identity IS a unit of the active graph (the handle it took its
    // members from): select that one — the Inspector, the Matrix follow
    const node = nodeOfRow(a, id);
    if (node && node !== id) { localSel = id; host.select(node); return; }
    if (node) { localSel = null; host.select(node); return; }
    localSel = localSel === id ? null : id;
    host.changed();
  });
  if (host?.dropOnLane) armRowDrag(wrap, a);
  // MICRO-PT39 · the lasso on the empty of the drawing (the engine's scene):
  // the rows (masters, not their later appearances) whose centre falls inside
  // select their nodes — a row of a cited graph has none and is skipped
  if (host?.selectMany && wrap.classList.contains("fm-canvas"))
    fmArmLasso(wrap, (sc, inside) => sc.pal.hits.filter((hh) => hh.kind === "row" && !hh.appearance && inside(hh)).map((hh) => hh.id),
      (ids, add) => {
        const nodes = [...new Set(ids.map((id) => nodeOfRow(a, id)).filter((x): x is string => !!x))];
        host?.selectMany?.(nodes, add);
      });
  // MICRO-PT39 · the right click: on a row its menu, on the empty of a lane the lane's
  if (host?.menu) wrap.addEventListener("contextmenu", (ev) => {
    if (!host?.menu) return;
    const row = rowAt(wrap, ev);
    const lane = laneAtPoint(ev.clientX, ev.clientY);
    if (!row && !lane) return;
    ev.preventDefault();
    ev.stopPropagation();
    const r = row ? a.rows.find((x) => x.id === row) ?? null : null;
    const node = row ? nodeOfRow(a, row) : null;
    // the right click on a row out of the selection selects it (as the Palimpsest's)
    const sel = host.selection?.() ?? new Set<string>();
    if (node && !sel.has(node)) host.select(node);
    const v = row ? verbsOf(a, row) : { nodes: [], rows: [] };
    const k = key;
    host.menu({
      x: ev.clientX, y: ev.clientY, row, kind: r?.kind ?? null, name: r?.name ?? lane?.name ?? "", node,
      nodes: v.nodes, rows: v.rows, lane, hidden: hiddenCount(k, a),
      open: () => {
        if (!host) return;
        if (node) { localSel = node !== row ? row : null; host.select(node); host.open?.(node); return; }
        if (row) { localSel = row; host.changed(); }
      },
      hide: () => { lmHide(k, v.rows); if (v.rows.includes(localSel ?? "")) localSel = null; host?.changed(); },
      showAll: () => { lmShowAll(k); host?.changed(); },
    });
  });
}

/** MICRO-PT37 (gestures as the Palimpsest's, PT35's rules of the drag) · a row
 *  of the active graph dragged onto a lane takes that lane: «Move here», Alt
 *  held «Extend here too» — main.ts's `dropOnLane`, the same as a row of the
 *  Outliner dropped there (a horizon, or «no horizon», says it is not an epoch
 *  and changes nothing). The band of the lane under the pointer is lit. Esc:
 *  nothing. A row of another graph (a cited one) does not move. */
function armRowDrag(wrap: HTMLElement, a: LmAnswer): void {
  wrap.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0 || ev.shiftKey || ev.metaKey || ev.ctrlKey) return;
    const p = fmPickIn(wrap, ev.clientX, ev.clientY);
    if (p?.top?.kind !== "row") return;
    const id = p.top.id;
    const node = nodeOfRow(a, id);
    if (!node || !host?.dropOnLane) return;
    const label = p.top.label ?? id;
    const x0 = ev.clientX, y0 = ev.clientY;
    let ghost: HTMLElement | null = null;
    const stop = (): void => {
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("keydown", esc, true);
      ghost?.remove();
      ghost = null;
      lightLane(null);
    };
    const move = (e: PointerEvent): void => {
      if (!ghost && Math.hypot(e.clientX - x0, e.clientY - y0) < 5) return;
      if (!ghost) {
        ghost = document.createElement("div");
        ghost.className = "fm-ghost";
        ghost.dataset.lmGhost = id;
        ghost.textContent = label;
        document.body.appendChild(ghost);
      }
      ghost.style.left = `${e.clientX + 10}px`;
      ghost.style.top = `${e.clientY + 8}px`;
      ghost.dataset.fmCopy = e.altKey ? "1" : "";
      lightLane(laneAtPoint(e.clientX, e.clientY));
    };
    const up = (e: PointerEvent): void => {
      const was = !!ghost;
      stop();
      if (!was) return;
      rowDragJustEnded = true;
      setTimeout(() => { rowDragJustEnded = false; }, 0);
      const hit = laneAtPoint(e.clientX, e.clientY);
      if (hit && hit.view === "landscape") host?.dropOnLane?.([node], hit, e.altKey);
    };
    const esc = (e: KeyboardEvent): void => { if (e.key === "Escape") { e.stopPropagation(); stop(); } };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("keydown", esc, true);
  });
}

/** Draw the drawing of a step (or of the area) into `body`. */
function drawInto(body: HTMLElement, a: LmAnswer, opts: Omit<LmDrawOpts, "t" | "sel">, withBar: boolean, key: string | null = null): void {
  if (!host) return;
  const t = host.t;
  const head = document.createElement("div");
  head.className = "fm-head";
  const keep = opts.columns ? new Set(opts.columns) : null;
  const cols = a.columns.filter((c) => !keep || keep.has(c.id));
  const ids = cols.flatMap((c) => c.rows);
  const hidden = hiddenSet(key);
  const hiddenN = hiddenCount(key, a);
  const rows = a.rows.filter((r) => ids.includes(r.id) && !hidden?.has(r.id));
  const count = document.createElement("span");
  count.className = "fm-count-line";
  count.dataset.lmIdentities = String(rows.filter((r) => r.kind === "identity").length);
  count.dataset.lmColumns = String(cols.filter((c) => c.id).length);
  count.textContent = t("lm.count", { n: rows.filter((r) => r.kind === "identity").length,
                                      s: cols.filter((c) => c.id).length, u: rows.filter((r) => r.kind === "ut").length });
  head.append(count, legend(t));
  // MICRO-PT33 · on the Matrix's engine: «Fit» as the Matrix's
  const canvas = !!key && body.classList.contains("tile-fmbody");
  if (canvas) {
    const fitB = document.createElement("button");
    fitB.type = "button";
    fitB.className = "fm-foldall fm-fit";
    fitB.dataset.fmFit = "1";
    fitB.textContent = t("pt10.fit");
    fitB.title = t("pt10.fitTitle");
    fitB.addEventListener("click", () => fmFit(key!));
    head.appendChild(fitB);
  }
  // MICRO-PT39 · rows removed from this view: how many, and the way back
  if (hiddenN) {
    const back = document.createElement("button");
    back.type = "button";
    back.className = "fm-foldall lm-show-hidden";
    back.dataset.lmShowHidden = String(hiddenN);
    back.textContent = t("pt39.showHidden", { n: hiddenN });
    back.title = t("pt39.showHiddenTitle");
    back.addEventListener("click", () => { lmShowAll(key); host?.changed(); });
    head.appendChild(back);
  }
  if (asks.landscape.stale || (!host.landscape() && asks.observations.stale)) head.classList.add("fm-stale");
  body.appendChild(head);
  if (withBar) body.appendChild(bindingsBar(a, t));
  if (!a.lanes.length) body.appendChild(note("lm.noLanes", undefined, "nolanes"));
  const wrap = document.createElement("div");
  wrap.className = "fm-scroll lm-scroll";
  const sel = localSel ?? host.selected();
  body.appendChild(wrap);
  // MICRO-PT33 (E.D., 11 Dec 2026: the two views with lanes together) · the
  // Landscape Matrix on the Matrix's engine: lanes, chips pinned to the left,
  // pan, zoom, «Fit» — the same as the Palimpsest's.
  // MICRO-PT37 · and a SCENE as the Palimpsest's (PT36): painted on the
  // engine's canvas, touched by its hit test; no SVG in the page (the panel
  // drawn without the engine — step 2 read alone — keeps its SVG)
  if (canvas && engineOn()) {
    const drawn = lmScene(a, { ...opts, sel, t, lit: host.lit?.() ?? null, selSet: host.selection?.() ?? null, hidden });
    body.classList.add("fm-body-canvas");
    wrap.dataset.lmScene = String(drawn.scene.pal.lm?.shown ?? 0);
    setEngineScene(wrap, drawn.scene);
    const rows = drawn.scene.pal.hits.filter((x) => x.kind === "row").map((x) => ({ x: x.x, y: x.y, w: x.w, h: x.h }));
    armEngineView(wrap, key!, { lanes: () => drawn.scene.lanes, boxList: () => rows });
  } else {
    // the SVG shown; its scene kept beside it (the hit test, the probes), not painted
    const drawn = lmScene(a, { ...opts, sel, t, lit: host.lit?.() ?? null, selSet: host.selection?.() ?? null, hidden });
    wrap.innerHTML = drawn.svg;
    setEngineScene(wrap, drawn.scene, false);
    if (canvas) {
      body.classList.add("fm-body-canvas");
      armEngineView(wrap, key!, { boxes: { sel: "g[data-lm-x]", x: "data-lm-x", y: "data-lm-y", w: "data-lm-w", h: "data-lm-h" } });
    }
  }
  wire(wrap, a, key);
  const c = sel ? card(a, sel, t) : null;
  if (c) body.appendChild(c);
}

function statusNote(st: Ask): HTMLElement | null {
  if (st.status === "missing") return note("lm.missing", undefined, "missing");
  if (st.status === "off") return note("fm.off", undefined, "off");
  if (st.status === "error") return note("fm.error", { why: st.error ?? "" }, "error");
  if (!st.answer) return note("fm.loading", undefined, "loading");
  return null;
}

/** MICRO-PT34 · the frame of the question: the districts (the trays,
 *  `DistrictNode`) of the study, a chip each (a click selects it) */
function frameLine(a: LmAnswer, t: LmHost["t"]): HTMLElement {
  const line = document.createElement("div");
  line.className = "lm-frame";
  line.dataset.lmFrame = String(a.districts?.length ?? 0);
  const k = document.createElement("span");
  k.className = "lm-frame-title";
  k.textContent = t("pt34.frame");
  k.title = t("pt34.frameHint");
  line.appendChild(k);
  if (!a.districts?.length) {
    const none = document.createElement("span");
    none.className = "fm-note";
    none.textContent = t("pt34.frameNone");
    line.appendChild(none);
    return line;
  }
  for (const d of a.districts) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "lm-frame-chip";
    b.dataset.lmDistrict = d.id;
    b.textContent = d.name + (d.kind ? ` · ${t(`pt34.districtKind.${d.kind}`)}` : "");
    b.addEventListener("click", () => host?.select(d.id));
    line.appendChild(b);
  }
  return line;
}

/** MICRO-PT34 · the Landscape Matrix of the study open (no landscape file):
 *  its observations by the lanes of its epochs; the lanes take a node dragged
 *  from the Outliner (main.ts, lane-drop.ts) and a free geometry «Read as…» */
function observationsInto(body: HTMLElement, winId: string): void {
  if (!host) return;
  const st = asks.observations;
  if (!host.active()) { body.appendChild(note("lm.noLandscape", undefined, "none")); return; }
  const n = statusNote(st);
  if (n) { body.appendChild(n); return; }
  // the observations only: the works of the study are the Palimpsest's (a
  // geometry «Read as… › work» goes there); the landscape file keeps its
  // identities (the handles of the sites, MF03)
  const a0 = st.answer!;
  const keep = new Set(a0.rows.filter((r) => r.kind === "ut").map((r) => r.id));
  const a: LmAnswer = { ...a0, rows: a0.rows.filter((r) => keep.has(r.id)),
    columns: a0.columns.map((c) => ({ ...c, rows: c.rows.filter((id) => keep.has(id)) })).filter((c) => c.rows.length || !c.id),
    chain: a0.chain.filter((c) => keep.has(c.former) && keep.has(c.latter)),
    after: a0.after.filter((c) => keep.has(c.later) && keep.has(c.earlier)) };
  if (!a.columns.length) a.columns = [{ id: "", name: null, code: "", rows: [] }];
  const hint = note("pt34.studyHint", undefined, "study");
  hint.classList.add("lm-zoom-hint");
  body.appendChild(hint);
  body.dataset.lmMode = "observations";
  drawInto(body, a, { columns: null, colW: 220, counts: true }, false, `lm:${winId}`);
  const head = body.querySelector(".fm-head");
  if (head) head.after(frameLine(a, host.t)); else body.prepend(frameLine(a, host.t));
  if (!a.rows.some((r) => r.kind === "ut")) {
    const empty = note("pt34.noObservations", undefined, "empty");
    body.querySelector(".lm-frame")?.after(empty);
  }
}

/** The area «Landscape Matrix»: the whole city, the bar of the bonds. */
export function renderLandscapeMatrixInto(body: HTMLElement, winId: string): void {
  if (!host) return;
  lmAsk();
  body.textContent = "";
  body.classList.add("fm-body", "lm-body");
  delete body.dataset.lmMode;
  if (!host.landscape()) { observationsInto(body, winId); return; }
  const st = asks.landscape;
  const n = statusNote(st);
  if (n) { body.appendChild(n); return; }
  drawInto(body, st.answer!, { columns: null, colW: 150, counts: true }, true, `lm:${winId}`);
}

// ── the zoom of the Functional Matrix ───────────────────────────────────────

const zoomOf = new Map<string, ZoomLevel>();
export function lmZoom(winId: string): ZoomLevel { return zoomOf.get(winId) ?? 1; }
export function setLmZoom(winId: string, level: number): void {
  zoomOf.set(winId, Math.max(1, Math.min(4, Math.round(level))) as ZoomLevel);
}

/** MICRO-PT1 (E.D., 2 Dec 2026: «lo slider è inchiodato, funziona male») ·
 *  the STEPS of the zoom, for the head of a Functional Matrix: ← the step
 *  closer to the detail, the step's name, → the step farther (the four of
 *  today: inside the building · the building in time · the site with its
 *  neighbours · the city). `toMatrix`: the step after «inside the building» —
 *  the Matrix with its units (the tab Pattern of a graph window). The keys
 *  ← → when the panel has the focus (functional-matrix.ts). */
export function zoomControl(winId: string, onChange: () => void, toMatrix?: () => void): HTMLElement {
  const t = host!.t;
  const box = document.createElement("span");
  box.className = "lm-zoom lm-steps";
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", t("lm.zoom.aria"));
  box.title = t("lm.zoom.hint");
  box.dataset.fmZoom = winId;
  const level = lmZoom(winId);
  box.dataset.fmZoomLevel = String(level);
  const go = (to: number): void => { setLmZoom(winId, to); onChange(); };
  const arrow = (dir: "detail" | "whole"): HTMLButtonElement => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "lm-step";
    b.dataset.fmStep = dir;
    b.textContent = dir === "detail" ? "←" : "→";
    const to = dir === "detail" ? level - 1 : level + 1;
    let words: string;
    if (dir === "detail" && to < 1) {
      if (toMatrix) { words = t("lm.zoom.toMatrix"); b.dataset.fmStepTo = "matrix"; b.addEventListener("click", () => toMatrix()); }
      else { words = t("lm.zoom.first"); b.disabled = true; }
    } else if (dir === "whole" && to > 4) {
      words = t("lm.zoom.last"); b.disabled = true;
    } else {
      words = t(dir === "detail" ? "lm.zoom.closer" : "lm.zoom.farther", { step: t(`lm.zoom.${to}`) });
      b.dataset.fmStepTo = String(to);
      b.addEventListener("click", () => go(to));
    }
    b.title = words;
    b.setAttribute("aria-label", words);
    return b;
  };
  const out = document.createElement("span");
  out.className = "lm-zoom-label";
  out.dataset.fmZoomLabel = String(level);
  out.setAttribute("aria-live", "polite");
  out.textContent = t(`lm.zoom.${level}`);
  out.title = t("lm.zoom.stepOf", { n: level, of: 4 });
  const dots = document.createElement("span");
  dots.className = "lm-step-dots";
  dots.setAttribute("aria-hidden", "true");
  dots.textContent = [1, 2, 3, 4].map((n) => (n === level ? "●" : "○")).join("");
  box.append(arrow("detail"), out, dots, arrow("whole"));
  return box;
}

/** Steps 2–4 into the body of a Functional Matrix. */
export function renderZoomInto(body: HTMLElement, winId: string): void {
  if (!host) return;
  lmAsk();
  const level = lmZoom(winId);
  const land = host.landscape();
  const width = Math.max(420, (body.clientWidth || 640) - 8);
  if (land && asks.landscape.answer) {
    const a = asks.landscape.answer;
    const cols = lmColumnsOf(level, a);
    if (level < 4 && !cols) {
      if (level === 2) return identitiesInto(body, width);
      body.appendChild(note("lm.zoom.noSite", undefined, "nosite"));
      return;
    }
    const n = cols?.length ?? a.columns.length;
    const colW = level === 2 ? Math.max(220, width - 120) : level === 3 ? Math.max(130, Math.floor((width - 110) / Math.max(1, n))) : 150;
    const hint = note(`lm.zoom.hint${level}`, undefined, `zoom${level}`);
    hint.classList.add("lm-zoom-hint");
    body.appendChild(hint);
    drawInto(body, a, { columns: cols, colW, counts: true }, level === 4, `lmz:${winId}`);
    return;
  }
  if (land) {
    const n = statusNote(asks.landscape);
    if (n) { body.appendChild(n); return; }
  }
  if (level === 2) return identitiesInto(body, width);
  body.appendChild(note("lm.zoom.noLandscape", undefined, "nolandscape"));
}

function identitiesInto(body: HTMLElement, width: number): void {
  const st = asks.identities;
  const n = statusNote(st);
  if (n) { body.appendChild(n); return; }
  const a = st.answer!;
  if (!a.rows.length) { body.appendChild(note("lm.zoom.noIdentities", undefined, "empty")); return; }
  const hint = note("lm.zoom.hint2alone", undefined, "zoom2");
  hint.classList.add("lm-zoom-hint");
  body.appendChild(hint);
  drawInto(body, a, { columns: null, colW: Math.max(220, width - 120), counts: true }, false);
}

/** A path relative to a folder (the composition writes the cited file's path
 *  relative to the landscape file, as LG2 did); the path itself when the two
 *  do not share a root. Pure: no file is read. */
export function relPath(fromDir: string, to: string): string {
  const sep = /\\/.test(fromDir) || /\\/.test(to) ? "\\" : "/";
  const a = fromDir.split(/[\\/]/).filter(Boolean);
  const b = to.split(/[\\/]/).filter(Boolean);
  if (!a.length || !b.length || a[0] !== b[0]) return to;
  let i = 0;
  while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++;
  return [...Array(a.length - i).fill(".."), ...b.slice(i)].join(sep);
}
