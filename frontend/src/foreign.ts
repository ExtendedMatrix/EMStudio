/**
 * MICRO-PT144 (EXT1, EXT2) · what EMStudio does not know, and keeps.
 *
 * The twin of s3Dgraphy `foreign.py` (dev251). Opening a file never asks for an
 * extension: an em.json written with one EMStudio does not have opens, is
 * edited and is saved, and nothing of it is lost — a node or an edge of a type
 * outside the datamodel, a key nobody here knows at any level, a member that is
 * not a graph, a declared vocabulary, the `set_aside` section the repairer
 * writes. The node and edge keys travel by themselves (the document in memory
 * IS the em.json, `model.ts`); what needed holding is what sits OUTSIDE the
 * graphs, and this module holds it for `container.ts`.
 *
 * One sentence says what was met, once, at the opening (`unknownSentence`): the
 * words are the library's, so the two tools say the same thing.
 */
import nodeRegistry from "./assets/node_registry.generated.json";
import connections from "./assets/s3Dgraphy_connections_datamodel.json";
import cidocIndex from "./assets/cidoc_classes.json";
import { isCidocClass } from "./cidoc-entities";
import { t, tn } from "./i18n";

/** The keys each object of an em.json has by the format; any other is kept. */
export const NODE_KEYS = new Set(["id", "node_type", "name", "description", "data"]);
export const EDGE_KEYS = new Set(["id", "edge_type", "source", "target", "attributes"]);
export const GRAPH_KEYS = new Set(["graph_id", "name", "description", "data", "nodes",
  "edges", "links", "code", "code_proposed", "layout"]);
export const DOCUMENT_KEYS = new Set(["header", "graph", "graphs", "active_graph_id",
  "layout", "version", "presentation", "vocabularies", "set_aside", "imported_notes"]);
/** MICRO-COL12 of s3Dgraphy · the notes already taken from a GraphML, those deleted since
 *  included: known, not shown, written back (`Kept.document`) */
export const IMPORTED_NOTES_KEY = "imported_notes";
/** MICRO-EXT2 · the top-level section of what cannot stand in a graph */
export const SET_ASIDE_KEY = "set_aside";

// "Node", the base class, and the legacy spellings the library's reader turns
// into a type it knows (`emjson_importer._LEGACY_NODE_TYPE_ALIASES`, `…_MIGRATIONS`)
const NODE_TYPES = new Set<string>(["Node", "link", "USM", "USR", "USS"]);
for (const e of Object.values((nodeRegistry as unknown as {
  node_types: Record<string, { node_type?: string | null }> }).node_types)) {
  if (e.node_type) NODE_TYPES.add(e.node_type);
}
const EDGE_TYPES = new Set(Object.keys(
  (connections as unknown as { edge_types: Record<string, unknown> }).edge_types));
const CIDOC_PROPERTIES = new Set(
  ((cidocIndex as unknown as { properties?: string[] | Record<string, unknown> }).properties
    ? (Array.isArray((cidocIndex as { properties?: unknown }).properties)
      ? (cidocIndex as unknown as { properties: string[] }).properties
      : Object.keys((cidocIndex as unknown as { properties: Record<string, unknown> }).properties))
    : []));

/** Does this datamodel know the node type? (`foreign.node_type_known`) */
export function nodeTypeKnown(t: unknown): boolean {
  return typeof t === "string" && (NODE_TYPES.has(t) || isCidocClass(t));
}
/** An edge name of the connections datamodel, or a CIDOC property written
 *  prefixed (`foreign.edge_type_known`). */
export function edgeTypeKnown(t: unknown): boolean {
  return typeof t === "string" && (EDGE_TYPES.has(t) || (t.includes(":") && CIDOC_PROPERTIES.has(t)));
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const clone = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)) as T);

/** The keys of `raw` outside `known`, copied. */
export function leftover(raw: unknown, known: Set<string>): Record<string, unknown> {
  if (!isObj(raw)) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) if (!known.has(k)) out[k] = clone(v);
  return out;
}

/** Write the kept keys back, never over one the writer wrote. */
export function putBack<T extends Record<string, unknown>>(payload: T, extra: Record<string, unknown> | null | undefined): T {
  for (const [k, v] of Object.entries(extra ?? {}))
    if (!(k in payload)) (payload as Record<string, unknown>)[k] = clone(v);
  return payload;
}

/** What one reading met and does not know (`foreign.Unknown`). */
export interface Unknown {
  nodes: Record<string, number>;
  edges: Record<string, number>;
  /** top-level keys, `graphs.<id>.<key>`, members, vocabularies */
  sections: string[];
}

/** What a container holds for the writer and nobody here reads. */
export interface Kept {
  /** top-level keys outside the format (and known keys in a shape we do not read) */
  document: Record<string, unknown>;
  /** members of `graphs` that are not a graph */
  members: Record<string, unknown>;
  /** the `set_aside` section, as written (MICRO-EXT2) */
  setAside: Record<string, unknown>;
  /** `presentation` keys and active schemes the reader does not keep */
  presentation: Record<string, unknown>;
  /** `vocabularies` the declaration would not write again (`terms.unread_section`) */
  vocabularies: Record<string, unknown>;
}

export const emptyKept = (): Kept =>
  ({ document: {}, members: {}, setAside: {}, presentation: {}, vocabularies: {} });

/** the list `imported_notes` of a file */
export const importedNotes = (k: Kept | null | undefined): string[] => {
  const v = k?.document[IMPORTED_NOTES_KEY];
  return Array.isArray(v) ? v.map(String) : [];
};
/** `kept` with those notes in the list (the same object when nothing is new) */
export function withImportedNotes(k: Kept | null | undefined, ids: unknown): Kept | null {
  const have = importedNotes(k), all = [...new Set([...have, ...(Array.isArray(ids) ? ids.map(String) : [])])];
  if (all.length === have.length) return k ?? null;
  const base = k ?? emptyKept();
  return { ...base, document: { ...base.document, [IMPORTED_NOTES_KEY]: all } };
}

export function keptIsEmpty(k: Kept | null | undefined): boolean {
  return !k || Object.values(k).every((v) => !Object.keys(v).length);
}

const DECLARED_KEYS = new Set(["version", "snapshot_date", "title", "license", "license_url", "tier",
  "attribution", "scheme", "homepage"]);
const COMPUTED_KEYS = new Set(["versions_used", "concepts_used", "terms", "embedded", "not_embedded_because"]);

/** The vocabulary ids a term of these graphs names (`terms.used_terms`). */
function usedVocabularies(graphs: unknown[]): Set<string> {
  const out = new Set<string>();
  for (const g of graphs) {
    const nodes = isObj(g) && Array.isArray(g.nodes) ? g.nodes : [];
    for (const n of nodes) {
      const data = isObj(n) && isObj(n.data) ? n.data : {};
      const term = isObj(data.term) ? data.term : null;
      const vid = term && typeof term.vocabulary === "string" ? term.vocabulary : null;
      if (vid) out.add(vid);
    }
  }
  return out;
}

/** `terms.unread_section`: what `vocabularies` declares that the declaration
 *  would not write again — its unknown keys, and a vocabulary no term we read uses. */
export function unreadVocabularies(raw: unknown, graphs: unknown[]): Record<string, unknown> {
  if (!isObj(raw)) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) if (k !== "used" && k !== "embed") out[k] = clone(v);
  const declared = isObj(raw.used) ? raw.used : {};
  const used = usedVocabularies(graphs);
  const rest: Record<string, unknown> = {};
  for (const [vid, entry] of Object.entries(declared)) {
    if (!used.has(vid) || !isObj(entry)) { rest[vid] = clone(entry); continue; }
    const extra: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(entry))
      if (!DECLARED_KEYS.has(k) && !COMPUTED_KEYS.has(k)) extra[k] = clone(v);
    if (Object.keys(extra).length) rest[vid] = extra;
  }
  if (Object.keys(rest).length) out.used = rest;
  return out;
}

/** `terms.with_unread`: the section to write, with what was held. What we
 *  compute wins; nothing is added when there is nothing to put back. */
export function withUnreadVocabularies(section: Record<string, unknown> | null,
                                      unread: Record<string, unknown>): Record<string, unknown> | null {
  if (!Object.keys(unread).length) return section;
  const sec = section ?? {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(unread)) if (k !== "used") out[k] = clone(v);
  Object.assign(out, sec);
  const used: Record<string, unknown> = {};
  for (const [vid, e] of Object.entries(isObj(sec.used) ? sec.used : {})) used[vid] = isObj(e) ? { ...e } : e;
  for (const [vid, extra] of Object.entries(isObj(unread.used) ? unread.used : {})) {
    const mine = used[vid];
    used[vid] = isObj(mine) && isObj(extra) ? { ...extra, ...mine }
      : vid in used ? mine : clone(extra);
  }
  if (Object.keys(used).length) out.used = used;
  else delete out.used;
  return Object.keys(out).length ? out : null;
}

/** The presentation keys the reader does not hold: every key but the schemes,
 *  and an active scheme the file names and does not carry (`active_colour_scheme`
 *  entries the reader dropped). */
export function unreadPresentation(raw: unknown, readActive: Record<string, string>): Record<string, unknown> {
  if (!isObj(raw)) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k === "colour_schemes") continue;
    if (k === "active_colour_scheme" && isObj(v)) {
      const lost: Record<string, unknown> = {};
      for (const [gid, name] of Object.entries(v)) if (readActive[gid] !== name) lost[gid] = clone(name);
      if (Object.keys(lost).length) out[k] = lost;
      continue;
    }
    out[k] = clone(v);
  }
  return out;
}

/** The presentation to write: what we compute, with what was held under it. */
export function withUnreadPresentation(section: Record<string, unknown> | null,
                                      unread: Record<string, unknown>): Record<string, unknown> | null {
  if (!Object.keys(unread).length) return section;
  const out: Record<string, unknown> = { ...clone(unread), ...(section ?? {}) };
  const a = unread.active_colour_scheme, b = section?.active_colour_scheme;
  if (isObj(a) && isObj(b)) out.active_colour_scheme = { ...clone(a), ...b };
  return out;
}

/** Count what a graph section holds that the datamodel does not know. */
export function countUnknown(unknown: Unknown, section: Record<string, unknown>, memberId: string): void {
  for (const n of Array.isArray(section.nodes) ? section.nodes : []) {
    const t = isObj(n) ? n.node_type : undefined;
    if (typeof t === "string" && !nodeTypeKnown(t)) unknown.nodes[t] = (unknown.nodes[t] ?? 0) + 1;
  }
  // the edges only: a cross-graph link is counted by nobody (as in s3Dgraphy)
  for (const e of Array.isArray(section.edges) ? section.edges : []) {
    const t = isObj(e) ? e.edge_type : undefined;
    if (typeof t === "string" && !edgeTypeKnown(t)) unknown.edges[t] = (unknown.edges[t] ?? 0) + 1;
  }
  for (const k of Object.keys(section)) if (!GRAPH_KEYS.has(k)) unknown.sections.push(`graphs.${memberId}.${k}`);
}

/** «2 nodes of type 'x'», «1 edge of type 'y'» (`foreign.by_type`), in the
 *  interface language. */
export function byType(nodes: Record<string, number>, edges: Record<string, number>): string[] {
  const one = (n: number, k: string, ty: string): string => tn(`foreign.${k}`, n, { type: ty });
  return [...Object.keys(nodes).sort().map((ty) => one(nodes[ty], "node", ty)),
          ...Object.keys(edges).sort().map((ty) => one(edges[ty], "edge", ty))];
}

export function unknownIsEmpty(u: Unknown): boolean {
  return !Object.keys(u.nodes).length && !Object.keys(u.edges).length && !u.sections.length;
}

/** The packages of `header.profiles` that wrote these types: by the entry's own
 *  `prefix`, or the last segment of its IRI (`Unknown.authors`, nothing installed). */
export function unknownAuthors(u: Unknown, declared: unknown): Array<{ iri: string; version: string; prefix: string }> {
  const prefixes = new Set([...Object.keys(u.nodes), ...Object.keys(u.edges)]
    .filter((t) => t.includes(":")).map((t) => t.split(":", 1)[0]));
  const out: Array<{ iri: string; version: string; prefix: string }> = [];
  for (const e of Array.isArray(declared) ? declared : []) {
    if (!isObj(e) || !e.iri) continue;
    const prefix = typeof e.prefix === "string" && e.prefix ? e.prefix
      : String(e.iri).replace(/[/#]+$/, "").replace(/#/g, "/").split("/").pop() ?? "";   // paths:url — an IRI's last segment
    if (prefixes.has(prefix)) out.push({ iri: String(e.iri), version: String(e.version ?? ""), prefix });
  }
  return out;
}

/** The ONE sentence of the opening (`Unknown.sentence`): the library's words,
 *  with EMStudio in the place of s3Dgraphy. */
export function unknownSentence(u: Unknown, declaredProfiles: unknown): string | null {
  if (unknownIsEmpty(u)) return null;
  const parts = byType(u.nodes, u.edges);
  if (u.sections.length)
    parts.push(tn("foreign.section", u.sections.length, { list: [...u.sections].sort().join(", ") }));
  const by = unknownAuthors(u, declaredProfiles).map((a) =>
    t("foreign.by", { prefix: a.prefix, iri: a.iri + (a.version ? " " + a.version : "") })).join("");
  return t("foreign.unknown", { parts: parts.join(", "), by });
}

// ── MICRO-EXT2 · what is set aside, what an export did not carry ────────────

export const ASIDE_KINDS = ["nodes", "edges", "links"] as const;

/** How many of each kind a `set_aside` section holds, over all its graphs. */
export function asideCount(setAside: Record<string, unknown>): Record<string, number> {
  const total: Record<string, number> = {};
  for (const entry of Object.values(setAside ?? {})) {
    if (!isObj(entry)) continue;
    for (const k of ASIDE_KINDS) {
      const v = entry[k];
      if (Array.isArray(v) && v.length) total[k] = (total[k] ?? 0) + v.length;
    }
  }
  return total;
}

const kindCount = (n: number, kind: string): string => tn(`foreign.kind.${kind}`, n);

/** The sentence of a file that already keeps something aside (`aside.sentence`). */
export function asideSentence(setAside: Record<string, unknown>): string | null {
  const total = asideCount(setAside);
  const parts = ASIDE_KINDS.filter((k) => total[k]).map((k) => kindCount(total[k], k));
  return parts.length ? t("foreign.aside", { parts: parts.join(", ") }) : null;
}

/** The library's `ExportReport.as_dict()`, as the bridge sends it in
 *  `X-EM-Export-Report`. */
export interface ExportReport {
  format?: string;
  not_carried?: { nodes?: Record<string, number>; edges?: Record<string, number> };
  without_type?: { nodes?: Record<string, number>; edges?: Record<string, number> };
  by_choice?: Record<string, number>;
  set_aside?: Record<string, number>;
}

/** The reasons of a choice the library knows (`report.CHOICES`). */
export const EXPORT_CHOICES = ["working_notes", "removed", "unvalidated", "study_only", "auxiliary"];

/** `ExportReport.sentences()`, in the interface language: what was not carried
 *  (a loss), what was written without its type, what was left out BY CHOICE
 *  (not a loss: the working notes…), what is set aside in the em.json. */
export function exportReportSentences(r: ExportReport | null | undefined, fmt?: string): string[] {
  if (!r) return [];
  const out: string[] = [];
  const nc = byType(r.not_carried?.nodes ?? {}, r.not_carried?.edges ?? {});
  if (nc.length) out.push(t("foreign.export.notCarried", { fmt: fmt ?? r.format ?? "", list: nc.join(", ") }));
  const wt = byType(r.without_type?.nodes ?? {}, r.without_type?.edges ?? {});
  if (wt.length) out.push(t("foreign.export.withoutType", { list: wt.join(", ") }));
  const bc = Object.keys(r.by_choice ?? {}).sort().filter((k) => (r.by_choice![k] ?? 0) > 0);
  if (bc.length) out.push(t("foreign.export.byChoice", { list: bc.map((k) => {
    const n = r.by_choice![k];
    return EXPORT_CHOICES.includes(k) ? tn(`foreign.choice.${k}`, n) : `${n} ${k}`;
  }).join(", ") }));
  const sa = ASIDE_KINDS.filter((k) => (r.set_aside?.[k] ?? 0) > 0).map((k) => kindCount(r.set_aside![k], k));
  if (sa.length) out.push(t("foreign.export.setAside", { list: sa.join(", ") }));
  return out;
}

/** Read the header the bridge sends; null when there is none or it is unreadable. */
export function readExportReport(header: string | null): ExportReport | null {
  if (!header) return null;
  try { const v = JSON.parse(header); return isObj(v) ? v as ExportReport : null; } catch { return null; }
}
