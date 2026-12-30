/**
 * STRUTTURA · ONE model of what needs attention NOW: `issues()`.
 *
 * Before tonight a warning lived in five places, each with its own count and its
 * own look: a pill that counted the LOG, a floating banner for the chronology,
 * a «⚠ Coherence» box in the inspector, orange labels on the canvas, a tab of
 * datamodel diagnostics. The desk's rule is three places for one model:
 *
 *   · COUNTED in one place — the status-bar pill («▲ n · ● m»);
 *   · MARKED where they are — a ▲ in the outliner, a «!» on the canvas node;
 *   · EXPLAINED in the inspector — for the selected node only.
 *
 * The LOG stays the log: the history of what happened. This is the state of
 * now, recomputed from the document on every change. (What the log OWES
 * somebody — its warn/error lines — is appended by the caller, `allIssues` in
 * main.ts, so a burst of log lines never recomputes the document.)
 *
 * Pure: every source that needs the store or the scene is HANDED IN by the
 * caller (`IssueSources`), so this module runs in node (`check-studio.mjs`).
 */
import { LAB } from "./features";
import type { EmDocument, EmNode, EmEdge } from "./types";
import { composedPropertyName } from "./naming";
import { documentDating, entityEpoch, epochBounds, eventEpochs, topEpochOf } from "./doc-dating";
import { epochsInTreeOrder } from "./outline";
import { RULE_MISSING, RULE_UNCONTROLLED, vocabularyRows, type VocabSection } from "./vocab-terms";
import { absentUnits } from "./absent-units";
import { CycleIndex, relationKind } from "./no-cycle";
import type { UnitOutsideEpoch } from "./provenance";

export type IssueSeverity = "error" | "warn" | "info";
/** an error or a warning, as against a hint */
export const isAlarm = (i: { sev: string }): boolean => i.sev !== "info";
export const sevIcon = (sev: string): string => (sev === "error" ? "✕" : sev === "warn" ? "▲" : "●");

/** MICRO-PT153 · what a study says about time and cannot be true together, as s3Dgraphy
 *  reads it (`temporal.contradictions.time_records`, the `records` of the bridge's
 *  /validate): the words, the chain and the remedies are the library's. */
export interface TimeCure { action: string; edges?: Array<string | null>; units?: string[]; resolves?: boolean; label: string; label_en: string;
  edge_type?: string; source?: string; target?: string; epoch?: string; property?: string }
export interface TimeRecord {
  code: string; level: "error" | "warning"; node: string; nodes: string[]; names: string[]; message: string; message_en: string; cures: TimeCure[];
  chain?: Array<{ from: string; to: string; rel: "after" | "same"; edges: Array<{ id?: string; source: string; target: string; edge_type: string }> }>;
  knot?: string[]; others?: number;
  property?: string; year?: number; quale?: "absolute_time_start" | "absolute_time_end"; epoch?: string; lo?: number | null; hi?: number | null; holding?: string[];
}
export const DATE_OUTSIDE_FIRST_EPOCH = "time.date_outside_first_epoch";
/** the records still true of the graph as it is now: every relation of the chain is there */
export function standingRecords(records: readonly TimeRecord[], edges: readonly EmEdge[]): TimeRecord[] {
  const key = (e: { source: string; target: string; edge_type?: string }): string => `${e.source}\n${e.edge_type}\n${e.target}`;
  const there = new Set(edges.filter((e) => !((e.attributes ?? {}) as Record<string, unknown>).removed).map(key));
  return records.filter((r) => (r.chain ?? []).every((s) => s.edges.every((e) => there.has(key(e)))));
}
/** a record of a date as the row of MICRO-PT150 (`provenance.unitsOutsideFirstEpoch`) */
export const outsideOf = (r: TimeRecord): UnitOutsideEpoch =>
  ({ unit: r.node, year: r.year!, quale: r.quale!, epoch: r.epoch!, lo: r.lo ?? null, hi: r.hi ?? null, holding: r.holding ?? [], property: r.property! }) as UnitOutsideEpoch;

export interface Issue {
  /** stable within one computation: rule + node + index */
  id: string;
  /** the node the issue is ABOUT; "" for a document-level issue */
  node: string;
  sev: IssueSeverity;
  /** a short machine word, filterable: chronology · datamodel · naming · … */
  rule: string;
  txt: string;
  /** a one-click fix, when there is one (e.g. «sort lanes by date») */
  action?: { label: string; run: () => void };
  /** CATENA · the same fix for MANY rows at once (the table's «Verifica tutti»):
   *  rows with the same `key` are fixed together, with the nodes they are about */
  bulk?: { key: string; label: (n: number) => string; run: (nodes: string[]) => void };
  /** CAMPAGNA · the CORRECTION of the row, in its own column: a menu (an epoch,
   *  a relation the datamodel admits between the two types), a field and a
   *  button (a new name), or one button («It's me», «+ property»). Data, not
   *  DOM: the table draws it, the caller's `run` writes through the store, so
   *  every correction is one undo step. */
  fix?: IssueFix;
}

export type IssueFix =
  | { kind: "pick"; placeholder: string; options: Array<{ value: string; label: string; group?: string }>;
      run: (value: string) => void }
  | { kind: "rename"; value: string; label: string; run: (value: string) => void }
  | { kind: "button"; label: string; run: () => void };

/** What the corrections are made with — the caller binds them to the store. */
export interface IssueFixers {
  /** `unit ──has_first_epoch──▶ epoch` */
  assignEpoch?: (unitId: string, epochId: string) => void;
  /** the signing identity as the extractor's author; null when none is declared
   *  (the button then opens the identity) */
  itsMe?: { label: string; run: (extractorId: string) => void };
  rename?: { label: string; run: (nodeId: string, name: string) => void };
  /** a degraded edge → the relation chosen (`reverse`: the arrow turned) */
  retype?: (edgeId: string, edgeType: string, reverse: boolean) => void;
  /** MICRO-PT124 §4 · a cycle that came from outside (a file, an import, a
   *  room): the relations on it, one to take away (`edgeId`); `edgeLabel`
   *  names a relation in the interface's words */
  removeRelation?: { placeholder: string; edgeLabel: (edgeType: string) => string; run: (edgeId: string) => void };
  /** MICRO-OTTIMIZZA-3 p.4 · a degraded edge between a PROPERTY and a DOCUMENT
   *  is cured with the extractor in between (never `has_documentation`, which
   *  the datamodel still admits): `between(source type, target type)` says the
   *  pair, `run` replaces the edge with property → extractor → document */
  viaExtractor?: { label: string; between: (from: string | undefined, to: string | undefined) => boolean;
                   run: (edgeId: string, propertyId: string, documentId: string) => void };
  /** «+ property» for a unit with none */
  addProperty?: { label: string; run: (unitId: string) => void };
  /** the label of a relation (its datamodel name, in the interface language) */
  edgeLabel?: (edgeType: string) => string;
  /** DEV29 B8 · an address corrected: every node that carries `from` gets `to` */
  setUrl?: { label: string; run: (from: string, to: string) => void };
  /** MICRO-PT109 · «See them»: the photographs and models a unit absent from
   *  the graph is named by (the media viewer on the absent id) */
  showAbsent?: { label: string; run: (unitId: string) => void };
  /** DEV29 B8 · «Read a SHIFT.txt…»: declares the graph's CRS and shift */
  readShift?: { label: string; run: () => void };
  /** MICRO-GEOREF-GRAFO · a deprecated CRS or a ballpark operation, as PROJ said it
   *  (the bridge's answer kept): the reason, and «Convert to EPSG:NNNN» */
  crsProposal?: () => { node: string; txt: string; label: string; run: () => void } | null;
  /** DEV29 B2 · two acquisition events for the same files → one (`keep` stays,
   *  with the name and the facts of `drop`, which goes) */
  /** DEV30 D3 · two events of one lot, linked: the later one CITES the
   *  earlier (`dtc_had_input` event → event) — never merged */
  linkEvents?: { run: (later: string, earlier: string) => void };
  /** MICRO-BADGE-PD-CRONOLOGIA · a member out of a group (its membership edge) */
  leaveGroup?: { label: string; run: (memberId: string, groupId: string) => void };
  /** …a document's `data.absolute_time_start` aligned to its property */
  alignDocDate?: { label: string; run: (docId: string, value: string) => void };
  /** MICRO-PULIZIA p.7 · the date moved into its property: made with that
   *  value when there is none, the copy in the node's data removed; `value`
   *  is the one kept when the two disagreed */
  moveDocDate?: { label: string; run: (docId: string, value: string) => void };
  /** …a document's `has_first_epoch` replaced by the epoch that holds its year */
  redate?: (docId: string, epochId: string) => void;
}

export interface IssueSources {
  doc: EmDocument | null;
  /** live nodes (tombstones filtered) */
  nodes: EmNode[];
  isUnit: (nodeType: string | undefined) => boolean;
  /** `store.epochCoherenceWarnings` per epoch */
  epochWarnings?: (epochId: string) => string[];
  /** `store.crossEpochWarnings` — document-level */
  crossEpoch?: string[];
  /** false when the lane stack is out of chronological order */
  lanesInOrder?: boolean;
  sortLanes?: { label: string; run: () => void };
  /** MICRO-PT13 (PT10) · the pattern scales, wide → close (`FM_SCALES`), given
   *  only in lab: a pattern moved (⌥+drag) into a container of the same or a
   *  closer scale is allowed, and said here — «scala incoerente» */
  patternScales?: readonly string[];
  /** AUDIT N5 · «Verifica la cronologia»: the remedy of every overlap and
   *  coherence row — the window that checks the deltas and corrects them */
  checkChronology?: { label: string; run: () => void };
  laneOrderText?: string;
  /** `documentDiagnostics` records, flattened — a degraded edge carries its
   *  id, its target and the relations the datamodel admits (`candidates`) */
  diagnostics?: Array<{ kind: string; nodeId: string; message: string; edgeId?: string; targetId?: string;
                        candidates?: string[]; reverse?: string[]; origin?: string }>;
  /** CAMPAGNA · the corrections, one per rule */
  fixers?: IssueFixers;
  /** CAMPAGNA · a node whose NAME is given by construction, not by a person (a
   *  continuity node is «continuity_node» wherever it is): no «duplicate name» */
  namedByConstruction?: (nodeType: string | undefined) => boolean;
  /** the socket check: is this edge type allowed between these node types? */
  edgeAllowed?: (edgeType: string, sourceType: string, targetType: string) => boolean | null;
  /** NAME1 statuses */
  names?: Map<string, { status: "ok" | "warn" | "dup"; reason?: string; outOfRule?: boolean; suggestion?: string }>;
  /** RIFINITURE · «Rinomina secondo la regola» for the extractors named before
   *  `<source>.<NN>`: one node, or many at once (one undo step) */
  renameRule?: { label: string; bulkLabel: (n: number) => string; run: (nodes: string[]) => void };
  /** MICRO-FOTO-DOCUMENTI-BBOX C · a document named outside the series D.nn:
   *  «Rinomina…» (one, with its preview) and «Rinomina tutti» (one undo step) */
  docSeries?: { label: string; bulkLabel: (n: number) => string; run: (nodes: string[]) => void };
  /** CATENA · s3dgraphy `api.validate["info"]`, the client reading of
   *  `diagnostics.extraction_source_hints`: an extractor that reads a unit
   *  without a property of the name it feeds. A SUGGESTION, never a warning. */
  sourceHints?: Array<{ extractor: string; extractor_name: string; unit_name: string; property_name: string }>;
  /** CATENA · the AI nodes nobody verified (`ai-validation.unvalidatedAi`),
   *  and the verification that clears them */
  aiNodes?: Array<{ node: string; name: string; via: "marker" | "has_author"; fields: string[] | null }>;
  verifyAi?: { label: string; bulkLabel: (n: number) => string; run: (nodes: string[]) => void };
  /** TRADUZIONI · everything that waits for a person (`ai-validation.toReview`,
   *  the library's `to_review`): AI content, a review asked for, a translation
   *  to realign. ONE rule, «verify», for all three — the AI nodes above arrive
   *  here too (given `review`, `aiNodes` is not read: one view, one vocabulary). */
  review?: ReviewIssueRow[];
  /** «Testo a fronte» on a translation (or on the node it translates) */
  openFacing?: { label: string; run: (translationId: string) => void };
  /** TIPS · texts with no language while the study declares none, and the
   *  correction «declare the study's language» (the options are tags) */
  untagged?: { count: number; options: Array<{ value: string; label: string }>;
               placeholder: string; run: (lang: string) => void };
  /** DEV30 U5 · the languages EMStudio can RECOGNISE in those texts: a proposal
   *  (`lang-guess.ts`) confirmed with one gesture, written as `data.lang` only */
  recognised?: { count: number; summary: string; label: string; run: () => void };
  /** DEV30 D6 · the library's own warnings (`api.validate` via the bridge),
   *  each with the node its message names, when it names one */
  library?: Array<{ txt: string; node: string }>;
  /** MICRO-PT98 · the `changed_from` drawn the other way, as the library reads
   *  them (s3Dgraphy `functional_units.changed_from_reversed`, the bridge's
   *  /validate): the node written as the NEW one is born earlier than the
   *  original. A PROPOSAL, turned with one gesture (`fixers.retype`, reversed:
   *  one undo step) — never converted by itself. */
  chainReversed?: ChainReversedRecord[];
  /** MICRO-PT130 (6) · a proxy drawn with a measure the unit has changed since (s3Dgraphy proxy_measure_changes):
   *  the sentence, and «Rifai la forma» — never redone by itself */
  /** MICRO-PT137 · a seven-point box whose points say another measure than the unit's (`box_points_differ`) */
  boxDiffers?: Array<{ node: string; txt: string }>;
  proxyChanged?: Array<{ node: string; txt: string; label: string; run: () => void }>;
  /** FONTE · the library's diagnostics of the reasoning between properties
   *  (`property_source.diagnose`, the `reasoning` records of the bridge's
   *  /validate): `source_changed`, `source_removed`, `reasoning_cycle`,
   *  `undeclared_owners` — said in the EM words (`reasoning.<code>`), with their
   *  cures. They replace EMStudio's own «owners» rule of 9 Oct (one diagnosis,
   *  the library's). */
  reasoning?: ReasoningRecord[];
  reasoningCures?: ReasoningCures;
  /** the EM words: `rules.reasoningText` */
  reasoningWord?: (word: string, field?: "label" | "description", vars?: Record<string, string>) => string;
  /** MICRO-BADGE-PD-CRONOLOGIA · the (top-level) epoch whose lane a node is
   *  drawn in, in the Matrix; null when it is not drawn there */
  drawnLane?: (id: string) => string | null;
  /** …and «Layout» (from the sketch): em-core places the documents again */
  relayout?: { label: string; run: () => void };
  /** MICRO-A-PROPRIO-EREDITATO · s3Dgraphy's own/inherited rules read in the
   *  page (`provenance.ts`): the epoch edges they make redundant, the unit
   *  survivals they contradict, the dating warnings — and the bulk cures */
  inheritance?: {
    redundant: Array<{ id: string; name: string; epochs: string[]; kind: "servile" | "survive" | "servile_differs" | "survive_contradicting"; master_name?: string }>;
    dating: Array<{ rule: string; id: string; message: string; fix: string | null; epoch?: string | null; other: string }>;
    epochName: (id: string) => string;
    /** the epochs a node is attributed to, own or inherited (`epochAttribution`) */
    attributed?: (id: string) => string[];
    clean?: (nodes: string[]) => void;
    moveToDocumentEpoch?: (nodes: string[]) => void;
    followContainer?: (nodes: string[]) => void;
  };
  /** MICRO-PT153 · the library's records on time; null while nobody gave them (no bridge, or an
   *  older library): then the page's own reading speaks (`orderContradictions`, PT150's rule) */
  time?: { records: TimeRecord[] | null; italian: boolean; showLabel: string; show: (nodes: string[]) => void;
           cureLabel: string; cureOf: (r: TimeRecord, c: TimeCure) => void; notEnough: string } | null;
  /** MICRO-PT150 · the units whose own date is outside their first epoch
   *  (`unitsOutsideFirstEpoch`), and the two cures: another epoch, another date */
  unitDates?: {
    rows: UnitOutsideEpoch[];
    moveTo: (unitId: string, epochId: string) => void;
    changeDate: (row: UnitOutsideEpoch) => void;
  };
  /** MICRO-U · the subcategory «vocabolario»: a text where the field takes a
   *  vocabulary's values (`uncontrolled`, a hint: tolerated), a term whose
   *  vocabulary this machine has not installed (`vocabmissing`, a warning: its
   *  saved label is shown). `installed` null = not known (no bridge): no
   *  «missing» then. The cures: «Collega a vocabolario…», «Installa». */
  vocabulary?: {
    installed: Set<string> | null;
    embedded?: VocabSection | null;
    link?: { label: string; run: (nodeId: string) => void };
    install?: { label: string; run: (vocabId: string) => void };
  };
  /** i18n for the hint texts */
  t: (key: string, vars?: Record<string, string>) => string;
}

/** A record of `s3dgraphy.functional_units.changed_from_reversed` (MICRO-PT98). */
export interface ChainReversedRecord {
  edge_id: string;
  /** `changed_from` (or `changed_to`, read the other way round) */
  edge_type: string;
  /** the node written as the new one, and as the original */
  new: string;
  original: string;
  new_epoch?: string;
  original_epoch?: string;
  new_start?: number;
  original_start?: number;
}

/** A record of `s3dgraphy.property_source.diagnose`. */
export interface ReasoningRecord {
  code: "source_changed" | "source_removed" | "reasoning_cycle" | "undeclared_owners" | string;
  /** the English sentence `api.validate` puts among its warnings (the bridge's) */
  message?: string;
  node?: string;
  node_name?: string;
  master?: string;
  unit?: string | null;
  unit_name?: string | null;
  property_name?: string;
  read?: unknown;
  current?: unknown;
  source?: string;
  source_name?: string;
  source_kind?: string;
  value?: unknown;
  affects?: string[];
  properties?: string[];
  names?: string[];
  unit_names?: Array<string | null>;
  property?: string;
  owners?: string[];
  owner_names?: string[];
}

/** The cures of the reasoning's warnings — bound to the store by the caller. */
export interface ReasoningCures {
  /** «Riallinea il valore letto»: the extractor reads its master again */
  reread?: { label: string; run: (extractorId: string) => void };
  /** «Tieni»: the value read stays, the row goes (for this value of the master) */
  keep?: { label: string; run: (extractorId: string, master: string, current: string) => void };
  /** «Vai alla traccia» */
  goTo?: { label: string; run: (nodeId: string) => void };
  /** «Duplica per ogni proprietario» (the library's) */
  duplicate?: { label: string; run: (propertyId: string) => void };
  /** «Dichiara l'eredità»: the original owner picked */
  declare?: { label: string; placeholder: string; run: (propertyId: string, ownerId: string) => void };
}

/** One row of `to_review`, as the warnings read it. */
export interface ReviewIssueRow {
  node: string;
  name: string;
  node_type: string;
  reasons: Array<"ai" | "review_requested" | "stale">;
  of?: string;
  lang?: string;
  via?: "marker" | "has_author";
}

/** Edge types the socket check never judges: membership and bookkeeping that
 *  every node may carry, and the one generic fallback (reported as degraded). */
const SOCKET_EXEMPT = new Set(["generic_connection"]);

export function issues(src: IssueSources): Issue[] {
  const out: Issue[] = [];
  const { doc, nodes, t } = src;
  if (!doc) return out;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  // FONTE · a property is named with its unit wherever it is said out of its
  // group: «US 12 · essenza» (`naming.composedPropertyName`)
  // (a trace — removed, not live — is still named by its name)
  const anyById = new Map(doc.graph.nodes.map((n) => [n.id, n]));
  const name = (id: string): string => (byId.get(id) ?? anyById.get(id))?.node_type === "property"
    ? composedPropertyName(doc, id) : String((byId.get(id) ?? anyById.get(id))?.name || id);
  const push = (i: Omit<Issue, "id">): void => {
    out.push({ ...i, id: `${i.rule}:${i.node}:${out.length}` });
  };

  // ── chronology (the banner's two halves, and the inspector's box) ─────────
  if (src.lanesInOrder === false)
    push({ node: "", sev: "warn", rule: "chronology",
           txt: src.laneOrderText ?? "lanes out of chronological order",
           action: src.sortLanes });
  for (const w of src.crossEpoch ?? [])
    push({ node: "", sev: "warn", rule: "chronology", txt: w,
           ...(src.checkChronology ? { action: src.checkChronology } : {}) });
  if (src.epochWarnings)
    for (const n of nodes)
      if (n.node_type === "EpochNode")
        for (const w of src.epochWarnings(n.id))
          push({ node: n.id, sev: "warn", rule: "chronology", txt: `${name(n.id)}: ${w}`,
                 ...(src.checkChronology ? { action: src.checkChronology } : {}) });

  const fx = src.fixers ?? {};
  const label = fx.edgeLabel ?? ((e: string) => e);
  // ── MICRO-BADGE-PD-CRONOLOGIA · the dating of the documents ───────────────
  // A document stands in the epoch of its date (`doc-dating.ts`, em-core's
  // reading): three disagreements are said, each with its cure.
  {
    const bounds = epochBounds(doc);
    const bnd = new Map(bounds.map((b) => [b.id, b]));
    const fe = new Map<string, string>();
    for (const e of doc.graph.edges)
      if (e.edge_type === "has_first_epoch" && !fe.has(e.source)) fe.set(e.source, e.target);
    for (const n of nodes) {
      if (n.node_type !== "document") continue;
      const dd = documentDating(doc, n.id, bounds);
      // MICRO-PULIZIA p.7 · the date lives in its PROPERTY («Dating of the
      // document»); a `data.absolute_time_start` beside it is the GraphML
      // importer's copy. One cure, «Move the date into its property»: no
      // property → made with that value; the same value → the copy goes; two
      // values → which one to keep is asked (the cure is a choice of the two)
      if (dd.dataValue) {
        const differ = !!dd.propertyValue && dd.propertyValue !== dd.dataValue
          && Number(dd.propertyValue) !== Number(dd.dataValue);
        const mv = fx.moveDocDate;
        if (differ)
          push({ node: n.id, sev: "warn", rule: "chronology",
                 txt: t("issues.docDateMismatch", { d: name(n.id), p: dd.propertyValue, v: dd.dataValue }),
                 ...(mv ? { fix: { kind: "pick" as const, placeholder: mv.label,
                     options: [{ value: dd.propertyValue, label: t("issues.keepPropertyDate", { v: dd.propertyValue }) },
                               { value: dd.dataValue, label: t("issues.keepDataDate", { v: dd.dataValue }) }],
                     run: (v: string) => mv.run(n.id, v) } }
                    : fx.alignDocDate ? { fix: { kind: "button" as const, label: fx.alignDocDate.label,
                     run: () => fx.alignDocDate!.run(n.id, dd.propertyValue) } } : {}) });
        else
          push({ node: n.id, sev: "info", rule: "chronology",
                 txt: t(dd.propertyValue ? "issues.docDateCopy" : "issues.docDateNoProperty", { d: name(n.id), v: dd.dataValue }),
                 ...(mv ? { fix: { kind: "button" as const, label: mv.label, run: () => mv.run(n.id, dd.dataValue) } } : {}) });
      }
      // 2 · the year is outside the epoch it declares
      const de = dd.declaredEpoch ? bnd.get(dd.declaredEpoch) : undefined;
      if (dd.year != null && de && (dd.year < de.lo || dd.year > de.hi)) {
        const options = bounds.filter((b) => dd.year! >= b.lo && dd.year! <= b.hi)
          .map((b) => ({ value: b.id, label: `${name(b.id)} (${b.lo}–${b.hi})` }));
        push({ node: n.id, sev: "warn", rule: "chronology",
               txt: t("issues.docYearOutside", { d: name(n.id), y: String(dd.year), e: name(de.id),
                                                 lo: String(de.lo), hi: String(de.hi) }),
               ...(fx.redate && options.length ? { fix: { kind: "pick" as const,
                   placeholder: t("issues.fixDateIn"), options, run: (v: string) => fx.redate!(n.id, v) } } : {}) });
      }
      // 3 · its activity group stands in another epoch: the document stays in
      //     its own, the membership is drawn as an edge
      if (!dd.epoch) continue;
      const mine = topEpochOf(doc, dd.epoch);
      for (const e of doc.graph.edges) {
        if (e.source !== n.id || e.edge_type !== "is_in_activity") continue;
        const ge = fe.get(e.target);
        if (!ge || topEpochOf(doc, ge) === mine) continue;
        const group = e.target;
        // a drawing saved by the old rule still has it in the group's lane: the
        // positions are intent and are not moved on opening (a Layout moves
        // every one of them, measured) — the cure is the Layout, which places it
        const drawn = src.drawnLane?.(n.id);
        const stale = !!drawn && drawn !== mine;
        push({ node: n.id, sev: "warn", rule: "chronology",
               txt: t(stale ? "issues.docGroupEpochStale" : "issues.docGroupEpoch",
                      { d: name(n.id), e: name(dd.epoch), g: name(group), ge: name(ge) }),
               ...(stale && src.relayout ? { fix: { kind: "button" as const, label: src.relayout.label, run: src.relayout.run } }
                 : fx.leaveGroup ? { fix: { kind: "button" as const, label: fx.leaveGroup.label,
                   run: () => fx.leaveGroup!.run(n.id, group) } } : {}) });
      }
    }
  }
  // ── MICRO-AUTORI-LAYOUT · an author stands in the epoch of its date ───────
  // (`doc-dating.entityEpoch`, em-core's lane): a drawing saved before the rule
  // still has it elsewhere — the positions are intent, the cure is the Layout
  if (src.drawnLane) {
    const bounds = epochBounds(doc);
    const byId = new Map(doc.graph.nodes.map((x) => [x.id, x]));
    for (const n of nodes) {
      if (n.node_type !== "author" && n.node_type !== "author_ai") continue;
      const ee = entityEpoch(doc, n.id, bounds, byId);
      if (!ee.epoch || ee.rule === "declared") continue;
      const drawn = src.drawnLane(n.id);
      if (!drawn || topEpochOf(doc, drawn) === topEpochOf(doc, ee.epoch)) continue;
      push({ node: n.id, sev: "warn", rule: "chronology",
             txt: t("issues.authorEpochStale", { a: name(n.id), y: String(ee.year), e: name(ee.epoch), d: name(drawn) }),
             ...(src.relayout ? { fix: { kind: "button" as const, label: src.relayout.label, run: src.relayout.run } } : {}) });
    }
  }
  // ── the datamodel: diagnostics already computed, and the socket check ─────
  for (const d of src.diagnostics ?? []) {
    // CAMPAGNA · a connection degraded to generic_connection: said with where it
    // came from (the GraphML edge, when the em.json kept its id), and corrected
    // with a relation the datamodel admits between the two types — either way
    // round, since a yEd arrow is only a line style
    if (d.edgeId && d.targetId && (d.candidates || d.reverse)) {
      const sT = anyById.get(d.nodeId)?.node_type, dT = anyById.get(d.targetId)?.node_type;
      const via = !fx.viaExtractor ? null
        : fx.viaExtractor.between(sT, dT) ? [d.nodeId, d.targetId]
        : fx.viaExtractor.between(dT, sT) ? [d.targetId, d.nodeId] : null;
      if (via) {
        const edgeId = d.edgeId;
        push({ node: d.nodeId, sev: "warn", rule: "datamodel",
               txt: t(d.origin ? "issues.degradedFrom" : "issues.degraded",
                      { s: name(d.nodeId), d: name(d.targetId), origin: d.origin ?? "" }),
               fix: { kind: "button" as const, label: fx.viaExtractor!.label,
                      run: () => fx.viaExtractor!.run(edgeId, via[0], via[1]) } });
        continue;
      }
      const options = [
        ...(d.candidates ?? []).map((e) => ({ value: `${e}|`, label: label(e), group: t("issues.fixSameWay") })),
        ...(d.reverse ?? []).map((e) => ({ value: `${e}|rev`, label: `← ${label(e)}`, group: t("issues.fixReverse") })),
      ];
      const edgeId = d.edgeId;
      push({ node: d.nodeId, sev: "warn", rule: "datamodel",
             txt: t(d.origin ? "issues.degradedFrom" : "issues.degraded",
                    { s: name(d.nodeId), d: name(d.targetId), origin: d.origin ?? "" }),
             ...(fx.retype && options.length ? { fix: { kind: "pick" as const, placeholder: t("issues.fixRelation"), options,
                 run: (v: string) => { const [e, rev] = v.split("|"); fx.retype!(edgeId, e, rev === "rev"); } } } : {}) });
      continue;
    }
    push({ node: d.nodeId, sev: "warn", rule: "datamodel", txt: d.message });
  }
  if (src.edgeAllowed)
    for (const e of doc.graph.edges ?? []) {
      const et = e.edge_type ?? "";
      if (!et || SOCKET_EXEMPT.has(et)) continue;
      const s = byId.get(e.source);
      const d = byId.get(e.target);
      if (!s || !d) continue;
      if (src.edgeAllowed(et, s.node_type, d.node_type) === false)
        push({ node: s.id, sev: "warn", rule: "datamodel",
               txt: t("issues.socket", { s: name(s.id), e: et, d: name(d.id), dt: d.node_type }) });
    }

  // ── CAMPAGNA · the same `type` and `name` twice: units, documents and
  //    extractors. Properties are left out — they carry the same name BY
  //    CONSTRUCTION («Material» 55 times in TempluMare). The fix is a new name.
  const twins = new Map<string, string[]>();
  for (const n of nodes) {
    const nm = String(n.name ?? "").trim();
    if (!nm || !(src.isUnit(n.node_type) || n.node_type === "document" || n.node_type === "extractor")) continue;
    if (src.namedByConstruction?.(n.node_type)) continue;
    const k = `${n.node_type}\u0000${nm}`;
    (twins.get(k) ?? twins.set(k, []).get(k)!).push(n.id);
  }
  const dupNamed = new Set<string>();
  for (const ids of twins.values()) {
    if (ids.length < 2) continue;
    for (const id of ids) {
      dupNamed.add(id);
      const n = byId.get(id)!;
      push({ node: id, sev: "warn", rule: "dupname",
             txt: t("issues.dupName", { n: name(id), k: String(ids.length - 1), type: n.node_type,
                                        d: String(n.description ?? "").slice(0, 60) }),
             ...(fx.rename ? { fix: { kind: "rename" as const, value: String(n.name ?? ""), label: fx.rename.label,
                                      run: (v: string) => fx.rename!.run(id, v) } } : {}) });
    }
  }

  // ── naming (NAME1): a duplicate is a warning, a malformed name a hint ─────
  for (const [id, st] of src.names ?? []) {
    if (!byId.has(id) || st.status === "ok") continue;
    // the same type AND name is said once, by the rule above (with its fix)
    if (st.status === "dup" && dupNamed.has(id)) continue;
    // RIFINITURE · an extractor named before the rule: information, with the
    // rename one click away — never applied on its own
    if (st.outOfRule && st.status === "warn") {
      const r = src.renameRule;
      push({ node: id, sev: "info", rule: "naming",
             txt: t("issues.nameRule", { n: name(id), s: st.suggestion ?? "" }),
             ...(r ? { action: { label: r.label, run: () => r.run([id]) },
                       bulk: { key: "name-rule", label: r.bulkLabel, run: r.run } } : {}) });
      continue;
    }
    // MICRO-FOTO-DOCUMENTI-BBOX C · a document out of the series D.nn: said in
    // words, with the name proposed and the rename (s3Dgraphy's rule)
    if (st.status === "warn" && byId.get(id)?.node_type === "document" && name(id)) {
      const r = src.docSeries;
      push({ node: id, sev: "info", rule: "naming",
             txt: t("issues.docSeries", { n: name(id), s: st.suggestion ?? "" }),
             ...(r ? { action: { label: r.label, run: () => r.run([id]) },
                       bulk: { key: "doc-series", label: r.bulkLabel, run: r.run } } : {}) });
      continue;
    }
    push({ node: id, sev: st.status === "dup" ? "warn" : "info", rule: "naming",
             txt: `${name(id)}: ${st.reason ?? t(st.status === "dup" ? "issues.nameDup" : "issues.nameWarn")}` });
  }

  // ── hints that cost nothing: a unit with no property, an extractor with no
  //    author (the desk's two «suggerimenti») ───────────────────────────────
  const hasOut = new Map<string, Set<string>>();
  for (const e of doc.graph.edges ?? []) {
    const set = hasOut.get(e.source) ?? new Set<string>();
    set.add(e.edge_type ?? "");
    hasOut.set(e.source, set);
  }
  // MICRO-RITOCCHI-CHIARI p.8 · in the Matrix's order (the newest first, phases under their epoch)
  const epochs = epochsInTreeOrder(doc, nodes.filter((n) => n.node_type === "EpochNode"))
    .map(({ node: n, depth }) => ({ value: n.id, label: `${"\u2003".repeat(depth)}${name(n.id)}` }));
  // MICRO-RITOCCHI-CHIARI p.2c · an extractor with no `has_author` of its own
  // INHERITS one: s3Dgraphy's author rule (resolvers/builtin_rules.AUTHOR_RULE,
  // read by property_resolver.resolve_with_source) walks node → its epochs
  // (has_first_epoch / survive_in_epoch → has_author) → the graph (the author
  // members of the graph-scope paradata group). The hint is owed only when no
  // level answers.
  const authorTypes = new Set(["author", "author_ai"]);
  const typeOf = new Map(nodes.map((n) => [n.id, String(n.node_type)]));
  const authoredBy = (id: string) => (doc.graph.edges ?? []).some((e) => e.source === id && e.edge_type === "has_author");
  let graphAuthor: boolean | null = null;
  const graphScopeAuthor = (): boolean => {
    if (graphAuthor != null) return graphAuthor;
    const roots = new Set(nodes.filter((n) => n.node_type === "graph").map((n) => n.id));
    const pdgs = new Set((doc.graph.edges ?? []).filter((e) => roots.has(e.source) && e.edge_type === "has_paradata_nodegroup").map((e) => e.target));
    graphAuthor = (doc.graph.edges ?? []).some((e) => e.edge_type === "is_in_paradata_nodegroup" && pdgs.has(e.target)
      && authorTypes.has(typeOf.get(e.source) ?? ""));
    return graphAuthor;
  };
  const authorInScope = (id: string): boolean => {
    if (hasOut.get(id)?.has("has_author")) return true;
    const eps = (doc.graph.edges ?? []).filter((e) => e.source === id && (e.edge_type === "has_first_epoch" || e.edge_type === "survive_in_epoch"));
    if (eps.some((e) => authoredBy(e.target))) return true;
    return graphScopeAuthor();
  };
  // MICRO-PT148 · an event with a date has its epoch: nothing is missing
  const events = eventEpochs(doc);
  for (const n of nodes) {
    if (src.isUnit(n.node_type) && !hasOut.get(n.id)?.has("has_first_epoch") && !events.has(n.id))
      push({ node: n.id, sev: "warn", rule: "epoch",
             txt: t("issues.noEpoch", { n: name(n.id) }),
             ...(fx.assignEpoch && epochs.length ? { fix: { kind: "pick" as const, placeholder: t("issues.fixEpoch"),
                 options: epochs, run: (v: string) => fx.assignEpoch!(n.id, v) } } : {}) });
    // DEV29 A9b · a continuity node (BR) marks where a unit's life ends: it has
    // no properties to document, so «no documented property» was 8 false
    // positives on San Pietro, all named «continuity_node»
    if (src.isUnit(n.node_type) && !src.namedByConstruction?.(n.node_type)
        && !hasOut.get(n.id)?.has("has_property"))
      push({ node: n.id, sev: "info", rule: "paradata",
             txt: t("issues.noProps", { n: name(n.id) }),
             ...(fx.addProperty ? { fix: { kind: "button" as const, label: fx.addProperty.label,
                                           run: () => fx.addProperty!.run(n.id) } } : {}) });
    if (n.node_type === "extractor" && !authorInScope(n.id))
      push({ node: n.id, sev: "info", rule: "author",
             txt: t("issues.noAuthor", { n: name(n.id) }),
             ...(fx.itsMe ? { fix: { kind: "button" as const, label: fx.itsMe.label,
                                     run: () => fx.itsMe!.run(n.id) } } : {}) });
  }

  // ── MICRO-A-PROPRIO-EREDITATO · own or inherited ─────────────────────────
  // an epoch edge the rule makes useless (a servile follows its master, a unit
  // lives by its continuity): said, with «Pulisci» for many at once; a unit's
  // survival the rule does not reach is to be READ, never cleaned by itself
  if (src.inheritance) {
    const ih = src.inheritance;
    const eps = (xs: string[]): string => xs.map(ih.epochName).join(", ");
    for (const r of ih.redundant) {
      const contra = r.kind === "survive_contradicting";
      const vars = { epochs: eps(r.epochs) };
      const said = t(contra ? "pv.contradicting" : r.kind === "servile_differs" ? "pv.servileDiffers" : "pv.redundant", vars);
      const follows = !contra && r.kind !== "servile_differs" && r.master_name ? " — " + t("pv.followsMaster", { master: r.master_name }) : "";
      push({ node: r.id, sev: contra || r.kind === "servile_differs" ? "warn" : "info", rule: "inherit",
             txt: r.name + ": " + said + follows,
             ...(!contra && ih.clean ? {
               fix: { kind: "button" as const, label: t("pv.clean"), run: () => ih.clean!([r.id]) },
               bulk: { key: "inherit-clean", label: (n: number) => `${t("pv.clean")} (${n})`, run: (ids: string[]) => ih.clean!(ids) } } : {}) });
    }
    // the Matrix with every node on: a node drawn in a lane that is none of the
    // epochs it is attributed to (own or inherited) — the positions are intent,
    // the cure is the Layout
    if (src.drawnLane && ih.attributed) {
      // models, containers and proxy shapes are not put in a lane by the Matrix
      // (their stored position is the engine's trailing row): not judged here
      const offLane = new Set(["EpochNode", "representation_model", "representation_model_doc", "representation_model_sf",
                               "RepresentationModelNodeGroup", "semantic_shape"]);
      for (const n of nodes) {
        if (offLane.has(n.node_type)) continue;
        const drawn = src.drawnLane(n.id);
        if (!drawn) continue;
        const eps = ih.attributed(n.id);
        if (!eps.length) continue;
        const tops = new Set(eps.map((e) => topEpochOf(doc, e)));
        if (tops.has(topEpochOf(doc, drawn))) continue;
        push({ node: n.id, sev: "info", rule: "dating",
               txt: t("pv.w.lane", { n: name(n.id), d: name(drawn), e: eps.map(ih.epochName).join(", ") }),
               ...(src.relayout ? { fix: { kind: "button" as const, label: src.relayout.label, run: src.relayout.run } } : {}) });
      }
    }
    for (const w of ih.dating) {
      const cure = w.fix === "move_to_document_epoch" && w.epoch && ih.moveToDocumentEpoch
        ? { label: t("pv.w.fixDocEpoch"), key: "dating-doc", run: (ids: string[]) => ih.moveToDocumentEpoch!(ids) }
        : w.fix === "follow_container" && ih.followContainer
          ? { label: t("pv.w.fixFollow"), key: "dating-follow", run: (ids: string[]) => ih.followContainer!(ids) }
          : w.fix === "clean" && ih.clean ? { label: t("pv.clean"), key: "inherit-clean", run: (ids: string[]) => ih.clean!(ids) } : null;
      push({ node: w.id, sev: "warn", rule: w.rule.startsWith("range_") ? "range" : "dating", txt: t("pv.w." + w.rule) + ": " + w.message,
             ...(cure ? { fix: { kind: "button" as const, label: cure.label, run: () => cure.run([w.id]) },
                          bulk: { key: cure.key, label: (n: number) => `${cure.label} (${n})`, run: cure.run } } : {}) });
    }
  }

  // ── MICRO-PT150 · the date of a unit and its first epoch do not agree ─────
  // The Matrix draws a unit in its `has_first_epoch`: the date moves nothing, so
  // the two are said, with the two cures in one menu
  const records = src.time?.records ? standingRecords(src.time.records, doc.graph.edges ?? []) : null;
  for (const r of records ? records.filter((x) => x.code === DATE_OUTSIDE_FIRST_EPOCH).map(outsideOf) : src.unitDates?.rows ?? []) {
    if (!src.unitDates) break;
    const ud = src.unitDates!;
    const span = (lo: number | null, hi: number | null): string => `${lo ?? "…"}–${hi ?? "…"}`;
    const vars = { n: name(r.unit), y: String(r.year), e: name(r.epoch), b: span(r.lo, r.hi) };
    const toEpoch = t("issues.unitDateEpoch"), toDate = t("issues.unitDateDate");
    push({ node: r.unit, sev: "warn", rule: "dating",
           txt: t(r.quale === "absolute_time_start" ? "issues.unitStartOutside" : "issues.unitEndBefore", vars),
           fix: { kind: "pick", placeholder: t("issues.unitDateFix"),
                  options: [...r.holding.map((e) => ({ value: `epoch:${e}`, label: name(e), group: toEpoch })),
                            { value: "date", label: t("issues.unitDateAsk", { y: String(r.year) }), group: toDate }],
                  run: (v: string) => { if (v === "date") ud.changeDate(r); else if (v.startsWith("epoch:")) ud.moveTo(r.unit, v.slice(6)); } } });
  }

  // ── G1 · cycles: the order of the Matrix cannot be drawn ─────────────────
  // MICRO-PT124 §4 · from the warning to the relations of the cycle, one to
  // take away: each relation between two consecutive units of the road
  const rx = fx.removeRelation;
  const cycleCure = (ring: string[]): IssueFix | undefined => {
    if (!rx) return undefined;
    const options: Array<{ value: string; label: string }> = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      for (const e of doc.graph.edges ?? []) {
        if (!e.id || ((e.attributes ?? {}) as Record<string, unknown>).removed) continue;
        // MICRO-PT133 p.8 · a relation in time between the two, either way round (an inverse — is_before,
        // is_cut_by… — goes from the older to the newer)
        if (((e.source === a && e.target === b) || (e.source === b && e.target === a)) && relationKind(e.edge_type) !== null
            && (ring.length > 2 || i === 0))
          if (!options.some((o) => o.value === e.id))
            options.push({ value: e.id, label: `${name(e.source)} — ${rx.edgeLabel(String(e.edge_type ?? ""))} → ${name(e.target)}` });
      }
    }
    return options.length ? { kind: "pick", placeholder: rx.placeholder, options, run: (v: string) => rx.run(v) } : undefined;
  };
  for (const r of records ?? []) {
    if (r.code === DATE_OUTSIDE_FIRST_EPOCH) continue;
    const T = src.time!;
    const chainOf = [...new Set(r.nodes)];
    push({ node: r.node, sev: r.level === "error" ? "error" : "warn", rule: "cycle", txt: T.italian ? r.message : r.message_en,
           action: { label: T.showLabel, run: () => T.show(chainOf) },
           ...(r.cures.length ? { fix: { kind: "pick" as const, placeholder: T.cureLabel,
             options: r.cures.map((c, i) => ({ value: String(i), label: `${T.italian ? c.label : c.label_en}${c.resolves === false ? ` ${T.notEnough}` : ""}` })),
             run: (v: string) => { const c = r.cures[Number(v)]; if (c) T.cureOf(r, c); } } } : {}) });
  }
  for (const c of records ? [] : orderContradictions(nodes, doc.graph.edges ?? [])) {
    const fix = cycleCure(c.nodes);
    if (c.kind === "cycle")
      push({ node: c.nodes[0], sev: "warn", rule: "cycle",
             txt: t("issues.cycle", { path: [...c.nodes, c.nodes[0]].map(name).join(" → "), k: String(c.nodes.length) }),
             ...(fix ? { fix } : {}) });
    else
      push({ node: c.nodes[0], sev: "warn", rule: "cycle",
             txt: t("issues.sameTimeOrdered", { a: name(c.nodes[0]), b: name(c.nodes[1]) }),
             ...(fix ? { fix } : {}) });
  }

  // ── DEV29 B2 → DEV30 D3 · the same lot, two events NOT linked ───────────
  for (const tw of twinAcquisitions(nodes, doc.graph.edges ?? [])) {
    const m = fx.linkEvents;
    push({ node: tw.later, sev: "warn", rule: "twin",
           txt: t("issues.twinEvents", { a: name(tw.later), b: name(tw.earlier), n: String(tw.members) }),
           ...(m ? { fix: { kind: "button" as const, label: t("issues.twinLink", { a: name(tw.later), b: name(tw.earlier) }),
                            run: () => m.run(tw.later, tw.earlier) } } : {}) });
  }

  // ── DEV29 B8 · the addresses, the georeference, what is declared missing ──
  for (const i of addressIssues(nodes, t, fx.setUrl)) push(i);
  const geo = georeferenceIssue(nodes, t, fx.readShift);
  if (geo) push(geo);
  const crs = fx.crsProposal?.();
  if (crs) push({ node: crs.node, sev: "warn", rule: "georef", txt: crs.txt, fix: { kind: "button" as const, label: crs.label, run: crs.run } });
  for (const n of nodes) {
    const d = (n.data ?? {}) as Record<string, unknown>;
    if (d.missing === true || d.missing === "true")
      push({ node: n.id, sev: "warn", rule: "missing", txt: t("issues.missing", { n: name(n.id) }) });
  }

  // ── MICRO-PT109 §3 · units NAMED by edges and absent from the graph (StratiField's
  //    series on US 42 in a room that holds only US 1): said, never invented —
  //    the row lets the person see the files; creating the unit is their gesture
  for (const a of absentUnits(doc.graph as never)) {
    const parts: string[] = [];
    if (a.photos.length) parts.push(t(a.photos.length === 1 ? "pt109.onePhoto" : "pt109.nPhotos", { n: String(a.photos.length) }));
    if (a.models.length) parts.push(t(a.models.length === 1 ? "pt109.oneModel" : "pt109.nModels", { n: String(a.models.length) }));
    if (a.others.length) parts.push(t(a.others.length === 1 ? "pt109.oneFile" : "pt109.nFiles", { n: String(a.others.length) }));
    const what = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} ${t("pt109.and")} ${parts[parts.length - 1]}` : parts[0] ?? "";
    push({ node: "", sev: "warn", rule: "absent", txt: t("pt109.absent", { u: a.id, what }),
           ...(fx.showAbsent ? { fix: { kind: "button" as const, label: fx.showAbsent.label, run: () => fx.showAbsent!.run(a.id) } } : {}) });
  }

  // ── MICRO-LG11 · a unit WITHOUT a number: declared (node datamodel 1.6.55,
  //    `data.unnumbered`) or a name that holds no number at all (X_TOPSOIL) —
  //    s3Dgraphy's diagnostics.unnumbered_hints. A warning, never a fix: the
  //    number is assigned by a person. The continuity node (BR) is named by
  //    convention and is not listed. MICRO-LG13: only the DECLARED unit is
  //    kept out of pyArchInit (by s3Dgraphy); a name without digits goes with
  //    its name, and its warning is a question («assegnarne uno?»).
  for (const n of nodes) {
    if (!src.isUnit(n.node_type) || n.node_type === "BR") continue;
    const d = (n.data ?? {}) as Record<string, unknown>;
    if (d.unnumbered === true || d.unnumbered === "true")
      push({ node: n.id, sev: "warn", rule: "unnumbered", txt: t("issues.unnumbered", { n: name(n.id) }) });
    else if (String(n.name ?? "").trim() && !/\d/.test(String(n.name)))
      push({ node: n.id, sev: "warn", rule: "unnumbered", txt: t("issues.unnumberedName", { n: name(n.id) }) });
  }

  // ── CATENA · reading from a unit: a hint when the unit lacks the property ──
  for (const h of src.sourceHints ?? [])
    push({ node: h.extractor, sev: "info", rule: "paradata",
           txt: t("issues.sourceHint", { x: h.extractor_name, u: h.unit_name, p: h.property_name }) });

  // ── TRADUZIONI · what waits for a person, and why — ONE rule «verify» for
  //    AI content, a requested review, and a translation to realign. The fix
  //    of a translation is the facing text; «✓ Verify» signs what a signature
  //    can close (AI, review) — never «da riallineare», which only an updated
  //    translation closes.
  const review: ReviewIssueRow[] = src.review ?? (src.aiNodes ?? []).map((a): ReviewIssueRow => ({
    node: a.node, name: a.name, node_type: "", reasons: ["ai"], via: a.via }));
  for (const r of review) {
    const v = src.verifyAi;
    const signable = r.reasons.includes("ai") || r.reasons.includes("review_requested");
    const isTr = !!r.of;
    const of = isTr ? name(r.of!) : (r.name || r.node);
    const lang = r.lang ?? "";
    const why = r.reasons.includes("stale") ? (isTr ? "issues.trStale" : "")
      : r.reasons.includes("ai") ? (isTr ? "issues.trAi" : r.via === "has_author" ? "issues.aiAuthor" : "issues.aiNode")
      : (isTr ? "issues.trReview" : "issues.review");
    push({ node: isTr ? r.of! : r.node, sev: r.reasons.includes("review_requested") && r.reasons.length === 1 ? "info" : "warn",
           rule: "verify", txt: t(why || "issues.aiNode", { n: of, lang }),
           ...(v && signable ? { action: { label: v.label, run: () => v.run([r.node]) },
                                 bulk: { key: "verify", label: v.bulkLabel, run: v.run } } : {}),
           ...(isTr && src.openFacing ? { fix: { kind: "button" as const, label: src.openFacing.label,
                                                  run: () => src.openFacing!.run(r.node) } } : {}) });
  }

  // ── TIPS · texts with no language at all: the study does not declare one ──
  if (src.untagged && src.untagged.count > 0) {
    const u = src.untagged;
    push({ node: "", sev: "info", rule: "language", txt: t("issues.untagged", { k: String(u.count) }),
           fix: { kind: "pick", placeholder: u.placeholder, options: u.options, run: u.run } });
  }
  if (src.recognised && src.recognised.count > 0) {
    const r = src.recognised;
    push({ node: "", sev: "info", rule: "language", txt: t("issues.langRecognised", { k: String(r.count), s: r.summary }),
           fix: { kind: "button", label: r.label, run: r.run } });
  }

  // ── COLLEGARE · the story: an AI paragraph no person validated is a warning
  //    (rule `ai`, as for a node), until somebody signs it. One per chapter.
  for (const n of nodes) {
    if (n.node_type !== "narrative") continue;
    const chapters = ((n.data ?? {}) as { chapters?: { title?: string; blocks?: {
      block_type?: string; ai_generated?: boolean; validated_by?: string | null }[] }[] }).chapters ?? [];
    chapters.forEach((c) => {
      const k = (c.blocks ?? []).filter((b) =>
        (b.block_type ?? "prose") === "prose" && b.ai_generated && !b.validated_by).length;
      if (k) push({ node: n.id, sev: "warn", rule: "verify",
                    txt: t("issues.aiProse", { n: name(n.id), ch: String(c.title ?? ""), k: String(k) }) });
    });
  }
  // DEV30 D6 · the library's rows LAST: they arrive later (the bridge answers
  // after the first render), and pushed earlier they would renumber the ids
  // of the rows already on screen — a Fix button then names a row that moved
  for (const w of src.library ?? [])
    push({ node: w.node, sev: "warn", rule: "library", txt: w.txt });
  // FONTE · the reasoning's diagnostics, the library's too (they arrive with it)
  for (const i of reasoningIssues(src, name)) push(i);
  for (const c of src.proxyChanged ?? [])
    push({ node: c.node, sev: "warn", rule: "proxy", txt: c.txt, fix: { kind: "button" as const, label: c.label, run: c.run } });
  for (const c of src.boxDiffers ?? []) push({ node: c.node, sev: "warn", rule: "proxy", txt: c.txt });
  // MICRO-PT98 · a changed_from drawn the other way (the library's reading,
  // with the library's rows): «turn the arrow», one undo step, the user decides
  for (const r of src.chainReversed ?? []) {
    const edge = (doc.graph.edges ?? []).find((e) => e.id === r.edge_id);
    if (!edge) continue;
    const epoch = (id: string | undefined, y: number | undefined): string =>
      `${id ? name(id) : "?"}${y != null ? `, ${y}` : ""}`;
    push({ node: r.new, sev: "warn", rule: "chain",
           txt: t("issues.chainReversed", { n: name(r.new), o: name(r.original),
                                            ne: epoch(r.new_epoch, r.new_start), oe: epoch(r.original_epoch, r.original_start) }),
           ...(fx.retype ? { fix: { kind: "button" as const, label: t("issues.fixTurnArrow"),
                                    run: () => fx.retype!(r.edge_id, edge.edge_type ?? r.edge_type, true) } } : {}) });
  }
  // MICRO-U · the vocabulary's two rules, after the library's: the installed
  // list arrives from the bridge later still
  if (src.vocabulary) {
    const v = src.vocabulary;
    for (const r of vocabularyRows(nodes, v.installed, v.embedded)) {
      if (r.rule === RULE_UNCONTROLLED)
        push({ node: r.node, sev: "info", rule: RULE_UNCONTROLLED,
               txt: t("issues.uncontrolled", { n: name(r.node), v: r.value }),
               ...(v.link ? { fix: { kind: "button" as const, label: v.link.label, run: () => v.link!.run(r.node) } } : {}) });
      else
        push({ node: r.node, sev: "warn", rule: RULE_MISSING,
               txt: t("issues.vocabMissing", { n: name(r.node), v: r.value, voc: r.vocabulary ?? "?" }),
               ...(v.install ? { fix: { kind: "button" as const, label: v.install.label, run: () => v.install!.run(r.vocabulary ?? "") } } : {}) });
    }
  }
  // MICRO-PT13 (PT10) · «scala incoerente»: a pattern inside a container
  // whose scale is not wider than its own (⌥+drag allows it; Revision says it)
  if (LAB && src.patternScales?.length) {
    const sc = src.patternScales;
    const scaleOf = (id: string): string | null => {
      const n = byId.get(id);
      if (n?.node_type !== "FunctionalUnitNodeGroup") return null;
      const v = (n.data as Record<string, unknown> | undefined)?.scale;
      return typeof v === "string" && sc.includes(v) ? v : null;
    };
    for (const e of doc.graph.edges ?? []) {
      if (e.edge_type !== "is_in_functional_unit") continue;
      const a = scaleOf(e.source), b = scaleOf(e.target);
      if (!a || !b || sc.indexOf(a) > sc.indexOf(b)) continue;
      push({ node: e.source, sev: "warn", rule: "pattern-scale",
             txt: t("pt13.scaleIncoherent", { a: name(e.source), sa: t(`fm.scale.${a}`),
                                              b: name(e.target), sb: t(`fm.scale.${b}`) }) });
    }
  }
  return out;
}

/**
 * FONTE · the rows of the reasoning between properties: the library's records,
 * in its words (`reasoning.<code>` of the translations), each on the node a
 * person acts on — the extractor that read (`source_changed`,
 * `source_removed`), the first property of a cycle, the property with two
 * owners — with its cures.
 */
function reasoningIssues(src: IssueSources, name: (id: string) => string): Array<Omit<Issue, "id">> {
  const out: Array<Omit<Issue, "id">> = [];
  const w = src.reasoningWord ?? ((word: string) => word);
  const c = src.reasoningCures ?? {};
  const str = (v: unknown): string => (v === null || v === undefined ? "—" : String(v));
  for (const r of src.reasoning ?? []) {
    const head = w(r.code, "label");
    if (r.code === "source_changed" && r.node) {
      const unit = r.unit_name ?? "?";
      out.push({ node: r.node, sev: "warn", rule: "reasoning",
        txt: `${head}: ${name(r.node)} — ${w("source_changed", "description",
          { unit, property: str(r.property_name), read: str(r.read), current: str(r.current) })}`,
        ...(c.keep ? { action: { label: c.keep.label, run: () => c.keep!.run(r.node!, String(r.master ?? ""), str(r.current)) } } : {}),
        ...(c.reread ? { fix: { kind: "button" as const, label: c.reread.label, run: () => c.reread!.run(r.node!) } } : {}) });
    } else if (r.code === "source_removed" && r.node) {
      const source = r.source && r.source_kind === "property" ? name(r.source) : str(r.source_name);
      out.push({ node: r.node, sev: "warn", rule: "reasoning",
        txt: `${head}: ${name(r.node)} — ${w("source_removed", "description", { source, value: str(r.value) })}`,
        ...(c.goTo && r.source ? { fix: { kind: "button" as const, label: c.goTo.label, run: () => c.goTo!.run(r.source!) } } : {}) });
    } else if (r.code === "reasoning_cycle" && r.properties?.length) {
      const chain = [...r.properties, r.properties[0]].map(name).join(" → ");
      out.push({ node: r.properties[0], sev: "warn", rule: "reasoning",
        txt: `${head}: ${w("reasoning_cycle", "description", { chain })}` });
    } else if (r.code === "undeclared_owners" && r.property) {
      const owners = r.owners ?? [];
      const d = c.declare;
      out.push({ node: r.property, sev: "warn", rule: "reasoning",
        txt: `${head}: ${w("undeclared_owners", "description",
          { property: name(r.property), n: String(owners.length), owners: owners.map(name).join(", ") })}`,
        ...(c.duplicate ? { action: { label: c.duplicate.label, run: () => c.duplicate!.run(r.property!) } } : {}),
        ...(d ? { fix: { kind: "pick" as const, placeholder: d.placeholder,
                         options: owners.map((o) => ({ value: o, label: name(o), group: d.label })),
                         run: (v: string) => d.run(r.property!, v) } } : {}) });
    }
  }
  return out;
}

/**
 * DEV29 B2 · two acquisitions that produced EXACTLY the same files are one lot
 * with two events — measured on San Pietro: the drone's 71 stamps (download,
 * 29 Sep 2026) had made their event («Acquisition», id = the stamps'
 * process_id), and the event declared on 1 Oct («Volo drone San Pietro», the
 * photos of 17 Feb 2018) produced the same 71 files beside it.
 *
 * DEV30 D3 (E.D., 2 Oct 2026) · they STAY TWO: two acts at two times, the
 * capture and the retrieval. What is wrong is only that they say nothing of
 * each other, so a pair is reported while neither cites the other, and the fix
 * writes the link — the LATER event cites the EARLIER (`dtc_had_input`, target
 * a DTCNode, which the datamodel admits). The act's date decides (`data.date`,
 * else `at`, else when the node was made); a tie, the id.
 */
export function actDateOf(n: EmNode | undefined): string {
  const d = (n?.data ?? {}) as Record<string, unknown>;
  for (const k of ["date", "at", "when", "start", "created_at"])
    if (typeof d[k] === "string" && (d[k] as string).trim()) return (d[k] as string).trim();
  return "\uffff";
}
export function twinAcquisitions(nodes: EmNode[], edges: Array<{ source: string; target: string; edge_type?: string }>):
    Array<{ later: string; earlier: string; members: number }> {
  const acq = new Map(nodes.filter((n) => n.node_type === "dtc_acquisition").map((n) => [n.id, n]));
  const outs = new Map<string, string[]>();
  const cites = new Set<string>();
  for (const e of edges) {
    if (e.edge_type === "dtc_had_output" && acq.has(e.source))
      (outs.get(e.source) ?? outs.set(e.source, []).get(e.source)!).push(e.target);
    if (e.edge_type === "dtc_had_input" && acq.has(e.source) && acq.has(e.target))
      cites.add(`${e.source}\u0000${e.target}`).add(`${e.target}\u0000${e.source}`);
  }
  const bySet = new Map<string, string[]>();
  for (const [a, ts] of outs) {
    const k = [...new Set(ts)].sort().join("\u0000");
    (bySet.get(k) ?? bySet.set(k, []).get(k)!).push(a);
  }
  const out: Array<{ later: string; earlier: string; members: number }> = [];
  for (const [k, ids] of bySet) {
    if (ids.length < 2) continue;
    const sorted = [...ids].sort((a, b) => actDateOf(acq.get(a)).localeCompare(actDateOf(acq.get(b))) || a.localeCompare(b));
    // each later event to the one before it: a chain, not a star
    for (let i = 1; i < sorted.length; i++)
      if (!cites.has(`${sorted[i]}\u0000${sorted[i - 1]}`))
        out.push({ later: sorted[i], earlier: sorted[i - 1], members: k.split("\u0000").length });
  }
  return out;
}

/** The address a node carries (`data.url`, or a top-level `url`), trimmed. */
function urlOf(n: EmNode): string {
  const d = (n.data ?? {}) as Record<string, unknown>;
  return String(d.url ?? (n as unknown as Record<string, unknown>).url ?? "").trim();
}

/** A path with `//` where one `/` was meant: at the start (`//DosCo/D.33.jpg`,
 *  measured on San Pietro) or inside the path — never the `//` of a scheme
 *  (`https://`, `file://`). Returns the corrected address, or null. */
export function doubleSlashFix(url: string): string | null {
  if (!url.includes("//")) return null;
  const m = /^([a-z][a-z0-9+.-]*:\/\/[^/]*)?(.*)$/i.exec(url);
  const head = m?.[1] ?? "";
  const rest = m?.[2] ?? url;
  if (!rest.includes("//")) return null;
  return head + rest.replace(/\/{2,}/g, "/");
}

/**
 * DEV29 B8 · two rules about addresses, both measured on the San Pietro GraphML
 * (1 Oct): D.32 pointed to `/DosCo/D.02.jpg` — the file of D.02 — and D.33 to
 * `//DosCo/D.33.jpg`. Documents only for «the same file»: the `_link` resource
 * the GraphML importer writes beside every document carries the same address by
 * construction. The double slash is said once per address, on the document when
 * there is one, and its fix corrects every node that carries it.
 */
export function addressIssues(nodes: EmNode[], t: IssueSources["t"],
                              setUrl?: IssueFixers["setUrl"]): Omit<Issue, "id">[] {
  const out: Omit<Issue, "id">[] = [];
  const nm = (n: EmNode): string => String(n.name || n.id);
  const byUrl = new Map<string, EmNode[]>();
  for (const n of nodes) {
    if (n.node_type !== "document") continue;
    const u = urlOf(n);
    if (!u) continue;
    const k = (doubleSlashFix(u) ?? u).toLowerCase();
    (byUrl.get(k) ?? byUrl.set(k, []).get(k)!).push(n);
  }
  for (const [, docs] of byUrl) {
    if (docs.length < 2) continue;
    for (const d of docs) {
      const others = docs.filter((x) => x !== d).map(nm).join(", ");
      out.push({ node: d.id, sev: "warn", rule: "address",
                 txt: t("issues.sameFile", { n: nm(d), o: others, u: urlOf(d) }) });
    }
  }
  const said = new Set<string>();
  const ordered = [...nodes.filter((n) => n.node_type === "document"), ...nodes.filter((n) => n.node_type !== "document")];
  for (const n of ordered) {
    const u = urlOf(n);
    const fixed = u ? doubleSlashFix(u) : null;
    if (!fixed || said.has(u)) continue;
    said.add(u);
    out.push({ node: n.id, sev: "warn", rule: "address",
               txt: t("issues.doubleSlash", { n: nm(n), u, f: fixed }),
               ...(setUrl ? { fix: { kind: "button" as const, label: t("issues.doubleSlashFix", { f: fixed }),
                                     run: () => setUrl.run(u, fixed) } } : {}) });
  }
  return out;
}

/** The georeference the graph declares, read off its GeoPositionNode as
 *  s3Dgraphy's `api.georeference_state` reads it (dev29 A6): `undeclared` (no
 *  node, or no epsg), `legacy_default` (EPSG:4326 with a zero shift — what every
 *  new graph and every imported GraphML carried, i.e. «WGS84 at 0,0»), else
 *  `declared`. */
export function georeferenceState(nodes: EmNode[]): "undeclared" | "declared" | "legacy_default" {
  const g = nodes.find((n) => n.node_type === "geo_position");
  if (!g) return "undeclared";
  const d = (g.data ?? {}) as Record<string, unknown>;
  const epsg = d.epsg == null || d.epsg === "" ? null : Number(String(d.epsg).replace(/^EPSG:+/i, ""));
  if (epsg == null || !Number.isFinite(epsg)) return "undeclared";
  const zero = ["shift_x", "shift_y", "shift_z"].every((k) => !Number(d[k] ?? 0));
  return epsg === 4326 && zero ? "legacy_default" : "declared";
}

/** DEV29 B8 · «Grafo non georiferito», with «Read a SHIFT.txt…» as its fix.
 *  `legacy_default` is a WARNING (it asserts WGS84 at 0,0, which is false);
 *  `undeclared` is information (an honest absence). Nothing is rewritten. */
export function georeferenceIssue(nodes: EmNode[], t: IssueSources["t"],
                                  readShift?: IssueFixers["readShift"]): Omit<Issue, "id"> | null {
  if (!nodes.some((n) => n.node_type !== "geo_position" && n.node_type !== "graph")) return null;
  const st = georeferenceState(nodes);
  if (st === "declared") return null;
  const g = nodes.find((n) => n.node_type === "geo_position");
  return { node: g?.id ?? "", sev: st === "legacy_default" ? "warn" : "info", rule: "georef",
           txt: t(st === "legacy_default" ? "issues.georefLegacy" : "issues.georefNone"),
           ...(readShift ? { fix: { kind: "button" as const, label: readShift.label, run: readShift.run } } : {}) };
}

/**
 * The unit an issue BELONGS to, for the outliner mark: the node itself when it
 * is a unit, else the unit whose paradata group holds it (an extractor, a
 * property), else nothing.
 */
export function unitOfIssue(doc: EmDocument, isUnit: (t: string | undefined) => boolean,
                            nodes: EmNode[]): (nodeId: string) => string | null {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const groupOwner = new Map<string, string>();   // paradata group → unit
  const inGroup = new Map<string, string>();      // member → paradata group
  for (const e of doc.graph.edges ?? []) {
    if (e.edge_type === "has_paradata_nodegroup") groupOwner.set(e.target, e.source);
    else if (e.edge_type === "is_in_paradata_nodegroup") inGroup.set(e.source, e.target);
  }
  return (id: string): string | null => {
    const n = byId.get(id);
    if (!n) return null;
    if (isUnit(n.node_type)) return id;
    const g = inGroup.get(id);
    const u = g ? groupOwner.get(g) : undefined;
    return u && isUnit(byId.get(u)?.node_type) ? u : null;
  };
}


/**
 * G1 · a contradiction in TIME, read off the data: a CYCLE of relations (A
 * after B after … after A — one of them is wrong), and a CONTEMPORANEITY
 * contradicted by an order (A same time as B, and A after … after B). Strongly
 * connected components (Tarjan), deterministic: a cycle is listed in node
 * order, from its first node, each step «comes after».
 *
 * MICRO-PT133 p.8 (E.D.'s proposal, 27 Dec 2026) · time is read as the
 * guardian reads it (`no-cycle.ts`, from the connections datamodel): an order
 * is an edge that implies `is_after` and its reverse read the other way round
 * («B is_before A» says what «A is_after B» says — the same fact told twice is
 * not a cycle), a contemporaneity is `has_same_time` and what implies it;
 * membership, epochs, paradata and `contrasts_with` order nothing. The layout
 * engine (`layered.rs`) keeps its own reading of the DRAWING (every directed
 * edge: source above target): where the two differ, the engine may draw an
 * inverse upwards without this warning (the report of PT133 says the case).
 */
export function orderContradictions(
  nodes: readonly EmNode[],
  edges: readonly { source: string; target: string; edge_type?: string; attributes?: unknown }[],
): Array<{ kind: "cycle" | "same_time"; nodes: string[] }> {
  const live = new Map(nodes.map((n, i) => [n.id, i]));
  const isEpoch = (id: string): boolean => nodes[live.get(id)!]?.node_type === "EpochNode";
  const adj: number[][] = nodes.map(() => []);
  const same: Array<[number, number]> = [];
  for (const e of edges) {
    if (((e.attributes ?? {}) as Record<string, unknown>).removed) continue;
    const a = live.get(e.source), b = live.get(e.target);
    if (a === undefined || b === undefined || a === b || isEpoch(e.source) || isEpoch(e.target)) continue;
    const k = relationKind(e.edge_type);
    if (!k) continue;
    if (k.kind === "same") same.push([a, b]);
    else if (k.sourceNewer) adj[a].push(b);
    else adj[b].push(a);
  }
  const out: Array<{ kind: "cycle" | "same_time"; nodes: string[] }> = [];
  // Tarjan, iterative
  const n = nodes.length;
  const index = new Int32Array(n).fill(-1), low = new Int32Array(n), onStack = new Uint8Array(n);
  const stack: number[] = [];
  let next = 0;
  const comp = new Int32Array(n).fill(-1);
  let ncomp = 0;
  for (let root = 0; root < n; root++) {
    if (index[root] !== -1) continue;
    const work: Array<[number, number]> = [[root, 0]];
    index[root] = low[root] = next++;
    stack.push(root);
    onStack[root] = 1;
    while (work.length) {
      const top = work[work.length - 1];
      const [v, i] = top;
      if (i < adj[v].length) {
        top[1]++;
        const w = adj[v][i];
        if (index[w] === -1) {
          index[w] = low[w] = next++;
          stack.push(w);
          onStack[w] = 1;
          work.push([w, 0]);
        } else if (onStack[w]) low[v] = Math.min(low[v], index[w]);
      } else {
        work.pop();
        if (work.length) { const p = work[work.length - 1][0]; low[p] = Math.min(low[p], low[v]); }
        if (low[v] === index[v]) {
          const members: number[] = [];
          let w: number;
          do { w = stack.pop()!; onStack[w] = 0; comp[w] = ncomp; members.push(w); } while (w !== v);
          if (members.length > 1) {
            members.sort((x, y) => x - y);
            // one cycle through the component, from its first node (a BFS path back)
            const inComp = new Set(members);
            const start = members[0];
            const prev = new Map<number, number>();
            const q = [start];
            let end = -1;
            for (let qi = 0; qi < q.length && end < 0; qi++)
              for (const x of adj[q[qi]]) {
                if (!inComp.has(x)) continue;
                if (x === start) { end = q[qi]; break; }
                if (!prev.has(x)) { prev.set(x, q[qi]); q.push(x); }
              }
            const path: number[] = [];
            for (let x = end; x !== start && x >= 0; x = prev.get(x) ?? -1) path.push(x);
            path.push(start);
            path.reverse();
            out.push({ kind: "cycle", nodes: path.map((k) => nodes[k].id) });
          }
          ncomp++;
        }
      }
    }
  }
  // a contemporaneity whose two ends are ordered by a chain of relations
  const reach = (from: number, to: number): boolean => {
    const seen = new Uint8Array(n);
    const st = [from];
    seen[from] = 1;
    while (st.length) {
      const u = st.pop()!;
      if (u === to) return true;
      for (const v of adj[u]) if (!seen[v]) { seen[v] = 1; st.push(v); }
    }
    return false;
  };
  for (const [a, b] of same)
    if (comp[a] !== comp[b] && (reach(a, b) || reach(b, a)))
      out.push({ kind: "same_time", nodes: [nodes[a].id, nodes[b].id] });
  // MICRO-PT153 · an order against a CHAIN of contemporaries (s3Dgraphy MICRO-WRN1: USM44 after
  // USM53, and bonded to it through three others): the knots nothing above has said
  const ix = new CycleIndex(nodes, edges);
  if (ix.knots() > 0) {
    const said = out.map((c) => c.nodes[0]);
    for (const e of edges) {
      const k = relationKind(e.edge_type);
      if (k?.kind !== "order" || ((e.attributes ?? {}) as Record<string, unknown>).removed || !live.has(e.source) || !live.has(e.target)) continue;
      if (e.source === e.target || !ix.sameKnot(e.source, e.target) || said.some((x) => ix.sameKnot(x, e.source))) continue;
      out.push({ kind: "same_time", nodes: [e.source, e.target] });
      said.push(e.source);
    }
  }
  return out;
}
