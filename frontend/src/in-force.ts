/**
 * MICRO-PT120 (E.D., 25 Dec 2026, 08:31: «Sì a tutto») · THE PLACEMENT IN
 * FORCE, read in ONE place. A model may carry several
 * `registration_transform`s (placing again keeps the history, MICRO-PT116);
 * only the one in force says where it is, whether it is metric and whether it
 * is placed — s3Dgraphy 1.6.0.dev240 (`geometry.registration.
 * registration_in_force`, `photogrammetry.is_metric` / `is_placed`). The
 * older placements are provenance and lend nothing to the new one.
 *
 * «In force» is the LAST ADDED, read from the graph as s3Dgraphy reads it: the
 * transform with the latest birth stamp (`created_at`) wins; equal stamps, and
 * transforms without one, are ordered as the file lists their
 * `has_registration_transform` edges, the later winning; a stamped transform
 * always beats an unstamped one. EMStudio stamps every placement it writes
 * (by hand, «Go back to this one», the control points' desk), so in the page
 * the stamp and the order of the file agree.
 *
 * The four components (`placementOriginsOf` = s3Dgraphy
 * `placement_origins_of`): the declaration (`data.<component>_origin`) wins;
 * undeclared, a transform with a control set is `control` (the scale not when
 * `scaled: false`); otherwise null — «I don't know», never metric.
 * Pure: `check-place-model.mjs` (parity with s3Dgraphy), `check-gcp-desk.mjs`.
 */
interface N { id: string; node_type?: string; data?: Record<string, unknown> | null; removed?: unknown }
interface E { source: string; target: string; edge_type: string }
export interface G { nodes: N[]; edges: E[] }

export const PLACEMENT_COMPONENTS = ["scale", "levelling", "orientation", "position"] as const;
export type Component = typeof PLACEMENT_COMPONENTS[number];
export type Origin = "control" | "prior" | "arbitrary";
const ORIGINS = new Set(["control", "prior", "arbitrary"]);
const MEASURED = new Set(["control", "prior"]);
const str = (v: unknown): string => (v == null ? "" : String(v));
const alive = (n: N | undefined): n is N => !!n && !n.removed;

/** s3Dgraphy `registrations_on`: the transforms `id -has_registration_transform->`
 *  points at, in the order of the file (a removed node is not one) */
export function registrationsOn(g: G, id: string): string[] {
  const byId = new Map(g.nodes.filter(alive).map((n) => [n.id, n]));
  const out: string[] = [];
  for (const e of g.edges)
    if (e.edge_type === "has_registration_transform" && e.source === id && byId.has(e.target) && !out.includes(e.target)) out.push(e.target);
  return out;
}

/** the birth stamp as s3Dgraphy's `_birth_stamp` reads it: an ISO 8601
 *  instant, a naive one taken as UTC; else null */
export function birthStamp(n: N | undefined): number | null {
  const raw = str(n?.data?.created_at).trim();
  if (!raw || !/^\d{4}-\d{2}-\d{2}/.test(raw)) return null;
  const tz = /(Z|[+-]\d{2}:?\d{2})$/i.test(raw) || !raw.includes("T") ? raw : `${raw}Z`;
  const ms = Date.parse(tz);
  return Number.isFinite(ms) ? ms : null;
}

/** s3Dgraphy `registration_in_force`: the latest birth stamp, then the order
 *  of the file; null when nobody placed it */
export function registrationInForce(g: G, id: string): string | null {
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  let best: string | null = null, key: [number, number, number] | null = null;
  registrationsOn(g, id).forEach((t, i) => {
    const s = birthStamp(byId.get(t));
    const k: [number, number, number] = [s != null ? 1 : 0, s ?? -Infinity, i];
    if (!key || k[0] > key[0] || (k[0] === key[0] && (k[1] > key[1] || (k[1] === key[1] && k[2] > key[2])))) { best = t; key = k; }
  });
  return best;
}

/** s3Dgraphy `placement_origins_of`: where each component of this placement comes from */
export function placementOriginsOf(g: G, transformId: string): Record<Component, Origin | null> {
  const out = { scale: null, levelling: null, orientation: null, position: null } as Record<Component, Origin | null>;
  const node = g.nodes.find((n) => n.id === transformId);
  if (!node) return out;
  const d = node.data ?? {};
  let controlled: boolean | null = null;
  for (const c of PLACEMENT_COMPONENTS) {
    const declared = str(d[`${c}_origin`]).trim();
    if (ORIGINS.has(declared)) { out[c] = declared as Origin; continue; }
    if (controlled == null) controlled = g.edges.some((e) => e.edge_type === "has_gcp_set" && e.source === transformId);
    if (!controlled) continue;
    if (c === "scale" && d.scaled === false) continue;
    out[c] = "control";
  }
  return out;
}

/** the resource whose placements are read: an RM is followed to its file */
export function placedResourceOf(g: G, id: string): string {
  const nt = str(g.nodes.find((n) => n.id === id)?.node_type);
  return nt.startsWith("representation_model")
    ? g.edges.find((e) => e.source === id && e.edge_type === "has_linked_resource")?.target ?? id : id;
}

/** the scale origin of the placement in force (declared or deduced), null when none or not known */
export function scaleOriginInForce(g: G, id: string): Origin | null {
  const t = registrationInForce(g, placedResourceOf(g, id));
  return t ? placementOriginsOf(g, t).scale : null;
}

/** s3Dgraphy `is_metric`: the placement IN FORCE has a measured scale */
export function isMetric(g: G, id: string): boolean {
  const o = scaleOriginInForce(g, id);
  return o != null && MEASURED.has(o);
}

/** s3Dgraphy `is_placed`: the placement IN FORCE has its four components measured */
export function isPlaced(g: G, id: string): boolean {
  const t = registrationInForce(g, placedResourceOf(g, id));
  return !!t && Object.values(placementOriginsOf(g, t)).every((o) => o != null && MEASURED.has(o));
}
