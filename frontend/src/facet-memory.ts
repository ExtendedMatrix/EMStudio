/**
 * MICRO-PT143 (E.D., 28 Dec 2026, «le faccette sopra le viste») · WHAT A GRAPH
 * WINDOW REMEMBERS OF EACH FACET.
 *
 * The head of a graph window chooses first the facet (Matrix · Graph · HDT ·
 * DTC, and in the lab Work and Landscape), then, in its second row, the options
 * of that facet: its VIEW when it has more than one (the Matrix: «By epochs» |
 * «Paradata graph»), Epochs | Horizons, the certainty colours, the window's own
 * overlays and detail filter… Each window keeps them PER FACET: going from the
 * Matrix to the DTC and back gives the Matrix back as it was left, and the DTC
 * its own (point 4). «modified» is said when the view, the filters or the
 * options of the facet are not its starting ones; «Back to <facet>» brings
 * them back (point 3).
 *
 * What is remembered is the window's own state (`win.state["current.<key>"]`,
 * the lens of `shell/lens.ts` and of `horizon-bands.ts`) — never the em.json,
 * never the room. The epoch the selector shows is not an option: it moves the
 * camera, it filters nothing (`graphEpochPicker`), so it is not remembered here.
 * The Graph's detail filter is the person's, not a window's (shell/lens.ts: one
 * force simulation), and is not remembered here either.
 *
 * Pure: the state is read and written through `get` / `set` (main.ts binds the
 * lab's two switches kept outside `win.state`, the braces and the pattern
 * nodes, to two keys of their own). Checked in node (check-facet-head.mjs).
 */
import type { FacetId } from "./em-path";
import { LAB } from "./features";

/** a view of a graph window (main.ts `GraphView`) */
export type FacetView = string;

export interface FacetMemDef {
  /** the views this facet shows, in the order of its «View» control */
  views: readonly FacetView[];
  /** the keys of the window's state that are options of this facet */
  keys: readonly string[];
  /** a key's starting value when it is not null (null: «absent» is the start) */
  defaults?: Readonly<Record<string, unknown>>;
}

/** the key of `win.state` the memory is kept under (`winCurrent`) */
export const FACET_MEM_KEY = "facet.mem";
/** the lab's switches kept outside `win.state` (main.ts binds them); the
 *  community build has not even their names */
export const LAB_FO_KEY = LAB ? "lab.fo" : "\u0000fo";
export const LAB_PTNODES_KEY = LAB ? "lab.ptNodes" : "\u0000pt";

const BANDS = ["lens.bands", "lens.bands.per", "lens.bands.off"];

/** The facets' options. `lab` adds the lab's (the braces, the pattern nodes, the
 *  Work's Pattern view): the community has no trace of them. */
export function facetMemDefs(lab: { fo: boolean; pattern: boolean }): Record<FacetId, FacetMemDef> {
  return {
    matrix: {
      views: ["matrix", "graphs"],
      keys: [...BANDS, "lens.mono", "lens.leaves.matrix", "lens.ov.matrix", ...(lab.fo ? [LAB_FO_KEY, LAB_PTNODES_KEY] : [])],
      // MICRO-PT80 · the Matrix is black and white by default
      defaults: { "lens.mono": true, ...(lab.fo ? { [LAB_FO_KEY]: false, [LAB_PTNODES_KEY]: false } : {}) },
    },
    graph: { views: ["graph"], keys: [...BANDS, "lens.ov.graph"] },
    hdt: { views: ["graph"], keys: ["lens.ov.graph"] },
    // the DTC keeps its colours by default (shell/lens.ts MONO_BY_DEFAULT)
    dtc: { views: ["dtc"], keys: ["lens.mono", "lens.ov.dtc"], defaults: { "lens.mono": false } },
    work: { views: lab.pattern ? ["graph", "pattern"] : ["graph"], keys: ["lens.ov.graph"] },
    landscape: { views: ["landscape"], keys: [] },
  };
}

/** one facet's remembered options: its view and its keys' values */
export interface FacetSnapshot { view: FacetView; keys: Record<string, unknown> }
export type FacetMemory = Partial<Record<FacetId, FacetSnapshot>>;

type Get = (key: string) => unknown;

/** the memory kept in a window (anything else read as empty) */
export function readMemory(raw: unknown): FacetMemory {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: FacetMemory = {};
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== "object") continue;
    const o = v as Record<string, unknown>;
    if (typeof o.view !== "string") continue;
    const keys = o.keys && typeof o.keys === "object" && !Array.isArray(o.keys) ? { ...(o.keys as Record<string, unknown>) } : {};
    out[id as FacetId] = { view: o.view, keys };
  }
  return out;
}

const isStart = (def: FacetMemDef, key: string, v: unknown): boolean =>
  v == null || (def.defaults !== undefined && key in def.defaults && def.defaults[key] === v);

/** what the facet shows now (the values at their start are not written) */
export function snapshotOf(def: FacetMemDef, view: FacetView, get: Get): FacetSnapshot {
  const keys: Record<string, unknown> = {};
  for (const k of def.keys) {
    const v = get(k);
    if (!isStart(def, k, v)) keys[k] = JSON.parse(JSON.stringify(v));
  }
  return { view, keys };
}

/** the facet's starting point: its first view, every option at its start */
export function startOf(def: FacetMemDef): FacetSnapshot { return { view: def.views[0], keys: {} }; }

/** is the facet away from its start? (point 3: «modified») */
export function isModified(def: FacetMemDef, view: FacetView, get: Get): boolean {
  if (view !== def.views[0]) return true;
  return def.keys.some((k) => !isStart(def, k, get(k)));
}

/**
 * Leaving `from` (shown now in `view`) for `to`: what to remember of `from`, and
 * what to write so that `to` comes back as it was left. A facet never visited:
 * its options that `from` shares are put back to their start (the Matrix's
 * colours are not the DTC's), the others it has stay as they are; its view is
 * its first.
 */
export function switchPlan(defs: Record<FacetId, FacetMemDef>, mem: FacetMemory, from: FacetId | null, view: FacetView | null,
                           to: FacetId, get: Get): { memory: FacetMemory; view: FacetView; set: Record<string, unknown> } {
  const memory: FacetMemory = { ...mem };
  if (from && view && from !== to) memory[from] = snapshotOf(defs[from], view, get);
  const target = defs[to];
  const kept = from !== to ? memory[to] : undefined;
  const set: Record<string, unknown> = {};
  if (from === to) return { memory, view: view ?? target.views[0], set };
  const shared = new Set(from ? defs[from].keys : []);
  for (const k of target.keys) {
    if (kept) set[k] = k in kept.keys ? kept.keys[k] : null;
    else if (shared.has(k)) set[k] = null;
  }
  const v = kept && target.views.includes(kept.view) ? kept.view : target.views[0];
  return { memory, view: v, set };
}

/** «Back to <facet>»: every option to its start, the first view, the memory of
 *  this facet forgotten */
export function resetPlan(defs: Record<FacetId, FacetMemDef>, mem: FacetMemory, id: FacetId): { memory: FacetMemory; view: FacetView; set: Record<string, unknown> } {
  const memory: FacetMemory = { ...mem };
  delete memory[id];
  const set: Record<string, unknown> = {};
  for (const k of defs[id].keys) set[k] = null;
  return { memory, view: defs[id].views[0], set };
}
