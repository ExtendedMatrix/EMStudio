/**
 * MICRO-PT94 (E.D., 22 Dec 2026) · THE COMPOSITION OF A VALUE in the mapper —
 * mapping grammar 1.9 (s3Dgraphy `s3dgraphy.mappings.compose`).
 *
 * The label of a record (`table_settings.name_compose`, else the
 * `node_name_template` read as one) is composed from parts: a column, a fixed
 * text, the first non-empty of more columns, a value given at import (the
 * site's code); a separator that falls with an empty part; case, zeros in
 * front, a table of substitutions. Closed: an unknown key is refused.
 *
 * The library is the truth: the desk carries the composition and the import
 * makes the labels. This module mirrors the five operations only to PREVIEW on
 * three true rows while the composition is edited (check-mapping-studio holds
 * the mirror to the library's labels), and edits the JSON in place. Pure: no
 * fetch, no DOM.
 */

export type ComposePart = Record<string, unknown>;
export interface Composition { parts: ComposePart[]; separator?: string; [k: string]: unknown }

export const SOURCES = ["column", "text", "first_of", "param", "parts"] as const;
export const OPERATIONS = ["replace", "case", "pad"] as const;
export const KEYS: readonly string[] = [...SOURCES, ...OPERATIONS, "separator"];
export const PARAMS = ["site_code"] as const;
export const DEFAULT_SEPARATOR = ".";

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const txt = (v: unknown): string => (v === null || v === undefined ? "" : String(v).trim());
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** The errors of a composition (the library's `compose.check`, same words). */
export function checkCompose(spec: unknown, where = "compose"): string[] {
  if (!isObj(spec)) return [`${where}: a composition is an object {parts, separator}`];
  const errors: string[] = [];
  const unknown = Object.keys(spec).filter((k) => !KEYS.includes(k));
  if (unknown.length) errors.push(`${where}: unknown operation ${unknown.map((k) => `'${k}'`).join(", ")}`);
  const sources = SOURCES.filter((k) => k in spec);
  if (sources.length !== 1) errors.push(`${where}: a part takes its value from exactly one of ${SOURCES.join(", ")}`);
  if ("param" in spec && !(PARAMS as readonly string[]).includes(String(spec.param))) errors.push(`${where}: param '${String(spec.param)}' is not one of ${PARAMS.join(", ")}`);
  if ("parts" in spec) {
    if (!Array.isArray(spec.parts) || !spec.parts.length) errors.push(`${where}: parts is a list of parts`);
    else spec.parts.forEach((p, i) => errors.push(...checkCompose(p, `${where}.parts[${i}]`)));
  }
  if ("case" in spec && spec.case !== "upper" && spec.case !== "lower") errors.push(`${where}: case is upper or lower`);
  if ("pad" in spec && !(Number.isInteger(spec.pad) && (spec.pad as number) > 0 && (spec.pad as number) <= 32)) errors.push(`${where}: pad is a width, 1 to 32`);
  if ("replace" in spec && !isObj(spec.replace)) errors.push(`${where}: replace is a table {value: substitute}`);
  return errors;
}

/** The composed value of a row — the five operations, in the library's order. */
export function composeValue(part: ComposePart, row: Record<string, unknown>, params: Record<string, string> = {}): string {
  let out = "";
  if ("column" in part) out = txt(row[String(part.column)]);
  else if ("text" in part) out = String(part.text ?? "");
  else if ("first_of" in part) out = ((part.first_of as unknown[]) ?? []).map((c) => txt(row[String(c)])).find((v) => v) ?? "";
  else if ("param" in part) out = txt(params[String(part.param)]);
  else if (Array.isArray(part.parts)) {
    const sep = typeof part.separator === "string" ? part.separator : DEFAULT_SEPARATOR;
    out = (part.parts as ComposePart[]).map((p) => composeValue(p, row, params)).filter((v) => v).join(sep);
  }
  if (out && isObj(part.replace) && typeof part.replace[out] === "string") out = part.replace[out] as string;
  if (part.case === "upper") out = out.toUpperCase();
  else if (part.case === "lower") out = out.toLowerCase();
  const w = part.pad;
  if (out && Number.isInteger(w) && out.length < (w as number)) out = "0".repeat((w as number) - out.length) + out;
  return out;
}

/** The first `n` rows of a source from its fields' samples (the i-th sample of
 *  every field is the i-th row — the library reads them from the same rows). */
export function rowsOfFields(fields: Array<{ name: string; samples?: string[] }>, n = 3): Array<Record<string, string>> {
  const fs = fields.filter((f) => f && f.name);
  if (!fs.length) return [];
  const count = Math.min(n, ...fs.map((f) => (f.samples ?? []).length));
  return Array.from({ length: count }, (_, i) => Object.fromEntries(fs.map((f) => [f.name, (f.samples ?? [])[i] ?? ""])));
}

/** `node_name_template` read as a composition (the library's `from_template`). */
export function fromTemplate(template: string): Composition {
  const parts: ComposePart[] = [];
  for (const segment of String(template ?? "").split(".")) {
    const pieces: ComposePart[] = [];
    let pos = 0;
    for (const m of segment.matchAll(/\{(\w+)\}/g)) {
      if ((m.index ?? 0) > pos) pieces.push({ text: segment.slice(pos, m.index) });
      pieces.push({ column: m[1] });
      pos = (m.index ?? 0) + m[0].length;
    }
    if (pos < segment.length) pieces.push({ text: segment.slice(pos) });
    if (!pieces.length) continue;
    parts.push(pieces.length === 1 ? pieces[0] : { parts: pieces, separator: "" });
  }
  return { parts: parts.length ? parts : [{ text: "" }], separator: "." };
}

/** The source block of a mapping: `source_settings`, else `table_settings`. */
function settingsKey(m: Record<string, unknown>): "source_settings" | "table_settings" {
  return isObj(m.source_settings) && Object.keys(m.source_settings).length ? "source_settings" : "table_settings";
}

/** The label's composition of a mapping: `name_compose`, else its template;
 *  null for a package or a label that is the bare id. */
export function labelOf(m: Record<string, unknown> | undefined): { compose: Composition; fromTemplate: boolean } | null {
  if (!m || Array.isArray(m.records)) return null;
  const st = m[settingsKey(m)];
  if (!isObj(st)) return null;
  if (isObj(st.name_compose)) return { compose: st.name_compose as Composition, fromTemplate: false };
  if (typeof st.node_name_template === "string" && st.node_name_template.trim()) return { compose: fromTemplate(st.node_name_template), fromTemplate: true };
  return null;
}

/** The mapping with this composition as its label — a copy; the template is
 *  kept (what a reader of grammar 1.8 reads). null takes `name_compose` away. */
export function withLabel(m: Record<string, unknown>, spec: Composition | null): Record<string, unknown> {
  const out = clone(m);
  const key = settingsKey(out);
  const st = isObj(out[key]) ? out[key] as Record<string, unknown> : (out[key] = {}) as Record<string, unknown>;
  if (spec) st.name_compose = clone(spec);
  else delete st.name_compose;
  return out;
}

// ── the parts as a row of chips ──────────────────────────────────────────────

/** A part shown as one chip: `joined` = glued to the one before (no separator). */
export interface Chip { part: ComposePart; joined: boolean }

/** The chips of a composition: its top parts; a glued group (separator "") of
 *  simple parts becomes chips joined to the first. */
export function chipsOf(spec: Composition): Chip[] {
  const out: Chip[] = [];
  for (const p of spec.parts ?? []) {
    const inner = Array.isArray(p.parts) ? p.parts as ComposePart[] : null;
    if (inner && p.separator === "" && inner.every((x) => !Array.isArray(x.parts)) && Object.keys(p).every((k) => k === "parts" || k === "separator")) {
      inner.forEach((x, i) => out.push({ part: x, joined: i > 0 }));
    } else out.push({ part: p, joined: false });
  }
  return out;
}

/** The composition of a row of chips (the inverse of {@link chipsOf}). */
export function specOf(chips: Chip[], separator = DEFAULT_SEPARATOR): Composition {
  const groups: ComposePart[][] = [];
  for (const c of chips) {
    if (c.joined && groups.length) groups[groups.length - 1].push(clone(c.part));
    else groups.push([clone(c.part)]);
  }
  return { parts: groups.map((g) => (g.length === 1 ? g[0] : { parts: g, separator: "" })), separator };
}

/** The label shown for a chip: `area`, «US», ⟨site_code⟩, area|settore. */
export function chipText(p: ComposePart): string {
  let s = "column" in p ? String(p.column)
    : "text" in p ? `«${String(p.text ?? "")}»`
    : "param" in p ? `⟨${String(p.param)}⟩`
    : "first_of" in p ? ((p.first_of as unknown[]) ?? []).map(String).join("|")
    : "( … )";
  if (p.case) s += p.case === "upper" ? " ↑" : " ↓";
  if (p.pad) s += ` 0×${String(p.pad)}`;
  if (isObj(p.replace)) s += ` ⇄${Object.keys(p.replace).length}`;
  return s;
}

/** The chips with one changed: a key set (or taken away with "" / 0). */
export function withChipKey(chips: Chip[], i: number, key: "case" | "pad" | "joined", value: string | number | boolean): Chip[] {
  return chips.map((c, j) => {
    if (j !== i) return c;
    if (key === "joined") return { part: c.part, joined: !!value && j > 0 };
    const part = { ...c.part };
    if (value === "" || value === 0 || value === false) delete part[key];
    else part[key] = key === "pad" ? Number(value) : value;
    return { part, joined: c.joined };
  });
}
