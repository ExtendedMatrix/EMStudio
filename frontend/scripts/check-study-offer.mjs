// MICRO-SC1 · «Send this study to Blender» — executable check of src/study-offer.ts
// and of its wiring.
//
//   node scripts/check-study-offer.mjs
//
// In «With an app» EMStudio leads and EM Tools follows (E.D., 23 Dec 2026): the
// study open here is offered to the paired Blender (`study_offer`), which answers
// `study_offer_result`. What is measured:
//
//   * the automatic offer happens ONCE per connection and per study (a refused
//     study is not offered again on every `no_graph_loaded`);
//   * an unsaved study (or one with no file) is not sent: save first;
//   * the result is said — accepted with its numbers (and «Compose…» when models
//     are only in the room), refused with the reason;
//   * an EM Tools that does not receive studies (no `study_offer` in its
//     descriptor's `vendor.receives`) is told to update, nothing is sent;
//   * EM Tools' descriptor, read from the sibling checkout when present, declares
//     `study_offer` (EMT-F), and the two sides agree on the two type names;
//   * the socket sends the envelope and routes the answer (sync.ts), main.ts
//     wires both, and every key used exists in English and Italian.
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const SRC = new URL("../src/", import.meta.url).pathname;
const load = async (entry) => {
  const bundle = await esbuild.build({ entryPoints: [`${SRC}${entry}`], bundle: true,
                                       format: "esm", write: false });
  return import("data:text/javascript;base64," +
                Buffer.from(bundle.outputFiles[0].text).toString("base64"));
};
const S = await load("study-offer.ts");

let checks = 0;
const ok = (cond, what) => { assert.ok(cond, what); checks++; };
const eq = (got, want, what) => {
  assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`);
  checks++;
};

// ── the two type names ──────────────────────────────────────────────────────
eq(S.OFFER, "study_offer", "the offer's type");
eq(S.RESULT, "study_offer_result", "the result's type");

// ── does the host receive studies? ──────────────────────────────────────────
const desc = (vendor) => ({ name: "blender", vendor });
eq(S.hostReceivesStudies(null), "unknown", "no descriptor → unknown");
eq(S.hostReceivesStudies(undefined), "unknown", "undefined → unknown");
eq(S.hostReceivesStudies(desc({ addon_version: "1.6.0-dev.140" })), "no",
   "a descriptor without `receives` is an EM Tools before EMT-F");
eq(S.hostReceivesStudies(desc({ receives: ["select", "op"] })), "no", "receives without study_offer");
eq(S.hostReceivesStudies(desc({ receives: ["select", "study_offer"] })), "yes", "receives study_offer");
eq(S.hostReceivesStudies({ name: "x" }), "no", "a descriptor with no vendor block");

// ── the plan: send · save first · no study · old tool ───────────────────────
const saved = { path: "/Users/ed/Templu/TempluMare_v14.em.json", dirty: false,
                name: "TempluMare_v14.em.json", graphId: "g-1", graphCode: "TM" };
eq(S.planOffer(saved, "auto", "yes"),
   { kind: "send", payload: { path: saved.path, graph_id: "g-1", graph_code: "TM", reason: "auto" } },
   "a saved study, a host that receives: sent with reason auto");
eq(S.planOffer(saved, "asked", "unknown").payload.reason, "asked",
   "a host that sent no descriptor: sent (the silence is waited for)");
eq(S.planOffer({ ...saved, dirty: true }, "auto", "yes"),
   { kind: "save-first", name: "TempluMare_v14.em.json" }, "unsaved changes → save first");
eq(S.planOffer({ ...saved, path: null }, "asked", "yes").kind, "save-first",
   "a graph with no file → save first");
eq(S.planOffer({ ...saved, path: "TempluMare.em.json" }, "asked", "yes").kind, "save-first",
   "a relative name (a browser drop) is not a path Blender can read");
eq(S.planOffer(saved, "auto", "no"), { kind: "old-tool" }, "an EM Tools that does not receive studies");
eq(S.planOffer({ ...saved, dirty: true }, "asked", "no").kind, "old-tool",
   "old tool said before asking to save (saving would not help)");
eq(S.planOffer(null, "asked", "yes"), { kind: "no-study" }, "nothing open here");
eq(S.planOffer({ ...saved, graphId: "" }, "asked", "yes").kind, "no-study", "a graph without id");
ok(S.isAbsolutePath("C:\\Studi\\x.em.json") && S.isAbsolutePath("D:/x.em.json")
   && S.isAbsolutePath("\\\\server\\share\\x.em.json"), "Windows paths are absolute");
ok(!S.isAbsolutePath("") && !S.isAbsolutePath(null), "empty is not a path");

// ── the automatic offer, once per connection and per study ──────────────────
const m = new S.AutoOfferMemory();
ok(m.shouldOffer(saved.path), "first no_graph_loaded → offered");
ok(!m.shouldOffer(saved.path), "second no_graph_loaded, same connection → not again");
ok(!m.shouldOffer(saved.path), "…nor a third (no bursts)");
ok(m.shouldOffer("/Users/ed/other.em.json"), "another study on the same connection → offered once");
ok(!m.shouldOffer("/Users/ed/other.em.json"), "…and only once");
m.newConnection();
ok(m.shouldOffer(saved.path), "a new connection → the study may be offered again");
ok(!m.shouldOffer(""), "no path → never");

// ── the result ──────────────────────────────────────────────────────────────
const accepted = S.readResult({ accepted: true, reason: "Blender was empty: the study is loaded",
  path: saved.path, loaded_graphs: ["g-1", "g-2", "shelf"], active: "g-1",
  proxies_loaded: 12, proxies_missing: 2, models_on_disk: 5, models_only_in_room: 3 });
const line = S.resultLine(accepted, "Blender · EMtools");
eq(line.key, "sync.offerAccepted", "accepted → the line with the numbers");
eq(line.params, { tool: "Blender · EMtools", graphs: "3", proxies: "12", missing: "2", disk: "5", room: "3" },
   "the five numbers");
ok(line.compose, "models only in the room → «Compose a .blend from the graph…»");
eq(S.resultLine({ ...accepted, models_only_in_room: 0 }, "B").compose, false,
   "nothing only in the room → no link");
const refused = S.readResult({ accepted: false, reason: "Blender has another study open: Villa.em.json" });
eq(S.resultLine(refused, "Blender"),
   { key: "sync.offerRefused", params: { tool: "Blender", why: "Blender has another study open: Villa.em.json" }, compose: false },
   "refused → the reason, no numbers");
eq(S.readResult(null), { accepted: false, reason: "", path: "", loaded_graphs: [], active: "",
   proxies_loaded: 0, proxies_missing: 0, models_on_disk: 0, models_only_in_room: 0 },
   "a malformed answer is read as a refusal with nothing in it");
eq(S.readResult({ accepted: "yes", proxies_loaded: -3, models_on_disk: "4" }).accepted, false,
   "only `true` is accepted");
eq(S.readResult({ proxies_loaded: -3, models_on_disk: "4" }).models_on_disk, 4, "numbers read safely");
eq(S.resultLine(S.readResult({ accepted: false }), "B").params.why, "?", "a refusal with no reason says «?»");

// ── EM Tools' side (the sibling checkout, when present) ─────────────────────
const EMT = new URL("../../../EM-blender-tools/sync_manager/", import.meta.url).pathname;
if (existsSync(`${EMT}connector.py`)) {
  const conn = readFileSync(`${EMT}connector.py`, "utf8");
  const block = conn.match(/RECEIVES[^=]*=\s*\[([\s\S]*?)\]/);
  ok(block && block[1].includes('"study_offer"'), "EM Tools declares study_offer in RECEIVES (EMT-F)");
  ok(/"receives":\s*list\(RECEIVES\)/.test(conn), "…and puts it in the descriptor's vendor block");
  const so = readFileSync(`${EMT}study_offer.py`, "utf8");
  ok(so.includes('OFFER = "study_offer"') && so.includes('RESULT = "study_offer_result"'),
     "the two sides name the same two types");
  for (const f of ["accepted", "reason", "path", "loaded_graphs", "active", "proxies_loaded",
                   "proxies_missing", "models_on_disk", "models_only_in_room"])
    ok(so.includes(`"${f}"`), `EM Tools' result carries ${f}`);
} else console.log("  (EM-blender-tools not beside this checkout: its side not read)");

// ── the wiring ──────────────────────────────────────────────────────────────
const sync = readFileSync(`${SRC}sync.ts`, "utf8");
ok(/sendStudyOffer\(/.test(sync) && /envelope\("study_offer"/.test(sync), "sync.ts sends the envelope");
ok(/type === "study_offer_result"[\s\S]{0,200}onStudyOfferResult/.test(sync), "sync.ts routes the answer, ungated");
ok(/this\.inRoom/.test(sync.slice(sync.indexOf("sendStudyOffer("), sync.indexOf("sendStudyOffer(") + 400)),
   "never offered into a room");
const main = readFileSync(`${SRC}main.ts`, "utf8");
ok(/onStudyOfferResult: \(p\) => takeStudyOfferResult\(p\)/.test(main), "main.ts takes the result");
ok(/autoOffer\.shouldOffer\(here\.path\)[\s\S]{0,40}offerStudy\("auto"\)/.test(main),
   "no_graph_loaded with a saved study here → the automatic offer, through the memory");
ok(/autoOffer\.newConnection\(\)/.test(main), "a new connection resets the memory");
ok(/sendStudy: canSendStudy\(\)/.test(main), "the gesture of the Synchronised apps box");
const conn = readFileSync(`${SRC}connection.ts`, "utf8");
ok(/dataset\.act = "send-study"/.test(conn) && /g\.sendStudy/.test(conn), "the popover's command");

// ── the words, in English and Italian ───────────────────────────────────────
const i18n = readFileSync(`${SRC}i18n.ts`, "utf8");
const dict = (name) => {
  const start = i18n.indexOf(`const ${name}: Dict = {`);
  const end = i18n.indexOf("\n};", start);
  return i18n.slice(start, end);
};
const EN = dict("EN"), IT = dict("IT");
const keys = [...new Set([...main.matchAll(/t\("((?:sync\.(?:offer|noStudy|sendThisOne)|conn\.sendStudy)[\w.]*)"/g),
                          ...conn.matchAll(/t\("(conn\.sendStudy[\w.]*)"/g)].map((x) => x[1]))];
keys.push("sync.offerAccepted", "sync.offerRefused");
for (const k of new Set(keys)) {
  ok(EN.includes(`"${k}":`), `${k} in English`);
  ok(IT.includes(`"${k}":`), `${k} in Italian`);
}
ok(EN.includes('"sync.offerOldTool": "this EM Tools does not receive studies yet: update it'),
   "the old-tool sentence, as the MICRO wrote it");

console.log(`check-study-offer: ${checks} checks passed`);
