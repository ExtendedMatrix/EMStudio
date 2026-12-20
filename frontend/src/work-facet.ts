/**
 * MICRO-PT88 (E.D., 20 Dec 2026, «procedi» on PT86's first question) · THE
 * PUBLIC WORK FACET.
 *
 * In the community build the facet Work opens the GRAPH filtered on the works:
 * the functional units (the types the visual rules draw as a pattern,
 * `pattern.canvas_box`), the works nested in them and the units they gather
 * (their `members_edge`), with the EM glyph each type already has and, on a
 * crowned work, the crown of the visual rules (`render_modes.work_crown`). The
 * crown is COMPUTED by s3Dgraphy (`heritage.crowned_works`), asked to the
 * bridge's public route `/crowns`: nothing is computed here. Nothing of the
 * Palimpsest: no lanes, no bubbles, no functional matrix — the rich Work of
 * the lab stays behind `functional-matrix` (facet-row.ts, main.ts).
 *
 * Pure but for `fetchCrowns`: the filter is a READING of the em.json, the
 * scene copy keeps the base scene untouched.
 */
import { isPatternType, patternMembersEdge } from "./pattern-canvas";
import type { Scene } from "./scene";

interface NodeLike { id: string; node_type?: string; data?: unknown; [k: string]: unknown }
interface EdgeLike { source: string; target: string; edge_type?: string; [k: string]: unknown }
interface DocLike { graph?: { nodes?: NodeLike[]; edges?: EdgeLike[] } }

const removed = (x: { data?: unknown; [k: string]: unknown }): boolean =>
  !!((x.data as Record<string, unknown> | undefined)?.removed) || !!x.removed;

/** the works of the graph: the nodes whose type the rules draw as a pattern */
export function worksOf(doc: DocLike | null | undefined): NodeLike[] {
  return (doc?.graph?.nodes ?? []).filter((n) => !removed(n) && isPatternType(n.node_type));
}

/** What the Work facet shows: the works, and every node tagged into one of
 *  them by its members edge (a unit, a nested work). Ids. */
export function workFacetIds(doc: DocLike | null | undefined): Set<string> {
  const works = worksOf(doc);
  const keep = new Set(works.map((w) => w.id));
  const typeOf = new Map(works.map((w) => [w.id, String(w.node_type)]));
  for (const e of doc?.graph?.edges ?? []) {
    if (removed(e)) continue;
    const wt = typeOf.get(e.target);
    if (wt && e.edge_type === patternMembersEdge(wt)) keep.add(e.source);
  }
  return keep;
}

/** A copy of `base` with only the nodes in `keep` and the edges between them
 *  (the base scene is not touched: the other windows keep their Graph). */
export function sceneKeeping(base: Scene, keep: ReadonlySet<string>): Scene {
  const nodes = base.nodes.filter((n) => keep.has(n.id) || (!!n.instanceOf && keep.has(n.instanceOf)));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edges = base.edges.filter((e) => byId.has(e.source) && byId.has(e.target));
  const groups = (base.groups ?? []).filter((g) => byId.has(g.id));
  const keepMap = (m?: Map<string, string>): Map<string, string> =>
    new Map([...(m ?? new Map<string, string>())].filter(([k, v]) => byId.has(k) && byId.has(v)));
  // `workCrowns`: the liquid Graph draws the crown on these discs (and only here)
  return {
    ...base, nodes, byId, edges, groups, workCrowns: true,
    groupsById: new Map(groups.map((g) => [g.id, g])),
    memberOf: keepMap(base.memberOf), outlineOf: keepMap(base.outlineOf),
    arrangedIn: base.arrangedIn ? keepMap(base.arrangedIn) : undefined,
  };
}

/** the crown of each crowned work: the kinds of the valuations in force */
export type Crowns = Map<string, string[]>;

/** reads the bridge's answer `{crowned: [{work, kinds}]}` (null: no crown known) */
export function crownsOf(answer: unknown): Crowns | null {
  const list = (answer as { crowned?: unknown } | null)?.crowned;
  if (!Array.isArray(list)) return null;
  const out: Crowns = new Map();
  for (const c of list) {
    const w = (c as { work?: unknown }).work;
    if (typeof w === "string" && w) out.set(w, ((c as { kinds?: unknown }).kinds as string[] | undefined)?.filter((k) => typeof k === "string") ?? []);
  }
  return out;
}

/** asks the bridge for the crowns of the document (null: no bridge, or a
 *  bridge whose s3Dgraphy has no `heritage`) */
export async function fetchCrowns(bridge: string, docJson: string): Promise<Crowns | null> {
  try {
    const res = await fetch(`${bridge}/crowns`, { method: "POST", headers: { "Content-Type": "application/json" }, body: `{"doc":${docJson}}` });
    if (!res.ok) return null;
    return crownsOf(await res.json());
  } catch {
    return null;
  }
}
