/**
 * MICRO-PT130 (E.D., 26 Dec 2026, 14:00 and 14:10) · THE MEASURES ARE THE
 * OBJECT'S, THE PROXY COMBINES THEM — the reading of s3Dgraphy 1.6.0.dev248
 * `geometry.proxy_recipe` (MICRO-MIS1, with the unit read of MICRO-MIS2), in
 * the page, word for word: nothing is written here.
 *
 *  · `measureConflicts` — a measure already written is never overwritten: the
 *    three ways (use the unit's, correct it, keep the value for the drawing);
 *  · `measureCycle` / `proxyMeasureCycles` — a measure drawn from the proxy is
 *    not one of the measures the proxy comes from;
 *  · `proxyRecipe` — the recipe of a proxy read back: the tool, the points with
 *    their role and order, the measures it read, the drawing choices with
 *    their origin, what is missing to make it again;
 *  · `proxyMeasureChanges` — a measure the proxy read whose value today is not
 *    the one it was drawn with (`read_value` in `read_unit`, 1.6.95).
 *
 * The cases are shared: `s3Dgraphy/tests/fixtures/proxy-measures-parity.json`,
 * run by `scripts/check-proxy-measures.mjs`. The writing stays the library's
 * (`proxy_from_points`, `write_measure`, through the bridge).
 *
 * Besides the twin, `unitMeasures` / `measureSourceOf`: what a tool proposes
 * (the measures the unit already has, each with its value, unit and source).
 */
import qualiaRaw from "./assets/em_qualia_types.json";
import { areaReading } from "./data-nodes";
import { ownValue, rangeOf } from "./value-range";

interface N { id: string; node_type?: string; name?: string; description?: string; data?: Record<string, unknown> | null; attributes?: Record<string, unknown> | null; removed?: unknown }
interface E { id?: string; source: string; target: string; edge_type: string }
export interface G { nodes: N[]; edges: E[] }
/** the class test of a node_type (rules.ts `ancestorsOf`), injected so the twin stays pure */
export type IsA = (nodeType: string | undefined, className: string) => boolean;

/** the family of computation_parameter that holds a proxy's drawing choices */
export const PROXY_FAMILY = "proxy_construction";
/** the measures of the object a proxy may combine */
export const MEASURE_QUALIA = ["height", "thickness", "depth", "length"] as const;
export type Quale = (typeof MEASURE_QUALIA)[number];
/** the three ways out of a conflict */
export const WAYS = ["use_unit", "correct", "drawing_only"] as const;
export type Way = (typeof WAYS)[number];
/** metres per unit (s3Dgraphy UNIT_METRES: the units the qualia declare) */
export const UNIT_METRES: Record<string, number> = { m: 1, cm: 0.01, mm: 0.001, km: 1000, ft: 0.3048 };
/** two measures are the same below this, in metres */
export const SAME_TOLERANCE = 1e-4;
/** a measure COMPUTED from points is to the millimetre (s3Dgraphy MICRO-COL3 point 3); the points stay exact, a declared measure is never rounded */
export const POINTS_PRECISION_M = 0.001;
/** the tools, by the purpose their extractors and combiner carry */
export const TOOLS: Record<string, Tool> = { wall_from_plan: "wall", proxy_box_creator: "box", from_elevation: "elevation", "3D drawing on surface": "areal" };
export type Tool = "wall" | "box" | "elevation" | "areal";
const WHOLE_ROLES = ["proxy", "surface"];
/** EM Tools' point_type of the seven points, in its order */
export const BOX_ROLES_PM = ["Alignment Start", "Alignment End", "Thickness", "Quota Min", "Quota Max", "Length Start", "Length End"];

// ── the datamodel ────────────────────────────────────────────────────────────
interface KeySpec { values?: unknown[]; data_type?: string; unit?: string; note?: string }
function families(): Record<string, { keys?: Record<string, KeySpec> }> {
  const cats = (qualiaRaw as unknown as { qualia_categories?: Array<{ subcategories?: Record<string, { qualia?: Array<Record<string, unknown>> }> }> }).qualia_categories ?? [];
  for (const c of cats) for (const sc of Object.values(c.subcategories ?? {})) for (const q of sc.qualia ?? [])
    if (q.id === "computation_parameter") return (q.families ?? {}) as Record<string, { keys?: Record<string, KeySpec> }>;
  return {};
}
/** the keys of proxy_construction, in the datamodel's order */
export function proxyParameterKeys(): string[] { return Object.keys(families()[PROXY_FAMILY]?.keys ?? {}); }
export function proxyParameterSpec(key: string): KeySpec | null { return families()[PROXY_FAMILY]?.keys?.[key] ?? null; }
/** the units a measure quale declares (em_qualia_types `units`) */
export function qualeUnits(quale: string): string[] {
  const cats = (qualiaRaw as unknown as { qualia_categories?: Array<{ subcategories?: Record<string, { qualia?: Array<Record<string, unknown>> }> }> }).qualia_categories ?? [];
  for (const c of cats) for (const sc of Object.values(c.subcategories ?? {})) for (const q of sc.qualia ?? [])
    if (q.id === quale && Array.isArray(q.units)) return q.units as string[];
  return ["m"];
}

// ── values and units ─────────────────────────────────────────────────────────
export function num(v: unknown): number | null {
  if (typeof v === "boolean") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string") {
    const head = v.trim().split(" ")[0].replace(",", ".");
    if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(head) && !/^[+-]?(inf|infinity|nan)$/i.test(head)) return null;
    const x = Number(head);
    return Number.isNaN(x) && !/nan/i.test(head) ? null : x;
  }
  return null;
}
export function toMetres(value: unknown, unit: string | null | undefined): number | null {
  const n = num(value);
  const f = UNIT_METRES[(unit || "m").trim()];
  return n === null || f === undefined ? null : n * f;
}
/** s3Dgraphy `mm_digits`: the decimals that give the millimetre in a unit (m 3, cm 1, mm 0, km 6, ft 3) */
export function mmDigits(unit: string | null | undefined): number {
  const f = UNIT_METRES[(unit || "m").trim()];
  return f ? Math.max(0, Math.ceil(Math.log10(f / POINTS_PRECISION_M) - 1e-9)) : 3;
}
/** s3Dgraphy `round_to_mm`: a measure computed from points, to the millimetre in its own unit */
export function roundToMm(value: unknown, unit: string | null | undefined): number | null {
  const n = num(value);
  if (n === null) return null;
  const k = 10 ** mmDigits(unit);
  return Math.floor(n * k + 0.5) / k;
}
export function sameMeasure(a: unknown, aUnit: string | null | undefined, b: unknown, bUnit: string | null | undefined, toMm = false): boolean {
  const ma = toMetres(a, aUnit), mb = toMetres(b, bUnit);
  if (ma === null || mb === null) return String(a).trim() === String(b).trim() && (aUnit || "m") === (bUnit || "m");
  if (toMm) return Math.floor(ma / POINTS_PRECISION_M + 0.5) === Math.floor(mb / POINTS_PRECISION_M + 0.5);
  return Math.abs(ma - mb) <= SAME_TOLERANCE;
}
const dataOf = (n: N | undefined | null): Record<string, unknown> => (n?.data ?? {}) as Record<string, unknown>;
/** the library's PropertyNode.value: `data.value`, else the description */
export function propValue(p: N | undefined | null): unknown {
  // MICRO-PT144 · a range is no number: never the middle, never its description
  // (s3Dgraphy MICRO-COL10 — the recipe does not compute with it)
  if (p && rangeOf(p as never)) return ownValue(p as never);
  const v = dataOf(p).value;
  if (v !== undefined && v !== null) return v;
  return p?.description ?? null;
}
/** `(value, unit)` of a measure property, as the combiners read it (`data.measure`, `data.unit`, «0,60 m») */
export function propertyMeasure(p: N | undefined | null): [number | null, string | null] {
  const d = dataOf(p);
  const m = (d.measure ?? {}) as Record<string, unknown>;
  const v = "value_number" in m ? m.value_number : propValue(p);
  let unit = (m.value_unit as string | undefined) || (d.unit as string | undefined) || null;
  if (typeof v === "string") {
    const head = v.trim().split(" ");
    const x = num(head[0]);
    if (x === null) return [null, unit];
    if (unit === null && head.length > 1) unit = head[1];
    return [x, unit];
  }
  if (typeof v === "number") return [v, unit];
  return [null, unit];
}

// ── the graph around a unit ──────────────────────────────────────────────────
class Ix {
  nodes = new Map<string, N>();
  constructor(public g: G, public isA: IsA) { for (const n of g.nodes) this.nodes.set(n.id, n); }
  node(id: string | null | undefined): N | undefined { return id ? this.nodes.get(id) : undefined; }
  out(id: string, t: string): string[] { return this.g.edges.filter((e) => e.source === id && e.edge_type === t).map((e) => e.target); }
  in(id: string, t: string): string[] { return this.g.edges.filter((e) => e.target === id && e.edge_type === t).map((e) => e.source); }
}
const typeOf = (n: N | undefined) => String(n?.node_type ?? "");
const ptype = (n: N | undefined) => String(dataOf(n).property_type ?? "");

export function unitMeasurePropertyId(g: G, unitId: string, quale: string, isA: IsA): string | null {
  const ix = new Ix(g, isA);
  return measureProp(ix, unitId, quale)?.id ?? null;
}
function measureProp(ix: Ix, unitId: string, quale: string): N | null {
  for (const pid of ix.out(unitId, "has_property")) {
    const p = ix.node(pid);
    if (p && typeOf(p) === "property" && ptype(p) === quale) return p;
  }
  return null;
}
function unitsWithProxy(ix: Ix): string[] {
  const out: string[] = [];
  for (const e of ix.g.edges) if (e.edge_type === "has_property" && !out.includes(e.source) && ptype(ix.node(e.target)) === "proxy_geometry") out.push(e.source);
  return out;
}
function proxyProperty(ix: Ix, unitId: string): N | null {
  for (const e of ix.g.edges) if (e.source === unitId && e.edge_type === "has_property") {
    const n = ix.node(e.target);
    if (n && ptype(n) === "proxy_geometry") return n;
  }
  return null;
}
function proxyCombiner(ix: Ix, unitId: string): string | null {
  const p = proxyProperty(ix, unitId);
  if (!p) return null;
  let found: string | null = null;
  for (const t of ix.out(p.id, "has_data_provenance")) if (typeOf(ix.node(t)) === "combiner") found = t;
  return found;
}
function paradataGroup(ix: Ix, unitId: string): N | null {
  for (const e of ix.g.edges) if (e.source === unitId && e.edge_type === "has_paradata_nodegroup") {
    const n = ix.node(e.target);
    if (n && ix.isA(n.node_type, "ParadataNodeGroup")) return n;
  }
  return null;
}

// ── no cycle ─────────────────────────────────────────────────────────────────
function kind(ix: Ix, n: N | undefined): string {
  const nt = n?.node_type;
  if (nt === "property") return "property";
  if (nt === "extractor" || nt === "combiner") return nt;
  if (n && ix.isA(nt, "DocumentNode")) return "document";
  if (nt === "annotation_region") return "region";
  if (n && ix.isA(nt, "StratigraphicNode")) return "unit";
  return String(nt ?? "node");
}
function propKey(p: N | undefined): string {
  const t = ptype(p);
  return !t || t === "string" ? String(p?.name ?? "") : t;
}
function fedProperties(ix: Ix, head: string): N[] {
  const out: N[] = [], seen = new Set<string>(), todo = [head];
  while (todo.length) {
    const cur = todo.pop()!;
    if (seen.has(cur)) continue;
    seen.add(cur);
    for (const s of ix.in(cur, "has_data_provenance")) { const p = ix.node(s); if (typeOf(p) === "property") out.push(p!); }
    for (const s of ix.in(cur, "combines")) todo.push(s);
  }
  return out;
}
/** the property's original owner, when only one unit holds it (the common case of ownership.original_owner) */
function ownProperties(ix: Ix, unitId: string): string[] {
  const out: string[] = [];
  for (const pid of ix.out(unitId, "has_property")) {
    if (out.includes(pid)) continue;
    const owners = [...new Set(ix.in(pid, "has_property"))];
    if (owners.length === 1 && owners[0] === unitId) out.push(pid);
  }
  return out;
}
function basedOn(ix: Ix, id: string): string[] {
  const n = ix.node(id);
  const k = kind(ix, n);
  if (k === "property") return ix.out(id, "has_data_provenance");
  if (k === "combiner") return ix.out(id, "combines");
  if (k === "extractor") {
    const out: string[] = [];
    const keys = new Set(fedProperties(ix, id).map(propKey));
    for (const t of ix.out(id, "extracted_from")) {
      out.push(t);
      if (kind(ix, ix.node(t)) === "unit") out.push(...ownProperties(ix, t).filter((p) => keys.has(propKey(ix.node(p)))));
    }
    return out;
  }
  if (k === "region") return ix.out(id, "is_on_resource");
  return [];
}
export function measureCycle(g: G, unitId: string, startId: string, isA: IsA): string[] | null {
  const ix = new Ix(g, isA);
  return cycleOf(ix, unitId, startId);
}
function cycleOf(ix: Ix, unitId: string, startId: string): string[] | null {
  const prop = proxyProperty(ix, unitId);
  if (!prop || !ix.node(startId)) return null;
  const goal = prop.id;
  const prev = new Map<string, string | null>([[startId, null]]);
  const todo = [startId];
  while (todo.length) {
    const cur = todo.shift()!;
    if (cur === goal && cur !== startId) {
      const path = [cur];
      while (prev.get(path[path.length - 1]) != null) path.push(prev.get(path[path.length - 1])!);
      return path.reverse();
    }
    for (const nx of basedOn(ix, cur)) if (!prev.has(nx)) { prev.set(nx, cur); todo.push(nx); }
  }
  return null;
}
export interface CycleRecord { code: "proxy_measure_cycle"; unit: string; unit_name: string; quale: string; property: string; extractor: string; path: string[]; names: string[] }
export function proxyMeasureCycles(g: G, isA: IsA): CycleRecord[] {
  const ix = new Ix(g, isA);
  const out: CycleRecord[] = [];
  for (const uid of unitsWithProxy(ix)) {
    const cid = proxyCombiner(ix, uid);
    if (!cid) continue;
    for (const xid of ix.out(cid, "combines")) for (const pid of ix.out(xid, "extracted_from")) {
      const p = ix.node(pid);
      if (typeOf(p) !== "property") continue;
      const path = cycleOf(ix, uid, pid);
      if (path) out.push({ code: "proxy_measure_cycle", unit: uid, unit_name: String(ix.node(uid)?.name ?? uid), quale: ptype(p), property: pid, extractor: xid, path,
        names: path.map((i) => String(ix.node(i)?.name ?? i)) });
    }
  }
  return out;
}

// ── conflicts ────────────────────────────────────────────────────────────────
export interface DrawingMeasure { quale: string; value: unknown; unit?: string | null; source?: { kind?: string } | null }
export interface Conflict { quale: string; property_id: string; unit_value: unknown; unit_unit: string; drawing_value: unknown; drawing_unit: string; ways: Way[] }
export function measureConflicts(g: G, unitId: string, measures: DrawingMeasure[], isA: IsA): Conflict[] {
  const ix = new Ix(g, isA);
  const out: Conflict[] = [];
  for (const m of measures ?? []) {
    const q = String(m.quale ?? "");
    const prop = measureProp(ix, unitId, q);
    if (!prop || m.value === null || m.value === undefined) continue;
    let [uv, uu] = propertyMeasure(prop) as [unknown, string | null];
    if (uv === null) uv = propValue(prop);
    // computed from points: to the millimetre, and compared so
    const pts = m.source?.kind === "points";
    const value = pts ? roundToMm(m.value, m.unit || "m") : m.value;
    if (!sameMeasure(uv, uu, value, m.unit, pts)) out.push({ quale: q, property_id: prop.id, unit_value: uv, unit_unit: uu || "m",
      drawing_value: value, drawing_unit: m.unit || "m", ways: [...WAYS] });
  }
  return out;
}

// ── the recipe ───────────────────────────────────────────────────────────────
export interface RecipePoint { extractor_id: string; name: string; role: string; order: number; document_id: string | null; blender: number[] | null;
  coords: number[] | null; region_id: string | null; on_id: string | null; annotated: boolean; cited: boolean }
export interface RecipeMeasure { value: unknown; unit: string; property_id: string; extractor_id: string; read_value: unknown; read_unit: unknown; read_at: unknown; changed: boolean; compared: "quantity" | "unit_not_read" }
export interface RecipeParameter { value: unknown; origin: string | null; note?: string; from: "parameter" | "extractor attribute" }
export interface Recipe {
  unit: string; unit_name: string; proxy_property: string | null; combiner: string | null; tool: Tool | null; purpose: string | null;
  points: RecipePoint[];
  whole: { extractor_id: string; name: string; role: string; document_id: string | null; region_id: string | null; on_id: string | null;
    geometry_kind: unknown; coords: unknown; rings: unknown; area: unknown; perimeter: unknown; attributes: Record<string, unknown> } | null;
  measures: Record<string, RecipeMeasure>; parameters: Record<string, RecipeParameter>;
  missing: Array<{ what: string; why: string }>; defaults: string[]; ready: boolean;
}
function attrs(n: N | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(dataOf(n))) if (!["read_value", "read_unit", "read_at", "author"].includes(k)) out[k] = v;
  Object.assign(out, n?.attributes ?? {});
  return out;
}
function regionOf(ix: Ix, xid: string): N | null {
  for (const t of ix.out(xid, "extracted_from")) { const n = ix.node(t); if (typeOf(n) === "annotation_region") return n!; }
  return null;
}
function documentOf(ix: Ix, xid: string): string | null {
  for (const t of ix.out(xid, "extracted_from")) if (ix.isA(ix.node(t)?.node_type, "DocumentNode") && ix.node(t)) return t;
  return null;
}
function xyzOf(n: N | undefined): number[] | null {
  const a = attrs(n);
  const c = [a.x, a.y, a.z].map((v) => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : NaN));
  return c.some((v) => !Number.isFinite(v)) || [a.x, a.y, a.z].some((v) => v === undefined || v === null || typeof v === "boolean") ? null : c;
}
/** glTF (Y up) → Blender (Z up): [x, −z, y] */
export const sceneToBlender = (p: number[]): number[] => [Number(p[0]), p[2] ? 0 - Number(p[2]) : 0, Number(p[1])];
/** the parameters of a family, as `readings.read_descriptor` reads them */
function readDescriptor(ix: Ix, cid: string, family: string): Record<string, unknown> | null {
  const c = ix.node(cid);
  if (!c || typeOf(c) !== "combiner") return null;
  const legacy = dataOf(c)[family];
  const ids = ix.in(cid, "has_data_provenance").filter((pid) => {
    const p = ix.node(pid);
    return p && ["computation_parameter", "computation_descriptor"].includes(ptype(p)) && dataOf(p).family === family;
  });
  if (!ids.length) return legacy && typeof legacy === "object" ? { ...(legacy as Record<string, unknown>) } : null;
  const ord = (pid: string): [number, string] => { const o = dataOf(ix.node(pid)).order; return [typeof o === "number" && Number.isInteger(o) ? o : 1e6, pid]; };
  ids.sort((a, b) => { const [oa, ia] = ord(a), [ob, ib] = ord(b); return oa - ob || (ia < ib ? -1 : ia > ib ? 1 : 0); });
  const out: Record<string, unknown> = {};
  const params: Record<string, unknown> = {}, origins: Record<string, Record<string, unknown>> = {};
  for (const pid of ids) {
    const p = ix.node(pid)!;
    const d = dataOf(p);
    const k = String(d.key || p.name);
    const v = d.value ?? null;
    if (ptype(p) === "computation_parameter") {
      params[k] = v;
      if (d.origin) {
        const o: Record<string, unknown> = { origin: d.origin };
        for (const kk of ["remembered", "note", "calibration"]) if (d[kk] !== undefined && d[kk] !== null) o[kk] = d[kk];
        origins[k] = o;
      }
    } else out[k] = v;
  }
  if (Object.keys(params).length) out.params = params;
  if (Object.keys(origins).length) out.params_origin = origins;
  return out;
}

export function proxyRecipe(g: G, unitId: string, isA: IsA): Recipe {
  const ix = new Ix(g, isA);
  const unit = ix.node(unitId);
  const out: Recipe = { unit: unitId, unit_name: String(unit?.name ?? unitId), proxy_property: null, combiner: null, tool: null, purpose: null,
    points: [], whole: null, measures: {}, parameters: {}, missing: [], defaults: [], ready: false };
  const prop = proxyProperty(ix, unitId);
  if (!prop) { out.missing.push({ what: "proxy", why: "the unit has no «Proxy Geometry»" }); return out; }
  out.proxy_property = prop.id;
  const cid = proxyCombiner(ix, unitId);
  out.combiner = cid;
  const xids = cid ? ix.out(cid, "combines") : ix.out(prop.id, "has_data_provenance").filter((t) => typeOf(ix.node(t)) === "extractor");
  const grp = paradataGroup(ix, unitId);
  const members = new Set(grp ? ix.in(grp.id, "is_in_paradata_nodegroup") : []);
  let purpose: string | null = cid ? ((attrs(ix.node(cid)).purpose as string | undefined) ?? null) : null;
  let order = 0;
  for (const xid of xids) {
    const x = ix.node(xid);
    if (!x) continue;
    const a = attrs(x);
    purpose = purpose || ((a.purpose as string | undefined) ?? null);
    const read = ix.out(xid, "extracted_from").filter((t) => typeOf(ix.node(t)) === "property");
    if (read.length) {
      const p = ix.node(read[0])!;
      const q = ptype(p);
      const [v, u] = propertyMeasure(p);
      const d = dataOf(x);
      const used = d.read_value ?? null;
      const ru = d.read_unit ?? null;
      const cur = v !== null ? v : propValue(p);
      out.measures[q] = { value: cur, unit: u || "m", property_id: p.id, extractor_id: xid, read_value: used, read_unit: ru, read_at: d.read_at ?? null,
        changed: used !== null && !sameMeasure(used, (ru as string | null) || u, cur, u), compared: ru ? "quantity" : "unit_not_read" };
      continue;
    }
    const role = String(a.point_type || "");
    const region = regionOf(ix, xid);
    const rd = dataOf(region);
    let on: string | null = null;
    if (region) { const ons = ix.out(region.id, "is_on_resource"); on = ons[0] ?? null; }
    const doc = documentOf(ix, xid);
    const xyz = xyzOf(x);
    if (WHOLE_ROLES.includes(role) && xyz === null) {
      const at: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(a)) if (k !== "point_type" && k !== "purpose") at[k] = v;
      // s3Dgraphy `_area_read` (MICRO-PYA8): the area it read is its property `area`
      const area = areaReading(g as never, xid);
      if (area.property && area.value !== null) at.area_m2 = area.value;
      out.whole = { extractor_id: xid, name: String(x.name ?? xid), role, document_id: doc, region_id: region?.id ?? null, on_id: on,
        geometry_kind: rd.geometry_kind ?? null, coords: rd.coords ?? null, rings: rd.rings ?? null, area: rd.area ?? null, perimeter: rd.perimeter ?? null, attributes: at };
      continue;
    }
    const cited = !members.has(xid);
    if (xyz !== null) {
      const c0 = rd.geometry_kind === "point" ? ((rd.coords as number[][] | undefined) ?? [null])[0] ?? null : null;
      out.points.push({ extractor_id: xid, name: String(x.name ?? xid), role: role || "point", order, document_id: doc, blender: xyz, coords: c0,
        region_id: region?.id ?? null, on_id: on, annotated: true, cited });
      order++;
      continue;
    }
    const verts = (rd.coords as number[][] | undefined) ?? [];
    if ((rd.geometry_kind === "point" || rd.geometry_kind === "polyline") && verts.length) {
      for (const v of verts) {
        out.points.push({ extractor_id: xid, name: String(x.name ?? xid), role: role || "point", order, document_id: doc, blender: sceneToBlender(v),
          coords: v.map(Number), region_id: region!.id, on_id: on, annotated: cited, cited });
        order++;
      }
      continue;
    }
    out.points.push({ extractor_id: xid, name: String(x.name ?? xid), role: role || "point", order, document_id: doc, blender: null, coords: null,
      region_id: region?.id ?? null, on_id: on, annotated: true, cited });
    order++;
  }
  out.purpose = purpose;
  out.tool = TOOLS[String(purpose ?? "")] ?? null;
  if (cid) {
    const d = readDescriptor(ix, cid, PROXY_FAMILY) ?? {};
    const origins = (d.params_origin ?? {}) as Record<string, Record<string, unknown>>;
    for (const [k, v] of Object.entries((d.params ?? {}) as Record<string, unknown>)) {
      const o = origins[k] ?? {};
      const rec: RecipeParameter = { value: v, origin: (o.origin as string | undefined) ?? null, from: "parameter" };
      if (o.note) rec.note = String(o.note);
      out.parameters[k] = rec;
    }
  }
  const w = out.whole;
  if (w && !("offset" in out.parameters) && w.attributes.offset_m !== undefined && w.attributes.offset_m !== null)
    out.parameters.offset = { value: num(w.attributes.offset_m), origin: null, from: "extractor attribute" };
  whatIsMissing(out);
  out.ready = !out.missing.length;
  return out;
}
function whatIsMissing(rec: Recipe): void {
  const roles: Record<string, number> = {};
  for (const p of rec.points) if (p.blender !== null) roles[p.role] = (roles[p.role] ?? 0) + 1;
  const known = (q: string) => q in rec.measures || q in rec.parameters;
  const miss = rec.missing, dflt = rec.defaults, par = rec.parameters;
  const tool = rec.tool;
  if (tool === null) { miss.push({ what: "tool", why: `the purpose ${pyRepr(rec.purpose)} names no tool of a proxy` }); return; }
  if (tool === "wall") {
    const axis = roles.axis ?? 0, plan = roles.plan ?? 0;
    if (axis) {
      if (axis < 2) miss.push({ what: "axis", why: "an axis needs two points at least" });
      if (!known("thickness")) miss.push({ what: "thickness", why: "a wall drawn on its axis needs its thickness" });
    } else if (plan < 3) miss.push({ what: "plan", why: "an outline in plan needs three corners at least" });
    if (!roles.head && !known("height")) miss.push({ what: "head", why: "no point of the head and no height" });
    for (const k of ["head_reading", "pivot"]) if (!(k in par)) dflt.push(k);
  } else if (tool === "box") {
    for (const r of BOX_ROLES_PM) if (!roles[r]) miss.push({ what: r, why: "a point of the seven-point box" });
    if (!("pivot" in par)) dflt.push("pivot");
  } else if (tool === "elevation") {
    if ((roles.face ?? 0) < 3) miss.push({ what: "face", why: "an outline on the face needs three points at least" });
    if (!roles.depth && !known("depth") && !known("thickness")) miss.push({ what: "depth", why: "no depth point, no depth or thickness" });
    if (!("view_side" in par)) miss.push({ what: "view_side", why: "the side the face was seen from decides where the depth goes" });
    if (!("pivot" in par)) dflt.push("pivot");
  } else if (tool === "areal") {
    const w = rec.whole;
    if (!w || !(w.coords || w.rings)) miss.push({ what: "contour", why: w ? "the areal's contour is not in the graph (or only in a .glb)" : "no extractor of the whole surface" });
    if (!("offset" in par)) dflt.push("offset");
  }
}
const pyRepr = (v: unknown) => (v === null || v === undefined ? "None" : `'${String(v)}'`);

// ── the measure that changed ─────────────────────────────────────────────────
export interface MeasureChange { code: "proxy_measure_changed"; unit: string; unit_name: string; quale: string; property_id: string; extractor_id: string;
  used: unknown; used_unit: unknown; current: unknown; current_unit: string; compared: "quantity" | "unit_not_read" }
export function proxyMeasureChanges(g: G, unitId: string | null, isA: IsA): MeasureChange[] {
  const ix = new Ix(g, isA);
  const units = unitId ? [unitId] : unitsWithProxy(ix);
  const out: MeasureChange[] = [];
  for (const uid of units) {
    const rec = proxyRecipe(g, uid, isA);
    for (const [q, m] of Object.entries(rec.measures)) if (m.changed) out.push({ code: "proxy_measure_changed", unit: uid, unit_name: rec.unit_name, quale: q,
      property_id: m.property_id, extractor_id: m.extractor_id, used: m.read_value, used_unit: m.read_unit, current: m.value, current_unit: m.unit, compared: m.compared });
  }
  return out;
}

// ── the box and the measure it was told to keep (s3Dgraphy MICRO-COL3 point 4) ──
/** the roles each measure of the box is born from (s3Dgraphy BOX_SOURCES) */
export const BOX_SOURCES: Record<"length" | "thickness" | "height", readonly string[]> = {
  length: ["Alignment Start", "Alignment End", "Length Start", "Length End"],
  thickness: ["Alignment Start", "Alignment End", "Thickness"],
  height: ["Quota Min", "Quota Max"],
};
const BOX_MIN = 0.01;
/** s3Dgraphy `box_dimensions`: the seven points in Blender's frame (Z up), in BOX_ROLES_PM order; null when a point misses or the shape is degenerate */
export function boxDimensions(points: Array<number[] | null | undefined>): { length: number; thickness: number; height: number } | null {
  if (points.length !== 7 || points.some((p) => !p)) return null;
  const [A, B, T, Zmin, Zmax, S, E] = points as number[][];
  const sub = (a: number[], b: number[]) => a.map((c, i) => c - b[i]);
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const norm = (a: number[]) => Math.sqrt(dot(a, a));
  const proj = (a: number[], b: number[]) => { const d = dot(b, b); return d > 0 ? b.map((c) => c * dot(a, b) / d) : [0, 0, 0]; };
  const xy = (a: number[]) => [a[0], a[1], 0];
  const al3 = sub(B, A), alxy = xy(al3);
  if (norm(alxy) < BOX_MIN) return null;
  const along = alxy.map((c) => c / norm(alxy));
  const toT = sub(T, A), toTxy = xy(toT);
  if (norm(sub(toTxy, proj(toTxy, along))) < BOX_MIN) return null;
  const thickness = norm(sub(toT, proj(toT, al3)));
  const height = Math.abs(Zmax[2] - Zmin[2]);
  if (height < BOX_MIN) return null;
  const a0 = xy(A);
  const length = norm(sub(proj(sub(xy(E), a0), along), proj(sub(xy(S), a0), along)));
  return length < BOX_MIN ? null : { length, thickness, height };
}
export interface MeasureDifference { code: "box_points_differ"; unit: string; unit_name: string; quale: string; property_id: string;
  unit_value: unknown; unit_unit: string; points_value: number; points_unit: string; extractor_ids: string[]; roles: string[] }
/** s3Dgraphy `proxy_measure_differences`: a seven-point box whose POINTS say another
 *  measure than the one the unit keeps. The box is not stretched; the difference is
 *  read. Not `proxyMeasureChanges`: nothing changed after, somebody kept the unit's. */
export function proxyMeasureDifferences(g: G, unitId: string | null, isA: IsA): MeasureDifference[] {
  // no box in the graph at all: nothing to read (asked at every edit, for the checks)
  if (!unitId && !g.nodes.some((n) => attrs(n).point_type === "Quota Min")) return [];
  const units = unitId ? [unitId] : unitsWithProxy(new Ix(g, isA));
  const out: MeasureDifference[] = [];
  for (const uid of units) {
    const rec = proxyRecipe(g, uid, isA);
    if (rec.tool !== "box") continue;
    const byRole = new Map<string, RecipePoint>();
    for (const p of rec.points) if (BOX_ROLES_PM.includes(p.role) && !byRole.has(p.role) && p.blender !== null) byRole.set(p.role, p);
    const dims = boxDimensions(BOX_ROLES_PM.map((r) => byRole.get(r)?.blender));
    if (!dims) continue;
    for (const q of ["length", "thickness", "height"] as const) {
      const value = roundToMm(dims[q], "m")!;
      const c = measureConflicts(g, uid, [{ quale: q, value, unit: "m", source: { kind: "points" } }], isA)[0];
      if (!c) continue;
      out.push({ code: "box_points_differ", unit: uid, unit_name: rec.unit_name, quale: q, property_id: c.property_id, unit_value: c.unit_value, unit_unit: c.unit_unit,
        points_value: value, points_unit: "m", extractor_ids: [...new Set(BOX_SOURCES[q].map((r) => byRole.get(r)!.extractor_id))], roles: [...BOX_SOURCES[q]] });
    }
  }
  return out;
}

// ── what a tool proposes: the measures the unit has ──────────────────────────
export type SourceKind = "document" | "points" | "author" | "property" | "none";
export interface MeasureSource { kind: SourceKind; extractor?: string; document?: string | null; combiner?: string; extractors?: string[]; author?: string; names: string[] }
export interface UnitMeasure { quale: Quale; property_id: string; value: number | null; unit: string; raw: unknown; source: MeasureSource }
/** where a measure property's value comes from: an extractor (and its document), a combiner of points, a person */
export function measureSourceOf(g: G, propertyId: string, isA: IsA): MeasureSource {
  const ix = new Ix(g, isA);
  const nm = (id: string | null | undefined) => (id ? String(ix.node(id)?.name ?? id) : "");
  for (const t of ix.out(propertyId, "has_data_provenance")) {
    const n = ix.node(t);
    if (typeOf(n) === "extractor") {
      const doc = documentOf(ix, t);
      const readsProp = ix.out(t, "extracted_from").find((x) => typeOf(ix.node(x)) === "property");
      if (readsProp) return { kind: "property", extractor: t, names: [nm(t), nm(readsProp)] };
      return { kind: "document", extractor: t, document: doc, names: [nm(t), ...(doc ? [nm(doc)] : [])] };
    }
    if (typeOf(n) === "combiner") {
      const xs = ix.out(t, "combines");
      return { kind: "points", combiner: t, extractors: xs, names: [nm(t), ...xs.map(nm)] };
    }
  }
  const a = ix.out(propertyId, "has_author")[0];
  if (a) return { kind: "author", author: a, names: [nm(a)] };
  return { kind: "none", names: [] };
}
export function unitMeasures(g: G, unitId: string, isA: IsA): UnitMeasure[] {
  const ix = new Ix(g, isA);
  const out: UnitMeasure[] = [];
  for (const q of MEASURE_QUALIA) {
    const p = measureProp(ix, unitId, q);
    if (!p) continue;
    const [v, u] = propertyMeasure(p);
    out.push({ quale: q, property_id: p.id, value: v, unit: u || "m", raw: propValue(p), source: measureSourceOf(g, p.id, isA) });
  }
  return out;
}

// ── MICRO-PT130 · what the association writes on the unit ────────────────────
//
// The number of a tool comes from somewhere, and says it (point 2): the unit's
// measure, a clicked point, the person, or the tool's initial value — which is
// never a measure by itself (rule 1). At the association (point 3) one row per
// measure the unit will receive, each removable; what is not a measure stays a
// drawing choice (a parameter of the combiner, proxy_construction).

/** where a number of a drawing comes from */
export type Origin = { kind: "unit"; property: string; quale: Quale } | { kind: "point" } | { kind: "declared" } | { kind: "default" };
export const readOrigin = (v: unknown): Origin | null => {
  const o = v as Record<string, unknown> | null;
  if (!o || typeof o !== "object") return null;
  if (o.kind === "unit" && typeof o.property === "string" && MEASURE_QUALIA.includes(o.quale as Quale)) return { kind: "unit", property: o.property, quale: o.quale as Quale };
  if (o.kind === "point" || o.kind === "declared" || o.kind === "default") return { kind: o.kind };
  return null;
};
/** a dimension of a drawing: its value in metres and its origin; `null` not used by this drawing */
export interface Dim { value_m: number; origin: Origin }
export interface PlanInput {
  tool: Tool; unitId: string; semantic: boolean;
  /** the dimensions the drawing used (wall: height without head points, thickness on an axis; elevation: depth) */
  height?: Dim | null; thickness?: Dim | null; depth?: Dim | null;
  /** the box's measures from its seven points (box-seven-points) */
  box?: { length: number; thickness: number; height: number } | null;
  /** a wall's head drawn by points: no single height (rule 3) */
  headPoints?: boolean;
  /** the drawing choices (pivot, head_reading, view_side, offset): their value and whether it is the tool's initial one */
  choices: Record<string, { value: unknown; initial: boolean; note?: string }>;
}
export type RowHow = "reuse" | "declared" | "promote" | "points" | "box";
export interface PlanRow {
  /** the row's key (its quale) */
  quale: Quale; value_m: number;
  /** reuse: the proxy reads the unit's own measure (nothing written on it); declared: the person's number; promote: a
   *  drawing's depth made the unit's thickness only by the explicit gesture; points / box: born from the clicked points */
  how: RowHow; checked: boolean; removable: boolean;
  property?: string; roles?: string[];
  /** the unit's measure differs (rule 2: one question, three ways) */
  conflict: Conflict | null;
  /** the key it stays as, a drawing choice, when the row is taken away */
  fallback: string | null;
}
export interface Plan { rows: PlanRow[]; notes: Array<"head_points" | "semantic" | "initial_height" | "initial_thickness" | "initial_depth">; choices: PlanInput["choices"]; dims: { height?: Dim | null; thickness?: Dim | null; depth?: Dim | null } }

export function measurePlan(g: G, inp: PlanInput, isA: IsA): Plan {
  const rows: PlanRow[] = [];
  const notes: Plan["notes"] = [];
  const conflictOf = (q: Quale, v: number, points = false) => measureConflicts(g, inp.unitId, [{ quale: q, value: v, unit: "m", ...(points ? { source: { kind: "points" } } : {}) }], isA)[0] ?? null;
  // born from clicked points: to the millimetre, as s3Dgraphy writes them
  const mm = (v: number) => roundToMm(v, "m")!;
  if (inp.semantic) { notes.push("semantic"); return { rows, notes, choices: inp.choices, dims: {} }; }
  const dim = (q: "height" | "thickness", d: Dim | null | undefined) => {
    if (!d) return;
    if (d.origin.kind === "unit") rows.push({ quale: d.origin.quale, value_m: d.value_m, how: "reuse", checked: true, removable: true, property: d.origin.property, conflict: null, fallback: q });
    else if (d.origin.kind === "declared") rows.push({ quale: q, value_m: d.value_m, how: "declared", checked: true, removable: true, conflict: conflictOf(q, d.value_m), fallback: q });
    else notes.push(q === "height" ? "initial_height" : "initial_thickness");
  };
  if (inp.tool === "wall") {
    if (inp.headPoints) notes.push("head_points");
    else dim("height", inp.height);
    dim("thickness", inp.thickness);
  } else if (inp.tool === "elevation" && inp.depth) {
    const d = inp.depth;
    // the elevation's depth is the unit's THICKNESS (E.D.'s «È lo spessore dell'unità»)
    if (d.origin.kind === "unit") rows.push({ quale: d.origin.quale, value_m: d.value_m, how: "reuse", checked: true, removable: true, property: d.origin.property, conflict: null, fallback: "depth" });
    else if (d.origin.kind === "point") rows.push({ quale: "thickness", value_m: mm(d.value_m), how: "points", checked: true, removable: true, roles: ["face", "depth"], conflict: conflictOf("thickness", d.value_m, true), fallback: null });
    else {
      rows.push({ quale: "thickness", value_m: d.value_m, how: "promote", checked: false, removable: true, conflict: conflictOf("thickness", d.value_m), fallback: "depth" });
      if (d.origin.kind === "default") notes.push("initial_depth");
    }
  } else if (inp.tool === "box" && inp.box) {
    for (const q of ["length", "thickness", "height"] as const)
      rows.push({ quale: q, value_m: mm(inp.box[q]), how: "box", checked: true, removable: true, conflict: conflictOf(q, inp.box[q], true), fallback: null });
  }
  return { rows, notes, choices: inp.choices, dims: { height: inp.height, thickness: inp.thickness, depth: inp.depth } };
}

/** what travels to the bridge (`proxy_from_points` measures / parameters / decisions, and the measures born from
 *  the points for `write_measure`), given the rows kept and the ways chosen. `round`: the value as written. */
export function measureRequest(plan: Plan, kept: (r: PlanRow) => boolean, ways: Partial<Record<Quale, Way>>, authorId: string | null,
    round = (v: number) => Math.round(v * 1e6) / 1e6): {
    measures: Array<Record<string, unknown>>; parameters: Record<string, { value: unknown; origin: string; note?: string }>;
    decisions: Record<string, Way>; write_measures: Array<Record<string, unknown>>; needsAuthor: boolean } {
  const measures: Array<Record<string, unknown>> = [];
  const write_measures: Array<Record<string, unknown>> = [];
  const decisions: Record<string, Way> = {};
  const parameters: Record<string, { value: unknown; origin: string; note?: string }> = {};
  const asParam = new Map<string, { value: number; origin: string; note?: string }>();
  let needsAuthor = false;
  for (const r of plan.rows) {
    const on = kept(r);
    const way = r.conflict ? ways[r.quale] : undefined;
    if (!on) {
      if (r.fallback) {
        const o = r.how === "reuse" ? "declared" : r.how === "promote" ? (plan.dims.depth?.origin.kind === "default" ? "default" : "declared") : "declared";
        asParam.set(r.fallback, { value: round(r.value_m), origin: o });
      }
      continue;
    }
    if (r.how === "reuse") { measures.push({ quale: r.quale, source: { kind: "property", property_id: r.property } }); continue; }
    if (r.how === "declared" || r.how === "promote") {
      needsAuthor = true;
      measures.push({ quale: r.quale, value: round(r.value_m), unit: "m", source: { kind: "author", author_id: authorId } });
      if (way) decisions[r.quale] = way;
      continue;
    }
    if (r.conflict && (way === "drawing_only" || !way)) continue;   // the points' measure not written: the drawing has its points
    if (r.how === "points") write_measures.push({ quale: r.quale, value: round(r.value_m), unit: "m", roles: r.roles, ...(way ? { decision: way } : {}) });
    else if (r.how === "box") write_measures.push({ quale: r.quale, from_box: true, ...(way ? { decision: way } : {}) });
  }
  // the drawing choices: the tool's initial value says «default», a value chosen «declared»
  for (const [k, c] of Object.entries(plan.choices)) {
    if (c.value === undefined || c.value === null) continue;
    parameters[k] = { value: c.value, origin: c.initial ? "default" : "declared", ...(c.note ? { note: c.note } : {}) };
  }
  // the dimensions that are not measures: initial values (default), or numbers kept for the drawing
  const dimsAsParams: Array<["height" | "thickness" | "depth", Dim | null | undefined]> = [["height", plan.dims.height], ["thickness", plan.dims.thickness], ["depth", plan.dims.depth]];
  for (const [k, d] of dimsAsParams) {
    if (!d || plan.notes.includes("head_points") && k === "height") continue;
    if (d.origin.kind === "default" && !plan.rows.some((r) => r.fallback === k && kept(r))) parameters[k] = { value: round(d.value_m), origin: "default" };
  }
  for (const [k, p] of asParam) parameters[k] = p;
  // a measure kept for the drawing alone travels as the library's drawing_only; never also a parameter
  for (const m of measures) { const q = String(m.quale); if (decisions[q] === "drawing_only" || q in parameters && measures.some((x) => x.quale === q)) delete parameters[q]; }
  return { measures, parameters, decisions, write_measures, needsAuthor };
}
