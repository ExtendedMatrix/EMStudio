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
// Parts 2–3 need s3Dgraphy's venv (../s3Dgraphy/.venv, or S3D=…): without it
// they are SKIPPED, and said.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as esbuild from "esbuild";
import { parseHTML } from "linkedom";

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
  ok(/if \(!\(await trainingLeaveAsking\(\)\)\) return;\s+\/\/ MICRO-PT70[^\n]*\n\s+startTrainingRun/.test(main), "…another path too");
  ok(/function trainingUnsaved\(\): boolean \{\s+return !!trainingStore\(\)\?\.dirty;/.test(main), "an attempt not kept = the trial study's own dirty (the starting graph is not an attempt to save)");
  ok(/b\.dataset\.edge = et;/.test(main), "the edge menu's buttons carry their edge (palette:connettore:<edge>)");
  ok(/POST_ROUTES\["\/training\/open"\] = _training_route/.test(bridge) && /POST_ROUTES\["\/training\/check"\] = _training_route/.test(bridge), "the bridge's routes");
  const lv = Number(/^BRIDGE_LEVEL = (\d+)/m.exec(bridge)?.[1]), want = Number(/const BRIDGE_LEVEL_WANTED = (\d+)/.exec(main)?.[1]);
  ok(lv >= 102 && lv === want, `bridge level ${lv}, the editor wants it`);
}

// ── 2 · 3b · the bridge on s3Dgraphy ─────────────────────────────────────────
const S3D = process.env.S3D ?? path.resolve(ROOT, "../s3Dgraphy");
const PY = path.join(S3D, ".venv/bin/python");
if (!fs.existsSync(PY)) {
  console.log(`\n2–3b · SKIPPED: no s3Dgraphy venv at ${PY} (S3D=…)`);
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
  eq(out.seven[5][2], { reversed: true }, "the reversed arrow is said as a fact, for the «correggi»");
  eq(out.seven[11][2], { born_in: ["XX secolo"] }, "the lane it is born in, for the «correggi»");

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
  } finally {
    child.kill();
  }
}
console.log(`\ncheck-training: ${checks} checks passed`);
