/**
 * MICRO-PT144 · A VALUE BETWEEN TWO LIMITS — the reading of s3Dgraphy
 * 1.6.0.dev251 `s3dgraphy.value_range` (MICRO-COL10, E.D. 28 Dec 2026, 13:53),
 * word for word.
 *
 * A property may hold, in place of one value, the two limits it lies between:
 * `data.range {"min": 2.7, "max": 3.2}`, in the unit the value would have
 * (`data.unit`). One limit alone says «at least» or «at most». It is NOT the
 * extent of an object (that is `elevation_min_*` / `elevation_max_*`).
 *
 * Written once: with `range` no `value` is written, and the text to show
 * («2,70–3,20 m») is composed by `rangeText`, for every reader of the page. A
 * reader that wants ONE number gets none — never the middle — and says so.
 * `rangeProblems` reads what is wrong; nothing is corrected.
 *
 * `check-value-range.mjs` compares every function here with the library on the
 * same properties.
 */
import type { EmNode } from "./types";
import { getLocale } from "./i18n";

export const RANGE_KEY = "range";
const BOUNDS = ["min", "max"] as const;
type Bound = (typeof BOUNDS)[number];
export type Range = Partial<Record<Bound, unknown>>;

/** the qualia a computation reads as ONE number (`value_range.ONE_NUMBER`) */
export const ONE_NUMBER = new Set(["absolute_time_start", "absolute_time_end",
  "elevation_max_absolute", "elevation_min_absolute", "elevation", "depth_top", "depth_bottom"]);

const WORDS = {
  it: { min: "almeno {}", max: "al massimo {}", both: "da {} a {}" },
  en: { min: "at least {}", max: "at most {}", both: "{} to {}" },
} as const;

type PropLike = Partial<Pick<EmNode, "name" | "description" | "data">> & { id?: string; attributes?: unknown };

const dataOf = (p: PropLike | Record<string, unknown> | null | undefined): Record<string, unknown> => {
  if (!p) return {};
  const d = (p as PropLike).data;
  return d && typeof d === "object" && !Array.isArray(d) ? d as Record<string, unknown> : {};
};

const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const present = (v: unknown): boolean => v != null && v !== "";

/** the limits a property holds, as written, or null (`range_of`) */
export function rangeOf(p: PropLike | null | undefined): Range | null {
  const r = dataOf(p)[RANGE_KEY];
  if (!r || typeof r !== "object" || Array.isArray(r)) return null;
  const out: Range = {};
  for (const k of BOUNDS) if (present((r as Range)[k])) out[k] = (r as Range)[k];
  return Object.keys(out).length ? out : null;
}

/** does the property carry the key at all (even an empty one)? */
export const hasRangeKey = (p: PropLike | null | undefined): boolean => dataOf(p)[RANGE_KEY] != null;

/** the unit of the limits: the one the value would have (`range_unit`) */
export function rangeUnit(p: PropLike | null | undefined): string | null {
  const d = dataOf(p);
  const m = d.measure && typeof d.measure === "object" ? d.measure as Record<string, unknown> : {};
  const a = (p as PropLike | undefined)?.attributes;
  const u = m.value_unit || d.unit || d.units || (a && typeof a === "object" ? (a as Record<string, unknown>).units : null);
  return u ? (String(u).trim() || null) : null;
}

/** Python `Decimal(repr(v)).normalize()` decimals: 2.7 → 1, 3.0 → 0, 300 → 0 */
function decimals(v: number): number {
  const s = String(v).toLowerCase();
  const [mant, exp] = s.split("e");
  const frac = (mant.split(".")[1] ?? "").replace(/0+$/, "");
  return Math.max(0, frac.length - Number(exp ?? 0));
}

const isIt = (lang: string | null | undefined): boolean => String(lang ?? "").toLowerCase().startsWith("it");

/** THE text of a range (`range_text`): «2,70–3,20 m», «almeno 2,70 m», «al
 *  massimo 3,20 m», «da -3,20 a -2,70 m»; in English «2.70–3.20 m». The two
 *  limits have the same decimals, in metres at least two when there are any. A
 *  limit that is not a number is shown as written. "" without a limit. */
export function rangeText(rng: Range | null | undefined, unit: string | null = null, lang = "it", showUnit = true): string {
  if (!rng || typeof rng !== "object") return "";
  const have: Range = {};
  for (const k of BOUNDS) if (present(rng[k])) have[k] = rng[k];
  const keys = Object.keys(have) as Bound[];
  if (!keys.length) return "";
  const it = isIt(lang);
  const w = it ? WORDS.it : WORDS.en;
  let places = Math.max(0, ...keys.map((k) => have[k]).filter(isNumber).map(decimals));
  if (places && unit === "m") places = Math.max(places, 2);
  const one = (v: unknown): string => {
    if (!isNumber(v)) return String(v);
    const s = v.toFixed(places);
    return it ? s.replace(".", ",") : s;
  };
  let text: string;
  if (keys.length === 1) text = w[keys[0]].replace("{}", one(have[keys[0]]));
  else if (have.min === have.max) text = one(have.min);
  else if (keys.some((k) => isNumber(have[k]) && (have[k] as number) < 0))
    text = w.both.replace("{}", one(have.min)).replace("{}", one(have.max));
  else text = `${one(have.min)}–${one(have.max)}`;
  return unit && showUnit ? `${text} ${unit}` : text;
}

function texts(p: PropLike, rng: Range): Set<string> {
  const u = rangeUnit(p);
  const out = new Set<string>();
  for (const g of ["it", "en"]) for (const s of [true, false]) out.add(rangeText(rng, u, g, s));
  return out;
}

/** a number, or the number at the head of a text («0,60 m» → 0.6) — `quantities.number` */
export function quantityNumber(v: unknown): number | null {
  if (typeof v === "boolean") return null;
  if (typeof v === "number") return v;
  if (typeof v === "string") {
    const head = v.trim().split(" ")[0].replace(",", ".");
    if (head === "" || !/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$|^[+-]?(inf|infinity|nan)$/i.test(head)) return null;
    return Number(head);
  }
  return null;
}

/** the value written on a property, null when there is none (`own_value`).
 *  Beside a range, a text equal to the description is none: a version that
 *  does not know the range mirrors the description into the empty value. */
export function ownValue(p: PropLike): unknown {
  const v = dataOf(p).value;
  if (v == null || (typeof v === "string" && !v.trim())) return null;
  if (typeof v === "string" && rangeOf(p) !== null && quantityNumber(v) === null && v === p.description) return null;
  return v;
}

/** what a reader shows for a property (`shown_value`): its value as it is; the
 *  text of its range when it has one (`unit` with its unit); both, «3.0
 *  (2.70–3.20)», when both are written; null when there is neither */
export function shownValue(p: PropLike, lang = "en", unit = false): unknown {
  const v = ownValue(p);
  const rng = rangeOf(p);
  if (rng === null) return v;
  const text = rangeText(rng, rangeUnit(p), lang, unit);
  return v == null || texts(p, rng).has(String(v).trim()) ? text : `${v} (${text})`;
}

/** The value of a property as the page's readers show it: the range's text
 *  when there is a range, else `data.value`, else the description — the one
 *  function every reader asks (MICRO-PT144 p.5). `null` for nothing. */
export function displayValue(p: PropLike | null | undefined, lang = "en", unit = false): string | null {
  if (!p) return null;
  if (rangeOf(p) !== null) {
    const s = shownValue(p, lang, unit);
    return s == null || s === "" ? null : String(s);
  }
  const v = dataOf(p).value;
  if (v != null && v !== "" && (typeof v === "string" || typeof v === "number" || typeof v === "boolean")) return String(v);
  return p.description != null && p.description !== "" ? String(p.description) : null;
}

/** For a reader of `data.value`: the text the library shows for a property
 *  with a range, in the page's language and with its unit; null without a
 *  range (the reader goes on with its own rule). */
export function rangeShown(p: PropLike | null | undefined, unit = true): string | null {
  if (!p || rangeOf(p) === null) return null;
  const s = shownValue(p, getLocale(), unit);
  return s == null || s === "" ? null : String(s);
}

/** The patch that writes a range in place of the value (`set_range`): one of
 *  the two limits is enough; the value goes, and a description that was only
 *  its mirror goes with it. null when neither limit is given. */
export function rangePatch(p: PropLike, min: number | null, max: number | null, unit?: string | null):
  { data: Record<string, unknown>; description?: string } | null {
  const rng: Range = {};
  if (min != null) rng.min = min;
  if (max != null) rng.max = max;
  if (!Object.keys(rng).length) return null;
  const d = { ...dataOf(p) };
  const mirrored = String(d.value ?? "") === String(p.description ?? "");
  d[RANGE_KEY] = rng;
  delete d.value;
  if (unit != null) d.unit = unit;
  return mirrored ? { data: d, description: "" } : { data: d };
}

/** the data without the range (`drop_range`): who REPLACES it with one value */
export function withoutRange(data: Record<string, unknown> | undefined | null): Record<string, unknown> {
  const d = { ...(data ?? {}) };
  delete d[RANGE_KEY];
  return d;
}

// ── the quantities the warnings compare (`quantities.py`, the units the qualia declare) ──
const UNITS: Record<string, [string, number]> = {
  m: ["length", 1], cm: ["length", 0.01], mm: ["length", 0.001], km: ["length", 1000], ft: ["length", 0.3048],
  m2: ["area", 1], cm2: ["area", 1e-4], mm2: ["area", 1e-6], km2: ["area", 1e6],
  m3: ["volume", 1], cm3: ["volume", 1e-6], l: ["volume", 1e-3], ml: ["volume", 1e-6],
  kg: ["mass", 1], g: ["mass", 1e-3], lb: ["mass", 0.45359237],
  kN: ["force", 1000], kgf: ["force", 9.80665],
  hours: ["time", 3600], days: ["time", 86400], years: ["time", 31557600],
};
const ALIASES: Record<string, string> = { "m²": "m2", "cm²": "cm2", "mm²": "mm2", "km²": "km2", "m³": "m3", "cm³": "cm3",
  L: "l", mL: "ml", h: "hours", d: "days", y: "years", yr: "years" };
const canonical = (u: string | null): string | null => {
  if (u == null) return null;
  const s = String(u).trim();
  return (ALIASES[s] ?? s) || null;
};
const inBase = (v: unknown, unit: string | null): [string, number] | null => {
  const n = quantityNumber(v), u = canonical(unit);
  if (n == null || !u || !(u in UNITS)) return null;
  return [UNITS[u][0], n * UNITS[u][1]];
};
const unitInText = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  const parts = v.trim().split(/\s+/);
  return parts.length > 1 && quantityNumber(parts[0]) != null ? parts[1] : null;
};

/** does the value written beside a range say something else? (`_disagrees`) */
function disagrees(p: PropLike, value: unknown, rng: Range): boolean {
  const u = rangeUnit(p);
  if (texts(p, rng).has(String(value).trim())) return false;
  if (typeof value === "string" && value.includes("–")) return quantityNumber(value.replace(/–/g, " ")) != null;
  const n = quantityNumber(value);
  if (n == null) return false;
  const vu = unitInText(value) ?? u;
  for (const [side, sign] of [["min", 1], ["max", -1]] as const) {
    const lim = rng[side];
    if (!isNumber(lim)) continue;
    let a = n, b = lim;
    if (canonical(vu) !== canonical(u)) {
      const qa = inBase(n, vu), qb = inBase(lim, u);
      if (!qa || !qb || qa[0] !== qb[0]) return true;
      a = qa[1]; b = qb[1];
    }
    if ((b - a) * sign > 1e-9 * Math.max(1, Math.abs(b))) return true;
  }
  return false;
}

function quale(p: PropLike): string {
  const q = dataOf(p).property_type;
  return String(q && String(q).toLowerCase() !== "string" ? q : p.name ?? "");
}

export type RangeRule = "range_empty" | "range_not_a_number" | "range_reversed" | "range_and_value" | "range_where_one_number";
export interface RangeProblem { rule: RangeRule; it: string; en: string }

/** what is wrong with one property's range (`problems_of`), in the library's two languages */
export function rangeProblems(p: PropLike): RangeProblem[] {
  const d = dataOf(p);
  if (!(RANGE_KEY in d) || d[RANGE_KEY] == null) return [];
  const name = String(p.name || p.id || "");
  const rng = rangeOf(p);
  if (!rng) return [{ rule: "range_empty", it: `${name}: l'intervallo non ha limiti`, en: `'${name}': the range has no limits` }];
  const out: RangeProblem[] = [];
  const u = rangeUnit(p);
  const it = rangeText(rng, u, "it"), en = rangeText(rng, u, "en");
  const bad = BOUNDS.filter((k) => k in rng && !isNumber(rng[k]));
  if (bad.length) {
    const said = bad.map((k) => `${k} «${String(rng[k])}»`).join(", ");
    out.push({ rule: "range_not_a_number", it: `${name}: un limite dell'intervallo non è un numero (${said})`,
      en: `'${name}': a limit of the range is not a number (${said})` });
  } else if ("min" in rng && "max" in rng && (rng.min as number) > (rng.max as number)) {
    out.push({ rule: "range_reversed", it: `${name}: il minimo dell'intervallo supera il massimo (${it})`,
      en: `'${name}': the minimum of the range is above its maximum (${en})` });
  }
  const value = ownValue(p);
  if (value != null && disagrees(p, value, rng))
    out.push({ rule: "range_and_value", it: `${name}: il valore «${String(value)}» contraddice l'intervallo ${it}`,
      en: `'${name}': the value '${String(value)}' contradicts the range ${en}` });
  if (value == null && ONE_NUMBER.has(quale(p)))
    out.push({ rule: "range_where_one_number", it: `${name}: è un intervallo (${it}), chi lo legge vuole un numero solo: non si usa`,
      en: `'${name}': is a range (${en}), what reads it wants one number: it is not used` });
  return out;
}

export interface RangeWarning { rule: RangeRule; id: string; name: string; owner: string | null; owner_name: string | null; message: string; message_en: string }

/** what is wrong with the ranges of a graph (`range_warnings`), nothing corrected */
export function rangeWarnings(g: { nodes: EmNode[]; edges: Array<{ source: string; target: string; edge_type?: string }> }): RangeWarning[] {
  const found = g.nodes.filter((n) => n.node_type === "property").map((n) => [n, rangeProblems(n)] as const).filter(([, p]) => p.length);
  if (!found.length) return [];
  const owners = new Map<string, string>();
  for (const e of g.edges) if (e.edge_type === "has_property" && !owners.has(e.target)) owners.set(e.target, e.source);
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const out: RangeWarning[] = [];
  for (const [n, problems] of found) {
    const owner = owners.get(n.id) ?? null;
    const who = owner ? String(byId.get(owner)?.name || owner) : null;
    for (const pr of problems)
      out.push({ rule: pr.rule, id: n.id, name: String(n.name ?? ""), owner, owner_name: who,
        message: who ? `${who}, ${pr.it}` : pr.it, message_en: who ? `${who}, ${pr.en}` : pr.en });
  }
  return out;
}
