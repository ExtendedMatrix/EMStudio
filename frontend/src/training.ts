/**
 * MICRO-PT61 (E.D., 18 Dec 2026) · THE TRAINING OF EMSTUDIO (1): THE ENGINE OF
 * THE LESSONS. The specification is E.D.'s (brain, em-campus,
 * «emstudio-training-specifica», 12 Dec 2026): the engine is written ONCE; the
 * lessons are data in em-academy `training/` (a percorso, one folder per
 * lesson: `lezione.yaml`, `partenza.em.json`, `immagini/`), packed into one
 * `.emtraining` zip.
 *
 * What lives where:
 *
 *   · the BRIDGE (tools/em_training.py) reads the package (zip + YAML → JSON)
 *     and asks s3Dgraphy whether each condition is TRUE — s3Dgraphy is the
 *     regulator, there is no second reading of the graph in TypeScript
 *     (invariant 2);
 *   · THIS FILE is the engine's logic, pure and testable in node
 *     (`scripts/check-training.mjs`): the three kinds of step and when each
 *     asks, which words are said (the lesson's «bravo» / «correggi» in the
 *     page's language, else the defaults of i18n.ts), the names of the
 *     pointers, the progress kept on this computer, and the side panel's DOM;
 *   · main.ts is the glue: the command «Open a training path…», the trial
 *     study (a graph of its own, never a recent, never in the kept session),
 *     the selection, the bridge, and where a pointer is on screen.
 *
 * The three kinds of step (specification §4):
 *
 *   · `gesto` — the engine shows the sentence, lights the pointers, and asks at
 *     every change of the graph or of the selection; when every condition holds
 *     it says the «bravo» and goes on. A condition that fails because something
 *     WRONG was done (the arrow reversed, the unit in another lane, another
 *     type) has its «correggi» said at once; one that fails because the gesture
 *     is not done yet is waited for in silence.
 *   · `rappresenta` — the student draws, then «Hand in»: every false condition
 *     says its «correggi».
 *   · `domanda` — the student selects, then «Hand in»: `selezione`.
 *
 * MICRO-PT95 (E.D., 22 Dec 2026) · FORMAT 2, the public package. In the steps
 * «rappresenta» and «domanda» each condition is a FINGERPRINT of its fact and
 * the lesson's «bravo» and «correggi» travel SEALED (`sigillato`): the bridge
 * fingerprints the facts of the student's graph with the package's salt,
 * compares them, and opens the text the fact unlocks (`CondResult.text`,
 * `bravo`). The words stay the lesson's: «right» (its bravo), the correction
 * its author wrote when the act is wrong, its `aiuto` when something is simply
 * missing. The defaults of `defaultFix` NAME the answer: never said in a sealed
 * step — there EMStudio has two sentences of its own, generic and affirmative.
 * A brake for whoever peeks, not a defence: the real check is the badge.
 */

export type Lang = "it" | "en";
/** a text of a lesson: one string, or `{it, en}` */
export type Txt = string | { it?: string; en?: string; [k: string]: string | undefined };

export const STEP_KINDS = ["gesto", "rappresenta", "domanda"] as const;
export type StepKind = typeof STEP_KINDS[number];
/** the seven conditions (specification §5); the bridge refuses a package
 *  that names another */
export const CONDITIONS = ["nodo", "arco", "arco_assente", "in_epoca", "vive_in", "catena", "selezione"] as const;   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
export type ConditionKind = typeof CONDITIONS[number];
export type Condition = Partial<Record<ConditionKind, unknown>>;

export interface Step {
  tipo: StepKind;
  testo: Txt;
  /** the pointers to light (PUNTATORI.md) */
  indica?: string[];
  verifica: Condition[];   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
  bravo?: Txt;
  /** the words for a false condition, by its kind */
  correggi?: Partial<Record<ConditionKind, Txt>>;
  /** an image of the lesson's folder (`immagini/…`) */
  immagine?: string;   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
  /** MICRO-PT95 · what is said when something is simply missing (the author's, never the answer) */
  aiuto?: Txt;   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
  /** MICRO-PT95 · format 2: the conditions are fingerprints, the texts sealed */
  sigillato?: number;   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
  /** MICRO-PT95 · the «bravo» sealed under the right facts */
  bravo_chiuso?: string;
  /** MICRO-PT105 · the step's TASK: one action, in the imperative, said big
   *  (the `testo` is the explanation under it). Absent: the `testo` is the task. */
  compito?: Txt;   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
  /** MICRO-PT105 · the gestures the little animation shows (else read from the
   *  kinds of the conditions): crea, collega, scegli, seleziona */
  animazione?: string[];   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
  /** MICRO-PT105 · the windows the step uses beside the Matrix (inspector,
   *  outliner, study): only those come on screen during the step */
  spazio?: string[];   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
}
/** MICRO-PT105 · the starting graph in the interface's language: by the name a
 *  node has in `partenza.em.json`, its name and its description in it and en.
 *  The checks keep reading the name of the file (the page writes it back). */
export type LessonLanguages = Record<string, { nome?: Txt; descrizione?: Txt }>;
export interface Lesson { lezione: string; titolo: Txt; passi: Step[]; lingua?: LessonLanguages }
export interface PackLesson {
  id: string;
  lezione: Lesson;
  /** the starting graph (an em.json); null = an empty canvas */
  partenza: Record<string, unknown> | null;
  /** `immagini/x.png` → a data URL */
  immagini: Record<string, string>;   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
  soluzione: boolean;
}
export interface Percorso { percorso: string; titolo: Txt; em?: string; lezioni: string[] }
export interface Pack { manifest: Record<string, unknown>; percorso: Percorso; lezioni: PackLesson[] }
export interface CondResult {
  kind: ConditionKind | null;
  ok: boolean;
  facts: Record<string, unknown>;
  /** MICRO-PT95 · a sealed step: the lesson's «correggi» opened by the fact that made it appear */
  text?: Txt;
}

/** MICRO-PT95 · a step of format 2: fingerprints and sealed texts */
export function isSealed(step: Step | null | undefined): boolean {
  return !!step && !!step.sigillato;   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
}

type T = (key: string, vars?: Record<string, string | number>) => string;

/** The text in the page's language; the other one when the lesson has only
 *  that (said as it is, never an empty line). */
export function txt(v: Txt | undefined | null, lang: Lang): string {
  if (v == null) return "";
  if (typeof v === "string") return v;
  return v[lang] ?? v.it ?? v.en ?? Object.values(v).find((x) => typeof x === "string") ?? "";
}

/** The page's locale as a lesson's language: Italian for `it`, English for
 *  every other (the lessons are written in the two, specification §8). */
export function lessonLang(locale: string): Lang {
  return locale === "it" ? "it" : "en";
}

export function conditionKind(c: Condition): ConditionKind | null {
  const k = Object.keys(c ?? {});
  return k.length === 1 && (CONDITIONS as readonly string[]).includes(k[0]) ? k[0] as ConditionKind : null;
}

// ── the pointers ────────────────────────────────────────────────────────────

/** The families of PUNTATORI.md. `palette:connettore:<edge>` is its own
 *  family: a connector is not made where a node is made. */
export type PointerFamily = "palette" | "connettore" | "corsia" | "nodo" | "menu";
export interface Pointer { family: PointerFamily; arg: string; raw: string }

export function parsePointer(raw: string): Pointer | null {
  const s = String(raw ?? "").trim();
  const m = /^(palette|corsia|nodo|menu):(.+)$/.exec(s);
  if (!m) return null;
  const arg = m[2].trim();
  if (!arg) return null;
  if (m[1] === "palette") {
    const c = /^connettore:(.+)$/.exec(arg);
    if (c) return { family: "connettore", arg: c[1].trim(), raw: s };
  }
  return { family: m[1] as PointerFamily, arg, raw: s };
}

/** `menu:<voce>` — the four menus of the top bar by their id, and the
 *  workspaces' tabs by theirs (`menu:canvas` is the tab «Stratigraphy»). */
export const MENU_POINTERS: Record<string, string> = {
  file: "#dd-file > .dd-toggle",
  edit: "#dd-edit > .dd-toggle",
  window: "#dd-window > .dd-toggle",
  help: "#dd-help > .dd-toggle",
};

// ── MICRO-PT105 · what the step asks, and how it closes ─────────────────────

/** The kinds of gesture a little animation shows, one each, reused by every
 *  lesson. Drawn in SVG/CSS (`gestureAnimation`), never a GIF. */
export const GESTURES = ["crea", "collega", "scegli", "seleziona"] as const;   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
export type Gesture = typeof GESTURES[number];

/** The gestures a step asks: the lesson's `animazione`, else read from the
 *  KINDS of its conditions (readable in a sealed step too: the kind is not the
 *  answer) — a node or its lane: create; an edge or a chain: connect; a
 *  selection: select; a pointer to a menu: choose in the menu. */
export function gesturesOf(step: Step | null | undefined): Gesture[] {
  if (!step) return [];
  const own = (step.animazione ?? []).filter((g): g is Gesture => (GESTURES as readonly string[]).includes(g));   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
  if (own.length) return own;
  const kinds = new Set((step.verifica ?? []).map(conditionKind));   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
  const out: Gesture[] = [];
  if (kinds.has("nodo") || kinds.has("in_epoca") || kinds.has("vive_in")) out.push("crea");   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
  if (kinds.has("arco") || kinds.has("catena")) out.push("collega");   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
  if ((step.indica ?? []).some((p) => parsePointer(p)?.family === "menu")) out.push("scegli");   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
  if (kinds.has("selezione")) out.push("seleziona");   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
  return out;
}

/** The task said big: the lesson's `compito`, else its `testo`. */
export function taskOf(step: Step, lang: Lang): string {
  return txt(step.compito, lang) || txt(step.testo, lang);   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
}

/** Why «Hand in» is still off (null: it can be pressed): nothing drawn since
 *  the step began (rappresenta), nothing selected (domanda). */
export function handInBlocked(step: Step, changed: boolean, selected: number, t: T): string | null {
  if (step.tipo === "domanda" && selected === 0) return t("pt105.handInNoSelection");
  if (step.tipo === "rappresenta" && !changed) return t("pt105.handInNothing");
  return null;
}

/** The edge types a step in CLEAR speaks of (a sealed one says none). */
export function edgeTypesOf(step: Step): string[] {
  if (isSealed(step)) return [];
  const out: string[] = [];
  for (const c of step.verifica ?? []) {   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
    const k = conditionKind(c);
    if (k === "arco" || k === "arco_assente") {
      const tipo = argOf(c).tipo;
      if (typeof tipo === "string" && !out.includes(tipo)) out.push(tipo);
    }
  }
  return out;
}

/** An edge as the student drew it (the bridge's `facts.drawn`). */
export interface Drawn { type: string; da: string; a: string }
export function drawnOf(r: CondResult): Drawn[] {
  const d = r.facts?.drawn;
  return Array.isArray(d) ? d.filter((x): x is Drawn => !!x && typeof x === "object" && typeof (x as Drawn).type === "string") : [];
}
/** «You drew: SU102 — Has same time — SU100», with the words of the menus.
 *  The student drew it: saying it gives nothing away. */
export function drawnLine(ds: Drawn[], label: (edgeType: string) => string, t: T): string {
  if (!ds.length) return "";
  return t("pt105.drawn", { what: ds.map((d) => `${d.da} — ${label(d.type)} — ${d.a}`).join("; ") });
}

// ── the words ───────────────────────────────────────────────────────────────

export interface Said { kind: ConditionKind | null; ok: boolean; text: string; /** MICRO-PT105 · «You drew: …» */ drawn?: boolean }
export interface Feedback { ok: boolean; lines: Said[] }

/** A false condition whose facts say something WRONG was done (not merely
 *  something not done yet): its «correggi» is said during a gesture too. */
export function wrongAct(r: CondResult): boolean {
  if (r.ok) return false;
  const f = r.facts ?? {};
  // MICRO-PT95 · a sealed result: a variant met (the arrow reversed, another
  // connector, the unit elsewhere), an absent edge that is there, another selection
  if (f.variant || f.present || f.wrong) return true;
  if (r.kind === "arco_assente") return true;
  if (r.kind === "arco") return !!f.reversed || (Array.isArray(f.between) && f.between.length > 0);
  if (r.kind === "nodo") return Array.isArray(f.type);
  if (r.kind === "in_epoca") return Array.isArray(f.born_in) && f.born_in.length > 0;
  return false;
}

function argOf(c: Condition | undefined): Record<string, unknown> {
  const k = c ? conditionKind(c) : null;
  const v = k ? c![k] : null;
  return v && typeof v === "object" ? v as Record<string, unknown> : { nodo: v };
}

/** The default words for a false condition (the lesson did not write its
 *  own): affirmative, read from the graph — what the graph is to say. */
export function defaultFix(r: CondResult, c: Condition | undefined, t: T): string {
  const a = argOf(c);
  const s = (x: unknown) => (Array.isArray(x) ? x.join(", ") : String(x ?? ""));
  switch (r.kind) {
    case "nodo":
      return Array.isArray(r.facts?.type)
        ? t("training.fix.nodoType", { nome: s(a.nome), tipo: s(a.tipo), found: s(r.facts.type) })
        : t("training.fix.nodo", { nome: s(a.nome), tipo: s(a.tipo) });
    case "arco":
      return r.facts?.reversed
        ? t("training.fix.arcoReversed", { da: s(a.da), a: s(a.a), tipo: s(a.tipo) })
        : t("training.fix.arco", { da: s(a.da), a: s(a.a), tipo: s(a.tipo) });
    case "arco_assente":
      return t("training.fix.arcoAssente", { da: s(a.da), a: s(a.a), tipo: s(a.tipo) });
    case "in_epoca":
      return Array.isArray(r.facts?.born_in) && r.facts.born_in.length
        ? t("training.fix.inEpocaElsewhere", { nodo: s(a.nodo), epoca: s(a.epoca), found: s(r.facts.born_in) })   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
        : t("training.fix.inEpoca", { nodo: s(a.nodo), epoca: s(a.epoca) });   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
    case "vive_in":
      return t("training.fix.viveIn", { nodo: s(a.nodo), epoche: s(r.facts?.not_in ?? a.epoche) });   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
    case "catena":   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
      return t("training.fix.catena", { nodo: s(a.nodo), proprieta: s(a.proprieta) });   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
    case "selezione":
      return t("training.fix.selezione", {});
    default:
      return t("training.fix.unknown", {});
  }
}

/** The units a condition speaks of (`da`/`a`, `nodo`, `nome`), sorted: two
 *  conditions on the same units speak of the same error. */
export function unitsOf(c: Condition | undefined): string {
  const a = argOf(c);
  const names = [a.da, a.a, a.nodo, a.nome].filter((x) => typeof x === "string" && x) as string[];
  return [...new Set(names)].sort().join("\u0000");
}

/**
 * What the engine says after asking. `at`: `"gesture"` (a change while a
 * gesto waits: only the wrong acts are said) or `"handin"` (a «Hand in», or a
 * gesto that holds: every false condition is said). Two false conditions of
 * the same kind with the lesson's one text say it once.
 *
 * MICRO-PT70 (E.D., 18 Dec 2026, «L03, una sola frase»): ONE error, ONE
 * sentence. When the lesson wrote its own «correggi» for a false condition,
 * the default words of another false condition on the SAME units are not
 * said: the lesson has already spoken of that error (L03 step 2, SU102
 * «Has same time» SU100: `arco` and `arco_assente` fail together, only the
 * lesson's `arco_assente` is said).
 */
export function feedback(step: Step, results: CondResult[], lang: Lang, t: T, at: "gesture" | "handin", bravo?: Txt | null,
                         label: (edgeType: string) => string = (x) => x): Feedback {
  const ok = results.length > 0 && results.every((r) => r.ok);
  if (isSealed(step)) return sealedFeedback(step, results, lang, t, at, ok, bravo, label);
  if (ok) return { ok, lines: [{ kind: null, ok: true, text: txt(step.bravo, lang) || t("training.bravoDefault") }] };
  const lines: Said[] = [];
  const seen = new Set<string>();
  const said = (r: CondResult) => !r.ok && !(at === "gesture" && !wrongAct(r));
  // MICRO-PT105 · first what the graph holds as drawn, with the menus' words
  const drawnText = drawnLine(uniqueDrawn(results.filter((r) => said(r) && wrongAct(r))), label, t);
  if (drawnText) { seen.add(drawnText); lines.push({ kind: null, ok: false, text: drawnText, drawn: true }); }
  const ownOf = (r: CondResult) => (r.kind ? step.correggi?.[r.kind] : undefined);
  const spokenUnits = new Set<string>();
  results.forEach((r, i) => { if (said(r) && ownOf(r) && txt(ownOf(r), lang)) spokenUnits.add(unitsOf(step.verifica[i])); });   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
  results.forEach((r, i) => {
    if (!said(r)) return;
    const own = ownOf(r);
    if (!own && spokenUnits.has(unitsOf(step.verifica[i]))) return;   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
    const text = own ? txt(own, lang) : defaultFix(r, step.verifica[i], t);   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
    if (!text || seen.has(text)) return;
    seen.add(text);
    lines.push({ kind: r.kind, ok: false, text });
  });
  return { ok, lines };
}

/**
 * MICRO-PT95 · the words of a SEALED step. Held: the lesson's «bravo» as the
 * bridge opened it (the default when it wrote none). Not held: the lesson's
 * corrections the bridge opened, once each; `correggi.selezione` (in clear) for
 * another selection; for a wrong act the lesson wrote nothing for, ONE generic
 * sentence of EMStudio, only when no correction of the lesson is said (one
 * error, one sentence — MICRO-PT70); for what is simply missing, the lesson's
 * `aiuto`, else EMStudio's generic one, once. Never `defaultFix`: it names the
 * answer.
 */
function sealedFeedback(step: Step, results: CondResult[], lang: Lang, t: T, at: "gesture" | "handin", ok: boolean, bravo: Txt | null | undefined,
                        label: (edgeType: string) => string): Feedback {
  if (ok) return { ok, lines: [{ kind: null, ok: true, text: txt(bravo ?? undefined, lang) || t("training.bravoDefault") }] };
  const lines: Said[] = [];
  const seen = new Set<string>();
  const push = (kind: ConditionKind | null, text: string, drawn = false) => {
    if (text && !seen.has(text)) { seen.add(text); lines.push({ kind, ok: false, text, ...(drawn ? { drawn } : {}) }); }
  };
  const shown = results.filter((r) => !r.ok && !(at === "gesture" && !wrongAct(r)));
  // MICRO-PT105 · what the graph holds as drawn between the units of the
  // wrong act (the student's own edges: nothing of the answer)
  push(null, drawnLine(uniqueDrawn(shown.filter(wrongAct)), label, t), true);
  for (const r of shown) {
    if (r.kind === "selezione" && r.facts?.wrong) push(r.kind, txt(step.correggi?.selezione, lang));
    else if (r.text) push(r.kind, txt(r.text, lang));
  }
  // MICRO-PT105 · no more «The graph reads something else here»: a wrong act
  // the lesson wrote nothing for is said by what was drawn, then the lesson's
  // help (the author's, else EMStudio's generic one)
  const silentWrong = shown.find((r) => wrongAct(r) && !r.text && !(r.kind === "selezione" && txt(step.correggi?.selezione, lang)));
  const missing = shown.find((r) => !wrongAct(r));
  if ((silentWrong && lines.every((l) => l.drawn)) || missing)
    push((missing ?? silentWrong)!.kind, txt(step.aiuto, lang) || t("training.aiutoDefault"));   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
  return { ok, lines };
}

function uniqueDrawn(results: CondResult[]): Drawn[] {
  const out: Drawn[] = [];
  const seen = new Set<string>();
  for (const r of results) for (const d of drawnOf(r)) {
    const k = `${d.type}\u0000${d.da}\u0000${d.a}`;
    if (!seen.has(k)) { seen.add(k); out.push(d); }
  }
  return out;
}

/** Does the step ask at every change (gesto) or at «Hand in»? */
export function asksOnChange(step: Step): boolean {
  return step.tipo === "gesto";
}

// ── the progress, on this computer ──────────────────────────────────────────

export const PROGRESS_KEY = "emstudio.training.progress";
/** percorso id → lesson id → the ISO date it was completed (the last time) */
export type Progress = Record<string, Record<string, string>>;

function storage(): Storage | null {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export function loadProgress(): Progress {
  try {
    const v = JSON.parse(storage()?.getItem(PROGRESS_KEY) ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v as Progress : {};
  } catch {
    return {};
  }
}

export function markDone(percorso: string, lesson: string, when: Date = new Date()): Progress {
  const p = loadProgress();
  (p[percorso] ??= {})[lesson] = when.toISOString();
  try { storage()?.setItem(PROGRESS_KEY, JSON.stringify(p)); } catch { /* storage refused: the lesson is done, not remembered */ }
  return p;
}

export function doneOn(p: Progress, percorso: string, lesson: string): string | null {
  return p[percorso]?.[lesson] ?? null;
}

// ── the run of a percorso ───────────────────────────────────────────────────

export interface Run {
  pack: Pack;
  /** where the package came from (a file's name, an address) */
  source: string;
  lesson: number;
  step: number;
  /** what was said on the current step (kept while nothing changes) */
  said: Said[];
  /** the steps already done in this lesson, with their «bravo» */
  done: { step: number; text: string }[];
  /** the lesson's last step held */
  finished: boolean;
  /** asking the bridge (a «Hand in» pressed, a change being read) */
  busy: boolean;
  /** the bridge did not answer: said in the panel, nothing pretends */
  bridgeDown: boolean;
  /** MICRO-PT110 · what the panel says while the house of the checks does not
   *  answer (the node on the web, a node before the contract); the bridge's words otherwise */
  downText?: string;
  /** MICRO-PT105 · a step just held: its sign, shown a moment over the next one */
  flash?: { text: string; at: number } | null;
}
/** MICRO-PT105 · how long the sign of a held step stays (ms) */
export const FLASH_MS = 1800;

export function newRun(pack: Pack, source: string): Run {
  return { pack, source, lesson: -1, step: 0, said: [], done: [], finished: false, busy: false, bridgeDown: false };
}

export function currentLesson(run: Run): PackLesson | null {
  return run.pack.lezioni[run.lesson] ?? null;
}
export function currentStep(run: Run): Step | null {
  return currentLesson(run)?.lezione.passi[run.step] ?? null;
}

export function startLesson(run: Run, i: number): void {
  run.lesson = i;
  run.step = 0;
  run.said = [];
  run.done = [];
  run.finished = false;
  run.flash = null;
}

/** The answer of the bridge on the current step: what is said, and whether
 *  the step is passed (then the run moves on; the lesson's last step finishes
 *  it and the progress is written). Gives back `"next" | "finished" | "stay"`. */
export function applyAnswer(run: Run, results: CondResult[], lang: Lang, t: T, at: "gesture" | "handin", bravo?: Txt | null,
                            label?: (edgeType: string) => string, now = Date.now()): "next" | "finished" | "stay" {
  const step = currentStep(run);
  if (!step) return "stay";
  const fb = feedback(step, results, lang, t, at, bravo, label);
  if (!fb.ok) {
    run.said = fb.lines;
    return "stay";
  }
  run.done.push({ step: run.step, text: fb.lines[0]?.text ?? "" });
  run.said = [];
  run.flash = { text: fb.lines[0]?.text ?? "", at: now };
  const lesson = currentLesson(run)!;
  if (run.step + 1 >= lesson.lezione.passi.length) {
    run.finished = true;
    markDone(run.pack.percorso.percorso, lesson.id);
    return "finished";
  }
  run.step += 1;
  return "next";
}

// ── the side panel ──────────────────────────────────────────────────────────

export interface PanelHooks {
  t: T;
  lang: Lang;
  openLesson: (i: number) => void;
  /** MICRO-PT116 · «Next lesson» at the end of a lesson finished well: no question about the attempt (the progress stays marked) */
  nextLesson?: (i: number) => void;
  handIn: () => void;
  restart: () => void;
  close: () => void;
  collapse: (shut: boolean) => void;
  /** MICRO-PT70 · «Save my attempt…»: the trial study as an em.json where the
   *  student chooses (absent: no button) */
  saveAttempt?: () => void;
  /** the trial study has changes not saved since the lesson opened (or the last save) */
  unsaved?: boolean;
  /** MICRO-PT105 · why «Hand in» is still off (null: on) */
  handInBlocked?: string | null;
  /** MICRO-PT105 · something the step needs is hidden in the window: one line, one button */
  hidden?: { text: string; show: () => void } | null;
  /** MICRO-PT105 · the inks of the canvas for the animation (a unit, an edge) */
  ink?: GestureInk;
  /** MICRO-PT105 · now, for the sign of a held step */
  now?: number;
}

/** MICRO-PT105 · the colours the animation draws with: those of the canvas */
export interface GestureInk { fill: string; border: string; edge: string }
const DEFAULT_INK: GestureInk = { fill: "#ffffff", border: "#1a1a1a", edge: "#1a1a1a" };

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

/**
 * MICRO-PT105 · the little animation of a GESTURE, in a loop: the hand that
 * does it, with the canvas's glyphs and colours. One drawing per kind of
 * gesture, the same for every lesson; the units are «A» and «B», never the
 * lesson's (in a «rappresenta» or a «domanda» it would say the answer). SVG
 * and CSS (`.tr-anim-*` in style.css); with `prefers-reduced-motion` the CSS
 * stops it on its last frame, which reads by itself.
 */
export function gestureSvg(kind: Gesture, ink: GestureInk = DEFAULT_INK, words: { a: string; b: string; menu: string } = { a: "A", b: "B", menu: "…" }): string {
  const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
  const unit = (x: number, y: number, label: string, cls = "") =>
    `<g class="tr-a-unit ${cls}"><rect x="${x}" y="${y}" width="56" height="22" rx="1" fill="${esc(ink.fill)}" stroke="${esc(ink.border)}" stroke-width="2.4"/>` +
    `<text x="${x + 28}" y="${y + 15}" text-anchor="middle" font-size="11" font-weight="700" fill="${esc(ink.border)}">${esc(label)}</text></g>`;
  const hand = `<g class="tr-a-hand"><path d="M0 0 L0 15 L4 11 L7 18 L10 17 L7 10 L12 10 Z" fill="#fff" stroke="#222" stroke-width="1.2" stroke-linejoin="round"/></g>`;
  let body = "";
  if (kind === "crea") {
    body = `<rect x="4" y="30" width="212" height="40" fill="rgba(191,144,0,.10)" stroke="rgba(191,144,0,.55)" stroke-dasharray="3 3"/>` +
      `<g class="tr-a-menu"><rect x="118" y="6" width="84" height="20" rx="3" fill="#fff" stroke="#999"/><text x="126" y="20" font-size="10" fill="#333">+ ${esc(words.menu)}</text></g>` +
      unit(82, 39, "US", "tr-a-born") + hand;
  } else if (kind === "collega") {
    body = unit(20, 12, words.a) + unit(144, 56, words.b) +
      `<circle class="tr-a-handle" cx="76" cy="23" r="4" fill="#fff" stroke="${esc(ink.border)}" stroke-width="1.5"/>` +
      `<path class="tr-a-wire" d="M76 23 C 110 23, 140 40, 172 56" fill="none" stroke="${esc(ink.edge)}" stroke-width="2" stroke-dasharray="120" />` +
      `<g class="tr-a-menu"><rect x="96" y="30" width="70" height="38" rx="3" fill="#fff" stroke="#999"/>` +
      `<rect class="tr-a-pick" x="98" y="44" width="66" height="11" fill="rgba(191,144,0,.35)"/>` +
      `<text x="102" y="41" font-size="8" fill="#555">· · ·</text><text x="102" y="53" font-size="8" fill="#222">${esc(words.menu)}</text><text x="102" y="64" font-size="8" fill="#555">· · ·</text></g>` +
      hand;
  } else if (kind === "scegli") {   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
    body = `<rect x="10" y="8" width="44" height="16" rx="3" fill="#eee" stroke="#999"/><text x="16" y="20" font-size="9" fill="#333">${esc(words.menu)} ▾</text>` +
      `<g class="tr-a-menu"><rect x="10" y="26" width="110" height="46" rx="3" fill="#fff" stroke="#999"/>` +
      `<rect class="tr-a-pick" x="12" y="42" width="106" height="13" fill="rgba(191,144,0,.35)"/>` +
      `<text x="18" y="38" font-size="8" fill="#555">· · ·</text><text x="18" y="52" font-size="8" fill="#222">· · · · · ·</text><text x="18" y="66" font-size="8" fill="#555">· · ·</text></g>` + hand;
  } else {
    body = unit(30, 34, words.a) + unit(134, 34, words.b, "tr-a-chosen") +
      `<rect class="tr-a-sel" x="130" y="30" width="64" height="30" rx="3" fill="none" stroke="#2f6fd6" stroke-width="2.5"/>` + hand;
  }
  return `<svg class="tr-anim tr-anim-${kind}" viewBox="0 0 220 80" role="img" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
}

/** The panel, drawn again from the run (it is small: a redraw per answer).
 *  MICRO-PT105 (E.D., 23 Dec 2026, «non è molto chiaro a destra cosa deve fare
 *  l'utente») · the TASK of the step comes first and dominates: one action,
 *  big, in the imperative; where you are (step 1 of 2) and what closes the
 *  step; a gesture's little animation; what was said. MICRO-PT107 · the
 *  figure of the step right under the task. The rest — the
 *  explanation, the lessons of the path, the steps done — steps back. */
export function renderPanel(host: HTMLElement, run: Run, h: PanelHooks, shut = false): void {
  const { t, lang } = h;
  const now = h.now ?? Date.now();
  host.innerHTML = "";
  host.classList.toggle("tr-shut", shut);
  host.dataset.trainingPanel = run.pack.percorso.percorso;
  const head = el("div", "tr-head");
  const title = el("div", "tr-title");
  title.append(el("span", "tr-kicker", t("training.kicker")), el("span", "tr-path", txt(run.pack.percorso.titolo, lang) || run.pack.percorso.percorso));
  const fold = el("button", "tr-fold", shut ? "◂" : "▸");
  fold.type = "button";
  fold.title = t(shut ? "training.unfoldTitle" : "training.foldTitle");
  fold.dataset.trFold = "";
  fold.addEventListener("click", () => h.collapse(!shut));
  const close = el("button", "tr-close", "×");
  close.type = "button";
  close.title = t("training.closeTitle");
  close.dataset.trClose = "";
  close.addEventListener("click", () => h.close());
  head.append(title, fold, close);
  host.appendChild(head);
  if (shut) return;

  const lesson = currentLesson(run);
  if (run.bridgeDown) {
    const p = el("p", "tr-bridge", run.downText || t("training.bridgeDown"));
    p.dataset.trBridgeDown = "";
    host.appendChild(p);
  }

  // the lessons of the percorso, with the progress of this computer: open
  // when no lesson is, folded under the task otherwise
  const progress = loadProgress();
  const list = el("ol", "tr-lessons");
  let doneCount = 0;
  run.pack.lezioni.forEach((l, i) => {
    const li = el("li", "tr-lesson" + (i === run.lesson ? " tr-current" : ""));
    li.dataset.trLesson = l.id;
    const b = el("button", "tr-lesson-btn");
    b.type = "button";
    b.append(el("span", "tr-lesson-title", txt(l.lezione.titolo, lang) || l.id));
    const when = doneOn(progress, run.pack.percorso.percorso, l.id);
    if (when) {
      doneCount++;
      const d = el("span", "tr-done", "✓ " + when.slice(0, 10));
      d.title = t("training.doneOn", { date: when.slice(0, 10) });
      d.dataset.trDone = when;
      b.append(d);
    }
    b.addEventListener("click", () => h.openLesson(i));
    li.appendChild(b);
    list.appendChild(li);
  });
  const more = el("details", "tr-more");
  more.dataset.trMore = "";
  more.appendChild(el("summary", "", t("pt105.lessonsOf", { done: doneCount, n: run.pack.lezioni.length })));
  more.appendChild(list);
  if (!lesson) {
    more.open = true;
    host.appendChild(more);
    host.appendChild(el("p", "tr-hint", t("training.pickLesson")));
    return;
  }

  const body = el("div", "tr-body");
  body.dataset.trLessonOpen = lesson.id;
  const n = lesson.lezione.passi.length;
  const where = el("div", "tr-where");
  where.dataset.trWhere = "";
  where.append(el("span", "tr-where-lesson", t("pt105.lessonOf", { i: run.lesson + 1, n: run.pack.lezioni.length, title: txt(lesson.lezione.titolo, lang) || lesson.id })));
  const dots = el("span", "tr-dots");
  for (let i = 0; i < n; i++) {
    const d = el("span", "tr-dot" + (run.finished || i < run.step ? " tr-dot-done" : i === run.step ? " tr-dot-now" : ""));
    dots.appendChild(d);
  }
  where.appendChild(dots);
  body.appendChild(where);

  // the sign of the step just held, a moment, over the next one
  const flash = run.flash && now - run.flash.at < FLASH_MS ? run.flash : null;
  if (flash) {
    const f = el("div", "tr-flash");
    f.dataset.trFlash = "";
    f.append(el("span", "tr-flash-mark", "✓"), el("span", "tr-flash-text", flash.text));
    body.appendChild(f);
  }

  if (run.finished) {
    const end = el("div", "tr-finished");
    end.dataset.trFinished = lesson.id;
    end.appendChild(el("strong", "", t("training.lessonDone")));
    if (run.lesson + 1 < run.pack.lezioni.length) {
      const next = el("button", "tr-btn primary", t("training.nextLesson"));
      next.type = "button";
      next.dataset.trNext = "";
      next.addEventListener("click", () => (h.nextLesson ?? h.openLesson)(run.lesson + 1));
      end.appendChild(next);
    } else end.appendChild(el("span", "tr-hint", t("training.pathDone")));
    body.appendChild(end);
  } else {
    const step = currentStep(run)!;
    const box = el("div", "tr-step tr-step-now" + (flash ? " tr-enter" : ""));
    box.dataset.trStep = String(run.step + 1);
    box.dataset.trKind = step.tipo;
    const top = el("div", "tr-step-top");
    top.append(el("span", "tr-step-n", t("pt105.stepOf", { i: run.step + 1, n })),
               el("span", "tr-kind tr-kind-" + step.tipo, t(`training.kind.${step.tipo}`)));
    box.appendChild(top);
    const task = el("p", "tr-task", taskOf(step, lang));
    task.dataset.trTask = "";
    box.appendChild(task);
    // MICRO-PT107 (E.D., 23 Dec 2026: «il compito è disegnare la matrix del
    // rilievo, e il rilievo resta fuori dallo schermo sotto due animazioni») ·
    // the FIGURE comes right after the task, inside the step: task, figure and
    // Hand in are seen together at 1200×770 without scrolling
    if (step.immagine) {   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
      const src = lesson.immagini[step.immagine];   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
      if (src) {
        const img = el("img", "tr-img tr-figure");
        img.src = src;
        img.alt = step.immagine;   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
        img.dataset.trFigure = "";
        box.appendChild(img);
      } else box.appendChild(el("p", "tr-hint", t("training.imageMissing", { name: step.immagine })));   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
      box.classList.add("tr-has-figure");
    }
    // what closes the step
    const closes = el("p", "tr-closes", t(asksOnChange(step) ? "pt105.closesSelf" : "pt105.closesHandIn"));
    closes.dataset.trCloses = asksOnChange(step) ? "self" : "handin";
    box.appendChild(closes);
    // the hand that does the gesture
    // MICRO-PT107 · two gestures (or more): ONE animation that shows them in
    // sequence, smaller — not one under the other (`.tr-anim-seq` in style.css)
    const gs = gesturesOf(step);
    if (gs.length) {
      const anim = el("div", "tr-anims");
      anim.dataset.trAnim = gs.join(" ");
      const cell = el("figure", "tr-anim-cell" + (gs.length > 1 ? ` tr-anim-seq tr-seq-${Math.min(gs.length, 3)}` : ""));
      gs.forEach((g, i) => {
        const part = el("div", "tr-seq-part");
        part.dataset.trSeq = String(i);
        part.innerHTML = gestureSvg(g, h.ink, { a: "A", b: "B", menu: t(`pt105.menuWord.${g}`) });
        part.appendChild(el("figcaption", "", (gs.length > 1 ? `${i + 1}/${gs.length} · ` : "") + t(`pt105.gesture.${g}${coarsePointer() ? ".touch" : ""}`)));
        cell.appendChild(part);
      });
      anim.appendChild(cell);
      box.appendChild(anim);
    }
    if (h.hidden) {
      const hid = el("div", "tr-hidden");
      hid.dataset.trHidden = "";
      hid.appendChild(el("span", "", h.hidden.text));
      const sb = el("button", "tr-btn", t("pt105.show"));
      sb.type = "button";
      sb.dataset.trShowHidden = "";
      sb.addEventListener("click", () => h.hidden!.show());
      hid.appendChild(sb);
      box.appendChild(hid);
    }
    const said = el("div", "tr-said");
    said.dataset.trSaid = "";
    for (const s of run.said) {
      const p = el("p", s.ok ? "tr-ok" : s.drawn ? "tr-drawn" : "tr-fix", s.text);
      if (s.kind) p.dataset.trFix = s.kind;
      if (s.drawn) p.dataset.trDrawn = "";
      said.appendChild(p);
    }
    box.appendChild(said);
    const acts = el("div", "tr-acts");
    if (!asksOnChange(step)) {
      const hand = el("button", "tr-btn primary", t(run.busy ? "training.asking" : "training.handIn"));
      hand.type = "button";
      hand.dataset.trHandIn = "";
      const blocked = h.handInBlocked ?? null;
      hand.disabled = run.busy || !!blocked;
      hand.title = blocked ?? t(step.tipo === "domanda" ? "training.handInAnswerTitle" : "training.handInTitle");
      if (blocked) hand.dataset.trBlocked = blocked;
      hand.addEventListener("click", () => h.handIn());
      acts.appendChild(hand);
      if (blocked) acts.appendChild(el("span", "tr-why", blocked));
    }
    box.appendChild(acts);
    body.appendChild(box);
    // the explanation and the figure, under the task
    const about = el("div", "tr-about");
    about.dataset.trAbout = "";
    if (step.compito) about.appendChild(el("p", "tr-text", txt(step.testo, lang)));   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
    if (about.childElementCount) body.appendChild(about);
  }
  // the steps done, small
  if (run.done.length) {
    const done = el("details", "tr-done-steps");
    done.appendChild(el("summary", "", t("pt105.stepsDone", { n: run.done.length })));
    for (const d of run.done) {
      const p = el("div", "tr-step tr-step-done");
      p.dataset.trStepDone = String(d.step + 1);
      p.append(el("span", "tr-step-n", `${d.step + 1}/${n}`), el("span", "tr-ok", d.text));
      done.appendChild(p);
    }
    body.appendChild(done);
  }
  const again = el("button", "tr-btn tr-quiet", t("training.restart"));
  again.type = "button";
  again.dataset.trRestart = "";
  again.title = t("training.restartTitle");
  again.addEventListener("click", () => h.restart());
  // MICRO-PT70 (E.D., 18 Dec 2026) · the attempt is the student's: it can be
  // kept as an em.json before «close», «start again» or another lesson take it
  const keep = el("div", "tr-keep");
  keep.appendChild(again);
  if (h.saveAttempt) {
    const save = el("button", "tr-btn tr-quiet", t("training.saveAttempt"));
    save.type = "button";
    save.dataset.trSave = "";
    save.title = t("training.saveAttemptTitle");
    save.addEventListener("click", () => h.saveAttempt!());
    keep.appendChild(save);
    if (h.unsaved) {
      const note = el("span", "tr-hint", t("training.attemptUnsaved"));
      note.dataset.trUnsaved = "";
      keep.appendChild(note);
    }
  }
  body.appendChild(keep);
  body.appendChild(more);
  host.appendChild(body);
}

/** The glow over the rectangles of the pointers (page coordinates). One
 *  element per rectangle, reused; pointer-events none: it never takes a click.
 *  MICRO-PT105 · `pulse`: the place to begin pulses gently until the person
 *  begins (and once more after a while of nothing); else it stays still. */
export function placeGlow(layer: HTMLElement, rects: { x: number; y: number; w: number; h: number; ptr: string }[], pulse = true): void {
  layer.classList.toggle("tr-still", !pulse);
  const have = [...layer.children] as HTMLElement[];
  rects.forEach((r, i) => {
    const g = have[i] ?? layer.appendChild(el("div", "tr-glow"));
    g.style.left = `${Math.round(r.x - 4)}px`;
    g.style.top = `${Math.round(r.y - 4)}px`;
    g.style.width = `${Math.round(r.w + 8)}px`;
    g.style.height = `${Math.round(r.h + 8)}px`;
    g.dataset.trPtr = r.ptr;
  });
  for (const g of have.slice(rects.length)) g.remove();
}

/** MICRO-PT110 · a finger, not a mouse (the iPad): the gestures said as taps */
export function coarsePointer(): boolean {
  try { return typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches; } catch { return false; }
}
