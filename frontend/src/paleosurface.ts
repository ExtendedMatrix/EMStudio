// MICRO-PT9 · EMBARGO (lab) · the palaeosurface of an epoch and the gradient of
// evidence (decisions of E.D., 7 Dec 2026, evening).
//
// The pure part: what the bridge answers (s3dgraphy.paleosurface), the render
// modes of the visual rules (`render_modes`, 1.6.55) turned into colours, and
// the grid turned into a mesh in three's axes. The grammar upstream does not
// change: a palaeosurface is US · USD · USV/s; the GRADIENT is a way of drawing
// («un conto è la grammatica, un conto è la capacità di esprimere qualcosa»).

export type PaleoMode = "binary" | "gradient" | "fill";
export type PaleoCurve = "linear" | "smoothstep" | "exponential";

export interface PaleoSpot {
  extractor: string; name: string | null; document: string | null; document_name: string | null;
  units: string[]; x: number; y: number; z: number | null; z_max: number | null; z_min: number | null;
  type_max: string | null; type_min: string | null; code: string | null; relation: string; group: string;
  known: boolean; category: string | null; collar: number | null; family: string | null;
  cited: boolean; excluded_from: string[];
}
export interface PaleoGrid { origin: [number, number]; cell: number; nx: number; ny: number; z: Array<number | null>;
  x?: number[] | null; y?: number[] | null; step?: number | null }
export interface PaleoSurface {
  unit: string; name: string | null; combiner: string; combiner_name: string | null; method: string | null; tool: string | null;
  params: Record<string, number> | null; filter: { admitted?: string[]; excluded?: string[]; excluded_extractors?: string[] } | null;
  category: string | null; cross_validation: { k?: number; n?: number; rmse?: number | null; mae?: number | null; max_abs?: number | null } | null;
  checks: Array<{ extractor: string; name: string | null; code: string | null; relation: string; z: number; surface: number | null; gap: number | null; status: string }> | null;
  unstable?: boolean | null; overshoot_m?: number | null; result?: { kind?: string; path?: string } | null;
  cited: string[]; grid: PaleoGrid; how?: string;
  /** MICRO-PT12 · φ per metre (the GRASS normalization), a raster imported from outside, the DEM written */
  phi_per_m?: number | null; external?: boolean; dem?: string | null;
}
export interface PaleoTract { extractor: string; category: string | null; top: number | null; bottom: number | null; units: string[];
  in_view: boolean; code_top: string | null; code_bottom: string | null; relation: string; group: string }
export interface PaleoCore { document: string; name: string | null; x: number; y: number; collar: number | null; tracts: PaleoTract[] }
export interface PaleoPortion { unit: string; name: string | null; type: string; family: string | null; role: string; covered_by: string[] }
export interface PaleoAnswer {
  ok: boolean; epoch: string; name: string | null; horizon: [number | null, number | null];
  portions: PaleoPortion[]; covered: PaleoPortion[]; undated: number;
  points: PaleoSpot[]; surfaces: PaleoSurface[]; cores: PaleoCore[];
  categories: Array<{ key: string; n: number; codes: Record<string, number>; extractors: string[] }>;
  render_modes: RenderModes; rules_version?: string; spot_types?: Record<string, { relation: string; group: string; interpolate: boolean }>;
  error?: string; status?: number;
  /** MICRO-PT12 · every USV/s born from USD through a combiner, its cited points (CRS x, y, z) */
  anchors?: Array<{ unit: string; combiner: string; cited: string[]; points: Array<[number, number, number]> }>;
}
export interface RenderModes {
  binary?: { colour_from?: Record<string, { node_style: string; key: string }> };
  evidence_gradient?: { from?: { node_style: string; key: string }; to?: { node_style: string; key: string }; radius_m?: number;
    radius_range_m?: [number, number]; curve?: PaleoCurve; curves?: PaleoCurve[]; exponent?: number };
  point_glyph?: { size_px?: number; outline_px?: number; outline?: string; halo?: boolean; halo_opacity?: number };
  spot_glyphs?: Record<string, { shape?: string; colour?: string; warning?: string; fill?: string }>;
  core?: { radius_m?: number; min_radius_px?: number; collar_line?: { colour?: string; width_px?: number } };
  fill_map?: { ramp?: string[]; unit?: string; negative?: string };
}

/** the family colours (sRGB hex) the rules point at: node_styles.<type>.style.border_color */
export interface FamilyColours { stratigraphic: string; documentary: string; reconstructive: string }
export const FALLBACK_COLOURS: FamilyColours = { stratigraphic: "#9B3333", documentary: "#D86400", reconstructive: "#248FE7" };

export function familyColours(rules: RenderModes, nodeStyles: Record<string, { style?: { border_color?: string } }> | null | undefined): FamilyColours {
  const from = rules.binary?.colour_from ?? {};
  const pick = (fam: keyof FamilyColours) => {
    const ref = from[fam];
    const c = ref && nodeStyles?.[ref.node_style]?.style?.border_color;
    return typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c) ? c : FALLBACK_COLOURS[fam];
  };
  return { stratigraphic: pick("stratigraphic"), documentary: pick("documentary"), reconstructive: pick("reconstructive") };
}

/** the share of DOCUMENTARY truth at `d` metres from the nearest cited point
 *  (s3dgraphy.paleosurface.evidence_weight, the same curves): 1 on the point, 0 from `radius` */
export function evidenceWeight(d: number | null, radius: number, curve: PaleoCurve = "smoothstep", exponent = 1): number {
  if (d == null || !(radius > 0)) return 0;
  const t = Math.max(0, Math.min(1, d / radius));
  let w: number;
  if (curve === "linear") w = 1 - t;
  else if (curve === "exponential") w = Math.exp(-3 * t) * (1 - t);
  else w = 1 - t * t * (3 - 2 * t);
  return Math.pow(w, Math.max(exponent, 1e-6));
}

export function hexRgb(h: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(h.trim());
  const n = m ? parseInt(m[1], 16) : 0x888888;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
/** mix in sRGB (the space the rules name): t = 1 → a, t = 0 → b */
export function mixRgb(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [b[0] + (a[0] - b[0]) * t, b[1] + (a[1] - b[1]) * t, b[2] + (a[2] - b[2]) * t];
}

/** the planimetric distance from (x, y) to the nearest of `pts` (null when none) */
export function nearest(x: number, y: number, pts: Array<{ x: number; y: number }>): { d: number; i: number } | null {
  let best = Infinity, bi = -1;
  for (let i = 0; i < pts.length; i++) {
    const dx = pts[i].x - x, dy = pts[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < best) { best = d; bi = i; }
  }
  return bi < 0 ? null : { d: Math.sqrt(best), i: bi };
}

/** the CRS position of a grid node (its own reprojected x/y when the bridge carried it) */
export function gridNode(g: PaleoGrid, i: number, j: number): [number, number] {
  const k = j * g.nx + i;
  if (g.x && g.y) return [g.x[k], g.y[k]];
  return [g.origin[0] + i * g.cell, g.origin[1] + j * g.cell];
}

/** the false colour of a thickness on the ramp of `fill_map` */
export function rampColour(v: number, lo: number, hi: number, ramp: string[], negative = "#D7301F"): [number, number, number] {
  if (v < 0) return hexRgb(negative);
  const r = ramp.length ? ramp : ["#FFFFCC", "#253494"];
  const t = hi > lo ? Math.max(0, Math.min(1, (v - lo) / (hi - lo))) : 0;
  const f = t * (r.length - 1);
  const i = Math.min(r.length - 2, Math.floor(f));
  return r.length === 1 ? hexRgb(r[0]) : mixRgb(hexRgb(r[i + 1]), hexRgb(r[i]), f - i);
}

export interface PaleoMeshInput {
  grid: PaleoGrid;
  /** the CRS → three's axes (gis-scene toThree) */
  toThree: (X: number, Y: number, Z: number) => [number, number, number];
  mode: PaleoMode;
  colours: FamilyColours;
  /** the cited points (their CRS x, y) — the anchors of the gradient */
  anchors: Array<{ x: number; y: number }>;
  radius: number; curve: PaleoCurve; exponent?: number;
  /** the thickness on this grid for the fill map (same length as grid.z), and its range */
  fill?: { z: Array<number | null>; lo: number; hi: number; ramp: string[]; negative?: string } | null;
}
export interface PaleoMesh { positions: Float32Array; colors: Float32Array; indices: Uint32Array; weights: Float32Array; drawn: number }

/** the grid as a mesh: one vertex per node with data, two triangles per cell
 *  whose four corners have data; the colour per vertex by the mode */
export function surfaceMesh(inp: PaleoMeshInput): PaleoMesh {
  const { grid: g } = inp;
  const n = g.nx * g.ny;
  const positions = new Float32Array(n * 3);
  const colors = new Float32Array(n * 3);
  const weights = new Float32Array(n);
  const doc = hexRgb(inp.colours.documentary), rec = hexRgb(inp.colours.reconstructive);
  for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) {
    const k = j * g.nx + i;
    const z = g.z[k];
    if (z == null) continue;
    const [X, Y] = gridNode(g, i, j);
    const p = inp.toThree(X, Y, z);
    positions[k * 3] = p[0]; positions[k * 3 + 1] = p[1]; positions[k * 3 + 2] = p[2];
    let c = rec;
    if (inp.mode === "gradient") {
      const nn = nearest(X, Y, inp.anchors);
      const w = evidenceWeight(nn ? nn.d : null, inp.radius, inp.curve, inp.exponent ?? 1);
      weights[k] = w;
      c = mixRgb(doc, rec, w);
    } else if (inp.mode === "fill" && inp.fill) {
      const v = inp.fill.z[k];
      c = v == null ? [0.6, 0.6, 0.6] : rampColour(v, inp.fill.lo, inp.fill.hi, inp.fill.ramp, inp.fill.negative);
    }
    colors[k * 3] = c[0]; colors[k * 3 + 1] = c[1]; colors[k * 3 + 2] = c[2];
  }
  const idx: number[] = [];
  let drawn = 0;
  for (let j = 0; j < g.ny - 1; j++) for (let i = 0; i < g.nx - 1; i++) {
    const a = j * g.nx + i, b = a + 1, c2 = a + g.nx, d = c2 + 1;
    if (g.z[a] == null || g.z[b] == null || g.z[c2] == null || g.z[d] == null) continue;
    idx.push(a, c2, b, b, c2, d);
    drawn++;
  }
  return { positions, colors, indices: new Uint32Array(idx), weights, drawn };
}

/** the thickness between two grids (top − bottom), bottom sampled bilinearly
 *  at top's nodes: the «carta degli interri» (render_modes.fill_map) */
export function sampleGrid(g: PaleoGrid, X: number, Y: number): number | null {
  const fx = (X - g.origin[0]) / g.cell, fy = (Y - g.origin[1]) / g.cell;
  if (fx < 0 || fy < 0 || fx > g.nx - 1 || fy > g.ny - 1) return null;
  const i0 = Math.min(Math.floor(fx), Math.max(g.nx - 2, 0)), j0 = Math.min(Math.floor(fy), Math.max(g.ny - 2, 0));
  const tx = fx - i0, ty = fy - j0;
  const at = (i: number, j: number) => (i < g.nx && j < g.ny ? g.z[j * g.nx + i] : null);
  const q = [at(i0, j0), at(i0 + 1, j0), at(i0, j0 + 1), at(i0 + 1, j0 + 1)];
  if (q.some((v) => v == null)) return at(Math.round(fx), Math.round(fy));
  const [a, b, c, d] = q as number[];
  return a * (1 - tx) * (1 - ty) + b * tx * (1 - ty) + c * (1 - tx) * ty + d * tx * ty;
}
export function thickness(top: PaleoGrid, bottom: PaleoGrid): { z: Array<number | null>; lo: number; hi: number } {
  const z: Array<number | null> = new Array(top.nx * top.ny).fill(null);
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < top.ny; j++) for (let i = 0; i < top.nx; i++) {
    const k = j * top.nx + i;
    const a = top.z[k];
    if (a == null) continue;
    const [X, Y] = gridNode(top, i, j);
    const b = sampleGrid(bottom, X, Y);
    if (b == null) continue;
    z[k] = a - b;
    lo = Math.min(lo, a - b); hi = Math.max(hi, a - b);
  }
  return { z, lo: Number.isFinite(lo) ? lo : 0, hi: Number.isFinite(hi) ? hi : 0 };
}

/** the glyph of a spot height: its relation with the interface (vocabulary
 *  em-spot-height-type), hollow when the combiner did not cite it */
export type GlyphShape = "disc" | "arrow_up" | "arrow_down" | "square" | "ring";
export function glyphOf(s: Pick<PaleoSpot, "relation" | "known" | "cited">, rules: RenderModes, anySurface: boolean):
  { shape: GlyphShape; hollow: boolean; neutral: boolean; warning: string | null } {
  const sg = rules.spot_glyphs ?? {};
  const rel = s.known ? s.relation : "undefined";
  const r = sg[rel] ?? sg.undefined ?? {};
  const shape = (["disc", "arrow_up", "arrow_down", "square", "ring"].includes(String(r.shape)) ? r.shape : "disc") as GlyphShape;
  return { shape, hollow: anySurface && !s.cited && rel !== "undefined", neutral: rel === "undefined", warning: rel === "undefined" ? (r.warning ?? "pq_undefined") : null };
}

/** pixels per metre at a distance `dist` (perspective camera, vertical fov in degrees, viewport height) */
export function pxPerMetre(dist: number, fovDeg: number, heightPx: number): number {
  const h = 2 * Math.max(dist, 1e-6) * Math.tan((fovDeg * Math.PI) / 360);
  return heightPx / h;
}
/** the radius a core is drawn with: its ground radius, never under `minPx` on screen */
export function coreRadius(radiusM: number, minPx: number, pxPerM: number): number {
  return Math.max(radiusM, pxPerM > 0 ? minPx / pxPerM : radiusM);
}

/** the scene's CRS → three's axes, inverted (three → CRS): for the Inspector of a point picked */
export function fromThree(f: { x: number; y: number; z: number; rotation: number }, p: [number, number, number]): [number, number, number] {
  const th = (f.rotation * Math.PI) / 180;
  const x = p[0], yy = -p[2];
  const dx = x * Math.cos(th) + yy * Math.sin(th);
  const dy = -x * Math.sin(th) + yy * Math.cos(th);
  return [dx + f.x, dy + f.y, p[1] + f.z];
}

/** what the Inspector says of a point of a surface: the family by the weight,
 *  the distance to the nearest cited point, its extractor and document */
export function pointReading(s: PaleoSurface, spots: PaleoSpot[], X: number, Y: number, radius: number, curve: PaleoCurve):
  { family: "documentary" | "reconstructive"; weight: number; distance: number | null; spot: PaleoSpot | null; z: number | null } {
  const cited = spots.filter((p) => s.cited.includes(p.extractor));
  const nn = nearest(X, Y, cited);
  const w = evidenceWeight(nn ? nn.d : null, radius, curve);
  return { family: w >= 0.5 ? "documentary" : "reconstructive", weight: w, distance: nn ? nn.d : null,
    spot: nn ? cited[nn.i] : null, z: sampleGrid(s.grid, X, Y) };
}

/** MICRO-PT12 · the gradient of evidence on a PROXY: a USV/s born from USD through a
 *  combiner (a wall that goes on from the measured stretches) coloured per vertex by its
 *  horizontal distance (three's x, z) from the nearest cited anchor — documentary at the
 *  anchor, reconstructive at `radius` and beyond. `xz` holds the vertices' world x, z
 *  pairs; the answer is rgb triples (pure: the checks call it) */
export function proxyVertexColours(xz: ArrayLike<number>, anchors: Array<[number, number]>, radius: number,
  curve: PaleoCurve, exponent: number, documentary: string, reconstructive: string): { colors: Float32Array; weights: Float32Array } {
  const n = Math.floor(xz.length / 2);
  const colors = new Float32Array(n * 3), weights = new Float32Array(n);
  const a = hexRgb(documentary), b = hexRgb(reconstructive);
  const pts = anchors.map(([x, y]) => ({ x, y }));
  for (let i = 0; i < n; i++) {
    const nn = nearest(xz[2 * i], xz[2 * i + 1], pts);
    const w = evidenceWeight(nn ? nn.d : null, radius, curve, exponent);
    weights[i] = w;
    const c = mixRgb(a, b, w);
    colors[3 * i] = c[0]; colors[3 * i + 1] = c[1]; colors[3 * i + 2] = c[2];
  }
  return { colors, weights };
}
