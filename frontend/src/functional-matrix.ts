/**
 * MICRO-MF01 (E.D., 22 Nov 2026) · THE FUNCTIONAL MATRIX — a type of area.
 *
 * EMBARGO (MICRO-SEG30): the function `functional-matrix` of the register
 * (features.ts) is under embargo. This module is reached ONLY through
 * `featureOn("functional-matrix")` / `LAB` (rule 4 of the register): in the
 * community build nothing imports what it draws, and its texts live in the
 * `LAB_TEXTS` blocks of i18n.ts.
 *
 * What it draws (the «scrivania», cc-runs/scrivania, approved by E.D.): the
 * LANES shared with the Matrix (the graph's epochs, or the container's
 * horizons when a Matrix reads by horizons); each functional unit
 * (FunctionalUnitNodeGroup, LG2) as a pair of BRACES with thin lines above
 * and below (U6-bis, E.D.'s glyph), opening in the lane where its declared
 * life begins, nested by `is_in_functional_unit`; the colour of the braces is
 * the DEGREE OF EVIDENCE s3Dgraphy reads from its members (red stratigraphic,
 * orange documentary, blue reconstructive, grey symbol — U5); inside, the
 * members as INSTANCES (the master's glyph, dashed; «↑epoch» when the member
 * comes from an earlier lane) — a US shared by two units is an instance in
 * both; a unit with many members is drawn CLOSED with its number («{ 37 }», a
 * click opens it); the `changed_from` chain between functional units dotted,
 * with its kind (ruin, reconstruction, reuse…).
 *
 * NOTHING IS COMPUTED HERE (CLAUDE.md, invariant 2): the bridge answers
 * `POST /functional-matrix` with s3Dgraphy's `functional_matrix` (the route
 * lives in tools/em_py_lab.py: the community sidecar has none). This module
 * asks when the document changes (a signature, a debounce), keeps the last
 * answer in memory, and draws it. The document receives nothing.
 */
import { nodeStyle } from "./palette";
import { patternRole, patternRules, roleInnerDash } from "./pattern-rules";
import { polygonOf } from "./shape-geom";
import { trackpadClassifier } from "./wheel-kind";
import { armLanes, ENGINE_MAX_K, ENGINE_MIN_K, fitView, laneEngineOn, paintLanes } from "./lane-engine";
// MICRO-PT25 · the plural of a count (`tn`, MICRO-CONTENTS-3 G8): the family is
// chosen by the language's plural rules, the words still come through `FmHost.t`
import { tn } from "./i18n";
// MICRO-PT43 · the crown of a work: the HC1 glyph of the datamodel, small
import { crownBox, crownGlyphKey, crownSize } from "./pattern-canvas";
import { glyphByKey, glyphPathsSvg } from "./glyphs";
// MICRO-PT36 · the Palimpsest as a Scene: built with the drawing, painted on a
// canvas, touched by hit tests (palimpsest-scene.ts)
import { PalBuild, cubicPts, dashOfAttr, ellipseD, hitCentre, paintPalimpsest, palFacts, palPick, roundRectD,
         type PalHit, type PalLive, type PalPick, type PalScene } from "./palimpsest-scene";

// ── the answer of the bridge (s3dgraphy.functional_matrix) ──────────────────

export type Evidence = "stratigraphic" | "documentary" | "reconstructive" | "symbol";
type Span = [number | null, number | null];

export interface FmLane { id: string; name: string; start: number | null; end: number | null }
export interface FmMember {
  id: string; name: string; type: string | null; lane: string | null;
  from_lane: string | null; from_name: string | null; life: Span; alive: boolean;
  evidence: Evidence | null;
  /** MICRO-MF09 · every lane its life touches (absent: an older bridge) */
  lanes?: string[];
}
/** MICRO-MF09 · a lane a unit is present in, with the share of the overlap
 *  (the part of the horizon its life covers: for shading, never for choosing) */
export interface FmPresent { id: string; share: number | null; share_of_life?: number | null; interval?: Span; by?: "life" | "window" }
export interface FmUnit {
  id: string; name: string; scale: string | null; life: Span; lane: string | null; lanes: string[];
  /** MICRO-MF09 · `lanes` with their share (absent: an older bridge) */
  present?: FmPresent[];
  parents: string[]; children: string[]; members: FmMember[]; count: number; count_all: number;
  evidence: Evidence; evidence_own: Evidence; collapsed: boolean;
  /** MICRO-PT2 · data.pattern_role (node datamodel 1.6.60, an OPEN vocabulary:
   *  exemplar · type · a term it does not list); absent: an older bridge */
  role?: string | null;
  /** MICRO-PT6 · a pattern that declares no life: the life of its sub-patterns
   *  and members AS A PROPOSAL (s3Dgraphy functional_relations.proposed_life),
   *  never written — drawn dashed in its proposed lane; null/absent otherwise */
  life_proposed?: FmProposedLife | null;
  /** MICRO-PT7 · the DECLARED representation in space (s3Dgraphy
   *  pattern_representation.declared: the quale footprint on the pattern, a
   *  POINT or an areal in the graph's CRS, with its source); null/absent when
   *  not declared or an older bridge */
  representation?: FmRep | null;
  /** MICRO-PT8 · the point a pattern has from afar when it declares nothing:
   *  the barycentre climbing up over its sub-patterns and its members' own
   *  footprints (s3Dgraphy pattern_representation.derived_points), drawn
   *  lighter and dotted; null when no geometry anywhere below */
  representation_derived?: { point: number[]; crs: string | null; from: string[]; rule: string } | null;
  /** MICRO-PT10 · the STATUS of its representation, said explicitly (s3Dgraphy
   *  pattern_representation): declared (its own point or areal, with its
   *  source or none), derived (leans on its members / sub-patterns: which, how
   *  many), none (no place); absent: an older bridge (`fmRepStatus` reads the rest) */
  representation_status?: FmRepStatus | null;
}
export interface FmRepStatus {
  status: "declared" | "derived" | "none";
  form?: "point" | "areal" | null;
  from?: string[];
  n?: number;
  source?: { id: string; name: string } | null;
  [k: string]: unknown;
}
/** MICRO-PT10 · the status of a pattern's representation: the bridge's when it
 *  says it, else read from what the answer has (declared → derived → none) */
export function fmRepStatus(u: FmUnit): FmRepStatus {
  const st = u.representation_status;
  if (st && (st.status === "declared" || st.status === "derived" || st.status === "none")) return st;
  const rep = u.representation;
  if (rep?.form) return { status: "declared", form: rep.form, source: rep.source ? { id: rep.source.id, name: rep.source.name } : null };
  const d = u.representation_derived;
  if (d) return { status: "derived", from: d.from, n: d.from.length };
  return { status: "none" };
}
export interface FmRep {
  form: "point" | "areal" | null; crs: string | null; wkt: string | null;
  point?: number[]; polygons?: number[][][][]; centroid?: number[] | null;
  property_id: string; method: string | null;
  source: { id: string; name: string; type: string | null; extractor: string } | null;
  error?: string;
  /** MICRO-PT8 · the CRS the declared one was reprojected from (pyproj, in
   *  the bridge) when it was written in another one; absent: same grid */
  reprojected_from?: string | null;
}
export interface FmProposedLife {
  life: Span; from: string[]; rule: string; lanes: string[]; present?: FmPresent[]; lane: string | null;
  /** the epochs that would DECLARE it («Accept the proposed life») */
  epochs: { first: string | null; last: string | null };
}
/** MICRO-PT6 · a relation between two patterns (s3Dgraphy functional_relations) */
export type FmRelKind = "order" | "same_time" | "succession" | "contact" | "comparison";
export type FmRelStatus = "derived" | "declared" | "consolidated" | "conflict";
export interface FmRelation {
  id: string; kind: FmRelKind; a: string; b: string; status: FmRelStatus; reason: string | null;
  derived: { before?: string | null; mixed?: boolean; ab?: number; ba?: number; evidence?: string[];
             shared?: string[]; physical?: string[]; n_physical?: number;
             /** MICRO-PT8 · the order through intermediate patterns: steps, path */
             direct?: number; transitive?: boolean; steps?: number | null; paths?: string[][] } | null;
  declared: { edge_id: string; edge_type: string; origin: string | null;
              source: { id: string; name: string; type: string | null; found: boolean } | null;
              /** MICRO-PT8 · is_comparable_to: the role (an OPEN vocabulary) and the side it was drawn from */
              role?: string | null; drawn_from?: string | null } | null;
}
/** MICRO-PT8 · a cycle: two patterns ordered both ways (transitively), or a
 *  cycle among the units — an error, with its path for the warnings */
export interface FmCycle { id: string; kind: "patterns" | "units"; a: string; b: string; paths: string[][]; text: string }
export interface FmRelations {
  relations: FmRelation[];
  conflicts: Array<{ id: string; a: string; b: string; kind: FmRelKind; reason: string | null; text: string }>;
  rule: string;
  cycles?: FmCycle[];
  /** the depth the transitive order climbed to (s3Dgraphy TRANSITIVE_DEPTH) */
  depth?: number;
}
export interface FmChain { edge_id: string; latter: string; former: string; change_type: string | null;
                           transformation_kind: string | null; label: string }
export interface FmSource { extractor: string; name: string; type: string | null; authors: string[];
                            sources: Array<{ id: string; name: string; type: string | null }> }
export interface FmProperty { id: string; name: string; value: unknown; sources: FmSource[] }
export interface FmHow {
  id: string; name: string; function: FmProperty | null; scale: string | null; life: Span;
  life_from: { start: "property" | "epochs"; end: "property" | "epochs" };
  epochs: { has_first_epoch: Array<{ id: string; name: string }>; survive_in_epoch: Array<{ id: string; name: string }> };
  uses: Array<{ property_id: string; value: unknown; valid_from: number | null; valid_to: number | null }>;
  properties: FmProperty[]; members: Array<{ id: string; name: string; type: string | null }>;
  members_all: number; children: string[]; parents: string[]; evidence: Evidence; sites: string[];
  role?: string | null;
}
export interface FmCoherence {
  members_not_alive: Array<{ unit: string; member: string; unit_life: Span; member_life: Span }>;
  children_outside: Array<{ child: string; parent: string; child_life: Span; parent_life: Span }>;
  undated: Array<{ unit: string; member: string }>;
  coverage: Record<string, { name: string; interval: Span; alive: number; read: number; unread: string[] }>;
  /** MICRO-PT40 · the twin works (s3Dgraphy `functional_units.twins`; absent: an older bridge) */
  twins?: FmTwinGroup[];
}
/** MICRO-PT40 · one group of twin works, the oldest first */
export interface FmTwinGroup {
  name: string; scale: string | null; members: string[];
  units: Array<{ id: string; name: string; created_at: string | null; parents: string[] }>;
}
export interface FmAnswer {
  lanes: FmLane[]; units: FmUnit[]; roots: string[]; readers: Record<string, string[]>;
  chain: FmChain[]; coherence: FmCoherence; how: Record<string, FmHow>;
  /** MICRO-PT6 · the relations between patterns (absent: an older bridge) */
  relations?: FmRelations;
  /** MICRO-PT8 · «rappresentazione senza fonte», «pattern senza luogo» */
  representation_issues?: Array<{ id: string; node: string; kind: "no_source" | "no_place"; text: string }>;
  /** MICRO-PT8 · the roles of a comparison (suggested + those in the graph) */
  comparison_roles?: string[];
  /** MICRO-PT43 · the CROWNED works (s3Dgraphy heritage.crowned_works, in the
   *  bridge) and the natures of the valuations in force; absent / null: an
   *  older bridge or s3Dgraphy */
  crowned?: Array<{ work: string; kinds: string[] }> | null;
}

export type FmStatus = "idle" | "loading" | "ok" | "off" | "missing" | "error";
export interface FmState { status: FmStatus; answer: FmAnswer | null; error?: string; stale: boolean }

/** What the page gives this module (main.ts binds it: ONE place decides where
 *  the bridge is, what the document is, what is selected). */
export interface FmHost {
  bridge(): Promise<string>;
  /** the active graph: an object that identifies it, its em.json, and the
   *  nodes and edges the signature reads */
  doc(): { owner: object; json: () => string;
           nodes: ReadonlyArray<{ id: string; node_type?: string; name?: string | null; data?: unknown; description?: string | null }>;
           edges: ReadonlyArray<{ edge_type?: string; source: string; target: string }> } | null;
  /** the lanes of the Matrix when it reads by horizons; null → the epochs */
  lanes(): Array<{ id: string; name: string; start: number | null; end: number | null }> | null;
  lang(): string;
  selected(): string | null;
  select(id: string): void;
  t(key: string, vars?: Record<string, string | number>): string;
  /** an answer landed: repaint the windows, the issues, the Inspector */
  changed(): void;
  /** MICRO-MF05 · the jar (functional-jar.ts): the gestures that WRITE the
   *  memberships — main.ts applies them as one step of the store */
  jar?: {
    /** an instance dragged from the brace `from` to the brace `to`; `copy`: Alt held */
    move(member: string, from: string, to: string, copy: boolean): void;
    /** «Read as…» on the selection */
    readAs(): void;
  };
  /** MICRO-MF07 · a graph with no functional unit: the row with its actions */
  empty?(body: HTMLElement): void;
  /** MICRO-PT43 · the HDT panel is on (lab): the crown is drawn on the
   *  crowned works, and a window may show only them («HDT only») */
  hdt?: { only(winId: string): boolean; setOnly(winId: string, on: boolean): void;
          /** MICRO-PT47 · which crowned works: all · institutional · of a community */
          kind?(winId: string): HdtFilterKind; setKind?(winId: string, k: HdtFilterKind): void };
  /** MICRO-PT3 p.7 · «the scale from the distance»: per group of units, the
   *  share of the open 3D Space's diagonal their proxies fill on the screen
   *  (null for a group with no proxy); null altogether when no Space is open */
  footprints?(groups: string[][]): Array<number | null> | null;
  /** MICRO-PT33 · the open 3D Space's camera brought to where `units` fill
   *  `share` of its diagonal (false: no Space, or none of them drawn) */
  frameShare?(units: string[], share: number): boolean;
  /** MICRO-PT1/PT2 · the role of a pattern, read from its node
   *  (`data.pattern_role`, node datamodel 1.6.60, an OPEN vocabulary): «type»
   *  (the synthetic pattern) is drawn with a double border
   *  (em_visual_rules `role_modifiers`), any other role as an exemplar. */
  role?(id: string): string | null;
  /** MICRO-SP6 p.3 · a graph with ONE declared scale has no step above it:
   *  «create one» — the creation of a pattern (MICRO-PT5's when it is there,
   *  the jar's «New pattern…» meanwhile) on the patterns `of` that step */
  createWider?(of: string[], scale: string): void;
  /** MICRO-PT5 · creating a pattern (main.ts writes it, one step of the store):
   *  «Group into a pattern…» on the selection, «New pattern…» (empty), a
   *  circle dropped on another one (nesting), the multiple selection */
  create?: {
    group(): void;
    empty(): void;
    /** `member` (a pattern) put inside `into`; false: refused or nothing */
    nest(member: string, into: string): boolean;
    /** ⇧ / ⌘ click: in or out of the multiple selection */
    toggle(id: string): void;
    /** the multiple selection (all of it) */
    selection(): string[];
    /** something selected can enter a pattern */
    canGroup(): boolean;
    /** MICRO-PT6 · the lasso: these ids become the selection (`add`: added to it) */
    selectMany?(ids: string[], add: boolean): void;
    /** MICRO-PT6 · the right click on a pattern (a circle, its braces): the menu
     *  «Group into a pattern…», «New pattern…», «Put inside…», «Take out of…»,
     *  «Open / Close» at the page point */
    menu?(id: string, x: number, y: number, fold: () => void, open: boolean): void;
    /** MICRO-PT6 · `member` taken out of the pattern `from` (dragged out of it) */
    unnest?(member: string, from: string): boolean;
    /** MICRO-PT6 · «Accept the proposed life»: the epochs written (one step) */
    acceptLife?(id: string, first: string, last: string | null): void;
    /** MICRO-PT10 · may `member` go inside `into`? false: a cycle (itself or
     *  one of its descendants) — the ⌥-drag lights it «no» */
    canNest?(member: string, into: string): boolean;
  };
  /** MICRO-PT38 · the maniglia of a work (the bullet on the right of its
   *  circle, or of its braces' head row), as a unit's in the Matrix: released
   *  on a node (`target`: another work, a member drawn in braces) it links
   *  them — the edges the datamodel admits, a menu when more than one; in the
   *  void (`target` null) the menu of the new nodes those edges admit, born in
   *  the epoch of the lane under the release (`lane`, null: none). Page point. */
  link?(work: string, target: string | null, x: number, y: number, lane: string | null): void;
  /** MICRO-PT10 · where the hand put the patterns (the layout's view layer,
   *  `layout.views.pattern`, one step of the store per gesture) */
  pins?: {
    get(step: string): FmPins;
    set(step: string, pins: Array<{ lane: string; id: string; at: { x: number; dy: number } | null }>): void;
    /** «Rearrange»: the step's pins away, the automatic layout back */
    clear(step: string): void;
  };
}

/** MICRO-PT1 · how one drawing of the Functional Matrix is asked: the tab
 *  «Pattern» of a graph window draws the same component with the window's
 *  filter, and its last step towards the detail lands in the Matrix. */
export interface FmRenderOpts {
  /** the window's detail filter: a member whose type it hides is not drawn */
  shows?(type: string | null): boolean;
  /** the step after «inside the building»: the Matrix of this window */
  toMatrix?(): void;
  /** MICRO-PT4 · the tab Pattern of a graph window: the steps live in the
   *  window's head (`fmStepHead`), the legend in its legend panel
   *  (`fmLegendSection`), the patterns of the step are circles until opened */
  tab?: boolean;
  /** MICRO-PT4 · the head drew the steps: after a step it is drawn again */
  headChanged?(): void;
  /** MICRO-PT4 · the body the head's steps animate (the tab's layer) */
  body?(): HTMLElement | null;
}

let host: FmHost | null = null;
export function setFunctionalMatrixHost(h: FmHost): void { host = h; }

/** MICRO-MF03 · the semantic zoom (embargo `landscape-matrix`): the slider in
 *  the head and the steps 2–4 (landscape-matrix.ts), given by main.ts when the
 *  function is on. Step 1 is this module's drawing. */
export interface FmZoom {
  level(winId: string): number;
  control(winId: string, onChange: () => void, toMatrix?: () => void): HTMLElement;
  draw(body: HTMLElement, winId: string): void;
  /** MICRO-PT2 · set the landscape's step (1 = none, 4 = the city) */
  set?(winId: string, level: number): void;
  /** MICRO-PT2 · is a landscape open (its city is the step «territory»)? */
  landscape?(): boolean;
}
let zoom: FmZoom | null = null;
export function setFmZoom(z: FmZoom | null): void { zoom = z; }

// ── the asker ────────────────────────────────────────────────────────────────

let state: FmState = { status: "idle", answer: null, stale: false };
let lastSig: string | null = null;
let lastOwner: object | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let seq = 0;
/** MICRO-MF05 · the request whose answer is in `state` (the jar's check of
 *  coherence waits for an answer asked AFTER its gesture) */
let landed = 0;
let lastAttempt = 0;
const DEBOUNCE_MS = 400;
const RETRY_MS = 5000;

export function fmState(): FmState { return state; }

/** MICRO-MF05 · the counters of the asker: `asked` the last request made (or
 *  about to be: a debounce pending counts as one more), `landed` the one whose
 *  answer is drawn. An answer with `landed > n` was asked after `asked` was n. */
export function fmSeq(): { asked: number; landed: number; pending: boolean } {
  return { asked: seq, landed, pending: timer != null };
}

/** What the drawing depends on: every node's id, type and name, every
 *  property's value, every epoch's bounds, every edge; the lanes; the
 *  language. A description typed in the Inspector does not re-ask. */
export function fmSignature(doc: NonNullable<ReturnType<FmHost["doc"]>>,
                            lanes: unknown, lang: string): string {
  const parts: string[] = [lang, JSON.stringify(lanes ?? null)];
  for (const n of doc.nodes) {
    const d = (n.data ?? {}) as Record<string, unknown>;
    let extra = "";
    if (n.node_type === "property" || n.node_type === "PropertyNode")
      extra = String(d.value ?? n.description ?? "");
    else if (n.node_type === "EpochNode")
      extra = `${String(d.start_time ?? "")}/${String(d.end_time ?? "")}`;
    else if (n.node_type === "FunctionalUnitNodeGroup")
      extra = String(d.scale ?? "");
    // MICRO-PT43 · the nature of a valuation decides the crown's kinds
    else if (n.node_type === "heritage_valuation")
      extra = String(d.valuation_kind ?? "");
    parts.push(`${n.id}|${n.node_type ?? ""}|${n.name ?? ""}|${extra}`);
  }
  for (const e of doc.edges) parts.push(`${e.edge_type ?? ""}|${e.source}|${e.target}`);
  return parts.join("\n");
}

/** Ask again when what the drawing depends on changed (or the bridge was
 *  unreachable a while ago). Cheap when nothing changed. */
export function fmAsk(): void {
  if (!host) return;
  const doc = host.doc();
  if (!doc) {
    if (state.status !== "idle") { state = { status: "idle", answer: null, stale: false }; lastSig = null; host.changed(); }
    return;
  }
  const lanes = host.lanes();
  const lang = host.lang().toLowerCase().startsWith("it") ? "it" : "en";
  const sig = fmSignature(doc, lanes, lang);
  const changed = sig !== lastSig || doc.owner !== lastOwner;
  const retry = (state.status === "off" || state.status === "error") && Date.now() - lastAttempt > RETRY_MS && timer == null;
  if (!changed && !retry) return;
  if (doc.owner !== lastOwner) state = { status: "idle", answer: null, stale: false };
  lastSig = sig;
  lastOwner = doc.owner;
  if (state.status === "ok") state = { ...state, stale: true };
  if (timer != null) clearTimeout(timer);
  const wait = state.status === "idle" ? 0 : DEBOUNCE_MS;
  const body = () => `{"doc":${doc.json()},"lanes":${JSON.stringify(lanes)},"lang":"${lang}"}`;
  timer = setTimeout(() => { timer = null; void ask(body()); }, wait);
}

async function ask(body: string): Promise<void> {
  if (!host) return;
  const mine = ++seq;
  lastAttempt = Date.now();
  if (state.status === "idle" || state.status === "off") state = { ...state, status: "loading" };
  let next: FmState;
  try {
    const res = await fetch(`${await host.bridge()}/functional-matrix`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body,
    });
    if (res.status === 404) {
      next = { status: "missing", answer: null, stale: false };
    } else if (!res.ok) {
      let msg = `bridge error ${res.status}`;
      try { const j = await res.json(); if (j?.error) msg = String(j.error); } catch { /* not JSON */ }
      next = { status: "error", answer: null, error: msg, stale: false };
    } else {
      next = { status: "ok", answer: (await res.json()) as FmAnswer, stale: false };
    }
  } catch {
    next = { status: "off", answer: null, stale: false };
  }
  if (mine !== seq) return;
  state = next;
  landed = mine;
  host.changed();
}

/** For a test or a reload: forget the answer. */
export function fmReset(): void {
  if (timer != null) clearTimeout(timer);
  timer = null; lastSig = null; lastOwner = null; seq++;
  state = { status: "idle", answer: null, stale: false };
}

// ── what a selection lights ──────────────────────────────────────────────────

function unitsById(a: FmAnswer): Map<string, FmUnit> {
  return new Map(a.units.map((u) => [u.id, u]));
}

function descendants(by: Map<string, FmUnit>, id: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const todo = [id];
  while (todo.length) {
    const cur = todo.shift()!;
    if (seen.has(cur)) continue;
    seen.add(cur);
    out.push(cur);
    for (const c of by.get(cur)?.children ?? []) todo.push(c);
  }
  return out;
}

function ancestors(by: Map<string, FmUnit>, id: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>([id]);
  const todo = [...(by.get(id)?.parents ?? [])];
  while (todo.length) {
    const cur = todo.shift()!;
    if (seen.has(cur)) continue;
    seen.add(cur);
    out.push(cur);
    for (const p of by.get(cur)?.parents ?? []) todo.push(p);
  }
  return out;
}

export interface FmLit { units: Set<string>; fus: Set<string> }

/** What a selection lights (B): a click on a unit lights the functional units
 *  that read it (and the ones they are in); a click on a functional unit
 *  lights it, the units nested in it, the ones it is in, its chain, and ALL
 *  its members (from earlier lanes too). Null: nothing to light. */
export function fmLitOf(sel: string | null, a: FmAnswer | null = state.answer): FmLit | null {
  if (!sel || !a) return null;
  const by = unitsById(a);
  if (by.has(sel)) {
    const fus = new Set<string>([...descendants(by, sel), ...ancestors(by, sel)]);
    for (const c of a.chain) {
      if (c.latter === sel) fus.add(c.former);
      if (c.former === sel) fus.add(c.latter);
    }
    const units = new Set<string>();
    for (const d of descendants(by, sel)) for (const m of by.get(d)?.members ?? []) units.add(m.id);
    return { units, fus };
  }
  const readers = a.readers[sel];
  if (readers?.length) {
    const fus = new Set<string>();
    for (const r of readers) { fus.add(r); for (const x of ancestors(by, r)) fus.add(x); }
    return { units: new Set([sel]), fus };
  }
  return null;
}

/** The members the Matrix rings when a functional unit is selected (B). */
export function fmMatrixLit(sel: string | null): Set<string> | null {
  const a = state.answer;
  if (!sel || !a || !a.units.some((u) => u.id === sel)) return null;
  return fmLitOf(sel, a)?.units ?? null;
}

// ── C · coherence as issues of the one model (issues.ts) ────────────────────

export interface FmIssue { id: string; node: string; sev: "warn" | "info"; rule: "functional"; txt: string }

function year(v: number | null): string {
  if (v == null) return "…";
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 10) / 10);
}
export function fmSpan(s: Span | null | undefined): string {
  if (!s) return "—";
  return `${year(s[0])}–${year(s[1])}`;
}

/** The checks of `functional_units.coherence` (U3) as rows of `issues()`:
 *  a member not alive in its unit, a child outside its parent (warnings, on
 *  the member / the child); the units of an epoch no functional unit reads
 *  («not read», a MEASURE: a hint on the epoch). */
export function fmIssues(name: (id: string) => string): FmIssue[] {
  const a = state.answer;
  if (!a || !host) return [];
  const t = host.t;
  const out: FmIssue[] = [];
  a.coherence.members_not_alive.forEach((x, i) => out.push({
    id: `functional:member:${x.member}:${x.unit}:${i}`, node: x.member, sev: "warn", rule: "functional",
    txt: t("fm.issue.notAlive", { member: name(x.member), unit: name(x.unit), m: fmSpan(x.member_life), u: fmSpan(x.unit_life) }),
  }));
  a.coherence.children_outside.forEach((x, i) => out.push({
    id: `functional:child:${x.child}:${x.parent}:${i}`, node: x.child, sev: "warn", rule: "functional",
    txt: t("fm.issue.childOutside", { child: name(x.child), parent: name(x.parent), c: fmSpan(x.child_life), p: fmSpan(x.parent_life) }),
  }));
  // MICRO-PT6 · a declared relation the units contradict: «to verify»
  for (const x of a.relations?.conflicts ?? [])
    out.push({ id: `functional:relation:${x.id}`, node: x.b, sev: "warn", rule: "functional",
               txt: t("fm.issue.relation", { text: x.text }) });
  // MICRO-PT8 · a cycle (a transitive «mixed»): an error, with its path
  for (const x of a.relations?.cycles ?? [])
    out.push({ id: `functional:${x.id}`, node: x.a, sev: "warn", rule: "functional",
               txt: t("pt8.issue.cycle", { text: x.text, path: (x.paths[0] ?? []).map(name).join(" → ") }) });
  // MICRO-PT8 · a representation without a source, a pattern without a place
  for (const x of a.representation_issues ?? [])
    out.push({ id: `functional:${x.id}`, node: x.node, sev: x.kind === "no_source" ? "warn" : "info", rule: "functional",
               txt: x.text });
  const hasUnits = a.units.length > 0;
  if (hasUnits) {
    for (const [ep, c] of Object.entries(a.coherence.coverage)) {
      if (!c.unread.length) continue;
      const some = c.unread.slice(0, 8).map(name).join(", ") + (c.unread.length > 8 ? "…" : "");
      out.push({ id: `functional:unread:${ep}`, node: ep, sev: "info", rule: "functional",
                 txt: tn("fm.issue.unread", c.unread.length, { epoch: c.name, alive: c.alive, list: some }, t) });
    }
  }
  return out;
}

// ── the drawing ──────────────────────────────────────────────────────────────

const NS = "http://www.w3.org/2000/svg";
const RAIL = 96;          // the lanes' names, on the left
const IW = 60, IH = 18;   // an instance
const GAP = 4;
const HEAD = 22;          // the braces' label row
const PAD = 12;           // inside the braces, left and right
const LANE_MIN = 40;
/** the colour of the braces and of the bubble: the EM colours of the degree
 *  (U5), as the visual rules say them (MICRO-PT2: `node_styles.
 *  FunctionalUnitNodeGroup.evidence_modifiers` — the border of US / USD / USVs,
 *  the symbol grey) */
export function evidenceColour(ev: Evidence | null | undefined): string {
  const rules = patternRules();
  const m = ev ? rules.evidence[ev] : undefined;
  if (m?.from) return nodeStyle(m.from).border;
  if (m?.color) return m.color.toLowerCase();
  return rules.symbolGrey;
}

export const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

/** a brace, `k` = +1 the left one, −1 the right one (the scrivania's) */
export function bracePath(x: number, y: number, h: number, k: number): string {
  const m = y + h / 2, b = x + 5 * k, c = x + 8 * k;
  return `M${c},${y} C${b},${y} ${b},${y + 3} ${b},${y + 8} L${b},${m - 5} C${b},${m - 2} ${x + 2 * k},${m} ${x},${m} ` +
    `C${x + 2 * k},${m} ${b},${m + 2} ${b},${m + 5} L${b},${y + h - 8} C${b},${y + h - 3} ${b},${y + h} ${c},${y + h}`;
}

/** the master's glyph (em_visual_rules via `nodeStyle`), as an SVG shape,
 *  dashed: an instance */
function glyphSvg(type: string | null, x: number, y: number, w: number, h: number, dashed: boolean): string {
  const st = nodeStyle(type ?? undefined);
  const stroke = st.border;
  const fill = st.fill;
  const dash = dashed ? ' stroke-dasharray="3.5 2"' : "";
  const common = `fill="${esc(fill)}" stroke="${esc(stroke)}" stroke-width="1.4"${dash}`;
  const poly = polygonOf(st.shape, { x, y, w, h });
  // MICRO-PT144 · the SE hourglass: the lower triangle full, as in its icon
  const low = st.shape === "hourglass"
    ? `<polygon points="${[[x + w / 2, y + h / 2], [x + w, y + h], [x, y + h]].map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(" ")}" fill="${esc(stroke)}" stroke="none"/>`
    : "";
  if (poly) return `<polygon points="${poly.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(" ")}" ${common}/>` + low;
  if (st.shape === "ellipse" || st.shape === "circle")
    return `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" ${common}/>`;
  if (st.shape === "corner_brackets") {
    const t = Math.min(6, h / 3);
    return `<path d="M${x},${y + t}V${y}H${x + t}M${x + w - t},${y}H${x + w}V${y + t}M${x + w},${y + h - t}V${y + h}H${x + w - t}M${x + t},${y + h}H${x}V${y + h - t}" fill="none" stroke="${esc(stroke)}" stroke-width="1.4"${dash}/>`;
  }
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" ${common}/>`;
}

/** MICRO-PT36 · the same glyph as path data, for the scene's canvas: what
 *  `glyphSvg` draws, mark by mark (`open`: the corner brackets, a stroke only) */
function glyphD(type: string | null, x: number, y: number, w: number, h: number): { d: string; fill: string; stroke: string; open: boolean } {
  const st = nodeStyle(type ?? undefined);
  const poly = polygonOf(st.shape, { x, y, w, h });
  if (poly) return { d: "M" + poly.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join("L") + "Z", fill: st.fill, stroke: st.border, open: false };
  if (st.shape === "ellipse" || st.shape === "circle") return { d: ellipseD(x + w / 2, y + h / 2, w / 2, h / 2), fill: st.fill, stroke: st.border, open: false };
  if (st.shape === "corner_brackets") {
    const t = Math.min(6, h / 3);
    return { d: `M${x},${y + t}V${y}H${x + t}M${x + w - t},${y}H${x + w}V${y + t}M${x + w},${y + h - t}V${y + h}H${x + w - t}M${x + t},${y + h}H${x}V${y + h - t}`,
             fill: "none", stroke: st.border, open: true };
  }
  return { d: roundRectD(x, y, w, h, 2), fill: st.fill, stroke: st.border, open: false };
}
const ACCENT = "--accent|#4a7bd0";
/** MICRO-PT36 · a work as a node of the scene (its pattern facts: the circle
 *  the Matrix's `patternCircle` places in its box) */
function workNode(c: DrawCtx, u: FmUnit, kind: string, x: number, y: number, w: number, h: number, kids: number): void {
  const sc = c.sc!;
  sc.nodes.push({ id: `${kind}:${u.id}#${sc.nodes.length}`, instanceOf: u.id, x, y, w, h,
                  node: { id: u.id, node_type: "FunctionalUnitNodeGroup", name: u.name },
                  pattern: palFacts(u.count_all, kids, u.evidence, c.role?.(u.id) ?? u.role ?? null, fmIsEmpty(u)) });
}

/** a text that fits `max` px (≈ 5.6 px a character at 9 px) */
export function fit(s: string, max: number, px = 5.6): string {
  const n = Math.max(3, Math.floor(max / px));
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

interface Box { id: string; w: number; h: number; bubble?: boolean; draw(x: number, y: number): string;
  /** MICRO-PT36 · a later appearance (another lane of its life), not the master */
  appearance?: boolean }

interface DrawCtx {
  a: FmAnswer; by: Map<string, FmUnit>; laneName: Map<string, string>;
  lit: FmLit | null; sel: string | null; open: Set<string>; closed: Set<string>;
  t: FmHost["t"]; rects: Map<string, { x: number; y: number; w: number; h: number; cx?: number; cy?: number; r?: number }>;
  /** MICRO-PT1 · the members a window's filter shows (absent: all) */
  shows?: (type: string | null) => boolean;
  role?: (id: string) => string | null;
  /** MICRO-PT2 · the patterns that read each unit (a network, not a tree) */
  readers?: Record<string, string[]>;
  /** MICRO-PT2 · the step by scale drawn (null: the whole Functional Matrix) */
  scaleStep?: string | null;
  /** MICRO-PT4 · the tab Pattern's default for the patterns of the step: closed
   *  (circles) or open (braces); null: the panel's rule (PT1/PT2) */
  def?: FmFoldDefault | null;
  /** MICRO-PT5 · the rest of the multiple selection (⇧ / ⌘ click), marked too */
  selAll?: Set<string>;
  /** MICRO-PT36 · the scene written with the drawing (the tab on the engine) */
  sc?: PalBuild;
  /** MICRO-PT43 · the crowned works (the crown drawn on them); absent: none drawn */
  crowned?: Set<string>;
  /** MICRO-PT45 · the kinds of the valuations in force that crown each work (full or «in attesa» crown, MICRO-PT48) */
  crownKinds?: Map<string, string[]>;
}
/** MICRO-PT5 · the node is the selection or in the multiple selection */
const isSel = (c: DrawCtx, id: string): boolean => c.sel === id || !!c.selAll?.has(id);

/** MICRO-PT1 · a pattern whose content is not known: no member read, no
 *  sub-pattern (drawn from above, a «descending» identity) — an EMPTY bubble,
 *  never the same as a bubble closed by the zoom (the content is there) */
export function fmIsEmpty(u: FmUnit): boolean {
  return u.count_all === 0 && u.members.length === 0 && u.children.length === 0;
}
function closedByDefault(u: FmUnit): boolean { return u.collapsed || fmIsEmpty(u); }
/** MICRO-PT4 · open or closed before any hand: the same rule for the drawing
 *  and for the click that turns it (`fmToggleFold`) */
function closedBefore(u: FmUnit, scaleStep: string | null | undefined, def: FmFoldDefault | null | undefined): boolean {
  // MICRO-PT2 · at a step by scale the patterns OF that scale are open, every
  // other one (the next steps) a bubble — the arrow ← explodes them
  // MICRO-PT4 (E.D., 7 Dec 2026: «come mai non posso vedere i nodi pattern ma
  // solo le parentesi graffe?») · in the tab Pattern the patterns of the step
  // are CIRCLES until opened (the window's default, «Open all» turns it)
  if (scaleStep) return u.scale !== scaleStep || fmIsEmpty(u) || def === "closed";
  if (def) return closedByDefault(u) || def === "closed";
  return closedByDefault(u);
}
function isClosed(c: DrawCtx, u: FmUnit): boolean {
  if (c.open.has(u.id)) return false;
  if (c.closed.has(u.id)) return true;
  return closedBefore(u, c.scaleStep, c.def);
}

// ── MICRO-PT1 · the symbol: the closed pattern is a bubble ─────────────────
//
// E.D. (2 Dec 2026): «una bolla, una pallina». Closed, the pattern is a CIRCLE
// whose radius grows with its members (a legible minimum); its sub-patterns
// sit inside as circles in the circle (a simple ring, no physics); the BORDER
// is the strength of the source (`evidenceColour`, the symbol dotted as the
// braces); an exemplar a full border, a TYPE a double one. Open, the braces
// as before. Closed by the zoom (the content is there, collected): a light
// fill of its colour and the number; the content not known: no fill, «?».

/** MICRO-PT10 · the words of a representation's status (tooltip, Inspector) */
export function repStatusWords(u: FmUnit, t: FmHost["t"], name: (id: string) => string): string {
  const st = fmRepStatus(u);
  if (st.status === "declared")
    return t(st.form === "point" ? "pt10.rep.declaredPoint" : "pt10.rep.declaredAreal",
      { src: st.source?.name ? t("fm.rel.source", { s: st.source.name }) : t("pt10.rep.noSource") });
  if (st.status === "derived") {
    const from = (st.from ?? []).map(name);
    return t("pt10.rep.derived", { n: st.n ?? from.length, list: from.slice(0, 4).join(", ") + (from.length > 4 ? "…" : "") });
  }
  return t("pt10.rep.none");
}
/** MICRO-PT10 · the sign of a status at (x, y): declared a full dot, derived a
 *  ring, none an empty circle with «?» */
export function repStatusSign(status: "declared" | "derived" | "none", x: number, y: number, col: string): string {
  const r = 4.2;
  const a = `class="fm-rep-sign" data-fm-rep-status="${status}" pointer-events="none"`;
  if (status === "declared") return `<g ${a}><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${col}" stroke="var(--bg, #fff)" stroke-width="1.2"/></g>`;
  if (status === "derived") return `<g ${a}><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="var(--bg, #fff)" stroke="${col}" stroke-width="1.4" stroke-dasharray="1.6 1.4"/></g>`;
  return `<g ${a}><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r + 0.6}" fill="var(--bg, #fff)" stroke="var(--text-faint, #999)" stroke-width="1"/>` +
    `<text class="fm-rep-q" x="${x.toFixed(1)}" y="${(y + 2.6).toFixed(1)}" text-anchor="middle">?</text></g>`;
}

/** MICRO-PT36 · the same sign in the scene */
function repSignScene(sc: PalBuild, status: "declared" | "derived" | "none", x: number, y: number, col: string): void {
  const r = 4.2;
  if (status === "declared") sc.push({ k: "circle", cx: x, cy: y, r, fill: col, stroke: "--bg|#fff", width: 1.2 });
  else if (status === "derived") sc.push({ k: "circle", cx: x, cy: y, r, fill: "--bg|#fff", stroke: col, width: 1.4, dash: [1.6, 1.4] });
  else {
    sc.push({ k: "circle", cx: x, cy: y, r: r + 0.6, fill: "--bg|#fff", stroke: "--text-faint|#999", width: 1 });
    sc.push({ k: "text", x, y: y + 2.6, s: "?", font: { w: 700, px: 7 }, ink: "--text|#222", align: "center" });
  }
}

/** MICRO-PT43 · the crown in the SVG (the panel without the engine, the
 *  drawing exported). MICRO-PT45 · the pediment of the datamodel, full or
 *  dashed by the kinds in force, in a box `z` wide centred on `cx` whose lower
 *  third sits over `rimY` */
function crownSvg(cx: number, rimY: number, z: number, kinds: readonly string[] | null | undefined): string {
  const key = crownGlyphKey(kinds);
  const g = glyphByKey(key);
  if (!g) return "";
  const { w, h } = crownBox(key, z);
  const [bx, by, vw, vh] = g.viewBox;
  return `<svg class="fm-crown" data-fm-crown="${key === "crown" ? "full" : key === "crown:pending" || key === "crown:researcher" ? "pending" : "1"}" ` +
    `x="${(cx - w / 2).toFixed(1)}" y="${(rimY - h * 0.66).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" ` +
    `viewBox="${bx} ${by} ${vw} ${vh}" pointer-events="none">${glyphPathsSvg(g)}</svg>`;
}
/** MICRO-PT45 · the crown's glyph and box for the scene (the engine draws it like the SVG) */
function crownScene(cx: number, rimY: number, z: number, kinds: readonly string[] | null | undefined):
  { key: string; x: number; y: number; w: number; h: number } {
  const key = crownGlyphKey(kinds);
  const { w, h } = crownBox(key, z);
  return { key, x: cx - w / 2, y: rimY - h * 0.66, w, h };
}

/** MICRO-PT47 (the question of PT43, E.D. 12 Dec 2026) · the three voices of
 *  the HDT filter: every crowned work (the researcher's proposal counts here),
 *  the works crowned by an INSTITUTION, the works crowned by a COMMUNITY — read
 *  on the kinds of the valuations in force (`crowned[].kinds`, s3Dgraphy
 *  `crowned_works`) */
export type HdtFilterKind = "all" | "institution" | "community";
export const HDT_FILTER_KINDS: readonly HdtFilterKind[] = ["all", "institution", "community"];
export function hdtKindPasses(kinds: readonly string[] | null | undefined, kind: HdtFilterKind): boolean {
  return kind === "all" || (kinds ?? []).includes(kind);
}

/** MICRO-PT43 (E.D., 11 Dec 2026: «così li posso esporre») · THE HDT FILTER:
 *  the answer kept to the CROWNED works — each one nested in the nearest
 *  crowned work that holds it (HP3: the uncrowned ones between are jumped),
 *  the lanes they are present in (their epochs), the chain and the relations
 *  between two of them. Nothing is written; pure (exported for the checks).
 *  No crowned work, or an answer without the crown: an empty drawing. */
export function fmHdtOnly(a: FmAnswer, kind: HdtFilterKind = "all"): FmAnswer {
  const crown = new Set((a.crowned ?? []).filter((x) => hdtKindPasses(x.kinds, kind)).map((x) => x.work));
  const by = new Map(a.units.map((u) => [u.id, u]));
  const nearest = (id: string, step: (u: FmUnit) => string[]): string[] => {
    const out: string[] = [];
    const seen = new Set<string>([id]);
    const todo = [...(by.get(id) ? step(by.get(id)!) : [])];
    while (todo.length) {
      const k = todo.shift()!;
      if (seen.has(k)) continue;
      seen.add(k);
      if (crown.has(k)) { if (!out.includes(k)) out.push(k); continue; }
      const u = by.get(k);
      if (u) todo.push(...step(u));
    }
    return out;
  };
  const units = a.units.filter((u) => crown.has(u.id))
    .map((u) => ({ ...u, children: nearest(u.id, (x) => x.children), parents: nearest(u.id, (x) => x.parents) }));
  const kept = new Set(units.map((u) => u.id));
  const used = new Set<string>();
  for (const u of units) { if (u.lane) used.add(u.lane); for (const l of u.lanes) used.add(l); }
  const lanes = used.size ? a.lanes.filter((l) => used.has(l.id)) : a.lanes;
  const both = (x: string, y: string) => kept.has(x) && kept.has(y);
  return {
    ...a, units, lanes,
    roots: units.filter((u) => !u.parents.length).map((u) => u.id),
    chain: a.chain.filter((c) => both(c.latter, c.former)),
    ...(a.relations ? { relations: { ...a.relations, relations: a.relations.relations.filter((r) => both(r.a, r.b)),
                                     conflicts: a.relations.conflicts.filter((r) => both(r.a, r.b)),
                                     ...(a.relations.cycles ? { cycles: a.relations.cycles.filter((r) => both(r.a, r.b)) } : {}) } } : {}),
  };
}

/** MICRO-PT43 · the crowned works of the last answer (empty: none, or no answer) */
let crownMemo: { of: FmAnswer | null; set: Set<string> } = { of: null, set: new Set() };
export function fmCrowned(): Set<string> {
  if (crownMemo.of !== state.answer)
    crownMemo = { of: state.answer, set: new Set((state.answer?.crowned ?? []).map((x) => x.work)) };
  return crownMemo.set;
}
/** MICRO-PT45 · the kinds of the valuations in force that crown a work (null: not crowned) */
export function fmCrownKinds(id: string): string[] | null {
  const hit = (state.answer?.crowned ?? []).find((x) => x.work === id);
  return hit ? [...(hit.kinds ?? [])] : null;
}

/** the radius of a bubble of `n` members (+ sub-patterns) */
export function bubbleRadius(n: number): number {
  const r = patternRules().radius;
  return Math.max(r.min, Math.min(r.max, r.base + r.perSqrtMember * Math.sqrt(Math.max(0, n))));
}

/** the circles of the sub-patterns inside a circle (centre cx, cy, radius R):
 *  one in the middle, more on a ring. Pure (exported for the checks). */
export function ringOf(k: number, cx: number, cy: number, R: number): Array<{ x: number; y: number; r: number }> {
  if (k <= 0) return [];
  if (k === 1) return [{ x: cx, y: cy + R * 0.12, r: R * 0.42 }];
  const rr = R * 0.52;
  const r = Math.min(R * 0.36, rr * Math.sin(Math.PI / k) * 0.92);
  return Array.from({ length: k }, (_, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / k;
    return { x: cx + rr * Math.cos(a), y: cy + rr * Math.sin(a) + R * 0.08, r };
  });
}

/** the stroke of a pattern: dotted when its degree says so in the rules (the
 *  symbol), dashed for an instance in a later horizon (MF09) */
function bubbleDash(u: FmUnit, appearance: boolean): string {
  const dotted = patternRules().evidence[u.evidence]?.style === "dotted";
  return appearance ? (dotted ? ' stroke-dasharray="3.5 2 1 2"' : ' stroke-dasharray="3.5 2"')
    : dotted ? ' stroke-dasharray="1.5 3"' : "";
}

/** MICRO-PT2 · does the pattern `id` (or one nested in it) read the selected
 *  UNIT (not a pattern)? A unit in several patterns lights all of them. */
function holdsUnit(c: DrawCtx, id: string): boolean {
  if (!c.sel || c.by.has(c.sel) || !c.lit?.units.has(c.sel)) return false;
  const seen = new Set<string>();
  const todo = [id];
  while (todo.length) {
    const cur = todo.pop()!;
    if (seen.has(cur)) continue;
    seen.add(cur);
    const u = c.by.get(cur);
    if (!u) continue;
    if (u.members.some((m) => m.id === c.sel)) return true;
    todo.push(...u.children);
  }
  return false;
}

/** the sub-circles of a pattern, and theirs (two levels: a bubble is a sign,
 *  not a map) */
function subCircles(c: DrawCtx, u: FmUnit, cx: number, cy: number, R: number, depth: number, path: Set<string>): string {
  const pr = patternRules();
  const kids = u.children.filter((k) => c.by.has(k) && !path.has(k)).slice(0, pr.subMaxPerRing);
  let s = "";
  ringOf(kids.length, cx, cy, R).forEach((p, i) => {
    const k = c.by.get(kids[i])!;
    const col = evidenceColour(k.evidence);
    const dim = c.lit && !c.lit.fus.has(k.id) && !isSel(c, k.id) ? " fm-dim" : "";
    const sel = isSel(c, k.id);
    // MICRO-PT2 · a selected unit read by this sub-pattern: its circle is ringed
    // too (a network: every pattern holding it says so)
    const holds = !sel && holdsUnit(c, k.id);
    s += `<g class="fm-sub${dim}" data-fm-sub="${esc(k.id)}" data-fm-evidence="${k.evidence}"${sel ? ' data-fm-selected="1"' : ""}${holds ? ' data-fm-holds-sel="1"' : ""}><title>${esc(k.name)}</title>` +
      (sel || holds ? `<circle class="fm-hl${holds ? " fm-hl-holds" : ""}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(p.r + 3).toFixed(1)}"/>` : "") +
      `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${p.r.toFixed(1)}" fill="${fmIsEmpty(k) ? "none" : col}" fill-opacity="${pr.subFillOpacity}" ` +
      `stroke="${col}" stroke-width="1.2"${bubbleDash(k, false)}/>`;
    // MICRO-PT36 · the same marks in the scene; the sub-work a node of it
    const sc = c.sc;
    const a0 = sc?.a ?? 1;
    if (sc) {
      sc.a = a0 * (dim ? 0.18 : 1);
      if (sel || holds)
        sc.push(holds ? { k: "circle", cx: p.x, cy: p.y, r: p.r + 3, stroke: ACCENT, width: 2.4, strokeA: 0.9 }
                      : { k: "circle", cx: p.x, cy: p.y, r: p.r + 3, fill: ACCENT, fillA: 0.28 });
      sc.push({ k: "circle", cx: p.x, cy: p.y, r: p.r, ...(fmIsEmpty(k) ? {} : { fill: col, fillA: pr.subFillOpacity }),
                stroke: col, width: 1.2, dash: dashOfAttr(bubbleDash(k, false)) });
      sc.hit({ kind: "sub", id: k.id, label: k.name, appearance: false, x: p.x - p.r, y: p.y - p.r, w: 2 * p.r, h: 2 * p.r, cx: p.x, cy: p.y, r: p.r, halo: sel || holds ? 3 : 0,
               tip: k.name, facts: { sub: k.id, parent: u.id, evidence: k.evidence, selected: sel, holdsSel: holds, dim: !!dim, empty: fmIsEmpty(k) } });
      workNode(c, k, "sub", p.x - p.r, p.y - p.r, 2 * p.r, 2 * p.r, k.children.length);
    }
    if (depth < pr.subMaxDepth && p.r > 7) s += subCircles(c, k, p.x, p.y, p.r, depth + 1, new Set([...path, k.id]));
    if (sc) sc.a = a0;
    s += "</g>";
  });
  return s;
}

function bubbleBox(c: DrawCtx, id: string, path: Set<string>, lane: string | null): Box {
  const u = c.by.get(id)!;
  const appearance = lane !== null && lane !== u.lane;
  const empty = fmIsEmpty(u);
  const kids = u.children.filter((k) => c.by.has(k) && !path.has(k));
  const R = bubbleRadius(u.count_all + kids.length);
  const w = Math.max(2 * R + 12, 96);
  const h = 2 * R + 24;
  return {
    id, w, h, bubble: true, appearance,
    draw(x: number, y: number): string {
      const col = evidenceColour(u.evidence);
      const cx = x + w / 2, cy = y + 4 + R;
      if (!appearance) c.rects.set(id, { x, y, w, h, cx, cy, r: R });
      const dash = bubbleDash(u, appearance);
      const dim = c.lit && !c.lit.fus.has(id) && !isSel(c, id) ? " fm-dim" : "";
      const selected = isSel(c, id);
      // the selection of the Matrix found again inside its bubble (PT1, 3)
      const holds = !selected && holdsUnit(c, id);
      const role = c.role?.(id) ?? u.role ?? null;
      const rl = patternRole(role);
      const pr = patternRules();
      const home = u.lane ? c.laneName.get(u.lane) ?? u.lane : "";
      const title = `${u.name}${u.scale ? ` · ${c.t(`fm.scale.${u.scale}`)}` : ""} · ${fmSpan(u.life)} · ${c.t(`fm.ev.${u.evidence}`)} · ` +
        (empty ? c.t("fm.bubble.emptyTitle") : tn("fm.bubble.title", u.count_all, undefined, c.t)) +
        (appearance ? ` · ${c.t("fm.appearance", { lane: home })}` : "") +
        ` · ${repStatusWords(u, c.t, (i) => c.by.get(i)?.name ?? i)}`;
      const rs = fmRepStatus(u).status;
      let s = `<g class="fm-unit fm-bubble${dim}${appearance ? " fm-appearance" : ""}" data-fm-unit="${esc(id)}" data-fm-bubble="1"` +
        ` data-fm-evidence="${u.evidence}" data-fm-lit="${c.lit ? (c.lit.fus.has(id) ? 1 : 0) : ""}" data-fm-collapsed="1"` +
        `${empty ? ' data-fm-empty="1"' : ""}${role ? ` data-fm-role="${esc(role)}"` : ""}${rl.line === "double" ? ' data-fm-double="1"' : ""}` +
        `${lane !== null ? ` data-fm-in="${esc(lane)}"` : ""}${appearance ? ` data-fm-appearance="${esc(u.lane ?? "")}"` : ""}` +
        `${selected ? ' data-fm-selected="1"' : ""}${holds ? ' data-fm-holds-sel="1"' : ""}` +
        ` data-fm-cx="${cx.toFixed(1)}" data-fm-cy="${cy.toFixed(1)}" data-fm-r="${R.toFixed(1)}">`;
      s += `<title>${esc(title)}</title>`;
      // MICRO-PT36 · the scene: the same marks, the work a node with its pattern
      const sc = c.sc;
      const a0 = sc?.a ?? 1, h0 = sc?.holder ?? null;
      const n = empty || u.count_all === 0 ? pr.unknownLabel : String(u.count_all);
      const ny = kids.length ? cy - R * 0.62 + 4 : cy + 4;
      const nm = fit(u.name, w - 4);
      if (sc) {
        sc.a = a0 * (dim ? 0.18 : 1);
        if (selected || holds)
          sc.push(holds ? { k: "circle", cx, cy, r: R + 4, stroke: ACCENT, width: 2.4, strokeA: 0.9 }
                        : { k: "circle", cx, cy, r: R + 4, fill: ACCENT, fillA: 0.28 });
        sc.push({ k: "area", unit: id, circle: { cx, cy, r: R } });
        sc.push({ k: "circle", cx, cy, r: R, disc: true, ...(empty ? {} : { fill: col, fillA: pr.closedFillOpacity }),
                  stroke: col, width: pr.borderWidth, dash: dashOfAttr(dash) });
        if (rl.line === "double")
          sc.push({ k: "circle", cx, cy, r: R - rl.gap, stroke: col, width: rl.width, dash: dashOfAttr(roleInnerDash(role, dash)) });
        const tw = Math.min(w, nm.length * 6.2 + 4);
        sc.hit({ kind: "bubble", id, label: nm, appearance, x, y, w, h, cx, cy, r: R, halo: selected || holds ? 4 : 0,
                 name: { x: cx - tw / 2, y: cy + R + 3, w: tw, h: 14 }, tip: title,
                 // MICRO-PT37 · what the SVG group said (data-fm-*), for the probes
                 facts: { unit: id, bubble: true, evidence: u.evidence, lit: c.lit ? (c.lit.fus.has(id) ? 1 : 0) : "", collapsed: true,
                          empty, role, double: rl.line === "double", in: lane, appearance: appearance ? u.lane ?? "" : null,
                          selected, holdsSel: holds, dim: !!dim, count: n, name: nm, colour: col, dash: dash ? dashOfAttr(dash).join(" ") : "",
                          fill: empty ? "none" : col, fillOpacity: empty ? 0 : pr.closedFillOpacity,
                          innerDash: rl.line === "double" ? dashOfAttr(roleInnerDash(role, dash)).join(" ") : null, rep: rs,
                          crowned: !!c.crowned?.has(id) } });
        workNode(c, u, "work", x, y + 4, w, 2 * R + 14, kids.length);
        sc.holder = id;
      }
      // the jar: a unit dropped on the bubble enters the pattern (MF05)
      s += `<circle class="fm-area" cx="${cx}" cy="${cy}" r="${R}" fill="transparent"/>`;
      s += `<circle class="fm-bubble-disc" data-fm-fold="${esc(id)}" cx="${cx}" cy="${cy}" r="${R}" ` +
        `fill="${empty ? "none" : col}" fill-opacity="${empty ? 0 : pr.closedFillOpacity}" stroke="${col}" stroke-width="${pr.borderWidth}"${dash}/>`;
      // the role (em_visual_rules role_modifiers): a type a double border
      if (rl.line === "double")
        s += `<circle class="fm-bubble-type" cx="${cx}" cy="${cy}" r="${R - rl.gap}" fill="none" stroke="${col}" stroke-width="${rl.width}"${roleInnerDash(role, dash)} pointer-events="none"/>`;
      if (!empty) s += subCircles(c, u, cx, cy, R, 1, new Set([...path, id]));
      // MICRO-PT5 · a pattern holding only patterns whose units are not known
      // (a province over an empty city): no unit counted is «?», not «0»
      s += `<text class="fm-count${empty ? " fm-count-empty" : ""}" data-fm-fold="${esc(id)}" x="${cx}" y="${ny}" text-anchor="middle">${n}</text>`;
      s += `<text class="fm-label fm-bubble-name" x="${cx}" y="${cy + R + 14}" text-anchor="middle">${esc(nm)}</text>`;
      // MICRO-PT10 · the status of its representation, a small sign on the rim
      // (full = declared, ring = derived, empty with «?» = none)
      s += repStatusSign(rs, cx + R * 0.72, cy + R * 0.72, col);
      if (sc) {
        // the words: the page's CSS gives every text of the drawing the text's
        // ink (`.fm-svg text:not(.fm-inst-name)` outweighs the classes; measured)
        sc.push({ k: "text", x: cx, y: ny, s: n, font: { w: 600, px: 12 }, ink: "--text|#222", align: "center" });
        sc.push({ k: "text", x: cx, y: cy + R + 14, s: nm, font: { w: 600, px: 10.5, it: appearance }, ink: "--text|#222", align: "center" });
        repSignScene(sc, rs, cx + R * 0.72, cy + R * 0.72, col);
      }
      // MICRO-PT43 · a crowned work: the HC1 glyph, small, set on the top of its circle
      if (c.crowned?.has(id)) {
        const z = crownSize(R), kinds = c.crownKinds?.get(id) ?? null;
        s += crownSvg(cx, cy - R, z, kinds);
        if (sc) sc.push({ k: "glyph", ...crownScene(cx, cy - R, z, kinds) });
      }
      if (sc) {
        sc.a = a0;
        sc.holder = h0;
      }
      return s + "</g>";
    },
  };
}

/** MICRO-PT1 · boxes in rows: the braces take their width, the bubbles sit
 *  side by side while they fit */
function flow(boxes: Box[], width: number, gap: number): Box[][] {
  const rows: Box[][] = [];
  let row: Box[] = [], used = 0;
  for (const b of boxes) {
    if (row.length && used + gap + b.w > width + 0.5) { rows.push(row); row = []; used = 0; }
    used += (row.length ? gap : 0) + b.w;
    row.push(b);
  }
  if (row.length) rows.push(row);
  return rows;
}

/** MICRO-MF09 · the lanes a unit is DRAWN in: every lane its life touches
 *  (`lanes`), its home lane first — the master; the others its instances.
 *  An older answer (no `present`): the home lane only, as before. */
export function fmLanesOf(u: FmUnit): string[] {
  const out = u.lane ? [u.lane] : [];
  if (u.present) for (const l of u.lanes) if (!out.includes(l)) out.push(l);
  return out;
}

/** MICRO-MF09 · is a unit in lane `lane` (null: its home, always)? */
function inLane(u: FmUnit, lane: string | null): boolean {
  return lane === null || u.lane === lane || (!!u.present && u.lanes.includes(lane));
}

function unitBox(c: DrawCtx, id: string, w: number, path: Set<string>, lane: string | null = null): Box {
  const u = c.by.get(id)!;
  const closed = isClosed(c, u);
  if (closed) return bubbleBox(c, id, path, lane);
  const cols = Math.max(1, Math.floor((w - 2 * PAD + GAP) / (IW + GAP)));
  // MICRO-MF09 · a later appearance (another horizon its life touches) is an
  // INSTANCE: dashed braces, only the members alive in that lane
  const appearance = lane !== null && lane !== u.lane;
  const shown = (appearance ? u.members.filter((m) => m.lane === lane || (m.lanes ?? []).includes(lane!)) : u.members)
    .filter((m) => !c.shows || c.shows(m.type));
  const n = closed ? 0 : shown.length;
  // a row of instances leaves room above for «↑epoch» when one of them says it
  const RH = IH + GAP + (shown.some((m) => m.from_name) ? 8 : 0);
  const top = shown.some((m) => m.from_name) ? 8 : 0;
  const mh = n ? top + Math.ceil(n / cols) * RH + 2 : 0;
  // inside a master every child (as before); inside an instance only the
  // children present in that lane
  const kids = closed ? [] : u.children.filter((k) => c.by.has(k) && !path.has(k) && (!appearance || inLane(c.by.get(k)!, lane)));
  const rows: Array<{ row: Box[]; h: number }> = [];
  let chH = 0;
  if (kids.length) {
    const per = w >= 380 ? 2 : 1;
    const cw = (w - 2 * (PAD - 2) - (per - 1) * 8) / per;
    const inner = new Set([...path, id]);
    const all = kids.map((k) => unitBox(c, k, cw, inner, lane !== null && inLane(c.by.get(k)!, lane) ? lane : null));
    for (const row of flow(all, w - 2 * (PAD - 2), 8)) {
      const rh = Math.max(...row.map((b) => b.h));
      rows.push({ row, h: rh });
      chH += rh + 8;
    }
  }
  const h = HEAD + mh + chH + 6;
  return {
    id, w, h, appearance,
    draw(x: number, y: number): string {
      // the chain of identities joins the masters
      if (!appearance) c.rects.set(id, { x, y, w, h });
      const col = evidenceColour(u.evidence);
      // MF09 · an instance dashed; a symbol's instance dashed and dotted
      const dash = bubbleDash(u, appearance);
      const share = lane !== null ? u.present?.find((p) => p.id === lane)?.share ?? null : null;
      const dim = c.lit && !c.lit.fus.has(id) && !isSel(c, id) ? " fm-dim" : "";
      const selected = isSel(c, id);
      const home = u.lane ? c.laneName.get(u.lane) ?? u.lane : "";
      const title = `${u.name}${u.scale ? ` · ${c.t(`fm.scale.${u.scale}`)}` : ""} · ${fmSpan(u.life)} · ${c.t(`fm.ev.${u.evidence}`)}` +
        (appearance ? ` · ${c.t("fm.appearance", { lane: home })}` : "") +
        (share !== null ? ` · ${c.t("fm.share", { pct: Math.round(share * 100) })}` : "");
      let s = `<g class="fm-unit${dim}${appearance ? " fm-appearance" : ""}" data-fm-unit="${esc(id)}" data-fm-evidence="${u.evidence}" data-fm-lit="${c.lit ? (c.lit.fus.has(id) ? 1 : 0) : ""}"` +
        `${lane !== null ? ` data-fm-in="${esc(lane)}"` : ""}${appearance ? ` data-fm-appearance="${esc(u.lane ?? "")}"` : ""}` +
        `${share !== null ? ` data-fm-share="${share}"` : ""}` +
        `${closed ? ' data-fm-collapsed="1"' : ""}${selected ? ' data-fm-selected="1"' : ""}>`;
      s += `<title>${esc(title)}</title>`;
      if (selected) s += `<rect class="fm-hl" x="${x}" y="${y}" width="${w}" height="${h}" rx="4"/>`;
      // MICRO-PT36 · the scene: the braces are the overlay's `FoBrace`, the
      // members instances; the same marks, in the same order
      const sc = c.sc;
      const a0 = sc?.a ?? 1, h0 = sc?.holder ?? null, d0 = sc?.depth ?? 0;
      const swB = patternRules().openWidth;
      const scaleW = u.scale ? c.t(`fm.scale.${u.scale}`) : "";
      if (sc) {
        sc.a = a0 * (dim ? 0.18 : 1);
        if (selected) sc.push({ k: "path", d: roundRectD(x, y, w, h, 4), fill: ACCENT, fillA: 0.28 });
        sc.push({ k: "area", unit: id, d: roundRectD(x, y, w, h, 4) });
        const dd = dashOfAttr(dash);
        sc.push({ k: "path", d: bracePath(x + 1, y, h, 1) + " " + bracePath(x + w - 1, y, h, -1) +
                  ` M${x + 12},${y + 1.5} L${x + w - 12},${y + 1.5} M${x + 12},${y + h - 1.5} L${x + w - 12},${y + h - 1.5}`,
                  stroke: col, width: swB, dash: dd });
        const fold = u.count > 0 || u.children.length ? { x: x + w - PAD - 10, y: y + h - 16, w: 10, h: 14 } : null;
        sc.hit({ kind: "brace", id, label: u.name, appearance, x, y, w, h, head: HEAD, fold, tip: title,
                 facts: { unit: id, evidence: u.evidence, lit: c.lit ? (c.lit.fus.has(id) ? 1 : 0) : "", in: lane,
                          appearance: appearance ? u.lane ?? "" : null, share, collapsed: false, selected, dim: !!dim,
                          name: fit(u.name, w - 2 * PAD - (scaleW ? scaleW.length * 5 + 10 : 0)), scale: scaleW || null, colour: col,
                          dash: dd.join(" "), crowned: !!c.crowned?.has(id) } });
        sc.braces.push({ unit: id, name: u.name, scale: u.scale ?? null, evidence: u.evidence, x, y, w, h, depth: d0, lane: lane ?? u.lane ?? "",
                         instance: appearance, colour: col, scaleText: scaleW, empty: fmIsEmpty(u) });
      }
      // MICRO-MF05 · the whole inside of the braces is where a unit is dropped
      // (the jar), drawn under everything else of the unit
      s += `<rect class="fm-area" x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="transparent"/>`;
      s += `<rect class="fm-hit" x="${x}" y="${y}" width="${w}" height="${HEAD}" fill="transparent"/>`;
      const sw = patternRules().openWidth;
      s += `<path d="${bracePath(x + 1, y, h, 1)}" fill="none" stroke="${col}" stroke-width="${sw}"${dash}/>`;
      s += `<path d="${bracePath(x + w - 1, y, h, -1)}" fill="none" stroke="${col}" stroke-width="${sw}"${dash}/>`;
      s += `<line x1="${x + 12}" y1="${y + 1.5}" x2="${x + w - 12}" y2="${y + 1.5}" stroke="${col}" stroke-width="${sw}"${dash}/>`;
      s += `<line x1="${x + 12}" y1="${y + h - 1.5}" x2="${x + w - 12}" y2="${y + h - 1.5}" stroke="${col}" stroke-width="${sw}"${dash}/>`;
      const scale = u.scale ? c.t(`fm.scale.${u.scale}`) : "";
      // MICRO-PT43 · a crowned work: the HC1 glyph before its name, in the head row
      const crown = !!c.crowned?.has(id);
      // MICRO-PT45 · the crown full or «in attesa» (PT48: an outline); its box (the pediment is wider than tall) sets the name's offset
      const ckinds = c.crownKinds?.get(id) ?? null;
      const CZ = 12, cb = crown ? crownScene(x + PAD + 1 + CZ / 2, y + 4 + CZ * 0.66, CZ, ckinds) : null;
      const cOff = cb ? cb.w + 3 : 0;
      const labW = w - 2 * PAD - cOff - (scale ? scale.length * 5 + 10 : 0);
      if (cb) s += crownSvg(cb.x + cb.w / 2, y + 4 + CZ * 0.66, CZ, ckinds);
      s += `<text class="fm-label" x="${x + PAD + 1 + cOff}" y="${y + 14}">${esc(fit(u.name, labW))}</text>`;
      if (scale) s += `<text class="fm-scale" x="${x + w - PAD - 1}" y="${y + 14}" text-anchor="end">${esc(scale)}</text>`;
      // MICRO-PT1 · every open pattern can be closed into its bubble («−»)
      if (u.count > 0 || u.children.length)
        s += `<text class="fm-fold" data-fm-fold="${esc(id)}" x="${x + w - PAD - 1}" y="${y + h - 5}" text-anchor="end"><title>${esc(c.t("fm.bubble.close"))}</title>−</text>`;
      if (sc) {
        if (cb) sc.push({ k: "glyph", ...cb });
        sc.push({ k: "text", x: x + PAD + 1 + cOff, y: y + 14, s: fit(u.name, labW), font: { w: 600, px: 11, it: appearance }, ink: "--text|#222" });
        if (scale) sc.push({ k: "text", x: x + w - PAD - 1, y: y + 14, s: scale, font: { w: 400, px: 9.5 }, ink: "--text|#222", align: "right" });
        if (u.count > 0 || u.children.length)
          sc.push({ k: "text", x: x + w - PAD - 1, y: y + h - 5, s: "−", font: { w: 400, px: 13 }, ink: "--text|#222", align: "right" });
      }
      if (!closed) {
        shown.forEach((m, i) => {
          const mx = x + PAD + (i % cols) * (IW + GAP);
          const my = y + HEAD + top + Math.floor(i / cols) * RH;
          const mdim = c.lit && !c.lit.units.has(m.id) ? " fm-dim" : "";
          const msel = c.sel === m.id;
          // MICRO-PT2 · a network, not a tree: a unit read by more patterns
          // appears in each; MICRO-PT22 (visual rules 1.6.64, `shared_member.mark`
          // none) · no number on the instance — selecting it lights them all. The
          // tooltip «in N pattern» (fm.shared) STAYS: read on demand, it is not a
          // sign on the drawing (confirmed by E.D., MICRO-PT23, answer to PT22 (2))
          const shared = c.readers?.[m.id]?.length ?? 1;
          const isShared = shared >= patternRules().sharedMin;
          const tip = `${m.name}${m.from_name ? ` · ↑${m.from_name}` : ""} · ${fmSpan(m.life)}${m.alive ? "" : ` · ${c.t("fm.notAlive")}`}` +
            (isShared ? ` · ${tn("fm.shared", shared, undefined, c.t)}` : "");
          s += `<g class="fm-inst${mdim}${m.alive ? "" : " fm-dead"}" data-fm-inst="${esc(id)}:${esc(m.id)}" data-fm-member="${esc(m.id)}"` +
            `${m.from_lane ? ` data-fm-from="${esc(m.from_lane)}"` : ""}${msel ? ' data-fm-selected="1"' : ""}${isShared ? ` data-fm-shared="${shared}"` : ""}>`;
          s += `<title>${esc(tip)}</title>`;
          if (msel) s += `<rect class="fm-hl" x="${mx - 2}" y="${my - 2}" width="${IW + 4}" height="${IH + 4}" rx="3"/>`;
          s += glyphSvg(m.type, mx, my, IW, IH, true);
          // MICRO-PT36 · the member an INSTANCE of the scene (`instanceOf`, `functional`)
          if (sc) {
            const key = `${id}:${m.id}`;
            const ma = sc.a * (mdim ? 0.18 : 1);
            const base = { a: ma, inst: key };
            if (msel) sc.push({ ...base, k: "path", d: roundRectD(mx - 2, my - 2, IW + 4, IH + 4, 3), fill: ACCENT, fillA: 0.28 });
            const g = glyphD(m.type, mx, my, IW, IH);
            sc.push({ ...base, k: "path", d: g.d, ...(g.open ? {} : { fill: g.fill }), stroke: g.stroke, width: 1.4, dash: m.alive ? [3.5, 2] : [1, 2.5] });
            sc.push({ ...base, k: "text", x: mx + IW / 2, y: my + IH / 2 + 3, s: fit(m.name, IW - 4, 5), font: { w: 500, px: 9, mono: true },
                      ink: nodeStyle(m.type ?? undefined).textColor, align: "center" });
            if (m.from_name)
              sc.push({ ...base, k: "text", x: mx + IW, y: my - 1, s: "↑" + fit(m.from_name, IW, 4.2), font: { w: 400, px: 8 }, ink: "--text|#222", align: "right" });
            if (isShared && patternRules().sharedMark === "count") {
              sc.push({ ...base, k: "circle", cx: mx + IW - 1, cy: my + 1, r: 5.6, fill: "--bg-panel|#fff", stroke: "--text-muted|#777", width: 0.9 });
              sc.push({ ...base, k: "text", x: mx + IW - 1, y: my + 3.6, s: String(shared), font: { w: 600, px: 7.5 }, ink: msel ? ACCENT : "--text-muted|#777", align: "center" });
            }
            // the glyph's rect (and «↑epoch» over it), as the SVG's group was touched
            const top0 = m.from_name ? my - 9 : my;
            sc.hit({ kind: "inst", id: m.id, fu: id, label: fit(m.name, IW - 4, 5), appearance, x: mx, y: top0, w: IW, h: my + IH - top0, holder: id,
                     ...(msel ? { x: mx - 2, w: IW + 4, h: my + IH + 2 - top0 } : {}), tip,
                     facts: { inst: key, member: m.id, type: m.type ?? null, from: m.from_lane ?? null, fromName: m.from_name ? "↑" + fit(m.from_name, IW, 4.2) : null,
                              selected: msel, shared: isShared ? shared : null, sharedMark: isShared && patternRules().sharedMark === "count",
                              dim: !!mdim, dead: !m.alive, dash: m.alive ? "3.5 2" : "1 2.5" } });
            sc.nodes.push({ id: `inst:${key}#${sc.nodes.length}`, instanceOf: m.id, x: mx, y: my, w: IW, h: IH,
                            node: { id: m.id, node_type: m.type ?? "US", name: m.name },
                            functional: { fu: id, reason: "pattern_member", from: m.from_lane ?? null } });
          }
          s += `<text class="fm-inst-name" x="${mx + IW / 2}" y="${my + IH / 2 + 3}" text-anchor="middle" style="fill:${esc(nodeStyle(m.type ?? undefined).textColor)}">${esc(fit(m.name, IW - 4, 5))}</text>`;
          if (m.from_name)
            s += `<text class="fm-from" x="${mx + IW}" y="${my - 1}" text-anchor="end">↑${esc(fit(m.from_name, IW, 4.2))}</text>`;
          if (isShared && patternRules().sharedMark === "count")
            s += `<g class="fm-shared" pointer-events="none"><circle cx="${mx + IW - 1}" cy="${my + 1}" r="5.6"/>` +
              `<text x="${mx + IW - 1}" y="${my + 3.6}" text-anchor="middle">${shared}</text></g>`;
          s += "</g>";
        });
        let yy = y + HEAD + mh;
        if (sc) { sc.holder = id; sc.depth = d0 + 1; }
        for (const { row, h: rh } of rows) {
          let xx = x + PAD - 2;
          for (const b of row) { s += b.draw(xx, yy); xx += b.w + 8; }
          yy += rh + 8;
        }
      }
      if (sc) { sc.a = a0; sc.holder = h0; sc.depth = d0; }
      return s + "</g>";
    },
  };
}

// ── MICRO-PT2 · the steps ARE the scales of the vocabulary ──────────────────
//
// E.D. (4 Dec 2026): one step per DECLARED scale (territory · complex ·
// building · room · component, `fm.scale.*`, as the Cube does), the last one
// lands in the Matrix on the units. A graph whose patterns declare no scale
// keeps the four steps of PT1 (the landscape's). At the step of a scale the
// patterns OF that scale are the roots, open with their members; the narrower
// ones sit inside as bubbles — ← explodes them into the next step.

/** the scales, from the widest (s3Dgraphy FUNCTIONAL_SCALES) */
// MICRO-PT6 · «region» (the province of several towns) above «territory» (node datamodel 1.6.62)
// MICRO-PT10 · «settlement» between territory and complex (node datamodel, E.D. 7 Dec 2026)
export const FM_SCALES = ["region", "territory", "settlement", "complex", "building", "room", "component"] as const;

/** the scales the patterns of an answer DECLARE, from the widest; [] = none
 *  declared (the steps of PT1) */
export function fmScaleSteps(a: FmAnswer | null | undefined): string[] {
  if (!a) return [];
  const have = new Set(a.units.map((u) => u.scale).filter((x): x is string => !!x));
  return FM_SCALES.filter((s0) => have.has(s0));
}

/** the roots of the step of `scale`: its patterns, in the answer's order (the
 *  lanes, then the start); at the NARROWEST step also the patterns that say no
 *  scale and have no ancestor saying one (not said ≠ dropped) */
export function fmScaleRoots(a: FmAnswer, scale: string): string[] {
  const by = unitsById(a);
  const steps = fmScaleSteps(a);
  const order = new Map<string, number>();
  a.roots.forEach((r, i) => order.set(r, i));
  a.units.forEach((u, i) => { if (!order.has(u.id)) order.set(u.id, a.roots.length + i); });
  const out = a.units.filter((u) => u.scale === scale).map((u) => u.id);
  if (scale === steps[steps.length - 1])
    for (const u of a.units)
      if (!u.scale && !ancestors(by, u.id).some((x) => by.get(x)?.scale)) out.push(u.id);
  return out.sort((x, y) => (order.get(x) ?? 0) - (order.get(y) ?? 0));
}

/** MICRO-PT20 (E.D., 8 Dec 2026: «un pattern annidato si mostra una volta
 *  sola») · the patterns DRAWN as roots at the step of `scale`: its roots
 *  less those with an ancestor among them — a nested pattern lives inside its
 *  container (a circle in the circle, or its own circle inside the open
 *  braces), never twice in the same step. Pure (exported for the checks). */
export function fmStepRoots(a: FmAnswer, scale: string): string[] {
  const by = unitsById(a);
  const all = fmScaleRoots(a, scale);
  if (!patternRules().relations.nestedOnce) return all;
  const set = new Set(all);
  return all.filter((id) => !ancestors(by, id).some((x) => x !== id && set.has(x)));
}

/** MICRO-PT20 · the place in time of each pattern inside a lane: 0 the most
 *  recent, +1 for each pattern ordered after it in the same lane (the order
 *  derived or declared, `is_after`; mixed or in conflict: no order). Pure. */
export function fmLaneRanks(ids: string[], rel: FmRelations | null | undefined): Map<string, number> {
  const out = new Map<string, number>();
  if (!rel || ids.length < 2 || !patternRules().relations.timeVertical) return out;
  const inLane = new Set(ids);
  const later = new Map<string, string[]>();   // earlier → the later ones
  for (const r of rel.relations) {
    if (r.kind !== "order" || r.status === "conflict" || r.derived?.mixed) continue;
    if (!inLane.has(r.a) || !inLane.has(r.b) || r.a === r.b) continue;
    (later.get(r.a) ?? later.set(r.a, []).get(r.a)!).push(r.b);
  }
  if (!later.size) return out;
  const memo = new Map<string, number>();
  const depth = (id: string, path: Set<string>): number => {
    if (memo.has(id)) return memo.get(id)!;
    if (path.has(id)) return 0;               // a cycle: no order
    path.add(id);
    let d = 0;
    for (const b of later.get(id) ?? []) d = Math.max(d, depth(b, path) + 1);
    path.delete(id);
    memo.set(id, d);
    return d;
  };
  for (const id of ids) out.set(id, depth(id, new Set()));
  return out;
}

/** per window: the scale of the step drawn (the session's) */
const scaleStepOf = new Map<string, string>();
/** the step of a window among `steps`; the first time the widest [scelta PT2] */
export function fmScaleStep(winId: string, steps: string[] = fmScaleSteps(state.answer)): string | null {
  if (!steps.length) return null;
  const cur = scaleStepOf.get(winId);
  return cur && steps.includes(cur) ? cur : steps[0];
}
export function setFmScaleStep(winId: string, scale: string): void { scaleStepOf.set(winId, scale); }

// ── MICRO-PT3 p.7 · THE DOUBLE SCALE ──────────────────────────────────────
// Two ways, per window: «manual» (the arrows, the base case, with or without
// the 3D Space) and «from the distance» (the camera of the open Space chooses
// the step). The thresholds are not distances: a step is legible when its
// patterns, on the Space's screen, still fill a share of it [scelta PT3].
export type FmScaleMode = "manual" | "distance";
const scaleModeOf = new Map<string, FmScaleMode>();
/** MICRO-SP6 p.3 (E.D., 7 Dec 2026: «se mi allontano mi aspetto automatismo
 *  nel grafo pattern») · a window that has not chosen is «from the distance»
 *  while a 3D Space is open beside it, manual otherwise; an arrow (or the
 *  switch) writes the window's own choice, which then holds */
function spaceOpenNow(): boolean { return !!host?.footprints && host.footprints([]) !== null; }
export function fmScaleMode(winId: string): FmScaleMode {
  return scaleModeOf.get(winId) ?? (spaceOpenNow() ? "distance" : "manual");
}
/** the window chose (true) or follows the default (false) — the checks read it */
export function fmScaleModeChosen(winId: string): boolean { return scaleModeOf.has(winId); }
/** the share of the Space's diagonal the median pattern of a step must fill
 *  to be the step; ± the margin against flicker at the threshold [scelta PT3] */
export const FM_DISTANCE_SHARE = 0.25;
const FM_DISTANCE_MARGIN = 0.05;
/** the member units of a pattern, through its sub-patterns (distinct) */
function unitsUnder(by: Map<string, FmUnit>, id: string): string[] {
  const out = new Set<string>();
  const seen = new Set<string>();
  const todo = [id];
  while (todo.length) {
    const u = by.get(todo.pop()!);
    if (!u || seen.has(u.id)) continue;
    seen.add(u.id);
    for (const m of u.members) out.add(m.id);
    todo.push(...u.children);
  }
  return [...out];
}
/** The step the distance gives (pure: the checks call it). `shares[scale]`:
 *  the shares of the step's patterns on the screen (those with a proxy). The
 *  narrowest step whose median pattern fills at least the threshold; none →
 *  the widest. Around the current step the threshold has a margin: closer by
 *  `+margin` to go down, farther by `−margin` to go up. */
export function fmStepFromShares(steps: string[], shares: Record<string, number[]>, cur: string | null,
                                 share = FM_DISTANCE_SHARE, margin = FM_DISTANCE_MARGIN): string | null {
  if (!steps.length) return null;
  const med = (xs: number[] | undefined): number | null => {
    if (!xs?.length) return null;
    const v = [...xs].sort((p, q) => p - q);
    return v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
  };
  const ci = cur ? steps.indexOf(cur) : -1;
  for (let i = steps.length - 1; i >= 0; i--) {
    const m = med(shares[steps[i]]);
    if (m == null) continue;
    // narrower than the current: it must be clearly legible; the current
    // stays while it is not clearly too small
    const need = ci < 0 ? share : i > ci ? share + margin : i === ci ? share - margin : share;
    if (m >= need) return steps[i];
  }
  // MICRO-SP6 p.3 · the first step measures nothing (the landscape's city, or
  // a widest scale whose patterns have no proxy): the step under it holds
  // until its patterns are clearly small — under HALF the threshold — so
  // that, moving away, every declared scale is passed before the city
  // [scelta SP6; measured: room → building → city, not room → city]
  // MICRO-PT5 · an ECHO: a wider step that measures only what the step under
  // it measures (Templu v13: «Tempio» over six rooms of which one only has
  // proxies, a «City» whose only known content is the temple, a «Province»
  // over the city — the same proxies, the same share). The distance cannot
  // tell them apart, so they come one after the other: an echo holds down to
  // HALF its narrower step's threshold (a quarter for the echo of an echo…)
  // [scelta PT5; measured: room → building → territory, not room → territory].
  // Equal = within 2 %. The widest step is the fallback anyway.
  const mm = steps.map((sc) => med(shares[sc]));
  const echo = mm.map((m, i) => {
    const n = i + 1 < mm.length ? mm[i + 1] : null;
    return m != null && n != null && Math.abs(m - n) <= 0.02 * Math.max(m, n);
  });
  for (let i = steps.length - 2; i >= 1; i--) {
    if (!echo[i]) continue;
    let k = 0;
    for (let j = i; j < steps.length && echo[j]; j++) k++;
    const base = share / 2 ** k;
    const need = ci === i ? base - margin / 2 : ci >= 0 && ci < i ? base + margin / 2 : base;
    if (mm[i]! >= need) return steps[i];
  }
  if (steps.length > 1 && med(shares[steps[0]]) == null) {
    const m1 = med(shares[steps[1]]);
    const need = ci === 0 ? share / 2 + margin : share / 2;
    if (m1 != null && m1 >= need) return steps[1];
  }
  return steps[0];
}
/** the shares of every step's patterns in the open Space (null: no Space) */
function sharesNow(a: FmAnswer, steps: string[]): Record<string, number[]> | null {
  if (!host?.footprints) return null;
  const by = unitsById(a);
  const groups: string[][] = [];
  const of: string[] = [];
  for (const sc of steps) for (const id of fmScaleRoots(a, sc)) { groups.push(unitsUnder(by, id)); of.push(sc); }
  const got = host.footprints(groups);
  if (!got) return null;
  const out: Record<string, number[]> = {};
  got.forEach((v, i) => { if (v != null) (out[of[i]] ??= []).push(v); });
  return out;
}
/** what the last reading said, per window (the checks' `fmDistanceLog`) */
const distanceLog = new Map<string, Array<{ at: number; step: string | null; shares: Record<string, number> }>>();
export function fmDistanceLog(winId: string): Array<{ at: number; step: string | null; shares: Record<string, number> }> {
  return [...(distanceLog.get(winId) ?? [])];
}
let distanceTimer: number | null = null;
/** the windows drawing steps now (their selector is on the page) */
function stepWindows(): string[] {
  return [...new Set([...document.querySelectorAll<HTMLElement>("[data-fm-zoom]")].map((e) => e.dataset.fmZoom ?? "").filter(Boolean))];
}
/** MICRO-SP6 p.3 · the poll runs while a window is «from the distance» (its
 *  own choice or the default with a Space open), and stops by itself */
function ensureDistanceTimer(): void {
  if (distanceTimer == null) distanceTimer = window.setInterval(distanceTick, 300);
}
function distanceTick(): void {
  const a = state.answer;
  const wins = host ? stepWindows().filter((w) => fmScaleMode(w) === "distance") : [];
  if (!wins.length || !host) { if (distanceTimer != null) { clearInterval(distanceTimer); distanceTimer = null; } return; }
  if (!a) return;
  const own = fmScaleSteps(a);
  const shares = sharesNow(a, own);
  // no Space, or none of the patterns has a proxy in it: nothing to read, the step stays [scelta SP6]
  if (!shares || !Object.keys(shares).length) return;
  let moved = false;
  for (const w of wins) {
    // MICRO-SP6 p.3 · above the widest declared scale the landscape's city
    // (PT2's «territory» step) when a landscape is open; else the step stays
    const m = stepModel(w);
    if (!m.scaleStep) continue;
    const cur = m.scaleStep;
    // MICRO-PT33 · a step just chosen in the graph holds while the camera flies to it
    const hold = syncHold.get(w);
    if (hold && performance.now() < hold.until && hold.step === cur) continue;
    if (hold) syncHold.delete(w);
    const next = fmStepFromShares(m.steps, shares, cur);
    if (next && next !== cur) {
      if (m.landStep && next === "territory") zoom!.set?.(w, 4);
      else { if (m.onLand) zoom!.set?.(w, 1); setFmScaleStep(w, next); }
      moved = true;
      const medians: Record<string, number> = {};
      for (const [k, v] of Object.entries(shares)) medians[k] = Math.round(v.sort((p, q) => p - q)[Math.floor(v.length / 2)] * 1000) / 1000;
      const log = distanceLog.get(w) ?? [];
      log.push({ at: Date.now(), step: next, shares: medians });
      distanceLog.set(w, log.slice(-50));
    }
  }
  if (moved) host.changed();
}
// ── MICRO-PT33 (183 p.3: «sincronia di scala grafo ↔ 3D») · THE SCALE THAT FOLLOWS ──
// On (default, per page, `emstudio.fmScaleSync`): a step chosen in the graph
// brings the Space's camera to the distance of that step (its pattern under
// the eye fills FM_SYNC_SHARE of the view), and the window stays «from the
// distance», so moving in the Space chooses the step again. Off: the arrows
// are the manual scale, the Space is not moved (PT3's behaviour).
export const FM_SYNC_SHARE = 0.45;
/** the time the step chosen in the graph holds while the camera flies there */
const SYNC_HOLD_MS = 2500;
let scaleSync = (() => { try { return localStorage.getItem("emstudio.fmScaleSync") !== "off"; } catch { return true; } })();
export function fmScaleSync(): boolean { return scaleSync; }
export function setFmScaleSync(on: boolean): void {
  scaleSync = on;
  try { localStorage.setItem("emstudio.fmScaleSync", on ? "on" : "off"); } catch { /* storage refused */ }
}
const syncHold = new Map<string, { step: string; until: number }>();
/** what the last graph → Space steps did (the checks read it) */
const syncLog: Array<{ at: number; win: string; step: string; pattern: string | null; framed: boolean; share: number }> = [];
export function fmSyncLog(): Array<{ at: number; win: string; step: string; pattern: string | null; framed: boolean; share: number }> { return syncLog.map((x) => ({ ...x })); }
/** the Space follows the step `sc` of a window: the pattern of that scale
 *  under the eye (the one filling most of the Space now, or holding the
 *  camera) is brought to FM_SYNC_SHARE of the view */
function followInSpace(winId: string, sc: string): void {
  const a = state.answer;
  if (!a || !host?.footprints || !host.frameShare) return;
  const by = unitsById(a);
  const roots = fmScaleRoots(a, sc);
  const groups = roots.map((id) => unitsUnder(by, id));
  const got = host.footprints(groups);
  if (!got) return;
  // the selection inside one of them wins; else the one most in view
  const sel = host.selected();
  let best = -1, bestV = -Infinity;
  roots.forEach((id, i) => {
    const v = got[i];
    if (v == null || !groups[i].length) return;
    const score = (sel && (id === sel || groups[i].includes(sel) || descendants(by, id).includes(sel)) ? 1e12 : 0) + v;
    if (score > bestV) { bestV = score; best = i; }
  });
  // the share it is brought to: the one nearest FM_SYNC_SHARE at which the
  // rule of the distance (`fmStepFromShares`) reads back THIS step — every
  // footprint grows alike as the camera comes closer. An «echo» (a wider
  // pattern measuring what its narrower one measures: Templu v14, only the
  // room Temple has proxies) is read only farther than the share alone.
  const share = best >= 0 ? syncShare(winId, sc, got[best]) : FM_SYNC_SHARE;
  const framed = best >= 0 && host.frameShare(groups[best], share);
  syncHold.set(winId, { step: sc, until: performance.now() + SYNC_HOLD_MS });
  syncLog.push({ at: Date.now(), win: winId, step: sc, pattern: best >= 0 ? roots[best] : null, framed, share });
  if (syncLog.length > 50) syncLog.shift();
}
/** the share (of the Space's diagonal) at which the pattern now filling `now`
 *  makes the distance read the step `sc` (pure but for the Space's reading) */
function syncShare(winId: string, sc: string, now: number | null): number {
  const a = state.answer;
  if (!a || now == null || !(now > 0) || now >= 1e8) return FM_SYNC_SHARE;
  const m = stepModel(winId);
  const shares = sharesNow(a, m.own);
  if (!shares) return FM_SYNC_SHARE;
  let best: number | null = null;
  for (let k = 3; k <= 95; k++) {
    const want = k / 100, f = want / now;
    const scaled: Record<string, number[]> = {};
    for (const [key, xs] of Object.entries(shares)) scaled[key] = xs.map((x) => (x >= 1e8 ? x : x * f));
    if (fmStepFromShares(m.steps, scaled, sc) !== sc) continue;
    if (best == null || Math.abs(want - FM_SYNC_SHARE) < Math.abs(best - FM_SYNC_SHARE)) best = want;
  }
  return best ?? FM_SYNC_SHARE;
}
function syncSwitch(winId: string, t: FmHost["t"], changed: () => void): HTMLElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "fm-scale-sync";
  b.dataset.fmScaleSync = scaleSync ? "on" : "off";
  b.setAttribute("aria-pressed", String(scaleSync));
  b.textContent = t("fm.scaleSync.label");
  b.title = t(scaleSync ? "fm.scaleSync.onHint" : "fm.scaleSync.offHint");
  b.addEventListener("click", () => {
    setFmScaleSync(!scaleSync);
    if (scaleSync && spaceOpenNow()) setFmScaleMode(winId, "distance");
    changed();
  });
  return b;
}

export function setFmScaleMode(winId: string, mode: FmScaleMode): void {
  scaleModeOf.set(winId, mode);
  if (mode === "distance") { ensureDistanceTimer(); distanceTick(); }
}
/** «Scale: manual · from the distance» — the discreet switch of the row */
function scaleModeSwitch(winId: string, t: FmHost["t"], changed: () => void,
                         single: { scale: string; of: string[] } | null = null): HTMLElement {
  const space = spaceOpenNow();
  // MICRO-SP6 p.3 · ONE declared scale and no landscape: nothing to climb to —
  // the switch is there but off, and says why (with the way to create a step)
  const mode: FmScaleMode = single ? "manual" : fmScaleMode(winId);
  if (!single && mode === "distance") ensureDistanceTimer();
  const box = document.createElement("span");
  box.className = "fm-scale-mode";
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", t("fm.scaleMode.aria"));
  box.dataset.fmScaleMode = mode;
  box.dataset.fmScaleModeSpace = space ? "1" : "0";
  box.dataset.fmScaleModeChosen = scaleModeOf.has(winId) ? "1" : "0";
  if (single) box.dataset.fmScaleModeOff = "single";
  const lab = document.createElement("span");
  lab.className = "fm-scale-mode-label";
  lab.textContent = t("fm.scaleMode.label");
  box.appendChild(lab);
  (["manual", "distance"] as FmScaleMode[]).forEach((m, i) => {
    if (i) { const dot = document.createElement("span"); dot.className = "fm-scale-mode-dot"; dot.textContent = "·"; box.appendChild(dot); }
    const b = document.createElement("button");
    b.type = "button";
    b.className = "fm-scale-mode-btn";
    b.dataset.fmScaleModeTo = m;
    b.textContent = t(`fm.scaleMode.${m}`);
    b.setAttribute("aria-pressed", String(mode === m));
    b.title = single ? t("fm.scaleMode.single", { scale: t(`fm.scale.${single.scale}`) })
      : m === "distance" && !space ? t("fm.scaleMode.noSpace") : t(`fm.scaleMode.${m}Hint`);
    if (single) b.disabled = true;
    b.addEventListener("click", () => {
      if (fmScaleMode(winId) === m && scaleModeOf.has(winId)) return;
      setFmScaleMode(winId, m);
      changed();
    });
    box.appendChild(b);
  });
  return box;
}

/** MICRO-SP6 p.3 · ONE declared scale and no landscape: the line under the
 *  tab's head that says why the distance has nothing to climb to, with the
 *  way to create a wider pattern (the head is too narrow for it: there the
 *  switch is off and its tip says the same) */
function singleScaleRow(winId: string, t: FmHost["t"]): HTMLElement | null {
  const m = stepModel(winId);
  if (m.own.length !== 1 || m.landStep || !state.answer) return null;
  const scale = m.own[0];
  const of = fmScaleRoots(state.answer, scale);
  const row = document.createElement("div");
  row.className = "fm-scale-why-row";
  row.dataset.fmScaleModeWhy = "single";
  const why = document.createElement("span");
  why.className = "fm-scale-mode-why";
  why.textContent = t("fm.scaleMode.singleLine");
  why.title = t("fm.scaleMode.single", { scale: t(`fm.scale.${scale}`) });
  row.appendChild(why);
  if (host?.createWider) {
    const mk = document.createElement("button");
    mk.type = "button";
    mk.className = "fm-scale-mode-create";
    mk.dataset.fmScaleCreate = scale;
    mk.textContent = t("fm.scaleMode.create");
    mk.title = t("fm.scaleMode.createHint");
    mk.addEventListener("click", (e) => { e.stopPropagation(); host?.createWider?.(of, scale); });
    row.appendChild(mk);
  }
  return row;
}

/** ← · scale label · ●○○ · → — the same control as the steps of PT1
 *  (`data-fm-step`, the keys ← →), its steps the declared scales */
function scaleControl(winId: string, steps: string[], cur: string, t: FmHost["t"], go: (scale: string) => void,
                      toMatrix?: () => void, curLabel?: string, pick = false): HTMLElement {
  const i = steps.indexOf(cur);
  const box = document.createElement("span");
  box.className = "lm-zoom lm-steps fm-scale-steps";
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", t("fm.steps.aria"));
  box.title = t("fm.steps.hint");
  box.dataset.fmZoom = winId;
  box.dataset.fmScaleStep = cur;
  box.dataset.fmScaleSteps = steps.join(" ");
  // the level as PT1 counts it: 1 the closest
  box.dataset.fmZoomLevel = String(steps.length - i);
  const arrow = (dir: "detail" | "whole"): HTMLButtonElement => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "lm-step";
    b.dataset.fmStep = dir;
    b.textContent = dir === "detail" ? "←" : "→";
    const to = dir === "detail" ? i + 1 : i - 1;
    let words: string;
    if (dir === "detail" && to >= steps.length) {
      if (toMatrix) { words = t("lm.zoom.toMatrix"); b.dataset.fmStepTo = "matrix"; b.addEventListener("click", () => toMatrix()); }
      else { words = t("lm.zoom.first"); b.disabled = true; }
    } else if (dir === "whole" && to < 0) {
      words = t("fm.steps.widest"); b.disabled = true;
    } else {
      const sc = steps[to];
      words = t(dir === "detail" ? "lm.zoom.closer" : "lm.zoom.farther", { step: t(`fm.scale.${sc}`) });
      b.dataset.fmStepTo = sc;
      b.addEventListener("click", () => go(sc));
    }
    b.title = words;
    b.setAttribute("aria-label", words);
    return b;
  };
  const out = document.createElement("span");
  out.className = "lm-zoom-label";
  out.dataset.fmZoomLabel = cur;
  out.setAttribute("aria-live", "polite");
  out.textContent = curLabel ?? t(`fm.scale.${cur}`);
  out.title = t("lm.zoom.stepOf", { n: i + 1, of: steps.length });
  const dots = document.createElement("span");
  dots.className = "lm-step-dots";
  dots.setAttribute("aria-hidden", "true");
  // the closest on the left, as the arrow ← (PT1's dots: 1 on the left)
  dots.textContent = [...steps].reverse().map((x) => (x === cur ? "●" : "○")).join("");
  // MICRO-PT4 (E.D., 7 Dec 2026, pp. 1 and 6) · in the window's head the form
  // of the Space's epoch selector: ← the scale's name with its list →
  if (pick) {
    box.classList.add("fm-scale-head");
    // MICRO-PT11 (E.D., 8 Dec 2026) · «Matrix» is not a scale: it left the
    // list (the window's view selector reaches it); the ← of the closest
    // scale stays the passage of the semantic zoom to the Matrix
    box.append(arrow("detail"), scalePick(steps, cur, t, (v) => { if (v === "matrix") toMatrix?.(); else go(v); },
                                          null, curLabel), arrow("whole"));
    return box;
  }
  box.append(arrow("detail"), out, dots, arrow("whole"));
  return box;
}

/** MICRO-PT4 · the list of the steps: the scales from the widest, then the
 *  Matrix (the closest step, its units) when the window has one */
function scalePick(steps: string[], cur: string, t: FmHost["t"], go: (v: string) => void,
                   matrix: string | null, curLabel?: string): HTMLSelectElement {
  const sel = document.createElement("select");
  sel.className = "lm-zoom-label fm-scale-pick";
  sel.dataset.fmZoomLabel = cur;
  sel.dataset.fmScalePick = "1";
  sel.setAttribute("aria-label", t("fm.steps.aria"));
  sel.title = t("fm.steps.hint");
  const opt = (v: string, label: string): void => {
    const o = document.createElement("option");
    o.value = v;
    o.textContent = label;
    o.selected = v === cur;
    sel.appendChild(o);
  };
  for (const sc of steps) opt(sc, sc === cur && curLabel ? curLabel : t(`fm.scale.${sc}`));
  if (matrix) opt(matrix, t("fm.steps.matrix"));
  sel.addEventListener("click", (e) => e.stopPropagation());
  sel.addEventListener("pointerdown", (e) => e.stopPropagation());
  sel.addEventListener("change", () => { if (sel.value !== cur) go(sel.value); });
  return sel;
}

/** MICRO-PT4 · the step model of a window: the declared scales, the landscape's
 *  territory before them, the step drawn */
interface StepModel { own: string[]; steps: string[]; landStep: boolean; onLand: boolean; scaleStep: string | null; lmLevel: number }
function stepModel(winId: string): StepModel {
  const own = fmScaleSteps(state.answer);
  // the territory of an open LANDSCAPE: its city is the step «territory» when
  // the graph declares no pattern of territory itself (as the Cube, MF08)
  const landStep = own.length > 0 && !!zoom?.landscape?.() && !own.includes("territory");
  const steps = landStep ? ["territory", ...own] : own;
  const onLand = landStep && (zoom?.level(winId) ?? 1) > 1;
  const scaleStep = own.length ? (onLand ? "territory" : fmScaleStep(winId, own)) : null;
  return { own, steps, landStep, onLand, scaleStep, lmLevel: onLand ? zoom!.level(winId) : 1 };
}
/** MICRO-PT28 C/D (E.D., 9 Dec 2026, 183 p.5: «qui si dovrebbe leggere Great
 *  Temple e non Columnade») · the scale the Space LABELS by: the step of the
 *  first window drawing steps (a Pattern tab: its scale, manual or from the
 *  distance), else the step the Space's own distance gives (the same rule,
 *  read at most every 300 ms), else null (the pins say their own names) */
let spaceScale: { at: number; step: string | null } = { at: 0, step: null };
export function fmSpaceScale(): string | null {
  const a = state.answer;
  if (!a) return null;
  const w = stepWindows()[0];
  if (w) return stepModel(w).scaleStep;
  const now = performance.now();
  if (now - spaceScale.at < 300) return spaceScale.step;
  const own = fmScaleSteps(a);
  const shares = own.length ? sharesNow(a, own) : null;
  spaceScale = { at: now, step: shares && Object.keys(shares).length ? fmStepFromShares(own, shares, spaceScale.step) : null };
  return spaceScale.step;
}
/** the controls of the steps (the arrows, the scale; its switch manual · from
 *  the distance), for the panel's row or the window's head */
function stepControls(winId: string, m: StepModel, opts: FmRenderOpts, bodyOf: () => HTMLElement | null,
                      inHead: boolean): HTMLElement[] {
  const h = host!;
  const t = h.t;
  const out: HTMLElement[] = [];
  const after = (): void => { h.changed(); opts.headChanged?.(); };
  if (m.scaleStep) {
    const levelOf = (sc: string): number => m.steps.length - m.steps.indexOf(sc);
    const before = levelOf(m.scaleStep);
    const ctl = scaleControl(winId, m.steps, m.scaleStep, t, (sc) => {
      if (m.landStep && sc === "territory") zoom!.set?.(winId, 4);
      else { if (m.landStep) zoom!.set?.(winId, 1); setFmScaleStep(winId, sc); }
      // MICRO-PT33 · the scale that follows: the Space goes to the step's
      // distance and the window stays «from the distance»; off, an arrow is
      // the manual scale again [scelta PT3]
      if (scaleSync && spaceOpenNow() && !(m.landStep && sc === "territory")) {
        scaleModeOf.set(winId, "distance");
        ensureDistanceTimer();
        followInSpace(winId, sc);
      } else if (fmScaleMode(winId) === "distance") scaleModeOf.set(winId, "manual");
      const b = bodyOf();
      if (b) recordStep(b, winId, before, levelOf(sc));
      after();
    }, opts.toMatrix,
    // the landscape's own steps 2–3 (reached by the hook `setZoom` only) keep their names
    m.onLand && m.lmLevel < 4 ? t(`lm.zoom.${m.lmLevel}`) : undefined, inHead);
    if (m.onLand) ctl.dataset.fmLandscape = String(m.lmLevel);
    out.push(ctl);
    // MICRO-PT3 p.7 · «Scale: manual · from the distance» (the declared scales only).
    // MICRO-SP6 p.3 · also on the landscape's step (the distance climbs there
    // and comes back); with ONE scale and no landscape, off with its reason
    if (m.own.length > 1 || m.landStep) out.push(scaleModeSwitch(winId, t, after));
    // MICRO-PT33 · «⇄ 3D»: the scale of the graph and of the Space follow each other (off: they don't)
    if (m.own.length > 1 && h.frameShare) out.push(syncSwitch(winId, t, after));
    else if (m.own.length === 1)
      out.push(scaleModeSwitch(winId, t, after, { scale: m.own[0], of: state.answer ? fmScaleRoots(state.answer, m.own[0]) : [] }));
  } else if (zoom) {
    // MICRO-MF03 · the zoom: the steps first; steps 2–4 are the landscape's
    const z = zoom;
    const before = z.level(winId);
    out.push(z.control(winId, () => { const b = bodyOf(); if (b) recordStep(b, winId, before, z.level(winId)); after(); },
                       opts.toMatrix));
  }
  return out;
}
/** MICRO-PT4 · the scale selector in the HEAD of a graph window on the tab
 *  Pattern (null: no step to choose) — the same steps as the panel's row */
export function fmStepHead(winId: string, opts: FmRenderOpts): HTMLElement | null {
  if (!host) return null;
  const els = stepControls(winId, stepModel(winId), opts, () => opts.body?.() ?? null, true);
  if (!els.length) return null;
  const box = document.createElement("span");
  box.className = "fm-head-steps";
  box.dataset.fmHeadSteps = winId;
  box.append(...els);
  return box;
}
/** MICRO-PT4 · …and its twin on the MATRIX of a window that has patterns:
 *  «Matrix ▾ →», → the closest scale (the Matrix is the closest step) */
export function fmMatrixHead(winId: string, toPattern: () => void): HTMLElement | null {
  if (!host) return null;
  // (the answer is asked by the issues' refresh: the head only reads it)
  const a = state.answer;
  if (!a || !a.units.length) return null;
  const t = host.t;
  const own = fmScaleSteps(a);
  const box = document.createElement("span");
  box.className = "lm-zoom lm-steps fm-scale-steps fm-scale-head fm-scale-matrix";
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", t("fm.steps.aria"));
  box.title = t("fm.steps.hint");
  box.dataset.fmMatrixSteps = winId;
  box.dataset.fmScaleSteps = own.join(" ");
  const go = (sc: string | null): void => { if (sc) setFmScaleStep(winId, sc); toPattern(); };
  const closest = own.length ? own[own.length - 1] : null;
  const left = document.createElement("button");
  left.type = "button";
  left.className = "lm-step";
  left.dataset.fmStep = "detail";
  left.textContent = "←";
  left.disabled = true;
  left.title = t("fm.steps.matrixFirst");
  left.setAttribute("aria-label", left.title);
  const right = document.createElement("button");
  right.type = "button";
  right.className = "lm-step";
  right.dataset.fmStep = "whole";
  right.dataset.fmStepTo = closest ?? "pattern";
  right.textContent = "→";
  right.title = closest ? t("lm.zoom.farther", { step: t(`fm.scale.${closest}`) }) : t("fm.steps.toPattern");
  right.setAttribute("aria-label", right.title);
  right.addEventListener("click", (e) => { e.stopPropagation(); go(closest); });
  box.append(left, scalePick(own, "matrix", t, (v) => go(v), "matrix"), right);
  return box;
}

/** per window: the units opened / closed by hand (the session's, never saved) */
const folds = new Map<string, { open: Set<string>; closed: Set<string> }>();
function foldsOf(winId: string): { open: Set<string>; closed: Set<string> } {
  let f = folds.get(winId);
  if (!f) folds.set(winId, (f = { open: new Set(), closed: new Set() }));
  return f;
}
/** MICRO-PT4 · the tab Pattern: the patterns of the step closed (circles,
 *  the default [scelta PT4]) or open (braces), per window, for the session */
export type FmFoldDefault = "open" | "closed";
const foldDefaults = new Map<string, FmFoldDefault>();
export function fmFoldDefault(winId: string): FmFoldDefault { return foldDefaults.get(winId) ?? "closed"; }
/** «Open all» / «Close all»: the default turned, the hand's folds forgotten */
export function fmFoldAll(winId: string, open: boolean): void {
  foldDefaults.set(winId, open ? "open" : "closed");
  const f = foldsOf(winId);
  f.open.clear(); f.closed.clear();
}
/** what a window drew last (its step, its default): the click turns THAT */
const drawnWith = new Map<string, { step: string | null; def: FmFoldDefault | null }>();
export function fmToggleFold(winId: string, unitId: string): void {
  const a = state.answer;
  const u = a?.units.find((x) => x.id === unitId);
  if (!u) return;
  const f = foldsOf(winId);
  const dw = drawnWith.get(winId);
  const closedNow = f.open.has(unitId) ? false : f.closed.has(unitId) ? true : closedBefore(u, dw?.step ?? null, dw?.def ?? null);
  f.open.delete(unitId); f.closed.delete(unitId);
  if (closedNow) f.open.add(unitId); else f.closed.add(unitId);
}

/** MICRO-PT10 · the pins of one step: lane → pattern → {x, dy} */
export type FmPins = Record<string, Record<string, { x: number; dy: number }>>;

/** MICRO-PT10 · the boxes of a lane placed: those the hand pinned at their
 *  place (kept inside the lane's width), the others flowing in rows from the
 *  top-left and stepping past every pinned box they would overlap. The height
 *  is the lowest box's bottom (at least LANE_MIN). Pure (exported for the
 *  checks): `dy` from the lane's top. */
// MICRO-PT20 (E.D., 8 Dec 2026: «il tempo in verticale, dove possibile») ·
// `rank` (optional): the place in time inside the lane, 0 the most recent —
// the flowing boxes go in rows by rank, the more recent above (as in the
// Matrix); a box with no rank stays with rank 0. Pins are untouched.
export function placeLane(boxes: Array<{ id: string; w: number; h: number }>, pins: Record<string, { x: number; dy: number }> | null,
                          left: number, right: number, top = 10, rank: Map<string, number> | null = null): { h: number; at: Array<{ box: any; x: number; dy: number; pinned: boolean }> } {
  if (rank && rank.size) {
    const rk = (b: { id: string }) => rank.get(b.id) ?? 0;
    boxes = boxes.map((b, i) => ({ b, i })).sort((x, y) => rk(x.b) - rk(y.b) || x.i - y.i).map((x) => x.b);
  }
  let lastRank: number | null = null;
  const G = 10;
  const at: Array<{ box: any; x: number; dy: number; pinned: boolean }> = [];
  const taken: Array<{ x: number; y: number; w: number; h: number }> = [];
  for (const b of boxes) {
    const p = pins?.[b.id];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.dy)) continue;
    const x = Math.max(left, Math.min(p.x, Math.max(left, right - b.w)));
    const dy = Math.max(2, p.dy);
    at.push({ box: b, x, dy, pinned: true });
    taken.push({ x, y: dy, w: b.w, h: b.h });
  }
  const hits = (x: number, y: number, w: number, h: number) =>
    taken.find((r) => x < r.x + r.w + G && x + w + G > r.x && y < r.y + r.h + G && y + h + G > r.y);
  let cx = left, cy = top, rowH = 0;
  for (const b of boxes) {
    if (pins?.[b.id] && at.some((a) => a.box === b)) continue;
    // MICRO-PT20 · a later rank (older) begins a row of its own, below
    const r0 = rank ? rank.get(b.id) ?? 0 : 0;
    if (lastRank !== null && r0 !== lastRank && cx > left) { cx = left; cy += Math.max(rowH, 1) + G; rowH = 0; }
    lastRank = r0;
    for (let guard = 0; guard < 500; guard++) {
      if (cx > left && cx + b.w > right + 0.5) { cx = left; cy += rowH + G; rowH = 0; }
      const r = hits(cx, cy, b.w, b.h);
      if (!r) break;
      cx = r.x + r.w + G;
      if (cx + b.w > right + 0.5 && cx > left) { cx = left; cy += Math.max(rowH, 1) + G; rowH = 0; }
    }
    at.push({ box: b, x: cx, dy: cy, pinned: false });
    taken.push({ x: cx, y: cy, w: b.w, h: b.h });
    cx += b.w + G;
    rowH = Math.max(rowH, b.h);
  }
  const bottom = at.reduce((m, a) => Math.max(m, a.dy + a.box.h), 0);
  return { h: Math.max(LANE_MIN, bottom + G + 4), at };
}

type FmMore = { shows?: (type: string | null) => boolean; role?: (id: string) => string | null;
                scaleStep?: string | null; def?: FmFoldDefault | null; selAll?: string[];
                /** MICRO-PT10 · where the hand put the patterns (per lane: x, dy from the lane's top) */
                pins?: FmPins | null;
                /** MICRO-PT10 · the height of the panel: few lanes spread over it */
                height?: number | null;
                /** MICRO-PT43 · draw the crown on the crowned works (the HDT panel on) */
                crown?: boolean };
/** The SVG of the whole Matrix (exported for the checks). */
export function fmSvg(a: FmAnswer, width: number, sel: string | null, t: FmHost["t"],
                      fold: { open: Set<string>; closed: Set<string> } = { open: new Set(), closed: new Set() },
                      more: FmMore = {}): string {
  return fmDraw(a, width, sel, t, fold, more, false).svg;
}
/** MICRO-PT36 · the drawing AND its scene, from the same layout (pure:
 *  exported for the checks) */
export function fmScene(a: FmAnswer, width: number, sel: string | null, t: FmHost["t"],
                        fold: { open: Set<string>; closed: Set<string> } = { open: new Set(), closed: new Set() },
                        more: FmMore = {}): { svg: string; scene: PalScene } {
  const r = fmDraw(a, width, sel, t, fold, more, true);
  return { svg: r.svg, scene: r.scene! };
}
function fmDraw(a: FmAnswer, width: number, sel: string | null, t: FmHost["t"],
                fold: { open: Set<string>; closed: Set<string> }, more: FmMore, withScene: boolean): { svg: string; scene: PalScene | null } {
  const by = unitsById(a);
  const c: DrawCtx = { a, by, laneName: new Map(a.lanes.map((l) => [l.id, l.name])), lit: fmLitOf(sel, a), sel,
                       open: fold.open, closed: fold.closed, t, rects: new Map(), shows: more.shows, role: more.role,
                       readers: a.readers, scaleStep: more.scaleStep ?? null, def: more.def ?? null,
                       selAll: more.selAll && more.selAll.length > 1 ? new Set(more.selAll) : undefined,
                       ...(more.crown && a.crowned ? { crowned: new Set(a.crowned.map((x) => x.work)),
                                                       crownKinds: new Map(a.crowned.map((x) => [x.work, x.kinds ?? []])) } : {}),
                       ...(withScene ? { sc: new PalBuild() } : {}) };
  const sc = c.sc ?? null;
  const W = Math.max(360, width);
  const inner = W - RAIL - 62;   // room on the right for the chain and its kind
  const lanes = [...a.lanes];
  const roots = c.scaleStep ? fmStepRoots(a, c.scaleStep) : a.roots.filter((r) => by.has(r));
  // a unit with parents only outside this graph's units, or in a cycle: a root too
  const reach = new Set<string>();
  for (const r of roots) for (const d of descendants(by, r)) reach.add(d);
  if (!c.scaleStep)
    for (const u of a.units) if (!reach.has(u.id)) { roots.push(u.id); for (const d of descendants(by, u.id)) reach.add(d); }
  const NOLANE = "\u0000none";
  const perLane = new Map<string, Box[]>();
  // MICRO-MF09 · a unit in EVERY lane its life touches: the home lane holds
  // the master, the others its instances (never the lane it overlaps most)
  for (const r of roots) {
    const u = by.get(r)!;
    const where = fmLanesOf(u).filter((l) => c.laneName.has(l));
    // MICRO-PT6 · a pattern that declares no life: drawn in the lane of its
    // PROPOSED life (its sub-patterns' and members'), a dashed band — never
    // written; the declared life always wins (then `life_proposed` is null)
    const pl = !where.length && u.life_proposed?.lane && c.laneName.has(u.life_proposed.lane) ? u.life_proposed.lane : null;
    if (pl) {
      const box = proposedBox(c, u, unitBox(c, r, inner - 8, new Set(), null));
      (perLane.get(pl) ?? perLane.set(pl, []).get(pl)!).push(box);
      continue;
    }
    if (!where.length) where.push(NOLANE);
    for (const lane of where) {
      const box = unitBox(c, r, inner, new Set(), lane === NOLANE ? null : lane);
      (perLane.get(lane) ?? perLane.set(lane, []).get(lane)!).push(box);
    }
  }
  if (perLane.has(NOLANE)) lanes.push({ id: NOLANE, name: t("fm.noLane"), start: null, end: null });
  // MICRO-PT10 · each lane placed: the pinned boxes where the hand left them,
  // the others flowing around them; then, when the panel is taller than the
  // lanes, the spare height shared among them (few lanes do not crowd the top)
  const L0 = RAIL + 6, L1 = RAIL + 6 + inner;
  // the share of the spare height is measured on the AUTOMATIC lanes (the
  // pins left out): a circle pinned inside its stretched lane never makes the
  // lanes jump; a lane grows only when a pin reaches past its share. The
  // flowing boxes start where they would without pins (in the middle of a
  // stretched lane) and step past the pinned ones.
  // MICRO-PT20 · inside a lane the order in time in height: the more recent above
  const ranks = lanes.map((ln) => fmLaneRanks((perLane.get(ln.id) ?? []).map((b) => b.id), a.relations));
  const auto = lanes.map((ln, i) => placeLane(perLane.get(ln.id) ?? [], null, L0, L1, 10, ranks[i]).h);
  const natural = auto.reduce((acc, h0) => acc + h0, 0) + 8;
  const spare = more.height && more.height > natural && lanes.length ? (more.height - natural) / lanes.length : 0;
  const placed = lanes.map((ln, i) => placeLane(perLane.get(ln.id) ?? [], more.pins?.[ln.id] ?? null, L0, L1, 10 + spare / 2, ranks[i]));
  let y = 4;
  let body = "";
  let rails = "";
  lanes.forEach((ln, i) => {
    const pl = placed[i];
    const h = Math.max(pl.h, auto[i] + spare);
    const lid = ln.id === NOLANE ? "" : ln.id;
    // MICRO-PT33 · the lane's geometry and words as data: the engine of the
    // Matrix draws it (lane-engine.ts), the SVG's own rect and texts stay for
    // the drawing exported alone
    rails += `<g class="fm-lane" data-fm-lane="${esc(lid)}" data-fm-lane-y="${y.toFixed(1)}" data-fm-lane-h="${h.toFixed(1)}"` +
      ` data-lane-id="${esc(lid)}" data-lane-name="${esc(ln.name)}" data-lane-y="${y.toFixed(1)}" data-lane-h="${h.toFixed(1)}"` +
      `${ln.start != null ? ` data-lane-start="${esc(year(ln.start))}"` : ""}${ln.end != null ? ` data-lane-end="${esc(year(ln.end))}"` : ""}` +
      `${lid ? "" : ' data-lane-kind="undated"'}>` +
      `<rect class="${i % 2 ? "fm-lanebg" : "fm-lanebg2"}" x="0" y="${y}" width="${W}" height="${h}"/>` +
      `<line class="fm-laneline" x1="0" x2="${W}" y1="${y}" y2="${y}"/>` +
      `<text class="fm-lanetxt" x="8" y="${y + 15}">${esc(fit(ln.name, RAIL - 12, 5.4))}</text>` +
      (ln.start != null || ln.end != null ? `<text class="fm-lanedate" x="8" y="${y + 28}">${esc(fmSpan([ln.start, ln.end]))}</text>` : "") +
      `</g>`;
    // MICRO-PT36 · the lane of the scene (what the engine draws, PT33)
    if (sc) sc.lanes.push({ id: ln.id === NOLANE ? "\u0000none" : ln.id, label: ln.name, y, height: h,
                            ...(ln.start != null ? { start: year(ln.start) } : {}), ...(ln.end != null ? { end: year(ln.end) } : {}),
                            ...(lid ? {} : { horizon: "undated" as const }) });
    for (const p of pl.at) {
      const by = y + p.dy;
      // MICRO-PT36 · the box of the scene: every mark drawn inside it is moved with it
      const key = `${lid}|${p.box.id}`;
      if (sc) {
        sc.box = key; sc.holder = null; sc.depth = 0; sc.a = 1;
        const app = !!(p.box as Box & { appearance?: boolean }).appearance;
        sc.boxes.set(key, { key, id: p.box.id, lane: lid, x: p.x, y: by, w: p.box.w, h: p.box.h, pinned: p.pinned, appearance: app });
      }
      body += `<g class="fm-box" data-fm-box="${esc(p.box.id)}" data-fm-box-lane="${esc(lid)}" data-fm-box-x="${p.x.toFixed(1)}" ` +
        `data-fm-box-y="${by.toFixed(1)}" data-fm-box-w="${p.box.w.toFixed(1)}" data-fm-box-h="${p.box.h.toFixed(1)}"` +
        `${p.pinned ? ' data-fm-pinned="1"' : ""}>${p.box.draw(p.x, by)}</g>`;
      if (sc) sc.box = null;
    }
    y += h;
  });
  // the chain of identities: dotted, with its kind, on the right
  let chain = "";
  for (const ch of a.chain) {
    const ra = c.rects.get(ch.former), rb = c.rects.get(ch.latter);
    if (!ra || !rb) continue;
    const x = RAIL + 6 + inner + 6;
    const ya = ra.y + ra.h / 2, yb = rb.y + rb.h / 2;
    const mid = (ya + yb) / 2;
    const dim = c.lit && !(c.lit.fus.has(ch.former) && c.lit.fus.has(ch.latter)) ? " fm-dim" : "";
    // MICRO-PT36 · the chain an edge of the scene (`fm_chain`), its status from the relations (markChain)
    if (sc) {
      const st = a.relations?.relations.find((r) => r.kind === "succession" && r.declared?.edge_id === ch.edge_id)?.status ?? null;
      const d = `M${ra.x + ra.w},${ya} C${x + 26},${ya} ${x + 26},${yb} ${rb.x + rb.w},${yb}`;
      const ca = (dim ? 0.18 : 1);
      sc.edges.push({ source: ch.former, target: ch.latter, edge: { id: ch.edge_id, source: ch.former, target: ch.latter, edge_type: "fm_chain", status: st } });
      sc.curves.set(`chain:${ch.edge_id}`, { d, temporal: true, hitW: 2, pts: cubicPts(ra.x + ra.w, ya, x + 26, ya, x + 26, yb, rb.x + rb.w, yb),
                                             facts: { chain: ch.edge_id, kind: ch.transformation_kind ?? ch.change_type ?? "", label: ch.label, status: st, dim: !!dim, dash: "0.1 5",
                                                      former: ch.former, latter: ch.latter } });
      sc.push({ k: "path", d, stroke: st === "conflict" ? "--danger|#c0392b" : "--text|#222", width: st === "consolidated" ? 2.6 : 2, cap: "round", dash: [0.1, 5],
                a: ca * (st === "declared" ? 0.6 : 1) });
      sc.push({ k: "text", x: x + 34, y: mid, s: ch.label, font: { w: 400, px: 9.5 }, ink: "--text|#222", align: "center", rot: true, a: ca });
    }
    chain += `<g class="fm-chain${dim}" data-fm-chain="${esc(ch.edge_id)}" data-fm-kind="${esc(ch.transformation_kind ?? ch.change_type ?? "")}">` +
      `<path d="M${ra.x + ra.w},${ya} C${x + 26},${ya} ${x + 26},${yb} ${rb.x + rb.w},${yb}" fill="none" class="fm-chainline"/>` +
      `<text class="fm-chaintxt" x="${x + 34}" y="${mid}" transform="rotate(90 ${x + 34} ${mid})" text-anchor="middle">${esc(ch.label)}</text></g>`;
  }
  // MICRO-PT6 · the relations between the patterns drawn (order, contact,
  // comparison; the succession is the chain above, marked by its status) —
  // MICRO-PT20: the order in vertical, the others sideways, no same time
  const rels = relationsSvg(c);
  if (a.relations) chain = markChain(chain, a.relations);
  const svg = `<svg xmlns="${NS}" class="fm-svg" width="${W}" height="${y + 4}" viewBox="0 0 ${W} ${y + 4}" role="img" aria-label="${esc(t("fm.title"))}">` +
    rails + body + chain + rels + "</svg>";
  return { svg, scene: sc ? sc.scene(W, y + 4, L0, L1) : null };
}

// ── MICRO-PT6 · the proposed life, the relations between patterns ──────────
//
// E.D. (7 Dec 2026): a pattern with no declared life takes its sub-patterns'
// and members' AS A PROPOSAL — drawn different (a dashed band in its proposed
// lane), never written; «Accept the proposed life» (Inspector) writes it.
// The four bonds between patterns: containment (the nesting), succession (the
// dotted chain), order in time, comparison (no edge yet). DERIVED from the
// units when the patterns have them: a light line, computed; DECLARED with
// their source when not: dashed; both and the same: solid (consolidated);
// both and against: red, in the warnings («to verify»). s3Dgraphy computes,
// the page draws (`functional_relations`).

function proposedBox(c: DrawCtx, u: FmUnit, inner: Box): Box {
  const p = u.life_proposed!;
  const h = inner.h + 16;
  const w = inner.w + 8;
  return {
    id: inner.id, w, h, bubble: inner.bubble, appearance: inner.appearance,
    draw(x: number, y: number): string {
      const tip = tn("fm.proposed.title", p.from.length, { span: fmSpan(p.life) }, c.t);
      // MICRO-PT36 · the band in the scene
      if (c.sc) {
        c.sc.push({ k: "path", d: roundRectD(x, y, w, h, 6), stroke: "--text|#222", width: 1, dash: [5, 4], strokeA: 0.55 });
        c.sc.push({ k: "text", x: x + 6, y: y + 11, s: c.t("fm.proposed.band", { span: fmSpan(p.life) }), font: { w: 400, px: 9.5, it: true }, ink: "--text|#222", a: c.sc.a * 0.7 });
      }
      return `<g class="fm-proposed" data-fm-proposed="${esc(u.id)}" data-fm-proposed-life="${esc(fmSpan(p.life))}">` +
        `<rect class="fm-proposed-band" x="${x}" y="${y}" width="${w}" height="${h}" rx="6"><title>${esc(tip)}</title></rect>` +
        `<text class="fm-proposed-txt" x="${x + 6}" y="${y + 11}">${esc(c.t("fm.proposed.band", { span: fmSpan(p.life) }))}</text>` +
        inner.draw(x + 4, y + 14) + "</g>";
    },
  };
}

/** MICRO-PT24 (E.D., 8 Dec 2026) · the name of a unit on a path (the steps of
 *  an indirect order): the name the drawing gives the members (`FmMember.name`),
 *  else the node's name in the graph, else a pattern's; a unit with no name is
 *  its type and «unnamed» — numbers are never invented (E.D.'s rule).
 *  MICRO-PT25 (E.D., 9 Dec 2026, «ok tue proposte», PT24 question 1) · the
 *  type is written as its EM ABBREVIATION, the graph's `node_type` («serUSVn
 *  senza nome»), not the datamodel's label: it is what the drawing already
 *  writes on the nodes. Confirmed, no change of behaviour. */
export function fmUnitName(id: string, t: FmHost["t"], pattern?: (id: string) => string,
                           a: FmAnswer | null = state.answer): string {
  const real = (n: string | null | undefined): string | null => (n ?? "").trim() || null;
  let type: string | null = null;
  for (const u of a?.units ?? []) {
    if (u.id === id && real(u.name)) return u.name.trim();
    const m = u.members.find((x) => x.id === id);
    if (m) { if (real(m.name)) return m.name.trim(); type = type ?? m.type; }
  }
  const node = host?.doc()?.nodes.find((n) => n.id === id);
  if (node && real(node.name)) return node.name!.trim();
  type = type ?? node?.node_type ?? null;
  if (!type && pattern) { const p = pattern(id); if (real(p) && p !== id) return p; }
  return t("fm.rel.unnamed", { type: type || t("fm.rel.unit") });
}

/** the words of a relation (its title). `contactPhys`: the physical relations
 *  of a contact FOLDED into this line (MICRO-PT23: an order or a comparison
 *  between two patterns that are also in contact says it in its title) */
export function fmRelationText(r: FmRelation, name: (id: string) => string, t: FmHost["t"],
                               contactPhys?: number, answer: FmAnswer | null = state.answer): string {
  const a = name(r.a), b = name(r.b);
  const head = r.kind === "order" ? (r.derived?.mixed && r.status === "derived" ? t("fm.rel.mixed", { a, b, ab: r.derived.ab ?? 0, ba: r.derived.ba ?? 0 })
                                     : t("fm.rel.order", { a, b }))
    : r.kind === "same_time" ? t("fm.rel.sameTime", { a, b })
    : r.kind === "succession" ? t("fm.rel.succession", { a, b })
    : r.kind === "comparison" ? t("pt8.rel.comparison", { a, b, role: r.declared?.role || "—" })
    // MICRO-PT22 · a contact is born from physical relations only (no «N in common»)
    // MICRO-PT25 · «1 rapporto fisico», «2 rapporti fisici» (tn)
    : tn("fm.rel.contact", r.derived?.n_physical ?? 0, { a, b }, t);
  const n = (r.derived?.ab ?? 0) + (r.derived?.ba ?? 0);
  const src = r.declared?.source ? t("fm.rel.source", { s: r.declared.source.name }) : r.declared ? t("fm.rel.noSource") : "";
  const st = r.kind === "contact" ? t("fm.rel.st.derivedContact")
    : r.status === "derived" ? tn("fm.rel.st.derived", n, { src }, t)
    : r.status === "consolidated" ? tn("fm.rel.st.consolidated", n, { src }, t)
    : t(`fm.rel.st.${r.status}`, { n, src });
  // MICRO-PT24 · the path through the units: their NAMES (as the drawing writes
  // the members), never the raw ids; a unit with no name: its type, «unnamed»
  const via = r.kind === "order" && r.derived?.transitive && r.derived.paths?.[0]
    ? " · " + tn("pt8.rel.via", r.derived.steps ?? 0, { path: r.derived.paths[0].map((id) => fmUnitName(id, t, name, answer)).join(" → ") }, t) : "";
  // MICRO-PT23 · the contact inside an order line is said in its title — no new sign
  const touch = r.kind !== "contact" && contactPhys ? tn("fm.rel.andContact", contactPhys, undefined, t) : "";
  return `${head}${touch} · ${st}${via}`;
}

/** MICRO-PT20 · where a line leaves or meets a drawn pattern, on one side:
 *  a circle's rim, else the braces' edge */
function sideOf(c: DrawCtx, id: string, side: "top" | "bottom" | "left" | "right"): { x: number; y: number } | null {
  const b = c.rects.get(id);
  if (!b) return null;
  if (b.cx != null && b.cy != null) {
    const r = (b.r ?? 0) + 3;
    return side === "top" ? { x: b.cx, y: b.cy - r } : side === "bottom" ? { x: b.cx, y: b.cy + r }
      : side === "left" ? { x: b.cx - r, y: b.cy } : { x: b.cx + r, y: b.cy };
  }
  return side === "top" ? { x: b.x + b.w / 2, y: b.y - 2 } : side === "bottom" ? { x: b.x + b.w / 2, y: b.y + b.h + 2 }
    : side === "left" ? { x: b.x - 2, y: b.y + HEAD / 2 } : { x: b.x + b.w + 2, y: b.y + HEAD / 2 };
}

/** the lines of the relations between the patterns drawn at this step.
 *  MICRO-PT20 (E.D., 8 Dec 2026) · the TIME IN VERTICAL, as in the Matrix: an
 *  order leaves the more recent from below and meets the older from above,
 *  its arrowhead on the older (pointing down); a relation that is not in time
 *  (contact, comparison) goes SIDEWAYS, from side to side. No sign of
 *  contemporaneity or overlap in this view: `same_time` is not drawn (a node in
 *  more groups is instanced in each, EM's rule) — nothing new is drawn. */
function relationsSvg(c: DrawCtx): string {
  const R = c.a.relations;
  if (!R) return "";
  const name = (id: string) => c.by.get(id)?.name ?? id;
  const ordered = new Set<string>();
  const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  // MICRO-PT20 · the visual rules say what this view does not draw (1.6.62: same_time)
  const RR = patternRules().relations;
  const hidden = new Set(RR.hidden);
  // MICRO-PT24 (E.D., 8 Dec 2026) · a contact folds ONLY into an order or a
  // comparison line, which says it in its title; between two patterns in
  // succession (the dotted chain, no title) it keeps its own contact line
  for (const r of R.relations)
    if (r.kind !== "contact" && r.kind !== "succession" && !hidden.has(r.kind)) ordered.add(key(r.a, r.b));
  // MICRO-PT23 · a contact folded into an order (or a comparison) line: its
  // physical relations go into that line's title («e a contatto (N rapporti fisici)»)
  const folded = new Map<string, number>();
  for (const r of R.relations) {
    if (r.kind === "contact" && ordered.has(key(r.a, r.b))) folded.set(key(r.a, r.b), r.derived?.n_physical ?? 0);
  }
  let s = "";
  for (const r of R.relations) {
    if (r.kind === "succession") continue;   // the chain draws it
    if (hidden.has(r.kind)) continue;        // MICRO-PT20 · e.g. no contemporaneity drawn here
    if (r.kind === "contact" && ordered.has(key(r.a, r.b))) continue;
    if (!c.rects.has(r.a) || !c.rects.has(r.b)) continue;
    const temporal = r.kind === "order" && RR.timeVertical;
    let x1: number, y1: number, x2: number, y2: number, c1x: number, c1y: number, c2x: number, c2y: number;
    if (temporal) {
      // from the more recent (b) down to the older (a); `order.direction` up: the reverse
      const p = RR.orderDown ? sideOf(c, r.b, "bottom")! : sideOf(c, r.a, "top")!;
      const q = RR.orderDown ? sideOf(c, r.a, "top")! : sideOf(c, r.b, "bottom")!;
      x1 = p.x; y1 = p.y; x2 = q.x; y2 = q.y;
      const k = Math.max(18, Math.abs(y2 - y1) / 2);
      c1x = x1; c1y = y1 + k; c2x = x2; c2y = y2 - k;
    } else {
      const ca = c.rects.get(r.a)!, cb = c.rects.get(r.b)!;
      const ax = ca.cx ?? ca.x + ca.w / 2, bx = cb.cx ?? cb.x + cb.w / 2;
      const [l, rr] = ax <= bx ? [r.a, r.b] : [r.b, r.a];
      const p = sideOf(c, l, "right")!, q = sideOf(c, rr, "left")!;
      x1 = p.x; y1 = p.y; x2 = q.x; y2 = q.y;
      const k = Math.max(18, Math.abs(x2 - x1) / 2);
      c1x = x1 + k; c1y = y1; c2x = x2 - k; c2y = y2;
    }
    const mx = (x1 + 3 * c1x + 3 * c2x + x2) / 8, my = (y1 + 3 * c1y + 3 * c2y + y2) / 8;
    const d = `M${x1.toFixed(1)},${y1.toFixed(1)} C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`;
    const dim = c.lit && !(c.lit.fus.has(r.a) && c.lit.fus.has(r.b)) ? " fm-dim" : "";
    const mixed = r.kind === "order" && r.status === "derived" && !!r.derived?.mixed;
    if (c.sc) {
      relScene(c.sc, r, d, [x1, y1, c1x, c1y, c2x, c2y, x2, y2], temporal, !!dim, mixed, mx, my);
      // MICRO-PT37 · its tooltip and what its group said (data-fm-rel-*)
      const g = c.sc.curves.get(`rel:${r.id}`)!;
      g.tip = fmRelationText(r, name, c.t, folded.get(key(r.a, r.b)), c.a);
      g.facts = { rel: r.id, kind: r.kind, status: r.status, a: r.a, b: r.b, dir: temporal ? "down" : "side", mixed, dim: !!dim,
                  contact: folded.get(key(r.a, r.b)) ?? null, role: r.kind === "comparison" ? r.declared?.role ?? null : null };
    }
    s += `<g class="fm-rel fm-rel-${r.kind} fm-rel-${r.status}${mixed ? " fm-rel-mixed" : ""}${dim}" data-fm-rel="${esc(r.id)}"` +
      ` data-fm-rel-kind="${r.kind}" data-fm-rel-status="${r.status}" data-fm-rel-a="${esc(r.a)}" data-fm-rel-b="${esc(r.b)}"` +
      ` data-fm-rel-dir="${temporal ? "down" : "side"}"` +
      `${folded.get(key(r.a, r.b)) ? ` data-fm-rel-contact="${folded.get(key(r.a, r.b))}"` : ""}>` +
      `<title>${esc(fmRelationText(r, name, c.t, folded.get(key(r.a, r.b)), c.a))}</title>` +
      `<path class="fm-rel-hit" d="${d}" fill="none"/>` +
      `<path class="fm-rel-line" d="${d}" fill="none"/>`;
    // the order: an arrowhead at the OLDER one (a before b), pointing down
    if (r.kind === "order" && !mixed) {
      const tx = x2 - c2x, ty = y2 - c2y;
      const tl = Math.hypot(tx, ty) || 1;
      const ax = tx / tl, ay = ty / tl;
      const p1 = `${(x2 - ax * 7 - ay * 3.5).toFixed(1)},${(y2 - ay * 7 + ax * 3.5).toFixed(1)}`;
      const p2 = `${(x2 - ax * 7 + ay * 3.5).toFixed(1)},${(y2 - ay * 7 - ax * 3.5).toFixed(1)}`;
      s += `<polygon class="fm-rel-head" data-fm-rel-head-y="${(ay).toFixed(2)}" points="${x2.toFixed(1)},${y2.toFixed(1)} ${p1} ${p2}"/>`;
    }
    // MICRO-PT8 · a comparison: no arrow, its role written at the middle
    if (r.kind === "comparison" && r.declared?.role)
      s += `<text class="fm-rel-role" x="${mx.toFixed(1)}" y="${(my - 3).toFixed(1)}" text-anchor="middle">${esc(r.declared.role)}</text>`;
    if (mixed) s += `<text class="fm-rel-q" x="${mx.toFixed(1)}" y="${(my + 3).toFixed(1)}" text-anchor="middle">?</text>`;
    s += "</g>";
  }
  return s;
}

/** MICRO-PT36 · a relation as an edge of the scene (`fm_rel_<kind>`), its
 *  line, head and words with the styles of the page's CSS (`.fm-rel-*`, in
 *  their order: base, derived, declared, consolidated, conflict, contact,
 *  mixed, comparison) */
function relScene(sc: PalBuild, r: FmRelation, d: string, q: number[], temporal: boolean, dim: boolean, mixed: boolean, mx: number, my: number): void {
  const [x1, y1, c1x, c1y, c2x, c2y, x2, y2] = q;
  const line = { stroke: "--text|#222", width: 1.4, op: 0.85, dash: [] as number[] };
  const head = { fill: "--text|#222", op: 0.85 };
  if (r.status === "derived") { line.width = 1; line.op = 0.38; head.op = 0.38; }
  if (r.status === "declared") line.dash = [6, 4];
  if (r.status === "consolidated") { line.width = 2; line.op = 1; }
  if (r.status === "conflict") { line.stroke = "--danger|#c0392b"; line.dash = [6, 4]; line.width = 1.8; line.op = 1; head.fill = "--danger|#c0392b"; head.op = 1; }
  if (r.kind === "contact") { line.dash = [1, 3]; line.op = 0.3; }
  if (mixed) line.dash = [2, 3];
  if (r.kind === "comparison") { line.stroke = "#8E5BB5"; line.dash = [6, 4]; line.width = 1.5; }
  const ga = dim ? 0.25 : 1;
  sc.edges.push({ source: r.a, target: r.b, edge: { id: r.id, source: r.a, target: r.b, edge_type: `fm_rel_${r.kind}`, status: r.status } });
  sc.curves.set(`rel:${r.id}`, { d, temporal, hitW: 9, pts: cubicPts(x1, y1, c1x, c1y, c2x, c2y, x2, y2) });
  sc.push({ k: "path", d, stroke: line.stroke, width: line.width, dash: line.dash, a: ga * line.op });
  if (r.kind === "order" && !mixed) {
    const tx = x2 - c2x, ty = y2 - c2y;
    const tl = Math.hypot(tx, ty) || 1;
    const ax = tx / tl, ay = ty / tl;
    sc.push({ k: "path", d: `M${x2.toFixed(1)},${y2.toFixed(1)} L${(x2 - ax * 7 - ay * 3.5).toFixed(1)},${(y2 - ay * 7 + ax * 3.5).toFixed(1)} ` +
              `L${(x2 - ax * 7 + ay * 3.5).toFixed(1)},${(y2 - ay * 7 - ax * 3.5).toFixed(1)}Z`, fill: head.fill, a: ga * head.op });
  }
  if (r.kind === "comparison" && r.declared?.role)
    sc.push({ k: "text", x: mx, y: my - 3, s: r.declared.role, font: { w: 400, px: 9 }, ink: "--text|#222", align: "center", a: ga });
  if (mixed) sc.push({ k: "text", x: mx, y: my + 3, s: "?", font: { w: 700, px: 10 }, ink: "--text|#222", align: "center", a: ga });
}

/** the chain (succession) marked with the status of its relation */
function markChain(chain: string, R: FmRelations): string {
  for (const r of R.relations) {
    if (r.kind !== "succession" || !r.declared) continue;
    const at = `data-fm-chain="${esc(r.declared.edge_id)}"`;
    chain = chain.replace(at, `${at} data-fm-rel-status="${r.status}"`);
  }
  return chain;
}

// ── MICRO-PT1 · the explosion between two steps ─────────────────────────────
//
// E.D. (2 Dec 2026): «palline che esplodono in sottounità» — the animation IS
// the point, it shows the ontology of the data. Towards the detail the bubble
// chosen (the selection's, else the one in the middle) grows and bursts while
// the next step opens from that point; towards the whole the contrary (the
// content gathers into the point). ~400 ms; `prefers-reduced-motion`: none.

interface StepAnim { dir: 1 | -1; fx: number; fy: number; r: number; col: string }
const pendingAnim = new Map<string, StepAnim>();
/** the duration (a check or a picture may slow it: `window.__EM_PT_ANIM_MS__`) */
function animMs(): number {
  const v = (globalThis as { __EM_PT_ANIM_MS__?: number }).__EM_PT_ANIM_MS__;
  return typeof v === "number" && v >= 0 ? v : 400;
}
export function reducedMotion(): boolean {
  try { return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; }
}
/** where the step starts from: the selection drawn in this body, else its middle */
function focusOf(body: HTMLElement): { fx: number; fy: number; r: number; col: string } {
  const b = body.getBoundingClientRect();
  // MICRO-PT2 · a unit in several patterns is drawn several times but is ONE
  // unit: one burst, from its drawing nearest the middle of what is in view
  const mid = { x: b.left + b.width / 2, y: b.top + Math.min(b.height, 420) / 2 };
  // MICRO-PT37 · a drawing on the engine: the selection from its scene
  const sw = body.querySelector<HTMLElement>(".fm-scroll");
  const fromScene = sw ? fmSelectedRect(sw, mid) : null;
  if (fromScene)
    return { fx: fromScene.x + fromScene.w / 2 - b.left + body.scrollLeft, fy: fromScene.y + fromScene.h / 2 - b.top + body.scrollTop,
             r: Math.max(12, Math.min(fromScene.w, fromScene.h) / 2), col: fromScene.col ?? "var(--accent, #4a7bd0)" };
  const all = [...body.querySelectorAll<SVGGraphicsElement>("[data-fm-selected], [data-fm-holds-sel], [data-lm-selected]")];
  const dist = (e: Element): number => { const r = e.getBoundingClientRect(); return Math.hypot(r.left + r.width / 2 - mid.x, r.top + r.height / 2 - mid.y); };
  const sel = all.filter((e) => e.hasAttribute("data-fm-selected") || e.hasAttribute("data-lm-selected"));
  const el = (sel.length ? sel : all).sort((x, y) => dist(x) - dist(y))[0] ?? null;
  const col = el?.querySelector<SVGElement>("circle.fm-bubble-disc, circle.lm-bubble")?.getAttribute("stroke") ?? "var(--accent, #4a7bd0)";
  if (el) {
    const r = el.getBoundingClientRect();
    if (r.width && r.height)
      return { fx: r.left + r.width / 2 - b.left + body.scrollLeft, fy: r.top + r.height / 2 - b.top + body.scrollTop,
               r: Math.max(12, Math.min(r.width, r.height) / 2), col };
  }
  return { fx: body.clientWidth / 2 + body.scrollLeft, fy: Math.min(body.clientHeight, 420) / 2 + body.scrollTop, r: 22, col };
}
function recordStep(body: HTMLElement, winId: string, before: number, after: number): void {
  if (before === after) return;
  pendingAnim.set(winId, { dir: after < before ? 1 : -1, ...focusOf(body) });
}
/** play the explosion (or the gathering) on what was just drawn */
function playStep(body: HTMLElement, winId: string): void {
  const p = pendingAnim.get(winId);
  if (!p) return;
  pendingAnim.delete(winId);
  const ms = animMs();
  if (reducedMotion() || !ms || typeof (body as HTMLElement & { animate?: unknown }).animate !== "function") {
    body.dataset.ptAnim = "none";
    return;
  }
  body.dataset.ptAnim = p.dir > 0 ? "in" : "out";
  const content = [...body.children].filter((e) => !e.classList.contains("fm-zoombar")) as HTMLElement[];
  const burst = document.createElement("div");
  burst.className = "pt-burst";
  burst.dataset.ptBurst = p.dir > 0 ? "in" : "out";
  burst.style.left = `${p.fx - p.r}px`;
  burst.style.top = `${p.fy - p.r}px`;
  burst.style.width = burst.style.height = `${2 * p.r}px`;
  burst.style.borderColor = p.col;
  body.appendChild(burst);
  // the ring grows by its size, not by a scale: its border stays a line
  const big = Math.max(4 * p.r, Math.hypot(body.clientWidth, body.clientHeight));
  const ring = (r: number, opacity: number): Keyframe => ({ left: `${p.fx - r}px`, top: `${p.fy - r}px`, width: `${2 * r}px`, height: `${2 * r}px`, opacity });
  const ease = "cubic-bezier(.2,.7,.2,1)";
  const ba = burst.animate(p.dir > 0
    ? [ring(p.r, 0.95), ring(big, 0)]
    : [ring(big, 0), ring(p.r, 0.9), ring(p.r * 0.6, 0)],
    { duration: ms, easing: ease, fill: "forwards" });
  for (const el of content) {
    const r = el.getBoundingClientRect(), b = body.getBoundingClientRect();
    const ox = p.fx - (r.left - b.left + body.scrollLeft), oy = p.fy - (r.top - b.top + body.scrollTop);
    el.style.transformOrigin = `${ox}px ${oy}px`;
    el.animate(p.dir > 0
      ? [{ transform: "scale(0.3)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }]
      : [{ transform: "scale(1.8)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }],
      { duration: ms, easing: ease });
  }
  ba.onfinish = () => { burst.remove(); if (body.dataset.ptAnim !== "none") delete body.dataset.ptAnim; };
}

/** MICRO-UX6 · the legend of the Functional Matrix opened (the session) */
let legendOpen = false;
/** Draw the Functional Matrix of THIS window into its body (MICRO-PT1: the
 *  same drawing as the tab «Pattern» of a graph window, `opts`). */
export function renderFunctionalMatrixInto(body: HTMLElement, winId: string, opts: FmRenderOpts = {}): void {
  if (!host) return;
  fmAsk();
  const h = host;
  const t = h.t;
  body.textContent = "";
  body.classList.add("fm-body");
  // MICRO-PT1 · ← → step when the panel has the focus (the buttons of the steps)
  // MICRO-PT4 · the tab's steps are in its window's head; + / − open or close
  // every pattern of the step
  if (!body.dataset.fmKeys) {
    body.dataset.fmKeys = "1";
    if (!body.hasAttribute("tabindex")) body.tabIndex = 0;
    body.addEventListener("keydown", (ev) => {
      if ((ev.target as HTMLElement).closest("input, select, textarea, [contenteditable]")) return;
      if (ev.key === "+" || ev.key === "-" || ev.key === "−") {
        const b = body.querySelector<HTMLButtonElement>(`[data-fm-fold-all="${ev.key === "+" ? "open" : "close"}"]`);
        if (!b) return;
        ev.preventDefault();
        b.click();
        return;
      }
      if (ev.key !== "ArrowLeft" && ev.key !== "ArrowRight") return;
      const scope = body.closest<HTMLElement>("[data-win]") ?? body;
      const sel = ev.key === "ArrowLeft" ? "[data-fm-step=detail]" : "[data-fm-step=whole]";
      const b = body.querySelector<HTMLButtonElement>(sel) ?? scope.querySelector<HTMLButtonElement>(`[data-fm-head-steps] ${sel}`);
      if (!b || b.disabled) return;
      ev.preventDefault();
      b.click();
    });
  }
  // MICRO-PT2 · the patterns declare scales: the steps are those scales
  let zoomBar: HTMLElement | null = null;
  const m = stepModel(winId);
  const scaleStep = m.scaleStep;
  const def: FmFoldDefault | null = opts.tab ? fmFoldDefault(winId) : null;
  drawnWith.set(winId, { step: scaleStep, def });
  const onLand = m.onLand || (!scaleStep && !!zoom && zoom.level(winId) > 1);
  if (opts.tab) {
    // MICRO-PT4 · the steps are drawn in the window's head (`fmStepHead`)
    if (onLand) { zoom!.draw(body, winId); playStep(body, winId); return; }
  } else if (scaleStep || zoom) {
    const bar = document.createElement("div");
    bar.className = "fm-zoombar";
    bar.append(...stepControls(winId, m, opts, () => body, false));
    body.appendChild(bar);
    if (onLand) { zoom!.draw(body, winId); playStep(body, winId); return; }
    zoomBar = bar;
  }
  const head = document.createElement("div");
  head.className = "fm-head";
  const note = (key: string, vars?: Record<string, string | number>): HTMLElement => {
    const p = document.createElement("p");
    p.className = "fm-note";
    p.dataset.fmState = state.status;
    p.textContent = t(key, vars);
    return p;
  };
  if (!h.doc()) { body.appendChild(note("fm.noDoc")); return; }
  if (state.status === "missing") { body.appendChild(note("fm.missing")); return; }
  if (state.status === "off") { body.appendChild(note("fm.off")); return; }
  if (state.status === "error") { body.appendChild(note("fm.error", { why: state.error ?? "" })); return; }
  const a0 = state.answer;
  if (!a0) { body.appendChild(note("fm.loading")); return; }
  // MICRO-PT43 · «HDT only»: the works filtered on the crowned ones, with their epochs
  const hdtOnly = !!h.hdt?.only(winId);
  const hdtKind: HdtFilterKind = h.hdt?.kind?.(winId) ?? "all";
  const a = hdtOnly ? fmHdtOnly(a0, hdtKind) : a0;
  const legend = fmLegendSection(t);
  const count = document.createElement("span");
  count.className = "fm-count-line";
  count.dataset.fmUnits = String(a.units.length);
  count.textContent = tn("fm.count", a.units.length, undefined, t); // MICRO-PT26 · «1 pattern» / «2 patterns»
  // MICRO-UX6 (E.D., p.61: «questa parte spreca spazio») · the legend folds under
  // one word, closed until opened (kept open or closed for the session)
  const fold = document.createElement("details");
  fold.className = "fm-legend-fold";
  fold.open = legendOpen;
  fold.addEventListener("toggle", () => { legendOpen = fold.open; });
  const sum = document.createElement("summary");
  sum.textContent = t("fm.legend.title");
  fold.append(sum, legend);
  head.append(count);
  // MICRO-PT43 · the HDT filter: a toggle of the window (its pressed state the filter)
  if (h.hdt) {
    const hd = h.hdt;
    const fb = document.createElement("button");
    fb.type = "button";
    fb.className = "fm-foldall fm-hdt-only";
    fb.dataset.fmHdtOnly = hdtOnly ? "1" : "0";
    fb.dataset.fmCrowned = String((a0.crowned ?? []).length);
    fb.setAttribute("aria-pressed", String(hdtOnly));
    fb.textContent = t("hdt.filter");
    fb.title = a0.crowned ? t("hdt.filterTitle", { n: (a0.crowned ?? []).length }) : t("hdt.filterOld");
    fb.disabled = !a0.crowned;
    fb.addEventListener("click", () => { hd.setOnly(winId, !hdtOnly); h.changed(); });
    head.appendChild(fb);
    // MICRO-PT47 · the menu of three: all · institutional · of a community
    if (hd.setKind) {
      const ks = document.createElement("select");
      ks.className = "fm-hdt-kind";
      ks.dataset.fmHdtKind = hdtKind;
      ks.title = t("hdt.kindFilterTitle");
      ks.setAttribute("aria-label", t("hdt.kindFilterTitle"));
      for (const k of HDT_FILTER_KINDS) {
        const n = (a0.crowned ?? []).filter((x) => hdtKindPasses(x.kinds, k)).length;
        ks.appendChild(new Option(t(`hdt.kindFilter.${k}`, { n }), k));
      }
      ks.value = hdtKind;
      ks.disabled = !a0.crowned;
      ks.addEventListener("pointerdown", (e) => e.stopPropagation());
      ks.addEventListener("change", () => { hd.setKind!(winId, ks.value as HdtFilterKind); if (!hdtOnly) hd.setOnly(winId, true); h.changed(); });
      head.appendChild(ks);
    }
  }
  // MICRO-MF05 · «Group as…» (PT35, was «Read as…»): the selection grouped as a functional unit
  if (h.jar) {
    const ra = document.createElement("button");
    ra.type = "button";
    ra.className = "fm-readas";
    ra.dataset.fmReadas = "1";
    ra.textContent = t("jar.readAs");
    ra.title = t("jar.readAsTitle");
    ra.addEventListener("click", () => h.jar?.readAs());
    head.appendChild(ra);
  }
  // MICRO-PT5 · «Group into a pattern…» (the selection: ⇧ / ⌘ click adds) and
  // «New pattern…» (empty: drawn from above, its content not known)
  if (h.create) {
    const cr = h.create;
    const g = document.createElement("button");
    g.type = "button";
    g.className = "fm-readas fm-pt5";
    g.dataset.pt5Group = "1";
    g.textContent = t("pt5.group");
    g.disabled = !cr.canGroup();
    // MICRO-PT6 · grey: its title says how to select (⇧ / ⌘ click, the lasso, the right click)
    g.title = g.disabled ? t("pt5.groupHowTo") : t("pt5.groupHint");
    g.addEventListener("click", () => cr.group());
    const nw = document.createElement("button");
    nw.type = "button";
    nw.className = "fm-readas fm-pt5";
    nw.dataset.pt5New = "1";
    nw.textContent = t("pt5.newPattern");
    nw.title = t("pt5.newPatternHint");
    nw.addEventListener("click", () => cr.empty());
    head.append(g, nw);
  }
  // MICRO-PT4 · «Open all» · «Close all» (+ / − with the focus on the tab)
  if (opts.tab) {
    const cur = fmFoldDefault(winId);
    for (const k of ["open", "close"] as const) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "fm-foldall";
      b.dataset.fmFoldAll = k;
      b.textContent = t(`fm.foldAll.${k}`);
      b.title = t(`fm.foldAll.${k}Title`);
      b.setAttribute("aria-pressed", String((k === "open") === (cur === "open") && !foldsOf(winId).open.size && !foldsOf(winId).closed.size));
      b.addEventListener("click", () => { fmFoldAll(winId, k === "open"); h.changed(); });
      head.appendChild(b);
    }
  }
  // MICRO-PT10 · «Fit» (the whole drawing in the panel) and «Rearrange» (the
  // step's pins away: the automatic layout back, one step with Undo)
  if (opts.tab) {
    const fitB = document.createElement("button");
    fitB.type = "button";
    fitB.className = "fm-foldall fm-fit";
    fitB.dataset.fmFit = "1";
    fitB.textContent = t("pt10.fit");
    fitB.title = t("pt10.fitTitle");
    fitB.addEventListener("click", () => fmFit(winId));
    head.appendChild(fitB);
    if (h.pins) {
      const pst = pinStep(m.scaleStep);
      const n = Object.values(h.pins.get(pst)).reduce((acc, l) => acc + Object.keys(l).length, 0);
      const rb = document.createElement("button");
      rb.type = "button";
      rb.className = "fm-foldall fm-rearrange";
      rb.dataset.fmRearrange = String(n);
      rb.textContent = t("pt10.rearrange");
      rb.title = n ? tn("pt10.rearrangeTitle", n, undefined, t) : t("pt10.rearrangeNone"); // MICRO-PT26
      rb.disabled = !n;
      rb.addEventListener("click", () => h.pins?.clear(pst));
      head.appendChild(rb);
    }
  }
  // MICRO-PT4 (E.D., p.10: «ottima la legenda ma non deve stare qui») · in the
  // tab Pattern the legend is a section of the window's legend panel
  if (!opts.tab) head.appendChild(fold);
  if (state.stale) head.classList.add("fm-stale");
  // …and the zoom, the count, «Read as…» and the legend on ONE line
  if (zoomBar) { head.classList.add("fm-head-inline"); zoomBar.appendChild(head); }
  else body.appendChild(head);
  // MICRO-SP6 p.3 · one declared scale: why the distance does not climb, and «create one…»
  if (opts.tab) { const why = singleScaleRow(winId, t); if (why) body.appendChild(why); }
  if (!a.units.length && hdtOnly) { body.appendChild(note(hdtKind === "all" ? "hdt.filterNone" : `hdt.filterNone.${hdtKind}`)); return; }
  if (!a.units.length) { body.appendChild(note("fm.none")); host.empty?.(body); return; }
  const wrap = document.createElement("div");
  // MICRO-PT10 · the tab is a CANVAS (E.D.: «sembra selezionare tutti i testi
  // come se fossi su una pagina Word»): no text selection, it fills the
  // panel's height, no inner scroll bars — pan (Space + drag, the middle
  // button, two fingers), zoom (wheel, pinch), «Fit» in the bar
  wrap.className = opts.tab ? "fm-scroll fm-canvas" : "fm-scroll";
  if (opts.tab) body.classList.add("fm-body-canvas");
  body.appendChild(wrap);
  const width = Math.max(420, (wrap.clientWidth || body.clientWidth || 640) - 8);
  const avail = opts.tab ? wrap.clientHeight - 4 : 0;
  const step = pinStep(scaleStep);
  wrap.dataset.fmPinStep = step;
  // MICRO-PT36 · the drawing and its scene from ONE layout: the scene is what
  // the canvas paints and what the gestures touch.
  // MICRO-PT37 · on the engine the SVG is no longer put in the page (the double
  // drawing gone): the tooltips, the cursor and the probes come from the scene;
  // the panel drawn without the engine keeps its SVG (and its own lanes)
  const drawn = fmScene(a, width, h.selected(), t, foldsOf(winId), { shows: opts.shows, role: h.role, scaleStep, def,
                                                                     selAll: h.create?.selection(),
                                                                     pins: h.pins?.get(step) ?? null,
                                                                     height: avail > 0 ? avail : null,
                                                                     crown: !!h.hdt });
  const onEngine = !!opts.tab && laneEngineOn();
  if (onEngine) wrap.textContent = ""; else wrap.innerHTML = drawn.svg;
  setSceneOf(wrap, drawn.scene);
  if (scaleStep) wrap.dataset.fmScaleStep = scaleStep;
  if (def) wrap.dataset.fmFoldDefault = def;
  if (opts.tab) {
    // MICRO-PT33 · one engine: the lanes of the tab drawn by the Matrix's
    // (washes and borders under the drawing, rails and chips pinned to the left)
    const doc = h.doc();
    const colours = new Map<string, string>();
    for (const n of doc?.nodes ?? []) {
      const c = (n.data as Record<string, unknown> | undefined)?.color;
      if (typeof c === "string" && c) colours.set(n.id, c);
    }
    // MICRO-PT36 · …and from the scene: its lanes, its boxes (no longer read from the SVG)
    const sc0 = drawn.scene;
    armLanes(wrap, { colour: (id) => colours.get(id), selectedId: h.selected(),
                     lanes: () => sc0.lanes, boxList: () => [...sc0.pal.boxes.values()] });
    armScene(wrap);
    applyView(wrap, winId);
  }
  afterDraw(body, wrap, winId, h);
}

// ── MICRO-PT10 · the canvas of the tab: its view (pan, zoom), its pins ─────

/** the key of a step's pins: its scale, or «all» (a graph with no scale) */
export function pinStep(scaleStep: string | null | undefined): string { return scaleStep || "all"; }

interface FmView { k: number; x: number; y: number }
const viewOf = new Map<string, FmView>();
/** the view of a window's tab (k: the zoom, x / y: the pan in px) */
export function fmView(winId: string): FmView { return { ...(viewOf.get(winId) ?? { k: 1, x: 0, y: 0 }) }; }
export function setFmView(winId: string, v: Partial<FmView>): void {
  const cur = viewOf.get(winId) ?? { k: 1, x: 0, y: 0 };
  // MICRO-PT33 · the Matrix's bounds of the zoom (`Viewport.zoomAt`)
  const k = Math.max(ENGINE_MIN_K, Math.min(ENGINE_MAX_K, v.k ?? cur.k));
  viewOf.set(winId, { k, x: v.x ?? cur.x, y: v.y ?? cur.y });
  for (const w of document.querySelectorAll<HTMLElement>(`.fm-canvas[data-fm-win="${CSS.escape(winId)}"]`)) applyView(w, winId);
}
function applyView(wrap: HTMLElement, winId: string): void {
  wrap.dataset.fmWin = winId;
  const svg = wrap.querySelector<SVGSVGElement>("svg.fm-svg");
  // MICRO-PT37 · a drawing on the engine has no SVG: its scene alone
  if (!svg && !fmSceneOf(wrap)) return;
  const v = viewOf.get(winId) ?? { k: 1, x: 0, y: 0 };
  if (svg) {
    svg.style.transformOrigin = "0 0";
    svg.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.k})`;
  }
  // MICRO-PT33 · the zoom of the view, under its own name: `data-fm-zoom` names
  // the windows drawing steps (`stepWindows`), and «1.000» was read as one
  wrap.dataset.fmViewK = v.k.toFixed(3);
  // MICRO-PT33 · the lanes follow, drawn by the Matrix's engine
  if (wrap.classList.contains("fm-engine")) paintLanes(wrap, v);
  // MICRO-PT36 · and the scene, on its canvas, with the same view
  paintScene(wrap, v);
}

// ── MICRO-PT36 · the scene of a drawing: its canvas, its picks ─────────────

type SceneWrap = HTMLElement & { __fmScene?: PalScene; __fmLive?: PalLive;
  __fmLanesAt?: (x: number, y: number) => { lane: string; name: string; top: number; bottom: number; view: "landscape" | "palimpsest" } | null };
function setSceneOf(wrap: HTMLElement, s: PalScene): void {
  const w = wrap as SceneWrap;
  w.__fmScene = s;
  w.__fmLive = {};
  wrap.dataset.fmScene = String(s.pal.hits.length);
  // PT35's drop on a lane: the lane under a page point, from the scene
  w.__fmLanesAt = (x, y) => {
    const p = worldAt(wrap, x, y);
    if (!p) return null;
    const k = viewK(wrap);
    for (const l of s.lanes) {
      if (p.y < l.y || p.y >= l.y + l.height) continue;
      const o = originOf(wrap);
      return { lane: l.id === "\u0000none" ? "" : l.id, name: l.label, top: o.y + l.y * k, bottom: o.y + (l.y + l.height) * k,
               view: s.pal.lm ? "landscape" : "palimpsest" };
    }
    return null;
  };
}
/** the scene drawn in `wrap` (null: none) */
export function fmSceneOf(wrap: Element | null): PalScene | null { return (wrap as SceneWrap | null)?.__fmScene ?? null; }
/** MICRO-PT37 · another view drawn as a scene (the Landscape Matrix): its
 *  scene on `wrap`, painted on the engine's canvas, its tooltips from it */
export function setEngineScene(wrap: HTMLElement, s: PalScene, paint = true): void { setSceneOf(wrap, s); if (paint) armScene(wrap); }
/** MICRO-PT37 · what the scene drawn in `wrap` has under a page point (null: no scene) */
export function fmPickIn(wrap: HTMLElement, x: number, y: number): PalPick | null { return fmSceneOf(wrap) ? pickAt(wrap, x, y) : null; }
/** the canvas of the scene, between the lanes' washes and the (transparent) SVG */
function armScene(wrap: HTMLElement): void {
  if (typeof document === "undefined") return;
  wrap.classList.add("fm-on-scene");
  armTips(wrap);
  if (wrap.querySelector(":scope > canvas.fm-scene-cv")) return;
  const cv = document.createElement("canvas");
  cv.className = "fm-scene-cv";
  cv.setAttribute("aria-hidden", "true");
  const back = wrap.querySelector(":scope > canvas.fm-lanes-back");
  if (back) back.after(cv); else wrap.prepend(cv);
}
/** MICRO-PT37 · the tooltip and the cursor from the scene (the SVG's `<title>`s
 *  and `cursor: pointer` of before): what is under the pointer says its words */
const tipsArmed = new WeakSet<HTMLElement>();
function armTips(wrap: HTMLElement): void {
  if (tipsArmed.has(wrap)) return;
  tipsArmed.add(wrap);
  let last = "";
  wrap.addEventListener("pointermove", (ev) => {
    if (ev.buttons) return;
    const p = pickAt(wrap, ev.clientX, ev.clientY);
    const s = fmSceneOf(wrap);
    const tip = (p?.fold ? host?.t("fm.bubble.close") : p?.top?.tip) ?? "";
    const words = tip || (p?.rel && s ? s.pal.curves.get(p.rel)?.tip ?? "" : "");
    if (words !== last) { last = words; if (words) wrap.title = words; else wrap.removeAttribute("title"); }
    const hand = !!(p?.top || p?.rel);
    if (hand !== wrap.classList.contains("fm-on-hit")) wrap.classList.toggle("fm-on-hit", hand);
  });
  wrap.addEventListener("pointerleave", () => { last = ""; wrap.removeAttribute("title"); wrap.classList.remove("fm-on-hit"); });
}
/** one paint per frame: a pan sends many views between two frames, only the
 *  last one is painted (the view is read again when the frame comes) */
const scenePending = new Set<HTMLElement>();
function paintScene(wrap: HTMLElement, _v?: FmView): void {
  if (!wrap.querySelector(":scope > canvas.fm-scene-cv") || !fmSceneOf(wrap)) return;
  if (typeof requestAnimationFrame === "undefined") { paintSceneNow(wrap); return; }
  if (scenePending.has(wrap)) return;
  scenePending.add(wrap);
  requestAnimationFrame(() => { scenePending.delete(wrap); if (wrap.isConnected) paintSceneNow(wrap); });
}
function paintSceneNow(wrap: HTMLElement): void {
  const cv = wrap.querySelector<HTMLCanvasElement>(":scope > canvas.fm-scene-cv");
  const s = fmSceneOf(wrap);
  if (!cv || !s) return;
  const id = wrap.dataset.fmWin;
  const how = paintPalimpsest(cv, wrap, s, id ? fmView(id) : { k: 1, x: 0, y: 0 }, (wrap as SceneWrap).__fmLive ?? {});
  paintHandles(wrap);
  // MICRO-PT37 · a zoom shown scaled: painted crisp again once it holds
  if (how === "scaled" || how === "zoom") {
    const w = wrap as SceneWrap & { __fmSettle?: ReturnType<typeof setTimeout> };
    if (w.__fmSettle) clearTimeout(w.__fmSettle);
    w.__fmSettle = setTimeout(() => { w.__fmSettle = undefined; if (wrap.isConnected) paintScene(wrap); }, 140);
  }
}
/** the drawing's origin on the page and its zoom: the view on the tab, the
 *  SVG's place in the panel (no view there: the drawing scrolls) */
function originOf(wrap: HTMLElement): { x: number; y: number } {
  const id = wrap.dataset.fmWin;
  if (wrap.classList.contains("fm-canvas") && id) {
    const r = wrap.getBoundingClientRect(), v = fmView(id);
    return { x: r.left + wrap.clientLeft + v.x, y: r.top + wrap.clientTop + v.y };
  }
  const r = wrap.querySelector("svg.fm-svg")?.getBoundingClientRect();
  return { x: r?.left ?? 0, y: r?.top ?? 0 };
}
function viewK(wrap: HTMLElement): number {
  const id = wrap.dataset.fmWin;
  if (wrap.classList.contains("fm-canvas") && id) return fmView(id).k;
  const svg = wrap.querySelector<SVGSVGElement>("svg.fm-svg");
  const W = Number(svg?.getAttribute("width")) || 1;
  return (svg ? svg.getBoundingClientRect().width / W : 1) || 1;
}
/** the world point of the scene under a page point */
function worldAt(wrap: HTMLElement, x: number, y: number): { x: number; y: number } | null {
  if (!fmSceneOf(wrap)) return null;
  const o = originOf(wrap), k = viewK(wrap);
  return { x: (x - o.x) / k, y: (y - o.y) / k };
}
/** what of the scene is under a page point (the renderer's hit test) */
function pickAt(wrap: HTMLElement, x: number, y: number): PalPick | null {
  const s = fmSceneOf(wrap);
  const p = worldAt(wrap, x, y);
  if (!s || !p) return null;
  return palPick(s, p.x, p.y, 1);
}
/** a world point of the scene on the page */
function pageOf(wrap: HTMLElement, x: number, y: number): { x: number; y: number } {
  const o = originOf(wrap), k = viewK(wrap);
  return { x: o.x + x * k, y: o.y + y * k };
}
/** the hits of the scene on the page (screen centres): probes and the lasso */
function screenOf(wrap: HTMLElement, h: PalHit): { x: number; y: number } {
  const o = originOf(wrap), k = viewK(wrap), c = hitCentre(h);
  return { x: o.x + c.x * k, y: o.y + c.y * k };
}
/** MICRO-PT36 · the geometry of a Palimpsest drawing, for the probes and the
 *  checks (what `matrixGeom()` is for the Matrix): its lanes, its works and
 *  members in world units and on the page, its edges, the view.
 *  MICRO-PT37 · the checks read the drawing HERE, no longer from the SVG's
 *  attributes (the SVG is out of the page on the engine): every hit with its
 *  `facts` (the `data-fm-*` of before), its `tip` (the `<title>`), the works
 *  it is drawn inside (`within`); the curves with theirs; the gesture's live
 *  state (`drop`, `dragging`, `edge`). `winId` a window, or a CSS scope
 *  (".pt-layer", ".tile-fmbody") — the first drawing in sight under it. */
type GeomHit = { kind: string; id: string; fu: string | null; holder: string | null; box: string | null; appearance: boolean;
                 x: number; y: number; w: number; h: number; r: number | null; sx: number; sy: number; label: string | null;
                 /** the page point of a circle's rim (top) or of a brace's head row, and of its «−» */
                 grab: { x: number; y: number }; fold: { x: number; y: number } | null;
                 /** a circle's name row under it (its middle, on the page) */
                 name: { x: number; y: number } | null;
                 /** the page rect of its circle or box */
                 page: { x: number; y: number; w: number; h: number };
                 tip: string | null; facts: Record<string, unknown>; within: string[] };
export type FmGeom = {
  win: string | null; view: FmView | null; width: number; height: number; svg: boolean;
  wrap: { scaleStep: string | null; foldDefault: string | null; pinStep: string | null; engine: boolean };
  lanes: Array<{ id: string; name: string; y: number; h: number; kind: string | null; start: string | null; end: string | null }>;
  hits: GeomHit[];
  boxes: Array<{ key: string; id: string; lane: string; x: number; y: number; w: number; h: number; pinned: boolean }>;
  nodes: number; braces: number; edges: Array<{ id: string; type: string; source: string; target: string }>;
  curves: Array<{ id: string; tip: string | null; facts: Record<string, unknown> }>;
  live: { drop: { unit: string; ok: boolean } | null; dragging: string | null; edge: { lane: string; side: string } | null; moving: string[] };
  lm: PalScene["pal"]["lm"] | null;
};
function geomOf(wrap: HTMLElement): FmGeom | null {
  const s = fmSceneOf(wrap);
  if (!s) return null;
  const id = wrap.dataset.fmWin ?? null;
  const k = viewK(wrap);
  // the works a hit is drawn inside: its holder, its holder's… (the SVG's nesting)
  const byKey = new Map<string, PalHit>();
  for (const h of s.pal.hits) if (h.kind === "bubble" || h.kind === "brace" || h.kind === "sub") byKey.set(`${h.box}|${h.id}`, h);
  // (a sub-circle inside a sub-circle: its `parent`, then the bubble that holds them)
  const up = (h: PalHit): string | null => (typeof h.facts?.parent === "string" ? h.facts.parent : h.kind === "inst" ? h.fu ?? h.holder : h.holder);
  const within = (h: PalHit): string[] => {
    const out: string[] = [];
    let cur: string | null = up(h);
    while (cur && !out.includes(cur)) { out.push(cur); const nx = byKey.get(`${h.box}|${cur}`); cur = nx ? up(nx) : null; }
    return out;
  };
  const live = (wrap as SceneWrap).__fmLive ?? {};
  return {
    win: id, view: id && wrap.classList.contains("fm-canvas") ? fmView(id) : null, width: s.pal.width, height: s.pal.height,
    svg: !!wrap.querySelector(":scope > svg.fm-svg"),
    wrap: { scaleStep: wrap.dataset.fmScaleStep ?? null, foldDefault: wrap.dataset.fmFoldDefault ?? null, pinStep: wrap.dataset.fmPinStep ?? null,
            engine: wrap.classList.contains("fm-engine") },
    lanes: s.lanes.map((l) => ({ id: l.id, name: l.label, y: l.y, h: l.height, kind: l.horizon ?? null, start: l.start ?? null, end: l.end ?? null })),
    hits: s.pal.hits.map((h) => { const c = screenOf(wrap, h); const o = pageOf(wrap, h.x, h.y);
      return { kind: h.kind, id: h.id, fu: h.fu ?? null, holder: h.holder, box: h.box,
      appearance: h.appearance, x: h.x, y: h.y, w: h.w, h: h.h, r: h.r ?? null, sx: c.x, sy: c.y, label: h.label ?? null,
      grab: pageOf(wrap, h.cx != null ? h.cx! : h.x + h.w * 0.5, h.cy != null ? h.cy! - (h.r ?? 0) * 0.8 : h.y + (h.head ?? 10) * 0.45),
      fold: h.fold ? pageOf(wrap, h.fold.x + h.fold.w / 2, h.fold.y + h.fold.h * 0.6) : null,
      name: h.name ? pageOf(wrap, h.name.x + h.name.w / 2, h.name.y + h.name.h / 2) : null,
      page: h.cx != null && h.r != null ? { x: o.x + (h.cx - h.r - h.x) * k, y: o.y + (h.cy! - h.r - h.y) * k, w: 2 * h.r * k, h: 2 * h.r * k }
                                         : { x: o.x, y: o.y, w: h.w * k, h: h.h * k },
      tip: h.tip ?? null, facts: { ...(h.facts ?? {}) }, within: within(h) }; }),
    boxes: [...s.pal.boxes.values()].map((b) => ({ key: b.key, id: b.id, lane: b.lane, x: b.x, y: b.y, w: b.w, h: b.h, pinned: b.pinned })),
    nodes: s.nodes.length, braces: s.functional?.braces.length ?? 0,
    edges: s.edges.map((e) => ({ id: String(e.edge.id ?? ""), type: String(e.edge.edge_type ?? ""), source: e.source, target: e.target })),
    curves: [...s.pal.curves].map(([cid, g]) => ({ id: cid, tip: g.tip ?? null, facts: { ...(g.facts ?? {}) } })),
    live: { drop: live.drop ?? null, dragging: live.dragging ?? null, edge: live.edge ?? null, moving: [...(live.moving?.keys() ?? [])] },
    lm: s.pal.lm ?? null,
  };
}
/** MICRO-PT37 · the selection drawn in a scene (selected first, else a work
 *  holding it), the one nearest `near`, as a page rect (null: none drawn) */
export function fmSelectedRect(wrap: HTMLElement, near?: { x: number; y: number }): { x: number; y: number; w: number; h: number; col: string | null } | null {
  const g = fmSceneOf(wrap) ? geomOf(wrap) : null;
  if (!g) return null;
  const sel = g.hits.filter((h) => h.facts.selected === true);
  const pool = sel.length ? sel : g.hits.filter((h) => h.facts.holdsSel === true);
  if (!pool.length) return null;
  const c = (h: GeomHit) => ({ x: h.page.x + h.page.w / 2, y: h.page.y + h.page.h / 2 });
  const at = near ?? { x: 0, y: 0 };
  const best = pool.sort((p, q) => Math.hypot(c(p).x - at.x, c(p).y - at.y) - Math.hypot(c(q).x - at.x, c(q).y - at.y))[0];
  return { ...best.page, col: typeof best.facts.colour === "string" ? best.facts.colour : null };
}
/** MICRO-PT37 · the selection of a drawing on the engine brought in sight
 *  (the SVG's `scrollIntoView` of before): the view pans only when it is out */
export function fmRevealIn(wrap: HTMLElement): boolean {
  const id = wrap.dataset.fmWin;
  if (!id || !wrap.classList.contains("fm-canvas")) return false;
  const b = wrap.getBoundingClientRect();
  const r = fmSelectedRect(wrap, { x: b.left + b.width / 2, y: b.top + b.height / 2 });
  if (!r) return false;
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  if (cx >= b.left && cx <= b.right && cy >= b.top && cy <= b.bottom) return true;
  const v = fmView(id);
  setFmView(id, { x: v.x + (b.left + b.width / 2 - cx), y: v.y + (b.top + b.height / 2 - cy) });
  return true;
}
/** the drawings with a scene in sight under a scope (a CSS selector), or of a window */
function sceneWraps(where?: string, lm = false): HTMLElement[] {
  const scoped = !!where && /^[.[#:]/.test(where);
  const sel = scoped ? `${where} .fm-scroll` : ".fm-on-scene, .fm-scroll";
  const all = [...new Set(document.querySelectorAll<HTMLElement>(sel))]
    .filter((w) => { const s = fmSceneOf(w); return !!s && !!s.pal.lm === lm && w.offsetWidth > 0; });
  return where && !scoped ? all.filter((w) => w.dataset.fmWin === where) : all;
}
export function fmGeom(winId?: string): FmGeom | null {
  const wrap = sceneWraps(winId)[0] ?? null;
  return wrap ? geomOf(wrap) : null;
}
/** MICRO-PT37 · every Palimpsest drawing in sight under a scope */
export function fmGeomAll(scope?: string): FmGeom[] {
  return sceneWraps(scope).map(geomOf).filter((g): g is FmGeom => !!g);
}
/** MICRO-PT37 · the hits of the drawings under a scope that answer a query —
 *  `kind` "unit" (a bubble or braces: the SVG's `[data-fm-unit]`), "bubble",
 *  "brace", "sub", "inst"; `id`; `fu` (an instance's work); `in` (drawn inside
 *  that work); `facts` (each key equal; `true` = set and not false/empty) */
export function fmFind(q: { scope?: string; kind?: string; id?: string; fu?: string; in?: string; facts?: Record<string, unknown>; lm?: boolean } = {}): GeomHit[] {
  const out: GeomHit[] = [];
  for (const w of sceneWraps(q.scope, !!q.lm)) {
    const g = geomOf(w);
    if (!g) continue;
    for (const h of g.hits) {
      if (q.kind && !(q.kind === "unit" ? h.kind === "bubble" || h.kind === "brace" : h.kind === q.kind)) continue;
      if (q.id != null && h.id !== q.id) continue;
      if (q.fu != null && h.fu !== q.fu) continue;
      if (q.in != null && !h.within.includes(q.in)) continue;
      if (q.facts && !Object.entries(q.facts).every(([k, v]) => {
        const f = h.facts[k];
        return v === true ? f != null && f !== false && f !== "" && f !== 0 : f === v;
      })) continue;
      out.push(h);
    }
  }
  return out;
}
/** MICRO-PT37 · the geometry of a Landscape Matrix on the engine (the scope a
 *  CSS selector or its key `lm:<win>` / `lmz:<win>`): lanes, columns, rows
 *  (identities and UT, with what their SVG groups said), chains, view */
export function lmGeom(where?: string): null | (FmGeom & { rows: GeomHit[]; columns: NonNullable<PalScene["pal"]["lm"]>["columns"];
  chains: NonNullable<PalScene["pal"]["lm"]>["chains"]; after: NonNullable<PalScene["pal"]["lm"]>["after"] }) {
  const wrap = sceneWraps(where, true)[0] ?? null;
  const g = wrap ? geomOf(wrap) : null;
  if (!g || !g.lm) return null;
  return { ...g, rows: g.hits.filter((h) => h.kind === "row"), columns: g.lm.columns, chains: g.lm.chains, after: g.lm.after };
}
/** MICRO-PT36 · what the scene has under a page point (probes) */
export function fmPickAt(x: number, y: number): null | { top: string | null; kind: string | null; unit: string | null; head: string | null; fold: string | null; rel: string | null } {
  const el = document.elementFromPoint(x, y);
  const wrap = el?.closest<HTMLElement>(".fm-scroll");
  const p = wrap ? pickAt(wrap, x, y) : null;
  if (!p) return null;
  return { top: p.top?.id ?? null, kind: p.top?.kind ?? null, unit: p.unit?.id ?? null, head: p.head?.id ?? null, fold: p.fold, rel: p.rel };
}
/** «Fit»: the whole drawing in the panel (never enlarged past 1) */
export function fmFit(winId: string): void {
  const wrap = document.querySelector<HTMLElement>(`.fm-canvas[data-fm-win="${CSS.escape(winId)}"]`);
  const svg = wrap?.querySelector<SVGSVGElement>("svg.fm-svg");
  // MICRO-PT37 · the drawing's size from its scene (no SVG on the engine)
  const sc = fmSceneOf(wrap ?? null);
  if (!wrap || (!svg && !sc)) { viewOf.delete(winId); return; }
  const W = (sc ? sc.pal.width : Number(svg!.getAttribute("width"))) || 1, H = (sc ? sc.pal.height : Number(svg!.getAttribute("height"))) || 1;
  // MICRO-PT33 · «Fit» as the Matrix's (`Viewport.fit`: centred, 40 px of margin, at most ×2)
  setFmView(winId, fitView(W, H, wrap.clientWidth, wrap.clientHeight));
}

/** MICRO-PT33 · another SVG view on the same engine (the Landscape Matrix):
 *  its canvas `wrap` keyed `key`, with the pan, the zoom and «Fit» of this
 *  tab (the Matrix's), and its lanes drawn by the Matrix's renderer */
export function armEngineView(wrap: HTMLElement, key: string, lanes: Parameters<typeof armLanes>[1] = {}): void {
  wrap.classList.add("fm-canvas");
  wrap.dataset.fmWin = key;
  armLanes(wrap, lanes);
  armView(wrap, key);
  applyView(wrap, key);
}
/** a pan just ended: the click that follows it is not a choice */
export function fmPanJustEnded(): boolean { return dragJustEnded; }

/** Space held: the drag on the empty pans (as in the Matrix) */
let spaceDown = false;
if (typeof window !== "undefined") {
  window.addEventListener("keydown", (e) => { if (e.code === "Space") spaceDown = true; }, true);
  window.addEventListener("keyup", (e) => { if (e.code === "Space") spaceDown = false; }, true);
  window.addEventListener("blur", () => { spaceDown = false; });
}

/** pan and zoom on a tab's canvas (wheel, pinch, Space + drag, middle button) */
function armView(wrap: HTMLElement, winId: string): void {
  const isPad = trackpadClassifier();
  wrap.addEventListener("wheel", (e) => {
    e.preventDefault();
    const r = wrap.getBoundingClientRect();
    const v = fmView(winId);
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? r.height : 1;
    const zoomAt = (f: number) => {
      const k = Math.max(ENGINE_MIN_K, Math.min(ENGINE_MAX_K, v.k * f));
      const px = e.clientX - r.left, py = e.clientY - r.top;
      setFmView(winId, { k, x: px - (px - v.x) * (k / v.k), y: py - (py - v.y) * (k / v.k) });
    };
    if (e.ctrlKey) zoomAt(Math.exp(-e.deltaY * unit * 0.01));
    else if (isPad(e)) setFmView(winId, { x: v.x - e.deltaX * unit, y: v.y - e.deltaY * unit });
    else zoomAt(Math.exp(-e.deltaY * unit * 0.0016));
  }, { passive: false });
  let gs = 1;
  wrap.addEventListener("gesturestart", (e) => { e.preventDefault(); gs = 1; });
  wrap.addEventListener("gesturechange", (e) => {
    e.preventDefault();
    if (fingers.size >= 2) return;   // MICRO-PT112 · the fingers' pinch is zoomed below (WebKit sends both)
    const g = e as Event & { scale?: number; clientX?: number; clientY?: number };
    const sc = typeof g.scale === "number" && g.scale > 0 ? g.scale : 1;
    const r = wrap.getBoundingClientRect();
    const v = fmView(winId);
    const k = Math.max(ENGINE_MIN_K, Math.min(ENGINE_MAX_K, v.k * (sc / gs)));
    const px = (g.clientX ?? r.left + r.width / 2) - r.left, py = (g.clientY ?? r.top + r.height / 2) - r.top;
    setFmView(winId, { k, x: px - (px - v.x) * (k / v.k), y: py - (py - v.y) * (k / v.k) });
    gs = sc;
  });
  // MICRO-PT112 · the fingers, as on the graph's canvas: one finger on the
  // empty drawing moves the view, two move it anywhere and the pinch zooms
  // between them (a press on a circle, a brace, a handle stays the drawing's)
  const fingers = new Map<number, { x: number; y: number }>();
  let prev: [{ x: number; y: number }, { x: number; y: number }] | null = null;
  let slid = false;
  const pairNow = (): [{ x: number; y: number }, { x: number; y: number }] | null => {
    const v = [...fingers.values()];
    return v.length >= 2 ? [v[0], v[1]] : null;
  };
  wrap.addEventListener("pointerdown", (ev) => {
    if (ev.pointerType !== "touch") return;
    fingers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (fingers.size === 1 && pickAt(wrap, ev.clientX, ev.clientY)?.top) { fingers.delete(ev.pointerId); return; }
    ev.preventDefault();
    ev.stopImmediatePropagation();
    try { wrap.setPointerCapture(ev.pointerId); } catch { /* a pointer already gone */ }
    if (fingers.size === 1) slid = false;
    prev = pairNow();
  }, true);
  wrap.addEventListener("pointermove", (ev) => {
    const was = fingers.get(ev.pointerId);
    if (ev.pointerType !== "touch" || !was) return;
    ev.stopImmediatePropagation();
    fingers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    slid = true;
    const v = fmView(winId);
    const now = pairNow();
    if (now && prev) {
      const r = wrap.getBoundingClientRect();
      const m0 = { x: (prev[0].x + prev[1].x) / 2, y: (prev[0].y + prev[1].y) / 2 };
      const m1 = { x: (now[0].x + now[1].x) / 2, y: (now[0].y + now[1].y) / 2 };
      const d0 = Math.hypot(prev[0].x - prev[1].x, prev[0].y - prev[1].y), d1 = Math.hypot(now[0].x - now[1].x, now[0].y - now[1].y);
      const k = d0 > 1 && d1 > 1 ? Math.max(ENGINE_MIN_K, Math.min(ENGINE_MAX_K, v.k * (d1 / d0))) : v.k;
      const px = m1.x - r.left, py = m1.y - r.top;
      const x = v.x + m1.x - m0.x, y = v.y + m1.y - m0.y;
      setFmView(winId, { k, x: px - (px - x) * (k / v.k), y: py - (py - y) * (k / v.k) });
      prev = now;
    } else if (fingers.size === 1) {
      setFmView(winId, { x: v.x + ev.clientX - was.x, y: v.y + ev.clientY - was.y });
      prev = null;
    }
  }, true);
  const lift = (ev: PointerEvent): void => {
    if (!fingers.delete(ev.pointerId)) return;
    ev.stopImmediatePropagation();
    prev = pairNow();
    if (!fingers.size && slid) { dragJustEnded = true; setTimeout(() => { dragJustEnded = false; }, 0); }
  };
  wrap.addEventListener("pointerup", lift, true);
  wrap.addEventListener("pointercancel", lift, true);
  wrap.addEventListener("pointerdown", (ev) => {
    const pan = ev.button === 1 || (ev.button === 0 && spaceDown);
    if (!pan) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    const x0 = ev.clientX, y0 = ev.clientY;
    const v0 = fmView(winId);
    wrap.classList.add("fm-panning");
    const move = (e: PointerEvent) => setFmView(winId, { x: v0.x + e.clientX - x0, y: v0.y + e.clientY - y0 });
    const up = () => {
      wrap.classList.remove("fm-panning");
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      if (Math.hypot(v0.x - fmView(winId).x, v0.y - fmView(winId).y) > 2) { dragJustEnded = true; setTimeout(() => { dragJustEnded = false; }, 0); }
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
  }, true);
}

/** MICRO-PT4 · the legend of the pattern: the panel's fold, the tab's section
 *  of the window's legend panel (`main.ts::syncLegend`) */
export function fmLegendSection(t: FmHost["t"]): HTMLElement {
  const legend = document.createElement("div");
  legend.className = "fm-legend";
  const sw = (ev: Evidence) => `<span class="fm-sw" style="border-color:${evidenceColour(ev)}${ev === "symbol" ? ";border-style:dotted" : ""}"></span>`;
  legend.innerHTML = (["stratigraphic", "documentary", "reconstructive", "symbol"] as Evidence[])
    .map((ev) => `<span class="fm-legend-item" data-fm-legend="${ev}">${sw(ev)}${esc(t(`fm.ev.${ev}`))}</span>`).join("") +
    // MICRO-PT1 · the bubble: closed, empty (content not known), the type
    `<span class="fm-legend-item" data-fm-legend="bubble"><span class="fm-sw-bubble"></span>${esc(t("fm.legend.bubble"))}</span>` +
    `<span class="fm-legend-item" data-fm-legend="empty"><span class="fm-sw-bubble fm-sw-empty"></span>${esc(t("fm.legend.empty"))}</span>` +
    `<span class="fm-legend-item" data-fm-legend="type"><span class="fm-sw-bubble fm-sw-type"></span>${esc(t("fm.legend.type"))}</span>` +
    `<span class="fm-legend-item">${esc(t("fm.legend.instance"))}</span>` +
    `<span class="fm-legend-item" data-fm-legend="appearance">${esc(t("fm.legend.appearance"))}</span>` +
    // MICRO-PT6 · the relations between patterns and the proposed life
    (["derived", "declared", "consolidated", "conflict"] as const).map((k) =>
      `<span class="fm-legend-item" data-fm-legend="rel-${k}"><svg class="fm-sw-rel" width="26" height="8"><line class="fm-rel-line fm-rel-sw-${k}" x1="1" y1="4" x2="25" y2="4"/></svg>${esc(t(`fm.legend.rel.${k}`))}</span>`).join("") +
    `<span class="fm-legend-item" data-fm-legend="rel-succession"><svg class="fm-sw-rel" width="26" height="8"><line class="fm-chainline" x1="1" y1="4" x2="25" y2="4"/></svg>${esc(t("fm.legend.rel.succession"))}</span>` +
    `<span class="fm-legend-item" data-fm-legend="rel-order"><svg class="fm-sw-rel" width="14" height="16"><line class="fm-rel-line" x1="7" y1="1" x2="7" y2="11"/><polygon class="fm-rel-head" points="7,15 3.5,8 10.5,8"/></svg>${esc(t("pt20.legend.order"))}</span>` +
    `<span class="fm-legend-item" data-fm-legend="rel-comparison"><svg class="fm-sw-rel" width="26" height="8"><line class="fm-rel-line fm-rel-sw-comparison" x1="1" y1="4" x2="25" y2="4"/></svg>${esc(t("pt8.legend.comparison"))}</span>` +
    `<span class="fm-legend-item" data-fm-legend="proposed"><span class="fm-sw-proposed"></span>${esc(t("fm.legend.proposed"))}</span>` +
    // MICRO-PT10 · the status of the representation
    (["declared", "derived", "none"] as const).map((k) =>
      `<span class="fm-legend-item" data-fm-legend="rep-${k}"><svg class="fm-sw-rep" width="14" height="14">${repStatusSign(k, 7, 7, "#6a6a6a")}</svg>${esc(t(`pt10.legend.rep.${k}`))}</span>`).join("");
  return legend;
}

/** MICRO-PT4 · the node types the tab Pattern draws: its members' types (the
 *  answer's; null before an answer). The patterns themselves are always drawn. */
export function fmMemberTypes(): Set<string> | null {
  const a = state.answer;
  if (!a) return null;
  const out = new Set<string>();
  for (const u of a.units) for (const m of u.members) if (m.type) out.add(m.type);
  return out;
}

/** the drawing in place: its animation, its gestures */
function afterDraw(body: HTMLElement, wrap: HTMLElement, winId: string, h: FmHost): void {
  playStep(body, winId);
  // MICRO-PT10 · no text selected by a drag: the press on the drawing is not
  // the start of a selection (the names are copied from the Inspector)
  wrap.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0 && ev.button !== 1) return;
    if ((ev.target as Element).closest("input, select, textarea, button, a, [contenteditable]")) return;
    ev.preventDefault();
    body.focus({ preventScroll: true });
  });
  if (wrap.classList.contains("fm-canvas")) armView(wrap, winId);
  // MICRO-PT36 · every gesture below asks the SCENE what is under the pointer
  // (`pickAt`: the renderer's hit test on the scene's geometry), never the
  // element of the SVG the event landed on
  // MICRO-MF05 · the jar: an instance dragged from its brace to another one
  // moves the membership, Alt (⌥) held at the release copies it
  // MICRO-PT38 · the maniglia of a work: armed FIRST (capture), so a press on
  // the bullet is a link and never the drag of the circle under it
  if (h.link && wrap.classList.contains("fm-canvas")) armWorkHandle(wrap, h);
  if (h.jar) armInstanceDrag(wrap, h);
  // MICRO-PT5 p.3 · a circle dropped on another one: the pattern inside it
  // MICRO-PT6 · …dragged out of its pattern, out of it
  if (h.create) armBubbleDrag(wrap, h);
  // MICRO-PT6 · the lasso on the empty, the right click on a pattern
  if (h.create) armLasso(wrap, h);
  if (h.create?.menu) {
    const cr = h.create;
    wrap.addEventListener("contextmenu", (ev) => {
      const p = pickAt(wrap, ev.clientX, ev.clientY);
      if (!p?.top || p.top.kind === "inst") return;
      const sub = p.top.kind === "sub" ? p.top : null;
      const id = sub?.id ?? p.unit?.id;
      if (!id) return;
      ev.preventDefault();
      ev.stopPropagation();
      // open braces (not a circle, not a circle inside a circle)
      const open = !sub && p.unit?.kind === "brace";
      cr.menu!(id, ev.clientX, ev.clientY, () => { fmToggleFold(winId, id); h.changed(); }, open);
    });
  }
  wrap.addEventListener("click", (ev) => {
    if (dragJustEnded) { dragJustEnded = false; return; }
    if ((ev.target as Element).closest("input, select, textarea, button, a")) return;
    const p = pickAt(wrap, ev.clientX, ev.clientY);
    const top = p?.top ?? null;
    if (!p || !top) return;
    // MICRO-PT5 · ⇧ / ⌘ click: a pattern (or a member) in or out of the
    // multiple selection, which «Group into a pattern…» reads
    if ((ev.shiftKey || ev.metaKey || ev.ctrlKey) && h.create) {
      const hit = top.kind === "sub" || top.kind === "inst" ? top.id : p.unit?.id;
      if (hit) { h.create.toggle(hit); return; }
    }
    // MICRO-PT1 · a circle inside a bubble: its sub-pattern, selected
    if (top.kind === "sub") { h.select(top.id); return; }
    // MICRO-PT6 (E.D., 7 Dec 2026: «non li possiamo considerare come dei nodi?»)
    // · a circle behaves as a unit: a click SELECTS it; it opens with a double
    // click or «Open / Close» of its menu (the «−» of the braces still closes)
    if (top.kind === "bubble") {
      const id = top.id;
      // the selection redraws the circle, so the native dblclick never comes:
      // two clicks on the same circle within DOUBLE_MS open it
      const now = performance.now();
      if (lastDisc && lastDisc.id === id && now - lastDisc.t < DOUBLE_MS) {
        lastDisc = null;
        fmToggleFold(winId, id);
        h.changed();
        return;
      }
      lastDisc = { id, t: now };
      h.select(id);
      return;
    }
    if (p.fold) {
      fmToggleFold(winId, p.fold);
      h.changed();
      return;
    }
    if (top.kind === "inst") { h.select(top.id); return; }
    if (p.unit) h.select(p.unit.id);
  });
  wrap.addEventListener("dblclick", (ev) => {
    const p = pickAt(wrap, ev.clientX, ev.clientY);
    if (!p?.unit || p.top?.kind === "inst") return;
    // MICRO-PT6 · a circle opens by two clicks in time (the click handler)
    if (p.top?.kind === "bubble" || p.top?.kind === "sub") return;
    fmToggleFold(winId, p.unit.id);
    h.changed();
  });
}

// ── MICRO-PT38 · the maniglia of a work ─────────────────────────────────────
//
// E.D., 11 Dec 2026: «per TempluMare work node mi aspetterei la possibilità di
// collegare dei nuovi nodi con la maniglia laterale come per le US». The
// bullet of the Matrix (`renderer.ts`, «connect handles»: a disc of the canvas
// colours on a node's right edge) on the right of a work's drawing: its
// circle (a closed work, a sub-work when selected) or its braces' head row.
// Shown on the work under the pointer and on the selected one; drawn on a
// canvas of its own over the scene (the scene's cached layer is not repainted
// for a hover), in the scene's coordinates, hit by the same geometry.

interface HandleState { hover: string | null; link: { from: string; x0: number; y0: number; x: number; y: number; target: string | null; ok: boolean } | null }
const handleOf = new WeakMap<HTMLElement, HandleState>();
/** the bullet's radius on the screen (px): as the Matrix's active one */
const HANDLE_R = 5.5;
/** the world anchor of a work's maniglia: the right of its circle, or of its
 *  braces' head row */
function workAnchor(h: PalHit): { x: number; y: number } | null {
  if ((h.kind === "bubble" || h.kind === "sub") && h.cx != null && h.cy != null) return { x: h.cx + (h.r ?? 0), y: h.cy };
  if (h.kind === "brace") return { x: h.x + h.w, y: h.y + Math.min(h.head ?? 14, h.h) / 2 };
  return null;
}
/** the works whose maniglia is shown: the hovered and the selected one (a
 *  sub-work only when it is the selected one: its circle is small) */
function shownHandles(wrap: HTMLElement): Array<{ id: string; x: number; y: number }> {
  const s = fmSceneOf(wrap);
  const st = handleOf.get(wrap);
  if (!s) return [];
  const ids = new Set<string>();
  if (st?.hover) ids.add(st.hover);
  const sel = host?.selected() ?? null;
  if (sel) ids.add(sel);
  if (st?.link) ids.add(st.link.from);
  const out: Array<{ id: string; x: number; y: number }> = [];
  const seen = new Set<string>();
  for (const h of s.pal.hits) {
    if (!ids.has(h.id) || h.kind === "inst" || h.kind === "row" || h.kind === "col") continue;
    if (h.kind === "sub" && h.id !== sel) continue;
    const a = workAnchor(h);
    const key = `${h.id}|${h.box}`;
    if (!a || seen.has(key)) continue;
    seen.add(key);
    out.push({ id: h.id, ...a });
  }
  return out;
}
/** the maniglia under a page point (its work), null: none */
function handleAt(wrap: HTMLElement, x: number, y: number): { id: string; x: number; y: number } | null {
  for (const a of shownHandles(wrap)) {
    const p = pageOf(wrap, a.x, a.y);
    if (Math.hypot(p.x - x, p.y - y) <= HANDLE_R + 3) return a;
  }
  return null;
}
function paintHandles(wrap: HTMLElement): void {
  if (typeof document === "undefined" || !handleOf.has(wrap)) return;
  let cv = wrap.querySelector<HTMLCanvasElement>(":scope > canvas.fm-handle-cv");
  if (!cv) {
    cv = document.createElement("canvas");
    cv.className = "fm-handle-cv";
    cv.setAttribute("aria-hidden", "true");
    wrap.appendChild(cv);
  }
  const W = Math.max(1, wrap.clientWidth), H = Math.max(1, wrap.clientHeight), dpr = window.devicePixelRatio || 1;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  cv.style.width = `${W}px`; cv.style.height = `${H}px`;
  const ctx = cv.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const r = wrap.getBoundingClientRect();
  const ox = r.left + wrap.clientLeft, oy = r.top + wrap.clientTop;
  const cs = getComputedStyle(wrap);
  const col = (name: string, fb: string) => cs.getPropertyValue(name).trim() || fb;
  const accent = col("--accent", "#4a7bd0"), fill = col("--bg", "#fff"), danger = col("--danger", "#c0392b");
  const st = handleOf.get(wrap)!;
  const shown = shownHandles(wrap);
  // the probes read the bullets where they are drawn (page px)
  wrap.dataset.fmHandles = shown.map((a) => { const p = pageOf(wrap, a.x, a.y); return `${a.id}@${Math.round(p.x)},${Math.round(p.y)}`; }).join(" ");
  if (st.link) {
    const L = st.link;
    ctx.strokeStyle = L.target && !L.ok ? danger : accent;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(L.x0 - ox, L.y0 - oy);
    ctx.lineTo(L.x - ox, L.y - oy);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const a of shown) {
    const p = pageOf(wrap, a.x, a.y);
    ctx.beginPath();
    ctx.arc(p.x - ox, p.y - oy, HANDLE_R, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}
/** what a release at a page point links the work to: another work, a member
 *  (an instance in braces), null: the void */
function linkTargetAt(wrap: HTMLElement, from: string, x: number, y: number): string | null {
  const p = pickAt(wrap, x, y);
  if (!p?.top) return null;
  if (p.top.kind === "inst") return p.top.id;
  const id = p.top.kind === "sub" ? p.top.id : p.unit?.id ?? null;
  return id && id !== from ? id : null;
}
function armWorkHandle(wrap: HTMLElement, h: FmHost): void {
  if (handleOf.has(wrap)) return;
  handleOf.set(wrap, { hover: null, link: null });
  wrap.addEventListener("pointermove", (ev) => {
    const st = handleOf.get(wrap)!;
    if (ev.buttons || st.link) return;
    // over the bullet the work stays the hovered one (the bullet is outside its circle)
    const onHandle = handleAt(wrap, ev.clientX, ev.clientY);
    let id = onHandle?.id ?? null;
    if (!id) {
      const p = pickAt(wrap, ev.clientX, ev.clientY);
      id = p?.top?.kind === "sub" ? p.top.id : p?.unit?.id ?? null;
    }
    wrap.classList.toggle("fm-on-handle", !!onHandle);
    if (id !== st.hover) { st.hover = id; paintHandles(wrap); }
  });
  wrap.addEventListener("pointerleave", () => {
    const st = handleOf.get(wrap)!;
    if (st.link || !st.hover) return;
    st.hover = null;
    paintHandles(wrap);
  });
  wrap.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0 || ev.shiftKey || ev.metaKey || ev.ctrlKey || ev.altKey || spaceDown) return;
    const a = handleAt(wrap, ev.clientX, ev.clientY);
    if (!a) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    const st = handleOf.get(wrap)!;
    const p0 = pageOf(wrap, a.x, a.y);
    st.link = { from: a.id, x0: p0.x, y0: p0.y, x: ev.clientX, y: ev.clientY, target: null, ok: true };
    paintHandles(wrap);
    const stop = (): void => {
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("keydown", esc, true);
      st.link = null;
      fmDropHover(null);
      paintHandles(wrap);
    };
    const move = (e: PointerEvent): void => {
      if (!st.link) return;
      st.link.x = e.clientX; st.link.y = e.clientY;
      const tg = linkTargetAt(wrap, a.id, e.clientX, e.clientY);
      st.link.target = tg;
      st.link.ok = true;
      // a work under the release is lit as a drop is (the jar's light)
      const unit = tg && fmSceneOf(wrap)?.pal.hits.some((x) => x.id === tg && x.kind !== "inst") ? tg : null;
      fmDropHover(unit);
      paintHandles(wrap);
    };
    const up = (e: PointerEvent): void => {
      const moved = Math.hypot(e.clientX - p0.x, e.clientY - p0.y) > DRAG_PX;
      const r = wrap.getBoundingClientRect();
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      const tg = inside && moved ? linkTargetAt(wrap, a.id, e.clientX, e.clientY) : null;
      const lane = inside ? (wrap as SceneWrap).__fmLanesAt?.(e.clientX, e.clientY)?.lane ?? null : null;
      stop();
      dragJustEnded = true;
      setTimeout(() => { dragJustEnded = false; }, 0);
      // a click on the bullet (no drag) opens the menu of the void, as the
      // Matrix's does; a release out of the drawing is nothing
      if (!inside && moved) return;
      h.link!(a.id, tg, e.clientX, e.clientY, lane || null);
    };
    const esc = (e: KeyboardEvent): void => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      stop();
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("keydown", esc, true);
  }, true);
}

// ── MICRO-MF05 · the jar: the braces as drop targets ─────────────────────────

/** the drawing (with a scene) under a page point, in a Functional Matrix area */
function wrapAt(clientX: number, clientY: number): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const el = document.elementFromPoint(clientX, clientY);
  const wrap = el?.closest<HTMLElement>(".tile-fmbody .fm-scroll") ?? null;
  return wrap && fmSceneOf(wrap) ? wrap : null;
}

/** The functional unit whose braces are under a point of the page (the
 *  innermost), in any Functional Matrix area; null: none. The Matrix's drag
 *  asks it at every move and at the release. */
export function fmDropTargetAt(clientX: number, clientY: number): string | null {
  // MICRO-PT36 · the scene's hit test: the innermost work under the point (a
  // circle, or braces); the lines of the relations and of the chain never take
  // a drop — the pattern under them does (MICRO-PT10)
  const wrap = wrapAt(clientX, clientY);
  return wrap ? pickAt(wrap, clientX, clientY)?.unit?.id ?? null : null;
}

/** Light the braces a drop would land in (null: none), in every area. */
export function fmDropHover(unit: string | null, ok = true): void {
  for (const e of document.querySelectorAll(".tile-fmbody [data-fm-drop]")) e.removeAttribute("data-fm-drop");
  if (unit)
    for (const e of document.querySelectorAll(`.tile-fmbody [data-fm-unit="${CSS.escape(unit)}"]`))
      e.setAttribute("data-fm-drop", ok ? "1" : "no");
  // MICRO-PT36 · the scene paints it
  for (const w of document.querySelectorAll<HTMLElement>(".tile-fmbody .fm-on-scene")) {
    const live = (w as SceneWrap).__fmLive ??= {};
    const was = live.drop ? `${live.drop.unit}|${live.drop.ok}` : "";
    live.drop = unit ? { unit, ok } : null;
    if (was !== (unit ? `${unit}|${ok}` : "")) paintScene(w);
  }
}

let dragJustEnded = false;
const DRAG_PX = 5;
/** MICRO-PT6 · the last click on a circle (its double click, by time) */
let lastDisc: { id: string; t: number } | null = null;
const DOUBLE_MS = 450;

/** live state of a drawing's gesture: set, then repaint */
function setLive(wrap: HTMLElement, patch: Partial<PalLive>): void {
  const w = wrap as SceneWrap;
  w.__fmLive = { ...(w.__fmLive ?? {}), ...patch };
  paintScene(wrap);
}

/** The drag of an instance inside the Functional Matrix (pointer events: the
 *  drawing is drawn again on every answer, so the listeners live on the wrap). */
function armInstanceDrag(wrap: HTMLElement, h: FmHost): void {
  wrap.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0) return;
    const p = pickAt(wrap, ev.clientX, ev.clientY);
    if (p?.top?.kind !== "inst" || !p.top.fu) return;
    const from = p.top.fu, member = p.top.id, label = p.top.label ?? member;
    // the SVG's element, kept in step (the panel draws it; its class is read by the checks)
    const inst = wrap.querySelector<SVGElement>(`[data-fm-inst="${CSS.escape(`${from}:${member}`)}"]`);
    const x0 = ev.clientX, y0 = ev.clientY;
    let ghost: HTMLElement | null = null;
    let target: string | null = null;
    const move = (e: PointerEvent): void => {
      if (!ghost && Math.hypot(e.clientX - x0, e.clientY - y0) < DRAG_PX) return;
      if (!ghost) {
        ghost = document.createElement("div");
        ghost.className = "fm-ghost";
        ghost.dataset.fmGhost = member;
        ghost.textContent = label;
        document.body.appendChild(ghost);
        inst?.classList.add("fm-dragging");
        setLive(wrap, { dragging: `${from}:${member}` });
      }
      ghost.style.left = `${e.clientX + 10}px`;
      ghost.style.top = `${e.clientY + 8}px`;
      ghost.dataset.fmCopy = e.altKey ? "1" : "";
      target = fmDropTargetAt(e.clientX, e.clientY);
      fmDropHover(target && target !== from ? target : null);
    };
    const stop = (): void => {
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("keydown", esc, true);
    };
    const up = (e: PointerEvent): void => {
      stop();
      if (!ghost) return;
      ghost.remove();
      inst?.classList.remove("fm-dragging");
      setLive(wrap, { dragging: null });
      fmDropHover(null);
      dragJustEnded = true;
      setTimeout(() => { dragJustEnded = false; }, 0);
      const to = fmDropTargetAt(e.clientX, e.clientY);
      if (to && to !== from) h.jar?.move(member, from, to, e.altKey);
    };
    const esc = (e: KeyboardEvent): void => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      stop();
      (ghost as HTMLElement | null)?.remove();
      inst?.classList.remove("fm-dragging");
      setLive(wrap, { dragging: null });
      fmDropHover(null);
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("keydown", esc, true);
  });
}

/** MICRO-PT5 p.3 / PT6 / PT10 · the drag of a pattern (a circle of the step,
 *  a sub-circle, open braces taken by their head).
 *
 *  MICRO-PT10 (E.D., 7 Dec 2026: «non posso spostare i nodi nel canvas») ·
 *  WITHOUT a key the drag MOVES: the box the pattern is drawn in (a
 *  sub-circle, nested braces: the box of the step's pattern that holds them
 *  [scelta PT10]) follows the hand, held inside the band of ITS lane (to
 *  change lane is to change the epoch — a datum, «Move here / Extend here
 *  too» in the Inspector): at the lane's edge it stops, the lane says so. A
 *  multiple selection moves together, each in its own lane. At the release
 *  the places are pinned (one step of the store, Undo).
 *
 *  WITH ⌥ held the drag PUTS INSIDE (PT6's gesture): dropped on a pattern it
 *  enters it, dropped outside the pattern it is drawn in (on no pattern) it
 *  leaves it; the target is lit, «no» when it would close a cycle. Esc: nothing.
 *
 *  MICRO-PT36 · what is grabbed, the boxes, the lanes: from the scene. */
function armBubbleDrag(wrap: HTMLElement, h: FmHost): void {
  wrap.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0 || ev.shiftKey || ev.metaKey || ev.ctrlKey || spaceDown) return;
    const s = fmSceneOf(wrap);
    const p = pickAt(wrap, ev.clientX, ev.clientY);
    if (!s || !p?.top || p.top.kind === "inst") return;
    // MICRO-PT6 · open braces are taken by their head (the name row)
    const grab: PalHit | null = p.top.kind === "sub" || p.top.kind === "bubble" ? p.top : p.head;
    if (!grab) return;
    const member = grab.id;
    // MICRO-PT6 · the pattern it is drawn inside (a sub-circle's bubble, the
    // braces around nested braces): dropped OUTSIDE it, it is taken out
    const holder = grab.holder;
    const label = grab.label ?? member;
    const x0 = ev.clientX, y0 = ev.clientY;
    // MICRO-PT10 · what a move carries: the grabbed box, and the boxes of the
    // rest of the selection (their masters, not their later appearances)
    const sel = new Set(h.create?.selection() ?? []);
    const s1 = h.selected();
    if (s1) sel.add(s1);
    type Mv = { key: string; id: string; lane: string; x: number; y: number; w: number; h: number; top: number; bot: number; nx: number; ny: number };
    const laneBand = (lane: string): { top: number; bot: number } | null => {
      const l = s.lanes.find((x) => x.id === (lane || "\u0000none"));
      return l ? { top: l.y, bot: l.y + l.height } : null;
    };
    const mvOf = (key: string): Mv | null => {
      const b = s.pal.boxes.get(key);
      const band = b ? laneBand(b.lane) : null;
      if (!b || !band) return null;
      return { key, id: b.id, lane: b.lane, x: b.x, y: b.y, w: b.w, h: b.h, top: band.top, bot: band.bot, nx: b.x, ny: b.y };
    };
    const moving: Mv[] = [];
    const grabbed = grab.box ? s.pal.boxes.get(grab.box) ?? null : null;
    if (grabbed && h.pins) {
      const m0 = mvOf(grabbed.key);
      if (m0) moving.push(m0);
      if (sel.has(grabbed.id))
        for (const b of s.pal.boxes.values()) {
          if (b.key === grabbed.key || !sel.has(b.id) || b.appearance) continue;
          if (moving.some((m) => m.id === b.id)) continue;
          const m = mvOf(b.key);
          if (m) moving.push(m);
        }
    }
    // the SVG's groups follow too (the panel draws them; transparent on the tab)
    const gOf = (m: Mv): SVGGElement | null =>
      wrap.querySelector<SVGGElement>(`[data-fm-box="${CSS.escape(m.id)}"][data-fm-box-lane="${CSS.escape(m.lane)}"]`);
    const svgLane = (lane: string): Element | null => wrap.querySelector(`svg.fm-svg [data-fm-lane="${CSS.escape(lane)}"]`);
    let ghost: HTMLElement | null = null;
    let started = false;
    let nesting = false;
    const clearEdge = (): void => { for (const e0 of wrap.querySelectorAll("[data-fm-lane-edge]")) e0.removeAttribute("data-fm-lane-edge"); };
    const resetMove = (): void => {
      for (const m of moving) { const g = gOf(m); g?.removeAttribute("transform"); g?.classList.remove("fm-moving"); m.nx = m.x; m.ny = m.y; }
      clearEdge();
      setLive(wrap, { moving: undefined, edge: null });
    };
    const end = (): void => {
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("keydown", esc, true);
      ghost?.remove();
      ghost = null;
      wrap.classList.remove("fm-nesting");
      fmDropHover(null);
    };
    const target = (e: PointerEvent): string | null => {
      const to = fmDropTargetAt(e.clientX, e.clientY);
      return to && to !== member ? to : null;
    };
    const move = (e: PointerEvent): void => {
      if (!started && Math.hypot(e.clientX - x0, e.clientY - y0) < DRAG_PX) return;
      started = true;
      nesting = e.altKey || !moving.length;
      wrap.classList.toggle("fm-nesting", nesting);
      if (nesting) {
        if ((wrap as SceneWrap).__fmLive?.moving) resetMove();
        if (!ghost) {
          ghost = document.createElement("div");
          ghost.className = "fm-ghost fm-ghost-pattern";
          ghost.dataset.fmGhost = member;
          ghost.dataset.pt5Ghost = member;
          ghost.textContent = `◯ ${label}`;
          document.body.appendChild(ghost);
        }
        ghost.style.left = `${e.clientX + 10}px`;
        ghost.style.top = `${e.clientY + 8}px`;
        const to = target(e);
        const ok = !to || to === holder || (h.create?.canNest?.(member, to) ?? true);
        ghost.dataset.fmNestOk = ok ? "1" : "0";
        ghost.textContent = `${ok ? "⤵" : "⊘"} ${label}${to && ok && to !== holder ? ` → ${h.t("pt10.into")}` : ""}`;
        fmDropHover(to, ok);
        return;
      }
      ghost?.remove();
      ghost = null;
      fmDropHover(null);
      const kk = viewK(wrap);
      const dx = (e.clientX - x0) / kk, dy = (e.clientY - y0) / kk;
      clearEdge();
      const left = s.pal.left, right = s.pal.width - 56;   // the drawing's L0 … L1 (fmSvg)
      const live = new Map<string, { dx: number; dy: number }>();
      let edge: PalLive["edge"] = null;
      for (const m of moving) {
        const wantY = m.y + dy;
        m.nx = Math.max(left, Math.min(m.x + dx, Math.max(left, right - m.w)));
        m.ny = Math.max(m.top + 2, Math.min(wantY, m.bot - m.h - 2));
        if (Math.abs(m.ny - wantY) > 0.5) {
          svgLane(m.lane)?.setAttribute("data-fm-lane-edge", wantY < m.ny ? "top" : "bottom");
          edge = { lane: m.lane, side: wantY < m.ny ? "top" : "bottom" };
        }
        const g = gOf(m);
        g?.setAttribute("transform", `translate(${(m.nx - m.x).toFixed(1)} ${(m.ny - m.y).toFixed(1)})`);
        g?.classList.add("fm-moving");
        live.set(m.key, { dx: m.nx - m.x, dy: m.ny - m.y });
      }
      setLive(wrap, { moving: live, edge });
    };
    const up = (e: PointerEvent): void => {
      const was = started;
      end();
      if (!was) return;
      dragJustEnded = true;
      setTimeout(() => { dragJustEnded = false; }, 0);
      if (nesting) {
        const raw = fmDropTargetAt(e.clientX, e.clientY);
        if (raw === member) return;                       // dropped on itself
        const to = target(e);
        if (to && to !== holder) {
          if (h.create?.canNest && !h.create.canNest(member, to)) return;
          h.create?.nest(member, to);
          return;
        }
        // MICRO-PT6 · out of the pattern it was drawn in, onto no pattern: out of it
        if (!to && holder) h.create?.unnest?.(member, holder);
        return;
      }
      const step = wrap.dataset.fmPinStep ?? "all";
      const changed = moving.filter((m) => Math.abs(m.nx - m.x) > 0.5 || Math.abs(m.ny - m.y) > 0.5);
      clearEdge();
      if (!changed.length) { resetMove(); return; }
      h.pins?.set(step, changed.map((m) => ({ lane: m.lane, id: m.id, at: { x: m.nx, dy: m.ny - m.top } })));
    };
    const esc = (e: KeyboardEvent): void => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      end();
      resetMove();
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("keydown", esc, true);
  });
}

/** MICRO-PT6 · the LASSO: a drag on the empty of the drawing selects the
 *  patterns (circles, braces, sub-circles) and the members whose centre falls
 *  inside; ⇧ / ⌘ held adds to the selection. MICRO-PT36 · «the empty» and
 *  «inside» are the scene's (its hit test, its centres). */
function armLasso(wrap: HTMLElement, h: FmHost): void {
  fmArmLasso(wrap, (s, inside) => {
    const ids: string[] = [];
    const push = (id: string | null) => { if (id && !ids.includes(id)) ids.push(id); };
    // the same order as before: the works (not their later appearances), the sub-works, the members
    for (const hh of s.pal.hits) if ((hh.kind === "bubble" || hh.kind === "brace") && !hh.appearance && inside(hh)) push(hh.id);
    for (const hh of s.pal.hits) if (hh.kind === "sub" && inside(hh)) push(hh.id);
    for (const hh of s.pal.hits) if (hh.kind === "inst" && inside(hh)) push(hh.id);
    return ids;
  }, (ids, add) => h.create?.selectMany?.(ids, add));
}

/** MICRO-PT39 · the lasso of the Palimpsest, for every scene on the engine
 *  (the Landscape Matrix too): a drag on the EMPTY of the drawing (the scene's
 *  hit test finds nothing there) draws the box `div.fm-lasso[data-fm-lasso]`;
 *  at the release `collect` names the hits whose screen centre is inside,
 *  `apply` takes them (`add`: ⇧ / ⌘ held at the press). Esc: nothing. */
export function fmArmLasso(wrap: HTMLElement, collect: (s: PalScene, inside: (hh: PalHit) => boolean) => string[],
                           apply: (ids: string[], add: boolean) => void): void {
  wrap.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0 || spaceDown) return;
    if ((ev.target as Element).closest("button, a, input, select")) return;
    const s = fmSceneOf(wrap);
    const w0 = worldAt(wrap, ev.clientX, ev.clientY);
    if (!s || !w0) return;
    // on the drawing only, and on its empty
    if (w0.x < 0 || w0.y < 0 || w0.x > s.pal.width || w0.y > s.pal.height) return;
    const p = pickAt(wrap, ev.clientX, ev.clientY);
    if (p?.top || p?.rel) return;
    const x0 = ev.clientX, y0 = ev.clientY;
    const add = ev.shiftKey || ev.metaKey || ev.ctrlKey;
    let box: HTMLElement | null = null;
    const rect = (e: PointerEvent) => ({ l: Math.min(x0, e.clientX), t: Math.min(y0, e.clientY),
                                         r: Math.max(x0, e.clientX), b: Math.max(y0, e.clientY) });
    const end = (): void => {
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("keydown", esc, true);
      box?.remove();
    };
    const move = (e: PointerEvent): void => {
      if (!box && Math.hypot(e.clientX - x0, e.clientY - y0) < DRAG_PX) return;
      if (!box) {
        box = document.createElement("div");
        box.className = "fm-lasso";
        box.dataset.fmLasso = "1";
        document.body.appendChild(box);
      }
      const r = rect(e);
      Object.assign(box.style, { left: `${r.l}px`, top: `${r.t}px`, width: `${r.r - r.l}px`, height: `${r.b - r.t}px` });
    };
    const up = (e: PointerEvent): void => {
      const drawn = !!box;
      end();
      if (!drawn) return;
      dragJustEnded = true;
      setTimeout(() => { dragJustEnded = false; }, 0);
      const r = rect(e);
      const inside = (hh: PalHit): boolean => { const c = screenOf(wrap, hh); return c.x >= r.l && c.x <= r.r && c.y >= r.t && c.y <= r.b; };
      apply(collect(s, inside), add);
    };
    const esc = (e: KeyboardEvent): void => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      end();
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("keydown", esc, true);
  });
}

// ── B · the Inspector: «how we know it» ──────────────────────────────────────

function sect(hostEl: HTMLElement, key: string, title: string): HTMLElement {
  const h = document.createElement("h3");
  h.className = "insp-sect";
  h.dataset.sect = key;
  h.textContent = title;
  hostEl.appendChild(h);
  const box = document.createElement("div");
  box.className = `fm-insp fm-insp-${key}`;
  hostEl.appendChild(box);
  return box;
}

/** The Inspector's section for the selected node: for a functional unit
 *  «How we know it» (function, scale, declared life, sources and extractors,
 *  members); for a unit read by functional units, «Read by» (the units, each
 *  a link). Nothing when the answer is not there or says nothing of it. */
export function fmInspectorInto(hostEl: HTMLElement, nodeId: string): void {
  const a = state.answer;
  if (!a || !host) return;
  const h = host;
  const t = h.t;
  const name = (id: string) => a.units.find((u) => u.id === id)?.name ?? a.how[id]?.name ?? id;
  const link = (id: string, label: string): HTMLButtonElement => {
    const b = document.createElement("button");
    b.className = "tv-link";
    b.dataset.fmGo = id;
    b.textContent = label;
    b.addEventListener("click", () => h.select(id));
    return b;
  };
  const row = (box: HTMLElement, label: string, ...vals: Array<string | Node>): HTMLElement => {
    const r = document.createElement("div");
    r.className = "fm-kv";
    const k = document.createElement("span");
    k.className = "fm-k";
    k.textContent = label;
    const v = document.createElement("span");
    v.className = "fm-v";
    vals.forEach((x, i) => { if (i) v.append(" · "); v.append(x); });
    r.append(k, v);
    box.appendChild(r);
    return r;
  };
  const how = a.how[nodeId];
  if (how) {
    const box = sect(hostEl, "fm-how", t("fm.how.title"));
    box.dataset.fmHow = nodeId;
    const u = a.units.find((x) => x.id === nodeId);
    const fn = how.function;
    row(box, t("fm.how.function"), fn ? String(fn.value ?? "—") : t("fm.how.noFunction")).dataset.fmRow = "function";
    row(box, t("fm.how.scale"), how.scale ? t(`fm.scale.${how.scale}`) : "—").dataset.fmRow = "scale";
    const from = (side: "start" | "end") => how.life_from[side] === "property" ? t("fm.how.fromProperty") : t("fm.how.fromEpochs");
    const eps = [...how.epochs.has_first_epoch.map((e) => e.name), ...how.epochs.survive_in_epoch.map((e) => `+${e.name}`)];
    row(box, t("fm.how.life"), fmSpan(how.life),
        t("fm.how.lifeFrom", { start: from("start"), end: from("end") }) + (eps.length ? ` (${eps.join(", ")})` : ""))
      .dataset.fmRow = "life";
    const ev = document.createElement("span");
    ev.innerHTML = `<span class="fm-sw" style="border-color:${evidenceColour(how.evidence)}"></span>${esc(t(`fm.ev.${how.evidence}`))}`;
    row(box, t("fm.how.evidence"), ev).dataset.fmRow = "evidence";
    // the sources: of the function first, then of every other property
    const props = [...(fn ? [fn] : []), ...how.properties.filter((p) => p !== fn && p.id !== fn?.id)];
    const srcRows = props.flatMap((p) => p.sources.map((s) => ({ p, s })));
    if (!srcRows.length) row(box, t("fm.how.sources"), t("fm.how.noSources")).dataset.fmRow = "sources";
    for (const { p, s } of srcRows) {
      const what: Array<string | Node> = [link(s.extractor, s.name)];
      for (const src of s.sources) what.push(link(src.id, src.name));
      if (s.authors.length) what.push(s.authors.join(", "));
      const r = row(box, p.name === "primary_function" ? t("fm.how.sourceOfFunction") : p.name, ...what);
      r.dataset.fmRow = "source";
    }
    for (const us of how.uses)
      row(box, t("fm.how.use"), String(us.value ?? "—"), fmSpan([us.valid_from, us.valid_to])).dataset.fmRow = "use";
    if (how.parents.length) row(box, t("fm.how.inside"), ...how.parents.map((p) => link(p, name(p)))).dataset.fmRow = "parents";
    if (how.children.length) row(box, t("fm.how.children"), ...how.children.map((c) => link(c, name(c)))).dataset.fmRow = "children";
    const mem = row(box, t("fm.how.members", { n: how.members.length, all: how.members_all }),
                    ...how.members.slice(0, 40).map((m) => link(m.id, m.name)));
    mem.dataset.fmRow = "members";
    if (how.members.length > 40) mem.querySelector(".fm-v")?.append(" …");
    const chain = a.chain.filter((c) => c.latter === nodeId || c.former === nodeId);
    for (const c of chain) {
      const other = c.latter === nodeId ? c.former : c.latter;
      row(box, c.latter === nodeId ? t("fm.how.changedFrom") : t("fm.how.changedInto"), link(other, name(other)), c.label)
        .dataset.fmRow = "chain";
    }
    if (u && !u.members.every((m) => m.alive))
      row(box, t("fm.how.check"), t("fm.how.notAliveN", { n: u.members.filter((m) => !m.alive).length })).dataset.fmRow = "check";
    // MICRO-PT6 · the proposed life (no declared one): «Accept the proposed life» writes it
    const p = u?.life_proposed;
    if (p) {
      const what: Array<string | Node> = [fmSpan(p.life), t("fm.proposed.from", { list: p.from.slice(0, 6).map(name).join(", ") + (p.from.length > 6 ? "…" : "") })];
      const acc = h.create?.acceptLife;
      if (acc && p.epochs.first) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "fm-accept-life";
        b.dataset.fmAcceptLife = nodeId;
        b.textContent = t("fm.proposed.accept");
        const ep = (id: string) => a.lanes.find((l) => l.id === id)?.name ?? h.doc()?.nodes.find((n) => n.id === id)?.name ?? id;
        b.title = t("fm.proposed.acceptTitle", { first: ep(p.epochs.first), last: p.epochs.last ? ep(p.epochs.last) : "—" });
        b.addEventListener("click", () => acc(nodeId, p.epochs.first!, p.epochs.last));
        what.push(b);
      } else if (!p.epochs.first) what.push(t("fm.proposed.noEpoch"));
      const r = row(box, t("fm.proposed.label"), ...what);
      r.dataset.fmRow = "proposed";
      r.classList.add("fm-kv-proposed");
    }
    // MICRO-PT6 · its relations with the other patterns
    for (const rel of a.relations?.relations ?? []) {
      if (rel.a !== nodeId && rel.b !== nodeId) continue;
      const other = rel.a === nodeId ? rel.b : rel.a;
      const r = row(box, t(`fm.rel.kind.${rel.kind}`), link(other, name(other)), fmRelationText(rel, name, t, undefined, a));
      r.dataset.fmRow = "relation";
      r.dataset.fmRelStatus = rel.status;
    }
    return;
  }
  const readers = a.readers[nodeId];
  if (readers?.length) {
    const box = sect(hostEl, "fm-readers", t("fm.readers.title", { n: readers.length }));
    row(box, t("fm.readers.by"), ...readers.map((r) => link(r, name(r)))).dataset.fmRow = "readers";
  }
}
