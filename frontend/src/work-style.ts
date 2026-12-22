/**
 * MICRO-PT96 (E.D., 22 Dec 2026, B1 + B2 of the sketch «la cornice chiusa
 * diventa un nodo») · THE BORDER OF A WORK, from the visual rules (1.6.75):
 * the COLOUR is its evidence (`node_styles.FunctionalUnitNodeGroup.
 * evidence_modifiers`, keyed on the evidence s3Dgraphy gives through
 * `/work-lives`), the LINE its life (`render_modes.work_life`: declared full,
 * proposed dashed, missing dotted), the crown a SECOND outer line
 * (`render_modes.work_crown.frame`). Read by the Matrix's frames and closed
 * works (work-frames.ts, work-closed.ts) and by the Work facet's bands.
 * Nothing is decided here: every number is the rules'.
 */
import rules from "./assets/em_visual_rules.json";

interface Mod { border_from?: string; border_color?: string; border_style?: string }
interface LifeRule { line_style?: string; dash_px?: number[] }
const R = rules as unknown as {
  node_styles?: Record<string, { style?: { border_color?: string; border_width?: number; shape?: string; fill_color?: string };
                                 evidence_modifiers?: Record<string, Mod> }>;
  render_modes?: {
    work_crown?: { frame?: { colour?: string; gap_px?: number; width_px?: number } };
    work_life?: { width_px?: number; declared?: LifeRule; proposed?: LifeRule; missing?: LifeRule; symbol_line_ignored?: boolean };
    work_closed?: { min_width_px?: number; height_px?: number;
                    in_between?: { colour?: string; dash_px?: number[] };
                    life_line?: { width_px?: number }; relations?: { count_label?: string } };
  };
};
const WORK = R.node_styles?.FunctionalUnitNodeGroup;
const MODS = WORK?.evidence_modifiers ?? {};
const LIFE = R.render_modes?.work_life ?? {};
const CROWN = R.render_modes?.work_crown?.frame ?? {};
const CLOSED = R.render_modes?.work_closed ?? {};

/** the grey of a work with no evidence (the symbol's, else the style's) */
export const WORK_GREY = MODS.symbol?.border_color ?? WORK?.style?.border_color ?? "#8C8C8C";
/** the gold of the crown, the outer line (`render_modes.work_crown.frame.colour`) */
export const CROWN_GOLD = CROWN.colour ?? "#c9a227";
export const CROWN_GAP_PX = CROWN.gap_px ?? 3;
export const CROWN_WIDTH_PX = CROWN.width_px ?? 2.4;
/** the border's width (`work_life.width_px`, else the work's style) */
export const WORK_LINE_PX = LIFE.width_px ?? WORK?.style?.border_width ?? 1.8;
/** a closed work's box at 1:1 (`work_closed`) */
export const CLOSED_MIN_W = CLOSED.min_width_px ?? 150;
export const CLOSED_H = CLOSED.height_px ?? 44;
/** the stroke of a unit in between (`work_closed.in_between`) */
export const BETWEEN_COLOUR = CLOSED.in_between?.colour ?? "#b56a00";
export const BETWEEN_DASH = CLOSED.in_between?.dash_px ?? [5, 4];
export const LIFE_LINE_PX = CLOSED.life_line?.width_px ?? 8;
/** «×N»: the count of a line (`work_closed.relations.count_label`) */
export const COUNT_LABEL = CLOSED.relations?.count_label ?? "×N";

/** the colour of an evidence degree (stratigraphic → US's border, …; none → grey) */
export function evidenceColour(evidence: string | null | undefined): string {
  const m = evidence ? MODS[evidence] : undefined;
  if (!m) return WORK_GREY;
  if (m.border_from) return R.node_styles?.[m.border_from]?.style?.border_color ?? WORK_GREY;
  return m.border_color ?? WORK_GREY;
}

export type LifeKind = "declared" | "proposed" | "missing";
export function lifeKind(from: string | null | undefined): LifeKind {
  return from === "declared" ? "declared" : from === "proposed" ? "proposed" : "missing";
}
/** the dash of a life at 1:1 (px): [] full */
export function lifeDash(from: string | null | undefined): number[] {
  const k = lifeKind(from);
  const d = LIFE[k]?.dash_px;
  if (Array.isArray(d)) return d;
  return k === "declared" ? [] : k === "proposed" ? [6, 4] : [1.5, 3];
}
/** the CSS border-style of a life (the Work facet's bands) */
export function lifeCss(from: string | null | undefined): "solid" | "dashed" | "dotted" {
  const s = LIFE[lifeKind(from)]?.line_style;
  return s === "dashed" || s === "dotted" ? s : "solid";
}

export interface WorkBorder { colour: string; dash: number[]; css: "solid" | "dashed" | "dotted"; crowned: boolean }
/** the border of a work: evidence colour, life line, the crown */
export function workBorder(w: { evidence?: string | null; from?: string | null; crowned?: boolean }): WorkBorder {
  return { colour: evidenceColour(w.evidence), dash: lifeDash(w.from), css: lifeCss(w.from), crowned: !!w.crowned };
}
