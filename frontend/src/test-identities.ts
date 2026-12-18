/**
 * MICRO-PT58 (E.D., 14 Dec 2026, on «Who wrote in the graph»: «Dev User — ma
 * chi??») · THE IDENTITIES OF THE DEVELOPMENT STACK, which are nobody.
 *
 * «Dev User» is `0000-0002-1825-0097`, the iD the dev stack seeds for its
 * `dev` user (stratigraph-server `dev-stack/accredited.yaml`; it is ORCID's own
 * documentation iD, Josiah Carberry); «Editor Uno» and «Editor Due» are the
 * two editors of the room-signature proofs. A session that entered a room of
 * the dev node with the node's password signs its edits with the token's iD
 * (`editorHand`, the relay does the same): TempluMare_v14 carries 35 nodes
 * born `created_by` Dev User (24 Oct – 21 Nov 2026, `node_password` attested
 * by em.localhost:8443 and 192.168.1.214:8443) and 102 by Editor Uno (16 Oct).
 *
 * What EMStudio does with them (no stamp already written is ever rewritten:
 * a signature is a fact of the file):
 *   · the dashboard's «Who wrote in the graph» and its chart leave them out
 *     and say, in one muted line, how many nodes they signed;
 *   · out of a room, a local identity that is one of them does not sign
 *     (`editorHand`): it cannot be this computer's person;
 *   · entering a room as one of them is said once (a toast): the edits made
 *     there will carry the test iD.
 * A leaf: no import, so the pure panels and identity.ts both read it.
 */
export const TEST_ORCIDS: ReadonlyMap<string, string> = new Map([
  ["0000-0002-1825-0097", "Dev User"],
  ["0000-0003-1111-1112", "Editor Uno"],
  ["0000-0003-2222-2221", "Editor Due"],
]);

/** a test iD of the dev stack, bare or as an orcid.org URL */
export function isTestOrcid(who: unknown): boolean {
  if (typeof who !== "string") return false;
  return TEST_ORCIDS.has(who.trim().replace(/^https?:\/\/orcid\.org\//, ""));
}
