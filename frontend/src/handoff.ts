/**
 * "Open this room in EMStudio" — the deep-link, consumed.
 *
 * This kills the hand-typed Hub. Before it, joining a room meant three fields in
 * Settings — an address, a room name, and a token pasted out of a terminal — and
 * the third one was a secret travelling by clipboard.
 *
 * The contract is StratiGraph Server's (`app/handoff.py`), and its security
 * property is the whole design:
 *
 *     stratigraph://open?server=<addr>&room=<id>
 *
 * **The link carries a PLACE, never a permission.** No token, no ticket. This
 * module reads `{server, room}` out of it and then signs in AGAINST THAT SERVER
 * by itself — Authorization Code + PKCE, public client, token in memory. So a
 * link in a chat, a screenshot or a bug report leaks nothing, and the token
 * belongs to whoever clicked rather than to whoever forwarded.
 *
 * **A link is not a membership.** If the caller has no grant, the room refuses
 * and the remedy is the INVITE (`members.ts`), which is a different link that
 * carries a role. Conflating the two would turn "here is where it is" into
 * "here, have access".
 *
 * Two ways in, one reader:
 *
 * * **desktop** — the OS hands the app a `stratigraph://` URL (registered in the
 *   Tauri bundle) and Tauri delivers it as a deep-link event;
 * * **web** — the same parameters arrive on this page's own query string, which
 *   is what the server's `/open` page falls back to.
 *
 * The grammar is deliberately re-implemented here rather than fetched: a client
 * that had to reach a server to find out WHICH server to reach would not be able
 * to start. It is kept honest by `check-handoff.mjs`, which measures this reader
 * against the same links the server's own parser is measured against.
 */

/** What a handoff names, and all it names.
 *
 *  TWO ACTIONS ON ONE NAMESPACE, and that is the design the scheme was renamed
 *  for: `stratigraph://` is the ecosystem's, so the Catalog opens a STUDY and the
 *  room browser opens a ROOM through the same handler. A consumer registers one
 *  scheme and reads which of the two it was handed.
 *
 *  Before this, a study link could not work by construction: the catalogue
 *  emitted `stratigraph://open?study=<id>` and this parser refused it with «the
 *  link names no room» — into `logWarn`, i.e. the app's console, not in front of
 *  whoever had pressed the button. Measured in Chrome on 4 September. */
export type Handoff =
  | { kind: "room"; server: string; room: string; node?: string; view?: HandoffView; ticket?: string }
  | { kind: "study"; catalog: string; study: string; node?: string; view?: HandoffView };

/** MICRO-ARCHIVE-ASSET · `&view=assets[&target=web]`: the place to land on in
 *  EMStudio once the study is open — Archive › Asset, the target chosen (EM
 *  Tools' «Open in EMStudio › Archive › Asset»). Any other view is ignored, as
 *  an unknown key is. */
export interface HandoffView { view: "assets"; target?: "mobile" | "web" | "desk" | "arch" }
export function viewOf(url: URL): HandoffView | undefined {
  if ((url.searchParams.get("view") || "").trim() !== "assets") return undefined;
  const tg = (url.searchParams.get("target") || "").trim();
  return ["mobile", "web", "desk", "arch"].includes(tg) ? { view: "assets", target: tg as HandoffView["target"] } : { view: "assets" };
}

/** E4 · `&node=<id>`: the unit to land on once the room or the study is open —
 *  selected, in the Inspector, the view centred on it (E.D., 4 Oct 2026). It
 *  names a node of the graph, never a permission; an unknown id is said, not
 *  guessed. `focus=` was the name these comments kept free for it. */
export function nodeOf(url: URL): string | undefined {
  const node = (url.searchParams.get("node") || "").trim();
  if (!node) return undefined;
  if (node.length > 200 || /[\u0000-\u001f]/.test(node)) {
    throw new HandoffError("the node of this link is not a node id");
  }
  return node;
}

/** A room handoff, when that is what it is — for the callers that only join. */
export function asRoom(handoff: Handoff): { server: string; room: string } | null {
  return handoff.kind === "room"
    ? { server: handoff.server, room: handoff.room } : null;
}

/** The ecosystem's scheme — not `emstudio://`. One namespace, two actions: the
 *  Catalog opens a STUDY, the room browser opens a ROOM. */
export const SCHEME = "stratigraph";
export const ACTION = "open";

/** MICRO-PT30 (E.D., 11 Dec 2026) · AN ENTRY TICKET, NOT A TOKEN.
 *
 *  The room page of a node, for a person ALREADY signed in there, may put a
 *  `&ticket=` on its «Open in EMStudio» link: short-lived, single use, good for
 *  THAT room only, issued by the node to that person. It is not a permission
 *  that travels — it is spent once, against the node that issued it, for an
 *  access token of the person it was issued to (`POST /v1/handoff/redeem`,
 *  proposed to stratigraph-server). So the rule below still holds for what it
 *  was written for: a bearer token in a link stays REFUSED, and a link
 *  forwarded after its first use opens nothing.
 *
 *  Its value is never written: not in the log, not in a message, not in the
 *  sessionStorage the web round trip uses, and it is taken off the address
 *  bar (`clearHandoffFromLocation`). */
export const TICKET_KEY = "ticket";
const TICKET_SHAPE = /^[A-Za-z0-9_-]{16,512}$/;

/** A link with its ticket's value hidden — for any sentence that quotes it. */
export function redactLink(raw: string): string {
  return String(raw ?? "").replace(/([?&#]ticket=)[^&#]*/gi, "$1…");
}

/** The handoff without its ticket: what may be remembered or logged. */
export function withoutTicket<T extends Handoff>(h: T): T {
  if (h.kind !== "room" || !h.ticket) return h;
  const { ticket: _spent, ...rest } = h;
  return rest as T;
}

/** Query keys that must never appear in a handoff. Refused rather than ignored:
 *  accepting one teaches whoever built the link that sending one works, and then
 *  the contract has no property left. */
const FORBIDDEN = ["token", "access_token", "id_token", "password", "secret",
                   "code", "authorization", "bearer", "api_key"];

export class HandoffError extends Error {}

/** `{server, room}` out of either form of the link, or a sentence. */
export function parseHandoff(link: string): Handoff {
  const raw = (link || "").trim();
  if (!raw) throw new HandoffError("empty link");
  // MICRO-PT30 · every sentence below quotes the link without its ticket
  const said = redactLink(raw);

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new HandoffError(`not a link: ${said}`);
  }

  const scheme = url.protocol.replace(/:$/, "");
  if (scheme === SCHEME) {
    // `stratigraph://open?…` — the host is the action for a non-special scheme
    const action = url.host || url.pathname.replace(/^\/+/, "");
    if (action !== ACTION) {
      throw new HandoffError(
        `unknown action "${action}": this scheme understands ${SCHEME}://${ACTION}`);
    }
  } else if (scheme === "http" || scheme === "https") {
    if (!url.pathname.replace(/\/+$/, "").endsWith(`/${ACTION}`)) {
      throw new HandoffError(
        `not a handoff link: ${said} (expected a path ending in /${ACTION})`);
    }
  } else {
    throw new HandoffError(
      `not a handoff link: ${said} (expected ${SCHEME}://${ACTION}?… or an https link to /${ACTION})`);
  }

  const carried = FORBIDDEN.filter((key) => url.searchParams.has(key));
  if (carried.length) {
    throw new HandoffError(
      `this link carries ${carried.join(", ")} — a handoff names a place and `
      + `never a permission. Refused so that sending one never starts working: `
      + `EMStudio signs in by itself.`);
  }

  const room = (url.searchParams.get("room") || "").trim();
  const study = (url.searchParams.get("study") || "").trim();
  const ticket = (url.searchParams.get(TICKET_KEY) || "").trim();
  if (ticket && !TICKET_SHAPE.test(ticket)) {
    throw new HandoffError("the entry ticket of this link is not one (letters, digits, - and _; "
      + "16 to 512 of them): the link is refused, nothing was entered");
  }
  if (ticket && !room) {
    throw new HandoffError("an entry ticket opens a ROOM: this link names none, and it is refused");
  }

  // AMBIGUITY FIRST. One namespace with two actions needs exactly one rule for
  // "which one is this", and a link naming both is not a link with a preference
  // — it is a link somebody built wrong, and guessing would make the guess the
  // contract. (Unknown keys are still ignored, which is what keeps `focus=` and
  // whatever comes next backward compatible: `study` is not unknown any more.)
  if (room && study) {
    throw new HandoffError(
      "this link names both a room and a study; a handoff is one action. "
      + `Send ${SCHEME}://${ACTION}?server=…&room=… to open a room, or `
      + "?study=…&catalog=… to open a study.");
  }

  // A STUDY. Read before the room's error, so a link that names one is answered
  // rather than refused for missing the other half.
  if (study) {
    let catalog = (url.searchParams.get("catalog") || "").trim().replace(/\/+$/, "");
    if (!catalog && (scheme === "http" || scheme === "https")) {
      // the web form may leave it implicit: the page IS on the catalogue
      catalog = url.origin;
    }
    if (!catalog) {
      throw new HandoffError(
        "this link names a study but no catalogue, so there is nowhere to fetch "
        + "it from. The catalogue's address is part of the link "
        + `(${SCHEME}://${ACTION}?study=…&catalog=…) and it comes from that `
        + "deployment's configuration, never from whoever built the link.");
    }
    const node = nodeOf(url);
    const view = viewOf(url);
    return { kind: "study", catalog, study, ...(node ? { node } : {}), ...(view ? { view } : {}) };
  }

  // A ROOM.
  if (!room) {
    throw new HandoffError(
      "the link names neither a room nor a study. A handoff opens one of the "
      + `two: ${SCHEME}://${ACTION}?server=…&room=… for a room, or `
      + `?study=…&catalog=… for a study.`);
  }
  let server = (url.searchParams.get("server") || "").trim().replace(/\/+$/, "");
  if (!server) {
    // the web form may leave it implicit: the page IS on the server
    if (scheme === "http" || scheme === "https") server = url.origin;
    else throw new HandoffError("the link names no server");
  }
  const node = nodeOf(url);
  const view = viewOf(url);
  return { kind: "room", server, room, ...(node ? { node } : {}), ...(view ? { view } : {}),
           ...(ticket ? { ticket } : {}) };
}

/** A handoff on THIS page's URL, if there is one.
 *
 *  The web half. Two spellings are read because both exist in the wild: the
 *  server's `/open?server=&room=` page, and a plain `?handoff=<the whole link>`
 *  that anything can append. */
export function handoffFromLocation(search?: string): Handoff | null {
  const params = new URLSearchParams(
    search ?? (typeof window !== "undefined" ? window.location.search : ""));
  const whole = params.get("handoff");
  if (whole) {
    try { return parseHandoff(whole); } catch { return null; }
  }
  const room = (params.get("room") || "").trim();
  const server = (params.get("server") || "").trim();
  // `?room=` alone is the INVITE's spelling (`members.ts::pendingJoin`) and must
  // not be mistaken for a handoff: that one arrives with `?join=<token>` and
  // means something else entirely.
  if (!room || !server || params.has("join")) return null;
  const node = (params.get("node") || "").trim();
  const ticket = (params.get(TICKET_KEY) || "").trim();
  try {
    return parseHandoff(`${SCHEME}://${ACTION}?server=`
      + `${encodeURIComponent(server)}&room=${encodeURIComponent(room)}`
      + (node ? `&node=${encodeURIComponent(node)}` : "")
      + (ticket ? `&${TICKET_KEY}=${encodeURIComponent(ticket)}` : ""));
  } catch {
    return null;
  }
}

// A STUDY on this page's URL is NOT read here, and that is deliberate. The web
// form of a study link is `?study=&emjson=` — the two parameters the Catalog's
// `web` door writes and `studylink.ts` reads — and it is a page load rather than
// a handoff. This function exists for the room form, where the same parameters
// mean a join. Reading both here would have made one reader answer two questions
// with one shape.

/** Take the handoff off the address bar once it has been read.
 *
 *  Not a secret — there is nothing secret in it — but a URL that still says
 *  `?room=` will re-join on every reload, including after the person has
 *  deliberately left. */
export function clearHandoffFromLocation(): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  // …and the round trip's OWN leftovers, because this function is called on the
  // way back from the IdP and used to leave them written in the bar: `?room=`
  // came off and `code`, `state`, `session_state`, `iss` stayed. The same rule
  // applied to half the problem — and «the token first» exists precisely to keep
  // credential-shaped things out of an address that gets copied into chats and
  // screenshots. A spent code is not a live credential; it still does not belong
  // there.
  for (const key of ["handoff", "server", "room", "node", TICKET_KEY,
                     "code", "state", "session_state", "iss",
                     "error", "error_description"]) {
    url.searchParams.delete(key);
  }
  window.history.replaceState({}, "", url.toString());
}

/** APRI IN EMSTUDIO · is `a` the same node as `b`? Two spellings of one address
 *  — a trailing slash, the case of the host, `localhost` for `127.0.0.1` — are
 *  one node: Blender writes the room's `base_url` as its own settings spell it,
 *  and this app as its own do. */
export function sameNode(a: string | null | undefined, b: string | null | undefined): boolean {
  const norm = (s: string | null | undefined): string => {
    const raw = (s || "").trim().replace(/\/+$/, "");
    if (!raw) return "";
    try {
      const u = new URL(raw);
      const host = ["127.0.0.1", "[::1]", "::1"].includes(u.hostname) ? "localhost" : u.hostname;
      return `${u.protocol}//${host}${u.port ? `:${u.port}` : ""}${u.pathname.replace(/\/+$/, "")}`.toLowerCase();
    } catch { return raw.toLowerCase(); }
  };
  const x = norm(a);
  return !!x && x === norm(b);
}

/** What this session already is, as far as a room link is concerned. */
export interface RoomSession {
  /** the node this session talks to (the room's, or the one in Settings) */
  node: string;
  /** the room it is in, when it is connected to one */
  room: string | null;
  connected: boolean;
  /** a token of that node is in memory */
  signedIn: boolean;
}

/**
 * APRI IN EMSTUDIO (13 Oct 2026) · what a room link does to a session that may
 * already be there. Measured on the desktop: EMStudio was IN the room as Editor
 * Due, Blender's «Open in EMStudio» sent the same room, and the main window went
 * to the realm's login — a new sign-in nobody needed, with a `redirect_uri`
 * (`tauri://localhost/`) the realm refuses, and no way back.
 *
 *  - `stay`    — already in that room on that node: nothing to join, land on the
 *                node the link names;
 *  - `enter`   — on that node with its token: enter the room with the session
 *                this app has;
 *  - `sign-in` — anything else: the node's sign-in (on the desktop in the SYSTEM
 *                browser, never in the main window).
 */
export function roomPlan(handoff: { server: string; room: string },
                         session: RoomSession): "stay" | "enter" | "sign-in" {
  if (!sameNode(handoff.server, session.node)) return "sign-in";
  if (session.connected && session.room === handoff.room) return "stay";
  return session.signedIn ? "enter" : "sign-in";
}

/** Build one — for a test, and for the day EMStudio hands a room to something
 *  else. The same grammar in both directions is what keeps the reader honest. */
export function buildHandoff(handoff: Handoff): string {
  if (handoff.kind === "study") {
    if (!handoff.study) throw new HandoffError("a study handoff needs a study");
    if (!handoff.catalog) throw new HandoffError("a study handoff needs a catalogue");
    const query = new URLSearchParams({
      study: handoff.study, catalog: handoff.catalog.replace(/\/+$/, ""),
    });
    if (handoff.node) query.set("node", handoff.node);
    return `${SCHEME}://${ACTION}?${query.toString()}`;
  }
  if (!handoff.room) throw new HandoffError("a handoff needs a room");
  if (!handoff.server) throw new HandoffError("a handoff needs a server");
  const query = new URLSearchParams({
    server: handoff.server.replace(/\/+$/, ""), room: handoff.room,
  });
  if (handoff.node) query.set("node", handoff.node);
  return `${SCHEME}://${ACTION}?${query.toString()}`;
}


/**
 * MICRO-PT30 (E.D. and Simone Berto, 9 Dec 2026) · THE DOOR OF A ROOM: what a
 * session does with «Open in EMStudio» once it knows who the node says it is.
 *
 * Measured on strativerse-test: Simone's EMStudio, signed in nowhere, entered
 * the room from the link — the sign-in ran in the system browser, where the
 * node's realm still had the session of the room page, and came back without a
 * question. NO ENTRY WITHOUT AN IDENTITY THE NODE HAS VERIFIED AND THAT THE
 * PERSON HAS SEEN:
 *
 *  - `node-silent` — the node does not answer: nothing changes;
 *  - `open-node`   — the node runs open (a dev stack): it has nobody to verify,
 *                    the entry goes on and SAYS so;
 *  - `sign-in`     — no access to that node (or the node refused the one
 *                    there): the node's own sign-in, ORCID or its password,
 *                    shown in «Io» — never started behind the person's back;
 *  - `no-access`   — signed in, and the node says this person has no grant in
 *                    the room: said, with «Sign in as another user»;
 *  - `wrong-user`  — signed in as somebody other than who signs in EMStudio:
 *                    said, «Enter as …» or «Sign in as another user»;
 *  - `enter`       — the person the node verified, with a grant in the room.
 */
export type DoorVerdict = "node-silent" | "open-node" | "sign-in" | "no-access" | "wrong-user" | "enter";
export interface DoorFacts {
  /** the node answers at all */
  reachable: boolean;
  /** the node asks a sign-in (`/v1/auth-config` enforcing) */
  enforcing: boolean;
  /** an access token of that node is in memory */
  token: boolean;
  /** the node's answer to «may I open this room» (`GET /v1/rooms/{id}/open`):
   *  200 yes · 401 the token is not good · 403/404 no grant · null not asked */
  access: "yes" | "unauthenticated" | "no" | null;
  /** the ORCID the node says this token is (`/v1/whoami`) */
  nodeOrcid: string | null;
  /** the ORCID that signs in EMStudio (the identity), if any */
  myOrcid: string | null;
  /** the person already said «Enter as …» for this node user */
  acceptedOther?: boolean;
}
export function roomDoor(f: DoorFacts): DoorVerdict {
  if (!f.reachable) return "node-silent";
  if (!f.enforcing) return "open-node";
  if (!f.token || f.access === "unauthenticated") return "sign-in";
  if (f.access === "no") return "no-access";
  const norm = (o: string | null) => (o || "").replace(/^https?:\/\/orcid\.org\//, "").trim();
  if (norm(f.myOrcid) && norm(f.nodeOrcid) && norm(f.myOrcid) !== norm(f.nodeOrcid) && !f.acceptedOther) return "wrong-user";
  return "enter";
}
