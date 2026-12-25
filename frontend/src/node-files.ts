/**
 * MICRO-PT123 (E.D., 25 Dec 2026) · THE NODE'S FILES: look for them, park them on
 * the shelf, bring them into the scene.
 *
 * Archive ▸ Files has three tabs: «Disco» (the disk, files-browser.ts), «Nella
 * stanza» (`GET /v1/rooms/{room}/files`) and «Tutti i miei» (`GET /v1/me/files`).
 * The last two read from the NODE — stratigraph-server's derived index (MICRO-DTC2),
 * every row through the gates of `GET …/asset/{ref}` — never from the bucket: the
 * «folders» of the S3 prefixes are gone, rows are grouped by kind, site or unit.
 * Both have the search (`q`, all words, accents and case ignored, also as the
 * start of a word), the filters (kind, site, room, author, «senza descrizione»),
 * the order and a preview; every row says where it found the words (`matched`).
 *
 * The preview reads and corrects the title and the description (the act
 * `description` of MICRO-DTC1, `POST /v1/corpus/append`), with who wrote them and
 * when (`…/dtc` → `words_history`); the stamp is never touched. Several stamps:
 * the stamp route answers `300` and all are shown, with what contradicts them
 * (`disagreements`). The hints of MICRO-DTC4 (`Link: rel="describedby"`, `…/hints`)
 * are read: the node's current words when they differ from the stamp's.
 *
 * A choice → «Metti nello scaffale» (or dragged there): the entry carries the
 * digest, the title, the description, the node's address, `residency: reference`
 * and its fence (`scope`: `own-study` when the file's home is the open room,
 * `other-HDT` when it is of another site, none when it is not known). No byte is
 * copied. Dragged onto the Space it still goes through the shelf (main.ts).
 *
 * The pure half (the question, the rows, the groups, the lines it says, the shelf
 * entry) is read by `check-node-files.mjs`; the DOM half takes its needs from
 * main.ts (the token in the header, never in the address: `fetchNode`).
 */

// ── the node's answer (the shape of MICRO-DTC2) ──────────────────────────────

export type NodeFileKind = "model" | "photo" | "document" | "data" | "other";
export const NODE_FILE_KINDS: readonly NodeFileKind[] = ["model", "photo", "document", "data", "other"];

export interface NodeFileRow {
  digest: string;
  title: string;
  description: string;
  filename: string;
  kind: NodeFileKind | string;
  media_type?: string | null;
  size?: number | null;
  date?: string | null;
  home?: string | null;
  study?: string | null;
  site?: string | null;
  rooms?: string[];
  units?: { room: string; id: string; name: string }[];
  documents?: { room: string; id: string; name: string }[];
  authors?: unknown[];
  license?: string | null;
  embargo?: string | null;
  stamps?: number;
  stamps_agree?: boolean | null;
  software?: string[];
  technique?: string;
  acquisition?: string;
  /** the bytes are on this node (asked of the store for the page); null on a closed row */
  here?: boolean | null;
  may_open?: boolean;
  matched?: string[];
  score?: number;
}

export interface NodeFilesAnswer {
  scope: "me" | "room";
  room_id?: string | null;
  q?: string;
  terms?: string[];
  sort?: string;
  order?: string;
  limit?: number;
  total: number;
  open?: number;
  closed?: number;
  by_kind?: Record<string, number>;
  by_room?: Record<string, number>;
  files: NodeFileRow[];
  next_cursor?: string | null;
  complete?: boolean;
  unread_rooms?: string[];
  note?: string;
  took_ms?: number;
}

export type NodeScope = "room" | "me";
export type NodeSort = "relevance" | "date" | "name" | "size";
export const NODE_SORTS: readonly NodeSort[] = ["relevance", "date", "name", "size"];
export type NodeGroup = "none" | "kind" | "site" | "unit";
export const NODE_GROUPS: readonly NodeGroup[] = ["none", "kind", "site", "unit"];

export interface NodeQuery {
  q: string;
  kind: NodeFileKind | "";
  site: string;
  room: string;
  author: string;
  withoutDescription: boolean;
  sort: NodeSort | "";
  order: "asc" | "desc" | "";
  limit: number;
  cursor?: string | null;
}

export const EMPTY_QUERY: NodeQuery = { q: "", kind: "", site: "", room: "", author: "", withoutDescription: false, sort: "", order: "", limit: 100 };

/** The path of the question, under `/v1` (the base and the token are the caller's).
 *  «Nella stanza» needs a room: null without one. The room filter only in «Tutti i
 *  miei» (inside a room it is the room). Nothing secret in the address. */
export function filesPath(scope: NodeScope, room: string | null, q: NodeQuery): string | null {
  if (scope === "room" && !room) return null;
  const p = new URLSearchParams();
  if (q.q.trim()) p.set("q", q.q.trim());
  if (q.kind) p.set("kind", q.kind);
  if (q.site.trim()) p.set("site", q.site.trim());
  if (scope === "me" && q.room) p.set("room", q.room);
  if (q.author.trim()) p.set("author", q.author.trim());
  if (q.withoutDescription) p.set("without_description", "true");
  // relevance only means something with words: without them the node's default (date)
  if (q.sort && !(q.sort === "relevance" && !q.q.trim())) p.set("sort", q.sort);
  if (q.order) p.set("order", q.order);
  p.set("limit", String(Math.max(1, Math.min(500, q.limit || 100))));
  if (q.cursor) p.set("cursor", q.cursor);
  const head = scope === "room" ? `/rooms/${encodeURIComponent(room!)}/files` : "/me/files";
  return `${head}?${p}`;
}

/** the rows of one or more pages, no digest twice (a cursor never repeats one, a
 *  page asked again might) */
export function rowsOf(pages: NodeFilesAnswer[]): NodeFileRow[] {
  const seen = new Set<string>();
  const out: NodeFileRow[] = [];
  for (const p of pages) for (const r of p.files ?? []) {
    if (!r?.digest || seen.has(r.digest)) continue;
    seen.add(r.digest);
    out.push(r);
  }
  return out;
}

type T = (key: string, vars?: Record<string, string | number>) => string;

/** «trovato in: titolo, unità» — the words of `matched`, in the node's order */
export function matchedLine(row: NodeFileRow, t: T): string {
  const m = (row.matched ?? []).filter(Boolean);
  if (!m.length) return "";
  return t("nf.matched", { where: m.map((k) => t(`nf.field.${k}`)).join(", ") });
}

/** The groups of the rows (the S3 «folders» are gone): by kind, site or unit. A row
 *  cited by two units is in both groups; a row with no site or no unit in the last
 *  group, said. The order of the groups: by kind as `NODE_FILE_KINDS`, the others by
 *  name; the rows keep the node's order inside each. */
export function groupRows(rows: NodeFileRow[], by: NodeGroup, t: T): { key: string; label: string; rows: NodeFileRow[] }[] {
  if (by === "none") return [{ key: "", label: "", rows }];
  const groups = new Map<string, { key: string; label: string; rows: NodeFileRow[] }>();
  const put = (key: string, label: string, r: NodeFileRow): void => {
    let g = groups.get(key);
    if (!g) { g = { key, label, rows: [] }; groups.set(key, g); }
    if (!g.rows.includes(r)) g.rows.push(r);
  };
  const NONE = "￿";
  for (const r of rows) {
    if (by === "kind") { const k = String(r.kind || "other"); put(k, t(`nf.kind.${k}`), r); }
    else if (by === "site") { const s = String(r.site ?? "").trim(); put(s || NONE, s || t("nf.noSite"), r); }
    else {
      const us = r.units ?? [];
      if (!us.length) put(NONE, t("nf.noUnit"), r);
      for (const u of us) put(`${u.room}\u0000${u.id}`, u.name || u.id, r);
    }
  }
  const list = [...groups.values()];
  if (by === "kind") return list.sort((a, b) => kindRank(a.key) - kindRank(b.key));
  return list.sort((a, b) => (a.key === NONE ? 1 : b.key === NONE ? -1 : a.label.localeCompare(b.label)));
}
const kindRank = (k: string): number => { const i = NODE_FILE_KINDS.indexOf(k as NodeFileKind); return i < 0 ? 99 : i; };

/** the sites the rows name, for the filter (the node does not give a list of them) */
export function sitesOf(rows: NodeFileRow[]): string[] {
  return [...new Set(rows.map((r) => String(r.site ?? "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

/** What the view says when there is no list, in one sentence that says what to do
 *  (MICRO-PT123 p.8). `status`: the HTTP status, 0 = the network failed, null = no
 *  node configured. */
export function refusalLine(scope: NodeScope, status: number | null, t: T, o: { room?: string | null; online?: boolean; loggedIn?: boolean } = {}): string | null {
  if (status === null) return t("nf.noNode");
  if (scope === "room" && !o.room) return t("nf.noRoom");
  if (status === 0) return o.online === false ? t("nf.offline") : t("nf.unreachable");
  if (status >= 200 && status < 300) return null;
  if (status === 401) return o.loggedIn ? t("nf.expired") : t("nf.logIn");
  if (status === 403) return scope === "room" ? t("nf.noRoleInRoom", { room: o.room ?? "" }) : t("nf.refused");
  if (status === 404 || status === 405) return t("nf.oldNode");
  if (status === 503) return t("nf.repairing");
  return t("nf.failed", { status });
}

/** the foot: how many, open and closed, the pages, and what the node could not read */
export function footLine(pages: NodeFilesAnswer[], shown: number, t: T): string {
  const last = pages[pages.length - 1];
  if (!last) return "";
  const bits = [t("nf.foot", { shown, total: last.total, closed: last.closed ?? 0 })];
  if (last.next_cursor) bits.push(t("nf.more"));
  if (last.complete === false) bits.push(t("nf.incomplete"));
  return bits.join(" · ");
}

/** the marks a row carries: closed (and until when), not on this node, of another site */
export function rowMarks(row: NodeFileRow, ctx: { site?: string | null }, t: T): { key: string; text: string }[] {
  const out: { key: string; text: string }[] = [];
  if (row.may_open === false) out.push({ key: "closed", text: row.embargo ? t("nf.closedUntil", { date: row.embargo }) : t("nf.closed") });
  if (row.here === false) out.push({ key: "absent", text: t("nf.notOnThisNode") });
  if (otherSite(row.site, ctx.site)) out.push({ key: "other-site", text: t("nf.otherSite", { site: String(row.site) }) });
  if (row.stamps_agree === false) out.push({ key: "disagree", text: t("nf.stampsDisagree") });
  return out;
}

/** a site that is not the open one (both known; case and spaces ignored) */
export function otherSite(site: string | null | undefined, openSite: string | null | undefined): boolean {
  const a = String(site ?? "").trim().toLowerCase(), b = String(openSite ?? "").trim().toLowerCase();
  return !!a && !!b && a !== b;
}

// ── the shelf entry (p.3) ────────────────────────────────────────────────────

export type ShelfFence = "own-study" | "other-HDT";

/** The fence of a file for the open study: `own-study` when its home is the open
 *  room, `other-HDT` when it is of another site, none when it is not known (a file
 *  of another room of the same site, a site nobody named). */
export function fenceOf(row: Pick<NodeFileRow, "home" | "site">, ctx: { room?: string | null; site?: string | null }): ShelfFence | undefined {
  if (row.home && ctx.room && row.home === ctx.room) return "own-study";
  if (otherSite(row.site, ctx.site)) return "other-HDT";
  return undefined;
}

/** The room through which the node is asked about a file: the open room when the
 *  question came from it, else the file's home, else the first readable room that
 *  cites it. */
export function doorOf(row: Pick<NodeFileRow, "home" | "rooms">, scope: NodeScope, room: string | null): string | null {
  if (scope === "room" && room) return room;
  return row.home || row.rooms?.[0] || room || null;
}

/** the node's address of a file: `<node>/v1/rooms/<room>/asset/<digest>` (the form
 *  store-url.ts knows on any host) */
export function nodeAddress(base: string, room: string, digest: string): string {
  return `${base.replace(/\/+$/, "")}/v1/rooms/${encodeURIComponent(room)}/asset/${digest}`;
}

export interface ShelfInput {
  locator: string;
  name: string;
  checksum: string;
  scope?: ShelfFence;
  residency: "reference";
  extra: Record<string, unknown>;
}

/** What goes on the shelf for a row: digest, title, description, the node's
 *  address, `residency: reference`, the fence. No byte. `extra` carries what the
 *  shelf does not model and the drop onto the Space needs (where it lives, the
 *  site it comes from, the kind) — on the shelf only, never written in the graph by
 *  this module. */
export function shelfInputOf(row: NodeFileRow, ctx: { base: string; scope: NodeScope; room: string | null; site: string | null }): ShelfInput | null {
  const door = doorOf(row, ctx.scope, ctx.room);
  if (!door || !row.digest) return null;
  const out: ShelfInput = {
    locator: nodeAddress(ctx.base, door, row.digest),
    name: row.title || row.filename || row.digest.slice(7, 19),
    checksum: row.digest,
    residency: "reference",
    extra: {
      description: row.description ?? "",
      filename: row.filename ?? "",
      node: ctx.base.replace(/\/+$/, ""),
      home: row.home ?? null,
      site: row.site ?? null,
      study: row.study ?? null,
      file_kind: row.kind ?? null,
      media_type: row.media_type ?? null,
      size: row.size ?? null,
    },
  };
  const f = fenceOf(row, ctx);
  if (f) out.scope = f;
  return out;
}

/** the drag of node rows: `ShelfInput[]` (they land on the shelf first, p.4) */
export const NODE_FILES_MIME = "application/x-em-node-files";

// ── who wrote the words, the stamps (p.2) ────────────────────────────────────

export interface WordsEntry {
  at?: string; when?: string; by?: string; who?: string; name?: string;
  declared_by?: string | null; declared_at?: string | null; via?: string;
  field?: string; before?: string; after?: string;
  [k: string]: unknown;
}

/** who wrote the current words and when: the last entry of `words_history` (the
 *  declared author and date when they came in hints), null when nobody did */
export function wordsBy(history: WordsEntry[] | null | undefined): { by: string; at: string; via: string } | null {
  const h = (history ?? []).filter(Boolean);
  const last = h[h.length - 1];
  if (!last) return null;
  const by = String(last.declared_by || last.by || last.who || last.name || "");
  const at = String(last.declared_at || last.at || last.when || "");
  return { by, at, via: String(last.via ?? "") };
}

export interface StampListed { address?: string; name?: string; stamp_ref?: string; ref?: string; deposits?: { by?: string; at?: string; room?: string; via?: string }[] }
export interface Disagreement { path?: string; a?: unknown; b?: unknown; says?: unknown; [k: string]: unknown }

/** The lines the preview says of the stamps: how many, whether they agree, each
 *  with its name beside the file and its first deposit, and what contradicts. */
export function stampLines(stamps: StampListed[], agree: boolean | null | undefined, dis: Disagreement[] | null | undefined, t: T): string[] {
  if (!stamps.length) return [t("nf.noStamp")];
  const out: string[] = [];
  out.push(stamps.length === 1 ? t("nf.oneStamp") : agree === false ? t("nf.stampsN.disagree", { n: stamps.length }) : t("nf.stampsN", { n: stamps.length }));
  for (const s of stamps) {
    const d = s.deposits?.[0];
    out.push(`· ${s.name || String(s.stamp_ref ?? s.ref ?? "").slice(0, 19)}${d ? ` — ${[d.by, d.at, d.room].filter(Boolean).join(", ")}` : ""}`);
  }
  for (const x of dis ?? []) out.push(`⚠ ${t("nf.disagreement", { path: String(x.path ?? "?"), what: disagreementWords(x) })}`);
  return out;
}
const disagreementWords = (x: Disagreement): string => {
  const s = x.says;
  if (Array.isArray(s)) return s.map((v) => (typeof v === "string" ? v : JSON.stringify(v))).join(" ≠ ");
  if (s && typeof s === "object") return Object.values(s as Record<string, unknown>).map((v) => (typeof v === "string" ? v : JSON.stringify(v))).join(" ≠ ");
  return [x.a, x.b].map((v) => (typeof v === "string" ? v : JSON.stringify(v))).join(" ≠ ");
};

/** the readers' warning (p.6): «{n} persone di questa stanza non potranno aprirlo:
 *  il file è di casa in «{stanza}»», null when nobody is left out */
export function readersLine(r: { cannot_read?: number; home?: string | null; home_is_here?: boolean } | null, t: T): string | null {
  if (!r || !r.cannot_read || r.home_is_here) return null;
  return t("nf.readers", { n: r.cannot_read, room: r.home ?? "?" });
}

// ── the DOM half ────────────────────────────────────────────────────────────

export interface NodeFilesDeps {
  t: T;
  /** a call to the node, signed in the header (`nodeAuthFetch`): null = no node configured */
  fetchNode(path: string, init?: RequestInit): Promise<Response | null>;
  base(): string | null;
  /** the room open (the document in front's), the site of the open study (the graph's name) */
  room(): string | null;
  site(): string | null;
  loggedIn(): boolean;
  /** put these on the shelf; returns how many (new or already there) */
  toShelf(list: ShelfInput[]): number;
  /** the description act (DTC1): `{ok, status, detail}` */
  describe(checksum: string, name: string, description: string): Promise<{ ok: boolean; status: number; detail?: string }>;
  /** a finger (iPad): rows and buttons for it */
  touch?(): boolean;
  /** a narrow window: the preview below the list */
  narrow?(): boolean;
  /** an «In the room» tab also offers the ingestion panel below the list */
  extra?(scope: NodeScope): HTMLElement | null;
}

interface NodeFilesState {
  query: NodeQuery;
  group: NodeGroup;
  pages: NodeFilesAnswer[];
  chosen: string[];
  anchor: string | null;
  preview: string | null;
  loading: boolean;
  status: number | null | undefined;
  detail: string;
  debounce: ReturnType<typeof setTimeout> | null;
}
const states = new Map<string, NodeFilesState>();
const stateKey = (winId: string, scope: NodeScope): string => `${winId}\u0000${scope}`;
const stateOf = (winId: string, scope: NodeScope): NodeFilesState => {
  const k = stateKey(winId, scope);
  let s = states.get(k);
  if (!s) {
    s = { query: { ...EMPTY_QUERY }, group: "none", pages: [], chosen: [], anchor: null, preview: null, loading: false, status: undefined, detail: "", debounce: null };
    states.set(k, s);
  }
  return s;
};

/** the page's hook (tests): what a node-files view of a window holds now */
export function nodeFilesState(winId: string, scope: NodeScope): { rows: number; chosen: string[]; preview: string | null; status: number | null | undefined; query: NodeQuery; group: NodeGroup; loading: boolean } {
  const s = stateOf(winId, scope);
  return { rows: rowsOf(s.pages).length, chosen: [...s.chosen], preview: s.preview, status: s.status, query: { ...s.query }, group: s.group, loading: s.loading };
}

const asked = new Map<string, number>();
async function load(winId: string, scope: NodeScope, deps: NodeFilesDeps, more: boolean): Promise<void> {
  const s = stateOf(winId, scope);
  const k = stateKey(winId, scope);
  const seq = (asked.get(k) ?? 0) + 1;
  asked.set(k, seq);
  const last = s.pages[s.pages.length - 1];
  const path = filesPath(scope, deps.room(), { ...s.query, cursor: more ? last?.next_cursor ?? null : null });
  s.loading = true;
  let status: number | null = 0;
  let answer: NodeFilesAnswer | null = null;
  let detail = "";
  if (!path) status = 200; // no room: said by refusalLine
  else {
    try {
      const r = await deps.fetchNode(path, { cache: "no-store" });
      if (!r) status = null;
      else {
        status = r.status;
        if (r.ok) answer = await r.json() as NodeFilesAnswer;
        else detail = (await r.text().catch(() => "")).slice(0, 300);
      }
    } catch (e) { status = 0; detail = String(e); }
  }
  if (asked.get(k) !== seq) return;
  s.loading = false;
  s.status = !path ? 200 : status;
  s.detail = detail;
  if (!answer) { if (!more) s.pages = []; return; }
  s.pages = more ? [...s.pages, answer] : [answer];
}

const boxes = new Map<string, { box: HTMLElement; deps: NodeFilesDeps; paint(): void }>();
/** details asked of the node per (room, digest), kept for the session (a correction refreshes its own) */
const details = new Map<string, Promise<FileDetail>>();
interface FileDetail {
  words: { by: string; at: string; via: string } | null;
  stamps: StampListed[];
  agree: boolean | null;
  disagreements: Disagreement[];
  hints: { label?: string; description?: string; by?: string; when?: string } | null;
  error?: string;
}

async function askDetail(deps: NodeFilesDeps, room: string, digest: string, filename: string): Promise<FileDetail> {
  const out: FileDetail = { words: null, stamps: [], agree: null, disagreements: [], hints: null };
  const objects = `/rooms/${encodeURIComponent(room)}/objects/${digest}`;
  try {
    const r = await deps.fetchNode(`${objects}/dtc`, { cache: "no-store" });
    if (r?.ok) {
      const j = await r.json() as { stamps?: StampListed[]; agree?: boolean | null; disagreements?: Disagreement[]; words_history?: WordsEntry[] };
      out.words = wordsBy(j.words_history);
      out.stamps = Array.isArray(j.stamps) ? j.stamps : [];
      out.agree = j.agree ?? null;
      out.disagreements = Array.isArray(j.disagreements) ? j.disagreements : [];
    } else if (r) out.error = String(r.status);
  } catch (e) { out.error = String(e); }
  // the stamp route: 300 = several (each with its name beside the file); a Link
  // rel="describedby" = the node's words differ from the stamp's (DTC4)
  try {
    const r = await deps.fetchNode(`${objects}/stamp?${new URLSearchParams({ name: filename || digest })}`, { cache: "no-store" });
    let hintsSaid = false;
    if (r && r.status === 300) {
      const j = await r.json().catch(() => null) as { stamps?: StampListed[]; hints?: unknown } | StampListed[] | null;
      const list = Array.isArray(j) ? j : j?.stamps ?? [];
      if (list.length) out.stamps = list;
      hintsSaid = !Array.isArray(j) && !!j?.hints;
    } else if (r?.ok) hintsSaid = /rel="?describedby"?/i.test(r.headers.get("Link") ?? "") || !!r.headers.get("X-Hints");
    if (hintsSaid || !out.stamps.length) {
      const h = await deps.fetchNode(`${objects}/hints`, { cache: "no-store" });
      if (h?.ok) {
        const j = await h.json().catch(() => null) as { described?: FileDetail["hints"] } | null;
        out.hints = j?.described ?? null;
      }
    }
  } catch { /* the stamps are said by …/dtc already */ }
  return out;
}

/** Archive ▸ Files ▸ «Nella stanza» / «Tutti i miei», for one window */
export function nodeFilesView(winId: string, scope: NodeScope, deps: NodeFilesDeps): HTMLElement {
  const kk = stateKey(winId, scope);
  const kept = boxes.get(kk);
  if (kept) { kept.deps = deps; kept.paint(); return kept.box; }
  const s = stateOf(winId, scope);
  const box = document.createElement("div");
  const entry = { box, deps, paint: (): void => {} };
  boxes.set(kk, entry);
  box.className = "node-files";
  box.dataset.nodeFiles = scope;
  box.dataset.win = winId;
  const D = (): NodeFilesDeps => entry.deps;
  const reload = async (): Promise<void> => {
    s.chosen = []; s.loading = true; paint();
    await load(winId, scope, D(), false);
    paint();
  };
  const soon = (): void => {
    if (s.debounce) clearTimeout(s.debounce);
    s.debounce = setTimeout(() => { s.debounce = null; void reload(); }, 300);
  };
  const ctx = () => ({ base: D().base() ?? "", scope, room: D().room(), site: D().site() });
  const chosenRows = (): NodeFileRow[] => { const all = rowsOf(s.pages); return s.chosen.map((d) => all.find((r) => r.digest === d)).filter((r): r is NodeFileRow => !!r); };
  const shelfInputs = (rows: NodeFileRow[]): ShelfInput[] => rows.map((r) => shelfInputOf(r, ctx())).filter((x): x is ShelfInput => !!x);

  const paint = (): void => {
    const { t } = D();
    box.textContent = "";
    box.classList.toggle("nf-touch", !!D().touch?.());
    box.classList.toggle("nf-narrow", !!D().narrow?.());
    // ── the head: the search, the filters, the order, the groups
    const head = document.createElement("div");
    head.className = "nf-head";
    const qIn = document.createElement("input");
    qIn.type = "search"; qIn.className = "nf-search"; qIn.dataset.nfSearch = "1";
    qIn.placeholder = t(scope === "room" ? "nf.searchRoomPh" : "nf.searchMePh");
    qIn.title = t("nf.searchHint");
    qIn.value = s.query.q;
    qIn.setAttribute("enterkeyhint", "search");
    qIn.oninput = () => { s.query.q = qIn.value; soon(); };
    qIn.onkeydown = (e) => { if (e.key === "Enter") { if (s.debounce) clearTimeout(s.debounce); s.debounce = null; void reload(); } };
    const sel = (key: string, values: readonly string[], cur: string, label: (v: string) => string, set: (v: string) => void, title: string): HTMLSelectElement => {
      const el = document.createElement("select");
      el.dataset.nf = key; el.title = title; el.setAttribute("aria-label", title);
      for (const v of values) { const o = document.createElement("option"); o.value = v; o.textContent = label(v); o.selected = v === cur; el.appendChild(o); }
      el.onchange = () => { set(el.value); };
      return el;
    };
    const kind = sel("kind", ["", ...NODE_FILE_KINDS], s.query.kind, (v) => (v ? t(`nf.kind.${v}`) : t("nf.kind.all")),
      (v) => { s.query.kind = v as NodeFileKind | ""; void reload(); }, t("nf.filter.kind"));
    const rows0 = rowsOf(s.pages);
    const sites = [...new Set([...sitesOf(rows0), ...(s.query.site ? [s.query.site] : [])])];
    const site = sel("site", ["", ...sites], s.query.site, (v) => v || t("nf.site.all"), (v) => { s.query.site = v; void reload(); }, t("nf.filter.site"));
    head.append(qIn, kind, site);
    if (scope === "me") {
      const rooms = Object.keys(s.pages[0]?.by_room ?? {}).sort();
      if (s.query.room && !rooms.includes(s.query.room)) rooms.push(s.query.room);
      head.appendChild(sel("room", ["", ...rooms], s.query.room, (v) => v || t("nf.room.all"), (v) => { s.query.room = v; void reload(); }, t("nf.filter.room")));
    }
    const author = document.createElement("input");
    author.type = "search"; author.className = "nf-author"; author.dataset.nf = "author";
    author.placeholder = t("nf.filter.authorPh"); author.title = t("nf.filter.author"); author.value = s.query.author;
    author.oninput = () => { s.query.author = author.value; soon(); };
    const noDesc = document.createElement("label");
    noDesc.className = "nf-check";
    const nd = document.createElement("input");
    nd.type = "checkbox"; nd.dataset.nf = "without-description"; nd.checked = s.query.withoutDescription;
    nd.onchange = () => { s.query.withoutDescription = nd.checked; void reload(); };
    noDesc.append(nd, ` ${t("nf.filter.noDescription")}`);
    const sort = sel("sort", ["", ...NODE_SORTS], s.query.sort, (v) => t(`nf.sort.${v || "default"}`), (v) => { s.query.sort = v as NodeSort | ""; void reload(); }, t("nf.sortTitle"));
    const order = document.createElement("button");
    order.type = "button"; order.className = "win-act"; order.dataset.nf = "order";
    order.textContent = s.query.order === "asc" ? "▴" : s.query.order === "desc" ? "▾" : "⇅";
    order.title = t("nf.orderTitle");
    order.onclick = () => { s.query.order = s.query.order === "asc" ? "desc" : s.query.order === "desc" ? "" : "asc"; void reload(); };
    const group = sel("group", NODE_GROUPS, s.group, (v) => t(`nf.group.${v}`), (v) => { s.group = v as NodeGroup; paint(); }, t("nf.groupTitle"));
    const again = document.createElement("button");
    again.type = "button"; again.className = "win-act"; again.textContent = "⟳"; again.title = t("nf.reload");
    again.onclick = () => void reload();
    head.append(author, noDesc, sort, order, group, again);
    box.appendChild(head);

    // ── no list: one sentence that says what to do
    const refusal = s.status === undefined ? null
      : refusalLine(scope, s.status, t, { room: D().room(), online: typeof navigator === "undefined" ? true : navigator.onLine, loggedIn: D().loggedIn() });
    if (refusal) {
      const r = document.createElement("div");
      r.className = "nf-refusal storage-empty";
      r.dataset.nfRefusal = String(s.status);
      r.textContent = refusal;
      if (s.detail) r.title = s.detail;
      box.appendChild(r);
      const x = D().extra?.(scope);
      if (x) box.appendChild(x);
      return;
    }
    const last = s.pages[s.pages.length - 1];
    if (last?.note) {
      const n = document.createElement("div");
      n.className = "nf-note"; n.dataset.nfNote = "1"; n.textContent = last.note;
      box.appendChild(n);
    }

    // ── the list, and the preview beside it
    const main = document.createElement("div");
    main.className = "nf-main";
    const list = document.createElement("div");
    list.className = "nf-list";
    list.setAttribute("role", "listbox");
    list.setAttribute("aria-multiselectable", "true");
    const rows = rowsOf(s.pages);
    const flat: NodeFileRow[] = [];
    for (const g of groupRows(rows, s.group, t)) {
      if (g.label) {
        const gh = document.createElement("div");
        gh.className = "nf-group"; gh.dataset.nfGroup = g.key; gh.textContent = `${g.label} · ${g.rows.length}`;
        list.appendChild(gh);
      }
      for (const r of g.rows) { flat.push(r); list.appendChild(rowEl(r, flat)); }
    }
    if (!rows.length && !s.loading) {
      const e = document.createElement("div");
      e.className = "storage-empty"; e.dataset.nfEmpty = "1";
      e.textContent = s.query.q.trim() ? t("nf.nothingFound", { q: s.query.q.trim() }) : t(scope === "room" ? "nf.emptyRoom" : "nf.emptyMe");
      list.appendChild(e);
    }
    main.appendChild(list);
    const pv = previewEl();
    if (pv) main.appendChild(pv);
    box.appendChild(main);

    // ── the foot: how many, «more», «Metti nello scaffale»
    const foot = document.createElement("div");
    foot.className = "nf-foot";
    const line = document.createElement("span");
    line.className = "nf-status"; line.dataset.nfStatus = "1";
    line.textContent = s.loading ? t("storage.loading") : footLine(s.pages, rows.length, t);
    foot.appendChild(line);
    if (last?.next_cursor) {
      const more = document.createElement("button");
      more.type = "button"; more.className = "insp-btn"; more.dataset.nfMore = "1"; more.textContent = t("nf.loadMore");
      more.onclick = () => { s.loading = true; paint(); void load(winId, scope, D(), true).then(paint); };
      foot.append(" ", more);
    }
    const chosen = chosenRows();
    const shelf = document.createElement("button");
    shelf.type = "button"; shelf.className = "primary"; shelf.dataset.action = "nf-to-shelf";
    shelf.textContent = chosen.length > 1 ? t("nf.toShelfN", { n: chosen.length }) : t("nf.toShelf");
    shelf.disabled = !chosen.length;
    shelf.title = chosen.length ? t("nf.toShelfHint") : t("nf.chooseFirst");
    shelf.onclick = () => {
      const n = D().toShelf(shelfInputs(chosen));
      line.textContent = t("nf.onShelf", { n });
    };
    foot.append(" ", shelf);
    box.appendChild(foot);
    const x = D().extra?.(scope);
    if (x) box.appendChild(x);
  };

  const rowEl = (r: NodeFileRow, flat: NodeFileRow[]): HTMLElement => {
    const { t } = D();
    const el = document.createElement("div");
    el.className = `nf-row${s.chosen.includes(r.digest) ? " chosen" : ""}${s.preview === r.digest ? " previewed" : ""}${r.may_open === false ? " closed" : ""}`;
    el.dataset.nfRow = r.digest;
    el.dataset.kind = String(r.kind);
    el.setAttribute("role", "option");
    el.setAttribute("aria-selected", String(s.chosen.includes(r.digest)));
    el.tabIndex = 0;
    const icon = document.createElement("span");
    icon.className = "nf-icon";
    icon.textContent = KIND_ICON[String(r.kind)] ?? "📄";
    const words = document.createElement("div");
    words.className = "nf-words";
    const title = document.createElement("div");
    title.className = "nf-title";
    title.textContent = r.title || r.filename || r.digest.slice(7, 19);
    const sub = document.createElement("div");
    sub.className = "nf-sub";
    sub.textContent = [r.filename && r.filename !== r.title ? r.filename : "", r.site ?? "", r.study && r.study !== r.site ? r.study : "",
      r.size != null ? bytes(r.size) : "", r.date ? r.date.slice(0, 10) : ""].filter(Boolean).join(" · ");
    words.append(title, sub);
    if (r.description) {
      const d = document.createElement("div");
      d.className = "nf-desc"; d.textContent = r.description;
      words.appendChild(d);
    }
    const m = matchedLine(r, t);
    if (m) { const ml = document.createElement("div"); ml.className = "nf-matched"; ml.dataset.nfMatched = (r.matched ?? []).join(","); ml.textContent = m; words.appendChild(ml); }
    const marks = document.createElement("div");
    marks.className = "nf-marks";
    for (const k of rowMarks(r, { site: D().site() }, t)) {
      const b = document.createElement("span");
      b.className = `nf-mark nf-mark-${k.key}`; b.dataset.nfMark = k.key; b.textContent = k.text;
      marks.appendChild(b);
    }
    // the touch's own way to the shelf (p.9): dragging between windows with a finger is not a given
    const add = document.createElement("button");
    add.type = "button"; add.className = "nf-row-shelf win-act"; add.dataset.nfRowShelf = r.digest;
    add.textContent = "＋"; add.title = t("nf.toShelf"); add.setAttribute("aria-label", t("nf.toShelf"));
    add.onclick = (e) => { e.stopPropagation(); const n = D().toShelf(shelfInputs([r])); add.textContent = n ? "✓" : "＋"; };
    el.append(icon, words, marks, add);
    el.onclick = (ev) => {
      if (ev.shiftKey && s.anchor) {
        const i = flat.findIndex((x) => x.digest === s.anchor), j = flat.findIndex((x) => x.digest === r.digest);
        const [a, b] = i < j ? [i, j] : [j, i];
        s.chosen = [...new Set([...s.chosen, ...flat.slice(a, b + 1).map((x) => x.digest)])];
      } else if (ev.metaKey || ev.ctrlKey) {
        s.chosen = s.chosen.includes(r.digest) ? s.chosen.filter((x) => x !== r.digest) : [...s.chosen, r.digest];
        s.anchor = r.digest;
      } else { s.chosen = [r.digest]; s.anchor = r.digest; }
      s.preview = r.digest;
      paint();
    };
    el.onkeydown = (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); el.click(); } };
    el.draggable = true;
    el.addEventListener("dragstart", (ev) => {
      const rows = s.chosen.includes(r.digest) ? chosenRows() : [r];
      const list = shelfInputs(rows);
      ev.dataTransfer?.setData(NODE_FILES_MIME, JSON.stringify(list));
      ev.dataTransfer?.setData("text/plain", list.map((x) => x.locator).join("\n"));
      if (ev.dataTransfer) ev.dataTransfer.effectAllowed = "copy";
    });
    return el;
  };

  const previewEl = (): HTMLElement | null => {
    const { t } = D();
    const r = rowsOf(s.pages).find((x) => x.digest === s.preview);
    if (!r) return null;
    const pv = document.createElement("aside");
    pv.className = "nf-preview";
    pv.dataset.nfPreview = r.digest;
    const close = document.createElement("button");
    close.type = "button"; close.className = "win-act nf-preview-close"; close.textContent = "×"; close.title = t("nf.closePreview");
    close.onclick = () => { s.preview = null; paint(); };
    pv.appendChild(close);
    // a picture, read through the node with the token (an <img src> could not carry it)
    if (r.may_open !== false && r.here !== false && String(r.kind) === "photo" && (r.size ?? 0) < 25 * 1048576) {
      const img = document.createElement("img");
      img.className = "nf-thumb"; img.alt = r.title || r.filename;
      const door = doorOf(r, scope, D().room());
      if (door) void D().fetchNode(`/rooms/${encodeURIComponent(door)}/asset/${r.digest}`).then(async (res) => {
        if (res?.ok) img.src = URL.createObjectURL(await res.blob());
        else img.remove();
      }).catch(() => img.remove());
      pv.appendChild(img);
    }
    // the words: read and corrected here (the act `description`); the stamp untouched
    const form = document.createElement("div");
    form.className = "nf-words-form";
    const tl = document.createElement("label");
    tl.textContent = t("nf.titleLabel");
    const ti = document.createElement("input");
    ti.type = "text"; ti.value = r.title; ti.dataset.nfEdit = "title";
    tl.appendChild(ti);
    const dl = document.createElement("label");
    dl.textContent = t("nf.descLabel");
    const di = document.createElement("textarea");
    di.rows = 4; di.value = r.description; di.dataset.nfEdit = "description";
    dl.appendChild(di);
    const who = document.createElement("div");
    who.className = "nf-who"; who.dataset.nfWho = "1";
    who.textContent = t("nf.wordsAsking");
    const save = document.createElement("button");
    save.type = "button"; save.className = "insp-btn"; save.dataset.action = "nf-describe"; save.textContent = t("nf.saveWords");
    const said = document.createElement("div");
    said.className = "nf-said";
    said.textContent = savedSaid.get(r.digest) ?? "";
    // who cannot write reads only: a closed row, no login; a refusal of the node at the first try
    const readOnly = (why: string): void => { ti.readOnly = true; di.readOnly = true; save.remove(); said.textContent = why; form.dataset.readonly = "1"; };
    if (r.may_open === false) readOnly(t("nf.wordsClosed"));
    else if (!D().loggedIn()) readOnly(t("nf.wordsLogIn"));
    const dirty = (): void => { save.disabled = ti.value.trim() === r.title && di.value === r.description; };
    ti.oninput = dirty; di.oninput = dirty; dirty();
    save.onclick = async () => {
      save.disabled = true; said.textContent = t("nf.saving");
      const a = await D().describe(r.digest, ti.value.trim(), di.value);
      if (a.ok) {
        r.title = ti.value.trim() || r.title; r.description = di.value;
        savedSaid.set(r.digest, t("nf.wordsSaved"));
        details.delete(`${doorOf(r, scope, D().room())}\u0000${r.digest}`);
        paint();
      } else if (a.status === 403) readOnly(t("nf.wordsRefused", { why: a.detail ?? "" }));
      else { said.textContent = t("nf.wordsFailed", { why: `${a.status} ${a.detail ?? ""}`.trim() }); save.disabled = false; }
    };
    form.append(tl, dl, who, save, said);
    pv.appendChild(form);
    // the facts
    const facts = document.createElement("dl");
    facts.className = "nf-facts";
    const fact = (k: string, v: string): void => { if (!v) return; const dt = document.createElement("dt"); dt.textContent = t(k); const dd = document.createElement("dd"); dd.textContent = v; facts.append(dt, dd); };
    fact("nf.f.file", r.filename);
    fact("nf.f.kind", `${t(`nf.kind.${r.kind}`)}${r.media_type ? ` · ${r.media_type}` : ""}${r.size != null ? ` · ${bytes(r.size)}` : ""}`);
    fact("nf.f.date", r.date ?? "");
    fact("nf.f.home", r.home ?? "");
    fact("nf.f.site", [r.site, r.study].filter(Boolean).join(" · "));
    fact("nf.f.units", (r.units ?? []).map((u) => u.name || u.id).join(", "));
    fact("nf.f.documents", (r.documents ?? []).map((u) => u.name || u.id).join(", "));
    fact("nf.f.license", r.license ?? "");
    fact("nf.f.software", [...(r.software ?? []), r.technique ?? ""].filter(Boolean).join(" · "));
    fact("nf.f.digest", r.digest);
    pv.appendChild(facts);
    for (const m of rowMarks(r, { site: D().site() }, t)) {
      const b = document.createElement("div");
      b.className = `nf-mark nf-mark-${m.key}`; b.dataset.nfMark = m.key; b.textContent = m.text;
      pv.appendChild(b);
    }
    const stampsBox = document.createElement("div");
    stampsBox.className = "nf-stamps"; stampsBox.dataset.nfStamps = "1";
    stampsBox.textContent = r.stamps ? t("nf.stampsAsking") : t("nf.noStamp");
    pv.appendChild(stampsBox);
    const add = document.createElement("button");
    add.type = "button"; add.className = "primary"; add.dataset.action = "nf-preview-shelf"; add.textContent = t("nf.toShelf");
    add.onclick = () => { const n = D().toShelf(shelfInputs([r])); said.textContent = t("nf.onShelf", { n }); };
    pv.appendChild(add);
    // ask the node what it says of the words and the stamps (once per session per file)
    const door = doorOf(r, scope, D().room());
    if (door && r.may_open !== false) {
      const key = `${door}\u0000${r.digest}`;
      let p = details.get(key);
      if (!p) { p = askDetail(D(), door, r.digest, r.filename); details.set(key, p); }
      void p.then((d) => {
        if (!pv.isConnected) return;
        who.textContent = d.words ? t("nf.wordsBy", { by: d.words.by || "?", at: d.words.at ? d.words.at.slice(0, 16).replace("T", " ") : "?" })
          + (d.words.via === "hints" ? ` · ${t("nf.wordsViaHints")}` : "") : t("nf.wordsNobody");
        stampsBox.textContent = "";
        for (const l of stampLines(d.stamps, d.agree, d.disagreements, t)) {
          const p2 = document.createElement("div"); p2.textContent = l; if (l.startsWith("⚠")) p2.className = "nf-disagree";
          stampsBox.appendChild(p2);
        }
        if (d.hints && (d.hints.label || d.hints.description !== undefined)) {
          const h = document.createElement("div");
          h.className = "nf-hints"; h.dataset.nfHints = "1";
          h.textContent = t("nf.hintsSay", { label: d.hints.label ?? "", by: d.hints.by ?? "?", when: String(d.hints.when ?? "").slice(0, 10) });
          stampsBox.appendChild(h);
        }
      });
    } else who.textContent = "";
    return pv;
  };

  entry.paint = paint;
  if (!s.pages.length && s.status === undefined) void reload();
  else paint();
  return box;
}

/** what the last save of a file's words said, kept across the repaint it causes */
const savedSaid = new Map<string, string>();
const KIND_ICON: Record<string, string> = { model: "🧊", photo: "🖼", document: "📄", data: "📊", other: "📦" };
export function bytes(n: number): string {
  if (!n) return "0 B";
  const u = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toFixed(i ? 1 : 0)} ${u[i]}`;
}

/** forget what a window's views hold (a node changed, a room left) */
export function forgetNodeFiles(): void {
  for (const s of states.values()) { s.pages = []; s.status = undefined; s.chosen = []; s.preview = null; }
  details.clear();
}
