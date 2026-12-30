// Native desktop file I/O, active only inside the Tauri shell
// (apps/desktop). In a plain browser `isTauri()` is false and every helper
// is a no-op / returns null, so main.ts falls back to the browser
// download + <input type=file> paths. Keeps all Tauri specifics in one
// place; nothing here executes at import time, so bundling into the
// browser single-file build is harmless.
import { open, save } from "@tauri-apps/plugin-dialog";
import { exists, mkdir, readDir, readFile, readTextFile, remove, stat, writeFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { appDataDir } from "@tauri-apps/api/path";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { invoke } from "@tauri-apps/api/core";
import { basename, dirname, toNative, toPosix } from "./paths";

// MICRO-PERCORSI-WINDOWS · THE BOUNDARY. Inside the app a path is `/`-shaped
// (`C:/Users/…` on Windows, see paths.ts); what the dialogs and the shell give
// is made so here (`picked`, `takeDesktopQueue`), and what goes to the disk is
// turned back here (`toNative`, every plugin-fs call and a dialog's
// `defaultPath`). Past MAX_PATH, plugin-fs relies on Rust's std, which on
// Windows adds the `\\?\` prefix itself (`maybe_verbatim`, since 1.58): known
// from std, NOT measured here (no Windows) — the Windows run is the test.
const picked = (p: unknown): string | null => {
  const one = Array.isArray(p) ? p[0] : p;
  return typeof one === "string" && one ? toPosix(one) : null;
};

// QOL1 · `.emj` is the native short extension for an em.json document; `.em.json`
// and `.json` stay accepted. The parser is content-based (header.format), so the
// extension only drives the pickers.
const EM_FILTERS = [
  { name: "Extended Matrix", extensions: ["emj", "em.json", "json"] },
];

// GraphML is only OPENED (E.D., 4 Oct 2026: read once into an em.json, never
// written again), so this filter belongs to `openGraphml` alone.
const GRAPHML_FILTERS = [
  { name: "yEd GraphML", extensions: ["graphml", "xml"] },
];

const TTL_FILTERS = [
  { name: "RDF Turtle", extensions: ["ttl"] },
];

const XLSX_FILTERS = [
  { name: "Excel workbook", extensions: ["xlsx"] },
];

/** True when running inside the Tauri webview (desktop app). */
export function isTauri(): boolean {
  return typeof (window as unknown as Record<string, unknown>)
    .__TAURI_INTERNALS__ !== "undefined";
}

/** Native "Open…" dialog → the picked file's absolute path + contents. */
export async function openEmJson(): Promise<
  { path: string; text: string } | null
> {
  const path = picked(await open({ multiple: false, filters: EM_FILTERS }));
  if (!path) return null;
  const text = await readTextFile(toNative(path));
  return { path, text };
}

/** QOL1 · read a specific em.json/.emj by absolute path — reopening a recent
 *  file on the desktop. `null` in a browser (no filesystem access by path). */
export async function readEmJsonPath(
  path: string,
): Promise<{ path: string; text: string } | null> {
  if (!isTauri()) return null;
  const text = await readTextFile(toNative(path));
  return { path: toPosix(path), text };
}

/** Overwrite an already-known file in place. */
export async function writeEmJson(path: string, text: string): Promise<void> {
  await writeTextFile(toNative(path), text);
}

/** SPAZIO · the bytes of a file beside the em.json — the glb of a reading of
 *  7–11 ott, read once to migrate it (nothing writes one any more). */
export async function readBinaryFile(path: string): Promise<Uint8Array> {
  return await readFile(toNative(path));
}

/** MICRO-SPAZIO-3D · a sketched proxy's glb beside the em.json (`proxies/…`):
 *  its folder made when missing, an existing file never overwritten. */
export async function writeBinaryFile(path: string, bytes: Uint8Array): Promise<void> {
  if (await exists(toNative(path))) throw new Error("a file is already there: not overwritten");
  const dir = dirname(path);
  if (dir && !(await exists(toNative(dir)))) await mkdir(toNative(dir), { recursive: true });
  await writeFile(toNative(path), bytes);
}

/** Native "Save As…" dialog → the chosen path (already written), or null.
 *  `defaultPath` is a bare file name, or a whole path when the dialog should
 *  open in a folder (the em.json proposed beside the GraphML it was read from). */
export async function saveAsEmJson(
  text: string,
  defaultPath: string,
): Promise<string | null> {
  const path = picked(await save({ defaultPath: toNative(defaultPath), filters: EM_FILTERS }));
  if (!path) return null;
  await writeTextFile(toNative(path), text);
  return path;
}

/** MICRO-MEMORIA-SESSIONE p.4 · the native «Save as» dialog alone → the chosen
 *  path, or null: the page decides what to write once it knows WHERE (the urls
 *  relative to the em.json are rewritten for another folder) */
export async function pickSaveEmJson(defaultPath: string): Promise<string | null> {
  return picked(await save({ defaultPath: toNative(defaultPath), filters: EM_FILTERS }));
}

/** Native folder picker → the chosen absolute path, or null.
 *
 * StratiMiner needs a FOLDER, and the path is all it needs: the bridge does the
 * reading, server-side. Handing the webview the files instead would mean
 * uploading a whole DosCo through the browser to reach a process running on the
 * same machine. Returns null outside Tauri — the browser has no folder picker
 * worth the name, so there the path is typed. */
export async function pickFolder(defaultPath?: string): Promise<string | null> {
  if (!isTauri()) return null;
  return picked(await open({ directory: true, multiple: false,
    ...(defaultPath ? { defaultPath: toNative(defaultPath) } : {}) }));
}

/** Native picker for an em_data.xlsx → the chosen path, or null.
 *
 * The PATH only, deliberately: the workbook is read by the bridge (openpyxl
 * lives there), so the contents never need to enter the webview. */
export async function pickXlsx(): Promise<string | null> {
  if (!isTauri()) return null;
  return picked(await open({ multiple: false, filters: XLSX_FILTERS }));
}

/** Native picker for a MAPPING SOURCE → the chosen path, or null.
 *
 * `extensions` comes from the library (`api.mapping_source_extensions`), so the
 * dialog offers exactly the files a mapping can describe — a filter written here
 * would be a second answer to "can this be a source?".
 *
 * The PATH only, like `pickXlsx`: the source is read by the BRIDGE (sqlite3,
 * openpyxl and the XML parser all live there), so its contents never enter the
 * webview. That is also why a browser `<input type=file>` cannot stand in for
 * this — it withholds the path by design.
 */
export async function pickSourceFile(extensions: string[]): Promise<string | null> {
  if (!isTauri()) return null;
  const filters = extensions.length
    ? [{ name: "Mapping source", extensions }]
    : undefined;
  return picked(await open({ multiple: false, filters }));
}

/** Native picker for ONE file on this computer → its path, or null.
 *
 * «Find here…» (relink a resource that is missing or an empty copy): the
 * resource's `url` becomes the chosen path, so only the PATH is wanted — like
 * `pickSourceFile`, and for the same reason a browser `<input type=file>`
 * cannot stand in (it withholds the path). No filter: the file may have been
 * renamed or converted; `defaultPath` opens where the project lives when it is
 * known. Returns null outside Tauri (the browser types the path) and on cancel.
 */
export async function pickFile(title: string, defaultPath?: string): Promise<string | null> {
  if (!isTauri()) return null;
  return picked(await open({ multiple: false, directory: false, title,
    ...(defaultPath ? { defaultPath: toNative(defaultPath) } : {}) }));
}

/** Native "Open…" dialog for a .graphml file → picked path + contents. */
export async function openGraphml(): Promise<
  { path: string; text: string } | null
> {
  const path = picked(await open({ multiple: false, filters: GRAPHML_FILTERS }));
  if (!path) return null;
  const text = await readTextFile(toNative(path));
  return { path, text };
}

/** Native "Save As…" dialog for a .ttl file → the chosen path (already
 *  written), or null if cancelled. */
export async function saveTtl(
  text: string,
  defaultName: string,
): Promise<string | null> {
  const path = picked(await save({ defaultPath: toNative(defaultName), filters: TTL_FILTERS }));
  if (!path) return null;
  await writeTextFile(toNative(path), text);
  return path;
}

/** MICRO-PL17 · a file a plugin's exporter made, saved where the person says
 *  (text or bytes; the filter is its extension). */
export async function saveExportFile(content: string | Uint8Array, defaultName: string): Promise<string | null> {
  const ext = /\.([A-Za-z0-9]+)$/.exec(defaultName)?.[1];
  const path = picked(await save({ defaultPath: toNative(defaultName), ...(ext ? { filters: [{ name: ext.toUpperCase(), extensions: [ext] }] } : {}) }));
  if (!path) return null;
  if (typeof content === "string") await writeTextFile(toNative(path), content);
  else await writeFile(toNative(path), content);
  return path;
}

/** MICRO-G-SCHEDE p.5 · the A4 of a sheet, saved where the person says (the
 *  system's «Save As…» already asked about a file that is there). */
export async function savePdf(bytes: Uint8Array, defaultName: string): Promise<string | null> {
  const path = picked(await save({ defaultPath: toNative(defaultName), filters: [{ name: "PDF", extensions: ["pdf"] }] }));
  if (!path) return null;
  await writeFile(toNative(path), bytes);
  return path;
}

/** MICRO-I-STAMPA-NEL-DESKTOP · the A4 printed by the system's dialog from a
 *  window of its own (main.rs `print_html`): in the WKWebView an iframe's
 *  `print()` does nothing. The dialog's «Save as PDF» is the desktop's PDF. */
export async function printHtml(html: string, title: string): Promise<void> {
  await invoke("print_html", { html, title });
}

/** MICRO-COR04 E5 · «One PDF per sheet» on the desktop: the A4's HTML printed
 *  by WebKit straight to `path` (main.rs `print_html_pdf`, macOS), no panel;
 *  answers once the file is written. */
export async function printHtmlPdf(html: string, path: string): Promise<void> {
  await invoke("print_html_pdf", { html, path: toNative(path) });
}

/** Set the OS window title (dirty-state indicator lives here on desktop). */
export async function setWindowTitle(title: string): Promise<void> {
  try {
    await getCurrentWindow().setTitle(title);
  } catch {
    /* not in Tauri, or title API unavailable — ignore */
  }
}

/** MICRO-PT157 · the main window asked to close (its button, Quit): `may` answers. A question
 *  that breaks closes: a window that cannot be closed is worse. (`allow-destroy`: the API
 *  closes the window itself, after the answer.) */
export async function beforeWindowCloses(may: () => Promise<boolean>): Promise<void> {
  try {
    const w = getCurrentWindow();
    if (w.label !== "main") return;
    await w.onCloseRequested(async (e) => {
      if (!(await may().catch(() => true))) e.preventDefault();
    });
  } catch { /* an older shell: it closes as before */ }
}

/**
 * Base URL of the GraphML transformer service (s3Dgraphy) the desktop app
 * should use. The Rust shell resolves it: a remote StratiGraph server if
 * `EM_TRANSFORMER_URL` is set, else the locally-spawned `em-bridge` sidecar.
 * Returns null in a plain browser (main.ts falls back to its own default).
 */
export async function transformerUrl(): Promise<string | null> {
  if (!isTauri()) return null;
  try {
    return await invoke<string>("transformer_url");
  } catch {
    return null;
  }
}

/**
 * MICRO-PL15 (W12) · the secret of the bridge's Python routes (`/py/*`): the
 * shell made it at launch and gave it to the sidecar it spawned. Null in a
 * plain browser (py-session.ts then looks for the dev one).
 */
export async function bridgeToken(): Promise<string | null> {
  if (!isTauri()) return null;
  try {
    return await invoke<string>("bridge_token");
  } catch {
    return null;
  }
}

// ── the LLM API key (N8) ─────────────────────────────────────────────────────
//
// Three calls, and note what is missing: there is no `getLlmKey`. The webview
// can set the key, clear it, and ask whether one exists — it can never read it
// back. That asymmetry is the whole design: the key lives in the OS keychain,
// the Rust shell injects it into em-bridge's environment, and nothing that runs
// in a browser context ever holds it. Which also means it cannot leak into
// em.json, localStorage, or a console log, because it is never there to leak.

/** What the UI may know about the key: never the key itself. */
export interface KeyStatus {
  /** a credential store answered */
  available: boolean;
  /** …and it holds a non-empty key */
  set: boolean;
  /** why not, when `available` is false — shown verbatim */
  detail: string;
}

/**
 * Is an API key stored in the OS keychain?
 *
 * Two flags, not one, because the failures are different. On Linux the Secret
 * Service is a running daemon, not a guarantee — a headless box or a locked
 * keyring means "no store here". Reporting that as `set: false` would tell the
 * user they have no key saved when this machine simply cannot save one, and
 * they would paste it again, and again.
 */
export async function llmKeyStatus(): Promise<KeyStatus> {
  if (!isTauri())
    return { available: false, set: false, detail: "browser" };
  try {
    return await invoke<KeyStatus>("llm_key_status");
  } catch (e) {
    return {
      available: false,
      set: false,
      detail: e instanceof Error ? e.message : String(e),
    };
  }
}

/** Store the key in the OS keychain and restart the bridge so it takes effect.
 *  Returns an error message, or null on success. */
export async function setLlmKey(key: string): Promise<string | null> {
  if (!isTauri()) return "no secure storage outside the desktop app";
  try {
    await invoke<boolean>("set_llm_key", { key });
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

/** MICRO-DOVE-CHI-MENU p.7 · install the signed update of release `tag` and
 *  restart (main.rs `update_install`). Returns an error message; on success
 *  the app restarts and nothing returns. */
export async function installUpdate(tag: string): Promise<string | null> {
  if (!isTauri()) return "updates are installed by the desktop app only";
  try {
    await invoke("update_install", { tag });
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

export async function clearLlmKey(): Promise<string | null> {
  if (!isTauri()) return "no secure storage outside the desktop app";
  try {
    await invoke<boolean>("clear_llm_key");
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

/**
 * Subscribe to the shell's "the bridge on :8765 is not mine" warning (K1).
 *
 * The desktop shell spawns the sidecar with the keychain key in its environment.
 * When the port is ALREADY taken — almost always a `./dev.sh` bridge left running —
 * the app cannot inject anything into that process, so GraphML keeps working while
 * generation answers "no API key". That combination is impossible to diagnose from
 * the UI, so the shell says it out loud and this hands it to the user.
 *
 * A no-op in the browser: there is no shell to hear it from.
 */
export async function onForeignBridge(
  handler: (message: string) => void,
): Promise<void> {
  if (!isTauri()) return;
  try {
    const { listen } = await import("@tauri-apps/api/event");
    await listen<string>("bridge-foreign", (event) => handler(String(event.payload)));
  } catch {
    // The event API is unavailable (an old shell): the shell's stderr line stays
    // the record. Not worth failing the app's boot over.
  }
}

/**
 * B2/B3 (s3Dgraphy#25) · what the shell kept for the page: files the OS or the
 * command line gave the app (`emstudio file.em.json`, a double click, «Open
 * With», `open -a EMStudio file.em.json`) and the bridge's launch notices (the
 * port taken, the one used). They arrive before the page listens, so the shell
 * KEEPS them and the page takes them when it is ready; the call empties the
 * queue. Empty in a browser.
 */
export async function takeDesktopQueue(): Promise<{ files: string[]; notices: string[] }> {
  if (!isTauri()) return { files: [], notices: [] };
  try {
    const q = await invoke<{ files: string[]; notices: string[] }>("take_desktop_queue");
    return { ...q, files: q.files.map(toPosix) };
  } catch {
    return { files: [], notices: [] };   // an older shell: nothing kept
  }
}

/** …and the nudge the shell sends when something is queued later (a file opened
 *  from Finder while the app runs, a second launch on Windows/Linux). */
export async function onDesktopQueue(handler: () => void): Promise<void> {
  if (!isTauri()) return;
  try {
    const { listen } = await import("@tauri-apps/api/event");
    await listen("desktop-queue", () => handler());
  } catch {
    // no event API: the queue is still taken once at boot
  }
}

/**
 * MICRO-OVERLAY-PER-FINESTRA p.0 · the desktop's detached windows. The shell
 * says the label of each one it opens (`detached-born`, in the order of the
 * `window.open` calls) and of each one the system closed (`detached-gone`);
 * the page closes one by its label — on macOS `window.close()` from the page
 * reaches nobody (wry has no `webViewDidClose`). No-ops in a browser.
 */
export async function onDetachedWindows(born: (label: string) => void, gone: (label: string) => void): Promise<void> {
  if (!isTauri()) return;
  try {
    const { listen } = await import("@tauri-apps/api/event");
    await listen<string>("detached-born", (e) => born(String(e.payload)));
    await listen<string>("detached-gone", (e) => gone(String(e.payload)));
  } catch {
    // an older shell: window.close() is all there is
  }
}
/** …and where the main and the detached windows are (logical points, the
 *  desktop's top-left origin): WKWebView's screenX/screenY are not. */
export async function windowFrames(): Promise<Array<{ label: string; x: number; y: number; w: number; h: number }>> {
  if (!isTauri()) return [];
  try {
    const v: unknown = await invoke("window_frames");
    return Array.isArray(v) ? v : [];   // an older shell, or a check's stand-in, answers otherwise
  } catch {
    return [];
  }
}
/** MICRO-PL09 p.0 · a palette's system window (the window «Colori»,
 *  «Vocabolari»): a child of the main window — always above it, moved with it
 *  (macOS). An older shell: nothing (the window stays a window of its own) */
export async function keepDetachedAbove(label: string): Promise<void> {
  if (!isTauri()) return;
  try { await invoke<boolean>("detached_keep_above", { label }); } catch { /* an older shell */ }
}
/** …brought in front, and inside a visible screen when it was off it */
export async function frontDetachedWindow(label: string): Promise<void> {
  if (!isTauri()) return;
  try { await invoke<boolean>("detached_front", { label }); } catch { /* an older shell */ }
}
export async function closeDetachedWindow(label: string): Promise<void> {
  if (!isTauri()) return;
  try {
    await invoke<boolean>("detached_close", { label });
  } catch {
    // an older shell
  }
}

/**
 * MICRO-TILESET-SHIFT-E-EPOCHE p.3 · the system's file drops. The shell takes
 * them (`dragDropEnabled`, tauri.conf.json) and says them to the webview the
 * pointer is over: `enter` (the paths), `over` (where), `drop` (the paths and
 * where), `leave`. Positions are PHYSICAL pixels from the webview's top-left;
 * paths come back `/`-shaped. A no-op in a browser (its HTML5 drop stays).
 */
export type DesktopDragEvent =
  | { type: "enter" | "drop"; paths: string[]; position: { x: number; y: number } }
  | { type: "over"; position: { x: number; y: number } }
  | { type: "leave" };
export async function onDesktopDragDrop(handler: (e: DesktopDragEvent) => void): Promise<boolean> {
  if (!isTauri()) return false;
  try {
    const { getCurrentWebview } = await import("@tauri-apps/api/webview");
    await getCurrentWebview().onDragDropEvent((ev) => {
      const p = ev.payload as { type: string; paths?: string[]; position?: { x: number; y: number } };
      const position = { x: Number(p.position?.x), y: Number(p.position?.y) };
      if (p.type === "enter" || p.type === "drop") handler({ type: p.type, paths: (p.paths ?? []).map(toPosix), position });
      else if (p.type === "over") handler({ type: "over", position });
      else handler({ type: "leave" });
    });
    return true;
  } catch {
    return false;   // an older shell, or no event API
  }
}
/** …and whether each dropped path is a folder (plugin-fs `stat`, allowed on
 *  every path in capabilities/default.json); null where the disk would not say. */
export async function pathIsDir(path: string): Promise<boolean | null> {
  if (!isTauri()) return null;
  try {
    return (await stat(toNative(path))).isDirectory;
  } catch {
    return null;
  }
}

/** Basename of an absolute path, for the window title / info bar. */
export function baseName(path: string): string {
  return basename(path) || path;
}

/** MICRO-E p.1 · File ▸ Porta dentro…: the system's selector, several files at
 *  once → their paths (posix). Null outside Tauri (the page's own picker) and on cancel. */
export async function pickFiles(title: string, defaultPath?: string): Promise<string[] | null> {
  if (!isTauri()) return null;
  const got = await open({ multiple: true, directory: false, title,
    ...(defaultPath ? { defaultPath: toNative(defaultPath) } : {}) });
  const list = (Array.isArray(got) ? got : got ? [got] : []).map((p) => picked(p)).filter((p): p is string => !!p);
  return list.length ? list : null;
}

/** MICRO-RIP3 · is there a file at this path? (the repaired file never
 *  overwrites one: `<name>_repaired_2.em.json` when the first is there).
 *  null outside Tauri. */
export async function pathExists(path: string): Promise<boolean | null> {
  if (!isTauri()) return null;
  try { return await exists(toNative(path)); } catch { return null; }
}

/** MICRO-RIP3 · the files of a folder with their modification time (newest
 *  first): the copies beside a damaged em.json, offered as the good one.
 *  [] outside Tauri or when the folder does not read. */
export async function filesBeside(dir: string): Promise<Array<{ name: string; path: string; mtime: number | null; size: number | null }>> {
  if (!isTauri()) return [];
  try {
    const out: Array<{ name: string; path: string; mtime: number | null; size: number | null }> = [];
    for (const e of await readDir(toNative(dir))) {
      if (!e.isFile || !e.name) continue;
      const path = `${toPosix(dir).replace(/\/+$/, "")}/${e.name}`;
      let mtime: number | null = null, size: number | null = null;
      try { const st = await stat(toNative(path)); mtime = st.mtime ? st.mtime.getTime() : null; size = st.size ?? null; } catch { /* unreadable: no date */ }
      out.push({ name: e.name, path, mtime, size });
    }
    return out.sort((a, b) => (b.mtime ?? 0) - (a.mtime ?? 0));
  } catch { return []; }
}

// ── MICRO-PT127 · EMStudio's own folder (the copy kept at each save, the work
// set aside when a room is repaired). Not beside the file: that may be on
// OneDrive, which would sync the copy and its conflicts with it.

/** `<app data>/<sub>` (made when missing), or null outside Tauri */
export async function emstudioDir(sub: string): Promise<string | null> {
  if (!isTauri()) return null;
  const base = toPosix(await appDataDir()).replace(/\/+$/, "");
  const dir = `${base}/${sub}`;
  if (!(await exists(toNative(dir)))) await mkdir(toNative(dir), { recursive: true });
  return dir;
}

/** the bytes of a file, or null when there is none (an error that is not «not there» throws) */
export async function readFileIfAny(path: string): Promise<Uint8Array | null> {
  if (!(await exists(toNative(path)))) return null;
  return await readFile(toNative(path));
}

/** write a file of EMStudio's own folder, replacing it (never used for a person's file) */
export async function writeOwnFile(path: string, bytes: Uint8Array): Promise<void> {
  const dir = dirname(path);
  if (dir && !(await exists(toNative(dir)))) await mkdir(toNative(dir), { recursive: true });
  await writeFile(toNative(path), bytes);
}

/** take away a file of EMStudio's own folder (a kept copy deleted from the Settings) */
export async function removeOwnFile(path: string): Promise<void> {
  if (await exists(toNative(path))) await remove(toNative(path));
}
