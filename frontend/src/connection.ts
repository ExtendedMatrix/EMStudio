/**
 * MICRO-IL-GIRO-DELLA-DEV17 · K1, K2, X2 — where this session is connected, said
 * in one line, and the panels behind it.
 *
 * The footer said «Standalone» and nothing else: which node, how you entered it,
 * whether it answers, which room — none of it was on screen (E.D., 3 Oct). The
 * line is now ONE status item, «mode · node · access · reach · room», and it is
 * a button: the click opens the connection panel (the Mode menu's three choices
 * plus the node and the room, with their gestures), and from there the room's
 * settings (members, roles, invitations — the node's own API, nothing new).
 *
 * «The network» (online with the StratiGraph network / isolated) has nothing to
 * read on the server yet: what is shown is what can be measured, the NODE
 * reachable or not, and the panel says that the network is not reported.
 *
 * Pure in the sense that matters: no store, no sync client. The caller hands in
 * the state and the gestures, and every request to the node goes through the
 * `NodeApi` it supplies (so the bench can point it anywhere).
 */

import { t } from "./i18n";
import { stateBadge, stateIds } from "./state-symbols";

export type Reach = "unknown" | "reachable" | "unreachable";
/** `room_token` (TAVOLO, 12 Oct 2026): in a room with a token handed at the door
 *  and no sign-in of this app — the room said who it is (`host_info.author`). */
export type Access = "orcid_node" | "node_password" | "declared" | "none" | "expired" | "room_token";

/** A3 · the access as the panel says it: «entered with …», or, when the node's
 *  token has run out and cannot be renewed, «expired — sign in again». */
export function accessLine(access: Access): string {
  return access === "expired" ? t("conn.accessExpired")
    : t("conn.enteredWith", { how: t(`conn.access.${access}`) });
}
export type SessionMode = "standalone" | "sidecar" | "hub";

export interface ConnectionState {
  mode: SessionMode;
  /** the node's address as written in Settings, or "" */
  node: string;
  access: Access;
  reach: Reach;
  /** the room this session is in (connected), or null */
  room: string | null;
  /** the room's title when the node told us */
  roomTitle?: string | null;
  /** Y1 · a sidecar pairing waiting for its host */
  waiting?: boolean;
  /** Z · the host of a sidecar, as it named itself («Blender») */
  hostTool?: string | null;
  /** Z · the file the host has open (`host_info.file`), or its graph's name */
  hostFile?: string | null;
  /** B1 · what the host said it cannot do («no graph loaded in Blender») */
  notice?: string | null;
  /** C1 · the two ends are on different documents: the sentence, or null */
  misaligned?: string | null;
  /** a room's socket dropped and is being asked again */
  reconnecting?: boolean;
  /** MICRO-PT156 · the node said no and is not asked again: the access, or the room itself */
  halted?: "access" | "refused" | null;
  /** …the access is being renewed · this computer has no network at all */
  renewing?: boolean;
  offline?: boolean;
  /** TAVOLO 8 · this session's edits the room has not confirmed yet */
  waitingOps?: number;
  /** I1 · the room said this session may not write */
  readOnly?: boolean;
  /** I1 · the role the room resolved for this session, when it said one */
  role?: string | null;
  /** I1 · where this session's edits are with the room */
  sync?: "aligned" | "pending" | "conflict" | null;
  /** FIRMA DELLA NASCITA · the person this session entered the node as (the
   *  room's author, or who `/v1/whoami` confirmed), with the role in the room;
   *  `local` = this computer's identity when it is SOMEBODY ELSE. Null when
   *  this session has not entered the node. */
  who?: { name: string | null; orcid: string | null; role: string | null;
          local?: string | null } | null;
  /** MICRO-DOVE-CHI-MENU p.3 · the nodes this computer knows (Settings ▸
   *  Connections), the active one first, each with what was measured of it */
  nodes?: NodeEntry[];
  /** …and the synchronised app's address (`ws://localhost:8788`) */
  appUrl?: string;
  /** MICRO-COR05 E10 · the service that answers this page's bridge calls (the
   *  disk, s3Dgraphy, the jobs): its address and what its `/health` says */
  service?: ServiceSeen | null;
  /** MICRO-PT142 · the page is served by a node (`/em/studio/` beside a
   *  `/v1/node` that answers): «With an app» is not offered (it looks for an
   *  app on `localhost`, which Safari refuses from a node's page), the room
   *  comes first and «On this computer» says what it means online */
  onNode?: boolean;
  /** MICRO-PT142 p.4 · the local service is not needed here and does not
   *  answer: its box is not drawn (nor its line in the tooltip) */
  serviceQuiet?: boolean;
}

/** E10 · what the service at the bridge's address answered, last time asked */
export interface ServiceSeen {
  url: string;
  reach: Reach;
  /** `em_bridge`, or another service that answered there */
  name?: string | null;
  level?: number | null;
  /** the s3Dgraphy it imported */
  s3dgraphy?: string | null;
  /** the desktop's sidecar, or one started by hand / by the installation */
  sidecar?: boolean;
}

/** E10 · one line: who answers the page's service calls, at which address, of
 *  which version — so a page served by the node says what is behind it. */
export function serviceLine(v: ServiceSeen): string {
  if (v.reach !== "reachable") return t("conn.service.none", { url: v.url });
  if (v.name && v.name !== "em_bridge") return t("conn.service.other", { url: v.url, name: v.name });
  const version = [v.level != null ? t("conn.service.level", { n: String(v.level) }) : "",
                   v.s3dgraphy ? `s3Dgraphy ${v.s3dgraphy}` : ""].filter(Boolean).join(" · ");
  return t(v.sidecar ? "conn.service.sidecar" : "conn.service.at", { url: v.url, version: version || "—" });
}

/** p.3 · a known node, as «Where you are» lists it. `access` is THIS session's,
 *  so it is known for the active node only («not entered» for the others). */
export interface NodeEntry {
  url: string;
  active: boolean;
  reach: Reach;
  access: NodeAccess;
}
/** not entered · entered as declared (the node's password, a room's door: the
 *  node attests an iD nobody verified) · accredited (ORCID through the node) ·
 *  expired (the node's token ran out) */
export type NodeAccess = "none" | "declared" | "accredited" | "expired";

/** p.3 · this session's access, as the node list says it */
export function nodeAccessOf(access: Access): NodeAccess {
  if (access === "orcid_node") return "accredited";
  if (access === "node_password" || access === "room_token") return "declared";
  if (access === "expired") return "expired";
  return "none";
}

/** p.3 · a request that never reached the node (the browser says «Load
 *  failed», «Failed to fetch», «NetworkError…»): the node does not answer, which
 *  is not the same as the node refusing */
export function unreachableError(error: unknown): boolean {
  if (error instanceof NodeError) return false;
  const m = error instanceof Error ? error.message : String(error);
  return error instanceof TypeError || /Load failed|Failed to fetch|NetworkError|network|ECONNREFUSED|aborted/i.test(m);
}

// ── I1 rimasto (E.D., 4 Oct 2026) · the room, the role and the sync with the
// signs of the ONE list (s3Dgraphy `em_state_symbols.json`, state-symbols.ts),
// the same the files (file.*) and the node finder (node.*) already draw. A
// state the list does not have (the role «admin», «none») keeps its word and
// gets no sign: none is invented here.

/** the room state of a session: inside, inside but read-only, with the other
 *  app on this computer (Q2, E.D. 5 Oct 2026: «⇄» is in the list), or outside */
export function roomStateId(s: Pick<ConnectionState, "mode" | "room" | "readOnly">): string {
  if (s.mode === "hub" && s.room) return s.readOnly ? "room.read_only" : "room.inside";
  if (s.mode === "sidecar") return "room.paired";
  return "room.outside";
}

/** `role.owner` / `role.editor` / `role.viewer`, or null for a role the list lacks */
export function roleStateId(role: string | null | undefined): string | null {
  const id = `role.${role ?? ""}`;
  return role && stateIds().includes(id) ? id : null;
}

/** the role's sign (glyph only, its meaning as the tooltip) beside its word */
export function roleBadge(role: string | null | undefined): HTMLElement {
  const box = el("span", "conn-role-wrap");
  const id = roleStateId(role);
  if (id) box.appendChild(stateBadge(id, false));
  box.appendChild(el("span", "conn-role", t(`room.role.${role ?? "none"}`)));
  return box;
}

/** `https://em.localhost:8443/em` → `em.localhost:8443` (the short address) */
export function shortNode(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/\/+$/, "").replace(/\/em$/, "");
}

/** `em.localhost:8443` → `em.localhost`: the bar says WHICH node, not its port */
export function nodeName(url: string): string {
  return shortNode(url).replace(/:\d+$/, "");
}

/**
 * MICRO-LA-BARRA · ZONE 1, «where you work» — ONE phrase, never a list.
 *
 * It replaced «mode · node · access · reach · room» (dev.17), which said the node
 * in a Sidecar where the node has nothing to do with anything, and the access
 * («node's password») beside an ORCID tick as if they were two identities. What
 * is not about WHERE goes to the panel behind the click.
 */
export function wherePhrase(s: ConnectionState): string {
  if (s.mode === "sidecar") {
    // MICRO-DOVE-CHI-MENU p.3 · «On this computer · with Blender»: the place
    // first, the app second; the file the app has open is in the tooltip
    const tool = s.hostTool || "Blender";
    if (s.waiting) return t("where.sidecarWaiting", { tool });
    return t("where.sidecar", { tool });
  }
  if (s.mode === "hub" && s.room) {
    // TAVOLO 8 · without network the session is still IN the room, and what it
    // has written in the dark is waiting, counted — not «on this computer»
    if (s.reconnecting || s.halted || roomNeedsLogin(s)) {
      return t("where.roomTrouble", { room: s.roomTitle || s.room, what: roomTrouble(s) });
    }
    return t("where.room", { room: s.roomTitle || s.room, node: nodeName(s.node) });
  }
  return t("where.local");
}

/**
 * MICRO-UX5 (E.D. 3 Dec 2026, p.68–72) · THE moves between the three places,
 * decided in one place. dev.165: «In a room» asked for a token pasted by hand,
 * Cancel entered the room anyway (no token, no network), «On this computer»
 * did nothing from a room that was reconnecting, and only «With an app» got
 * out of it. The rules now:
 *
 *  · every move LEAVES what it leaves (a room reconnecting is still a room, an
 *    app waited for is still an app) — so each place can always be left;
 *  · going into a room goes through the node's ACCESS (ORCID or the node's
 *    password, «Io»), never a token pasted; a node with no sign-in at all (a
 *    dev node, open) is entered without one;
 *  · nothing is left before the room is sure to be entered: a node that does
 *    not answer, an access not given (Cancel), a room not chosen leave the
 *    session exactly where it was.
 *
 * `now.paired` is a pairing with an app (connected or waited for);
 * `now.inRoom` a room (connected or reconnecting). For «hub», `f` says what
 * the page knows of the node; `open` is «the node asks no sign-in»,
 * `reachable` whether it answered.
 */
export type WhereStep = "nothing" | "leave" | "pair-app" | "pick-node" | "pick-room" | "node-silent" | "enter-node" | "join-room";
export function whereSteps(now: { inRoom: boolean; paired: boolean; room: string | null; connected: boolean },
                           to: SessionMode,
                           f: { node?: string; room?: string; token?: boolean; open?: boolean; reachable?: boolean } = {}): WhereStep[] {
  const somewhere = now.inRoom || now.paired;
  if (to === "standalone") return somewhere ? ["leave"] : ["nothing"];
  if (to === "sidecar") return now.paired ? ["nothing"] : [...(now.inRoom ? ["leave" as const] : []), "pair-app"];
  if (!f.node) return ["pick-node"];
  if (!f.room) return ["pick-room"];
  if (now.inRoom && now.room === f.room && now.connected) return ["nothing"];
  if (f.reachable === false) return ["node-silent"];
  if (!f.token && !f.open) return ["enter-node"];
  return [...(somewhere ? ["leave" as const] : []), "join-room"];
}

/** MICRO-PT156 · in a room, with an access that ran out: only the person can go on */
export function roomNeedsLogin(s: ConnectionState): boolean {
  return s.mode === "hub" && !!s.room && (s.halted === "access" || s.access === "expired");
}
/**
 * MICRO-PT156 · WHY the room is not reached, and what waits. The bar said «no network» for an
 * access that had run out, and the tester looked at the network. «No network» is said when
 * this computer has none; a node that does not answer is another thing, a refusal another.
 */
export function roomTrouble(s: ConnectionState): string {
  const n = s.waitingOps ?? 0;
  const why = roomNeedsLogin(s) ? "access" : s.halted === "refused" ? "refused" : s.offline ? "offline"
    : s.renewing ? "renewing" : "silent";
  return t(`room.trouble.${why}`) + (n ? ` · ${t(n === 1 ? "room.trouble.waits1" : "room.trouble.waits", { n: String(n) })}` : "");
}

export type Health = "ok" | "warn" | "bad";

/**
 * The dot beside the phrase: green, amber, red.
 *
 * Amber is «it works, and there is something to read in the panel» — a host
 * waited for, a host with no graph loaded, two different documents, a room
 * reconnecting. Red is «it does not work»: the node of the room does not answer.
 * On this computer nothing can fail, so it is green.
 */
export function whereHealth(s: ConnectionState): Health {
  if (s.mode === "sidecar") {
    return s.waiting || s.notice || s.misaligned ? "warn" : "ok";
  }
  if (s.mode === "hub") {
    if (s.reach === "unreachable") return "bad";
    return s.reconnecting || s.halted || s.notice || roomNeedsLogin(s) ? "warn" : "ok";
  }
  return "ok";
}

/**
 * The details the old line carried, for the tooltip of zone 1: still one hover
 * away, never on the bar. In a Sidecar the node is not mentioned at all.
 */
export function whereDetails(s: ConnectionState): string[] {
  const out = [wherePhrase(s)];
  if (s.mode === "sidecar" && s.hostFile) out.push(t("where.sidecarFile", { tool: s.hostTool || "Blender", file: s.hostFile }));
  if (s.notice) out.push(s.notice);
  if (s.misaligned) out.push(s.misaligned);
  if (s.mode !== "sidecar" && s.node) {
    out.push(`${shortNode(s.node)} · ${t(`conn.reach.${s.reach}`)}`);
    if (s.mode === "hub") out.push(accessLine(s.access));
  }
  if (s.service && !s.serviceQuiet) out.push(serviceLine(s.service));
  return out;
}

// ── the room, as the node answers it ─────────────────────────────────────────

export interface RoomInfo {
  room_id: string;
  title: string;
  owner?: string | null;
  members?: { orcid: string; role: string }[];
  your_role?: string | null;
  /** a room nobody declared (opened by name), listed because its ACL names you */
  implicit?: boolean;
  archived_at?: string | null;
}

/**
 * R1 · `GET /v1/rooms`, split the way a person reads it: «Your rooms» (you own
 * them) and «Shared with you» (with the role somebody gave you). The node says
 * both in `your_role` — MEASURED for `dev` (owner everywhere) and `viewer`
 * (viewer/editor on rooms of dev's): no ORCID is compared here. Archived rooms
 * are not offered; the order is by title, as a person looks for a name.
 */
export function splitRooms(rooms: RoomInfo[]): { mine: RoomInfo[]; shared: RoomInfo[] } {
  const live = rooms.filter((r) => !r.archived_at)
    .sort((a, b) => (a.title || a.room_id).localeCompare(b.title || b.room_id));
  return { mine: live.filter((r) => r.your_role === "owner"),
           shared: live.filter((r) => r.your_role !== "owner") };
}
export interface MembersInfo {
  owner?: string | null;
  members: { orcid: string; role: string }[];
  groups?: { group_id: string; role: string; name?: string | null }[];
  your_role?: string | null;
}

/** The calls the room panel makes — `GET /rooms/{id}`, `…/members`, `PUT`/`DELETE
 *  …/members/{orcid}`, `POST …/invites`, `GET …/open` — and nothing else. */
export interface NodeApi {
  /** R1 · the rooms this caller has a grant in */
  rooms(): Promise<RoomInfo[]>;
  room(id: string): Promise<RoomInfo>;
  members(id: string): Promise<MembersInfo>;
  /** MICRO-PT140 p.8 · the names of the room's people, absent ones too (`room-people.ts`) */
  people(id: string): Promise<import("./room-people").RoomPeopleAnswer>;
  setMember(id: string, orcid: string, role: string): Promise<MembersInfo>;
  removeMember(id: string, orcid: string): Promise<MembersInfo>;
  invite(id: string, role: string): Promise<{ token?: string | null }>;
  door(id: string): Promise<{ web?: string | null; scheme?: string | null }>;
  /** MICRO-SPAZIO-3D-2 p.6 · `DELETE /rooms/{id}` with the id repeated (owner, operator) */
  deleteRoom(id: string): Promise<RoomDeleted>;
  /** `GET /admin/whoami`: is this session the node's operator */
  operator(): Promise<boolean>;
  /** `GET /admin/assets/orphans` (operator) */
  orphans(q?: { type?: string; since?: string; until?: string }): Promise<OrphanAsset[]>;
  /** `DELETE /admin/assets/{ref}` (operator): refused (409) while cited */
  deleteAsset(ref: string): Promise<unknown>;
  /** `GET /admin/assets/{ref}` (operator): the bytes */
  assetBytes(ref: string): Promise<Blob>;
}

/** What a room's deletion answers (stratigraph-server, 16 Oct 2026). */
export interface RoomDeleted {
  room_id: string;
  deleted_at?: string;
  complete?: boolean;
  errors?: string[];
  removed?: Record<string, unknown>;
  assets?: Array<{ ref: string; orphan: boolean; still_held_by?: string[] }>;
  orphaned?: string[];
}

/** An asset no room cites any more: it stays in the store (E.D., 16 Oct 2026). */
export interface OrphanAsset {
  ref: string;
  sha256?: string;
  media_type?: string | null;
  size?: number | null;
  orphaned_at?: string | null;
  origin_room?: string | null;
  deleted_by?: string | null;
}

/** A refusal of the node, with its status: a 401 is «your access has expired»,
 *  which has a gesture (sign in again), and every other one is just said. */
export class NodeError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

/** A `NodeApi` over `fetch`, with the session's bearer when there is one.
 *  `send` is the transport: the app hands in its own, the one that renews the
 *  token (MICRO accesso, 5 Oct 2026), so every call here renews the same way. */
export function nodeApi(base: string, token: () => string | null,
                        send: (url: string, init: RequestInit) => Promise<Response> = fetch): NodeApi {
  const root = base.replace(/\/+$/, "");
  const call = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const h: Record<string, string> = {};
    const tok = token();
    if (tok) h.Authorization = `Bearer ${tok}`;
    if (body !== undefined) h["Content-Type"] = "application/json";
    const r = await send(`${root}/v1${path}`, { method, headers: h, cache: "no-store",
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    const j = await r.json().catch(() => null) as (T & { detail?: string }) | null;
    if (!r.ok) throw new NodeError(j?.detail ? String(j.detail) : `HTTP ${r.status}`, r.status);
    return j as T;
  };
  const room = (id: string) => `/rooms/${encodeURIComponent(id)}`;
  return {
    rooms: () => call("GET", "/rooms"),
    room: (id) => call("GET", room(id)),
    members: (id) => call("GET", `${room(id)}/members`),
    people: (id) => call("GET", `${room(id)}/people`),
    setMember: (id, orcid, role) => call("PUT", `${room(id)}/members/${encodeURIComponent(orcid)}`, { role }),
    removeMember: (id, orcid) => call("DELETE", `${room(id)}/members/${encodeURIComponent(orcid)}`),
    invite: (id, role) => call("POST", `${room(id)}/invites`, { role }),
    door: (id) => call("GET", `${room(id)}/open`),
    deleteRoom: (id) => call("DELETE", room(id), { confirm: id }),
    operator: async () => {
      try { return !!(await call<{ operator?: boolean }>("GET", "/admin/whoami")).operator; } catch { return false; }
    },
    orphans: (q = {}) => {
      const u = new URLSearchParams();
      for (const [k, v] of Object.entries(q)) if (v) u.set(k, v);
      const qs = u.toString();
      return call("GET", `/admin/assets/orphans${qs ? `?${qs}` : ""}`);
    },
    deleteAsset: (ref) => call("DELETE", `/admin/assets/${encodeURIComponent(ref)}`),
    assetBytes: async (ref) => {
      const h: Record<string, string> = {};
      const tok = token();
      if (tok) h.Authorization = `Bearer ${tok}`;
      const r = await send(`${root}/v1/admin/assets/${encodeURIComponent(ref)}`, { method: "GET", headers: h, cache: "no-store" });
      if (!r.ok) throw new NodeError(`HTTP ${r.status}`, r.status);
      return r.blob();
    },
  };
}

/** «yours» when the node says you own it; else «of <owner>». */
export function ownership(info: Pick<RoomInfo, "owner" | "your_role">): { mine: boolean; text: string } {
  if (info.your_role === "owner") return { mine: true, text: t("room.yours") };
  return { mine: false, text: t("room.ofOwner", { owner: info.owner || "?" }) };
}

/** The roles a manager may hand out by hand (`MemberIn`) and by link (`InviteIn`). */
export const MEMBER_ROLES = ["viewer", "editor", "admin"] as const;
export const LINK_ROLES = ["viewer", "editor"] as const;

const ORCID_RE = /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function btn(text: string, cls = "conn-btn"): HTMLButtonElement {
  const b = el("button", cls, text);
  b.type = "button";
  return b;
}

// ── the connection panel (X2 + K1, redrawn by MICRO-LA-BARRA) ─────────────

export interface ConnectionGestures {
  setMode(mode: SessionMode): void;
  openNodeSettings(): void;
  /** N1 · «Choose the node…»: this computer, the local network, saved, typed */
  chooseNode?(): void;
  openRoomSettings(): void;
  openOnNode(): void;
  leaveRoom(): void;
  /** R1 · the node's rooms for this caller (`GET /v1/rooms`) */
  listRooms?(): Promise<RoomInfo[]>;
  /** A2 · the node's sign-in, straight away, when the access has expired; the
   *  rooms are asked again on the way back */
  signInAgain?(): void;
  /** R1 · enter one of them */
  joinRoom?(roomId: string): void;
  /** R1 · «+ New room» (empty) */
  newRoom?(): void;
  /** P1 · «Bring into a room…»: the graph on screen becomes a new room's */
  bringIntoRoom?(): void;
  /** P2 · the room's resources: inventory, upload, report */
  roomResources?(): void;
  /** FIRMA DELLA NASCITA · «Sign out of the node»: the tokens forgotten, the
   *  node's session ended at its realm, then the room closed */
  signOutOfNode?(): void;
  /** …and «Sign in as another user»: the realm asks user and password again
   *  (`prompt=login`) even with its session still alive in the browser */
  signInAsOther?(): void;
  /** MICRO-DOVE-CHI-MENU p.3 · enter a node: with ORCID (the node accredits)
   *  or with the node's password (the node attests the iD) */
  enterNode?(url: string, how: "orcid" | "password"): void;
  /** …make another known node the active one */
  useNode?(url: string): void;
  /** …ask a node again (one that did not answer) */
  retryNode?(url: string): void;
  /** …«Add a node…» by its address */
  addNode?(): void;
  /** …«Find the synchronised app»: the known ports on this computer; returns
   *  the address found, or null */
  findApp?(): Promise<string | null>;
  /** MICRO-SC1 · «Send this study to Blender»: the study open here offered to
   *  the paired app (`study_offer`); absent when there is nothing to send */
  sendStudy?(): void;
  /** …the room's other door («Open this room in…»), «Share this room…» */
  openOther?(): void;
  shareRoom?(): void;
  /** MICRO-RIFINITURE p.2 (E.D., 1 Nov 2026) · «Condividi con…»: the room's
   *  invitations and permissions inside EMStudio (the same panel as the node's
   *  API: members, roles, an ORCID, a link), only for whoever manages the room
   *  (owner, admin); the whole management stays the node's page in the browser */
  shareWith?(): void;
  /** MICRO-UI3 · in the room mode with no room yet: «Il mio spazio», where the rooms are */
  openMyRooms?(): void;
  /** MICRO-PT142 p.3 · «Open in Blender» from a node's page: the room's link
   *  for EM Tools, as the node gives it (`GET /v1/rooms/{id}/open`) */
  roomToBlender?(): void;
}

/** FIRMA DELLA NASCITA · «Who you are» — the person and the role this session
 *  entered the node with, and the two ways out. ONE place, and the bar's
 *  person (zone 2) opens it. */
export function renderWhoSection(s: Pick<ConnectionState, "who" | "access">,
                                 g: Pick<ConnectionGestures, "signOutOfNode" | "signInAsOther">): HTMLElement | null {
  if (!s.who) return null;
  const sect = el("div", "conn-sect");
  sect.dataset.sect = "who";
  sect.appendChild(el("h5", "", t("conn.whoHead")));
  const name = s.who.name || s.who.orcid || "?";
  const line = el("p", "conn-line conn-who", t("conn.whoAs", { who: name }));
  line.dataset.orcid = s.who.orcid ?? "";
  if (s.who.role) { line.append(" · "); line.appendChild(roleBadge(s.who.role)); }
  sect.appendChild(line);
  const facts = [s.who.orcid && s.who.name ? s.who.orcid : "", accessLine(s.access)].filter(Boolean);
  sect.appendChild(el("p", "conn-line conn-dim", facts.join(" · ")));
  if (s.who.local) sect.appendChild(el("p", "conn-line conn-warn", t("conn.whoLocalOther", { local: s.who.local, who: name })));
  const acts = el("div", "conn-acts");
  if (g.signOutOfNode) {
    const out = btn(t("conn.signOutNode"));
    out.dataset.act = "sign-out-node";
    out.title = t("conn.signOutNodeTitle");
    out.addEventListener("click", () => g.signOutOfNode!());
    acts.appendChild(out);
  }
  if (g.signInAsOther) {
    const other = btn(t("conn.signInOther"));
    other.dataset.act = "sign-in-other";
    other.title = t("conn.signInOtherTitle");
    other.addEventListener("click", () => g.signInAsOther!());
    acts.appendChild(other);
  }
  sect.appendChild(acts);
  return sect;
}

/**
 * Z · what moved OUT of the bar and into the panel, handed in as live elements
 * the caller keeps drawing: the host's facts (what it has open, where), «what you
 * accept from the other end» (it was «Take from…» in the bar), and who is in the
 * room. The panel places them; it does not know how they are made.
 */
export interface ConnectionParts {
  host?: HTMLElement | null;
  accept?: HTMLElement | null;
  roster?: HTMLElement | null;
  /** NM1 · the people of the room, drawn by `roster.ts` */
  people?: HTMLElement | null;
}

/** The rooms list (R1): two groups, a filter when the list is long, a click joins. */
export function renderRoomList(host: HTMLElement, rooms: RoomInfo[], current: string | null,
                               join: (roomId: string) => void): void {
  host.textContent = "";
  const { mine, shared } = splitRooms(rooms);
  let filter = "";
  const lists = el("div", "conn-rooms-lists");
  const paint = (): void => {
    lists.textContent = "";
    const q = filter.trim().toLowerCase();
    const keep = (r: RoomInfo): boolean => !q
      || (r.title || "").toLowerCase().includes(q) || r.room_id.toLowerCase().includes(q);
    const group = (key: "mine" | "shared", items: RoomInfo[]): void => {
      const shown = items.filter(keep);
      const h = el("h5", "", `${t(`rooms.${key}`)} · ${shown.length}`);
      lists.appendChild(h);
      const ul = el("ul", "conn-rooms");
      ul.dataset.group = key;
      if (!shown.length) ul.appendChild(el("li", "conn-dim", t(`rooms.${key}None`)));
      for (const r of shown) {
        const li = el("li");
        li.dataset.room = r.room_id;
        const b = btn(r.title || r.room_id, "conn-room-pick" + (r.room_id === current ? " on" : ""));
        b.title = r.room_id + (r.implicit ? ` · ${t("rooms.implicit")}` : "");
        b.addEventListener("click", () => join(r.room_id));
        li.appendChild(b);
        if (key === "shared") li.appendChild(roleBadge(r.your_role));
        if (r.room_id === current) li.appendChild(el("span", "conn-dim", t("rooms.here")));
        ul.appendChild(li);
      }
      lists.appendChild(ul);
    };
    group("mine", mine);
    group("shared", shared);
  };
  if (mine.length + shared.length > 8) {
    const f = el("input", "conn-input conn-rooms-filter");
    f.type = "search";
    f.placeholder = t("rooms.filter");
    f.setAttribute("aria-label", t("rooms.filter"));
    f.addEventListener("input", () => { filter = f.value; paint(); });
    host.appendChild(f);
  }
  host.appendChild(lists);
  paint();
}

/**
 * MICRO-CHIP-UNICO (E.D. 1 Nov 2026) · the pieces of the chip's menu that are
 * about the PLACE, drawn here and placed by the page (`paintWhoMenu`): the
 * separate «Where you are» popup is gone — the status bar's label opens the
 * chip's menu at «Dove lavori».
 *
 *   renderWhereSection · «Dove lavori»: the mode (on this computer / with an
 *                        app / in a room), the synchronised apps (Blender
 *                        today: state, address, «Find»), the room this session
 *                        is in with its gestures;
 *   renderNodeAccess   · the active node's line in «Nodo e account»: whether it
 *                        answers, the access, Enter with ORCID / with the
 *                        node's password, or Leave / another user;
 *   renderMyRooms      · «Le mie stanze» in «Il mio spazio»: the node's rooms
 *                        for this session, + New room, Bring into a room.
 *
 * Choosing ANOTHER node is the node selector's (`node-chooser.ts`), the one
 * component used by the chip and by Settings › Connections.
 */
export function renderWhereSection(host: HTMLElement, s: ConnectionState, g: ConnectionGestures,
                                   parts: ConnectionParts = {}): void {
  const head = el("p", "conn-where");
  const dot = el("span", "where-dot");
  dot.dataset.health = whereHealth(s);
  head.append(dot, stateBadge(roomStateId(s), false), document.createTextNode(wherePhrase(s)));
  host.appendChild(head);
  if (s.notice) host.appendChild(el("p", "conn-line conn-warn", s.notice));
  if (s.misaligned) host.appendChild(el("p", "conn-line conn-warn", s.misaligned));

  // 1 · the mode — MICRO-UI3: ONE choice of three (a radio group), and under
  // it only what the chosen place needs
  const modes = el("div", "conn-sect");
  modes.dataset.sect = "mode";
  modes.appendChild(el("h6", "", t("conn.modeHead")));
  const row = el("div", "conn-modes");
  row.setAttribute("role", "radiogroup");
  row.setAttribute("aria-label", t("conn.modeHead"));
  // MICRO-PT142 · on a node's page: the room first, then this computer; no app
  const choices: SessionMode[] = s.onNode ? ["hub", "standalone"] : ["standalone", "sidecar", "hub"];
  for (const m of choices) {
    const b = btn(t(`conn.modeChoice.${m}`), "conn-btn conn-mode" + (s.mode === m ? " on" : ""));
    b.dataset.mode = m;
    b.title = t(`mode.${m}Title`);
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(s.mode === m));
    b.addEventListener("click", () => g.setMode(m));
    row.appendChild(b);
  }
  modes.appendChild(row);
  // MICRO-PT142 p.2 · what «On this computer» means online, said under the choice
  if (s.onNode) {
    const local = el("p", "conn-line conn-dim conn-local-online", t("nstart.localWhy"));
    local.dataset.sect = "local-online";
    modes.appendChild(local);
  }
  host.appendChild(modes);

  // 2a · on the computer: the local service that does the work (level, version)
  if (s.mode === "standalone" && !s.serviceQuiet) {
    const svcSect = el("div", "conn-sect");
    svcSect.dataset.sect = "service";
    svcSect.appendChild(el("h6", "", t("conn.serviceHead")));
    if (s.service) {
      const svc = el("p", "conn-line conn-dim conn-service", serviceLine(s.service));
      svc.dataset.service = s.service.reach;
      svc.dataset.url = s.service.url;
      svc.title = t("conn.service.title");
      svcSect.appendChild(svc);
    } else svcSect.appendChild(el("p", "conn-line conn-dim conn-service", t("conn.serviceAsking")));
    host.appendChild(svcSect);
  }

  // 2b · with an app: the synchronised apps (Blender today, the shape ready
  // for others) and «Find»
  if (s.mode !== "sidecar") { roomPart(host, s, g, parts); return; }
  const apps = el("div", "conn-sect");
  apps.dataset.sect = "apps";
  apps.appendChild(el("h6", "", t("conn.appsHead")));
  const tool = s.hostTool || "Blender";
  const appRow = el("div", "conn-app");
  appRow.dataset.app = tool.toLowerCase();
  const appState = s.mode !== "sidecar" ? "off" : s.waiting ? "waiting" : "on";
  appRow.dataset.state = appState;
  const appDot = el("span", "where-dot");
  appDot.dataset.health = appState === "on" ? "ok" : appState === "waiting" ? "warn" : "off";
  appRow.append(appDot, el("b", "", tool), el("span", "conn-dim", ` · ${t(`conn.appState.${appState}`)}`));
  apps.appendChild(appRow);
  const addr = el("p", "conn-line conn-dim conn-app-url", s.appUrl ?? "");
  addr.dataset.url = s.appUrl ?? "";
  apps.appendChild(addr);
  if (s.mode === "sidecar" && s.hostFile) apps.appendChild(el("p", "conn-line", t("where.sidecarFile", { tool, file: s.hostFile })));
  if (s.mode === "sidecar") {
    if (parts.host) apps.appendChild(parts.host);
    if (parts.accept) {
      apps.appendChild(el("h6", "", t("conn.acceptHead", { tool })));
      apps.appendChild(parts.accept);
    }
  }
  const appActs = el("div", "conn-acts");
  if (s.mode === "sidecar" && !s.waiting && g.sendStudy) {
    const send = btn(t("conn.sendStudy", { tool }), "conn-btn primary");
    send.dataset.act = "send-study";
    send.title = t("conn.sendStudyTitle", { tool });
    send.addEventListener("click", () => g.sendStudy!());
    appActs.appendChild(send);
  }
  if (g.findApp) {
    const find = btn(t("conn.findApp"));
    find.dataset.act = "find-app";
    find.title = t("conn.findAppTitle");
    const said = el("span", "conn-dim conn-find-said");
    find.addEventListener("click", async () => {
      find.disabled = true;
      said.textContent = t("conn.finding");
      const url = await g.findApp!().catch(() => null);
      find.disabled = false;
      said.textContent = url ? t("conn.foundApp", { url }) : t("conn.noApp");
      said.dataset.found = url ?? "";
      if (url) { addr.textContent = url; addr.dataset.url = url; }
    });
    appActs.append(find, said);
  }
  apps.appendChild(appActs);
  host.appendChild(apps);
}

/** 2c · in a room: the room this session is in, with NM1's roster; in the
 *  room mode with no room yet, one line and the way to the rooms */
function roomPart(host: HTMLElement, s: ConnectionState, g: ConnectionGestures, parts: ConnectionParts): void {
  if (s.mode === "hub" && !s.room) {
    const none = el("div", "conn-sect");
    none.dataset.sect = "no-room";
    const line = el("p", "conn-line conn-dim", t("conn.noRoomYet"));
    if (g.openMyRooms) {
      const go = btn(t("who.myRooms"));
      go.dataset.act = "my-rooms";
      go.addEventListener("click", () => g.openMyRooms!());
      line.append(" ", go);
    }
    none.appendChild(line);
    host.appendChild(none);
    return;
  }
  if (s.mode === "hub" && s.room) {
    const room = el("div", "conn-sect");
    room.dataset.sect = "room";
    room.appendChild(el("h6", "", t("conn.roomHead")));
    room.appendChild(el("p", "conn-line", t("conn.inRoom", { room: s.roomTitle || s.room })));
    // I1 · the room, the role and the sync, each with its sign and its word
    const signs = el("div", "conn-signs");
    signs.dataset.sect = "signs";
    signs.appendChild(stateBadge(roomStateId(s)));
    const role = roleStateId(s.role);
    if (role) signs.appendChild(stateBadge(role));
    if (s.sync) signs.appendChild(stateBadge(`sync.${s.sync}`));
    room.appendChild(signs);
    if (parts.roster) room.appendChild(parts.roster);
    if (parts.people) room.appendChild(parts.people);
    if (parts.accept) {
      room.appendChild(el("h6", "", t("conn.acceptHead", { tool: t("conn.theRoom") })));
      room.appendChild(parts.accept);
    }
    const acts = el("div", "conn-acts");
    const rs = btn(t("conn.roomSettings"));
    rs.dataset.act = "room-settings";
    rs.addEventListener("click", () => g.openRoomSettings());
    const on = btn(t("conn.openOnNode"));
    on.addEventListener("click", () => g.openOnNode());
    const leave = btn(t("conn.leaveRoom"));
    leave.dataset.act = "leave-room";
    leave.addEventListener("click", () => g.leaveRoom());
    acts.append(rs, on);
    if (g.roomResources) {
      const res = btn(t("rooms.resources"));
      res.dataset.act = "room-resources";
      res.addEventListener("click", () => g.roomResources!());
      acts.appendChild(res);
    }
    // MICRO-PT142 p.3 · from a node's page the way to Blender is the room's
    // own link (the node's `tools.blender`), never an app on `localhost`
    if (s.onNode && g.roomToBlender) {
      const bl = btn(t("nstart.blender"));
      bl.dataset.act = "room-to-blender";
      bl.title = t("nstart.blenderTitle");
      bl.addEventListener("click", () => g.roomToBlender!());
      acts.appendChild(bl);
    }
    // MICRO-PT147 p.8 · three buttons that said «open» and «share» in two ways are
    // two: «Open elsewhere…» (the round trip to the other editor) and «Share…» —
    // for who manages the room its panel here (invitations, roles; the node's page
    // is one click further, «Open on the node»), for the others the node's page
    if (g.openOther) {
      const other = btn(t("conn.elsewhere"));
      other.dataset.act = "open-other";
      other.title = t("roundtrip.title");
      other.addEventListener("click", () => g.openOther!());
      acts.appendChild(other);
    }
    const here = s.role === "owner" || s.role === "admin" ? g.shareWith : undefined;
    const shareIt = here ?? g.shareRoom;
    if (shareIt) {
      const share = btn(t("conn.share"));
      share.dataset.act = "share";
      share.dataset.shareWhere = here ? "here" : "node";
      share.title = t(here ? "share.withTitle" : "share.openTitle");
      share.addEventListener("click", () => shareIt());
      acts.appendChild(share);
    }
    acts.appendChild(leave);
    room.appendChild(acts);
    host.appendChild(room);
  }
}

/** The active node in «Nodo e account»: its address, whether it answers, the
 *  access; not entered → Enter with ORCID / with the node's password; entered
 *  → Leave this node / another user; not answering → one line and «Try again». */
export function renderNodeAccess(host: HTMLElement, s: ConnectionState, g: ConnectionGestures): void {
  if (!s.node) return;
  const access = nodeAccessOf(s.access);
  const box = el("div", "conn-node on");
  box.dataset.node = s.node;
  box.dataset.reach = s.reach;
  box.dataset.access = access;
  const line = el("div", "conn-node-line");
  line.appendChild(stateBadge(s.reach === "unreachable" ? "node.unreachable" : "node.reachable", false));
  line.appendChild(el("b", "", shortNode(s.node)));
  line.appendChild(el("span", "conn-dim", ` · ${t(`conn.reach.${s.reach}`)}`));
  line.appendChild(el("span", "conn-access", ` · ${t(`conn.nodeAccess.${access}`)}`));
  box.appendChild(line);
  if (s.reach === "unreachable") {
    const down = el("p", "conn-line conn-err", t("conn.nodeDown", { node: shortNode(s.node) }));
    down.dataset.err = "unreachable";
    if (g.retryNode) {
      const again = btn(t("nodes.retry"));
      again.dataset.act = "retry-node";
      again.addEventListener("click", () => g.retryNode!(s.node));
      down.append(" ", again);
    }
    box.appendChild(down);
  } else {
    const acts = el("div", "conn-acts");
    if (access === "none" || access === "expired") {
      if (access === "expired" && s.room && g.signInAgain) {   // MICRO-PT156 · the bar's button, here too
        const again = btn(t("where.reenter"), "conn-btn primary");
        again.dataset.act = "sign-in-again";
        again.addEventListener("click", () => g.signInAgain!());
        acts.appendChild(again);
      }
      if (g.enterNode) {
        const viaOrcid = btn(t("conn.enterOrcid"), "conn-btn primary");
        viaOrcid.dataset.act = "enter-orcid";
        viaOrcid.title = t("conn.enterOrcidTitle");
        viaOrcid.addEventListener("click", () => g.enterNode!(s.node, "orcid"));
        const viaPw = btn(t("conn.enterPassword"));
        viaPw.dataset.act = "enter-password";
        viaPw.title = t("conn.enterPasswordTitle");
        viaPw.addEventListener("click", () => g.enterNode!(s.node, "password"));
        acts.append(viaOrcid, viaPw);
      }
    } else {
      if (g.signOutOfNode) {
        const out = btn(t("conn.leaveNode"));
        out.dataset.act = "sign-out-node";
        out.title = t("conn.signOutNodeTitle");
        out.addEventListener("click", () => g.signOutOfNode!());
        acts.appendChild(out);
      }
      if (g.signInAsOther) {
        const other = btn(t("conn.signInOther"));
        other.dataset.act = "sign-in-other";
        other.title = t("conn.signInOtherTitle");
        other.addEventListener("click", () => g.signInAsOther!());
        acts.appendChild(other);
      }
    }
    box.appendChild(acts);
  }
  host.appendChild(box);
}

/** R1 · «Le mie stanze»: asked of the node with this session's access, two
 *  groups (mine / shared), a click joins; + New room, Bring into a room.
 *  `blocked` (the pair not complete): the buttons stay, grey, with the
 *  sentence of what is missing, and a click goes to that step. */
export function renderMyRooms(host: HTMLElement, s: ConnectionState, g: ConnectionGestures,
                              blocked: Partial<Record<"newRoom" | "bringIntoRoom", { say: string; go(): void }>> = {}): void {
  const rooms = el("div", "conn-sect");
  rooms.dataset.sect = "rooms";
  rooms.appendChild(el("h6", "", t("rooms.head")));
  const body = el("div", "conn-rooms-body");
  body.appendChild(el("p", "conn-line conn-dim", t("rooms.loading")));
  rooms.appendChild(body);
  const acts = el("div", "conn-acts");
  const act = (key: "newRoom" | "bringIntoRoom", label: string, data: string, title = ""): void => {
    if (!g[key]) return;
    const b = btn(label);
    b.dataset.act = data;
    const no = blocked[key];
    if (no) {
      b.setAttribute("aria-disabled", "true");
      b.classList.add("pair-off");
      b.title = no.say;
      b.dataset.need = no.say;
      b.addEventListener("click", () => no.go());
    } else {
      if (title) b.title = title;
      b.addEventListener("click", () => g[key]!());
    }
    acts.appendChild(b);
  };
  act("newRoom", t("rooms.new"), "new-room");
  act("bringIntoRoom", t("rooms.bring"), "bring-into-room", t("rooms.bringTitle"));
  rooms.appendChild(acts);
  host.appendChild(rooms);
  if (!g.listRooms) return;
  void g.listRooms().then(
    (list) => renderRoomList(body, list, s.room, (id) => g.joinRoom?.(id)),
    (error) => {
      body.textContent = "";
      if (error instanceof NodeError && error.status === 401 && nodeAccessOf(s.access) === "none") {
        const line = el("p", "conn-line conn-dim", t("rooms.enterFirst"));
        line.dataset.err = "not-entered";
        body.appendChild(line);
        return;
      }
      // A2 · an expired access is not a fault to read: it has a gesture
      if (error instanceof NodeError && error.status === 401 && g.signInAgain) {
        const line = el("p", "conn-line conn-err conn-expired", t("rooms.accessExpired"));
        const again = btn(t("rooms.signInAgain"));
        again.dataset.act = "sign-in-again";
        again.addEventListener("click", () => g.signInAgain!());
        line.append(" ", again);
        body.appendChild(line);
        return;
      }
      // p.3 · a node that does not answer is said as such, never «Load failed»
      const line = el("p", "conn-line conn-err", unreachableError(error)
        ? t("rooms.unreachable", { node: shortNode(s.node) })
        : t("rooms.cannotList", { why: (error as Error).message }));
      line.dataset.err = unreachableError(error) ? "unreachable" : "refused";
      if (g.retryNode) {
        const again = btn(t("nodes.retry"));
        again.dataset.act = "retry-node";
        again.addEventListener("click", () => g.retryNode!(s.node));
        line.append(" ", again);
      }
      body.appendChild(line);
    });
}

// ── the room's settings (K2) ─────────────────────────────────────────────────

export interface RoomPanelHooks {
  api: NodeApi;
  roomId: string;
  /** the ORCID of this session, to say «you» on its own row */
  me: string | null;
  openOnNode(): void;
  leaveRoom(): void;
  copy(text: string): void;
  /** MICRO-SPAZIO-3D-2 p.6 · «Elimina stanza…»: shown to the owner and to the
   *  node's operator; the caller asks for the confirmation and deletes */
  deleteRoom?(info: RoomInfo): void;
}

/** Render the room panel: «yours» → members, roles, remove, invite by ORCID or
 *  link, «Open on the node»; «of <owner>» → owner, your role, leave. */
export async function renderRoomPanel(host: HTMLElement, h: RoomPanelHooks): Promise<void> {
  host.textContent = "";
  host.className = "conn-panel conn-room";
  host.appendChild(el("p", "conn-line conn-dim", t("room.loading")));
  let info: RoomInfo;
  try {
    info = await h.api.room(h.roomId);
  } catch (error) {
    host.textContent = "";
    host.appendChild(el("p", "conn-line conn-err", t("room.cannotRead", { why: (error as Error).message })));
    return;
  }
  const own = ownership(info);
  const manager = info.your_role === "owner" || info.your_role === "admin";
  host.textContent = "";
  host.dataset.mine = String(own.mine);
  host.dataset.role = String(info.your_role ?? "");
  const head = el("h4", "", `${info.title || info.room_id} · ${own.text}`);
  head.dataset.own = own.mine ? "yours" : "theirs";
  host.appendChild(head);
  const yours = el("p", "conn-line", t("room.yourRole", { role: "" }).replace(/\s*$/, " "));
  yours.appendChild(roleBadge(info.your_role));
  host.appendChild(yours);
  if (!own.mine) host.appendChild(el("p", "conn-line", t("room.ownerIs", { owner: info.owner || "?" })));

  const note = el("p", "conn-line conn-note");
  const say = (text: string, bad = false): void => {
    note.textContent = text;
    note.classList.toggle("conn-err", bad);
  };

  if (manager) {
    const list = el("ul", "conn-members");
    const paint = (m: MembersInfo): void => {
      list.textContent = "";
      const rows = [{ orcid: m.owner || info.owner || "", role: "owner" }, ...m.members]
        .filter((r) => r.orcid);
      for (const r of rows) {
        const li = el("li");
        li.dataset.orcid = r.orcid;
        li.appendChild(el("span", "conn-orcid", r.orcid + (r.orcid === h.me ? ` (${t("room.you")})` : "")));
        li.appendChild(roleBadge(r.role));
        if (r.role !== "owner") {
          const x = btn("×", "conn-btn conn-x");
          x.title = t("room.remove", { who: r.orcid });
          x.setAttribute("aria-label", x.title);
          x.addEventListener("click", async () => {
            try { paint(await h.api.removeMember(h.roomId, r.orcid)); say(t("room.removed", { who: r.orcid })); }
            catch (error) { say((error as Error).message, true); }
          });
          li.appendChild(x);
        }
        list.appendChild(li);
      }
      for (const g of m.groups ?? []) {
        const li = el("li", "conn-group");
        li.appendChild(el("span", "conn-orcid", g.name || g.group_id));
        li.appendChild(roleBadge(g.role));
        list.appendChild(li);
      }
    };
    host.appendChild(el("h5", "", t("room.members")));
    host.appendChild(list);
    try { paint(await h.api.members(h.roomId)); }
    catch (error) { say((error as Error).message, true); }

    // invite by ORCID: the role is written into the ACL at once
    const add = el("div", "conn-add");
    const who = el("input", "conn-input");
    who.placeholder = t("room.orcidPlaceholder");
    who.setAttribute("aria-label", t("room.orcidLabel"));
    const role = el("select", "conn-input");
    for (const r of MEMBER_ROLES) role.appendChild(new Option(t(`room.role.${r}`), r));
    role.value = "editor";
    const go = btn(t("room.add"));
    go.addEventListener("click", async () => {
      const orcid = who.value.trim();
      if (!ORCID_RE.test(orcid)) { say(t("room.badOrcid"), true); return; }
      try { paint(await h.api.setMember(h.roomId, orcid, role.value)); who.value = ""; say(t("room.added", { who: orcid })); }
      catch (error) { say((error as Error).message, true); }
    });
    add.append(who, role, go);
    host.appendChild(el("h5", "", t("room.inviteOrcid")));
    host.appendChild(add);

    // or a link: the node keeps a sha256, so the link is shown once
    const link = el("div", "conn-add");
    const lrole = el("select", "conn-input");
    for (const r of LINK_ROLES) lrole.appendChild(new Option(t(`room.role.${r}`), r));
    lrole.value = "editor";
    const mk = btn(t("room.newLink"));
    const out = el("div", "conn-link");
    mk.addEventListener("click", async () => {
      try {
        const made = await h.api.invite(h.roomId, lrole.value);
        const doors = await h.api.door(h.roomId).catch(() => ({ web: null, scheme: null }));
        const door = doors.web || doors.scheme || "";
        let text = made.token ?? "";
        if (door && made.token) {
          const u = new URL(door);
          u.searchParams.set("join", made.token);
          text = u.toString();
        }
        out.textContent = "";
        const code = el("code", "", text);
        const cp = btn(t("room.copy"));
        cp.addEventListener("click", () => h.copy(text));
        out.append(code, cp);
        say(t("room.linkOnce"));
      } catch (error) { say((error as Error).message, true); }
    });
    link.append(lrole, mk);
    host.appendChild(el("h5", "", t("room.inviteLink")));
    host.appendChild(link);
    host.appendChild(out);
  }

  const acts = el("div", "conn-acts");
  if (manager) {
    const on = btn(t("conn.openOnNode"));
    on.title = t("room.openOnNodeHint");
    on.addEventListener("click", () => h.openOnNode());
    acts.appendChild(on);
  } else {
    const leave = btn(t("conn.leaveRoom"));
    leave.addEventListener("click", () => h.leaveRoom());
    acts.appendChild(leave);
  }
  host.appendChild(acts);
  host.appendChild(note);
  // MICRO-SPAZIO-3D-2 p.6 · only for who can: the owner, or the node's operator
  if (h.deleteRoom) {
    const can = info.your_role === "owner" || await h.api.operator();
    if (can) {
      const del = btn(t("room.delete"), "conn-btn conn-danger");
      del.dataset.act = "delete-room";
      del.addEventListener("click", () => h.deleteRoom!(info));
      const row = el("div", "conn-acts");
      row.appendChild(del);
      host.appendChild(row);
    }
  }
}
