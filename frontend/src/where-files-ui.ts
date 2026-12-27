/**
 * MICRO-LF3 · «Dove sono i file», the window (Archive, the mode `graphfiles`:
 * the id kept, saved arrangements carry it). The shape is `where-files.ts`'s;
 * this module only draws it, in the MICRO's order — the line that answers, the
 * places, the groups that ask for something (one action each, the empty ones not
 * drawn), the three gestures at the bottom — and the list of before, closed, at
 * the end («All the files, one by one»: every tool of the four old doors, so no
 * function is lost). Everything it does goes through `WhereHooks` (main.ts).
 *
 * Words: «place», «here too», «only here». Never «original», «copy», «bucket».
 */
import * as WF from "./where-files";
import { transitPhrase } from "./store-url";

type T = (k: string, v?: Record<string, string | number>) => string;
/** MICRO-PT137 p.9 · the kind of a place in words, never the raw key: a kind this
 *  page does not know (a newer bridge's) is «another place» */
export function placeKindWords(kind: string, t: T): string {
  const w = t(`wf.kind.${kind}`);
  return w && !w.startsWith("wf.") ? w : t("wf.kind.other");
}
/** …and the word of a file's place in its row */
const placeWord = (word: string, t: T): string => { const w = t(`wf.w.${word}`); return w && !w.startsWith("wf.") ? w : placeKindWords(word, t); };
type TN = (k: string, n: number, v?: Record<string, string | number>) => string;

export interface WhereHooks {
  t: T; tn: TN;
  answer: () => WF.WhereAnswer | null;
  /** "" idle · "loading" (first answer) · "checking" (the places verified, the window usable) */
  phase: () => string;
  error: () => string;
  inRoom: () => boolean;
  /** the web, no bridge */
  web: () => boolean;
  folder: () => { name: string; writable: boolean; needsPermission: boolean } | null;
  folderCapability: () => "readwrite" | "read" | "none";
  /** where to open on (a door's group), consumed once */
  focus: () => string | null;
  when: (iso: string) => string;
  onVerify: (bytes: boolean) => void;
  /** MICRO-PT134 · a study with no file of its own: the door to bring some (the
   *  File window, where a file is stamped into the study) */
  onBringFiles: () => void;
  onAction: (g: WF.Group) => void;
  onAddPlace: (kind: "room" | "folder" | "archive") => void;
  onPin: () => void;
  onExport: () => void;
  /** MICRO-PT133 p.5 · «Declare a derivation…»: the corpus's documentation and
   *  the form, with or without a room (it was reachable offline until PT123) */
  onDerivation: () => void;
  onLinkFolder: () => void;
  onRelinkFolder: () => void;
  onJump: (resourceId: string) => void;
  /** the detail a group's action opened (relink review, compare), or null */
  detail: () => HTMLElement | null;
  /** the list of before, with its tools */
  oldPanel: () => HTMLElement;
}

/** session state: which list is open */
export const whereUi: { show: string | null; oldOpen: boolean } = { show: null, oldOpen: false };

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const btn = (text: string, cls: string, run: () => void, title?: string): HTMLButtonElement => {
  const b = el("button", cls, text);
  b.type = "button";
  if (title) b.title = title;
  b.onclick = (e) => { e.stopPropagation(); run(); };
  return b;
};

export function whereFilesView(h: WhereHooks): HTMLElement {
  const { t, tn } = h;
  const host = el("div", "wf-view");
  const a = h.answer();
  const phase = h.phase();
  const focus = h.focus();

  // the web: the folder strip first (what the page can reach)
  if (h.web()) host.appendChild(webStrip(h));
  if (h.error()) host.appendChild(el("p", "wf-note", h.error()));
  if (!a && phase) {
    host.appendChild(el("p", "wf-busy", t("wf.loading")));
    return host;
  }

  // 1 · the line that answers — MICRO-PT134: green only when it is true
  const L = WF.lineOf(a);
  const hl = L.hl;
  const line = el("div", `wf-line${L.tone === "ok" ? " ok" : L.tone === "warn" ? " warn" : ""}`);
  line.dataset.wf = "line";
  line.dataset.state = L.state;
  line.title = t("wf.line.title");
  const main = el("div", "wf-line-main");
  main.textContent = lineWords(h, L);
  const sub = el("div", "wf-line-sub");
  const bits: string[] = [];
  if (L.state === "no_files" || L.state === "references_only") bits.push(t(h.web() ? "wf.st.bringWeb" : "wf.st.bring"));
  else if (L.state !== "not_asked" && L.state !== "declared")
    bits.push(L.checked === "session" && hl.checkedAt ? t("wf.line.checked", { when: h.when(hl.checkedAt) })
      : L.checked === "dated" && L.datedAt ? t("wf.st.checkedOn", { when: L.datedAt.slice(0, 10) })
      : a?.check === "declared" || !hl.checkedAt ? t("wf.line.declared") : t("wf.line.checked", { when: h.when(hl.checkedAt) }));
  if (hl.syncedOnly) bits.push(t("wf.line.synced", { n: hl.syncedOnly }));
  if (hl.unreachable && L.state !== "unreachable") bits.push(t("wf.line.unreach", { n: hl.unreachable }));
  // MICRO-PT136 · on their way, said beside whatever the line says first
  if (hl.transit && L.state !== "in_transit") bits.push(tn("wf.line.transit", hl.transit, { node: hl.transitFrom.join(", ") }));
  if (hl.referenceOnly && L.state !== "references_only") bits.push(t("wf.st.refs", { n: hl.referenceOnly }));
  if (hl.remakeable && L.state !== "remakeable_only") bits.push(t("wf.line.remake", { n: hl.remakeable }));
  sub.textContent = bits.join(" · ");
  line.append(main, sub);
  if (L.action === "verify") {
    const v = btn(t("wf.st.verify"), "wf-link", () => h.onVerify(false));
    v.dataset.wf = "line-verify";
    v.disabled = phase !== "";
    line.appendChild(v);
  }
  if (L.action === "bring" && !h.web()) {
    const b = btn(t("wf.st.bringDo"), "wf-link", () => h.onBringFiles(), t("wf.st.bringTitle"));
    b.dataset.wf = "line-bring";
    line.appendChild(b);
  }
  if (!a || !a.files.length) {
    host.appendChild(line);
    host.appendChild(footer(h));
    return host;
  }
  if (phase === "checking") line.appendChild(el("div", "wf-line-busy", t("wf.checking")));
  if (hl.single) {
    const open = whereUi.show === "single";
    line.appendChild(btn(open ? t("wf.line.hide") : t("wf.line.show"), "wf-link", () => {
      whereUi.show = open ? null : "single"; rerender(host, h);
    }));
    line.onclick = () => { whereUi.show = open ? null : "single"; rerender(host, h); };
    line.classList.add("clickable");
  }
  host.appendChild(line);
  if (whereUi.show === "single") host.appendChild(fileList(h, WF.filesOf(a, hl.singleIds)));

  // 2 · the places
  const cards = WF.placeCards(a);
  const ps = el("section", "wf-places");
  ps.appendChild(el("h4", "wf-h", t("wf.places")));
  const row = el("div", "wf-cards");
  for (const c of cards) {
    const card = el("div", `wf-card role-${c.role}${c.unreachable ? " off" : ""}`);
    card.dataset.place = c.id;
    card.title = c.where;
    card.appendChild(el("div", "wf-card-name", c.name));
    const meta = el("div", "wf-card-meta");
    meta.appendChild(el("span", "wf-role", t(`wf.role.${c.role}`)));
    meta.appendChild(el("span", "wf-kind", placeKindWords(c.kind, t)));
    card.appendChild(meta);
    card.appendChild(el("div", "wf-card-count", t("wf.place.count", { n: c.files, of: c.of })));
    if (c.synced) { const s = el("span", "wf-badge synced", t("wf.place.synced")); s.title = t("wf.place.syncedTitle"); card.appendChild(s); }
    if (c.unreachable) { const s = el("span", "wf-badge off", t("wf.place.unreachable")); s.title = t("wf.place.unreachableTitle"); card.appendChild(s); }
    row.appendChild(card);
  }
  // «Add a place»: a room, a folder or an external disk, an archive
  const add = el("div", "wf-card add");
  add.appendChild(el("div", "wf-card-name", t("wf.place.add")));
  add.appendChild(btn(t("wf.place.addRoom"), "wf-mini", () => h.onAddPlace("room"), t("wf.place.addRoomTitle")));
  if (!h.web()) add.appendChild(btn(t("wf.place.addFolder"), "wf-mini", () => h.onAddPlace("folder"), t("wf.place.addFolderTitle")));
  add.appendChild(btn(t("wf.place.addArchive"), "wf-mini", () => h.onAddPlace("archive"), t("wf.place.addArchiveTitle")));
  row.appendChild(add);
  ps.appendChild(row);
  host.appendChild(ps);

  // 3 · the groups that ask for something
  const gs = WF.groups(a);
  if (gs.length) {
    const sec = el("section", "wf-groups");
    sec.appendChild(el("h4", "wf-h", t("wf.groups")));
    for (const g of gs) {
      const r = el("div", `wf-group g-${g.key}${focus === g.key ? " focus" : ""}`);
      r.dataset.group = g.key;
      r.appendChild(el("span", "wf-n", String(g.n)));
      const say = el("span", "wf-say", tn(`wf.g.${g.key}`, g.n));
      if (g.key === "local_only" && g.notRemakeable)
        say.appendChild(el("span", "wf-why", ` — ${t("wf.g.local_only.why", { k: g.notRemakeable })}`));
      r.appendChild(say);
      if (g.key === "in_transit") {
        // MICRO-PT136 · no button: the bytes come with the next full delivery,
        // which the node's policy decides, not the person — the sign of waiting
        say.appendChild(el("span", "wf-why", ` — ${t("wf.g.in_transit.why", { node: WF.headline(a).transitFrom.join(", ") })}`));
      } else {
        const label = g.action === "bring_to_room" && !h.inRoom() ? t("wf.a.bring_to_roomNew") : t(`wf.a.${g.action}`);
        r.appendChild(btn(label, "wf-act", () => h.onAction(g)));
      }
      r.onclick = () => { whereUi.show = whereUi.show === g.key ? null : g.key; rerender(host, h); };
      sec.appendChild(r);
      if (whereUi.show === g.key) sec.appendChild(fileList(h, WF.filesOf(a, g.keys), a));
    }
    host.appendChild(sec);
    if (focus && focus !== "all")
      requestAnimationFrame(() => host.querySelector(`[data-group="${focus}"]`)?.scrollIntoView({ block: "nearest" }));
  }
  const d = h.detail();
  if (d) host.appendChild(d);

  // 4 · at the bottom
  host.appendChild(footer(h));

  // the list of before, closed
  const old = el("details", "wf-old");
  old.open = whereUi.oldOpen;
  const sum = el("summary", "", t("wf.oldTools"));
  sum.title = t("wf.oldToolsTitle");
  old.appendChild(sum);
  old.ontoggle = () => {
    whereUi.oldOpen = old.open;
    if (old.open && old.childElementCount === 1) old.appendChild(h.oldPanel());
  };
  if (old.open) old.appendChild(h.oldPanel());
  host.appendChild(old);
  return host;
}

/** the main words of the line, one per state (the table is in the PT134 report) */
export function lineWords(h: { t: T; tn: TN }, L: WF.Line): string {
  const { t, tn } = h;
  const hl = L.hl;
  switch (L.state) {
    case "safe": return t("wf.line.green");
    case "at_risk": {
      const parts: string[] = [];
      if (hl.single) parts.push(tn("wf.line.single", hl.single));
      if (hl.missing) parts.push(tn("wf.st.missing", hl.missing));
      parts.push(t("wf.line.multi", { n: hl.multi }));
      return parts.join(" · ");
    }
    case "unreachable": return tn("wf.line.unreachMain", hl.unreachable);
    case "in_transit": return tn("wf.st.in_transit", hl.transit, { node: hl.transitFrom.join(", ") });
    case "not_asked": case "no_files": return t(`wf.st.${L.state}`);
    default: return tn(`wf.st.${L.state}`, L.n);
  }
}

function rerender(host: HTMLElement, h: WhereHooks): void {
  const next = whereFilesView(h);
  host.replaceWith(next);
}

function footer(h: WhereHooks): HTMLElement {
  const { t } = h;
  const f = el("div", "wf-foot");
  const v = btn(t("wf.verify"), "wf-btn", () => h.onVerify(false));
  v.dataset.wf = "verify";
  v.disabled = h.phase() !== "";
  f.appendChild(v);
  if (!h.web()) {
    const vb = btn(t("wf.verifyBytes"), "wf-btn quiet", () => h.onVerify(true));
    vb.disabled = h.phase() !== "";
    f.appendChild(vb);
  }
  const p = btn(t("wf.pin"), "wf-btn", () => h.onPin());
  p.dataset.wf = "pin";
  p.disabled = h.web() && !h.inRoom();
  f.appendChild(p);
  const x = btn(t("wf.export"), "wf-btn", () => h.onExport());
  x.dataset.wf = "export";
  x.disabled = h.web();
  f.appendChild(x);
  const d = btn(t("wf.derivation"), "wf-btn", () => h.onDerivation(), t("wf.derivationTitle"));
  d.dataset.wf = "derivation";
  f.appendChild(d);
  return f;
}

function fileList(h: WhereHooks, files: WF.PlacedFile[], a: WF.WhereAnswer | null = null): HTMLElement {
  const { t } = h;
  const box = el("div", "wf-files");
  const ul = el("ul", "wf-flist");
  for (const f of files.slice(0, 400)) {
    const li = el("li", "wf-file");
    li.dataset.key = f.key;
    const nm = el("button", "wf-fname", f.names[0] || f.key.replace(/^(sha256|id):/, "").slice(0, 16));
    nm.type = "button";
    nm.onclick = () => { if (f.resources[0]) h.onJump(f.resources[0]); };
    li.appendChild(nm);
    const ws = el("span", "wf-fplaces");
    const words = WF.placeWords(f);
    // MICRO-PT136 · on its way: the node it comes from, with the sign of waiting — not «in no place»
    const tr = WF.transitOf(a, f);
    if (tr) {
      const w = el("span", "wf-w transit", `⧗ ${t("pt136.transit.from", { node: tr.node })}`);
      w.title = transitTitle(t, tr);
      ws.appendChild(w);
    } else if (!words.length) ws.appendChild(el("span", "wf-w none", t("wf.file.none")));
    for (const w of words) {
      const s = el("span", `wf-w ${w.word}${w.counts ? "" : " nc"}`, w.counts || w.word === "page_unreachable" ? placeWord(w.word, t) : t("wf.w.differs"));
      ws.appendChild(s);
    }
    li.appendChild(ws);
    ul.appendChild(li);
  }
  box.appendChild(ul);
  if (files.length > 400) box.appendChild(el("p", "wf-note", `+ ${files.length - 400}`));
  return box;
}

/** «room X there, travelling since …» (or «on its way for N days») */
function transitTitle(t: T, tr: WF.Transit): string {
  const ph = transitPhrase({ node: tr.node, room: tr.room ?? null, since: tr.since ?? "", waiting: null });
  return ph.sub.map(([k, v]) => t(k, v)).join(", ");
}

function webStrip(h: WhereHooks): HTMLElement {
  const { t } = h;
  const s = el("div", "wf-web");
  const cap = h.folderCapability();
  const f = h.folder();
  if (cap === "none") {
    s.appendChild(el("p", "wf-note", t("wf.web.ipad")));
    s.appendChild(btn(t("wf.web.ipadDo"), "wf-btn", () => h.onAddPlace("room")));
    return s;
  }
  if (f) {
    s.appendChild(el("span", "wf-linked", t("wf.web.linked", { name: f.name })));
    if (f.needsPermission) s.appendChild(btn(t("wf.web.relink"), "wf-btn", () => h.onRelinkFolder()));
    if (!f.writable && !f.needsPermission) s.appendChild(el("span", "wf-note", t("wf.web.readOnly")));
  } else {
    const b = btn(t("wf.web.link"), "wf-btn", () => h.onLinkFolder(), t("wf.web.linkTitle"));
    b.dataset.wf = "link";
    s.appendChild(b);
  }
  return s;
}
