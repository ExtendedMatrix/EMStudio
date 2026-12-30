import { isPatternType, patternCircle, type PatternFacts } from "./pattern-canvas";
import { glyphContains, glyphFor } from "./glyphs";
import type { AdornmentBadge } from "./adornments";
import { nodeStyle } from "./palette";
import {
  drawBoxOf,
  drawsAsGlyph,
  glyphAspect,
  glyphRectOf,
  handleAnchor,
  pointNearRect,
  pointNearShape,
  type Box,
} from "./shape-geom";
import { isStratigraphicType } from "./rules";
import type { EmEdge, EmNode } from "./types";
import type { NoteDrawing } from "./notes";
import type { FoDrawing, FoReason } from "./functional-overlay";

export interface SceneNode {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  node: EmNode;
  /** RISORSA-FILE · what the box says instead of the node's name — «▸ OB_PODIO_LOD1
   *  · 3 file» for a resource of several files. Drawing only. */
  label?: string;
  /** number of hidden nodes this (folded group) node stands for */
  badge?: number;
  /**
   * EM 1.6 Master/Instance documents: a visual instance of a document node
   * (the graph holds ONE node; the drawing repeats it per usage context).
   * Points to the real node id — selection resolves to it.
   */
  instanceOf?: string;
  /** FONTE · an instance's badge, top left: where its master comes from — the
   *  unit of a property, the epoch of a document (`paradata_instances`); a
   *  click on it reaches the master. `group` is the group it is drawn in. */
  instanceBadge?: { owner: string | null; ownerName: string | null;
                    ownerKind: "unit" | "epoch" | null; group: string };
  /** FONTE · a TRACE: a node removed keeping its trace (`data.removed`), still
   *  read by a live chain — drawn attenuated, selectable, restorable */
  trace?: boolean;
  /** MICRO-SPAZIO-3D-2 · a loose property (and its chain) drawn in a unit's REAL
   *  paradata group by the view's implicit group: «fuori dal gruppo», a light
   *  dashed frame (`implicit-pd.ts`) */
  outside?: boolean;
  /** MICRO-V · no epoch of its own: em-core put it in the lane of the nodes its
   *  edges come from (G, `lane_from_sources`). Matrix only: a dotted frame,
   *  and the tooltip says it */
  noEpoch?: boolean;
  /** MICRO-PT3 · a pattern (FunctionalUnitNodeGroup) drawn as a node: what its
   *  symbol needs (members, evidence, role, content not known), computed by the
   *  view from the document — nothing saved */
  pattern?: PatternFacts;
  /** MICRO-GLIFI-OVERLAY-CONTINUITA p.3 · a continuity node (BR) drawn as its
   *  unit's: the unit, and whether it ends a real unit or extends a virtual
   *  one (continuity.ts). Placed by the view above the unit; MICRO-TIL001 ·
   *  dragged like a unit, and then (`hand`) where the hand left it. */
  continuity?: { unit: string; kind: "end" | "survive"; hand?: boolean;
    /** MICRO-SERVSF-FINE-ISTANZE p.2 · the type of the end in words, when one
     *  is chosen (none for the default, «unknown») */
    reason?: string };
  /** MICRO-PT145 · a working note laid over the Matrix (notes.ts): its state,
   *  the node its place is told from, what it speaks of. Never an obstacle, in
   *  no lane and no group */
  note?: NoteDrawing;
  /** how many times this document is used in the scene (corner decorator) */
  useCount?: number;
  /** MICRO-PT79 · the SIGN the unit's frame carries in its corner (visual rules
   *  1.6.73 `corner_marks`, drafts): `mark:hammer` of a UL, `mark:brush` of a
   *  pictorial US (computed, corner-marks.ts). Drawing only. */
  cornerMark?: string;
  /** MICRO-SPAZIO-3D · a representation model drawn in N epochs: «×N» on each
   *  of its instances (`threed_instances.representation_model.count_word`) */
  countLabel?: string;
  /** CATENA · a DATED document (its own has_first_epoch): the master in its
   *  epoch's lane, re-instanced in every paradata group that reads it */
  dated?: boolean;
  /** position is pinned (locked) — the renderer shows a small lock badge */
  pinned?: boolean;
  /** BADGE1 · ornament miniatures (author/license/embargo) pinned to a corner;
   *  a click on one selects the real ornament node. View-only — em.json is
   *  untouched (the nodes/edges stay in the document). */
  adornments?: AdornmentBadge[];
  /** PD1 · this node is a folded ParadataNodeGroup shown as a bottom-left tablet
   *  on its referent instead of a box. It must not be drawn as a node, must not
   *  get a connect handle, and must not be hit-tested (the tablet has its own
   *  hit rect). */
  collapsed?: boolean;
  /** BUGFIX-PDG · set on the REFERENT node: the id of a folded PDG collapsed onto
   *  it as a bottom-left tablet. The tablet is drawn from HERE (the referent's
   *  screen rect), so the collapsed PDG needs NO SceneGroup at all — no phantom
   *  box, no ± toggle. Clicking the tablet selects/enters this PDG. */
  pdCollapsed?: string;
  /** MICRO-MF02 · EMBARGO · an instance drawn by the functional overlay inside
   *  the braces of `fu`: why it is an instance, and the lane its master comes
   *  from («↑epoch») */
  functional?: { fu: string; reason: FoReason; from: string | null };
}

export interface SceneEdge {
  source: string;
  target: string;
  edge: EmEdge;
}

export interface Lane {
  id: string;
  label: string;
  /** MICRO-MATRIX-FASI p.3 · the RM the Space shows for this epoch (its phases' too) */
  rmCount?: number;
  y: number;
  height: number;
  /** the epoch's own colour (data.color, e.g. #CCFFCC) — tints the swimlane */
  color?: string;
  /** epoch temporal bounds (data.start_time / end_time), shown in the label */
  start?: string;
  end?: string;
  /** the epoch's temporal ParadataNodeGroup id, if any — drawn as a small "PD"
   *  tag in the lane label chip (click to enter the group) instead of a box */
  paradataGroupId?: string;
  /** chronology-coherence conflict → a warning marker next to the name */
  warn?: boolean;
  /** G4 · the epoch has no name: the label says so and a click asks for one */
  unnamed?: boolean;
  /** MICRO-LAB orizzonti come bande · the lane is not an epoch but a band of a
   *  Matrix read by horizons: an horizon, or what falls outside every visible
   *  one, or what has no date — drawn in a style of its own (renderer) */
  horizon?: "horizon" | "outside" | "undated";
}

/** Vertical gap (world units) stacked between adjacent phase sub-bands. The
 *  dashed separator is drawn centred in this gap, so matrix.ts (which lays the
 *  bands out) and renderer.ts (which draws the separator) MUST share it. */
export const BAND_GAP = 26;

/**
 * A phase (sub-epoch) sub-band inside an epoch swimlane. Emitted only when the
 * epoch's phases are toggled visible; the renderer draws a dashed separator at
 * the band's top edge (except the first) plus a small phase label. Geometry is
 * view-only — the document is untouched.
 */
export interface SubBand {
  /** parent epoch lane id */
  laneId: string;
  /** the phase EpochNode id, or the parent epoch id for the residual band */
  phaseId: string;
  label: string;
  /** MICRO-MATRIX-FASI p.3 · the RM the Space shows for this phase */
  rmCount?: number;
  color?: string;
  /** world-space top of the band */
  y: number;
  height: number;
  /** true for the epoch's own (un-phased) residual band */
  residual?: boolean;
  /** true for the topmost band of a lane (no separator above it) */
  first?: boolean;
  /** nesting depth: 0 = a top-level phase / the epoch residual, 1+ = sub-phase */
  depth?: number;
  /** the phase's temporal ParadataNodeGroup id, if any — drawn as a small "PD"
   *  tag in the band label chip (click to enter) instead of a box */
  paradataGroupId?: string;
  /** phase temporal bounds (data.start_time / end_time), shown under the name */
  start?: string;
  end?: string;
  /** chronology-coherence conflict → a warning marker next to the name */
  warn?: boolean;
}

/** yEd-style group container drawn on the canvas (open box or closed tab). */
export interface SceneGroup {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  headerH: number;
  title: string;
  folded: boolean;
  /** MICRO-Q p.1 · placed by the hand: the layout leaves it where it was left */
  pinned?: boolean;
  /** MICRO-Q p.1 · a fixed group out of its epoch's band (Matrix): the band's label */
  outOfLane?: string | null;
  /** MICRO-V · a group with no epoch of its own, in the lane of its sources */
  noEpoch?: boolean;
}

export interface Scene {
  /** MICRO-PT155 · the nodes this view should draw and has no place for: the
   *  layout does not know them. The page gives them one (`seatUnplaced`); what is
   *  still here after that is SAID, never left out in silence. Matrix only */
  unplaced?: string[];
  nodes: SceneNode[];
  byId: Map<string, SceneNode>;
  /** MICRO-PT140 (E.D., 28 Dec 2026) · the `changed_from` along which the newer
   *  unit closes the older («si comporta come un continuity node»): its edge id
   *  → the bar of the continuity (a real unit ends there), drawn at the newer
   *  unit's end of the dotted line. A virtual unit has none: its mark was an
   *  arrowhead pointing UP, and the arrow of `changed_from` goes down, from the
   *  newer to the older (E.D., 28 Dec 2026; MICRO-PT148). With the overlay
   *  «Continuity» only; computed, nothing written. */
  closing?: Map<string, "end">;
  /** MICRO-PT88 · a scene seen through the public Work facet: the liquid
   *  Graph draws the crown on its crowned works */
  workCrowns?: boolean;
  /** MICRO-BADGE-PD · members of an OPEN paradata group the Matrix arranged as
   *  its soloing (`views/pd-arrange.ts`) → the group; and per group the world
   *  point its arrangement's origin sits at (a hand move writes back there) */
  arrangedIn?: Map<string, string>;
  pdAnchor?: Map<string, { x: number; y: number }>;
  /** MICRO-AUTORI-LAYOUT p.2 · where each arranged member is in its group's
   *  space (the stored hand position, else the rule's), what a drag moves */
  arrangedAt?: Map<string, { x: number; y: number; w: number; h: number }>;
  edges: SceneEdge[];
  lanes: Lane[];
  /** phase sub-bands inside epoch lanes (matrix view; when phases are shown) */
  subBands?: SubBand[];
  /** container groups (matrix view); the group node itself stays in nodes */
  groups?: SceneGroup[];
  groupsById?: Map<string, SceneGroup>;
  /** member id → container group id (open containers only) */
  memberOf?: Map<string, string>;
  /** MICRO-LAB bande-2 · member id → the outline group drawn around it
   *  (activities, time branches: a box from its members' extent) */
  outlineOf?: Map<string, string>;
  /** MICRO-MF02 · EMBARGO · the functional overlay of a Matrix window: the
   *  braces, the borders, what the plan placed (functional-overlay.ts) */
  functional?: FoDrawing;
}

/** ± toggle button of a group container under a world-space point. */
export function hitGroupToggle(
  scene: Scene,
  wx: number,
  wy: number,
): SceneGroup | null {
  for (const g of scene.groups ?? []) {
    if (wx >= g.x + 3 && wx <= g.x + 19 && wy >= g.y + 3 && wy <= g.y + 19)
      return g;
  }
  return null;
}

/**
 * MICRO-PT147 p.1 (E.D., 28 Dec 2026: «il suggerimento è di ciò che sta sopra») ·
 * may a connector under the pointer answer although a GROUP is under it too?
 *
 * The groups are drawn OVER the connectors (renderer.ts: routes, then nodes), so
 * one that passes behind a group's box is behind it: the group answers, to the
 * hover and to the click. Only a connector that lives INSIDE the open body —
 * both its ends drawn within the box — is the group's content, with no other
 * place to be picked; never on the title bar.
 */
export function edgeInsideGroup(scene: Scene, groupId: string, edge: { source: string; target: string }, wy: number): boolean {
  const g = scene.groupsById?.get(groupId);
  if (!g || g.folded || wy <= g.y + g.headerH) return false;
  return [edge.source, edge.target].every((id) => {
    const n = scene.byId.get(id);
    return !!n && id !== groupId && n.x >= g.x && n.y >= g.y && n.x + n.w <= g.x + g.w && n.y + n.h <= g.y + g.h;
  });
}

export interface Bounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * CAMPAGNA (difetto 13) · where a Matrix OPENS: the first epoch on screen (the
 * top lane, the newest) that holds nodes — its lane, from the left of its
 * nodes to their right — not the whole graph, which on TempluMare opened as a
 * speck. A scene without lanes (the Graph, the DTC) opens on all of it.
 */
export function firstViewBounds(scene: Scene): Bounds {
  const lanes = [...scene.lanes].sort((a, b) => a.y - b.y);
  for (const l of lanes) {
    const inside = scene.nodes.filter((n) => {
      const cy = n.y + n.h / 2;
      return cy >= l.y && cy <= l.y + l.height && n.h <= l.height;
    });
    if (!inside.length) continue;
    const minX = Math.min(...inside.map((n) => n.x));
    const maxX = Math.max(...inside.map((n) => n.x + n.w));
    const pad = 40;
    return { x: minX - pad, y: l.y, w: maxX - minX + pad * 2, h: l.height };
  }
  return sceneBounds(scene);
}

export function sceneBounds(scene: Scene): Bounds {
  if (!scene.nodes.length) return { x: 0, y: 0, w: 100, h: 100 };
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const n of scene.nodes) {
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + n.w);
    maxY = Math.max(maxY, n.y + n.h);
  }
  for (const l of scene.lanes) {
    minY = Math.min(minY, l.y);
    maxY = Math.max(maxY, l.y + l.height);
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

/** Pan/zoom transform between world (layout) and screen (CSS px) space. */
export class Viewport {
  x = 0; // screen-space translation
  y = 0;
  scale = 1;

  toWorld(sx: number, sy: number): { x: number; y: number } {
    return { x: (sx - this.x) / this.scale, y: (sy - this.y) / this.scale };
  }

  zoomAt(sx: number, sy: number, factor: number): void {
    const next = Math.min(8, Math.max(0.02, this.scale * factor));
    const f = next / this.scale;
    this.x = sx - (sx - this.x) * f;
    this.y = sy - (sy - this.y) * f;
    this.scale = next;
  }

  fit(b: Bounds, viewW: number, viewH: number, pad = 40): void {
    const sw = (viewW - pad * 2) / Math.max(b.w, 1);
    const sh = (viewH - pad * 2) / Math.max(b.h, 1);
    // Very wide canvases (long EM matrices): fitting both axes makes nodes
    // microscopic — fit height instead and start at the left edge.
    if (b.w / Math.max(b.h, 1) > 4 * (viewW / Math.max(viewH, 1))) {
      this.scale = Math.min(2, Math.max(0.02, sh));
      this.x = pad - b.x * this.scale;
      this.y = (viewH - b.h * this.scale) / 2 - b.y * this.scale;
      return;
    }
    this.scale = Math.min(2, Math.max(0.02, Math.min(sw, sh)));
    this.x = (viewW - b.w * this.scale) / 2 - b.x * this.scale;
    this.y = (viewH - b.h * this.scale) / 2 - b.y * this.scale;
  }
}

/** Is a world-space point on a node's connect handle (right-edge circle)? */
export function hitHandle(
  n: SceneNode,
  wx: number,
  wy: number,
  scale: number,
): boolean {
  let r = 8 / Math.sqrt(scale); // slightly larger than drawn, easier to grab
  // the SAME anchor the renderer draws (EM2 · shape-geom.ts): grabbing a handle
  // that is not where you can see it is the kind of bug nobody reports, they
  // just stop using the gesture
  const vb = visibleBoxOf(n);
  const a = handleAnchor(vb);
  const dx = wx - a.x;
  const dy = wy - a.y;
  // TOCCARE · inside the drawing, the body wins over most of the handle: zoomed
  // out, a 32-unit extractor is 7 px on screen and a 16-unit handle radius
  // covered all of it, so pressing the glyph to MOVE it started a connector
  // (measured: 10 of 137 drags on TempluMare at 23 %). Outside the drawing the
  // handle keeps its whole radius.
  if (wx >= vb.x && wx <= vb.x + vb.w && wy >= vb.y && wy <= vb.y + vb.h)
    r = Math.min(r, vb.w * 0.25);
  return dx * dx + dy * dy <= r * r;
}

/**
 * Topmost node under a world-space point (nodes drawn in array order).
 *
 * TOCCARE · two passes. The exact silhouette first, top to bottom, so the node
 * that is really under the pointer always wins; only if none is, the same walk
 * again with `tol` (world units — the caller passes `HIT_TOL_PX / vp.scale`), so
 * a near miss lands on the nearest drawing instead of on empty canvas.
 */
export function hitTest(
  scene: Scene,
  wx: number,
  wy: number,
  tol = 0,
): SceneNode | null {
  // G3 · a liquid scene's nodes are DISCS: touched within their circle
  if ("liquid" in scene && (scene as { liquid?: unknown }).liquid) {
    let best: SceneNode | null = null;
    let bestD = Infinity;
    for (const n of scene.nodes) {
      const r = n.w / 2;
      const dx = wx - (n.x + r), dy = wy - (n.y + r);
      const d = Math.hypot(dx, dy);
      if (d <= r + tol && d - r < bestD) {
        bestD = d - r;
        best = n;
      }
    }
    return best;
  }
  for (const t of tol > 0 ? [0, tol] : [0]) {
    for (let i = scene.nodes.length - 1; i >= 0; i--) {
      const n = scene.nodes[i];
      if (n.collapsed) continue; // PD1 · collapsed-to-tablet node is not on the canvas
      if (wx < n.x - t || wx > n.x + n.w + t || wy < n.y - t || wy > n.y + n.h + t)
        continue;
      if (pointInNodeShape(n, wx, wy, t)) return n;
    }
  }
  return null;
}

/**
 * The rect the node's DRAWING occupies — what hover, selection ring, marquee,
 * connect handle and edge ports all use (TOCCARE).
 *
 * * a glyph → its fitted rect (`glyphRectOf`, the declared aspect);
 * * the property annotation → its whole box (it fills it);
 * * any shape → `drawBoxOf` (BR's 22 px rhombus, every other type its box).
 *
 * A glyph whose aspect is not declared keeps its box: better a target a little
 * larger than the drawing than one that changes shape when a bitmap decodes.
 */
export function visibleBoxOf(n: SceneNode): Box {
  const type = n.node.node_type;
  const data = n.node.data as Record<string, unknown> | undefined;
  // MICRO-PT3 · a pattern: its circle (the name's band under it is not the
  // shape — the handle and the halo hug the circle)
  if (isPatternType(type)) {
    const c = patternCircle(n, n.pattern);
    return { x: c.cx - c.r, y: c.cy - c.r, w: 2 * c.r, h: 2 * c.r };
  }
  if (drawsAsGlyph(type, data)) {
    if (type === "property") return { x: n.x, y: n.y, w: n.w, h: n.h };
    const a = glyphAspect(type, data);
    return a ? glyphRectOf(n, a) : { x: n.x, y: n.y, w: n.w, h: n.h };
  }
  return drawBoxOf(nodeStyle(type), n);
}

/** MICRO-PT148 p.4 · a stratigraphic node drawn as a small GLYPH with its name
 *  under it (the SE's hourglass): what hangs on a unit's corner would cover both,
 *  so the «PD» chip and the warning disc stand beside it. */
export const isGlyphUnit = (n: SceneNode): boolean => n.node.node_type !== "BR"
  && isStratigraphicType(n.node.node_type) && drawsAsGlyph(n.node.node_type, n.node.data as Record<string, unknown> | undefined);

/**
 * Inside the node's SILHOUETTE, not merely inside its box (EM1), or within `tol`
 * of it (TOCCARE).
 *
 * The box test alone was right while every type filled its box and wrong the
 * moment they stopped: a click 30 px to the right of BR's 22 px rhombus selected
 * it, and the corner of a triangle's box selected an SE that was not drawn there.
 * The geometry comes from `shape-geom.ts` — the same vertices the renderer
 * strokes — so what you can click is what you can see, by construction.
 *
 * Glyphs test their fitted rect (`visibleBoxOf`). They used to keep the whole
 * box because the fit was only known once the image had decoded; the aspect is
 * declared in `2d_glyphs` now, and a `document` — 90 × 32 of box around a 23 px
 * sheet — was the worst of it: 67 px of invisible wings that selected it.
 */
/** A 2D context for `isPointInPath` alone — never drawn, never attached. Null
 *  where there is no DOM (node, the checks): the hit test keeps the rect there. */
let hitCtx: CanvasRenderingContext2D | null | undefined;
function hitContext(): CanvasRenderingContext2D | null {
  if (hitCtx === undefined)
    hitCtx = typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;
  return hitCtx;
}

function pointInNodeShape(n: SceneNode, wx: number, wy: number, tol: number): boolean {
  const type = n.node.node_type;
  const data = n.node.data as Record<string, unknown> | undefined;
  // MICRO-PT3 · a pattern is touched on its circle
  if (isPatternType(type)) {
    const c = patternCircle(n, n.pattern);
    return Math.hypot(wx - c.cx, wy - c.cy) <= c.r + tol;
  }
  // the node's data too: a DTC node is a glyph even when its type is not (EM2)
  if (drawsAsGlyph(type, data)) {
    const rect = visibleBoxOf(n);
    if (!pointNearRect(rect, wx, wy, tol)) return false;
    // MICRO-PT144 · a glyph whose style names a polygon the ground layer does not
    // cover whole: the SE hourglass's first layer is the EMPTY upper triangle
    // only, so the full lower one was not clickable. The shape is the drawing.
    const gs = nodeStyle(type).shape;
    if (gs === "hourglass") return pointNearShape(gs, rect, wx, wy, tol);
    // SHIFT-A fase 6b · a glyph drawn from PATHS is touched on its drawing: the
    // first ground layer (`glyphContains`), with the same tolerance. A point in
    // the rect but off the silhouette — the corners around a disc — is not a
    // hit. No ground layer, or no Path2D: the rect, as before.
    const g = glyphFor(type, data);
    const ctx = g ? hitContext() : null;
    const on = g && ctx ? glyphContains(ctx, g, rect, wx, wy, tol) : null;
    return on ?? true;
  }
  const st = nodeStyle(type);
  return pointNearShape(st.shape, drawBoxOf(st, n), wx, wy, tol);
}
