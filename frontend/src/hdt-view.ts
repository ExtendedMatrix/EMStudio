/**
 * MICRO-PT52 (E.D., 12 Dec 2026) · AN HDT ON ITS OWN, WITHOUT THE STRATIGRAPHY.
 *
 * «Come posso aprire un singolo hdto e portarlo in emstudio? Anche senza
 * lavorare con la stratigrafia.» File ▸ «Open an HDT…» opens a LIGHT document
 * centred on one HC1 — an HC1 from outside (`heritage_entity`) or a work, which
 * acts as the HC1 when crowned — and this module draws its HDT-O VIEW in the
 * Study window: the crown and the valuations (HC10), the declarations (HC12),
 * the twins (HP1), HP3, the studies about it (HP23 / HP26), the
 * identifications (`identified_with`). No unit, no palimpsest, no
 * stratigraphic desk.
 *
 * Where the document comes from:
 *   · a study → the HDT-O ring of the work's slice (s3Dgraphy
 *     `heritage.hdt_view`), with «Open the whole study»;
 *   · outside → an em.json that is already HDT-O only (`heritage.hdt_only`),
 *     or a record of the twin register (an HC1 and its registered twin).
 *
 * The document REMEMBERS being an HDT with what the em.json header already
 * offers for the kind of document: `header.kind = "hdt"` (beside `site` and
 * `landscape`); no field in the `data` of a node.
 *
 * EMBARGO (MICRO-SEG30): the function `hdt-panel` of the register; reached only
 * through `HDT_ON` in main.ts, texts in the `LAB_TEXTS` blocks of i18n.ts.
 * NOTHING IS COMPUTED HERE (CLAUDE.md, invariant 2): the bridge answers
 * `POST /hdt-view` (tools/em_py_lab.py, lab sidecar only).
 */
import { crownMark, renderValuations, type HdtActions, type HRef, type HValuation } from "./hdt-panel";
import { helpGlyph } from "./help-glyph";
import { classOf } from "./rules";

/** the em.json header's kind of an HDT on its own */
export const HDT_DOC_KIND = "hdt";

/** is this header the one of an HDT on its own? */
export function isHdtHeader(h: Record<string, unknown> | undefined | null): boolean {
  return !!h && String(h.kind ?? "").toLowerCase() === HDT_DOC_KIND;
}

// ── the answer of the bridge (s3dgraphy.heritage.hdt_view) ─────────────────

export interface HdtvTwin { state: "provisional" | "registered"; id: string; name: string | null; key: string | null }
export interface HdtvIdent { entity: string; work: string; edge: string; author: string | null; date: string | null;
                             source: string | null; other: string; other_name: string }
export interface HdtvStudy { id: string; name: string; code: string | null; role: "main" | "specific" }
export interface HdtvRel { id: string; name: string; crowned: boolean; through: string[] }
export interface HdtvView {
  centre: { id: string; name: string; node_type: string | null; work: boolean };
  crowned: boolean; kinds: string[];
  valuations: HValuation[]; declarations: string[]; twins: HdtvTwin[];
  identifications: HdtvIdent[]; studies: HdtvStudy[];
  part_of: HdtvRel[]; components: HdtvRel[];
  nodes: string[]; edges: string[];
}
export interface HdtvAnswer { ok: boolean; only: boolean; centre: string | null; view: HdtvView | null; outside: number; error?: string }

/** Ask the bridge for the HDT-O view of `target` (or of the document's centre). */
export async function askHdtView(bridge: string, docJson: string, target: string | null): Promise<
  { status: "ok"; answer: HdtvAnswer } | { status: "missing" | "off" | "error"; error?: string }> {
  const body = `{"doc":${docJson}${target ? `,"target":${JSON.stringify(target)}` : ""}}`;
  try {
    const res = await fetch(`${bridge}/hdt-view`, { method: "POST", headers: { "Content-Type": "application/json" }, body });
    if (res.status === 404) return { status: "missing" };
    if (!res.ok) {
      let msg = `bridge error ${res.status}`;
      try { const j = await res.json(); if (j?.error) msg = String(j.error); } catch { /* not JSON */ }
      return { status: "error", error: msg };
    }
    return { status: "ok", answer: (await res.json()) as HdtvAnswer };
  } catch {
    return { status: "off" };
  }
}

// ── the state of the view (one answer for the document in front) ──────────

export type HdtvStatus = "idle" | "loading" | "ok" | "off" | "missing" | "error";
let state: { status: HdtvStatus; answer: HdtvAnswer | null; error?: string; sig: string | null; owner: object | null } =
  { status: "idle", answer: null, sig: null, owner: null };
let seq = 0;
export function hdtvState(): typeof state { return state; }
export function hdtvReset(): void { seq++; state = { status: "idle", answer: null, sig: null, owner: null }; }

/** Ask when the document changed (`sig`: its JSON); `changed` repaints. */
export function hdtvAsk(owner: object, json: string, bridge: () => Promise<string>, changed: () => void): void {
  if (state.owner === owner && state.sig === json && state.status !== "off" && state.status !== "error") return;
  const mine = ++seq;
  state = { status: state.owner === owner && state.answer ? "ok" : "loading", answer: state.owner === owner ? state.answer : null,
            sig: json, owner };
  void (async () => {
    const r = await askHdtView(await bridge(), json, null);
    if (mine !== seq) return;
    state = r.status === "ok"
      ? { status: "ok", answer: r.answer, sig: json, owner }
      : { status: r.status, answer: null, error: r.error, sig: json, owner };
    changed();
  })();
}

// ── what the view's gestures send to main.ts ────────────────────────────────

export interface HdtvActions extends HdtActions {
  /** where the document came from: a study open (its name), or outside */
  provenance(): { kind: "study"; name: string; open: boolean } | { kind: "outside"; name: string };
  /** «Open the whole study» (provenance study) */
  openStudy(): void;
  /** «Identify with a work in a study…» (an HC1 from outside) */
  identify(hc1: string): void;
  /** open a study the view names (HP23 / HP26), when it is open */
  openStudyNamed(id: string): void;
  /** the twin of the centre (HP1), provisional */
  createTwin(target: string): void;
}

function el(tag: string, cls?: string, text?: string): HTMLElement {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}
function btn(text: string, run: () => void, data: Record<string, string>, title?: string): HTMLButtonElement {
  const b = el("button", "insp-btn", text) as HTMLButtonElement;
  b.type = "button";
  for (const [k, v] of Object.entries(data)) b.dataset[k] = v;
  if (title) b.title = title;
  b.addEventListener("click", run);
  return b;
}
function link(text: string, run: () => void): HTMLElement {
  const a = el("a", "hdt-link", text);
  a.addEventListener("click", run);
  return a;
}

/** Draw the HDT-O view of the document in front into `root`. */
export function renderHdtView(root: HTMLElement, a: HdtvActions): HTMLElement {
  const t = a.t;
  const box = el("div", "insp-canvas hdt-panel hdtv");
  box.dataset.hdtv = "1";
  const st = state;
  const v = st.answer?.view ?? null;
  box.dataset.hdtvState = st.status;
  const head = el("h3", "insp-sect");
  if (v?.crowned) head.appendChild(crownMark(16, v.kinds));
  head.appendChild(document.createTextNode(v ? t("hdtv.title", { name: v.centre.name }) : t("hdtv.titleNone")));
  head.appendChild(document.createTextNode(" "));
  head.appendChild(helpGlyph(t("hdtv.help"), "hdtv"));
  box.appendChild(head);

  // where it comes from
  const pv = a.provenance();
  const from = el("div", "hdtv-from");
  from.dataset.hdtvFrom = pv.kind;
  if (pv.kind === "study") {
    from.appendChild(el("span", "", t("hdtv.fromStudy", { name: pv.name })));
    from.appendChild(btn(t("hdtv.openStudy"), () => a.openStudy(), { hdtvOpenStudy: "1" },
      pv.open ? t("hdtv.openStudyTitle") : t("hdtv.openStudyClosed")));
  } else from.appendChild(el("span", "", t("hdtv.fromOutside", { name: pv.name })));
  box.appendChild(from);

  if (st.status !== "ok" || !st.answer) {
    const key = st.status === "missing" ? "hdtv.missing" : st.status === "off" ? "hdt.off" : st.status === "error" ? "hdt.error" : "hdt.loading";
    const p = el("div", "insp-hint", t(key, { why: st.error ?? "" }));
    p.dataset.hdtvNote = st.status;
    box.appendChild(p);
    root.appendChild(box);
    return box;
  }
  if (!v) {
    const p = el("div", "insp-hint", t("hdtv.noCentre"));
    p.dataset.hdtvNote = "no-centre";
    box.appendChild(p);
    root.appendChild(box);
    return box;
  }
  box.dataset.hdtvCentre = v.centre.id;
  box.dataset.hdtvCrowned = v.crowned ? "1" : "0";
  box.dataset.hdtvOnly = st.answer.only ? "1" : "0";

  // what it is
  const what = el("div", "hdtv-what");
  what.appendChild(link(v.centre.name, () => a.select(v.centre.id)));
  what.appendChild(document.createTextNode(` · ${t(centreKindKey(v.centre.node_type, v.centre.work))}`));
  box.appendChild(what);

  // the crown: computed, said
  const live = v.valuations.filter((x) => x.in_force);
  const crown = el("div", "hdt-crown-line");
  crown.dataset.hdtCrowned = v.crowned ? "1" : "0";
  crown.dataset.hdtInForce = String(live.length);
  crown.textContent = v.crowned
    ? t("hdt.crowned", { n: live.length, kinds: [...new Set(live.map((x) => x.kind ? t(`hdt.kind.${x.kind}`) : t("hdt.kind.none")))].join(", ") })
    : v.valuations.length ? t("hdtv.notCrownedClosed") : t("hdtv.notCrowned");
  crown.appendChild(document.createTextNode(" "));
  crown.appendChild(helpGlyph(t("hdt.crownHelp"), "hdt-crown"));
  box.appendChild(crown);
  if (st.answer.outside > 0) {
    const p = el("div", "insp-hint", t("hdtv.outside", { n: st.answer.outside }));
    p.dataset.hdtvOutside = String(st.answer.outside);
    box.appendChild(p);
  }

  // the valuations and the declarations (the same rows as the HDT panel)
  renderValuations(box, v.centre.id, v.valuations, a);

  // the twin (HP1)
  box.appendChild(el("label", "insp-field-label", t("hdtv.twins")));
  const tw = el("div", "hdt-twin");
  tw.dataset.hdtvTwins = String(v.twins.length);
  for (const x of v.twins)
    tw.appendChild(el("div", "", t("hdt.twinIs", { name: x.name ?? x.id, state: t(x.state === "registered" ? "insp.twinStateRegistered" : "insp.twinStateProvisional") })));
  if (!v.twins.length) tw.appendChild(btn(t("hdt.twinCreate"), () => a.createTwin(v.centre.id), { hdtvTwinCreate: v.centre.id }, t("hdtv.twinCreateTitle")));
  box.appendChild(tw);

  // HP3
  const rels = (key: "partOf" | "components", items: HdtvRel[]) => {
    const g = el("div", "hdt-rel");
    g.dataset.hdtvRel = key;
    g.dataset.n = String(items.length);
    const h = el("div", "hdt-rel-head", t(`hdtv.${key}`));
    h.appendChild(document.createTextNode(" "));
    h.appendChild(helpGlyph(t("hdtv.hp3Help"), `hdtv-${key}`));
    g.appendChild(h);
    if (!items.length) g.appendChild(el("div", "insp-hint", t("hdt.rel.none")));
    for (const r of items) {
      const row = el("div", "hdt-rel-row");
      row.dataset.hdtvRelId = r.id;
      if (r.crowned) row.appendChild(crownMark(12, null, r.id));
      row.appendChild(link(r.name, () => a.select(r.id)));
      if (r.through.length) row.appendChild(document.createTextNode(` · ${t("hdt.rel.through", { n: r.through.length })}`));
      g.appendChild(row);
    }
    box.appendChild(g);
  };
  rels("partOf", v.part_of);
  rels("components", v.components);

  // the studies about it
  const ss = el("div", "hdt-rel");
  ss.dataset.hdtvStudies = String(v.studies.length);
  ss.appendChild(el("div", "hdt-rel-head", t("hdtv.studies")));
  if (!v.studies.length) ss.appendChild(el("div", "insp-hint", t("hdtv.studiesNone")));
  for (const s of v.studies) {
    const row = el("div", "hdt-rel-row");
    row.dataset.hdtvStudy = `${s.role}:${s.id}`;
    row.appendChild(link(s.name, () => a.openStudyNamed(s.id)));
    row.appendChild(document.createTextNode(` · ${t(`hdtv.role.${s.role}`)}${s.code ? ` · ${s.code}` : ""}`));
    ss.appendChild(row);
  }
  box.appendChild(ss);

  // the identifications, and the way towards the research
  const ids = el("div", "hdt-rel");
  ids.dataset.hdtvIdents = String(v.identifications.length);
  const ih = el("div", "hdt-rel-head", t("hdtv.idents"));
  ih.appendChild(document.createTextNode(" "));
  ih.appendChild(helpGlyph(t("hdtv.identsHelp"), "hdtv-idents"));
  ids.appendChild(ih);
  if (!v.identifications.length) ids.appendChild(el("div", "insp-hint", t("hdtv.identsNone")));
  for (const i of v.identifications) {
    const row = el("div", "hdt-rel-row");
    row.dataset.hdtvIdent = i.other;
    row.appendChild(link(i.other_name, () => a.openStudyNamed(i.other)));
    const bits = [i.date ? t("hdtv.identWhen", { date: i.date }) : "", i.author ? "" : t("hdtv.identNoAuthor")].filter(Boolean);
    if (bits.length) row.appendChild(document.createTextNode(` · ${bits.join(" · ")}`));
    ids.appendChild(row);
  }
  if (!v.centre.work)
    ids.appendChild(btn(t("hdtv.identify"), () => a.identify(v.centre.id), { hdtvIdentify: v.centre.id }, t("hdtv.identifyTitle")));
  box.appendChild(ids);

  root.appendChild(box);
  return box;
}

// ── «Open an HDT…»: the choice ──────────────────────────────────────────────

/** MICRO-PT78 · the i18n key that says what a centre IS: a work, a material
 *  heritage entity (HC3), an intangible one (HC4), or the generic HC1 — read
 *  from the class of its node_type (PT75: Tangible/IntangibleHeritageEntityNode). */
export function centreKindKey(nodeType: string | null | undefined, work: boolean): string {
  if (work) return "hdtv.isWork";
  const cls = classOf(nodeType ?? undefined);
  if (cls === "TangibleHeritageEntityNode") return "hdtv.isTangible";
  if (cls === "IntangibleHeritageEntityNode") return "hdtv.isIntangible";
  return "hdtv.isEntity";
}

export interface HdtCandidate { id: string; name: string; work: boolean; crowned: boolean; kinds: string[] }

/** the rows of the chooser for the HDTs of a study (`HRef` for an HC1 from outside) */
export function candidateLabel(c: HdtCandidate, t: HdtActions["t"]): string {
  return `${c.name} · ${t(c.work ? "hdtv.isWork" : "hdtv.isEntity")}${c.crowned ? ` · ${t("hdtv.crownedShort")}` : ""}`;
}
export type { HRef };
