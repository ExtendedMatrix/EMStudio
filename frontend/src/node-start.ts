/**
 * MICRO-PT142 (E.D., 28 Dec 2026, 16:18, from Safari on strativerse-test) ·
 * OPENED FROM A NODE, EMSTUDIO STARTS FROM THE ROOMS.
 *
 * It holds only when the page is SERVED BY A NODE: `/em/studio/` beside a
 * `/v1/node` that answers. The desktop and the web without a node stay as
 * they are — `nodePageBase` answers null there, and nothing below runs.
 *
 *  1. NOT ENTERED TWICE. Who comes from the node's console is already signed in
 *     at the realm: one silent attempt (`prompt=none`), ONCE per node and per
 *     tab, before any question — at the opening with no room, and at the door of
 *     a room (`whereSteps` → `enter-node`, the verdict `sign-in` of `roomDoor`).
 *     Only when the realm answers that there is no session is the person asked.
 *     Who left on purpose («Log out of the node») does not come back by itself.
 *  2. THE ROOMS FIRST. With no document open the first screen is «Your rooms on
 *     this node», «Create a room», and under it «Open a file of this computer»,
 *     which says what it means online: the file stays on your computer, the
 *     node does not see it (decision of 5 September: online one works in a
 *     room).
 *  3. «WITH AN APP» IS NOT OFFERED HERE: from a node's page it looks for an app
 *     on `localhost`, and Safari does not let it through. Inside a room the way
 *     to Blender is the room's own link (`roundtrip.ts`).
 *
 * Pure DOM and decisions: main.ts asks the node, holds the tokens (in memory),
 * and binds the gestures.
 */
import { renderRoomList, type RoomInfo } from "./connection";

type T = (key: string, vars?: Record<string, string | number>) => string;

/** The node a page at `/…/studio/` is served by (`…` up to `/studio/`), or
 *  null: the desktop's shell, a `file:` page, a page not under `/studio/`. */
export function nodePageBase(loc: { protocol: string; origin: string; pathname: string }, tauri: boolean): string | null {
  if (tauri || !/^https?:$/.test(loc.protocol)) return null;
  const at = loc.pathname.indexOf("/studio/");
  if (at < 0) return null;
  return `${loc.origin}${loc.pathname.slice(0, at)}`;
}

/** Does `/v1/node`'s answer come from a node? (stratigraph-server's card: an
 *  object with its `kind`/`profile`/`offers`, or its `service`.) */
export function isNodeCard(j: unknown): boolean {
  if (!j || typeof j !== "object" || Array.isArray(j)) return false;
  const o = j as Record<string, unknown>;
  return o.service === "stratigraph-server" || "kind" in o || "profile" in o || "offers" in o;
}

/** What the page knows when it decides whether to try the silent entry. */
export interface SilentFacts {
  /** the page is served by a node (point 1 holds only there) */
  onNode: boolean;
  /** a token is already in memory */
  token: boolean;
  /** the node asks a sign-in (an auth-config with an endpoint, not `enforcing: false`) */
  enforcing: boolean;
  /** the one attempt of this tab for this node is spent */
  tried: boolean;
  /** «Log out of the node» was pressed in this tab */
  leftByChoice: boolean;
  /** a sign-in of this page is already under way (a navigation) */
  navigating: boolean;
}

/** Try the node's session silently? Once, never after a chosen exit, never on
 *  an open node (there is nobody to be), never with a token already here. */
export function silentEntryWanted(f: SilentFacts): boolean {
  return f.onNode && !f.token && f.enforcing && !f.tried && !f.leftByChoice && !f.navigating;
}

/** The keys of the two markers (sessionStorage: they must outlive the very
 *  redirect they guard, and die with the tab). */
export const SILENT_KEY_PREFIX = "emstudio.silenttry:";
export function silentKey(node: string): string { return `${SILENT_KEY_PREFIX}node:${node.replace(/\/+$/, "")}`; }
export const LEFT_KEY_PREFIX = "emstudio.leftnode:";
export function leftKey(node: string): string { return `${LEFT_KEY_PREFIX}${node.replace(/\/+$/, "")}`; }

/** What the start screen shows in its list part. */
export type StartState =
  | { kind: "loading" }
  | { kind: "rooms"; rooms: RoomInfo[] }
  /** no session on the node (the silent attempt said so, or it was left) */
  | { kind: "enter" }
  | { kind: "error"; text: string };

export interface StartInput {
  t: T;
  /** the node's short name, for the title */
  node: string;
  state: StartState;
  /** the node asks no sign-in: said, once, under the title */
  open: boolean;
  joinRoom(id: string): void;
  createRoom(): void;
  enterNode(): void;
  openLocalFile(): void;
  retry(): void;
  close(): void;
}

function el(tag: string, cls?: string, text?: string): HTMLElement {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}
function btn(cls: string, text: string, data: Record<string, string> = {}): HTMLButtonElement {
  const b = el("button", cls, text) as HTMLButtonElement;
  b.type = "button";
  for (const [k, v] of Object.entries(data)) b.dataset[k] = v;
  return b;
}

/** «Your rooms on <node>» — the first screen of a page served by a node. */
export function renderRoomsStart(root: HTMLElement, a: StartInput): HTMLElement {
  root.textContent = "";
  const box = el("div", "doors nstart");
  box.dataset.nodeStart = a.state.kind;
  const main = el("div", "doors-main");
  const head = el("div", "doors-head");
  head.appendChild(el("h1", "doors-title", a.t("nstart.title", { node: a.node })));
  const x = btn("doors-x", "×", { nstartClose: "1" });
  x.title = a.t("doors.close");
  x.setAttribute("aria-label", a.t("doors.close"));
  x.addEventListener("click", () => a.close());
  head.appendChild(x);
  main.appendChild(head);
  main.appendChild(el("p", "nstart-lead", a.t("nstart.lead")));
  if (a.open) main.appendChild(el("p", "nstart-open", a.t("nstart.open")));

  const list = el("div", "nstart-rooms");
  list.dataset.nstartList = a.state.kind;
  const s = a.state;
  if (s.kind === "loading") list.appendChild(el("p", "nstart-dim", a.t("rooms.loading")));
  else if (s.kind === "rooms") {
    if (!s.rooms.length) list.appendChild(el("p", "nstart-dim", a.t("nstart.none")));
    else renderRoomList(list, s.rooms, null, (id) => a.joinRoom(id));
  } else if (s.kind === "enter") {
    const p = el("p", "nstart-enter-line", a.t("nstart.enterWhy"));
    list.appendChild(p);
    const go = btn("insp-btn insp-btn-primary", a.t("nstart.enter"), { nstartEnter: "1" });
    go.addEventListener("click", () => a.enterNode());
    list.appendChild(go);
  } else {
    list.appendChild(el("p", "nstart-err", s.text));
    const again = btn("insp-btn", a.t("nodes.retry"), { nstartRetry: "1" });
    again.addEventListener("click", () => a.retry());
    list.appendChild(again);
  }
  main.appendChild(list);

  const acts = el("div", "nstart-acts");
  // MICRO-PT147 p.6 · one leading button: without a session it is «Log in…»
  const create = btn(s.kind === "enter" ? "insp-btn" : "insp-btn insp-btn-primary", a.t("nstart.create"), { nstartCreate: "1" });
  create.title = a.t("nstart.createTitle");
  create.addEventListener("click", () => a.createRoom());
  acts.appendChild(create);
  main.appendChild(acts);

  // the second choice: a file of this computer, and what it means online
  const local = el("div", "nstart-local");
  const open = btn("insp-btn", a.t("nstart.local"), { nstartLocal: "1" });
  open.addEventListener("click", () => a.openLocalFile());
  local.appendChild(open);
  local.appendChild(el("p", "nstart-dim", a.t("nstart.localWhy")));
  main.appendChild(local);

  box.appendChild(main);
  root.appendChild(box);
  return box;
}
