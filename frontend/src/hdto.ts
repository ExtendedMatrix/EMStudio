/**
 * THE HDT-O CHAIN OF A GRAPH, READ — the study, its place, the heritage it is
 * about, the twin of that heritage. Pure: a document in, data out, no DOM and
 * no store, so the Study panel, the inspector's card, the narrative and the
 * Graph view's layer read the SAME chain and cannot disagree about it.
 *
 * MICRO «lo studio, il suo luogo, il suo codice» (E.D., 10 Oct 2026):
 *
 * * the stratigraphic trench is a STUDY (HC9; crmarchaeo:A9 too when it is an
 *   excavation — `data.study_kind`, from the datamodel);
 * * the site is TOPOGRAPHY: a `LocationNodeGroup`, the last link of the toponym
 *   chain, reached from the study by `study_took_place_at` (crm:P7);
 * * HC1 is heritage where it is RECOGNISED, with an identity of its own, and is
 *   never made by default;
 * * the study code (GT16) is the source's or the user's, never derived, and it
 *   lives on the study (`data.code`).
 *
 * Giro dell'11 ottobre (E.D., 11 Oct 2026):
 *
 * * the SAGGIO is a study and a place: a `LocationNodeGroup` (kind `study`)
 *   `is_in_location` the site, the study took place at it;
 * * a place is TOPOGRAPHY, not Heritage Digital Twin: it is never part of the
 *   HDT-O layer, and the Matrix draws no place as a box (the nodes and their
 *   memberships stay in the graph);
 * * the code is the STUDY's: the graph's «EM-ID» (`GraphNode.data.em_id`) is
 *   retired, read only to be shown migrated (`emIdMigration`).
 *
 * Giro dell'11 ottobre (2) (E.D., 11 Oct 2026):
 *
 * * the code is STABLE — the prefix Blender re-attaches the proxies by — and is
 *   read from the study, else the GraphML header, else the em_id (`studyCode`);
 * * a study born without one gets the system's PROPOSAL (`proposalFor`), once,
 *   marked `data.code_proposed` until the user confirms it (`isCodeProposed`).
 *
 * This is the reader of what `DocumentStore.applyHdto` writes and of what
 * s3dgraphy's `hdto.declare_hdto` writes — the same roles, the same node types,
 * the same edges (`scripts/check-studio-luogo.mjs` compares the two). Edge and
 * node types are resolved from the vendored datamodel, never spelled here.
 */

import nodeDatamodel from "./assets/s3Dgraphy_node_datamodel.json";
import { allowedEdgeTypes, ancestorsOf, classOf, edgeEndpointsRaw, edgeTypeFor, nodeTypeForClass } from "./rules";
import { authorText, dateText, ownPropertiesOf } from "./data-nodes";
import { sha1Hex } from "./sha1";
import type { EmDocument, EmEdge, EmNode } from "./types";

/** The per-graph singletons, marked in `data.hdto_role`. The PLACE is not one
 *  of them: it is topography the graph may already have (pyArchInit's site),
 *  found through the study's `study_took_place_at`, and s3dgraphy does not
 *  mark it either. */
export type HdtoRole =
  | "proposition_set" // GraphNode (HC16)
  | "about" // HeritageEntityNode (HC1) — the subject
  | "parent" // HeritageEntityNode (HC1) — the optional whole
  | "twin" // HDTNode (HC2)
  | "study" // StudyNode (HC9)
  | "project"; // ProjectNode (HC13)

export const HDTO_ROLES: readonly HdtoRole[] = [
  "proposition_set", "about", "parent", "twin", "study", "project",
];

const text = (v: unknown): string => (v == null ? "" : String(v).trim());
const dataOf = (n: EmNode | undefined): Record<string, unknown> =>
  (n?.data ?? {}) as Record<string, unknown>;

/** The node type of a place, and the two edges a place is reached by — read
 *  from the datamodel (`allowed_connections`), not spelled. */
export function placeNodeType(): string | undefined {
  return nodeTypeForClass("LocationNodeGroup");
}
export function placeEdgeType(): string | undefined {
  return edgeTypeFor(nodeTypeForClass("StudyNode"), placeNodeType());
}
function withinEdgeType(): string | undefined {
  const loc = placeNodeType();
  // MICRO-PT125 · a place now also stands in TIME with a place (is_after, changed_from,
  // has_same_time: the sites' sequence), and the first edge the datamodel allows between
  // two places is no longer their containment: the one whose only target is a place is
  const cls = classOf(loc);
  const all = allowedEdgeTypes(loc, loc);
  return all.find((e) => { const tg = edgeEndpointsRaw(e).target; return tg.length > 0 && tg.every((c) => c === cls); })
    ?? edgeTypeFor(loc, loc);
}

/** The values `StudyNode.data.study_kind` may take — the datamodel's enum
 *  (`hdto_nodes.StudyNode.fields.study_kind.values`), in its order. */
export function studyKinds(): string[] {
  const f = (nodeDatamodel as unknown as {
    hdto_nodes?: { StudyNode?: { fields?: { study_kind?: { values?: unknown } } } };
  }).hdto_nodes?.StudyNode?.fields?.study_kind?.values;
  return Array.isArray(f) ? f.map(String) : [];
}

/**
 * s3dgraphy's `hdto.site_place_id`: the id of the LocationNodeGroup of a site,
 * so the place EMStudio makes and the one pyArchInit's projector makes are ONE
 * node. The source's identity when there is one (`entity_uuid`), otherwise
 * `sha1("<site>|site")[:32]` — the `|site` suffix keeps a site apart from the
 * comune it is often named after (Volterra in Volterra).
 */
export function sitePlaceId(site: string, entityUuid?: string | null): string {
  if (text(entityUuid)) return text(entityUuid);
  return sha1Hex(`${text(site)}|site`).slice(0, 32);
}

/** The node s3dgraphy's `make_site_place` makes, as the em.json carries it:
 *  kind `toponym`, level `sito`, and the propagation the LocationNodeGroup
 *  constructor gives. */
export function makeSitePlace(site: string, entityUuid?: string | null): EmNode | undefined {
  const nt = placeNodeType();
  if (!nt) return undefined;
  const id = sitePlaceId(site, entityUuid);
  const data: Record<string, unknown> = {
    kind: "toponym", propagation: "additive", group_kind: "toponym",
    level: "sito", name: text(site), group_uuid: id,
  };
  if (text(entityUuid)) data.entity_uuid = text(entityUuid);
  return { id, name: text(site), node_type: nt, description: "Site", data };
}

/** The node carrying a role. The proposition set is the graph-self node, marked
 *  or not (the store's `graphRootNode`, read the same way s3dgraphy reads it). */
export function roleNode(doc: EmDocument | null | undefined, role: HdtoRole): EmNode | undefined {
  const nodes = doc?.graph?.nodes ?? [];
  const byRole = nodes.find((n) => dataOf(n).hdto_role === role);
  if (byRole) return byRole;
  // MICRO-PT86 · S1 · an HC1 CONFIRMED as the main object is the study's HP23
  // (`study_about_heritage`) to it: the chain reads it from the edge, no marker
  if (role === "about") return aboutByEdge(doc);
  if (role !== "proposition_set") return byRole;
  return nodes.find((n) => classOf(n.node_type) === "GraphNode");
}

/** MICRO-PT86 · S1 · the heritage entity (HC1 or a subclass: HC3, HC4) the
 *  study is about by its HP23 edge, `study_about_heritage` — the confirmation
 *  of a candidate writes only that edge. The study is the node with the role,
 *  else the graph's StudyNode. */
export function aboutByEdge(doc: EmDocument | null | undefined): EmNode | undefined {
  const nodes = doc?.graph?.nodes ?? [];
  const study = nodes.find((n) => dataOf(n).hdto_role === "study") ?? nodes.find((n) => classOf(n.node_type) === "StudyNode");
  if (!doc || !study) return undefined;
  const hp23 = "study_about_heritage";
  const byId = new Map(nodes.map((n) => [n.id, n]));
  for (const e of doc.graph.edges ?? []) {
    if (e.source !== study.id || e.edge_type !== hp23) continue;
    const n = byId.get(e.target);
    if (n && isHeritageEntity(n) && !dataOf(n).removed) return n;
  }
  return undefined;
}
/** an HC1 or one of its subclasses (the datamodel's ancestry) */
export function isHeritageEntity(n: EmNode | undefined): boolean {
  return !!n && ancestorsOf(n.node_type).concat(classOf(n.node_type)).includes("HeritageEntityNode");
}

function outgoing(doc: EmDocument, id: string, edgeType: string | undefined): EmNode[] {
  if (!edgeType) return [];
  const byId = new Map(doc.graph.nodes.map((n) => [n.id, n]));
  return doc.graph.edges
    .filter((e: EmEdge) => e.source === id && e.edge_type === edgeType)
    .map((e) => byId.get(e.target))
    .filter((n): n is EmNode => !!n);
}

/** The places of the graph a study can be said to have taken place at: every
 *  LocationNodeGroup it holds (the toponym chain, the areas), named. */
export function placesIn(doc: EmDocument | null | undefined): EmNode[] {
  const nt = placeNodeType();
  return (doc?.graph?.nodes ?? []).filter((n) => n.node_type === nt);
}

/** The study's place, if it has one: the target of its `study_took_place_at`. */
export function studyPlace(doc: EmDocument | null | undefined): EmNode | undefined {
  const study = roleNode(doc, "study");
  if (!doc || !study) return undefined;
  const loc = placeNodeType();
  return outgoing(doc, study.id, placeEdgeType()).find((n) => n.node_type === loc);
}

export interface ChainPlace {
  id: string;
  name: string;
  level: string | null;
  /** the places it is in, up `is_in_location`: comune, province, region… */
  within: { id: string; name: string; level: string | null }[];
}
export interface ChainHeritage {
  id: string;
  name: string;
  /** the first authority link, when there is one */
  uri: string | null;
  authority: string | null;
  label: string | null;
}
export interface HdtoChain {
  study: {
    id: string; name: string; code: string | null; studyKind: string | null;
    authors: string | null; date: string | null;
  } | null;
  place: ChainPlace | null;
  about: ChainHeritage | null;
  parent: ChainHeritage | null;
  twin: { id: string; name: string; state: "provisional" | "registered"; key: string | null } | null;
  project: { id: string; name: string } | null;
  /** the ids of every node in the chain, its place included (the card) */
  ids: Set<string>;
  /** the HDT-O layer of the Graph view: the chain WITHOUT its place — study,
   *  HC1, twin, project, proposition set. A place is topography, drawn as
   *  every place is (E.D., 11 Oct 2026). */
  layerIds: Set<string>;
}

function heritage(n: EmNode | undefined): ChainHeritage | null {
  if (!n) return null;
  const refs = Array.isArray(dataOf(n).authority_refs)
    ? (dataOf(n).authority_refs as Record<string, unknown>[]) : [];
  const first = refs.find((r) => text(r?.uri));
  return {
    id: n.id, name: text(n.name),
    uri: first ? text(first.uri) : null,
    authority: first && text(first.authority) ? text(first.authority) : null,
    label: first && text(first.label) ? text(first.label) : null,
  };
}

/** s3dgraphy's `read_hdto`, for a document: whatever is missing is null. */
export function hdtoChain(doc: EmDocument | null | undefined): HdtoChain {
  const ids = new Set<string>();
  const layerIds = new Set<string>();
  const empty: HdtoChain = { study: null, place: null, about: null, parent: null,
                             twin: null, project: null, ids, layerIds };
  if (!doc?.graph) return empty;
  for (const n of doc.graph.nodes)
    if (HDTO_ROLES.includes(dataOf(n).hdto_role as HdtoRole)) ids.add(n.id);
  for (const id of ids) layerIds.add(id);
  const study = roleNode(doc, "study");
  const sd = dataOf(study);
  const place = studyPlace(doc);
  let placeView: ChainPlace | null = null;
  if (place) {
    ids.add(place.id);
    const within: ChainPlace["within"] = [];
    const seen = new Set([place.id]);
    let cur: EmNode | undefined = place;
    const up = withinEdgeType();
    while (cur) {
      const next: EmNode | undefined = outgoing(doc, cur.id, up)
        .find((n) => n.node_type === place.node_type && !seen.has(n.id));
      if (!next) break;
      seen.add(next.id);
      within.push({ id: next.id, name: text(next.name), level: text(dataOf(next).level) || null });
      cur = next;
    }
    placeView = { id: place.id, name: text(place.name),
                  level: text(dataOf(place).level) || null, within };
  }
  const twin = roleNode(doc, "twin");
  const key = text(dataOf(twin).heritage_entity_iri);
  const project = roleNode(doc, "project");
  return {
    study: study ? {
      id: study.id, name: text(study.name),
      code: text(sd.code) || null,
      studyKind: text(sd.study_kind) || null,
      authors: authorText(doc.graph, study, "authors") || null,
      date: dateText(doc.graph, study) || null,
    } : null,
    place: placeView,
    about: heritage(roleNode(doc, "about")),
    parent: heritage(roleNode(doc, "parent")),
    twin: twin ? { id: twin.id, name: text(twin.name),
                   state: key ? "registered" : "provisional", key: key || null } : null,
    project: project ? { id: project.id, name: text(project.name) } : null,
    ids,
    layerIds,
  };
}

/** True when the graph has an HDT-O chain at all (a study or an HC1). */
export function hasChain(c: HdtoChain): boolean {
  return !!(c.study || c.about);
}

/**
 * s3dgraphy's `study_code`: the short name of the study, or null. STABLE
 * (E.D., 11 Oct 2026, «il codice di studio è stabile»): it is what Blender
 * re-attaches the proxies by, so once written it never changes by itself.
 * Read, in order: the study's `data.code` (a proposal already written
 * included); a GraphML header's `graph_code` (never its `MISSINGCODE`); the
 * retired `em_id` of the graph-self node — read only, nothing is written;
 * last, the graph's header `code` (`graphs.<id>.code`, E.D. 11 Oct 2026),
 * which s3dgraphy writes from the study and, when the study has none, from
 * one of the above — the only place an old file's GraphML code survives.
 */
export function studyCode(doc: EmDocument | null | undefined): string | null {
  const own = text(dataOf(roleNode(doc, "study")).code);
  if (own) return own;
  const g = doc?.graph as Record<string, unknown> | undefined;
  const legacy = text(g?.graph_code);
  if (legacy && legacy !== "MISSINGCODE") return legacy;
  return legacyEmId(doc) ?? (text(g?.code) || null);
}

/**
 * On load, the graph's header `code` (s3dgraphy's `_check_header_code`): the
 * study wins. When the study has its code the header's goes — it is written
 * again from the study at every save (`DocumentStore.toJSON`) — and a code
 * cleared later in the Study panel stays cleared; when nothing in the graph
 * says a code, the header's stays, and `studyCode` reads it. Returns the
 * divergence, if any, for whoever wants to say it.
 */
export function settleHeaderCode(doc: EmDocument | null | undefined): string | null {
  const g = doc?.graph as Record<string, unknown> | undefined;
  const header = text(g?.code);
  if (!g || !header) return null;
  const own = text(dataOf(roleNode(doc, "study")).code);
  if (!own) return null;
  delete g.code;
  delete g.code_proposed;
  return own === header ? null
    : `the header says code '${header}', the study '${own}'; the study's is kept`;
}

/** s3dgraphy's `is_code_proposed`: the study's code is a PROPOSAL of the
 *  system nobody confirmed yet (`data.code_proposed`). */
export function isCodeProposed(doc: EmDocument | null | undefined): boolean {
  const d = dataOf(roleNode(doc, "study"));
  return !!text(d.code) && d.code_proposed === true;
}

/** words that are not initials (Grotta di Tiberio → GT) — s3dgraphy's
 *  `_NOT_INITIALS` */
const NOT_INITIALS = new Set(["di", "de", "del", "della", "dei", "delle", "degli", "da", // ALLOW-IT: particles, not prose
  "la", "le", "il", "lo", "gli", "i", "l", "d", "e", "ed", "of", "the", "and", "a", "an",
  "von", "der", "des", "du"]);
/** a name nobody gave: no initials (s3dgraphy's `_PLACEHOLDER_WORDS`) */
const PLACEHOLDER_WORDS = new Set(["untitled", "graph", "grafo", "new", "nuovo", "senza", // ALLOW-IT: default names, not prose
  "titolo", "empty", "slot", "proposition", "set"]);

function initials(name: string): string {
  const plain = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  let words = plain.split(/[^A-Za-z0-9]+/).filter(Boolean);
  if (words.length && words.every((w) => PLACEHOLDER_WORDS.has(w.toLowerCase()))) return "";
  const kept = words.filter((w) => !NOT_INITIALS.has(w.toLowerCase()));
  words = kept.length ? kept : words;
  if (!words.length) return "";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return words.slice(0, 4).map((w) => w[0]).join("").toUpperCase();
}

/** The name of the site the study took place at (s3dgraphy's `_site_name_of`):
 *  the first place with level `sito` up the chain, else the place itself. */
function siteNameOf(doc: EmDocument): string {
  const place = studyPlace(doc);
  if (!place) return "";
  const up = withinEdgeType();
  const seen = new Set<string>();
  let cur: EmNode | undefined = place;
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    if (text(dataOf(cur).level) === "sito" && text(cur.name)) return text(cur.name);
    cur = outgoing(doc, cur.id, up).find((n) => n.node_type === place.node_type);
  }
  return text(place.name);
}

/**
 * s3dgraphy's `proposal_for`: the code the system proposes for a study that
 * has none — computed here, written by `applyHdto` once, when the study is
 * born, and marked `code_proposed` until the user confirms it. The initials
 * of the site (else of the study's name, else of the graph's; else `ST`), the
 * two digits of the study's year, `-2`, `-3`… against `taken` (the codes of
 * the other graphs, case-insensitive). `scripts/check-codice-stabile.mjs`
 * keeps it equal to s3dgraphy's.
 */
export function proposalFor(doc: EmDocument | null | undefined, taken: Iterable<string> = [],
                            over: { studyName?: string; date?: string } = {}): string {
  const study = roleNode(doc, "study");
  const graphName = text((doc?.graph as Record<string, unknown> | undefined)?.name);
  const letters = (doc ? initials(siteNameOf(doc)) : "")
    || initials(over.studyName ?? text(study?.name))
    || initials(graphName) || "ST";
  const year = /(1[89]|20)(\d\d)/.exec(over.date ?? (doc?.graph ? dateText(doc.graph, study) : ""))?.[2] ?? "";
  const base = `${letters}${year}`;
  const used = new Set([...taken].map((c) => text(c).toUpperCase()).filter(Boolean));
  let code = base;
  for (let n = 2; used.has(code.toUpperCase()); n++) code = `${base}-${n}`;
  return code;
}

/** A name with its code beside it, when there is one: «Templu Mare (GT16)». */
export function withCode(name: string, code: string | null | undefined): string {
  const c = text(code);
  if (!c || name.includes(`(${c})`)) return name;
  return name ? `${name} (${c})` : c;
}

/**
 * What a view leaves out of the HDT-O layer: the ids of `nodes` to drop. The
 * stratigraphic views always drop the HDT-O profile types and the role-marked
 * nodes (they live in the em.json, not on the matrix); with `layerOn` (the
 * Graph view's toggle) the chain's own nodes are kept — study, HC1, HC2,
 * project, proposition set. A PLACE is never part of it (E.D., 11 Oct 2026:
 * «un luogo è topografia, non Heritage Digital Twin»), empty or not: the site
 * the panel makes is a LocationNodeGroup like the others, and the views treat
 * it as they treat every place.
 */
export function hdtoDropped(doc: EmDocument, nodes: EmNode[], hiddenTypes: Set<string>,
                            layerOn: boolean): Set<string> {
  const layer = hdtoChain(doc).layerIds;
  const loc = placeNodeType();
  const drop = new Set<string>();
  for (const n of nodes) {
    if (n.node_type === loc) continue;
    const isHdto = hiddenTypes.has(n.node_type) || !!dataOf(n).hdto_role;
    if (isHdto && !(layerOn && layer.has(n.id))) drop.add(n.id);
  }
  // MICRO-PT153 · the study's date, the site's position: properties of the nodes left out, left out with them
  for (const id of ownPropertiesOf(doc.graph, drop)) drop.add(id);
  return drop;
}

// ── the saggio and the site (11 Oct 2026) ───────────────────────────────────

/** A site: the place pyArchInit's projector (or this panel) makes for it,
 *  `level: sito`. */
export function isSite(n: EmNode | undefined): boolean {
  return !!n && n.node_type === placeNodeType() && dataOf(n).level === "sito";
}

/** The other dimensions of pyArchInit's study plane: places too, but an area
 *  or a sector is not where a study took place. */
const NOT_A_SAGGIO = new Set(["area", "settore", "quad_par"]);

/** A saggio (a trench, a sondage). Measured on a projected graph (11 Oct
 *  2026), pyArchInit gives it in two forms, often both: the importer's place
 *  `loc::saggio::study::<name>` and the projector's group `group_kind:
 *  saggio`. A place of the study plane made by hand (`kind: study`, no
 *  pyArchInit dimension) is one too; an area or a sector is not. */
export function isSaggio(n: EmNode | undefined): boolean {
  if (!n || n.node_type !== placeNodeType()) return false;
  const d = dataOf(n);
  if (d.group_kind === "saggio" || n.id.startsWith("loc::saggio::")) return true;
  if (d.kind !== "study") return false;
  const gk = text(d.group_kind);
  if (gk && NOT_A_SAGGIO.has(gk)) return false;
  return !/^loc::(area|settore|quad_par)::/.test(n.id) && !gk;
}

/** What «Where it took place» proposes: the sites of the graph, then its
 *  saggi — the other places (comune, region, a functional room) are not where
 *  a study took place. */
export function studyPlaceChoices(doc: EmDocument | null | undefined): EmNode[] {
  const places = placesIn(doc);
  return [...places.filter(isSite), ...places.filter(isSaggio)];
}

/** The site a saggio is in, up `is_in_location`, if it is in one. */
export function siteOf(doc: EmDocument, place: EmNode): EmNode | undefined {
  const up = withinEdgeType();
  const seen = new Set([place.id]);
  let cur: EmNode | undefined = place;
  while (cur) {
    const next: EmNode | undefined = outgoing(doc, cur.id, up)
      .find((n) => n.node_type === place.node_type && !seen.has(n.id));
    if (!next) return undefined;
    if (isSite(next)) return next;
    seen.add(next.id);
    cur = next;
  }
  return undefined;
}

/** The edge type of «a place is in a place» (`is_in_location`), from the
 *  datamodel. */
export function withinType(): string | undefined {
  return withinEdgeType();
}

// ── the retired EM-ID (11 Oct 2026) ─────────────────────────────────────────

/** The graph's retired «EM-ID» (`GraphNode.data.em_id`), or null. */
export function legacyEmId(doc: EmDocument | null | undefined): string | null {
  const root = (doc?.graph?.nodes ?? []).find((n) => classOf(n.node_type) === "GraphNode");
  return text(dataOf(root).em_id) || null;
}

/**
 * s3dgraphy's `migrate_em_id`, READ — nothing is written here: the em_id goes
 * to the study's code only when there is a study and it has no code; no study
 * is made for a code, a code is never overridden. `code` is what the study's
 * code is, or would be after the migration.
 */
export function emIdMigration(doc: EmDocument | null | undefined): {
  emId: string | null; code: string | null; migrated: boolean;
  reason: "no em_id" | "no study" | "study has its code" | "study has another code" | "migrated";
} {
  const emId = legacyEmId(doc);
  const study = roleNode(doc, "study");
  const own = text(dataOf(study).code);
  if (!emId) return { emId, code: own || null, migrated: false, reason: "no em_id" };
  if (!study) return { emId, code: null, migrated: false, reason: "no study" };
  if (own) return { emId, code: own, migrated: false,
                    reason: own === emId ? "study has its code" : "study has another code" };
  return { emId, code: emId, migrated: true, reason: "migrated" };
}

/** The code a view shows: `studyCode` (which reads a retired em_id as its
 *  last source, 11 Oct 2026 giro 2). */
export function shownCode(doc: EmDocument | null | undefined): string | null {
  return studyCode(doc);
}

/**
 * MICRO-PT58 (E.D., 14 Dec 2026, «perché dice none? è GT16») · THE ONE CODE
 * of a graph, and where it is written. The window's title read `studyCode`
 * (the study's, else the GraphML header's, else the retired em_id, else the
 * header `code`) and said «Temple (GT16)»; the Study panel's Code read the
 * study's own field only and said «(none)» — TempluMare has an em_id GT16
 * and no study. Every view now reads THIS: the code is `studyCode`, `own` says
 * whether the study carries it, `from` where it was read when it does not
 * (then a click can confirm it: it is written in the study).
 */
/**
 * MICRO-PT76 (E.D., 19 Dec 2026) · the TITLE proposed for a study born by
 * «Confirm GT16» (or by any first write of a graph without a study): the
 * READABLE name of the graph — its name/label, what the user sees as the
 * graph's name, wordier than the code — never its id/UUID nor a file name.
 * Order: the graph's name → the title in the file's header → "" (the field
 * then asks the user). `fileName` (optional) is refused too.
 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FILE_RE = /\.(em\.json|json|graphml|xml|sqlite|blend)$/i;
function readableName(v: unknown, refused: string[]): string {
  let s = v;
  if (s && typeof s === "object") {
    const o = s as Record<string, unknown>;
    s = o.default ?? o.en ?? Object.values(o)[0];
  }
  const out = typeof s === "string" ? s.trim() : "";
  if (!out || UUID_RE.test(out) || FILE_RE.test(out)) return "";
  if (refused.some((r) => r && (r === out || r.replace(FILE_RE, "") === out))) return "";
  return out;
}
export function proposedStudyTitle(doc: EmDocument | null | undefined, fileName?: string): string {
  const g = doc?.graph as Record<string, unknown> | undefined;
  const refused = [text(g?.graph_id), text(g?.id), fileName ?? "", text(g?.graph_code), text(g?.code), legacyEmId(doc) ?? ""];
  return readableName(g?.name, refused) || readableName(g?.label, refused)
    || readableName((doc?.header as Record<string, unknown> | undefined)?.title, refused);
}

export function graphCode(doc: EmDocument | null | undefined): {
  code: string | null; own: boolean; proposed: boolean;
  from: "study" | "graph_code" | "em_id" | "header" | null;
} {
  const code = studyCode(doc);
  if (!code) return { code: null, own: false, proposed: false, from: null };
  const own = text(dataOf(roleNode(doc, "study")).code);
  if (own) return { code, own: true, proposed: isCodeProposed(doc), from: "study" };
  const g = doc?.graph as Record<string, unknown> | undefined;
  const legacy = text(g?.graph_code);
  const from = legacy && legacy !== "MISSINGCODE" ? "graph_code" : legacyEmId(doc) ? "em_id" : "header";
  return { code, own: false, proposed: false, from };
}
