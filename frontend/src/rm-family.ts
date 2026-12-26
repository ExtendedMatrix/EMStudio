/**
 * MICRO-RS1 (E.D., 4 Dec 2026, brain «Il master è un padre senza autorità») ·
 * the TS twin of s3Dgraphy `resources.rm_addresses` and `resources.family`.
 *
 * 1 · AN RM CARRIES NO ADDRESS OF ITS OWN. An old em.json whose RM (RMDoc,
 *     RMSF, RM container) carries `url` / `tileset_path` is read by moving the
 *     address onto its resource: dropped when the linked resource has it
 *     already (Templu Mare's Survey_2015_egm2008, the Basilica's two tilesets),
 *     else a resource is made with the SAME id s3Dgraphy mints
 *     (`uuid5(ns, hat|locator)`), `tier: distribution`, and linked. `is_tileset`
 *     stays: it says what the model is, not where it lives.
 * 2 · THE FAMILY of a hat, read from its resources: the master (confirmed,
 *     proposed, absent), the distributions with `lod_level` and `use`, the
 *     alternatives (tilesets: a distribution one cannot edit — read, no third
 *     tier), and for a container its tiles with their levels. The master is
 *     the most resolved version WITH COLOUR, proposed and confirmed by the
 *     person (`data.master_confirmed`); a geometry without colour is for print.
 * 3 · THE DENSITY RULE (signed by E.D.): `min(10 000, 10 000 000 / area)` per
 *     m², a cap of 10 M per piece, a floor of 500 / m² beyond 20 000 m².
 */

import { assetOf, versionsOf, type VersionEntry, type VersionGraph } from "./asset-versions";
import { isTilesetData as ruleIsTileset, type AlternativesRule } from "./alternatives";
import { uuid5 } from "./commands";
import { addResource } from "./resources";
import visualRules from "./assets/em_visual_rules.json";

const ALT = (visualRules as unknown as { alternatives: AlternativesRule }).alternatives;

type Data = Record<string, unknown>;
interface GNode { id: string; name?: unknown; node_type: string; description?: unknown; data?: unknown }
interface GEdge { id: string; source: string; target: string; edge_type: string }

export const HAT_TYPES = ["representation_model", "representation_model_doc", "representation_model_sf", "RepresentationModelNodeGroup"];
const ADDRESS_KEYS = ["tileset_path", "url"] as const;
const NS_URL = "6ba7b811-9dad-11d1-80b4-00c04fd430c8";
/** `uuid5(NAMESPACE_URL, "https://extendedmatrix.org/s3dgraphy/rm-address")`, s3Dgraphy's */
const NS = uuid5(NS_URL, "https://extendedmatrix.org/s3dgraphy/rm-address");

const dataOf = (n: { data?: unknown } | undefined): Data =>
  (n && typeof n.data === "object" && n.data ? n.data as Data : {});
const str = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));

/** A locator as compared — Python's `os.path.normpath`, `\` → `/`, lower case,
 *  without its leading `./` / `../` (s3Dgraphy `rm_addresses.norm_locator`). */
export function normLocator(u: unknown): string {
  let v = str(u).trim().replace(/\\/g, "/");
  if (!v) return "";
  const abs = v.startsWith("/");
  const parts: string[] = [];
  for (const p of v.split("/")) {
    if (!p || p === ".") continue;
    if (p === ".." && parts.length && parts[parts.length - 1] !== "..") parts.pop();
    else if (p === ".." && abs) continue;
    else parts.push(p);
  }
  v = (abs ? "/" : "") + parts.join("/");
  v = v.toLowerCase();
  while (v.startsWith("../") || v.startsWith("./")) v = v.startsWith("../") ? v.slice(3) : v.slice(2);
  return v === "." || v === ".." ? "" : v;
}

export const rmAddressResourceId = (hatId: string, url: string): string => uuid5(NS, `${hatId}|${normLocator(url)}`);

function packagingFor(url: string, tileset: boolean): string {
  const low = url.toLowerCase();
  if (low.endsWith(".3tz") || (tileset && low.endsWith(".zip"))) return "archive";
  if (low.endsWith("tileset.json")) return "directory";
  return "file";
}

/** The migration (point 1). In place, silent, idempotent: the count of hats
 *  read, the duplicates dropped and the resources made — for the Log. */
export function migrateRmAddresses(doc: { graph?: { nodes: GNode[]; edges: GEdge[] } }): { hats: number; duplicates: number; moved: number } {
  const g = doc.graph;
  const out = { hats: 0, duplicates: 0, moved: 0 };
  if (!g || !Array.isArray(g.nodes)) return out;
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const locatorsOf = (rid: string): Set<string> => {
    const s = new Set<string>([normLocator(dataOf(byId.get(rid)).url)]);
    for (const e of g.edges) if (e.edge_type === "has_file" && e.source === rid) s.add(normLocator(dataOf(byId.get(e.target)).url));
    s.delete("");
    return s;
  };
  for (const n of [...g.nodes]) {
    if (!HAT_TYPES.includes(n.node_type)) continue;
    const d = dataOf(n);
    const addrs: string[] = [];
    for (const k of ADDRESS_KEYS) {
      const v = d[k];
      if (typeof v === "string" && v.trim() && !addrs.some((a) => normLocator(a) === normLocator(v))) addrs.push(v.trim());
    }
    if (!addrs.length) continue;
    out.hats++;
    const tileset = d.is_tileset === true || !!d.tileset_path;
    const linked = g.edges.filter((e) => e.edge_type === "has_linked_resource" && e.source === n.id
      && byId.get(e.target)?.node_type === "resource").map((e) => e.target).sort();
    for (const url of addrs) {
      const want = normLocator(url);
      if (linked.some((r) => locatorsOf(r).has(want))) { out.duplicates++; continue; }
      const rid = rmAddressResourceId(n.id, url);
      if (!byId.has(rid)) {
        const isTs = tileset && (d.tileset_path === url || /\.(3tz)$|tileset\.json$/i.test(url));
        const media = /\.3tz$/i.test(url) ? "application/vnd.maxar.archive.3tz+zip" : /tileset\.json$/i.test(url) ? "application/json" : undefined;
        // the one constructor (`addResource`, s3Dgraphy's `add_resource`): built
        // without a graph and pushed, the load being silent (no op, no undo)
        const r = addResource(null, { name: str(n.name) || url.split("/").pop() || rid,   // paths:url — the model's url in the graph
        kind: "3d_model", tier: "distribution",
          packaging: packagingFor(url, isTs), resourceId: rid, files: [{ path: url, ...(media ? { media_type: media } : {}) }] }) as unknown as GNode;
        g.nodes.push(r); byId.set(rid, r);
      }
      const eid = `${n.id}_has_linked_resource_${rid}`;
      if (!g.edges.some((e) => e.id === eid)) g.edges.push({ id: eid, source: n.id, target: rid, edge_type: "has_linked_resource" });
      linked.push(rid);
      out.moved++;
    }
    for (const k of ADDRESS_KEYS) delete d[k];
  }
  return out;
}

// ── the density rule ────────────────────────────────────────────────────────

export const FULL_DENSITY = 10_000;
export const PIECE_CAP = 10_000_000;
export const DENSITY_FLOOR = 500;
const FULL_AREA = PIECE_CAP / FULL_DENSITY;      // 1 000 m²
const FLOOR_AREA = PIECE_CAP / DENSITY_FLOOR;    // 20 000 m²

export interface DensityRule { area_m2: number; regime: "full" | "descending" | "tiles"; density: number; polygons: number; tiles_needed: number; territory: boolean }

/** s3Dgraphy `family.master_density` */
export function masterDensity(area: number): DensityRule {
  if (!Number.isFinite(area) || area <= 0) throw new Error(`an area in m² is a positive number, got ${area}`);
  const regime = area <= FULL_AREA ? "full" : area <= FLOOR_AREA ? "descending" : "tiles";
  const density = regime === "full" ? FULL_DENSITY : regime === "descending" ? PIECE_CAP / area : DENSITY_FLOOR;
  const tiles = regime === "tiles" ? Math.ceil(area / FLOOR_AREA) : 1;
  const polygons = Math.round(Math.min(density * (area / tiles), PIECE_CAP));
  return { area_m2: area, regime, density, polygons, tiles_needed: tiles, territory: regime === "tiles" };
}

export interface DensityCheck { within_cap: boolean | null; split: boolean; polygons: number | null; rule: DensityRule | null }

/** s3Dgraphy `family.density_check` */
export function densityCheck(polygons: number | null, area: number | null): DensityCheck {
  const rule = area ? masterDensity(area) : null;
  const beyond = rule?.regime === "tiles";
  if (polygons == null) return { within_cap: null, split: !!beyond, polygons: null, rule };
  const within = polygons <= PIECE_CAP;
  return { within_cap: within, split: !within || !!beyond, polygons, rule };
}

// ── the family ──────────────────────────────────────────────────────────────

export type VersionClass = "master" | "distribution" | "alternative";
export type MasterState = "confirmed" | "proposed" | "absent";

/** a tileset, by the rule s3Dgraphy's `alternatives.is_tileset` reads */
export const isTilesetData = (d: Data): boolean => ruleIsTileset(d, ALT);
export function versionClass(d: Data): VersionClass {
  if (isTilesetData(d)) return "alternative";
  return d.tier === "master" ? "master" : "distribution";
}

const IMAGE = /\.(jpe?g|png|tiff?|webp|ktx2|exr|bmp|tga)$/i;
/** s3Dgraphy `family.textured_of`: true, false or null (nothing says it) */
export function texturedOf(g: VersionGraph, id: string): boolean | null {
  const d = dataOf(g.node(id));
  if (d.master_kind === "complete") return true;
  if (d.master_kind === "very_high_resolution") return false;
  if (typeof d.texture_count === "number") return d.texture_count > 0;
  if (typeof d.textured === "boolean") return d.textured;
  const files = g.out(id, "has_file");
  if (files.length > 1 && files.some((f) => { const fd = dataOf(g.node(f)); return str(fd.media_type).startsWith("image/") || IMAGE.test(str(fd.url)); })) return true;
  return null;
}

function polygonsOf(d: Data): number | null {
  const p = (d.primitives && typeof d.primitives === "object" ? d.primitives : {}) as Data;
  for (const k of ["faces", "triangles", "tris", "polygons"]) if (typeof p[k] === "number") return p[k] as number;
  return null;
}

export interface FamilyRow {
  id: string; name: string; class: VersionClass; tier: string | null; lod_level: string | null; level: string | null;
  use: string[]; packaging: string | null; polygons: number | null; area_m2: number | null; textured: boolean | null;
  confirmed: boolean; is_master: boolean; size_bytes: number | null;
}
export interface FamilyTile { id: string; name: string; master_state: MasterState | null; levels: string[] }
export interface Family {
  hat: string; kind: "rm" | "container" | "resource";
  head: { id: string; name: string } | null;
  master: { state: MasterState; id: string | null; name: string | null; color_verified: boolean; density: DensityCheck | null };
  versions: FamilyRow[]; distributions: FamilyRow[]; alternatives: FamilyRow[];
  print_candidates: string[]; tiles: FamilyTile[];
}

const lodOrd = (r: FamilyRow): number => { const m = /^lod(\d+)$/.exec(r.lod_level ?? ""); return m ? +m[1] : -1; };
const resolutionOrder = (a: FamilyRow, b: FamilyRow): number => {
  const ka = [a.polygons != null ? 0 : 1, -(a.polygons ?? 0), a.tier === "master" ? 0 : 1, lodOrd(a), -(a.size_bytes ?? -1)];
  const kb = [b.polygons != null ? 0 : 1, -(b.polygons ?? 0), b.tier === "master" ? 0 : 1, lodOrd(b), -(b.size_bytes ?? -1)];
  for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i];
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
};

/** s3Dgraphy `family.family_of`, on the store's graph. */
export function familyOf(g: VersionGraph, hatId: string): Family {
  const hat = g.node(hatId);
  const nt = str(hat?.node_type);
  const kind: Family["kind"] = nt === "RepresentationModelNodeGroup" ? "container" : nt === "resource" ? "resource" : "rm";
  const starts = kind === "resource" ? [hatId]
    : g.out(hatId, "has_linked_resource").filter((r) => g.node(r)?.node_type === "resource").sort();
  const assets: string[] = [];
  for (const r of starts) { const a = assetOf(g, r); if (!assets.includes(a)) assets.push(a); }
  const rows: FamilyRow[] = [];
  const seen = new Set<string>();
  for (const a of [...assets].sort()) {
    for (const e of versionsOf(g, a) as VersionEntry[]) {
      if (seen.has(e.id)) continue;
      seen.add(e.id);
      const d = dataOf(g.node(e.id));
      const polygons = polygonsOf(d);
      const tpm = typeof d.tris_per_m2 === "number" && d.tris_per_m2 > 0 ? d.tris_per_m2 : null;
      rows.push({ id: e.id, name: str(e.name) || e.id, class: versionClass(d), tier: (d.tier as string) ?? null,
        lod_level: e.master ? null : e.lod_level ?? null, level: e.level ?? null,
        use: Array.isArray(d.use) ? (d.use as unknown[]).map(String) : (e.use ?? []),
        packaging: (d.packaging as string) ?? null, polygons, area_m2: polygons && tpm ? polygons / tpm : null,
        textured: texturedOf(g, e.id), confirmed: !!d.master_confirmed, is_master: false,
        size_bytes: typeof d.size_bytes === "number" ? d.size_bytes : null });
    }
  }
  const head = assets.length ? { id: [...assets].sort()[0], name: str(g.node([...assets].sort()[0])?.name) } : null;
  const editable = rows.filter((r) => r.class !== "alternative");
  const confirmed = editable.filter((r) => r.confirmed && r.textured !== false).sort(resolutionOrder);
  const coloured = editable.filter((r) => r.textured === true && !r.use.includes("print")).sort(resolutionOrder);
  const unknown = editable.filter((r) => r.textured === null && !r.use.includes("print")).sort(resolutionOrder);
  const m = confirmed[0] ?? coloured[0] ?? unknown[0] ?? null;
  const state: MasterState = confirmed.length ? "confirmed" : m ? "proposed" : "absent";
  if (m) m.is_master = true;
  const denser = (r: FamilyRow) => !m || m.polygons == null || r.polygons == null || r.polygons > m.polygons;
  const fam: Family = {
    hat: hatId, kind, head,
    master: { state, id: m?.id ?? null, name: m?.name ?? null, color_verified: m ? m.textured === true : false,
              density: m ? densityCheck(m.polygons, m.area_m2) : null },
    versions: rows,
    distributions: rows.filter((r) => r.class !== "alternative" && !r.is_master),
    alternatives: rows.filter((r) => r.class === "alternative"),
    print_candidates: editable.filter((r) => r.textured === false && !r.use.includes("print") && denser(r)).sort(resolutionOrder).map((r) => r.id),
    tiles: [],
  };
  if (kind === "container") {
    for (const mid of g.into(hatId, "is_in_representation_model_group").sort()) {
      const sub = g.out(mid, "has_linked_resource").length || g.node(mid)?.node_type === "RepresentationModelNodeGroup" ? familyOf(g, mid) : null;
      fam.tiles.push({ id: mid, name: str(g.node(mid)?.name) || mid, master_state: sub?.master.state ?? null,
        levels: (sub?.versions ?? []).map((r) => r.lod_level ?? r.level ?? r.class) });
    }
  }
  return fam;
}

// ── the two gestures, as the fields they write ──────────────────────────────

export interface FieldWrite { id: string; set: Data; clear: string[] }

/** «Confirm as master» (s3Dgraphy `confirm_master`): the writes, or the reason
 *  it is refused. Another confirmed master of the family loses its mark. */
export function planConfirmMaster(g: VersionGraph, resId: string, by: string, at: string): { writes: FieldWrite[] } | { refused: string } {
  const d = dataOf(g.node(resId));
  if (isTilesetData(d)) return { refused: "tileset" };
  if (texturedOf(g, resId) === false) return { refused: "no_colour" };
  const writes: FieldWrite[] = [];
  for (const e of versionsOf(g, assetOf(g, resId))) {
    if (e.id !== resId && dataOf(g.node(e.id)).master_confirmed) writes.push({ id: e.id, set: {}, clear: ["master_confirmed"] });
  }
  const set: Data = { tier: "master", master_kind: "complete", master_confirmed: { by, at } };
  const use = Array.isArray(d.use) ? (d.use as unknown[]).map(String).filter((u) => u !== "print") : null;
  const clear: string[] = [];
  if (use) { if (use.length) set.use = use; else clear.push("use"); }
  writes.push({ id: resId, set, clear });
  return { writes };
}

/** «Mark as print» (s3Dgraphy `mark_as_print`) */
export function planMarkAsPrint(g: VersionGraph, resId: string): { writes: FieldWrite[] } | { refused: string } {
  const d = dataOf(g.node(resId));
  if (isTilesetData(d)) return { refused: "tileset" };
  const use = Array.isArray(d.use) ? (d.use as unknown[]).map(String) : [];
  if (!use.includes("print")) use.push("print");
  const clear = ["master_kind", "master_confirmed"].filter((k) => d[k] !== undefined);
  return { writes: [{ id: resId, set: { tier: "distribution", use }, clear }] };
}
