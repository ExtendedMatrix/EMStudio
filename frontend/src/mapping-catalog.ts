/**
 * MICRO-PT91 (E.D., 21 Dec 2026) · THE CATALOGUE OF THE MAPPER'S «Collega a…».
 *
 * «Non posso creare delle connessioni con classi CIDOC o classi Extended Matrix,
 * così non è usabile»: the editor of a mapping file (`mapping-studio.ts`) offered
 * only the arrivals the file already used, and «+ classe» only the 41 CIDOC
 * classes an EM type implements. This module is the whole catalogue a field (or a
 * row of the band «Relazioni») may arrive at, searchable by code, label and scope
 * note in English AND Italian:
 *
 *   · the EM classes (node types) — `s3Dgraphy_node_datamodel.json`, read the way
 *     the library reads it (`mappings.authoring._node_entries`/`_em_type_for`: a
 *     stratigraphic type by its abbreviation, every other by its class), its
 *     family as `mappings.desk.family_of_type` gives it (the datamodel section);
 *   · the classes of the CIDOC family (CIDOC-CRM, CRMarchaeo, CRMsci, CRMdig,
 *     CRMinf, CRMgeo), HDT-O and DLN — `cidoc_classes.json`, the slim index of the
 *     registry `scripts/sync-datamodels.sh` writes (first sentence of the scope
 *     note);
 *   · the qualia of EM — `em_qualia_types.json` + the translations sidecar;
 *   · the CIDOC-family PROPERTIES — the same index (forward properties, PT91);
 *   · the EM edges — `s3Dgraphy_connections_datamodel.json` (the band only).
 *
 * Every file is vendored from s3Dgraphy, never written here. What an item WRITES
 * is the mapping format's own keys, the same the library answers for an arrival
 * on the desk (`mappings.desk._arrivals_of_column`, `arrivals[].column`): a node
 * type `{node_type}`, a quale `{node_type: <the property type>, property_name}`,
 * a class reached directly `{cidoc, is_linked_entity: true}`; a property is the
 * LINK of a linked entity (`link_cidoc`) on a field, and `cidoc` / `edge_type` on
 * a row of the band. The library re-reads the mapping after every change and its
 * contract says if anything written is wrong.
 *
 * Pure: no DOM, no fetch. `scripts/check-mapping-studio.mjs` drives it in node.
 */
import index from "./assets/cidoc_classes.json";
import nodeDatamodel from "./assets/s3Dgraphy_node_datamodel.json";
import connections from "./assets/s3Dgraphy_connections_datamodel.json";
import qualiaRaw from "./assets/em_qualia_types.json";
import translations from "./assets/datamodel_translations.json";
import nodeRegistry from "./assets/node_registry.generated.json";
import type { PickItem } from "./mapping-studio";

type Lang = "en" | "it";
type Tr = Record<string, Record<string, unknown>>;
const TR = translations as unknown as { entries?: Record<string, Tr>; qualia?: Record<string, Tr>; edge_types?: Record<string, Tr> };
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const str = (x: unknown): string => (typeof x === "string" ? x : "");
/** a field of the sidecar in a language (English fallback) */
const trOf = (f: Record<string, unknown> | undefined, lang: Lang): string => str(f?.[lang]).trim() || str(f?.en).trim();
/** the first sentence of a text (a scope note shown under a name) */
const firstSentence = (x: string): string => {
  // a definition that opens with its version («1.6.31 (MICRO-PT81, E.D. …): »)
  // is read from after it; a sentence ends at a stop before a capital, not at
  // «E.D.»
  const t = x.replace(/\s+/g, " ").trim().replace(/^\d+\.\d+(\.\d+)?\s*(\([^)]*\))?\s*:\s*/, "");
  const m = t.match(/^(.{20,}?[.;])(\s+[A-Z«("]|$)/);
  return (m ? m[1] : t).slice(0, 260);
};
/** lower-cased, accents folded: «Unità» finds «unita» and the other way round */
export const fold = (x: string): string => x.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();

// ── the EM node types, as the library reads the datamodel ─────────────────────

interface NodeEntry { section: string; key: string; entry: Record<string, unknown> }
function nodeEntries(): NodeEntry[] {
  const out: NodeEntry[] = [];
  const walk = (section: string, body: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(body)) {
      if (key.startsWith("_") || !isObj(value)) continue;
      if ("class" in value || "mapping" in value) out.push({ section, key, entry: value });
      if (isObj(value.subtypes)) walk(section, value.subtypes);
    }
  };
  for (const [section, body] of Object.entries(nodeDatamodel as Record<string, unknown>))
    if (section.endsWith("_nodes") && isObj(body)) walk(section, body);
  return out;
}
/** the string a mapping carries for a datamodel entry (`_em_type_for`) */
const emTypeFor = (n: NodeEntry): string =>
  n.section === "stratigraphic_nodes" && str(n.entry.abbreviation) ? str(n.entry.abbreviation) : str(n.entry.class) || n.key;
/** the family it is drawn in (`desk.family_of_type`) */
const familyOfSection = (section: string): string =>
  section === "stratigraphic_nodes" ? "em_units"
    : section === "temporal_nodes" || section === "periodization_nodes" ? "em_time"
      : section === "hdto_nodes" ? "hdto" : "em";
const REG = ((nodeRegistry as unknown as { node_types?: Record<string, { node_type?: string; parent?: string }> }).node_types) ?? {};
/** the runtime node_type of a class (the glyph is looked up by it) */
const runtimeOf = (cls: string): string => REG[cls]?.node_type ?? cls;

// ── the CIDOC-family index ───────────────────────────────────────────────────

interface RawClass { code?: string; label?: string; family?: string; ontology?: string; note?: string }
interface RawProp { code?: string; label?: string; ontology?: string; note?: string; domain?: string[]; range?: string[] }
const IDX = index as unknown as { classes?: Record<string, RawClass>; properties?: Record<string, RawProp> };

/** the groups of the picker, in order (`ms.pg.<id>` names them) */
export const PICK_GROUPS = ["em", "qualia", "crm", "crmarchaeo", "crmsci", "crmdig", "crminf", "crmgeo",
                            "hdto", "dln", "edges", "props"] as const;

const CACHE = new Map<string, PickItem[]>();

/** Every arrival a FIELD may be connected to: EM classes, the CIDOC-family /
 *  HDT-O / DLN classes, the qualia, and the CIDOC-family properties (the link of
 *  a linked entity). `propertyType`: the node type a property column produces
 *  (the library's `mapping_property_node_type`, `/mapping-catalog`). */
export function arrivalCatalog(propertyType: string | null, lang: Lang = "en"): PickItem[] {
  const ck = `a:${propertyType}:${lang}`;
  const have = CACHE.get(ck);
  if (have) return have;
  const out: PickItem[] = [];
  const seen = new Set<string>();
  for (const n of nodeEntries()) {
    const em = emTypeFor(n);
    const cls = str(n.entry.class) || n.key;
    if (n.section === "fallback_nodes" || cls === "Node" || seen.has(em)) continue;
    if (propertyType && (cls === propertyType || em === propertyType)) continue;   // a quale names it
    seen.add(em);
    const tr = TR.entries?.[cls];
    const label = trOf(tr?.label as Record<string, unknown>, lang) || str(n.entry.label) || em;
    const note = trOf(tr?.description as Record<string, unknown>, lang) || str(n.entry.description);
    const cidoc = isObj(n.entry.mapping) ? str(n.entry.mapping.cidoc) : "";
    out.push({
      key: `node:${em}`, kind: "class", group: "em", code: em, label, note: firstSentence(note),
      glyph: n.section === "stratigraphic_nodes" ? em : runtimeOf(cls),
      family: familyOfSection(n.section), tag: cidoc,
      hay: fold([em, cls, label, str((tr?.label as Record<string, unknown>)?.en), str((tr?.label as Record<string, unknown>)?.it),
                 str((tr?.description as Record<string, unknown>)?.en), str((tr?.description as Record<string, unknown>)?.it),
                 str(n.entry.description), cidoc].join(" ")),
      column: { node_type: em },
    });
  }
  // the qualia
  if (propertyType) {
    for (const q of qualiaList()) {
      const tr = TR.qualia?.[q.id];
      const label = trOf(tr?.label as Record<string, unknown>, lang) || q.name || q.id;
      const note = trOf(tr?.description as Record<string, unknown>, lang) || q.description;
      out.push({
        key: `quale:${q.id}`, kind: "quale", group: "qualia", code: q.id, label, note: firstSentence(note),
        glyph: runtimeOf(propertyType), family: "qualia", tag: q.category,
        hay: fold([q.id, q.name, label, str((tr?.label as Record<string, unknown>)?.en), str((tr?.label as Record<string, unknown>)?.it),
                   str((tr?.description as Record<string, unknown>)?.en), str((tr?.description as Record<string, unknown>)?.it), q.description, q.scope].join(" ")),
        column: { node_type: propertyType, property_name: q.id },
      });
    }
  }
  // the classes of the registry
  for (const [curie, c] of Object.entries(IDX.classes ?? {})) {
    const ont = str(c.ontology) || curie.split(":")[0];
    const group = (PICK_GROUPS as readonly string[]).includes(ont) ? ont : "crm";
    out.push({
      key: `class:${curie}`, kind: "class", group, code: str(c.code), label: str(c.label) || curie, note: str(c.note),
      glyph: curie, family: ont === "hdto" ? "hdto" : ont === "dln" ? "dln" : "cidoc", tag: curie,
      hay: fold([curie, str(c.code), str(c.label), str(c.note), ont].join(" ")),
      column: { cidoc: curie, is_linked_entity: true },
    });
  }
  out.push(...propertyItems());
  CACHE.set(ck, out);
  return out;
}

/** the CIDOC-family properties: on a field the link of its linked entity, on a
 *  row of the band its `cidoc` */
function propertyItems(): PickItem[] {
  const out: PickItem[] = [];
  for (const [curie, p] of Object.entries(IDX.properties ?? {})) {
    const ont = str(p.ontology) || curie.split(":")[0];
    const dom = (p.domain ?? []).map((x) => x.split(":").pop()!.split("_")[0]).join("/");
    const rng = (p.range ?? []).map((x) => x.split(":").pop()!.split("_")[0]).join("/");
    out.push({
      key: `prop:${curie}`, kind: "property", group: "props", code: str(p.code), label: str(p.label) || curie,
      note: str(p.note), glyph: null, family: "props", tag: `${ont}${dom || rng ? ` · ${dom} → ${rng}` : ""}`,
      hay: fold([curie, str(p.code), str(p.label), str(p.note), ont].join(" ")),
      link: { link_cidoc: curie },
      band: { cidoc: curie },
    });
  }
  return out;
}

/** Every arrival a row of the band «Relazioni» may take: the EM edges of the
 *  connections datamodel and the CIDOC-family properties. */
export function edgeCatalog(lang: Lang = "en"): PickItem[] {
  const ck = `e:${lang}`;
  const have = CACHE.get(ck);
  if (have) return have;
  const out: PickItem[] = [];
  const edges = ((connections as unknown as { edge_types?: Record<string, Record<string, unknown>> }).edge_types) ?? {};
  for (const [name, e] of Object.entries(edges)) {
    if (name.startsWith("_") || !isObj(e)) continue;
    const tr = TR.edge_types?.[name];
    const label = trOf(tr?.label as Record<string, unknown>, lang) || str(e.label) || name;
    const cidoc = isObj(e.mapping) ? str(e.mapping.cidoc) || str(e.mapping.extension_mapping) : str(e.cidoc);
    out.push({
      key: `edge:${name}`, kind: "edge", group: "edges", code: name, label, note: firstSentence(str(e.description)),
      glyph: null, family: "edges", tag: cidoc,
      hay: fold([name, label, str((tr?.label as Record<string, unknown>)?.en), str((tr?.label as Record<string, unknown>)?.it),
                 str(e.label), str(e.description), cidoc].join(" ")),
      band: { edge_type: name },
    });
  }
  out.push(...propertyItems());
  CACHE.set(ck, out);
  return out;
}

// ── the qualia (the same walk as the library's `known_property_names`) ────────

interface Quale { id: string; name: string; description: string; category: string; scope: string }
function qualiaList(): Quale[] {
  const out: Quale[] = [];
  const seen = new Set<string>();
  const walk = (node: unknown, category: string): void => {
    if (Array.isArray(node)) { for (const v of node) walk(v, category); return; }
    if (!isObj(node)) return;
    if ("id" in node && "data_type" in node) {
      const id = str(node.id);
      if (id && !seen.has(id)) {
        seen.add(id);
        out.push({ id, name: str(node.name), description: str(node.description), category, scope: str(node.scope_note) });
      }
    }
    const cat = str(node.id) && isObj(node.subcategories) ? str(node.id) : category;
    for (const v of Object.values(node)) walk(v, cat);
  };
  walk((qualiaRaw as unknown as { qualia_categories?: unknown }).qualia_categories ?? [], "");
  return out;
}

// ── the search ───────────────────────────────────────────────────────────────

/** The items matching `q` (every word in the code, the labels EN/IT or the
 *  scope note), best first: the code itself (`E22`, `AP11`, `P2`), a code that
 *  starts with it, a label that holds it, then the note. `kinds` narrows to
 *  what the place accepts. An empty query: the first of each group. */
export function searchPicks(items: readonly PickItem[], q: string, kinds?: readonly string[], limit = 80): PickItem[] {
  const pool = kinds ? items.filter((i) => kinds.includes(i.kind)) : [...items];
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length) {
    const per = new Map<string, number>();
    return pool.filter((i) => { const n = per.get(i.group) ?? 0; per.set(i.group, n + 1); return n < 6; }).slice(0, limit);
  }
  // a word of five letters or more also finds its stem at the head of a word
  // («strato» → «stratigrafica», «reperti» → «reperto»): Italian and English
  // inflect the end, a search box should not care
  const stems = words.map((w) => (w.length >= 5 && /[aeiosy]$/.test(w) ? new RegExp(`(^|[^a-z0-9])${w.slice(0, -1).replace(/[^a-z0-9]/g, "")}`) : null));
  const scored: Array<{ i: PickItem; s: number }> = [];
  for (const i of pool) {
    if (!words.every((w, k) => i.hay.includes(w) || !!stems[k]?.test(i.hay))) continue;
    const code = fold(i.code), label = fold(i.label);
    let s = 0;
    for (const w of words) {
      if (!i.hay.includes(w)) { s += 0.5; continue; }
      if (code === w) s += 100;
      else if (code.startsWith(w) && /\d/.test(w)) s += 60;
      else if (code.startsWith(w)) s += 30;
      else if (label.split(/[^a-z0-9]+/).includes(w)) s += 25;
      else if (label.includes(w)) s += 15;
      else s += 1;
    }
    scored.push({ i, s });
  }
  const order = (g: string) => { const k = (PICK_GROUPS as readonly string[]).indexOf(g); return k < 0 ? 99 : k; };
  scored.sort((a, b) => b.s - a.s || order(a.i.group) - order(b.i.group) || a.i.code.localeCompare(b.i.code, "en", { numeric: true }));
  // grouped as the selector draws them: the group of the best hit first, each
  // group's hits in their order
  const top = scored.slice(0, limit).map((x) => x.i);
  const groups: string[] = [];
  for (const i of top) if (!groups.includes(i.group)) groups.push(i.group);
  return groups.flatMap((g) => top.filter((i) => i.group === g));
}

/** the item of a key (the panel describes an arrival with it) */
export function pickByKey(key: string, propertyType: string | null, lang: Lang = "en"): PickItem | null {
  const k = key.startsWith("property:") ? `quale:${key.slice(9)}` : key;
  return arrivalCatalog(propertyType, lang).find((i) => i.key === k)
    ?? edgeCatalog(lang).find((i) => i.key === k) ?? null;
}
