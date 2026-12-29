/**
 * MICRO-PT146 (E.D., 28 Dec 2026) · the simulation of a stratigraphic event, as
 * the graph says it — pure (no page, no three.js).
 *
 * The bodies that move are the SHAPE of the event: `SE has_semantic_shape →
 * SemanticShape has_linked_resource → the animated .glb`. A graph converted
 * before s3Dgraphy 1.6.101 has that shape under a `geometry` property, as a
 * unit's proxy: read too, never rewritten. An event is not a unit: this shape
 * is no proxy, and the Space does not draw it as one (`space.ts`).
 *
 * Which body is a find, a hypothesis, the scene is NOT decided here: it is
 * `s3dgraphy.api.simulation_pieces`, asked through the bridge. The page only
 * cuts the head of the file (`glbHead`): the library reads nothing else.
 */
import type { EmNode } from "./types";

interface GraphLike { nodes: EmNode[]; edges: Array<{ id?: string; source: string; target: string; edge_type?: string }> }
const dataOf = (n: EmNode | undefined): Record<string, unknown> => (n?.data ?? {}) as Record<string, unknown>;

export const EVENT_TYPE = "SE";
export const GLB_MEDIA = "model/gltf-binary";

/** `s3dgraphy.api.simulation_pieces`, as it answers */
export interface SimPieces {
  event: string;
  units: string[];
  found: Array<{ name: string; node: string; in_unit: boolean; moving: boolean }>;
  hypothesised: string[];
  still: string[];
  missing: Array<{ name: string; node: string }>;
  duration: number | null;
  clips: string[];
}
export type PieceClass = "found" | "hypothesised" | "still";

export interface EventShape {
  shapeId: string;
  /** the `geometry` property of a converted graph; null: the edge is direct */
  propertyId: string | null;
  resource: EmNode | null;
  url: string;
}

export function isGlbResource(n: EmNode | undefined): boolean {
  const d = dataOf(n);
  return n?.node_type === "resource" && (d.media_type === GLB_MEDIA || /\.glb(?:$|[?#])/i.test(String(d.url ?? "")) || (!d.media_type && /\.glb$/i.test(String(n.name ?? ""))));
}

/** The shapes of an event: the direct ones first, then the converted ones. */
export function eventShapes(g: GraphLike, eventId: string): EventShape[] {
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  if (byId.get(eventId)?.node_type !== EVENT_TYPE) return [];
  const out = (id: string, type: string): string[] => g.edges.filter((e) => e.source === id && e.edge_type === type && byId.has(e.target)).map((e) => e.target);
  const shapes = (id: string): string[] => out(id, "has_semantic_shape").filter((s) => byId.get(s)?.node_type === "semantic_shape");
  const rows: Array<[string, string | null]> = shapes(eventId).map((s) => [s, null]);
  for (const p of out(eventId, "has_property"))
    if (byId.get(p)?.node_type === "property" && dataOf(byId.get(p)).property_type === "geometry")
      for (const s of shapes(p)) if (!rows.some(([x]) => x === s)) rows.push([s, p]);
  return rows.map(([shapeId, propertyId]) => {
    const linked = out(shapeId, "has_linked_resource").map((r) => byId.get(r)!).filter((n) => n.node_type === "resource");
    const resource = linked.find((n) => isGlbResource(n)) ?? linked[0] ?? null;
    return { shapeId, propertyId, resource, url: String(dataOf(resource ?? byId.get(shapeId)).url ?? "") };
  });
}
/** …the one the Space plays: the first with a file, else the first */
export function eventShape(g: GraphLike, eventId: string): EventShape | null {
  const all = eventShapes(g, eventId);
  return all.find((s) => s.resource || s.url) ?? all[0] ?? null;
}

/** The .glb already in the graph that may be the shape of an event: those of a
 *  document first (the simulation is one), each with the name of who holds it. */
export function glbChoices(g: GraphLike): Array<{ id: string; name: string; of: string }> {
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const holder = new Map<string, EmNode>();
  for (const e of g.edges) {
    if (e.edge_type !== "has_linked_resource") continue;
    const s = byId.get(e.source);
    if (s && (!holder.has(e.target) || s.node_type === "document")) holder.set(e.target, s);
  }
  return g.nodes.filter((n) => isGlbResource(n)).map((n) => {
    const h = holder.get(n.id);
    return { id: n.id, name: String(n.name ?? n.id), of: h ? String(h.name ?? h.id) : "", doc: h?.node_type === "document" };
  }).sort((a, b) => Number(b.doc) - Number(a.doc) || a.of.localeCompare(b.of, undefined, { numeric: true }) || a.name.localeCompare(b.name, undefined, { numeric: true }))
    .map(({ id, name, of }) => ({ id, name, of }));
}

/** What goes when an event leaves its file: the resources nothing else links
 *  (a document's stays), and — `all` — the shape and its converted property. */
export function eventShapeParts(g: GraphLike, s: EventShape, all: boolean): { nodes: string[]; edges: string[] } {
  const linked = g.edges.filter((e) => e.source === s.shapeId && e.edge_type === "has_linked_resource");
  const alone = linked.map((e) => e.target).filter((r) => !g.edges.some((e) => e.target === r && e.source !== s.shapeId));
  return { nodes: [...alone, ...(all ? [s.shapeId, ...(s.propertyId ? [s.propertyId] : [])] : [])],
           edges: linked.filter((e) => !alone.includes(e.target)).map((e) => e.id ?? "").filter(Boolean) };
}

// ── the file ────────────────────────────────────────────────────────────────

interface GlbJson { animations?: Array<{ channels?: unknown[] }> }

/** The JSON of a .glb and the file cut to it (a valid glb without its binary);
 *  null when it is not one. */
export function glbHead(buf: ArrayBuffer): { json: GlbJson; head: Uint8Array<ArrayBuffer> } | null {
  if (buf.byteLength < 20) return null;
  const v = new DataView(buf);
  if (v.getUint32(0, true) !== 0x46546c67 || v.getUint32(16, true) !== 0x4e4f534a) return null;
  const end = 20 + v.getUint32(12, true);
  if (end > buf.byteLength) return null;
  let json: GlbJson;
  try { json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, end - 20))) as GlbJson; } catch { return null; }
  const head = new Uint8Array(buf.slice(0, end));
  new DataView(head.buffer).setUint32(8, end, true);
  return { json, head };
}
export const isAnimated = (j: GlbJson): boolean => (j.animations ?? []).some((a) => (a.channels ?? []).length > 0);

export function base64Of(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

// ── the act (DTC) ───────────────────────────────────────────────────────────

/** What a `simulation` needs to be run again. The library says it in words, in
 *  the description of `dtc_kinds.process.simulation` (em_visual_rules), not as a
 *  list: these are the keys its own example writes; `check-simulation.mjs`
 *  compares them with both. */
export const SIMULATION_PARAMETERS = ["gravity", "friction", "seed", "step", "pieces", "duration"] as const;
/** a value typed: a number when it is one (a comma is a point), else the words */
export function parameterValue(typed: string): number | string | null {
  const s = typed.trim();
  if (!s) return null;
  return /^[-+]?\d+(?:[.,]\d+)?$/.test(s) ? Number(s.replace(",", ".")) : s;
}
