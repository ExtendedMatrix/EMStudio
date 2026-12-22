/**
 * MICRO-PT93 (E.D., 21 Dec 2026, «ok a tutte» on PT92's F4: «nella faccetta
 * Matrix i work sono cornici richiudibili attorno alle loro unità») · THE WORKS
 * AS FRAMES IN THE MATRIX — the second half of F4.
 *
 * The SAME rule as the Work facet's bands (work-bands.ts): a work's life and
 * the epochs it meets are s3Dgraphy's, asked to the bridge's public route
 * `/work-lives` (`functional_units.declared_life`, else
 * `functional_relations.proposed_life`, `functional_matrix.lanes_of_life`,
 * `heritage.crowned_works`): nothing of it is computed here. What this module
 * adds is only GEOMETRY of the drawing: in each lane of its life where the
 * Matrix draws members of the work, a frame around their boxes (and around the
 * frames of its sub-works, which stand inside, one pad further in).
 *
 * - the crowned work: the gold border (the bands' gold);
 * - a PROPOSED life: a dashed border; a DECLARED one: a full border;
 * - a work with no life known: a dotted border (as the bands' «undated»).
 *
 * A CLOSED frame is a tab with the work's name and the number of its members;
 * its members (and its sub-works) leave the drawing (`hiddenBy`) — a view
 * state, never written, the layout untouched (the engine's places stay: a
 * closed frame does not re-flow the lane). A member drawn in a lane that is
 * NOT in the work's life is not framed there (it is counted as «outside»).
 *
 * Pure but for `drawWorkFrames` (canvas): no DOM, no store.
 */
import type { WorkLife, WorkLives } from "./work-bands";
import type { ClosedWork } from "./work-closed";
import { BETWEEN_COLOUR, BETWEEN_DASH, CROWN_GAP_PX, CROWN_GOLD, CROWN_WIDTH_PX, WORK_GREY, WORK_LINE_PX,
         evidenceColour, lifeDash } from "./work-style";
import { drawParent } from "./work-closed";

/** MICRO-PT96 · the frame's ink when no evidence is known: the rules' grey
 *  (the gold and the strokes are the rules' too: work-style.ts) */
export const FRAME_INK = WORK_GREY;
const FRAME_W = WORK_LINE_PX;
/** the chrome is in SCREEN pixels (the Matrix is drawn far out: a world
 *  measure would vanish): the room around the members, the room over a
 *  sub-work for its plate, the plate's height and its letters */
const PAD_PX = 6;
const HEADROOM_PX = 22;
const PLATE_PX = 18;
const CHAR_PX = 6.1;
const NAME_MAX = 44;

export interface BoxLike { x: number; y: number; w: number; h: number }
export interface LaneLike { id: string; y: number; height: number }
export interface SceneLike {
  lanes: LaneLike[];
  byId: Map<string, BoxLike & { instanceOf?: string }>;
  nodes: Array<BoxLike & { id: string; instanceOf?: string }>;
}

export interface WorkFrame {
  work: string;
  name: string;
  /** the scene lane it stands in */
  lane: string;
  x: number; y: number; w: number; h: number;
  from: WorkLife["from"];
  crowned: boolean;
  /** MICRO-PT96 · the work's evidence (s3Dgraphy, `/work-lives`): the border's colour */
  evidence: string | null;
  closed: boolean;
  depth: number;
  /** the units inside (its members drawn in this lane, and its sub-works') */
  inside: string[];
  /** every member of the work (and of its sub-works), all lanes: the tab's number */
  count: number;
  /** members drawn in a lane out of the work's life */
  outside: number;
  /** a closed frame's parent is closed too: the frame is not drawn */
  hidden: boolean;
}

export interface WorkFrames {
  frames: WorkFrame[];
  /** node id → the closed work that hides it */
  hiddenBy: Map<string, string>;
}

/** the lane of the scene a box stands in (by its centre), else null */
function laneAt(lanes: LaneLike[], b: BoxLike): string | null {
  const cy = b.y + b.h / 2;
  for (const l of lanes) if (cy >= l.y && cy <= l.y + l.height) return l.id;
  return null;
}

/** the parents of every work: MICRO-PT96 · its INNERMOST container («nested: once») */
function parentsOf(w: WorkLives): Map<string, string> {
  return drawParent(w);
}

/**
 * The frames of the works on a Matrix scene. `closed`: the works the person
 * closed (in this window). Sub-works first (deepest), so a parent wraps the
 * frames of its children in the same lane.
 */
export function workFrames(w: WorkLives | null | undefined, scene: SceneLike | null | undefined,
                           closed: ReadonlySet<string> = new Set(), scale = 1): WorkFrames {
  const out: WorkFrames = { frames: [], hiddenBy: new Map() };
  const k = 1 / Math.max(scale, 0.02);
  const PAD = PAD_PX * k;
  if (!w || !scene || !w.works.length || !scene.lanes.length) return out;
  const byId = new Map(w.works.map((x) => [x.work, x]));
  const up = parentsOf(w);
  const depthOf = (id: string): number => {
    let d = 0;
    const seen = new Set<string>();
    for (let cur = up.get(id); cur && !seen.has(cur) && d < 12; cur = up.get(cur)) { seen.add(cur); d++; }
    return d;
  };
  // the boxes drawn for a node: its own and its instances' (a unit drawn in several lanes)
  const boxesOf = new Map<string, Array<BoxLike & { id: string }>>();
  for (const n of scene.nodes) {
    const k = n.instanceOf ?? n.id;
    (boxesOf.get(k) ?? boxesOf.set(k, []).get(k)!).push(n);
  }
  const sceneLaneIds = new Set(scene.lanes.map((l) => l.id));
  // every member of a work and of its sub-works (the tab's number)
  const allMembers = (id: string, seen = new Set<string>()): Set<string> => {
    const acc = new Set<string>();
    if (seen.has(id)) return acc;
    seen.add(id);
    const x = byId.get(id);
    if (!x) return acc;
    for (const m of x.members) acc.add(m.id);
    for (const c of x.children) for (const m of allMembers(c, seen)) acc.add(m);
    return acc;
  };
  const order = [...w.works].sort((a, b) => depthOf(b.work) - depthOf(a.work));
  // per work, per lane: the frame (children first, so parents can wrap them)
  const frameOf = new Map<string, Map<string, WorkFrame>>();
  for (const x of order) {
    // the life's lanes, when they are this Matrix's (a Matrix by horizons has others: then no check)
    const life = x.lanes.some((id) => sceneLaneIds.has(id)) ? new Set(x.lanes) : null;
    const per = new Map<string, { boxes: BoxLike[]; inside: string[] }>();
    let outside = 0;
    for (const m of x.members) {
      for (const b of boxesOf.get(m.id) ?? []) {
        const lane = laneAt(scene.lanes, b);
        if (!lane) continue;
        if (life && !life.has(lane)) { outside++; continue; }
        const p = per.get(lane) ?? per.set(lane, { boxes: [], inside: [] }).get(lane)!;
        p.boxes.push(b);
        p.inside.push(b.id);
      }
    }
    for (const c of x.children) {
      // MICRO-PT96 · a sub-work drawn as a node (closed): its box is inside
      const node = up.get(c) === x.work ? scene.byId.get(c) : undefined;
      if (node && !frameOf.get(c)?.size) {
        const lane = laneAt(scene.lanes, node);
        if (lane && (!life || life.has(lane))) {
          const p = per.get(lane) ?? per.set(lane, { boxes: [], inside: [] }).get(lane)!;
          p.boxes.push(node);
          p.inside.push(c);
        }
      }
      if (up.get(c) !== x.work) continue;   // drawn once, in its innermost container
      for (const [lane, f] of frameOf.get(c) ?? []) {
        const p = per.get(lane) ?? per.set(lane, { boxes: [], inside: [] }).get(lane)!;
        p.boxes.push(f);
        p.inside.push(...f.inside);
      }
    }
    const count = allMembers(x.work).size;
    const mine = new Map<string, WorkFrame>();
    for (const [lane, p] of per) {
      if (!p.boxes.length) continue;
      const x0 = Math.min(...p.boxes.map((b) => b.x)), y0 = Math.min(...p.boxes.map((b) => b.y));
      const x1 = Math.max(...p.boxes.map((b) => b.x + b.w)), y1 = Math.max(...p.boxes.map((b) => b.y + b.h));
      // over a sub-work's frame, the room for its plate (which straddles its top edge)
      const top = x.children.some((c) => frameOf.get(c)?.has(lane)) ? HEADROOM_PX * k : PAD;
      const f: WorkFrame = {
        work: x.work, name: x.name || x.work, lane,
        x: x0 - PAD, y: y0 - top, w: x1 - x0 + 2 * PAD, h: y1 - y0 + top + PAD,
        from: x.from, crowned: !!x.crowned, evidence: (x as WorkLife & { evidence?: string | null }).evidence ?? null,
        closed: closed.has(x.work), depth: depthOf(x.work),
        inside: [...new Set(p.inside)], count, outside, hidden: false,
      };
      mine.set(lane, f);
      out.frames.push(f);
    }
    frameOf.set(x.work, mine);
  }
  // closed: a tab at the frame's corner; what it held leaves the drawing; the
  // frames inside a closed one are not drawn (outermost closed wins)
  const outerFirst = [...out.frames].sort((a, b) => a.depth - b.depth);
  for (const f of outerFirst) {
    if (out.hiddenBy.has(`frame:${f.work}:${f.lane}`)) { f.hidden = true; continue; }
    if (!f.closed) continue;
    for (const id of f.inside) if (!out.hiddenBy.has(id)) out.hiddenBy.set(id, f.work);
    for (const g of out.frames) if (g !== f && g.lane === f.lane && g.depth > f.depth && g.inside.every((id) => f.inside.includes(id)))
      out.hiddenBy.set(`frame:${g.work}:${g.lane}`, f.work);
  }
  // a frame whose units another closed frame took away is not drawn either
  // (Templu's twin works: the same members under two works)
  for (const f of out.frames) {
    if (f.hidden || !f.inside.length) continue;
    if (f.inside.every((id) => out.hiddenBy.has(id) && out.hiddenBy.get(id) !== f.work)) f.hidden = true;
  }
  return out;
}

/** the PLATE of a frame (world units at `scale`): over its top-left edge,
 *  «▾ name» when open, «▸ name · N members» when closed */
export function plateOf(f: WorkFrame, scale: number, membersText: (n: number) => string = (n) => String(n),
                        minX = -Infinity): BoxLike & { text: string } {
  const k = 1 / Math.max(scale, 0.02);
  const name = f.name.length > NAME_MAX ? `${f.name.slice(0, NAME_MAX - 1)}…` : f.name;
  const text = `${f.crowned ? "♛ " : ""}${name}${f.closed ? ` · ${membersText(f.count)}` : ""}`;
  const w = (text.length * CHAR_PX + 30) * k;
  const h = PLATE_PX * k;
  // clear of the lanes' chips pinned on the left of the screen (`minX`), inside the frame
  const x = Math.max(f.x + 6 * k, Math.min(minX, f.x + f.w - w - 6 * k));
  return { x, y: f.y - h / 2, w, h, text };
}

/** the nodes a closed frame hides (the frames' own keys left out) */
export function hiddenNodes(fr: WorkFrames): Set<string> {
  return new Set([...fr.hiddenBy.keys()].filter((k) => !k.startsWith("frame:")));
}

export type FrameHit = { frame: WorkFrame; part: "toggle" | "head" };

/** the head of a frame under a world point: its «▸/▾» or its name (the
 *  innermost first: a sub-work's head inside its parent's frame) */
export function frameAt(fr: WorkFrames, wx: number, wy: number, scale = 1,
                        membersText?: (n: number) => string, minX = -Infinity): FrameHit | null {
  const live = fr.frames.filter((f) => !f.hidden).sort((a, b) => b.depth - a.depth);
  for (const f of live) {
    const p = plateOf(f, scale, membersText, minX);
    if (wx < p.x || wx > p.x + p.w || wy < p.y || wy > p.y + p.h) continue;
    return { frame: f, part: wx <= p.x + 20 / Math.max(scale, 0.02) ? "toggle" : "head" };
  }
  return null;
}

export interface FrameInk {
  ink: string;
  muted: string;
  bg: string;
  font: (weight: number, size: number) => string;
  membersText: (n: number) => string;
}

/** MICRO-PT96 · the line is the life (`render_modes.work_life`), the colour the evidence */
const dashOf = (f: { from: WorkLife["from"] }, k: number): number[] => lifeDash(f.from).map((d) => d * k);
const widthOf = (_f: WorkFrame, k: number, on: boolean): number => FRAME_W * k * (on ? 1.6 : 1);
const inkOf = (f: { evidence: string | null }): string => evidenceColour(f.evidence);

/** Draws the open frames in WORLD units (the caller set the camera's
 *  transform), under the edges and the nodes; lines keep their screen size. */
export function drawWorkFrames(ctx: CanvasRenderingContext2D, fr: WorkFrames, scale: number,
                               _ink: FrameInk, selected?: ReadonlySet<string>): void {
  if (!fr.frames.length) return;
  const k = 1 / Math.max(scale, 0.02);
  ctx.save();
  for (const f of [...fr.frames].sort((a, b) => a.depth - b.depth)) {
    if (f.hidden || f.closed) continue;
    ctx.setLineDash(dashOf(f, k));
    ctx.lineWidth = widthOf(f, k, !!selected?.has(f.work));
    ctx.strokeStyle = inkOf(f);
    ctx.beginPath();
    roundRect(ctx, f.x, f.y, f.w, f.h, Math.min(10 * k, f.h / 3, f.w / 3));
    ctx.stroke();
    // MICRO-PT96 B2 · the crown: a second line, outside, solid gold
    if (f.crowned) {
      const g = CROWN_GAP_PX * k;
      ctx.setLineDash([]);
      ctx.lineWidth = CROWN_WIDTH_PX * k;
      ctx.strokeStyle = CROWN_GOLD;
      ctx.beginPath();
      roundRect(ctx, f.x - g, f.y - g, f.w + 2 * g, f.h + 2 * g, Math.min(10 * k + g, (f.h + 2 * g) / 3, (f.w + 2 * g) / 3));
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Draws the PLATES over everything (world units, screen-sized): «▾ name»
 *  on an open frame, «▸ name · N members» for a closed one — what the click
 *  reaches first (`frameAt`). */
export function drawWorkPlates(ctx: CanvasRenderingContext2D, fr: WorkFrames, scale: number,
                               ink: FrameInk, selected?: ReadonlySet<string>, minX = -Infinity): void {
  if (!fr.frames.length) return;
  const k = 1 / Math.max(scale, 0.02);
  ctx.save();
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  for (const f of [...fr.frames].sort((a, b) => a.depth - b.depth)) {
    if (f.hidden) continue;
    const p = plateOf(f, scale, ink.membersText, minX);
    ctx.setLineDash(dashOf(f, k));
    ctx.lineWidth = widthOf(f, k, !!selected?.has(f.work));
    ctx.strokeStyle = f.crowned ? CROWN_GOLD : inkOf(f);
    ctx.fillStyle = ink.bg;
    ctx.beginPath();
    roundRect(ctx, p.x, p.y, p.w, p.h, p.h / 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = f.crowned ? CROWN_GOLD : ink.muted;
    ctx.font = ink.font(700, 10 * k);
    ctx.fillText(f.closed ? "▸" : "▾", p.x + 7 * k, p.y + p.h / 2);
    ctx.fillStyle = f.crowned ? CROWN_GOLD : ink.ink;
    ctx.font = ink.font(600, 10.5 * k);
    ctx.fillText(p.text, p.x + 20 * k, p.y + p.h / 2, p.w - 26 * k);
  }
  ctx.restore();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

// ── MICRO-PT96 · THE CLOSED WORK AS A NODE ──────────────────────────────────
//
// The node's box is the layout's (em-core `collapse`, world units like every
// box of the Matrix). Its border: the evidence's colour, the life's line, the
// crown's outer gold line (work-style.ts, the visual rules 1.6.75); inside
// «▸ ♛ name» and the count. Above it, when it lives in later epochs, the
// continuity node's sign: the life line up to the last epoch it lives in and
// the black rhombus where it stops (none when it still lives: the line
// reaches the top). Drawing only.

export interface ClosedInk {
  ink: string;
  muted: string;
  bg: string;
  accent: string;
  /** the continuity node's ink (node_styles.BR) */
  rhombus: string;
  font: (weight: number, size: number) => string;
  countText: (cw: ClosedWork) => string;
}

/** a closed work's node, in world units (the camera's transform set) */
export function drawClosedNode(ctx: CanvasRenderingContext2D, b: BoxLike, cw: ClosedWork, scale: number,
                               ink: ClosedInk, selected: boolean, hover: boolean): void {
  const k = 1 / Math.max(scale, 0.02);
  const r = b.h / 2;
  const lw = Math.max(WORK_LINE_PX * 1.4, 1.2 * k);
  ctx.save();
  if (cw.crowned) {
    const g = Math.max(CROWN_GAP_PX * 1.6, CROWN_GAP_PX * k * 0.8);
    ctx.setLineDash([]);
    ctx.lineWidth = Math.max(CROWN_WIDTH_PX * 1.2, CROWN_WIDTH_PX * k * 0.7);
    ctx.strokeStyle = CROWN_GOLD;
    ctx.beginPath();
    roundRect(ctx, b.x - g, b.y - g, b.w + 2 * g, b.h + 2 * g, r + g);
    ctx.stroke();
  }
  ctx.fillStyle = ink.bg;
  ctx.strokeStyle = evidenceColour(cw.evidence);
  ctx.lineWidth = lw;
  ctx.setLineDash(lifeDash(cw.from).map((d) => d * Math.max(1.4, 0.9 * k)));
  ctx.beginPath();
  roundRect(ctx, b.x, b.y, b.w, b.h, r);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);
  if (selected || hover) {
    ctx.strokeStyle = selected ? ink.accent : ink.muted;
    ctx.lineWidth = (selected ? 3 : 1.6) * k;
    ctx.beginPath();
    roundRect(ctx, b.x - 3 * k, b.y - 3 * k, b.w + 6 * k, b.h + 6 * k, r + 3 * k);
    ctx.stroke();
  }
  // the words: a world size, readable when the Matrix is read (like a unit's name)
  const fs = Math.min(b.h * 0.3, 13);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = cw.crowned ? CROWN_GOLD : ink.ink;
  ctx.font = ink.font(700, fs);
  // «▸» at the left end, where a click opens the work (closedToggleAt)
  ctx.fillText("▸", b.x + r * 0.75, b.y + b.h / 2);
  const name = `${cw.crowned ? "♛ " : ""}${cw.name}`;
  ctx.fillText(name, b.x + b.w / 2 + r * 0.25, b.y + b.h * 0.36, b.w - 2 * r);
  ctx.fillStyle = ink.muted;
  ctx.font = ink.font(500, fs * 0.82);
  ctx.fillText(ink.countText(cw), b.x + b.w / 2 + r * 0.25, b.y + b.h * 0.7, b.w - 2 * r);
  ctx.restore();
}

/** the toggle of a closed node (its «▸»): a click there opens it */
export function closedToggleAt(b: BoxLike, wx: number, wy: number): boolean {
  return wx >= b.x && wx <= b.x + Math.min(b.w, b.h * 1.5) && wy >= b.y && wy <= b.y + b.h;
}

export interface LaneY { id: string; y: number; height: number }

/** the life line of a closed work that lives in later epochs (the continuity
 *  node's sign), and where the lines of a lane meet it: x, the lane's middle */
export function lifeLineOf(b: BoxLike, cw: ClosedWork, lanes: readonly LaneY[]): { x: number; top: number; bottom: number; rhombus: boolean } | null {
  if (!cw.from || cw.lanes.length < 2) return null;
  const ys = cw.lanes.map((id) => lanes.find((l) => l.id === id)).filter((l): l is LaneY => !!l);
  if (ys.length < 2) return null;
  const newest = ys.reduce((a, l) => (l.y < a.y ? l : a));
  const sceneTop = Math.min(...lanes.map((l) => l.y));
  const top = cw.alive ? sceneTop + 6 : newest.y + 10;
  return { x: b.x + b.w / 2, top, bottom: b.y, rhombus: !cw.alive };
}

export function drawLifeLine(ctx: CanvasRenderingContext2D, line: NonNullable<ReturnType<typeof lifeLineOf>>,
                             scale: number, ink: ClosedInk): void {
  const k = 1 / Math.sqrt(Math.max(scale, 0.02));
  ctx.save();
  ctx.strokeStyle = ink.rhombus;
  ctx.fillStyle = ink.rhombus;
  ctx.lineWidth = 1.6 * k;
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(line.x, line.bottom);
  ctx.lineTo(line.x, line.top);
  ctx.stroke();
  if (line.rhombus) {
    // the continuity node: a black rhombus (0.7 of a unit's 32) and the bar of an end
    const s = 0.7 * 32 / 2;
    const cy = line.top - s;
    ctx.beginPath();
    ctx.moveTo(line.x, cy - s);
    ctx.lineTo(line.x + s, cy);
    ctx.lineTo(line.x, cy + s);
    ctx.lineTo(line.x - s, cy);
    ctx.closePath();
    ctx.fill();
    const a = Math.max(5, 7 * k);
    ctx.lineWidth = 2.4 * k;
    ctx.beginPath();
    ctx.moveTo(line.x - a, line.top + a * 0.5);
    ctx.lineTo(line.x + a, line.top + a * 0.5);
    ctx.stroke();
  }
  ctx.restore();
}

/** «×N» beside a line's end on the unit outside (world units, screen-sized) */
export function drawLineCount(ctx: CanvasRenderingContext2D, x: number, y: number, n: number, scale: number,
                              ink: ClosedInk): void {
  if (n < 2) return;
  const k = 1 / Math.max(scale, 0.02);
  ctx.save();
  ctx.font = ink.font(700, 10.5 * k);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const text = `×${n}`;
  const w = ctx.measureText(text).width + 8 * k;
  ctx.fillStyle = ink.bg;
  ctx.strokeStyle = ink.muted;
  ctx.lineWidth = 1 * k;
  ctx.beginPath();
  roundRect(ctx, x, y - 8 * k, w, 16 * k, 8 * k);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = ink.ink;
  ctx.fillText(text, x + 4 * k, y);
  ctx.restore();
}

/** a unit IN BETWEEN: the amber dashed stroke from the closed node to it, and
 *  «↑a ↓b» (how many arrows come from above, how many go below) */
export function drawBetween(ctx: CanvasRenderingContext2D, from: BoxLike, to: BoxLike, after: number, before: number,
                            scale: number, ink: ClosedInk): void {
  const k = 1 / Math.max(scale, 0.02);
  const right = to.x > from.x + from.w / 2;
  const x0 = right ? from.x + from.w : from.x, y0 = from.y + from.h / 2;
  const x1 = right ? to.x : to.x + to.w, y1 = to.y + to.h / 2;
  const mx = (x0 + x1) / 2;
  ctx.save();
  ctx.strokeStyle = BETWEEN_COLOUR;
  ctx.lineWidth = 1.8 * k;
  ctx.setLineDash(BETWEEN_DASH.map((d) => d * k));
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(mx, y0);
  ctx.lineTo(mx, y1);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = ink.font(700, 10 * k);
  ctx.textBaseline = "middle";
  ctx.textAlign = right ? "left" : "right";
  ctx.fillStyle = BETWEEN_COLOUR;
  const tx = right ? to.x + to.w + 5 * k : to.x - 5 * k;
  ctx.fillText(`↓${after} ↑${before}`, tx, y1);
  ctx.restore();
}
