/**
 * MICRO-PT96 (E.D., 22 Dec 2026: «la cornice chiusa diventa un nodo e la
 * Matrix si ricompatta») · WHAT A CLOSED WORK IS, in the Matrix facet.
 *
 * PT93 closed a frame by hiding its units and leaving the hole. Now a closed
 * work is ONE node; the lanes close up (the layout is em-core's, `collapse`,
 * the current arrangement its sketch: no second engine here). This module is
 * pure: from the works' lives (s3Dgraphy through `/work-lives`), the works the
 * person closed and the graph, it says
 *
 * - which closed works are DRAWN (a work inside a closed one is not: «nested:
 *   once», each work drawn in its innermost container);
 * - what each one takes away: its units and those of its sub-works, their
 *   PARTS (`is_part_of` towards a member) and their PARADATA (the paradata
 *   groups of what leaves and what only they hold — a document shared with a
 *   unit outside keeps that unit's instance: «un nodo usato in più contesti si
 *   istanzia»), the continuity nodes left without their unit;
 * - a unit in two works (`shared_member`): an instance in each; closing one
 *   takes only its instance — the unit stays drawn while one of its works is
 *   open (its frame), and every closed work counts it;
 * - its LINES: one per unit outside (or other closed work) and per direction
 *   and kind of relation, with the real relations and the member each belongs
 *   to («come se lo si leggesse da solo»); a physical relation (abuts…) keeps
 *   its kind, distinct from «is after»;
 * - the units IN BETWEEN: outside, after some members and before others;
 * - «Chiudi tutti» / «Apri tutti» one level at a time.
 *
 * Nothing here is written in a document.
 */
import type { WorkLife, WorkLives } from "./work-bands";
import { WORKS_ON } from "./works-embargo";

export interface EdgeLike { id?: string; source: string; target: string; edge_type: string }
export interface NodeLike { id: string; node_type: string; name?: string | null }
export interface GraphLike { nodes: readonly NodeLike[]; edges: readonly EdgeLike[] }
export interface ClosedOpts {
  /** a stratigraphic unit (the Matrix's boxes that relations join) */
  isUnit(type: string): boolean;
  /** a continuity node (BR): it leaves with its unit */
  isContinuity?(type: string): boolean;
  /** the nodes the window draws (a filter may hide some): lines only to those */
  drawn?: ReadonlySet<string> | null;
}

export interface ClosedRelation { edge: EdgeLike; member: string }
export interface ClosedLine {
  key: string;
  work: string;
  /** the node at the other end as drawn: a unit, or another closed work */
  other: string;
  /** the real unit at the other end (when `other` is a closed work, its member) */
  otherUnits: string[];
  /** in: from `other` to the work (other is after); out: from the work to `other` */
  dir: "in" | "out";
  type: string;
  relations: ClosedRelation[];
  /** a line between two closed works: drawn once (by the other) */
  mirror: boolean;
}
export interface ClosedBetween { unit: string; after: number; before: number }
export interface ClosedWork {
  work: string;
  name: string;
  crowned: boolean;
  from: WorkLife["from"];
  evidence: string | null;
  /** the lane it stands in (its birth), null when not a lane of the answer */
  epoch: string | null;
  /** the lanes of its life, newest first */
  lanes: string[];
  /** its life is still open (no end): the life line reaches the top, no rhombus */
  alive: boolean;
  units: string[];
  parts: string[];
  /** what leaves the drawing with it (units, parts, paradata) */
  takes: string[];
  lines: ClosedLine[];
  between: ClosedBetween[];
}
export interface ClosedPlan {
  works: ClosedWork[];
  /** every node that leaves the drawing → the closed work that took it */
  owner: Map<string, string>;
  /** members of a closed work that stay drawn (a work of theirs is open) */
  keep: Set<string>;
}

/** relations among units that are not a relation for a closed work's lines */
const NOT_RELATION = new Set(["is_part_of", "is_in_functional_unit", "has_first_epoch", "survive_in_epoch",
  "is_in_activity", "is_in_paradata_nodegroup", "has_paradata_nodegroup", "is_in_location", "is_in_timebranch"]);

/** each work's container as drawn: the INNERMOST of its containers (the
 *  deepest; ties: the first met) — «nested: once» */
export function drawParent(w: WorkLives): Map<string, string> {
  const ups = new Map<string, string[]>();
  for (const x of w.works) for (const c of x.children) if (c !== x.work) (ups.get(c) ?? ups.set(c, []).get(c)!).push(x.work);
  const depth = new Map<string, number>();
  const depthOf = (id: string, seen: Set<string> = new Set()): number => {
    const k = depth.get(id);
    if (k !== undefined) return k;
    if (seen.has(id)) return 0;
    seen.add(id);
    const d = Math.max(-1, ...(ups.get(id) ?? []).map((p) => depthOf(p, seen))) + 1;
    depth.set(id, d);
    return d;
  };
  const out = new Map<string, string>();
  for (const [c, ps] of ups) {
    let best = ps[0], bd = -1;
    for (const p of ps) { const d = depthOf(p); if (d > bd) { bd = d; best = p; } }
    if (best) out.set(c, best);
  }
  return out;
}

/** the chain of a work up to its root (itself first), as drawn */
function chainUp(id: string, parent: ReadonlyMap<string, string>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (let cur: string | undefined = id; cur && !seen.has(cur) && out.length < 32; cur = parent.get(cur)) { seen.add(cur); out.push(cur); }
  return out;
}

/** the closed works that are DRAWN: closed, and no container of theirs closed */
export function shownClosed(w: WorkLives, closed: ReadonlySet<string>): string[] {
  const parent = drawParent(w);
  return w.works.map((x) => x.work).filter((id) => closed.has(id) && chainUp(id, parent).slice(1).every((p) => !closed.has(p)));
}

/** «Chiudi tutti», one level at a time: the open works drawn whose sub-works
 *  (as drawn) are all closed — the innermost first; the second press closes
 *  their parents */
export function closeLevel(w: WorkLives, closed: ReadonlySet<string>): Set<string> {
  const parent = drawParent(w);
  const kids = new Map<string, string[]>();
  for (const [c, p] of parent) (kids.get(p) ?? kids.set(p, []).get(p)!).push(c);
  const covered = (id: string): boolean => chainUp(id, parent).slice(1).some((p) => closed.has(p));
  const next = new Set(closed);
  for (const x of w.works) {
    if (closed.has(x.work) || covered(x.work)) continue;
    if ((kids.get(x.work) ?? []).every((c) => closed.has(c))) next.add(x.work);
  }
  return next;
}

/** «Apri tutti», the reverse: the closed works drawn open (the outermost first) */
export function openLevel(w: WorkLives, closed: ReadonlySet<string>): Set<string> {
  const shown = new Set(shownClosed(w, closed));
  return new Set([...closed].filter((id) => !shown.has(id)));
}

/** every unit of a work and of its sub-works (all containment, not only as drawn) */
export function unitsOf(w: WorkLives, id: string): string[] {
  const byId = new Map(w.works.map((x) => [x.work, x]));
  const out: string[] = [];
  const seenU = new Set<string>();
  const seenW = new Set<string>();
  const walk = (wid: string): void => {
    if (seenW.has(wid)) return;
    seenW.add(wid);
    const x = byId.get(wid);
    if (!x) return;
    for (const m of x.members) if (!seenU.has(m.id)) { seenU.add(m.id); out.push(m.id); }
    for (const c of x.children) walk(c);
  };
  walk(id);
  return out;
}

/** The plan of the closed works of a window. */
export function closedPlan(w: WorkLives | null | undefined, closed: ReadonlySet<string>, g: GraphLike, o: ClosedOpts): ClosedPlan {
  const plan: ClosedPlan = { works: [], owner: new Map(), keep: new Set() };
  if (!w || !closed.size) return plan;
  const parent = drawParent(w);
  const shown = shownClosed(w, closed);
  if (!shown.length) return plan;
  const byId = new Map(w.works.map((x) => [x.work, x]));
  /** the newest lane of the answer (lanes come newest first): the present */
  const newest = w.lanes[0]?.id ?? null;
  const typeOf = new Map(g.nodes.map((n) => [n.id, n.node_type]));
  // the works that list a unit directly
  const direct = new Map<string, string[]>();
  for (const x of w.works) for (const m of x.members) (direct.get(m.id) ?? direct.set(m.id, []).get(m.id)!).push(x.work);
  // a unit stays drawn while one of its works is open along its whole chain
  const kept = (u: string): boolean => (direct.get(u) ?? []).some((d) => chainUp(d, parent).every((p) => !closed.has(p)));
  // the graph's adjacency, once
  const partsInto = new Map<string, string[]>();
  const pdOf = new Map<string, string[]>();      // unit → its paradata groups
  const pdMembers = new Map<string, string[]>(); // group → its members
  const groupsOfMember = new Map<string, string[]>();
  const nbrs = new Map<string, string[]>();
  for (const e of g.edges) {
    if (e.edge_type === "is_part_of") (partsInto.get(e.target) ?? partsInto.set(e.target, []).get(e.target)!).push(e.source);
    else if (e.edge_type === "has_paradata_nodegroup") (pdOf.get(e.source) ?? pdOf.set(e.source, []).get(e.source)!).push(e.target);
    else if (e.edge_type === "is_in_paradata_nodegroup") {
      (pdMembers.get(e.target) ?? pdMembers.set(e.target, []).get(e.target)!).push(e.source);
      (groupsOfMember.get(e.source) ?? groupsOfMember.set(e.source, []).get(e.source)!).push(e.target);
    }
    (nbrs.get(e.source) ?? nbrs.set(e.source, []).get(e.source)!).push(e.target);
    (nbrs.get(e.target) ?? nbrs.set(e.target, []).get(e.target)!).push(e.source);
  }
  const insideOf = new Map<string, Set<string>>();
  for (const id of [...shown].sort()) {
    const x = byId.get(id)!;
    const units = unitsOf(w, id);
    const uset = new Set(units);
    // the parts: is_part_of towards a member (or a part), not a member themselves
    const parts: string[] = [];
    const pset = new Set<string>();
    const todo = [...units];
    while (todo.length) {
      const cur = todo.pop()!;
      for (const p of partsInto.get(cur) ?? []) if (!uset.has(p) && !pset.has(p)) { pset.add(p); parts.push(p); todo.push(p); }
    }
    const takes = new Set<string>();
    for (const u of units) if (kept(u)) plan.keep.add(u); else takes.add(u);
    // a part leaves with the whole it is part of (a part of a kept unit stays)
    const partLeaves = (p: string, seen = new Set<string>()): boolean => {
      if (seen.has(p)) return false;
      seen.add(p);
      const wholes = g.edges.filter((e) => e.edge_type === "is_part_of" && e.source === p).map((e) => e.target);
      return wholes.some((t) => takes.has(t) || (pset.has(t) && partLeaves(t, seen)));
    };
    for (const p of parts) if (partLeaves(p)) takes.add(p);
    // the paradata: the groups of what leaves, and what only those groups hold
    const groups = new Set<string>();
    for (const u of [...takes]) for (const pg of pdOf.get(u) ?? []) groups.add(pg);
    for (const pg of groups) takes.add(pg);
    for (const pg of groups) for (const m of pdMembers.get(pg) ?? [])
      if ((groupsOfMember.get(m) ?? []).every((gg) => groups.has(gg)) && !o.isUnit(typeOf.get(m) ?? "")) takes.add(m);
    // a continuity node of a unit that left
    if (o.isContinuity) for (const u of [...takes]) for (const n of nbrs.get(u) ?? [])
      if (o.isContinuity(typeOf.get(n) ?? "") && (nbrs.get(n) ?? []).every((k) => takes.has(k) || typeOf.get(k) === "EpochNode")) takes.add(n);
    for (const t of takes) if (!plan.owner.has(t)) plan.owner.set(t, id);
    insideOf.set(id, new Set([...units, ...parts]));
    const lanes = x.lanes ?? [];
    const birth = (x.first ?? []).find((e) => lanes.includes(e)) ?? (lanes.length ? lanes[lanes.length - 1] : null);
    plan.works.push({
      work: id, name: x.name || id, crowned: !!x.crowned, from: x.from,
      evidence: x.evidence ?? null,
      // still living: a life with no end, or one that reaches the newest lane
      // (the present: the top of the Matrix) — the line to the top, no rhombus
      epoch: birth, lanes, alive: x.from != null && ((x.life?.[1] ?? null) === null || (!!newest && lanes.includes(newest) && lanes.length > 1)),
      units, parts, takes: [...takes], lines: [], between: [],
    });
  }
  // the lines: per closed work, as if read alone
  const repOf = (id: string): string | null => {
    const ow = plan.owner.get(id);
    if (ow) return ow;
    if (o.drawn && !o.drawn.has(id)) return null;
    return id;
  };
  for (const cw of plan.works) {
    const inside = insideOf.get(cw.work)!;
    const lines = new Map<string, ClosedLine>();
    for (const e of g.edges) {
      if (NOT_RELATION.has(e.edge_type)) continue;
      const a = inside.has(e.source), b = inside.has(e.target);
      if (a === b) continue;
      const out = a ? e.target : e.source;
      if (!o.isUnit(typeOf.get(out) ?? "") || !o.isUnit(typeOf.get(a ? e.source : e.target) ?? "")) continue;
      const rep = repOf(out);
      if (!rep || rep === cw.work) continue;
      const dir: "in" | "out" = a ? "out" : "in";
      const key = `${cw.work}|${rep}|${dir}|${e.edge_type}`;
      let l = lines.get(key);
      if (!l) {
        l = { key, work: cw.work, other: rep, otherUnits: [], dir, type: e.edge_type, relations: [],
              mirror: plan.owner.has(out) && rep < cw.work };
        lines.set(key, l);
      }
      if (!l.otherUnits.includes(out)) l.otherUnits.push(out);
      l.relations.push({ edge: e, member: a ? e.source : e.target });
    }
    cw.lines = [...lines.values()];
    // in between: a unit outside with relations both ways
    const ins = new Map<string, number>(), outs = new Map<string, number>();
    for (const l of cw.lines) {
      if (plan.owner.has(l.other)) continue;
      const m = l.dir === "in" ? ins : outs;
      m.set(l.other, (m.get(l.other) ?? 0) + l.relations.length);
    }
    cw.between = [...ins.keys()].filter((u) => outs.has(u)).sort()
      .map((u) => ({ unit: u, after: ins.get(u)!, before: outs.get(u)! }));
  }
  return plan;
}

/** the count under a closed work's name: «54 units, 24 parts» */
export function countText(cw: Pick<ClosedWork, "units" | "parts">, t: (k: string, v?: Record<string, string>) => string): string {
  if (!WORKS_ON) return String(cw.units.length);   // MICRO-PT119 · the works' texts are the lab's
  const u = t("pt96.units", { n: String(cw.units.length) });
  return cw.parts.length ? `${u}, ${t("pt96.parts", { n: String(cw.parts.length) })}` : u;
}

/** a closed work's box at 1:1 from its plate (the rules' minimum and height) */
export function closedBox(name: string, crowned: boolean, minW: number, h: number, charPx = 6.6): { w: number; h: number } {
  const text = `▸ ${crowned ? "♛ " : ""}${name}`;
  return { w: Math.max(minW, Math.round(text.length * charPx + 36)), h };
}

/** the containers of the Matrix (activity, paradata group, location, time
 *  branch) — the same list as em-core's `collapse::MEMBERSHIP` without is_part_of */
const HOLDS = new Set(["is_in_activity", "is_in_paradata_nodegroup", "is_in_location", "is_in_timebranch"]);
/** the containers all of whose members went into closed works: they go too
 *  (no empty box left behind), as em-core drops them from the compact layout */
export function emptiedContainers(edges: readonly EdgeLike[], gone: (id: string) => boolean): Set<string> {
  const out = new Set<string>();
  for (;;) {
    const holds = new Map<string, [number, number]>();
    for (const e of edges) {
      if (!HOLDS.has(e.edge_type) || gone(e.target)) continue;
      const c = holds.get(e.target) ?? [0, 0];
      c[0]++;
      if (gone(e.source) || out.has(e.source)) c[1]++;
      holds.set(e.target, c);
    }
    const more = [...holds].filter(([k, [n, g]]) => n > 0 && n === g && !out.has(k)).map(([k]) => k);
    if (!more.length) return out;
    for (const k of more) out.add(k);
  }
}
