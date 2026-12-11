/**
 * MICRO-PT35 p.3 (E.D., 11 Dec 2026, PT33 d.1) · TWO WORKS THAT ARE THE SAME.
 *
 * EMBARGO (MICRO-SEG30): reached only with the Functional Matrix on (`FM_ON`,
 * lab); its words are main.ts's (the `LAB_TEXTS` blocks of i18n.ts).
 *
 * In TempluMare_v14 each of the six rooms exists twice — the series of 23 Nov
 * nested in TempluMare, the copy of 7 Dec left outside —: same name, same
 * scale, same members. Nothing tells which one is meant, so nothing is deleted:
 * the Review says it, one row per work, with where each comes from (its
 * creation date, `data.created_at`, and the work it lies in), a click on the
 * row selects it.
 *
 * THE RULE: two works (`FunctionalUnitNodeGroup`) are twins when they have
 *   · the same name (trimmed, case apart),
 *   · the same declared scale (`data.scale`, none = none),
 *   · the same stratigraphic MEMBERS (`is_in_functional_unit` into the work,
 *     the units only — a nested work is not compared: the 23 Nov «Lintel»
 *     holds «Courtyard» too, its copy does not, and they are the same lintel).
 * A pure reading of the document: nothing is written.
 *
 * MICRO-PT40 (E.D., 11 Dec 2026) · the rule now lives in s3Dgraphy
 * (`functional_units.twins`, the `twins` entry of `coherence`, read by the
 * bridge with the other checks of the works): `twinsFromCoherence` turns its
 * answer into these groups. `workTwins` stays as the RESERVE, used — and said
 * so in the row — only when the bridge did not answer or is older than PT40.
 */
import type { EmDocument } from "./types";

export interface WorkTwin {
  id: string;
  name: string;
  scale: string | null;
  members: number;
  /** `data.created_at` (ISO), null when the work does not say it */
  created: string | null;
  /** the works it lies in (`is_in_functional_unit` out of it) */
  parents: string[];
}

/** The groups of twin works (each of two or more), the oldest first in each. */
export function workTwins(doc: EmDocument, isUnit: (nodeType: string | undefined) => boolean): WorkTwin[][] {
  const removed = (x: { data?: unknown; attributes?: unknown }) =>
    !!(x.data as Record<string, unknown> | undefined)?.removed || !!(x.attributes as Record<string, unknown> | undefined)?.removed;
  const nodes = doc.graph.nodes.filter((n) => !removed(n));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const works = nodes.filter((n) => n.node_type === "FunctionalUnitNodeGroup");
  if (works.length < 2) return [];
  const members = new Map<string, Set<string>>();
  const parents = new Map<string, string[]>();
  for (const e of doc.graph.edges) {
    if (e.edge_type !== "is_in_functional_unit" || removed(e as { data?: unknown; attributes?: unknown })) continue;
    const s = byId.get(e.source), t = byId.get(e.target);
    if (!s || t?.node_type !== "FunctionalUnitNodeGroup") continue;
    if (s.node_type === "FunctionalUnitNodeGroup") { const l = parents.get(s.id); if (l) l.push(t.id); else parents.set(s.id, [t.id]); continue; }
    if (!isUnit(s.node_type)) continue;
    const m = members.get(t.id); if (m) m.add(s.id); else members.set(t.id, new Set([s.id]));
  }
  const groups = new Map<string, WorkTwin[]>();
  for (const w of works) {
    const d = (w.data ?? {}) as Record<string, unknown>;
    const name = String(w.name ?? "").trim();
    if (!name) continue;
    const scale = typeof d.scale === "string" && d.scale ? d.scale : null;
    const ms = [...(members.get(w.id) ?? [])].sort();
    const key = `${name.toLocaleLowerCase()}\u0000${scale ?? ""}\u0000${ms.join(",")}`;
    const tw: WorkTwin = { id: w.id, name, scale, members: ms.length,
      created: typeof d.created_at === "string" && d.created_at ? d.created_at : null, parents: parents.get(w.id) ?? [] };
    const l = groups.get(key); if (l) l.push(tw); else groups.set(key, [tw]);
  }
  const old = (x: WorkTwin) => x.created ?? "￿";
  return [...groups.values()].filter((g) => g.length > 1)
    .map((g) => g.sort((a, b) => old(a).localeCompare(old(b)) || a.id.localeCompare(b.id)))
    .sort((a, b) => a[0].name.localeCompare(b[0].name, undefined, { numeric: true }));
}

/** MICRO-PT40 · the bridge's `coherence.twins` (s3Dgraphy) as the groups above:
 *  the same shape, the oldest first as s3Dgraphy sorts them. */
export function twinsFromCoherence(groups: ReadonlyArray<{
  name: string; scale: string | null; members: string[];
  units: ReadonlyArray<{ id: string; name: string; created_at: string | null; parents: string[] }>;
}>): WorkTwin[][] {
  return groups.filter((g) => g.units.length > 1).map((g) => g.units.map((u) => ({
    id: u.id, name: u.name || g.name, scale: g.scale ?? null, members: g.members.length,
    created: u.created_at ?? null, parents: [...(u.parents ?? [])],
  })));
}
