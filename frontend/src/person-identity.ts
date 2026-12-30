/**
 * MICRO-PT73 · one person, one node — the twin of s3Dgraphy `person_identity`.
 *
 * A person read from a record is a CIDOC entity `crm:E21_Person` /
 * `crm:E39_Actor`; the same person may already be a human author (`author`).
 * (a) the same persistent iD (ORCID, VIAF, ISNI, Wikidata) → the same person;
 * (b) the same name only → a PROPOSAL, never an act: a person confirms, and the
 * confirmation is recorded with who and when (the author's editorial stamp).
 *
 * Where an iD is, without a new field in `data`: an author's `data.orcid`; on
 * any person node an entity `crm:E42_Identifier` reached by
 * `crm:P48_has_preferred_identifier` or `crm:P1_is_identified_by`, whose name
 * is the iD. Pure (no DOM): scripts/check-person-identity.mjs runs it in node.
 */
import type { EmDocument, EmNode } from "./types";

export const PERSON_CLASSES = ["crm:E21_Person", "crm:E39_Actor"];
const ID_RELATIONS = ["crm:P48_has_preferred_identifier", "crm:P1_is_identified_by"];
const ID_CLASS = "crm:E42_Identifier";

const PATTERNS: Array<[string, RegExp]> = [
  ["orcid", /orcid(?:\.org\/|:)\s*([0-9]{4}-?[0-9]{4}-?[0-9]{4}-?[0-9]{3}[0-9Xx])/i],
  ["isni", /isni(?:\.org\/isni\/|:)\s*([0-9 -]{15,22}[0-9Xx])/i],
  ["viaf", /viaf(?:\.org\/viaf\/|:)\s*([0-9]+)/i],
  ["wikidata", /(?:wikidata\.org\/(?:wiki|entity)\/|wd:|wikidata:)\s*(Q[0-9]+)/i],
  ["orcid", /^\s*([0-9]{4}-[0-9]{4}-[0-9]{4}-[0-9]{3}[0-9Xx])\s*$/],
];

/** `"<scheme>:<value>"` for an iD in any of the forms people paste, or null. */
export function normalizeIdentifier(text: unknown): string | null {
  if (!text) return null;
  const s = String(text).trim();
  for (const [scheme, rx] of PATTERNS) {
    const m = rx.exec(s);
    if (!m) continue;
    let v = m[1];
    if (scheme === "orcid" || scheme === "isni") {
      v = v.replace(/[^0-9Xx]/g, "").toUpperCase();
      if (v.length !== 16) continue;
      if (scheme === "orcid") v = `${v.slice(0, 4)}-${v.slice(4, 8)}-${v.slice(8, 12)}-${v.slice(12)}`;
    } else if (scheme === "wikidata") v = v.toUpperCase();
    return `${scheme}:${v}`;
  }
  return null;
}

export function isPersonEntity(n: EmNode | undefined): boolean {
  return !!n && PERSON_CLASSES.includes(String(n.node_type));
}

const isAuthor = (n: EmNode | undefined): boolean => n?.node_type === "author";

/** The persistent iDs a node carries. */
export function persistentIds(doc: EmDocument, n: EmNode): Set<string> {
  const out = new Set<string>();
  const data = (n.data ?? {}) as Record<string, unknown>;
  if (isAuthor(n)) {
    const o = normalizeIdentifier(`orcid:${String(data.orcid ?? "")}`);
    if (o) out.add(o);
  }
  for (const e of doc.graph.edges) {
    if (e.source !== n.id || !ID_RELATIONS.includes(String(e.edge_type))) continue;
    const t = doc.graph.nodes.find((x) => x.id === e.target);
    if (t?.node_type === ID_CLASS) {
      const f = normalizeIdentifier(t.name);
      if (f) out.add(f);
    }
  }
  return out;
}

export function foldName(text: unknown): string {
  return String(text ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean).join(" ");
}

export function namesOfAuthor(n: EmNode): Set<string> {
  const data = (n.data ?? {}) as Record<string, unknown>;
  const name = foldName(n.name);
  const sur = data.surname && data.surname !== "nosurname" ? foldName(data.surname) : "";
  const out = new Set<string>(name ? [name] : []);
  if (sur) { out.add(`${name} ${sur}`.trim()); out.add(`${sur} ${name}`.trim()); }
  return out;
}

export interface PersonCandidate {
  author: string;
  authorName: string;
  /** "same-id" (rule a) or "same-name" (rule b, a proposal) */
  reason: "same-id" | "same-name";
  id?: string;
}

/** The human authors this person entity may be, with the reason. Two
 *  different iDs of one scheme are two people: never proposed. An iD shared
 *  with two authors is ambiguous: both are listed as same-name proposals. */
export function personCandidates(doc: EmDocument, entityId: string): PersonCandidate[] {
  const ent = doc.graph.nodes.find((n) => n.id === entityId);
  if (!isPersonEntity(ent)) return [];
  const eids = persistentIds(doc, ent!);
  const name = foldName(ent!.name);
  const authors = doc.graph.nodes.filter(isAuthor).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const byId = authors.filter((a) => [...persistentIds(doc, a)].some((i) => eids.has(i)));
  const out: PersonCandidate[] = [];
  if (byId.length === 1) {
    const a = byId[0];
    const id = [...persistentIds(doc, a)].filter((i) => eids.has(i)).sort()[0];
    return [{ author: a.id, authorName: String(a.name ?? a.id), reason: "same-id", id }];
  }
  for (const a of authors) {
    const aids = persistentIds(doc, a);
    const ambiguous = byId.includes(a);
    if (!ambiguous && (!name || !namesOfAuthor(a).has(name))) continue;
    const se = new Map([...eids].map((i) => [i.split(":")[0], i]));
    const sa = new Map([...aids].map((i) => [i.split(":")[0], i]));
    if (!ambiguous && [...se.keys()].some((k) => sa.has(k) && sa.get(k) !== se.get(k))) continue;
    out.push({ author: a.id, authorName: String(a.name ?? a.id), reason: "same-name" });
  }
  return out;
}
