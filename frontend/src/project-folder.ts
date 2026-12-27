/**
 * MICRO-LF3 p.4 · «COLLEGA LA CARTELLA DEL PROGETTO…» — the web with a study in a
 * folder.
 *
 * What a browser can do with a local folder (brain: *Dove vivono i file*, §3):
 *   · Chrome and Edge on a computer: `showDirectoryPicker` — the page reads the
 *     folder, and writes into it when the person allows (`mode: "readwrite"`);
 *     the handle is kept (IndexedDB) and on the way back the permission is asked
 *     again with one click;
 *   · Firefox and Safari on a computer: `<input type=file webkitdirectory>` — the
 *     folder read, for this session only, never written;
 *   · iPad: no reliable folder at all — the way is the room.
 *
 * The right folder is the PROJECT's, the one above `EM/`: the study's paths go
 * out of `EM/` (`../RB/…`). A person who chooses `EM/` itself is told so
 * (`chosenEM`). The em.json is looked for in `EM/` (or a numbered `06_EM/`, the
 * Basilica's tree), and a relative locator is read from that folder.
 *
 * The pure half (`indexFiles`, `lookup`, `chosenEM`, `emDirOf`, `capability`) is
 * checked by `scripts/check-where-files.mjs`; the rest touches the browser.
 */

/** what this browser can do with a folder */
export type FolderCapability = "readwrite" | "read" | "none";

export function capability(w: { showDirectoryPicker?: unknown; navigator?: { userAgent?: string; maxTouchPoints?: number } } | null,
                           input?: { webkitdirectory?: unknown } | null): FolderCapability {
  if (!w) return "none";
  const ua = w.navigator?.userAgent ?? "";
  const ipad = /iPad|iPhone/.test(ua) || (/Macintosh/.test(ua) && (w.navigator?.maxTouchPoints ?? 0) > 1);
  if (typeof w.showDirectoryPicker === "function") return "readwrite";
  if (ipad) return "none";
  return input && "webkitdirectory" in input ? "read" : "none";
}

/** the numbered or plain name of the EM folder (`EM`, `03_EM`, `06_EM`) */
export const EM_DIR = /^(\d{1,2}_)?EM$/i;

/** the files of a folder, by their path from it (`EM/x.em.json`, `RB/a.glb`) */
export type FolderIndex = Map<string, File | (() => Promise<File>)>;

/** from `webkitdirectory` files: `webkitRelativePath` is `<chosen>/<…>` */
export function indexFiles(files: ArrayLike<{ webkitRelativePath?: string; name: string }>): { name: string; index: FolderIndex } {
  const index: FolderIndex = new Map();
  let name = "";
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const rel = f.webkitRelativePath || f.name;
    const cut = rel.indexOf("/");
    if (!name) name = cut > 0 ? rel.slice(0, cut) : "";
    index.set(norm(cut > 0 ? rel.slice(cut + 1) : rel), f as unknown as File);
  }
  return { name, index };
}

const norm = (p: string): string => p.replace(/\\/g, "/").replace(/^\.\/+/, "").replace(/\/+/g, "/").normalize("NFC");

/** the person chose `EM/` itself (it holds an em.json and none of the project's
 *  other folders): say so, the project is the folder above */
export function chosenEM(name: string, index: FolderIndex): boolean {
  if (!EM_DIR.test(name)) return false;
  const top = new Set([...index.keys()].map((k) => k.split("/")[0]));
  const hasEmJson = [...index.keys()].some((k) => !k.includes("/") && /\.em\.json$/i.test(k));
  return hasEmJson && ![...top].some((t) => EM_DIR.test(t) || /^(\d{1,2}_)?(RB|SB|RM|GIS)$/i.test(t));
}

/** the EM folder inside the project folder (`EM`, else a numbered one), or "" */
export function emDirOf(index: FolderIndex): string {
  const top = [...new Set([...index.keys()].filter((k) => k.includes("/")).map((k) => k.split("/")[0]))];
  return top.find((t) => /^EM$/i.test(t)) ?? top.find((t) => EM_DIR.test(t)) ?? "";
}

/** a locator of the study (relative to its em.json, in EM/) → its path in the
 *  folder, or null when it is not a path the folder can hold */
export function folderPath(locator: string, emDir: string): string | null {
  let s = locator.trim();
  if (/^file:\/\//i.test(s)) return null;                         // an absolute path: another computer's
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s) || /^sha256:/i.test(s)) return null;
  if (s.startsWith("/") || /^[A-Za-z]:[\\/]/.test(s)) return null;
  s = norm(s);
  const parts = (emDir ? emDir.split("/") : []).concat(s.split("/"));
  const out: string[] = [];
  for (const p of parts) {
    if (!p || p === ".") continue;
    if (p === "..") { if (!out.length) return null; out.pop(); continue; }
    out.push(p);
  }
  try { return out.map((p) => decodeURIComponent(p)).join("/"); } catch { return out.join("/"); }
}

/** is the file there? (true / false; null: not a path the folder can answer) */
export function lookup(index: FolderIndex, emDir: string, locator: string): boolean | null {
  const p = folderPath(locator, emDir);
  if (p == null) return null;
  return index.has(p) || index.has(p.normalize("NFC"));
}

// ── the browser's half ──────────────────────────────────────────────────────

interface DirHandle {
  kind: "directory"; name: string;
  values(): AsyncIterable<{ kind: "file" | "directory"; name: string } & Record<string, unknown>>;
  queryPermission?(o: { mode: string }): Promise<string>;
  requestPermission?(o: { mode: string }): Promise<string>;
  getFileHandle?(name: string, o?: { create?: boolean }): Promise<{ createWritable(): Promise<{ write(d: unknown): Promise<void>; close(): Promise<void> }>; getFile(): Promise<File> }>;
  getDirectoryHandle?(name: string, o?: { create?: boolean }): Promise<DirHandle>;
}

export interface LinkedFolder {
  name: string;
  emDir: string;
  index: FolderIndex;
  /** the handle (showDirectoryPicker) — none with webkitdirectory */
  handle: DirHandle | null;
  writable: boolean;
}

let LINKED: LinkedFolder | null = null;
export const linkedFolder = (): LinkedFolder | null => LINKED;
export function setLinkedFolder(f: LinkedFolder | null): void { LINKED = f; }

/** walk a directory handle into an index (files read lazily) */
export async function indexHandle(h: DirHandle, limit = 50000): Promise<FolderIndex> {
  const index: FolderIndex = new Map();
  const walk = async (d: DirHandle, pre: string): Promise<void> => {
    for await (const e of d.values()) {
      if (index.size >= limit) return;
      if (e.name.startsWith(".")) continue;
      const rel = pre ? `${pre}/${e.name}` : e.name;
      if (e.kind === "directory") await walk(e as unknown as DirHandle, rel);
      else index.set(norm(rel), () => (e as unknown as { getFile(): Promise<File> }).getFile());
    }
  };
  await walk(h, "");
  return index;
}

const DB = "em-project-folder";
async function idb<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  if (typeof indexedDB === "undefined") return null;
  return new Promise((resolve) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore("h");
    open.onerror = () => resolve(null);
    open.onsuccess = () => {
      try {
        const tx = open.result.transaction("h", mode);
        const r = fn(tx.objectStore("h"));
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => resolve(null);
      } catch { resolve(null); }
    };
  });
}
export const rememberHandle = (h: DirHandle) => idb("readwrite", (s) => s.put(h, "last"));
export const rememberedHandle = () => idb<DirHandle>("readonly", (s) => s.get("last") as IDBRequest<DirHandle>);

/** a handle → the linked folder (asks the permission when `ask`) */
export async function fromHandle(h: DirHandle, ask: boolean): Promise<LinkedFolder | "needs_permission" | "denied"> {
  let state = (await h.queryPermission?.({ mode: "readwrite" })) ?? "granted";
  if (state !== "granted" && ask) state = (await h.requestPermission?.({ mode: "readwrite" })) ?? state;
  let writable = state === "granted";
  if (state !== "granted") {
    const r = (await h.queryPermission?.({ mode: "read" })) ?? "denied";
    if (r !== "granted") return ask ? "denied" : "needs_permission";
    writable = false;
  }
  const index = await indexHandle(h);
  return { name: h.name, emDir: emDirOf(index), index, handle: h, writable };
}

/** write the study back into the linked folder (`EM/<name>`) */
export async function writeInFolder(f: LinkedFolder, relPath: string, text: string): Promise<boolean> {
  if (!f.handle || !f.writable) return false;
  const parts = norm(relPath).split("/");
  let d: DirHandle = f.handle;
  for (const p of parts.slice(0, -1)) {
    if (!d.getDirectoryHandle) return false;
    d = await d.getDirectoryHandle(p, { create: false });
  }
  if (!d.getFileHandle) return false;
  const fh = await d.getFileHandle(parts[parts.length - 1], { create: true });
  const w = await fh.createWritable();
  await w.write(text);
  await w.close();
  return true;
}

/** the bytes of a locator from the linked folder, as a blob URL (the scene, the
 *  documents, the Archive ask the same function) — null when it is not there */
export async function blobUrlFor(locator: string): Promise<string | null> {
  const f = LINKED;
  if (!f) return null;
  const p = folderPath(locator, f.emDir);
  if (p == null) return null;
  const e = f.index.get(p);
  if (!e) return null;
  const file = typeof e === "function" ? await e() : e;
  return URL.createObjectURL(file);
}
