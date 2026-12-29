/**
 * MICRO-PT137 p.7 (E.D., 27 Dec 2026) · in a room, somebody else's gesture
 * takes away something I did a moment ago: said, with the way to put it back.
 *
 * ONLY that case. A value changed by another hand is an ordinary edit and stays
 * in the Log; what counts here is a node or a relation of mine — made, or
 * worked on, in the last 30 seconds — removed by an operation that is not mine.
 * Pure (no DOM, no clock of its own): scripts/check-pt137.mjs runs it in node.
 */
export const MINE_FOR_MS = 30_000;

export interface WireOp {
  op: string; id?: unknown; node_id?: unknown; edge_id?: unknown; source?: unknown; target?: unknown; edge_type?: unknown;
  node?: { id?: unknown } | null; edge?: { source?: unknown; target?: unknown; edge_type?: unknown } | null; author?: unknown;
}
const s = (v: unknown): string => String(v ?? "");
/** the thing an operation is about: a node by its id, a relation by what it says */
export function subjectKey(op: WireOp): string {
  if (op.op === "add_edge" || op.op === "remove_edge") {
    const e = op.edge ?? op;
    return `e|${s(e.source)}|${s(e.edge_type)}|${s(e.target)}`;
  }
  return `n|${s(op.id ?? op.node_id ?? op.node?.id)}`;
}

/** what this session did lately, per graph of the room */
export class RecentMine {
  private at = new Map<string, number>();
  /** an operation of mine left: remembered; my own removal is forgotten */
  note(op: WireOp, graph: string, now: number): void {
    const k = `${graph}¦${subjectKey(op)}`;
    if (op.op === "remove_node" || op.op === "remove_edge") { this.at.delete(k); return; }
    this.at.set(k, now);
    if (this.at.size > 2000) for (const [x, t] of this.at) if (now - t > MINE_FOR_MS) this.at.delete(x);
  }
  /** is this removal of something of mine, of the last 30 seconds? */
  hit(op: WireOp, graph: string, now: number): boolean {
    if (op.op !== "remove_node" && op.op !== "remove_edge") return false;
    const t = this.at.get(`${graph}¦${subjectKey(op)}`);
    return t !== undefined && now - t <= MINE_FOR_MS;
  }
  clear(): void { this.at.clear(); }
}

export interface Taken<N, E> { mine: boolean; node?: N; pos?: unknown; edge?: E }
/**
 * What «Put it back» writes, out of one gesture's removals: my nodes, the
 * relations that hold my things (mine, or attached to a node of mine) — each
 * only when its two ends are there, or come back with this same gesture. The
 * ones that cannot come back are `lost`: said, not invented (MICRO-PT154).
 */
export function putBackPlan<N extends { id: string }, E extends { source: string; target: string }>(
  taken: ReadonlyArray<Taken<N, E>>, alive: (id: string) => boolean): { nodes: Array<{ node: N; pos?: unknown }>; edges: E[]; lost: E[] } {
  const nodes = taken.filter((x) => x.mine && x.node && !alive(x.node.id)).map((x) => ({ node: x.node!, pos: x.pos }));
  const back = new Set(nodes.map((x) => x.node.id));
  const held = taken.filter((x) => x.edge && (x.mine || back.has(x.edge.source) || back.has(x.edge.target))).map((x) => x.edge!);
  const whole = (e: E): boolean => [e.source, e.target].every((id) => back.has(id) || alive(id));
  return { nodes, edges: held.filter(whole), lost: held.filter((e) => !whole(e)) };
}
