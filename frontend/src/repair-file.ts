/**
 * MICRO-RIP3 · «REPAIR THE FILE…» (E.D., 25 Dec 2026: «Va implementato
 * strumento di riparazione del file!»).
 *
 * The repairer is s3Dgraphy's (`s3dgraphy.repair`, MICRO-RIP1), reached through
 * the bridge (`POST /repair/check`, `/repair/make`, tools/em_repair.py); a room
 * of a node is repaired by the node (MICRO-RIP2, `/v1/rooms/{id}/repair…`).
 * No JavaScript port of the repairer (invariant 2): this module only SHOWS what
 * the repairer found and made, gathers the person's choices and hands the
 * bytes on.
 *
 * The window: the faults in order of gravity, in words; for each its cure —
 * already chosen when it is safe, to choose when it touches the content; a good
 * copy beside (found, or pointed to); what is saved and WHAT IS LOST, BY NAME.
 * The outcome is a NEW file beside the old one (`<name>_repaired.em.json`, a
 * number when that exists), opened at once; the original stays as it is.
 *
 * The page's glue (reading bytes, the bridge, the desktop's disk, the node) is
 * injected by main.ts; the pure helpers are exported for check-repair-file.
 */
import { t, tn } from "./i18n";

// ── the repairer's answer (s3dgraphy.repair `as_dict()`) ────────────────────

export type Severity = "does_not_open" | "opens_with_losses" | "to_review";
export const SEVERITIES: Severity[] = ["does_not_open", "opens_with_losses", "to_review"];

export interface RepairWhere {
  offset?: number; line?: number; column?: number;
  graph_id?: string; item_id?: string; path?: Array<string | number>;
}
export interface RepairFinding {
  code: string; key: string; severity: Severity; message: string;
  where?: RepairWhere; cure?: string; choices?: string[];
}
export interface RepairAction { code: string; message: string; where?: RepairWhere; choice?: string; source?: "file" | "reference" }
export interface RepairLoss { code: string; what: string; where?: RepairWhere }
export interface RepairRemnant { code: string; reason: string; where?: RepairWhere; text?: string; value?: unknown }
export interface RepairResult {
  changed: boolean; opens: boolean;
  findings: RepairFinding[]; actions: RepairAction[]; lost: RepairLoss[];
  remnants: RepairRemnant[]; pending: RepairFinding[];
  invalid_signatures: Array<{ what: string; where?: RepairWhere; value?: unknown }>;
}
export interface GraphHolds { name: string; nodes: number; edges: number; unnamed: number }
export interface RepairMade {
  ok: true;
  result: RepairResult;
  counts: Record<Severity, number>;
  data_b64: string | null;
  bytes: number;
  saved: Record<string, GraphHolds>;
  before: number;
  reference: { name: string | null; bytes: number; graphs: Record<string, GraphHolds> } | null;
}
export interface RepairChecked { ok: true; findings: RepairFinding[]; counts: Record<Severity, number> }
export type Refused = { ok: false; error: string; status: number };

// ── pure helpers ─────────────────────────────────────────────────────────────

const rank = (s: string): number => { const i = SEVERITIES.indexOf(s as Severity); return i < 0 ? SEVERITIES.length : i; };

/** the faults in order of gravity (does not open · opens with losses · to
 *  review), each group in the file's own order */
export function sortFindings<T extends { severity: string }>(fs: readonly T[]): T[] {
  return fs.map((f, i) => ({ f, i })).sort((a, b) => rank(a.f.severity) - rank(b.f.severity) || a.i - b.i).map((x) => x.f);
}

/** what a file loses ON OPENING, as the warning counts it: the faults that
 *  drop a piece, or that the other readers (s3Dgraphy, Blender, the node) refuse */
export function lossCount(fs: readonly { severity: string }[]): number {
  return fs.filter((f) => f.severity === "opens_with_losses" || f.severity === "does_not_open").length;
}

/** `TempluMare_v17.em.json` → `TempluMare_v17`; `.emj`, `.json` likewise */
export function stemOf(name: string): string {
  const leaf = name.split(/[\\/]/).pop() ?? name;
  return leaf.replace(/\.(em\.json|emj|json)$/i, "") || leaf;
}

/** the names the new file may take, in order: `<stem>_repaired.em.json`,
 *  then `<stem>_repaired_2.em.json`, `_3`… (the first that is free wins) */
export function repairedNames(name: string, max = 99): string[] {
  const stem = stemOf(name);
  const out = [`${stem}_repaired.em.json`];
  for (let i = 2; i <= max; i++) out.push(`${stem}_repaired_${i}.em.json`);
  return out;
}

/** the first free name beside the original (`taken` asks the disk) */
export async function freeRepairedName(name: string, taken: (n: string) => Promise<boolean>): Promise<string> {
  for (const n of repairedNames(name)) if (!(await taken(n))) return n;
  throw new Error(`${stemOf(name)}_repaired_99.em.json exists already`);
}

/** Is `other` a copy of `name` worth proposing as the good one? Same stem
 *  (a backup `.bak`, `.prima-…`, a OneDrive conflict copy, a `_vNN` sibling,
 *  an earlier `_repaired`), an em.json, not the file itself. */
export function isSiblingCopy(name: string, other: string): boolean {
  if (other === name) return false;
  const base = stemOf(name).replace(/[_ -]?v\d+$/i, "").replace(/_repaired(_\d+)?$/i, "").toLowerCase();
  if (!base) return false;
  const lower = other.toLowerCase();
  const looks = /\.(em\.json|emj|json)$/i.test(other) || /\.em\.json[.-]/i.test(other) || /\.bak(\b|-|$)/i.test(other);
  return looks && lower.startsWith(base);
}

/** where a fault is, in words: a line of the file, or a graph and an id */
export function whereWords(w: RepairWhere | undefined): string {
  if (!w) return "";
  const bits: string[] = [];
  if (typeof w.line === "number") bits.push(t("rip.where.line", { line: w.line }));
  if (w.graph_id) bits.push(t("rip.where.graph", { graph: w.graph_id }));
  if (w.item_id) bits.push(t("rip.where.item", { id: w.item_id }));
  if (!bits.length && w.path?.length) bits.push(w.path.join("/"));
  return bits.join(" · ");
}

/** the title of a fault in the reader's language (its code), else the
 *  repairer's own sentence */
export function faultTitle(f: { code: string; message: string }): string {
  const key = `rip.code.${f.code}`;
  const s = t(key);
  return s === key ? f.message : s;
}

/** a choice of the repairer in words: `drop:e4` → «Take away the relation e4» */
export function choiceWords(choice: string): string {
  const [head, ...rest] = choice.split(":");
  const arg = rest.join(":");
  // MICRO-PT144 · a choice with no argument (`drop` of a piece set aside, EXT2)
  // has its own words when the one with the argument would end in nothing
  const bare = `rip.choice.${head}.bare`;
  const key = !arg && t(bare) !== bare ? bare : `rip.choice.${head}`;
  const s = t(key, { arg });
  return s === key ? choice : s;
}

export function severityWords(s: string): string {
  const key = `rip.sev.${s}`;
  const v = t(key);
  return v === key ? s : v;
}

/** the choices a re-run needs: only those set (the empty one is «leave it») */
export function cleanChoices(c: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(c)) if (v) out[k] = v;
  return out;
}

/** the sum of what a document holds */
export function holdsTotal(g: Record<string, GraphHolds>): { nodes: number; edges: number; unnamed: number } {
  let nodes = 0, edges = 0, unnamed = 0;
  for (const x of Object.values(g)) { nodes += x.nodes; edges += x.edges; unnamed += x.unnamed; }
  return { nodes, edges, unnamed };
}

export function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
export function bytesToB64(u: Uint8Array): string {
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}

// ── the window ───────────────────────────────────────────────────────────────

export interface RepairSource { name: string; path: string | null; bytes: Uint8Array }
export interface ReferenceCandidate { id: string; label: string; detail: string; load: () => Promise<{ name: string; bytes: Uint8Array } | null> }
export interface Written { name: string; path: string | null; report: string | null }

export interface RepairDeps {
  /** null when the bridge answers; else the sentence that says why there is no repairer here */
  noRepairer: string | null;
  make: (body: Record<string, unknown>) => Promise<RepairMade | Refused>;
  /** good copies EMStudio finds (beside the file, the room on the node) */
  references: () => Promise<ReferenceCandidate[]>;
  /** «Choose a file…»: the person points to one */
  pickReference: () => Promise<{ name: string; bytes: Uint8Array } | null>;
  /** where the new file will go, in words («beside it, in …» / «downloaded») */
  whereWords: string;
  /** the name it will take (asked of the disk on the desktop) */
  nameFor: (original: string) => Promise<string>;
  /** write the new file (and the report when asked), then open it */
  write: (name: string, bytes: Uint8Array, report: unknown | null) => Promise<Written>;
  /** the report beside, ticked by default (desktop: yes; web: one download only) */
  reportByDefault: boolean;
  /** MICRO-PT133 p.1 · EMStudio keeps the version before at each save here
   *  (the desktop, PT127); false on the web, where a save is a download */
  keepsCopies: boolean;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

/** a modal card of the page: a veil, a card, Escape closes; one at a time */
function frame(kind: string, title: string): { veil: HTMLDivElement; card: HTMLDivElement; body: HTMLDivElement; foot: HTMLDivElement; close: () => void; closed: Promise<void> } {
  document.querySelector(".rip-veil")?.remove();
  const veil = el("div", "rip-veil");
  const card = el("div", "rip-card");
  card.dataset.rip = kind;
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-label", title);
  const head = el("div", "rip-head");
  head.appendChild(el("b", "rip-title", title));
  const x = el("button", "rip-x", "×");
  x.type = "button";
  x.title = t("rip.close");
  x.setAttribute("aria-label", t("rip.close"));
  head.appendChild(x);
  const body = el("div", "rip-body");
  const foot = el("div", "rip-foot");
  card.append(head, body, foot);
  veil.appendChild(card);
  document.body.appendChild(veil);
  let done: () => void = () => {};
  const closed = new Promise<void>((r) => { done = r; });
  const key = (e: KeyboardEvent): void => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } };
  const close = (): void => { document.removeEventListener("keydown", key, true); veil.remove(); done(); };
  x.onclick = close;
  document.addEventListener("keydown", key, true);
  return { veil, card, body, foot, close, closed };
}

function section(host: HTMLElement, title: string, kind: string): HTMLElement {
  const s = el("section", "rip-sec");
  s.dataset.ripSec = kind;
  s.appendChild(el("h4", "rip-sec-title", title));
  host.appendChild(s);
  return s;
}

function button(text: string, cls = "", onClick?: () => void): HTMLButtonElement {
  const b = el("button", cls, text);
  b.type = "button";
  if (onClick) b.onclick = onClick;
  return b;
}

/** the headline: what happened, in one sentence */
export function verdictWords(name: string, made: RepairMade | null, checked: RepairFinding[]): string {
  const fs = made ? made.result.findings : checked;
  const worst = sortFindings(fs)[0];
  if (!worst) return t("rip.verdict.sound", { name });
  if (worst.severity === "does_not_open") return t("rip.verdict.closed", { name, what: faultTitle(worst) });
  const n = lossCount(fs);
  if (n) return tn("rip.verdict.losses", n, { name });
  return tn("rip.verdict.review", fs.length, { name });
}

/**
 * The window of a file. Resolves when it closes; `Written` when a repaired
 * file was written and opened.
 */
export async function openRepairWindow(src: RepairSource, deps: RepairDeps): Promise<Written | null> {
  const f = frame("file", t("rip.title", { name: src.name }));
  const choices: Record<string, string> = {};
  let reference: { id: string; name: string; bytes: Uint8Array } | null = null;
  let made: RepairMade | null = null;
  let written: Written | null = null;
  let seq = 0;
  const at = new Date().toISOString();   // one instant: the same choices give the same bytes

  const verdict = el("p", "rip-verdict");
  const faults = el("div", "rip-faults");
  const refs = el("div", "rip-refs");
  const saved = el("div", "rip-saved");
  const lost = el("div", "rip-lost");
  const outcome = el("p", "rip-outcome");
  const state = el("p", "rip-state");
  state.setAttribute("aria-live", "polite");
  f.body.append(verdict);
  if (deps.noRepairer) {
    verdict.textContent = t("rip.noRepairerHead", { name: src.name });
    const p = el("p", "rip-norepairer", deps.noRepairer);
    f.body.appendChild(p);
    f.card.dataset.ripState = "no-repairer";
    f.foot.appendChild(button(t("rip.close"), "primary", f.close));
    await f.closed;
    return null;
  }
  section(f.body, t("rip.sec.faults"), "faults").appendChild(faults);
  const refSec = section(f.body, t("rip.sec.reference"), "reference");
  refSec.appendChild(el("p", "rip-hint", t("rip.refHint")));
  refSec.appendChild(refs);
  section(f.body, t("rip.sec.saved"), "saved").appendChild(saved);
  section(f.body, t("rip.sec.lost"), "lost").appendChild(lost);
  f.body.append(outcome, state);

  const reportBox = el("label", "rip-report");
  const reportCb = el("input");
  reportCb.type = "checkbox";
  reportCb.checked = deps.reportByDefault;
  reportBox.append(reportCb, document.createTextNode(` ${t("rip.reportToo")}`));
  const cancel = button(t("rip.cancel"), "", f.close);
  const go = button(t("rip.go"), "primary");
  go.dataset.a = "repair";
  f.foot.append(reportBox, cancel, go);

  const newName = await deps.nameFor(src.name).catch(() => repairedNames(src.name)[0]);

  const drawFaults = (m: RepairMade): void => {
    faults.replaceChildren();
    const fs = sortFindings(m.result.findings);
    if (!fs.length) { faults.appendChild(el("p", "rip-none", t("rip.noFaults"))); return; }
    const pendingKeys = new Set(m.result.pending.map((p) => p.key));
    const actionsBy = new Map<string, RepairAction[]>();
    for (const a of m.result.actions) { const k = a.code; actionsBy.set(k, [...(actionsBy.get(k) ?? []), a]); }
    for (const x of fs) {
      const row = el("div", `rip-fault rip-${x.severity}`);
      row.dataset.ripCode = x.code;
      row.dataset.ripKey = x.key;
      const top = el("div", "rip-fault-top");
      top.append(el("span", `rip-sev rip-sev-${x.severity}`, severityWords(x.severity)), el("b", "rip-fault-title", faultTitle(x)));
      const w = whereWords(x.where);
      if (w) top.appendChild(el("span", "rip-where", w));
      row.appendChild(top);
      row.appendChild(el("div", "rip-detail", x.message));
      const cure = el("div", "rip-cure");
      if (x.choices?.length) {
        cure.appendChild(el("span", "rip-cure-head", t("rip.cure.choose")));
        const group = el("div", "rip-choices");
        group.setAttribute("role", "radiogroup");
        const opts: Array<[string, string]> = [["", t("rip.choice.leave")], ...x.choices.map((c) => [c, choiceWords(c)] as [string, string])];
        for (const [val, label] of opts) {
          const lab = el("label", "rip-choice");
          const r = el("input");
          r.type = "radio";
          r.name = `rip-${x.key}`;
          r.value = val;
          r.checked = (choices[x.key] ?? "") === val;
          r.dataset.ripChoice = val || "leave";
          r.onchange = () => { choices[x.key] = val; void run(); };
          lab.append(r, document.createTextNode(` ${label}`));
          group.appendChild(lab);
        }
        cure.appendChild(group);
        if (pendingKeys.has(x.key) && x.severity === "does_not_open") cure.appendChild(el("span", "rip-cure-need", t("rip.cure.needed")));
      } else if (x.cure && x.cure !== "none") {
        cure.append(el("span", "rip-cure-head", t("rip.cure.safe")), el("span", "rip-cure-what", x.cure));
        cure.dataset.ripCure = "safe";
      } else {
        cure.appendChild(el("span", "rip-cure-head", x.severity === "to_review" ? t("rip.cure.look") : t("rip.cure.none")));
        cure.dataset.ripCure = "none";
      }
      row.appendChild(cure);
      faults.appendChild(row);
    }
    // what the repairer did with the good copy, said once
    const fromRef = m.result.actions.filter((a) => a.source === "reference").length;
    if (fromRef) faults.appendChild(el("p", "rip-fromref", tn("rip.fromReference", fromRef, { name: m.reference?.name ?? "" })));
  };

  const drawSaved = (m: RepairMade): void => {
    saved.replaceChildren();
    if (!m.data_b64 || !m.result.opens) {
      saved.appendChild(el("p", "rip-none", m.result.pending.length ? t("rip.saved.needsChoice") : t("rip.saved.nothing")));
      return;
    }
    const ul = el("ul", "rip-graphs");
    for (const [gid, g] of Object.entries(m.saved)) {
      const li = el("li", "", t("rip.saved.graph", { graph: g.name || gid, nodes: g.nodes, edges: g.edges }));
      li.dataset.ripGraph = gid;
      if (g.unnamed) li.appendChild(el("span", "rip-unnamed", ` ${tn("rip.saved.unnamed", g.unnamed)}`));
      ul.appendChild(li);
    }
    saved.appendChild(ul);
    if (m.reference) {
      const before = holdsTotal(m.reference.graphs);
      const now = holdsTotal(m.saved);
      saved.appendChild(el("p", "rip-hint", t("rip.saved.vsReference", { name: m.reference.name ?? "", nodes: before.nodes, edges: before.edges, n2: now.nodes, e2: now.edges })));
    }
  };

  const drawLost = (m: RepairMade): void => {
    lost.replaceChildren();
    if (!m.result.lost.length) {
      lost.appendChild(el("p", "rip-none", m.data_b64 ? t("rip.lost.none") : "—"));
      return;
    }
    lost.appendChild(el("p", "rip-hint", tn("rip.lost.head", m.result.lost.length)));
    const ul = el("ul", "rip-lost-list");
    for (const l of m.result.lost) {
      const li = el("li", "", l.what);
      li.dataset.ripLost = l.code;
      const w = whereWords(l.where);
      if (w) li.appendChild(el("span", "rip-where", ` (${w})`));
      ul.appendChild(li);
    }
    lost.appendChild(ul);
    if (m.result.remnants.length) lost.appendChild(el("p", "rip-hint", tn("rip.lost.remnants", m.result.remnants.length)));
    for (const s of m.result.invalid_signatures) lost.appendChild(el("p", "rip-sig", t("rip.lost.signature", { what: s.what })));
  };

  const drawOutcome = (m: RepairMade): void => {
    const can = !!m.data_b64 && m.result.opens;
    go.disabled = !can;
    if (!can) { outcome.textContent = m.result.pending.length ? t("rip.outcome.choose") : t("rip.outcome.cannot"); return; }
    outcome.textContent = !m.result.changed && !m.result.findings.length
      ? t("rip.outcome.sound", { name: src.name })
      : t("rip.outcome.new", { name: newName, original: src.name, where: deps.whereWords });
  };

  const run = async (): Promise<void> => {
    const mine = ++seq;
    state.textContent = t("rip.working");
    f.card.dataset.ripState = "working";
    go.disabled = true;
    const body: Record<string, unknown> = { data_b64: bytesToB64(src.bytes), name: src.name, choices: cleanChoices(choices), at };
    if (reference) { body.reference_b64 = bytesToB64(reference.bytes); body.reference_name = reference.name; }
    const r = await deps.make(body);
    if (mine !== seq) return;   // a later choice already asked again
    if (!r.ok) {
      state.textContent = t("rip.failed", { why: r.error });
      f.card.dataset.ripState = "failed";
      return;
    }
    made = r;
    state.textContent = "";
    f.card.dataset.ripState = "ready";
    verdict.textContent = verdictWords(src.name, made, []);
    drawFaults(made); drawSaved(made); drawLost(made); drawOutcome(made);
  };

  const drawRefs = async (): Promise<void> => {
    refs.replaceChildren();
    const list = el("div", "rip-ref-list");
    list.setAttribute("role", "radiogroup");
    const add = (id: string, label: string, detail: string, pick: () => Promise<void>): void => {
      const lab = el("label", "rip-ref");
      const r = el("input");
      r.type = "radio";
      r.name = "rip-ref";
      r.value = id;
      r.checked = (reference?.id ?? "") === id;
      r.dataset.ripRef = id || "none";
      r.onchange = () => { void pick(); };
      lab.append(r, document.createTextNode(` ${label}`));
      if (detail) lab.appendChild(el("span", "rip-ref-detail", ` ${detail}`));
      list.appendChild(lab);
    };
    add("", t("rip.ref.none"), "", async () => { reference = null; await run(); });
    const found = await deps.references().catch(() => [] as ReferenceCandidate[]);
    for (const c of found) {
      add(c.id, c.label, c.detail, async () => {
        state.textContent = t("rip.ref.reading", { name: c.label });
        const got = await c.load().catch((e) => { state.textContent = t("rip.ref.failed", { name: c.label, why: String((e as Error)?.message ?? e) }); return null; });
        if (!got) { await drawRefs(); return; }
        reference = { id: c.id, ...got };
        await run();
      });
    }
    if (reference && !found.some((c) => c.id === reference!.id)) add(reference.id, reference.name, t("rip.ref.pointed"), async () => { await run(); });
    if (!found.length) refs.appendChild(el("p", "rip-hint", t(deps.keepsCopies ? "rip.ref.noneFound" : "rip.ref.noneFoundWeb")));
    refs.appendChild(list);
    refs.appendChild(button(t("rip.ref.pick"), "rip-ref-pick", async () => {
      const got = await deps.pickReference();
      if (!got) return;
      reference = { id: `picked:${got.name}`, ...got };
      await drawRefs();
      await run();
    }));
  };

  go.onclick = async () => {
    if (!made?.data_b64) return;
    go.disabled = true;
    state.textContent = t("rip.writing", { name: newName });
    try {
      const report = reportCb.checked ? { source: src.name, reference: reference?.name ?? null, ...made.result } : null;
      written = await deps.write(newName, b64ToBytes(made.data_b64), report);
      f.close();
    } catch (e) {
      state.textContent = t("rip.writeFailed", { name: newName, why: String((e as Error)?.message ?? e) });
      go.disabled = false;
    }
  };

  void drawRefs();
  await run();
  await f.closed;
  return written;
}

// ── a room of a node (MICRO-RIP2) ────────────────────────────────────────────

export interface RoomMethod {
  method: "live" | "replay" | "repair"; available: boolean; why_not?: string;
  lost?: RepairLoss[]; remnants?: RepairRemnant[]; held?: Array<{ digest?: string; name?: string; why?: string } | string>;
  saved?: Record<string, { nodes: number; edges: number } | [number, number]>; sha256?: string; notes?: string[];
}
export interface RoomReport {
  room: string; title?: string;
  current: { revision?: string | number | null; reads: boolean; error?: string | null };
  findings: RepairFinding[]; needs_repair: boolean;
  methods: RoomMethod[]; recommended: string | null;
  proposal: (RoomMethod & { sha256?: string }) | null;
  basis: Record<string, unknown>;
}
export interface RoomDeps {
  room: string;
  /** GET …/repair: 200 the report; 403 who may; 501 the node has no repairer */
  diagnose: () => Promise<{ status: number; report?: RoomReport; error?: string }>;
  preview: (method: string) => Promise<{ status: number; report?: RoomReport; error?: string }>;
  apply: (method: string, basis: Record<string, unknown>, sha256: string) => Promise<{ status: number; error?: string }>;
  /** the room's owner, for the people who may not repair (read from GET /v1/rooms/{id}) */
  owner: () => Promise<string | null>;
  /** the person types the room's name again (a gesture, not a click) */
  confirmTyped: (room: string) => Promise<boolean>;
}

function savedWords(s: RoomMethod["saved"]): string {
  if (!s) return "";
  let n = 0, e = 0;
  for (const v of Object.values(s)) {
    if (Array.isArray(v)) { n += Number(v[0]) || 0; e += Number(v[1]) || 0; } else { n += v.nodes || 0; e += v.edges || 0; }
  }
  return t("rip.room.saved", { nodes: n, edges: e });
}

/** The window of a room: the node's diagnosis, its ways back, the gesture for
 *  whoever may; for the others, whom to ask. */
export async function openRoomRepairWindow(deps: RoomDeps): Promise<boolean> {
  const f = frame("room", t("rip.room.title", { room: deps.room }));
  const verdict = el("p", "rip-verdict", t("rip.working"));
  f.body.appendChild(verdict);
  let applied = false;
  const close = button(t("rip.close"), "primary", f.close);
  f.foot.appendChild(close);
  const d = await deps.diagnose();
  if (d.status === 403) {
    f.card.dataset.ripState = "not-allowed";
    const owner = await deps.owner().catch(() => null);
    verdict.textContent = t("rip.room.notAllowed", { room: deps.room });
    f.body.appendChild(el("p", "rip-hint", owner ? t("rip.room.askOwner", { owner }) : t("rip.room.askOperator")));
  } else if (d.status === 501) {
    f.card.dataset.ripState = "no-repairer";
    verdict.textContent = t("rip.room.noRepairer");
  } else if (d.status !== 200 || !d.report) {
    f.card.dataset.ripState = "failed";
    verdict.textContent = t("rip.room.failed", { room: deps.room, why: d.error ?? String(d.status) });
  } else {
    const r = d.report;
    f.card.dataset.ripState = r.needs_repair ? "ready" : "sound";
    verdict.textContent = !r.needs_repair
      ? t("rip.room.sound", { room: r.title || r.room })
      : r.current.reads ? tn("rip.room.losses", lossCount(r.findings), { room: r.title || r.room })
      : t("rip.room.closed", { room: r.title || r.room, why: r.current.error ?? "" });
    const fs = sortFindings(r.findings);
    if (fs.length) {
      const sec = section(f.body, t("rip.sec.faults"), "faults");
      for (const x of fs) {
        const row = el("div", `rip-fault rip-${x.severity}`);
        row.dataset.ripCode = x.code;
        const top = el("div", "rip-fault-top");
        top.append(el("span", `rip-sev rip-sev-${x.severity}`, severityWords(x.severity)), el("b", "rip-fault-title", faultTitle(x)));
        const w = whereWords(x.where);
        if (w) top.appendChild(el("span", "rip-where", w));
        row.append(top, el("div", "rip-detail", x.message));
        sec.appendChild(row);
      }
    }
    if (r.needs_repair) {
      const sec = section(f.body, t("rip.room.ways"), "ways");
      for (const m of r.methods) {
        const row = el("div", `rip-way${m.available ? "" : " off"}`);
        row.dataset.ripWay = m.method;
        const top = el("div", "rip-fault-top");
        top.appendChild(el("b", "", t(`rip.room.way.${m.method}`)));
        if (r.recommended === m.method) top.appendChild(el("span", "rip-rec", t("rip.room.recommended")));
        row.appendChild(top);
        if (!m.available) { row.appendChild(el("div", "rip-detail", m.why_not ?? "")); sec.appendChild(row); continue; }
        row.appendChild(el("div", "", savedWords(m.saved)));
        const lostN = m.lost?.length ?? 0;
        if (lostN) {
          const ul = el("ul", "rip-lost-list");
          for (const l of m.lost!) ul.appendChild(el("li", "", l.what));
          row.append(el("div", "rip-hint", tn("rip.lost.head", lostN)), ul);
        } else row.appendChild(el("div", "rip-hint", t("rip.lost.none")));
        const held = m.held?.length ?? 0;
        if (held) row.appendChild(el("div", "rip-sig", tn("rip.room.held", held)));
        for (const n of m.notes ?? []) row.appendChild(el("div", "rip-detail", n));
        row.appendChild(button(t("rip.room.apply"), "", async () => {
          const p = await deps.preview(m.method);
          if (p.status !== 200 || !p.report?.proposal?.sha256) { verdict.textContent = t("rip.room.failed", { room: deps.room, why: p.error ?? String(p.status) }); return; }
          if (!(await deps.confirmTyped(deps.room))) return;
          const a = await deps.apply(m.method, p.report.basis, p.report.proposal.sha256);
          if (a.status === 200) { applied = true; verdict.textContent = t("rip.room.done", { room: deps.room }); f.card.dataset.ripState = "done"; sec.remove(); }
          else verdict.textContent = t("rip.room.failed", { room: deps.room, why: a.error ?? String(a.status) });
        }));
        sec.appendChild(row);
      }
    }
  }
  close.focus();
  await f.closed;
  return applied;
}

// ── MICRO-PT127 p.5 · a repaired file says it ────────────────────────────────
// s3Dgraphy (MICRO-RIP4) writes `header.repairs`: one entry per repair that
// changed the file — `{at, tool, version, ways, lost, recovered, set_aside,
// note}` (`repair.cure.repair_note`), no person's name. Read on opening: a line
// in the Log, and the graph's properties list them.

export interface RepairNote {
  at: string; tool: string; version: string; ways: string[];
  lost: number; recovered: number; set_aside: number; note: string;
}

/** the repairs a document's header records, oldest first; [] when none (a
 *  container's header, or the header of a single graph) */
export function repairNotesOf(doc: unknown): RepairNote[] {
  const h = (doc && typeof doc === "object" ? (doc as { header?: unknown }).header : null) as Record<string, unknown> | null;
  const list = h && Array.isArray(h.repairs) ? h.repairs : [];
  const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  return list.filter((e): e is Record<string, unknown> => !!e && typeof e === "object").map((e) => ({
    at: typeof e.at === "string" ? e.at : "",
    tool: typeof e.tool === "string" ? e.tool : "",
    version: typeof e.version === "string" ? e.version : "",
    ways: Array.isArray(e.ways) ? e.ways.map(String) : [],
    lost: num(e.lost), recovered: num(e.recovered), set_aside: num(e.set_aside),
    note: typeof e.note === "string" ? e.note : "",
  }));
}

/** one repair in the reader's language: when, with what, how, and the three counts */
export function repairNoteWords(n: RepairNote, locale = "en"): string {
  const when = n.at && !Number.isNaN(Date.parse(n.at)) ? new Date(n.at).toLocaleString(locale) : (n.at || "?");
  const how = n.ways.map((w) => { const k = `rip.note.way.${w}`; const s = t(k); return s === k ? w : s; }).join(", ") || t("rip.note.way.none");
  return t("rip.note.line", {
    when, tool: n.tool === "s3dgraphy.repair" || !n.tool ? "s3Dgraphy" : n.tool, version: n.version || "?", how,
    lost: tn("rip.note.lost", n.lost), recovered: tn("rip.note.recovered", n.recovered), aside: tn("rip.note.aside", n.set_aside),
  });
}
