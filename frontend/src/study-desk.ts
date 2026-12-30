/**
 * MICRO-PT47 (E.D., 12 Dec 2026, design table of the Study setup desk: «carta
 * d'identità in alto, cruscotto sotto»; «diventerà il luogo in cui si
 * raccolgono anche le parti bibliografiche dello studio») · THE STUDY DESK:
 *
 *   1. THE IDENTITY CARD — always at the top: title, code, authors, date,
 *      kind, language, place, main heritage, project, twin. The fields of
 *      today, read back and put in order; each one leads to the field that
 *      writes it (the Study form below). Nothing new is written. MICRO-PT50 ·
 *      the LANGUAGE is written on the card itself (the Study form has no field
 *      for it): the study's working language, declared by the datamodel since
 *      node datamodel 1.6.73 (GraphNode.language, `data.language` of the
 *      graph-self node, dcterms:language) — the road of `translation.ts`.
 *   2. THE DASHBOARD — computed, nothing to write: units, epochs, documents
 *      (works in the lab); the chronological arc; the 3D coverage; the health
 *      of the paradata (the status bar's warnings, grouped); who wrote in the
 *      graph; the linked studies; the HDT of the graph (lab). Every number
 *      leads to what matters: a click selects, or opens the panel.
 *   3. THE BIBLIOGRAPHY OF THE STUDY — two lists kept apart: what the study
 *      CITES (`is_referred_to_by`, CIDOC P67i, the annotation on the edge) and
 *      what it PRODUCED (HDT-O HP25 `study_produced_proposition_set` to a
 *      document). An entry is a DocumentNode typed `publication` (its name the
 *      citation, its url the DOI or URL: s3Dgraphy `bibliography`, MICRO-PT46).
 *
 * NOT UNDER EMBARGO: the card, the dashboard and the bibliography of the study
 * name neither works nor HDT; what does (the works counted, the HDT of the
 * graph) is handed in by main.ts only in the lab (`lab`), with its words in the
 * `LAB_TEXTS` blocks of i18n.ts.
 *
 * Pure: the computation is a READING of the em.json (counts, edges, the
 * stamps of the editors), no semantics of s3Dgraphy is re-implemented; the
 * caller hands in what needs the store or the scene (the warnings, the 3D
 * coverage of the Space, the other graphs) and binds every gesture.
 */
import { LAB } from "./features";
import type { EmDocument, EmEdge, EmNode } from "./types";
import { helpGlyph } from "./help-glyph";
import { isTestOrcid, TEST_ORCIDS } from "./test-identities";

type T = (key: string, vars?: Record<string, string | number>) => string;

function el(tag: string, cls?: string, text?: string): HTMLElement {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}
function link(text: string, run: (() => void) | null, data: Record<string, string>, title?: string): HTMLElement {
  if (!run) {
    const s = el("span", "desk-num desk-num-still", text);
    for (const [k, v] of Object.entries(data)) s.dataset[k] = v;
    if (title) s.title = title;
    return s;
  }
  const b = el("button", "desk-num", text) as HTMLButtonElement;
  b.type = "button";
  for (const [k, v] of Object.entries(data)) b.dataset[k] = v;
  if (title) b.title = title;
  b.addEventListener("click", run);
  return b;
}
const isRemoved = (x: { data?: unknown; removed?: unknown; attributes?: unknown }): boolean =>
  !!((x.data as Record<string, unknown> | undefined)?.removed) || !!(x as Record<string, unknown>).removed
  || !!((x.attributes as Record<string, unknown> | undefined)?.removed);

// ── 1 · THE IDENTITY CARD ───────────────────────────────────────────────────

export type CardKey = "title" | "code" | "authors" | "date" | "kind" | "language" | "place" | "heritage" | "project" | "twin";
export const CARD_KEYS: readonly CardKey[] = ["title", "code", "authors", "date", "kind", "language", "place", "heritage", "project", "twin"];
export interface CardField { key: CardKey; value: string | null; note?: string | null;
  /** MICRO-PT92 · S2 · a value PROPOSED (the graph's authors, the file's date), drawn in orange until confirmed */
  proposed?: boolean }
/** MICRO-PT50 · the card writes the study's language: the tags offered, the
 *  one declared (or null), and the gesture (one step of the store) */
export interface CardLanguage { current: string | null; options: Array<{ value: string; label: string }>; set(tag: string): void }

/** The card: one line per field, «—» for what is not said; a click on a line
 *  leads to the field that writes it (`go`); the language line is a choice
 *  (`lang`, MICRO-PT50). */
export function renderStudyCard(root: HTMLElement, fields: CardField[], t: T, go: (key: CardKey) => void,
                                lang?: CardLanguage | null): HTMLElement {
  const box = el("div", "insp-canvas study-card");
  box.dataset.studyCard = "1";
  const head = el("h3", "insp-sect", t("desk.card"));
  head.dataset.studySect = "desk-card";   // MICRO-PT58 · its fold remembered by this key
  head.appendChild(document.createTextNode(" "));
  head.appendChild(helpGlyph(t("desk.cardHelp"), "desk-card"));
  box.appendChild(head);
  const grid = el("div", "desk-card-grid");
  for (const f of fields) {
    const k = el("button", "desk-card-k", t(`desk.card.${f.key}`)) as HTMLButtonElement;
    k.type = "button";
    k.title = t("desk.cardGo");
    k.dataset.deskCardGo = f.key;
    k.addEventListener("click", () => go(f.key));
    const v = el("span", `desk-card-v${f.value ? "" : " desk-none"}${f.proposed ? " pt92-proposed" : ""}`, f.value || "—");
    v.dataset.deskCard = f.key;
    if (f.proposed) v.dataset.proposed = "1";
    if (f.key === "language" && lang) {
      v.textContent = "";
      const sel = document.createElement("select");
      sel.className = "desk-lang";
      sel.dataset.deskLang = lang.current ?? "";
      sel.title = t("desk.langPickTitle");
      if (!lang.current) sel.appendChild(new Option(t("desk.langNone"), ""));
      const opts = [...lang.options];
      if (lang.current && !opts.some((o) => o.value === lang.current)) opts.unshift({ value: lang.current, label: lang.current });
      for (const o of opts) {
        const op = new Option(o.label, o.value);
        if (o.value === lang.current) op.setAttribute("selected", "");   // the declared one is chosen
        sel.appendChild(op);
      }
      sel.addEventListener("change", () => { if (sel.value && sel.value !== lang.current) lang.set(sel.value); });
      v.appendChild(sel);
    }
    if (f.note) v.appendChild(el("span", "insp-hint", ` · ${f.note}`));
    grid.append(k, v);
  }
  box.appendChild(grid);
  root.appendChild(box);
  return box;
}

// ── 2 · THE DASHBOARD ───────────────────────────────────────────────────────

export interface DeskIssue { rule: string; sev: "error" | "warn" | "info"; node: string }
export interface DeskInput {
  doc: EmDocument;
  isUnit(type: string | undefined): boolean;
  /** the 3D coverage the Space reads (null: no Space for this graph) */
  coverage: null | { units: string[]; withProxy: string[]; epochs: string[]; epochsWithModel: string[] };
  /** the warnings of the status bar (the same list the pill counts) */
  issues: DeskIssue[];
  /** the other studies: the graphs open beside this one, the studies of the same project */
  linked: Array<{ id: string; name: string; kind: "graph" | "project" }>;
  /** the lab only (works, HDT: under embargo); null in the community build */
  lab: null | { works: string[]; hdt: Array<{ work: string; name: string; kinds: string[]; valuations: number; inForce: number }>;
                /** MICRO-PT58 · the units members of a work (the completeness chart) */
                members?: string[] };
  /** MICRO-PT58 · the chart of completeness. MICRO-PT76: in both builds, no
   *  longer «experimental»; `false` leaves it out (a caller that does not want it) */
  experimental?: boolean;
  /** MICRO-PT92 · S4 · the measure of the units' properties on the US sheet
   *  (unit-properties.ts); null/absent: no sheet, no unit */
  props?: { template: string; filled: number; slots: number; missingUnits: string[]; completeUnits: string[];
            fields: Array<{ fid: string; label: string; done: string[]; missing: string[] }> } | null;
}
/** MICRO-PT58 · one author's contribution: nodes born by their hand, nodes
 *  changed (not born) by it, edges signed, and the same by month */
export interface Contribution { who: string; created: string[]; changed: string[]; edges: number;
                                months: Record<string, { created: number; changed: number }> }
/** MICRO-PT58 · one bar of completeness: what is done, what is missing */
export interface CompleteBar { key: string; done: string[]; missing: string[];
  /** MICRO-PT92 · S4 · a bar measured on BOXES, not on units (the share drawn) */
  ratio?: number;
  /** MICRO-PT92 · S4 · the detail under the bar: one line per box of the sheet */
  fields?: Array<{ fid: string; label: string; done: string[]; missing: string[] }>;
  /** MICRO-PT92 · S4 · what the bar was measured on (the sheet's definition) */
  source?: string }
export interface Dashboard {
  units: string[];
  epochs: string[];
  documents: string[];
  works: string[] | null;
  arc: null | { first: { id: string; name: string; start: number | null; end: number | null };
                last: { id: string; name: string; start: number | null; end: number | null }; undated: string[] };
  coverage: (NonNullable<DeskInput["coverage"]> & { without: string[]; epochsWithout: string[] }) | null;
  health: Array<{ rule: string; warn: number; info: number; nodes: string[] }>;
  writers: Array<{ who: string; nodes: string[] }>;
  /** MICRO-PT58 · the test iDs of the dev stack: out of the list, counted apart */
  testWriters: Array<{ who: string; name: string; nodes: string[] }>;
  /** MICRO-PT58 · the contribution of each real author (the chart) */
  contrib: Contribution[];
  /** MICRO-PT58 · edges in the graph that carry a signature at all */
  edgesSigned: number;
  /** MICRO-PT58/PT76 · the chart of completeness (null: not asked) */
  completeness: CompleteBar[] | null;
  linked: DeskInput["linked"];
  hdt: NonNullable<DeskInput["lab"]>["hdt"] | null;
}

const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

/** The numbers of the dashboard, read from the document (pure). */
export function computeDashboard(input: DeskInput): Dashboard {
  const nodes = input.doc.graph.nodes.filter((n) => !isRemoved(n));
  const isEpoch = (n: EmNode) => n.node_type === "EpochNode" || n.node_type === "epoch";
  const subs = new Set(input.doc.graph.edges.filter((e) => e.edge_type === "has_sub_epoch").map((e) => e.target));
  const epochs = nodes.filter((n) => isEpoch(n) && !subs.has(n.id));
  const units = nodes.filter((n) => input.isUnit(n.node_type)).map((n) => n.id);
  const documents = nodes.filter((n) => n.node_type === "document").map((n) => n.id);

  // the arc: the oldest and the newest epoch with a date (start, else end)
  const dated = epochs.map((n) => {
    const d = (n.data ?? {}) as Record<string, unknown>;
    return { id: n.id, name: String(n.name ?? n.id), start: num(d.start_time), end: num(d.end_time) };
  });
  const withDate = dated.filter((e) => e.start != null || e.end != null);
  const lo = (e: typeof dated[number]) => (e.start ?? e.end) as number;
  const hi = (e: typeof dated[number]) => (e.end ?? e.start) as number;
  const arc = withDate.length ? {
    first: withDate.reduce((a, b) => (lo(b) < lo(a) ? b : a)),
    last: withDate.reduce((a, b) => (hi(b) > hi(a) ? b : a)),
    undated: dated.filter((e) => e.start == null && e.end == null).map((e) => e.id),
  } : null;

  const cov = input.coverage;
  const coverage = cov ? { ...cov, without: cov.units.filter((u) => !cov.withProxy.includes(u)),
                           epochsWithout: cov.epochs.filter((e) => !cov.epochsWithModel.includes(e)) } : null;

  // the health: the status bar's warnings, grouped by their rule (warn first, then the most)
  const by = new Map<string, { rule: string; warn: number; info: number; nodes: string[] }>();
  for (const i of input.issues) {
    const g = by.get(i.rule) ?? by.set(i.rule, { rule: i.rule, warn: 0, info: 0, nodes: [] }).get(i.rule)!;
    if (i.sev !== "info") g.warn++; else g.info++;
    if (i.node && !g.nodes.includes(i.node)) g.nodes.push(i.node);
  }
  const health = [...by.values()].sort((a, b) => (b.warn - a.warn) || ((b.warn + b.info) - (a.warn + a.info)) || a.rule.localeCompare(b.rule));

  // who wrote in the graph: the editorial stamps and the per-field clocks
  const writers = new Map<string, Set<string>>();
  const put = (who: unknown, id: string) => {
    if (typeof who !== "string" || !who.trim()) return;
    (writers.get(who.trim()) ?? writers.set(who.trim(), new Set()).get(who.trim())!).add(id);
  };
  for (const n of input.doc.graph.nodes) {
    const d = (n.data ?? {}) as Record<string, unknown>;
    put(d.created_by, n.id);
    put(d.modified_by, n.id);
    const fc = d.field_clocks;
    if (fc && typeof fc === "object") for (const c of Object.values(fc as Record<string, unknown>)) put((c as { by?: unknown } | null)?.by, n.id);
  }
  const live = new Set(nodes.map((n) => n.id));
  const all = [...writers.entries()].map(([who, s]) => ({ who, nodes: [...s].filter((id) => live.has(id)) }))
    .filter((w) => w.nodes.length).sort((a, b) => b.nodes.length - a.nodes.length || a.who.localeCompare(b.who));
  // MICRO-PT58 · the dev stack's test iDs are nobody: out of the list, said apart
  const ws = all.filter((w) => !isTestOrcid(w.who));
  const testWriters = all.filter((w) => isTestOrcid(w.who))
    .map((w) => ({ ...w, name: TEST_ORCIDS.get(w.who.replace(/^https?:\/\/orcid\.org\//, "")) ?? w.who }));

  // MICRO-PT58 · the contribution: born by a hand (`created_by`), changed by it
  // (`modified_by`, a field clock's `by`) when not born by it; by month, the
  // month of the stamp (`created_at`, `modified_at`, the clock's `ts`)
  const contrib = new Map<string, Contribution>();
  const C = (who: string): Contribution => contrib.get(who) ?? contrib.set(who, { who, created: [], changed: [], edges: 0, months: {} }).get(who)!;
  const month = (ts: unknown): string | null => (typeof ts === "string" && /^\d{4}-\d{2}/.test(ts) ? ts.slice(0, 7) : null);
  const bump = (c: Contribution, m: string | null, k: "created" | "changed") => {
    if (!m) return;
    (c.months[m] ??= { created: 0, changed: 0 })[k]++;
  };
  for (const n of nodes) {
    const d = (n.data ?? {}) as Record<string, unknown>;
    const born = typeof d.created_by === "string" && d.created_by.trim() ? d.created_by.trim() : null;
    if (born && !isTestOrcid(born)) { const c = C(born); c.created.push(n.id); bump(c, month(d.created_at), "created"); }
    const changers = new Map<string, string | null>();
    if (typeof d.modified_by === "string" && d.modified_by.trim()) changers.set(d.modified_by.trim(), month(d.modified_at));
    const fc = d.field_clocks;
    if (fc && typeof fc === "object") for (const c of Object.values(fc as Record<string, unknown>)) {
      const by = (c as { by?: unknown } | null)?.by;
      if (typeof by === "string" && by.trim() && !changers.has(by.trim())) changers.set(by.trim(), month((c as { ts?: unknown }).ts));
    }
    for (const [who, m] of changers) {
      if (who === born || isTestOrcid(who)) continue;
      const c = C(who);
      c.changed.push(n.id);
      bump(c, m, "changed");
    }
  }
  let edgesSigned = 0;
  for (const e of input.doc.graph.edges) {
    if (isRemoved(e as never)) continue;
    const a = { ...((e as { data?: Record<string, unknown> }).data ?? {}), ...((e.attributes ?? {}) as Record<string, unknown>), ...(e as Record<string, unknown>) };
    const by = typeof a.created_by === "string" ? a.created_by.trim() : "";
    if (!by) continue;
    edgesSigned++;
    if (!isTestOrcid(by)) C(by).edges++;
  }
  const contribList = [...contrib.values()].filter((c) => c.created.length || c.changed.length || c.edges)
    .sort((a, b) => (b.created.length + b.changed.length) - (a.created.length + a.changed.length) || a.who.localeCompare(b.who));

  return {
    units, epochs: epochs.map((n) => n.id), documents,
    works: input.lab ? input.lab.works : null,
    arc, coverage, health, writers: ws, testWriters, contrib: contribList, edgesSigned,
    completeness: input.experimental === false ? null : completeness(input, nodes, units, epochs, coverage),
    linked: input.linked,
    hdt: input.lab ? input.lab.hdt : null,
  };
}

/**
 * MICRO-PT58 (E.D., 14 Dec 2026: «qui vorrei sperimentare un grafico che
 * esprime la salute in termini di completezza») · EXPERIMENTAL. Each bar is a
 * share of the graph that is complete in one respect, read from the em.json
 * (and the Space for the proxies, the status bar for the warnings):
 *   · units with an epoch — a unit with `has_first_epoch` or
 *     `survive_in_epoch` towards an epoch;
 *   · units with a proxy — the Space's 3D coverage (omitted with no Space);
 *   · units with a document — a unit from which the paradata chain reaches a
 *     document (`has_property` → `has_data_provenance` → [`combines`] →
 *     `extracted_from`);
 *   · units in a work (lab) — the members the caller hands in;
 *   · units with paradata checked — a unit no warning of the status bar names;
 *   · epochs dated — an epoch (top level) with a start or an end.
 */
function completeness(input: DeskInput, nodes: EmNode[], units: string[], epochs: EmNode[],
                      coverage: Dashboard["coverage"]): CompleteBar[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const isEpochNode = (id: string) => { const t = byId.get(id)?.node_type; return t === "EpochNode" || t === "epoch"; };
  const out = new Map<string, string[]>();
  const edges = input.doc.graph.edges.filter((e) => !isRemoved(e as never));
  for (const e of edges) (out.get(e.source) ?? out.set(e.source, []).get(e.source)!).push(`${e.edge_type}\u0000${e.target}`);
  const next = (id: string, types: string[]) => (out.get(id) ?? []).map((x) => x.split("\u0000"))
    .filter(([t]) => types.includes(t)).map(([, to]) => to);
  const split = (key: string, ok: (u: string) => boolean, pool = units): CompleteBar => {
    const done: string[] = [], missing: string[] = [];
    for (const u of pool) (ok(u) ? done : missing).push(u);
    return { key, done, missing };
  };
  const bars: CompleteBar[] = [];
  bars.push(split("epoch", (u) => next(u, ["has_first_epoch", "survive_in_epoch"]).some(isEpochNode)));
  // MICRO-PT92 · S4 · the units' properties, on the boxes of the US sheet
  if (input.props && input.props.slots) bars.push({ key: "props", done: input.props.completeUnits, missing: input.props.missingUnits,
    ratio: input.props.filled / input.props.slots, fields: input.props.fields, source: input.props.template });
  if (coverage) { const w = new Set(coverage.withProxy); bars.push(split("proxy", (u) => w.has(u), coverage.units)); }
  bars.push(split("document", (u) => {
    for (const p of next(u, ["has_property"]))
      for (const x of next(p, ["has_data_provenance"])) {
        const xs = [x, ...next(x, ["combines"])];
        if (xs.some((y) => next(y, ["extracted_from"]).some((d) => byId.get(d)?.node_type === "document"))) return true;
      }
    return false;
  }));
  if (input.lab?.members) { const m = new Set(input.lab.members); bars.push(split("work", (u) => m.has(u))); }
  const warned = new Set(input.issues.filter((i) => i.sev !== "info").map((i) => i.node));
  bars.push(split("checked", (u) => !warned.has(u)));
  const ep = epochs.map((n) => n.id);
  bars.push(split("dated", (id) => { const d = (byId.get(id)?.data ?? {}) as Record<string, unknown>; return num(d.start_time) != null || num(d.end_time) != null; }, ep));
  return bars.filter((b) => b.done.length + b.missing.length > 0);
}

export interface DeskActions {
  t: T;
  /** select these nodes (and show them) */
  select(ids: string[]): void;
  /** the warnings table */
  openIssues(): void;
  /** a person's name for a stamp (an ORCID → the author's name, when the graph has it) */
  whoName(who: string): string;
  /** MICRO-PT140 p.8 · what the tooltip adds: not verified, no longer in the room */
  whoNote?(who: string): string;
  /** MICRO-PT50 · the name of a bare ORCID, asked once (the authorities'
   *  resolver: its cache, then the public ORCID record); null = it stays the iD.
   *  Never awaited by the page: the chip is drawn with the iD and renamed. */
  whoResolve?(who: string): Promise<string | null>;
  /** the warning's rule, in the interface's words */
  ruleLabel(rule: string): string;
  /** bring another graph forward */
  openGraph(id: string): void;
  /** the lab: the HDT panel of a work */
  openHdt?(work: string): void;
  /** the lab: a kind of valuation in words */
  kindLabel?(kind: string): string;
  /** MICRO-PT58 · the icons of the lab's own rules (the works'), drawn the same way */
  ruleIcons?: Record<string, string>;
}

/** an ORCID iD, bare (the stamps of the editors) */
export const ORCID_RE = /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/;

const span = (e: { start: number | null; end: number | null }): string =>
  e.start == null && e.end == null ? "" : `${e.start ?? "…"}–${e.end ?? "…"}`;

/** The dashboard: computed, nothing to write; every number a door. */
export function renderDashboard(root: HTMLElement, d: Dashboard, a: DeskActions): HTMLElement {
  const t = a.t;
  const box = el("div", "insp-canvas study-dashboard");
  box.dataset.studyDashboard = "1";
  const head = el("h3", "insp-sect", t("desk.dash"));
  head.dataset.studySect = "desk-dash";   // MICRO-PT58 · its fold remembered by this key
  head.appendChild(document.createTextNode(" "));
  head.appendChild(helpGlyph(t("desk.dashHelp"), "desk-dash"));
  box.appendChild(head);
  const row = (key: string, ...kids: Array<Node | string>): HTMLElement => {
    const r = el("div", "desk-row");
    r.dataset.deskRow = key;
    r.appendChild(el("span", "desk-k", t(`desk.row.${key}`)));
    const v = el("span", "desk-v");
    for (const k of kids) v.append(k);
    r.appendChild(v);
    box.appendChild(r);
    return r;
  };
  const n = (ids: string[], probe: string, title?: string) =>
    link(String(ids.length), ids.length ? () => a.select(ids) : null, { deskCount: probe, n: String(ids.length) }, title ?? t("desk.selectTitle"));

  // the consistency
  const cons: Array<Node | string> = [n(d.units, "units"), ` ${t("desk.units")} · `, n(d.epochs, "epochs"), ` ${t("desk.epochs")} · `];
  if (LAB && d.works) cons.push(n(d.works, "works"), ` ${t("desk.works")} · `);   // MICRO-PT119 · the works: the lab's words
  cons.push(n(d.documents, "documents"), ` ${t("desk.documents")}`);
  row("consistency", ...cons);

  // the arc
  if (d.arc) {
    const f = d.arc.first, l = d.arc.last;
    const first = link(f.name, () => a.select([f.id]), { deskArc: "first", id: f.id });
    const last = link(l.name, () => a.select([l.id]), { deskArc: "last", id: l.id });
    const parts: Array<Node | string> = [first, span(f) ? ` (${span(f)})` : ""];
    if (l.id !== f.id) parts.push(" → ", last, span(l) ? ` (${span(l)})` : "");
    if (d.arc.undated.length) parts.push(` · `, link(t("desk.undated", { n: d.arc.undated.length }), () => a.select(d.arc!.undated), { deskCount: "undated", n: String(d.arc.undated.length) }));
    row("arc", ...parts);
  } else row("arc", el("span", "insp-hint", d.epochs.length ? t("desk.arcUndated") : t("desk.arcNone")));

  // the 3D coverage
  const c = d.coverage;
  if (c) {
    row("coverage",
      link(`${c.withProxy.length}/${c.units.length}`, c.without.length ? () => a.select(c.without) : null,
        { deskCount: "proxy", n: String(c.withProxy.length), of: String(c.units.length) }, t("desk.proxyTitle", { n: c.without.length })),
      ` ${t("desk.unitsWithProxy")} · `,
      link(`${c.epochsWithModel.length}/${c.epochs.length}`, c.epochsWithout.length ? () => a.select(c.epochsWithout) : null,
        { deskCount: "models", n: String(c.epochsWithModel.length), of: String(c.epochs.length) }, t("desk.modelsTitle", { n: c.epochsWithout.length })),
      ` ${t("desk.epochsWithModel")}`);
  } else row("coverage", el("span", "insp-hint", t("desk.coverageNone")));

  // the health of the paradata — MICRO-PT58 (E.D., «tabulazione eccessiva,
  // icone instead»): one compact chip per rule, its ICON with the rule's name
  // in the tooltip, the counts beside it; the nodes behind a second number
  const hr = row("health");
  hr.classList.add("desk-row-health");
  const hv = hr.querySelector(".desk-v")!;
  if (!d.health.length) hv.appendChild(el("span", "desk-ok", t("desk.healthOk")));
  for (const h of d.health) {
    const chip = el("span", `desk-chip desk-hchip${h.warn ? " desk-warn" : ""}`);
    chip.dataset.deskHealth = h.rule;
    chip.dataset.warn = String(h.warn);
    chip.dataset.info = String(h.info);
    const label = a.ruleLabel(h.rule);
    chip.title = `${label} — ${t("desk.healthChipTitle", { warn: h.warn, info: h.info, n: h.nodes.length })}`;
    chip.appendChild(ruleIcon(h.rule, label, a.ruleIcons));
    chip.appendChild(link(`${h.warn ? `▲${h.warn}` : ""}${h.warn && h.info ? " " : ""}${h.info ? `●${h.info}` : ""}`, () => a.openIssues(),
      { deskHealthOpen: h.rule }, `${label} · ${t("desk.healthTitle")}`));
    if (h.nodes.length) chip.append(link(`·${h.nodes.length}`, () => a.select(h.nodes), { deskHealthNodes: h.rule, n: String(h.nodes.length) },
      `${label} · ${t("desk.healthNodes", { n: h.nodes.length })}`));
    hv.appendChild(chip);
  }

  // who wrote in the graph — MICRO-PT58: the dev stack's test iDs are out of
  // the list (one muted line says what they signed), and a chart measures the
  // contribution of each real author
  const wr = row("writers");
  const wv = wr.querySelector(".desk-v")!;
  if (!d.writers.length) wv.appendChild(el("span", "insp-hint", t("desk.writersNone")));
  for (const w of d.writers.slice(0, 8)) {
    const s = el("span", "desk-chip");
    s.dataset.deskWriter = w.who;
    const more = a.whoNote?.(w.who);
    if (more) s.title = more;
    const shown = a.whoName(w.who);
    const name = document.createTextNode(`${shown} `);
    s.append(name, link(String(w.nodes.length), () => a.select(w.nodes), { deskWriterNodes: w.who, n: String(w.nodes.length) }, t("desk.writerTitle")));
    wv.appendChild(s);
    // MICRO-PT50 · a bare ORCID: its name arrives later, or never (the iD stays)
    if (shown === w.who && a.whoResolve && ORCID_RE.test(w.who.replace(/^https?:\/\/orcid\.org\//, "")))
      void a.whoResolve(w.who).then((nm) => {
        if (!nm) return;
        name.textContent = `${nm} `;
        s.dataset.deskWriterName = nm;
        s.title = t("desk.writerOrcid", { orcid: w.who });
        for (const lab of box.querySelectorAll<SVGTextElement>("[data-desk-contrib-name]"))
          if (lab.dataset.deskContribName === w.who) lab.textContent = nm.length > 18 ? `${nm.slice(0, 17)}…` : nm;
      }, () => { /* no answer: the iD stays */ });
  }
  if (d.writers.length > 8) wv.appendChild(el("span", "insp-hint", ` +${d.writers.length - 8}`));
  if (d.testWriters.length) {
    const n = new Set(d.testWriters.flatMap((w) => w.nodes)).size;
    const tw = el("span", "insp-hint desk-test-writers");
    tw.dataset.deskTestWriters = d.testWriters.map((w) => w.who).join(" ");
    tw.append(`${t("desk.testWriters", { names: d.testWriters.map((w) => w.name).join(", ") })} `);
    tw.appendChild(link(String(n), () => a.select([...new Set(d.testWriters.flatMap((w) => w.nodes))]), { deskTestNodes: "1", n: String(n) }, t("desk.testWritersTitle")));
    wv.appendChild(tw);
  }
  if (d.contrib.length) {
    const cr = row("contrib");
    cr.classList.add("desk-row-wide");
    const cv = cr.querySelector(".desk-v")!;
    cv.appendChild(contributionChart(d, a, t));
  }

  // MICRO-PT58 · the health as completeness, one bar per respect. MICRO-PT76:
  // out of the lab, no longer marked experimental; the bar of the works (and
  // its words) only when the lab hands the members in
  if (d.completeness) {
    const kr = row("complete");
    kr.classList.add("desk-row-wide");
    const words = LAB && d.completeness.some((b) => b.key === "work")
      ? `${t("desk.completeHelp")}\n\n${t("desk.completeHelpWork")}` : t("desk.completeHelp");
    kr.querySelector(".desk-k")!.append(" ", helpGlyph(words, "desk-complete"));
    kr.querySelector(".desk-v")!.appendChild(completenessChart(d.completeness, a, t));
  }

  // the linked studies
  const lr = row("linked");
  const lv = lr.querySelector(".desk-v")!;
  if (!d.linked.length) lv.appendChild(el("span", "insp-hint", t("desk.linkedNone")));
  for (const l of d.linked) {
    const s = el("span", "desk-chip");
    s.dataset.deskLinked = l.id;
    s.appendChild(link(l.name, l.kind === "graph" ? () => a.openGraph(l.id) : () => a.select([l.id]), { deskLinkedGo: l.id }));
    s.appendChild(el("span", "insp-hint", ` · ${t(`desk.linked.${l.kind}`)}`));
    lv.appendChild(s);
  }

  // the HDT of the graph (the lab)
  if (LAB && d.hdt) {   // MICRO-PT119 · folded out of the community with its texts
    const hr2 = row("hdt");
    const v = hr2.querySelector(".desk-v")!;
    if (!d.hdt.length) v.appendChild(el("span", "insp-hint", t("desk.hdtNone")));
    for (const h of d.hdt) {
      const s = el("span", "desk-chip");
      s.dataset.deskHdt = h.work;
      s.appendChild(link(h.name, a.openHdt ? () => a.openHdt!(h.work) : () => a.select([h.work]), { deskHdtGo: h.work }));
      const kinds = h.kinds.map((k) => a.kindLabel?.(k) ?? k).join(", ");
      s.appendChild(el("span", "insp-hint", ` · ${t("desk.hdtVals", { n: h.inForce, of: h.valuations })}${kinds ? ` (${kinds})` : ""}`));
      v.appendChild(s);
    }
  }
  root.appendChild(box);
  return box;
}

// ── MICRO-PT58 · icons, the contribution, the completeness ───────────────────

/** the icon of a warning's rule: a line glyph in the stroke of the text
 *  (window-icons.ts' grammar: 16 px box, currentColor), its name the tooltip */
const RULE_ICON_PATHS: Record<string, string> = {
  chronology: '<circle cx="8" cy="8" r="5.5"/><path d="M8 4.8V8l2.2 1.6"/>',
  dating: '<rect x="2.5" y="3.5" width="11" height="10" rx="1.5"/><path d="M2.5 6.5h11M5.5 2v3M10.5 2v3"/>',
  epoch: '<path d="M2.5 13.5h11M3.5 4h6M5.5 7h7M7 10h3.5"/>',
  inherit: '<path d="M8 2.5v8M5 7.5l3 3 3-3M3 13.5h10"/>',
  naming: '<path d="M3 4.5h10M3 8h6M3 11.5h8"/><path d="M12 9.5l1.5 1.5-3 3H9v-1.5z"/>',
  paradata: '<circle cx="4" cy="8" r="1.6"/><circle cx="12" cy="4" r="1.6"/><circle cx="12" cy="12" r="1.6"/><path d="M5.5 7.3 10.5 4.7M5.5 8.7l5 2.6"/>',
  author: '<circle cx="8" cy="5.5" r="2.5"/><path d="M3 13.5c.6-2.6 2.6-4 5-4s4.4 1.4 5 4"/>',
  ai: '<path d="M8 2.5 9.2 6.8 13.5 8 9.2 9.2 8 13.5 6.8 9.2 2.5 8 6.8 6.8z"/>',
  dupname: '<rect x="2.5" y="2.5" width="7" height="7" rx="1"/><rect x="6.5" y="6.5" width="7" height="7" rx="1"/>',
  verify: '<circle cx="7" cy="7" r="4"/><path d="M10 10l3.5 3.5"/>',
  language: '<circle cx="8" cy="8" r="5.5"/><path d="M2.5 8h11M8 2.5c1.6 1.6 2.4 3.4 2.4 5.5S9.6 11.9 8 13.5C6.4 11.9 5.6 10.1 5.6 8S6.4 4.1 8 2.5z"/>',
  uncontrolled: '<path d="M3 3.5h10l-4 5v4l-2 1.5v-5.5z"/>',
  vocabmissing: '<path d="M3 3h4.5c.8 0 .5.5.5 1v9c0-.6-.5-1-1-1H3zM13 3H8.5c-.8 0-.5.5-.5 1v9c0-.6.5-1 1-1H13z"/>',
  datamodel: '<rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="9" y="9" width="4.5" height="4.5" rx="1"/><path d="M7 4.8h3.2v4.2"/>',
  library: '<path d="M3 13.5V3.5M6 13.5V3.5M9 13.5 10.5 3.5M12.5 13.5 13.5 4"/>',
  "pattern-scale": '<circle cx="8" cy="8" r="5.5"/><circle cx="8" cy="8" r="2.5"/>',
};
export function ruleIcon(rule: string, label: string, extra?: Record<string, string>): HTMLElement {
  const i = el("span", "desk-hicon");
  i.dataset.deskRuleIcon = rule;
  i.setAttribute("role", "img");
  i.setAttribute("aria-label", label);
  const path = RULE_ICON_PATHS[rule] ?? extra?.[rule] ?? '<circle cx="8" cy="8" r="2.5"/>';
  i.innerHTML = `<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
  return i;
}
export const RULES_WITH_ICON: readonly string[] = Object.keys(RULE_ICON_PATHS);

const SVG_NS = "http://www.w3.org/2000/svg";
function svgEl(tag: string, attrs: Record<string, string | number>, text?: string): SVGElement {
  const e = document.createElementNS(SVG_NS, tag) as SVGElement;
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (text !== undefined) e.textContent = text;
  return e;
}
/** EMStudio's colours for the authors, in their order (CSS variables of
 *  style.css: both themes) */
const AUTHOR_INKS = ["var(--brand-ink, #073763)", "var(--accent, #bf9000)", "var(--ok, #2ca05a)", "var(--warn, #8a5a00)", "var(--text-muted, #6b7280)"];

/** MICRO-PT58 (E.D.: «sarebbe bello avere un grafico che misura il
 *  contributo») · one bar per author — born by their hand (full), changed
 *  (lighter) — and, when the stamps carry dates, the months as small columns
 *  stacked by author. A click on a bar selects that author's nodes. */
function contributionChart(d: Dashboard, a: DeskActions, t: T): HTMLElement {
  const wrap = el("div", "desk-contrib");
  wrap.dataset.deskContrib = String(d.contrib.length);
  const rows = d.contrib.slice(0, 6);
  const max = Math.max(1, ...rows.map((c) => c.created.length + c.changed.length));
  const W = 300, LW = 112, BW = W - LW - 34, RH = 16;
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${rows.length * RH + 4}`, width: "100%", role: "img", "aria-label": t("desk.contribAria") });
  rows.forEach((c, i) => {
    const y = i * RH + 2;
    const ink = AUTHOR_INKS[i % AUTHOR_INKS.length];
    const name = a.whoName(c.who);
    const lab = svgEl("text", { x: LW - 6, y: y + 11, "text-anchor": "end", class: "desk-contrib-name" }, name.length > 18 ? `${name.slice(0, 17)}…` : name);
    lab.dataset.deskContribName = c.who;
    svg.appendChild(lab);
    const wc = (c.created.length / max) * BW, wm = (c.changed.length / max) * BW;
    const g = svgEl("g", { class: "desk-contrib-bar" });
    g.dataset.deskContribBar = c.who;
    g.dataset.created = String(c.created.length);
    g.dataset.changed = String(c.changed.length);
    g.appendChild(svgEl("title", {}, t("desk.contribBarTitle", { name, created: c.created.length, changed: c.changed.length, edges: c.edges })));
    g.appendChild(svgEl("rect", { x: LW, y: y + 2, width: Math.max(wc, c.created.length ? 1.5 : 0), height: RH - 6, rx: 2, style: `fill:${ink}` }));
    g.appendChild(svgEl("rect", { x: LW + wc, y: y + 2, width: Math.max(wm, c.changed.length ? 1.5 : 0), height: RH - 6, rx: 2, style: `fill:${ink};opacity:.4` }));
    g.appendChild(svgEl("text", { x: LW + wc + wm + 4, y: y + 11, class: "desk-contrib-n" }, String(c.created.length + c.changed.length)));
    g.addEventListener("click", () => a.select([...c.created, ...c.changed]));
    svg.appendChild(g);
  });
  wrap.appendChild(svg);
  // the months, when the stamps carry dates
  const months = [...new Set(rows.flatMap((c) => Object.keys(c.months)))].sort();
  if (months.length > 1) {
    const tot = (m: string) => rows.reduce((s, c) => s + (c.months[m]?.created ?? 0) + (c.months[m]?.changed ?? 0), 0);
    const mx = Math.max(1, ...months.map(tot));
    const H = 46, cw = Math.max(6, Math.min(44, (W - 8) / months.length));
    const ts = svgEl("svg", { viewBox: `0 0 ${W} ${H + 12}`, width: "100%", role: "img", "aria-label": t("desk.contribMonthsAria") });
    ts.dataset.deskContribMonths = String(months.length);
    months.forEach((m, i) => {
      let y = H;
      const x = 4 + i * cw;
      rows.forEach((c, j) => {
        const v = (c.months[m]?.created ?? 0) + (c.months[m]?.changed ?? 0);
        if (!v) return;
        const h = (v / mx) * (H - 4);
        y -= h;
        const r = svgEl("rect", { x, y, width: cw - 2, height: Math.max(h, 1), style: `fill:${AUTHOR_INKS[j % AUTHOR_INKS.length]}` });
        r.appendChild(svgEl("title", {}, `${m} · ${a.whoName(c.who)} · ${v}`));
        ts.appendChild(r);
      });
      // the first and the last month named, under their own column
      if (i === 0 || i === months.length - 1)
        ts.appendChild(svgEl("text", { x: i === 0 ? x : x + cw - 2, y: H + 10, "text-anchor": i === 0 ? "start" : "end", class: "desk-contrib-m" }, m));
    });
    wrap.appendChild(ts);
  }
  const legend = el("div", "insp-hint desk-contrib-legend", t("desk.contribLegend", { edges: d.edgesSigned }));
  wrap.appendChild(legend);
  return wrap;
}

/** MICRO-PT58 · EXPERIMENTAL: the bars of completeness; a click selects
 *  what is missing (the thing to do) */
function completenessChart(bars: CompleteBar[], a: DeskActions, t: T): HTMLElement {
  const wrap = el("div", "desk-complete");
  wrap.dataset.deskComplete = String(bars.length);
  for (const b of bars) {
    const n = b.done.length + b.missing.length;
    const pct = b.ratio !== undefined ? Math.round(b.ratio * 100) : n ? Math.round((b.done.length / n) * 100) : 0;
    const r = el("div", "desk-cbar");
    r.dataset.deskCbar = b.key;
    r.dataset.done = String(b.done.length);
    r.dataset.of = String(n);
    r.appendChild(el("span", "desk-cbar-k", t(`desk.complete.${b.key}`)));
    const track = el("span", "desk-cbar-track");
    const fill = el("span", `desk-cbar-fill${pct >= 90 ? " desk-cbar-ok" : pct < 50 ? " desk-cbar-low" : ""}`);
    fill.style.width = `${pct}%`;
    track.appendChild(fill);
    track.title = t("desk.completeBarTitle", { done: b.done.length, of: n, missing: b.missing.length });
    r.appendChild(track);
    r.appendChild(link(`${pct}%`, b.missing.length ? () => a.select(b.missing) : null, { deskCbarMissing: b.key, n: String(b.missing.length) },
      t("desk.completeMissing", { n: b.missing.length })));
    wrap.appendChild(r);
    if (b.fields) wrap.appendChild(propsDetail(b, a, t));
  }
  return wrap;
}

/** MICRO-PT92 · S4 · under the bar of the units' properties: one line per box
 *  of the sheet (its label, its share), a click selects the units without it */
function propsDetail(b: CompleteBar, a: DeskActions, t: T): HTMLElement {
  const det = document.createElement("details");
  det.className = "desk-props";
  det.dataset.deskProps = String(b.fields!.length);
  const sum = document.createElement("summary");
  sum.textContent = t("pt92.propsDetail", { n: b.fields!.length, source: b.source ?? "" });
  det.appendChild(sum);
  for (const f of b.fields!) {
    const n = f.done.length + f.missing.length;
    const pct = n ? Math.round((f.done.length / n) * 100) : 0;
    const r = el("div", "desk-cbar desk-prop");
    r.dataset.deskProp = f.fid;
    r.dataset.done = String(f.done.length);
    r.dataset.of = String(n);
    r.appendChild(el("span", "desk-cbar-k", f.label));
    const track = el("span", "desk-cbar-track");
    const fill = el("span", `desk-cbar-fill${pct >= 90 ? " desk-cbar-ok" : pct < 50 ? " desk-cbar-low" : ""}`);
    fill.style.width = `${pct}%`;
    track.appendChild(fill);
    track.title = t("desk.completeBarTitle", { done: f.done.length, of: n, missing: f.missing.length });
    r.appendChild(track);
    r.appendChild(link(f.missing.length ? t("pt92.propMissing", { n: f.missing.length }) : "✓", f.missing.length ? () => a.select(f.missing) : null,
      { deskPropMissing: f.fid, n: String(f.missing.length) }, t("pt92.propMissingTitle", { n: f.missing.length, box: f.label })));
    det.appendChild(r);
  }
  return det;
}

// ── 3 · THE BIBLIOGRAPHY OF THE STUDY ───────────────────────────────────────

/** s3Dgraphy `bibliography` (MICRO-PT46): the bond, its reverse spelling, HP25 */
export const REFERRED = "is_referred_to_by";
export const REFERS = "refers_to";
export const PRODUCED = "study_produced_proposition_set";
export const PRODUCED_REVERSE = "was_created_by_study";
/** the type of an entry (em_document_types 2.3; node datamodel 1.6.72) */
export const PUBLICATION_TYPE = "bibliographic_documentation";
export const PUBLICATION_SUBTYPE = "publication";
/** MICRO-PT50 · what a study produced may be a DATASET (em_document_types 2.4,
 *  DCMI Type Dataset): an entry too, named by its citation */
export const DATASET_SUBTYPE = "dataset";
export type EntrySubtype = typeof PUBLICATION_SUBTYPE | typeof DATASET_SUBTYPE;

export interface BibEntry {
  document: string; name: string; url: string | null; publication: boolean;
  /** MICRO-PT50 · typed dataset */
  dataset: boolean;
  annotation: string | null; edge: EmEdge | null;
}
export interface StudyBib { study: string | null; cited: BibEntry[]; produced: BibEntry[] }

const dataOf = (n: EmNode | undefined): Record<string, unknown> => (n?.data ?? {}) as Record<string, unknown>;
export function isPublication(n: EmNode | undefined): boolean {
  return n?.node_type === "document" && dataOf(n).document_subtype === PUBLICATION_SUBTYPE;
}
export function isDataset(n: EmNode | undefined): boolean {
  return n?.node_type === "document" && dataOf(n).document_subtype === DATASET_SUBTYPE;
}
/** an ENTRY: a publication or a dataset (s3Dgraphy `bibliography.is_entry`) */
export function isEntry(n: EmNode | undefined): boolean { return isPublication(n) || isDataset(n); }
function entry(doc: EmDocument, did: string, edge: EmEdge | null): BibEntry | null {
  const d = doc.graph.nodes.find((n) => n.id === did);
  if (!d || isRemoved(d)) return null;
  const ann = (edge?.attributes as Record<string, unknown> | undefined)?.annotation;
  const url = dataOf(d).url ?? (d as Record<string, unknown>).url;
  return { document: did, name: String(d.name ?? did), url: typeof url === "string" && url ? url : null,
           publication: isPublication(d), dataset: isDataset(d), annotation: typeof ann === "string" && ann.trim() ? ann : null, edge };
}

/** The literature of a node (a study, a work), read from its edges in either
 *  spelling — the same reading as s3Dgraphy `bibliography.bibliography`. */
export function bibliographyOf(doc: EmDocument, nodeId: string): BibEntry[] {
  const out: BibEntry[] = [];
  for (const e of doc.graph.edges) {
    if (isRemoved(e as never)) continue;
    const did = e.edge_type === REFERRED && e.source === nodeId ? e.target
      : e.edge_type === REFERS && e.target === nodeId ? e.source : null;
    if (!did || out.some((x) => x.document === did)) continue;
    const en = entry(doc, did, e);
    if (en) out.push(en);
  }
  return out;
}

/** The two lists of a study (s3Dgraphy `bibliography.study_bibliography`). */
export function studyBibliography(doc: EmDocument, studyId: string | null): StudyBib {
  if (!studyId) return { study: null, cited: [], produced: [] };
  const produced: BibEntry[] = [];
  for (const e of doc.graph.edges) {
    if (isRemoved(e as never)) continue;
    const did = e.edge_type === PRODUCED && e.source === studyId ? e.target
      : e.edge_type === PRODUCED_REVERSE && e.target === studyId ? e.source : null;
    if (!did || produced.some((x) => x.document === did)) continue;
    if (doc.graph.nodes.find((n) => n.id === did)?.node_type !== "document") continue;   // a proposition set (GraphNode) is not an entry
    const en = entry(doc, did, e);
    if (en) produced.push({ ...en, annotation: null });
  }
  return { study: studyId, cited: bibliographyOf(doc, studyId), produced };
}

/** What a new entry, or an existing document, is. */
export type BibSource = { id: string } | { citation: string; url: string; subtype?: EntrySubtype };
export interface BibActions {
  t: T;
  /** the documents of the graph (to choose an existing one) */
  /** `publication`: an ENTRY (a publication or a dataset, MICRO-PT50) */
  documents(): Array<{ id: string; name: string; publication: boolean }>;
  select(id: string): void;
  /** put `source` in the list `list` of the owner, with an annotation (cited only) */
  add(list: "cited" | "produced", source: BibSource, annotation: string): void;
  /** change the annotation on the bond */
  annotate(edge: EmEdge, text: string): void;
  /** take the document out of the list (the document stays) */
  remove(list: "cited" | "produced", entry: BibEntry): void;
}

/** one entry's row: the citation (a link to the document), its DOI/URL, the
 *  annotation (editable on the bond when `annotate`), «Remove» */
export function bibRow(e: BibEntry, a: Pick<BibActions, "t" | "select">, opts: {
  probe: string; annotate?: (text: string) => void; remove?: () => void; muted?: boolean; note?: string }): HTMLElement {
  const t = a.t;
  const r = el("div", `bib-row${opts.muted ? " bib-inherited" : ""}`);
  r.dataset.bibRow = opts.probe;
  r.dataset.document = e.document;
  const nm = el("a", "hdt-link bib-cit", e.name);
  nm.addEventListener("click", () => a.select(e.document));
  r.appendChild(nm);
  if (e.dataset) r.appendChild(el("span", "insp-hint bib-dataset", ` · ${t("bib.dataset")}`));
  else if (!e.publication) r.appendChild(el("span", "insp-hint", ` · ${t("bib.notPublication")}`));
  if (e.url) {
    const u = el("a", "bib-url", e.url) as HTMLAnchorElement;
    if (/^https?:\/\//.test(e.url) || /^10\.\d+\//.test(e.url)) {
      u.href = /^10\./.test(e.url) ? `https://doi.org/${e.url}` : e.url;
      u.target = "_blank";
      u.rel = "noopener";
    }
    r.append(document.createTextNode(" · "), u);
  }
  if (opts.note) r.appendChild(el("span", "insp-hint bib-from", ` · ${opts.note}`));
  if (opts.remove) {
    const x = el("button", "insp-btn bib-remove", t("bib.remove")) as HTMLButtonElement;
    x.type = "button";
    x.title = t("bib.removeTitle");
    x.dataset.bibRemove = e.document;
    x.addEventListener("click", opts.remove);
    r.appendChild(x);
  }
  if (opts.annotate) {
    const ann = document.createElement("textarea");
    ann.className = "bib-ann";
    ann.rows = 2;
    ann.placeholder = t("bib.annotationPh");
    ann.value = e.annotation ?? "";
    ann.dataset.bibAnn = e.document;
    ann.title = t("bib.annotationTitle");
    ann.addEventListener("change", () => opts.annotate!(ann.value));
    r.appendChild(ann);
  } else if (e.annotation) r.appendChild(el("div", "bib-ann-text", e.annotation));
  return r;
}

/** the small form: a new entry (citation, DOI/URL) or a document of the graph,
 *  and the annotation (when `withAnnotation`) */
export function bibAddForm(a: Pick<BibActions, "t" | "documents">, probe: string, withAnnotation: boolean,
                           go: (source: BibSource, annotation: string) => void, withKind = false): HTMLElement {
  const t = a.t;
  const add = el("details", "bib-add");
  add.dataset.bibAdd = probe;
  add.appendChild(el("summary", "", t("bib.add")));
  const form = el("div", "hdt-form");
  const sel = document.createElement("select");
  sel.dataset.bibF = "pick";
  sel.appendChild(new Option(t("bib.new"), ""));
  const docs = a.documents();
  const pubs = docs.filter((d) => d.publication), others = docs.filter((d) => !d.publication);
  const group = (label: string, list: typeof docs) => {
    if (!list.length) return;
    const g = document.createElement("optgroup");
    g.label = label;
    for (const d of list) g.appendChild(new Option(d.name, d.id));
    sel.appendChild(g);
  };
  group(t("bib.pickPublications"), pubs);
  group(t("bib.pickDocuments"), others);
  const field = (label: string, key: string, ph: string): { box: HTMLElement; input: HTMLInputElement } => {
    const box = el("label", "hdt-field");
    box.appendChild(el("span", "insp-field-label", label));
    const input = document.createElement("input");
    input.type = "text";
    input.dataset.bibF = key;
    input.placeholder = ph;
    box.appendChild(input);
    return { box, input };
  };
  const pickBox = el("label", "hdt-field");
  pickBox.append(el("span", "insp-field-label", t("bib.pick")), sel);
  const cit = field(t("bib.citation"), "citation", t("bib.citationPh"));
  const url = field(t("bib.url"), "url", t("bib.urlPh"));
  const fresh = [cit.box, url.box];
  // MICRO-PT50 · what a study produced: a publication or a dataset
  let kind: HTMLSelectElement | null = null;
  if (withKind) {
    const box = el("label", "hdt-field");
    box.appendChild(el("span", "insp-field-label", t("bib.kind")));
    kind = document.createElement("select");
    kind.dataset.bibF = "subtype";
    kind.append(new Option(t("bib.kindPublication"), PUBLICATION_SUBTYPE), new Option(t("bib.kindDataset"), DATASET_SUBTYPE));
    box.appendChild(kind);
    fresh.push(box);
  }
  sel.addEventListener("change", () => { for (const b of fresh) b.hidden = !!sel.value; });
  let ann: HTMLTextAreaElement | null = null;
  form.append(pickBox, ...fresh);
  if (withAnnotation) {
    const box = el("label", "hdt-field");
    box.appendChild(el("span", "insp-field-label", t("bib.annotation")));
    ann = document.createElement("textarea");
    ann.rows = 2;
    ann.dataset.bibF = "annotation";
    ann.placeholder = t("bib.annotationPh");
    box.appendChild(ann);
    form.appendChild(box);
  }
  const b = el("button", "insp-btn", t("bib.addGo")) as HTMLButtonElement;
  b.type = "button";
  b.dataset.bibAddGo = probe;
  b.addEventListener("click", () => {
    const source: BibSource | null = sel.value ? { id: sel.value }
      : cit.input.value.trim() ? { citation: cit.input.value.trim(), url: url.input.value.trim(),
                                   ...(kind ? { subtype: kind.value as EntrySubtype } : {}) } : null;
    if (!source) { cit.input.focus(); return; }
    go(source, ann?.value.trim() ?? "");
  });
  form.appendChild(b);
  form.appendChild(el("div", "insp-hint", t(withKind ? "bib.entryHintKind" : "bib.entryHint")));
  add.appendChild(form);
  return add;
}

/** «Bibliography of the study»: «Cites» and «Produced», kept apart. */
export function renderStudyBibliography(root: HTMLElement, b: StudyBib, a: BibActions): HTMLElement {
  const t = a.t;
  const box = el("div", "insp-canvas study-bib");
  box.dataset.studyBib = b.study ?? "";
  const head = el("h3", "insp-sect", t("bib.study"));
  head.dataset.studySect = "bib-study";   // MICRO-PT58 · its fold remembered by this key
  head.appendChild(document.createTextNode(" "));
  head.appendChild(helpGlyph(t("bib.studyHelp"), "bib-study"));
  box.appendChild(head);
  if (!b.study) {
    box.appendChild(el("div", "insp-hint", t("bib.noStudy")));
    root.appendChild(box);
    return box;
  }
  const list = (key: "cited" | "produced", entries: BibEntry[]) => {
    const s = el("div", "bib-list");
    s.dataset.bibList = key;
    s.dataset.n = String(entries.length);
    const h = el("div", "setup-obj-head", t(`bib.${key}`));
    h.appendChild(document.createTextNode(" "));
    h.appendChild(helpGlyph(t(`bib.${key}Help`), `bib-${key}`));
    s.appendChild(h);
    if (!entries.length) s.appendChild(el("div", "insp-hint", t(`bib.${key}None`)));
    for (const e of entries)
      s.appendChild(bibRow(e, a, { probe: key, remove: () => a.remove(key, e),
                                   annotate: key === "cited" && e.edge ? (text) => a.annotate(e.edge!, text) : undefined }));
    s.appendChild(bibAddForm(a, key, key === "cited", (src, ann) => a.add(key, src, ann), key === "produced"));
    box.appendChild(s);
  };
  list("cited", b.cited);
  list("produced", b.produced);
  root.appendChild(box);
  return box;
}
