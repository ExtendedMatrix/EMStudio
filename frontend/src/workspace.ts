/**
 * WIN1 · the windowing model — workspaces + windows (Blender-like), the shell's
 * new switching layer that ABSORBS MODE1 (the old central-mode enum).
 *
 * A **window** is an area of a given `WindowType` with its own per-instance
 * state (so two Graph windows can hold different modes). A **workspace** is a
 * preset arrangement of windows, selected from the fixed leader bar. No free
 * tiling yet (DP-82 D4): presets + per-window transform only.
 *
 * This module is PURE UI STATE (never em.json): the session's arrangement, not
 * part of any document. `main.ts` reads it and mounts the existing editors
 * (canvas matrix/graph, narrative view, EM-Data table) — the windows reuse the
 * editors, they don't reimplement them.
 *
 * Checkpoint scope: the model + the active-workspace state + the preset list.
 * Each preset currently centres on ONE window (its `windowType`); the `Win`
 * shape is already per-instance so multi-window arrangements and the per-window
 * transform (WIN2) drop in without a model change.
 */

import type { ViewKind } from "./types";
import { windowIcon } from "./window-icons";
import { LAB, featureOn } from "./features";

/** The kinds of editor a window can host. DTC is a MODE of the graph window
 *  (WIN2), not a type of its own. */
export type WindowType =
  | "graph"
  | "narrative"
  | "table"
  // (MICRO-VIEWER-UNICO · "doc" is not a type any more: the Doc window's
  // reader and tracer are the Viewer's, its list the Tabular's, its card the
  // Inspector's. The string stays only as an ALIAS, read by `migrateWin` and
  // `loadCustom`: a saved Doc opens as a Viewer.)
  // WIN6 · the side panels became window types of their own: everything in the
  // shell is a window now, so anything can be tiled, resized and focused.
  | "emtree"
  // SHIFT-A · the OUTLINER is a window of its own (1 ott 2026). It was the
  // `nodelist` tab of the EMtree, and the two answer different questions:
  // EMtree «which graphs are open, with which sources», Outliner «what is in the
  // active graph». Four windows, four questions (with the Inspector «what is the
  // selection» and the Log «what happened»).
  | "outliner"
  | "inspector"
  // VIEWER · a preview surface: the resource the current element points at,
  // shown as itself. It PLACES nothing (no provider in RESOURCE_PROVIDERS), so
  // it carries no palette and no chevron.
  | "viewer"
  // W1 · STORAGE · where the bytes live. Its Modes are the BACKENDS (filesystem
  // and the room's S3 store, Samba/WebDAV conceivable) — the same shape as the
  // graph window's projections: one window, several ways of looking.
  | "storage"
  // (A2's ANNOTATOR is not a type any more: AUDIT N4 made the Doc window the
  // one tracer, and MICRO-UN-POSTO took its code away. The string stays only
  // as an ALIAS, read by `migrateWin` and `loadCustom`: a saved Annotator opens
  // a Doc.)
  // SHELF1 · THE WIDE LIST. The curated, savable list of resources a study
  // works from — a ShelfGraph, not a computed view of a folder's orphans.
  // (video editor: browser → SHELF → timeline.)
  | "shelf"
  // STUDY · what the canvas IS, as opposed to what a node is: the graph's name
  // and id, its propagative metadata (DP-65), the site position, the HDT-O
  // fields. It was the no-node branch of the INSPECTOR, which made a per-graph
  // panel live inside a per-node window — and ended it with "Select a node to
  // inspect it". A window of its own is the place that sentence was pointing at.
  | "study"
  // COLLEGARE · the INDEX of a story: its chapters, what still needs writing,
  // and the coverage — how much of the graph the story rests on. The left
  // column of the Narrative space; the page itself is the `narrative` window.
  | "narrative-index"
  // AUDIT N5 · THE CHRONOLOGY CHECK: the epochs and phases as bars on a time
  // axis, the overlaps with their delta and their remedies, the bounds table.
  // A window of its own and not a sheet of the Table: it draws an axis, it
  // offers remedies per overlap, and it is opened from four places (Tools, the
  // lane menu, the epoch's Inspector, the chronology warnings) next to the
  // Matrix it corrects.
  | "chronology"
  // SPAZIO · THE SCENA 3D: the representation models of an epoch and the
  // proxies of its units, in one orbitable scene, with the epoch selector it
  // shares with the Chronology (scrivania v11b, 30 set 2026).
  | "scene"
  // MICRO-G-SCHEDE · THE SCHEDA: the unit as its recording sheet, drawn from a
  // definition of stratigraph-templates (sheet.ts), its boxes the graph's
  | "sheet"
  // MICRO-PL25 (X5) · A PLUGIN'S DECLARATIVE PANEL (`panel@1`): ONE type for
  // every panel of every plugin, the panel in its state (`plugin.panel` =
  // `<plugin>/<panel>`) — the union stays closed (SPEC-plugin §3.3). Drawn by
  // the page from the plugin's fields; a plugin brings no HTML.
  | "plugin-panel"
  // MICRO-TIL002 (E.D., 20 Nov 2026) · PYTHON, as Blender has it: the Python
  // CONSOLE (it was a floating panel; `console-window.ts`) and the SCRIPT
  // EDITOR (`script-editor.ts`), two editors an area can be. «Run Script» runs
  // in the console's session and prints in it.
  | "console"
  | "script"
  // MICRO-MF01 · EMBARGO (functional-matrix): the Functional Matrix — the
  // functional units as braces in the lanes of the Matrix. Its metadata and
  // its surface exist only in the lab build (`LAB`), reached through
  // `featureOn("functional-matrix")`.
  | "functional-matrix"
  // MICRO-MF03 · EMBARGO (landscape-matrix): the Landscape Matrix — the highest
  // identities of the sites in the lanes of the container's horizons. Lab only.
  | "landscape-matrix"
  // MICRO-MF04 · EMBARGO (landscape-cube): the Cube — the real footprints of the
  // proxies stacked by horizon. Lab only.
  | "landscape-cube"
  // MICRO-MF07 · EMBARGO (functional-workspace): the Space as a PLAN BY HORIZON
  // (the cube's footprints from above, the lasso) and the PROPOSALS of
  // functional units (from the activities, from the AI). Lab only.
  | "functional-plan"
  | "functional-proposals"
  // MICRO-PT11 (E.D., 7 Dec 2026: «Landscape cube e Space plan non dovrebbero
  // essere viste speciali accorpate sotto un unico data cube?») · EMBARGO
  // (landscape-cube) · THE DATA CUBE: one window, three modes — the cube, the
  // plan by horizon, the exploded view (`WINDOW_MODES`). The four types above
  // it stay only as ALIASES, read by `migrateWin`: a saved Cube or plan opens
  // as a Data cube in its mode, a saved Pattern or Landscape Matrix as the
  // graph window on that tab, saved Proposals as the Review on «Proposals».
  | "data-cube";

/** A single window instance — its own id + type + type-specific state. */
export interface Win {
  id: string;
  type: WindowType;
  /** per-instance state (e.g. a graph window's matrix|graph|dtc mode). */
  state: Record<string, unknown>;
}

/** The mode of a graph window — WIN2's per-instance state. It IS a `ViewKind`:
 *  the window chooses which canvas projection it shows. */
export type GraphMode = ViewKind;

/** The modes a graph window offers, in header order. THE list: `main.ts` builds
 *  the menu from it and `winMode` validates against it, so a new projection is
 *  one entry here rather than two lists that can disagree (which is exactly how
 *  `multigraph` first shipped invisible to `winMode`). */
export const GRAPH_MODES: GraphMode[] = ["matrix", "graph", "dtc", "graphs"];

/** MICRO-PT32 (E.D., 11 Dec 2026: «paradata graph in cima all'elenco, prima del
 *  Matrix») · the order the MENUS show the modes in: the paradata graph first
 *  (the documentary plane: the graphs with their paradata), then the Matrix and
 *  the rest. `GRAPH_MODES` keeps its order because a window whose mode is
 *  unknown falls back to its FIRST entry (`winModeOf`), and that must stay the
 *  Matrix — the standard view of every graph window (DEV30 U6). */
export const GRAPH_MODES_MENU: GraphMode[] = ["graphs", ...GRAPH_MODES.filter((m) => m !== "graphs")];

/** The backends a Storage («File») window can show: the disk, the files of the
 *  active graph (MICRO-CONTENTS-2: «Dove sono i file» in a home of its own),
 *  and the room's S3 store
 *  (`s3Panel`: delivery, lots, derivation); and the study's ASSETS
 *  (MICRO-ARCHIVE-ASSET: Archive › Asset, the list with versions and textures,
 *  `assetListView`), and its QUEUE (MICRO-CODA-VISTA: Archive › Coda, one
 *  row per job, `queueView`). AUDIT C · it said «NOT connected
 *  (phase 2)», which stopped being true when the panel was implemented. */
// MICRO-F p.1 · «bucket»: Archive ▸ Files ▸ Bucket, the configured bucket read as
//  the disk is (`bucket-view.ts`), beside «Disco»
// MICRO-PT123 p.1 · the three tabs of Files first — «Disco», «Nella stanza» (`s3`, the
//  id kept: saved arrangements carry it), «Tutti i miei» (`mine`) — read from the
//  node, never from the bucket; «bucket» last, and only with Settings ▸ Advanced ▸
//  «The old view of the object store» on (`setModeGate`, p.7)
export const STORAGE_MODES = ["filesystem", "s3", "mine", "graphfiles", "assets", "documents", "queue", "bucket"] as const;
/** MICRO-PT123 p.1 · the three tabs of Archive ▸ Files, in order */
export const FILES_TABS = ["filesystem", "s3", "mine"] as const;

/** How a Viewer window shows its collection: one item at a time, or all of it.
 *  Same collection either way — the Mode is the reading, not the content. */
export const VIEWER_MODES = ["single", "gallery"] as const;

/** How a Shelf window shows the list. SHELF1 shipped the wide LIST (a row per
 *  resource, with its thumbnail); the TABLE is the same shelf read back from
 *  s3Dgraphy as rows — with the three columns only the library can answer
 *  (residence, role, mode). One window, two ways of looking, the same shape as
 *  the Storage window's backends: the table is not a second shelf. (RESOURCES,
 *  which was not the shelf at all, is the File window's «File del grafo» since
 *  MICRO-CONTENTS-2: one home for where the files are.) */
export const SHELF_MODES = ["list", "table"] as const;
/** MICRO-PT11 · the Data cube's modes: the cube (the Landscape cube of MF04),
 *  the plan by horizon (the Space of MF07), the exploded view (ES1's Shift +
 *  wheel made a mode of its own: the planes parted) */
// MICRO-PT33 (E.D., 11 Dec 2026: «Cube ed Exploded fanno lo stesso mestiere») ·
// one Cube, the distance of its planes by a cursor (landscape-cube.ts); a
// window saved «exploded» opens as the Cube with its planes parted
export const DATA_CUBE_MODES = ["cube", "plan"] as const;
export type DataCubeMode = (typeof DATA_CUBE_MODES)[number];
/** MICRO-PT11 · the views of a graph window that are TABS mounted over its
 *  Matrix (the window's mode stays `matrix` underneath): the key a saved
 *  layout or a model leaves in `state.view` for `main.ts` to take up */
export const GRAPH_TABS = ["landscape", "pattern"] as const;
export type GraphTab = (typeof GRAPH_TABS)[number];

/** The modes that are listed but cannot be entered yet, with the reason shown
 *  to whoever tries. Data, not an `if` in the header code. Empty since the
 *  Annotator's «mask» went with it (MICRO-UN-POSTO). */
export const DISABLED_MODES: Record<string, string> = {};

/**
 * U1 · THE mode registry: window type → the modes that type offers, in header
 * order. `main.ts` builds the Mode dropdown from this and `winModeOf` validates
 * against it, so adding a mode is ONE entry here — not a list plus a validator
 * plus a menu, three places free to disagree (which is exactly how `multigraph`
 * once shipped invisible to `winMode`).
 *
 * A type absent from this map simply has no Mode selector; nothing branches on
 * the type name to decide that.
 */
export const WINDOW_MODES: Partial<Record<WindowType, readonly string[]>> = {
  graph: GRAPH_MODES,
  storage: STORAGE_MODES,
  viewer: VIEWER_MODES,
  shelf: SHELF_MODES,
  // MICRO-PT11 · EMBARGO (landscape-cube) · the Data cube's three modes (lab)
  ...(LAB ? { "data-cube": DATA_CUBE_MODES } : {}),
};

/**
 * HDR1 · a workspace id is now just a string, because workspaces are no longer a
 * fixed set of three. They are TABS you pick from and can add to, the way
 * Blender's are: a few come with the app, the rest are yours.
 */
export type WorkspaceId = string;

export interface WorkspacePreset {
  id: WorkspaceId;
  /** i18n key for the tab label — built-ins only. */
  labelKey?: string;
  /** MICRO-PT150 · i18n key of a shorter name for the tab alone: menus, helps and
   *  the tooltip say the whole one (`labelKey`). */
  tabKey?: string;
  /** verbatim label — workspaces the user made carry their own name. */
  label?: string;
  /** a compact glyph for the tab. */
  icon: string;
  /** the window type this preset centres on. */
  windowType: WindowType;
  /** for a graph preset, the mode its FIRST window opens in. */
  graphMode?: GraphMode;
  /** built-ins cannot be deleted or renamed. */
  builtin?: boolean;
  /** i18n key of the one-line "what this arrangement is for" (tooltip). */
  hintKey?: string;
  /** The windows this tab opens with, and how they are arranged — applied the
   *  first time the tab is opened and never again (after that the arrangement is
   *  the user's). Absent = a single window of `windowType`. */
  arrangement?: Arrangement;
}

/**
 * ARRANGEMENTS · a tab IS a set of windows in a shape.
 *
 * Declared as data rather than written as a function per tab, because there are
 * six of them now and they differ only in which existing window types they place
 * and in what ratio. One builder reads this (`applyArrangement`), so a new tab is
 * an entry here — not a seventh layout function that can drift from the others.
 *
 * `win` names are LOCAL to the arrangement: the builder turns them into window
 * ids prefixed with the workspace, and reuses the workspace's first existing
 * window as the anchor so a tab that is re-seeded keeps its identity.
 */
export interface Arrangement {
  wins: Array<{
    name: string;
    type: WindowType;
    /** per-instance state, e.g. `{ mode: "dtc" }` for a graph window or
     *  `{ "mode.storage": "s3" }` for any other type — see `modeKey`, which
     *  is the one place that knows a graph's slot is the bare `mode`. */
    state?: Record<string, unknown>;
  }>;
  /** which window has the focus when the tab opens (default: the first) */
  active?: string;
  layout: ArrangementNode;
}

export type ArrangementNode =
  | { win: string }
  | { dir: "row" | "col"; ratio: number; a: ArrangementNode; b: ArrangementNode };

/** MICRO-SEG02 p.0 · SCRIPTING — «Che cosa può fare uno script con questo
 *  grafo?» The Script Editor on the left, the Python console under it, the
 *  Matrix on the right. The seventh built-in (after Schede) and the model of
 *  the «+» of MICRO-TIL002 (`WORKSPACE_TEMPLATES`). */
const SCRIPTING: WorkspacePreset = {
  id: "scripting", labelKey: "ws.scripting", hintKey: "ws.qScripting",
  icon: "⌨", windowType: "script", builtin: true,
  arrangement: {
    wins: [
      { name: "editor", type: "script" },
      { name: "console", type: "console" },
      { name: "canvas", type: "graph", state: { mode: "matrix" } },
    ],
    active: "editor",
    layout: { dir: "row", ratio: 0.55,
              a: { dir: "col", ratio: 0.62, a: { win: "editor" }, b: { win: "console" } },
              b: { win: "canvas" } },
  },
};

/**
 * MICRO-MF05 · EMBARGO (functional-workspace) · «FUNZIONALE» — «A che cosa
 * servivano, epoca per epoca?» The scrivania approved by E.D. («voglio tutta la
 * scrivania come me l'hai implementata, cubo incluso»), as two arrangements:
 *
 *   A · three views — the Matrix | the Functional Matrix | the Landscape
 *       Matrix (its area turns into the Cube and back), the Inspector and the
 *       coherence (the Table on «Issues») under them;
 *   B · zoom and cube — the Matrix | the Functional Matrix (its zoom from the
 *       room to the city), the Cube under them across, the Inspector and the
 *       coherence at the bottom.
 *
 * A is the tab; A and B are both models of the «+» (`WORKSPACE_TEMPLATES`):
 * the two layouts saved. Lab build only, with its switch: the types it places
 * (functional-matrix, landscape-matrix, landscape-cube) exist only there.
 */
const FUNCTIONAL_A: Arrangement = {
  // the Functional Matrix first: the ANCHOR (`windowType`) of the tab
  wins: [
    { name: "fm", type: "functional-matrix" },
    { name: "canvas", type: "graph", state: { mode: "matrix" } },
    { name: "land", type: "landscape-matrix" },
    { name: "inspector", type: "inspector" },
    { name: "coherence", type: "table", state: { "current.table.sheet": "Issues" } },
  ],
  active: "fm",
  layout: { dir: "col", ratio: 0.7,
            a: { dir: "row", ratio: 0.34, a: { win: "canvas" },
                 b: { dir: "row", ratio: 0.48, a: { win: "fm" }, b: { win: "land" } } },
            b: { dir: "row", ratio: 0.56, a: { win: "inspector" }, b: { win: "coherence" } } },
};
const FUNCTIONAL_B: Arrangement = {
  // the Functional Matrix first: the ANCHOR (`windowType`) of the tab
  wins: [
    { name: "fm", type: "functional-matrix" },
    { name: "canvas", type: "graph", state: { mode: "matrix" } },
    { name: "cube", type: "landscape-cube" },
    { name: "inspector", type: "inspector" },
    { name: "coherence", type: "table", state: { "current.table.sheet": "Issues" } },
  ],
  active: "fm",
  layout: { dir: "col", ratio: 0.76,
            a: { dir: "col", ratio: 0.55,
                 a: { dir: "row", ratio: 0.45, a: { win: "canvas" }, b: { win: "fm" } },
                 b: { win: "cube" } },
            b: { dir: "row", ratio: 0.56, a: { win: "inspector" }, b: { win: "coherence" } } },
};
/**
 * MICRO-MF07 (E.D., 22 Nov 2026: «Accetto la scrivania in tutte le sue parti»)
 * · THE DESK — the tab «Functional»: the Matrix narrow (the source of the
 * drags) | the Functional Matrix in the centre | the Space as a plan by
 * horizon above and the Cube below, on the right; at the bottom the
 * Proposals · the Inspector · the coherence (the Table on «Issues»). A and B
 * of MF05 stay as models of the «+».
 */
const FUNCTIONAL_DESK: Arrangement = {
  // the Functional Matrix first: the ANCHOR (`windowType`) of the tab
  wins: [
    { name: "fm", type: "functional-matrix" },
    { name: "canvas", type: "graph", state: { mode: "matrix" } },
    { name: "plan", type: "functional-plan" },
    { name: "cube", type: "landscape-cube" },
    { name: "proposals", type: "functional-proposals" },
    { name: "inspector", type: "inspector" },
    { name: "coherence", type: "table", state: { "current.table.sheet": "Issues" } },
  ],
  active: "fm",
  // MICRO-UX6 (E.D., 2 Dec 2026, p.61) · the plan by horizon UNDER the Matrix
  // («lo sposterei sotto la finestra graph»), the Cube beside the Functional
  // Matrix with the room of the whole column's top, the Proposals and the
  // warnings below, taller and wider («gli serve + spazio», «troppo stretto»),
  // the Inspector a column down to the bottom («funziona solo verticale»)
  layout: { dir: "row", ratio: 0.18,
            a: { dir: "col", ratio: 0.56, a: { win: "canvas" }, b: { win: "plan" } },
            b: { dir: "row", ratio: 0.74,
                 a: { dir: "col", ratio: 0.62,
                      a: { dir: "row", ratio: 0.6, a: { win: "fm" }, b: { win: "cube" } },
                      b: { dir: "row", ratio: 0.5, a: { win: "proposals" }, b: { win: "coherence" } } },
                 b: { win: "inspector" } } },
};
/** MICRO-UX6 · the desk as MF07 seeded it: a saved «Functional» with its shape
 *  (whatever the ratios) opens as the new desk once; a reshaped one is kept */
const FUNCTIONAL_DESK_MF07: Arrangement = {
  wins: FUNCTIONAL_DESK.wins, active: "fm",
  layout: { dir: "col", ratio: 0.68,
            a: { dir: "row", ratio: 0.2, a: { win: "canvas" },
                 b: { dir: "row", ratio: 0.52, a: { win: "fm" },
                      b: { dir: "col", ratio: 0.5, a: { win: "plan" }, b: { win: "cube" } } } },
            b: { dir: "row", ratio: 0.42, a: { win: "proposals" },
                 b: { dir: "row", ratio: 0.52, a: { win: "inspector" }, b: { win: "coherence" } } } },
};
/**
 * MICRO-PT11 (E.D., 7 Dec 2026: «procedi con tutto») · THE DESK TIDIED: the
 * Matrix narrow on the left, the whole column (the source of the drags) | the
 * graph window on its tab Pattern in the centre, the Data cube beside it (the
 * plan by horizon is one of its modes now) | the Review under them (the
 * warnings and the proposals, two tabs of one panel) | the Inspector a column
 * down to the bottom. The menu of the area: Data cube · Graph (Matrix /
 * Landscape Matrix / Pattern) · Review.
 */
const FUNCTIONAL_DESK_PT11: Arrangement = {
  // the graph window on Pattern first: the ANCHOR (`windowType`) of the tab
  wins: [
    { name: "fm", type: "graph", state: { mode: "matrix", view: "pattern" } },
    { name: "canvas", type: "graph", state: { mode: "matrix" } },
    { name: "cube", type: "data-cube", state: { "mode.data-cube": "cube" } },
    { name: "inspector", type: "inspector" },
    { name: "coherence", type: "table", state: { "current.table.sheet": "Issues" } },
  ],
  active: "fm",
  layout: { dir: "row", ratio: 0.18,
            a: { win: "canvas" },
            b: { dir: "row", ratio: 0.74,
                 a: { dir: "col", ratio: 0.62,
                      a: { dir: "row", ratio: 0.6, a: { win: "fm" }, b: { win: "cube" } },
                      b: { win: "coherence" } },
                 b: { win: "inspector" } } },
};
/**
 * MICRO-PT28 L (E.D., 9 Dec 2026: «Outliner e Inspector sempre impilati a
 * destra», 183 pp.6–7) · the Pattern desk of PT11 with the right column made
 * of the Outliner above and the Inspector below (the Outliner a third of the
 * height, as in the screenshots); the rest as PT11 laid it.
 */
const FUNCTIONAL_DESK_PT28: Arrangement = {
  wins: [
    { name: "fm", type: "graph", state: { mode: "matrix", view: "pattern" } },
    { name: "canvas", type: "graph", state: { mode: "matrix" } },
    { name: "cube", type: "data-cube", state: { "mode.data-cube": "cube" } },
    { name: "outliner", type: "outliner" },
    { name: "inspector", type: "inspector" },
    { name: "coherence", type: "table", state: { "current.table.sheet": "Issues" } },
  ],
  active: "fm",
  layout: { dir: "row", ratio: 0.18,
            a: { win: "canvas" },
            b: { dir: "row", ratio: 0.74,
                 a: { dir: "col", ratio: 0.62,
                      a: { dir: "row", ratio: 0.6, a: { win: "fm" }, b: { win: "cube" } },
                      b: { win: "coherence" } },
                 b: { dir: "col", ratio: 0.32, a: { win: "outliner" }, b: { win: "inspector" } } } },
};
/** MICRO-PT11 · the two models of MF05 with the PT11 windows: A's Functional
 *  Matrix and Landscape Matrix are graph windows on those tabs, B's Cube a
 *  Data cube */
const FUNCTIONAL_A_PT11: Arrangement = {
  ...FUNCTIONAL_A,
  wins: [
    { name: "fm", type: "graph", state: { mode: "matrix", view: "pattern" } },
    { name: "canvas", type: "graph", state: { mode: "matrix" } },
    { name: "land", type: "graph", state: { mode: "matrix", view: "landscape" } },
    { name: "inspector", type: "inspector" },
    { name: "coherence", type: "table", state: { "current.table.sheet": "Issues" } },
  ],
};
const FUNCTIONAL_B_PT11: Arrangement = {
  ...FUNCTIONAL_B,
  wins: [
    { name: "fm", type: "graph", state: { mode: "matrix", view: "pattern" } },
    { name: "canvas", type: "graph", state: { mode: "matrix" } },
    { name: "cube", type: "data-cube", state: { "mode.data-cube": "cube" } },
    { name: "inspector", type: "inspector" },
    { name: "coherence", type: "table", state: { "current.table.sheet": "Issues" } },
  ],
};
const FUNCTIONAL_ON: boolean = LAB && featureOn("functional-workspace");
// MICRO-PT32 (E.D., 9–11 Dec 2026, «posizione di Stratigrafia, Landscape,
// Pattern e HDT») · the desk is the PALIMPSEST («Palinsesto»): the works (the
// FunctionalUnitNodeGroup, its technical name unchanged) nested in time, with
// the patterns as their types. Only its label changed (`ws.functional`); the
// id stays «functional» (every saved desk is keyed by it).
const FUNCTIONAL: WorkspacePreset | null = FUNCTIONAL_ON ? {
  id: "functional", labelKey: "ws.functional", hintKey: "ws.qFunctional",
  icon: "{}", windowType: "graph", builtin: true,
  arrangement: FUNCTIONAL_DESK_PT28,
} : null;

/**
 * THE TABS ARE ARRANGEMENTS. All seven of them, one species (Scripting, the
 * seventh, since MICRO-SEG02).
 *
 * They used to be two species — four PHASES (`Documentation · Analysis ·
 * Comparisons · Output`) and two VIEWS (`IDE`, `Table`) with a hairline between
 * them — and the hairline was the tell: a bar that has to explain why two of its
 * items are different kinds of thing is answering two questions at once. E.D.'s
 * decision (2026-08-21): every tab is an arrangement of windows, the way a
 * Blender workspace is. So:
 *
 * * **IDE** stops being a tab of its own — it WAS the Graph arrangement, and it
 *   is now what the Graph tab opens: canvas, table underneath, panels beside;
 * * **Table** stops being a tab — a table is a WINDOW, and it lives in that
 *   arrangement (and in any other you put it in);
 * * **DTC** and **Annotator** become tabs, because both are places you work in
 *   for a while with a particular set of windows around you — which is exactly
 *   what a tab is now, and neither was reachable without rebuilding the layout
 *   by hand.
 *
 * The ids of the four that existed are UNCHANGED (`assets`, `canvas`,
 * `comparisons`, `narrative`): every saved arrangement, every persisted active
 * window and the tiling checks are keyed by them, and renaming an id to match a
 * label would reset the user's layouts for a word nobody sees. Labels are the
 * part that changed — and they are English by default now (see `i18n.ts`).
 */
/**
 * MICRO-PT28 L (E.D., 9 Dec 2026, 183 p.1 and p.8: the windows «disposte in
 * quel modo») · THE NEW DEFAULTS of Stratigraphy and Space. One rule for every
 * desk: the Outliner and the Inspector stacked in a column on the RIGHT (the
 * Outliner above, a third of the height). Proportions read from E.D.'s
 * screenshots (1680 px wide): Space = the Matrix on the left (48 % of the
 * left part), the 3D in the centre, the column from 81 %, the Table under the
 * Matrix and the 3D (13 % of the height); Stratigraphy = the Matrix wide on
 * the left and in the centre (79 %), the same column, the Table under the
 * Matrix (18 %). A saved arrangement the person reshaped is kept; one saved as
 * the old default was (whatever the ratios) opens as the new one once
 * (`LEGACY_SIGNATURES`, rev 8).
 */
const STRATIGRAPHY_PT28: Arrangement = {
  wins: [
    { name: "canvas", type: "graph", state: { mode: "matrix" } },
    { name: "outliner", type: "outliner" },
    { name: "inspector", type: "inspector" },
    { name: "units", type: "table", state: { "current.table.sheet": "Units" } },
  ],
  active: "canvas",
  layout: { dir: "row", ratio: 0.79,
            a: { dir: "col", ratio: 0.82, a: { win: "canvas" }, b: { win: "units" } },
            b: { dir: "col", ratio: 0.3, a: { win: "outliner" }, b: { win: "inspector" } } },
};
const SPACE_PT28: Arrangement = {
  wins: [
    { name: "scene", type: "scene" },
    { name: "outliner", type: "outliner" },
    { name: "models", type: "table", state: { "current.table.sheet": "Models" } },
    { name: "canvas", type: "graph", state: { mode: "matrix" } },
    { name: "inspector", type: "inspector" },
  ],
  active: "scene",
  layout: { dir: "row", ratio: 0.81,
            a: { dir: "col", ratio: 0.87,
                 a: { dir: "row", ratio: 0.48, a: { win: "canvas" }, b: { win: "scene" } },
                 b: { win: "models" } },
            b: { dir: "col", ratio: 0.32, a: { win: "outliner" }, b: { win: "inspector" } } },
};
/**
 * MICRO-PT32 (E.D., 11 Dec 2026, 05:58: «sì» to the three planes, three desks)
 * · STUDY SETUP — the documentary plane: the project (HC13), the study (HC9),
 * the heritage (HC1 / HDT), the documents, the paradata graph. The Study window
 * on the left (the study, the project, the HDT indicated and those computed
 * from the graph, the doors to the Shelf and the DTC), the graph window on the
 * paradata graph in the centre, the right column of every desk (PT28 L: the
 * Outliner above, a third of the height, the Inspector below).
 */
const STUDY_SETUP: Arrangement = {
  // the Study first: the ANCHOR (`windowType`) of the tab
  wins: [
    { name: "study", type: "study" },
    { name: "paradata", type: "graph", state: { mode: "graphs" } },
    { name: "outliner", type: "outliner" },
    { name: "inspector", type: "inspector" },
  ],
  active: "study",
  layout: { dir: "row", ratio: 0.79,
            a: { dir: "row", ratio: 0.36, a: { win: "study" }, b: { win: "paradata" } },
            b: { dir: "col", ratio: 0.3, a: { win: "outliner" }, b: { win: "inspector" } } },
};
const BUILTIN_WORKSPACES: WorkspacePreset[] = [
  // MICRO-PT32 · STUDY SETUP · «Che cosa studio, di quale bene, con quali
  // fonti?» The first of the three planes (Study setup · Stratigraphy ·
  // Palimpsest); a new id, so no saved arrangement is touched: a registry that
  // never knew it gets it seeded (`loadRegistry`), the person's stay as they were.
  {
    id: "setup", labelKey: "ws.setup", tabKey: "ws.setupTab", hintKey: "ws.qSetup",
    icon: "◎", windowType: "study", builtin: true,
    arrangement: STUDY_SETUP,
  },
  // COLLEGARE · FOUR SPACES, ONE PER ACTIVITY (E.D., 29 set 2026). Each answers
  // one question, and its windows are the ones that answer it; the tooltip of
  // the tab IS the question (`hintKey`). The ids are the ones every saved
  // arrangement is keyed by — only labels and arrangements changed (and
  // `migrateSavedArrangements` below says, line by line, what happens to a
  // saved one). The first window of each `wins` is the ANCHOR `applyArrangement`
  // reuses, so it is the type the workspace has always seeded (`windowType`).
  //
  // STRATIGRAFIA · «Cosa c'è, in che ordine, e regge?» It starts COMPLETE: the
  // Matrix above the warnings table, because shrinking or closing the bottom
  // panel is a gesture, and mounting it by hand is a setup.
  {
    id: "canvas", labelKey: "ws.stratigraphy", hintKey: "ws.qStratigraphy",
    icon: "▦", windowType: "graph", graphMode: "matrix", builtin: true,
    arrangement: STRATIGRAPHY_PT28,
  },
  // FONTI · «Da dove viene questo dato?» MICRO-VIEWER-UNICO (E.D., 20 Oct
  // 2026): the documents are the Tabular's sheet (sorted and filtered by
  // column), the one you look at, annotate and extract from is the VIEWER, the
  // Matrix under it, and the Inspector — the document's fields and its
  // extractions live there. The Doc window that did all four is gone.
  {
    id: "provenance", labelKey: "ws.sources", hintKey: "ws.qSources",
    icon: "⌖", windowType: "viewer", builtin: true,
    arrangement: {
      wins: [
        { name: "viewer", type: "viewer" },
        { name: "outliner", type: "outliner" },
        // DEV30 U6 · the standard view of every graph window is the Matrix
        { name: "graph", type: "graph", state: { mode: "matrix" } },
        { name: "inspector", type: "inspector" },
      ],
      active: "viewer",
      // MICRO-OUTLINER-UNICO · the Outliner on the left (its «Documents» are
      // the list the Documents sheet was here), the Viewer, then the Matrix and
      // the Properties down to the bottom
      layout: { dir: "row", ratio: 0.17, a: { win: "outliner" },
                b: { dir: "row", ratio: 0.74,
                     a: { dir: "row", ratio: 0.56, a: { win: "viewer" }, b: { win: "graph" } },
                     b: { win: "inspector" } } },
    },
  },
  // CONTENUTI · «Quali file ho, e cosa è diventato documento?» NO Inspector: a
  // file is not a node yet. The Storage carries its own card instead — the
  // document picked in the DTC, its stamped files, how many readings it has.
  {
    id: "assets", labelKey: "ws.contents", hintKey: "ws.qContents",
    icon: "⌵", windowType: "storage", builtin: true,
    arrangement: {
      wins: [
        { name: "files", type: "storage", state: { "mode.storage": "filesystem" } },
        // MICRO-OUTLINER-UNICO · the one Outliner where the EMtree was
        { name: "outliner", type: "outliner" },
        { name: "shelf", type: "shelf" },
        // MICRO-CONTENTS-3 F1 F2 F18 · the chain of the files: a graph window on
        // the DTC — MICRO-PT4 · a graph window with its tabs, on the tab DTC (the
        // Chain as a type of window is gone)
        // MICRO-PT6 (E.D., 7 Dec 2026) · ONLY HERE the other tabs are hidden: the
        // Archive's «giusto solo DTC» (`chain` keeps the head without views)
        { name: "chain", type: "graph", state: { mode: "dtc", chain: true } },
      ],
      active: "files",
      // MICRO-ARCHIVIO-2 · V3 = «sotto la finestra File» (E.D., 27 Oct 2026):
      // the Shelf under the File window, its right half for the previews; the
      // EMtree alone on the left, the Chain on the right
      layout: { dir: "row", ratio: 0.18,
                a: { win: "outliner" },
                b: { dir: "row", ratio: 0.66,
                     a: { dir: "col", ratio: 0.6, a: { win: "files" }, b: { win: "shelf" } },
                     b: { win: "chain" } } },
    },
  },
  // NARRATIVA · «Come lo racconto, e su cosa poggia?» The Index, the page (which
  // is the reader: its tools are in the Inspector), and the Matrix that follows
  // the chapter above the Inspector.
  {
    id: "narrative", labelKey: "ws.narrative", hintKey: "ws.qNarrative",
    icon: "❧", windowType: "narrative", builtin: true,
    arrangement: {
      wins: [
        { name: "story", type: "narrative", state: { "current.reading": "write" } },
        { name: "index", type: "narrative-index" },
        { name: "outliner", type: "outliner" },
        // MICRO-SEG26 · the 3D that accompanies the text: a Space window (the
        // same engine and the same scene as the Space's) that follows the
        // active block (`follow: "narrative"`)
        { name: "scene", type: "scene", state: { follow: "narrative" } },
        { name: "canvas", type: "graph", state: { mode: "matrix" } },
        { name: "inspector", type: "inspector" },
      ],
      active: "story",
      // MICRO-OUTLINER-UNICO · the left column is the story's Index above the
      // Outliner; the Matrix and the Properties side by side, down to the bottom.
      // MICRO-SEG26 (E.D., 22 Nov 2026: «in Narrative non c'è un modello 3D che
      // accompagni il testo») · the Matrix's area is split top / bottom: the 3D
      // above, the Matrix under it — both follow the block, both in sight (a tab
      // would hide one of the two); the area changes type or closes as any other
      layout: { dir: "row", ratio: 0.18,
                a: { dir: "col", ratio: 0.45, a: { win: "index" }, b: { win: "outliner" } },
                b: { dir: "row", ratio: 0.52, a: { win: "story" },
                     b: { dir: "row", ratio: 0.55,
                          a: { dir: "col", ratio: 0.55, a: { win: "scene" }, b: { win: "canvas" } },
                          b: { win: "inspector" } } } },
    },
  },
  // SPAZIO · «Dove sta, e che forma ha in ogni epoca?» (scrivania v11b, 30 set
  // 2026). The Scena 3D above the Table on the sheet «Modelli e proxy» — what
  // is there and what is missing — then the Matrix and the Inspector: a unit
  // picked in the scene is the unit of all four.
  {
    id: "space", labelKey: "ws.space", hintKey: "ws.qSpace",
    icon: "◈", windowType: "scene", builtin: true,
    arrangement: SPACE_PT28,
  },
  // SCHEDE · «Che cosa dice la scheda di questa unità?» (MICRO-G-SCHEDE, E.D.,
  // 17 Nov 2026). The Outliner on the left (a unit picked = the sheet shows
  // it), the Scheda in the middle, two small windows on the right that follow
  // the SAME unit — its proxy in the Space, its neighbourhood in the Matrix
  // (`follow: "neighbourhood"`: framed with the units it touches) — and the
  // unit's photographs and documents below (the Viewer of the node, MICRO-B).
  {
    id: "sheets", labelKey: "ws.sheets", hintKey: "ws.qSheets",
    icon: "▤", windowType: "sheet", builtin: true,
    arrangement: {
      wins: [
        { name: "sheet", type: "sheet" },
        { name: "outliner", type: "outliner" },
        { name: "scene", type: "scene" },
        { name: "canvas", type: "graph", state: { mode: "matrix", follow: "neighbourhood" } },
        { name: "viewer", type: "viewer", state: { follow: "unit-media" } },
      ],
      active: "sheet",
      layout: { dir: "row", ratio: 0.16, a: { win: "outliner" },
                b: { dir: "col", ratio: 0.74,
                     a: { dir: "row", ratio: 0.66, a: { win: "sheet" },
                          b: { dir: "col", ratio: 0.5, a: { win: "scene" }, b: { win: "canvas" } } },
                     b: { win: "viewer" } } },
    },
  },
  // SCRIPTING · «Che cosa può fare uno script con questo grafo?» (MICRO-SEG02
  // p.0, E.D., 20 Nov 2026): the seventh, last. A saved registry that never
  // knew it gets it seeded (`loadRegistry` seeds every built-in it lacks), so
  // the person's own arrangements and workspaces stay as they were.
  SCRIPTING,
];
// MICRO-MF05 · EMBARGO · «Funzionale», the lab build only (its switch on).
// MICRO-PT28 F (E.D., 9 Dec 2026, 183 p.8: «da rinominare in Pattern (o HDT,
// vediamo) e va messo accanto a Stratigraphy») · its label is «Pattern» (a
// provisional name: Pattern or HDT is still open), its place the second, right
// after Stratigraphy; the id stays «functional» (every saved desk is keyed by it)
// MICRO-PT92 P1 (E.D., 21 Dec 2026: «la scheda Palinsesto sparisce; Spazio ha
// tre modi: 3D, Mappa, Cubo dei dati») · the tab left the bar: it is PARKED
// below (its saved desk carried through untouched, a persisted active id
// «functional» falls back to Stratigraphy), and its desk stays reachable as a
// model of the «+» («functional-desk»; MICRO-PT93: A and B are gone).

/**
 * PARKED · the arrangements that left the bar on 28 September 2026 and wait to
 * come back, one at a time, as each is rethought on the user's UX.
 *
 * Kept whole and with their ids, for two reasons. Their SAVED arrangements stay
 * in `localStorage` untouched (`loadRegistry` carries them through every save),
 * so the day one returns it returns as the user left it. And returning one costs
 * ONE LINE: move its entry into `BUILTIN_WORKSPACES` above. A persisted active id
 * that points here falls back to `canvas` in silence (`initial`).
 */
export const PARKED_WORKSPACES: WorkspacePreset[] = [
  // 3 · DTC — provenance: the corpus DAG (acquisitions → derivations →
  // attributions) is a MODE of a graph window, and this is the arrangement that
  // gives it the room a DAG needs, with the Inspector beside it.
  {
    id: "dtc", labelKey: "ws.dtc", hintKey: "ws.dtcHint",
    icon: "⌗", windowType: "graph", graphMode: "dtc", builtin: true,
    arrangement: {
      wins: [
        // same correction: this one HAPPENED to work because `dag` is the anchor
        // window, which `seedWindows` gives `{mode: preset.graphMode}` — so the
        // dead key was invisible until a graph window appeared somewhere other
        // than first in an arrangement. Reordering these two would have opened
        // the DTC tab in Matrix mode with nothing to explain it.
        { name: "dag", type: "graph", state: { mode: "dtc" } },
        { name: "inspector", type: "inspector" },
      ],
      layout: { dir: "row", ratio: 0.74, a: { win: "dag" },
                b: { win: "inspector" } },
    },
  },
  // 4 · COMPARISONS — what is NOT yours: the shelf's three fences (own-study /
  // own-HDT / other-HDT), what you are looking at, and what it is.
  {
    id: "comparisons", labelKey: "ws.comparisons", hintKey: "ws.comparisonsHint",
    icon: "⇄", windowType: "shelf", builtin: true,
    arrangement: {
      wins: [
        { name: "shelf", type: "shelf" },
        { name: "viewer", type: "viewer" },
        { name: "inspector", type: "inspector" },
      ],
      layout: { dir: "row", ratio: 0.46, a: { win: "shelf" },
                b: { dir: "col", ratio: 0.6, a: { win: "viewer" },
                     b: { win: "inspector" } } },
    },
  },
  // MICRO-PT92 P1 · the Palimpsest desk (lab), parked: not a tab any more
  ...(FUNCTIONAL ? [FUNCTIONAL] : []),
  // (6 · ANNOTATOR went with MICRO-VIEWER-UNICO: it was Fonti with the reader
  // large, and the reader is the Viewer of Fonti now. A saved Annotator opens
  // Fonti — `initial` — and a window of its type opens a Viewer: `migrateWin`.)
];

/**
 * MICRO-TIL002 · THE MODELS of the «+»: arrangements a new workspace can START
 * from, besides a copy of the one in front of you. A workspace made from one is
 * the person's — renamed, reshaped, removed like any other.
 *
 * SCRIPTING, as in Blender: the Script Editor on the left, the Python console
 * under it, the graph on the right (the Matrix: what a script reads and writes).
 * MICRO-SEG02 p.0 (E.D., 20 Nov 2026, 13:35: «conviene avere uno spazio di
 * lavoro in più: Scripting») · it is also the SEVENTH built-in tab (last,
 * after Schede: `BUILTIN_WORKSPACES`), and stays a model of the «+».
 */
export const WORKSPACE_TEMPLATES: WorkspacePreset[] = [
  (({ builtin: _b, ...model }) => ({ ...model, arrangement: JSON.parse(JSON.stringify(SCRIPTING.arrangement)) as Arrangement }))(SCRIPTING),
  // MICRO-MF05 · EMBARGO · the two layouts of «Funzionale» (lab, its switch on)
  ...(FUNCTIONAL_ON ? [
    // MICRO-MF07 · the desk (the tab's own arrangement) as a model too
    // (MICRO-PT11 · with the Data cube, the tabs of the graph window and the Review;
    // MICRO-PT51 · the PT28 desk, with the Outliner: the «+» gives the tab's own desk)
    { id: "functional-desk", labelKey: "ws.functionalDesk", hintKey: "ws.qFunctional", icon: "{}", windowType: "graph" as WindowType,
      arrangement: JSON.parse(JSON.stringify(FUNCTIONAL_DESK_PT28)) as Arrangement },
    // MICRO-PT93 (E.D., 21 Dec 2026: «resta solo la scrivania del Palinsesto;
    // i vecchi modelli A e B si tolgono») · A and B are gone from the «+»; a
    // workspace made from one of them opens on the desk (`loadCustom`)
  ] : []),
];

/**
 * A new workspace from a MODEL (`WORKSPACE_TEMPLATES`): the model's
 * arrangement, applied the first time it is opened (`applyArrangement`, as for
 * a built-in), under the name given. Saved with the person's workspaces — the
 * arrangement travels with it, so «↺» of a copy has nothing to go back to and
 * a reload opens what was left.
 */
export function addWorkspaceFromTemplate(templateId: string, label: string): WorkspacePreset | null {
  const tp = WORKSPACE_TEMPLATES.find((w) => w.id === templateId);
  if (!tp) return null;
  let n = WORKSPACES.length + 1;
  while (WORKSPACES.some((w) => w.id === `ws${n}`)) n++;
  const ws: WorkspacePreset = {
    id: `ws${n}`,
    label: label.trim() || templateId,
    icon: tp.icon,
    windowType: tp.windowType,
    hintKey: tp.hintKey,
    arrangement: JSON.parse(JSON.stringify(tp.arrangement)) as Arrangement,
  };
  WORKSPACES.push(ws);
  registry[ws.id] = seedWindows(ws);
  persistCustom();
  persistWindows();
  return ws;
}

const CUSTOM_KEY = "emstudio.workspaces.custom";

/** MICRO-PT93 · the person's workspaces made from the old models A or B of the
 *  Palimpsest (their arrangement is still the model's): reopened on the desk */
export const REOPENED_ON_DESK = new Set<string>();
function onDeskIfOldModel(w: WorkspacePreset): WorkspacePreset {
  if (!FUNCTIONAL_ON || w.hintKey !== "ws.qFunctional" || !w.arrangement || !Array.isArray(w.arrangement.wins)) return w;
  let sig = "";
  try { sig = arrangementSignature(w.arrangement); } catch { return w; }
  const old = [FUNCTIONAL_A_PT11, FUNCTIONAL_B_PT11, FUNCTIONAL_A, FUNCTIONAL_B].map((a) => arrangementSignature(a));
  if (!old.includes(sig)) return w;
  REOPENED_ON_DESK.add(w.id);
  return { ...w, arrangement: JSON.parse(JSON.stringify(FUNCTIONAL_DESK_PT28)) as Arrangement };
}

function loadCustom(): WorkspacePreset[] {
  try {
    const raw = localStorage.getItem(CUSTOM_KEY);
    if (!raw) return [];
    const parsed = (JSON.parse(raw) as WorkspacePreset[]);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((w) => (w && typeof w.id === "string" ? onDeskIfOldModel(w) : w)).filter(
      (w) =>
        w && typeof w.id === "string" &&
        ![...BUILTIN_WORKSPACES, ...PARKED_WORKSPACES].some((b) => b.id === w.id),
    ).map((w) => ({
      // AUDIT N4 · an Annotator in a user's arrangement was a Doc window;
      // MICRO-VIEWER-UNICO · and a Doc window is a Viewer now
      ...w,
      windowType: (w.windowType as string) === "annotator" || (w.windowType as string) === "doc" ? "viewer" : w.windowType,
      arrangement: w.arrangement && Array.isArray(w.arrangement.wins)
        ? { ...w.arrangement, wins: w.arrangement.wins.map((x) => (x.type as string) === "annotator" || (x.type as string) === "doc" ? { ...x, type: "viewer" as WindowType }
            // MICRO-3DTILES-LOD · the «US view» is the Units now
            : x.type === "table" && x.state?.["current.table.sheet"] === "US" ? { ...x, state: { ...x.state, "current.table.sheet": "Units" } } : x) }
        : w.arrangement,
    }));
  } catch {
    return [];
  }
}

/** Every workspace tab, built-ins first. Mutated by add/remove below — the tab
 *  bar reads it, so a new workspace is one entry and no markup. */
export const WORKSPACES: WorkspacePreset[] = [
  ...BUILTIN_WORKSPACES,
  ...loadCustom(),
];

function persistCustom(): void {
  try {
    localStorage.setItem(
      CUSTOM_KEY,
      JSON.stringify(WORKSPACES.filter((w) => !w.builtin)),
    );
  } catch {
    /* storage disabled */
  }
}

/** The label to put on a tab: a built-in asks the dictionary, a user workspace
 *  carries its own name (a name someone typed is not a translation). */
export function workspaceLabel(
  w: WorkspacePreset,
  t: (k: string) => string,
): string {
  // MICRO-PT118 · a workspace saved by an older version may carry the labelKey of
  // a built-in that is gone (ws.studio, ws.annotator…, keys removed): its id, not the raw key
  const said = w.labelKey ? t(w.labelKey) : "";
  return builtinLabels()[w.id] ?? w.label ?? (said && said !== w.labelKey ? said : w.id);
}

/** MICRO-PT150 · the name ON THE TAB: the short one when the space has it, unless
 *  the person gave it a name of their own. */
export function workspaceTabLabel(w: WorkspacePreset, t: (k: string) => string): string {
  return w.tabKey && !builtinLabels()[w.id] ? t(w.tabKey) : workspaceLabel(w, t);
}

/** AUDIT N9 · a BUILT-IN space can be renamed too (its label is otherwise the
 *  dictionary's): the name the person gave it, kept per id */
const BUILTIN_LABELS_KEY = "emstudio.workspaces.labels";
function builtinLabels(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(BUILTIN_LABELS_KEY) ?? "{}");
    return v && typeof v === "object" ? v as Record<string, string> : {};
  } catch { return {}; }
}

/**
 * HDR1 · make a new workspace, seeded from the arrangement you are looking at.
 *
 * Duplicating the current one rather than starting from a blank window: you make
 * a workspace when the thing in front of you is nearly right, and starting from
 * empty would throw away the reason you pressed the button.
 */
export function addWorkspace(label: string): WorkspacePreset {
  let n = WORKSPACES.length + 1;
  while (WORKSPACES.some((w) => w.id === `ws${n}`)) n++;
  const src = registry[active];
  const ws: WorkspacePreset = {
    id: `ws${n}`,
    label: label.trim() || `Workspace ${n}`,
    icon: "◈",
    windowType: activeWin().type,
  };
  WORKSPACES.push(ws);
  // deep copy: the new workspace must not share window objects with the old one,
  // or renaming a mode in either would change both
  registry[ws.id] = JSON.parse(JSON.stringify(src)) as WorkspaceWindows;
  persistCustom();
  persistWindows();
  return ws;
}

/** Rename a workspace the user made. Built-ins keep their dictionary label. */
export function renameWorkspace(id: WorkspaceId, label: string): boolean {
  const ws = WORKSPACES.find((w) => w.id === id);
  if (!ws || !label.trim()) return false;
  if (ws.builtin) {
    const all = builtinLabels();
    all[id] = label.trim();
    try { localStorage.setItem(BUILTIN_LABELS_KEY, JSON.stringify(all)); } catch { /* private mode */ }
    return true;
  }
  ws.label = label.trim();
  persistCustom();
  return true;
}

/** AUDIT N11 · remove a user's space, and hand back the gesture that brings it
 *  back as it was (its arrangement included) */
export function removeWorkspaceUndoable(id: WorkspaceId): (() => void) | null {
  const i = WORKSPACES.findIndex((w) => w.id === id);
  if (i < 0 || WORKSPACES[i].builtin) return null;
  const preset = WORKSPACES[i];
  const saved = registry[id];
  if (!removeWorkspace(id)) return null;
  return () => {
    if (WORKSPACES.some((w) => w.id === id)) return;
    WORKSPACES.splice(Math.min(i, WORKSPACES.length), 0, preset);
    if (saved) registry[id] = saved;
    persistCustom();
    persistWindows();
  };
}

/** Remove a workspace the user made. Built-ins stay. */
export function removeWorkspace(id: WorkspaceId): boolean {
  const i = WORKSPACES.findIndex((w) => w.id === id);
  if (i < 0 || WORKSPACES[i].builtin) return false;
  WORKSPACES.splice(i, 1);
  delete registry[id];
  if (active === id) active = WORKSPACES[0].id;
  persistCustom();
  persistWindows();
  return true;
}

/** Per-window-TYPE display metadata for the window header + transform dropdown
 *  (WIN1 checkpoint 2). DTC is a MODE of the graph window, so it is not a
 *  transform target here — it is reached from the header's Mode dropdown. */
export const WINDOW_TYPE_META: Record<WindowType, { icon: string; labelKey: string }> = {
  // STRUTTURA · `icon` is the line glyph of `window-icons.ts` (SVG markup), no
  // longer an emoji: the header, the type menu and the workspace tabs all set
  // it as markup, so the one change of drawing reaches all three.
  graph: { icon: windowIcon("graph"), labelKey: "win.graph" },
  narrative: { icon: windowIcon("narrative"), labelKey: "win.narrative" },
  table: { icon: windowIcon("table"), labelKey: "win.tabular" },
  emtree: { icon: windowIcon("emtree"), labelKey: "win.emtree" },
  outliner: { icon: windowIcon("outliner"), labelKey: "win.outliner" },
  inspector: { icon: windowIcon("inspector"), labelKey: "win.inspector" },
  viewer: { icon: windowIcon("viewer"), labelKey: "win.viewer" },
  storage: { icon: windowIcon("storage"), labelKey: "win.storage" },
  shelf: { icon: windowIcon("shelf"), labelKey: "win.shelf" },
  study: { icon: windowIcon("study"), labelKey: "win.study" },
  "narrative-index": { icon: windowIcon("narrative-index"), labelKey: "win.narrativeIndex" },
  chronology: { icon: windowIcon("chronology"), labelKey: "win.chronology" },
  scene: { icon: windowIcon("scene"), labelKey: "win.scene" },
  sheet: { icon: windowIcon("sheet"), labelKey: "win.sheet" },
  "plugin-panel": { icon: windowIcon("plugin-panel"), labelKey: "win.pluginPanel" },
  console: { icon: windowIcon("console"), labelKey: "win.console" },
  script: { icon: windowIcon("script"), labelKey: "win.script" },
  // MICRO-MF01 · EMBARGO: the lab build only (folded out of the community)
  ...(LAB ? { "functional-matrix": { icon: windowIcon("functional-matrix"), labelKey: "feat.functionalMatrix.title" },
              // MICRO-MF03 · the Landscape Matrix
              "landscape-matrix": { icon: windowIcon("landscape-matrix"), labelKey: "feat.landscapeMatrix.title" },
              // MICRO-MF04 · the Cube
              "landscape-cube": { icon: windowIcon("landscape-cube"), labelKey: "feat.landscapeCube.title" },
              // MICRO-MF07 · the plan by horizon and the proposals
              "functional-plan": { icon: windowIcon("functional-plan"), labelKey: "fw.plan.title" },
              "functional-proposals": { icon: windowIcon("functional-proposals"), labelKey: "fw.proposals.title" },
              // MICRO-PT11 · the Data cube
              "data-cube": { icon: windowIcon("data-cube"), labelKey: "dc.title" } } : {}),
} as Record<WindowType, { icon: string; labelKey: string }>;

/** The window type the active workspace currently shows — the ACTIVE window's
 *  own type (see the registry below), not the preset's, so a transformed or
 *  added window reports itself. */
export function activeWindowType(): WindowType {
  return activeWindowTypeOf();
}

const STORAGE_KEY = "emstudio.workspace";

function initial(): WorkspaceId {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && WORKSPACES.some((w) => w.id === saved)) return saved as WorkspaceId;
    // MICRO-VIEWER-UNICO · the Annotator was Fonti with the Viewer large
    if (saved === "annotator") return "provenance";
  } catch {
    /* storage disabled */
  }
  return "canvas";
}

let active: WorkspaceId = initial();
/** MICRO-FINESTRE-MULTIPLE · the detached windows (see `addDetachedWindow`). */
const detached: Win[] = [];
const listeners: Array<(id: WorkspaceId) => void> = [];

export function activeWorkspace(): WorkspaceId {
  return active;
}

export function workspacePreset(id: WorkspaceId = active): WorkspacePreset {
  return WORKSPACES.find((w) => w.id === id) ?? WORKSPACES[0];
}

/** Set the active workspace (persisted) and notify. Idempotent. */
export function setActiveWorkspace(id: WorkspaceId): void {
  if (id === active || !WORKSPACES.some((w) => w.id === id)) return;
  active = id;
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    /* storage disabled */
  }
  for (const fn of listeners) fn(id);
}

/** Reflect the active workspace WITHOUT notifying — used when the underlying
 *  mode changed by another route (e.g. the Narrative toolbar button) and the
 *  leader bar just needs to catch up. */
export function syncActiveWorkspace(id: WorkspaceId): void {
  if (id === active) return;
  active = id;
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    /* storage disabled */
  }
}

export function onWorkspaceChange(fn: (id: WorkspaceId) => void): void {
  listeners.push(fn);
}

// ─────────────────────────── WIN2 · the window registry ──────────────────────
// Each workspace holds a LIST of window instances (one by default) and knows
// which is active. This is what makes the mode per-instance: two graph windows
// in the SAME workspace can sit in different projections, and switching between
// them restores each one's own mode. Still no free tiling (DP-82 D4) — one
// window is shown at a time and the header switches between them.

const WINDOWS_KEY = "emstudio.windows";

/** Arrangements by workspace id. An index signature, not a fixed Record: HDR1
 *  made the set of workspaces open-ended. */
type Registry = Record<WorkspaceId, WorkspaceWindows>;

/**
 * WIN5 · the spatial arrangement of a workspace: a binary split TREE, the same
 * shape Blender (and every tiling editor) uses.
 *
 *   leaf  → one window fills the area
 *   split → two areas side by side (`row`) or stacked (`col`), `ratio` being the
 *           fraction the FIRST child takes
 *
 * A tree rather than a list of rectangles because splitting and joining are then
 * local edits — split a leaf into a split, join a split back into one of its
 * children — with no coordinate arithmetic to keep consistent, and the geometry
 * falls out of nested flex boxes at render time.
 */
export type Pane =
  | { kind: "leaf"; winId: string }
  | { kind: "split"; dir: "row" | "col"; ratio: number; a: Pane; b: Pane };

export interface WorkspaceWindows {
  wins: Win[];
  activeId: string;
  /** the arrangement; absent in layouts saved before WIN5 → rebuilt as a leaf */
  layout?: Pane;
  /** WIN7 · the window currently filling the workspace, if one is magnified */
  maxOf?: string;
  /** WIN7 · the arrangement to come back to when it is un-magnified */
  saved?: Pane;
}

function seedWindows(preset: WorkspacePreset): WorkspaceWindows {
  const win: Win = {
    id: `${preset.id}:1`,
    type: preset.windowType,
    state:
      preset.windowType === "graph"
        ? { mode: preset.graphMode ?? "matrix" }
        : {},
  };
  return { wins: [win], activeId: win.id, layout: { kind: "leaf", winId: win.id } };
}

function seedRegistry(): Registry {
  const out: Registry = {};
  for (const preset of WORKSPACES) out[preset.id] = seedWindows(preset);
  return out;
}

/**
 * SHIFT-A · the migration of a SAVED window (1 ott 2026).
 *
 * An EMtree window left on its `nodelist` tab WAS the outliner — the header even
 * said so — so it comes back as an `outliner` window, without the tab. An
 * Inspector left on the `logpanel` tab forgets it: the Log is a drawer of the
 * status bar now, and the Inspector has one panel. Pure, and idempotent: a
 * window already migrated passes through unchanged.
 */
/** MICRO-PT6 · the Archive's window on the DTC: the one graph window whose
 *  other tabs are hidden (`state.chain`, `isChainWin`) */
export const ARCHIVE_DTC_WIN = "assets:chain";

export function migrateWin(w: Win): Win {
  const state = { ...(w.state ?? {}) };
  // AUDIT N4 · ONE TRACER: the Annotator is the Doc window now. The type stays
  // as an ALIAS, so a saved arrangement with an Annotator opens a Doc in its
  // place (its View/Annotate mode had no meaning in the Doc and is dropped).
  if ((w.type as string) === "annotator") {
    delete state["mode.annotator"];
    return { ...w, type: "viewer", state };
  }
  // MICRO-VIEWER-UNICO · THE DOC WINDOW IS GONE: its reader and its tracer are
  // the Viewer's, its list the Tabular's, its card the Inspector's. A saved Doc
  // opens as a Viewer; one kept by hand on a document (role «user») keeps it —
  // the Viewer's pin; the workspace's or the service one follows the selection.
  if ((w.type as string) === "doc") {
    const kept = state["current.doc.role"] === "user" && typeof state["current.doc"] === "string" ? state["current.doc"] : null;
    for (const k of ["current.doc", "current.doc.role", "current.reading"]) delete state[k];
    if (kept) state["current.viewer.keep"] = kept;
    return { ...w, type: "viewer", state };
  }
  // MICRO-PT4 (E.D., 7 Dec 2026, p.8) · THE CHAIN IS GONE as a type of window:
  // a saved «Transformation chain (DTC)» opens as the graph window it was
  // built on, on its tab DTC
  // MICRO-PT6 · …except the Archive's own DTC window, whose other tabs stay hidden
  if (w.type === "graph" && state["chain"] !== undefined && w.id !== ARCHIVE_DTC_WIN) {
    delete state["chain"];
    state["mode"] = "dtc";
    return { ...w, state };
  }
  // MICRO-PT11 (E.D., 7 Dec 2026, «procedi con tutto») · the windows of the
  // Functional area tidied: the Cube and the plan by horizon are the modes of
  // ONE Data cube; the Pattern and the Landscape Matrix are TABS of the graph
  // window (`state.view`, taken up by main.ts); the Proposals are the tab
  // «Proposals» of the Review (the Table on its sheet of the warnings)
  if (w.type === "landscape-cube" || w.type === "functional-plan") {
    state["mode.data-cube"] = w.type === "functional-plan" ? "plan" : "cube";
    return { ...w, type: "data-cube", state };
  }
  if (w.type === "functional-matrix" || w.type === "landscape-matrix") {
    state["mode"] = "matrix";
    state["view"] = w.type === "functional-matrix" ? "pattern" : "landscape";
    return { ...w, type: "graph", state };
  }
  if (w.type === "functional-proposals") {
    state["current.table.sheet"] = "Issues";
    state["current.table.reviewTab"] = "proposals";
    return { ...w, type: "table", state };
  }
  if (w.type === "emtree" && state["current.panel"] === "nodelist") {
    delete state["current.panel"];
    return { ...w, type: "outliner", state };
  }
  if (w.type === "inspector" && state["current.panel"] === "logpanel") {
    delete state["current.panel"];
    return { ...w, state };
  }
  // MICRO-3DTILES-LOD · a Table on the «US view» opens on the Units, which hold
  // its one column of its own (the first epoch) now
  if (w.type === "table" && state["current.table.sheet"] === "US") {
    state["current.table.sheet"] = "Units";
    return { ...w, state };
  }
  return w.state ? w : { ...w, state };
}

/** Set when `loadRegistry` migrated a saved window: the save is rewritten once,
 *  so what is on disk says what is on screen. */
let migratedOnLoad = false;

// ── COLLEGARE · what an arrangement IS, as one string ────────────────────────
//
// The shape (splits and their direction) and the windows at the leaves (type,
// and a graph window's projection). NOT the ratios: dragging a seam is using the
// arrangement, not changing it (the tab does not go italic because an area was
// made smaller). NOT a table's sheet either: that is what the window shows, and
// the header's own selectors change it.

function winSig(w: { type: WindowType; state?: Record<string, unknown> } | undefined): string {
  if (!w) return "?";
  return w.type === "graph" ? `graph:${String(w.state?.["mode"] ?? "matrix")}` : w.type;
}

/** The signature of a live arrangement (a tree of window ids + the windows). */
export function paneSignature(p: Pane, wins: readonly Win[]): string {
  if (p.kind === "leaf") return winSig(wins.find((w) => w.id === p.winId));
  return `${p.dir}(${paneSignature(p.a, wins)},${paneSignature(p.b, wins)})`;
}

/** …and of a declared one. */
export function arrangementSignature(a: Arrangement): string {
  const byName = new Map(a.wins.map((w) => [w.name, w]));
  const walk = (n: ArrangementNode): string =>
    "win" in n ? winSig(byName.get(n.win)) : `${n.dir}(${walk(n.a)},${walk(n.b)})`;
  return walk(a.layout);
}

/**
 * Has the user reshaped this built-in? Its tab then shows in italics with ↺.
 * A magnified window is a view of the arrangement, not a change to it: the
 * arrangement it will return to is what is compared.
 */
export function workspaceModified(ws: WorkspaceId = active): boolean {
  const preset = workspacePreset(ws);
  if (!preset.builtin || !preset.arrangement) return false;
  const entry = registry[ws];
  if (!entry) return false;
  const tree = entry.maxOf ? entry.saved : entry.layout;
  if (!tree || tree.kind === "leaf") return false; // not applied yet
  return paneSignature(tree, entry.wins) !== arrangementSignature(preset.arrangement);
}

/**
 * COLLEGARE · THE MIGRATION of the saved arrangements (3 ott 2026), line by line.
 *
 * | id | before | saved as the old preset left it | saved reshaped by the user |
 * |---|---|---|---|
 * | `canvas` | «Studio»: outliner · matrix · inspector | reseeded → Stratigrafia (with the warnings table) | kept, tab shows «modified» (↺ gives Stratigrafia) |
 * | `provenance` | parked: disk · DTC · inspector | reseeded → Fonti | kept, «modified» |
 * | `assets` | parked «Acquisizione»: disk · store · DTC · inspector | reseeded → Contenuti | kept, «modified» |
 * | `narrative` | parked: story · viewer | reseeded → Narrativa | kept, «modified» |
 * | `dtc`, `comparisons`, `annotator` | parked | still parked, carried through untouched | idem |
 * | a workspace the user made | its own | untouched | untouched |
 *
 * «Reseeded» = the saved entry is dropped, so the tab applies its new
 * arrangement the first time it is opened (`applyArrangement`, as for a fresh
 * install). An entry that is a single leaf was never arranged and is dropped too.
 * Runs once (`emstudio.workspaces.rev` < 2), and is pure so the check can run it.
 */
export const LEGACY_SIGNATURES: Record<string, string[]> = {
  canvas: ["row(outliner,row(graph:matrix,inspector))", "row(emtree,row(graph:matrix,inspector))",
           // rev 4 (G7) · the Stratigraphy seed before the graphs panel came in
           "row(outliner,row(col(graph:matrix,table),inspector))",
           // rev 6 (MICRO-OUTLINER-UNICO) · the seed with the EMtree, the
           // Outliner of the units and the warnings' table under the Matrix
           "row(col(emtree,outliner),row(col(graph:matrix,table),inspector))"],
  // (rev 8 · MICRO-PT28 L: the first signature above IS the rev-6 seed —
  // Outliner · Matrix · Inspector — so an untouched one opens as the new default)
  provenance: ["row(storage,row(graph:dtc,inspector))",
               // rev 5 (MICRO-VIEWER-UNICO) · the Fonti seed with the Doc window
               "row(table,row(col(doc,graph:matrix),inspector))",
               // rev 6 · the Documents sheet on the left, the Matrix under the Viewer
               "row(table,row(col(viewer,graph:matrix),inspector))"],
  assets: ["row(storage,row(storage,col(graph:dtc,inspector)))",
           // rev 6 · the EMtree on the left
           "row(emtree,row(col(storage,shelf),graph:dtc))"],
  narrative: ["row(narrative,viewer)",
              // rev 6 · no Outliner, the Matrix above the Properties
              "row(narrative-index,row(narrative,col(graph:matrix,inspector)))",
              // rev 7 (MICRO-SEG26) · the seed with no 3D beside the text
              "row(col(narrative-index,outliner),row(narrative,row(graph:matrix,inspector)))"],
  // rev 6 · no Outliner, the scene's own in the 3D view
  space: ["row(col(scene,table),row(graph:matrix,inspector))",
          // rev 8 (MICRO-PT28 L) · the seed of MICRO-OUTLINER-UNICO: the Outliner
          // on the left, the Matrix and the Inspector side by side
          "row(outliner,row(col(scene,table),row(graph:matrix,inspector)))"],
};
export const WORKSPACES_REV = 8;
const REV_KEY = "emstudio.workspaces.rev";

export function migrateSavedArrangements(
  parsed: Record<string, unknown>,
): { parsed: Record<string, unknown>; reseeded: string[] } {
  const out = { ...parsed };
  const reseeded: string[] = [];
  for (const [ws, legacy] of Object.entries(LEGACY_SIGNATURES)) {
    const entry = out[ws] as Partial<WorkspaceWindows> | undefined;
    if (!entry || !Array.isArray(entry.wins)) continue;
    const tree = (entry.maxOf ? entry.saved : entry.layout) as Pane | undefined;
    const sig = tree ? paneSignature(tree, entry.wins as Win[]) : "";
    if (!tree || tree.kind === "leaf" || legacy.includes(sig)) {
      delete out[ws];
      reseeded.push(ws);
    }
  }
  // DEV30 U6 (rev 3) · a saved Fonti whose graph window still shows the Graph
  // view of the old seed opens on the Matrix, the standard view
  const prov = out.provenance as Partial<WorkspaceWindows> | undefined;
  if (prov && Array.isArray(prov.wins)) {
    out.provenance = { ...prov, wins: (prov.wins as Win[]).map((w) =>
      w?.type === "graph" && (w.state ?? {}).mode === "graph" ? { ...w, state: { ...w.state, mode: "matrix" } } : w) };
  }
  return { parsed: out, reseeded };
}

/** Restore the registry, falling back to the seed for anything malformed — a
 *  corrupted arrangement must never keep the app from opening. */
function loadRegistry(): Registry {
  const seeded = seedRegistry();
  try {
    const raw = localStorage.getItem(WINDOWS_KEY);
    if (!raw) return seeded;
    let parsed = JSON.parse(raw) as Partial<Registry>;
    if (Number(localStorage.getItem(REV_KEY) ?? 0) < WORKSPACES_REV) {
      const m = migrateSavedArrangements(parsed as Record<string, unknown>);
      parsed = m.parsed as Partial<Registry>;
      if (m.reseeded.length) migratedOnLoad = true;
      localStorage.setItem(REV_KEY, String(WORKSPACES_REV));
    }
    // MICRO-MF07 · EMBARGO · the tab «Functional» saved as MF05 seeded it (A)
    // opens as the desk: reseeded once, a layout the user reshaped is kept
    if (FUNCTIONAL_ON) {
      const fw = (parsed as Record<string, Partial<WorkspaceWindows> | undefined>).functional;
      const tree = fw ? (fw.maxOf ? fw.saved : fw.layout) as Pane | undefined : undefined;
      const sig = fw && Array.isArray(fw.wins) && tree ? paneSignature(tree, fw.wins as Win[]) : null;
      // MICRO-PT11 · …and the desk as UX6 seeded it (the plan, the Cube and
      // the Proposals as areas): reseeded once as the PT11 desk; a reshaped
      // one keeps its areas, each migrated by `migrateWin`
      if (sig && (sig === arrangementSignature(FUNCTIONAL_A) || sig === arrangementSignature(FUNCTIONAL_DESK_MF07)
                  || sig === arrangementSignature(FUNCTIONAL_DESK) || sig === arrangementSignature(FUNCTIONAL_DESK_PT11))) {
        delete (parsed as Record<string, unknown>).functional;
        migratedOnLoad = true;
      }
    }
    // MICRO-PT93 · a workspace of the old models A / B: its saved arrangement
    // goes, it opens on the desk (`onDeskIfOldModel`)
    for (const id of REOPENED_ON_DESK) {
      if ((parsed as Record<string, unknown>)[id]) { delete (parsed as Record<string, unknown>)[id]; }
      migratedOnLoad = true;
    }
    for (const preset of WORKSPACES) {
      const entry = parsed[preset.id];
      if (!entry || !Array.isArray(entry.wins) || entry.wins.length === 0)
        continue;
      // MICRO-M · two windows under one id (saved by the ghost of «↺»): the
      // first is kept, as every lookup by id already found it
      const ids = new Set<string>();
      const wins = entry.wins.filter(
        (w) => w && typeof w.id === "string" && typeof w.type === "string"
          && !ids.has(w.id) && !!ids.add(w.id),
      );
      if (wins.length !== entry.wins.length) migratedOnLoad = true;
      if (!wins.length) continue;
      const migrated = wins.map((w) => migrateWin({ ...w, state: w.state ?? {} }));
      // MICRO-PT6 · the Archive's DTC window saved by PT4 (its tabs shown): hidden again
      if (preset.id === "assets") for (const w of migrated)
        if (w.id === ARCHIVE_DTC_WIN && w.type === "graph" && w.state["mode"] === "dtc" && w.state["chain"] === undefined) {
          w.state["chain"] = true;
          migratedOnLoad = true;
        }
      // (MICRO-CONTENTS-3 F1 made the Archive's DTC window a Chain here;
      // MICRO-PT4 · the Chain is gone: `migrateWin` gives it back its tabs)
      if (migrated.some((w, i) => w.type !== wins[i].type
          || ((wins[i].state ?? {})["chain"] !== undefined) !== (w.state["chain"] !== undefined) ||
          w.state["current.panel"] !== (wins[i].state ?? {})["current.panel"] ||
          w.state["current.table.sheet"] !== (wins[i].state ?? {})["current.table.sheet"]))
        migratedOnLoad = true;
      const restored: WorkspaceWindows = {
        wins: migrated,
        activeId: wins.some((w) => w.id === entry.activeId)
          ? entry.activeId
          : wins[0].id,
      };
      // The tree is the authority on WHERE, the window list on WHAT: a restored
      // tree is pruned of ids that no longer exist and completed with windows it
      // never mentioned, so the two can never disagree after a bad save.
      //
      // WIN7 · a MAGNIFIED workspace is the one case where the tree deliberately
      // does not place every window: repairing the single leaf would re-append
      // the hidden ones and the magnification would be lost on reload. So the
      // repair is applied to the SAVED arrangement, and the leaf is rebuilt.
      const maxOf =
        typeof entry.maxOf === "string" && wins.some((w) => w.id === entry.maxOf)
          ? entry.maxOf
          : undefined;
      if (maxOf) {
        restored.saved = repairLayout(entry.saved, restored.wins);
        restored.maxOf = maxOf;
        restored.layout = { kind: "leaf", winId: maxOf };
      } else {
        restored.layout = repairLayout(entry.layout, restored.wins);
      }
      seeded[preset.id] = restored;
    }
  } catch {
    /* storage disabled or corrupted → seeded arrangement */
  }
  return seeded;
}

const registry = loadRegistry();

/**
 * The saved arrangements of the PARKED workspaces, carried through untouched.
 *
 * `loadRegistry` only rebuilds the workspaces in the bar, and `persistWindows`
 * writes the registry whole — so without this, the first save after the bar lost
 * six tabs would have erased six arrangements somebody shaped. Parking a tab is
 * a decision about the bar, not about the user's layouts.
 */
const parkedSaved: Record<string, unknown> = (() => {
  try {
    const raw = localStorage.getItem(WINDOWS_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const out: Record<string, unknown> = {};
    for (const p of PARKED_WORKSPACES) if (parsed[p.id]) out[p.id] = parsed[p.id];
    return out;
  } catch {
    return {};
  }
})();

// SHIFT-A · a migrated arrangement is written back once, at load
if (migratedOnLoad) queueMicrotask(() => persistWindows());
// MICRO-PT93 · …and the workspace itself is saved with the desk's arrangement
if (REOPENED_ON_DESK.size) queueMicrotask(() => persistCustom());

function persistWindows(): void {
  try {
    localStorage.setItem(WINDOWS_KEY, JSON.stringify({ ...parkedSaved, ...registry }));
  } catch {
    /* storage disabled */
  }
}

// ── WIN5 · tree helpers (pure: they answer questions / return new trees) ─────

/** Every window id the tree places, in left-to-right / top-to-bottom order. */
export function paneIds(p: Pane | undefined): string[] {
  if (!p) return [];
  return p.kind === "leaf" ? [p.winId] : [...paneIds(p.a), ...paneIds(p.b)];
}

/**
 * Make a tree that is guaranteed to place EXACTLY the given windows once each.
 *
 * Called on restore and after any window is added or closed. Windows the tree
 * forgot are appended as a split of the last leaf; ids it mentions that no
 * longer exist are pruned (a split with one dead child collapses into the
 * other). A corrupted arrangement therefore degrades to a usable one instead of
 * a blank screen.
 */
function repairLayout(p: Pane | undefined, wins: Win[]): Pane {
  const live = new Set(wins.map((w) => w.id));
  // MICRO-M-SPAZIO-FANTASMA · a window is placed ONCE: a second leaf of the
  // same id had a rectangle and no area of its own — an empty column, whose
  // divider closed the window drawn elsewhere. It goes, its branch with it
  const seen = new Set<string>();
  const prune = (n: Pane | undefined): Pane | null => {
    if (!n) return null;
    if (n.kind === "leaf") {
      if (seen.has(n.winId) || n.winId.startsWith("missing:")) {
        console.warn(`[workspace] leaf without a window of its own, collapsed: ${n.winId}`);
        return null;
      }
      if (!live.has(n.winId)) return null;   // a closed window: its split joins
      seen.add(n.winId);
      return n;
    }
    const a = prune(n.a);
    const b = prune(n.b);
    if (a && b) return { ...n, a, b };
    return a ?? b;
  };
  let tree = prune(p);
  const placed = new Set(paneIds(tree ?? undefined));
  for (const w of wins) {
    if (placed.has(w.id)) continue;
    const leaf: Pane = { kind: "leaf", winId: w.id };
    tree = tree ? { kind: "split", dir: "row", ratio: 0.5, a: tree, b: leaf } : leaf;
    placed.add(w.id);
  }
  return tree ?? { kind: "leaf", winId: wins[0].id };
}

/** Replace the leaf holding `winId` with `make(leaf)`. Returns a NEW tree. */
function mapLeaf(p: Pane, winId: string, make: (leaf: Pane) => Pane): Pane {
  if (p.kind === "leaf") return p.winId === winId ? make(p) : p;
  return { ...p, a: mapLeaf(p.a, winId, make), b: mapLeaf(p.b, winId, make) };
}

/** The arrangement of a workspace. */
export function layoutOf(ws: WorkspaceId = active): Pane {
  const entry = registry[ws];
  if (!entry.layout) entry.layout = repairLayout(undefined, entry.wins);
  return entry.layout;
}

/** True when the workspace shows more than one area. */
export function isTiled(ws: WorkspaceId = active): boolean {
  return layoutOf(ws).kind === "split";
}

/**
 * Split the area holding `winId` in two, putting a NEW window beside it, and
 * make the new one active. `dir: "row"` puts it to the right, `"col"` below.
 * The new window copies the type/state of the one it was split from — splitting
 * a DTC view to compare it with the matrix starts from what you were looking at.
 */
export function splitWindow(
  winId: string,
  dir: "row" | "col",
  ws: WorkspaceId = active,
  // STRUTTURA · the corner gesture cuts WHERE the pointer is, on the side of
  // the corner it started from. Defaults are the chips' behaviour (half, new
  // window after), so every existing caller and check-tiling read the same.
  ratio = 0.5,
  side: "a" | "b" = "b",
): Win | null {
  const entry = registry[ws];
  const src = entry.wins.find((w) => w.id === winId);
  if (!src) return null;
  endMagnification(ws); // shaping the arrangement brings the arrangement back
  const clone = addWindow(src.type, { ...src.state }, ws); // appends + activates
  // SPAZIO · a Viewer split by hand is the user's: not a second service window
  if (clone.type === "viewer") delete clone.state["current.viewer.role"];
  // `addWindow` gave the clone a home of its own (any window must have one);
  // here we want it in a SPECIFIC place, so prune that provisional leaf first —
  // otherwise the clone would be placed twice and the tree would out-count the
  // window list.
  const base = repairLayout(
    entry.layout,
    entry.wins.filter((w) => w.id !== clone.id),
  );
  const fresh: Pane = { kind: "leaf", winId: clone.id };
  const r = Math.min(0.88, Math.max(0.12, ratio));
  entry.layout = mapLeaf(base, winId, (leaf) => ({
    kind: "split",
    dir,
    ratio: r,
    a: side === "a" ? fresh : leaf,
    b: side === "a" ? leaf : fresh,
  }));
  persistWindows();
  return clone;
}

/** True when this area sits inside a split — i.e. there is something to join. */
export function canJoin(winId: string, ws: WorkspaceId = active): boolean {
  const find = (p: Pane): boolean => {
    if (p.kind === "leaf") return false;
    if (paneIds(p.a).includes(winId) || paneIds(p.b).includes(winId)) {
      // only the split that DIRECTLY holds it as one of its two sides counts
      const direct =
        (p.a.kind === "leaf" && p.a.winId === winId) ||
        (p.b.kind === "leaf" && p.b.winId === winId);
      return direct || find(p.a) || find(p.b);
    }
    return false;
  };
  return find(layoutOf(ws));
}

/**
 * JOIN · this area absorbs its sibling — the split collapses and the space comes
 * back, the way dragging an area over its neighbour does in Blender.
 *
 * The sibling may be a whole sub-tree (an area that was itself split): every
 * window in it is closed, because after the join there is nowhere for them to
 * be. The area doing the joining always survives, so a workspace can never end
 * up with no window.
 */
export function joinWindow(winId: string, ws: WorkspaceId = active): boolean {
  const entry = registry[ws];
  endMagnification(ws);
  if (!canJoin(winId, ws)) return false;
  let absorbed: string[] = [];
  const walk = (p: Pane): Pane => {
    if (p.kind === "leaf") return p;
    if (p.a.kind === "leaf" && p.a.winId === winId) {
      absorbed = paneIds(p.b);
      return p.a;
    }
    if (p.b.kind === "leaf" && p.b.winId === winId) {
      absorbed = paneIds(p.a);
      return p.b;
    }
    return { ...p, a: walk(p.a), b: walk(p.b) };
  };
  entry.layout = walk(layoutOf(ws));
  if (absorbed.length) {
    const gone = new Set(absorbed);
    entry.wins = entry.wins.filter((w) => !gone.has(w.id));
  }
  entry.activeId = winId; // you are working in the area that stayed
  entry.layout = repairLayout(entry.layout, entry.wins);
  persistWindows();
  return true;
}

/**
 * MICRO-SPAZIO-3D-3 p.8 · a join decided on the RECTANGLES (`shell/join.ts`):
 * the tree rebuilt from them, `gone` closed, `keep` active. Refused when the
 * tree does not hold both.
 */
export function applyJoinTree(keep: string, gone: string, tree: Pane, ws: WorkspaceId = active): boolean {
  const entry = registry[ws];
  endMagnification(ws);
  const ids = paneIds(tree);
  if (!ids.includes(keep) || ids.includes(gone)) return false;
  entry.wins = entry.wins.filter((w) => w.id !== gone);
  entry.layout = repairLayout(tree, entry.wins);
  entry.activeId = keep;
  persistWindows();
  return true;
}

/**
 * The windows on the OTHER side of the split that directly holds `winId` — the
 * ones a join would absorb. Empty when the area is not inside a split.
 *
 * Used by the corner gesture: dragging an area's corner onto a neighbour joins
 * them, and "is that neighbour actually my sibling?" is the question that
 * decides whether the gesture means anything.
 */
export function siblingIdsOf(winId: string, ws: WorkspaceId = active): string[] {
  const walk = (p: Pane): string[] | null => {
    if (p.kind === "leaf") return null;
    if (p.a.kind === "leaf" && p.a.winId === winId) return paneIds(p.b);
    if (p.b.kind === "leaf" && p.b.winId === winId) return paneIds(p.a);
    return walk(p.a) ?? walk(p.b);
  };
  return walk(layoutOf(ws)) ?? [];
}

/** Move the divider of the split that contains `winId` as its FIRST child. */
export function setSplitRatio(
  winId: string,
  ratio: number,
  ws: WorkspaceId = active,
): void {
  const clamp = Math.min(0.85, Math.max(0.15, ratio)); // never collapse an area
  const walk = (p: Pane): Pane => {
    if (p.kind === "leaf") return p;
    const firstIds = paneIds(p.a);
    if (firstIds.includes(winId) && paneIds(p.b).length >= 1 && firstIds.length === 1)
      return { ...p, ratio: clamp };
    return { ...p, a: walk(p.a), b: walk(p.b) };
  };
  registry[ws].layout = walk(layoutOf(ws));
  persistWindows();
}

/**
 * G7 · compress a window to its header, and bring it back: the window must be
 * the FIRST side of a vertical split (a panel above another). `headerRatio` is
 * the share of the split its header needs; the ratio it had is kept on the
 * window (`state.compressedFrom`) and restored. Returns whether it is now
 * compressed, or null when the window is not where this applies.
 */
export function toggleCompressed(winId: string, headerRatio: number, ws: WorkspaceId = active): boolean | null {
  const entry = registry[ws];
  const win = entry.wins.find((w) => w.id === winId);
  if (!win) return null;
  let path: string | null = null;
  const find = (p: Pane, at: string): void => {
    if (path !== null || p.kind !== "split") return;
    if (p.dir === "col" && p.a.kind === "leaf" && p.a.winId === winId) {
      path = at;
      return;
    }
    find(p.a, at + "a");
    find(p.b, at + "b");
  };
  find(layoutOf(ws), "");
  if (path === null) return null;
  const at = paneAt(path, ws);
  if (!at || at.kind !== "split") return null;
  const from = win.state["compressedFrom"];
  const compressed = typeof from === "number";
  const ratio = compressed ? from : Math.max(0.02, Math.min(0.2, headerRatio));
  entry.layout = replaceAt(layoutOf(ws), path, (p) => ({ ...p, ratio }) as Pane);
  if (compressed) delete win.state["compressedFrom"];
  else win.state["compressedFrom"] = at.ratio;
  persistWindows();
  return !compressed;
}

/** G7 · the ratio of the vertical split whose upper side is `winId`, or null. */
export function stackedRatio(winId: string, ws: WorkspaceId = active): number | null {
  let out: number | null = null;
  const find = (p: Pane): void => {
    if (out !== null || p.kind !== "split") return;
    if (p.dir === "col" && p.a.kind === "leaf" && p.a.winId === winId) {
      out = p.ratio;
      return;
    }
    find(p.a);
    find(p.b);
  };
  find(layoutOf(ws));
  return out;
}

export function isCompressed(winId: string, ws: WorkspaceId = active): boolean {
  return typeof registry[ws].wins.find((w) => w.id === winId)?.state["compressedFrom"] === "number";
}

/** The pane at a PATH from the root ("" = root, "a"/"b" per level), or null. */
export function paneAt(path: string, ws: WorkspaceId = active): Pane | null {
  let p: Pane = layoutOf(ws);
  for (const c of path) {
    if (p.kind !== "split") return null;
    p = c === "a" ? p.a : p.b;
  }
  return p;
}

/** Replace the pane at a path. Returns a NEW tree. */
function replaceAt(p: Pane, path: string, make: (old: Pane) => Pane): Pane {
  if (!path) return make(p);
  if (p.kind !== "split") return p;
  return path[0] === "a"
    ? { ...p, a: replaceAt(p.a, path.slice(1), make) }
    : { ...p, b: replaceAt(p.b, path.slice(1), make) };
}

/**
 * STRUTTURA · move a divider by the PATH of its split — the name that is never
 * ambiguous (`setSplitRatio` keys on the first leaf, which two nested splits
 * can share, and which a split whose first side is itself split does not have
 * as a direct child: those dividers could not be dragged at all).
 */
export function setSplitRatioAt(path: string, ratio: number,
                                ws: WorkspaceId = active): void {
  const clamp = Math.min(0.9, Math.max(0.1, ratio));
  const at = paneAt(path, ws);
  if (!at || at.kind !== "split") return;
  registry[ws].layout = replaceAt(layoutOf(ws), path, (p) => ({ ...p, ratio: clamp }) as Pane);
  persistWindows();
}

/**
 * STRUTTURA · close one SIDE of a split: the divider dragged all the way over it
 * (the desk's `.seam` + `.closing`). Every window on that side goes, the other
 * side takes the space, and the focus lands in what stayed. Refused on the root
 * of a single window — there is no split to collapse.
 */
export function closeSplitSide(path: string, side: "a" | "b",
                               ws: WorkspaceId = active): string[] {
  const entry = registry[ws];
  endMagnification(ws);
  const at = paneAt(path, ws);
  if (!at || at.kind !== "split") return [];
  const gone = paneIds(side === "a" ? at.a : at.b);
  const keep = side === "a" ? at.b : at.a;
  entry.layout = replaceAt(layoutOf(ws), path, () => keep);
  const dead = new Set(gone);
  entry.wins = entry.wins.filter((w) => !dead.has(w.id));
  if (dead.has(entry.activeId)) entry.activeId = paneIds(keep)[0];
  entry.layout = repairLayout(entry.layout, entry.wins);
  persistWindows();
  return gone;
}

/** MICRO-M-SPAZIO-FANTASMA · the arrangement of a space as it is now — a copy,
 *  taken before a divider closes a side, so the toast's «Riapri» can put it back */
export function workspaceSnapshot(ws: WorkspaceId = active): WorkspaceWindows {
  return structuredClone(registry[ws]);
}

/** …and back: the windows, their states and the tree exactly as they were. */
export function restoreWorkspaceSnapshot(snap: WorkspaceWindows,
                                         ws: WorkspaceId = active): void {
  registry[ws] = structuredClone(snap);
  persistWindows();
}

// ───────────────────────── WIN7 · magnify (full-screen area) ─────────────────
//
// One area fills the workspace and the others step aside — Blender's Ctrl+Space,
// and the gesture every tiling editor has, because an arrangement good for
// keeping four things in view is rarely the one you want while working on one.
//
// It is a STATE, not a rearrangement: the tree you had is kept whole in `saved`
// and put back untouched on the way out. That is why nothing is renegotiated —
// ratios, nesting and which window was where all survive, so magnifying is never
// a decision you have to undo by hand afterwards.
//
// The one place this cuts across the rest of the model is `repairLayout`, whose
// job is to place EVERY window: run on a magnified leaf it would re-append the
// hidden ones. So a structural edit (split, join, close, add, preset) ends the
// magnification first and operates on the real arrangement — you are shaping the
// arrangement, so the arrangement comes back.

/** The window filling the workspace, or null when the arrangement is showing. */
export function maximizedWin(ws: WorkspaceId = active): string | null {
  return registry[ws].maxOf ?? null;
}

/** Put the saved arrangement back. Returns false when nothing was magnified. */
function unmaximize(ws: WorkspaceId): boolean {
  const entry = registry[ws];
  if (!entry.maxOf) return false;
  entry.layout = repairLayout(entry.saved, entry.wins);
  entry.maxOf = undefined;
  entry.saved = undefined;
  return true;
}

/**
 * Magnify `winId` — or, if it is already magnified, come back.
 *
 * Magnifying also FOCUSES the window: an area alone on screen that does not take
 * the edits would be a picture of a window.
 */
export function toggleMaximize(winId: string, ws: WorkspaceId = active): boolean {
  const entry = registry[ws];
  if (!entry.wins.some((w) => w.id === winId)) return false;
  if (entry.maxOf === winId) {
    unmaximize(ws);
    persistWindows();
    return false;
  }
  // magnifying a second window while one is already magnified: swap, keeping the
  // arrangement that was saved the first time (it is still the one to return to)
  if (!entry.maxOf) entry.saved = entry.layout;
  entry.maxOf = winId;
  entry.activeId = winId;
  entry.layout = { kind: "leaf", winId };
  persistWindows();
  return true;
}

/**
 * MICRO-PT105 (E.D., 23 Dec 2026) · a lesson's ESSENTIAL space: only `winIds`
 * on screen (the first, the Matrix, takes the most of it; the others beside it,
 * stacked), as a magnification — the arrangement is kept whole in `saved`, as
 * WIN7 keeps it, and comes back with `unmaximize` or with the snapshot the
 * lesson took before. False when none of the windows is in the workspace.
 */
export function focusWindows(winIds: readonly string[], ws: WorkspaceId = active): boolean {
  const entry = registry[ws];
  const ids = [...new Set(winIds)].filter((id) => entry.wins.some((w) => w.id === id));
  if (!ids.length) return false;
  if (!entry.maxOf) entry.saved = entry.layout;
  entry.maxOf = ids[0];
  entry.activeId = ids[0];
  const leaf = (winId: string): Pane => ({ kind: "leaf", winId });
  const side = ids.slice(1).map(leaf).reduce<Pane | null>((acc, p) => (acc ? { kind: "split", dir: "col", ratio: 0.5, a: acc, b: p } : p), null);
  entry.layout = side ? { kind: "split", dir: "row", ratio: 0.7, a: leaf(ids[0]), b: side } : leaf(ids[0]);
  persistWindows();
  return true;
}

/** End any magnification before a structural edit. Internal to this module. */
function endMagnification(ws: WorkspaceId): void {
  if (unmaximize(ws)) persistWindows();
}

/**
 * Apply a tab's ARRANGEMENT — the one builder, reading the one declaration.
 *
 * There were two of these functions (an "IDE" one and an "assets" one) and the
 * six tabs would have needed six; they differ only in which existing window
 * types they place and in what ratio, so the difference is DATA
 * (`WorkspacePreset.arrangement`) and this is the code.
 *
 * A preset, not a cage: every area stays splittable, joinable and resizable, and
 * the arrangement persists as the user leaves it. Applied only when the tab has
 * no arrangement of its own yet — never on top of one somebody shaped.
 *
 * The workspace's existing first window is REUSED as the anchor (its id and its
 * remembered state survive), which is what makes re-seeding a tab keep its
 * identity instead of orphaning the window the rest of the shell is pointing at.
 */
export function applyArrangement(ws: WorkspaceId = active): boolean {
  const preset = workspacePreset(ws);
  const spec = preset.arrangement;
  if (!spec || !spec.wins.length) return false;
  const entry = registry[ws];
  entry.maxOf = undefined;   // the arrangement IS the shape: nothing to return to
  entry.saved = undefined;

  // MICRO-M-SPAZIO-FANTASMA · the anchor keeps its id only if no other window
  // of the arrangement is born under it. After the first window was closed,
  // `wins[0]` was e.g. `provenance:outliner`: reused as the Viewer, it shared
  // its id with the Outliner made below — two leaves, one area, the first
  // rectangle an empty column, and its divider closed the Viewer
  const others = new Set(spec.wins.slice(1).map((w) => `${ws}:${w.name}`));
  const kept = entry.wins[0];
  const anchor = kept && !others.has(kept.id) ? kept : seedWindows(preset).wins[0];
  const byName = new Map<string, Win>();
  const wins: Win[] = [];
  spec.wins.forEach((w, i) => {
    const win: Win = i === 0
      ? anchor
      : { id: `${ws}:${w.name}`, type: w.type, state: {} };
    win.type = w.type;
    if (w.state) win.state = { ...win.state, ...w.state };
    byName.set(w.name, win);
    wins.push(win);
  });
  entry.wins = wins;
  entry.activeId = (spec.active && byName.get(spec.active)?.id) ?? wins[0].id;

  const build = (node: ArrangementNode): Pane => {
    if ("win" in node) {
      const win = byName.get(node.win);
      // a leaf with no window takes no room: `repairLayout` below collapses
      // its branch (and `arrangementProblems` has said which window it was)
      return { kind: "leaf", winId: win ? win.id : `missing:${node.win}` };
    }
    return { kind: "split", dir: node.dir, ratio: node.ratio,
             a: build(node.a), b: build(node.b) };
  };
  const problems = arrangementProblems(preset);
  if (problems.length) console.warn(`[workspace] arrangement of ${ws}:`, problems.join("; "));
  entry.layout = repairLayout(build(spec.layout), entry.wins);
  persistWindows();
  return true;
}

/**
 * MICRO-M-SPAZIO-FANTASMA · what is wrong with an arrangement, in words — empty
 * when every leaf names a declared window, none twice, and every declared
 * window is placed. `check-tiling.mjs` asks it of every built-in space, so a
 * space whose arrangement would leave a hole does not ship.
 */
export function arrangementProblems(preset: Pick<WorkspacePreset, "arrangement">): string[] {
  const spec = preset.arrangement;
  if (!spec) return [];
  const out: string[] = [];
  const declared = new Set<string>();
  for (const w of spec.wins) {
    if (declared.has(w.name)) out.push(`window declared twice: ${w.name}`);
    declared.add(w.name);
  }
  const placed = new Set<string>();
  const walk = (node: ArrangementNode): void => {
    if ("win" in node) {
      if (!declared.has(node.win)) out.push(`leaf names no window: ${node.win}`);
      else if (placed.has(node.win)) out.push(`window placed twice: ${node.win}`);
      placed.add(node.win);
      return;
    }
    walk(node.a);
    walk(node.b);
  };
  walk(spec.layout);
  for (const name of declared) if (!placed.has(name)) out.push(`window never placed: ${name}`);
  return out;
}

/** Every window of a workspace, in creation order — and after them the windows
 *  DETACHED into a system window of their own, which belong to the app and not
 *  to one workspace (MICRO-FINESTRE-MULTIPLE). A fresh array when there are
 *  some: the callers read it, nobody pushes into it. */
export function windowsOf(ws: WorkspaceId = active): Win[] {
  const wins = registry[ws].wins;
  return detached.length ? [...wins, ...detached] : wins;
}

/** MICRO tileset dritto e nitido · every window of every workspace, and the
 *  detached ones (a state that belongs to the document must go from all) */
export function everyWindow(): Win[] {
  return [...Object.values(registry).flatMap((e) => e.wins), ...detached];
}

/** The window the workspace is currently showing — a detached one when the
 *  focus is in its system window. */
export function activeWin(ws: WorkspaceId = active): Win {
  const entry = registry[ws];
  return entry.wins.find((w) => w.id === entry.activeId)
    ?? detached.find((w) => w.id === entry.activeId) ?? entry.wins[0];
}

/** Show another window of the workspace. Returns it (unchanged if unknown). */
export function setActiveWin(winId: string, ws: WorkspaceId = active): Win {
  const entry = registry[ws];
  if (entry.wins.some((w) => w.id === winId) || detached.some((w) => w.id === winId)) {
    entry.activeId = winId;
    persistWindows();
  }
  return activeWin(ws);
}

// ── MICRO-FINESTRE-MULTIPLE · windows detached into a system window ─────────
//
// A detached window is a `Win` like any other — its type, its state, its
// surface mounted by the same constructor — whose area lives in another
// system window of the SAME page (`shell/detach.ts`). It is in no split tree
// (`repairLayout` never sees it) and in no workspace: it stays on its screen
// whichever workspace the main window shows. Not persisted with the
// arrangement: where it was is a local preference per document (`detach.ts`).
// (The list itself is declared beside `active`, above every reader.)

/** The detached windows, in the order they were opened. */
export function detachedWins(): readonly Win[] {
  return detached;
}

export function isDetachedWin(winId: string): boolean {
  return detached.some((w) => w.id === winId);
}

/** A new detached window of `type` with a COPY of `state`. Its id is `pop:<n>`,
 *  never a workspace's (`<ws>:<n>`), so no arrangement can name it. */
export function addDetachedWindow(type: WindowType, state: Record<string, unknown>): Win {
  let n = 1;
  while (detached.some((w) => w.id === `pop:${n}`)) n++;
  const win: Win = { id: `pop:${n}`, type, state };
  detached.push(win);
  return win;
}

/** Forget a detached window; the focus goes back to the workspace's own. */
export function removeDetachedWindow(winId: string): Win | null {
  const i = detached.findIndex((w) => w.id === winId);
  if (i < 0) return null;
  const [win] = detached.splice(i, 1);
  for (const entry of Object.values(registry))
    if (entry.activeId === winId) entry.activeId = entry.wins[0]?.id ?? entry.activeId;
  return win;
}

/** Add a window to a workspace and make it active. Its id is stable across
 *  sessions (the workspace + a running number), so the persisted arrangement
 *  survives a reload. */
export function addWindow(
  type: WindowType,
  state: Record<string, unknown> = {},
  ws: WorkspaceId = active,
): Win {
  const entry = registry[ws];
  endMagnification(ws);
  let n = entry.wins.length + 1;
  while (entry.wins.some((w) => w.id === `${ws}:${n}`)) n++;
  const win: Win = { id: `${ws}:${n}`, type, state };
  entry.wins.push(win);
  entry.activeId = win.id;
  // WIN5 · a window that exists must have somewhere to be: repair places it.
  entry.layout = repairLayout(entry.layout, entry.wins);
  persistWindows();
  return win;
}

/** Close a window. The last one of a workspace is never closed — a workspace
 *  with no window would have nothing to show and no way back. */
export function closeWindow(winId: string, ws: WorkspaceId = active): boolean {
  const entry = registry[ws];
  if (entry.wins.length < 2) return false;
  endMagnification(ws);
  const i = entry.wins.findIndex((w) => w.id === winId);
  if (i < 0) return false;
  entry.wins.splice(i, 1);
  if (entry.activeId === winId)
    entry.activeId = entry.wins[Math.min(i, entry.wins.length - 1)].id;
  // WIN5 · closing an area JOINS its split: the sibling takes the space back.
  entry.layout = repairLayout(entry.layout, entry.wins);
  persistWindows();
  return true;
}

/** Transform a window IN PLACE: the same slot of the same workspace, a different
 *  editor. The workspace does NOT change — a Canvas workspace whose window was
 *  turned into a table is a legitimate arrangement, and jumping to another
 *  workspace instead would be a different gesture (that is the leader bar's). */
export function setWinType(win: Win, type: WindowType): void {
  if (win.type === type) return;
  win.type = type;
  delete win.state["chain"];   // a Chain is a graph window, and only that
  // a graph window must always have a mode for the header to show
  if (type === "graph" && !win.state["mode"]) win.state["mode"] = "matrix";
  persistWindows();
}

/**
 * CURRENT-ELEMENT · the element a window is currently working ON — the chapter
 * in a Narrative window, the row in a Table window. (A Graph window already has
 * one: the canvas selection.)
 *
 * It lives on the WINDOW, next to the mode, because it is the same kind of fact:
 * two Narrative windows can sit on different chapters, and a menu item that acts
 * on "the current chapter" must mean the one in the window it was opened from.
 * UI state only — never em.json.
 */
export function winCurrent(win: Win, key: string): unknown {
  return win.state[`current.${key}`] ?? null;
}

export function setWinCurrent(win: Win, key: string, value: unknown): void {
  if (value == null) delete win.state[`current.${key}`];
  else win.state[`current.${key}`] = value;
  persistWindows();
}

/** The modes a window type offers (empty = no Mode selector for that type). */
export function winModes(type: WindowType): readonly string[] {
  const all = WINDOW_MODES[type] ?? [];
  return all.filter((m) => modeGate(type, m));
}

/** MICRO-PT123 p.7 · a mode that exists only behind a switch (the old view of the
 *  object store, Settings ▸ Advanced): hidden from the selector, and a window left
 *  in it falls back to its type's first mode. main.ts says which. */
let modeGate: (type: WindowType, mode: string) => boolean = () => true;
export function setModeGate(fn: (type: WindowType, mode: string) => boolean): void { modeGate = fn; }

/** Where a window keeps its mode. The graph window's slot stays the bare
 *  `"mode"` it has always been — renaming it would silently reset every saved
 *  arrangement — and every other type gets its own, so transforming a window
 *  away and back finds the mode it was left in instead of the other type's. */
function modeKey(type: WindowType): string {
  return type === "graph" ? "mode" : `mode.${type}`;
}

/** A window's current mode, validated against its own type's list. An unknown
 *  or stale value falls back to the first mode rather than throwing: a window
 *  must always be showing something. */
export function winModeOf(win: Win): string {
  const modes = winModes(win.type);
  if (!modes.length) return "";
  const m = win.state[modeKey(win.type)];
  return modes.includes(m as string) ? (m as string) : modes[0];
}

/** Record a window's mode. Pure state — `main.ts` owns the mounting. Refuses a
 *  mode the type does not offer, so a caller cannot put a window in a mode its
 *  header could never show. */
export function setWinModeOf(win: Win, mode: string): boolean {
  if (!winModes(win.type).includes(mode) || winModeOf(win) === mode) return false;
  win.state[modeKey(win.type)] = mode;
  persistWindows();
  return true;
}

/** The mode of a graph window (its canvas projection) — the typed view of
 *  `winModeOf` the canvas code reads. */
export function winMode(win: Win): GraphMode {
  if (isChainWin(win)) return "dtc";
  const m = win.state["mode"];
  // MICRO-PULIZIA p.3 · a window left on the «Full graph» opens on the Graph,
  // which draws every node now
  if (m === "multigraph") return "graph";
  return GRAPH_MODES.includes(m as GraphMode) ? (m as GraphMode) : "matrix";
}

/** Record a graph window's mode. A Chain asked for another projection stops
 *  being a Chain: it becomes the graph window it is built on, with its views. */
export function setWinMode(win: Win, mode: GraphMode): void {
  if (win.type !== "graph") return;
  if (isChainWin(win) && mode !== "dtc") delete win.state["chain"];
  setWinModeOf(win, mode);
}

/**
 * MICRO-CONTENTS-3 F1 F2 F18 · **the Chain («Catena (DTC)») is a kind of window
 * built on the graph window**: the same canvas, fixed on the DTC projection.
 * E.D.: «giusto solo DTC» in the Archive — the chain of the files, not the
 * stratigraphic graph or the graphs' paradata —, while the Graph window of the
 * other spaces keeps its four views. A flag on the window and not a new
 * `WindowType`: every canvas path keys on `type === "graph"`, and a Chain is
 * that canvas; what it changes is the header (its name, no Mode) and the type
 * menu, where «Catena (DTC)» is offered beside «Grafo».
 */
export function isChainWin(win: Win): boolean {
  return win.type === "graph" && win.state["chain"] === true;
}

/** Make `win` a Chain (from any type), or give a Chain back its views. */
export function setChainWin(win: Win, on: boolean): void {
  if (on) {
    if (win.type !== "graph") setWinType(win, "graph");
    win.state["mode"] = "dtc";
    win.state["chain"] = true;
  } else delete win.state["chain"];
  persistWindows();
}

/** The window type the active workspace centres on — now the ACTIVE window's
 *  type, so a transformed window reports itself and not its preset. */
export function activeWindowTypeOf(ws: WorkspaceId = active): WindowType {
  return activeWin(ws).type;
}
