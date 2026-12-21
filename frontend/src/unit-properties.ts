/**
 * MICRO-PT92 (E.D., 21 Dec 2026, S4: «manca misura delle properties delle US»)
 * · THE MEASURE OF THE UNITS' PROPERTIES, for the completeness of the Study.
 *
 * Computed on the boxes of the US recording sheet the study uses — the
 * definition of stratigraph-templates EMStudio already reads (`sheet.ts`,
 * vendored by `scripts/sync-schede.sh`; the study's choice in the graph-self
 * node's `data.sheet_template`, ICCD US 2021 by default). Nothing of the sheet
 * is re-read here: each unit is read by `readUnit` (the recipe walked
 * backwards, the rule StratiField follows) and its boxes are counted.
 *
 * Which boxes count — the PROPERTIES of the unit: the boxes whose verdict is
 * `property` (a PropertyNode by `has_property`: definition, description,
 * interpretation, measures…) or `vocabulary` (a term: consistency, colour,
 * state of preservation…). The relations (`edge`), the context (`node`: site,
 * area, trench…), the identity and what the definition keeps out of the graph
 * (`none`) are measured elsewhere (the Matrix, the other bars) or not at all.
 * A box `silent` or `open` for a unit is not counted; `ambiguous` counts as
 * said (the graph has it, only whose box is unclear).
 *
 * Why here and not in s3Dgraphy: s3Dgraphy has no place for the measures of
 * completeness (they are all EMStudio's, study-desk.ts) — PT92 report, [scelta].
 */
import {
  isSheetUnit, labelIn, readUnit, resolveDefinition, sheetLanguage, studySheetChoice, type CompiledDef,
} from "./sheet";
import { classOf } from "./rules";
import type { EmDocument, EmNode } from "./types";

export interface PropField {
  fid: string;
  /** the box's label in the sheet's language */
  label: string;
  /** units that say it */
  done: string[];
  /** units that could say it and do not */
  missing: string[];
}
export interface PropMeasure {
  /** the definition measured on: «iccd-us-2021 1.2.0» */
  template: string;
  units: string[];
  /** boxes said / boxes countable, over every unit */
  filled: number;
  slots: number;
  /** the units with at least one countable box empty */
  missingUnits: string[];
  /** units with every countable box said */
  completeUnits: string[];
  fields: PropField[];
}

const COUNTED = new Set(["property", "vocabulary"]);
const dataOf = (n: EmNode | undefined): Record<string, unknown> => (n?.data ?? {}) as Record<string, unknown>;

/** the definition the study uses (null when none is vendored) */
export function studyDefinition(doc: EmDocument | null | undefined): CompiledDef | null {
  const self = (doc?.graph?.nodes ?? []).find((n) => classOf(n.node_type) === "GraphNode");
  return resolveDefinition(studySheetChoice(dataOf(self))).def;
}

/** S4 · the measure (null: no definition, or no unit a sheet is drawn for) */
export function unitPropertyMeasure(doc: EmDocument | null | undefined, uiLang: string): PropMeasure | null {
  const def = studyDefinition(doc);
  if (!def || !doc?.graph) return null;
  const units = doc.graph.nodes.filter((n) => !dataOf(n).removed && isSheetUnit(n)).map((n) => n.id);
  if (!units.length) return null;
  const lang = sheetLanguage(def, uiLang);
  const counted = def.visual.fields.filter((f) => COUNTED.has(def.recipe.fields[f.id]?.verdict ?? "none"));
  const fields = new Map<string, PropField>(counted.map((f) => [f.id, { fid: f.id, label: labelIn(f.labels, lang) || f.id, done: [], missing: [] }]));
  const missingUnits: string[] = [], completeUnits: string[] = [];
  let filled = 0, slots = 0;
  const g = { nodes: doc.graph.nodes, edges: doc.graph.edges ?? [] };
  for (const u of units) {
    const r = readUnit(def, g, u, lang);
    let empty = 0;
    for (const f of fields.values()) {
      const st = r.fields.get(f.fid)?.state;
      if (st === "filled" || st === "ambiguous") { f.done.push(u); filled++; slots++; }
      else if (st === "empty") { f.missing.push(u); empty++; slots++; }
    }
    (empty ? missingUnits : completeUnits).push(u);
  }
  return {
    template: `${def.header.id} ${def.header.version}`,
    units, filled, slots, missingUnits, completeUnits,
    fields: [...fields.values()].filter((f) => f.done.length + f.missing.length > 0),
  };
}
