/**
 * MICRO-GEOGLOBO · the Space's territory: the switch in its bar, the three
 * camera modes, «Vai al sito», and the panel of the layers (basemaps, terrain,
 * rasters), «Estrai area», the globe minimum and the cache.
 *
 * The decisions are pure (`geoglobe.ts`), the drawing is the globe's
 * (`globe3d.ts`); this module is the Space window's controller: it reads the
 * graph's GeoPositionNode, asks the bridge to measure the anchor (`/geo/frame`,
 * PROJ), hands the globe to the scene (`handle.setGeo`) and keeps what the
 * person chose — on/off, the mode, the layers — per person and per document in
 * the local preferences, never in the em.json (like the overlays).
 *
 * Off by default: a Space opens as it always did, nothing is asked online until
 * the person turns «Territorio» on.
 */
import { geoOf } from "./geo";
import { datumOperationOf } from "./file-frame";
import { basename, dirname } from "./paths";
import {
  BUDGET, EXTRACT_MAX_TILES, HEIGHT_MODES, SOURCES, boxAround, extractTileCount, layersKey, moveLayer, readLayers, setLayer,
  sourceById, type GeoLayer, type GeoMode, type HeightMode, type SiteAnchor, type SiteHeight,
} from "./geoglobe";
import { createGlobe, type GlobeApi } from "./globe3d";
import type { SpaceSceneHandle } from "./scene3d";
import { floating } from "./floating";

type T = (k: string, v?: Record<string, string>) => string;

export interface GeoSpaceDeps {
  host: HTMLElement;
  handle: SpaceSceneHandle;
  t: T;
  person: () => string | null;
  /** the graph shown (its GeoPositionNode), and its em.json's path */
  doc: () => { graph?: { nodes?: Array<Record<string, unknown>>; graph_id?: string } } | null;
  docPath: () => string | null;
  bridge: () => Promise<string>;
  toast: (s: string) => void;
  /** a raster opened as a document in the Viewer */
  openInViewer: (path: string) => void;
  /** the bar must be drawn again (the switch, the modes) */
  redrawBar: () => void;
  /** a line in the Log (a source failing online: said once per reason) */
  log?: (s: string) => void;
  /** MICRO-SEG27 · «Georeferencing…» (the globe's button when the georeference is missing) */
  openGeoref?: () => void;
}

/** MICRO-UI1 · the sections of the «Territory» panel, in their order; open by default: where the site stands, the layers */
const SECTIONS = ["place", "ground", "layers", "extract", "store"] as const;
type SectionKey = typeof SECTIONS[number];
const SECTION_OPEN: Record<SectionKey, boolean> = { place: true, ground: false, layers: true, extract: false, store: false };

interface Saved { on: boolean; mode: GeoMode; layers: GeoLayer[];
  /** MICRO-UI1 · which sections of the «Territory» panel are open */
  sections: Record<SectionKey, boolean>; half: number; zmax: number; source: string; height: HeightMode;
  /** MICRO-GEOREF-GRAFO p.0b · the terrain cut under the site, and its margin (m) */
  clip: boolean; clipMargin: number;
  /** MICRO-TR1 · 2: the margin is read against the models' outline (default 1 m); a
   *  margin saved before (no mark) at the old default, 10 m, becomes the new one */
  clipMarginV?: number;
  /** MICRO-RIFINITURE p.6 · the territory's opacity (the data panel) */
  opacity: number }

const readSections = (raw: unknown): Record<SectionKey, boolean> => {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return Object.fromEntries(SECTIONS.map((k) => [k, typeof o[k] === "boolean" ? o[k] as boolean : SECTION_OPEN[k]])) as Record<SectionKey, boolean>;
};

/** MICRO-TR1 · the terrain's cut follows the models' outline now (not their box):
 *  1 m around it is enough for the hull's own rounding; the old default (10 m, set
 *  for a box) read from a save made before is taken for the new one */
const CLIP_MARGIN = 1;
const CLIP_MARGIN_V = 2;
const clipMarginOf = (raw: any): number => {
  if (!Number.isFinite(raw?.clipMargin)) return CLIP_MARGIN;
  if (raw.clipMarginV !== CLIP_MARGIN_V && raw.clipMargin === 10) return CLIP_MARGIN;
  return Math.max(0, raw.clipMargin);
};

const fmtArea = (m2: number) => (m2 >= 1e5 ? `${(m2 / 1e4).toFixed(1)} ha` : `${Math.round(m2).toLocaleString()} m²`);
const fmtMB = (b: number) => `${(b / 1048576).toFixed(b < 10485760 ? 1 : 0)} MB`;

export interface GeoSpace {
  /** the bar's buttons, for the Space's bar (drawn at each refresh): since
   *  MICRO-RIFINITURE p.6 only the view (Globe / Plan / Site), with the territory on */
  barButtons(): HTMLElement[];
  /** MICRO-SEG15 · the same commands as round buttons for the column under the
   *  Space's gizmo: 🌐 (the territory: on → «Visibilità ▾», missing → why), then
   *  Globe / Plan / Site with the territory on, the active one pressed */
  navButtons(): HTMLElement[];
  /** MICRO-RIFINITURE p.6 · the territory's row of «Visibility ▾»: on/off and its
   *  opacity. MICRO-UI1 · only that: the rest is the «Territory» panel */
  section(): HTMLElement;
  /** MICRO-UI1 (E.D., 1 Dec 2026: «Territory ▸ Layers» made «Visibility» taller than
   *  the screen) · the button «🌐 Territory ▾» for the Space's bar, while the
   *  territory is on (null when off): it opens the territory's own panel */
  menuButton(): HTMLElement | null;
  /** «Vai al sito» (the bar's menu); false when there is no globe */
  goToSite(): boolean;
  /** the territory is on */
  isOn(): boolean;
  /** a click in the bar: true when it was the territory's */
  onBar(target: HTMLElement): boolean;
  destroy(): void;
  /** the probes' seam */
  state(): unknown;
}

export function mountGeoSpace(d: GeoSpaceDeps): GeoSpace {
  const { t } = d;
  let globe: GlobeApi | null = null;
  let anchor: SiteAnchor | null = null;
  let shift: { x: number; y: number; rotation: number; epsg: number } | undefined;
  let anchorNote = "";
  // MICRO-GLOBO-INTERAZIONE p.1 · how the shift's z was applied, and the node's word on it
  let heightNow: SiteHeight | null = null;
  let zInCoords: boolean | null = null;
  let busy = false;
  let job: Record<string, any> | null = null;
  let jobTimer = 0;
  let cacheInfo: Record<string, any> | null = null;
  let globeMin: Record<string, any> | null = null;
  let globeMinReading = false;
  let bridge: string | null = null;
  // MICRO-BRIDGE-CERTIFICATI · the sources the bridge cannot reach online, and
  // why (`/tiles/failures`): beside the source in «Livelli», once in the Log
  let failures: Record<string, { reason: string; count: number }> = {};
  let failTimer = 0;
  const failSaid = new Set<string>();
  const docKey = () => d.docPath() ?? String(d.doc()?.graph?.graph_id ?? "unsaved");
  // MICRO-GEOREF-GRAFO · ONE source, the GeoPositionNode: the globe placed by it is
  // placed again when it changes (a conversion, a SHIFT.txt, a field of the Inspector)
  const geoSig = (): string => {
    const gp = (d.doc()?.graph?.nodes ?? []).find((n) => n.node_type === "geo_position");
    const x = (gp?.data ?? {}) as Record<string, unknown>;
    return gp ? JSON.stringify([x.epsg, x.shift_x, x.shift_y, x.shift_z, x.rotation, x.shift_z_in_coordinates, x.datum_operation]) : "";
  };
  let placedBy: string | null = null;
  const load = (): Saved => {
    try {
      const raw = JSON.parse(localStorage.getItem(layersKey(d.person(), docKey())) ?? "null");
      return { on: !!raw?.on, mode: (["globe", "plan", "site"].includes(raw?.mode) ? raw.mode : "site") as GeoMode,
        layers: readLayers(raw?.layers), sections: readSections(raw?.sections), half: Number(raw?.half) || 2000,
        zmax: Number(raw?.zmax) || 16, source: typeof raw?.source === "string" ? raw.source : "s2cloudless-2016",
        height: (HEIGHT_MODES.includes(raw?.height) ? raw.height : "auto") as HeightMode,
        clip: raw?.clip !== false, clipMargin: clipMarginOf(raw), clipMarginV: CLIP_MARGIN_V,
        opacity: Number(raw?.opacity) >= 0 && Number(raw?.opacity) <= 1 && raw?.opacity !== null && raw?.opacity !== undefined ? Number(raw.opacity) : 1 };
    } catch {
      return { on: false, mode: "site", layers: readLayers(null), sections: readSections(null), half: 2000, zmax: 16, source: "s2cloudless-2016", height: "auto", clip: true, clipMargin: CLIP_MARGIN, clipMarginV: CLIP_MARGIN_V, opacity: 1 };
    }
  };
  let s = load();
  let loadedFor = docKey();
  const save = () => { try { localStorage.setItem(layersKey(d.person(), docKey()), JSON.stringify(s)); } catch { /* full: kept in memory */ } };
  const pkgDir = () => { const p = d.docPath(); return p ? `${dirname(p)}/geo` : null; };

  const panel = document.createElement("div");
  panel.className = "geo-panel geo-in-menu";
  panel.dataset.geoPanel = "1";
  for (const ev of ["pointerdown", "dblclick", "contextmenu", "wheel", "keydown"]) panel.addEventListener(ev, (e) => e.stopPropagation());
  // MICRO-UI1 · the panel floats on its own, under «🌐 Territory ▾» of the bar (a
  // floating panel: a press outside or Esc closes it, and it never leaves the screen)
  const menu = document.createElement("div");
  menu.className = "ctx-menu geo-terr-menu";
  menu.dataset.geoMenu = "1";
  for (const ev of ["pointerdown", "dblclick", "contextmenu", "wheel", "keydown"]) menu.addEventListener(ev, (e) => e.stopPropagation());
  menu.appendChild(panel);
  let menuOpen = false;
  const closeMenu = () => { if (!menuOpen) return; menuOpen = false; menu.remove(); d.redrawBar(); };
  const openMenu = (anchor: HTMLElement) => {
    if (!s.on || !globe) return;
    menuOpen = true;
    const r = anchor.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - 400))}px`;
    menu.style.top = `${r.bottom + 4}px`;
    menu.style.maxHeight = "";
    document.body.appendChild(menu);
    draw();
    floating(menu, { close: closeMenu, opener: () => document.querySelector<HTMLElement>("[data-geo-menu-btn]"), openerSel: "[data-geo-menu-btn]", name: "territory" });
    void refreshCache();
    d.redrawBar();
  };
  // MICRO-RIFINITURE p.6 · the territory's section of the data panel; the «Livelli» panel lives in it
  const sect = document.createElement("div");
  sect.className = "sol-lay-geo";
  sect.dataset.geoSection = "1";
  for (const ev of ["pointerdown", "dblclick", "contextmenu", "wheel", "keydown"]) sect.addEventListener(ev, (e) => e.stopPropagation());

  /** the anchor, measured: lon/lat by PROJ (the bridge), the azimuth of the scene's +y */
  const measureAnchor = async (): Promise<SiteAnchor | null> => {
    const nodes = d.doc()?.graph?.nodes ?? [];
    const gp = nodes.find((n) => n.node_type === "geo_position");
    if (!gp) { anchorNote = t("geo.noAnchor"); return null; }
    const data = (gp.data ?? {}) as Record<string, unknown>;
    const g = geoOf(data);
    const h = Number(data.shift_z) || 0;
    const rot = Number(data.rotation) || 0;
    zInCoords = typeof data.shift_z_in_coordinates === "boolean" ? data.shift_z_in_coordinates : null;
    if (g.ok && (g.epsg === 4326)) {
      anchorNote = `EPSG:4326 · ${g.lat.toFixed(6)}, ${g.lon.toFixed(6)}`;
      shift = { x: g.lon, y: g.lat, rotation: rot, epsg: 4326 };
      return { lon: g.lon, lat: g.lat, h, azimuth: rot, epsg: 4326 };
    }
    const epsg = Number(data.epsg);
    if (!epsg || (!Number(data.shift_x) && !Number(data.shift_y))) { anchorNote = t("geo.noAnchor"); return null; }
    try {
      const r = await fetch(`${bridge}/geo/frame`, { method: "POST", headers: { "Content-Type": "application/json" },
        // MICRO-DATUM-DICHIARATO · the globe anchored with the operation the tilesets are placed with
        body: JSON.stringify({ epsg, x: Number(data.shift_x), y: Number(data.shift_y), z: h, rotation: rot,
          datum_operation: datumOperationOf(data) }) });
      const j = await r.json();
      if (!j?.ok) { anchorNote = t("geo.frameFailed", { x: String(j?.error ?? r.status) }); return null; }
      shift = { x: Number(data.shift_x), y: Number(data.shift_y), rotation: rot, epsg };
      anchorNote = t("geo.anchorLine", { epsg: String(epsg), lat: j.lat.toFixed(6), lon: j.lon.toFixed(6),
        az: j.azimuth.toFixed(3), scale: j.scale.toFixed(6) });
      return { lon: j.lon, lat: j.lat, h, azimuth: j.azimuth, scale: j.scale, epsg };
    } catch {
      anchorNote = t("geo.frameFailed", { x: t("geo.noBridgeShort") });
      return null;
    }
  };

  /** MICRO-SPAZIO-CONTAINER p.5 · the georeference the globe would be placed by,
   *  in a line: the CRS, the shift, the datum operation declared; or what is
   *  missing (the GeoPositionNode, its CRS, its shift) */
  const georefState = (): { line: string; missing: string[] } => {
    const gp = (d.doc()?.graph?.nodes ?? []).find((n) => n.node_type === "geo_position");
    if (!gp) return { line: "", missing: [t("geo.miss.node")] };
    const x = (gp.data ?? {}) as Record<string, unknown>;
    const g = geoOf(x);
    if (g.ok && g.epsg === 4326) return { line: `EPSG:4326 · ${g.lat.toFixed(6)}, ${g.lon.toFixed(6)}`, missing: [] };
    const missing: string[] = [];
    if (!Number(x.epsg)) missing.push(t("geo.miss.crs"));
    if (!Number(x.shift_x) && !Number(x.shift_y)) missing.push(t("geo.miss.shift"));
    const op = datumOperationOf(x);
    const n = (v: unknown) => (Number(v) || 0).toFixed(Math.abs(Number(v) || 0) < 1000 ? 2 : 0);
    const line = `EPSG:${Number(x.epsg) || "?"} · shift ${n(x.shift_x)}, ${n(x.shift_y)}, ${n(x.shift_z)}`
      + ` · ${op ? t("geo.chipDatum", { op: String(op) }) : t("geo.chipNoDatum")}`;
    return { line, missing };
  };

  // MICRO-SEG27 · the «Territory» row of «Visibility ▾», drawn again where it is
  // (the menu open) when the globe's button switches it
  const resect = () => { if (sect.isConnected) api.section(); };
  const start = async () => {
    if (busy) return;
    busy = true;
    d.redrawBar();   // the button says the wait
    try {
      bridge = await d.bridge().catch(() => null);
      // the bridge answers? (its tiles: the cache, the packages); else the sources online
      const ok = bridge ? await fetch(`${bridge}/health`).then((r) => r.ok, () => false) : false;
      if (!ok) bridge = null;
      placedBy = geoSig();
      anchor = await measureAnchor();
      if (!anchor) { s.on = false; save(); d.toast(anchorNote); return; }
      globe = createGlobe({
        anchor, shift, layers: s.layers, bridge, pkgDirs: pkgDir() ? [pkgDir()!] : [],
        attributionTitle: t("geo.attribution"), compassTitle: t("geo.compass"),
        heightMode: s.height, zInCoords, clip: { on: s.clip, margin: s.clipMargin },
        onHeight: (hh) => { heightNow = hh; draw(); },
        onMode: (m) => { s.mode = m; save(); d.redrawBar(); draw(); },
      });
      d.handle.setGeo(globe);
      globe.setOpacity(s.opacity);
      if (s.mode !== "site") globe.setMode(s.mode);
      void refreshCache();
      watchFailures(!!bridge);
    } finally {
      busy = false;
      d.redrawBar();
      draw();
      resect();
    }
  };
  const stop = () => {
    watchFailures(false);
    closeMenu();
    d.handle.setGeo(null);
    globe = null;
    d.redrawBar();
    draw();
    resect();
  };

  const pollFailures = async () => {
    if (!bridge || !globe || document.hidden) return;
    const j = await fetch(`${bridge}/tiles/failures`).then((r) => (r.ok ? r.json() : null), () => null);
    if (!j?.ok) return;    // an older bridge (level < 37): nothing to say
    const now = (j.sources ?? {}) as typeof failures;
    for (const [sid, f] of Object.entries(now)) {
      const key = `${sid}\u0000${f.reason}`;
      if (failSaid.has(key)) continue;
      failSaid.add(key);
      d.log?.(t("geo.sourceFailedLog", { src: sourceById(sid)?.label ?? sid, why: f.reason }));
    }
    const was = JSON.stringify(Object.entries(failures).map(([k, v]) => [k, v.reason]));
    failures = now;
    if (was !== JSON.stringify(Object.entries(now).map(([k, v]) => [k, v.reason]))) draw();
  };
  const watchFailures = (on: boolean) => {
    clearInterval(failTimer);
    if (on) { failTimer = window.setInterval(() => { void pollFailures(); }, 4000); void pollFailures(); }
  };

  const refreshCache = async () => {
    if (!bridge) return;
    const ask = (path: string) => fetch(`${bridge}${path}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    // what the folder holds, or null: not read (never «not downloaded» for a bridge
    // that did not answer). Measured: the globe's tiles may hold the browser's six
    // connections to the bridge for seconds — meanwhile the line says «reading»
    globeMinReading = true;
    // what the folder held at the last reading is not what it holds now: while the
    // bridge has not answered the line says «reading», never the old state
    // (measured: an answer late by a second showed the previous package's state)
    globeMin = null;
    draw();
    const [c, g] = await Promise.all([ask("/tiles/cache"), ask("/tiles/globe-min")]);
    cacheInfo = c;
    globeMin = g;
    globeMinReading = false;
    draw();
  };

  const setLayers = (l: GeoLayer[]) => { s.layers = l; save(); globe?.setLayers(l); draw(); };

  const follow = (id: string, then?: (j: Record<string, any>) => void) => {
    clearInterval(jobTimer);
    jobTimer = window.setInterval(async () => {
      const j = await fetch(`${bridge}/tiles/job?id=${id}`).then((r) => r.json(), () => null);
      if (!j) return;
      job = j;
      draw();
      if (j.state !== "running") { clearInterval(jobTimer); then?.(j); void refreshCache(); }
    }, 500);
  };

  const extract = async () => {
    if (!bridge || !anchor) { d.toast(t("geo.needBridge")); return; }
    const dir = pkgDir();
    if (!dir) { d.toast(t("geo.needSaved")); return; }
    const src = sourceById(s.source);
    if (!src?.offline) { d.toast(t("geo.offlineForbidden", { x: src?.label ?? s.source })); return; }
    const bbox = boxAround(anchor.lon, anchor.lat, s.half);
    const r = await fetch(`${bridge}/tiles/extract`, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ source: s.source, bbox, zmin: 0, zmax: Math.min(s.zmax, src.maxZoom), dest: dir,
        name: `${s.source}-${Math.round(s.half * 2)}m-z${Math.min(s.zmax, src.maxZoom)}` }) });
    const j = await r.json().catch(() => null);
    if (!j?.ok) { d.toast(String(j?.error ?? r.status)); return; }
    job = j;
    follow(j.job, (done) => { if (done.state === "done") d.toast(t("geo.extractDone", { x: String(done.result?.path ?? "") })); });
    draw();
  };

  const cancel = async () => {
    if (!bridge || !job) return;
    await fetch(`${bridge}/tiles/job`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: job.job }) });
  };

  const addRaster = async (path: string) => {
    if (!bridge) { d.toast(t("geo.needBridge")); return; }
    const info = await fetch(`${bridge}/geo/raster-info?path=${encodeURIComponent(path)}`).then((r) => r.json(), () => null);
    if (!info?.ok) { d.toast(t("geo.rasterRefused", { x: String(info?.error ?? "?") })); return; }
    const r = await fetch(`${bridge}/geo/raster-import`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path }) });
    const j = await r.json().catch(() => null);
    if (!j?.ok) { d.toast(String(j?.error ?? r.status)); return; }
    job = j;
    follow(j.job, (done) => {
      if (done.state !== "done") { d.toast(t("geo.rasterFailed", { x: String(done.error ?? done.state) })); return; }
      const res = done.result;
      const id = `raster:${path}`;
      const name = basename(path) || path;
      const layer: GeoLayer = { id, kind: "raster", name, visible: true, opacity: 1, path: res.path, original: path,
        bounds: res.bounds, raster: res.kind, minZoom: res.min_zoom, maxZoom: res.max_zoom };
      setLayers([layer, ...s.layers.filter((l) => l.id !== id)]);
    });
    draw();
  };

  // ── the panel ──────────────────────────────────────────────────────────
  const btn = (text: string, act: string, title = "", extra: Record<string, string> = {}) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.dataset.geoAct = act;
    if (title) b.title = title;
    for (const [k, v] of Object.entries(extra)) b.dataset[k] = v;
    return b;
  };
  const draw = () => {
    if (docKey() !== loadedFor) { s = load(); loadedFor = docKey(); }
    if (menuOpen && !(s.on && globe)) { closeMenu(); return; }
    if (!menuOpen) return;
    // what the person is typing survives a redraw (a job's progress, the cache's answer)
    const typed = panel.querySelector<HTMLInputElement>("[data-geo-raster]")?.value ?? "";
    const focused = document.activeElement?.matches?.("[data-geo-raster]") ?? false;
    const scroll = menu.scrollTop;
    panel.textContent = "";
    const h = document.createElement("div");
    h.className = "geo-h";
    h.innerHTML = `<b></b>`;
    h.querySelector("b")!.textContent = t("geo.territory");
    h.appendChild(btn("✕", "close", t("geo.close")));
    panel.appendChild(h);
    // MICRO-UI1 · the sections, each closable (its state kept per document)
    const sects = {} as Record<SectionKey, HTMLElement>;
    for (const k of SECTIONS) {
      const det = document.createElement("details");
      det.className = "geo-sect";
      det.dataset.geoSect = k;
      det.open = s.sections[k];
      const sum = document.createElement("summary");
      sum.textContent = t(`geo.sect.${k}`);
      det.appendChild(sum);
      det.addEventListener("toggle", () => { if (s.sections[k] !== det.open) { s.sections = { ...s.sections, [k]: det.open }; save(); } });
      sects[k] = det;
    }
    // a job running (an extraction, the globe minimum, a raster): under the head,
    // whatever section is closed
    const jobBox = document.createElement("div");
    jobBox.className = "geo-jobs";
    panel.appendChild(jobBox);
    const a = document.createElement("div");
    a.className = "geo-anchor";
    a.textContent = anchorNote;
    sects.place.appendChild(a);
    // the site's height: the shift's z, applied once (or not, when the models carry it)
    const hr = document.createElement("div");
    hr.className = "geo-height";
    hr.dataset.geoHeight = heightNow?.applied ?? "";
    const hl = document.createElement("span");
    const hn = heightNow;
    hl.textContent = hn ? t(hn.applied === "coords" ? "geo.heightCoords" : "geo.heightShift", { z: hn.shiftZ.toFixed(2),
      mid: hn.contentMid === null ? "—" : hn.contentMid.toFixed(1), why: t(`geo.heightWhy.${hn.reason}`) }) : t("geo.heightWait");
    const hs = document.createElement("select");
    hs.dataset.geoAct = "height";
    hs.title = t("geo.heightHint");
    for (const m of HEIGHT_MODES) {
      const o = document.createElement("option");
      o.value = m;
      o.textContent = t(`geo.height.${m}`);
      o.selected = m === s.height;
      hs.appendChild(o);
    }
    hr.append(hl, hs);
    sects.place.appendChild(hr);
    // MICRO-GEOREF-GRAFO p.0b · the terrain cut under the site
    const cr = document.createElement("div");
    cr.className = "geo-clip";
    const cl = document.createElement("label");
    cl.title = t("geo.clipHint");
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = s.clip;
    cb.dataset.geoAct = "clip";
    cl.append(cb, document.createTextNode(` ${t("geo.clip")}`));
    const cm = document.createElement("input");
    cm.type = "number"; cm.min = "0"; cm.step = "1"; cm.value = String(s.clipMargin);
    cm.dataset.geoAct = "clip-margin"; cm.title = t("geo.clipMargin");
    const cs = document.createElement("span");
    cs.className = "geo-est";
    const box = globe?.clipBox() ?? null;
    const cut = globe?.state().clip;
    cs.dataset.geoClip = box ? box.map((v) => v.toFixed(1)).join(",") : "";
    cs.dataset.geoClipFrom = box ? cut?.from ?? "box" : "";
    // MICRO-TR1 · on the outline: its area against the box's; on the box (no outline read): as before
    cs.textContent = !box ? t("geo.clipIdle")
      : cut?.from && cut.from !== "box" && cut.area && cut.boxArea
        ? t("geo.clipStateHull", { n: String(cut.planes ?? 0), a: fmtArea(cut.area), b: fmtArea(cut.boxArea) })
        : t("geo.clipState", { w: (box[2] - box[0]).toFixed(0), h: (box[3] - box[1]).toFixed(0) });
    cr.append(cl, cm, document.createTextNode(" m "), cs);
    sects.ground.appendChild(cr);
    // the layers, in drawing order: the first is drawn first (under)
    const lh = document.createElement("div");
    lh.className = "geo-note";
    lh.textContent = t("geo.layersNote");
    sects.layers.appendChild(lh);
    const list = document.createElement("div");
    list.className = "geo-list";
    s.layers.forEach((l, i) => {
      const row = document.createElement("div");
      row.className = "geo-row";
      row.dataset.geoLayer = l.id;
      const eye = document.createElement("input");
      eye.type = "checkbox";
      eye.checked = l.visible;
      eye.dataset.geoAct = "eye";
      eye.title = t("geo.visible");
      const name = document.createElement("span");
      name.className = "geo-name";
      name.textContent = l.name;
      const src = l.source ? sourceById(l.source) : undefined;
      name.title = src ? `${src.label}\n${src.licence}\n${src.offline ? t("geo.offlineOk") : t("geo.onlineOnly")}` : (l.original ?? l.path ?? "");
      row.append(eye, name);
      const fail = l.source ? failures[l.source] : undefined;
      if (fail) {
        const w = document.createElement("span");
        w.className = "geo-fail";
        w.dataset.geoFail = l.source!;
        w.textContent = "⚠";
        w.title = t("geo.sourceFailed", { why: fail.reason, n: String(fail.count) });
        w.setAttribute("aria-label", w.title);
        row.appendChild(w);
      }
      if (l.kind !== "terrain") {
        const op = document.createElement("input");
        op.type = "range";
        op.min = "0"; op.max = "1"; op.step = "0.05";
        op.value = String(l.opacity);
        op.dataset.geoAct = "opacity";
        op.title = t("geo.opacity");
        row.appendChild(op);
      }
      row.append(btn("↑", "up", t("geo.up"), i === 0 ? { off: "1" } : {}), btn("↓", "down", t("geo.down"), i === s.layers.length - 1 ? { off: "1" } : {}));
      if (l.kind === "raster") {
        const pl = btn(l.plane ? "▭" : "⛰", "plane", t(l.plane ? "geo.onPlane" : "geo.onTerrain"));
        row.append(pl, btn("👁", "viewer", t("geo.openViewer")), btn("−", "remove", t("geo.remove")));
      }
      list.appendChild(row);
    });
    sects.layers.appendChild(list);
    // add a raster
    const add = document.createElement("div");
    add.className = "geo-add";
    const inp = document.createElement("input");
    inp.type = "text";
    inp.placeholder = t("geo.rasterPath");
    inp.dataset.geoRaster = "1";
    inp.value = typed;
    add.append(inp, btn(t("geo.addRaster"), "add-raster"));
    sects.layers.appendChild(add);
    // «Estrai area»
    const ex = document.createElement("div");
    ex.className = "geo-extract";
    const exNote = document.createElement("div");
    exNote.className = "geo-note";
    exNote.textContent = t("geo.extractNote");
    const sel = document.createElement("select");
    sel.dataset.geoAct = "source";
    for (const so of SOURCES) {
      const o = document.createElement("option");
      o.value = so.id;
      o.textContent = so.label + (so.offline ? "" : ` (${t("geo.onlineOnly")})`);
      o.disabled = !so.offline;
      o.selected = so.id === s.source;
      sel.appendChild(o);
    }
    const half = document.createElement("input");
    half.type = "number"; half.min = "100"; half.step = "100"; half.value = String(s.half);
    half.dataset.geoAct = "half"; half.title = t("geo.half");
    const zm = document.createElement("input");
    zm.type = "number"; zm.min = "0"; zm.max = "18"; zm.value = String(s.zmax);
    zm.dataset.geoAct = "zmax"; zm.title = t("geo.zmax");
    const src = sourceById(s.source);
    const n = anchor && src ? extractTileCount(boxAround(anchor.lon, anchor.lat, s.half), 0, Math.min(s.zmax, src.maxZoom)) : 0;
    const est = document.createElement("span");
    est.className = "geo-est";
    est.dataset.geoEst = String(n);
    est.textContent = t(n > EXTRACT_MAX_TILES ? "geo.tooMany" : "geo.tiles", { n: String(n), max: String(EXTRACT_MAX_TILES) });
    ex.append(exNote, sel, half, zm, est, btn(t("geo.extractGo"), "extract"));
    if (job) {
      const p = document.createElement("div");
      p.className = "geo-job";
      p.dataset.geoJob = job.state;
      const bar = document.createElement("progress");
      bar.max = Math.max(1, job.total);
      bar.value = job.done;
      const words = document.createElement("span");
      words.textContent = t("geo.job", { kind: String(job.kind), state: t(`geo.state.${job.state}`), done: String(job.done), total: String(job.total), mb: fmtMB(job.bytes || job.result?.bytes || 0) })
        + (job.failed ? ` · ${t("geo.jobFailedTiles", { n: String(job.failed) })}` : "");
      p.append(bar, words);
      if (job.error) {
        const why = document.createElement("span");
        why.className = "geo-job-error";
        why.dataset.geoJobError = "1";
        why.textContent = String(job.error);
        p.appendChild(why);
      }
      if (job.state === "running") p.appendChild(btn(t("geo.cancel"), "cancel"));
      jobBox.appendChild(p);
    }
    sects.extract.appendChild(ex);
    // the globe minimum, the cache
    // MICRO-GLOBO-INTERAZIONE p.3 · what the globe minimum IS, read by the bridge from
    // its folder (`/tiles/globe-min` status): present after a restart, a reinstall, a
    // failed job; «not downloaded» only when the folder says so, «unknown» when the
    // bridge did not answer
    const gm = document.createElement("div");
    gm.className = "geo-min";
    const im = globeMin?.status?.imagery as { state?: string; source?: string; bytes?: number; max_zoom?: number; zmax?: number } | undefined;
    const have = (globeMin?.packages ?? []) as Array<{ source: string; bytes: number }>;
    const gmState = !globeMin ? (globeMinReading ? "reading" : "unknown") : im?.state ?? (have.length ? "present" : "absent");
    gm.dataset.geoMin = gmState;
    const gmText = document.createElement("span");
    gmText.textContent = gmState === "reading" ? t("geo.globeMinReading") : gmState === "unknown" ? t("geo.globeMinUnknown")
      : gmState === "present" && im ? t("geo.globeMinPresent", { src: sourceById(im.source ?? "")?.label ?? String(im.source), mb: fmtMB(im.bytes ?? 0), z: String(im.max_zoom ?? "") })
      : gmState === "partial" && im ? t("geo.globeMinPartial", { mb: fmtMB(im.bytes ?? 0), z: String(im.max_zoom ?? ""), want: String(im.zmax ?? "") })
      : gmState === "present" ? t("geo.globeMinHave", { x: have.map((p) => `${p.source} ${fmtMB(p.bytes)}`).join(", ") })
      : t("geo.globeMinNone");
    gm.append(gmText, btn(t(gmState === "present" ? "geo.globeMinAgain" : "geo.globeMinGet"), "globe-min", gmState === "present" ? t("geo.globeMinAgainHint") : ""));
    const lj = globeMin?.last_job as { state?: string; error?: string } | null | undefined;
    if (lj && lj.state === "failed" && gmState !== "absent" && gmState !== "unknown") {
      const kept = document.createElement("span");
      kept.className = "geo-job-error";
      kept.dataset.geoMinKept = "1";
      kept.textContent = t("geo.globeMinKept", { why: String(lj.error ?? "") });
      gm.appendChild(kept);
    }
    sects.store.appendChild(gm);
    const ca = document.createElement("div");
    ca.className = "geo-cache";
    const cText = document.createElement("span");
    cText.textContent = cacheInfo ? t("geo.cache", { mb: fmtMB(cacheInfo.bytes ?? 0), n: String(cacheInfo.tiles ?? 0), lim: fmtMB(cacheInfo.limit_bytes ?? 0) }) : t("geo.noBridgeShort");
    const lim = document.createElement("input");
    lim.type = "number"; lim.min = "0"; lim.step = "64";
    lim.value = cacheInfo ? String(Math.round((cacheInfo.limit_bytes ?? 0) / 1048576)) : "";
    lim.dataset.geoAct = "cache-limit"; lim.title = t("geo.cacheLimit");
    ca.append(cText, lim, btn(t("geo.cacheClear"), "cache-clear"));
    sects.store.appendChild(ca);
    const b = document.createElement("div");
    b.className = "geo-budget";
    b.textContent = t("geo.budget", { z: String(BUDGET.terrainMinZoom), jobs: String(BUDGET.maxJobs), mb: String(BUDGET.lruMaxBytes / 1048576), pr: String(BUDGET.maxPixelRatio) });
    sects.store.appendChild(b);
    for (const k of SECTIONS) panel.appendChild(sects[k]);
    if (focused) inp.focus();
    // a redraw (a job's progress, the cache's answer) keeps where the person had scrolled
    menu.scrollTop = scroll;
  };

  panel.addEventListener("click", (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-geo-act]");
    if (!el || el.dataset.off) return;
    const id = el.closest<HTMLElement>("[data-geo-layer]")?.dataset.geoLayer ?? "";
    switch (el.dataset.geoAct) {
      case "close": closeMenu(); return;
      case "eye": setLayers(setLayer(s.layers, id, { visible: (el as HTMLInputElement).checked })); return;
      case "up": setLayers(moveLayer(s.layers, id, -1)); return;
      case "down": setLayers(moveLayer(s.layers, id, 1)); return;
      case "plane": { const l = s.layers.find((x) => x.id === id); setLayers(setLayer(s.layers, id, { plane: !l?.plane })); return; }
      case "remove": setLayers(s.layers.filter((x) => x.id !== id)); return;
      case "viewer": { const l = s.layers.find((x) => x.id === id); if (l?.original) d.openInViewer(l.original); return; }
      case "add-raster": { const v = panel.querySelector<HTMLInputElement>("[data-geo-raster]")?.value.trim(); if (v) void addRaster(v); return; }
      case "extract": void extract(); return;
      case "cancel": void cancel(); return;
      case "globe-min":
        if (!bridge) { d.toast(t("geo.needBridge")); return; }
        void (async () => {
          const r = await fetch(`${bridge}/tiles/globe-min`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ what: "imagery" }) });
          const j = await r.json().catch(() => null);
          if (j?.ok) { job = j; follow(j.job); }
          draw();
        })();
        return;
      case "cache-clear":
        void fetch(`${bridge}/tiles/cache`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clear: true }) }).then(refreshCache);
        return;
    }
  });
  panel.addEventListener("input", (e) => {
    const el = e.target as HTMLInputElement;
    const id = el.closest<HTMLElement>("[data-geo-layer]")?.dataset.geoLayer ?? "";
    if (el.dataset.geoAct === "opacity") { s.layers = setLayer(s.layers, id, { opacity: Number(el.value) }); save(); globe?.setLayers(s.layers); }
  });
  panel.addEventListener("change", (e) => {
    const el = e.target as HTMLInputElement;
    const a = el.dataset.geoAct;
    if (a === "source") { s.source = el.value; save(); draw(); }
    else if (a === "height") { s.height = (HEIGHT_MODES.includes(el.value as HeightMode) ? el.value : "auto") as HeightMode; save(); globe?.setHeightMode(s.height); draw(); }
    else if (a === "clip") { s.clip = el.checked; save(); globe?.setClip(s.clip, s.clipMargin); draw(); }
    else if (a === "clip-margin") { s.clipMargin = Math.max(0, Number(el.value) || 0); save(); globe?.setClip(s.clip, s.clipMargin); draw(); }
    else if (a === "half") { s.half = Math.max(100, Number(el.value) || 2000); save(); draw(); }
    else if (a === "zmax") { s.zmax = Math.max(0, Math.min(18, Number(el.value) || 0)); save(); draw(); }
    else if (a === "cache-limit" && bridge) {
      void fetch(`${bridge}/tiles/cache`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ limit_mb: Number(el.value) }) }).then(refreshCache);
    }
  });

  if (s.on) queueMicrotask(() => { void start(); });

  const api: GeoSpace = {
    barButtons() {
      if (docKey() !== loadedFor) {
        // another document: its own territory
        const was = s.on;
        s = load(); loadedFor = docKey();
        if (globe && (!s.on || was)) stop();
        if (s.on && !globe) queueMicrotask(() => { void start(); });
      }
      // the georeference changed under a globe placed by the old one: placed again
      if (globe && !busy && placedBy !== null && geoSig() !== placedBy) {
        placedBy = null;     // once: the bar is drawn again meanwhile
        queueMicrotask(() => { stop(); void start(); });
      }
      // MICRO-RIFINITURE p.6 (E.D., 6 Nov 2026: «la barra è troppo affollata») · the
      // switch of the territory and «Livelli» are in the data panel (`section`),
      // «Vai al sito» in the bar's menu: here only the view, with the territory on
      const out: HTMLElement[] = [];
      // MICRO-SPAZIO-CONTAINER p.5 (E.D., 13 Nov 2026: nothing in the Space said the
      // globe exists) · ONE command in the bar, always: «Globo» with the state of
      // the georeference in a line (CRS, shift, the datum declared), or what is
      // missing to turn it on; the rest behind its «?»
      const geo = georefState();
      const chip = document.createElement("span");
      chip.className = "scn-seg geo-chip";
      chip.dataset.geoChip = geo.missing.length ? "missing" : busy && s.on ? "loading" : s.on ? "on" : "off";
      const tb = document.createElement("button");
      tb.type = "button";
      tb.dataset.geo = geo.missing.length ? "why" : "toggle";
      tb.setAttribute("aria-pressed", String(s.on));
      tb.textContent = geo.missing.length ? t("geo.chipMissing", { what: geo.missing.join(", ") }) : `🌐 ${t("geo.chip")}`;
      tb.title = geo.missing.length ? t("geo.noAnchor") : `${t(s.on ? "geo.chipTurnOff" : "geo.chipTurnOn")} · ${geo.line}`;
      const help = document.createElement("button");
      help.type = "button";
      help.className = "geo-chip-help";
      help.dataset.geo = "why";
      help.textContent = "?";
      help.title = t("geo.chipHelp", { line: geo.line || "—" });
      chip.append(tb, help);
      out.push(chip);
      if (!s.on) return out;
      const seg = document.createElement("span");
      seg.className = "scn-seg geo-modes";
      seg.setAttribute("role", "group");
      seg.setAttribute("aria-label", t("geo.modes"));
      const cur = globe?.mode() ?? s.mode;
      for (const m of ["globe", "plan", "site"] as GeoMode[]) {
        const b = document.createElement("button");
        b.type = "button";
        b.dataset.geoMode = m;
        b.textContent = t(`geo.mode.${m}`);
        b.title = t(`geo.modeHint.${m}`);
        b.setAttribute("aria-pressed", String(cur === m));
        b.disabled = !globe;
        seg.appendChild(b);
      }
      out.push(seg);
      return out;
    },
    navButtons() {
      const [chip, modes] = api.barButtons();
      const out: HTMLElement[] = [];
      const tb = chip?.querySelector<HTMLButtonElement>("button[data-geo]");
      if (tb) {
        // MICRO-SEG27 (E.D., 22 Nov 2026: the globe opened the scene's menu) · ONE
        // click = the territory on / off (globe, basemap, terrain); the georeference
        // missing → «Georeferencing…»; loading → the wait, the click does nothing.
        // Two lines of tooltip: what the click does, then the georeference (or the
        // right click, which opens «Visibility ▸ Territory»)
        const state = chip.dataset.geoChip ?? "off";
        const g = document.createElement("button");
        g.type = "button";
        g.className = "scn-nav-btn scn-geo-btn";
        g.dataset.geo = state === "missing" ? "georef" : state === "loading" ? "wait" : "toggle";
        g.dataset.geoChip = state;
        g.setAttribute("aria-pressed", String(s.on));
        if (state === "loading") g.setAttribute("aria-busy", "true");
        g.textContent = "🌐";
        const geo = georefState();
        const l1 = state === "missing" ? t("geo.btnMissing", { what: geo.missing.join(", ") })
          : state === "loading" ? t("geo.btnLoading") : t(s.on ? "geo.btnOff" : "geo.btnOn");
        const l2 = state === "missing" ? t("geo.btnRight") : `${geo.line} · ${t("geo.btnRight")}`;
        g.title = `${l1}\n${l2}`;
        g.setAttribute("aria-label", `${t("geo.territory")} — ${l1}`);
        out.push(g);
      }
      for (const m of modes?.querySelectorAll<HTMLButtonElement>("button[data-geo-mode]") ?? []) {
        const k = m.dataset.geoMode as GeoMode;
        const b = document.createElement("button");
        b.type = "button";
        b.className = "scn-nav-btn scn-geo-mode";
        b.dataset.geoMode = k;
        b.textContent = t(`geo.modeShort.${k}`);
        b.title = `${t(`geo.mode.${k}`)} — ${t(`geo.modeHint.${k}`)}`;
        b.setAttribute("aria-label", t(`geo.mode.${k}`));
        b.setAttribute("aria-pressed", m.getAttribute("aria-pressed") ?? "false");
        b.disabled = m.disabled;
        out.push(b);
      }
      return out;
    },
    section() {
      sect.textContent = "";
      const row = document.createElement("div");
      // MICRO-PL07 p.0 · a row of «Visibilità ▾» like the others (name · count · opacity)
      row.className = "sol-lay-row vis-row vis-terr";
      row.dataset.visRow = "territory";
      const lab = document.createElement("label");
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = s.on;
      cb.dataset.geoOn = "1";
      const nm = document.createElement("span");
      nm.textContent = t("geo.territory");
      lab.title = t("geo.territoryHint");
      lab.append(cb, nm);
      const op = document.createElement("input");
      op.type = "range"; op.min = "0"; op.max = "1"; op.step = "0.05";
      op.value = String(s.opacity);
      op.className = "sol-lay-op";
      op.dataset.geoOpacity = "1";
      op.title = t("lay.opacity");
      op.disabled = !s.on;
      // MICRO-PL07 p.0 · the count's cell is empty (the territory is one)
      // MICRO-UI1 (E.D., 1 Dec 2026) · «Layers ▸» is gone from here: with the
      // territory on, «🌐 Territory ▾» in the bar opens its own panel; the row says so
      const nc = document.createElement("span");
      nc.className = "vis-count";
      row.append(lab, nc, op);
      sect.appendChild(row);
      if (s.on) {
        const w = document.createElement("div");
        w.className = "vis-terr-note";
        w.dataset.visTerrNote = "1";
        w.textContent = t("geo.visNote");
        sect.appendChild(w);
      }
      return sect;
    },
    menuButton() {
      if (!s.on) return null;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "scn-tg scn-terr";
      b.dataset.geo = "panel";
      b.dataset.geoMenuBtn = "1";
      b.dataset.hdrCompact = "3";
      const words = t("geo.territory");
      b.innerHTML = `<span class="hdr-long"></span><span class="hdr-short" aria-hidden="true">🌐</span> ▾`;
      b.querySelector(".hdr-long")!.textContent = `🌐 ${words}`;
      b.setAttribute("aria-label", words);
      b.setAttribute("aria-expanded", String(menuOpen));
      b.disabled = !globe;
      b.title = globe ? t("geo.menuTip") : t("geo.btnLoading");
      // the bar's own click handler runs `onBar` (the Space's bar and its lead)
      b.addEventListener("click", (e) => { e.stopPropagation(); if (menuOpen) closeMenu(); else openMenu(b); });
      return b;
    },
    goToSite() { if (!globe) return false; globe.goToSite(); return true; },
    isOn: () => s.on,
    onBar(target) {
      if (panel.contains(target)) return false;
      const b = target.closest<HTMLElement>("[data-geo],[data-geo-mode]");
      if (!b) return false;
      if (b.dataset.geoMode) { const m = b.dataset.geoMode as GeoMode; s.mode = m; save(); globe?.setMode(m); d.redrawBar(); return true; }
      switch (b.dataset.geo) {
        case "toggle":
          if (busy) return true;   // loading: the wait is on the button
          s.on = !s.on; save();
          if (s.on) void start(); else stop();
          return true;
        case "wait": return true;
        case "georef": {
          const g = georefState();
          d.toast(t("geo.georefWhy", { what: g.missing.join(", ") }));
          d.openGeoref?.();
          return true;
        }
        case "site": globe?.goToSite(); return true;
        case "why": {
          const g = georefState();
          d.toast(g.missing.length ? `${t("geo.noAnchor")} — ${t("geo.chipMissing", { what: g.missing.join(", ") })}` : t("geo.chipHelp", { line: g.line }));
          return true;
        }
        case "panel": if (menuOpen) closeMenu(); else openMenu(b); return true;
      }
      return false;
    },
    // (the section's own listeners: below, once)
    destroy() {
      clearInterval(jobTimer);
      clearInterval(failTimer);
      d.handle.setGeo(null);
      globe = null;
      menuOpen = false;
      menu.remove();
      sect.remove();
    },
    state: () => ({ on: s.on, menuOpen, sections: s.sections, mode: globe?.mode() ?? s.mode, layers: s.layers, anchor, anchorNote, placedBy, height: heightNow, heightMode: s.height, bridge, pkgDir: pkgDir(), job, cache: cacheInfo, failures, globe: globe?.state() ?? null }),
  };
  sect.addEventListener("click", (e) => { if (api.onBar(e.target as HTMLElement)) e.stopPropagation(); });
  sect.addEventListener("change", (e) => {
    const el = e.target as HTMLInputElement;
    if (!el.dataset.geoOn) return;
    if (busy) { el.checked = s.on; return; }
    s.on = el.checked; save();
    if (s.on) void start(); else stop();
  });
  sect.addEventListener("input", (e) => {
    const el = e.target as HTMLInputElement;
    if (!el.dataset.geoOpacity) return;
    s.opacity = Number(el.value); save();
    globe?.setOpacity(s.opacity);
  });
  (d.host as unknown as { __geoSpace?: () => unknown }).__geoSpace = api.state;
  return api;
}
