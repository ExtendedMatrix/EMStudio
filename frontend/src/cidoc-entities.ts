/**
 * MICRO-PT66 (E.D., 13 and 18 Dec 2026) · the CIDOC ENTITIES: a node whose
 * node_type is a compact class of the CIDOC-family registry (`crm:E55_Type`,
 * `crmarchaeo:A1_…` — s3Dgraphy's CidocEntityNode, nodes 1.6.78) has no EM type.
 *
 * What this module knows comes from two vendored files, never written here:
 * - `assets/cidoc_classes.json` — the slim index of the registry that
 *   `scripts/sync-datamodels.sh` writes from s3Dgraphy's cidoc_registry: per
 *   class its family, code, label, ontology, the first sentence of its scope
 *   note and the EM types it may be PROMOTED to;
 * - `em_visual_rules.2d_render_glyph_types.cidoc_glyphs` — the glyph of a class
 *   (`classes`) or of its family (`families`), in the order the rules declare:
 *   the class's own → its family's → `entity`. An HDT-O class (MICRO-PT75,
 *   visual rules 1.6.71: HDT-O 1.1 is a family of the registry) is drawn in the
 *   square plate of the HDT-O layer: the glyph it already has (`hdto_classes`:
 *   HC1 heritage_entity, HC2 hdt, HC9 study …) → its family's plate
 *   (`hdto_families`: `hdto:physical` for HC3 …) → `hdto:entity`.
 *
 * Pure (no DOM): the checks run it in node (scripts/check-cidoc-entities.mjs).
 */
import index from "./assets/cidoc_classes.json";
import rules from "./assets/em_visual_rules.json";

export interface CidocClassInfo {
  /** the compact class, `crm:E57_Material` */
  curie: string;
  code: string;
  label: string;
  family: string;
  ontology: string;
  /** the first sentence of the class's scope note (English, as the registry) */
  note: string;
  /** runtime node_types it may be promoted to (an act of interpretation) */
  promote: string[];
}

interface RawClass { code?: string; label?: string; family?: string; ontology?: string; note?: string; promote?: string[] }
const CLASSES = ((index as unknown as { classes?: Record<string, RawClass> }).classes ?? {});
const FAMILIES = ((index as unknown as { families?: Array<{ id: string; label?: Record<string, string> }> }).families ?? []);

const TABLE = ((rules as unknown as {
  "2d_render_glyph_types"?: { cidoc_glyphs?: {
    families?: Record<string, unknown>; classes?: Record<string, unknown>;
    hdto_families?: Record<string, unknown>; hdto_classes?: Record<string, { glyph_key?: string }>;
  } };
})["2d_render_glyph_types"]?.cidoc_glyphs) ?? {};
const OWN = new Set(Object.keys(TABLE.classes ?? {}).filter((k) => !k.startsWith("_")));
const FAMILY_GLYPHS = new Set(Object.keys(TABLE.families ?? {}).filter((k) => !k.startsWith("_")));
// MICRO-PT75 · the HDT-O square plates
const HDTO_OWN = TABLE.hdto_classes ?? {};
const HDTO_FAMILY_GLYPHS = new Set(Object.keys(TABLE.hdto_families ?? {}).filter((k) => !k.startsWith("_")));

/** Is this node_type a class of the CIDOC registry (a CIDOC entity)? */
export function isCidocClass(nodeType: string | undefined | null): boolean {
  return !!nodeType && nodeType.includes(":") && Object.prototype.hasOwnProperty.call(CLASSES, nodeType);
}

export function cidocClassInfo(nodeType: string | undefined | null): CidocClassInfo | null {
  if (!isCidocClass(nodeType)) return null;
  const c = CLASSES[nodeType!];
  return {
    curie: nodeType!, code: c.code ?? "", label: c.label ?? nodeType!, family: c.family ?? "entity",
    ontology: c.ontology ?? nodeType!.split(":")[0], note: c.note ?? "",
    // MICRO-PT75 · an HDT-O class that IS an EM node_type (HC3, HC4) is not
    // promoted to itself
    promote: (c.promote ?? []).filter((t) => t !== nodeType),
  };
}

/** «E57 Material» — the code and the label, as the registry writes them. */
export function cidocClassLabel(nodeType: string): string {
  const c = cidocClassInfo(nodeType);
  return c ? `${c.code} ${c.label}`.trim() : nodeType;
}

/** The family's label in `lang` (English fallback), or the id. */
export function cidocFamilyLabel(family: string, lang = "en"): string {
  const f = FAMILIES.find((x) => x.id === family);
  return f?.label?.[lang] ?? f?.label?.en ?? family;
}

/** The `2d_glyphs` key a CIDOC entity is drawn with: `cidoc:<class>` when the
 *  class has its own glyph, else `cidoc:<family>`, else `cidoc:entity`. Null
 *  for a node_type that is not a CIDOC class. */
export function cidocGlyphKey(nodeType: string | undefined | null): string | null {
  const c = cidocClassInfo(nodeType);
  if (!c) return null;
  if (c.ontology === "hdto" || c.curie.startsWith("hdto:")) {
    const own = HDTO_OWN[c.curie]?.glyph_key;
    if (own) return own;
    return HDTO_FAMILY_GLYPHS.has(c.family) ? `hdto:${c.family}` : "hdto:entity";
  }
  if (OWN.has(c.curie)) return `cidoc:${c.curie}`;
  return FAMILY_GLYPHS.has(c.family) ? `cidoc:${c.family}` : "cidoc:entity";
}

/** the ontologies the index knows (crm, crmsci, crmdig, crminf, crmarchaeo,
 *  crmgeo, dln, hdto …), read from it */
const ONTOLOGIES = new Set(Object.entries(CLASSES).map(([k, c]) => c.ontology ?? k.split(":")[0]));

/**
 * MICRO-PT80 · the FAMILY glyph of an entity the index does not know: the
 * generic CIDOC entity (`cidoc_entity`, no class) or a class of a known
 * ontology missing from the index (`dln:Something` of a newer registry) is
 * drawn in its ontology's plate — `hdto:entity` (square) for HDT-O,
 * `cidoc:entity` (hexagon) for the rest — never with no glyph at all. Null for
 * a node_type that is not of the CIDOC family.
 */
export function cidocFallbackGlyphKey(nodeType: string | undefined | null): string | null {
  if (!nodeType) return null;
  const k = cidocGlyphKey(nodeType);
  if (k) return k;
  if (nodeType === "cidoc_entity") return "cidoc:entity";
  const i = nodeType.indexOf(":");
  if (i <= 0) return null;
  const ont = nodeType.slice(0, i);
  if (!ONTOLOGIES.has(ont)) return null;
  return ont === "hdto" ? "hdto:entity" : "cidoc:entity";
}

/** The EM node_types this entity may be promoted to (none: it stays a CIDOC entity). */
export function promotionTargets(nodeType: string | undefined | null): string[] {
  return cidocClassInfo(nodeType)?.promote ?? [];
}

/** Every class the index knows — for the checks. */
export function cidocClasses(): string[] {
  return Object.keys(CLASSES);
}
