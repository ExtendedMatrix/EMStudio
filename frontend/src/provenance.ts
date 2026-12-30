/**
 * MICRO-A-PROPRIO-EREDITATO (E.D., 14 Nov 2026) · own or inherited, and from
 * WHICH node — «la catena dei valori propri del nodo o ereditati da altro nodo è
 * essenziale nell'esperienza utente».
 *
 * The rules are s3Dgraphy's, said there once (`resolvers/provenance.py`,
 * `unit_life.py`, `attribution.py`); this is their reading in the page, so the
 * Inspector, the Tabular columns, the tooltips, the warnings and the Matrix say
 * the same thing without a round trip to the bridge.
 * `scripts/check-provenance.mjs` compares the two, node by node, on a sample of
 * every type of Templu Mare v10 (value, level, origin node).
 *
 *  - `resolveProvenance` → {value, level, origin, chain, via}: the levels are
 *    node · swimlane (an epoch) · life (a unit's end, from its continuity) ·
 *    members (an activity group) · master (a servile node follows the node it
 *    serves) · publisher (a model's Document) · container · graph;
 *  - `mastersOf`: paradata group → the node it serves, property → its owner,
 *    extractor / combiner → the unit(s) it feeds, proxy → the unit of its
 *    geometry, annotated region → its document;
 *  - `unitLife`: a real unit (the datamodel's `family`, `rules.unitFamily`)
 *    lives until a continuity closes it («still existing» otherwise), any
 *    other unit lives in its epoch and a continuity extends it; the limit of an
 *    epoch is not an end (`end_kind` / `bound` «epoch_limit», MICRO-C); the
 *    unit that `changed_from` it takes its place and closes it, as its
 *    continuity node would (MICRO-COL6, E.D. 28 Dec 2026): computed, never
 *    written (`moves`, `successorOf`);
 *  - `epochAttribution`, `redundancyReport`, `datingWarnings`.
 *
 * Pure: an index of the document is built once per pass (`provIndex`) and
 * memoises its answers; build a new one after the graph changes.
 */
import { composeName } from "./person-name";
import type { EmDocument, EmEdge, EmNode } from "./types";
import { dtcKindFamily, isStratigraphicType, unitFamily } from "./rules";
import { t } from "./i18n";

export type ProvRule = "absolute_time_start" | "absolute_time_end" | "author" | "license" | "embargo";
export const PROV_RULES: ProvRule[] = ["absolute_time_start", "absolute_time_end", "author", "license", "embargo"];
export type ProvLevel = "node" | "swimlane" | "life" | "members" | "master" | "set" | "publisher" | "container" | "graph";

export interface Prov {
  value: number | string | null;
  level: ProvLevel | null;
  /** the node the value is WRITTEN on */
  origin: string | null;
  /** the ids from the node to the origin */
  chain: string[];
  /** the first node of an inherited hop: the master, the Document, the container, the member */
  via?: string | null;
  from_level?: ProvLevel | null;
  /** a unit's end: still_existing · ended · ended_undated · birth_only · moved · moved_undated */
  status?: string;
  /** an inherited date: «epoch_limit» = the limit of the epoch `limit_of`, not
   *  a date of the node (MICRO-C-CORREZIONI-ED); «date» = a date written on
   *  another node (a dated continuity…); «open» = a unit still existing: its
   *  end is open, it reaches today (MICRO-LG3), and `value` is null */
  bound?: "epoch_limit" | "date" | "open";
  limit_of?: string | null;
}

const SERVILE = new Set(["ParadataNodeGroup", "property", "extractor", "combiner", "semantic_shape", "annotation_region"]);
const OWN_DATE_SERVILE = new Set(["BR"]);
const MEMBER_DATED = new Set(["ActivityNodeGroup"]);
const MODEL_TYPES = new Set(["representation_model", "representation_model_doc", "representation_model_sf"]);
const CONTAINER = "RepresentationModelNodeGroup";
const EPOCH = "EpochNode";
const TEMPORAL = new Set(["absolute_time_start", "absolute_time_end"]);
const AGG: Partial<Record<ProvRule, (xs: number[]) => number>> = {
  absolute_time_start: (xs) => Math.min(...xs),
  absolute_time_end: (xs) => Math.max(...xs),
};

const removed = (x: { data?: unknown; attributes?: unknown } | undefined): boolean => {
  const d = (x?.data ?? {}) as Record<string, unknown>;
  const a = (x?.attributes ?? {}) as Record<string, unknown>;
  return !!(d.removed || a.removed);
};

export class ProvIndex {
  nodes = new Map<string, EmNode>();
  out = new Map<string, EmEdge[]>();
  inn = new Map<string, EmEdge[]>();
  graphSelf: string | null = null;
  memo = new Map<string, Prov>();
  attrMemo = new Map<string, Attribution>();
  bounds: { starts: Map<string, number>; ends: Map<string, number> } | null = null;
  /** MICRO-PF1 · epoch → the epochs it is a sub-epoch of, built once per index
   *  (`unitLife` rebuilt it for EVERY unit by walking every node: on the
   *  Basilica, 2987 nodes, that was 7.3 s of the 11.5 s opening) */
  mothers: Map<string, string[]> | null = null;
  graphMemo = new Map<ProvRule, string | null>();
  /** older unit → the units that `changed_from` it (`moves`), read once */
  moved: Map<string, Map<string, string>> | null = null;
  /** MICRO-PT144 · the memos of the dated events (s3Dgraphy keeps them on its
   *  EdgeIndex too: `_event_dates`, `_event_sequence`, `_passages`, `_passage_memo`) */
  cache = new Map<string, unknown>();
  constructor(public doc: EmDocument) {
    for (const n of doc.graph.nodes) if (!removed(n as never)) this.nodes.set(n.id, n);
    for (const e of doc.graph.edges) {
      if (removed(e as never) || !this.nodes.has(e.source) || !this.nodes.has(e.target)) continue;
      (this.out.get(e.source) ?? this.out.set(e.source, []).get(e.source)!).push(e);
      (this.inn.get(e.target) ?? this.inn.set(e.target, []).get(e.target)!).push(e);
    }
    for (const n of this.nodes.values()) if (n.node_type === "graph") { this.graphSelf = n.id; break; }
  }
  node(id: string | null | undefined): EmNode | undefined { return id ? this.nodes.get(id) : undefined; }
  nt(id: string): string { return String(this.nodes.get(id)?.node_type ?? ""); }
  isEpoch(id: string): boolean { return this.nt(id) === EPOCH; }
  targets(id: string, et: string): string[] {
    return [...new Set((this.out.get(id) ?? []).filter((e) => e.edge_type === et).map((e) => e.target))];
  }
  sources(id: string, et: string): string[] {
    return [...new Set((this.inn.get(id) ?? []).filter((e) => e.edge_type === et).map((e) => e.source))];
  }
  name(id: string | null | undefined): string { const n = this.node(id); return String(n?.name || id || "?"); }
}

export function provIndex(doc: EmDocument): ProvIndex { return new ProvIndex(doc); }

const dataOf = (n: EmNode | undefined): Record<string, unknown> => ((n?.data ?? {}) as Record<string, unknown>);
const attrsOf = (n: EmNode | undefined): Record<string, unknown> => ((n as { attributes?: Record<string, unknown> } | undefined)?.attributes ?? {});

// ── the getters (builtin_rules.py) ─────────────────────────────────────────

function num(raw: unknown): number | null {
  if (raw == null) return null;
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  const s = String(raw).trim();
  if (s === "") return null;
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
}

const temporalProperty = (ix: ProvIndex, id: string, rule: string): number | null => temporalPropertyFound(ix, id, rule)?.value ?? null;

/** the year and the property that says it (`_node_temporal_property_found`) */
function temporalPropertyFound(ix: ProvIndex, id: string, rule: string): { value: number; property: string } | null {
  for (const e of ix.out.get(id) ?? []) {
    if (e.edge_type !== "has_property") continue;
    const p = ix.node(e.target);
    if (!p || p.node_type !== "property") continue;
    const d = dataOf(p);
    if (d.property_type !== rule && p.name !== rule) continue;
    let raw: unknown = d.value ?? (p as { value?: unknown }).value;
    if ((raw == null || raw === "") && p.description && num(p.description) != null) raw = p.description;
    const v = num(raw);
    if (v != null) return { value: v, property: p.id };
  }
  return null;
}

function formatAuthor(a: EmNode): string | null {
  const desc = String(a.description ?? "").trim();
  if (desc) return desc;
  const d = dataOf(a);
  const name = d.name as string | undefined;
  const surname = d.surname as string | undefined;
  // MICRO-K §B5 · never the surname twice (a name that already carries it)
  if (name && name !== "noname" && surname && surname !== "nosurname") return composeName(name, surname);
  if (name && name !== "noname") return name;
  if (surname && surname !== "nosurname") return surname;
  return a.name ? String(a.name) : null;
}
const isAuthor = (n: EmNode | undefined): boolean => n?.node_type === "author" || n?.node_type === "author_ai";

function joinAuthors(list: EmNode[]): string | null {
  const parts: string[] = [];
  for (const a of list) { const t = formatAuthor(a); if (t && !parts.includes(t)) parts.push(t); }
  return parts.length ? parts.join(" ; ") : null;
}
function formatLicense(l: EmNode): string | null {
  const d = dataOf(l);
  const t = d.license_type as string | undefined;
  const url = d.url as string | undefined;
  if (t && url) return `${t} (${url})`;
  return t || url || (l.name ? String(l.name) : null);
}
function formatEmbargo(n: EmNode): string | null {
  const d = dataOf(n);
  const s = d.embargo_start as string | undefined;
  const e = d.embargo_end as string | undefined;
  const r = (d.reason as string | undefined) ?? "";
  if (s && e) return `${s}..${e}` + (r ? ` (${r})` : "");
  if (s) return `from ${s}` + (r ? ` (${r})` : "");
  return n.name ? String(n.name) : null;
}
function firstTarget(ix: ProvIndex, id: string, et: string, types: string[]): EmNode | undefined {
  for (const e of ix.out.get(id) ?? []) if (e.edge_type === et) { const t = ix.node(e.target); if (t && types.includes(t.node_type)) return t; }
  return undefined;
}

function nodeGetter(ix: ProvIndex, id: string, rule: ProvRule): number | string | null {
  if (TEMPORAL.has(rule)) return temporalProperty(ix, id, rule);
  const a = attrsOf(ix.node(id));
  if (rule === "author") {
    if (a.author) return String(a.author);
    return joinAuthors((ix.out.get(id) ?? []).filter((e) => e.edge_type === "has_author").map((e) => ix.node(e.target)!).filter(isAuthor));
  }
  if (rule === "license") {
    if (a.license) return String(a.license);
    const l = firstTarget(ix, id, "has_license", ["license"]);
    return l ? formatLicense(l) : null;
  }
  if (a.embargo) return String(a.embargo);
  const em = firstTarget(ix, id, "has_embargo", ["embargo"]);
  return em ? formatEmbargo(em) : null;
}

function epochGetter(ix: ProvIndex, id: string, rule: ProvRule): number | string | null {
  if (TEMPORAL.has(rule)) {
    const p = temporalProperty(ix, id, rule);
    if (p != null) return p;
    return num(dataOf(ix.node(id))[rule === "absolute_time_start" ? "start_time" : "end_time"]);
  }
  return nodeGetter(ix, id, rule);
}

function graphScopeMembers(ix: ProvIndex, types: string[]): EmNode[] {
  const out: EmNode[] = [];
  for (const root of ix.nodes.values()) {
    if (root.node_type !== "graph") continue;
    for (const pdg of ix.targets(root.id, "has_paradata_nodegroup"))
      for (const m of ix.sources(pdg, "is_in_paradata_nodegroup")) { const n = ix.node(m); if (n && types.includes(n.node_type)) out.push(n); }
  }
  return out;
}
function graphGetter(ix: ProvIndex, rule: ProvRule): string | null {
  // MICRO-PF1 · the graph's own value is one per index: every node without
  // its own asked it again, each time walking every node (O(N²) on the Basilica)
  if (ix.graphMemo.has(rule)) return ix.graphMemo.get(rule)!;
  const v = graphGetterUncached(ix, rule);
  ix.graphMemo.set(rule, v);
  return v;
}
function graphGetterUncached(ix: ProvIndex, rule: ProvRule): string | null {
  if (rule === "author") return joinAuthors(graphScopeMembers(ix, ["author", "author_ai"]));
  if (rule === "license") { for (const l of graphScopeMembers(ix, ["license"])) { const v = formatLicense(l); if (v) return v; } return null; }
  if (rule === "embargo") { for (const l of graphScopeMembers(ix, ["embargo"])) { const v = formatEmbargo(l); if (v) return v; } return null; }
  return null;
}

// ── masters ────────────────────────────────────────────────────────────────

export function servileKind(n: EmNode | undefined): "servile" | "own_date" | null {
  if (!n) return null;
  if (SERVILE.has(n.node_type)) return "servile";
  if (OWN_DATE_SERVILE.has(n.node_type)) return "own_date";
  return null;
}

function owningDocument(ix: ProvIndex, id: string): string | null {
  let cur: string | null = id;
  const seen = new Set<string>();
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    if (ix.nt(cur) === "document") return cur;
    const up: string[] = ix.sources(cur, "has_file").length ? ix.sources(cur, "has_file") : ix.sources(cur, "has_linked_resource");
    cur = up[0] ?? null;
  }
  return null;
}

function directMasters(ix: ProvIndex, id: string): string[] {
  const nt = ix.nt(id);
  const or = (a: string[], b: () => string[]): string[] => (a.length ? a : b());
  if (nt === "ParadataNodeGroup") return or(ix.sources(id, "has_paradata_nodegroup"), () => ix.targets(id, "is_in_activity"));
  if (nt === "property") {
    const own = [...new Set((ix.inn.get(id) ?? []).filter((e) => e.edge_type === "has_property" && !((e as { attributes?: Record<string, unknown> }).attributes?.inherited)).map((e) => e.source))];
    return or(or(own, () => ix.sources(id, "has_property")), () => ix.targets(id, "is_in_paradata_nodegroup"));
  }
  if (nt === "extractor" || nt === "combiner")
    return or([...new Set([...ix.sources(id, "has_data_provenance"), ...ix.sources(id, "combines")])], () => ix.targets(id, "is_in_paradata_nodegroup"));
  if (nt === "semantic_shape") return ix.sources(id, "has_semantic_shape");
  if (nt === "annotation_region") return [...new Set(ix.targets(id, "is_on_resource").map((t) => owningDocument(ix, t) ?? t))];
  if (nt === "BR") {
    const skip = new Set(["has_first_epoch", "survive_in_epoch", "has_property", "is_in_paradata_nodegroup"]);
    return [...new Set((ix.out.get(id) ?? []).filter((e) => !skip.has(String(e.edge_type)) && !ix.isEpoch(e.target)).map((e) => e.target))];
  }
  return [];
}

export interface Master { id: string; chain: string[] }

export function mastersOf(ix: ProvIndex, id: string): Master[] {
  const n = ix.node(id);
  if (!n || !servileKind(n)) return [];
  const out: Master[] = [];
  const seen = new Set<string>();
  const walk = (cur: string, chain: string[]): boolean => {
    let reached = false;
    for (const m of directMasters(ix, cur)) {
      if (chain.includes(m)) continue;
      const mn = ix.node(m);
      if (!mn) continue;
      if (servileKind(mn) === "servile" && walk(m, [...chain, m])) { reached = true; continue; }
      reached = true;
      if (!seen.has(m)) { seen.add(m); out.push({ id: m, chain: [...chain, m] }); }
    }
    return reached;
  };
  walk(id, [id]);
  return out;
}

// ── the walk ───────────────────────────────────────────────────────────────

const NONE: Prov = { value: null, level: null, origin: null, chain: [] };
const rec = (value: Prov["value"], level: ProvLevel, origin: string | null, chain: string[], extra: Partial<Prov> = {}): Prov =>
  ({ value, level, origin, chain: [...chain], ...extra });

export function laneEpochs(ix: ProvIndex, id: string): string[] {
  return [...ix.targets(id, "has_first_epoch"), ...ix.targets(id, "survive_in_epoch")].filter((t) => ix.isEpoch(t));
}
export function modelEpochs(ix: ProvIndex, id: string): string[] {
  const reach = ix.sources(id, "has_representation_model").filter((s) => ix.isEpoch(s));
  return [...new Set([...reach, ...laneEpochs(ix, id)])];
}

function swimlane(ix: ProvIndex, rule: ProvRule, id: string, epochs: string[]): Prov | null {
  if (!epochs.length) return null;
  const agg = AGG[rule];
  if (agg) {
    const vals: [number, string][] = [];
    for (const e of epochs) { const v = epochGetter(ix, e, rule); if (v != null) vals.push([v as number, e]); }
    if (!vals.length) return null;
    const a = agg(vals.map((x) => x[0]));
    const origin = (vals.find((x) => x[0] === a) ?? vals[0])[1];
    return rec(a, "swimlane", origin, [id, origin]);
  }
  for (const e of epochs) { const v = epochGetter(ix, e, rule); if (v != null) return rec(v, "swimlane", e, [id, e]); }
  return null;
}

function combine(rule: ProvRule, id: string, level: ProvLevel, found: Prov[], via: string[][]): Prov | null {
  // MICRO-LG3 · an OPEN end (a unit still existing) is the latest of all: the
  // union of the lives reaches today
  if (rule === "absolute_time_end") {
    const i = found.findIndex((f) => f?.bound === "open" && f.value == null);
    if (i >= 0) {
      const f = found[i], v = via[i];
      return rec(null, level, f.origin, [...new Set([id, ...v.slice(1), ...f.chain.slice(1)])],
        { via: v.length > 1 ? v[v.length - 1] : null, from_level: f.level, bound: "open", status: f.status });
    }
  }
  const pairs = found.map((f, i) => [f, via[i]] as const).filter(([f]) => f && f.value != null && f.level !== "graph");
  if (!pairs.length) return null;
  const agg = AGG[rule];
  let f: Prov, v: string[], val: Prov["value"];
  if (agg) {
    val = agg(pairs.map(([x]) => x.value as number));
    [f, v] = (pairs.find(([x]) => x.value === val) ?? pairs[0]) as [Prov, string[]];
  } else { [f, v] = pairs[0] as [Prov, string[]]; val = f.value; }
  const chain = [...new Set([id, ...v.slice(1), ...f.chain.slice(1)])];
  return rec(val, level, f.origin, chain, { via: v.length > 1 ? v[v.length - 1] : null, from_level: f.level });
}

export function isLifeBearing(n: EmNode | undefined): boolean {
  return !!n && isStratigraphicType(n.node_type) && n.node_type !== "BR" && n.node_type !== "SE";
}

export function resolveProvenance(ix: ProvIndex, id: string, rule: ProvRule, seen: Set<string> = new Set()): Prov {
  const n = ix.node(id);
  if (!n || seen.has(id)) return { ...NONE };
  const key = `${id}\u0000${rule}`;
  const m = ix.memo.get(key);
  if (m) return { ...m };
  const s2 = new Set(seen); s2.add(id);
  const r = walk(ix, n, id, rule, s2);
  // the limit of an epoch is not a date of the node (MICRO-C-CORREZIONI-ED)
  if (TEMPORAL.has(rule) && r.value != null && r.origin && r.origin !== id && !r.bound) {
    if (ix.isEpoch(r.origin)) { r.bound = "epoch_limit"; r.limit_of = r.origin; }
    else r.bound = "date";
  }
  ix.memo.set(key, r);
  return { ...r };
}

function walk(ix: ProvIndex, n: EmNode, id: string, rule: ProvRule, seen: Set<string>): Prov {
  const nt = n.node_type;
  const sub = (o: string): Prov => resolveProvenance(ix, o, rule, seen);
  const graphLevel = (): Prov => {
    const v = graphGetter(ix, rule);
    if (v == null) return { ...NONE };
    return rec(v, "graph", ix.graphSelf, ix.graphSelf ? [id, ix.graphSelf] : [id]);
  };
  if (nt === EPOCH) {
    const r = swimlane(ix, rule, id, [id]);
    if (r) { r.chain = [id]; return r; }
    return graphLevel();
  }
  const own = nodeGetter(ix, id, rule);
  if (own != null) return rec(own, "node", id, [id]);
  // MICRO-PT144 · s3Dgraphy MICRO-COL7: one date alone is the whole event
  if (nt === EVENT && TEMPORAL.has(rule)) {
    const v = eventDates(ix, id)[rule === "absolute_time_start" ? 0 : 1];
    if (v != null) return rec(v, "node", id, [id]);
  }
  const kind = servileKind(n);
  if (kind === "servile") {
    const real = mastersOf(ix, id).filter((x) => x.id !== id);
    if (real.length) {
      const r = combine(rule, id, "master", real.map((x) => sub(x.id)), real.map((x) => x.chain));
      if (r) return r;
      return graphLevel();
    }
    return swimlane(ix, rule, id, laneEpochs(ix, id)) ?? graphLevel();
  }
  if (kind === "own_date") {
    const r = swimlane(ix, rule, id, laneEpochs(ix, id));
    if (r) return r;
    const ms = mastersOf(ix, id);
    return combine(rule, id, "master", ms.map((x) => sub(x.id)), ms.map((x) => x.chain)) ?? graphLevel();
  }
  if (MEMBER_DATED.has(nt) && TEMPORAL.has(rule)) {
    const members = ix.sources(id, "is_in_activity");
    const r = combine(rule, id, "members", members.map(sub), members.map((x) => [id, x]));
    if (r) return r;
    return swimlane(ix, rule, id, laneEpochs(ix, id)) ?? graphLevel();
  }
  if (MODEL_TYPES.has(nt) || nt === CONTAINER) {
    const r = swimlane(ix, rule, id, modelEpochs(ix, id));
    if (r) return r;
    // MICRO-D-GIS-DOCUMENTI p.6 · the Document's date never passes to the container (its author and licence do)
    const pubs = nt === CONTAINER && TEMPORAL.has(rule) ? []
      : [...new Set(["has_representation_model", "has_representation_model_doc"].flatMap((et) => ix.sources(id, et)).filter((s) => ix.nt(s) === "document"))];
    const rp = combine(rule, id, "publisher", pubs.map(sub), pubs.map((p) => [id, p]));
    if (rp) return rp;
    if (nt !== CONTAINER) {
      const cs = ix.targets(id, "is_in_representation_model_group");
      const rc = combine(rule, id, "container", cs.map(sub), cs.map((c) => [id, c]));
      if (rc) return rc;
    }
    return graphLevel();
  }
  // resources and their files: the set they are part of, then the document
  // that links them (an entry of a catalogue inherits the catalogue's) —
  // provenance.py RESOURCE_TYPES (MICRO-B-DOCUMENTI-MEDIA)
  if (nt === "resource" || nt === "resource_file") {
    const r = swimlane(ix, rule, id, laneEpochs(ix, id));
    if (r) return r;
    const ups = ix.sources(id, nt === "resource_file" ? "has_file" : "has_sub_resource");
    const rs = combine(rule, id, "set", ups.map(sub), ups.map((u) => [id, u]));
    if (rs) return rs;
    const pubs = ix.sources(id, "has_linked_resource").filter((s) => ix.nt(s) === "document");
    return combine(rule, id, "publisher", pubs.map(sub), pubs.map((p) => [id, p])) ?? graphLevel();
  }
  let lanes = laneEpochs(ix, id);
  if (rule === "absolute_time_end" && isLifeBearing(n)) {
    const life = unitLife(ix, id);
    // MICRO-COL6 · the unit that takes its place closes it; a year that is only
    // the limit of an epoch says so
    if (isMoved(life)) return rec(life.end_value, "life", life.end_origin, life.end_chain,
      { status: life.status, ...(life.end_limit_of ? { bound: "epoch_limit" as const, limit_of: life.end_limit_of } : {}) });
    if (life.end_value != null) return rec(life.end_value, "life", life.end_origin, life.end_chain, { status: life.status });
    // MICRO-LG3 · a unit still existing reaches today: its end is OPEN, never
    // the limit of the latest epoch of the graph
    if (life.status === "still_existing" || (life.status === "undated" && life.real && !continuitiesOf(ix, id).length))
      return rec(null, "life", id, [id], { status: "still_existing", bound: "open" });
  }
  if (rule === "absolute_time_start" && isLifeBearing(n)) {
    // MICRO-PT144 · s3Dgraphy MICRO-COL7: born when the event that produced it ends
    const born = birthEvent(ix, id);
    if (born) return rec(born.end, "life", born.id, [id, born.id]);
    // MICRO-LG3 · a real unit is born in its first epoch: one it survives in
    // (observed in a campaign) is not its beginning
    if (unitFamily(nt) === "real") lanes = ix.targets(id, "has_first_epoch").filter((x) => ix.isEpoch(x));
  }
  return swimlane(ix, rule, id, lanes) ?? graphLevel();
}

// ── the life of a unit (unit_life.py) ──────────────────────────────────────

export type LifeWarningRule = "changed_from_undated" | "changed_from_too_early" | "continuity_after_changed_from"
  // MICRO-PT144 · s3Dgraphy MICRO-COL7: the dated events
  | "event_outside_epoch" | "event_ends_before_it_begins" | "event_and_own_start" | "event_and_continuity";
/** a dated stratigraphic event as `unit_life` gives it (`_event_label`): the
 *  label is the library's, in its two languages; the page says it with
 *  `t("pv.state.in_progress")` */
export interface LifeEvent { id: string; name: string; start: number; end: number; label: string; label_en: string; older?: string }
export interface LifeWarning { rule: LifeWarningRule; unit: string; other: string; message: string }

export interface Life {
  unit: string; real: boolean; birth: string | null; end_epoch: string | null; continuity: string | null;
  /** `moved` / `moved_undated`: closed by the unit that `changed_from` it (`successor`, MICRO-COL6) */
  status: "still_existing" | "ended" | "ended_undated" | "birth_only" | "undated" | "moved" | "moved_undated";
  epochs: string[]; why: string; declared: string[]; redundant: string[]; contradicting: string[];
  end_value: number | null; end_origin: string | null; end_chain: string[]; end_dated: boolean;
  /** «dated» (a dated continuity, or the cut it is one act with), «epoch_limit»
   *  (the limit of the epoch `end_limit_of`, not an end of the unit), «open»
   *  (still existing: it reaches today), «successor» (the beginning of the unit
   *  that takes its place; `end_limit_of` is then the epoch whose START gives
   *  the year, null when the successor has a date of its own) */
  end_kind: "dated" | "epoch_limit" | "open" | "successor" | "event" | null; end_limit_of: string | null;
  /** the unit that takes its place, when it is what closes it */
  successor: string | null;
  /** what the rule of the successor could not decide or had to set aside */
  warnings: LifeWarning[];
  /** MICRO-PT144 (s3Dgraphy MICRO-COL7) · the dated event that ends the unit
   *  (`end_kind` «event», `end_origin` the SE), the one that produced it, and
   *  the year that one ends (when the unit is born) */
  end_event: LifeEvent | null; start_event: LifeEvent | null; start_value: number | null;
}

/** closed by the unit that takes its place (s3Dgraphy `unit_life.MOVED`) */
export const isMoved = (l: { status: string }): boolean => l.status === "moved" || l.status === "moved_undated";

function epochBounds(ix: ProvIndex): { starts: Map<string, number>; ends: Map<string, number> } {
  if (ix.bounds) return ix.bounds;
  const starts = new Map<string, number>(), ends = new Map<string, number>();
  for (const n of ix.nodes.values()) {
    if (n.node_type !== EPOCH) continue;
    const s = epochGetter(ix, n.id, "absolute_time_start"); if (s != null) starts.set(n.id, s as number);
    const e = epochGetter(ix, n.id, "absolute_time_end"); if (e != null) ends.set(n.id, e as number);
  }
  ix.bounds = { starts, ends };
  return ix.bounds;
}

/** `[earliest start, latest end]` of an epoch as far as the graph says: its own
 *  bounds inside its mother's (`has_sub_epoch`), a bound it lacks or has outside
 *  taken from her (s3Dgraphy `_undated_bounds` over `Graph.epoch_intervals`) */
function effectiveBounds(ix: ProvIndex, epoch: string, active: Set<string> = new Set()): [number | null, number | null] {
  const { starts, ends } = epochBounds(ix);
  let s = starts.get(epoch) ?? null, e = ends.get(epoch) ?? null;
  const mother = (ix.inn.get(epoch) ?? []).find((x) => x.edge_type === "has_sub_epoch" && x.source !== epoch && ix.isEpoch(x.source))?.source
    ?? (ix.out.get(epoch) ?? []).find((x) => x.edge_type === "is_in_epoch" && x.target !== epoch && ix.isEpoch(x.target))?.target;
  if (mother === undefined || active.has(mother)) return [s, e];
  const [ps, pe] = effectiveBounds(ix, mother, new Set([...active, epoch]));
  if (ps != null && (s == null || s < ps)) s = ps;
  if (pe != null && (e == null || e > pe)) e = pe;
  return [s, e];
}

function epochMothers(ix: ProvIndex): Map<string, string[]> {
  if (ix.mothers) return ix.mothers;
  const mothers = new Map<string, string[]>();
  for (const [src, es] of ix.out) {
    const seen = new Set<string>();
    for (const e of es) {
      if (e.edge_type !== "has_sub_epoch" || seen.has(e.target)) continue;
      seen.add(e.target);
      (mothers.get(e.target) ?? mothers.set(e.target, []).get(e.target)!).push(src);
    }
  }
  ix.mothers = mothers;
  return mothers;
}

export function continuitiesOf(ix: ProvIndex, id: string): string[] {
  return [...new Set((ix.inn.get(id) ?? []).filter((e) => ix.nt(e.source) === "BR").map((e) => e.source))];
}

const fmtYear = (v: number): string => String(v);

/** a unit's own `absolute_time_start` */
const ownStart = (ix: ProvIndex, id: string): number | null => temporalProperty(ix, id, "absolute_time_start");

/** a unit's own start, else the start of its earliest dated first epoch */
function unitStart(ix: ProvIndex, id: string): number | null {
  const v = ownStart(ix, id);
  if (v != null) return v;
  const { starts } = epochBounds(ix);
  const vals = ix.targets(id, "has_first_epoch").map((e) => starts.get(e)).filter((x): x is number => x != null);
  return vals.length ? Math.min(...vals) : null;
}

const continuityDate = (ix: ProvIndex, br: string): number | null =>
  temporalProperty(ix, br, "absolute_time_end") ?? temporalProperty(ix, br, "absolute_time_start");

/** the cut that is ONE ACT with the continuity closing the unit
 *  (`removal_cut_of`, MICRO-LG3): it `cuts` the unit and is linked to the BR */
function removalCutOf(ix: ProvIndex, id: string, br: string): { cut: string; date: number | null } | null {
  const cutters = [...ix.sources(id, "cuts"), ...ix.targets(id, "is_cut_by")];
  const linked = new Set([...(ix.out.get(br) ?? []).map((e) => e.target), ...(ix.inn.get(br) ?? []).map((e) => e.source)]);
  const c = cutters.find((x) => linked.has(x));
  return c ? { cut: c, date: unitStart(ix, c) } : null;
}

// ── MICRO-COL6 · the newer unit closes the older ───────────────────────────

/** each epoch's EFFECTIVE start (`Graph.epoch_intervals`): a sub-epoch is
 *  restricted by its parent */
function effectiveStarts(ix: ProvIndex): Map<string, number> {
  const { starts } = epochBounds(ix);
  const parent = new Map<string, string>();
  for (const e of ix.doc.graph.edges) {
    const [child, par] = e.edge_type === "has_sub_epoch" ? [e.target, e.source] : e.edge_type === "is_in_epoch" ? [e.source, e.target] : ["", ""];
    if (child && child !== par && ix.isEpoch(child) && ix.isEpoch(par) && !parent.has(child)) parent.set(child, par);
  }
  const out = new Map<string, number>();
  const done = new Set<string>(), active = new Set<string>();
  const resolve = (id: string): number | undefined => {
    if (done.has(id)) return out.get(id);
    let v = starts.get(id);
    const p = parent.get(id);
    if (p && !active.has(p)) {
      active.add(id);
      const pv = resolve(p);
      active.delete(id);
      if (pv != null && (v == null || v < pv)) v = pv;
    }
    done.add(id);
    if (v != null) out.set(id, v);
    return v;
  };
  for (const n of ix.nodes.values()) if (n.node_type === EPOCH) resolve(n.id);
  return out;
}

/** older unit → {newer unit: edge type}: the `changed_from` / `changed_to`
 *  between two stratigraphic units along which the newer closes the older. Left
 *  out: an arc of a cycle, and an arc drawn the other way (the newer born
 *  before the older: the warning `changed_from_reversed` proposes to turn it).
 *  s3Dgraphy `unit_life.moves`. */
export function moves(ix: ProvIndex): Map<string, Map<string, string>> {
  if (ix.moved) return ix.moved;
  const arcs: { nu: string; old: string; et: string }[] = [];
  for (const es of ix.out.values()) for (const e of es) {
    const et = String(e.edge_type);
    const [nu, old] = et === "changed_from" ? [e.source, e.target] : et === "changed_to" ? [e.target, e.source] : ["", ""];
    if (nu && isLifeBearing(ix.node(nu)) && isLifeBearing(ix.node(old))) arcs.push({ nu, old, et });
  }
  const out = new Map<string, Map<string, string>>();
  if (arcs.length) {
    const eff = effectiveStarts(ix);
    const born = (id: string): number | null => {
      const v = ix.targets(id, "has_first_epoch").map((e) => eff.get(e)).filter((x): x is number => x != null);
      return v.length ? Math.min(...v) : null;
    };
    const older = new Map<string, string[]>();
    for (const a of arcs) (older.get(a.nu) ?? older.set(a.nu, []).get(a.nu)!).push(a.old);
    const reaches = (start: string, goal: string): boolean => {
      const seen = new Set<string>(), todo = [start];
      while (todo.length) {
        const cur = todo.pop()!;
        if (cur === goal) return true;
        if (!seen.has(cur)) { seen.add(cur); todo.push(...(older.get(cur) ?? [])); }
      }
      return false;
    };
    for (const { nu, old, et } of arcs) {
      const bn = born(nu), bo = born(old);
      if (bn != null && bo != null && bn < bo) continue;   // drawn the other way
      if (reaches(old, nu)) continue;                      // a cycle
      const m = out.get(old) ?? out.set(old, new Map()).get(old)!;
      if (!m.has(nu)) m.set(nu, et);
    }
  }
  ix.moved = out;
  return out;
}

// ── MICRO-PT144 · the stratigraphic event dates the passage (s3Dgraphy MICRO-COL7, MICRO-COL10) ──
//
// With `N is_after SE is_after O` and readable dates on the SE — its own
// `absolute_time_start` / `absolute_time_end`, one alone counts for both — O ends
// when the event begins and N is born when it ends, when the graph already says
// that O ends: `N changed_from O`, or a BR of O linked to that SE by any edge. A
// date that contradicts an epoch is set aside with a warning; an SE without
// dates changes nothing. O is there in every epoch that begins BEFORE the event
// (MICRO-COL10). s3Dgraphy `unit_life.py`, read here line by line.

const EVENT = "SE";

const memo = <T>(ix: ProvIndex, key: string, make: () => T): T => {
  if (ix.cache.has(key)) return ix.cache.get(key) as T;
  const v = make();
  ix.cache.set(key, v);
  return v;
};

/** `(start, end)` written ON the event (never its epoch): one date alone counts
 *  for both; `[null, null]` without dates, or when it ends before it begins */
export function eventDates(ix: ProvIndex, se: string): [number, number] | [null, null] {
  return memo(ix, `ed\u0000${se}`, () => {
    let s = temporalProperty(ix, se, "absolute_time_start"), e = temporalProperty(ix, se, "absolute_time_end");
    s = s ?? e; e = e ?? s;
    return s == null || e == null || s > e ? [null, null] : [s, e];
  });
}

/** what every event `is_after` (below) and what `is_after` it (above) */
function eventSequence(ix: ProvIndex): { below: Map<string, string[]>; above: Map<string, string[]> } {
  return memo(ix, "seq", () => {
    const below = new Map<string, string[]>(), above = new Map<string, string[]>();
    const add = (m: Map<string, string[]>, k: string, v: string): void => {
      const l = m.get(k) ?? m.set(k, []).get(k)!;
      if (!l.includes(v)) l.push(v);
    };
    for (const es of ix.out.values()) for (const e of es) {
      const [nu, old] = e.edge_type === "is_after" ? [e.source, e.target] : e.edge_type === "is_before" ? [e.target, e.source] : ["", ""];
      if (!nu) continue;
      if (ix.nt(nu) === EVENT) add(below, nu, old);
      if (ix.nt(old) === EVENT) add(above, old, nu);
    }
    return { below, above };
  });
}

/** every event that PRODUCES a unit out of another, dated or not:
 *  `newer is_after event is_after older` and `newer changed_from older` */
export function passages(ix: ProvIndex): { event: string; older: string; newer: string }[] {
  return memo(ix, "passages", () => {
    const { below, above } = eventSequence(ix);
    const out: { event: string; older: string; newer: string }[] = [];
    if (!below.size || !above.size) return out;
    for (const [old, newer] of moves(ix)) for (const nu of newer.keys())
      for (const [se, bl] of below) if (bl.includes(old) && (above.get(se) ?? []).includes(nu)) out.push({ event: se, older: old, newer: nu });
    return out;
  });
}

function eventLabel(ix: ProvIndex, se: string, start: number, end: number): LifeEvent {
  const name = ix.name(se);
  return { id: se, name, start, end, label: `in corso: ${name}`, label_en: `in progress: ${name}` };
}

const eventWarning = (unit: string, se: string, rule: LifeWarningRule, message: string): LifeWarning =>
  ({ rule, unit, other: se, message });

/** the year a unit begins with a date of its own: written on it, else the end
 *  of the event that produced it */
function begins(ix: ProvIndex, id: string): number | null {
  return ownStart(ix, id) ?? birthEvent(ix, id)?.end ?? null;
}

/** the warning of an event that ends before it begins, or null */
function undatedOrWrong(ix: ProvIndex, unit: string, se: string): LifeWarning | null {
  const s = temporalProperty(ix, se, "absolute_time_start"), e = temporalProperty(ix, se, "absolute_time_end");
  if (s == null || e == null || s <= e) return null;
  return eventWarning(unit, se, "event_ends_before_it_begins",
    t("pv.msg.event_ends_before_it_begins", { n: ix.name(se), e: fmtYear(e), s: fmtYear(s) }));
}

interface Passage { start: number; end: number; first: string; last: string; events: [number, number, string][] }

const tupleLess = (a: [number, number, string], b: [number, number, string]): number =>
  a[0] - b[0] || a[1] - b[1] || (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0);

/** the dated events between `old` and `nu` (`nu changed_from old`): the older
 *  ends at the earliest beginning, the newer is born at the latest end */
function passage(ix: ProvIndex, old: string, nu: string): { rec: Passage | null; warnings: LifeWarning[] } {
  return memo(ix, `pa\u0000${old}\u0000${nu}`, () => {
    const { starts, ends } = epochBounds(ix);
    const kept: [number, number, string][] = [];
    const warnings: LifeWarning[] = [];
    for (const p of passages(ix)) {
      if (p.older !== old || p.newer !== nu) continue;
      const se = p.event;
      const [s, e] = eventDates(ix, se);
      if (s == null || e == null) {
        const wrong = undatedOrWrong(ix, old, se);
        if (wrong) warnings.push(wrong);
        continue;
      }
      const n = ix.name(se), a = ix.name(old), b = ix.name(nu);
      let begin = begins(ix, old);
      if (begin == null) { const bo = birthOf(ix, old); begin = bo != null ? starts.get(bo) ?? null : null; }
      if (begin != null && s < begin) {
        warnings.push(eventWarning(old, se, "event_outside_epoch",
          t("pv.msg.event_before_older", { n, s: fmtYear(s), a, begin: fmtYear(begin) })));
        continue;
      }
      const born = birthOf(ix, nu);
      const lo = born != null ? starts.get(born) : undefined, hi = born != null ? ends.get(born) : undefined;
      if ((lo != null && e < lo) || (hi != null && e > hi)) {
        warnings.push(eventWarning(old, se, "event_outside_epoch",
          t("pv.msg.event_outside_newer", { n, e: fmtYear(e), ep: ix.name(born), b })));
        continue;
      }
      kept.push([s, e, se]);
    }
    let rec: Passage | null = null;
    if (kept.length) {
      const sorted = [...kept].sort(tupleLess);
      const [s, , first] = sorted[0];
      const [e, last] = kept.map(([, e2, se]) => [e2, se] as [number, string])
        .reduce((x, y) => (y[0] > x[0] || (y[0] === x[0] && y[1] > x[1]) ? y : x));
      rec = { start: s, end: e, first, last, events: sorted };
      const own = ownStart(ix, nu);
      if (own != null && own !== e)
        warnings.push(eventWarning(old, last, "event_and_own_start",
          t("pv.msg.event_and_own_start", { b: ix.name(nu), own: fmtYear(own), n: ix.name(last), e: fmtYear(e) })));
    }
    return { rec, warnings };
  });
}

/** the dated event that produced `id` (the last to end, when several did) */
export function birthEvent(ix: ProvIndex, id: string): LifeEvent | null {
  return memo(ix, `be\u0000${id}`, () => {
    const olders = [...new Set(passages(ix).filter((p) => p.newer === id).map((p) => p.older))];
    const found: [number, string, string][] = [];
    for (const old of olders) { const r = passage(ix, old, id).rec; if (r) found.push([r.end, r.last, old]); }
    if (!found.length) return null;
    const cmp = (a: [number, string, string], b: [number, string, string]): number =>
      a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0) || (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0);
    const [, se, old] = found.reduce((x, y) => (cmp(y, x) > 0 ? y : x));
    const [s, e] = eventDates(ix, se);
    return { ...eventLabel(ix, se, s!, e!), older: old };
  });
}

/** the dated event a continuity (BR) of `id` is linked to by any edge: the unit
 *  ends when it begins. Not an event the unit itself is above */
function continuityEvent(ix: ProvIndex, id: string, br: string): { event: { se: string; start: number; end: number } | null; warnings: LifeWarning[] } {
  const linked = [...new Set([...(ix.out.get(br) ?? []).map((e) => e.target), ...(ix.inn.get(br) ?? []).map((e) => e.source)])];
  const { above } = eventSequence(ix);
  const { starts, ends } = epochBounds(ix);
  const kept: [number, string, number][] = [];
  const warnings: LifeWarning[] = [];
  for (const se of linked) {
    if (ix.nt(se) !== EVENT || (above.get(se) ?? []).includes(id)) continue;
    const [s, e] = eventDates(ix, se);
    if (s == null || e == null) {
      const wrong = undatedOrWrong(ix, id, se);
      if (wrong) warnings.push(wrong);
      continue;
    }
    const n = ix.name(se), a = ix.name(id);
    let begin = begins(ix, id);
    if (begin == null) { const bo = birthOf(ix, id); begin = bo != null ? starts.get(bo) ?? null : null; }
    if (begin != null && s < begin) {
      warnings.push(eventWarning(id, se, "event_outside_epoch",
        t("pv.msg.event_before_older", { n, s: fmtYear(s), a, begin: fmtYear(begin) })));
      continue;
    }
    const eps = ix.targets(br, "has_first_epoch").filter((x) => ix.isEpoch(x) && starts.has(x));
    if (eps.length && !eps.some((x) => starts.get(x)! <= s && (ends.get(x) == null || s <= ends.get(x)!))) {
      const ep = eps.reduce((x, y) => (starts.get(y)! > starts.get(x)! ? y : x));
      warnings.push(eventWarning(id, se, "event_outside_epoch",
        t("pv.msg.event_outside_continuity", { n, s: fmtYear(s), ep: ix.name(ep), a })));
      continue;
    }
    kept.push([s, se, e]);
  }
  if (!kept.length) return { event: null, warnings };
  const [s, se, e] = kept.reduce((x, y) => (y[0] < x[0] || (y[0] === x[0] && (y[1] < x[1] || (y[1] === x[1] && y[2] < x[2]))) ? y : x));
  const own = continuityDate(ix, br);
  if (own != null) {
    if (own !== s)
      warnings.push(eventWarning(id, se, "event_and_continuity",
        t("pv.msg.event_and_continuity", { a: ix.name(id), own: fmtYear(own), n: ix.name(se), s: fmtYear(s) })));
    return { event: null, warnings };
  }
  return { event: { se, start: s, end: e }, warnings };
}

/** the units whose end is read from more than their own continuity: those
 *  another `changed_from` and those with a BR linked to an event (where the
 *  warnings of the two rules are) */
export function closedUnits(ix: ProvIndex): string[] {
  const out = new Set<string>(moves(ix).keys());
  for (const id of ix.nodes.keys()) {
    if (ix.nt(id) !== "BR") continue;
    const outs = ix.out.get(id) ?? [];
    const linked = [...outs.map((e) => e.target), ...(ix.inn.get(id) ?? []).map((e) => e.source)];
    if (linked.some((o) => ix.nt(o) === EVENT))
      for (const e of outs) if (isLifeBearing(ix.node(e.target))) out.add(e.target);
  }
  return [...out];
}

/** the year up to which a unit closed by a dated event is there: the beginning
 *  of the event, or the end written on the unit when it is earlier */
function untilEvent(ix: ProvIndex, id: string, start: number): number {
  const own = temporalProperty(ix, id, "absolute_time_end");
  return own == null ? start : Math.min(start, own);
}

/** does the older unit live in `epoch`, its birth apart? Before the successor's
 *  epoch and, closed by a dated event, in every epoch that begins before it */
function livesIn(ix: ProvIndex, epoch: string, succ: Successor, until: number | null, known?: number): boolean {
  const start = known ?? epochBounds(ix).starts.get(epoch);
  return beforeSuccessor(ix, epoch, succ, known) || (until != null && start !== undefined && start < until);
}

/** MICRO-COL12 (s3Dgraphy `_denied`) · does the order of the epochs deny a
 *  survival written towards `epoch`, which has no dates? Only what is known
 *  denies: with no bound of the epoch and no closure in the birth epoch, no */
function denied(ix: ProvIndex, id: string, epoch: string, birth: string | null, succ: Successor | null,
                until: number | null, endEpoch: string | null, end: number | null): boolean {
  const { starts } = epochBounds(ix);
  const [low, high] = effectiveBounds(ix, epoch);
  const b0 = birth != null ? starts.get(birth) : undefined;
  if (b0 !== undefined && high != null && high <= b0) return true;   // over before the unit is born
  if (succ) {
    if (epoch === succ.epoch && until != null && !succ.together) return false;   // the event falls in it
    return !livesIn(ix, epoch, succ, until, low ?? undefined);
  }
  for (const nu of moves(ix).get(id)?.keys() ?? []) if (birthOf(ix, nu) === epoch) return true;   // the newer unit is in its place
  if (endEpoch != null && endEpoch === birth) return true;   // closed in the epoch it is born in
  const top = endEpoch != null ? starts.get(endEpoch) : undefined;
  return low != null && ((end != null && low >= end) || (until == null && top !== undefined && low > top));
}

/** what a unit is in a year (s3Dgraphy `unit_state`, MICRO-COL7): `in_progress`
 *  while the event that closes it, or the one that produces it, is going on —
 *  «in corso: <SE>»; the year an event begins closes the older, the year it
 *  ends the newer is there; the limit of an epoch is still inside it */
export type UnitStateKind = "not_yet" | "alive" | "ended" | "in_progress" | "unknown";
export function unitState(ix: ProvIndex, id: string, year: number): { state: UnitStateKind; event: string | null; label: string } {
  const node = ix.node(id);
  const state = (kind: UnitStateKind, ev: LifeEvent | null = null, older: string | null = null, newer: string | null = null) => {
    let event = ev;
    const rec = event && older && newer ? passage(ix, older, newer).rec : null;
    if (rec && rec.start <= year && year < rec.end) {
      const now = rec.events.find((x) => x[0] <= year && year < x[1]);
      event = now ? eventLabel(ix, now[2], now[0], now[1]) : event;
    } else if (rec || (event && !(event.start <= year && year < event.end))) event = null;
    if (event) return { state: "in_progress" as const, event: event.id, label: t("pv.state.in_progress", { name: event.name }) };
    return { state: kind, event: null, label: t(`pv.state.${kind}`) };
  };
  if (!node || !isLifeBearing(node)) return state("unknown");
  const life = unitLife(ix, id);
  const start = resolveProvenance(ix, id, "absolute_time_start"), end = resolveProvenance(ix, id, "absolute_time_end");
  const s = start.value as number | null, e = end.value as number | null;
  if (s != null && year < s) {
    const ev = life.start_event;
    return state("not_yet", ev && start.origin === ev.id ? ev : null, ev?.older ?? null, id);
  }
  if (e != null) {
    const limit = end.bound === "epoch_limit";
    if (year > e || (year === e && !limit)) {
      const ev = life.end_event;
      return state("ended", ev && end.origin === ev.id ? ev : null, id, life.successor);
    }
  } else if (s == null) return state("unknown");
  return state("alive");
}

interface Successor {
  unit: string; relation: string; own: number | null; epoch: string | null; epochStart: number | null;
  /** the two are born in one epoch */
  together: boolean;
  /** the year the older ends; null: nothing says it */
  value: number | null; limitOf: string | null;
  /** false: born in one epoch, and nothing says when in it */
  dated: boolean;
  /** MICRO-PT144 · the dated events between the two (`_passage`), or null */
  event: Passage | null;
}

function birthOf(ix: ProvIndex, id: string): string | null {
  const { starts } = epochBounds(ix);
  const firsts = ix.targets(id, "has_first_epoch").filter((x) => ix.isEpoch(x));
  const st = (e: string): number => starts.get(e) ?? Infinity;
  return firsts.length ? firsts.reduce((a, b) => (st(b) < st(a) ? b : a)) : null;
}

/** MICRO-PT150 · a unit whose OWN date is outside the epoch it is born in. */
export interface UnitOutsideEpoch {
  unit: string;
  /** the property that holds the date, the year it says, and which date it is */
  property: string; year: number; quale: "absolute_time_start" | "absolute_time_end";
  /** its first epoch, and the bounds it declares (null: open there) */
  epoch: string; lo: number | null; hi: number | null;
  /** the epochs that hold the year, the narrowest first */
  holding: string[];
}

/** MICRO-PT150 p.2 (E.D., 29 Dec 2026) · the units whose date and first epoch do
 *  not agree. The lane is `has_first_epoch`'s: a date moves no unit, so the two
 *  are said. The dates and the epochs are read as the life of a unit reads them
 *  (s3Dgraphy `unit_life`); the library has no warning of its own for this
 *  (dev251 and after): these rows are NOT among `datingWarnings`, which repeats it.
 *  The start is outside on either side; an end alone only when it comes BEFORE
 *  the epoch, since a unit may well end in a later one. An SE has no life: not here. */
export function unitsOutsideFirstEpoch(ix: ProvIndex): UnitOutsideEpoch[] {
  const { starts, ends } = epochBounds(ix);
  const epochs = [...ix.nodes.keys()].filter((e) => ix.isEpoch(e) && (starts.has(e) || ends.has(e)));
  const before = (e: string, y: number): boolean => y < (starts.get(e) ?? -Infinity);
  const holds = (e: string, y: number): boolean => !before(e, y) && y <= (ends.get(e) ?? Infinity);
  const width = (e: string): number => (ends.get(e) ?? Infinity) - (starts.get(e) ?? -Infinity);
  const out: UnitOutsideEpoch[] = [];
  for (const [id, n] of ix.nodes) {
    if (!isLifeBearing(n)) continue;
    const epoch = birthOf(ix, id);
    if (!epoch) continue;
    const start = temporalPropertyFound(ix, id, "absolute_time_start");
    const found = start ?? temporalPropertyFound(ix, id, "absolute_time_end");
    if (!found) continue;
    const y = found.value;
    const firsts = ix.targets(id, "has_first_epoch").filter((e) => ix.isEpoch(e));
    if (start ? firsts.some((e) => holds(e, y)) : !firsts.every((e) => before(e, y))) continue;
    out.push({ unit: id, property: found.property, year: y, quale: start ? "absolute_time_start" : "absolute_time_end",
      epoch, lo: starts.get(epoch) ?? null, hi: ends.get(epoch) ?? null,
      holding: epochs.filter((e) => holds(e, y)).sort((a, b) => width(a) - width(b)) });
  }
  return out;
}

/** the unit that takes the place of `id` (the first, when several do) */
function successorOf(ix: ProvIndex, id: string): { succ: Successor | null; warnings: LifeWarning[] } {
  const newer = moves(ix).get(id);
  if (!newer) return { succ: null, warnings: [] };
  const { starts, ends } = epochBounds(ix);
  const birth = birthOf(ix, id);
  const b0 = birth != null ? starts.get(birth) ?? null : null;
  const aOwn = begins(ix, id);
  const aStart = aOwn ?? b0;
  const found: Successor[] = [];
  const warnings: LifeWarning[] = [];
  for (const [nu, relation] of newer) {
    const pass = passage(ix, id, nu);                     // MICRO-COL7
    warnings.push(...pass.warnings);
    const event = pass.rec;
    let own = begins(ix, nu);
    const epoch = birthOf(ix, nu);
    if (event) own = event.start;
    const es = epoch != null ? starts.get(epoch) ?? null : null;
    const together = epoch != null && (epoch === birth || (es != null && es === b0));
    const vars = { nu: ix.name(nu), old: ix.name(id) };
    if (own == null && es == null && !together) {
      warnings.push({ rule: "changed_from_undated", unit: id, other: nu, message: t("pv.msg.changed_from_undated", vars) });
      continue;
    }
    if (own != null && aStart != null && own < aStart) {
      warnings.push({ rule: "changed_from_too_early", unit: id, other: nu,
        message: t("pv.msg.changed_from_too_early", { ...vars, a: fmtYear(own), b: fmtYear(aStart) }) });
      continue;
    }
    const base = { unit: nu, relation, own, epoch, epochStart: es, together, event };
    if (own != null) found.push({ ...base, value: own, limitOf: null, dated: true });
    else if (together || (aOwn != null && es! <= aOwn)) {
      // somewhere in that epoch: its beginning is not the year of the newer
      const v = ends.get(epoch!) ?? null;
      found.push({ ...base, value: v, limitOf: v != null ? epoch : null, dated: false });
    } else found.push({ ...base, value: es, limitOf: epoch, dated: true });
  }
  if (!found.length) return { succ: null, warnings };
  const key = (r: Successor): [number, number, string] => [r.value ?? Infinity, r.own == null ? 1 : 0, r.unit];
  const less = (a: Successor, b: Successor): boolean => {
    const x = key(a), y = key(b);
    return x[0] !== y[0] ? x[0] < y[0] : x[1] !== y[1] ? x[1] < y[1] : x[2] < y[2];
  };
  return { succ: found.reduce((a, b) => (less(b, a) ? b : a)), warnings };
}

/** is an epoch before the one the successor is born in? By its epoch; with no
 *  dated epoch by its year. None is, when the two are born in one epoch */
function beforeSuccessor(ix: ProvIndex, epoch: string, succ: Successor, known?: number): boolean {
  if (succ.together) return false;
  const { starts, ends } = epochBounds(ix);
  const s = known ?? starts.get(epoch);
  if (s == null) return epoch !== succ.epoch;
  if (succ.epochStart != null) return s < succ.epochStart && (succ.event == null || s < succ.own!);
  if (succ.own == null) return false;
  const e = ends.get(epoch);
  return s < succ.own && (e == null || e <= succ.own);
}

/** where a continuity of the older unit falls against the beginning of the
 *  newer: `before` (it stands), `after` (it contradicts), `same` (one act, or
 *  nothing says which comes first: the newer unit closes) */
function continuitySide(ix: ProvIndex, id: string, br: string, succ: Successor): "before" | "after" | "same" {
  const { starts, ends } = epochBounds(ix);
  const es = succ.epochStart;
  let date = continuityDate(ix, br);
  if (date == null) {
    const event = continuityEvent(ix, id, br).event;
    if (event && succ.event && event.se === succ.event.first) return "same";   // one act: the event both are linked to
    const cut = event ? null : removalCutOf(ix, id, br);
    date = event ? event.start : cut ? cut.date : null;
  }
  if (date != null) {
    if (succ.own != null) return date < succ.own ? "before" : date > succ.own ? "after" : "same";
    if (es == null) return "same";
    if (date < es) return "before";
    const e = succ.epoch != null ? ends.get(succ.epoch) : undefined;
    return e == null || date <= e ? "before" : "after";
  }
  const eps = ix.targets(br, "has_first_epoch").filter((x) => ix.isEpoch(x) && starts.has(x));
  if (!eps.length) return "same";
  const ep = eps.reduce((a, b) => (starts.get(b)! > starts.get(a)! ? b : a));
  if (beforeSuccessor(ix, ep, succ)) return "before";
  const ref = es ?? succ.own;
  return ref != null && starts.get(ep)! > ref ? "after" : "same";
}

/** what closes a unit: the unit that takes its place, or its continuity; null
 *  for a unit nothing closes (s3Dgraphy `closed_by`) */
export function closedBy(ix: ProvIndex, id: string): string | null {
  const life = unitLife(ix, id);
  return isMoved(life) ? life.successor : continuitiesOf(ix, id)[0] ?? null;
}

export function unitLife(ix: ProvIndex, id: string): Life {
  const n = ix.node(id);
  const out: Life = { unit: id, real: unitFamily(n?.node_type) === "real", birth: null, end_epoch: null, continuity: null,
    status: "undated", epochs: [], why: "", declared: [], redundant: [], contradicting: [],
    end_value: null, end_origin: null, end_chain: [], end_dated: false, end_kind: null, end_limit_of: null,
    successor: null, warnings: [], end_event: null, start_event: null, start_value: null };
  if (!n) return out;
  // MICRO-PT144 · the dated event that produced it (s3Dgraphy MICRO-COL7)
  if (isLifeBearing(n)) {
    const born = birthEvent(ix, id);
    if (born) { out.start_event = born; out.start_value = born.end; }
  }
  const declared = ix.targets(id, "survive_in_epoch").filter((x) => ix.isEpoch(x));
  out.declared = declared;
  const { starts, ends } = epochBounds(ix);
  const st = (e: string): number => starts.get(e) ?? Infinity;
  const nm = (e: string | null): string => ix.name(e);
  let brs = continuitiesOf(ix, id);
  const found = successorOf(ix, id);
  let succ = found.succ;
  out.warnings = found.warnings;
  if (succ && brs.length) {
    const s = succ;
    const side = new Map(brs.map((b) => [b, continuitySide(ix, id, b, s)]));
    for (const b of brs) if (side.get(b) === "after") out.warnings.push({ rule: "continuity_after_changed_from", unit: id, other: b,
      message: t("pv.msg.continuity_after_changed_from", { nu: nm(s.unit), old: nm(id) }) });
    brs = brs.filter((b) => side.get(b) === "before");
    if (brs.length) succ = null;   // taken away before being put back
  }
  // MICRO-COL10 · the year of the event that closes it: the unit is there until then
  let until: number | null = null;
  if (succ) {
    out.successor = succ.unit;
    if (succ.event) until = untilEvent(ix, id, succ.event.start);
  }
  const closeBySuccessor = (s: Successor, birth: string | null): void => {
    const vars = { birth: nm(birth), unit: nm(s.unit), year: s.value != null ? fmtYear(s.value) : "", epoch: nm(s.epoch),
      limit: s.value != null ? t("pv.why.limit", { year: fmtYear(s.value) }) : "" };
    const since = birth != null ? t("pv.why.since", vars) : t("pv.why.sinceUnknown");
    if (s.event) {
      const se = s.event.first;
      const [es, ee] = eventDates(ix, se);
      Object.assign(out, { status: "moved", end_value: s.event.start, end_origin: se, end_chain: [id, s.unit, se],
        end_dated: true, end_kind: "event", end_limit_of: null, end_event: eventLabel(ix, se, es!, ee!),
        why: t("pv.why.movedEvent", { since, event: nm(se), year: fmtYear(s.event.start), unit: nm(s.unit) }) } satisfies Partial<Life>);
      return;
    }
    Object.assign(out, { status: s.dated ? "moved" : "moved_undated", end_value: s.value, end_origin: s.unit,
      end_chain: [id, s.unit], end_dated: s.own != null,
      end_kind: s.dated ? "successor" : s.value != null ? "epoch_limit" : null, end_limit_of: s.limitOf,
      why: t(s.dated ? "pv.why.moved" : "pv.why.movedUndated", { ...vars, since }) } satisfies Partial<Life>);
  };
  const birth = birthOf(ix, id);
  if (birth == null) {
    // a real unit with no birth: its survivals are its only word (alive then —
    // observed in a campaign), not contradicting (MICRO-LG3)
    out.contradicting = out.real ? [] : declared.filter((d) => starts.has(d));
    if (succ) {
      const s = succ;
      closeBySuccessor(s, null);
      out.contradicting = declared.filter((d) => (starts.has(d) ? !out.real || !livesIn(ix, d, s, until)
        : denied(ix, id, d, null, s, until, null, null)));
      return out;
    }
    // no birth, but a BR linked to a dated event: the end is known
    for (const b of brs) {
      const ce = continuityEvent(ix, id, b);
      out.warnings = [...out.warnings, ...ce.warnings];
      if (ce.event && out.real) {
        const { se, start, end } = ce.event;
        Object.assign(out, { continuity: b, status: "ended", end_value: start, end_origin: se, end_chain: [id, b, se],
          end_dated: true, end_kind: "event", end_event: eventLabel(ix, se, start, end),
          why: t("pv.why.eventNoBirth", { event: nm(se), year: fmtYear(start) }) } satisfies Partial<Life>);
        break;
      }
    }
    return out;
  }
  out.birth = birth;
  let endEpoch: string | null = null, br: string | null = null;
  for (const b of brs)
    for (const ep of ix.targets(b, "has_first_epoch").filter((x) => ix.isEpoch(x)))
      if (endEpoch == null || (starts.get(ep) ?? 0) > (starts.get(endEpoch) ?? 0)) { endEpoch = ep; br = b; }
  if (br == null && brs.length) br = brs[0];
  out.continuity = br; out.end_epoch = endEpoch;
  // MICRO-COL7 · the event its BR is linked to
  let event: { se: string; start: number; end: number } | null = null;
  if (br != null) {
    const ce = continuityEvent(ix, id, br);
    event = ce.event;
    out.warnings = [...out.warnings, ...ce.warnings];
    if (event && !succ) until = untilEvent(ix, id, event.start);
  }
  const b0 = starts.get(birth);
  const top = event && (endEpoch == null || !starts.has(endEpoch)) ? event.start
    : endEpoch != null ? starts.get(endEpoch) : out.real ? Infinity : b0;
  const epochs = [birth];
  // epochs without dates: the life cannot be computed, the survivals written on
  // the unit are its only word (neither redundant nor contradicting)
  let undatedLanes = b0 == null || top == null;
  if (succ) {
    // every epoch from the birth to the one the successor is born in, that one
    // left out (the birth stays, also when it is the same); with a dated event,
    // to the one the event begins in (MICRO-COL10)
    undatedLanes = b0 == null;
    const s = succ;
    const pool = b0 == null ? declared : [...starts].filter(([, v]) => v >= b0).map(([e]) => e);
    for (const e of pool) if (!epochs.includes(e) && livesIn(ix, e, s, until)) epochs.push(e);
  } else if (undatedLanes) { for (const d of declared) if (!epochs.includes(d)) epochs.push(d); }
  else for (const [eid, v] of starts)
    if (b0! <= v && !epochs.includes(eid) && (event == null ? v <= top! : v < until! || (v <= top! && v < event.start))) epochs.push(eid);
  if (endEpoch != null && !epochs.includes(endEpoch) && (event == null || !starts.has(endEpoch) || starts.get(endEpoch)! < event.start))
    epochs.push(endEpoch);
  const mothers = epochMothers(ix);
  const withMothers = (): void => {   // it grows while it is read
    for (const eid of epochs) for (const m of mothers.get(eid) ?? []) if (!epochs.includes(m)) epochs.push(m);
  };
  withMothers();
  out.redundant = undatedLanes ? [] : declared.filter((d) => epochs.includes(d) && d !== birth);
  if (!undatedLanes) {
    // MICRO-COL12 · towards an epoch without dates, what is written holds until
    // the order of the epochs denies it; never redundant
    const end = br != null && !succ ? continuityDate(ix, br) ?? event?.start ?? removalCutOf(ix, id, br)?.date ?? null : null;
    for (const d of declared)
      if (!starts.has(d) && !epochs.includes(d) && !denied(ix, id, d, birth, succ, until, endEpoch, end)) epochs.push(d);
    withMothers();
  }
  epochs.sort((a, b) => (st(a) === st(b) ? 0 : st(a) - st(b)) || (a < b ? -1 : a > b ? 1 : 0));
  out.epochs = epochs;
  out.contradicting = undatedLanes ? [] : declared.filter((d) => !epochs.includes(d));
  const limit = (e: string | null): string => {
    const v = e ? ends.get(e) : undefined;
    return v != null ? t("pv.why.limit", { year: fmtYear(v) }) : "";
  };
  const asLimit = (e: string | null, v: number | null): Partial<Life> =>
    (v != null ? { end_kind: "epoch_limit", end_limit_of: e } : {});
  if (succ) {
    closeBySuccessor(succ, birth);
    out.contradicting = declared.filter((d) => !epochs.includes(d));
  } else if (br != null) {
    const date = continuityDate(ix, br);
    const cut = date == null && event == null ? removalCutOf(ix, id, br) : null;
    if (date != null) {
      Object.assign(out, { status: "ended", end_value: date, end_origin: br, end_chain: [id, br], end_dated: true,
        end_kind: "dated", why: t("pv.why.ended", { birth: nm(birth), date: fmtYear(date) }) });
    } else if (event) {
      Object.assign(out, { status: "ended", end_value: event.start, end_origin: event.se, end_chain: [id, br, event.se],
        end_dated: true, end_kind: "event", end_event: eventLabel(ix, event.se, event.start, event.end),
        why: t("pv.why.endedEvent", { birth: nm(birth), event: nm(event.se), year: fmtYear(event.start) }) } satisfies Partial<Life>);
    } else if (cut?.date != null) {
      Object.assign(out, { status: "ended", end_value: cut.date, end_origin: cut.cut, end_chain: [id, br, cut.cut], end_dated: true,
        end_kind: "dated", why: t("pv.why.cut", { birth: nm(birth), cut: nm(cut.cut), date: fmtYear(cut.date) }) });
    } else {
      const ev = endEpoch ? (ends.get(endEpoch) ?? null) : null;
      Object.assign(out, { status: "ended_undated", end_value: ev,
        end_origin: endEpoch ?? br, end_chain: [id, br, ...(endEpoch ? [endEpoch] : [])], ...asLimit(endEpoch, ev),
        why: endEpoch ? t("pv.why.endedUndated", { birth: nm(birth), end: nm(endEpoch), limit: limit(endEpoch) })
          : t("pv.why.endedNoEpoch", { birth: nm(birth) }) });
    }
  } else if (out.real) {
    // MICRO-LG3 · the end is OPEN, the unit reaches today
    Object.assign(out, { status: "still_existing", end_value: null, end_origin: null, end_chain: [id], end_kind: "open",
      why: t("pv.why.still", { birth: nm(birth) }) });
  } else {
    const ev = ends.get(birth) ?? null;
    Object.assign(out, { status: "birth_only", end_value: ev, end_origin: birth, end_chain: [id, birth],
      ...asLimit(birth, ev), why: t("pv.why.birthOnly", { birth: nm(birth), limit: limit(birth) }) });
  }
  return out;
}

// ── attribution (attribution.py) ───────────────────────────────────────────

export interface Attribution {
  epochs: string[];
  level: "node" | "life" | "master" | "members" | "publisher" | "container" | null;
  origin: string | null; chain: string[]; why: string; status?: string; masters?: string[];
}

export function epochAttribution(ix: ProvIndex, id: string, seen: Set<string> = new Set()): Attribution {
  const memo = ix.attrMemo.get(id);
  if (memo) return { ...memo };
  const none: Attribution = { epochs: [], level: null, origin: null, chain: [], why: "" };
  const n = ix.node(id);
  if (!n || seen.has(id) || ix.isEpoch(id)) return none;
  const s2 = new Set(seen); s2.add(id);
  const sub = (o: string): Attribution => epochAttribution(ix, o, s2);
  const nt = n.node_type;
  let out = none;
  const kind = servileKind(n);
  if (isLifeBearing(n)) {
    const life = unitLife(ix, id);
    out = { epochs: life.epochs, level: "life", origin: id, chain: [id], why: life.why, status: life.status };
  } else if (kind === "servile") {
    const ms = mastersOf(ix, id).filter((x) => x.id !== id);
    let eps: string[] = [];
    let first: Master | null = null;
    for (const m of ms) { const a = sub(m.id); if (a.epochs.length) { eps = eps.concat(a.epochs); first = first ?? m; } }
    if (first) out = { epochs: [...new Set(eps)], level: "master", origin: first.id, chain: first.chain, why: t("pv.why.follows", { node: ix.name(first.id) }), masters: ms.map((x) => x.id) };
    else if (laneEpochs(ix, id).length) out = { epochs: laneEpochs(ix, id), level: "node", origin: id, chain: [id], why: t("pv.why.orphan") };
  } else if (MEMBER_DATED.has(nt)) {
    const members = ix.sources(id, "is_in_activity");
    const eps = [...new Set(members.flatMap((m) => sub(m).epochs))];
    if (eps.length) out = { epochs: eps, level: "members", origin: id, chain: [id], why: t("pv.why.members", { n: String(members.length) }) };
    else if (laneEpochs(ix, id).length) out = { epochs: laneEpochs(ix, id), level: "node", origin: id, chain: [id], why: "" };
  } else if (MODEL_TYPES.has(nt) || nt === CONTAINER) {
    const own = modelEpochs(ix, id);
    if (own.length) out = { epochs: own, level: "node", origin: id, chain: [id], why: "" };
    else {
      // MICRO-D-GIS-DOCUMENTI p.6 · never the Document's epoch for a container
      const pubs = nt === CONTAINER ? [] : ["has_representation_model", "has_representation_model_doc"].flatMap((et) => ix.sources(id, et)).filter((s) => ix.nt(s) === "document");
      const steps: ["publisher" | "container", string[]][] = [["publisher", [...new Set(pubs)]], ["container", nt !== CONTAINER ? ix.targets(id, "is_in_representation_model_group") : []]];
      outer: for (const [level, ups] of steps)
        for (const u of ups) { const a = sub(u); if (a.epochs.length) { out = { epochs: a.epochs, level, origin: u, chain: [id, u], why: t("pv.why.follows", { node: ix.name(u) }) }; break outer; } }
    }
  } else if (laneEpochs(ix, id).length) out = { epochs: laneEpochs(ix, id), level: "node", origin: id, chain: [id], why: "" };
  ix.attrMemo.set(id, out);
  return { ...out };
}

function family(ix: ProvIndex, eid: string): string[] {
  const out: string[] = [];
  const todo = [eid];
  while (todo.length) { const c = todo.pop()!; if (out.includes(c)) continue; out.push(c); todo.push(...ix.targets(c, "has_sub_epoch")); }
  return out;
}
function compatible(ix: ProvIndex, eid: string, epochs: string[]): boolean {
  if (epochs.includes(eid)) return true;
  const fam = family(ix, eid);
  return epochs.some((e) => fam.includes(e) || family(ix, e).includes(eid));
}

export interface LaneEdge { source: string; target: string; edge_type: string }
export interface RedundantRec {
  id: string; name: string; node_type: string; edges: LaneEdge[]; epochs: string[];
  master?: string; master_name?: string; master_epochs?: string[]; life?: string[]; why?: string;
}
export interface Redundancy { servile: RedundantRec[]; servile_differs: RedundantRec[]; survive: RedundantRec[]; survive_contradicting: RedundantRec[] }

export function redundancyReport(ix: ProvIndex): Redundancy {
  const out: Redundancy = { servile: [], servile_differs: [], survive: [], survive_contradicting: [] };
  for (const [id, n] of ix.nodes) {
    if (servileKind(n) === "servile") {
      const own = (ix.out.get(id) ?? []).filter((e) => (e.edge_type === "has_first_epoch" || e.edge_type === "survive_in_epoch") && ix.isEpoch(e.target));
      if (!own.length) continue;
      const ms = mastersOf(ix, id).filter((x) => x.id !== id);
      if (!ms.length) continue;
      const mEps = [...new Set(ms.flatMap((m) => epochAttribution(ix, m.id).epochs))];
      if (!mEps.length) continue;
      const r: RedundantRec = { id, name: ix.name(id), node_type: n.node_type,
        edges: own.map((e) => ({ source: e.source, target: e.target, edge_type: String(e.edge_type) })),
        epochs: own.map((e) => e.target), master: ms[0].id, master_name: ix.name(ms[0].id), master_epochs: mEps };
      (own.every((e) => compatible(ix, e.target, mEps)) ? out.servile : out.servile_differs).push(r);
    } else if (isLifeBearing(n)) {
      const life = unitLife(ix, id);
      for (const [key, eps] of [["survive", life.redundant], ["survive_contradicting", life.contradicting]] as const)
        if (eps.length) out[key].push({ id, name: ix.name(id), node_type: n.node_type,
          edges: eps.map((e) => ({ source: id, target: e, edge_type: "survive_in_epoch" })), epochs: eps, life: life.epochs, why: life.why });
    }
  }
  return out;
}

export interface DatingWarning { rule: "model_vs_document" | "member_vs_container" | "servile_vs_master" | LifeWarningRule; id: string; name: string; other: string; other_name: string; message: string; fix: string | null; epoch?: string | null; acquired?: [number, number]; acquisitions?: string[]; acquired_from?: string | null }

const yearOf = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  const m = /^\s*(-?\d{1,4})/.exec(v == null ? "" : String(v));
  return m ? Number(m[1]) : null;
};

/** WHEN a model was MADE, as the DTC says (s3Dgraphy
 *  `attribution.acquisition_dates`, MICRO-C-CORREZIONI-ED): up the chain from
 *  its resources (← dtc_had_output, process → dtc_had_input, dtc_derived_from)
 *  to the acquisitions of the CAPTURE family; their `data.date`, else
 *  `data.taken_at`. A retrieval, `created_at`: not read. Never invented. */
export function acquisitionDates(ix: ProvIndex, modelId: string): { start: number | null; end: number | null; acquisitions: string[] } {
  const seen = new Set<string>();
  const todo = [...ix.targets(modelId, "has_linked_resource")];
  const years: number[] = [];
  const acqs: string[] = [];
  while (todo.length && seen.size < 5000) {
    const id = todo.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const nt = ix.nt(id);
    if (nt === "dtc_acquisition") {
      const d = dataOf(ix.node(id));
      if (typeof d.dtc_kind !== "string" || dtcKindFamily(d.dtc_kind) !== "capture") continue;
      const y = yearOf(d.date) ?? yearOf(d.taken_at);
      if (y != null) { years.push(y); acqs.push(id); }
      continue;
    }
    if (nt === "dtc_process") { todo.push(...ix.targets(id, "dtc_had_input")); continue; }
    todo.push(...ix.sources(id, "dtc_had_output"), ...ix.targets(id, "dtc_derived_from"));
  }
  return years.length ? { start: Math.min(...years), end: Math.max(...years), acquisitions: acqs } : { start: null, end: null, acquisitions: [] };
}

/** `(start, end)` years of a `data.acquired`: a year, an ISO date, or an
 *  interval `{start, end}` (a long campaign). */
function acquiredSpan(v: unknown): [number, number] | null {
  if (v && typeof v === "object" && !Array.isArray(v)) {
    const o = v as Record<string, unknown>;
    const a = yearOf(o.start), b = yearOf(o.end);
    if (a == null && b == null) return null;
    return [a ?? b!, b ?? a!];
  }
  const y = yearOf(v);
  return y == null ? null : [y, y];
}

/** WHEN a representation was MADE (node datamodel 1.6.48, `data.acquired`;
 *  the MICRO-A proposal approved by E.D. on 14 Nov 2026, MICRO-K §B1) — the
 *  twin of s3Dgraphy `attribution.acquired_of`: its OWN → the DTC capture →
 *  the DOCUMENT that publishes it (skipped with `publisher: false`, as the
 *  warning comparing the two does) → its CONTAINER. `from` says which. */
export function acquiredOf(ix: ProvIndex, modelId: string, publisher = true):
  { start: number | null; end: number | null; from: "own" | "dtc" | "document" | "container" | null; by: string | null; acquisitions: string[] } {
  const none = { start: null, end: null, from: null, by: null, acquisitions: [] as string[] };
  const own = (id: string) => acquiredSpan(dataOf(ix.node(id)).acquired);
  let got = own(modelId);
  if (got) return { ...none, start: got[0], end: got[1], from: "own", by: modelId };
  const dtc = acquisitionDates(ix, modelId);
  if (dtc.start != null) return { ...dtc, from: "dtc", by: dtc.acquisitions[0] ?? null };
  if (publisher) {
    for (const d of ["has_representation_model", "has_representation_model_doc"].flatMap((et) => ix.sources(modelId, et)).filter((s) => ix.nt(s) === "document")) {
      got = own(d);
      if (!got) {
        const s = resolveProvenance(ix, d, "absolute_time_start");
        if ((s.level === "node" || s.level === "swimlane") && s.value != null) got = [Number(s.value), Number(s.value)];
      }
      if (got) return { ...none, start: got[0], end: got[1], from: "document", by: d };
    }
  }
  for (const c of ix.targets(modelId, "is_in_representation_model_group")) {
    got = own(c);
    if (got) return { ...none, start: got[0], end: got[1], from: "container", by: c };
  }
  return none;
}

/** the container's declared epochs (alternatives.container_own_epochs): an
 *  epoch reaching it — never the Document publishing it (MICRO-D-GIS-DOCUMENTI p.6) */
function containerOwnEpochs(ix: ProvIndex, gid: string): string[] {
  return [...new Set(ix.sources(gid, "has_representation_model").filter((s) => ix.isEpoch(s)))];
}

export function datingWarnings(ix: ProvIndex): DatingWarning[] {
  const out: DatingWarning[] = [];
  const span = (id: string): [Prov, Prov] => [resolveProvenance(ix, id, "absolute_time_start"), resolveProvenance(ix, id, "absolute_time_end")];
  const own = (p: Prov): boolean => p.level === "node" || p.level === "swimlane";
  const fmt = (s: Prov, e: Prov): string => `${s.value ?? "?"}–${e.value ?? "?"}`;
  for (const [id, n] of ix.nodes) {
    if (!MODEL_TYPES.has(n.node_type)) continue;
    const [ms, me] = span(id);
    // MICRO-C-CORREZIONI-ED · when the model was MADE (the DTC's capture)
    // against the Document's dates, not what it represents; silent without an
    // acquisition date; no cure of its own
    // MICRO-K §B1: its own `acquired` first, then the DTC, then its container
    const acq = acquiredOf(ix, id, false);
    const pubs = [...new Set(["has_representation_model", "has_representation_model_doc"].flatMap((et) => ix.sources(id, et)).filter((s) => ix.nt(s) === "document"))];
    for (const d of acq.start != null ? pubs : []) {
      const [ds, de] = span(d);
      if (!own(ds) || ds.value == null) continue;
      const d0 = Number(ds.value);
      const d1 = de.value != null && own(de) ? Number(de.value) : d0;
      if (d0 <= acq.start! && acq.end! <= d1) continue;
      const a = acq.end === acq.start ? `${acq.start}` : `${acq.start}–${acq.end}`;
      const b = d1 === d0 ? `${d0}` : `${d0}–${d1}`;
      const said = acq.from === "dtc" ? acq.acquisitions.map((x) => ix.name(x)).join(", ")
        : acq.from === "own" ? t("pv.acq.own") : t("pv.acq.container", { c: ix.name(acq.by ?? "") });
      out.push({ rule: "model_vs_document", id, name: ix.name(id), other: d, other_name: ix.name(d),
        message: t("pv.msg.modelAcq", { m: ix.name(id), a, acq: said, d: ix.name(d), ds: b }),
        fix: null, acquired: [acq.start!, acq.end!], acquisitions: acq.acquisitions, acquired_from: acq.from });
    }
    if (!own(ms)) continue;
    for (const c of ix.targets(id, "is_in_representation_model_group")) {
      if (!containerOwnEpochs(ix, c).length) continue;
      const [cs, ce] = span(c);
      if (cs.value == null || ms.value == null) continue;
      const inside = (ms.value as number) >= (cs.value as number) && (ce.value == null || me.value == null || (me.value as number) <= (ce.value as number));
      if (!inside) out.push({ rule: "member_vs_container", id, name: ix.name(id), other: c, other_name: ix.name(c),
        message: t("pv.msg.member", { m: ix.name(id), ms: fmt(ms, me), c: ix.name(c), cs: fmt(cs, ce) }), fix: "follow_container" });
    }
  }
  // MICRO-COL6 · what the rule «the newer unit closes the older» could not
  // decide or had to set aside; no cure of its own
  // MICRO-PT144 · …and of the dated events (s3Dgraphy `closed_units`)
  for (const old of closedUnits(ix)) for (const w of unitLife(ix, old).warnings)
    out.push({ rule: w.rule, id: old, name: ix.name(old), other: w.other, other_name: ix.name(w.other), message: w.message, fix: null });
  for (const r of redundancyReport(ix).servile_differs)
    out.push({ rule: "servile_vs_master", id: r.id, name: r.name, other: r.master!, other_name: r.master_name!,
      message: t("pv.msg.servile", { n: r.name, e: r.epochs.map((e) => ix.name(e)).join(", "), m: r.master_name ?? "", me: (r.master_epochs ?? []).map((e) => ix.name(e)).join(", ") }),
      fix: "clean" });
  return out;
}

/** the time of the ACT of an extractor / a combiner (node datamodel 1.6.45) */
export function actTime(n: EmNode | undefined): { start: string | null; end: string | null } {
  const d = dataOf(n);
  const pick = (k: string): string | null => (d[k] == null || d[k] === "" ? null : String(d[k]));
  return { start: pick("act_start"), end: pick("act_end") };
}
