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
  /** MICRO-PT13 · the DTC card of its combiner; the cartes degli interri whose TOP it is */
  card?: DtcCard | null; burial?: BurialView[];
}
/** MICRO-PT13 · the DTC card of a combiner (s3dgraphy.paleosurface.dtc_card) */
export interface DtcParam { name: string; value: unknown; origin: string; note?: string;
  remembered?: { values: number[]; note?: string };
  calibration?: { metric?: string; reference?: { n?: number; name?: string }; best?: CalibPoint; normalization?: string; smooth?: number } }
export interface CalibPoint { tension: number; phi_per_m?: number; rmse?: number; mae?: number; p50?: number; p95?: number; max_abs?: number; n?: number }
export interface DtcCard { combiner: string; name: string | null; kind: "interpolation" | "burial_map"; method: string | null; tool: string | null;
  software: Array<{ name: string; version?: string | null }>; external: boolean; params: DtcParam[];
  validation: Array<{ metric: string; reference?: string; value?: number | null; n?: number | null }>;
  calibration?: { curve?: CalibPoint[]; best?: CalibPoint; metric?: string; reference?: { n?: number; name?: string } } | null;
  outputs?: Record<string, string | null> }
/** MICRO-PT13 · a carta degli interri on its TOP surface's grid */
export interface BurialClassRow { class: number; lo: number | null; hi: number | null; label: string; cells: number; area_m2: number }
export interface BurialView { combiner: string; name: string | null; top: string; bottom: string; top_unit: string | null; bottom_unit: string | null;
  stats: { min: number | null; max: number | null; mean: number | null; cells: number } | null;
  classes: { step: number; start: number; rows: BurialClassRow[] } | null; ramp: string[] | null;
  result: Record<string, string | null> | null; z: Array<number | null> | null; error?: string; card?: DtcCard | null }
export interface PaleoTract { extractor: string; category: string | null; top: number | null; bottom: number | null; units: string[];
  in_view: boolean; code_top: string | null; code_bottom: string | null; relation: string; group: string;
  /** MICRO-PT21 · where its ends are in plan (the scene's CRS), as s3dgraphy reads them on the
   *  axis of the sounding: an inclined sounding's tracts are not under its head (null: unknown) */
  at_top?: [number, number] | null; at_bottom?: [number, number] | null }
export interface PaleoCore { document: string; name: string | null; x: number; y: number; collar: number | null; tracts: PaleoTract[];
  /** MICRO-PT21 · the head of the sounding in plan (the record's head, readings.head_of) */
  head?: [number, number] | null }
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
  /** MICRO-PT13 · em_color_ramps sequential.burial; the relations of the cores to verify; the campaigns */
  burial_ramp?: string[] | null;
  anomalies?: Array<{ edge: string; upper: string; lower: string; document: string | null; anomaly: string }>;
  campaigns?: Array<{ acquisition_id: string; name: string | null; documents: string[]; count: number }>;
}
export interface RenderModes {
  binary?: { colour_from?: Record<string, { node_style: string; key: string }> };
  evidence_gradient?: { from?: { node_style: string; key: string }; to?: { node_style: string; key: string }; radius_m?: number;
    radius_range_m?: [number, number]; curve?: PaleoCurve; curves?: PaleoCurve[]; exponent?: number };
  point_glyph?: { size_px?: number; outline_px?: number; outline?: string; halo?: boolean; halo_opacity?: number };
  spot_glyphs?: Record<string, { shape?: string; colour?: string; warning?: string; fill?: string }>;
  core?: { radius_m?: number; min_radius_px?: number; collar_line?: { colour?: string; width_px?: number } };
  fill_map?: { ramp?: string[]; unit?: string; negative?: string; ramp_ref?: { type?: string; name?: string; file?: string }; classes?: { step_m?: number; start_m?: number } };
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

/** MICRO-PT13 · the classes of a thickness: every `step` metres from `start`
 *  (below `start`: the class −1, «< start»). The colour of a class is the ramp
 *  at the class's middle over [start, start + n·step]. */
export function classOf(v: number, step: number, start = 0): number {
  return v < start ? -1 : Math.floor((v - start) / step);
}
export function classCount(hi: number, step: number, start = 0): number {
  return Math.max(1, Math.ceil((hi - start) / step));
}
export function classColour(v: number, step: number, start: number, hi: number, ramp: string[], negative = "#D7301F"): [number, number, number] {
  const c = classOf(v, step, start);
  if (c < 0) return hexRgb(negative);
  const n = classCount(hi, step, start);
  return rampColour(start + (Math.min(c, n - 1) + 0.5) * step, start, start + n * step, ramp, negative);
}

/** MICRO-PT13 · the error/tension curve of a calibration as an SVG (log axis of
 *  the tension; the metric on a linear axis clipped at 4× the best; the best
 *  marked, the remembered values as ticks). Pure: a string. */
export function calibrationSvg(curve: CalibPoint[], best: CalibPoint | null | undefined, remembered: number[] = [],
                               metric: "rmse" | "mae" | "p50" | "p95" = "rmse", w = 260, h = 120,
                               accent = "currentColor"): string {
  const pts = curve.filter((c) => typeof c[metric] === "number" && c.tension > 0).sort((a, b) => a.tension - b.tension);
  if (pts.length < 2) return "";
  const pad = { l: 34, r: 6, t: 8, b: 20 };
  const lx = (x: number) => Math.log10(x);
  const x0 = lx(pts[0].tension), x1 = lx(pts[pts.length - 1].tension);
  const bv = Number(best?.[metric] ?? Math.min(...pts.map((p) => Number(p[metric]))));
  const ymax = Math.max(bv * 4, bv + 1e-6), ymin = 0;
  const X = (t: number) => pad.l + ((lx(t) - x0) / Math.max(x1 - x0, 1e-9)) * (w - pad.l - pad.r);
  const Y = (v: number) => pad.t + (1 - (Math.min(v, ymax) - ymin) / (ymax - ymin)) * (h - pad.t - pad.b);
  const path = pts.map((p, i) => `${i ? "L" : "M"}${X(p.tension).toFixed(1)},${Y(Number(p[metric])).toFixed(1)}`).join("");
  const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c] as string));
  const ticks = [10, 30, 100, 300, 1000, 3000, 10000].filter((t) => lx(t) >= x0 - 1e-9 && lx(t) <= x1 + 1e-9);
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" class="pt13-curve" data-pt13-curve="${pts.length}">`,
    `<line x1="${pad.l}" y1="${h - pad.b}" x2="${w - pad.r}" y2="${h - pad.b}" stroke="currentColor" stroke-opacity="0.4"/>`,
    `<line x1="${pad.l}" y1="${pad.t}" x2="${pad.l}" y2="${h - pad.b}" stroke="currentColor" stroke-opacity="0.4"/>`,
    ...ticks.map((t) => `<text x="${X(t).toFixed(1)}" y="${h - 6}" font-size="9" text-anchor="middle" fill="currentColor">${t}</text>`),
    `<text x="${pad.l - 3}" y="${pad.t + 8}" font-size="9" text-anchor="end" fill="currentColor">${ymax.toFixed(1)}</text>`,
    `<text x="${pad.l - 3}" y="${h - pad.b}" font-size="9" text-anchor="end" fill="currentColor">0</text>`,
    ...remembered.filter((t) => t > 0 && lx(t) >= x0 && lx(t) <= x1).map((t) =>
      `<line x1="${X(t).toFixed(1)}" y1="${pad.t}" x2="${X(t).toFixed(1)}" y2="${h - pad.b}" stroke="#8A8A8A" stroke-dasharray="2,2" data-pt13-remembered="${t}"><title>${esc(String(t))}</title></line>`),
    `<path d="${path}" fill="none" stroke="currentColor" stroke-width="1.5"/>`];
  if (best && typeof best[metric] === "number")
    parts.push(`<circle cx="${X(best.tension).toFixed(1)}" cy="${Y(Number(best[metric])).toFixed(1)}" r="3.5" fill="${esc(accent)}" data-pt13-best="${best.tension}"><title>${esc(`${best.tension} · ${metric} ${Number(best[metric]).toFixed(3)}`)}</title></circle>`);
  parts.push("</svg>");
  return parts.join("");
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
  fill?: { z: Array<number | null>; lo: number; hi: number; ramp: string[]; negative?: string;
    /** MICRO-PT13 · classes every `step` metres from `start` (absent: false colours, continuous) */
    step?: number | null; start?: number } | null;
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
      const f = inp.fill;
      c = v == null ? [0.6, 0.6, 0.6]
        : f.step && f.step > 0 ? classColour(v, f.step, f.start ?? 0, f.hi, f.ramp, f.negative)
        : rampColour(v, f.lo, f.hi, f.ramp, f.negative);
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
