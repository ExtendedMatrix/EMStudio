/**
 * MICRO «l'import di un modello chiede la sua carta d'identità» (E.D., 25 Dec
 * 2026) · THE IDENTITY CARD OF A MODEL, in the page — s3Dgraphy
 * 1.6.0.dev248 `s3dgraphy.model_card` repeated word for word, so the page
 * (with no bridge, on the web, on an iPad) reads a file and writes its card
 * exactly as s3Dgraphy does:
 *
 * · `readModelCard` = `read_model_card` — what the FILE says (a glb's `asset`
 *   and `extras`, a ply's header comments, a usdz's `.usda` text layers): a
 *   partial card, every field `file` or `ask`;
 * · `buildModelCardDelta` = `build_model_card_delta` — the card and the file's
 *   digest → the delta (the model's resource, the capture, the process, the
 *   device, the maker, the placement, the units), with the same ids
 *   (`stable_id`'s uuid5, `device_identity`'s), the same payloads and the same
 *   refusals, sentence for sentence;
 * · `modelCardOf` = `model_card_of` — the card read back from the graph (the
 *   placement IN FORCE, `in-force.ts`).
 *
 * Nothing here is new grammar: every node, edge and field is s3Dgraphy's.
 * `check-model-card.mjs` proves the parity on the same inputs (synthetic glb,
 * ply, usdz; cards of every method; refusals; graphs read back).
 *
 * Where JavaScript and Python differ, the Python side is reproduced: `str()`
 * of a number (`2.0`, `1e-05`), `repr()` of a string or a tuple (the ids of a
 * placement and the refusals carry it), `float()` of a text, `str.split()`,
 * `str.splitlines()`, `latin-1`. A glb's JSON is read keeping the source of
 * each number, so `1.0` is `"1.0"` as in Python (where the engine has
 * `JSON.parse`'s `context.source`; elsewhere an integral float reads as an
 * int — said, not hidden).
 */
import { uuid5 } from "./commands";
import { unitsVisibleIn } from "./visible-in";
import { PLACEMENT_COMPONENTS, birthStamp, isPlaced, placementOriginsOf, registrationInForce, registrationsOn } from "./in-force";

// ── Python's spellings ───────────────────────────────────────────────────────

/** a number marked as Python float (a JSON `1.0`, `2e3`) */
class PyFloat { constructor(readonly v: number) {} }
type Py = unknown;

/** Python `repr(float)`: the shortest digits, scientific below 1e-4 and from 1e16 */
export function pyFloatRepr(x: number): string {
  if (Number.isNaN(x)) return "nan";
  if (!Number.isFinite(x)) return x > 0 ? "inf" : "-inf";
  if (x === 0) return Object.is(x, -0) ? "-0.0" : "0.0";
  const [mant, expS] = x.toExponential().split("e");
  const exp = Number(expS);
  const neg = mant.startsWith("-");
  const digits = mant.replace("-", "").replace(".", "");
  if (exp < -4 || exp >= 16) {
    const m = digits.length > 1 ? `${digits[0]}.${digits.slice(1)}` : digits;
    return `${neg ? "-" : ""}${m}e${exp < 0 ? "-" : "+"}${String(Math.abs(exp)).padStart(2, "0")}`;
  }
  let s: string;
  if (exp < 0) s = `0.${"0".repeat(-exp - 1)}${digits}`;
  else if (digits.length <= exp + 1) s = `${digits}${"0".repeat(exp + 1 - digits.length)}.0`;
  else s = `${digits.slice(0, exp + 1)}.${digits.slice(exp + 1)}`;
  return `${neg ? "-" : ""}${s}`;
}

/** Python `str(v)` of what JSON gives */
function pyStr(v: Py): string {
  if (v === null || v === undefined) return "None";
  if (v === true) return "True";
  if (v === false) return "False";
  if (v instanceof PyFloat) return pyFloatRepr(v.v);
  if (typeof v === "number") return Number.isInteger(v) ? String(BigInt(v)) : pyFloatRepr(v);
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return `[${v.map(pyRepr).join(", ")}]`;
  if (typeof v === "object") return `{${Object.entries(v as Record<string, unknown>).map(([k, x]) => `${pyRepr(k)}: ${pyRepr(x)}`).join(", ")}}`;
  return String(v);
}

/** Python `repr(v)`: a string in quotes as Python chooses them */
export function pyRepr(v: Py): string {
  if (typeof v !== "string") return pyStr(v);
  const q = v.includes("'") && !v.includes('"') ? '"' : "'";
  let out = q;
  for (const ch of v) {
    if (ch === "\\") out += "\\\\";
    else if (ch === q) out += "\\" + q;
    else if (ch === "\n") out += "\\n";
    else if (ch === "\r") out += "\\r";
    else if (ch === "\t") out += "\\t";
    else if (ch.charCodeAt(0) < 0x20 || ch.charCodeAt(0) === 0x7f) out += "\\x" + ch.charCodeAt(0).toString(16).padStart(2, "0");
    else out += ch;
  }
  return out + q;
}

const tupleRepr = (xs: readonly string[]): string => `(${xs.map(pyRepr).join(", ")})`;

/** Python's whitespace (`str.strip()`, `str.split()`) */
const PY_WS = " \t\n\r\x0b\x0c\x1c\x1d\x1e\x1f\x85\xa0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000";
function pyStrip(s: string, chars = PY_WS): string {
  let a = 0, b = s.length;
  while (a < b && chars.includes(s[a])) a++;
  while (b > a && chars.includes(s[b - 1])) b--;
  return s.slice(a, b);
}
const pySplit = (s: string): string[] => s.split(new RegExp(`[${PY_WS.replace(/\\/g, "")}]+`)).filter(Boolean);
const pySplitLines = (s: string): string[] => {
  const out = s.split(/\r\n|[\n\r\x0b\x0c\x1c\x1d\x1e\x85\u2028\u2029]/);
  if (out.length && out[out.length - 1] === "") out.pop();
  return out;
};

/** Python `float(text)`: the literal it accepts, else null */
const PY_FLOAT = /^[+-]?(?:(?:\d(?:_?\d)*)?\.?\d(?:_?\d)*(?:[eE][+-]?\d(?:_?\d)*)?|\d(?:_?\d)*\.|inf|infinity|nan)$/i;
function pyFloat(text: string): number | null {
  const s = pyStrip(text);
  if (!PY_FLOAT.test(s)) return null;
  const low = s.toLowerCase().replace(/_/g, "");
  if (/inf/.test(low)) return low.startsWith("-") ? -Infinity : Infinity;
  if (/nan/.test(low)) return NaN;
  return Number(low);
}

/** the bytes as Python's `decode("latin-1")` (TextDecoder's latin1 is cp1252) */
function latin1(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return s;
}

const isDict = (v: unknown): v is Record<string, Py> => !!v && typeof v === "object" && !Array.isArray(v) && !(v instanceof PyFloat);
const truthy = (v: Py): boolean => {
  if (v instanceof PyFloat) return v.v !== 0;
  if (Array.isArray(v)) return v.length > 0;
  if (isDict(v)) return Object.keys(v).length > 0;
  return !!v;
};
/** a JSON value the page can hand back (a PyFloat is its number) */
function plain(v: Py): unknown {
  if (v instanceof PyFloat) return v.v;
  if (Array.isArray(v)) return v.map(plain);
  if (isDict(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]));
  return v;
}

/** JSON as Python's `json.loads` reads it: a number with a dot or an exponent is a float */
function pyJson(text: string): Py {
  return JSON.parse(text, function (this: unknown, _k: string, v: unknown, ctx?: { source?: string }) {
    if (typeof v === "number" && ctx && typeof ctx.source === "string") return /[.eE]/.test(ctx.source) ? new PyFloat(v) : v;
    return v;
  } as (this: unknown, k: string, v: unknown) => unknown);
}

// ── the vocabulary (s3Dgraphy's, restated as model_card.py states it) ────────

export const METHODS = ["lidar", "photogrammetry", "existing", "other"] as const;
export type Method = typeof METHODS[number];
export const CAPTURE_KIND: Record<string, string> = { lidar: "laserscanner", photogrammetry: "photo" };
export const DEVICE_KIND: Record<string, string> = { lidar: "scanner", photogrammetry: "camera" };
export const PROCESS_KIND: Record<string, string> = { photogrammetry: "photogrammetry" };
export const COMPONENTS = PLACEMENT_COMPONENTS;
export type Component = typeof COMPONENTS[number];
export const ORIGINS = ["control", "prior", "arbitrary"] as const;
export const PRIOR_SENSORS = ["lidar", "imu_gravity", "compass", "gnss", "measured_distance", "three_point_level"] as const;
export const FROM_FILE = "file", TO_ASK = "ask", DECLARED = "declared", FROM_GRAPH = "graph";
export type Source = "file" | "ask" | "declared" | "graph";
export const FIELDS = ["made_by", "date", "method", "device", "app", "software", "unit", "represents",
  ...COMPONENTS.map((c) => `placement.${c}`)] as const;
/** the fields whose source is kept on the model's resource (`data.field_sources`), the unit with them since node
 *  datamodel 1.6.91 (the unit is a property of the file); the placement's on the registration */
export const RESOURCE_FIELDS = ["made_by", "date", "method", "device", "app", "software", "unit", "represents"] as const;
/** the fields whose source is kept on the registration */
export const PLACEMENT_FIELDS = ["scale", "levelling", "orientation", "position"].map((c) => `placement.${c}`);
/** the sources the graph keeps (`ask` is the absence of the field, `graph` a reading) */
export const STORED_SOURCES = [FROM_FILE, DECLARED] as const;
/** the raw values of a file the registration keeps (`data.raw_values`); the unit is on the resource since 1.6.91 */
export const RAW_KEYS = ["heading", "latitude", "longitude", "altitude"] as const;
export const MEDIA_TYPES: Record<string, string> = { glb: "model/gltf-binary", usdz: "model/vnd.usdz+zip", ply: "application/ply" };

const EDGE_HAD_INPUT = "dtc_had_input", EDGE_HAD_OUTPUT = "dtc_had_output", EDGE_ON_DEVICE = "dtc_happened_on_device",
  EDGE_HAS_AUTHOR = "has_author", EDGE_HAS_TRANSFORM = "has_registration_transform", EDGE_LINKED_RESOURCE = "has_linked_resource";

/** s3Dgraphy `contract.core.CONTRACT_NAMESPACE` and `dtc.devices._DEVICE_NAMESPACE` */
const NS_URL = "6ba7b811-9dad-11d1-80b4-00c04fd430c8";
const CONTRACT_NS = uuid5(NS_URL, "https://w3id.org/stratigraph/contract");
const DEVICE_NS = uuid5(NS_URL, "https://w3id.org/em/device");
/** s3Dgraphy `stable_id(*parts)` */
export const stableId = (...parts: Py[]): string => uuid5(CONTRACT_NS, parts.map(pyStr).join("|"));

// ── the card ────────────────────────────────────────────────────────────────

export interface Person { name?: string; orcid?: string; surname?: string; [k: string]: unknown }
export interface Device { make?: string; model?: string; serial?: string; [k: string]: unknown }
export interface Software { name?: string; version?: string; [k: string]: unknown }
export interface Said { origin?: string | null; sensor?: string | null; [k: string]: unknown }

/** s3Dgraphy `ModelCard.as_dict()` — the one shape of a card */
export interface ModelCard {
  made_by: Person | null;
  date: string | null;
  method: string | null;
  device: Device | null;
  app: Software | null;
  software: Software | null;
  process_kind: string | null;
  unit: string | null;
  represents: string[];
  placement: Partial<Record<string, Said>>;
  file_hints: Record<string, number>;
  format: string | null;
  sources: Record<string, string>;
  /** READ BACK only (`model_card_of`): placed by the placement in force? false = «to be placed»; null on a card not read from a graph */
  placed: boolean | null;
  /** READ BACK only: the measured placement a later one WITHDREW (`placement_withdrawn_of`), else null */
  withdrawn: Withdrawn | null;
}
/** s3Dgraphy `placement_withdrawn_of`: the withdrawn transform, the act in force, who, when, why */
export interface Withdrawn { placement: string; act: string; by: string | null; at: string | null; why: string | null }

export const emptyCard = (): ModelCard => ({ made_by: null, date: null, method: null, device: null, app: null, software: null,
  process_kind: null, unit: null, represents: [], placement: {}, file_hints: {}, format: null, sources: {}, placed: null, withdrawn: null });

/** Python `_text` */
function text(v: Py): string | null {
  if (v === null || v === undefined) return null;
  const s = pyStrip(pyStr(v));
  return s || null;
}
/** Python `_record` */
function record(v: Py): Record<string, unknown> | null {
  if (v === null || v === undefined || v === "" || (isDict(v) && !Object.keys(v).length)) return null;
  if (typeof v === "string") return pyStrip(v) ? { name: pyStrip(v) } : null;
  if (isDict(v)) {
    const out = Object.fromEntries(Object.entries(v).filter(([, x]) => text(x) !== null));
    return Object.keys(out).length ? out : null;
  }
  return null;
}

/** s3Dgraphy `ModelCard.from_dict` */
export function cardFromDict(raw: unknown): ModelCard {
  const r = (isDict(raw) ? raw : {}) as Record<string, Py>;
  let madeBy = r.made_by as Py;
  if (typeof madeBy === "string") madeBy = { name: madeBy };
  const placement: Record<string, Said> = {};
  for (const [c, v] of Object.entries(isDict(r.placement) ? r.placement : {})) if (isDict(v)) placement[String(c)] = { ...v } as Said;
  return {
    made_by: (madeBy ?? null) as Person | null,
    date: text(r.date), method: text(r.method),
    device: record(r.device) as Device | null, app: record(r.app) as Software | null, software: record(r.software) as Software | null,
    process_kind: text(r.process_kind), unit: text(r.unit),
    represents: (Array.isArray(r.represents) ? r.represents : []).map(pyStr).filter((x) => pyStrip(x)),
    placement,
    file_hints: { ...(isDict(r.file_hints) ? r.file_hints as Record<string, number> : {}) },
    format: text(r.format),
    sources: { ...(isDict(r.sources) ? r.sources as Record<string, string> : {}) },
    placed: typeof r.placed === "boolean" ? r.placed : null,
    withdrawn: isDict(r.withdrawn) ? { ...r.withdrawn } as unknown as Withdrawn : null,
  };
}

/** s3Dgraphy `ModelCard.to_ask()` */
export const toAsk = (c: ModelCard): string[] => FIELDS.filter((f) => (c.sources[f] ?? TO_ASK) === TO_ASK);

// ── 1 · what the file says ──────────────────────────────────────────────────

const HEADING = ["trueheading", "heading", "compassheading", "north", "yaw_north"];
const LAT = ["latitude", "lat", "gpslatitude"];
const LON = ["longitude", "lon", "lng", "gpslongitude"];
const ALT = ["altitude", "alt", "elevation", "gpsaltitude"];
const AUTHOR = ["author", "creator", "artist", "operator", "made_by", "createdby"];
const DATE = ["capturedate", "capture_date", "capturedat", "datecaptured", "date", "created", "creationdate", "creation_date", "datetime", "timestamp"];
const DEVICE_MODEL = ["devicemodel", "device_model", "device", "model", "hardware"];
const DEVICE_MAKE = ["devicemake", "device_make", "make", "manufacturer"];
const APP = ["app", "application", "appname", "software", "generator"];
const APP_VERSION = ["appversion", "app_version", "softwareversion", "version"];
const UNIT = ["unit", "units", "lengthunit", "length_unit"];
/** capture apps of phones and tablets with a LiDAR (s3Dgraphy `_LIDAR_WORDS`) */
export const LIDAR_WORDS = /lidar|ipad|iphone|polycam|scaniverse|3d ?scanner ?app|sitescape|roomplan|record3d/i;

type Found = Map<string, Py>;

/** s3Dgraphy `kind_of`: glb, usdz, ply or "" from the bytes' signature */
export function kindOf(raw: Uint8Array, filename = "", mediaType = ""): string {
  const h = latin1(raw.subarray(0, 4));
  if (h === "glTF") return "glb";
  if (h === "ply\n" || h === "ply\r") return "ply";
  if (h === "PK\x03\x04") return `${filename} ${mediaType}`.toLowerCase().includes("usdz") ? "usdz" : "";
  return "";
}

function number(v: Py): number | null {
  if (typeof v === "boolean") return null;
  if (v instanceof PyFloat) return v.v;
  if (typeof v === "number") return v;
  if (v === null || v === undefined) return null;
  return pyFloat(pyStr(v).replace(/,/g, "."));
}

function flatten(obj: Py, out: Found, depth = 0): void {
  if (depth > 3 || !isDict(obj)) return;
  for (const [k, v] of Object.entries(obj)) {
    if (isDict(v)) flatten(v, out, depth + 1);
    else if (!Array.isArray(v)) { const key = String(k).toLowerCase(); if (!out.has(key)) out.set(key, v); }
  }
}

function first(found: Found, keys: readonly string[]): string | null {
  for (const k of keys) { const v = text(found.get(k)); if (v !== null) return v; }
  return null;
}

function hints(found: Found): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [name, keys] of [["heading", HEADING], ["latitude", LAT], ["longitude", LON], ["altitude", ALT]] as const)
    for (const k of keys) { const v = number(found.get(k)); if (v !== null) { out[name] = v; break; } }
  if ("heading" in out && !(0 <= out.heading && out.heading <= 360)) delete out.heading;
  if (!("latitude" in out && "longitude" in out && -90 <= out.latitude && out.latitude <= 90 && -180 <= out.longitude && out.longitude <= 180)) {
    delete out.latitude; delete out.longitude; delete out.altitude;
  }
  return out;
}

type Read = [Found, string | null, string | null];

function readGlb(raw: Uint8Array): Read {
  let doc: Py;
  try {
    if (raw.length < 20) throw new Error("short");
    const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    const n = dv.getUint32(12, true);
    const kind = latin1(raw.subarray(16, 20));
    const body = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(raw.subarray(20, 20 + n));
    doc = pyJson(body.replace(/[ \x00]+$/, ""));
    if (kind !== "JSON" || !isDict(doc)) return [new Map(), null, null];
  } catch { return [new Map(), null, null]; }
  const asset = isDict(doc.asset) ? doc.asset : {};
  const found: Found = new Map();
  flatten(asset.extras, found);
  flatten(doc.extras, found);
  for (const group of ["scenes", "nodes"]) {
    const items = doc[group];
    if (Array.isArray(items)) for (const item of items.slice(0, 4)) if (isDict(item)) flatten(item.extras, found);
  }
  if (truthy(asset.copyright) && !first(found, AUTHOR)) found.set("author", asset.copyright);
  return [found, text(asset.generator), "m"];
}

const PLY_APP = /^comment\s+(?:created|generated|exported|made)\s+(?:by|with)\s+(.+)$/i;
const PLY_KV = /^(?:comment|obj_info)\s+([A-Za-z_][A-Za-z0-9_]*)\s*[:=]?\s+(.+?)\s*$/i;

function readPly(raw: Uint8Array): Read {
  const all = latin1(raw.subarray(0, 16384));
  const head = all.split("end_header")[0];
  let app: string | null = null;
  const found: Found = new Map();
  for (let line of pySplitLines(head)) {
    line = pyStrip(line);
    let m = PLY_APP.exec(line);
    if (m && !app) { app = pyStrip(m[1]); continue; }
    m = PLY_KV.exec(line);
    if (m) { const k = m[1].toLowerCase(); if (!found.has(k)) found.set(k, pyStrip(m[2])); }
  }
  return [found, app, first(found, UNIT)];
}

const USDA_STR = /\b(?:string|token|double|float|int)\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*("(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?)/g;
const USDA_META = /\b(metersPerUnit|upAxis|doc|creator)\s*=\s*("(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?)/g;

/** the entries of a zip, as `zipfile.ZipFile.infolist()` gives them (the central directory) */
interface ZipEntry { name: string; method: number; size: number; csize: number; offset: number }
function zipEntries(raw: Uint8Array): ZipEntry[] | null {
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  let eocd = -1;
  for (let i = raw.length - 22; i >= Math.max(0, raw.length - 22 - 65535); i--)
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return null;
  let count = dv.getUint16(eocd + 10, true);
  let at = dv.getUint32(eocd + 16, true);
  const out: ZipEntry[] = [];
  while (count-- > 0) {
    if (at + 46 > raw.length || dv.getUint32(at, true) !== 0x02014b50) return null;
    const method = dv.getUint16(at + 10, true), csize = dv.getUint32(at + 20, true), size = dv.getUint32(at + 24, true);
    const nlen = dv.getUint16(at + 28, true), xlen = dv.getUint16(at + 30, true), clen = dv.getUint16(at + 32, true);
    const offset = dv.getUint32(at + 42, true);
    const flags = dv.getUint16(at + 8, true);
    const nb = raw.subarray(at + 46, at + 46 + nlen);
    const name = flags & 0x800 ? new TextDecoder().decode(nb) : latin1(nb);   // cp437 ≈ latin-1 for the names a usdz has
    out.push({ name, method, size, csize, offset });
    at += 46 + nlen + xlen + clen;
  }
  return out;
}

async function zipRead(raw: Uint8Array, e: ZipEntry): Promise<Uint8Array> {
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  if (dv.getUint32(e.offset, true) !== 0x04034b50) throw new Error("bad local header");
  const start = e.offset + 30 + dv.getUint16(e.offset + 26, true) + dv.getUint16(e.offset + 28, true);
  const data = raw.subarray(start, start + e.csize);
  if (e.method === 0) return data;
  if (e.method !== 8) throw new Error("compression not supported");
  const ds = new DecompressionStream("deflate-raw" as CompressionFormat);
  const buf = await new Response(new Blob([data as BlobPart]).stream().pipeThrough(ds)).arrayBuffer();
  return new Uint8Array(buf);
}

async function readUsdz(raw: Uint8Array): Promise<Read> {
  const found: Found = new Map();
  try {
    const entries = zipEntries(raw);
    if (!entries) throw new Error("not a zip");
    for (const info of entries.slice(0, 16)) {
      if (!info.name.toLowerCase().endsWith(".usda") || info.size > 4_000_000) continue;
      const t = new TextDecoder("utf-8").decode(await zipRead(raw, info));
      for (const rx of [USDA_META, USDA_STR])
        for (const m of t.matchAll(rx)) {
          let value = m[2];
          if (value.startsWith('"')) value = value.slice(1, -1);
          const k = m[1].toLowerCase();
          if (!found.has(k)) found.set(k, value);
        }
    }
  } catch { return [new Map(), null, null]; }
  let unit: string | null = null;
  const mpu = number(found.get("metersperunit"));
  if (mpu !== null) {
    const r = Math.round(mpu * 1e6) / 1e6;
    unit = r === 1 ? "m" : r === 0.01 ? "cm" : r === 0.001 ? "mm" : `${pyFloatRepr(mpu)} m`;
  }
  return [found, first(found, ["creator", ...APP]), unit];
}

function appRecord(name: string | null, found: Found): Software | null {
  let n = text(name) ?? first(found, APP);
  if (!n) return null;
  let version = first(found, APP_VERSION);
  const m = /^(.*?)[\s/v]+(\d+(?:\.\d+)+\S*)$/.exec(n);
  if (m && !version) { n = pyStrip(m[1]); version = m[2]; }
  const out: Software = { name: n };
  if (version) out.version = version;
  return out;
}

/** s3Dgraphy `placement_from`: the components the file makes true */
export function placementFrom(method: string | null, h: Record<string, number>): [Record<string, Said>, Record<string, string>] {
  const placement: Record<string, Said> = {};
  if (method === "lidar") {
    placement.scale = { origin: "prior", sensor: "lidar" };
    placement.levelling = { origin: "prior", sensor: "imu_gravity" };
    placement.orientation = { origin: "arbitrary" };
    placement.position = { origin: "arbitrary" };
  }
  if ("heading" in h) placement.orientation = { origin: "prior", sensor: "compass" };
  if ("latitude" in h && "longitude" in h) placement.position = { origin: "prior", sensor: "gnss" };
  const sources: Record<string, string> = {};
  for (const c of COMPONENTS) sources[`placement.${c}`] = c in placement ? FROM_FILE : TO_ASK;
  return [placement, sources];
}

/** s3Dgraphy `read_model_card`: what the FILE says about the model, as a partial card */
export async function readModelCard(raw: Uint8Array | ArrayBuffer | null, filename = "", mediaType = ""): Promise<ModelCard> {
  const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw ?? new ArrayBuffer(0));
  const fmt = kindOf(bytes, filename, mediaType);
  const [found, generator, unit] = fmt === "glb" ? readGlb(bytes) : fmt === "ply" ? readPly(bytes)
    : fmt === "usdz" ? await readUsdz(bytes) : [new Map() as Found, null, null] as Read;
  const card = emptyCard();
  card.format = fmt || null;
  card.unit = unit;
  card.file_hints = hints(found);
  const author = first(found, AUTHOR);
  if (author) {
    card.made_by = { name: author };
    const orcid = text(found.get("orcid"));
    if (orcid) card.made_by.orcid = orcid;
  }
  card.date = first(found, DATE);
  const device: Device = {};
  for (const [key, keys] of [["make", DEVICE_MAKE], ["model", DEVICE_MODEL]] as const) {
    const v = first(found, keys);
    if (v) device[key] = v;
  }
  card.device = Object.keys(device).length ? device : null;
  card.app = appRecord(generator, found);
  const said = [card.app?.name, card.device?.model, text(found.get("technique")), text(found.get("capturemode"))].filter((x) => !!x).join(" ");
  if (LIDAR_WORDS.test(said)) card.method = "lidar";
  const [placement, placeSources] = placementFrom(card.method, card.file_hints);
  card.placement = placement;
  const values: Record<string, unknown> = { made_by: card.made_by, date: card.date, method: card.method, device: card.device,
    app: card.app, software: null, unit: card.unit, represents: null };
  card.sources = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, truthy(v as Py) ? FROM_FILE : TO_ASK]));
  Object.assign(card.sources, placeSources);
  return card;
}

// ── 2 · the card into the graph ─────────────────────────────────────────────

export interface DeltaNode { id: string; node_type: string; name?: string; description?: string; data: Record<string, unknown> }
export interface DeltaEdge { id: string; source: string; target: string; edge_type: string }
export interface ModelCardDelta {
  ok: boolean;
  message: string;
  delta: { nodes: DeltaNode[]; edges: DeltaEdge[]; author?: string };
  model_id: string | null;
  acquisition_id: string | null;
  process_id: string | null;
  device_id: string | null;
  author_id: string | null;
  transform_id: string | null;
  /** the placement in force this delta WITHDRAWS (nothing measured any more) */
  withdrawn_id: string | null;
  warnings: string[];
}

interface GN { id: string; node_type?: string; name?: unknown; description?: unknown; data?: Record<string, unknown> | null; removed?: unknown; created_at?: unknown; created_by?: unknown }
interface GE { source: string; target: string; edge_type: string }
export interface CardGraph { nodes: GN[]; edges: GE[] }

const findNode = (g: CardGraph, id: unknown): GN | undefined =>
  id ? g.nodes.find((n) => n.id === id && !n.removed) : undefined;

const edge = (source: string, target: string, edgeType: string): DeltaEdge =>
  ({ id: `${source}__${edgeType}__${target}`, source, target, edge_type: edgeType });

function softwareList(r: Software | null): Software[] {
  if (!r || !text(r.name)) return [];
  const out: Software = { name: text(r.name)! };
  if (text(r.version)) out.version = text(r.version)!;
  return [out];
}

/** s3Dgraphy `editorial.normalize_orcid` (not `identity.ts`'s: that one keeps a wrong length) */
export function normalizeOrcidPy(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  let raw = pyStrip(pyStr(v)).replace(/^https?:\/\/(www\.)?orcid\.org\//i, "");
  raw = raw.replace(/[^0-9Xx]/g, "").toUpperCase();
  if (raw.length !== 16) return null;
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}`;
}

/** s3Dgraphy `dtc.devices.device_identity` */
export function deviceIdentity(o: { make?: unknown; model?: unknown; serial?: unknown }): Record<string, string> | null {
  const parts = [text(o.make), text(o.model), text(o.serial)];
  if (!parts.some(Boolean)) return null;
  const [make, model, serial] = parts;
  const key = "device|" + parts.map((p) => pySplit((p ?? "").toLowerCase()).join(" ")).join("|");
  const label = [make, model].filter(Boolean).join(" ") || serial!;
  const out: Record<string, string> = { id: `dev:${uuid5(DEVICE_NS, key)}`, label, distinguishes: serial ? "serial" : "make+model" };
  for (const [k, v] of [["make", make], ["model", model], ["serial", serial]] as const) if (v) out[k] = v;
  return out;
}

function authorPayload(madeBy: Person, graph: CardGraph | null, stamp: Record<string, unknown>): (DeltaNode & { _existing?: boolean }) | null {
  const name = text(madeBy.name);
  const orcid = normalizeOrcidPy(madeBy.orcid);
  if (!name && !orcid) return null;
  if (graph && orcid)
    for (const n of graph.nodes)
      if (!n.removed && n.node_type === "author" && normalizeOrcidPy((n.data ?? {}).orcid) === orcid)
        return { id: n.id, node_type: "author", data: {}, _existing: true };
  const nodeId = stableId("author", orcid || pySplit((name ?? "").toLowerCase()).join(" "));
  const data: Record<string, unknown> = { orcid: orcid || "noorcid", name: name || orcid, surname: text(madeBy.surname) || "nosurname", verified: false };
  if (!orcid) delete data.orcid;
  Object.assign(data, stamp);
  return { name: (name || orcid)!, data, node_type: "author", id: nodeId };
}

export interface CardDeltaOptions {
  checksum: string;
  url?: string | null;
  media_type?: string | null;
  filename?: string | null;
  name?: string | null;
  residency?: string;
  node_id?: string | null;
  /** who IMPORTS (created_by), not who made the model */
  author?: string | null;
  at?: string | null;
  graph?: CardGraph | null;
  /** why a withdrawal (its description) */
  reason?: string | null;
}

function valueOf(card: ModelCard, f: string): unknown {
  if (f.startsWith("placement.")) return card.placement[f.split(".", 2)[1]]?.origin ?? null;
  return (card as unknown as Record<string, unknown>)[f] ?? null;
}

/** s3Dgraphy `stored_sources`: `{field: file | declared}` for the fields the card says — `file` when its
 *  source says so, `declared` otherwise (a value nobody read from the file was said by whoever imports) */
export function storedSources(card: ModelCard, fields: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of fields) {
    if (!truthy(valueOf(card, f) as Py)) continue;
    out[f] = card.sources[f] === FROM_FILE ? FROM_FILE : DECLARED;
  }
  return out;
}

/** s3Dgraphy `build_model_card_delta`: the card and the file's digest as a delta */
export function buildModelCardDelta(cardIn: ModelCard | Record<string, unknown>, o: CardDeltaOptions): ModelCardDelta {
  const card = cardFromDict(cardIn);
  const checksum = pyStrip(pyStr(o.checksum ?? ""));
  const author = o.author ?? null, graph = o.graph ?? null;
  let at = o.at ?? null;
  const no = (message: string): ModelCardDelta => ({ ok: false, message, delta: { nodes: [], edges: [] }, model_id: null,
    acquisition_id: null, process_id: null, device_id: null, author_id: null, transform_id: null, withdrawn_id: null, warnings: [] });
  if (!checksum || o.checksum == null)
    return no("the model has no checksum: a resource pointing at bytes nobody can verify is what the asset layer exists to prevent");
  const method = card.method;
  if (method !== null && !(METHODS as readonly string[]).includes(method))
    return no(`unknown method ${pyRepr(method)}: it is one of ${tupleRepr(METHODS)}`);
  for (const [component, said] of Object.entries(card.placement)) {
    if (!(COMPONENTS as readonly string[]).includes(component))
      return no(`unknown component ${pyRepr(component)} of a placement: the components are ${tupleRepr(COMPONENTS)}`);
    const origin = said?.origin;
    if (origin !== null && origin !== undefined && !(ORIGINS as readonly unknown[]).includes(origin))
      return no(`unknown ${component} origin ${pyRepr(origin)}: it is one of ${tupleRepr(ORIGINS)}, or left out when nobody knows`);
    if (origin === "control")
      return no(`${component} origin 'control' on a card: there is no control set behind it. Placing by control points is a registration (build_photogrammetry_delta, absolute mode)`);
    // the node's own rule, checked here too: with nothing measured no node is built to refuse it
    const sensor = said?.sensor;
    if (sensor !== null && sensor !== undefined && (origin !== "prior" || !(PRIOR_SENSORS as readonly unknown[]).includes(sensor)))
      return no(`${component} sensor ${pyRepr(sensor)}: a sensor is said only for a prior, and it is one of ${tupleRepr(PRIOR_SENSORS)}`);
  }
  if (graph) for (const unit of card.represents)
    if (!findNode(graph, unit)) return no(`${pyRepr(unit)} is not a node of this graph: the model cannot represent it`);

  // the model id, and whether its placement in force is withdrawn: a withdrawal needs a birth stamp (it is
  // what puts it in force), so `at` is now when not given
  const modelId = o.node_id ? pyStr(o.node_id) : `model.${checksum.split(":").pop()!.slice(0, 12)}`;
  let transformId: string | null = null, withdrawnId: string | null = null;
  const origins: Record<string, unknown> = {};
  for (const c of COMPONENTS) origins[c] = card.placement[c]?.origin ?? null;
  // only a MEASURED component (a prior) writes a registration, as the photogrammetric landing
  const measured = Object.values(origins).some((v) => v !== null && v !== "arbitrary");
  let inForce: GN | undefined;
  if (graph && findNode(graph, modelId)) {
    const tid = registrationInForce(graph, modelId);
    inForce = tid ? graph.nodes.find((n) => n.id === tid) : undefined;
  }
  const withdrawing = !measured && !!inForce && measures(graph!, inForce.id);
  if (withdrawing && !at) at = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

  const stamp = { created_by: author, created_at: at };
  const notes: string[] = [];
  const nodes: DeltaNode[] = [];
  const edges: DeltaEdge[] = [];

  // the model
  const filename = o.filename ?? null;
  const stem = filename && filename.includes(".") ? filename.slice(0, filename.lastIndexOf(".")) : filename;
  const modelName = text(o.name) || text(stem) || `model ${modelId}`;
  nodes.push({ id: modelId, node_type: "resource", name: modelName,
    data: { url: o.url || checksum, checksum, residency: o.residency || "resident",
      media_type: o.media_type || MEDIA_TYPES[card.format || ""] || null, resource_type: "3d_model", dtc_kind: "mesh", ...stamp } });
  // the unit is a property of the file: on the resource, with or without a registration (node datamodel 1.6.91)
  if (card.unit) nodes[nodes.length - 1].data.unit = card.unit;
  const resourceSources = storedSources(card, RESOURCE_FIELDS);
  if (Object.keys(resourceSources).length) nodes[nodes.length - 1].data.field_sources = resourceSources;

  // the capture
  let acquisitionId: string | null = null, processId: string | null = null;
  const steps: string[] = [];
  if (method && method in CAPTURE_KIND) {
    acquisitionId = stableId("acquisition", "model-card", modelId);
    const app = softwareList(card.app);
    const acq: DeltaNode = { id: acquisitionId, node_type: "dtc_acquisition",
      name: (method === "lidar" ? "LiDAR scan" : "Photographic campaign") + (app.length ? ` · ${app[0].name}` : ""),
      description: `the capture of ${modelName}`,
      data: { dtc_kind: CAPTURE_KIND[method], technique: method === "lidar" ? "LiDAR" : "photogrammetry", ...stamp } };
    if (app.length) { acq.data.software = app; acq.data.tool = { ...app[0] }; }
    if (card.date) acq.data.date = card.date;
    nodes.push(acq);
    steps.push(acquisitionId);
  }

  // the process
  const software = softwareList(card.software);
  const processKind = card.process_kind || PROCESS_KIND[method || ""] || null;
  const needsProcess = !!(software.length || processKind) || (acquisitionId === null && (truthy(card.made_by as Py) || !!card.date || truthy(card.device as Py)));
  if (needsProcess) {
    processId = stableId("process", "model-card", modelId);
    const proc: DeltaNode = { id: processId, node_type: "dtc_process",
      name: software.length ? `${software[0].name} processing` : "the making of the model",
      description: `→ ${modelName}`, data: { ...stamp } };
    if (processKind) proc.data.dtc_kind = processKind;
    if (software.length) { proc.data.software = software; proc.data.tool = { ...software[0] }; }
    if (card.date && acquisitionId === null) proc.data.date = card.date;
    nodes.push(proc);
    if (acquisitionId) edges.push(edge(processId, acquisitionId, EDGE_HAD_INPUT));
    steps.push(processId);
  }
  if (steps.length) edges.push(edge(steps[steps.length - 1], modelId, EDGE_HAD_OUTPUT));

  // the device
  let deviceId: string | null = null;
  if (truthy(card.device as Py) && steps.length) {
    const identity = deviceIdentity({ make: card.device!.make, model: card.device!.model, serial: card.device!.serial });
    if (identity) {
      deviceId = identity.id;
      if (!graph || !findNode(graph, deviceId)) {
        const data: Record<string, unknown> = {};
        for (const k of ["make", "model", "serial"]) if (k in identity) data[k] = identity[k];
        data.distinguishes = identity.distinguishes;
        const kind = DEVICE_KIND[method || ""];
        if (kind) data.dtc_kind = kind;
        nodes.push({ id: deviceId, name: identity.label, description: "", data: { ...data, ...stamp }, node_type: "dtc_device" });
      }
      edges.push(edge(steps[0], deviceId, EDGE_ON_DEVICE));
    }
  } else if (truthy(card.device as Py)) notes.push("a device was said but no step was written to have happened on it: not recorded");

  // the maker
  let authorId: string | null = null;
  if (truthy(card.made_by as Py)) {
    const payload = authorPayload(card.made_by!, graph, stamp);
    if (payload) {
      authorId = payload.id;
      const existing = payload._existing;
      delete payload._existing;
      if (!existing) nodes.push(payload);
      for (const s of steps.length ? steps : [modelId]) edges.push(edge(s, authorId, EDGE_HAS_AUTHOR));
    }
  }

  // the placement
  const saidAny = Object.values(origins).some((v) => truthy(v as Py));
  if (!measured && !withdrawing) {
    if (inForce && saidAny)
      notes.push("nothing is measured (every component said is arbitrary): no registration is written; "
        + `the placement in force ${inForce.id} measures nothing already`);
    else if (saidAny)
      notes.push("nothing is measured (every component said is arbitrary): no registration is written"
        + (graph ? "" : " (without the graph, a placement in force cannot be withdrawn)"));
  }
  if (measured || withdrawing) {
    const sensors: Record<string, unknown> = {};
    for (const [c, s] of Object.entries(card.placement)) if (truthy(s?.sensor as Py)) sensors[c] = s!.sensor;
    const sortedRepr = (m: Record<string, unknown>): string =>
      `[${Object.keys(m).sort().map((k) => `(${pyRepr(k)}, ${pyRepr(m[k])})`).join(", ")}]`;
    let rtName: string, rtDescription: string;
    if (withdrawing) {
      withdrawnId = inForce!.id;
      transformId = stableId("registration", "model-card", modelId, "withdraws", withdrawnId);
      const oldStamp = pyBirthStamp(inForce!);
      const newStamp = pyBirthStamp({ data: { created_at: at } });
      if (newStamp === null)
        return no(`the withdrawal needs an ISO 8601 instant, not ${pyRepr(at)}: its birth stamp is what puts it in force`);
      if (oldStamp !== null && newStamp <= oldStamp)
        return no(`the withdrawal (${pyStr(at)}) is not later than the placement it withdraws (${withdrawnId}): it would not be in force`);
      const why = text(o.reason) || WITHDRAWAL_FIXED_WHY;
      const oldName = text(inForce!.name as Py);
      rtName = "Placement withdrawn (identity card)";
      rtDescription = `withdraws the placement ${withdrawnId}` + (oldName ? ` (${oldName})` : "")
        + `: ${why}. Nothing is measured; the withdrawn placement stays as provenance.`;
      notes.push(`nothing is measured: the placement in force ${withdrawnId} is withdrawn (it stays as provenance); the model is to be placed`);
    } else {
      transformId = stableId("registration", "model-card", modelId, sortedRepr(origins), sortedRepr(sensors));
      // the same placement said again AFTER another one (a withdrawal, a correction) is a new act: the old node
      // with this id is provenance and keeps its birth stamp, so it could not be in force again
      if (graph && graph.nodes.some((n) => n.id === transformId) && inForce && inForce.id !== transformId)
        transformId = stableId(transformId, "after", inForce.id);
      rtName = "Registration (identity card)";
      rtDescription = "the file's own frame, as the identity card declares it";
    }
    // RegistrationTransformNode's own rules, in its order
    const data: Record<string, unknown> = {};
    for (const c of COMPONENTS) {
      let origin = origins[c];
      if (typeof origin === "string") origin = pyStrip(origin) || null;
      if (origin !== null && origin !== undefined) data[`${c}_origin`] = origin;
      origins[c] = origin ?? null;
    }
    for (const c of COMPONENTS) {
      let sensor = sensors[c] ?? null;
      if (typeof sensor === "string") sensor = pyStrip(sensor) || null;
      if (sensor === null) continue;
      if (!(PRIOR_SENSORS as readonly unknown[]).includes(sensor))
        return no(`${c}_sensor ${pyRepr(sensor)}: a prior comes from ${PRIOR_SENSORS.join(", ")}`);
      if (origins[c] !== "prior")
        return no(`${c}_sensor ${pyRepr(sensor)} on a ${c} whose origin is ${pyRepr(origins[c])}: a sensor details a prior, and only a prior`);
      data[`${c}_sensor`] = sensor;
    }
    Object.assign(data, { rotation: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], translation: [0, 0, 0], scale: 1, crs: null, rms: null, residuals: {} }, stamp);
    // the raw values read from the file, beside the origins they make true, and the sources of the placement
    const raw: Record<string, unknown> = {};
    for (const k of RAW_KEYS) if (number(card.file_hints[k] as Py) !== null) raw[k] = card.file_hints[k];
    if (Object.keys(raw).length) data.raw_values = raw;
    const placeSources = storedSources(card, PLACEMENT_FIELDS);
    if (Object.keys(placeSources).length) data.field_sources = placeSources;
    nodes.push({ id: transformId, name: rtName, description: rtDescription, data, node_type: "registration_transform" });
    edges.push(edge(modelId, transformId, EDGE_HAS_TRANSFORM));
  }

  // what it represents
  for (const unit of [...new Set(card.represents)]) edges.push(edge(unit, modelId, EDGE_LINKED_RESOURCE));
  if (!card.represents.length) notes.push("the model represents no unit yet");

  const said = [acquisitionId ? "a capture" : null, processId ? "a process" : null, withdrawnId ? "a placement withdrawn" : transformId ? "a placement" : null,
    card.represents.length ? `${card.represents.length} units` : null].filter(Boolean).join(", ");
  return {
    ok: true, message: `${modelName} (${modelId}): ${said}`,
    delta: { nodes, edges, ...(author ? { author } : {}) },
    model_id: modelId, acquisition_id: acquisitionId, process_id: processId, device_id: deviceId, author_id: authorId,
    transform_id: transformId, withdrawn_id: withdrawnId, warnings: notes,
  };
}

// ── 3 · the card, read back from the graph ──────────────────────────────────

const dataOf = (n: GN | undefined): Record<string, unknown> => (n && n.data && typeof n.data === "object" ? n.data : {});

function firstSoftware(d: Record<string, unknown>): Software | null {
  const sw = d.software;
  if (Array.isArray(sw) && sw.length && isDict(sw[0])) return record({ name: sw[0].name, version: sw[0].version }) as Software | null;
  if (isDict(d.tool)) return record({ name: d.tool.name, version: d.tool.version }) as Software | null;
  return null;
}

/** s3Dgraphy `model_card_of`: the card of a model read from the graph; null when it is not there */
export function modelCardOf(g: CardGraph, modelId: string): ModelCard | null {
  const model = findNode(g, modelId);
  if (!model) return null;
  const sourcesOf = (target: string, t: string): string[] => g.edges.filter((e) => e.edge_type === t && e.target === target).map((e) => e.source);
  const targetsOf = (source: string, t: string): string[] => g.edges.filter((e) => e.edge_type === t && e.source === source).map((e) => e.target);
  const acquisitions: GN[] = [], processes: GN[] = [];
  for (const sid of sourcesOf(modelId, EDGE_HAD_OUTPUT)) {
    const step = findNode(g, sid);
    if (step?.node_type === "dtc_acquisition") acquisitions.push(step);
    else if (step?.node_type === "dtc_process") {
      processes.push(step);
      for (const iid of targetsOf(sid, EDGE_HAD_INPUT)) { const inp = findNode(g, iid); if (inp?.node_type === "dtc_acquisition") acquisitions.push(inp); }
    }
  }
  const acq = acquisitions[0], proc = processes[0];
  const card = emptyCard();
  const ad = dataOf(acq), pd = dataOf(proc), md = dataOf(model);
  let method: string | null = Object.entries(CAPTURE_KIND).find(([, v]) => v === ad.dtc_kind)?.[0] ?? null;
  if (method === null && proc) method = pd.dtc_kind === "photogrammetry" ? "photogrammetry" : "existing";
  card.method = method;
  card.date = text((truthy(ad.date as Py) ? ad.date : truthy(ad.taken_at as Py) ? ad.taken_at : pd.date) as Py);
  card.app = acq ? firstSoftware(ad) : null;
  card.software = proc ? firstSoftware(pd) : null;
  if (proc && truthy(pd.dtc_kind as Py) && pd.dtc_kind !== (PROCESS_KIND[method || ""] ?? null)) card.process_kind = pd.dtc_kind as string;

  outer: for (const step of [acq, proc].filter((s): s is GN => !!s)) {
    for (const did of targetsOf(step.id, EDGE_ON_DEVICE)) {
      const dev = findNode(g, did);
      if (dev) { const dd = dataOf(dev); card.device = record({ make: dd.make, model: dd.model, serial: dd.serial }) as Device | null; break; }
    }
    if (card.device) break outer;
  }

  for (const sid of [...[acq, proc].filter((s): s is GN => !!s).map((s) => s.id), modelId]) {
    const found = targetsOf(sid, EDGE_HAS_AUTHOR);
    if (found.length) {
      const who = findNode(g, found[0]);
      const wd = dataOf(who);
      const orcid = wd.orcid;
      card.made_by = { name: String((who && truthy(who.name as Py) ? who.name : wd.name) || "") };
      if (truthy(orcid as Py) && orcid !== "noorcid") card.made_by.orcid = orcid as string;
      break;
    }
  }

  // s3Dgraphy MICRO-COL3: the units VISIBLE in the model, one reading (visible-in.ts)…
  const represents: string[] = unitsVisibleIn(g as never, modelId).map((r) => r.unit);
  // …then what the card read before and that reading leaves out (another holder
  // of the model, a sample or a bag its document documents)
  for (const sid of sourcesOf(modelId, EDGE_LINKED_RESOURCE)) {
    const holder = findNode(g, sid);
    const nt = holder?.node_type;
    if (nt === "document") represents.push(...sourcesOf(sid, "has_documentation"));
    else if (nt === "representation_model")
      represents.push(...sourcesOf(sid, "has_representation_model").filter((u) => !["document", "EpochNode"].includes(findNode(g, u)?.node_type as string)));
    else if (holder) represents.push(sid);
  }
  card.represents = [...new Set(represents)];

  const tid = registrationInForce(g, modelId);
  const t = tid ? findNode(g, tid) : undefined;
  let td: Record<string, unknown> = {};
  // the unit: the resource's; else, in a graph written by dev242, the registration's raw values (the one in
  // force, else the latest saying one)
  let unitSource: unknown = null;
  card.unit = text(md.unit as Py);
  if (card.unit) unitSource = isDict(md.field_sources as Py) ? (md.field_sources as Record<string, unknown>).unit : null;
  else {
    const older = registrationsOn(g, modelId).filter((r) => r !== tid).map((r) => findNode(g, r)).filter((r): r is GN => !!r);
    for (const r of [...(t ? [t] : []), ...older.reverse()]) {
      const rd = dataOf(r);
      const raw = isDict(rd.raw_values as Py) ? rd.raw_values as Record<string, Py> : {};
      if (text(raw.unit)) {
        card.unit = text(raw.unit);
        unitSource = isDict(rd.field_sources as Py) ? (rd.field_sources as Record<string, unknown>).unit : null;
        break;
      }
    }
  }
  if (t) {
    td = dataOf(t);
    const raw = isDict(td.raw_values as Py) ? td.raw_values as Record<string, Py> : {};
    card.file_hints = {};
    for (const k of RAW_KEYS) { const v = number(raw[k]); if (v !== null) card.file_hints[k] = v; }
    for (const [component, origin] of Object.entries(placementOriginsOf(g, t.id))) {
      if (origin === null) continue;
      const said: Said = { origin };
      const sensor = td[`${component}_sensor`];
      if (truthy(sensor as Py)) said.sensor = sensor as string;
      card.placement[component] = said;
    }
  }
  const media = text(md.media_type as Py) ?? "";
  card.format = Object.entries(MEDIA_TYPES).find(([, v]) => v === media)?.[0] ?? null;
  // the sources the graph kept (the model's resource, the registration in force), else a reading
  const kept: Record<string, string> = {};
  for (const holder of [md, td]) {
    const said = holder.field_sources;
    if (isDict(said as Py)) for (const [k, v] of Object.entries(said as Record<string, unknown>))
      if ((STORED_SOURCES as readonly unknown[]).includes(v) && k !== "unit") kept[String(k)] = String(v);
  }
  if ((STORED_SOURCES as readonly unknown[]).includes(unitSource)) kept.unit = String(unitSource);
  const values: Record<string, unknown> = { made_by: card.made_by, date: card.date, method: card.method, device: card.device,
    app: card.app, software: card.software, unit: card.unit, represents: card.represents };
  for (const c of COMPONENTS) values[`placement.${c}`] = card.placement[c] ?? null;
  card.sources = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, truthy(v as Py) ? (kept[k] ?? FROM_GRAPH) : TO_ASK]));
  card.placed = isPlaced(g, modelId);
  card.withdrawn = placementWithdrawnOf(g, modelId);
  return card;
}

/** does this placement measure at least one component (`control` or `prior`, declared or deduced)? */
function measures(g: CardGraph, transformId: string): boolean {
  return Object.values(placementOriginsOf(g, transformId)).some((o) => o === "control" || o === "prior");
}

/** s3Dgraphy `_birth_stamp`, on an ISO 8601 text as Python's `datetime.fromisoformat` reads it (a trailing Z, a
 *  naive one taken as UTC); the attribute when `data` has none; null otherwise */
function pyBirthStamp(n: { data?: Record<string, unknown> | null; created_at?: unknown }): number | null {
  const raw = (n.data ?? {}).created_at || n.created_at;
  if (!raw) return null;
  return birthStamp({ id: "", data: { created_at: pyStr(raw as Py) } });
}

/** s3Dgraphy `placement_withdrawn_of`: the measured placement of a model that was WITHDRAWN, or null — the
 *  placement in force (the last added) measures nothing and an older one measured at least one component.
 *  `{placement, act, by, at, why}`. Read-only. */
export function placementWithdrawnOf(g: CardGraph, modelId: string): Withdrawn | null {
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const ranked = registrationsOn(g, modelId).map((id, i) => {
    const s = pyBirthStamp(byId.get(id)!);
    return { key: [s !== null ? 1 : 0, s ?? -Infinity, i] as [number, number, number], id };
  });
  if (!ranked.length) return null;
  ranked.sort((a, b) => a.key[0] - b.key[0] || (a.key[1] === b.key[1] ? 0 : a.key[1] < b.key[1] ? -1 : 1) || a.key[2] - b.key[2]);
  const act = byId.get(ranked[ranked.length - 1].id)!;
  if (measures(g, act.id)) return null;
  for (const older of ranked.slice(0, -1).reverse()) {
    if (!measures(g, older.id)) continue;
    const d = dataOf(act);
    const pick = (v: unknown, w: unknown): string | null => (truthy(v as Py) ? v : truthy(w as Py) ? w : null) as string | null;
    return { placement: older.id, act: act.id, by: pick(d.created_by, act.created_by), at: pick(d.created_at, act.created_at),
      why: text(act.description as Py) };
  }
  return null;
}

/** s3Dgraphy's fixed reason of a withdrawal, when the person wrote none (model_card.py) */
export const WITHDRAWAL_FIXED_WHY = "the identity card was corrected: nothing is measured";

/** MICRO-PT133 p.6 · the reason inside a withdrawal's description, as
 *  s3Dgraphy writes it («withdraws the placement <id> (<name>): <why>. Nothing
 *  is measured; …»): the person's words (`said`), or `fixed` when they wrote
 *  none (the page says it in the reader's language). A description of another
 *  shape is given back whole as `said`. Read-only: the description is s3Dgraphy's. */
export function withdrawalReason(g: CardGraph, w: Withdrawn): { said: string | null; fixed: boolean } {
  const d = w.why ?? "";
  if (!d) return { said: null, fixed: false };
  const oldName = text(g.nodes.find((n) => n.id === w.placement)?.name as Py);
  const head = `withdraws the placement ${w.placement}` + (oldName ? ` (${oldName})` : "") + ": ";
  const tail = ". Nothing is measured; the withdrawn placement stays as provenance.";
  if (!d.startsWith(head) || !d.endsWith(tail)) return { said: d, fixed: false };
  const why = d.slice(head.length, d.length - tail.length);
  return why === WITHDRAWAL_FIXED_WHY ? { said: null, fixed: true } : { said: why, fixed: false };
}

/** a card's values without the PyFloat marks (what a probe or a JSON reads) */
export const plainCard = (c: ModelCard): ModelCard => plain(c as unknown as Py) as ModelCard;
