/**
 * MICRO-PT30 (E.D. and Simone Berto, 9 Dec 2026, room TempluMare on
 * strativerse-test) · AN EPOCH THAT ARRIVES FROM THE ROOM GETS ITS LANE.
 *
 * A lane is LAYOUT, not graph: `addEpochAt` opens it in the hand's own layout and
 * the room carries only the `EpochNode` (`add_node`). So on the other screen the
 * epoch was in the Outliner, the Chronology and the Inspector, and the Matrix
 * kept its old lanes — measured on the two-client bench: 1 step out of 13 had
 * the same lanes on both screens (the nesting, because that gesture sends a
 * whole layout with its lanes). The same for a removal: a remote `remove_node`
 * is a TOMBSTONE here, and the lane of the dead epoch stayed.
 *
 * This module says, from the graph alone, what the lanes of a layout owe to the
 * epochs as they are now — which lane is missing, which one is dead — and makes
 * the two incremental moves a local gesture makes: open a lane (everything below
 * slides down by its height, as `addEpochAt`) and close an EMPTY one (everything
 * below slides up). Anything with units in it is left to a relayout of the view,
 * as a local deletion or nesting does (`runLayout`, `restructureEpochs`).
 *
 * Pure: no store, no DOM. `scripts/check-pt30-epoch-lanes.mjs` measures it.
 */

export interface LaneRect { epoch_id: string; y: number; height: number; order?: number; [k: string]: unknown }
export interface PosRect { x: number; y: number; w: number; h: number }
export interface LanesLayout { swimlanes?: LaneRect[]; positions?: Record<string, PosRect | undefined> }
interface GNode { id: string; node_type?: string; data?: Record<string, unknown> | null; [k: string]: unknown }
interface GEdge { source: string; target: string; edge_type?: string; [k: string]: unknown }
export interface EpochGraph { nodes: GNode[]; edges: GEdge[] }

/** An EDGE removed in a room: its tombstone is in `attributes.removed` (as
 *  `crdt.liveEdges` reads it), not in `data` — `crdt.isRemoved` is the NODES'
 *  rule and answers false for every edge. */
export function edgeRemoved(e: object): boolean {
  const a = (e as { attributes?: unknown }).attributes;
  if (!a || typeof a !== "object") return false;
  const mark = (a as Record<string, unknown>).removed as { ts?: unknown } | undefined;
  return !!(mark && typeof mark === "object" && mark.ts);
}

/** the verbs and edges that change which lanes a Matrix has */
export const EPOCH_EDGES = new Set(["has_sub_epoch", "has_first_epoch", "survive_in_epoch"]);
const DEFAULT_H = 200;

/** Does a room's operation touch the epochs (their lanes, their phases, who is
 *  in them)? `typeOf` answers for a node id as this copy knows it. */
export function opTouchesEpochs(op: Record<string, unknown>, typeOf: (id: string) => string | undefined): boolean {
  const kind = String(op.op ?? "");
  const node = op.node as { id?: string; node_type?: string } | undefined;
  const nodeId = String(op.node_id ?? op.id ?? node?.id ?? "");
  if (kind === "add_node" || kind === "remove_node" || kind === "update_field")
    return (node?.node_type ?? typeOf(nodeId)) === "EpochNode";
  if (kind === "add_edge" || kind === "remove_edge") {
    const edge = op.edge as { edge_type?: string } | undefined;
    return EPOCH_EDGES.has(String(op.edge_type ?? edge?.edge_type ?? ""));
  }
  return false;
}

/** The epochs as they are: live ones, and each phase's live parent. */
export function epochFacts(g: EpochGraph, dead: (x: Record<string, unknown>) => boolean): {
  live: Set<string>; parent: Map<string, string>; tops: string[]; start: Map<string, number | null>; members: Map<string, number>;
} {
  const live = new Set(g.nodes.filter((n) => n.node_type === "EpochNode" && !dead(n)).map((n) => n.id));
  const parent = new Map<string, string>();
  const members = new Map<string, number>();
  for (const e of g.edges) {
    if (edgeRemoved(e)) continue;
    if (e.edge_type === "has_sub_epoch" && live.has(e.source) && live.has(e.target)) parent.set(e.target, e.source);
    if ((e.edge_type === "has_first_epoch" || e.edge_type === "survive_in_epoch") && live.has(e.target))
      members.set(e.target, (members.get(e.target) ?? 0) + 1);
  }
  const start = new Map<string, number | null>();
  for (const n of g.nodes) if (live.has(n.id)) {
    const v = Number((n.data ?? {}).start_time);
    start.set(n.id, (n.data ?? {}).start_time != null && (n.data ?? {}).start_time !== "" && Number.isFinite(v) ? v : null);
  }
  const tops = [...live].filter((id) => !parent.has(id));
  return { live, parent, tops, start, members };
}

/** What a layout's lanes owe to the epochs: the live top-level epochs without
 *  a lane (`missing`), and the lanes of an epoch that is dead (`extra`). */
export function laneDiff(layout: LanesLayout | null | undefined, f: ReturnType<typeof epochFacts>): { missing: string[]; extra: string[] } {
  const lanes = layout?.swimlanes ?? [];
  const have = new Set(lanes.map((l) => l.epoch_id));
  const missing = f.tops.filter((id) => !have.has(id));
  // a phase's lane is not «extra»: em-core keeps one for each phase in the
  // layout (the Matrix folds it into its epoch's band); only the dead go
  const extra = lanes.map((l) => l.epoch_id).filter((id) => !f.live.has(id));
  return { missing, extra };
}

/** Where a new top-level lane goes, counted from the top: by its start
 *  (newest on top, as the chronology reads), under the dated lanes that are
 *  newer; an undated one at the top — where the «+» puts it on the hand's own
 *  screen. */
export function laneIndexFor(layout: LanesLayout, epochId: string, f: ReturnType<typeof epochFacts>): number {
  const tops = (layout.swimlanes ?? []).filter((l) => !f.parent.has(l.epoch_id) && f.live.has(l.epoch_id)).sort((a, b) => a.y - b.y);
  const s = f.start.get(epochId);
  if (s == null) return 0;
  let i = 0;
  for (const l of tops) {
    const o = f.start.get(l.epoch_id);
    if (o != null && o > s) i = tops.indexOf(l) + 1;
  }
  return i;
}

/** Open a lane at `index` of the top-level stack: the lanes and the positions
 *  below slide down by its height — a rigid shift, as `addEpochAt` does. */
export function openLane(layout: LanesLayout, epochId: string, index: number, isTop: (id: string) => boolean, height = DEFAULT_H): LaneRect {
  const lanes = (layout.swimlanes ??= []);
  const tops = lanes.filter((l) => isTop(l.epoch_id)).sort((a, b) => a.y - b.y);
  const k = Math.max(0, Math.min(index, tops.length));
  const y = k < tops.length ? tops[k].y : tops.length ? Math.max(...tops.map((l) => l.y + l.height)) : 0;
  for (const l of lanes) if (l.y >= y) l.y += height;
  for (const r of Object.values(layout.positions ?? {})) if (r && typeof r.y === "number" && r.y >= y) r.y += height;
  const lane: LaneRect = { epoch_id: epochId, y, height, order: k };
  lanes.push(lane);
  lanes.filter((l) => isTop(l.epoch_id)).sort((a, b) => a.y - b.y).forEach((l, i) => { l.order = i; });
  return lane;
}

/** Close the lane of `epochId` when nothing is placed in its band (the epoch's
 *  own node aside): the lanes and positions below slide up by its height.
 *  Returns false — and changes nothing — when its band holds something: that
 *  lane is left to a relayout, as a local deletion is. A lane that is not
 *  there is closed already (true). */
export function closeEmptyLane(layout: LanesLayout, epochId: string, ignore: Set<string> = new Set()): boolean {
  const lanes = layout.swimlanes ?? [];
  const lane = lanes.find((l) => l.epoch_id === epochId);
  if (!lane) return true;
  const top = lane.y, bottom = lane.y + lane.height;
  const pos = layout.positions ?? {};
  for (const [id, r] of Object.entries(pos)) {
    if (!r || id === epochId || ignore.has(id)) continue;
    const cy = r.y + r.h / 2;
    if (cy >= top && cy < bottom) return false;
  }
  layout.swimlanes = lanes.filter((l) => l !== lane);
  for (const l of layout.swimlanes) if (l.y >= bottom) l.y -= lane.height;
  for (const r of Object.values(pos)) if (r && typeof r.y === "number" && r.y >= bottom) r.y -= lane.height;
  delete pos[epochId];
  layout.swimlanes.sort((a, b) => a.y - b.y).forEach((l, i) => { l.order = i; });
  return true;
}

/** Drop a lane without moving anything (its band is left to a relayout). */
export function dropLane(layout: LanesLayout, epochId: string): void {
  if (layout.swimlanes) layout.swimlanes = layout.swimlanes.filter((l) => l.epoch_id !== epochId);
}

/**
 * Bring a layout's lanes in step with the epochs, the way a local gesture
 * would have: a missing lane opened (by date, undated at the top), a dead one
 * closed when empty. Returns whether a RELAYOUT is owed: a lane
 * with something in it was dropped (deletion of a full epoch, a nesting), or a
 * lane was opened for an epoch that already holds units (a phase made an epoch
 * again) — their units must be re-laid into the right band, which only the
 * layout engine does.
 */
export function followEpochLanes(layout: LanesLayout, f: ReturnType<typeof epochFacts>, ignore: Set<string> = new Set()): { changed: boolean; relayout: boolean; opened: string[]; closed: string[] } {
  const { missing, extra } = laneDiff(layout, f);
  let relayout = false;
  const opened: string[] = [], closed: string[] = [];
  for (const id of extra) {
    if (!closeEmptyLane(layout, id, ignore)) { dropLane(layout, id); relayout = true; }
    closed.push(id);
  }
  const isTop = (id: string) => f.live.has(id) && !f.parent.has(id);
  for (const id of missing) {
    openLane(layout, id, laneIndexFor(layout, id, f), isTop);
    opened.push(id);
    const kids = [...f.parent].filter(([, p]) => p === id).length;
    if ((f.members.get(id) ?? 0) > 0 || kids > 0) relayout = true;
  }
  return { changed: opened.length + closed.length > 0, relayout, opened, closed };
}

/** What keeps no lane open: the dead nodes, and the epochs' own temporal
 *  paradata (their group and its members, drawn behind the «PD» tag). */
export function laneIgnored(g: EpochGraph, deadNode: (x: Record<string, unknown>) => boolean): Set<string> {
  const ignore = new Set<string>();
  const live = new Set<string>();
  for (const n of g.nodes) (deadNode(n) ? ignore : live).add(n.id);
  const epoch = new Set(g.nodes.filter((n) => n.node_type === "EpochNode").map((n) => n.id));
  const pdg = new Set<string>();
  for (const e of g.edges)
    if (!edgeRemoved(e) && e.edge_type === "has_paradata_nodegroup" && epoch.has(e.source)) pdg.add(e.target);
  for (const e of g.edges)
    if (!edgeRemoved(e) && e.edge_type === "is_in_paradata_nodegroup" && pdg.has(e.target)) ignore.add(e.source);
  for (const id of pdg) ignore.add(id);
  return ignore;
}

/**
 * MICRO-PT30 · what a room's epoch operation does to this screen's lanes: the
 * archive's (`doc.layout`) followed, the VIEW's dead lanes closed (its new ones
 * are opened by the page's `followNewLanes`, under the lane above in the
 * archive). `nesting`: the op made a phase of an epoch or an epoch of a phase.
 */
export function followRoomEpochs(g: EpochGraph, deadNode: (x: Record<string, unknown>) => boolean,
                                 arch: LanesLayout, view: LanesLayout | null, nesting = false):
  { changed: boolean; relayout: boolean; opened: string[]; closed: string[] } {
  const f = epochFacts(g, deadNode);
  const ignore = laneIgnored(g, deadNode);
  const a = followEpochLanes(arch, f, ignore);
  let relayout = a.relayout || nesting;
  if (view)
    for (const id of laneDiff(view, f).extra)
      if (!closeEmptyLane(view, id, ignore)) { dropLane(view, id); relayout = true; }
  return { ...a, relayout };
}
