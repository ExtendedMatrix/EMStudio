// MICRO-PT145 (E.D., 28 Dec 2026) · the working notes of a graph: the Comment
// Node of the EM manual, a text on a yellow box, for who cleans the data.
//
// s3Dgraphy decides (`s3dgraphy/notes.py`, MICRO-COL8), this repeats it and
// `scripts/check-notes.mjs` compares the two on s3Dgraphy's own cases: which
// notes there are, in which order, what they speak of, the table and its columns.
//
// A note is a node (`comment`): its text is the `description`, `data.state` is
// `open` or `resolved`, `data.date` the day; `is_about` ties it to what it speaks
// of (any node, or none), `has_author` to who wrote it. IT IS NOT A DATUM: no
// calculation reads it. Where it is drawn and how big is the LAYOUT's
// (`layout.positions[note]`, and beside what in `layout.anchors`), never the
// node's.
//
// The second half is the drawing's geometry: the note is laid OVER the Matrix,
// in no lane and no group, so the units are where they are without it
// (`crates/em-core/src/notes.rs` keeps the same rule in the engine).
import { composeName } from "./person-name";
import { t } from "./i18n";
import { isRemoved } from "./crdt";
import { edgeRemoved } from "./epoch-lanes";
import { buildMembership } from "./folding";
import type { Scene, SceneNode } from "./scene";
import type { EmDocument, EmEdge, EmNode } from "./types";

export const NOTE_TYPE = "comment";
export const NOTE_ABOUT = "is_about";
export const NOTE_AUTHOR = "has_author";
export type NoteState = "open" | "resolved";

export const isNoteType = (t: string | undefined | null): boolean => t === NOTE_TYPE;
export const isNote = (n: { node_type?: string } | null | undefined): boolean => n?.node_type === NOTE_TYPE;
const dead = (n: EmNode): boolean => isRemoved(n as unknown as Record<string, unknown>);

export function noteState(n: EmNode | undefined): NoteState {
  return (n?.data as { state?: unknown } | undefined)?.state === "resolved" ? "resolved" : "open";
}
/** s3Dgraphy's edge ids (`notes.attach`, `notes.add_note`) */
export const aboutEdgeId = (note: string, node: string): string => `${note}_${NOTE_ABOUT}_${node}`;
export const authorEdgeId = (note: string, author: string): string => `${note}_${NOTE_AUTHOR}_${author}`;

/** What a list calls the note: its name, else the first line of its text
 *  (`notes.note_title`; counted in characters, as Python does). */
export function noteTitle(n: { name?: unknown; description?: unknown }, length = 60): string {
  const name = String(n.name ?? "").trim();
  const line = name || (String(n.description ?? "").split(/\r\n|\r|\n/).map((l) => l.trim()).find(Boolean) ?? "");
  const cs = [...line];
  return cs.length <= length ? line : cs.slice(0, length - 1).join("").trimEnd() + "…";
}

/** What the interface calls any node: a note by its title, or «Note»; the others
 *  by their name, else their id. */
export function nodeTitle(n: { id: string; name?: unknown; description?: unknown; node_type?: string }): string {
  return isNote(n) ? noteTitle(n) || t("note.one") : String(n.name || n.id);
}

/** The graph without its notes nor their edges: the same document when it has
 *  none (`notes.without_notes`). What the calculations read. */
export function withoutNotes<D extends { graph: { nodes: EmNode[]; edges: EmEdge[] } }>(doc: D): D {
  const ids = new Set(doc.graph.nodes.filter(isNote).map((n) => n.id));
  if (!ids.size) return doc;
  return { ...doc, graph: { ...doc.graph,
    nodes: doc.graph.nodes.filter((n) => !ids.has(n.id)),
    edges: doc.graph.edges.filter((e) => !ids.has(e.source) && !ids.has(e.target)) } };
}

// ── the list ────────────────────────────────────────────────────────────────

export interface NoteRef { id: string; name: string; node_type: string | null }
export interface NoteRow {
  id: string;
  title: string;
  text: string;
  state: NoteState;
  date: string | null;
  authors: Array<{ id: string; name: string }>;
  about: Array<NoteRef & { epochs: Array<{ id: string; name: string }> }>;
  /** it spoke of these, removed keeping their trace */
  removed: NoteRef[];
  /** it speaks of a node of another graph of the project */
  elsewhere: Array<{ graph_id: string; node_id: string }>;
  attached: boolean;
}

const MODEL_TYPES = new Set(["representation_model"]);
const MODEL_GROUP = "RepresentationModelNodeGroup";

/** The notes of a graph (`notes.notes`): the open ones first, then by date
 *  (undated last), then by title. */
export function notesOf(doc: EmDocument, state?: NoteState): NoteRow[] {
  const g = doc.graph;
  const ids = new Set(g.nodes.filter((n) => isNote(n) && !dead(n)).map((n) => n.id));
  if (!ids.size) return [];
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const out = new Map<string, EmEdge[]>();
  const spoken = new Set<string>();
  for (const e of g.edges)
    if (ids.has(e.source) && (e.edge_type === NOTE_ABOUT || e.edge_type === NOTE_AUTHOR) && !edgeRemoved(e)) {
      (out.get(e.source) ?? out.set(e.source, []).get(e.source)!).push(e);
      if (e.edge_type === NOTE_ABOUT) spoken.add(e.target);
    }
  // where each node spoken of is (`epoch_scope.node_epochs`): its first epoch,
  // then those it survives in; a model by the epochs that reach it
  const isEpoch = (id: string): boolean => byId.get(id)?.node_type === "EpochNode";
  const first = new Map<string, string[]>(), rest = new Map<string, string[]>();
  const put = (m: Map<string, string[]>, k: string, v: string): void => { (m.get(k) ?? m.set(k, []).get(k)!).push(v); };
  for (const e of g.edges) {
    if (edgeRemoved(e)) continue;
    if (spoken.has(e.source) && isEpoch(e.target)) {
      if (e.edge_type === "has_first_epoch") put(first, e.source, e.target);
      else if (e.edge_type === "survive_in_epoch") put(rest, e.source, e.target);
    } else if (spoken.has(e.target) && e.edge_type === "has_representation_model" && isEpoch(e.source)) {
      const t = String(byId.get(e.target)?.node_type);
      if (MODEL_TYPES.has(t) || t === MODEL_GROUP) put(rest, e.target, e.source);
    }
  }
  const nameOf = (n: EmNode): string => (isNote(n) ? noteTitle(n) : String(n.name || n.id));
  const epochs = (n: EmNode): Array<{ id: string; name: string }> =>
    (n.node_type === "EpochNode" ? [n.id] : [...new Set([...(first.get(n.id) ?? []), ...(rest.get(n.id) ?? [])])])
      .map((id) => ({ id, name: String(byId.get(id)?.name || id) }));
  const links = ((g as { links?: Array<{ source?: string; edge_type?: string; target?: { graph_id: string; node_id: string } }> }).links ?? [])
    .filter((l) => l.source && ids.has(l.source) && l.edge_type === NOTE_ABOUT && l.target);
  const rows: NoteRow[] = [];
  for (const id of ids) {
    const n = byId.get(id)!;
    const st = noteState(n);
    if (state && st !== state) continue;
    const row: NoteRow = { id, title: noteTitle(n), text: String(n.description ?? ""), state: st,
      date: String((n.data as { date?: unknown } | undefined)?.date ?? "") || null,
      authors: [], about: [], removed: [], elsewhere: links.filter((l) => l.source === id).map((l) => ({ ...l.target! })), attached: false };
    for (const e of out.get(id) ?? []) {
      const o = byId.get(e.target);
      if (!o) continue;
      if (e.edge_type === NOTE_AUTHOR) {
        row.authors.push({ id: o.id, name: composeName(o.name, (o.data as { surname?: unknown } | undefined)?.surname) || String(o.name || o.id) });
        continue;
      }
      const ref: NoteRef = { id: o.id, name: nameOf(o), node_type: o.node_type ?? null };
      if (dead(o)) row.removed.push(ref); else row.about.push({ ...ref, epochs: epochs(o) });
    }
    row.attached = !!(row.about.length || row.elsewhere.length);
    rows.push(row);
  }
  const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
  return rows.sort((a, b) => Number(a.state !== "open") - Number(b.state !== "open")
    || Number(a.date === null) - Number(b.date === null) || cmp(a.date ?? "", b.date ?? "")
    || cmp(a.title.toLowerCase(), b.title.toLowerCase()) || cmp(a.id, b.id));
}

/** The columns of the table, the library's (`notes.COLUMNS`). */
export const NOTE_COLUMNS = ["ID", "TEXT", "STATE", "AUTHOR", "DATE", "ABOUT_ID", "ABOUT_NAME", "ABOUT_TYPE", "EPOCH", "REMOVED"] as const;

export function notesTable(rows: NoteRow[]): string[][] {
  const join = (xs: Array<string | null>): string => xs.map((x) => String(x ?? "")).join("; ");
  return rows.map((r) => [r.id, r.text, r.state, join(r.authors.map((a) => a.name)), r.date ?? "",
    join([...r.about.map((a) => a.id), ...r.elsewhere.map((l) => `${l.graph_id}/${l.node_id}`)]),
    join(r.about.map((a) => a.name)), join(r.about.map((a) => a.node_type)),
    join(r.about.map((a) => a.epochs.map((e) => e.name).join(", "))), join(r.removed.map((a) => a.name))]);
}

/** The notes that speak of these nodes (about to be removed, or picked). */
export function notesAbout(doc: EmDocument, nodeIds: Iterable<string>): string[] {
  const want = new Set(nodeIds);
  const notes = new Set(doc.graph.nodes.filter((n) => isNote(n) && !dead(n)).map((n) => n.id));
  return [...new Set(doc.graph.edges.filter((e) => e.edge_type === NOTE_ABOUT && !edgeRemoved(e)
    && notes.has(e.source) && want.has(e.target) && !want.has(e.source)).map((e) => e.source))];
}

// ── the box ─────────────────────────────────────────────────────────────────

export interface Rect { x: number; y: number; w: number; h: number }
/** a note nobody has sized (em-core `NOTE_W`, `NOTE_H`), and the smallest */
export const NOTE_BOX = { w: 190, h: 84 };
export const NOTE_MIN = { w: 70, h: 34 };
const GAP = 18;

/** The first free spot around `at`: em-core's `free_beside`, the same walk. */
export function freeBeside(at: Rect, w: number, h: number, taken: readonly Rect[]): Rect {
  const hits = (a: Rect): boolean => taken.some((b) => a.x < b.x + b.w + GAP / 2 && b.x < a.x + a.w + GAP / 2
    && a.y < b.y + b.h + GAP / 2 && b.y < a.y + a.h + GAP / 2);
  for (let k = 0; k < 12; k++) {
    const d = GAP + k * 40;
    for (const [x, y] of [[at.x + at.w + d, at.y], [at.x - w - d, at.y], [at.x, at.y - h - d], [at.x, at.y + at.h + d]]) {
      const r = { x, y, w, h };
      if (!hits(r)) return r;
    }
  }
  return { x: at.x + at.w + GAP, y: at.y, w, h };
}

export interface NoteDrawing {
  state: NoteState;
  /** the node its place is told from (an id with an archival place), or null */
  by: string | null;
  /** what it speaks of, as drawn here: a scene node, or a lane */
  links: NoteLink[];
}
export interface NoteLink { target: string; node?: string; lane?: string; edge: EmEdge }

/** where a node of the graph is drawn in this scene: itself, its instance, the
 *  node its closed group hangs on, or the closed box it is in */
function drawnAs(scene: Scene, id: string, up: Map<string, string>): SceneNode | null {
  const seen = new Set<string>();
  for (let cur: string | undefined = id; cur && !seen.has(cur); cur = up.get(cur)) {
    seen.add(cur);
    const n = scene.byId.get(cur) ?? scene.nodes.find((x) => x.instanceOf === cur);
    if (n && !n.collapsed) return n;
    const host = scene.nodes.find((x) => x.pdCollapsed === cur);
    if (host) return host;
  }
  return null;
}

/**
 * Lay the notes over a Matrix already built (after «fare spazio»: they push
 * nobody). A note keeps its offset from the node it stands by — the one written
 * in `layout.anchors`, else the first it is about, else the nearest — so it is
 * beside it in the view's own layout too, whose places differ from the
 * document's. A note with no place goes in the first free spot beside it.
 */
export function seatNotes(scene: Scene, doc: EmDocument, notes: readonly EmNode[]): void {
  if (!notes.length) return;
  const arch = doc.layout?.positions ?? {};
  const up = buildMembership(doc).primaryOf;
  const ids = new Set(notes.map((n) => n.id));
  const about = new Map<string, EmEdge[]>();
  for (const e of doc.graph.edges)
    if (e.edge_type === NOTE_ABOUT && ids.has(e.source) && !edgeRemoved(e)) (about.get(e.source) ?? about.set(e.source, []).get(e.source)!).push(e);
  const boxOf = (n: SceneNode): Rect => scene.groupsById?.get(n.id) ?? n;
  const drawnBase = scene.nodes.filter((n) => !n.collapsed);
  const taken: Rect[] = drawnBase.map(boxOf);
  const laneRect = (id: string): Rect | null => {
    const l = scene.lanes.find((x) => x.id === id) ?? scene.subBands?.find((b) => b.phaseId === id);
    return l ? { x: 0, y: l.y + GAP, w: 0, h: 0 } : null;
  };
  const place = (n: EmNode, r: Rect, by: string | null): void => {
    const links: NoteLink[] = [];
    for (const e of about.get(n.id) ?? []) {
      const d = drawnAs(scene, e.target, up);
      if (d) links.push({ target: e.target, node: d.id, edge: e });
      else if (laneRect(e.target)) links.push({ target: e.target, lane: e.target, edge: e });
    }
    const sn: SceneNode = { id: n.id, ...r, node: n, note: { state: noteState(n), by, links } };
    if (doc.layout?.pinned?.includes(n.id)) sn.pinned = true;
    scene.nodes.push(sn);
    scene.byId.set(n.id, sn);
    taken.push(r);
  };
  const fresh: Array<{ n: EmNode; w: number; h: number }> = [];
  for (const n of notes) {
    const was = arch[n.id];
    const w = was?.w || NOTE_BOX.w, h = was?.h || NOTE_BOX.h;
    const anchor = doc.layout?.anchors?.find((a) => a.node === n.id);
    const usable = (id: string | undefined): SceneNode | null => {
      const s = id && !ids.has(id) ? scene.byId.get(id) : undefined;
      return s && !s.collapsed ? s : null;
    };
    let by = usable(anchor?.to) ?? (about.get(n.id) ?? []).map((e) => usable(e.target)).find(Boolean) ?? null;
    if (!by && was) {
      const cx = was.x + w / 2, cy = was.y + h / 2;
      let best = Infinity;
      for (const s of drawnBase) {
        const a = arch[s.id];
        if (!a) continue;
        const d = (a.x + a.w / 2 - cx) ** 2 + (a.y + a.h / 2 - cy) ** 2;
        if (d < best) { best = d; by = s; }
      }
    }
    const at = by ? boxOf(by) : null;
    const base = by ? arch[by.id] : undefined;
    if (at && was && base) place(n, { x: at.x + was.x - base.x, y: at.y + was.y - base.y, w, h }, by!.id);
    else if (at && anchor && anchor.to === by!.id) place(n, { x: at.x + (anchor.dx ?? 0), y: at.y + (anchor.dy ?? 0), w, h }, by!.id);
    else if (was && !by) place(n, { x: was.x, y: was.y, w, h }, null);
    else fresh.push({ n, w, h });
  }
  for (const f of fresh) {
    let at: Rect | null = null, by: string | null = null;
    for (const e of about.get(f.n.id) ?? []) {
      const d = drawnAs(scene, e.target, up);
      if (d) { at = boxOf(d); by = scene.byId.has(d.id) ? d.id : null; break; }
      if ((at = laneRect(e.target))) break;
    }
    place(f.n, freeBeside(at ?? { x: -GAP, y: scene.lanes[0]?.y ?? 0, w: 0, h: 0 }, f.w, f.h, taken), by);
  }
}

/** What to write when the hand puts a note at `r` in this scene: its rectangle
 *  in the document's own layout, and the node it stands by with its offset. */
export function noteWrite(scene: Scene, doc: EmDocument, id: string, r: Rect, by?: string | null): { rect: Rect; to: string | null; dx: number; dy: number } {
  const arch = doc.layout?.positions ?? {};
  const has = (x: string | null | undefined): x is string =>
    !!x && !!arch[x] && !!scene.byId.get(x) && !scene.byId.get(x)!.collapsed && !isNote(scene.byId.get(x)!.node);
  const sn = scene.byId.get(id);
  let to: string | null = has(by) ? by : has(sn?.note?.by) ? sn!.note!.by : sn?.note?.links.map((l) => l.node).find(has) ?? null;
  if (!to) {
    let best = Infinity;
    for (const s of scene.nodes) {
      if (!has(s.id)) continue;
      const d = (s.x + s.w / 2 - r.x - r.w / 2) ** 2 + (s.y + s.h / 2 - r.y - r.h / 2) ** 2;
      if (d < best) { best = d; to = s.id; }
    }
  }
  if (!to) return { rect: { ...r }, to: null, dx: 0, dy: 0 };
  const v = scene.groupsById?.get(to) ?? scene.byId.get(to)!;
  const dx = r.x - v.x, dy = r.y - v.y;
  return { rect: { x: arch[to].x + dx, y: arch[to].y + dy, w: r.w, h: r.h }, to, dx, dy };
}

/** the segment from a note's border to what it speaks of */
export function noteLine(a: Rect, b: Rect): { x1: number; y1: number; x2: number; y2: number } {
  const cut = (r: Rect, tx: number, ty: number): { x: number; y: number } => {
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2, dx = tx - cx, dy = ty - cy;
    if (!dx && !dy) return { x: cx, y: cy };
    const k = Math.min(1, Math.min(dx ? r.w / 2 / Math.abs(dx) : Infinity, dy ? r.h / 2 / Math.abs(dy) : Infinity));
    return { x: cx + dx * k, y: cy + dy * k };
  };
  const p = cut(a, b.x + b.w / 2, b.y + b.h / 2), q = cut(b, a.x + a.w / 2, a.y + a.h / 2);
  return { x1: p.x, y1: p.y, x2: q.x, y2: q.y };
}

/** the lines of a scene's notes, from where the boxes are now (a drag moves
 *  them); an epoch is reached at `laneX`, where its name is written */
export function noteLines(scene: Scene, laneX: number): Array<{ note: string; target: string; edge: EmEdge; state: NoteState; x1: number; y1: number; x2: number; y2: number }> {
  const out: ReturnType<typeof noteLines> = [];
  for (const n of scene.nodes) {
    for (const l of n.note?.links ?? []) {
      let b: Rect | null = null;
      if (l.node) { const t = scene.byId.get(l.node) ?? scene.nodes.find((x) => x.id === l.node); b = t ? scene.groupsById?.get(t.id) ?? t : null; }
      else {
        const lane = scene.lanes.find((x) => x.id === l.lane) ?? scene.subBands?.find((x) => x.phaseId === l.lane);
        if (lane) b = { x: laneX, y: lane.y + lane.height / 2, w: 0, h: 0 };
      }
      if (b) out.push({ note: n.id, target: l.target, edge: l.edge, state: n.note!.state, ...noteLine(n, b) });
    }
  }
  return out;
}

/** the bottom right corner, where a note is resized */
export function noteCorner(n: Rect, wx: number, wy: number, scale: number): boolean {
  const r = Math.min(12 / Math.max(scale, 0.05), Math.min(n.w, n.h) / 2);
  return wx >= n.x + n.w - r && wx <= n.x + n.w + r / 3 && wy >= n.y + n.h - r && wy <= n.y + n.h + r / 3;
}
