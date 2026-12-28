/**
 * MICRO-PT137 p.8 · a person said by NAME, wherever a stamp carries an iD
 * (`created_by`, a clock's `by`, the author the relay writes on an operation).
 *
 * The stamp stays an iD; only the words change. The name comes from what this
 * session has: the study's author with that iD, the people seen in the room,
 * who the node says I am, the identities of this computer. Nobody known by that
 * iD: the iD itself — never an invented name.
 */
import { composeName } from "./person-name";

/** the bare iD of an ORCID written as a URI; anything else unchanged */
export const bareOrcid = (id: string): string => id.trim().replace(/^https?:\/\/orcid\.org\//i, "");

interface AnyNode { node_type?: string; name?: unknown; data?: Record<string, unknown> | null }

/** the name of the study's human author carrying this iD, or null */
export function authorNameIn(nodes: readonly AnyNode[], id: string): string | null {
  const want = bareOrcid(id).toUpperCase();
  if (!want) return null;
  for (const n of nodes) {
    if (n.node_type !== "author" || (n.data as { removed?: unknown } | null | undefined)?.removed) continue;
    if (bareOrcid(String(n.data?.orcid ?? "")).toUpperCase() === want) return composeName(n.name, n.data?.surname) || null;
  }
  return null;
}

let resolve: (id: string) => string | null = () => null;
/** main.ts gives the sources (the study, the room, the node, this computer) */
export function setPersonResolver(fn: (id: string) => string | null): void { resolve = fn; }
let note: (id: string) => string = () => "";
/** …and what the tooltip adds about a person (not verified, no longer in the room) */
export function setPersonNote(fn: (id: string) => string): void { note = fn; }
export function personNote(id: unknown): string {
  const s = String(id ?? "").trim();
  return s ? note(bareOrcid(s)) : "";
}
/** the person's name, or the iD when nobody is known by it; "" for nobody */
export function personWords(id: unknown): string {
  const s = String(id ?? "").trim();
  return s ? resolve(bareOrcid(s)) || bareOrcid(s) : "";
}
