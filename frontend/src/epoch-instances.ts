/**
 * MICRO-SERVSF-FINE-ISTANZE p.3 · the INSTANCES of one object across the epochs
 * — pure (`scripts/check-epoch-instances.mjs`).
 *
 * E.D., 23 Oct 2026: «lo stesso SF si istanzia più volte nel tempo, con
 * coordinate e stato di conservazione diversi per epoca». s3Dgraphy measured
 * that the graph already says it (`spatiotemporal.epoch_instances`, connections
 * 1.6.46 on `changed_from`): the same object in several epochs is an INSTANCE
 * CHAIN — one unit per epoch linked by `changed_from` (or `changed_to`), each a
 * unit with what a unit has: its epochs, its own POSITION for that epoch and its
 * `conservation_state` property. The proxy's GEOMETRY is ONE (the `geometry`
 * property of one instance); every other instance is drawn with it
 * (`geometry_from`: its own, else the nearest in the chain that has one).
 *
 * WHERE THE POSITION IS (E.D., 27 Dec 2026, 18:21 · MICRO-PT139, s3Dgraphy
 * 1.6.0.dev249): a unit that moved is another unit (US12b `changed_from` US12),
 * and an RM is of an epoch, never of a unit. The pose is on ITS PROXY: its
 * `geometry` property reaches a SemanticShape with `data.transform` and nothing
 * else (`isPoseOnly`) — a pose, not a geometry. A find (SF, VSF, RSF, serVSF)
 * has it on its model (`has_representation_model_sf`). `unit
 * -has_representation_model-> RM` with a transform is the form of the older
 * files: read (after the pose, when both are there), never written.
 *
 * `epochInstances` is that reader, record for record (the check compares it
 * with s3Dgraphy's on the same documents). Beside s3Dgraphy's fields each
 * record carries what EMStudio needs to WRITE: the conservation property's id,
 * and the proxy shape
 * — whose `data.transform` is where EMStudio keeps a proxy's pose
 * (MICRO-SPAZIO-3D-2) — when the instance has a geometry of its own.
 *
 * `planInstance` is the minimal gesture «a new instance in an epoch»: the unit,
 * its epoch, the `changed_from` (the newer changed from the older), its state,
 * and its position: the pose on its proxy, or — a find — a model with only the
 * transform, hatted to the same asset. No geometry is copied.
 */
import type { EmDocument, EmEdge, EmNode } from "./types";
import { rangeShown } from "./value-range";
import { allowedEdgeTypes, canonicalEdgeType } from "./rules";
import { isLifeBearing, provIndex, unitLife } from "./provenance";

export interface InstancePlacement {
  /** the node that holds it: a find's model, the shape of the pose, an old RM */
  model: string;
  node_type: string | null;
  transform: Record<string, unknown> | null;
}

export interface EpochInstance {
  id: string;
  name: string;
  node_type: string | null;
  first_epoch: string | null;
  /** MICRO-PT144 (s3Dgraphy MICRO-COL9) · the epochs the unit LIVES in, from
   *  `unitLife`, oldest first, mothers included; a unit with no birth epoch, or
   *  with no life of its own, has what is written */
  epochs: string[];
  /** the epochs written on it (`has_first_epoch`, then `survive_in_epoch`) */
  written_epochs: string[];
  conservation_state: string | null;
  placements: InstancePlacement[];
  /** the id of its own `geometry` property (the proxy), or null */
  geometry: string | null;
  /** the instance whose geometry draws it */
  geometry_from: string | null;
  // ── EMStudio's, beside s3Dgraphy's ──
  /** the `conservation_state` property, to write its value */
  conservation_property: string | null;
  /** the proxy's SemanticShape when the geometry is its own */
  shape: string | null;
}

const RM_EDGES = new Set(["has_representation_model", "has_representation_model_sf"]);
const CHAIN_EDGES = new Set(["changed_from", "changed_to"]);

const goneN = (n: EmNode | undefined): boolean => !!(n?.data as { removed?: unknown } | undefined)?.removed;
const goneE = (e: EmEdge): boolean => !!((e as { attributes?: unknown }).attributes as { removed?: unknown } | undefined)?.removed;

/** the datamodel gives this unit type a special-find model
 *  (`has_representation_model_sf` → RMSF)? SF, and since connections 1.6.80 VSF,
 *  RSF and serVSF (MICRO-PT98) — read from the datamodel, never listed here */
export function modelSfFor(nodeType: string | null | undefined): boolean {
  return allowedEdgeTypes(nodeType ?? undefined, "representation_model_sf").map(canonicalEdgeType).includes("has_representation_model_sf");
}

/** s3Dgraphy `geometry.proxy.is_pose_only`: a SemanticShape with `data.transform`
 *  and nothing else — no hull, no sphere, no url, no resource linked. `linked`:
 *  whether the shape reaches a live resource */
export function isPoseOnly(shape: EmNode | undefined, linked: () => boolean): boolean {
  if (shape?.node_type !== "semantic_shape") return false;
  const d = (shape.data ?? {}) as Record<string, unknown>;
  const x = d.transform;
  if (!x || typeof x !== "object" || Array.isArray(x) || !Object.keys(x).length) return false;
  if ([d.convexshapes, d.spheres, d.url].some((v) => (Array.isArray(v) ? v.length > 0 : !!v))) return false;
  return !linked();
}

const yearOf = (v: unknown): number | null => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (v == null || v === "") return null;
  const m = /^\s*(-?\d+(?:\.\d+)?)/.exec(String(v));
  return m ? Number(m[1]) : null;
};

/** a property's value as s3Dgraphy's PropertyNode reads it: data.value, else
 *  the description */
function propValue(p: EmNode): string | null {
  const r = rangeShown(p, false);   // MICRO-PT144 · s3Dgraphy shown_value
  if (r != null) return r;
  const v = (p.data as Record<string, unknown> | undefined)?.value;
  if (v != null && v !== "") return String(v);
  return p.description != null && p.description !== "" ? String(p.description) : null;
}

/** the ids of the chain a node is in, in s3Dgraphy's walk order */
export function chainOf(doc: EmDocument, nodeId: string): string[] {
  const links = new Map<string, string[]>();
  for (const e of doc.graph.edges) {
    if (!CHAIN_EDGES.has(e.edge_type ?? "") || goneE(e)) continue;
    (links.get(e.source) ?? links.set(e.source, []).get(e.source)!).push(e.target);
    (links.get(e.target) ?? links.set(e.target, []).get(e.target)!).push(e.source);
  }
  const seen: string[] = [];
  const todo = [nodeId];
  while (todo.length) {
    const cur = todo.pop()!;
    if (seen.includes(cur)) continue;
    seen.push(cur);
    for (const x of links.get(cur) ?? []) if (!seen.includes(x)) todo.push(x);
  }
  return seen;
}

/** the chain of `nodeId`, oldest first; [] for an unknown id, a chain of one
 *  for a unit outside any chain */
export function epochInstances(doc: EmDocument, nodeId: string): EpochInstance[] {
  const byId = new Map(doc.graph.nodes.map((n) => [n.id, n]));
  if (!byId.has(nodeId) || goneN(byId.get(nodeId))) return [];
  const edges = doc.graph.edges.filter((e) => !goneE(e));
  const out = (id: string, type: string) => edges.filter((e) => e.source === id && e.edge_type === type);
  const propsOf = (id: string, quale: string): EmNode[] => out(id, "has_property").map((e) => byId.get(e.target))
    .filter((p): p is EmNode => !!p && !goneN(p) && p.node_type === "property"
      && ((p.data as Record<string, unknown> | undefined)?.property_type === quale || p.name === quale));
  const isPose = (id: string): boolean => isPoseOnly(byId.get(id),
    () => out(id, "has_linked_resource").some((e) => byId.has(e.target) && !goneN(byId.get(e.target))));
  const records: EpochInstance[] = chainOf(doc, nodeId).filter((id) => byId.has(id)).map((id) => {
    const node = byId.get(id)!;
    const first = out(id, "has_first_epoch").map((e) => e.target);
    const surv = out(id, "survive_in_epoch").map((e) => e.target);
    const states = propsOf(id, "conservation_state");
    const all = propsOf(id, "geometry");
    const shapesOf = (p: EmNode): string[] => out(p.id, "has_semantic_shape").map((e) => e.target);
    // a pose is for the geometry of another instance: with a geometry of its own it does not count
    const geoms = all.filter((p) => { const s = shapesOf(p); return !s.length || !s.every(isPose); });
    const poses = geoms.length ? [] : [...new Set(all.flatMap(shapesOf))].filter(isPose);
    let placements: InstancePlacement[] = edges.filter((e) => e.source === id && RM_EDGES.has(e.edge_type ?? "")).map((e) => {
      const rm = byId.get(e.target);
      const raw = (rm?.data as Record<string, unknown> | undefined)?.transform;
      return { model: e.target, node_type: rm?.node_type ?? null,
        transform: raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null };
    });
    if (poses.length) {
      // the find's model, then the pose, then the RM of an older file
      const finds = placements.filter((p) => p.node_type === "representation_model_sf");
      placements = [...finds, ...poses.map((s) => ({ model: s, node_type: "semantic_shape",
        transform: (byId.get(s)!.data as Record<string, unknown>).transform as Record<string, unknown> })),
        ...placements.filter((p) => !finds.includes(p))];
    }
    const shape = geoms.length ? shapesOf(geoms[0]).find((s) => !isPose(s)) ?? null : null;
    return {
      id, name: String(node.name ?? id), node_type: node.node_type ?? null,
      first_epoch: first[0] ?? null, epochs: [...new Set([...first, ...surv])], written_epochs: [...new Set([...first, ...surv])],
      conservation_state: states.length ? propValue(states[0]) : null,
      placements, geometry: geoms[0]?.id ?? null, geometry_from: null,
      conservation_property: states[0]?.id ?? null, shape,
    };
  });
  // oldest first: by the start of the first epoch, units without one last
  // (a stable sort, as Python's)
  const startOf = (ep: string | null): number => {
    if (!ep) return Infinity;
    return yearOf((byId.get(ep)?.data as Record<string, unknown> | undefined)?.start_time) ?? -Infinity;
  };
  records.sort((a, b) => { const x = startOf(a.first_epoch), y = startOf(b.first_epoch); return x < y ? -1 : x > y ? 1 : 0; });
  records.forEach((r, i) => {
    if (r.geometry) { r.geometry_from = r.id; return; }
    let best: [number, number] | null = null;
    records.forEach((o, j) => { if (o.geometry && (!best || Math.abs(j - i) < best[0] || (Math.abs(j - i) === best[0] && j < best[1]))) best = [Math.abs(j - i), j]; });
    r.geometry_from = best ? records[(best as [number, number])[1]].id : null;
  });
  // MICRO-PT144 · s3Dgraphy MICRO-COL9: the epochs it lives in, computed; the
  // written ones beside them (the edges are not touched)
  const ix = records.some((r) => r.first_epoch) ? provIndex(doc) : null;
  if (ix) for (const r of records) {
    if (!r.first_epoch || !isLifeBearing(byId.get(r.id))) continue;
    const lived = unitLife(ix, r.id).epochs;
    if (lived.length) r.epochs = [...lived];
  }
  return records;
}

/** the unit whose geometry draws `unitId` (`geometry_from` of its record) —
 *  s3Dgraphy `spatiotemporal.geometry_source` */
export function geometrySource(doc: EmDocument, unitId: string): string | null {
  return epochInstances(doc, unitId).find((r) => r.id === unitId)?.geometry_from ?? null;
}

/** the position an instance stands at: the first placement with a transform,
 *  else its own proxy's (`data.transform` of the shape); null = where the file
 *  puts it. A unit (not a find) with a geometry of its own stands where that
 *  geometry is — an old RM bound to it does not move it, as the Space draws it */
export function instanceTransform(doc: EmDocument, r: EpochInstance): { node: string; transform: Record<string, unknown> } | null {
  if (!r.shape || modelSfFor(r.node_type)) for (const p of r.placements) if (p.transform) return { node: p.model, transform: p.transform };
  if (r.shape) {
    const t = (doc.graph.nodes.find((n) => n.id === r.shape)?.data as Record<string, unknown> | undefined)?.transform;
    if (t && typeof t === "object") return { node: r.shape, transform: t as Record<string, unknown> };
  }
  return null;
}

/** the node a new position of this instance is WRITTEN on; null = none yet, a
 *  node is to be made (`planPosition`). A find: its model, as before. A unit: its
 *  own proxy's shape, else its pose — never the RM of an older file, which stays
 *  as it is while the pose made beside it is the one in force (MICRO-PT139 p.3) */
export function positionNode(r: EpochInstance): string | null {
  if (modelSfFor(r.node_type)) return (r.placements.find((p) => p.transform) ?? r.placements[0])?.model ?? r.shape;
  return r.shape ?? r.placements.find((p) => p.node_type === "semantic_shape")?.model ?? null;
}

/** the unit types the instance gesture offers: the source's own first, then
 *  the special finds (an SF today, a VSF in its ancient place, an RSF put back) */
export function instanceTypes(sourceType: string): string[] {
  return [...new Set([sourceType, "SF", "VSF", "RSF"])];
}

export interface InstanceRequest {
  /** the instance the new one is linked to (the one the panel is for) */
  from: string;
  /** its first epoch, and the new one's (top epochs) */
  fromEpoch: string | null;
  epoch: string;
  /** the top epochs, OLDEST first */
  chrono: readonly string[];
  node_type: string;
  name: string;
  /** MICRO-PT98 · the datamodel admits `has_representation_model_sf` from this
   *  type (an SF, and since connections 1.6.80 a VSF, an RSF, a serVSF): the
   *  position goes on an RMSF; else on the unit's proxy (MICRO-PT139). Absent =
   *  asked of the datamodel here (`modelSfFor`). */
  modelSf?: boolean;
  /** the conservation state, "" = none */
  state: string;
  /** the transform of the new position (s3Dgraphy's form), null = none */
  transform: Record<string, unknown> | null;
  /** the resource the geometry instance's proxy is drawn from (the same asset):
   *  a find's model is hatted to it; a pose never is — with a resource it would
   *  be a geometry */
  resource: string | null;
}

export interface InstancePlan {
  nodes: Array<{ key: "$unit" | "$state" | "$model" | "$pose" | "$shape"; node: Omit<EmNode, "id"> }>;
  edges: Array<{ source: string; target: string; edge_type: string }>;
}

/** the position of a unit that has none of its own yet: a find's model (`$model`,
 *  hatted to the same asset), else the pose on its proxy (`$pose` the `geometry`
 *  property, `$shape` the SemanticShape with only the transform) */
export function planPosition(unit: string, name: string, modelSf: boolean, transform: Record<string, unknown>, resource: string | null): InstancePlan {
  if (modelSf) return {
    nodes: [{ key: "$model", node: { node_type: "representation_model_sf", name: `${name}_position`, description: "", data: { transform } } as Omit<EmNode, "id"> }],
    edges: [{ source: unit, target: "$model", edge_type: "has_representation_model_sf" },
      ...(resource ? [{ source: "$model", target: resource, edge_type: "has_linked_resource" }] : [])] };
  return {
    // the property's value is the shape's id (s3Dgraphy `create_geometry_proxy`): given when the nodes are born
    nodes: [{ key: "$shape", node: { node_type: "semantic_shape", name: `${name}_position`, description: "", data: { transform } } as Omit<EmNode, "id"> },
      { key: "$pose", node: { node_type: "property", name: "geometry", description: "", data: { property_type: "geometry", value: "$shape" } } as Omit<EmNode, "id"> }],
    edges: [{ source: unit, target: "$pose", edge_type: "has_property" }, { source: "$pose", target: "$shape", edge_type: "has_semantic_shape" }] };
}

/** what «a new instance in an epoch» writes: `$unit`, `$state`, … stand for the
 *  nodes born */
export function planInstance(req: InstanceRequest): InstancePlan {
  const nodes: InstancePlan["nodes"] = [
    { key: "$unit", node: { node_type: req.node_type, name: req.name, description: "", data: {} } as Omit<EmNode, "id"> },
  ];
  const edges: InstancePlan["edges"] = [{ source: "$unit", target: req.epoch, edge_type: "has_first_epoch" }];
  // the newer changed from the older (connections 1.6.46: «the same capital as
  // an SF found today, as the USD of its collapse, as a US in its Roman place»)
  const iNew = req.chrono.indexOf(req.epoch), iFrom = req.fromEpoch ? req.chrono.indexOf(req.fromEpoch) : -1;
  if (iFrom >= 0 && iNew < iFrom) edges.push({ source: req.from, target: "$unit", edge_type: "changed_from" });
  else edges.push({ source: "$unit", target: req.from, edge_type: "changed_from" });
  if (req.state.trim()) {
    nodes.push({ key: "$state", node: { node_type: "property", name: "conservation_state", description: req.state.trim(),
      data: { property_type: "conservation_state", value: req.state.trim() } } as Omit<EmNode, "id"> });
    edges.push({ source: "$unit", target: "$state", edge_type: "has_property" });
  }
  // the position: the pose on the unit's proxy, or a find's model (planPosition)
  if (req.transform) {
    const p = planPosition("$unit", req.name, req.modelSf ?? modelSfFor(req.node_type), req.transform, req.resource);
    nodes.push(...p.nodes);
    edges.push(...p.edges);
  }
  return { nodes, edges };
}
