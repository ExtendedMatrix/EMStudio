/**
 * STUDIO · the outliner BY EPOCH — the shape of the list, as data.
 *
 * The desk's outliner (`drawUnits`, scrivania v5) reads a stratigraphic record
 * the way an archaeologist does: epoch by epoch, newest on top, each unit under
 * the epoch it was born in, and the units a container holds indented beneath it.
 * This module computes that shape and nothing else — `nodelist.ts` draws it.
 *
 * Pure, so it is checkable in node without a DOM (`check-outline.mjs`).
 *
 * Two readings are ASSERTIONS of the graph, never inferences:
 *  · the nesting of epochs is `has_sub_epoch` (the importer's assertion,
 *    `unified_xlsx_importer.py`), never "this span sits inside that one";
 *  · a unit's epoch is its `has_first_epoch` target; a dated EVENT (SE) stands
 *    in the epoch of its date, as in the Matrix (`doc-dating.eventEpochs`).
 * The dates only ORDER siblings (newest first, like the lanes: invariant 4).
 */
import type { EmDocument, EmNode } from "./types";
import { eventEpochs } from "./doc-dating";

export interface OutlineUnit {
  node: EmNode;
  /** depth under its container: 0 = a root of its epoch, 1 = a member, … */
  depth: number;
}

export interface OutlineEpoch {
  node: EmNode;
  /** 0 = top-level epoch, 1 = sub-epoch, … */
  depth: number;
  start: number | null;
  end: number | null;
  units: OutlineUnit[];
}

export interface Outline {
  epochs: OutlineEpoch[];
  /** stratigraphic units with no `has_first_epoch`, events with no date either */
  unplaced: OutlineUnit[];
}

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export const epochStart = (n: EmNode): number | null =>
  num((n.data as Record<string, unknown> | undefined)?.start_time);
export const epochEnd = (n: EmNode): number | null =>
  num((n.data as Record<string, unknown> | undefined)?.end_time);

/** MICRO-RITOCCHI-CHIARI p.8 (E.D., 14 Nov 2026) · ONE order for every list of
 *  epochs — the Matrix's, top to bottom: the newest first, at every level (a
 *  mother's phases too), an undated one last, then by name. The Outliner, the
 *  Inspector, the 3D's menu, the M menu, the table's selects all read it. */
const NAME_ORDER = new Intl.Collator(undefined, { numeric: true });
export function epochNewestFirst(a: { start: number | null; name: string }, b: { start: number | null; name: string }): number {
  return (b.start ?? -Infinity) - (a.start ?? -Infinity)
    || a.name.localeCompare(b.name, undefined, { numeric: true });
}
/** the epochs of a document in that order, each mother followed by its phases */
export function epochsInTreeOrder(doc: EmDocument, nodes: EmNode[]): Array<{ node: EmNode; depth: number }> {
  const isEp = (n: EmNode | undefined) => n?.node_type === "EpochNode" || n?.node_type === "epoch";
  const byId = new Map(nodes.filter(isEp).map((n) => [n.id, n]));
  const kids = new Map<string, string[]>();
  const hasParent = new Set<string>();
  for (const e of doc.graph.edges ?? [])
    if (e.edge_type === "has_sub_epoch" && byId.has(e.source) && byId.has(e.target)) {
      (kids.get(e.source) ?? kids.set(e.source, []).get(e.source)!).push(e.target);
      hasParent.add(e.target);
    }
  const key = (n: EmNode) => ({ start: epochStart(n), name: String(n.name || n.id) });
  const sort = (ns: EmNode[]) => ns.sort((a, b) => epochNewestFirst(key(a), key(b)));
  const out: Array<{ node: EmNode; depth: number }> = [];
  const seen = new Set<string>();
  const rec = (n: EmNode, depth: number) => {
    if (seen.has(n.id)) return;
    seen.add(n.id);
    out.push({ node: n, depth });
    for (const c of sort((kids.get(n.id) ?? []).map((k) => byId.get(k)!))) rec(c, depth + 1);
  };
  for (const n of sort([...byId.values()].filter((n) => !hasParent.has(n.id)))) rec(n, 0);
  for (const n of byId.values()) rec(n, 0);   // a cycle of phases: still listed
  return out;
}

/** "1100–1350", "?–1350", or "" when neither bound is known. */
export function epochSpan(n: EmNode): string {
  const s = epochStart(n);
  const e = epochEnd(n);
  if (s == null && e == null) return "";
  return `${s ?? "?"}–${e ?? "?"}`;
}

/**
 * Build the outline.
 *
 * @param nodes the LIVE nodes (the caller filters tombstones, like every view)
 * @param isUnit which node types count as units (stratigraphic, from the
 *   datamodel — injected so this module does not import the rules)
 * @param match an optional filter: a unit that fails it is left out, and a
 *   container is kept when any of its members passes (so the match stays in
 *   context). Epochs with nothing left are dropped while filtering.
 */
export function buildOutline(
  doc: EmDocument,
  nodes: EmNode[],
  isUnit: (nodeType: string | undefined) => boolean,
  match?: (n: EmNode) => boolean,
): Outline {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edges = doc.graph.edges ?? [];
  const firstEpoch = new Map<string, string>();
  const subOf = new Map<string, string>();       // sub-epoch → parent epoch
  const children = new Map<string, string[]>();  // epoch → sub-epochs
  const partOf = new Map<string, string>();      // member → container (first)
  const members = new Map<string, string[]>();   // container → members
  for (const e of edges) {
    if (!byId.has(e.source) || !byId.has(e.target)) continue;
    if (e.edge_type === "has_first_epoch" && !firstEpoch.has(e.source))
      firstEpoch.set(e.source, e.target);
    else if (e.edge_type === "has_sub_epoch") {
      subOf.set(e.target, e.source);
      children.set(e.source, [...(children.get(e.source) ?? []), e.target]);
    } else if (e.edge_type === "is_part_of" && !partOf.has(e.source)) {
      partOf.set(e.source, e.target);
      members.set(e.target, [...(members.get(e.target) ?? []), e.source]);
    }
  }

  for (const [id, e] of eventEpochs(doc)) if (byId.has(id) && byId.has(e.epoch)) firstEpoch.set(id, e.epoch);

  const units = nodes.filter((n) => isUnit(n.node_type));
  const unitIds = new Set(units.map((u) => u.id));
  // MICRO-PF1 · one collator, not one per comparison (localeCompare with
  // options builds it each time: 145 ms of the Basilica's opening)
  const byName = (a: EmNode, b: EmNode): number =>
    NAME_ORDER.compare(String(a.name || a.id), String(b.name || b.id));
  const newestFirst = (a: EmNode, b: EmNode): number =>
    (epochStart(b) ?? -Infinity) - (epochStart(a) ?? -Infinity) || byName(a, b);

  // a unit passes when it matches, or when one of its (recursive) members does
  const passes = new Map<string, boolean>();
  const passOf = (id: string, seen = new Set<string>()): boolean => {
    if (!match) return true;
    const known = passes.get(id);
    if (known !== undefined) return known;
    if (seen.has(id)) return false;
    seen.add(id);
    const n = byId.get(id)!;
    const r = match(n) ||
      (members.get(id) ?? []).some((m) => unitIds.has(m) && passOf(m, seen));
    passes.set(id, r);
    return r;
  };

  /** the units of ONE epoch, containers first with their members indented */
  const unitsOf = (inEpoch: (u: EmNode) => boolean): OutlineUnit[] => {
    const here = units.filter(inEpoch);
    const hereIds = new Set(here.map((u) => u.id));
    const out: OutlineUnit[] = [];
    const placed = new Set<string>();
    const walk = (u: EmNode, depth: number): void => {
      if (placed.has(u.id) || !passOf(u.id)) return;
      placed.add(u.id);
      out.push({ node: u, depth });
      const ms = (members.get(u.id) ?? [])
        .map((m) => byId.get(m)!)
        .filter((m) => hereIds.has(m.id))
        .sort(byName);
      for (const m of ms) walk(m, depth + 1);
    };
    // roots: a unit whose container is not in this same epoch
    for (const u of here.filter((u) => !hereIds.has(partOf.get(u.id) ?? "")).sort(byName))
      walk(u, 0);
    return out;
  };

  const epochs: OutlineEpoch[] = [];
  const isEpoch = (n: EmNode): boolean => n.node_type === "EpochNode";
  const visit = (ep: EmNode, depth: number, seen: Set<string>): void => {
    if (seen.has(ep.id)) return;
    seen.add(ep.id);
    epochs.push({
      node: ep, depth, start: epochStart(ep), end: epochEnd(ep),
      units: unitsOf((u) => firstEpoch.get(u.id) === ep.id),
    });
    const subs = (children.get(ep.id) ?? []).map((c) => byId.get(c)!)
      .filter(Boolean).sort(newestFirst);
    for (const s of subs) visit(s, depth + 1, seen);
  };
  const seen = new Set<string>();
  for (const ep of nodes.filter((n) => isEpoch(n) && !subOf.has(n.id)).sort(newestFirst))
    visit(ep, 0, seen);

  const unplaced = unitsOf((u) => !firstEpoch.has(u.id) ||
                                  !byId.has(firstEpoch.get(u.id)!));

  // while filtering, an epoch with nothing left says nothing — unless one of its
  // sub-epochs still has something, in which case it stays as their heading
  if (match) {
    const keep = new Set<string>();
    for (let i = epochs.length - 1; i >= 0; i--) {
      const e = epochs[i];
      const kidKept = (children.get(e.node.id) ?? []).some((c) => keep.has(c));
      if (e.units.length || kidKept) keep.add(e.node.id);
    }
    return { epochs: epochs.filter((e) => keep.has(e.node.id)), unplaced };
  }
  return { epochs, unplaced };
}
