/**
 * MICRO-PT57 · MOVING PIECES OF GRAPH BETWEEN THE GRAPHS OF ONE em.json —
 * the three gestures, on the container as it is written. Pure.
 *
 * E.D., 13 Dec 2026 (design table «sotto-studi, grafi paralleli, oggetti
 * mobili», point 7, approved): physical continuity → one graph; discontinuity
 * (movable things, a detached trench) → parallel graphs, and a person must be
 * able to change their mind. Three gestures:
 *
 *   · `moveToGraph`              — «Sposta in un altro grafo…»
 *   · `extractToParallelGraph`   — «Estrai in un grafo parallelo»
 *   · `mergeGraphs`              — «Riunisci con…»
 *
 * The mirror of s3Dgraphy's `graph_moves` (MICRO-PT56), rule for rule:
 *   · ids stay;
 *   · with a selection goes what hangs on it ONLY, found walking the edges
 *     FORWARD (source → target) through every node that is not a unit and not
 *     the graph's own frame (graph node, geo position, HDT-O chain); what both
 *     parts reach is SHARED: it stays, a copy with the same id goes to the
 *     target and it is put in the shelf with the same id;
 *   · cut edges become links (`links.ts`), in the graph of their source; a
 *     link whose two ends meet in one graph is an edge again, with its id;
 *   · links towards a moved node follow it;
 *   · the frame never moves (a selection holding it is refused); merging drops
 *     the gathered graph's frame and names it (`dropped_frame`) — but the
 *     StudyNode of a gathered sub-study SURVIVES in the receiving graph as a
 *     specific study (MICRO-PT74, `keepSubstudy`, `kept_studies`).
 *
 * Undo in EMStudio is the container as it was (the caller keeps it and
 * applies the difference back, `main.ts` `applyContainerChange`): no journal
 * is needed on this side. `scripts/check-substudies.mjs` holds the answers
 * equal to s3Dgraphy's on the PT56 fixture (`testdata/substudies-parity.json`,
 * written by s3Dgraphy).
 */

import { ancestorsOf } from "./rules";

export type Json = Record<string, unknown>;
export interface Section extends Json {
  graph_id?: string;
  name?: unknown;
  data?: Json;
  nodes: Json[];
  edges: Json[];
  links?: Json[];
}
export interface ContainerJson extends Json { graphs: Record<string, Section> }

export interface MoveSummary {
  gesture: "move_to_graph" | "extract_to_parallel_graph" | "merge_graphs";
  source: string;
  target: string;
  moved: string[];
  shared: string[];
  shelved: string[];
  links_made: string[];
  links_resolved: string[];
  links_retargeted: string[];
  dropped_frame: string[];
  /** «Riunisci» (MICRO-PT74): the StudyNode of each gathered sub-study, kept
   *  in the receiving graph as a specific study */
  kept_studies: string[];
  warnings: string[];
}

export class GraphMoveError extends Error {
  constructor(public code: "no_node" | "frame" | "no_graph" | "same_graph" | "exists" | "empty", message: string) {
    super(message);
  }
}

/** the node types of a graph's own FRAME — s3Dgraphy `FRAME_TYPES` */
export const FRAME_TYPES = new Set(["graph", "geo_position", "study", "project", "hdt", "heritage_entity"]);
const LANDSCAPE_TYPES = new Set(["UT", "UT0", "district"]);
export const SHELF_COLLECTION = "ShelfGraph";

const str = (v: unknown): string => (v == null ? "" : String(v));
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

export function isUnit(node: Json | undefined): boolean {
  const t = str(node?.node_type);
  if (!t) return false;
  if (LANDSCAPE_TYPES.has(t)) return true;
  const anc = ancestorsOf(t);
  return anc.includes("StratigraphicNode") || anc.includes("LandscapeUnitNode");
}

export function isFrame(node: Json | undefined): boolean {
  if (!node) return false;
  if (FRAME_TYPES.has(str(node.node_type))) return true;
  const d = node.data as Json | undefined;
  return !!(d && typeof d === "object" && d.hdto_role);
}

export function isShelfSection(sec: unknown): boolean {
  const d = (sec as Section | null)?.data;
  return !!d && d.em_collection === SHELF_COLLECTION;
}

/** the key of the shelf member in `graphs`, or null */
export function shelfKey(c: ContainerJson): string | null {
  for (const [k, s] of Object.entries(c.graphs ?? {})) if (isShelfSection(s)) return k;
  return null;
}

/** the member graphs that are studies' graphs (not the shelf, the DTC corpus,
 *  the periodizations or any other collection) */
export function memberGraphIds(c: ContainerJson): string[] {
  return Object.entries(c.graphs ?? {})
    .filter(([, s]) => !((s?.data as Json | undefined)?.em_collection))
    .map(([k]) => k);
}

function sec(c: ContainerJson, gid: string): Section {
  const s = c.graphs?.[gid];
  if (!s) throw new GraphMoveError("no_graph", `no graph '${gid}' in this container`);
  if (!Array.isArray(s.nodes)) s.nodes = [];
  if (!Array.isArray(s.edges)) s.edges = [];
  return s;
}
const findNode = (s: Section, id: string): Json | undefined => s.nodes.find((n) => str(n.id) === id);

function linksArr(s: Section): Json[] {
  if (!Array.isArray(s.links)) s.links = [];
  return s.links;
}

// ── what goes with a selection ──────────────────────────────────────────────

function adjacency(s: Section): Map<string, Set<string>> {
  const adj = new Map<string, Set<string>>();
  for (const e of s.edges) {
    const a = str(e.source);
    if (!adj.has(a)) adj.set(a, new Set());
    adj.get(a)!.add(str(e.target));
  }
  return adj;
}

function reach(starts: Iterable<string>, adj: Map<string, Set<string>>, stop: Set<string>): Set<string> {
  const seen = new Set<string>();
  const todo = [...starts];
  while (todo.length) {
    const cur = todo.pop()!;
    for (const nxt of adj.get(cur) ?? []) {
      if (seen.has(nxt) || stop.has(nxt)) continue;
      seen.add(nxt);
      todo.push(nxt);
    }
  }
  return seen;
}

const pySort = (a: string[]): string[] => [...a].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));

/** What a selection takes with it: `{moved, shared}` — read only
 *  (s3Dgraphy `plan_selection`). */
export function planSelection(s: Section, nodeIds: Iterable<string>): { moved: string[]; shared: string[] } {
  const selection = [...nodeIds].map(str);
  const present = new Map(s.nodes.map((n) => [str(n.id), n]));
  const missing = selection.filter((i) => !present.has(i));
  if (missing.length) throw new GraphMoveError("no_node", `no node ${missing.join(", ")} in the graph '${str(s.graph_id)}'`);
  const frames = selection.filter((i) => isFrame(present.get(i)));
  if (frames.length) throw new GraphMoveError("frame", `${frames.join(", ")}: the graph's own frame does not move`);
  const chosen = new Set(selection);
  const boundary = new Set([...present].filter(([, n]) => isUnit(n) || isFrame(n)).map(([i]) => i));
  const adj = adjacency(s);
  const stop = new Set([...boundary, ...chosen]);
  const fromSel = reach(chosen, adj, stop);
  const fromRest = reach([...boundary].filter((i) => !chosen.has(i)), adj, stop);
  const moved = [...selection, ...pySort([...fromSel].filter((i) => !fromRest.has(i)))];
  const shared = pySort([...fromSel].filter((i) => fromRest.has(i)));
  return { moved, shared };
}

// ── the gestures ────────────────────────────────────────────────────────────

const linkKey = (l: Json): string => {
  const t = (l.target ?? {}) as Json;
  return `${str(l.source)}|${str(l.edge_type)}|${str(t.graph_id)}|${str(t.node_id)}`;
};
const edgeKey = (e: Json): string => `${str(e.source)}|${str(e.edge_type)}|${str(e.target)}`;

function linkFromEdge(e: Json, targetGraph: string): Json {
  const out: Json = { id: str(e.id), edge_type: str(e.edge_type), source: str(e.source),
                      target: { graph_id: targetGraph, node_id: str(e.target) } };
  const a = e.attributes as Json | undefined;
  if (a && typeof a === "object" && Object.keys(a).length) out.attributes = clone(a);
  return out;
}

function edgeFromLink(l: Json): Json {
  const t = (l.target ?? {}) as Json;
  const out: Json = { id: str(l.id), edge_type: str(l.edge_type), source: str(l.source), target: str(t.node_id) };
  const a = l.attributes as Json | undefined;
  if (a && typeof a === "object" && Object.keys(a).length) out.attributes = clone(a);
  return out;
}

function addNode(s: Section, node: Json): boolean {
  if (findNode(s, str(node.id))) return false;
  s.nodes.push(node);
  return true;
}

function addEdge(s: Section, edge: Json): boolean {
  const k = edgeKey(edge);
  if (s.edges.some((e) => edgeKey(e) === k)) return false;
  if (s.edges.some((e) => str(e.id) === str(edge.id))) {
    edge = { ...edge, id: `${str(edge.id)}_${Math.random().toString(16).slice(2, 8)}` };
  }
  s.edges.push(edge);
  return true;
}

function removeEdge(s: Section, edge: Json): void {
  const i = s.edges.indexOf(edge);
  if (i >= 0) s.edges.splice(i, 1);
}

function removeNode(s: Section, id: string): void {
  s.edges = s.edges.filter((e) => str(e.source) !== id && str(e.target) !== id);
  s.nodes = s.nodes.filter((n) => str(n.id) !== id);
}

/** a new, empty shelf member (s3Dgraphy `new_shelf`) */
export function newShelfSection(): Section {
  return { graph_id: "shelf", name: "Shelf", data: { em_collection: SHELF_COLLECTION },
           nodes: [], edges: [] };
}

function ensureShelf(c: ContainerJson): Section {
  const k = shelfKey(c);
  if (k) return sec(c, k);
  c.graphs.shelf = newShelfSection();
  return c.graphs.shelf;
}

function summary(gesture: MoveSummary["gesture"], source: string, target: string): MoveSummary {
  return { gesture, source, target, moved: [], shared: [], shelved: [], links_made: [], links_resolved: [],
           links_retargeted: [], dropped_frame: [], kept_studies: [], warnings: [] };
}

function move(c: ContainerJson, source: string, nodeIds: Iterable<string>, target: string,
              r: MoveSummary, whole = false): void {
  const src = sec(c, source), tgt = sec(c, target);
  if (source === target) throw new GraphMoveError("same_graph", "source and target are the same graph");
  let moved: string[], shared: string[];
  if (whole) {
    moved = src.nodes.filter((n) => !isFrame(n)).map((n) => str(n.id));
    shared = [];
    r.dropped_frame.push(...src.nodes.filter((n) => isFrame(n)).map((n) => str(n.id)));
  } else {
    ({ moved, shared } = planSelection(src, nodeIds));
  }
  const movedSet = new Set(moved), sharedSet = new Set(shared);
  r.moved.push(...moved);
  r.shared.push(...shared);
  // 1 · nodes into the target, the same id (one the target holds is the same node)
  for (const nid of [...moved, ...shared]) {
    const node = findNode(src, nid);
    if (node && !findNode(tgt, nid)) addNode(tgt, sharedSet.has(nid) ? clone(node) : node);
  }
  // 2 · the shared ones to the shelf, the same id
  if (shared.length) {
    const shelf = ensureShelf(c);
    for (const nid of shared) {
      if (!findNode(shelf, nid)) {
        addNode(shelf, clone(findNode(src, nid)!));
        r.shelved.push(nid);
      }
    }
  }
  // 3 · the edges of the source that touch a moved node
  const there = new Set([...movedSet, ...sharedSet]);
  for (const edge of [...src.edges]) {
    const s = str(edge.source), t = str(edge.target);
    if (!movedSet.has(s) && !movedSet.has(t)) {
      if (sharedSet.has(s) && sharedSet.has(t)) addEdge(tgt, clone(edge));
      continue;
    }
    if (there.has(s) && there.has(t)) {
      removeEdge(src, edge);
      addEdge(tgt, edge);
    } else if (whole && (isFrame(findNode(src, s)) || isFrame(findNode(src, t)))) {
      removeEdge(src, edge);                 // merging: the frame leaves with its graph
    } else {
      removeEdge(src, edge);                 // a cut edge: a link in the graph of its source
      const link = movedSet.has(s) ? linkFromEdge(edge, source) : linkFromEdge(edge, target);
      const ls = linksArr(movedSet.has(s) ? tgt : src);
      if (ls.every((l) => linkKey(l) !== linkKey(link))) {
        ls.push(link);
        r.links_made.push(str(link.id));
      }
    }
  }
  // 4 · the source's own links whose source node moved go with it
  for (const link of [...linksArr(src)]) {
    if (movedSet.has(str(link.source))) {
      src.links!.splice(src.links!.indexOf(link), 1);
      linksArr(tgt).push(link);
    }
  }
  // 5 · every link towards (source, moved node) is re-addressed
  for (const gid of Object.keys(c.graphs)) {
    const g = c.graphs[gid];
    if (!Array.isArray(g?.links) || !g.links.length) continue;
    for (const link of g.links) {
      const tg = (link.target ?? {}) as Json;
      if (str(tg.graph_id) === source && movedSet.has(str(tg.node_id))) {
        link.target = { graph_id: target, node_id: str(tg.node_id) };
        r.links_retargeted.push(str(link.id));
      }
    }
  }
  // 6 · a link whose two ends now meet in one graph is an edge again
  for (const gid of [source, target]) resolveLinks(c, gid, r);
  // 7 · the moved nodes leave the source
  for (const nid of moved) if (findNode(src, nid)) removeNode(src, nid);
}

function resolveLinks(c: ContainerJson, gid: string, r: MoveSummary): void {
  const g = sec(c, gid);
  for (const link of [...linksArr(g)]) {
    const tg = (link.target ?? {}) as Json;
    if (str(tg.graph_id) === gid && findNode(g, str(link.source)) && findNode(g, str(tg.node_id))) {
      g.links!.splice(g.links!.indexOf(link), 1);
      addEdge(g, edgeFromLink(link));
      r.links_resolved.push(str(link.id));
    }
  }
}

/** «Sposta in un altro grafo…»: the selection of `source` passes to `target`. */
export function moveToGraph(c: ContainerJson, source: string, nodeIds: Iterable<string>, target: string): MoveSummary {
  const r = summary("move_to_graph", source, target);
  sec(c, target);
  move(c, source, nodeIds, target, r);
  return r;
}

/** the section of a new member graph — s3Dgraphy `Graph(gid, name)` with its
 *  geo position, plus `data.em_kind` when given */
export function newGraphSection(gid: string, name: string, kind?: string | null): Section {
  const s: Section = { graph_id: gid, name, nodes: [
    { id: `geo_${gid}`, node_type: "geo_position", name: "geo_position",
      data: { shift_x: 0, shift_y: 0, shift_z: 0, rotation: 0, rotation_reference: "grid" } }], edges: [] };
  if (kind) s.data = { em_kind: kind };
  return s;
}

/** «Estrai in un grafo parallelo»: the selection becomes a NEW member graph. */
export function extractToParallelGraph(c: ContainerJson, source: string, nodeIds: Iterable<string>,
                                       opts: { graphId?: string; name?: string; kind?: string | null } = {}): MoveSummary {
  const gid = opts.graphId || (globalThis.crypto?.randomUUID?.() ?? `g_${Date.now().toString(36)}`);
  if (c.graphs[gid]) throw new GraphMoveError("exists", `there is already a graph '${gid}'`);
  const ids = [...nodeIds];
  if (!ids.length) throw new GraphMoveError("empty", "nothing selected");
  planSelection(sec(c, source), ids);        // refuse before the graph is born
  const r = summary("extract_to_parallel_graph", source, gid);
  c.graphs[gid] = newGraphSection(gid, opts.name || gid, opts.kind);
  move(c, source, ids, gid, r);
  return r;
}

const roleNode = (s: Section, role: string): Json | undefined =>
  s.nodes.find((n) => (n.data as Json | undefined)?.hdto_role === role);

/** the main StudyNode of the em.json, in the shelf (substudies `mainStudy`) */
function mainStudyId(c: ContainerJson): string | null {
  const k = shelfKey(c);
  if (!k) return null;
  const found = (c.graphs[k].nodes ?? []).filter((n) => str(n.node_type) === "study");
  const marked = found.filter((n) => (n.data as Json | undefined)?.hdto_role === "study");
  if (marked.length) return str(marked[0].id);
  return found.length === 1 ? str(found[0].id) : null;
}

/** a node held by reference: the same id, a copy, without these data keys */
function refCopy(node: Json, drop: string[]): Json {
  const out = clone(node);
  const d = out.data as Json | undefined;
  if (d && typeof d === "object") for (const k of drop) delete d[k];
  return out;
}

/** HP23 · HP26: the edges of a study towards what it studied */
const STUDIED_EDGES = new Set(["study_about_heritage", "studied_specifically"]);

/** MICRO-PT74 (E.D., 19 Dec 2026, decision 1) — s3Dgraphy `_keep_substudy`:
 *  the StudyNode of a gathered graph survives in `into` as a SPECIFIC study,
 *  with what the datamodel already has for a study inside another: the same
 *  id without `hdto_role`; its tie `main ─includes_study→ sub` (the main held
 *  by reference when missing; a study tied to no main one is tied to `into`'s
 *  own study); its HDT-O edges towards what it studied (HP23 with its HC1,
 *  HP26), and HP26 towards every unit of the gathered graph. */
function keepSubstudy(c: ContainerJson, gid: string, into: string, units: string[], r: MoveSummary): void {
  const src = sec(c, gid), tgt = sec(c, into);
  const own = roleNode(src, "study");
  if (!own) return;
  const sid = str(own.id);
  if (sid === mainStudyId(c)) return;
  if (!findNode(tgt, sid)) addNode(tgt, refCopy(own, ["hdto_role"]));
  let tied = false;
  for (const edge of [...src.edges]) {
    const s = str(edge.source), t = str(edge.target), et = str(edge.edge_type);
    if (et === "includes_study" && t === sid) {
      const holder = findNode(src, s);
      if (!findNode(tgt, s) && holder) addNode(tgt, refCopy(holder, ["hdto_role"]));
      addEdge(tgt, clone(edge));
      tied = true;
    } else if (s === sid && STUDIED_EDGES.has(et)) {
      if (!findNode(tgt, t)) {
        const target = findNode(src, t);
        if (!target) continue;
        addNode(tgt, refCopy(target, ["hdto_role"]));
      }
      addEdge(tgt, clone(edge));
    }
  }
  if (!tied) {
    const host = roleNode(tgt, "study");
    if (host && str(host.id) !== sid) {
      const h = str(host.id);
      addEdge(tgt, { id: `${h}__includes_study__${sid}`, edge_type: "includes_study", source: h, target: sid });
    }
  }
  for (const uid of units) {
    if (findNode(tgt, uid)) {
      addEdge(tgt, { id: `${sid}__studied_specifically__${uid}`, edge_type: "studied_specifically",
                     source: sid, target: uid });
    }
  }
  r.kept_studies.push(sid);
}

/** «Riunisci con…»: every node of the `others` passes to `into`, their links
 *  become edges again, and the gathered graphs leave the container; the study
 *  of each gathered sub-study stays in `into` as a specific study. */
export function mergeGraphs(c: ContainerJson, into: string, others: Iterable<string>): MoveSummary {
  const list = [...others].filter((g) => g !== into);
  const r = summary("merge_graphs", list.join(","), into);
  sec(c, into);
  for (const gid of list) {
    const frameFrom = r.dropped_frame.length;
    const units = sec(c, gid).nodes.filter((n) => isUnit(n)).map((n) => str(n.id));
    move(c, gid, [], into, r, true);
    keepSubstudy(c, gid, into, units, r);
    const held = sec(c, into);
    const kept = r.dropped_frame.splice(frameFrom).filter((nid) => !findNode(held, nid));
    r.dropped_frame.push(...kept);
    const left = sec(c, gid).nodes.filter((n) => !isFrame(n));
    if (left.length) r.warnings.push(`${gid}: ${left.length} node(s) not moved`);
    const g = sec(c, gid);
    for (const link of [...linksArr(g)]) linksArr(sec(c, into)).push(link);
    g.links = [];
    delete c.graphs[gid];
    if (c.active_graph_id === gid) c.active_graph_id = into;
  }
  for (const gid of Object.keys(c.graphs)) {
    const g = c.graphs[gid];
    if (!Array.isArray(g?.links)) continue;
    for (const link of g.links) {
      const tg = (link.target ?? {}) as Json;
      if (list.includes(str(tg.graph_id))) {
        link.target = { graph_id: into, node_id: str(tg.node_id) };
        r.links_retargeted.push(str(link.id));
      }
    }
  }
  resolveLinks(c, into, r);
  return r;
}

/** The same gesture on a COPY: what the confirmation says (how many nodes,
 *  how many edges become links, which paradata goes to the shelf) without
 *  touching anything. Returns the summary and the container after. */
export function preview(c: ContainerJson, run: (copy: ContainerJson) => MoveSummary):
    { summary: MoveSummary; after: ContainerJson } {
  const copy = clone(c);
  const summary_ = run(copy);
  return { summary: summary_, after: copy };
}

/** the edges of `before` that leave the graphs as links — the count the
 *  confirmation names («N archi diventano legami») */
export function edgesBecomingLinks(r: MoveSummary): number { return r.links_made.length; }
