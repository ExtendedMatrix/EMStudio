// Live-sync client (ADR-002, phase 1: ephemeral selection/focus).
//
// EMStudio is always a WebSocket CLIENT. It connects to a host that runs the
// server — EMtools inside Blender (local pairing) or, later, StratiGraph Server. This
// module carries ONLY the ephemeral selection/focus channel: it mutates no
// graph data, so there is no ownership/collision concern (the op-log data
// channel is a separate, later phase).
//
// Wire format (JSON text frames), WIRE 2 — the envelope and the BODY are
// separate namespaces, and `wire.ts` says why at length:
//   { v:2, type:"select", source:"emstudio", payload:{ node_id, node_ids? } }
// `source` (the envelope's) lets a peer ignore its own echo; nothing inside
// `payload` can ever collide with it.

import type { ConnectorDescriptor } from "./connectors";
import type { GraphOp } from "./model";
import type { EmDocument } from "./types";
import { roomUrl } from "./hub";
import { envelope, read as readWire, SOURCE } from "./wire";

function hubUrl(options: { url: string; room: string; token?: string | null;
                           since?: string | null }): string {
  return roomUrl(options.url, options.room,
                 { token: options.token, since: options.since });
}

/** What the connected HOST is editing — surfaced in the footer sidecar badge.
 *  All fields optional so an older host that never sends `host_info` simply
 *  shows less. `label` is a free-form status line the host may push. */
export interface HostInfo {
  /** the host's self-reported tool id, e.g. "emtools" / "blender" */
  tool?: string;
  /** the document the host has open, e.g. "TempluMare.em.json" or a .graphml */
  file?: string;
  /** remote database / project name, when the host is DB-backed */
  database?: string;
  /** any extra status text the host wants displayed verbatim */
  label?: string;
  /**
   * CMD1 · does this host EXECUTE commands (model a proxy, import a geometry)?
   *
   * Declared by the host, never guessed: an affordance that is offered and then
   * refused is worse than one that is greyed out with a reason. An older host
   * that does not say anything is treated as a no — the safe reading of silence
   * when the question is "may I act on your scene".
   */
  accepts_commands?: boolean;
  /** MICRO-BLEND-OFFICINA-2 · the room keeps the leases of the .blend files
   *  (`hold` / `holds` frames, stratigraph-server). An older server says
   *  nothing: no `hold` is sent to it. */
  holds?: boolean;
  /**
   * P5 · what this client may do in the room, decided by the SERVER.
   *
   * A room resolves a role at the door (owner/admin/editor/viewer) and says so
   * here, so a viewer's client can show a read-only session instead of offering
   * editing that leaves and comes back refused. A host that says nothing is
   * treated as writable — that is every EMtools pairing, where the question
   * does not arise.
   */
  role?: string;
  can_write?: boolean;
  /**
   * CONNECTOR · the host's DESCRIPTOR — what it is, what it can do, and what it
   * speaks (`connectors.ts`; the contract itself is `s3dgraphy.contract`).
   *
   * It rides on `host_info` because that is already the frame where a host says
   * what it is: `tool` and `accepts_commands` were the first two answers to the
   * same question, asked one capability at a time. A host that sends no descriptor
   * is not refused — it is a peer from before this existed, and it keeps working
   * with what it does declare.
   */
  connector?: ConnectorDescriptor;
  /**
   * C1 · WHICH DOCUMENT the host has open — the graph's id, not its file name.
   *
   * `file` above is a basename, and a basename identifies nothing: two people
   * can each hold their own `TempluMare.em.json`, and a graph that arrived over
   * a socket has no file at all. This is what a `node_id` actually belongs to,
   * so it is what the two ends compare (`alignment.ts`); `graph_name` is the
   * label a human reads and `graph_ids` is everything the host has loaded —
   * "it is in my other tab" is a different situation from "I do not have it".
   */
  graph_id?: string;
  graph_name?: string;
  graph_ids?: string[];
  /**
   * C2 · what the HOST refuses to take from us — `nothing` | `selection` |
   * `everything`.
   *
   * The half that makes the rule true: a gate on the receiving end is only
   * better than one on the sending end if the other end can find out about it.
   * Without this, "they closed their gate" and "the wire is broken" look the
   * same from here, which is the failure the rearrangement was against.
   */
  accept?: string;
  /** Y6 · the units whose proxy object is in the host's 3D scene (EMtools) */
  scene_proxies?: string[];
  /**
   * MICRO-CORSIA-GRUPPI p.2 · the host RELAYS positions (`layout` frames) to
   * the others in the room and keeps them with the room's document. Declared,
   * never guessed: a host that does not say so does not get them — the
   * positions stay on this screen, as they always have.
   */
  layout?: boolean;
  /** MICRO-GLOBO-INTERAZIONE p.5 · …and the groups' open/closed with them (`folded`) */
  layout_folded?: boolean;
}

/**
 * MICRO-CORSIA-GRUPPI p.2 · the body of a `layout` frame: positions of ONE
 * space. `space` is a group's id — the positions are its `group_spaces` (a
 * paradata group open in place, its soloing, the box's own offset under the
 * group's id); `null` means the entry is gone (the rule's place again).
 */
export interface LayoutPayload {
  /** MICRO-STANZA-POSIZIONI · "" is the Matrix (`layout.positions`) */
  space: string;
  positions: Record<string, { x: number; y: number; w: number; h: number } | null>;
  /** the whole space replaced (a «Recompute layout»): entries not named are gone */
  whole?: boolean;
  /** with a whole Matrix: the archival layout's lanes and canvas */
  swimlanes?: unknown;
  canvas?: unknown;
  /** MICRO-GLOBO-INTERAZIONE p.5 · groups opened (false) or closed (true): a
   *  graph's group, or the view's group of a unit's loose paradata (`implicit-pd:`) */
  folded?: Record<string, boolean>;
  /** set by a ROOM: whose positions these are */
  connection_id?: string;
  author?: string | null;
}

/** The BODY of each message type. The envelope (`v`, `type`, `source`) is
 *  `wire.ts`'s business and is not repeated in any of these. */
export interface SelectPayload {
  node_id: string | null;
  /** full multi-selection (active + others); node_id is the active one */
  node_ids?: string[];
  /** set by a ROOM: whose selection this is. Its presence is what makes the
   *  frame AWARENESS rather than a mirror to follow. */
  connection_id?: string;
  author?: string | null;
}

export interface SnapshotPayload {
  doc: EmDocument;
  /** optional host metadata piggy-backed on the snapshot */
  host?: HostInfo;
  gc_watermark?: string | null;
}

/** B1 · `snapshot_unavailable`: why the host could not send its graph. */
export interface SnapshotUnavailablePayload {
  /** `no_graph_loaded` today; an unknown code is shown with the host's message */
  reason?: string;
  message?: string;
  /** the graphs the host lists without having them loaded */
  graphs?: string[];
  host?: HostInfo;
}

export interface CommandResultPayload {
  cmd_id: string;
  ok: boolean;
  delta?: { nodes?: unknown[]; edges?: unknown[] };
  error?: string;
  repeated?: boolean;
  info?: Record<string, unknown>;
}

export interface OpResultPayload {
  applied: boolean;
  reason?: string;
  op?: Record<string, unknown>;
}

export interface PresencePayload {
  room?: string;
  members?: Array<Record<string, unknown>>;
}

/** P4.3 · what a HUB connection needs that a sidecar one does not. */
export interface HubOptions {
  /** the StratiGraph Server base URL (http/https or ws/wss — both are accepted) */
  url: string;
  room: string;
  /** the access token, held in MEMORY for this session only — never stored, the
   *  same rule the AI key follows: a token on disk is a token that leaks */
  token?: string | null;
  /** how far this client is already synced; drives resume-vs-resync (see `hub.ts`) */
  since?: string | null;
  /** MICRO-PT156 · when `token` stops being good, on THIS computer's clock (ms); null: not known */
  endsAt?: number | null;
  /**
   * MICRO-PT156 · the access, asked before EVERY socket after the first. A room outlives
   * its token (15 minutes on a real node), and until then each retry knocked with the one
   * of the entry. `refused`: the node closed with 4401 on `used`.
   */
  access?: (why: "reopen" | "refused", used: string | null) => Promise<HubAccess>;
}

/** MICRO-PT156 · what can be knocked with: a token, none any more, or nobody to ask now */
export type HubAccess =
  | { state: "ok"; token: string | null; endsAt?: number | null }
  | { state: "expired" }
  | { state: "unreachable" };

/** MICRO-PT156 · the node said no, and asking again by itself is no use: the access has run
 *  out (4401), or the room is not open to this person any more (4403, 4410) */
export interface HubHalt { kind: "access" | "refused"; code: number; reason: string }

export interface SyncCallbacks {
  onSelect: (nodeId: string, nodeIds?: string[]) => void;
  /** a graph mutation arrived from the peer (ADR-002 phase 2 op-log).
   *  `graphId` is the graph of the study it is for, as the envelope names it
   *  (I-2: a room holds the whole study); absent from a peer that does not
   *  name graphs. */
  onOp: (op: GraphOp, graphId?: string) => void;
  /** the host sent its full graph as an .em.json doc (ADR-002 snapshot-READ):
   * "sync mode = see the host's data". Replaces the local document. */
  onSnapshot: (doc: EmDocument) => void;
  /** the host reported what it is editing (tool / file / database) */
  onHostInfo?: (info: HostInfo) => void;
  /**
   * B1 · the host was ASKED for its graph and has none to give — Blender with
   * the graph listed in its EM panel but not loaded. It used to answer nothing
   * (`request_snapshot` fell through every branch), and an empty canvas with a
   * green connection reads as a broken app. `reason` is a code this client
   * turns into a sentence in its own language; `message` is the host's.
   */
  onSnapshotUnavailable?: (info: SnapshotUnavailablePayload) => void;
  /** MICRO-CORSIA-GRUPPI p.2 · somebody moved things inside a group (only
   *  from a host that declares `layout`) */
  onLayout?: (body: LayoutPayload, graphId?: string) => void;
  /** P4.3 · the room roster / awareness changed (relay only) */
  onPresence?: (message: Record<string, unknown>) => void;
  /** MICRO-BLEND-OFFICINA-2 · the room's leases of the .blend files (D7, D8):
   *  the whole list, after each change and at the door */
  onHolds?: (message: Record<string, unknown>) => void;
  /** …and a `hold` of mine the room refused (held by somebody else) */
  onHoldRefused?: (message: Record<string, unknown>) => void;
  /** P4.3 · SOMEBODY ELSE selected something. Awareness, never my selection. */
  onPeerSelect?: (message: Record<string, unknown>) => void;
  /** P4.3 · the hub answered one of MY operations (applied, or stale) */
  onOpResult?: (message: Record<string, unknown>) => void;
  /** P4.3 · the socket dropped and a reconnect is scheduled / has happened.
   *  Reported so the UI can say "reconnecting" instead of going quiet. */
  onReconnect?: (attempt: number, delayMs: number) => void;
  /** P5 · the room REFUSED something this client sent, and said why.
   *
   *  A refusal that arrives and is dropped is indistinguishable from a message
   *  that never arrived: the edit vanishes and the room looks broken. So it is
   *  surfaced, with the role the server resolved. */
  onDenied?: (info: { verb?: string; reason?: string; role?: string;
                      can_write?: boolean }) => void;
  /** WIRE 2 · a frame this client cannot read — another protocol version, or a
   *  host that answered `error`. Surfaced rather than dropped: a host talking
   *  a different wire looks exactly like a host that has gone quiet, and the
   *  user deserves the difference. */
  onWireMismatch?: (reason: string) => void;
  /** CMD1 · the host answered a command: a delta to merge, or an error */
  /** MICRO-BLEND-OFFICINA-1 · EM Tools asks EMStudio to open a place
   *  (`{what: "prepare", container, blend, em_json}`) */
  onOpen?: (payload: Record<string, unknown>) => void;
  /** MICRO-PX8 · Blender wrote proxy files and says which (`proxies_sent`):
   *  `{graph_id, emjson, folder, items: [{unit_id, unit_name, url, checksum, size_bytes}]}` */
  onProxiesSent?: (payload: Record<string, unknown>) => void;
  /** MICRO-SC1 · Blender answered a `study_offer` of ours (`study_offer_result`):
   *  accepted with its numbers, or refused with the reason. The answer to
   *  something this end asked: never gated. */
  onStudyOfferResult?: (payload: Record<string, unknown>) => void;
  onCommandResult?: (result: {
    cmd_id: string; ok: boolean;
    delta?: { nodes?: unknown[]; edges?: unknown[] };
    error?: string; repeated?: boolean; info?: Record<string, unknown>;
  }) => void;
  /**
   * C1 · what to tell the other end about OUR document, when it is asked for.
   *
   * A provider and not a value, because the answer changes while the connection
   * lives — a slot switch, a file opened — and a descriptor captured at connect
   * time would make the comparison run against a photograph.
   */
  describeSelf?: () => Record<string, unknown>;
  /**
   * MICRO-PT127 p.2–3 · THE ROOM CLOSED ITS DOOR AND SAID WHY — not a network.
   *
   * `4409`: the room was repaired (or brought back to an earlier revision) and
   * this copy is retired: open it again (`room_repaired` before it). `4503`:
   * the room's document does not open and needs a repair (`room_unreadable`,
   * with `may_repair`). Neither is asked again by itself: reconnecting would
   * replay this copy's work over the repaired room, or knock forever at a
   * door that says it is broken. `frame` is the body that came before the
   * close (null when it did not arrive).
   */
  onDoorClosed?: (code: number, frame: Record<string, unknown> | null, room: string) => void;
  /** MICRO-PT156 · still in the room, but nothing is asked again until `resume` */
  onHalt?: (halt: HubHalt) => void;
  /** MICRO-PT156 · a new socket with a new token took over from one still alive: nothing
   *  was missed, the document stays as it is. `info` is the new socket's `host_info` */
  onHandover?: (info: HostInfo) => void;
  onStatus: (state: "connecting" | "open" | "closed") => void;
}

/** MICRO-PT127 · the close codes a ROOM uses to say why it closed (stratigraph-
 *  server `ws.py`: REPAIRED_CLOSE, UNREADABLE_CLOSE) — never retried */
export const ROOM_REPAIRED_CLOSE = 4409;
export const ROOM_UNREADABLE_CLOSE = 4503;
export function isDoorClose(code: number): boolean {
  return code === ROOM_REPAIRED_CLOSE || code === ROOM_UNREADABLE_CLOSE;
}

/**
 * C2 · ONE GATE, AND IT SITS WITH WHOEVER RECEIVES.
 *
 * This used to be a four-state DIRECTION (`off`/`send`/`receive`/`both`) that
 * also held traffic back on the way out. The decision of 12-09-2026 (§6) takes
 * the outbound half away, and the argument is not consent but **observability**:
 *
 *   In a sidecar the two tools are PEERS — one person on two screens, or two
 *   who are talking to each other — so nobody is being subjected to anything.
 *   But a gate on the way OUT is invisible to the other end: whoever is not
 *   receiving cannot tell «has not sent» from «got lost», and that is one of
 *   the three indistinguishable silences this work exists to separate. A gate
 *   on the way IN is always declared by whoever closed it — they see it in
 *   their own footer, and they can see themselves refusing.
 *
 * Three values and not four, because on the way in `off` and `send` were the
 * same fact (nothing lands), while a selection and an operation are different
 * in kind: somebody else's selection moves my viewport, somebody else's
 * operation **changes my document**. Putting them in one box was an accident of
 * the old vocabulary, not a choice.
 *
 *   nothing     — nothing from the host lands here
 *   selection   — the host's selection lands; its graph edits do not
 *   everything  — both land. The behaviour that has always existed, and the default
 *
 * NOT governed by this: the snapshot (it is how a sidecar comes to show the
 * host's document at all — refusing it would make connecting look like a broken
 * app rather than a quiet one), `host_info`, `presence`, `command_result`,
 * `op_result` and `denied` — answers and announcements, never echoes.
 *
 * The name and the three values are the same on the EMtools side
 * (`em_sync_accept`, `sync_manager/operators.py`): one vocabulary, so somebody
 * switching between the two applications does not have to learn it twice.
 */
export type SyncAccept = "nothing" | "selection" | "everything";

export const SYNC_ACCEPTS: SyncAccept[] = ["nothing", "selection", "everything"];

// `SOURCE` now lives in `wire.ts` beside the envelope it belongs to: one
// spelling of "who is speaking", used by both the builder and the echo guard.

/** MICRO-PT156 · the relay's words for «who are you?», «not you», «in the trash» */
export const ACCESS_CLOSE = 4401;
const REFUSED_CLOSES = [4403, 4410];
/** how long a handover waits for the old socket to prove it is alive */
export const HANDOVER_MS = 5000;

/** a socket getting ready to take over: what it received, not read yet */
interface Handover {
  ws: WebSocket; token: string | null; endsAt: number | null;
  frames: string[]; info: Record<string, unknown> | null; snapshot: boolean;
  /** the old socket has seen the new one come in: it had everything up to there */
  seen: boolean; timer: number;
}

/** Y1 · how often a sidecar asks again for a host that is not there */
export const SIDECAR_RETRY_MS = 3000;

export class SyncClient {
  private ws: WebSocket | null = null;
  private url = "";
  private cb: SyncCallbacks | null = null;
  private manualClose = false;
  /** C2 · default `everything`: it is exactly today's behaviour, so the control
   *  existing changes nothing until somebody chooses otherwise. */
  private accept: SyncAccept = "everything";
  /**
   * P5 · what the ROOM said this client may do — NOT a user choice.
   *
   * It used to ride on the sync direction (`setDirection("receive")` was how a
   * read-only room was enforced), and when C2 took the outbound gate away that
   * enforcement would have vanished with it. So it gets its own guard, which is
   * the honest shape anyway: a refusal declared by a server is a different kind
   * of fact from a preference chosen by a person, and the two were only sharing
   * a mechanism because one happened to be there.
   *
   * It stops OPERATIONS, not selection: a viewer's awareness is welcome in a
   * room, and it is the edit the server would refuse.
   */
  private writable = true;
  //: P4.3 · reconnect state. Phase 1 deliberately had none ("no auto-reconnect")
  //: because a sidecar is a laptop pairing you re-establish by hand. A ROOM is
  //: not: a dropped Wi-Fi must not end a session, and coming back is where the
  //: rebase check belongs.
  private hub: HubOptions | null = null;
  //: Y1 · a SIDECAR pairing wanted by the person: it is tried again, every few
  //: seconds, while the host is not there (Blender reopening a file stops its
  //: bridge, and dev.17 stayed disconnected until Mode › Sidecar was chosen again)
  private sidecar = false;
  private attempt = 0;
  private retryTimer: number | null = null;
  /** MICRO-PT127 · the `room_repaired` / `room_unreadable` body, kept for the close that follows it */
  private doorFrame: Record<string, unknown> | null = null;
  /** MICRO-PT156 */
  private halt: HubHalt | null = null;
  private next: Handover | null = null;
  /** 4401 in a row: a token just renewed and refused again is not renewed for ever */
  private refusals = 0;
  /** one road at a time to the next socket: an answer that comes late is dropped */
  private turn = 0;

  get halted(): HubHalt | null { return this.halt; }
  /** the token the open socket came in with */
  get socketToken(): string | null { return this.hub?.token ?? null; }
  /** the open socket's token has run out: the relay refuses what it writes, and closes */
  get lapsed(): boolean {
    const end = this.hub?.endsAt;
    return typeof end === "number" && Date.now() >= end;
  }
  /** what is written now arrives (else it waits here) */
  get ready(): boolean { return this.connected && !this.lapsed; }

  get syncAccept(): SyncAccept {
    return this.accept;
  }

  /** Change what this client accepts. Takes effect immediately — including on a
   *  connection already open, which is the point: you close the gate when the
   *  other person starts working, not before. */
  setAccept(accept: SyncAccept): void {
    this.accept = accept;
  }

  /** P5 · what the ROOM allows. Believed, never chosen here. */
  setWritable(writable: boolean): void {
    this.writable = writable;
  }

  get canWrite(): boolean {
    return this.writable;
  }

  private get acceptsSelection(): boolean {
    return this.accept === "selection" || this.accept === "everything";
  }

  private get acceptsOps(): boolean {
    return this.accept === "everything";
  }

  get connected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  connect(url: string, cb: SyncCallbacks): void {
    this.disconnect();
    this.url = url;
    this.cb = cb;
    this.hub = null;              // a sidecar pairing: no room, a short retry (Y1)
    this.sidecar = true;
    this.manualClose = false;
    this.attempt = 0;
    this.open();
  }

  /**
   * P4.3 · join a ROOM on an StratiGraph Server (the hub mode).
   *
   * Same client, same wire, a different endpoint — which is the whole point of
   * P4.2 having spoken the protocol EMStudio already knew. What is new here is
   * that the connection is expected to LAST: it reconnects with a backoff, and
   * every (re)join carries `since`, so the hub can send only what was missed.
   */
  connectHub(options: HubOptions, cb: SyncCallbacks): void {
    this.disconnect();
    this.sidecar = false;
    this.hub = { ...options };
    this.cb = cb;
    this.manualClose = false;
    this.attempt = 0;
    this.url = hubUrl(this.hub);
    this.open();
  }

  /** Where this client is synced to — updated by the app as ops are applied, so
   *  a reconnect resumes instead of reloading. */
  setSince(since: string | null): void {
    if (this.hub) this.hub.since = since;
  }

  get room(): string | null {
    return this.hub?.room ?? null;
  }

  /** Still IN the room — connected, or without network and asking again. Only
   *  leaving (`disconnect`) ends it: a dropped Wi-Fi is not a door. */
  get inRoom(): boolean {
    return !!this.hub && !this.manualClose;
  }

  /** MICRO-PT156 · the next socket of the room, with an access asked now */
  private async reopen(why: "reopen" | "refused"): Promise<void> {
    const hub = this.hub;
    if (!hub || this.manualClose) return;
    const turn = ++this.turn;
    if (hub.access) {
      const a = await hub.access(why, hub.token ?? null).catch((): HubAccess => ({ state: "unreachable" }));
      if (turn !== this.turn || this.hub !== hub || this.manualClose) return;
      if (a.state === "expired") { this.stop({ kind: "access", code: ACCESS_CLOSE, reason: "" }); return; }
      if (a.state === "unreachable") { this.retryLater(); return; }
      hub.token = a.token;
      hub.endsAt = a.endsAt ?? null;
    }
    this.url = hubUrl(hub);
    this.open();
  }

  // P4.3 · Backoff so a server that is down is not hammered, capped so a session
  // that comes back is not left waiting for minutes; every attempt re-opens with
  // the CURRENT `since`, which is what turns a reconnect into a resume.
  private retryLater(): void {
    this.attempt += 1;
    const delay = Math.min(30_000, 500 * 2 ** Math.min(this.attempt, 6));
    this.cb?.onReconnect?.(this.attempt, delay);
    this.clearRetry();
    this.retryTimer = window.setTimeout(() => { this.retryTimer = null; void this.reopen("reopen"); }, delay);
  }

  private clearRetry(): void {
    if (this.retryTimer !== null) window.clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }

  private stop(halt: HubHalt): void {
    this.halt = halt;
    this.clearRetry();
    this.cb?.onHalt?.(halt);
  }

  /** the network is back, the computer woke up: the wait of the backoff is over */
  retryNow(): void {
    if (this.retryTimer === null || !this.hub || this.manualClose) return;
    this.clearRetry();
    this.attempt = 0;
    void this.reopen("reopen");
  }

  /** there is an access again: knock */
  resume(): void {
    if (!this.hub || this.manualClose || !this.halt) return;
    this.halt = null;
    this.refusals = 0;
    this.attempt = 0;
    void this.reopen("reopen");
  }

  /**
   * MICRO-PT156 · the room goes on with a new token, and nobody notices.
   *
   * The relay reads the token at the door only, so a renewed one needs a new socket; and an
   * ordinary reconnection brings a snapshot that replaces the document in the hands. Here the
   * new socket comes in FIRST. The relay then tells everybody who is in the room, and that
   * frame, on the old socket, says that it is alive and has had everything up to there: the
   * new one goes on, its snapshot unread. No such frame (a computer that slept, a socket dead
   * without saying so): the snapshot is read, as in a reconnection.
   */
  handover(token: string | null, endsAt: number | null = null): boolean {
    if (!this.hub || !this.connected || this.next || this.manualClose) return false;
    let ws: WebSocket;
    try { ws = new WebSocket(hubUrl({ ...this.hub, token, since: null })); } catch { return false; }
    const next: Handover = { ws, token, endsAt, frames: [], info: null, snapshot: false, seen: false,
      timer: window.setTimeout(() => this.handoverDue(next), HANDOVER_MS) };
    this.next = next;
    ws.onmessage = (ev) => {
      if (this.next !== next) return;
      const raw = String(ev.data);
      let type = "", body: Record<string, unknown> = {};
      try { const m = readWire(JSON.parse(raw)); if (m.ok) { type = m.message.type; body = m.message.payload; } } catch { return; }
      next.frames.push(raw);
      if (type === "host_info") next.info = body;
      if (type === "snapshot") next.snapshot = true;
      if (next.seen && next.snapshot) this.takeOver(next, true);
    };
    ws.onclose = () => { if (this.next === next) this.dropHandover(); };
    return true;
  }

  private handoverDue(next: Handover): void {
    if (this.next !== next) return;
    if (next.snapshot) this.takeOver(next, false);
    else this.dropHandover();
  }

  private dropHandover(): void {
    const next = this.next;
    this.next = null;
    if (!next) return;
    window.clearTimeout(next.timer);
    next.ws.onmessage = next.ws.onclose = null;
    try { next.ws.close(); } catch { /* gone */ }
  }

  /** `whole`: nothing was missed, the snapshot is not read */
  private takeOver(next: Handover, whole: boolean): void {
    this.next = null;
    window.clearTimeout(next.timer);
    const old = this.ws;
    if (old) {
      old.onclose = old.onmessage = old.onerror = null;
      try { old.close(); } catch { /* gone */ }
    }
    this.ws = next.ws;
    if (this.hub) { this.hub.token = next.token; this.hub.endsAt = next.endsAt; }
    this.listen(next.ws);
    this.attempt = 0;
    if (!whole) this.cb?.onStatus("open");
    this.announceSelf();
    for (const raw of next.frames) {
      if (whole) {
        const type = (JSON.parse(raw) as { type?: string }).type;
        if (type === "snapshot" || type === "host_info") continue;
      }
      this.receive(raw);
    }
    if (whole) this.cb?.onHandover?.((next.info ?? {}) as HostInfo);
  }

  private open(): void {
    if (!this.url || !this.cb) return;
    this.cb.onStatus("connecting");
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch {
      this.cb.onStatus("closed");
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      this.cb?.onStatus("open");
      // ask the host for its current graph — this is what makes "sync mode"
      // show the host's data (ADR-002 snapshot-READ). No-op if it fails.
      // NOT in a room: the relay sends its snapshot at the door, always (the
      // three frames of the join, `app/ws.py`), and a second one asked here
      // was built BEFORE the work this client re-sends on coming back — it
      // landed on top of it (measured on the table, 12 Oct 2026).
      if (!this.hub) {
        try {
          ws.send(JSON.stringify(envelope("request_snapshot")));
        } catch {
          /* dropped */
        }
      }
      // C1 · …and say what WE have open, so the comparison can happen at the
      // one moment it is still cheap to fix. `client_info` is the verb the
      // ecosystem already has for "the client describes itself"
      // (`stratigraph-server/app/ws.py`): no new message was coined for a
      // question that already had one.
      this.announceSelf();
    };
    this.listen(ws);
  }

  private listen(ws: WebSocket): void {
    ws.onclose = (ev?: CloseEvent) => { if (this.ws === ws) this.dropped(ev); };
    ws.onerror = () => {
      /* onclose follows */
    };
    ws.onmessage = (ev) => { if (this.ws === ws) this.receive(String(ev.data)); };
  }

  private dropped(ev?: CloseEvent): void {
    const code = Number(ev?.code ?? 0);
    const next = this.next;
    if (next?.snapshot && !isDoorClose(code)) { this.takeOver(next, false); return; }   // MICRO-PT156
    this.dropHandover();
    if (this.hub && !this.manualClose && isDoorClose(code)) {
      // MICRO-PT127 · the room said why: out of the room, and NOT asked again
      const room = this.hub.room;
      const frame = this.doorFrame;
      this.doorFrame = null;
      this.manualClose = true;
      this.hub = null;
      this.ws = null;
      this.cb?.onStatus("closed");
      this.cb?.onDoorClosed?.(code, frame, room);
      return;
    }
    this.cb?.onStatus("closed");
    if (this.manualClose) return;
    if (!this.hub) {
      if (!this.sidecar) return;
      // Y1 · the host is not there (yet, or any more): ask again, at a short
      // fixed interval — a laptop pairing has nobody to hammer
      this.attempt += 1;
      const delay = SIDECAR_RETRY_MS;
      this.cb?.onReconnect?.(this.attempt, delay);
      this.retryTimer = window.setTimeout(() => {
        this.retryTimer = null;
        if (this.manualClose || !this.sidecar) return;
        this.open();
      }, delay);
      return;
    }
    // MICRO-PT156 · the node says why it closes: an access that ran out is renewed and
    // tried once more, never waited for like a network; a refusal is not asked again
    if (code === ACCESS_CLOSE && this.hub.access) {
      this.refusals += 1;
      if (this.refusals > 1) this.stop({ kind: "access", code, reason: String(ev?.reason ?? "") });
      else void this.reopen("refused");
      return;
    }
    if (REFUSED_CLOSES.includes(code)) { this.stop({ kind: "refused", code, reason: String(ev?.reason ?? "") }); return; }
    this.retryLater();
  }

  private receive(raw: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }
    const answer = readWire(parsed);
    if (!answer.ok) {
      // A host from another protocol version is SAID, not half-understood.
      // Reading a v1 frame as a v2 one is exactly how an edge lost its
      // endpoints, so this refuses and reports instead of guessing.
      this.cb?.onWireMismatch?.(answer.error);
      return;
    }
    const { type, payload, source, graph_id: graphId } = answer.message;
    if (source === SOURCE) return; // ignore our own echo
    const next = this.next;
    if (next && !next.seen && type === "presence" && next.info
        && ((payload as PresencePayload).members ?? []).some((m) => m.id === next.info!.connection_id)) {
      next.seen = true;
      if (next.snapshot) this.takeOver(next, true);
      return;
    }
    // from there on the new socket has it too: it is read once
    if (next?.seen && (type === "op" || type === "layout" || type === "presence")) return;

    if (type === "select") {
      const body = payload as unknown as SelectPayload;
      if (!body.node_id && !body.node_ids?.length) return;
      // P4.3 · a selection frame that says WHO made it is a ROOM frame, and it
      // is AWARENESS: it must not move my selection. Following somebody's
      // clicks is the two-screens mirror (a sidecar), and in a room it would
      // drag every view around whenever anybody looked at something.
      if (body.connection_id) {
        this.cb?.onPeerSelect?.(payload);
      } else if (this.acceptsSelection) {
        // C2 · gated, not disconnected: the socket stays up (the host's
        // document and its status keep arriving), only the echo stops.
        this.cb?.onSelect(body.node_id ?? "", body.node_ids);
      }
    } else if (type === "snapshot") {
      const body = payload as unknown as SnapshotPayload;
      this.refusals = 0;
      this.attempt = 0;
      this.cb?.onSnapshot(body.doc);
      if (body.host) this.cb?.onHostInfo?.(body.host);
    } else if (type === "snapshot_unavailable") {
      const body = payload as unknown as SnapshotUnavailablePayload;
      // the host first: the sentence names it («No graph loaded in Blender»)
      if (body.host) this.cb?.onHostInfo?.(body.host);
      this.cb?.onSnapshotUnavailable?.(body);
    } else if (type === "host_info") {
      this.cb?.onHostInfo?.(payload as HostInfo);
    } else if (type === "open") {
      // MICRO-BLEND-OFFICINA-1 · EM Tools' «Prepare in EMStudio»: an explicit
      // ask of the person at Blender, not an echo — not gated
      this.cb?.onOpen?.(payload as Record<string, unknown>);
    } else if (type === "proxies_sent") {
      // MICRO-PX8 · it would CHANGE THIS DOCUMENT: the gate of an operation
      if (!this.acceptsOps) return;
      this.cb?.onProxiesSent?.(payload as Record<string, unknown>);
    } else if (type === "study_offer_result") {
      // MICRO-SC1 · the answer to OUR offer of the study: not gated
      this.cb?.onStudyOfferResult?.(payload as Record<string, unknown>);
    } else if (type === "presence") {
      // P4.3 · awareness, never gated by the sync direction: knowing who is in
      // the room is not an echo of anybody's work.
      this.cb?.onPresence?.(payload);
    } else if (type === "holds") {
      // a lease is awareness too: who has a .blend open is never gated
      this.cb?.onHolds?.(payload);
    } else if (type === "hold_refused") {
      this.cb?.onHoldRefused?.(payload);
    } else if (type === "op_result") {
      this.cb?.onOpResult?.(payload);
    } else if (type === "command_result") {
      // CMD1 · NOT gated by the sync direction: this is the answer to
      // something this user explicitly asked for, and dropping it would leave
      // the request hanging with no way to tell why.
      this.cb?.onCommandResult?.(payload as unknown as CommandResultPayload);
    } else if (type === "op") {
      // C2 · a stronger refusal than the selection's, and separately chosen:
      // this one would CHANGE THIS DOCUMENT.
      if (!this.acceptsOps) return;
      this.cb?.onOp(payload as unknown as GraphOp, graphId);
    } else if (type === "layout") {
      // a position is not an edit of the graph, but it is the document's
      // (its layout): the same gate as an operation
      if (!this.acceptsOps) return;
      this.cb?.onLayout?.(payload as unknown as LayoutPayload, graphId);
    } else if (type === "denied") {
      // NOT gated by the sync direction: this is the answer to something this
      // user did, and swallowing it would leave them staring at an edit that
      // silently did not happen.
      this.cb?.onDenied?.(payload as { verb?: string; reason?: string });
    } else if (type === "room_repaired" || type === "room_unreadable") {
      // MICRO-PT127 · the room's word before it closes the door (4409 / 4503):
      // kept for the close, which is where it is said
      this.doorFrame = { ...(payload as Record<string, unknown>), type };
    } else if (type === "error") {
      this.cb?.onWireMismatch?.(String(payload.detail ?? "the host reported an error"));
    }
  }

  /** Announce a local selection to the peer (no-op when disconnected).
   * `nodeId` is the active node; `nodeIds` the full multi-selection. */
  sendSelect(nodeId: string | null, nodeIds?: string[]): void {
    // C2 · NOTHING IS HELD BACK HERE. What this client does not send is
    // invisible to the other end, and «has not sent» looks exactly like «got
    // lost». Whoever does not want it refuses it on arrival.
    if (!this.connected || (!nodeId && !nodeIds?.length)) return;
    const body: SelectPayload = { node_id: nodeId };
    if (nodeIds && nodeIds.length > 1) body.node_ids = nodeIds;
    try {
      this.ws!.send(JSON.stringify(envelope("select", body as unknown as Record<string, unknown>)));
    } catch {
      /* dropped */
    }
  }

  /**
   * C1 · tell the other end which document this client has open.
   *
   * Deliberately NOT governed by the accept policy: knowing what the other end
   * is looking at is not an echo of anybody's work, and it is exactly the
   * sentence somebody who closed their gate needs in order to understand why
   * nothing is arriving.
   */
  announceSelf(): void {
    if (!this.connected || !this.cb?.describeSelf) return;
    try {
      this.ws!.send(JSON.stringify(envelope("client_info", this.cb.describeSelf())));
    } catch {
      /* dropped */
    }
  }

  /** Send a graph mutation to the peer/host (no-op when disconnected). */
  sendOp(op: GraphOp | Record<string, unknown>): void {
    // C2 · no preference gate here either (see `sendSelect`). What DOES stop an
    // op is the room having said this client may not write: that is not a
    // choice made at this end, it is a refusal already declared at the other,
    // and sending an edit we have been told will be refused would spend a
    // round-trip to learn what we already know.
    if (!this.writable) return;
    if (!this.connected) return;
    try {
      this.ws!.send(JSON.stringify(
        envelope("op", op as unknown as Record<string, unknown>)));
    } catch {
      /* dropped */
    }
  }

  /**
   * CMD1 · send a command to the host — "model the proxy for this unit".
   *
   * Deliberately NOT gated by the sync direction. `off` means "do not mirror my
   * selection", which is about an echo; a command is a deliberate act by the
   * person at this end, and silently swallowing it because a mirror is off
   * would make the button lie. What DOES gate it is the host's consent, and the
   * host is the one who enforces that (it also declares it in `host_info` so
   * the UI can grey the action out instead of failing).
   *
   * Returns false when there is no connection, so the caller can say so.
   */
  /** MICRO-BLEND-OFFICINA-2 · take, renew or release the lease of a .blend in
   *  the room (`key`: its path relative to the project). Sent only when the
   *  room said it keeps leases (`host_info.holds`); false when not sent. */
  sendHold(action: "take" | "renew" | "release", key: string, host: string, force = false): boolean {
    if (!this.connected || !this.ws) return false;
    try {
      this.ws.send(JSON.stringify(envelope("hold", { action, key, host, client: "emstudio",
                                                     ...(force ? { force: true } : {}) })));
      return true;
    } catch {
      return false;
    }
  }

  sendCommand(msg: object): boolean {
    if (!this.connected) return false;
    // MICRO-PT156 · refused at the relay, and the socket closed on it: it waits for the new one
    if (this.lapsed && ["op", "layout", "request_save", "request_snapshot"].includes(String((msg as { type?: unknown }).type))) return false;
    try {
      this.ws!.send(JSON.stringify(msg));
      return true;
    } catch {
      return false;
    }
  }

  /** MICRO-SC1 · offer the study open here to the paired host (`study_offer`):
   *  `{path, graph_id, graph_code, reason}`. Only in a sidecar pairing (a room
   *  is not a Blender on this computer); false when not sent. */
  sendStudyOffer(payload: { path: string; graph_id: string; graph_code: string;
                            reason: "auto" | "asked" }): boolean {
    if (!this.connected || this.inRoom || !this.ws) return false;
    try {
      this.ws.send(JSON.stringify(envelope("study_offer", payload as unknown as Record<string, unknown>)));
      return true;
    } catch {
      return false;
    }
  }

  /** Ask the host (EMtools) to persist its em.json before we leave Sidecar
   *  mode — the host owns the canonical file (ADR-002 §4). Fire-and-forget. */
  sendRequestSave(): void {
    if (!this.connected) return;
    try {
      this.ws!.send(JSON.stringify(envelope("request_save")));
    } catch {
      /* dropped */
    }
  }

  /** Y1 · a sidecar pairing is waiting for its host (closed, retry pending) */
  get retrying(): boolean {
    return this.sidecar && !this.manualClose && !this.connected;
  }

  disconnect(): void {
    this.manualClose = true;
    this.turn += 1;
    this.dropHandover();
    this.halt = null;
    this.refusals = 0;
    this.hub = null;
    this.sidecar = false;
    this.clearRetry();
    const wasConnected = this.ws !== null;
    if (this.ws) {
      try {
        // Detach handlers first so the async onclose doesn't double-fire the
        // status after we've already emitted it below.
        this.ws.onclose = null;
        this.ws.onerror = null;
        this.ws.close();
      } catch {
        /* ignore */
      }
      this.ws = null;
    }
    // Emit "closed" synchronously. Relying on ws.onclose is unreliable once
    // the socket is dropped (and in the Tauri webview it may not fire at
    // all), which left the UI stuck in "Sidecar mode" after New/Open.
    if (wasConnected) this.cb?.onStatus("closed");
  }
}
