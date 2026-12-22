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
}
export interface Lesson { lezione: string; titolo: Txt; passi: Step[] }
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

// ── the words ───────────────────────────────────────────────────────────────

export interface Said { kind: ConditionKind | null; ok: boolean; text: string }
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
export function feedback(step: Step, results: CondResult[], lang: Lang, t: T, at: "gesture" | "handin", bravo?: Txt | null): Feedback {
  const ok = results.length > 0 && results.every((r) => r.ok);
  if (isSealed(step)) return sealedFeedback(step, results, lang, t, at, ok, bravo);
  if (ok) return { ok, lines: [{ kind: null, ok: true, text: txt(step.bravo, lang) || t("training.bravoDefault") }] };
  const lines: Said[] = [];
  const seen = new Set<string>();
  const said = (r: CondResult) => !r.ok && !(at === "gesture" && !wrongAct(r));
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
function sealedFeedback(step: Step, results: CondResult[], lang: Lang, t: T, at: "gesture" | "handin", ok: boolean, bravo?: Txt | null): Feedback {
  if (ok) return { ok, lines: [{ kind: null, ok: true, text: txt(bravo ?? undefined, lang) || t("training.bravoDefault") }] };
  const lines: Said[] = [];
  const seen = new Set<string>();
  const push = (kind: ConditionKind | null, text: string) => { if (text && !seen.has(text)) { seen.add(text); lines.push({ kind, ok: false, text }); } };
  const shown = results.filter((r) => !r.ok && !(at === "gesture" && !wrongAct(r)));
  for (const r of shown) {
    if (r.kind === "selezione" && r.facts?.wrong) push(r.kind, txt(step.correggi?.selezione, lang));
    else if (r.text) push(r.kind, txt(r.text, lang));
  }
  const silentWrong = shown.find((r) => wrongAct(r) && !r.text && !(r.kind === "selezione" && txt(step.correggi?.selezione, lang)));
  if (silentWrong && !lines.length) push(silentWrong.kind, t("training.fix.sealedWrong"));
  const missing = shown.find((r) => !wrongAct(r));
  if (missing) push(missing.kind, txt(step.aiuto, lang) || t("training.aiutoDefault"));   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
  return { ok, lines };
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
}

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
}

/** The answer of the bridge on the current step: what is said, and whether
 *  the step is passed (then the run moves on; the lesson's last step finishes
 *  it and the progress is written). Gives back `"next" | "finished" | "stay"`. */
export function applyAnswer(run: Run, results: CondResult[], lang: Lang, t: T, at: "gesture" | "handin", bravo?: Txt | null): "next" | "finished" | "stay" {
  const step = currentStep(run);
  if (!step) return "stay";
  const fb = feedback(step, results, lang, t, at, bravo);
  if (!fb.ok) {
    run.said = fb.lines;
    return "stay";
  }
  run.done.push({ step: run.step, text: fb.lines[0]?.text ?? "" });
  run.said = [];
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
  handIn: () => void;
  restart: () => void;
  close: () => void;
  collapse: (shut: boolean) => void;
  /** MICRO-PT70 · «Save my attempt…»: the trial study as an em.json where the
   *  student chooses (absent: no button) */
  saveAttempt?: () => void;
  /** the trial study has changes not saved since the lesson opened (or the last save) */
  unsaved?: boolean;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

/** The panel, drawn again from the run (it is small: a redraw per answer). */
export function renderPanel(host: HTMLElement, run: Run, h: PanelHooks, shut = false): void {
  const { t, lang } = h;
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

  // the lessons of the percorso, with the progress of this computer
  const progress = loadProgress();
  const list = el("ol", "tr-lessons");
  run.pack.lezioni.forEach((l, i) => {
    const li = el("li", "tr-lesson" + (i === run.lesson ? " tr-current" : ""));
    li.dataset.trLesson = l.id;
    const b = el("button", "tr-lesson-btn");
    b.type = "button";
    b.append(el("span", "tr-lesson-title", txt(l.lezione.titolo, lang) || l.id));
    const when = doneOn(progress, run.pack.percorso.percorso, l.id);
    if (when) {
      const d = el("span", "tr-done", "✓ " + when.slice(0, 10));
      d.title = t("training.doneOn", { date: when.slice(0, 10) });
      d.dataset.trDone = when;
      b.append(d);
    }
    b.addEventListener("click", () => h.openLesson(i));
    li.appendChild(b);
    list.appendChild(li);
  });
  host.appendChild(list);

  const lesson = currentLesson(run);
  if (run.bridgeDown) {
    const p = el("p", "tr-bridge", t("training.bridgeDown"));
    p.dataset.trBridgeDown = "";
    host.appendChild(p);
  }
  if (!lesson) {
    host.appendChild(el("p", "tr-hint", t("training.pickLesson")));
    return;
  }
  const body = el("div", "tr-body");
  body.dataset.trLessonOpen = lesson.id;
  const n = lesson.lezione.passi.length;
  for (const d of run.done) {
    const p = el("div", "tr-step tr-step-done");
    p.dataset.trStepDone = String(d.step + 1);
    p.append(el("span", "tr-step-n", `${d.step + 1}/${n}`), el("span", "tr-ok", d.text));
    body.appendChild(p);
  }
  if (run.finished) {
    const end = el("div", "tr-finished");
    end.dataset.trFinished = lesson.id;
    end.appendChild(el("strong", "", t("training.lessonDone")));
    if (run.lesson + 1 < run.pack.lezioni.length) {
      const next = el("button", "tr-btn primary", t("training.nextLesson"));
      next.type = "button";
      next.dataset.trNext = "";
      next.addEventListener("click", () => h.openLesson(run.lesson + 1));
      end.appendChild(next);
    } else end.appendChild(el("span", "tr-hint", t("training.pathDone")));
    body.appendChild(end);
  } else {
    const step = currentStep(run)!;
    const box = el("div", "tr-step tr-step-now");
    box.dataset.trStep = String(run.step + 1);
    box.dataset.trKind = step.tipo;
    const top = el("div", "tr-step-top");
    top.append(el("span", "tr-step-n", `${run.step + 1}/${n}`), el("span", "tr-kind tr-kind-" + step.tipo, t(`training.kind.${step.tipo}`)));
    box.appendChild(top);
    box.appendChild(el("p", "tr-text", txt(step.testo, lang)));
    if (step.immagine) {   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
      const src = lesson.immagini[step.immagine];   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
      if (src) {
        const img = el("img", "tr-img");
        img.src = src;
        img.alt = step.immagine;   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
        box.appendChild(img);
      } else box.appendChild(el("p", "tr-hint", t("training.imageMissing", { name: step.immagine })));   // ALLOW-IT: the keys of the lessons' format (lezione.yaml), not words on screen
    }
    if (step.tipo === "gesto") box.appendChild(el("p", "tr-hint", t("training.gestureHint")));
    const said = el("div", "tr-said");
    said.dataset.trSaid = "";
    for (const s of run.said) {
      const p = el("p", s.ok ? "tr-ok" : "tr-fix", s.text);
      if (s.kind) p.dataset.trFix = s.kind;
      said.appendChild(p);
    }
    box.appendChild(said);
    const acts = el("div", "tr-acts");
    if (!asksOnChange(step)) {
      const hand = el("button", "tr-btn primary", t(run.busy ? "training.asking" : "training.handIn"));
      hand.type = "button";
      hand.dataset.trHandIn = "";
      hand.disabled = run.busy;
      hand.title = t(step.tipo === "domanda" ? "training.handInAnswerTitle" : "training.handInTitle");
      hand.addEventListener("click", () => h.handIn());
      acts.appendChild(hand);
    }
    const again = el("button", "tr-btn", t("training.restart"));
    again.type = "button";
    again.dataset.trRestart = "";
    again.title = t("training.restartTitle");
    again.addEventListener("click", () => h.restart());
    acts.appendChild(again);
    box.appendChild(acts);
    body.appendChild(box);
  }
  // MICRO-PT70 (E.D., 18 Dec 2026) · the attempt is the student's: it can be
  // kept as an em.json before «close», «start again» or another lesson take it
  if (h.saveAttempt) {
    const keep = el("div", "tr-keep");
    const save = el("button", "tr-btn", t("training.saveAttempt"));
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
    body.appendChild(keep);
  }
  host.appendChild(body);
}

/** The glow over the rectangles of the pointers (page coordinates). One
 *  element per rectangle, reused; pointer-events none: it never takes a click. */
export function placeGlow(layer: HTMLElement, rects: { x: number; y: number; w: number; h: number; ptr: string }[]): void {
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
