/**
 * MICRO-PT92 (E.D., 21 Dec 2026, S1–S2: «come mai non è compilato? come posso
 * compilarlo da solo?») · THE STUDY THAT IS BORN WITH THE FILE.
 *
 * TempluMare carries a title («Temple», the graph's name) and a code (GT16,
 * the retired EM-ID of its graph-self node) but no study node (HC9): the Study
 * window said «This graph has no study yet» in three places, the card's
 * authors and date were empty, the bibliography asked for the study first and
 * «Confirm GT16» was a button nobody understood. Now:
 *
 *   · S1 · a file that carries a title or a code and no study gets its study at
 *     the OPEN (main.ts `pt92BirthAtOpen`, one step of undo, «Annulla» on a
 *     green line at the head of the Study window). The study is born with the
 *     title and the code only: what the file already said.
 *   · S2 · the authors (the graph's AuthorNodes, by name) and the date (the
 *     year of the newest stamp of the file) are PROPOSED: drawn in orange, «to
 *     confirm», and written only when the person confirms or types. The node
 *     datamodel has no way to say «proposed» for these two fields (the code has
 *     `code_proposed`, the study's authors and date have nothing): following
 *     the guardrail, no new key goes into the study's `data` — the proposal
 *     stays on the screen (PT92 report, [scelta]).
 *
 * Pure: a READING of the em.json. The birth itself is `DocumentStore.applyHdto`
 * (the one writer of the HDT-O layer), called by main.ts.
 */
import { graphCode, proposedStudyTitle } from "./hdto";
import { authorText, dateText } from "./data-nodes";
import { ancestorsOf, classOf } from "./rules";
import type { EmDocument, EmNode } from "./types";

const dataOf = (n: EmNode | undefined): Record<string, unknown> => (n?.data ?? {}) as Record<string, unknown>;
const removed = (n: EmNode): boolean => !!dataOf(n).removed || !!(n as Record<string, unknown>).removed;

/** the study node (HC9) of the graph, if any */
export function studyNodeOf(doc: EmDocument | null | undefined): EmNode | undefined {
  return (doc?.graph?.nodes ?? []).find((n) => !removed(n) && dataOf(n).hdto_role === "study");
}

export interface BirthPlan {
  /** the title the study is born with ("" when the file has none) */
  title: string;
  /** the code it is born with ("" when none) */
  code: string;
  /** where the code was read: the retired EM-ID, the GraphML's graph_code, the header */
  codeFrom: "em_id" | "graph_code" | "header" | null;
}

/** S1 · what a study would be born with at the open; null when the graph has
 *  its study already, or carries neither a title nor a code (it stays as it is
 *  and the Study window offers «Make the study be born»). */
export function birthPlan(doc: EmDocument | null | undefined): BirthPlan | null {
  if (!doc?.graph?.nodes || studyNodeOf(doc)) return null;
  const gc = graphCode(doc);
  const code = gc.code && !gc.own ? gc.code : "";
  const title = proposedStudyTitle(doc);
  if (!code && !title) return null;
  const from = code && gc.from && gc.from !== "study" ? gc.from : null;
  return { title, code, codeFrom: from };
}

const isAuthor = (t: string | undefined): boolean =>
  classOf(t) === "AuthorNode" || ancestorsOf(t).includes("AuthorNode");

/** S2 · the authors proposed: the names of the graph's AuthorNodes (people
 *  first, then the AI authors), in the order of the file, without repeats */
export function proposedAuthors(doc: EmDocument | null | undefined): string[] {
  const nodes = (doc?.graph?.nodes ?? []).filter((n) => !removed(n) && isAuthor(n.node_type));
  const people = nodes.filter((n) => classOf(n.node_type) === "AuthorNode");
  const others = nodes.filter((n) => classOf(n.node_type) !== "AuthorNode");
  const out: string[] = [];
  for (const n of [...people, ...others]) {
    const name = String(n.name ?? "").trim();
    if (name && !out.includes(name)) out.push(name);
  }
  return out;
}

/** S2 · the date proposed: the YEAR of the newest stamp the file carries (a
 *  node's `modified_at` / `created_at`, a field clock's `ts`, the header's
 *  dates), the shape the field asks for («e.g. 2026»); "" when there is none */
export function proposedDate(doc: EmDocument | null | undefined): string {
  let best = "";
  const see = (v: unknown): void => {
    if (typeof v === "string" && /^\d{4}-\d{2}/.test(v) && v > best) best = v;
  };
  const h = (doc?.header ?? {}) as Record<string, unknown>;
  for (const k of ["modified", "modified_at", "created", "created_at", "date", "exported_at"]) see(h[k]);
  for (const n of doc?.graph?.nodes ?? []) {
    const d = dataOf(n);
    see(d.modified_at);
    see(d.created_at);
    const fc = d.field_clocks;
    if (fc && typeof fc === "object") for (const c of Object.values(fc as Record<string, unknown>)) see((c as { ts?: unknown } | null)?.ts);
  }
  return best ? best.slice(0, 4) : "";
}

export interface StudyProposals {
  /** the authors proposed, joined as the field writes them («A; B», s3Dgraphy's `author_name`); "" = nothing to propose */
  authors: string;
  /** the date proposed; "" = nothing to propose */
  date: string;
}

/** S2 · what the Study shows in orange for its two empty fields. A field the
 *  study already says is never proposed. */
export function studyProposals(doc: EmDocument | null | undefined): StudyProposals {
  const study = studyNodeOf(doc);
  const hasAuthors = !!doc?.graph && authorText(doc.graph, study, "authors") !== "";
  const hasDate = !!doc?.graph && dateText(doc.graph, study) !== "";
  return {
    authors: hasAuthors ? "" : proposedAuthors(doc).join("; "),
    date: hasDate ? "" : proposedDate(doc),
  };
}
