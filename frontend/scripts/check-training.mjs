// MICRO-PT61 · THE TRAINING OF EMSTUDIO (1): THE ENGINE OF THE LESSONS
// (E.D., 18 Dec 2026; specification «emstudio-training-specifica», 12 Dec 2026).
//
//   node scripts/check-training.mjs
//
//  1. the engine's logic (src/training.ts): the pointers' names, the texts in
//     the page's language, which words are said for a gesture (only a WRONG
//     act) and at a «Hand in» (every false condition, the lesson's own words
//     first), the run that moves from step to step and writes the progress on
//     this computer, the side panel for the three kinds of step;
//  2. the bridge's half (tools/em_training.py) on s3Dgraphy: the package read
//     from a zip (YAML by PyYAML and by the bridge's own reader, the same
//     answer), a lesson with an unknown condition refused, the SEVEN
//     conditions true and false — arco read canonically (is_before = is_after
//     reversed, has_same_time both ways), in_epoca and vive_in by unit_life,
//     the paradata chain, the selection;
//  3. the routes /training/open and /training/check on a real bridge, and the
//     wiring: the command in Help, the register, the bridge level, the trial
//     study kept out of the recents and of the kept session.
//
// MICRO-PT95 (E.D., 22 Dec 2026) · the two formats: format 1 (in clear) and
// format 2 (the facts of «rappresenta» and «domanda» as fingerprints, the
// texts sealed); the words of a sealed step (the author's correction, the
// «aiuto», never the defaults that name the answer); the catalogue of
// em-training read from a LOCAL server, a right sha256 and a wrong one.
//
// Parts 2–3 need s3Dgraphy's venv (../s3Dgraphy/.venv, or S3D=…): without it
// they are SKIPPED, and said.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as esbuild from "esbuild";
import { parseHTML } from "linkedom";
import { part } from "./esito.mjs";

const { window, document } = parseHTML("<html><body></body></html>");
globalThis.window = window;
globalThis.document = document;
globalThis.HTMLElement = window.HTMLElement;
const LS = new Map();
globalThis.localStorage = { getItem: (k) => (LS.has(k) ? LS.get(k) : null), setItem: (k, v) => LS.set(k, String(v)), removeItem: (k) => LS.delete(k) };

const ROOT = path.resolve(new URL("../..", import.meta.url).pathname);
const SRC = path.join(ROOT, "frontend/src/");
const load = async (entry) => {
  const b = await esbuild.build({ entryPoints: [`${SRC}${entry}`], bundle: true, format: "esm", write: false, define: { __EM_LAB__: "false" } });
  return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
};
let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; console.log(`  ✓ ${what}`); };
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; console.log(`  ✓ ${what}`); };

const TR = await load("training.ts");
const t = (k, v) => (v && Object.keys(v).length ? `${k}${JSON.stringify(v)}` : k);

// ── 1 · the engine's logic ───────────────────────────────────────────────────
console.log("\n1 · the engine: pointers, words, steps, progress, the panel");
{
  eq(TR.parsePointer("palette:US"), { family: "palette", arg: "US", raw: "palette:US" }, "palette:US — a node type of the «Add» menu");
  eq(TR.parsePointer("palette:connettore:is_after"), { family: "connettore", arg: "is_after", raw: "palette:connettore:is_after" }, "palette:connettore:is_after — a connector, its own family");
  eq(TR.parsePointer("corsia:II secolo d.C.")?.arg, "II secolo d.C.", "corsia:<epoch> keeps the epoch's name with its blanks and dots");
  eq(TR.parsePointer("nodo:-SU03")?.family, "nodo", "nodo:<name> (a negative unit's name too)");
  eq(TR.parsePointer("menu:help")?.family, "menu", "menu:<voce>");
  eq([TR.parsePointer("bottone:x"), TR.parsePointer("palette:"), TR.parsePointer("")], [null, null, null], "an unknown family or an empty name is no pointer");
  eq(Object.keys(TR.MENU_POINTERS), ["file", "edit", "window", "help"], "menu:file|edit|window|help are the four menus of the top bar");

  eq([TR.txt({ it: "Ciao", en: "Hello" }, "it"), TR.txt({ it: "Ciao", en: "Hello" }, "en"), TR.txt({ it: "Solo" }, "en"), TR.txt("x", "en"), TR.txt(undefined, "it")],
     ["Ciao", "Hello", "Solo", "x", ""], "the lesson's text in the page's language, the other one when only that is written");
  eq([TR.lessonLang("it"), TR.lessonLang("en"), TR.lessonLang("de")], ["it", "en", "en"], "Italian for an Italian page, English for every other");

  const step = {
    tipo: "gesto", testo: { it: "Collega SU020 a SU019", en: "Connect SU020 to SU019" },
    verifica: [{ arco: { tipo: "is_after", da: "SU020", a: "SU019" } }, { arco_assente: { tipo: "is_after", da: "SU019", a: "SU020" } }],
    correggi: { arco_assente: { it: "La freccia parte da SU020.", en: "The arrow starts at SU020." } },
  };
  const notYet = [{ kind: "arco", ok: false, facts: { missing: [] } }, { kind: "arco_assente", ok: true, facts: {} }];
  const reversed = [{ kind: "arco", ok: false, facts: { reversed: true } }, { kind: "arco_assente", ok: false, facts: { reversed: true } }];
  const held = [{ kind: "arco", ok: true, facts: {} }, { kind: "arco_assente", ok: true, facts: {} }];
  eq(TR.feedback(step, notYet, "it", t, "gesture"), { ok: false, lines: [] }, "a gesture not done yet: waited for in silence");
  eq(TR.feedback(step, reversed, "it", t, "gesture").lines.map((l) => [l.kind, l.text]),
     [["arco_assente", "La freccia parte da SU020."]],
     "a WRONG act (the arrow reversed) is said at once, ONE sentence (MICRO-PT70): the lesson's own words, the default of the other condition on the same units is not said");
  eq(TR.feedback({ ...step, correggi: {} }, reversed, "it", t, "gesture").lines.map((l) => [l.kind, l.text]),
     [["arco", "training.fix.arcoReversed{\"da\":\"SU020\",\"a\":\"SU019\",\"tipo\":\"is_after\"}"], ["arco_assente", "training.fix.arcoAssente{\"da\":\"SU019\",\"a\":\"SU020\",\"tipo\":\"is_after\"}"]],
     "…a lesson that wrote nothing: the defaults of every wrong act");
  eq(TR.feedback(step, reversed, "en", t, "gesture").lines[0].text, "The arrow starts at SU020.", "…in the page's language");
  {
    // L03 step 2 (MICRO-PT70, «L03, una sola frase»): SU102 «Has same time» SU100
    const l03 = { tipo: "rappresenta", testo: "x",
      verifica: [{ arco: { tipo: "is_after", da: "SU102", a: "SU100" } }, { arco_assente: { tipo: "has_same_time", da: "SU102", a: "SU100" } }],
      correggi: { arco_assente: { it: "Chi si appoggia viene dopo: SU100 c'era già." } } };
    eq(TR.feedback(l03, [{ kind: "arco", ok: false, facts: { between: ["has_same_time"] } }, { kind: "arco_assente", ok: false, facts: {} }], "it", t, "handin").lines.map((l) => l.text),
       ["Chi si appoggia viene dopo: SU100 c'era già."], "L03 step 2, «Has same time» instead of the sequence: one error, one sentence (the lesson's arco_assente)");
    eq(TR.feedback(l03, [{ kind: "arco", ok: false, facts: { missing: [] } }, { kind: "arco_assente", ok: true, facts: {} }], "it", t, "handin").lines.map((l) => l.kind), ["arco"],
       "…nothing drawn: the default of arco is still said (the lesson spoke of no error)");
    const empty = { tipo: "rappresenta", testo: "x",
      verifica: [{ nodo: { tipo: "US", nome: "SU050" } }, { arco: { tipo: "is_after", da: "SU001", a: "SU050" } }],
      correggi: { arco: { it: "Chi poggia viene dopo." } } };
    eq(TR.feedback(empty, [{ kind: "nodo", ok: false, facts: {} }, { kind: "arco", ok: false, facts: {} }], "it", t, "handin").lines.map((l) => l.kind), ["nodo", "arco"],
       "…conditions on OTHER units keep their own sentences (L02's empty hand-in)");
    eq(TR.unitsOf({ arco: { tipo: "is_after", da: "B", a: "A" } }) === TR.unitsOf({ arco_assente: { tipo: "has_same_time", da: "A", a: "B" } }), true,
       "the units of a condition are read in either direction");
  }
  eq(TR.feedback(step, held, "it", t, "gesture"), { ok: true, lines: [{ kind: null, ok: true, text: "training.bravoDefault" }] },
     "every condition holds: the «bravo» (the default when the lesson has none)");
  eq(TR.feedback({ ...step, bravo: { it: "Si legge SU020 è dopo SU019." } }, held, "it", t, "gesture").lines[0].text, "Si legge SU020 è dopo SU019.", "…the lesson's «bravo» when it has one");
  eq(TR.feedback({ ...step, tipo: "rappresenta" }, notYet, "it", t, "handin").lines.map((l) => l.kind), ["arco"],
     "at a «Hand in» every false condition is said, the missing one too");
  eq(TR.wrongAct({ kind: "nodo", ok: false, facts: { type: ["USV"] } }) && TR.wrongAct({ kind: "in_epoca", ok: false, facts: { born_in: ["II secolo d.C."] } })
     && !TR.wrongAct({ kind: "nodo", ok: false, facts: { missing: ["SU001"] } }) && !TR.wrongAct({ kind: "in_epoca", ok: false, facts: { born_in: null } }), true,
     "wrong acts: another type, another lane, the reversed arrow, a relation that must not be; a unit not yet drawn is not one");
  const twice = { tipo: "rappresenta", testo: "x", verifica: [{ nodo: { tipo: "US", nome: "A" } }, { nodo: { tipo: "US", nome: "B" } }],
                  correggi: { nodo: { it: "Mancano le unità." } } };
  eq(TR.feedback(twice, [{ kind: "nodo", ok: false, facts: {} }, { kind: "nodo", ok: false, facts: {} }], "it", t, "handin").lines.length, 1,
     "two false conditions of the same kind with one text of the lesson: said once");
  eq(TR.defaultFix({ kind: "in_epoca", ok: false, facts: { born_in: ["II secolo d.C."] } }, { in_epoca: { nodo: "SU020", epoca: "XX secolo" } }, t),
     "training.fix.inEpocaElsewhere{\"nodo\":\"SU020\",\"epoca\":\"XX secolo\",\"found\":\"II secolo d.C.\"}", "the default words name what the graph holds (born in another lane)");
  eq(TR.defaultFix({ kind: "selezione", ok: false, facts: {} }, { selezione: "SU020" }, t), "training.fix.selezione", "…and never the answer of a question");
  eq(TR.asksOnChange({ tipo: "gesto" }) && !TR.asksOnChange({ tipo: "rappresenta" }) && !TR.asksOnChange({ tipo: "domanda" }), true,
     "a gesture asks at every change; a representation and a question at «Hand in»");

  // MICRO-PT95 · a sealed step (format 2): the words the bridge opened, the
  // author's «aiuto» for what is missing, never the defaults that name the answer
  {
    const sealed = { tipo: "rappresenta", sigillato: 2, testo: { it: "SU001 poggia su SU050." },
      aiuto: { it: "Chi poggia viene dopo.", en: "What rests on top comes after." },
      verifica: [{ nodo: { impronte: ["a"] } }, { arco: { impronte: ["b"], varianti: [{ impronta: "c", testo: "…" }] } }], bravo_chiuso: "…" };
    ok(TR.isSealed(sealed) && !TR.isSealed(step), "isSealed: a step of format 2 says so (sigillato)");
    const reversedS = [{ kind: "nodo", ok: true, facts: {} }, { kind: "arco", ok: false, facts: { variant: "arco" }, text: { it: "La freccia parte da SU001.", en: "The arrow starts at SU001." } }];
    eq(TR.feedback(sealed, reversedS, "it", t, "handin").lines.map((l) => [l.kind, l.text]), [["arco", "La freccia parte da SU001."]],
       "sealed · the reversed arrow: the author's correction the bridge opened, in the page's language");
    eq(TR.feedback(sealed, [{ kind: "nodo", ok: false, facts: { missing: true } }, { kind: "arco", ok: false, facts: { missing: true } }], "en", t, "handin").lines.map((l) => l.text),
       ["What rests on top comes after."], "sealed · what is simply missing: the author's «aiuto», once");
    eq(TR.feedback({ ...sealed, aiuto: undefined }, [{ kind: "nodo", ok: false, facts: { missing: true } }], "it", t, "handin").lines.map((l) => l.text),
       ["training.aiutoDefault"], "…no «aiuto» written: EMStudio's own generic sentence");
    eq(TR.feedback(sealed, [{ kind: "nodo", ok: true, facts: {} }, { kind: "arco", ok: false, facts: { variant: "coppia" } }], "it", t, "handin").lines.map((l) => l.text),
       ["Chi poggia viene dopo."], "…a wrong act the author wrote nothing for: the lesson's «aiuto», never defaultFix (it names the answer) — MICRO-PT105: no more «The graph reads something else here»");
    // MICRO-PT105 · what was drawn is said back with the menus' words, then the help
    const lab = (x) => ({ has_same_time: "Contemporaneo a", abuts: "Si appoggia a" }[x] ?? x);
    const drawnS = [{ kind: "nodo", ok: true, facts: {} }, { kind: "arco", ok: false, facts: { variant: "coppia", drawn: [{ type: "has_same_time", da: "SU102", a: "SU100" }] } }];
    eq(TR.feedback(sealed, drawnS, "it", t, "handin", null, lab).lines.map((l) => [l.text, !!l.drawn]),
       [['pt105.drawn{"what":"SU102 — Contemporaneo a — SU100"}', true], ["Chi poggia viene dopo.", false]],
       "MICRO-PT105 · sealed · «You drew: SU102 — Has same time — SU100» with the menu's words, then the «aiuto»");
    eq(TR.feedback(step, [{ kind: "arco", ok: false, facts: { reversed: true, drawn: [{ type: "is_after", da: "SU019", a: "SU020" }] } }, { kind: "arco_assente", ok: false, facts: { reversed: true, drawn: [{ type: "is_after", da: "SU019", a: "SU020" }] } }], "it", t, "gesture", null, lab).lines.map((l) => l.text),
       ['pt105.drawn{"what":"SU019 — is_after — SU020"}', "La freccia parte da SU020."], "…in clear too: what was drawn, once, then the lesson's correction");
    const l03 = { tipo: "rappresenta", sigillato: 2, testo: "x", verifica: [{ arco: { impronte: ["a"] } }, { arco_assente: { impronte: ["b"] } }] };
    eq(TR.feedback(l03, [{ kind: "arco", ok: false, facts: { variant: "coppia" } }, { kind: "arco_assente", ok: false, facts: { present: true }, text: { it: "Chi si appoggia viene dopo." } }], "it", t, "handin").lines.map((l) => l.text),
       ["Chi si appoggia viene dopo."], "…L03 sealed: one error, one sentence (MICRO-PT70) — the generic one is not added to the author's");
    // MICRO-PT105 · what the step asks, how it closes, the animation
    const l03b = { tipo: "rappresenta", sigillato: 2, testo: { it: "Il muro SU102 si appoggia a SU100…" }, compito: { it: "Disegna il rapporto fra SU102 e SU100, poi consegna.", en: "Draw the relation between SU102 and SU100, then hand in." }, verifica: [{ arco: { impronte: ["a"] } }, { arco_assente: { impronte: ["b"] } }] };
    eq([TR.taskOf(l03b, "en"), TR.taskOf({ ...l03b, compito: undefined }, "it")], ["Draw the relation between SU102 and SU100, then hand in.", "Il muro SU102 si appoggia a SU100…"],
       "MICRO-PT105 · the task said big is the lesson's «compito», else its text");
    eq([TR.gesturesOf(l03b), TR.gesturesOf({ tipo: "rappresenta", verifica: [{ nodo: {} }, { arco: {} }] }), TR.gesturesOf({ tipo: "domanda", verifica: [{ selezione: "x" }] }),
        TR.gesturesOf({ tipo: "gesto", verifica: [{ nodo: {} }], indica: ["menu:file"] }), TR.gesturesOf({ tipo: "gesto", animazione: ["seleziona", "volare"], verifica: [{ nodo: {} }] })],
       [["collega"], ["crea", "collega"], ["seleziona"], ["crea", "scegli"], ["seleziona"]], "…the gestures from the KINDS of the conditions (readable in a sealed step), else the lesson's «animazione»");
    eq([TR.handInBlocked(l03b, false, 0, t), TR.handInBlocked(l03b, true, 0, t), TR.handInBlocked({ tipo: "domanda" }, true, 0, t), TR.handInBlocked({ tipo: "domanda" }, false, 1, t), TR.handInBlocked(step, false, 0, t)],
       ["pt105.handInNothing", null, "pt105.handInNoSelection", null, null], "…Hand in stays off until something is drawn (or selected), and says why");
    eq([TR.edgeTypesOf(step), TR.edgeTypesOf(l03b)], [["is_after"], []], "…the edge types a step speaks of: in clear only, none for a sealed one");
    for (const g of TR.GESTURES) {
      const svg = TR.gestureSvg(g, { fill: "#F0F0F0", border: "#9B3333", edge: "#222" }, { a: "A", b: "B", menu: "x" });
      ok(svg.startsWith("<svg") && svg.includes(`tr-anim-${g}`) && svg.includes("tr-a-hand") && !/SU\d/.test(svg) && (g === "scegli" || svg.includes("#9B3333")),
         `…the animation «${g}»: SVG, the hand, the canvas's ink, generic units (never the lesson's)`);
    }
    const q = { tipo: "domanda", sigillato: 2, testo: "?", verifica: [{ selezione: { impronte: ["s"] } }], correggi: { selezione: { it: "Sulla tela il tempo sale." } }, aiuto: { it: "Si sceglie un'unità sola." } };
    eq(TR.feedback(q, [{ kind: "selezione", ok: false, facts: { wrong: true } }], "it", t, "handin").lines.map((l) => l.text), ["Sulla tela il tempo sale."],
       "sealed question · another unit selected: correggi.selezione, in clear in the package");
    eq(TR.feedback(q, [{ kind: "selezione", ok: false, facts: { missing: true } }], "it", t, "handin").lines.map((l) => l.text), ["Si sceglie un'unità sola."],
       "…nothing selected: the «aiuto»");
    eq(TR.feedback(sealed, [{ kind: "nodo", ok: true, facts: {} }, { kind: "arco", ok: true, facts: {} }], "it", t, "handin", { it: "SU001 è dopo SU050." }).lines, [{ kind: null, ok: true, text: "SU001 è dopo SU050." }],
       "…held: the «bravo» the bridge opened with the right facts");
    eq(TR.feedback(sealed, [{ kind: "nodo", ok: true, facts: {} }, { kind: "arco", ok: true, facts: {} }], "it", t, "handin").lines[0].text, "training.bravoDefault",
       "…held, no bravo opened: the default");
    ok(TR.wrongAct({ kind: "arco", ok: false, facts: { variant: "arco" } }) && TR.wrongAct({ kind: "arco_assente", ok: false, facts: { present: true } })
       && TR.wrongAct({ kind: "selezione", ok: false, facts: { wrong: true } }) && !TR.wrongAct({ kind: "nodo", ok: false, facts: { missing: true } }),
       "wrong acts of a sealed step: a variant met, an absent edge there, another selection; a missing fact is not one");
  }

  // the run
  const pack = {
    manifest: { data: "2026-12-18" },
    percorso: { percorso: "prova", titolo: { it: "Prova", en: "Test" }, lezioni: ["L01", "L02"] },
    lezioni: [
      { id: "L01", lezione: { lezione: "L01", titolo: { it: "La tela", en: "The canvas" }, passi: [
        { tipo: "gesto", testo: { it: "Crea SU001", en: "Create SU001" }, indica: ["palette:US", "corsia:II secolo d.C."], verifica: [{ nodo: { tipo: "US", nome: "SU001" } }], bravo: { it: "SU001 nasce nel II secolo." } },
        { tipo: "rappresenta", testo: { it: "Disegna", en: "Draw" }, immagine: "immagini/x.png", verifica: [{ arco: { tipo: "is_after", da: "SU020", a: "SU019" } }] },
        { tipo: "domanda", testo: { it: "Quale è più recente?", en: "Which is more recent?" }, verifica: [{ selezione: "SU020" }] },
      ] }, partenza: null, immagini: { "immagini/x.png": "data:image/png;base64,AA==" }, soluzione: false },
      { id: "L02", lezione: { lezione: "L02", titolo: "La freccia", passi: [{ tipo: "gesto", testo: "x", verifica: [{ nodo: { nome: "A" } }] }] }, partenza: null, immagini: {}, soluzione: false },
    ],
  };
  const run = TR.newRun(pack, "test.emtraining");
  TR.startLesson(run, 0);
  eq([run.lesson, run.step, TR.currentStep(run).tipo], [0, 0, "gesto"], "a lesson starts at its first step");
  eq(TR.applyAnswer(run, [{ kind: "nodo", ok: false, facts: { missing: ["SU001"] } }], "it", t, "gesture"), "stay", "a condition false: the step stays");
  eq(TR.applyAnswer(run, [{ kind: "nodo", ok: true, facts: {} }], "it", t, "gesture"), "next", "…true: the step is passed");
  eq(run.done, [{ step: 0, text: "SU001 nasce nel II secolo." }], "…its «bravo» kept above the next step");
  eq(TR.applyAnswer(run, [{ kind: "arco", ok: false, facts: { reversed: true } }], "it", t, "handin"), "stay", "a representation handed in with the arrow reversed stays");
  eq(run.said.map((s) => s.kind), ["arco"], "…and says why");
  TR.applyAnswer(run, [{ kind: "arco", ok: true, facts: {} }], "it", t, "handin");
  eq(TR.loadProgress(), {}, "nothing written before the lesson ends");
  const when = Date.now();
  eq(TR.applyAnswer(run, [{ kind: "selezione", ok: true, facts: {} }], "it", t, "handin"), "finished", "the last step finishes the lesson");
  const prog = JSON.parse(LS.get(TR.PROGRESS_KEY));
  ok(prog.prova?.L01 && Math.abs(Date.parse(prog.prova.L01) - when) < 5000, "the progress on this computer: percorso → lesson → the date (emstudio.training.progress)");

  // the panel
  const host = document.createElement("aside");
  const hooks = { t, lang: "it", openLesson: () => {}, handIn: () => {}, restart: () => {}, close: () => {}, collapse: () => {} };
  TR.renderPanel(host, run, hooks);
  eq([...host.querySelectorAll("[data-tr-lesson]")].map((l) => l.dataset.trLesson), ["L01", "L02"], "the panel lists the path's lessons");
  ok(host.querySelector('[data-tr-lesson="L01"] [data-tr-done]')?.textContent.startsWith("✓ 20"), "…the completed one with ✓ and its date");
  ok(host.querySelector("[data-tr-finished]") && host.querySelector("[data-tr-next]"), "a finished lesson: «Lesson completed» and «Next lesson»");
  {
    // MICRO-PT116 · «Next lesson» of a lesson finished well: its own door (the host goes on without asking)
    const calls = [];
    TR.renderPanel(host, run, { ...hooks, openLesson: (i) => calls.push(["open", i]), nextLesson: (i) => calls.push(["next", i]) });
    host.querySelector("[data-tr-next]").click();
    eq(calls, [["next", 1]], "«Next lesson» goes through nextLesson (no question about the attempt), not openLesson (which asks)");
    TR.renderPanel(host, run, hooks);
  }
  eq(host.querySelectorAll("[data-tr-step-done]").length, 3, "…the three steps done, each with its words");
  const kinds = {};
  for (const [i, k] of [[0, "gesto"], [1, "rappresenta"], [2, "domanda"]]) {
    TR.startLesson(run, 0);
    run.step = i;
    TR.renderPanel(host, run, hooks);
    kinds[k] = { kind: host.querySelector("[data-tr-step]")?.dataset.trKind, handIn: !!host.querySelector("[data-tr-hand-in]"), img: !!host.querySelector("img.tr-img") };
  }
  eq(kinds, { gesto: { kind: "gesto", handIn: false, img: false }, rappresenta: { kind: "rappresenta", handIn: true, img: true }, domanda: { kind: "domanda", handIn: true, img: false } },
     "the three kinds of step: a gesture has no «Hand in» (the graph is read at every change), a representation shows its image");
  {
    // MICRO-PT107 · the figure right after the task; two gestures, ONE animation in sequence
    TR.startLesson(run, 0);
    run.step = 1;
    const two = { ...run, pack: { ...run.pack, lezioni: run.pack.lezioni.map((l, i) => i ? l : { ...l, lezione: { ...l.lezione, passi: l.lezione.passi.map((p, j) => j === 1 ? { ...p, verifica: [{ nodo: { nome: "SU020" } }, ...p.verifica] } : p) } }) } };   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
    TR.renderPanel(host, two, hooks);
    const stepBox = host.querySelector("[data-tr-step]");
    const order = [...stepBox.children].map((c) => c.matches("[data-tr-task]") ? "task" : c.matches("[data-tr-figure]") ? "figure" : c.matches("[data-tr-anim]") ? "anim" : c.matches(".tr-acts") ? "acts" : null).filter(Boolean);
    eq(order, ["task", "figure", "anim", "acts"], "MICRO-PT107 · in a step with a figure: the task, the figure right after it, the animation, Hand in — all in the step's box");
    const cells = stepBox.querySelectorAll(".tr-anim-cell");
    eq([cells.length, cells[0]?.classList.contains("tr-anim-seq"), cells[0]?.querySelectorAll("[data-tr-seq]").length, stepBox.classList.contains("tr-has-figure"), host.querySelectorAll("img.tr-img").length],
       [1, true, 2, true, 1], "…two gestures: ONE animation that shows them in sequence (two parts), smaller with the figure; the figure once, not again below");
    ok(/^1\/2 · /.test(cells[0]?.querySelector('[data-tr-seq="0"] figcaption')?.textContent ?? "") && /^2\/2 · /.test(cells[0]?.querySelector('[data-tr-seq="1"] figcaption')?.textContent ?? ""),
       "…each part says which of the two it is");
  }
  run.said = [{ kind: "arco", ok: false, text: "La freccia parte da SU020." }];
  TR.renderPanel(host, run, hooks);
  eq(host.querySelector('[data-tr-fix="arco"]')?.textContent, "La freccia parte da SU020.", "what was said is drawn under the step");
  ok(!host.querySelector("[data-tr-save]"), "no «Save my attempt…» without the hook (no trial study)");
  {
    // MICRO-PT70 · «Save my attempt…»
    let saved = 0;
    TR.renderPanel(host, run, { ...hooks, saveAttempt: () => { saved++; }, unsaved: false });
    host.querySelector("[data-tr-save]")?.click();
    eq([host.querySelector("[data-tr-save]")?.textContent, saved, !!host.querySelector("[data-tr-unsaved]")], ["training.saveAttempt", 1, false],
       "«Save my attempt…» in the panel, during a step: it calls the save; nothing said while the attempt is kept");
    TR.renderPanel(host, run, { ...hooks, saveAttempt: () => {}, unsaved: true });
    eq(host.querySelector("[data-tr-unsaved]")?.textContent, "training.attemptUnsaved", "…an attempt with changes not saved says so");
    const fin = { ...run, finished: true };
    TR.renderPanel(host, fin, { ...hooks, saveAttempt: () => {}, unsaved: true });
    ok(host.querySelector("[data-tr-finished]") && host.querySelector("[data-tr-save]"), "…and after the lesson is completed, before «Next lesson» takes it");
  }
  TR.renderPanel(host, run, hooks, true);
  ok(host.classList.contains("tr-shut") && !host.querySelector("[data-tr-lesson]"), "folded to the edge: only the head");
  const layer = document.createElement("div");
  TR.placeGlow(layer, [{ x: 10, y: 20, w: 30, h: 40, ptr: "nodo:SU020" }, { x: 0, y: 0, w: 5, h: 5, ptr: "palette:US" }]);
  eq([layer.children.length, layer.children[0].style.left, layer.children[0].dataset.trPtr], [2, "6px", "nodo:SU020"], "the glow: one box per rectangle, a little larger");
  TR.placeGlow(layer, []);
  eq(layer.children.length, 0, "…gone when no pointer is on screen");
}

// ── 3a · the wiring (static) ─────────────────────────────────────────────────
console.log("\n3a · the wiring");
{
  const main = fs.readFileSync(path.join(SRC, "main.ts"), "utf8");
  const menu = fs.readFileSync(path.join(SRC, "menu-table.ts"), "utf8");
  const feats = fs.readFileSync(path.join(SRC, "features.ts"), "utf8");
  const i18n = fs.readFileSync(path.join(SRC, "i18n.ts"), "utf8");
  const bridge = fs.readFileSync(path.join(ROOT, "tools/em_bridge.py"), "utf8");
  ok(/cmd\("openTraining", "training\.menu", "btn-open-training", \{ title: "training\.menuTitle" \}\)/.test(menu), "Help ▸ «Open a training path…» is a row of the commands' table");
  ok(!/"training"/.test(feats), "public, no entry of the register (neither Palimpsest nor Landscape: no embargo)");
  for (const k of ["training.menu", "training.handIn", "training.fix.arcoReversed", "training.bridgeDown", "training.origin",
                   "training.saveAttempt", "training.attemptUnsavedAsk", "training.attemptDiscard", "training.attemptSaved", "training.attemptFileWord"]) {
    ok((i18n.match(new RegExp(`"${k.replace(/\./g, "\\.")}":`, "g")) ?? []).length === 2, `${k}: EN + IT`);
  }
  ok(/if \(!fromRoom && !trainingOpening\) addRecent/.test(main), "a lesson's starting graph is not a recent");
  ok(/slotsOf\(null\)\.filter\(\(sl\) => !isUntouchedSeed\(sl\) && !trainingSlots\.has\(sl\.id\)\)/.test(main), "the trial study is not in the kept session");
  // MICRO-PT70 · the three commands that clear the trial study ask first when the attempt is not kept
  ok(/openLesson: \(i\) => \{ void trainingLeaveAsking\(\)/.test(main) && /restart: \(\) => \{ void trainingLeaveAsking\(\)/.test(main)
     && /close: \(\) => \{ void trainingLeaveAsking\(\)/.test(main), "«close», «start again», another lesson: an attempt not saved is said and its save offered");
  ok(/if \(!\(await trainingLeaveAsking\(\)\)\) return;\s+\/\/ MICRO-PT70[^\n]*\n[\s\S]{0,600}?\n\s+startTrainingRun\(j, source\);/.test(main), "…another path too (MICRO-PT95: the remembered path of PT92 now sits between)");
  ok(/function trainingUnsaved\(\): boolean \{\s+return !!trainingStore\(\)\?\.dirty;/.test(main), "an attempt not kept = the trial study's own dirty (the starting graph is not an attempt to save)");
  ok(/b\.dataset\.edge = et;/.test(main), "the edge menu's buttons carry their edge (palette:connettore:<edge>)");
  ok(/POST_ROUTES\["\/training\/open"\] = _training_route/.test(bridge) && /POST_ROUTES\["\/training\/check"\] = _training_route/.test(bridge), "the bridge's routes");
  const lv = Number(/^BRIDGE_LEVEL = (\d+)/m.exec(bridge)?.[1]), want = Number(/const BRIDGE_LEVEL_WANTED = (\d+)/.exec(main)?.[1]);
  ok(lv >= 107 && lv === want, `bridge level ${lv} (≥ 107, MICRO-PT95: format 2 and the catalogue's sha256), the editor wants it`);
  const emPy = fs.readFileSync(path.join(ROOT, "tools/em_py.py"), "utf8");
  eq(Number(/^LEVEL = (\d+)/m.exec(emPy)?.[1]), lv, "em_py follows the bridge's level");
  ok(/TR\.isSealed\(step\) \? \{ sale: String\(run\.pack\.manifest\.sale \?\? ""\), bravo: step\.bravo_chiuso \?\? null \}/.test(main),
     "MICRO-PT95 · a sealed step sends the package's salt and its sealed «bravo» to /training/check");
  ok(/TR\.applyAnswer\(run, j\.results, trainingLang\(\), t, at, j\.bravo, edgeLabel, trainingNow\(\)\)/.test(main), "…and says the «bravo» the bridge opened (MICRO-PT105: what was drawn in the menus' words)");
  // MICRO-PT110 · the entry carries its id too (the node opens it from its store), through the one door
  ok(/j\.code === "sha256_mismatch"/.test(main) && /void loadTrainingPackage\(\{ url, \.\.\.\(e \? \{ id: e\.id \} : \{\}\), \.\.\.\(sha256 \? \{ sha256 \} : \{\}\) \}, src\);/.test(main),
     "…a download from the catalogue carries its sha256, a mismatch is said in the page's words");
  ok(!/"training\.fix\.sealedWrong"/.test(i18n), "MICRO-PT105 · «The graph reads something else here» is gone");
  {
    // MICRO-PT107 · the retouches after PT105
    const css = fs.readFileSync(path.join(SRC, "style.css"), "utf8");
    ok(/renderFacetEmpty\(emptyHost, f && f\.empty && !lessonHere && /.test(main) && /const lessonHere = !!trainingRun && trainingFront\(\);/.test(main),
       "MICRO-PT107 · during a lesson the «… still empty · Create the first unit» box is not shown: one invitation at a time");
    ok(/if \(trainingRun && trainingFront\(\)\) hint\.classList\.add\("hidden"\);/.test(main), "…nor the empty canvas's «Nothing yet in this projection · First unit» that took its place");
    ok(/const name = TR\.txt\(lesson\.lezione\.titolo, trainingLang\(\)\) \|\| lesson\.id;/.test(main) && !/const name = `\$\{lesson\.id\} · /.test(main),
       "MICRO-PT107 · the trial study is named by the lesson's title alone: the lesson's code is not shown (head, status bar, Outliner)");
    ok(/body\.training-on #ns-who-chip[^{]*\{ border-style: solid; border-color: var\(--border-strong\); \}/.test(css), "MICRO-PT107 · «Who signs?» stays neutral while a lesson is open");
    ok((i18n.match(/"l\.filterShowingEdge":/g) ?? []).length >= 2 && /toast\(t\("l\.filterShowingEdge", \{ label: leafLabel\(leaf\) \}\)\)/.test(main),
       "MICRO-PT107 · «Show» on a hidden connector says «the new connector was hidden», EN + IT");
    ok(/const rs = trainingRelationsSig\(st\);[\s\S]{0,400}matrixViewSig = "";\s+matrixViewMaybeStale\(\);/.test(main),
       "MICRO-PT107 · in the trial study a relation drawn or taken away recomposes the Matrix (the drawing tells the truth)");
    ok(/trainingSpaceKey = key;[\s\S]{0,300}trainingFitAt = now \+ 150;/.test(main), "MICRO-PT107 · …and the drawing is framed in the step's space once it is arranged");
  }
  for (const k of ["pt105.drawn", "pt105.handInNothing", "pt105.handInNoSelection", "pt105.closesSelf", "pt105.closesHandIn", "pt105.hiddenStep", "pt105.hiddenSealed", "pt105.edgeHidden", "pt105.show", "training.aiutoDefault", "pt95.trw.unreachable", "pt95.trw.downloadOff", "pt95.shaMismatch"]) {
    ok((i18n.match(new RegExp(`"${k.replace(/\./g, "\\.")}":`, "g")) ?? []).length === 2, `${k}: EN + IT`);
  }
}

// ── 2 · 3b · the bridge on s3Dgraphy ─────────────────────────────────────────
const S3D = process.env.S3D ?? path.resolve(ROOT, "../s3Dgraphy");
const PY = path.join(S3D, ".venv/bin/python");
if (!fs.existsSync(PY)) {
  part("venv", "2–3b · the bridge on s3Dgraphy");
} else {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "training-"));
  const helper = path.join(dir, "helper.py");
  fs.writeFileSync(helper, String.raw`
import sys, json, io, zipfile
sys.path[:0] = [sys.argv[1], sys.argv[2]]
import em_training as T
import yaml
L01 = '''lezione: L01-tela
titolo: { it: "La tela: il tempo sale", en: "The canvas: time goes up" }
passi:
  - tipo: gesto
    testo:
      it: "Crea la fondazione SU001 nella corsia del II secolo."
      en: "Create the foundation SU001 in the 2nd-century lane."
    indica: [palette:US, corsia:II secolo d.C.]
    verifica: [{ nodo: { tipo: US, nome: SU001 } }, { in_epoca: { nodo: SU001, epoca: II secolo d.C. } }]
    bravo: { it: "SU001 nasce nel II secolo.", en: "SU001 is born in the 2nd century." }
  - tipo: domanda   # a comment
    testo: { it: "Quale è più recente? Selezionala.", en: "Which is more recent? Select it." }
    verifica: [{ selezione: SU020 }]
    correggi:
      selezione: { it: "Sta più in alto: sulla tela il tempo sale.", en: "It sits higher." }
'''
PERC = 'percorso: prova\ntitolo: { it: "Prova", en: "Test" }\nem: "1.6"\nlezioni: [L01-tela]\n'
def zipped(files):
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w") as z:
        for k, v in files.items(): z.writestr(k, v)
    return b.getvalue()
out = {}
out["same_yaml"] = T.MiniYaml(L01).load() == yaml.safe_load(L01) and T.MiniYaml(PERC).load() == yaml.safe_load(PERC)
start = {"header": {"format": "em.json", "version": "1.1"}, "graph": {"graph_id": "g", "name": "L01", "nodes": [], "edges": []}}
pk = T.read_package(zipped({"manifest.json": json.dumps({"formato": "emtraining", "em": "1.6", "data": "2026-12-18"}),
    "percorso.yaml": PERC, "lezioni/L01-tela/lezione.yaml": L01, "lezioni/L01-tela/partenza.em.json": json.dumps(start),
    "lezioni/L01-tela/immagini/a.png": b"\x89PNG\r\n", "lezioni/L01-tela/soluzione.em.json": "{}"}))
out["pack"] = {"percorso": pk["percorso"]["percorso"], "lessons": [l["id"] for l in pk["lezioni"]], "steps": len(pk["lezioni"][0]["lezione"]["passi"]),
    "partenza": pk["lezioni"][0]["partenza"]["graph"]["name"], "images": list(pk["lezioni"][0]["immagini"]),
    "img_url": pk["lezioni"][0]["immagini"]["immagini/a.png"][:22], "soluzione": pk["lezioni"][0]["soluzione"], "manifest": pk["manifest"].get("data"),
    "indica": pk["lezioni"][0]["lezione"]["passi"][0]["indica"]}
# a package zipped with its folder
pk2 = T.read_package(zipped({"prova/percorso.yaml": PERC, "prova/lezioni/L01-tela/lezione.yaml": L01}))
out["folder"] = [l["id"] for l in pk2["lezioni"]]
def refused(files):
    try: T.read_package(zipped(files)); return None
    except T.PackageError as e: return str(e)
out["bad_cond"] = refused({"percorso.yaml": PERC, "lezioni/L01-tela/lezione.yaml": L01.replace("selezione: SU020", "vicino: SU020")})
out["bad_kind"] = refused({"percorso.yaml": PERC, "lezioni/L01-tela/lezione.yaml": L01.replace("tipo: domanda", "tipo: quiz")})
out["no_lesson"] = refused({"percorso.yaml": PERC})
out["not_zip"] = None
try: T.read_package(b"hello")
except T.PackageError as e: out["not_zip"] = str(e)
out["escape"] = refused({"percorso.yaml": PERC, "../x": "1"})
# the seven conditions on a graph that holds each of them
def ep(i, n, a, b): return {"id": i, "node_type": "EpochNode", "name": n, "data": {"start_time": a, "end_time": b}}
def us(i, n, t="US"): return {"id": i, "node_type": t, "name": n, "data": {}}
def e(t, s, d): return {"id": f"{s}-{t}-{d}", "edge_type": t, "source": s, "target": d}
nodes = [ep("e1", "II secolo d.C.", 100, 199), ep("e2", "Post-antichità", 200, 1800), ep("e3", "XX secolo", 1900, 2000),
         us("u1", "SU001"), us("u19", "SU019"), us("u20", "SU020"), us("u50", "SU050"), us("u100", "SU100"), us("u101", "SU101"), us("br", "BR1", "BR"),
         {"id": "p1", "node_type": "property", "name": "material", "data": {}}, {"id": "c1", "node_type": "combiner", "name": "C.01", "data": {}},
         {"id": "x1", "node_type": "extractor", "name": "D.01.01", "data": {}}, {"id": "d1", "node_type": "document", "name": "D.01", "data": {}}]
edges = [e("has_first_epoch", "u1", "e1"), e("has_first_epoch", "u50", "e1"), e("has_first_epoch", "u19", "e2"), e("has_first_epoch", "u20", "e3"),
         e("has_first_epoch", "u100", "e1"), e("has_first_epoch", "u101", "e1"), e("has_first_epoch", "br", "e2"),
         e("is_after", "u20", "u19"), e("is_before", "u1", "u19"), e("is_after", "u1", "u50"), e("has_same_time", "u101", "u100"), e("is_after", "br", "u50"),
         e("has_property", "u1", "p1"), e("has_data_provenance", "p1", "c1"), e("combines", "c1", "x1"), e("extracted_from", "x1", "d1")]
doc = {"header": {"format": "em.json", "version": "1.1"}, "graph": {"graph_id": "g", "name": "t", "nodes": nodes, "edges": edges}}
C = json.loads(sys.argv[3])
r = T.check(doc, C, ["u20"])
out["seven"] = [[x["kind"], x["ok"], x["facts"]] for x in r["results"]]
# MICRO-PT95 · format 2: one step sealed by the same functions the packer calls
SALT = "0123456789abcdef0123456789abcdef"
step = {"tipo": "rappresenta", "testo": {"it": "SU001 poggia su SU050", "en": "SU001 rests on SU050"},
        "verifica": [{"nodo": {"tipo": "US", "nome": "SU050"}}, {"in_epoca": {"nodo": "SU050", "epoca": "II secolo d.C."}},
                     {"arco": {"tipo": "is_after", "da": "SU001", "a": "SU050"}}, {"arco_assente": {"tipo": "is_after", "da": "SU050", "a": "SU001"}}],
        "bravo": {"it": "SU001 è dopo SU050.", "en": "SU001 is after SU050."},
        "correggi": {"arco": {"it": "Chi poggia viene dopo.", "en": "What rests on top comes after."},
                     "in_epoca": {"it": "Nella corsia del II secolo.", "en": "In the 2nd-century lane."},
                     "arco_assente": {"it": "La freccia parte da chi poggia.", "en": "The arrow starts at what rests on top."}},
        "aiuto": {"it": "Ogni unità è un nodo.", "en": "Every unit is a node."}}
sealed = T.seal_step(step, SALT)
txt = json.dumps({k: v for k, v in sealed.items() if k not in ("testo", "aiuto")}, ensure_ascii=False)   # the step's text stays in clear
f2 = {"no_fact_in_clear": all(x not in txt for x in ("is_after", "SU050", "II secolo", "Chi poggia", "SU001 è dopo")) and "SU050" in json.dumps(step),
      "kinds": [next(iter(c)) for c in sealed["verifica"]], "aiuto": sealed.get("aiuto"), "sigillato": sealed.get("sigillato")}
f2["canon"] = [T.condition_facts({"arco": {"tipo": "is_before", "da": "SU050", "a": "SU001"}})["facts"] == T.condition_facts({"arco": {"tipo": "is_after", "da": "SU001", "a": "SU050"}})["facts"],
               T.condition_facts({"arco": {"tipo": "has_same_time", "da": "B", "a": "A"}})["facts"] == T.condition_facts({"arco": {"tipo": "has_same_time", "da": "A", "a": "B"}})["facts"]]
def run(d, sel=None):
    r = T.check_sealed(d, sealed["verifica"], sel or [], SALT, sealed.get("bravo_chiuso"))
    return [[x["kind"], x["ok"], x["facts"], (x.get("text") or {}).get("it")] for x in r["results"]], r["all"], (r.get("bravo") or {}).get("it")
good = json.loads(json.dumps(doc))   # SU001 is_after SU050 in the 2nd century: the doc above holds it
f2["good"] = run(good)
rev = json.loads(json.dumps(doc)); rev["graph"]["edges"] = [x for x in rev["graph"]["edges"] if x["id"] != "u1-is_after-u50"] + [e("is_after", "u50", "u1")]
f2["reversed"] = run(rev)
lane = json.loads(json.dumps(doc)); [x.__setitem__("target", "e3") for x in lane["graph"]["edges"] if x["id"] == "u50-has_first_epoch-e1"]
f2["lane"] = run(lane)
empty = {"header": doc["header"], "graph": {"graph_id": "g", "name": "t", "nodes": [n for n in nodes if n["node_type"] == "EpochNode"], "edges": []}}
f2["empty"] = run(empty)
f2["before"] = run(json.loads(json.dumps(doc).replace('"is_after", "source": "u1", "target": "u50"', '"is_before", "source": "u50", "target": "u1"')))
f2["wrong_salt"] = T.check_sealed(good, sealed["verifica"], [], "another salt")["all"]
f2["sha_ok"] = T.check_sha256(b"abc", __import__("hashlib").sha256(b"abc").hexdigest()) is None
try: T.check_sha256(b"abc", "0" * 64, "http://x/p.emtraining"); f2["sha_bad"] = None
except T.ShaMismatch as ex: f2["sha_bad"] = [str(ex), ex.got[:8]]
man2 = {"formato": "emtraining", "versione_formato": 2, "sale": SALT, "data": "2026-12-22"}
les2 = {"lezione": "L02-freccia", "titolo": {"it": "x", "en": "x"}, "passi": [sealed]}
pk = T.read_package(zipped({"manifest.json": json.dumps(man2), "percorso.yaml": PERC.replace("L01-tela", "L02-freccia"),
     "lezioni/L02-freccia/lezione.json": json.dumps(les2), "lezioni/L02-freccia/partenza.em.json": json.dumps(start)}))
f2["read"] = [pk["formato"], pk["manifest"]["sale"], pk["lezioni"][0]["soluzione"], pk["lezioni"][0]["lezione"]["passi"][0]["sigillato"]]
f2["v3"] = refused({"manifest.json": json.dumps({**man2, "versione_formato": 3}), "percorso.yaml": PERC, "lezioni/L01-tela/lezione.yaml": L01})
f2["nosalt"] = refused({"manifest.json": json.dumps({**man2, "sale": ""}), "percorso.yaml": PERC, "lezioni/L01-tela/lezione.yaml": L01})
out["f2"] = f2
out["f2_zip"] = __import__("base64").b64encode(zipped({"manifest.json": json.dumps(man2), "percorso.yaml": PERC.replace("L01-tela", "L02-freccia"),
     "lezioni/L02-freccia/lezione.json": json.dumps(les2), "lezioni/L02-freccia/partenza.em.json": json.dumps(start)})).decode()
out["f2_step"] = sealed
out["f2_good"] = good
print(json.dumps(out, ensure_ascii=False))
`);
  const CASES = [
    [{ nodo: { tipo: "US", nome: "SU001" } }, true, "nodo: SU001 is a US"],
    [{ nodo: { tipo: "USV", nome: "SU001" } }, false, "nodo: …not a USV (the type it has is said)"],
    [{ nodo: { tipo: "US", nome: "SU999" } }, false, "nodo: a unit not drawn"],
    [{ arco: { tipo: "is_after", da: "SU020", a: "SU019" } }, true, "arco: SU020 is after SU019 (written is_after)"],
    [{ arco: { tipo: "is_after", da: "SU019", a: "SU001" } }, true, "arco: SU019 is after SU001 — written «SU001 is_before SU019», read canonically"],
    [{ arco: { tipo: "is_after", da: "SU019", a: "SU020" } }, false, "arco: the arrow asked the other way round (reversed said)"],
    [{ arco: { tipo: "is_before", da: "SU019", a: "SU020" } }, true, "arco: a lesson that asks is_before reads the same edge"],
    [{ arco: { tipo: "has_same_time", da: "SU100", a: "SU101" } }, true, "arco: has_same_time is symmetric (written SU101 → SU100)"],
    [{ arco_assente: { tipo: "is_after", da: "SU019", a: "SU020" } }, true, "arco_assente: no arrow from SU019 to SU020"],
    [{ arco_assente: { tipo: "is_after", da: "SU020", a: "SU019" } }, false, "arco_assente: …there is one from SU020 to SU019"],
    [{ in_epoca: { nodo: "SU020", epoca: "XX secolo" } }, true, "in_epoca: SU020 is born in the XX century"],
    [{ in_epoca: { nodo: "SU020", epoca: "II secolo d.C." } }, false, "in_epoca: …not in the 2nd (where it is born is said)"],
    [{ vive_in: { nodo: "SU001", epoche: ["II secolo d.C.", "Post-antichità", "XX secolo"] } }, true, "vive_in: a real unit with no continuity lives on (unit_life)"],
    [{ vive_in: { nodo: "SU050", epoche: ["XX secolo"] } }, false, "vive_in: SU050, closed by its continuity in the Post-antiquity, is not in the XX century"],
    [{ vive_in: { nodo: "SU050", epoche: ["II secolo d.C.", "Post-antichità"] } }, true, "vive_in: …it is in the 2nd century and in the Post-antiquity"],
    [{ catena: { nodo: "SU001", proprieta: "material", documento: "D.01" } }, true, "catena: material of SU001 → combiner → extractor → D.01"],
    [{ catena: { nodo: "SU020", proprieta: "material" } }, false, "catena: SU020 has no property material"],
    [{ selezione: "SU020" }, true, "selezione: SU020 is the node selected"],
    [{ selezione: "SU001" }, false, "selezione: …SU001 is not"],
  ];
  const r = spawnSync(PY, [helper, path.join(ROOT, "tools"), path.join(S3D, "src"), JSON.stringify(CASES.map((c) => c[0]))], { encoding: "utf8" });
  if (r.status !== 0) { console.error(r.stderr); process.exit(1); }
  const out = JSON.parse(r.stdout.trim().split("\n").pop());
  console.log("\n2 · the bridge's half on s3Dgraphy");
  ok(out.same_yaml, "the bridge's own YAML reader gives what PyYAML gives (the lessons' YAML)");
  eq(out.pack, { percorso: "prova", lessons: ["L01-tela"], steps: 2, partenza: "L01", images: ["immagini/a.png"], img_url: "data:image/png;base64,",
                 soluzione: true, manifest: "2026-12-18", indica: ["palette:US", "corsia:II secolo d.C."] },
     "the package read: the percorso, its lessons, the starting graph, the images as data URLs, the solution's presence, the manifest");
  eq(out.folder, ["L01-tela"], "a package zipped with its folder is read the same");
  ok(/vicino/.test(out.bad_cond ?? "") && /quiz/.test(out.bad_kind ?? "") && /L01-tela/.test(out.no_lesson ?? "") && /zip/.test(out.not_zip ?? "") && /leaves/.test(out.escape ?? ""),
     "refused with the reason: an unknown condition, an unknown kind of step, a lesson missing, not a zip, a name that leaves the package");
  CASES.forEach((c, i) => eq(out.seven[i][1], c[1], `${c[1] ? "TRUE " : "FALSE"} · ${c[2]}`));
  const noDrawn = (f) => { const { drawn: _d, ...rest } = f ?? {}; return rest; };
  eq(noDrawn(out.seven[5][2]), { reversed: true }, "the reversed arrow is said as a fact, for the «correggi»");
  ok(Array.isArray(out.seven[5][2].drawn) && out.seven[5][2].drawn.length > 0 && out.seven[5][2].drawn.every((d) => d.type && d.da && d.a),
     "MICRO-PT105 · …and the edges as drawn between the two units (type, from, to): what the panel says back");
  eq(out.seven[11][2], { born_in: ["XX secolo"] }, "the lane it is born in, for the «correggi»");

  // MICRO-PT95 · format 2
  console.log("\n2b · format 2: fingerprints, the canonical form, the sealed texts");
  const f2 = out.f2;
  ok(f2.no_fact_in_clear, "a sealed step carries no fact in clear beside its text: no edge type, no unit, no lane, no bravo, no correggi");
  eq([f2.kinds, f2.sigillato, f2.aiuto?.it], [["nodo", "in_epoca", "arco", "arco_assente"], 2, "Ogni unità è un nodo."],
     "…the kind of each condition stays readable; the «aiuto» stays in clear");
  eq(f2.canon, [true, true], "the canonical form of s3Dgraphy: is_before is is_after with the ends swapped, has_same_time holds both ways");
  eq(f2.good, [[[ "nodo", true, {}, null ], [ "in_epoca", true, {}, null ], [ "arco", true, {}, null ], [ "arco_assente", true, {}, null ]], true, "SU001 è dopo SU050."],
     "the right graph: every condition true, the «bravo» opened by the right facts");
  eq(f2.before, f2.good, "…the same graph written with is_before: the same facts, the same answer");
  eq(f2.reversed[0].filter((x) => !x[1]).map((x) => [x[0], noDrawn(x[2]), x[3]]),
     [["arco", { variant: "arco" }, "Chi poggia viene dopo."], ["arco_assente", { present: true }, "La freccia parte da chi poggia."]],
     "the reversed arrow: the author's corrections, opened by the reversed fact");
  eq(f2.lane[0].filter((x) => !x[1]).map((x) => [x[0], x[2], x[3]]), [["in_epoca", { variant: "unita" }, "Nella corsia del II secolo."]],
     "the unit in another lane: its correction, opened by the unit's presence");
  eq([f2.empty[1], f2.empty[0].filter((x) => !x[1]).every((x) => x[2].missing === true && x[3] === null)], [false, true],
     "nothing drawn: every positive condition «missing», no text opened (the page says the «aiuto»)");
  eq(f2.wrong_salt, false, "another salt: nothing matches");
  ok(f2.sha_ok && /not the one the catalogue names/.test(f2.sha_bad?.[0] ?? "") && f2.sha_bad?.[1] === "ba7816bf", "the sha256 of a download: the right one passes, a wrong one is refused with both");
  eq(f2.read, [2, "0123456789abcdef0123456789abcdef", false, 2], "a package of format 2 read: its format, its salt, no solution, the sealed step");
  ok(/format 3/.test(f2.v3 ?? "") && /sale/.test(f2.nosalt ?? ""), "refused with the reason: a format this EMStudio does not know, a format 2 without its salt");

  // MICRO-PT105 · a temporal condition holds with a relation that IMPLIES it
  // (the connections datamodel's `implies`), in its direction, clear and sealed
  {
    const code = `
import json, sys
sys.path.insert(0, sys.argv[1]); sys.path.insert(0, sys.argv[2])
import em_training as m
def g(et, a="SU102", b="SU100"):
    ns = [{"id": "a", "node_type": "US", "name": a}, {"id": "b", "node_type": "US", "name": b}]
    return {"header": {"format": "em.json", "version": "1.1"}, "graph": {"graph_id": "g", "nodes": ns, "edges": [{"id": "e", "edge_type": et, "source": "a", "target": "b"}]}}
arco = [{"arco": {"tipo": "is_after", "da": "SU102", "a": "SU100"}}]
st = [{"arco": {"tipo": "has_same_time", "da": "SU102", "a": "SU100"}}]
step = m.seal_step({"tipo": "rappresenta", "verifica": arco, "bravo": {"it": "ok"}}, "s")
out = {
  "clear": [m.check(g(x), arco)["all"] for x in ("abuts", "cuts", "fills", "overlies", "is_after")],
  "reversed": [m.check(g(x, "SU100", "SU102"), arco)["all"] for x in ("abuts", "overlies")],
  "same": [m.check(g(x), st)["all"] for x in ("bonded_to", "equals", "abuts")],
  "absent": m.check(g("abuts"), [{"arco_assente": {"tipo": "is_after", "da": "SU102", "a": "SU100"}}])["all"],
  "sealed": [m.check_sealed(g(x), step["verifica"], [], "s", step["bravo_chiuso"]).get("bravo") for x in ("abuts", "is_after")],
  "implied": [m.implied_reading(x) for x in ("abuts", "is_abutted_by", "bonded_to", "is_after", "has_property")],
}
print(json.dumps(out))`;
    const r = spawnSync(PY, ["-c", code, path.join(ROOT, "tools"), path.join(S3D, "src")], { encoding: "utf8" });
    if (r.status !== 0) { console.error(r.stderr); process.exit(1); }
    const o = JSON.parse(r.stdout.trim().split("\n").pop());
    console.log("\n2c · MICRO-PT105 · the relation that implies the one asked");
    eq(o.clear, [true, true, true, true, true], "is_after holds with abuts, cuts, fills, overlies (the datamodel's implies) and itself");
    eq(o.reversed, [false, false], "…drawn the other way it does not");
    eq(o.same, [true, true, false], "has_same_time holds with bonded_to and equals, not with abuts (a sequence)");
    eq(o.absent, false, "an absent is_after is present when an Abuts implies it");
    eq(o.sealed, [{ it: "ok" }, { it: "ok" }], "sealed (format 2, the published packages unchanged): Abuts opens the «bravo» as is_after does");
    eq(o.implied, [["is_after", false, false], ["is_after", true, false], ["has_same_time", false, true], null, null],
       "implied_reading: the temporal relation and its direction, read from the datamodel; none for is_after itself or a non-physical edge");
  }

  // MICRO-PT108 · a «nodo» of several types sealed in a form the engine of
  // PT95 (dev.217, dev.218) reads too: its own fingerprint is the UNIT of that
  // name (one, every engine computes it; it keys the «bravo»), the types an
  // extra list `una` only this engine asks
  {
    const code = `
import json, sys
sys.path.insert(0, sys.argv[1]); sys.path.insert(0, sys.argv[2])
import em_training as m
def g(t):
    return {"header": {"format": "em.json", "version": "1.1"}, "graph": {"graph_id": "g", "nodes": [{"id": "a", "node_type": t, "name": "-SU03"}], "edges": []}}
step = m.seal_step({"tipo": "rappresenta", "verifica": [{"nodo": {"tipo": ["US", "USN"], "nome": "-SU03"}}], "bravo": {"it": "ok"}}, "s")
arg = step["verifica"][0]["nodo"]
# the engine of PT95: the same check without the list it does not know
old = {k: v for k, v in arg.items() if k != "una"}
print(json.dumps({
  "shape": [len(arg["impronte"]), len(arg.get("una") or [])],
  "now": [m.check_sealed(g(t), step["verifica"], [], "s", step["bravo_chiuso"]).get("bravo") for t in ("US", "USN", "USVs")],
  "old": [m.check_sealed(g(t), [{"nodo": old}], [], "s", step["bravo_chiuso"]).get("bravo") for t in ("US", "USN")],
}))`;
    const r = spawnSync(PY, ["-c", code, path.join(ROOT, "tools"), path.join(S3D, "src")], { encoding: "utf8" });
    if (r.status !== 0) { console.error(r.stderr); process.exit(1); }
    const o = JSON.parse(r.stdout.trim().split("\n").pop());
    console.log("\n2d · MICRO-PT108 · one of several types, read by the old engine too");
    eq(o.shape, [1, 2], "one fingerprint of its own (the unit), the two right types in `una`");
    eq(o.now, [{ it: "ok" }, { it: "ok" }, null], "this engine: US or USN opens the «bravo», a USV/s does not");
    eq(o.old, [{ it: "ok" }, { it: "ok" }], "…the step without `una` (as the engine of PT95 reads it): US and USN both open the same «bravo»");
  }

  // 3b · the routes on a real bridge
  console.log("\n3b · the routes /training/open and /training/check");
  const port = 9700 + Math.floor(Math.random() * 200);
  const child = spawn(PY, [path.join(ROOT, "tools/em_bridge.py"), "--port", String(port), "--s3dgraphy", path.join(S3D, "src"), "--fs-root", dir],
                      { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, HOME: dir } });
  try {
    const base = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 120; i++) {
      const h = await fetch(`${base}/health`).then((x) => x.json(), () => null);
      if (h?.ok) break;
      await new Promise((res) => setTimeout(res, 500));
    }
    const zipPy = spawnSync(PY, ["-c", `import io,zipfile,sys,base64
b=io.BytesIO(); z=zipfile.ZipFile(b,"w")
z.writestr("percorso.yaml","percorso: p\\ntitolo: P\\nlezioni: [L1]\\n")
z.writestr("lezioni/L1/lezione.yaml","lezione: L1\\ntitolo: L\\npassi:\\n  - tipo: domanda\\n    testo: Q\\n    verifica: [{ selezione: SU1 }]\\n")
z.close(); sys.stdout.write(base64.b64encode(b.getvalue()).decode())`], { encoding: "utf8" });
    const bytes = Buffer.from(zipPy.stdout, "base64");
    const o = await fetch(`${base}/training/open`, { method: "POST", headers: { "Content-Type": "application/zip" }, body: bytes }).then((x) => x.json());
    eq([o.ok, o.percorso?.percorso, o.lezioni?.[0]?.lezione?.passi?.[0]?.tipo], [true, "p", "domanda"], "POST /training/open with the package's bytes");
    const bad = await fetch(`${base}/training/open`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: "file:///etc/passwd" }) });
    eq([bad.status, (await bad.json()).ok], [422, false], "…an address that is not http(s) is refused");
    const doc = { header: { format: "em.json", version: "1.1" }, graph: { graph_id: "g", name: "g", nodes: [{ id: "a", node_type: "US", name: "SU1", data: {} }], edges: [] } };
    const c = await fetch(`${base}/training/check`, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ doc, conditions: [{ selezione: "SU1" }, { nodo: { tipo: "US", nome: "SU2" } }], selected: ["a"] }) }).then((x) => x.json());
    eq([c.ok, c.results.map((x) => x.ok), c.all], [true, [true, false], false], "POST /training/check answers condition by condition");
    // MICRO-PT95 · a sealed step through the route
    const cs = await fetch(`${base}/training/check`, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ doc: out.f2_good, conditions: out.f2_step.verifica, selected: [], sale: "0123456789abcdef0123456789abcdef", bravo: out.f2_step.bravo_chiuso }) }).then((x) => x.json());
    eq([cs.all, cs.bravo?.it], [true, "SU001 è dopo SU050."], "POST /training/check with {sale, bravo}: the sealed step, its «bravo» opened");
    // MICRO-PT95 · the catalogue from a local server: a right sha256 and a wrong one
    const http = await import("node:http");
    const crypto = await import("node:crypto");
    const zip = Buffer.from(out.f2_zip, "base64");
    const sha = crypto.createHash("sha256").update(zip).digest("hex");
    const srv = http.createServer((req, res) => {
      if (req.url === "/catalogo.json") { res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }); res.end(JSON.stringify({ paths: [{ id: "p", title: { it: "P", en: "P" }, em: "1.6", lessons: 1, url: `http://127.0.0.1:${srv.address().port}/p.emtraining`, sha256: sha, release: "training-2026-12-22" }] })); }
      else if (req.url === "/p.emtraining") { res.writeHead(200, { "Content-Type": "application/zip" }); res.end(zip); }
      else { res.writeHead(404); res.end(); }
    });
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    try {
      const TW = await load("training-catalogue.ts");
      const cat = await TW.fetchCatalogue(3000, `http://127.0.0.1:${srv.address().port}/catalogo.json`);
      eq([cat.from, cat.paths[0]?.sha256 === sha, cat.paths[0]?.release], ["online", true, "training-2026-12-22"], "the catalogue from a local server: online, each path with its sha256 and release");
      const dead = await TW.fetchCatalogue(1500, "http://127.0.0.1:9/catalogo.json");
      eq([dead.from, dead.paths.map((p) => p.id), !!dead.why], ["unreachable", ["vr2dch-2027"], true], "…a catalogue that does not answer: «unreachable», with why");
      const good = await fetch(`${base}/training/open`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: cat.paths[0].url, sha256: cat.paths[0].sha256 }) });
      const gj = await good.json();
      eq([good.status, gj.ok, gj.formato], [200, true, 2], "POST /training/open {url, sha256}: the right sha256, the package of format 2 opened");
      const bad = await fetch(`${base}/training/open`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: cat.paths[0].url, sha256: "f".repeat(64) }) });
      const bj = await bad.json();
      eq([bad.status, bj.ok, bj.code, bj.got === sha, bj.want], [422, false, "sha256_mismatch", true, "f".repeat(64)], "…a wrong sha256: refused, said, never opened");
    } finally {
      srv.close();
    }
  } finally {
    child.kill();
  }
}
console.log(`\ncheck-training: ${checks} checks passed`);
