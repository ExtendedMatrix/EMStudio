// MICRO-PT2 (E.D. 4 Dec 2026) · the pattern's symbol, read from s3Dgraphy's
// visual rules (`node_styles.FunctionalUnitNodeGroup`, em_visual_rules 1.6.51).
// A module of its own (not palette.ts) so the checks that stub the palette
// still read the rules: the drawing of a pattern is the TYPE's, one place.
import rules from "./assets/em_visual_rules.json";
/** MICRO-PT2 (E.D. 4 Dec 2026) · the pattern's symbol as the visual rules say it
 *  (`node_styles.FunctionalUnitNodeGroup`, em_visual_rules 1.6.51): the views
 *  that draw a pattern (the Functional Matrix / tab «Pattern», the Landscape
 *  Matrix's bubbles, the Cube) read it here and nowhere else — the graphic is
 *  the TYPE's, the same in 2D and in 3D. The fallbacks are the values PT1 drew
 *  with before the entry existed (an older rules file still draws the same). */
export interface PatternRules {
  radius: { base: number; perSqrtMember: number; min: number; max: number };
  closedFillOpacity: number;
  subFillOpacity: number;
  subMaxPerRing: number;
  subMaxDepth: number;
  openWidth: number;
  borderWidth: number;
  /** the border colour of a degree of evidence (`evidence_modifiers`) */
  evidence: Record<string, { color: string | null; from: string | null; style: string | null }>;
  symbolGrey: string;
  /** keyed on data.pattern_role (an OPEN vocabulary): a role not listed = exemplar */
  roles: Record<string, { line: "single" | "double"; gap: number; width: number; style: string | null }>;
  unknownLabel: string;
  sharedMin: number;
  /** MICRO-PT22 (1.6.64, `shared_member.mark`) · the sign on an instance of a
   *  unit in more patterns: `none` (no sign: it is instanced in each, selecting
   *  one lights them all) or `count` (PT2–PT21: the number of its patterns) */
  sharedMark: "none" | "count";
  /** MICRO-PT20 (1.6.62, `pattern.relations`) · how a view of patterns lays out
   *  their bonds: an order drawn down (from the more recent to the older) or up,
   *  the kinds NOT drawn in the view, a nested pattern once */
  relations: { orderDown: boolean; hidden: string[]; nestedOnce: boolean; timeVertical: boolean };
}
let patternCache: PatternRules | null = null;
export function patternRules(): PatternRules {
  if (patternCache) return patternCache;
  type Raw = { style?: { border_width?: number; border_color?: string };
    pattern?: { radius?: { base?: number; per_sqrt_member?: number; min?: number; max?: number };
      closed?: { fill_opacity?: number }; open?: { border_width?: number };
      sub_patterns?: { fill_opacity?: number; max_per_ring?: number; max_depth?: number };
      relations?: { time_axis?: string; order?: { direction?: string }; nested?: string; hidden?: unknown } };
    evidence_modifiers?: Record<string, { border_from?: string; border_color?: string; border_style?: string }>;
    role_modifiers?: Record<string, { border_line?: string; inner_gap?: number; inner_width?: number; inner_style?: string }>;
    content_modifiers?: { unknown?: { label_inside?: string } };
    shared_member?: { min_patterns?: number; mark?: string } };
  const raw = (((rules as unknown as { node_styles?: Record<string, Raw> }).node_styles ?? {}).FunctionalUnitNodeGroup ?? {}) as Raw;
  const num = (v: unknown, d: number): number => (typeof v === "number" && Number.isFinite(v) ? v : d);
  const r = raw.pattern?.radius ?? {};
  const evidence: PatternRules["evidence"] = {};
  const em = raw.evidence_modifiers ?? { stratigraphic: { border_from: "US" }, documentary: { border_from: "USD" },
    reconstructive: { border_from: "USVs" }, symbol: { border_color: "#8C8C8C", border_style: "dotted" } };
  for (const [k, v] of Object.entries(em)) {
    if (k.startsWith("_") || !v || typeof v !== "object") continue;
    evidence[k] = { color: v.border_color ?? null, from: v.border_from ?? null, style: v.border_style ?? null };
  }
  const roles: PatternRules["roles"] = {};
  const rm = raw.role_modifiers ?? { exemplar: { border_line: "single" }, type: { border_line: "double", inner_gap: 3.5, inner_width: 1.2 } };
  for (const [k, v] of Object.entries(rm)) {
    if (k.startsWith("_") || !v || typeof v !== "object") continue;
    roles[k] = { line: v.border_line === "double" ? "double" : "single", gap: num(v.inner_gap, 3.5), width: num(v.inner_width, 1.2),
      // MICRO-PT3 (1.6.52) · the inner line: type solid, variety dashed, variant dotted
      style: typeof v.inner_style === "string" ? v.inner_style : null };
  }
  patternCache = {
    radius: { base: num(r.base, 12), perSqrtMember: num(r.per_sqrt_member, 2.4), min: num(r.min, 14), max: num(r.max, 36) },
    closedFillOpacity: num(raw.pattern?.closed?.fill_opacity, 0.12),
    subFillOpacity: num(raw.pattern?.sub_patterns?.fill_opacity, 0.14),
    subMaxPerRing: num(raw.pattern?.sub_patterns?.max_per_ring, 8),
    subMaxDepth: num(raw.pattern?.sub_patterns?.max_depth, 2),
    openWidth: num(raw.pattern?.open?.border_width, 1.6),
    borderWidth: num(raw.style?.border_width, 1.8),
    evidence,
    // lower case, as the grey has always been written in the drawings (checks and CSS read it so)
    symbolGrey: (evidence.symbol?.color ?? "#8c8c8c").toLowerCase(),
    roles,
    unknownLabel: raw.content_modifiers?.unknown?.label_inside ?? "?",
    sharedMin: num(raw.shared_member?.min_patterns, 2),
    // MICRO-PT22 · only an explicit «count» draws the number (1.6.64 says none)
    sharedMark: raw.shared_member?.mark === "count" ? "count" : "none",
    // MICRO-PT20 · the fallbacks are 1.6.62's own values (an older rules file draws as PT20)
    relations: {
      timeVertical: (raw.pattern?.relations?.time_axis ?? "vertical") === "vertical",
      orderDown: (raw.pattern?.relations?.order?.direction ?? "down") !== "up",
      nestedOnce: (raw.pattern?.relations?.nested ?? "once") === "once",
      hidden: Array.isArray(raw.pattern?.relations?.hidden) ? (raw.pattern!.relations!.hidden as unknown[]).filter((x): x is string => typeof x === "string") : ["same_time"],
    },
  };
  return patternCache;
}

/** MICRO-PT2 · how a pattern of role `role` is bordered (an open vocabulary:
 *  a role the rules do not list is drawn as an exemplar). */
export function patternRole(role: string | null | undefined): { line: "single" | "double"; gap: number; width: number; style: string | null } {
  const roles = patternRules().roles;
  return (role && roles[role]) || roles.exemplar || { line: "single", gap: 3.5, width: 1.2, style: null };
}

/** MICRO-PT3 · the SVG dash of a role's inner line (`inner_style`), or `fallback`
 *  (the outer line's own dash) when the role draws it solid or says nothing */
export function roleInnerDash(role: string | null | undefined, fallback: string): string {
  const st = patternRole(role).style;
  return st === "dashed" ? ' stroke-dasharray="4 2.5"' : st === "dotted" ? ' stroke-dasharray="1.2 2"' : fallback;
}
