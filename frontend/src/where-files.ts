/**
 * MICRO-LF3 · «DOVE SONO I FILE» — the window of Archive, decided without the DOM.
 *
 * The policy is E.D.'s of 26 Dec 2026 (brain: *Dove vivono i file di uno studio*):
 * the same bytes are worth the same wherever they are — no «original», no «copy»:
 * a PLACE has a role (work place, other place, archive, reference) and a file is
 * SAFE when it is in at least two places, one of them off the computer. OneDrive
 * counts off the computer and is said «synchronised». Versions that can be made
 * again from their master do not raise the alarm. The first thing the window says
 * is how many files are in one place only.
 *
 * The rules are s3Dgraphy's (`places.count.file_places`, `places.relink.propose`,
 * MICRO-LF1) asked through the bridge (`POST /places/where`, tools/em_places.py).
 * This module only SHAPES their answer, in the order of the window:
 *
 *   1. the line that answers (`headline`);
 *   2. the places, one card each (`placeCards`);
 *   3. the groups that ask for something, each with ONE action (`groups`) — the
 *      empty ones are not returned;
 *   4. the three gestures at the bottom (the DOM's).
 *
 * On the web with no bridge the page cannot ask s3Dgraphy: `pageAnswer` reads
 * the addresses only and NEVER says «missing» of a file on the computer — it is
 * «on the computer, not reachable from this page» (point 4 of the MICRO), or
 * present when the linked project folder holds it (`project-folder.ts`).
 *
 * Pure: `scripts/check-where-files.mjs`.
 */

/** a place of one file, as `file_places` answers it (trimmed by the bridge) */
export interface FilePlace {
  id: string; kind: string; role?: string; where?: string; how?: string;
  verified_at?: string | null; off_computer?: boolean; counts?: boolean;
  synced?: boolean; path?: string; note?: string; mount?: string;
}
export interface PlacedFile {
  key: string; sha256: string; size: number | null; class: string;
  resources: string[]; names: string[]; count: number; off_computer: number;
  safe: boolean; remakeable: boolean; synced_only?: boolean; certainty?: string;
  note?: string; places: FilePlace[]; references: number;
}
/** a place of the study (`roles.study_places`) */
export interface StudyPlace {
  id: string; kind: string; where?: string; role: string; declared?: boolean;
  reason?: string; resources?: number; synced?: boolean;
}
export interface RelinkProposal {
  kind: "changed" | "moved" | "renamed" | "rebase" | "path_only" | string;
  id: string; name?: string; locator?: string; to_path?: string; to_locator?: string;
  how?: string; sure?: boolean; note?: string; sha256_was?: string; sha256_now?: string;
}
export interface WhereAnswer {
  ok?: boolean;
  summary: Record<string, unknown>;
  files: PlacedFile[];
  places: { work?: string; declared?: boolean; reason?: string; places?: StudyPlace[] };
  checked_at?: string | null;
  check?: string;
  /** how the node was asked: `held` (one question), `head` (file by file), `down`, `none` */
  node?: string;
  unreachable?: string[];
  relink?: { summary: Record<string, unknown>; proposals: RelinkProposal[]; em_dir?: string };
  /** the page answered alone (web, no bridge) */
  page?: boolean;
  /** MICRO-PT136 · the files the room cites whose bytes are still at another
   *  node (the node's 404 `state: in_transit`), by digest (lowercase hex) */
  transit?: Record<string, Transit>;
}
/** where the bytes of a file on its way are now (stratigraph-server dev181):
 *  `room` may be null, `since` empty */
export interface Transit { node: string; room?: string | null; since?: string }

// ── 1 · the line ────────────────────────────────────────────────────────────

export interface Headline {
  /** files kept (not remakeable) */
  kept: number;
  /** kept, in one place only */
  single: number;
  /** kept, in two places or more */
  multi: number;
  /** kept, safe (two places, one off the computer) */
  safe: number;
  /** kept, in no place we answer for, and no reference either */
  missing: number;
  /** kept, only a reference (a web page, someone else's share): not ours */
  referenceOnly: number;
  /** versions that can be made again, not counted */
  remakeable: number;
  /** of the safe ones, only through a synchronised cloud */
  syncedOnly: number;
  /** on this computer only, from the page (web): not reachable, never «missing» */
  unreachable: number;
  /** MICRO-PT136 · kept, in no place yet and ON ITS WAY from another node: never
   *  «missing», never «safe» */
  transit: number;
  /** …the nodes they come from */
  transitFrom: string[];
  /** green: every file we answer for is safe */
  green: boolean;
  checkedAt: string | null;
  /** which ids «show those files» lists */
  singleIds: string[];
}

const kept = (f: PlacedFile) => !f.remakeable;
const isUnreachable = (f: PlacedFile) => f.places.some((p) => p.kind === "page_unreachable");
/** MICRO-PT136 · a file the room cites whose bytes are on their way (and in no place counted here) */
export function transitOf(a: WhereAnswer | null, f: PlacedFile): Transit | null {
  const hex = f.sha256.replace(/^sha256:/i, "").toLowerCase();
  return (hex && a?.transit?.[hex]) || null;
}
const onWay = (a: WhereAnswer, f: PlacedFile) => f.count === 0 && !!transitOf(a, f);

/** the line's counts and its colour: green only when `lineOf` says `safe` */
export function headline(a: WhereAnswer): Headline {
  return lineOf(a).hl;
}

function headCounts(a: WhereAnswer): Headline {
  const k = a.files.filter(kept);
  const single = k.filter((f) => f.count === 1);
  const transit = k.filter((f) => onWay(a, f));
  const missing = k.filter((f) => f.count === 0 && !f.references && !isUnreachable(f) && !onWay(a, f));
  const refOnly = k.filter((f) => f.count === 0 && f.references > 0 && !onWay(a, f));
  const unreach = k.filter((f) => f.count === 0 && isUnreachable(f));
  const safe = k.filter((f) => f.safe);
  return {
    kept: k.length, single: single.length, multi: k.filter((f) => f.count >= 2).length,
    safe: safe.length, missing: missing.length, referenceOnly: refOnly.length,
    remakeable: a.files.length - k.length, syncedOnly: safe.filter((f) => f.synced_only).length,
    unreachable: unreach.length,
    transit: transit.length,
    transitFrom: [...new Set(transit.map((f) => transitOf(a, f)!.node).filter(Boolean))].sort(),
    // MICRO-PT134 · green only when it is TRUE: the line's state says so (no file,
    // references only, nobody checked, a place that does not answer: not green)
    green: false,
    checkedAt: a.checked_at ?? null,
    singleIds: single.map((f) => f.key),
  };
}

// ── 1b · what the line may say (MICRO-PT134 «al sicuro solo se verificato») ─

/**
 * Every state the line can be in, in the order they are decided. Only `safe` is
 * green; nothing that nobody checked is said in green, and zero files are not
 * safe files. The table (state → words → colour) is in the PT134 report; the
 * pure walk through all of them is `scripts/check-where-files.mjs`.
 */
export const LINE_STATES = [
  "not_asked",        // no answer yet: we have not looked
  "no_files",         // the study cites no file
  "references_only",  // only web pages / someone else's shares: no file of ours
  "remakeable_only",  // only versions that can be made again from their master
  "at_risk",          // a file in one place only, or in none
  "in_transit",       // MICRO-PT136 · files on their way from another node: not here yet, not lost
  "not_off",          // in two places or more, but none off this computer
  "unreachable",      // the web: on the computer, the page cannot reach them
  "silent",           // the places counted include one that does not answer now
  "declared",         // safe as the study SAYS it, nobody checked (or a place only declared)
  "no_print",         // checked, but some files have no fingerprint: known by their path only
  "safe",             // checked: every file we answer for in two places, one off this computer
] as const;
export type LineState = (typeof LINE_STATES)[number];
export type LineTone = "ok" | "warn" | "neutral";
export const LINE_TONE: Record<LineState, LineTone> = {
  not_asked: "neutral", no_files: "neutral", references_only: "neutral", remakeable_only: "neutral",
  at_risk: "warn", in_transit: "neutral", not_off: "warn", unreachable: "neutral", silent: "neutral", declared: "neutral",
  no_print: "neutral", safe: "ok",
};
/** the one gesture the line offers in that state */
export const LINE_ACTION: Record<LineState, "verify" | "bring" | "show" | null> = {
  not_asked: "verify", no_files: "bring", references_only: "bring", remakeable_only: null,
  at_risk: "show", in_transit: null, not_off: null, unreachable: null, silent: "verify", declared: "verify",
  no_print: null, safe: null,
};
export interface Line {
  state: LineState;
  tone: LineTone;
  action: "verify" | "bring" | "show" | null;
  /** the number the main words speak of (files, places) */
  n: number;
  /** checked in this session (the answer's own check), or by dated checks only */
  checked: "session" | "dated" | null;
  /** the oldest dated check, when `checked` is `dated` */
  datedAt: string | null;
  hl: Headline;
}

/** a counted place said by the study and never checked */
const onlyDeclared = (p: FilePlace) => p.how === "declared" && !p.verified_at;

export function lineOf(a: WhereAnswer | null): Line {
  const empty: Headline = { kept: 0, single: 0, multi: 0, safe: 0, missing: 0, referenceOnly: 0, remakeable: 0,
    syncedOnly: 0, unreachable: 0, transit: 0, transitFrom: [], green: false, checkedAt: null, singleIds: [] };
  const mk = (state: LineState, n: number, hl: Headline, extra: Partial<Line> = {}): Line => ({
    state, tone: LINE_TONE[state], action: LINE_ACTION[state], n, checked: null, datedAt: null, hl, ...extra });
  if (!a) return mk("not_asked", 0, empty);
  const hl = headCounts(a);
  if (!a.files.length) return mk("no_files", 0, hl);
  if (hl.kept === 0) return mk("remakeable_only", hl.remakeable, hl);
  if (hl.referenceOnly === hl.kept) return mk("references_only", hl.referenceOnly, hl);
  if (hl.single || hl.missing) return mk("at_risk", hl.single + hl.missing, hl);
  // MICRO-PT136 · on their way: said apart, never as lost and never as safe
  if (hl.transit) return mk("in_transit", hl.transit, hl);
  // what remains: every kept file has 2+ places, or is unreachable from the page, or a reference
  const ours = a.files.filter((f) => kept(f) && f.count > 0);
  const notOff = ours.filter((f) => !f.safe);
  if (notOff.length) return mk("not_off", notOff.length, hl);
  if (hl.unreachable) return mk("unreachable", hl.unreachable, hl);
  // all safe AS COUNTED: now, is it true?
  const unreach = new Set(a.unreachable ?? []);
  const silent = new Set<string>();
  for (const f of ours) for (const p of f.places) {
    if (!p.counts) continue;
    if (unreach.has(p.id) || (p.kind === "room" && a.node === "down")) silent.add(p.id);
  }
  if (silent.size) return mk("silent", silent.size, hl);
  const session = a.check !== undefined && a.check !== "declared" && !!a.checked_at;
  const counted = ours.flatMap((f) => f.places.filter((p) => p.counts));
  const declaredOnly = counted.filter(onlyDeclared);
  const dated = counted.every((p) => !!p.verified_at);
  if (declaredOnly.length || (!session && !dated)) return mk("declared", hl.kept - hl.referenceOnly, hl);
  const checked = session ? "session" : "dated";
  const datedAt = session ? null
    : counted.map((p) => String(p.verified_at)).sort()[0] ?? null;
  const noPrint = ours.filter((f) => !f.sha256);
  if (noPrint.length) return mk("no_print", noPrint.length, hl, { checked, datedAt });
  return mk("safe", hl.kept - hl.referenceOnly, { ...hl, green: true }, { checked, datedAt });
}

// ── 2 · the places ──────────────────────────────────────────────────────────

export type PlaceRole = "work" | "other" | "archive" | "reference";
export interface PlaceCard {
  id: string;
  /** `folder` | `room` | `cloud` | `disk` | `computer` | `archive` | `bucket` | `page` */
  kind: string;
  /** what it is called: a path's last folder, a node · room, «OneDrive» */
  name: string;
  /** the whole of it, for the tooltip */
  where: string;
  role: PlaceRole;
  /** the role said by the study (true) or deduced (false) */
  declared: boolean;
  /** files that are here (counted), of `of` */
  files: number;
  of: number;
  synced: boolean;
  unreachable: boolean;
}

const lastDir = (p: string): string => p.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || p;
const asRole = (r: string | undefined): PlaceRole =>
  r === "work" || r === "other" || r === "archive" || r === "reference" ? r : "other";

/** the cards, the work place first, then the other places, then the archives.
 *  References are not cards (we do not answer for them). */
export function placeCards(a: WhereAnswer): PlaceCard[] {
  const of = a.files.filter(kept).length;
  const unreach = new Set(a.unreachable ?? []);
  const counted = (pred: (p: FilePlace) => boolean) =>
    a.files.filter((f) => kept(f) && f.places.some((p) => p.counts && pred(p))).length;
  const cards = new Map<string, PlaceCard>();
  for (const sp of a.places.places ?? []) {
    if (sp.kind === "web" || sp.kind === "share" || sp.role === "reference") continue;
    let files = 0; let name = sp.where ?? sp.id; let kind = sp.kind;
    if (sp.kind === "folder") {
      // the study's folder: its files are on a volume of this computer, inside it
      files = counted((p) => p.kind === "volume" && !p.off_computer && (p.role === "work" || p.role === "other")
        && (!sp.where || !p.path || p.path.startsWith(sp.where)));
      name = lastDir(sp.where ?? "");
    } else if (sp.kind === "room") {
      files = counted((p) => p.id === sp.id);
      name = (sp.where ?? sp.id).replace(/^room:/, "").replace("|", " · ");
    } else if (sp.kind === "cloud") {
      files = counted((p) => p.id === sp.id || p.kind === "cloud");
      name = cloudName(sp.where ?? sp.id);
    } else {
      files = counted((p) => p.id === sp.id);
    }
    cards.set(sp.id, {
      id: sp.id, kind, name, where: sp.where ?? "", role: asRole(sp.role), declared: !!sp.declared,
      files, of, synced: !!sp.synced || sp.kind === "cloud",
      unreachable: unreach.has(sp.id) || (sp.kind === "room" && a.node === "down"),
    });
  }
  // the places the files name that the study does not list: a cloud the folder
  // syncs with, an external disk, this computer outside the folder
  for (const f of a.files) {
    if (!kept(f)) continue;
    for (const p of f.places) {
      if (!p.counts || cards.has(p.id)) continue;
      if (p.kind === "volume" && !p.off_computer && [...cards.values()].some((c) => c.kind === "folder")
          && (p.role === "work")) continue;          // inside the folder: the folder's card
      if (p.kind === "page_unreachable") continue;
      const kind = p.kind === "volume" ? (p.off_computer ? "disk" : "computer") : p.kind;
      cards.set(p.id, {
        id: p.id, kind, name: p.kind === "cloud" ? cloudName(p.where ?? p.id) : (p.where || p.id),
        where: p.mount || p.where || "", role: asRole(p.role), declared: false,
        files: counted((q) => q.id === p.id), of, synced: !!p.synced, unreachable: false,
      });
    }
  }
  const order: Record<PlaceRole, number> = { work: 0, other: 1, archive: 2, reference: 3 };
  return [...cards.values()].sort((x, y) => order[x.role] - order[y.role] || y.files - x.files || x.name.localeCompare(y.name));
}

function cloudName(w: string): string {
  const s = w.replace(/^cloud:/, "").toLowerCase();
  return ({ onedrive: "OneDrive", icloud: "iCloud", dropbox: "Dropbox", gdrive: "Google Drive", box: "Box" } as Record<string, string>)[s] ?? w;
}

// ── 3 · the groups ──────────────────────────────────────────────────────────

/** the five groups of the MICRO, in its order, each with its ONE action */
export const GROUPS = ["local_only", "room_only", "relink", "differs", "in_transit", "missing"] as const;
export type GroupKey = (typeof GROUPS)[number];
export const GROUP_ACTION: Record<GroupKey, string> = {
  local_only: "bring_to_room",   // «Porta nella stanza»
  room_only: "keep_here",        // «Tieni anche qui»
  relink: "review_relink",       // «Rivedi e ricollega»
  differs: "compare",            // «Confronta»
  in_transit: "none",            // MICRO-PT136 · nothing to press: they come with the next full delivery
  missing: "search",             // «Cerca»
};
export interface Group {
  key: GroupKey;
  action: string;
  n: number;
  /** the files (their `key`) or, for relink, the proposals' resource ids */
  keys: string[];
  /** resource ids the action works on */
  resources: string[];
  /** local_only: how many cannot be made again */
  notRemakeable?: number;
}

const onlyComputer = (f: PlacedFile) => f.count >= 1 && f.off_computer === 0;
const onlyRoom = (f: PlacedFile) => {
  const c = f.places.filter((p) => p.counts);
  return c.length === 1 && c[0].kind === "room";
};
const differsHere = (f: PlacedFile) => f.places.some((p) => p.counts === false && p.kind !== "page_unreachable");

/** the groups that ask for something; the empty ones are not returned */
export function groups(a: WhereAnswer): Group[] {
  const out: Group[] = [];
  const push = (key: GroupKey, files: PlacedFile[], extra: Partial<Group> = {}) => {
    if (!files.length && !extra.n) return;
    out.push({ key, action: GROUP_ACTION[key], n: extra.n ?? files.length, keys: files.map((f) => f.key),
               resources: [...new Set(files.flatMap((f) => f.resources))], ...extra });
  };
  // versions that can be made again do not raise the alarm: the group is drawn
  // when one file at least cannot be (and then says how many of them)
  const local = a.files.filter(onlyComputer);
  if (local.some(kept)) push("local_only", local, { notRemakeable: local.filter(kept).length });
  push("room_only", a.files.filter(onlyRoom));
  const props = a.relink?.proposals ?? [];
  const found = props.filter((p) => p.kind === "moved" || p.kind === "renamed" || p.kind === "rebase");
  if (found.length) out.push({ key: "relink", action: GROUP_ACTION.relink, n: found.length,
    keys: found.map((p) => p.id), resources: [...new Set(found.map((p) => p.id))] });
  // different between the places: a place holding other bytes, or a file whose
  // bytes are not the ones its stamp recorded (never overwritten: a new version)
  const changedIds = new Set(props.filter((p) => p.kind === "changed").map((p) => p.id));
  const diff = a.files.filter((f) => differsHere(f) || f.resources.some((r) => changedIds.has(r)));
  push("differs", diff);
  push("in_transit", a.files.filter((f) => kept(f) && onWay(a, f)));
  push("missing", a.files.filter((f) => kept(f) && f.count === 0 && !f.references && !isUnreachable(f) && !onWay(a, f)));
  return out;
}

/** the files of a group, or of the headline's «show those files» */
export function filesOf(a: WhereAnswer, keys: readonly string[]): PlacedFile[] {
  const want = new Set(keys);
  return a.files.filter((f) => want.has(f.key) || f.resources.some((r) => want.has(r)));
}

// ── what a file's row says ──────────────────────────────────────────────────

/** one word per place of a file, for its row: `work` / `other` / `synced` / … */
export function placeWords(f: PlacedFile): Array<{ id: string; word: string; counts: boolean }> {
  return f.places.map((p) => ({
    id: p.id, counts: !!p.counts,
    word: p.kind === "page_unreachable" ? "page_unreachable"
      : p.kind === "cloud" ? "synced"
      : p.kind === "room" ? "room"
      : p.kind === "volume" ? (p.off_computer ? "disk" : "computer") : p.kind,
  }));
}

// ── the web, with no bridge: the page reads the addresses only ──────────────

export interface PageNode { id: string; node_type?: string; name?: unknown; data?: unknown }

const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
/** `{node, room, sha}` of a room-store address (`…/v1/rooms/<room>/asset/sha256:<hex>`) */
export function storeAddressOf(loc: string): { node: string; room: string; sha: string } | null {
  const m = /^(https?:\/\/.+?)\/v1\/rooms\/([^/]+)\/asset\/sha256:([0-9a-f]{64})/i.exec(loc.trim());
  return m ? { node: m[1].replace(/\/+$/, ""), room: decodeURIComponent(m[2]), sha: m[3].toLowerCase() } : null;
}
export function isLocalLocator(loc: string): boolean {
  const s = loc.trim();
  if (!s) return false;
  if (/^(file|blend|onedrive|smb):\/\//i.test(s)) return true;
  return !SCHEME.test(s) && !/^sha256:/i.test(s);
}
/** a path relative to the em.json, as the linked folder answers it */
export type FolderLookup = (locator: string) => boolean | null;

/**
 * The page's own answer when no bridge is there (the web): for each resource,
 * its addresses only. A room-store address is a place of the room (declared);
 * a local path is «in the linked folder» when `inFolder` says so, else «on the
 * computer, not reachable from this page» — NEVER missing; a web address is a
 * reference. Not a second resolver: it decides nothing about where the bytes
 * are beyond what the page can see.
 */
export function pageAnswer(nodes: readonly PageNode[], opts: {
  inFolder?: FolderLookup | null; folderName?: string;
  /** the desktop, before its service answers: a local path is a place of this
   *  computer as the study DECLARES it (the line says «not checked yet») */
  onComputer?: boolean;
} = {}): WhereAnswer {
  const files: PlacedFile[] = [];
  const byKey = new Map<string, PlacedFile>();
  const studyPlaces = new Map<string, StudyPlace>();
  for (const n of nodes) {
    if (n.node_type !== "resource" && n.node_type !== "resource_file") continue;
    const d = (n.data && typeof n.data === "object" ? n.data : {}) as Record<string, unknown>;
    if (d.removed) continue;
    const locs = [d.url, d.path, ...((Array.isArray(d.addresses) ? d.addresses : []) as Array<Record<string, unknown>>).map((x) => x?.locator)]
      .filter((x): x is string => typeof x === "string" && !!x.trim());
    const sha = typeof d.checksum === "string" ? d.checksum.replace(/^sha256:/i, "").toLowerCase() : "";
    if (!locs.length && !sha) continue;
    const key = sha ? `sha256:${sha}` : `id:${n.id}`;
    let f = byKey.get(key);
    if (!f) {
      f = { key, sha256: sha ? `sha256:${sha}` : "", size: typeof d.size_bytes === "number" ? d.size_bytes : null,
            class: d.tier === "distribution" ? "remakeable" : "file", resources: [], names: [], count: 0,
            off_computer: 0, safe: false, remakeable: d.tier === "distribution", places: [], references: 0 };
      byKey.set(key, f);
      files.push(f);
    }
    f.resources.push(n.id);
    if (typeof n.name === "string" && n.name && !f.names.includes(n.name)) f.names.push(n.name);
    for (const loc of new Set(locs)) {
      const st = storeAddressOf(loc);
      if (st) {
        const id = `room:${st.node}|${st.room}`;
        if (!f.places.some((p) => p.id === id))
          f.places.push({ id, kind: "room", role: "other", where: `${st.node} · ${st.room}`, how: "declared", off_computer: true, counts: true });
        if (!studyPlaces.has(id)) studyPlaces.set(id, { id, kind: "room", where: `${st.node} · ${st.room}`, role: "other" });
        continue;
      }
      if (isLocalLocator(loc)) {
        const here = opts.inFolder ? opts.inFolder(loc) : null;
        if (opts.onComputer && !opts.inFolder) {
          if (!f.places.some((p) => p.id === "folder"))
            f.places.push({ id: "folder", kind: "volume", role: "work", where: "", how: "declared", off_computer: false, counts: true });
          if (!studyPlaces.has("folder")) studyPlaces.set("folder", { id: "folder", kind: "folder", where: opts.folderName ?? "", role: "work" });
        } else if (here) {
          if (!f.places.some((p) => p.id === "folder"))
            f.places.push({ id: "folder", kind: "volume", role: "work", where: opts.folderName ?? "", how: "present", off_computer: false, counts: true });
          if (!studyPlaces.has("folder")) studyPlaces.set("folder", { id: "folder", kind: "folder", where: opts.folderName ?? "", role: "work" });
        } else if (!f.places.some((p) => p.kind === "page_unreachable")) {
          f.places.push({ id: "page", kind: "page_unreachable", how: "declared", off_computer: false, counts: false, where: loc });
        }
        continue;
      }
      if (/^https?:\/\//i.test(loc)) f.references += 1;
    }
  }
  for (const f of files) {
    const c = f.places.filter((p) => p.counts);
    f.count = c.length;
    f.off_computer = c.filter((p) => p.off_computer).length;
    f.safe = f.count >= 2 && f.off_computer >= 1;
    f.certainty = c.every((p) => p.how !== "declared") ? "verified" : "declared";
  }
  // a room the study is in: the work place is the room when most files are there
  const places = [...studyPlaces.values()];
  return { summary: {}, files, places: { places, work: places.find((p) => p.role === "work")?.id ?? "" },
           // with a folder linked the page has LOOKED (by name, in the folder): checked now
           checked_at: opts.inFolder ? new Date().toISOString() : null, check: opts.inFolder ? "folder" : "declared",
           node: "none", page: true };
}

// ── the old doors → the new place (MICRO-LF3 p.2) ─────────────────────────────

/** where each old door of the same work lands in the window: the group it opens on */
export const DOORS: ReadonlyArray<{ door: string; group: GroupKey | "all" | "footer" }> = [
  { door: "graph_files", group: "all" },          // Archive ▸ «File del grafo»
  { door: "upload_cited", group: "local_only" },  // File ▸ Room ▸ «Carica i file citati…»
  { door: "find_missing", group: "missing" },     // File ▸ External data ▸ «Trova i file mancanti…»
  { door: "collect_outside", group: "local_only" },// File ▸ External data ▸ «Raccogli i file che stanno fuori…»
  { door: "free_local", group: "all" },           // «Libera la copia su disco…»: the files in two places; the tool is in «All the files»
];
export function doorGroup(door: string): GroupKey | "all" | "footer" {
  return DOORS.find((d) => d.door === door)?.group ?? "all";
}
