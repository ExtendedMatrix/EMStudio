// User preferences, persisted in localStorage. Kept small and
// forward-compatible — today it holds the live-sync target (ADR-002); more
// sections (appearance, layout defaults…) can slot in later.

import { type SyncAccept, SYNC_ACCEPTS } from "./sync";
import { TILE_CACHE_MB } from "./tile-cache";

export interface SyncSettings {
  /** ws (local/plain) or wss (TLS). A browser can only be a WS *client*. */
  protocol: "ws" | "wss";
  host: string;
  port: number;
  /** which tool hosts the session; only "blender" (EMtools) is wired today */
  tool: string;
  /**
   * C2 · what this client ACCEPTS from the host: `nothing` | `selection` |
   * `everything`. One gate per tool, and it sits with whoever receives.
   *
   * It used to be a four-state DIRECTION that also held traffic back on the way
   * out, and that was the wrong place: a gate on the way out is invisible to
   * the other end — «has not sent» and «got lost» look identical — while a gate
   * on the way in is always declared by whoever closed it, because they can see
   * themselves closing it.
   *
   * Three values and not four: on the way IN, `off` and `send` were the same
   * fact, while a selection and a graph edit are different in kind — one moves
   * my viewport, the other CHANGES MY DOCUMENT.
   *
   * Persisted per user/browser, because it is a working arrangement ("today I
   * am alone on two screens", "today somebody else is in Blender"), and
   * `everything` is the default because it IS the behaviour that existed before
   * this control did.
   */
  accept: SyncAccept;
  /** P4.3 · the StratiGraph Server whose rooms this client can join. Configuration, not
   *  a secret: the URL and the room name are what you would write on a
   *  whiteboard. The TOKEN is not here on purpose — it lives in memory for the
   *  session, because a token on disk outlives the reason it was issued. */
  hubUrl: string;
  hubRoom: string;
  /** MICRO-BLEND-OFFICINA-2 · «Selezione sincronizzata con Blender»: the
   *  objects of a .blend opened as a folder follow Blender's selection and
   *  send theirs (on unless turned off) */
  blendSelection?: boolean;
  /** MICRO-PX8 · what Blender's graph is to EMStudio in a sidecar pairing:
   *  `file` — EMStudio keeps the graph: a snapshot of a graph already open
   *  here from a file is not opened over it, and the proxies Blender SENDS
   *  («Send to EMStudio», `proxies_sent`) enter that file's graph;
   *  `mirror` — its snapshot opens as «Blender (sync)».
   *  MICRO-PX10 (E.D., 4 Dec 2026: «EMStudio è il padrone del grafo; Blender
   *  è consumatore e contributore verticale») · absent = `file`, the default
   *  for whoever never chose; a choice is now written by name, both ways. */
  blenderGraph?: "mirror" | "file";
  /** MICRO-DOVE-CHI-MENU p.3/p.5 · the nodes this computer knows (Settings ▸
   *  Connections), `hubUrl` being the active one. Born from `hubUrl` for a
   *  settings file written before the list existed. */
  nodes: string[];
}

export interface DeveloperSettings {
  /** show node UUIDs (inspector, …) — noise for most users, off by default */
  showNodeIds: boolean;
}

export interface InteractionSettings {
  /** show a tooltip when hovering a connector (edge); on by default */
  edgeTooltips: boolean;
  /**
   * Documents must be named `D.<n>` (NAME1). ON by default, and relaxing it is
   * discouraged rather than forbidden.
   *
   * The reason it is a setting at all: an extractor's name derives from its
   * document's (`D.10` → `D.10.1`), so a free-form document name still works —
   * it just stops being readable as a reference. Off, a document is only
   * required to be unique and non-empty; duplicates and empties stay errors
   * either way.
   */
  strictDocumentNames: boolean;
  /** D3 (E.D., 4 Oct 2026) · photos of one camera further apart than this
   *  (minutes) are two sessions — two lots. 30 by default. */
  lotGapMinutes: number;
  /** D3 · fewer photos than this are files, not a lot worth proposing. 5. */
  lotMinPhotos: number;
  /** «Zoom to selection» (E.D., 5 Oct 2026): a node selected in another window
   *  (Inspector, lists, outline, search, DTC…) is framed in the graph window; a
   *  click on the graph itself never moves the view. On by default. */
  zoomToSelection: boolean;
  /** MICRO-ARCHIVIO-3 · over a node of the Chain, three lines (who, when,
   *  licence/embargo) instead of «‹name› [resource]». OFF by default: E.D.
   *  wants to try it before keeping it (§5 of «L'Archivio ripensato»). */
  dtcHoverCard: boolean;
  /** MICRO-V (E.D., 18 Nov 2026: «Disponi rispetta dove lascio i nodi») · a
   *  node dropped in the Matrix is an ORDER SUGGESTION: its place is written
   *  into the archival layout relative to the nearest node in the view (F(2)
   *  of MICRO-R), so the next «Disponi» keeps it beside that node. Off = the
   *  drop's delta written as it is (the behaviour before). On by default. */
  dropAsOrder: boolean;
  /** MICRO-PT115 §2 (E.D., 24 Dec 2026, PT107 question 1) · the Matrix of a
   *  graph nobody has arranged by hand recomposes by itself when its units or
   *  their relations change; from the first node moved by hand (or a file that
   *  came with a saved layout) «the place of a node is decided by the person».
   *  Never in a room. On by default. */
  autoCompose?: boolean;
  /** MICRO-UX2 p.22–24 (E.D., dev.163) · the Outliner lists the paradata groups
   *  of the graph itself and of the epochs (machinery: the graph's rights, an
   *  epoch's bounds). OFF by default: a unit's own group is always listed. */
  systemParadata?: boolean;
}

/**
 * Which model writes an AI draft (N8).
 *
 * Note what is NOT here: the API key. Everything in this interface is persisted
 * to localStorage, and a credential in localStorage is a credential in every
 * script that runs on the page. The key lives in the OS keychain and is reached
 * through the desktop shell (`tauri.ts`), never through Settings.
 */
export interface AiSettings {
  /** provider id understood by em-bridge's registry (`claude`, `echo`, …) */
  provider: string;
  /** optional model override; empty = the provider's own default */
  model: string;
  /** MICRO-AI1 · the address of an OpenAI-compatible server (`openai-compatible`:
   *  Ollama, llama.cpp, vLLM, LiteLLM, PSNC), e.g. `http://localhost:11434/v1`.
   *  Not a secret, so it is kept; em-bridge holds it in memory (`/set-llm-endpoint`). */
  baseUrl: string;
}

/**
 * Where the 3D lives (N9/N10).
 *
 * EMStudio does not embed a 3D engine and is not going to: the scenes are
 * ATON's, and Heriverse is the ATON web-app that reads this very graph. So the
 * only thing we need to know is the address of the server, and the reference —
 * a scene id, or a resource — comes from the graph. Empty `atonBase` means "not
 * configured", and an epoch3d embed then says so instead of failing silently.
 */
export interface IiifSettings {
  /** The IIIF Image API base of the deployment (`https://host/iiif/3`).
   *
   *  Configuration, never a stored fact: the identifier of an image is its own
   *  checksum, so only the HOST is unknown, and writing that host into a study
   *  would give every project a dead address the day the server moves. Empty
   *  means "no image service": thumbnails and the zoomable annotator fall back
   *  to what they did before, quietly. */
  base: string;
  /** Where "open in Mirador" went. UNREAD since MICRO-UN-POSTO (its one reader
   *  was the old Annotator's IIIF corner); kept so a saved settings file keeps
   *  its shape, and for the day Mirador returns in the Doc's «⋯». */
  mirador: string;
}

export interface ViewerSettings {
  /** ATON server root, e.g. `https://localhost:8083`. Empty = unconfigured. */
  atonBase: string;
  /** Where the Heriverse wapp is mounted under it (ATON wapps live at /a/…). */
  heriverseApp: string;
  /** MICRO-3DTILES · a whole glb over this many MB is not loaded by itself:
   *  the viewer asks, and proposes the tileset when there is one */
  lodLimitMB: number;
  /** …and a whole cloud over this many points */
  lodLimitPoints: number;
  /** the memory ceiling of a tileset's automatic refinement, MB; MICRO-ME1 ·
   *  0 = the machine's (`machineTilesMemory`, the field left empty) */
  tilesMemoryMB: number;
  /** MICRO-ERRORE-GEOMETRICO · the tilesets' screen-space error: the viewer's
   *  (true, the default: from the machine's profile and the frame's draw calls)
   *  or «Manuale», `tilesErrorPx` pixels — the person's choice only */
  tilesErrorAuto: boolean;
  tilesErrorPx: number;
  /** MICRO-MEMORIA-SESSIONE p.1 · the ceiling of what the scene holds (the
   *  models drawn, estimated before each is loaded), MB; 0 or absent = the
   *  machine's (a quarter of its memory, `sceneMemoryDefaultMB`) */
  sceneMemoryMB?: number;
  /** MICRO-OTTIMIZZA-3 · the ceiling of the tiles kept ON DISK (the browser's
   *  Cache Storage, `tile-cache.ts`), MB; 0 = no persistent cache */
  tileCacheMB: number;
  /** MICRO-SPAZIO-3D-2 · the Space's navigation, as Blender's Preferences ▸
   *  Input: «Emula mouse a 3 tasti» (Alt + left = middle), «Emula tastierino»
   *  (the top row's digits are the keypad's), «Auto Perspective», and what a
   *  left drag does («auto»: orbits until a middle button is seen) */
  emulate3Button: boolean;
  emulateNumpad: boolean;
  autoPerspective: boolean;
  /** MICRO-SPAZIO-3D-3 · «pan»: the left drag pans — macOS's three-finger
   *  drag arrives as a left drag, the same as one finger's */
  leftDrag: "auto" | "orbit" | "select" | "pan";
  /** PARTE 0b · two fingers orbit the other way round (off: as the left drag) */
  invertTrackpadOrbit?: boolean;
  /** MICRO-ME4 · the Space's tilesets fetched, decoded and drawn in a worker
   *  of their own (`tiles-remote.ts`); off by default — the first half of the
   *  Space in its own thread. Where the browser cannot, the page draws them. */
  spaceWorker?: boolean;
  /** MICRO-ME5 · the whole Space in that thread, as the person chose it ("on"/"off"); absent = the default of
   *  this machine (`spaceThreadDefault`: on on a Mac — the desktop app, Safari, Chrome —, off elsewhere) */
  spaceThread?: "on" | "off";
}

/** MICRO-3DTILES · the defaults of the three, MEASURED (the MICRO's report,
 *  `misura-soglia.txt`). A whole glb costs THREE TIMES its size in the page's
 *  memory (50–800 MB, constant): 200 MB → 600 MB, the most a tab carries
 *  comfortably next to the rest of the editor — and ~80 s on a 20 Mbit/s line.
 *  A cloud of the same cost is ~13 M points (16 B each: 10 M → 458 MB, 20 M →
 *  916 MB), so the round number below it. The tiles' ceiling is
 *  3DTilesRendererJS's own default (`LRUCache.maxBytesSize`, 0.4 GB). */
export const LOD_LIMIT_MB = 200;
export const LOD_LIMIT_POINTS = 10_000_000;
/** MICRO tileset dritto e nitido (E.D., 25 Oct 2026) · the tiles' ceiling is
 *  the MACHINE's: an eighth of its memory, between 256 MB and 2 GB — 1 GB on
 *  8 GB. The memory is the browser's `navigator.deviceMemory` (Chromium: GB,
 *  rounded, at most 8); where the engine does not say it (WebKit: the macOS
 *  desktop, Safari) 8 GB is taken, the least a Mac of these years has. The
 *  value is the field's in the Preferences. `TILES_MEMORY_MB_OLD` is the fixed
 *  ceiling of before: a settings file that holds it was saved with the
 *  default, not chosen, and reads as the machine's. */
export const TILES_MEMORY_MB_OLD = 400;
/** MICRO-ME1 (E.D., 1 Dec 2026) · what is known of the machine, for its ceiling */
export interface MachineMemoryInfo {
  /** the machine's memory as the bridge reads it (`/machine/memory`), MB */
  totalMb?: number | null;
  /** the browser's `navigator.deviceMemory`, GB (Chromium only: rounded, at most 8) */
  deviceMemoryGB?: number | null;
  /** the desktop app (its WebView is the one big page of the machine) */
  desktop?: boolean;
  /** a phone, a tablet, a headset (the hardware profile read from the machine) */
  mobile?: boolean;
}
/** how the machine's ceiling was reached: a quarter of the memory the bridge
 *  says (desktop), an eighth of it (a browser), an eighth of what the browser
 *  says, or the profile's prudent value (nobody says the memory) */
export type TilesCeilingHow = "desktop" | "bridge" | "browser" | "fallback";
/** …the prudent values, when the memory is not said: Safari and Firefox have
 *  no `deviceMemory`, and the desktop app asks the bridge, which may not have
 *  answered yet. 1 GB is what the ceiling was for every machine before. */
export const TILES_FALLBACK_MB = { desktop: 1024, web: 1024, mobile: 512 } as const;
/** MICRO-ME1 · the tiles' ceiling, the MACHINE's.
 *  · desktop app: a QUARTER of the memory the bridge reads, 1–4 GB — the app's
 *    WebView is the machine's one big page; the scene's whole ceiling is also
 *    a quarter (`memory-guard.ts`, 1–4 GB) and the tiles never get more than
 *    it leaves. A close view of the Basilica at DPR 2 asks ~2.2 GB: it fits
 *    from 16 GB up. 4 GB at most: WebKit's page and the GPU share the memory,
 *    and a scene over 4 GB is a tileset to make lighter, not a ceiling to raise.
 *  · a browser: an EIGHTH of the memory (the bridge's, when one answers; else
 *    `navigator.deviceMemory`), 256 MB – 2 GB — a tab is one among others.
 *  · nobody says: the profile's prudent value (`TILES_FALLBACK_MB`).
 *  A number alone is the old call (the browser's GB). */
export function machineTilesMemory(m?: MachineMemoryInfo | number | null): { mb: number; how: TilesCeilingHow; gb: number | null } {
  const info: MachineMemoryInfo = typeof m === "number" || m == null ? { deviceMemoryGB: m ?? undefined } : m;
  const navGb = typeof navigator !== "undefined" ? (navigator as { deviceMemory?: number }).deviceMemory : undefined;
  const dm = Number(info.deviceMemoryGB === undefined ? navGb : info.deviceMemoryGB);
  const total = Number(info.totalMb);
  if (info.desktop && Number.isFinite(total) && total > 0)
    return { mb: Math.max(1024, Math.min(4096, Math.round(total / 4))), how: "desktop", gb: Math.round(total / 1024) };
  if (Number.isFinite(total) && total > 0)
    return { mb: Math.max(256, Math.min(2048, Math.round(total / 8))), how: "bridge", gb: Math.round(total / 1024) };
  if (!info.desktop && Number.isFinite(dm) && dm > 0)
    return { mb: Math.max(256, Math.min(2048, Math.round(dm * 1024 / 8))), how: "browser", gb: dm };
  return { mb: TILES_FALLBACK_MB[info.desktop ? "desktop" : info.mobile ? "mobile" : "web"], how: "fallback", gb: null };
}
export function machineTilesMemoryMB(m?: MachineMemoryInfo | number | null): number {
  return machineTilesMemory(m).mb;
}
/** the ceiling a settings file held when nobody chose it: the default of
 *  before MICRO-ME1 on this engine (an eighth of the browser's memory, 8 GB
 *  when it does not say — 1 GB on WebKit) */
export const TILES_MEMORY_MB_DEFAULT_OLD = machineTilesMemoryMB();
/** MICRO-ME1 · the field's default: empty, the machine's */
export const TILES_MEMORY_MB = 0;

/** TRADUZIONI · «show the texts in…»: the language the texts of the GRAPH are
 *  shown in where a translation exists. "" = the interface language (the
 *  default: it starts from there). The originals are never changed by it. */
export interface TextSettings {
  displayLang: string;
}

/** IDENTITÀ · ORCID's own sign-in: the client registered at ORCID. The id is
 *  PUBLIC (it travels in the address bar); there is no secret, by design.
 *  ENTRARE DAL DESKTOP (3 Oct 2026): the default is EMStudio's client on
 *  orcid.org (`DEFAULT_ORCID_CLIENT_ID`, `orcid-signin.ts`); an EMPTY field
 *  means that default on orcid.org, and no client on the sandbox (a sandbox
 *  client is another registration, with another id). */
export interface IdentitySettings {
  orcidClientId: string;
  /** https://orcid.org, or https://sandbox.orcid.org */
  orcidBase: string;
}

/** MICRO-PERCORSI-WINDOWS p.4 · facts about THIS computer's disk, never the
 *  study's: an `onedrive://Dottorato Bucarest/…` of the data is under
 *  `~/Library/CloudStorage/OneDrive-CNR` on the Mac and `C:\Users\<u>\OneDrive -
 *  CNR` on Windows — the same study, two machines, two answers. Empty: the
 *  `onedrive://` files are «to be linked» («Find missing files…» says so). */
export interface FilesSettings {
  /** this computer's OneDrive folder, `/`-shaped (paths.ts) */
  onedriveRoot: string;
}

export interface Settings {
  identity: IdentitySettings;
  texts: TextSettings;
  sync: SyncSettings;
  developer: DeveloperSettings;
  interaction: InteractionSettings;
  ai: AiSettings;
  viewer: ViewerSettings;
  iiif: IiifSettings;
  files: FilesSettings;
}

const KEY = "emstudio.settings";

const DEFAULTS: Settings = {
  identity: { orcidClientId: "APP-DBYSPGP676HKN8OE", orcidBase: "https://orcid.org" },
  texts: { displayLang: "" },
  sync: { protocol: "ws", host: "localhost", port: 8788, tool: "blender",
          accept: "everything", hubUrl: "", hubRoom: "", nodes: [] },
  developer: { showNodeIds: false },
  interaction: { edgeTooltips: true, strictDocumentNames: true,
                 lotGapMinutes: 30, lotMinPhotos: 5, zoomToSelection: true, dtcHoverCard: false,
                 dropAsOrder: true, autoCompose: true },
  ai: { provider: "claude", model: "", baseUrl: "" },
  // No default host on purpose: a wrong one would look like a broken viewer.
  // The Heriverse deployment guide mounts the wapp at /a/heriverse.
  viewer: { atonBase: "", heriverseApp: "a/heriverse",
            lodLimitMB: LOD_LIMIT_MB, lodLimitPoints: LOD_LIMIT_POINTS, tilesMemoryMB: TILES_MEMORY_MB, tileCacheMB: TILE_CACHE_MB,
            tilesErrorAuto: true, tilesErrorPx: 16,
            emulate3Button: false, emulateNumpad: false, autoPerspective: true, leftDrag: "auto",
            invertTrackpadOrbit: false, spaceWorker: false },
  // No default base, for the same reason the ATON one has none: a wrong host
  // would look like a broken image service rather than an unconfigured one.
  iiif: { base: "", mirador: "https://projectmirador.org/embed/" },
  files: { onedriveRoot: "" },
};

/** Providers em-bridge registers (`tools/llm_provider.py`). `echo` is a real
 *  provider, not a mock: deterministic, keyless, and enough to exercise the
 *  whole generate → attribute → validate path without a network call. */
export const AI_PROVIDERS: { value: string; label: string }[] = [
  { value: "claude", label: "Claude (Anthropic)" },
  { value: "echo", label: "Echo — local trial, no key" },   // ALLOW-IT: a provider id/label pair, listed once and shown as-is
  // MICRO-AI1 · a model on this machine or on a project's server, without a node
  { value: "openai-compatible", label: "OpenAI-compatible model (Ollama, llama.cpp, vLLM…)" },   // ALLOW-IT: a provider id/label pair, listed once and shown as-is
  // MICRO-AI2 · the StratiGraph node EMStudio is connected to, asked by role
  { value: "stratigraph-node", label: "StratiGraph node (by role)" },   // ALLOW-IT: a provider id/label pair, listed once and shown as-is
];

/** MICRO-AI1 · the Qwen family is excluded from StratiGraph (E.D.): the bridge
 *  refuses it, Settings says so as soon as it is typed. Same test as
 *  `llm_provider.is_excluded_model`. */
export function isExcludedModel(model: string): boolean {
  const m = (model || "").trim().toLowerCase().split("/").pop() ?? "";   // paths:url — a model id, org/model
  return m.startsWith("qwen") || m.startsWith("qwq");
}

/** Sync targets. `enabled:false` entries render disabled — the host role is a
 *  role (ADR-002 §1); more hosts (EMStudio-desktop, StratiGraph Service) land
 *  later without a protocol change. MICRO-COR03: only what can be chosen is
 *  listed — the two «(soon)» rows are gone until they work. */
export const SYNC_TOOLS: { value: string; label: string; enabled: boolean }[] =
  [
    { value: "blender", label: "Blender · EM Tools", enabled: true },
  ];

function clone(s: Settings): Settings {
  return {
    sync: { ...s.sync, nodes: [...(s.sync.nodes ?? [])] },
    developer: { ...s.developer },
    identity: { ...s.identity },
    texts: { ...s.texts },
    interaction: { ...s.interaction },
    ai: { ...s.ai },
    viewer: { ...s.viewer },
    iiif: { ...s.iiif },
    files: { ...s.files },
  };
}

/**
 * C2 · a stored `direction` becomes an `accept`, reading the OLD value for what
 * it meant ON THE WAY IN.
 *
 * `off` and `send` both refused everything arriving; `receive` and `both` both
 * took it. So the four map onto two without guessing, and somebody who had
 * deliberately closed their gate does not find it open after an update — which
 * is the one way this rename could have gone wrong.
 *
 * (The Blender end cannot do this: a property registered on `bpy.types.Scene`
 * never appears in `scene.keys()`, even after being written — measured — so the
 * old value is simply unreachable there. Said in the report, not hidden.)
 */
function migrateSync(stored: Partial<SyncSettings> | undefined
                    ): Partial<SyncSettings> {
  const raw = { ...(stored ?? {}) } as Record<string, unknown>;
  // MICRO-DOVE-CHI-MENU p.5 · the saved nodes are a LIST now: the one node a
  // settings file of before held (`hubUrl`) is its first entry, and stays the
  // active one — nothing lost, nothing to set again
  if (!Array.isArray(raw.nodes)) {
    const one = typeof raw.hubUrl === "string" ? raw.hubUrl.trim().replace(/\/+$/, "") : "";
    raw.nodes = one ? [one] : [];
  }
  const old = raw.direction;
  delete raw.direction;
  if (typeof raw.accept === "string"
      && (SYNC_ACCEPTS as string[]).includes(raw.accept)) {
    return raw as Partial<SyncSettings>;
  }
  if (old === "off" || old === "send") raw.accept = "nothing";
  else if (old === "receive" || old === "both") raw.accept = "everything";
  return raw as Partial<SyncSettings>;
}

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return clone(DEFAULTS);
    const parsed = JSON.parse(raw) as Partial<Settings>;
    // merge onto defaults so a missing/renamed field never breaks startup
    return {
      identity: { ...DEFAULTS.identity, ...(parsed.identity ?? {}) },
      texts: { ...DEFAULTS.texts, ...(parsed.texts ?? {}) },
      sync: { ...DEFAULTS.sync, ...migrateSync(parsed.sync) },
      developer: { ...DEFAULTS.developer, ...(parsed.developer ?? {}) },
      interaction: { ...DEFAULTS.interaction, ...(parsed.interaction ?? {}) },
      ai: { ...DEFAULTS.ai, ...(parsed.ai ?? {}) },
      // MICRO-ME1 · a ceiling equal to a default of before was the default,
      // not a choice: it reads as the machine's (0)
      viewer: ((v) => (v.tilesMemoryMB === TILES_MEMORY_MB_OLD || v.tilesMemoryMB === TILES_MEMORY_MB_DEFAULT_OLD || !(Number(v.tilesMemoryMB) > 0)
        ? { ...v, tilesMemoryMB: 0 } : v))(
        { ...DEFAULTS.viewer, ...(parsed.viewer ?? {}) }),
      iiif: { ...DEFAULTS.iiif, ...(parsed.iiif ?? {}) },
      files: { ...DEFAULTS.files, ...(parsed.files ?? {}) },
    };
  } catch {
    return clone(DEFAULTS);
  }
}

let current: Settings = load();

export function getSettings(): Settings {
  return clone(current);
}

export function saveSettings(next: Settings): void {
  current = clone(next);
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* ignore quota / private-mode security errors */
  }
}

/** The live-sync endpoint from the current settings, e.g. ws://localhost:8788 */
export function getSyncUrl(): string {
  const s = current.sync;
  return `${s.protocol}://${s.host}:${s.port}`;
}

/** ATON root with no trailing slash, or "" when unconfigured. */
export function atonBase(): string {
  return current.viewer.atonBase.trim().replace(/\/+$/, "");
}

/** The IIIF Image API base, trimmed — or "" when there is no image service.
 *
 *  Every caller treats "" as "do what you did before this existed": no
 *  thumbnail, no zoomable image, no Mirador button. A missing service must
 *  degrade quietly, not produce a broken picture. */
/** this computer's OneDrive folder (`/`-shaped, no trailing `/`), or "" */
export function oneDriveRoot(): string {
  return current.files.onedriveRoot.trim().replace(/\\/g, "/").replace(/(.)\/+$/, "$1");
}

export function iiifBase(): string {
  return current.iiif.base.trim().replace(/\/+$/, "");
}

/** URL of a Heriverse SCENE — the app that reads an EM graph in 3D. */
export function heriverseSceneUrl(sceneId: string): string | null {
  const root = atonBase();
  if (!root || !sceneId) return null;
  const app = current.viewer.heriverseApp.trim().replace(/^\/+|\/+$/g, "");
  return `${root}/${app || "a/heriverse"}/?scene=${encodeURIComponent(sceneId)}`;
}

/** URL of ATON's single-item preview app for one 3D model (`?i=`). Accepts an
 *  absolute URL or a path relative to the ATON collection — ATON's own
 *  `resolveCollectionURL` handles both. */
export function atonPreviewUrl(item: string): string | null {
  const root = atonBase();
  if (!root || !item) return null;
  return `${root}/preview/?i=${encodeURIComponent(item)}`;
}

/** D3 · the lot thresholds as `sessionLots` takes them, from the settings
 *  (a value that is not a positive number falls back to the default). The lot
 *  stays a PROPOSAL to confirm whatever the thresholds are. */
export function lotThresholds(): { gapSeconds: number; minPhotos: number } {
  const i = current.interaction;
  const gap = Number(i.lotGapMinutes);
  const min = Math.round(Number(i.lotMinPhotos));
  return { gapSeconds: (Number.isFinite(gap) && gap > 0 ? gap : 30) * 60,
           minPhotos: Number.isFinite(min) && min >= 2 ? min : 5 };
}

/** MICRO-DOVE-CHI-MENU p.3 · the saved nodes, clean (no trailing slash, no
 *  doubles, the active one included). */
export function savedNodes(s: Settings = current): string[] {
  const clean = (u: string): string => u.trim().replace(/\/+$/, "");
  const all = [clean(s.sync.hubUrl), ...(s.sync.nodes ?? []).map(clean)];
  return all.filter((u, i) => u && all.indexOf(u) === i);
}
