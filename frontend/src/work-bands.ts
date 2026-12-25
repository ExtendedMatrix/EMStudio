/**
 * MICRO-PT92 (E.D., 21 Dec 2026, F4: «come va inserito nel layout?») · THE WORK
 * IN THE LAYOUT — the Work facet draws each work as a BAND that crosses the
 * epochs it lives in.
 *
 * The epochs are the Matrix's lanes (newest on top, invariant 4); a work is a
 * column whose band runs from the lane of its first epoch (`has_first_epoch`)
 * up to the lanes it survives in (`survive_in_epoch`) — its DECLARED life, or,
 * when it declares none, the PROPOSAL from its members and sub-works. Both
 * are s3Dgraphy's (`functional_units.declared_life`,
 * `functional_relations.proposed_life`, `functional_matrix.lanes_of_life`),
 * asked to the bridge's public route `/work-lives`: nothing is computed here.
 * The members stand inside the band, each in its home lane (a member whose
 * home is outside the band is drawn at the band's nearest edge, marked). The
 * crowned work has the GOLD border of the crown (`render_modes.work_crown`);
 * a proposed life has a dashed border. The sub-works follow their parent,
 * indented. Today's circle of 54 members at the bottom of the II A.D. is
 * what this replaces (the Palimpsest's rich view stays reachable in the lab).
 *
 * Pure DOM from the answer; the caller binds the clicks.
 */

import { WORKS_ON } from "./works-embargo";
import { CROWN_GAP_PX, CROWN_GOLD, CROWN_WIDTH_PX, workBorder } from "./work-style";
export interface WorkLane { id: string; name: string; start: number | null; end: number | null; colour?: string }
export interface WorkLife {
  work: string;
  name: string;
  life: [number | null, number | null];
  from: "declared" | "proposed" | null;
  first: string[];
  survive: string[];
  /** the lanes it lives in, newest first (as the lanes) */
  lanes: string[];
  children: string[];
  members: Array<{ id: string; name: string; lane: string | null }>;
  crowned: boolean;
  /** MICRO-PT96 · the work's evidence (s3Dgraphy functional_units.work_evidence, bridge ≥ 108) */
  evidence?: string | null;
}
export interface WorkLives { lanes: WorkLane[]; works: WorkLife[] }

/** reads the bridge's answer (null: not an answer) */
export function workLivesOf(answer: unknown): WorkLives | null {
  const a = answer as { lanes?: unknown; works?: unknown } | null;
  if (!a || !Array.isArray(a.lanes) || !Array.isArray(a.works)) return null;
  return { lanes: a.lanes as WorkLane[], works: a.works as WorkLife[] };
}

export async function fetchWorkLives(bridge: string, docJson: string): Promise<WorkLives | null> {
  try {
    const res = await fetch(`${bridge}/work-lives`, { method: "POST", headers: { "Content-Type": "application/json" }, body: `{"doc":${docJson}}` });
    if (!res.ok) return null;
    return workLivesOf(await res.json());
  } catch {
    return null;
  }
}

/** the works in drawing order: parents first, each followed by its sub-works
 *  (depth for the indent); a work met twice (two parents) is drawn once */
export function bandOrder(w: WorkLives): Array<{ life: WorkLife; depth: number }> {
  const byId = new Map(w.works.map((x) => [x.work, x]));
  const isChild = new Set(w.works.flatMap((x) => x.children));
  const out: Array<{ life: WorkLife; depth: number }> = [];
  const seen = new Set<string>();
  const walk = (x: WorkLife, depth: number): void => {
    if (seen.has(x.work)) return;
    seen.add(x.work);
    out.push({ life: x, depth });
    for (const c of x.children) { const cw = byId.get(c); if (cw) walk(cw, depth + 1); }
  };
  for (const x of w.works) if (!isChild.has(x.work)) walk(x, 0);
  for (const x of w.works) walk(x, 0);
  return out;
}

export interface BandActions {
  t: (key: string, vars?: Record<string, string | number>) => string;
  select(ids: string[]): void;
  /** the colour of an epoch's lane (the Matrix's) */
  laneColour(id: string): string | null;
  selected?: ReadonlySet<string>;
}

function el(tag: string, cls?: string, text?: string): HTMLElement {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

const COL = 170, GAP = 14, LABEL = 132, MIN_ROW = 96, HEAD = 26, CHIP = 20;

/** The bands, drawn into `host` (emptied). */
export function renderWorkBands(host: HTMLElement, w: WorkLives, a: BandActions): HTMLElement {
  host.textContent = "";
  if (!WORKS_ON) return host;   // MICRO-PT119 · the works' texts are the lab's
  host.classList.add("wb-host");
  const order = bandOrder(w);
  host.dataset.workBands = String(order.length);
  if (!w.lanes.length || !order.length) {
    host.appendChild(el("div", "wb-empty", a.t(order.length ? "pt92.bandsNoLanes" : "facet.miss.work")));
    return host;
  }
  const laneIx = new Map(w.lanes.map((l, i) => [l.id, i]));
  // a lane is as tall as the most members one band keeps in it
  const rows = w.lanes.map((l) => {
    let most = 0;
    for (const { life } of order) most = Math.max(most, life.members.filter((m) => homeIn(life, m.lane, laneIx) === l.id).length);
    return Math.max(MIN_ROW, HEAD + 16 + most * (CHIP + 4));
  });
  const top: number[] = [];
  rows.reduce((y, h, i) => { top[i] = y; return y + h; }, 0);
  const H = rows.reduce((s, h) => s + h, 0);
  const W = LABEL + order.length * (COL + GAP) + GAP;
  const board = el("div", "wb-board");
  board.style.width = `${W}px`;
  board.style.height = `${H}px`;
  // the lanes
  w.lanes.forEach((l, i) => {
    const lane = el("div", "wb-lane");
    lane.dataset.wbLane = l.id;
    lane.style.top = `${top[i]}px`;
    lane.style.height = `${rows[i]}px`;
    const c = a.laneColour(l.id);
    if (c) lane.style.setProperty("--wb-lane", c);
    const lab = el("div", "wb-lane-label");
    lab.appendChild(el("b", "", l.name));
    if (l.start !== null || l.end !== null) lab.appendChild(el("span", "", `${l.start ?? "…"} — ${l.end ?? "…"}`));
    lane.appendChild(lab);
    board.appendChild(lane);
  });
  // the bands
  order.forEach(({ life, depth }, k) => {
    const ix = life.lanes.map((id) => laneIx.get(id)).filter((x): x is number => x !== undefined);
    const x = LABEL + GAP + k * (COL + GAP);
    const band = el("div", `wb-band${life.crowned ? " wb-crowned" : ""}${life.from === "proposed" ? " wb-proposed" : ""}${!ix.length ? " wb-undated" : ""}${a.selected?.has(life.work) ? " wb-on" : ""}`);
    // MICRO-PT96 · the same border as the Matrix's frames: the evidence's colour,
    // the life's line, the crown's outer gold line (the visual rules, work-style.ts)
    const border = workBorder(life);
    band.style.setProperty("--wb-ink", border.colour);
    band.style.setProperty("--wb-line", ix.length ? border.css : "dotted");
    band.style.setProperty("--wb-gold", CROWN_GOLD);
    band.style.setProperty("--wb-gold-gap", `${CROWN_GAP_PX}px`);
    band.style.setProperty("--wb-gold-w", `${CROWN_WIDTH_PX}px`);
    band.dataset.wbBand = life.work;
    band.dataset.wbLanes = life.lanes.join(" ");
    band.dataset.wbFrom = life.from ?? "";
    const i0 = ix.length ? Math.min(...ix) : w.lanes.length - 1;
    const i1 = ix.length ? Math.max(...ix) : w.lanes.length - 1;
    band.style.left = `${x + depth * 8}px`;
    band.style.width = `${COL - depth * 8}px`;
    band.style.top = `${top[i0] + 4}px`;
    band.style.height = `${top[i1] + rows[i1] - top[i0] - 8}px`;
    const head = el("button", "wb-band-head") as HTMLButtonElement;
    head.type = "button";
    head.dataset.wbSelect = life.work;
    head.textContent = `${life.crowned ? "♛ " : ""}${life.name}`;
    const span = life.lanes.map((id) => w.lanes[laneIx.get(id) ?? -1]?.name).filter(Boolean);
    head.title = [
      life.name,
      ix.length ? a.t(life.from === "proposed" ? "pt92.bandProposed" : "pt92.bandDeclared", { from: String(span[span.length - 1] ?? ""), to: String(span[0] ?? "") })
                : a.t("pt92.lifeNone"),
      a.t("pt92.bandMembers", { n: life.members.length }),
      life.crowned ? a.t("pt92.bandCrowned") : "",
    ].filter(Boolean).join("\n");
    head.addEventListener("click", (e) => { e.stopPropagation(); a.select([life.work]); });
    band.appendChild(head);
    const count = el("button", "wb-band-count", String(life.members.length)) as HTMLButtonElement;
    count.type = "button";
    count.title = a.t("pt92.bandSelectMembers");
    count.dataset.wbMembers = life.work;
    count.addEventListener("click", (e) => { e.stopPropagation(); if (life.members.length) a.select(life.members.map((m) => m.id)); });
    band.appendChild(count);
    // the members, in their home lane inside the band
    const perLane = new Map<string, number>();
    for (const m of life.members) {
      const home = homeIn(life, m.lane, laneIx) ?? w.lanes[i1].id;
      const li = laneIx.get(home) ?? i1;
      const n = perLane.get(home) ?? 0;
      perLane.set(home, n + 1);
      const chip = el("button", `wb-member${home !== m.lane ? " wb-outside" : ""}${a.selected?.has(m.id) ? " wb-on" : ""}`, m.name) as HTMLButtonElement;
      chip.type = "button";
      chip.dataset.wbMember = m.id;
      chip.dataset.wbHome = m.lane ?? "";
      chip.style.top = `${top[li] - top[i0] + (li === i0 ? HEAD + 4 : 10) + n * (CHIP + 4)}px`;
      if (home !== m.lane) chip.title = a.t("pt92.memberOutside", { lane: String(w.lanes[laneIx.get(m.lane ?? "") ?? -1]?.name ?? "—") });
      chip.addEventListener("click", (e) => { e.stopPropagation(); a.select([m.id]); });
      band.appendChild(chip);
    }
    board.appendChild(band);
  });
  host.appendChild(board);
  return host;
}

/** the lane of a member inside the band: its home when the band lives
 *  there, else null (the caller puts it at the band's edge) */
function homeIn(life: WorkLife, lane: string | null, laneIx: Map<string, number>): string | null {
  if (lane && life.lanes.includes(lane)) return lane;
  if (!lane || !life.lanes.length) return null;
  // the nearest lane of the band
  const want = laneIx.get(lane);
  if (want === undefined) return null;
  let best: string | null = null, d = Infinity;
  for (const id of life.lanes) { const i = laneIx.get(id); if (i !== undefined && Math.abs(i - want) < d) { d = Math.abs(i - want); best = id; } }
  return best;
}
