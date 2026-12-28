/**
 * MICRO-PT140 p.8 · the names of the people of a room, those not connected too:
 * `GET /v1/rooms/{id}/people` (stratigraph-server 107ed07), read with the token
 * in the header.
 *
 * Read ONCE at the entrance, and again only when an author appears that the last
 * answer did not hold, with a limit. A node that has not the route yet (404), a
 * reader who may not ask (401, 403) or no network: nothing is said, nothing is
 * asked again in this stay, and every iD stays an iD.
 *
 * The names are read and shown. They are never written in the graph.
 */
import { bareOrcid } from "./person-words";

export type PersonVerification = "orcid" | "attested" | "unverified" | "corrected" | "unknown";
/** MICRO-PT144 · `corrected_to`: the right iD, when `verification` is
 *  `corrected` (stratigraph-server, E.D. 28 Dec 2026) — given only if the node gives it */
export interface RoomPerson { orcid: string; name?: string; verification: PersonVerification | string; member: boolean; corrected_to?: string }
/** `operations_unread`: the node could not read the room's register of
 *  operations, and the list lacks its authors (present only then) */
export interface RoomPeopleAnswer { room?: string; people?: Array<Partial<RoomPerson>>; stamps_unread?: unknown; operations_unread?: unknown }

/** another reading only after this long, and this many at most in one stay */
export const PEOPLE_GAP_MS = 20_000;
export const PEOPLE_MORE = 5;

/** the sign the app puts beside a person nobody has verified (the identities' list) */
export const UNVERIFIED_SIGN = "◌";

const keyOf = (id: string): string => bareOrcid(id).toUpperCase();

export interface RoomPeopleHost {
  /** the answer of the node; it throws on a refusal */
  ask(room: string): Promise<RoomPeopleAnswer>;
  /** names or states changed: draw again */
  changed(): void;
  /** the node could not read its stamps: only today's members are in the list */
  stampsUnread(room: string): void;
  /** MICRO-PT144 · the same, for the register of the room's operations */
  operationsUnread?(room: string): void;
  now?(): number;
  later?(fn: () => void, ms: number): void;
}

export class RoomPeople {
  private room: string | null = null;
  private people = new Map<string, RoomPerson>();
  /** the authors an answer did not hold: never a reason to ask twice */
  private missed = new Set<string>();
  private wanted = new Set<string>();
  private more = 0;
  private at = 0;
  private busy = false;
  private waiting = false;
  private silent = false;
  private stay = 0;
  constructor(private host: RoomPeopleHost) {}

  /** in a room: one reading; the same room again (a reconnection) asks nothing */
  enter(room: string): void {
    if (this.room === room) return;
    this.leave();
    this.room = room;
    void this.read();
  }
  /** out of the room: its people are forgotten with it */
  leave(): void {
    this.stay++;
    this.room = null;
    this.people.clear(); this.missed.clear(); this.wanted.clear();
    this.more = 0; this.at = 0; this.busy = this.waiting = this.silent = false;
  }
  of(id: string): RoomPerson | null { return this.people.get(keyOf(id)) ?? null; }
  /** the name the node gives, or null (never an iD dressed as a name) */
  name(id: string): string | null {
    const p = this.of(id);
    const n = p?.name?.trim();
    return n && keyOf(n) !== keyOf(id) ? n : null;
  }
  /** an author nobody here knows by name */
  unknown(id: string): void {
    const k = keyOf(id);
    if (!this.room || this.silent || !/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(k)) return;
    if (this.people.has(k) || this.missed.has(k) || this.wanted.has(k)) return;
    this.wanted.add(k);
    this.again();
  }
  /** the probes' seam */
  state(): { room: string | null; people: number; more: number; silent: boolean } {
    return { room: this.room, people: this.people.size, more: this.more, silent: this.silent };
  }

  private again(): void {
    if (this.busy || this.waiting || this.silent || !this.wanted.size || this.more >= PEOPLE_MORE) return;
    const now = this.host.now?.() ?? Date.now();
    const wait = Math.max(0, this.at + PEOPLE_GAP_MS - now);
    const stay = this.stay;
    this.waiting = true;
    (this.host.later ?? ((fn, ms) => { setTimeout(fn, ms); }))(() => {
      if (stay !== this.stay) return;
      this.waiting = false;
      this.more++;
      void this.read();
    }, wait);
  }
  private async read(): Promise<void> {
    const room = this.room, stay = this.stay;
    if (!room || this.busy) return;
    this.busy = true;
    let got: RoomPeopleAnswer | null = null;
    try { got = await this.host.ask(room); } catch { /* an older node, a refusal, no network: as before */ }
    if (stay !== this.stay) return;
    this.busy = false;
    this.at = this.host.now?.() ?? Date.now();
    if (!got || !Array.isArray(got.people)) { this.silent = true; return; }
    for (const p of got.people) {
      if (typeof p?.orcid !== "string" || !p.orcid.trim()) continue;
      this.people.set(keyOf(p.orcid), { orcid: bareOrcid(p.orcid), verification: String(p.verification ?? "unknown"), member: p.member !== false,
        ...(typeof p.name === "string" && p.name.trim() ? { name: p.name.trim() } : {}),
        ...(typeof p.corrected_to === "string" && p.corrected_to.trim() ? { corrected_to: bareOrcid(p.corrected_to) } : {}) });
    }
    for (const k of this.wanted) if (!this.people.has(k)) this.missed.add(k);
    this.wanted.clear();
    if (got.stamps_unread && this.more === 0) this.host.stampsUnread(room);
    if (got.operations_unread && this.more === 0) this.host.operationsUnread?.(room);
    this.host.changed();
  }
}
