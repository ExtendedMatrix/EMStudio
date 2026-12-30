// Editable document store with snapshot-based undo/redo. The graph section
// stays the single source of truth; layout mutations (positions, folding)
// live in the optional layout section, exactly as persisted in .em.json.
// NOTE: this is the phase-4 in-frontend editing model; it migrates behind
// em-core (WASM / Tauri IPC) when the core editing API lands.
import { nodeTypeKnown } from "./foreign";
import { isTestOrcid } from "./test-identities";
import { RANGE_KEY, rangePatch } from "./value-range";
import { testSignatureKeys } from "./dev-signatures";
import { migrateRmAddresses } from "./rm-family";
import type {
  AuthorityRef,
  EmDocument,
  EmEdge,
  EmNode,
  LayoutRect,
  Swimlane,
} from "./types";
import { MEMBERSHIP_EDGES } from "./folding";
import { edgeRemoved } from "./epoch-lanes";
import { aboutByEdge, emIdMigration, isCodeProposed, isSaggio, proposalFor, proposedStudyTitle, settleHeaderCode, studyCode, isSite, makeSitePlace, placeEdgeType, placesIn, siteOf, sitePlaceId, studyPlace, studyKinds, withinType } from "./hdto";
import type { HdtoRole } from "./hdto";
import { paradataGroupName, rememberDocumentNumber } from "./naming";
import { allowedEdgeTypes, edgeTypeFor, GENERIC_EDGE, nodeTypeForClass, planUniformSpellings, REQUESTED_EDGE_TYPE } from "./rules";
import { isCidocClass } from "./cidoc-entities";
import { isPersonEntity } from "./person-identity";
import { CycleIndex, checkRelations, relationKind, type CycleRefusal } from "./no-cycle";
import type { SpellingPlan } from "./rules";
import { VOLATILE_KEY } from "./volatile";
import { authorText, dateText, ownPropertiesOf, setAuthors, setDate, setSitePoint, sitePointOf } from "./data-nodes";
import { alignPropertyAtBirth, alignPropertyPatch, alignPropertyValues, isInterpreted } from "./property-value";
import { currentIdentity, signatureAuth, type SignatureAuth } from "./identity";
import { birthLanguage } from "./translation";
import { resolveNodePair } from "./container";
import type { Conflict } from "./container";
import {
  applyOp as crdtApplyOp,
  canonicalValue, clearField, contentFields, fieldClock as fieldClockOf, getField,
  isRemoved, tombstoneOf,
  liveEdges as crdtLiveEdges, liveNodes as crdtLiveNodes, nowIso, nowOpIso,
  setFieldClock, unstampedFields, writeField,
  PROMOTED_FROM, typeConflicts as crdtTypeConflicts,
} from "./crdt";
import type { CrdtOp, OpResult, Payload, TypeConflict } from "./crdt";

/** A structured graph mutation for the live op-log bridge (ADR-002 phase 2).
 * Kept small and additive; more variants (add/delete node/edge) land next. */
/** P4.3 · which fields an `update_node` actually changed, with the clock the
 *  store stamped on each (P4.1b). Carried so a hub client can turn one local
 *  edit into the per-field operations the relay understands WITHOUT re-deriving
 *  the diff — re-deriving it would mean guessing at a "before" that only the
 *  store had. The sidecar bridge ignores the field; it is additive. */
export interface ChangedField {
  field: string;
  value: unknown;
  ts: string;
  by?: string | null;
  removed?: boolean;
}

export type GraphOp =
  | { op: "update_node"; node_id: string; patch: Partial<EmNode>;
      fields?: ChangedField[] }
  | { op: "add_node"; node: EmNode; promoted_from?: string; ts?: string }
  | { op: "delete_node"; node_id: string; ts?: string }
  | { op: "add_edge"; edge: EmEdge }
  | { op: "delete_edge"; edge: EmEdge; ts?: string };

interface Snapshot {
  graph: string;
  layout: string;
  /** MICRO-CORSIA-GRUPPI p.1 · the view's own positions (the Matrix's view
   *  layout, held outside the document), so an undo puts them back too */
  view?: string | null;
  /** TAVOLO 2 · in a room (`DocumentStore.liveHistory`): the operations the step
   *  emitted — what an undo of it has to answer with operations of its own */
  ops?: GraphOp[];
  /** MICRO-Q p.0 · a step written in several stores by ONE gesture (the
   *  georeference applied to every graph of a file): undoing it in one undoes
   *  it in all — `DocumentStore.linked` */
  link?: StepLink;
}

/** MICRO-Q p.0 · the stores that took one step together */
export interface StepLink { stores: DocumentStore[] }

/** TAVOLO 2 · what an undo or a redo did in a room, for the Log. */
export interface LiveHistoryNote {
  kind: "undo" | "redo";
  /** fields written back (and sent) — node and edge acts counted in `acts` */
  fields: number;
  acts: number;
  /** fields not undone: somebody wrote them after this session did */
  skipped: Array<{ nodeId: string; field: string }>;
  /** MICRO-PT138 · nodes this session had deleted, put back (their names) */
  back?: string[];
  /** …not put back: somebody else had already (`back`), or removed it again
   *  after (`removed`) — what they did stands */
  left?: Array<{ nodeId: string; name: string; by: string | null; why: "back" | "removed" }>;
  /** …put back, with a field somebody wrote meanwhile kept as they wrote it */
  kept?: Array<{ nodeId: string; name: string; field: string; by: string | null }>;
}

const MAX_UNDO = 80;
/** MICRO-SOTTOFASI-E-TILESET-TEMPLU · a representation model is in an epoch by
 *  `EpochNode --has_representation_model--> RM` (s3Dgraphy's datamodel, EM
 *  Tools); `RM --has_first_epoch--> EpochNode` is read too, never written */
const RM_TYPE = "representation_model";
const RM_EPOCH_EDGE = "has_representation_model";

/**
 * TAVOLO 2 · the hand of this session's edits while it sits in a room: the
 * identity the RELAY stamps on its operations (the token's, `host_info.author`).
 *
 * Measured on the table of 12 Oct 2026: a web session with no declared identity
 * stamped its edits `by: null`, the relay stamped the same edits with the
 * token's ORCID, and at the same instant the two copies decided by different
 * clocks — A showed B's value, B showed A's, the room kept A's. A local clock
 * must be the clock the room will compare. Null outside a room.
 *
 * FIRMA DELLA NASCITA (12 Oct 2026) · and HOW that hand entered goes with it:
 * the access the node read in the token (`/v1/whoami`), not the one this
 * computer's identity last had. Measured at the desktop: entered as Editor Uno
 * with the node's password, a new node was born `created_by` Dev User — the
 * local identity left over from another session — while its name, a moment
 * later, was signed Editor Uno. One hand, read from one place (`editorHand`).
 */
let roomAuthor: string | null = null;
let roomAuth: SignatureAuth | null = null;
/** MICRO-PT136 · in a room that has SAID its author is nobody (a node running
 *  open, dev-no-auth: no token, no hand): this session signs nothing either.
 *  Measured with two pages: the page signed with this computer's identity, the
 *  relay took it away (`ws._stamp_birth`, the op's author), and on a tie at the
 *  millisecond this screen kept a placement the room and the other page had
 *  deleted — the local clock was not the clock the room compares. */
let roomNobody = false;
export function setRoomAuthor(orcid: string | null, auth: SignatureAuth | null = null, saidNobody = false): void {
  roomAuthor = orcid || null;
  roomAuth = roomAuthor ? auth : null;
  roomNobody = !roomAuthor && saidNobody;
}

/** The hand that signs an edit made now: in a room the session's on the node
 *  (the token's iD and its access), outside it this computer's identity. The
 *  ONE source of `created_by`, `modified_by`, the field clocks and `*_auth`. */
export function editorHand(): { orcid: string | null; auth: SignatureAuth | null } {
  if (roomAuthor) return { orcid: roomAuthor, auth: roomAuth };
  if (roomNobody) return { orcid: null, auth: null };
  const me = currentIdentity();
  // MICRO-PT58 · a test iD of the dev stack («Dev User») left as this
  // computer's identity is nobody: out of a room it does not sign
  if (me && isTestOrcid(me.orcid)) return { orcid: null, auth: null };
  return { orcid: me?.orcid ?? null, auth: signatureAuth(me) };
}

/** MIG1 (2026-08-06) one-shot legacy migration: node_type strings renamed in
 *  this release. A legacy em.json still carries the old string; remap it in place
 *  at load so the dataset opens on the new model (LinkNode → ResourceNode →
 *  node_type "link" → "resource"). Mirrors the Python emjson importer's
 *  `_LEGACY_NODE_TYPE_ALIASES`. Add future renames here. */
const LEGACY_NODE_TYPE_ALIASES: Record<string, string> = { link: "resource" };
/** node_type strings that were never a type of the datamodel and open as a
 *  type + its node elements. Mirrors s3Dgraphy's emjson importer
 *  `_LEGACY_NODE_TYPE_MIGRATIONS` (node datamodel 1.6.12–1.6.13): a USM is a US
 *  whose `stratigraphic_kind` is `masonry`, a USR or a USS one whose kind is
 *  `coating` — the same thing in two languages, so the USS keeps the code it
 *  came in with (`source_code`, what goes back to pyArchInit). The name keeps
 *  saying USM / USR / USS. An element already written is not overwritten. */
const LEGACY_NODE_TYPE_MIGRATIONS: Record<string, { to: string; data: Record<string, string> }> = {
  USM: { to: "US", data: { stratigraphic_kind: "masonry" } },
  USR: { to: "US", data: { stratigraphic_kind: "coating" } },
  USS: { to: "US", data: { stratigraphic_kind: "coating", source_code: "USS" } },
};
function migrateLegacyNodeTypes(doc: EmDocument): void {
  for (const n of doc.graph?.nodes ?? []) {
    const to = LEGACY_NODE_TYPE_ALIASES[n.node_type];
    if (to) n.node_type = to;
    const m = LEGACY_NODE_TYPE_MIGRATIONS[n.node_type];
    if (m) {
      n.node_type = m.to;
      const data = (n.data ??= {}) as Record<string, unknown>;
      for (const [k, v] of Object.entries(m.data)) if (data[k] === undefined) data[k] = v;
    }
  }
}

/** MIG1-A (DP-65) legacy field → class for the graph-scope rights metadata. */
const LEGACY_GRAPH_SCOPE: Array<{ key: string; cls: string }> = [
  { key: "author_name", cls: "AuthorNode" },
  { key: "license", cls: "LicenseNode" },
  { key: "embargo", cls: "EmbargoNode" },
];

/**
 * MIG1-A (DP-65) one-shot legacy migration: the graph-scope author / licence /
 * embargo used to live as `graph.author_name`/`graph.data['author_name'|…]`
 * fields (BUGFIX-CANVAS-IMPORT). EM 1.6 formalises them as first-class MEMBER
 * nodes of a graph-scope ParadataNodeGroup owned by the graph-self node
 * (`GraphNode`, node_type `graph`) via `has_paradata_nodegroup` ←
 * `is_in_paradata_nodegroup`. Materialise the nodes in place at load and drop
 * the legacy fields; the Data Funnel canvas tier reads these nodes.
 *
 * Silent (no checkpoint / no op / no change event, like `ensureAllEpochParadata`)
 * and idempotent: reuses an existing graph-self node / graph-scope PDG (HDT-O
 * may have created the GraphNode), never duplicates a member class, and mints
 * ids matching the Python emjson importer so both migrations agree.
 */
function migrateLegacyGraphScope(doc: EmDocument): void {
  const g = doc.graph as unknown as Record<string, unknown> & {
    graph_id?: string;
    nodes: EmNode[];
    edges: EmEdge[];
    data?: Record<string, unknown>;
  };
  if (!g || !Array.isArray(g.nodes)) return;
  const data = (g.data ??= {}) as Record<string, unknown>;
  const read = (key: string): string | null => {
    const top = g[key];
    if (top != null && String(top).trim() !== "") return String(top);
    const dv = data[key];
    return dv != null && String(dv).trim() !== "" ? String(dv) : null;
  };
  const legacy = LEGACY_GRAPH_SCOPE.map((x) => ({ ...x, val: read(x.key) })).filter(
    (x) => x.val != null,
  );
  if (legacy.length === 0) return;

  const graphNt = nodeTypeForClass("GraphNode") ?? "graph";
  const pdgNt = nodeTypeForClass("ParadataNodeGroup") ?? "ParadataNodeGroup";
  const gid = String(g.graph_id ?? "graph");

  // 1 · the graph-self node (reuse an existing one, e.g. authored by HDT-O)
  let root = g.nodes.find((n) => n.node_type === graphNt);
  if (!root) {
    root = { id: `${gid}_graphroot`, name: "Graph", node_type: graphNt, description: "" };
    g.nodes.push(root);
  }
  // 2 · its graph-scope ParadataNodeGroup (reuse if already anchored)
  let pdgId: string | null = null;
  for (const e of g.edges)
    if (e.edge_type === "has_paradata_nodegroup" && e.source === root.id) {
      pdgId = e.target;
      break;
    }
  if (!pdgId) {
    pdgId = `${gid}_graph_paradata`;
    g.nodes.push({ id: pdgId, name: "Graph paradata", node_type: pdgNt, description: "" });
    g.edges.push({
      id: `${root.id}__has_paradata_nodegroup__${pdgId}`,
      source: root.id,
      target: pdgId,
      edge_type: "has_paradata_nodegroup",
    });
  }
  // 3 · existing member node_types (idempotency — never a second author/…)
  const present = new Set<string>();
  for (const e of g.edges)
    if (e.edge_type === "is_in_paradata_nodegroup" && e.target === pdgId) {
      const m = g.nodes.find((n) => n.id === e.source);
      if (m) present.add(m.node_type);
    }
  for (const item of legacy) {
    const nt = nodeTypeForClass(item.cls);
    if (!nt || present.has(nt)) continue;
    const mid = `${gid}_graph_${nt}`;
    g.nodes.push({ id: mid, name: String(item.val), node_type: nt, description: "" });
    g.edges.push({
      id: `${mid}__is_in_paradata_nodegroup__${pdgId}`,
      source: mid,
      target: pdgId,
      edge_type: "is_in_paradata_nodegroup",
    });
  }
  // 4 · drop the legacy fields we consumed (the nodes are now the truth)
  for (const item of legacy) {
    delete g[item.key];
    delete data[item.key];
  }
}

/**
 * THE THREE STATES OF AN ATTRIBUTION, and why there are three and not two.
 *
 * A digital twin is not found lying in the ground: it is **attributed**, and the
 * attribution matures downstream of the study. E.D., 30 September 2026, and it
 * is archaeology rather than software: *when I open a trench I do not yet know
 * what I am finding.* The other case — digging the Colosseum, where everything
 * found belongs to the Colosseum — is rarer than it looks, and both live in the
 * real world.
 *
 * So:
 *
 * * `none` — **no twin yet**. Not an empty field and not an error: the state of
 *   somebody who is excavating and does not yet know what it pertains to. The
 *   Catalog has had a real bucket for it since its first day.
 * * `provisional` — a twin **I made myself**, because I needed somewhere to put
 *   what I am finding. A legitimate, ordinary act. Its identity is the id its
 *   own document minted, so nobody else can have meant the same key.
 * * `registered` — an identity a register knows, which is what makes it
 *   findable by other people and mergeable with theirs.
 *
 * The passage from provisional to registered happens **at publication**, where
 * it is said either «this is new» or «this is somebody else's». Nothing in this
 * editor forces the passage, and nothing forces the first step either.
 */
export type TwinState = "none" | "provisional" | "registered";

/** WHICH twin this study is attributed to, and how firmly.
 *
 *  The invariant, enforced in {@link DocumentStore.applyHdto} and measured by
 *  `scripts/check-hdt.mjs`: **`registered` if and only if there is a shared
 *  `key`.** A status claiming more than the identity supports would be a state
 *  that reads as certainty on this screen and as a bare uuid in the Catalog. */
export interface TwinAttribution {
  state: TwinState;
  /** the twin's display name — free text, ours to write */
  name: string;
  /** the SHARED identity: the IRI two catalogues can agree on. Empty for a
   *  provisional twin, which is exactly what makes it provisional. Persisted as
   *  `heritage_entity_iri`, the field `s3dgraphy.study` already reads. */
  key: string;
  /** which register the key came from, when it came from one. `label` is what a
   *  person reads («Sarmizegetusa Catalogue»), `source` the machine id. */
  registry?: { source: string; label?: string; url?: string };
}

/** The empty attribution — the honest starting point of every study. */
export const NO_TWIN: TwinAttribution = { state: "none", name: "", key: "" };

/** The per-graph HDT-O (ECHOES D7.1) authoring fields surfaced by the Canvas
 *  inspector. A graph is a Study (HC9) whose proposition set (HC16) is about a
 *  Heritage Entity (HC1, optionally with a digital twin HC2), optionally under
 *  a Project (HC13). All fields optional — empty ones create/keep nothing. */
export interface HdtoFields {
  studyTitle: string;
  studyAuthors: string;
  studyDate: string;
  /** MICRO studio-luogo · the study's short code (GT16), `data.code` — the
   *  user's, the source's, or (E.D., 11 Oct 2026) the system's PROPOSAL,
   *  written once when the study is born without one and marked
   *  `data.code_proposed` until confirmed. Optional in the type so a caller
   *  written before it (a remote op) leaves it alone. */
  studyCode?: string;
  /** read back: the code is a proposal nobody confirmed yet */
  studyCodeProposed?: boolean;
  /** the user confirms the proposed code (the mark goes, the code stays) */
  confirmStudyCode?: boolean;
  /** the codes of the OTHER graphs open beside this one: a proposal avoids them */
  takenCodes?: string[];
  /** `data.study_kind`, one of the datamodel's values (`studyKinds()`), or ""
   *  for «not said». */
  studyKind?: string;
  /** The study's PLACE — the site, topography, a LocationNodeGroup reached by
   *  `study_took_place_at`. `placeId` picks a place the graph already has (the
   *  toponym chain, an area); `placeName` alone finds or makes the site with
   *  s3dgraphy's deterministic id (`sitePlaceId`). Both empty → no place. */
  placeName?: string;
  placeId?: string;
  /** THE EXPLICIT GESTURE (E.D., 10 Oct 2026): «this study is about a
   *  recognised heritage asset». Without it no HC1 is made, whatever the name
   *  field says — a site written down is a place, not a heritage entity. A
   *  document that already has an HC1 reads back `true`, so it stays as it was. */
  heritageDeclared?: boolean;
  heritageName: string;
  heritageUri: string;
  /** A resolved authority candidate picked from the /resolve-authority
   *  autocomplete — stored verbatim (uri/authority/label/rank/match) as the
   *  HC1's authority_refs. When absent, `heritageUri` free-text becomes a bare
   *  `[{uri}]` ref (offline / no pick). */
  heritageAuthorityRef?: AuthorityRef;
  parentName: string;
  /** §5 · the parent whole gets the SAME treatment as the entity: an authority
   *  URI with its resolved ref, or free text that degrades and says so. */
  parentUri: string;
  parentAuthorityRef?: AuthorityRef;
  projectName: string;
  /** The twin, and its state. Absent in a document written before the three
   *  states existed → read back as `provisional` when a twin node is there
   *  without a shared key, which is what it always was. */
  twin: TwinAttribution;
}

/** Marker stored in a node's `data.hdto_role` so the per-graph HDT-O singletons
 *  stay idempotent (no duplicates) and the two Heritage Entities — the graph's
 *  subject ("about") and its optional whole ("parent") — are distinguishable.
 *  Internal to EMStudio; the RDF exporter ignores it (it reads specific
 *  attributes only), so it never leaks into the projected Turtle. The type
 *  lives in `hdto.ts`, with the chain's reader. */
/** role → the s3Dgraphy datamodel CLASS whose runtime node_type is resolved
 *  from the vendored registry (never hardcode the wire string). */
const HDTO_ROLE_CLASS: Record<HdtoRole, string> = {
  proposition_set: "GraphNode",
  about: "HeritageEntityNode",
  parent: "HeritageEntityNode",
  twin: "HDTNode",
  study: "StudyNode",
  project: "ProjectNode",
};

/** AUDIT N5 · two top-level epochs that share an interval (see `epochOverlaps`). */
export interface EpochOverlap {
  /** the one that starts later, and the other */
  later: string;
  earlier: string;
  /** the shared interval and its length, in the epochs' own unit (years) */
  from: number;
  to: number;
  delta: number;
  /** when one lies ENTIRELY inside the other: that one, and its container */
  inner: string | null;
  outer: string | null;
  /** how far the later one sticks out of the other, when not contained */
  overhang: number;
}

/** MICRO-PT124 · a relation the guardian refused inside a `batch`: thrown by
 *  `addEdge`, caught by the outermost `batch`, which takes the whole gesture
 *  back (one gesture, nothing half-written) and says why. */
export class CycleRefusedError extends Error {
  constructor(readonly refusal: CycleRefusal) {
    super("the relation would close a cycle in time");
  }
}

export class DocumentStore {
  doc: EmDocument;
  dirty = false;
  private undoStack: Snapshot[] = [];
  private redoStack: Snapshot[] = [];
  private listeners: Array<() => void> = [];
  // op-log listener (ADR-002 phase 2): every mutation also emits a structured
  // operation for the live bridge. Suppressed while APPLYING a remote op.
  /** MICRO-PL17 (G18) · a LIST: the room's forwarding and a plugin's ear can both listen */
  private opFns: Array<(op: GraphOp) => void> = [];
  private suppressOp = false;
  /** MICRO-PT78 · the add_node ops this copy has seen carrying an EM type
   *  (slim: id, type, clock, promotion marker) — the session's memory of
   *  promotions, read by `typeConflicts()`. Never saved in the document. */
  private typeOps: CrdtOp[] = [];

  /**
   * TAVOLO 2 · is this store a ROOM's document right now? Set by the app.
   *
   * In a room the history changes meaning (prova 2, 12 Oct 2026: `undo()` put
   * US6 back on A's screen only — no frame left, B and the room kept the value).
   * An undo there is an EDIT like any other — the previous value, under a new
   * clock, sent — and somebody else's operation is not a step of this person's
   * history. Outside a room nothing changes.
   */
  static liveHistory: ((st: DocumentStore) => boolean) | null = null;
  /** MICRO-LAB orizzonti · the ORIGIN a line drawn here carries
   *  (`attributes.origin`, connections 1.6.47): main.ts answers «user» for the
   *  relative-chronology family. Null = no mark. */
  static originOf: ((edgeType: string) => string | null) | null = null;
  private recording: Snapshot | null = null;
  private historyFn: ((note: LiveHistoryNote) => void) | null = null;

  /** TAVOLO 2 · told what an undo / redo did in a room (the Log says it). */
  /** MICRO-CORSIA-GRUPPI p.1 · what the view keeps outside the document
   *  (the Matrix's view layout): taken with every step, put back with it */
  private viewHistory: { take: () => string | null; restore: (v: string) => void } | null = null;
  setViewHistory(h: { take: () => string | null; restore: (v: string) => void }): void {
    this.viewHistory = h;
  }

  onHistory(fn: (note: LiveHistoryNote) => void): void {
    this.historyFn = fn;
  }

  private get live(): boolean {
    return !!DocumentStore.liveHistory?.(this);
  }

  /** MICRO-RS1 · what the load-time reading of the RMs' addresses did */
  rmAddressMigration: { hats: number; duplicates: number; moved: number } = { hats: 0, duplicates: 0, moved: 0 };

  /** MICRO-PT117 · the test-identity signatures the document carried when it
   *  entered this store (`dev-signatures.ts`): the ones the file's border keeps
   *  (E.D.'s open question); any other is new, and stays out of the file. */
  readonly testSignatureBaseline: ReadonlySet<string>;

  constructor(doc: EmDocument) {
    this.doc = doc;
    this.testSignatureBaseline = testSignatureKeys(doc);
    migrateLegacyNodeTypes(doc);
    migrateLegacyGraphScope(doc);
    // MICRO-RS1 (E.D., 4 Dec 2026) · an RM carries no address of its own: an
    // old url / tileset_path moves onto its resource (s3Dgraphy's twin), said
    // in the Log by whoever opened the document (`rmAddressMigration`)
    this.rmAddressMigration = migrateRmAddresses(doc as unknown as Parameters<typeof migrateRmAddresses>[0]);
    settleHeaderCode(doc);
    // a property's value in both places (E.D., 28 Oct 2026): a file with one
    // only is completed in memory; it changes on disk when it is saved
    alignPropertyValues(doc);
  }

  onChange(fn: () => void): void {
    this.listeners.push(fn);
  }

  /** Listen to the ops of this store (G18: a list, in order of arrival); the
   *  answer takes the listener away. */
  onOp(fn: (op: GraphOp) => void): () => void {
    this.opFns.push(fn);
    return () => { this.opFns = this.opFns.filter((f) => f !== fn); };
  }

  /** MULTIGRAPH · tell the world the document changed under us.
   *
   * Needed by the container merge: the incoming nodes were folded straight into
   * the very object this store owns, so nothing called a mutator and no listener
   * ran. The alternative — re-creating the store — would throw away the undo
   * stack of a graph the user only ADDED to. */
  touch(): void {
    this.emit();
  }

  private emit(): void {
    this.dirty = true;
    this.rev++;
    for (const fn of this.listeners) fn();
    DocumentStore.anyChange?.();
  }

  /** MICRO-MEMORIA-SESSIONE p.2 · how many times the document changed (the
   *  session's safety copy rewrites a file only when this moved), and one
   *  hook told of a change in ANY store (the copy is scheduled from there) */
  rev = 0;
  static anyChange: (() => void) | null = null;

  private emitOp(op: GraphOp): void {
    if (this.suppressOp) return;
    if (op.op === "add_node") {
      const d = ((op.node as Record<string, unknown>).data ?? {}) as Record<string, unknown>;
      this.rememberTypeOp({ op: "add_node", id: op.node.id, node: op.node as unknown as Payload,
                            ts: op.ts ?? (d.modified_at ?? d.created_at) as string | undefined,
                            author: (d.modified_by ?? d.created_by ?? this.editorOrcid() ?? undefined) as string | undefined,
                            ...(op.promoted_from ? { [PROMOTED_FROM]: op.promoted_from } : {}) } as CrdtOp);
    }
    // s3Dgraphy#47 · a removal leaves this store STAMPED, here where the hand
    // acts: the room stamped it at the door, the Sidecar never did — and an
    // unstamped removal is refused by the CRDT on both sides (`crdt.ts`)
    if ((op.op === "delete_edge" || op.op === "delete_node") && !op.ts) op.ts = nowOpIso();
    // MICRO-PT136 · the room keeps the tombstone of what this screen takes out
    if (op.op === "delete_node" && this.live) {
      this.removedHere.set(op.node_id, op.ts!);
      this.touchedBy.delete(op.node_id); this.missed.delete(op.node_id);   // MICRO-PT138 · from here on
    }
    // the step being recorded is the one on top of the stack (TAVOLO 2)
    if (this.recording?.ops) this.recording.ops.push(op);
    for (const fn of this.opFns) fn(op);
  }

  /** P3 · conflicts produced by REMOTE operations, in arrival order. The live
   *  channel is not implemented (P4); this is where its conflicts collect so the
   *  UI has one place to read them from when it is. */
  readonly remoteConflicts: Conflict[] = [];

  /**
   * The nodes a SURFACE should show: the document's, minus the tombstoned.
   *
   * P4.1 keeps a deleted node in the document — the merge needs to tell
   * "deleted" from "not yet known to you" — and the canvas has always hidden
   * them. Once removals arrive LIVE (P4.5) every other surface needs the same
   * reading, or a node somebody just deleted stays findable in the search and
   * counted in the status bar. One reader, used by all of them, rather than the
   * same filter written four times and forgotten in the fifth.
   */
  liveNodes(): EmNode[] {
    return crdtLiveNodes(this.doc.graph as unknown as Payload) as unknown as EmNode[];
  }

  /** The connectors a surface should show: live, and between live nodes. */
  liveEdges(): EmEdge[] {
    const alive = new Set(this.liveNodes().map((n) => n.id));
    return (crdtLiveEdges(this.doc.graph as unknown as Payload) as unknown as EmEdge[])
      .filter((e) => alive.has(e.source) && alive.has(e.target));
  }

  /**
   * P4.5 · apply a CRDT operation from the room — **every verb**, live.
   *
   * The one entry point for the wire's own vocabulary (`add_node`,
   * `update_field`, `remove_node`, `add_edge`, `remove_edge`), applied by
   * `crdt.applyOp`: the same algebra the library and the relay run, so what a
   * remote peer did lands here the way it landed there.
   *
   * Two properties this buys, and both were missing while only `update_field`
   * was wired:
   *
   * * **structural work is live.** A node or an edge somebody else creates
   *   appears now, not at the next re-sync — which is the difference between a
   *   shared canvas and a shared file;
   * * **a removal is a TOMBSTONE, not a missing key.** `crdt.applyOp` marks
   *   `data.removed` / `attributes.removed` with the operation's clock, so the
   *   merge keeps knowing the difference between "she deleted it" and "I have
   *   something she has never seen". The views already hide what is tombstoned.
   *
   * Nothing is re-stamped: the clock travels with the payload (`ts`/`author`
   * from the room), and `suppressOp` keeps this from bouncing back out.
   *
   * Returns the CRDT's own verdict, so a caller can say "applied" or "stale"
   * rather than guessing.
   */
  applyCrdtOp(op: Record<string, unknown>): OpResult {
    this.suppressOp = true;
    try {
      if (op.op === "add_node") this.recallGone(String(op.id ?? (op.node as { id?: string } | undefined)?.id ?? ""));
      const section = this.doc.graph as unknown as Payload;
      const result = crdtApplyOp(section, op as unknown as CrdtOp);
      this.rememberTypeOp(op as unknown as CrdtOp);
      if (op.op === "add_node" || op.op === "remove_node") {
        const id = String(op.id ?? op.node_id ?? (op.node as { id?: string } | undefined)?.id ?? "");
        if (result.applied && this.removedHere.has(id)) this.touchedBy.set(id, (op.author as string | undefined) ?? null);
      }
      if (result.applied) this.emit();
      return result;
    } finally {
      this.suppressOp = false;
    }
  }

  private rememberTypeOp(op: CrdtOp): void {
    if (!op || op.op !== "add_node") return;
    const node = ((op.node ?? op.data ?? {}) as Payload);
    const t = node.node_type;
    if (typeof t !== "string" || !t || t.includes(":")) return;
    const marker = (op as Record<string, unknown>)[PROMOTED_FROM];
    this.typeOps.push({ op: "add_node", id: String(op.id ?? node.id ?? ""), node: { id: node.id, node_type: t },
                        ...(op.ts ? { ts: op.ts } : {}), ...(op.author ? { author: op.author } : {}),
                        ...(typeof marker === "string" && marker ? { [PROMOTED_FROM]: marker } : {}) } as CrdtOp);
    if (this.typeOps.length > 5000) this.typeOps.splice(0, this.typeOps.length - 5000);
  }

  /** MICRO-PT78 · the nodes two hands promoted to two different EM types in
   *  this session (crdt.typeConflicts): to resolve by hand. */
  typeConflicts(): Record<string, TypeConflict> {
    return crdtTypeConflicts(this.typeOps);
  }

  /** MICRO-PT78 · the conflict of a node resolved by hand: the type chosen is
   *  written as a deliberate change (an add_node WITHOUT the promotion marker,
   *  newer than both promotions), so every copy takes it and the signal goes.
   *  One undo step. Returns false when the node is not there or the type is
   *  not one of the two. */
  resolveTypeConflict(id: string, nodeType: string): boolean {
    const n = this.node(id);
    const c = this.typeConflicts()[id];
    if (!n || !c || !c.types.includes(nodeType)) return false;
    this.batch(() => {
      this.checkpoint();
      const before = JSON.parse(JSON.stringify(n)) as Record<string, unknown>;
      n.node_type = nodeType;
      this.stampFields(n, before);
      this.stampEdit(n);
      this.emit();
      this.emitOp({ op: "add_node", node: JSON.parse(JSON.stringify(n)) as EmNode });
    });
    return true;
  }

  /**
   * TAVOLO 2 · take ONE field as the ROOM holds it — its value (or its emptying)
   * and its clock — after the room refused this session's value for it.
   *
   * Not a merge: the room is the state of record, and its answer `stale` says
   * its clock beats the one this copy holds. A merge here would compare the two
   * again, and where this machine's clock runs ahead it would keep the value
   * the room discarded (the divergence measured on 12 Oct 2026). Not an edit
   * either: nothing is stamped and nothing is sent back.
   */
  adoptRoomField(nodeId: string, field: string, value: unknown, clock: { ts?: string | null; by?: string | null },
                 removed: boolean): void {
    const node = this.node(nodeId);
    if (!node) return;
    this.suppressOp = true;
    try {
      this.checkpoint();
      if (removed) clearField(node as unknown as Payload, field, clock);
      else writeField(node as unknown as Payload, field, value, clock);
      this.emit();
    } finally {
      this.suppressOp = false;
    }
  }

  /** Apply an operation that arrived from a peer, WITHOUT re-emitting it. */
  applyRemoteOp(op: GraphOp): void {
    this.suppressOp = true;
    try {
      switch (op.op) {
        case "update_node": {
          // P3 · a remote edit of a node I also edited is the SAME conflict the
          // container merge resolves, arriving one operation at a time — so it
          // is judged by the same function (`resolveNodePair`) and not by a
          // second rule. Only the ARBITRATION is shared: the transport, the
          // broadcast and the CRDT are P4 and are not implemented here.
          const mine = this.node(op.node_id);
          if (mine) {
            const theirs = { ...mine, ...op.patch } as Record<string, unknown>;
            const { merged, conflicts } = resolveNodePair(
              op.node_id, mine as unknown as Record<string, unknown>, theirs,
            );
            this.remoteConflicts.push(...conflicts);
            // P4.1 · not accept-or-refuse any more: the MERGED node lands, so a
            // remote edit to one field and a local edit to another both survive.
            // What loses is a field, and the loss is in `conflicts` — never
            // silence, and never the whole node.
            const patch: Partial<EmNode> = {};
            for (const key of ["name", "description", "data"]) {
              if (key in merged) (patch as Record<string, unknown>)[key] = merged[key];
            }
            this.updateNode(op.node_id, patch);
            break;
          }
          this.updateNode(op.node_id, op.patch);
          break;
        }
        case "add_node":
          if (!this.node(op.node.id)) this.addNode(op.node);
          break;
        case "delete_node":
          this.deleteNode(op.node_id);
          break;
        case "add_edge":
          if (!this.doc.graph.edges.some((e) => e.id === op.edge.id)) {
            this.doc.graph.edges.push(op.edge);
            this.emit();
          }
          break;
        case "delete_edge":
          this.deleteEdge(op.edge);
          break;
      }
    } finally {
      this.suppressOp = false;
    }
  }

  private take(): Snapshot {
    return {
      graph: JSON.stringify(this.doc.graph),
      layout: JSON.stringify(this.doc.layout ?? null),
      view: this.viewHistory?.take() ?? null,
    };
  }

  private restore(s: Snapshot): void {
    this.doc.graph = JSON.parse(s.graph);
    const layout = JSON.parse(s.layout);
    if (layout === null) delete this.doc.layout;
    else this.doc.layout = layout;
    if (s.view) this.viewHistory?.restore(s.view);
  }

  private checkpoint(): void {
    // Inside a batch the enclosing call already took the snapshot; taking
    // another would split one user-level change into several undo steps.
    if (this.batchDepth > 0) return;
    const live = this.live;
    // TAVOLO 2 · in a room, an operation from somebody else is not a step of
    // this person's history: it neither pushes a step nor clears the redo
    if (live && this.suppressOp) return;
    const snap = this.take();
    if (live) snap.ops = [];
    this.undoStack.push(snap);
    if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
    this.redoStack = [];
    this.recording = live ? snap : null;
  }

  private batchDepth = 0;

  /**
   * Run several mutations as ONE undoable change.
   *
   * Some edits are only meaningful whole: writing a generated draft adds the AI
   * author, files the prompt as a source and appends the paragraph. Undoing
   * that one gesture must not leave an author and a prompt behind with no text
   * to explain them. Nesting is safe — the outermost call owns the step.
   */
  batch<T>(fn: () => T): T {
    if (this.batchDepth > 0) return fn();
    const depth = this.undoStack.length;
    this.checkpoint();
    this.batchDepth++;
    let refused: CycleRefusal | null = null;
    try {
      return fn();
    } catch (e) {
      // MICRO-PT124 · a relation that would close a cycle in time: the gesture
      // is taken back WHOLE (nothing half-written), and said. The batch answers
      // undefined — the callers that return something read it as «not done».
      if (!(e instanceof CycleRefusedError)) throw e;
      refused = e.refusal;
      return undefined as T;
    } finally {
      this.batchDepth--;
      if (refused) this.rollBackTo(depth);
      this.emit();
      if (refused) DocumentStore.onCycleRefused?.(this, refused);
    }
  }

  /** MICRO-PT124 · take back what a refused gesture wrote: in a room its acts
   *  go back as operations (the undo of a room, its redo dropped), elsewhere
   *  the snapshot is put back. */
  private rollBackTo(depth: number): void {
    if (this.undoStack.length <= depth) return;
    if (this.live) {
      this.unguarded(() => this.undo());
      if (this.undoStack.length <= depth) { this.redoStack.pop(); return; }
    }
    this.takeBack(depth);
  }

  // ---------- MICRO-PT124 · no cycle in time from a gesture ----------

  /** Told when the guardian refuses a relation (main.ts says it, with the
   *  road and «Show»). */
  static onCycleRefused: ((st: DocumentStore, r: CycleRefusal) => void) | null = null;
  /** The last refusal of this store (a caller that wants to know why). */
  lastCycleRefusal: CycleRefusal | null = null;
  private timeIx: CycleIndex | null = null;
  private timeSig = "";
  private unguardedDepth = 0;

  private timeSignature(): string {
    return `${this.rev}|${this.doc.graph.nodes.length}|${this.doc.graph.edges.length}`;
  }

  /** The graph read as time, built once per state (the Basilica: ~2 ms). */
  timeIndex(): CycleIndex {
    const sig = this.timeSignature();
    if (!this.timeIx || this.timeSig !== sig) {
      this.timeIx = new CycleIndex(this.liveNodes(), this.liveEdges());
      this.timeSig = sig;
    }
    return this.timeIx;
  }

  /** Would these relations, written together, close a cycle in time? */
  checkTime(rels: ReadonlyArray<{ source: string; target: string; edge_type: string }>): CycleRefusal | null {
    if (!rels.some((r) => relationKind(r.edge_type))) return null;
    return checkRelations(this.timeIndex(), rels);
  }

  /** What arrives from OUTSIDE (a file, an import, a room, a host's delta, a
   *  relation put back as it was) is not refused (MICRO-PT124 §4): it goes in
   *  through here. */
  unguarded<T>(fn: () => T): T {
    this.unguardedDepth++;
    try {
      return fn();
    } finally {
      this.unguardedDepth--;
    }
  }

  /** Is the guardian watching the next `addEdge`? */
  get guarding(): boolean {
    return this.unguardedDepth === 0 && !this.suppressOp;
  }

  /**
   * TRADUZIONI · the values a field of a node had in the snapshots this session
   * still holds (the undo stack), newest first, distinct, the current one
   * excluded. What «da riallineare» shows as «the original that was
   * translated» — found by its digest; absent when the session does not reach
   * that far back, and then the window says so.
   */
  pastFieldValues(nodeId: string, field: string): string[] {
    const out: string[] = [];
    const key = field === "description" ? "description" : field.replace(/^data\./, "");
    const now = this.node(nodeId);
    const cur = field === "description" ? now?.description
      : ((now?.data ?? {}) as Record<string, unknown>)[key];
    for (let i = this.undoStack.length - 1; i >= 0; i--) {
      const snap = this.undoStack[i].graph;
      if (!snap.includes(nodeId)) continue;
      try {
        const g = JSON.parse(snap) as { nodes?: EmNode[] };
        const n = g.nodes?.find((x) => x.id === nodeId);
        const v = field === "description" ? n?.description
          : ((n?.data ?? {}) as Record<string, unknown>)[key];
        if (typeof v === "string" && v !== cur && !out.includes(v)) out.push(v);
      } catch { /* a snapshot that does not parse holds nothing to show */ }
    }
    return out;
  }

  /** MICRO-Q p.1 · a step of the VIEW alone (positions kept outside the
   *  document, as the Graph's): the snapshot — with the view's `take()` — is
   *  taken now, nothing of the document is written. Not in a room. */
  viewStep(): void {
    if (this.live || this.batchDepth > 0) return;
    this.checkpoint();
    this.recording = null;
  }

  /** how many undo steps are held — a probe for «one gesture, one step» */
  get undoDepth(): number {
    return this.undoStack.length;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  /**
   * TAVOLO 6 · return to the state of undo depth `depth`, dropping the steps
   * above it: no redo, no operation. For a write that must not have happened (a
   * room that lets this session read) — not an undo a person asked for.
   */
  takeBack(depth: number): void {
    let last: Snapshot | undefined;
    while (this.undoStack.length > depth) last = this.undoStack.pop();
    if (!last) return;
    this.restore(last);
    this.emit();
  }

  /**
   * MICRO-PT129 · the steps above `depth` dropped WITHOUT restoring anything:
   * a session whose own steps (a shape edited before it replaces a proxy) give
   * way to the ONE step that writes its outcome, or to nothing when it is
   * renounced. The redo stays empty.
   */
  discardStepsAbove(depth: number): number {
    let n = 0;
    while (this.undoStack.length > Math.max(0, depth)) { this.undoStack.pop(); n++; }
    if (n) this.redoStack = [];
    return n;
  }

  undo(): void {
    this.unguarded(() => this.linkedStep(this.undoStack, this.redoStack, () => {
      if (this.live) {
        this.liveStep(this.undoStack, this.redoStack, "undo");
        return;
      }
      const s = this.undoStack.pop();
      if (!s) return;
      this.redoStack.push(this.take());
      this.restore(s);
      this.emit();
    }, (o) => o.undo()));
  }

  redo(): void {
    this.unguarded(() => this.linkedStep(this.redoStack, this.undoStack, () => {
      if (this.live) {
        this.liveStep(this.redoStack, this.undoStack, "redo");
        return;
      }
      const s = this.redoStack.pop();
      if (!s) return;
      this.undoStack.push(this.take());
      this.restore(s);
      this.emit();
    }, (o) => o.redo()));
  }

  /** MICRO-Q p.0 · inside a linked undo/redo: the other stores are walked once */
  private static linking = false;

  /** MICRO-Q p.0 · an undo (redo) of a LINKED step: the step taken here, the
   *  link carried to the opposite stack, then the same step taken in every
   *  other store of the link whose top step is still that link's */
  private linkedStep(from: Snapshot[], to: Snapshot[], step: () => void, other: (o: DocumentStore) => void): void {
    const link = from[from.length - 1]?.link;
    const before = to.length;
    step();
    if (!link) return;
    if (to.length > before) to[to.length - 1].link = link;
    if (DocumentStore.linking) return;
    DocumentStore.linking = true;
    try {
      for (const o of link.stores) {
        if (o === this) continue;
        const stack = from === this.undoStack ? o.undoStack : o.redoStack;
        if (stack[stack.length - 1]?.link === link) other(o);
      }
    } finally {
      DocumentStore.linking = false;
    }
  }

  /**
   * MICRO-Q p.0 · ONE gesture written in several stores (each graph of a file
   * has its own): `fn` writes, then the step each store took is tied to the
   * others' — an undo in any of them takes back all of them, a redo puts all
   * back. A store that took more than one step keeps the first (the state
   * before the gesture). `origin`: stores where the gesture was made without
   * writing (the graph the values come from) — they take an EMPTY step in the
   * link, so ⌘Z where the person stands takes the gesture back too. Returns
   * the stores that changed.
   */
  static linked(stores: DocumentStore[], fn: () => void, origin: DocumentStore[] = []): DocumentStore[] {
    const depth = new Map(stores.map((s) => [s, s.undoStack.length]));
    fn();
    const moved = stores.filter((s) => s.undoStack.length > depth.get(s)!);
    // the first snapshot is the state before the gesture; later ones go
    for (const s of moved) s.undoStack.length = depth.get(s)! + 1;
    const extra = moved.length ? origin.filter((s) => !moved.includes(s) && !s.live) : [];
    for (const s of extra) { s.checkpoint(); s.recording = null; }
    const all = [...moved, ...extra];
    if (all.length > 1) {
      const link: StepLink = { stores: all };
      for (const s of all) s.undoStack[s.undoStack.length - 1].link = link;
    }
    return moved;
  }

  /**
   * TAVOLO 2 · an undo (or a redo) in a ROOM: the step's own acts, answered with
   * operations of their own — never a snapshot put back.
   *
   * Restoring the snapshot would also take back what OTHER people wrote since,
   * and would leave the room on the value this screen just abandoned. Instead:
   *
   * * a FIELD the step wrote goes back to the value it had before, under a NEW
   *   clock (it is a new edit, sent like any other) — but only if this session's
   *   clock is still the field's: if somebody wrote it after, it is theirs now,
   *   it is left alone and the Log names it;
   * * a node or an edge the step CREATED is removed (`remove_node` /
   *   `remove_edge`), an edge it removed is added again (a later add brings a
   *   relation back);
   * * a node the step DELETED is born again (E.D., 27 Dec 2026, MICRO-PT138:
   *   «in a room, whoever deletes can undo their own deletion»; until then it
   *   was refused): the same node with its author, by the rebirth of «Put it
   *   back», and the relations that went with it whose two ends live. If
   *   somebody put it back or removed it again meanwhile, theirs stands and it
   *   is said; a field somebody wrote meanwhile keeps their value;
   * * a step with no operation (a position, a fold — this screen's own) puts
   *   back its layout, as outside a room.
   */
  private liveStep(from: Snapshot[], to: Snapshot[], kind: "undo" | "redo"): void {
    const s = from.pop();
    if (!s) return;
    const ops = s.ops ?? [];
    const before = JSON.parse(s.graph) as { nodes?: EmNode[] };
    const was = new Map((before.nodes ?? []).map((n) => [n.id, n]));
    // the LAST clock each field got in the step, and the order of the acts
    const clocks = new Map<string, Map<string, { ts: string; by: string | null | undefined }>>();
    for (const op of ops) {
      if (op.op !== "update_node") continue;
      for (const f of op.fields ?? []) {
        const per = clocks.get(op.node_id) ?? new Map();
        per.set(f.field, { ts: f.ts, by: f.by });
        clocks.set(op.node_id, per);
      }
    }
    const back: Snapshot = { ...this.take(), ops: [] };
    const skipped: LiveHistoryNote["skipped"] = [];
    let fields = 0;
    let acts = 0;
    const reborn: string[] = [];
    const left: NonNullable<LiveHistoryNote["left"]> = [];
    const kept: NonNullable<LiveHistoryNote["kept"]> = [];
    const theirs = new Set<string>();
    const oldLayout = ops.some((op) => op.op === "delete_node") ? JSON.parse(s.layout) as EmDocument["layout"] | null : null;
    this.batchDepth++;
    this.recording = back;
    try {
      for (const [nodeId, per] of clocks) {
        const node = this.node(nodeId);
        const old = was.get(nodeId);
        if (!node || !old) continue;     // created by the step: removed below
        const patch: Record<string, unknown> = {};
        let data: Record<string, unknown> | null = null;
        for (const [field, clock] of per) {
          const now = fieldClockOf(node as unknown as Payload, field);
          if (now.ts !== clock.ts || (now.by ?? null) !== (clock.by ?? null)) {
            skipped.push({ nodeId, field });
            continue;
          }
          const value = getField(old as unknown as Payload, field);
          if (field.startsWith("data.")) {
            data ??= { ...((node.data ?? {}) as Record<string, unknown>) };
            if (value === undefined) delete data[field.slice(5)];
            else data[field.slice(5)] = value;
          } else {
            patch[field] = value;
          }
          fields += 1;
        }
        if (data) patch.data = data;
        if (Object.keys(patch).length) this.updateNode(nodeId, patch as Partial<EmNode>);
      }
      // the nodes deleted first, then the relations: an end may be one of them
      for (const op of [...ops].reverse()) {
        if (op.op !== "delete_node") continue;
        const old = was.get(op.node_id);
        if (!old) continue;                // born and deleted in this same step
        const name = String(old.name || old.id);
        const now = this.doc.graph.nodes.find((n) => n.id === op.node_id);
        const dead = !!now && isRemoved(now as unknown as Payload);
        const hand = now ? tombstoneOf(now as unknown as Payload)?.by ?? null : null;
        // MICRO-PT154 · back already, by a word somebody wrote on it (`noteMissed`)
        // and not by their restoring it: its relations are still this undo's
        if (now && !dead && !this.touchedBy.has(op.node_id)) { reborn.push(name); acts += 1; continue; }
        if (now && (!dead || (this.removedHere.has(op.node_id) && this.touchedBy.has(op.node_id) && hand !== this.editorOrcid()))) {
          theirs.add(op.node_id);
          left.push({ nodeId: op.node_id, name, by: this.touchedBy.get(op.node_id) ?? null, why: dead ? "removed" : "back" });
          continue;
        }
        kept.push(...this.rebear(old, op.ts, oldLayout).map((k) => ({ nodeId: op.node_id, name, ...k })));
        reborn.push(name);
        acts += 1;
      }
      const stands = (id: string): boolean => {
        const n = this.node(id);
        return !!n && !isRemoved(n as unknown as Payload);
      };
      for (const op of [...ops].reverse()) {
        if (op.op === "add_edge") { this.deleteEdge(op.edge); acts += 1; }
        else if (op.op === "delete_edge") {
          // an end that is gone, or that somebody else put back as they wanted it
          if ([op.edge.source, op.edge.target].some((id) => theirs.has(id) || !stands(id))) continue;
          this.reAddEdge(op.edge); acts += 1;
        }
        else if (op.op === "add_node" && this.node(op.node.id)) { this.deleteNode(op.node.id); acts += 1; }
      }
      if (!ops.length) {
        const layout = JSON.parse(s.layout);
        if (layout === null) delete this.doc.layout;
        else this.doc.layout = layout;
      }
    } finally {
      this.batchDepth--;
      this.recording = null;
    }
    // nothing of the step was left to take back: no opposite step either
    if (!left.length || fields + acts) to.push(back);
    this.emit();
    this.historyFn?.({ kind, fields, acts, skipped, ...(reborn.length ? { back: reborn } : {}),
                       ...(left.length ? { left } : {}), ...(kept.length ? { kept } : {}) });
  }

  /** TAVOLO 2 · an edge removed by a step, put back by its undo: the same
   *  relation, sent as an `add_edge` (later than the removal, it brings it back). */
  private reAddEdge(edge: EmEdge): void {
    const g = this.doc.graph;
    const same = g.edges.findIndex((e) => e.source === edge.source && e.target === edge.target
                                          && e.edge_type === edge.edge_type);
    if (same >= 0) {
      if (!((g.edges[same].attributes ?? {}) as { removed?: { ts?: string } }).removed?.ts) return;
      g.edges.splice(same, 1);             // its tombstone: the later add brings the relation back
    }
    g.edges.push(edge);
    this.emit();
    this.emitOp({ op: "add_edge", edge });
  }

  // ---------- lookups ----------
  node(id: string): EmNode | undefined {
    // GRAFO REATTIVO · an id → position index, checked at every answer: the
    // position must still hold that id, or the index is rebuilt. Code that
    // writes `doc.graph.nodes` directly (an undo snapshot, a sync patch) can
    // never get a stale node back — at worst one rebuild. A miss on an index
    // that matches the array scans, as `find` did: the answer is the scan's.
    const arr = this.doc.graph.nodes;
    let ix = this.nodeIx;
    if (!ix || ix.arr !== arr) ix = this.indexNodes(arr);
    let p = ix.pos.get(id);
    if (p !== undefined && arr[p]?.id === id) return arr[p];
    if (p !== undefined || ix.len !== arr.length) {
      ix = this.indexNodes(arr);
      p = ix.pos.get(id);
      if (p !== undefined && arr[p]?.id === id) return arr[p];
    }
    return arr.find((n) => n.id === id);
  }

  private nodeIx: { arr: EmNode[]; len: number; pos: Map<string, number> } | null = null;

  private indexNodes(arr: EmNode[]): { arr: EmNode[]; len: number; pos: Map<string, number> } {
    const pos = new Map<string, number>();
    for (let i = 0; i < arr.length; i++) if (!pos.has(arr[i].id)) pos.set(arr[i].id, i);
    this.nodeIx = { arr, len: arr.length, pos };
    return this.nodeIx;
  }

  /** A globally-unique node identity (UUID). New nodes MUST use this so
   * they never collide with EMtools / imported nodes when graphs are merged
   * or synced — the id is the identity, the human label is `name`. */
  newId(): string {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto)
      return crypto.randomUUID();
    // Fallback for non-secure contexts (shouldn't happen on localhost/Tauri).
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
    });
  }

  /** A fresh human-readable label ("US_01", "US_02", …), unique among the
   * existing node NAMES. This is the display name, NOT the id (see newId). */
  freshLabel(nodeType: string): string {
    const names = new Set(
      this.doc.graph.nodes.map((n) => String(n.name ?? "")),
    );
    const base = nodeType.replace(/[^A-Za-z0-9]/g, "") || "node";
    let i = 1;
    while (names.has(`${base}_${String(i).padStart(2, "0")}`)) i++;
    return `${base}_${String(i).padStart(2, "0")}`;
  }

  // ---------- AUDIT1 · the editorial stamps (last hand) ----------
  //
  // Every node records who made it and who touched it last, taken from the
  // session identity and the clock — like git, and for the same reason: an
  // authorship you have to remember to type is an authorship nobody types.
  //
  // These are NOT `has_author`. That edge is INTERPRETIVE responsibility — who
  // stands behind the reading — and it is chosen, published and argued over.
  // This is bookkeeping: who typed it in. A node created by a student and
  // interpreted by a director carries both, and they answer different
  // questions. (Historical time is a third thing again: the epochs.)
  //
  // WITH NO IDENTITY DECLARED, `*_by` STAYS EMPTY. The clock is always
  // knowable, so the times are recorded either way; the author is not invented.

  /** The ORCID iD authoring right now, or null when nobody said. In a room it
   *  is the identity the relay stamps on this session's ops (`setRoomAuthor`). */
  private editorOrcid(): string | null {
    return editorHand().orcid;
  }

  /** Stamp a node's creation. No-op for an operation that arrived from a peer:
   *  their edit is not our hand, and `suppressOp` is exactly that condition. */
  private stampNew(node: EmNode): void {
    if (this.suppressOp) return;
    const data = ((node as Record<string, unknown>).data ??= {}) as Record<string, unknown>;
    const { orcid: who, auth: how } = editorHand();
    if (who && !data.created_by) {
      data.created_by = who;
      // dev27 · how that hand had entered (ORCID, or attested by a node's
      // password) — s3Dgraphy `created_auth`; the SAME hand as `created_by`
      if (how) data.created_auth = how;
    }
    if (!data.created_at) data.created_at = nowIso();
    // dev27 · rule A1: a node is BORN in a language — the study's at this
    // moment when it says none — and keeps it when the study's changes
    const lang = birthLanguage(this.doc, node);
    if (lang) data.lang = lang;
  }

  /** Stamp an edit. Overwrites — this is a stamp, not a log. The access mode
   *  follows the last hand: written with it, removed when the hand has none. */
  private stampEdit(node: EmNode): void {
    if (this.suppressOp) return;
    const data = ((node as Record<string, unknown>).data ??= {}) as Record<string, unknown>;
    const { orcid: who, auth: how } = editorHand();
    if (who) {
      data.modified_by = who;
      if (how) data.modified_auth = how;
      else delete data.modified_auth;
    }
    data.modified_at = nowIso();
  }

  /**
   * P4.1b · stamp the FIELDS an edit actually changed.
   *
   * The contract field-level merging rests on — *if you write a field, stamp
   * it* — cannot be a promise the caller remembers to keep, or one day somebody
   * writes a field without its clock and it is silently back-dated to the node's
   * last save. So the stamping happens HERE, in the one function every edit goes
   * through, and it stamps exactly what CHANGED: a patch that carries the whole
   * `data` (most of them do) must not re-date fields nobody touched.
   */
  private stampFields(node: EmNode, before: Record<string, unknown>): ChangedField[] {
    if (this.suppressOp) return [];
    // the clock of an OPERATION: to the millisecond (E.D., 12 Oct 2026). At the
    // second, a correction made 300 ms after another lost to it, five times out
    // of five on the table; `created_at` / `modified_at` stay at the second
    const now = nowOpIso();
    const who = this.editorOrcid();
    const after = node as unknown as Record<string, unknown>;
    const payload = after as Payload;
    const changed: string[] = [];
    for (const name of new Set([...contentFields(before), ...contentFields(payload)])) {
      if (canonicalValue(getField(before, name)) !== canonicalValue(getField(payload, name)))
        changed.push(name);
    }
    const stamped: ChangedField[] = [];
    for (const name of changed) {
      // a field emptied by an edit is EMPTIED, not absent: it gets the tombstone
      // that tells the other side this was an act (P4.1b)
      const value = getField(payload, name);
      const removed = value === undefined || value === null || value === "";
      setFieldClock(payload, name, { ts: now, by: who }, removed);
      stamped.push({ field: name, value, ts: now, by: who, removed });
    }
    if (import.meta.env?.DEV) {
      // the exact guard: HERE we know what changed, so an unstamped change is a
      // bug we can name rather than a state we can only suspect
      const missed = unstampedFields(payload).filter((f) => changed.includes(f));
      if (missed.length)
        console.warn(`[P4.1b] fields written without a clock on ${node.id}:`,
                     missed.join(", "));
    }
    return stamped;
  }

  /**
   * P4.1b · write ONE field and stamp it — the single act, exposed.
   *
   * `updateNode` already stamps what changes; this is for callers that want to
   * say plainly *which* field they are writing (an operation arriving from a
   * peer, a gesture that edits one thing).
   */
  setField(nodeId: string, field: string, value: unknown): void {
    const node = this.node(nodeId);
    if (!node) return;
    this.checkpoint();
    const now = nowOpIso();
    writeField(node as unknown as Payload, field, value, {
      ts: now, by: this.editorOrcid(),
    });
    this.stampEdit(node);
    this.emit();
    this.emitOp({ op: "update_node", node_id: nodeId, patch: { data: node.data },
                  fields: [{ field, value, ts: now, by: this.editorOrcid() }] });
  }

  /**
   * MICRO-PYA4 · take keys out of the `data` of many nodes: ONE step of undo, one redraw,
   * each key with its tombstone (`clearField`: a merge does not bring it back) and its
   * operation for the room. A key a node does not have is left alone. Returns how many
   * values went.
   */
  clearDataKeys(byNode: ReadonlyMap<string, readonly string[]>): number {
    const work: Array<{ node: EmNode; keys: string[] }> = [];
    for (const [id, keys] of byNode) {
      const node = this.node(id);
      const data = (node?.data ?? {}) as Record<string, unknown>;
      const there = keys.filter((k) => Object.prototype.hasOwnProperty.call(data, k));
      if (node && there.length) work.push({ node, keys: there });
    }
    if (!work.length) return 0;
    this.checkpoint();
    const ts = nowOpIso(), by = this.editorOrcid();
    for (const { node, keys } of work) {
      for (const k of keys) clearField(node as unknown as Payload, `data.${k}`, { ts, by });
      this.stampEdit(node);
    }
    this.emit();
    for (const { node, keys } of work)
      this.emitOp({ op: "update_node", node_id: node.id, patch: { data: node.data },
                    fields: keys.map((k) => ({ field: `data.${k}`, value: null, ts, by, removed: true })) });
    return work.reduce((n, w) => n + w.keys.length, 0);
  }

  /**
   * P4.1b · empty a field, leaving its tombstone. The only way to remove one.
   *
   * Dropping the key would leave the other side unable to tell "she emptied it"
   * from "I have something she never had" — and the rule that protects your work
   * (absence is not deletion) would hand the value back.
   */
  clearField(nodeId: string, field: string): void {
    const node = this.node(nodeId);
    if (!node) return;
    this.checkpoint();
    const now = nowOpIso();
    clearField(node as unknown as Payload, field, { ts: now, by: this.editorOrcid() });
    this.stampEdit(node);
    this.emit();
    this.emitOp({ op: "update_node", node_id: nodeId, patch: { data: node.data },
                  fields: [{ field, value: null, ts: now,
                             by: this.editorOrcid(), removed: true }] });
  }

  // ---------- mutations ----------
  addNode(node: EmNode, pos?: LayoutRect, reborn = false): EmNode {
    // (a node born again may have live relations, a trace's: the index is read anew)
    const ixBefore = !reborn && node.node_type !== "EpochNode" && this.timeIx && this.timeSig === this.timeSignature() ? this.timeIx : null;
    this.checkpoint();
    alignPropertyAtBirth(node); // description and data.value, one value
    this.stampNew(node);
    // MICRO-PT136 · a STABLE id born again in a room (rm_id_for, the placement's
    // stable_id): the room still holds its tombstone, and the birth must be
    // later than it at the millisecond, as the tombstone is — the editorial
    // stamps are at the second, and a re-creation in the same second as the
    // removal stayed dead in the room while it lived on this screen
    const dead = this.doc.graph.nodes.findIndex((n) => n.id === node.id && isRemoved(n as unknown as Payload));
    const mark = dead >= 0 ? tombstoneOf(this.doc.graph.nodes[dead] as unknown as Payload)?.ts ?? null : this.removedHere.get(node.id) ?? null;
    if (mark && reborn) this.aliveAfter(node, mark);
    else if (mark && this.live) this.bornAfter(node, mark);
    if (dead >= 0 && reborn) this.doc.graph.nodes[dead] = node;   // MICRO-PT154 · in its own place
    else {
      if (dead >= 0) this.doc.graph.nodes.splice(dead, 1);
      this.doc.graph.nodes.push(node);
    }
    if (pos) {
      const layout = (this.doc.layout ??= {});
      (layout.positions ??= {})[node.id] = pos;
    }
    this.emit();
    if (ixBefore) this.timeSig = this.timeSignature();   // a new unit: no relation yet
    this.emitOp(reborn ? { op: "add_node", node: this.withoutBirth(node), ts: this.lastClockOf(node) } : { op: "add_node", node });
    return node;
  }

  /** MICRO-PT138 · what a rebirth sends to the room: the node WITHOUT its
   *  birth. The relay signs the birth an `add_node` declares with the hand that
   *  sends it (stratigraph-server `_stamp_birth`), and the node put back would
   *  become of who undid. An op that declares none is stamped by the CRDT from
   *  its own clock, later than the birth every copy already has under the
   *  tombstone: the earlier one stays, the author with it. */
  private withoutBirth(node: EmNode): EmNode {
    const out = JSON.parse(JSON.stringify(node)) as EmNode;
    const data = (out.data ?? {}) as Record<string, unknown>;
    // (the last hand too: it is the undo's, and the op's clock says when)
    for (const k of ["created_by", "created_at", "created_auth", "modified_by", "modified_at", "modified_auth"]) delete data[k];
    // the mode the relay writes beside the new stamp is the undoing hand's: it
    // must lose against the author's (one millisecond before it)
    const own = ((data.field_clocks ?? {}) as Record<string, { ts?: string; by?: string }>)["data.created_auth"];
    const t = Date.parse(String(own?.ts ?? ""));
    if (own && Number.isFinite(t)) own.ts = new Date(t - 1).toISOString();
    return out;
  }

  /** …and the moment it is sent under: the latest field clock (`aliveAfter`),
   *  not the node's old stamp */
  private lastClockOf(node: EmNode): string {
    const p = node as unknown as Payload;
    return contentFields(p).map((f) => String(fieldClockOf(p, f).ts ?? "")).sort().at(-1) || nowOpIso();
  }

  /** MICRO-PT136 · ids this session removed in a room, with the removal's clock:
   *  the room keeps their tombstone, this screen does not (`deleteNode` takes
   *  the node out) — a stable id born again must be later than it */
  private removedHere = new Map<string, string>();

  /** …the node's fields clocked after `mark` (one millisecond at least): the
   *  room reads the birth as later than the removal, as this screen does */
  private bornAfter(node: EmNode, mark: string): void {
    let ts = nowOpIso();
    if (!(ts > mark)) {
      const t = Date.parse(mark);
      ts = Number.isFinite(t) ? new Date(t + 1).toISOString() : ts;
    }
    const by = this.editorOrcid();
    const data = ((node as Record<string, unknown>).data ??= {}) as Record<string, unknown>;
    const clocks: Record<string, { ts: string; by?: string }> = { ...((data.field_clocks ?? {}) as Record<string, { ts: string; by?: string }>) };
    for (const f of contentFields(node as unknown as Payload)) clocks[f] = by ? { ts, by } : { ts };
    data.field_clocks = clocks;
    this.removedHere.delete(node.id);
  }

  /** MICRO-PT138 · whose hand touched, after its removal here, a node this
   *  session removed; and the fields they wrote, which this screen could not
   *  hold (the node is not in it) */
  private touchedBy = new Map<string, string | null>();
  private missed = new Map<string, CrdtOp[]>();

  /** a room's `update_field` on a node this session removed: kept for its undo.
   *  MICRO-PT154 · written AFTER the removal, it brings the node back in the
   *  room and in every other copy (`isRemoved`: the later hand wins) — so it
   *  does here. Until then this page alone went on without the node. True when
   *  the node came back. */
  noteMissed(op: Record<string, unknown>): boolean {
    const id = String(op.node_id ?? op.id ?? "");
    if (op.op !== "update_field" || !this.removedHere.has(id)) return false;
    const l = this.missed.get(id) ?? [];
    l.push(JSON.parse(JSON.stringify(op)) as CrdtOp);
    this.missed.set(id, l);
    const mark = this.removedHere.get(id)!;
    if (!(String(op.ts ?? "") > mark) || !this.recallGone(id)) return false;
    const n = this.node(id);
    if (n && !isRemoved(n as unknown as Payload)) { this.emit(); return true; }
    // the room still holds it removed: out of this page again, as it was
    this.doc.graph.nodes = this.doc.graph.nodes.filter((x) => x.id !== id);
    this.missed.set(id, l);
    return false;
  }

  /**
   * MICRO-PT154 · a node this session took out is coming back from the room.
   * Every other copy holds it under its tombstone, this one does not: it is put
   * here again AS THEY HOLD IT (its author, its fields, what was written
   * meanwhile, the mark of its removal; its relations with theirs), and the
   * operation is then judged by the one rule of all. Without it the node was
   * born here anew, of the hand that sent it, with no place in the drawing.
   * Read from the step that removed it; false when no step holds it any more.
   */
  private recallGone(id: string): boolean {
    const ts = this.removedHere.get(id);
    if (!ts || this.node(id)) return false;
    let step: Snapshot | null = null, at = "";
    for (const s of [...this.undoStack, ...this.redoStack])
      for (const op of s.ops ?? [])
        if (op.op === "delete_node" && op.node_id === id && String(op.ts ?? "") >= at) { step = s; at = String(op.ts ?? ""); }
    if (!step) return false;
    const node = (JSON.parse(step.graph) as { nodes?: EmNode[] }).nodes?.find((n) => n.id === id);
    if (!node) return false;                 // born and removed in the same step
    const by = this.editorOrcid();
    const p = node as unknown as Payload;
    for (const op of this.missed.get(id) ?? []) crdtApplyOp({ nodes: [p], edges: [] } as unknown as Payload, op);
    ((node.data ??= {}) as Record<string, unknown>).removed = by ? { ts, by } : { ts };
    const g = this.doc.graph;
    g.nodes.push(node);
    for (const op of step.ops ?? []) {
      if (op.op !== "delete_edge" || !op.ts || (op.edge.source !== id && op.edge.target !== id)) continue;
      const e = op.edge;
      if (!this.node(e.source) || !this.node(e.target)) continue;
      if (g.edges.some((x) => x.id === e.id || (x.source === e.source && x.target === e.target && x.edge_type === e.edge_type))) continue;
      g.edges.push({ ...e, attributes: { ...(e.attributes ?? {}), removed: by ? { ts: op.ts, by } : { ts: op.ts } } });
    }
    this.placeAgain(id, JSON.parse(step.layout) as EmDocument["layout"] | null);
    this.missed.delete(id);
    return true;
  }

  /** where a node stood before its removal: its position, its fold, its groups' spaces */
  private placeAgain(id: string, layout: EmDocument["layout"] | null): void {
    if (!layout) return;
    const pos = layout.positions?.[id];
    if (pos) ((this.doc.layout ??= {}).positions ??= {})[id] ??= pos;
    const l = this.doc.layout;
    if (!l) return;
    if (layout.folded_groups?.includes(id) && !l.folded_groups?.includes(id)) (l.folded_groups ??= []).push(id);
    for (const [g, space] of Object.entries(layout.group_spaces ?? {})) {
      if (g === id) (l.group_spaces ??= {})[g] = space;
      else if (space[id] && l.group_spaces?.[g]) l.group_spaces[g][id] = space[id];
    }
  }

  /** …the node as it was before its deletion, born again: its author, its
   *  place, its clocks, and on top what others wrote meanwhile (the room's own
   *  comparison decides). Returns the fields that are theirs. */
  private rebear(old: EmNode, ts: string | undefined, layout: EmDocument["layout"] | null): Array<{ field: string; by: string | null }> {
    const id = old.id;
    const node = JSON.parse(JSON.stringify(old)) as EmNode;
    delete ((node.data ?? {}) as Record<string, unknown>).removed;
    const p = node as unknown as Payload;
    // each field under the clock it had: the rebirth is not an edit of all of them
    for (const f of contentFields(p)) { const c = fieldClockOf(p, f); if (c.ts) setFieldClock(p, f, c); }
    const kept: Array<{ field: string; by: string | null }> = [];
    for (const op of this.missed.get(id) ?? [])
      if (crdtApplyOp({ nodes: [p], edges: [] } as unknown as Payload, op).applied) {
        const field = String(op.field ?? "");
        if (!kept.some((k) => k.field === field)) kept.push({ field, by: op.author ?? null });
      }
    if (!this.removedHere.has(id) && ts) this.removedHere.set(id, ts);
    this.addNode(node, layout?.positions?.[id], true);
    this.missed.delete(id);
    this.touchedBy.delete(id);
    this.placeAgain(id, layout);
    return kept;
  }

  /** …later than its removal by ONE field: the others keep
   *  their clocks, so an edit somebody made meanwhile is not covered by the
   *  value this session had. The field is one nobody wrote meanwhile. */
  private aliveAfter(node: EmNode, mark: string): void {
    const p = node as unknown as Payload;
    const now = nowOpIso();
    const t = Date.parse(mark);
    const ts = now > mark || !Number.isFinite(t) ? now : new Date(t + 1).toISOString();
    const by = this.editorOrcid();
    const wrote = new Set((this.missed.get(node.id) ?? []).map((op) => String(op.field ?? "")));
    const all = contentFields(p);
    const f = ["name", "description", ...all].find((x) => all.includes(x) && !wrote.has(x)) ?? "name";
    setFieldClock(p, f, by ? { ts, by } : { ts });
    this.removedHere.delete(node.id);
  }

  /** Create an epoch: an EpochNode in the graph PLUS a swimlane in the layout
   * so it shows as a lane in Matrix view (it renders as a node in Graph view,
   * invariant 4). The lane is appended below the existing ones; the optional
   * `pos` places the node for the graph view. */
  /**
   * MICRO-PT66 · a CIDOC entity (node_type = a registry class) PROMOTED to an EM
   * type — an act of interpretation that keeps the IDENTITY: same id, name,
   * description and edges (s3Dgraphy `cidoc_entities.promote`). `data` are the
   * fields the new type asks for (an epoch's start_time / end_time). Each EM
   * edge of the node is judged again with the new type: one the datamodel no
   * longer allows becomes `generic_connection` (the count is returned, so the
   * caller can say it); a CIDOC relation (`crm:P…`) is kept as written. An
   * epoch gets its lane, at the bottom, and its temporal paradata. One undo step.
   */
  promoteCidocEntity(id: string, nodeType: string, data?: Record<string, unknown>): { generic: number } | null {
    const n = this.node(id);
    if (!n || !isCidocClass(n.node_type) || isCidocClass(nodeType)) return null;
    // MICRO-PT124 · the relations the node had, put back on it: not a new claim
    return this.unguarded(() => this.batch(() => {
      // MICRO-PT78 · the type of a node is not a field an update can carry
      // (update_field refuses `node_type`, s3Dgraphy's and this twin's): the
      // promotion leaves as the whole node, an add_node, and says it is one on
      // the op (`promoted_from`, crdt.typeConflicts) — until now in a room it
      // was refused at the door («not sent»)
      const fromClass = String(n.node_type);
      this.checkpoint();
      const before = JSON.parse(JSON.stringify(n)) as Record<string, unknown>;
      n.node_type = nodeType;
      if (data && Object.keys(data).length) n.data = { ...((n.data ?? {}) as Record<string, unknown>), ...data };
      this.stampFields(n, before);
      this.stampEdit(n);
      this.emit();
      this.emitOp({ op: "add_node", node: JSON.parse(JSON.stringify(n)) as EmNode, promoted_from: fromClass });
      let generic = 0;
      for (const e of [...this.doc.graph.edges]) {
        if (e.source !== id && e.target !== id) continue;
        const st = this.node(e.source)?.node_type, tt = this.node(e.target)?.node_type;
        // MICRO-PT73 · an EM edge attached BEFORE the promotion was kept by
        // s3Dgraphy as generic_connection with the type ASKED in its attributes
        // (`requested_edge_type`): judge that one again, so the order of
        // «attach has_author» and «promote» does not matter.
        const attrs = (e.attributes ?? {}) as Record<string, unknown>;
        const asked = attrs[REQUESTED_EDGE_TYPE];
        if (String(e.edge_type ?? "") === GENERIC_EDGE && typeof asked === "string" && asked) {
          const { [REQUESTED_EDGE_TYPE]: _asked, ...rest } = attrs;
          this.deleteEdge(e);
          if (allowedEdgeTypes(st, tt).includes(asked)) {
            this.addEdge(e.source, e.target, asked, rest, e.id);
          } else {
            // still refused: the request stays while an end is a CIDOC entity
            // (as add_edge sets it again in s3Dgraphy), else it goes
            const keep = isCidocClass(st) || isCidocClass(tt) ? attrs : rest;
            this.addEdge(e.source, e.target, GENERIC_EDGE, keep, e.id);
            generic++;
          }
          continue;
        }
        const et = String(e.edge_type ?? "");
        if (!et || et === GENERIC_EDGE || et.includes(":")) continue;
        if (allowedEdgeTypes(st, tt).includes(et)) continue;
        this.deleteEdge(e);
        this.addEdge(e.source, e.target, GENERIC_EDGE, e.attributes as Record<string, unknown> | undefined, e.id);
        generic++;
      }
      if (nodeType === "EpochNode") {
        const layout = (this.doc.layout ??= {});
        const lanes = (layout.swimlanes ??= []);
        if (!lanes.some((l) => l.epoch_id === id)) {
          const y = lanes.length ? Math.max(...lanes.map((l) => l.y + l.height)) : 0;
          lanes.push({ epoch_id: id, y, height: 200, order: lanes.length });
          (layout.positions ??= {})[id] = { x: 0, y, w: 140, h: 30 };
        }
        this.ensureEpochTemporalParadata(id);
      }
      return { generic };
    }));
  }

  /**
   * MICRO-PT73 · one person, one node (s3Dgraphy `person_identity.merge_into_author`):
   * a person entity (E21/E39) IS this human author — the entity leaves, every
   * edge that touched it is reattached to the author with the same id (judged
   * again with the type it asked, `requested_edge_type`; an edge between the
   * two goes; one the author already has is not doubled). The act is recorded
   * with who and when as the author's editorial stamp (the session's hand).
   * The author's description is taken from the entity only when it has none.
   * One undo step. Returns the edges kept generic, or null when refused.
   */
  mergePersonIntoAuthor(entityId: string, authorId: string): { generic: number } | null {
    const ent = this.node(entityId), author = this.node(authorId);
    if (!ent || !author || !isPersonEntity(ent) || author.node_type !== "author") return null;
    // MICRO-PT124 · the relations the node had, put back on it: not a new claim
    return this.unguarded(() => this.batch(() => {
      const touching = this.doc.graph.edges.filter((e) => e.source === entityId || e.target === entityId)
        .sort((a, b) => String(a.id ?? "").localeCompare(String(b.id ?? "")));
      const desc = !String(author.description ?? "").trim() && String(ent.description ?? "").trim()
        ? String(ent.description) : null;
      this.deleteNode(entityId);
      let generic = 0;
      for (const e of touching) {
        const src = e.source === entityId ? authorId : e.source;
        const tgt = e.target === entityId ? authorId : e.target;
        if (src === tgt) continue;
        const attrs = { ...((e.attributes ?? {}) as Record<string, unknown>) };
        const asked = typeof attrs[REQUESTED_EDGE_TYPE] === "string" && attrs[REQUESTED_EDGE_TYPE]
          ? String(attrs[REQUESTED_EDGE_TYPE]) : String(e.edge_type ?? GENERIC_EDGE);
        delete attrs[REQUESTED_EDGE_TYPE];
        if (this.doc.graph.edges.some((x) => x.source === src && x.target === tgt && x.edge_type === asked)) continue;
        const st = this.node(src)?.node_type, tt = this.node(tgt)?.node_type;
        const ok = asked === GENERIC_EDGE || asked.includes(":") || allowedEdgeTypes(st, tt).includes(asked);
        if (!ok) generic++;
        this.addEdge(src, tgt, ok ? asked : GENERIC_EDGE, attrs, e.id);
      }
      // the act: who and when, on the author (an edit, stamped by updateNode)
      this.updateNode(authorId, desc ? { description: desc } : {});
      return { generic };
    }));
  }

  addEpoch(name?: string, pos?: LayoutRect): EmNode {
    this.checkpoint();
    const id = this.newId();
    const node: EmNode = {
      id,
      name: name ?? this.freshLabel("Epoch"),
      node_type: "EpochNode",
      description: "",
    };
    this.stampNew(node);
    this.doc.graph.nodes.push(node);
    const layout = (this.doc.layout ??= {});
    const lanes = (layout.swimlanes ??= []);
    const DEFAULT_H = 200;
    const y = lanes.length ? Math.max(...lanes.map((l) => l.y + l.height)) : 0;
    const lane: Swimlane = { epoch_id: id, y, height: DEFAULT_H, order: lanes.length };
    lanes.push(lane);
    (layout.positions ??= {})[id] = pos ?? { x: 0, y, w: 140, h: 30 };
    this.emit();
    this.emitOp({ op: "add_node", node }); // swimlane is layout; the EpochNode is the graph part
    // a new epoch always gets its temporal paradata scaffold (group + the two
    // absolute_time_* properties), so the chronology is authorable as paradata
    this.ensureEpochTemporalParadata(id);
    return node;
  }

  /** Create an epoch and insert its swimlane at a given position in the
   *  top-level lane stack (index 0 = top/newest). Optional numeric start/end
   *  seed the chronology (used by the spatial insert to interpolate between
   *  neighbours). INCREMENTAL — no em-core relayout: a DEFAULT_H gap is opened
   *  at the insertion point and only the lanes + nodes BELOW it slide down, so
   *  the existing arrangement is untouched (the layout is recomputed only on the
   *  explicit Layout action). */
  addEpochAt(index: number, name?: string, start?: number, end?: number): EmNode {
    // MICRO-SPAZIO-RITOCCHI-2 p.4 · ONE undo step: the epoch, its lane AND the
    // paradata of its dates (`ensureEpochTemporalParadata` adds nodes, each its
    // own checkpoint outside a batch — one «Annulla» left the group and its
    // properties behind)
    return this.batch(() => this.addEpochAtInner(index, name, start, end));
  }

  private addEpochAtInner(index: number, name?: string, start?: number, end?: number): EmNode {
    const id = this.newId();
    const node: EmNode = {
      id,
      name: name ?? this.freshLabel("Epoch"),
      node_type: "EpochNode",
      description: "",
    };
    if (start != null || end != null) {
      const d: Record<string, unknown> = {};
      if (start != null) d.start_time = start;
      if (end != null) d.end_time = end;
      node.data = d;
    }
    this.stampNew(node);
    this.doc.graph.nodes.push(node);
    const layout = (this.doc.layout ??= {});
    const lanes = (layout.swimlanes ??= []);
    const DEFAULT_H = 200;
    const tops = lanes
      .filter((l) => this.parentEpoch(l.epoch_id) == null)
      .sort((a, b) => a.y - b.y);
    const clamped = Math.max(0, Math.min(index, tops.length));
    // y at which the new lane opens: the top of the lane currently at `clamped`,
    // or the bottom of the whole stack when appended.
    const insertionY =
      clamped < tops.length
        ? tops[clamped].y
        : tops.length
          ? Math.max(...tops.map((l) => l.y + l.height))
          : 0;
    // open a gap: everything at/below insertionY slides down by DEFAULT_H
    // (lanes AND node positions) — a rigid shift, not a re-layout.
    for (const l of lanes) if (l.y >= insertionY) l.y += DEFAULT_H;
    const positions = (layout.positions ??= {});
    for (const p of Object.values(positions))
      if (p && typeof p.y === "number" && p.y >= insertionY) p.y += DEFAULT_H;
    lanes.push({ epoch_id: id, y: insertionY, height: DEFAULT_H, order: clamped });
    // renumber top-level order top→bottom
    lanes
      .filter((l) => this.parentEpoch(l.epoch_id) == null)
      .sort((a, b) => a.y - b.y)
      .forEach((l, i) => (l.order = i));
    positions[id] = { x: 0, y: insertionY, w: 140, h: 30 };
    this.emit();
    this.emitOp({ op: "add_node", node });
    this.ensureEpochTemporalParadata(id);
    return node;
  }

  /** Move an epoch's swimlane one slot up (dir -1) or down (dir +1) in the
   *  stack, restacking the y of all lanes. Layout-only (no op-log: lane order
   *  is a visualisation concern; epoch membership stays semantic via edges). */
  reorderEpoch(epochId: string, dir: -1 | 1): boolean {
    // reordering an epoch that already holds units risks upward-connection
    // errors (arrows point down within the stack) — block it (E.D.'s rule)
    if (!this.isEpochEmpty(epochId)) return false;
    const lanes = this.doc.layout?.swimlanes;
    if (!lanes || lanes.length < 2) return false;
    const sorted = [...lanes].sort((a, b) => a.y - b.y); // current visual order
    const i = sorted.findIndex((l) => l.epoch_id === epochId);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= sorted.length) return false;
    this.checkpoint();
    // Set the new lane order + y. The caller then runs a FROM-SKETCH relayout,
    // which reads this swimlane order (em-core `compute_with_sketch`) and re-lays
    // out every node into its lane semantically — so nodes follow their lane and
    // lane heights are recomputed (a phased lane with sub-bands stays correct),
    // instead of a geometric node-shift that broke on phased/taller lanes.
    [sorted[i], sorted[j]] = [sorted[j], sorted[i]];
    let y = Math.min(...lanes.map((l) => l.y)); // keep the stack's top anchor
    sorted.forEach((l, idx) => {
      l.order = idx;
      l.y = y;
      y += l.height;
    });
    this.emit();
    return true;
  }

  // ---- Epoch temporal paradata (EM 1.6) --------------------------------
  //
  // BUGS-UI · the DISPLAY NAME of a paradata group is `PD_<referent>`
  // (`PD_US_100`), not a prose caption: the group is read next to its referent
  // in lists, in the EMTree and on the canvas, where "US_100 · paradata" is the
  // referent's name plus noise. Ids stay UUIDs — this is the label only.

  // ---- (helper shared by every PDG creation site) ------------------------
  // An epoch's absolute chronology (start/end) is authored as two PropertyNodes
  // — absolute_time_start / absolute_time_end — inside the epoch's
  // ParadataNodeGroup (has_paradata_nodegroup, datamodel 1.6.1). The property
  // VALUE mirrors the epoch's start_time/end_time attribute (what Matrix reads),
  // and the property is the anchor for a provenance chain
  // (combiner → extractor → document). The two views stay in sync via
  // setEpochBound / setPropertyValue.

  /** The ParadataNodeGroup attached to an epoch, or null. */
  epochParadataGroup(epochId: string): string | null {
    for (const e of this.doc.graph.edges)
      if (e.source === epochId && e.edge_type === "has_paradata_nodegroup")
        return e.target;
    return null;
  }

  /** DEV29 B9c · the nodes and edges that hold the epochs' DATES — each
   *  epoch's ParadataNodeGroup and its absolute_time_* properties, which
   *  `ensureAllEpochParadata` completes at load. They are why the same GraphML
   *  counts 90 / 166 here and 66 / 142 in `convert_graphml_to_emjson`: the
   *  status bar names them instead of hiding the difference. Live only. */
  epochDateCounts(): { nodes: number; edges: number } {
    const live = new Set(this.liveNodes().map((n) => n.id));
    const epochs = new Set(this.liveNodes().filter((n) => n.node_type === "EpochNode").map((n) => n.id));
    const pdgs = new Set<string>();
    const edges = this.liveEdges();
    let e = 0;
    for (const x of edges)
      if (x.edge_type === "has_paradata_nodegroup" && epochs.has(x.source) && live.has(x.target)) {
        pdgs.add(x.target);
        e++;
      }
    const props = new Set<string>();
    for (const x of edges)
      if (x.edge_type === "is_in_paradata_nodegroup" && pdgs.has(x.target)) {
        const p = this.node(x.source);
        const pt = String(((p?.data ?? {}) as Record<string, unknown>).property_type ?? p?.name ?? "");
        if (p && live.has(p.id) && pt.startsWith("absolute_time_")) {
          props.add(p.id);
          e++;
        }
      }
    // F5 · …and the has_property that makes each date the EPOCH's
    for (const x of edges)
      if (x.edge_type === "has_property" && epochs.has(x.source) && props.has(x.target)) e++;
    return { nodes: pdgs.size + props.size, edges: e };
  }

  /** The ParadataNodeGroup attached to ANY node via has_paradata_nodegroup, or
   *  null — the same edge the epochs use, node-agnostic (a US carries its
   *  paradata the same way an epoch carries its chronology). */
  paradataGroupOf(nodeId: string): string | null {
    return this.epochParadataGroup(nodeId);
  }

  /**
   * PDMEM1 · make an ornament (author / license / embargo) a MEMBER of the
   * referent's ParadataNodeGroup, so it shows loose inside the exploded PDG next
   * to the qualia, and the badge previews it. Ensures the referent has a PDG
   * (creates it + `has_paradata_nodegroup` if missing, like
   * `ensureEpochTemporalParadata` does for epochs) and adds
   * `is_in_paradata_nodegroup(ornament → PDG)`. Idempotent; the semantic edge
   * (`has_author`/…) is created by the caller and left untouched. Returns the
   * PDG id (null only if the referent is missing / an epoch — those use the
   * temporal PDG path).
   */
  attachAdornmentToParadata(referentId: string, ornamentId: string): string | null {
    const ref = this.node(referentId);
    if (!ref || ref.node_type === "EpochNode") return null;
    let pdgId = this.paradataGroupOf(referentId);
    if (!pdgId) {
      const pos = this.doc.layout?.positions?.[referentId];
      const g = this.addNode(
        {
          id: this.newId(),
          name: paradataGroupName(ref.name),
          node_type: "ParadataNodeGroup",
          description: "",
        },
        pos
          ? { x: pos.x + (pos.w ?? 90) + 30, y: pos.y, w: 200, h: 44 }
          : undefined,
      );
      pdgId = g.id;
      this.addEdge(referentId, pdgId, "has_paradata_nodegroup");
    }
    if (!this.hasEdge(ornamentId, pdgId, "is_in_paradata_nodegroup"))
      this.addEdge(ornamentId, pdgId, "is_in_paradata_nodegroup");
    return pdgId;
  }

  /** The PropertyNode of a given property_type inside a paradata group. */
  private propInGroup(pdgId: string, propType: string): EmNode | undefined {
    for (const e of this.doc.graph.edges) {
      if (e.edge_type === "is_in_paradata_nodegroup" && e.target === pdgId) {
        const n = this.node(e.source);
        if (
          n &&
          n.node_type === "property" &&
          (n.data as Record<string, unknown> | undefined)?.property_type ===
            propType
        )
          return n;
      }
    }
    return undefined;
  }

  /** The date of an epoch: in its paradata group, else its own `has_property` with no group
   *  (a file of the library or of another tool). Looked for only in the group, such a date was
   *  not found: a second one was born at every opening, and the first never changed (MICRO-PT153). */
  private epochDateProp(epochId: string, pdgId: string | null, propType: string): EmNode | undefined {
    const inGroup = pdgId ? this.propInGroup(pdgId, propType) : undefined;
    if (inGroup) return inGroup;
    for (const e of this.doc.graph.edges) {
      if (e.source !== epochId || e.edge_type !== "has_property" || (e.attributes as { removed?: unknown } | undefined)?.removed) continue;
      const n = this.node(e.target);
      if (n?.node_type === "property" && (n.data as Record<string, unknown> | undefined)?.property_type === propType) return n;
    }
    return undefined;
  }

  /** The epoch owning the paradata group a temporal PropertyNode lives in. */
  epochOfTemporalProperty(propId: string): string | null {
    let pdgId: string | null = null;
    for (const e of this.doc.graph.edges)
      if (e.edge_type === "is_in_paradata_nodegroup" && e.source === propId) {
        pdgId = e.target;
        break;
      }
    if (!pdgId) return this.doc.graph.edges.find((e) => e.edge_type === "has_property" && e.target === propId
      && this.node(e.source)?.node_type === "EpochNode")?.source ?? null;
    for (const e of this.doc.graph.edges)
      if (e.edge_type === "has_paradata_nodegroup" && e.target === pdgId)
        return e.source;
    return null;
  }

  /**
   * F5 · an epoch's date is BORN WHEN IT IS WRITTEN.
   *
   * Ensure the epoch's absolute_time_* PropertyNode for each bound that HAS a
   * value (or for `only`, the bound being written now) — inside the epoch's
   * ParadataNodeGroup AND with `has_property` from the epoch, which is the
   * s3Dgraphy rule (`diagnostics.paradata_group_incoherences`: a property in X's
   * group is X's `has_property`; the group gathers, the edge says whose).
   *
   * Until 2 Oct it created BOTH properties for every epoch, empty, and without
   * `has_property`: on San Pietro, 8 epochs → 16 empty properties, 16 «issues»
   * from `validate`. No bound to write → nothing is made, not even the group.
   * Idempotent — returns the group + property ids made or found.
   */
  ensureEpochTemporalParadata(
    epochId: string,
    only?: "start" | "end",
  ): { pdgId: string; startId: string | null; endId: string | null } | null {
    const epoch = this.node(epochId);
    if (!epoch || epoch.node_type !== "EpochNode") return null;
    // A phase (sub-epoch) is an EpochNode too, and gets its own temporal PDG —
    // but NO em-core anchor: a phase has no swimlane, so its box is placed
    // view-side at its sub-band's bottom-left (matrix.ts) and hidden when the
    // phase bands are off. Epochs keep the portable em-core bottom-left anchor.
    const isPhase = this.parentEpoch(epochId) != null;
    const ed = (epoch.data ?? {}) as Record<string, unknown>;
    const has = (k: string): boolean => ed[k] != null && String(ed[k]).trim() !== "";
    const wanted: Array<["absolute_time_start" | "absolute_time_end", string]> = [];
    if (only ? only === "start" : has("start_time")) wanted.push(["absolute_time_start", "start_time"]);
    if (only ? only === "end" : has("end_time")) wanted.push(["absolute_time_end", "end_time"]);
    let pdgId = this.epochParadataGroup(epochId);
    if (!pdgId && wanted.every(([pt]) => this.epochDateProp(epochId, null, pt))) return null;   // nothing to make
    // A stored position matters: Matrix skips nodes without one, so a
    // freshly-created group/property would be invisible. Seed positions in the
    // epoch's lane; the matrix anchoring pass then tucks them bottom-left.
    const lane = this.doc.layout?.swimlanes?.find((l) => l.epoch_id === epochId);
    const laneY = lane?.y ?? 0;
    const laneH = lane?.height ?? 200;
    const baseY = laneY + Math.max(0, laneH - 46);
    if (!pdgId) {
      const g = this.addNode(
        {
          id: this.newId(),
          name: paradataGroupName(epoch.name),
          node_type: "ParadataNodeGroup",
          description: "",
        },
        { x: 10, y: baseY - 4, w: 200, h: 44 },
      );
      pdgId = g.id;
      this.addEdge(epochId, pdgId, "has_paradata_nodegroup");
    }
    const slotOf = (propType: string): number => (propType === "absolute_time_start" ? 0 : 1);
    const ensureProp = (propType: string, boundKey: string): string => {
      const s = slotOf(propType);
      const existing = this.epochDateProp(epochId, pdgId, propType);
      if (existing) {
        // keep its system anchor current even for a pre-existing prop (epochs
        // only — phases are placed view-side against their sub-band)
        if (!isPhase) this.setAnchor(existing.id, epochId, "bl", s * 100, 8);
        if (!this.hasEdge(epochId, existing.id, "has_property"))
          this.addEdge(epochId, existing.id, "has_property");
        return existing.id;
      }
      const seed = ed[boundKey] != null ? String(ed[boundKey]) : "";
      // A PropertyNode's VALUE lives in `description` (the EM convention) and
      // in `data.value`, which mirrors it: addNode aligns the two.
      const p = this.addNode(
        {
          id: this.newId(),
          name: propType,
          node_type: "property",
          description: seed,
          data: { property_type: propType },
        },
        { x: 20 + s * 100, y: baseY, w: 90, h: 30 },
      );
      this.addEdge(p.id, pdgId!, "is_in_paradata_nodegroup");
      this.addEdge(epochId, p.id, "has_property");
      // system anchor: the box sits bottom-left of the epoch (rule pin, so a
      // Layout run keeps it there — resolved by em-core, portable to Heriverse).
      // Phases get no anchor: they're placed view-side against their sub-band.
      if (!isPhase) this.setAnchor(p.id, epochId, "bl", s * 100, 8);
      return p.id;
    };
    let startId: string | null = null;
    let endId: string | null = null;
    for (const [pt, bk] of wanted) {
      const id = ensureProp(pt, bk);
      if (pt === "absolute_time_start") startId = id; else endId = id;
    }
    return { pdgId, startId, endId };
  }

  /**
   * F5 · an EMPTY epoch-date placeholder: an absolute_time_* property with no
   * value, whose only tie is its membership of an epoch's paradata group (no
   * `has_property`, no provenance chain, nothing else pointing at it or from it).
   * That is exactly what EMStudio wrote until 2 Oct, and nothing a person did.
   */
  private isEmptyEpochDatePlaceholder(propId: string, pdgId: string): boolean {
    const p = this.node(propId);
    if (!p || p.node_type !== "property") return false;
    const pt = String(((p.data ?? {}) as Record<string, unknown>).property_type ?? "");
    if (pt !== "absolute_time_start" && pt !== "absolute_time_end") return false;
    const value = ((p.data ?? {}) as Record<string, unknown>).value;
    if (String(p.description ?? "").trim() !== "" || (value != null && String(value).trim() !== "")) return false;
    return this.doc.graph.edges.every((e) =>
      (e.source !== propId && e.target !== propId)
      || (e.source === propId && e.target === pdgId && e.edge_type === "is_in_paradata_nodegroup"));
  }

  /** A load-time migration that needs I/O, so it lands after the load (the
   *  glbs of the readings of 7–11 ott): the same silence as
   *  `ensureAllEpochParadata` — NO checkpoint, NO op, and `dirty` untouched —
   *  but the views are told, since they have drawn the document already.
   *  `fn` mutates the document and says whether it changed anything. */
  migrateSilently(fn: (doc: EmDocument) => boolean): void {
    if (!fn(this.doc)) return;
    const dirty = this.dirty;
    this.emit();
    this.dirty = dirty;
  }

  /**
   * The epochs' dates at load — a SILENT completion and cleaning: straight onto
   * the doc, with NO checkpoint, NO op emission and NO change event (so it
   * neither pollutes undo nor pushes structural additions to a sync host).
   *
   * F5 · three things, in this order:
   * 1. the EMPTY placeholders of files saved before 2 Oct are taken out (with
   *    their edges, positions and anchors; a group left with no member and no
   *    other tie goes too) — returned as a count, which the caller logs;
   * 2. a date that IS there (a value in the property) gets the `has_property`
   *    from its epoch that it lacked;
   * 3. an epoch with a start/end in its data and no property for it gets one —
   *    group, property, `is_in_paradata_nodegroup`, `has_property`. An epoch
   *    with no date gets nothing: the date is born when it is written.
   */
  ensureAllEpochParadata(): { placeholdersRemoved: number } {
    const g = this.doc.graph;
    const layout = (this.doc.layout ??= {});
    const positions = (layout.positions ??= {});
    // phases (has_sub_epoch targets) carry NO em-core anchor — they have no
    // swimlane, so matrix.ts places their box at the phase sub-band's
    // bottom-left and hides it when phase bands are off.
    const phaseIds = new Set<string>();
    for (const e of g.edges)
      if (e.edge_type === "has_sub_epoch") phaseIds.add(e.target);
    const order = ["absolute_time_start", "absolute_time_end"];
    const membersOf = (pdgId: string): EmNode[] =>
      g.edges
        .filter((e) => e.edge_type === "is_in_paradata_nodegroup" && e.target === pdgId)
        .map((e) => this.node(e.source))
        .filter((n): n is EmNode => !!n);
    const dropNodes = (ids: Set<string>): void => {
      if (!ids.size) return;
      g.nodes = g.nodes.filter((n) => !ids.has(n.id));
      g.edges = g.edges.filter((e) => !ids.has(e.source) && !ids.has(e.target));
      for (const id of ids) delete positions[id];
      if (layout.anchors) layout.anchors = layout.anchors.filter((a) => !ids.has(a.node));
    };
    let removed = 0;
    for (const epoch of g.nodes.filter((n) => n.node_type === "EpochNode")) {
      const pdg = this.epochParadataGroup(epoch.id);
      if (!pdg) continue;
      // 1 · the empty placeholders out
      const gone = new Set(membersOf(pdg).map((n) => n.id)
        .filter((id) => this.isEmptyEpochDatePlaceholder(id, pdg)));
      removed += gone.size;
      dropNodes(gone);
      // …and the group they were the only reason for
      if (gone.size && !membersOf(pdg).length
          && g.edges.every((e) => (e.source !== pdg && e.target !== pdg)
            || (e.edge_type === "has_paradata_nodegroup" && e.source === epoch.id && e.target === pdg))) {
        dropNodes(new Set([pdg]));
      }
    }
    for (const epoch of [...g.nodes]) {
      if (epoch.node_type !== "EpochNode") continue;
      const isPhase = phaseIds.has(epoch.id);
      const ed = (epoch.data ?? {}) as Record<string, unknown>;
      let pdgId = this.epochParadataGroup(epoch.id);
      const props = pdgId
        ? membersOf(pdgId).filter((n) => n.node_type === "property"
            && order.includes(String(((n.data ?? {}) as Record<string, unknown>).property_type)))
        : [];
      // 2 · the dates already there: anchored, and the EPOCH's (has_property)
      for (const p of props) {
        const s = order.indexOf(String(((p.data ?? {}) as Record<string, unknown>).property_type));
        if (!isPhase) this.setAnchor(p.id, epoch.id, "bl", s * 100, 8);
        if (!g.edges.some((e) => e.source === epoch.id && e.target === p.id && e.edge_type === "has_property")) {
          g.edges.push({ id: `${epoch.id}__has_property__${p.id}`, source: epoch.id,
                         target: p.id, edge_type: "has_property" });
        }
      }
      // 3 · a bound written in the epoch's data with no property for it
      const missing = ([["absolute_time_start", "start_time"], ["absolute_time_end", "end_time"]] as const)
        .filter(([pt, bk]) => ed[bk] != null && String(ed[bk]).trim() !== ""
          && !props.some((p) => ((p.data ?? {}) as Record<string, unknown>).property_type === pt)
          && !this.epochDateProp(epoch.id, null, pt));
      if (!missing.length) continue;
      const lane = layout.swimlanes?.find((l) => l.epoch_id === epoch.id);
      const baseY = (lane?.y ?? 0) + Math.max(0, (lane?.height ?? 200) - 46);
      // DERIVED ids, not fresh ones: this runs at every READING of a file, so the
      // same file opened twice must make the same nodes. Measured on 16 Oct 2026
      // (MICRO-PORTA-IN-STANZA-DAL-MOTORE): Templu Mare v3.2 gave 9 new nodes and
      // 15 edges at each opening, and a second «Bring into a room…» of the same
      // file seated them again in the room — 24 operations instead of 0. From the
      // epoch's id, which is unique: a group and a property per bound, at most.
      // (`ensureEpochTemporalParadata`, a person's gesture, keeps `newId`.)
      const taken = (id: string): boolean => g.nodes.some((n) => n.id === id);
      if (!pdgId) {
        pdgId = `${epoch.id}__paradata`;
        if (taken(pdgId)) pdgId = this.newId();
        g.nodes.push({
          id: pdgId,
          name: paradataGroupName(epoch.name),
          node_type: "ParadataNodeGroup",
          description: "",
        });
        positions[pdgId] = { x: 10, y: baseY - 4, w: 200, h: 44 };
        g.edges.push({
          id: `${epoch.id}__has_paradata_nodegroup__${pdgId}`,
          source: epoch.id,
          target: pdgId,
          edge_type: "has_paradata_nodegroup",
        });
      }
      for (const [pt, bk] of missing) {
        const s = order.indexOf(pt);
        let pid = `${epoch.id}__${pt}`;
        if (taken(pid)) pid = this.newId();
        g.nodes.push({
          id: pid,
          name: pt,
          node_type: "property",
          // the value in both places (description and data.value)
          description: String(ed[bk]),
          data: { property_type: pt, value: String(ed[bk]) },
        });
        positions[pid] = { x: 20 + s * 100, y: baseY, w: 90, h: 30 };
        g.edges.push({
          id: `${pid}__is_in_paradata_nodegroup__${pdgId}`,
          source: pid,
          target: pdgId,
          edge_type: "is_in_paradata_nodegroup",
        });
        g.edges.push({ id: `${epoch.id}__has_property__${pid}`, source: epoch.id,
                       target: pid, edge_type: "has_property" });
        // system anchor: epoch bottom-left (resolved by em-core on layout).
        // Phases carry no anchor — matrix.ts places their box view-side.
        if (!isPhase)
          (layout.anchors ??= []).push({ node: pid, to: epoch.id, corner: "bl", dx: s * 100, dy: 8 });
      }
    }
    return { placeholdersRemoved: removed };
  }

  // ---- Phases (sub-epochs, EM 1.6 periodisation) -----------------------
  // A phase is an EpochNode connected to its parent epoch by has_sub_epoch
  // (reverse is_in_epoch). Phases partition the parent's time-span. Rendering
  // as lane sub-bands comes later; here we manage the data + coherence.

  /** The sub-epochs (phases) of an epoch, in creation order. */
  epochPhases(epochId: string): string[] {
    const out: string[] = [];
    for (const e of this.doc.graph.edges)
      if (e.edge_type === "has_sub_epoch" && e.source === epochId)
        out.push(e.target);
    return out;
  }

  /** The parent epoch of a phase (via has_sub_epoch), or null if top-level. */
  parentEpoch(phaseId: string): string | null {
    // MICRO-PT30 · a nesting removed in a room is a tombstone, not a parent
    for (const e of this.doc.graph.edges)
      if (e.edge_type === "has_sub_epoch" && e.target === phaseId && !edgeRemoved(e))
        return e.source;
    return null;
  }

  /** True if no unit is attributed to this epoch (or its phases) via
   *  has_first_epoch / survive_in_epoch — i.e. it is safe to reorder without
   *  risking upward-connection errors. */
  isEpochEmpty(epochId: string): boolean {
    const ids = new Set([epochId, ...this.epochPhases(epochId)]);
    for (const e of this.doc.graph.edges)
      if (
        (e.edge_type === "has_first_epoch" ||
          e.edge_type === "survive_in_epoch") &&
        ids.has(e.target)
      )
        return false;
    return true;
  }

  /** Create a phase (sub-epoch) under an epoch: an EpochNode joined by
   *  has_sub_epoch. No swimlane (rendering as a lane sub-band comes later). */
  addPhase(epochId: string, name?: string | ((n: number) => string), pos?: LayoutRect): EmNode {
    this.checkpoint();
    // the FIRST phase of a top-level epoch absorbs all the epoch's directly
    // attributed units, so there is no confusing "unphased" residual; the user
    // then adds more phases and repartitions (E.D., 2026-07).
    const isFirstPhase =
      this.parentEpoch(epochId) == null && this.epochPhases(epochId).length === 0;
    const id = this.newId();
    const n = this.epochPhases(epochId).length + 1;
    const node: EmNode = {
      id,
      // DEV29 B9a · the default name is the caller's, in the interface
      // language («fase Fase 2 creata», never «fase Phase 2 creata»)
      name: typeof name === "function" ? name(n) : name ?? `Phase ${n}`,
      node_type: "EpochNode",
      description: "",
    };
    this.stampNew(node);
    this.doc.graph.nodes.push(node);
    if (pos) {
      const layout = (this.doc.layout ??= {});
      (layout.positions ??= {})[id] = pos;
    }
    this.emit();
    this.emitOp({ op: "add_node", node });
    this.addEdge(epochId, id, "has_sub_epoch");
    // give the new phase its temporal PDG right away (auto for all phases, like
    // epochs). The has_sub_epoch edge is in place, so ensureEpochTemporalParadata
    // sees it as a phase and skips the em-core anchor (view-side placement).
    this.ensureEpochTemporalParadata(id);
    // absorb the epoch's units into this first phase (re-target has_first_epoch /
    // survive_in_epoch that pointed at the epoch to the new phase)
    if (isFirstPhase) {
      const g = this.doc.graph;
      const removed = g.edges.filter(
        (e) =>
          (e.edge_type === "has_first_epoch" ||
            e.edge_type === "survive_in_epoch") &&
          e.target === epochId,
      );
      if (removed.length) {
        const rset = new Set(removed);
        g.edges = g.edges.filter((e) => !rset.has(e));
        const added: EmEdge[] = removed.map((e) => ({
          id: `${e.source}__${e.edge_type}__${id}`,
          source: e.source,
          target: id,
          edge_type: e.edge_type,
        }));
        g.edges.push(...added);
        this.emit();
        for (const e of removed) this.emitOp({ op: "delete_edge", edge: e });
        for (const e of added) this.emitOp({ op: "add_edge", edge: e });
      }
    }
    return node;
  }

  /** Chronology-coherence warnings for an epoch and its phases: bounds order,
   *  phases within the parent span, sibling phase overlap. Empty = coherent. */
  epochCoherenceWarnings(epochId: string): string[] {
    const warns: string[] = [];
    const num = (v: unknown): number | null => {
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    };
    const bounds = (
      id: string,
    ): { s: number | null; e: number | null; name: string } => {
      const d = (this.node(id)?.data ?? {}) as Record<string, unknown>;
      return {
        s: num(d.start_time),
        e: num(d.end_time),
        name: this.node(id)?.name ?? id,
      };
    };
    // A bound that was typed but doesn't parse as a number is silently ignored
    // by the ordering/coherence maths — flag it so the user knows their date
    // won't sort the lane.
    const nonNumericWarn = (id: string): void => {
      const d = (this.node(id)?.data ?? {}) as Record<string, unknown>;
      const name = this.node(id)?.name ?? id;
      for (const [k, lbl] of [
        ["start_time", "start"],
        ["end_time", "end"],
      ] as const) {
        const raw = d[k];
        if (raw != null && String(raw).trim() !== "" && num(raw) == null)
          warns.push(`${name}: ${lbl} "${raw}" is not a number.`);
      }
    };
    // If this is a PHASE, report ITS conflicts (vs the parent span + siblings)
    // so the same warnings show at phase level, not only on the parent epoch.
    const parentId = this.parentEpoch(epochId);
    if (parentId != null) {
      const par = bounds(parentId);
      const ph = bounds(epochId);
      nonNumericWarn(epochId);
      if (ph.s != null && ph.e != null && ph.s > ph.e)
        warns.push(`${ph.name}: start (${ph.s}) is after end (${ph.e}).`);
      if (par.s != null && ph.s != null && ph.s < par.s)
        warns.push(`${ph.name}: starts before its epoch (${ph.s} < ${par.s}).`);
      if (par.e != null && ph.e != null && ph.e > par.e)
        warns.push(`${ph.name}: ends after its epoch (${ph.e} > ${par.e}).`);
      for (const sid of this.epochPhases(parentId)) {
        if (sid === epochId) continue;
        const sib = bounds(sid);
        if (
          ph.s != null &&
          ph.e != null &&
          sib.s != null &&
          sib.e != null &&
          ph.s < sib.e &&
          sib.s < ph.e
        )
          warns.push(`${ph.name} overlaps ${sib.name}.`);
      }
      return warns;
    }
    const ep = bounds(epochId);
    nonNumericWarn(epochId);
    for (const pid of this.epochPhases(epochId)) nonNumericWarn(pid);
    if (ep.s != null && ep.e != null && ep.s > ep.e)
      warns.push(`${ep.name}: start (${ep.s}) is after end (${ep.e}).`);
    const phases = this.epochPhases(epochId).map(bounds);
    for (const ph of phases) {
      if (ph.s != null && ph.e != null && ph.s > ph.e)
        warns.push(`${ph.name}: start (${ph.s}) is after end (${ph.e}).`);
      if (ep.s != null && ph.s != null && ph.s < ep.s)
        warns.push(`${ph.name}: starts before its epoch (${ph.s} < ${ep.s}).`);
      if (ep.e != null && ph.e != null && ph.e > ep.e)
        warns.push(`${ph.name}: ends after its epoch (${ph.e} > ${ep.e}).`);
    }
    const withStart = phases.filter((p) => p.s != null) as {
      s: number;
      e: number | null;
      name: string;
    }[];
    withStart.sort((a, b) => a.s - b.s);
    for (let i = 1; i < withStart.length; i++)
      if (
        withStart[i - 1].e != null &&
        withStart[i].s < (withStart[i - 1].e as number)
      )
        warns.push(`${withStart[i].name} overlaps ${withStart[i - 1].name}.`);
    return warns;
  }

  // ---- chronology ordering & cross-epoch validation (item 10) ----------

  /** Numeric start_time of an epoch/phase, or null if unset/non-numeric. */
  private startOf(id: string): number | null {
    const n = Number((this.node(id)?.data as { start_time?: unknown })?.start_time);
    // BUGFIX-EPOCH: an undated epoch has no finite start_time → null, so the
    // ordering keeps it in document/manual order instead of treating it as a
    // date. A real, explicit -10000 (e.g. a "Geologic" epoch, as in Aiano) is a
    // legitimate oldest date and is NOT special-cased.
    return Number.isFinite(n) ? n : null;
  }
  private endOf(id: string): number | null {
    const n = Number((this.node(id)?.data as { end_time?: unknown })?.end_time);
    return Number.isFinite(n) ? n : null;
  }

  /** Ids of the top-level epochs (EpochNodes that are not a phase). */
  topEpochIds(): string[] {
    return this.doc.graph.nodes
      .filter(
        (n) =>
          (n.node_type === "EpochNode" || n.node_type === "epoch") &&
          this.parentEpoch(n.id) == null,
      )
      .map((n) => n.id);
  }

  /** Top-level epochs in CHRONOLOGICAL reading order — OLDEST first (a story
   *  runs forward in time). Uses the same date key the lanes order by
   *  (`start_time` via `startOf`); undated epochs keep their document order and
   *  fall after the dated ones. Reused by the narrative auto-scaffold (NARR1). */
  topEpochIdsChrono(): string[] {
    const ids = this.topEpochIds();
    const pos = new Map(ids.map((id, i) => [id, i]));
    return ids.slice().sort((a, b) => {
      const sa = this.startOf(a);
      const sb = this.startOf(b);
      if (sa == null && sb == null) return pos.get(a)! - pos.get(b)!;
      if (sa == null) return 1;
      if (sb == null) return -1;
      return sa - sb || pos.get(a)! - pos.get(b)!;
    });
  }

  /** Does the current lane stack (top→bottom) follow newest-first chronology?
   *  Undated epochs are skipped (can't judge). True when there's nothing to
   *  order or dates agree with the visual order. */
  lanesMatchDateOrder(): boolean {
    const lanes = this.doc.layout?.swimlanes;
    if (!lanes || lanes.length < 2) return true;
    const order = lanes
      .filter((l) => this.parentEpoch(l.epoch_id) == null)
      .slice()
      .sort((a, b) => a.y - b.y)
      .map((l) => l.epoch_id);
    let prev: number | null = null;
    for (const id of order) {
      const s = this.startOf(id);
      if (s == null) continue;
      if (prev != null && s > prev) return false; // a lower lane is NEWER
      prev = s;
    }
    return true;
  }

  /**
   * Move a PHASE one slot up (dir −1) or down (dir +1) among its siblings.
   * Returns false when the move would be meaningless — see below.
   *
   * **Phases are ordered by their DATE, not by an order field.** The Matrix builds
   * the sub-band stack by sorting a parent's phases on `start_time`, newest on
   * top (`views/matrix.ts`, `collect`); only UNDATED phases fall back to the order
   * of their `has_sub_epoch` edges, which is what this method swaps.
   *
   * So: for undated phases — the normal case right after creating them — this is
   * the reorder the user expects. For a DATED phase it would be a no-op, because
   * the sort puts it straight back. **Refused rather than silently ignored**, on
   * the same principle as `reorderEpoch` refusing a non-empty epoch: a button that
   * looks like it worked and did nothing is worse than one that says no. The
   * caller shows the buttons disabled, and the way to move a dated phase is to
   * change its date.
   *
   * Edge order — not a layout field — because a phase sequence IS chronological
   * information about the site, unlike lane y or a camera position: it belongs in
   * the document.
   */
  reorderPhase(phaseId: string, dir: -1 | 1): boolean {
    const parent = this.parentEpoch(phaseId);
    if (!parent) return false; // not a phase
    const siblings = this.epochPhases(parent);
    if (siblings.length < 2) return false;
    const dated = (id: string): boolean => this.startOf(id) != null;
    const i = siblings.indexOf(phaseId);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= siblings.length) return false;
    // Either endpoint dated → the date decides, and the swap would be undone by
    // the sort. Say no.
    if (dated(phaseId) || dated(siblings[j])) return false;

    // Swap the two `has_sub_epoch` edges in place, which is what the undated
    // fallback order reads.
    const edges = this.doc.graph.edges;
    const at = (target: string): number =>
      edges.findIndex(
        (e) => e.edge_type === "has_sub_epoch" &&
          e.source === parent && e.target === target,
      );
    const ei = at(phaseId);
    const ej = at(siblings[j]);
    if (ei < 0 || ej < 0) return false;
    this.checkpoint();
    [edges[ei], edges[ej]] = [edges[ej], edges[ei]];
    this.emit();
    return true;
  }

  /** Does this epoch/phase declare a start date? Public because the UI needs to
   *  EXPLAIN why a reorder is refused, and `startOf` is an internal accessor —
   *  the question the interface asks is "is it dated", not "what is its start". */
  isDated(epochId: string): boolean {
    return this.startOf(epochId) != null;
  }

  /** True when this phase can be moved in direction `dir` — drives whether the
   *  inspector offers the button at all, so the answer comes from one place. */
  canReorderPhase(phaseId: string, dir: -1 | 1): boolean {
    const parent = this.parentEpoch(phaseId);
    if (!parent) return false;
    const siblings = this.epochPhases(parent);
    const i = siblings.indexOf(phaseId);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= siblings.length) return false;
    return this.startOf(phaseId) == null && this.startOf(siblings[j]) == null;
  }

  /** Reorder the top-level swimlanes newest-first by start_time (undated → tail,
   *  stable). Layout-only, like reorderEpoch — NOT gated by isEpochEmpty because
   *  this is canonicalisation, not an arbitrary move; the caller runs a
   *  from-sketch relayout so em-core re-lays nodes into the new lane order. */
  sortLanesByDate(): void {
    const lanes = this.doc.layout?.swimlanes;
    if (!lanes || lanes.length < 2) return;
    const tops = lanes.filter((l) => this.parentEpoch(l.epoch_id) == null);
    if (tops.length < 2) return;
    this.checkpoint();
    const idx = new Map(tops.map((l, i) => [l, i]));
    const sorted = [...tops].sort((a, b) => {
      const sa = this.startOf(a.epoch_id);
      const sb = this.startOf(b.epoch_id);
      if (sa == null && sb == null) return idx.get(a)! - idx.get(b)!;
      if (sa == null) return 1;
      if (sb == null) return -1;
      if (sb !== sa) return sb - sa; // newest (larger start) on top
      return idx.get(a)! - idx.get(b)!;
    });
    let y = Math.min(...tops.map((l) => l.y));
    sorted.forEach((l, i) => {
      l.order = i;
      l.y = y;
      y += l.height;
    });
    this.emit();
  }

  /** Overlaps between the date spans of top-level epochs (a real chronology
   *  conflict — two epochs claiming the same absolute time). Gaps are NOT
   *  reported: a hiatus between epochs is legitimate in archaeology. */
  crossEpochWarnings(): string[] {
    // the words of the warnings table; the Chronology window says it in the
    // reader's language, from the same data (`epochOverlaps`)
    return this.epochOverlaps().map((o) =>
      `${this.node(o.later)?.name ?? o.later} overlaps ${this.node(o.earlier)?.name ?? o.earlier} by ${o.delta} years (${o.from}–${o.to}).`);
  }

  /**
   * AUDIT N5 · the OVERLAPS between top-level epochs, as data: which two, the
   * interval they share and its length, and whether one lies entirely inside
   * the other (then it is usually a PHASE of it, E.D.: «epoche e periodi non si
   * sovrappongono»).
   *
   * EVERY PAIR, not neighbours by start. The old check compared each epoch
   * with the one before it only, so an epoch nested in a long one hid the next
   * overlap: measured on `chronology-overlaps.em.json`, Medioevo 900–1300 with
   * Alto medioevo 950–1100 inside it and Tardo medioevo 1280–1450 — the 20
   * years Tardo medioevo shares with Medioevo were never reported.
   */
  epochOverlaps(): EpochOverlap[] {
    const tops = this.topEpochIds()
      .map((id) => ({ id, s: this.startOf(id), e: this.endOf(id) }))
      .filter((x): x is { id: string; s: number; e: number } => x.s != null && x.e != null && x.s <= x.e);
    const out: EpochOverlap[] = [];
    for (let i = 0; i < tops.length; i++)
      for (let j = i + 1; j < tops.length; j++) {
        const [p, q] = [tops[i], tops[j]];
        const from = Math.max(p.s, q.s), to = Math.min(p.e, q.e);
        if (from >= to) continue;
        // the LATER is the one that starts later (a tie: the one that ends first)
        const later = p.s !== q.s ? (p.s > q.s ? p : q) : (p.e <= q.e ? p : q);
        const earlier = later === p ? q : p;
        const inP = p.s >= q.s && p.e <= q.e, inQ = q.s >= p.s && q.e <= p.e;
        const inner = inP && inQ ? later : inP ? p : inQ ? q : null;
        const outer = inner ? (inner === p ? q : p) : null;
        out.push({
          later: later.id, earlier: earlier.id, from, to, delta: to - from,
          inner: inner?.id ?? null, outer: outer?.id ?? null,
          overhang: inner ? 0 : Math.min(Math.abs(later.e - earlier.e), Math.abs(later.s - earlier.s)),
        });
      }
    // the widest first: the one most likely to be a wrong bound
    return out.sort((a, b) => b.delta - a.delta || a.from - b.from);
  }

  /** AUDIT N5 · «Rendi fase di Y»: X becomes a sub-epoch of Y (`has_sub_epoch`).
   *  Its units stay with it (their `has_first_epoch` still points at X), its
   *  lane goes (a phase is a band inside its epoch's lane). One undo step. */
  makePhaseOf(innerId: string, outerId: string): void {
    if (innerId === outerId || !this.node(innerId) || !this.node(outerId)) return;
    this.batch(() => {
      for (const e of this.doc.graph.edges.filter((x) => x.edge_type === "has_sub_epoch" && x.target === innerId))
        this.deleteEdge(e);
      this.addEdge(outerId, innerId, "has_sub_epoch");
      const lanes = this.doc.layout?.swimlanes;
      if (Array.isArray(lanes)) {
        const kept = lanes.filter((l) => l.epoch_id !== innerId);
        kept.forEach((l, i) => { l.order = i; });
        this.doc.layout!.swimlanes = kept;
      }
    });
  }

  /** AUDIT N5 · «— epoca —»: a phase goes back to being an epoch. One step. */
  makeTopEpoch(phaseId: string): void {
    const edges = this.doc.graph.edges.filter((x) => x.edge_type === "has_sub_epoch" && x.target === phaseId);
    if (!edges.length) return;
    this.batch(() => { for (const e of edges) this.deleteEdge(e); });
  }

  /** All chronology problems across the document: cross-epoch span overlaps +
   *  every top-level epoch's coherence warnings (start>end, phases outside the
   *  parent span, sibling-phase overlaps, non-numeric bounds — the per-epoch
   *  call already covers that epoch's phases). Deduped, for the ingestion /
   *  banner report. Lane ordering (lanesMatchDateOrder) is reported separately
   *  because it has a one-click fix. */
  chronologyIssues(): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    const add = (w: string) => {
      if (!seen.has(w)) {
        seen.add(w);
        out.push(w);
      }
    };
    for (const w of this.crossEpochWarnings()) add(w);
    for (const id of this.topEpochIds())
      for (const w of this.epochCoherenceWarnings(id)) add(w);
    return out;
  }

  /** Set an epoch's start/end bound; mirror the value into its
   *  absolute_time_* PropertyNode when the paradata group exists. */
  setEpochBound(epochId: string, which: "start" | "end", value: string): void {
    // AUDIT N5 · the bound and its absolute_time_* property: ONE undo step
    this.batch(() => this.setEpochBoundNow(epochId, which, value));
  }
  private setEpochBoundNow(epochId: string, which: "start" | "end", value: string): void {
    const epoch = this.node(epochId);
    if (!epoch) return;
    const v = value.trim();
    const boundKey = which === "start" ? "start_time" : "end_time";
    const propType =
      which === "start" ? "absolute_time_start" : "absolute_time_end";
    const d = { ...((epoch.data ?? {}) as Record<string, unknown>) };
    // Store the bound as a NUMBER when it parses (canonical sort key — em-core
    // reads it with as_f64 to order the lanes, and a JSON string there sorts to
    // f64::MIN). A non-numeric entry is kept as-is (surfaced by
    // epochCoherenceWarnings) so nothing the user typed is silently dropped.
    if (v === "") delete d[boundKey];
    else {
      const n = Number(v);
      d[boundKey] = Number.isFinite(n) && v !== "" ? n : v;
    }
    this.updateNode(epochId, { data: d });
    // F5 · writing a bound is what gives the epoch its date property (group,
    // property, has_property) — erasing one leaves the property, emptied: it is
    // the person's, and may carry a provenance chain
    if (v !== "") this.ensureEpochTemporalParadata(epochId, which);
    const p = this.epochDateProp(epochId, this.epochParadataGroup(epochId), propType);
    if (p) this.updateNode(p.id, { description: v }); // updateNode mirrors it into data.value
  }

  /** Set a PropertyNode's value; if it is an epoch temporal property, mirror
   *  the value back onto the owning epoch's start_time/end_time. */
  /** MICRO-PT144 (s3Dgraphy MICRO-COL10, `set_range`) · two limits in place of
   *  the value, one of the two may be missing: the value goes, and the
   *  description with it when it was only its mirror. Both null: nothing. */
  setPropertyRange(propId: string, min: number | null, max: number | null): void {
    const p = this.node(propId);
    if (!p) return;
    const patch = rangePatch(p, min, max);
    if (patch) this.updateNode(propId, patch as Partial<EmNode>);
  }

  setPropertyValue(propId: string, value: string): void {
    const p = this.node(propId);
    if (!p) return;
    const v = value.trim();
    // the value lives in `description` (uniform with real EM property data)
    // AND in `data.value`, where s3Dgraphy reads it (`PropertyNode.value`):
    // FONTE · measured 9 Oct 2026, the library's `source_changed` compares the
    // value an extractor read with `data.value` only, so a value written in
    // the description alone was «None» to it — both, always, together
    const pd = { ...((p.data ?? {}) as Record<string, unknown>) };
    if (v === "") delete pd.value;
    else { pd.value = v; delete pd[RANGE_KEY]; }   // MICRO-PT144 · one value replaces the range (s3Dgraphy drop_range)
    // MICRO-K · a definition's description is its interpretation: the value
    // alone, and updateNode carries the description only while the two are one
    if (isInterpreted(p)) this.updateNode(propId, { data: pd });
    else this.updateNode(propId, { description: v, data: pd });
    const propType = ((p.data ?? {}) as Record<string, unknown>).property_type;
    if (propType === "absolute_time_start" || propType === "absolute_time_end") {
      const epochId = this.epochOfTemporalProperty(propId);
      const epoch = epochId ? this.node(epochId) : undefined;
      if (epoch) {
        const boundKey =
          propType === "absolute_time_start" ? "start_time" : "end_time";
        const ed = { ...((epoch.data ?? {}) as Record<string, unknown>) };
        if (v === "") delete ed[boundKey];
        else ed[boundKey] = v;
        this.updateNode(epoch.id, { data: ed });
      }
    }
  }

  /**
   * `attributes` are DECLARED attributes of the relation — today one:
   * `inherited: true` on the `has_property` of an heir (connections 1.6.23). They
   * travel in the op (`add_edge` carries them, crdt.ts and s3dgraphy crdt.py
   * alike), so a declaration made live reaches the other side as a declaration.
   */
  addEdge(source: string, target: string, edgeType: string,
          attributes?: Record<string, unknown>, wantId?: string): EmEdge {
    // MICRO-PT124 · the guardian, before anything is written: a relation that
    // would close a cycle in time is not written. Inside a gesture (a batch)
    // the gesture is taken back whole; alone, it is said and nothing happens.
    if (this.guarding && relationKind(edgeType)) {
      const refusal = checkRelations(this.timeIndex(), [{ source, target, edge_type: edgeType }]);
      if (refusal) {
        this.lastCycleRefusal = refusal;
        if (this.batchDepth > 0) throw new CycleRefusedError(refusal);
        DocumentStore.onCycleRefused?.(this, refusal);
        return { id: "", source, target, edge_type: edgeType };
      }
    }
    const ixBefore = this.timeIx && this.timeSig === this.timeSignature() ? this.timeIx : null;
    this.checkpoint();
    // MICRO-PT136 · the same relation removed in a room (its tombstone kept, P4.1):
    // written again under its own id — a later add brings a relation back — and
    // never as a second edge beside its tombstone
    const dead = this.doc.graph.edges.findIndex((e) => e.source === source && e.target === target && e.edge_type === edgeType
      && !!((e.attributes ?? {}) as { removed?: { ts?: string } }).removed?.ts);
    if (dead >= 0) {
      wantId ??= this.doc.graph.edges[dead].id;
      this.doc.graph.edges.splice(dead, 1);
    }
    const ids = new Set(this.doc.graph.edges.map((e) => e.id));
    // `wantId`: an id the caller derives (resources.ts writes s3Dgraphy's own
    // edge ids, `<res>~>…`, so both tools land on the same edge)
    let id = wantId ?? `${source}__${edgeType}__${target}`;
    let i = 2;
    const base = id;
    while (ids.has(id)) id = `${base}__${i++}`;
    const origin = DocumentStore.originOf?.(edgeType) ?? null;
    const attrs = origin && !(attributes && "origin" in attributes)
      ? { ...(attributes ?? {}), origin } : attributes;
    const edge: EmEdge = { id, source, target, edge_type: edgeType,
                           ...(attrs && Object.keys(attrs).length
                             ? { attributes: { ...attrs } } : {}) };
    this.doc.graph.edges.push(edge);
    this.emit();
    // the index follows the relation in place: a gesture that writes many
    // (a batch, a paste) does not rebuild it at every edge
    if (ixBefore) { ixBefore.add(edge); this.timeSig = this.timeSignature(); }
    this.emitOp({ op: "add_edge", edge });
    return edge;
  }

  hasEdge(source: string, target: string, edgeType: string): boolean {
    return this.doc.graph.edges.some(
      (e) =>
        e.source === source && e.target === target && e.edge_type === edgeType,
    );
  }

  deleteNode(id: string): void {
    this.checkpoint();
    const g = this.doc.graph;
    // MICRO-F p.3 · a D.nn used and then deleted does not come back
    const gone = g.nodes.find((n) => n.id === id);
    if (gone?.node_type === "document") rememberDocumentNumber(this.doc, gone.name);
    g.nodes = g.nodes.filter((n) => n.id !== id);
    // MICRO-FL1 · the edges that go with the node are said on the wire too: a
    // copy that only got the tombstone kept them alive and went on drawing them
    const removed: EmEdge[] = [];
    g.edges = g.edges.filter((e) => {
      if (e.source !== id && e.target !== id) return true;
      removed.push(e);
      return false;
    });
    const layout = this.doc.layout;
    if (layout) {
      if (layout.positions) delete layout.positions[id];
      if (layout.folded_groups)
        layout.folded_groups = layout.folded_groups.filter((f) => f !== id);
      if (layout.group_spaces) {
        delete layout.group_spaces[id];
        for (const space of Object.values(layout.group_spaces))
          delete space[id];
      }
    }
    this.emit();
    const ts = nowOpIso();   // MICRO-PT154 · one gesture, one clock: what went together is read together
    for (const e of removed) this.emitOp({ op: "delete_edge", edge: e, ts });
    this.emitOp({ op: "delete_node", node_id: id, ts });
  }

  /**
   * FONTE · remove a node LEAVING ITS TRACE (s3dgraphy
   * `property_source.remove_keeping_trace`): the node stays with its id, name
   * and last value, marked as the CRDT marks a deletion (`data.removed =
   * {ts, by}`); its edges stay, so the chains that lean on it still read. On
   * the wire it is the same `remove_node` an ordinary deletion sends — the
   * relay keeps the edges of a removed node, and so does this store here.
   * The views draw it as a trace while a live edge reaches it (`main.ts`).
   */
  removeKeepingTrace(id: string): void {
    const n = this.node(id);
    if (!n) return;
    this.checkpoint();
    const ts = nowOpIso();
    const by = this.editorOrcid();
    ((n.data ??= {}) as Record<string, unknown>).removed = by ? { ts, by } : { ts };
    this.emit();
    this.emitOp({ op: "delete_node", node_id: id, ts });
  }

  /**
   * FONTE · «Ripristina» a trace: the node, and the relations that went with it.
   * MICRO-PT154 · by the road of the undo of a deletion (`rebear`): the node
   * travels WHOLE and its relations with it. Until dev.224 only its name did
   * (`update_field`), and the page that had deleted it has no node to write a
   * name on: whoever pressed the button saw it back, the others did not.
   * Answers the relations that cannot come back (their other end is gone).
   */
  restoreTrace(id: string): EmEdge[] {
    const n = this.node(id);
    if (!n || !isRemoved(n as unknown as Payload)) return [];
    return this.bringBack([{ node: n }], this.goneWith(n));
  }

  /** the relations removed in the same gesture as this node: by the same hand,
   *  at the same clock (an EMStudio before MICRO-PT154 stamped them one by one,
   *  just before the node) */
  private goneWith(node: EmNode): EmEdge[] {
    const mark = tombstoneOf(node as unknown as Payload);
    const at = Date.parse(String(mark?.ts ?? ""));
    const who = (v: unknown): string => String(v ?? "").replace(/^https?:\/\/orcid\.org\//, "");
    const before = (e: EmEdge): number => {
      const r = ((e.attributes ?? {}) as { removed?: { ts?: string; by?: string } }).removed;
      return r?.ts && who(r.by) === who(mark?.by) ? at - Date.parse(r.ts) : NaN;
    };
    const its = this.doc.graph.edges.filter((e) => (e.source === node.id || e.target === node.id) && before(e) >= 0 && before(e) <= 150);
    const exact = its.filter((e) => before(e) === 0);
    return exact.length ? exact : its;
  }

  /**
   * MICRO-PT154 · nodes and relations somebody removed, put back in ONE step:
   * the one road of «Ripristina» (a trace) and «Rimetti» (the notice). A node is
   * the one under its tombstone here when there is one, with what was written on
   * it since; it stays its author's. What is there already is left alone, so
   * two people who restore together make nothing twice. A relation comes back
   * only between two live ends; the others are answered, for the person to read.
   */
  bringBack(nodes: ReadonlyArray<{ node: EmNode; pos?: LayoutRect }>, edges: readonly EmEdge[]): EmEdge[] {
    const lost: EmEdge[] = [];
    const stands = (id: string): boolean => { const n = this.node(id); return !!n && !isRemoved(n as unknown as Payload); };
    // a relation put back as it was is not a new claim (MICRO-PT124 §4)
    this.unguarded(() => this.batch(() => {
      for (const { node: given, pos } of nodes) {
        if (stands(given.id)) continue;
        const node = JSON.parse(JSON.stringify(this.node(given.id) ?? given)) as EmNode;
        delete ((node.data ?? {}) as Record<string, unknown>).removed;
        this.addNode(node, this.doc.layout?.positions?.[node.id] ?? pos, true);
      }
      for (const e of edges) {
        if (!stands(e.source) || !stands(e.target)) { lost.push(e); continue; }
        const { removed: _gone, ...attributes } = (e.attributes ?? {}) as Record<string, unknown>;
        const { attributes: _a, ...bare } = e;
        this.reAddEdge({ ...bare, ...(Object.keys(attributes).length ? { attributes } : {}) } as EmEdge);
      }
    }));
    return lost;
  }

  /** FONTE · declare attributes on an edge that exists (an heir's
   *  `inherited`, s3dgraphy `declare_inheritance`): on the wire an `add_edge`
   *  of the same relation with them, which the CRDT folds into the edge. */
  setEdgeAttributes(edge: EmEdge, attributes: Record<string, unknown>): void {
    const e = this.doc.graph.edges.find((x) => (edge.id && x.id === edge.id) ||
      (x.source === edge.source && x.target === edge.target && x.edge_type === edge.edge_type));
    if (!e) return;
    this.checkpoint();
    const a = { ...((e.attributes ?? {}) as Record<string, unknown>), ...attributes };
    for (const [k, v] of Object.entries(attributes)) if (v === undefined || v === null) delete a[k];
    if (Object.keys(a).length) e.attributes = a;
    else delete e.attributes;
    this.emit();
    this.emitOp({ op: "add_edge", edge: e });
  }

  /** Delete several nodes as ONE undo step (multi-selection). */
  deleteNodes(ids: string[]): void {
    if (!ids.length) return;
    if (ids.length === 1) return this.deleteNode(ids[0]);
    this.checkpoint();
    const set = new Set(ids);
    const g = this.doc.graph;
    g.nodes = g.nodes.filter((n) => !set.has(n.id));
    // MICRO-FL1 · as deleteNode: every edge that goes leaves on the wire, once
    // (an edge between two deleted nodes is one edge, one delete_edge)
    const removed: EmEdge[] = [];
    g.edges = g.edges.filter((e) => {
      if (!set.has(e.source) && !set.has(e.target)) return true;
      removed.push(e);
      return false;
    });
    const layout = this.doc.layout;
    if (layout) {
      for (const id of ids) {
        if (layout.positions) delete layout.positions[id];
        if (layout.group_spaces) {
          delete layout.group_spaces[id];
          for (const space of Object.values(layout.group_spaces))
            delete space[id];
        }
      }
      if (layout.folded_groups)
        layout.folded_groups = layout.folded_groups.filter((f) => !set.has(f));
    }
    this.emit();
    const ts = nowOpIso();
    for (const e of removed) this.emitOp({ op: "delete_edge", edge: e, ts });
    for (const id of ids) this.emitOp({ op: "delete_node", node_id: id, ts });
  }

  deleteEdge(edge: EmEdge): void {
    this.checkpoint();
    const g = this.doc.graph;
    const ix = g.edges.findIndex(
      (e) =>
        (edge.id && e.id === edge.id) ||
        (e.source === edge.source &&
          e.target === edge.target &&
          e.edge_type === edge.edge_type),
    );
    let removed: EmEdge | null = null;
    if (ix >= 0) {
      removed = g.edges[ix];
      g.edges.splice(ix, 1);
    }
    this.emit();
    if (removed) this.emitOp({ op: "delete_edge", edge: removed });
  }

  /** What «Uniforma le grafie» would do to the LIVE edges, without doing it. */
  spellingPlan(): SpellingPlan<EmEdge> {
    return planUniformSpellings(this.liveEdges());
  }

  /**
   * «Uniforma le grafie» — the explicit command that brings the document to the
   * canonical spelling (never done silently at load: a spelling is accepted when
   * read). ONE undo step, and every change leaves through the same door as an
   * inspector edit: `delete_edge` / `add_edge` on `emitOp`, which a room turns
   * into `remove_edge` / `add_edge` and a sidecar forwards as is.
   *
   * A respelled edge keeps every key it carried (`attributes`, label, …) and its
   * place in the list; only `edge_type` and `id` change. The id is NEW, not the
   * old one: in a room the old edge stays as a tombstone under its id, and
   * `remove_edge` matches by id first — one id for two relations would make the
   * next removal hit the tombstone and leave the live edge standing
   * (check-uniform-spellings measures it).
   */
  uniformSpellings(): SpellingPlan<EmEdge> {
    const plan = this.spellingPlan();
    if (!plan.steps.length) return plan;
    this.batch(() => {
      const g = this.doc.graph;
      const ids = new Set(g.edges.map((e) => e.id));
      for (const step of plan.steps) {
        const ix = g.edges.indexOf(step.edge);
        if (ix < 0) continue;
        const old = g.edges[ix];
        if (step.kind === "respell") {
          const base = `${old.source}__${step.canonical}__${old.target}`;
          let id = base;
          let i = 2;
          while (ids.has(id)) id = `${base}__${i++}`;
          ids.add(id);
          const edge: EmEdge = {
            ...(JSON.parse(JSON.stringify(old)) as EmEdge),
            id,
            edge_type: step.canonical,
          };
          g.edges.splice(ix, 1, edge);
          this.emitOp({ op: "delete_edge", edge: old });
          this.emitOp({ op: "add_edge", edge });
        } else {
          g.edges.splice(ix, 1);
          this.emitOp({ op: "delete_edge", edge: old });
        }
      }
    });
    return plan;
  }

  /** Remove a node from a container/group: drop the membership edge(s) from
   * `nodeId` to `containerId` (is_part_of / is_in_*). Other memberships stay.
   * `pos` places the freed node on the canvas at the drop point. */
  removeFromGroup(nodeId: string, containerId: string, pos?: LayoutRect): void {
    this.checkpoint();
    const g = this.doc.graph;
    const removed: EmEdge[] = [];
    g.edges = g.edges.filter((e) => {
      const drop =
        e.source === nodeId &&
        e.target === containerId &&
        MEMBERSHIP_EDGES.has(e.edge_type ?? "");
      if (drop) removed.push(e);
      return !drop;
    });
    if (pos) {
      const layout = (this.doc.layout ??= {});
      (layout.positions ??= {})[nodeId] = pos;
    }
    this.emit();
    for (const e of removed) this.emitOp({ op: "delete_edge", edge: e });
  }

  /** Move a node INTO a group (drop-into-group, inverse of removeFromGroup):
   * re-parent by dropping the OLD primary membership (secondaries stay) and
   * adding a new membership edge of `edgeType` to `groupId`. */
  moveToGroup(
    nodeId: string,
    groupId: string,
    edgeType: string,
    oldContainerId: string | null,
  ): void {
    if (groupId === nodeId) return;
    this.checkpoint();
    const g = this.doc.graph;
    const removed: EmEdge[] = [];
    if (oldContainerId) {
      g.edges = g.edges.filter((e) => {
        const drop =
          e.source === nodeId &&
          e.target === oldContainerId &&
          MEMBERSHIP_EDGES.has(e.edge_type ?? "");
        if (drop) removed.push(e);
        return !drop;
      });
      // drop the stale group-local position so it re-grids in the new box
      const sp = this.doc.layout?.group_spaces?.[oldContainerId];
      if (sp) delete sp[nodeId];
    }
    const exists = g.edges.some(
      (e) => e.source === nodeId && e.target === groupId && e.edge_type === edgeType,
    );
    let addedEdge: EmEdge | null = null;
    if (!exists) {
      addedEdge = {
        id: `${nodeId}__${edgeType}__${groupId}`,
        source: nodeId,
        target: groupId,
        edge_type: edgeType,
      };
      g.edges.push(addedEdge);
    }
    this.emit();
    for (const e of removed) this.emitOp({ op: "delete_edge", edge: e });
    if (addedEdge) this.emitOp({ op: "add_edge", edge: addedEdge });
  }

  /** Create a NEW group node of `groupType` and make each of `nodeIds` a
   * member of it (edge `edgeType`). Used by right-click → Group (D3). */
  groupNodes(
    nodeIds: string[],
    groupType: string,
    edgeType: string,
    pos?: LayoutRect,
  ): EmNode {
    this.checkpoint();
    const id = this.newId();
    const group: EmNode = {
      id,
      name: this.freshLabel(groupType),
      node_type: groupType,
      description: "",
    };
    this.stampNew(group);
    this.doc.graph.nodes.push(group);
    const added: EmEdge[] = [];
    for (const nid of nodeIds) {
      if (nid === id) continue;
      const dup = this.doc.graph.edges.some(
        (e) => e.source === nid && e.target === id && e.edge_type === edgeType,
      );
      if (!dup) {
        const edge: EmEdge = {
          id: `${nid}__${edgeType}__${id}`,
          source: nid,
          target: id,
          edge_type: edgeType,
        };
        this.doc.graph.edges.push(edge);
        added.push(edge);
      }
    }
    if (pos) {
      const l = (this.doc.layout ??= {});
      (l.positions ??= {})[id] = pos;
    }
    this.emit();
    this.emitOp({ op: "add_node", node: group });
    for (const edge of added) this.emitOp({ op: "add_edge", edge });
    return group;
  }

  /** The FIRST epoch of a node: its `has_first_epoch`; for a representation
   *  model with none, the epoch that points at it (`EpochNode
   *  --has_representation_model--> RM`, the canonical form). Null for none. */
  firstEpochOf(nodeId: string): string | null {
    const edges = this.doc.graph.edges;
    const own = edges.find((e) => e.edge_type === "has_first_epoch" && e.source === nodeId)?.target;
    if (own || this.node(nodeId)?.node_type !== RM_TYPE) return own ?? null;
    return edges.find((e) => e.edge_type === RM_EPOCH_EDGE && e.target === nodeId
      && this.node(e.source)?.node_type === "EpochNode")?.source ?? null;
  }

  /** Re-assign the FIRST epoch (swimlane) of one or more nodes: drop each
   * node's existing has_first_epoch edge and point it at `epochId`. Used when
   * a node/group is dragged into a different lane. */
  setFirstEpoch(nodeIds: string[], epochId: string): void {
    this.checkpoint();
    const g = this.doc.graph;
    const removed: EmEdge[] = [];
    const added: EmEdge[] = [];
    for (const nid of nodeIds) {
      if (nid === epochId) continue;
      // MICRO-SOTTOFASI-E-TILESET-TEMPLU · a representation model is moved in
      // the canonical form: its epoch's `has_representation_model` (and an old
      // `has_first_epoch` of its own) give way to `epoch → RM`
      const rm = this.node(nid)?.node_type === RM_TYPE;
      const was = rm ? this.firstEpochOf(nid) : null;
      g.edges = g.edges.filter((e) => {
        const drop = (e.source === nid && e.edge_type === "has_first_epoch")
          || (rm && e.target === nid && e.source === was && e.edge_type === RM_EPOCH_EDGE);
        if (drop) removed.push(e);
        return !drop;
      });
      if (rm && g.edges.some((e) => e.source === epochId && e.target === nid && e.edge_type === RM_EPOCH_EDGE)) continue;
      const edge: EmEdge = rm ? {
        id: `${epochId}__${RM_EPOCH_EDGE}__${nid}`,
        source: epochId,
        target: nid,
        edge_type: RM_EPOCH_EDGE,
      } : {
        id: `${nid}__has_first_epoch__${epochId}`,
        source: nid,
        target: epochId,
        edge_type: "has_first_epoch",
      };
      g.edges.push(edge);
      added.push(edge);
    }
    this.emit();
    for (const e of removed) this.emitOp({ op: "delete_edge", edge: e });
    for (const e of added) this.emitOp({ op: "add_edge", edge: e });
  }

  /** Units attributed to a phase (has_first_epoch / survive_in_epoch) plus its
   *  own sub-phases — the nodes orphaned if the phase is deleted. */
  phaseOrphans(phaseId: string): { units: string[]; subPhases: string[] } {
    const units: string[] = [];
    const subPhases: string[] = [];
    for (const e of this.doc.graph.edges) {
      if (
        e.target === phaseId &&
        (e.edge_type === "has_first_epoch" || e.edge_type === "survive_in_epoch")
      )
        units.push(e.source);
      // the representation models it points at (the canonical form)
      if (e.source === phaseId && e.edge_type === RM_EPOCH_EDGE && this.node(e.target)?.node_type === RM_TYPE)
        units.push(e.target);
      if (e.source === phaseId && e.edge_type === "has_sub_epoch")
        subPhases.push(e.target);
    }
    return { units, subPhases };
  }

  /** Delete a phase (sub-epoch), re-homing the units attributed to it — and any
   *  sub-phases it holds — onto `reassignTo` (typically the parent epoch, to
   *  un-phase the units, or an adjacent sibling phase). Emits granular edge ops
   *  so a synced host replays the same retargeting, then drops the phase node. */
  deletePhase(phaseId: string, reassignTo: string): void {
    this.checkpoint();
    const g = this.doc.graph;
    // the phase's temporal PDG + its property members are deleted too — otherwise
    // they'd be orphaned (no has_paradata_nodegroup source) and render as stray
    // "· paradata" boxes on the canvas.
    const pdgId = g.edges.find(
      (e) => e.edge_type === "has_paradata_nodegroup" && e.source === phaseId,
    )?.target;
    const propIds = pdgId
      ? g.edges
          .filter(
            (e) => e.edge_type === "is_in_paradata_nodegroup" && e.target === pdgId,
          )
          .map((e) => e.source)
      : [];
    const del = new Set<string>([
      phaseId,
      ...(pdgId ? [pdgId] : []),
      ...propIds,
    ]);
    const removed: EmEdge[] = [];
    const added: EmEdge[] = [];
    const kept: EmEdge[] = [];
    for (const e of g.edges) {
      if (
        e.target === phaseId &&
        (e.edge_type === "has_first_epoch" || e.edge_type === "survive_in_epoch")
      ) {
        removed.push(e);
        const ne: EmEdge = {
          id: `${e.source}__${e.edge_type}__${reassignTo}`,
          source: e.source,
          target: reassignTo,
          edge_type: e.edge_type,
        };
        added.push(ne);
        kept.push(ne);
      } else if (e.source === phaseId && e.edge_type === RM_EPOCH_EDGE && this.node(e.target)?.node_type === RM_TYPE) {
        // MICRO-SOTTOFASI-E-TILESET-TEMPLU · a representation model the phase
        // points at goes with the units (it was left on a deleted node)
        removed.push(e);
        if (g.edges.some((x) => x.source === reassignTo && x.target === e.target && x.edge_type === RM_EPOCH_EDGE)) continue;
        const ne: EmEdge = {
          id: `${reassignTo}__${RM_EPOCH_EDGE}__${e.target}`,
          source: reassignTo,
          target: e.target,
          edge_type: RM_EPOCH_EDGE,
        };
        added.push(ne);
        kept.push(ne);
      } else if (e.source === phaseId && e.edge_type === "has_sub_epoch") {
        // reparent this sub-phase under the new home
        removed.push(e);
        const ne: EmEdge = {
          id: `${reassignTo}__has_sub_epoch__${e.target}`,
          source: reassignTo,
          target: e.target,
          edge_type: "has_sub_epoch",
        };
        added.push(ne);
        kept.push(ne);
      } else if (del.has(e.source) || del.has(e.target)) {
        // edges on the phase, its PDG or its props (incl. the parent→phase link)
        removed.push(e);
      } else {
        kept.push(e);
      }
    }
    g.edges = kept;
    g.nodes = g.nodes.filter((n) => !del.has(n.id));
    const layout = this.doc.layout;
    if (layout?.positions) for (const id of del) delete layout.positions[id];
    if (layout?.anchors)
      layout.anchors = layout.anchors.filter(
        (a) => !del.has(a.node) && !del.has(a.to),
      );
    this.emit();
    for (const e of removed) this.emitOp({ op: "delete_edge", edge: e });
    for (const e of added) this.emitOp({ op: "add_edge", edge: e });
    for (const id of del) this.emitOp({ op: "delete_node", node_id: id });
  }

  /** All epoch/phase ids in an epoch's subtree (itself + recursive sub-phases
   *  via has_sub_epoch). */
  private epochSubtree(epochId: string): Set<string> {
    const all = new Set<string>([epochId]);
    let frontier = [epochId];
    while (frontier.length) {
      const next: string[] = [];
      for (const e of this.doc.graph.edges)
        if (
          e.edge_type === "has_sub_epoch" &&
          all.has(e.source) &&
          !all.has(e.target)
        ) {
          all.add(e.target);
          next.push(e.target);
        }
      frontier = next;
    }
    return all;
  }

  /** What deleting an epoch affects: units are un-attributed (kept), sub-phases
   *  are cascade-deleted. For the confirm prompt. */
  epochDeletionImpact(epochId: string): { units: number; phases: number } {
    const sub = this.epochSubtree(epochId);
    const units = new Set<string>();
    for (const e of this.doc.graph.edges)
      if (
        (e.edge_type === "has_first_epoch" ||
          e.edge_type === "survive_in_epoch") &&
        sub.has(e.target)
      )
        units.add(e.source);
    return { units: units.size, phases: sub.size - 1 };
  }

  /** SPAZIO · what an epoch (or a phase) HOLDS, for «Elimina…»: the units
   *  attributed to it directly (`has_first_epoch` / `survive_in_epoch` — the
   *  connections datamodel's edges INTO an EpochNode, with `has_sub_epoch`),
   *  its phases (`has_sub_epoch`) and its representation models
   *  (`has_representation_model`). A phase's own units travel with the phase. */
  epochContent(epochId: string): { units: string[]; phases: string[]; rms: string[] } {
    const units = new Set<string>(), phases: string[] = [], rms: string[] = [];
    for (const e of this.doc.graph.edges) {
      if ((e.edge_type === "has_first_epoch" || e.edge_type === "survive_in_epoch") && e.target === epochId)
        units.add(e.source);
      else if (e.edge_type === "has_sub_epoch" && e.source === epochId && this.node(e.target)?.node_type === "EpochNode")
        phases.push(e.target);
      else if (e.edge_type === "has_representation_model" && e.source === epochId) rms.push(e.target);
    }
    return { units: [...units], phases, rms };
  }

  /** The epochs and phases an epoch's content may move into: every other one
   *  outside its own subtree (its phases go with it). */
  dissolveTargets(epochId: string): string[] {
    const sub = this.epochSubtree(epochId);
    return this.doc.graph.nodes.filter((n) => n.node_type === "EpochNode" && !sub.has(n.id)).map((n) => n.id);
  }

  /**
   * SPAZIO · «Elimina e travasa»: the epoch goes, and what it held moves to
   * `targetId` — ONE undo step.
   *
   *   · its units: `has_first_epoch` and `survive_in_epoch` now point at the target;
   *   · its phases: `has_sub_epoch` from the target — or, when the target is a
   *     phase, from THAT phase's epoch (a phase is not nested in a phase);
   *   · its RMs: `has_representation_model` from the target.
   *
   * An edge the target already has is not doubled. Then the epoch leaves as
   * `deleteEpoch` takes one away — its temporal PDG with its properties, its
   * swimlane, positions and anchors — but alone: its phases have moved. Edges
   * that are the epoch's own (`has_author`, `has_property` outside the PDG, the
   * `has_sub_epoch` that made it a phase) go with it. Null = refused (the target
   * is the epoch itself, one of its phases, or not an epoch).
   */
  dissolveEpoch(epochId: string, targetId: string): { units: number; phases: number; rms: number } | null {
    const target = this.node(targetId);
    if (!this.node(epochId) || target?.node_type !== "EpochNode" || !this.dissolveTargets(epochId).includes(targetId))
      return null;
    this.checkpoint();
    const g = this.doc.graph;
    const content = this.epochContent(epochId);
    const phaseHome = this.parentEpoch(targetId) ?? targetId;
    const removed: EmEdge[] = [];
    const added: EmEdge[] = [];
    const has = (s: string, t: string, ty: string): boolean =>
      g.edges.some((e) => e.source === s && e.target === t && e.edge_type === ty && !removed.includes(e))
      || added.some((e) => e.source === s && e.target === t && e.edge_type === ty);
    for (const e of [...g.edges]) {
      let src = e.source, tgt = e.target;
      if ((e.edge_type === "has_first_epoch" || e.edge_type === "survive_in_epoch") && e.target === epochId) tgt = targetId;
      else if (e.edge_type === "has_sub_epoch" && e.source === epochId) src = phaseHome;
      else if (e.edge_type === "has_representation_model" && e.source === epochId) src = targetId;
      else continue;
      removed.push(e);
      if (!has(src, tgt, e.edge_type))
        added.push({ ...e, id: `${src}__${e.edge_type}__${tgt}`, source: src, target: tgt });
    }
    const moved = new Set(removed);
    g.edges = g.edges.filter((e) => !moved.has(e));
    g.edges.push(...added);
    // the epoch itself, with its temporal PDG and the PDG's members
    const del = new Set<string>([epochId]);
    for (const e of g.edges)
      if (e.edge_type === "has_paradata_nodegroup" && e.source === epochId) {
        del.add(e.target);
        for (const q of g.edges)
          if (q.edge_type === "is_in_paradata_nodegroup" && q.target === e.target) del.add(q.source);
      }
    const gone: EmEdge[] = [];
    g.edges = g.edges.filter((e) => {
      if (del.has(e.source) || del.has(e.target)) { gone.push(e); return false; }
      return true;
    });
    g.nodes = g.nodes.filter((n) => !del.has(n.id));
    const layout = this.doc.layout;
    if (layout?.swimlanes) layout.swimlanes = layout.swimlanes.filter((l) => !del.has(l.epoch_id));
    if (layout?.positions) for (const id of del) delete layout.positions[id];
    if (layout?.anchors) layout.anchors = layout.anchors.filter((a) => !del.has(a.node) && !del.has(a.to));
    this.emit();
    for (const e of removed) this.emitOp({ op: "delete_edge", edge: e });
    for (const e of added) this.emitOp({ op: "add_edge", edge: e });
    for (const e of gone) this.emitOp({ op: "delete_edge", edge: e });
    for (const id of del) this.emitOp({ op: "delete_node", node_id: id });
    return { units: content.units.length, phases: content.phases.length, rms: content.rms.length };
  }

  /** Delete a top-level epoch coherently (mirrors deletePhase's cleanup):
   *  cascade-delete its sub-phases, remove every epoch/phase in the subtree with
   *  its temporal PDG + property nodes AND its swimlane, drop the units'
   *  has_first_epoch/survive_in_epoch edges (units are KEPT — they lose their
   *  epoch), and clean positions/anchors. The caller runs a from-sketch relayout
   *  so no phantom lane remains. */
  deleteEpoch(epochId: string): void {
    this.checkpoint();
    const g = this.doc.graph;
    const sub = this.epochSubtree(epochId);
    const del = new Set<string>(sub);
    // fold in each epoch/phase's temporal PDG + its property members
    for (const e of g.edges)
      if (e.edge_type === "has_paradata_nodegroup" && sub.has(e.source)) {
        del.add(e.target);
        for (const p of g.edges)
          if (
            p.edge_type === "is_in_paradata_nodegroup" &&
            p.target === e.target
          )
            del.add(p.source);
      }
    const removed: EmEdge[] = [];
    g.edges = g.edges.filter((e) => {
      if (del.has(e.source) || del.has(e.target)) {
        removed.push(e);
        return false;
      }
      return true;
    });
    g.nodes = g.nodes.filter((n) => !del.has(n.id));
    const layout = this.doc.layout;
    if (layout?.swimlanes)
      layout.swimlanes = layout.swimlanes.filter((s) => !del.has(s.epoch_id));
    if (layout?.positions) for (const id of del) delete layout.positions[id];
    if (layout?.anchors)
      layout.anchors = layout.anchors.filter(
        (a) => !del.has(a.node) && !del.has(a.to),
      );
    this.emit();
    for (const e of removed) this.emitOp({ op: "delete_edge", edge: e });
    for (const id of del) this.emitOp({ op: "delete_node", node_id: id });
  }

  updateNode(id: string, patch: Partial<EmNode>): void {
    const n = this.node(id);
    if (!n) return;
    this.checkpoint();
    // snapshot BEFORE, so the field stamps land on what actually changed
    const before = JSON.parse(JSON.stringify(n)) as Record<string, unknown>;
    // MICRO-F p.3 · a D.nn renamed out of the series stays used
    if (n.node_type === "document" && patch.name !== undefined && patch.name !== n.name)
      rememberDocumentNumber(this.doc, n.name);
    // a property's description and data.value are written together
    patch = alignPropertyPatch(n, patch);
    Object.assign(n, patch);
    const fields = this.stampFields(n, before);
    this.stampEdit(n);
    this.emit();
    this.emitOp({ op: "update_node", node_id: id, patch, fields });
  }

  /** Edit the canvas header metadata (graph name + id). The GraphML/em.json
   * header shows these; both are user-editable (identity + display). */
  updateGraphMeta(patch: { name?: string; graph_id?: string }): void {
    this.checkpoint();
    const g = this.doc.graph as Record<string, unknown> & {
      graph_id: string;
    };
    if (patch.name !== undefined) g["name"] = patch.name;
    if (patch.graph_id) g.graph_id = patch.graph_id;
    this.emit();
  }

  /** The rapporti this graph writes towards the other graphs of its file
   *  (`graph.links`, see links.ts), replaced as a whole — one undo step. An
   *  empty list takes the key away, as s3Dgraphy writes no empty `links`. */
  /** MICRO-PT57 · the graph section's own `data` (what a member graph says of
   *  itself: `em_kind`, `external_links` — s3Dgraphy `substudies`), replaced
   *  whole as `setGraphLinks` does with the links: one undo step. Never the
   *  `data` of a node. */
  setGraphSectionData(data: Record<string, unknown> | null): void {
    this.checkpoint();
    const g = this.doc.graph as Record<string, unknown>;
    if (data && Object.keys(data).length) g["data"] = JSON.parse(JSON.stringify(data));
    else delete g["data"];
    this.emit();
  }

  setGraphLinks(links: Array<Record<string, unknown>>): void {
    this.checkpoint();
    const g = this.doc.graph as Record<string, unknown>;
    if (links.length) g["links"] = JSON.parse(JSON.stringify(links));
    else delete g["links"];
    this.emit();
  }

  // ── MIG1-A · graph-scope rights metadata as first-class nodes (DP-65) ──────
  // CANVAS1's author/licence/embargo are no longer graph.data fields: they are
  // AuthorNode/LicenseNode/EmbargoNode MEMBERS of a graph-scope ParadataNodeGroup
  // owned by the graph-self node (`GraphNode`). The funnel canvas tier reads
  // these nodes (one reader per scope). The EM-ID (human-readable site id) is a
  // field on the graph-self node — the import key detail is deferred to IMP1.

  /** The graph-self node (node_type `graph`) — anchor of the graph-scope PDG
   *  and, when HDT-O is authored, the proposition_set (HC16). One per document. */
  graphRootNode(): EmNode | undefined {
    const nt = nodeTypeForClass("GraphNode") ?? "graph";
    return this.doc.graph.nodes.find((n) => n.node_type === nt);
  }

  /** Ensure the graph-self node exists (create if missing). */
  private ensureGraphRootNode(): EmNode {
    const existing = this.graphRootNode();
    if (existing) return existing;
    const nt = nodeTypeForClass("GraphNode") ?? "graph";
    const gid = String((this.doc.graph as Record<string, unknown>).graph_id ?? "graph");
    return this.addNode({
      id: `${gid}_graphroot`,
      name: "Graph",
      node_type: nt,
      description: "",
    });
  }

  /** The graph-self node id, creating it if missing — for callers that need a
   *  stable ref to the graph (e.g. a narrative "site map" embed). */
  ensureGraphRootId(): string {
    return this.ensureGraphRootNode().id;
  }

  /** The graph-scope ParadataNodeGroup id, or null (no creation). */
  graphParadataGroup(): string | null {
    const root = this.graphRootNode();
    return root ? this.paradataGroupOf(root.id) : null;
  }

  /** Ensure the graph-scope PDG (and its graph-self node) exist; return its id. */
  private ensureGraphParadata(): string {
    const root = this.ensureGraphRootNode();
    let pdgId = this.paradataGroupOf(root.id);
    if (!pdgId) {
      const gid = String((this.doc.graph as Record<string, unknown>).graph_id ?? "graph");
      const g = this.addNode({
        id: `${gid}_graph_paradata`,
        name: "Graph paradata",
        node_type: "ParadataNodeGroup",
        description: "",
      });
      pdgId = g.id;
      this.addEdge(root.id, pdgId, "has_paradata_nodegroup");
    }
    return pdgId;
  }

  // ── MICRO-GEOREF-GRAFO p.1 · the georeference, an exposed node of the graph ──
  // The GeoPositionNode is graph-level metadata like the author, the licence and
  // the embargo, and lives where they live: a member of the graph-scope
  // ParadataNodeGroup (`is_in_paradata_nodegroup`, admitted by the connections
  // datamodel for GeoPositionNode at graph scope). ONE source: the globe, the
  // Space and the Inspector read and write this node.

  /** MICRO-P-GEOREF-PER-GRAFO · the GeoPositionNode as it was when the store was clean */
  private geoSaved: { id: string; node: EmNode } | null = null;

  /** The graph's GeoPositionNode (one per graph), or undefined: never a fake one. */
  geoPositionNode(): EmNode | undefined {
    return this.liveNodes().find((n) => n.node_type === "geo_position");
  }

  /** Does the GeoPositionNode lack its membership of the graph's paradata group?
   *  (false when there is no node: nothing to put anywhere) */
  geoOutsideGraphParadata(): boolean {
    const g = this.geoPositionNode();
    if (!g) return false;
    const pdg = this.graphParadataGroup();
    return !pdg || !this.liveEdges().some((e) =>
      e.edge_type === "is_in_paradata_nodegroup" && e.source === g.id && e.target === pdg);
  }

  /** Put the GeoPositionNode in the graph's paradata group (the group, and the
   *  graph's own node, made when missing) — inside the caller's step. True when
   *  something was written. */
  putGeoInGraphParadata(): boolean {
    const g = this.geoPositionNode();
    if (!g || !this.geoOutsideGraphParadata()) return false;
    const pdg = this.ensureGraphParadata();
    this.addEdge(g.id, pdg, "is_in_paradata_nodegroup");
    return true;
  }

  /** Declare or change the georeference — EPSG, shift, azimuth, the vertical
   *  reference — on the GeoPositionNode, created when missing (id `geo_<graph
   *  id>`, as s3Dgraphy's Graph makes it; the azimuth from the grid north, z 0
   *  unless given: E.D.'s rule, the heights are in the models) and put in the
   *  graph's paradata group. ONE undo step. `undefined` leaves a field alone,
   *  `null` removes it. */
  setGeoreference(patch: Record<string, unknown>): EmNode {
    return this.batch(() => {
      let g = this.geoPositionNode();
      // MICRO-P-GEOREF-PER-GRAFO · the node as saved (taken while the store is clean)
      if (g && (!this.dirty || !this.geoSaved || this.geoSaved.id !== g.id))
        this.geoSaved = { id: g.id, node: JSON.parse(JSON.stringify(g)) as EmNode };
      if (!g) {
        const gid = String((this.doc.graph as Record<string, unknown>).graph_id ?? "graph");
        const ids = new Set(this.doc.graph.nodes.map((n) => n.id));
        let id = `geo_${gid}`;
        for (let i = 2; ids.has(id); i++) id = `geo_${gid}_${i}`;
        g = this.addNode({ id, name: "geo_position", node_type: "geo_position", description: "",
                           data: { shift_x: 0, shift_y: 0, shift_z: 0, rotation: 0, rotation_reference: "grid" } } as EmNode);
      }
      const data: Record<string, unknown> = { ...((g.data ?? {}) as Record<string, unknown>) };
      for (const [k, v] of Object.entries(patch)) {
        if (v === undefined) continue;
        if (v === null) delete data[k];
        else data[k] = v;
      }
      if (data.rotation_reference == null) data.rotation_reference = "grid";
      this.updateNode(g.id, { data } as Partial<EmNode>);
      // MICRO-P-GEOREF-PER-GRAFO (E.D.: «ritorno al valore → identico al byte nel
      // salvataggio») · every value back to the saved one: the node as it was
      // saved, its clocks and its stamps too — a second thought is not an edit.
      // Out of a room only: there the operation already went out with its clock
      const saved = this.geoSaved;
      const now = this.node(g.id);
      if (saved && now && saved.id === g.id && !this.live) {
        const a = saved.node as unknown as Record<string, unknown>, b = now as unknown as Record<string, unknown>;
        const names = new Set([...contentFields(a), ...contentFields(b)]);
        if ([...names].every((k) => canonicalValue(getField(a, k)) === canonicalValue(getField(b, k))))
          (now as { data?: unknown }).data = JSON.parse(JSON.stringify(saved.node.data ?? {}));
      }
      this.putGeoInGraphParadata();
      return this.node(g.id) ?? g;
    });
  }

  /** MICRO-PL00 · the nodes whose frame was changed, as they were saved */
  private frameSaved = new Map<string, EmNode>();

  /** MICRO-PL00-GEOREF-NELL-INSPECTOR · a model's OWN georeference
   *  (`data.frame`) written, or taken away (`null`: it follows its graph's
   *  again) — ONE undo step. As `setGeoreference`: every value back to the
   *  saved one (out of a room) gives the node as it was saved, its clocks and
   *  stamps too — «Make own» then «Back to the graph's» is not an edit.
   *  False when nothing was there to take away. */
  setFrame(nodeId: string, frame: Record<string, unknown> | null): boolean {
    const n0 = this.node(nodeId);
    if (!n0) return false;
    const had = ((n0.data ?? {}) as Record<string, unknown>).frame != null;
    if (!frame && !had) return false;
    if (!this.dirty || !this.frameSaved.has(nodeId)) this.frameSaved.set(nodeId, JSON.parse(JSON.stringify(n0)) as EmNode);
    return this.batch(() => {
      if (frame) this.setField(nodeId, "data.frame", frame);
      else this.clearField(nodeId, "data.frame");
      const saved = this.frameSaved.get(nodeId);
      const now = this.node(nodeId);
      if (saved && now && !this.live) {
        const a = saved as unknown as Record<string, unknown>, b = now as unknown as Record<string, unknown>;
        const names = new Set([...contentFields(a), ...contentFields(b)]);
        if ([...names].every((k) => canonicalValue(getField(a, k)) === canonicalValue(getField(b, k))))
          (now as { data?: unknown }).data = JSON.parse(JSON.stringify(saved.data ?? {}));
      }
      return true;
    });
  }

  /** rule key → the s3Dgraphy datamodel CLASS of its graph-scope member node. */
  private static readonly GRAPH_SCOPE_CLASS: Record<
    "author" | "license" | "embargo",
    string
  > = { author: "AuthorNode", license: "LicenseNode", embargo: "EmbargoNode" };

  /** The graph-scope PDG member of a given node_type, or undefined. */
  private graphScopeMember(pdgId: string, nt: string): EmNode | undefined {
    for (const e of this.doc.graph.edges)
      if (e.edge_type === "is_in_paradata_nodegroup" && e.target === pdgId) {
        const m = this.node(e.source);
        if (m && m.node_type === nt) return m;
      }
    return undefined;
  }

  /** Read the graph-scope rights metadata from the PDG member nodes + the EM-ID
   *  field. The value lives in each member's `name` (what the funnel reads).
   *  Inverse of {@link setGraphScope}. */
  readGraphScope(): {
    author: string;
    /** ORCID of the graph-scope author, when the AuthorNode carries one (IMP1). */
    orcid: string;
    license: string;
    embargo: string;
    em_id: string;
  } {
    const out = { author: "", orcid: "", license: "", embargo: "", em_id: "" };
    const root = this.graphRootNode();
    if (root)
      out.em_id = String((root.data as Record<string, unknown> | undefined)?.em_id ?? "");
    const pdgId = this.graphParadataGroup();
    if (pdgId)
      for (const key of ["author", "license", "embargo"] as const) {
        const nt = nodeTypeForClass(DocumentStore.GRAPH_SCOPE_CLASS[key]);
        const m = nt ? this.graphScopeMember(pdgId, nt) : undefined;
        if (m) {
          out[key] = String(m.name ?? "");
          if (key === "author") {
            const orcid = (m.data as Record<string, unknown> | undefined)?.orcid;
            if (orcid != null) out.orcid = String(orcid);
          }
        }
      }
    return out;
  }

  /** Author / update the graph-scope rights metadata + EM-ID as REAL nodes
   *  (create / rename the PDG member; an empty value deletes it). The whole
   *  reconciliation is ONE undo step (batched). Replaces `updateCanvasDefaults`
   *  — the canvas tier is now the nodes, not graph.data. */
  setGraphScope(patch: {
    author?: string;
    license?: string;
    embargo?: string;
    em_id?: string;
    /** IDENTITY · the author's ORCID iD and whether it has been verified.
     *  Written on the AuthorNode's data, which is where s3Dgraphy reads them
     *  (`AuthorNode.data.orcid` / `.verified`) — the same two fields, so the
     *  graph says the same thing on both sides of the bridge. Only applied
     *  together with a non-empty `author`: an orcid with no author node has
     *  nowhere to live. */
    orcid?: string;
    verified?: boolean;
  }): void {
    this.batch(() => {
      if (patch.em_id !== undefined) {
        const v = patch.em_id.trim();
        if (v) {
          const root = this.ensureGraphRootNode();
          const d = (root.data ??= {}) as Record<string, unknown>;
          d.em_id = v;
        } else {
          const root = this.graphRootNode();
          const d = root?.data as Record<string, unknown> | undefined;
          if (d) delete d.em_id;
        }
      }
      for (const key of ["author", "license", "embargo"] as const) {
        const v = patch[key];
        if (v === undefined) continue;
        const nt = nodeTypeForClass(DocumentStore.GRAPH_SCOPE_CLASS[key]);
        if (!nt) continue;
        const val = v.trim();
        if (val) {
          const pdgId = this.ensureGraphParadata();
          const existing = this.graphScopeMember(pdgId, nt);
          // The identity fields ride with the AUTHOR member only.
          const identity: Record<string, unknown> = {};
          if (key === "author") {
            if (patch.orcid !== undefined) identity.orcid = patch.orcid;
            // `=== true`, so a truthy non-boolean can never verify an author:
            // this value decides whether a publication may bear their name.
            if (patch.verified !== undefined) identity.verified = patch.verified === true;
          }
          if (existing) {
            this.updateNode(existing.id, { name: val });
            if (Object.keys(identity).length) {
              const d = (existing.data ??= {}) as Record<string, unknown>;
              Object.assign(d, identity);
              this.emit();
            }
          } else {
            const gid = String(
              (this.doc.graph as Record<string, unknown>).graph_id ?? "graph",
            );
            const m = this.addNode({
              id: `${gid}_graph_${nt}`,
              name: val,
              node_type: nt,
              description: "",
              ...(Object.keys(identity).length ? { data: identity } : {}),
            });
            this.addEdge(m.id, pdgId, "is_in_paradata_nodegroup");
          }
        } else {
          const pdgId = this.graphParadataGroup();
          const existing = pdgId ? this.graphScopeMember(pdgId, nt) : undefined;
          if (existing) this.deleteNode(existing.id);
        }
      }
    });
  }

  // ── RIGHTS ON ONE NODE (DTC) · licence / embargo / author of a resource ────
  //
  // The graph-scope trio above is the DEFAULT everything inherits. This is the
  // statement about ONE object — "this photograph is CC-BY, embargoed until
  // March, taken by me" — and it is what StratiGraph Server reads before serving the
  // bytes (`s3dgraphy.rights`, `GET /rooms/{id}/asset/{ref}`).
  //
  // Same three classes, attached DIRECTLY to the node with `has_license` /
  // `has_embargo` / `has_author` rather than through a paradata group: the
  // group is the graph's own furniture, and a licence on a photograph is not
  // paradata about the graph. The edges are the ones the datamodel already
  // defines for exactly this, and the DTC chain reads them the same way.

  private static readonly RIGHTS_EDGE: Record<
    "author" | "license" | "embargo", string
  > = { author: "has_author", license: "has_license", embargo: "has_embargo" };

  /** The node attached to `nodeId` by one of the rights edges, if any. */
  private rightsMember(
    nodeId: string,
    key: "author" | "license" | "embargo",
  ): EmNode | undefined {
    const edgeType = DocumentStore.RIGHTS_EDGE[key];
    const nt = nodeTypeForClass(DocumentStore.GRAPH_SCOPE_CLASS[key]);
    for (const e of this.doc.graph.edges) {
      if (e.edge_type !== edgeType) continue;
      const other = e.source === nodeId ? e.target : e.target === nodeId ? e.source : null;
      if (!other) continue;
      const found = this.node(other);
      // …and it must still be STANDING. A tombstoned licence is one somebody
      // removed: reusing it would write the new statement onto a dead node —
      // measured live, where "apponi" after a "rimuovi" updated the corpse and
      // the server went on reading nothing.
      if (found && (!nt || found.node_type === nt)
          && !isRemoved(found as unknown as Payload)) return found;
    }
    return undefined;
  }

  /** What this node says about its own rights. Empty strings where it says
   *  nothing — the graph-scope default is a different question, asked
   *  elsewhere, and answering it here would hide which of the two you are
   *  looking at. */
  readNodeRights(nodeId: string): {
    author: string;
    orcid: string;
    license: string;
    embargo: string;
    reason: string;
    /** who signed the most recent of these statements, and when */
    attributedBy: string;
    attributedAt: string;
  } {
    const out = { author: "", orcid: "", license: "", embargo: "", reason: "",
                  attributedBy: "", attributedAt: "" };
    for (const key of ["author", "license", "embargo"] as const) {
      const m = this.rightsMember(nodeId, key);
      if (!m) continue;
      out[key] = String(m.name ?? "");
      const data = (m.data ?? {}) as Record<string, unknown>;
      // the most recent signature wins the summary line: the panel says who
      // vouches for what is written there NOW
      if (data.attributed_at != null
          && String(data.attributed_at) >= out.attributedAt) {
        out.attributedAt = String(data.attributed_at);
        out.attributedBy = String(data.attributed_by ?? "");
      }
      // «noorcid» is the placeholder of an author known only by name (an
      // author without an ORCID is an author: s3Dgraphy, 14 Dec 2026), not an iD
      if (key === "author" && data.orcid != null
          && String(data.orcid).trim().toLowerCase() !== "noorcid") out.orcid = String(data.orcid);
      if (key === "embargo") {
        if (data.reason != null) out.reason = String(data.reason);
        if (data.embargo_end != null) out.embargo = String(data.embargo_end);
      }
    }
    return out;
  }

  /** Attach (or update, or remove) the rights of ONE node — as an ACT.
   *
   *  ATTRIBUTION IS AN ACT, NOT A FIELD (protocol:
   *  `s3Dgraphy/docs/asset-dtc-protocol.md`). The **author** is who made the
   *  data — an ORCID that may belong to somebody absent, retired or dead — and
   *  the **attributor** is who says so, now. They are frequently different:
   *  anything catalogued after the fact is attributed by a cataloguer. So each
   *  statement carries `attributed_by` + `attributed_at`, the signature of the
   *  act, exactly as `enrich_asset_dtc` writes it on the Python side.
   *
   *  Distinct from the editorial stamps (`created_by`/`modified_by`), which
   *  record the hand that touched the FILE: "somebody edited this" and
   *  "somebody vouches for this" are different sentences.
   *
   *  An empty value REMOVES the statement rather than storing an empty one:
   *  "no licence declared" and "declared to be nothing" would look identical in
   *  the file and mean different things to a reader. One undo step.
   */
  setNodeRights(
    nodeId: string,
    patch: {
      author?: string;
      orcid?: string;
      license?: string;
      /** ISO date the embargo runs until; empty removes it */
      embargo?: string;
      reason?: string;
      /** ORCID of whoever is MAKING this declaration. Defaults to the session's
       *  identity — the person at the keyboard is the one signing. */
      attributor?: string;
      /** when the act was made (ISO); defaults to now, so a posthumous
       *  attribution says when it was made rather than pretending to be
       *  contemporary with the file */
      at?: string;
    },
  ): void {
    if (!this.node(nodeId)) return;
    this.batch(() => {
      for (const key of ["author", "license", "embargo"] as const) {
        const value = patch[key];
        if (value === undefined) continue;
        const nt = nodeTypeForClass(DocumentStore.GRAPH_SCOPE_CLASS[key]);
        if (!nt) continue;
        const val = value.trim();
        const existing = this.rightsMember(nodeId, key);
        if (!val) {
          if (existing) this.deleteNode(existing.id);
          continue;
        }
        // The fields s3Dgraphy's own classes read, so the same statement means
        // the same thing on the Python side: `LicenseNode.data.license_type`,
        // `EmbargoNode.data.embargo_end`, `AuthorNode.data.orcid`.
        const data: Record<string, unknown> = {};
        if (key === "author" && patch.orcid) data.orcid = patch.orcid;
        if (key === "license") data.license_type = val;
        if (key === "embargo") {
          data.embargo_end = val;
          if (patch.reason !== undefined) data.reason = patch.reason.trim();
        }
        // THE SIGNATURE OF THE ACT. On every statement, including one that only
        // changed value: an attribution somebody revised is theirs now, not
        // still the first person's.
        const signer = patch.attributor ?? this.editorOrcid();
        if (signer) {
          data.attributed_by = signer;
          data.attributed_at = patch.at ?? new Date().toISOString();
        }
        if (existing) {
          // ONE update, name AND data together — not a rename followed by a
          // silent `Object.assign`. Measured live: the assignment emitted no
          // operation, so a room received the new NAME of a licence and kept
          // the old `license_type` in its data, and the server (which reads the
          // data first) went on serving the licence nobody had chosen any more.
          this.updateNode(existing.id, {
            name: val,
            data: { ...(existing.data as Record<string, unknown> | undefined), ...data },
          } as Partial<EmNode>);
        } else {
          const made = this.addNode({
            id: `${nodeId}_${nt}_${this.newId().slice(0, 8)}`,
            name: val,
            node_type: nt,
            description: "",
            ...(Object.keys(data).length ? { data } : {}),
          });
          this.addEdge(nodeId, made.id, DocumentStore.RIGHTS_EDGE[key]);
        }
      }
    });
  }

  // ── GEO1 · site position (symbolic lon/lat) — DISTINCT from the shift ──────
  // The shift (GeoPositionNode, node_type "geo_position") stays the 3D anchor.
  // The SITE POSITION is "where the site is on the map": a graph-scope symbolic
  // point, the property `absolute_position` of the graph-self node (MICRO-PT153;
  // an older file's `data.site_position` is read, and goes when it is set again). Absent = not positioned (no fabricated 0/0). The two never mix.

  /** The site position, or null when the graph is not positioned. */
  readSitePosition(): { lon: number; lat: number; crs: string } | null {
    return sitePointOf(this.doc.graph, this.graphRootNode());
  }

  /** Set the site position (creates the graph-self node if needed). One undo
   *  step. Distinct from the shift — never touches the GeoPositionNode. */
  setSitePosition(lon: number, lat: number, crs = "EPSG:4326"): void {
    this.batch(() => setSitePoint(this, this.ensureGraphRootNode().id, { lon, lat, crs }));
  }

  /** Clear the site position (back to "not positioned"). Leaves the shift and
   *  the graph-self node otherwise intact. */
  clearSitePosition(): void {
    const root = this.graphRootNode();
    if (!root || !sitePointOf(this.doc.graph, root)) return;
    this.batch(() => setSitePoint(this, root.id, null));
  }

  /** Find the (single) HDT-O singleton node carrying a given role marker. The
   *  proposition_set (HC16) IS the graph-self node (node_type `graph`) and may
   *  already exist as the graph-scope paradata anchor (DP-65) without the
   *  hdto_role marker — so share that one node rather than minting a second. */
  private hdtoNode(role: HdtoRole): EmNode | undefined {
    const byRole = this.doc.graph.nodes.find(
      (n) => (n.data as Record<string, unknown> | undefined)?.hdto_role === role,
    );
    if (byRole) return byRole;
    // MICRO-PT86 · S1 · an HC1 confirmed as main object: the study's HP23 to it
    if (role === "about") return aboutByEdge(this.doc);
    if (role === "proposition_set") return this.graphRootNode();
    return undefined;
  }

  /** Read back the HDT-O authoring fields from the real gated nodes, so the
   *  Canvas inspector can populate the panel. Inverse of {@link applyHdto}. */
  readHdto(): HdtoFields {
    const study = this.hdtoNode("study");
    const about = this.hdtoNode("about");
    const parent = this.hdtoNode("parent");
    const project = this.hdtoNode("project");
    const sd = (study?.data ?? {}) as Record<string, unknown>;
    // the first authority ref of a node, and whether it was a resolved pick (a
    // pick carries an `authority`; a bare free-text uri has none)
    const refOf = (n?: EmNode): { uri: string; ref?: AuthorityRef } => {
      const d = (n?.data ?? {}) as Record<string, unknown>;
      const refs = Array.isArray(d.authority_refs)
        ? (d.authority_refs as AuthorityRef[])
        : [];
      const first = refs.find((r) => r?.uri);
      return {
        uri: String(first?.uri ?? ""),
        ref: first?.authority ? first : undefined,
      };
    };
    const aboutRef = refOf(about);
    const parentRef = refOf(parent);
    const place = studyPlace(this.doc);
    return {
      studyTitle: String(study?.name ?? ""),
      studyAuthors: authorText(this.doc.graph, study, "authors"),
      studyDate: dateText(this.doc.graph, study),
      // the study's code; a file with the retired EM-ID reads it migrated
      // (only when the study exists and has no code: `emIdMigration`)
      studyCode: String(sd.code ?? "") || (emIdMigration(this.doc).migrated
        ? String(emIdMigration(this.doc).code ?? "") : ""),
      studyCodeProposed: isCodeProposed(this.doc),
      studyKind: String(sd.study_kind ?? ""),
      placeName: String(place?.name ?? ""),
      placeId: place?.id ?? "",
      heritageDeclared: !!about,
      heritageName: String(about?.name ?? ""),
      heritageUri: aboutRef.uri,
      heritageAuthorityRef: aboutRef.ref,
      parentName: String(parent?.name ?? ""),
      parentUri: parentRef.uri,
      parentAuthorityRef: parentRef.ref,
      projectName: String(project?.name ?? ""),
      twin: this.readTwin(),
    };
  }

  /** The attribution as the document holds it — the three states, read back.
   *
   *  No twin node → `none`. A twin node with a shared key → `registered`. A
   *  twin node without one → `provisional`, whatever `hdt_status` says: the
   *  identity is the fact, the marker is the declaration, and when they
   *  disagree the fact wins. That is also what makes documents written before
   *  the three states existed read correctly — they had no marker, and the
   *  twin the panel used to create silently was exactly a provisional one. */
  private readTwin(): TwinAttribution {
    const twin = this.hdtoNode("twin");
    if (!twin) return { ...NO_TWIN };
    const d = (twin.data ?? {}) as Record<string, unknown>;
    const key = String(d.heritage_entity_iri ?? "").trim();
    const registry = d.hdt_registry as TwinAttribution["registry"] | undefined;
    return {
      state: key ? "registered" : "provisional",
      name: String(twin.name ?? ""),
      key,
      registry: key && registry?.source ? registry : undefined,
    };
  }

  /** Author / update the per-graph HDT-O layer from the panel fields, as REAL
   *  gated nodes + edges in the em.json graph (the single source of truth),
   *  idempotently — singletons are keyed by `data.hdto_role`, so repeated calls
   *  never duplicate. Node types come from the vendored registry and edge types
   *  from the datamodel's allowed_connections (no hardcoded wire strings). The
   *  whole reconciliation is ONE undo step.
   *
   *  Chain authored (HDT-O / ECHOES D7.1):
   *    Project(HC13) ─includes_study→ Study(HC9) ─study_about_heritage→ HC1
   *    HC1 ─has_digital_twin→ HC2 ─contains_proposition_set→ HC16(GraphNode)
   *    Study(HC9) ─study_produced_proposition_set→ HC16
   *    HC1(about) ─heritage_part_of→ HC1(parent)   [optional]
   *
   *  **The HC2 link is optional and is an ACT** ({@link TwinAttribution}): a
   *  study whose excavator does not yet know what they are digging is a
   *  complete, valid document with an entity and no twin, and the whole chain
   *  above works without it. See `TwinState` for why there are three states.
   */
  applyHdto(fields: HdtoFields): void {
    this.batch(() => {
      const before = this.hdtoNode("study");
      const mine = before ? ownPropertiesOf(this.doc.graph, new Set([before.id])) : [];
      this.applyHdtoNodes(fields);
      const study = this.hdtoNode("study");
      if (study) {
        // MICRO-PT153 · who and when are nodes (s3Dgraphy MICRO-PYA8)
        setAuthors(this, study.id, (fields.studyAuthors ?? "").trim(), "authors");
        setDate(this, study.id, fields.studyDate ?? "");
      } else for (const id of mine) this.deleteNode(id);   // a study taken away takes its date with it
    });
  }

  private applyHdtoNodes(fields: HdtoFields): void {
    this.checkpoint();
    const g = this.doc.graph;
    const trim = (s: string): string => (s ?? "").trim();
    const addedNodes: EmNode[] = [];
    const addedEdges: EmEdge[] = [];
    const removed: EmEdge[] = [];

    const nodeType = (role: HdtoRole): string | undefined =>
      nodeTypeForClass(HDTO_ROLE_CLASS[role]);

    // ensure a singleton node for `role` exists; returns it (or undefined if the
    // datamodel doesn't know the class — defensive, keeps the panel from
    // fabricating an untyped node).
    const ensure = (role: HdtoRole, name: string): EmNode | undefined => {
      let n = this.hdtoNode(role);
      if (n) {
        if (name && n.name !== name) n.name = name;
        return n;
      }
      const nt = nodeType(role);
      if (!nt) return undefined;
      n = {
        id: this.newId(),
        name: name || "",
        node_type: nt,
        description: "",
        data: { hdto_role: role },
      };
      g.nodes.push(n);
      addedNodes.push(n);
      return n;
    };

    const removeRole = (role: HdtoRole): void => {
      const n = this.hdtoNode(role);
      if (!n) return;
      // MIG1-A: the proposition_set (HC16) doubles as the graph-self node that
      // anchors the graph-scope PDG (DP-65). When that PDG exists, clearing the
      // HDT-O layer must NOT delete the node (it would orphan author/licence/
      // embargo): keep the node + its has_paradata_nodegroup edge, drop only its
      // HDT-O edges.
      // MICRO-PT125 · …nor when the graph-self node is not the layer's own (no
      // hdto_role: a file's graph root, which carries its former EM-ID): an empty
      // commit of the Study window deleted it, and the code with it
      const keepGraphRoot =
        role === "proposition_set" &&
        this.graphRootNode()?.id === n.id &&
        (this.graphParadataGroup() != null ||
          (n.data as Record<string, unknown> | undefined)?.hdto_role !== role);
      g.edges = g.edges.filter((e) => {
        const touches = e.source === n.id || e.target === n.id;
        const drop =
          touches && !(keepGraphRoot && e.edge_type === "has_paradata_nodegroup");
        if (drop) removed.push(e);
        return !drop;
      });
      if (keepGraphRoot) return;
      g.nodes = g.nodes.filter((x) => x.id !== n.id);
      const pos = this.doc.layout?.positions;
      if (pos) delete pos[n.id];
    };

    // idempotent typed edge between two existing nodes; type resolved from the
    // datamodel for the concrete node_type pair.
    const ensureEdge = (src?: EmNode, tgt?: EmNode): void => {
      if (!src || !tgt) return;
      const et = edgeTypeFor(src.node_type, tgt.node_type);
      if (!et) return;
      if (g.edges.some((e) => e.source === src.id && e.target === tgt.id && e.edge_type === et))
        return;
      const edge: EmEdge = {
        id: `${src.id}__${et}__${tgt.id}`,
        source: src.id,
        target: tgt.id,
        edge_type: et,
      };
      g.edges.push(edge);
      addedEdges.push(edge);
    };

    // THE ATTRIBUTION IS AN ACT, so it is normalised before anything is
    // written: `registered` requires a shared key, and a twin with a key is
    // registered whatever the caller said. The panel cannot produce a state the
    // identity does not support, and neither can a remote op.
    const twinKey = trim(fields.twin?.key ?? "");
    const twinState: TwinState =
      fields.twin?.state === "none" || !fields.twin
        ? "none"
        : twinKey
          ? "registered"
          : "provisional";

    // MICRO studio-luogo · an HC1 only by the explicit gesture. Absent (a caller
    // that predates it) means «as it is»: an HC1 already in the document stays
    // declared, and a name alone never makes one.
    const declared = fields.heritageDeclared ?? !!this.hdtoNode("about");
    const hasHeritage =
      declared && !!(trim(fields.heritageName) || trim(fields.heritageUri));
    // the study's own fields — absent ones (an older caller) are read back
    // from the study as it is, so they neither create nor clear anything
    const prevStudy = (this.hdtoNode("study")?.data ?? {}) as Record<string, unknown>;
    const prevPlace = studyPlace(this.doc);
    const code = trim(fields.studyCode ?? String(prevStudy.code ?? ""));
    const kindIn = trim(fields.studyKind ?? String(prevStudy.study_kind ?? ""));
    // a kind the datamodel does not know is not written (s3dgraphy refuses it)
    const kind = studyKinds().includes(kindIn) ? kindIn : "";
    const placeIdIn = trim(fields.placeId ?? (fields.placeName === undefined ? prevPlace?.id ?? "" : ""));
    const placeName = trim(fields.placeName ?? String(prevPlace?.name ?? ""));
    const hasPlace = !!(placeIdIn || placeName);
    const hasStudy = !!(
      trim(fields.studyTitle) ||
      trim(fields.studyAuthors) ||
      trim(fields.studyDate) ||
      code ||
      kind ||
      hasPlace
    );
    // the proposition set (HC16) anchors both contains_ and produced_ edges; it
    // is needed as soon as there's any HDT-O content to attach.
    const needSet = hasHeritage || hasStudy;

    let set: EmNode | undefined;
    if (needSet) {
      set = ensure("proposition_set", trim(this.graphName()) || "Proposition set");
    } else {
      removeRole("proposition_set");
    }

    // Heritage Entity (HC1) + its digital twin (HC2)
    let about: EmNode | undefined;
    let twin: EmNode | undefined;
    if (hasHeritage) {
      about = ensure("about", trim(fields.heritageName));
      if (about) {
        const d = (about.data ??= {}) as Record<string, unknown>;
        d.hdto_role = "about";
        // Authority link, P1-D shape. A resolved pick (heritageAuthorityRef)
        // is stored verbatim (uri/authority/label/rank/match); otherwise the
        // free-text URI becomes a bare {uri} ref (offline / no pick).
        const picked = fields.heritageAuthorityRef;
        const uri = trim(fields.heritageUri);
        if (picked?.uri && trim(picked.uri) === uri) d.authority_refs = [picked];
        else if (uri) d.authority_refs = [{ uri }];
        else d.authority_refs = [];
        // THE TWIN IS NO LONGER CREATED BY TYPING A NAME.
        //
        // It used to be: the moment somebody typed the entity's name, this
        // line minted an HC2 — an attribution nobody had made, in a document
        // that then travelled to a Catalog which keyed a monument on it. That
        // is the same failure as a required field, arrived at from the other
        // side: instead of forcing a choice it made one silently.
        //
        // Now the twin exists when the attribution says it does, and «not yet»
        // is a state the document can hold (`TwinState`). Old documents keep
        // their twin: `readTwin` reads it back as provisional, which is what
        // it always was.
        if (twinState !== "none") {
          twin = ensure(
            "twin",
            trim(fields.twin.name) ||
              `${trim(fields.heritageName) || "Heritage"} HDT`,
          );
          if (twin) {
            const td = (twin.data ??= {}) as Record<string, unknown>;
            td.hdto_role = "twin";
            td.hdt_status = twinState;
            // the SHARED key, in the field s3dgraphy already reads, so a
            // registered twin arrives at a catalogue as one identity and not
            // as a fresh uuid per document
            if (twinKey) td.heritage_entity_iri = twinKey;
            else delete td.heritage_entity_iri;
            const reg = fields.twin.registry;
            if (twinKey && reg?.source) td.hdt_registry = reg;
            else delete td.hdt_registry;
          }
          ensureEdge(about, twin); // HC1 → HC2 (has_digital_twin)
          ensureEdge(twin, set); // HC2 → HC16 (contains_proposition_set)
        } else {
          removeRole("twin");
        }
      }
    } else {
      removeRole("about");
      removeRole("twin");
      removeRole("parent");
    }

    // optional parent Heritage Entity (HC1) + part-whole
    if (about && (trim(fields.parentName) || trim(fields.parentUri))) {
      const parent = ensure("parent", trim(fields.parentName));
      if (parent) {
        // §5 · the same authority treatment as the entity itself. A whole named
        // «Roma» in free text stays exactly as it is and is nameable as
        // unresolved; nothing migrates a document that already said it.
        const pd = (parent.data ??= {}) as Record<string, unknown>;
        pd.hdto_role = "parent";
        const picked = fields.parentAuthorityRef;
        const uri = trim(fields.parentUri);
        if (picked?.uri && trim(picked.uri) === uri) pd.authority_refs = [picked];
        else if (uri) pd.authority_refs = [{ uri }];
        else pd.authority_refs = [];
      }
      ensureEdge(about, parent); // HC1(about) → HC1(parent) (heritage_part_of)
    } else {
      removeRole("parent");
    }

    // Study (HC9)
    let study: EmNode | undefined;
    // E.D., 11 Oct 2026: a study born WITHOUT a code gets the system's
    // proposal — once, at its birth, marked until the user confirms it. A
    // study that already exists is never given one here: a code cleared by
    // the user stays cleared (proposed once, then fixed).
    const born = hasStudy && !this.hdtoNode("study");
    if (hasStudy) {
      // MICRO-PT76 · a study born with no title (e.g. «Confirm GT16») takes
      // the graph's readable name (never its id nor a file name), else the
      // header's title, else stays empty and the field asks for one
      study = ensure("study", trim(fields.studyTitle) || (born ? proposedStudyTitle(this.doc) : ""));
      if (study) {
        const d = (study.data ??= {}) as Record<string, unknown>;
        d.hdto_role = "study";
        // the code: written by somebody, or the proposal made at the birth
        // (marked); the same code as before keeps its mark unless confirmed,
        // another code is the user's and is no proposal
        const wasProposed = prevStudy.code_proposed === true
          && trim(String(prevStudy.code ?? "")) === code;
        if (code) d.code = code;
        else delete d.code;
        if (code && wasProposed && !fields.confirmStudyCode) d.code_proposed = true;
        else delete d.code_proposed;
        if (kind) d.study_kind = kind;
        else delete d.study_kind;
        ensureEdge(study, about); // HC9 → HC1 (study_about_heritage)
        ensureEdge(study, set); // HC9 → HC16 (study_produced_proposition_set)
      }
    } else {
      removeRole("study");
    }

    // MICRO studio-luogo · the PLACE (the site, topography): study ─
    // study_took_place_at → LocationNodeGroup. A place the graph already has is
    // reused — by id when one was picked, else s3dgraphy's deterministic id of
    // the site, else a site of the same name — and made only when missing, with
    // the id pyArchInit's projector would give it (`sitePlaceId`), so the two
    // never make two nodes of one site.
    {
      const pet = placeEdgeType();
      const pnt = (): EmNode | undefined => {
        if (!study || !hasPlace) return undefined;
        const places = placesIn(this.doc);
        if (placeIdIn) {
          const picked = places.find((p) => p.id === placeIdIn);
          if (picked) return picked;
        }
        if (!placeName) return undefined;
        const wanted = sitePlaceId(placeName);
        const found =
          places.find((p) => p.id === wanted) ??
          places.find((p) => trim(String(p.name ?? "")) === placeName &&
            (p.data as Record<string, unknown> | undefined)?.level === "sito");
        if (found) return found;
        const made = makeSitePlace(placeName);
        if (!made) return undefined;
        g.nodes.push(made);
        addedNodes.push(made);
        return made;
      };
      const target = pnt();
      // the study's old place, when it changes: the EDGE goes; the place goes
      // only if nothing else in the graph speaks of it (an orphan this panel
      // made), never a place of the toponym chain
      if (study && pet) {
        g.edges = g.edges.filter((e) => {
          const drop = e.source === study!.id && e.edge_type === pet && e.target !== target?.id;
          if (drop) removed.push(e);
          return !drop;
        });
      }
      if (prevPlace && prevPlace.id !== target?.id &&
          !g.edges.some((e) => e.source === prevPlace.id || e.target === prevPlace.id)) {
        g.nodes = g.nodes.filter((x) => x.id !== prevPlace.id);
        const pos = this.doc.layout?.positions;
        if (pos) delete pos[prevPlace.id];
      }
      ensureEdge(study, target); // HC9 → place (study_took_place_at)
      // a SAGGIO chosen is in its site (E.D., 11 Oct 2026, strada b): when it
      // is in none, it is hung off the graph's site — the one it names
      // (pyArchInit's `sito`), else the only site of the graph — with
      // is_in_location, so the site finds the study going up. Never a second
      // site: one is made only from the name the saggio carries.
      const wt = withinType();
      if (target && wt && isSaggio(target) && !siteOf(this.doc, target)) {
        const named = trim(String((target.data as Record<string, unknown> | undefined)?.sito ?? ""));
        const sites = placesIn(this.doc).filter(isSite);
        let site = named
          ? sites.find((p) => p.id === sitePlaceId(named)) ??
            sites.find((p) => trim(String(p.name ?? "")) === named)
          : sites.length === 1 ? sites[0] : undefined;
        if (!site && named) {
          site = makeSitePlace(named);
          if (site) { g.nodes.push(site); addedNodes.push(site); }
        }
        if (site && !g.edges.some((e) => e.source === target.id && e.target === site!.id && e.edge_type === wt)) {
          const edge: EmEdge = { id: `${target.id}__${wt}__${site.id}`, source: target.id,
                                 target: site.id, edge_type: wt };
          g.edges.push(edge);
          addedEdges.push(edge);
        }
      }
    }

    // the proposal, at the study's birth and after its place: the site's
    // initials and the year (`proposalFor`, s3dgraphy's `proposal_for`)
    // — unless the file already says one: a GraphML header's code or the
    // retired em_id is written as it is, not as a proposal (s3dgraphy's
    // `propose_study_code`)
    if (born && study && !code) {
      const d = (study.data ??= {}) as Record<string, unknown>;
      const given = studyCode(this.doc);
      d.code = given ?? proposalFor(this.doc, fields.takenCodes ?? [], { date: trim(fields.studyDate) });
      if (!given) d.code_proposed = true;
    }

    // optional Project (HC13)
    if (trim(fields.projectName)) {
      const project = ensure("project", trim(fields.projectName));
      ensureEdge(project, study); // HC13 → HC9 (includes_study)
    } else {
      removeRole("project");
    }

    this.emit();
    for (const e of removed) this.emitOp({ op: "delete_edge", edge: e });
    for (const n of addedNodes) this.emitOp({ op: "add_node", node: n });
    for (const e of addedEdges) this.emitOp({ op: "add_edge", edge: e });
  }

  /** The graph's display name (header metadata), or "". */
  private graphName(): string {
    return String(
      (this.doc.graph as Record<string, unknown>)["name"] ?? "",
    );
  }

  /** MICRO-PT155 · the place a view gave to a node the layout does not know: only
   *  drawn, until a hand moves the node — then it is written, in that step */
  unwrittenPlace?: (id: string) => LayoutRect | undefined;
  private placeOf(id: string, positions: Record<string, LayoutRect>): LayoutRect | undefined {
    const r = this.unwrittenPlace?.(id);
    return r ? (positions[id] = { ...r }) : undefined;
  }

  /** Persisted position (matrix canvas). */
  moveNode(id: string, x: number, y: number, checkpoint: boolean): void {
    const layout = (this.doc.layout ??= {});
    const positions = (layout.positions ??= {});
    if (!positions[id] && !this.unwrittenPlace?.(id)) return;
    if (checkpoint) this.checkpoint();
    const r = positions[id] ?? this.placeOf(id, positions)!;
    r.x = x;
    r.y = y;
    this.emit();
  }

  /** Shift a set of nodes by a delta (dragging a whole group). */
  moveNodesBy(ids: string[], dx: number, dy: number, checkpoint: boolean): void {
    const positions = this.doc.layout?.positions;
    if (!positions) return;
    if (checkpoint) this.checkpoint();
    for (const id of ids) {
      const r = positions[id] ?? this.placeOf(id, positions);
      if (r) {
        r.x += dx;
        r.y += dy;
      }
    }
    this.emit();
  }

  /** Position inside a group context (layout.group_spaces). */
  moveInGroupSpace(
    groupId: string,
    id: string,
    rect: LayoutRect,
    checkpoint: boolean,
  ): void {
    const layout = (this.doc.layout ??= {});
    const spaces = (layout.group_spaces ??= {});
    if (checkpoint) this.checkpoint();
    (spaces[groupId] ??= {})[id] = rect;
    this.emit();
  }

  /**
   * MICRO-CORSIA-GRUPPI p.2 · positions inside a group that arrived from the
   * room: written where this screen keeps its own (`group_spaces`), not a step
   * of this person's history (no undo step, no operation back). `null` takes
   * the entry away: the rule's place again.
   */
  applyRemoteLayout(space: string, positions: Record<string, LayoutRect | null>,
                    opts: { whole?: boolean; swimlanes?: unknown; canvas?: unknown } = {}): void {
    // MICRO-STANZA-POSIZIONI · the space "" is the Matrix (`layout.positions`).
    // `whole` is somebody's «Recompute layout»: the Matrix's positions replaced,
    // in a NEW layout object — this screen lays its view out on it, as that
    // screen did (`matrixViewSigNow` follows the object)
    if (!space) {
      const was = this.doc.layout ?? {};
      const own: Record<string, LayoutRect> = opts.whole ? {} : (was.positions ??= {});
      for (const [id, rect] of Object.entries(positions)) {
        if (rect) own[id] = { x: rect.x, y: rect.y, w: rect.w, h: rect.h };
        else delete own[id];
      }
      if (opts.whole) {
        this.doc.layout = { ...was, positions: own,
          ...(Array.isArray(opts.swimlanes) ? { swimlanes: opts.swimlanes as import("./types").Swimlane[] } : {}),
          ...(opts.canvas && typeof opts.canvas === "object" ? { canvas: opts.canvas as { width: number; height: number } } : {}) };
      } else this.doc.layout = Object.assign(was, { positions: own });
      this.emit();
      return;
    }
    const spaces = ((this.doc.layout ??= {}).group_spaces ??= {});
    const own: Record<string, LayoutRect> = opts.whole ? {} : (spaces[space] ??= {});
    for (const [id, rect] of Object.entries(positions)) {
      if (rect) own[id] = { x: rect.x, y: rect.y, w: rect.w, h: rect.h };
      else delete own[id];
    }
    if (Object.keys(own).length) spaces[space] = own;
    else delete spaces[space];
    this.emit();
  }

  /**
   * MICRO-PT10 (E.D., 7 Dec 2026: «non posso spostare i nodi nel canvas») ·
   * where the hand put the patterns of the tab Pattern: a VIEW layer of the
   * layout, apart from the semantics (never in the nodes' data, ignored by the
   * RDF export), per view and per step of scale, per lane:
   * `layout.views.pattern[<step>][<lane>][<pattern id>] = {x, dy}` (x in the
   * drawing, dy from the top of the lane). `null` takes a pin away; `clear`
   * the whole step («Rearrange»). ONE step of the store (undo / redo).
   */
  setPatternPins(step: string, pins: Array<{ lane: string; id: string; at: { x: number; dy: number } | null }>,
                 opts: { clear?: boolean } = {}): void {
    this.checkpoint();
    const layout = (this.doc.layout ??= {});
    const views = ((layout.views ??= {}) as Record<string, Record<string, Record<string, Record<string, { x: number; dy: number }>>>>);
    const pv = (views.pattern ??= {});
    if (opts.clear) delete pv[step];
    for (const p of pins) {
      const lanes = (pv[step] ??= {});
      const lane = (lanes[p.lane] ??= {});
      if (p.at) lane[p.id] = { x: Math.round(p.at.x * 10) / 10, dy: Math.round(p.at.dy * 10) / 10 };
      else delete lane[p.id];
      if (!Object.keys(lane).length) delete lanes[p.lane];
    }
    if (pv[step] && !Object.keys(pv[step]).length) delete pv[step];
    if (!Object.keys(pv).length) delete views.pattern;
    if (!Object.keys(views).length) delete layout.views;
    this.emit();
  }

  /** MICRO-PT10 · the pins of a step of the tab Pattern (see `setPatternPins`) */
  patternPins(step: string): Record<string, Record<string, { x: number; dy: number }>> {
    const v = (this.doc.layout?.views as Record<string, Record<string, unknown>> | undefined)?.pattern?.[step];
    return (v && typeof v === "object" ? v : {}) as Record<string, Record<string, { x: number; dy: number }>>;
  }

  /** Replace the layout (recompute), preserving fold state + group spaces. */
  setLayout(layout: import("./types").EmLayout,
            opts: { rearrange?: (groupId: string) => boolean; initial?: boolean } = {}): void {
    // TAVOLO 2 · `initial`: the layout computed because a document arrived
    // without one (a room's snapshot always does). Nobody did anything: no undo
    // step, and the document is not «changed» (measured: entering a room left
    // dirty: true and one undo step that undid nothing)
    const wasDirty = this.dirty;
    if (!opts.initial) this.checkpoint();
    const old = this.doc.layout;
    if (old?.folded_groups?.length) layout.folded_groups = old.folded_groups;
    // MICRO-PT10 · the view layer (the tab Pattern's pins) is not the Matrix's
    // arrangement: a «Layout» of the Matrix keeps it
    if (old?.views && typeof old.views === "object" && !layout.views) layout.views = old.views;
    // MICRO-PT153 · nor are the layout groups (s3Dgraphy MICRO-LAY1, `layout.groups`): the engine
    // does not write them, a recompute keeps them
    const L = layout as unknown as Record<string, unknown>, was = old as unknown as Record<string, unknown> | undefined;
    if (was?.groups !== undefined && L.groups === undefined) L.groups = was.groups;
    if (old?.group_spaces && Object.keys(old.group_spaces).length) {
      // MICRO-AUTORI-LAYOUT p.2 · «Layout» arranges everything: the groups it
      // rearranges lose the hand's positions inside them (the rule's order back)
      const kept = Object.entries(old.group_spaces).filter(([g]) => !opts.rearrange?.(g));
      if (kept.length) layout.group_spaces = Object.fromEntries(kept);
    }
    this.doc.layout = layout;
    this.emit();
    if (opts.initial) this.dirty = wasDirty;
  }

  /** Fold/unfold a whole set of groups as ONE undo step. */
  setFoldedMany(groupIds: string[], folded: boolean): void {
    if (!groupIds.length) return;
    this.checkpoint();
    const layout = (this.doc.layout ??= {});
    const set = new Set(layout.folded_groups ?? []);
    for (const id of groupIds) {
      if (folded) set.add(id);
      else set.delete(id);
    }
    layout.folded_groups = [...set].sort();
    this.emit();
  }

  /** MICRO-GLOBO-INTERAZIONE p.5 · groups opened or closed in the room by
   *  somebody else: not a step of this person's history (no undo step) */
  applyRemoteFolded(changes: Record<string, boolean>): void {
    const layout = (this.doc.layout ??= {});
    const set = new Set(layout.folded_groups ?? []);
    for (const [id, closed] of Object.entries(changes)) {
      if (closed) set.add(id);
      else set.delete(id);
    }
    layout.folded_groups = [...set].sort();
    this.emit();
  }

  isFolded(groupId: string): boolean {
    return this.doc.layout?.folded_groups?.includes(groupId) ?? false;
  }

  setFolded(groupId: string, folded: boolean): void {
    this.checkpoint();
    const layout = (this.doc.layout ??= {});
    const set = new Set(layout.folded_groups ?? []);
    if (folded) set.add(groupId);
    else set.delete(groupId);
    layout.folded_groups = [...set].sort();
    this.emit();
  }

  // ---- Node pinning (position lock) ------------------------------------
  // A pinned node keeps its exact Rect through a re-layout (em-core honours
  // layout.pinned). Pins are set by the user (a lock) or by the system.

  isPinned(nodeId: string): boolean {
    return this.doc.layout?.pinned?.includes(nodeId) ?? false;
  }

  /** Add/replace a rule pin: place `node` at `corner` of container `to` (+dx,dy).
   *  Deduped by node id. Written straight onto the layout (no checkpoint) — used
   *  by system anchoring (e.g. the epoch paradata box). */
  setAnchor(
    node: string,
    to: string,
    corner = "bl",
    dx = 0,
    dy = 0,
  ): void {
    const layout = (this.doc.layout ??= {});
    const list = (layout.anchors ??= []);
    const i = list.findIndex((a) => a.node === node);
    const anchor = { node, to, corner, dx, dy };
    if (i >= 0) list[i] = anchor;
    else list.push(anchor);
  }

  /** MICRO-PT145 · where a note stands and how big it is: the layout's, never
   *  the node's — its rectangle (what a room shares), and beside which node. */
  placeNote(id: string, rect: LayoutRect, by: string | null, dx: number, dy: number, checkpoint: boolean): void {
    if (checkpoint) this.checkpoint();
    const layout = (this.doc.layout ??= {});
    (layout.positions ??= {})[id] = { x: rect.x, y: rect.y, w: rect.w, h: rect.h };
    if (by) this.setAnchor(id, by, "tl", dx, dy);
    this.emit();
  }

  /** MICRO-LAB bande-3 · the hand placed these nodes (a drop in the Matrix):
   *  part of the step that moved them (no checkpoint, no emit of its own). */
  markHandPlaced(ids: readonly string[]): void {
    if (!ids.length) return;
    const layout = (this.doc.layout ??= {});
    const set = new Set(layout.hand_placed ?? []);
    const n = set.size;
    for (const id of ids) set.add(id);
    if (set.size !== n) layout.hand_placed = [...set].sort();
  }

  /** Pin/unpin one or more nodes. When pinning, the node's CURRENT position is
   *  frozen into layout.positions so the engine has an exact Rect to keep. */
  setPinned(nodeIds: string[], pinned: boolean, checkpoint = true): void {
    if (checkpoint) this.checkpoint();
    const layout = (this.doc.layout ??= {});
    const set = new Set(layout.pinned ?? []);
    for (const id of nodeIds) {
      if (pinned) set.add(id);
      else set.delete(id);
    }
    layout.pinned = [...set].sort();
    if (checkpoint) this.emit();
  }

  // ---------- AUX2 · volatile lifecycle ----------
  /** Inject a mapped auxiliary's nodes/edges into the graph, each node marked
   *  volatile (VOLATILE_KEY = auxId). ONE undoable change. Volatile nodes show on
   *  the canvas and in the EM-Data table (blue) but are excluded from `toJSON`
   *  until baked. Nodes/edges already present (by id) are skipped. */
  mapVolatile(auxId: string, nodes: EmNode[], edges: EmEdge[]): number {
    this.checkpoint();
    const have = new Set(this.doc.graph.nodes.map((n) => n.id));
    let added = 0;
    for (const n of nodes) {
      if (have.has(n.id)) continue;
      (n.data ??= {} as Record<string, unknown>)[VOLATILE_KEY] = auxId;
      // dev27 · rule A1: what an import makes is BORN in this study — the
      // language the source declared (already on the node), else the study's
      const lang = birthLanguage(this.doc, n);
      if (lang) (n.data as Record<string, unknown>).lang = lang;
      this.doc.graph.nodes.push(n);
      have.add(n.id);
      added++;
    }
    const edgeIds = new Set(this.doc.graph.edges.map((e) => e.id));
    for (const e of edges) {
      const id = e.id ?? `${e.source}__${e.edge_type}__${e.target}`;
      if (edgeIds.has(id)) continue;
      this.doc.graph.edges.push({ ...e, id });
      edgeIds.add(id);
    }
    this.emit();
    return added;
  }

  /**
   * A2 · insert a subgraph computed ELSEWHERE, verbatim, in one undo step.
   *
   * The annotation chain is built by s3Dgraphy (through the bridge), which mints
   * its own deterministic ids — so the nodes and edges arrive already named and
   * must go in AS THEY ARE. `addNode`/`addEdge` would be wrong twice: `addEdge`
   * mints an id of its own, and each call would be its own undo step, so undoing
   * one annotation would take five presses.
   *
   * Ids already present are SKIPPED rather than replaced: the upstream ids are
   * deterministic, so a re-sent annotation is the same annotation, and skipping
   * is what makes the round trip idempotent on this side too.
   *
   * AUDIT1 · these nodes are NOT stamped here. They were made elsewhere and may
   * already say who made them; stamping on the way in would put this session's
   * hand on somebody else's work, which is precisely what an audit trail must
   * not do. Same reasoning as the container merge.
   *
   * Returns how many nodes and edges were actually new.
   */
  addSubgraph(nodes: EmNode[], edges: EmEdge[], opts: { share?: boolean; guard?: boolean } = {}): { nodes: number; edges: number } {
    // MICRO-PT124 · `guard`: a section this person moves inside the file is a
    // gesture — its relations pass the guardian together. Without it (a host's
    // delta, work made elsewhere) nothing is refused (§4).
    if (opts.guard && this.guarding) {
      const have = new Set(this.doc.graph.edges.map((e) => e.id));
      const rels = edges.filter((e) => relationKind(e.edge_type) && !have.has(e.id ?? `${e.source}__${e.edge_type}__${e.target}`))
        .map((e) => ({ source: e.source, target: e.target, edge_type: String(e.edge_type) }));
      const refusal = rels.length ? checkRelations(this.timeIndex(), rels) : null;
      if (refusal) {
        this.lastCycleRefusal = refusal;
        if (this.batchDepth > 0) throw new CycleRefusedError(refusal);
        DocumentStore.onCycleRefused?.(this, refusal);
        return { nodes: 0, edges: 0 };
      }
    }
    this.checkpoint();
    const haveNodes = new Set(this.doc.graph.nodes.map((n) => n.id));
    const haveEdges = new Set(this.doc.graph.edges.map((e) => e.id));
    const newNodes: EmNode[] = [];
    const newEdges: EmEdge[] = [];
    for (const n of nodes) {
      if (!n?.id || haveNodes.has(n.id)) continue;
      this.doc.graph.nodes.push(n);
      haveNodes.add(n.id);
      newNodes.push(n);
    }
    for (const e of edges) {
      const id = e.id ?? `${e.source}__${e.edge_type}__${e.target}`;
      if (haveEdges.has(id)) continue;
      const edge = { ...e, id };
      this.doc.graph.edges.push(edge);
      haveEdges.add(id);
      newEdges.push(edge);
    }
    if (newNodes.length || newEdges.length) this.emit();
    // MICRO-SPAZIO-3D · `share`: the subgraph is THIS session's work (a proxy
    // associated in the Space), so it leaves as operations too — in a room it
    // reaches the node, in ONE recorded step (its undo takes them back together).
    // Without it, as before: nodes made elsewhere, merged here only.
    if (opts.share) {
      for (const node of newNodes) this.emitOp({ op: "add_node", node });
      for (const edge of newEdges) this.emitOp({ op: "add_edge", edge });
    }
    return { nodes: newNodes.length, edges: newEdges.length };
  }

  /** Bake an auxiliary's volatile nodes into the document: clear the marker so
   *  they become persistent (and travel with `toJSON`). Returns how many. */
  bakeVolatile(auxId: string): number {
    this.checkpoint();
    let n = 0;
    for (const node of this.doc.graph.nodes) {
      const d = node.data as Record<string, unknown> | undefined;
      if (d && d[VOLATILE_KEY] === auxId) {
        delete d[VOLATILE_KEY];
        n++;
      }
    }
    this.emit();
    return n;
  }

  /** Drop an auxiliary's volatile nodes (unmap / remove-before-bake): delete the
   *  nodes still marked with this auxId and their incident edges. Baked nodes
   *  (marker already cleared) are left untouched. Returns how many removed. */
  dropVolatile(auxId: string): number {
    this.checkpoint();
    const g = this.doc.graph;
    const doomed = new Set(
      g.nodes
        .filter((n) => (n.data as Record<string, unknown> | undefined)?.[VOLATILE_KEY] === auxId)
        .map((n) => n.id),
    );
    if (!doomed.size) {
      this.undoStack.pop(); // nothing to do — don't leave an empty undo step
      return 0;
    }
    g.nodes = g.nodes.filter((n) => !doomed.has(n.id));
    g.edges = g.edges.filter((e) => !doomed.has(e.source) && !doomed.has(e.target));
    const layout = this.doc.layout;
    if (layout?.positions) for (const id of doomed) delete layout.positions[id];
    this.emit();
    return doomed.size;
  }

  toJSON(): string {
    return JSON.stringify(this.toPayload(), null, 1);
  }

  /** MICRO-PF2 · the document as `toJSON` writes it, as an OBJECT: whoever
   *  sends it on (the bridge's `/validate`, at every change) stringifies it
   *  once, instead of `JSON.parse(toJSON())` and a second stringify of the
   *  same 4–5 MB. `JSON.stringify(toPayload())` is byte for byte what
   *  `JSON.stringify(JSON.parse(toJSON()))` was. */
  toPayload(): { header: Record<string, unknown>; graph: unknown; layout: unknown } {
    const header = { ...(this.doc.header ?? {}) };
    // DEV30 V4 · the editor says the version that wrote the file (package.json,
    // inlined by Vite), not the «0.1.0» of July: a file written by
    // 1.6.0-dev.15 said «EMStudio 0.1.0». Outside a Vite build (the node checks)
    // the constant does not exist, and the header says so rather than guess.
    header["last_editor"] = `EMStudio ${typeof __EMSTUDIO_VERSION__ === "string" ? __EMSTUDIO_VERSION__ : "unbuilt"}`;
    // AUX2: volatile (mapped-but-not-baked) nodes NEVER travel with the saved
    // document. Drop them and any edge incident to one — the canvas/table keep
    // showing them (they read the live graph), but the file, sync and bridge
    // payloads see only baked content.
    const volatile = new Set(
      this.doc.graph.nodes
        .filter((n) => !!(n.data as Record<string, unknown> | undefined)?.[VOLATILE_KEY])
        .map((n) => n.id),
    );
    const graph = volatile.size
      ? {
          ...this.doc.graph,
          nodes: this.doc.graph.nodes.filter((n) => !volatile.has(n.id)),
          edges: this.doc.graph.edges.filter(
            (e) => !volatile.has(e.source) && !volatile.has(e.target),
          ),
        }
      : this.doc.graph;
    // the graph's HEADER (E.D., 11 Oct 2026): the study's code next to the
    // graph_id, a MIRROR written at every save — s3dgraphy's `build_emjson`.
    // Kept as it came, it went stale the moment the Study panel changed the code.
    const { code: _code, code_proposed: _proposed, ...body } = graph as typeof graph & {
      code?: unknown; code_proposed?: unknown };
    const code = studyCode(this.doc);
    const headed = code
      ? { ...body, code, ...(isCodeProposed(this.doc) ? { code_proposed: true } : {}) }
      : body;
    return { header, graph: withoutDrawingKeys(headed), layout: this.doc.layout };
  }
}

/**
 * MICRO studio-luogo, part C · `y_pos` and `x_pos` do not travel in the em.json
 * (E.D., 10 Oct 2026: they are yEd's drawing coordinates, a fossil of the
 * GraphML) — s3dgraphy's `emjson_exporter.GRAPHML_DRAWING_KEYS`. An old file
 * still brings them, in a node's `data` and in a Master document's `instances`;
 * the document in memory keeps them (the inspector's «Technical details» still
 * shows them), and the SAVE leaves them out. A copy only where there is one to
 * drop, so a graph without them is written exactly as it was.
 *
 * MICRO-PULIZIA p.7 · …and so does the rest of yEd's DRAWING (E.D., 20 Oct
 * 2026: the glyph is fixed by the visual rules, so it is not a datum). Measured
 * who writes them: s3Dgraphy's GraphML importer (`import_graphml.py` puts
 * shape / fill_color / border_style on the units, border_color / border_width
 * on the documents, in `attributes`) and its `emjson_exporter`, which lifts the
 * attributes into `data`. Who reads them: nobody draws from them — the GraphML
 * exporter and EMStudio take the drawing from `em_visual_rules` — with two
 * exceptions, kept: an EPOCH's `fill_color` is its colour (s3Dgraphy's merger,
 * json and xlsx exporters, EMStudio's epoch table read it), and a document's
 * border is where its certainty comes from until `certainty_class` is written
 * (the importer derives it from the colour). `geometry` is NOT drawing (the
 * document's geometry axis) and `width`/`height` can be a resource's own size:
 * neither is touched.
 */
export const GRAPHML_DRAWING_KEYS = ["y_pos", "x_pos"] as const;
export const YED_DRAWING_KEYS = ["y_pos", "x_pos", "shape", "fill_color", "border_style", "border_color",
  "border_width", "symbol", "font_family", "font_size", "font_style", "text_color", "label_color",
  "yed_id", "graphml_id"] as const;

/** The yEd drawing keys a node's data carries that can go (the exceptions kept). */
export function yedResidueKeys(n: EmNode): string[] {
  // MICRO-PT144 (EXT1) · a node of a type the datamodel does not know is an
  // extension's: its `shape`, `symbol`, `font_size` are its own, not yEd's
  if (!nodeTypeKnown(n.node_type)) return [];
  const d = (n.data ?? {}) as Record<string, unknown>;
  return YED_DRAWING_KEYS.filter((k) => {
    if (!(k in d)) return false;
    if (k === "fill_color" && n.node_type === "EpochNode") return false;
    if ((k === "border_color" || k === "border_width") && n.node_type === "document" && d.certainty_class == null) return false;
    return true;
  });
}

/** MICRO-PULIZIA p.7 · the yEd drawing out of a graph's nodes, IN PLACE (what an
 *  import hands over before it becomes a document); returns how many nodes had any. */
export function stripYedDrawing(nodes: EmNode[]): number {
  let touched = 0;
  for (const n of nodes) {
    const ks = yedResidueKeys(n);
    const d = n.data as Record<string, unknown> | undefined;
    const inst = d && Array.isArray(d.instances) ? (d.instances as unknown[]) : null;
    const instDirty = !!inst?.some((i) => !!i && typeof i === "object" && GRAPHML_DRAWING_KEYS.some((k) => k in (i as object)));
    if (!ks.length && !instDirty) continue;
    touched++;
    for (const k of ks) delete d![k];
    if (instDirty) for (const i of inst!) if (i && typeof i === "object") for (const k of GRAPHML_DRAWING_KEYS) delete (i as Record<string, unknown>)[k];
  }
  return touched;
}

function withoutDrawingKeys<G extends { nodes: EmNode[] }>(graph: G): G {
  const has = (o: unknown): boolean =>
    !!o && typeof o === "object" && GRAPHML_DRAWING_KEYS.some((k) => k in (o as object));
  const strip = (o: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> => {
    const out = { ...o };
    for (const k of keys) delete out[k];
    return out;
  };
  let changed = false;
  const nodes = graph.nodes.map((n) => {
    const d = n.data as Record<string, unknown> | undefined;
    if (!d) return n;
    const inst = Array.isArray(d.instances) ? (d.instances as unknown[]) : null;
    const instDirty = !!inst?.some(has);
    const keys = yedResidueKeys(n);
    if (!keys.length && !instDirty) return n;
    changed = true;
    const data = strip(d, keys);
    if (instDirty)
      data.instances = inst!.map((i) => (has(i) ? strip(i as Record<string, unknown>, GRAPHML_DRAWING_KEYS) : i));
    return { ...n, data };
  });
  return changed ? { ...graph, nodes } : graph;
}
