/**
 * MICRO-PT127 p.1 · THE COPY KEPT AT EACH SAVE (E.D., 26 Dec 2026: «Ok alle 5
 * domande» — the second question of MICRO-RIP3: «Vuoi che EMStudio cominci a
 * tenere una copia sua al salvataggio?»).
 *
 * Before a save writes over a file, the version that is on the disk now is put
 * away: ONE per file, in a folder of EMStudio's own (`<app data>/save-keep`),
 * never beside the file (which may be on OneDrive and would sync it). First the
 * copy, then the write. A file that does not read (cut in half, zeros, not
 * JSON) never replaces a good copy: the copy of the last good version stays.
 *
 * The folder holds `<key>.em.json` (the bytes as they were) and `index.json`
 * (`{files: {<key>: {path, name, at, size}}}`): the key is the digest of the
 * file's path, so the same file always finds its copy and two files never share
 * one. «Repair the file…» proposes it first; the Settings show it, with the
 * space it takes, and delete it.
 *
 * The disk is injected (`KeepIO`): Tauri's in main.ts, a Map in the checks.
 */
import { basename } from "./paths";
import { sha256Hex } from "./sha256";

export interface KeepIO {
  /** the folder, made when missing; null when there is none (the web) */
  dir: () => Promise<string | null>;
  /** the bytes of a file, null when it is not there */
  read: (path: string) => Promise<Uint8Array | null>;
  /** write a file of the folder, replacing it */
  write: (path: string, bytes: Uint8Array) => Promise<void>;
  remove: (path: string) => Promise<void>;
}

export interface KeptCopy { key: string; path: string; name: string; at: string; size: number }
export interface KeepIndex { files: Record<string, Omit<KeptCopy, "key">> }

export type KeepOutcome =
  | { kept: true; copy: KeptCopy }
  /** nothing on the disk yet (a new file): nothing to keep */
  | { kept: false; why: "new" }
  /** the file on the disk does not read: the good copy (if any) stays as it is */
  | { kept: false; why: "damaged"; previous: KeptCopy | null }
  /** no folder (the web: a save is a download, the old one stays in Downloads) */
  | { kept: false; why: "no-folder" };

const INDEX = "index.json";

/** the same file, the same key: the path as the app writes it (`/`-shaped),
 *  case kept (two files differing only in case are two files on Linux) */
export function keepKey(path: string): string {
  return sha256Hex(path.replace(/\\/g, "/").replace(/\/+$/, "")).slice(0, 24);
}

export function leafOf(path: string): string {
  return basename(path) || path;
}

/**
 * Does this read as an em.json? UTF-8 (a BOM allowed), JSON, an object with
 * its `graphs` (a container) or its `graph` (a single graph). Not the
 * repairer's full diagnosis (that is s3Dgraphy's, through the bridge): the
 * question here is only «is this a copy worth keeping instead of the last one».
 */
export function looksSound(bytes: Uint8Array): boolean {
  if (!bytes.length) return false;
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return false; }
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  let doc: unknown;
  try { doc = JSON.parse(text); } catch { return false; }
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) return false;
  const d = doc as Record<string, unknown>;
  const isObj = (v: unknown): boolean => !!v && typeof v === "object" && !Array.isArray(v);
  return isObj(d.graphs) || isObj(d.graph);
}

async function readIndex(io: KeepIO, dir: string): Promise<KeepIndex> {
  try {
    const b = await io.read(`${dir}/${INDEX}`);
    if (!b) return { files: {} };
    const j = JSON.parse(new TextDecoder().decode(b)) as KeepIndex;
    return j && typeof j.files === "object" && j.files ? j : { files: {} };
  } catch { return { files: {} }; }
}

async function writeIndex(io: KeepIO, dir: string, idx: KeepIndex): Promise<void> {
  await io.write(`${dir}/${INDEX}`, new TextEncoder().encode(JSON.stringify(idx, null, 1)));
}

/** the copy of a file, or null */
export async function keptFor(io: KeepIO, path: string): Promise<KeptCopy | null> {
  const dir = await io.dir();
  if (!dir) return null;
  const key = keepKey(path);
  const e = (await readIndex(io, dir)).files[key];
  return e ? { key, ...e } : null;
}

/** where a copy's bytes are */
export async function keptPath(io: KeepIO, key: string): Promise<string | null> {
  const dir = await io.dir();
  return dir ? `${dir}/${key}.em.json` : null;
}

/** every copy, the newest first */
export async function listKept(io: KeepIO): Promise<KeptCopy[]> {
  const dir = await io.dir();
  if (!dir) return [];
  const idx = await readIndex(io, dir);
  return Object.entries(idx.files).map(([key, e]) => ({ key, ...e })).sort((a, b) => b.at.localeCompare(a.at));
}

export function keptTotal(list: readonly KeptCopy[]): number {
  return list.reduce((n, c) => n + (c.size || 0), 0);
}

/**
 * BEFORE A SAVE: put away what is on the disk at `path` now. Called before the
 * write, never after; an error here throws (the caller decides whether to
 * write anyway — it asks the person).
 */
export async function keepBeforeSave(io: KeepIO, path: string, now: Date = new Date()): Promise<KeepOutcome> {
  const dir = await io.dir();
  if (!dir) return { kept: false, why: "no-folder" };
  const bytes = await io.read(path);
  if (!bytes) return { kept: false, why: "new" };
  const key = keepKey(path);
  const idx = await readIndex(io, dir);
  if (!looksSound(bytes)) {
    const e = idx.files[key];
    return { kept: false, why: "damaged", previous: e ? { key, ...e } : null };
  }
  await io.write(`${dir}/${key}.em.json`, bytes);
  const entry = { path, name: leafOf(path), at: now.toISOString(), size: bytes.length };
  idx.files[key] = entry;
  await writeIndex(io, dir, idx);
  return { kept: true, copy: { key, ...entry } };
}

/** delete one copy (the Settings) */
export async function removeKept(io: KeepIO, key: string): Promise<void> {
  const dir = await io.dir();
  if (!dir) return;
  await io.remove(`${dir}/${key}.em.json`);
  const idx = await readIndex(io, dir);
  delete idx.files[key];
  await writeIndex(io, dir, idx);
}
