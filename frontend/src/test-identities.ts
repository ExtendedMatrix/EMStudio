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
 *
 * MICRO-PT63 (E.D., 18 Dec 2026: «è inutile avere utenti inesistenti») ·
 * «Editor Uno» `0000-0003-1111-1112` and «Editor Due» `0000-0003-2222-2221`
 * RESOLVE on the public ORCID registry (pub.orcid.org answers 200): two real
 * people who do not know it. They stay here only to recognise the signatures
 * already written with them and the dev stack that still seeds them; the test
 * iDs that replace them are «Test editor A» and «Test editor B», in the block
 * `0000-0000-0000-…`, which ORCID never issues (it issues from 0000-0001-5000
 * and from 0009-): valid check digit, and nobody behind (404, measured
 * 18 Dec 2026). The checks of EMStudio use them; the dev stack's list
 * (stratigraph-server `dev-stack/accredited.yaml`, the realm) moves to them in
 * its own step.
 *
 * MICRO-PT117 (E.D., 25 Dec 2026: «Nessun Dev User») · they are never written
 * into a file: `identity.ts signingIdentity()` gives nobody for them (no
 * AuthorNode found or created, no author, responsible, stamp, package), and
 * the file's border (`dev-signatures.ts`) leaves out the signatures they make
 * in a room. This file is the ONE place in the repository that carries their
 * iDs as text (`check-dev-signatures`, a closed list); the checks build them
 * from here, and use «Test editor A / B» elsewhere — or, where a person must
 * sign, `0000-0000-0000-0036`, a valid iD of the same block nobody holds and
 * which is not a test identity.
 */
export const TEST_ORCIDS: ReadonlyMap<string, string> = new Map([
  ["0000-0002-1825-0097", "Dev User"],
  ["0000-0000-0000-001X", "Test editor A"],
  ["0000-0000-0000-0028", "Test editor B"],
  // the dev stack's former editors: real people's iDs, recognised, never given out again
  ["0000-0003-1111-1112", "Editor Uno"],
  ["0000-0003-2222-2221", "Editor Due"],
]);

/** a test iD of the dev stack, bare or as an orcid.org URL */
export function isTestOrcid(who: unknown): boolean {
  if (typeof who !== "string") return false;
  return TEST_ORCIDS.has(who.trim().replace(/^https?:\/\/orcid\.org\//, ""));
}

/**
 * MICRO-PT63 · THE SIGNATURES OF THE TEST iDs IN A DOCUMENT: per test iD (by its
 * name), how many stamps it signed — `created_by`, `modified_by`, a field
 * clock's `by` on the nodes, `created_by` on the edges — across every graph of
 * an em.json container (`graphs`) or of a single-graph document (`graph`).
 * What a save says when a file that is not a fixture carries them.
 */
export function testSignatures(doc: unknown): Map<string, number> {
  const out = new Map<string, number>();
  const count = (who: unknown) => {
    if (!isTestOrcid(who)) return;
    const name = TEST_ORCIDS.get((who as string).trim().replace(/^https?:\/\/orcid\.org\//, "")) ?? String(who);
    out.set(name, (out.get(name) ?? 0) + 1);
  };
  const d = (doc ?? {}) as { graphs?: Record<string, unknown>; graph?: unknown };
  const graphs = d.graphs && typeof d.graphs === "object" ? Object.values(d.graphs) : d.graph ? [d.graph] : [];
  for (const g of graphs) {
    const sec = (g ?? {}) as { nodes?: unknown[]; edges?: unknown[] };
    for (const n of Array.isArray(sec.nodes) ? sec.nodes : []) {
      const data = ((n as { data?: unknown })?.data ?? {}) as Record<string, unknown>;
      count(data.created_by);
      count(data.modified_by);
      const fc = data.field_clocks;
      if (fc && typeof fc === "object") for (const c of Object.values(fc as Record<string, unknown>)) count((c as { by?: unknown } | null)?.by);
    }
    for (const e of Array.isArray(sec.edges) ? sec.edges : []) {
      const r = (e ?? {}) as Record<string, unknown>;
      const a = { ...((r.data ?? {}) as Record<string, unknown>), ...((r.attributes ?? {}) as Record<string, unknown>) };
      count(r.created_by ?? a.created_by);
    }
  }
  return out;
}

/** a fixture: a file whose path passes through a `fixtures`, `test-data` or
 *  `tests` folder, or whose name begins with `fixture` — where test iDs belong */
export function isFixturePath(path: unknown): boolean {
  if (typeof path !== "string" || !path) return false;
  const parts = path.replace(/\\/g, "/").split("/");
  const name = parts.pop() ?? "";
  return /^fixture/i.test(name) || parts.some((p) => /^(fixtures?|test-data|tests?)$/i.test(p));
}
