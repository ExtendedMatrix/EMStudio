/**
 * MICRO-PT132 (E.D., 26 Dec 2026, 23:05; confirmed 27 Dec, 00:12) · MAY A
 * MODEL ENTER THE SPACE? The one judge, read in the page: s3Dgraphy
 * 1.6.0.dev247 `photogrammetry.admission.space_admission` and `study_system`
 * (MICRO-COL1), word for word. The cases are shared:
 * `s3Dgraphy/tests/fixtures/space-admission-parity.json`, run by
 * `check-place-model.mjs`.
 *
 *  · the study's system: `georeferenced` when `georeference_state` is
 *    `declared` (a CRS that is not the «WGS84 at 0,0» nobody said), else
 *    `local` (`undeclared`, or `legacy_default`, signalled);
 *  · georeferenced: the four components measured (`control` or `prior`);
 *  · local: scale and levelling measured, orientation and position measured
 *    or DECLARED `arbitrary` («I don't know» is not a local frame);
 *  · three answers: `admitted` (placement `placed` or `local`), `refused`
 *    (the components missing, each with its origin and why), `unsaid` (no
 *    registration transform at all: not judged, shown as today — the models
 *    placed in Blender, Templu Mare, the Basilica);
 *  · a NEW placement (`transform`) is judged by the study as it is now; the
 *    placement IN FORCE (`modelId`) placed locally in a study georeferenced
 *    since is admitted with the signal `local_in_georeferenced_study`.
 *
 * A reading: nothing is written. The English `message` is s3Dgraphy's; the
 * page says it in its own words (the contract is the structure).
 */
import { PLACEMENT_COMPONENTS, placementOriginsOf, registrationInForce } from "./in-force";
import type { Component, Origin } from "./in-force";

interface N { id: string; node_type?: string; data?: Record<string, unknown> | null; removed?: unknown }
interface E { source: string; target: string; edge_type: string }
export interface G { nodes: N[]; edges: E[]; graph_id?: string }

export type Verdict = "admitted" | "refused" | "unsaid";
export type StudySystem = "georeferenced" | "local";
export type GeoState = "declared" | "undeclared" | "legacy_default";
export type Origins = Record<Component, Origin | null>;
export interface Missing { component: Component; origin: Origin | null; why: string }
export type Signal = { code: "local_in_georeferenced_study"; components: Component[] } | { code: "legacy_default_frame" }
  | { code: "sensor_not_for_component"; component: Component; sensor: string; measures: string[] };
export interface Admission {
  verdict: Verdict;
  system: StudySystem;
  state: GeoState;
  epsg: number | null;
  placement: "placed" | "local" | null;
  origins: Origins;
  missing: Missing[];
  signals: Signal[];
  transform_id: string | null;
  message: string;
}

const MEASURED = new Set(["control", "prior"]);
const LOCAL_DECLARABLE: readonly Component[] = ["orientation", "position"];
const WHY_LOCAL: Record<Component, string> = {
  scale: "a model with no measured scale is in no system",
  levelling: "a model that does not know which way is up lies in no system",
  orientation: "declare it measured or arbitrary: «I don't know» is not a local frame",
  position: "declare it measured or arbitrary: «I don't know» is not a local frame",
};
/** s3Dgraphy `SENSOR_COMPONENTS` (dev248, MICRO-COL2): the sensors that measure
 *  one component only; the others are free */
export const SENSOR_COMPONENTS: Readonly<Record<string, readonly Component[]>> = { three_point_level: ["levelling"] };
/** s3Dgraphy `_sensor_signals`: a sensor said on a component it does not measure */
function sensorSignals(sensors: Readonly<Record<string, unknown>>): Extract<Signal, { code: "sensor_not_for_component" }>[] {
  const out: Extract<Signal, { code: "sensor_not_for_component" }>[] = [];
  for (const component of [...PLACEMENT_COMPONENTS].sort()) {
    const sensor = String(sensors[component] ?? "");
    const allowed = SENSOR_COMPONENTS[sensor];
    if (allowed && !allowed.includes(component)) out.push({ code: "sensor_not_for_component", component, sensor, measures: [...allowed] });
  }
  return out;
}
const alive = (n: N | undefined): n is N => !!n && !n.removed;
const num = (v: unknown): number => { const x = Number(v ?? 0); return Number.isFinite(x) ? x : 0; };

/** s3Dgraphy `_geo_node` + `_geo_anchor`: the graph's anchor (the canonical `geo_<graph_id>` wins) */
export function geoAnchorOf(g: G, graphId = ""): { epsg: number | null; shift: [number, number, number] } {
  const geos = g.nodes.filter((n) => n.node_type === "geo_position");
  const n = geos.find((x) => x.id === `geo_${graphId}`) ?? geos[0];
  if (!n) return { epsg: null, shift: [0, 0, 0] };
  const d = n.data ?? {};
  const e = d.epsg;
  const epsg = e === null || e === undefined || e === "" ? null : Math.trunc(Number(e));
  return { epsg: Number.isFinite(epsg as number) ? epsg : null, shift: [num(d.shift_x), num(d.shift_y), num(d.shift_z)] };
}

/** s3Dgraphy `georeference_state` */
export function georeferenceState(g: G, graphId = ""): GeoState {
  const a = geoAnchorOf(g, graphId);
  if (a.epsg == null) return "undeclared";
  if (a.epsg === 4326 && !a.shift.some((x) => x)) return "legacy_default";
  return "declared";
}

/** s3Dgraphy `study_system` */
export function studySystem(g: G, graphId = ""): { system: StudySystem; state: GeoState; epsg: number | null } {
  const state = georeferenceState(g, graphId);
  return { system: state === "declared" ? "georeferenced" : "local", state, epsg: geoAnchorOf(g, graphId).epsg };
}

function missingOf(origins: Origins, system: StudySystem): Missing[] {
  const out: Missing[] = [];
  for (const c of PLACEMENT_COMPONENTS) {
    const o = origins[c] ?? null;
    if (o != null && MEASURED.has(o)) continue;
    if (system === "local" && LOCAL_DECLARABLE.includes(c) && o === "arbitrary") continue;
    out.push({ component: c, origin: o, why: system === "georeferenced" ? "in a georeferenced study every component is measured (control or prior)" : WHY_LOCAL[c] });
  }
  return out;
}

function sentence(verdict: Verdict, sys: { system: StudySystem; epsg: number | null }, missing: Missing[], placement: string | null, signalled: boolean): string {
  const where = sys.system === "georeferenced" ? `a georeferenced study (EPSG:${sys.epsg})` : "a local system (the study is not georeferenced)";
  if (verdict === "unsaid") return "no registration transform: the placement is not said here (it is in the mesh), and it is not judged";
  if (verdict === "refused") {
    const named = missing.map((m) => `${m.component} ${m.origin || "not declared"}`).join(", ");
    const rule = sys.system === "georeferenced" ? "all four components measured (control or prior)"
      : "scale and levelling measured, orientation and position measured or declared arbitrary";
    return `not measured enough to enter the Space in ${where}: ${named}. Here it takes ${rule}`;
  }
  let text = placement === "placed" ? "placed: the four components measured" : "in a local system: scale and levelling measured";
  text += `, in ${where}`;
  if (signalled) text += ". The study is georeferenced now and this placement is local: it is signalled, to be placed again";
  return text;
}

const is3dResource = (n: N | undefined): boolean => {
  const d = n?.data ?? {};
  const ut = d.url_type;
  return ut === undefined || ut === null || ut === "3d_model" || d.resource_type === "3d_model";
};

/** s3Dgraphy `_in_force_of`: on the node itself, else (an RM) on its 3D resources, in the file's order */
export function inForceTransformOf(g: G, modelId: string): string | null {
  const own = registrationInForce(g, modelId);
  if (own) return own;
  const byId = new Map(g.nodes.filter(alive).map((n) => [n.id, n]));
  for (const e of g.edges) {
    if (e.edge_type !== "has_linked_resource" || e.source !== modelId) continue;
    const t = byId.get(e.target);
    if (!t || !is3dResource(t)) continue;
    const r = registrationInForce(g, e.target);
    if (r) return r;
  }
  return null;
}

/** s3Dgraphy `space_admission(graph, model_id, transform=…)`. With `transform`
 *  (its four declared origins): a NEW placement; with `modelId`: the one in force. */
export function spaceAdmission(g: G, o: { modelId?: string | null; transform?: { origins: Partial<Origins>; sensors?: Partial<Record<Component, string>>; id?: string | null } | null; graphId?: string }): Admission {
  const sys = studySystem(g, o.graphId ?? "");
  const out: Admission = { verdict: "unsaid", system: sys.system, state: sys.state, epsg: sys.epsg, placement: null,
    origins: { scale: null, levelling: null, orientation: null, position: null }, missing: [], signals: [], transform_id: null, message: "" };
  const reading = !o.transform;
  let origins: Origins | null = null;
  let sensors: Record<string, unknown> = {};
  if (reading) {
    const t = o.modelId ? inForceTransformOf(g, o.modelId) : null;
    if (t) { 
      origins = placementOriginsOf(g, t); out.transform_id = t;
      const d = g.nodes.find((n) => n.id === t)?.data ?? {};
      for (const c of PLACEMENT_COMPONENTS) sensors[c] = d[`${c}_sensor`];
    }
  } else {
    origins = { scale: null, levelling: null, orientation: null, position: null };
    for (const c of PLACEMENT_COMPONENTS) origins[c] = (o.transform!.origins[c] ?? null) as Origin | null;
    out.transform_id = o.transform!.id ?? null;
    sensors = { ...(o.transform!.sensors ?? {}) };
  }
  if (!origins) { out.message = sentence("unsaid", sys, [], null, false); return out; }
  out.origins = origins;
  if (PLACEMENT_COMPONENTS.every((c) => origins![c] != null && MEASURED.has(origins![c]!))) {
    out.verdict = "admitted"; out.placement = "placed";
  } else {
    const localMissing = missingOf(origins, "local");
    if (sys.system === "local") {
      if (localMissing.length) { out.verdict = "refused"; out.missing = localMissing; }
      else { out.verdict = "admitted"; out.placement = "local"; }
    } else if (reading && !localMissing.length) {
      out.verdict = "admitted"; out.placement = "local";
      out.signals.push({ code: "local_in_georeferenced_study", components: LOCAL_DECLARABLE.filter((c) => !(origins![c] != null && MEASURED.has(origins![c]!))) });
    } else { out.verdict = "refused"; out.missing = missingOf(origins, "georeferenced"); }
  }
  if (sys.state === "legacy_default") out.signals.push({ code: "legacy_default_frame" });
  const off = sensorSignals(sensors);
  out.signals.push(...off);
  out.message = sentence(out.verdict, sys, out.missing, out.placement, out.signals.some((s) => s.code === "local_in_georeferenced_study"));
  for (const s of off) out.message += `. The ${s.component} says it rests on ${s.sensor}, which measures the ${s.measures.join(" and the ")}: signalled`;
  return out;
}

/** what the Space does with an RM: drawn (admitted, unsaid), or kept in the
 *  graph and NOT drawn — «to be completed» (refused) */
export const drawnInSpace = (a: Admission): boolean => a.verdict !== "refused";
