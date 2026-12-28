/**
 * CATENA · the paradata chain of a property, read and grown — pure over the
 * em.json document, mutations through the store (one gesture = one `batch`).
 *
 *     unit ──has_property──▶ property ──has_data_provenance──▶ extractor ──extracted_from──▶ document
 *                                    └──has_data_provenance──▶ combiner ──combines──▶ extractor …
 *
 * Every edge named here is read off the connections datamodel (1.6.27), not
 * invented: `has_property` (with more than one owner since 1.6.23, the heirs
 * marked `attributes.inherited`), `has_data_provenance`, `combines`,
 * `extracted_from` (document, annotation region, and since 1.6.24 a unit),
 * `is_on_resource` (a region on its document or model). Where a reading looked
 * is, for every medium, the datamodel's AnnotationRegion (node datamodel 1.6.10,
 * `geometry_kind`), the 3D kinds with their vertices in `data.coords`.
 *
 * `scripts/check-paradata-chain.mjs` exercises this file in node.
 */
import type { DocumentStore } from "./model";
import { rangeShown } from "./value-range";
import type { EmDocument, EmEdge, EmNode } from "./types";
import {
  COMBINES,
  EXTRACTED_FROM,
  IS_ON_RESOURCE,
  deriveCombinerName,
  initialName,
  nextExtractorOrdinal,
  ordinalTag,
  renameOnAttach,
  sourceOfExtractor,
  type ExtractorSource,
} from "./naming";
import { uuid5 } from "./commands";
import { polylineLength, pyFixed, type GlbKind, type Vec3 } from "./reading-glb";
import { ringsArea, surfaceRegionData, surfaceRegionId, type Ring } from "./surface-rings";
import { glbVolume, volumeOfShape, type MeshVolume, type ShapeVolume } from "./volume";
import nodeDatamodel from "./assets/s3Dgraphy_node_datamodel.json";

export const HAS_PROPERTY = "has_property";
export const HAS_DATA_PROVENANCE = "has_data_provenance";
export const IS_IN_PARADATA_NODEGROUP = "is_in_paradata_nodegroup";
export const HAS_PARADATA_NODEGROUP = "has_paradata_nodegroup";
/** the edge attribute that declares an inheriting owner (s3dgraphy.ownership) */
export const INHERITED_KEY = "inherited";

// ── reading the graph ────────────────────────────────────────────────────────

const isLiveEdge = (e: EmEdge): boolean =>
  !((e.attributes ?? {}) as Record<string, unknown>).removed;
const isLiveNode = (n: EmNode): boolean => !((n.data ?? {}) as Record<string, unknown>).removed;

function edges(doc: EmDocument): EmEdge[] {
  return doc.graph.edges.filter(isLiveEdge);
}
function nodeOf(doc: EmDocument, id: string | undefined): EmNode | undefined {
  return id ? doc.graph.nodes.find((n) => n.id === id && isLiveNode(n)) : undefined;
}
const out = (doc: EmDocument, id: string, type: string): string[] =>
  edges(doc).filter((e) => e.source === id && e.edge_type === type).map((e) => e.target);
const inn = (doc: EmDocument, id: string, type: string): string[] =>
  edges(doc).filter((e) => e.target === id && e.edge_type === type).map((e) => e.source);
const uniq = <T,>(xs: T[]): T[] => [...new Set(xs)];

/** A property's value. ONE place is the true one: `data.value`, s3Dgraphy's
 *  `PropertyNode.value` (the exporter lifts it there, `source_changed` compares
 *  it). `description` is the second place EMStudio also writes
 *  (`setPropertyValue` writes both, together) and the only one some older
 *  files have: it is read when `data.value` is empty — a normalisation on
 *  reading, nothing is rewritten until somebody changes the value
 *  (MICRO-PROPRIETA-PARADATI p.1: «construction_technique» of SU020 has its
 *  value in `data.value` only, and the Inspector, reading `description`, showed
 *  it empty). */
export function propertyValue(p: EmNode | undefined): string {
  if (!p) return "";
  // MICRO-PT144 · a range: the library's text (s3Dgraphy MICRO-COL10)
  const r = rangeShown(p);
  if (r != null) return r;
  const v = ((p.data ?? {}) as Record<string, unknown>).value;
  if (v != null && String(v).trim() !== "") return String(v).trim();
  return String(p.description ?? "").trim();
}

/** the qualia type of the proxy: a property whose payload is a semantic shape */
export const GEOMETRY_PROPERTY_TYPE = "geometry";
/** Is this the geometry (proxy) property of a unit? */
export function isGeometryProperty(p: EmNode | undefined): boolean {
  return p?.node_type === "property" && propertyKey(p) === GEOMETRY_PROPERTY_TYPE;
}

/** What a geometry property's value is. s3Dgraphy (`geometry.proxy`): the value
 *  is a REFERENCE to its semantic shape (`data.value` = the shape's id,
 *  `has_semantic_shape` to it), never numbers. `shape` is that shape (the edge
 *  first, else the id in the value); `empty` when it holds nothing — no convex
 *  shape, no sphere, no file (`data.url`, `has_linked_resource`); `stray` is a
 *  text written in the value that is NOT the shape's reference (a reading copied
 *  there before p.3), shown, never removed by reading it. */
export interface GeometryValue { shape: string | null; shapeName: string; empty: boolean; stray: string | null;
                                 /** the shape's file (its `data.url`, else its linked resource's url) */
                                 file: string | null }
export function geometryValueOf(doc: EmDocument, propertyId: string): GeometryValue {
  const p = nodeOf(doc, propertyId);
  const raw = propertyValue(p);
  const byEdge = out(doc, propertyId, HAS_SEMANTIC_SHAPE).find((id) => nodeOf(doc, id));
  const shape = byEdge ?? (raw && nodeOf(doc, raw)?.node_type === "semantic_shape" ? raw : null);
  const sd = (nodeOf(doc, shape ?? undefined)?.data ?? {}) as Record<string, unknown>;
  const parts = (k: string) => Array.isArray(sd[k]) && (sd[k] as unknown[]).length > 0;
  const res = shape ? out(doc, shape, "has_linked_resource").map((r) => nodeOf(doc, r)).find((r) => !!r) : undefined;
  const url = String(sd.url ?? "").trim() || String(((res?.data ?? {}) as Record<string, unknown>).url ?? "").trim()
    || (res ? String(res.name ?? "") : "");
  const file = url || null;
  const empty = !shape || !(parts("convexshapes") || parts("spheres") || !!file || !!res);
  const stray = raw && raw !== shape && !nodeOf(doc, raw) ? raw : null;
  return { shape, shapeName: String(nodeOf(doc, shape ?? undefined)?.name ?? shape ?? ""), empty, stray, file };
}

/** «Toglila»: the value field of a geometry goes back to the reference to its
 *  shape (and the description that repeated a reading is emptied). An explicit
 *  gesture, one undo step; nothing when there is no shape to refer to. */
export function restoreGeometryValue(store: DocumentStore, propertyId: string): boolean {
  const g = geometryValueOf(store.doc, propertyId);
  const p = store.node(propertyId);
  if (!p || !g.shape || !g.stray) return false;
  store.batch(() => store.updateNode(propertyId, {
    description: "", data: { ...((p.data ?? {}) as Record<string, unknown>), value: g.shape } }));
  return true;
}

/** May «Usa come valore» write this property? Not a geometry: its value is the
 *  reference to its shape, and a reading's text written there would cut the
 *  property off its shape (p.3) — the reading stays in the chain. */
export function takesReadingAsValue(p: EmNode | undefined): boolean {
  return !!p && p.node_type === "property" && !isGeometryProperty(p);
}
/** The name a property is compared by: its qualia type, else its name. */
export function propertyKey(p: EmNode | undefined): string {
  if (!p) return "";
  const t = ((p.data ?? {}) as Record<string, unknown>).property_type;
  return String(t || p.name || "").trim().toLowerCase();
}

/** The properties a node owns (every live `has_property`). */
export function propertiesOf(doc: EmDocument, ownerId: string): string[] {
  return uniq(out(doc, ownerId, HAS_PROPERTY)).filter((id) => nodeOf(doc, id));
}

export interface Owner {
  owner: string;
  edge: EmEdge;
  original: boolean;
  inherited: boolean;
}

/**
 * The owners of a property, the ORIGINAL first — the TS reading of
 * `s3dgraphy.ownership.property_owners`, with its three rules in its order:
 * the edge without `inherited`, else the owner whose paradata group holds the
 * property, else the earliest `created_at`. When none decides, nobody is the
 * original (list order is not a rule).
 */
export function ownersOf(doc: EmDocument, propertyId: string): Owner[] {
  const es = edges(doc).filter((e) => e.edge_type === HAS_PROPERTY && e.target === propertyId);
  const seen = new Set<string>();
  const list: Owner[] = [];
  for (const e of es) {
    if (seen.has(e.source)) continue;
    seen.add(e.source);
    list.push({ owner: e.source, edge: e, original: false,
                inherited: !!((e.attributes ?? {}) as Record<string, unknown>)[INHERITED_KEY] });
  }
  const orig = originalOwner(doc, propertyId, list);
  for (const o of list) o.original = o.owner === orig;
  return list.sort((a, b) => Number(b.original) - Number(a.original));
}

function originalOwner(doc: EmDocument, propertyId: string, list: Owner[]): string | null {
  if (!list.length) return null;
  if (list.length === 1) return list[0].owner;
  const unmarked = list.filter((o) => !o.inherited);
  if (unmarked.length === 1) return unmarked[0].owner;
  const cands = unmarked.length ? unmarked : list;
  const groups = new Set(out(doc, propertyId, IS_IN_PARADATA_NODEGROUP));
  const groupOwners = new Set(edges(doc)
    .filter((e) => e.edge_type === HAS_PARADATA_NODEGROUP && groups.has(e.target))
    .map((e) => e.source));
  const inGroup = cands.filter((o) => groupOwners.has(o.owner));
  if (inGroup.length === 1) return inGroup[0].owner;
  const stamped = cands
    .map((o) => [String(((o.edge.attributes ?? {}) as Record<string, unknown>).created_at ?? ""), o.owner] as const)
    .filter(([ts]) => ts)
    .sort((a, b) => a[0].localeCompare(b[0]));
  if (stamped.length) {
    const first = stamped[0][0];
    const atFirst = new Set(stamped.filter(([ts]) => ts === first).map(([, o]) => o));
    if (atFirst.size === 1) return stamped[0][1];
  }
  return null;
}

/** The provenance of a property: its combiner (if any) and every extractor,
 *  each with the step it hangs from. */
export interface Provenance {
  combiners: string[];
  /** extractors directly under the property */
  direct: string[];
  /** extractors under a combiner, by combiner */
  combined: Map<string, string[]>;
}
export function provenanceOf(doc: EmDocument, propertyId: string): Provenance {
  const prov = uniq(out(doc, propertyId, HAS_DATA_PROVENANCE));
  const typeOf = (id: string) => nodeOf(doc, id)?.node_type;
  const combiners = prov.filter((id) => typeOf(id) === "combiner");
  const direct = prov.filter((id) => typeOf(id) === "extractor");
  const combined = new Map(combiners.map((c) =>
    [c, uniq(out(doc, c, COMBINES)).filter((x) => typeOf(x) === "extractor")] as const));
  return { combiners, direct, combined };
}
/** Every extractor of a property, direct or through a combiner. */
export function extractorsOfProperty(doc: EmDocument, propertyId: string): string[] {
  const p = provenanceOf(doc, propertyId);
  return uniq([...p.direct, ...[...p.combined.values()].flat()]);
}
/** The property an extractor feeds (directly, or through its combiner). */
export function propertyOfExtractor(doc: EmDocument, extractorId: string): string | null {
  const direct = inn(doc, extractorId, HAS_DATA_PROVENANCE)[0];
  if (direct) return direct;
  for (const c of inn(doc, extractorId, COMBINES)) {
    const p = inn(doc, c, HAS_DATA_PROVENANCE)[0];
    if (p) return p;
  }
  return null;
}
export function sourceOf(doc: EmDocument, extractorId: string): ExtractorSource | null {
  return sourceOfExtractor(doc, extractorId);
}

/**
 * MICRO-PT84 (E.D., 19 Dec 2026; s3Dgraphy qualia 1.6.33,
 * `layer_nature.proposal_of`) · the SIGN of a nature of the layer PROPOSED by
 * the genre of the sheet at import: a `layer_nature` property whose
 * `has_data_provenance` reaches an extractor `extracted_from` the very unit
 * that `has_property` it, with no author and no other source. Read from that
 * shape alone (no field in data). `{extractor, unit}` or null.
 */
export function proposalOf(doc: EmDocument, propertyId: string): { extractor: string; unit: string } | null {
  const p = nodeOf(doc, propertyId);
  if (!p || p.node_type !== "property") return null;
  const pt = String(((p.data ?? {}) as Record<string, unknown>).property_type ?? "");
  if (pt !== "layer_nature" && p.name !== "layer_nature") return null;
  const owners = new Set(inn(doc, propertyId, HAS_PROPERTY));
  for (const x of out(doc, propertyId, HAS_DATA_PROVENANCE)) {
    if (nodeOf(doc, x)?.node_type !== "extractor") continue;
    const sources = uniq(out(doc, x, EXTRACTED_FROM));
    if (sources.length === 1 && owners.has(sources[0]) && !out(doc, x, "has_author").length)
      return { extractor: x, unit: sources[0] };
  }
  return null;
}

// ── the place of a reading ───────────────────────────────────────────────────

/**
 * Where a reading looked — ONE node for every medium (E.D. 29 set; s3Dgraphy
 * `annotation/reading.py`, node datamodel 1.6.10): the AnnotationRegionNode the
 * extractor `extracted_from`s, `is_on_resource` the image, text or model it is
 * on, told apart by `data.geometry_kind`:
 *
 *   region2d — a rect or polygon on an image (normalised; the default, and what
 *              every older region is);
 *   passage  — characters start–end of a text plus the quoted words (the W3C
 *              TextPosition + TextQuote pair: the offsets say where, the quote
 *              survives an edit that moves them);
 *   point · line · polyline — on a 3D model. The vertices are IN THE NODE,
 *              `data.coords` (node datamodel 1.6.15, E.D. 30 set: the geometry
 *              divides by origin — the sign of whoever argues is data of the
 *              node), with `vertex_count`, `crs`, and for a measure `length`
 *              computed from them and `unit`. From 7 to 11 ott they were
 *              `readings/<region id>.glb` behind a `generic` SemanticShape;
 *              such a file is migrated when it opens (`reading-files.ts`).
 *
 * `data.geometry` on the extractor is the shape EMStudio wrote from 5 to 7 ott;
 * it is READ here only so an old file shows its readings (s3Dgraphy migrates it
 * to a region when it opens the file), never written again.
 */
export const GEOMETRY_KINDS = ["region2d", "passage", "point", "line", "polyline"] as const;
export type GeometryKind = (typeof GEOMETRY_KINDS)[number];
export const GLB_KINDS: readonly GeometryKind[] = ["point", "line", "polyline"];
export const MEASURE_KINDS: readonly GeometryKind[] = ["line", "polyline"];
export const HAS_SEMANTIC_SHAPE = "has_semantic_shape";
export const DEFAULT_UNIT = "m";
export const DEFAULT_CRS = "local";
export const isGlbKind = (k: string | undefined): k is GlbKind => GLB_KINDS.includes(k as GeometryKind);

export type Geometry =
  | { kind: "region2d"; regionId: string; shape_kind: string; rect?: number[]; points?: number[][]; page: number }
  | { kind: "passage"; regionId: string | null; start: number; end: number; text: string }
  | { kind: GlbKind; regionId: string | null; vertex_count: number; length?: number; unit?: string; crs?: string;
      /** the glb (project-relative) of a region written 7–11 ott, not migrated
       *  yet (no folder, no file): its vertices are there and nowhere else */
      url?: string;
      /** the vertices: the region's `data.coords` (node datamodel 1.6.15), or a
       *  legacy `data.geometry` point's own */
      vertices?: Vec3[] };

/** What a gesture traces, before it is a node. The 3D kinds carry their
 *  vertices, in the frame of the model's glb; they become the region's
 *  `data.coords` (E.D. 30 set: the geometry of whoever argues is data of the node). */
export type TraceGeometry =
  | { kind: "region2d"; shape_kind: "rect" | "polygon"; rect?: number[]; points?: number[][]; page?: number }
  | { kind: "passage"; start: number; end: number; text: string }
  | { kind: GlbKind; vertices: Vec3[] };

/** The region an extractor reads, if it reads one. */
export function regionOfExtractor(doc: EmDocument, extractorId: string): EmNode | null {
  for (const t of out(doc, extractorId, EXTRACTED_FROM)) {
    const r = nodeOf(doc, t);
    if (r?.node_type === "annotation_region") return r;
  }
  return null;
}

/** The glb of a region written 7–11 ott (`has_semantic_shape` → shape `data.url`):
 *  read only by the migration (`reading-files.ts`), never written. */
export function glbUrlOfRegion(doc: EmDocument, regionId: string): string | null {
  for (const s of out(doc, regionId, HAS_SEMANTIC_SHAPE)) {
    const u = ((nodeOf(doc, s)?.data ?? {}) as Record<string, unknown>).url;
    if (typeof u === "string" && u) return u;
  }
  return null;
}

export function geometryOfRegion(doc: EmDocument, r: EmNode): Geometry {
  const d = (r.data ?? {}) as Record<string, unknown>;
  const kind = String(d.geometry_kind || "region2d") as GeometryKind;
  if (kind === "passage")
    return { kind, regionId: r.id, start: Number(d.start ?? 0), end: Number(d.end ?? 0), text: String(d.text ?? "") };
  if (isGlbKind(kind)) {
    const coords = coordsOf(d);
    const url = coords ? null : glbUrlOfRegion(doc, r.id);
    // the length of inline vertices is theirs: computed, never a second number
    const length = coords && MEASURE_KINDS.includes(kind) ? polylineLength(coords)
      : d.length != null ? Number(d.length) : null;
    return { kind, regionId: r.id, vertex_count: coords ? coords.length : Number(d.vertex_count ?? 0),
             ...(length != null ? { length, unit: String(d.unit || DEFAULT_UNIT), crs: String(d.crs || DEFAULT_CRS) } : {}),
             ...(coords ? { vertices: coords } : {}),
             ...(url ? { url } : {}) };
  }
  return { kind: "region2d", regionId: r.id, shape_kind: String(d.shape_kind ?? "rect"),
           ...(Array.isArray(d.rect) ? { rect: d.rect as number[] } : {}),
           ...(Array.isArray(d.points) ? { points: d.points as number[][] } : {}),
           page: Number(d.page ?? 0) };
}

export function geometryOf(doc: EmDocument, extractorId: string): Geometry | null {
  const r = regionOfExtractor(doc, extractorId);
  if (r) return geometryOfRegion(doc, r);
  // a file written 5–7 ott, not reopened by s3Dgraphy yet: read, never written
  const g = ((nodeOf(doc, extractorId)?.data ?? {}) as Record<string, unknown>).geometry as
    Record<string, unknown> | undefined;
  if (g?.kind === "passage")
    return { kind: "passage", regionId: null, start: Number(g.start ?? 0), end: Number(g.end ?? 0), text: String(g.text ?? "") };
  if (g?.kind === "point3d" && Array.isArray(g.p) && g.p.length === 3)
    return { kind: "point", regionId: null, vertex_count: 1,
             vertices: [(g.p as number[]).map(Number) as Vec3] };
  return null;
}

/** A region's `data.coords`, when they are a list of [x, y, z]. */
export function coordsOf(d: Record<string, unknown> | undefined): Vec3[] | null {
  const c = d?.coords;
  if (!Array.isArray(c) || !c.length) return null;
  const out: Vec3[] = [];
  for (const p of c) {
    if (!Array.isArray(p) || p.length !== 3 || !p.every((v) => typeof v === "number" && Number.isFinite(v))) return null;
    out.push([p[0], p[1], p[2]]);
  }
  return out;
}

/** How many vertices a 3D region may carry in `data.coords` — the node
 *  datamodel's `AnnotationRegionNode.coords.inline_max_vertices` (500), never a
 *  constant here. */
export function inlineMaxVertices(): number {
  const spec = (nodeDatamodel as unknown as {
    visualization_nodes?: { AnnotationRegionNode?: { coords?: { inline_max_vertices?: number } } };
  }).visualization_nodes?.AnnotationRegionNode?.coords?.inline_max_vertices;
  return typeof spec === "number" && spec > 0 ? spec : Infinity;
}

/**
 * `api.measure` in the client, over the node (count and length from
 * `data.coords`; for a region of 7–11 ott, the cached numbers): `value` is what «Usa come valore» writes — `"1.234 m"`, s3Dgraphy's
 * `f"{length:.3f} {unit}"` — and null for what measures nothing.
 */
export function measureOf(doc: EmDocument, regionId: string): {
  region_id: string; geometry_kind: GeometryKind; vertex_count: number | null;
  length: number | null; unit: string | null; crs: string | null; value: string | null;
  /** MICRO-PT131 · a volume: s3Dgraphy's `volume`, `volume_unit`, `volume_parts` */
  volume?: number | null; volume_unit?: string; volume_parts?: ShapeVolume;
  /** …the shape's geometry is a .glb: measured from the file (`measureVolumeFile`), only if closed */
  volume_glb?: { shape: string; url: string };
} | null {
  const r = nodeOf(doc, regionId);
  if (r?.node_type !== "annotation_region") return null;
  const d = (r.data ?? {}) as Record<string, unknown>;
  const kind = String(d.geometry_kind || "region2d") as GeometryKind;
  // count and length from data.coords, as `api.measure`; a legacy region's cache
  const coords = isGlbKind(kind) ? coordsOf(d) : null;
  const length = coords && MEASURE_KINDS.includes(kind) ? polylineLength(coords)
    : d.length == null ? null : Number(d.length);
  const unit = d.unit == null ? (length != null ? DEFAULT_UNIT : null) : String(d.unit);
  // MICRO-PT128 p.5 · the point and the surface, as `api.measure` (PL07, PT12,
  // 1.6.93): a single point's value is its elevation with its frame — «412.305 m
  // (EPSG:3844)» for a world CRS or a georeferenced graph (y + shift_z), «1.210 m
  // (local)» otherwise; a surface's is its area, every ring's (islands less
  // holes), «0.512 m2». MICRO-PT131 · a volume: the SemanticShape it reaches,
  // its convex hulls and spheres summed (`volume_of_shape`), «8.000 m3».
  let value: string | null = MEASURE_KINDS.includes(kind) && length != null ? `${pyFixed(length, 3)} ${unit || DEFAULT_UNIT}` : null;
  const raw = Array.isArray(d.coords) ? (d.coords as unknown[]).filter((p): p is number[] => Array.isArray(p) && p.length >= 3).map((p) => p.map(Number) as Vec3) : [];
  if ((kind as string) === "point" && raw.length === 1) {
    const crs = d.crs == null ? "" : String(d.crs).trim();
    if (crs && crs.toLowerCase() !== "local") value = `${pyFixed(raw[0][2], 3)} m (${crs})`;
    else {
      const geo = geoAnchorOf(doc);
      value = geo ? `${pyFixed(raw[0][1] + geo.shift_z, 3)} m (EPSG:${geo.epsg})` : `${pyFixed(raw[0][1], 3)} m (local)`;
    }
  } else if ((kind as string) === "surface" && raw.length >= 3) {
    const rings = Array.isArray(d.rings) && (d.rings as unknown[]).length > 1 ? (d.rings as Ring[]) : [raw as Ring];
    value = `${pyFixed(ringsArea(rings), 3)} m2`;
  } else if ((kind as string) === "surface" && d.area != null) value = `${pyFixed(Number(d.area), 3)} m2`;
  let vol: { volume?: number | null; volume_unit?: string; volume_parts?: ShapeVolume; volume_glb?: { shape: string; url: string } } = {};
  if ((kind as string) === "volume") {
    // s3Dgraphy `_semantic_shape_of`: the first shape the region reaches
    const shapeId = out(doc, regionId, HAS_SEMANTIC_SHAPE).find((t) => nodeOf(doc, t)) ?? null;
    const shape = shapeId ? nodeOf(doc, shapeId) : undefined;
    if (shape) {
      const sd = (shape.data ?? {}) as Record<string, unknown>;
      const parts = volumeOfShape(sd);
      const url = parts.hulls || parts.spheres ? null : shapeGlbUrl(doc, shape);
      if (url) {
        // [scelta PT131] no hull, no sphere, a .glb: the file says (closed or why not);
        // s3Dgraphy would write «0.000 m3» here — said in the report
        vol = { volume: null, volume_unit: "m3", volume_glb: { shape: shape.id, url } };
      } else {
        vol = { volume: parts.volume, volume_unit: "m3", volume_parts: parts };
        value = `${pyFixed(parts.volume, 3)} m3`;
      }
    }
  }
  return { region_id: regionId, geometry_kind: kind,
           vertex_count: coords ? coords.length : d.vertex_count == null ? null : Number(d.vertex_count),
           length, unit, crs: d.crs == null ? null : String(d.crs),
           value, ...vol };
}

/** MICRO-PT131 · the measure of a volume whose shape is a .glb: the file read
 *  (`read`: project-relative url → bytes, null when unreachable) and measured
 *  only if its surface is closed. `why` is the i18n key that says why not
 *  (with `vars`); `overlap` is said when the parts (or the shells) are summed.
 *  Any other region: `measureOf` as it is. */
export async function measureVolumeFile(doc: EmDocument, regionId: string,
                                        read: (url: string) => Promise<Uint8Array | null>): Promise<(NonNullable<ReturnType<typeof measureOf>> & {
  volume_file?: MeshVolume | { closed: false; volume: null; why: "no_file" };
  why?: { key: string; vars: Record<string, string | number> } | null; overlap?: boolean;
}) | null> {
  const m = measureOf(doc, regionId);
  if (!m) return null;
  if (!m.volume_glb) return { ...m, overlap: !!m.volume_parts?.overlap_not_removed, why: null };
  const url = m.volume_glb.url;
  const bytes = await read(url).catch(() => null);
  if (!bytes) return { ...m, volume_file: { closed: false, volume: null, why: "no_file" }, why: { key: "measure.vol.noFile", vars: { url } } };
  const r = glbVolume(bytes);
  if (r.closed) return { ...m, volume: r.volume, value: `${pyFixed(r.volume, 3)} m3`, volume_file: r, overlap: r.overlap_not_removed, why: null };
  const KEY: Record<string, string> = { open: "measure.vol.open", non_manifold: "measure.vol.nonManifold", not_oriented: "measure.vol.notOriented",
                                        no_triangles: "measure.vol.noTriangles", unreadable: "measure.vol.unreadable" };
  return { ...m, value: null, volume_file: r, why: { key: KEY[r.why], vars: { url, n: r.boundary_edges ?? 0, why: r.detail ?? "" } } };
}

/** MICRO-PT131 · the .glb of a SemanticShape: its `proxy_model` resource
 *  (`has_linked_resource`, connections 1.6.28), else the legacy `data.url`. */
export function shapeGlbUrl(doc: EmDocument, shape: EmNode): string | null {
  for (const r of out(doc, shape.id, "has_linked_resource")) {
    const n = nodeOf(doc, r);
    const u = (n as { url?: unknown } | undefined)?.url ?? ((n?.data ?? {}) as Record<string, unknown>).url;
    if (typeof u === "string" && u.trim()) return u.trim();
  }
  const legacy = ((shape.data ?? {}) as Record<string, unknown>).url;
  return typeof legacy === "string" && legacy.trim() ? legacy.trim() : null;
}

/** s3Dgraphy `api._geo_anchor`: the graph's GeoPositionNode (`geo_<graph id>`
 *  first, else the first), only when it declares an EPSG — never a default */
function geoAnchorOf(doc: EmDocument): { epsg: number; shift_z: number } | null {
  const g = (doc as unknown as { graph?: { id?: string; graph_id?: string; nodes?: EmNode[] } }).graph;
  const geos = (g?.nodes ?? []).filter((n) => n.node_type === "geo_position");
  if (!geos.length) return null;
  const n = geos.find((x) => x.id === `geo_${g?.id ?? g?.graph_id ?? ""}`) ?? geos[0];
  const data = (n.data ?? {}) as Record<string, unknown>;
  if (data.epsg == null || data.epsg === "") return null;
  return { epsg: parseInt(String(data.epsg), 10), shift_z: Number(data.shift_z) || 0 };
}

/** The measure's text, for a line or a polyline. */
export function measureText(g: Geometry | null): string {
  if (!g || !MEASURE_KINDS.includes(g.kind) || !("length" in g) || g.length == null) return "";
  return `${pyFixed(g.length, 3)} ${g.unit || DEFAULT_UNIT}`;
}

/** What a reading found — the text the next step can take as a value. A point's
 *  height is its z, from its coords (`vertices` supplies them for a region of
 *  7–11 ott whose glb was read but not migrated). */
export function resultOf(doc: EmDocument, extractorId: string,
                         vertices?: (regionId: string) => Vec3[] | null): string {
  const g = geometryOf(doc, extractorId);
  const x = nodeOf(doc, extractorId);
  const own = String(((x?.data ?? {}) as Record<string, unknown>).result ?? "").trim();
  if (own) return own;
  if (!g) return "";
  if (g.kind === "passage") return g.text;
  if (g.kind === "line" || g.kind === "polyline") return measureText(g);
  if (g.kind === "point") {
    const v = g.vertices ?? (g.regionId && vertices ? vertices(g.regionId) : null);
    return v?.length === 1 ? `z ${v[0][2].toFixed(2)} m` : "";
  }
  if (g.kind === "region2d" && g.rect) return `${Math.round(g.rect[2] * 100)}% × ${Math.round(g.rect[3] * 100)}%`;
  return "";
}

// ── ids: the ones s3Dgraphy derives, so the bridge and the client agree ──────

/** `uuid5(NAMESPACE_URL, "https://w3id.org/em/annotation")` — s3dgraphy
 *  `annotation.paradata._ANNOT_NAMESPACE`. */
const NAMESPACE_URL = "6ba7b811-9dad-11d1-80b4-00c04fd430c8";
export const ANNOT_NAMESPACE = uuid5(NAMESPACE_URL, "https://w3id.org/em/annotation");

/** The selector string of a region2d or a passage — `AnnotationRegionNode.selector()`. */
function selectorOf(g: TraceGeometry): string {
  if (g.kind === "passage") return `char=${g.start},${g.end}`;
  if (g.kind !== "region2d") return "";
  if (g.shape_kind === "rect") return "xywh=percent:" + (g.rect ?? []).map((v) => pyFixed(v * 100, 6)).join(",");
  return `polygon(percent:${(g.points ?? []).map(([x, y]) => `${pyFixed(x * 100, 6)},${pyFixed(y * 100, 6)}`).join(" ")})`;
}

/** The region's id — `reading._region_key` through `_stable_id`: the same
 *  reading on the same thing is the same node, in Python and here. */
export function readingRegionId(onId: string | null, g: TraceGeometry): string {
  const on = onId ?? "";
  let key: string;
  if (g.kind === "region2d") key = `region|${on}|${g.page ?? 0}|${selectorOf(g)}`;
  else if (g.kind === "passage") key = `passage|${on}|${selectorOf(g)}|${g.text ?? ""}`;
  else key = `${g.kind}|${on}|${g.vertices.map((p) => p.map((v) => pyFixed(v, 6)).join(",")).join(";")}`;
  return uuid5(ANNOT_NAMESPACE, key);
}

/** The extractors that read a document — directly, or through one of its regions. */
export function readingsOfDocument(doc: EmDocument, documentId: string): string[] {
  const direct = inn(doc, documentId, EXTRACTED_FROM);
  const regions = inn(doc, documentId, IS_ON_RESOURCE)
    .filter((r) => nodeOf(doc, r)?.node_type === "annotation_region");
  const viaRegion = regions.flatMap((r) => inn(doc, r, EXTRACTED_FROM));
  return uniq([...direct, ...viaRegion]).filter((x) => nodeOf(doc, x)?.node_type === "extractor");
}

// ── the paradata group ───────────────────────────────────────────────────────

/** The paradata group of an owner (`has_paradata_nodegroup`), if it has one. */
export function paradataGroupOf(doc: EmDocument, ownerId: string): string | null {
  return out(doc, ownerId, HAS_PARADATA_NODEGROUP)[0] ?? null;
}
/** The group the chain of a property lives in: its original owner's. */
function chainGroup(doc: EmDocument, propertyId: string): string | null {
  const inGroup = out(doc, propertyId, IS_IN_PARADATA_NODEGROUP)[0];
  if (inGroup) return inGroup;
  const orig = ownersOf(doc, propertyId).find((o) => o.original)?.owner;
  return orig ? paradataGroupOf(doc, orig) : null;
}

// ── growing the chain ────────────────────────────────────────────────────────

/**
 * «Eredita da…» — the candidates: the properties of OTHER units this owner does
 * not have yet, those with the same name as one of its own first (the case the
 * gesture exists for: the USV/s taking the material of the US it completes).
 * Declared, never automatic: this only lists.
 */
export function inheritCandidates(
  doc: EmDocument,
  ownerId: string,
  isUnit: (t: string | undefined) => boolean,
): Array<{ unitId: string; propertyId: string; sameName: boolean }> {
  const mine = new Set(propertiesOf(doc, ownerId));
  const mineKeys = new Set([...mine].map((p) => propertyKey(nodeOf(doc, p))));
  const outList: Array<{ unitId: string; propertyId: string; sameName: boolean }> = [];
  for (const u of doc.graph.nodes) {
    if (u.id === ownerId || !isLiveNode(u) || !isUnit(u.node_type)) continue;
    for (const p of propertiesOf(doc, u.id)) {
      if (mine.has(p)) continue;
      outList.push({ unitId: u.id, propertyId: p, sameName: mineKeys.has(propertyKey(nodeOf(doc, p))) });
    }
  }
  const nm = (id: string) => String(nodeOf(doc, id)?.name ?? id);
  return outList.sort((a, b) => Number(b.sameName) - Number(a.sameName)
    || nm(a.unitId).localeCompare(nm(b.unitId), undefined, { numeric: true })
    || nm(a.propertyId).localeCompare(nm(b.propertyId)));
}

/**
 * Declare that `ownerId` instantiates an existing property: one more
 * `has_property`, with `attributes.inherited = true` — s3dgraphy
 * `ownership.inherit_property`, same rule: idempotent, refused on a property
 * with no owner yet, the property is not copied and stays in its original
 * owner's group. One undo step.
 */
export function inheritProperty(store: DocumentStore, ownerId: string, propertyId: string): EmEdge {
  const doc = store.doc;
  const already = edges(doc).find((e) => e.edge_type === HAS_PROPERTY && e.source === ownerId && e.target === propertyId);
  if (already) return already;
  if (!ownersOf(doc, propertyId).length)
    throw new Error(`property '${propertyId}' has no owner yet: nothing to inherit from`);
  return store.batch(() => store.addEdge(ownerId, propertyId, HAS_PROPERTY, { [INHERITED_KEY]: true }));
}

/** Where a new reading reads from. */
export type ReadingSource =
  | { kind: "document"; id: string }
  | { kind: "unit"; id: string }
  /** FONTE · another unit's property, read as a source: the MASTER, in its
   *  own unit (connections 1.6.37; the view draws its instance) */
  | { kind: "property"; id: string }
  | { kind: "new-document"; name?: string; description?: string; data?: Record<string, unknown> };

export interface NewReading {
  extractorId: string;
  sourceId: string;
  /** set when THIS reading made the combiner (the property's second source) */
  combinerCreated: string | null;
  /** the combiner the reading hangs under, new or old */
  combinerId: string | null;
  /** extractors moved under the new combiner (the direct ones before) */
  moved: string[];
  /** set when the reading minted its document */
  documentCreated: string | null;
}

/**
 * «+ lettura» — a new extractor for a property, from a source. ONE undo step
 * that holds everything the gesture means:
 *   · the document, when the source is «Nuovo documento…» (named `D.<n>`);
 *   · the extractor, `has_data_provenance` from the property (or `combines` from
 *     its combiner), `extracted_from` the source, named by NAME1 from it
 *     (`<fonte>.<ordinale>`; `Temp<n>` if the source has no name);
 *   · THE SECOND SOURCE: when the property already had a direct extractor and
 *     no combiner, a combiner `C.<n>` is created, the direct extractors move
 *     under it (`combines`), and the property's provenance becomes the combiner;
 *   · every new node joins the chain's paradata group, when there is one.
 */
export function addReading(
  store: DocumentStore,
  propertyId: string,
  source: ReadingSource,
  opts: { extractorData?: Record<string, unknown>; description?: string } = {},
): NewReading {
  return store.batch(() => {
    const doc = store.doc;
    const group = chainGroup(doc, propertyId);
    const join = (id: string) => { if (group) store.addEdge(id, group, IS_IN_PARADATA_NODEGROUP); };
    let sourceId: string;
    let documentCreated: string | null = null;
    if (source.kind === "new-document") {
      sourceId = store.newId();
      store.addNode({ id: sourceId, node_type: "document",
        name: source.name?.trim() || initialName(doc, "document") || "D.1",
        description: source.description ?? "",
        ...(source.data ? { data: { ...source.data } } : {}) } as EmNode);
      documentCreated = sourceId;
      join(sourceId);
    } else sourceId = source.id;

    const extractorId = store.newId();
    store.addNode({ id: extractorId, node_type: "extractor",
      name: initialName(doc, "extractor") ?? "Temp1",
      description: opts.description ?? "",
      ...(opts.extractorData ? { data: { ...opts.extractorData } } : {}) } as EmNode);
    const hung = hangUnder(store, propertyId, extractorId, join);
    store.addEdge(extractorId, sourceId, EXTRACTED_FROM);
    const renamed = renameOnAttach(doc, extractorId);
    if (renamed) store.updateNode(extractorId, { name: renamed });
    join(extractorId);
    return { extractorId, sourceId, ...hung, documentCreated };
  });
}

/**
 * MICRO-PROPRIETA-PARADATI p.5 · «link this property to a document»: in EM
 * there is always the extractor in between — property → extractor
 * (`has_data_provenance`, or under its combiner when it is the second source)
 * → document (`extracted_from`). ONE undo step: `addReading` from the document,
 * the text the person wrote as the extractor's description, and the name they
 * gave when it is not the one the naming rule chose (`<document>.<NN>`).
 */
export function extractBetween(
  store: DocumentStore,
  propertyId: string,
  documentId: string,
  opts: { name?: string; description?: string } = {},
): NewReading {
  return store.batch(() => {
    const r = addReading(store, propertyId, { kind: "document", id: documentId },
                         { description: opts.description ?? "" });
    const want = opts.name?.trim();
    if (want && want !== String(store.node(r.extractorId)?.name ?? ""))
      store.updateNode(r.extractorId, { name: want });
    return r;
  });
}

/** The name the extractor `extractBetween` makes would take from the naming
 *  rule (`<document>.<NN>`), for the form that asks it. */
export function nextExtractorNameFor(doc: EmDocument, documentId: string): string {
  const d = nodeOf(doc, documentId);
  const n = String(d?.name ?? "").trim();
  return n ? `${n}.${ordinalTag(nextExtractorOrdinal(doc, n))}` : (initialName(doc, "extractor") ?? "Temp1");
}

/** The extractor under the property: `has_data_provenance`, or `combines` from
 *  its combiner — and THE SECOND SOURCE (the property had a direct extractor
 *  and no combiner: a combiner `C.<n>` is made and the direct ones move under
 *  it). The one rule `addReading` and `linkExtraction` share. Inside a batch. */
function hangUnder(store: DocumentStore, propertyId: string, extractorId: string,
                   join: (id: string) => void): { combinerCreated: string | null; combinerId: string | null; moved: string[] } {
  const doc = store.doc;
  const prov = provenanceOf(doc, propertyId);
  let combinerId = prov.combiners[0] ?? null;
  let combinerCreated: string | null = null;
  const moved: string[] = [];
  if (!combinerId && prov.direct.length) {
    combinerId = store.newId();
    store.addNode({ id: combinerId, node_type: "combiner", name: deriveCombinerName(doc),
                    description: "" } as EmNode);
    combinerCreated = combinerId;
    join(combinerId);
    for (const x of prov.direct) {
      const e = edges(doc).find((ed) => ed.edge_type === HAS_DATA_PROVENANCE
        && ed.source === propertyId && ed.target === x);
      if (e) store.deleteEdge(e);
      store.addEdge(combinerId, x, COMBINES);
      moved.push(x);
    }
    store.addEdge(propertyId, combinerId, HAS_DATA_PROVENANCE);
  }
  if (combinerId) store.addEdge(combinerId, extractorId, COMBINES);
  else store.addEdge(propertyId, extractorId, HAS_DATA_PROVENANCE);
  return { combinerCreated, combinerId, moved };
}

/**
 * MICRO-VIEWER-UNICO p.4 · AN EXTRACTION BORN IN THE VIEWER: a mark on the
 * document (a point, a plane, a line on its model) is already a reading of it,
 * before anybody says which property it feeds. ONE undo step: the extractor
 * (`extracted_from` the document, named `<document>.<NN>` by the naming rule),
 * its region (`setReadingGeometry`, the coordinates in the model's frame as the
 * datamodel says, plus `regionData`: what was read and its value), and `data.result` — the
 * value read, which `resultOf` gives back and «Usa come valore» writes.
 * The property comes later, with «Interpretazione» (`linkExtraction`).
 */
export function addFreeExtraction(
  store: DocumentStore,
  documentId: string,
  trace: TraceGeometry,
  opts: { regionData?: Record<string, unknown>; result?: string; description?: string;
          /** MICRO-PX6 · the resource the place is ON (a representation model of
           *  the document, as `proxy_from_points` writes it); absent: the document */
          on?: string | null;
          /** MICRO-PX6 · more of the extractor's data (`purpose`…), beside `result` */
          data?: Record<string, unknown> } = {},
): { extractorId: string; regionId: string } | null {
  if (!store.node(documentId)) return null;
  return store.batch(() => {
    const doc = store.doc;
    const extractorId = store.newId();
    const xdata = { ...(opts.data ?? {}), ...(opts.result ? { result: opts.result } : {}) };
    store.addNode({ id: extractorId, node_type: "extractor",
      name: initialName(doc, "extractor") ?? "Temp1",
      description: opts.description ?? "",
      ...(Object.keys(xdata).length ? { data: xdata } : {}) } as EmNode);
    store.addEdge(extractorId, documentId, EXTRACTED_FROM);
    const renamed = renameOnAttach(doc, extractorId);
    if (renamed) store.updateNode(extractorId, { name: renamed });
    const on = opts.on && store.node(opts.on) ? opts.on : documentId;
    const placed = setReadingGeometry(store, extractorId, on, trace, opts.regionData);
    return placed ? { extractorId, regionId: placed.regionId } : null;
  });
}

/** «Interpretazione» on an extraction that feeds nothing yet: it becomes a
 *  source of the property (the second source makes the combiner, as `addReading`).
 *  One undo step; nothing when it already feeds that property. */
export function linkExtraction(store: DocumentStore, propertyId: string, extractorId: string): boolean {
  if (!store.node(propertyId) || !store.node(extractorId)) return false;
  if (propertyOfExtractor(store.doc, extractorId) === propertyId) return false;
  store.batch(() => {
    const group = chainGroup(store.doc, propertyId);
    const join = (id: string) => { if (group && !store.hasEdge(id, group, IS_IN_PARADATA_NODEGROUP)) store.addEdge(id, group, IS_IN_PARADATA_NODEGROUP); };
    hangUnder(store, propertyId, extractorId, join);
    join(extractorId);
  });
  return true;
}

/** The reading's description (the extractor's `description`). */
export function setReadingDescription(store: DocumentStore, extractorId: string, text: string): void {
  const x = store.node(extractorId);
  if (!x || String(x.description ?? "") === text) return;
  store.updateNode(extractorId, { description: text });
}

/** What placing a reading made. */
export interface PlacedReading {
  extractorId: string;
  regionId: string;
  onId: string | null;
  geometry_kind: GeometryKind;
  /** the 3D kinds: the vertices now in the region's `data.coords` */
  vertices: Vec3[] | null;
  /** regions this reading no longer reads (its place moved) */
  replaced: string[];
}

/**
 * Fix where a reading looked: `api.place_reading` in the client, ONE undo step.
 *
 *   · an `annotation_region` with `data.geometry_kind` and its fields (region2d:
 *     the selector; passage: start, end, text; point/line/polyline: `coords`
 *     = the vertices in the model's glTF frame, `vertex_count`, `crs` `local`,
 *     and for a measure `length` computed from the coords and unit `m`), plus
 *     `resource_id`; id = s3Dgraphy's uuid5, so a replay is the same node —
 *     the data is `AnnotationRegionNode.data` key for key (node datamodel
 *     1.6.15, `check-paradata-chain`);
 *   · `extracted_from` extractor → region, `is_on_resource` region → the
 *     document (image, text or 3D model) it is on.
 *
 * No file, no shape: until 11 ott the 3D vertices went to a glb behind a
 * semantic_shape. More than `inlineMaxVertices()` is not a trace a hand makes;
 * s3Dgraphy puts such a path in a file resource, and here it is refused.
 *
 * Placing again MOVES the reading (its `extracted_from` to the old region goes).
 * s3Dgraphy keeps the old region; here a region nobody reads any more is removed
 * with its shape — the gesture is «trace again», and an orphan would be a node
 * nobody can reach from the chain. A legacy `data.geometry` leaves the extractor.
 */
export function setReadingGeometry(
  store: DocumentStore,
  extractorId: string,
  onId: string | null,
  trace: TraceGeometry | { kind: "region"; shape_kind: "rect" | "polygon"; rect?: number[]; points?: number[][]; page?: number }
    | { kind: "point3d"; p: Vec3 },
  /** MICRO-VIEWER-UNICO p.4 · more of the region's data (what was read: its
   *  kind, its value, a plane), written when the region is made */
  regionData?: Record<string, unknown>,
): PlacedReading | null {
  const g: TraceGeometry = trace.kind === "region" ? { ...trace, kind: "region2d" }
    : trace.kind === "point3d" ? { kind: "point", vertices: [trace.p] } : trace;
  if (isGlbKind(g.kind)) {
    const v = (g as { vertices: Vec3[] }).vertices;
    const least = g.kind === "point" ? 1 : 2;
    if (!Array.isArray(v) || v.length < least || (g.kind === "line" && v.length !== 2))
      throw new Error(`a ${g.kind} needs ${g.kind === "line" ? "exactly 2" : `at least ${least}`} vertices`);
    if (v.length > inlineMaxVertices())
      throw new Error(`${v.length} vertices exceed coords.inline_max_vertices (${inlineMaxVertices()}): a path like that is a file`);
  }
  return store.batch(() => {
    const x = store.node(extractorId);
    if (!x) return null;
    const on = onId && store.node(onId) ? onId : null;
    const regionId = readingRegionId(onId, g);
    const kind = g.kind;
    let vertices: Vec3[] | null = null;
    if (!store.node(regionId)) {
      const data: Record<string, unknown> = { geometry_kind: kind };
      if (g.kind === "region2d") {
        data.shape_kind = g.shape_kind;
        data.page = g.page ?? 0;
        if (g.rect) data.rect = g.rect;
        if (g.points) data.points = g.points;
      } else if (g.kind === "passage") {
        Object.assign(data, { start: g.start, end: g.end, text: g.text ?? "" });
      } else {
        const coords = g.vertices.map((p) => [Number(p[0]), Number(p[1]), Number(p[2])] as Vec3);
        data.coords = coords;
        data.vertex_count = coords.length;
        if (MEASURE_KINDS.includes(kind))
          Object.assign(data, { length: polylineLength(coords), unit: DEFAULT_UNIT });
        data.crs = DEFAULT_CRS;
      }
      if (onId) data.resource_id = onId;
      if (regionData) for (const [k, v] of Object.entries(regionData)) if (!(k in data)) data[k] = v;
      store.addNode({ id: regionId, node_type: "annotation_region",
                      name: `${String(x.name ?? extractorId)} · ${kind}`, description: "", data } as EmNode);
    }
    if (g.kind === "point" || g.kind === "line" || g.kind === "polyline")
      vertices = g.vertices.map((p) => [Number(p[0]), Number(p[1]), Number(p[2])] as Vec3);
    const replaced = moveReadingTo(store, extractorId, regionId, on);
    return { extractorId, regionId, onId: on, geometry_kind: kind, vertices, replaced };
  });
}

/** the reading now reads `regionId` (on `on`): off every other region it read —
 *  a region nobody reads any more removed with its shape —, its legacy
 *  `data.geometry` gone. Inside the caller's batch. */
function moveReadingTo(store: DocumentStore, extractorId: string, regionId: string, on: string | null): string[] {
  const doc = store.doc;
  const replaced: string[] = [];
  for (const e of edges(doc).filter((ed) => ed.source === extractorId && ed.edge_type === EXTRACTED_FROM
                                            && ed.target !== regionId)) {
    if (nodeOf(doc, e.target)?.node_type !== "annotation_region") continue;
    store.deleteEdge(e);
    replaced.push(e.target);
  }
  for (const r of replaced) {
    if (inn(store.doc, r, EXTRACTED_FROM).length) continue;       // somebody else still reads it
    for (const sh of out(store.doc, r, HAS_SEMANTIC_SHAPE))
      if (inn(store.doc, sh, HAS_SEMANTIC_SHAPE).length === 1) store.deleteNode(sh);
    store.deleteNode(r);
  }
  if (!store.hasEdge(extractorId, regionId, EXTRACTED_FROM)) store.addEdge(extractorId, regionId, EXTRACTED_FROM);
  if (on && !store.hasEdge(regionId, on, IS_ON_RESOURCE)) store.addEdge(regionId, on, IS_ON_RESOURCE);
  const data = { ...((store.node(extractorId)?.data ?? {}) as Record<string, unknown>) };
  if (data.geometry) { delete data.geometry; store.updateNode(extractorId, { data }); }
  return replaced;
}

/**
 * MICRO-PT129 · the place of an areal's reading: a SURFACE region of one ring
 * or of several (node datamodel 1.6.93, `data.rings`), as `place_reading`
 * writes it — the data key for key and the id (`surface-rings.ts`), so a replay
 * by s3Dgraphy finds the same node. The reading moves to it (`moveReadingTo`);
 * ONE undo step (or the caller's batch). The rings must already be writable
 * (`writableRings`): one surface, at most `inlineMax()` vertices.
 */
export function setSurfaceReading(store: DocumentStore, extractorId: string, onId: string | null, rings: Ring[]): { regionId: string; replaced: string[] } | null {
  if (!rings.length || rings.some((r) => r.length < 3)) throw new Error("a surface needs rings of at least 3 vertices");
  const total = rings.reduce((s, r) => s + r.length, 0);
  if (total > inlineMaxVertices())
    throw new Error(`${total} vertices exceed coords.inline_max_vertices (${inlineMaxVertices()}): a place like that is a file`);
  return store.batch(() => {
    const x = store.node(extractorId);
    if (!x) return null;
    const on = onId && store.node(onId) ? onId : null;
    const regionId = surfaceRegionId(onId, rings);
    if (!store.node(regionId))
      store.addNode({ id: regionId, node_type: "annotation_region", name: `${String(x.name ?? extractorId)} · surface`,
                      description: "", data: surfaceRegionData(onId, rings) } as EmNode);
    return { regionId, replaced: moveReadingTo(store, extractorId, regionId, on) };
  });
}

/** «Usa come valore»: the reading's result becomes the property's value — for a
 *  line or a polyline the measure, `api.measure(...).value`. */
export function useAsValue(store: DocumentStore, extractorId: string,
                           vertices?: (regionId: string) => Vec3[] | null): string | null {
  const p = propertyOfExtractor(store.doc, extractorId);
  const v = resultOf(store.doc, extractorId, vertices);
  if (!p || !v || !takesReadingAsValue(store.node(p))) return null;
  store.batch(() => store.setPropertyValue(p, v));
  return p;
}

/**
 * `api.validate["info"]` in the client — `s3dgraphy.diagnostics.
 * extraction_source_hints`, same rule: one record per (extractor, unit,
 * property) where the extractor reads FROM a unit (connections 1.6.24) that has
 * no property of the same key (`property_type`, else name) as a property the
 * extractor feeds, directly or through a combiner. Read-only.
 */
export function extractionSourceHints(
  doc: EmDocument,
  isUnit: (t: string | undefined) => boolean,
): Array<{ extractor: string; extractor_name: string; unit: string; unit_name: string; property: string; property_name: string }> {
  const outList: ReturnType<typeof extractionSourceHints> = [];
  for (const e of edges(doc)) {
    if (e.edge_type !== EXTRACTED_FROM) continue;
    const unit = nodeOf(doc, e.target);
    if (!unit || !isUnit(unit.node_type)) continue;
    const has = new Set(propertiesOf(doc, unit.id).map((p) => propertyKey(nodeOf(doc, p))));
    const p = propertyOfExtractor(doc, e.source);
    const prop = nodeOf(doc, p ?? undefined);
    if (!prop || prop.node_type !== "property") continue;
    const key = propertyKey(prop);
    if (has.has(key)) continue;
    outList.push({ extractor: e.source, extractor_name: String(nodeOf(doc, e.source)?.name ?? e.source),
                   unit: unit.id, unit_name: String(unit.name ?? unit.id), property: prop.id, property_name: key });
  }
  return outList;
}
