// MICRO-TESTATA-CLOUD (E.D. 1 Nov 2026) · «Chi sei», at the top right of the
// name strip: ONE chip (initials, name, a dot for its state) and a menu of TWO
// sections that must not be confused —
//
//   Autore · the identity that SIGNS stamps and paradata (name, ORCID), kept on
//            this computer; changed in Settings › Identity;
//   Nodo   · the account on a StratiGraph node (sign in / out, the node, «Il
//            mio spazio sul nodo» = the node's console, only when signed in).
//
// The two are tied by the same ORCID: the node's account is an ORCID too (its
// Keycloak brokers ORCID, or the node's password attests one), and the chip
// says when the node knows this session as somebody else.
//
// Signing needs the right identity (E.D.: «firmare richiede un login»): each
// operation that signs names what it needs (`SIGN_NEEDS`); when it is missing
// the chip's menu opens on the right section and, once done, the operation
// resumes by itself — never a mute error. Pure: the page draws it.

export type SignNeed = "author" | "node";

/** What each operation that signs needs: the author on this computer, or
 *  also an account on the node (where what is signed is written). */
export const SIGN_NEEDS = {
  stamp: "author",          // a file's stamp (Archive › Timbro)
  derive: "author",         // a version made and registered (the queue, Ottimizza)
  paradata: "author",       // verifying / translating a block, a paradata
  publish: "node",          // Publish… to a node
  roomCreate: "node",       // a new room on the node
  roomBring: "node",        // a study brought into a room
} as const satisfies Record<string, SignNeed>;
export type SignOp = keyof typeof SIGN_NEEDS;

export interface WhoFacts {
  /** the author on this computer (the signature), null when nobody */
  author: { name: string; orcid: string; state: "declared" | "verified" | "attested" } | null;
  /** the node in use (its address), "" when none */
  node: string;
  /** signed in on that node (a token in this session) */
  signedIn: boolean;
  /** who the node says this session is, when it said so */
  nodeWho?: { name: string; orcid: string } | null;
  /** the node knows this session as another person than the author */
  mismatch?: boolean;
}

export type WhoDot = "none" | "author" | "node" | "mismatch";

/** «ED» for «Emanuel Demetrescu», «E» for one word, the ORCID's last two
 *  characters when there is no name, «?» when there is nobody. */
export function initialsOf(name: string, orcid = ""): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[words.length - 1][0]).toUpperCase();
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  const o = orcid.replace(/[^0-9X]/gi, "");
  return o ? o.slice(-2).toUpperCase() : "?";
}

/** MICRO-PT147 p.9 · who the node says came in, when nobody signs on this
 *  computer: the name, else the ORCID; null when there is nothing to propose */
export function proposedAuthor(f: Pick<WhoFacts, "author" | "signedIn" | "nodeWho">): string | null {
  if (f.author || !f.signedIn) return null;
  return f.nodeWho?.name.trim() || f.nodeWho?.orcid.trim() || null;
}

/** The chip: what it says and its dot — no author: «Chi firma?» (the key
 *  `who.whoSigns`); an author: the name (or the ORCID); the dot says the
 *  rung: hollow nobody, amber the author only, green signed in on the node,
 *  red the node knows somebody else. */
export function chipModel(f: WhoFacts): { initials: string; label: string; labelKey: string | null; dot: WhoDot; proposed?: string } {
  if (!f.author) {
    // MICRO-PT147 p.9 · nobody signs yet, and the node knows who came in: the
    // person is PROPOSED («Sign as …?») — the dot stays hollow, nothing is signed
    // nor kept until they say yes
    const them = proposedAuthor(f);
    return them ? { initials: initialsOf(them, them), label: them, labelKey: "who.signAs", dot: "none", proposed: them }
      : { initials: "?", label: "", labelKey: "who.whoSigns", dot: "none" };
  }
  const label = f.author.name.trim() || f.author.orcid;
  const dot: WhoDot = f.mismatch ? "mismatch" : f.signedIn ? "node" : "author";
  return { initials: initialsOf(f.author.name, f.author.orcid), label, labelKey: null, dot };
}

/** What is missing for a need, in the order it must be done: the author
 *  first (it is who signs), then the node's login. null: nothing. */
export function missingFor(need: SignNeed, f: Pick<WhoFacts, "author" | "signedIn">): SignNeed | null {
  if (!f.author) return "author";
  if (need === "node" && !f.signedIn) return "node";
  return null;
}

// ── MICRO-BUSSARE-ALLA-CASA (12 Nov 2026) · the house is where the node SAYS ──
// The node's console moved from `/admin/` to `/home/` on 11 November, and the
// node DECLARES it: `GET /v1/node` → `faces`, the entry with `key: "home"`
// (measured on a running node: `{"path": "/home/", "key": "home", …}`). Asked,
// not written down, so the next rename goes unnoticed here. Nodes from before
// the rename declare the same house as `key: "admin"` (`/admin/`), and that
// house reads `#room=` too — so the older name is the second answer.
//
// The PATH, not the face's `url`: `url` is built from the node's public name,
// which is not always the address this session talks to (measured: public
// `https://em.localhost:8443/em/…`, session `http://localhost:8000`). The path,
// joined to the base this session already uses, reaches the same house.
//
// NOT the API: `/v1/admin/whoami` and `/v1/admin/assets/…` (connection.ts)
// kept their names — the node renamed its face, not its API.

/** One face of the node as `/v1/node` declares it (only what is read here). */
export interface NodeFace { key?: string; path?: string }

/** The house's path when the node has not said (an unreachable `/v1/node`). */
export const HOUSE_PATH = "/home/";

/** Where the node's house is: the face it declares as `home` (or, on a node
 *  from before 11 Nov 2026, as `admin`); `/home/` when it declares neither. */
export function housePath(faces?: readonly NodeFace[] | null): string {
  for (const key of ["home", "admin"]) {
    const p = (faces ?? []).find((x) => x && x.key === key)?.path;
    if (typeof p === "string" && p.startsWith("/")) return p.endsWith("/") ? p : `${p}/`;
  }
  return HOUSE_PATH;
}

/** The house on this node: `<node><house path>`. */
export function houseUrl(node: string, faces?: readonly NodeFace[] | null): string {
  return `${node.replace(/\/+$/, "")}${housePath(faces)}`;
}

/** A room in the house: `<house>#room=<id>` — the fragment is the form the
 *  house draws its own room links with (`modules/home.js`, `href="#room=…"`). */
export function roomPageUrl(node: string, room: string, faces?: readonly NodeFace[] | null): string {
  return `${houseUrl(node, faces)}#room=${encodeURIComponent(room)}`;
}

/** «Il mio spazio sul nodo»: the node's house (rooms, space used,
 *  permissions), only when signed in on a node. */
export function mySpaceUrl(f: Pick<WhoFacts, "node" | "signedIn">,
                           faces?: readonly NodeFace[] | null): string | null {
  if (!f.node || !f.signedIn) return null;
  return houseUrl(f.node, faces);
}

/** The theme button: what it shows (☀ light, ☾ dark — the theme in force)
 *  and the mode a click stores — the other theme, explicit, so it stops
 *  following the system; «auto» stays in Settings › Theme. */
export function themeToggle(mode: "auto" | "light" | "dark", resolved: "light" | "dark"):
  { glyph: string; next: "light" | "dark"; following: boolean } {
  return { glyph: resolved === "dark" ? "☾" : "☀", next: resolved === "dark" ? "light" : "dark", following: mode === "auto" };
}

// ── MICRO-CHIP-UNICO (E.D. 1 Nov 2026) · ONE place: the chip ─────────────────
// Three doors (the chip, «On this computer» in the status bar, Settings ›
// Connections) used to say the same thing with different contents and popups
// on top of each other. Now the chip's menu is the one place, in four
// sections in this order —
//
//   author · who signs (name, ORCID, verify, edit)
//   node   · the node and the account (THE node selector — this computer, the
//            local network, saved, by hand, turn on a node here — then Sign in
//            / Sign out)
//   where  · where you work (on the computer / with an app / in a room, the
//            synchronised apps, Find)
//   space  · my space (my rooms, space used, permissions; the node's engine
//            when it exists)
//
// — and on top the steps of the node–user pair: ① Author → ② Node → ③ Sign in
// → ④ My space. Until the pair is complete what needs the node stays visible
// but grey, saying what is missing, and a click leads to the missing step.

export type WhoSection = "author" | "node" | "where" | "space";
export const WHO_SECTIONS: readonly WhoSection[] = ["author", "node", "where", "space"];

export type PairStep = "author" | "node" | "login" | "space";
export const PAIR_STEPS: readonly PairStep[] = ["author", "node", "login", "space"];
export type PairState = "done" | "todo" | "warn";

export interface PairFacts extends Pick<WhoFacts, "author" | "node" | "signedIn"> {
  /** the node answers (`unreachable` = it was asked and did not) */
  reach?: "reachable" | "unreachable" | "unknown";
}

/** Each step with its state: author declared; a node chosen (warn when it
 *  does not answer); signed in on it; my space = all three, the node up. */
export function pairSteps(f: PairFacts): { step: PairStep; state: PairState }[] {
  const nodeState: PairState = !f.node ? "todo" : f.reach === "unreachable" ? "warn" : "done";
  const login: PairState = f.node && f.signedIn ? "done" : "todo";
  const space: PairState = login === "done" ? (nodeState === "done" ? "done" : "warn") : "todo";
  return [
    { step: "author", state: f.author ? "done" : "todo" },
    { step: "node", state: nodeState },
    { step: "login", state: login },
    { step: "space", state: space },
  ];
}

/** What each node-side action needs of the pair: seeing my rooms / my space
 *  needs the node and the login; publishing and a room (written, signed) also
 *  the author — the same order as the steps. */
export const PAIR_NEEDS = {
  rooms: ["node", "login"],
  space: ["node", "login"],
  publish: ["author", "node", "login"],
  roomCreate: ["author", "node", "login"],
  roomBring: ["author", "node", "login"],
} as const satisfies Record<string, readonly PairStep[]>;
export type PairAction = keyof typeof PAIR_NEEDS;

/** The steps still missing for an action, in order ([] = it may go). A node
 *  that does not answer counts as missing: nothing can be asked of it. */
export function pairMissing(action: PairAction, f: PairFacts): PairStep[] {
  const st = new Map(pairSteps(f).map((s) => [s.step, s.state]));
  return PAIR_NEEDS[action].filter((s) => st.get(s) !== "done");
}

/** Where a missing step is done: the author in «Autore», the node and the
 *  login in «Nodo e account» (the node first: the selector opens). */
export function sectionOfStep(step: PairStep): WhoSection {
  return step === "author" ? "author" : step === "space" ? "space" : "node";
}

/** The grey item's sentence, as keys: «serve: scegli un nodo → accedi». */
export function needKeys(missing: readonly PairStep[]): string[] {
  return missing.map((s) => `pair.do.${s}`);
}

// ── MICRO-UI3 (E.D. 1 Dec 2026) · «chi sono e dove lavoro»: ONE panel, in tabs ──
// The four step-chips (① Author ✓ ② Node ✓ ③ Sign in ○ ④ My space ○) moved
// the highlight up and down one long panel and did not say WHERE you are. Now
// the chip at the top right says it (computer · an app by name · a room with
// the faces of who is in it) and the panel has three tabs, each with a dot of
// its state in the title:
//
//   me    · Io: the author (name, ORCID, verified by…) and the account on the
//           node, the node's state in one line; other nodes behind a link
//   where · Dove lavoro: computer · app · room as one choice, and below it
//           what the active one needs (the local service · the apps and
//           «Find» · the roster of the room)
//   space · Il mio spazio: rooms, space used, permissions, Publish, engine;
//           not signed in → one line and the button to sign in
//
// The old sections (author · node · where · space) stay the names callers use
// to say WHY the panel opens (`needSigner`, a grey item): they land on the
// tab that holds them.

export type WhoTab = "me" | "where" | "space";
export const WHO_TABS: readonly WhoTab[] = ["me", "where", "space"];

/** The tab that holds a section: author and node live together in «Io». */
export function tabOfSection(section: WhoSection | null | undefined): WhoTab | null {
  if (!section) return null;
  return section === "author" || section === "node" ? "me" : section;
}

export type TabState = "done" | "todo" | "warn";

/** The dot in each tab's title (fatto / da fare; warn = something to read):
 *  · Io — done with an author AND signed in on a node that answers; warn
 *    when the node knows this session as somebody else, or does not answer
 *    while signed in; todo otherwise (nobody signs, or not entered).
 *  · Dove lavoro — always somewhere, so done; warn when the place's own dot
 *    is amber or red (an app waited for, a room whose node is silent).
 *  · Il mio spazio — the pair's last step (`pairSteps`, `space`). */
export function tabStates(f: PairFacts & { mismatch?: boolean }, placeHealth: "ok" | "warn" | "bad"):
  Record<WhoTab, TabState> {
  const steps = new Map(pairSteps(f).map((s) => [s.step, s.state]));
  const me: TabState = f.mismatch ? "warn"
    : f.author && steps.get("login") === "done" ? (steps.get("node") === "warn" ? "warn" : "done")
    : "todo";
  return { me, where: placeHealth === "ok" ? "done" : "warn", space: steps.get("space") ?? "todo" };
}

export type PlaceKind = "computer" | "app" | "room";

/** One face in the chip: initials, the name for the tooltip, quiet or not. */
export interface PlaceFace { initials: string; name: string; me?: boolean; quiet?: boolean }

export interface PlaceModel {
  kind: PlaceKind;
  /** what the chip writes beside the sign: «Blender», the room's title; ""
   *  on the computer (the sign and its key say it) */
  label: string;
  /** a key the page translates when `label` is empty (on the computer) */
  labelKey: string | null;
  /** the room's faces shown (at most `max`), the others counted in `more` */
  faces: PlaceFace[];
  more: number;
  /** the app is waited for / the room reconnects */
  waiting: boolean;
}

/** The place's sign for the chip, from the session's mode (the same facts as
 *  the status bar's phrase) and the room's people (NM1's roster: present
 *  first, quiet after; this session's own face comes LAST — the chip already
 *  carries its initials). */
export function placeModel(s: { mode: "standalone" | "sidecar" | "hub"; room?: string | null; roomTitle?: string | null;
                                hostTool?: string | null; waiting?: boolean; reconnecting?: boolean },
                           people: readonly { display: string; display_from?: string; state?: string; me?: boolean }[] = [],
                           max = 3): PlaceModel {
  if (s.mode === "sidecar") {
    return { kind: "app", label: s.hostTool || "Blender", labelKey: null, faces: [], more: 0, waiting: !!s.waiting };
  }
  if (s.mode === "hub" && s.room) {
    const rank = (p: { state?: string; me?: boolean }): number => (p.me ? 2 : p.state === "quiet" ? 1 : 0);
    const all = [...people].sort((a, b) => rank(a) - rank(b)).map((p): PlaceFace => ({
      // an identifier is not a name (NM1): its face is «#», never two digits
      initials: p.display_from === "id" ? "#" : initialsOf(p.display),
      name: p.display, ...(p.me ? { me: true } : {}), ...(p.state === "quiet" ? { quiet: true } : {}),
    }));
    const faces = all.slice(0, max);
    return { kind: "room", label: s.roomTitle || s.room, labelKey: null, faces, more: all.length - faces.length,
             waiting: !!s.reconnecting };
  }
  return { kind: "computer", label: "", labelKey: "wplace.computer", faces: [], more: 0, waiting: false };
}
