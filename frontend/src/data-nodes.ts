/**
 * MICRO-PT153 (E.D., 30 Dec 2026) · WHO, WHEN and WHERE are nodes, never keys of
 * `node.data` (s3Dgraphy MICRO-PYA8, `s3dgraphy.data_to_nodes`, 1.6.0.dev253).
 *
 * s3Dgraphy decides, EMStudio repeats, check-data-nodes.mjs compares the two: the same
 * readers (the new form, then the key of an older file), the same writers, the same ids —
 * so a study dated here and one dated there are one property, not two. What is written is
 * the new form only; the old key of that fact goes in the same step. The conversion of a
 * whole file stays the library's (`migrate`: «Undeclared data…», or its own opening).
 */
import { uuid5 } from "./commands";
import { isRemoved } from "./crdt";
import { stableId } from "./model-card";
import { foldName, namesOfAuthor } from "./person-identity";
import type { EmDocument, EmEdge, EmNode } from "./types";

const NS = uuid5("6ba7b811-9dad-11d1-80b4-00c04fd430c8", "https://w3id.org/em/data-to-nodes");
const START = "absolute_time_start";
const PLACE = "absolute_position";

type Data = Record<string, unknown>;
/** the part of a document these readings need */
export interface GraphPart { nodes: readonly EmNode[]; edges: readonly EmEdge[] }
const dataOf = (n: EmNode | undefined): Data => (n?.data ?? {}) as Data;
const live = (x: unknown): boolean => !!x && !isRemoved(x as Parameters<typeof isRemoved>[0]);
const empty = (v: unknown): boolean => v == null || v === "" || (Array.isArray(v) && !v.length);
const words = (v: unknown): string => (v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v)).trim();

function targets(g: GraphPart, id: string, type: string): EmNode[] {
  const out: EmNode[] = [];
  for (const e of g.edges)
    if (e.source === id && e.edge_type === type && live(e)) {
      const n = g.nodes.find((x) => x.id === e.target);
      if (n && live(n) && !out.includes(n)) out.push(n);
    }
  return out;
}

// ── who ─────────────────────────────────────────────────────────────────────

/** `author_name`: who made it, «A; B» — else what an older file writes under `key` */
export function authorText(g: GraphPart, node: EmNode | undefined, key = "author"): string {
  if (!node) return "";
  return targets(g, node.id, "has_author").map((a) => String(a.name ?? "").trim()).filter(Boolean).join("; ")
    || peopleIn(dataOf(node)[key]).map((p) => p.name || p.orcid).join("; ");
}

export interface Named { orcid: string | null; name: string | null }
const AI = /^ai[._ -]|\b(claude|gpt|gemini|llama|mistral|copilot)\b/i;
const ORCID = /^(?:https?:\/\/(?:www\.)?orcid\.org\/|orcid:)?\s*(\d{4})-?(\d{4})-?(\d{4})-?(\d{3}[\dXx])\/?$/i;
const orcidIn = (v: unknown): string | null => { const m = ORCID.exec(words(v)); return m ? m.slice(1).join("-").toUpperCase() : null; };

/** `_people`: an iD, a name, `{id, label}`, a list. «A; B» are two; «A, B» are two only
 *  when each part is a whole name, because «Demetrescu, E.» is one. */
export function peopleIn(who: unknown): Named[] {
  if (empty(who)) return [];
  if (Array.isArray(who)) return who.flatMap(peopleIn);
  if (typeof who === "object") {
    const w = who as Data, raw = w.id || w.orcid, orcid = orcidIn(raw);
    const name = words(w.label || w.name) || (raw && !orcid ? words(raw) : "") || null;
    return orcid || name ? [{ orcid, name }] : [];
  }
  const text = words(who), orcid = orcidIn(text);
  if (orcid) return [{ orcid, name: null }];
  let parts = text.split(";").map((p) => p.trim()).filter(Boolean);
  if (parts.length > 1) return parts.flatMap(peopleIn);
  parts = text.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length > 1 && parts.every((p) => p.includes(" ") || AI.test(p))) return parts.map((name) => ({ orcid: null, name }));
  return text ? [{ orcid: null, name: text }] : [];
}

/** what the writers need of `DocumentStore` */
export interface NodeStore {
  doc: EmDocument;
  addNode(node: EmNode): EmNode;
  addEdge(source: string, target: string, edgeType: string): EmEdge;
  deleteEdge(edge: EmEdge): void;
  deleteNode(id: string): void;
  updateNode(id: string, patch: Partial<EmNode>): void;
  clearDataKeys(byNode: ReadonlyMap<string, readonly string[]>): number;
}

const authorId = (p: Named): string => stableId("author", p.orcid || (p.name ?? "").toLowerCase().split(/\s+/).filter(Boolean).join(" "));

/** `ensure_author`: the author with this iD, else the only one of this name (first among
 *  `mine`, who the node already names), else a new one */
function ensureAuthor(st: NodeStore, p: Named, mine: readonly EmNode[]): string {
  const known = st.doc.graph.nodes.filter((n) => live(n) && (n.node_type === "author" || n.node_type === "author_ai"));
  if (p.orcid) {
    const same = known.find((n) => orcidIn(dataOf(n).orcid) === p.orcid);
    if (same) return same.id;
  } else {
    const f = foldName(p.name);
    for (const some of [mine, known]) {
      const same = some.filter((n) => namesOfAuthor(n).has(f));
      if (same.length === 1) return same[0].id;
    }
  }
  const id = authorId(p);
  if (known.some((n) => n.id === id)) return id;
  const ai = !!p.name && !p.orcid && AI.test(p.name);
  st.addNode({ id, node_type: ai ? "author_ai" : "author", name: p.name || p.orcid!, description: "",
    data: ai ? { model: p.name } : p.orcid ? { orcid: p.orcid } : {} } as unknown as EmNode);
  return id;
}

/** an author made from a name typed here, that nothing names any more, goes with it */
function dropOrphanAuthor(st: NodeStore, id: string): void {
  const a = st.doc.graph.nodes.find((n) => n.id === id);
  if (!a || st.doc.graph.edges.some((e) => live(e) && (e.source === id || e.target === id))) return;
  if (id === authorId({ orcid: orcidIn(dataOf(a).orcid), name: String(a.name ?? "") })) st.deleteNode(id);
}

/** `set_author(replace=True)`; an empty text takes the authors away. The caller owns the step.
 *  The old key goes when it is what was read here. Beside authors already in the graph it is
 *  something else — a page not yet updated wrote it, in the same room — and nobody has seen it
 *  here: it stays, for «Undeclared data…» to move (MICRO-PT153: no page takes away another's). */
export function setAuthors(st: NodeStore, nodeId: string, who: unknown, oldKey = "author"): void {
  const node = st.doc.graph.nodes.find((n) => n.id === nodeId);
  if (!node) return;
  const before = targets(st.doc.graph, nodeId, "has_author");
  const old = Object.prototype.hasOwnProperty.call(dataOf(node), oldKey);
  if (!old && words(who) === authorText(st.doc.graph, node, oldKey)) return;   // as it is: two of one name stay two
  const ids = peopleIn(who).map((p) => ensureAuthor(st, p, before));
  for (const id of new Set(ids)) if (!before.some((n) => n.id === id)) st.addEdge(nodeId, id, "has_author");
  for (const a of before) if (!ids.includes(a.id)) {
    for (const e of st.doc.graph.edges.filter((x) => live(x) && x.source === nodeId && x.edge_type === "has_author" && x.target === a.id)) st.deleteEdge(e);
    dropOrphanAuthor(st, a.id);
  }
  if (old && (!before.length || !ids.length)) st.clearDataKeys(new Map([[nodeId, [oldKey]]]));
}

// ── when and where: a property of the node ──────────────────────────────────

const qualeOf = (p: EmNode): unknown => dataOf(p).property_type || p.name;
const propertyOf = (g: GraphPart, id: string, quale: string): EmNode | undefined =>
  targets(g, id, "has_property").find((p) => p.node_type === "property" && (qualeOf(p) === quale || p.name === quale));

/** `date_of`: the property, else the keys of an older file */
export function dateText(g: GraphPart, node: EmNode | undefined): string {
  if (!node) return "";
  const p = propertyOf(g, node.id, START);
  const d = dataOf(node);
  for (const v of [dataOf(p).value, p?.description, d[START], d.date, d.year]) if (!empty(v)) return words(v);
  return "";
}

function writeProperty(st: NodeStore, ownerId: string, quale: string, value: unknown, more: Data, oldKeys: readonly string[]): void {
  const owner = st.doc.graph.nodes.find((n) => n.id === ownerId);
  if (!owner) return;
  const p = propertyOf(st.doc.graph, ownerId, quale);
  if (empty(value)) {
    if (p) {
      const others = st.doc.graph.edges.filter((e) => live(e) && e.target === p.id && e.edge_type === "has_property" && e.source !== ownerId);
      if (others.length) for (const e of st.doc.graph.edges.filter((x) => live(x) && x.target === p.id && x.source === ownerId && x.edge_type === "has_property")) st.deleteEdge(e);
      else st.deleteNode(p.id);
    }
  } else if (p) {
    const d = dataOf(p);
    if (words(d.value) !== words(value) || Object.entries(more).some(([k, v]) => d[k] !== v)) st.updateNode(p.id, { data: { ...d, value, ...more } } as Partial<EmNode>);
  } else {
    const id = uuid5(NS, `property|${ownerId}|${quale}|`);
    st.addNode({ id, node_type: "property", name: quale, description: typeof value === "string" ? value : "",
      data: { property_type: quale, value, ...more } } as unknown as EmNode);
    st.addEdge(ownerId, id, "has_property");
  }
  if (p && !empty(value)) return;   // the key beside it was never shown here: as for the authors
  const there = oldKeys.filter((k) => Object.prototype.hasOwnProperty.call(dataOf(owner), k));
  if (there.length) st.clearDataKeys(new Map([[ownerId, there]]));
}

/** `set_date`; an empty text takes the date away. The caller owns the step. */
export const setDate = (st: NodeStore, nodeId: string, value: string): void =>
  writeProperty(st, nodeId, START, value.trim(), {}, ["date"]);

export interface SitePoint { lon: number; lat: number; crs: string }

/** `site_position`: where the site is on the map — of the graph's own node */
export function sitePointOf(g: GraphPart, node: EmNode | undefined): SitePoint | null {
  if (!node) return null;
  const p = propertyOf(g, node.id, PLACE);
  let at: unknown, crs: unknown;
  if (p) {
    at = dataOf(p).value;
    if (typeof at === "string") try { at = JSON.parse(at); } catch { return null; }
    crs = dataOf(p).crs;
  } else {
    const old = dataOf(node).site_position as Data | null | undefined;
    if (!old || typeof old !== "object") return null;
    at = [old.lon ?? old.lng ?? old.longitude, old.lat ?? old.latitude];
    crs = old.crs;
  }
  if (!Array.isArray(at) || at.length < 2 || empty(at[0]) || empty(at[1])) return null;
  const lon = Number(at[0]), lat = Number(at[1]);
  return Number.isFinite(lon) && Number.isFinite(lat) ? { lon, lat, crs: words(crs) || "EPSG:4326" } : null;
}

/** `set_site_position`; null takes it away. The caller owns the step. */
export const setSitePoint = (st: NodeStore, nodeId: string, at: SitePoint | null): void =>
  writeProperty(st, nodeId, PLACE, at ? [at.lon, at.lat] : null, at ? { crs: at.crs } : {}, ["site_position"]);

/** the properties that belong only to nodes a view leaves out go with them */
export function ownPropertiesOf(g: GraphPart, owners: ReadonlySet<string>): string[] {
  const mine = new Set<string>(), others = new Set<string>();
  for (const e of g.edges) if (e.edge_type === "has_property" && live(e)) (owners.has(e.source) ? mine : others).add(e.target);
  return [...mine].filter((id) => !others.has(id));
}

// ── with what ───────────────────────────────────────────────────────────────

/** `add_software`: a program in the `software` of a DTC step, its entry completed when it is there */
export function withSoftware(listed: unknown, tool: Data & { name: string }): Data[] {
  const out: Data[] = (Array.isArray(listed) ? listed : listed ? [listed] : [])
    .map((s) => (s && typeof s === "object" ? { ...(s as Data) } : { name: words(s) }));
  const same = out.find((s) => s.name === tool.name && Object.entries(tool).every(([k, v]) => !(k in s) || s[k] === v));
  if (same) Object.assign(same, tool);
  else out.push({ ...tool });
  return out;
}

/** `software_name`: the first software of a DTC step, else the `tool` of an older file */
export function softwareName(d: Data): string {
  const name = (s: unknown): string => words(s && typeof s === "object" ? (s as Data).name : s);
  return (Array.isArray(d.software) ? d.software.map(name).find(Boolean) : "") || name(d.tool);
}

/** the area an extractor read (m²): its property `area`, else the key of an older file */
export function areaReading(g: GraphPart, extractorId: string): { property: EmNode | null; value: number | null } {
  for (const e of g.edges) {
    if (e.target !== extractorId || e.edge_type !== "has_data_provenance" || !live(e)) continue;
    const p = g.nodes.find((n) => n.id === e.source);
    if (p && live(p) && p.node_type === "property" && qualeOf(p) === "area") return { property: p, value: Number(dataOf(p).value) };
  }
  const old = dataOf(g.nodes.find((n) => n.id === extractorId)).area_m2;
  return { property: null, value: empty(old) ? null : Number(old) };
}
