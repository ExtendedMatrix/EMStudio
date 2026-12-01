/**
 * MICRO-NM1 · «Chi c'è, con un nome» — the roster drawn as people, not as a count.
 *
 * `hub.ts` folds the frames into a `PresenceState`; this module only DRAWS it,
 * and draws nothing the frame did not carry. Four rules, each a sentence of the
 * MICRO:
 *
 *  - a name that is an identifier (`display_from: "id"`) is drawn AS an
 *    identifier: under the words «no name», monospaced and shortened, the whole
 *    identifier on hover. An id dressed as a name is a fake name, and in a room
 *    of five strangers that is worse than an empty field;
 *  - a name the NODE supplied (`display_from: "register"`) gets a discreet mark
 *    that says so, with the sentence on hover;
 *  - badges are a LIST walked through a table (`BADGES`), so the next one (the
 *    photo) is one more row there. A badge, or a state, the table does not know
 *    is skipped in silence — never a question mark;
 *  - `quiet` is not `in` (said with the time it began), and who LEFT is a
 *    second list, drawn apart.
 *
 * The translator is passed in so the module stays testable without the app.
 */
import type { HubBadge, HubDeparture, HubMember, PresenceState } from "./hub";

export type Translate = (key: string, vars?: Record<string, string | number>) => string;

/** badge → state → its glyph and its sentence. ONLY known pairs are drawn. */
export const BADGES: Record<string, Record<string, { glyph: string; key: string; cls: string }>> = {
  offline_password: {
    yes: { glyph: "⌁", key: "roster.badge.offline_password.yes", cls: "yes" },
    no: { glyph: "⌁", key: "roster.badge.offline_password.no", cls: "no" },
  },
};

/** the badges this client knows how to say, in the order the server sent them */
export function knownBadges(badges: HubBadge[]): { badge: HubBadge; glyph: string; key: string; cls: string }[] {
  const out = [];
  for (const b of badges) {
    const row = BADGES[b.badge]?.[b.state];
    if (row) out.push({ badge: b, ...row });
  }
  return out;
}

/** `0000-0002-1825-0097` → `…1825-0097`: enough to tell two apart at a glance,
 *  the whole one on hover. Short identifiers stay whole. */
export function shortId(id: string): string {
  return id.length > 12 ? `…${id.slice(-9)}` : id;
}

/** local HH:MM of an ISO instant; empty when it does not parse */
export function hhmm(iso: string | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function el(doc: Document, tag: string, cls = "", text = ""): HTMLElement {
  const e = doc.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

/** The name, honest about where it comes from. */
export function nameEl(doc: Document, t: Translate, display: string,
                       from: string | undefined): HTMLElement {
  const box = el(doc, "span", "roster-name");
  if (from === "id") {
    box.classList.add("is-id");
    box.dataset.from = "id";
    box.appendChild(el(doc, "span", "roster-noname", t("roster.noName")));
    const code = el(doc, "code", "roster-id", shortId(display));
    code.title = `${t("roster.isId")}: ${display}`;
    box.appendChild(code);
    return box;
  }
  box.appendChild(el(doc, "span", "roster-display", display));
  if (from === "register") {
    box.dataset.from = "register";
    const mark = el(doc, "span", "roster-from-register", "·");
    mark.title = t("roster.fromRegister");
    box.appendChild(mark);
  } else if (from) {
    box.dataset.from = from;
  }
  return box;
}

function memberRow(doc: Document, t: Translate, m: HubMember, isMe: boolean): HTMLElement {
  const row = el(doc, "li", "roster-row");
  row.dataset.id = m.id;
  if (m.state) row.dataset.state = m.state;
  if (isMe) row.classList.add("is-me");
  if (isMe) row.appendChild(el(doc, "span", "roster-me", "▸"));
  row.appendChild(nameEl(doc, t, m.display, m.display_from));
  for (const b of knownBadges(m.badges)) {
    const s = el(doc, "span", `roster-badge badge-${b.badge.badge} ${b.cls}`, b.glyph);
    s.dataset.badge = b.badge.badge;
    s.dataset.state = b.badge.state;
    s.title = t(b.key);
    row.appendChild(s);
  }
  if (m.role !== undefined) {
    const role = el(doc, "span", "roster-role", t(`room.role.${m.role ?? "none"}`));
    row.appendChild(role);
  }
  if (m.can_write === false) {
    row.appendChild(el(doc, "span", "roster-readonly", t("roster.readOnly")));
  }
  if (m.state === "quiet") {
    const at = hhmm(m.quiet_since);
    const q = el(doc, "span", "roster-quiet",
                 at ? t("roster.quietSince", { at }) : t("roster.quiet"));
    if (m.silent_for) q.title = t("roster.quietFor", { d: m.silent_for });
    row.appendChild(q);
  }
  if (m.selection.length) {
    row.appendChild(el(doc, "span", "roster-sel",
                       `${m.selection.length} ${t("hub.selected")}`));
  }
  return row;
}

function departureRow(doc: Document, t: Translate, d: HubDeparture): HTMLElement {
  const row = el(doc, "li", "roster-row roster-left-row");
  // the departure carries no `display_from` (asked of the server in the report):
  // the name is drawn as given, without a mark it cannot back
  row.appendChild(nameEl(doc, t, d.display, undefined));
  const at = hhmm(d.left_at);
  const key = d.was_quiet === true ? "roster.leftDropped"
    : d.was_quiet === false ? "roster.leftClosed" : "roster.leftAt";
  if (at) row.appendChild(el(doc, "span", "roster-left-when", t(key, { at })));
  return row;
}

/** Draw the people of the room into `host` (emptied first). */
export function renderPeople(host: HTMLElement, state: PresenceState, t: Translate): void {
  const doc = host.ownerDocument;
  host.textContent = "";
  host.classList.add("roster-people");
  const here = el(doc, "ul", "roster-here");
  for (const m of state.members) here.appendChild(memberRow(doc, t, m, m.id === state.me));
  host.appendChild(here);
  if (state.members.length && state.members.every((m) => m.id === state.me)) {
    host.appendChild(el(doc, "p", "roster-alone", t("hub.alone")));
  }
  if (state.left.length) {
    host.appendChild(el(doc, "h6", "roster-left-head", t("roster.leftHead")));
    const gone = el(doc, "ul", "roster-left");
    for (const d of state.left) gone.appendChild(departureRow(doc, t, d));
    host.appendChild(gone);
  }
  if (state.beat?.quiet_after_seconds) {
    host.title = t("roster.beat", { s: String(state.beat.quiet_after_seconds) });
  }
}
