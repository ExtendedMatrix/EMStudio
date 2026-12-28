// Live socket validation from s3Dgraphy's datamodels — the same versioned
// JSONs that drive the Python side (EM 1.5/1.6 connector rules). The class
// hierarchy lives in the GENERATED registry `node_registry.generated.json`
// (node_types entries carry `parent` and `node_type`; derived from the Python
// classes by s3dgraphy.tools.sync_node_datamodel — ADR-001 / Phase 1 P1-A).
// The hand-authored datamodel keeps only semantics/CIDOC. Refresh both local
// copies with scripts/sync-datamodels.sh.
import connections from "./assets/s3Dgraphy_connections_datamodel.json";
import nodeRegistry from "./assets/node_registry.generated.json";
import nodeDatamodel from "./assets/s3Dgraphy_node_datamodel.json";
import visualRules from "./assets/em_visual_rules.json";
import datamodelTranslations from "./assets/datamodel_translations.json";
import { getLocale, t } from "./i18n";
import { cidocClassInfo, cidocClassLabel, isCidocClass } from "./cidoc-entities";

interface EdgeTypeDef {
  name?: string;
  label?: string;
  description?: string;
  allowed_connections?: { source?: string[]; target?: string[]; read_only_sources?: string[] };
  /** `"chain"` on the DTC edges a provenance walk may traverse — connections
   *  datamodel 1.6.13. Absent means CONTEXT, which is what makes a new edge
   *  born non-traversable. */
  dtc_role?: string;
  /** An OLDER SPELLING of another edge type: the same relation under another
   *  name, accepted when read, never written (connections datamodel 1.6.20).
   *  `is_bonded_to.spelling_of = "bonded_to"`. */
  spelling_of?: string;
  /** `null` means SYMMETRIC — the same rule as s3Dgraphy's connections_loader
   *  (`is_symmetric = reverse is None`). */
  reverse?: { name?: string } | null;
}

interface NodeTypeEntry {
  class?: string;
  parent?: string | null;
  node_type?: string | null;
  description?: string;
}

const EDGE_TYPES = (
  connections as { edge_types: Record<string, EdgeTypeDef> }
).edge_types;

/**
 * Per-node-type narrowing of the class-level edge rules
 * (`node_type_restrictions`, connections datamodel 1.6.3 — POL5).
 *
 * The edge rules are stated by CLASS, so a subtype inherits everything its parent
 * may connect. This is how a subtype says LESS: `USN`, the NEUTRAL stratigraphic
 * unit (a risparmio — a window or door opening, the volume of a room), takes
 * `is_after` and nothing else, because a void cannot cut, fill, abut or bond.
 *
 * Absent block → no narrowing, which is why a consumer that ignores this simply
 * offers more instead of breaking.
 */
const NODE_RESTRICTIONS = (
  connections as {
    node_type_restrictions?: Record<
      string,
      { allowed_edges?: string[]; scope?: string; denied_edges?: string[] }
    >;
  }
).node_type_restrictions ?? {};

/**
 * The edges the restriction GOVERNS: relations between two stratigraphic units.
 *
 * Read off the data rather than listed here: the eleven unit-to-unit relations
 * (`is_after`, `cuts`, `fills`, `abuts`, `overlies`, `bonded_to`, `equals`, …) all
 * declare the BASE class `StratigraphicNode` on both endpoints, while everything
 * else names either other families (paradata, epochs, groups) or concrete
 * subclasses. `is_part_of` is the interesting case: it enumerates subclasses, and
 * NeutralStratigraphicUnit is not among them — so containment was already closed
 * to a USN by the ordinary rules and needs no exception here.
 *
 * Paradata and membership stay OPEN, deliberately: a risparmio is measured,
 * documented and dated like any other unit.
 */
const STRAT_BASE_CLASS = "StratigraphicNode";
function isUnitToUnitEdge(def: EdgeTypeDef): boolean {
  const ac = def.allowed_connections;
  return (
    !!ac &&
    !!ac.source?.includes(STRAT_BASE_CLASS) &&
    !!ac.target?.includes(STRAT_BASE_CLASS)
  );
}

const CLASS_ENTRIES = (
  nodeRegistry as unknown as { node_types: Record<string, NodeTypeEntry> }
).node_types;

// runtime node_type string → class name (e.g. "US" → "StratigraphicUnit")
const TYPE_TO_CLASS_MAP = new Map<string, string>();
for (const [className, entry] of Object.entries(CLASS_ENTRIES)) {
  if (entry.node_type) TYPE_TO_CLASS_MAP.set(entry.node_type, className);
}
// MICRO-PT66 · a CIDOC entity's node_type IS its class (`crm:E57_Material`):
// its datamodel class is CidocEntityNode (nodes 1.6.78), so what the datamodel
// says of that class — the edges it may have, its description — holds for it
const TYPE_TO_CLASS = {
  get(nodeType: string): string | undefined {
    return TYPE_TO_CLASS_MAP.get(nodeType)
      ?? (isCidocClass(nodeType) && CLASS_ENTRIES["CidocEntityNode"] ? "CidocEntityNode" : undefined);
  },
};

// class name → ancestry, walking `parent` chains (the hierarchy is complete
// in the datamodel since the VirtualStratigraphicUnit curation of 2026-07-12)
const ANCESTRY = new Map<string, string[]>();
function classAncestors(className: string): string[] {
  const hit = ANCESTRY.get(className);
  if (hit) return hit;
  const out: string[] = [];
  let cur: string | null | undefined = className;
  let guard = 0;
  while (cur && guard++ < 20) {
    out.push(cur);
    cur = CLASS_ENTRIES[cur]?.parent;
  }
  ANCESTRY.set(className, out);
  return out;
}

export const GENERIC_EDGE = "generic_connection";
/** MICRO-PT73 · the edge attribute s3Dgraphy's `Graph.add_edge` writes when an
 *  EM edge towards (or from) a CIDOC entity is kept as generic_connection: the
 *  type ASKED, judged again when the entity is promoted. */
export const REQUESTED_EDGE_TYPE = "requested_edge_type";

/** EM language version the palette/rules are aligned to (from the datamodel). */
export const DATAMODEL_VERSION = String(
  (connections as Record<string, unknown>)[
    "s3Dgraphy_connections_model_version"
  ] ?? "?",
);
export const EM_VERSION = DATAMODEL_VERSION.split(".").slice(0, 2).join(".");

/** MENU1 · datamodel versions surfaced in Help → Ontology models (the vendored
 *  single-source configs — ADR-001). Read from the same JSONs the UI is built
 *  from, so they never drift from what actually ships. */
export const NODE_DATAMODEL_VERSION = String(
  (nodeDatamodel as Record<string, unknown>)["s3Dgraphy_data_model_version"] ?? "?",
);
export const CONNECTIONS_VERSION = DATAMODEL_VERSION;
export const VISUAL_RULES_VERSION = String(
  (visualRules as Record<string, unknown>)["version"] ?? "?",
);

/** Class ancestry for a runtime node_type (always includes "Node"). */
export function ancestorsOf(nodeType: string | undefined): string[] {
  const className = TYPE_TO_CLASS.get(nodeType ?? "");
  return className ? classAncestors(className) : ["Node"];
}

export function classOf(nodeType: string | undefined): string {
  return TYPE_TO_CLASS.get(nodeType ?? "") ?? "Node";
}

/** Runtime node_type string for a datamodel class name (e.g.
 *  "HeritageEntityNode" → "heritage_entity"), read from the generated
 *  registry. Returns undefined for an unknown/abstract class. Lets callers
 *  reference a concept by its stable class name and resolve the wire string
 *  from the datamodel instead of hardcoding it. */
export function nodeTypeForClass(className: string): string | undefined {
  return CLASS_ENTRIES[className]?.node_type ?? undefined;
}

/** Runtime node_type strings of the gated HDT-O authoring layer — read from the
 *  datamodel's `hdto_nodes` section (HeritageEntity/HC1, Study/HC9, Project/HC13),
 *  NOT a hardcoded list. Keys starting with `_` (e.g. `_section_note`) are skipped.
 *  HDTNode(HC2)/GraphNode(HC16) are auto-authored by the panel, not hand-created,
 *  so they live in `container_nodes` and are intentionally absent here. */
export function hdtoAuthoringTypes(): string[] {
  const section = (nodeDatamodel as { hdto_nodes?: Record<string, unknown> })
    .hdto_nodes;
  if (!section) return [];
  const out: string[] = [];
  for (const cls of Object.keys(section)) {
    if (cls.startsWith("_")) continue;
    const nt = nodeTypeForClass(cls);
    if (nt) out.push(nt);
  }
  return out;
}

/** All HDT-O-profile node_types the per-graph panel authors: the `hdto_nodes`
 *  authoring types PLUS the auto-created twin (HC2/HDTNode) and proposition set
 *  (HC16/GraphNode). Resolved from the datamodel (class names → node_type), no
 *  hardcoded strings. Used to keep HDT-O metadata OFF the stratigraphic canvas
 *  (they stay in em.json for projection + the future HDT-O lens). */
export function hdtoProfileTypes(): Set<string> {
  const out = new Set<string>(hdtoAuthoringTypes());
  for (const cls of ["HDTNode", "GraphNode"]) {
    const nt = nodeTypeForClass(cls);
    if (nt) out.add(nt);
  }
  return out;
}

// class name → human `label` from the hand-authored datamodel (searches every
// section for an entry carrying both `class` and `label`).
const CLASS_TO_LABEL = new Map<string, string>();
/** MICRO-PT145 · the datamodel's `search_aliases` (1.6.102): other words a
 *  search finds a type by («comment» for the note), never shown as its name */
const CLASS_TO_ALIASES = new Map<string, string[]>();
(function buildClassLabels(node: unknown): void {
  if (Array.isArray(node)) {
    for (const v of node) buildClassLabels(v);
  } else if (node && typeof node === "object") {
    const o = node as Record<string, unknown>;
    if (typeof o.class === "string" && typeof o.label === "string")
      CLASS_TO_LABEL.set(o.class, o.label);
    if (typeof o.class === "string" && Array.isArray(o.search_aliases))
      CLASS_TO_ALIASES.set(o.class, o.search_aliases.map(String));
    for (const v of Object.values(o)) buildClassLabels(v);
  }
})(nodeDatamodel);

/** Human-readable datamodel label for a runtime node_type (e.g. "heritage_entity"
 *  → "Heritage Entity"); falls back to the node_type string when none is defined. */
export function nodeLabel(nodeType: string): string {
  // MICRO-PT66 · a CIDOC entity is named by its class, «E57 Material»
  if (isCidocClass(nodeType)) return cidocClassLabel(nodeType);
  const cls = TYPE_TO_CLASS.get(nodeType);
  return (cls && CLASS_TO_LABEL.get(cls)) || nodeType;
}

export function searchAliases(nodeType: string | undefined): string[] {
  return CLASS_TO_ALIASES.get(TYPE_TO_CLASS.get(nodeType ?? "") ?? "") ?? [];
}

// ── DTC substrate profile (ECHOES): data-driven kinds + glyphs ────────────────
// The DTC node_types come from the `dtc_nodes` datamodel section — now just
// `dtc_process` (both INPUT and OUTPUT are Resources = ResourceNodes, no dedicated
// class). The per-kind vocabulary + glyph basenames come from the `dtc_kinds`
// block of em_visual_rules.json; a base with a dedicated `dtc_${base}` node uses
// it, else the kind creates a Resource (ResourceNode). Adding a kind is
// a `dtc_kinds` entry (+ an SVG) — NO code change here.

/** Runtime node_types of the gated DTC authoring layer (from `dtc_nodes`). */
function dtcNodeTypes(): Set<string> {
  const section = (nodeDatamodel as { dtc_nodes?: Record<string, unknown> })
    .dtc_nodes;
  const out = new Set<string>();
  if (!section) return out;
  for (const cls of Object.keys(section)) {
    if (cls.startsWith("_")) continue;
    const nt = nodeTypeForClass(cls);
    if (nt) out.add(nt);
  }
  return out;
}

/** True when a node_type belongs to the gated DTC authoring layer (`dtc_nodes`).
 *  The DTC projection asks THIS — never a hardcoded prefix list — so a new DTC
 *  class in the datamodel joins the view with no code change. */
export function isDtcNodeType(nodeType: string | undefined): boolean {
  return !!nodeType && dtcNodeTypes().has(nodeType);
}

/** The DTC CHAIN edges — the ones a provenance walk may traverse — READ from the
 *  datamodel, which marks them `"dtc_role": "chain"` (connections 1.6.13).
 *
 *  This used to be `startsWith("dtc_")` in `views/dtc.ts`, with the comment «and
 *  whatever the datamodel adds next». That comment was the good intention that
 *  held the defect: it PRESUMED every future `dtc_*` edge would be chain. A
 *  `dtc_annotated_by` that was context would have been a corridor on the client
 *  and not on the node — two rules with one name, and the client's the one
 *  nobody would have thought to check.
 *
 *  The fix was not to align the prefix to the three names. It was to take the
 *  decision away from the client: the list travels with the datamodel, like
 *  everything else here, and both sides read it. Same discipline
 *  `isDtcNodeType` above already follows for classes.
 *
 *  The fallback is the historical three and never NOTHING: a vendored datamodel
 *  from before the marker would otherwise make the projection draw no chain at
 *  all, and a view that quietly shows one node is worse than one that draws what
 *  it always drew. */
const DTC_CHAIN_EDGES: Set<string> = (() => {
  const marked = new Set<string>();
  for (const [name, def] of Object.entries(EDGE_TYPES)) {
    if (def?.dtc_role === "chain") marked.add(name);
  }
  if (marked.size) return marked;
  return new Set(["dtc_had_input", "dtc_had_output", "dtc_derived_from"]);
})();

export function isDtcChainEdge(edgeType: string | undefined): boolean {
  return !!edgeType && DTC_CHAIN_EDGES.has(edgeType);
}

/** For a check that wants to see the list rather than ask about one name. */
export function dtcChainEdges(): string[] {
  return [...DTC_CHAIN_EDGES].sort();
}

const DTC_KINDS =
  (
    visualRules as unknown as {
      dtc_kinds?: Record<
        string,
        Record<string, { label?: string; glyph?: string }>
      >;
    }
  ).dtc_kinds ?? {};

export interface DtcKindItem {
  nodeType: string; // dtc_process | (input/output →) link (a Resource)
  kind: string; // photo | mesh | …
  label: string;
  glyph: string | null;
  /** true when creating this item yields a RESOURCE (ResourceNode) rather than a
   *  dedicated DTC node — the output facet (slice b): the DTC output is a file
   *  Resource, so it also gets a `resource_type`. */
  isResource: boolean;
}

/**
 * I generi di UN SOLO asse del vocabolario DTC — `acquisition`, `process`,
 * `input`, `output` — letti dal datamodel e **mai elencati a mano**.
 *
 * Serve a comporre un passo (DTCEMS2): un'origine sceglie fra i generi
 * dell'asse `acquisition`, un passo derivato fra quelli dell'asse `process`, e
 * sono due specie di evento che il vocabolario tiene separate da sempre.
 * `dtcAuthoringKinds` appiattisce gli assi perché alla tavolozza serve così;
 * qui l'asse è la domanda.
 *
 * **Il vocabolario non si allarga da qui.** Un genere nuovo è una voce in
 * `em_visual_rules.json` di s3Dgraphy più `sync-datamodels.sh` — mai una
 * stringa scritta in un campo dell'interfaccia, e mai un valore arrivato in un
 * corpo JSON (il bridge lo rifiuta di suo: sono due recinti sullo stesso campo).
 */
export function dtcKindsFor(
  axis: string,
  family?: string,
): Array<{ kind: string; label: string }> {
  // `input` is a READ ALIAS since em_visual_rules 1.6.22 (`_alias_of`): the
  // captures live in the `acquisition` axis, family `capture`, with the same
  // keys. Resolved here like s3dgraphy.utils.get_dtc_kinds, so a caller that
  // still asks the old axis gets the same kinds it always got.
  const alias = (DTC_KINDS[axis] as Record<string, unknown> | undefined)?._alias_of as
    | { axis?: string; family?: string }
    | undefined;
  if (alias?.axis && alias.axis !== axis) return dtcKindsFor(alias.axis, family ?? alias.family);
  const entries = DTC_KINDS[axis] ?? {};
  const out: Array<{ kind: string; label: string }> = [];
  for (const kind of Object.keys(entries)) {
    if (kind.startsWith("_")) continue;
    const e = entries[kind] as { label?: string; family?: string } | undefined;
    if (family && e?.family !== family) continue;
    out.push({ kind, label: dtcKindLabel(kind, e?.label) });
  }
  return out;
}

/** The sidecar's `dtc_kinds` section (translations 1.5): one `label[locale]`
 *  per kind, plus `family_<name>` for the families of an axis. */
const _DTC_TRANSLATIONS = (
  datamodelTranslations as {
    dtc_kinds?: Record<string, Record<string, Record<string, string | boolean>>>;
  }
).dtc_kinds ?? {};

function dtcTranslated(key: string, fallback: string): string {
  const loc = _DTC_TRANSLATIONS[key]?.label?.[getLocale()];
  return typeof loc === "string" && loc.trim() ? loc : fallback;
}

/** A DTC kind's label in the ACTIVE locale, then the rules' English label. */
export function dtcKindLabel(kind: string, fallback?: string): string {
  if (fallback === undefined) {
    for (const base of Object.keys(DTC_KINDS)) {
      const e = (DTC_KINDS[base] ?? {})[kind];
      if (!base.startsWith("_") && e?.label) { fallback = e.label; break; }
    }
  }
  return dtcTranslated(kind, fallback ?? kind);
}

/** The families of one axis, in the datamodel's order (`_families`), with their
 *  label in the active locale: `acquisition` → capture, retrieval. */
export function dtcFamiliesOf(axis: string): Array<{ family: string; label: string }> {
  const fams = (DTC_KINDS[axis] as Record<string, unknown> | undefined)?._families as
    | Record<string, { label?: string }>
    | undefined;
  return Object.entries(fams ?? {}).map(([family, f]) => ({
    family,
    label: dtcTranslated(`family_${family}`, f?.label ?? family),
  }));
}

/** The family a kind of the axis declares (`capture` | `retrieval` for the
 *  acquisition), or undefined. Read from the vocabulary, never written. */
export function dtcKindFamily(kind: string, axis = "acquisition"): string | undefined {
  const e = (DTC_KINDS[axis] ?? {})[kind] as { family?: string } | undefined;
  return e?.family;
}

/** The DTC authoring palette, fully data-driven: one entry per (base kind) ×
 *  (specific kind) from `dtc_kinds`. A base backed by a dedicated DTC node_type
 *  (`dtc_${base}`) creates that node; a base WITHOUT one (the OUTPUT, slice b —
 *  DTCOutputNode retired) creates a RESOURCE = the ResourceNode. Empty when the
 *  datamodel carries no DTC profile. */
export function dtcAuthoringKinds(): DtcKindItem[] {
  const types = dtcNodeTypes();
  const resourceNt = nodeTypeForClass("ResourceNode"); // the Resource node ("resource")
  const out: DtcKindItem[] = [];
  for (const base of Object.keys(DTC_KINDS)) {
    if (base.startsWith("_")) continue;
    const dedicated = `dtc_${base}`;
    const hasNode = types.has(dedicated);
    const nodeType = hasNode ? dedicated : resourceNt;
    if (!nodeType) continue; // no dedicated node AND no Resource type available
    const entries = DTC_KINDS[base] ?? {};
    for (const kind of Object.keys(entries)) {
      if (kind.startsWith("_")) continue;
      const e = entries[kind] ?? {};
      out.push({
        nodeType,
        kind,
        label: dtcKindLabel(kind, e.label ?? kind),
        glyph: e.glyph ?? null,
        isResource: !hasNode,
      });
    }
  }
  return out;
}

// flat kind → glyph basename (kinds are unique across the input/process/output
// bases), so a glyph resolves from a node's `data.dtc_kind` regardless of its
// node_type — covers the dtc_* chunks AND the output Resource (a ResourceNode).
const DTC_KIND_GLYPH = new Map<string, string>();
for (const base of Object.keys(DTC_KINDS)) {
  if (base.startsWith("_")) continue;
  for (const [kind, e] of Object.entries(DTC_KINDS[base] ?? {})) {
    if (kind.startsWith("_")) continue;
    if (e?.glyph) DTC_KIND_GLYPH.set(kind, e.glyph);
  }
}

/** Glyph basename for a node's `data.dtc_kind` — data-driven from `dtc_kinds`;
 *  null when there is no kind / no glyph. Resolves for the dtc_* chunks and for
 *  the output Resource (ResourceNode) alike, keyed purely on the kind. */
export function dtcGlyphName(dtcKind: string | undefined): string | null {
  return (dtcKind && DTC_KIND_GLYPH.get(dtcKind)) || null;
}

/** The single edge type the datamodel permits between two node_types, or
 *  undefined if none (or, defensively, the first when several qualify). Reads
 *  `allowed_connections` — no edge-name literals in caller code. */
export function edgeTypeFor(
  sourceType: string | undefined,
  targetType: string | undefined,
): string | undefined {
  return allowedEdgeTypes(sourceType, targetType)[0];
}

// TRAD1 · multilingual descriptions from the vendored sidecar (keyed by class).
// en is the source; other langs are translation surface with validated_<lang>.
const _TRANSLATIONS = (
  datamodelTranslations as {
    entries?: Record<string, Record<string, Record<string, string | boolean>>>;
  }
).entries ?? {};

/** The datamodel description of a node type in the ACTIVE locale, English
 *  fallback (TRAD1). Chain: sidecar[class].description[locale] → sidecar en →
 *  the datamodel's own English string (which the sidecar's en mirrors). */
export function typeDescription(nodeType: string | undefined): string {
  // MICRO-PT66 · a CIDOC entity: the first sentence of its class's scope note
  if (isCidocClass(nodeType)) return cidocClassInfo(nodeType)?.note ?? "";
  const className = TYPE_TO_CLASS.get(nodeType ?? "");
  if (!className) return "";
  // MICRO-PT32 · EMBARGO · as `typeLabel`: the lab's words for the type (the
  // datamodel's definition still says «Functional Unit»)
  // MICRO-PT106 · …and the community's NEUTRAL words for a type under embargo
  // (`pt106.typeDescription.<class>`, open texts): never the datamodel's «Functional Unit»
  const over = t(`typeDescription.${className}`, undefined, "") || t(`pt106.typeDescription.${className}`, undefined, "");
  if (over) return over;
  const field = _TRANSLATIONS[className]?.description;
  if (field) {
    const loc = field[getLocale()];
    if (typeof loc === "string" && loc.trim()) return loc;
    const en = field.en;
    if (typeof en === "string" && en.trim()) return en;
  }
  return CLASS_ENTRIES[className]?.description || "";
}

/** The human label of a node type in the ACTIVE locale (TRAD1): the sidecar's
 *  `label[locale]`, then its English, then the datamodel's own `label`
 *  (`nodeLabel`). The «Aggiungi» menu says «Estrattore» in Italian because the
 *  datamodel says so, not because a UI string does. */
export function typeLabel(nodeType: string): string {
  // MICRO-PT66 · a CIDOC entity reads as its class («E57 Material»), not as
  // «CIDOC entity»: the class is what the node is
  if (isCidocClass(nodeType)) return cidocClassLabel(nodeType);
  const className = TYPE_TO_CLASS.get(nodeType);
  // MICRO-PT32 (E.D., 9 Dec 2026, 14:47) · EMBARGO · the interface's word for a
  // type whose datamodel label is not the one shown — the FunctionalUnitNodeGroup
  // is a «work»: «unità funzionale» leaves the interface, the technical name
  // stays. The words are the lab's texts (`typeLabel.<class>` in i18n.ts
  // LAB_TEXTS): the community build has none and reads the datamodel's label.
  // MICRO-PT106 (E.D., 23 Dec 2026) · the works under embargo again: a work a
  // file already holds is read in the community under a NEUTRAL name
  // (`pt106.typeLabel.<class>`, open texts), the lab's word winning in the lab
  const over = className ? t(`typeLabel.${className}`, undefined, "") || t(`pt106.typeLabel.${className}`, undefined, "") : "";
  if (over) return over;
  const field = className ? _TRANSLATIONS[className]?.label : undefined;
  if (field) {
    const loc = field[getLocale()];
    if (typeof loc === "string" && loc.trim()) return loc;
  }
  return nodeLabel(nodeType);
}

function intersects(allowed: string[] | undefined, anc: string[]): boolean {
  if (!allowed || !allowed.length) return false;
  return allowed.some((a) => anc.includes(a));
}

const ALLOWED_MEMO = new Map<string, string[]>();   // MICRO-PF2 · see allowedEdgeTypes

/**
 * Edge types permitted from a source node_type to a target node_type,
 * specific rules only (generic_connection excluded).
 */
export function allowedEdgeTypes(
  sourceType: string | undefined,
  targetType: string | undefined,
): string[] {
  // MICRO-PF2 · a pure function of the two types over the vendored datamodel
  // (module constants, as `classAncestors` above): the issues ask it once per
  // EDGE at every change (11 626 on the Basilica, a few dozen distinct pairs).
  // Remembered per pair; a copy goes out, so a caller may keep or edit its own.
  const key = `${sourceType ?? ""}\u0000${targetType ?? ""}`;
  let hit = ALLOWED_MEMO.get(key);
  if (!hit) { hit = allowedEdgeTypesNow(sourceType, targetType); ALLOWED_MEMO.set(key, hit); }
  return hit.slice();
}
function allowedEdgeTypesNow(
  sourceType: string | undefined,
  targetType: string | undefined,
): string[] {
  const sa = ancestorsOf(sourceType);
  const ta = ancestorsOf(targetType);
  const out: string[] = [];
  for (const [name, def] of Object.entries(EDGE_TYPES)) {
    if (name === GENERIC_EDGE) continue;
    // 1.6.20 · a spelling is not a relation of its own: the menu offers the
    // canonical name only, and a validator still sees the relation through it.
    if (def.spelling_of) continue;
    const ac = def.allowed_connections;
    if (!ac) continue;
    if (!intersects(ac.source, sa) || !intersects(ac.target, ta)) continue;
    // BUGFIX-CONN · a node type may DENY specific edges its CLASS would otherwise
    // allow (`denied_edges`, the blacklist mirror of `allowed_edges`). Unlike the
    // scoped `allowed_edges` whitelist below, this is NOT gated on the edge family
    // — it names exact edges to withhold, so a subtype can say LESS than its
    // parent for one edge without leaving the class hierarchy (e.g. an
    // ExtractorNode/CombinerNode does not offer has_visual_reference, even though
    // their parent ParadataNode is a listed source).
    const deniedBySource = sourceType ? NODE_RESTRICTIONS[sourceType]?.denied_edges : undefined;
    const deniedByTarget = targetType ? NODE_RESTRICTIONS[targetType]?.denied_edges : undefined;
    if (deniedBySource?.includes(name) || deniedByTarget?.includes(name)) continue;
    // POL5 · a restricted type narrows the unit-to-unit relations, at EITHER end:
    // "USN cuts US" is as wrong as "US cuts USN".
    if (isUnitToUnitEdge(def)) {
      const blocked = [sourceType, targetType].some((t) => {
        const allow = t ? NODE_RESTRICTIONS[t]?.allowed_edges : undefined;
        return !!allow && !allow.includes(name);
      });
      if (blocked) continue;
    }
    out.push(name);
  }
  return out;
}

export type ConnectValidity = "valid" | "generic" | "invalid";

/**
 * Connections 1.6.51 (E.D., 28 Oct 2026) · the edges `source → target` the
 * datamodel READS but no tool creates: `allowed_connections.read_only_sources`.
 * An old file keeps them and validation accepts them (they are still in
 * `allowedEdgeTypes`); a menu never offers them. Today: a PropertyNode →
 * DocumentNode `has_documentation` (BUGFIX-CONN3), whose chain goes through
 * the extractor.
 */
export function readOnlyEdgeTypes(
  sourceType: string | undefined,
  targetType: string | undefined,
): string[] {
  const sa = ancestorsOf(sourceType);
  const ta = ancestorsOf(targetType);
  return Object.entries(EDGE_TYPES)
    .filter(([, def]) => {
      const ac = def.allowed_connections;
      return !!ac?.read_only_sources?.length
        && intersects(ac.read_only_sources, sa) && intersects(ac.target, ta);
    })
    .map(([name]) => name);
}

export function connectValidity(
  sourceType: string | undefined,
  targetType: string | undefined,
): ConnectValidity {
  if (allowedEdgeTypes(sourceType, targetType).length) return "valid";
  const g = EDGE_TYPES[GENERIC_EDGE]?.allowed_connections;
  const ok =
    g &&
    intersects(g.source, ancestorsOf(sourceType)) &&
    intersects(g.target, ancestorsOf(targetType));
  return ok ? "generic" : "invalid";
}

/**
 * The canonical name of an edge type: an older spelling (`spelling_of`) reads as
 * the relation it spells, anything else is itself. Read off the datamodel, so a
 * third spelling added in s3Dgraphy needs no edit here.
 */
export function canonicalEdgeType(edgeType: string | undefined): string {
  const t = edgeType ?? "";
  return EDGE_TYPES[t]?.spelling_of ?? t;
}

/** Every name accepted for the relation `edgeType` spells (itself included) —
 *  the TS twin of s3Dgraphy's `ConnectionsDatamodel.spellings()`. A reverse is
 *  NOT a spelling: `overlies` → {overlies}. */
export function edgeSpellings(edgeType: string): Set<string> {
  const canonical = canonicalEdgeType(edgeType);
  const out = new Set<string>([canonical]);
  for (const [name, def] of Object.entries(EDGE_TYPES))
    if (def.spelling_of === canonical) out.add(name);
  return out;
}

/** Symmetric per the datamodel: an explicit `reverse: null`. */
export function isSymmetricEdgeType(edgeType: string | undefined): boolean {
  const def = EDGE_TYPES[canonicalEdgeType(edgeType)];
  return !!def && "reverse" in def && def.reverse === null;
}

/**
 * One key per RELATION: the canonical name plus the pair — unordered when the
 * relation is symmetric (a bond between A and B is one bond, whichever end it
 * was written from). Two edges with the same key say the same thing.
 */
export function relationKey(e: {
  source: string;
  target: string;
  edge_type?: string;
}): string {
  const t = canonicalEdgeType(e.edge_type);
  // generic_connection has no reverse either, but its verso is the author's
  const unordered = isSymmetricEdgeType(t) && t !== GENERIC_EDGE;
  const [a, b] =
    unordered && e.target < e.source
      ? [e.target, e.source]
      : [e.source, e.target];
  return `${t}\u0000${a}\u0000${b}`;
}

/**
 * The VIEW of an edge list with one edge per relation. The document keeps every
 * edge it was given (a spelling is accepted when read); only what is DRAWN is
 * collapsed, so a pair written `bonded_to` and `is_bonded_to` shows one line.
 * The canonically-spelled edge wins when present, else the first; order is the
 * order of first appearance. `generic_connection` is left alone: its direction
 * is the author's, even though the datamodel gives it no reverse.
 */
export function collapseSpellings<
  E extends { source: string; target: string; edge_type?: string },
>(edges: readonly E[]): E[] {
  const slot = new Map<string, number>();
  const out: E[] = [];
  for (const e of edges) {
    if ((e.edge_type ?? "") === GENERIC_EDGE) {
      out.push(e);
      continue;
    }
    const k = relationKey(e);
    const at = slot.get(k);
    if (at === undefined) {
      slot.set(k, out.length);
      out.push(e);
    } else if (
      out[at].edge_type !== canonicalEdgeType(out[at].edge_type) &&
      e.edge_type === canonicalEdgeType(e.edge_type)
    ) {
      out[at] = e; // prefer the canonical spelling
    }
  }
  return out;
}

/** What «Uniforma le grafie» does to ONE edge written under an older spelling.
 *  `duplicate`: the canonical edge already stands, same two nodes, same verso.
 *  `duplicate-reversed`: it stands from the other end — the same bond, since a
 *  spelling only ever names a symmetric relation (s3Dgraphy's loader refuses a
 *  `spelling_of` on a directed one). `respell`: no canonical edge yet — the old
 *  one is replaced by one with the canonical name. */
export type SpellingStepKind = "duplicate" | "duplicate-reversed" | "respell";

export interface SpellingStep<E> {
  edge: E;
  canonical: string;
  kind: SpellingStepKind;
}

export interface SpellingPlan<E> {
  steps: SpellingStep<E>[];
  /** older spelling → how many edges carry it */
  bySpelling: Record<string, number>;
  duplicates: number;
  reversed: number;
  respelled: number;
}

/**
 * The plan of «Uniforma le grafie»: every edge whose `edge_type` is an older
 * spelling (`spelling_of`, read off the datamodel — no list here), and what
 * becomes of it. Pure, so the count shown BEFORE acting is the very plan that
 * is then applied. Walks in document order; an edge respelled earlier in the
 * walk counts as present for the ones after it, so two old edges of one bond
 * leave one canonical edge, not two.
 */
export function planUniformSpellings<
  E extends { source: string; target: string; edge_type?: string },
>(edges: readonly E[]): SpellingPlan<E> {
  const triple = (s: string, t: string, b: string): string =>
    `${s}\u0000${t}\u0000${b}`;
  const exact = new Set<string>();
  const relations = new Set<string>();
  for (const e of edges) {
    const t = e.edge_type ?? "";
    if (canonicalEdgeType(t) !== t) continue;
    exact.add(triple(e.source, t, e.target));
    relations.add(relationKey(e));
  }
  const plan: SpellingPlan<E> = {
    steps: [], bySpelling: {}, duplicates: 0, reversed: 0, respelled: 0,
  };
  for (const e of edges) {
    const t = e.edge_type ?? "";
    const canonical = canonicalEdgeType(t);
    if (canonical === t) continue;
    plan.bySpelling[t] = (plan.bySpelling[t] ?? 0) + 1;
    const k = relationKey(e);
    let kind: SpellingStepKind;
    if (exact.has(triple(e.source, canonical, e.target))) {
      kind = "duplicate";
      plan.duplicates++;
    } else if (relations.has(k)) {
      kind = "duplicate-reversed";
      plan.reversed++;
    } else {
      kind = "respell";
      plan.respelled++;
      exact.add(triple(e.source, canonical, e.target));
      relations.add(k);
    }
    plan.steps.push({ edge: e, canonical, kind });
  }
  return plan;
}

/** A property the datamodel declares as an ELEMENT OF THE NODE (`kind:
 *  "node_element"`, node datamodel 1.6.9 — today only `definition`): it lives
 *  in `data.<field>` (`em_json`), not on a PropertyNode. */
export interface NodeElementRule {
  field: string;
  value?: string;
  em_json?: string;
  description?: string;
}

// class name → its hand-authored `properties`, from every section of the node
// datamodel (entries carry `class`; subtypes nest under `subtypes`).
const CLASS_PROPERTIES = new Map<string, Record<string, unknown>>();
(function index(v: unknown): void {
  if (!v || typeof v !== "object" || Array.isArray(v)) return;
  const o = v as Record<string, unknown>;
  if (typeof o.class === "string" && o.properties && typeof o.properties === "object")
    CLASS_PROPERTIES.set(o.class, o.properties as Record<string, unknown>);
  for (const child of Object.values(o)) index(child);
})(nodeDatamodel);

/**
 * The node elements a node_type carries, INHERITED up its class chain — the
 * same walk s3Dgraphy's `get_node_element_rule` does over the MRO: the first
 * class that declares a field as an OBJECT answers; the string entries
 * (`"name": "P1_is_identified_by"`) are mapping notes and are skipped.
 */
export function nodeElements(nodeType: string | undefined): NodeElementRule[] {
  const out: NodeElementRule[] = [];
  const seen = new Set<string>();
  for (const cls of ancestorsOf(nodeType)) {
    const props = CLASS_PROPERTIES.get(cls);
    if (!props) continue;
    for (const [field, rule] of Object.entries(props)) {
      if (seen.has(field) || !rule || typeof rule !== "object") continue;
      const r = rule as Record<string, unknown>;
      if (r.kind !== "node_element") continue;
      seen.add(field);
      out.push({
        field,
        value: typeof r.value === "string" ? r.value : undefined,
        em_json: typeof r.em_json === "string" ? r.em_json : undefined,
        description: typeof r.description === "string" ? r.description : undefined,
      });
    }
  }
  return out;
}

/** MICRO-PT2 · the terms of an enum node element (`values`, from the class
 *  chain as `nodeElements` walks it) and whether its vocabulary is OPEN
 *  (`open: true`: a term not listed is kept, never refused — data.pattern_role,
 *  node datamodel 1.6.60). Null: no such enum element. */
export function nodeElementTerms(nodeType: string | undefined, field: string): { terms: string[]; open: boolean } | null {
  for (const cls of ancestorsOf(nodeType)) {
    const rule = CLASS_PROPERTIES.get(cls)?.[field];
    if (!rule || typeof rule !== "object") continue;
    const r = rule as Record<string, unknown>;
    if (r.kind !== "node_element" || r.value !== "enum" || !r.values || typeof r.values !== "object") return null;
    return { terms: Object.keys(r.values as Record<string, unknown>), open: r.open === true };
  }
  return null;
}

/**
 * `(concept, label)` of a concept-valued element — the TS twin of s3Dgraphy's
 * `definition_parts`: `{concept, label}`; a bare IRI string is a concept with no
 * label; any other string is a label with NO concept (nothing is invented).
 */
export function conceptParts(value: unknown): { concept: string; label: string } {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const o = value as Record<string, unknown>;
    return {
      concept: typeof o.concept === "string" ? o.concept.trim() : "",
      label: typeof o.label === "string" ? o.label.trim() : "",
    };
  }
  if (typeof value === "string") {
    const v = value.trim();
    // exactly Python's prefixes, so the two readers split the same strings
    return ["http://", "https://", "urn:"].some((p) => v.startsWith(p))
      ? { concept: v, label: "" }
      : { concept: "", label: v };
  }
  return { concept: "", label: "" };
}

export function edgeTypeLabel(edgeType: string): string {
  return EDGE_TYPES[edgeType]?.label ?? edgeType;
}

/** The sidecar's `edge_types` section (translations 1.3, 29 set 2026): one
 *  `label[locale]` per edge type, next to the menu phrases `phrases.ts` reads. */
const _EDGE_TRANSLATIONS = (
  datamodelTranslations as {
    edge_types?: Record<string, Record<string, Record<string, string | boolean>>>;
  }
).edge_types ?? {};

/** LEGENDA · the human label of an edge type in the ACTIVE locale: the
 *  translations sidecar's `edge_types[e].label[locale]` (1.3), then an older
 *  `entries[e]` of the same shape, then the datamodel's own English `label`,
 *  then the edge_type itself. */
export function edgeLabel(edgeType: string): string {
  // MICRO-PT32 · EMBARGO · as `typeLabel`: «is in work» (lab texts only)
  // MICRO-PT106 · the community's neutral word (`pt106.edgeLabel.<edge>`)
  const over = t(`edgeLabel.${edgeType}`, undefined, "") || t(`pt106.edgeLabel.${edgeType}`, undefined, "");
  if (over) return over;
  for (const field of [_EDGE_TRANSLATIONS[edgeType]?.label, _TRANSLATIONS[edgeType]?.label]) {
    const loc = field?.[getLocale()];
    if (typeof loc === "string" && loc.trim()) return loc;
  }
  return edgeTypeLabel(edgeType);
}

export function edgeTypeDescription(edgeType: string): string {
  return EDGE_TYPES[edgeType]?.description ?? "";
}

/** All specific edge type names (excludes the generic connection). Lets callers
 *  derive edge-class sets from the datamodel instead of hardcoding names. */
export function edgeTypeNames(): string[] {
  return Object.keys(EDGE_TYPES).filter((n) => n !== GENERIC_EDGE);
}

/** Raw declared endpoint CLASS names of an edge type, VERBATIM from the
 *  datamodel's `allowed_connections` (NOT expanded to ancestors — the caller
 *  that needs "target is exactly these classes" must see the declared set, not
 *  every ancestor up to Node). */
export function edgeEndpointsRaw(edgeType: string): {
  source: string[];
  target: string[];
} {
  const ac = EDGE_TYPES[edgeType]?.allowed_connections;
  return { source: ac?.source ?? [], target: ac?.target ?? [] };
}

/** A datamodel CLASS name and its ancestors, nearest first, up to "Node". */
export function classAncestorsOf(className: string): string[] {
  return classAncestors(className);
}

/** True when a datamodel CLASS name (not a node_type) is `ancestor` or one of
 *  its subclasses — the class hierarchy of the node registry, walked by name. */
export function classIsA(className: string, ancestor: string): boolean {
  return classAncestors(className).includes(ancestor);
}

/** node_types whose class ancestry includes the given class name. */
export function typesOfClass(className: string): string[] {
  return [...TYPE_TO_CLASS_MAP.keys()].filter((t) =>
    ancestorsOf(t).includes(className),
  );
}

export function isGroupType(nodeType: string | undefined): boolean {
  return ancestorsOf(nodeType).includes("GroupNode");
}

export function isStratigraphicType(nodeType: string | undefined): boolean {
  return ancestorsOf(nodeType).includes("StratigraphicNode");
}

/** Reasoning-chain (paradata) node: property / extractor / combiner / document. */
export function isParadataType(nodeType: string | undefined): boolean {
  return ancestorsOf(nodeType).includes("ParadataNode");
}

/** Continuity node (BR) — the boundary marker of a unit's life-span. */
export function isContinuityType(nodeType: string | undefined): boolean {
  return ancestorsOf(nodeType).includes("ContinuityNode");
}

/** The `family` the node datamodel declares for a stratigraphic subtype
 *  (`stratigraphic_nodes › StratigraphicNode › subtypes › <type> › family`):
 *  "real" | "virtual" | null (BR, SE, any other type) — s3Dgraphy's
 *  `classification.get_family`, one source (MICRO-C-CORREZIONI-ED). */
const _SUBTYPE_FAMILY: Record<string, string | undefined> = Object.fromEntries(
  Object.entries((nodeDatamodel as unknown as {
    stratigraphic_nodes?: { StratigraphicNode?: { subtypes?: Record<string, { family?: string }> } };
  }).stratigraphic_nodes?.StratigraphicNode?.subtypes ?? {}).map(([k, v]) => [k, v?.family]));
export function unitFamily(nodeType: string | undefined): "real" | "virtual" | null {
  const f = nodeType ? _SUBTYPE_FAMILY[nodeType] : undefined;
  return f === "real" || f === "virtual" ? f : null;
}

/** Virtual stratigraphic unit — detected from the datamodel class names
 *  (VirtualStratigraphicUnit / …VirtualSpecialFindUnit / SeriesOf…Virtual…),
 *  so it also covers VSF and the virtual series, not just USVn/USVs. */
export function isVirtualType(nodeType: string | undefined): boolean {
  return ancestorsOf(nodeType).some((c) => c.includes("Virtual"));
}

/**
 * The narrative embed view types, from the datamodel
 * (`narrative_nodes.NarrativeNode.valid_view_types`).
 *
 * One vocabulary, owned by s3Dgraphy — not a hand-written list that has to be
 * remembered when a term is renamed. Order is the datamodel's, which is the
 * order the author sees in the menu.
 */
export function narrativeViewTypes(): string[] {
  const dm = nodeDatamodel as unknown as {
    narrative_nodes?: Record<string, { valid_view_types?: Record<string, string> }>;
  };
  const declared = dm.narrative_nodes?.NarrativeNode?.valid_view_types;
  return declared ? Object.keys(declared) : [];
}

/** What the datamodel says a view type shows — straight into the tooltip of the
 *  block's view-type picker, so the author reads the definition, not a guess. */
export function narrativeViewTypeDescription(viewType: string): string {
  const dm = nodeDatamodel as unknown as {
    narrative_nodes?: Record<string, { valid_view_types?: Record<string, string> }>;
  };
  return dm.narrative_nodes?.NarrativeNode?.valid_view_types?.[viewType] ?? "";
}

// ── resource types (ResourceNode) ────────────────────────────────────────────────
// A resource's *kind* — image, document, 3d_model, … — is a vocabulary the
// datamodel owns (`reference_nodes.ResourceNode.resource_types`: kind → extensions),
// and it is the same table `s3dgraphy.resources.classify_resource_type` reads on
// the Python side. So: no second list of extensions in the UI. The previews
// (N10) and the 3D embed (N9) both ask this.
const RESOURCE_TYPES: Record<string, string[]> =
  ((
    nodeDatamodel as unknown as {
      reference_nodes?: Record<string, { resource_types?: Record<string, string[]> }>;
    }
  ).reference_nodes?.ResourceNode?.resource_types) ?? {};

const EXT_TO_RESOURCE_TYPE = new Map<string, string>();
for (const [kind, exts] of Object.entries(RESOURCE_TYPES))
  for (const ext of exts) EXT_TO_RESOURCE_TYPE.set(ext.toLowerCase(), kind);

/**
 * Classify a filename / locator into an EM resource type, by extension.
 *
 * Mirrors `classify_resource_type` (s3Dgraphy): the extension table is the
 * datamodel's, and "unknown" is a legitimate answer rather than a guess. Query
 * strings and fragments are stripped first — a locator is not a filename.
 */
export function resourceTypeOfLocator(locator: string | undefined): string {
  const clean = String(locator ?? "").split(/[?#]/)[0];
  const base = clean.split(/[\\/]/).pop() ?? "";
  if (!base.includes(".")) return "unknown";
  const ext = base.slice(base.lastIndexOf(".") + 1).toLowerCase();
  return EXT_TO_RESOURCE_TYPE.get(ext) ?? "unknown";
}

/** The resource types that are 3D geometry — read off the datamodel's own kind
 *  names, so a new 3D kind added there is 3D here too. `proxy_model` (glb) and
 *  `3d_model` (gltf/obj/…) both qualify; point clouds do not (ATON loads meshes
 *  in the preview app, not e57/las). */
export function is3dResourceType(resourceType: string | undefined): boolean {
  const t = String(resourceType ?? "");
  return Object.keys(RESOURCE_TYPES).includes(t) && /model/.test(t);
}

/** Union of the node classes (with ancestry) an edge type may connect —
 *  from the datamodel `allowed_connections`. Used to categorise edges
 *  (epoch / paradata / stratigraphic) without hardcoding edge names. */
export function edgeEndpointClasses(edgeType: string | undefined): Set<string> {
  const ac = EDGE_TYPES[edgeType ?? ""]?.allowed_connections;
  const out = new Set<string>();
  for (const c of [...(ac?.source ?? []), ...(ac?.target ?? [])])
    for (const a of classAncestors(c)) out.add(a);
  return out;
}

// ── the genres of a US (node datamodel 1.6.12–1.6.13) ─────────────────────────
// `US.properties.stratigraphic_kind`: masonry, coating. USM and USR/USS are
// recording PRACTICES, not types (E.D., 30 Sep 2026): the node IS a US, and the
// genre is an element of it. The EM colours do not change with the genre; the
// glyph gets a DECORATOR — the letter of its default code after the «US» of the
// type (USM → M, USR → R), read here, never written in the UI.
interface StratigraphicKindRule {
  values?: Record<string, string>;
  labels?: Record<string, string>;
  codes?: Record<string, string[]>;
  default_code?: Record<string, string>;
}
const _US_KIND_RULE: StratigraphicKindRule = ((nodeDatamodel as unknown as {
  stratigraphic_nodes?: { StratigraphicNode?: { subtypes?: { US?: {
    abbreviation?: string; properties?: { stratigraphic_kind?: StratigraphicKindRule } } } } };
}).stratigraphic_nodes?.StratigraphicNode?.subtypes?.US?.properties?.stratigraphic_kind) ?? {};
const _KIND_TRANSLATIONS = (
  datamodelTranslations as {
    stratigraphic_kinds?: Record<string, { label?: Record<string, string | boolean> }>;
  }
).stratigraphic_kinds ?? {};

// MICRO-LG11 · a unit WITHOUT a number (node datamodel 1.6.55, StratigraphicNode
// `data.unnumbered`): recognised and recorded, its number not assigned yet. The
// label is the datamodel's (translations, section `node_elements`), never a word
// of this interface; no number is ever invented — a person assigns it.
const _NODE_ELEMENT_TRANSLATIONS = (
  datamodelTranslations as { node_elements?: Record<string, Record<string, Record<string, string | boolean>>> }
).node_elements ?? {};

/** The unit is declared without a number (`data.unnumbered`). */
export function isUnnumbered(node: { data?: unknown } | null | undefined): boolean {
  const v = (node?.data as Record<string, unknown> | undefined)?.unnumbered;
  return v === true || v === "true";
}

/** A field (`label`, `description`, `scope_note`) of a node element in the
 *  active locale (translations, `node_elements`), then English, then "". */
export function nodeElementText(name: string, field = "label"): string {
  const fe = _NODE_ELEMENT_TRANSLATIONS[name]?.[field];
  const loc = fe?.[getLocale()] ?? fe?.[getLocale().split("-")[0]];
  if (typeof loc === "string" && loc.trim()) return loc;
  const en = fe?.en;
  return typeof en === "string" ? en : "";
}

// DEV30 A3 · the PACKAGINGS of a resource (file, file_set, directory, archive,
// datablock): their vocabulary is the datamodel's (`ResourceNode.properties.
// packaging` values/labels, node datamodel 1.6.24) and their names in each
// language are the translations' (section `packagings`), read like the
// stratigraphic kinds — never words of this interface.
const _PACKAGING_RULE: { values?: Record<string, string>; labels?: Record<string, string> } = ((nodeDatamodel as unknown as {
  reference_nodes?: { ResourceNode?: { properties?: { packaging?: { values?: Record<string, string>; labels?: Record<string, string> } } } };
}).reference_nodes?.ResourceNode?.properties?.packaging) ?? {};
const _PACKAGING_TRANSLATIONS = (
  datamodelTranslations as { packagings?: Record<string, { label?: Record<string, string | boolean> }> }
).packagings ?? {};

/** The packagings the datamodel declares, in its order. */
export function packagings(): string[] {
  return Object.keys(_PACKAGING_RULE.values ?? {});
}

/** A packaging's name in the active locale (translations, `packagings`), then
 *  the datamodel's English label, then the value itself. */
export function packagingName(p: string): string {
  const loc = _PACKAGING_TRANSLATIONS[p]?.label?.[getLocale()];
  if (typeof loc === "string" && loc.trim()) return loc;
  const en = _PACKAGING_TRANSLATIONS[p]?.label?.en;
  return _PACKAGING_RULE.labels?.[p] ?? (typeof en === "string" ? en : p);
}

// MICRO-TIMBRA-MASTER · the two KINDS OF MASTER (very_high_resolution,
// complete): the datamodel's (`ResourceNode.properties.master_kind`, node
// datamodel 1.6.42) with their names in the translations (`master_kinds`)
const _MASTER_KIND_RULE: { values?: Record<string, string>; labels?: Record<string, string> } = ((nodeDatamodel as unknown as {
  reference_nodes?: { ResourceNode?: { properties?: { master_kind?: { values?: Record<string, string>; labels?: Record<string, string> } } } };
}).reference_nodes?.ResourceNode?.properties?.master_kind) ?? {};
const _MASTER_KIND_TRANSLATIONS = (
  datamodelTranslations as { master_kinds?: Record<string, { label?: Record<string, string | boolean> }> }
).master_kinds ?? {};

/** The kinds of master the datamodel declares, in its order. */
export function masterKinds(): string[] {
  return Object.keys(_MASTER_KIND_RULE.values ?? {});
}

/** A kind of master's name in the active locale, then the datamodel's English
 *  label, then the value itself. */
export function masterKindName(k: string): string {
  const loc = _MASTER_KIND_TRANSLATIONS[k]?.label?.[getLocale()];
  if (typeof loc === "string" && loc.trim()) return loc;
  return _MASTER_KIND_RULE.labels?.[k] ?? k;
}

/** The genres the datamodel declares for a US, in its order. */
export function stratigraphicKinds(): string[] {
  return Object.keys(_US_KIND_RULE.values ?? {});
}

/** A genre's label in the active locale (translations, section
 *  `stratigraphic_kinds`), then the datamodel's English label, then the value. */
export function stratigraphicKindLabel(kind: string): string {
  const loc = _KIND_TRANSLATIONS[kind]?.label?.[getLocale()];
  if (typeof loc === "string" && loc.trim()) return loc;
  return _US_KIND_RULE.labels?.[kind] ?? kind;
}

// MICRO-SERVSF-FINE-ISTANZE p.2 · the TYPE of the end of a unit (a BR's
// `data.end_reason`, node datamodel 1.6.36): its label in the active locale,
// from the translations' `end_reasons` (1.14), else the datamodel's English
// label. The list and the default are `continuity.ts`'s (END_REASONS), read
// from the same entry.
const _END_TRANSLATIONS = (
  datamodelTranslations as { end_reasons?: Record<string, { label?: Record<string, string | boolean> }> }
).end_reasons ?? {};
const _END_LABELS = ((nodeDatamodel as unknown as {
  stratigraphic_nodes?: { StratigraphicNode?: { subtypes?: { BR?: { properties?: {
    end_reason?: { labels?: Record<string, string> } } } } } };
}).stratigraphic_nodes?.StratigraphicNode?.subtypes?.BR?.properties?.end_reason?.labels) ?? {};
export function endReasonLabel(reason: string): string {
  const loc = _END_TRANSLATIONS[reason]?.label?.[getLocale()];
  if (typeof loc === "string" && loc.trim()) return loc;
  const en = _END_TRANSLATIONS[reason]?.label?.en;
  if (typeof en === "string" && en.trim()) return en;
  return _END_LABELS[reason] ?? reason;
}

/** The decorator's letter: the default code minus the «US» it shares with the
 *  type (`default_code.masonry` = USM → «M», `coating` = USR → «R»). */
export function stratigraphicKindLetter(kind: string): string {
  const code = _US_KIND_RULE.default_code?.[kind] ?? "";
  const letter = code.startsWith("US") ? code.slice(2) : code;
  return letter.slice(0, 1).toUpperCase();
}

/** The genre a node carries — only a known value of the datamodel counts. */
export function stratigraphicKindOf(node: { data?: unknown } | null | undefined): string | null {
  const k = (node?.data as Record<string, unknown> | undefined)?.stratigraphic_kind;
  return typeof k === "string" && k in (_US_KIND_RULE.values ?? {}) ? k : null;
}

// FONTE · the words of the reasoning between properties (la proprietà come
// fonte, connections 1.6.37): the block `paradata_reasoning` of the connections
// datamodel in canonical English (`label`, `description`, placeholders in
// braces), their translations in the section `reasoning` of
// `datamodel_translations.json` (1.8). EM language, never words of this
// interface: «da {owner}», «La fonte è cambiata», «Dichiara l'eredità»…
const _REASONING = ((connections as unknown as {
  paradata_reasoning?: Record<string, { label?: string; description?: string } | string>;
}).paradata_reasoning) ?? {};
const _REASONING_TR = ((datamodelTranslations as unknown as {
  reasoning?: Record<string, { label?: Record<string, string | boolean>; description?: Record<string, string | boolean> }>;
}).reasoning) ?? {};

/** A word of the reasoning (`instance_badge`, `source_changed`…) in the
 *  active locale, then English, its placeholders filled. */
export function reasoningText(word: string, field: "label" | "description" = "label",
                              vars: Record<string, string> = {}): string {
  const loc = _REASONING_TR[word]?.[field]?.[getLocale()];
  const def = _REASONING[word];
  const en = typeof def === "object" ? def?.[field] : undefined;
  let s = typeof loc === "string" && loc.trim() ? loc
    : typeof en === "string" ? en : word;
  for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(v);
  return s;
}

// MICRO-BADGE-PD · the LABEL of a property: a readable name in the interface
// language («Data di inizio», «Materiale», «Altezza») beside its technical name
// (`absolute_time_start`, `material`, `height`). The words are the datamodel's:
// the qualia of `em_qualia_types.json` (section `qualia` of the translations)
// and the EM property names in use that are not a quale (`property_names`,
// em_qualia_types 1.6.8 — `definition`, `material`). A name is matched as
// s3Dgraphy's RDF exporter matches it to a quale (`get_qualia_crm_iri`): as
// written, its last segment after a dot («Dimension.height»), lower case; and
// spaces read as underscores. Its `property_type` first, when it is a term. A
// name outside the vocabulary («Riser depth», «step_dimensions») is shown as
// it is.
type _LabelTr = Record<string, { label?: Record<string, string | boolean> }>;
const _PROP_TR = datamodelTranslations as unknown as { qualia?: _LabelTr; property_names?: _LabelTr };

export interface PropertyLabel {
  /** what to show: the term's label in the active locale, else the name */
  label: string;
  /** the name as written (the technical name) */
  technical: string;
  /** the term of the vocabulary it was matched to, null when none */
  term: string | null;
}

function vocabularyTerm(s: string): { section: "qualia" | "property_names"; key: string } | null {
  const raw = s.trim();
  if (!raw) return null;
  const tail = raw.includes(".") ? raw.slice(raw.lastIndexOf(".") + 1) : raw;
  const variants = [raw, tail, raw.toLowerCase(), tail.toLowerCase(),
                    raw.toLowerCase().replace(/\s+/g, "_"), tail.toLowerCase().replace(/\s+/g, "_")];
  for (const v of variants) {
    if (_PROP_TR.qualia?.[v]) return { section: "qualia", key: v };
    if (_PROP_TR.property_names?.[v]) return { section: "property_names", key: v };
  }
  return null;
}

export function propertyLabel(p: { name?: string | null; data?: unknown } | null | undefined): PropertyLabel {
  const name = String(p?.name ?? "").trim();
  const ptype = String(((p?.data ?? {}) as Record<string, unknown>).property_type ?? "").trim();
  const technical = name || ptype;
  for (const cand of [ptype, name]) {
    const hit = cand ? vocabularyTerm(cand) : null;
    if (!hit) continue;
    const field = _PROP_TR[hit.section]?.[hit.key]?.label ?? {};
    const loc = field[getLocale()];
    const en = field.en;
    const label = typeof loc === "string" && loc.trim() ? loc : typeof en === "string" && en.trim() ? en : technical;
    return { label, technical, term: hit.key };
  }
  return { label: technical, technical, term: null };
}

// MICRO-PT82 (E.D., 19 Dec 2026, decision 5) · the VALUES of a quale's closed
// EM list in the interface language — `qualia.<id>.value_<key>` of
// `datamodel_translations.json` (1.36+, s3Dgraphy `qualia_value_label`):
// layer_nature «coating» → «Rivestimento». The key stays what is written.
type _ValueTr = Record<string, Record<string, string | boolean>>;

/** The label of `key` in the closed list of `quale`, in `locale` (else
 *  English); null when the translations do not know the value. */
export function qualiaValueLabel(quale: string, key: string, locale: string = getLocale()): string | null {
  const row = ((_PROP_TR.qualia?.[quale] ?? {}) as unknown as _ValueTr)[`value_${key}`];
  if (!row) return null;
  const loc = row[locale];
  const en = row.en;
  return typeof loc === "string" && loc.trim() ? loc : typeof en === "string" && en.trim() ? en : null;
}

/** The keys of a closed list every one of which the translations label —
 *  the lists s3Dgraphy declares with `terms` (layer_nature); null for a quale
 *  with free or only indicative values (feature_shape's seeds stay free). */
export function translatedValueKeys(quale: string, values: readonly string[] | undefined): string[] | null {
  if (!values?.length) return null;
  return values.every((k) => qualiaValueLabel(quale, k, "en") !== null) ? [...values] : null;
}
