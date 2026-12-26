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
 *     (`origin`: store / document / rights), with `may_repair` too.
 *
 * What this module decides is pure (the checks call it): the words, the name
 * of the file the work not yet arrived is set aside in, the summary of that
 * work. The page's glue (dialogs, the disk, reopening) is main.ts's.
 */
import { t, tn } from "./i18n";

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

/** an operation in words, short: «update dating · US12», «add node», «delete edge e4» */
export function opWords(op: Record<string, unknown>, nameOf: (id: string) => string | null = () => null): string {
  const verb = String(op.op ?? "op").replace(/_/g, " ");
  const id = String(op.node_id ?? op.edge_id ?? op.id ?? "");
  const field = op.field ? ` ${String(op.field)}` : "";
  const who = id ? (nameOf(id) ?? id) : "";
  return `${verb}${field}${who ? ` · ${who}` : ""}`;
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
