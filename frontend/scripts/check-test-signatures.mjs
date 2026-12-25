// MICRO-PT63 · THE RIGHT PEOPLE: the test identities of the dev stack, and the
// files they sign (E.D., 18 Dec 2026: «è inutile avere utenti inesistenti»).
//
//   node scripts/check-test-signatures.mjs              the checks
//   node scripts/check-test-signatures.mjs a.em.json …  scan files: exit 1 when
//                                                       a test iD signs one
//
//  1. «Editor Uno» / «Editor Due» (real people's iDs on the ORCID registry) are
//     still RECOGNISED as test iDs — old files and the dev stack carry them —
//     and the new «Test editor A» / «Test editor B» (0000-0000-0000-…, a block
//     ORCID never issues) are test iDs with a valid check digit.
//  2. `testSignatures` counts every stamp a test iD signed in a container or a
//     single graph: created_by, modified_by, the field clocks' by, the edges.
//  3. `isFixturePath`: where test iDs belong (fixtures/, test-data/, tests/).
//  4. the save says it: `warnTestSignatures` is called by `markFileSaved`, its
//     text is in EN and IT.
import assert from "node:assert/strict";
import fs from "node:fs";
import * as esbuild from "esbuild";

const SRC = new URL("../src/", import.meta.url).pathname;
const b = await esbuild.build({ entryPoints: [`${SRC}test-identities.ts`], bundle: true, format: "esm", write: false });
const TI = await import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
// MICRO-PT117 · the dev stack's iDs are built here from test-identities.ts, the
// one place that keeps them (to recognise them): no file of the repository
// carries them as text (check-dev-signatures)
const idOf = (name) => [...TI.TEST_ORCIDS].find(([, n]) => n === name)[0];
const DEV_ID = idOf("Dev User"), UNO_ID = idOf("Editor Uno"), DUE_ID = idOf("Editor Due");
const I = await import("data:text/javascript;base64," + Buffer.from((await esbuild.build({
  entryPoints: [`${SRC}identity.ts`], bundle: true, format: "esm", write: false })).outputFiles[0].text).toString("base64"));

const files = process.argv.slice(2);
if (files.length) {
  let bad = 0;
  for (const f of files) {
    const found = TI.testSignatures(JSON.parse(fs.readFileSync(f, "utf8")));
    const total = [...found.values()].reduce((a, c) => a + c, 0);
    const fixture = TI.isFixturePath(f);
    console.log(`${total ? (fixture ? "·" : "✗") : "✓"} ${f}: ${total ? [...found].map(([n, c]) => `${n} ${c}`).join(", ") : "no test signature"}${total && fixture ? " (a fixture)" : ""}`);
    if (total && !fixture) bad++;
  }
  process.exit(bad ? 1 : 0);
}

let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; console.log("  ✓ " + what); };
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; console.log("  ✓ " + what); };

console.log("1 · the test identities");
const ED = "0000-0002-5065-7970", A = "0000-0000-0000-001X", B = "0000-0000-0000-0028";
ok(TI.isTestOrcid(A) && TI.isTestOrcid(B) && TI.TEST_ORCIDS.get(A) === "Test editor A" && TI.TEST_ORCIDS.get(B) === "Test editor B",
   "«Test editor A», «Test editor B» are test iDs, and their names say so");
ok(I.isValidOrcid(A) && I.isValidOrcid(B), "…with a valid check digit (the node's list checks it)");
ok([A, B].every((id) => id.startsWith("0000-0000-")), "…in the block ORCID never issues");
ok(TI.isTestOrcid(`${UNO_ID}`) && TI.isTestOrcid(`https://orcid.org/${DUE_ID}`) && TI.isTestOrcid(`${DEV_ID}`),
   "the former editors and Dev User are still recognised (old files, the dev stack)");
ok(!TI.isTestOrcid(ED), "E.D.'s iD is a person");

console.log("2 · the signatures in a document");
const container = { graphs: {
  g: { nodes: [
    { id: "u1", data: { created_by: A, modified_by: ED, field_clocks: { name: { by: A }, description: { by: ED } } } },
    { id: "u2", data: { created_by: `${UNO_ID}` } },
    { id: "u3", data: { created_by: ED } },
  ], edges: [{ id: "e", source: "u1", target: "u3", edge_type: "has_author", attributes: { created_by: `https://orcid.org/${DEV_ID}` } }] },
  periodizations: { nodes: [{ id: "p", data: { created_by: B } }], edges: [] },
} };
eq([...TI.testSignatures(container)].sort(), [["Dev User", 1], ["Editor Uno", 1], ["Test editor A", 2], ["Test editor B", 1]],
   "every stamp of a test iD, by name, in every graph (nodes, field clocks, edges)");
eq([...TI.testSignatures({ graph: { nodes: [{ id: "x", data: { created_by: ED } }], edges: [] } })], [], "a graph signed by a person: none");
eq([...TI.testSignatures(null)], [], "nothing: none");

console.log("3 · fixtures");
ok(TI.isFixturePath("/repo/tests/fixtures/room.em.json") && TI.isFixturePath("C:\\x\\test-data\\a.em.json") && TI.isFixturePath("fixture-tavolo.em.json"),
   "a fixture: a fixtures / test-data / tests folder, or a name beginning with «fixture»");
ok(!TI.isFixturePath("/Users/x/OneDrive/TempluMare_v14.em.json") && !TI.isFixturePath(null), "TempluMare is not a fixture");

console.log("4 · the save says it");
const main = fs.readFileSync(`${SRC}main.ts`, "utf8");
const saved = main.slice(main.indexOf("function markFileSaved("), main.indexOf("function markFileSaved(") + 800);
ok(/warnTestSignatures\(file, doc\)/.test(saved), "markFileSaved calls warnTestSignatures (every save, Save As, the download)");
const i18n = fs.readFileSync(`${SRC}i18n.ts`, "utf8");
eq((i18n.match(/"who\.testSigned":/g) ?? []).length, 2, "its text, in EN and IT");

console.log(`\ntest-signatures: ${checks} checks passed`);
