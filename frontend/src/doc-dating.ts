// MICRO-BADGE-PD-CRONOLOGIA · the dating of a document, read once for the
// Inspector's «Dating of the document», the warnings and the checks — the same
// reading em-core makes to choose a document's lane (`layout.rs`, `dated_doc`):
//
//   · its YEAR is `absolute_time_start`: the property (`has_property`, the form
//     s3Dgraphy's GraphML importer gives it), else the node's own
//     `data.absolute_time_start` (the copy the importer keeps beside it);
//   · its EPOCH is the narrowest epoch (or phase) whose bounds hold that year,
//     else its `has_first_epoch`.
//
// Pure: a document in, no store (runs in node).
import type { EmDocument, EmNode } from "./types";
import { isRemoved } from "./crdt";

// a tombstone (CRDT) is not there
const gone = (x: unknown): boolean => !x || isRemoved(x as Parameters<typeof isRemoved>[0]);

const num = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const n = Number(String(v).trim());
  return Number.isFinite(n) ? n : null;
};

const isStart = (p: EmNode | undefined): boolean =>
  !!p && p.node_type === "property" && (p.name === "absolute_time_start"
    || ((p.data ?? {}) as Record<string, unknown>).property_type === "absolute_time_start");

/** the value of a property: `data.value`, as `paradata-chain.propertyValue` — the
 *  description may be the reason of the value (s3Dgraphy MICRO-LOS1) */
const valueOf = (p: EmNode): string => {
  const v = String(((p.data ?? {}) as Record<string, unknown>).value ?? "").trim();
  return v || String(p.description ?? "").trim();
};

export interface DocumentDating {
  /** the `absolute_time_start` property, if any */
  property: string | null;
  /** its value, and the node's own field */
  propertyValue: string;
  dataValue: string;
  /** the year (property, else data), null when none or not a number */
  year: number | null;
  /** `has_first_epoch` */
  declaredEpoch: string | null;
  /** the narrowest epoch whose bounds hold the year */
  yearEpoch: string | null;
  /** where the document stands: `yearEpoch`, else `declaredEpoch` */
  epoch: string | null;
}

export interface EpochBounds { id: string; lo: number; hi: number }

export function epochBounds(doc: EmDocument): EpochBounds[] {
  const out: EpochBounds[] = [];
  for (const n of doc.graph.nodes) {
    if (n.node_type !== "EpochNode" && n.node_type !== "epoch") continue;
    const d = (n.data ?? {}) as Record<string, unknown>;
    const a = num(d.start_time), b = num(d.end_time);
    if (a == null || b == null) continue;
    out.push({ id: n.id, lo: Math.min(a, b), hi: Math.max(a, b) });
  }
  return out;
}

/** the narrowest epoch (or phase) holding `year` */
export function epochHolding(bounds: EpochBounds[], year: number): EpochBounds | null {
  let best: EpochBounds | null = null;
  for (const b of bounds)
    if (year >= b.lo && year <= b.hi && (!best || b.hi - b.lo < best.hi - best.lo)) best = b;
  return best;
}

export function documentDating(doc: EmDocument, docId: string, bounds = epochBounds(doc)): DocumentDating {
  const byId = new Map(doc.graph.nodes.map((n) => [n.id, n]));
  let property: string | null = null;
  let declaredEpoch: string | null = null;
  for (const e of doc.graph.edges) {
    if (e.source !== docId || gone(e) || gone(byId.get(e.target))) continue;
    if (e.edge_type === "has_property" && !property && isStart(byId.get(e.target))) property = e.target;
    if (e.edge_type === "has_first_epoch" && !declaredEpoch && byId.has(e.target)) declaredEpoch = e.target;
  }
  const propertyValue = property ? valueOf(byId.get(property)!) : "";
  const dv = ((byId.get(docId)?.data ?? {}) as Record<string, unknown>).absolute_time_start;
  const dataValue = dv == null ? "" : String(dv).trim();
  const year = num(propertyValue) ?? num(dataValue);
  const yearEpoch = year != null ? epochHolding(bounds, year)?.id ?? null : null;
  return { property, propertyValue, dataValue, year, declaredEpoch, yearEpoch, epoch: yearEpoch ?? declaredEpoch };
}

// MICRO-PF1 · `topEpochOf` walked every edge at every call; the Issues pass
// calls it per node (the Basilica: 11 626 edges × thousands of calls). The map
// lives for ONE synchronous pass: it is dropped at the next microtask, so an
// edit made after it can never read a stale one.
let parentsOf: { edges: unknown; parent: Map<string, string> } | null = null;
function subEpochParents(doc: EmDocument): Map<string, string> {
  if (parentsOf && parentsOf.edges === doc.graph.edges) return parentsOf.parent;
  const parent = new Map<string, string>();
  for (const e of doc.graph.edges) if (e.edge_type === "has_sub_epoch") parent.set(e.target, e.source);
  parentsOf = { edges: doc.graph.edges, parent };
  queueMicrotask(() => { parentsOf = null; });
  return parent;
}

/** the top-level epoch of an epoch or phase (`has_sub_epoch` upwards) */
export function topEpochOf(doc: EmDocument, id: string): string {
  const parent = subEpochParents(doc);
  let cur = id;
  const seen = new Set<string>();
  while (parent.has(cur) && !seen.has(cur)) { seen.add(cur); cur = parent.get(cur)!; }
  return cur;
}

// ── MICRO-AUTORI-LAYOUT · the epoch of ANY entity with a date of its own ──────
// E.D., 11 Oct 2026: «il master sta nell'epoca della sua data». The same rule as
// em-core (`layout.rs`, the lanes) and s3Dgraphy (`spatiotemporal.entity_epoch`,
// the instances' badge): its year is `absolute_time_start` (the property, else
// the node's own field), else `absolute_time_end` the same way; its epoch the
// narrowest holding that year, else `has_first_epoch`, else — a date outside
// every epoch — the nearest one.

/** a written year: a number, or the leading year of a date («2021-09-28») */
export function yearOf(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (v == null) return null;
  const m = /^\s*(-?\d+(?:\.\d+)?)/.exec(String(v));
  return m ? Number(m[1]) : null;
}

export interface EntityEpoch {
  year: number | null;
  /** which date gave the year */
  quale: "absolute_time_start" | "absolute_time_end" | null;
  epoch: string | null;
  /** how the epoch was found */
  rule: "date" | "declared" | "nearest" | null;
}

export function entityEpoch(doc: EmDocument, id: string, bounds = epochBounds(doc),
                            byId: Map<string, EmNode> = new Map(doc.graph.nodes.map((n) => [n.id, n]))): EntityEpoch {
  const node = byId.get(id);
  const none: EntityEpoch = { year: null, quale: null, epoch: null, rule: null };
  if (!node || node.node_type === "EpochNode" || node.node_type === "epoch") return none;
  const props: Record<string, number | null> = { absolute_time_start: null, absolute_time_end: null };
  let declared: string | null = null;
  for (const e of doc.graph.edges) {
    if (e.source !== id || gone(e)) continue;
    if (e.edge_type === "has_first_epoch" && !declared && byId.has(e.target)) declared = e.target;
    if (e.edge_type !== "has_property") continue;
    const p = byId.get(e.target);
    if (!p || gone(p) || p.node_type !== "property") continue;
    const pd = (p.data ?? {}) as Record<string, unknown>;
    for (const q of ["absolute_time_start", "absolute_time_end"] as const) {
      if (props[q] != null || (p.name !== q && pd.property_type !== q)) continue;
      props[q] = yearOf(pd.value) ?? yearOf(p.description);
    }
  }
  const own = (node.data ?? {}) as Record<string, unknown>;
  let year: number | null = null;
  let quale: EntityEpoch["quale"] = null;
  for (const q of ["absolute_time_start", "absolute_time_end"] as const) {
    const y = props[q] ?? yearOf(own[q]);
    if (y != null) { year = y; quale = q; break; }
  }
  if (year != null) {
    const holding = epochHolding(bounds, year);
    if (holding) return { year, quale, epoch: holding.id, rule: "date" };
  }
  if (declared) return { year, quale, epoch: declared, rule: "declared" };
  if (year != null && bounds.length) {
    const dist = (b: EpochBounds): number => Math.min(Math.abs(year! - b.lo), Math.abs(year! - b.hi));
    const near = [...bounds].sort((a, b) => dist(a) - dist(b) || (a.hi - a.lo) - (b.hi - b.lo))[0];
    return { year, quale, epoch: near.id, rule: "nearest" };
  }
  return { year, quale, epoch: null, rule: null };
}

/** MICRO-PT148 p.2 · the epoch each stratigraphic EVENT (SE) stands in, by the
 *  rule above (`spatiotemporal.entity_epoch`): an SE has no life, so no epochs of
 *  a unit (`unit_life`), but its date says where it is: the lane the Matrix
 *  draws it in. An SE with neither a date nor an epoch is not here. */
export function eventEpochs(doc: EmDocument): Map<string, EntityEpoch & { epoch: string }> {
  const out = new Map<string, EntityEpoch & { epoch: string }>();
  const events = doc.graph.nodes.filter((n) => n.node_type === "SE" && !gone(n));
  if (!events.length) return out;
  const bounds = epochBounds(doc);
  const byId = new Map(doc.graph.nodes.map((n) => [n.id, n]));
  for (const n of events) {
    const e = entityEpoch(doc, n.id, bounds, byId);
    if (e.epoch) out.set(n.id, { ...e, epoch: e.epoch });
  }
  return out;
}
