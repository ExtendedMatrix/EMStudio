// MICRO-SOVRAPPOSIZIONI · the OVERLAYS of a canvas: what EMStudio draws OVER
// or AROUND a node without it being a node or an edge of the graph — the
// badges of author, licence and embargo, the paradata chip, the warning «!»,
// the «AI ✓» chip… Like the Overlays menu of Blender's 3D viewport, where the
// decorators of the scene (relationship lines, grid, axes) are switched on and
// off: a menu of its own, beside the filter of the nodes and apart from it.
//
// The filter of the nodes decides which NODES exist in a view (and a hidden
// ring re-lays the Matrix out); an overlay decides which BADGES are seen, and
// nothing else: switching one off changes neither the layout nor the graph nor
// the scene — the renderer skips its pass, and its hit rects go with it.
//
// The state is per VIEW (Matrix, Graph, DTC, multigraph, and the soloing of a
// group, which is the hypergraph context of a window) and per PERSON (the
// identity working on this machine), in the local preferences
// (`localStorage`, key `emstudio.overlays`), like the other interface states.
// Never in the em.json, never in the room.
//
// Pure: no DOM, no store — checked in node (scripts/check-overlays.mjs).
import type { ViewKind } from "./types";
import { LAB } from "./features";

export type OverlayKey =
  // Authorship and rights (BADGE1 · FUNNEL1)
  | "author"
  | "author_ai"
  | "license"
  | "embargo"
  | "inherited"
  // Paradata
  | "pd_chip"
  | "pd_tablet"
  | "instance_badge"
  | "trace"
  | "doc_uses"
  // Time
  | "lane_pd_tag"
  | "date_invite"
  | "continuity"
  // Checks and warnings
  | "warning"
  | "lane_warning"
  | "ai_chip"
  | "name_status"
  // 3D
  | "version_format"
  | "has_3d"
  | "has_rmdoc"
  | "epoch_rm"
  // MICRO-SPAZIO-3D · the Space's own (the 3D viewport, as Blender's Overlays);
  // MICRO-GIZMO-ASSI · the labels three (models, proxies, sketches), the axes
  // three, the navigation gizmo
  | "s3_labels_rm"
  | "s3_labels_proxy"
  | "s3_labels_sketch"
  // MICRO-PL07 p.0 · the epoch's summary line over the scene (on by default)
  | "s3_epoch_summary"
  | "s3_axis_x"
  | "s3_axis_y"
  | "s3_axis_z"
  | "s3_navgizmo"
  | "s3_proxies"
  | "s3_proxy_wire"
  /** MICRO-PL06 p.0 · the proxies' edges (on by default): off = only the faces' colour */
  | "s3_proxy_edges"
  | "s3_rm"
  | "s3_tiles"
  /** MICRO-OUTLINER-UNICO · the RMDocs, a layer of their own */
  | "s3_rmdoc"
  /** MICRO-TESTATE-COERENTI p.1 · the RMSF and the 3D extractors, categories too */
  | "s3_rmsf"
  | "s3_x3d"
  | "s3_grid"
  | "s3_epoch_box"
  | "s3_sel_outline"
  | "s3_gizmo"
  | "s3_cursor"
  | "s3_sketches"
  /** MICRO-SERVSF-FINE-ISTANZE p.3 · the dashed line of an object's instances */
  | "s3_instances"
  // MICRO-VIEWER-SPAZIO-EMTREE p.4 · triangles, vertices, objects, FPS (off by default)
  | "s3_stats"
  // MICRO-SPAZIO-3D-3 p.14 · the decorators of the Space's labels, as the graph's
  | "s3_dec_rights"
  | "s3_dec_pd"
  | "s3_dec_warning"
  | "s3_dec_epoch"
  /** MICRO-PT7 · the patterns' representation in the Space (lab: the pattern is under embargo) */
  | "s3_patterns"
  /** MICRO-PT9 · the palaeosurface of the epoch in front (lab: under embargo) — the
   *  interpolated surfaces, the spot heights, the cores */
  | "s3_paleo" | "s3_paleo_points" | "s3_paleo_cores"
  /** MICRO-PT13 · the evidence gradient on the PROXIES (USV/s born from USD
   *  through a combiner): a switch of the proxies, apart from the palaeosurface */
  | "s3_proxy_gradient"
  /** MICRO-PT14 · the extractors placed in the world, lit to model on them (lab:
   *  under embargo; OFF by default — «da accendere nei contesti molto complessi») */
  | "s3_extractors"
  /** MICRO-PT35 · the footprints of the landscape units (UT, −UT, district; lab:
   *  under embargo; on), and the sketches already read as one of them (off: the
   *  footprint stands for its sketch, which shows again only when asked) */
  | "s3_land_footprints" | "s3_land_sketches_read"
  // Drawing
  | "genre"
  | "lock"
  | "fold_count";

export type OverlayGroupKey = "rights" | "paradata" | "time" | "checks" | "threed" | "drawing"
  | "s3_guides" | "s3_text" | "s3_objects" | "space3d_decor" | "s3_geometry" | "s3_categories" | "s3_patterns" | "s3_paleo" | "s3_extractors" | "s3_landscape";

/** MICRO-GIZMO-ASSI · a value of a view's overlays, not a switch: a slider of
 *  the «Geometry» group (Blender's Overlays ▸ Geometry) */
export type OverlayValueKey = "s3_opacity_proxy" | "s3_opacity_wire" | "s3_opacity_rm" | "s3_edge_angle";
export interface OverlayValueItem {
  key: OverlayValueKey; min: number; max: number; step: number; def: number;
  /** how the menu writes the value: a percentage (the opacities, the default) or degrees */
  unit?: "%" | "°";
}

export interface OverlayItem {
  key: OverlayKey;
  /** the glyph the menu shows beside the box: a datamodel node type whose 2D
   *  glyph is drawn (`kind`), or a short text that mimics the drawing */
  kind?: string;
  text?: string;
  /** drawn by the liquid Graph too (renderLiquid), not only by the box views */
  liquid?: boolean;
}

export interface OverlayGroup {
  key: OverlayGroupKey;
  items: OverlayItem[];
  /** MICRO-TESTATE-COERENTI p.1 · not in the Overlays menu: its door is another
   *  (the 3D window's «Visibilità ▾», the ONE place the categories are switched) */
  door?: "visibility";
  /** its sliders (the Space's «Geometry») */
  values?: OverlayValueItem[];
}

/** The inventory, grouped as the menu shows it. Measured in the code
 *  (renderer.ts, liquid-render.ts, pd-chip.ts; MICRO-SOVRAPPOSIZIONI report). */
export const OVERLAY_GROUPS: readonly OverlayGroup[] = [
  { key: "rights", items: [
    { key: "author", kind: "author" },
    { key: "author_ai", kind: "author_ai" },
    { key: "license", kind: "license" },
    { key: "embargo", kind: "embargo" },
    { key: "inherited", text: "┄" },
  ] },
  { key: "paradata", items: [
    { key: "pd_chip", text: "PD 7", liquid: true },
    { key: "pd_tablet", text: "PD" },
    { key: "instance_badge", text: "US 12" },
    { key: "trace", text: "✕" },
    { key: "doc_uses", text: "3" },
  ] },
  { key: "time", items: [
    { key: "lane_pd_tag", text: "PD" },
    { key: "date_invite", text: "—" },
    // MICRO-GLIFI-OVERLAY-CONTINUITA p.3 · the continuity node (BR) and its
    // line to the unit; off, neither is drawn (the data stays)
    { key: "continuity", kind: "BR" },
  ] },
  { key: "checks", items: [
    { key: "warning", text: "!" },
    { key: "lane_warning", text: "▲" },
    { key: "ai_chip", text: "AI ✓" },
    { key: "name_status", text: "Aa" },
  ] },
  { key: "threed", items: [
    { key: "version_format", text: "GLB" },
    // MICRO-SPAZIO-3D p.5 · the badge «ha 3D» of a unit with a proxy (and its
    // hollow sign for a geometry without a file): the 2D glyph `proxy`
    { key: "has_3d", kind: "proxy" },
    // MICRO-MATRIX-FASI p.3 · a document's RMDoc (hollow: declared without a
    // file) and, on an epoch's or a phase's chip, how many RM it has
    { key: "has_rmdoc", kind: "representation_model_doc" },
    { key: "epoch_rm", kind: "representation_model" },
  ] },
  { key: "drawing", items: [
    { key: "genre", text: "M", liquid: true },
    { key: "lock", text: "🔒" },
    { key: "fold_count", text: "9" },
  ] },
  // MICRO-SPAZIO-3D p.3 · the Space's overlays: only the Space draws them, and
  // only the Space's menu lists them. MICRO-GIZMO-ASSI · in the groups of
  // Blender's «Viewport Overlays»: Guides, Text, Objects, Geometry
  { key: "s3_guides", items: [
    { key: "s3_grid", text: "#" },
    { key: "s3_axis_x", text: "X" },
    { key: "s3_axis_y", text: "Y" },
    { key: "s3_axis_z", text: "Z" },
    { key: "s3_cursor", text: "⊕" },
    { key: "s3_navgizmo", text: "⊹" },
    { key: "s3_epoch_box", text: "▢" },
    { key: "s3_stats", text: "Σ" },
  ] },
  { key: "s3_text", items: [
    { key: "s3_labels_rm", kind: "representation_model" },
    { key: "s3_labels_proxy", kind: "proxy" },
    { key: "s3_labels_sketch", text: "◇" },
    // MICRO-PL07 p.0 (E.D. 18 Nov 2026) · the one closed line «epoch · n models ·
    // proxies n of m» over the scene: on by default, here to take it away too
    { key: "s3_epoch_summary", text: "≡" },
  ] },
  // MICRO-TESTATE-COERENTI p.1 (E.D., 13 Nov 2026: «non vedevo i proxy, erano spenti, e
  // non trovavo dove riaccenderli» — three places) · the CATEGORIES of objects are
  // switched in ONE place, the 3D window's «Visibilità ▾»; the Overlays keep the
  // guides, the texts, the decorators and the ways of drawing
  { key: "s3_categories", door: "visibility", items: [
    { key: "s3_rm", kind: "representation_model" },
    { key: "s3_tiles", kind: "tileset" },
    { key: "s3_rmdoc", kind: "representation_model_doc" },
    { key: "s3_rmsf", kind: "representation_model_sf" },
    { key: "s3_proxies", kind: "proxy" },
    { key: "s3_sketches", text: "◇" },
    { key: "s3_x3d", kind: "extractor" },
  ] },
  { key: "s3_objects", items: [
    { key: "s3_proxy_wire", text: "▱" },
    { key: "s3_instances", text: "┄" },
    { key: "s3_sel_outline", text: "◌" },
    { key: "s3_gizmo", text: "✛" },
  ] },
  // MICRO-SPAZIO-3D-3 p.14 · on the units' labels in the scene, the graph's
  // glyphs (2d_glyphs): author, licence and embargo; the PD badge with its
  // number; the warning; the epoch. «Ha 3D» is not needed in the Space.
  { key: "space3d_decor", items: [
    { key: "s3_dec_rights", kind: "license" },
    { key: "s3_dec_pd", text: "PD 7" },
    { key: "s3_dec_warning", text: "!" },
    { key: "s3_dec_epoch", kind: "EpochNode" },
  ] },
  // MICRO-GIZMO-ASSI · the opacity of the proxies, filled and in wireframe (the
  // values the scene used: 0.42 and 0.9)
  // MICRO-PL06 p.0 (E.D. 18 Nov 2026) · «Proxies' edges» off = the faces'
  // colour alone; «Edge angle» overrides em_visual_rules' feature_angle_deg
  // for this view (untouched: each type's own angle, the rules' 30°, USN 20°)
  { key: "s3_geometry", items: [
    { key: "s3_proxy_edges", text: "▭" },
    // MICRO-PT13 (PT12) · lab only (the pattern/landscape is under embargo); off by default
    ...(LAB ? [{ key: "s3_proxy_gradient" as OverlayKey, text: "◐" }] : []),
  ], values: [
    { key: "s3_opacity_proxy", min: 0.05, max: 1, step: 0.01, def: 0.42 },
    { key: "s3_opacity_wire", min: 0.05, max: 1, step: 0.01, def: 0.9 },
    // MICRO-RIFINITURE p.6 · the models' opacity (the data panel's «Livelli»)
    { key: "s3_opacity_rm", min: 0.05, max: 1, step: 0.01, def: 1 },
    // def = the rules' threed_style.defaults.edges.feature_angle_deg (check-overlays compares)
    { key: "s3_edge_angle", min: 1, max: 90, step: 1, def: 30, unit: "°" },
  ] },
  // MICRO-PT7 (E.D., 7 Dec 2026: «il tempio da lontano è un punto») · the
  // patterns as volume, areal, point by the distance: a section of its own,
  // on in the lab; the community build has neither the section nor its texts
  ...(LAB ? [{ key: "s3_patterns" as OverlayGroupKey, items: [{ key: "s3_patterns" as OverlayKey, kind: "FunctionalUnitNodeGroup" }] }] : []),
  // MICRO-PT9 (E.D., 7 Dec 2026: «mi serve una modalità di visualizzazione in
  // cui si vede il gradiente tra punti con verità documentaria e
  // interpolazione») · the palaeosurface of the epoch: a section of its own,
  // on in the lab (the mode, the radius, the curve, the legend and the actions
  // are drawn by main.ts under the switches); the community build has neither
  ...(LAB ? [{ key: "s3_paleo" as OverlayGroupKey, items: [
    { key: "s3_paleo" as OverlayKey, kind: "USVs" },
    { key: "s3_paleo_points" as OverlayKey, kind: "USD" },
    { key: "s3_paleo_cores" as OverlayKey, text: "▮" },
  ] }] : []),
  // MICRO-PT14 (E.D., 8 Dec 2026: «devo poter accendere e spegnere gli estrattori,
  // filtrandoli … non funzione di primo piano») · the extractors in the Space: a
  // section of its own, OFF by default, lab only; the filters, the legend and the
  // count are drawn by main.ts under the switch
  ...(LAB ? [{ key: "s3_extractors" as OverlayGroupKey, items: [{ key: "s3_extractors" as OverlayKey, kind: "extractor" }] }] : []),
  // MICRO-PT35 (E.D., 11 Dec 2026, PT34 d.6) · the landscape units by their
  // footprint (the glyph and colours of the visual rules), and the sketches read
  // as one of them, shown only when asked; lab only
  ...(LAB ? [{ key: "s3_landscape" as OverlayGroupKey, items: [
    { key: "s3_land_footprints" as OverlayKey, kind: "UT" },
    { key: "s3_land_sketches_read" as OverlayKey, text: "◇" },
  ] }] : []),
];

export const OVERLAY_VALUES: readonly OverlayValueItem[] = OVERLAY_GROUPS.flatMap((g) => g.values ?? []);

export const OVERLAY_KEYS: readonly OverlayKey[] = OVERLAY_GROUPS.flatMap((g) => g.items.map((i) => i.key));

/** The views with their own overlays: the four projections, the soloing, and
 *  (MICRO-SPAZIO-3D) the Space. */
export type OverlayView = ViewKind | "soloing" | "space";
export const OVERLAY_VIEWS: readonly OverlayView[] = ["matrix", "graph", "dtc", "multigraph", "soloing", "space"];

export interface OverlayState {
  /** «Show overlays» — the general switch, as in Blender */
  master: boolean;
  /** the overlays switched off one by one (kept while the master is off) */
  off: OverlayKey[];
  /** MICRO-GIZMO-ASSI · the sliders moved from their default (absent: the default) */
  values?: Partial<Record<OverlayValueKey, number>>;
  /** MICRO-GLIFI-OVERLAY-CONTINUITA p.1 · «Hide glyphs from afar» switched OFF:
   *  the glyphs of a unit a few pixels high are kept (under their ceiling,
   *  glyph-scale.ts). Absent: hidden, the default. */
  keepFar?: boolean;
}

/** Are the glyphs of a unit seen from afar hidden under this state? */
export function farGlyphsHidden(st: OverlayState | null | undefined): boolean {
  return !st?.keepFar;
}

/** «Hide glyphs from afar», switched. */
export function withHideFar(st: OverlayState, hide: boolean): OverlayState {
  const { keepFar: _k, ...rest } = st;
  return hide ? rest : { ...rest, keepFar: true };
}

/**
 * The default of a view.
 *
 * MICRO-GLIFI-OVERLAY-CONTINUITA p.2 · the graph's views open as E.D. set the
 * Matrix's panel (22 Oct 2026, dev.58): authorship and rights on (author, AI
 * author, licence, embargo), the INHERITED ones off, every paradata, time,
 * checks, 3D and drawing overlay on. Before, everything was on. A person's
 * remembered choice stays theirs (`loadOverlays`); «Restore the default
 * overlays» comes back here.
 */
export const GRAPH_DEFAULT_OFF: readonly OverlayKey[] = ["inherited"];
export function defaultOverlays(view: OverlayView): OverlayState {
  // MICRO-SPAZIO-3D · the Space opens as it did: the proxies FILLED (the wire is
  // a choice), everything else on. MICRO-GIZMO-ASSI · as it did too: the axis
  // Z was never drawn (Blender's default: X and Y), the sketches had no label
  return { master: true, off: view === "space" ? ["s3_axis_z", "s3_labels_sketch", "s3_proxy_wire", "s3_stats", ...(LAB ? ["s3_proxy_gradient", "s3_extractors", "s3_land_sketches_read"] as OverlayKey[] : [])] : [...GRAPH_DEFAULT_OFF] };
}

/** A slider's value under this state (its default when untouched). */
export function overlayValue(st: OverlayState | null | undefined, key: OverlayValueKey): number {
  const it = OVERLAY_VALUES.find((v) => v.key === key)!;
  const v = st?.values?.[key];
  return typeof v === "number" && Number.isFinite(v) ? Math.min(it.max, Math.max(it.min, v)) : it.def;
}

/** MICRO-PL06 p.0 · the edge angle a person set for this view, or null when
 *  the slider is untouched: then every type keeps the angle of the rules
 *  (a value equal to the default is stored as untouched, by `withValue`). */
export function edgeAngleOverride(st: OverlayState | null | undefined): number | null {
  const v = st?.values?.s3_edge_angle;
  return typeof v === "number" && Number.isFinite(v) ? overlayValue(st, "s3_edge_angle") : null;
}

/** Move a slider. */
export function withValue(st: OverlayState, key: OverlayValueKey, v: number): OverlayState {
  const it = OVERLAY_VALUES.find((x) => x.key === key)!;
  const values = { ...(st.values ?? {}) };
  if (Math.abs(v - it.def) < 1e-9) delete values[key];
  else values[key] = Math.min(it.max, Math.max(it.min, v));
  return Object.keys(values).length ? { ...st, values } : { master: st.master, off: st.off, ...(st.keepFar ? { keepFar: true } : {}) };
}

/** The Space's items (a group of their own). */
const SPACE_GROUPS = new Set<OverlayGroupKey>(["s3_guides", "s3_text", "s3_objects", "space3d_decor", "s3_geometry", "s3_categories", "s3_patterns", "s3_paleo",
  ...(LAB ? ["s3_landscape"] as OverlayGroupKey[] : [])]);
const SPACE_KEYS = new Set<OverlayKey>(OVERLAY_GROUPS.filter((g) => SPACE_GROUPS.has(g.key)).flatMap((g) => g.items.map((i) => i.key)));

/** The items a view can draw: the liquid Graph draws only its own few. */
export function overlayItemsFor(view: OverlayView): OverlayItem[] {
  const all = OVERLAY_GROUPS.flatMap((g) => g.items);
  if (view === "space") return all.filter((i) => SPACE_KEYS.has(i.key));
  const flat = all.filter((i) => !SPACE_KEYS.has(i.key));
  return view === "graph" ? flat.filter((i) => i.liquid) : flat;
}

/** Is this overlay drawn under this state? */
export function overlayShown(st: OverlayState | null | undefined, key: OverlayKey): boolean {
  if (!st) return true;
  return st.master && !st.off.includes(key);
}

/** True when something the view can draw is hidden — the menu's glyph shows a
 *  dot, so that what is hidden is not forgotten. */
export function overlaysHideSomething(st: OverlayState, view: OverlayView): boolean {
  if (!st.master) return true;
  // MICRO-TESTATE-COERENTI p.1 · a category off is said by «Visibilità ▾», not here
  const doors = new Set(OVERLAY_GROUPS.filter((g) => g.door).flatMap((g) => g.items.map((i) => i.key)));
  const can = new Set(overlayItemsFor(view).map((i) => i.key).filter((k) => !doors.has(k)));
  // MICRO-SPAZIO-3D · the wireframe is a way of drawing the proxies, not a
  // thing: switched off it hides nothing. MICRO-GIZMO-ASSI · neither does what
  // is off by default (the axis Z, the sketches' labels): nothing was hidden
  const def = defaultOverlays(view).off;
  return st.off.some((k) => can.has(k) && !def.includes(k));
}

/** The overlay of a badge of the ornament row (BADGE1 · FUNNEL1): its kind,
 *  and for an inherited one the «inherited» switch too. */
export function adornmentShown(st: OverlayState | null | undefined,
                               b: { kind: string; inherited?: boolean }): boolean {
  const k = (OVERLAY_KEYS as readonly string[]).includes(b.kind) ? (b.kind as OverlayKey) : null;
  if (k && !overlayShown(st, k)) return false;
  if (b.inherited && !overlayShown(st, "inherited")) return false;
  return true;
}

/** Switch one overlay. */
export function withOverlay(st: OverlayState, key: OverlayKey, on: boolean): OverlayState {
  const off = st.off.filter((k) => k !== key);
  if (!on) off.push(key);
  return { ...st, off: OVERLAY_KEYS.filter((k) => off.includes(k)) };
}

/** «All» / «None» of a group. */
export function withGroup(st: OverlayState, group: OverlayGroupKey, on: boolean,
                          view?: OverlayView): OverlayState {
  const g = OVERLAY_GROUPS.find((x) => x.key === group);
  if (!g) return st;
  const can = view ? new Set(overlayItemsFor(view).map((i) => i.key)) : null;
  let out = st;
  for (const i of g.items) if (!can || can.has(i.key)) out = withOverlay(out, i.key, on);
  return out;
}

// ── memory: per person and per view, in the local preferences ────────────────

export const OVERLAYS_KEY = "emstudio.overlays";
/** the person of a machine with nobody declared */
export const NOBODY = "-";

type Stored = Record<string, Partial<Record<OverlayView, OverlayState & { rev?: number }>>>;
/** MICRO-GIZMO-ASSI · the revision of the Space's keys a remembered state was written with */
export const SPACE_REV = 5;

function readAll(): Stored {
  try {
    const raw = globalThis.localStorage?.getItem(OVERLAYS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    return parsed && typeof parsed === "object" ? (parsed as Stored) : {};
  } catch {
    return {};
  }
}

/** a remembered state made sound (what a window keeps in its state is read
 *  through the same door as what a person keeps: shell/lens.ts) */
export function cleanOverlays(v: unknown, view: OverlayView): OverlayState {
  const d = defaultOverlays(view);
  if (!v || typeof v !== "object") return d;
  const o = v as { master?: unknown; off?: unknown; values?: unknown; rev?: unknown; keepFar?: unknown };
  const was = Array.isArray(o.off) ? (o.off as unknown[]) : null;
  // MICRO-GIZMO-ASSI · a Space remembered before the groups (no `rev`): the
  // one switch «s3_labels» is the three, and the keys born off (the axis Z,
  // the sketches' labels) start at their default
  // MICRO-VIEWER-SPAZIO-EMTREE p.4 · rev 3: «Statistiche» is born off for a
  // Space remembered before it (rev 2), the rest of that memory as it was
  const rev = view === "space" ? (typeof o.rev === "number" ? o.rev : 1) : SPACE_REV;
  const before = rev < 2;
  const old = before && was?.includes("s3_labels") ? ["s3_labels_rm", "s3_labels_proxy", "s3_labels_sketch"] : [];
  // MICRO-PT14 · rev 4: the keys of the lab born OFF (the proxies' gradient of PT13,
  // the extractors) start off for a Space remembered before them — a remembered
  // `off` that does not name them would have lit them
  const born: OverlayKey[] = [...(before ? ["s3_axis_z", "s3_labels_sketch"] as OverlayKey[] : []), ...(rev < 3 ? ["s3_stats"] as OverlayKey[] : []),
    ...(rev < 4 && LAB ? ["s3_proxy_gradient", "s3_extractors"] as OverlayKey[] : []),
    // MICRO-PT35 · rev 5: the sketches already read are born hidden (lab)
    ...(rev < 5 && LAB ? ["s3_land_sketches_read"] as OverlayKey[] : [])];
  const off = was
    ? OVERLAY_KEYS.filter((k) => was.includes(k) || old.includes(k) || born.includes(k))
    : d.off;
  const out: OverlayState = { master: typeof o.master === "boolean" ? o.master : d.master, off };
  if (o.values && typeof o.values === "object") {
    const values: Partial<Record<OverlayValueKey, number>> = {};
    for (const it of OVERLAY_VALUES) { const x = (o.values as Record<string, unknown>)[it.key]; if (typeof x === "number" && Number.isFinite(x)) values[it.key] = x; }
    if (Object.keys(values).length) out.values = values;
  }
  if (o.keepFar === true) out.keepFar = true;
  return out;
}

/** The overlays of a view for a person: what was remembered, else the default. */
export function loadOverlays(person: string | null | undefined, view: OverlayView): OverlayState {
  return cleanOverlays(readAll()[person || NOBODY]?.[view], view);
}

/** Remember the overlays of a view for a person. A state equal to the default
 *  is forgotten, so a default changed later reaches whoever never touched it. */
export function saveOverlays(person: string | null | undefined, view: OverlayView, st: OverlayState): void {
  const all = readAll();
  const who = person || NOBODY;
  const mine = { ...(all[who] ?? {}) };
  const d = defaultOverlays(view);
  const same = st.off.length === d.off.length && st.off.every((k) => d.off.includes(k));
  const vals = st.values && Object.keys(st.values).length ? { ...st.values } : null;
  if (st.master === d.master && same && !vals && !st.keepFar) delete mine[view];
  else mine[view] = { master: st.master, off: [...st.off], ...(vals ? { values: vals } : {}), ...(st.keepFar ? { keepFar: true } : {}), ...(view === "space" ? { rev: SPACE_REV } : {}) };
  if (Object.keys(mine).length) all[who] = mine;
  else delete all[who];
  try {
    globalThis.localStorage?.setItem(OVERLAYS_KEY, JSON.stringify(all));
  } catch {
    /* private mode: the state lives for this session */
  }
}

// ── for the checks: what the last paint drew, per overlay ────────────────────
// The renderers count each overlay they draw (one per badge, mark or tag);
// the page exposes it (`__EM_DRAG__.overlaysDrawn`). A count, never a state.
let drew = new Map<OverlayKey, number>();
export function beginOverlayFrame(): void {
  drew = new Map();
}
export function markOverlay(k: OverlayKey): void {
  drew.set(k, (drew.get(k) ?? 0) + 1);
}
export function drawnOverlayCounts(): Partial<Record<OverlayKey, number>> {
  return Object.fromEntries(drew);
}

/** MICRO-TESTATE-COERENTI p.1 · the categories of objects of the 3D window, in the
 *  order of its «Visibilità ▾» (the ONE place they are switched) */
export const VISIBILITY_KEYS: readonly OverlayKey[] = OVERLAY_GROUPS.filter((g) => g.door === "visibility").flatMap((g) => g.items.map((i) => i.key));
