/**
 * MICRO-PT127 p.2–3 · A ROOM THAT CLOSES ITS DOOR AND SAYS WHY.
 *
 * stratigraph-server (MICRO-RIP2, DTC8) closes a room's socket with a code of
 * its own and a frame before it:
 *   · 4409 `room_repaired` — the room was repaired, or brought back to an
 *     earlier revision: this copy is retired, «open it again»;
 *   · 4503 `room_unreadable` — the room's document does not open, it needs a
 *     repair; `may_repair` says whether THIS person may make it;
 *   · `host_info.room_fault` — the room opens, but a fault is open on it
 *     (`origin`: store / document / rights), with `may_repair` too;
 *   · on HTTP (MICRO-PT128 p.3): a `503` with `X-EM-Room-Unreadable: true`
 *     and `code: "room_unreadable"` in the body, and in every 5xx the case
 *     number `X-EM-Problem: P-1A2B3C4D` (for a `500`, `problem` in the body
 *     too). The node's CORS does not expose those two headers today (its
 *     `expose_headers`), so a page on another origin reads the BODY: the
 *     `code` always, the case number of a 500 always, the case number of an
 *     intended 5xx only where the header can be read.
 *
 * What this module decides is pure (the checks call it): the words, the name
 * of the file the work not yet arrived is set aside in, the summary of that
 * work. The page's glue (dialogs, the disk, reopening) is main.ts's.
 */
import { t, tn } from "./i18n";
import { edgeLabel } from "./rules";

/** what a door frame says, read defensively (an older node sends less) */
export interface DoorFrame {
  room?: string; method?: string; revision?: unknown; at?: string;
  detail?: string; may_repair?: boolean; repair?: string | null; origin?: string;
}

export function readDoorFrame(raw: unknown): DoorFrame {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const s = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);
  return {
    room: s(r.room), method: s(r.method), revision: r.revision, at: s(r.at), detail: s(r.detail),
    may_repair: r.may_repair === true, repair: s(r.repair) ?? null, origin: s(r.origin),
  };
}

/** `Templum Mare` + an instant → `Templum_Mare-not-arrived-2026-12-26T09-41-07.em.json`
 *  (the word in the reader's language; a name that says what it is and when) */
export function setAsideName(room: string, at: Date, word: string): string {
  const safe = (room || "room").replace(/[^\p{L}\p{N}._-]+/gu, "_").replace(/^_+|_+$/g, "") || "room";
  const stamp = at.toISOString().replace(/\.\d+Z$/, "").replace(/:/g, "-");
  return `${safe}-${word}-${stamp}.em.json`;
}

/** an operation in words, short, in the reader's language (MICRO-PT128 p.7:
 *  the verbs translated — add, change, remove — the relation by the
 *  datamodel's label): «change name · US12», «add US13», «remove the relation
 *  US1 → US2 (is after)». The `.ops.json` set aside keeps the wire's form. */
export function opWords(op: Record<string, unknown>, nameOf: (id: string) => string | null = () => null): string {
  const kind = String(op.op ?? "op");
  const nm = (id: unknown): string => (typeof id === "string" && id ? (nameOf(id) ?? id) : "");
  const node = (op.node && typeof op.node === "object" ? op.node : {}) as { id?: string; name?: string };
  const edge = (op.edge && typeof op.edge === "object" ? op.edge : null) as { source?: string; target?: string; edge_type?: string } | null;
  const rel = (k: string): string => edge
    ? t(k, { from: nm(edge.source), to: nm(edge.target), rel: edge.edge_type ? edgeLabel(edge.edge_type) : "" })
    : t("rdoor.op.other", { op: kind.replace(/_/g, " "), who: nm(op.edge_id ?? op.id) });
  switch (kind) {
    case "add_node": return t("rdoor.op.addNode", { who: (typeof node.name === "string" && node.name) || nm(node.id) || nm(op.node_id) });
    case "delete_node": case "remove_node": return t("rdoor.op.removeNode", { who: nm(op.node_id ?? node.id) });
    case "update_node": case "update_field": {
      const who = nm(op.node_id);
      const listed = Array.isArray(op.fields) ? (op.fields as Array<{ field?: unknown }>).map((f) => String(f?.field ?? "")).filter(Boolean) : [];
      const fields = op.field ? [String(op.field)] : listed.length ? listed
        : op.patch && typeof op.patch === "object" ? Object.keys(op.patch as object) : [];
      // the three fields every node has, in words; a data field keeps its key
      const uniq = [...new Set(fields)].map((f) => t(`rdoor.field.${f}`, undefined, "") || f);
      return uniq.length ? t("rdoor.op.change", { field: uniq.join(", "), who }) : t("rdoor.op.changeNode", { who });
    }
    case "add_edge": return rel("rdoor.op.addEdge");
    case "delete_edge": case "remove_edge": return rel("rdoor.op.removeEdge");
    default: return t("rdoor.op.other", { op: kind.replace(/_/g, " "), who: nm(op.node_id ?? op.edge_id ?? op.id) }).replace(/ · $/, "");
  }
}

/** what the person had done and had not arrived, in one sentence and a list */
export function pendingSummary(ops: readonly Record<string, unknown>[], nameOf?: (id: string) => string | null, max = 8): { sentence: string; list: string[] } {
  const list = ops.slice(0, max).map((o) => opWords(o, nameOf));
  if (ops.length > max) list.push(t("rdoor.andMore", { n: String(ops.length - max) }));
  return { sentence: ops.length ? tn("rdoor.pending", ops.length) : t("rdoor.nothingPending"), list };
}

/** the headline of a repaired room: repaired, or brought back to an earlier revision */
export function repairedWords(room: string, f: DoorFrame): string {
  return t(f.method === "restore" ? "rdoor.restored" : "rdoor.repaired", { room });
}

/** a room that does not open: what it is, and what this person can do */
export function unreadableWords(room: string, f: DoorFrame): { head: string; next: string } {
  return {
    head: t("rdoor.unreadable", { room }),
    next: f.may_repair ? t("rdoor.unreadableMay") : t("rdoor.unreadableAsk"),
  };
}

/** a room that opened with a fault open on it (`host_info.room_fault`) */
export function faultWords(room: string, f: DoorFrame): string {
  const origin = f.origin === "rights" || f.origin === "store" || f.origin === "document" ? f.origin : "other";
  return t(`rdoor.fault.${origin}`, { room }) + " " + (f.may_repair ? t("rdoor.unreadableMay") : t("rdoor.unreadableAsk"));
}

/** MICRO-PT128 p.3 · a node's answer that says «this room does not open»:
 *  the header when the page can read it, else the body's `code` (DTC8) */
export function isRoomUnreadableAnswer(status: number, header: string | null, body: unknown): boolean {
  if (status !== 503) return false;
  if ((header ?? "").toLowerCase() === "true") return true;
  return !!body && typeof body === "object" && (body as { code?: unknown }).code === "room_unreadable";
}

/** MICRO-PT128 p.3 · the case number of a node's 5xx (DTC8: `P-` and eight
 *  hex digits), from `X-EM-Problem` or the body's `problem`; null when none */
export function problemCaseOf(header: string | null, body: unknown): string | null {
  const ok = (v: unknown): string | null => (typeof v === "string" && /^P-[0-9A-F]{8}$/i.test(v.trim()) ? v.trim().toUpperCase() : null);
  return ok(header) ?? ok(body && typeof body === "object" ? (body as { problem?: unknown }).problem : null);
}

/** «/v1/rooms/abc/open?x=1» → «/v1/rooms/…/open»: the route, never a room's name */
export function routeOfUrl(url: string): string {
  let p = url;
  try { p = new URL(url).pathname; } catch { p = url.split("?")[0]; }
  return p.replace(/\/v1\/(rooms|files|studies|graphs|problems)\/[^/]+/g, "/v1/$1/…");
}

/** the line a 5xx with its case number leaves: what to give to whoever looks after the node */
export function problemCaseWords(status: number, route: string, kase: string, node: string): string {
  return t("rdoor.problemCase", { status: String(status), route, case: kase, node });
}
