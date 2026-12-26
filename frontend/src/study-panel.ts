/**
 * THE STUDY PANEL — what the canvas is, as opposed to what a node is.
 *
 * This is the panel that describes the WHOLE graph: its name and id, the
 * graph-scope propagative metadata (author / licence / embargo, DP-65), the
 * site position, and the HDT-O fields that say which heritage thing this study
 * is about and who is working on it.
 *
 * ── WHY IT IS ITS OWN MODULE ────────────────────────────────────────────────
 * It used to live inside `renderInspector`, in the branch taken when NO node is
 * selected. That put a per-GRAPH panel inside a per-NODE inspector, and the
 * code confessed it: three lines under the HDT-O fields the panel appended
 * "Select a node to inspect it" — the place where you describe the whole study
 * ended with the sentence you show when there is nothing to describe.
 *
 * ── WHAT IT NEEDS, MEASURED ─────────────────────────────────────────────────
 * `root` and `store`, and `cb` for exactly TWO of its members —
 * `resolveAuthority` and `searchTwins`, both optional, both suggestion-only.
 * The whole `InspectorCallbacks` is passed rather than a narrower interface
 * because narrowing it would be a second change hiding inside an extraction;
 * the type import is erased at compile time, so it costs no runtime cycle.
 *
 * `renderSitePosition` lives here and is EXPORTED because it has two callers on
 * purpose: this panel, and the inspector when the selected node is the
 * graph-self node of a multigraph — selecting the graph must offer the site
 * position rather than sending the reader back here to look for it.
 *
 * `el` is a private copy, as it is in `inspector.ts`, `narrative.ts`,
 * `logpanel.ts`, `osm-map.ts`, `reader.ts` and `narrative-embeds.ts`: six
 * copies of four lines is this codebase's settled convention, and importing it
 * from `inspector.ts` would be the one thing that makes this module cyclic.
 */

import { getLocale, t } from "./i18n";
import { repairNotesOf, repairNoteWords } from "./repair-file";
import { askConfirm } from "./app-dialog";
import type {
  DocumentStore,
  HdtoFields,
  TwinAttribution,
  TwinState,
} from "./model";
import type { AuthorityCandidate, AuthorityRef } from "./types";
import { renderSitePositionLine } from "./site-picker";
import type { TwinSearchResult } from "./twins";
import { describeSources } from "./twins";
import { studyNodeOf, studyProposals } from "./study-birth";
import { emIdMigration, graphCode, isSaggio, proposedStudyTitle, placesIn, studyKinds, studyPlaceChoices } from "./hdto";
import { helpGlyph } from "./help-glyph";
import { studyKindLabel } from "./hdto-card";
import type { InspectorCallbacks } from "./inspector";

/** What this panel actually asks of its caller — measured, not assumed: two
 *  optional, suggestion-only callbacks out of the inspector's twenty-four.
 *  Derived from `InspectorCallbacks` rather than restated, so the two cannot
 *  drift; the inspector keeps passing its whole object and still type-checks.
 *  This is a TYPE narrowing: the bindings that arrive are the same ones. */
export type StudyPanelCallbacks = Pick<
  InspectorCallbacks,
  "resolveAuthority" | "searchTwins" | "onSetSitePosition" | "otherStudyCodes" | "geoSections" | "onChangeCode"
  | "openTwinHdt"
>;

function el(tag: string, cls?: string, text?: string): HTMLElement {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

/** MICRO-PT58 (E.D., 14 Dec 2026: «i testi lunghi vanno nei tooltip e nel
 *  manuale») · an explanation is not a line of the panel: it stands behind a
 *  «?» beside the label or the heading it explains (`helpGlyph`, the app's one
 *  popover), and the same sentence is in the manual (EMStudio-doc, reference
 *  ▸ The Study window). On the panel stay the label and the value. */
function help(host: Element | null | undefined, text: string, probe: string): void {
  if (!host || !text) return;
  host.appendChild(document.createTextNode(" "));
  host.appendChild(helpGlyph(text, probe));
}

// Authority facets (the P1-D resolver enum WHEN/WHAT/WHERE/WHO). Not EM node/
// edge types — a small resolver-side vocabulary, so it's fine to list here.
const AUTHORITY_FACETS = ["WHAT", "WHERE", "WHEN", "WHO"] as const;

/** An "Authority" sub-field: a facet selector + a URI/search input backed by
 *  em-bridge /resolve-authority (via cb.resolveAuthority). Typing a term shows
 *  ranked candidates; picking one stores the full P1-D ref. Fully offline and
 *  graceful: no resolver / any failure → plain free-text URI entry.
 *
 *  §5 · Used for BOTH heritage entities — the study's subject and its optional
 *  whole. They are the same kind of thing (a place), so they get the same
 *  treatment and the same default facet; giving the parent free text only would
 *  make «Roma» unresolvable in a document whose subject is resolved.
 *
 *  `field` is the HdtoFields key the input writes to, so the two instances do
 *  not share a slot in `inputs` — the bug that a single hardcoded
 *  `inputs["heritageUri"]` would have caused the moment the second one existed. */
function buildAuthorityField(
  panel: HTMLElement,
  inputs: Record<string, HTMLInputElement>,
  value: string,
  cb: StudyPanelCallbacks,
  ref: {
    get: () => AuthorityRef | undefined;
    set: (r: AuthorityRef | undefined) => void;
    commit: () => void;
  },
  opts: { field: string; facet: string } = {
    field: "heritageUri",
    facet: "WHERE",
  },
): void {
  panel.appendChild(el("label", "insp-field-label", t("insp.authority")));

  const facetSel = document.createElement("select");
  facetSel.className = "insp-name-input insp-facet-select";
  for (const f of AUTHORITY_FACETS) {
    const o = document.createElement("option");
    o.value = f;
    o.textContent = f;
    facetSel.appendChild(o);
  }
  // Default facet inferred from the node type this field annotates: a HC1
  // Heritage Entity — subject or whole — is a place → WHERE. (Epoch→WHEN,
  // qualia→WHAT elsewhere.) User-overridable via the selector.
  facetSel.value = opts.facet;
  panel.appendChild(facetSel);

  const inp = document.createElement("input");
  inp.className = "insp-name-input";
  inp.value = value;
  inp.placeholder = t("insp.authorityPlaceholder");
  panel.appendChild(inp);
  inputs[opts.field] = inp;

  const badge = el("div", "insp-hint");
  const paintBadge = (): void => {
    const r = ref.get();
    if (r?.authority)
      badge.textContent = `✓ ${r.label ?? r.uri} — ${r.authority}${r.match ? ` (${r.match})` : ""}`;
    else if (inp.value.trim())
      // free text that reached no authority: NAMED as unresolved rather than
      // left looking the same as a resolved pick (§5 — what is already written
      // keeps working, degrades, and lets itself be called not resolved)
      badge.textContent = t("insp.authorityUnresolved");
    else if (cb.resolveAuthority) badge.textContent = t("insp.authorityOffline");
    else badge.textContent = t("insp.authorityNoResolver");
  };
  paintBadge();
  panel.appendChild(badge);

  const menu = el("div", "insp-auth-menu") as HTMLElement;
  menu.style.display = "none";
  panel.appendChild(menu);
  const closeMenu = (): void => {
    menu.innerHTML = "";
    menu.style.display = "none";
  };

  const renderCandidates = (cands: AuthorityCandidate[]): void => {
    menu.innerHTML = "";
    if (!cands.length) {
      menu.style.display = "none";
      return;
    }
    for (const c of cands) {
      const row = el("button", "insp-auth-item") as HTMLButtonElement;
      row.textContent = `${c.label ?? c.uri} — ${c.authority}${c.match ? ` (${c.match})` : ""}`;
      row.title = String(c.uri);
      row.addEventListener("click", () => {
        const picked: AuthorityRef = {
          uri: c.uri,
          authority: c.authority,
          label: c.label,
          rank: c.rank,
          match: c.match,
        };
        if (c.broader) picked.broader = c.broader;
        ref.set(picked);
        inp.value = c.uri;
        closeMenu();
        paintBadge();
        ref.commit();
      });
      menu.appendChild(row);
    }
    menu.style.display = "";
  };

  let timer: number | undefined;
  const queryNow = (): void => {
    const term = inp.value.trim();
    // a pasted URL is used verbatim (no search); empty / no resolver → nothing
    if (!cb.resolveAuthority || !term || /^https?:\/\//i.test(term)) {
      closeMenu();
      return;
    }
    void cb
      .resolveAuthority(term, facetSel.value)
      .then(renderCandidates)
      .catch(closeMenu);
  };

  inp.addEventListener("input", () => {
    ref.set(undefined); // manual edit → no longer a resolved pick
    paintBadge();
    if (timer) window.clearTimeout(timer);
    timer = window.setTimeout(queryNow, 250);
  });
  inp.addEventListener("change", ref.commit); // blur/Enter → persist
  facetSel.addEventListener("change", queryNow);
}

/**
 * THE ATTRIBUTION FIELD — the twin, its state, and the search that suggests.
 *
 * Three states are drawn and named (`TwinState`), and the one that matters most
 * is the first: **no twin yet**. It gets a badge, a sentence, and no red
 * anything, because it is the ordinary state of an excavation in progress and
 * not a missing value.
 *
 * The search asks a REGISTER of twins — a different question from the authority
 * field above it, which asks which thing in the world this is. It is offered,
 * pre-filled from what the entity field already says, and it can be ignored
 * entirely: the «create a provisional twin» button sits beside it and does not
 * wait for a search to have run. **If a future version of this field ever
 * refuses to let somebody carry on until they pick, it has gone wrong.**
 *
 * A result carries the three facts that make attaching safe — which register,
 * who is already working on it, how many studies hang on it — and a provisional
 * one says so, because somebody else's working record is precisely the twin not
 * to attach yourself to.
 */
function buildTwinField(
  panel: HTMLElement,
  cb: StudyPanelCallbacks,
  ctl: {
    get: () => TwinAttribution;
    set: (a: TwinAttribution) => void;
    commit: () => void;
    entityName: () => string;
    entityUri: () => string;
  },
): void {
  // everything this field draws lives in one box, so a change of state redraws
  // itself without the whole inspector being rebuilt (which would take the
  // focus out of whatever the user was typing in the fields above)
  const box = el("div", "insp-twin");
  panel.appendChild(box);

  const STATE_LABEL: Record<TwinState, string> = {
    none: "insp.twinStateNone",
    provisional: "insp.twinStateProvisional",
    registered: "insp.twinStateRegistered",
  };
  const STATE_HINT: Record<TwinState, string> = {
    none: "insp.twinStateNoneHint",
    provisional: "insp.twinStateProvisionalHint",
    registered: "insp.twinStateRegisteredHint",
  };

  const apply = (next: TwinAttribution): void => {
    ctl.set(next);
    ctl.commit();
    render();
  };

  const renderResults = (
    into: HTMLElement,
    term: string,
    result: TwinSearchResult,
  ): void => {
    into.innerHTML = "";
    if (result.unreachable) {
      // NOT «none found» — a different sentence, in the tone the authority
      // badge already uses about itself
      into.appendChild(el("div", "insp-hint", t("insp.twinNoRegister")));
      return;
    }
    const { answering, absent } = describeSources(result);
    if (!result.twins.length) {
      into.appendChild(
        el(
          "div",
          "insp-hint",
          t("insp.twinNoneFound")
            .replace("{term}", term)
            .replace(
              "{sources}",
              answering.map((s) => s.label ?? s.id).join(", ") || "—",
            ),
        ),
      );
    }
    for (const rec of result.twins) {
      const row = el("button", "insp-auth-item") as HTMLButtonElement;
      const who = rec.custodians
        .map((c) => c.name)
        .filter(Boolean)
        .slice(0, 3)
        .join(", ");
      // the three facts, in the order somebody chooses on: which register, who
      // holds it, how many studies
      const where =
        result.sources.find((s) => s.id === rec.source)?.label ?? rec.source;
      row.textContent =
        `${rec.label} — ${where} · ${who || t("insp.twinNoCustodian")} · ` +
        t("insp.twinStudies").replace("{n}", String(rec.studies)) +
        (rec.provisional ? ` · ${t("insp.twinProvisionalWarning")}` : "");
      row.title = rec.key;
      row.addEventListener("click", () =>
        apply({
          state: "registered",
          name: rec.label,
          key: rec.key,
          registry: { source: rec.source, label: where },
        }),
      );
      into.appendChild(row);
      // MICRO-PT52 · the same record, opened as an HDT on its own (lab)
      if (cb.openTwinHdt) {
        const open = cb.openTwinHdt;
        const b = el("button", "insp-btn", open.label) as HTMLButtonElement;
        b.title = open.title;
        b.dataset.twinOpenHdt = rec.key;
        b.addEventListener("click", () => open.run(rec, where));
        into.appendChild(b);
      }
    }
    // asked and absent is INFORMATION: one register answering must not look
    // like all of them answering
    for (const s of absent)
      into.appendChild(
        el(
          "div",
          "insp-hint",
          t("insp.twinAbsentSource").replace("{label}", s.label ?? s.id),
        ),
      );
    if (typeof result.untwinned === "number" && result.untwinned > 0)
      into.appendChild(
        el(
          "div",
          "insp-hint",
          t("insp.twinUntwinned").replace("{n}", String(result.untwinned)),
        ),
      );
  };

  function render(): void {
    box.innerHTML = "";
    const twin = ctl.get();

    const badge = el("div", `insp-twin-state insp-twin-${twin.state}`);
    badge.appendChild(el("span", "insp-twin-dot", "●"));
    badge.appendChild(el("span", undefined, t(STATE_LABEL[twin.state])));
    box.appendChild(badge);
    box.appendChild(
      el(
        "div",
        "insp-hint",
        t(STATE_HINT[twin.state]).replace(
          "{registry}",
          twin.registry?.label ?? twin.registry?.source ?? "—",
        ),
      ),
    );

    if (twin.state !== "none") {
      const nameIn = document.createElement("input");
      nameIn.className = "insp-name-input";
      nameIn.value = twin.name;
      nameIn.placeholder = t("insp.twinNamePh");
      nameIn.addEventListener("change", () => {
        ctl.set({ ...ctl.get(), name: nameIn.value });
        ctl.commit();
      });
      box.appendChild(el("label", "insp-field-label", t("insp.twinName")));
      box.appendChild(nameIn);
      if (twin.key) {
        box.appendChild(el("label", "insp-field-label", t("insp.twinKey")));
        const key = el("div", "insp-id", twin.key);
        box.appendChild(key);
      }
      const detach = el("button", "insp-btn", t("insp.twinDetach")) as
        HTMLButtonElement;
      // detaching NEVER deletes the study, the entity or anything drawn: it
      // says «this is not the one», which somebody must be able to say
      detach.title = t("insp.twinDetachTitle");
      detach.addEventListener("click", () =>
        apply({ state: "none", name: "", key: "" }),
      );
      box.appendChild(detach);
    }

    // ── the search: offered, pre-filled, ignorable ─────────────────────────
    if (cb.searchTwins) {
      box.appendChild(el("label", "insp-field-label", t("insp.twinSearch")));
      const q = document.createElement("input");
      q.className = "insp-name-input";
      q.value = ctl.entityUri().trim() || ctl.entityName().trim();
      q.placeholder = t("insp.twinSearchPh");
      box.appendChild(q);
      const results = el("div", "insp-auth-menu");
      results.style.display = "";
      box.appendChild(results);
      const go = (): void => {
        const term = q.value.trim();
        results.innerHTML = "";
        results.appendChild(el("div", "insp-hint", t("insp.twinSearching")));
        void cb
          .searchTwins!(term)
          .then((r) => renderResults(results, term, r))
          .catch(() => {
            results.innerHTML = "";
            results.appendChild(
              el("div", "insp-hint", t("insp.twinNoRegister")),
            );
          });
      };
      const look = el("button", "insp-btn", t("insp.twinLook")) as
        HTMLButtonElement;
      look.addEventListener("click", go);
      box.appendChild(look);
      box.appendChild(el("div", "insp-hint", t("insp.twinSearchHint")));
    }

    // …and the act that needs no search at all.
    //
    // MEASURED IN THE BROWSER, 30 September 2026: this button was drawn before
    // the thing had a name, and pressing it did NOTHING — `applyHdto` writes
    // the twin inside the branch that needs a heritage entity, because in
    // HDT-O a twin is the twin OF something. An action offered and then
    // silently refused is worse than one that is not offered, so where the
    // button would be there is now the sentence that says what to do first.
    if (twin.state === "none") {
      const named = !!(ctl.entityName().trim() || ctl.entityUri().trim());
      if (!named) {
        box.appendChild(el("div", "insp-hint", t("insp.twinNeedsEntity")));
      } else {
        const make = el("button", "insp-btn", t("insp.twinCreate")) as
          HTMLButtonElement;
        make.title = t("insp.twinCreateTitle");
        make.addEventListener("click", () =>
          apply({
            state: "provisional",
            name: `${ctl.entityName().trim() || t("insp.twinFallbackName")} HDT`,
            key: "",
          }),
        );
        box.appendChild(make);
      }
    }
  }

  render();
}

/**
 * The site-position section — the graph's `site_position`, SHOWN, with the one
 * button that opens the selector on the graph node (MICRO-UN-POSTO,
 * `site-picker.ts`). The inspector of the graph node is where it lives
 * (`data-section="site-position"`, the anchor the story's ⌖ scrolls to); the
 * Study shows the same line. Neither edits it inline any more: four inline
 * editors of one point were four places to disagree.
 */
export function renderSitePosition(host: HTMLElement, store: DocumentStore,
                                   onSet: (() => void) | undefined,
                                   anchor = false): void {
  const heading = el("h3", "insp-sect", t("site.section"));
  if (anchor) heading.dataset.section = "site-position";
  heading.dataset.studySect = "site";
  help(heading, t("site.notTheShift"), "site-not-shift");
  host.appendChild(heading);
  if (onSet) renderSitePositionLine(host, store, onSet);
  else {
    const sp = store.readSitePosition();
    host.appendChild(el("div", "insp-hint",
      sp ? `${sp.lat.toFixed(5)}, ${sp.lon.toFixed(5)} (${sp.crs})` : t("site.notPlaced")));
  }
}

/** Asks before un-ticking «a recognised heritage asset» deletes the HC1, its
 *  twin and its «part of» (E.D., 11 Oct 2026). The app's dialog (no native
 *  `confirm`: it is silent in the desktop), replaceable (`setUndeclareConfirm`)
 *  for a test or another dialog — a test's answer may be synchronous. */
let askUndeclare = (name: string): boolean | Promise<boolean> =>
  typeof document !== "undefined"
    ? askConfirm(t("insp.hdtUndeclareConfirm", { name: name.trim() || "—" }), { danger: true })
    : false;
function confirmUndeclare(name: string): boolean | Promise<boolean> {
  return askUndeclare(name);
}
export function setUndeclareConfirm(fn: (name: string) => boolean | Promise<boolean>): void {
  askUndeclare = fn;
}

/**
 * The study panel, rendered into `root`.
 *
 * Extracted verbatim from `renderInspector`'s no-node branch: same DOM, same
 * order, same strings. Anything that reads differently from before is a bug in
 * the extraction, not an improvement.
 */
export function renderStudyPanel(
  root: HTMLElement,
  store: DocumentStore,
  cb: StudyPanelCallbacks,
): void {
  // The clear used to live in `renderInspector`, one line ABOVE the branch this
  // came from, so the panel always drew into an empty root without saying so.
  // Now that it has its own caller it has to carry that itself — without this
  // line a second render stacks a second panel underneath the first.
  root.innerHTML = "";
  // No node selected → show the canvas header metadata (name + id),
  // editable. These are what the GraphML/em.json header carries; the
  // richer base paradata (authors, license, …) become real nodes later.
  const g = store.doc.graph as Record<string, unknown> & {
    graph_id: string;
  };
  let panel = el("div", "insp-canvas");
  const gtitle = el("div", "insp-section-title", t("study.sect.graph"));
  gtitle.dataset.studySect = "graph";
  panel.appendChild(gtitle);

  panel.appendChild(el("label", "insp-field-label", t("study.graphName")));
  const nameIn = document.createElement("input");
  nameIn.className = "insp-name-input";
  nameIn.value = String((g["name"] as string | undefined) ?? "");
  nameIn.placeholder = t("study.graphNamePh");
  nameIn.addEventListener("change", () =>
    store.updateGraphMeta({ name: nameIn.value }),
  );
  panel.appendChild(nameIn);

  panel.appendChild(el("label", "insp-field-label", t("study.graphId")));
  const idIn = document.createElement("input");
  idIn.className = "insp-name-input insp-id-input";
  idIn.value = g.graph_id ?? "";
  idIn.addEventListener("change", () => {
    const v = idIn.value.trim();
    if (v) store.updateGraphMeta({ graph_id: v });
    else idIn.value = g.graph_id ?? "";
  });
  panel.appendChild(idIn);

  // MICRO-PX10 (E.D., 4 Dec 2026) · the graph's CODE, at the top: it names
  // the proxies' folder (proxies/<code>/) and prefixes Blender's objects
  // (<code>.US1). Not typed in place: «Change…» opens the panel that says
  // the two effects first and does them if confirmed.
  // MICRO-PT58 · the code shown is THE code of the graph (`graphCode`, the
  // one reading the window's title uses too): a code read from the file's
  // former EM-ID, or from its header, is shown as such, and «Confirm» writes
  // it in the study (one step)
  {
    const gc = graphCode(store.doc);
    const lab = el("label", "insp-field-label", t("code.label"));
    help(lab, t("code.hint"), "code");
    panel.appendChild(lab);
    const row = el("div", "insp-code-row");
    row.dataset.hdto = "code-row";
    const shown = el("code", "insp-code", gc.code || t("code.none"));
    shown.dataset.hdto = "code-shown";
    if (gc.from) shown.dataset.codeFrom = gc.from;
    row.appendChild(shown);
    if (gc.proposed) row.appendChild(el("span", "tag quiet", t("insp.hdtStudyCodeProposed")));
    if (gc.code && !gc.own) {
      const tag = el("span", "tag quiet", t(`code.from.${gc.from}`));
      tag.dataset.hdto = "code-legacy";
      tag.title = t("code.legacyTitle", { code: gc.code });
      row.appendChild(tag);
      // MICRO-PT92 · S1 · «Confirm GT16» is GONE: a file with a code and no
      // study gets its study at the open (main.ts `pt92BirthAtOpen`), and the
      // head of the Study window offers «Make the study be born» otherwise
    }
    if (cb.onChangeCode) {
      const btn = el("button", "insp-btn", t("code.change"));
      btn.dataset.hdto = "code-change";
      btn.title = t("code.words");
      btn.addEventListener("click", () => cb.onChangeCode?.());
      row.appendChild(btn);
    }
    panel.appendChild(row);
  }

  // MICRO-PT127 p.5 · a repaired file says it: the repairs its header records
  // (`header.repairs`, s3Dgraphy MICRO-RIP4), one line each — read, not edited
  {
    const notes = repairNotesOf(store.doc);
    if (notes.length) {
      const lab = el("label", "insp-field-label", t("rip.note.sect"));
      lab.dataset.studySect = "repairs";
      panel.appendChild(lab);
      const ul = el("ul", "insp-repairs");
      ul.dataset.repairs = String(notes.length);
      for (const n of notes) {
        const li = el("li", "insp-hint", repairNoteWords(n, getLocale()));
        if (n.note) li.title = n.note;
        ul.appendChild(li);
      }
      panel.appendChild(ul);
    }
  }

  // ── CANVAS1 · graph-scope metadata (Data Funnel · DP-65) ───────────────
  // MIG1-A: author / licence / embargo are now first-class MEMBER nodes of a
  // graph-scope ParadataNodeGroup owned by the graph-self node — the GLOBAL
  // default of the funnel pyramid. A node with no more-specific value (its
  // own, its activity's, its epoch's) INHERITS these; the badge shows it
  // attenuated ("da Canvas") and the "Propagative metadata" row names the
  // source. DISTINCT from HDT-O "Author(s)" below (the Study's documentary
  // authorship) — this is the propagative default. The EM-ID is the graph's
  // retired EM-ID now lives as the study's code (11 Oct 2026). Editing writes
  // REAL nodes via store.setGraphScope.
  const mtitle = el("h3", "insp-sect", t("study.sect.meta"));
  mtitle.dataset.studySect = "meta";
  panel.appendChild(mtitle);
  const gscope = store.readGraphScope();
  const gfield = (
    key: "author" | "license" | "embargo",
    label: string,
    placeholder: string,
    hint: string,
  ): void => {
    const lab = el("label", "insp-field-label", label);
    help(lab, hint, `graph-${key}`);
    panel.appendChild(lab);
    const inp = document.createElement("input");
    inp.className = "insp-name-input";
    inp.value = gscope[key];
    inp.placeholder = placeholder;
    inp.dataset.graphScope = key;   // MICRO-CONTENTS-1 B20 · the Overview's invitation lands here
    inp.addEventListener("change", () =>
      store.setGraphScope({ [key]: inp.value }),
    );
    panel.appendChild(inp);
  };
  // The «EM-ID (site id)» field is GONE (E.D., 11 Oct 2026): the code of the
  // graph is the code of its STUDY, written below. A file that has an em_id
  // keeps it; the study's code field shows it migrated (hdto.ts
  // `emIdMigration`) and writes it with the study.
  gfield("author", t("study.author"), t("study.authorPh"), t("study.authorHint"));
  gfield("license", t("study.license"), t("study.licensePh"), t("study.licenseHint"));
  gfield("embargo", t("study.embargo"), t("study.embargoPh"), t("study.embargoHint"));

  // ── GEO1 · site position (symbolic lon/lat) — DISTINCT from the shift ────
  // "Where the site is on the map": a graph-scope point (GraphNode.data.
  // site_position), separate from the GeoPositionNode SHIFT (the 3D anchor,
  // edited elsewhere). Pick on a mini-map or type lon/lat; empty = not
  // positioned (no fabricated 0/0). Read by the narrative mini-map / overview.
  renderSitePosition(panel, store, cb.onSetSitePosition);
  // MICRO-GEOREF-GRAFO · the georeference, where the graph's other properties are
  cb.geoSections?.(panel);

  // ── HDT-O (ECHOES D7.1) per-graph panel ────────────────────────────────
  // This graph = a Study (HC9) whose proposition set (HC16) is about a
  // Heritage Entity (HC1, OPTIONALLY with its digital twin HC2), optionally
  // under a Project (HC13). Editing a field writes/updates REAL gated HDT-O
  // nodes + edges in the em.json (via store.applyHdto) — they are not in the
  // stratigrapher palette; this panel is their authoring surface.
  //
  // THE ONE RULE OF THIS SECTION: nothing here is a gate. An excavator who
  // does not yet know what they are digging fills in what they know, leaves
  // the twin alone, and the state they are in is drawn and named rather than
  // shown as an empty field. See `TwinState` in model.ts.
  const hdto = store.readHdto();
  const study = studyNodeOf(store.doc);
  // text-valued fields only (the authority refs and the twin are objects,
  // handled below)
  type HdtoTextKey = Exclude<
    keyof HdtoFields,
    | "heritageAuthorityRef" | "parentAuthorityRef" | "twin" | "heritageDeclared"
    | "studyCode" | "studyKind" | "placeName" | "placeId"
    | "studyCodeProposed" | "confirmStudyCode" | "takenCodes"
  >;
  const inputs = {} as Record<HdtoTextKey, HTMLInputElement>;
  // the authority candidates the user picked (verbatim uri/authority/label/
  // rank/match); cleared to free-text when a URI field is edited by hand.
  let pickedRef: AuthorityRef | undefined = hdto.heritageAuthorityRef;
  let pickedParentRef: AuthorityRef | undefined = hdto.parentAuthorityRef;
  // the attribution, held here while the panel is open and written on commit
  let twin: TwinAttribution = { ...hdto.twin };
  // MICRO studio-luogo · the code, the kind, the place, and the gesture that
  // says the study is about a recognised heritage asset
  const codeIn = document.createElement("input");
  const kindSel = document.createElement("select");
  const placeIn = document.createElement("input");
  const declaredCb = document.createElement("input");
  declaredCb.type = "checkbox";
  declaredCb.checked = !!hdto.heritageDeclared;
  // every place of the graph, to resolve a typed name; the sites and the
  // saggi, to propose (11 Oct 2026)
  const places = placesIn(store.doc);
  const choices = studyPlaceChoices(store.doc);
  // the id of the place the typed name stands for: a place of the graph with
  // exactly that name (the first of the toponym chain wins), else none — and
  // then `applyHdto` finds or makes the site by its deterministic id
  const placeIdFor = (name: string): string => {
    const n = name.trim();
    if (!n) return "";
    if (hdto.placeId && n === hdto.placeName) return hdto.placeId;
    return places.find((p) => String(p.name ?? "").trim() === n)?.id ?? "";
  };
  function commit(confirmStudyCode = false, confirmedCode?: string): void {
    store.applyHdto({
      confirmStudyCode,
      takenCodes: cb.otherStudyCodes?.() ?? [],
      // MICRO-PT76 · an untouched PROPOSAL of the title is not a write: the
      // study is born with it anyway (`applyHdto`), a commit of another empty
      // field makes no study for it
      studyTitle: inputs.studyTitle.dataset.titleProposed ? "" : inputs.studyTitle.value,
      // MICRO-PT92 · S2 · a proposal still untouched is not a write
      studyAuthors: inputs.studyAuthors.dataset.proposed ? "" : inputs.studyAuthors.value,
      studyDate: inputs.studyDate.dataset.proposed ? "" : inputs.studyDate.value,
      // MICRO-PT58 · a code shown from the file (EM-ID, header) is written
      // only by «Confirm» (`confirmedCode`); the birth of a study writes it
      // anyway (`applyHdto`: «a retired em_id is written as it is»)
      studyCode: confirmedCode ?? (codeIn.dataset.codeFrom && codeIn.readOnly && !hdto.studyCode ? "" : codeIn.value),
      studyKind: kindSel.value,
      placeName: placeIn.value,
      placeId: placeIdFor(placeIn.value),
      heritageDeclared: declaredCb.checked,
      heritageName: inputs.heritageName.value,
      heritageUri: inputs.heritageUri.value,
      heritageAuthorityRef: pickedRef,
      parentName: inputs.parentName.value,
      parentUri: inputs.parentUri.value,
      parentAuthorityRef: pickedParentRef,
      projectName: inputs.projectName.value,
      twin,
    });
  }
  const hfield = (
    key: HdtoTextKey,
    label: string,
    placeholder: string,
    hint?: string,
  ): void => {
    const lab = el("label", "insp-field-label", label);
    if (hint) help(lab, hint, `hdto-${key}`);
    panel.appendChild(lab);
    const inp = document.createElement("input");
    inp.className = "insp-name-input";
    inp.value = hdto[key];
    inp.placeholder = placeholder;
    inp.dataset.hdtoField = key;   // MICRO-PT47 · the identity card leads here
    inp.addEventListener("change", () => commit());
    panel.appendChild(inp);
    inputs[key] = inp;
  };
  // §6 · the CODE goes in the tooltip, the WORD on the label. «Study (HC9)»
  // says nothing to a director of excavations; the code still has to be
  // reachable, because it is what the ontology and the papers use.
  const groupTitle = (label: string, glossary: string, key?: string): void => {
    const row = el("div", "insp-group-title", label);
    if (key) row.dataset.studySect = key;
    row.title = glossary;
    panel.appendChild(row);
  };

  const htitle = el("h3", "insp-sect", t("insp.hdt"));
  htitle.dataset.studySect = "hdto";
  help(htitle, t("insp.hdtHint"), "hdto");
  panel.appendChild(htitle);

  groupTitle(t("insp.hdtStudy"), t("insp.hdtStudyGloss"), "study");
  hfield("studyTitle", t("insp.hdtStudyTitle"), t("insp.hdtStudyTitlePh"));
  // MICRO-PT76 · no study yet: the title it will be born with is shown in
  // the field as a PROPOSAL (the graph's readable name, else the header's
  // title), editable before «Confirm»; with nothing to propose the field
  // asks for one
  if (!store.doc.graph.nodes.some((n) => ((n.data ?? {}) as Record<string, unknown>).hdto_role === "study") && !hdto.studyTitle) {
    const proposal = proposedStudyTitle(store.doc);
    const ti = inputs.studyTitle;
    if (proposal) {
      ti.value = proposal;
      ti.classList.add("insp-proposed");
      ti.dataset.titleProposed = "1";
      ti.title = t("insp.hdtStudyTitleProposed");
      ti.addEventListener("input", () => { ti.classList.remove("insp-proposed"); delete ti.dataset.titleProposed; }, { once: true });
    } else {
      ti.placeholder = t("insp.hdtStudyTitleAsk");
      ti.dataset.titleAsks = "1";
    }
  }
  // the code: the user's, the source's, or the system's PROPOSAL (E.D.,
  // 11 Oct 2026) — written once when the study is born without one, shown
  // AS a proposal until the user confirms it or writes another
  const codeLab = el("label", "insp-field-label", t("insp.hdtStudyCode"));
  panel.appendChild(codeLab);
  codeIn.className = "insp-name-input";
  codeIn.dataset.hdto = "code";
  codeIn.value = hdto.studyCode ?? "";
  // MICRO-PT58 · the code of the graph read where it is (the file's former
  // EM-ID, the header): shown here too, marked, not written until confirmed
  const gcode = graphCode(store.doc);
  const legacyCode = !hdto.studyCode && gcode.code && !gcode.own ? gcode.code : "";
  if (legacyCode) {
    codeIn.value = legacyCode;
    codeIn.readOnly = true;
    codeIn.classList.add("insp-proposed");
    codeIn.dataset.codeFrom = gcode.from ?? "";
  }
  // MICRO-PX10 · a written code is changed only by «Change…» at the top
  // (the folder and Blender's objects follow); an empty one is typed here
  if (hdto.studyCode && cb.onChangeCode) {
    codeIn.readOnly = true;
    codeIn.title = t("code.readOnlyHere");
  }
  codeIn.addEventListener("change", () => commit());
  panel.appendChild(codeIn);
  // MICRO-PT102 · «Change…» BESIDE the field, as its tooltip says: since
  // MICRO-PT92 the row at the top of the panel lives in the closed section of
  // the file, and nobody found it — before or after «Confirm». The same
  // command (the effects said first, the rules of the code, one step of undo)
  if (hdto.studyCode && cb.onChangeCode) {
    const row = el("div", "insp-code-row");
    row.dataset.hdto = "code-change-row";
    const btn = el("button", "insp-btn", t("code.change"));
    btn.dataset.hdto = "code-change-here";
    btn.title = t("code.words");
    btn.addEventListener("click", () => cb.onChangeCode?.());
    row.appendChild(btn);
    panel.appendChild(row);
  }
  if (hdto.studyCodeProposed) {
    codeIn.classList.add("insp-proposed");
    const row = el("div", "insp-proposal");
    row.dataset.hdto = "code-proposed";
    row.appendChild(el("span", "tag quiet", t("insp.hdtStudyCodeProposed")));
    const ok = el("button", "insp-btn", t("insp.hdtStudyCodeConfirm"));
    ok.dataset.hdto = "code-confirm";
    ok.title = t("insp.hdtStudyCodeConfirmHint");
    ok.addEventListener("click", () => commit(true));
    row.appendChild(ok);
    panel.appendChild(row);
  }
  if (legacyCode) {
    // MICRO-PT92 · S1 · where the code was read, said; no «Confirm» (the
    // study is born with it at the open, or by «Make the study be born»)
    const row = el("div", "insp-proposal");
    row.dataset.hdto = "code-legacy-row";
    row.appendChild(el("span", "tag quiet", t(`code.from.${gcode.from}`)));
    panel.appendChild(row);
  }
  // a file with the retired EM-ID: where the code came from, behind the «?»
  // of the label with the field's own explanation
  const mig = emIdMigration(store.doc);
  const migWords = mig.migrated || mig.reason === "study has another code" || mig.reason === "no study"
    ? t(mig.migrated ? "insp.hdtStudyCodeFromEmId"
        : mig.reason === "no study" ? "insp.hdtEmIdNoStudy" : "insp.hdtEmIdOther", { emid: mig.emId ?? "" }) : "";
  help(codeLab, [t("insp.hdtStudyCodeHint"), migWords].filter(Boolean).join("\n\n"), "hdto-code");
  if (migWords) codeLab.dataset.hdto = "emid-note";
  // the kind: the datamodel's values, «not said» first
  panel.appendChild(el("label", "insp-field-label", t("insp.hdtStudyKind")));
  kindSel.className = "insp-name-input";
  kindSel.dataset.hdto = "kind";
  for (const v of ["", ...studyKinds()]) {
    const o = document.createElement("option");
    o.value = v;
    o.textContent = v ? studyKindLabel(v) : t("insp.hdtStudyKindNone");
    kindSel.appendChild(o);
  }
  kindSel.value = hdto.studyKind ?? "";
  kindSel.addEventListener("change", () => commit());
  panel.appendChild(kindSel);
  hfield("studyAuthors", t("insp.hdtStudyAuthors"), t("insp.hdtStudyAuthorsPh"));
  hfield("studyDate", t("insp.hdtStudyDate"), t("insp.hdtStudyDatePh"));
  // MICRO-PT92 · S2 · the authors (the graph's authors) and the date (the
  // file's) PROPOSED in orange, «to confirm», until a hand touches them: the
  // datamodel has no «proposed» for these two fields, so the proposal stays
  // on the screen and is written only at the confirmation (or when typed)
  if (study) {
    const prop = studyProposals(store.doc);
    const proposed: HTMLInputElement[] = [];
    for (const [key, value] of [["studyAuthors", prop.authors], ["studyDate", prop.date]] as const) {
      const inp = inputs[key];
      if (!value || inp.value.trim()) continue;
      inp.value = value;
      inp.classList.add("insp-proposed", "pt92-proposed");
      inp.dataset.proposed = "1";
      inp.title = t("pt92.toConfirmTitle");
      inp.addEventListener("input", () => { inp.classList.remove("insp-proposed", "pt92-proposed"); delete inp.dataset.proposed; }, { once: true });
      proposed.push(inp);
    }
    if (proposed.length) {
      const row = el("div", "insp-proposal pt92-confirm-row");
      row.dataset.pt92Proposals = proposed.map((i) => i.dataset.hdtoField).join(" ");
      row.appendChild(el("span", "tag pt92-tag", t("pt92.toConfirm")));
      const ok = el("button", "insp-btn", t("pt92.confirmProposals")) as HTMLButtonElement;
      ok.type = "button";
      ok.dataset.pt92Confirm = "1";
      ok.title = t("pt92.confirmProposalsTitle");
      ok.addEventListener("click", () => {
        for (const i of proposed) { i.classList.remove("insp-proposed", "pt92-proposed"); delete i.dataset.proposed; }
        commit();
      });
      row.appendChild(ok);
      panel.appendChild(row);
    }
  }

  // the PLACE — topography, always: the site the study took place at, chosen
  // among the places the graph already has (a datalist: free text stays
  // possible), made with s3dgraphy's id when it is not there
  groupTitle(t("insp.hdtPlace"), t("insp.hdtPlaceGloss"), "place");
  panel.appendChild(el("label", "insp-field-label", t("insp.hdtPlaceName")));
  placeIn.className = "insp-name-input";
  placeIn.dataset.hdto = "place";
  placeIn.value = hdto.placeName ?? "";
  placeIn.placeholder = t("insp.hdtPlacePh");
  const listId = `hdto-places-${Math.random().toString(36).slice(2, 8)}`;
  const list = document.createElement("datalist");
  list.id = listId;
  for (const p of choices) {
    const o = document.createElement("option");
    o.value = String(p.name ?? "");
    o.dataset.placeId = p.id;
    o.setAttribute("label", `${p.name} · ${isSaggio(p) ? t("insp.hdtPlaceSaggio") : t("insp.hdtPlaceSite")}`);
    list.appendChild(o);
  }
  placeIn.setAttribute("list", listId);
  placeIn.addEventListener("change", () => commit());
  panel.appendChild(placeIn);
  panel.appendChild(list);
  panel.appendChild(el("div", "insp-hint",
    choices.length ? t("insp.hdtPlaceHint", { n: String(choices.length) })
                   : t("insp.hdtPlaceHintNone")));

  groupTitle(t("insp.hdtEntity"), t("insp.hdtEntityGloss"), "heritage");
  // THE GESTURE: an HC1 exists because somebody said «this is a recognised
  // heritage asset», not because a name field was not empty
  // MICRO-PT92 · S3 (E.D., 21 Dec 2026: «non è lo studio ad essere HDT ma un
  // work») · the tick «This study is about a recognised heritage asset» is
  // GONE: the crowned work says it (the head «The thing · crowned work»). Its
  // readers moved there (the card's «Main heritage» reads the crown). An HC1
  // already in the graph keeps its box below; a new one is born by confirming
  // a candidate of the head. The state stays here, unseen, so a commit of
  // another field neither makes nor deletes an HC1.
  declaredCb.dataset.hdto = "declared";
  declaredCb.hidden = true;
  declaredCb.tabIndex = -1;
  panel.appendChild(declaredCb);
  if (declaredCb.checked) {
    const declRow = el("div", "insp-hint");
    declRow.dataset.hdto = "declared-line";
    declRow.textContent = t("pt92.hc1Kept") + " ";
    // taking the declaration back stays one gesture, asked first (as the tick was)
    const off = el("button", "insp-btn pt92-inline") as HTMLButtonElement;
    off.type = "button";
    off.textContent = t("pt92.hc1Remove");
    off.title = t("pt92.hc1RemoveTitle");
    off.dataset.hdto = "undeclare";
    off.addEventListener("click", () => { declaredCb.checked = false; declaredCb.dispatchEvent(new Event("change")); });
    declRow.appendChild(off);
    panel.appendChild(declRow);
  }
  // what only a declared heritage has: its name, its authority, its whole,
  // its twin — drawn in one box the checkbox shows and hides
  const heritageBox = el("div", "insp-hdto-heritage");
  heritageBox.style.display = declaredCb.checked ? "" : "none";
  const outer = panel;
  declaredCb.addEventListener("change", () => {
    // un-ticking DELETES the HC1, its twin and its «part of» (E.D., 11 Oct
    // 2026): asked first, and nothing happens without a yes
    const go = (): void => {
      heritageBox.style.display = declaredCb.checked ? "" : "none";
      commit();
    };
    if (!declaredCb.checked && store.readHdto().heritageDeclared) {
      const yes = confirmUndeclare(store.readHdto().heritageName);
      const answer = (y: boolean): void => { if (y) go(); else declaredCb.checked = true; };
      if (typeof yes === "boolean") answer(yes); else void yes.then(answer);
      return;
    }
    go();
  });
  panel = heritageBox;
  hfield("heritageName", t("insp.hdtEntityName"), t("insp.hdtEntityNamePh"));
  buildAuthorityField(
    panel,
    inputs,
    hdto.heritageUri,
    cb,
    {
      get: () => pickedRef,
      set: (r) => (pickedRef = r),
      commit: () => commit(),
    },
    { field: "heritageUri", facet: "WHERE" },
  );
  hfield("parentName", t("insp.hdtParent"), t("insp.hdtParentPh"));
  buildAuthorityField(
    panel,
    inputs,
    hdto.parentUri,
    cb,
    {
      get: () => pickedParentRef,
      set: (r) => (pickedParentRef = r),
      commit: () => commit(),
    },
    { field: "parentUri", facet: "WHERE" },
  );

  groupTitle(t("insp.hdtTwin"), t("insp.hdtTwinGloss"), "twin");
  buildTwinField(panel, cb, {
    get: () => twin,
    set: (a) => {
      twin = a;
    },
    commit: () => commit(),
    entityName: () => inputs.heritageName.value,
    entityUri: () => inputs.heritageUri.value,
  });

  outer.appendChild(heritageBox);
  panel = outer;

  groupTitle(t("insp.hdtProject"), t("insp.hdtProjectGloss"), "project");
  hfield(
    "projectName",
    t("insp.hdtProjectName"),
    t("insp.hdtProjectNamePh"),
    // §5 · NO authority field here, and the refusal is the finding.
    // `em.authority_facets()` offers WHEN / WHAT / WHERE / WHO, and a
    // research project is none of them: not a place, not a period, not a
    // type of object, and not a person (WHO consults ULAN/VIAF/GND, which
    // are people and corporate bodies). A project hung on the wrong facet
    // LOOKS resolved, which is worse than free text — so it stays free text
    // and says why. The registers that would serve (CORDIS, ROR, a grant
    // DOI) need a facet of their own in s3Dgraphy first.
    t("insp.hdtProjectHint"),
  );

  // The sentence that used to sit here — "Select a node to inspect it" — is
  // GONE, and this is where it was. It existed because this panel had no window
  // of its own and had to leave a way back to the node inspector. Now it has
  // one, the inspector is once again the place that talks about nodes, and it
  // says that itself when nothing is selected. A study window that ended by
  // telling you to select a node would be describing the wrong thing.
  root.appendChild(panel);
}
