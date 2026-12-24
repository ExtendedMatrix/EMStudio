/**
 * MICRO-PT109 §3 · UNITS NAMED AND ABSENT — edges that point at a unit the
 * graph does not hold.
 *
 * Measured in the room of 23 Dec 2026: StratiField's series on US 42 wrote
 * `US42 -has_linked_resource-> photo…` and `US42 -has_linked_resource-> model…`,
 * the photograph of US 25 `US25 -has_linked_resource-> …`, and the room holds
 * only US 1. The edges hang: no unit to show those photographs on, and EMStudio
 * said «0 media». E.D.'s rule on numbers: never invent, say what is missing. So
 * the graph is not touched and no unit is made: this module only SAYS which
 * ids are named and absent, and by how many photographs, models and other
 * files — the warning row lets the person see them (media.ts `mediaOf` on the
 * absent id) and creating the unit stays the person's gesture.
 *
 * Pure: `check-room-media.mjs` runs it in node.
 */
import { typeKeyOf } from "./file-type";
import { mediaKindOf } from "./media";

interface N { id: string; node_type?: string; name?: unknown; data?: unknown }
interface E { id?: string; source: string; target: string; edge_type?: string; attributes?: unknown }
interface G { nodes: N[]; edges: E[] }

const dataOf = (n: N | undefined): Record<string, unknown> =>
  (n?.data && typeof n.data === "object" ? n.data : {}) as Record<string, unknown>;
const gone = (x: { data?: unknown; attributes?: unknown }): boolean =>
  !!((x.data ?? x.attributes ?? {}) as Record<string, unknown>).removed;

export interface AbsentUnit {
  /** the id the edges name */
  id: string;
  /** the resources it names, by kind */
  photos: string[];
  models: string[];
  others: string[];
}

/** The edge types by which a unit names its files (the unit is the SOURCE). */
const NAMING = new Set(["has_linked_resource", "has_representation_model"]);

/** Every id that edges name as a unit of files and that is not a node of the
 *  graph (removed nodes count as absent too), in the order first met. */
export function absentUnits(g: G): AbsentUnit[] {
  const live = new Map<string, N>();
  const any = new Set<string>();
  for (const n of g.nodes) { any.add(n.id); if (!gone(n)) live.set(n.id, n); }
  const out = new Map<string, AbsentUnit>();
  for (const e of g.edges) {
    if (gone(e) || !NAMING.has(String(e.edge_type))) continue;
    if (live.has(e.source)) continue;
    // a node removed on purpose is a trace, not an absence somebody must hear about
    if (any.has(e.source)) continue;
    const target = live.get(e.target);
    if (!target) continue;
    let a = out.get(e.source);
    if (!a) { a = { id: e.source, photos: [], models: [], others: [] }; out.set(e.source, a); }
    if ([...a.photos, ...a.models, ...a.others].includes(e.target)) continue;
    const nt = String(target.node_type ?? "");
    const kind = /representation_model/.test(nt) ? "3d"
      : mediaKindOf(typeKeyOf(target) || String(dataOf(target).url ?? ""), String(dataOf(target).media_type ?? ""));
    (kind === "image" ? a.photos : kind === "3d" ? a.models : a.others).push(e.target);
  }
  return [...out.values()];
}
