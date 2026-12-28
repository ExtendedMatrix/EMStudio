/**
 * MICRO-PT137 (E.D., 27 Dec 2026, 13:00) · THE UNITS VISIBLE IN A MODEL — the
 * reading of s3Dgraphy 1.6.0.dev249 `s3dgraphy.visible_in` (MICRO-COL3), word
 * for word: «RM si lega solo alla sua epoca e l'US è visibile in un modello,
 * microrilievo incluso».
 *
 * A representation model is the model of an EPOCH; a stratigraphic unit is
 * VISIBLE in a 3D model. The graph says it in four ways, each unit once, each
 * with where it is known from (`via`):
 *  · `annotation` — a region `is_on_resource` the model (or its RM, or its
 *    document) read by an extractor a property of the unit rests on;
 *  · `linked_resource` — `unit -has_linked_resource-> model`;
 *  · `documentation` — `unit -has_documentation-> document` carrying the model
 *    or publishing its RM;
 *  · `representation_model` — `unit -has_representation_model-> RM`: the OLD
 *    form, read in older files, written by nothing any more.
 *
 * Only stratigraphic units (the white list is the class hierarchy, not a list
 * of what is not a unit). A unit named and absent is not here (absent-units.ts
 * says it). Tombstones do not count. Read-only and pure: `check-visible-in.mjs`
 * compares it with s3Dgraphy on the same graphs.
 */
import registryRaw from "./assets/node_registry.generated.json";
import { isRemoved } from "./crdt";

interface N { id: string; node_type?: string; name?: unknown; data?: Record<string, unknown> | null; removed?: unknown }
interface E { source: string; target: string; edge_type?: string; attributes?: unknown }
export interface G { nodes: N[]; edges: E[] }

export const VIA = ["annotation", "linked_resource", "documentation", "representation_model"] as const;
export type Via = (typeof VIA)[number];
export interface VisibleUnit { unit: string; name: string; via: Via[]; properties?: string[]; documents?: string[]; rms?: string[] }
export interface ShowingModel { model: string; name: string; via: Via[] }

// ── the class of a node, from the registry ───────────────────────────────────
const CLASSES = (registryRaw as { node_types: Record<string, { parent?: string | null; node_type?: string | null }> }).node_types;
const typesOf = (cls: string): Set<string> => {
  const out = new Set<string>();
  for (const [name, e] of Object.entries(CLASSES)) {
    for (let c: string | null | undefined = name, i = 0; c && i < 20; c = CLASSES[c]?.parent, i++) if (c === cls) { out.add(e.node_type ?? name); break; }
  }
  return out;
};
const UNIT_TYPES = typesOf("StratigraphicNode");
const RM_TYPES = typesOf("RepresentationModelNode");
const DOC_TYPES = typesOf("DocumentNode");
/** a stratigraphic type (finds included), by the class hierarchy */
export const isUnitType = (nt: unknown): boolean => UNIT_TYPES.has(String(nt ?? ""));

const LINKED = "has_linked_resource", DOCUMENTATION = "has_documentation", RM = "has_representation_model", ON = "is_on_resource",
  FROM = "extracted_from", PROVENANCE = "has_data_provenance", COMBINES = "combines", PROPERTY = "has_property";
/** the files a scene draws: a mesh, a tileset, a splat */
const MODEL_FILE = /\.(glb|gltf|obj|ply|fbx|stl|dae|blend|3tz|b3dm|pnts|spz|splat|ksplat|sog|las|laz|e57)$|(^|\/)tileset\.json$|^blend:\/\//i;
const uniq = <T,>(a: T[]): T[] => [...new Set(a)];

export interface VisibleIndex {
  unitsVisibleIn(modelId: string): VisibleUnit[];
  modelsShowing(unitId: string): ShowingModel[];
  /** the ids of the units visible in the model of a representation model (of an
   *  epoch, or of a find): those of each resource it holds and those bound to the
   *  RM itself — it may keep its file in its own `url` — `units_visible_in_rm` */
  unitsVisibleInRm(rmId: string): string[];
  /** the documents of a representation model: those that publish it and those
   *  that hold one of its files — `documents_of_rm` (MICRO-COL6) */
  documentsOfRm(rmId: string): string[];
  /** is it a 3D model — a resource an RM holds, one that says it (`3d_model`), or
   *  whose address does? A unit links its photographs too (`has_linked_resource`):
   *  «Visible in» names models only (MICRO-PT140 p.9a). s3Dgraphy's
   *  `visible_in.is_model` since MICRO-COL9, applied by `modelsShowing`. */
  isModel(id: string): boolean;
  /** the representation models whose file is that model */
  rmsOf(modelId: string): string[];
}
/** One pass over the graph, then both readings: the callers keep it while the document does not change. */
export function visibleIndex(g: G): VisibleIndex {
  const nodes = new Map<string, N>();
  for (const n of g.nodes) if (!n.removed && !isRemoved(n as never)) nodes.set(n.id, n);
  const out = new Map<string, string[]>(), inn = new Map<string, string[]>();
  const push = (m: Map<string, string[]>, k: string, v: string) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
  for (const e of g.edges) {
    if ((e.attributes as { removed?: unknown } | undefined)?.removed || !nodes.has(e.source) || !nodes.has(e.target)) continue;
    push(out, `${e.edge_type}\u0000${e.source}`, e.target);
    push(inn, `${e.edge_type}\u0000${e.target}`, e.source);
  }
  const sources = (id: string, k: string) => inn.get(`${k}\u0000${id}`) ?? [];
  const targets = (id: string, k: string) => out.get(`${k}\u0000${id}`) ?? [];
  const type = (id: string) => String(nodes.get(id)?.node_type ?? "");
  const isUnit = (id: string) => UNIT_TYPES.has(type(id)), isRm = (id: string) => RM_TYPES.has(type(id)), isDoc = (id: string) => DOC_TYPES.has(type(id));
  const nameOf = (id: string) => String(nodes.get(id)?.name || id);

  const memo = new Map<string, VisibleUnit[]>();
  const unitsVisibleIn = (modelId: string): VisibleUnit[] => {
    const hit = memo.get(modelId);
    if (hit) return hit;
    if (!nodes.has(modelId)) return [];
    const list = visible(modelId, sources(modelId, LINKED).filter(isRm));
    memo.set(modelId, list);
    return list;
  };
  const visible = (modelId: string, rms: string[]): VisibleUnit[] => {
    const docs = uniq([...sources(modelId, LINKED).filter(isDoc), ...rms.flatMap((r) => sources(r, RM).filter(isDoc))]);
    const rows = new Map<string, VisibleUnit>();
    const add = (unit: string, via: Via, key?: "properties" | "documents" | "rms", value?: string): void => {
      if (!isUnit(unit)) return;
      let row = rows.get(unit);
      if (!row) rows.set(unit, row = { unit, name: nameOf(unit), via: [] });
      if (!row.via.includes(via)) row.via.push(via);
      if (key && value !== undefined) { const bag = (row[key] ??= []); if (!bag.includes(value)) bag.push(value); }
    };
    for (const place of [modelId, ...rms, ...docs])
      for (const region of sources(place, ON)) for (const x of sources(region, FROM)) for (const head of [x, ...sources(x, COMBINES)])
        for (const prop of sources(head, PROVENANCE)) for (const unit of sources(prop, PROPERTY)) add(unit, "annotation", "properties", prop);
    for (const u of sources(modelId, LINKED)) add(u, "linked_resource");
    for (const d of docs) for (const u of sources(d, DOCUMENTATION)) add(u, "documentation", "documents", d);
    for (const r of rms) for (const u of sources(r, RM)) add(u, "representation_model", "rms", r);
    const list = [...rows.values()];
    for (const row of list) row.via = VIA.filter((v) => row.via.includes(v));
    return list;
  };
  const unitsVisibleInRm = (rmId: string): string[] => {
    if (!isRm(rmId) && type(rmId) !== "representation_model_sf") return [];
    const models = targets(rmId, LINKED).filter((x) => !isDoc(x) && !isRm(x));
    return uniq([...visible(rmId, [rmId]), ...models.flatMap(unitsVisibleIn)].map((r) => r.unit));
  };

  const documentsOfRm = (rmId: string): string[] => {
    const models = targets(rmId, LINKED).filter((x) => !isDoc(x) && !isRm(x));
    return uniq([...sources(rmId, LINKED).filter(isDoc), ...sources(rmId, RM).filter(isDoc),
      ...models.flatMap((m) => sources(m, LINKED).filter(isDoc))]);
  };

  const is3d = (id: string): boolean => {
    const d = nodes.get(id)?.data ?? {};
    return d.resource_type === "3d_model" || d.url_type === "3d_model" || sources(id, LINKED).some(isRm);
  };
  const isModel = (id: string): boolean => {
    if (isRm(id) || is3d(id)) return true;
    const d = nodes.get(id)?.data ?? {};
    return [d.url, d.path, d.resolved_path, nodes.get(id)?.name].some((x) => MODEL_FILE.test(String(x ?? "").split(/[?#]/)[0]));
  };
  const modelsShowing = (unitId: string): ShowingModel[] => {
    if (!isUnit(unitId)) return [];
    const files = (place: string) => targets(place, LINKED).filter((x) => !isDoc(x) && !isRm(x));
    // a document holds its photographs too: only its 3D models
    const modelOfPlace = (place: string): string[] => (isRm(place) ? files(place) : isDoc(place) ? files(place).filter(is3d) : [place]);
    const cand: string[] = [];
    for (const prop of targets(unitId, PROPERTY)) for (const head of targets(prop, PROVENANCE)) for (const x of [head, ...targets(head, COMBINES)])
      for (const region of targets(x, FROM)) for (const place of targets(region, ON)) cand.push(...modelOfPlace(place));
    cand.push(...targets(unitId, LINKED));
    for (const doc of targets(unitId, DOCUMENTATION)) {
      cand.push(...modelOfPlace(doc));
      for (const rm of targets(doc, RM)) if (isRm(rm)) cand.push(...modelOfPlace(rm));
    }
    for (const rm of targets(unitId, RM)) if (isRm(rm)) cand.push(...modelOfPlace(rm));
    const res: ShowingModel[] = [];
    for (const model of uniq(cand)) {
      // MICRO-PT144 · s3Dgraphy MICRO-COL9: a 3D model only — a photograph the
      // unit links, or one it is drawn on, is not one
      if (!isModel(model)) continue;
      const row = unitsVisibleIn(model).find((r) => r.unit === unitId);
      if (row) res.push({ model, name: nameOf(model), via: row.via });
    }
    return res;
  };
  return { unitsVisibleIn, unitsVisibleInRm, documentsOfRm, isModel, modelsShowing, rmsOf: (m) => uniq(sources(m, LINKED).filter(isRm)) };
}
export const unitsVisibleIn = (g: G, modelId: string): VisibleUnit[] => visibleIndex(g).unitsVisibleIn(modelId);
export const modelsShowing = (g: G, unitId: string): ShowingModel[] => visibleIndex(g).modelsShowing(unitId);
