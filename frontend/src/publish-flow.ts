// MICRO-UI3 E (E.D. 1 Dec 2026) · «Pubblica è un'azione, non un pannello
// d'identità». Publish… opens ITS flow — what, where, with which licence /
// embargo — and when something is missing for publishing (nobody signs, the
// node not entered, no room) the flow says it INSIDE itself, with the button
// that does it, and resumes where it was. It never sends to «chi sono».
//
// Pure: what the flow still needs, in the order it must be done. The page
// (main.ts `openPublishFlow`) draws it and keeps the flow's own choices (the
// room, the embargo) across a sign-in round trip.

import { pairMissing, type PairFacts } from "./who-chip";

/** What publishing needs, in order: a document open, an author, the author
 *  verified (`publishGate`: a declared iD may not publish), a node that
 *  answers, a sign-in on it, a room to publish into. */
export type PubNeed = "document" | "author" | "verify" | "node" | "login" | "room";
export const PUB_NEEDS: readonly PubNeed[] = ["document", "author", "verify", "node", "login", "room"];

export interface PubFacts extends PairFacts {
  /** a document is open */
  document: boolean;
  /** the author may publish (`publishGate().allowed`) */
  verified: boolean;
  /** the room chosen in the flow (or the room this session is in) */
  room: string | null;
}

/** The needs still open, in order ([] = it may go). */
export function publishNeeds(f: PubFacts): PubNeed[] {
  const out: PubNeed[] = [];
  if (!f.document) out.push("document");
  const pair = pairMissing("publish", f);
  if (pair.includes("author")) out.push("author");
  else if (!f.verified) out.push("verify");
  if (pair.includes("node")) out.push("node");
  if (pair.includes("login")) out.push("login");
  // a room is chosen among the node's: only once the node can be asked
  if (!pair.includes("node") && !pair.includes("login") && !f.room) out.push("room");
  return out;
}

/** The embargo of THIS publication, chosen in the flow (it is not written in
 *  the document): none, or until a date (YYYY-MM-DD). */
export interface PubEmbargo { until: string | null }

/** A date in the future, written as the input gives it; anything else is no embargo. */
export function embargoUntil(raw: string, today: string): string | null {
  const v = raw.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && v > today ? v : null;
}
