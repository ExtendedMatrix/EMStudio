// MICRO-PT145 (E.D., 28 Dec 2026) · how a working note is drawn in the Matrix:
// the box of the visual rules (`node_styles.NOTE`: its yellow, its border), its
// text written in it, a dashed line to each thing it speaks of. A resolved note
// is attenuated. Drawing only (notes.ts has the geometry).
import { edgeStyle, nodeStyle } from "./palette";
import { noteLines, type Rect } from "./notes";
import type { Scene, SceneNode } from "./scene";
import type { EmEdge } from "./types";

const PAD = 7;
const PX = 11;
const LINE = 14;
/** how strong a resolved note is drawn */
export const RESOLVED_ALPHA = 0.42;

/** The lines a text takes in a width (`measure` in the same units): its own
 *  paragraphs, broken at the spaces, a long word broken where it must; no more
 *  than `max` lines, the last one ending in «…» when there is more. */
export function wrapNote(text: string, width: number, max: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  const fits = (s: string): boolean => measure(s) <= width;
  for (const para of text.replace(/\s+$/, "").split(/\r\n|\r|\n/)) {
    let cur = "";
    for (let word of para.split(/\s+/).filter(Boolean)) {
      if (cur && fits(`${cur} ${word}`)) { cur += ` ${word}`; continue; }
      if (cur) out.push(cur);
      while (!fits(word) && word.length > 1) {
        let k = word.length - 1;
        while (k > 1 && !fits(word.slice(0, k))) k--;
        out.push(word.slice(0, k));
        word = word.slice(k);
        if (out.length > max) break;
      }
      cur = word;
      if (out.length > max) break;
    }
    out.push(cur);
    if (out.length > max) break;
  }
  if (out.length <= max) return out;
  const cut = out.slice(0, Math.max(1, max));
  let last = cut[cut.length - 1];
  while (last && !fits(`${last}…`)) last = last.slice(0, -1);
  cut[cut.length - 1] = `${last.trimEnd()}…`;
  return cut;
}

const linesIn = (h: number): number => Math.max(1, Math.floor((h - 2 * PAD + 3) / LINE));

export function drawNote(ctx: CanvasRenderingContext2D, n: SceneNode, o: {
  scale: number; empty: string; text: boolean; mono: boolean; selected: boolean; hover: boolean;
  accent: string; soft: string; font: (w: number, px: number, italic?: boolean) => string;
}): void {
  const st = nodeStyle(n.node.node_type);
  ctx.save();
  if (n.note?.state === "resolved") ctx.globalAlpha *= RESOLVED_ALPHA;
  ctx.fillStyle = st.fill;
  ctx.fillRect(n.x, n.y, n.w, n.h);
  ctx.strokeStyle = o.mono ? "#000000" : st.border;
  ctx.lineWidth = Math.max(1, 1 / o.scale);
  ctx.strokeRect(n.x, n.y, n.w, n.h);
  if (o.text) {
    ctx.beginPath();
    ctx.rect(n.x, n.y, n.w, n.h);
    ctx.clip();
    const text = String(n.node.description ?? "").trim() || String(n.node.name ?? "").trim();
    ctx.font = o.font(500, PX, !text);
    ctx.fillStyle = st.textColor;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    wrapNote(text || o.empty, n.w - 2 * PAD, linesIn(n.h), (s) => ctx.measureText(s).width)
      .forEach((l, i) => ctx.fillText(l, n.x + PAD, n.y + PAD + i * LINE));
  }
  ctx.restore();
  if (!o.selected && !o.hover) return;
  ctx.save();
  ctx.strokeStyle = o.selected ? o.accent : o.soft;
  ctx.lineWidth = (o.selected ? 2.6 : 1.8) / o.scale;
  ctx.strokeRect(n.x - 2 / o.scale, n.y - 2 / o.scale, n.w + 4 / o.scale, n.h + 4 / o.scale);
  // the corner that resizes it: two strokes, on screen the same at every zoom
  const k = 1 / o.scale;
  ctx.lineWidth = 1.6 * k;
  ctx.strokeStyle = o.accent;
  ctx.beginPath();
  for (const d of [4, 8]) {
    ctx.moveTo(n.x + n.w - 2 * k, n.y + n.h - (d + 2) * k);
    ctx.lineTo(n.x + n.w - (d + 2) * k, n.y + n.h - 2 * k);
  }
  ctx.stroke();
  ctx.restore();
}

/** the lines of the notes, over the relations and under the boxes */
export function drawNoteLines(ctx: CanvasRenderingContext2D, scene: Scene, o: {
  scale: number; laneX: number; ink: string; accent: string; focus: (note: string, target: string) => boolean; picked: EmEdge | null;
}): void {
  const lines = noteLines(scene, o.laneX);
  if (!lines.length) return;
  const st = edgeStyle("is_about");
  const k = 1 / o.scale;
  ctx.save();
  for (const l of lines) {
    const hot = l.edge === o.picked || (!!o.picked?.id && l.edge.id === o.picked.id);
    const lit = hot || o.focus(l.note, l.target);
    ctx.globalAlpha = l.state === "resolved" && !lit ? RESOLVED_ALPHA : 0.9;
    ctx.strokeStyle = lit ? o.accent : o.ink;
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = Math.max(st.width, (hot ? 2.6 : 1.1) * k);
    ctx.setLineDash(st.dash.length ? st.dash.map((d) => d * Math.max(1, k * 0.7)) : [4 * k, 3 * k]);
    ctx.beginPath();
    ctx.moveTo(l.x1, l.y1);
    ctx.lineTo(l.x2, l.y2);
    ctx.stroke();
    // a dot where it touches what it speaks of: not an arrow (nothing is before)
    ctx.beginPath();
    ctx.arc(l.x2, l.y2, Math.max(2, 2.4 * k), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** the edge of the note's line within `tol` of a point, or null */
export function noteLineAt(scene: Scene, laneX: number, wx: number, wy: number, tol: number): EmEdge | null {
  let best: EmEdge | null = null, bd = tol;
  for (const l of noteLines(scene, laneX)) {
    const vx = l.x2 - l.x1, vy = l.y2 - l.y1, len = vx * vx + vy * vy;
    const u = len ? Math.max(0, Math.min(1, ((wx - l.x1) * vx + (wy - l.y1) * vy) / len)) : 0;
    const d = Math.hypot(wx - l.x1 - u * vx, wy - l.y1 - u * vy);
    if (d < bd) { bd = d; best = l.edge; }
  }
  return best;
}

/** the same box and lines in a figure (svg-export.ts) */
export function noteSvg(n: SceneNode, empty: string, esc: (s: string) => string): string {
  const st = nodeStyle(n.node.node_type);
  const text = String(n.node.description ?? "").trim() || String(n.node.name ?? "").trim() || empty;
  const rows = wrapNote(text, n.w - 2 * PAD, linesIn(n.h), (s) => s.length * 5.7);
  return `<g${n.note?.state === "resolved" ? ` opacity="${RESOLVED_ALPHA}"` : ""}>`
    + `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" fill="${st.fill}" stroke="${st.border}" stroke-width="1"/>`
    + rows.map((r, i) => `<text x="${n.x + PAD}" y="${n.y + PAD + i * LINE + 9}" font-size="${PX}" font-weight="500" fill="${st.textColor}">${esc(r)}</text>`).join("")
    + `</g>`;
}
export function noteLinesSvg(scene: Scene, laneX: number, ink: string): string[] {
  const st = edgeStyle("is_about");
  return noteLines(scene, laneX).map((l) =>
    `<line x1="${l.x1.toFixed(1)}" y1="${l.y1.toFixed(1)}" x2="${l.x2.toFixed(1)}" y2="${l.y2.toFixed(1)}" stroke="${ink}" stroke-width="${st.width}" stroke-dasharray="${(st.dash.length ? st.dash : [4, 3]).join(" ")}"${l.state === "resolved" ? ` stroke-opacity="${RESOLVED_ALPHA}"` : ""}/>`);
}
export type { Rect };
