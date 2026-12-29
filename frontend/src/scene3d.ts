/**
 * SPAZIO · the Scena 3D — the representation models of an epoch and the proxies
 * of its units, in one orbitable scene (scrivania v11b).
 *
 * What it draws is decided elsewhere (`space.ts` reads the graph, `main.ts`
 * turns an epoch into items); this module only renders the items it is handed,
 * each as its file state allows:
 *
 *   · `resident` — the glb is fetched and drawn: an RM as it is, a proxy
 *     translucent in the colour of its unit's type (`em_visual_rules`
 *     `material.rgba_color`, linear, as Blender paints it);
 *   · `json` — convex hulls and spheres drawn as they are, from the shape's data;
 *   · `reference` — a file only referenced (somebody's disk), which cannot be
 *     fetched: a dashed CONTOUR with its label. Nothing says how big the file's
 *     content is, so the contour is the room of what is drawn around it (the
 *     scene's extent, or a metre when it is alone) — a place, not a shape;
 *   · `missing` — declared and absent (not in the store, or not found when
 *     fetched): its label only, where it would be;
 *   · `refused` — MICRO-SPAZIO-FIRMATO · the node did not give the file (401/
 *     403: access, not absence): its label says so, where it would be.
 *
 * A file of the room's store is asked through the signed road (`node-road.ts`)
 * and its bytes are parsed: the loader's own request carries no bearer.
 *
 * The camera frames the content when it first arrives and on ⤢ (`frame`),
 * never on an epoch change or a toggle: the reader's point of view is theirs
 * (MICRO-RIFINITURE). three.js is the lazy engine of `embed3d-native.ts`.
 *
 * MICRO-SPAZIO-3D (E.D., 11 Oct 2026) · a working space, with Blender's hands:
 *
 *   · the wheel and the pinch zoom TOWARD THE CURSOR and the orbit centre goes
 *     to the depth of the surface under it (`space-nav.ts`), so the detail is
 *     reached without a wall; OrbitControls keeps only the orbit and the pan;
 *   · a click picks the PROXY under the cursor, ⌘-click (Ctrl elsewhere) the
 *     MODEL, a right click opens the menu of one or the other, Shift + right
 *     click lays the 3D CURSOR on the surface, a double click frames the detail,
 *     Shift+B zooms to a box, `.`/F frames the selection, Home everything;
 *   · a trackpad orbits with two fingers, pans with Shift, zooms with the pinch
 *     — told from a wheel by the graph's rule (`wheel-kind.ts`);
 *   · the Space's OVERLAYS (labels, proxies filled / wire, grid and axes, the
 *     epoch's box, the selection's outline, the gizmo, the cursor, the sketches)
 *     are read from `opts.overlay` at every rebuild and every frame;
 *   · SKETCHES (`shapes3d.ts`) are drawn in a group of their own, born at the
 *     cursor, moved with the gizmo (TransformControls) or with G / R / S as in
 *     Blender, and exported as a glb when they become a unit's proxy.
 */
import { landingRefused, type Refusal } from "./handle-guard";
import { applySmooth, smoothPref } from "./smooth-normals";
import { engine, headBytes, lodLevelOf, probeLods, tilesBarTexts } from "./embed3d-native";
import { onFirstVisible } from "./lazy";
import { nodeBytes, ownedByNode, RoadError, type FetchFailure } from "./node-road";
import { cameraMark, createTilesLayer, formatBytes, governTiles, guardCache, isTilesetUrl, readTilesetJson, sameCameraView, tileDistance, tilesBar, tilesEngine, withDecoders, type RelocateFn, type TilesLayer } from "./tiles3d";
import { createSplatLayer, isSplatMesh, readPlyHeader, splatEngine, splatRendererFor, type SplatLayer } from "./splat3d";
import { SPLAT_PICK_OPACITY, tilesetDeclaresSplats, type SplatKind } from "./splat-rules";
import { createErrorGovernor, ERROR_PROFILES, type ErrorChoice, type ErrorGovernor, type Hardware } from "./tiles-error";
import { remoteTilesEngine, threadFailed, threadSupport, tilesThread, type RemoteEngine } from "./tiles-remote";
import type { OverlayKey, OverlayValueKey } from "./overlays";
import { proxyVertexColours, type PaleoCurve } from "./paleosurface";
import {
  alignedView, AXIS_INDEX, AXIS_VECTOR, boxZoom, freeAxes, modalHeader, threeToBlender, type ModalWords, clipPlanes, flyArrival, flightBetween, flightMs, DRAG_PX, dragIntent, dragZoomFactor,
  frameSphere, grabPan, isMacPlatform, keypadAction, modalKey, modalLabel, modalValue, orthoBoxZoom, orthoHalf, orthoZoom,
  pointerIntent, sceneCentre, spaceKeyAction, PICK_WAIT_MS, DOUBLE_MS, startModal, wheelFactor, zoomTowards,
  gizmoHit, gizmoLayout, gizmoView, viewBetween, GIZMO_AXES, type GizmoAxis,
  type AlignedView, type Box6, type CamState, type DragIntent, type ModalMode, type ModalState, type Pose,
  type SpaceKeyAction, type V3,
} from "./space-nav";
import { medianPoint, pickUnder, type LastPick } from "./space-selection";
import { altReleaseDue, altSide, bigTurn, pickByDistance, screenShare, SSE_PX, versionError, type FlowVersion } from "./lod-flow";
import { buildShapeGeometry, listSketches, shapeById, updateSketch, type Sketch } from "./shapes3d";
import { buildWall } from "./wall-from-plan";
import { buildBox } from "./box-seven-points";
import { buildElevation } from "./from-elevation";
import { unpackMesh } from "./surface-annotation";
import { fingersOf, trackpadClassifier } from "./wheel-kind";
import { estimateMb, lighterThatFits, mbSay, roomFor, type Weight } from "./memory-guard";
import { cutEdges } from "./threed-edges";
import type { ThreedStyle } from "./palette";
import { createSceneMirror, type SceneMirror } from "./space-mirror";
import { convexHull } from "./footprint";
import { repAutoPoints, repChoose, repClusterLabel, repClusters, repMembersOpacity, repPt8Rules, repRules, type RepForm, type RepNode, type RepPlace } from "./pattern-representation";
import { spaceRenderer, type SpaceRendererParts } from "./space-renderer";

export interface SceneItem {
  kind: "rm" | "proxy";
  /** the RM, or the UNIT a proxy belongs to (a click selects it) */
  id: string;
  label: string;
  state: "resident" | "reference" | "missing" | "refused" | "json";
  /** the glb to fetch, for `resident` */
  url?: string;
  resourceId?: string;
  /** linear rgb of the unit's type, for a proxy */
  rgb?: [number, number, number];
  /** NIGHT-TAGLI-E-NEUTRE · the 3D style of the unit's type (em_visual_rules
   *  `threed`, `nodeThreedStyle`): faces shown or not and their opacity (× the
   *  global proxy opacity), the type's own edges. Absent = as before 1.6.44 */
  threed?: ThreedStyle | null;
  /** MICRO-SPAZIO-3D-2 · the object's transform, in three's axes, applied over
   *  the file as it is (the glb is never changed): absent = identity */
  pose?: Pose;
  /** the outline's colour (hex), e.g. the RM's placement axis */
  edge?: string;
  convexshapes?: number[][];
  spheres?: number[][];
  selected?: boolean;
  /** MICRO-SPAZIO-3D-3 · the ACTIVE object (the last clicked), as Blender's:
   *  its outline light, the other selected ones a darker orange */
  active?: boolean;
  /** MICRO-3DTILES · the tileset of the same model (proposed over the threshold) */
  tileset?: string;
  /** TEMPLU MARE v2 · C1 · `url` IS a tileset, in this form, whatever it ends
   *  with: a store URL (`…/asset/sha256:…`) names no `.3tz` */
  tiles?: "directory" | "3tz";
  /** MICRO-PX7 · `url` IS a Gaussian splat, in this form (`splatKindOf`): drawn
   *  by Gaussian Splat Lite (`splat3d.ts`), a single model or a stream */
  splat?: SplatKind;
  /** MICRO-TILESET-CARTELLA · a dropped tileset (a preview): its files from
   *  this reader, `url` only its name in the scene */
  tilesSource?: { readEntry(path: string): Promise<Uint8Array | null> };
  /** MICRO-DROP-3TZ-GRANDE · frame it when its root's volume arrives (once a
   *  layer): a dropped tileset is what the reader asked to see. Measured on
   *  TempluMare_2013.3tz dropped on E.D.'s Space with TempluMare v7 open: the
   *  scene had framed the temple (y ≈ 490 m) and the preview, centred at the
   *  origin, stayed out of the camera — the renderer never asks a tile it does
   *  not see, and the bar said «1 file read · first tile at …» for ever */
  frameOnArrival?: boolean;
  /** MICRO-ANTEPRIMA-AGGANCIATA · how its layer starts (a new layer only): the
   *  mode and the errors' multiplier of the preview it was attached from — the
   *  loading the person chose on the preview passes to the model */
  tilesStart?: { mode: "auto" | "manual"; errorScale?: number | "auto"; errorChoice?: ErrorChoice };
  /** MICRO-P-GEOREF-PER-GRAFO · a MODEL in a system of its own (its `data.frame`):
   *  the transform from its frame into its graph's scene (column-major, three's
   *  axes), applied over its pose as a parent — the file and the pose untouched.
   *  Absent = the model is in its graph's system */
  frameMatrix?: number[] | null;
  /** MICRO tileset, shift e epoche · the tileset's frame (a CRS minus a shift):
   *  the layer is relocated into the study's frame (`TilesLayer.relocate`) */
  tilesRelocate?: { key: string; fn: RelocateFn } | null;
  /** MICRO-SPAZIO-3D-3 p.10 · the model's versions as a flow of LOD by the
   *  distance (`lod-flow.ts`): the scene draws the one the camera asks for,
   *  starting from `flowStart` (the lightest) */
  flow?: FlowVersion[];
  flowStart?: string;
  /** MICRO-TIL05 (row T4) · on a web or mobile profile the model has no version
   *  within the profile's band and none made for the profile: the flow draws
   *  its lightest, and the strip says so */
  noLight?: boolean;
  /** MICRO-SPAZIO-3D-3 p.12 · a container and its tileset, one or the other by
   *  the distance: the group, which side this item is, the tileset's error (m) */
  alt?: { group: string; role: "tileset" | "models"; err: number;
    /** MICRO-TILESET-CONTENITORE · the container's mode (a manual one draws
     *  one side only), its name and, for a member not in the flow, the level
     *  it draws («LOD2»): the strip says what is drawn */
    mode?: "models" | "tileset" | "auto"; name?: string; level?: string };
  /** MICRO-SPAZIO-3D-3 p.14 · the decorators of its label, as the graph's: a
   *  glyph of the datamodel (`kind`, author / licence / embargo / epoch) or a
   *  short text (PD n, «!»), each in its overlay's group */
  decor?: Array<{ group: "rights" | "pd" | "warning" | "epoch"; kind?: string; text?: string; title: string; inherited?: boolean }>;
  /** MICRO-SPAZIO-3D-3 p.6 · a proxy's other parts (more `geometry` properties):
   *  drawn with it, each with its own pose; G / R / S move the first */
  parts?: Array<{ url: string; resourceId?: string; pose?: Pose }>;
  /** MICRO-PROVA-DEV47 p.3a · `url` is an OBJ: read with three's OBJLoader and
   *  the MTLLoader of the .mtl it calls, each file through `modifier` (a file
   *  set's other files, from its `has_file` edges) */
  obj?: { modifier?: (u: string) => string };
  /** what the graph knows of the file: `size_bytes`, `primitives.points` */
  bytes?: number | null;
  points?: number | null;
  /** MICRO-MEMORIA-SESSIONE p.1 · …its triangles and its texture's side (the
   *  guard of memory estimates the page's cost from them), and the other
   *  versions it could draw instead (proposed when it does not fit) */
  tris?: number | null;
  textureSide?: number | null;
  lighter?: Array<{ versionId: string; label: string; bytes?: number | null; tris?: number | null; textureSide?: number | null }>;
}

export interface SceneTexts {
  loading: string;
  noEngine: string;
  /** a file the scene cannot fetch: the RM's name, and its resource (a model
   *  that lives only in a .blend is said so, not «cannot be fetched») */
  referenceOnly: (name: string, resourceId?: string) => string;
  /** `resourceId`: MICRO-PERCORSI-WINDOWS, a file online only says so */
  missing: (name: string, resourceId?: string) => string;
  /** MICRO-SPAZIO-FIRMATO · the node refused the file (access) */
  refused: (name: string) => string;
  /** MICRO-3DTILES · a glb over the threshold, and the two ways on */
  overLimit: (name: string, size: string, limit: string) => string;
  openTileset: string;
  loadAnyway: string;
  lodNote: (n: number) => string;
  /** MICRO-MEMORIA-SESSIONE p.1 · a model the memory has no room for: its
   *  estimate, the room left, which one decided (the ceiling, the machine) */
  memoryOver?: (name: string, need: string, room: string, by: "ceiling" | "machine") => string;
  /** MICRO-D-GIS-DOCUMENTI p.9 · the reason ON the row of a model held back
   *  (over the threshold, too many points, no room in memory), and the head
   *  of the band that gathers those rows */
  gateWhy?: (kind: "bytes" | "points" | "memory", x: string, lim: string) => string;
  gatesHead?: (n: number) => string;
  /** …«Carica <versione> (≈ n MB)» */
  useVersion?: (label: string, mb: string) => string;
  /** MICRO-SPAZIO-3D · the box zoom armed, the modal's hint */
  boxZoom?: string;
  modalHint?: string;
  /** MICRO-SPAZIO-3D-3 p.4b · the header's words (Move, Rotate, Scale, plane,
   *  local, free) and the numbers in the person's language */
  modalWords?: ModalWords;
  /** p.5 · «aggancio alla faccia» (G with Ctrl), «a scatti» (R / S with Ctrl) */
  snapFace?: string;
  snapStep?: string;
  num?: (v: number, digits: number) => string;
  /** MICRO-SPAZIO-3D-2 · the view's name, top left («Frontale · Ortometrica») */
  viewName?: (view: AlignedView | null, ortho: boolean) => string;
  /** Shift+C on an empty scene */
  centreEmpty?: string;
  /** MICRO-VIEWER-SPAZIO-EMTREE p.4 · the overlay «Statistiche», top left */
  stats?: (s: SceneStats) => string;
  /** MICRO-SPAZIO-COMPATTO p.4 · …in short, on one small line (a click gives the words above) */
  statsShort?: (s: SceneStats) => string;
  /** MICRO-PT29 · the FPS alone, for the mid viewport's line (`tiles`: the worker's, when it draws the tiles apart) */
  /** MICRO-PT31 · `who`: who draws the scene now (the worker all of it, or the page — then `tiles` is the worker's) */
  fpsLine?: (fps: number, tiles: number | null, who: "worker" | "page") => string;
  /** p.3 · the chip in the scene's corner: a tileset's mode, levels and memory */
  tilesChip?: (s: import("./tiles3d").TilesStatus, more: number) => string;
  /** …its tooltip */
  tilesChipTitle?: string;
  /** MICRO-GIZMO-ASSI · the navigation gizmo's tooltips: an end («Vista
   *  frontale (1)»), the column (zoom, pan, frame all, perspective ⇄ orthographic) */
  gizmo?: { axis: (a: GizmoAxis, view: AlignedView) => string; zoom: string; pan: string; home: string; ortho: string; label: string };
}

/** MICRO-SPAZIO-3D-2 · what the Preferences say of the navigation. */
export interface SceneNavPrefs {
  /** «Emula mouse a 3 tasti»: Alt + left is the middle button */
  emulate3: boolean;
  /** «Emula tastierino»: the top row's digits are the keypad's */
  emulateNumpad: boolean;
  /** «Auto Perspective»: an orbit from an aligned orthographic view goes back to perspective */
  autoPerspective: boolean;
  /** a middle button was seen on this device */
  middleSeen: boolean;
  /** the left drag selects with a box (`leftSelects` of space-nav) */
  leftSelects: boolean;
  /** MICRO-SPAZIO-3D-3 · the left drag pans (the Preferences' «Pan») */
  leftPans?: boolean;
  /** PARTE 0b · «Inverti l'orbita del trackpad»: two fingers orbit against the drag */
  invertTrackpadOrbit?: boolean;
}

/** MICRO-SPAZIO-3D-2 · the camera as the N panel shows it. */
export interface SceneView {
  view: AlignedView | null;
  ortho: boolean;
  /** the lens, in mm on a 36 mm frame (Blender's), from the vertical field */
  lensMm: number;
  fov: number;
}

/** MICRO-SPAZIO-3D · what was under a right click (or a Ctrl-click on a Mac). */
export interface SceneMenuRequest {
  /** what the menu is about: the proxy (no key), the model (⌘ / Ctrl), a
   *  sketch, or nothing under the pointer */
  kind: "proxy" | "rm" | "sketch" | "none";
  id: string | null;
  /** the page coordinates of the click */
  x: number;
  y: number;
  /** the surface point under it, when there is one */
  point: V3 | null;
}

export interface SpaceSceneHandle {
  /** MICRO-PL09 p.0 · `release`: the document changed (closed, another in
   *  front) — after this rebuild everything the scene holds for items no longer
   *  there leaves the memory: the files' cache, the GPU's geometries and
   *  textures, the tilesets, the flow's versions, the chip's counter */
  update(items: SceneItem[], o?: { release?: boolean }): void;
  /** frame what is drawn; `smooth`: a flight (MICRO-SEG14) */
  frame(smooth?: boolean): void;
  /** MICRO-TESTATE-COERENTI p.6 · does the camera see anything of what is drawn?
   *  null when nothing has a box yet */
  inView?(): boolean | null;
  dispose(): void;
  /** MICRO-SPAZIO-3D · the camera, for «Indietro» */
  camera(): CamState | null;
  setCamera(c: CamState): void;
  /** frame the items (`rm:<id>`, `proxy:<unit>`, `sketch:<id>`); false when none is drawn.
   *  `smooth`: the passage of an aligned view, about 200 ms (none with «Reduce motion») */
  frameKeys(keys: string[], smooth?: boolean): boolean;
  /** the 3D cursor */
  cursor(): V3;
  setCursor(p: V3): void;
  /** frame the 3D cursor («Inquadra il cursore») */
  frameCursor(): void;
  /** Shift+B, armed from outside (a menu) */
  armBoxZoom(): void;
  /** MICRO-PT126 · B, armed from outside (the edit mode's «Riquadro») */
  armBoxSelect?(): void;
  /** MICRO-MF05 · the LASSO, armed from outside (the lab's «Lasso · new
   *  functional unit»): the next left drag draws a free polygon; at the release
   *  `done` gets the keys of what is drawn whose centre falls inside it
   *  (proxies, models, sketches — as the box), Shift held or not. Esc disarms. */
  armLasso?(done: (keys: string[], shift: boolean) => void): void;
  /** …the same, with a polygon of page pixels given (a check) */
  lassoKeys?(poly: Array<{ x: number; y: number }>): string[];
  /** MICRO-PT126 · a scene point on the page (null: behind the camera), and the ray under a page point */
  project?(p: V3): { x: number; y: number } | null;
  rayAt?(x: number, y: number): { o: V3; d: V3 } | null;
  /** the sketches: draw again from `shapes3d`'s list; select one */
  syncSketches(): void;
  selectSketch(id: string | null): void;
  selectedSketch(): string | null;
  /** MICRO-SPAZIO-3D-3 · the sketches selected, and the active one (the gizmo's) */
  setSketchSelection(ids: string[], active: string | null): void;
  /** a sketch as a glb in its OWN frame, and its pose apart (MICRO-SPAZIO-3D-2:
   *  the transform goes into the data), for «Associate with a unit» */
  sketchGlb(id: string): Promise<{ glb: ArrayBuffer; pose: Pose } | null>;
  /** a shape dropped at a page point: the surface under it and its normal */
  surfaceAt(x: number, y: number): { point: V3; normal: V3 } | null;
  /** re-read the overlays (no reload) */
  applyOverlays(): void;
  /** the file each model is drawn from (a LOD chosen, a tileset) */
  drawnUrl(key: string): string | undefined;
  /** s3Dgraphy 1.6.31 · the centre of an object's box in its own frame, in the
   *  data's axes (Blender's, Z up): the default pivot; null when not loaded */
  localCentre(key: string): V3 | null;
  /** the world box of a drawn object (three's axes), null when not drawn */
  boxOf(key: string): [V3, V3] | null;
  /** MICRO-PT7 · the convex hull in plan (three's x, z) of a drawn object's
   *  vertices (a sketch, a proxy, a model), world frame, and its heights; null
   *  when not drawn — the areal a sketch declares for a pattern */
  planHull?(key: string): { ring: Array<[number, number]>; y0: number; y1: number } | null;
  /** MICRO-PT8 · a pattern's DERIVED place as drawn now (three's x, z ring;
   *  its point), null when it is declared or not drawn */
  patternHull?(id: string): { ring: Array<[number, number]>; y0: number; y1: number; point: V3 | null } | null;
  /** MICRO-PROVA-DEV48 p.2 · a tileset model's leaf tiles (`rm:<id>`), in the
   *  scene's frame; null when the scene has no layer for it */
  leavesOf(key: string): Promise<{ boxes: [V3, V3][]; tiles: number; leaves: number; unread: string[]; regions: number } | null>;
  /** MICRO-TILESET-CONTENITORE p.3 · what a container draws now, in words (the strip's line) */
  altLine(group: string): string | null;
  /** MICRO-SPAZIO-COMPATTO p.3 · a tileset's controls for another place (the
   *  Inspector): a second bar of the same layer; null when it is not drawn */
  tilesControls(key: string): { el: HTMLElement; dispose(): void } | null;
  /** MICRO-ANTEPRIMA-AGGANCIATA · a tileset's loading now (`rm:<id>`): its mode
   *  and the errors' multiplier; null when the scene has no layer for it */
  tilesState(key: string): { mode: "auto" | "manual"; errorScale: number | "auto"; errorChoice: ErrorChoice } | null;
  /** MICRO-SEG25 · how each item is drawn now (pending, mesh, tiles, gated, label…) */
  drawnAs(): Array<{ kind: string; id: string; as: string; url?: string }>;
  /** MICRO-SEG25 · each tileset of the scene: its root, its files, a root asked again */
  tilesProgress(): Array<{ id: string; rootReady: boolean; failed: string | null; files: number; bytes: number; busy: boolean; tries: number; retrying: boolean }>;
  /** …and the popover of the chip, opened or closed */
  tilesPopover(open?: boolean): boolean;
  /** MICRO-SPAZIO-3D-2 · the view (aligned, orthographic) and the lens */
  view(): SceneView;
  setView(v: AlignedView): void;
  toggleOrtho(): void;
  /** MICRO-PT28 H · the smooth surfaces of tilesets and models (vertex normals):
   *  set (the argument) and read — on, the models' roots, the bytes of normal */
  smooth(on?: boolean): { on: boolean; models: number; modelBytes: number; tileBytes: number };
  /** Shift+C: the cursor at the median of what is drawn, the view on most of it */
  centreScene(quiet?: boolean): boolean;
  /** the modal G / R / S on the selected object (sketch, proxy, model) */
  startModal(mode: ModalMode): boolean;
  /** MICRO-GEOGLOBO · the globe of the Space (null: none) */
  setGeo(g: GeoDriver | null): void;
  /** MICRO-GIS-BASE · the GIS layers of the graph (`gis-scene.ts`): a second
   *  driver beside the globe, drawn with or without the territory */
  setGis(g: GeoDriver | null): void;
  /** MICRO-GEO12 · the layers a plugin describes (`space.layer@1`, `plugin-layers.ts`):
   *  a third driver, drawn with or without a georeference */
  setLayers(g: GeoDriver | null): void;
  /** MICRO-PT146 · the simulation of the event selected (`simulation-space.ts`): a fourth
   *  driver, its bodies drawn over the epoch and gone with it */
  setSimulation(g: GeoDriver | null): void;
  /** MICRO-GEOREF-GRAFO p.3 · the box of the models drawn (three's axes), null while none has come */
  contentBox(): [V3, V3] | null;
  /** MICRO-PX3 · «Annota superficie»: the triangles of a model (`rm:<id>`) that
   *  meet a WORLD box (scene frame), as a soup (9 numbers each) — its meshes,
   *  or, for a tileset, the LEAVES loaded under its focus (else what is drawn);
   *  null when the scene does not draw it */
  /** MICRO-PT129 · the triangles of a unit's proxy as drawn (scene frame, its pose applied), indexed; null when not loaded */
  proxyWorldMesh?(unitId: string): { positions: number[]; indices: number[] } | null;
  surfaceTriangles?(key: string, box: [V3, V3]): { positions: Float32Array; owners: Uint32Array; triangles: number; from: "mesh" | "tiles"; meshes: number } | null;
  /** MICRO-PX3 · a tileset (`rm:<id>`): its leaves under the world box forced
   *  (null: the focus taken away) and where they stand; null: not a tileset */
  focusTiles?(key: string, box: [V3, V3] | null): { leaves: number; loaded: number; pending: number; levelLoaded: number; levelMax: number } | null;
}

/** MICRO-GEOGLOBO · what the scene hands the globe (`globe3d.ts`) once its
 *  engine is up: its parts, and the camera's two doors (read, write) */
export interface GeoCtx {
  THREE: any;
  scene: any;
  renderer: any;
  host: HTMLElement;
  camera: () => any;
  camState: () => CamState;
  /** the camera put (the Space's orbit pivot is the target) */
  applyCam: (c: CamState) => void;
  setOrtho: (on: boolean) => void;
  /** the view that frames what is drawn (from above, for the plan) */
  siteView: (top: boolean) => CamState;
  /** MICRO-GLOBO-INTERAZIONE p.1 · the box of the models drawn (three's axes),
   *  null while none has come */
  contentBox?: () => [V3, V3] | null;
  /** MICRO-TR1 · the models' outline in plan (three's x/z): the tilesets' hulls
   *  read from their coarse tiles (`TilesLayer.footprint`), a tileset not read
   *  yet and every other model by their box's corners; `tol` the hulls' own
   *  approximation (m); `from` says which. null while nothing is drawn */
  footprint?: () => { pts: [number, number][]; tol: number; from: "footprint" | "mixed" | "box"; minY: number } | null;
  /** MICRO-GLOBO-INTERAZIONE p.2 · the camera put with its up (the globe's hands:
   *  north is not the scene's +y), the pivot at `target`; the vertical field */
  setPose?: (pos: V3, target: V3, up: V3) => void;
  fov?: number;
}

/** MICRO-GEOGLOBO · the globe, driven by the scene: called once a frame */
export interface GeoDriver {
  attach(ctx: GeoCtx): void;
  detach(): void;
  update(): void;
  /** the globe's hands have the pointer (the globe mode, a flight): the
   *  Space's gestures stand aside */
  ownsPointer(): boolean;
  /** a far plane the scene must reach (the horizon), or null */
  far(): number | null;
  /** the scene's camera changed (perspective ⇄ orthographic) */
  setCamera(camera: any): void;
  /** MICRO-PF3 · something of its own still moves or loads (a flight, its
   *  tiles): the scene keeps drawing; absent = it moves only with the camera */
  busy?(): boolean;
}

/** MICRO-VIEWER-UNICO p.4 · a mark drawn over the scene: a reading of the
 *  document shown (a spot height, a plane, a line), or the one being traced.
 *  Vertices in three's axes (the caller converts the data's). */
export interface SceneMark {
  id: string;
  /** MICRO-SERVSF-FINE-ISTANZE p.3 · `chain`: the dashed line of an object's instances */
  kind: "point" | "line" | "polyline" | "plane" | "chain";
  vertices: V3[];
  label: string;
  selected?: boolean;
  /** the trace in progress (dashed, no label click) */
  draft?: boolean;
  /** MICRO-OUTLINER-EPOCHE-TOOLTIP p.4 · an extractor shown though its document
   *  is not lit (its eye forced): faint and dashed */
  ghost?: boolean;
  /** MICRO-PX1b · an ESTIMATED point (a wall's hidden side): not a reading of a document */
  est?: boolean;
  /** MICRO-PX3 · a PATH (a contour draped on a model, hundreds of vertices): the line only, no dot per vertex */
  path?: boolean;
}

/** MICRO-PT7 · a pattern as the Space may represent it (volume, areal, point
 *  by the distance: `pattern-representation.ts`). The caller gives what the
 *  graph says; the scene measures and draws. Coordinates in three's axes. */
export interface ScenePattern {
  id: string;
  name: string;
  /** the strength of the source (evidenceColour), a CSS colour */
  color: string;
  /** the inner line of the role: null = exemplar (single outline) */
  roleLine: "solid" | "dashed" | "dotted" | null;
  /** its sub-patterns */
  children: string[];
  /** the units (recursively) whose proxies a DERIVED representation is the hull of */
  units: string[];
  /** DECLARED (the quale footprint on the pattern): a point, or a ring in plan (x, z) — wins over the derived */
  declared?: { point?: [number, number | null, number]; ring?: Array<[number, number]>;
               /** MICRO-PT10 · the inner rings of a declared areal (holes) */
               holes?: Array<Array<[number, number]>> } | null;
  /** MICRO-PT8 · s3Dgraphy's AUTOMATIC point (the barycentre of what its
   *  sub-patterns and members declare), three's axes: used when the Space
   *  derives nothing (no proxy drawn) and nothing is declared */
  derivedPoint?: [number, number | null, number] | null;
  selected?: boolean;
  /** MICRO-PT28 C/D · its scale; the pattern of the CURRENT scale it is read
   *  under (itself, or the nearest one above it) and that pattern's name: what
   *  the pin says */
  scale?: string | null;
  labelOf?: string;
  label?: string;
}
export interface ScenePatterns { sig: string; roots: string[]; items: ScenePattern[];
  /** MICRO-PT28 C/D · the scale the labels follow (null: each pin its own name) */
  scale?: string | null }

/** MICRO-PT35 p.4 · EMBARGO (lab) · the FOOTPRINTS of the landscape units (UT,
 *  −UT, district): the quale `footprint` (WKT) of each, already in three's axes
 *  (main.ts + landscape-footprints.ts), drawn flat on the ground with the
 *  colours, the line and the shape of its type in the visual rules
 *  (`em_visual_rules` node_styles UT · UT0 · district): the outline in its
 *  border colour and style, the inside in its fill, the glyph (its shape, an
 *  inline <svg> made by the caller) and the name on the centroid. */
export interface SceneLandFootprints {
  sig: string;
  items: Array<{ id: string; name: string; type: string;
    /** the outer ring and the holes, (x, z) */
    rings: Array<Array<[number, number]>>;
    border: string; fill: string; style: "solid" | "dashed" | "dotted";
    glyphHtml: string; selected: boolean }>;
}

/** MICRO-PT9 · EMBARGO (lab) · the palaeosurface of the epoch in front, already in
 *  three's axes and coloured by the render mode (main.ts + paleosurface.ts): the
 *  interpolated surfaces (a mesh per USV/s), the spot heights (a glyph of CONSTANT
 *  screen size, the gradient's halo on the ground), the cores (a cylinder per
 *  tract, a minimum radius on screen). A `sig` that changes only when it changes. */
export interface ScenePaleo {
  sig: string;
  surfaces: Array<{ id: string; positions: Float32Array; colors: Float32Array; indices: Uint32Array; opacity: number }>;
  glyphs: Array<{ id: string; p: V3; color: string; shape: string; hollow: boolean; neutral: boolean; title: string }>;
  halos: Array<{ p: V3; r: number; color: string; opacity: number }>;
  cores: Array<{ id: string; x: number; z: number; tracts: Array<{ y0: number; y1: number; color: string; inView: boolean;
    /** MICRO-PT21 · the ends in plan (three's x, z) when the tract is not under (x, z): an inclined sounding */
    a?: [number, number] | null; b?: [number, number] | null }>; collarY: number | null; bottomY: number | null;
    /** MICRO-PT21 · the collar line's ends in plan (head, deepest end) when not vertical under (x, z) */
    collarAt?: [number, number] | null; bottomAt?: [number, number] | null }>;
  glyphPx: number; coreRadiusM: number; coreMinPx: number;
  /** MICRO-PT12 · the gradient on the PROXIES of the USV/s born from USD through a combiner:
   *  the cited anchors in three's (x, z), the radius, the curve, the two family colours */
  proxyTints?: Array<{ unit: string; anchors: Array<[number, number]>; radius: number; curve: PaleoCurve; exponent: number; from: string; to: string }>;
}

/** MICRO-PT14 · EMBARGO (lab) · the extractors placed in the world, lit and
 *  filtered by the caller (main.ts + extractors-space.ts), already in three's
 *  axes: a glyph of CONSTANT screen size coloured by its kind, a vertical
 *  stroke to its bottom when it has one, its label on hover; a drawing tool
 *  SNAPS to the glyph and to the stroke's other end (`snapPx`). */
export interface SceneExtractors {
  sig: string;
  glyphPx: number; snapPx: number; outline: string;
  /** MICRO-PT16, MICRO-PT19, MICRO-PT21 · the EM glyph of screen size and a thin
   *  stroke to the bottom, the one way (no tube: the «sigaretta» of a core is the
   *  USD's, render_modes.core). The item's colour paints the stroke only. */
  drawAs?: "glyph";
  /** MICRO-PT19 · the extractor's EM glyph (an inline <svg> of 2d_glyphs, canonical
   *  colours): THE form of every item; the scene draws no shape of its own */
  glyphHtml: string;
  /** …the key of 2d_glyphs it is (said to the probes and the check) */
  glyphKey?: string;
  items: Array<{ id: string; p: V3; bottom: V3 | null; color: string; linked: boolean; label: string; selected: boolean }>;
}

/** MICRO-ME5 · step 4: the ms the worker holds its uploads after each wheel or pointer of the page
 *  (0 = never; a probe's `__EM_UPLOAD_HOLD__` wins) — measured in the report, see there */
export const UPLOAD_HOLD_MS = 0;

/** MICRO-SP6 p.2 (E.D., 7 Dec 2026: «una opzione di autohide per i
 *  decoratori, attiva di default») · the threshold is a SHARE of the Space's
 *  diagonal, as the scale from the distance of PT3 (`FM_DISTANCE_SHARE`), not
 *  metres: a decorator is whole while its object fills at least `FAR_SHOW` of
 *  it on the screen, fades between, and is gone under `FAR_GONE` [scelta SP6,
 *  measured in the report] */
export const FAR_SHOW = 0.1;
export const FAR_GONE = 0.06;
/** the opacity of a decorator whose object fills `share` (pure: the checks call it) */
export function farAlpha(share: number | null, show = FAR_SHOW, gone = FAR_GONE): number {
  if (share == null || !Number.isFinite(share)) return 1;
  if (share >= show) return 1;
  if (share <= gone) return 0;
  return Math.round(((share - gone) / (show - gone)) * 100) / 100;
}

/** MICRO-VIEWER-SPAZIO-EMTREE p.4 · what the renderer drew in its last frame */
export interface SceneStats { triangles: number; vertices: number; objects: number; calls: number; points: number; fps: number }

/** MICRO-GEO13 · a tool's click: the surface hit and, on a plane of a plugin's
 *  layer (space.layer@1), the plane's item and where on its picture ([0, 1]) */
export interface ToolHit {
  point: V3; normal: V3 | null; key: string; vertex?: V3 | null;
  layer?: { item: string; plugin: string; layer: string; uv: [number, number] } | null;
  /** MICRO-PX1c · the surface around the click: a ring of rays at `toolRing()`
   *  pixels (each the point hit and its normal), to read an EDGE of the mesh */
  ring?: Array<{ p: V3; n: V3 | null }> | null;
  /** MICRO-PX1c · where the click was, in page pixels (a field opens there) */
  screen?: { x: number; y: number } | null;
  /** MICRO-PX7 · the point is on a Gaussian splat: taken where the alpha of
   *  the first splat crossed reaches `opacity` (GSL's `minRaycastOpacity`);
   *  no normal, no vertex — a splat has no surface */
  splat?: { opacity: number } | null;
  /** MICRO-PT14 · the point SNAPPED to an extractor lit in the Space (its glyph,
   *  or the other end of its stroke): the extractor's id — the proxy drawn so
   *  cites it in its provenance */
  extractor?: string | null;
}

export interface SpaceSceneOptions {
  texts: SceneTexts;
  /** MICRO-NARRATIVE-MODULI p.12 · true while nobody can see the scene (a
   *  story's scene scrolled away): no frame is drawn, the loop keeps turning */
  paused?: () => boolean;
  /** MICRO-VIEWER-UNICO p.4 · a plain left click (or a double click) with a
   *  tool armed: the surface under it — or null — goes to the caller FIRST;
   *  true = the click was the tool's (nothing is picked, no zoom) */
  onTool?: (hit: ToolHit | null, dbl: boolean) => boolean;
  /** …the marks to draw, read at every frame (cheap: a few points), and a click on one */
  marks?: () => SceneMark[];
  /** MICRO-SP6 p.2 · «Hide when far» (the Overlays' decorators, on by default):
   *  a mark (dot + label) and a label of a proxy / a model fade out when their
   *  object fills less than `FAR_SHOW` of the Space's diagonal on the screen,
   *  and are gone under `FAR_GONE`. Not asked = never hidden (the Viewer, a story) */
  hideFar?: () => boolean;
  /** MICRO-PT7 · the patterns to represent (null: none — the overlay off, the
   *  community build); read at every drawn frame, so the caller keeps it cheap
   *  (a `sig` that changes only when what it says changes) */
  patterns?: () => ScenePatterns | null;
  /** …a click on a pattern's point (its icon or its name) */
  onPatternPick?: (id: string) => void;
  /** MICRO-PT8 · the right click on a pattern's point (its menu: «Dai una rappresentazione…», «Confronta con…») */
  onPatternMenu?: (id: string, x: number, y: number) => void;
  /** MICRO-PT35 · the footprints of the landscape units (null: the overlay off, the community build) */
  landFootprints?: () => SceneLandFootprints | null;
  /** …a click on one (its glyph or its name): the node */
  onLandFootprintPick?: (id: string) => void;
  /** MICRO-PT9 · the palaeosurface of the epoch in front (null: the overlay off, the community build) */
  paleo?: () => ScenePaleo | null;
  /** …a click on an interpolated surface: its USV/s and the point (three's axes) */
  onPaleoPick?: (unitId: string, p: V3) => void;
  /** …a click on a spot height's glyph: its extractor */
  onPaleoSpot?: (extractorId: string) => void;
  /** MICRO-PT14 · the extractors lit in the Space (null: the overlay off, the community build) */
  extractors?: () => SceneExtractors | null;
  /** …a click on an extractor's glyph (no tool armed): its node selected */
  onExtractorPick?: (extractorId: string, add: boolean) => void;
  /** …a drawing tool armed: the glyphs let the click through, and it snaps to them */
  toolArmed?: () => boolean;
  onMark?: (id: string) => void;
  /** MICRO-RITOCCHI-CHIARI p.3 · the point mark that G (or a drag of its label)
   *  moves now — the selected 3D extractor with a point anchor — and where it is */
  markGrab?: () => { id: string; at: V3 } | null;
  /** …its new place, when the gesture is confirmed (the scene's frame, Y up) */
  onMarkMoved?: (id: string, to: V3) => void;
  /** …the words of the bar while it moves */
  markMoveHint?: string;
  onPickUnit?: (unitId: string) => void;
  onPickRm?: (rmId: string) => void;
  /** MICRO-SPAZIO-3D · a click on nothing (Blender deselects) */
  onPickNone?: () => void;
  onPickSketch?: (id: string | null) => void;
  /** a right click: the caller opens the menu */
  onMenu?: (m: SceneMenuRequest) => void;
  /** the 3D cursor moved */
  onCursor?: (p: V3) => void;
  /** a jump of the view is about to happen (double click, box): «Indietro» */
  onBeforeJump?: () => void;
  /** a key the scene leaves to the caller (T, Shift+A, ⌘[): true = handled */
  onKeyAction?: (a: SpaceKeyAction, e: KeyboardEvent) => boolean;
  /** a sketch moved, turned or scaled (on release) */
  onSketchChange?: (id: string) => void;
  /** the 3D has the focus: the keys are the Space's */
  isFocused?: () => boolean;
  /** the Space's overlays (`overlays.ts`, view `space`) */
  overlay?: (k: OverlayKey) => boolean;
  /** MICRO-GIZMO-ASSI · the sliders of «Geometry» (the proxies' opacity) */
  overlayValue?: (k: OverlayValueKey) => number;
  /** MICRO-PL06 p.0 · the edge angle this view sets over the rules' (null: each
   *  type keeps its own `feature_angle_deg`) — Overlays ▸ Geometry */
  edgeAngle?: () => number | null;
  /** items not selectable (the Outliner's arrow), by key */
  locked?: () => ReadonlySet<string>;
  /** MICRO-RITOCCHI-CHIARI p.4 · the keys whose position is locked (the padlock):
   *  never moved, rotated, scaled — and what to say when a gesture finds one */
  pinned?: () => ReadonlySet<string>;
  onPinned?: (key: string) => void;
  /** a sketch shown (the Outliner's eye, «Isola») */
  sketchVisible?: (id: string) => boolean;
  /** the epoch's name, for its box */
  epochLabel?: () => string;
  /** a resident file did not come: the caller marks it missing — or, when
   *  the node refused it (401/403), refused. `unanswered`: no HTTP answer at
   *  all (the bridge or the node not listening yet, the desktop's sidecar
   *  still starting) — not a verdict on the file: the caller asks again */
  onNotFound?: (resourceId: string, why: FetchFailure, unanswered?: boolean) => void;
  /** MICRO-WINDOWS-MODELLI p.1 · a model's load ended: `error` null when it
   *  came, else what the loader said (a network error too: the caller decides
   *  when a silence is worth a line) */
  onLoadOutcome?: (key: string, label: string, url: string, error: unknown | null) => void;
  /** MICRO-TILE-METASHAPE · a tile of a tileset did not load (the first, and how many so far): once per tileset */
  onTileError?: (key: string, label: string, url: string, error: { file: string; message: string; count: number }) => void;
  /** MICRO-3DTILES · the threshold and the tiles' memory (the Preferences) */
  limit?: { bytes: number; points: number };
  /** MICRO-ME4 · the tilesets drawn in a thread of their own (Preferences ▸
   *  «Spazio in un thread suo», off by default; a probe's `__EM_SPACE_THREAD__`
   *  "worker" | "page" wins), read when a tileset opens: `tiles-remote.ts` */
  tilesThread?: () => boolean;
  /** MICRO-ME5 · the WHOLE scene drawn in that thread (the Space only: a scene whose pixels are read back —
   *  the Narrative's stills — stays on the page); same switch, a probe's `__EM_SPACE_THREAD__` "worker" wins,
   *  "tiles" = only the tilesets (ME4) */
  drawThread?: () => boolean;
  /** MICRO-MEMORIA-SESSIONE p.1 · the guard of memory: the scene's ceiling (the
   *  Preferences) and what the machine has free (the bridge; null = unknown),
   *  read at each rebuild; a model gated, and the version the person chose instead */
  memory?: () => { ceilingMb: number; availableMb: number | null };
  onMemoryGate?: (g: { key: string; label: string; need: number; room: number; by: "ceiling" | "machine"; lighter: string | null }) => void;
  onLighter?: (rmId: string, versionId: string) => void;
  tilesMemoryMB?: number;
  /** MICRO-ERRORE-GEOMETRICO · the tilesets' error: the machine's profile and the
   *  person's choice in the Preferences ("auto" = the viewer's governor), read
   *  at each step of the governor */
  tilesError?: () => { hardware: Hardware; choice: ErrorChoice };
  /** MICRO-SPAZIO-3D-2 · the navigation's Preferences, read at every press */
  nav?: () => SceneNavPrefs;
  /** the first press of a middle button on this device */
  onMiddleSeen?: () => void;
  /** a box selection: the keys of the objects whose centre falls in it
   *  (`proxy:` `rm:` `sketch:`; Shift: added) */
  onBoxSelect?: (keys: string[], extend: boolean) => void;
  /** MICRO-SPAZIO-3D-3 · a click that picks (`rm:` `proxy:` `sketch:`, null
   *  on nothing), Shift held or not: the caller applies Blender's rule
   *  (`space-selection.ts`). When given, it replaces onPickUnit / onPickRm /
   *  onPickNone / onPickSketch */
  onPick?: (key: string | null, shift: boolean) => void;
  /** MICRO-VIEWER-SPAZIO-EMTREE p.1 · a double click slower than the click's
   *  wait: the pick of its first click is undone (the caller restores the
   *  selection it had before it) */
  onPickUndo?: () => void;
  /** p.2 · false: a plain click picks nothing — the Viewer, where the click is
   *  the annotation tools' and Alt + click selects the mesh */
  plainPicks?: boolean;
  /** a short notice (Shift+C on an empty scene) */
  onNotice?: (text: string) => void;
  /** the view changed (aligned, ortho): the N panel follows */
  onView?: (v: SceneView) => void;
  /** the selected object that G / R / S moves when no sketch is selected
   *  (`proxy:<unit>`, `rm:<id>`), and its transform written on release */
  transformTarget?: () => string | null;
  onTransform?: (key: string, pose: Pose, pivot?: V3 | null) => void;
  /** MICRO-SPAZIO-3D-3 · every selected object G / R / S moves (sketches
   *  too), the active last; on release, ONE call with all their poses */
  transformTargets?: () => string[];
  onTransformMany?: (poses: Array<{ key: string; pose: Pose; pivot?: V3 | null }>) => void;
  /** MICRO-SPAZIO-3D-3 p.12 · what a container's automatic choice shows now */
  onAltState?: (group: string, shown: "tileset" | "models") => void;
  /** MICRO-PT140 p.7b · an «automatic» container none of whose models loaded: its tileset is tried */
  onAltFallback?: (group: string, name: string, models: number) => void;
  /** MICRO-TILESET-CONTENITORE p.3 · the strip's words for what a container
   *  draws («Survey2015 · automatico · tileset (livelli 4–7)»), and a call
   *  when they change (the N panel's line follows) */
  altLine?: (x: { group: string; name: string; mode: string; side: "tileset" | "models"; levels: string }) => string;
  onAltLine?: () => void;
  /** MICRO-SPAZIO-3D-3 p.10 · a version of a model in the flow was drawn (the Outliner's dot follows) */
  onVersionDrawn?: (rmId: string, versionId: string) => void;
  /** MICRO-SPAZIO-COMPATTO p.3 · a click on the tileset's chip: true when the
   *  Inspector took it (the controls there), else the chip opens its popover */
  onTilesChip?: (itemId: string | null) => boolean;
  /** MICRO-PROVA-DEV48 p.5 · a file loaded and counted (triangles, vertices, its
   *  box in its own frame): the caller keeps it in the measures' cache */
  onMeasured?: (url: string, m: { tris: number; verts: number; box: [[number, number, number], [number, number, number]] | null }) => void;
  /** the flow's words: «Versioni automatiche», and its line (levels · MB) */
  flowTitle?: string;
  /** MICRO-TIL05 · the strip's words for the models of the flow with no light version */
  flowNoLight?: (n: number) => string;
  /** MICRO-SPAZIO-3D-3 p.14 · a datamodel glyph (2d_glyphs) for a label's decorator */
  glyph?: (kind: string) => HTMLElement;
  /** MICRO-SPAZIO-3D-3 p.9 · a floating panel reduced to its title (the person's, per view) */
  panelFolded?: (key: string) => boolean;
  onPanelFold?: (key: string, folded: boolean) => void;
  /** p.10 · the flow's strip title */
  /** MICRO-SPAZIO-3D-3 p.6 · the fetchable address of a sketch's glb (a kept proxy) */
  sketchFileUrl?: (s: Sketch) => string | undefined;
  /** MICRO-SPAZIO-3D-3 p.5 · «Allinea alla normale» (the N panel; off by default) */
  snapAlign?: () => boolean;
  /** MICRO-PX1b · a provisional solid drawn see-through (the wall being drawn
   *  or corrected), read at every frame: rebuilt only when `sig` changes; never
   *  picked, never a click's surface */
  preview?: () => ScenePreview | null;
  /** MICRO-PX1b · the pointer over the view while a tool draws: the point of
   *  the HORIZONTAL plane through `hoverAnchor()` under it (no surface is
   *  ray-cast at every move: fluid on a heavy model) — the elastic side */
  hoverAnchor?: () => V3 | null;
  /** MICRO-PX3 · …or the point of THIS plane under the pointer (a contour on a
   *  wall's face is not horizontal): read first, `hoverAnchor` when null */
  hoverPlane?: () => { o: V3; n: V3 } | null;
  /** MICRO-PT126 · `ray`: the pointer's ray (scene frame, unit direction) — the
   *  caller may put the point ON its own triangles (the areal's contour) */
  onToolHover?: (p: V3 | null, ray?: { o: V3; d: V3 }) => void;
  /** MICRO-PX1c · the radius in pixels of the ring of rays cast around a tool's
   *  click (0 / absent: none) — only at the click, never at a move */
  toolRing?: () => number;
  /** MICRO-PX1b · handles drawn over the view (the points of a wall), dragged
   *  with the mouse: while moving, the surface of a MODEL under the pointer
   *  (`rm:` — never a proxy nor a sketch), once per frame */
  handles?: () => SceneHandle[];
  onHandle?: (e: SceneHandleEvent) => void;
  /** MICRO-PT126 · «Modifica forma»: a left click (or the second of a double
   *  click) handed to the caller first, with the pointer's ray — true: taken */
  editClick?: (q: { x: number; y: number; o: V3; d: V3; shift: boolean; ctrl: boolean; dbl: boolean }) => boolean;
  /** …while true, the box (B, the left drag that selects) and the lasso give
   *  the caller their polygon of page pixels (`onEditRegion`), not the objects */
  editRegion?: () => boolean;
  onEditRegion?: (poly: Array<{ x: number; y: number }>, shift: boolean) => void;
}

/** MICRO-PX1b · a see-through solid of the caller's */
export interface ScenePreview { sig: string; positions: number[]; indices: number[]; origin: V3 }
/** MICRO-PX1b · a handle: a point of the plan, of the head, a point of the head's
 *  surface, a side's «+», an estimated corner (shown, not dragged) */
export interface SceneHandle { id: string; p: V3; kind: "plan" | "top" | "inner" | "mid" | "est" | "face" | "depth"; active?: boolean; title?: string;
  /** MICRO-PX1c · the handle slides on this axis (the depth of «From elevation»), not on a surface */
  axis?: { o: V3; d: V3 };
  /** MICRO-PX1c · classes more (`has-note`: the point carries an annotation) */
  cls?: string }
export interface SceneHandleEvent {
  id: string;
  phase: "start" | "move" | "end" | "cancel" | "click";
  /** where the handle is now (scene frame); null at start / click / cancel */
  point: V3 | null;
  /** the model under it (`rm:<id>`), null: off any model */
  key: string | null;
  /** MICRO-PT126 · Shift held at the press (a click adds the point to the ones chosen) */
  shift?: boolean;
  /** MICRO-PT137 p.6 · a `cancel` because the release had nowhere sane to land (the plane seen edge-on, a point far from the models): the handle stays where it was */
  refused?: Refusal;
}

interface Drawn {
  item: SceneItem;
  /** what was drawn: a mesh, a contour, or only a label — MICRO-3DTILES: a
   *  tileset, or a glb held back by the threshold */
  /** «released»: a container's tileset whose tiles left the memory (MICRO-TILESET-CONTENITORE) */
  as: "mesh" | "contour" | "label" | "pending" | "tiles" | "gated" | "released" | "splat";
  /** the file actually drawn (a LOD set's chosen level, a tileset) */
  url?: string;
}

/** MICRO-PT138 · the address a model was asked at: an OBJ's is virtual
 *  (`representation.ts`), and a failure is said, and probed, at the real one */
const realUrl = (u: string, obj?: { modifier?: (u: string) => string }): string => obj?.modifier?.(u) ?? u;

/** The 3D cursor as Blender draws it: a ring of red and white dashes, and a
 *  crosshair in black and white. A screen element, the same size at every zoom. */
/** MICRO-SPAZIO-3D-3 · Blender's outline colours: the active, the other selected */
/** MICRO-PF3 · every add and remove of a three object on the page: three's
 *  `Object3D.add/remove` counted, once per page (`countSceneMutations`). A
 *  scene whose objects changed since its last frame draws again; one whose
 *  objects, camera and loads stand still rests (`mountSpaceScene`'s tick). */
const sceneMut = { n: 0 };
function countSceneMutations(THREE: any): void {
  const P = THREE?.Object3D?.prototype as any;
  if (!P || P.__emMutCount) return;
  P.__emMutCount = true;
  const add = P.add, remove = P.remove;
  P.add = function (this: any, ...a: any[]) { sceneMut.n++; return add.apply(this, a); };
  P.remove = function (this: any, ...a: any[]) { sceneMut.n++; return remove.apply(this, a); };
}
/** MICRO-PF3 · the handle's verbs that change what the scene shows: each wakes
 *  it (its reads — the camera, the boxes, the states — do not) */
const WAKING_VERBS = ["update", "frame", "setCamera", "frameKeys", "setCursor", "frameCursor", "armBoxZoom", "armBoxSelect", "armLasso", "syncSketches",
  "selectSketch", "setSketchSelection", "focusTiles", "tilesPopover", "setView", "toggleOrtho", "centreScene", "startModal", "applyOverlays",
  "setGeo", "setGis", "setLayers", "setSimulation"] as const;

const SEL_ACTIVE = 0xffaa40;
const SEL_OTHER = 0xf15800;
const selCls = (item: { selected?: boolean; active?: boolean }): string => (item.selected ? (item.active ? " sel act" : " sel") : "");

const CURSOR_SVG = `<svg width="38" height="38" viewBox="-19 -19 38 38" aria-hidden="true">
<circle r="9" fill="none" stroke="#fff" stroke-width="2.4"/>
<circle r="9" fill="none" stroke="#e02020" stroke-width="2.4" stroke-dasharray="4.71 4.71"/>
<g stroke="#000" stroke-width="1.4"><line x1="-18" y1="0" x2="-11" y2="0"/><line x1="11" y1="0" x2="18" y2="0"/>
<line x1="0" y1="-18" x2="0" y2="-11"/><line x1="0" y1="11" x2="0" y2="18"/></g>
<g stroke="#fff" stroke-width="0.6"><line x1="-18" y1="0" x2="-11" y2="0"/><line x1="11" y1="0" x2="18" y2="0"/>
<line x1="0" y1="-18" x2="0" y2="-11"/><line x1="0" y1="11" x2="0" y2="18"/></g></svg>`;

export function mountSpaceScene(host: HTMLElement, opts: SpaceSceneOptions): SpaceSceneHandle {
  let items: SceneItem[] = [];
  let disposed = false;
  let rebuild: (() => void) | null = null;
  /** MICRO-PL09 p.0 · the next rebuild gives back what is not in use (`update(…, {release})`) */
  let releaseNext = false;
  let frameIt: ((smooth?: boolean) => void) | null = null;
  let cleanup: (() => void) | null = null;
  const drawn = new Map<string, Drawn>();
  const ov = (k: OverlayKey): boolean => opts.overlay?.(k) ?? (k !== "s3_proxy_wire" && k !== "s3_axis_z" && k !== "s3_labels_sketch" && k !== "s3_stats");
  const val = (k: OverlayValueKey, def: number): number => opts.overlayValue?.(k) ?? def;
  /** MICRO-GIZMO-ASSI · the proxies' opacity, filled or in wireframe */
  const proxyOpacity = (): number => (ov("s3_proxy_wire") ? val("s3_opacity_wire", 0.9) : val("s3_opacity_proxy", 0.42));
  // MICRO-SPAZIO-3D · the parts the handle reaches once the engine is up
  let api: Partial<SpaceSceneHandle> = {};
  /** MICRO-PF3 · the scene draws for `ms` more (the engine's tick sets it) */
  let wakeScene: (ms?: number) => void = () => {};
  /** MICRO-GEOGLOBO · the globe, and the scene's parts once the engine is up */
  let geo: GeoDriver | null = null;
  let gis: GeoDriver | null = null;
  let plgLayers: GeoDriver | null = null;
  let simulation: GeoDriver | null = null;
  let geoCtx: GeoCtx | null = null;
  /** MICRO-ME5 · the page draws from now on (the globe has a renderer of its own on the page) */
  let pageDraws: (why: string) => void = () => undefined;
  /** MICRO-PT31 · the cause the page drew for is gone (the globe off): the whole Space back to the worker if it can */
  let pageLeaves: (why: string) => boolean = () => false;
  let holdOff: (() => void) | null = null;
  let cursorAt: V3 = [0, 0, 0];
  let cursorSet = false;
  let sketchSel: string | null = null;
  /** MICRO-SPAZIO-3D-3 · every sketch selected (`sketchSel` is the active one) */
  let sketchSet = new Set<string>();
  // the probes' seam: what the scene holds, and where a unit sits on screen
  const probe = host as unknown as {
    __space?: () => unknown;
    /** MICRO-MEMORIA-SESSIONE p.1 · what the guard counts (MB) and its two numbers */
    __spaceGuard?: () => unknown;
    __spaceScreenOf?: (id: string) => { x: number; y: number } | null;
    __spaceWorldBox?: (k: string) => number[] | null;
    __spaceCamera?: () => number[];
    /** MICRO-GIZMO-ASSI · the navigation gizmo, the camera's matrices, a camera set */
    __spaceGizmo?: () => unknown;
    __spaceCamMatrix?: () => unknown;
    __spaceSetCam?: (c: CamState) => void;
    __spaceFlights?: () => { flying: boolean; log: Array<{ why: string; at: number; ms: number; to: CamState; reduced: boolean }> };
    __spaceCamState?: () => CamState;
    __spaceTiles?: () => unknown;
    __spaceTilesUp?: () => unknown;
    __spaceLoadTimes?: () => Record<string, number>;
    __spaceMeshesOf?: (id: string) => { meshes: number; verts: number; other: number };
    __spaceTileScreenOf?: (uri: string) => { x: number; y: number } | null;
    /** TEMPLU MARE v2 · C1 · the world box of what an item drew (a model's
     *  meshes, a tileset's loaded tiles): [minx, miny, minz, maxx, maxy, maxz] */
    __spaceBoxOf?: (id: string) => number[] | null;
    /** MICRO-SPAZIO-3D · the surface under a page point, what it belongs to */
    __spaceDown?: (x: number, z: number, only?: string) => { y: number; key: string } | null;
    __spaceHit?: (x: number, y: number) => { point: number[]; kind: string; id: string; distance: number; normal: number[] } | null;
    __layerHit?: (x: number, y: number) => { point: V3; distance: number; layer: NonNullable<ToolHit["layer"]> } | null;
    /** a world point on the page */
    __spaceProject?: (p: number[]) => { x: number; y: number } | null;
    __spaceCursor?: () => number[];
    __spaceSketches?: () => unknown;
    __spaceModal?: () => string | null;
    __spaceOverlays?: () => Record<string, boolean>;
    __spaceClip?: () => number[];
    /** MICRO-SPAZIO-3D-3 · what the scene draws as selected, and the active */
    __spaceSelected?: () => { selected: string[]; active: string | null };
    /** NIGHT-TAGLI-E-NEUTRE · per unit, how its proxy is drawn: the faces'
     *  material (shown, opacity, linear rgb) and its lines (the type's style, or «contour») */
    __spaceProxyLook?: () => Record<string, { visible: boolean; opacity: number; rgb: number[]; edges: string[]; segments: number[] }>;
    /** MICRO-TAGLI-3D-DECISIONI · decision 4, for the checks: every proxy mesh's
     *  origin moved to the centre of its volume («centre») — in memory, the
     *  geometry translated by −c and the mesh by +c, the drawing unchanged; the
     *  study and its files are not touched — and a unit's centre on the screen */
    __spaceProxyOrigins?: (to: "centre") => number;
    __spaceUnitScreen?: (unitId: string, down?: number) => { x: number; y: number; origin: number[] } | null;
    /** MICRO-PT3 p.7 · «the scale from the distance»: per group of units (a
     *  pattern's members), the diagonal of the box their proxies
     *  make on the screen, a share of the canvas diagonal — 1e9 when the camera is inside it or the box crosses
     *  behind it (as close as it gets), null when none of them has a proxy */
    __spaceFootprints?: (groups: string[][]) => Array<number | null>;
    /** MICRO-PT33 · the camera at the distance where `units` fill `share` of the diagonal */
    __spaceFrameShare?: (units: string[], share: number, smooth?: boolean) => boolean;
  };
  probe.__spaceSelected = () => ({ selected: items.filter((i) => i.selected).map((i) => `${i.kind}:${i.id}`),
    active: items.find((i) => i.active) ? `${items.find((i) => i.active)!.kind}:${items.find((i) => i.active)!.id}` : null });
  probe.__space = () => [...drawn.values()].map((d) => ({ kind: d.item.kind, id: d.item.id, state: d.item.state, as: d.as,
    ...(d.url ? { url: d.url } : {}) }));

  const status = document.createElement("div");
  status.className = "scn-status";
  status.textContent = opts.texts.loading;
  host.appendChild(status);

  onFirstVisible(host, () => {
    if (disposed) return;
    void (async () => {
      let E: any;
      try { E = await engine(); } catch { status.textContent = opts.texts.noEngine; return; }
      if (disposed) return;
      const { THREE, GLTFLoader, OrbitControls, ConvexGeometry, TransformControls, GLTFExporter } = E;
      countSceneMutations(THREE);
      const size = () => ({ w: Math.max(200, host.clientWidth || 600), h: Math.max(160, host.clientHeight || 360) });
      let { w, h } = size();
      // MICRO-SPAZIO-3D · a logarithmic depth buffer: the near plane follows the
      // zoom down to a tenth of a millimetre, and the far keeps the whole temple
      // MICRO-ME5 · the whole Space in its worker when wanted and possible: the page keeps the scene as a
      // model and opens no WebGL (`space-renderer.ts`); else (or as soon as something only the page can
      // draw comes) the WebGL renderer of always, on the same canvas
      const forcedThread = (globalThis as { __EM_SPACE_THREAD__?: string }).__EM_SPACE_THREAD__;
      const wantFull = forcedThread ? forcedThread === "worker" : !!opts.drawThread?.();
      const sup0 = threadSupport();
      let fullWhy = !wantFull ? "off" : !(sup0.worker && sup0.offscreen && sup0.transfer) ? "unsupported" : threadFailed() ? "failed" : "worker";
      let fullRemote: RemoteEngine | null = null;
      let mirror: SceneMirror | null = null;
      if (fullWhy === "worker") {
        fullRemote = remoteTilesEngine(THREE, host, { full: true });
        if (await fullRemote.ready) mirror = createSceneMirror();
        else { fullWhy = "failed"; fullRemote.dispose(); fullRemote = null; }
        if (disposed) { fullRemote?.dispose(); return; }
      }
      // what only the page can draw (set below, once the scene's parts exist)
      let refuseMirror: () => string | null = () => null;
      const draw: SpaceRendererParts = spaceRenderer(THREE, fullRemote, mirror, () => refuseMirror());
      if (!fullRemote) draw.toPage(fullWhy);
      const renderer = draw.renderer;
      // MICRO-ME5 · step 4: while the page's wheel or pointer is busy (the graph, the Tabular, the Space
      // itself) the worker holds its texture uploads a moment (`tile-gpu-upload.ts holdUploads`)
      const holdMs = Number((globalThis as { __EM_UPLOAD_HOLD__?: number }).__EM_UPLOAD_HOLD__ ?? UPLOAD_HOLD_MS);
      if (fullRemote && holdMs > 0) {
        const doc = host.ownerDocument;
        let at = 0;
        const onInput = (e: Event) => {
          if (e.type === "pointermove" && !(e as PointerEvent).buttons) return;
          const n = performance.now();
          if (n - at < 40) return;
          at = n;
          fullRemote?.input(holdMs);
        };
        const evs = ["wheel", "pointerdown", "pointermove"];
        for (const ev of evs) doc.addEventListener(ev, onInput, { capture: true, passive: true });
        holdOff = () => { for (const ev of evs) doc.removeEventListener(ev, onInput, true); };
      }
      renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
      renderer.setSize(w, h);
      renderer.domElement.className = "scn-canvas";
      const scene = new THREE.Scene();
      // MICRO-SPAZIO-3D-2 · two cameras, one view: the perspective, and the
      // orthographic drawn from the same CamState (keypad 5)
      const FOV = 40;
      const persp = new THREE.PerspectiveCamera(FOV, w / h, 0.01, 2000);
      persp.position.set(6, 5, 9);
      let ortho: any = null;
      let camera: any = persp;
      let isOrtho = false;
      /** the orthographic's distance to the pivot, as the perspective's would be */
      let orthoT = 10;
      /** the aligned view the camera is in (keypad 1 3 7), until an orbit */
      let aligned: AlignedView | null = null;
      /** the orthographic was put by an aligned view (Auto Perspective takes it back) */
      let orthoAuto = false;
      scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a60, 2.2));
      const key = new THREE.DirectionalLight(0xffffff, 1.2);
      key.position.set(4, 8, 6);
      scene.add(key);
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;
      // MICRO-SPAZIO-3D-2 · the mouse is the scene's own, as Blender's
      // (`dragIntent`): the controls keep only the touch gestures and the
      // damping; the zoom is toward the cursor, the right button the menu's
      controls.enableZoom = false;
      controls.mouseButtons = { LEFT: null, MIDDLE: null, RIGHT: null };
      const content = new THREE.Group();
      scene.add(content);
      // the decorators: grid and axes, the epoch's box (rebuilt with the content)
      const decor = new THREE.Group();
      scene.add(decor);
      // the sketches: a group of their own, never cleared by a rebuild
      const sketchGroup = new THREE.Group();
      scene.add(sketchGroup);
      // MICRO-PX1b · the caller's see-through solid (a wall being drawn): never picked
      const previewGroup = new THREE.Group();
      previewGroup.name = "wall-preview";
      scene.add(previewGroup);
      const labels = document.createElement("div");
      labels.className = "v3d-labels scn-labels";
      // MICRO-VIEWER-UNICO p.4 · the readings of the document, over the scene
      const MARKNS = "http://www.w3.org/2000/svg";
      const marksEl = document.createElementNS(MARKNS, "svg");
      marksEl.setAttribute("class", "scn-marks");
      const markLabels = document.createElement("div");
      markLabels.className = "scn-mark-labels";
      // MICRO-PX1b · the handles of a wall, dragged
      const handlesEl = document.createElement("div");
      handlesEl.className = "scn-handles";
      const cursorEl = document.createElement("div");
      cursorEl.className = "scn-cursor";
      cursorEl.innerHTML = CURSOR_SVG;
      const modalEl = document.createElement("div");
      modalEl.className = "scn-modal hidden";
      const boxEl = document.createElement("div");
      boxEl.className = "scn-box hidden";
      const loader = new GLTFLoader();
      // TEMPLU MARE v2 · a web version of a model is Draco-compressed («Prepare
      // for a use…»): the decoder the tilesets use, set once before the first load
      let dracoSet: Promise<void> | null = null;
      const withDraco = (): Promise<void> => (dracoSet ??= tilesEngine()
        .then((T) => { withDecoders(loader, E, T, renderer); }).catch(() => undefined));
      // a model, or why it did not come. A failure is not kept: once the
      // access is granted (or the file uploaded), asking again asks again
      // `unanswered`: nothing answered (a network error, no HTTP status) —
      // a parse error or a 404 is an answer
      // MICRO-WINDOWS-MODELLI p.1 · `err`: what the loader said, for the Log
      type Loaded = { root: any } | { fail: FetchFailure; unanswered?: boolean; err?: unknown };
      const cache = new Map<string, Promise<Loaded>>();
      const load = (url: string): Promise<Loaded> => {
        let p = cache.get(url);
        if (!p) {
          p = withDraco().then((): Promise<Loaded> => ownedByNode(url)
            // the room's store: the bytes through the signed road, then parsed
            ? nodeBytes(url).then(
                (buf) => new Promise<Loaded>((res) => loader.parse(buf, "",
                  (g: any) => res({ root: g.scene }), (e: unknown) => res({ fail: "missing", err: e ?? new Error("glTF") }))),
                (e) => ({ fail: e instanceof RoadError ? e.why : "missing", unanswered: e instanceof RoadError && e.status === 0, err: e }))
            : new Promise<Loaded>((res) => loader.load(url, (g: any) => res({ root: g.scene }), undefined,
                // three's FileLoader: an HTTP error carries its response, a
                // refused connection is the fetch's own TypeError
                (e: any) => res({ fail: "missing", unanswered: !e?.response && e instanceof TypeError && /fetch|load failed|network/i.test(String(e?.message)), err: e }))));
          cache.set(url, p);
          const mine = p;
          void p.then((x) => { if ("fail" in x) { if (cache.get(url) === mine) cache.delete(url); } else { markFile(x.root); measured(url, x.root); } });
        }
        return p;
      };
      /** MICRO-PT28 H · THE SMOOTH SURFACES (smooth-normals.ts): the switch of
       *  the person (this machine), the models' roots it smooths (the cached
       *  file: its clones share the geometries), the tilesets through their layer */
      let smoothNow = smoothPref();
      const smoothRoots = new Set<any>();
      const smoothRoot = (root: any): void => {
        if (smoothRoots.has(root)) return;
        smoothRoots.add(root);
        if (smoothNow) applySmooth(root, true, THREE.BufferAttribute);
      };
      /** MICRO-PL09 p.0 · a file's geometries and materials are the cache's: the
       *  clones drawn share them, a rebuild never gives them back (only `evict`) */
      const markFile = (root: any) => root.traverse((o: any) => {
        if (o.geometry) o.geometry.userData.fromFile = true;
        for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) m.userData.fromFile = true;
      });
      /** …and what a rebuild made by itself (a proxy's convex shapes and spheres,
       *  the edges, the selection boxes, the grid and the axes) goes back to the
       *  GPU when the rebuild clears it: before, every rebuild left its
       *  geometries behind (measured on v11: 76 → 93 after File ▸ Close). A
       *  tileset's object is its layer's (`dispose`), never walked */
      const giveBack = (root: any) => {
        const walk = (o: any) => {
          if (o.userData?.tiles || o.userData?.splat) return;
          if (o.geometry && !o.geometry.userData?.fromFile) o.geometry.dispose?.();
          for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) if (!m.userData?.fromFile) m.dispose?.();
          for (const c of o.children ?? []) walk(c);
        };
        for (const c of root.children) walk(c);
      };
      /** MICRO-PROVA-DEV48 p.5 · what a file loaded holds, counted once per load */
      const measured = (url: string, root: any) => {
        if (!opts.onMeasured) return;
        let tris = 0, verts = 0;
        root.updateMatrixWorld?.(true);
        root.traverse((o: any) => {
          const g = o.isMesh ? o.geometry : null;
          const pos = g?.attributes?.position;
          if (!pos) return;
          verts += pos.count;
          tris += Math.floor((g.index ? g.index.count : pos.count) / 3);
        });
        const b = new THREE.Box3().setFromObject(root);
        opts.onMeasured(url, { tris, verts, box: b.isEmpty() ? null : [[b.min.x, b.min.y, b.min.z], [b.max.x, b.max.y, b.max.z]] });
      };
      /** …and a big version that leaves the flow leaves the memory: its cached
       *  file is forgotten, its geometries and textures given back */
      const evict = (key: string) => {
        const p = cache.get(key);
        if (!p) return;
        cache.delete(key);
        void p.then((x) => {
          if ("fail" in x) return;
          x.root.traverse((o: any) => {
            o.geometry?.dispose?.();
            for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) {
              for (const v of Object.values(m)) if ((v as any)?.isTexture) (v as any).dispose();
              m.dispose?.();
            }
          });
        });
      };
      (probe as Record<string, unknown>).__spaceCacheKeys = () => [...cache.keys()].map((k) => k.replace(/^obj\u0000/, "obj:"));
      // MICRO-GIS-BASE · what the GPU holds (three's own count): a version left behind shows here
      (probe as Record<string, unknown>).__spaceMemory = () => ({ geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures,
        programs: renderer.info.programs?.length ?? null, cached: cache.size });
      // MICRO-PL09 p.0 · what the scene still holds (a closed document must leave none of it):
      // the meshes and tilesets drawn, the bytes the tilesets and the flow count, the chip
      (probe as Record<string, unknown>).__spaceResidue = () => {
        let meshes = 0;
        content.traverse((o: any) => { if (o.isMesh || o.isLineSegments || o.isPoints) meshes++; });
        let tileBytes = 0;
        // (the layers of the scene share one cache: its bytes once)
        const seen = new Set<unknown>();
        for (const l of layers.values()) { const c = l.layer.cache?.() ?? l; if (seen.has(c)) continue; seen.add(c); tileBytes += Number(l.layer.status().bytes) || 0; }
        return { items: items.length, meshes, layers: layers.size, tileBytes, flowBytes: [...flowBytes.values()].reduce((a, b) => a + b, 0),
          flow: flowState.size, cached: cache.size, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures,
          chip: tchip.classList.contains("hidden") ? null : tchip.textContent };
      };
      // MICRO-PROVA-DEV47 p.3a · an OBJ version (the survey's levels of the
      // author, RB/LOD0–2 of Templu Mare): the .obj, the .mtl it calls, the
      // textures the .mtl calls, every file through the set's addresses. The
      // data is Z-up, Blender's own, and so are these OBJ (measured on OB_PODIO:
      // its LOD2 is the recipe's glb copy of it, vertex for vertex — the OBJ's
      // (x, y, z) are the glb's (x, −z, y)): turned as the glTF exporter turns
      // Blender's axes, so the two coincide
      const loadTimes = new Map<string, number>();
      probe.__spaceLoadTimes = () => Object.fromEntries(loadTimes);
      const loadObj = (url: string, modifier?: (u: string) => string): Promise<Loaded> => {
        const k = `obj\u0000${url}`;
        let p = cache.get(k);
        if (!p) {
          p = (async (): Promise<Loaded> => {
            const t0 = performance.now();
            const manager = new THREE.LoadingManager();
            if (modifier) manager.setURLModifier(modifier);
            try {
              let text = String(await new THREE.FileLoader(manager).loadAsync(url));
              // a stray edge among the faces turns three's object into LINES, all of
              // it (OB_PRATO_LOD2.obj: one `l` among 52 140 faces, measured 17 Oct):
              // with faces, the loose edges go
              if (/^f\s/m.test(text) && /^l\s/m.test(text)) text = text.replace(/^l\s.*$/gm, "");
              const base = url.slice(0, url.lastIndexOf("/") + 1); // paths:url — the loader's URL, not a disk path
              const libs = [...text.matchAll(/^mtllib\s+(.+?)\s*$/gm)].map((m) => m[1]);
              const reader = new E.OBJLoader(manager);
              if (libs.length) {
                try {
                  const mtl = new E.MTLLoader(manager);
                  mtl.setPath(base);
                  const materials = await mtl.loadAsync(libs[0]);
                  materials.preload();
                  reader.setMaterials(materials);
                } catch { /* the geometry without its materials */ }
              }
              const group = reader.parse(text);
              group.rotation.x = -Math.PI / 2;
              const root = new THREE.Group();
              root.add(group);
              loadTimes.set(url, Math.round(performance.now() - t0));
              return { root };
            } catch (e: any) {
              return { fail: "missing", unanswered: !e?.response && e instanceof TypeError, err: e };
            }
          })();
          cache.set(k, p);
          const mine = p;
          void p.then((x) => { if ("fail" in x) { if (cache.get(k) === mine) cache.delete(k); } else { markFile(x.root); measured(url, x.root); } });
        }
        return p;
      };
      /** a version of the flow: a glb, or an OBJ of the author's */
      const loadV = (v: FlowVersion): Promise<Loaded> => (v.obj ? loadObj(v.url, v.obj.modifier) : load(v.url));
      /** the file each model drew at the last rebuild (outside the flow, which evicts its own) */
      const lastUrlOf = new Map<string, string>();
      let releasedCount = 0;
      const releaseReplaced = () => {
        const keyOf = (it: SceneItem) => (it.obj ? `obj\u0000${it.url}` : String(it.url));
        const inUse = new Set<string>();
        for (const it of items) {
          if (it.url) inUse.add(keyOf(it));
          for (const part of it.parts ?? []) inUse.add(part.url);
          for (const v of it.flow ?? []) inUse.add(cacheKeyOf(v));
        }
        for (const [k, was] of lastUrlOf) {
          const it = items.find((i) => `${i.kind}:${i.id}` === k);
          if (!it || !it.url || it.flow?.length) continue;
          const now = keyOf(it);
          // the probes' seam: `__EM_KEEP_REPLACED__` keeps the old behaviour, to measure it
          if (now !== was && !inUse.has(was) && cache.has(was) && !(window as unknown as { __EM_KEEP_REPLACED__?: boolean }).__EM_KEEP_REPLACED__) { evict(was); releasedCount++; }
        }
        lastUrlOf.clear();
        for (const it of items) if (it.url && !it.flow?.length && !isTilesetUrl(it.url) && !it.tiles) lastUrlOf.set(`${it.kind}:${it.id}`, keyOf(it));
      };
      (probe as Record<string, unknown>).__spaceReleased = () => releasedCount;
      const cacheKeyOf = (v: FlowVersion): string => (v.obj ? `obj\u0000${v.url}` : v.url);
      const failed = (item: SceneItem, why: FetchFailure): SceneItem => ({ ...item, state: why });
      let framed = false;
      let generation = 0;
      const anchors: Array<{ el: HTMLElement; p: any }> = [];
      const pickables: any[] = [];
      const unitCentres = new Map<string, any>();
      /** MICRO-SPAZIO-3D-2 · the top object of each item drawn (`rm:` / `proxy:`),
       *  where its transform is applied, over the file as it is */
      const roots = new Map<string, any>();
      // ── MICRO-TILESET-CONTENITORE · a container and its tileset: the side
      // drawn (by container), since when the tileset is hidden, the tilesets
      // released (by container), and the hidden ones warming before they show
      const altState = new Map<string, "tileset" | "models">();
      const altHiddenSince = new Map<string, number>();
      const altReleased = new Set<string>();
      const altWarming = new Set<any>();
      const altFellBack = new Set<string>();
      const altInfo = new Map<string, { side: "tileset" | "models"; share: number | null; mode: string; line: string }>();
      /** the side an item of a container shows when it is (re)added: the
       *  container's manual mode, else the last side the distance chose (a
       *  tileset reused across rebuilds keeps no `visible` of its own) */
      const altVisible = (item: SceneItem): boolean => {
        const a = item.alt;
        if (!a) return true;
        const side = a.mode && a.mode !== "auto" ? a.mode : altState.get(a.group);
        return side ? side === a.role : a.role === "models";
      };

      // MICRO-3DTILES · the tilesets of the scene (one layer per tileset url,
      // kept across rebuilds: a tileset is not re-fetched when a toggle
      // flips), the LOD sets asked for once, and what the reader chose
      type Live = { layer: TilesLayer; bar: ReturnType<typeof tilesBar>; ready: Promise<void>; itemId: string;
        /** MICRO-SPAZIO-COMPATTO p.3 · the same controls elsewhere (the Inspector's) */
        extra: Set<ReturnType<typeof tilesBar>> };
      const layers = new Map<string, Live>();
      /** MICRO-ME4 · the tiles' worker of this scene (none until a tileset goes there), and why each tileset is where it is */
      let remote: RemoteEngine | null = fullRemote;
      const threadWhy = new Map<string, string>();
      (probe as Record<string, unknown>).__spaceThread = () => ({ support: threadSupport(), failed: threadFailed(),
        wanted: !!opts.tilesThread?.(), forced: (globalThis as { __EM_SPACE_THREAD__?: string }).__EM_SPACE_THREAD__ ?? null,
        layers: [...layers.entries()].map(([u, l]) => ({ id: l.itemId, thread: (l.layer as { thread?: string }).thread ?? "page", why: threadWhy.get(u) ?? null })),
        engine: remote?.stats() ?? null,
        // MICRO-ME5 · who draws the scene, and why; the mirror's weight
        draw: { ...draw.state(), wanted: wantFull, start: fullWhy }, mirror: draw.mirror()?.stats() ?? null, info: remote?.info?.() ?? null });
      /** MICRO-PX7 · the Gaussian splats drawn, by their file (kept across rebuilds, as a tileset) */
      const splatLayers = new Map<string, { layer: SplatLayer; itemId: string }>();
      let S: any = null;
      const splatOfRoot = (o: any): SplatLayer | null => { for (const x of splatLayers.values()) if (x.layer.object === o) return x.layer; return null; };
      /** what the splats in the scene take: their loaded data's boxes */
      const unionSplats = (b: any): void => { for (const x of splatLayers.values()) if (x.layer.object.parent && x.layer.object.visible !== false) { const sb = x.layer.bounds(); if (sb) b.union(sb); } };
      const lodSets = new Map<string, Promise<Array<{ level: number; url: string; bytes: number | null }>>>();
      const lodChoice = new Map<string, number>();
      const forced = new Set<string>();
      const useTileset = new Set<string>();
      const strips = document.createElement("div");
      strips.className = "scn-strips";
      // MICRO-SPAZIO-COMPATTO p.3 · the strips under the scene (the tileset's
      // controls, the versions by distance, what a container draws) are a
      // popover now: a chip in the corner says them in one line; its click
      // gives the controls to the Inspector, or opens the popover. A strip that
      // asks for a decision (a model over the threshold) stays in sight.
      const tchip = document.createElement("button");
      tchip.type = "button";
      tchip.className = "scn-tchip hidden";
      tchip.dataset.tchip = "1";
      for (const ev of ["pointerdown", "dblclick", "contextmenu", "wheel"]) tchip.addEventListener(ev, (e) => e.stopPropagation());
      for (const ev of ["pointerdown", "dblclick", "contextmenu", "wheel"]) strips.addEventListener(ev, (e) => e.stopPropagation());
      // MICRO-D-GIS-DOCUMENTI p.9 · the rows of the models held back («Carica
      // comunque») gathered in ONE band that folds: folded, one line at the
      // foot of the scene (how many, why on each row when open); it never
      // covers the scene with a column of strips
      const gates = document.createElement("div");
      gates.className = "scn-gates";
      gates.dataset.gates = "1";
      const gatesHead = document.createElement("button");
      gatesHead.type = "button";
      gatesHead.className = "scn-gates-head";
      gatesHead.dataset.gatesHead = "1";
      const gatesRows = document.createElement("div");
      gatesRows.className = "scn-gates-rows";
      gates.append(gatesHead, gatesRows);
      // folded unless the person opened it (the key says OPEN: a key never written reads false)
      const gatesFolded = () => !opts.panelFolded?.("gates-open");
      const gatesPaint = () => {
        const n = gatesRows.children.length;
        gates.classList.toggle("hidden", !n);
        const folded = gates.classList.contains("folded");
        gatesHead.textContent = `${folded ? "▸" : "▾"} ⚠ ${opts.texts.gatesHead?.(n) ?? `${n} not loaded`}`;
        gatesHead.setAttribute("aria-expanded", String(!folded));
      };
      gates.classList.toggle("folded", gatesFolded());
      gatesHead.addEventListener("click", (e) => {
        e.stopPropagation();
        const c = !gates.classList.contains("folded");
        gates.classList.toggle("folded", c);
        opts.onPanelFold?.("gates-open", !c);
        gatesPaint();
      });
      /** a strip that asks for a decision goes into the band, its reason on the row itself */
      const toGates = (el: HTMLElement, why: string) => {
        el.classList.add("v3d-gated");
        if (!el.querySelector(".v3d-gate-why")) {
          const w = document.createElement("span");
          w.className = "v3d-gate-why";
          w.dataset.gateWhy = "1";
          w.textContent = why;
          el.querySelector(":scope > b")?.after(w);
        }
        if (el.parentElement !== gatesRows) gatesRows.appendChild(el);
        if (gates.parentElement !== strips) strips.appendChild(gates);
        gatesPaint();
      };
      const popover = (open?: boolean): boolean => {
        const on = open ?? !strips.classList.contains("open");
        strips.classList.toggle("open", on);
        tchip.setAttribute("aria-expanded", String(on));
        return on;
      };
      tchip.addEventListener("click", (e) => {
        e.stopPropagation();
        // the popover open: the chip closes it; else the Inspector first
        if (strips.classList.contains("open")) { popover(false); return; }
        const first = liveLayers()[0]?.itemId ?? null;
        if (!e.altKey && opts.onTilesChip?.(first)) return;
        popover(true);
      });
      const chipTick = () => {
        const ls = liveLayers().filter((l) => l.layer.object.visible);
        const parts: string[] = [];
        if (ls.length) {
          const s0 = ls[0].layer.status();
          parts.push(opts.texts.tilesChip?.(s0, ls.length - 1)
            ?? `Tileset · ${s0.mode} · ${s0.level ? `L${s0.level[0]}–${s0.level[1]}` : "…"} · ${formatBytes(s0.bytes)} / ${formatBytes(s0.maxBytes)}`);
        }
        const fl = flowStripRef?.classList.contains("hidden") ? "" : flowStripRef?.textContent ?? "";
        if (fl) parts.push(fl);
        const txt = parts.join(" · ");
        // (only the Space's scene: a Viewer keeps its strips in sight)
        const any = host.classList.contains("scn-host") && !host.classList.contains("vw-scene") && (!!txt || [...strips.children].some((c) => !c.classList.contains("hidden") && c.classList.contains("v3d-strip") && !c.querySelector("[data-gate], .lod-pick")));
        tchip.classList.toggle("hidden", !any);
        const shown = txt || (opts.texts.tilesChipTitle ?? "Tileset");
        if (tchip.textContent !== shown) tchip.textContent = shown;
        const lines = [...strips.querySelectorAll<HTMLElement>(":scope > .v3d-strip:not(.hidden)")].map((x) => x.textContent?.trim() ?? "").filter(Boolean);
        tchip.title = [opts.texts.tilesChipTitle ?? "", ...lines].filter(Boolean).join("\n");
        host.classList.toggle("has-tchip", any);
      };
      let flowStripRef: HTMLElement | null = null;
      let T: any = null;
      /** the tilesets whose late root is watched (once each: a kept layer outlives the rebuilds) */
      const rootWatched = new WeakSet<object>();
      /** MICRO-TILE-METASHAPE · the layers whose failed tiles are watched (once each) */
      const tileErrWatched = new WeakSet<object>();
      /** MICRO-DROP-3TZ-GRANDE · the layers already framed on their arrival */
      const framedOnArrival = new WeakSet<object>();
      const liveLayers = () => [...layers.values()].filter((l) => l.layer.object.parent === content);
      // MICRO-TIL06 (T5) · ONE cache of tiles for the scene, its ceiling the
      // scene's (the Preferences' tiles memory, under the memory guard's
      // ceiling), set at every rebuild — never by the layer born last, as the
      // renderer's page-wide cache was (64 MB, 1.00, 1.51, 2.00 GB by birth order)
      let sceneLru: any = null;
      const MiB = 1024 * 1024;
      const sceneCeilingMb = (): number => {
        const tilesMb = Math.max(64, opts.tilesMemoryMB ?? 512);
        const m = opts.memory?.();
        return Math.max(64, m && Number(m.ceilingMb) > 0 ? Math.min(tilesMb, Number(m.ceilingMb)) : tilesMb);
      };
      const sceneCeiling = () => {
        if (!sceneLru) return;
        const mb = sceneCeilingMb();
        sceneLru.maxBytesSize = mb * MiB;
        sceneLru.minBytesSize = Math.round(mb * 0.75) * MiB;
      };
      const sceneCache = (): any => {
        if (!sceneLru && T?.LRUCache) {
          sceneLru = new T.LRUCache(); sceneCeiling();
          // MICRO-ME1 · a band under the ceiling, the tiles on their way counted,
          // a tile let go not taken back for the same view (`tiles-cache-guard.ts`)
          guardCache(sceneLru, { view: () => cameraMark(camera.matrixWorld.elements),
            sameView: (a, b, t) => sameCameraView(a, b, tileDistance(t)) });
        }
        return sceneLru;
      };
      // …and a tileset the epoch no longer uses RESTS (out of the scene, still
      // loaded: the way back costs no download, no parse, no upload) while
      // there is room: its tiles are the first the cache lets go; the layer
      // itself goes, the oldest resting first, when the cache is full or more
      // than RESTING_MAX rest (their trees of tileset.json stay in memory)
      const RESTING_MAX = 3;
      const resting = new Map<string, number>();
      const dropLayer = (u: string, l: Live) => { l.layer.dispose(); l.bar.el.remove(); layers.delete(u); resting.delete(u); };
      const trimResting = (all = false) => {
        while (resting.size && (all || resting.size > RESTING_MAX || sceneLru?.isFull?.())) {
          const [u] = [...resting.entries()].sort((a, b) => a[1] - b[1])[0];
          const l = layers.get(u);
          if (l) dropLayer(u, l); else resting.delete(u);
        }
      };
      const restLayer = (u: string, l: Live) => { l.layer.rest(); l.bar.el.remove(); resting.set(u, performance.now()); };
      // MICRO-ME1 · the scene's cache as its guard sees it: each tile's MB, used, loaded (probes)
      (probe as Record<string, unknown>).__spaceTilesCache = () => sceneLru ? {
        bytes: Number(sceneLru.cachedBytes), maxBytes: Number(sceneLru.maxBytesSize), minBytes: Number(sceneLru.minBytesSize),
        guard: sceneLru.__emGuard?.stats?.() ?? null, usedBytes: sceneLru.__emGuard?.usedBytes?.() ?? null,
        items: (sceneLru.itemList as any[]).map((t) => ({ uri: String(t?.content?.uri ?? ""), mb: +((sceneLru.bytesMap.get(t) || 0) / MiB).toFixed(1),
          used: sceneLru.usedSet.has(t), loaded: sceneLru.loadedSet.has(t), state: t?.internal?.loadingState ?? null })) } : null;
      // MICRO-ME3 · the tiles' textures as the GPU holds them: how many, how many
      // compressed (KTX2 → ASTC/BC/ETC), their bytes (a compressed one: its
      // mip levels' data; a strip texture: userData.byteLength; a picture: w·h·4,
      // + 1/3 with mipmaps), the compressed formats seen
      (probe as Record<string, unknown>).__spaceTexGpu = () => {
        const seen = new Set<any>();
        let n = 0, compressed = 0, bytes = 0, cbytes = 0, maxSide = 0;
        const formats: Record<string, number> = {};
        for (const l of liveLayers()) l.layer.object.traverse((o: any) => {
          const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
          for (const m of mats) for (const k of Object.keys(m)) {
            const tx = m[k];
            if (!tx?.isTexture || seen.has(tx)) continue;
            seen.add(tx); n++;
            const w = Number(tx.image?.width ?? 0), h = Number(tx.image?.height ?? 0);
            maxSide = Math.max(maxSide, w, h);
            let b = 0;
            if (tx.isCompressedTexture) {
              compressed++;
              formats[String(tx.format)] = (formats[String(tx.format)] ?? 0) + 1;
              for (const mm of tx.mipmaps ?? []) b += Number(mm?.data?.byteLength ?? 0);
              cbytes += b;
            } else if (tx.userData?.byteLength) b = Number(tx.userData.byteLength);
            else b = w * h * 4 * (tx.generateMipmaps !== false && tx.minFilter !== 1006 && tx.minFilter !== 1003 ? 4 / 3 : 1);
            bytes += b;
          }
        });
        return { textures: n, compressed, MB: +(bytes / MiB).toFixed(1), compressedMB: +(cbytes / MiB).toFixed(1), maxSide, formats };
      };
      (probe as Record<string, unknown>).__spaceTilesKept = () => ({ resting: [...resting.keys()].map((u) => layers.get(u)?.itemId ?? u),
        // MICRO-ME5 · with the tilesets in the worker, its cache is the scene's
        bytes: Number(sceneLru?.cachedBytes ?? remote?.cacheState()?.bytes ?? 0), maxBytes: Number(sceneLru?.maxBytesSize ?? remote?.cacheState()?.maxBytes ?? 0), layers: layers.size });
      // MICRO-ERRORE-GEOMETRICO · ONE governor for the scene's tilesets: the
      // frame's draw calls are the scene's, whoever draws them
      const tilesErr = () => opts.tilesError?.() ?? { hardware: "desktop" as Hardware, choice: "auto" as ErrorChoice };
      let gov: ErrorGovernor | null = null;
      let govHw: Hardware | null = null;
      let govChoice: ErrorChoice | null = null;
      const governor = (hw: Hardware): ErrorGovernor => {
        if (!gov) gov = createErrorGovernor(ERROR_PROFILES[hw]);
        else if (govHw !== hw) gov.setProfile(ERROR_PROFILES[hw]);
        govHw = hw;
        return gov;
      };
      let govFrames = 0;
      const governTick = (live: Live[]) => {
        if (++govFrames % 6 !== 0) return;
        const te = tilesErr();
        const g = governor(te.hardware);
        // the Preferences' choice changed: every tileset takes it (a bar's own choice lasts until then)
        if (govChoice !== null && govChoice !== te.choice) for (const l of layers.values()) l.layer.setErrorChoice(te.choice);
        govChoice = te.choice;
        governTiles(g, live.filter((l) => l.layer.object.visible).map((l) => l.layer), renderer.info.render.calls, performance.now());
      };
      (probe as Record<string, unknown>).__spaceTilesError = () => ({ governor: gov?.state() ?? null,
        layers: liveLayers().map((l) => ({ id: l.itemId, ...l.layer.status().error, calls: l.layer.drawCalls(), merge: l.layer.status().merge })),
        calls: renderer.info.render.calls });
      // MICRO-SEG25 · a root that did not come is asked again: after 1, 2, 4,
      // 8, 16, 32 s (the scene rebuilt, `ensureLayer` opens the layer anew),
      // then the failure stands and is said as before
      const rootTries = new Map<string, number>();
      const rootTimers = new Map<string, ReturnType<typeof setTimeout>>();
      const ROOT_TRIES = 6;
      const rootFailed = (l: Live): boolean => !!l.layer.status().failed && !l.layer.rootReady();
      const watchRoot = (url: string, l: Live): void => {
        l.layer.onChange(() => {
          if (disposed || layers.get(url) !== l) return;
          if (l.layer.rootReady()) { rootTries.delete(url); return; }
          if (!rootFailed(l) || rootTimers.has(url)) return;
          const n = (rootTries.get(url) ?? 0) + 1;
          if (n > ROOT_TRIES) return;
          rootTries.set(url, n);
          rootTimers.set(url, setTimeout(() => {
            rootTimers.delete(url);
            if (disposed || layers.get(url) !== l || !rootFailed(l) || l.layer.object.parent !== content) return;
            rebuild?.();
          }, 1000 * 2 ** (n - 1)));
        });
      };
      /** MICRO-SEG25 · where each tileset of the scene is: its root, its files, a
       *  root asked again (the Viewer's «preparing» reads it) */
      const tilesProgress = () => liveLayers().map((l) => {
        const st = l.layer.status();
        const u = [...layers.entries()].find(([, x]) => x === l)?.[0] ?? "";
        return { id: l.itemId, rootReady: l.layer.rootReady(), failed: st.failed ?? null, files: l.layer.loadedFiles().length,
                 bytes: Number(st.bytes ?? 0), busy: !!st.busy, tries: rootTries.get(u) ?? 0, retrying: rootTimers.has(u) };
      });
      const ensureLayer = async (url: string, itemId: string, archive = false, mode?: "auto" | "manual",
                                 source?: SceneItem["tilesSource"], relocate?: SceneItem["tilesRelocate"], memoryMB?: number,
                                 errorScale?: number | "auto", errorChoice?: ErrorChoice): Promise<Live | null> => {
        let live = layers.get(url);
        // MICRO-SEG25 · a layer whose root never came (the bridge not answering
        // yet: the desktop's sidecar starting, or busy) is opened again, never
        // kept failed for the session (measured: D.01's tileset «non risponde:
        // tileset.json» until something else redrew the Viewer, 40 s later)
        if (live && rootFailed(live)) { dropLayer(url, live); live = undefined; }
        if (live) { resting.delete(url); live.itemId = itemId; live.layer.relocate(relocate?.key ?? "", relocate?.fn ?? null); return live; }
        try { T = T ?? await tilesEngine(); } catch { return null; }
        // (a rebuild meanwhile may have opened it)
        live = layers.get(url);
        if (live) { resting.delete(url); live.itemId = itemId; live.layer.relocate(relocate?.key ?? "", relocate?.fn ?? null); return live; }
        // MICRO-TILESET-CONTENITORE · a container's tileset refines by itself
        // (its tiles by the distance): «Manuale» stays one click away on its bar
        // MICRO-ERRORE-GEOMETRICO · the error: the one handed over, else the Preferences'; the governor's now
        const te = tilesErr();
        // MICRO-PX7 · a tileset of Gaussian splats (its tileset.json declares
        // KHR_gaussian_splatting): the splat engine and its plugin come with it
        // (only then: a tileset of meshes never asks for them)
        const plugins: any[] = [];
        if (tilesetDeclaresSplats(await readTilesetJson(T, url, archive, source))) {
          try {
            S = S ?? await splatEngine();
            draw.toPage("Gaussian splats");
            splatRendererFor(S, scene, renderer);
            plugins.push(new S.GaussianSplatPlugin({ minRaycastOpacity: SPLAT_PICK_OPACITY }));
          } catch { /* the tiles as meshes: the renderer says what it cannot read */ }
        }
        live = layers.get(url);
        if (live) { resting.delete(url); live.itemId = itemId; live.layer.relocate(relocate?.key ?? "", relocate?.fn ?? null); return live; }
        // MICRO-ME4 · in a worker of its own when wanted and possible (`tiles-remote.ts`)
        const forced = (globalThis as { __EM_SPACE_THREAD__?: string }).__EM_SPACE_THREAD__;
        const th = tilesThread({ wanted: forced ? forced === "worker" || forced === "tiles" : !!opts.tilesThread?.() || !!fullRemote, support: threadSupport(),
          failed: threadFailed(), source: !!source, nodeOwned: ownedByNode(url), splats: plugins.length > 0 });
        threadWhy.set(url, th.why);
        let layer: TilesLayer | null = null;
        if (th.thread === "worker") {
          remote ??= remoteTilesEngine(THREE, host);
          if (await remote.ready) {
            live = layers.get(url);
            if (live) { resting.delete(url); live.itemId = itemId; live.layer.relocate(relocate?.key ?? "", relocate?.fn ?? null); return live; }
            if (disposed) return null;
            layer = remote.open(url, { memoryMB: memoryMB ?? opts.tilesMemoryMB, archive, ...(mode ? { mode } : {}),
              ...(errorScale !== undefined ? { errorScale } : {}), errorChoice: errorChoice ?? te.choice,
              errorTarget: governor(te.hardware).state().target }, relocate ?? null);
          } else threadWhy.set(url, "failed");
        }
        // MICRO-ME5 · a tileset the page draws: the page draws the whole scene from now on
        if (!layer) draw.toPage(`tiles on the page (${threadWhy.get(url) ?? "?"})`);
        layer ??= createTilesLayer(E, T, url, camera, renderer, { memoryMB: memoryMB ?? opts.tilesMemoryMB, archive, ...(mode ? { mode } : {}),
          ...(plugins.length ? { plugins } : {}),
          ...(source ? { source } : {}), ...(relocate ? { relocate } : {}), ...(errorScale !== undefined ? { errorScale } : {}),
          errorChoice: errorChoice ?? te.choice, errorTarget: governor(te.hardware).state().target,
          ...(sceneCache() ? { lruCache: sceneCache() } : {}) });
        const bar = tilesBar(layer, tilesBarTexts());
        // MICRO-PF3 · whatever the layer says (a root, a relocation, a tile) is worth a frame
        layer.onChange(() => wakeScene(300));
        // ready = the root's first tile, or its failure (the frame waits for it)
        const ready = new Promise<void>((res) => {
          const t0 = setTimeout(res, 8000);
          // the root's volume is enough to frame and to label: the tiles come after
          layer.onChange(() => { const st = layer.status(); if (layer.rootReady() || st.failed) { clearTimeout(t0); res(); } });
        });
        live = { layer, bar, ready, itemId, extra: new Set() };
        layers.set(url, live);
        if (smoothNow) layer.setSmooth(true);   // MICRO-PT28 H
        watchRoot(url, live);
        return live;
      };
      // MICRO-PX7 · the splats of the scene: their kind, state, data, memory, box
      (probe as Record<string, unknown>).__spaceSplats = () => [...splatLayers.entries()].map(([url, x]) => {
        const b = x.layer.bounds();
        return { id: x.itemId, url, kind: x.layer.kind, streamed: x.layer.streamed, error: x.layer.error(), shown: !!x.layer.object.parent && x.layer.object.visible !== false,
          stats: x.layer.stats(), box: b ? [...b.min.toArray(), ...b.max.toArray()] : null };
      });
      // …and the splats inside the tilesets (the plugin's meshes): how many, shown, where
      (probe as Record<string, unknown>).__spaceSplatTiles = () => liveLayers().map((l) => {
        let meshes = 0, splats = 0, shown = 0;
        const b = new THREE.Box3();
        l.layer.object.updateMatrixWorld(true);
        l.layer.object.traverse((o: any) => {
          if (!isSplatMesh(o)) return;
          meshes++; splats += Number(o.numSplats ?? 0);
          let vis = true;
          for (let q = o; q; q = q.parent) if (q.visible === false) vis = false;
          if (!vis) return;
          shown++;
          if (o.isInitialized) b.union(o.getBoundingBox(true, new THREE.Box3()).applyMatrix4(o.matrixWorld));
        });
        return { id: l.itemId, meshes, splats, shown, box: b.isEmpty() ? null : [...b.min.toArray(), ...b.max.toArray()] };
      }).filter((x) => x.meshes);
      // (box and points: what the Doc's reader said of its tileset, read by the
      // 3D Tiles cases now that the document's model is the Viewer's scene)
      probe.__spaceTiles = () => liveLayers().map((l) => {
        const box = l.layer.contentBox();
        let points = 0;
        l.layer.object.traverse((o: any) => { if (o.isPoints) points++; });
        const fr = l.layer.bounds(), cube = l.layer.rootBox();
        return { id: l.itemId, thread: (l.layer as { thread?: string }).thread ?? "page", files: l.layer.loadedFiles(), status: l.layer.status(), mode: l.layer.mode(), relocated: l.layer.relocated(),
          box: box ? [...box.min.toArray(), ...box.max.toArray()] : null, points,
          // MICRO-FOTO-DOCUMENTI-BBOX D · what a frame takes, and the root's cube
          bounds: fr ? [...fr.min.toArray(), ...fr.max.toArray()] : null,
          cube: cube ? [...cube.min.toArray(), ...cube.max.toArray()] : null,
          // MICRO-TR1 · the outline read for the terrain's cut
          footprint: l.layer.footprintState() };
      });
      // MICRO-RIFINITURE p.7 · the vertices of a tileset's loaded tiles in the scene
      // (sampled to `max`): two surveys of one place compared on their surfaces
      (probe as Record<string, unknown>).__spaceTileVerts = (id: string, max = 200_000, refine?: number) => {
        const l = liveLayers().find((x) => x.itemId === id);
        // a model's meshes (by its id, or «rm:*» for every model drawn as meshes)
        const tileObjs = new Set(liveLayers().map((x) => x.layer.object));
        const ownerRm = (o: any): string | null => { for (let q = o; q && q !== content; q = q.parent) { if (tileObjs.has(q)) return null; if (q.userData?.rmId) return q.userData.rmId; } return null; };
        const meshesOf = (o: any) => { if (!o.isMesh) return false; const r = ownerRm(o); return !!r && (id === "rm:*" || r === id); };
        const root = l ? l.layer.object : content;
        if (l && refine !== undefined) { l.layer.setMode("auto"); l.layer.setErrorScale(refine); return { refining: refine }; }
        root.updateMatrixWorld(true);
        const want = (o: any) => (l ? o.isMesh : meshesOf(o));
        const all: number[] = [];
        const v = new THREE.Vector3();
        let total = 0;
        root.traverse((o: any) => { if (want(o) && o.geometry?.attributes?.position) total += o.geometry.attributes.position.count; });
        const step = Math.max(1, Math.ceil(total / max));
        let k = 0;
        root.traverse((o: any) => {
          const pos = want(o) ? o.geometry?.attributes?.position : null;
          if (!pos) return;
          for (let i = 0; i < pos.count; i++, k++) {
            if (k % step) continue;
            v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
            all.push(v.x, v.y, v.z);
          }
        });
        return { total, step, xyz: all };
      };
      // MICRO tileset dritto e nitido · each tileset's own up in the scene, and its angle to three's Y
      probe.__spaceTilesUp = () => liveLayers().map((l) => {
        const u = l.layer.up();
        return { id: l.itemId, up: u, angleDeg: u ? Math.acos(Math.min(1, Math.abs(u[1]))) * 180 / Math.PI : null };
      });
      const toScreen = (v3: any): { x: number; y: number } | null => {
        const v = v3.clone().project(camera);
        if (v.z > 1) return null;
        const r = renderer.domElement.getBoundingClientRect();
        return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
      };
      probe.__spaceTileScreenOf = (uri: string) => {
        for (const l of liveLayers()) {
          const c = l.layer.centreOf(uri);
          if (!c) continue;
          return toScreen(c);
        }
        return null;
      };
      const stripOf = (item: SceneItem): HTMLElement => {
        const el = document.createElement("div");
        el.className = "v3d-strip";
        el.dataset.id = item.id;
        // MICRO-SPAZIO-3D-3 p.9 · a triangle, as «Forme base»: reduced, the strip
        // keeps its title and the tileset's line (level and MB)
        const key = `strip:${item.id}`;
        const tw = document.createElement("button");
        tw.type = "button";
        tw.className = "scn-fold";
        tw.dataset.fold = key;
        const set = (c: boolean) => { el.classList.toggle("folded", c); tw.textContent = c ? "▸" : "▾"; tw.setAttribute("aria-expanded", String(!c)); };
        set(!!opts.panelFolded?.(key));
        tw.addEventListener("click", (e) => { e.stopPropagation(); const c = !el.classList.contains("folded"); set(c); opts.onPanelFold?.(key, c); });
        const b = document.createElement("b");
        b.textContent = item.label;
        el.append(tw, b);
        strips.appendChild(el);
        return el;
      };

      const extent = (): any => {
        const b = new THREE.Box3();
        for (const c of content.children) if (!c.userData.contour && !c.userData.tiles && !c.userData.helper) b.expandByObject(c);
        for (const l of liveLayers()) { const lb = l.layer.bounds(); if (lb) b.union(lb); }
        unionSplats(b);
        return b.isEmpty() ? new THREE.Box3(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1, 0.5)) : b;
      };
      const span = (): number => { const s = extent().getSize(new THREE.Vector3()); return Math.max(s.x, s.y, s.z) || 1; };
      const addLabel = (text: string, at: any, cls: string, id?: string, decor?: SceneItem["decor"]) => {
        const el = document.createElement("span");
        el.className = `v3d-label scn-label ${cls}`;
        el.textContent = text;
        if (id) el.dataset.id = id;
        // MICRO-SPAZIO-3D-3 p.14 · the graph's glyphs beside the name, small
        for (const d of decor ?? []) {
          const g = document.createElement("span");
          g.className = `scn-dec dec-${d.group}${d.inherited ? " inh" : ""}`;
          g.title = d.title;
          if (d.kind && opts.glyph) { try { g.appendChild(opts.glyph(d.kind)); } catch { g.textContent = d.text ?? ""; } }
          else g.textContent = d.text ?? "";
          el.appendChild(g);
        }
        const more = document.createElement("span");
        more.className = "scn-more";
        el.appendChild(more);
        labels.appendChild(el);
        const a = { el, p: at.clone() };
        anchors.push(a);
        return a;
      };
      const translucent = (item: SceneItem) => {
        const c = new THREE.Color();
        const [r, g, b] = item.threed?.faces.rgb ?? item.rgb ?? [0.328, 0.033, 0.033];
        c.setRGB(r, g, b, THREE.LinearSRGBColorSpace);
        // MICRO-SPAZIO-3D · «in fil di ferro»: the overlay draws the proxies as wire
        const wire = ov("s3_proxy_wire");
        // NIGHT-TAGLI-E-NEUTRE · the type's opacity MULTIPLIES the global one
        // (em_visual_rules threed_style, point 3); a type without faces (USNt)
        // keeps its mesh for the pick, drawn by no pixel
        const typeOp = item.threed?.faces.opacity ?? 1;
        const m = new THREE.MeshLambertMaterial({ color: c, transparent: true, opacity: proxyOpacity() * typeOp,
          depthWrite: false, wireframe: wire });
        m.userData.typeOpacity = typeOp;
        if (item.threed && !item.threed.faces.show) m.visible = false;
        return m;
      };
      const selOutline = (item: SceneItem) => item.selected && ov("s3_sel_outline");
      // MICRO-SPAZIO-3D-3 · Blender's theme: the active object's outline light
      // (#FFAA40), the other selected ones a darker orange (#F15800)
      const selColour = (item: SceneItem): number => (item.active ? SEL_ACTIVE : SEL_OTHER);
      /** the type's feature edges of a geometry at an angle, cut by its style */
      const typedEdges = (geom: any, th: ThreedStyle, angle: number) => {
        const feat = new THREE.EdgesGeometry(geom, angle);
        if (!geom.boundingBox) geom.computeBoundingBox();
        const size = geom.boundingBox.getSize(new THREE.Vector3());
        const pts = cutEdges(feat.getAttribute("position").array, { style: th.edges.style, size: [size.x, size.y, size.z],
          dashRatio: th.dashRatio, gapRatio: th.gapRatio, tickRatio: th.tickRatio });
        feat.dispose();
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
        return g;
      };
      const outline = (geom: any, item: SceneItem, at?: any) => {
        const th = item.threed;
        // NIGHT-TAGLI-E-NEUTRE · the type's edges: the feature edges cut by the
        // rule, in the edges' colour. Since 1.6.45 (MICRO-TAGLI-3D-DECISIONI)
        // every type has them — the others thin and continuous at 1° in their 2D
        // frame colour, the very contour drawn below until then; the branch
        // below stays for what has no type style (the RM, a file before 1.6.44).
        // Transparency order (decision 4): three (r185, and r187 the same:
        // MICRO-PX7, check-threed-browser 12/12 on both) sorts the transparent
        // meshes by the centre of their geometry's bounding sphere, not by the
        // origin, and the faces write no depth — a proxy with its origin at
        // 0,0,0 keeps its fill readable (check-threed-browser measures both)
        // MICRO-PL06 p.0 · Overlays ▸ Geometry: «Edge angle» overrides the
        // type's angle for this view; «Proxies' edges» off hides them (a
        // selected proxy keeps its outline: that is the selection's overlay)
        if (th?.edges.show) {
          const angle = opts.edgeAngle?.() ?? th.featureAngleDeg;
          const e = new THREE.LineSegments(typedEdges(geom, th, angle), new THREE.LineBasicMaterial({
            color: selOutline(item) ? selColour(item)
              : new THREE.Color().setRGB(th.edges.rgb[0], th.edges.rgb[1], th.edges.rgb[2], THREE.LinearSRGBColorSpace),
            // WebGL draws 1 px whatever linewidth says: `width` 1 is what the rule asks today
            linewidth: th.edges.width }));
          e.userData.typeEdges = th.edges.style;
          Object.assign(e.userData, { proxyEdges: true, edgeSrc: geom, edgeStyle: th, edgeAngle: angle, edgeSel: selOutline(item) });
          e.visible = ov("s3_proxy_edges") || selOutline(item);
          if (at) e.position.copy(at);
          return e;
        }
        const col = selOutline(item) ? selColour(item) : new THREE.Color(item.edge ?? "#555555");
        const e = new THREE.LineSegments(new THREE.EdgesGeometry(geom), new THREE.LineBasicMaterial({ color: col }));
        Object.assign(e.userData, { proxyEdges: true, edgeSel: selOutline(item) });
        e.visible = ov("s3_proxy_edges") || selOutline(item);
        if (at) e.position.copy(at);
        return e;
      };
      const tag = (obj: any, item: SceneItem) => {
        const rmOp = val("s3_opacity_rm", 1);
        obj.traverse((o: any) => {
          if (item.kind === "proxy") o.userData.unitId = item.id; else o.userData.rmId = item.id;
          if (o.isMesh) pickables.push(o);
          // MICRO-RIFINITURE p.6 · a model that comes while the models are faded
          if (o.isMesh && item.kind !== "proxy" && rmOp < 1 && o.material)
            for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
              if (m.userData.ghost) continue; // MICRO-ME4 · a tile's ghost: depth only, faded in the worker
              if (m.userData.baseOpacity === undefined) m.userData.baseOpacity = m.opacity ?? 1;
              if (m.userData.baseTransparent === undefined) m.userData.baseTransparent = !!m.transparent;
              m.opacity = m.userData.baseOpacity * rmOp; m.transparent = true; m.needsUpdate = true;
            }
        });
      };
      const centreOf = (obj: any) => new THREE.Box3().setFromObject(obj).getCenter(new THREE.Vector3());
      const topOf = (obj: any) => {
        const b = new THREE.Box3().setFromObject(obj);
        return new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y, (b.min.z + b.max.z) / 2);
      };
      const selBox = (obj: any, item: SceneItem) => {
        const hb = new THREE.Box3Helper(new THREE.Box3().setFromObject(obj), selColour(item));
        hb.userData.helper = true;
        return hb;
      };

      // ── the camera: Blender's navigation (space-nav.ts) ─────────────────
      const v3 = (a: V3) => new THREE.Vector3(a[0], a[1], a[2]);
      const arr = (v: any): V3 => [v.x, v.y, v.z];
      const camState = (): CamState => {
        // MICRO-GEOGLOBO · the globe's hands do not move the orbit's pivot: the
        // view is the camera's own direction, at the pivot's distance
        if (geo?.ownsPointer() && !isOrtho) {
          const dir = new THREE.Vector3();
          camera.getWorldDirection(dir);
          const d = Math.max(1, camera.position.distanceTo(controls.target));
          return { pos: arr(camera.position), target: arr(camera.position.clone().addScaledVector(dir, d)) };
        }
        if (!isOrtho) return { pos: arr(camera.position), target: arr(controls.target) };
        // the orthographic as the perspective it stands for: same direction,
        // the pivot `orthoT` away
        const dir = new THREE.Vector3().subVectors(controls.target, camera.position).normalize();
        return { pos: arr(controls.target.clone().addScaledVector(dir, -orthoT)), target: arr(controls.target) };
      };
      const orthoFrustum = () => {
        if (!ortho) return;
        const half = orthoHalf({ pos: [0, 0, orthoT], target: [0, 0, 0] }, FOV);
        const a = persp.aspect || 1;
        ortho.left = -half * a; ortho.right = half * a; ortho.top = half; ortho.bottom = -half;
        ortho.zoom = 1;
      };
      /** the orthographic camera put back behind everything along its view, so
       *  the near plane never cuts the podium */
      const placeOrtho = (c: CamState) => {
        const T = v3(c.target);
        const dir = new THREE.Vector3().subVectors(T, v3(c.pos)).normalize();
        orthoT = Math.max(1e-4, v3(c.pos).distanceTo(T));
        const b = extent();
        const sp = span();
        const R = sp * 2 + orthoT + b.distanceToPoint(T) + 1;
        camera.position.copy(T).addScaledVector(dir, -R);
        controls.target.copy(T);
        camera.near = Math.max(1e-3, R * 1e-6);
        camera.far = Math.max(R + sp * 4 + b.distanceToPoint(T) + 10, geo ? R + (geo.far() ?? 0) : 0);
        orthoFrustum();
        camera.lookAt(T);
        camera.updateProjectionMatrix();
      };
      /** a world length per screen pixel at `p` (the pivot when none) */
      const pxWorld = (p?: any): number => {
        const H = Math.max(1, renderer.domElement.clientHeight);
        if (isOrtho) return (2 * orthoHalf({ pos: [0, 0, orthoT], target: [0, 0, 0] }, FOV)) / H;
        const dist = camera.position.distanceTo(p ?? controls.target);
        return (2 * dist * Math.tan((FOV * Math.PI) / 360)) / H;
      };
      const viewNow = (): SceneView => ({ view: aligned, ortho: isOrtho, fov: FOV,
        lensMm: Math.round((12 / Math.tan((FOV * Math.PI) / 360)) * 10) / 10 });
      const viewEl = document.createElement("div");
      viewEl.className = "scn-view";
      // MICRO-VIEWER-SPAZIO-EMTREE p.4 · «Statistiche» (off by default): what the
      // renderer drew in its last frame, read from renderer.info, at most twice
      // a second; the vertices and the objects counted on the visible scene at
      // the same pace. The cost of the reading is measured and kept (the probe)
      const statsEl = document.createElement("div");
      statsEl.dataset.stats = "1";
      let statsOn = ov("s3_stats");
      statsEl.className = "scn-stats" + (statsOn ? "" : " hidden");
      // MICRO-SPAZIO-COMPATTO p.4 · one small line; a click gives the words (and takes them back)
      let statsLong = false;
      let statsWords = "";
      statsEl.addEventListener("pointerdown", (e) => e.stopPropagation());
      statsEl.addEventListener("click", (e) => {
        e.stopPropagation();
        statsLong = !statsLong;
        statsEl.classList.toggle("long", statsLong);
        if (stats) statsEl.textContent = statsLong || !opts.texts.statsShort ? statsWords : opts.texts.statsShort(stats);
      });
      // MICRO-PT29 (E.D., 9 Dec 2026) · the FPS also in the mid viewport, where the line above is hidden; with the
      // tiles drawn by the worker apart, its own FPS beside the page's; with the whole Space drawn there, the worker's
      const fpsEl = document.createElement("span");
      fpsEl.className = "scn-fps" + (statsOn ? "" : " hidden");
      fpsEl.dataset.fps = "1";
      let fpsDraws = -1;
      let statAt = 0, statFrames = 0;
      let stats: SceneStats | null = null;
      const statCost: number[] = [];
      const readStats = (now: number) => {
        const t0 = performance.now();
        let vertices = 0, objects = 0;
        scene.traverseVisible((o: any) => {
          if (!(o.isMesh || o.isPoints || o.isLine) || o.userData?.helper) return;
          objects++;
          vertices += o.geometry?.attributes?.position?.count ?? 0;
        });
        const r = renderer.info.render;
        const fps = statAt ? Math.round((statFrames * 1000) / (now - statAt)) : 0;
        stats = { triangles: r.triangles, vertices, objects, calls: r.calls, points: r.points, fps };
        statsWords = opts.texts.stats?.(stats) ?? `${r.triangles} ▲ · ${vertices} · ${objects} · ${fps} FPS`;
        statsEl.textContent = statsLong || !opts.texts.statsShort ? statsWords : opts.texts.statsShort(stats);
        statsEl.title = statsWords;
        {
          const wd = remote ? remote.draws() : -1;
          const wFps = statAt && wd >= 0 && fpsDraws >= 0 ? Math.round(((wd - fpsDraws) * 1000) / (now - statAt)) : null;
          fpsDraws = wd;
          const th = draw.state().thread;
          const pageFps = th === "worker" && wFps != null ? wFps : fps;
          const tilesFps = th === "page" && wFps != null && liveLayers().some((l) => (l.layer as { thread?: string }).thread === "worker") ? wFps : null;
          fpsEl.textContent = opts.texts.fpsLine?.(pageFps, tilesFps, th) ?? (tilesFps == null ? `${pageFps} FPS · ${th}` : `page ${pageFps} FPS · tiles ${tilesFps} FPS`);
          // MICRO-PT31 · who draws, at every moment (and why, on hover)
          const ds = draw.state();
          fpsEl.dataset.fpsDraw = th;
          fpsEl.title = `${th}: ${ds.why}${ds.restoring ? " …" : ""}`;
          fpsEl.dataset.fpsPage = String(pageFps);
          if (tilesFps == null) delete fpsEl.dataset.fpsTiles; else fpsEl.dataset.fpsTiles = String(tilesFps);
        }
        statCost.push(performance.now() - t0);
        if (statCost.length > 120) statCost.shift();
        statAt = now; statFrames = 0;
      };
      (probe as Record<string, unknown>).__spaceStats = () => ({ on: statsOn, shown: !statsEl.classList.contains("hidden"), text: statsWords || statsEl.textContent, line: statsEl.textContent,
        stats, readMs: statCost.length ? { last: statCost[statCost.length - 1], mean: statCost.reduce((a, b) => a + b, 0) / statCost.length, max: Math.max(...statCost), n: statCost.length } : null });
      const showView = () => {
        viewEl.textContent = opts.texts.viewName?.(aligned, isOrtho) ?? "";
        host.dataset.view = `${aligned ?? "user"}:${isOrtho ? "ortho" : "persp"}`;
        opts.onView?.(viewNow());
      };
      const updateClip = () => {
        if (isOrtho || geo?.ownsPointer()) return;
        const { near, far: f0 } = clipPlanes(camera.position.distanceTo(controls.target), span());
        // MICRO-GEOGLOBO · with the globe, as far as the horizon
        // MICRO-D-GIS-DOCUMENTI · …and as far as the GIS layers drawn (a cadastre of a km)
        const far = Math.max(f0, geo?.far() ?? 0, gis?.far() ?? 0, plgLayers?.far() ?? 0, simulation?.far() ?? 0);
        if (Math.abs(camera.near - near) / near > 0.05 || camera.far !== far) {
          camera.near = near;
          camera.far = far;
          camera.updateProjectionMatrix();
        }
      };
      /** MICRO-GEOREF-GRAFO p.0a · outside the globe's hands the camera's up is
       *  the scene's vertical (three's +y, the data's Z). Measured (23 Oct): the
       *  globe's pose wrote `camera.up` (its screen-up in the Earth's frame, a
       *  horizontal north when it looked down) and nothing gave it back — the
       *  flight to the site lands with `repivot` false, «Restore» and the plan
       *  only move the position — while the orbit turns about +y and the
       *  OrbitControls' `lookAt` at every frame used that up: a rolled horizon,
       *  the gizmo's Z askew. Both cameras, so a keypad 5 does not bring it back */
      const level = () => {
        if (geo?.ownsPointer()) return;
        let rolled = false;
        for (const c of [persp, ortho]) {
          if (!c || (c.up.x === 0 && c.up.y === 1 && c.up.z === 0)) continue;
          c.up.set(0, 1, 0);
          rolled = rolled || c === camera;
        }
        if (rolled) camera.lookAt(controls.target);
      };
      const applyCam = (c: CamState) => {
        // a camera given (a jump, a frame of a key, «Indietro») is the reader's
        // point of view from now on: the first arrival of the content does not
        // frame over it
        framed = true;
        level();
        if (isOrtho) { placeOrtho(c); controls.update(); return; }
        camera.position.copy(v3(c.pos));
        controls.target.copy(v3(c.target));
        camera.lookAt(controls.target);
        updateClip();
        controls.update();
      };
      /** keypad 5: the same view, the other projection */
      const setOrtho = (on: boolean) => {
        if (on === isOrtho) return;
        const c = camState();
        if (on) {
          ortho ??= new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 2000);
          camera = ortho;
        } else camera = persp;
        isOrtho = on;
        controls.object = camera;
        if (gizmo) gizmo.camera = camera;
        for (const l of layers.values()) l.layer.setCamera(camera);
        geo?.setCamera(camera);
        applyCam(c);
        showView();
      };
      /** MICRO-GIZMO-ASSI · the passage to an aligned view, about 200 ms as
       *  Blender's «Smooth View» (none with the system's «Reduce motion»): it
       *  ends on the very camera the keypad gives, and a gesture ends it at once */
      const VIEW_MS = 200;
      // MICRO-SEG14 p.1 · a FLIGHT (`fly`: the double click, «frame the
      // selection», «go to the node») lasts its own `ms` and, ended early by
      // the person's hand, leaves the camera where it is — not at its end
      let anim: { from: CamState; to: CamState; t0: number; view: AlignedView | null; fly?: boolean; ms?: number } | null = null;
      const reduceMotion = (): boolean => { try { return !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches; } catch { return false; } };
      const finishAnim = () => {
        if (!anim) return;
        const a = anim;
        anim = null;
        if (!a.fly) applyCam(a.to);
        aligned = a.view;
        showView();
      };
      /** «Reduce motion» (the system's): no flight, a short jump in a fade */
      const fadeJump = () => {
        try { renderer.domElement.animate?.([{ opacity: 0.25 }, { opacity: 1 }], { duration: 220, easing: "ease-out" }); } catch { /* no Web Animations */ }
      };
      /** MICRO-SEG14 p.1 · the camera flies to `to` (position and pivot
       *  together, eased in and out, 0.6–1.5 s by the way); a flight under way
       *  goes on from where it is now */
      const flights: Array<{ why: string; at: number; ms: number; to: CamState; reduced: boolean }> = [];
      const flyCam = (to: CamState, why: string, view: AlignedView | null = anim ? anim.view : aligned) => {
        const reduced = reduceMotion();
        const from = camState();
        const ms = reduced ? 0 : flightMs(from, to);
        flights.push({ why, at: Math.round(performance.now()), ms, to, reduced });
        if (flights.length > 20) flights.shift();
        if (reduced) { anim = null; applyCam(to); aligned = view; showView(); fadeJump(); return; }
        anim = { from, to, t0: 0, view, fly: true, ms };
      };
      const stepAnim = (now: number) => {
        if (!anim) return;
        // a passage asked during a long task (the windows redrawn after a pick)
        // starts at its first frame, not when it was asked: else it is over
        // before it is drawn (measured: 210 ms of redraw, then one jump)
        if (!anim.t0) anim.t0 = now;
        const t = (now - anim.t0) / (anim.ms ?? VIEW_MS);
        if (t >= 1) { const a = anim; finishAnim(); if (a.fly) applyCam(a.to); return; }
        applyCam(anim.fly ? flightBetween(anim.from, anim.to, t) : viewBetween(anim.from, anim.to, t));
      };
      /** keypad 1 3 7 (Ctrl: the opposite) and the gizmo's ends: Blender's six
       *  views, around the pivot — ONE function for both */
      const setAligned = (v: AlignedView) => {
        finishAnim();
        // Auto Perspective: an aligned view is orthographic, and its
        // orthographic is the view's (an orbit takes it back)
        if (getNav().autoPerspective) { if (!isOrtho) setOrtho(true); orthoAuto = true; }
        const from = camState();
        const to = alignedView(from, v);
        if (reduceMotion()) { applyCam(to); aligned = v; showView(); return; }
        anim = { from, to, t0: performance.now(), view: v };
      };
      /** an orbit leaves the aligned view; with Auto Perspective, the
       *  orthographic it had put goes with it */
      const leaveAligned = () => {
        if (!aligned) return;
        aligned = null;
        if (isOrtho && orthoAuto && getNav().autoPerspective) { orthoAuto = false; setOrtho(false); }
        showView();
      };
      const getNav = (): SceneNavPrefs => opts.nav?.() ?? { emulate3: false, emulateNumpad: false, autoPerspective: true, middleSeen: false, leftSelects: false };
      frameIt = (smooth = false) => {
        const b = extent();
        const c = b.getCenter(new THREE.Vector3());
        const s = b.getSize(new THREE.Vector3());
        const sp = Math.max(s.x, s.y, s.z) || 1;
        // MICRO-SEG14 p.1 · «frame the selection» with nothing selected flies
        // too; Home and the bar's ⤢ stay a plain reframing (a reset)
        if (smooth) {
          const to = aligned || isOrtho
            ? frameSphere(camState(), arr(c), b.getBoundingSphere(new THREE.Sphere()).radius, FOV, persp.aspect)
            : { pos: arr(c.clone().add(new THREE.Vector3(sp * 0.9, sp * 0.7, sp * 1.5))), target: arr(c) };
          framed = true;
          flyCam(to, "frame-all");
          return;
        }
        if (aligned || isOrtho) {
          // MICRO-SPAZIO-3D-2 · an aligned or orthographic view keeps its direction
          const keep = framed;
          applyCam(frameSphere(camState(), arr(c), b.getBoundingSphere(new THREE.Sphere()).radius, FOV, persp.aspect));
          framed = keep || framed;
          return;
        }
        controls.target.copy(c);
        camera.position.copy(c).add(new THREE.Vector3(sp * 0.9, sp * 0.7, sp * 1.5));
        camera.near = sp / 200;
        camera.far = sp * 200;
        camera.updateProjectionMatrix();
        updateClip();
        controls.update();
      };
      api.inView = () => {
        const b = new THREE.Box3();
        for (const c of content.children) if (!c.userData.contour && !c.userData.helper) b.expandByObject(c);
        for (const l of liveLayers()) { const lb = l.layer.bounds(); if (lb) b.union(lb); }
        unionSplats(b);
        if (b.isEmpty()) return null;
        camera.updateMatrixWorld(true);
        const f = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        return f.intersectsBox(b);
      };
      const ray = new THREE.Raycaster();
      const ndcOf = (x: number, y: number) => {
        const r = renderer.domElement.getBoundingClientRect();
        return new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
      };
      type Hit = { point: any; normal: any | null; kind: "proxy" | "rm" | "sketch"; id: string; distance: number; face?: any; object?: any; splat?: boolean };
      const locked = () => opts.locked?.() ?? new Set<string>();
      /** everything under a page point, nearest first (tiles too) */
      const hitsAt = (x: number, y: number): Hit[] => {
        ray.setFromCamera(ndcOf(x, y), camera);
        const out: Hit[] = [];
        const lk = locked();
        if (sketchGroup.visible)
          for (const hh of ray.intersectObjects(sketchGroup.children, true)) {
            const id = hh.object.userData.sketchId;
            if (id && !lk.has(`sketch:${id}`)) out.push({ point: hh.point, normal: hh.face?.normal ?? null, kind: "sketch", id, distance: hh.distance, face: hh.face, object: hh.object });
          }
        for (const hh of ray.intersectObjects(pickables.filter((o) => o.visible !== false), false)) {
          const u = hh.object.userData;
          const kind = u.unitId ? "proxy" : "rm";
          const id = String(u.unitId ?? u.rmId);
          if (lk.has(`${kind}:${id}`)) continue;
          out.push({ point: hh.point, normal: hh.face?.normal ?? null, kind, id, distance: hh.distance, face: hh.face, object: hh.object });
        }
        for (const l of liveLayers()) {
          if (!l.layer.object.visible) continue;
          for (const hh of ray.intersectObject(l.layer.object, true)) {
            if (lk.has(`rm:${l.itemId}`)) continue;
            out.push({ point: hh.point, normal: hh.face?.normal ?? null, kind: "rm", id: l.itemId, distance: hh.distance, face: hh.face, object: hh.object });
          }
        }
        // MICRO-PX7 · a Gaussian splat: GSL's raycast, the alpha isosurface at
        // EMStudio's threshold (`SPLAT_PICK_OPACITY`): no face, no normal
        for (const x of splatLayers.values()) {
          const o = x.layer.object;
          if (!o.parent || o.visible === false || (o.parent.userData?.frameOf && o.parent.visible === false)) continue;
          if (lk.has(`rm:${x.itemId}`)) continue;
          for (const hh of x.layer.intersect(ray, SPLAT_PICK_OPACITY))
            out.push({ point: hh.point, normal: null, kind: "rm", id: x.itemId, distance: hh.distance, object: hh.object, splat: true });
        }
        return out.sort((a, b) => a.distance - b.distance);
      };
      // MICRO-PX7 · the probes of the click rule: every hit along the ray under
      // a page point (meshes, tiles, splats), and a splat's at a chosen threshold
      (probe as Record<string, unknown>).__spaceHitsAll = (x: number, y: number) => hitsAt(x, y)
        .map((h) => ({ kind: h.kind, id: h.id, point: arr(h.point), distance: h.distance, splat: !!h.splat }));
      (probe as Record<string, unknown>).__spaceSplatHit = (x: number, y: number, opacity = SPLAT_PICK_OPACITY, id?: string) => {
        ray.setFromCamera(ndcOf(x, y), camera);
        let best: { id: string; point: V3; distance: number } | null = null;
        for (const s of splatLayers.values()) {
          if (id && s.itemId !== id) continue;
          const hh = s.layer.intersect(ray, opacity)[0];
          if (hh && (!best || hh.distance < best.distance)) best = { id: s.itemId, point: arr(hh.point), distance: hh.distance };
        }
        // the threshold back to EMStudio's for the clicks that follow
        for (const s of splatLayers.values()) s.layer.object.traverse((o: any) => { if (typeof o.minRaycastOpacity === "number") o.minRaycastOpacity = SPLAT_PICK_OPACITY; });
        return best;
      };
      /** MICRO-GEO13 · the nearest shown plane of a plugin's layer under a page point
       *  (the group `plugin-layers`, row G11): its item and the place on its picture */
      const layerHitAt = (x: number, y: number): { point: V3; distance: number; layer: NonNullable<ToolHit["layer"]> } | null => {
        const g = scene.getObjectByName("plugin-layers");
        if (!g || g.visible === false) return null;
        ray.setFromCamera(ndcOf(x, y), camera);
        for (const hh of ray.intersectObject(g, true)) {
          const u = hh.object.userData ?? {};
          if (!u.layerItem || !hh.uv || hh.object.visible === false) continue;
          return { point: arr(hh.point), distance: hh.distance,
            layer: { item: String(u.layerItem), plugin: String(u.plugin ?? ""), layer: String(u.pluginLayer ?? ""), uv: [hh.uv.x, hh.uv.y] } };
        }
        return null;
      };
      /** the surface point under a page point, else the point of its ray at the pivot's depth */
      const pointAt = (x: number, y: number): { p: V3; hit: Hit | null } => {
        const hits = hitsAt(x, y);
        if (hits[0]) return { p: arr(hits[0].point), hit: hits[0] };
        ray.setFromCamera(ndcOf(x, y), camera);
        const dir = new THREE.Vector3().subVectors(controls.target, camera.position);
        const depth = dir.length();
        dir.normalize();
        const cos = Math.max(0.05, ray.ray.direction.dot(dir));
        return { p: arr(ray.ray.origin.clone().addScaledVector(ray.ray.direction, depth / cos)), hit: null };
      };
      const worldNormal = (hit: Hit): V3 | null => {
        if (!hit.normal || !hit.object) return null;
        const n = hit.normal.clone().transformDirection(hit.object.matrixWorld).normalize();
        return arr(n);
      };
      /** MICRO-PL10 (W7) · the mesh's vertex nearest the point hit, among the
       *  three of the face (a tool with `snap: vertex`); null off a mesh */
      const nearestVertex = (hit: Hit): V3 | null => {
        const pos = hit.object?.geometry?.attributes?.position;
        if (!hit.face || !pos) return null;
        let best: V3 | null = null, bd = Infinity;
        for (const i of [hit.face.a, hit.face.b, hit.face.c]) {
          const v = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(hit.object.matrixWorld);
          const d = v.distanceTo(hit.point);
          if (d < bd) { bd = d; best = arr(v); }
        }
        return best;
      };
      /** MICRO-PX1c · the ring of rays around a click (12, at `toolRing()` px):
       *  the surface hit by each and its normal, models only (never a sketch);
       *  null when no ring is asked */
      const ringAt = (x: number, y: number): Array<{ p: V3; n: V3 | null }> | null => {
        const rad = opts.toolRing?.() ?? 0;
        if (!(rad > 0)) return null;
        const out: Array<{ p: V3; n: V3 | null }> = [];
        for (const k of [0, 1]) for (let i = 0; i < 6 + 6 * k; i++) {
          const a = (i / (6 + 6 * k)) * Math.PI * 2, rr = rad * (k ? 1 : 0.5);
          const h = hitsAt(x + rr * Math.cos(a), y + rr * Math.sin(a)).find((q) => q.kind !== "sketch");
          if (h) out.push({ p: arr(h.point), n: worldNormal(h) });
        }
        return out;
      };
      probe.__layerHit = (x: number, y: number) => layerHitAt(x, y);
      probe.__spaceHit = (x: number, y: number) => {
        const hh = hitsAt(x, y)[0];
        return hh ? { point: arr(hh.point).map((q) => Math.round(q * 10000) / 10000), kind: hh.kind, id: hh.id,
          distance: Math.round(hh.distance * 10000) / 10000,
          normal: (worldNormal(hh) ?? [0, 0, 0]).map((q) => Math.round(q * 1000) / 1000) } : null;
      };
      probe.__spaceProject = (p: number[]) => toScreen(new THREE.Vector3(p[0], p[1], p[2]));
      // MICRO-GEOREF-GRAFO p.0b · the highest surface of the models straight under a point (three's x, z):
      // the item and its height, for the terrain measured against the survey
      probe.__spaceDown = (x: number, z: number, only?: string) => {
        const r = new THREE.Raycaster(new THREE.Vector3(x, 1e5, z), new THREE.Vector3(0, -1, 0));
        const shown = (q: any): boolean => { for (let o = q; o; o = o.parent) if (o.visible === false) return false; return true; };
        const keyOf = (q: any): string => (q.userData.unitId ? `proxy:${q.userData.unitId}` : `rm:${q.userData.rmId}`);
        const hits: Array<{ y: number; key: string; d: number }> = r.intersectObjects(pickables.filter(shown), false)
          .map((h: any) => ({ y: h.point.y, key: keyOf(h.object), d: h.distance }));
        // a tileset (the survey's) answers with its tiles drawn
        for (const l of liveLayers()) if (l.layer.object.visible)
          for (const h of r.intersectObject(l.layer.object, true)) if (shown(h.object)) hits.push({ y: h.point.y, key: `rm:${l.itemId}`, d: h.distance });
        const hit = hits.sort((a, b) => a.d - b.d).find((h) => !only || h.key.includes(only));
        return hit ? { y: hit.y, key: hit.key } : null;
      };
      probe.__spaceClip = () => [camera.near, camera.far];
      const zoomAt = (x: number, y: number, factor: number) => {
        const { p } = pointAt(x, y);
        zoomToward(p, factor);
      };
      /** MICRO-SPAZIO-3D-2 · in orthographic the scale changes, not the place */
      const zoomToward = (p: V3, factor: number) => {
        finishAnim();
        applyCam(isOrtho ? orthoZoom(camState(), p, factor) : zoomTowards(camState(), p, factor));
      };
      const orbitBy = (dx: number, dy: number) => {
        finishAnim();
        leaveAligned();
        level();
        const off = new THREE.Vector3().subVectors(camera.position, controls.target);
        const sph = new THREE.Spherical().setFromVector3(off);
        sph.theta -= dx * 0.005;
        sph.phi = Math.min(Math.PI - 0.01, Math.max(0.01, sph.phi - dy * 0.005));
        off.setFromSpherical(sph);
        camera.position.copy(controls.target).add(off);
        camera.lookAt(controls.target);
        controls.update();
      };
      /** MICRO-SPAZIO-3D-3 p.3 · the pan grabs the scene (`grabPan`): the
       *  point grabbed — the surface under the pointer, else the orbit centre's
       *  depth — stays under the pointer */
      const panBy = (dx: number, dy: number, grab?: V3 | null) => {
        finishAnim();
        const H = Math.max(1, renderer.domElement.clientHeight);
        const fwd = new THREE.Vector3().subVectors(controls.target, camera.position).normalize();
        const depth = grab ? v3(grab).sub(camera.position).dot(fwd) : camera.position.distanceTo(controls.target);
        const unit = isOrtho ? (2 * orthoHalf({ pos: [0, 0, orthoT], target: [0, 0, 0] }, FOV)) / H : (2 * Math.tan((FOV * Math.PI) / 360)) / H;
        const [r, u] = grabPan(dx, dy, depth > 1e-6 ? depth : camera.position.distanceTo(controls.target), unit, isOrtho);
        const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
        const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
        const d = right.multiplyScalar(r).add(up.multiplyScalar(u));
        camera.position.add(d);
        controls.target.add(d);
        controls.update();
      };
      // ── MICRO-GIZMO-ASSI · the navigation gizmo, top right, as Blender's ──
      // A 2D canvas over the scene (never in its raycast): the six ends of the
      // data's axes as the camera sees them, the nearest in front; full balls
      // with their letter for +X +Y +Z, hollow paler ones for the negatives. A
      // click looks along the axis (the keypad's views, `setAligned`), again on
      // the aligned one the opposite; a drag orbits about the orbit centre.
      // Under it the column: zoom (drag up and down), pan (drag), frame all
      // (Home: there is no camera object here), perspective ⇄ orthographic (5).
      // Each end is a button too: Tab reaches it, Enter chooses, the tooltip
      // names the view and its key.
      const NAV_R = 34, BALL = 10, NAV_PAD = 6;
      const NAV_SIZE = 2 * (NAV_R + BALL + NAV_PAD);
      const NAV_COL: Record<"x" | "y" | "z", string> = { x: "#ff3352", y: "#8bdc00", z: "#2890ff" };   // Blender's theme
      const navEl = document.createElement("div");
      navEl.className = "scn-nav";
      navEl.setAttribute("role", "group");
      navEl.setAttribute("aria-label", opts.texts.gizmo?.label ?? "Navigation");
      const navBox = document.createElement("div");
      navBox.className = "scn-nav-box";
      navBox.style.width = navBox.style.height = `${NAV_SIZE}px`;
      // an SVG, not a 2D canvas: measured on Templu Mare, a canvas's strokes
      // after the WebGL frame cost 1.9 ms each drawing (the GPU's sync), the
      // same figure in SVG attributes 0.1 ms
      const SVGNS = "http://www.w3.org/2000/svg";
      const navSvg = document.createElementNS(SVGNS, "svg");
      navSvg.setAttribute("class", "scn-nav-cv");
      navSvg.setAttribute("width", String(NAV_SIZE));
      navSvg.setAttribute("height", String(NAV_SIZE));
      navSvg.setAttribute("aria-hidden", "true");
      const navHalo = document.createElementNS(SVGNS, "circle");
      navHalo.setAttribute("cx", String(NAV_SIZE / 2)); navHalo.setAttribute("cy", String(NAV_SIZE / 2));
      navHalo.setAttribute("r", String(NAV_R + BALL + 2));
      navHalo.setAttribute("class", "scn-nav-halo");
      navSvg.appendChild(navHalo);
      const navParts = new Map<GizmoAxis, { g: SVGGElement; line: SVGLineElement | null }>();
      for (const a of GIZMO_AXES) {
        const pos = !a.startsWith("-");
        const col = NAV_COL[a.replace("-", "") as "x" | "y" | "z"];
        const g = document.createElementNS(SVGNS, "g");
        let line: SVGLineElement | null = null;
        if (pos) {
          line = document.createElementNS(SVGNS, "line");
          line.setAttribute("x2", String(NAV_SIZE / 2)); line.setAttribute("y2", String(NAV_SIZE / 2));
          line.setAttribute("stroke", col); line.setAttribute("stroke-width", "2");
          g.appendChild(line);
        }
        // in the group's frame the ball sits at the centre; the group moves
        const ball = document.createElementNS(SVGNS, "circle");
        ball.setAttribute("cx", String(NAV_SIZE / 2)); ball.setAttribute("cy", String(NAV_SIZE / 2));
        ball.setAttribute("r", String(pos ? BALL : BALL - 1));
        ball.setAttribute("fill", col);
        if (!pos) { ball.setAttribute("fill-opacity", "0.35"); ball.setAttribute("stroke", col); ball.setAttribute("stroke-width", "1.5"); }
        g.appendChild(ball);
        if (pos) {
          const tx = document.createElementNS(SVGNS, "text");
          tx.textContent = a.toUpperCase();
          tx.setAttribute("class", "scn-nav-letter");
          tx.setAttribute("x", String(NAV_SIZE / 2)); tx.setAttribute("y", String(NAV_SIZE / 2));
          g.appendChild(tx);
        }
        navParts.set(a, { g, line });
        navSvg.appendChild(g);
      }
      navBox.appendChild(navSvg);
      const balls = new Map<GizmoAxis, HTMLButtonElement>();
      for (const a of GIZMO_AXES) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `scn-nav-ball ${a.startsWith("-") ? "neg" : "pos"}`;
        b.dataset.axis = a;
        b.style.width = b.style.height = `${2 * BALL}px`;
        // a click of the pointer is read on release (a drag orbits); the
        // keyboard's (detail 0) here
        b.addEventListener("click", (e) => { if (e.detail === 0) setAligned(gizmoView(a, aligned)); });
        balls.set(a, b);
        navBox.appendChild(b);
      }
      const navCol = document.createElement("div");
      navCol.className = "scn-nav-col";
      const ICON: Record<string, string> = {
        zoom: '<svg viewBox="0 0 16 16" width="15" height="15"><circle cx="6.5" cy="6.5" r="4.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M9.6 9.6 14 14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
        pan: '<svg viewBox="0 0 16 16" width="15" height="15"><path d="M5 8V3.5a1 1 0 0 1 2 0V7m0-4.5v-.2a1 1 0 0 1 2 0V7m0-4a1 1 0 0 1 2 0V7.5m0-2.5a1 1 0 0 1 2 0V10c0 2.6-1.9 4.5-4.5 4.5S4.3 13 3.4 11.4L2.2 9.2a1 1 0 0 1 1.7-1L5 9.6" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" stroke-linecap="round"/></svg>',
        home: '<svg viewBox="0 0 16 16" width="15" height="15"><path d="M2 5V2h3M11 2h3v3M14 11v3h-3M5 14H2v-3" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="5.5" y="5.5" width="5" height="5" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>',
        ortho: '<svg viewBox="0 0 16 16" width="15" height="15"><path d="M2 2h12v12H2zM6 2v12M10 2v12M2 6h12M2 10h12" fill="none" stroke="currentColor" stroke-width="1.1"/></svg>',
        persp: '<svg viewBox="0 0 16 16" width="15" height="15"><path d="M4 3h8l3 11H1zM6.6 3 5.6 14M9.4 3l1 11M3 7.5h10M2 11h12" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/></svg>',
      };
      const colBtn = (act: string, title: string): HTMLButtonElement => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "scn-nav-btn";
        b.dataset.nav = act;
        b.title = title;
        b.setAttribute("aria-label", title);
        b.innerHTML = ICON[act];
        navCol.appendChild(b);
        return b;
      };
      const zoomBtn = colBtn("zoom", opts.texts.gizmo?.zoom ?? "Zoom (drag)");
      const panBtn = colBtn("pan", opts.texts.gizmo?.pan ?? "Pan (drag)");
      const homeBtn = colBtn("home", opts.texts.gizmo?.home ?? "Frame all (Home)");
      const orthoBtn = colBtn("ortho", opts.texts.gizmo?.ortho ?? "Perspective / Orthographic (5)");
      navEl.append(navBox, navCol);
      homeBtn.addEventListener("click", () => frameIt?.());
      orthoBtn.addEventListener("click", () => { finishAnim(); orthoAuto = false; setOrtho(!isOrtho); });
      /** a press on the gizmo or on a button of the column, followed to its release */
      const navDrag = (el: HTMLElement, onMove: (dx: number, dy: number) => void, onClick?: (x: number, y: number) => void) => {
        el.addEventListener("pointerdown", (e: PointerEvent) => {
          if (e.button !== 0 && e.button !== 1) return;
          e.preventDefault();
          e.stopPropagation();
          el.setPointerCapture?.(e.pointerId);
          let lx = e.clientX, ly = e.clientY, moved = false;
          const x0 = e.clientX, y0 = e.clientY;
          const mv = (ev: PointerEvent) => {
            if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) <= DRAG_PX) return;
            moved = true;
            onMove(ev.clientX - lx, ev.clientY - ly);
            lx = ev.clientX; ly = ev.clientY;
          };
          const up = (ev: PointerEvent) => {
            el.removeEventListener("pointermove", mv);
            el.removeEventListener("pointerup", up);
            el.removeEventListener("pointercancel", up);
            el.releasePointerCapture?.(e.pointerId);
            if (!moved && ev.type === "pointerup") onClick?.(ev.clientX, ev.clientY);
          };
          el.addEventListener("pointermove", mv);
          el.addEventListener("pointerup", up);
          el.addEventListener("pointercancel", up);
        });
      };
      let navLayout: ReturnType<typeof gizmoLayout> = [];
      navDrag(navBox, (dx, dy) => orbitBy(dx, dy), (x, y) => {
        const r = navBox.getBoundingClientRect();
        const a = gizmoHit(navLayout, x - r.left - NAV_SIZE / 2, y - r.top - NAV_SIZE / 2, BALL + 1);
        if (a) setAligned(gizmoView(a, anim ? anim.view : aligned));
      });
      // the lens: up is nearer, as the Ctrl + middle drag
      navDrag(zoomBtn, (_dx, dy) => zoomToward(arr(controls.target), dragZoomFactor(dy)));
      navDrag(panBtn, (dx, dy) => panBy(dx, dy));
      let navHover = false;
      navBox.addEventListener("pointerenter", () => { navHover = true; navKey = ""; });
      navBox.addEventListener("pointerleave", () => { navHover = false; navKey = ""; });
      let navKey = "";
      let navTipsFor: AlignedView | null | undefined = undefined;
      /** what one drawing of the gizmo costs (ms), measured at every frame it is drawn */
      const navCost = { n: 0, sum: 0, max: 0, last: 0 };
      const drawNav = () => {
        const on = ov("s3_navgizmo");
        navEl.style.display = on ? "" : "none";
        if (!on) return;
        const t0 = performance.now();
        const st = camState();
        const key = `${st.pos.map((v) => v.toFixed(5))}|${st.target.map((v) => v.toFixed(5))}|${isOrtho}|${navHover}`;
        if (key === navKey) return;
        navKey = key;
        const icon = isOrtho ? "persp" : "ortho";
        if (orthoBtn.dataset.icon !== icon) { orthoBtn.dataset.icon = icon; orthoBtn.innerHTML = ICON[icon]; }
        navLayout = gizmoLayout(st, NAV_R);
        navHalo.style.display = navHover ? "" : "none";
        const c = NAV_SIZE / 2;
        const order = navLayout.map((e) => e.axis).join();
        const reorder = navSvg.dataset.order !== order;
        if (reorder) navSvg.dataset.order = order;
        navLayout.forEach((e, i) => {
          const dx = Math.round(e.x * 10) / 10, dy = Math.round(e.y * 10) / 10;
          const x = c + dx, y = c + dy;
          const part = navParts.get(e.axis)!;
          // the nearest drawn last, in front
          if (reorder) navSvg.appendChild(part.g);
          part.g.setAttribute("transform", `translate(${dx} ${dy})`);
          // the arm, from the gizmo's centre (in the group's frame, −d from the ball)
          if (part.line) { part.line.setAttribute("x1", String(c - dx)); part.line.setAttribute("y1", String(c - dy)); }
          const b = balls.get(e.axis)!;
          // the DOM only where it changed: a write per frame per ball costs more than the drawing
          const at = `${Math.round(x - BALL)},${Math.round(y - BALL)},${i + 1}`;
          if (b.dataset.at !== at) {
            b.dataset.at = at;
            b.style.left = `${Math.round(x - BALL)}px`;
            b.style.top = `${Math.round(y - BALL)}px`;
            b.style.zIndex = String(i + 1);
          }
        });
        if (navTipsFor !== aligned) {
          navTipsFor = aligned;
          for (const [a, b] of balls) {
            const tip = opts.texts.gizmo?.axis(a, gizmoView(a, aligned)) ?? a;
            b.title = tip; b.setAttribute("aria-label", tip);
          }
        }
        const dt = performance.now() - t0;
        navCost.n++; navCost.sum += dt; navCost.last = dt; if (dt > navCost.max) navCost.max = dt;
      };
      probe.__spaceGizmo = () => ({ shown: navEl.style.display !== "none", aligned, animating: !!anim,
        balls: navLayout.map((e) => { const r = balls.get(e.axis)!.getBoundingClientRect(); return { axis: e.axis, x: r.left + r.width / 2, y: r.top + r.height / 2, depth: Math.round(e.depth * 1000) / 1000 }; }),
        cost: { n: navCost.n, avg: navCost.n ? navCost.sum / navCost.n : 0, max: navCost.max, last: navCost.last } });
      probe.__spaceCamMatrix = () => { camera.updateMatrixWorld(true); return { ortho: isOrtho, view: aligned, world: [...camera.matrixWorld.elements], proj: [...camera.projectionMatrix.elements] }; };
      // MICRO-SEG14 p.1 · the flights asked (why, when, how long), and the one under way
      probe.__spaceFlights = () => ({ flying: !!anim?.fly, log: flights.slice() });
      probe.__spaceSetCam = (c: CamState) => { finishAnim(); if (isOrtho) { orthoAuto = false; setOrtho(false); } applyCam(c); if (aligned) { aligned = null; showView(); } };
      probe.__spaceCamState = () => camState();
      /** MICRO-FOTO-DOCUMENTI-BBOX D · the frame of a box [min, max], as SHIFT+D frames */
      (probe as Record<string, unknown>).__spaceFrameBox = (b: number[]) =>
        frameBox(new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5])));

      /** a box of objects (a model's meshes, a tileset's tiles, a proxy, a sketch) */
      const boxOfKey = (k: string): any | null => {
        const [kind, ...rest] = k.split(":");
        const id = rest.join(":");
        const b = new THREE.Box3();
        if (kind === "sketch") {
          const m = sketchMeshes.get(id);
          if (m) b.expandByObject(m);
        } else if (kind === "gis") {
          // MICRO-D-GIS-DOCUMENTI · a GIS layer drawn by the GIS driver (its group «gis»)
          const gisGroup = scene.getObjectByName("gis");
          gisGroup?.updateMatrixWorld(true);
          gisGroup?.traverse((o: any) => { if (o.userData.gisLayer === id || o.userData.gisSurface === id) b.expandByObject(o); });
        } else {
          content.updateMatrixWorld(true);
          content.traverse((o: any) => {
            if (!o.isMesh && !o.isLineSegments) return;
            if (kind === "proxy" ? o.userData.unitId === id : o.userData.rmId === id) b.expandByObject(o);
          });
          const live = liveLayers().find((l) => l.itemId === id);
          const lb = live ? live.layer.bounds() : null;
          if (lb) b.union(lb);
          // MICRO-PX7 · a splat RM: its loaded data
          if (kind === "rm") for (const x of splatLayers.values()) if (x.itemId === id && x.layer.object.parent) { const sb = x.layer.bounds(); if (sb) b.union(sb); }
        }
        return b.isEmpty() ? null : b;
      };
      const frameBox = (b: any, smooth = false) => {
        const sphere = b.getBoundingSphere(new THREE.Sphere());
        const to = frameSphere(camState(), arr(sphere.center), sphere.radius, FOV, persp.aspect);
        // MICRO-PROVA-DEV48 p.4 · a pick from another window: the view kept (an
        // aligned one stays aligned). MICRO-SEG14 p.1 · a flight, no longer the
        // 200 ms of an aligned view
        if (smooth) { flyCam(to, "frame"); return; }
        finishAnim();
        applyCam(to);
      };

      // ── the sketches ─────────────────────────────────────────────────────
      const sketchMeshes = new Map<string, any>();
      const sketchMaterial = () => new THREE.MeshLambertMaterial({ color: new THREE.Color("#d9822b"), transparent: true,
        opacity: ov("s3_proxy_wire") ? val("s3_opacity_wire", 0.9) : 0.55, depthWrite: false, wireframe: ov("s3_proxy_wire") });
      const poseOf = (m: any): Pose => ({ position: arr(m.position), rotation: [m.rotation.x, m.rotation.y, m.rotation.z], scale: arr(m.scale) });
      const setPose = (m: any, p: Pose) => {
        m.position.set(...p.position);
        m.rotation.set(p.rotation[0], p.rotation[1], p.rotation[2]);
        m.scale.set(...p.scale);
        m.updateMatrixWorld(true);
      };
      // MICRO-P-GEOREF-PER-GRAFO · a model in its own system hangs from a parent
      // holding the transform into the graph's scene; its pose stays its own
      const placeIn = (obj: any, item: SceneItem): void => {
        if (!item.frameMatrix || item.frameMatrix.length !== 16) { content.add(obj); return; }
        const w = new THREE.Group();
        w.matrixAutoUpdate = false;
        w.matrix.fromArray(item.frameMatrix);
        w.userData.frameOf = `${item.kind}:${item.id}`;
        w.add(obj);
        content.add(w);
        w.updateMatrixWorld(true);
      };
      const gizmo = TransformControls ? new TransformControls(camera, renderer.domElement) : null;
      const gizmoHelper = gizmo ? (typeof gizmo.getHelper === "function" ? gizmo.getHelper() : gizmo) : null;
      if (gizmoHelper) scene.add(gizmoHelper);
      let gizmoDragging = false;
      if (gizmo) {
        gizmo.setSize?.(0.8);
        gizmo.addEventListener("dragging-changed", (ev: any) => {
          controls.enabled = !ev.value;
          gizmoDragging = !!ev.value;
          if (!ev.value && sketchSel) {
            const m = sketchMeshes.get(sketchSel);
            if (m) { updateSketch(sketchSel, poseOf(m)); opts.onSketchChange?.(sketchSel); }
          }
        });
        gizmo.addEventListener("objectChange", () => {
          if (!sketchSel) return;
          const m = sketchMeshes.get(sketchSel);
          if (m) updateSketch(sketchSel, poseOf(m), true);
        });
      }
      const attachGizmo = () => {
        if (!gizmo) return;
        const m = sketchSel ? sketchMeshes.get(sketchSel) : null;
        // MICRO-PT126 · in the edit mode of a shape the gizmo does not move the whole of it
        if (m && ov("s3_gizmo") && ov("s3_sketches") && !opts.editRegion?.()) gizmo.attach(m); else gizmo.detach();
      };
      const syncSketches = () => {
        const list = listSketches();
        const want = new Set(list.map((s) => s.id));
        for (const [id, m] of sketchMeshes) if (!want.has(id)) { sketchGroup.remove(m); sketchMeshes.delete(id); }
        for (const s of list) {
          let m = sketchMeshes.get(s.id);
          const fileUrl = s.shape === "file" && s.file ? (opts.sketchFileUrl ? opts.sketchFileUrl(s) : s.file.url) : undefined;
          // a glb whose address is not known yet (the bridge not answered): next time
          if (!m && s.shape === "file" && !fileUrl) continue;
          if (!m && s.shape === "file" && s.file && fileUrl) {
            // MICRO-SPAZIO-3D-3 p.6 · a glb kept as a sketch (a unit's proxy
            // before «Sostituisci»): its meshes, painted as a sketch
            const g = new THREE.Group();
            g.userData.sketchId = s.id;
            g.userData.fileSketch = true;
            sketchGroup.add(g);
            sketchMeshes.set(s.id, g);
            void load(fileUrl).then((got) => {
              if (disposed || sketchMeshes.get(s.id) !== g || "fail" in got) return;
              const obj = got.root.clone(true);
              obj.traverse((o: any) => { if (o.isMesh) { o.material = sketchMaterial(); o.userData.sketchId = s.id;
                const ed = new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 20), new THREE.LineBasicMaterial({ color: 0x7a3d00 }));
                ed.userData.edges = true; o.add(ed); } });
              g.add(obj);
              syncSketches();
            });
            m = g;
          }
          // MICRO-PX1 · a wall of «Muro da pianta»: its mesh built from its inputs,
          // again when they change (a corrected point, the height)
          // MICRO-PX1c · …and a solid of «Dal prospetto» the same way
          // MICRO-PX2 · …and a box of «Scatola a sette punti»
          const wallSig = s.shape === "wall" && s.wall ? JSON.stringify(s.wall)
            : s.shape === "elevation" && s.elevation ? JSON.stringify(s.elevation)
            : s.shape === "box" && s.box ? JSON.stringify(s.box)
            // MICRO-PX3 · an areal: its cut (the mesh kept), again when it is cut again
            : s.shape === "surface" && s.surface ? `${s.surface.mesh.p.length}|${s.surface.mesh.p.slice(0, 64)}|${s.surface.mesh.p.slice(-64)}|${s.surface.mesh.i.length}` : "";
          if (m && wallSig && m.userData.wallSig !== wallSig) { sketchGroup.remove(m); sketchMeshes.delete(s.id); m = undefined; }
          if (!m && s.shape === "surface" && s.surface) {
            const um = unpackMesh(s.surface.mesh);
            if (!um) continue;
            const g = new THREE.BufferGeometry();
            g.setAttribute("position", new THREE.Float32BufferAttribute(um.positions, 3));
            g.setIndex(new THREE.Uint32BufferAttribute(um.indices, 1));
            // smooth: the RM's own relief, shaded as the RM is
            g.computeVertexNormals();
            m = new THREE.Mesh(g, sketchMaterial());
            m.userData.wallSig = wallSig;
            m.userData.wallGeom = g;
            m.userData.surface = true;
            // the border only (the edges of one triangle): a draped mesh's inner edges are the RM's
            const use = new Map<string, number>();
            const ix = um.indices;
            for (let i = 0; i < ix.length; i += 3) for (let k = 0; k < 3; k++) {
              const a = ix[i + k], b = ix[i + (k + 1) % 3];
              const key = a < b ? `${a}_${b}` : `${b}_${a}`;
              use.set(key, (use.get(key) ?? 0) + 1);
            }
            const seg: number[] = [];
            for (const [key, c] of use) {
              if (c !== 1) continue;
              const [a, b] = key.split("_").map(Number);
              seg.push(um.positions[a * 3], um.positions[a * 3 + 1], um.positions[a * 3 + 2], um.positions[b * 3], um.positions[b * 3 + 1], um.positions[b * 3 + 2]);
            }
            const eg = new THREE.BufferGeometry();
            eg.setAttribute("position", new THREE.Float32BufferAttribute(seg, 3));
            const edges = new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: 0x7a3d00 }));
            edges.userData.edges = true;
            m.add(edges);
            m.userData.sketchId = s.id;
            sketchGroup.add(m);
            sketchMeshes.set(s.id, m);
          }
          if (!m && (s.shape === "wall" || s.shape === "elevation" || s.shape === "box")) {
            const built = s.shape === "wall" ? (s.wall ? buildWall(s.wall) : null)
              : s.shape === "box" ? (s.box ? buildBox(s.box) : null) : (s.elevation ? buildElevation(s.elevation) : null);
            if (!built || !built.ok) continue;
            const g = new THREE.BufferGeometry();
            g.setAttribute("position", new THREE.Float32BufferAttribute(built.mesh.positions, 3));
            g.setIndex(built.mesh.indices);
            // drawn with flat normals (each face its own corners); the glb takes
            // the indexed mesh — closed, manifold, 2n vertices, no normals
            const shown = g.toNonIndexed();
            shown.computeVertexNormals();
            m = new THREE.Mesh(shown, sketchMaterial());
            m.userData.wallSig = wallSig;
            m.userData.wallGeom = g;
            const edges = new THREE.LineSegments(new THREE.EdgesGeometry(g, 20), new THREE.LineBasicMaterial({ color: 0x7a3d00 }));
            edges.userData.edges = true;
            m.add(edges);
            m.userData.sketchId = s.id;
            sketchGroup.add(m);
            sketchMeshes.set(s.id, m);
          }
          if (!m) {
            const spec = shapeById(s.shape);
            if (!spec) continue;
            const g = buildShapeGeometry(THREE, spec);
            m = new THREE.Mesh(g, sketchMaterial());
            const edges = new THREE.LineSegments(new THREE.EdgesGeometry(g, 20), new THREE.LineBasicMaterial({ color: 0x7a3d00 }));
            edges.userData.edges = true;
            m.add(edges);
            m.userData.sketchId = s.id;
            sketchGroup.add(m);
            sketchMeshes.set(s.id, m);
          }
          if (!(modal && modal.targets.some((t) => t.id === `sketch:${s.id}`))) setPose(m, { position: s.position, rotation: s.rotation, scale: s.scale });
          m.visible = opts.sketchVisible?.(s.id) ?? true;
          const sel = sketchSet.has(s.id) || s.id === sketchSel;
          const edgeCol = sel && ov("s3_sel_outline") ? (s.id === sketchSel ? SEL_ACTIVE : SEL_OTHER) : 0x7a3d00;
          if (m.userData.fileSketch) {
            m.traverse((o: any) => { if (o.userData.edges) o.material.color.set(edgeCol); });
            continue;
          }
          m.material.dispose();
          m.material = sketchMaterial();
          // MICRO-PX3 · an areal lies on the RM: pulled towards the eye in the depth buffer, both faces
          if (m.userData.surface) Object.assign(m.material, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide });
          for (const c of m.children) if (c.userData.edges) c.material.color.set(edgeCol);
        }
        if (sketchSel && !want.has(sketchSel)) sketchSel = null;
        for (const id of [...sketchSet]) if (!want.has(id)) sketchSet.delete(id);
        attachGizmo();
      };
      probe.__spaceSketches = () => listSketches().map((s: Sketch) => ({ ...s, selected: s.id === sketchSel || sketchSet.has(s.id), active: s.id === sketchSel,
        // MICRO-PT35 · drawn now (the eye, «Isola», a sketch read as a landscape unit)
        shown: sketchMeshes.get(s.id)?.visible ?? null }));

      // ── the decorators: grid and axes, the epoch's box ───────────────────
      const buildDecor = () => {
        giveBack(decor);
        decor.clear();
        const b = extent();
        const c = b.getCenter(new THREE.Vector3());
        const s = b.getSize(new THREE.Vector3());
        const sp = Math.max(s.x, s.z, 1);
        // a grid of whole metres under the content, ten lines per side at least
        const step = Math.pow(10, Math.floor(Math.log10(sp / 10)));
        const n = Math.ceil((sp * 1.4) / step);
        if (ov("s3_grid")) {
          const grid = new THREE.GridHelper(n * step, n, 0x8a8a8a, 0xb8b8b8);
          grid.position.set(c.x, b.min.y, c.z);
          grid.material.transparent = true;
          grid.material.opacity = 0.55;
          grid.userData.helper = true;
          decor.add(grid);
        }
        // the axes through the grid's centre, as Blender's floor: X red, Y
        // (Blender's, three's −z) green, Z (three's y) blue. MICRO-GIZMO-ASSI ·
        // three switches of their own, as Blender's (X and Y on, Z off)
        const L = (n * step) / 2;
        const axis = (k: OverlayKey, a: number[], z: number[], col: number) => {
          if (!ov(k)) return;
          const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(a[0], a[1], a[2]), new THREE.Vector3(z[0], z[1], z[2])]);
          const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: col }));
          line.userData.axis = k;
          decor.add(line);
        };
        axis("s3_axis_x", [c.x - L, b.min.y, c.z], [c.x + L, b.min.y, c.z], 0xd04040);
        axis("s3_axis_y", [c.x, b.min.y, c.z + L], [c.x, b.min.y, c.z - L], 0x40a040);
        axis("s3_axis_z", [c.x, b.min.y - L, c.z], [c.x, b.min.y + L, c.z], 0x4060d0);
        if (ov("s3_epoch_box") && content.children.length) {
          const hb = new THREE.Box3Helper(b.clone().expandByScalar(sp * 0.01), 0x6b8fb5);
          hb.userData.helper = true;
          decor.add(hb);
        }
      };

      // MICRO-MEMORIA-SESSIONE p.1 · the guard of memory: what this generation
      // has taken (MB, estimated), and the gate before each file is fetched.
      // True = not loaded: the strip proposes the version that fits (or the
      // tileset) and «Carica comunque»; the caller is told (a toast, the Log)
      let memUsed = 0;
      /** the guard decides in the ORDER of the items (the scene's order), not in
       *  the order their HEADs come back: the same models are held back at every
       *  rebuild. Each item waits for the one before to be DECIDED (not loaded) */
      let memTurn: Promise<void> = Promise.resolve();
      const memInTurn = (fn: (wait: () => Promise<void>, pass: () => void) => Promise<void>): Promise<void> => {
        const prev = memTurn;
        let done!: () => void;
        memTurn = new Promise<void>((r) => { done = r; });
        return fn(() => prev, () => done()).finally(() => done());
      };
      /** «Carica comunque» said to the guard (apart from the threshold's: a file
       *  let past the size threshold is still weighed against the room) */
      const memForced = new Set<string>();
      probe.__spaceGuard = () => ({ usedMb: memUsed, ...(opts.memory?.() ?? {}) });
      const memGate = (key: string, item: SceneItem, u: string, w: Weight, el: HTMLElement | null, later: SceneItem[]): boolean => {
        if (!opts.memory) return false;
        const need = estimateMb(w);
        if (need == null) return false;          // nothing known: the threshold's HEAD said what it could
        if (memForced.has(u)) { memUsed += need; return false; }
        const m = opts.memory();
        const r = roomFor(memUsed, need, m.ceilingMb, m.availableMb);
        if (r.ok) { memUsed += need; return false; }
        const say = opts.texts.memoryOver?.(item.label, mbSay(need), mbSay(r.room), r.by) ?? `${item.label}: ~${mbSay(need)} > ${mbSay(r.room)}`;
        drawn.set(key, { item, as: "gated", url: u });
        later.push({ ...item, state: "missing", label: say });
        const lighter = lighterThatFits((item.lighter ?? []).map((v) => ({ ...v, est: estimateMb(v) })), r.room);
        const strip = el ?? stripOf(item);
        strip.dataset.memGate = "1";
        toGates(strip, opts.texts.gateWhy?.("memory", mbSay(need), mbSay(r.room)) ?? `~${mbSay(need)} > ${mbSay(r.room)}`);
        if (lighter && opts.onLighter) {
          const b = document.createElement("button");
          b.type = "button"; b.className = "scn-tg"; b.dataset.gate = "lighter";
          b.textContent = opts.texts.useVersion?.(lighter.label, mbSay(lighter.est ?? 0)) ?? lighter.label;
          b.addEventListener("click", () => opts.onLighter!(item.id, lighter.versionId));
          strip.appendChild(b);
        }
        if (item.tileset && !strip.querySelector('[data-gate="tileset"]')) {
          const b = document.createElement("button");
          b.type = "button"; b.className = "scn-tg"; b.dataset.gate = "tileset";
          b.textContent = opts.texts.openTileset;
          b.addEventListener("click", () => { useTileset.add(key); rebuild?.(); });
          strip.appendChild(b);
        }
        const g = document.createElement("button");
        g.type = "button"; g.className = "scn-tg"; g.dataset.gate = "memory";
        g.textContent = opts.texts.loadAnyway;
        g.addEventListener("click", () => { memForced.add(u); rebuild?.(); });
        strip.appendChild(g);
        opts.onMemoryGate?.({ key, label: item.label, need, room: r.room, by: r.by, lighter: lighter?.label ?? null });
        return true;
      };

      /** MICRO-PL09 p.0 (E.D., 18 Nov 2026: after File ▸ Close «Tileset · auto ·
       *  L3–6 · 48.5 MB / 1.00 GB» and its memory stayed) · what the items drawn
       *  now do not use leaves: the files' cache (their geometries and textures
       *  given back to the GPU), the flow's bytes, the choices made per file or
       *  per item (a LOD, «Carica comunque», the tileset over a glb), the
       *  containers' sides; then the chip is asked again (no layer: hidden) */
      /** the tilesets the last rebuild draws (a layer arriving late for an older one is let go) */
      let usedTiles = new Set<string>();
      const forgetUnused = () => {
        const keys = new Set(items.map((i) => `${i.kind}:${i.id}`));
        const inUse = new Set<string>();
        for (const it of items) {
          if (it.url) { inUse.add(it.url); inUse.add(`obj\u0000${it.url}`); }
          if (it.tileset) inUse.add(it.tileset);
          for (const part of it.parts ?? []) inUse.add(part.url);
          for (const v of it.flow ?? []) { inUse.add(cacheKeyOf(v)); inUse.add(v.url); }
        }
        for (const k of [...cache.keys()]) if (!inUse.has(k)) evict(k);
        for (const u of [...flowBytes.keys()]) if (!inUse.has(u)) flowBytes.delete(u);
        for (const k of [...lodSets.keys()]) if (![...inUse].some((u) => u.startsWith(k))) lodSets.delete(k);
        for (const k of [...lodChoice.keys()]) if (!keys.has(k)) lodChoice.delete(k);
        for (const k of [...useTileset]) if (!keys.has(k)) useTileset.delete(k);
        for (const k of [...forced]) if (!inUse.has(k)) forced.delete(k);
        for (const k of [...memForced]) if (!inUse.has(k)) memForced.delete(k);
        const groups = new Set(items.map((i) => i.alt?.group).filter(Boolean) as string[]);
        for (const g of [...altState.keys()]) if (!groups.has(g)) altState.delete(g);
        for (const g of [...altReleased]) if (!groups.has(g)) altReleased.delete(g);
        for (const g of [...altHiddenSince.keys()]) if (!groups.has(g)) altHiddenSince.delete(g);
        for (const g of [...altInfo.keys()]) if (!groups.has(g)) altInfo.delete(g);
        lastUrlOf.clear();
        if (!flowState.size) flowStrip.classList.add("hidden");
        if (!items.some((i) => i.alt)) altStrip.classList.add("hidden");
        chipTick();
      };
      rebuild = () => {
        const gen = ++generation;
        memUsed = 0;
        memTurn = Promise.resolve();
        // MICRO-GIS-BASE (E.D., 2 Nov 2026: «scrivi se la precedente viene liberata») ·
        // a model that changed version (its mode, the hardware profile, a level
        // chosen) gives the file it drew back to the GPU when nothing else draws it
        releaseReplaced();
        // MICRO-TIL08 (T9) · where the scene was: the labels said at once stand there until the scene is drawn
        const wasAt = content.children.length ? extent() : null;
        giveBack(content);
        content.clear();
        labels.textContent = "";
        anchors.length = 0;
        pickables.length = 0;
        unitCentres.clear();
        roots.clear();
        drawn.clear();
        // the flow keeps what each model drew (a rebuild starts from it), only for the items still in auto
        for (const k of [...flowState.keys()]) if (!items.some((i) => `${i.kind}:${i.id}` === k && i.flow?.length)) flowState.delete(k);
        strips.textContent = "";
        strips.appendChild(flowStrip);
        strips.appendChild(altStrip);
        gatesRows.textContent = "";
        strips.appendChild(gates);
        gatesPaint();
        const pending: Promise<void>[] = [];
        // MICRO-MEMORIA-SESSIONE p.1 · the tilesets take their room AFTER the
        // models are decided (a model cannot shrink, a tileset can: its ceiling
        // becomes what is left) — released when the last model's turn is done
        let releaseTiles!: () => void;
        const tilesTurn = new Promise<void>((r) => { releaseTiles = r; });
        const later: SceneItem[] = [];      // contours and labels: after the meshes, around them
        const used = new Set<string>();
        const usedSplats = new Set<string>();
        for (const item of items) {
          const key = `${item.kind}:${item.id}`;
          // MICRO-PX7 · a Gaussian splat RM: one layer per file, kept across
          // rebuilds (as a tileset); its pose and frame on its group, as a mesh's
          if (item.kind === "rm" && item.splat && item.state === "resident" && item.url) {
            const sUrl = item.url;
            const kind = item.splat;
            usedSplats.add(sUrl);
            drawn.set(key, { item, as: "pending", url: sUrl });
            pending.push((async () => {
              let x = splatLayers.get(sUrl);
              if (!x) {
                try {
                  S = S ?? await splatEngine();
                } catch (e) {
                  if (gen !== generation || disposed) return;
                  drawn.set(key, { item: failed(item, "missing"), as: "label" }); later.push(failed(item, "missing"));
                  opts.onLoadOutcome?.(key, item.label, sUrl, { type: "error", message: `splat engine: ${String((e as Error)?.message ?? e)}` });
                  return;
                }
                if (gen !== generation || disposed) return;
                draw.toPage("Gaussian splats");
            splatRendererFor(S, scene, renderer);
                x = splatLayers.get(sUrl);
                if (!x) {
                  const layer = await createSplatLayer(E, S, sUrl, kind, camera, renderer,
                    { memoryMB: opts.tilesMemoryMB, fetchHeader: (u) => readPlyHeader(u) });
                  x = splatLayers.get(sUrl) ?? { layer, itemId: item.id };
                  if (x.layer !== layer) layer.dispose();
                  splatLayers.set(sUrl, x);
                }
              }
              x.itemId = item.id;
              const layer = x.layer;
              if (gen !== generation || disposed) return;
              if (layer.error()) {
                drawn.set(key, { item: failed(item, "missing"), as: "label" }); later.push(failed(item, "missing"));
                opts.onLoadOutcome?.(key, item.label, sUrl, { type: "error", message: layer.error() });
                return;
              }
              const obj = layer.object;
              obj.traverse((o: any) => { o.userData.rmId = item.id; });
              if (item.pose) setPose(obj, item.pose);
              obj.visible = altVisible(item);
              roots.set(key, obj);
              placeIn(obj, item);
              // the first data on screen (8 s at most: a big stream labels later)
              await Promise.race([layer.ready, new Promise((r) => setTimeout(r, 8000))]);
              if (gen !== generation || disposed) return;
              if (layer.error()) {
                obj.removeFromParent();
                drawn.set(key, { item: failed(item, "missing"), as: "label" }); later.push(failed(item, "missing"));
                opts.onLoadOutcome?.(key, item.label, sUrl, { type: "error", message: layer.error() });
                return;
              }
              opts.onLoadOutcome?.(key, item.label, sUrl, null);
              const bb = layer.bounds();
              if (bb) addLabel(item.label, new THREE.Vector3((bb.min.x + bb.max.x) / 2, bb.max.y, (bb.min.z + bb.max.z) / 2), `rm k-rm${selCls(item)}`, item.id);
              if (item.frameOnArrival) api.frameKeys?.([key]);
              drawn.set(key, { item, as: "splat", url: sUrl });
            })());
            continue;
          }
          // MICRO-3DTILES · a tileset (the item's own, or the one chosen over
          // a glb past the threshold)
          // MICRO-D-GIS-DOCUMENTI p.9 · a zip of a tileset (TempluMare's master,
          // «Cesium 3D Tiles tileset», ../RB/cesium/TempluMare.zip) is never
          // a mesh to load: its tileset is drawn, never gated
          const zipOfTiles = !!item.tileset && /\.zip(\?|#|$)/i.test(item.url ?? "");
          const tsUrl = item.state === "resident" && item.url
            ? (isTilesetUrl(item.url) || item.tiles ? item.url : (useTileset.has(key) || zipOfTiles) && item.tileset ? item.tileset : null) : null;
          // MICRO-TILESET-CONTENITORE p.3 · a container's tileset released while
          // the members are drawn: not built again until the distance asks for it
          if (tsUrl && item.alt && altReleased.has(item.alt.group) && !layers.has(tsUrl)) {
            drawn.set(key, { item, as: "released", url: tsUrl });
            continue;
          }
          if (tsUrl) {
            // MICRO-MEMORIA-SESSIONE p.1 · a tileset adapts: its ceiling is the
            // tiles' (Preferences) or what the models left of the scene's, the
            // smaller; under 64 MB left it is gated like a model (a 64 MB weight)
            const tilesMb = Math.max(64, opts.tilesMemoryMB ?? 512);
            const fresh = !layers.has(tsUrl);
            used.add(tsUrl);
            drawn.set(key, { item, as: "pending", url: tsUrl });
            const el = stripOf(item);
            pending.push(tilesTurn.then<Live | null | "held">(() => {
              // MICRO-PL09 p.0 · a generation gone (the document closed meanwhile) opens no layer
              if (gen !== generation || disposed) return "held";
              let tsMb = tilesMb;
              if (opts.memory && fresh && gen === generation && !disposed) {
                const m = opts.memory();
                tsMb = Math.min(tilesMb, roomFor(memUsed, 0, m.ceilingMb, m.availableMb).room);
                // MICRO-D-GIS-DOCUMENTI p.9 · a tileset arrives in pieces: never
                // held at the gate («Carica comunque» on «TempluMare (Cesium 3D
                // Tiles tileset)»); with little room it starts at 64 MB and adapts
                tsMb = Math.max(64, tsMb);
                if (!memForced.has(tsUrl)) memUsed += tsMb;
              }
              return ensureLayer(tsUrl, item.id, tsUrl === item.url && item.tiles === "3tz", item.alt ? "auto" : item.tilesStart?.mode,
                tsUrl === item.url ? item.tilesSource : undefined, tsUrl === item.url ? item.tilesRelocate : undefined, tsMb,
                item.tilesStart?.errorScale, item.tilesStart?.errorChoice);
            }).then(async (live) => {
              if (live === "held") return;
              if (gen !== generation || disposed) {
                // …and a layer that came for it, when nobody draws it now, leaves at once
                if (live && !usedTiles.has(tsUrl)) for (const [u, l] of layers) if (l === live) dropLayer(u, l);
                return;
              }
              if (!live) { drawn.set(key, { item: { ...item, state: "missing" }, as: "label" }); later.push({ ...item, state: "missing" }); return; }
              live.layer.object.userData.tiles = true;
              live.layer.object.traverse((o: any) => { o.userData.rmId = item.id; });
              // MICRO-TILESET-CONTENITORE p.2 · the layer is kept across rebuilds:
              // the `visible` the automatic mode left on it is set again here
              // (it stayed false choosing «Tileset» from «Automatico»: the scene empty)
              live.layer.object.visible = altVisible(item);
              content.add(live.layer.object);
              // the tileset's pose is its tileset.json's (root.transform): the
              // data's transform is not applied over it, and G / R / S leave it
              roots.set(key, live.layer.object);
              el.appendChild(live.bar.el);
              live.bar.refresh();
              // MICRO-TILE-METASHAPE · a tile that does not load is said, once per tileset
              // (the bar turns red, but its reason stayed in the renderer)
              if (!tileErrWatched.has(live.layer)) {
                tileErrWatched.add(live.layer);
                const l = live.layer;
                let said = false;
                const off = l.onChange(() => {
                  const s = l.status();
                  if (said || !s.tileError) return;
                  said = true;
                  queueMicrotask(off);
                  opts.onTileError?.(key, item.label, tsUrl, { ...s.tileError, count: s.missing.length });
                });
              }
              // MICRO-TIL08 (T9) · a tileset that loads nothing now — a container's,
              // hidden behind its members drawn and not warming — has no root to
              // wait for: the tick never updates it, and its `ready` held the
              // whole scene «in arrivo» for the 8 s of the timeout (measured on
              // Templu Mare: rmgroup_Survey2015 born again on the way back to
              // 2015, every label of a missing file 8.0 s late). Its label and
              // its outcome come with its root, if the distance ever asks for it
              const idle = !live.layer.rootReady() && !live.layer.object.visible && !altWarming.has(live);
              if (!idle) await live.ready;
              if (gen !== generation || disposed) return;
              if (idle && !live.layer.rootReady()) {
                const l = live.layer, g0 = gen;
                const off = l.onChange(() => {
                  if (!l.rootReady()) return;
                  queueMicrotask(off);
                  if (g0 !== generation || disposed) return;
                  opts.onLoadOutcome?.(key, item.label, tsUrl, null);
                  const b = l.bounds();
                  if (b) addLabel(item.label, new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y, (b.min.z + b.max.z) / 2), `rm k-rm${selCls(item)}`, item.id);
                });
                drawn.set(key, { item, as: "tiles", url: tsUrl });
                return;
              }
              // MICRO-WINDOWS-MODELLI p.1 · a tileset whose root did not come says so
              const tst = live.layer.status();
              // (the renderer does not always say it: a refused tileset.json left
              // `failed` empty and the root never ready, measured on a 403)
              if (!live.layer.rootReady()) {
                const range = live.layer.asking().join(", ") || null;
                opts.onLoadOutcome?.(key, item.label, tsUrl, { type: "error", message: `tileset: ${tst.failed ?? "no root"}`, ...(range ? { range } : {}) });
                if (!rootWatched.has(live.layer)) {
                  rootWatched.add(live.layer);
                  const l = live.layer;
                  l.onChange(() => { if (l.rootReady()) opts.onLoadOutcome?.(key, item.label, tsUrl, null); });
                }
              } else opts.onLoadOutcome?.(key, item.label, tsUrl, null);
              if (item.frameOnArrival && !framedOnArrival.has(live.layer)) {
                // a root later than the 8 s of `ready` is framed when it comes
                const l = live.layer;
                framedOnArrival.add(l);
                const go = () => { if (!disposed) api.frameKeys?.([`rm:${item.id}`]); };
                if (l.rootReady()) go();
                else { const off = l.onChange(() => { if (l.rootReady()) { queueMicrotask(off); go(); } }); }
              }
              const bb = live.layer.bounds();
              if (bb) addLabel(item.label, new THREE.Vector3((bb.min.x + bb.max.x) / 2, bb.max.y, (bb.min.z + bb.max.z) / 2), `rm k-rm${selCls(item)}`, item.id);
              drawn.set(key, { item, as: "tiles", url: tsUrl });
            }));
            continue;
          }
          if (item.state === "resident" && item.kind === "rm" && item.flow?.length) {
            // MICRO-SPAZIO-3D-3 p.10 · a flow of LOD: the version drawn before
            // (a rebuild keeps it), else the lightest
            drawn.set(key, { item, as: "pending" });
            pending.push(memInTurn(async (memWait, memPass) => {
              const prev = flowState.get(key)?.current;
              const v = item.flow!.find((x) => x.id === prev) ?? item.flow!.find((x) => x.id === item.flowStart) ?? item.flow![item.flow!.length - 1];
              // MICRO-MEMORIA-SESSIONE p.1 · the flow starts from its lightest: if even that has no room, asked
              await memWait();
              const held = gen === generation && memGate(key, item, v.url, { bytes: v.bytes ?? null }, null, later);
              memPass();
              if (held || gen !== generation || disposed) return;
              const got = await loadV(v);
              if (gen !== generation || disposed) return;
              opts.onLoadOutcome?.(key, item.label, realUrl(v.url, v.obj), "fail" in got ? got.err ?? null : null);
              if ("fail" in got) {
                drawn.set(key, { item: failed(item, got.fail), as: "label" });
                later.push(failed(item, got.fail));
                return;
              }
              if (item.kind === "rm") smoothRoot(got.root);   // MICRO-PT28 H
              const obj = got.root.clone(true);
              if (item.pose) setPose(obj, item.pose);
              roots.set(key, obj);
              obj.visible = altVisible(item);
              tag(obj, item);
              placeIn(obj, item);
              if (selOutline(item)) content.add(selBox(obj, item));
              addLabel(item.label, topOf(obj), `rm k-rm${selCls(item)}`, item.id);
              drawn.set(key, { item, as: "mesh", url: v.url });
              flowState.set(key, { item, current: v.id, gen });
              flowBytes.set(v.url, v.bytes ?? 0);
              // MICRO-PROVA-DEV48 p.3 · the label says it from the first drawing («auto · derivata lod4»)
              opts.onVersionDrawn?.(item.id, v.id);
            }));
            continue;
          }
          if (item.state === "resident" && item.url && item.kind === "rm") {
            // a LOD set: the lightest level, or the one chosen; and the threshold
            const base = item.url;
            // MICRO-PROVA-DEV47 p.3a · an OBJ version is one level of the graph's,
            // not a set of «_LODn» siblings to probe (OB_PODIO_LOD2.obj is named so)
            const isSet = !item.obj && lodLevelOf(base) != null;
            if (isSet && !lodSets.has(base)) lodSets.set(base, probeLods(base));
            const el = isSet || opts.limit ? stripOf(item) : null;
            drawn.set(key, { item, as: "pending" });
            pending.push(memInTurn(async (memWait, memPass) => {
              const set = isSet ? await lodSets.get(base)! : [];
              const lvl = lodChoice.get(key) ?? set[set.length - 1]?.level;
              const chosen = set.find((x) => x.level === lvl);
              const u = chosen?.url ?? base;
              if (gen !== generation || disposed) return;
              if (set.length && el) {
                const sel = document.createElement("select");
                sel.className = "lod-pick";
                for (const v of set) {
                  const o = document.createElement("option");
                  o.value = String(v.level);
                  o.textContent = `LOD ${v.level}${v.bytes != null ? ` · ${formatBytes(v.bytes)}` : ""}`;
                  o.selected = v.level === lvl;
                  sel.appendChild(o);
                }
                sel.addEventListener("change", () => { lodChoice.set(key, Number(sel.value)); rebuild?.(); });
                const note = document.createElement("span");
                note.className = "lod-note";
                note.textContent = opts.texts.lodNote(set.length);
                el.append(sel, note);
              }
              // the threshold: what the graph knows, else a HEAD
              const lim = opts.limit;
              // MICRO-MEMORIA-SESSIONE p.1 · the size the guard weighs too (the graph's, else the HEAD's)
              let sized: number | null = (u === base ? item.bytes : null) ?? chosen?.bytes ?? null;
              if (lim && !forced.has(u) && !isTilesetUrl(u)) {
                const bytes = sized ?? (item.obj ? null : await headBytes(u));
                sized = bytes ?? null;
                const pts = u === base ? item.points ?? null : null;
                if (gen !== generation || disposed) return;
                if ((bytes != null && bytes > lim.bytes) || (pts != null && pts > lim.points)) {
                  drawn.set(key, { item, as: "gated", url: u });
                  later.push({ ...item, state: "missing", label: opts.texts.overLimit(item.label, formatBytes(bytes ?? 0), formatBytes(lim.bytes)) });
                  if (el) {
                    const overPts = !(bytes != null && bytes > lim.bytes) && pts != null;
                    toGates(el, overPts
                      ? opts.texts.gateWhy?.("points", String(pts), String(lim.points)) ?? `${pts} > ${lim.points} points`
                      : opts.texts.gateWhy?.("bytes", formatBytes(bytes ?? 0), formatBytes(lim.bytes)) ?? `${formatBytes(bytes ?? 0)} > ${formatBytes(lim.bytes)}`);
                    if (item.tileset) {
                      const b = document.createElement("button");
                      b.type = "button"; b.className = "scn-tg"; b.dataset.gate = "tileset";
                      b.textContent = opts.texts.openTileset;
                      b.addEventListener("click", () => { useTileset.add(key); rebuild?.(); });
                      el.appendChild(b);
                    }
                    const g = document.createElement("button");
                    g.type = "button"; g.className = "scn-tg"; g.dataset.gate = "load";
                    g.textContent = opts.texts.loadAnyway;
                    g.addEventListener("click", () => { forced.add(u); rebuild?.(); });
                    el.appendChild(g);
                  }
                  return;
                }
              }
              // MICRO-MEMORIA-SESSIONE p.1 · the guard of memory, the last door before the fetch
              const own = u === base;
              if (opts.memory && sized == null && !item.obj && !(own && item.tris)) {
                sized = await headBytes(u);
                if (gen !== generation || disposed) return;
              }
              await memWait();
              const held = gen === generation && !disposed && memGate(key, item, u, { bytes: sized, tris: own ? item.tris : null,
                points: own ? item.points : null, textureSide: own ? item.textureSide : null }, el, later);
              memPass();
              if (held || gen !== generation || disposed) return;
              if (el && !el.querySelector("select")) el.remove();
              const got = await (item.obj ? loadObj(u, item.obj.modifier) : load(u));
              if (gen !== generation || disposed) return;
              if ("fail" in got) {
                drawn.set(key, { item: failed(item, got.fail), as: "label" });
                later.push(failed(item, got.fail));
                if (item.resourceId) opts.onNotFound?.(item.resourceId, got.fail, got.unanswered);
                opts.onLoadOutcome?.(key, item.label, realUrl(u, item.obj), got.err ?? null);
                return;
              }
              opts.onLoadOutcome?.(key, item.label, realUrl(u, item.obj), null);
              if (item.kind === "rm") smoothRoot(got.root);   // MICRO-PT28 H
              const obj = got.root.clone(true);
              // MICRO-SPAZIO-3D-2 · the model's transform, over the glb as it is
              if (item.pose) setPose(obj, item.pose);
              roots.set(key, obj);
              obj.visible = altVisible(item);
              tag(obj, item);
              placeIn(obj, item);
              if (selOutline(item)) content.add(selBox(obj, item));
              addLabel(item.label, topOf(obj), `rm k-rm${selCls(item)}`, item.id);
              drawn.set(key, { item, as: "mesh", url: u });
              // MICRO-SPAZIO-3D-3 p.10 · the version drawn is known now: the Outliner's dot follows
              opts.onVersionDrawn?.(item.id, "");
            }));
            continue;
          }
          if (item.state === "resident" && item.url) {
            drawn.set(`${item.kind}:${item.id}`, { item, as: "pending" });
            pending.push((item.obj ? loadObj(item.url, item.obj.modifier) : load(item.url)).then((got) => {
              if (gen !== generation || disposed) return;
              if ("fail" in got) {
                drawn.set(`${item.kind}:${item.id}`, { item: failed(item, got.fail), as: "label" });
                later.push(failed(item, got.fail));
                if (item.resourceId) opts.onNotFound?.(item.resourceId, got.fail, got.unanswered);
                opts.onLoadOutcome?.(`${item.kind}:${item.id}`, item.label, realUrl(item.url!, item.obj), got.err ?? null);
                return;
              }
              opts.onLoadOutcome?.(`${item.kind}:${item.id}`, item.label, realUrl(item.url!, item.obj), null);
              if (item.kind === "rm") smoothRoot(got.root);   // MICRO-PT28 H
              const obj = got.root.clone(true);
              if (item.pose) setPose(obj, item.pose);
              roots.set(`${item.kind}:${item.id}`, obj);
              if (item.kind === "proxy") {
                obj.traverse((o: any) => { if (o.isMesh) o.material = translucent(item); });
                obj.traverse((o: any) => { if (o.isMesh) o.add(outline(o.geometry, item)); });
              }
              tag(obj, item);
              placeIn(obj, item);
              if (item.kind !== "proxy" && selOutline(item)) content.add(selBox(obj, item));
              for (const part of item.kind === "proxy" ? item.parts ?? [] : []) {
                pending.push(load(part.url).then((pg) => {
                  if (gen !== generation || disposed || "fail" in pg) return;
                  const po = pg.root.clone(true);
                  if (part.pose) setPose(po, part.pose);
                  po.traverse((o: any) => { if (o.isMesh) { o.material = translucent(item); o.add(outline(o.geometry, item)); } });
                  tag(po, item);
                  content.add(po);
                }));
              }
              if (item.kind === "proxy") unitCentres.set(item.id, centreOf(obj));
              addLabel(item.label, topOf(obj), `${item.kind === "proxy" ? "u k-proxy" : "rm k-rm"}${selCls(item)}`, item.id, item.decor);
              drawn.set(`${item.kind}:${item.id}`, { item, as: "mesh", url: item.url });
            }));
          } else if (item.state === "json") {
            const group = new THREE.Group();
            for (const flat of item.convexshapes ?? []) {
              const pts = [];
              for (let i = 0; i + 2 < flat.length; i += 3) pts.push(new THREE.Vector3(flat[i], flat[i + 1], flat[i + 2]));
              if (pts.length < 4) continue;
              const g = new ConvexGeometry(pts);
              // MICRO-UX6 · an RMDoc's sheet is a page, not a proxy: nearly opaque, both sides
              const sheet = item.kind === "rm"
                ? new THREE.MeshLambertMaterial({ color: new THREE.Color().setRGB(...(item.rgb ?? [0.93, 0.86, 0.62]), THREE.LinearSRGBColorSpace),
                    transparent: true, opacity: 0.92, side: THREE.DoubleSide })
                : translucent(item);
              const m = new THREE.Mesh(g, sheet);
              m.add(outline(g, item));
              group.add(m);
            }
            for (const [x, y, z, r] of item.spheres ?? []) {
              const g = new THREE.SphereGeometry(r, 24, 16);
              const m = new THREE.Mesh(g, translucent(item));
              m.position.set(x, y, z);
              group.add(m);
            }
            if (!group.children.length) continue;
            if (item.pose) setPose(group, item.pose);
            roots.set(`${item.kind}:${item.id}`, group);
            tag(group, item);
            content.add(group);
            // MICRO-UX6 · an RMDoc's sheet is drawn here too (a model, not a unit)
            if (item.kind === "proxy") unitCentres.set(item.id, centreOf(group));
            else if (selOutline(item)) content.add(selBox(group, item));
            addLabel(item.label, topOf(group), `${item.kind === "proxy" ? "u k-proxy" : "rm k-rm"}${selCls(item)}`, item.id, item.decor);
            drawn.set(`${item.kind}:${item.id}`, { item, as: "mesh" });
          } else later.push(item);
        }
        // MICRO-TIL06 (T5) · not used now: resting, not destroyed (a closed or another document: gone)
        for (const [u, l] of layers) if (!used.has(u) && !resting.has(u)) restLayer(u, l);
        // MICRO-PX7 · a splat no item draws any more leaves the memory
        for (const [u, x] of splatLayers) if (!usedSplats.has(u)) { x.layer.dispose(); splatLayers.delete(u); }
        usedTiles = used;
        sceneCeiling();
        if (releaseNext) { releaseNext = false; trimResting(true); forgetUnused(); }
        else trimResting();
        // every model has its turn queued: the tilesets go when the last one is decided
        void memTurn.then(() => releaseTiles());
        // MICRO-TIL08 (T9) · a model with no file to draw is said AT ONCE, not
        // after every model and tileset of the epoch has come (its label waited
        // for them all: 1 s on Templu Mare's 2015, 8 s behind a tileset's root
        // timeout); it stands over the scene as it was and moves over the scene
        // drawn when the last one has come
        const early = new Map<string, { p: any }>();
        {
          const b0 = wasAt ?? extent();
          let k0 = 0;
          for (const item of later) {
            const key = `${item.kind}:${item.id}`;
            if (item.state === "reference") { k0++; continue; }
            if (drawn.get(key)?.as === "gated") continue;
            const at = b0.getCenter(new THREE.Vector3());
            at.y = b0.max.y + 0.2 + 0.25 * k0++;
            const refused = item.state === "refused";
            early.set(key, addLabel(refused ? opts.texts.refused(item.label) : opts.texts.missing(item.label, item.resourceId), at,
              `${refused ? "miss refused" : "miss"} k-${item.kind}`, item.id));
            drawn.set(key, { item, as: "label" });
          }
        }
        void Promise.all(pending).then(() => {
          if (gen !== generation || disposed) return;
          const b = extent();
          let k = 0;
          for (const item of later) {
            const key = `${item.kind}:${item.id}`;
            if (item.state === "reference") {
              // a place, not a shape: the room of what is drawn, a little larger
              const box = b.clone().expandByScalar(0.08 + 0.04 * k++);
              const s = box.getSize(new THREE.Vector3());
              const g = new THREE.BoxGeometry(s.x, s.y, s.z);
              const c = new THREE.LineSegments(new THREE.EdgesGeometry(g),
                new THREE.LineDashedMaterial({ color: new THREE.Color(item.edge ?? "#8a5a00"), dashSize: 0.12, gapSize: 0.08 }));
              c.computeLineDistances();
              c.position.copy(box.getCenter(new THREE.Vector3()));
              c.userData.contour = true;
              tag(c, item);
              content.add(c);
              // at the right-hand top corner: the summary sits top-left
              addLabel(opts.texts.referenceOnly(item.label, item.resourceId),
                new THREE.Vector3(box.max.x, box.max.y + 0.15 * k, box.max.z), `ref k-${item.kind}`, item.id);
              drawn.set(key, { item, as: "contour" });
            } else {
              const at = b.getCenter(new THREE.Vector3());
              at.y = b.max.y + 0.2 + 0.25 * k++;
              // (said at once: it moves over the scene drawn)
              const said = early.get(key);
              if (said) { said.p.copy(at); continue; }
              // MICRO-3DTILES · held back by the threshold: its label says so
              const gated = drawn.get(key)?.as === "gated";
              const refused = item.state === "refused";
              addLabel(gated ? item.label : refused ? opts.texts.refused(item.label) : opts.texts.missing(item.label, item.resourceId), at,
                `${gated ? "miss gated" : refused ? "miss refused" : "miss"} k-${item.kind}`, item.id);
              if (!gated) drawn.set(key, { item, as: "label" });
            }
          }
          if (!framed && content.children.length) { framed = true; frameIt?.(); }
          buildDecor();
          if (!cursorSet && content.children.length) {
            // the cursor is born on the surface in the middle of the view (where
            // a shape made at once can be seen), else at the base of what is drawn
            const bb = extent();
            const c = bb.getCenter(new THREE.Vector3());
            camera.updateMatrixWorld();
            ray.setFromCamera(new THREE.Vector2(0, 0), camera);
            const hh = ray.intersectObjects(pickables, false)[0];
            cursorAt = hh ? arr(hh.point) : [c.x, bb.min.y, c.z];
          }
          host.dataset.ready = "1";
          host.dataset.items = String(drawn.size);
        });
      };

      let labelsShown = 0, labelsHidden = 0;
      (probe as Record<string, unknown>).__spaceLabels = () => ({ shown: labelsShown, hidden: labelsHidden,
        texts: [...labels.querySelectorAll<HTMLElement>(".scn-label")].filter((e) => e.style.display !== "none").map((e) => e.textContent) });
      // MICRO-GIZMO-ASSI · the sketches' labels (their name, over their box),
      // an overlay of their own; kept across rebuilds, as the sketches
      const sketchLabels = new Map<string, { el: HTMLElement; p: any }>();
      // ── MICRO-SP6 p.2 · «Hide when far» ──────────────────────────────────
      // the world boxes of the drawn objects (models and proxies; a tileset or
      // a splat is a territory, never a decorator's object [scelta SP6]),
      // weighed again once a second — not at every frame
      let farBoxes = new Map<string, any>();
      let farBoxesAt = -1e9;
      // read at every placement (an object lookup): a switch of the panel is seen at the next frame
      const farOn = (): boolean => !!opts.hideFar?.();
      const farBoxesNow = (): Map<string, any> => {
        const n = performance.now();
        if (n - farBoxesAt < 1000) return farBoxes;
        farBoxesAt = n;
        const out = new Map<string, any>();
        for (const [k, o] of roots) {
          if (!(k.startsWith("rm:") || k.startsWith("proxy:"))) continue;
          const it = drawn.get(k)?.item;
          if (it?.tiles || it?.splat || !o.visible) continue;
          o.updateMatrixWorld(true);
          const b = new THREE.Box3().setFromObject(o);
          if (!b.isEmpty()) out.set(k, b);
        }
        farBoxes = out;
        return out;
      };
      /** the share of the Space's diagonal a world box fills on the screen
       *  (1e9: the camera inside it, or the box crossing behind it) */
      const shareOfBox = (bb: any, W: number, H: number): number => {
        if (bb.containsPoint(camera.position)) return 1e9;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        const p = new THREE.Vector3();
        for (const cx of [bb.min.x, bb.max.x]) for (const cy of [bb.min.y, bb.max.y]) for (const cz of [bb.min.z, bb.max.z]) {
          p.set(cx, cy, cz).project(camera);
          if (p.z > 1 || p.z < -1) return 1e9;
          const x = (p.x + 1) / 2 * W, y = (1 - p.y) / 2 * H;
          x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
        }
        return Math.hypot(x1 - x0, y1 - y0) / Math.max(1, Math.hypot(W, H));
      };
      /** a mark's object: the smallest drawn model or proxy whose box holds
       *  its first point (a little larger); none → the whole content, so a
       *  mark alone in the void goes only when everything is far [scelta SP6] */
      const farMarkObj = new Map<string, { sig: string; at: number; box: any }>();
      const markBox = (m: SceneMark): any => {
        const v = m.vertices[0];
        const sig = `${v[0]},${v[1]},${v[2]}`;
        farBoxesNow();
        const kept = farMarkObj.get(m.id);
        if (kept && kept.sig === sig && kept.at === farBoxesAt) return kept.box;
        const pt = new THREE.Vector3(v[0], v[1], v[2]);
        let best: any = null, bestVol = Infinity;
        for (const b of farBoxesNow().values()) {
          const sz = b.getSize(new THREE.Vector3());
          const pad = Math.max(0.25, 0.02 * Math.max(sz.x, sz.y, sz.z));
          if (!b.clone().expandByScalar(pad).containsPoint(pt)) continue;
          const vol = Math.max(sz.x, 1e-3) * Math.max(sz.y, 1e-3) * Math.max(sz.z, 1e-3);
          if (vol < bestVol) { bestVol = vol; best = b; }
        }
        const box = best ?? extent();
        farMarkObj.set(m.id, { sig, at: farBoxesAt, box });
        return box;
      };
      /** what the probe reads: per decorator its share and opacity */
      const farSeen = new Map<string, { share: number; alpha: number }>();
      (probe as Record<string, unknown>).__spaceFar = () => ({ on: farOn(), show: FAR_SHOW, gone: FAR_GONE,
        items: Object.fromEntries([...farSeen].map(([k, v]) => [k, { share: Math.round(v.share * 1000) / 1000, alpha: v.alpha }])) });
      const sketchAnchors = (): Array<{ el: HTMLElement; p: any }> => {
        const on = ov("s3_labels_sketch") && sketchGroup.visible;
        const names = on ? new Map(listSketches().map((s: Sketch) => [s.id, s.name])) : new Map<string, string>();
        for (const [id, a] of sketchLabels) if (!names.has(id) || !sketchMeshes.get(id)?.visible) { a.el.remove(); sketchLabels.delete(id); }
        if (!on) return [];
        for (const [id, name] of names) {
          const m = sketchMeshes.get(id);
          if (!m?.visible) continue;
          let a = sketchLabels.get(id);
          if (!a) {
            const el = document.createElement("span");
            el.className = "v3d-label scn-label sk k-sketch";
            el.dataset.id = id;
            const more = document.createElement("span");
            more.className = "scn-more";
            el.append(document.createTextNode(name), more);
            labels.appendChild(el);
            a = { el, p: new THREE.Vector3() };
            sketchLabels.set(id, a);
          } else if (a.el.firstChild && a.el.firstChild.textContent !== name) a.el.firstChild.textContent = name;
          if (a.el.parentNode !== labels) labels.appendChild(a.el);   // a rebuild empties the layer
          const bb = new THREE.Box3().setFromObject(m);
          if (!bb.isEmpty()) a.p.set((bb.min.x + bb.max.x) / 2, bb.max.y, (bb.min.z + bb.max.z) / 2);
          const sel = sketchSet.has(id) || id === sketchSel;
          a.el.classList.toggle("sel", sel);
          a.el.classList.toggle("act", id === sketchSel);
        }
        return [...sketchLabels.values()];
      };
      const place = () => {
        const W = renderer.domElement.clientWidth || w, H = renderer.domElement.clientHeight || h;
        // MICRO-GIZMO-ASSI · three switches: the models' labels, the proxies', the sketches'
        const kinds = { rm: ov("s3_labels_rm"), proxy: ov("s3_labels_proxy") };
        const skA = sketchAnchors();
        const anyLabel = kinds.rm || kinds.proxy || skA.length > 0;
        labels.style.display = anyLabel ? "" : "none";
        if (anyLabel) {
          const DEC: Array<[string, OverlayKey]> = [["rights", "s3_dec_rights"], ["pd", "s3_dec_pd"], ["warning", "s3_dec_warning"], ["epoch", "s3_dec_epoch"]];
          for (const [k, o] of DEC) labels.classList.toggle(`no-dec-${k}`, !ov(o));
          // MICRO-SPAZIO-3D-3 p.14 · labels that would cover each other: the
          // nearest (the selected first) is shown, with «+N» for the others
          // under it; the others come back as the view gets nearer
          const vis: Array<{ a: typeof anchors[number]; x: number; y: number; z: number; w: number; h: number; pri: number }> = [];
          const far = farOn();
          for (const a of [...anchors, ...skA]) {
            const kd = a.el.classList.contains("k-proxy") ? "proxy" : a.el.classList.contains("k-sketch") ? "sketch" : "rm";
            if (kd !== "sketch" && !kinds[kd]) { a.el.style.display = "none"; continue; }
            const v = a.p.clone().project(camera);
            if (!(v.z < 1)) { a.el.style.display = "none"; continue; }
            // MICRO-SP6 p.2 · a label of a proxy or a model whose object is small on
            // the screen fades out (the selected one stays; a label with no
            // object drawn — a file missing — says something, and stays)
            if (kd !== "sketch") {
              const fk = `${kd}:${a.el.dataset.id ?? ""}`;
              const bb = far && !a.el.classList.contains("sel") ? farBoxesNow().get(fk) : null;
              const alpha = bb ? farAlpha(shareOfBox(bb, W, H)) : 1;
              if (bb) farSeen.set(`label:${fk}`, { share: shareOfBox(bb, W, H), alpha });
              else farSeen.delete(`label:${fk}`);
              const op = alpha < 1 ? String(alpha) : "";
              if (a.el.style.opacity !== op) a.el.style.opacity = op;
              if (alpha <= 0) { a.el.style.display = "none"; continue; }
            }
            const x = ((v.x + 1) / 2) * W, y = ((1 - v.y) / 2) * H;
            a.el.style.left = `${x}px`;
            a.el.style.top = `${y}px`;
            if (!a.el.dataset.w) { a.el.style.display = ""; a.el.dataset.w = String(a.el.offsetWidth || 40); a.el.dataset.h = String(a.el.offsetHeight || 16); }
            vis.push({ a, x, y, z: v.z, w: Number(a.el.dataset.w), h: Number(a.el.dataset.h), pri: a.el.classList.contains("sel") ? 0 : 1 });
          }
          vis.sort((p1, p2) => p1.pri - p2.pri || p1.z - p2.z);
          const shown: Array<{ x0: number; y0: number; x1: number; y1: number; more: number; el: HTMLElement }> = [];
          for (const q of vis) {
            // the label sits centred above its point (translate(-50%, -140%))
            const r = { x0: q.x - q.w / 2, y0: q.y - 1.4 * q.h, x1: q.x + q.w / 2, y1: q.y - 0.4 * q.h };
            const hit = shown.find((s) => r.x0 < s.x1 && r.x1 > s.x0 && r.y0 < s.y1 && r.y1 > s.y0);
            if (hit && q.pri > 0) { hit.more++; q.a.el.style.display = "none"; continue; }
            q.a.el.style.display = "";
            shown.push({ ...r, more: 0, el: q.a.el });
          }
          for (const s of shown) {
            const m = s.el.querySelector<HTMLElement>(".scn-more");
            const txt = s.more ? `+${s.more}` : "";
            if (m && m.textContent !== txt) m.textContent = txt;
          }
          labelsShown = shown.length;
          labelsHidden = vis.length - shown.length;
        }
        // the 3D cursor: a screen element where its point falls
        const cv = v3(cursorAt).project(camera);
        const showCursor = ov("s3_cursor") && cv.z < 1 && Math.abs(cv.x) <= 1.05 && Math.abs(cv.y) <= 1.05;
        cursorEl.style.display = showCursor ? "" : "none";
        if (showCursor) {
          cursorEl.style.left = `${((cv.x + 1) / 2) * W}px`;
          cursorEl.style.top = `${((1 - cv.y) / 2) * H}px`;
        }
      };
      probe.__spaceScreenOf = (id: string) => {
        const c = unitCentres.get(id);
        if (!c) return null;
        return toScreen(c);
      };
      // MICRO-P-GEOREF-PER-GRAFO · where an object stands in the scene (three's
      // axes, its world box: a model in its own system, under its frame's parent)
      probe.__spaceWorldBox = (k: string) => {
        const o = roots.get(k);
        if (!o) return null;
        o.updateMatrixWorld(true);
        const b = new THREE.Box3().setFromObject(o);
        return b.isEmpty() ? null : [...arr(b.min), ...arr(b.max)].map((q) => Math.round(q * 1000) / 1000);
      };
      probe.__spaceCamera = () => [...camera.position.toArray(), ...controls.target.toArray()].map((x: number) => Math.round(x * 1000) / 1000);
      probe.__spaceCursor = () => cursorAt.map((q) => Math.round(q * 10000) / 10000);
      /** MICRO-PROVA-DEV47 · what an object is made of in the scene: meshes, vertices, in the content or not */
      probe.__spaceMeshesOf = (id: string) => {
        let meshes = 0, verts = 0, other = 0, textured = 0;
        content.traverse((o: any) => { if (o.userData.rmId !== id && o.userData.unitId !== id) return;
          if (o.isMesh) { meshes++; verts += o.geometry?.attributes?.position?.count ?? 0;
            if ((Array.isArray(o.material) ? o.material : [o.material]).some((m: any) => m?.map)) textured++; }
          else if (o.isPoints || o.isLine) other++; });
        return { meshes, verts, other, textured };
      };
      /** MICRO-TILESET-CONTENITORE · what is DRAWN, by key: the object in the
       *  scene, visible all the way up, its visible meshes (a tileset's tiles) */
      (probe as Record<string, unknown>).__spaceDrawn = () => {
        const out: Record<string, { inScene: boolean; visible: boolean; meshes: number; tiles?: number }> = {};
        for (const [k, o] of roots) {
          let vis = true, inScene = false;
          for (let q = o; q; q = q.parent) { if (!q.visible) vis = false; if (q === content) inScene = true; }
          let meshes = 0;
          if (vis && inScene) o.traverseVisible((x: any) => { if (x.isMesh) meshes++; });
          const live = liveLayers().find((l) => l.layer.object === o);
          out[k] = { inScene, visible: vis, meshes, ...(live ? { tiles: live.layer.loadedFiles().length } : {}) };
        }
        return out;
      };
      probe.__spaceBoxOf = (id: string) => {
        const live = liveLayers().find((l) => l.itemId === id);
        let b = live ? live.layer.contentBox() : null;
        if (!live) {
          content.updateMatrixWorld(true);
          const bb = new THREE.Box3();
          // MICRO-SPAZIO-3D-2 · a proxy's too (by its unit)
          content.traverse((o: any) => { if (o.isMesh && (o.userData.rmId === id || o.userData.unitId === id)) bb.expandByObject(o); });
          b = bb.isEmpty() ? null : bb;
        }
        return b ? [...b.min.toArray(), ...b.max.toArray()].map((x: number) => Math.round(x * 1000) / 1000) : null;
      };
      const applyOverlays = () => {
        // MICRO-RIFINITURE p.6 · the models' opacity (1: as they came)
        const rmOp = val("s3_opacity_rm", 1);
        // MICRO-PL06 p.0 · the proxies' edges: shown or not, at the view's angle
        const edgesOn = ov("s3_proxy_edges");
        const angleNow = opts.edgeAngle?.() ?? null;
        content.traverse((o: any) => {
          if (o.isLineSegments && o.userData.proxyEdges) {
            o.visible = edgesOn || !!o.userData.edgeSel;
            const th = o.userData.edgeStyle;
            const want = angleNow ?? th?.featureAngleDeg;
            if (th && o.visible && want !== o.userData.edgeAngle) {
              const g = typedEdges(o.userData.edgeSrc, th, want);
              o.geometry.dispose();
              o.geometry = g;
              o.userData.edgeAngle = want;
            }
            return;
          }
          if (o.isMesh && o.userData.unitId && o.material) {
            const wire = ov("s3_proxy_wire");
            o.material.wireframe = wire;
            o.material.opacity = proxyOpacity() * (o.material.userData.typeOpacity ?? 1);
          } else if (o.isMesh && o.userData.rmId && o.material) {
            for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
              if (m.userData.ghost) continue; // MICRO-ME4 · a tile's ghost: the worker fades the tiles
              if (m.userData.baseOpacity === undefined) m.userData.baseOpacity = m.opacity ?? 1;
              if (m.userData.baseTransparent === undefined) m.userData.baseTransparent = !!m.transparent;
              const want = m.userData.baseOpacity * rmOp;
              if (m.opacity !== want) { m.opacity = want; m.transparent = m.userData.baseTransparent || rmOp < 1; m.needsUpdate = true; }
            }
          }
        });
        for (const m of sketchMeshes.values()) {
          m.material.wireframe = ov("s3_proxy_wire");
          m.material.opacity = ov("s3_proxy_wire") ? val("s3_opacity_wire", 0.9) : 0.55;
        }
        sketchGroup.visible = ov("s3_sketches");
        statsOn = ov("s3_stats");
        statsEl.classList.toggle("hidden", !statsOn);
        fpsEl.classList.toggle("hidden", !statsOn);
        if (!statsOn) { statAt = 0; statFrames = 0; }
        buildDecor();
        attachGizmo();
      };
      probe.__spaceProxyLook = () => {
        const out: Record<string, { visible: boolean; opacity: number; rgb: number[]; edges: string[]; segments: number[];
          edgesShown: boolean[]; angles: (number | null)[] }> = {};
        content.traverse((o: any) => {
          if (!o.isMesh || !o.userData.unitId || out[o.userData.unitId]) return;
          const lines = o.children.filter((c: any) => c.isLineSegments);
          out[o.userData.unitId] = { visible: o.material.visible, opacity: Math.round(o.material.opacity * 1000) / 1000,
            rgb: o.material.color.toArray().map((x: number) => Math.round(x * 1000) / 1000),
            edges: lines.map((l: any) => l.userData.typeEdges ?? "contour"),
            // MICRO-PL06 p.0 · drawn or hidden (Proxies' edges), at which angle
            edgesShown: lines.map((l: any) => l.visible), angles: lines.map((l: any) => l.userData.edgeAngle ?? null),
            segments: lines.map((l: any) => l.geometry.getAttribute("position").count / 2) };
        });
        return out;
      };
      probe.__spaceProxyOrigins = () => {
        let n = 0;
        content.traverse((o: any) => {
          if (!o.isMesh || !o.userData.unitId) return;
          o.geometry.computeBoundingBox();
          const c = o.geometry.boundingBox.getCenter(new THREE.Vector3());
          if (c.lengthSq() < 1e-12) return;
          o.geometry.translate(-c.x, -c.y, -c.z);
          for (const ch of o.children) if (ch.isLineSegments) ch.geometry.translate(-c.x, -c.y, -c.z);
          o.position.add(c);
          o.updateMatrixWorld(true);
          n++;
        });
        return n;
      };
      probe.__spaceUnitScreen = (unitId: string, down = 0) => {
        let hit: any = null;
        content.traverse((o: any) => { if (!hit && o.isMesh && o.userData.unitId === unitId) hit = o; });
        if (!hit) return null;
        hit.geometry.computeBoundingBox();
        // `down`: a fraction of the half height below the centre (away from the label)
        const bb = hit.geometry.boundingBox;
        const p = bb.getCenter(new THREE.Vector3()).setY((bb.min.y + bb.max.y) / 2 - down * (bb.max.y - bb.min.y) / 2)
          .applyMatrix4(hit.matrixWorld).project(camera);
        const r = renderer.domElement.getBoundingClientRect();
        const o = new THREE.Vector3().setFromMatrixPosition(hit.matrixWorld);
        return { x: r.left + (p.x + 1) / 2 * r.width, y: r.top + (1 - p.y) / 2 * r.height, origin: [o.x, o.y, o.z] };
      };
      probe.__spaceFootprints = (groups: string[][]) => {
        const want = new Set(groups.flat());
        const boxes = new Map<string, any>();
        content.updateMatrixWorld(true);
        content.traverseVisible((o: any) => {
          const u = o.userData?.unitId;
          if (!o.isMesh || !u || !want.has(u)) return;
          const bb = boxes.get(u) ?? new THREE.Box3();
          bb.expandByObject(o);
          boxes.set(u, bb);
        });
        const r = renderer.domElement.getBoundingClientRect();
        return groups.map((g) => {
          const bb = new THREE.Box3();
          for (const u of g) { const b = boxes.get(u); if (b) bb.union(b); }
          if (bb.isEmpty()) return null;
          if (bb.containsPoint(camera.position)) return 1e9;
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
          for (const cx of [bb.min.x, bb.max.x]) for (const cy of [bb.min.y, bb.max.y]) for (const cz of [bb.min.z, bb.max.z]) {
            const p = new THREE.Vector3(cx, cy, cz).project(camera);
            if (p.z > 1 || p.z < -1) return 1e9;
            const x = (p.x + 1) / 2 * r.width, y = (1 - p.y) / 2 * r.height;
            x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
          }
          return Math.round(Math.hypot(x1 - x0, y1 - y0) / Math.max(1, Math.hypot(r.width, r.height)) * 1000) / 1000;
        });
      };
      // MICRO-PT33 (183 p.3: la scala del grafo e quella dello Spazio si
      // seguono) · the camera brought to the distance at which `units` fill
      // `share` of the view's diagonal — the measure of `__spaceFootprints`,
      // the rule the Pattern's «from the distance» reads back. The view does
      // not turn; a flight, unless `smooth` is false. false: no proxy drawn.
      probe.__spaceFrameShare = (units: string[], share: number, smooth = true): boolean => {
        if (isOrtho || !(share > 0)) return false;
        const want = new Set(units);
        const bb = new THREE.Box3();
        content.updateMatrixWorld(true);
        content.traverseVisible((o: any) => {
          if (o.isMesh && o.userData?.unitId && want.has(o.userData.unitId)) bb.expandByObject(o);
        });
        if (bb.isEmpty()) return false;
        const r = renderer.domElement.getBoundingClientRect();
        const shareNow = (): number | null => {
          camera.updateMatrixWorld(true);
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
          for (const cx of [bb.min.x, bb.max.x]) for (const cy of [bb.min.y, bb.max.y]) for (const cz of [bb.min.z, bb.max.z]) {
            const q = new THREE.Vector3(cx, cy, cz).project(camera);
            if (q.z > 1 || q.z < -1) return null;
            const x = (q.x + 1) / 2 * r.width, y = (1 - q.y) / 2 * r.height;
            x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
          }
          return Math.hypot(x1 - x0, y1 - y0) / Math.max(1, Math.hypot(r.width, r.height));
        };
        finishAnim();
        const start = camState();
        const sphere = bb.getBoundingSphere(new THREE.Sphere());
        let rad = sphere.radius * 0.5 / share;
        let to = frameSphere(start, arr(sphere.center), rad, FOV, persp.aspect);
        // two passes: the projection of a box is not the sphere's
        for (let i = 0; i < 3; i++) {
          applyCam(to);
          const m = shareNow();
          if (m == null || Math.abs(m - share) < 0.01) break;
          rad *= m / share;
          to = frameSphere(start, arr(sphere.center), rad, FOV, persp.aspect);
        }
        applyCam(start);
        if (smooth) flyCam(to, "scale"); else applyCam(to);
        return true;
      };
      // ── MICRO-PT7 · the patterns' representation: volume, areal, point ─────
      // (E.D., 7 Dec 2026: «il tempio da lontano è un punto»). The caller says
      // which patterns, their units, their declared geometry; the scene
      // measures the share of the view each fills (as `__spaceFootprints`, the
      // scale from the distance) and chooses the form top-down
      // (`repChoose`): a pattern drawn stands for its sub-patterns. The members'
      // proxies fade as the pattern takes over (their material's opacity,
      // never their visibility: the footprints and the picking still see them).
      const repGroup = new THREE.Group();
      repGroup.name = "pattern-representation";
      repGroup.userData.helper = true;
      scene.add(repGroup);
      const repLayer = document.createElement("div");
      repLayer.className = "scn-rep-layer";
      /** the hull in plan (x, z) and the heights of a unit's proxy, world frame, weighed once a second */
      let repHulls = new Map<string, { pts: Array<[number, number]>; y0: number; y1: number }>();
      let repHullsAt = -1e9;
      const repHullsNow = (want: Set<string>): Map<string, { pts: Array<[number, number]>; y0: number; y1: number }> => {
        const n = performance.now();
        if (n - repHullsAt < 1000 && [...want].every((u) => repHulls.has(u) || repHulls.has(`?${u}`))) return repHulls;
        repHullsAt = n;
        const raw = new Map<string, { pts: Array<[number, number]>; y0: number; y1: number }>();
        content.updateMatrixWorld(true);
        const v = new THREE.Vector3();
        content.traverse((o: any) => {
          const u = o.userData?.unitId;
          if (!o.isMesh || !u || !want.has(u) || !o.visible || !o.geometry?.getAttribute) return;
          // the object visible up its parents (an epoch's proxies hidden by their group are not drawn)
          for (let q = o.parent; q; q = q.parent) if (q.visible === false) return;
          const pos = o.geometry.getAttribute("position");
          if (!pos) return;
          const e = raw.get(u) ?? { pts: [], y0: Infinity, y1: -Infinity };
          const step = Math.max(1, Math.floor(pos.count / 4000));
          for (let i = 0; i < pos.count; i += step) {
            v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
            e.pts.push([v.x, v.z]);
            if (v.y < e.y0) e.y0 = v.y;
            if (v.y > e.y1) e.y1 = v.y;
          }
          raw.set(u, e);
        });
        const out = new Map<string, { pts: Array<[number, number]>; y0: number; y1: number }>();
        for (const [u, e] of raw) out.set(u, { pts: convexHull(e.pts), y0: e.y0, y1: e.y1 });
        for (const u of want) if (!out.has(u)) out.set(`?${u}`, { pts: [], y0: 0, y1: 0 });
        repHulls = out;
        return out;
      };
      /** per pattern: the geometry it would be drawn with, and its box */
      interface RepGeo { ring: Array<[number, number]>; y0: number; y1: number; declaredRing: boolean; point: [number, number, number] | null; box: any | null; pointOnly: boolean;
        /** MICRO-PT8 · the point is DERIVED (automatic: climbing up, or s3Dgraphy's) */
        auto?: boolean }
      const repGeoOf = (p: ScenePattern, hulls: Map<string, { pts: Array<[number, number]>; y0: number; y1: number }>, ground: number): RepGeo => {
        const pts: Array<[number, number]> = [];
        let y0 = Infinity, y1 = -Infinity;
        for (const u of p.units) { const h = hulls.get(u); if (!h || !h.pts.length) continue; pts.push(...h.pts); y0 = Math.min(y0, h.y0); y1 = Math.max(y1, h.y1); }
        const derived = pts.length >= 3 ? convexHull(pts) : [];
        const d = p.declared ?? null;
        let ring = derived as Array<[number, number]>;
        let declaredRing = false;
        if (d?.ring && d.ring.length >= 3) { ring = d.ring; declaredRing = true; }
        if (!Number.isFinite(y0)) { y0 = ground; y1 = ground; }
        let point: [number, number, number] | null = null;
        if (d?.point) point = [d.point[0], d.point[1] ?? y1, d.point[2]];
        else if (ring.length) { let cx = 0, cz = 0; for (const q of ring) { cx += q[0]; cz += q[1]; } point = [cx / ring.length, y1, cz / ring.length]; }
        let box: any = null;
        if (ring.length) {
          box = new THREE.Box3();
          for (const q of ring) { box.expandByPoint(new THREE.Vector3(q[0], y0, q[1])); box.expandByPoint(new THREE.Vector3(q[0], y1, q[1])); }
        }
        return { ring, y0, y1, declaredRing, point, box, pointOnly: !box && !!point };
      };
      const repForms = new Map<string, RepForm>();
      const repSeen = new Map<string, { share: number | null; form: RepForm | null; members: number; declared: boolean }>();
      /** what is drawn now per pattern: its signature, its objects, its point element */
      const repDrawn = new Map<string, { sig: string; obj: any | null; el: HTMLElement | null }>();
      /** the proxies faded now (unit → the factor), to give them back */
      let repFaded = new Map<string, number>();
      let repSigDrawn = "";
      /** MICRO-PT8 · the clusters of near points drawn now */
      let repClusterEls: HTMLElement[] = [];
      /** MICRO-PT8 · the places computed last (the derived hull «Rendi dichiarata» writes) */
      let repGeoLast = new Map<string, RepGeo>();
      let repClusterSeen: Array<{ ids: string[]; into: string | null; x: number; y: number; label?: string }> = [];
      const repDispose = (id: string) => {
        const d = repDrawn.get(id);
        if (!d) return;
        if (d.obj) { repGroup.remove(d.obj); d.obj.traverse((o: any) => { o.geometry?.dispose?.(); o.material?.dispose?.(); }); }
        d.el?.remove();
        repDrawn.delete(id);
      };
      /** a closed outline at height y, dashed when asked (declared, or the role's inner line) */
      const repOutline = (ring: Array<[number, number]>, y: number, color: any, style: "solid" | "dashed" | "dotted", scaleIn = 1) => {
        let cx = 0, cz = 0; for (const q of ring) { cx += q[0]; cz += q[1]; } cx /= ring.length; cz /= ring.length;
        const pts = ring.map((q) => new THREE.Vector3(cx + (q[0] - cx) * scaleIn, y, cz + (q[1] - cz) * scaleIn));
        pts.push(pts[0].clone());
        const g = new THREE.BufferGeometry().setFromPoints(pts);
        const span = Math.max(1e-3, Math.hypot(...(() => { const b = new THREE.Box3().setFromPoints(pts); const sz = b.getSize(new THREE.Vector3()); return [sz.x, sz.z]; })()));
        const m = style === "solid" ? new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95, depthTest: false })
          : new THREE.LineDashedMaterial({ color, transparent: true, opacity: 0.95, depthTest: false,
            dashSize: style === "dotted" ? span / 160 : span / 40, gapSize: style === "dotted" ? span / 120 : span / 70 });
        const l = new THREE.Line(g, m);
        if (style !== "solid") l.computeLineDistances();
        l.renderOrder = 7;
        return l;
      };
      const repBuild = (p: ScenePattern, form: RepForm, geo: RepGeo): { obj: any | null; el: HTMLElement | null } => {
        const r = repRules();
        const color = new THREE.Color(p.color);
        const declared = !!p.declared && (geo.declaredRing || !!p.declared.point);
        const outer: "solid" | "dashed" = declared && r.declaredStyle === "dashed" ? "dashed" : "solid";
        if (form === "point") {
          const el = document.createElement("div");
          el.className = `scn-rep-point${p.roleLine ? ` role-${p.roleLine}` : ""}${declared ? " declared" : ""}${geo.auto ? " derived" : ""}${p.selected ? " sel" : ""}`;
          el.dataset.rep = p.id;
          // MICRO-PT10 · the status of its representation (a sign on the icon: full = declared, frame = derived)
          el.dataset.repStatus = declared ? "declared" : "derived";
          if (geo.auto) { el.dataset.repDerived = "1"; el.style.setProperty("--rep-derived-opacity", String(repPt8Rules().derived.opacity)); }
          el.style.setProperty("--rep-color", p.color);
          el.style.setProperty("--rep-size", `${r.point.size}px`);
          const ic = document.createElement("span");
          ic.className = "scn-rep-icon";
          if (opts.glyph) { try { ic.appendChild(opts.glyph(r.point.icon)); } catch { /* the circle alone */ } }
          const nm = document.createElement("span");
          nm.className = "scn-rep-name";
          // MICRO-PT28 D · the pattern of the current scale (its own name when it is of it)
          nm.textContent = p.label ?? p.name;
          if (p.labelOf && p.labelOf !== p.id) { el.dataset.repLabelOf = p.labelOf; el.title = `${p.label ?? ""} · ${p.name}`; }
          el.append(ic, nm);
          el.addEventListener("pointerdown", (e) => e.stopPropagation());
          el.addEventListener("click", (e) => { e.stopPropagation(); opts.onPatternPick?.(p.id); });
          el.addEventListener("contextmenu", (e) => { if (!opts.onPatternMenu) return; e.preventDefault(); e.stopPropagation(); opts.onPatternMenu(p.id, e.clientX, e.clientY); });
          repLayer.appendChild(el);
          return { obj: null, el };
        }
        const ring = geo.ring;
        if (ring.length < 3) return { obj: null, el: null };
        const holder = new THREE.Group();
        holder.userData.pattern = p.id;
        // MICRO-PT10 · the DERIVED container: a light dotted outline around its
        // sub-patterns, a little outside them (a halo), no fill, nothing hidden
        if (form === "frame") {
          holder.userData.repFrame = true;
          const ol = repOutline(ring, geo.y0 + 0.05, color, "dotted", 1.08);
          (ol.material as any).opacity = 0.55;
          holder.add(ol);
          repGroup.add(holder);
          return { obj: holder, el: null };
        }
        const flat = form === "areal";
        const yb = flat ? geo.y0 + 0.05 : geo.y0;
        const yt = flat ? yb : Math.max(geo.y1, geo.y0 + 0.1);
        // the faces: the top (and the bottom) as triangles of the ring, the sides as quads
        const contour = ring.map((q) => new THREE.Vector2(q[0], q[1]));
        // MICRO-PT10 p.12 · the holes of a declared areal (only on its own ring)
        const holes = geo.declaredRing ? (p.declared?.holes ?? []) : [];
        const tris = THREE.ShapeUtils.triangulateShape(contour, holes.map((h) => h.map((q) => new THREE.Vector2(q[0], q[1]))));
        const all = [...ring, ...holes.flat()];
        const pos: number[] = [];
        const face = (y: number) => { for (const t of tris) for (const k of t) pos.push(all[k][0], y, all[k][1]); };
        face(yt);
        if (!flat) {
          face(yb);
          for (let i = 0; i < ring.length; i++) {
            const a = ring[i], b = ring[(i + 1) % ring.length];
            pos.push(a[0], yb, a[1], b[0], yb, b[1], b[0], yt, b[1], a[0], yb, a[1], b[0], yt, b[1], a[0], yt, a[1]);
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        const fill = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide, depthWrite: false,
          opacity: flat ? r.areal.fillOpacity : r.volume.fillOpacity }));
        fill.renderOrder = 6;
        fill.userData.helper = true;
        holder.add(fill);
        holder.add(repOutline(ring, yt, color, outer));
        for (const hr of holes) holder.add(repOutline(hr, yt, color, outer));
        if (!flat) {
          holder.add(repOutline(ring, yb, color, outer));
          const vs: number[] = [];
          for (const q of ring) vs.push(q[0], yb, q[1], q[0], yt, q[1]);
          const vg = new THREE.BufferGeometry();
          vg.setAttribute("position", new THREE.Float32BufferAttribute(vs, 3));
          const vl = new THREE.LineSegments(vg, outer === "solid" ? new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.6, depthTest: false })
            : new THREE.LineDashedMaterial({ color, transparent: true, opacity: 0.6, depthTest: false, dashSize: (yt - yb) / 8, gapSize: (yt - yb) / 10 }));
          if (outer !== "solid") vl.computeLineDistances();
          vl.renderOrder = 7;
          holder.add(vl);
        }
        // the role: a second outline inside, solid / dashed / dotted (type · variety · variant)
        if (p.roleLine) holder.add(repOutline(ring, yt, color, p.roleLine, 0.94));
        repGroup.add(holder);
        return { obj: holder, el: null };
      };
      /** the drawn objects of each unit (its proxy, its parts, its shapes: all tagged
       *  `userData.unitId`, wherever they hang) — indexed at most once a second */
      let repObjs = new Map<string, any[]>();
      let repObjsAt = -1e9;
      const repObjsOf = (u: string): any[] => {
        const n = performance.now();
        if (n - repObjsAt > 1000) {
          repObjsAt = n;
          repObjs = new Map();
          content.traverse((x: any) => { const id = x.userData?.unitId; if (id && (x.isMesh || x.isLineSegments)) { const l = repObjs.get(id); if (l) l.push(x); else repObjs.set(id, [x]); } });
        }
        return repObjs.get(u) ?? [];
      };
      const repFade = (want: Map<string, number>) => {
        const base = proxyOpacity();
        const touch = (u: string, f: number) => {
          {
            for (const x of repObjsOf(u)) {
              if (x.isMesh && x.userData.unitId && x.material && !Array.isArray(x.material)) {
                // an opaque proxy (opacity 1) ignores its opacity: transparent while faded, given back after
                const m = x.material;
                if (m.userData.repTransparent === undefined) m.userData.repTransparent = !!m.transparent;
                const want = f < 1 || m.userData.repTransparent;
                if (m.transparent !== want) { m.transparent = want; m.needsUpdate = true; }
                m.opacity = base * (m.userData.typeOpacity ?? 1) * f;
              } else if (x.isLineSegments && x.material && !Array.isArray(x.material)) {
                if (x.material.userData.repBase === undefined) x.material.userData.repBase = x.material.opacity ?? 1;
                x.material.transparent = true;
                x.material.opacity = x.material.userData.repBase * f;
              }
            }
          }
        };
        // every frame drawn (a few units): «Overlays ▸ Geometry» gives the proxies their opacity back meanwhile
        for (const [u, f] of want) touch(u, f);
        for (const u of repFaded.keys()) if (!want.has(u)) touch(u, 1);
        repFaded = want;
      };
      const placePatterns = () => {
        const set = opts.patterns?.() ?? null;
        repSigDrawn = set?.sig ?? "";
        if (!set || !set.items.length) {
          for (const id of [...repDrawn.keys()]) repDispose(id);
          for (const c of repClusterEls) c.remove();
          repClusterEls = []; repClusterSeen = [];
          repForms.clear(); repSeen.clear();
          if (repFaded.size) repFade(new Map());
          return;
        }
        const W = renderer.domElement.clientWidth || w, H = renderer.domElement.clientHeight || h;
        const want = new Set(set.items.flatMap((p) => p.units));
        const hulls = repHullsNow(want);
        const ground = extent().min.y;
        const byId = new Map(set.items.map((p) => [p.id, p]));
        const geos = new Map<string, RepGeo>();
        const nodes = new Map<string, RepNode>();
        for (const p of set.items) geos.set(p.id, repGeoOf(p, hulls, ground));
        repGeoLast = geos;
        // MICRO-PT8 · THE AUTOMATIC POINT: a pattern with no place of its own (nothing
        // declared, no proxy drawn) takes s3Dgraphy's derived point, else the
        // barycentre of its sub-patterns' places, climbing up (pattern-representation
        // repAutoPoints); its extent is the spread of what it gathers, and like a
        // declared point it takes over from its sub-patterns when that falls small
        const places = new Map<string, RepPlace>();
        for (const p of set.items) {
          const g = geos.get(p.id)!;
          let own = g.point;
          if (!own && p.derivedPoint) {
            own = [p.derivedPoint[0], p.derivedPoint[1] ?? ground, p.derivedPoint[2]];
            g.point = own; g.pointOnly = true; g.auto = true;
          }
          places.set(p.id, { id: p.id, children: p.children, own });
        }
        const autos = repAutoPoints(places);
        const spreadShare = new Map<string, number>();
        for (const [id, a] of autos) {
          const g = geos.get(id);
          if (!g || g.point || a.single) continue;
          g.point = a.point; g.auto = true;
          const b = new THREE.Box3();
          for (const q of a.spread) b.expandByPoint(new THREE.Vector3(q[0], q[1], q[2]));
          spreadShare.set(id, shareOfBox(b, W, H));
        }
        // MICRO-PT10 · the points of the sub-patterns gather when the container's
        // extent on the screen is under the cluster's distance (PT8)
        const gatherPx = repPt8Rules().cluster.overlapPx;
        const diagPx = Math.max(1, Math.hypot(W, H));
        const inSet = new Set(set.items.map((q) => q.id));
        for (const p of set.items) {
          const g = geos.get(p.id)!;
          const spread = spreadShare.get(p.id);
          const node: RepNode = spread != null
            ? { id: p.id, children: p.children, share: spread, declaredPoint: true }
            : { id: p.id, children: p.children, share: g.box ? shareOfBox(g.box, W, H) : null, pointOnly: g.pointOnly,
                declaredPoint: !!p.declared?.point && !g.declaredRing, declaredAreal: g.declaredRing,
                bare: !!g.declaredRing && !p.units.some((u) => hulls.has(u)) && !p.children.some((c) => inSet.has(c)) };
          // MICRO-PT10 · nothing declared and sub-patterns drawn: a DERIVED frame
          if (!p.declared && p.children.some((c) => inSet.has(c))) {
            node.derivedFrame = true;
            node.gathered = node.share != null && node.share * diagPx <= gatherPx;
            if (node.declaredPoint && spread != null) node.declaredPoint = false;
          }
          nodes.set(p.id, node);
        }
        const chosen = repChoose(nodes, set.roots, repForms);
        repForms.clear();
        for (const [k, v] of chosen) repForms.set(k, v);
        repSeen.clear();
        const fade = new Map<string, number>();
        for (const p of set.items) {
          const f = chosen.get(p.id) ?? null;
          const share = nodes.get(p.id)!.share;
          // MICRO-PT10 · a derived frame does not fade what it surrounds
          const mo = f && f !== "frame" ? repMembersOpacity(share) : 1;
          repSeen.set(p.id, { share: share == null ? null : Math.round(Math.min(share, 99) * 1000) / 1000, form: f, members: mo, declared: !!p.declared });
          if (f) for (const u of p.units) fade.set(u, Math.min(fade.get(u) ?? 1, mo));
        }
        for (const [u, f] of [...fade]) if (f >= 1) fade.delete(u);
        repFade(fade);
        // draw: only what changed is built again
        for (const id of [...repDrawn.keys()]) if (!chosen.has(id)) repDispose(id);
        for (const [id, form] of chosen) {
          const p = byId.get(id)!;
          const g = geos.get(id)!;
          const sig = `${set.sig}|${form}|${g.ring.length}|${g.ring.map((q) => `${q[0].toFixed(2)},${q[1].toFixed(2)}`).join(";")}|${g.y0.toFixed(2)}|${g.y1.toFixed(2)}`;
          if (repDrawn.get(id)?.sig !== sig) { repDispose(id); repDrawn.set(id, { sig, ...repBuild(p, form, g) }); }
          const d = repDrawn.get(id)!;
          if (d.el && g.point) {
            const v = new THREE.Vector3(...g.point).project(camera);
            const ok = v.z < 1 && v.z > -1;
            d.el.style.display = ok ? "" : "none";
            if (ok) { d.el.style.left = `${((v.x + 1) / 2) * W}px`; d.el.style.top = `${((1 - v.y) / 2) * H}px`; }
          }
        }
        // MICRO-PT8 · POINTS NEAR: gathered into the point of the pattern that contains
        // them (when the set has it), else into a cluster with their number; a click frames them
        for (const c of repClusterEls) c.remove();
        repClusterEls = [];
        repClusterSeen = [];
        const pts: Array<{ id: string; x: number; y: number }> = [];
        for (const [id, d] of repDrawn) {
          if (!d.el || d.el.style.display === "none") continue;
          d.el.classList.remove("rep-gathered");
          pts.push({ id, x: parseFloat(d.el.style.left), y: parseFloat(d.el.style.top) });
        }
        const parentsOf = new Map<string, string[]>();
        for (const p of set.items) for (const c of p.children) { const l = parentsOf.get(c); if (l) l.push(p.id); else parentsOf.set(c, [p.id]); }
        for (const gr of repClusters(pts, (id) => parentsOf.get(id) ?? [])) {
          for (const id of gr.ids) repDrawn.get(id)?.el?.classList.add("rep-gathered");
          const into = gr.into && byId.has(gr.into) ? byId.get(gr.into)! : null;
          const el = document.createElement("div");
          el.className = `scn-rep-cluster${into ? " into" : ""}`;
          el.dataset.repCluster = gr.ids.join(",");
          if (into) el.dataset.repInto = into.id;
          el.style.left = `${gr.x}px`; el.style.top = `${gr.y}px`;
          el.style.setProperty("--rep-color", into?.color ?? "#555");
          const n = document.createElement("span");
          n.className = "scn-rep-count";
          n.textContent = String(gr.ids.length);
          el.appendChild(n);
          // MICRO-PT28 C (E.D., 183 p.3: «il conteggio ma non la label») · beside the
          // number, the pattern of the current scale that holds them, or the first
          // names and «+N»; the hint keeps every name
          const nameOf = into ? into.name : repClusterLabel(gr.ids.map((i) => byId.get(i)).filter((x): x is ScenePattern => !!x));
          if (nameOf) { const nm = document.createElement("span"); nm.className = "scn-rep-name"; nm.textContent = nameOf; el.appendChild(nm); }
          el.dataset.repClusterLabel = nameOf;
          el.title = gr.ids.map((i) => byId.get(i)?.name ?? i).join(" · ");
          el.addEventListener("pointerdown", (e) => e.stopPropagation());
          el.addEventListener("click", (e) => {
            e.stopPropagation();
            // «the click opens it»: the camera on the points it gathers
            const b = new THREE.Box3();
            for (const i of gr.ids) { const q = geos.get(i)?.point; if (q) b.expandByPoint(new THREE.Vector3(...q)); else { const bb = geos.get(i)?.box; if (bb) b.union(bb); } }
            if (b.isEmpty()) return;
            const sz = b.getSize(new THREE.Vector3());
            const pad = Math.max(sz.x, sz.z, 20) * 0.25;
            b.expandByScalar(pad);
            frameBox(b, true);
            if (into) opts.onPatternPick?.(into.id);
          });
          repLayer.appendChild(el);
          repClusterEls.push(el);
          repClusterSeen.push({ ids: gr.ids, into: into?.id ?? null, x: Math.round(gr.x), y: Math.round(gr.y), label: nameOf });
        }
      };
      (probe as Record<string, unknown>).__spacePatterns = () => {
        const out: Record<string, unknown> = {};
        for (const [id, x] of repSeen) {
          const el = repDrawn.get(id)?.el;
          out[id] = { ...x, point: el && el.style.display !== "none" ? { x: parseFloat(el.style.left), y: parseFloat(el.style.top) } : null,
            derived: el?.dataset.repDerived === "1", gathered: !!el?.classList.contains("rep-gathered") };
        }
        // what is drawn (the group's holders, their boxes) and how a faded proxy is now
        const drawn = repGroup.children.map((h: any) => { const b = new THREE.Box3().setFromObject(h);
          return { pattern: h.userData.pattern, visible: h.visible, parts: h.children.length, min: b.min.toArray().map((v: number) => Math.round(v * 100) / 100), max: b.max.toArray().map((v: number) => Math.round(v * 100) / 100) }; });
        const u0 = [...repFaded.keys()].find((u) => repObjsOf(u).length);
        const mats: unknown[] = [];
        (u0 ? repObjsOf(u0) : []).forEach((x: any) => { if (mats.length < 4)
          mats.push({ mesh: !!x.isMesh, unitId: x.userData?.unitId ?? null, keys: Object.keys(x.userData ?? {}), opacity: x.material?.opacity, transparent: x.material?.transparent, visible: x.visible }); });
        return { patterns: out, faded: Object.fromEntries(repFaded), rules: repRules(), drawn, groupVisible: repGroup.visible, sample: { unit: u0 ?? null, mats },
          clusters: repClusterSeen };
      };
      // ── MICRO-PT35 p.4 · EMBARGO (lab) · the footprints of the landscape units
      // (E.D., 11 Dec 2026, PT34 d.6: «ok»). The UT read from a geometry shows its
      // footprint from then on: flat on the ground (the lowest point of the
      // Space, as the patterns' areal), the type's colours and line, its glyph
      // and its name on the centroid.
      const lfpGroup = new THREE.Group();
      lfpGroup.name = "landscape-footprints";
      lfpGroup.userData.helper = true;
      scene.add(lfpGroup);
      const lfpLayer = document.createElement("div");
      lfpLayer.className = "scn-lfp-layer";
      let lfpSigDrawn = "";
      let lfpPins: Array<{ id: string; el: HTMLElement; p: V3 }> = [];
      const lfpClear = () => {
        for (const o of [...lfpGroup.children]) { lfpGroup.remove(o); o.traverse((x: any) => { x.geometry?.dispose?.(); x.material?.dispose?.(); }); }
        for (const q of lfpPins) q.el.remove();
        lfpPins = [];
      };
      const lfpBuild = (set: SceneLandFootprints) => {
        lfpClear();
        const y = extent().min.y + 0.04;
        for (const it of set.items) {
          const outer = it.rings[0];
          if (!outer || outer.length < 3) continue;
          const holes = it.rings.slice(1).filter((h) => h.length >= 3);
          const holder = new THREE.Group();
          holder.userData.landFootprint = it.id;
          const contour = outer.map((q) => new THREE.Vector2(q[0], q[1]));
          const tris = THREE.ShapeUtils.triangulateShape(contour, holes.map((h) => h.map((q) => new THREE.Vector2(q[0], q[1]))));
          const all = [...outer, ...holes.flat()];
          const pos: number[] = [];
          for (const t of tris) for (const k of t) pos.push(all[k][0], y, all[k][1]);
          const g = new THREE.BufferGeometry();
          g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
          const fill = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(it.fill), transparent: true, opacity: 0.35,
            side: THREE.DoubleSide, depthWrite: false }));
          fill.renderOrder = 6;
          fill.userData.helper = true;
          holder.add(fill);
          const col = new THREE.Color(it.selected ? "#f15800" : it.border);
          holder.add(repOutline(outer, y + 0.01, col, it.style));
          for (const h of holes) holder.add(repOutline(h, y + 0.01, col, it.style));
          lfpGroup.add(holder);
          let cx = 0, cz = 0; for (const q of outer) { cx += q[0]; cz += q[1]; } cx /= outer.length; cz /= outer.length;
          const el = document.createElement("div");
          el.className = `scn-lfp-pin${it.selected ? " sel" : ""}`;
          el.dataset.lfp = it.id;
          el.dataset.lfpType = it.type;
          el.style.setProperty("--lfp-border", it.border);
          const ic = document.createElement("span");
          ic.className = "scn-lfp-glyph";
          ic.innerHTML = it.glyphHtml;
          const nm = document.createElement("span");
          nm.className = "scn-lfp-name";
          nm.textContent = it.name;
          el.append(ic, nm);
          el.addEventListener("pointerdown", (e) => e.stopPropagation());
          el.addEventListener("click", (e) => { e.stopPropagation(); opts.onLandFootprintPick?.(it.id); });
          lfpLayer.appendChild(el);
          lfpPins.push({ id: it.id, el, p: [cx, y, cz] });
        }
      };
      const placeLandFootprints = () => {
        const set = opts.landFootprints?.() ?? null;
        if ((set?.sig ?? "") !== lfpSigDrawn) {
          lfpSigDrawn = set?.sig ?? "";
          if (!set) lfpClear(); else lfpBuild(set);
        }
        if (!set) return;
        const W = renderer.domElement.clientWidth || w, H = renderer.domElement.clientHeight || h;
        const v = new THREE.Vector3();
        for (const q of lfpPins) {
          v.set(q.p[0], q.p[1], q.p[2]).project(camera);
          const ok = v.z < 1 && v.z > -1 && Math.abs(v.x) <= 1.05 && Math.abs(v.y) <= 1.05;
          q.el.style.display = ok ? "" : "none";
          if (ok) { q.el.style.left = `${((v.x + 1) / 2) * W}px`; q.el.style.top = `${((1 - v.y) / 2) * H}px`; }
        }
      };
      (probe as Record<string, unknown>).__spaceLandFootprints = () => ({
        sig: lfpSigDrawn, groupVisible: lfpGroup.visible,
        drawn: lfpGroup.children.map((hh: any) => { const bb = new THREE.Box3().setFromObject(hh);
          return { id: hh.userData.landFootprint, parts: hh.children.length,
            min: bb.min.toArray().map((x: number) => Math.round(x * 100) / 100), max: bb.max.toArray().map((x: number) => Math.round(x * 100) / 100) }; }),
        pins: lfpPins.map((q) => ({ id: q.id, shown: q.el.style.display !== "none", x: parseFloat(q.el.style.left), y: parseFloat(q.el.style.top),
          type: q.el.dataset.lfpType, glyph: !!q.el.querySelector("svg") })),
      });
      // ── MICRO-PT9 · EMBARGO (lab) · the palaeosurface ──────────────────────
      // (E.D., 7 Dec 2026: «una superficie … se è binaria … rende invisibili i
      // punti quota»). Drawn from what main.ts prepared (ScenePaleo): nothing of
      // the grammar is decided here, only the drawing of a render mode.
      const paleoGroup = new THREE.Group();
      paleoGroup.name = "paleosurface";
      paleoGroup.userData.helper = true;
      scene.add(paleoGroup);
      const paleoLayer = document.createElement("div");
      paleoLayer.className = "scn-paleo-layer";
      let paleoSigDrawn = "";
      let paleoGlyphEls: Array<{ el: HTMLElement; p: V3 }> = [];
      let paleoCoreMeshes: Array<{ mesh: any; x: number; z: number; yMid: number }> = [];
      let paleoHaloTex: any = null;
      const paleoSeen = { surfaces: 0, triangles: 0, glyphs: 0, glyphsShown: 0, halos: 0, cores: 0, tracts: 0, coreRadiusDrawn: 0 as number, sig: "" };
      const paleoHaloTexture = () => {
        if (paleoHaloTex) return paleoHaloTex;
        const c = document.createElement("canvas");
        c.width = c.height = 64;
        const g2 = c.getContext("2d")!;
        const gr = g2.createRadialGradient(32, 32, 0, 32, 32, 32);
        gr.addColorStop(0, "rgba(255,255,255,1)");
        gr.addColorStop(1, "rgba(255,255,255,0)");
        g2.fillStyle = gr; g2.fillRect(0, 0, 64, 64);
        paleoHaloTex = new THREE.CanvasTexture(c);
        return paleoHaloTex;
      };
      const paleoClear = () => {
        for (const o of [...paleoGroup.children]) {
          paleoGroup.remove(o);
          o.traverse?.((x: any) => { x.geometry?.dispose?.(); if (x.material && !Array.isArray(x.material)) x.material.dispose?.(); });
        }
        for (const g3 of paleoGlyphEls) g3.el.remove();
        paleoGlyphEls = []; paleoCoreMeshes = [];
      };
      const paleoBuild = (set: ScenePaleo) => {
        paleoClear();
        let tris = 0;
        for (const sf of set.surfaces) {
          const geo3 = new THREE.BufferGeometry();
          geo3.setAttribute("position", new THREE.BufferAttribute(sf.positions, 3));
          geo3.setAttribute("color", new THREE.BufferAttribute(sf.colors, 3));
          geo3.setIndex(new THREE.BufferAttribute(sf.indices, 1));
          geo3.computeVertexNormals();
          const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: sf.opacity < 1, opacity: sf.opacity });
          const m = new THREE.Mesh(geo3, mat);
          m.userData.paleoSurface = sf.id;
          m.renderOrder = 2;
          paleoGroup.add(m);
          tris += sf.indices.length / 3;
        }
        const tex = set.halos.length ? paleoHaloTexture() : null;
        for (const h of set.halos) {
          const disc = new THREE.Mesh(new THREE.CircleGeometry(h.r, 40),
            new THREE.MeshBasicMaterial({ color: h.color, map: tex, transparent: true, opacity: h.opacity, depthWrite: false, side: THREE.DoubleSide }));
          disc.rotation.x = -Math.PI / 2;
          disc.position.set(h.p[0], h.p[1] + 0.02, h.p[2]);
          disc.renderOrder = 3;
          disc.userData.paleoHalo = true;
          paleoGroup.add(disc);
        }
        const cyl = new THREE.CylinderGeometry(1, 1, 1, 14, 1);
        let tracts = 0;
        for (const c of set.cores) {
          const holder = new THREE.Group();
          holder.userData.paleoCore = c.id;
          for (const tr of c.tracts) {
            const m = new THREE.Mesh(cyl, new THREE.MeshLambertMaterial({ color: tr.color, transparent: !tr.inView, opacity: tr.inView ? 1 : 0.45 }));
            // MICRO-PT21 · from its bottom end to its top end (an inclined sounding: along its axis)
            const lo = new THREE.Vector3(tr.b?.[0] ?? c.x, tr.y0, tr.b?.[1] ?? c.z), hi = new THREE.Vector3(tr.a?.[0] ?? c.x, tr.y1, tr.a?.[1] ?? c.z);
            const hgt = Math.max(lo.distanceTo(hi), 0.05);
            const mid = lo.clone().add(hi).multiplyScalar(0.5);
            m.position.copy(mid);
            if (lo.distanceTo(hi) > 1e-6) m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), hi.clone().sub(lo).normalize());
            m.scale.set(set.coreRadiusM, hgt, set.coreRadiusM);
            m.userData.paleoCore = c.id;
            holder.add(m);
            paleoCoreMeshes.push({ mesh: m, x: mid.x, z: mid.z, yMid: mid.y });
            tracts++;
          }
          if (c.collarY != null && c.bottomY != null) {
            const ca = c.collarAt ?? [c.x, c.z], cb = c.bottomAt ?? [c.x, c.z];
            const lg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(ca[0], c.collarY, ca[1]), new THREE.Vector3(cb[0], c.bottomY, cb[1])]);
            holder.add(new THREE.Line(lg, new THREE.LineBasicMaterial({ color: "#5A5A5A", transparent: true, opacity: 0.8 })));
          }
          paleoGroup.add(holder);
        }
        for (const gl of set.glyphs) {
          const el = document.createElement("div");
          el.className = `scn-paleo-glyph pg-${gl.shape}${gl.hollow ? " pg-hollow" : ""}${gl.neutral ? " pg-neutral" : ""}`;
          el.dataset.paleoSpot = gl.id;
          el.style.setProperty("--pg-color", gl.color);
          el.style.setProperty("--pg-size", `${set.glyphPx}px`);
          el.title = gl.title;
          el.addEventListener("pointerdown", (e) => e.stopPropagation());
          el.addEventListener("click", (e) => { e.stopPropagation(); opts.onPaleoSpot?.(gl.id); });
          paleoLayer.appendChild(el);
          paleoGlyphEls.push({ el, p: gl.p });
        }
        Object.assign(paleoSeen, { surfaces: set.surfaces.length, triangles: tris, glyphs: set.glyphs.length, halos: set.halos.length,
          cores: set.cores.length, tracts, sig: set.sig });
      };
      // MICRO-PT12 · vertex colours on the proxies (the material cloned, the original kept)
      let tintSig = "", tintAt = 0;
      const tintSeen = { units: 0, meshes: 0, vertices: 0, documentary: 0 };
      const untintProxies = () => {
        content.traverse((o: any) => {
          if (!o.isMesh || !o.userData.paleoTint) return;
          const t0 = o.userData.paleoTint;
          if (o.material && o.material !== t0.mat) o.material.dispose?.();
          o.material = t0.mat;
          if (t0.color) o.geometry.setAttribute("color", t0.color); else o.geometry.deleteAttribute("color");
          delete o.userData.paleoTint;
        });
        Object.assign(tintSeen, { units: 0, meshes: 0, vertices: 0, documentary: 0 });
      };
      const tintProxies = (set: ScenePaleo | null) => {
        const tints = set?.proxyTints ?? [];
        const sig = tints.length ? JSON.stringify(tints.map((x) => [x.unit, x.radius, x.curve, x.exponent, x.from, x.to, x.anchors.length])) : "";
        const now = performance.now();
        if (sig === tintSig && now - tintAt < 1000) return;
        const changed = sig !== tintSig;
        tintSig = sig; tintAt = now;
        if (changed) untintProxies();
        if (!tints.length) return;
        const by = new Map(tints.map((x) => [x.unit, x]));
        const v = new THREE.Vector3();
        let meshes = 0, verts = 0, doc = 0;
        const units = new Set<string>();
        content.traverse((o: any) => {
          if (!o.isMesh || !o.userData.unitId || !o.geometry?.attributes?.position) return;
          const tt = by.get(o.userData.unitId);
          if (!tt) return;
          units.add(o.userData.unitId); meshes++;
          const pos = o.geometry.attributes.position;
          verts += pos.count;
          if (o.userData.paleoTint) { doc += o.userData.paleoTint.doc; return; }
          o.updateMatrixWorld(true);
          const xz = new Float32Array(pos.count * 2);
          for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); xz[2 * i] = v.x; xz[2 * i + 1] = v.z; }
          const got = proxyVertexColours(xz, tt.anchors, tt.radius, tt.curve, tt.exponent, tt.from, tt.to);
          let nd = 0; for (const w of got.weights) if (w >= 0.5) nd++;
          const mat0 = o.material;
          o.userData.paleoTint = { mat: mat0, color: o.geometry.attributes.color ?? null, doc: nd };
          o.geometry.setAttribute("color", new THREE.BufferAttribute(got.colors, 3));
          const m = (Array.isArray(mat0) ? mat0[0] : mat0).clone();
          m.vertexColors = true;
          if (m.color) m.color.set("#ffffff");
          if (m.map) m.map = null;
          m.needsUpdate = true;
          o.material = m;
          doc += nd;
        });
        Object.assign(tintSeen, { units: units.size, meshes, vertices: verts, documentary: doc });
      };
      const placePaleo = () => {
        const set = opts.paleo?.() ?? null;
        tintProxies(set);
        if ((set?.sig ?? "") !== paleoSigDrawn) {
          paleoSigDrawn = set?.sig ?? "";
          if (!set) { paleoClear(); Object.assign(paleoSeen, { surfaces: 0, triangles: 0, glyphs: 0, glyphsShown: 0, halos: 0, cores: 0, tracts: 0, sig: "" }); }
          else paleoBuild(set);
        }
        if (!set) return;
        const W = renderer.domElement.clientWidth || w, H = renderer.domElement.clientHeight || h;
        let shown = 0;
        const v = new THREE.Vector3();
        for (const g3 of paleoGlyphEls) {
          v.set(g3.p[0], g3.p[1], g3.p[2]).project(camera);
          const ok = v.z < 1 && v.z > -1 && Math.abs(v.x) <= 1.05 && Math.abs(v.y) <= 1.05;
          g3.el.style.display = ok ? "" : "none";
          if (ok) { shown++; g3.el.style.left = `${((v.x + 1) / 2) * W}px`; g3.el.style.top = `${((1 - v.y) / 2) * H}px`; }
        }
        paleoSeen.glyphsShown = shown;
        // the cores: a radius on the ground, never under the minimum on screen
        const fov = camera.isPerspectiveCamera ? camera.fov : 50;
        let rDrawn = 0;
        for (const c of paleoCoreMeshes) {
          let ppm: number;
          if (camera.isPerspectiveCamera) {
            const d = camera.position.distanceTo(v.set(c.x, c.yMid, c.z));
            ppm = H / (2 * Math.max(d, 1e-6) * Math.tan((fov * Math.PI) / 360));
          } else {
            ppm = H / Math.max((camera.top - camera.bottom) / (camera.zoom || 1), 1e-6);
          }
          const r = Math.max(set.coreRadiusM, ppm > 0 ? set.coreMinPx / ppm : set.coreRadiusM);
          c.mesh.scale.x = r; c.mesh.scale.z = r;
          rDrawn = Math.max(rDrawn, r);
        }
        paleoSeen.coreRadiusDrawn = Math.round(rDrawn * 1000) / 1000;
      };
      // a click on a surface: its USV/s and the point (the picking of the scene keeps its own)
      {
        let down: { x: number; y: number } | null = null;
        renderer.domElement.addEventListener("pointerdown", (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY }; });
        renderer.domElement.addEventListener("pointerup", (e: PointerEvent) => {
          if (!down || !opts.onPaleoPick || !paleoGroup.children.length) return;
          const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
          down = null;
          if (moved > 4 || e.button !== 0) return;
          const r = renderer.domElement.getBoundingClientRect();
          const nd = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
          const rc = new THREE.Raycaster();
          rc.setFromCamera(nd, camera);
          const meshes = paleoGroup.children.filter((o: any) => o.userData?.paleoSurface);
          const hit = rc.intersectObjects(meshes, false)[0];
          if (!hit) return;
          const id = hit.object.userData.paleoSurface as string;
          const p: V3 = [hit.point.x, hit.point.y, hit.point.z];
          // after the scene's own pick (which may select nothing and clear the Inspector)
          setTimeout(() => opts.onPaleoPick?.(id, p), 0);
        });
      }
      (probe as Record<string, unknown>).__spacePaleo = () => ({ ...paleoSeen, groupVisible: paleoGroup.visible, proxyTint: { ...tintSeen },
        glyphs: paleoGlyphEls.slice(0, 400).map((g3) => ({ id: g3.el.dataset.paleoSpot, cls: g3.el.className, shown: g3.el.style.display !== "none",
          x: parseFloat(g3.el.style.left), y: parseFloat(g3.el.style.top) })) });
      (probe as Record<string, unknown>).__spacePaleoProject = (p: V3) => {
        const q = new THREE.Vector3(p[0], p[1], p[2]).project(camera);
        const r = renderer.domElement.getBoundingClientRect();
        return { x: r.left + ((q.x + 1) / 2) * r.width, y: r.top + ((1 - q.y) / 2) * r.height };
      };
      // ── MICRO-PT14 · EMBARGO (lab) · the extractors in the Space ─────────────
      // (E.D., 8 Dec 2026: «dovrei poterli accendere come oggetti tridimensionali
      // per poterci modellare sopra»). Drawn from what main.ts prepared
      // (SceneExtractors): a glyph of constant screen size, a vertical stroke,
      // the label on hover; a drawing tool snaps to them.
      const extGroup = new THREE.Group();
      extGroup.name = "extractors";
      extGroup.userData.helper = true;
      scene.add(extGroup);
      const extLayer = document.createElement("div");
      extLayer.className = "scn-ext-layer";
      const extTip = document.createElement("div");
      extTip.className = "scn-ext-tip hidden";
      extLayer.appendChild(extTip);
      let extSigDrawn = "";
      let extEls: Array<{ el: HTMLElement; id: string; p: V3; bottom: V3 | null; sx: number; sy: number; bx: number; by: number; shown: boolean }> = [];
      const extSeen = { items: 0, shown: 0, strokes: 0, sig: "", drawAs: "glyph" as string, glyphKey: "" as string, snapped: null as null | { id: string; end: string } };
      const extClear = () => {
        for (const o of [...extGroup.children]) { extGroup.remove(o); (o as any).geometry?.dispose?.(); (o as any).material?.dispose?.(); }
        for (const x of extEls) x.el.remove();
        extEls = [];
      };
      // MICRO-PT21 · no tube any more («niente estruso sugli estrattori», E.D. 8 Dec
      // 2026): the «sigaretta» of a core is the USD's (render_modes.core); an extractor
      // is its EM glyph and, when it has a bottom, the thin stroke to it. The thin
      // line between the glyph and the tract STAYS, in the colour of its type: it is
      // neither «extruded» nor a tube (confirmed by E.D., MICRO-PT23, answer to PT21 (f))
      const extBuild = (set: SceneExtractors) => {
        extClear();
        let strokes = 0;
        for (const it of set.items) {
          if (it.bottom) {
            const lg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...it.bottom), new THREE.Vector3(...it.p)]);
            const ln = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: it.color, transparent: true, opacity: 0.95, depthTest: false }));
            ln.renderOrder = 6;
            ln.userData.extractor = it.id;
            extGroup.add(ln);
            strokes++;
          }
          const el = document.createElement("div");
          el.className = `scn-ext-glyph${it.linked ? " ext-linked" : " ext-unlinked"}${it.selected ? " ext-selected" : ""} ext-em`;
          el.dataset.extGlyph = it.id;
          // MICRO-PT19 · the form is the language's: the EM glyph of the extractor, nothing else
          el.innerHTML = set.glyphHtml;
          el.style.setProperty("--ext-color", it.color);
          el.style.setProperty("--ext-size", `${set.glyphPx}px`);
          el.style.setProperty("--ext-outline", set.outline);
          el.setAttribute("aria-label", it.label);
          el.addEventListener("pointerenter", () => { extTip.textContent = it.label; extTip.classList.remove("hidden"); extTip.style.left = el.style.left; extTip.style.top = el.style.top; });
          el.addEventListener("pointerleave", () => extTip.classList.add("hidden"));
          el.addEventListener("pointerdown", (e) => e.stopPropagation());
          el.addEventListener("click", (e) => { e.stopPropagation(); opts.onExtractorPick?.(it.id, e.shiftKey || e.metaKey || e.ctrlKey); });
          extLayer.appendChild(el);
          extEls.push({ el, id: it.id, p: it.p, bottom: it.bottom, sx: NaN, sy: NaN, bx: NaN, by: NaN, shown: false });
        }
        Object.assign(extSeen, { items: set.items.length, strokes, sig: set.sig, drawAs: set.drawAs ?? "glyph", glyphKey: set.glyphKey ?? "" });
      };
      let extSnapPx = 12;
      const placeExtractors = () => {
        const set = opts.extractors?.() ?? null;
        if ((set?.sig ?? "") !== extSigDrawn) {
          extSigDrawn = set?.sig ?? "";
          if (!set) { extClear(); extTip.classList.add("hidden"); Object.assign(extSeen, { items: 0, shown: 0, strokes: 0, sig: "" }); }
          else extBuild(set);
        }
        if (!set) return;
        extSnapPx = set.snapPx;
        // a drawing tool armed: the glyphs let the click through to the scene, which snaps
        extLayer.classList.toggle("ext-tool", !!opts.toolArmed?.());
        const W = renderer.domElement.clientWidth || w, H = renderer.domElement.clientHeight || h;
        const v = new THREE.Vector3();
        let shown = 0;
        for (const x of extEls) {
          v.set(x.p[0], x.p[1], x.p[2]).project(camera);
          const ok = v.z < 1 && v.z > -1 && Math.abs(v.x) <= 1.05 && Math.abs(v.y) <= 1.05;
          x.el.style.display = ok ? "" : "none";
          x.shown = ok;
          x.sx = ok ? ((v.x + 1) / 2) * W : NaN; x.sy = ok ? ((1 - v.y) / 2) * H : NaN;
          if (ok) { shown++; x.el.style.left = `${x.sx}px`; x.el.style.top = `${x.sy}px`; }
          if (x.bottom) {
            v.set(x.bottom[0], x.bottom[1], x.bottom[2]).project(camera);
            const ok2 = v.z < 1 && v.z > -1;
            x.bx = ok2 ? ((v.x + 1) / 2) * W : NaN; x.by = ok2 ? ((1 - v.y) / 2) * H : NaN;
          }
        }
        extSeen.shown = shown;
      };
      /** the extractor's point nearest the pointer (page pixels) within the rule's snap radius */
      const extSnapAt = (cx: number, cy: number): { id: string; end: "top" | "bottom"; p: V3 } | null => {
        if (!extEls.length) return null;
        const r = renderer.domElement.getBoundingClientRect();
        const x = cx - r.left, y = cy - r.top;
        let best: { id: string; end: "top" | "bottom"; p: V3 } | null = null, bd = extSnapPx;
        for (const e of extEls) {
          if (Number.isFinite(e.sx)) { const d = Math.hypot(e.sx - x, e.sy - y); if (d <= bd) { bd = d; best = { id: e.id, end: "top", p: e.p }; } }
          if (e.bottom && Number.isFinite(e.bx)) { const d = Math.hypot(e.bx - x, e.by - y); if (d <= bd) { bd = d; best = { id: e.id, end: "bottom", p: e.bottom }; } }
        }
        return best;
      };
      /** …said while a tool hovers: the glyph that would be taken */
      const extHover = (cx: number, cy: number) => {
        const s0 = extSnapAt(cx, cy);
        for (const e of extEls) e.el.classList.toggle("ext-snap", !!s0 && e.id === s0.id);
      };
      (probe as Record<string, unknown>).__spaceExtractors = () => ({ ...extSeen, groupVisible: extGroup.visible, tool: extLayer.classList.contains("ext-tool"),
        // MICRO-PT16 · what the WebGL side holds (a stroke not seen: is it there, where, inside the camera's range?)
        group: { children: extGroup.children.length, inScene: extGroup.parent === scene, first: extGroup.children[0] ? (extGroup.children[0] as any).position.toArray() : null,
          scale: extGroup.children[0] ? (extGroup.children[0] as any).scale.toArray() : null, cam: camera.position.toArray(), near: (camera as any).near, far: (camera as any).far },
        glyphs: extEls.slice(0, 600).map((x) => ({ id: x.id, shown: x.shown, x: x.sx, y: x.sy, bx: x.bx, by: x.by, cls: x.el.className })) });
      (probe as Record<string, unknown>).__spaceExtSnap = (cx: number, cy: number) => extSnapAt(cx, cy);
      probe.__spaceOverlays = () => Object.fromEntries((["s3_labels_rm", "s3_labels_proxy", "s3_labels_sketch", "s3_proxies", "s3_proxy_wire", "s3_rm", "s3_tiles",
        "s3_grid", "s3_axis_x", "s3_axis_y", "s3_axis_z", "s3_navgizmo", "s3_epoch_box", "s3_sel_outline", "s3_gizmo", "s3_cursor", "s3_sketches"] as OverlayKey[]).map((k) => [k, ov(k)]));
      // ── MICRO-SPAZIO-3D-3 p.10 · the flow of LOD ─────────────────────────
      const flowState = new Map<string, { item: SceneItem; current: string; gen: number; asking?: string; dist?: number; want?: string | null; share?: number }>();
      /** whose turn a big version is, and who holds one (the probe's) */
      let bigNow: { turn: string | null; holds: string[] } = { turn: null, holds: [] };
      (probe as Record<string, unknown>).__spaceBig = () => ({ ...bigNow });
      /** the bytes of each version file loaded for the flow (the memory's count) */
      const flowBytes = new Map<string, number>();
      const flowStrip = document.createElement("div");
      flowStrip.className = "v3d-strip scn-flow hidden";
      flowStripRef = flowStrip;
      let flowAt = 0;
      const flowBudget = () => Math.max(64, opts.tilesMemoryMB ?? 512) * 1024 * 1024;
      const flowUsed = () => { let b = 0; const cur = new Set<string>();
        for (const [, st] of flowState) { const v = st.item.flow?.find((x) => x.id === st.current); if (v) cur.add(v.url); }
        for (const [u, n] of flowBytes) if (cur.has(u)) b += n; return b; };
      /** swap a model's drawn version for another, already loaded: the old one
       *  stays until the new is ready (no hole) */
      const swapVersion = (key: string, v: FlowVersion, root: any) => {
        const st = flowState.get(key);
        const old = roots.get(key);
        if (!st || !old || st.gen !== generation || (modal && modal.targets.some((t) => t.id === key))) return;
        const obj = root.clone(true);
        obj.position.copy(old.position); obj.quaternion.copy(old.quaternion); obj.scale.copy(old.scale);
        obj.visible = old.visible;
        obj.updateMatrixWorld(true);
        const gone = new Set<any>();
        old.traverse((o: any) => gone.add(o));
        for (let i = pickables.length - 1; i >= 0; i--) if (gone.has(pickables[i])) pickables.splice(i, 1);
        const parent = old.parent ?? content;
        parent.remove(old);
        tag(obj, st.item);
        parent.add(obj);
        obj.updateMatrixWorld(true);
        roots.set(key, obj);
        const was = st.item.flow?.find((x) => x.id === st.current);
        st.current = v.id;
        const d = drawn.get(key);
        if (d) drawn.set(key, { ...d, url: v.url });
        // MICRO-PROVA-DEV48 p.3 · a big version given up leaves the memory
        if (was?.big && was.id !== v.id) { evict(cacheKeyOf(was)); flowBytes.delete(was.url); }
        opts.onVersionDrawn?.(st.item.id, v.id);
      };
      // ── MICRO-SPAZIO-3D-3 p.12 · a container or its tileset, by the distance ──
      // MICRO-TILESET-CONTENITORE p.3 · the rule is `altSide` (lod-flow.ts): the
      // share of the view the container's MEMBERS fill, with a hysteresis; one
      // side drawn, never the two; the hidden tileset loads nothing and leaves
      // the memory after ALT_RELEASE_MS; a side not ready leaves the other drawn
      const altStrip = document.createElement("div");
      altStrip.className = "v3d-strip scn-altline hidden";
      const altTick = () => {
        const groups = new Map<string, { mode: string; name: string; tiles: string[]; models: string[] }>();
        for (const it of items) if (it.alt) {
          const g = groups.get(it.alt.group) ?? groups.set(it.alt.group, { mode: it.alt.mode ?? "auto", name: it.alt.name ?? it.alt.group, tiles: [], models: [] }).get(it.alt.group)!;
          (it.alt.role === "tileset" ? g.tiles : g.models).push(`rm:${it.id}`);
        }
        const lines: string[] = [];
        const now = performance.now();
        for (const [gid, g] of groups) {
          const tk = g.tiles[0];
          const tl = tk ? liveLayers().find((l) => l.layer.object === roots.get(tk)) ?? null : null;
          // the container's place: its members' boxes (hidden or not), else what the tileset loaded
          const box = new THREE.Box3();
          for (const k of g.models) { const o = roots.get(k); if (o?.parent === content) box.expandByObject(o); }
          if (box.isEmpty() && tl) { const b = tl.layer.contentBox() ?? tl.layer.bounds(); if (b) box.copy(b); }
          const prev = altState.get(gid);
          let which: "tileset" | "models";
          let share: number | null = null;
          // MICRO-PT140 p.7b · none of its models could be drawn (missing, refused:
          // not one still coming, nor one held for the person to decide): the
          // tileset is tried, whatever the distance
          const lost = g.mode === "auto" && g.models.length > 0 && !!tk && !(tl && rootFailed(tl))
            && g.models.every((k) => { const d = drawn.get(k); return d?.as === "label" && d.item.state !== "resident"; });
          if (!lost) altFellBack.delete(gid);
          if (lost && !tl && altReleased.has(gid)) { altReleased.delete(gid); rebuild?.(); }
          if (g.mode === "models" || g.mode === "tileset") which = g.mode;
          else if (lost && tl) {
            which = "tileset";
            altWarming.delete(tl);
            if (!altFellBack.has(gid)) { altFellBack.add(gid); opts.onAltFallback?.(gid, g.name, g.models.length); }
          }
          // MICRO tileset, shift e epoche (E.D. 25 Oct 2026) · a container with
          // no member drawn: its alternative is all there is (s3Dgraphy's
          // choose_alternative), and it must be drawn for its root to load
          else if (!g.models.length && g.tiles.length) which = "tileset";
          else {
            if (box.isEmpty()) continue;
            const sph = box.getBoundingSphere(new THREE.Sphere());
            share = isOrtho ? (2 * sph.radius) / Math.max(1e-6, 2 * orthoHalf(camState(), FOV)) : screenShare(sph.radius, camera.position.distanceTo(sph.center), FOV);
            const st = tl?.layer.status();
            const ready = { tiles: !!tl && tl.layer.rootReady() && (st?.visible ?? 0) > 0, models: g.models.some((k) => roots.get(k)?.parent === content) };
            which = altSide(share, prev, ready);
            const want = altSide(share, prev, { tiles: true, models: true });
            // the tileset asked for and not ready: it loads hidden (warming) while the members stay
            if (tl) { if (want === "tileset" && which !== "tileset") altWarming.add(tl); else altWarming.delete(tl); }
            else if (want === "tileset" && altReleased.has(gid)) { altReleased.delete(gid); rebuild?.(); }
          }
          for (const k of g.tiles) { const o = roots.get(k); if (o) o.visible = which === "tileset"; }
          for (const k of g.models) { const o = roots.get(k); if (o) o.visible = which === "models"; }
          for (const a of anchors) if (a.el.dataset.id && (g.tiles.includes(`rm:${a.el.dataset.id}`) || g.models.includes(`rm:${a.el.dataset.id}`)))
            a.el.classList.toggle("alt-off", (which === "tileset") !== g.tiles.includes(`rm:${a.el.dataset.id}`));
          if (prev !== which) { altState.set(gid, which); opts.onAltState?.(gid, which); }
          // the tileset's own strip, dimmed while it is not drawn
          tl?.bar.el.closest(".v3d-strip")?.classList.toggle("alt-off", which !== "tileset");
          // the memory: the tileset hidden since…, released after ALT_RELEASE_MS
          if (tl && which === "models") {
            if (!altHiddenSince.has(gid)) altHiddenSince.set(gid, now);
            if (g.mode === "auto" && !altWarming.has(tl) && altReleaseDue(altHiddenSince.get(gid), now)) {
              for (const [u, l] of layers) if (l === tl) dropLayer(u, l);
              roots.delete(tk);
              const d = drawn.get(tk);
              if (d) drawn.set(tk, { ...d, as: "released" });
              altReleased.add(gid);
              altHiddenSince.delete(gid);
            }
          } else altHiddenSince.delete(gid);
          // what is drawn, said: «Survey2015 · automatico · tileset (livelli 4–7)» / «· modelli (LOD2)»
          let levels = "";
          if (which === "tileset") {
            const lv = tl?.layer.status().level;
            levels = lv ? (lv[0] === lv[1] ? String(lv[0]) : `${lv[0]}–${lv[1]}`) : "";
          } else {
            const by = new Map<string, number>();
            for (const k of g.models) {
              if (roots.get(k)?.parent !== content) continue;
              const fs = flowState.get(k);
              const nm = (fs ? fs.item.flow?.find((x) => x.id === fs.current)?.name : null) ?? items.find((i) => `rm:${i.id}` === k)?.alt?.level ?? "";
              if (nm) by.set(nm, (by.get(nm) ?? 0) + 1);
            }
            levels = by.size === 1 ? [...by.keys()][0] : [...by].map(([n, c]) => `${n} ×${c}`).join(" · ");
          }
          const line = opts.altLine ? opts.altLine({ group: gid, name: g.name, mode: g.mode, side: which, levels })
            : `${g.name} · ${g.mode} · ${which}${levels ? ` (${levels})` : ""}`;
          altInfo.set(gid, { side: which, share, mode: g.mode, line });
          lines.push(line);
        }
        for (const gid of [...altInfo.keys()]) if (!groups.has(gid)) altInfo.delete(gid);
        const txt = lines.join("\n");
        altStrip.classList.toggle("hidden", !lines.length);
        if (altStrip.textContent !== txt) { altStrip.textContent = txt; opts.onAltLine?.(); }
      };
      (probe as Record<string, unknown>).__spaceAlt = () => Object.fromEntries(altState);
      /** the probes' seam: by container, the side, the share, since when the tileset is hidden, released, warming */
      (probe as Record<string, unknown>).__spaceAltInfo = () => Object.fromEntries([...altInfo].map(([g, x]) => [g, { ...x,
        hiddenMs: altHiddenSince.has(g) ? Math.round(performance.now() - altHiddenSince.get(g)!) : null, released: altReleased.has(g),
        warming: [...altWarming].some((l) => [...layers.values()].includes(l)) }]));
      const flowTick = () => {
        // MICRO-PL09 p.0 · the chip says it too: «Versioni per distanza · … 161.6 MB»
        // stayed on an empty scene after File ▸ Close (the chip was asked only here)
        if (!flowState.size) { if (!flowStrip.classList.contains("hidden")) { flowStrip.classList.add("hidden"); queueMicrotask(chipTick); } return; }
        const H = Math.max(1, renderer.domElement.clientHeight);
        const camPos = camera.position;
        // the distance of each model, and the share of the screen it fills
        const seen: Array<{ key: string; st: typeof flowState extends Map<string, infer V> ? V : never; dist: number; share: number }> = [];
        for (const [key, st] of flowState) {
          if (st.gen !== generation || !st.item.flow?.length) continue;
          const obj = roots.get(key);
          if (!obj || !obj.parent) continue;
          const box = new THREE.Box3().setFromObject(obj);
          const dist = isOrtho ? orthoT : Math.max(0.01, box.distanceToPoint(camPos));
          // a version without a measure and without tris_per_m2: its error from
          // its triangles and the model's box (lod-flow's third estimate)
          const size = box.getSize(new THREE.Vector3());
          for (const v of st.item.flow) if (v.err == null && v.tris) {
            const e = versionError({ primitives: { triangles: v.tris } }, { x: size.x, y: size.y, z: size.z });
            if (e.err != null) { v.err = e.err; v.errFrom = e.from; }
          }
          const sph = box.getBoundingSphere(new THREE.Sphere());
          const share = isOrtho ? (2 * sph.radius) / Math.max(1e-6, 2 * orthoHalf(camState(), FOV)) : screenShare(sph.radius, camPos.distanceTo(sph.center), FOV);
          seen.push({ key, st, dist, share });
        }
        // MICRO-PROVA-DEV48 p.3 · a big version: one model at a time, the one
        // that fills more of the screen, and only once nobody else holds one
        // MICRO-TILESET-CONTENITORE p.3 · a member hidden by its container's
        // tileset goes back to its lightest version (a big one leaves the memory)
        const hiddenByAlt = (key: string) => roots.get(key)?.visible === false && !!flowState.get(key)?.item.alt;
        const asks = seen.filter(({ key, st, dist }) => {
          if (hiddenByAlt(key)) return false;
          const w = pickByDistance(st.item.flow!, dist, FOV, H, st.current).want;
          return !!st.item.flow!.find((x) => x.id === w)?.big;
        });
        const turn = bigTurn(asks.map(({ key, share, dist }) => ({ key, share, dist })));
        const holds = seen.filter(({ st }) => !!st.item.flow!.find((x) => x.id === st.current || x.id === st.asking)?.big).map((x) => x.key);
        bigNow = { turn, holds };
        for (const { key, st, dist, share } of seen) {
          const allowBig = key === turn && holds.every((k) => k === key);
          const picked = pickByDistance(st.item.flow!, dist, FOV, H, st.current, SSE_PX, allowBig);
          const lightest = [...st.item.flow!].sort((a, b) => b.ord - a.ord)[0];
          const { want, preload } = hiddenByAlt(key) ? { want: lightest?.id ?? picked.want, preload: null } : picked;
          st.dist = dist; st.want = want; st.share = share;
          if (preload) { const pv = st.item.flow!.find((x) => x.id === preload); if (pv && !flowBytes.has(pv.url) && flowUsed() + (pv.bytes ?? 0) <= flowBudget()) { flowBytes.set(pv.url, pv.bytes ?? 0); void loadV(pv); } }
          if (!want || want === st.current || st.asking === want) continue;
          const v = st.item.flow!.find((x) => x.id === want);
          if (!v) continue;
          const cur = st.item.flow!.find((x) => x.id === st.current);
          // the memory: a finer version only while the flow stays under the ceiling
          if (cur && v.ord < cur.ord && flowUsed() - (cur.bytes ?? 0) + (v.bytes ?? 0) > flowBudget()) continue;
          st.asking = want;
          flowBytes.set(v.url, v.bytes ?? 0);
          void loadV(v).then((got) => {
            if (st.asking === want) st.asking = undefined;
            if (disposed || "fail" in got) { if (v.big) evict(cacheKeyOf(v)); return; }
            // the choice again, with this model's turn as it is now (a model
            // without the turn asks its finest light version, and keeps it)
            const still = key === bigNow.turn && bigNow.holds.every((k) => k === key);
            const now = hiddenByAlt(key) ? lightest?.id : pickByDistance(st.item.flow!, st.dist ?? dist, FOV, H, st.current, SSE_PX, still).want;
            if (now === want) swapVersion(key, v, got.root);
            // a big version that came too late (the camera went away): not kept
            else if (v.big && flowState.get(key)?.current !== v.id) { evict(cacheKeyOf(v)); flowBytes.delete(v.url); }
          });
        }
        // the line of the strip: what is drawn, by its name (MICRO-PROVA-DEV48
        // p.3: «LOD 3–4» were the chain's numbers, not the levels), and the MB
        const by = new Map<string, number>();
        let any = false;
        let noLight = 0;
        const order: Array<[string, number]> = [];
        for (const [, st] of flowState) {
          const v = st.item.flow?.find((x) => x.id === st.current);
          if (!v) continue;
          any = true;
          if (st.item.noLight) noLight++;
          const nm = v.name ?? `LOD ${v.ord}`;
          if (!by.has(nm)) order.push([nm, v.ord]);
          by.set(nm, (by.get(nm) ?? 0) + 1);
        }
        flowStrip.classList.toggle("hidden", !any);
        queueMicrotask(chipTick);
        if (any) {
          const mb = (flowUsed() / 1048576).toFixed(1);
          const parts = order.sort((a, b) => a[1] - b[1]).map(([nm]) => (by.size > 1 || flowState.size > 1 ? `${nm} ${by.get(nm)}` : nm));
          const txt = `${opts.flowTitle ?? "Versions by distance"} · ${flowState.size} · ${parts.join(" · ")} · ${mb} MB`
            + (noLight ? ` · ${opts.flowNoLight?.(noLight) ?? `${noLight} with no light version`}` : "");
          if (flowStrip.textContent !== txt) flowStrip.textContent = txt;
        }
      };
      (probe as Record<string, unknown>).__spaceFlow = () => [...flowState].map(([k, st]) => ({ key: k, current: st.current,
        name: st.item.flow?.find((x) => x.id === st.current)?.name ?? null, share: st.share ?? null,
        url: st.item.flow?.find((x) => x.id === st.current)?.url, asking: st.asking ?? null, dist: st.dist ?? null, want: st.want ?? null,
        errs: st.item.flow?.map((v) => [v.ord, v.err, v.errFrom]) }));
      // MICRO-RITOCCHI-CHIARI p.3 (E.D., 14 Nov 2026) · a 3D extractor with a POINT
      // anchor is moved, not deleted: selected, G (Blender) or a drag of its
      // label carries it in the plane facing the camera; with Ctrl held it lands
      // on the surface under the pointer (the nearest hit). Click / Enter / the
      // release confirm, Esc / the right button give it back. The scene draws the
      // point where it goes; the document is written once, at the end (the
      // caller's `onMarkMoved`, one undo step).
      let markMove: { id: string; start: V3; cur: V3; plane: any; drag: boolean; moved: boolean } | null = null;
      let markClickSwallow = false;
      const markPointAt = (x: number, y: number, ctrl: boolean): V3 | null => {
        if (!markMove) return null;
        if (ctrl) {
          const h = hitsAt(x, y)[0];
          if (h) return [h.point.x, h.point.y, h.point.z];
        }
        ray.setFromCamera(ndcOf(x, y), camera);
        const p = new THREE.Vector3();
        return ray.ray.intersectPlane(markMove.plane, p) ? [p.x, p.y, p.z] : null;
      };
      const markMoveMove = (e: PointerEvent) => {
        if (!markMove) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        const p = markPointAt(e.clientX, e.clientY, e.ctrlKey);
        if (p) { markMove.cur = p; markMove.moved = true; }
        modalEl.classList.toggle("scn-modal-ctrl", e.ctrlKey);
      };
      const endMarkMove = (ok: boolean) => {
        const m = markMove;
        if (!m) return;
        markMove = null;
        const doc = renderer.domElement.ownerDocument;
        doc.removeEventListener("pointermove", markMoveMove, true);
        doc.removeEventListener("pointerdown", markMoveDown, true);
        doc.removeEventListener("pointerup", markMoveUp, true);
        controls.enabled = true;
        host.classList.remove("scn-mark-moving");
        modalEl.classList.add("hidden");
        if (ok && m.moved) opts.onMarkMoved?.(m.id, m.cur);
      };
      const markMoveDown = (e: PointerEvent) => {
        if (!markMove) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!markMove.drag) endMarkMove(e.button === 0);
      };
      const markMoveUp = (e: PointerEvent) => {
        if (!markMove?.drag) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        markClickSwallow = true;
        endMarkMove(true);
      };
      const startMarkMove = (drag: boolean): boolean => {
        const g = opts.markGrab?.();
        if (!g || markMove) return false;
        const n = new THREE.Vector3();
        camera.getWorldDirection(n);
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, new THREE.Vector3(g.at[0], g.at[1], g.at[2]));
        markMove = { id: g.id, start: g.at, cur: g.at, plane, drag, moved: false };
        const doc = renderer.domElement.ownerDocument;
        doc.addEventListener("pointermove", markMoveMove, true);
        doc.addEventListener("pointerdown", markMoveDown, true);
        doc.addEventListener("pointerup", markMoveUp, true);
        controls.enabled = false;
        host.classList.add("scn-mark-moving");
        modalEl.textContent = opts.markMoveHint ?? "Move";
        modalEl.classList.remove("hidden");
        return true;
      };
      (probe as Record<string, unknown>).__spaceMarkMove = () => (markMove ? { id: markMove.id, cur: markMove.cur, moved: markMove.moved } : null);
      // MICRO-VIEWER-UNICO p.4 · the marks: projected at every frame, a dot per
      // vertex, a line through them (closed for a plane), the name at the first
      let marksSig = "";
      const placeMarks = () => {
        const ms = opts.marks?.() ?? [];
        if (!ms.length) { if (marksSig) { marksEl.textContent = ""; markLabels.textContent = ""; marksSig = ""; } return; }
        const r = renderer.domElement.getBoundingClientRect();
        const W = r.width || w, H = r.height || h;
        const proj = (p: V3): { x: number; y: number } | null => {
          const v = new THREE.Vector3(p[0], p[1], p[2]).project(camera);
          if (!(v.z < 1)) return null;
          return { x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H };
        };
        const sig = ms.map((m) => `${m.id}:${m.vertices.length}:${m.selected ? 1 : 0}:${m.draft ? 1 : 0}:${m.ghost ? 1 : 0}:${m.est ? 1 : 0}:${m.path ? 1 : 0}:${m.label}`).join("|");
        if (sig !== marksSig) {
          marksSig = sig;
          marksEl.textContent = "";
          markLabels.textContent = "";
          for (const m of ms) {
            const g = document.createElementNS(MARKNS, "g");
            g.setAttribute("class", `scn-mark k-${m.kind}${m.selected ? " sel" : ""}${m.draft ? " draft" : ""}${m.ghost ? " ghost" : ""}${m.est ? " est" : ""}${m.path ? " path" : ""}`);
            g.dataset.mark = m.id;
            if (m.vertices.length > 1) {
              const pl = document.createElementNS(MARKNS, m.kind === "plane" ? "polygon" : "polyline");
              g.appendChild(pl);
            }
            for (let i = 0; i < (m.path ? 0 : m.vertices.length); i++) {
              const c = document.createElementNS(MARKNS, "circle");
              c.setAttribute("r", m.selected ? "5" : "4");
              g.appendChild(c);
            }
            marksEl.appendChild(g);
            if (!m.draft && m.label) {
              const l = document.createElement("button");
              l.type = "button";
              l.className = `scn-mark-label${m.selected ? " sel" : ""}${m.ghost ? " ghost" : ""}`;
              l.dataset.mark = m.id;
              l.textContent = m.label;
              l.addEventListener("pointerdown", (e) => {
                e.stopPropagation();
                // p.3 · the label of the point being moved is its handle: a drag carries it
                if (e.button !== 0 || opts.markGrab?.()?.id !== m.id) return;
                const x0 = e.clientX, y0 = e.clientY;
                const doc = l.ownerDocument;
                const mv = (ev: PointerEvent) => {
                  if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
                  doc.removeEventListener("pointermove", mv, true);
                  doc.removeEventListener("pointerup", up, true);
                  if (startMarkMove(true)) markMoveMove(ev);
                };
                const up = () => { doc.removeEventListener("pointermove", mv, true); doc.removeEventListener("pointerup", up, true); };
                doc.addEventListener("pointermove", mv, true);
                doc.addEventListener("pointerup", up, true);
              });
              l.addEventListener("click", (e) => { e.stopPropagation(); if (markClickSwallow) { markClickSwallow = false; return; } opts.onMark?.(m.id); });
              markLabels.appendChild(l);
            }
          }
        }
        const groups = [...marksEl.children] as SVGGElement[];
        const labs = [...markLabels.children] as HTMLElement[];
        let li = 0;
        const far = farOn();
        ms.forEach((m, k) => {
          const g = groups[k];
          if (!g) return;
          const pts = (markMove && markMove.id === m.id ? [markMove.cur] : m.vertices).map(proj);
          // MICRO-SP6 p.2 · a decorator far away (its object small on the screen)
          // fades and goes; the selected one, the one being traced or moved stay
          let alpha = 1;
          if (far && !m.selected && !m.draft && !(markMove && markMove.id === m.id) && m.vertices.length) {
            const sh = shareOfBox(markBox(m), W, H);
            alpha = farAlpha(sh);
            farSeen.set(`mark:${m.id}`, { share: sh, alpha });
          } else farSeen.delete(`mark:${m.id}`);
          const ok = pts.every(Boolean) && alpha > 0;
          const op = alpha < 1 ? String(alpha) : "";
          if (g.style.opacity !== op) g.style.opacity = op;
          g.style.display = ok ? "" : "none";
          if (ok) {
            const shape = g.querySelector("polyline, polygon");
            if (shape) shape.setAttribute("points", pts.map((q) => `${q!.x},${q!.y}`).join(" "));
            g.querySelectorAll("circle").forEach((c, i) => { c.setAttribute("cx", String(pts[i]!.x)); c.setAttribute("cy", String(pts[i]!.y)); });
          }
          if (!m.draft && m.label) {
            const l = labs[li++];
            if (l) {
              l.style.display = ok ? "" : "none";
              if (l.style.opacity !== op) l.style.opacity = op;
              if (ok) { l.style.left = `${pts[0]!.x}px`; l.style.top = `${pts[0]!.y}px`; }
            }
          }
        });
      };
      (probe as Record<string, unknown>).__spaceMarks = () => [...markLabels.children].map((e) => ({ id: (e as HTMLElement).dataset.mark,
        text: e.textContent, x: parseFloat((e as HTMLElement).style.left), y: parseFloat((e as HTMLElement).style.top), shown: (e as HTMLElement).style.display !== "none" }));
      // ── MICRO-PX1b · the preview and the handles ─────────────────────────
      let previewSig = "";
      const placePreview = () => {
        const pv = opts.preview?.() ?? null;
        const sig = pv?.sig ?? "";
        if (sig === previewSig) return;
        previewSig = sig;
        for (const c of [...previewGroup.children]) {
          previewGroup.remove(c);
          c.traverse((o: any) => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
        }
        if (!pv || !pv.indices.length) return;
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pv.positions, 3));
        g.setIndex(pv.indices);
        const shown = g.toNonIndexed();
        shown.computeVertexNormals();
        const mesh = new THREE.Mesh(shown, new THREE.MeshLambertMaterial({ color: new THREE.Color("#d9822b"), transparent: true,
          opacity: 0.38, depthWrite: false, side: THREE.DoubleSide }));
        mesh.renderOrder = 5;
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(g, 20), new THREE.LineBasicMaterial({ color: 0x7a3d00, transparent: true, opacity: 0.85 }));
        edges.renderOrder = 6;
        mesh.add(edges);
        mesh.position.set(pv.origin[0], pv.origin[1], pv.origin[2]);
        previewGroup.add(mesh);
        g.dispose();
      };
      (probe as Record<string, unknown>).__spacePreview = () => (previewSig ? { sig: previewSig, objects: previewGroup.children.length } : null);
      let handleDrag: { id: string; kind: SceneHandle["kind"]; start: V3; cur: V3; key: string | null; moved: boolean; x0: number; y0: number; plane: any; box: [V3, V3] | null; pending: { x: number; y: number } | null; axis?: { o: V3; d: V3 }; shift?: boolean } | null = null;
      /** MICRO-PX1c · the point of an axis nearest the ray under (x, y) */
      const axisAt = (x: number, y: number, ax: { o: V3; d: V3 }): V3 | null => {
        ray.setFromCamera(ndcOf(x, y), camera);
        const o = new THREE.Vector3(...ax.o), d = new THREE.Vector3(...ax.d).normalize();
        const r0 = ray.ray.origin, rd = ray.ray.direction;
        const w0 = o.clone().sub(r0);
        const a = d.dot(d), b = d.dot(rd), c = rd.dot(rd), dd = d.dot(w0), e2 = rd.dot(w0);
        const den = a * c - b * b;
        if (Math.abs(den) < 1e-12) return null;
        const t = (b * e2 - c * dd) / den;
        const p = o.clone().addScaledVector(d, t);
        return [p.x, p.y, p.z];
      };
      let handlesSig = "";
      const handleAt = (x: number, y: number, d = handleDrag): { p: V3; key: string | null } | { refused: Refusal } | null => {
        if (!d) return null;
        if (d.axis) { const p = axisAt(x, y, d.axis); return p ? { p, key: null } : null; }
        const h = hitsAt(x, y).find((q) => q.kind === "rm");
        if (h) return { p: arr(h.point), key: `rm:${h.id}` };
        ray.setFromCamera(ndcOf(x, y), camera);
        const p = new THREE.Vector3();
        const on = ray.ray.intersectPlane(d.plane, p) ? [p.x, p.y, p.z] as V3 : null;
        // MICRO-PT137 p.6 · the plane seen edge-on, or a landing far from the models: refused
        const no = landingRefused({ dir: arr(ray.ray.direction), normal: arr(d.plane.normal), point: on, start: d.start, eye: arr(ray.ray.origin), box: d.box });
        return no ? { refused: no } : { p: on!, key: null };
      };
      const handleMove = (e: PointerEvent) => {
        if (!handleDrag) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!handleDrag.moved && Math.hypot(e.clientX - handleDrag.x0, e.clientY - handleDrag.y0) < 4) return;
        if (!handleDrag.moved) { handleDrag.moved = true; opts.onHandle?.({ id: handleDrag.id, phase: "start", point: null, key: null }); }
        // once per frame: a ray on a heavy model at every event would stutter
        const first = !handleDrag.pending;
        handleDrag.pending = { x: e.clientX, y: e.clientY };
        if (!first) return;
        frameWin().requestAnimationFrame(() => {
          const d = handleDrag;
          if (!d?.pending) return;
          const at = handleAt(d.pending.x, d.pending.y, d);
          d.pending = null;
          // MICRO-PT137 p.6 · nowhere to land: the preview stays at the last good place
          if (!at || "refused" in at) return;
          d.cur = at.p;
          d.key = at.key;
          opts.onHandle?.({ id: d.id, phase: "move", point: at.p, key: at.key });
        });
      };
      const endHandle = (phase: "end" | "cancel", e?: PointerEvent) => {
        const d = handleDrag;
        if (!d) return;
        handleDrag = null;
        const doc = renderer.domElement.ownerDocument;
        doc.removeEventListener("pointermove", handleMove, true);
        doc.removeEventListener("pointerup", handleUp, true);
        frameWin().removeEventListener("keydown", handleKey, true);
        controls.enabled = true;
        host.classList.remove("scn-handle-moving");
        wakeScene(300);        // the draft goes (a renounced drag draws nothing else): the handles back in their place
        if (!d.moved) { if (phase === "end") opts.onHandle?.({ id: d.id, phase: "click", point: null, key: null, shift: !!d.shift }); return; }
        if (phase === "cancel") { opts.onHandle?.({ id: d.id, phase: "cancel", point: null, key: null }); return; }
        // the release's own place (the last frame's may be one behind)
        const at = e ? handleAt(e.clientX, e.clientY, d) : null;
        if (at && "refused" in at) { opts.onHandle?.({ id: d.id, phase: "cancel", point: null, key: null, refused: at.refused }); return; }
        opts.onHandle?.({ id: d.id, phase: "end", point: at?.p ?? d.cur, key: at ? at.key : d.key });
      };
      const handleUp = (e: PointerEvent) => { if (!handleDrag) return; e.preventDefault(); e.stopImmediatePropagation(); endHandle("end", e); };
      const handleKey = (e: KeyboardEvent) => { if (handleDrag && e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); endHandle("cancel"); } };
      const startHandle = (hd: SceneHandle, e: PointerEvent) => {
        if (handleDrag || hd.kind === "est") return;
        e.preventDefault();
        e.stopPropagation();
        const n = new THREE.Vector3();
        camera.getWorldDirection(n);
        const at = new THREE.Vector3(hd.p[0], hd.p[1], hd.p[2]);
        // off any model: a point of the plan (or a side's «+») slides on its
        // horizontal plane, a point of the head on the plane facing the camera
        const plane = hd.kind === "plan" || hd.kind === "mid" ? new THREE.Plane(new THREE.Vector3(0, 1, 0), -hd.p[1])
          : new THREE.Plane().setFromNormalAndCoplanarPoint(n, at);
        // the models drawn, measured once at the press (a heavy mesh at every move would stutter)
        const all = new THREE.Box3();
        for (const k of drawn.keys()) if (k.startsWith("rm:")) { const b = boxOfKey(k); if (b && !b.isEmpty()) all.union(b); }
        const box: [V3, V3] | null = all.isEmpty() ? null : [arr(all.min), arr(all.max)];
        handleDrag = { id: hd.id, kind: hd.kind, start: hd.p, cur: hd.p, key: null, moved: false, x0: e.clientX, y0: e.clientY, plane, box, pending: null, shift: e.shiftKey,
          ...(hd.axis ? { axis: hd.axis } : {}) };
        const doc = renderer.domElement.ownerDocument;
        doc.addEventListener("pointermove", handleMove, true);
        doc.addEventListener("pointerup", handleUp, true);
        // the window, before the scene's own keys (Esc gives the point back, not the tool)
        frameWin().addEventListener("keydown", handleKey, true);
        controls.enabled = false;
        host.classList.add("scn-handle-moving");
      };
      const placeHandles = () => {
        const hs = opts.handles?.() ?? [];
        const sig = hs.map((x) => `${x.id}:${x.kind}:${x.active ? 1 : 0}:${x.title ?? ""}:${x.cls ?? ""}`).join("|");
        if (sig !== handlesSig) {
          handlesSig = sig;
          handlesEl.textContent = "";
          for (const hd of hs) {
            const el = document.createElement("span");
            el.className = `scn-handle k-${hd.kind}${hd.active ? " act" : ""}${hd.cls ? ` ${hd.cls}` : ""}`;
            el.dataset.handle = hd.id;
            if (hd.title) el.title = hd.title;
            if (hd.kind === "mid") el.textContent = "+";
            if (hd.kind === "depth") el.textContent = "↕";
            el.addEventListener("pointerdown", (e) => { if (e.button === 0) { const cur = (opts.handles?.() ?? []).find((x) => x.id === hd.id); if (cur) startHandle(cur, e); } });
            handlesEl.appendChild(el);
          }
        }
        if (!hs.length) return;
        const r = renderer.domElement.getBoundingClientRect();
        const W = r.width || w, H = r.height || h;
        const els = [...handlesEl.children] as HTMLElement[];
        hs.forEach((hd, k) => {
          const el = els[k];
          if (!el) return;
          const p = handleDrag && handleDrag.id === hd.id && handleDrag.moved ? handleDrag.cur : hd.p;
          const v = new THREE.Vector3(p[0], p[1], p[2]).project(camera);
          const ok = v.z < 1 && Math.abs(v.x) <= 1.05 && Math.abs(v.y) <= 1.05;
          el.style.display = ok ? "" : "none";
          if (ok) { el.style.left = `${((v.x + 1) / 2) * W}px`; el.style.top = `${((1 - v.y) / 2) * H}px`; }
        });
      };
      (probe as Record<string, unknown>).__spaceHandles = () => [...handlesEl.children].map((e) => ({ id: (e as HTMLElement).dataset.handle,
        cls: (e as HTMLElement).className, x: parseFloat((e as HTMLElement).style.left), y: parseFloat((e as HTMLElement).style.top),
        shown: (e as HTMLElement).style.display !== "none" }));
      (probe as Record<string, unknown>).__spaceHandleDrag = () => (handleDrag ? { id: handleDrag.id, moved: handleDrag.moved, cur: handleDrag.cur } : null);
      let raf = 0;
      let frames = 0;
      let splatFrames = 0;
      // MICRO-OVERLAY-PER-FINESTRA p.2 · the frames of the window the canvas is
      // IN: a Space in a detached window keeps turning while the main page
      // (hidden, minimised) gets none
      const frameWin = (): Window => renderer.domElement.ownerDocument.defaultView ?? window;
      let rafWin: Window = window;
      // MICRO-PF3 (E.D., 1 Dec 2026: the Basilica's Space beside the Matrix,
      // «girare nel grafo era molto lento») · a STILL scene is not drawn again.
      // Measured: the tick drew every frame — 60 a second, 7 draw calls each,
      // 75–95 ms of script a second in WebKit (the app's engine) and the GPU's
      // share, with nothing changed and the camera still — and every frame of
      // the Matrix beside it paid for it. Now a frame is drawn when the camera
      // moved (its matrices, the canvas's size; the damping's last motions too),
      // an object was added or taken away (`sceneMut`), a tileset or the globe
      // is loading or flying (`busy`), a gesture, a passage, a modal or a drag is
      // under way, the app asked something (`wakeScene`: the handle's verbs, the
      // pointer and the keys on the Space), the statistics are shown — and once
      // a second whatever happens (`KEEP_MS`: a change nothing above saw, a
      // material set from outside, is late by a second at most). Splats are
      // always drawn (their sort is their own).
      const KEEP_MS = 1000;
      let wakeUntil = 0, drawnAt = 0, drawnMut = -1, rested = false;
      const camWas = new Float64Array(34);
      wakeScene = (ms = 400) => { const t = performance.now() + ms; if (t > wakeUntil) wakeUntil = t; };
      const camMoved = (): boolean => {
        camera.updateMatrixWorld();
        const a = camera.matrixWorld.elements, b = camera.projectionMatrix.elements;
        let moved = false;
        for (let i = 0; i < 16; i++) {
          if (camWas[i] !== a[i]) { camWas[i] = a[i]; moved = true; }
          if (camWas[16 + i] !== b[i]) { camWas[16 + i] = b[i]; moved = true; }
        }
        const cw = renderer.domElement.width, ch = renderer.domElement.height;
        if (camWas[32] !== cw || camWas[33] !== ch) { camWas[32] = cw; camWas[33] = ch; moved = true; }
        return moved;
      };
      const loading = (live: Live[]): boolean => !!(geo?.busy?.() || gis?.busy?.() || plgLayers?.busy?.() || simulation?.busy?.()) || live.some((l) => l.layer.busy());
      const restWake = (e: Event) => {
        if (e.type === "keydown" || e.type === "keyup") {
          const d = renderer.domElement.ownerDocument;
          if (!host.matches(":hover") && !host.contains(d.activeElement)) return;
        }
        wakeScene(e.type === "pointermove" ? 400 : 700);
      };
      const restEvents = ["pointerdown", "pointermove", "pointerup", "wheel", "gesturestart", "gesturechange", "contextmenu", "dblclick"];
      for (const ev of restEvents) host.addEventListener(ev, restWake, { capture: true, passive: true });
      const restDoc = renderer.domElement.ownerDocument;
      restDoc.addEventListener("keydown", restWake, true);
      restDoc.addEventListener("keyup", restWake, true);
      const restOff = () => {
        for (const ev of restEvents) host.removeEventListener(ev, restWake, true);
        restDoc.removeEventListener("keydown", restWake, true);
        restDoc.removeEventListener("keyup", restWake, true);
      };
      let restStats = { drawn: 0, rested: 0 };
      (probe as Record<string, unknown>).__spaceRest = () => ({ ...restStats, resting: rested, keepMs: KEEP_MS });
      // MICRO-PT29 (E.D., 9 Dec 2026: proxy and relief not moving together) · while the page draws the scene and a
      // worker the tiles (after the globe, a tileset or splats the page must draw: `draw.toPage`), the scene is drawn
      // with the camera the worker draws the tiles with in this frame (`RemoteEngine.drawnCamera`): measured, the
      // proxies ran one frame ahead of the relief at 60 FPS. A probe's `__EM_SPACE_SYNC__ = false` draws as before
      const syncCams = [new THREE.PerspectiveCamera(), new THREE.OrthographicCamera()];
      for (const c of syncCams) { c.matrixAutoUpdate = false; c.matrixWorldAutoUpdate = false; }
      let syncStats = { synced: 0, own: 0 };
      const syncedCamera = (): any => {
        const c = remote && (globalThis as { __EM_SPACE_SYNC__?: boolean }).__EM_SPACE_SYNC__ !== false && draw.state().thread === "page"
          ? remote.drawnCamera() : null;
        // a probe's record of the camera each frame of the page was drawn with (`__EM_SPACE_SYNC_LOG__`, an array)
        const log = (globalThis as { __EM_SPACE_SYNC_LOG__?: number[][] }).__EM_SPACE_SYNC_LOG__;
        if (log && log.length < 50000) log.push([performance.timeOrigin + performance.now(), c && c.ortho === !!camera.isOrthographicCamera ? c.seq ?? 0 : 0]);
        if (!c || c.ortho !== !!camera.isOrthographicCamera) { syncStats.own++; return camera; }
        const s = syncCams[c.ortho ? 1 : 0];
        s.matrixWorld.fromArray(c.mw);
        s.matrixWorldInverse.copy(s.matrixWorld).invert();
        s.position.setFromMatrixPosition(s.matrixWorld);
        s.projectionMatrix.fromArray(c.pm);
        s.projectionMatrixInverse.copy(s.projectionMatrix).invert();
        s.near = c.near; s.far = c.far; s.zoom = c.zoom;
        s.layers.mask = camera.layers.mask;
        syncStats.synced++;
        return s;
      };
      (probe as Record<string, unknown>).__spaceSync = () => ({ ...syncStats, on: (globalThis as { __EM_SPACE_SYNC__?: boolean }).__EM_SPACE_SYNC__ !== false });
      /** MICRO-PT31 · while the page draws, once a second: is its cause gone (splats, a tileset of the page's)? */
      let leaveAt = 0;
      const tick = () => {
        if (disposed) { restOff(); return; }
        rafWin = frameWin();
        raf = rafWin.requestAnimationFrame(tick);
        if (opts.paused?.()) return;
        const now0 = performance.now();
        if (now0 - leaveAt > 1000) { leaveAt = now0; const st = draw.state(); if (st.thread === "page" && !st.final && pageLeaves("nothing for the page")) wakeScene(300); }
        const live0 = liveLayers();
        const busy = loading(live0);
        if (!busy && !statsOn && !splatLayers.size && now0 >= wakeUntil && now0 - drawnAt < KEEP_MS && sceneMut.n === drawnMut
            && !anim && !modal && !handleDrag && !drag && !camMoved() && (opts.paleo?.()?.sig ?? "") === paleoSigDrawn
            && (opts.patterns?.()?.sig ?? "") === repSigDrawn
            // MICRO-PT16 · the extractors changed (lit, filtered, drawn, coloured): a frame
            // more — without it a resting scene kept the old drawing (PT14's strokes too)
            && (opts.extractors?.()?.sig ?? "") === extSigDrawn
            // MICRO-PT35 · the landscape units' footprints changed: a frame more
            && (opts.landFootprints?.()?.sig ?? "") === lfpSigDrawn) {
          restStats.rested++;
          if (!rested) {
            // the last word of the bars and the chip, as the scene stops
            rested = true;
            for (const l of live0) { l.bar.refresh(); for (const b of l.extra) b.refresh(); }
            if (live0.length) chipTick();
          }
          return;
        }
        rested = false;
        restStats.drawn++;
        if (busy) wakeScene(300);
        stepAnim(performance.now());
        // MICRO-GEOGLOBO · the globe moves the camera in its mode (its hands, a flight)
        if (geo) geo.update();
        if (gis) gis.update();
        if (plgLayers) plgLayers.update();
        if (simulation) simulation.update();
        if (!geo?.ownsPointer()) { level(); controls.update(); }
        const live = liveLayers();
        // MICRO-TILESET-CONTENITORE p.3 · the container's side at every frame, BEFORE the tiles
        // update (at 4 a second a tileset going away loaded 34 tiles, 17 MB, it would not show);
        // a tileset hidden by its container loads nothing (unless it is warming)
        altTick();
        for (const l of live) if (l.layer.object.visible || altWarming.has(l)) l.layer.update();
        // MICRO-PX7 · a streamed splat chooses its detail before the render
        for (const x of splatLayers.values()) if (x.layer.streamed && x.layer.object.parent && x.layer.object.visible !== false) x.layer.update(camera, renderer);
        // …and the models' opacity (Overlays ▸ «Modelli»), on every splat mesh,
        // a stream's too as its detail comes (a splat has no material to fade)
        if (splatLayers.size && ++splatFrames % 20 === 0) {
          const rmOp = val("s3_opacity_rm", 1);
          for (const x of splatLayers.values()) x.layer.object.traverse((o: any) => { if (typeof o.minRaycastOpacity === "number" && o.opacity !== rmOp) o.opacity = rmOp; });
        }
        if (live.length && ++frames % 20 === 0) { for (const l of live) { l.bar.refresh(); for (const b of l.extra) b.refresh(); } chipTick(); if (resting.size) trimResting(); }
        placePreview();
        // MICRO-PT9 · the palaeosurface, its points and cores
        placePaleo();
        // MICRO-PT14 · the extractors lit in the Space
        placeExtractors();
        // MICRO-PT35 · the footprints of the landscape units
        placeLandFootprints();
        // MICRO-PT7 · the patterns' forms and the members' fade, before the render
        placePatterns();
        // the camera moved in this frame (the damping, a passage, the globe's hands): a few more
        if (camMoved()) wakeScene(300);
        // MICRO-ME4 · the camera to the tiles' worker: it draws them under this frame
        if (remote) remote.flush(camera, renderer.domElement.clientWidth || w, renderer.domElement.clientHeight || h,
          renderer.getPixelRatio(), sceneCeilingMb(), val("s3_opacity_rm", 1));
        // MICRO-ME4 · a probe's `__EM_SPACE_NO_DRAW__`: the page draws nothing of the scene (to measure
        // what its own drawing costs beside the tiles' worker; never set by the app)
        if (!(globalThis as { __EM_SPACE_NO_DRAW__?: boolean }).__EM_SPACE_NO_DRAW__) renderer.render(scene, syncedCamera());
        drawnAt = performance.now();
        drawnMut = sceneMut.n;
        if (live.length) governTick(live);
        if (statsOn) { statFrames++; const n = performance.now(); if (n - statAt >= 500) readStats(n); }
        place();
        placeMarks();
        placeHandles();
        drawNav();
        // the flow of LOD, four times a second
        const now = performance.now();
        if (now - flowAt > 250) { flowAt = now; flowTick(); }
      };

      // ── the gestures (space-nav.ts: the table, written once) ─────────────
      const mac = isMacPlatform();
      const isTrackpad = trackpadClassifier();
      let down: { x: number; y: number; button: number } | null = null;
      /** MICRO-SPAZIO-3D-2 · a drag of the scene's own (`dragIntent`) */
      let drag: { intent: Exclude<DragIntent, null>; x0: number; y0: number; x: number; y: number; started: boolean;
                  point: V3 | null; shift: boolean; id: number } | null = null;
      let boxArmed = false;
      /** MICRO-SPAZIO-3D-3 · Shift+B zooms to the box, B selects in it (Blender) */
      let boxMode: "zoom" | "select" = "zoom";
      let boxStart: { x: number; y: number } | null = null;
      /** MICRO-MF05 · the lasso: armed (its answer), the polygon being drawn */
      let lassoDone: ((keys: string[], shift: boolean) => void) | null = null;
      let lassoPts: Array<{ x: number; y: number }> | null = null;
      const lassoEl = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      lassoEl.setAttribute("class", "scn-lasso");
      lassoEl.style.display = "none";
      const lassoPoly = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
      lassoEl.appendChild(lassoPoly);
      const disarmLasso = () => { lassoDone = null; lassoPts = null; lassoEl.style.display = "none"; host.classList.remove("scn-armed"); controls.enabled = true; };
      /** MICRO-SPAZIO-3D-3 · G / R / S on every selected object: each one's
       *  pose at the start, the pivot (its own origin when alone, else the
       *  median point of their boxes' centres, `medianPoint`) */
      type Target = { id: string; start: Pose; q0: any };
      /** MICRO-SPAZIO-3D-3 p.4 · «continuous grab», as Blender's: during the
       *  gesture the pointer is locked (Pointer Lock API) and the relative
       *  motions move a VIRTUAL pointer, which leaves by one edge of the 3D and
       *  comes back by the other; the value is read from the UNWRAPPED pointer
       *  (`mouse`), so it keeps growing. Where the lock is refused, the same
       *  sums from the motions the page still receives (to the screen's edge) */
      type Modal = { targets: Target[]; pivot: any; st: ModalState;
                     mouse0: { x: number; y: number } | null; mouse: { x: number; y: number } | null;
                     /** the virtual pointer, drawn: inside the 3D, wrapped */
                     vp: { x: number; y: number } | null; wraps: number;
                     /** R: the angle summed motion by motion (it survives a wrap) */
                     turned: number;
                     locked: boolean;
                     /** MICRO-SPAZIO-3D-3 p.5 · Ctrl held: G snaps to the faces, R and S step */
                     ctrl: boolean;
                     /** the lowest point of the objects' box along the up (three's y), at the start */
                     bottom: any;
                     /** the face under the pointer the last motion snapped to */
                     snapped: { point: V3; normal: V3; ms: number } | null };
      let modal: Modal | null = null;
      let lastMouse: { x: number; y: number } | null = null;
      const pickSketch = (id: string | null) => {
        sketchSel = id;
        sketchSet = new Set(id ? [id] : []);
        syncSketches();
        opts.onPickSketch?.(id);
      };
      const showModal = () => {
        modalEl.classList.toggle("hidden", !modal);
        if (modal) {
          // MICRO-SPAZIO-3D-3 p.4b · «Sposta · piano XY · D …», as Blender's header
          const dl0 = modalDelta();
          // snapped: the constraint's place says it («Sposta · aggancio alla faccia · D …»)
          const words = dl0?.kind === "snap" && opts.texts.modalWords && opts.texts.snapFace ? { ...opts.texts.modalWords, free: opts.texts.snapFace } : opts.texts.modalWords;
          modalEl.textContent = `${modalHeader(dl0?.kind === "snap" ? { ...modal.st, axis: null } : modal.st, headerValues(dl0), words, opts.texts.num)}`
            + `${modal.ctrl && dl0?.kind !== "snap" && modal.st.mode !== "grab" && opts.texts.snapStep ? ` · ${opts.texts.snapStep}` : ""}`
            + `${opts.texts.modalHint ? ` · ${opts.texts.modalHint}` : ""}`;
          modalEl.dataset.label = modalLabel(modal.st);
        }
        drawGuides();
      };
      /** the virtual pointer and the gesture's guides (a dashed line from the
       *  pivot to the pointer, as Blender's R and S), in the 3D's pixels */
      const guides = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      guides.setAttribute("class", "scn-guides");
      const vptr = document.createElement("div");
      vptr.className = "scn-vptr hidden";
      const drawGuides = () => {
        guides.textContent = "";
        vptr.classList.toggle("hidden", !modal?.vp);
        host.classList.toggle("scn-modal-on", !!modal);
        if (!modal) return;
        const r = renderer.domElement.getBoundingClientRect();
        const pv = toScreen(modal.pivot);
        const vp = modal.vp;
        if (vp) { vptr.style.left = `${vp.x - r.left}px`; vptr.style.top = `${vp.y - r.top}px`; }
        const NS = "http://www.w3.org/2000/svg";
        if (pv && vp && modal.st.mode !== "grab") {
          const l = document.createElementNS(NS, "line");
          l.setAttribute("x1", String(pv.x - r.left)); l.setAttribute("y1", String(pv.y - r.top));
          l.setAttribute("x2", String(vp.x - r.left)); l.setAttribute("y2", String(vp.y - r.top));
          l.setAttribute("class", "g-pivot");
          guides.appendChild(l);
        }
        for (const g of axisGuides()) {
          const l = document.createElementNS(NS, "line");
          l.setAttribute("x1", String(g.a.x - r.left)); l.setAttribute("y1", String(g.a.y - r.top));
          l.setAttribute("x2", String(g.b.x - r.left)); l.setAttribute("y2", String(g.b.y - r.top));
          l.setAttribute("stroke", g.colour);
          l.setAttribute("class", "g-axis");
          guides.appendChild(l);
        }
      };
      /** MICRO-SPAZIO-3D-3 p.4b · the constraint's frame: Blender's X Y Z in
       *  three's axes, global or the ACTIVE object's own (the letter twice) */
      const AX_COLOUR: Record<"x" | "y" | "z", string> = { x: "#ff3352", y: "#8bdc00", z: "#2890ff" };
      const refQ = () => (modal ? modal.targets[modal.targets.length - 1].q0 : new THREE.Quaternion());
      const axVec = (ax: "x" | "y" | "z", local: boolean) => {
        const a = v3(AXIS_VECTOR[ax]);
        return local ? a.applyQuaternion(refQ()).normalize() : a;
      };
      /** the coloured lines of the constrained axes through the pivot (Blender:
       *  X red, Y green, Z blue): one axis, or the two of a plane */
      const axisGuides = (): Array<{ a: { x: number; y: number }; b: { x: number; y: number }; colour: string }> => {
        if (!modal || !modal.st.axis) return [];
        const pv = toScreen(modal.pivot);
        if (!pv) return [];
        const out: Array<{ a: { x: number; y: number }; b: { x: number; y: number }; colour: string }> = [];
        for (const ax of freeAxes(modal.st)) {
          const q = toScreen(modal.pivot.clone().addScaledVector(axVec(ax, !!modal.st.local), Math.max(0.05, pxWorld(modal.pivot) * 40)));
          if (!q) continue;
          const dx = q.x - pv.x, dy = q.y - pv.y, l = Math.hypot(dx, dy);
          if (l < 1e-6) continue;
          const ux = dx / l, uy = dy / l, L = 4000;
          out.push({ a: { x: pv.x - ux * L, y: pv.y - uy * L }, b: { x: pv.x + ux * L, y: pv.y + uy * L }, colour: AX_COLOUR[ax] });
        }
        return out;
      };
      /** what the gesture does now, in three's axes: a move, a turn about an
       *  axis through the pivot, a scale from the pivot along the frame's axes */
      type Delta = { kind: "grab"; d: any } | { kind: "rotate"; axis: any; angle: number }
                 | { kind: "scale"; fb: Record<"x" | "y" | "z", number> }
                 /** p.5 · laid on a face: the box's lowest point on the hit, turned by `q` (aligned to the normal) */
                 | { kind: "snap"; at: any; q: any | null };
      /**
       * MICRO-SPAZIO-3D-3 p.5 · the face under the pointer, as Blender's «Face»
       * snap held with Ctrl: the surfaces of the OTHER objects — models,
       * proxies, sketches, and the tileset's tiles as they are drawn (only the
       * visible ones: `traverseVisible`); the objects moved and their children
       * are out of the ray.
       */
      const snapFace = (pt: { x: number; y: number }, probeOnly = false): { point: any; normal: any; n?: number } | null => {
        if (!modal && !probeOnly) return null;
        const t0 = performance.now();
        const moved = new Set((modal?.targets ?? []).map((t) => modalObject(t.id)).filter(Boolean));
        const out = (o: any) => { for (let x = o; x; x = x.parent) if (moved.has(x)) return true; return false; };
        const cands: any[] = [];
        for (const o of pickables) if (o.visible !== false && !out(o)) cands.push(o);
        if (sketchGroup.visible) for (const m of sketchMeshes.values()) if (m.visible && !moved.has(m)) cands.push(m);
        for (const l of liveLayers()) if (l.layer.object.visible) l.layer.object.traverseVisible((o: any) => { if (o.isMesh) cands.push(o); });
        ray.setFromCamera(ndcOf(pt.x, pt.y), camera);
        const hh = ray.intersectObjects(cands, false)[0];
        snapMs.push(performance.now() - t0);
        if (snapMs.length > 600) snapMs.shift();
        if (probeOnly) return hh ? { point: hh.point, normal: hh.face?.normal, n: cands.length } : { point: null, normal: null, n: cands.length };
        if (!hh) return null;
        const n = hh.face?.normal ? hh.face.normal.clone().transformDirection(hh.object.matrixWorld).normalize() : new THREE.Vector3(0, 1, 0);
        if (n.dot(ray.ray.direction) > 0) n.negate();      // the face seen, not its back
        return { point: hh.point.clone(), normal: n };
      };
      const snapMs: number[] = [];
      /** a page point's ray, met with the constraint (the line of an axis, the
       *  plane that excludes one, else the view's plane), through the pivot */
      const onConstraint = (pt: { x: number; y: number }, st: ModalState, pivot: any): any | null => {
        ray.setFromCamera(ndcOf(pt.x, pt.y), camera);
        const O = ray.ray.origin, r = ray.ray.direction;
        if (st.axis && !st.plane) {
          const a = axVec(st.axis, !!st.local);
          const w0 = new THREE.Vector3().subVectors(pivot, O);
          const b = a.dot(r), d = a.dot(w0), e = r.dot(w0);
          const den = 1 - b * b;
          if (Math.abs(den) < 1e-9) return null;
          return pivot.clone().addScaledVector(a, (b * e - d) / den);
        }
        const n = st.axis ? axVec(st.axis, !!st.local) : new THREE.Vector3().subVectors(controls.target, camera.position).normalize();
        const den = r.dot(n);
        if (Math.abs(den) < 1e-9) return null;
        const t = new THREE.Vector3().subVectors(pivot, O).dot(n) / den;
        return O.clone().addScaledVector(r, t);
      };
      /** the move, from the screen's (the view's plane) when a ray grazes the constraint */
      const viewMove = (pivot: any) => {
        const dx = modal!.mouse!.x - modal!.mouse0!.x, dy = modal!.mouse!.y - modal!.mouse0!.y;
        const k = pxWorld(pivot);
        const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
        const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
        return right.multiplyScalar(dx * k).add(up.multiplyScalar(-dy * k));
      };
      const modalDelta = (): Delta | null => {
        if (!modal) return null;
        const st = modal.st;
        const v = modalValue(st);
        const pivot = modal.pivot;
        const local = !!st.local;
        if (st.mode === "grab" && modal.ctrl && v == null && (modal.vp ?? modal.mouse)) {
          const f = snapFace(modal.vp ?? modal.mouse!);
          if (f) {
            modal.snapped = { point: arr(f.point), normal: arr(f.normal), ms: snapMs[snapMs.length - 1] ?? 0 };
            const q = opts.snapAlign?.() ? new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), f.normal) : null;
            return { kind: "snap", at: f.point, q };
          }
        }
        if (modal.snapped && !(st.mode === "grab" && modal.ctrl)) modal.snapped = null;
        if (st.mode === "grab") {
          if (v != null) {
            // a number: along the axis (X when none), or along both of a plane's
            const d = new THREE.Vector3();
            for (const ax of st.axis ? freeAxes(st) : ["x" as const]) d.addScaledVector(axVec(ax, local), v);
            return { kind: "grab", d };
          }
          if (!modal.mouse0 || !modal.mouse) return { kind: "grab", d: new THREE.Vector3() };
          const p0 = onConstraint(modal.mouse0, st, pivot), p1 = onConstraint(modal.mouse, st, pivot);
          if (p0 && p1) {
            const d = p1.sub(p0);
            // the plane's normal (or the line's) is kept exact: no drift from the ray's sums
            if (st.axis && st.plane) { const n = axVec(st.axis, local); d.addScaledVector(n, -d.dot(n)); }
            return { kind: "grab", d };
          }
          let d = viewMove(pivot);
          if (st.axis && !st.plane) { const a = axVec(st.axis, local); d = a.multiplyScalar(d.dot(a)); }
          else if (st.axis) { const n = axVec(st.axis, local); d.addScaledVector(n, -d.dot(n)); }
          return { kind: "grab", d };
        }
        if (st.mode === "rotate") {
          // about the axis — or the normal of the plane that excludes it — Z when none
          const axis = axVec(st.axis ?? "z", local && !!st.axis);
          if (v != null) return { kind: "rotate", axis, angle: (v * Math.PI) / 180 };
          if (!modal.mouse0 || !modal.mouse) return { kind: "rotate", axis, angle: 0 };
          // the angle summed motion by motion: a wrapped pointer keeps turning;
          // Ctrl: in steps of 5°, as Blender's increment snap
          const ang = -modal.turned;
          return { kind: "rotate", axis, angle: modal.ctrl ? Math.round(ang / ((5 * Math.PI) / 180)) * ((5 * Math.PI) / 180) : ang };
        }
        let f = v;
        if (f == null) {
          if (!modal.mouse0 || !modal.mouse) f = 1;
          else {
            const centre = toScreen(pivot) ?? modal.mouse0;
            const r0 = Math.hypot(modal.mouse0.x - centre.x, modal.mouse0.y - centre.y) || 1;
            f = Math.hypot(modal.mouse.x - centre.x, modal.mouse.y - centre.y) / r0;
            // Ctrl: in steps of 0.1
            if (modal.ctrl) f = Math.round(f * 10) / 10;
          }
        }
        const free = new Set(freeAxes(st));
        return { kind: "scale", fb: { x: free.has("x") ? f : 1, y: free.has("y") ? f : 1, z: free.has("z") ? f : 1 } };
      };
      /** a target's pose under the delta, about the pivot */
      const poseUnder = (t: Target, dl: Delta, pivot: any): Pose => {
        const p0 = v3(t.start.position);
        if (dl.kind === "grab") return { ...t.start, position: arr(p0.add(dl.d)) };
        if (dl.kind === "snap") {
          // the objects' lowest point on the face; with «Allinea alla normale»
          // their up turned onto the face's normal, about that point
          const rel = p0.sub(modal!.bottom);
          if (!dl.q) return { ...t.start, position: arr(rel.add(dl.at)) };
          const e = new THREE.Euler().setFromQuaternion(dl.q.clone().multiply(t.q0), "XYZ");
          return { ...t.start, position: arr(rel.applyQuaternion(dl.q).add(dl.at)), rotation: [e.x, e.y, e.z] };
        }
        if (dl.kind === "rotate") {
          const q = new THREE.Quaternion().setFromAxisAngle(dl.axis, dl.angle);
          const pos = p0.sub(pivot).applyQuaternion(q).add(pivot);
          const e = new THREE.Euler().setFromQuaternion(q.clone().multiply(t.q0), "XYZ");
          return { ...t.start, position: arr(pos), rotation: [e.x, e.y, e.z] };
        }
        // the place scaled from the pivot along the frame's axes; the object's
        // own scale by its components (Blender's X Y Z are three's x z y)
        const local = !!modal?.st.local;
        const rel = p0.sub(pivot);
        const pos = pivot.clone();
        for (const ax of ["x", "y", "z"] as const) { const b = axVec(ax, local); pos.addScaledVector(b, rel.dot(b) * dl.fb[ax]); }
        const sc: V3 = [...t.start.scale] as V3;
        for (const ax of ["x", "y", "z"] as const) sc[AXIS_INDEX[ax]] *= dl.fb[ax];
        return { ...t.start, position: arr(pos), scale: sc };
      };
      /** the header's numbers, in Blender's axes: the move, the angle, the factors */
      const headerValues = (dl: Delta | null): number[] => {
        if (!dl) return [0, 0, 0];
        if (dl.kind === "grab") return threeToBlender(arr(dl.d)).map((x) => x || 0);
        if (dl.kind === "rotate") return [(dl.angle * 180) / Math.PI];
        if (dl.kind === "snap") return threeToBlender(arr(dl.at.clone().sub(modal!.bottom))).map((x) => x || 0);
        return [dl.fb.x, dl.fb.y, dl.fb.z];
      };
      const modalApply = () => {
        if (!modal) return;
        const dl = modalDelta();
        if (dl) for (const t of modal.targets) { const m = modalObject(t.id); if (m) setPose(m, poseUnder(t, dl, modal.pivot)); }
        showModal();
      };
      /** the object G / R / S moves: the sketch selected, else the selected
       *  proxy or model (MICRO-SPAZIO-3D-2: its transform is in the data) */
      const modalObject = (id: string): any => (id.startsWith("sketch:") ? sketchMeshes.get(id.slice(7)) : roots.get(id));
      /** s3Dgraphy node datamodel 1.6.31 · the box of an object's meshes in its
       *  OWN frame (the file's), null when nothing is loaded (a tileset) */
      const localBox = (obj: any): any | null => {
        if (!obj) return null;
        const box = new THREE.Box3();
        obj.updateMatrixWorld(true);
        const inv = obj.matrixWorld.clone().invert();
        obj.traverse((o: any) => {
          if (!o.isMesh || !o.geometry || o.userData.edges) return;
          if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
          box.union(o.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)));
        });
        return box.isEmpty() ? null : box;
      };
      /** …its centre in the data's axes (Blender's, Z up): the default PIVOT */
      const localCentre = (id: string): V3 | null => {
        const b = localBox(modalObject(id));
        return b ? threeToBlender(arr(b.getCenter(new THREE.Vector3()))) : null;
      };
      const pinnedSaid = new Set<string>();
      const movable = (k: string): boolean => {
        // p.4 · a closed padlock: the object stays where it is (said once per gesture)
        if (opts.pinned?.().has(k)) { if (!pinnedSaid.has(k)) { pinnedSaid.add(k); opts.onPinned?.(k); } return false; }
        if (k.startsWith("sketch:")) return ov("s3_sketches") && sketchMeshes.has(k.slice(7));
        return roots.has(k) && !roots.get(k).userData.tiles && !locked().has(k);
      };
      const startModalOn = (mode: ModalMode) => {
        pinnedSaid.clear();
        let ids: string[];
        if (opts.transformTargets) ids = opts.transformTargets().filter(movable);
        else if (sketchSel && ov("s3_sketches")) ids = [`sketch:${sketchSel}`];
        else { const k = opts.transformTarget?.() ?? null; ids = k && movable(k) ? [k] : []; }
        if (!ids.length) return false;
        const targets: Target[] = [];
        for (const id of ids) {
          const m = modalObject(id);
          if (m) targets.push({ id, start: poseOf(m), q0: m.quaternion.clone() });
        }
        if (!targets.length) return false;
        // alone: the centre of its box (s3Dgraphy 1.6.31: the PIVOT of the data
        // — the origin of a survey's file lies 494 m under Templu Mare's podium),
        // a sketch its origin, as Blender; several: the median point of their boxes
        let pivot: any;
        if (targets.length === 1) {
          const m0 = modalObject(targets[0].id);
          const lb = targets[0].id.startsWith("sketch:") ? null : localBox(m0);
          pivot = lb ? m0.localToWorld(lb.getCenter(new THREE.Vector3())) : v3(targets[0].start.position);
        }
        else {
          const mp = medianPoint(targets.map((t) => arr(new THREE.Box3().setFromObject(modalObject(t.id)).getCenter(new THREE.Vector3()))));
          pivot = mp ? v3(mp) : v3(targets[0].start.position);
        }
        const all = new THREE.Box3();
        for (const t of targets) all.expandByObject(modalObject(t.id));
        const bc = all.getCenter(new THREE.Vector3());
        modal = { targets, pivot, st: startModal(mode), mouse0: lastMouse, mouse: lastMouse,
                  vp: lastMouse ? { ...lastMouse } : null, wraps: 0, turned: 0, locked: false,
                  ctrl: false, bottom: new THREE.Vector3(bc.x, all.min.y, bc.z), snapped: null };
        modalClient = lastMouse ? { ...lastMouse } : null;
        controls.enabled = false;
        lockPointer();
        gizmo?.setMode?.(mode === "grab" ? "translate" : mode === "rotate" ? "rotate" : "scale");
        showModal();
        return true;
      };
      const endModal = (confirm: boolean) => {
        if (!modal) return;
        // the last motions of the frame, not yet applied (they coalesce per frame)
        if (confirm) modalApply();
        const out: Array<{ key: string; pose: Pose; pivot?: V3 | null }> = [];
        for (const t of modal.targets) {
          const m = modalObject(t.id);
          if (!m) continue;
          if (!confirm) setPose(m, t.start);
          if (t.id.startsWith("sketch:")) {
            const sid = t.id.slice(7);
            updateSketch(sid, poseOf(m), true);
            if (confirm) out.push({ key: t.id, pose: poseOf(m) });
          } else if (confirm) out.push({ key: t.id, pose: poseOf(m), pivot: localCentre(t.id) });
        }
        modal = null;
        controls.enabled = true;
        unlockPointer();
        showModal();
        // one gesture, one step: the caller writes every transform at once
        if (confirm && out.length) {
          if (opts.onTransformMany) opts.onTransformMany(out);
          else for (const o of out) {
            if (o.key.startsWith("sketch:")) opts.onSketchChange?.(o.key.slice(7));
            else opts.onTransform?.(o.key, o.pose, o.pivot ?? null);
          }
        } else syncSketches();
      };
      probe.__spaceModal = () => (modal ? modalLabel(modal.st) : null);
      /** the axis whose screen direction is nearest to the motion so far */
      const nearestAxis = () => {
        if (!modal || !modal.mouse0 || !modal.mouse) return;
        const mx = modal.mouse.x - modal.mouse0.x, my = modal.mouse.y - modal.mouse0.y;
        const ml = Math.hypot(mx, my);
        if (ml < 2) return;
        const pv = toScreen(modal.pivot);
        if (!pv) return;
        let best: "x" | "y" | "z" | null = null, bc = -1;
        for (const ax of ["x", "y", "z"] as const) {
          const q = toScreen(modal.pivot.clone().addScaledVector(axVec(ax, false), Math.max(0.05, pxWorld(modal.pivot) * 40)));
          if (!q) continue;
          const dx = q.x - pv.x, dy = q.y - pv.y, l = Math.hypot(dx, dy);
          if (l < 1e-6) continue;
          const c = Math.abs((dx * mx + dy * my) / (l * ml));
          if (c > bc) { bc = c; best = ax; }
        }
        if (!best) return;
        modal.st = modal.st.axis === best && !modal.st.plane && modal.st.chosen ? { ...modal.st, axis: null, plane: false, local: false, chosen: false }
          : { ...modal.st, axis: best, plane: false, local: false, chosen: true };
        modalApply();
      };
      /** the probes' view of a continuous gesture: the lock, the virtual pointer, its wraps, the targets' poses */
      (probe as Record<string, unknown>).__spaceModalState = () => (modal ? { label: modalLabel(modal.st), locked: modal.locked,
        lockElement: document.pointerLockElement === renderer.domElement, vp: modal.vp, wraps: modal.wraps, mouse: modal.mouse,
        poses: modal.targets.map((t) => ({ id: t.id, pose: modalObject(t.id) ? poseOf(modalObject(t.id)) : null })) } : null);
      (probe as Record<string, unknown>).__spaceLockLog = () => lockLog.slice();
      (probe as Record<string, unknown>).__spaceSnapProbe = (x: number, y: number) => { const f = snapFace({ x, y }, true); return f ? { hit: f.point ? arr(f.point) : null, candidates: f.n } : null; };
      (probe as Record<string, unknown>).__spaceSnap = () => ({ snapped: modal?.snapped ?? null, ms: snapMs.slice() });

      // ── MICRO-SPAZIO-3D-3 p.4 · the pointer lock of a gesture ─────────────
      const lockLog: string[] = [];
      let modalClient: { x: number; y: number } | null = null;
      let lockWanted = false;
      const lockPointer = () => {
        lockWanted = true;
        const el = renderer.domElement as HTMLCanvasElement & { requestPointerLock?: (o?: unknown) => unknown };
        if (typeof el.requestPointerLock !== "function") { lockLog.push("no-api"); return; }
        try {
          const r = el.requestPointerLock({ unadjustedMovement: false }) as Promise<void> | undefined;
          if (r && typeof (r as Promise<void>).then === "function")
            (r as Promise<void>).then(() => lockLog.push("granted"), (err: unknown) => lockLog.push(`refused: ${String((err as Error)?.name ?? err)}`));
        } catch (err) { lockLog.push(`threw: ${String((err as Error)?.name ?? err)}`); }
      };
      const unlockPointer = () => {
        lockWanted = false;
        if (document.pointerLockElement === renderer.domElement) document.exitPointerLock?.();
      };
      const onLockChange = () => {
        const mine = document.pointerLockElement === renderer.domElement;
        if (modal) modal.locked = mine;
        lockLog.push(mine ? "locked" : "unlocked");
        // the browser takes the lock back on Esc (and eats the key): the gesture is cancelled
        if (!mine && modal && lockWanted) { lockWanted = false; endModal(false); }
      };
      const onLockError = () => { lockLog.push("pointerlockerror"); };
      document.addEventListener("pointerlockchange", onLockChange);
      document.addEventListener("pointerlockerror", onLockError);
      /** a motion of the gesture: relative when locked (or when the page gives
       *  `movementX`), the virtual pointer wrapped inside the 3D */
      const modalMove = (e: PointerEvent) => {
        if (!modal) return;
        modal.ctrl = e.ctrlKey;
        const r = renderer.domElement.getBoundingClientRect();
        const mx = Number.isFinite(e.movementX) ? e.movementX : 0, my = Number.isFinite(e.movementY) ? e.movementY : 0;
        const prev = modal.mouse ?? { x: e.clientX, y: e.clientY };
        // the motion: the event's own when locked (the only thing there is),
        // else the page position's difference — exact, where movementX is
        // rounded to the screen's pixels and drifts from the pointer
        const fromClient = modalClient ? { x: e.clientX - modalClient.x, y: e.clientY - modalClient.y } : { x: 0, y: 0 };
        modalClient = { x: e.clientX, y: e.clientY };
        const rel = document.pointerLockElement === renderer.domElement ? { x: mx, y: my } : fromClient;
        const next = { x: prev.x + rel.x, y: prev.y + rel.y };
        if (!modal.mouse0) modal.mouse0 = { ...next };
        // R: the angle summed, about the pivot's place on screen
        const pv = toScreen(modal.pivot);
        if (pv) {
          let da = Math.atan2(next.y - pv.y, next.x - pv.x) - Math.atan2(prev.y - pv.y, prev.x - pv.x);
          if (da > Math.PI) da -= 2 * Math.PI; else if (da < -Math.PI) da += 2 * Math.PI;
          modal.turned += da;
        }
        modal.mouse = next;
        // the virtual pointer: the unwrapped one brought back inside the 3D
        const W = Math.max(1, r.width), H = Math.max(1, r.height);
        const wx = r.left + ((((next.x - r.left) % W) + W) % W), wy = r.top + ((((next.y - r.top) % H) + H) % H);
        modal.wraps = Math.round(Math.abs(Math.floor((next.x - r.left) / W)) + Math.abs(Math.floor((next.y - r.top) / H)));
        modal.vp = { x: wx, y: wy };
        lastMouse = modal.vp;
        // one application per frame: the motions of a frame coalesce (the
        // snap's raycast is the costly part, measured on a tileset's tile)
        if (!modalQueued) { modalQueued = true; requestAnimationFrame(() => { modalQueued = false; modalApply(); }); }
      };
      let modalQueued = false;

      const onDown = (e: PointerEvent) => {
        if (geo?.ownsPointer()) return;   // MICRO-GEOGLOBO · the globe's hands
        // MICRO-SEG14 p.1 · the person's hand ends a flight where it is
        if (anim?.fly) finishAnim();
        lastMouse = { x: e.clientX, y: e.clientY };
        // the capture phase, before OrbitControls and the gizmo: a modal's click
        // and a box's drag are not an orbit
        if (modal) {
          e.preventDefault();
          e.stopImmediatePropagation();
          // MICRO-SPAZIO-3D-3 p.4b · the middle button chooses the axis nearest
          // to the motion, as Blender (again: none); the orbit is not active here
          if (e.button === 1) { nearestAxis(); down = null; return; }
          endModal(e.button === 0);
          down = null;
          return;
        }
        if (boxArmed && e.button === 0) {
          e.preventDefault();
          e.stopImmediatePropagation();
          boxStart = { x: e.clientX, y: e.clientY };
          controls.enabled = false;
          // MICRO-PT128 · as the lasso: the box keeps the pointer when it crosses
          // a bar over the view (the edit mode's), or it stops at its edge
          try { renderer.domElement.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer */ }
          return;
        }
        if (lassoDone && e.button === 0) {
          e.preventDefault();
          e.stopImmediatePropagation();
          lassoPts = [{ x: e.clientX, y: e.clientY }];
          controls.enabled = false;
          try { renderer.domElement.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer */ }
          return;
        }
        down = { x: e.clientX, y: e.clientY, button: e.button };
        // MICRO-SPAZIO-3D-2 · the mouse as Blender's; a touch is the controls'
        if (e.pointerType === "touch") return;
        if (e.button === 1) {
          e.preventDefault();                       // no autoscroll, no paste
          if (!getNav().middleSeen) opts.onMiddleSeen?.();
        }
        const intent = dragIntent({ button: e.button, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, altKey: e.altKey },
          { emulate3: getNav().emulate3, leftSelects: getNav().leftSelects, leftPans: getNav().leftPans });
        // a press on the gizmo is the gizmo's
        if (intent && !(gizmo && (gizmo.axis || gizmo.dragging))) {
          drag = { intent, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, started: false,
                   point: intent === "zoom" || intent === "pan" ? pointAt(e.clientX, e.clientY).p : null, shift: e.shiftKey, id: e.pointerId };
          if (e.button === 1 || (e.button === 0 && e.altKey)) e.stopImmediatePropagation();
        }
      };
      const onMove = (e: PointerEvent) => {
        if (geo?.ownsPointer()) return;   // MICRO-GEOGLOBO · the globe's hands
        // MICRO-SPAZIO-3D-3 · a gesture's motions are the document's (modalMove)
        if (modal) return;
        lastMouse = { x: e.clientX, y: e.clientY };
        if (drag && !gizmoDragging) {
          const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
          if (!drag.started && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > DRAG_PX) {
            drag.started = true;
            try { renderer.domElement.setPointerCapture(drag.id); } catch { /* a synthetic pointer */ }
          }
          if (drag.started) {
            if (drag.intent === "orbit") orbitBy(dx, dy);
            else if (drag.intent === "pan") panBy(dx, dy, drag.point);
            else if (drag.intent === "zoom" && drag.point) zoomToward(drag.point, dragZoomFactor(dy));
            else if (drag.intent === "box-select") {
              const r = host.getBoundingClientRect();
              boxEl.style.left = `${Math.min(drag.x0, e.clientX) - r.left}px`;
              boxEl.style.top = `${Math.min(drag.y0, e.clientY) - r.top}px`;
              boxEl.style.width = `${Math.abs(e.clientX - drag.x0)}px`;
              boxEl.style.height = `${Math.abs(e.clientY - drag.y0)}px`;
              boxEl.classList.remove("hidden");
              boxEl.classList.add("select");
            }
          }
          drag.x = e.clientX;
          drag.y = e.clientY;
        }
        if (lassoPts) {
          const last = lassoPts[lassoPts.length - 1];
          if (Math.hypot(e.clientX - last.x, e.clientY - last.y) >= 3) lassoPts.push({ x: e.clientX, y: e.clientY });
          const r = host.getBoundingClientRect();
          lassoPoly.setAttribute("points", lassoPts.map((p) => `${p.x - r.left},${p.y - r.top}`).join(" "));
          lassoEl.style.display = "";
        }
        if (boxStart) {
          const r = host.getBoundingClientRect();
          const x0 = Math.min(boxStart.x, e.clientX) - r.left, y0 = Math.min(boxStart.y, e.clientY) - r.top;
          boxEl.style.left = `${x0}px`;
          boxEl.style.top = `${y0}px`;
          boxEl.style.width = `${Math.abs(e.clientX - boxStart.x)}px`;
          boxEl.style.height = `${Math.abs(e.clientY - boxStart.y)}px`;
          boxEl.classList.remove("hidden");
        }
        // MICRO-PT14 · a tool armed over the extractors: the one it would snap to, said
        if (!drag && extEls.length && opts.toolArmed?.()) extHover(e.clientX, e.clientY);
        // MICRO-PX1b · a tool drawing: the elastic side follows the pointer on a horizontal plane
        if (!drag && opts.onToolHover) {
          const hp = opts.hoverPlane?.() ?? null;
          const a = hp ? null : opts.hoverAnchor?.() ?? null;
          if (hp) {
            ray.setFromCamera(ndcOf(e.clientX, e.clientY), camera);
            const p = new THREE.Vector3();
            const pln = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(...hp.n).normalize(), new THREE.Vector3(...hp.o));
            opts.onToolHover(ray.ray.intersectPlane(pln, p) ? [p.x, p.y, p.z] : null,
              { o: [ray.ray.origin.x, ray.ray.origin.y, ray.ray.origin.z], d: [ray.ray.direction.x, ray.ray.direction.y, ray.ray.direction.z] });
          } else if (a) {
            ray.setFromCamera(ndcOf(e.clientX, e.clientY), camera);
            const p = new THREE.Vector3();
            opts.onToolHover(ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -a[1]), p) ? [p.x, p.y, p.z] : null);
          }
        }
      };
      const finishBox = (e: PointerEvent) => {
        const s = boxStart!;
        boxStart = null;
        boxArmed = false;
        boxEl.classList.add("hidden");
        host.classList.remove("scn-armed");
        controls.enabled = true;
        if (Math.abs(e.clientX - s.x) < DRAG_PX || Math.abs(e.clientY - s.y) < DRAG_PX) return;
        if (boxMode === "select") {
          boxMode = "zoom";
          if (opts.editRegion?.()) { opts.onEditRegion?.(rectPoly(s.x, s.y, e.clientX, e.clientY), e.shiftKey); return; }
          opts.onBoxSelect?.(keysInRect(Math.min(s.x, e.clientX), Math.min(s.y, e.clientY), Math.max(s.x, e.clientX), Math.max(s.y, e.clientY)), e.shiftKey);
          return;
        }
        const a = ndcOf(s.x, s.y), b = ndcOf(e.clientX, e.clientY);
        const cx = (s.x + e.clientX) / 2, cy = (s.y + e.clientY) / 2;
        const { p } = pointAt(cx, cy);
        opts.onBeforeJump?.();
        applyCam(isOrtho ? orthoBoxZoom(camState(), [a.x, a.y, b.x, b.y], p) : boxZoom(camState(), [a.x, a.y, b.x, b.y], p));
      };
      /** MICRO-PT126 · a page rectangle as a polygon (the edit mode's box) */
      const rectPoly = (ax: number, ay: number, bx: number, by: number) => {
        const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), y0 = Math.min(ay, by), y1 = Math.max(ay, by);
        return [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
      };
      /** MICRO-SPAZIO-3D-3 · the keys of what is drawn whose centre falls in a
       *  page rectangle: proxies, models (a tileset by its volume), sketches */
      const keysInRect = (x0: number, y0: number, x1: number, y1: number): string[] =>
        keysWhere((q) => q.x >= x0 && q.x <= x1 && q.y >= y0 && q.y <= y1);
      /** MICRO-MF05 · the keys whose centre falls in a free polygon (the lasso) */
      const keysInPolygon = (poly: ReadonlyArray<{ x: number; y: number }>): string[] => {
        if (poly.length < 3) return [];
        return keysWhere((q) => {
          let inside = false;
          for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
            const a = poly[i], b = poly[j];
            if ((a.y > q.y) !== (b.y > q.y) && q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
          }
          return inside;
        });
      };
      const keysWhere = (test: (q: { x: number; y: number }) => boolean): string[] => {
        const lk = locked();
        const out: string[] = [];
        const inside = (c: any) => { const q = toScreen(c); return !!q && test(q); };
        content.updateMatrixWorld(true);
        for (const [k, o] of roots) {
          if (!o.parent || o.visible === false || lk.has(k)) continue;
          const live = k.startsWith("rm:") ? liveLayers().find((l) => l.layer.object === o) : null;
          const sp = live ? null : splatOfRoot(o);
          const b = live ? live.layer.bounds() : sp ? sp.bounds() : new THREE.Box3().setFromObject(o);
          if (b && !b.isEmpty() && inside(b.getCenter(new THREE.Vector3()))) out.push(k);
        }
        if (sketchGroup.visible)
          for (const [id, m] of sketchMeshes) {
            if (!m.visible || lk.has(`sketch:${id}`)) continue;
            if (inside(new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3()))) out.push(`sketch:${id}`);
          }
        return out;
      };
      /** the box selection: the objects whose centre falls in it */
      const finishSelect = (d: NonNullable<typeof drag>, e: PointerEvent) => {
        boxEl.classList.add("hidden");
        boxEl.classList.remove("select");
        const x0 = Math.min(d.x0, e.clientX), x1 = Math.max(d.x0, e.clientX);
        const y0 = Math.min(d.y0, e.clientY), y1 = Math.max(d.y0, e.clientY);
        if (opts.editRegion?.()) { opts.onEditRegion?.(rectPoly(x0, y0, x1, y1), d.shift); return; }
        opts.onBoxSelect?.(keysInRect(x0, y0, x1, y1), d.shift);
      };
      /** the last click's pick, for the cycle through what overlaps */
      let lastPick: LastPick | null = null;
      /** MICRO-VIEWER-SPAZIO-EMTREE p.1 · the last left release (a double
       *  click's first), the pick still waiting, the last pick made (undone by a
       *  slow double click) */
      let lastUp: { t: number; x: number; y: number } | null = null;
      let pendingPick: ReturnType<typeof setTimeout> | null = null;
      let undoable: { t: number; prev: LastPick | null } | null = null;
      const dropPendingPick = () => { if (pendingPick) { clearTimeout(pendingPick); pendingPick = null; } };
      const onUp = (e: PointerEvent) => {
        if (geo?.ownsPointer()) return;   // MICRO-GEOGLOBO · the globe's hands
        if (lassoPts) {
          const poly = lassoPts;
          const done = lassoDone;
          try { renderer.domElement.releasePointerCapture(e.pointerId); } catch { /* not captured */ }
          disarmLasso();
          down = null;
          drag = null;
          if (opts.editRegion?.() && poly.length >= 3) { opts.onEditRegion?.(poly, e.shiftKey); return; }
          done?.(poly.length >= 3 ? keysInPolygon(poly) : [], e.shiftKey);
          return;
        }
        const d = drag;
        drag = null;
        if (d?.started) {
          try { renderer.domElement.releasePointerCapture(d.id); } catch { /* not captured */ }
          if (d.intent === "box-select") finishSelect(d, e);
        }
        if (boxStart) { finishBox(e); return; }
        if (gizmoDragging) { down = null; return; }
        const moved = !down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > DRAG_PX;
        const button = down?.button ?? e.button;
        down = null;
        if (moved) return;
        // MICRO-VIEWER-SPAZIO-EMTREE p.1 · the second press of a double click
        // picks nothing (the first one's pick, still waiting, is dropped): the
        // double click is the view's (`onDbl`)
        const now = performance.now();
        const second = button === 0 && !!lastUp && now - lastUp.t < DOUBLE_MS && Math.hypot(e.clientX - lastUp.x, e.clientY - lastUp.y) <= DRAG_PX * 2;
        lastUp = button === 0 && !second ? { t: now, x: e.clientX, y: e.clientY } : null;
        if (second) { dropPendingPick(); return; }
        const r = renderer.domElement.getBoundingClientRect();
        ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
        // MICRO-PT126 · «Modifica forma»: the click is the edit mode's first (Shift adds, ⌘ / Ctrl takes away)
        if (opts.editClick && button === 0 && !e.altKey
            && opts.editClick({ x: e.clientX, y: e.clientY, o: [ray.ray.origin.x, ray.ray.origin.y, ray.ray.origin.z],
              d: [ray.ray.direction.x, ray.ray.direction.y, ray.ray.direction.z], shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, dbl: false })) return;
        // MICRO-VIEWER-UNICO p.4 · a tool armed: a plain left click is its
        if (opts.onTool && button === 0 && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
          // MICRO-PT14 · an extractor lit near the pointer: the click SNAPS to it (its glyph, its stroke's end)
          const xs = opts.toolArmed?.() ? extSnapAt(e.clientX, e.clientY) : null;
          if (xs) {
            extSeen.snapped = { id: xs.id, end: xs.end };
            if (opts.onTool({ point: [...xs.p] as V3, normal: null, key: `ext:${xs.id}`, vertex: [...xs.p] as V3, screen: { x: e.clientX, y: e.clientY }, extractor: xs.id }, false)) return;
          }
          const hh = hitsAt(e.clientX, e.clientY).find((q) => q.kind !== "sketch") ?? null;
          // MICRO-GEO13 · a plane of a plugin's layer nearer than the models: the click is on it
          const lh = layerHitAt(e.clientX, e.clientY);
          if (lh && (!hh || lh.distance <= hh.distance)) {
            if (opts.onTool({ point: lh.point, normal: null, key: `layer:${lh.layer.item}`, vertex: null, layer: lh.layer }, false)) return;
          } else if (opts.onTool(hh ? { point: arr(hh.point), normal: worldNormal(hh), key: `${hh.kind}:${hh.id}`, vertex: nearestVertex(hh),
              ring: ringAt(e.clientX, e.clientY), screen: { x: e.clientX, y: e.clientY }, ...(hh.splat ? { splat: { opacity: SPLAT_PICK_OPACITY } } : {}) } : null, false)) return;
        }
        // MICRO-3DTILES · «Più dettaglio qui» armed on a tileset: the click is its
        // (MICRO-SPAZIO-COMPATTO · the bar in the popover or its twin in the Inspector)
        const armed = liveLayers().map((l) => ({ l, b: [l.bar, ...l.extra].find((b) => b.armed()) })).find((x) => x.b);
        if (armed && button === 0) {
          const th = ray.intersectObject(armed.l.layer.object, true)[0];
          const what = th ? armed.l.layer.refineAt(th.object) : "none";
          for (const b of [armed.l.bar, ...armed.l.extra]) if (b.armed()) b.picked(what);
          return;
        }
        const intent = pointerIntent({ button, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, altKey: e.altKey }, mac);
        const hits = hitsAt(e.clientX, e.clientY);
        if (intent === "cursor") {
          const { p } = pointAt(e.clientX, e.clientY);
          cursorAt = p;
          cursorSet = true;
          opts.onCursor?.(p);
          return;
        }
        if (intent === "menu-proxy" || intent === "menu-rm") {
          // MICRO-PROVA-DEV47 p.2 · the menu of the nearest thing, as the click's
          const key = pickUnder(hits, { x: e.clientX, y: e.clientY }, null, intent === "menu-rm");
          const hit = key ? hits.find((x) => `${x.kind}:${x.id}` === key) ?? null : null;
          if (hit?.kind === "sketch") pickSketch(hit.id);
          opts.onMenu?.({ kind: hit ? hit.kind : "none", id: hit?.id ?? null, x: e.clientX, y: e.clientY,
            point: hits[0] ? arr(hits[0].point) : null });
          return;
        }
        // MICRO-PROVA-DEV47 p.2 · a click picks the nearest thing under the
        // pointer, as Blender's (`pickUnder`): again on the spot, the next one
        // behind; ⌘ (Ctrl) the models only
        if ((intent === "pick-rm" || intent === "pick-proxy") && opts.onPick) {
          // p.2 · the Viewer: the plain click is the tools', Alt + click the mesh
          if (intent === "pick-proxy" && opts.plainPicks === false) return;
          const at = { x: e.clientX, y: e.clientY };
          const shift = e.shiftKey;
          const onPick = opts.onPick;
          // MICRO-VIEWER-SPAZIO-EMTREE p.1 · the pick waits PICK_WAIT_MS: a
          // second press on the spot makes it a double click, which picks nothing
          dropPendingPick();
          pendingPick = setTimeout(() => {
            pendingPick = null;
            // the cycle is the plain click's: Shift keeps Blender's add / make active / remove
            // …and only while the last one picked is still the active one, as Blender's
            // (a click on it again cycles; once something else is active, it is a plain pick)
            const stillActive = !!lastPick && (lastPick.key.startsWith("sketch:") ? sketchSel === lastPick.key.slice(7)
              : !!drawn.get(lastPick.key)?.item.active);
            // a click: the proxy (or sketch) under the pointer; Alt (⌘ / Ctrl): the mesh
            const key = pickUnder(hits, at, shift || !stillActive ? null : lastPick, intent === "pick-rm" ? true : "proxy");
            undoable = { t: performance.now(), prev: lastPick };
            lastPick = key ? { ...at, key } : null;
            onPick(key, shift);
          }, PICK_WAIT_MS);
          return;
        }
        if (intent === "pick-rm") {
          const hit = hits.find((x) => x.kind === "rm");
          if (hit) opts.onPickRm?.(hit.id); else opts.onPickNone?.();
          return;
        }
        if (intent === "pick-proxy") {
          // a sketch, then a proxy: what a plain click means here; the model
          // under it is ⌘'s (Ctrl's) — E.D., 11 Oct 2026
          const hit = hits.find((x) => x.kind === "sketch" || x.kind === "proxy");
          if (hit?.kind === "sketch") { pickSketch(hit.id); return; }
          if (sketchSel) pickSketch(null);
          if (hit) opts.onPickUnit?.(hit.id); else opts.onPickNone?.();
        }
      };
      const onContext = (e: MouseEvent) => { e.preventDefault(); };
      const onDbl = (e: MouseEvent) => {
        if (geo?.ownsPointer()) return;   // MICRO-GEOGLOBO · the globe's hands
        if (modal || boxArmed || e.button !== 0) return;
        // MICRO-VIEWER-SPAZIO-EMTREE p.1 · a double click picks nothing: the
        // first click's pick is dropped, or undone when it was already made
        dropPendingPick();
        if (undoable && performance.now() - undoable.t < DOUBLE_MS) { lastPick = undoable.prev; opts.onPickUndo?.(); }
        undoable = null;
        if (opts.editClick) {
          ray.setFromCamera(ndcOf(e.clientX, e.clientY), camera);
          if (opts.editClick({ x: e.clientX, y: e.clientY, o: [ray.ray.origin.x, ray.ray.origin.y, ray.ray.origin.z],
            d: [ray.ray.direction.x, ray.ray.direction.y, ray.ray.direction.z], shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, dbl: true })) return;
        }
        const hh = hitsAt(e.clientX, e.clientY)[0];
        if (opts.onTool?.(hh ? { point: arr(hh.point), normal: worldNormal(hh), key: `${hh.kind}:${hh.id}`, vertex: nearestVertex(hh),
            ...(hh.splat ? { splat: { opacity: SPLAT_PICK_OPACITY } } : {}) } : null, true)) return;
        if (!hh) return;
        opts.onBeforeJump?.();
        // MICRO-SEG14 p.1 · a journey, not a teleport: the camera flies to a
        // fraction of the point's depth (`flyArrival`)
        finishAnim();
        flyCam(flyArrival(camState(), arr(hh.point), FOV), "double-click");
      };
      let padGrab: { p: V3; until: number } | null = null;
      const onWheel = (e: WheelEvent) => {
        if (geo?.ownsPointer()) return;   // MICRO-GEOGLOBO · the globe's hands
        e.preventDefault();
        if (modal) return;
        if (e.ctrlKey) { zoomAt(e.clientX, e.clientY, wheelFactor(e.deltaY, e.deltaMode, true, host.clientHeight)); return; }
        if (isTrackpad(e as unknown as { deltaMode: number; deltaX: number; deltaY: number; wheelDeltaY?: number })) {
          // PARTE 0b · the fingers' way (`fingersOf`: natural scrolling undone):
          // two fingers to the right orbit and pan as the left drag to the
          // right. The orbit read the deltas as they come, against the drag
          // with natural scrolling (E.D., 17 Oct 2026: «invertita»)
          const [fx, fy] = fingersOf(e as unknown as { deltaMode: number; deltaX: number; deltaY: number; webkitDirectionInvertedFromDevice?: boolean });
          // the point grabbed at the gesture's start stays the grabbed one until
          // the fingers stop (400 ms): the scene slides under a still pointer
          if (e.shiftKey) {
            const now = performance.now();
            if (!padGrab || now > padGrab.until) padGrab = { p: pointAt(e.clientX, e.clientY).p, until: 0 };
            padGrab.until = now + 400;
            panBy(fx, fy, padGrab.p);
          } else {
            const k = getNav().invertTrackpadOrbit ? -1 : 1;
            orbitBy(k * fx, k * fy);
          }
          return;
        }
        zoomAt(e.clientX, e.clientY, wheelFactor(e.deltaY, e.deltaMode, false, host.clientHeight));
      };
      // WebKit (Safari, the desktop's WKWebView) gives a pinch as gestures
      let gestureScale = 1;
      const onGestureStart = (e: Event) => { e.preventDefault(); gestureScale = 1; };
      // MICRO-PT112 · the fingers in the Space, coherent with the map's: one
      // finger turns and two slide (OrbitControls' touches; its dolly is off,
      // the wheel is ours), and the pinch zooms HERE, toward the point between
      // the fingers, as the wheel and the trackpad's pinch do
      const fingers3 = new Map<number, { x: number; y: number }>();
      let pinch3 = 0;
      const pair3 = (): [{ x: number; y: number }, { x: number; y: number }] | null => {
        const v = [...fingers3.values()];
        return v.length >= 2 ? [v[0], v[1]] : null;
      };
      const pinchDist3 = (): number => { const p = pair3(); return p ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0; };
      const touchDown3 = (e: PointerEvent) => {
        if (e.pointerType !== "touch") return;
        fingers3.set(e.pointerId, { x: e.clientX, y: e.clientY });
        pinch3 = pinchDist3();
      };
      const touchMove3 = (e: PointerEvent) => {
        if (e.pointerType !== "touch" || !fingers3.has(e.pointerId)) return;
        fingers3.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const p = pair3();
        if (!p || geo?.ownsPointer()) return;
        const d = pinchDist3();
        if (pinch3 > 1 && d > 1 && Math.abs(d - pinch3) > 0.5)
          zoomAt((p[0].x + p[1].x) / 2, (p[0].y + p[1].y) / 2, Math.min(1.5, Math.max(1 / 1.5, pinch3 / d)));
        pinch3 = d;
      };
      const touchUp3 = (e: PointerEvent) => { if (fingers3.delete(e.pointerId)) pinch3 = pinchDist3(); };
      const onGestureChange = (e: Event) => {
        if (geo?.ownsPointer()) return;   // MICRO-GEOGLOBO · the globe's hands
        e.preventDefault();
        if (fingers3.size >= 2) return;   // MICRO-PT112 · the fingers' pinch is zoomed above (WebKit sends both)
        const g = e as Event & { scale?: number; clientX?: number; clientY?: number };
        const sc = typeof g.scale === "number" && g.scale > 0 ? g.scale : 1;
        const r = renderer.domElement.getBoundingClientRect();
        zoomAt(g.clientX ?? r.left + r.width / 2, g.clientY ?? r.top + r.height / 2, gestureScale / sc);
        gestureScale = sc;
      };
      const selectedKeysNow = (): string[] => [...items.filter((i) => i.selected).map((i) => `${i.kind}:${i.id}`),
        ...[...new Set([...sketchSet, ...(sketchSel ? [sketchSel] : [])])].map((id) => `sketch:${id}`)];
      const onKey = (e: KeyboardEvent) => {
        // MICRO-PANNELLI-LATERALI p.2 · a modal G / R / S owns the keyboard until
        // it ends, as Blender's: the focus follows the mouse, and a G started
        // from the right-click menu (or a pointer that strayed over the next
        // window) must still hear Esc, Enter and the numbers
        if (!opts.isFocused?.() && !modal) return;
        const t = e.target as HTMLElement | null;
        if (t && (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || t.isContentEditable)) return;
        // MICRO-SEG14 p.1 · a key (not a modifier alone) ends a flight where it is
        if (anim?.fly && !["Shift", "Control", "Alt", "Meta"].includes(e.key)) finishAnim();
        const stop = () => { e.preventDefault(); e.stopPropagation(); };
        // MICRO-RITOCCHI-CHIARI p.3 · a point mark moving owns the keyboard too
        if (markMove) {
          stop();
          if (e.key === "Escape") endMarkMove(false);
          else if (e.key === "Enter") endMarkMove(true);
          return;
        }
        if (modal) {
          stop();
          // MICRO-SPAZIO-3D-3 p.5 · Ctrl pressed or released without moving
          if (e.key === "Control") { modal.ctrl = true; modalApply(); return; }
          const next = modalKey(modal.st, e.key, e.shiftKey);
          if (next.done) { modal.st = next; endModal(next.done === "confirm"); return; }
          modal.st = next;
          modalApply();
          return;
        }
        // MICRO-SPAZIO-3D-2 · the numeric keypad (or the top row, emulated)
        const kp = keypadAction(e, getNav().emulateNumpad);
        if (kp) {
          stop();
          // no camera of view: nothing (Blender's 0) — and not the graph's «0» (fit) either
          if (kp === "camera") return;
          if (kp === "toggle-ortho") { finishAnim(); orthoAuto = false; setOrtho(!isOrtho); return; }
          if (kp === "frame-selection") {
            const keys = selectedKeysNow();
            if (!keys.length || !api.frameKeys?.(keys, true)) frameIt?.(true);
            return;
          }
          setAligned(kp.view);
          return;
        }
        const a = spaceKeyAction(e, mac);
        if (!a) return;
        switch (a) {
          case "frame-selection": {
            const keys = selectedKeysNow();
            if (!keys.length || !api.frameKeys?.(keys, true)) frameIt?.(true);
            stop();
            return;
          }
          case "frame-all": frameIt?.(); stop(); return;
          case "box-zoom": boxArmed = true; boxMode = "zoom"; host.classList.add("scn-armed"); stop(); return;
          case "box-select": boxArmed = true; boxMode = "select"; host.classList.add("scn-armed"); stop(); return;
          case "cursor-reset": centreScene(); stop(); return;
          case "grab": case "rotate": case "scale":
            if (a === "grab" && startMarkMove(false)) { stop(); return; }
            if (startModalOn(a === "grab" ? "grab" : a === "rotate" ? "rotate" : "scale")) stop();
            return;
          case "cancel":
            if (boxArmed) { boxArmed = false; host.classList.remove("scn-armed"); stop(); }
            else if (lassoDone) { disarmLasso(); stop(); }
            // MICRO-SEG19 · else a tool of the toolbar other than «Select»: back to «Select»
            else if (opts.onKeyAction?.(a, e)) stop();
            return;
          case "delete":
            // MICRO-PROVA-DEV47 p.5 · the sketches, and the proxies selected: the caller asks
            if (opts.onKeyAction?.(a, e)) stop();
            return;
          default:
            if (opts.onKeyAction?.(a, e)) stop();
        }
      };
      /** MICRO-SPAZIO-3D-2 · Shift+C (E.D., 16 Oct 2026: not Blender's origin):
       *  the cursor at the median of the geometries drawn, the view on the 5th
       *  to 95th percentile of their boxes (`sceneCentre`) */
      const drawnBoxes = (): Box6[] => {
        const out: Box6[] = [];
        content.updateMatrixWorld(true);
        for (const [k, o] of roots) {
          if (!o.parent || o.visible === false) continue;
          const live = k.startsWith("rm:") ? liveLayers().find((l) => l.layer.object === o) : null;
          const sp = live ? null : splatOfRoot(o);
          const b = live ? live.layer.bounds() : sp ? sp.bounds() : new THREE.Box3().setFromObject(o);
          if (b && !b.isEmpty()) out.push([...b.min.toArray(), ...b.max.toArray()] as Box6);
        }
        return out;
      };
      // quiet: a framing the scene asks for itself (the Viewer's, as files
      // arrive) says nothing when there is nothing drawn yet
      const centreScene = (quiet = false): boolean => {
        const c = sceneCentre(drawnBoxes());
        if (!c) { if (opts.texts.centreEmpty && !quiet) opts.onNotice?.(opts.texts.centreEmpty); return false; }
        cursorAt = c.cursor;
        cursorSet = true;
        opts.onCursor?.(cursorAt);
        const f = c.frame;
        frameBox(new THREE.Box3(new THREE.Vector3(f[0], f[1], f[2]), new THREE.Vector3(f[3], f[4], f[5])));
        return true;
      };
      renderer.domElement.addEventListener("pointerdown", onDown, true);
      renderer.domElement.addEventListener("pointerup", onUp);
      renderer.domElement.addEventListener("pointermove", onMove);
      renderer.domElement.addEventListener("contextmenu", onContext);
      renderer.domElement.addEventListener("dblclick", onDbl);
      renderer.domElement.addEventListener("wheel", onWheel, { passive: false });
      renderer.domElement.addEventListener("gesturestart", onGestureStart);
      renderer.domElement.addEventListener("gesturechange", onGestureChange);
      renderer.domElement.addEventListener("pointerdown", touchDown3, true);
      renderer.domElement.addEventListener("pointermove", touchMove3, true);
      renderer.domElement.addEventListener("pointerup", touchUp3, true);
      renderer.domElement.addEventListener("pointercancel", touchUp3, true);
      document.addEventListener("keydown", onKey, true);
      document.addEventListener("pointermove", modalMove, true);
      const onKeyUp = (e: KeyboardEvent) => { if (modal && e.key === "Control") { modal.ctrl = false; modalApply(); } };
      document.addEventListener("keyup", onKeyUp, true);
      const ro = new ResizeObserver(() => {
        ({ w, h } = size());
        renderer.setSize(w, h);
        persp.aspect = w / h;
        persp.updateProjectionMatrix();
        if (ortho) { orthoFrustum(); ortho.updateProjectionMatrix(); }
        for (const l of layers.values()) l.layer.resize();
      });
      ro.observe(host);
      status.remove();
      host.prepend(renderer.domElement);
      host.appendChild(labels);
      host.append(marksEl, markLabels, handlesEl);
      host.appendChild(repLayer);
      host.appendChild(lfpLayer);
      host.appendChild(paleoLayer);
      host.appendChild(extLayer);
      host.appendChild(strips);
      host.append(tchip);
      host.append(cursorEl, modalEl, boxEl, lassoEl, viewEl, statsEl, fpsEl, guides, vptr, navEl);
      strips.appendChild(flowStrip);
      strips.appendChild(altStrip);
      showView();
      cleanup = () => {
        rafWin.cancelAnimationFrame(raf);
        geo?.detach();
        geo = null;
        gis?.detach();
        gis = null;
        plgLayers?.detach();
        plgLayers = null;
        simulation?.detach();
        simulation = null;
        dropPendingPick();
        for (const l of layers.values()) l.layer.dispose();
        layers.clear();
        remote?.dispose();
        remote = null;
        holdOff?.();
        for (const x of splatLayers.values()) x.layer.dispose();
        splatLayers.clear();
        try { scene.userData.__emSplatRenderer?.dispose?.(); } catch { /* gone */ }
        strips.remove();
        tchip.remove();
        ro.disconnect();
        document.removeEventListener("keydown", onKey, true);
        document.removeEventListener("pointermove", modalMove, true);
        document.removeEventListener("keyup", onKeyUp, true);
        document.removeEventListener("pointerlockchange", onLockChange);
        document.removeEventListener("pointerlockerror", onLockError);
        unlockPointer();
        guides.remove();
        vptr.remove();
        gizmo?.detach?.();
        gizmo?.dispose?.();
        controls.dispose();
        renderer.dispose();
        renderer.domElement.remove();
        labels.remove();
        marksEl.remove();
        markLabels.remove();
        cursorEl.remove();
        modalEl.remove();
        boxEl.remove();
        viewEl.remove();
        statsEl.remove();
        fpsEl.remove();
        navEl.remove();
      };
      api = {
        tilesProgress,
        camera: camState,
        setCamera: (c: CamState) => applyCam(c),
        frameKeys: (keys: string[], smooth = false) => {
          const b = new THREE.Box3();
          for (const k of keys) { const kb = boxOfKey(k); if (kb) b.union(kb); }
          if (b.isEmpty()) return false;
          frameBox(b, smooth);
          return true;
        },
        frameCursor: () => {
          const r = Math.max(0.5, v3(camState().pos).distanceTo(controls.target) * 0.15);
          flyCam(frameSphere(camState(), cursorAt, r, FOV, persp.aspect), "frame-cursor");
        },
        armBoxZoom: () => { boxArmed = true; boxMode = "zoom"; host.classList.add("scn-armed"); },
        armBoxSelect: () => { boxArmed = true; boxMode = "select"; host.classList.add("scn-armed"); },
        armLasso: (done: (keys: string[], shift: boolean) => void) => { boxArmed = false; lassoDone = done; host.classList.add("scn-armed"); },
        lassoKeys: (poly: Array<{ x: number; y: number }>) => keysInPolygon(poly),
        project: (p: V3) => toScreen(new THREE.Vector3(p[0], p[1], p[2])),
        rayAt: (x: number, y: number) => { ray.setFromCamera(ndcOf(x, y), camera);
          return { o: [ray.ray.origin.x, ray.ray.origin.y, ray.ray.origin.z] as V3, d: [ray.ray.direction.x, ray.ray.direction.y, ray.ray.direction.z] as V3 }; },
        syncSketches,
        selectSketch: (id: string | null) => { sketchSel = id; sketchSet = new Set(id ? [id] : []); syncSketches(); },
        setSketchSelection: (ids: string[], active: string | null) => { sketchSet = new Set(ids); sketchSel = active; syncSketches(); },
        selectedSketch: () => sketchSel,
        sketchGlb: async (id: string) => {
          const m = sketchMeshes.get(id);
          if (!m || !GLTFExporter) return null;
          // MICRO-SPAZIO-3D-2 · the shape in its own frame (Y-up, base at its
          // origin), one mesh, no edges; the pose travels apart, into the data
          // (until 16 Oct 2026 it was baked into the vertices)
          let mesh: any;
          if (m.userData.fileSketch) {
            // a glb kept as a sketch: its meshes as they were, in the group's frame
            mesh = new THREE.Group();
            for (const c of m.children) {
              const k = c.clone(true);
              const edges: any[] = [];
              k.traverse((o: any) => { if (o.userData.edges) edges.push(o); else if (o.isMesh) o.material = new THREE.MeshStandardMaterial({ color: 0xd9822b }); });
              for (const o of edges) o.parent?.remove(o);
              mesh.add(k);
            }
          } else {
            // MICRO-PX1 · a wall: its indexed mesh (no normals: glTF readers shade it flat)
            mesh = new THREE.Mesh((m.userData.wallGeom ?? m.geometry).clone(), new THREE.MeshStandardMaterial({ color: 0xd9822b }));
          }
          mesh.name = id;
          const exporter = new GLTFExporter();
          const glb = await new Promise<ArrayBuffer | null>((res) => exporter.parse(mesh,
            (out: unknown) => res(out instanceof ArrayBuffer ? out : null), () => res(null), { binary: true }));
          return glb ? { glb, pose: poseOf(m) } : null;
        },
        surfaceAt: (x: number, y: number) => {
          const hh = hitsAt(x, y).find((q) => q.kind !== "sketch");
          if (!hh) return null;
          return { point: arr(hh.point), normal: worldNormal(hh) ?? [0, 1, 0] };
        },
        applyOverlays,
        drawnUrl: (k: string) => drawn.get(k)?.url,
        localCentre: (k: string) => localCentre(k),
        altLine: (g: string) => altInfo.get(g)?.line ?? null,
        tilesControls: (k: string) => {
          // (a container in «automatico» may show its models now: its tileset is still the one to steer)
          const ls = [...layers.values()].filter((x) => `rm:${x.itemId}` === k);
          const l = ls.find((x) => x.layer.object.parent === content) ?? ls[0];
          if (!l) return null;
          const b = tilesBar(l.layer, tilesBarTexts());
          l.extra.add(b);
          return { el: b.el, dispose: () => { b.dispose(); l.extra.delete(b); b.el.remove(); } };
        },
        tilesPopover: (open?: boolean) => popover(open),
        tilesState: (k: string) => {
          const l = [...layers.values()].find((x) => `rm:${x.itemId}` === k);
          if (!l) return null;
          const ge = l.layer.status().ge;
          return { mode: l.layer.mode(), errorScale: !ge || ge.auto ? "auto" as const : ge.scale, errorChoice: l.layer.errorChoice() };
        },
        proxyWorldMesh: (unitId: string) => {
          const positions: number[] = [], indices: number[] = [];
          const v = new THREE.Vector3();
          content.updateMatrixWorld?.(true);
          content.traverse((o: any) => {
            if (!o.isMesh || o.userData.unitId !== unitId || o.userData.helper) return;
            const g = o.geometry, pos = g?.attributes?.position;
            if (!pos) return;
            const base = positions.length / 3;
            for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); positions.push(v.x, v.y, v.z); }
            const idx = g.index;
            const nt = idx ? idx.count / 3 : pos.count / 3;
            for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) indices.push(base + (idx ? idx.getX(t * 3 + k) : t * 3 + k));
          });
          return indices.length ? { positions, indices } : null;
        },
        surfaceTriangles: (k: string, box: [V3, V3]) => {
          const wb = new THREE.Box3(new THREE.Vector3(...box[0]), new THREE.Vector3(...box[1]));
          const id = k.startsWith("rm:") ? k.slice(3) : k;
          const live = liveLayers().find((l) => l.itemId === id && l.layer.object.visible !== false);
          const shown = (q: any): boolean => { for (let o = q; o; o = o.parent) if (o.visible === false) return false; return true; };
          const meshes: any[] = [];
          let from: "mesh" | "tiles" = "mesh";
          if (live) {
            from = "tiles";
            // the leaves under the focus when there is one (the full resolution), else what is drawn
            const scenes = live.layer.focusMeshes();
            if (scenes.length) {
              for (const sc of scenes) {
                const was = sc.parent;
                if (!was) sc.parent = live.layer.object;
                sc.updateMatrixWorld(true);
                sc.traverse((o: any) => { if (o.isMesh) meshes.push(o); });
                if (!was) sc.parent = null;
              }
            } else live.layer.object.traverse((o: any) => { if (o.isMesh && shown(o)) meshes.push(o); });
          } else {
            for (const o of pickables) if (o.userData.rmId === id && !o.userData.unitId && shown(o)) meshes.push(o);
          }
          if (!meshes.length) return null;
          const chunks: Float32Array[] = [];
          const ownerOf: number[] = [];
          let total = 0;
          const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3();
          const lb = new THREE.Box3();
          const tb = new THREE.Box3();
          for (const o of meshes) {
            const g = o.geometry;
            const pos = g?.attributes?.position;
            if (!pos) continue;
            if (!g.boundingBox) g.computeBoundingBox();
            o.updateMatrixWorld?.(false);
            if (g.boundingBox && !g.boundingBox.clone().applyMatrix4(o.matrixWorld).intersectsBox(wb)) continue;
            // the box in the mesh's own frame: the triangles are tested there, only the kept ones turned
            lb.copy(wb).applyMatrix4(o.matrixWorld.clone().invert());
            const idx = g.index;
            const nt = idx ? idx.count / 3 : pos.count / 3;
            const out = new Float32Array(nt * 9);
            let m = 0;
            for (let t = 0; t < nt; t++) {
              const ia = idx ? idx.getX(t * 3) : t * 3, ib = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, ic = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
              va.fromBufferAttribute(pos, ia); vb.fromBufferAttribute(pos, ib); vc.fromBufferAttribute(pos, ic);
              tb.makeEmpty(); tb.expandByPoint(va); tb.expandByPoint(vb); tb.expandByPoint(vc);
              if (!tb.intersectsBox(lb)) continue;
              va.applyMatrix4(o.matrixWorld); vb.applyMatrix4(o.matrixWorld); vc.applyMatrix4(o.matrixWorld);
              out[m++] = va.x; out[m++] = va.y; out[m++] = va.z;
              out[m++] = vb.x; out[m++] = vb.y; out[m++] = vb.z;
              out[m++] = vc.x; out[m++] = vc.y; out[m++] = vc.z;
            }
            if (m) { chunks.push(out.subarray(0, m)); ownerOf.push(meshes.indexOf(o)); total += m; }
          }
          const positions = new Float32Array(total);
          const owners = new Uint32Array(total / 9);
          let o2 = 0;
          chunks.forEach((c, i) => { positions.set(c, o2); owners.fill(ownerOf[i], o2 / 9, (o2 + c.length) / 9); o2 += c.length; });
          return { positions, owners, triangles: total / 9, from, meshes: meshes.length };
        },
        focusTiles: (k: string, box: [V3, V3] | null) => {
          const id = k.startsWith("rm:") ? k.slice(3) : k;
          const live = liveLayers().find((l) => l.itemId === id);
          if (!live) return null;
          const key = box ? box.flat().map((c) => c.toFixed(3)).join(",") : "";
          if ((live as any).focusKey !== key) {
            (live as any).focusKey = key;
            live.layer.focus(box ? new THREE.Box3(new THREE.Vector3(...box[0]), new THREE.Vector3(...box[1])) : null);
          }
          return box ? live.layer.focusState() : null;
        },
        leavesOf: (k: string) => {
          // every layer of the item, shown or not: the leaves are the tileset's JSON
          const l = [...layers.values()].find((x) => `rm:${x.itemId}` === k);
          return l ? l.layer.leaves() as Promise<any> : Promise.resolve(null);
        },
        // MICRO-PT8 · the DERIVED place of a pattern as drawn now (the hull of its
        // proxies in plan, else its automatic point); null when declared or not drawn
        patternHull: (id: string) => {
          const g = repGeoLast.get(id);
          if (!g || g.declaredRing || (!g.ring.length && !g.point)) return null;
          return { ring: g.ring.map((q) => [q[0], q[1]] as [number, number]), y0: g.y0, y1: g.y1,
                   point: g.point ? [g.point[0], g.point[1], g.point[2]] as V3 : null };
        },
        planHull: (k: string) => {
          const [kind, ...rest] = k.split(":");
          const id = rest.join(":");
          const obj = kind === "sketch" ? sketchMeshes.get(id) : roots.get(k);
          if (!obj) return null;
          obj.updateMatrixWorld(true);
          const pts: Array<[number, number]> = [];
          let y0 = Infinity, y1 = -Infinity;
          const v = new THREE.Vector3();
          obj.traverse((o: any) => {
            const pos = o.isMesh ? o.geometry?.getAttribute?.("position") : null;
            if (!pos) return;
            const step = Math.max(1, Math.floor(pos.count / 20000));
            for (let i = 0; i < pos.count; i += step) {
              v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
              pts.push([v.x, v.z]); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
            }
          });
          const ring = convexHull(pts);
          return ring.length >= 3 ? { ring, y0, y1 } : null;
        },
        boxOf: (k: string) => {
          // a tileset: the volume its tileset.json DECLARES (the root's
          // boundingVolume, as the automatic choice reads it), not the content
          // loaded at this moment — a coarse level is a fraction of the whole
          const live = liveLayers().find((l) => l.layer.object === roots.get(k));
          const lb = live ? live.layer.bounds() : splatOfRoot(roots.get(k))?.bounds() ?? null;
          if (lb && !lb.isEmpty()) return [arr(lb.min), arr(lb.max)] as [V3, V3];
          // MICRO-RIFINITURE p.4 · a sketch (the cube of a detail): its own box
          if (k.startsWith("sketch:")) { const sb = boxOfKey(k); return sb ? [arr(sb.min), arr(sb.max)] as [V3, V3] : null; }
          const f = (probe as Record<string, unknown>).__spaceBoxOf as ((id: string) => number[] | null) | undefined;
          const b = f?.(k.split(":").slice(1).join(":"));
          return b ? [[b[0], b[1], b[2]], [b[3], b[4], b[5]]] as [V3, V3] : null;
        },
        view: viewNow,
        setView: (v: AlignedView) => setAligned(v),
        toggleOrtho: () => { finishAnim(); orthoAuto = false; setOrtho(!isOrtho); },
        // MICRO-PT28 H · the smooth surfaces: set, or read (no argument)
        smooth: (on?: boolean) => {
          if (on !== undefined && on !== smoothNow) {
            smoothNow = on;
            for (const l of layers.values()) l.layer.setSmooth(on);
            for (const r of smoothRoots) applySmooth(r, on, THREE.BufferAttribute);
            wakeScene(300);
          }
          let modelBytes = 0;
          if (smoothNow) for (const r of smoothRoots) modelBytes += applySmooth(r, true, THREE.BufferAttribute);
          let tileBytes = 0;
          for (const l of layers.values()) tileBytes += l.layer.status().smoothBytes ?? 0;
          return { on: smoothNow, models: smoothRoots.size, modelBytes, tileBytes };
        },
        centreScene,
        startModal: (mode: ModalMode) => startModalOn(mode),
      };
      // MICRO-GEOGLOBO · the scene's parts, for the globe (attached now or when it comes)
      geoCtx = {
        THREE, scene, renderer, host,
        camera: () => camera,
        camState,
        applyCam: (c: CamState) => { finishAnim(); applyCam(c); },
        setOrtho: (on: boolean) => { finishAnim(); orthoAuto = false; setOrtho(on); if (!on && aligned) { aligned = null; showView(); } },
        fov: FOV,
        setPose: (pos: V3, target: V3, up: V3) => {
          finishAnim();
          framed = true;
          camera.up.set(up[0], up[1], up[2]);
          if (isOrtho) { placeOrtho({ pos, target }); return; }
          camera.position.set(pos[0], pos[1], pos[2]);
          controls.target.set(target[0], target[1], target[2]);
          camera.lookAt(controls.target);
        },
        contentBox: () => {
          const b = new THREE.Box3();
          for (const c of content.children) if (!c.userData.contour && !c.userData.tiles && !c.userData.helper) b.expandByObject(c);
          for (const l of liveLayers()) { const lb = l.layer.bounds(); if (lb) b.union(lb); }
          unionSplats(b);
          return b.isEmpty() ? null : [arr(b.min), arr(b.max)] as [V3, V3];
        },
        footprint: () => {
          const pts: [number, number][] = [];
          const corners = (q: any) => { pts.push([q.min.x, q.min.z], [q.max.x, q.min.z], [q.max.x, q.max.z], [q.min.x, q.max.z]); };
          let tol = 0, hulls = 0, boxes = 0, minY = Infinity;
          const b = new THREE.Box3();
          for (const c of content.children) if (!c.userData.contour && !c.userData.tiles && !c.userData.helper) b.expandByObject(c);
          unionSplats(b);
          if (!b.isEmpty()) { corners(b); boxes++; minY = Math.min(minY, b.min.y); }
          for (const l of liveLayers()) {
            const f = l.layer.footprint?.();
            if (f && f.pts.length >= 3) { for (const p of f.pts) pts.push(p); tol = Math.max(tol, f.tol); minY = Math.min(minY, f.minY); hulls++; continue; }
            const lb = l.layer.bounds();
            if (lb) { corners(lb); boxes++; minY = Math.min(minY, lb.min.y); }
          }
          if (!pts.length) return null;
          return { pts, tol, from: hulls && !boxes ? "footprint" : hulls ? "mixed" : "box", minY };
        },
        siteView: (top: boolean) => {
          const b = extent();
          const c = arr(b.getCenter(new THREE.Vector3()));
          const r = Math.max(5, b.getBoundingSphere(new THREE.Sphere()).radius);
          const from: CamState = top ? { pos: [c[0], c[1] + 1, c[2]], target: c } : { pos: [c[0] + r, c[1] + r * 0.8, c[2] + r * 1.6], target: c };
          const f = frameSphere(from, c, r, FOV, persp.aspect || 1);
          if (top) { aligned = "top"; showView(); return alignedView(f, "top"); }
          return f;
        },
      };
      pageDraws = (why) => { draw.toPage(why); };
      pageLeaves = (why) => !geo && draw.toWorker(why);
      // MICRO-ME5 · what the mirror cannot carry: tilesets the page draws, splats (also refused when they come)
      refuseMirror = () => {
        if (splatLayers.size) return "Gaussian splats";
        for (const l of layers.values()) if ((l.layer as { thread?: string }).thread !== "worker") return "tiles on the page";
        return null;
      };
      if (geo) { pageDraws("the globe"); geo.attach(geoCtx); }
      if (gis) gis.attach(geoCtx);
      if (plgLayers) plgLayers.attach(geoCtx);
      if (simulation) simulation.attach(geoCtx);
      rebuild();
      syncSketches();
      tick();
    })();
  });

  const handle: SpaceSceneHandle = {
    update(next, o) {
      items = next;
      if (o?.release) releaseNext = true;
      rebuild?.();
    },
    frame(smooth?: boolean) { frameIt?.(smooth); },
    inView: () => api.inView?.() ?? null,
    dispose() {
      disposed = true;
      cleanup?.();
    },
    camera: () => api.camera?.() ?? null,
    setCamera: (c) => api.setCamera?.(c),
    frameKeys: (keys, smooth) => api.frameKeys?.(keys, smooth) ?? false,
    cursor: () => cursorAt,
    setCursor: (p) => { cursorAt = [...p] as V3; cursorSet = true; },
    frameCursor: () => api.frameCursor?.(),
    armBoxZoom: () => api.armBoxZoom?.(),
    armBoxSelect: () => api.armBoxSelect?.(),
    armLasso: (done) => api.armLasso?.(done),
    lassoKeys: (poly) => api.lassoKeys?.(poly) ?? [],
    project: (p) => api.project?.(p) ?? null,
    rayAt: (x, y) => api.rayAt?.(x, y) ?? null,
    syncSketches: () => api.syncSketches?.(),
    selectSketch: (id) => { sketchSel = id; sketchSet = new Set(id ? [id] : []); api.selectSketch?.(id); },
    setSketchSelection: (ids, active) => { sketchSet = new Set(ids); sketchSel = active; api.setSketchSelection?.(ids, active); },
    selectedSketch: () => sketchSel,
    sketchGlb: async (id) => (api.sketchGlb ? api.sketchGlb(id) : null),
    surfaceAt: (x, y) => api.surfaceAt?.(x, y) ?? null,
    applyOverlays: () => api.applyOverlays?.(),
    drawnUrl: (k) => api.drawnUrl?.(k),
    localCentre: (k) => api.localCentre?.(k) ?? null,
    boxOf: (k) => api.boxOf?.(k) ?? null,
    planHull: (k) => api.planHull?.(k) ?? null,
    patternHull: (id) => api.patternHull?.(id) ?? null,
    leavesOf: (k) => api.leavesOf?.(k) ?? Promise.resolve(null),
    proxyWorldMesh: (u) => api.proxyWorldMesh?.(u) ?? null,
    surfaceTriangles: (k, b) => api.surfaceTriangles?.(k, b) ?? null,
    focusTiles: (k, b) => api.focusTiles?.(k, b) ?? null,
    altLine: (g) => api.altLine?.(g) ?? null,
    tilesControls: (k) => api.tilesControls?.(k) ?? null,
    tilesPopover: (o) => api.tilesPopover?.(o) ?? false,
    tilesState: (k) => api.tilesState?.(k) ?? null,
    tilesProgress: () => api.tilesProgress?.() ?? [],
    drawnAs: () => [...drawn.values()].map((d) => ({ kind: d.item.kind, id: d.item.id, as: d.as, ...(d.url ? { url: d.url } : {}) })),
    view: () => api.view?.() ?? { view: null, ortho: false, fov: 40, lensMm: 33 },
    setView: (v) => api.setView?.(v),
    toggleOrtho: () => api.toggleOrtho?.(),
    smooth: (on) => api.smooth?.(on) ?? { on: false, models: 0, modelBytes: 0, tileBytes: 0 },
    centreScene: (quiet) => api.centreScene?.(quiet) ?? false,
    startModal: (m) => api.startModal?.(m) ?? false,
    contentBox: () => geoCtx?.contentBox?.() ?? null,
    setGeo: (g) => {
      if (g === geo) return;
      geo?.detach();
      geo = g;
      if (g && geoCtx) { pageDraws("the globe"); g.attach(geoCtx); }
      // MICRO-PT31 · the globe off: the worker draws everything again (one loop, one camera)
      if (!g) pageLeaves("the globe off");
    },
    setGis: (g) => {
      if (g === gis) return;
      gis?.detach();
      gis = g;
      if (g && geoCtx) g.attach(geoCtx);
    },
    setLayers: (g) => {
      if (g === plgLayers) return;
      plgLayers?.detach();
      plgLayers = g;
      if (g && geoCtx) g.attach(geoCtx);
    },
    setSimulation: (g) => {
      if (g === simulation) return;
      simulation?.detach();
      simulation = g;
      if (g && geoCtx) g.attach(geoCtx);
    },
  };
  // MICRO-PF3 · what the app asks wakes the scene (it may rest otherwise)
  for (const k of WAKING_VERBS) {
    const f = (handle as unknown as Record<string, (...a: unknown[]) => unknown>)[k];
    if (typeof f === "function") (handle as unknown as Record<string, unknown>)[k] = (...a: unknown[]) => { wakeScene(); return f(...a); };
  }
  return handle;
}
