/**
 * MICRO-PT86 (E.D., 20 Dec 2026) · THE DOORS, THE MATERIALS, THE PATH FILE —
 * the one vocabulary EMStudio shares with the site (extendedmatrix.org, «Find
 * your path»). Data, not strings scattered in the screens: the ids are the
 * site's and do not change; the words are in `i18n.ts` (`doors.*`, `have.*`,
 * EN + IT).
 *
 * Perspective (brain, «Extended Matrix è un linguaggio per grafi di conoscenza
 * nel tempo»): in front of the person the INTENTIONS, under them the facets. A
 * door chooses where one starts and closes nothing: every door opens the same
 * graph with the right facet, the right panels and ONE first gesture lit (not
 * a guided procedure).
 *
 * What lives here, pure and checked in node (`scripts/check-doors.mjs`):
 *
 *   · the seven DOORS (id, the workspace and the facet they open on, the
 *     first gesture, the materials they look for first, the training path when
 *     em-academy has one for that door);
 *   · the MATERIALS (the site's «Find your path» ids, the same order, + `hdt`)
 *     and the three that need a community profile, each with its action and
 *     its gesture;
 *   · «the first gesture will be…»: computed from door + materials;
 *   · the PATH FILE `.empath.json` (`{"kind":"em-path","version":1,"door",
 *     "have","from"}`): read leniently, written exactly;
 *   · the STUDY'S STARTING INVENTORY in the em.json header (`header.em_path`,
 *     declared by s3Dgraphy's em.json schema 1.1 since 1.6.0.dev216): the door
 *     the study was born from, its materials with their state, the facets it
 *     chose — metadata of the container, never a field in a node's `data`;
 *   · the EVIDENCE of a material in the graph (when it has «really come in»),
 *     read from the node families and the files the graph cites.
 */
import { classOf, ancestorsOf } from "./rules";

// ── the doors ───────────────────────────────────────────────────────────────

export type DoorId =
  | "document-excavation" | "reconstruct" | "work-with-sources" | "start-from-hdt"
  | "bring-in-data" | "publish-and-tell" | "inspect";

/** the gestures a door or a material can light (main.ts binds each to what exists) */
export type GestureId =
  | "first-unit" | "open-space" | "add-source" | "pick-hdt" | "mapper" | "story"
  | "inspect" | "bring-in" | "open-graph" | "first-usv"
  /** MICRO-PT92 · F3 · the HDT facet's gesture: crown a work (the Study's «The thing») */
  | "crown-work";

/** the facets (facet-row.ts): the public ones and the lab's */
export type FacetId = "matrix" | "graph" | "hdt" | "dtc" | "work" | "landscape";

export interface DoorDef {
  id: DoorId;
  /** the workspace it opens (workspace.ts BUILTIN_WORKSPACES ids) */
  workspace: string;
  /** the facet in front */
  facet: FacetId;
  /** the facets the study looks through, in order (the study remembers them) */
  facets: FacetId[];
  /** the gesture when no material says otherwise */
  gesture: GestureId;
  /** the materials this door looks at first, in order of priority */
  priority: MaterialId[];
  /** the step after the materials (i18n `doors.then.<id>`), or none */
  then: boolean;
  /** em-academy `training/percorsi/<id>.yaml`, when a path starts from this door */
  training?: string;
  /** a door for who already knows what they do: no «what do you have?» */
  skipHave?: boolean;
}

/** The seven doors, in the order of the screen (E.D., 20 Dec 2026: six + the
 *  seventh «I publish and tell»; inspect last, for who already knows). */
export const DOORS: readonly DoorDef[] = [
  { id: "document-excavation", workspace: "canvas", facet: "matrix", facets: ["matrix", "graph"], gesture: "first-unit",
    priority: ["photos", "drawings", "3d-survey", "tabular", "existing-em-graph"], then: true, training: "vr2dch-2027" },
  { id: "reconstruct", workspace: "space", facet: "matrix", facets: ["matrix", "graph", "landscape"], gesture: "open-space",
    priority: ["3d-survey", "drawings", "cad", "written-sources", "photos", "gis", "remote-sensing", "existing-em-graph"], then: true },
  { id: "work-with-sources", workspace: "provenance", facet: "graph", facets: ["graph", "matrix"], gesture: "add-source",
    priority: ["written-sources", "photos", "drawings", "tabular", "existing-em-graph"], then: true },
  { id: "start-from-hdt", workspace: "setup", facet: "hdt", facets: ["hdt", "matrix", "graph"], gesture: "pick-hdt",
    priority: ["hdt", "existing-em-graph", "tabular"], then: true },
  { id: "bring-in-data", workspace: "canvas", facet: "graph", facets: ["graph", "matrix", "hdt"], gesture: "mapper",
    priority: ["tabular", "existing-em-graph", "gis", "cad", "hdt"], then: true },
  { id: "publish-and-tell", workspace: "narrative", facet: "matrix", facets: ["matrix", "graph"], gesture: "story",
    priority: ["existing-em-graph", "3d-survey", "photos"], then: true },
  { id: "inspect", workspace: "setup", facet: "graph", facets: ["graph", "matrix", "hdt"], gesture: "inspect",
    priority: ["existing-em-graph"], then: false, skipHave: true },
];

export const DOOR_IDS: readonly DoorId[] = DOORS.map((d) => d.id);
export function doorDef(id: string | null | undefined): DoorDef | null {
  return DOORS.find((d) => d.id === id) ?? null;
}

// ── the materials ───────────────────────────────────────────────────────────

export type MaterialId =
  | "written-sources" | "drawings" | "photos" | "3d-survey" | "tabular" | "remote-sensing"
  | "gis" | "existing-em-graph" | "cad" | "hdt"
  | "geophysics-data" | "surface-degradation" | "imaging-data";

export interface MaterialDef {
  id: MaterialId;
  /** its gesture (what «→ action» under it does) */
  gesture: GestureId;
  /** a community profile it needs (em-profiles `profiles/<id>`); greyed without it */
  profile?: string;
}

/** The site's «Find your path» materials, the same order, + `hdt`. */
export const MATERIALS: readonly MaterialDef[] = [
  { id: "written-sources", gesture: "add-source" },
  { id: "drawings", gesture: "bring-in" },
  { id: "photos", gesture: "bring-in" },
  { id: "3d-survey", gesture: "bring-in" },
  { id: "tabular", gesture: "mapper" },
  { id: "remote-sensing", gesture: "bring-in" },
  { id: "gis", gesture: "bring-in" },
  { id: "existing-em-graph", gesture: "open-graph" },
  { id: "cad", gesture: "bring-in" },
  { id: "hdt", gesture: "pick-hdt" },
];

/** The materials of a community: lit only when the profile is installed.
 *  `geofisica` exists in em-profiles; `conservazione` is declared here as the
 *  profile these two will need (it does not exist yet: they stay grey). */
export const PROFILE_MATERIALS: readonly MaterialDef[] = [
  { id: "geophysics-data", gesture: "bring-in", profile: "geofisica" },
  { id: "surface-degradation", gesture: "bring-in", profile: "conservazione" },
  { id: "imaging-data", gesture: "bring-in", profile: "conservazione" },
];

export const ALL_MATERIALS: readonly MaterialDef[] = [...MATERIALS, ...PROFILE_MATERIALS];
export const MATERIAL_IDS: readonly MaterialId[] = ALL_MATERIALS.map((m) => m.id);
export function materialDef(id: string): MaterialDef | null {
  return ALL_MATERIALS.find((m) => m.id === id) ?? null;
}
/** a material is usable here: no profile needed, or its profile installed */
export function materialOn(m: MaterialDef, profiles: ReadonlySet<string>): boolean {
  return !m.profile || profiles.has(m.profile);
}

// ── «the first gesture will be…» ────────────────────────────────────────────

export interface FirstGesture {
  /** the gesture now, and the i18n key of its sentence */
  now: GestureId;
  nowKey: string;
  /** the material that decided it (null: the door's own) */
  material: MaterialId | null;
  /** the gesture after it (a second material), or null */
  next: { gesture: GestureId; key: string; material: MaterialId } | null;
  /** the door's step after the materials (`doors.then.<door>`), or null */
  thenKey: string | null;
}

/** the sentence of a material's gesture («Porta dentro il rilievo 3D») */
export const gestureKeyOf = (m: MaterialId): string => `have.gesture.${m}`;

/**
 * The first gesture of a door with these materials: the door's priority order
 * picks the first material it has (its gesture), then the second (the step
 * after); without materials, the door's own gesture. Materials that need a
 * profile count only when the profile is there.
 */
export function firstGesture(door: DoorId, have: readonly string[], profiles: ReadonlySet<string> = new Set()): FirstGesture {
  const d = doorDef(door) ?? DOORS[0];
  const usable = have.filter((id) => { const m = materialDef(id); return !!m && materialOn(m, profiles); }) as MaterialId[];
  const ordered = [...d.priority.filter((m) => usable.includes(m)), ...usable.filter((m) => !d.priority.includes(m))];
  const thenKey = d.then ? `doors.then.${d.id}` : null;
  if (!ordered.length) return { now: d.gesture, nowKey: `doors.gesture.${d.id}`, material: null, next: null, thenKey };
  const a = ordered[0];
  const b = ordered[1];
  return {
    now: materialDef(a)!.gesture, nowKey: gestureKeyOf(a), material: a,
    next: b ? { gesture: materialDef(b)!.gesture, key: `have.next.${b}`, material: b } : null,
    thenKey,
  };
}

// ── the path file (.empath.json) ────────────────────────────────────────────
//
// MICRO-PT88 · its schema is s3Dgraphy's, version 1: spec/em-json/
// em-path.v1.schema.json (https://w3id.org/extendedmatrix/schemas/
// em-path.v1.schema.json), copied into schemas/ by sync-datamodels.sh.
// check-doors validates what `emPathJson` writes and the fixture against it,
// and keeps DOOR_IDS / MATERIAL_IDS equal to its enums. The reader below stays
// tolerant (unknown materials dropped and said), as the schema's description
// asks of readers.
export const EM_PATH_SCHEMA_ID = "https://w3id.org/extendedmatrix/schemas/em-path.v1.schema.json";

export const EM_PATH_KIND = "em-path";
export const EM_PATH_VERSION = 1;
export const EM_PATH_EXT = ".empath.json";
export const EM_PATH_SITE = "extendedmatrix.org/find-your-path";

export interface EmPath {
  kind: typeof EM_PATH_KIND;
  version: number;
  door: DoorId;
  have: MaterialId[];
  from?: string;
}

export const isEmPathName = (name: string | null | undefined): boolean =>
  !!name && name.toLowerCase().endsWith(EM_PATH_EXT);

/** Read a path file: `{ok, path, dropped}` — unknown materials are dropped and
 *  said; a file that is not a path (kind, version, door) is refused with why. */
export function parseEmPath(json: unknown): { ok: true; path: EmPath; dropped: string[] } | { ok: false; why: string } {
  const j = json as Record<string, unknown> | null;
  if (!j || typeof j !== "object" || Array.isArray(j)) return { ok: false, why: "not-object" };
  if (j.kind !== EM_PATH_KIND) return { ok: false, why: "kind" };
  const v = Number(j.version);
  if (!Number.isInteger(v) || v < 1) return { ok: false, why: "version" };
  if (v > EM_PATH_VERSION) return { ok: false, why: "newer" };
  if (!doorDef(String(j.door ?? ""))) return { ok: false, why: "door" };
  const raw = Array.isArray(j.have) ? j.have.map((x) => String(x)) : [];
  const have: MaterialId[] = [];
  const dropped: string[] = [];
  for (const id of raw) {
    if (MATERIAL_IDS.includes(id as MaterialId)) { if (!have.includes(id as MaterialId)) have.push(id as MaterialId); }
    else dropped.push(id);
  }
  const from = typeof j.from === "string" && j.from.trim() ? j.from.trim() : undefined;
  return { ok: true, path: { kind: EM_PATH_KIND, version: EM_PATH_VERSION, door: j.door as DoorId, have, ...(from ? { from } : {}) }, dropped };
}

/** The file the site writes (and EMStudio, «Save this path»): keys in order. */
export function emPathJson(door: DoorId, have: readonly MaterialId[], from: string = EM_PATH_SITE): string {
  const order = MATERIAL_IDS.filter((m) => have.includes(m));
  return JSON.stringify({ kind: EM_PATH_KIND, version: EM_PATH_VERSION, door, have: order, from }, null, 1) + "\n";
}

// ── the study's starting inventory (header.em_path) ─────────────────────────

export type MaterialState = "in" | "pending";
export interface StudyMaterial { id: MaterialId; state: MaterialState }
export interface StudyPath {
  door: DoorId;
  have: StudyMaterial[];
  /** the facets the study looks through (the door's, until the author chooses) */
  facets: FacetId[];
  /** where the choice came from: a path file's `from`, or absent (the screen) */
  from?: string;
  /** ISO date of the choice */
  at?: string;
}

/** the em.json header key (s3Dgraphy spec/em-json/em.v1.1.schema.json) */
export const HEADER_KEY = "em_path";

/** Read `header.em_path` leniently (unknown ids dropped); null when absent. */
export function readStudyPath(header: Record<string, unknown> | null | undefined): StudyPath | null {
  const p = header?.[HEADER_KEY] as Record<string, unknown> | undefined;
  if (!p || typeof p !== "object") return null;
  const d = doorDef(String(p.door ?? ""));
  if (!d) return null;
  const have: StudyMaterial[] = [];
  for (const x of Array.isArray(p.have) ? p.have : []) {
    const r = (typeof x === "string" ? { id: x } : x) as Record<string, unknown>;
    const id = String(r?.id ?? "");
    if (!MATERIAL_IDS.includes(id as MaterialId) || have.some((h) => h.id === id)) continue;
    have.push({ id: id as MaterialId, state: r.state === "in" ? "in" : "pending" });
  }
  const FACETS: FacetId[] = ["matrix", "graph", "hdt", "dtc", "work", "landscape"];
  const facets = (Array.isArray(p.facets) ? p.facets : d.facets).map(String).filter((f): f is FacetId => FACETS.includes(f as FacetId));
  return { door: d.id, have, facets: facets.length ? facets : [...d.facets],
           ...(typeof p.from === "string" && p.from ? { from: p.from } : {}),
           ...(typeof p.at === "string" && p.at ? { at: p.at } : {}) };
}

/** The study path a door + materials make (every material «to bring»). */
export function newStudyPath(door: DoorId, have: readonly string[], from?: string, at?: string): StudyPath {
  const d = doorDef(door) ?? DOORS[0];
  const ids = MATERIAL_IDS.filter((m) => have.includes(m));
  return { door: d.id, have: ids.map((id) => ({ id, state: "pending" as const })), facets: [...d.facets],
           ...(from ? { from } : {}), ...(at ? { at } : {}) };
}

/** The header value (plain JSON, keys in a stable order). */
export function studyPathValue(p: StudyPath): Record<string, unknown> {
  return { door: p.door, have: p.have.map((h) => ({ id: h.id, state: h.state })), facets: [...p.facets],
           ...(p.from ? { from: p.from } : {}), ...(p.at ? { at: p.at } : {}) };
}

/** A material added («+ add a material»), or its state changed; same order as the vocabulary. */
export function withMaterial(p: StudyPath, id: MaterialId, state: MaterialState = "pending"): StudyPath {
  const have = p.have.some((h) => h.id === id)
    ? p.have.map((h) => (h.id === id ? { id, state } : h))
    : [...p.have, { id, state }];
  return { ...p, have: MATERIAL_IDS.filter((m) => have.some((h) => h.id === m)).map((m) => have.find((h) => h.id === m)!) };
}

// ── the evidence: has a material really come in? ────────────────────────────

interface NodeLike { node_type?: string; data?: unknown; url?: unknown; [k: string]: unknown }
interface DocLike { graph?: { nodes?: NodeLike[] } }

const EXT = {
  model: /\.(glb|gltf|obj|ply|fbx|stl|las|laz|e57|3tz|spz|sog)$|tileset\.json$/,
  image: /\.(jpe?g|png|tiff?|webp|heic)$/,
  gis: /\.(shp|gpkg|geojson|kml)$/,
  raster: /\.(tiff?|ecw|jp2|asc)$/,
  cad: /\.(dxf|dwg)$/,
  table: /\.(xlsx?|csv|sqlite|db)$/,
};
function locatorsOf(n: NodeLike): string[] {
  const d = (n.data ?? {}) as Record<string, unknown>;
  return [n.url, d.url, d.path, d.locator, d.file, d.filename]
    .filter((x): x is string => typeof x === "string" && !!x).map((x) => x.toLowerCase());
}
const isA = (n: NodeLike, cls: string): boolean => classOf(n.node_type) === cls || ancestorsOf(n.node_type).includes(cls);

/**
 * The materials the graph shows to have come in, read from what is there: a
 * representation model or a 3D file (3d-survey), a picture (photos), a GIS or
 * raster layer (gis, remote-sensing), a CAD file, a table (tabular), a
 * document (written-sources), a heritage entity or a twin (hdt), stratigraphic
 * units (existing-em-graph). Drawings and the profile materials have no sure
 * sign: they are marked by hand.
 */
export function materialEvidence(doc: DocLike | null | undefined): Set<MaterialId> {
  const out = new Set<MaterialId>();
  for (const n of doc?.graph?.nodes ?? []) {
    if (isA(n, "RepresentationModelNode") || isA(n, "RepresentationModelNodeGroup")) out.add("3d-survey");
    if (isA(n, "HeritageEntityNode") || isA(n, "HDTNode")) out.add("hdt");
    if (isA(n, "DocumentNode")) out.add("written-sources");
    if (isA(n, "StratigraphicNode")) out.add("existing-em-graph");
    for (const l of locatorsOf(n)) {
      if (EXT.model.test(l)) out.add("3d-survey");
      if (EXT.image.test(l)) out.add("photos");
      if (EXT.gis.test(l)) out.add("gis");
      if (EXT.raster.test(l) && /(dem|dtm|dsm|lidar|ortho|sat)/.test(l)) out.add("remote-sensing");
      if (EXT.cad.test(l)) out.add("cad");
      if (EXT.table.test(l)) out.add("tabular");
    }
  }
  return out;
}

/** The inventory as shown: the stored state, or «in» when the graph shows it. */
export function inventoryOf(p: StudyPath, evidence: ReadonlySet<MaterialId>): Array<StudyMaterial & { evident: boolean }> {
  return p.have.map((h) => ({ ...h, state: h.state === "in" || evidence.has(h.id) ? "in" : "pending", evident: evidence.has(h.id) }));
}
