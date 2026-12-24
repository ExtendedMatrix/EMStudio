/**
 * MICRO-SC1 · «Send this study to Blender»: in «With an app» EMStudio leads and
 * EM Tools follows (E.D., 23 Dec 2026, 00:07).
 *
 * The study is opened HERE, and the Blender paired as a sidecar receives it. The
 * transport stays as it is (Blender serves 127.0.0.1:8788, EMStudio connects):
 * what changes is who decides what is open. The other road (load in Blender →
 * the snapshot arrives here) stays.
 *
 * The contract, the same in EM Tools' MICRO (EMT-F, `sync_manager/study_offer.py`):
 *
 * * `study_offer` (studio → tool) — `{path, graph_id, graph_code, reason}`: the
 *   absolute path of the SAVED em.json on this computer (a sidecar is the same
 *   machine), the graph active here, and why (`auto`: Blender answered
 *   `no_graph_loaded`; `asked`: the person pressed the command).
 * * `study_offer_result` (tool → studio) — `{accepted, reason, path,
 *   loaded_graphs, active, proxies_loaded, proxies_missing, models_on_disk,
 *   models_only_in_room}`. Accepted: the snapshot asked at connect leaves by
 *   itself as soon as the graph is in memory — it is NOT asked again.
 *
 * What this module owns is pure (no DOM, no socket, no dictionary): whether the
 * host receives studies (its descriptor's `vendor.receives`), what to do with an
 * offer (send / save first / no study / old tool), the once-per-connection-and-
 * study memory of the automatic offer, and the reading of the result as a key of
 * the dictionary with its numbers. `main.ts` wires it; `check-study-offer.mjs`
 * measures it.
 *
 * Nothing new in the datamodel: a new wire type, declared where each side
 * declares the types it speaks (EM Tools: `connector.RECEIVES`, in its
 * descriptor's vendor block).
 */

/** the two wire types (WIRE 2 envelope, payload inside) */
export const OFFER = "study_offer";
export const RESULT = "study_offer_result";

export type OfferReason = "auto" | "asked";

export interface StudyOfferPayload {
  path: string;
  graph_id: string;
  graph_code: string;
  reason: OfferReason;
}

export interface StudyOfferResult {
  accepted: boolean;
  reason: string;
  path: string;
  loaded_graphs: string[];
  active: string;
  proxies_loaded: number;
  proxies_missing: number;
  models_on_disk: number;
  models_only_in_room: number;
}

/** the study open here, as an offer needs it */
export interface OpenStudy {
  /** the em.json's absolute path on this computer; null when it has no file */
  path: string | null;
  /** the file has unsaved changes (Blender would read the old one) */
  dirty: boolean;
  /** the file's name, for the line that asks to save */
  name: string;
  graphId: string;
  graphCode: string;
}

/** does the host receive `study_offer`? `unknown` = it sent no descriptor */
export type Receives = "yes" | "no" | "unknown";

/**
 * Read the host's descriptor. EM Tools declares `vendor.receives` since EMT-F;
 * an EM Tools that sends a descriptor WITHOUT that list is older, and answers an
 * unknown type with silence — so it is said («update it») instead of waited for.
 */
export function hostReceivesStudies(descriptor: unknown): Receives {
  if (!descriptor || typeof descriptor !== "object") return "unknown";
  const vendor = (descriptor as { vendor?: unknown }).vendor;
  const list = vendor && typeof vendor === "object"
    ? (vendor as { receives?: unknown }).receives : undefined;
  if (!Array.isArray(list)) return "no";
  return list.includes(OFFER) ? "yes" : "no";
}

/** an absolute path on this computer (POSIX, a Windows drive, a UNC share) */
export function isAbsolutePath(p: string | null | undefined): boolean {
  if (!p) return false;
  return p.startsWith("/") || /^[A-Za-z]:[\\/]/.test(p) || p.startsWith("\\\\");
}

export type OfferPlan =
  | { kind: "send"; payload: StudyOfferPayload }
  /** nothing open here: the sentence of today stays («load it from the EM panel») */
  | { kind: "no-study" }
  /** rule 5: Blender reads the SAVED file — save first, said in one line */
  | { kind: "save-first"; name: string }
  /** rule 6: an EM Tools that does not receive studies yet */
  | { kind: "old-tool" };

/** What to do with an offer of `study` (rules 5 and 6; rules 1–4 are Blender's). */
export function planOffer(study: OpenStudy | null, reason: OfferReason,
                          receives: Receives): OfferPlan {
  if (!study || !study.graphId) return { kind: "no-study" };
  if (receives === "no") return { kind: "old-tool" };
  if (!isAbsolutePath(study.path) || study.dirty) return { kind: "save-first", name: study.name };
  return { kind: "send", payload: { path: study.path as string, graph_id: study.graphId,
                                    graph_code: study.graphCode, reason } };
}

/**
 * The automatic offer, once per connection and per study: Blender answers
 * `no_graph_loaded` to every `request_snapshot` (and a reconnect asks again),
 * and a study it refused must not be offered again and again. A new connection
 * forgets; asking by hand (`asked`) never goes through here.
 */
export class AutoOfferMemory {
  private offered = new Set<string>();

  /** a new pairing (or the host came back): the next `no_graph_loaded` may offer */
  newConnection(): void {
    this.offered.clear();
  }

  /** true the FIRST time for this study on this connection — and remembers it */
  shouldOffer(path: string): boolean {
    if (!path || this.offered.has(path)) return false;
    this.offered.add(path);
    return true;
  }
}

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};

/** The result as it arrived, with every field read safely. */
export function readResult(raw: unknown): StudyOfferResult {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const graphs = Array.isArray(r.loaded_graphs)
    ? r.loaded_graphs.map((g) => String(g ?? "")).filter(Boolean) : [];
  return {
    accepted: r.accepted === true,
    reason: String(r.reason ?? ""),
    path: String(r.path ?? ""),
    loaded_graphs: graphs,
    active: String(r.active ?? ""),
    proxies_loaded: num(r.proxies_loaded),
    proxies_missing: num(r.proxies_missing),
    models_on_disk: num(r.models_on_disk),
    models_only_in_room: num(r.models_only_in_room),
  };
}

/** What to say of a result: the key, its parameters, and whether the line
 *  carries «Compose a .blend from the graph…» (models only in the room). */
export interface ResultLine {
  key: "sync.offerAccepted" | "sync.offerRefused";
  params: Record<string, string>;
  compose: boolean;
}

export function resultLine(r: StudyOfferResult, tool: string): ResultLine {
  if (!r.accepted) {
    return { key: "sync.offerRefused", params: { tool, why: r.reason || "?" }, compose: false };
  }
  return {
    key: "sync.offerAccepted",
    params: {
      tool,
      graphs: String(r.loaded_graphs.length),
      proxies: String(r.proxies_loaded),
      missing: String(r.proxies_missing),
      disk: String(r.models_on_disk),
      room: String(r.models_only_in_room),
    },
    compose: r.models_only_in_room > 0,
  };
}

/** How long an offer to a host that sent no descriptor is waited for before
 *  saying it may not receive studies (an old EM Tools answers with silence).
 *  Long: opening a big em.json in Blender takes its time. */
export const SILENT_HOST_MS = 30000;
