/**
 * MICRO-PT32 · STUDY SETUP — the head of the Study window: which heritage this
 * study is about, and the doors to the Shelf and the DTC.
 *
 * E.D. (11 Dec 2026, 05:58): «l'HDT è un work patrimonializzato»; a study may
 * concern SEVERAL HDT, and which ones is to be COMPUTED from the graph (the
 * crowned works it contains) rather than declared; for convenience at least
 * one can be indicated here, created or looked up in the catalogue of the
 * collaborative cloud (ECCCH).
 *
 * What exists today, and what this block says of it:
 *   · the HDT INDICATED — the study's HC1 (the thing in the world) and its HC2
 *     (the twin), the HDT-O chain the fields below already write (`hdtoChain`);
 *     the twin is created or looked up in the node's register there;
 *   · the ECCCH catalogue — no integration exists: a placeholder action, LISTED
 *     and disabled with its reason (as a planned mode is), never simulated;
 *   · MICRO-PT43 · THE OBJECTS OF THE STUDY (in place of «HDT computed from
 *     the graph», which could not be computed before PT42): the main object
 *     (HP23, a work or an HC1), the specific ones (HP26), the candidates the
 *     graph proposes (crowned works, works of the highest scale) — the
 *     researcher confirms — and the HDT panel of a work. EMBARGO: drawn by
 *     `objects` (hdt-panel.ts), null in the community build.
 *
 * MICRO-PT58 (E.D., 14 Dec 2026, sheet p. 2: «questa parte ha senso stia o si
 * connetta con un workspace con lo shelf») · the ECCCH catalogue and the
 * doors to the Shelf and the DTC LEFT the Study setup: they are in the Shelf's
 * window now (`renderShelfRepositories`, below), in the Archive workspace,
 * where the search engine of data and metadata from other repositories will
 * stand. Moved only: no new function. The explanation of the HDT stands behind
 * the «?» of the heading (the rule of the texts), the empty state is one line.
 *
 * Pure DOM from data: the caller passes the chain and the objects.
 */
import { t } from "./i18n";
import type { HdtoChain } from "./hdto";
import { helpGlyph } from "./help-glyph";
import { WORKS_ON } from "./works-embargo";

export interface SetupInput {
  chain: HdtoChain;
  /** MICRO-PT43 · the objects of the study and the HDT panel (lab, under
   *  embargo): drawn into the box; null in the community build */
  objects: ((box: HTMLElement) => void) | null;
  /** MICRO-PT86 · S1 · the declaration as the CONFIRMATION of a candidate the
   *  graph proposes (its heritage entities), not empty boxes at the head */
  candidates?: Array<{ id: string; name: string; why: string; whyVars?: Record<string, string | number> }>;
  confirm?(id: string): void;
  select?(id: string): void;
  /** MICRO-PT92 · S3 · THE THING IS A WORK, NOT THE STUDY: the crowned works
   *  of the graph (s3Dgraphy `heritage.crowned_works`, asked to the bridge)
   *  and the works to choose among; null: not known yet (no bridge) */
  crown?: {
    crowned: Array<{ id: string; name: string }> | null;
    works: Array<{ id: string; name: string }>;
    /** a work chosen in «Choose among the N works…» */
    choose(id: string): void;
  };
}

function el(tag: string, cls?: string, text?: string): HTMLElement {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

export function renderStudySetup(root: HTMLElement, input: SetupInput): HTMLElement {
  const box = el("div", "insp-canvas study-setup");
  box.dataset.setup = "1";
  // MICRO-PT92 · S3 (E.D., 21 Dec 2026: «non è lo studio ad essere HDT ma un
  // work») · «The thing · crowned work (HDT)»: which work is crowned, or the
  // works to choose among; the tick «This study is about a recognised heritage
  // asset» is gone from the form (the crown says it)
  // MICRO-PT106 · without the works (the community: `crown` absent) the head
  // does not speak of a crowned work
  const head = el("h3", "insp-sect", t(WORKS_ON && input.crown ? "pt92.thing" : "pt106.thing"));
  head.dataset.studySect = "setup-hdt";
  head.append(" ", helpGlyph(t(WORKS_ON && input.crown ? "pt92.thingHint" : "pt106.thingHint"), "setup-hdt"));
  box.appendChild(head);
  if (WORKS_ON && input.crown) {   // MICRO-PT119 · the works' texts are the lab's: folded out of the community
    const c = input.crown;
    const line = el("div", "setup-crown");
    line.dataset.setupCrown = c.crowned === null ? "unknown" : String(c.crowned.length);
    if (c.crowned && c.crowned.length) {
      line.appendChild(el("span", "", `${t(c.crowned.length === 1 ? "pt92.crownedOne" : "pt92.crownedMany")} `));
      c.crowned.forEach((w, i) => {
        const b = el("button", "desk-num setup-crowned", `♛ ${w.name}`) as HTMLButtonElement;
        b.type = "button";
        b.dataset.setupCrowned = w.id;
        b.addEventListener("click", () => input.select?.(w.id));
        if (i) line.appendChild(document.createTextNode(" · "));
        line.appendChild(b);
      });
    } else {
      line.appendChild(el("span", "insp-hint", c.crowned === null ? t("pt92.crownUnknown") : t("pt92.crownNone")));
    }
    if (c.works.length && !(c.crowned && c.crowned.length)) {
      const pick = el("button", "insp-btn", t("pt92.chooseWork", { n: c.works.length })) as HTMLButtonElement;
      pick.type = "button";
      pick.dataset.setupChooseWork = String(c.works.length);
      const list = el("div", "setup-work-list hidden");
      list.dataset.setupWorkList = "1";
      for (const w of c.works) {
        const b = el("button", "desk-num", w.name) as HTMLButtonElement;
        b.type = "button";
        b.dataset.setupWork = w.id;
        b.title = t("pt92.chooseWorkTitle");
        b.addEventListener("click", () => c.choose(w.id));
        list.appendChild(b);
      }
      pick.addEventListener("click", () => list.classList.toggle("hidden"));
      line.append(" ", pick);
      box.appendChild(line);
      box.appendChild(list);
    } else {
      if (!c.works.length && !(c.crowned && c.crowned.length)) line.appendChild(el("span", "insp-hint", ` ${t("pt92.noWorks")}`));
      box.appendChild(line);
    }
  }

  // the HDT indicated: the study's HC1 and its twin
  const ind = el("div", "setup-hdt");
  ind.dataset.setupHdt = "indicated";
  const { about, twin } = input.chain;
  if (about || twin) {
    const name = about?.name || twin?.name || "—";
    const twinWord = !twin ? t("setup.twinNone")
      : twin.state === "registered" ? t("insp.twinStateRegistered") : t("insp.twinStateProvisional");
    ind.appendChild(el("div", "", t("setup.indicated", { name, twin: twinWord })));
  } else if (input.candidates?.length && input.confirm) {
    // MICRO-PT86 · S1 · what the graph proposes, each confirmed with one click
    ind.dataset.setupCandidates = String(input.candidates.length);
    for (const c of input.candidates) {
      const r = el("div", "frame-cand");
      r.dataset.setupCandidate = c.id;
      const n = el("button", "desk-num", c.name) as HTMLButtonElement;
      n.type = "button";
      n.addEventListener("click", () => input.select?.(c.id));
      const ok = el("button", "insp-btn", t("inspect.confirm")) as HTMLButtonElement;
      ok.type = "button";
      ok.dataset.setupConfirm = c.id;
      ok.addEventListener("click", () => input.confirm?.(c.id));
      r.append(n, el("span", "insp-hint", ` ${t(c.why, c.whyVars)} `), ok);
      ind.appendChild(r);
    }
  } else if (!input.crown) {
    ind.appendChild(el("div", "insp-hint", t("setup.indicatedNoneShort")));
  }
  if (ind.childNodes.length) box.appendChild(ind);

  // MICRO-PT43 · the objects of the study, the candidates, the HDT panel (lab)
  if (input.objects) input.objects(box);
  root.appendChild(box);
  return box;
}

/** MICRO-PT58 · what left the Study setup, in the Shelf's window: the ECCCH
 *  catalogue (a placeholder, said as such: no connection exists) and the door
 *  to the DTC; the Shelf is the window itself. The place where the search of
 *  other repositories will be (OpenShelf as an EMStudio extension: the
 *  report of MICRO-PT58). */
export function renderShelfRepositories(root: HTMLElement, openDtc: () => void): HTMLElement {
  const box = el("div", "shelf-repos");
  box.dataset.shelfRepos = "1";
  const ec = el("button", "insp-btn", t("setup.eccch")) as HTMLButtonElement;
  ec.type = "button";
  ec.dataset.shelfEccch = "placeholder";
  ec.disabled = true;
  ec.setAttribute("aria-disabled", "true");
  ec.title = `${t("setup.eccchTitle")}\n${t("setup.eccchHint")}`;
  box.appendChild(ec);
  const dtc = el("button", "insp-btn", t("setup.door.dtc")) as HTMLButtonElement;
  dtc.type = "button";
  dtc.dataset.shelfDoor = "dtc";
  dtc.title = t("setup.door.dtcTitle");
  dtc.addEventListener("click", openDtc);
  box.appendChild(dtc);
  root.appendChild(box);
  return box;
}
