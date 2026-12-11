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
 *   · the HDT COMPUTED from the graph — the crowned works. The grammar has no
 *     recognition of a work as heritage yet (the crown is a desk to design, and
 *     no edge joins a FunctionalUnitNodeGroup to an HC1 / HC2: `has_digital_twin`
 *     starts from a HeritageEntity or a StratigraphicNode): the block says so,
 *     with the works the graph holds, by declared scale. EMBARGO: the works and
 *     their crown are the lab's (`works` = null in the community build).
 *
 * Pure DOM from data: the caller passes the chain, the works and the doors.
 */
import { t, tn } from "./i18n";
import type { HdtoChain } from "./hdto";

export interface SetupWorks {
  /** every work of the graph (FunctionalUnitNodeGroup) */
  total: number;
  /** declared scale → how many; "" = no scale declared */
  byScale: [string, number][];
}

export interface SetupInput {
  chain: HdtoChain;
  /** null in the community build (works and crown under embargo) */
  works: SetupWorks | null;
  openShelf: () => void;
  openDtc: () => void;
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
  box.appendChild(el("h3", "insp-sect", t("setup.hdt")));
  // the lab says what an HDT is in the words of the works (`setup.hdtHintWorks`)
  box.appendChild(el("div", "insp-hint", (input.works ? t("setup.hdtHintWorks", undefined, "") : "") || t("setup.hdtHint")));

  // the HDT indicated: the study's HC1 and its twin
  const ind = el("div", "setup-hdt");
  ind.dataset.setupHdt = "indicated";
  const { about, twin } = input.chain;
  if (about || twin) {
    const name = about?.name || twin?.name || "—";
    const twinWord = !twin ? t("setup.twinNone")
      : twin.state === "registered" ? t("insp.twinStateRegistered") : t("insp.twinStateProvisional");
    ind.appendChild(el("div", "", t("setup.indicated", { name, twin: twinWord })));
  } else {
    ind.appendChild(el("div", "insp-hint", t("setup.indicatedNone")));
  }
  box.appendChild(ind);

  // the ECCCH catalogue: a placeholder, said as such
  const ec = el("button", "insp-btn", t("setup.eccch")) as HTMLButtonElement;
  ec.dataset.setupEccch = "placeholder";
  ec.disabled = true;
  ec.setAttribute("aria-disabled", "true");
  ec.title = t("setup.eccchTitle");
  box.appendChild(ec);
  box.appendChild(el("div", "insp-hint", t("setup.eccchHint")));

  // the HDT computed from the graph: the crowned works (lab)
  if (input.works) {
    const w = input.works;
    const comp = el("div", "setup-hdt");
    comp.dataset.setupHdt = "computed";
    comp.dataset.works = String(w.total);
    comp.appendChild(el("label", "insp-field-label", t("setup.computed")));
    comp.appendChild(el("div", "insp-hint", t("setup.computedNot")));
    const scales = w.byScale.map(([s, n]) => `${n} ${s ? t(`fm.scale.${s}`) : t("setup.noScale")}`).join(" · ");
    comp.appendChild(el("div", "", w.total
      ? `${tn("setup.works", w.total)}${scales ? ` (${scales})` : ""}`
      : t("setup.worksNone")));
    box.appendChild(comp);
  }

  // the doors: the Shelf and the DTC (existing places, no new function)
  box.appendChild(el("h3", "insp-sect", t("setup.doors")));
  const row = el("div", "setup-doors");
  const door = (key: "shelf" | "dtc", run: () => void): void => {
    const b = el("button", "insp-btn", t(`setup.door.${key}`)) as HTMLButtonElement;
    b.dataset.setupDoor = key;
    b.title = t(`setup.door.${key}Title`);
    b.addEventListener("click", run);
    row.appendChild(b);
  };
  door("shelf", input.openShelf);
  door("dtc", input.openDtc);
  box.appendChild(row);
  root.appendChild(box);
  return box;
}
