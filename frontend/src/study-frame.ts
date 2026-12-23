/**
 * MICRO-PT86 (E.D., 20 Dec 2026, S1–S2, H6) · THE STUDY AS THE FRAME.
 *
 * The study is an act of an author — who looks, with which question, at which
 * object, through which facets — and it is the FRAME that holds the facets,
 * not one more of them (E.D.'s answer to the design's open question). Its
 * panel opens from what the graph already says (computed), the declaration
 * comes after, as the confirmation of a candidate:
 *
 *   · title — the study (HC9) or the graph's name;
 *   · question — the study's research question, `data.research_question`
 *     (s3Dgraphy node datamodel 1.6.83, MICRO-PT88: a declared field of
 *     StudyNode), read and written here; a study that kept its question in its
 *     description gets a PROPOSAL (`questionInDescription`, the rule of
 *     s3dgraphy.hdto.research_question_proposal), moved only by a click;
 *   · object — the HC1 the study is about, or the candidates to confirm;
 *   · author — the study's authors;
 *   · facets — the ones the study looks through (header.em_path.facets);
 *   · born from — the door (header.em_path.door), with «reopen as it was born».
 *
 * Under it, H6 · THE STARTING INVENTORY: the materials of the door, each «brought
 * in» or «to bring» (the stored state, or «in» when the graph shows it:
 * `materialEvidence`), «+ add a material».
 *
 * Pure DOM from data; main.ts writes (the header with one «Undo», the HP23 edge).
 */
import {
  ALL_MATERIALS, doorDef, inventoryOf, type FacetId, type MaterialId, type StudyPath,
} from "./em-path";
import { facetsHere } from "./facet-row";
import type { Candidate } from "./inspect";

type T = (key: string, vars?: Record<string, string | number>) => string;

export interface FrameInput {
  title: string | null;
  question: string | null;
  /** MICRO-PT88 · no question yet, but the description holds one: proposed */
  questionProposal?: string | null;
  object: { id: string; name: string } | null;
  candidates: Candidate[];
  authors: string | null;
  /** MICRO-PT92 · S2 · the graph's authors, proposed (orange, to confirm) while the study says none */
  authorsProposed?: string | null;
  path: StudyPath | null;
  evidence: ReadonlySet<MaterialId>;
  /** MICRO-PT92 · F2 · the facet the graph window looks through now */
  activeFacet?: FacetId | null;
}
export interface FrameActions {
  t: T;
  confirm(c: Candidate): void;
  select(id: string): void;
  /** the facets the study chose */
  setFacets(f: FacetId[]): void;
  /** MICRO-PT92 · F2 · a facet chosen here: the view and the panel change */
  pick?(f: FacetId): void;
  /** reopen the arrangement of the door the study was born from */
  reopenDoor(): void;
  /** «choose a door» for a study born before the doors */
  chooseDoor(): void;
  /** a material added, or its state set by hand */
  setMaterial(id: MaterialId, state: "in" | "pending"): void;
  /** MICRO-PT88 · the research question written (null: emptied) */
  setQuestion(text: string | null): void;
  /** a click on a field leads to what writes it (the Study form) */
  go(field: "title" | "authors"): void;
}

/** MICRO-PT88 · the GENTLE migration: the first sentence of a study's
 *  description that ends in «?» — the same rule as s3Dgraphy's
 *  `hdto.research_question_proposal` (a run of text without . ! ? or a new
 *  line, closed by «?»). Null when there is none. Nothing is written. */
export function questionInDescription(description: string | null | undefined): string | null {
  for (const m of String(description ?? "").matchAll(/[^.!?\n]*\?/g)) {
    const q = m[0].trim();
    if (q.length > 1) return q;
  }
  return null;
}

function el(tag: string, cls?: string, text?: string): HTMLElement {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}
function btn(cls: string, text: string, data: Record<string, string> = {}): HTMLButtonElement {
  const b = el("button", cls, text) as HTMLButtonElement;
  b.type = "button";
  for (const [k, v] of Object.entries(data)) b.dataset[k] = v;
  return b;
}

export function renderStudyFrame(root: HTMLElement, f: FrameInput, a: FrameActions): HTMLElement {
  const box = el("div", "insp-canvas study-frame");
  box.dataset.studyFrame = f.path?.door ?? "";
  const head = el("h3", "insp-sect", a.t("frame.title"));
  head.dataset.studySect = "frame";
  box.appendChild(head);
  const grid = el("div", "desk-card-grid frame-grid");
  const row = (key: string, value: HTMLElement | string | null, go?: () => void): void => {
    const k = go ? btn("desk-card-k", a.t(`frame.${key}`), { frameGo: key }) : el("span", "desk-card-k", a.t(`frame.${key}`));
    if (go) { k.title = a.t("desk.cardGo"); k.addEventListener("click", go); }
    const v = el("span", "desk-card-v");
    v.dataset.frame = key;
    if (value === null || value === "") { v.textContent = "—"; v.classList.add("desk-none"); }
    else if (typeof value === "string") v.textContent = value;
    else v.appendChild(value);
    grid.append(k, v);
  };
  row("studyTitle", f.title, () => a.go("title"));
  // MICRO-PT88 · the research question: read and written here (a field of the
  // study), with the proposal from the description when it is not said yet
  const q = el("span", "frame-question");
  const shown = el("span", f.question ? "" : "insp-hint", f.question ?? a.t("frame.questionNone"));
  shown.dataset.frameQuestionText = f.question ? "1" : "0";
  const edit = btn("insp-btn", a.t(f.question ? "frame.questionEdit" : "frame.questionWrite"), { frameQuestionEdit: "1" });
  edit.addEventListener("click", () => {
    const input = document.createElement("textarea");
    input.className = "frame-question-input";
    input.dataset.frameQuestionInput = "1";
    input.rows = 2;
    input.value = f.question ?? "";
    input.placeholder = a.t("frame.questionPlaceholder");
    const save = btn("insp-btn", a.t("frame.questionSave"), { frameQuestionSave: "1" });
    const commit = (): void => {
      const v = input.value.trim();
      if (v !== (f.question ?? "")) a.setQuestion(v || null);
    };
    save.addEventListener("click", commit);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); commit(); }
    });
    q.replaceChildren(input, save);
    input.focus();
  });
  q.append(shown, " ", edit);
  if (!f.question && f.questionProposal) {
    const p = el("span", "frame-question-proposal");
    p.dataset.frameQuestionProposal = "1";
    p.append(el("span", "insp-hint", a.t("frame.questionFound")), " ", el("q", "", f.questionProposal), " ");
    const use = btn("insp-btn", a.t("frame.questionUse"), { frameQuestionUse: "1" });
    use.addEventListener("click", () => a.setQuestion(f.questionProposal!));
    p.appendChild(use);
    q.append(el("br"), p);
  }
  row("question", q);
  // the object: confirmed, or the candidates to confirm (S1: a confirmation, not empty boxes)
  if (f.object) {
    const o = el("span", "");
    const n = btn("desk-num", f.object.name, { frameObject: f.object.id });
    n.addEventListener("click", () => a.select(f.object!.id));
    o.append(n, el("span", "insp-hint", ` · ${a.t("frame.confirmed")}`));
    row("object", o);
  } else if (f.candidates.length) {
    const o = el("span", "frame-cands");
    for (const c of f.candidates.slice(0, 4)) {
      const r = el("span", "frame-cand");
      r.dataset.frameCandidate = c.id;
      const n = btn("desk-num", c.name);
      n.addEventListener("click", () => a.select(c.id));
      const ok = btn("insp-btn", a.t("inspect.confirm"), { frameConfirm: c.id });
      ok.addEventListener("click", () => a.confirm(c));
      r.append(n, el("span", "insp-hint", ` ${a.t(c.why, c.whyVars)} `), ok);
      o.appendChild(r);
    }
    row("object", o);
  } else row("object", el("span", "insp-hint", a.t("frame.noCandidates")));
  if (!f.authors && f.authorsProposed) {
    const p = el("span", "pt92-proposed", f.authorsProposed);
    p.dataset.proposed = "1";
    const w = el("span", "");
    w.append(p, el("span", "insp-hint", ` · ${a.t("pt92.toConfirm")}`));
    row("authors", w, () => a.go("authors"));
  } else row("authors", f.authors, () => a.go("authors"));
  // the facets the study looks through: chips that switch
  const fc = el("span", "frame-facets");
  const chosen = new Set<FacetId>(f.path?.facets ?? []);
  // MICRO-PT92 · F2 (E.D., 21 Dec 2026: «se li seleziono non succede nulla»):
  // a chip CHOOSES the facet — the graph window draws it and the Study shows
  // what it looks at; the study born of a door remembers it among its facets
  // MICRO-PT106 · a facet of the path this build does not show (Work, Landscape
  // of a lab study) is kept when a chip changes the others: nothing is lost
  const here = new Set<FacetId>(facetsHere().map((d) => d.id));
  const kept = [...chosen].filter((id) => !here.has(id));
  for (const def of facetsHere()) {
    const on = f.activeFacet ? f.activeFacet === def.id : chosen.has(def.id);
    const c = btn(`facet-chip${on ? " on" : ""}${chosen.has(def.id) ? " chosen" : ""}`, a.t(def.label), { frameFacet: def.id });
    c.setAttribute("aria-pressed", on ? "true" : "false");
    c.title = a.t(a.pick ? "pt92.facetPick" : "frame.facetToggle");
    c.addEventListener("click", () => {
      if (a.pick) {
        a.pick(def.id);
        if (f.path && !chosen.has(def.id)) a.setFacets([...facetsHere().map((d) => d.id).filter((id) => id === def.id || chosen.has(id)), ...kept]);
        return;
      }
      const next = [...facetsHere().map((d) => d.id).filter((id) => (id === def.id ? !chosen.has(id) : chosen.has(id))), ...kept];
      a.setFacets(next);
    });
    fc.appendChild(c);
  }
  row("facets", fc);
  // born from: the door, and «reopen as it was born»
  const door = doorDef(f.path?.door);
  const df = el("span", "");
  if (door) {
    df.appendChild(el("span", "", `«${a.t(`doors.${door.id}`)}»`));
    const re = btn("insp-btn frame-reopen", a.t("frame.reopen"), { frameReopen: door.id });
    re.title = a.t("frame.reopenTitle");
    re.addEventListener("click", () => a.reopenDoor());
    df.append(" ", re);
  } else {
    df.appendChild(el("span", "insp-hint", a.t("frame.noDoor")));
    const ch = btn("insp-btn", a.t("frame.chooseDoor"), { frameChooseDoor: "1" });
    ch.addEventListener("click", () => a.chooseDoor());
    df.append(" ", ch);
  }
  row("bornFrom", df);
  box.appendChild(grid);

  // H6 · the starting inventory
  if (f.path) {
    const inv = el("div", "frame-inventory");
    inv.dataset.frameInventory = String(f.path.have.length);
    inv.appendChild(el("div", "doors-k", a.t("frame.inventory", { door: door ? a.t(`doors.${door.id}`) : "" })));
    for (const m of inventoryOf(f.path, f.evidence)) {
      const r = el("div", "frame-mat");
      r.dataset.frameMaterial = m.id;
      r.dataset.state = m.state;
      r.appendChild(el("span", "frame-mat-name", a.t(`have.${m.id}`)));
      const s = btn(`frame-mat-state ${m.state}`, a.t(m.state === "in" ? "frame.in" : "frame.pending"), { frameMatState: m.id });
      s.title = m.evident ? a.t("frame.evident") : a.t("frame.markTitle");
      s.disabled = m.evident;
      s.addEventListener("click", () => a.setMaterial(m.id, m.state === "in" ? "pending" : "in"));
      r.appendChild(s);
      inv.appendChild(r);
    }
    const missing = ALL_MATERIALS.filter((m) => !f.path!.have.some((h) => h.id === m.id));
    if (missing.length) {
      const add = document.createElement("select");
      add.className = "frame-add";
      add.dataset.frameAdd = "1";
      add.appendChild(new Option(a.t("frame.addMaterial"), ""));
      for (const m of missing) add.appendChild(new Option(a.t(`have.${m.id}`), m.id));
      add.addEventListener("change", () => { if (add.value) a.setMaterial(add.value as MaterialId, "pending"); });
      inv.appendChild(add);
    }
    box.appendChild(inv);
  }
  root.appendChild(box);
  return box;
}
