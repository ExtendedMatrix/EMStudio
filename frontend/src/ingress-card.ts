/**
 * MICRO «l'import di un modello chiede la sua carta d'identità» (E.D., 25 Dec
 * 2026) · the identity card IN THE INGRESS — what is decided, without the DOM.
 *
 * The provenance the ingress already asked (metashape · realityscan · lidar ·
 * existing · other) becomes the card's `method` and, for a program, its
 * processing `software` (s3Dgraphy's report: «la Provenance si mappa su
 * method»). The card is s3Dgraphy's own shape (`model-card.ts`):
 *
 * · what each FILE says arrives filled (`readModelCard`, source `file`);
 * · the LOT has one card, proposed from its files: a field every file that
 *   says it says the same is that value; a field the files say differently
 *   stays each file's own («varies»); the rest is asked;
 * · what the person types is `declared` and holds for every file of the lot,
 *   unless one file changes it (`perFile`, the «ritoccabile»);
 * · a file's card = its own file's values, then the lot's declarations, then
 *   its own changes.
 *
 * Written with `buildModelCardDelta` (s3Dgraphy's, word for word) on the
 * resource the stamp made — `applyCardDelta` adds what is not there yet and,
 * for a correction, updates the steps and moves their edges (a NEW
 * registration when the placement changes: the old stays, as provenance).
 */
import {
  COMPONENTS, DECLARED, FIELDS, FROM_FILE, PRIOR_SENSORS, TO_ASK, emptyCard, modelCardOf, placementFrom,
  type CardGraph, type Device, type ModelCard, type ModelCardDelta, type Person, type Said, type Software,
} from "./model-card";
import type { Provenance } from "./ingress";

/** a card's field that the ingress asks (the `FIELDS` of s3Dgraphy) */
export type CardField = typeof FIELDS[number];

/** the program each provenance names (as `ingress.ts` PROGRAM) */
const PROGRAM: Partial<Record<Provenance, string>> = { metashape: "Agisoft Metashape", realityscan: "RealityScan" };

/** s3Dgraphy's report: lidar → lidar, Metashape/RealityScan → photogrammetry
 *  with the program as software, existing → existing, other → other */
export function methodOf(p: Provenance): { method: string; software: Software | null } {
  if (p === "lidar") return { method: "lidar", software: null };
  if (p === "metashape" || p === "realityscan") return { method: "photogrammetry", software: { name: PROGRAM[p]! } };
  return { method: p, software: null };
}

/** the provenance a card read from a file proposes (null: the file says nothing) */
export function provenanceOfCard(c: ModelCard): Provenance | null {
  if (c.method === "lidar") return "lidar";
  const name = `${c.software?.name ?? ""} ${c.app?.name ?? ""}`.toLowerCase();
  if (/realityscan|reality ?capture/.test(name)) return "realityscan";
  if (/metashape|photoscan|agisoft/.test(name)) return "metashape";
  return null;
}

/** the value of one field of a card (`placement.<c>` included) */
export function fieldValue(c: ModelCard, f: string): unknown {
  if (f.startsWith("placement.")) return c.placement[f.slice(10)] ?? null;
  const v = (c as unknown as Record<string, unknown>)[f];
  return Array.isArray(v) && !v.length ? null : v ?? null;
}

function setValue(c: ModelCard, f: string, v: unknown): void {
  if (f.startsWith("placement.")) {
    const comp = f.slice(10);
    if (v && typeof v === "object" && (v as Said).origin) c.placement[comp] = { ...(v as Said) };
    else delete c.placement[comp];
    return;
  }
  const r = c as unknown as Record<string, unknown>;
  r[f] = f === "represents" ? (Array.isArray(v) ? [...v] : []) : (v ?? null);
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const said = (v: unknown): boolean => v !== null && v !== undefined && v !== "" && !(Array.isArray(v) && !v.length)
  && !(typeof v === "object" && !Array.isArray(v) && !Object.values(v as object).some((x) => x !== null && x !== undefined && x !== ""));

/** the card's state in the ingress */
export interface CardChoice {
  /** what each file says (its path → the card read from it) */
  fromFile: Record<string, ModelCard>;
  /** the files whose bytes could not be read (a folder, a .blend's object, no bridge) */
  unread: string[];
  /** the lot's declarations: field → value (absent = not declared) */
  declared: Partial<Record<string, unknown>>;
  /** one file's changes: path → field → value */
  perFile: Record<string, Partial<Record<string, unknown>>>;
  /** the files are being read */
  reading: boolean;
}

export const newCardChoice = (): CardChoice => ({ fromFile: {}, unread: [], declared: {}, perFile: {}, reading: false });

/** what the lot's card shows for a field: the value, where it comes from, and
 *  whether the files say it differently */
export interface LotField { value: unknown; source: "file" | "ask" | "declared"; varies: boolean }

export function lotField(c: CardChoice, paths: readonly string[], f: string): LotField {
  if (f in c.declared) return { value: c.declared[f], source: "declared", varies: false };
  const vals = paths.map((p) => c.fromFile[p]).filter(Boolean).map((card) => fieldValue(card, f)).filter(said);
  if (!vals.length) return { value: null, source: "ask", varies: false };
  const varies = vals.some((v) => !same(v, vals[0]));
  return { value: varies ? null : vals[0], source: "file", varies };
}

/** one file's card: its own file's values, the lot's declarations, its changes */
export function cardOf(c: CardChoice, path: string): ModelCard {
  const base = c.fromFile[path];
  const card: ModelCard = base ? JSON.parse(JSON.stringify(base)) as ModelCard : emptyCard();
  if (!base) for (const f of FIELDS) card.sources[f] = TO_ASK;
  for (const layer of [c.declared, c.perFile[path] ?? {}])
    for (const [f, v] of Object.entries(layer)) {
      setValue(card, f, v);
      // «I don't know» is an answer for a component (declared, nothing placed);
      // an emptied text is a question again
      card.sources[f] = said(v) || f.startsWith("placement.") ? DECLARED : TO_ASK;
    }
  return card;
}

/**
 * The provenance (the ingress's own question) on a file's card: the method is
 * the provenance's (`file` when the file said the same, else `declared`); the
 * program of a photogrammetry is the software unless one was typed or read;
 * a LiDAR not said by its file gets what s3Dgraphy deduces for a LiDAR
 * (`placement_from`: scale and levelling prior, north and origin arbitrary,
 * the file's heading and GNSS) on the components nobody said — a proposal,
 * declared, that the person sees and changes.
 */
export function withProvenance(card: ModelCard, p: Provenance, frameByPoints = false): ModelCard {
  const m = methodOf(p);
  if (card.method !== m.method || (card.sources.method ?? TO_ASK) === TO_ASK) {
    card.method = m.method;
    card.sources.method = DECLARED;
  }
  if (!card.software && m.software) { card.software = { ...m.software }; card.sources.software = DECLARED; }
  if (m.method === "lidar") {
    const [proposed] = placementFrom("lidar", card.file_hints);
    for (const c of COMPONENTS)
      if (!card.placement[c] && (card.sources[`placement.${c}`] ?? TO_ASK) === TO_ASK && proposed[c]) {
        card.placement[c] = { ...proposed[c]! };
        card.sources[`placement.${c}`] = DECLARED;
      }
  }
  if (frameByPoints) {
    // the control points place it: the registration by points says the four
    // components (control), a card's prior would only be overwritten
    card.placement = {};
  }
  return card;
}

/** a file of the lot as the card sees it: its path, its provenance, its frame */
export interface CardItem { path: string; provenance: Provenance; byPoints: boolean }

/** the card a file of the lot will write */
export const cardForAsset = (c: CardChoice, it: CardItem): ModelCard => withProvenance(cardOf(c, it.path), it.provenance, it.byPoints);

/** what the LOT's card shows for a field: the lot's declaration, else what
 *  the files' cards say — one value when they agree, «varies» when not */
export function lotView(c: CardChoice, items: readonly CardItem[], f: string): LotField {
  if (f in c.declared) return { value: c.declared[f] ?? null, source: "declared", varies: false };
  const cards = items.map((it) => cardForAsset(c, it));
  if (!cards.length) return { value: null, source: "ask", varies: false };
  const vals = cards.map((k) => fieldValue(k, f));
  const srcs = cards.map((k) => (k.sources[f] ?? TO_ASK) as LotField["source"]);
  const varies = vals.some((v) => !same(v, vals[0]));
  if (varies) return { value: null, source: srcs.includes("file") ? "file" : srcs[0], varies: true };
  return { value: vals[0], source: srcs.every((x) => x === srcs[0]) ? srcs[0] : "file", varies: false };
}

/** the provenance chosen (the ingress's question) declared on the lot: the
 *  method, and the program as the software when the person did not type one */
export function declareProvenance(c: CardChoice, p: Provenance, path?: string): void {
  const m = methodOf(p);
  const layer = path ? (c.perFile[path] ??= {}) : c.declared;
  layer.method = m.method;
  const typed = layer.software as Software | null | undefined;
  const fromProgram = !typed || Object.values(PROGRAM).includes(String(typed.name ?? ""));
  if (fromProgram) {
    if (m.software) layer.software = m.software;
    else delete layer.software;
  }
}

/** a field typed: on the lot, or on one file */
export function declare(c: CardChoice, f: string, v: unknown, path?: string): void {
  const layer = path ? (c.perFile[path] ??= {}) : c.declared;
  layer[f] = v;
}
/** a declaration taken back: the file's value (or the question) again */
export function undeclare(c: CardChoice, f: string, path?: string): void {
  const layer = path ? c.perFile[path] : c.declared;
  if (layer) delete layer[f];
}

/** the four choices of a component in the dialog: measured by a sensor (a
 *  prior), arbitrary, «I don't know» (not declared). `control` is never a
 *  card's: the control points are the frame «by points» */
export type PlaceChoice = "unknown" | "arbitrary" | `prior:${typeof PRIOR_SENSORS[number]}`;
export const PLACE_CHOICES: readonly PlaceChoice[] = ["unknown", "arbitrary", ...PRIOR_SENSORS.map((s) => `prior:${s}` as PlaceChoice)];
export function placeChoiceOf(s: Said | null | undefined): PlaceChoice | "control" | "prior" {
  if (!s?.origin) return "unknown";
  if (s.origin === "arbitrary") return "arbitrary";
  if (s.origin === "control") return "control";
  return s.sensor ? `prior:${s.sensor}` as PlaceChoice : "prior";
}
export function saidOf(ch: PlaceChoice): Said | null {
  if (ch === "unknown") return null;
  if (ch === "arbitrary") return { origin: "arbitrary" };
  return { origin: "prior", sensor: ch.slice(6) };
}

/** the sensors that make sense for a component (the others stay offered: a
 *  person may know better, the node refuses nothing of these) */
export const SENSORS_FOR: Record<string, readonly string[]> = {
  scale: ["lidar", "measured_distance", "gnss"],
  levelling: ["three_point_level", "imu_gravity", "lidar"],
  orientation: ["compass", "gnss"],
  position: ["gnss"],
};

/** the fields of a file's card still to be asked (s3Dgraphy `to_ask`, word
 *  for word). MICRO-PT133 p.6 · the unit among them: asked when the file does
 *  not say it (a glb always does — metres by norm; obj, ply, stl often not),
 *  and the form has its field (it was left out while it had none) */
export const stillToAsk = (card: ModelCard): string[] => FIELDS.filter((f) => (card.sources[f] ?? TO_ASK) === TO_ASK);

/** a person as the card writes them: a name, an ORCID iD when there is one */
export function person(name: string, orcid: string): Person | null {
  const n = name.trim(), o = orcid.trim().replace(/^https?:\/\/(www\.)?orcid\.org\//i, "");
  if (!n && !o) return null;
  return { ...(n ? { name: n } : {}), ...(o ? { orcid: o } : {}) };
}
export function device(make: string, model: string, serial: string): Device | null {
  const d: Device = {};
  if (make.trim()) d.make = make.trim();
  if (model.trim()) d.model = model.trim();
  if (serial.trim()) d.serial = serial.trim();
  return Object.keys(d).length ? d : null;
}
export function software(name: string, version: string): Software | null {
  if (!name.trim()) return null;
  return { name: name.trim(), ...(version.trim() ? { version: version.trim() } : {}) };
}

/** what a card says, in a short line (the summary, the Log) */
export function cardLine(card: ModelCard, words: { method: (m: string) => string }): string {
  return [card.method ? words.method(card.method) : "", card.made_by?.name ?? card.made_by?.orcid ?? "", card.date ?? "",
    [card.device?.make, card.device?.model].filter(Boolean).join(" "),
    card.software?.name ?? card.app?.name ?? ""].filter(Boolean).join(" · ");
}

// ── the graph ───────────────────────────────────────────────────────────────

/** the store's few verbs the delta needs (DocumentStore's) */
export interface CardStore {
  node(id: string): { id: string; node_type?: string; name?: unknown; data?: Record<string, unknown> | null } | undefined | null;
  edges(): Array<{ source: string; target: string; edge_type: string }>;
  addNode(n: Record<string, unknown>): void;
  addEdge(source: string, target: string, edgeType: string, id: string): void;
  setField(id: string, path: string, value: unknown): void;
  removeEdge(source: string, target: string, edgeType: string): void;
}

/**
 * Apply the delta of a card. New nodes are added; a node already there is
 * left as it is — unless `correct`, then the STEPS of the card (its capture
 * and its process) take the new values field by field, and the edges the
 * card no longer says (a device, a maker, a step, a unit it does not
 * represent any more) are removed: the nodes stay, as provenance. A new
 * placement is a new node (its id carries its origins): the old stays and the
 * new is in force (the latest birth stamp). Returns the ids added.
 */
export function applyCardDelta(st: CardStore, r: ModelCardDelta, o: { correct?: boolean; previous?: ModelCard | null } = {}): string[] {
  if (!r.ok || !r.model_id) return [];
  const added: string[] = [];
  const steps = new Set([r.acquisition_id, r.process_id].filter((x): x is string => !!x));
  for (const n of r.delta.nodes) {
    const have = st.node(n.id);
    if (!have) { st.addNode(n as unknown as Record<string, unknown>); added.push(n.id); continue; }
    if (o.correct && steps.has(n.id)) {
      const old = have.data ?? {};
      for (const [k, v] of Object.entries(n.data ?? {})) {
        if (k === "created_by" || k === "created_at") continue;   // the birth stays the birth
        if (!same(old[k], v)) st.setField(n.id, `data.${k}`, v);
      }
      for (const k of ["software", "tool", "date"]) if (k in old && !(k in (n.data ?? {}))) st.setField(n.id, `data.${k}`, null);
      if (n.name && n.name !== have.name) st.setField(n.id, "name", n.name);
    }
    // the model's resource: where each field of the corrected card came from (s3Dgraphy `field_sources`)
    // (the stamp made the resource before the card: so at the ingress too, not only in a correction)
    // and the unit of the file's coordinates, a property of the file (s3Dgraphy 1.6.0.dev243, node datamodel 1.6.91)
    if (n.id === r.model_id) for (const k of ["field_sources", "unit"]) {
      const was = (have.data ?? {})[k], now = (n.data ?? {})[k];
      if (!same(was, now)) st.setField(n.id, `data.${k}`, now ?? null);
    }
  }
  const edgeKey = (s: string, t: string, ty: string): string => `${s}|${ty}|${t}`;
  const have = new Set(st.edges().map((e) => edgeKey(e.source, e.target, e.edge_type)));
  for (const e of r.delta.edges)
    if (!have.has(edgeKey(e.source, e.target, e.edge_type))) { st.addEdge(e.source, e.target, e.edge_type, e.id); have.add(edgeKey(e.source, e.target, e.edge_type)); }
  if (o.correct) {
    const want = new Set(r.delta.edges.map((e) => edgeKey(e.source, e.target, e.edge_type)));
    const model = r.model_id;
    // the steps that output the model, the devices and makers of the steps, the units
    for (const e of st.edges()) {
      const k = edgeKey(e.source, e.target, e.edge_type);
      if (want.has(k)) continue;
      const stepOfCard = e.source.length > 0 && (st.node(e.source)?.node_type === "dtc_acquisition" || st.node(e.source)?.node_type === "dtc_process");
      const drop =
        (e.edge_type === "dtc_had_output" && e.target === model && stepOfCard)
        || ((e.edge_type === "dtc_happened_on_device" || e.edge_type === "has_author" || e.edge_type === "dtc_had_input") && steps.has(e.source))
        || (e.edge_type === "has_author" && e.source === model)
        || (e.edge_type === "has_linked_resource" && e.target === model && isUnitHolder(st.node(e.source)?.node_type));
      if (drop) st.removeEdge(e.source, e.target, e.edge_type);
    }
  }
  return added;
}

/** a node that represents a model directly (not a document nor an RM) */
const isUnitHolder = (nt: string | undefined): boolean =>
  !!nt && nt !== "document" && !nt.startsWith("representation_model") && nt !== "gcp_set";

/** the card of a model as the Inspector shows it (s3Dgraphy `model_card_of`) */
export const cardInGraph = (g: CardGraph, modelId: string): ModelCard | null => modelCardOf(g, modelId);

/** may a correction write a placement? Only when the one in force is a card's
 *  own (identity, no CRS, no control set) or there is none: a model placed in
 *  the Space or by points is placed again THERE, never by a card (a card's
 *  transform is the file's own frame) */
export function placementEditable(g: CardGraph, transformInForce: string | null): boolean {
  if (!transformInForce) return true;
  const n = g.nodes.find((x) => x.id === transformInForce && !x.removed);
  if (!n) return true;
  if (g.edges.some((e) => e.edge_type === "has_gcp_set" && e.source === transformInForce)) return false;
  const d = n.data ?? {};
  const R = d.rotation as number[][] | undefined, t = d.translation as number[] | undefined;
  const identity = Array.isArray(R) && R.every((row, i) => row.every((v, j) => Number(v) === (i === j ? 1 : 0)))
    && Array.isArray(t) && t.every((v) => Number(v) === 0) && Number(d.scale ?? 1) === 1 && !d.crs;
  return identity;
}

/** the graph a card is checked against. A correction that SAYS a placement (it changed, and may) is given the
 *  whole graph, the model with it: if it measures nothing and the placement in force measures something,
 *  s3Dgraphy's card WITHDRAWS that one (1.6.0.dev243). A card that says nothing of the placement — the ingress,
 *  a correction of other fields, a placement made elsewhere — is given the graph without the model (as
 *  StratiField's import), so its silence («I don't know») never withdraws anything. */
export function cardGraph(g: CardGraph, modelId: string, saysPlacement: boolean): CardGraph {
  return saysPlacement ? g : { nodes: g.nodes.filter((n) => n.id !== modelId), edges: g.edges };
}

/** does a correction say the placement? It changed against the card read back, and it may be written */
export const correctionSaysPlacement = (read: ModelCard, typed: ModelCard, placementMay: boolean): boolean =>
  placementMay && !same(read.placement, typed.placement);

/** the card of a correction: what changed against the card read back — the
 *  placement only when it changed (and may), every other field as typed */
export function correctionCard(read: ModelCard, typed: ModelCard, placementMay: boolean): ModelCard {
  const out: ModelCard = JSON.parse(JSON.stringify(typed)) as ModelCard;
  if (!placementMay || same(read.placement, typed.placement)) out.placement = {};
  return out;
}

export { COMPONENTS, FIELDS, FROM_FILE, PRIOR_SENSORS, TO_ASK, DECLARED };
