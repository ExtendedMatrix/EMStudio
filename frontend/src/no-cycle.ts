// MICRO-PT124 · NO CYCLE IN TIME FROM A GESTURE — the one guardian.
//
// E.D., 26 Dec 2026: «L'utente può creare relazioni cicliche temporali (non
// dovrebbe poterlo fare)?». This module answers, for a relation (or several
// together) about to be written, whether it would close a cycle in time and by
// which road. It is pure: no DOM, no store; `model.ts` asks it before every
// `addEdge` (the last line), `main.ts` asks it before a gesture writes (to
// explain, to show the road, to offer the inversion, to grey a target while the
// connector is in the hand).
//
// WHICH RELATIONS COUNT — read off the vendored connections datamodel, never a
// list written here (invariant 1), with the same rule as s3Dgraphy's
// `ConnectionsDatamodel.ordering_edges()` / `same_time_edges()`:
//   · an ORDER is an edge whose entry `implies: {edge: "is_after",
//     source_is_more_recent}` — is_after, cuts, overlies, fills, abuts — and
//     their reverses (is_before, is_cut_by, is_overlain_by, is_filled_by,
//     is_abutted_by), read the other way round, and the older spellings;
//   · a CONTEMPORANEITY is `has_same_time` and every edge that `implies:
//     {edge: "has_same_time"}` (bonded_to, equals and their other names).
// Everything else (membership, epochs, paradata) orders nothing in time.
// Edges that touch an epoch are left out, as `issues.orderContradictions`
// leaves them out (an epoch is a lane, invariant 4).
//
// WHAT IS A CYCLE — a closed road with at least one order on it: A after B
// after … after A; or A contemporary with B while A comes after … after B; or a
// unit with itself. A relation is refused when it would CLOSE such a road. On a
// graph that already holds one (a file, an import, a room, work done offline:
// MICRO §4) the knot is left alone: a relation between two units already tied
// in the same contradictory knot creates nothing new and passes [scelta].

import connections from "./assets/s3Dgraphy_connections_datamodel.json";

/** What an edge type says in time. */
export type RelationKind =
  | { kind: "order"; sourceNewer: boolean }
  | { kind: "same" };

type EdgeDef = {
  name?: string;
  reverse?: { name?: string } | null;
  implies?: { edge?: string; source_is_more_recent?: boolean } | null;
  spelling_of?: string;
};

/** name → what it says in time, for every name the datamodel expands
 *  (canonical, reverse, older spelling) — s3Dgraphy's `_expanded_edges`
 *  reading of `implies`. */
const KINDS: ReadonlyMap<string, RelationKind> = (() => {
  const out = new Map<string, RelationKind>();
  const defs = (connections as { edge_types: Record<string, EdgeDef> }).edge_types;
  const readOne = (name: string, def: EdgeDef): void => {
    const imp = def.implies;
    if (!imp) return;
    if (imp.edge === "is_after") {
      const newer = imp.source_is_more_recent !== false;
      out.set(name, { kind: "order", sourceNewer: newer });
      const rev = def.reverse?.name;
      if (rev) out.set(rev, { kind: "order", sourceNewer: !newer });
    } else if (imp.edge === "has_same_time") {
      out.set(name, { kind: "same" });
      const rev = def.reverse?.name;
      if (rev) out.set(rev, { kind: "same" });
    }
  };
  for (const [name, def] of Object.entries(defs)) if (!def.spelling_of) readOne(name, def);
  // an older spelling is the same relation under another name
  for (const [name, def] of Object.entries(defs)) {
    if (!def.spelling_of) continue;
    const canon = out.get(def.spelling_of);
    if (def.implies) readOne(name, def);
    else if (canon) out.set(name, canon);
  }
  // `has_same_time` is the contemporaneity itself (the edge the others imply)
  if (defs.has_same_time) out.set("has_same_time", { kind: "same" });
  return out;
})();

/** What `edgeType` says in time: an order (which end is newer), a
 *  contemporaneity, or nothing (null). */
export function relationKind(edgeType: string | undefined | null): RelationKind | null {
  return edgeType ? KINDS.get(edgeType) ?? null : null;
}

/** The names that order in time, with «the source is newer» — the twin of
 *  s3Dgraphy `ordering_edges()` (checked by check-no-cycle). */
export function orderingEdges(): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const [n, k] of KINDS) if (k.kind === "order") out[n] = k.sourceNewer;
  return out;
}

/** The names that say «contemporary»: `has_same_time` plus s3Dgraphy's
 *  `same_time_edges()`. */
export function sameTimeEdges(): string[] {
  return [...KINDS].filter(([, k]) => k.kind === "same").map(([n]) => n).sort();
}

/** Does this edge type matter to the guardian at all? */
export function isTimeRelation(edgeType: string | undefined | null): boolean {
  return relationKind(edgeType) !== null;
}

// ── the index of a graph ────────────────────────────────────────────────────

export interface RelEdge { id?: string; source: string; target: string; edge_type?: string;
                           attributes?: unknown }
export interface RelNode { id: string; node_type?: string; data?: unknown }

/** One step of a road: `from` comes after `to` (an order), or the two are
 *  contemporary (`same`); `edge` is the relation that says so, as written. */
export interface Step {
  from: string;
  to: string;
  rel: "after" | "same";
  edge: { id?: string; source: string; target: string; edge_type: string };
}

/**
 * The graph read as time: units, «newer → older» arrows, contemporaneities.
 * Built once per state of the document (`rev`), extended in place when the
 * guardian lets a relation through (the store's batch adds many, MICRO §5).
 */
export class CycleIndex {
  /** the state of the document this index reflects (the store's `rev`) */
  rev = -1;
  readonly idx = new Map<string, number>();
  readonly ids: string[] = [];
  /** newer → older, with the edge that says it */
  readonly out: Array<Array<[number, Step["edge"]]>> = [];
  /** older ← newer */
  readonly inn: Array<Array<[number, Step["edge"]]>> = [];
  /** contemporaries, both ways */
  readonly same: Array<Array<[number, Step["edge"]]>> = [];
  private comp: Int32Array | null = null;
  private knotted: Uint8Array | null = null;
  private epochs = new Set<string>();

  constructor(nodes: readonly RelNode[], edges: readonly RelEdge[]) {
    for (const n of nodes) {
      if (n.node_type === "EpochNode") { this.epochs.add(n.id); continue; }
      this.slot(n.id);
    }
    for (const e of edges) this.add(e);
  }

  private slot(id: string): number {
    let i = this.idx.get(id);
    if (i === undefined) {
      i = this.ids.length;
      this.idx.set(id, i);
      this.ids.push(id);
      this.out.push([]); this.inn.push([]); this.same.push([]);
      this.comp = null;
    }
    return i;
  }

  /** Read one edge into the index (nothing when it says nothing in time). */
  add(e: RelEdge): void {
    if (((e.attributes ?? {}) as Record<string, unknown>).removed) return;
    const k = relationKind(e.edge_type);
    if (!k || e.source === e.target) return;
    if (this.epochs.has(e.source) || this.epochs.has(e.target)) return;
    const a = this.slot(e.source), b = this.slot(e.target);
    const ref = { ...(e.id ? { id: e.id } : {}), source: e.source, target: e.target, edge_type: String(e.edge_type) };
    if (k.kind === "same") { this.same[a].push([b, ref]); this.same[b].push([a, ref]); }
    else {
      const [n, o] = k.sourceNewer ? [a, b] : [b, a];
      this.out[n].push([o, ref]); this.inn[o].push([n, ref]);
    }
    this.comp = null;
  }

  isEpoch(id: string): boolean { return this.epochs.has(id); }

  /** Strongly connected components of «after ∪ contemporary», and which of
   *  them hold an order inside (a knot already in the data). Lazy. */
  private components(): { comp: Int32Array; knotted: Uint8Array } {
    if (this.comp && this.knotted) return { comp: this.comp, knotted: this.knotted };
    const n = this.ids.length;
    const succ = (v: number): number[] => [...this.out[v].map(([w]) => w), ...this.same[v].map(([w]) => w)];
    const index = new Int32Array(n).fill(-1), low = new Int32Array(n), onStack = new Uint8Array(n);
    const comp = new Int32Array(n).fill(-1);
    const stack: number[] = [];
    let next = 0, nc = 0;
    for (let root = 0; root < n; root++) {
      if (index[root] !== -1) continue;
      const work: Array<[number, number, number[]]> = [[root, 0, succ(root)]];
      index[root] = low[root] = next++; stack.push(root); onStack[root] = 1;
      while (work.length) {
        const top = work[work.length - 1];
        const [v, i, s] = top;
        if (i < s.length) {
          top[1]++;
          const w = s[i];
          if (index[w] === -1) {
            index[w] = low[w] = next++; stack.push(w); onStack[w] = 1;
            work.push([w, 0, succ(w)]);
          } else if (onStack[w]) low[v] = Math.min(low[v], index[w]);
        } else {
          work.pop();
          if (work.length) { const p = work[work.length - 1][0]; low[p] = Math.min(low[p], low[v]); }
          if (low[v] === index[v]) {
            let w: number;
            do { w = stack.pop()!; onStack[w] = 0; comp[w] = nc; } while (w !== v);
            nc++;
          }
        }
      }
    }
    const knotted = new Uint8Array(nc);
    for (let v = 0; v < n; v++) for (const [w] of this.out[v]) if (comp[v] === comp[w]) knotted[comp[v]] = 1;
    this.comp = comp; this.knotted = knotted;
    return { comp, knotted };
  }

  /** Are `a` and `b` already tied in the same contradictory knot? */
  sameKnot(a: string, b: string): boolean {
    const ia = this.idx.get(a), ib = this.idx.get(b);
    if (ia === undefined || ib === undefined) return false;
    const { comp, knotted } = this.components();
    return comp[ia] === comp[ib] && knotted[comp[ia]] === 1;
  }

  /** How many contradictory knots the data holds (for the log, §4). */
  knots(): number {
    const { knotted } = this.components();
    let k = 0;
    for (const x of knotted) k += x;
    return k;
  }
}

/** Extra relations of the same check (a gesture that writes several at once),
 *  laid over the index without touching it. */
interface Overlay { out: Map<number, Array<[number, Step["edge"]]>>; same: Map<number, Array<[number, Step["edge"]]>>;
                    extraIds: Map<string, number>; extraNames: string[] }

/**
 * A road from `from` to `to` going forward in «after» (newer → older) and
 * across contemporaries; `needOrder`: the road must hold at least one order.
 * Breadth-first on (unit, «an order seen yet»), so the road found is short.
 */
function road(ix: CycleIndex, ov: Overlay | null, from: number, to: number, needOrder: boolean): Step[] | null {
  const n = ix.ids.length + (ov ? ov.extraNames.length : 0);
  const seen = new Uint8Array(n * 2);
  const prev = new Int32Array(n * 2).fill(-1);
  const prevEdge: Array<Step | null> = new Array(n * 2).fill(null);
  const name = (i: number): string => i < ix.ids.length ? ix.ids[i] : ov!.extraNames[i - ix.ids.length];
  const q: number[] = [from * 2];
  seen[from * 2] = 1;
  for (let qi = 0; qi < q.length; qi++) {
    const st = q[qi];
    const v = st >> 1, bit = st & 1;
    if (v === to && (bit === 1 || !needOrder) && qi > 0) {
      const steps: Step[] = [];
      for (let x = st; prev[x] >= 0; x = prev[x]) steps.push(prevEdge[x]!);
      return steps.reverse();
    }
    const visit = (w: number, nb: number, step: Step): void => {
      const s2 = w * 2 + nb;
      if (seen[s2]) return;
      seen[s2] = 1; prev[s2] = st; prevEdge[s2] = step; q.push(s2);
    };
    const outs = [...(v < ix.ids.length ? ix.out[v] : []), ...(ov?.out.get(v) ?? [])];
    for (const [w, e] of outs) visit(w, 1, { from: name(v), to: name(w), rel: "after", edge: e });
    const sames = [...(v < ix.ids.length ? ix.same[v] : []), ...(ov?.same.get(v) ?? [])];
    for (const [w, e] of sames) visit(w, bit, { from: name(v), to: name(w), rel: "same", edge: e });
  }
  return null;
}

/** A relation the guardian refuses, and why. */
export interface CycleRefusal {
  /** the relation asked */
  edge: { source: string; target: string; edge_type: string };
  /** `self`: a unit with itself; `order`: «newer after older» while older
   *  already comes after newer; `same`: «contemporary» while one already
   *  comes after the other */
  kind: "self" | "order" | "same";
  /** order: the unit the relation makes newer / older; same: the two ends,
   *  `newer` being the one the road says is after */
  newer: string;
  older: string;
  /** the road already in the graph (and in the relations of the same gesture
   *  before this one): `older` … `newer` for an order, `newer` … `older` for a
   *  contemporaneity. Empty for `self`. */
  road: Step[];
  /** the one relation that contradicts, when the road is a single order —
   *  the one the gesture may turn around (MICRO §3) */
  direct: Step["edge"] | null;
}

/**
 * Would these relations, written together in this order, close a cycle in
 * time? The first refusal, or null. Relations that say nothing in time pass.
 */
export function checkRelations(ix: CycleIndex, rels: ReadonlyArray<{ source: string; target: string; edge_type: string }>): CycleRefusal | null {
  const ov: Overlay = { out: new Map(), same: new Map(), extraIds: new Map(), extraNames: [] };
  const ovEdges = new Set<Step["edge"]>();
  const at = (id: string): number => {
    const i = ix.idx.get(id);
    if (i !== undefined) return i;
    let j = ov.extraIds.get(id);
    if (j === undefined) { j = ix.ids.length + ov.extraNames.length; ov.extraIds.set(id, j); ov.extraNames.push(id); }
    return j;
  };
  const push = (m: Map<number, Array<[number, Step["edge"]]>>, k: number, v: [number, Step["edge"]]): void => {
    const l = m.get(k); if (l) l.push(v); else m.set(k, [v]);
  };
  for (const r of rels) {
    const k = relationKind(r.edge_type);
    if (!k) continue;
    if (ix.isEpoch(r.source) || ix.isEpoch(r.target)) continue;
    const ref = { source: r.source, target: r.target, edge_type: r.edge_type };
    if (r.source === r.target)
      return { edge: ref, kind: "self", newer: r.source, older: r.source, road: [], direct: null };
    const a = at(r.source), b = at(r.target);
    const usesOverlay = (steps: Step[]): boolean => steps.some((s) => ovEdges.has(s.edge));
    if (k.kind === "order") {
      const [n, o] = k.sourceNewer ? [a, b] : [b, a];
      const back = road(ix, ov, o, n, false);
      if (back && (usesOverlay(back) || !ix.sameKnot(r.source, r.target))) {
        const direct = back.length === 1 && back[0].rel === "after" ? back[0].edge : null;
        return { edge: ref, kind: "order", newer: k.sourceNewer ? r.source : r.target,
                 older: k.sourceNewer ? r.target : r.source, road: back, direct };
      }
      push(ov.out, n, [o, ref]); ovEdges.add(ref);
    } else {
      const ab = road(ix, ov, a, b, true);
      const ba = ab ? null : road(ix, ov, b, a, true);
      const back = ab ?? ba;
      if (back && (usesOverlay(back) || !ix.sameKnot(r.source, r.target))) {
        const [n, o] = ab ? [r.source, r.target] : [r.target, r.source];
        return { edge: ref, kind: "same", newer: n, older: o, road: back, direct: null };
      }
      push(ov.same, a, [b, ref]); push(ov.same, b, [a, ref]); ovEdges.add(ref);
    }
  }
  return null;
}

/**
 * MICRO-PT133 p.9 (E.D.'s proposal, 27 Dec 2026) · a relation in time between
 * two units ALREADY tied in the same contradictory knot is written (§4: it
 * creates nothing new) — and said: «these two units are already in a cycle»,
 * with the road that ties them (order: older … newer; contemporaneity: either
 * way), shaped as a refusal so «Show the road» reads it. Null when the relation
 * says nothing in time or the two are not in one knot.
 */
export function knotRoad(ix: CycleIndex, rel: { source: string; target: string; edge_type: string }): CycleRefusal | null {
  const k = relationKind(rel.edge_type);
  if (!k || rel.source === rel.target || ix.isEpoch(rel.source) || ix.isEpoch(rel.target)) return null;
  if (!ix.sameKnot(rel.source, rel.target)) return null;
  const a = ix.idx.get(rel.source)!, b = ix.idx.get(rel.target)!;
  const edge = { source: rel.source, target: rel.target, edge_type: rel.edge_type };
  if (k.kind === "order") {
    const [n, o] = k.sourceNewer ? [a, b] : [b, a];
    const back = road(ix, null, o, n, false) ?? [];
    return { edge, kind: "order", newer: ix.ids[n], older: ix.ids[o], road: back, direct: null };
  }
  const ab = road(ix, null, a, b, false);
  const back = ab ?? road(ix, null, b, a, false) ?? [];
  const [n, o] = ab ? [rel.source, rel.target] : [rel.target, rel.source];
  return { edge, kind: "same", newer: n, older: o, road: back, direct: null };
}

/**
 * MICRO §3 · the connector in the hand: from the unit it leaves, who already
 * comes after it (reaches it going down) and who it already comes after —
 * computed ONCE when the drag starts, then each target under the pointer is a
 * lookup. `wouldClose(target, edgeType)` answers as `checkRelations` would for
 * the one relation source → target (without the knot exemption's subtleties:
 * a pair in the same knot passes).
 */
export function connectorProbe(ix: CycleIndex, source: string):
    { wouldClose: (other: string, edgeType: string, anchorIsSource?: boolean) => boolean } {
  const s = ix.idx.get(source);
  const n = ix.ids.length;
  // reachTo[v]: bit0 = v reaches s, bit1 = v reaches s with an order on the road
  // reachFrom[v]: s reaches v (same bits)
  const walk = (start: number, forward: boolean): Uint8Array => {
    const r = new Uint8Array(n);
    if (start === undefined) return r;
    const seen = new Uint8Array(n * 2);
    const q: number[] = [start * 2];
    seen[start * 2] = 1;
    for (let qi = 0; qi < q.length; qi++) {
      const st = q[qi], v = st >> 1, bit = st & 1;
      r[v] |= 1 | (bit << 1);
      const go = (w: number, nb: number): void => { const s2 = w * 2 + nb; if (!seen[s2]) { seen[s2] = 1; q.push(s2); } };
      for (const [w] of forward ? ix.out[v] : ix.inn[v]) go(w, 1);
      for (const [w] of ix.same[v]) go(w, bit);
    }
    return r;
  };
  const reachTo = s === undefined ? new Uint8Array(n) : walk(s, false);
  const reachFrom = s === undefined ? new Uint8Array(n) : walk(s, true);
  return {
    // `anchorIsSource`: the unit the drag left is the relation's source (the
    // connector, «↓ below»), else its target (the maniglia's «↑ above»)
    wouldClose(other: string, edgeType: string, anchorIsSource = true): boolean {
      const k = relationKind(edgeType);
      if (!k) return false;
      if (other === source) return true;
      if (ix.isEpoch(source) || ix.isEpoch(other)) return false;
      const t = ix.idx.get(other);
      if (t === undefined || s === undefined) return false;
      if (ix.sameKnot(source, other)) return false;
      if (k.kind === "order") {
        // the anchor newer: the other must not already reach it (reachTo);
        // the other newer: the anchor must not already reach the other
        const anchorNewer = k.sourceNewer === anchorIsSource;
        return anchorNewer ? (reachTo[t] & 1) === 1 : (reachFrom[t] & 1) === 1;
      }
      return (reachTo[t] & 2) === 2 || (reachFrom[t] & 2) === 2;
    },
  };
}

/** The units of a refusal's road, in order (for «Show the road»). */
export function roadUnits(r: CycleRefusal): string[] {
  if (!r.road.length) return [r.edge.source];
  const out = [r.road[0].from];
  for (const s of r.road) out.push(s.to);
  return out;
}

/** The road written for a person: «A → B = C → D», → «comes after», =
 *  «contemporary with» (the legend is in the sentence that carries it). */
export function roadWords(r: CycleRefusal, name: (id: string) => string): string {
  if (!r.road.length) return name(r.edge.source);
  let out = name(r.road[0].from);
  for (const s of r.road) out += (s.rel === "after" ? " → " : " = ") + name(s.to);
  return out;
}

/** MICRO-PT124 §3 · the refusal in one sentence, in the interface's words:
 *  «US63-39 cannot come after US63-55: US63-55 already comes after US63-39»,
 *  with the whole road when it is longer than one relation. */
export function cycleWords(r: CycleRefusal, name: (id: string) => string,
                           t: (key: string, p?: Record<string, string>) => string): string {
  if (r.kind === "self") return t("cycle.self", { a: name(r.edge.source) });
  const n = name(r.newer), o = name(r.older);
  const long = r.road.length > 1 || r.road.some((s) => s.rel === "same");
  if (r.kind === "order")
    return long ? t("cycle.orderRoad", { n, o, road: roadWords(r, name) }) : t("cycle.order", { n, o });
  return long ? t("cycle.sameRoad", { a: n, b: o, road: roadWords(r, name) }) : t("cycle.same", { a: n, b: o });
}
