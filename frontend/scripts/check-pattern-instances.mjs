// MICRO-PT22 (E.D. 8 Dec 2026, «procedi» on questions 1–3 of the report of
// PT20) · the instances without a number, the contact only physical, the
// verbs before the label — pure and on the sources:
//   1. a unit in two patterns is drawn in each, with NO number (s3Dgraphy's
//      visual rules 1.6.64, `shared_member.mark` none, read by pattern-rules);
//      selecting it still lights every instance; the legend has no «shared»;
//   2. the title of a contact says only its physical relations (no «N in
//      common»: s3Dgraphy no longer derives a contact from shared units);
//   3. the braces' words shrink after every other label of the head but
//      before the verbs leave for «⋯» (`data-hdr-compact="7"`).
// MICRO-PT23 (E.D. 8 Dec 2026, «procedi con tutto» on PT22 (1) and (3)):
//   4. the epoch selector of a graph window narrows BEFORE the verbs (level 8,
//      after the braces' words, no longer `data-hdr-compact-late`), and the
//      search of that head keeps its width (no shrink below 108 px);
//   5. an order (or a comparison) line between two patterns also in contact
//      says it in its title: «e a contatto (N rapporti fisici)» (EN + IT),
//      no new sign.
// MICRO-PT24 (E.D. 8 Dec 2026, «sì procedi» on PT23 (2) and (3)):
//   6. a contact between two patterns in SUCCESSION (the dotted chain, no
//      title) is no longer folded: it keeps its own contact line; it folds
//      only into an order or a comparison line;
//   7. the path of an indirect order («attraverso N passi: …») names its units
//      (the members' names, then the graph's), never the raw ids; a unit with
//      no name is its type and «senza nome» / «unnamed» (EN + IT).
// MICRO-PT25 (E.D. 9 Dec 2026, «ok tue proposte per 1 e 2» on PT24):
//   8. the counts in the titles of the Pattern view said with their plural
//      (`tn`, the families `.one` / `.other`, EN + IT): «attraverso 1 passo»,
//      «a contatto (1 rapporto fisico)», «through 1 step», «in contact
//      (1 physical relationship)» — with two, the plural; the unnamed unit
//      keeps the EM abbreviation of its type («serUSVn senza nome»).
//
//   node scripts/check-pattern-instances.mjs
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = new URL("../src/", import.meta.url).pathname;
const load = async (mod) => {
  const b = await esbuild.build({ stdin: { contents: `export * from "./${mod}";`, resolveDir: SRC, loader: "ts" },
    bundle: true, format: "esm", write: false, loader: { ".json": "json", ".css": "empty", ".svg": "text", ".png": "empty" },
    platform: "neutral", logLevel: "silent", banner: { js: "import.meta.glob = () => ({});" } });
  return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
};
const FM = await load("functional-matrix");
const PR = await load("pattern-rules");
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

// ── 1 · the rules and the drawing ─────────────────────────────────────────
const vr = JSON.parse(read("../src/assets/em_visual_rules.json"));
const sm = vr.node_styles.FunctionalUnitNodeGroup.shared_member;
ok(vr.version.localeCompare("1.6.64", "en", { numeric: true }) >= 0 && sm.mark === "none", `1 · the visual rules (s3Dgraphy ${vr.version}, synced) say shared_member.mark none`);
eq(PR.patternRules().sharedMark, "none", "1 · pattern-rules reads it");
eq(PR.patternRules().sharedMin, 2, "1 · …and still knows from how many patterns a unit is shared");

// two patterns A and B of the same lane, X a member of both
const M = (id) => ({ id, name: id, type: "US", lane: "L", from_lane: null, from_name: null, life: [100, 199], alive: true, evidence: "stratigraphic" });
const U = (id, members) => ({ id, name: id, scale: "room", life: [100, 199], lane: "L", lanes: ["L"], parents: [], children: [],
  members: members.map(M), count: members.length, count_all: members.length, evidence: "stratigraphic", evidence_own: "stratigraphic", collapsed: false });
const A = {
  lanes: [{ id: "L", name: "II A.D.", start: 100, end: 199 }],
  units: [U("A", ["X", "A1"]), U("B", ["X", "B1"])], roots: ["A", "B"], chain: [],
  readers: { X: ["A", "B"], A1: ["A"], B1: ["B"] },
  relations: { rule: "", conflicts: [], relations: [] },
};
const t = (k, p) => (p ? `${k}${JSON.stringify(p)}` : k);
const open = { open: new Set(["A", "B"]), closed: new Set() };
{
  const svg = FM.fmSvg(A, 900, null, t, open, { scaleStep: "room", def: "closed" });
  eq((svg.match(/data-fm-member="X"/g) ?? []).length, 2, "1 · X is instanced in each of its two patterns");
  eq((svg.match(/class="fm-shared"/g) ?? []).length, 0, "1 · no number on any instance");
  eq((svg.match(/data-fm-shared="2"/g) ?? []).length, 2, "1 · the instances still know they are shared (not drawn)");
  const sel = FM.fmSvg(A, 900, "X", t, open, { scaleStep: "room", def: "closed" });
  eq((sel.match(/data-fm-member="X"[^>]*data-fm-selected="1"/g) ?? []).length, 2, "1 · selecting X lights both instances");
}
const fm = read("../src/functional-matrix.ts"), i18n = read("../src/i18n.ts"), main = read("../src/main.ts"), css = read("../src/style.css");
ok(/isShared && patternRules\(\)\.sharedMark === "count"/.test(fm), "1 · the number is drawn only when the rules say count");
ok(!/data-fm-legend="shared"/.test(fm) && !i18n.includes('"fm.legend.shared"') && !css.includes(".fm-sw-shared"), "1 · no legend entry «shared» (EN + IT, swatch gone)");

// ── 2 · the contact ───────────────────────────────────────────────────────
{
  const r = { id: "contact:A:B", kind: "contact", a: "A", b: "B", status: "derived", reason: null, declared: null, derived: { physical: ["e1"], n_physical: 1 } };
  const s = FM.fmRelationText(r, (id) => id, t);
  ok(s.includes('fm.rel.contact.other{"a":"A","b":"B","n":"1"}') && !s.includes("shared"), `2 · the contact's title: physical relations only (${s.slice(0, 60)}…)`);
  const en = /"fm\.rel\.contact\.(?:one|other)": "([^"]*)"/g;
  const texts = [...i18n.matchAll(en)].map((m) => m[1]);
  ok(texts.length >= 2 && texts.every((x) => !x.includes("{shared}")), "2 · fm.rel.contact EN + IT without «N in common»");
}

// ── 3 · the verbs before the label ────────────────────────────────────────
{
  const b = main.slice(main.indexOf("function bracesToggle("), main.indexOf("function openGraphTab("));
  ok(/hdrCompact = "7"/.test(b) && !/hdrCompactLate/.test(b), "3 · the braces' words: level 7, not the last step");
  const levels = [...main.matchAll(/hdrCompact = "(\d+)"/g)].map((m) => +m[1]);
  // MICRO-PT23: only the epoch selector of a graph window comes after it (8)
  eq(Math.max(...levels.filter((v) => v !== 8)), 7, "3 · …after every other label of the head (but the epoch, PT23)");
  ok(main.indexOf("// (1) labels → icons") < main.indexOf("// (2) verbs into «⋯»"), "3 · …and every label shrinks before a verb leaves");
}

// ── 4 · MICRO-PT23 · the epoch narrows before the verbs, the search keeps its width ──
{
  const g = main.slice(main.indexOf("function graphEpochPicker("), main.indexOf("function graphEpochPicker(") + 6000);
  const at = g.indexOf('box.dataset.gep = hz ? "horizons" : "epochs";');
  const tail = g.slice(at, at + 1400);
  ok(at > 0 && /box\.dataset\.hdrCompact = "8"/.test(tail) && !/box\.dataset\.hdrCompactLate/.test(tail),
     "4 · the graph epoch selector: level 8 of step 1, not the last step");
  const levels = [...main.matchAll(/hdrCompact = "(\d+)"/g)].map((m) => +m[1]);
  eq(Math.max(...levels), 8, "4 · …the last label to shrink, before any verb leaves");
  ok(/\.win-header:has\(\[data-gep\]\) \.win-search:not\(\.win-search-icon\) \{ flex: 0 0 max\(var\(--win-search-min, 96px\), 108px\); \}/.test(css),
     "4 · the search of a graph head keeps its width (108 px or the longest placeholder)");
}

// ── 5 · MICRO-PT23 · the contact said in the title of an order line ──
{
  const ord = { id: "order:A:B", kind: "order", a: "A", b: "B", status: "derived", reason: null, declared: null, derived: { ab: 2, ba: 0 } };
  const plain = FM.fmRelationText(ord, (id) => id, t);
  const touch = FM.fmRelationText(ord, (id) => id, t, 3);
  ok(!plain.includes("fm.rel.andContact"), "5 · an order without contact: its title as before");
  ok(touch.includes('fm.rel.andContact.other{"n":"3"}') && touch.indexOf("fm.rel.order") < touch.indexOf("fm.rel.andContact"),
     "5 · an order also in contact: «… e a contatto (N rapporti fisici)» after its head");
  const cmp = { ...ord, id: "comparison:A:B", kind: "comparison", status: "declared", declared: { role: "model" } };
  ok(FM.fmRelationText(cmp, (id) => id, t, 1).includes("fm.rel.andContact"), "5 · …a comparison too");
  const con = { id: "contact:A:B", kind: "contact", a: "A", b: "B", status: "derived", reason: null, declared: null, derived: { physical: ["e1"], n_physical: 1 } };
  ok(!FM.fmRelationText(con, (id) => id, t, 1).includes("fm.rel.andContact"), "5 · a contact line never says it twice");
  const tx = [...i18n.matchAll(/"fm\.rel\.andContact\.(?:one|other)": "([^"]*)"/g)].map((m) => m[1]);
  eq(tx, [" and in contact ({n} physical relationship)", " and in contact ({n} physical relationships)",
          " e a contatto ({n} rapporto fisico)", " e a contatto ({n} rapporti fisici)"], "5 · the words, EN + IT (PT25: singular and plural; PT26: «relationships»)");
  // drawn: the folded contact goes into the order line (its title and data-fm-rel-contact)
  const B2 = { ...A, relations: { rule: "", conflicts: [], relations: [ord, con] } };
  const svg = FM.fmSvg(B2, 900, null, (k, p) => (k.startsWith("fm.rel.andContact.") ? ` e a contatto (${p.n} rapporti fisici)` : t(k, p)), { open: new Set(), closed: new Set() }, { scaleStep: "room", def: "closed" });
  ok(/data-fm-rel-kind="order"[^>]*data-fm-rel-contact="1"/.test(svg), "5 · the order line carries the folded contact");
  ok(/<title>[^<]*e a contatto \(1 rapporti fisici\)/.test(svg), "5 · …and says it in its title");
  eq((svg.match(/data-fm-rel-kind="contact"/g) ?? []).length, 0, "5 · no contact line of its own (no new sign)");
}

// ── 6 · MICRO-PT24 · the contact is not hidden in a succession ──
{
  const con = { id: "contact:A:B", kind: "contact", a: "A", b: "B", status: "derived", reason: null, declared: null, derived: { physical: ["e1"], n_physical: 1 } };
  const suc = { id: "succession:e9", kind: "succession", a: "A", b: "B", status: "declared", reason: null, derived: null,
                declared: { kind: "succession", a: "A", b: "B", edge_id: "e9", edge_type: "changed_from" } };
  const S = { ...A, chain: [{ edge_id: "e9", former: "A", latter: "B", label: "trasformazione" }],
              relations: { rule: "", conflicts: [], relations: [suc, con] } };
  const svg = FM.fmSvg(S, 900, null, t, { open: new Set(), closed: new Set() }, { scaleStep: "room", def: "closed" });
  eq((svg.match(/data-fm-rel-kind="contact"/g) ?? []).length, 1, "6 · a succession + a contact: the contact keeps its own line");
  ok(/data-fm-chain="e9"/.test(svg), "6 · …and the chain is still drawn");
  ok(!/data-fm-rel-contact=/.test(svg), "6 · …nothing is folded");
  ok(/r\.kind !== "contact" && r\.kind !== "succession" && !hidden\.has\(r\.kind\)/.test(fm), "6 · the fold skips the succession on the source");
}

// ── 7 · MICRO-PT24 · the names of the units on the path of an indirect order ──
{
  const UU = { ...A, units: [U("A", ["X", "A1"]), U("B", ["X", "B1"])] };
  UU.units[0].members[1] = { ...UU.units[0].members[1], name: "US12" };
  UU.units[1].members[1] = { ...UU.units[1].members[1], name: "", type: "US" };
  const ord = { id: "order:A:B", kind: "order", a: "A", b: "B", status: "derived", reason: null, declared: null,
                derived: { ab: 1, ba: 0, transitive: true, steps: 3, paths: [["A1", "X", "B1", "f0e1d2c3-aaaa-bbbb-cccc-000000000001"]] } };
  const tt = (k, p) => (k === "fm.rel.unnamed" ? `${p.type} senza nome` : k === "fm.rel.unit" ? "unità" : k.startsWith("pt8.rel.via.") ? `attraverso ${p.n} passi: ${p.path}` : t(k, p));
  const name = (id) => UU.units.find((u) => u.id === id)?.name ?? id;
  const s = FM.fmRelationText(ord, name, tt, undefined, UU);
  ok(s.includes("attraverso 3 passi: US12 → X → US senza nome → unità senza nome"), `7 · the path by names, the unnamed by its type (${s.split(" · ").pop()})`);
  ok(!/[0-9a-f]{8}-[0-9a-f]{4}-/.test(s), "7 · no raw id in the title");
  ok(FM.fmUnitName("A", tt, name, UU) === "A", "7 · a pattern on the path keeps its name");
  const un = [...i18n.matchAll(/"fm\.rel\.unnamed": "([^"]*)"/g)].map((m) => m[1]);
  eq(un, ["{type} unnamed", "{type} senza nome"], "7 · the words, EN + IT");
  const unit = [...i18n.matchAll(/"fm\.rel\.unit": "([^"]*)"/g)].map((m) => m[1]);
  eq(unit, ["unit", "unità"], "7 · the type when none is known, EN + IT");
}

// ── 8 · MICRO-PT25 · the singular in the titles, with the real words (lab texts) ──
let loadLab;
{
  loadLab = async (lang) => {
    const b = await esbuild.build({ stdin: { contents: `export const LANG = "${lang}"; // a bundle of its own per language (the module cache)\nexport * as FMX from "./functional-matrix";\nexport * as I from "./i18n";`, resolveDir: SRC, loader: "ts" },
      bundle: true, format: "esm", write: false, loader: { ".json": "json", ".css": "empty", ".svg": "text", ".png": "empty" },
      platform: "neutral", logLevel: "silent", define: { __EM_LAB__: "true" }, banner: { js: "import.meta.glob = () => ({});" } });
    const had = globalThis.localStorage;
    globalThis.localStorage = { getItem: () => lang, setItem: () => {} };
    try { return await import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64")); }
    finally { if (had === undefined) delete globalThis.localStorage; else globalThis.localStorage = had; }
  };
  const ord = (steps, phys) => ({ id: "order:A:B", kind: "order", a: "A", b: "B", status: "derived", reason: null, declared: null,
    derived: { ab: 1, ba: 0, transitive: true, steps, paths: [["A1", "X", "B1"].slice(0, steps + 1)] } });
  const con = (phys) => ({ id: "contact:A:B", kind: "contact", a: "A", b: "B", status: "derived", reason: null, declared: null, derived: { physical: [], n_physical: phys } });
  const name = (id) => id;
  const want = {
    it: { one: ["attraverso 1 passo:", "e a contatto (1 rapporto fisico)", "a contatto (1 rapporto fisico)", "ricavato dalle US (1 relazione)"],
          two: ["attraverso 2 passi:", "e a contatto (2 rapporti fisici)", "a contatto (2 rapporti fisici)", "ricavato dalle US (2 relazioni)"] },
    en: { one: ["through 1 step:", "and in contact (1 physical relationship)", "in contact (1 physical relationship)", "derived from the units (1 relation)"],
          two: ["through 2 steps:", "and in contact (2 physical relationships)", "in contact (2 physical relationships)", "derived from the units (2 relations)"] },
  };
  for (const lang of ["it", "en"]) {
    const { FMX, I } = await loadLab(lang);
    eq(I.getLocale(), lang, `8 · ${lang}: the bench speaks ${lang}`);
    for (const [k, n] of [["one", 1], ["two", 2]]) {
      const o = ord(n); o.derived.ab = n;
      const s = FMX.fmRelationText(o, name, I.t, n, { units: [] });
      const c = FMX.fmRelationText(con(n), name, I.t, undefined, { units: [] });
      const [via, andC, contact, derived] = want[lang][k];
      ok(s.includes(via) && s.includes(andC) && s.includes(derived), `8 · ${lang} ${n}: the order's title (${s})`);
      ok(c.includes(contact), `8 · ${lang} ${n}: the contact's title (${c})`);
    }
    ok(FMX.fmUnitName("U9", I.t, undefined, { units: [{ id: "P", name: "P", members: [{ id: "U9", name: "", type: "serUSVn" }] }] })
       === (lang === "it" ? "serUSVn senza nome" : "serUSVn unnamed"), `8 · ${lang}: the unnamed unit keeps the EM abbreviation of its type`);
  }
  for (const fam of ["pt8.rel.via", "fm.rel.contact", "fm.rel.andContact", "fm.rel.st.derived", "fm.rel.st.consolidated", "fm.bubble.title", "fm.proposed.title", "fm.shared"]) {
    ok(fm.includes(`tn("${fam}"`), `8 · «${fam}» said with tn`);
    eq([...i18n.matchAll(new RegExp(`"${fam.replace(/\./g, "\\.")}\\.(one|other)":`, "g"))].map((m) => m[1]), ["one", "other", "one", "other"],
       `8 · «${fam}»: .one and .other in EN and IT`);
    ok(!i18n.includes(`"${fam}":`), `8 · «${fam}»: the old single key is gone`);
  }
  ok(/MICRO-PT25[\s\S]{0,300}EM ABBREVIATION/.test(fm), "8 · fmUnitName says E.D.'s confirmation (the EM abbreviation)");
}

// (MICRO-PT32 · the FunctionalUnitNodeGroup is a «work» / «works»: the words below follow)
// ── 9 · MICRO-PT26 · one word for the plural, the two counters (and the rearrange title) by tn ──
{
  ok(!/physical relations\)/.test(i18n), "9 · no «(N physical relations)» left: the plural says «physical relationships»");
  const want = {
    it: { "fm.count": ["1 work", "2 works"],
          "fm.issue.unread": ["Non letta in E: 1 delle 5 unità vive non la legge nessun work (x)", "Non lette in E: 2 delle 5 unità vive non le legge nessun work (x)"],
          "pt10.rearrangeTitle": ["Togli 1 posto dato a mano in questo passo", "Togli i 2 posti dati a mano in questo passo"] },
    en: { "fm.count": ["1 work", "2 works"],
          "fm.issue.unread": ["Not read in E: 1 of the 5 units alive is read by no work (x)", "Not read in E: 2 of the 5 units alive are read by no work (x)"],
          "pt10.rearrangeTitle": ["Take away the 1 place set by hand at this step", "Take away the 2 places set by hand at this step"] },
  };
  for (const lang of ["it", "en"]) {
    const { I } = await loadLab(lang);
    for (const [fam, [one, two]] of Object.entries(want[lang])) {
      const vars = { epoch: "E", alive: 5, list: "x" };
      const s1 = I.tn(fam, 1, vars, I.t), s2 = I.tn(fam, 2, vars, I.t);
      ok(s1.startsWith(one), `9 · ${lang} «${fam}» 1: ${s1.slice(0, 70)}`);
      ok(s2.startsWith(two), `9 · ${lang} «${fam}» 2: ${s2.slice(0, 70)}`);
    }
    const c1 = I.tn("fm.rel.contact", 2, { a: "A", b: "B" }, I.t);
    ok(c1 === (lang === "it" ? "«A» e «B» a contatto (2 rapporti fisici)" : "«A» and «B» in contact (2 physical relationships)"), `9 · ${lang}: ${c1}`);
  }
  for (const fam of ["fm.count", "fm.issue.unread", "pt10.rearrangeTitle"]) {
    ok(fm.includes(`tn("${fam}"`), `9 · «${fam}» said with tn`);
    eq([...i18n.matchAll(new RegExp(`"${fam.replace(/\./g, "\\.")}\\.(one|other)":`, "g"))].map((m) => m[1]), ["one", "other", "one", "other"],
       `9 · «${fam}»: .one and .other in EN and IT`);
    ok(!i18n.includes(`"${fam}":`), `9 · «${fam}»: the old single key is gone`);
  }
}

console.log(`✓ check-pattern-instances: ${checks} checks passed`);
