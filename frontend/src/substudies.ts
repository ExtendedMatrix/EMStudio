/**
 * MICRO-PT57 · SUB-STUDIES, PARALLEL GRAPHS, MOVABLE THINGS — what one
 * em.json holds, read (and the few writes the interface needs). Pure: the
 * container as it is written (`graphs.<id>` sections), no DOM, no store.
 *
 * The mirror of s3Dgraphy's `substudies` (MICRO-PT56; E.D., design table of
 * 13 Dec 2026, approved):
 *   1. the em.json is the MAIN study; its StudyNode lives once in the shelf
 *      (`mainStudy`); a graph may carry a SUB-STUDY (a block), its own
 *      StudyNode tied to the main one by `includes_study` (main → sub,
 *      connections 1.6.74), the main one held in that graph by reference
 *      (the same id, no `hdto_role`) — `studyTree`, `declareSubstudy`;
 *   2. a member graph says what it is in its own section,
 *      `graphs.<id>.data.em_kind` (`element` · `site` · `landscape`) —
 *      `graphKind`, `setGraphKind`; never in the `data` of a node;
 *   3. in the monument a block is ONE SF / RSF tied to the root of the
 *      block's graph by a link `equals` — `elementOf`, `elementInstances`,
 *      `tieInstance`;
 *   4. the instance's proxy in the monument's space: a geometry property
 *      whose semantic shape reaches the SAME ResourceNode as the block's
 *      model, the placement in the shape's `data.transform` — `placeInstance`;
 *   5. epochs: each graph its own; «promuovi a grafo principale» puts the
 *      chosen ones in the shelf with the same id and gives them to other
 *      graphs by reference — `promoteEpochs`, `useSharedEpochs`, `epochScope`;
 *   7. a reference to an element of ANOTHER em.json in
 *      `graphs.<id>.data.external_links` — `externalLinks`, `addExternalLink`,
 *      `resolveExternalOffline` (the read-only copy or «missing», said).
 *
 * `scripts/check-substudies.mjs` holds `studyTree`, `elementOf`,
 * `epochScope` and `promoteEpochs` equal to s3Dgraphy's on the PT56 fixture.
 */

import {
  type ContainerJson, type Json, type Section, isShelfSection, memberGraphIds, newShelfSection, shelfKey,
} from "./graph-moves";
import { ancestorsOf } from "./rules";
import { LAB } from "./features";
import { uuid5 } from "./commands";
import { readTransform, transformData } from "./transform3d";

export const GRAPH_KIND_KEY = "em_kind";
export const GRAPH_KINDS = ["element", "site", "landscape"] as const;
export type GraphKind = typeof GRAPH_KINDS[number];
/** MICRO-PT119 · the kinds a menu OFFERS: «landscape» is the lab's (features.ts,
 *  under embargo with the Landscape matrix). A graph that already declares it
 *  keeps it — read, saved and exported as it is: only the offer and the label differ. */
export const GRAPH_KINDS_OFFERED: readonly GraphKind[] = LAB ? GRAPH_KINDS : ["element", "site"];
export const SUBSTUDY_EDGE = "includes_study";
export const EXTERNAL_LINKS_KEY = "external_links";
const ELEMENT_EDGES = new Set(["equals"]);

const str = (v: unknown): string => (v == null ? "" : String(v));
const text = (v: unknown): string | null => {
  if (v == null) return null;
  if (typeof v === "object") {
    const o = v as Json;
    v = o.default ?? Object.values(o)[0];
  }
  const t = v == null ? "" : String(v).trim();
  return t || null;
};
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const dataOf = (o: Json): Json => {
  if (!o.data || typeof o.data !== "object") o.data = {};
  return o.data as Json;
};
const findNode = (s: Section | undefined, id: string): Json | undefined =>
  (s?.nodes ?? []).find((n) => str(n.id) === id);
const hasEdge = (s: Section, a: string, b: string, t: string): boolean =>
  (s.edges ?? []).some((e) => str(e.source) === a && str(e.target) === b && str(e.edge_type) === t);
function addEdge(s: Section, a: string, b: string, t: string): string {
  const id = `${a}__${t}__${b}`;
  if (!Array.isArray(s.edges)) s.edges = [];
  if (!hasEdge(s, a, b, t)) s.edges.push({ id, source: a, target: b, edge_type: t });
  return id;
}
function graph(c: ContainerJson, gid: string): Section {
  const s = c.graphs?.[gid];
  if (!s) throw new Error(`no graph '${gid}' in this container`);
  if (!Array.isArray(s.nodes)) s.nodes = [];
  if (!Array.isArray(s.edges)) s.edges = [];
  return s;
}
function shelfOf(c: ContainerJson): Section | undefined {
  const k = shelfKey(c);
  return k ? c.graphs[k] : undefined;
}
function ensureShelf(c: ContainerJson): Section {
  const s = shelfOf(c);
  if (s) { if (!Array.isArray(s.nodes)) s.nodes = []; return s; }
  c.graphs.shelf = newShelfSection();
  return c.graphs.shelf;
}
const newId = (): string => globalThis.crypto?.randomUUID?.() ?? `id_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** a node held BY REFERENCE: the same id, a copy, without the `data` keys in `drop` */
export function referenceCopy(node: Json, drop: string[] = []): Json {
  const out = clone(node);
  const d = out.data as Json | undefined;
  if (d && typeof d === "object") for (const k of drop) delete d[k];
  return out;
}

// ── 2 · what a member graph is ─────────────────────────────────────────────

export function graphKind(s: Section | undefined): GraphKind | null {
  const v = (s?.data as Json | undefined)?.[GRAPH_KIND_KEY];
  const k = typeof v === "string" ? v.trim().toLowerCase() : "";
  return (GRAPH_KINDS as readonly string[]).includes(k) ? (k as GraphKind) : null;
}

export function setGraphKind(s: Section, kind: GraphKind | null): GraphKind | null {
  const d = dataOf(s);
  if (kind == null) { delete d[GRAPH_KIND_KEY]; return null; }
  if (!(GRAPH_KINDS as readonly string[]).includes(kind)) throw new Error(`a member graph is one of ${GRAPH_KINDS.join(", ")}`);
  d[GRAPH_KIND_KEY] = kind;
  return kind;
}

// ── 1 · the main study and the sub-studies ─────────────────────────────────

const studies = (s: Section | undefined): Json[] => (s?.nodes ?? []).filter((n) => str(n.node_type) === "study");
const roleNode = (s: Section, role: string): Json | undefined => {
  const n = s.nodes.find((x) => (x.data as Json | undefined)?.hdto_role === role);
  if (n || role !== "proposition_set") return n;
  return s.nodes.find((x) => str(x.node_type) === "graph");
};

export function mainStudy(c: ContainerJson): Json | null {
  const found = studies(shelfOf(c));
  const marked = found.filter((n) => (n.data as Json | undefined)?.hdto_role === "study");
  if (marked.length) return marked[0];
  return found.length === 1 ? found[0] : null;
}

export type StudyRole = "main" | "sub" | "own" | null;
export interface SpecificStudy { id: string; name: string | null; part_of: string | null; objects: string[] }
export interface StudyTree {
  main: { id: string; name: string | null } | null;
  graphs: Array<{ graph_id: string; kind: GraphKind | null; study: { id: string; name: string | null } | null; role: StudyRole;
                  specific: SpecificStudy[] }>;
}

/** the edges by which a study says what it studied (HDT-O HP23, HP26) */
const STUDY_OBJECT_EDGES = ["studied_specifically", "study_about_heritage"];

/** The SPECIFIC studies a graph holds (MICRO-PT76, after PT74's «Riunisci») —
 *  s3Dgraphy `specific_studies`: StudyNodes that are neither the graph's own
 *  study nor the main one held by reference, and that are a part of another
 *  study (`includes_study`) or say what they studied (HP26, HP23). Read from
 *  the edges, never from a role. */
export function specificStudies(g: Section, ownId: string | null, mainId: string | null): SpecificStudy[] {
  const out: SpecificStudy[] = [];
  for (const n of studies(g)) {
    const sid = str(n.id);
    if (sid === ownId || sid === mainId || (n.data as Json | undefined)?.hdto_role === "study") continue;
    const edges = g.edges ?? [];
    const parents = edges.filter((e) => str(e.target) === sid && str(e.edge_type) === SUBSTUDY_EDGE).map((e) => str(e.source)).sort();
    const objects = edges.filter((e) => str(e.source) === sid && str(e.edge_type) === "studied_specifically").map((e) => str(e.target)).sort();
    const about = edges.some((e) => str(e.source) === sid && STUDY_OBJECT_EDGES.includes(str(e.edge_type)));
    if (!parents.length && !about) continue;
    out.push({ id: sid, name: text(n.name), part_of: parents[0] ?? null, objects });
  }
  return out;
}

/** The main study and, per member graph, its study and role — s3Dgraphy `study_tree`. */
export function studyTree(c: ContainerJson): StudyTree {
  const main = mainStudy(c);
  const out: StudyTree = { main: main ? { id: str(main.id), name: text(main.name) } : null, graphs: [] };
  for (const gid of memberGraphIds(c)) {
    const g = graph(c, gid);
    const own = roleNode(g, "study");
    let role: StudyRole = null;
    if (own) {
      if (main && str(own.id) === str(main.id)) role = "main";
      else if (main && hasEdge(g, str(main.id), str(own.id), SUBSTUDY_EDGE)) role = "sub";
      else role = "own";
    }
    out.graphs.push({ graph_id: gid, kind: graphKind(g),
                      study: own ? { id: str(own.id), name: text(own.name) } : null, role,
                      specific: specificStudies(g, own ? str(own.id) : null, main ? str(main.id) : null) });
  }
  return out;
}

/** the minimal HDT-O chain s3Dgraphy's `declare_hdto(graph, study=…)` writes:
 *  the study, the graph-self node (proposition set), the edge between them */
function declareStudy(g: Section, name: string, studyId?: string): Json {
  const study: Json = { id: studyId || newId(), node_type: "study", name, description: "",
                        data: { hdto_role: "study" } };
  g.nodes.push(study);
  let ps = roleNode(g, "proposition_set");
  if (!ps) {
    ps = { id: newId(), node_type: "graph", name: str(g.name) || str(g.graph_id), description: "",
           data: { hdto_role: "proposition_set" } };
    g.nodes.push(ps);
  }
  addEdge(g, str(study.id), str(ps.id), "study_produced_proposition_set");
  return study;
}

/** Make the main study of the em.json, once, in the shelf (`set_main_study`):
 *  the study of `graphId` (the same node, the same id) or a new one. */
export function setMainStudy(c: ContainerJson, opts: { graphId?: string; name?: string } = {}): Json {
  const shelf = ensureShelf(c);
  const cur = mainStudy(c);
  if (cur) { if (opts.name && opts.name !== cur.name) cur.name = opts.name; return cur; }
  let node: Json;
  if (opts.graphId) {
    const own = roleNode(graph(c, opts.graphId), "study");
    if (!own) throw new Error(`the graph '${opts.graphId}' declares no study`);
    node = referenceCopy(own);
  } else {
    node = { id: newId(), node_type: "study", name: opts.name ?? "", description: "", data: {} };
  }
  dataOf(node).hdto_role = "study";
  shelf.nodes.push(node);
  return node;
}

/** The study of `graphId` becomes a SUB-STUDY of the main one (`declare_substudy`). */
export function declareSubstudy(c: ContainerJson, graphId: string, name?: string): { main: string; study: string; edge: string } {
  const main = mainStudy(c);
  if (!main) throw new Error("this em.json has no main study yet");
  const g = graph(c, graphId);
  let own = roleNode(g, "study");
  if (own && str(own.id) === str(main.id)) throw new Error(`the study of '${graphId}' is the main study`);
  if (!own) own = declareStudy(g, name || text(g.name) || graphId);
  else if (name && name !== own.name) own.name = name;
  if (!findNode(g, str(main.id))) g.nodes.push(referenceCopy(main, ["hdto_role"]));
  const edge = addEdge(g, str(main.id), str(own.id), SUBSTUDY_EDGE);
  return { main: str(main.id), study: str(own.id), edge };
}

// ── 3 · the element of an SF of the monument ──────────────────────────────

const isStrat = (n: Json | undefined): boolean => !!n && ancestorsOf(str(n.node_type)).includes("StratigraphicNode");

/** the units of `g` joined to `root` through relations between units, any
 *  direction, breadth first — the history of the element (`_unit_chain`) */
export function unitChain(g: Section, root: string): string[] {
  const units = new Set(g.nodes.filter(isStrat).map((n) => str(n.id)));
  if (!units.has(root)) return findNode(g, root) ? [root] : [];
  const adj = new Map<string, Set<string>>();
  for (const e of g.edges) {
    const a = str(e.source), b = str(e.target);
    if (units.has(a) && units.has(b)) {
      if (!adj.has(a)) adj.set(a, new Set());
      if (!adj.has(b)) adj.set(b, new Set());
      adj.get(a)!.add(b); adj.get(b)!.add(a);
    }
  }
  const seen = [root], todo = [root];
  while (todo.length) {
    const cur = todo.shift()!;
    for (const nxt of [...(adj.get(cur) ?? [])].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0))) {
      if (!seen.includes(nxt)) { seen.push(nxt); todo.push(nxt); }
    }
  }
  return seen;
}

export interface ElementOf {
  where: "here" | "copy" | "missing";
  graph_id: string | null;
  root: string;
  kind: string | null;
  chain: string[];
  link: string;
  study?: ExternalStudy;
  said?: string | null;
}

const linksOf = (s: Section): Json[] => (Array.isArray(s.links) ? s.links : []);

/** From an SF / RSF of `graphId`, the graph and chain of its element, or
 *  null — s3Dgraphy `element_of` (another em.json: read offline, its copy or
 *  «missing»; the file itself is read by the bridge when there is one). */
export function elementOf(c: ContainerJson, graphId: string, nodeId: string): ElementOf | null {
  const g = graph(c, graphId);
  for (const l of linksOf(g)) {
    if (str(l.source) !== nodeId || !ELEMENT_EDGES.has(str(l.edge_type))) continue;
    const tg = (l.target ?? {}) as Json;
    const other = c.graphs?.[str(tg.graph_id)];
    if (!other) return { where: "missing", graph_id: str(tg.graph_id), root: str(tg.node_id), kind: null, chain: [], link: str(l.id) };
    return { where: "here", graph_id: str(tg.graph_id), root: str(tg.node_id), kind: graphKind(other),
             chain: unitChain(other, str(tg.node_id)), link: str(l.id) };
  }
  for (const ref of externalLinks(g)) {
    if (ref.source !== nodeId || !ELEMENT_EDGES.has(ref.edge_type)) continue;
    const got = resolveExternalOffline(ref);
    return { where: got.where, graph_id: ref.target.graph_id, root: ref.target.node_id, kind: got.kind,
             chain: got.chain, study: ref.target.study, link: ref.id, said: got.said };
  }
  return null;
}

/** the instances of the element `graphId` in the other graphs */
export function elementInstances(c: ContainerJson, graphId: string): Array<{ graph_id: string; node_id: string; root: string }> {
  const out: Array<{ graph_id: string; node_id: string; root: string }> = [];
  for (const gid of memberGraphIds(c)) {
    if (gid === graphId) continue;
    for (const l of linksOf(graph(c, gid))) {
      const tg = (l.target ?? {}) as Json;
      if (ELEMENT_EDGES.has(str(l.edge_type)) && str(tg.graph_id) === graphId)
        out.push({ graph_id: gid, node_id: str(l.source), root: str(tg.node_id) });
    }
  }
  return out;
}

/** the link `equals` from the SF / RSF `host` to the root of its element,
 *  written in the host graph (s3Dgraphy `tie_instance` → `add_link`) */
export function tieInstance(c: ContainerJson, host: [string, string], element: [string, string], edgeType = "equals"): Json {
  const g = graph(c, host[0]);
  if (!Array.isArray(g.links)) g.links = [];
  const id = `${host[1]}__${edgeType}__${element[0]}::${element[1]}`;
  const have = g.links.find((l) => str(l.source) === host[1] && str(l.edge_type) === edgeType
    && str((l.target as Json)?.graph_id) === element[0] && str((l.target as Json)?.node_id) === element[1]);
  if (have) return have;
  const link = { id, edge_type: edgeType, source: host[1], target: { graph_id: element[0], node_id: element[1] } };
  g.links.push(link);
  return link;
}

// ── 4 · the block in the monument's space ─────────────────────────────────

/** s3Dgraphy's ids for an instance's proxy: uuid5 in the substudies
 *  namespace (`uuid5(NAMESPACE_URL, "https://w3id.org/em/substudies")`), stable
 *  per (graph, unit, model) — placing again rewrites, it does not add */
const NS_URL = "6ba7b811-9dad-11d1-80b4-00c04fd430c8";
const SUBSTUDIES_NS = uuid5(NS_URL, "https://w3id.org/em/substudies");
const stableId = (...parts: string[]): string => uuid5(SUBSTUDIES_NS, parts.join("|"));

export interface Placement { position?: number[]; rotation?: number[]; scale?: number[]; angle_unit?: string }

/** The proxy of an instance in the host's space: unit ─has_property→
 *  Property(geometry) ─has_semantic_shape→ SemanticShape(proxy, data.transform)
 *  ─has_linked_resource→ the element's model resource (by reference: from the
 *  shelf or another member when the host does not hold it). Placing again
 *  rewrites the placement. — s3Dgraphy `place_instance`. */
export function placeInstance(c: ContainerJson, graphId: string, unitId: string, resource: Json,
                              transform: Placement = {}, name?: string): { property_id: string; shape_id: string; resource_id: string } {
  const g = graph(c, graphId);
  const unit = findNode(g, unitId);
  if (!isStrat(unit)) throw new Error(`'${unitId}' is not a unit of the graph '${graphId}'`);
  if (str(resource.node_type) !== "resource") throw new Error(`'${str(resource.id)}' is not a ResourceNode`);
  const rid = str(resource.id);
  if (!findNode(g, rid)) g.nodes.push(referenceCopy(resource));
  const shapeId = stableId("instance-shape", graphId, unitId, rid);
  const propId = stableId("instance-geometry", graphId, unitId, rid);
  let shape = findNode(g, shapeId);
  if (!shape) {
    shape = { id: shapeId, node_type: "semantic_shape", name: name || `${str(unit!.name)} (placed)`,
              data: { convexshapes: [], spheres: [] } };
    g.nodes.push(shape);
  }
  if (!findNode(g, propId))
    g.nodes.push({ id: propId, node_type: "property", name: "geometry",
                   data: { value: shapeId, property_type: "geometry" } });
  // a placement is written today: degrees when no unit is said (s3Dgraphy)
  const xf = readTransform({ transform: { angle_unit: "deg", ...transform } });
  dataOf(shape).transform = transformData(xf ?? { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], up_axis: "Z" });
  addEdge(g, unitId, propId, "has_property");
  addEdge(g, propId, shapeId, "has_semantic_shape");
  addEdge(g, shapeId, rid, "has_linked_resource");
  return { property_id: propId, shape_id: shapeId, resource_id: rid };
}

/** the model resources of an element's root (unit → … → resource, forward,
 *  through representation models and proxies) — what «Riposiziona» offers */
export function elementModels(c: ContainerJson, graphId: string, root: string): Json[] {
  const g = graph(c, graphId);
  const adj = new Map<string, string[]>();
  for (const e of g.edges) adj.set(str(e.source), [...(adj.get(str(e.source)) ?? []), str(e.target)]);
  const seen = new Set([root]), todo = [root], out: Json[] = [];
  while (todo.length) {
    for (const nxt of adj.get(todo.pop()!) ?? []) {
      if (seen.has(nxt)) continue;
      seen.add(nxt);
      const n = findNode(g, nxt);
      if (!n || isStrat(n)) continue;
      if (str(n.node_type) === "resource") { out.push(n); continue; }
      todo.push(nxt);
    }
  }
  return out;
}

// ── 5 · shared epochs ──────────────────────────────────────────────────────

const epochs = (s: Section | undefined): Json[] => (s?.nodes ?? []).filter((n) => str(n.node_type) === "EpochNode");

export function sharedEpochs(c: ContainerJson): Json[] { return epochs(shelfOf(c)); }

export function useSharedEpochs(c: ContainerJson, graphId: string, ids?: string[] | null): { added: string[]; present: string[] } {
  const g = graph(c, graphId);
  const want = ids == null ? null : new Set(ids);
  const added: string[] = [], present: string[] = [];
  for (const ep of sharedEpochs(c)) {
    const id = str(ep.id);
    if (want && !want.has(id)) continue;
    if (findNode(g, id)) { present.push(id); continue; }
    g.nodes.push(referenceCopy(ep));
    added.push(id);
  }
  return { added, present };
}

/** «Promuovi a grafo principale» / «condividi con gli altri grafi»: the
 *  chosen epochs go to the shelf with the same id; `toGraphs` get them. */
export function promoteEpochs(c: ContainerJson, graphId: string, ids?: string[] | null, toGraphs: string[] = []):
    { promoted: string[]; already: string[]; graphs: Record<string, string[]> } {
  const g = graph(c, graphId);
  const shelf = ensureShelf(c);
  const want = ids == null ? null : new Set(ids);
  const promoted: string[] = [], already: string[] = [];
  for (const ep of epochs(g)) {
    const id = str(ep.id);
    if (want && !want.has(id)) continue;
    if (findNode(shelf, id)) { already.push(id); continue; }
    shelf.nodes.push(referenceCopy(ep));
    promoted.push(id);
  }
  if (want) {
    const have = new Set(epochs(g).map((e) => str(e.id)));
    const missing = [...want].filter((x) => !have.has(x));
    if (missing.length) throw new Error(`no epoch ${missing.sort().join(", ")} in '${graphId}'`);
  }
  const chosen = [...promoted, ...already];
  const graphs: Record<string, string[]> = {};
  for (const gid of toGraphs) graphs[gid] = useSharedEpochs(c, gid, chosen).added;
  return { promoted, already, graphs };
}

/** the epochs of a graph told apart: shared (in the shelf) and local */
export function epochScope(c: ContainerJson, graphId: string): { shared: string[]; local: string[] } {
  const shelfIds = new Set(sharedEpochs(c).map((e) => str(e.id)));
  const out = { shared: [] as string[], local: [] as string[] };
  for (const ep of epochs(graph(c, graphId))) (shelfIds.has(str(ep.id)) ? out.shared : out.local).push(str(ep.id));
  return out;
}

// ── 7 · references to an element in ANOTHER em.json ───────────────────────

export interface ExternalStudy { id: string | null; code: string | null; title: string | null; path: string | null }
export interface ExternalLink {
  id: string; edge_type: string; source: string;
  target: { study: ExternalStudy; graph_id: string | null; node_id: string };
  copy?: Json;
}

export function normaliseExternal(raw: unknown): ExternalLink | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Json;
  const tgt = r.target as Json | undefined;
  if (!tgt || typeof tgt !== "object") return null;
  let st = tgt.study as unknown;
  if (typeof st === "string") st = { id: st };
  if (!st || typeof st !== "object") return null;
  const so = st as Json;
  const study: ExternalStudy = { id: text(so.id), code: text(so.code), title: text(so.title), path: text(so.path) };
  const tg = text(tgt.graph_id), tn = text(tgt.node_id), src = text(r.source), et = text(r.edge_type);
  if (!(tn && src && et && (study.id || study.code || study.path))) return null;
  const out: ExternalLink = { id: text(r.id) || `${src}__${et}__ext::${tn}`, edge_type: et, source: src,
                              target: { study, graph_id: tg, node_id: tn } };
  if (r.copy && typeof r.copy === "object") out.copy = r.copy as Json;
  return out;
}

export function externalLinks(s: Section | undefined): ExternalLink[] {
  const raw = (s?.data as Json | undefined)?.[EXTERNAL_LINKS_KEY];
  return (Array.isArray(raw) ? raw : []).map(normaliseExternal).filter((x): x is ExternalLink => !!x);
}

/** Write in `graphId` a reference from its unit `nodeId` to an element of
 *  another em.json; idempotent on (source, edge type, target). */
export function addExternalLink(c: ContainerJson, graphId: string, nodeId: string, study: Partial<ExternalStudy>,
                                targetGraphId: string | null, targetNodeId: string, edgeType = "equals"): ExternalLink {
  const g = graph(c, graphId);
  if (!isStrat(findNode(g, nodeId))) throw new Error(`'${nodeId}' is not a unit of the graph '${graphId}'`);
  const ref = normaliseExternal({ edge_type: edgeType, source: nodeId,
                                  target: { study, graph_id: targetGraphId, node_id: targetNodeId } });
  if (!ref) throw new Error("a reference names a study (id, code or path) and a node");
  const d = dataOf(g);
  if (!Array.isArray(d[EXTERNAL_LINKS_KEY])) d[EXTERNAL_LINKS_KEY] = [];
  const same = externalLinks(g).find((x) => x.source === ref.source && x.edge_type === ref.edge_type
    && JSON.stringify(x.target) === JSON.stringify(ref.target));
  if (same) return same;
  (d[EXTERNAL_LINKS_KEY] as unknown[]).push(clone(ref));
  return ref;
}

/** Read a reference with no other file at hand: the read-only copy, else
 *  «missing» — always with a sentence (never lost). */
export function resolveExternalOffline(ref: ExternalLink): { where: "copy" | "missing"; kind: string | null; chain: string[]; said: string } {
  const st = ref.target.study;
  const label = st.title || st.code || st.id || st.path || "?";
  const why = `the em.json of «${label}» was not found`;
  const cp = ref.copy;
  if (cp && Array.isArray(cp.chain) && cp.chain.length)
    return { where: "copy", kind: text(cp.kind), chain: (cp.chain as unknown[]).map(str),
             said: `${why}; read from the read-only copy of ${text(cp.copied_at) || "an unknown date"}` };
  return { where: "missing", kind: null, chain: [], said: why };
}

// ── «Nuovo progetto ▸ Oggetto / Collezione» ─────────────────────────────────

/** A member graph for ONE movable thing: its geo position, `em_kind:
 *  element`, the principal unit (an SF, the EM type of a find), and — when
 *  the file has a main study — its sub-study tied to it. */
export function newElementSection(gid: string, name: string, rootName?: string): { section: Section; root: Json } {
  const root: Json = { id: newId(), node_type: "SF", name: rootName || name, description: "", data: {} };
  const section: Section = { graph_id: gid, name, data: { em_kind: "element" }, edges: [], nodes: [
    { id: `geo_${gid}`, node_type: "geo_position", name: "geo_position",
      data: { shift_x: 0, shift_y: 0, shift_z: 0, rotation: 0, rotation_reference: "grid" } }, root] };
  return { section, root };
}

/** «+ pezzo»: a new element graph in a collection, its sub-study tied to the
 *  main one (made from the header's title when the file has none). */
export function addPiece(c: ContainerJson, name: string, opts: { graphId?: string; mainName?: string } = {}):
    { graphId: string; root: string; study: string } {
  const gid = opts.graphId || `piece_${newId().slice(0, 8)}`;
  if (c.graphs[gid]) throw new Error(`there is already a graph '${gid}'`);
  const { section, root } = newElementSection(gid, name);
  c.graphs[gid] = section;
  if (!mainStudy(c)) setMainStudy(c, { name: opts.mainName || text((c.header as Json | undefined)?.title) || "" });
  const sub = declareSubstudy(c, gid, name);
  return { graphId: gid, root: str(root.id), study: sub.study };
}

export { isShelfSection };
