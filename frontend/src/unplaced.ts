// MICRO-PT155 (E.D., 29 Dec 2026) · A NODE THE LAYOUT DOES NOT KNOW GETS A PLACE.
//
// The Matrix draws what has a position, and a position is LAYOUT: in a room it travels in a
// message of its own (`layout`), apart from the node (`op`). A node that came alone (made with
// no network, by a script, by a page that never said where) was in the list, in the table, in
// the Inspector, and not in the drawing; nor its relations, and nothing said so.
//
// This module says where such a node goes, from the graph and ONE layout (the archive's, the
// Matrix's view's): beside what it is related to, in the lane of its epoch, on the nearest free
// place. It moves nothing else. The same document and layout give the same place on every
// screen: the order is the ids', not the order things arrived in.
//
// Pure: no store, no DOM. `scripts/check-pt155-same-matrix.mjs` measures it, in two pages.

export interface PlaceRect { x: number; y: number; w: number; h: number }
export interface PlaceLane { epoch_id: string; y: number; height: number }
export interface PlaceLayout { positions?: Record<string, PlaceRect | undefined>; swimlanes?: PlaceLane[] }
export interface PlaceEdge { source: string; target: string; edge_type?: string }
/** a node to place: its box; `on` = drawn on another one, there exactly (a paradata group on
 *  its unit); `at` = where its author had put it, kept when free */
export interface Unplaced { id: string; w: number; h: number; on?: string; at?: { x: number; y: number } }
export interface PlaceFacts {
  /** the live relations (membership and epochs too) */
  edges: PlaceEdge[];
  /** the epoch whose lane the node is in (a phase's is its epoch's), or null */
  epochOf: (id: string) => string | null;
  /** side by side, not one above the other (the datamodel's symmetric relations) */
  beside: (edgeType: string) => boolean;
  /** what a node may be drawn over: the groups it is in */
  inside: (id: string) => ReadonlySet<string>;
}

const GAP = 20, PAD = 8;

/** The places, by id. `layout` is not written. */
export function placesFor(want: Unplaced[], layout: PlaceLayout, f: PlaceFacts): Record<string, PlaceRect> {
  const pos = new Map<string, PlaceRect>();
  for (const [id, r] of Object.entries(layout.positions ?? {})) if (r) pos.set(id, r);
  const lanes = [...(layout.swimlanes ?? [])].sort((a, b) => a.y - b.y);
  const laneById = new Map(lanes.map((l) => [l.epoch_id, l]));
  const epochs = new Set(lanes.map((l) => l.epoch_id));
  const laneAt = (r: PlaceRect): PlaceLane | undefined => lanes.find((l) => r.y + r.h / 2 >= l.y && r.y + r.h / 2 < l.y + l.height);
  const foot = lanes.length ? Math.max(...lanes.map((l) => l.y + l.height)) : null;

  const wanted = new Set(want.map((u) => u.id));
  const near = new Map<string, Array<{ id: string; side: "above" | "below" | "beside" }>>();
  for (const e of f.edges) {
    if (e.source === e.target || epochs.has(e.source) || epochs.has(e.target)) continue;
    const flat = f.beside(e.edge_type ?? "");
    // «source above target» (invariant 3)
    if (wanted.has(e.source)) (near.get(e.source) ?? near.set(e.source, []).get(e.source)!).push({ id: e.target, side: flat ? "beside" : "above" });
    if (wanted.has(e.target)) (near.get(e.target) ?? near.set(e.target, []).get(e.target)!).push({ id: e.source, side: flat ? "beside" : "below" });
  }
  const neighbour = (id: string) => (near.get(id) ?? []).filter((n) => pos.has(n.id)).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))[0];

  const out: Record<string, PlaceRect> = {};
  const put = (id: string, r: PlaceRect): void => { pos.set(id, r); out[id] = r; };
  const free = (u: Unplaced, x: number, y: number, gap = GAP): boolean => {
    const mine = f.inside(u.id);
    for (const [id, o] of pos) {
      if (epochs.has(id) || mine.has(id)) continue;
      if (x < o.x + o.w + gap && o.x < x + u.w + gap && y < o.y + o.h + gap && o.y < y + u.h + gap) return false;
    }
    return true;
  };
  const seat = (u: Unplaced): void => {
    const on = u.on ? pos.get(u.on) : undefined;
    if (on) { put(u.id, { x: on.x, y: on.y, w: u.w, h: u.h }); return; }
    const n = u.at ? undefined : neighbour(u.id);
    const by = n && pos.get(n.id);
    const epoch = f.epochOf(u.id);
    const lane = (epoch ? laneById.get(epoch) : undefined) ?? (u.at ? laneAt({ ...u.at, w: u.w, h: u.h }) : undefined) ?? (by ? laneAt(by) : undefined);
    let x = u.at?.x ?? 0, y = u.at?.y;
    if (by && f.inside(u.id).has(n!.id)) { x = by.x + GAP; y = by.y + 30; }   // in its group's box
    else if (by) {
      x = n!.side === "beside" ? by.x + by.w + GAP : by.x + by.w / 2 - u.w / 2;
      y = n!.side === "beside" ? by.y : n!.side === "above" ? by.y - u.h - 2 * GAP : by.y + by.h + 2 * GAP;
    }
    // no epoch and nobody beside it: under the lanes, where em-core puts it too
    const top = lane ? lane.y + PAD : foot != null && y == null ? foot + PAD : -Infinity;
    const bottom = lane ? Math.max(top, lane.y + lane.height - u.h - PAD) : Infinity;
    const clamp = (v: number): number => Math.min(Math.max(v, top), bottom);
    const y0 = clamp(y ?? (lane ? lane.y + 30 : Number.isFinite(top) ? top : 16));
    const rows = [y0];
    for (let k = 1; k <= 12; k++) for (const v of [y0 + k * (u.h + GAP), y0 - k * (u.h + GAP)]) if (v >= top && v <= bottom) rows.push(v);
    // a place somebody chose is taken as it is, however close to the others
    if (u.at && free(u, x, y0, 0)) { put(u.id, { x, y: y0, w: u.w, h: u.h }); return; }
    const step = (u.w + GAP) / 2;
    for (let k = 0; k <= 60; k++)
      for (const dx of k ? [k * step, -k * step] : [0])
        for (const v of rows) if (free(u, x + dx, v)) { put(u.id, { x: x + dx, y: v, w: u.w, h: u.h }); return; }
    // a lane full for sixty steps each way: after everything
    const right = Math.max(x, ...[...pos].filter(([id]) => !epochs.has(id)).map(([, r]) => r.x + r.w));
    put(u.id, { x: right + GAP, y: y0, w: u.w, h: u.h });
  };

  const left = [...want].filter((u) => !pos.has(u.id)).sort((a, b) => (a.id < b.id ? -1 : 1));
  while (left.length) {
    // who has a place already said, then who has somebody placed beside, then the first
    let i = left.findIndex((u) => u.at || (u.on && pos.has(u.on)));
    if (i < 0) i = left.findIndex((u) => !!neighbour(u.id));
    seat(left.splice(Math.max(0, i), 1)[0]);
  }
  return out;
}
