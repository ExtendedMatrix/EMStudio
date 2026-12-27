/**
 * MICRO-SPAZIO-3D p.4 · the base shapes of a sketched proxy, and the sketches
 * of the session.
 *
 * The catalogue is DATA (`rules/shape_catalogue.json`: name, family, primitive,
 * starting dimensions in metres); this module reads it and builds each shape
 * with the three.js handed in (the lazy engine), its base centred on the origin
 * so it is born ON the 3D cursor.
 *
 * A SKETCH is a shape placed in the Space and not yet a proxy: this module's
 * list, shared by every Space window, which the Outliner shows as «sketched».
 * «Associate with a unit» turns it into a proxy (main.ts): its glb, then the
 * chain s3Dgraphy writes, as EM Tools does — and the sketch leaves the list.
 *
 * MICRO-SPAZIO-3D-3 p.6 · a sketch is the person's work: until 16 Oct 2026 it
 * lived in the page only and a reload lost it. Now main.ts keeps the list in
 * the graph's LAYOUT (`layout.sketches`, the view's part of the em.json, saved
 * with the file; `serializeSketches` / `loadSketches`). A sketch may also be a
 * FILE — the proxy a unit had before «Sostituisci»: then `file` says where its
 * glb is, and the shape is that glb, not a primitive.
 */
import catalogue from "./rules/shape_catalogue.json";
import { buildWall, readWallInput, type WallInput } from "./wall-from-plan";
import { readElevationInput, type ElevationInput } from "./from-elevation";
import { readBoxInput, type BoxInput } from "./box-seven-points";
import { readSurfaceInput, unpackMesh, type SurfaceInput, type PackedMesh, type WallPoint } from "./surface-annotation";

/** MICRO-PX3 · an areal of «Annota superficie»: its contour and offset (the
 *  inputs, corrected and cut again while the RM is drawn), and the CUT itself —
 *  the RM's triangles under the contour — kept with it: after a reload the RM
 *  may not be loaded (a tileset's leaves), the areal is shown all the same */
export interface SurfaceStored extends SurfaceInput {
  mesh: PackedMesh;
  /** the areal's annotation: the description of its ONE extractor */
  note?: string;
  /** MICRO-PT126 · an areal separated or joined is not the cut of ONE contour:
   *  its triangles are the truth, its contours are its borders read off them —
   *  `contour` the largest island's, `islands` the others' (each its outer
   *  border, simplified). A correction of a point cuts every contour again from
   *  the model and the shape is a cut again (`derived` goes) */
  islands?: WallPoint[][];
  derived?: "separate" | "join";
  /** what the cut measured, and on what (the paradata and the Item tab say it) */
  info: { area: number; perimeter: number; triangles: number; coverage: number; offset: number;
    scenario: "A" | "B" | "C"; planarity: number; normalVariation: number;
    from: "mesh" | "tiles"; sourceTriangles: number; loops: number; turned: number;
    /** a tileset: the leaves under the contour forced — how many, loaded, their level and the deepest,
     *  how many were already loaded before, and whether the wait ran out */
    tiles?: { leaves: number; loaded: number; level: number; max: number; initially: number; timeout: boolean } };
}
function readSurfaceStored(v: unknown): SurfaceStored | null {
  const inp = readSurfaceInput(v);
  const o = v as Record<string, unknown> | null;
  if (!inp || !o || !unpackMesh(o.mesh)) return null;
  const i = (o.info ?? {}) as Record<string, unknown>;
  const num = (x: unknown) => (Number.isFinite(Number(x)) ? Number(x) : 0);
  const sc = i.scenario === "B" || i.scenario === "C" ? i.scenario : "A";
  // MICRO-PT126 · the other islands' contours, and how the shape was made
  const islands = Array.isArray(o.islands) ? (o.islands as unknown[]).map((r) => readSurfaceInput({ contour: r })?.contour ?? null).filter((r): r is WallPoint[] => !!r) : [];
  const derived = o.derived === "separate" || o.derived === "join" ? o.derived : null;
  return { ...inp, mesh: o.mesh as PackedMesh, ...(typeof o.note === "string" && o.note ? { note: o.note } : {}),
    ...(islands.length ? { islands } : {}), ...(derived ? { derived } : {}), info: { area: num(i.area), perimeter: num(i.perimeter), triangles: num(i.triangles),
    coverage: num(i.coverage), offset: num(i.offset), scenario: sc, planarity: num(i.planarity), normalVariation: num(i.normalVariation),
    from: i.from === "tiles" ? "tiles" : "mesh", sourceTriangles: num(i.sourceTriangles), loops: num(i.loops) || 1, turned: num(i.turned),
    ...(i.tiles && typeof i.tiles === "object" ? { tiles: (({ leaves, loaded, level, max, initially, timeout }) => ({ leaves: num(leaves), loaded: num(loaded),
      level: num(level), max: num(max), initially: num(initially), timeout: timeout === true }))(i.tiles as Record<string, unknown>) } : {}) } };
}

/** MICRO-PX1c · how a proxy drawn in the Space says where it comes from — the
 *  same for every tool of the suite (wall, elevation, the seven-point box of
 *  PX2; the areals when they come):
 *  · `annotate`: the clicks on a document's model become extractors (default on);
 *  · `source.mode` "document" (default, what PX1 did): the proxy is extracted
 *    from a document — `source.document` the one chosen, else the document of
 *    the models the clicks fell on; "semantic": a SEMANTIC SHAPE with no
 *    document, no extractor — a form to refine elsewhere (Blender), said in the
 *    paradata and in the unit's proxy_status («to refine»). */
export interface ProxyDrawing {
  annotate?: boolean;
  source?: { mode: "document" | "semantic"; document?: string | null };
  /** MICRO-PT130 · the unit the shape is for, chosen before drawing (the unit selected when the tool closed) */
  unit?: string;
  /** MICRO-PT130 · where each number of the drawing comes from: the unit's measure, a clicked point, the person, the
   *  tool's initial value (proxy-measures.ts `Origin`); absent: the initial value, as before */
  origins?: Partial<Record<"height" | "thickness" | "depth", { kind: string; property?: string; quale?: string }>>;
}
/** the source read back (absent: a proxy from its document, as PX1) */
export function readProxySource(v: unknown): ProxyDrawing["source"] | undefined {
  const o = v as Record<string, unknown> | null;
  if (!o || typeof o !== "object") return undefined;
  if (o.mode === "semantic") return { mode: "semantic" };
  if (o.mode === "document") return { mode: "document", ...(typeof o.document === "string" && o.document ? { document: o.document } : {}) };
  return undefined;
}
function drawingOf(o: unknown): ProxyDrawing {
  const r = (o ?? {}) as Record<string, unknown>;
  const src = readProxySource(r.source);
  // MICRO-PT130 · the shape's unit and the origins of its numbers travel with the sketch
  const origins: NonNullable<ProxyDrawing["origins"]> = {};
  const ro = (r.origins ?? {}) as Record<string, unknown>;
  for (const k of ["height", "thickness", "depth"] as const) {
    const o = ro[k] as Record<string, unknown> | undefined;
    if (o && typeof o === "object" && typeof o.kind === "string")
      origins[k] = { kind: o.kind, ...(typeof o.property === "string" ? { property: o.property } : {}), ...(typeof o.quale === "string" ? { quale: o.quale } : {}) };
  }
  return { annotate: r.annotate !== false, ...(src ? { source: src } : {}), ...(typeof r.unit === "string" && r.unit ? { unit: r.unit } : {}),
    ...(Object.keys(origins).length ? { origins } : {}) };
}

type V3 = [number, number, number];

export interface ShapeSpec {
  id: string;
  family: string;
  label: Record<string, string>;
  primitive: "box" | "cylinder" | "cone" | "sphere" | "hemisphere" | "plane" | "wedge" | "prism" | "torus" | "arch";
  size?: number[];
  radius?: number;
  height?: number;
  segments?: number;
  sides?: number;
  tube?: number;
  span?: number;
  ring?: number;
  depth?: number;
}

export interface ShapeFamily { id: string; label: Record<string, string> }

export const SHAPE_FAMILIES: ShapeFamily[] = (catalogue as { families: ShapeFamily[] }).families;
export const SHAPES: ShapeSpec[] = (catalogue as unknown as { shapes: ShapeSpec[] }).shapes;

export function shapeById(id: string): ShapeSpec | undefined {
  return SHAPES.find((s) => s.id === id);
}

/** The shape's name in a language, English when it has none there. */
export function shapeLabel(s: { label: Record<string, string> }, lang: string): string {
  return s.label[lang] ?? s.label.en ?? Object.values(s.label)[0] ?? "";
}

/**
 * The shape's geometry, base centred on the origin (y from 0 up), Y-up.
 * `THREE` is the engine's namespace.
 */
export function buildShapeGeometry(THREE: any, s: ShapeSpec): any {
  let g: any;
  const r = s.radius ?? 0.5;
  const h = s.height ?? 1;
  switch (s.primitive) {
    case "box": {
      const [x, y, z] = s.size ?? [1, 1, 1];
      g = new THREE.BoxGeometry(x, y, z);
      break;
    }
    case "cylinder":
      g = new THREE.CylinderGeometry(r, r, h, s.segments ?? 32);
      break;
    case "cone":
      g = new THREE.ConeGeometry(r, h, s.segments ?? 32);
      break;
    case "sphere":
      g = new THREE.SphereGeometry(r, 32, 16);
      break;
    case "hemisphere":
      g = new THREE.SphereGeometry(r, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2);
      break;
    case "plane": {
      const [x, z] = s.size ?? [2, 2];
      g = new THREE.PlaneGeometry(x, z);
      g.rotateX(-Math.PI / 2);
      break;
    }
    case "wedge": {
      // a right-angled ramp: the triangle (0,0) (d,0) (0,h) in the z–y plane,
      // extruded along x
      const [x, y, z] = s.size ?? [1, 1, 1];
      const tri = new THREE.Shape();
      tri.moveTo(0, 0); tri.lineTo(z, 0); tri.lineTo(0, y); tri.lineTo(0, 0);
      g = new THREE.ExtrudeGeometry(tri, { depth: x, bevelEnabled: false });
      g.rotateY(-Math.PI / 2);
      g.center();
      break;
    }
    case "prism":
      g = new THREE.CylinderGeometry(r, r, h, s.sides ?? 3);
      break;
    case "torus":
      g = new THREE.TorusGeometry(r, s.tube ?? 0.15, 16, 48);
      g.rotateX(-Math.PI / 2);
      break;
    case "arch": {
      // a semicircular arch: the ring between the intrados (radius span/2)
      // and the extrados (+ ring), standing on y = 0, extruded `depth` along z
      const ri = (s.span ?? 2) / 2;
      const ro = ri + (s.ring ?? 0.4);
      const sh = new THREE.Shape();
      sh.moveTo(ro, 0);
      sh.absarc(0, 0, ro, 0, Math.PI, false);
      sh.lineTo(-ri, 0);
      sh.absarc(0, 0, ri, Math.PI, 0, true);
      sh.lineTo(ro, 0);
      g = new THREE.ExtrudeGeometry(sh, { depth: s.depth ?? 0.6, bevelEnabled: false, curveSegments: 24 });
      g.translate(0, 0, -(s.depth ?? 0.6) / 2);
      break;
    }
    default:
      g = new THREE.BoxGeometry(1, 1, 1);
  }
  // the base on y = 0, centred in x and z
  g.computeBoundingBox();
  const b = g.boundingBox;
  g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
  g.computeVertexNormals();
  return g;
}

// ── the sketches of the session ──────────────────────────────────────────────

export interface Sketch {
  id: string;
  /** the catalogue's shape, or "file" when the sketch is a glb (`file`) */
  shape: string;
  /** MICRO-SPAZIO-3D-3 · a glb: the proxy a unit had, kept when replaced */
  file?: { url: string; checksum?: string; from?: string };
  /** MICRO-PX1 · shape "wall": the inputs of «Muro da pianta» (the clicks in
   *  the scene's frame, the mode, the height or thickness), kept so the wall
   *  can be generated again after a correction (`wall-from-plan.ts`) */
  wall?: WallInput & ProxyDrawing;
  /** MICRO-PX1c · shape "elevation": the inputs of «Dal prospetto» (the
   *  outline clicked on the visible face, the depth, the side seen) */
  elevation?: ElevationInput & ProxyDrawing;
  /** MICRO-PX2 · shape "box": the seven measurement points of «Scatola a sette
   *  punti» (EM Tools' Proxy Box), in role order, and the pivot */
  box?: BoxInput & ProxyDrawing;
  /** MICRO-PX3 · shape "surface": an areal of «Annota superficie» (its contour,
   *  its offset, the cut out of the RM) */
  surface?: SurfaceStored & ProxyDrawing;
  name: string;
  position: V3;
  /** Euler XYZ, radians */
  rotation: V3;
  scale: V3;
  /** MICRO-PT34 · «Read as…»: the node this geometry was read as (its
   *  representation, the quale footprint) and how — UT, UT0, district, work.
   *  Kept in the layout beside the sketch (not in the node): absent, or its
   *  node gone, the geometry is «to read» (Review · Proposals) */
  readAs?: { node: string; as: string };
  /** MICRO-PT129 · a sketch of a «Modifica forma» session on the proxy of this
   *  unit: shown and edited, NEVER written in the layout (Done replaces the
   *  proxy, Esc takes it away) */
  editOf?: string;
}

const sketches: Sketch[] = [];
const listeners = new Set<() => void>();
let seq = 0;

export function listSketches(): readonly Sketch[] {
  return sketches;
}

export function sketchById(id: string): Sketch | undefined {
  return sketches.find((s) => s.id === id);
}

export function onSketches(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function changed(): void {
  for (const fn of listeners) fn();
}

/** A new sketch of `shape` at `at` (the 3D cursor), upright, scale 1. */
export function addSketch(shape: string, at: V3, name: string, rotation: V3 = [0, 0, 0]): Sketch {
  seq += 1;
  const s: Sketch = { id: `sketch-${seq}`, shape, name: `${name}.${String(seq).padStart(3, "0")}`,
    position: [...at] as V3, rotation: [...rotation] as V3, scale: [1, 1, 1] };
  sketches.push(s);
  changed();
  return s;
}

export function updateSketch(id: string, pose: Partial<Pick<Sketch, "position" | "rotation" | "scale">>, quiet = false): void {
  const s = sketchById(id);
  if (!s) return;
  if (pose.position) s.position = [...pose.position] as V3;
  if (pose.rotation) s.rotation = [...pose.rotation] as V3;
  if (pose.scale) s.scale = [...pose.scale] as V3;
  if (!quiet) changed();
}

export function removeSketch(id: string): void {
  const i = sketches.findIndex((s) => s.id === id);
  if (i < 0) return;
  sketches.splice(i, 1);
  changed();
}

/** The list as the layout keeps it: plain data, the pose rounded to the float. */
export function serializeSketches(): Sketch[] {
  return sketches.filter((s) => !s.editOf).map((s) => ({ id: s.id, shape: s.shape, name: s.name, position: [...s.position] as V3,
    rotation: [...s.rotation] as V3, scale: [...s.scale] as V3, ...(s.file ? { file: { ...s.file } } : {}),
    ...(s.wall ? { wall: wallWithEstimate(s.wall) } : {}),
    ...(s.elevation ? { elevation: JSON.parse(JSON.stringify(s.elevation)) } : {}),
    ...(s.box ? { box: JSON.parse(JSON.stringify(s.box)) } : {}),
    ...(s.surface ? { surface: JSON.parse(JSON.stringify(s.surface)) } : {}),
    ...(s.readAs ? { readAs: { ...s.readAs } } : {}) }));
}

/** MICRO-PT34 · the sketch read as `node` (`as`: UT · UT0 · district · work) */
export function setSketchReading(id: string, node: string | null, as = ""): void {
  const s = sketchById(id);
  if (!s) return;
  if (node) s.readAs = { node, as }; else delete s.readAs;
  changed();
}

/** MICRO-PX1b · a wall as the layout keeps it: its inputs, and — written, not
 *  read back (it is computed again) — the corners of its head ESTIMATED, so the
 *  sketch's paradata says which points are not clicks of a document */
function wallWithEstimate(w: WallInput & ProxyDrawing): WallInput & ProxyDrawing {
  const out = JSON.parse(JSON.stringify(w)) as Record<string, unknown>;
  const r = buildWall(w);
  if (r.ok && r.mesh.estimate.vertices.length)
    out.estimated = { rule: r.mesh.estimate.rule, from: r.mesh.estimate.from,
      points: r.mesh.estimate.vertices.map((i) => r.mesh.head[i].map((c) => Math.round(c * 1e4) / 1e4)) };
  return out as unknown as WallInput & ProxyDrawing;
}

/** A list read back (the layout of a file opened): what is not a sketch is
 *  left out; the next id follows the highest. */
export function loadSketches(list: unknown, keepSession = true): void {
  const tri = (v: unknown, d: V3): V3 => (Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(Number(x))) ? v.map(Number) as V3 : d);
  // MICRO-PT129 · the sketch of a «Modifica forma» session is not the layout's: a layout read back (an Undo inside the session) keeps it
  const session = keepSession ? sketches.filter((s) => s.editOf) : [];
  sketches.length = 0;
  seq = 0;
  for (const s of session) { sketches.push(s); const m = /(\d+)$/.exec(s.id); if (m) seq = Math.max(seq, Number(m[1])); }
  for (const x of Array.isArray(list) ? list : []) {
    const o = x as Record<string, unknown>;
    if (!o || typeof o.id !== "string" || typeof o.shape !== "string") continue;
    const f = o.file as Record<string, unknown> | undefined;
    const wall = o.shape === "wall" ? readWallInput(o.wall) : null;
    const elev = o.shape === "elevation" ? readElevationInput(o.elevation) : null;
    const box = o.shape === "box" ? readBoxInput(o.box) : null;
    const surface = o.shape === "surface" ? readSurfaceStored(o.surface) : null;
    if (o.shape === "surface" && !surface) continue;
    if (o.shape === "elevation" && !elev) continue;
    if (o.shape === "box" && !box) continue;
    if (o.shape !== "file" && !DRAWN_SHAPES.includes(o.shape as DrawnShape) && !shapeById(o.shape)) continue;
    if (o.shape === "file" && !(f && typeof f.url === "string")) continue;
    if (o.shape === "wall" && !wall) continue;
    sketches.push({ id: o.id, shape: o.shape, name: String(o.name ?? o.id),
      ...(wall ? { wall: { ...wall, ...drawingOf(o.wall) } } : {}),
      ...(elev ? { elevation: { ...elev, ...drawingOf(o.elevation) } } : {}),
      ...(box ? { box: { ...box, ...drawingOf(o.box) } } : {}),
      ...(surface ? { surface: { ...surface, ...drawingOf(o.surface) } } : {}),
      position: tri(o.position, [0, 0, 0]), rotation: tri(o.rotation, [0, 0, 0]), scale: tri(o.scale, [1, 1, 1]),
      ...(o.readAs && typeof (o.readAs as Record<string, unknown>).node === "string"
        ? { readAs: { node: String((o.readAs as Record<string, unknown>).node), as: String((o.readAs as Record<string, unknown>).as ?? "") } } : {}),
      ...(f ? { file: { url: String(f.url), ...(typeof f.checksum === "string" ? { checksum: f.checksum } : {}), ...(typeof f.from === "string" ? { from: f.from } : {}) } } : {}) });
    const m = /(\d+)$/.exec(o.id);
    if (m) seq = Math.max(seq, Number(m[1]));
  }
  changed();
}

/** A sketch of a glb (the proxy a unit had), at its own place. */
export function addFileSketch(file: { url: string; checksum?: string; from?: string }, name: string, pose?: { position: V3; rotation: V3; scale: V3 }): Sketch {
  seq += 1;
  const s: Sketch = { id: `sketch-${seq}`, shape: "file", file: { ...file }, name,
    position: [...(pose?.position ?? [0, 0, 0])] as V3, rotation: [...(pose?.rotation ?? [0, 0, 0])] as V3, scale: [...(pose?.scale ?? [1, 1, 1])] as V3 };
  sketches.push(s);
  changed();
  return s;
}

/** MICRO-PX1 · a wall of «Muro da pianta»: its inputs, its pose at the
 *  mesh's origin (upright, scale 1). */
export function addWallSketch(wall: WallInput & ProxyDrawing, at: V3, name: string): Sketch {
  return addDrawnSketch("wall", wall, at, name);
}

/** MICRO-PX1 · a wall's inputs changed (a corrected point, the height): the
 *  scene builds its mesh again; the pose given with it. */
export function updateWall(id: string, wall: WallInput & ProxyDrawing, pose?: Partial<Pick<Sketch, "position" | "rotation" | "scale">>): void {
  updateDrawn(id, "wall", wall, pose);
}

/** MICRO-PX2 · the shapes DRAWN by the tools of the suite, and the field of
 *  the sketch that keeps their inputs: one road to add and to update them */
export const DRAWN_SHAPES = ["wall", "elevation", "box", "surface"] as const;
export type DrawnShape = typeof DRAWN_SHAPES[number];
interface DrawnInputs { wall: WallInput & ProxyDrawing; elevation: ElevationInput & ProxyDrawing; box: BoxInput & ProxyDrawing; surface: SurfaceStored & ProxyDrawing }
/** a drawn shape: its inputs, its pose at the mesh's origin (upright, scale 1) */
export function addDrawnSketch<K extends DrawnShape>(shape: K, input: DrawnInputs[K], at: V3, name: string): Sketch {
  seq += 1;
  const s: Sketch = { id: `sketch-${seq}`, shape, [shape]: JSON.parse(JSON.stringify(input)),
    name: `${name}.${String(seq).padStart(3, "0")}`, position: [...at] as V3, rotation: [0, 0, 0], scale: [1, 1, 1] } as Sketch;
  sketches.push(s);
  changed();
  return s;
}
/** a drawn shape's inputs changed (a point, the depth, the pivot, an annotation): built again; the pose given with it */
export function updateDrawn<K extends DrawnShape>(id: string, shape: K, input: DrawnInputs[K], pose?: Partial<Pick<Sketch, "position" | "rotation" | "scale">>): void {
  const s = sketchById(id);
  if (!s || s.shape !== shape) return;
  (s as unknown as Record<string, unknown>)[shape] = JSON.parse(JSON.stringify(input));
  if (pose?.position) s.position = [...pose.position] as V3;
  if (pose?.rotation) s.rotation = [...pose.rotation] as V3;
  if (pose?.scale) s.scale = [...pose.scale] as V3;
  changed();
}
/** the inputs a drawn sketch keeps (null: not a drawn shape) */
export function drawnOf(s: Sketch): (WallInput | ElevationInput | BoxInput | SurfaceStored) & ProxyDrawing | null {
  return s.shape === "wall" ? s.wall ?? null : s.shape === "elevation" ? s.elevation ?? null : s.shape === "box" ? s.box ?? null
    : s.shape === "surface" ? s.surface ?? null : null;
}

/** MICRO-PX1c · a solid of «Dal prospetto»: its inputs, its pose at the
 *  mesh's origin (the outline's centroid on its mean plane), scale 1. */
export function addElevationSketch(elev: ElevationInput & ProxyDrawing, at: V3, name: string): Sketch {
  return addDrawnSketch("elevation", elev, at, name);
}

/** MICRO-PX1c · its inputs changed (a point, the depth, an annotation): built again. */
export function updateElevation(id: string, elev: ElevationInput & ProxyDrawing, pose?: Partial<Pick<Sketch, "position" | "rotation" | "scale">>): void {
  updateDrawn(id, "elevation", elev, pose);
}

/** MICRO-PT126 · a sketch put back as it was (its id kept): an Undo of «Unisci»
 *  brings back the areals it took away, a Redo of «Separa» the part it made */
export function putSketch(s: Sketch): void {
  const copy = JSON.parse(JSON.stringify(s)) as Sketch;
  const i = sketches.findIndex((x) => x.id === s.id);
  if (i >= 0) sketches[i] = copy; else sketches.push(copy);
  const m = /(\d+)$/.exec(s.id);
  if (m) seq = Math.max(seq, Number(m[1]));
  changed();
}

/** For the checks: forget everything. */
export function clearSketches(): void {
  sketches.length = 0;
  seq = 0;
  changed();
}
