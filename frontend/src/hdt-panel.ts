/**
 * MICRO-PT43 (E.D., 11 Dec 2026) · THE HDT PANEL and THE OBJECTS OF THE STUDY.
 *
 * EMBARGO (MICRO-SEG30): the function `hdt-panel` of the register
 * (features.ts). This module is reached ONLY through `featureOn("hdt-panel")`
 * in main.ts (`HDT_ON`, `LAB` first): in the community build nothing imports
 * it, and its texts live in the `LAB_TEXTS` blocks of i18n.ts.
 *
 * The decisions (brain `decisioni/posizione-stratigrafia-landscape-pattern-
 * hdt`, third and fifth rounds; HDT-O v1.1):
 *   · the work acts as HC1 when it is CROWNED: at least one HC10 Heritage
 *     Valuation in force `values` it (HP14). Valuations are plural, typed
 *     (researcher · community · institution), dated, and may contradict each
 *     other: none is chosen; an HC12 Heritage Declaration Event opens
 *     (`initiated`, HP16) or closes (`terminated`, HP17) one;
 *   · the twin of a work is an HDTNode the work `has_digital_twin` (HP1,
 *     connections 1.6.68), without `hdto_role` (the study's twin is not a
 *     work's); its proposition set is the SLICE of the work, computed;
 *   · how an HDT stands towards the others: identities on the same object
 *     (works sharing units), part of (HP3, derived), came before in the same
 *     place;
 *   · the study DECLARES its objects: the main one (HP23, a work or an HC1),
 *     the specific ones (HP26); the graph proposes candidates (crowned works,
 *     works of the highest scale) and the researcher confirms — being in the
 *     graph is not enough.
 *
 * NOTHING IS COMPUTED HERE (CLAUDE.md, invariant 2): the bridge answers
 * `POST /heritage` with s3Dgraphy's `heritage` (the route is in
 * tools/em_py_lab.py: the community sidecar has none). The panel is pure DOM
 * from that answer; every gesture is a callback main.ts writes through the
 * store (only nodes and edges the datamodel declares, nothing new in `data`).
 */
import { fmSignature } from "./functional-matrix";
import { glyphByKey, glyphSvg } from "./glyphs";
import { crownGlyphKey, crownKinds } from "./pattern-canvas";
import { helpGlyph } from "./help-glyph";

// ── the answer of the bridge (s3dgraphy.heritage) ───────────────────────────

export type ValuationKind = "researcher" | "community" | "institution";
export const VALUATION_KINDS: readonly ValuationKind[] = ["researcher", "community", "institution"];

export interface HRef { id: string; name: string }
export interface HAct { id: string; name: string; date: number | null; sources?: HRef[] }
export interface HValuation {
  id: string; name: string; kind: ValuationKind | null; targets: string[];
  start: number | null; end: number | null;
  initiated_by: HAct[]; terminated_by: HAct[]; in_force: boolean;
  authors: HRef[]; sources: HRef[];
}
export interface HTwin { state: "provisional" | "registered"; id: string; name: string | null; key: string | null }
export interface HWork {
  id: string; name: string; scale: string | null; crowned: boolean; in_force: string[];
  valuations: HValuation[]; twins: HTwin[];
}
export interface HObject { id: string; name: string; node_type: string | null; work: boolean; crowned: boolean }
export interface HCandidate { work: string; name: string; scale: string | null; why: string[]; crowned: boolean; chosen: "main" | "specific" | null }
export interface HNeighbour { work: string; name: string; scale?: string | null; crowned?: boolean; shared?: string[]; through?: string[]; life?: Array<number | null> }
export interface HNeighbours {
  work: string; name: string; crowned: boolean; start: number | null;
  same_object: HNeighbour[]; part_of: HNeighbour[]; components: HNeighbour[]; came_before: HNeighbour[];
}
export interface HeritageAnswer {
  ok: boolean; works: HWork[];
  components: Array<{ component: string; of: string; through: string[] }>;
  coherence: { warnings: string[] };
  study?: { study: string | null; main: HObject[]; specific: HObject[] };
  candidates?: HCandidate[];
  neighbours?: HNeighbours;
}

export type HStatus = "idle" | "loading" | "ok" | "off" | "missing" | "error";
export interface HState { status: HStatus; answer: HeritageAnswer | null; error?: string; work: string | null }

export interface HdtHost {
  bridge(): Promise<string>;
  doc(): { owner: object; json: () => string;
           nodes: ReadonlyArray<{ id: string; node_type?: string; name?: string | null; data?: unknown; description?: string | null }>;
           edges: ReadonlyArray<{ edge_type?: string; source: string; target: string }> } | null;
  lang(): string;
  /** an answer landed: repaint the Inspector and the Study setup */
  changed(): void;
}

let host: HdtHost | null = null;
export function setHdtHost(h: HdtHost): void { host = h; }

let state: HState = { status: "idle", answer: null, work: null };
let lastSig: string | null = null;
let lastOwner: object | null = null;
/** the neighbours of each work asked about, for the document as it is
 *  (`lastSig`): the Inspector and the Study setup may show two works at once,
 *  and neither asks again for the other's */
let neighbours = new Map<string, HNeighbours>();
let asking: string | null = null;
/** how the HDT of `work` stands towards the others (null: not asked yet) */
export function hdtNeighbours(work: string): HNeighbours | null { return neighbours.get(work) ?? null; }
let seq = 0;
let timer: ReturnType<typeof setTimeout> | null = null;

/** the last answer (null: none yet) and how it stands */
export function hdtState(): HState { return state; }

/** Ask when the document (or the work asked about) changed. Cheap when nothing did. */
export function hdtAsk(work: string | null): void {
  if (!host) return;
  const doc = host.doc();
  if (!doc) { state = { status: "idle", answer: null, work: null }; lastSig = null; neighbours = new Map(); return; }
  const lang = host.lang().toLowerCase().startsWith("it") ? "it" : "en";
  const sig = fmSignature(doc, null, lang);
  const failed = state.status === "off" || state.status === "error";
  const fresh = sig === lastSig && doc.owner === lastOwner;
  if (fresh && !failed && (!work || neighbours.has(work) || asking === work)) return;
  if (doc.owner !== lastOwner) state = { status: "idle", answer: null, work: null };
  if (!fresh) neighbours = new Map();
  lastSig = sig;
  lastOwner = doc.owner;
  asking = work;
  if (timer != null) clearTimeout(timer);
  const body = `{"doc":${doc.json()},"lang":"${lang}"${work ? `,"work":${JSON.stringify(work)}` : ""}}`;
  timer = setTimeout(() => { timer = null; void ask(body, work); }, state.status === "idle" ? 0 : 250);
}

async function ask(body: string, work: string | null): Promise<void> {
  if (!host) return;
  const mine = ++seq;
  if (state.status !== "ok") state = { ...state, status: "loading" };
  let next: HState;
  try {
    const res = await fetch(`${await host.bridge()}/heritage`, { method: "POST", headers: { "Content-Type": "application/json" }, body });
    if (res.status === 404) next = { status: "missing", answer: null, work };
    else if (!res.ok) {
      let msg = `bridge error ${res.status}`;
      try { const j = await res.json(); if (j?.error) msg = String(j.error); } catch { /* not JSON */ }
      next = { status: "error", answer: null, error: msg, work };
    } else next = { status: "ok", answer: (await res.json()) as HeritageAnswer, work };
  } catch {
    next = { status: "off", answer: null, work };
  }
  if (mine !== seq) return;
  asking = null;
  state = next;
  if (next.answer?.neighbours) neighbours.set(next.answer.neighbours.work, next.answer.neighbours);
  host.changed();
}

/** For a test or a reload: forget the answer. */
export function hdtReset(): void {
  if (timer != null) clearTimeout(timer);
  timer = null; lastSig = null; lastOwner = null; seq++; neighbours = new Map(); asking = null;
  state = { status: "idle", answer: null, work: null };
}

// ── what the gestures send to main.ts ───────────────────────────────────────

export interface NewValuation {
  kind: ValuationKind | null;
  name: string;
  /** an author of the graph, or a new one by name */
  who: { id: string } | { name: string } | null;
  start: string; end: string;
  /** a document of the graph, or a new one by name (the source of its dates) */
  source: { id: string } | { name: string } | null;
}
export interface NewDeclaration {
  verb: "initiated" | "terminated";
  valuation: string;
  name: string; date: string;
  who: { id: string } | { name: string } | null;
  source: { id: string } | { name: string } | null;
}
export interface HdtActions {
  t(key: string, vars?: Record<string, string | number>): string;
  /** the authors and documents of the graph (for «who» and «source») */
  authors(): HRef[];
  documents(): HRef[];
  select(id: string): void;
  createTwin(work: string): void;
  addValuation(work: string, v: NewValuation): void;
  addDeclaration(d: NewDeclaration): void;
}
export interface StudyActions {
  t(key: string, vars?: Record<string, string | number>): string;
  select(id: string): void;
  /** HP23: the main object (replaces the work that was main); null clears it */
  setMain(id: string | null): void;
  /** HP26: add or remove a specific object */
  toggleSpecific(id: string, on: boolean): void;
  /** open the HDT panel of a work in the desk */
  openPanel(work: string): void;
}

// ── small DOM ────────────────────────────────────────────────────────────────

function el(tag: string, cls?: string, text?: string): HTMLElement {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}
function btn(text: string, run: () => void, data: Record<string, string>, title?: string, disabled = false): HTMLButtonElement {
  const b = el("button", "insp-btn", text) as HTMLButtonElement;
  b.type = "button";
  for (const [k, v] of Object.entries(data)) b.dataset[k] = v;
  if (title) b.title = title;
  b.disabled = disabled;
  b.addEventListener("click", run);
  return b;
}
/** the crown, small (inline SVG). MICRO-PT45 · the pediment of the datamodel,
 *  FULL or «IN ATTESA» (pending: an outline since PT48, the dashed one of PT45 crumbled
 *  at 12-16 px) by the kinds of the valuations in force (render_modes.work_crown);
 *  `kinds` given, or read from the crown the Palimpsest knows for `workId` */
export function crownMark(px = 14, kinds?: readonly string[] | null, workId?: string): HTMLElement {
  const s = el("span", "hdt-crown");
  const k = kinds ?? (workId ? crownKinds(workId) : null);
  const key = crownGlyphKey(k);
  s.dataset.hdtCrown = key === "crown" ? "full" : key === "crown:pending" || key === "crown:researcher" ? "pending" : "1";
  const g = glyphByKey(key);
  const wpx = g && g.aspect > 1 ? Math.round(px * Math.min(g.aspect, 1.4)) : px;
  if (g) s.innerHTML = glyphSvg(g, null, px);
  s.style.display = "inline-block";
  s.style.width = `${wpx}px`;
  s.style.height = `${px}px`;
  s.style.verticalAlign = "-2px";
  s.style.marginRight = "4px";
  return s;
}
const year = (v: number | null | undefined): string => (v == null ? "?" : String(Math.round(v)));
const refs = (r: HRef[] | undefined): string => (r ?? []).map((x) => x.name).join(", ");

/** the status line of an answer not there (loading, the bridge down…), or null */
export function hdtNote(t: HdtActions["t"]): HTMLElement | null {
  const st = state.status;
  if (st === "ok" && state.answer) return null;
  const key = st === "missing" ? "hdt.missing" : st === "off" ? "hdt.off" : st === "error" ? "hdt.error" : "hdt.loading";
  const p = el("div", "insp-hint", t(key, { why: state.error ?? "" }));
  p.dataset.hdtState = st;
  return p;
}

// ── a «who» and a «source» chooser: the graph's, or a new one by name ──────

function chooser(label: string, items: HRef[], probe: string, newLabel: string, t: HdtActions["t"]): {
  box: HTMLElement; value(): { id: string } | { name: string } | null } {
  const box = el("label", "hdt-field");
  box.appendChild(el("span", "insp-field-label", label));
  const sel = document.createElement("select");
  sel.dataset.hdtF = probe;
  sel.appendChild(new Option(t("hdt.none"), ""));
  for (const i of items) sel.appendChild(new Option(i.name, i.id));
  sel.appendChild(new Option(newLabel, "\u0000new"));
  const inp = document.createElement("input");
  inp.type = "text";
  inp.dataset.hdtF = `${probe}New`;
  inp.placeholder = newLabel;
  inp.hidden = true;
  sel.addEventListener("change", () => { inp.hidden = sel.value !== "\u0000new"; if (!inp.hidden) inp.focus(); });
  box.append(sel, inp);
  return {
    box,
    value: () => sel.value === "\u0000new" ? (inp.value.trim() ? { name: inp.value.trim() } : null)
      : sel.value ? { id: sel.value } : null,
  };
}
function field(label: string, probe: string, placeholder = "", type = "text"): { box: HTMLElement; input: HTMLInputElement } {
  const box = el("label", "hdt-field");
  box.appendChild(el("span", "insp-field-label", label));
  const input = document.createElement("input");
  input.type = type;
  input.dataset.hdtF = probe;
  input.placeholder = placeholder;
  box.appendChild(input);
  return { box, input };
}

// ── THE HDT PANEL of one work ───────────────────────────────────────────────

/** Render the HDT panel of `workId` into `root` from the last answer. */
export function renderHdtPanel(root: HTMLElement, workId: string, a: HdtActions, sa?: StudyActions): HTMLElement {
  const t = a.t;
  const box = el("div", "insp-canvas hdt-panel");
  box.dataset.hdtPanel = workId;
  const ans = state.answer;
  const w = ans?.works.find((x) => x.id === workId) ?? null;
  const head = el("h3", "insp-sect");
  if (w?.crowned) head.appendChild(crownMark(14, [...new Set(w.valuations.filter((v) => v.in_force && v.kind).map((v) => v.kind as string))]));
  head.appendChild(document.createTextNode(t("hdt.title", { name: w?.name ?? workId })));
  head.appendChild(document.createTextNode(" "));
  head.appendChild(helpGlyph(t("hdt.help"), "hdt-panel"));
  box.appendChild(head);
  const note = hdtNote(t);
  if (note || !ans) { if (note) box.appendChild(note); root.appendChild(box); return box; }
  if (!w) { box.appendChild(el("div", "insp-hint", t("hdt.notWork"))); root.appendChild(box); return box; }

  // the crown: computed, said
  const live = w.valuations.filter((v) => v.in_force);
  const crown = el("div", "hdt-crown-line");
  crown.dataset.hdtCrowned = w.crowned ? "1" : "0";
  crown.dataset.hdtInForce = String(live.length);
  crown.textContent = w.crowned
    ? t("hdt.crowned", { n: live.length, kinds: [...new Set(live.map((v) => v.kind ? t(`hdt.kind.${v.kind}`) : t("hdt.kind.none")))].join(", ") })
    : w.valuations.length ? t("hdt.notCrownedClosed") : t("hdt.notCrowned");
  crown.appendChild(document.createTextNode(" "));
  crown.appendChild(helpGlyph(t("hdt.crownHelp"), "hdt-crown"));
  box.appendChild(crown);

  // MICRO-PT43 · in this study: the main object (HP23), a specific one (HP26), or only cited
  const so = ans.study;
  if (sa && so) {
    const role = so.main.some((o) => o.id === workId) ? "main" : so.specific.some((o) => o.id === workId) ? "specific" : "cited";
    const line = el("div", "hdt-study-role");
    line.dataset.hdtStudyRole = role;
    line.appendChild(el("span", "", t(`hdt.inStudy.${role}`)));
    if (!so.study) line.appendChild(el("span", "insp-hint", ` · ${t("setup.noStudy")}`));
    else if (role === "cited") {
      line.appendChild(btn(t("setup.asMain"), () => sa.setMain(workId), { hdtAsMain: workId }, t("setup.asMainTitle")));
      line.appendChild(btn(t("setup.asSpecific"), () => sa.toggleSpecific(workId, true), { hdtAsSpecific: workId }, t("setup.asSpecificTitle")));
    } else if (role === "specific")
      line.appendChild(btn(t("setup.unset"), () => sa.toggleSpecific(workId, false), { hdtUnsetSpecific: workId }, t("setup.unsetSpecTitle")));
    else line.appendChild(btn(t("setup.unset"), () => sa.setMain(null), { hdtUnsetMain: workId }, t("setup.unsetMainTitle")));
    box.appendChild(line);
  }

  // the twin (HP1)
  const tw = el("div", "hdt-twin");
  tw.dataset.hdtTwin = w.twins.length ? w.twins[0].id : "";
  if (w.twins.length) {
    for (const x of w.twins)
      tw.appendChild(el("div", "", t("hdt.twinIs", { name: x.name ?? x.id, state: t(x.state === "registered" ? "insp.twinStateRegistered" : "insp.twinStateProvisional") })));
  } else {
    tw.appendChild(btn(t("hdt.twinCreate"), () => a.createTwin(workId), { hdtTwinCreate: workId },
      w.crowned ? t("hdt.twinCreateTitle") : t("hdt.twinNeedsCrown"), !w.crowned));
    if (!w.crowned) tw.appendChild(el("div", "insp-hint", t("hdt.twinNeedsCrown")));
  }
  box.appendChild(tw);

  renderValuations(box, workId, w.valuations, a);

  // how this HDT stands towards the others
  const nb = neighbours.get(workId) ?? null;
  box.appendChild(el("label", "insp-field-label", t("hdt.relations")));
  const rel = el("div", "hdt-rels");
  if (!nb) rel.appendChild(el("div", "insp-hint", t("hdt.loading")));
  else {
    const group = (key: "same" | "part" | "comp" | "before", items: HNeighbour[], line: (n: HNeighbour) => string) => {
      const g = el("div", "hdt-rel");
      g.dataset.hdtRel = key;
      g.dataset.n = String(items.length);
      const h = el("div", "hdt-rel-head", t(`hdt.rel.${key}`));
      h.appendChild(document.createTextNode(" "));
      h.appendChild(helpGlyph(t(`hdt.rel.${key}Help`), `hdt-rel-${key}`));
      g.appendChild(h);
      if (!items.length) g.appendChild(el("div", "insp-hint", t("hdt.rel.none")));
      for (const n of items) {
        const r = el("div", "hdt-rel-row");
        r.dataset.hdtRelWork = n.work;
        if (n.crowned) r.appendChild(crownMark(12, null, n.work));
        const l = el("a", "hdt-link", n.name);
        l.addEventListener("click", () => a.select(n.work));
        r.append(l, document.createTextNode(line(n)));
        g.appendChild(r);
      }
      rel.appendChild(g);
    };
    group("same", nb.same_object, (n) => ` · ${t("hdt.rel.shared", { n: n.shared?.length ?? 0 })}`);
    group("part", nb.part_of, (n) => n.through?.length ? ` · ${t("hdt.rel.through", { n: n.through.length })}` : "");
    group("comp", nb.components, (n) => n.through?.length ? ` · ${t("hdt.rel.through", { n: n.through.length })}` : "");
    group("before", nb.came_before, (n) => ` · ${t("hdt.rel.from", { y: year(n.life?.[0] ?? null) })}`);
  }
  box.appendChild(rel);
  root.appendChild(box);
  return box;
}

/** MICRO-PT52 · the valuations of `targetId` (a work or an HC1), all of them,
 *  in force or not, with the buttons of the declarations, and the form that
 *  adds one: the HDT panel of a work and the HDT view of an HC1 draw the same */
export function renderValuations(box: HTMLElement, targetId: string, valuations: HValuation[], a: HdtActions): void {
  const t = a.t;
  // the valuations: all of them, in force or not (none is chosen)
  box.appendChild(el("label", "insp-field-label", t("hdt.valuations")));
  const list = el("div", "hdt-vals");
  list.dataset.hdtVals = String(valuations.length);
  if (!valuations.length) list.appendChild(el("div", "insp-hint", t("hdt.valuationsNone")));
  for (const v of valuations) {
    const row = el("div", "hdt-val");
    row.dataset.hdtVal = v.id;
    row.dataset.hdtInForce = v.in_force ? "1" : "0";
    row.dataset.hdtKind = v.kind ?? "";
    const kind = v.kind ? t(`hdt.kind.${v.kind}`) : t("hdt.kind.none");
    const when = v.start != null || v.end != null ? `${year(v.start)}–${v.end != null ? year(v.end) : ""}` : "";
    const line = el("div", "hdt-val-line");
    const nm = el("a", "hdt-link", v.name || kind);
    nm.addEventListener("click", () => a.select(v.id));
    line.append(nm, document.createTextNode(` · ${kind}`));
    if (v.authors.length) line.appendChild(document.createTextNode(` · ${t("hdt.who")}: ${refs(v.authors)}`));
    if (when) line.appendChild(document.createTextNode(` · ${t("hdt.when")}: ${when}`));
    if (v.sources.length) line.appendChild(document.createTextNode(` · ${t("hdt.source")}: ${refs(v.sources)}`));
    row.appendChild(line);
    const acts: string[] = [];
    for (const o of v.initiated_by) acts.push(t("hdt.openedBy", { name: o.name, date: year(o.date) }));
    for (const c of v.terminated_by) acts.push(t("hdt.closedBy", { name: c.name, date: year(c.date) }));
    row.appendChild(el("div", "insp-hint", `${v.in_force ? t("hdt.inForce") : t("hdt.notInForce")}${acts.length ? ` · ${acts.join(" · ")}` : ""}`));
    // a declaration that opens or closes it
    const dl = el("div", "hdt-decl-btns");
    dl.appendChild(btn(t("hdt.declOpen"), () => openDecl(row, v.id, "initiated", a), { hdtDecl: `${v.id}:initiated` }, t("hdt.declOpenTitle")));
    dl.appendChild(btn(t("hdt.declClose"), () => openDecl(row, v.id, "terminated", a), { hdtDecl: `${v.id}:terminated` }, t("hdt.declCloseTitle")));
    row.appendChild(dl);
    list.appendChild(row);
  }
  box.appendChild(list);

  // add a valuation
  const add = el("details", "hdt-add");
  add.dataset.hdtAdd = targetId;
  add.appendChild(el("summary", "", t("hdt.addValuation")));
  const form = el("div", "hdt-form");
  const kindBox = el("label", "hdt-field");
  kindBox.appendChild(el("span", "insp-field-label", t("hdt.nature")));
  const kindSel = document.createElement("select");
  kindSel.dataset.hdtF = "kind";
  for (const k of VALUATION_KINDS) kindSel.appendChild(new Option(t(`hdt.kind.${k}`), k));
  kindSel.appendChild(new Option(t("hdt.kind.none"), ""));
  kindBox.append(kindSel, helpGlyph(t("hdt.natureHelp"), "hdt-nature"));
  const who = chooser(t("hdt.who"), a.authors(), "who", t("hdt.newAuthor"), t);
  const start = field(t("hdt.start"), "start", t("hdt.yearPh"));
  const end = field(t("hdt.end"), "end", t("hdt.yearPh"));
  const src = chooser(t("hdt.source"), a.documents(), "src", t("hdt.newDocument"), t);
  const name = field(t("hdt.name"), "name", t("hdt.namePh"));
  const go = btn(t("hdt.addValuationGo"), () => {
    a.addValuation(targetId, {
      kind: (kindSel.value || null) as ValuationKind | null, name: name.input.value.trim(),
      who: who.value(), start: start.input.value.trim(), end: end.input.value.trim(), source: src.value(),
    });
  }, { hdtAddGo: targetId }, t("hdt.addValuationTitle"));
  form.append(kindBox, who.box, start.box, end.box, src.box, name.box, go);
  form.appendChild(el("div", "insp-hint", t("hdt.sourceHint")));
  add.appendChild(form);
  box.appendChild(add);

}

/** the small form of a declaration that opens or closes `valuation` */
function openDecl(row: HTMLElement, valuation: string, verb: NewDeclaration["verb"], a: HdtActions): void {
  const t = a.t;
  row.querySelector(".hdt-decl-form")?.remove();
  const f = el("div", "hdt-form hdt-decl-form");
  f.dataset.hdtDeclForm = `${valuation}:${verb}`;
  f.appendChild(el("div", "insp-hint", t(verb === "initiated" ? "hdt.declOpenHint" : "hdt.declCloseHint")));
  const date = field(t("hdt.date"), "declDate", t("hdt.yearPh"));
  const name = field(t("hdt.name"), "declName", t("hdt.declNamePh"));
  const who = chooser(t("hdt.who"), a.authors(), "declWho", t("hdt.newAuthor"), t);
  const src = chooser(t("hdt.source"), a.documents(), "declSrc", t("hdt.newDocument"), t);
  const go = btn(t("hdt.declGo"), () => a.addDeclaration({ verb, valuation, date: date.input.value.trim(), name: name.input.value.trim(),
                                                          who: who.value(), source: src.value() }),
    { hdtDeclGo: `${valuation}:${verb}` });
  f.append(date.box, name.box, who.box, src.box, go);
  row.appendChild(f);
}

// ── THE OBJECTS OF THE STUDY (Study setup) ──────────────────────────────────

export function renderStudyObjects(root: HTMLElement, a: StudyActions): HTMLElement {
  const t = a.t;
  const box = el("div", "setup-hdt setup-objects");
  box.dataset.setupHdt = "objects";
  // MICRO-PT58 · a heading of the Study window: it folds (study-sections.ts)
  const head = el("h3", "insp-sect", t("setup.objects"));
  head.dataset.studySect = "objects";
  head.appendChild(document.createTextNode(" "));
  head.appendChild(helpGlyph(t("setup.objectsHelp"), "setup-objects"));
  box.appendChild(head);
  const note = hdtNote(t);
  const ans = state.answer;
  if (note || !ans) { if (note) box.appendChild(note); root.appendChild(box); return box; }
  const so = ans.study ?? { study: null, main: [], specific: [] };
  box.dataset.study = so.study ?? "";
  box.dataset.main = so.main.map((m) => m.id).join(" ");
  box.dataset.specific = so.specific.map((m) => m.id).join(" ");
  if (!so.study) box.appendChild(el("div", "insp-hint", t("setup.noStudy")));

  const objRow = (o: HObject, role: "main" | "specific"): HTMLElement => {
    const r = el("div", "setup-obj");
    r.dataset.setupObj = `${role}:${o.id}`;
    if (o.crowned) r.appendChild(crownMark(12, null, o.id));
    const l = el("a", "hdt-link", o.name);
    l.addEventListener("click", () => a.select(o.id));
    r.appendChild(l);
    r.appendChild(document.createTextNode(` · ${o.work ? t("setup.isWork") : o.node_type ?? ""}`));
    if (o.work) r.appendChild(btn(t("setup.panel"), () => a.openPanel(o.id), { setupPanel: o.id }, t("setup.panelTitle")));
    if (role === "main" && o.work) r.appendChild(btn(t("setup.unset"), () => a.setMain(null), { setupUnset: o.id }, t("setup.unsetMainTitle")));
    if (role === "specific") r.appendChild(btn(t("setup.unset"), () => a.toggleSpecific(o.id, false), { setupUnset: o.id }, t("setup.unsetSpecTitle")));
    return r;
  };
  const sect = (key: "main" | "specific", list: HObject[]) => {
    const s = el("div", "setup-objs");
    s.dataset.setupObjs = key;
    s.appendChild(el("div", "setup-obj-head", t(`setup.${key}`)));
    if (!list.length) s.appendChild(el("div", "insp-hint", t(`setup.${key}None`)));
    for (const o of list) s.appendChild(objRow(o, key));
    box.appendChild(s);
  };
  sect("main", so.main);
  sect("specific", so.specific);
  if (so.main.length > 1) box.appendChild(el("div", "insp-hint", t("setup.mainMany", { n: so.main.length })));

  // the candidates the graph proposes: the researcher confirms
  const cands = ans.candidates ?? [];
  const c = el("div", "setup-objs setup-cands");
  c.dataset.setupObjs = "candidates";
  c.dataset.n = String(cands.length);
  const ch = el("div", "setup-obj-head", t("setup.candidates"));
  ch.appendChild(document.createTextNode(" "));
  ch.appendChild(helpGlyph(t("setup.candidatesHelp"), "setup-candidates"));
  c.appendChild(ch);
  if (!cands.length) c.appendChild(el("div", "insp-hint", t("setup.candidatesNone")));
  for (const k of cands) {
    const r = el("div", "setup-cand");
    r.dataset.setupCand = k.work;
    r.dataset.chosen = k.chosen ?? "";
    if (k.crowned) r.appendChild(crownMark(12, null, k.work));
    const l = el("a", "hdt-link", k.name);
    l.addEventListener("click", () => a.select(k.work));
    r.appendChild(l);
    const why = k.why.map((x) => t(`setup.why.${x}`)).join(", ");
    r.appendChild(document.createTextNode(` · ${k.scale ? t(`fm.scale.${k.scale}`) : t("setup.noScale")} · ${why}`));
    if (k.chosen) r.appendChild(el("span", "setup-chosen", ` · ${t(`setup.chosen.${k.chosen}`)}`));
    else {
      r.appendChild(btn(t("setup.asMain"), () => a.setMain(k.work), { setupAsMain: k.work }, t("setup.asMainTitle"), !so.study));
      r.appendChild(btn(t("setup.asSpecific"), () => a.toggleSpecific(k.work, true), { setupAsSpecific: k.work }, t("setup.asSpecificTitle"), !so.study));
    }
    r.appendChild(btn(t("setup.panel"), () => a.openPanel(k.work), { setupPanel: k.work }, t("setup.panelTitle")));
    c.appendChild(r);
  }
  box.appendChild(c);
  const cited = ans.works.length - new Set([...so.main, ...so.specific].map((o) => o.id)).size;
  box.appendChild(el("div", "insp-hint", t("setup.cited", { n: Math.max(0, cited) })));
  for (const w of ans.coherence?.warnings ?? []) {
    const p = el("div", "insp-hint hdt-warn", w);
    p.dataset.hdtWarn = "1";
    box.appendChild(p);
  }
  root.appendChild(box);
  return box;
}
