/**
 * MICRO-PL16-CONSOLE (W13, E.D. 18 Nov 2026) · the Python console.
 *
 * *Strumenti ▸ Console Python…* · beta (behind «Funzioni sperimentali» until
 * MICRO-COR11, 20 Nov 2026; now there for everyone). MICRO-TIL002 (E.D., 20
 * Nov 2026: «mi aspettavo la console come finestra e non come pannello
 * flottante») · a WINDOW TYPE of the shell (`console`), as Blender's Python
 * Console is an editor of an area: any area of any workspace, the type chosen
 * from the head's selector; Window ▸ Python console opens one or brings it
 * forward. Its sister is the Script Editor (`script-editor.ts`), whose «Run
 * Script» runs in the same session and writes here.
 *
 * What is inside: `em` imported, `g = em.graph`, `sel = em.app.selection()` —
 * the bridge's session (W12, `py-session.ts`, `tools/em_py.py`) on the open
 * document. Every `em.write` comes back as ONE undo step with its Log line and
 * the code that ran in the act's DTC (the bridge writes it, D-8): what the
 * console shows of it is the line «scritto».
 *
 *   · RUN — Enter runs a complete line (a line ending in «:» or with a bracket
 *     still open goes on, as in Python's prompt; a block of several lines runs
 *     on an empty last line); ⌘/Ctrl+Enter always runs; Shift+Enter a new line;
 *   · TRY («Prova») — the same code with every `em.write` a proof (`dry_run`
 *     forced by the host): what it WOULD write, node by node, nothing applied;
 *   · HISTORY — this machine's (`~/.s3dgraphy/console_history`, bridge level
 *     82), ↑/↓ on the first/last line, Ctrl+R searches backwards;
 *   · COMPLETION — Tab or Ctrl+Space, as Blender's console (MICRO-SEG02): one
 *     possibility is completed; more → their common start is completed and
 *     the list PRINTED in the output, each with the mark of its kind (module,
 *     class, function, property, value); after «name(» the signature and the
 *     docstring's first lines; inside a string the domain's values (command
 *     ids, node ids and names, node types, epochs). `/py/complete`.
 *     MICRO-SEG09 (E.D., 21 Nov 2026: «voglio poter vedere i diversi
 *     possibili proseguimenti … quando premo due volte Tab, da quella linea in
 *     giù, come avviene in Blender, e in verde») · the FIRST Tab only completes
 *     (the one possibility, or the common start); the SECOND Tab in a row, on
 *     the same text and caret, prints the possibilities under the line, in
 *     columns, in green (`--ok-ink`), the line left as it was. Ctrl+Space is
 *     the double Tab at once. A name completed to «name(» prints its
 *     signature and docstring's first line, in green too;
 *   · COLOURS (MICRO-SEG09 p.1) · the line typed with Python's colours (the
 *     Script Editor's scheme: lezer's tok-* classes), the prompt «>>>»/«...»
 *     its own ink, results (repr) in `--info-ink`, errors and tracebacks in
 *     `--danger`, Python's warnings in `--warn-ink`, the system's words
 *     (welcome, em.help()) faint. Every ink ≥ 4.5:1 on the transcript's
 *     well in both themes (measured in the MICRO's report).
 *
 * Pure of `main.ts`: the page gives a {@link ConsoleHost}; the state lives here
 * so a rebuild of the window (a detach, the language) loses nothing.
 */
import type { PyOutcome, PyProofWire } from "./py-session";
import { pythonLanguage } from "@codemirror/lang-python";
import { classHighlighter, highlightCode } from "@lezer/highlight";

/** what a run's proof says (`em_py.proof_of`) */
export type PyProof = PyProofWire;

export interface HistoryEntry { code: string; at?: string | null; dry_run?: boolean }

export interface ConsoleHost {
  t(key: string, vars?: Record<string, string>): string;
  /** null: ready; else why the console cannot run here (said in the window) */
  unavailable(): Promise<string | null>;
  run(code: string, opts: { dryRun?: boolean; history?: boolean }): Promise<PyOutcome>;
  /** MICRO-SEG02 · the bridge's answer (`/py/complete`): the names with their
   *  kind, the open call's signature; an older host answers plain strings */
  complete(text: string): Promise<string[] | CompleteAnswer>;
  /** this machine's history, the oldest first (empty: none, or an older bridge) */
  history(): Promise<HistoryEntry[]>;
  /** the open document's name (null: none) */
  docName(): string | null;
  /** MICRO-TIL00 · opens an address outside the app: the system browser on
   *  the desktop, a new tab on the web (absent: the link opens as a link) */
  openExternal?(url: string): void;
}

/** MICRO-TIL00 (E.D., 20 Nov 2026) · the `import em` reference, published on
 *  Read the Docs as a sub-project of docs.extendedmatrix.org. The console's
 *  head and Help ▸ «Python API reference» open it. */
export const PYTHON_API_URL = "https://docs.extendedmatrix.org/projects/emstudio-python-api/en/latest/";

export type LineKind = "in" | "out" | "value" | "error" | "warn" | "sys" | "step" | "proof" | "info" | "script" | "complete" | "sig";
export interface Line { kind: LineKind; text: string; dry?: boolean; detail?: string[]; items?: CompleteItem[] }

// ── MICRO-SEG02 p.4 · Tab as in Blender ─────────────────────────────────────
/** What a name is: the mark drawn before it in the list Tab prints. */
export type CompleteKind = "module" | "class" | "function" | "method" | "property" | "value" | "keyword" | "string" | "param" | "";
export interface CompleteItem { text: string; kind: CompleteKind; label?: string; detail?: string }
export interface CompleteSignature { name: string; text: string; doc?: string }
/** MICRO-SEG12 · `callable`: the name before the «.» is a function (nothing to
 *  reach with a dot: call it) */
export interface CompleteAnswer { items: CompleteItem[]; tail?: string; signature?: CompleteSignature; callable?: { name: string; kind: string } }

/** The mark of a kind (its word is `pyc.kind.<kind>`, the mark's title). */
export const KIND_MARK: Record<string, string> = {
  module: "▣", class: "◆", function: "ƒ", method: "ƒ", property: "•", value: "=", keyword: "k", string: "“", param: "⁼",
};

/** An answer of either shape, as items. */
export function asAnswer(a: string[] | CompleteAnswer | null | undefined): CompleteAnswer {
  if (!a) return { items: [] };
  if (Array.isArray(a)) return { items: a.map((x) => ({ text: x, kind: "" as CompleteKind })) };
  return { items: a.items ?? [], ...(a.tail !== undefined ? { tail: a.tail } : {}), ...(a.signature ? { signature: a.signature } : {}),
           ...(a.callable ? { callable: a.callable } : {}) };
}

/** What Tab does (Blender's console): one possibility → it is completed; more
 *  → the common start is completed AND the list is printed in the output; a
 *  call open after a name → its signature and docstring printed. */
export function tabOutcome(before: string, answer: string[] | CompleteAnswer): {
  replace: string | null; tail: string; list: CompleteItem[]; signature: CompleteSignature | null;
} {
  const a = asAnswer(answer);
  const tail = a.tail ?? completionTail(before);
  const seen = new Set<string>();
  const items = a.items.filter((i) => !seen.has(i.text) && !!seen.add(i.text));
  const sig = a.signature ?? null;
  if (!items.length) return { replace: null, tail, list: [], signature: sig };
  if (items.length === 1) return { replace: items[0].text, tail, list: [], signature: sig };
  const p = commonPrefix(items.map((i) => i.text));
  return { replace: p.length > tail.length ? p : null, tail, list: items, signature: sig };
}

/** The list Tab prints: each possibility's mark (what kind it is: ƒ a
 *  function…), its name (the last part of a dotted name, as Blender prints
 *  it) WHOLE, and what it is. MICRO-SEG14 p.3 (E.D., 21 Nov 2026: «ci può
 *  stare che sia verboso e dica cosa è anche con simboli (tipo function), non
 *  è male») · the description is back beside the name, SEG12 had taken it
 *  away: it may be shortened (`shortDetail`), the name never. */
export function completeLines(list: CompleteItem[]): Line[] {
  if (!list.length) return [];
  return [{ kind: "complete", text: "", items: list.map((i) => ({ ...i, label: i.label ?? (i.text.split(".").pop() ?? i.text).replace(/\($/, "") })) }];
}

/** MICRO-SEG14 p.3 · a description as the list says it: its first line, its
 *  first sentence, at most `max` characters cut at a word with «…» (the
 *  whole text stays in the row's tooltip). */
export const DETAIL_MAX = 72;
export function shortDetail(d: string | undefined, max = DETAIL_MAX): string {
  if (!d) return "";
  let s = d.split("\n").find((x) => x.trim())?.trim() ?? "";
  const dot = s.search(/[.!?](\s|$)/);
  if (dot > 0) s = s.slice(0, dot + 1);
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const sp = cut.lastIndexOf(" ");
  // (a docstring's own «…» at the cut is not doubled)
  return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,;:…]+$/, "")}…`;
}

/** MICRO-SEG12 · the columns' width: the longest name, its mark and a gap
 *  (in `ch` of the transcript's monospace font), so no name is ever cut. */
export function columnWidth(items: CompleteItem[]): number {
  return Math.max(8, ...items.map((i) => (i.label ?? i.text).length)) + 4;
}

/** MICRO-SEG09 · Tab pressed again on the same text, caret where the first
 *  left it: the second Tab of a double Tab (Blender, a shell). */
export interface TabMark { value: string; caret: number }
export function isSecondTab(last: TabMark | null, value: string, caret: number): boolean {
  return !!last && last.value === value && last.caret === caret;
}

/** MICRO-SEG09 p.1 · a run's printed text, cut where its kind changes: a
 *  Python traceback (from «Traceback (most recent call last):» to its last
 *  line «XError: …») is an error, a warning of Python's `warnings`
 *  («file:line: SomethingWarning: …» and the source line under it) a
 *  warning, the rest plain output. */
export function splitOutput(text: string): Line[] {
  const rows = text.replace(/\n$/, "").split("\n");
  const kinds: LineKind[] = [];
  let inTb = false;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (/^Traceback \(most recent call last\):/.test(r)) inTb = true;
    if (inTb) {
      kinds.push("error");
      // the traceback ends at its first unindented line after the header
      if (!/^Traceback/.test(r) && !/^\s/.test(r) && r.trim()) inTb = false;
      continue;
    }
    if (/^\S.*:\d+: \w*Warning: /.test(r) || /^\w*Warning: /.test(r)) {
      kinds.push("warn");
      // `warnings` prints the offending source line indented under it
      if (i + 1 < rows.length && /^\s+\S/.test(rows[i + 1])) { kinds.push("warn"); i++; }
      continue;
    }
    kinds.push("out");
  }
  const out: Line[] = [];
  let j = 0;
  for (let i = 0; i < rows.length; i++) {
    if (i && kinds[i] !== kinds[i - 1]) {
      out.push({ kind: kinds[i - 1], text: rows.slice(j, i).join("\n") });
      j = i;
    }
  }
  if (rows.length) out.push({ kind: kinds[rows.length - 1], text: rows.slice(j).join("\n") });
  return out.filter((l) => l.kind !== "out" || l.text !== "" || out.length === 1);
}

/** MICRO-SEG09 p.1 · code as Python's prompt shows it, in pieces: the prompt
 *  («>>> » on the first line, «... » after), then the code's tokens with
 *  the classes of lezer's `classHighlighter` (the Script Editor's colours). */
export interface CodePiece { text: string; cls: string }
export function highlightEcho(code: string): CodePiece[] {
  const src = code.replace(/\s+$/, "");
  const out: CodePiece[] = [{ text: ">>> ", cls: "pyc-ps" }];
  let tree;
  try { tree = pythonLanguage.parser.parse(src); }
  catch { out.push({ text: src.split("\n").join("\n... "), cls: "" }); return out; }
  highlightCode(src, tree, classHighlighter,
    (text, cls) => { if (text) out.push({ text, cls }); },
    () => { out.push({ text: "\n", cls: "" }, { text: "... ", cls: "pyc-ps" }); });
  return out;
}

/** `em.help()` (or `em.help(x)`): what it prints is the system's words. */
export function isHelp(code: string): boolean {
  return /^\s*em\.help\([^\n]*\)\s*$/.test(code);
}

/** the console's memory while the page lives */
export interface ConsoleState {
  lines: Line[];
  history: string[];
  historyLoaded: boolean;
  /** -1: the draft; else the index into `history` shown in the input */
  at: number;
  draft: string;
  busy: boolean;
  /** Ctrl+R: the query, and the index of the match shown */
  search: { query: string; at: number } | null;
  /** MICRO-TIL002 · the console windows showing this state (one per area):
   *  a line added anywhere (a script run from the editor) reaches them all */
  views: Set<ConsoleView>;
}

/** What a mounted console answers to (see {@link appendLines}). */
export interface ConsoleView {
  added(ls: Line[], dropped: number): void;
  cleared(): void;
  busy(on: boolean): void;
}

/** the bridge level of the console's history and proofs (/py/history) */
export const CONSOLE_LEVEL = 82;
export const LINES_MAX = 500;
export const HISTORY_KEEP = 1000;

export function newConsoleState(): ConsoleState {
  return { lines: [], history: [], historyLoaded: false, at: -1, draft: "", busy: false, search: null, views: new Set() };
}

/** MICRO-TIL002 · lines into the console's memory and into every console
 *  window showing it (the editor's «Run Script» writes here). */
export function appendLines(state: ConsoleState, ls: Line[]): void {
  if (!ls.length) return;
  state.lines.push(...ls);
  const over = Math.max(0, state.lines.length - LINES_MAX);
  if (over) state.lines.splice(0, over);
  for (const v of state.views) v.added(ls, over);
}

/** Every console window emptied (Ctrl/⌘+L, «Pulisci»). */
export function clearLines(state: ConsoleState): void {
  state.lines = [];
  for (const v of state.views) v.cleared();
}

/** A run going on (from the console or from the editor): every window says so. */
export function setConsoleBusy(state: ConsoleState, on: boolean): void {
  state.busy = on;
  for (const v of state.views) v.busy(on);
}

// ── pure pieces ─────────────────────────────────────────────────────────────

/** Brackets and strings still open at the end of `code` (comments skipped). */
export function openBrackets(code: string): number {
  let depth = 0;
  let quote: string | null = null;
  let triple = false;
  for (let i = 0; i < code.length; i++) {
    const c = code[i];
    if (quote) {
      if (c === "\\") { i++; continue; }
      if (triple) {
        if (code.startsWith(quote.repeat(3), i)) { quote = null; triple = false; i += 2; }
      } else if (c === quote) quote = null;
      else if (c === "\n") quote = null;   // an unterminated string: Python says so
      continue;
    }
    if (c === "#") { while (i < code.length && code[i] !== "\n") i++; continue; }
    if (c === "'" || c === '"') {
      if (code.startsWith(c.repeat(3), i)) { quote = c; triple = true; i += 2; } else quote = c;
      continue;
    }
    if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") depth = Math.max(0, depth - 1);
  }
  return depth + (quote && triple ? 1 : 0);
}

/** Enter runs the code, as Python's prompt does: a single complete line runs;
 *  a line ending in «:» or «\», or with a bracket open, goes on; a block of
 *  several lines runs once its last line is empty. */
export function enterRuns(code: string): boolean {
  if (!code.trim()) return false;
  if (openBrackets(code) > 0) return false;
  const lines = code.split("\n");
  const last = lines[lines.length - 1];
  if (lines.length === 1) return !/[:\\]\s*$/.test(last.replace(/#.*$/, ""));
  return last.trim() === "";
}

/** The part of `before` a completion replaces: inside an open string the text
 *  after its quote, else the dotted name at the end (the bridge's rule). */
export function completionTail(before: string): string {
  const m = /(["'])([^"']*)$/.exec(before);
  if (m && before.split(m[1]).length % 2 === 0) return m[2];
  return /[A-Za-z_][\w.]*$/.exec(before)?.[0] ?? "";
}

/** The longest start every string shares. */
export function commonPrefix(xs: string[]): string {
  if (!xs.length) return "";
  let p = xs[0];
  for (const x of xs.slice(1)) {
    let i = 0;
    while (i < p.length && i < x.length && p[i] === x[i]) i++;
    p = p.slice(0, i);
  }
  return p;
}

/** What Tab does with the bridge's matches: the text that replaces the tail
 *  (the one match, else their common start when it is longer), and the list
 *  to show when there is more than one. */
export function completeWith(before: string, matches: string[]): { replace: string | null; tail: string; list: string[] } {
  const tail = completionTail(before);
  const ms = [...new Set(matches)];
  if (!ms.length) return { replace: null, tail, list: [] };
  if (ms.length === 1) return { replace: ms[0], tail, list: [] };
  const p = commonPrefix(ms);
  return { replace: p.length > tail.length ? p : null, tail, list: ms };
}

/** Ctrl+R: the newest entry before `from` (exclusive; -1 = from the newest)
 *  that contains `query`, else -1. */
export function searchBack(history: string[], query: string, from = -1): number {
  const start = from < 0 ? history.length - 1 : from - 1;
  if (!query) return start >= 0 ? start : -1;
  const q = query.toLowerCase();
  for (let i = start; i >= 0; i--) if (history[i].toLowerCase().includes(q)) return i;
  return -1;
}

/** The history, one more entry (not twice the same code in a row). */
export function pushHistory(history: string[], code: string): string[] {
  const c = code.replace(/\s+$/, "");
  if (!c.trim() || history[history.length - 1] === c) return history;
  const out = [...history, c];
  return out.length > HISTORY_KEEP ? out.slice(out.length - HISTORY_KEEP) : out;
}

/** ↑ and ↓: where the history goes from `at` (-1 = the draft); null: stay. */
export function historyStep(len: number, at: number, dir: -1 | 1): number | null {
  if (!len) return null;
  if (dir < 0) {
    if (at === -1) return len - 1;
    return at > 0 ? at - 1 : null;
  }
  if (at === -1) return null;
  return at < len - 1 ? at + 1 : -1;
}

/** The code echoed as Python's prompt shows it. */
export function echo(code: string): string {
  return code.replace(/\s+$/, "").split("\n").map((l, i) => (i ? "... " : ">>> ") + l).join("\n");
}

function opText(o: Record<string, unknown>): string {
  const show = (v: unknown): string => {
    const s = typeof v === "string" ? JSON.stringify(v) : JSON.stringify(v ?? null);
    return s.length > 80 ? s.slice(0, 77) + "…" : s;
  };
  if (o.op === "update_field") return o.remove ? `~ ${o.node_id} ${o.field} ∅` : `~ ${o.node_id} ${o.field} = ${show(o.value)}`;
  if (o.op === "remove_node") return `− ${o.id}`;
  if (o.op === "remove_edge") return o.id ? `− ${o.id}` : `− ${o.source} —${o.edge_type ?? "?"}→ ${o.target}`;
  return JSON.stringify(o);
}

/** A proof, line by line: what it would add, change, remove. */
export function proofLines(p: PyProof): string[] {
  const out: string[] = [];
  for (const n of p.nodes) out.push(`+ ${n.id}${n.type ? ` (${n.type})` : ""}${n.name && n.name !== n.id ? ` ${n.name}` : ""}`);
  for (const e of p.edges) out.push(`+ ${e.source} —${e.type}→ ${e.target}`);
  for (const o of p.ops) out.push(opText(o));
  const shown = p.nodes.length + p.edges.length + p.ops.length;
  const all = p.counts.nodes + p.counts.edges + p.counts.ops;
  if (all > shown) out.push(`… +${all - shown}`);
  return out;
}

/** What a run shows, after its echo. */
export function outcomeLines(o: PyOutcome, t: ConsoleHost["t"], dry: boolean): Line[] {
  const out: Line[] = [];
  if (o.output) out.push(...splitOutput(o.output));
  for (const s of o.steps ?? [])
    out.push({ kind: "step", text: t(s.volatile ? "pyc.stepProposal" : "pyc.step", { label: s.label, n: String(s.ids?.length ?? 0) })
      + (s.refused?.length ? ` · ${t("py.partial", { n: String(s.refused.length) })}` : "") });
  for (const p of o.proofs ?? [])
    out.push({ kind: "proof", dry: true, text: t("pyc.proof", { label: p.label, nodes: String(p.counts.nodes),
      edges: String(p.counts.edges), ops: String(p.counts.ops) }), detail: proofLines(p) });
  if (o.value !== undefined && o.value !== null) out.push({ kind: "value", text: o.value });
  // the error's words once: a traceback printed already ends with them
  const last = out[out.length - 1];
  if (!o.ok && !(last?.kind === "error" && o.error && last.text.trimEnd().endsWith(o.error.trim())))
    out.push({ kind: "error", text: o.error || o.status });
  else if (dry && !(o.proofs ?? []).length && !(o.steps ?? []).length) out.push({ kind: "info", text: t("pyc.proofNone") });
  return out;
}

// ── the window ──────────────────────────────────────────────────────────────

type El = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => HTMLElementTagNameMap[K];
function maker(doc: Document): El {
  return (tag, cls, text) => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
}

function lineEl(el: El, l: Line, t: ConsoleHost["t"]): HTMLElement {
  const row = el("div", `pyc-line pyc-k-${l.kind}${l.dry ? " pyc-dry" : ""}`);
  if (l.kind === "in" && l.dry) row.append(el("span", "pyc-tag", t("pyc.tagTry")));
  // MICRO-SEG02 · Tab's list: a mark per kind, the name, what it is
  if (l.kind === "complete" && l.items?.length) {
    const grid = el("div", "pyc-matches");
    // MICRO-SEG14 p.3 · with descriptions: one possibility per row, the names
    // in a column as wide as the longest (never cut), what it is beside;
    // without any (a wheel without docstrings): SEG12's columns of names
    const described = l.items.some((i) => !!i.detail);
    grid.classList.toggle("pyc-described", described);
    grid.style.setProperty("--pyc-colw", `${columnWidth(l.items)}ch`);
    grid.style.setProperty("--pyc-namew", `${Math.max(...l.items.map((i) => (i.label ?? i.text).length)) + 1}ch`);
    for (const it of l.items) {
      const r = el("div", `pyc-m pyc-mk-${it.kind || "none"}`);
      r.dataset.kind = it.kind || "";
      const mark = el("span", "pyc-mark", KIND_MARK[it.kind] ?? "·");
      if (it.kind) mark.title = t(`pyc.kind.${it.kind}`);
      r.append(mark, el("span", "pyc-mname", it.label ?? it.text));
      if (described) {
        const d = el("span", "pyc-mdetail", shortDetail(it.detail));
        if (it.detail) r.title = `${it.kind ? `${t(`pyc.kind.${it.kind}`)} · ` : ""}${it.label ?? it.text} — ${it.detail}`;
        r.append(d);
      }
      grid.append(r);
    }
    row.append(grid);
    return row;
  }
  if (l.kind === "in" && /^>>> /.test(l.text)) {
    // MICRO-SEG09 · the echo with Python's colours (the text without prompts
    // is the code: «>>> » and «... » are four characters each)
    const code = l.text.split("\n").map((x) => x.slice(4)).join("\n");
    const span = el("span", "pyc-text pyc-code");
    for (const p of highlightEcho(code)) {
      span.append(el("span", p.cls, p.text));
    }
    row.append(span);
  } else row.append(el("span", "pyc-text", l.text));
  if (l.detail?.length) {
    const d = el("div", "pyc-detail");
    for (const x of l.detail) d.append(el("div", "", x));
    row.append(d);
  }
  return row;
}

/**
 * The window's content. Built from `state` whenever the window is rebuilt; a
 * run, a completion, the history move the elements in place (no rebuild
 * under the person typing). (Kept for the callers that only want the element;
 * a window of the shell uses {@link mountConsole}, which gives it back.)
 */
export function consoleContent(doc: Document, host: ConsoleHost, state: ConsoleState): HTMLElement {
  return mountConsole(doc, host, state).root;
}

/** MICRO-TIL002 · a console in an area: its element, and how to take it down
 *  (it stops listening to the shared lines). */
export function mountConsole(doc: Document, host: ConsoleHost, state: ConsoleState,
                             opts: { focus?: boolean } = {}): { root: HTMLElement; destroy(): void; focus(): void; recheck(): Promise<void> } {
  const t = host.t;
  const el = maker(doc);
  const root = el("div", "pyc");
  root.dataset.pyConsole = "1";

  const head = el("div", "pyc-head");
  const where = el("span", "pyc-where", host.docName() ? t("pyc.on", { doc: host.docName()! }) : t("pyc.noDoc"));
  // MICRO-TIL002 · what the floating window said in its «?», said on its head
  where.title = t("pyc.helpText");
  const note = el("span", "pyc-note beta-mark", t("ui.beta"));
  note.dataset.beta = "1";
  note.title = t("ui.betaTip");
  // MICRO-TIL00 · the reference of what `em` offers, one click from the prompt
  const api = el("a", "pyc-api", t("help.pythonApi"));
  api.href = PYTHON_API_URL;
  api.target = "_blank";
  api.rel = "noopener";
  api.title = t("help.pythonApiTitle");
  api.dataset.pyc = "api";
  if (host.openExternal) api.addEventListener("click", (e) => { e.preventDefault(); host.openExternal!(PYTHON_API_URL); });
  head.append(where, note, api);

  const out = el("div", "pyc-out");
  out.setAttribute("role", "log");
  out.setAttribute("aria-live", "polite");
  if (!state.lines.length) out.append(lineEl(el, { kind: "info", text: t("pyc.welcome") }, t));
  for (const l of state.lines) out.append(lineEl(el, l, t));

  const searchRow = el("div", "pyc-search");
  searchRow.hidden = !state.search;
  const searchLabel = el("span", "pyc-search-l", t("pyc.search"));
  const searchIn = el("input", "pyc-search-in");
  searchIn.type = "text";
  searchIn.spellcheck = false;
  searchIn.value = state.search?.query ?? "";
  searchRow.append(searchLabel, searchIn);

  const input = el("textarea", "pyc-input");
  input.rows = 3;
  input.spellcheck = false;
  input.autocapitalize = "off";
  input.setAttribute("autocomplete", "off");
  input.placeholder = t("pyc.placeholder");
  input.value = state.at >= 0 ? state.history[state.at] ?? "" : state.draft;

  const bar = el("div", "pyc-bar");
  const btn = (label: string, title: string, fn: () => void, cls = ""): HTMLButtonElement => {
    const b = el("button", cls, label);
    b.type = "button";
    b.title = title;
    b.addEventListener("click", fn);
    return b;
  };
  const runB = btn(t("pyc.run"), t("pyc.runTitle"), () => void go(false), "primary");
  const tryB = btn(t("pyc.try"), t("pyc.tryTitle"), () => void go(true));
  const helpB = btn(t("pyc.help"), t("pyc.helpTitle"), () => void go(false, "em.help()", false));
  const clearB = btn(t("pyc.clear"), t("pyc.clearTitle"), () => clearLines(state));
  runB.dataset.pyc = "run"; tryB.dataset.pyc = "try"; helpB.dataset.pyc = "help"; clearB.dataset.pyc = "clear";
  const status = el("span", "pyc-status");
  bar.append(runB, tryB, helpB, clearB, status);
  // MICRO-SEG12 · nothing between the transcript and the prompt: the ephemeral
  // hints («N possibilities · Tab again») are said in the status, under it
  root.append(head, out, searchRow, input, bar);

  const scrollDown = (): void => { out.scrollTop = out.scrollHeight; };
  // the welcome line is not a line of the state: the first real one takes its place
  let welcome = !state.lines.length;
  // MICRO-SEG12 · where the last thing a Tab PRINTED was asked: Tab again on
  // the same line and caret prints nothing twice (it says so in the status)
  let lastPrinted: TabMark | null = null;
  const view: ConsoleView = {
    added(ls, dropped) {
      if (welcome) { out.replaceChildren(); welcome = false; }
      for (const l of ls) out.append(lineEl(el, l, t));
      for (let i = 0; i < dropped; i++) out.firstElementChild?.remove();
      scrollDown();
    },
    cleared() { out.replaceChildren(); welcome = false; lastPrinted = null; },
    busy() { paintStatus(); },
  };
  state.views.add(view);
  const add = (ls: Line[]): void => appendLines(state, ls);
  const setBusy = (on: boolean): void => setConsoleBusy(state, on);
  const setInput = (v: string): void => {
    input.value = v;
    input.selectionStart = input.selectionEnd = v.length;
  };

  // MICRO-SEG12 (E.D., 21 Nov 2026: «Open a document…» with Templu Mare v11
  // open, after two restarts) · the status line says ONE thing: a run going
  // on, else why the console cannot run, else a hint of the Tab. `why` was
  // asked once, when the window was built: a console restored with its
  // workspace is built BEFORE the document opens, and it stayed «no
  // document» for good. Now it is asked again whenever the page says the
  // document changed (`recheck`), when the prompt takes the focus, at a Tab
  // and at a run.
  let why: string | null = null;
  let hintText = "";
  let hintTimer: ReturnType<typeof setTimeout> | null = null;
  function paintStatus(): void {
    const off = state.busy || !!why;
    for (const b of [runB, tryB, helpB]) b.disabled = off;
    status.textContent = state.busy ? t("pyc.running") : why ?? hintText;
    status.classList.toggle("pyc-why", !state.busy && !!why);
    status.classList.toggle("pyc-hint", !state.busy && !why && !!hintText);
  }
  const hideList = (): void => {
    if (hintTimer) clearTimeout(hintTimer);
    hintTimer = null;
    if (hintText) { hintText = ""; paintStatus(); }
  };
  async function recheck(): Promise<void> {
    const w = await host.unavailable().catch((e) => String((e as Error)?.message ?? e));
    why = w;
    where.textContent = host.docName() ? t("pyc.on", { doc: host.docName()! }) : t("pyc.noDoc");
    paintStatus();
    if (!w) await loadHistory();
  }
  async function loadHistory(): Promise<void> {
    if (!state.historyLoaded) {
      state.historyLoaded = true;
      const h = await host.history().catch(() => []);
      // the machine's first, then what this page ran before it answered
      let merged: string[] = [];
      for (const e of h) merged = pushHistory(merged, e.code);
      for (const c of state.history) merged = pushHistory(merged, c);
      state.history = merged;
    }
  }
  void recheck();
  if (state.busy) paintStatus();
  input.addEventListener("focus", () => { if (why) void recheck(); });

  async function go(dry: boolean, code = input.value, keep = true): Promise<void> {
    if (state.busy || !code.trim()) return;
    await recheck();
    if (why) { add([{ kind: "error", text: why }]); return; }
    hideList();
    lastPrinted = null;
    if (keep) {
      state.history = pushHistory(state.history, code);
      state.at = -1;
      state.draft = "";
      setInput("");
    }
    add([{ kind: "in", text: echo(code), dry }]);
    setBusy(true);
    try {
      const o = await host.run(code.replace(/\s+$/, ""), { dryRun: dry, history: keep });
      const ls = outcomeLines(o, t, dry);
      // MICRO-SEG09 · em.help() is the system speaking: its text faint
      add(isHelp(code) ? ls.map((l) => (l.kind === "out" ? { ...l, kind: "sys" as LineKind } : l)) : ls);
    } catch (e) {
      add([{ kind: "error", text: String((e as Error)?.message ?? e) }]);
    } finally {
      setBusy(false);
      input.focus();
    }
  }

  // MICRO-SEG09 · where the last Tab left the line: a Tab again on the same
  // text and caret is the second of a double Tab
  let lastTab: TabMark | null = null;
  const sigLine = (sg: CompleteSignature): Line => ({ kind: "sig", text: sg.text, ...(sg.doc ? { detail: [sg.doc] } : {}) });
  const hint = (text: string): void => {
    hideList();
    hintText = text;
    paintStatus();
    hintTimer = setTimeout(hideList, 2400);
  };

  /** Tab (`both` = Ctrl+Space, the double Tab at once). */
  async function tab(both = false): Promise<void> {
    const pos = input.selectionStart ?? input.value.length;
    const before = input.value.slice(0, pos);
    const lineStart = before.slice(before.lastIndexOf("\n") + 1);
    if (!lineStart.trim()) { input.setRangeText("    ", pos, pos, "end"); lastTab = null; return; }
    // MICRO-SEG12 · the line as it was when its list (or signature) was printed
    if (isSecondTab(lastPrinted, input.value, pos)) { hint(t("pyc.tabShown")); return; }
    if (why) await recheck();
    const second = both || isSecondTab(lastTab, input.value, pos);
    // MICRO-SEG02 · the whole text before the cursor: a call opened on an
    // earlier line is still the call the cursor is in
    const answer = await host.complete(before).catch(() => [] as string[]);
    // typed on while the bridge answered: this Tab is stale
    if (input.value.slice(0, pos) !== before) return;
    const a = asAnswer(answer);
    const c = tabOutcome(before, answer);
    if (c.replace != null) {
      input.setRangeText(c.replace, pos - c.tail.length, pos, "end");
      state.draft = state.at < 0 ? input.value : state.draft;
    }
    hideList();
    const caret = input.selectionStart ?? input.value.length;
    // as Blender: the possibilities, and a call's signature, PRINTED under the
    // line — on the second Tab; the first only completes
    const ls: Line[] = [];
    // the signature of the callable named before the caret (as after its «(»)
    const sigOf = async (upTo: string): Promise<CompleteSignature | null> =>
      asAnswer(await host.complete(upTo.endsWith("(") ? upTo : upTo + "(").catch(() => [] as string[])).signature ?? null;
    if (second && c.list.length) {
      ls.push(...completeLines(c.list.slice(0, 200)));
      if (c.list.length > 200) ls.push({ kind: "complete", text: `… +${c.list.length - 200}` });
      const upTo = input.value.slice(0, caret);
      const named = completionTail(upTo);
      // «g.node» with g.node( and g.nodes( possible: the one named is a function too
      const sg = c.signature ?? (named && c.list.some((i) => i.text === named + "(") ? await sigOf(upTo) : null);
      if (sg) ls.push(sigLine(sg));
    } else if (c.signature && !c.list.length && (c.replace == null || second)) {
      ls.push(sigLine(c.signature));   // nothing to complete: what the call wants
    } else if (c.list.length === 0 && c.replace != null && /\($/.test(c.replace)) {
      // a name completed to «name(»: its signature at once, as after a «(»
      const sg = await sigOf(input.value.slice(0, caret));
      if (sg) ls.push(sigLine(sg));
    } else if (second && a.items.length === 1 && c.list.length === 0) {
      // MICRO-SEG12 · the one possibility, Tab again: what it is (its description)
      const one = a.items[0];
      const label = one.label ?? (one.text.split(".").pop() ?? one.text);
      ls.push({ kind: "sig", text: label, ...(one.detail ? { detail: [one.detail] } : {}) });
    } else if (!a.items.length && a.callable) {
      // MICRO-SEG12 · «em.graph.chronology.»: a function has nothing after a dot
      ls.push({ kind: "sig", text: t("pyc.callableDot", { name: a.callable.name }) });
    }
    if (ls.length) {
      add([{ kind: "in", text: echo(input.value) }, ...ls]);
      lastTab = null;
      lastPrinted = { value: input.value, caret: input.selectionStart ?? input.value.length };
      input.focus();
      return;
    }
    lastTab = { value: input.value, caret };
    if (c.list.length > 1) hint(t("pyc.tabAgain", { n: String(c.list.length) }));
    else if (c.replace == null) hint(t("pyc.noMatch"));
  }

  // MICRO-SEG12 · Tabs one after the other: on a big document the bridge's
  // first answer takes a while, and a second Tab pressed meanwhile is the
  // SECOND of a double Tab (it ran as another first, and printed nothing)
  let tabChain: Promise<void> = Promise.resolve();
  const queueTab = (both: boolean): void => {
    // at the start of a line Tab indents, at once
    const pos = input.selectionStart ?? input.value.length;
    const before = input.value.slice(0, pos);
    if (!both && !before.slice(before.lastIndexOf("\n") + 1).trim()) { input.setRangeText("    ", pos, pos, "end"); lastTab = null; return; }
    tabChain = tabChain.then(() => tab(both)).catch(() => {});
  };

  const showSearch = (): void => {
    const s = state.search;
    if (!s) return;
    searchLabel.textContent = s.at < 0 && s.query ? t("pyc.searchNone") : t("pyc.search");
    if (s.at >= 0) setInput(state.history[s.at]);
  };
  const openSearch = (): void => {
    if (state.search) {
      // Ctrl+R again: an older match
      const at = searchBack(state.history, state.search.query, state.search.at < 0 ? -1 : state.search.at);
      if (at >= 0) state.search.at = at;
      showSearch();
      return;
    }
    state.search = { query: "", at: -1 };
    searchRow.hidden = false;
    searchIn.value = "";
    searchIn.focus();
    showSearch();
  };
  const closeSearch = (accept: boolean): void => {
    const s = state.search;
    state.search = null;
    searchRow.hidden = true;
    if (accept && s && s.at >= 0) { state.at = -1; state.draft = state.history[s.at]; setInput(state.draft); }
    else setInput(state.at >= 0 ? state.history[state.at] : state.draft);
    input.focus();
  };
  searchIn.addEventListener("input", () => {
    if (!state.search) return;
    state.search.query = searchIn.value;
    state.search.at = searchBack(state.history, searchIn.value);
    showSearch();
  });
  searchIn.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); closeSearch(false); }
    else if (ev.key === "Enter") { ev.preventDefault(); closeSearch(true); }
    else if ((ev.key === "r" || ev.key === "R") && ev.ctrlKey) { ev.preventDefault(); openSearch(); }
  });

  input.addEventListener("input", () => {
    if (state.at >= 0) state.at = -1;   // an entry of the history edited: it is the draft now
    state.draft = input.value;
    lastPrinted = null;
    hideList();
  });
  input.addEventListener("keydown", (ev) => {
    // the console keeps its keys: none reaches the page's shortcuts
    ev.stopPropagation();
    const v = input.value;
    const pos = input.selectionStart ?? 0;
    if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey)) { ev.preventDefault(); void go(ev.shiftKey); return; }
    if (ev.key === "Enter" && !ev.shiftKey && !ev.altKey && pos === v.length && enterRuns(v)) { ev.preventDefault(); void go(false); return; }
    if (ev.key === "Tab" && !ev.shiftKey) { ev.preventDefault(); queueTab(false); return; }
    // MICRO-SEG02 · Ctrl+Space (for whom Tab is taken) = the double Tab (MICRO-SEG09)
    if ((ev.key === " " || ev.code === "Space") && ev.ctrlKey && !ev.metaKey && !ev.altKey) { ev.preventDefault(); queueTab(true); return; }
    if (ev.key === "Escape") { if (hintText) { ev.preventDefault(); hideList(); } return; }
    if ((ev.key === "r" || ev.key === "R") && ev.ctrlKey && !ev.metaKey) { ev.preventDefault(); openSearch(); return; }
    // Ctrl+L, and ⌘L on the Mac (MICRO-TIL002)
    if ((ev.key === "l" || ev.key === "L") && (ev.ctrlKey || ev.metaKey) && !ev.altKey) { ev.preventDefault(); clearB.click(); return; }
    const firstLine = !v.slice(0, pos).includes("\n");
    const lastLine = !v.slice(pos).includes("\n");
    if ((ev.key === "ArrowUp" && firstLine) || (ev.key === "ArrowDown" && lastLine)) {
      const next = historyStep(state.history.length, state.at, ev.key === "ArrowUp" ? -1 : 1);
      if (next === null) return;
      ev.preventDefault();
      if (state.at === -1) state.draft = v;
      state.at = next;
      setInput(next >= 0 ? state.history[next] : state.draft);
    }
  });
  // keys typed in the transcript or on the buttons stay in the console too
  root.addEventListener("keydown", (ev) => ev.stopPropagation());

  // a window of the shell takes the keys only when asked (Window ▸ Python
  // console): a workspace opening does not steal them from the canvas
  const focus = (): void => { if (!state.search) input.focus(); else searchIn.focus(); };
  setTimeout(() => { scrollDown(); if (opts.focus !== false) focus(); }, 0);
  return { root, destroy() { state.views.delete(view); if (hintTimer) clearTimeout(hintTimer); }, focus, recheck };
}
