import { isNote, nodeTitle } from "./notes";
import { personNote, personWords } from "./person-words";
import { LAB } from "./features";
import { BASE_ROLES } from "./media";
import { composeName } from "./person-name";
import { numField } from "./num-field";
import { t, getLocale } from "./i18n";
import { helpGlyph } from "./help-glyph";
import type { DocumentStore } from "./model";
import { edgeStyle, nodeStyle } from "./palette";
import { dataGlyphLabel, glyphFor, glyphSvg } from "./glyphs";
import { cidocClassInfo, cidocClassLabel, cidocFamilyLabel } from "./cidoc-entities";
import { activeTheme, canvasTheme } from "./theme";
import { classOf, conceptParts, edgeLabel, isGroupType, isStratigraphicType, isUnnumbered, nodeElementText, nodeElements, propertyLabel, qualiaValueLabel, stratigraphicKindLabel, stratigraphicKindOf, translatedValueKeys, typeDescription, typeLabel } from "./rules";
import { provenanceRows } from "./provenance-ui";
import { renderObliteration } from "./obliteration-ui";
import { renderProxyStatus } from "./proxy-status-ui";
import type { AuthorityCandidate, EmEdge, EmNode } from "./types";
import { qualiaList } from "./vocab";
import { getSettings } from "./settings";
import { orcidProblem, signingIdentity } from "./identity";
import { acquisitionMembers, derivationChain, resourceUsages } from "./ingest";
import { renderResourcePanel } from "./resource-panel";
import { renderFamily } from "./rm-family-ui";
import { packagingLabel } from "./resources";
import { processLabel } from "./views/dtc";
import type { TwinRecord, TwinSearchResult } from "./twins";
import { renderSitePosition } from "./study-panel";
import { linksOfGraph } from "./links";
import { chainCard, isChainNode } from "./hdto-card";
import { naturalFields, qualeOf, TRANSLATION_TYPE } from "./translation";
import { extractorsOfProperty, isGeometryProperty, propertiesOf, propertyValue, proposalOf, sourceOf } from "./paradata-chain";
import { isInterpreted, ownText } from "./property-value";
import { hasRangeKey, rangeOf, rangeShown, rangeUnit, rangeWarnings } from "./value-range";
import { ACQUIRED_TYPES, acquiredText, parseAcquired } from "./door";
import { geometryValueEl } from "./paradata-inspector";
import { commitField, confirmOnMultiEnter, multiHint, multiKeyOf, type MultiScope } from "./multi-edit";
import type { ChronEntry, ChronStatus } from "./chron-bridge";

export interface InspectorCallbacks {
  onJump: (nodeId: string) => void;
  /** MICRO-PT57 · an epoch's scope in the file: shared with the other graphs
   *  (in the shelf, the same id) or local to this graph — and the door to
   *  «condividi con gli altri grafi» (null: one graph, nothing to say) */
  epochScope?: (nodeId: string) => { shared: boolean; share: () => void } | null;
  /** MICRO-U · under a property's value: its term (◆, the label in the
   *  interface language, the vocabulary) or the sign «not controlled» (◇) with
   *  «Collega a vocabolario…» (vocab-ui.ts) */
  valueTerm?: (root: HTMLElement, nodeId: string) => void;
  /** the rapporti of a node with units of OTHER graphs of the same file
   *  (`links.ts`, E.D. 11 Oct 2026), each with the gesture that goes there */
  crossGraphLinks?: (nodeId: string) => Array<{
    edgeType: string; out: boolean; graphName: string; nodeName: string;
    resolved: boolean; go: () => void;
  }>;
  /** the study codes of the other graphs open beside this one: a proposed
   *  code avoids them */
  otherStudyCodes?: () => string[];
  /** MICRO-PX10 · «Change the graph's code…»: the panel that says the two
   *  effects (the proxy folder, Blender's objects) and does them */
  onChangeCode?: () => void;
  /** MICRO-PX10 · a unit's name was typed with a space at an end: trimmed */
  onNameTrimmed?: (nodeId: string, name: string) => void;
  /** MICRO-PT66 · a CIDOC entity promoted to an EM type (an act of
   *  interpretation that keeps its identity); `data` = what the type asks for */
  onPromoteCidoc?: (nodeId: string, nodeType: string, data?: Record<string, unknown>) => void;
  /** MICRO-PT73 · the human authors a person entity (E21/E39) may be: the same
   *  iD, or the same name only (a proposal) — and the confirmation, an act */
  personCandidates?: (nodeId: string) => Array<{ author: string; authorName: string; reason: "same-id" | "same-name"; id?: string }>;
  onConfirmPerson?: (entityId: string, authorId: string) => void;
  /** MICRO-PT78 · two hands promoted this node to two different EM types */
  typeConflict?: (nodeId: string) => { types: string[]; by: string[]; from: string } | null;
  onResolveTypeConflict?: (nodeId: string, nodeType: string) => void;
  /** MICRO-PX11 · a unit's name was typed with a separator a file name cannot
   *  hold: each became «_» */
  onNameCleaned?: (nodeId: string, from: string, to: string) => void;
  /** PROPRIETA · the verbs of a unit on its paradata group («Compact the
   *  properties», «Dissolve the group») that apply to it now */
  propertyGroupActions?: (nodeId: string) => Array<{ cmd: string; label: string; title?: string; run: () => void }>;
  /** MICRO-GLIFI-OVERLAY-CONTINUITA p.3 · «End in…» / «Survives until…» of a
   *  unit, and what its continuity says now */
  continuity?: (nodeId: string) => { cmd: string; label: string; state: string | null; go?: string; run: (anchor?: HTMLElement) => void } | null;
  /** MICRO-SERVSF-FINE-ISTANZE p.2 · a BR's own section: its unit, the type of
   *  the end, the CIDOC class, the epoch and its rule, its own dating */
  endOfUnit?: (nodeId: string) => HTMLElement | null;
  /** MICRO-PT2 · the role of a pattern (data.pattern_role, an open vocabulary),
   *  editable — given only where the pattern is (the lab, embargo) */
  patternRole?: (nodeId: string) => HTMLElement | null;
  /** MICRO-PT3 · the SCALE of a pattern (data.scale, the dimensional class it is
   *  attributed to, declared as an epoch is), a choice — the lab, embargo */
  patternScale?: (nodeId: string) => HTMLElement | null;
  /** MICRO-OUTLINER-EPOCHE-TOOLTIP p.2 · the epochs of a unit, a model or a
   *  container, each with «Sposta qui» / «Estendi anche qui» / «Togli da qui» */
  epochMoves?: (nodeId: string) => HTMLElement | null;
  /** MICRO-TESTATE-COERENTI p.8 · a model's kind: RM · RMDoc · RMSF */
  modelKind?: (nodeId: string) => HTMLElement | null;
  /** MICRO-SERVSF-FINE-ISTANZE p.3 · the instances of an object in the epochs */
  epochInstances?: (nodeId: string) => HTMLElement | null;
  /** MICRO-PT144 · a unit in a chosen year: c'è · non ancora · non c'è più · in corso: <SE> */
  unitInYear?: (nodeId: string) => HTMLElement | null;
  /** MICRO-PT145 · a note's state and what it is about; a node's notes */
  notes?: (nodeId: string) => HTMLElement | null;
  /** MICRO-UN-POSTO · open the site selector on the graph node */
  onSetSitePosition?: () => void;
  /** MICRO-GEOREF-GRAFO · the graph's georeference (and the map pin's proposal), under the site position */
  geoSections?: (host: HTMLElement) => void;
  /** MICRO-P-GEOREF-PER-GRAFO p.4 · the GeoPositionNode's own data, editable
   *  with the card's controls (and the link to the card) */
  geoNodeEditor?: (host: HTMLElement, nodeId: string) => boolean;
  /** MICRO-UI2 (was MICRO-PL00's «Georeferencing» + the tileset's «Frame») ·
   *  the section «Position» of an object with a place in the Space: on top the
   *  system it lives in (inherited from the graph, or its own, «Make own…»),
   *  under it one line on how its FILE is written, opened only when the file is
   *  an exception. False when the node has no place. */
  renderPosition?: (host: HTMLElement, nodeId: string) => boolean;
  onClose: () => void;
  onDeleteNode: (nodeId: string) => void;
  onDeleteEdge: (edge: EmEdge) => void;
  onToggleFold: (groupId: string) => void;
  onEnterGroup: (groupId: string) => void;
  /** create a phase (sub-epoch) inside this epoch */
  onAddPhase: (epochId: string) => void;
  /** toggle this epoch's phases between hidden (one lane) and shown (sub-bands) */
  onTogglePhases: (epochId: string) => void;
  /** whether this epoch's phases are currently shown as lane sub-bands */
  isPhasesVisible: (epochId: string) => boolean;
  /** delete a phase, prompting where to re-home its orphaned units */
  onDeletePhase: (phaseId: string) => void;
  /** delete a top-level epoch (cascades sub-phases, un-attributes its units) */
  onDeleteEpoch: (epochId: string) => void;
  /** move an (empty) epoch's swimlane up (-1) / down (+1), then relayout */
  onReorderEpoch: (epochId: string, dir: -1 | 1) => void;
  onReorderPhase: (phaseId: string, dir: -1 | 1) => void;
  /** attribute a unit to an epoch or one of its phases (retargets has_first_epoch) */
  onAssignEpoch: (nodeId: string, epochId: string) => void;
  /** pin/unpin a node's position (layout engine keeps pinned nodes in place) */
  onTogglePin: (nodeId: string) => void;
  isPinned: (nodeId: string) => boolean;
  /** Query em-bridge /resolve-authority for ranked offline candidates. Optional:
   *  when absent or on any failure the HDT-O authority field is plain free-text. */
  resolveAuthority?: (term: string, facet: string) => Promise<AuthorityCandidate[]>;
  /** Ask the twin register(s) which digital twins exist for a term. Optional:
   *  when absent the panel offers no search at all and a provisional twin can
   *  still be made — the register is a suggestion, never a precondition. */
  searchTwins?: (term: string) => Promise<TwinSearchResult>;
  /** MICRO-PT52 (lab, hdt-panel) · a record of the register opened as an HDT
   *  on its own. Absent (the community build, the function off) = no button;
   *  its words come with it, so no lab text lives in this module. */
  openTwinHdt?: { label: string; title: string; run: (rec: TwinRecord, where: string) => void };
  /** CMD1 · send a 3D command to the connected host (Blender). Absent = the
   *  build has no command channel at all, and the actions are not drawn. */
  onCommand?: (verb: string, target: string) => void;
  /** CMD1 · may commands be sent right now? `null` = yes; a string is the
   *  reason they cannot be, shown in the tooltip of the disabled button. An
   *  action that is offered and then refused is worse than one greyed out. */
  commandsBlocked?: () => string | null;
  /** I6 · «Open with…»: the tools that know this node, off ones with why */
  openWith?: (nodeId: string) => { key: string; label: string; ok: boolean; why?: string; run: () => void }[];
  /** MICRO-PULIZIA p.6 · a command that cannot run here was pressed: say why */
  onBlocked?: (why: string) => void;
  /** X1 · the gesture that lifts the block, when there is one here: since
   *  MICRO-INSPECTOR-SEZIONI the way to the connection panel (`anchor` = the
   *  link pressed) */
  commandsFix?: () => { label: string; title?: string; run: (anchor?: HTMLElement) => void } | null;
  /** MICRO-INSPECTOR-SEZIONI p.3 · the node's start and end as s3Dgraphy's
   *  `Graph.chronology()` computes them (asked of the bridge, `chron-bridge`):
   *  the answer's state and this node's entry. Absent = no rows. */
  chronologyOf?: (nodeId: string) => { status: ChronStatus; entry: ChronEntry | null; stale: boolean };
  /** P4.1b · empty ONE field, through the act that leaves its tombstone. */
  onClearField?: (nodeId: string, field: string) => void;
  /** MICRO-UX2 p.21 · open a document in the Viewer, with its extractors */
  onOpenDocument?: (documentId: string) => void;
  /** DOCUMENTATION · put this asset on the shelf — the study's explicit
   *  SELECTION from what the documentation holds. Absent = the build has no
   *  shelf, and the action is simply not drawn. */
  onAddToShelf?: (nodeId: string) => void;
  /** …and whether it is already there, so the button can say "on the shelf"
   *  instead of adding it twice. */
  isOnShelf?: (nodeId: string) => boolean;
  /** RISORSA-FILE · the files of a resource: shown in the drawing or folded */
  isResourceOpen?: (resId: string) => boolean;
  onToggleResourceFiles?: (resId: string) => void;
  /** …and replacing one of them makes a revision (absent = no bytes to read) */
  onReplaceFile?: (resId: string, fileId: string | null) => void;
  /** dev27 · «controlla» an address of a resource */
  onCheckAddress?: (resId: string, locator: string) => void;
  /** R2 · where this resource's bytes are (the one resolver), with its gestures */
  fileStateLine?: (resId: string) => HTMLElement | null;
  /** MICRO-PT123 · what the node says of a resource: of another site (p.5), cited and
   *  not on this node (p.8), the node's address proposed for an `s3://` (p.7) */
  nodeFileNotes?: (resId: string) => HTMLElement | null;
  /** CAMPAGNA · a tileset resource opened in a Scene window */
  onOpenInScene?: (resId: string) => void;
  /** TRADUZIONI · draw the row of languages under a natural-language text
   *  (the marker of the datamodel decides which; `translation.naturalFields`) */
  renderTextLanguages?: (host: HTMLElement, nodeId: string, field: string) => void;
  /** …and a translation node opens its facing text */
  onOpenFacing?: (translationId: string) => void;
  /** MICRO-SPAZIO-3D-2 · the «Trasformazione» of a 3D object (a model, a unit's
   *  proxy, its shape): the caller draws it into `host`, false when the node has none */
  renderTransform?: (host: HTMLElement, nodeId: string) => boolean;
  /** MICRO-SPAZIO-3D-3 p.11 · a readable name over the technical one (a model
   *  without its level suffix), with its chip */
  readableName?: (nodeId: string) => { label: string; chip?: string | null; technical: string } | null;
  /** MICRO-SPAZIO-3D-3 p.10 · a model's versions: the mode, the version, the use */
  renderVersions?: (host: HTMLElement, nodeId: string) => boolean;
  /** MICRO-RS1 · a gesture of the family (confirm a master, mark for print) was written */
  onFamilyChanged?: () => void;
  /** MICRO-SPAZIO-COMPATTO p.6 · a model in the Space: what is drawn of it now
   *  (version, weight, triangles); false when no Space draws it */
  renderInSpace?: (host: HTMLElement, nodeId: string) => boolean;
  /** p.3 · a tileset drawn in the Space: its controls (Manual / Automatic, more
   *  and less detail, the errors, the levels and the memory) */
  renderTiles?: (host: HTMLElement, nodeId: string) => boolean;
  /** MICRO-PROVA-DEV47 p.4 · the section «Alternativa» of a tileset or a container */
  renderAlternative?: (host: HTMLElement, nodeId: string) => boolean;
  /** MICRO-SPAZIO-3D-3 p.6 · under «Model the proxy»: «Usa una forma abbozzata…» */
  renderSketchUse?: (host: HTMLElement, nodeId: string) => void;
  /** MICRO-PROVA-DEV47 p.5 · a unit's proxy: its file, «Elimina il proxy» */
  renderProxy?: (host: HTMLElement, nodeId: string) => boolean;
  /** MICRO-CRONO-MULTIPLA p.2 · the selection the active node belongs to (with
   *  ⌘/Alt held an edit goes to every selected node that has the field) and the
   *  Log line of such an edit. Absent = edits go to the active node only. */
  selection?: () => string[];
  logMulti?: (msg: string, ids: string[]) => void;
}

/** MICRO-CRONO-MULTIPLA p.2 · a field of the Inspector that can propagate: its
 *  `change` (and ⌘/Alt+Enter) confirms it for the active node or, the key held,
 *  for every selected node that `has` it; the hint goes right after the field. */
function bindMulti(
  scope: MultiScope | null,
  active: string,
  input: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  field: string,
  has: (n: EmNode) => boolean,
  apply: (id: string, value: string) => void,
): void {
  input.dataset.multiField = field;
  const run = (): void => { commitField(scope, active, field, has, (id) => apply(id, input.value)); };
  input.addEventListener("change", run);
  confirmOnMultiEnter(input, run);
  const h = multiHint(scope, has);
  if (h) input.after(h);
}

/** MICRO-PULIZIA p.6 · «Open with…»'s icons, by tool (currentColor, 18 px):
 *  StratiField a recording sheet, Blender its eye-and-orbit, Heriverse a
 *  globe. Their names are tooltips and aria-labels. */
const OPEN_WITH_ICONS: Record<string, string> = {
  stratifield: `<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="2.5" width="11" height="13" rx="1.2"/><path d="M6.5 2.5v-1h5v1M6 7h6M6 9.8h6M6 12.6h3.5"/></svg>`,
  blender: `<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="10.5" cy="10" r="4.6"/><circle cx="10.5" cy="10" r="1.6"/><path d="M6.6 7.2 1.8 3.6M7.2 6.4H3.4M6.3 9.4 2 9.2"/></svg>`,
  heriverse: `<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="9" r="6.5"/><path d="M2.5 9h13M9 2.5c2 2 2.8 4.2 2.8 6.5S11 13.5 9 15.5M9 2.5C7 4.5 6.2 6.7 6.2 9S7 13.5 9 15.5"/></svg>`,
};

/** MICRO-PT82 · the quale of a PropertyNode when it has a closed EM list the
 *  datamodel translates (`rules.translatedValueKeys`), with its keys; null
 *  otherwise (a free value keeps its text field). */
function closedListOf(node: EmNode | null | undefined): { quale: string; keys: string[] } | null {
  if (!node || node.node_type !== "property") return null;
  const term = propertyLabel(node).term;
  if (!term) return null;
  const q = qualiaList().find((x) => x.id === term);
  const keys = q ? translatedValueKeys(q.id, q.values) : null;
  return q && keys ? { quale: q.id, keys } : null;
}

function el(tag: string, cls?: string, text?: string): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** Coerce a stored colour to the #rrggbb an <input type=color> requires, or
 *  null if it isn't a recognisable hex (so the swatch can fall back). */
function toHexColor(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(s))
    return (
      "#" +
      s
        .slice(1)
        .split("")
        .map((c) => c + c)
        .join("")
    ).toLowerCase();
  return null;
}

/** AUDIT1 · the four editorial fields, in the order a reader wants them. */
const EDITORIAL_FIELDS = ["created_by", "created_at", "modified_by", "modified_at",
  "created_auth", "modified_auth"];

/** I3/S5 · identifiers: shown ONLY with Advanced › «Show node UUIDs», and then
 *  behind «Technical details» */
const ID_FIELDS = new Set(["graph_id", "original_id", "original_emid", "emid", "uuid", "node_id"]);
/** I3/S5 · machinery and the drawing inherited from yEd: behind «Technical
 *  details», closed — an archaeologist reads the unit, not its y_pos */
const TECH_FIELDS = new Set(["is_canonical", "y_pos", "x_pos", "shape", "fill_color", "border_style",
  "border_color", "border_width", "symbol", "width", "height", "font_family", "font_size",
  "font_style", "text_color", "label_color", "yed_id", "graphml_id",
  // MICRO-BADGE-PD-CRONOLOGIA · the yEd records the GraphML importer folded into
  // one document (`original_id`, `y_pos`…): the importer's memory, not a datum
  // anybody reads — the instances a reader sees are the view's (`paradata_instances`)
  "instances"]);

/** S5 · how the last hand had entered, as a phrase — never `{"mode":"orcid"}` */
function authPhrase(v: unknown): string {
  const o = (v && typeof v === "object" ? v : { mode: v }) as { mode?: unknown; attested_by?: unknown };
  if (o.mode === "orcid") return t("insp.authOrcid");
  if (o.mode === "node_password") return o.attested_by
    ? t("insp.authNodeBy", { node: String(o.attested_by) }) : t("insp.authNode");
  return o.mode ? String(o.mode) : "";
}

/**
 * AUDIT1 · the last hand on this node — created/modified, by whom and when.
 *
 * READ-ONLY, and deliberately at the bottom: it is a record, not a gate. It is
 * also not `has_author`, which is up in the paradata where interpretive
 * responsibility belongs; this is bookkeeping, taken automatically from the
 * session identity and the clock.
 *
 * A node with no stamps renders NOTHING — no "unknown", no empty rows. Absent
 * means nobody recorded it, and a blank field invites someone to fill it in by
 * hand, which is the one thing an automatic stamp must not become.
 */
function renderEditorialStamps(root: HTMLElement, node: EmNode): void {
  const data = (node.data ?? {}) as Record<string, unknown>;
  const has = EDITORIAL_FIELDS.some((k) => data[k]);
  if (!has) return;

  const when = (v: unknown): string => {
    const d = new Date(String(v));
    return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleString();
  };
  const line = (label: string, byKey: string, atKey: string, authKey: string): HTMLElement | null => {
    const at = data[atKey];
    const by = data[byKey];
    if (!at && !by) return null;
    const how = data[authKey] ? authPhrase(data[authKey]) : "";
    const row = el("div", "insp-stamp-row");
    row.appendChild(el("span", "insp-stamp-label", label));
    row.appendChild(el("span", "insp-stamp-when", at ? when(at) : "—"));
    if (by) {
      const a = document.createElement("a");
      a.className = "insp-stamp-who";
      a.href = `https://orcid.org/${String(by)}`;
      a.target = "_blank";
      a.rel = "noreferrer noopener";
      a.textContent = personWords(by);          // MICRO-PT137 p.8 · the name; the iD in the link and its tooltip
      a.title = a.textContent === String(by) ? t("insp.stampOrcid") : `${String(by)} — ${t("insp.stampOrcid")}`;
      const more = personNote(by);              // MICRO-PT140 p.8 · not verified, no longer in the room
      if (more) { a.title += `\n${more}`; a.dataset.personNote = more; }
      row.appendChild(a);
    }
    if (how) row.appendChild(el("span", "insp-stamp-how", how));
    return row;
  };

  const rows = [
    line(t("insp.stampCreated"), "created_by", "created_at", "created_auth"),
    line(t("insp.stampModified"), "modified_by", "modified_at", "modified_auth"),
  ].filter(Boolean) as HTMLElement[];
  if (!rows.length) return;
  root.appendChild(el("h3", "insp-sect", t("insp.lastHand")));
  const box = el("div", "insp-stamps");
  for (const r of rows) box.appendChild(r);
  root.appendChild(box);
}

/** the time rows on screen, so an answer of the bridge repaints THEM and not
 *  the whole Inspector (a field being typed in keeps its focus) */
const timeBoxes = new Set<{ box: HTMLElement; paint: () => void }>();
/** MICRO-INSPECTOR-SEZIONI p.3 · the chronology answered: the time rows again */
/** the label of a media role of the base vocabulary (em-media-role) in the
 *  active language; a term of the project says its id */
function mediaRoleLabel(id: string): string {
  const r = BASE_ROLES.find((x) => x[0] === id);
  return r ? (getLocale() === "it" ? r[1] : r[2]) : id;
}

export function repaintTimeRows(): void {
  for (const x of [...timeBoxes]) {
    if (!x.box.isConnected) { timeBoxes.delete(x); continue; }
    x.box.textContent = "";
    x.paint();
  }
}

/**
 * MICRO-INSPECTOR-SEZIONI p.3 · the node's TIME among its propagative
 * metadata: start and end as `Graph.chronology()` gives them, each with where
 * it comes from — written on the node, inherited from an epoch (or from the
 * parent of its sub-epoch), or computed from the relations (what the unit
 * contains, a TPQ/TAQ through `is_after`…). Nothing is computed here: the rule,
 * the source and the relation are s3Dgraphy's answer. A click on the
 * provenance goes to the node that gives it.
 */
function renderTimeRows(host: HTMLElement, store: DocumentStore,
                        c: { status: ChronStatus; entry: ChronEntry | null; stale: boolean },
                        onJump: (id: string) => void, selfId: string | null = null): void {
  const name = (id: string | null | undefined): string => (id ? String(store.node(id)?.name || id) : "?");
  const note = (text: string): void => {
    const row = el("div", "insp-prop-row insp-prop-time insp-prop-inherited");
    row.dataset.time = "none";
    row.append(el("span", "insp-prop-rule", t("insp.timeRule")), el("span", "insp-prop-value insp-dim", text));
    host.appendChild(row);
  };
  if (c.status === "idle" || c.status === "loading") { note(t("insp.time.loading")); return; }
  if (c.status === "off") { note(t("insp.time.off")); return; }
  if (c.status === "error") { note(t("insp.time.error")); return; }
  const e = c.entry;
  if (!e || (e.start == null && e.end == null)) { note(t("insp.time.noBound")); return; }
  for (const side of ["start", "end"] as const) {
    const v = side === "start" ? e.start : e.end;
    if (v == null) continue;
    const rule = side === "start" ? e.start_rule : e.end_rule;
    const src = side === "start" ? e.start_source : e.end_source;
    const rel = side === "start" ? e.start_relation : e.end_relation;
    let text: string;
    switch (rule) {
      case "written": text = t("insp.time.written"); break;
      case "epoch": text = t("insp.time.epoch", { epoch: name(src) }); break;
      case "sub_epoch": text = t("insp.time.subEpoch", { epoch: name(src) }); break;
      case "continuity": text = t("insp.time.continuity", { node: name(src) }); break;
      case "successor": text = t("insp.time.successor", { node: name(src) }); break;
      case "event": text = t("insp.time.event", { node: name(src) }); break;   // MICRO-PT144 · s3Dgraphy MICRO-COL7
      case "contained":
        text = t("insp.time.contained", { node: name(e.contained?.source ?? src) })
          + (e.contained?.original ? ` ← ${name(e.contained.original)}` : "");
        break;
      case "tpq": case "taq": {
        text = t("insp.time.bound", { rule: t(`table.rule.${rule}`), rel: rel ?? "", node: name(src) });
        // where the value was born: the limit of an epoch is not an end
        // (MICRO-C-CORREZIONI-ED) — «TAQ · is_after USV101 — limite
        // dell'epoca II A.D.»
        const root = side === "start" ? e.start_root : e.end_root;
        if (root?.rule === "epoch" || root?.rule === "sub_epoch")
          text += ` — ${t("insp.time.rootLimit", { epoch: name(root.source) })}`;
        else if (root?.rule === "written" && root.node !== src)
          text += ` — ${t("insp.time.rootWritten", { node: name(root.node) })}`;
        break;
      }
      default: text = `${rule ?? "?"} · ${name(src)}`;
    }
    const own = rule === "written";
    const row = el("div", `insp-prop-row insp-prop-time${own ? " insp-prop-own" : " insp-prop-inherited"}`);
    row.dataset.time = side;
    row.dataset.rule = String(rule ?? "");
    row.append(el("span", "insp-prop-rule", t(side === "start" ? "insp.timeStart" : "insp.timeEnd")),
               el("span", "insp-prop-value", String(v)));
    const target = rule === "contained" ? (e.contained?.source ?? src) : src;
    const from = target && store.node(target)
      ? el("button", "insp-prop-source insp-link", text) as HTMLButtonElement
      : el("span", "insp-prop-source", text);
    from.title = t("insp.time.title", { rule: rule ?? "?", rel: rel ?? "—", node: name(target) })
      + (c.stale ? ` · ${t("table.chronStale")}` : "");
    if (from instanceof HTMLButtonElement) {
      from.type = "button";
      from.dataset.go = target!;
      from.addEventListener("click", () => onJump(target!));
    }
    row.appendChild(from);
    host.appendChild(row);
    // MICRO-UX1 p.3 (E.D., dev.163 p.01: «qui il contenuto del nodo che spiega
    // + link per andare sul documento») · under a dating, the reading that
    // gives it: the extractor's words, and the document a click away
    const root = side === "start" ? e.start_root : e.end_root;
    const holder = rule === "written" ? selfId
      : (rule === "tpq" || rule === "taq") && root?.rule === "written" ? root.node
      : rule === "contained" ? (e.contained?.original ?? e.contained?.source ?? null) : null;
    const why = holder ? explainerOf(store, holder, side) : null;
    if (why) {
      const ex = el("div", "insp-time-why");
      ex.dataset.timeWhy = why.extractor;
      const xb = el("button", "insp-link insp-time-why-x", why.name) as HTMLButtonElement;
      xb.type = "button";
      xb.title = t("ux.timeWhyX");
      xb.addEventListener("click", () => onJump(why.extractor));
      ex.appendChild(xb);
      if (why.text) ex.appendChild(el("span", "insp-time-why-text", why.text));
      if (why.doc) {
        const db = el("button", "insp-link insp-time-why-doc", `← ${why.docName}`) as HTMLButtonElement;
        db.type = "button";
        db.dataset.go = why.doc;
        db.title = t("ux.timeWhyDoc");
        db.addEventListener("click", () => onJump(why.doc!));
        ex.appendChild(db);
      }
      host.appendChild(ex);
    }
  }
}

/** MICRO-UX1 p.3 · the reading that explains a node's start or end: the
 *  extractor of its `absolute_time_start|end` property (the side's first, else
 *  the other's), its words, and the document it reads */
function explainerOf(store: DocumentStore, nodeId: string, side: "start" | "end"):
    { extractor: string; name: string; text: string; doc: string | null; docName: string } | null {
  const doc = store.doc;
  const props = propertiesOf(doc, nodeId).map((id) => store.node(id)).filter((p): p is EmNode => !!p);
  const kind = (p: EmNode): string => String(((p.data ?? {}) as Record<string, unknown>).property_type ?? p.name ?? "");
  const want = `absolute_time_${side}`;
  const ordered = [...props.filter((p) => kind(p) === want),
    ...props.filter((p) => kind(p).startsWith("absolute_time_") && kind(p) !== want)];
  for (const p of ordered) {
    const x = extractorsOfProperty(doc, p.id)[0];
    if (!x) continue;
    const xn = store.node(x);
    const src = sourceOf(doc, x);
    const dn = src?.kind === "document" ? store.node(src.id) : undefined;
    return { extractor: x, name: String(xn?.name ?? x), text: String(xn?.description ?? "").trim(),
             doc: dn ? dn.id : null, docName: String(dn?.name ?? "") };
  }
  return null;
}

/** MICRO-UX1 p.10 · past this many relations «Connections» starts closed */
export const CONNECTIONS_OPEN_MAX = 20;

/** MICRO-UX1 p.3 · a section drawn by another module, put INSIDE another
 *  section: its heading becomes a sub-heading (the «?» beside it its tooltip) */
function demoteHeadings(sec: HTMLElement): void {
  for (const h of [...sec.querySelectorAll<HTMLElement>("h3.insp-sect")]) {
    const sub = el("div", "insp-subhead");
    const tips: string[] = [];
    for (const g of [...h.querySelectorAll<HTMLElement>(".help-glyph")]) {
      tips.push(g.dataset.helpTip || g.title || g.getAttribute("aria-label") || "");
      g.remove();
    }
    sub.textContent = (h.textContent ?? "").trim();
    if (tips.filter(Boolean).length) sub.title = tips.filter(Boolean).join("\n");
    if (h.dataset.sect) sub.dataset.sub = h.dataset.sect;
    h.replaceWith(sub);
  }
}

/** MICRO-P-GEOREF-PER-GRAFO · the GeoPositionNode's keys the card's controls edit */
const GEO_EDITED = new Set(["epsg", "shift_x", "shift_y", "shift_z", "rotation", "rotation_reference", "datum_operation"]);

/** MICRO-UX2 · the chain's «visualizza» eye (paradata-inspector's VIEW_ICON) */
const EYE_ICON = `<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/></svg>`;

export function renderInspector(
  root: HTMLElement,
  store: DocumentStore,
  nodeId: string | null,
  cb: InspectorCallbacks,
  selEdge: EmEdge | null = null,
): void {
  root.innerHTML = "";
  const node = nodeId ? store.node(nodeId) : undefined;
  if (selEdge && !nodeId) {
    // A connector is selected (no node): show its type + endpoints and a
    // Delete action, mirroring the per-node "Connections" rows.
    const es = edgeStyle(selEdge.edge_type);
    const nodeById = new Map(store.doc.graph.nodes.map((n) => [n.id, n]));
    const showId = getSettings().developer.showNodeIds;
    const nm = (id: string): string =>
      String(nodeById.get(id)?.name || (showId ? id : (nodeById.get(id)?.node_type ?? id)));
    const panel = el("div", "insp-canvas");
    panel.appendChild(el("div", "insp-section-title", t("insp.connector")));
    const head = el("div", "insp-group-title", edgeLabel(selEdge.edge_type ?? "") || es.label);
    // I2 · the relation's colour is a bar beside the words, never the ink of
    // them: dark relation colours fell under AA on the dark theme
    head.style.setProperty("--rel", es.color);
    panel.appendChild(head);
    panel.appendChild(el("label", "insp-field-label", t("insp.edgeFrom")));
    const from = el("button", "insp-link", `→ ${nm(selEdge.source)}`);
    from.addEventListener("click", () => cb.onJump(selEdge.source));
    panel.appendChild(from);
    panel.appendChild(el("label", "insp-field-label", t("insp.edgeTo")));
    const to = el("button", "insp-link", `→ ${nm(selEdge.target)}`);
    to.addEventListener("click", () => cb.onJump(selEdge.target));
    panel.appendChild(to);
    root.appendChild(panel);
    const danger = el("div", "insp-actions");
    const delE = el("button", "insp-btn danger", t("insp.deleteConnector"));
    delE.addEventListener("click", () => cb.onDeleteEdge(selEdge));
    danger.appendChild(delE);
    root.appendChild(danger);
    return;
  }
  if (!nodeId || !node) {
    // NOTHING SELECTED, and that is all this says now. Until the Study window
    // existed, this branch drew the whole per-graph study panel — a panel about
    // the graph, inside a window about nodes, ending with "select a node".
    // The panel moved to `study-panel.ts` and is shown by the Study window;
    // the inspector is the place for nodes again, and an empty one says so.
    root.appendChild(el("div", "insp-empty", t("insp.selectNode")));
    return;
  }
  const doc = store.doc;
  // MICRO-CRONO-MULTIPLA p.2 · where an edit can go with ⌘/Alt held
  const scope: MultiScope | null = cb.selection
    ? { store, active: nodeId, selection: cb.selection().filter((id) => !!store.node(id)), log: cb.logMulti }
    : null;
  /** a button whose click is an edit: the active node, or with the key the selection */
  const multiClick = (b: HTMLElement, field: string, has: (n: EmNode) => boolean, apply: (id: string) => void, hintAfter = true): void => {
    b.dataset.multiField = field;
    b.addEventListener("click", (e) => { commitField(scope, nodeId, field, has, apply, multiKeyOf(e)); });
    const h = hintAfter ? multiHint(scope, has) : null;
    if (h) b.after(h);
  };

  const head = el("div", "insp-head");
  const st = nodeStyle(node.node_type);
  // the genre of a unit, when the datamodel gives it one (1.6.12
  // `stratigraphic_kind`): «US · muraria», «US · di rivestimento», the label
  // from the translations' `stratigraphic_kinds`. The type and its glyph stay
  // the US's.
  const kindOf = stratigraphicKindOf(node);
  // DEV29 B3 · a resource says what it IS by its packaging — «File set», not
  // «resource» (and the name strip says it too)
  const pack = packagingLabel(node);
  const chip = el("span", "insp-chip",
    kindOf ? `${node.node_type} · ${stratigraphicKindLabel(kindOf)}` : pack ?? (isNote(node) ? typeLabel(node.node_type) : node.node_type));
  chip.style.background = st.fill;
  chip.style.color = st.textColor;
  chip.style.borderColor = st.border;
  // MICRO-SERVSF-FINE-ISTANZE p.1 · the chip says the type's name and, on
  // hover, its definition — the datamodel's (1.6.34: SF, RSF «Repositioned
  // Special Find», VSF; 1.6.35: serVSF), in the interface's language
  {
    const lab = typeLabel(node.node_type);
    chip.dataset.typeLabel = lab;
    chip.title = [lab !== node.node_type ? lab : "", typeDescription(node.node_type)].filter(Boolean).join("\n");
  }
  // G9 · the node's glyph, 16 px (frameless under 24), before its type — and
  // for a node whose glyph comes from its data, the name of that glyph
  {
    const g = glyphFor(node.node_type, node.data as Record<string, unknown> | undefined);
    if (g) {
      const ic = el("span", "insp-chip-glyph glyph-inline");
      const th = canvasTheme();
      ic.innerHTML = glyphSvg(g, { ink: th.labelInk, paper: th.canvasBg, dark: activeTheme() === "dark" }, 16);
      chip.prepend(ic);
      const dl = dataGlyphLabel(g.key);
      if (dl && !kindOf && !pack) chip.lastChild!.textContent = `${node.node_type} · ${dl}`;
    }
  }
  // MICRO-PT32 (E.D., 9 Dec 2026, 14:47) · EMBARGO · a type the interface names
  // otherwise than its class says that name, with what it declares: the
  // FunctionalUnitNodeGroup is a «work», «at every level, the declared scale
  // says the level» — «work · building». Only where the lab's texts carry the
  // word (`typeLabel.<class>`); the technical name stays in the chip's title.
  {
    const cls = classOf(node.node_type);
    const word = LAB && cls ? t(`typeLabel.${cls}`, undefined, "") : "";   // MICRO-PT119 · the lab's word (and «no scale») only there
    if (LAB && word) {
      const sc = String(((node.data ?? {}) as Record<string, unknown>).scale ?? "").trim();
      const scale = sc ? t(`fm.scale.${sc}`, undefined, sc) : t("setup.noScale");
      chip.lastChild!.textContent = `${word} · ${scale}`;
      chip.dataset.work = sc || "-";
      chip.title = [node.node_type, chip.title].filter(Boolean).join("\n");
    }
  }
  // MICRO-UX2 p.17 (E.D., dev.163: is_tileset… «proprietà da esporre in apertura
  // e tipo») · a model that IS a tileset says so in its type
  if (["representation_model", "representation_model_doc", "representation_model_sf"].includes(String(node.node_type))
      && ((node.data ?? {}) as Record<string, unknown>).is_tileset === true) {
    chip.appendChild(document.createTextNode(` · ${t("ux2.chipTileset")}`));
    chip.dataset.tileset = "1";
  }
  head.appendChild(chip);
  // MICRO-LG11 · a unit WITHOUT a number says so beside its type: the label is
  // the datamodel's (`node_elements.unnumbered`), its hover the rule — a person
  // assigns the number, nothing invents one
  if (isUnnumbered(node)) {
    const un = el("span", "insp-unnumbered", nodeElementText("unnumbered"));
    un.dataset.unnumbered = "1";
    un.title = t("insp.unnumberedTip");
    head.appendChild(un);
  }
  const close = el("button", "insp-close", "×");
  close.title = t("l.closeEsc");
  close.addEventListener("click", cb.onClose);
  // MICRO-PT138 · the × comes before the name in the DOM and is drawn at the row's
  // end by CSS `order`: Tab from the name goes to the description (AUDIT A2; since
  // MICRO-UX1 it went to the ×, and the name's own commit then lost the focus)
  head.appendChild(close);
  root.appendChild(head);
  // MICRO-PT66 · a CIDOC entity says its class in clear, its family, what the
  // class is (the scope note's first sentence) — and offers its promotion
  {
    const sec = cidocEntitySection(node, nodeId, cb);
    if (sec) root.appendChild(sec);
  }
  // MICRO-PT78 · two hands promoted it to two EM types: a conflict to resolve
  {
    const sec = typeConflictSection(nodeId, cb);
    if (sec) root.appendChild(sec);
  }

  // editable name
  const nameRow = el("div", "insp-name-row");
  const nameInput = document.createElement("input");
  nameInput.className = "insp-name-input";
  nameInput.value = String(node.name || "");
  nameInput.placeholder = isNote(node) ? nodeTitle(node) : node.id;
  // MICRO-PX10 · a unit's name typed with a space at an end: the typo goes
  // (spaces inside stay, by design); said in the Log, not as an error
  nameInput.addEventListener("change", () => {
    let v = nameInput.value;
    if (isStratigraphicType(node.node_type) && v.trim() && v !== v.trim()) {
      v = v.trim();
      nameInput.value = v;
      cb.onNameTrimmed?.(nodeId, v);
    }
    // MICRO-PX11 · a name becomes a file: a separator a file name cannot hold
    // becomes «_» as it is typed (`30395/30389` → `30395_30389`), said in the Log
    if (isStratigraphicType(node.node_type) && /[\\/:*?"<>|]/.test(v)) {
      const was = v;
      v = v.replace(/[\\/:*?"<>|]/g, "_");
      nameInput.value = v;
      cb.onNameCleaned?.(nodeId, was, v);
    }
    store.updateNode(nodeId, { name: v });
  });

  // Colour swatch next to the name: a round colour-picker + a hex field you can
  // paste into. Shown for epochs (always) and any node that already carries a
  // colour (node.data.color — lifted from the s3dgraphy node attributes). Both
  // controls write node.data.color and stay in sync.
  const nodeData = (node.data ?? {}) as Record<string, unknown>;
  const hasColor =
    node.node_type === "EpochNode" || typeof nodeData.color === "string";
  if (hasColor) {
    const stored = typeof nodeData.color === "string" ? nodeData.color : "";
    const swatch = document.createElement("input");
    swatch.type = "color";
    swatch.className = "insp-color-swatch";
    swatch.value = toHexColor(stored) ?? "#cccccc";
    swatch.title = t("l.colourPick");
    const hex = document.createElement("input");
    hex.type = "text";
    hex.className = "insp-color-hex";
    hex.value = stored;
    hex.placeholder = "#RRGGBB";            // ALLOW-TEXT: a notation, the same in every language
    hex.title = t("l.colourHex");
    const hasColour = (n: EmNode): boolean =>
      n.node_type === "EpochNode" || typeof (n.data as Record<string, unknown> | undefined)?.color === "string";
    const apply = (v: string): void => {
      commitField(scope, nodeId, t("multi.f.colour"), hasColour, (id) => {
        const d = { ...((store.node(id)?.data ?? {}) as Record<string, unknown>) };
        const val = v.trim();
        if (val === "") delete d.color;
        else d.color = val;
        store.updateNode(id, { data: d });
      });
    };
    // AUDIT · the picker shows its colour live in the hex field, and WRITES once,
    // when it closes (`change`): on `input` every drag step was a store write and
    // a rebuild of the whole app under the open picker
    swatch.addEventListener("input", () => { hex.value = swatch.value; });
    swatch.addEventListener("change", () => {
      hex.value = swatch.value;
      apply(swatch.value);
    });
    hex.addEventListener("change", () => {
      const nm = toHexColor(hex.value);
      if (nm) swatch.value = nm;
      apply(hex.value);
    });
    nameRow.appendChild(swatch);
    nameRow.appendChild(nameInput);
    nameRow.appendChild(hex);
    hex.dataset.multiField = t("multi.f.colour");
    const ch = multiHint(scope, hasColour);
    head.appendChild(nameRow);
    if (ch) root.appendChild(ch);
  } else {
    nameRow.appendChild(nameInput);
    head.appendChild(nameRow);
  }
  // MICRO-UX1 p.1 (E.D., dev.163 p.01/06: «va nella stessa riga della label») ·
  // the type's chip, the name and the × are ONE row: the chip said its row
  // alone, and the name came a line under it (after the warnings)
  head.classList.add("insp-head-named");
  // MICRO-SPAZIO-3D-3 p.11 · a model: its name without the level suffix, the
  // technical name (the field above) beneath, as for the properties
  const rn = cb.readableName?.(nodeId) ?? null;
  if (rn) {
    const lab = el("div", "insp-prop-label insp-rm-label", rn.label);
    if (rn.chip) lab.appendChild(el("span", "sol-chip", rn.chip));
    lab.appendChild(el("small", "prop-tech", rn.technical));
    root.appendChild(lab);
  }
  // MICRO-BADGE-PD · a property: its readable label over the technical name
  // the field above edits (`rules.propertyLabel`; a free name has none)
  // MICRO-UX2 p.25–31 (E.D., dev.163: «absolute_position / Absolute Position
  // absolute_position / Value», «ridondanza») · the readable label is said ONCE,
  // in the type's chip («property · Absolute Position»); the field is the
  // technical name, written once
  if (node.node_type === "property") {
    const pl = propertyLabel(node);
    if (pl.term && pl.label !== pl.technical) {
      chip.appendChild(document.createTextNode(` · ${pl.label}`));
      chip.dataset.propLabel = pl.label;
      chip.title = [chip.title, t("insp.propLabelTitle", { term: pl.term })].filter(Boolean).join("\n");
    }
  }
  // node UUID is developer-only noise — hidden unless the Developer setting is on
  if (getSettings().developer.showNodeIds)
    root.appendChild(el("div", "insp-id", node.id));

  // editable description — for a PropertyNode the value IS the description (EM
  // convention), so we skip the generic box and show a dedicated "Value" field
  // below instead (avoids two inputs bound to the same field).
  if (node.node_type !== "property") {
    const desc = document.createElement("textarea");
    desc.className = "insp-desc-input";
    desc.rows = 3;
    desc.placeholder = t("insp.descPh");
    desc.value = String(node.description ?? "");
    root.appendChild(desc);
    bindMulti(scope, nodeId, desc, t("multi.f.description"), (n) => n.node_type !== "property",
      (id, v) => store.updateNode(id, { description: v }));
    if (cb.renderTextLanguages && naturalFields(node).includes("description"))
      cb.renderTextLanguages(root, nodeId, "description");
  }
  { const nb = cb.notes?.(nodeId); if (nb) root.appendChild(nb); }   // MICRO-PT145
  // MICRO-UX2 p.07 (E.D., dev.163: DATA name / orcid / surname / verified «Qui?
  // aggiungo altro!») · a person is a CARD, not raw data: given name, surname,
  // ORCID iD (the identity: s3Dgraphy AuthorNode), editable; «verified» is not
  // typed — it is ORCID's answer, said. An AI author: its model and prompt.
  const personKeys = new Set<string>();
  if (node.node_type === "author" || node.node_type === "author_ai") {
    const ai = node.node_type === "author_ai";
    const d0 = (node.data ?? {}) as Record<string, unknown>;
    const h = el("h3", "insp-sect", t(ai ? "ux2.aiSect" : "ux2.personSect"));
    h.dataset.sect = "person";
    root.appendChild(h);
    const card = el("div", "insp-person");
    card.dataset.personCard = nodeId;
    // the importers' fillers are «not said», never a name
    const shown = (k: string): string => {
      const v = d0[k];
      return typeof v === "string" && !/^no(orcid|surname|name)$/i.test(v) ? v : "";
    };
    const field = (key: string, label: string, ph: string, check?: (v: string) => string | null): void => {
      personKeys.add(key);
      const lab = el("label", "insp-field-label", label);
      const inp = document.createElement("input");
      inp.className = "insp-name-input";
      inp.dataset.personField = key;
      inp.value = shown(key);
      inp.placeholder = ph;
      inp.addEventListener("change", () => {
        const v = inp.value.trim();
        const bad = v && check ? check(v) : null;
        inp.classList.toggle("insp-input-bad", !!bad);
        inp.title = bad ?? "";
        if (bad) return;
        if (v === shown(key)) return;              // nothing changed: no write, no undo step
        if (v) store.setField(nodeId, `data.${key}`, v); else store.clearField(nodeId, `data.${key}`);
      });
      card.append(lab, inp);
    };
    if (ai) {
      field("model", t("ux2.aiModel"), "claude-…");
      field("prompt_reference", t("ux2.aiPrompt"), t("ux2.aiPromptPh"));
    } else {
      field("name", t("ux2.givenName"), t("ux2.givenNamePh"));
      field("surname", t("ux2.surname"), t("ux2.surnamePh"));
    }
    field("orcid", t("ux2.orcid"), "0000-0000-0000-0000", (v) => { const pb = orcidProblem(v); return pb ? t("insp.badOrcid", { why: pb }) : null; });
    personKeys.add("verified");
    const ok = d0.verified === true;
    const ver = el("div", `insp-prop-row insp-person-verified${ok ? " ok" : ""}`);
    ver.dataset.verified = String(ok);
    ver.append(el("span", "insp-prop-rule", t("ux2.verified")),
      el("span", "insp-prop-value", t(ok ? "ux2.verifiedYes" : shown("orcid") ? "ux2.verifiedNo" : "ux2.verifiedNone")));
    ver.title = t("ux2.verifiedTip");
    card.appendChild(ver);
    root.appendChild(card);
  }
  // TRADUZIONI · a translation is read and changed in its facing text
  if (node.node_type === TRANSLATION_TYPE && cb.onOpenFacing) {
    const bar = el("div", "insp-actions");
    const b = el("button", "insp-btn", t("issues.facing"));
    b.addEventListener("click", () => cb.onOpenFacing!(nodeId));
    bar.appendChild(b);
    root.appendChild(bar);
  }

  // 1.6.9 · the ELEMENTS OF THE NODE the datamodel declares beside name and
  // description (today `definition`, on StratigraphicNode and so on every
  // stratigraphic subtype). Read, not edited: the value is a CONCEPT of a
  // controlled vocabulary and EMStudio has no concept source to pick it from —
  // a free-text box would write labels without concepts, or invent URIs.
  const shownAbove = new Set<string>(kindOf ? ["stratigraphic_kind"] : []);
  for (const rule of nodeElements(node.node_type)) {
    // MICRO-SERVSF-FINE-ISTANZE p.2 · a BR's type is in its own section,
    // translated and editable
    if (rule.field === "end_reason" && cb.endOfUnit) continue;
    // MICRO-K §B1 · when a representation was made, until when it holds: below, editable
    if (rule.field === "acquired" || rule.field === "valid_until") continue;
    const key = (rule.em_json ?? `data.${rule.field}`).replace(/^data\./, "");
    // MICRO-PT2 · the role of a pattern: a choice of its vocabulary, empty too
    if (rule.field === "pattern_role" && cb.patternRole) {
      const box = cb.patternRole(nodeId);
      if (box) { shownAbove.add(key); root.appendChild(box); }
      continue;
    }
    // MICRO-PT3 · the scale of a pattern: declared here, empty too (until PT3 it
    // was a read-only line, and only when somebody had written it elsewhere)
    if (rule.field === "scale" && cb.patternScale) {
      const box = cb.patternScale(nodeId);
      if (box) { shownAbove.add(key); root.appendChild(box); continue; }
    }
    const raw = ((node.data ?? {}) as Record<string, unknown>)[key];
    if (raw === undefined || raw === null || raw === "") continue;
    // MICRO-B-DOCUMENTI-MEDIA · a set's list of members, the set it draws
    // from, a catalogue's stamp have their own place (the strip, the viewer,
    // the catalogue's line): not a line of text here
    if (typeof raw === "object" || rule.field === "members_from") continue;
    shownAbove.add(key);
    const labelKey = `insp.el.${rule.field}`;
    const title = t(labelKey);
    root.appendChild(el("div", "insp-field-label", title === labelKey ? rule.field : title));
    const row = el("div", "insp-element");
    if (rule.description) row.title = rule.description;
    if (rule.value === "concept") {
      const { concept, label } = conceptParts(raw);
      row.appendChild(el("span", "insp-element-label", label || t("insp.elNoLabel")));
      if (concept) {
        const a = document.createElement("a");
        a.className = "insp-element-concept";
        a.href = concept;
        a.target = "_blank";
        a.rel = "noopener";
        a.textContent = concept;
        row.appendChild(a);
      } else {
        row.appendChild(el("span", "insp-element-note", t("insp.elLabelOnly")));
      }
    } else {
      // the genre reads in the active locale (translations `stratigraphic_kinds`),
      // any other value as the datamodel writes it
      row.appendChild(el("span", "insp-element-label",
        rule.field === "stratigraphic_kind" ? stratigraphicKindLabel(String(raw))
          : rule.field === "media_role" ? mediaRoleLabel(String(raw)) : String(raw)));
    }
    root.appendChild(row);
  }

  // MICRO-K §B1 (node datamodel 1.6.48; the MICRO-A proposal approved by E.D.
  // on 14 Nov 2026) · WHEN a representation was made (`data.acquired`: a year,
  // an ISO date, «2013–2015» a campaign) and UNTIL WHEN it is valid to show the
  // place (`data.valid_until`, empty = still valid). The warning «rilievo con
  // data diversa dal documento» reads `acquired` first.
  // MICRO-UX2 p.12 (E.D., dev.163: «Acquired / Valid until» and the epochs and
  // the time of the container, «fonderli») · the two fields are the first lines
  // of «Time» (assembled below): when it was made, until when it holds, then
  // the epochs and the start and end it lives in
  let acqBox: HTMLElement | null = null;
  if (ACQUIRED_TYPES.has(String(node.node_type))) {
    const d = (node.data ?? {}) as Record<string, unknown>;
    acqBox = el("div", "insp-acquired");
    for (const key of ["acquired", "valid_until"] as const) {
      acqBox.appendChild(el("label", "insp-field-label", t(`insp.el.${key}`)));
      const inp = document.createElement("input");
      inp.className = "insp-name-input";
      inp.dataset.inspAcquired = key;
      inp.value = acquiredText(d[key]);
      inp.placeholder = t(key === "acquired" ? "insp.acquiredPh" : "insp.validUntilPh");
      inp.addEventListener("change", () => {
        const now = ((store.node(nodeId)?.data ?? {}) as Record<string, unknown>)[key];
        if (acquiredText(now) === inp.value.trim()) return; // nothing changed: no write, no undo step
        const v = parseAcquired(inp.value);
        if (v === undefined) { inp.classList.add("insp-invalid"); inp.title = t("insp.acquiredBad"); return; }
        inp.classList.remove("insp-invalid");
        inp.title = "";
        if (v === null) store.clearField(nodeId, `data.${key}`);
        else store.setField(nodeId, `data.${key}`, v);
      });
      acqBox.appendChild(inp);
    }
  }

  // PropertyNode value: the property's measured/asserted value, stored in
  // `description` (uniform with real EM data). For an epoch's absolute_time_*
  // property this mirrors back to the epoch's start_time/end_time, so editing
  // it here updates the Temporal bounds.
  // MICRO-PROPRIETA-PARADATI p.1 · the value is READ where it truly is,
  // `data.value` (s3Dgraphy's PropertyNode.value), the description only when
  // that is empty (`propertyValue`); written in both, as always, and only when
  // the person changes it. It read `description` alone: `construction_technique`
  // of SU020, its value in `data.value`, showed an empty «value…».
  // p.3 · a GEOMETRY's value is its shape, said and reached, never typed.
  if (node.node_type === "property" && isGeometryProperty(node)) {
    root.appendChild(el("label", "insp-field-label", t("insp.value")));
    root.appendChild(geometryValueEl(store, nodeId, cb.onJump));
    renderQualeObject(root, store, node, cb, scope);
  } else if (node.node_type === "property" && closedListOf(node)) {
    // MICRO-PT82 (E.D., 19 Dec 2026, decision 5) · a quale with a CLOSED EM
    // list whose values the datamodel translates (layer_nature): its values in
    // the interface language, never the raw key («Rivestimento», not
    // «coating»); the key is what is written. A source's own word (Derynia's
    // «Preparation - lower layer», its term on data.concept) stays, as written.
    const { quale, keys } = closedListOf(node)!;
    root.appendChild(el("label", "insp-field-label", t("insp.value")));
    const sel = document.createElement("select");
    sel.className = "insp-name-input";
    sel.dataset.propValue = nodeId;
    sel.dataset.closedList = quale;
    const cur = propertyValue(node);
    if (cur && !keys.includes(cur)) {
      const o = new Option(t("insp.valueAsWritten", { value: cur }), cur);
      o.dataset.asWritten = "1";
      sel.appendChild(o);
    } else if (!cur) {
      sel.appendChild(new Option(t("insp.valueNone"), ""));
    }
    for (const k of keys) {
      const o = new Option(qualiaValueLabel(quale, k) ?? k, k);
      o.title = k;
      sel.appendChild(o);
    }
    sel.value = cur;
    sel.title = cur && keys.includes(cur) ? t("insp.valueKeyTitle", { key: cur }) : "";
    root.appendChild(sel);
    // MICRO-PT84 (E.D., 19 Dec 2026, decision 2) · a nature PROPOSED by the
    // genre of the sheet at import carries a sign (s3Dgraphy layer_nature:
    // an extractor from the unit itself, no author): said here quietly, as
    // the study's proposed code. Changing it or confirming it takes the sign
    // away — the property keeps the person's editorial stamp: their choice.
    const settle = (id: string): void => {
      const sign = proposalOf(store.doc, id);
      if (sign) store.deleteNode(sign.extractor);
    };
    const sign = proposalOf(store.doc, nodeId);
    if (sign) {
      sel.classList.add("insp-proposed");
      const row = el("div", "insp-proposal");
      row.dataset.natureProposed = nodeId;
      const kind = stratigraphicKindOf(store.node(sign.unit));
      const tag = el("span", "tag quiet", t("insp.natureProposed", {
        kind: kind ? stratigraphicKindLabel(kind) : t("insp.natureProposedKindNone") }));
      tag.title = t("insp.natureProposedHint");
      row.appendChild(tag);
      const ok = el("button", "insp-btn", t("insp.natureConfirm"));
      ok.dataset.natureConfirm = nodeId;
      ok.title = t("insp.natureConfirmHint");
      ok.addEventListener("click", () => {
        store.batch(() => {
          settle(nodeId);
          const p = store.node(nodeId);
          // the same value, written by this person: the stamp says who chose it
          if (p) store.updateNode(nodeId, { data: { ...((p.data ?? {}) as Record<string, unknown>) } });
        });
      });
      row.appendChild(ok);
      root.appendChild(row);
    }
    cb.valueTerm?.(root, nodeId);
    bindMulti(scope, nodeId, sel, t("multi.f.value"),
      (n) => n.node_type === "property" && closedListOf(n)?.quale === quale,
      (id, v) => {
        if (v && v !== propertyValue(store.node(id)))
          store.batch(() => { store.setPropertyValue(id, v); settle(id); });
      });
    renderQualeObject(root, store, node, cb, scope);
  } else if (node.node_type === "property") {
    const pdata = (node.data ?? {}) as Record<string, unknown>;
    // MICRO-PT144 (s3Dgraphy MICRO-COL10) · a value OR two limits: with a range
    // (or once «Interval» is chosen) the minimum and the maximum take the place
    // of the value, each optional; writing one gives the other up
    const ranged = (rangeOf(node) !== null || hasRangeKey(node)) && !isGeometryProperty(node);
    if (ranged) root.appendChild(rangeFields(store, node));
    const valLabel = el("label", "insp-field-label", t("insp.value"));
    if (!ranged) root.appendChild(valLabel);
    const valIn = document.createElement("input");
    valIn.className = "insp-name-input";
    valIn.dataset.propValue = nodeId;
    valIn.value = propertyValue(node);
    const ptype = String(pdata.property_type ?? "");
    valIn.placeholder =
      ptype.startsWith("absolute_time") ? "e.g. -27  (negative = BCE)" : "value…";
    if (!ranged) root.appendChild(valIn);
    if (!ranged && !isGeometryProperty(node) && !isInterpreted(node)) {
      // «Interval…»: the two fields take the place of the value, here; nothing
      // is written until a limit is
      const toRange = el("button", "insp-btn insp-range-toggle", t("insp.range.use"));
      toRange.dataset.rangeToggle = nodeId;
      toRange.title = t("insp.range.useHint");
      toRange.addEventListener("click", () => {
        const box = rangeFields(store, node);
        valLabel.replaceWith(box);
        valIn.remove();
        toRange.remove();
        box.querySelector<HTMLInputElement>("input")?.focus();
      });
      root.appendChild(toRange);
    }
    cb.valueTerm?.(root, nodeId);
    bindMulti(scope, nodeId, valIn, t("multi.f.value"), (n) => n.node_type === "property" && !isGeometryProperty(n),
      (id, v) => { if (v.trim() !== propertyValue(store.node(id))) store.setPropertyValue(id, v); });
    // MICRO-K §A (E.D., 17 Nov 2026): on the PropertyNode `definition` the
    // value is the definition and the DESCRIPTION its interpretation — shown
    // empty while the two are one; emptied, it goes back to the value
    if (isInterpreted(node)) {
      root.appendChild(el("label", "insp-field-label", t("insp.interpretation")));
      const itp = document.createElement("textarea");
      itp.className = "insp-desc-input";
      itp.rows = 3;
      itp.dataset.propInterpretation = nodeId;
      const val = propertyValue(node);
      const d = String(node.description ?? "").trim();
      itp.value = d && d !== val ? d : "";
      itp.placeholder = t("insp.interpretationNone");
      itp.addEventListener("change", () => {
        const cur = store.node(nodeId);
        if (!cur) return;
        const next = itp.value.trim() || propertyValue(cur);
        if (next === String(cur.description ?? "").trim()) return; // nothing changed
        store.updateNode(nodeId, { description: next });
      });
      root.appendChild(itp);
    }
    // MICRO-PT153 · why this value («1400 — set by the office»): a text of its own, that a new value does not erase
    else if (ownText(node) && !ranged && !isGeometryProperty(node)) {
      root.appendChild(el("label", "insp-field-label", t("insp.reason")));
      const why = document.createElement("textarea");
      why.className = "insp-desc-input";
      why.rows = 3;
      why.dataset.propReason = nodeId;
      why.value = ownText(node);
      why.addEventListener("change", () => {
        const cur = store.node(nodeId);
        if (cur && why.value.trim() !== ownText(cur)) store.updateNode(nodeId, { description: why.value.trim() || propertyValue(cur) });
      });
      root.appendChild(why);
    }
    // the value of a property IS its description in em.json: its languages
    if (cb.renderTextLanguages && naturalFields(node).includes("description"))
      cb.renderTextLanguages(root, nodeId, "description");
    // dev28 · an OBJECT quale (attribution) is compiled here, field by field
    renderQualeObject(root, store, node, cb, scope);
  }

  // DEV30 U3 · «Lock position» moved to the node's menu on the canvas, where
  // the layout is made (`togglePin` in main.ts): in the Inspector it read as a
  // property of the document, where it changed nothing.

  // epoch controls: reorder its swimlane + temporal bounds (start/end).
  // Bounds are EpochNode attributes (CIDOC P82a/P82b); the labels borrow the
  // qualia vocabulary's rationale/example so the meaning is explicit.
  if (node.node_type === "EpochNode") {
    // MICRO-PT57 · shared with the other graphs of the file, or local to this one
    const sc = cb.epochScope?.(nodeId) ?? null;
    if (sc) {
      const row = el("div", "insp-hint", t(sc.shared ? "gm.epochSharedLong" : "gm.epochLocalLong"));
      row.dataset.epochScope = sc.shared ? "shared" : "local";
      if (!sc.shared) {
        const b = el("button", "insp-link", t("gm.promoteMenu"));
        b.dataset.epochShare = nodeId;
        b.addEventListener("click", sc.share);
        row.append(" ", b);
      }
      root.appendChild(row);
    }
    const parentEpoch = store.parentEpoch(nodeId);
    const isPhase = parentEpoch != null;
    if (isPhase) {
      // a phase (sub-epoch) — show its parent, no swimlane reorder
      root.appendChild(el("div", "insp-field-label", t("insp.phaseOf")));
      const row = el("div", "insp-link-row");
      const pb = el(
        "button",
        "insp-link",
        `→ ${store.node(parentEpoch)?.name || parentEpoch}`,
      );
      pb.addEventListener("click", () => cb.onJump(parentEpoch));
      row.appendChild(pb);
      root.appendChild(row);
      // POL1: phases move like epochs. They did not, which made the sub-band
      // stack feel frozen — the only way to change it was to date the phases.
      //
      // Disabled when the phase (or the sibling it would swap with) HAS a date:
      // the band stack is sorted on `start_time`, so the move would be undone
      // immediately. `store.canReorderPhase` owns that rule, so the button and
      // the action cannot disagree about when it is possible.
      const phBar = el("div", "insp-actions");
      const phUp = el("button", "insp-btn", t("insp.moveUp")) as HTMLButtonElement;
      const phDown = el("button", "insp-btn", t("insp.moveDown")) as HTMLButtonElement;
      for (const [b, dir] of [
        [phUp, -1],
        [phDown, 1],
      ] as const) {
        const can = store.canReorderPhase(nodeId, dir);
        b.disabled = !can;
        b.title = can
          ? t(dir < 0 ? "insp.phaseUpTitle" : "insp.phaseDownTitle")
          : store.isDated(nodeId)
            ? t("insp.phaseDated")
            : t("insp.phaseNoSibling");
        b.addEventListener("click", () => cb.onReorderPhase(nodeId, dir));
      }
      phBar.appendChild(phUp);
      phBar.appendChild(phDown);
      root.appendChild(phBar);

      const delBar = el("div", "insp-actions");
      const delPh = el("button", "insp-btn danger", t("insp.deletePhase")) as HTMLButtonElement;
      delPh.title = t("l.removePhase");
      delPh.addEventListener("click", () => cb.onDeletePhase(nodeId));
      delBar.appendChild(delPh);
      root.appendChild(delBar);
    } else {
      // top-level epoch: reorder its swimlane — only allowed while empty (a
      // populated epoch can't move without risking upward-connection errors)
      const empty = store.isEpochEmpty(nodeId);
      const bar = el("div", "insp-actions");
      const up = el("button", "insp-btn", t("insp.moveUp")) as HTMLButtonElement;
      const down = el("button", "insp-btn", t("insp.moveDown")) as HTMLButtonElement;
      for (const [b, dir] of [
        [up, -1],
        [down, 1],
      ] as const) {
        b.disabled = !empty;
        b.title = empty
          ? t(dir < 0 ? "insp.epochUpTitle" : "insp.epochDownTitle")
          : t("insp.epochPopulated");
        b.addEventListener("click", () => cb.onReorderEpoch(nodeId, dir));
      }
      bar.appendChild(up);
      bar.appendChild(down);
      root.appendChild(bar);
      // MICRO-SPAZIO-RITOCCHI-2 p.4 · the two buttons greyed said nothing: the
      // reason is written under them (the tooltip alone is not read)
      if (!empty) root.appendChild(el("div", "insp-hint", t("insp.epochMoveLocked")));
    }

    // MICRO-UX2 p.06 (E.D., dev.163: CHRONOLOGY → TEMPORAL BOUNDS «vanno
    // insieme»; TEMPORAL BOUNDS and TEMPORAL PARADATA «dicono la stessa cosa») ·
    // ONE section «Time», as on every other node: each bound with, right under
    // it, the paradata of that bound (its absolute_time_* property's card, moved
    // here by main.ts's finishInspector), then the chronology's line
    { const h = el("h3", "insp-sect", t("pv.timeSect"));
      h.dataset.sect = "time";
      h.title = t("insp.temporalParadataHelp");
      root.appendChild(h); }
    const qs = qualiaList();
    const mkField = (
      which: "start" | "end",
      key: string,
      qid: string,
    ): void => {
      // MICRO-OUTLINER-UNICO · the datamodel's rationale of the bound beside its
      // label, behind a «?» (it was a paragraph under each field)
      const q = qs.find((x) => x.id === qid);
      const lab = el("label", "insp-field-label", which === "start" ? t("insp.boundStart") : t("insp.boundEnd"));
      if (q?.rationale) lab.append(" ", helpGlyph(q.example ? `${q.rationale} ${t("insp.eg")} ${q.example}` : q.rationale, `bound-${which}`));
      const box = el("div", "insp-epoch-bound");
      box.dataset.epochBound = which;
      box.appendChild(lab);
      const inp = document.createElement("input");
      inp.className = "insp-name-input";
      const cur = ((node as EmNode).data ?? {}) as Record<string, unknown>;
      inp.value = cur[key] != null ? String(cur[key]) : "";
      inp.placeholder = t("insp.boundPlaceholder");
      box.appendChild(inp);
      root.appendChild(box);
      // authoring a bound is what makes its absolute_time_* PropertyNode
      // (F5: in the epoch's group, with has_property) — one undo step
      bindMulti(scope, nodeId, inp, which === "start" ? t("multi.f.epochStart") : t("multi.f.epochEnd"),
        (n) => n.node_type === "EpochNode", (id, v) => store.setEpochBound(id, which, v));
    };
    mkField("start", "start_time", "absolute_time_start");
    mkField("end", "end_time", "absolute_time_end");

    // MICRO-UX2 p.06 · «Temporal paradata» (the two bounds' properties as
    // links «→ absolute_time_start = 1801») is gone: the same properties are
    // the cards under each bound above, with their readings and gestures
    // Phases (sub-epochs): ONLY a top-level epoch manages phases. A phase gets
    // no sub-epochs (E.D.: keep periodisation one level deep for now) — so the
    // whole section (list + "Add phase") is hidden on a phase; "Delete phase"
    // (above) stays.
    if (!isPhase) {
      root.appendChild(el("h3", "insp-sect", t("insp.phases")));
      const phases = store.epochPhases(nodeId);
      for (const ph of phases) {
        const pn = store.node(ph);
        const pd = (pn?.data ?? {}) as Record<string, unknown>;
        const span =
          pd.start_time != null || pd.end_time != null
            ? `  (${pd.start_time ?? "?"}–${pd.end_time ?? "?"})`
            : "";
        const row = el("div", "insp-link-row");
        const b = el("button", "insp-link", `→ ${pn?.name || ph}${span}`);
        b.addEventListener("click", () => cb.onJump(ph));
        row.appendChild(b);
        const col =
          typeof pd.color === "string" && toHexColor(pd.color) ? pd.color : null;
        if (col) {
          const dot = el("span", "insp-phase-dot");
          (dot as HTMLElement).style.background = col as string;
          row.insertBefore(dot, b);
        }
        root.appendChild(row);
      }
      const pbar = el("div", "insp-actions");
      const addPh = el("button", "insp-btn", t("insp.addPhase")) as HTMLButtonElement;
      addPh.title = t("l.addPhase");
      addPh.addEventListener("click", () => cb.onAddPhase(nodeId));
      pbar.appendChild(addPh);
      root.appendChild(pbar);
    }

    // STRUTTURA · the coherence warnings (start/end order, phases within the
    // parent span, …) are no longer a box of their own here: they are rows of
    // `issues()` (rule `chronology`), shown in the inspector's «Avvisi» section
    // at the top — one place that explains, for every kind of warning.

    // Phase bands (view state): its own section at the end. Bands show by
    // DEFAULT; this collapses/expands ALL of THIS epoch's phases at once, and
    // is reachable from the epoch OR any of its phases (always targets the
    // top-level epoch = the lane).
    let topEpoch = nodeId;
    const seenTop = new Set<string>();
    while (store.parentEpoch(topEpoch) && !seenTop.has(topEpoch)) {
      seenTop.add(topEpoch);
      topEpoch = store.parentEpoch(topEpoch)!;
    }
    if (store.epochPhases(topEpoch).length) {
      root.appendChild(el("h3", "insp-sect", t("insp.phaseBands")));
      const shown = cb.isPhasesVisible(topEpoch);
      const tog = el(
        "button",
        "insp-btn",
        shown ? t("insp.hidePhaseBands") : t("insp.showPhaseBands"),
      ) as HTMLButtonElement;
      tog.title = shown
        ? t("insp.hidePhaseBandsTitle")
        : t("insp.showPhaseBandsTitle");
      tog.addEventListener("click", () => cb.onTogglePhases(topEpoch));
      const bar = el("div", "insp-actions");
      bar.appendChild(tog);
      root.appendChild(bar);
    }
  }

  // Phase attribution: for a unit whose epoch has phases, offer to move it to a
  // phase (or back to the epoch itself). Retargets its has_first_epoch. Shown
  // for any node that carries a has_first_epoch (stratigraphic / representation
  // units) whose epoch is phased.
  // MICRO-SOTTOFASI-E-TILESET-TEMPLU · a representation model's epoch is read
  // in both forms (`epoch → has_representation_model → RM`, the canonical one,
  // and the RM's own `has_first_epoch`); a move writes the canonical one
  // MICRO-TESTATE-COERENTI p.10c (E.D., dev.121: «PHASE e EPOCHS dicono la stessa
  // cosa in due modi») · with the section «Epoche» (every epoch, its phases
  // indented, Move here / Extend here too / Remove from here) the old «Fase» goes
  if (node.node_type !== "EpochNode" && !cb.epochMoves) {
    const cur = store.firstEpochOf(nodeId);
    if (cur) {
      const topEpoch = store.parentEpoch(cur) ?? cur;
      const phases = store.epochPhases(topEpoch);
      if (phases.length) {
        const samePhasedEpoch = (n: EmNode): boolean => {
          const f = store.firstEpochOf(n.id);
          return !!f && (store.parentEpoch(f) ?? f) === topEpoch;
        };
        root.appendChild(el("h3", "insp-sect", t("insp.phase")));
        // the marked button is where the node IS: until 7 Nov it was a disabled
        // button, drawn dashed as every button that cannot be pressed, and read
        // as «this phase is off» (E.D. on TempluMare_2013_egm2008)
        const topName = String(store.node(topEpoch)?.name ?? topEpoch);
        const curName = String(store.node(cur)?.name ?? cur);
        root.appendChild(el("p", "insp-hint insp-phase-says", cur === topEpoch
          ? t("insp.phaseNone", { epoch: topName }) : t("insp.phaseIn", { phase: curName, epoch: topName })));
        const oldForm = node.node_type === "representation_model"
          && store.doc.graph.edges.some((e) => e.edge_type === "has_first_epoch" && e.source === nodeId);
        if (oldForm) root.appendChild(el("p", "insp-hint insp-phase-old", t("insp.phaseOldForm")));
        const bar = el("div", "insp-actions");
        const mk = (id: string, label: string): void => {
          const b = el("button", "insp-btn", label) as HTMLButtonElement;
          if (id === cur) {
            b.classList.add("insp-btn-current");
            b.setAttribute("aria-pressed", "true");
            b.textContent = `✓ ${label}`;
            b.title = t("insp.phaseCurrentTitle");
          } else b.title = t("insp.phaseMoveTitle", { phase: label });
          bar.appendChild(b);
          // with ⌘/Alt: every selected node created in this same epoch (its
          // phases are the choices); without, the active node as before
          b.dataset.multiField = t("multi.f.phase");
          b.addEventListener("click", (e) => {
            if (multiKeyOf(e) && (scope?.selection.length ?? 0) > 1)
              commitField(scope, nodeId, t("multi.f.phase"), samePhasedEpoch, (x) => store.setFirstEpoch([x], id), true);
            // where it is already: nothing, unless the old form is to be rewritten
            else if (id !== cur || oldForm) cb.onAssignEpoch(nodeId, id);
          });
        };
        mk(topEpoch, t("insp.phaseNoneBtn", { epoch: topName }));
        for (const ph of phases) mk(ph, store.node(ph)?.name ?? ph);
        root.appendChild(bar);
        const ph = multiHint(scope, samePhasedEpoch);
        if (ph) root.appendChild(ph);
      }
    }
  }

  // group actions
  if (isGroupType(node.node_type)) {
    const bar = el("div", "insp-actions insp-group-acts");
    const fold = el(
      "button",
      "insp-btn",
      store.isFolded(nodeId) ? t("insp.unfoldGroup") : t("insp.foldGroup"),
    ) as HTMLButtonElement;
    fold.addEventListener("click", () => cb.onToggleFold(nodeId));
    bar.appendChild(fold);
    const enter = el("button", "insp-btn", t("insp.enterGroup")) as HTMLButtonElement;
    enter.title = t("l.enterGroup");
    enter.addEventListener("click", () => cb.onEnterGroup(nodeId));
    bar.appendChild(enter);
    root.appendChild(bar);
  }

  // MICRO-GLIFI-OVERLAY-CONTINUITA p.3 · until when the unit lasts.
  // MICRO-UX1 p.3 (E.D., dev.163 p.01: «Continuity, Epochs e Time vanno nello
  // stesso dettaglio "TIME". Il Continuity … è per circoscrivere la "end"») ·
  // no section of its own: a row of «Time», right under the End it bounds
  let contRow: HTMLElement | null = null;
  if (nodeId && cb.continuity) {
    const c = cb.continuity(nodeId);
    if (c) {
      contRow = el("div", "insp-prop-row insp-cont-row");
      contRow.dataset.time = "continuity";
      contRow.appendChild(el("span", "insp-prop-rule", t("cont.sect")));
      // MICRO-PT140 · what closes it is another unit: its words are the way there
      if (c.go) {
        const to = c.go;
        const go = el("button", "insp-prop-value insp-cont-state insp-link", c.state ?? "") as HTMLButtonElement;
        go.type = "button"; go.dataset.go = to;
        go.addEventListener("click", () => cb.onJump(to));
        contRow.appendChild(go);
      } else contRow.appendChild(el("span", "insp-prop-value insp-cont-state", c.state ?? ""));
      const b = el("button", "insp-btn insp-cont-btn", c.label) as HTMLButtonElement;
      b.dataset.cmd = c.cmd;
      b.addEventListener("click", () => c.run(b));
      contRow.appendChild(b);
    }
  }

  if (nodeId && cb.modelKind) {
    const sec = cb.modelKind(nodeId);
    if (sec) root.appendChild(sec);
  }
  // MICRO-UI2 · the section «Time» (start, end: own / inherited) goes after
  // the last of the epochs' sections — one topic, read together.
  // MICRO-UX1 p.3 · …and the epochs are IN it: their section becomes the first
  // sub-heading of «Time» (its moves, its «Clean» unchanged)
  const timeSec = el("div", "insp-timesect");
  let timeAnchor: HTMLElement | null = null;
  let epochsBox: HTMLElement | null = null;
  if (nodeId && cb.epochMoves && node.node_type !== "EpochNode") {
    const sec = cb.epochMoves(nodeId);
    if (sec) {
      demoteHeadings(sec);
      epochsBox = sec;
      // the place of «Time» in the panel: where the epochs were
      timeAnchor = el("div", "insp-time-anchor");
      root.appendChild(timeAnchor);
    }
  }

  if (nodeId && cb.endOfUnit && node.node_type === "BR") {
    const sec = cb.endOfUnit(nodeId);
    if (sec) { if (!timeAnchor) { timeAnchor = el("div", "insp-time-anchor"); root.appendChild(timeAnchor); } root.appendChild(sec); }
  }
  if (nodeId && cb.epochInstances && isStratigraphicType(node.node_type)) {
    const sec = cb.epochInstances(nodeId);
    if (sec) { if (!timeAnchor) { timeAnchor = el("div", "insp-time-anchor"); root.appendChild(timeAnchor); } root.appendChild(sec); }
  }

  // PROPRIETA · a unit's properties into its paradata group, and back.
  // MICRO-INSPECTOR-SEZIONI p.1 · a section of their own: the two verbs are
  // about the unit's paradata group, and drawn without a title they read as
  // part of «Continuity» (E.D., 25 Oct, SU020). The Inspector said nothing else
  // about the group, so the section opens with it: its name (a click enters the
  // drawing at it) and what it holds.
  if (nodeId && cb.propertyGroupActions && isStratigraphicType(node.node_type)) {
    const acts = cb.propertyGroupActions(nodeId);
    const gid = store.paradataGroupOf(nodeId);
    if (acts.length || gid) {
      const panel = el("div", "insp-pdgroup");
      panel.appendChild(el("h3", "insp-sect", t("pg.sect")));
      const line = el("div", "insp-pdgroup-state");
      if (gid) {
        const n = store.doc.graph.edges.filter((e) => e.edge_type === "is_in_paradata_nodegroup" && e.target === gid).length;
        const go = el("button", "insp-link", String(store.node(gid)?.name ?? gid)) as HTMLButtonElement;
        go.type = "button";
        go.dataset.go = gid;
        go.title = t("pg.goTitle");
        go.addEventListener("click", () => cb.onJump(gid));
        line.append(go, document.createTextNode(` · ${t(n === 1 ? "pg.memberOne" : "pg.members", { n: String(n) })}`));
      } else {
        line.textContent = t("pg.none");
      }
      panel.appendChild(line);
      if (acts.length) {
        const bar = el("div", "insp-actions");
        for (const a of acts) {
          const b = el("button", "insp-btn", a.label) as HTMLButtonElement;
          b.dataset.cmd = a.cmd;
          if (a.title) b.title = a.title;
          b.addEventListener("click", () => a.run());
          bar.appendChild(b);
        }
        panel.appendChild(bar);
      }
      root.appendChild(panel);
    }
  }

  // CMD1 · the 3D arm. On a resource: import its mesh and bind it. (On a
  // stratigraphic unit, «Model the proxy in Blender» lives in the «Proxy»
  // section below — MICRO-INSPECTOR-SEZIONI p.1.) The action lives HERE, on the
  // node it is about, because "model the proxy for this unit" is a sentence
  // about a unit — a global button would have to ask which one, which the
  // selection already answered.
  if (nodeId && cb.onCommand && node.node_type === "resource") commandRow(root, "import_geometry");
  function commandRow(host: HTMLElement, verb: "create_proxy_for_unit" | "import_geometry"): void {
    const blocked = cb.commandsBlocked?.() ?? null;
    const bar = el("div", "insp-actions");
    const b = document.createElement("button");
    b.className = "insp-btn" + (blocked ? " insp-btn-off" : "");
    b.textContent = verb === "create_proxy_for_unit" ? t("cmd.modelProxy") : t("cmd.importGeometry");
    b.title = blocked ? blocked : t(verb === "create_proxy_for_unit" ? "cmd.modelProxyHint" : "cmd.hint");
    b.disabled = !!blocked;
    b.dataset.cmd = verb;
    b.setAttribute("aria-disabled", String(!!blocked));
    b.addEventListener("click", () => cb.onCommand!(verb, nodeId!));
    bar.appendChild(b);
    host.appendChild(bar);
    if (verb === "create_proxy_for_unit" && cb.renderSketchUse) cb.renderSketchUse(host, nodeId!);
    // X1/Y3 · a button that cannot be pressed says WHY beside it, in words,
    // and offers the gesture that lifts the block when there is one here: the
    // reason used to live only in the tooltip, and the off button looked on
    // («the click does nothing, no message» — dev.17). MICRO-INSPECTOR-SEZIONI
    // p.1 · the gesture is a short way to where connections are made (the
    // connection panel), not «Connect to Blender» itself: connecting is not a
    // verb of a unit.
    // MICRO-UX1 p.5 (E.D., dev.163 p.03: the paragraph «Not connected to
    // Blender…» → a «Tip») · the reason is a ⚠ beside the button (its popover
    // says it whole, a screen reader hears it), the way out a link after it
    if (blocked) {
      const why = el("div", "insp-blocked insp-blocked-tip");
      const tip = el("button", "help-glyph info-tip warn-tip", "!") as HTMLButtonElement;
      tip.type = "button";
      tip.title = blocked;
      tip.setAttribute("aria-label", blocked);
      tip.dataset.blockedWhy = "1";
      bar.appendChild(tip);
      const fix = cb.commandsFix?.() ?? null;
      if (fix) {
        const go = el("button", "insp-link insp-blocked-fix", fix.label) as HTMLButtonElement;
        go.type = "button";
        if (fix.title) go.title = fix.title;
        go.addEventListener("click", () => fix.run(go));
        why.appendChild(go);
      }
      if (why.childElementCount) host.appendChild(why);
    }
  }

  // I6 · «Open with…» — the same entries as the node's context menu.
  // MICRO-PULIZIA p.6 · ONE ROW OF ICONS: the tool's name, and — for one that
  // cannot be reached from here — why, are the tooltip and what a screen reader
  // says; an unavailable tool is `aria-disabled` (still reached by Tab) and its
  // click says why instead of doing nothing. The sentences under each button
  // (three lines out of every node's Inspector) are gone.
  // MICRO-UX2 p.07 · «Time» stays before «Open with…» on a node with no epochs
  // to anchor it (a person: Person, then Birth / Death)
  if (!timeAnchor) { timeAnchor = el("div", "insp-time-anchor"); root.appendChild(timeAnchor); }
  const tools = nodeId && cb.openWith ? cb.openWith(nodeId) : [];
  if (tools.length) {
    root.appendChild(el("h3", "insp-sect", t("openWith.head")));
    const box = el("div", "insp-openwith");
    box.setAttribute("role", "group");
    box.setAttribute("aria-label", t("openWith.head"));
    for (const x of tools) {
      const b = el("button", "insp-openwith-btn" + (x.ok ? "" : " off")) as HTMLButtonElement;
      b.type = "button";
      b.dataset.openwith = x.key;
      b.innerHTML = OPEN_WITH_ICONS[x.key] ?? "";
      if (!b.innerHTML) b.textContent = x.label;
      const tip = x.ok ? x.label : `${x.label} — ${x.why ?? ""}`;
      b.title = tip;
      b.setAttribute("aria-label", tip);
      if (!x.ok) b.setAttribute("aria-disabled", "true");
      b.addEventListener("click", () => (x.ok ? x.run() : cb.onBlocked?.(x.why ?? x.label)));
      box.appendChild(b);
    }
    root.appendChild(box);
  }

  // ── DTC · the rights of THIS resource (licence / embargo / author) ─────────
  //
  // On a resource, because a resource is the thing that has bytes behind it and
  // the bytes are what somebody downloads. StratiGraph Server reads exactly these three
  // statements before serving an asset: while an embargo runs the file is for
  // the people working on the study, and the licence travels with it.
  //
  // Apposing and removing, deliberately — not a provenance editor. The full DTC
  // chain (who acquired what with which instrument) is a different surface; this
  // is the sentence somebody needs to say the day they upload a photograph.
  //
  // …e vale anche per un LOTTO (`dtc_acquisition`): è lo stesso atto, detto una
  // volta sopra N file. Il lettore (`s3dgraphy.rights`) risale la catena, quindi
  // ogni membro legge la licenza del lotto senza averne una copia. Senza questo
  // ramo la dichiarazione per lotto esisteva solo nel pannello di ingestione, e
  // un lotto già creato non era più modificabile da nessuna parte.
  let rightsPanel: HTMLElement | null = null;
  if (nodeId && (node.node_type === "resource"
                 || node.node_type === "dtc_acquisition")) {
    const isLot = node.node_type === "dtc_acquisition";
    const rights = store.readNodeRights(nodeId);
    const panel = el("div", "insp-canvas");
    rightsPanel = panel;
    panel.appendChild(el("h3", "insp-sect",
      isLot ? t("insp.lotRights") : t("insp.resourceRights")));
    panel.appendChild(el("div", "insp-hint",
      isLot ? t("insp.lotRightsHint") : t("insp.resourceRightsHint")));

    // MICRO-CRONO-MULTIPLA p.2 · the rights go, with ⌘/Alt, to every selected
    // resource and lot (the nodes that have this panel)
    const hasRights = (n: EmNode): boolean => n.node_type === "resource" || n.node_type === "dtc_acquisition";
    const field = (
      label: string, value: string, placeholder: string,
      commit: (id: string, v: string) => void, kind = "text",
    ): HTMLInputElement => {
      panel.appendChild(el("label", "insp-field-label", label));
      const input = document.createElement("input");
      input.className = "insp-name-input";
      input.type = kind;
      input.value = value;
      input.placeholder = placeholder;
      panel.appendChild(input);
      bindMulti(scope, nodeId, input, label, hasRights, commit);
      return input;
    };

    // DEV29 B3 · the proposal is the GRAPH's licence when it declares one
    // (San Pietro: CC-BY-ND, and the button said «Apply CC-BY-SA-4.0»); the
    // default only when the graph says nothing
    const graphLicence = store.readGraphScope().license.trim();
    const proposed = graphLicence || "CC-BY-SA-4.0";
    field(t("insp.licence"), rights.license, proposed,
          (id, v) => store.setNodeRights(id, { license: v }));
    if (!rights.license) {
      const suggest = el("button", "insp-btn",
                         graphLicence ? t("insp.applyGraphLicence", { lic: proposed })
                                      : t("insp.applyDefaultLicence")) as HTMLButtonElement;
      suggest.dataset.action = "apply-licence";
      suggest.dataset.licence = proposed;
      suggest.title = graphLicence ? t("insp.applyGraphLicenceTitle") : t("insp.applyDefaultLicenceTitle");
      panel.appendChild(suggest);
      multiClick(suggest, t("insp.licence"), hasRights, (id) => store.setNodeRights(id, { license: proposed }));
    }

    const embargo = field(t("insp.embargoUntil"), rights.embargo, "2027-01-01",
                          (id, v) => store.setNodeRights(id, { embargo: v }),
                          "date");
    field(t("insp.embargoReason"), rights.reason, t("insp.embargoReasonEg"),
          (id, v) => store.setNodeRights(id, { reason: v, embargo: embargo.value }));

    // ── AUTORE ≠ ATTRIBUTORE ───────────────────────────────────────────────
    //
    // L'autore è chi HA FATTO il dato: può essere qualcun altro, può essere
    // assente, può essere morto. L'attributore è chi lo DICHIARA, adesso, ed è
    // chi sta alla tastiera. Un campo solo non saprebbe dire «questa foto è di
    // Bruno, e lo affermo io» — che è la frase normale per tutto ciò che si
    // cataloga dopo. Protocollo: `s3Dgraphy/docs/asset-dtc-protocol.md`.
    const me = signingIdentity();
    panel.appendChild(el("label", "insp-field-label", t("insp.author")));
    const authorName = document.createElement("input");
    authorName.className = "insp-name-input";
    authorName.value = rights.author;
    authorName.placeholder = t("insp.authorPlaceholder");
    const authorOrcid = document.createElement("input");
    authorOrcid.className = "insp-name-input";
    authorOrcid.value = rights.orcid;
    authorOrcid.placeholder = "0000-0000-0000-0000";
    const commitAuthor = (): void => {
      const iD = authorOrcid.value.trim();
      const problem = iD ? orcidProblem(iD) : null;
      if (problem) {
        // Said, not swallowed: an iD with a typo is not an identity, and
        // writing it anyway would put a person in the graph who does not exist.
        authorOrcid.title = t("insp.badOrcid", { why: problem });
        authorOrcid.classList.add("insp-input-bad");
        return;
      }
      authorOrcid.classList.remove("insp-input-bad");
      commitField(scope, nodeId, t("insp.author"), hasRights, (id) => store.setNodeRights(id, {
        author: authorName.value.trim() || iD,
        orcid: iD,
      }));
    };
    authorName.addEventListener("change", commitAuthor);
    authorOrcid.addEventListener("change", commitAuthor);
    confirmOnMultiEnter(authorName, commitAuthor);
    confirmOnMultiEnter(authorOrcid, commitAuthor);
    authorName.dataset.multiField = authorOrcid.dataset.multiField = t("insp.author");
    panel.appendChild(authorName);
    panel.appendChild(authorOrcid);
    { const h = multiHint(scope, hasRights); if (h) panel.appendChild(h); }
    panel.appendChild(el("div", "insp-hint", t("insp.authorOrcidHint")));

    // …e la firma dell'atto, in chiaro
    if (rights.attributedBy || rights.attributedAt) {
      const when = rights.attributedAt
        ? new Date(rights.attributedAt).toLocaleString()
        : "";
      panel.appendChild(el("div", "insp-hint",
        when
          ? t("insp.attributedByOn", { who: rights.attributedBy || "?", when })
          : t("insp.attributedBy", { who: rights.attributedBy || "?" })));
    }

    const actions = el("div", "insp-actions");
    // THE SHELF IS A SELECTION. The documentation holds everything the study
    // ingested; the shelf is the handful you are working from, and it travels
    // with the em.json. Putting an asset on it is therefore a CHOICE somebody
    // makes here, not a side effect of having ingested the file.
    if (!isLot && cb.onAddToShelf) {
      const already = cb.isOnShelf?.(nodeId) ?? false;
      const shelve = el("button", "insp-btn",
                        already ? t("insp.onShelf") : t("insp.addToShelf"),
                       ) as HTMLButtonElement;
      shelve.disabled = already;
      shelve.title = already ? t("insp.onShelfTitle") : t("insp.addToShelfTitle");
      shelve.addEventListener("click", () => cb.onAddToShelf!(nodeId));
      actions.appendChild(shelve);
    }
    const claim = el("button", "insp-btn",
                     t("insp.iAmTheAuthor")) as HTMLButtonElement;
    claim.disabled = !me;
    claim.title = me ? t("insp.iAmTheAuthorTitle", { orcid: me.orcid })
                     : t("insp.noIdentity");
    if (me) multiClick(claim, t("insp.author"), hasRights, (id) => store.setNodeRights(id, {
      author: composeName(me.name, me.surname) || me.orcid,
      orcid: me.orcid,
    }), false);
    actions.appendChild(claim);
    if (rights.author || rights.license || rights.embargo) {
      const clear = el("button", "insp-btn",
                        t("insp.clearRights")) as HTMLButtonElement;
      clear.title = t("insp.clearRightsTitle");
      multiClick(clear, t("insp.clearRights"), hasRights,
        (id) => store.setNodeRights(id, { author: "", license: "", embargo: "" }), false);
      actions.appendChild(clear);
    }
    panel.appendChild(actions);
    root.appendChild(panel);
  }

  // ── USATA DA… · dove questo asset è in uso, e da cosa è stato fatto ────────
  //
  // La domanda da farsi PRIMA di sostituire un file: una foto citata da tre
  // unità e da un capitolo non è una foto che si scambia in silenzio. Vive qui,
  // nell'ispettore della risorsa, e non in una seconda scheda «uso»: è una
  // proprietà di questo oggetto, non un'altra vista dello studio.
  //
  // I diritti (licenza/embargo/autore) sono ESCLUSI dall'elenco — sono attaccati
  // al file, non sono usi del file, e stanno già nel riquadro qui sopra. La
  // catena DTC (chi l'ha prodotto, chi l'ha consumato) è invece mostrata, perché
  // è la risposta all'altra metà della domanda: da dove viene.
  if (nodeId && node.node_type === "resource") {
    const usages = resourceUsages(store, nodeId).filter((u) => u.role !== "rights");
    const chain = derivationChain(store, nodeId);
    if (usages.length || chain.madeBy.length || chain.usedBy.length) {
      const panel = el("div", "insp-canvas");
      panel.appendChild(el("h3", "insp-sect", t("insp.usedBy")));

      if (chain.madeBy.length) {
        panel.appendChild(el("div", "insp-hint", t("insp.producedBy")));
        for (const event of chain.madeBy) {
          // DEV29 B2 · the act by its technique, not «derivation of …»
          const evNode = store.node(event.id);
          const evName = (evNode && processLabel(evNode)) || event.name;
          const b = el("button", "insp-btn",
            `${event.tool ? `${evName} · ${event.tool}` : evName}`) as HTMLButtonElement;
          b.title = event.type === "dtc_acquisition"
            ? t("insp.theAcquisition") : t("insp.theDtcEvent");
          b.addEventListener("click", () => cb.onJump(event.id));
          panel.appendChild(b);
        }
      }

      const cited = usages.filter((u) => u.role === "reference" || u.role === "annotation");
      if (cited.length) {
        panel.appendChild(el("div", "insp-hint",
          t(cited.length === 1 ? "insp.citedByOne" : "insp.citedBy", { n: String(cited.length) })));
        for (const use of cited) {
          const b = el("button", "insp-btn",
            `${use.name} — ${use.edgeType}`) as HTMLButtonElement;
          b.addEventListener("click", () => cb.onJump(use.id));
          panel.appendChild(b);
        }
      } else {
        panel.appendChild(el("div", "insp-hint", t("insp.nobodyCitesIt")));
      }

      if (chain.usedBy.length) {
        panel.appendChild(el("div", "insp-hint", t("insp.usedAsInputBy")));
        for (const event of chain.usedBy) {
          const b = el("button", "insp-btn",
            `${event.tool ? `${event.name} · ${event.tool}` : event.name}`) as HTMLButtonElement;
          b.addEventListener("click", () => cb.onJump(event.id));
          panel.appendChild(b);
        }
      }
      root.appendChild(panel);
    }
  }

  // ── MICRO-UI2 · «Position»: the system it lives in, and how its file is written ──
  // (it joins MICRO-PL00's «Georeferencing» and the tileset's «Frame», which
  // said the same `data.frame` twice; the georeference's row of «Own /
  // inherited» is its first line now)
  // MICRO-UX2 p.29 (E.D., dev.163, POSITION on a geometry property: «non ha
  // senso: è la shape che ha position») · a property has no place: its shape
  // has (the link in its value), and the shape's Inspector says where
  if (nodeId && cb.renderPosition && node.node_type !== "property") {
    const panel = el("div", "insp-canvas insp-position");
    const body = el("div");
    panel.appendChild(body);
    if (cb.renderPosition(body, nodeId)) root.appendChild(panel);
  }

  // ── MICRO-SPAZIO-3D-2 · the transform of a 3D object, in the data ─────────
  let transformShown = false;
  if (nodeId && cb.renderTransform) {
    const panel = el("div", "insp-canvas insp-xf");
    panel.appendChild(el("h3", "insp-sect", t("xf.title")));
    const body = el("div");
    panel.appendChild(body);
    if (cb.renderTransform(body, nodeId)) { root.appendChild(panel); transformShown = true; }
  }

  // ── MICRO-PROVA-DEV47 p.5 · the unit's proxy, deletable ──
  // MICRO-INSPECTOR-SEZIONI p.1 · …and made: «Model the proxy in Blender» is a
  // verb on the proxy, so it is drawn here, under the proxy it would make (it
  // sat above, between «Continuity» and «Open with…»)
  // MICRO-PT146 · an event has no proxy: its shape is its simulation, a section of its own
  if (nodeId && node.node_type !== "SE" && (cb.renderProxy || cb.onCommand)) {
    const panel = el("div", "insp-canvas insp-proxy");
    panel.appendChild(el("h3", "insp-sect", t("px.title")));
    const body = el("div");
    panel.appendChild(body);
    const has = cb.renderProxy?.(body, nodeId) ?? false;
    const unit = isStratigraphicType(node.node_type);
    if (unit && cb.onCommand) {
      if (!has) body.appendChild(el("div", "insp-hint", t("px.noneYet")));
      commandRow(body, "create_proxy_for_unit");
    }
    if (has || (unit && cb.onCommand)) root.appendChild(panel);
  }

  // ── MICRO-SPAZIO-COMPATTO p.6 · a model in the Space: what is drawn of it ──
  // MICRO-UI2 · ONE section «In the Space»: a model's line (level · weight ·
  // triangles), or a tileset's controls — its one quality command and its
  // status line (it was «In the Space: Tileset» and then «Tileset» under it)
  if (nodeId && (cb.renderInSpace || cb.renderTiles)) {
    const panel = el("div", "insp-canvas insp-inspace");
    const h = el("h3", "insp-sect", t("insp.inSpace"));
    h.dataset.sect = "inspace";
    panel.appendChild(h);
    const body = el("div");
    panel.appendChild(body);
    const tiles = cb.renderTiles?.(body, nodeId) ?? false;
    if (tiles) panel.classList.add("insp-tiles");
    if (tiles || cb.renderInSpace?.(body, nodeId)) root.appendChild(panel);
  }
  // ── MICRO-SPAZIO-3D-3 p.10 · a model's versions, the same selector as the Space's ──
  // MICRO-RS1 (E.D., 4 Dec 2026) · …headed by the FAMILY read from the
  // resource: master (confirmed / proposed / absent), distributions, the
  // alternatives (tilesets), a container's tiles — shown with or without a Space
  if (nodeId) {
    const panel = el("div", "insp-canvas insp-ver");
    const h = el("h3", "insp-sect", t("ver.title"));
    h.dataset.sect = "versions";
    h.append(" ", helpGlyph(t("rs1.help"), "versions-family"));
    panel.appendChild(h);
    const fam = el("div");
    const famShown = renderFamily(fam, store, nodeId, cb.onJump, () => cb.onFamilyChanged?.());
    if (famShown) panel.appendChild(fam);
    const body = el("div");
    panel.appendChild(body);
    const verShown = cb.renderVersions ? cb.renderVersions(body, nodeId) : false;
    if (famShown || verShown) root.appendChild(panel);
  }
  // ── MICRO-PROVA-DEV47 p.4 · «Alternativa»: always there on a tileset, and on a container ──
  if (nodeId && cb.renderAlternative) {
    const panel = el("div", "insp-canvas insp-alt");
    panel.appendChild(el("h3", "insp-sect", t("alt.title")));
    const body = el("div");
    panel.appendChild(body);
    if (cb.renderAlternative(body, nodeId)) root.appendChild(panel);
  }

  // ── RISORSA-FILE · the files, the resources of a file, the revisions ─────
  if (nodeId && (node.node_type === "resource" || node.node_type === "resource_file")) {
    const panel = renderResourcePanel(store, nodeId, {
      onJump: cb.onJump,
      isOpen: (id) => cb.isResourceOpen?.(id) ?? false,
      onToggleFiles: (id) => cb.onToggleResourceFiles?.(id),
      onReplaceFile: cb.onReplaceFile,
      onOpenInScene: cb.onOpenInScene,
      onCheckAddress: cb.onCheckAddress,
    });
    if (panel) root.appendChild(panel);
    const where = cb.fileStateLine?.(nodeId);
    if (where) root.appendChild(where);
    const notes = cb.nodeFileNotes?.(nodeId);
    if (notes) root.appendChild(notes);
  }

  // ── il LOTTO · un'acquisizione, con i suoi membri ─────────────────────────
  //
  // Il nodo seriale visto dall'ispettore: quanti file ha portato dentro, e la
  // via per entrarci. I diritti del lotto si dichiarano nel riquadro DTC come
  // per una risorsa (l'atto è lo stesso), e ogni membro li EREDITA leggendo la
  // catena — non ne ha una copia.
  if (nodeId && node.node_type === "dtc_acquisition") {
    const members = acquisitionMembers(store, nodeId);
    const panel = el("div", "insp-canvas");
    panel.appendChild(el("h3", "insp-sect", t("insp.acquisitionLot")));
    panel.appendChild(el("div", "insp-hint",
      t("insp.acquisitionLotHint", { n: String(members.length) })));
    for (const member of members.slice(0, 12)) {
      const m = store.node(member);
      const b = el("button", "insp-btn", m?.name ?? member) as HTMLButtonElement;
      b.addEventListener("click", () => cb.onJump(member));
      panel.appendChild(b);
    }
    if (members.length > 12) {
      panel.appendChild(el("div", "insp-hint",
        t("insp.andMore", { n: String(members.length - 12) })));
    }
    root.appendChild(panel);
  }

  // MICRO-A-PROPRIO-EREDITATO (E.D., 14 Nov 2026) · for EVERY node: start,
  // end, author, licence, embargo — own in plain ink, inherited in orange with
  // «da <nodo>» (s3Dgraphy's rules, `provenance.ts`). It replaces the funnel's
  // rows (FUNNEL1), which read another chain (activity tier, PDG members).
  //
  // MICRO-UI2 (E.D., 1 Dec 2026) · own / inherited is a mark on each value, not
  // a section: start and end go to «Time» (after the epochs), author, licence
  // and embargo to «Rights» (a resource's DTC section when it has one), the
  // georeference to «Position» (above). Each row keeps its mark.
  const timeHead = (): void => {
    if (timeSec.querySelector("h3[data-sect=time]")) return;
    const h = el("h3", "insp-sect", t("pv.timeSect"));
    h.dataset.sect = "time";
    h.title = t("pv.help");
    timeSec.prepend(h);
  };
  if (acqBox) { timeHead(); timeSec.appendChild(acqBox); }
  if (epochsBox) { timeHead(); timeSec.appendChild(epochsBox); }
  if (nodeId && node.node_type !== "EpochNode" && !isNote(node)) {   // MICRO-PT145 · a note has no time and no rights of its own
    const time = provenanceRows(store, nodeId, "time", cb.onJump);
    if (time) {
      timeHead();
      if (epochsBox) timeSec.appendChild(el("div", "insp-subhead", t("ux.timeBounds")));
      timeSec.appendChild(time);
      if (contRow) time.appendChild(contRow);
    }
    if (contRow && !contRow.isConnected) { timeHead(); timeSec.appendChild(contRow); }
    // MICRO-PT144 · what the unit is in a year (s3Dgraphy `unit_state`): «in
    // corso: <SE>» while the event that closes it, or produces it, goes on
    const yr = cb.unitInYear?.(nodeId);
    if (yr) { timeHead(); (contRow?.parentElement ?? timeSec).appendChild(yr); }
    const rights = provenanceRows(store, nodeId, "rights", cb.onJump);
    if (rights && rightsPanel) {
      // the DTC fields are the resource's own act; the rows say what it reads now
      const cap = el("div", "insp-subhead", t("pv.rightsNow"));
      cap.title = t("pv.help");
      const hint = rightsPanel.querySelector(":scope > .insp-hint");
      (hint ?? rightsPanel.querySelector("h3"))!.after(cap, rights);
    } else if (rights) {
      const sec = el("div", "insp-rightssect");
      const h = el("h3", "insp-sect", t("pv.rightsSect"));
      h.dataset.sect = "rights";
      h.title = t("pv.help");
      sec.append(h, rights);
      root.appendChild(sec);
    }
  }
  // the CHRONOLOGY of a unit (TPQ / TAQ through its relations, the bridge's
  // answer): in «Time» too, under its own line
  if (nodeId && isStratigraphicType(node.node_type)) {
    const chron = cb.chronologyOf?.(nodeId) ?? null;
    if (chron) {
      timeHead();
      timeSec.appendChild(el("div", "insp-subhead", t("pv.chronSect")));
      const details = el("div", "insp-propagative");
      const box = el("div", "insp-time");
      box.dataset.node = nodeId;
      details.appendChild(box);
      renderTimeRows(box, store, chron, cb.onJump, nodeId);
      const get = cb.chronologyOf!;
      timeBoxes.add({ box, paint: () => renderTimeRows(box, store, get(nodeId), cb.onJump, nodeId) });
      timeSec.appendChild(details);
    }
  }
  if (timeSec.firstChild) {
    if (timeAnchor?.parentElement === root) timeAnchor.replaceWith(timeSec);
    else root.appendChild(timeSec);
  } else timeAnchor?.remove();

  // MICRO-LG6 (E.D., 22 Nov 2026) · «Obliterazione» (was «Visibilità», LG5):
  // normally ONE quiet line «+ Annota un'obliterazione…»; the diary of a unit
  // (own, inherited from a container — s3Dgraphy's, through the bridge) only
  // when something is said; on a container the windows declared there, which
  // its members inherit. EM core: not embargoed.
  if (nodeId) renderObliteration(root, store, nodeId, cb.onJump);
  // MICRO-LG12 (E.D., 23 Nov 2026) · the PROXY NOT DRAWN YET: for a unit
  // without a proxy ONE quiet line «Proxy non ancora disegnato» (its state,
  // placeholder and candidate sources when said, the form and the scoutings);
  // a unit with its proxy: nothing. EM core: not embargoed.
  if (nodeId) renderProxyStatus(root, store, nodeId, cb.onJump);

  // MICRO-P-GEOREF-PER-GRAFO p.4 · a GeoPositionNode: its data are the card's fields, edited here
  const geoEdited = node.node_type === "geo_position" && !!nodeId && !!cb.geoNodeEditor?.(root, nodeId);
  // extra data fields (read-only)
  const data = (node as EmNode).data;
  // MICRO-UX1 p.6 (E.D., dev.163 p.17: is_publishable, is_tileset, path, url
  // «sembrano proprietà da esporre») · the fields that ARE properties of the
  // object, said in a section of their own with their words — not raw keys
  const asFields = new Set<string>();
  if (data && !["resource", "resource_file", "document"].includes(String(node.node_type))) {
    const d = data as Record<string, unknown>;
    const rows: HTMLElement[] = [];
    const say = (key: string, label: string, value: string, mono = false): void => {
      const r = el("div", "insp-prop-row insp-file-row");
      r.dataset.fileField = key;
      r.append(el("span", "insp-prop-rule", label), el("span", `insp-prop-value${mono ? " insp-mono" : ""}`, value));
      rows.push(r);
      asFields.add(key);
    };
    const url = typeof d.url === "string" ? d.url : "";
    const tpath = typeof d.tileset_path === "string" ? d.tileset_path : "";
    const path = typeof d.path === "string" ? d.path : "";
    if (url) say("url", t("ux.f.url"), url, true);
    if (tpath) { if (tpath !== url) say("tileset_path", t("ux.f.tileset"), tpath, true); else asFields.add("tileset_path"); }
    // MICRO-RS1 (E.D., 4 Dec 2026) · an RM has no address of its own: the
    // address shown is its resource's, said as such, the name a jump to it
    if (!url && !tpath && ["representation_model", "representation_model_doc", "representation_model_sf", "RepresentationModelNodeGroup"].includes(String(node.node_type))) {
      for (const e of store.liveEdges()) {
        if (e.source !== nodeId || e.edge_type !== "has_linked_resource") continue;
        const r = store.node(e.target);
        const ru = typeof r?.data?.url === "string" ? r.data.url as string : "";
        if (r?.node_type !== "resource" || !ru) continue;
        say(`resource:${r.id}`, t("rs1.addrOf", { name: String(r.name || r.id) }), ru, true);
        const row = rows[rows.length - 1];
        row.dataset.rs1Address = r.id;
        row.title = t("rs1.addrTip");
        row.style.cursor = "pointer";
        row.addEventListener("click", () => cb.onJump(r.id));
      }
    }
    if (path && path !== url) say("path", t("ux.f.path"), path, true);
    if (typeof d.is_tileset === "boolean") say("is_tileset", t("ux.f.kind"), t(d.is_tileset ? "ux.f.isTileset" : "ux.f.notTileset"));
    if (typeof d.is_publishable === "boolean") {
      const r = el("label", "insp-prop-row insp-file-row insp-file-check");
      r.dataset.fileField = "is_publishable";
      const cbx = document.createElement("input");
      cbx.type = "checkbox";
      cbx.checked = d.is_publishable;
      cbx.dataset.field = "data.is_publishable";
      cbx.addEventListener("change", () => store.setField(nodeId, "data.is_publishable", cbx.checked));
      r.title = t("ux.f.publishableTitle");
      r.append(el("span", "insp-prop-rule", t("ux.f.publishable")), cbx);
      rows.push(r);
      asFields.add("is_publishable");
    }
    if (rows.length) {
      const h = el("h3", "insp-sect", t("ux.fileSect"));
      h.dataset.sect = "file";
      root.appendChild(h);
      const box = el("div", "insp-file");
      box.append(...rows);
      root.appendChild(box);
    }
  }
  if (data && Object.keys(data).length) {
    const dl = el("dl", "insp-data");
    const tech = el("dl", "insp-data");
    const showIds = getSettings().developer.showNodeIds;
    const typeName = String(node.node_type);
    for (const [k, v] of Object.entries(data)) {
      if (v === null || v === "" || v === undefined) continue;
      // I3 · said once: the genre is the chip and its element row above, and a
      // `label` that repeats the type or the name is not a second fact
      if (shownAbove.has(k)) continue;
      // MICRO-UX1 p.6 (E.D., dev.163 p.03/25–32: «ridondante», «sporcizie»,
      // «dirty») · what the head already says is not said again: a property's
      // type is its label, its value the field «Value» (a geometry's value is
      // its shape, said above), a name the name; the fields above have their section
      if (asFields.has(k)) continue;
      if (node.node_type === "comment" && (k === "state" || k === "date" || k === "lang")) continue;   // MICRO-PT145 · said in its section
      if (personKeys.has(k)) continue;           // MICRO-UX2 p.07 · the person's card above
      // MICRO-UX2 p.09 · a document's geometry is said in its «Kind» line (main.ts)
      if (node.node_type === "document" && k === "geometry") continue;
      if (node.node_type === "property" && (k === "property_type" || k === "value")) continue;
      if ((k === "name" || k === "description") && String(v) === String((k === "name" ? node.name : node.description) ?? "")) continue;
      // the language of the text is the row of languages under it
      if (k === "lang" && cb.renderTextLanguages && naturalFields(node).includes("description")) continue;
      // an epoch's colour is the swatch by its name, its bounds «Temporal bounds»
      if (node.node_type === "EpochNode" && (k === "color" || k === "start_time" || k === "end_time")) continue;
      if (k === "color" && hasColor) continue;
      // a label that is the type's readable name («Special Find» of an SF)
      if (k === "label" && String(v).toLowerCase() === typeLabel(String(node.node_type)).toLowerCase()) continue;
      if (geoEdited && GEO_EDITED.has(k)) continue;
      // MICRO-PL00 · a model's own georeference is its section «Georeferencing»
      if (k === "frame" && root.querySelector("[data-gr-object]")) continue;
      if (k === "label" && (String(v) === String(node.name ?? "") || /US \(or SU\)/.test(String(v))
          || String(v).toLowerCase() === typeName.toLowerCase())) continue;
      // I3 · an identifier exists for the developer only, and then out of the way
      if (ID_FIELDS.has(k) && !showIds) continue;
      // MICRO-UX1 p.6 (E.D., dev.163 p.09 «questo?») · the importer's yEd records
      // are machinery: shown only with the identifiers (Advanced › node UUIDs)
      if (k === "instances" && !showIds) continue;
      const into = ID_FIELDS.has(k) || TECH_FIELDS.has(k) ? tech : dl;
      // AUDIT1 · the editorial stamps have their own block below — four raw
      // keys in the technical dump is not "shown", it is buried.
      if (EDITORIAL_FIELDS.includes(k)) continue;
      // P4.1b · the field clocks and the tombstones are machinery, not content:
      // they belong to the merge, and showing them here would bury the data
      if (k === "field_clocks" || k === "removed") continue;
      // MICRO-SPAZIO-3D-3 p.15 · the transform is the «Trasformazione» section's
      // nine fields above, not a raw JSON with its numbers written as strings
      if (k === "transform" && transformShown) continue;
      // MICRO-PULIZIA p.7 · a document's date is shown in «Dating of the
      // document» only (its property); the importer's copy is not a second fact
      if (k === "absolute_time_start" && node.node_type === "document") continue;
      // DEV29 B3 · a file set's members digest IS its checksum (s3Dgraphy dev29
      // A1 writes only `checksum`): the same sha256 twice is said once
      if (k === "members_digest" && v === (data as Record<string, unknown>).checksum) continue;
      into.appendChild(el("dt", undefined, k));
      const dd = el("dd");
      dd.appendChild(document.createTextNode(
        typeof v === "object" ? JSON.stringify(v) : String(v)));
      // P4.1b · emptying a field is an ACT and needs a gesture that performs it.
      // It goes through `clearField`, which leaves the field's TOMBSTONE — a key
      // simply deleted would look, on the other side, like a field they have and
      // you never did, and their value would come back.
      if (cb.onClearField) {
        const x = document.createElement("button");
        x.className = "insp-field-clear";
        x.textContent = "×";
        x.title = t("insp.clearField");
        // with ⌘/Alt: emptied on every selected node that has it written
        const hasK = (n: EmNode): boolean => {
          const w = ((n.data ?? {}) as Record<string, unknown>)[k];
          return w !== undefined && w !== null && w !== "";
        };
        x.dataset.multiField = k;
        x.addEventListener("click", (e) =>
          commitField(scope, nodeId!, t("multi.f.clear", { field: k }), hasK, (id) => cb.onClearField!(id, `data.${k}`), multiKeyOf(e)));
        dd.appendChild(x);
      }
      into.appendChild(dd);
    }
    // MICRO-PULIZIA p.6 · the whole of the data — the fields and the technical
    // details — under ONE triangle, «Data»: the technical ones under a small
    // heading of their own, no second triangle inside the first
    if (dl.childElementCount || tech.childElementCount) {
      const h = el("h3", "insp-sect", t("insp.dataSect"));
      h.dataset.sectData = "1";
      h.dataset.sect = "data";
      root.appendChild(h);
      if (dl.childElementCount) root.appendChild(dl);
      // MICRO-UX2 p.20–21 (E.D., dev.163, an extractor's companion_ref,
      // first_pass, former_name, note, source_note: «sembra sprecato, deve
      // essere possibile pulire questi campi») · the fields shown, emptied at
      // once: a first click says how many, the second empties them — ONE step
      // of undo, each through `clearField` (its tombstone, as the single ×)
      const keys = [...dl.querySelectorAll("dt")].map((d) => d.textContent ?? "").filter(Boolean);
      if (keys.length >= 2 && cb.onClearField) {
        const bar = el("div", "insp-actions insp-data-clear");
        const b = el("button", "insp-btn", t("ux2.clearAll", { n: String(keys.length) })) as HTMLButtonElement;
        b.type = "button";
        b.dataset.clearAll = String(keys.length);
        b.title = t("ux2.clearAllTitle", { fields: keys.join(", ") });
        let armed = false;
        b.addEventListener("click", () => {
          if (!armed) { armed = true; b.textContent = t("ux2.clearAllSure", { n: String(keys.length) }); b.classList.add("danger"); return; }
          store.batch(() => { for (const k of keys) store.clearField(nodeId!, `data.${k}`); });
          cb.onClearField!(nodeId!, "");
        });
        b.addEventListener("blur", () => { if (armed) { armed = false; b.textContent = t("ux2.clearAll", { n: String(keys.length) }); b.classList.remove("danger"); } });
        bar.appendChild(b);
        root.appendChild(bar);
      }
    }
    if (tech.childElementCount) {
      const det = el("div", "insp-tech");
      det.appendChild(el("div", "insp-subhead", t("insp.techDetails", { n: String(tech.childElementCount / 2) })));
      det.appendChild(tech);
      root.appendChild(det);
    }
  }

  renderEditorialStamps(root, node as EmNode);

  // MICRO studio-luogo, part D · THE CHAIN, on the card of any of its nodes —
  // the study, its place, the HC1, the twin, the project: from which study, in
  // which place, of which heritage, with which twin. The same card the
  // narrative draws (hdto-card.ts); the Study window stays where it is edited.
  if (isChainNode(doc, node.id)) {
    const card = chainCard(doc, { focusId: node.id, onJump: cb.onJump });
    if (card) {
      root.appendChild(el("h3", "insp-sect", t("hdto.cardTitle")));
      root.appendChild(card);
    }
  }

  // MULTIGRAPH · the graph-self node carries the graph-scope facts, and the
  // multigraph mode puts it ON the canvas — so selecting it must offer the site
  // position, not send the reader back to the no-selection Canvas panel to look
  // for it. Same renderer as that panel (renderSitePosition).
  // MICRO-UN-POSTO · and this is THE place of it: the other three show it and
  // open the same selector here.
  if (classOf(node.node_type) === "GraphNode") {
    // MICRO-AUTORI-LAYOUT p.5 · the graph and its own paradata, all in one
    // place: what the Multigraph's node (or the graph's chip) selects
    const scope = store.readGraphScope();
    const g = doc.graph;
    root.appendChild(el("h3", "insp-sect", t("graphs.inspTitle")));
    const box = el("div", "insp-group");
    const links = linksOfGraph(doc);
    const rows: [string, string][] = [
      [t("graphs.inspName"), String(g.name ?? "")],
      [t("graphs.inspCode"), String((g as unknown as { code?: string }).code ?? scope.em_id ?? "")],
      [t("graphs.inspSize"), t("graphs.inspSizeV", { n: String(g.nodes.length), e: String(g.edges.length) })],
      [t("graphs.inspAuthor"), scope.author + (scope.orcid ? ` · ${scope.orcid}` : "")],
      [t("graphs.inspLicense"), scope.license],
      [t("graphs.inspEmbargo"), scope.embargo],
      [t("graphs.inspLinks"), links.length ? String(links.length) : ""],
    ];
    for (const [k, v] of rows) {
      if (!v) continue;
      const row = el("div", "insp-link-row");
      row.style.gap = "8px";
      row.appendChild(el("span", "insp-group-title", k));
      row.appendChild(el("span", "", v));
      box.appendChild(row);
    }
    root.appendChild(box);
    renderSitePosition(root, store, cb.onSetSitePosition, true);
    cb.geoSections?.(root);
  }

  // connections grouped by edge type and direction, deletable
  const groups = new Map<
    string,
    { edge: EmEdge; otherId: string; out: boolean }[]
  >();
  for (const e of doc.graph.edges) {
    let otherId: string, out: boolean;
    if (e.source === nodeId) {
      otherId = e.target;
      out = true;
    } else if (e.target === nodeId) {
      otherId = e.source;
      out = false;
    } else continue;
    const key = e.edge_type ?? "edge";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push({ edge: e, otherId, out });
  }
  if (groups.size) {
    const ch = el("h3", "insp-sect", t("insp.connections"));
    ch.dataset.sect = "connections";
    // MICRO-UX1 p.10 (E.D., dev.163 p.10: «di default chiuso», 61 extractions) ·
    // a long list starts closed; opened once, it stays open for that type
    const nConn = [...groups.values()].reduce((a, l) => a + l.length, 0);
    if (nConn > CONNECTIONS_OPEN_MAX) ch.dataset.defaultClosed = "1";
    ch.dataset.count = String(nConn);
    root.appendChild(ch);
    const nodeById = new Map(doc.graph.nodes.map((n) => [n.id, n]));
    for (const [type, list] of [...groups.entries()].sort()) {
      const es = edgeStyle(type);
      const g = el("div", "insp-group");
      const title = el(
        "div",
        "insp-group-title",
        `${edgeLabel(type) || es.label} (${list.length})`,
      );
      title.style.setProperty("--rel", es.color);   // I2 · a bar, not the ink
      g.appendChild(title);
      for (const { edge, otherId, out } of list) {
        const row = el("div", "insp-link-row");
        const b = el(
          "button",
          "insp-link",
          `${out ? "→" : "←"} ${nodeById.get(otherId)?.name || otherId}`,
        );
        b.title = `${otherId} [${nodeById.get(otherId)?.node_type ?? "?"}]`;
        b.addEventListener("click", () => cb.onJump(otherId));
        row.appendChild(b);
        // MICRO-UX2 p.21 (E.D., dev.163, an extractor's CONNECTIONS: «vanno
        // previsti gli stessi miglioramenti visti per combiner e per US») · a
        // document among the connections has the eye of the chain beside it:
        // the name selects it, the eye opens it in the Viewer with its extractors
        if (cb.onOpenDocument && nodeById.get(otherId)?.node_type === "document") {
          const eye = el("button", "chain-view insp-conn-view") as HTMLButtonElement;
          eye.type = "button";
          eye.dataset.openViewer = otherId;
          eye.innerHTML = EYE_ICON;
          eye.title = t("ux2.openViewer", { doc: String(nodeById.get(otherId)?.name ?? otherId) });
          eye.setAttribute("aria-label", eye.title);
          eye.addEventListener("click", () => cb.onOpenDocument!(otherId));
          row.appendChild(eye);
        }
        const del = el("button", "insp-edge-del", "×");
        del.title = t("l.deleteConnection");
        del.addEventListener("click", () => cb.onDeleteEdge(edge));
        row.appendChild(del);
        g.appendChild(row);
      }
      root.appendChild(g);
    }
  }

  // the rapporti with units of the OTHER graphs of the same file (s3dgraphy
  // links, E.D. 11 Oct 2026): shown with the graph they are in, and a click
  // goes there — the graph comes in front and the unit is selected
  const across = cb.crossGraphLinks?.(nodeId) ?? [];
  if (across.length) {
    root.appendChild(el("h3", "insp-sect", t("insp.crossGraph")));
    const g = el("div", "insp-group");
    g.dataset.links = "across";
    for (const l of across) {
      const es = edgeStyle(l.edgeType);
      const row = el("div", "insp-link-row");
      const b = el("button", "insp-link",
        `${l.out ? "→" : "←"} ${edgeLabel(l.edgeType) || es.label} · ${l.nodeName} — ${l.graphName}`);
      b.title = l.resolved ? t("insp.crossGraphGo", { graph: l.graphName })
        : t("insp.crossGraphMissing", { graph: l.graphName });
      if (!l.resolved) (b as HTMLButtonElement).disabled = true;
      else b.addEventListener("click", () => l.go());
      row.appendChild(b);
      g.appendChild(row);
    }
    root.appendChild(g);
  }

  // Delete affordance is node-kind specific so nothing is ever orphaned:
  //  - a PHASE has "Delete phase" (re-homes its units/sub-phases) — added above.
  //  - a top-level EPOCH has "Delete epoch" (cascades sub-phases + swimlane +
  //    temporal PDG, un-attributes its units) — the generic "Delete node" would
  //    leave a phantom lane and orphan PDG.
  //  - anything else uses the generic "Delete node".
  const isPhaseNode =
    node.node_type === "EpochNode" && store.parentEpoch(nodeId) != null;
  const isTopEpoch = node.node_type === "EpochNode" && !isPhaseNode;
  // MICRO-PULIZIA p.6 · the danger zone goes to the very end (after «History of
  // this node», which main.ts appends): marked so it can be found and moved
  if (isTopEpoch) {
    const danger = el("div", "insp-actions insp-danger-zone");
    const delEp = el("button", "insp-btn danger", t("insp.deleteEpoch"));
    delEp.addEventListener("click", () => cb.onDeleteEpoch(nodeId));
    danger.appendChild(delEp);
    root.appendChild(danger);
  } else if (!isPhaseNode) {
    const danger = el("div", "insp-actions insp-danger-zone");
    const delNode = el("button", "insp-btn danger", t("insp.deleteNode"));
    delNode.addEventListener("click", () => cb.onDeleteNode(nodeId));
    danger.appendChild(delNode);
    root.appendChild(danger);
  }
}

/**
 * dev28 (E.D., 1 Oct 2026, decision 16) · the fields of an OBJECT quale, read
 * from the datamodel (`schema`, qualia 1.6.6) — today `attribution`:
 * `attributed_to`, `attribution_type`, `confidence`, `note`. Whoever compiles
 * the attribution writes its note, and this is where EMStudio compiles it.
 *
 * Where it lives, measured: s3Dgraphy's `translation.field_text` (and its twin
 * here) reads `data.<key>` one level deep, and no writer stored the object
 * anywhere. So the fields sit on the property's own `data` under their schema
 * names: the note is `data.note`, translatable and tagged like every free text
 * (`natural_language_fields`), with the pills of the language row under it.
 * The kinds of input come from the schema's own words: `a | b | c` is a closed
 * list, `float 0-1` a number between 0 and 1, the rest a line of text.
 */
function renderQualeObject(root: HTMLElement, store: DocumentStore, node: EmNode, cb: InspectorCallbacks, scope: MultiScope | null = null): void {
  const q = qualeOf(node);
  if (!q?.schema || !Object.keys(q.schema).length) return;
  const data = (node.data ?? {}) as Record<string, unknown>;
  const texts = new Set(q.naturalLanguageFields ?? []);
  // MICRO-CRONO-MULTIPLA p.2 · with ⌘/Alt (Enter, a menu's choice, a slider let
  // go) every selected property of the same quale takes the value
  const sameQuale = (n: EmNode): boolean => qualeOf(n)?.id === q.id;
  const box = el("div", "insp-quale-object");
  box.dataset.quale = q.id;
  box.appendChild(el("div", "insp-field-label", t("insp.qualeObject", { name: q.name })));
  for (const [key, what] of Object.entries(q.schema)) {
    const label = el("label", "insp-field-label", key.replace(/_/g, " "));
    label.title = what;
    box.appendChild(label);
    const write = (v: unknown): void => {
      commitField(scope, node.id, key.replace(/_/g, " "), sameQuale, (id) => {
        if (v === "" || v === null || v === undefined) store.clearField(id, `data.${key}`);
        else store.setField(id, `data.${key}`, v);
      });
    };
    const current = data[key];
    const choices = / \| /.test(what) ? what.split("|").map((s) => s.trim()).filter(Boolean) : null;
    if (texts.has(key)) {
      const area = document.createElement("textarea");
      area.className = "insp-desc-input";
      area.dataset.field = `data.${key}`;
      area.value = typeof current === "string" ? current : "";
      area.placeholder = what;
      area.addEventListener("change", () => write(area.value.trim()));
      confirmOnMultiEnter(area, () => write(area.value.trim()));
      box.appendChild(area);
      if (cb.renderTextLanguages) cb.renderTextLanguages(box, node.id, `data.${key}`);
    } else if (choices) {
      const sel = document.createElement("select");
      sel.className = "insp-name-input";
      sel.dataset.field = `data.${key}`;
      for (const c of ["", ...choices]) {
        const o = document.createElement("option");
        o.value = c; o.textContent = c || "—";
        sel.appendChild(o);
      }
      sel.value = typeof current === "string" && choices.includes(current) ? current : "";
      sel.addEventListener("change", () => write(sel.value));
      confirmOnMultiEnter(sel, () => write(sel.value));
      box.appendChild(sel);
    } else if (/^float 0-1/.test(what)) {
      // MICRO-DOVE-CHI-MENU p.6 · the Inspector's numbers are Blender's
      // fields too: drag (Ctrl = by 0.05), click to type, Backspace = empty
      const num = numField({ value: typeof current === "number" ? current : null, unit: "plain", decimals: 2,
        min: 0, max: 1, nullable: true, defaultValue: null, field: `data.${key}`, commit: (v) => write(v) });
      num.classList.add("insp-name-input");
      box.appendChild(num);
    } else {
      const inp = document.createElement("input");
      inp.className = "insp-name-input";
      inp.dataset.field = `data.${key}`;
      inp.value = typeof current === "string" ? current : "";
      inp.placeholder = what;
      inp.addEventListener("change", () => write(inp.value.trim()));
      confirmOnMultiEnter(inp, () => write(inp.value.trim()));
      box.appendChild(inp);
    }
  }
  { const h = multiHint(scope, sameQuale); if (h) box.appendChild(h); }
  root.appendChild(box);
}


/**
 * MICRO-PT78 · the conflict of two promotions (s3Dgraphy `crdt.type_conflicts`):
 * two people turned the same entity into two different EM types; the copies of
 * the room may disagree on its type. A warning, and one button per type: the
 * choice is written as a deliberate change that every copy takes.
 */
function typeConflictSection(nodeId: string, cb: InspectorCallbacks): HTMLElement | null {
  const c = cb.typeConflict?.(nodeId);
  if (!c || c.types.length < 2) return null;
  const sec = el("div", "insp-warn insp-type-conflict");
  sec.dataset.typeConflict = c.types.join(",");
  const labels = c.types.map((tp) => typeLabel(tp) || tp);
  sec.appendChild(el("div", "", t("typeConflict.head", { types: labels.join(" / ") })));
  const why = el("div", "insp-type-conflict-why", t("typeConflict.why", { n: String(c.by.length || 2) }));
  sec.appendChild(why);
  const row = el("div", "insp-type-conflict-row");
  c.types.forEach((tp, i) => {
    const b = el("button", "insp-cidoc-btn", t("typeConflict.keep", { type: labels[i] }));
    b.dataset.action = "type-conflict-keep";
    b.dataset.nodeType = tp;
    b.title = t("typeConflict.keepTip");
    b.addEventListener("click", () => cb.onResolveTypeConflict?.(nodeId, tp));
    row.appendChild(b);
  });
  sec.appendChild(row);
  return sec;
}

/**
 * MICRO-PT66 · the CIDOC entity in the Inspector: «Entità CIDOC · E57 Material
 * (crm:E57_Material) · famiglia Tipo», the class's definition, and «Promuovi
 * a…» with the EM types the registry says implement the class (or one of its
 * direct subclasses). An epoch asks its start and its end (E.D., 13 Dec 2026: a
 * period read from a catalogue enters the lanes only when a person dates it).
 */
function cidocEntitySection(node: EmNode, nodeId: string, cb: InspectorCallbacks): HTMLElement | null {
  const info = cidocClassInfo(node.node_type);
  if (!info) return null;
  const sec = el("div", "insp-cidoc");
  sec.dataset.cidocClass = info.curie;
  sec.dataset.cidocFamily = info.family;
  const lang = getLocale();
  const line = el("div", "insp-cidoc-class");
  line.appendChild(el("strong", "", t("cidoc.head")));
  line.appendChild(document.createTextNode(" · "));
  const cls = el("span", "insp-cidoc-name", cidocClassLabel(info.curie));
  cls.title = info.curie;
  line.appendChild(cls);
  line.appendChild(el("code", "insp-cidoc-curie", ` ${info.curie}`));
  sec.appendChild(line);
  const fam = el("div", "insp-cidoc-family", t("cidoc.family", { family: cidocFamilyLabel(info.family, lang) }));
  fam.dataset.cidocFamilyLabel = cidocFamilyLabel(info.family, lang);
  sec.appendChild(fam);
  if (info.note) {
    const note = el("div", "insp-cidoc-note", info.note);
    note.title = t("cidoc.noteTip");
    sec.appendChild(note);
  }
  // MICRO-PT73 · one person, one node: «could be the author X — confirm»
  for (const c of cb.personCandidates?.(nodeId) ?? []) {
    const row = el("div", "insp-cidoc-person");
    row.dataset.personCandidate = c.author;
    row.dataset.personReason = c.reason;
    row.appendChild(el("span", "", c.reason === "same-id"
      ? t("person.sameId", { name: c.authorName, id: c.id ?? "" })
      : t("person.sameName", { name: c.authorName })));
    const ok = el("button", "insp-cidoc-btn", c.reason === "same-id" ? t("person.unite") : t("person.confirm"));
    ok.dataset.action = "person-confirm";
    ok.title = t("person.confirmTip");
    ok.addEventListener("click", () => cb.onConfirmPerson?.(nodeId, c.author));
    row.appendChild(ok);
    sec.appendChild(row);
  }
  const targets = info.promote;
  if (!targets.length) {
    const none = el("div", "insp-cidoc-none", t("cidoc.noPromote"));
    none.dataset.cidocPromote = "none";
    sec.appendChild(none);
    return sec;
  }
  const row = el("div", "insp-cidoc-promote");
  row.appendChild(el("span", "", t("cidoc.promote")));
  const sel = document.createElement("select");
  sel.dataset.cidocPromote = "select";
  for (const nt of targets) {
    const o = document.createElement("option");
    o.value = nt;
    o.textContent = typeLabel(nt) || nt;
    sel.appendChild(o);
  }
  row.appendChild(sel);
  const dates = el("span", "insp-cidoc-dates");
  const start = document.createElement("input");
  start.type = "number"; start.placeholder = t("cidoc.start"); start.dataset.cidocStart = "1";
  const end = document.createElement("input");
  end.type = "number"; end.placeholder = t("cidoc.end"); end.dataset.cidocEnd = "1";
  dates.append(start, end);
  row.appendChild(dates);
  const showDates = () => { dates.hidden = sel.value !== "EpochNode"; };
  sel.addEventListener("change", showDates);
  showDates();
  const btn = el("button", "insp-cidoc-btn", t("cidoc.promoteBtn"));
  btn.dataset.action = "cidoc-promote";
  btn.title = t("cidoc.promoteTip");
  const msg = el("div", "insp-cidoc-msg");
  btn.addEventListener("click", () => {
    const nt = sel.value;
    let data: Record<string, unknown> | undefined;
    if (nt === "EpochNode") {
      const a = Number(start.value), b = Number(end.value);
      if (start.value.trim() === "" || end.value.trim() === "" || !Number.isFinite(a) || !Number.isFinite(b) || a > b) {
        msg.textContent = t("cidoc.needDates");
        msg.dataset.cidocMsg = "dates";
        return;
      }
      data = { start_time: a, end_time: b };
    }
    cb.onPromoteCidoc?.(nodeId, nt, data);
  });
  row.appendChild(btn);
  sec.appendChild(row);
  sec.appendChild(msg);
  return sec;
}


/** MICRO-PT144 (s3Dgraphy MICRO-COL10) · the two limits of a property, in place
 *  of its value: minimum and maximum, each optional, in the property's unit;
 *  under them the library's text («2,70–3,20 m») and what is wrong with it
 *  (`range_warnings`). Writing a limit writes the range and takes the value
 *  away; «One value» writes the text back as a value and the range goes. */
function rangeFields(store: DocumentStore, node: EmNode): HTMLElement {
  const id = node.id;
  const box = el("div", "insp-range");
  box.dataset.propRange = id;
  box.appendChild(el("label", "insp-field-label", t("insp.range.label")));
  const r = rangeOf(node) ?? {};
  const unit = rangeUnit(node);
  const row = el("div", "insp-range-row");
  const num = (raw: string): number | null => {
    const s = raw.trim().replace(",", ".");
    if (!s) return null;
    const v = Number(s);
    return Number.isFinite(v) ? v : null;
  };
  const field = (side: "min" | "max"): HTMLInputElement => {
    const inp = document.createElement("input");
    inp.className = "insp-name-input insp-range-input";
    inp.inputMode = "decimal";
    inp.dataset.rangeSide = side;
    inp.placeholder = t(side === "min" ? "insp.range.min" : "insp.range.max");
    inp.setAttribute("aria-label", inp.placeholder);
    const v = r[side];
    inp.value = v == null ? "" : String(v);
    return inp;
  };
  const lo = field("min"), hi = field("max");
  row.append(lo, el("span", "insp-range-dash", "–"), hi);
  if (unit) row.appendChild(el("span", "insp-range-unit", unit));
  box.appendChild(row);
  const commit = (): void => {
    const a = num(lo.value), b = num(hi.value);
    if ((lo.value.trim() && a == null) || (hi.value.trim() && b == null)) {
      box.classList.add("insp-range-bad");
      return;
    }
    box.classList.remove("insp-range-bad");
    if (a == null && b == null) return;            // one limit at least
    const cur = rangeOf(store.node(id));
    if (cur && cur.min === (a ?? undefined) && cur.max === (b ?? undefined)) return;
    store.setPropertyRange(id, a, b);
  };
  lo.addEventListener("change", commit);
  hi.addEventListener("change", commit);
  const said = rangeShown(node);
  if (said) {
    const txt = el("div", "insp-range-text", said);
    txt.dataset.rangeText = id;
    box.appendChild(txt);
  }
  const doc = store.doc;
  for (const w of rangeWarnings({ nodes: doc.graph.nodes.filter((n) => n.id === id), edges: [] }))
    box.appendChild(el("div", "insp-range-warn", getLocale() === "it" ? w.message : w.message_en));
  if (said) {
    const back = el("button", "insp-btn insp-range-toggle", t("insp.range.toValue"));
    back.dataset.rangeToValue = id;
    back.title = t("insp.range.toValueHint");
    back.addEventListener("click", () => {
      // nothing written yet: the value field takes the place of the two, and
      // writing a value there gives the range up (`setPropertyValue`)
      const lab = el("label", "insp-field-label", t("insp.value"));
      const inp = document.createElement("input");
      inp.className = "insp-name-input";
      inp.dataset.propValue = id;
      inp.placeholder = said;
      inp.addEventListener("change", () => { const v = inp.value.trim(); if (v) store.setPropertyValue(id, v); });
      box.replaceWith(lab, inp);
      inp.focus();
    });
    box.appendChild(back);
  }
  return box;
}
