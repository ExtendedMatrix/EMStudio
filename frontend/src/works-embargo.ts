/**
 * MICRO-PT106 (E.D., 23 Dec 2026, 09:09 and 11:35: «sì a tutte e 4 le
 * domande») · THE WORKS UNDER EMBARGO AGAIN, IN THE COMMUNITY BUILD TOO.
 *
 * MICRO-PT88 (20 Dec) had made the facet Work public; the works are under
 * embargo and the manual does not speak of them yet, so the community build
 * no longer OFFERS them: no chip «Work» in «Look as», no works' frames in the
 * Matrix, no «crown a work», no membership of a work in the menus of the
 * edges. The lab keeps everything, behind the switch that already exists
 * (`functional-matrix`, features.ts).
 *
 * A graph that ALREADY holds works opens, saves and exports in the community
 * without losing anything: nothing here touches the document, it only decides
 * what a menu proposes. Its works are drawn with the glyph of the visual rules
 * and read under a neutral name (`pt106.typeLabel.…` in i18n.ts, rules.ts).
 *
 * Which types and edges are «the works» is READ from the visual rules (the
 * node styles that declare a `pattern.canvas_box`, and its `members_edge`), as
 * work-facet.ts does: no type is named here.
 *
 * The same rule for the type of end «transformed» (Inspector ▸ End in… ▸
 * Type of end): a function of the register (`end-transformed`, with its
 * sentinel), offered only with it on; a BR that already has it keeps it and
 * shows it.
 */
import { LAB, featureOn } from "./features";
import rules from "./assets/em_visual_rules.json";

/** the works are offered (the lab with `functional-matrix` on); false in the community */
export const WORKS_ON: boolean = LAB && featureOn("functional-matrix");

interface RawStyle { pattern?: { canvas_box?: { members_edge?: string } } }
const STYLES = ((rules as unknown as { node_styles?: Record<string, RawStyle> }).node_styles ?? {});

/** the node types that are works (the styles drawn as a pattern) */
export const WORK_TYPES: readonly string[] = Object.keys(STYLES).filter((k) => !!STYLES[k]?.pattern?.canvas_box?.members_edge);
/** the edges that put something in a work (their `members_edge`) */
export const WORK_EDGES: readonly string[] = [...new Set(WORK_TYPES.map((k) => String(STYLES[k]!.pattern!.canvas_box!.members_edge)))];

/** may a menu of this build offer the edge? */
export function edgeOffered(edgeType: string): boolean {
  return WORKS_ON || !WORK_EDGES.includes(edgeType);
}
/** the edges of a list a menu of this build may offer (the list itself when all are) */
export function offeredEdges(types: string[]): string[] {
  return WORKS_ON ? types : types.filter((e) => !WORK_EDGES.includes(e));
}
/** may a menu of this build offer the node type? */
export function typeOffered(nodeType: string | undefined): boolean {
  return WORKS_ON || !nodeType || !WORK_TYPES.includes(nodeType);
}

/** the types of end under embargo, and the function of the register that offers them */
export const END_REASONS_EMBARGO: Readonly<Record<string, string>> = { transformed: "end-transformed" };

/** The types of end a menu offers, in the datamodel's order: every one, but
 *  one under embargo only with its function on — or when it is the one the
 *  unit already has (kept, shown, never taken away). */
export function endReasonsOffered(all: readonly string[], current?: string | null): string[] {
  return all.filter((r) => !END_REASONS_EMBARGO[r] || r === current || featureOn(END_REASONS_EMBARGO[r]));
}
