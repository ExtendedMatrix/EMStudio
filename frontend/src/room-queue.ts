// MICRO-PT157 (E.D., 29 Dec 2026) · what a room has not had yet, kept PER ROOM.
//
// The queue was one for the whole app and lived in memory: leaving with six changes waiting said
// nothing, a tab closed lost them, and another room entered from the same page was sent them.
// Now each room of each node has its own, with whose it is; it is written on this computer
// (localStorage) while something waits, and taken back at the next entry by the same person —
// from this tab, from another one, from the app opened tomorrow.
//
// Sent twice does no harm (an operation carries its clock, the room answers `idempotent`):
// two tabs that both find the same work need no more care than the lock below.
import { opKey, type HubOp } from "./hub";

export interface Rect { x: number; y: number; w: number; h: number }
export interface RoomMove { graphId?: string; space: string; id: string; rect: Rect | null }
export interface RoomSeat { node: string; room: string }
export interface KeptWork {
  /** whose: the room signs an operation with who SENDS it. Null: a node that verifies nobody */
  by: string | null;
  at: number;
  /** how far this copy was synced: what is older than the room's memory is stamped again */
  base: string | null;
  ops: HubOp[];
  moves: [string, RoomMove][];
  places: [string, Rect | null][];
}
/** `disk`: it outlives the page. `page`: this computer refused the write, it lives as long as the page */
export type KeptWhere = "disk" | "page";

const PREFIX = "emstudio.room.kept.";
const LOCK = "emstudio.tab.";
const tidy = (node: string): string => node.trim().replace(/\/+$/, "").toLowerCase().replace(/^(https?:\/\/)(127\.0\.0\.1|\[::1\])(?=[:/]|$)/, "$1localhost");
export const seatKey = (s: RoomSeat): string => `${tidy(s.node)}|${s.room}`;
export const countOf = (w: KeptWork | null): number => (w ? w.ops.length + w.moves.length : 0);

/** two works of one room, one: the later hand on the same node's place */
export function joined(a: KeptWork | null, b: KeptWork): KeptWork {
  if (!a) return b;
  const [old, late] = a.at <= b.at ? [a, b] : [b, a];
  const ops = new Map<string, HubOp>();
  for (const op of [...old.ops, ...late.ops]) ops.set(opKey(op), op);
  return { by: late.by, at: late.at,
    base: a.base && b.base ? (a.base < b.base ? a.base : b.base) : a.base ?? b.base,
    ops: [...ops.values()], moves: [...new Map([...old.moves, ...late.moves])],
    places: [...new Map([...old.places, ...late.places])] };
}

interface Stored extends KeptWork { /** the tab is in the room with it, at work */ live?: boolean }

export class RoomQueues {
  readonly tab = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  /** only what the computer refused to write */
  private page = new Map<string, KeptWork>();
  private written = new Set<string>();
  private tabs = new Set<string>();

  constructor(private store: Storage | null) {
    try { void navigator.locks?.request(LOCK + this.tab, () => new Promise(() => { /* as long as the page lives */ })); } catch { /* no locks: see the head */ }
  }

  /** which tabs are open now: asked before a room is entered */
  async look(): Promise<void> {
    try {
      const q = await navigator.locks?.query();
      this.tabs = new Set((q?.held ?? []).map((l) => String(l.name ?? "")).filter((n) => n.startsWith(LOCK)).map((n) => n.slice(LOCK.length)));
    } catch { /* none known */ }
  }

  private mine(s: RoomSeat): string { return `${PREFIX}${this.tab}|${seatKey(s)}`; }

  /** this tab's work for a room, as it stands; nothing waiting: nothing kept. */
  write(s: RoomSeat, w: KeptWork, live: boolean): KeptWhere {
    const k = this.mine(s);
    this.page.delete(k);
    if (!countOf(w)) {
      if (this.written.delete(k)) try { this.store?.removeItem(k); } catch { /* as it was */ }
      return "disk";
    }
    try {
      if (!this.store) throw new Error("no storage");
      this.store.setItem(k, JSON.stringify({ ...w, live } satisfies Stored));
      this.written.add(k);
      return "disk";
    } catch {
      // the one written before is older than this: it must not come back in its place
      try { this.store?.removeItem(k); } catch { /* nothing there */ }
      this.written.delete(k);
      this.page.set(k, w);
      return "page";
    }
  }

  private read(k: string): Stored | null {
    try {
      const v = JSON.parse(this.store?.getItem(k) ?? "null") as Stored | null;
      return v && Array.isArray(v.ops) && Array.isArray(v.moves) && Array.isArray(v.places) ? v : null;
    } catch { return null; }
  }

  /** what this tab keeps for a room it is not in */
  mineOf(s: RoomSeat): KeptWork | null {
    const k = this.mine(s);
    return this.page.get(k) ?? this.read(k);
  }

  /** …with something more (written in a room open here and not the connected one) */
  add(s: RoomSeat, w: KeptWork): KeptWhere { return this.write(s, joined(this.mineOf(s), w), false); }

  private keysOf(s: RoomSeat): string[] {
    const end = `|${seatKey(s)}`, out = new Set<string>();
    for (const k of this.page.keys()) if (k.endsWith(end)) out.add(k);
    try {
      for (let i = 0; i < (this.store?.length ?? 0); i++) {
        const k = this.store!.key(i);
        if (k?.startsWith(PREFIX) && k.endsWith(end)) out.add(k);
      }
    } catch { /* none */ }
    return [...out];
  }

  /** The work kept for a room, taken by who has come in; somebody else's stays, and is said. */
  take(s: RoomSeat, isMine: (by: string | null) => boolean): { work: KeptWork | null; others: { by: string | null; n: number }[] } {
    let work: KeptWork | null = null;
    const others: { by: string | null; n: number }[] = [];
    for (const k of this.keysOf(s)) {
      const w = this.page.get(k) ?? this.read(k);
      if (!w) continue;
      const tab = k.slice(PREFIX.length).split("|")[0];
      // at work: in another tab, or in this one (its queues are the ones in memory)
      if ((w as Stored).live && (tab === this.tab || this.tabs.has(tab))) continue;
      if (!isMine(w.by)) { others.push({ by: w.by, n: countOf(w) }); continue; }
      work = joined(work, { by: w.by, at: w.at, base: w.base, ops: w.ops, moves: w.moves, places: w.places });
      this.forget(k);
    }
    return { work, others };
  }

  private forget(k: string): void {
    this.page.delete(k);
    this.written.delete(k);
    try { this.store?.removeItem(k); } catch { /* as it was */ }
  }

  /** the room is no more */
  drop(s: RoomSeat): void { for (const k of this.keysOf(s)) this.forget(k); }
}
