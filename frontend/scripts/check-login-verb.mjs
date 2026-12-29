// MICRO-PT117 · the verb of the node is «log in» (E.D., 25 Dec 2026).
//
//   node scripts/check-login-verb.mjs
//
// English: Log in / Log out (verb), login (noun). Italian: Accedi / Esci,
// accesso. «Enter» / «entra» belong to the ROOMS only — the three verbs: open a
// file · enter a room · create a room. Before this check the same action was
// called «Sign in», «Enter with ORCID», «Entra nel nodo», «login» by turns.
//
// What this refuses, over every value of the dictionaries (the lab's texts
// included, `__EM_LAB__` defined true):
//   EN · sign in / signed in / sign-in / sign out / signs you in — any value;
//   EN · «enter» for the node, ORCID, the password or a user (enter the node,
//        enter with ORCID, not entered, entered as…) — any value;
//   IT · «login», and «entra/entrato/entrare» for the node, ORCID, the
//        password, a user — any value;
//   IT · «firmarti» / «rifirmare», the old Italian of «sign in».
// The other languages that carry such a key are held to the English rule.
// A CLOSED list of exceptions below, each with its reason. Signing (sign,
// signature, signing key), «Enter» the key, data or plugins that «enter» are
// not this verb and are not matched by the patterns.
import * as esbuild from "esbuild";
import assert from "node:assert/strict";

const SRC = new URL("../src/", import.meta.url).pathname;
let checks = 0;
const ok = (cond, what) => { assert.ok(cond, what); checks++; };

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.navigator ??= { language: "en", platform: "MacIntel", userAgent: "node" };
const bundle = await esbuild.build({
  stdin: { contents: `export { dictionaryOf, LOCALES } from "./i18n";`, resolveDir: SRC, loader: "ts" },
  bundle: true, format: "esm", write: false, logLevel: "silent", define: { __EM_LAB__: "true" },
});
const M = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));

/** The closed list: key → why it may keep a word the patterns refuse. */
const EXCEPTIONS = {
  // «edges signed in the graph»: a signature (the hand that wrote the edge), not a login
  "desk.contribLegend": "signature",
};

const EN_SIGN = /\b(sign(?:ed|ing|s)?[- ]?(?:in|out)|signs? (?:you|them|him|her) in)\b/i;
const EN_ENTER_NODE = /\b(enter(?:ed|ing|s)?\s+(?:the\s+|this\s+|a\s+)?node|enter(?:ed|ing)?\s+with\s+(?:ORCID|the node|the password|a password|\{how\})|^not\s+entered|entered\s+as\s+(?:declared|\{who\})|enter\s+as\s+another|you have not entered)/i;
const IT_LOGIN = /\blog-?in\b/i;
const IT_ENTER_NODE = /\b(entr\w*\s+(?:nel|sul|al|in|su)\s+(?:un\s+|questo\s+)?nodo|entr\w*\s+con\s+(?:ORCID|la password|un altro utente)|entrat[oa]\s+(?:come|con)\b|sei entrat[oa]\s+(?:su|in)\s+\{node\}|non entrato|farti entrare|fatto entrare|firmarti|rifirmare)/i;

const findings = [];
for (const { code } of M.LOCALES) {
  const d = M.dictionaryOf(code);
  for (const [k, v] of Object.entries(d)) {
    if (EXCEPTIONS[k]) continue;
    if (code === "it") {
      if (IT_LOGIN.test(v)) findings.push(`${code} ${k}: «login» — say «accesso» / «accedi»: ${v}`);
      if (IT_ENTER_NODE.test(v)) findings.push(`${code} ${k}: «entra» for the node — say «accedi»: ${v}`);
    } else if (code === "en") {
      if (EN_SIGN.test(v)) findings.push(`${code} ${k}: «sign in/out» — say «log in/out»: ${v}`);
      if (EN_ENTER_NODE.test(v)) findings.push(`${code} ${k}: «enter» for the node — say «log in»: ${v}`);
    }
  }
}
ok(findings.length === 0, `the verb of the node is «log in» / «accedi»:\n  ${findings.join("\n  ")}`);

// the exceptions are a closed list that is still needed: one that no longer
// matches anything has to go, or the list drifts into a silencer
const EN = M.dictionaryOf("en"), IT = M.dictionaryOf("it");
for (const k of Object.keys(EXCEPTIONS)) {
  const v = `${EN[k] ?? ""} ${IT[k] ?? ""}`;
  ok(EN_SIGN.test(v) || EN_ENTER_NODE.test(v) || IT_LOGIN.test(v) || IT_ENTER_NODE.test(v),
     `exception ${k} no longer needed: take it off the list`);
}

// the words E.D. named, as they read now
const want = {
  "conn.enterOrcid": ["Log in with ORCID", "Accedi con ORCID"],
  "conn.enterPassword": ["Log in with the node's password", "Accedi con la password del nodo"],
  "idp.way2": ["Log in with ORCID", "Accedi con ORCID"],
  "who.nodeIn": ["Log in", "Accedi"],
  "who.nodeOut": ["Log out", "Esci"],
  "settings.nodeSignIn": ["Log in", "Accedi"],
  "rooms.signInAgain": ["Log in again", "Accedi di nuovo"],
  // MICRO-PT147 p.10 · the first screen of a node's page: «Entra» is for rooms only
  "nstart.enter": ["Log in…", "Accedi…"],
  "nstart.enterWhy": ["To see your rooms, log in.", "Per vedere le tue stanze, accedi."],
  "conn.joinRoom": ["Enter the room", "Entra nella stanza"],   // rooms keep «enter»
};
for (const [k, [en, it]] of Object.entries(want)) {
  ok(EN[k] === en, `${k} EN «${en}» — got «${EN[k]}»`);
  ok(IT[k] === it, `${k} IT «${it}» — got «${IT[k]}»`);
}
ok(/log in to the node .* first/i.test(EN["where.enterNodeFirst"]) && /^To go into the room/.test(EN["where.enterNodeFirst"]),
   "where.enterNodeFirst carries both verbs: into the room, log in to the node");
ok(/^To do: say who signs, or log in to a node$/.test(EN["who.tab.me.todo"]), "who.tab.me.todo");

console.log(`check-login-verb: ${checks} checks passed`);
