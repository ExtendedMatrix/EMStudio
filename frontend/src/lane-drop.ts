/**
 * MICRO-PT34 (E.D., 11 Dec 2026; consegna «posizione · pattern · HDT» §1 and
 * §2 p.7) · THE LANES TAKE WHAT IS DRAGGED ONTO THEM.
 *
 * EMBARGO (MICRO-SEG30): reached only from the Landscape Matrix and the
 * Palimpsest (`LM_ON` / `FM_ON`, lab); no text of its own (main.ts says).
 *
 * A row of the Outliner (a node) or a free geometry of the Space dropped on a
 * lane of the Landscape Matrix or of the Palimpsest takes that lane's epoch —
 * the «Move here» of the Inspector (main.ts writes it, s3Dgraphy's
 * `epoch_scope.plan_epoch_move`). This module only FINDS the lane under a
 * point of the page and lights it: the lanes are the SVG's `g[data-lane-id]`
 * (the data the Matrix's engine reads, PT33), measured on the screen, so pan
 * and zoom need nothing more — or, for a drawing that is a scene (PT36, PT37:
 * the Palimpsest and the Landscape Matrix on the engine), the scene's lanes.
 */

export type LaneView = "landscape" | "palimpsest";
export interface LaneHit {
  /** the view the lane belongs to: the Landscape Matrix (`data-lm-lane`) or the Palimpsest (`data-fm-lane`) */
  view: LaneView;
  /** the lane's id ("" the lane «no epoch» / «no horizon») */
  lane: string;
  name: string;
  /** the lane's group in the SVG (lit while a drag is over it); null: a
   *  drawing on the engine, which has no SVG in the page (MICRO-PT37) */
  el: SVGGElement | null;
  /** the panel that holds the drawing */
  body: HTMLElement;
  /** the lane's band on the screen (clipped to the drawing's frame) */
  box: { left: number; top: number; width: number; height: number };
}

const BODIES = ".lt-layer, .pt-layer, .lm-body, .fm-body";

/** The lane under the page point (x, y), or null (not over a drawing of lanes). */
export function laneAtPoint(x: number, y: number, doc: Document = document): LaneHit | null {
  const under = doc.elementFromPoint(x, y) as HTMLElement | null;
  const body = under?.closest<HTMLElement>(BODIES) ?? null;
  if (!body) return null;
  const wrap = body.querySelector<HTMLElement>(".fm-scroll") ?? body;
  const wr = wrap.getBoundingClientRect();
  if (x < wr.left || x > wr.right || y < wr.top || y > wr.bottom) return null;
  // MICRO-PT36 · a drawing that is a SCENE (the Palimpsest) says its lane itself
  // (the scene's lanes, under its view): nothing is read from the SVG
  // MICRO-PT37 · …the Landscape Matrix too; with no SVG in the page the band alone lights it
  const fromScene = (wrap as HTMLElement & { __fmLanesAt?: (x: number, y: number) => { lane: string; name: string; top: number; bottom: number; view?: LaneView } | null }).__fmLanesAt;
  if (fromScene) {
    const l = fromScene(x, y);
    if (!l) return null;
    const g = [...body.querySelectorAll<SVGGElement>("g[data-lane-id]")].find((e) => (e.getAttribute("data-lane-id") ?? "") === l.lane) ?? null;
    const t0 = Math.max(l.top, wr.top), b0 = Math.min(l.bottom, wr.bottom);
    return { view: l.view ?? "palimpsest", lane: l.lane, name: l.name, el: g, body,
             box: { left: wr.left, top: t0, width: wr.width, height: Math.max(0, b0 - t0) } };
  }
  // the lane's place in the drawing's units (`data-lane-y/h`, the data the
  // engine reads: on the engine its own rect is not drawn, its box is empty),
  // carried to the screen by the SVG's box (its CSS transform: pan and zoom)
  const svg = body.querySelector<SVGSVGElement>("svg.fm-svg");
  const sr = svg?.getBoundingClientRect();
  const vh = svg?.viewBox?.baseVal?.height || Number(svg?.getAttribute("height")) || 0;
  const k = sr && vh ? sr.height / vh : 0;
  for (const g of body.querySelectorAll<SVGGElement>("g[data-lane-id]")) {
    const ly = Number(g.getAttribute("data-lane-y")), lh = Number(g.getAttribute("data-lane-h"));
    let top: number, bottom: number;
    if (sr && k && Number.isFinite(ly) && Number.isFinite(lh)) { top = sr.top + ly * k; bottom = top + lh * k; }
    else { const r = g.getBoundingClientRect(); top = r.top; bottom = r.bottom; }
    if (bottom <= top || y < top || y >= bottom) continue;
    const view: LaneView = g.hasAttribute("data-lm-lane") ? "landscape" : "palimpsest";
    const t0 = Math.max(top, wr.top), b0 = Math.min(bottom, wr.bottom);
    return { view, lane: g.getAttribute("data-lane-id") ?? "", name: g.getAttribute("data-lane-name") ?? "", el: g, body,
             box: { left: wr.left, top: t0, width: wr.width, height: Math.max(0, b0 - t0) } };
  }
  return null;
}

let lit: SVGGElement | null = null;
let band: HTMLElement | null = null;
/** Light the lane a drag is over (null: none): its group gets `lane-drop-hi`
 *  (the SVG drawn alone), a band over the drawing shows it on the engine */
export function lightLane(hit: LaneHit | null): void {
  if (lit && lit !== hit?.el) { lit.classList.remove("lane-drop-hi"); lit = null; }
  if (hit?.el && hit.el !== lit) { hit.el.classList.add("lane-drop-hi"); lit = hit.el; }
  if (!hit) { band?.remove(); band = null; return; }
  if (!band) {
    band = document.createElement("div");
    band.className = "lane-drop-band";
    document.body.appendChild(band);
  }
  band.dataset.laneDrop = hit.lane;
  band.dataset.laneName = hit.name;
  Object.assign(band.style, { left: `${hit.box.left}px`, top: `${hit.box.top}px`, width: `${hit.box.width}px`, height: `${hit.box.height}px` });
}
