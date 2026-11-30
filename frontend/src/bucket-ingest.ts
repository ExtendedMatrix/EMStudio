/**
 * MICRO-BK5 · INGESTION OF THE BUCKET — every file the open em.json cites,
 * up to the node through the bucket's door, in the background, resumable,
 * each one with its DTC.
 *
 * E.D., 28 Nov 2026: EMStudio already puts the em.json it holds on a node
 * (a room); the files that em.json cites must be able to follow it through the
 * door of BK2–BK4 (`POST …/objects`, the stamp bound with `POST …/objects/{sha}/stamp`).
 *
 * This module is the part with no DOM and no network of its own:
 *
 *  · A · the INVENTORY (`inventoryOf`): each cited file with its size, digest,
 *    the versions of its family, its state on the node (already there by
 *    digest → reused, by whom and with which home if the node says it), its
 *    stamp;
 *  · B · the STAMP GATE (`gateOf`, `prefillRecord`): no file goes without its
 *    DTC — the files with no stamp of their own are listed, and the ONE record
 *    that speaks for them is pre-filled from what the em.json already knows,
 *    then confirmed by the person;
 *  · C · SPEED AND PLAN (`planOf`, `sayDuration`, `isLocalNode`): the time of
 *    each choice at the measured bandwidth, what to send first;
 *  · D · the QUEUE (`QueueState`, `runQueue`): persistent (a `Storage`, so it
 *    outlives closing and reopening the app), pausable per file and as a whole,
 *    a file over the door's single piece sent in pieces through the resumable
 *    door (`POST …/uploads`, `PATCH` at an offset, `HEAD` after a cut), and then
 *    its record ALONE (`POST …/objects` as JSON naming the digest); network
 *    errors retried with a growing wait, then STOPPED and said;
 *  · E · what the em.json writes at the end (`storeBackedData`): the store's
 *    address (room + digest) as the resource's `url`, the old path kept as a
 *    second address — the TS twin of s3Dgraphy's `make_store_backed`.
 *
 * Every effect goes through `QueueIO`, so `scripts/check-bucket-ingest.mjs`
 * runs the queue against a fake node and cuts it where it likes.
 */

import { bucketRequest, DEFAULT_SOURCE_KIND, type BucketDtc } from "./bucket-dtc";

// ── A · the inventory ───────────────────────────────────────────────────────

/** What the page knows of one cited file before asking anything: the resolver's
 *  answer (`FileState`) joined with the Storage row (`StorageRow`) and the
 *  resource node's own data. */
export interface CitedFile {
  /** the resource (or resource_file) id */
  id: string;
  name: string;
  /** the resolver's state: `found`, `stored`, `missing`, `in_cloud`, `external`… */
  state: string;
  /** a path on this computer, when the resolver found one */
  path: string;
  /** master | version | file | link (s3Dgraphy `storage_rows`) */
  kind: string;
  /** the asset this file is a version of, and its level */
  assetId: string;
  asset: string;
  level: string;
  use: string[];
  mediaType: string;
  /** what the em.json says (may be stale: the disk decides) */
  graphSize: number | null;
  graphDigest: string;
  /** another address of the same bytes already outside this computer (an
   *  http/s3/store URL): the file is not unique here */
  elsewhere: boolean;
}

/** The node's word about one digest. */
export interface NodeWord {
  /** `present` = this room's store has it; `elsewhere` = the node has it, at
   *  home in another room; `absent`; `unknown` = not asked or not answered */
  state: "present" | "elsewhere" | "absent" | "unknown";
  author?: string;
  home?: string;
  /** the object's story (`GET …/objects/{sha}/dtc`): a stamp bound to it */
  stampRef?: string | null;
  /** the register has a record of the object in some room */
  described?: boolean;
}

export type StampWord = "own" | "bound" | "none";

export interface InventoryItem extends CitedFile {
  sha256: string;
  size: number;
  /** the em.json's digest is not the disk's: the file changed since */
  changed: boolean;
  node: NodeWord;
  stamp: StampWord;
  /** how many files the same asset has (master + versions) */
  family: number;
  /** the family's levels, as said by the rows */
  levels: string[];
  /** other resources citing the same bytes (dedup by digest) */
  alsoCitedBy: string[];
  /** 0 = master not yet anywhere else · 1 = other unique data · 2 = a version
   *  (rebuildable from its master) */
  priority: 0 | 1 | 2;
}

/** Can this cited file be read from here? A path, and a state that says the
 *  bytes are on this computer. */
export function readableHere(f: Pick<CitedFile, "path" | "state">): boolean {
  if (!f.path) return false;
  return !/^(missing|empty_copy|in_cloud|external|unknown|blend)$/.test(f.state);
}

/** `sha256:<hex>`, whatever the spelling. */
export function digestKey(value: string | null | undefined): string {
  const s = String(value ?? "").trim().toLowerCase();
  if (!s) return "";
  const hex = s.startsWith("sha256:") ? s.slice(7) : s;
  return /^[0-9a-f]{64}$/.test(hex) ? `sha256:${hex}` : "";
}

export function priorityOf(f: Pick<CitedFile, "kind" | "elsewhere">): 0 | 1 | 2 {
  if (f.kind === "version") return 2;
  if (f.kind === "master" && !f.elsewhere) return 0;
  return f.elsewhere ? 2 : 1;
}

/**
 * The inventory, from the cited files and what was measured about them: the
 * digest and size the bridge read (`measured`), the node's word per digest,
 * the stamp per digest. One row per DIGEST: the same bytes cited by two
 * resources go up once, and both resources cite the object at the end.
 */
export function inventoryOf(
  files: readonly CitedFile[],
  measured: ReadonlyMap<string, { sha256: string; size: number }>,
  nodeWords: ReadonlyMap<string, NodeWord> = new Map(),
  stamps: ReadonlyMap<string, StampWord> = new Map(),
): { items: InventoryItem[]; notHere: CitedFile[] } {
  const families = new Map<string, CitedFile[]>();
  for (const f of files) {
    if (!f.assetId) continue;
    const list = families.get(f.assetId) ?? [];
    list.push(f);
    families.set(f.assetId, list);
  }
  const byDigest = new Map<string, InventoryItem>();
  const notHere: CitedFile[] = [];
  for (const f of files) {
    const m = measured.get(f.id);
    if (!readableHere(f) || !m || !digestKey(m.sha256)) { notHere.push(f); continue; }
    const sha = digestKey(m.sha256);
    const seen = byDigest.get(sha);
    if (seen) {
      seen.alsoCitedBy.push(f.id);
      // the strongest reading wins: a master cited twice is still a master
      if (priorityOf(f) < seen.priority) { seen.priority = priorityOf(f); seen.kind = f.kind; }
      continue;
    }
    const fam = f.assetId ? families.get(f.assetId) ?? [f] : [f];
    const node = nodeWords.get(sha) ?? { state: "unknown" };
    const stamp: StampWord = stamps.get(sha) ?? (node.stampRef ? "bound" : "none");
    byDigest.set(sha, {
      ...f, sha256: sha, size: m.size,
      changed: !!digestKey(f.graphDigest) && digestKey(f.graphDigest) !== sha,
      node, stamp, family: fam.length,
      levels: [...new Set(fam.map((x) => x.level || x.kind).filter(Boolean))],
      alsoCitedBy: [], priority: priorityOf(f),
    });
  }
  const items = [...byDigest.values()].sort((a, b) =>
    a.priority - b.priority || b.size - a.size || a.name.localeCompare(b.name));
  return { items, notHere };
}

/** The node's word from a `HEAD …/asset/sha256:<hex>`: its status and the two
 *  headers the node exposes (`X-EM-Author`, `X-EM-Home-Room`). */
export function nodeWordFromHead(status: number, room: string,
                                 header: (name: string) => string | null): NodeWord {
  if (status === 404) return { state: "absent" };
  if (status !== 200) return { state: "unknown" };
  const home = header("X-EM-Home-Room") ?? undefined;
  const author = header("X-EM-Author") ?? undefined;
  return { state: home && home !== room ? "elsewhere" : "present", home, author };
}

/** What needs sending: absent bytes go whole; present bytes without a bound
 *  stamp still need their record and stamp (the debt of an older upload, e.g.
 *  a room import before MICRO-BK5); present with a stamp: reused, nothing. */
export function needOf(it: Pick<InventoryItem, "node" | "stamp">): "bytes" | "record" | "nothing" {
  if (it.node.state === "present" || it.node.state === "elsewhere") {
    return it.stamp === "bound" ? "nothing" : "record";
  }
  return "bytes";
}

// ── B · the stamp gate ──────────────────────────────────────────────────────

export interface GateView {
  /** files that will carry their own stamp (a `.stamp.json` accepted by digest) */
  own: InventoryItem[];
  /** files whose node copy already has a bound stamp */
  bound: InventoryItem[];
  /** files with no stamp: the block record speaks for them (an ingestion stamp
   *  is emitted from it) */
  unstamped: InventoryItem[];
}

export function gateOf(items: readonly InventoryItem[]): GateView {
  return {
    own: items.filter((i) => i.stamp === "own"),
    bound: items.filter((i) => i.stamp === "bound"),
    unstamped: items.filter((i) => i.stamp === "none"),
  };
}

/** What the em.json already knows that a record asks for. */
export interface GraphFacts {
  graphId?: string;
  graphName?: string;
  /** licence nodes' `license_type`, in the graph's order */
  licenses: string[];
  /** author nodes: name and ORCID iD (may be empty or «noorcid») */
  authors: Array<{ name: string; orcid: string }>;
  /** licences said by the own stamps of some files */
  stampLicenses?: string[];
}

const ORCID = /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/;

/** A licence identifier as the node takes it (SPDX-like): `CC-BY-NC` becomes
 *  `CC-BY-NC-4.0`, the version the em.json omitted; anything not recognisable
 *  is not proposed — a licence nobody said is not pre-filled. */
export function licenseId(raw: string): string {
  const s = raw.trim().replace(/\s+/g, "-").toUpperCase();
  if (/^CC0(-1\.0)?$/.test(s)) return "CC0-1.0";
  const cc = s.match(/^CC-(BY(?:-NC)?(?:-SA|-ND)?)(?:-(\d\.\d))?$/);
  if (cc) return `CC-${cc[1]}-${cc[2] ?? "4.0"}`;
  if (/^(ODC-BY|ODBL|PDDL)(-1\.0)?$/.test(s)) return s.endsWith("-1.0") ? s : `${s}-1.0`;
  return "";
}

/**
 * The block record, pre-filled from the em.json: the first licence that is a
 * licence (else the one the own stamps agree on), the first author with a
 * well-formed iD, the kind `ingest` (the truthful default: «entered here»), a
 * lot named after the graph. The person reads it and confirms; nothing here
 * is a statement until then.
 */
export function prefillRecord(facts: GraphFacts, room: string, today: string): BucketDtc {
  const license = facts.licenses.map(licenseId).find(Boolean)
    ?? (facts.stampLicenses ?? []).map(licenseId).find(Boolean) ?? "";
  const author = facts.authors.find((a) => ORCID.test(a.orcid.trim()))
    ?? facts.authors.find((a) => a.name.trim());
  return {
    formalism: "dtc",
    who: { author: author?.name || undefined,
           authorOrcid: author && ORCID.test(author.orcid.trim()) ? author.orcid.trim() : undefined },
    when: {},
    source: { kind: DEFAULT_SOURCE_KIND },
    transformation: {},
    rights: { license },
    target: { room, graphId: facts.graphId,
              lotName: `${facts.graphName || "em.json"} · bucket · ${today}` },
  };
}

// ── C · speed and plan ──────────────────────────────────────────────────────

/** A node on this computer or on the local network: everything at once is the
 *  proposal there. */
export function isLocalNode(url: string): boolean {
  let host = "";
  try { host = new URL(url).hostname.toLowerCase(); } catch { return false; }
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return true;
  if (host === "::1" || host === "[::1]") return true;
  const m = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

/** Bytes per second from timed samples (bytes, milliseconds): the total over
 *  the total, so a slow first piece does not dominate. Null with nothing. */
export function bandwidthOf(samples: ReadonlyArray<{ bytes: number; ms: number }>): number | null {
  const bytes = samples.reduce((s, x) => s + x.bytes, 0);
  const ms = samples.reduce((s, x) => s + x.ms, 0);
  return bytes > 0 && ms > 0 ? (bytes * 1000) / ms : null;
}

export function secondsFor(bytes: number, bps: number | null): number | null {
  return bps && bps > 0 ? bytes / bps : null;
}

/** «circa 8 ore», «12 minuti», «meno di un minuto» — the words are i18n keys
 *  with a number, so the page says them in its language. */
export function sayDuration(seconds: number | null): { key: string; n: number } {
  if (seconds === null) return { key: "bk5.time.unknown", n: 0 };
  if (seconds < 60) return { key: "bk5.time.underMinute", n: 0 };
  const minutes = Math.round(seconds / 60);
  if (minutes < 90) return { key: "bk5.time.minutes", n: minutes };
  return { key: "bk5.time.hours", n: Math.round(seconds / 3600) };
}

export type PlanGroup = "masters" | "unique" | "versions";
export interface PlanLine { group: PlanGroup; files: number; bytes: number; seconds: number | null }
export interface Plan {
  lines: PlanLine[];
  total: { files: number; bytes: number; seconds: number | null };
  /** what the page proposes: everything now (local node, or all of it short),
   *  the masters first and the rest tonight, or tonight for everything */
  advice: "allNow" | "firstThenNight" | "night";
  local: boolean;
}

/** Above this the page proposes the night rather than now. */
export const NIGHT_SECONDS = 2 * 3600;

export function planOf(items: readonly InventoryItem[], bps: number | null, local: boolean): Plan {
  const groups: PlanGroup[] = ["masters", "unique", "versions"];
  const lines = groups.map((group, p) => {
    const mine = items.filter((i) => i.priority === p && needOf(i) !== "nothing");
    const bytes = mine.filter((i) => needOf(i) === "bytes").reduce((s, i) => s + i.size, 0);
    return { group, files: mine.length, bytes, seconds: secondsFor(bytes, bps) };
  });
  const bytes = lines.reduce((s, l) => s + l.bytes, 0);
  const total = { files: lines.reduce((s, l) => s + l.files, 0), bytes, seconds: secondsFor(bytes, bps) };
  const first = (lines[0].seconds ?? 0) + (lines[1].seconds ?? 0);
  const advice: Plan["advice"] = local || (total.seconds !== null && total.seconds <= NIGHT_SECONDS)
    ? "allNow" : first <= NIGHT_SECONDS ? "firstThenNight" : "night";
  return { lines, total, advice, local };
}

// ── D · the queue ───────────────────────────────────────────────────────────

export type QStatus = "waiting" | "sending" | "paused" | "done" | "same" | "failed" | "stopped";

export interface QItem {
  sha256: string;
  name: string;
  path: string;
  size: number;
  mediaType: string;
  /** the resources that cite these bytes: all of them cite the object at the end */
  resources: string[];
  priority: number;
  need: "bytes" | "record";
  /** `own`: the file's own stamp is bound; `ingest`: an ingestion stamp is
   *  emitted from the record */
  stamp: "own" | "ingest";
  status: QStatus;
  /** the resumable session and how much the node has (a big file) */
  uploadId?: string;
  offset: number;
  attempts: number;
  /** epoch ms before which a retry does not start */
  notBefore?: number;
  /** the node's words, or the reason it stopped */
  note?: string;
  /** the stamp that now speaks for the object */
  stampRef?: string;
  /** the em.json cites the object (E) */
  cited?: boolean;
}

export interface QueueState {
  v: 1;
  node: string;
  room: string;
  /** the record confirmed by the person (B): what the door carries */
  record: BucketDtc;
  confirmedAt: string;
  paused: boolean;
  items: QItem[];
  updatedAt: string;
}

export const QUEUE_KEY_PREFIX = "emstudio.bucketIngest.v1|";
export const queueKey = (node: string, room: string): string =>
  `${QUEUE_KEY_PREFIX}${node.replace(/\/+$/, "")}|${room}`;

export function saveQueue(store: Pick<Storage, "setItem">, q: QueueState, now = new Date()): void {
  q.updatedAt = now.toISOString();
  store.setItem(queueKey(q.node, q.room), JSON.stringify(q));
}

/** The queue kept for this node and room, if any. A `sending` item was cut
 *  mid-way (the app closed): it is `waiting` again, and its session and offset
 *  are kept, so it resumes where the node is. */
export function loadQueue(store: Pick<Storage, "getItem">, node: string, room: string): QueueState | null {
  let q: QueueState | null = null;
  try { q = JSON.parse(store.getItem(queueKey(node, room)) ?? "null") as QueueState | null; } catch { return null; }
  if (!q || q.v !== 1 || !Array.isArray(q.items)) return null;
  for (const it of q.items) if (it.status === "sending") it.status = "waiting";
  return q;
}

export function unfinished(q: QueueState | null): number {
  return q ? q.items.filter((i) => i.status === "waiting" || i.status === "sending" || i.status === "paused").length : 0;
}

/** A queue from the chosen inventory rows and the confirmed record. Rows
 *  needing nothing are left out; rows already queued keep their state. */
export function enqueue(q: QueueState, chosen: readonly InventoryItem[]): number {
  const have = new Set(q.items.map((i) => i.sha256));
  let added = 0;
  for (const it of chosen) {
    const need = needOf(it);
    if (need === "nothing" || have.has(it.sha256)) continue;
    q.items.push({
      sha256: it.sha256, name: it.name, path: it.path, size: it.size, mediaType: it.mediaType,
      resources: [it.id, ...it.alsoCitedBy], priority: it.priority, need,
      stamp: it.stamp === "own" ? "own" : "ingest", status: "waiting", offset: 0, attempts: 0,
    });
    added += 1;
  }
  q.items.sort((a, b) => a.priority - b.priority);
  return added;
}

/** Retries, then stop: 2, 4, 8, 16, 32 seconds, and the sixth failure stops
 *  the file with its reason. */
export const MAX_ATTEMPTS = 5;
export function backoffMs(attempt: number): number {
  return Math.min(60_000, 2000 * 2 ** Math.max(0, attempt - 1));
}

/** The piece of the resumable door. */
export const PIECE = 16 * 1024 * 1024;

/** An answer of the node, as the queue needs it. `status` 0 = no answer (the
 *  network). */
export interface Answer { status: number; json?: Record<string, unknown> | null; text?: string }

/** Every effect of the queue. The page implements it with `nodeAuthFetch`
 *  and the bridge; the check with a fake node. */
export interface QueueIO {
  /** the door's single-piece ceiling */
  singleLimit: number;
  /** the resumable door's piece (PIECE when not said) */
  piece?: number;
  /** the bytes of a file on this computer, whole or a range [start, end) */
  read(path: string, start?: number, end?: number): Promise<ArrayBuffer>;
  /** `POST …/objects` multipart: the record then the bytes */
  door(request: Record<string, unknown>, bytes: ArrayBuffer, name: string, mediaType: string): Promise<Answer>;
  /** `POST …/objects` JSON: the record alone, naming bytes the node holds */
  recordAlone(request: Record<string, unknown>): Promise<Answer>;
  /** `POST …/uploads` → {upload_id, offset} */
  openUpload(size: number, sha256: string, mediaType: string): Promise<Answer>;
  /** `HEAD …/uploads/{id}` → the node's offset, or null (404: gone) */
  uploadOffset(id: string): Promise<{ status: number; offset: number | null }>;
  /** `PATCH …/uploads/{id}` with `Upload-Offset` */
  patch(id: string, offset: number, bytes: ArrayBuffer): Promise<Answer>;
  /** emit (or read) the stamp and bind it to the object; null = not bound, said */
  stamp(item: QItem, record: BucketDtc): Promise<{ ref: string; already?: boolean } | null>;
  /** E · write the store's address into the resources that cite the object */
  cite(item: QItem): Promise<boolean>;
  sleep(ms: number): Promise<void>;
  now(): number;
}

export interface QueueHooks {
  /** after every change worth keeping: the page saves and repaints */
  changed(q: QueueState): void;
  /** asked between two pieces and two files: true = stop here (pause, closing) */
  halt?(): boolean;
  /** a line for the log */
  say?(key: string, vars: Record<string, string>, level?: "info" | "warn"): void;
  /** bytes sent and the milliseconds they took (the live bandwidth) */
  sent?(bytes: number, ms: number): void;
}

/** A transient failure: worth a retry (the network, a 5xx, a 408/429). */
export function transient(status: number): boolean {
  return status === 0 || status === 408 || status === 429 || status >= 500;
}

class Transient extends Error {}
class Refused extends Error {}

function words(a: Answer): string {
  const d = a.json && typeof a.json.detail === "string" ? a.json.detail : (a.text ?? "");
  return `${a.status || "no answer"} ${String(d).slice(0, 200)}`.trim();
}

function check(a: Answer): Answer {
  if (a.status >= 200 && a.status < 300) return a;
  if (transient(a.status)) throw new Transient(words(a));
  throw new Refused(words(a));
}

/** The record for one object: the confirmed block, with this object named. */
export function requestFor(record: BucketDtc, it: Pick<QItem, "name" | "mediaType" | "size" | "sha256">,
                           withDigest: boolean): Record<string, unknown> {
  return bucketRequest(record, { name: it.name, mediaType: it.mediaType, sizeBytes: it.size,
                                 sha256: withDigest ? it.sha256 : undefined });
}

/** Send the bytes of a big file through the resumable door, from where the
 *  node is. Saves the session and the offset after every piece. Returns false
 *  when halted between two pieces. */
async function sendInPieces(q: QueueState, it: QItem, io: QueueIO, hooks: QueueHooks): Promise<boolean> {
  if (it.uploadId) {
    const at = await io.uploadOffset(it.uploadId);
    if (at.offset === null) {
      if (transient(at.status)) throw new Transient(`${at.status || "no answer"} upload status`);
      // the session is gone (expired, or another node): a new one from zero
      hooks.say?.("bk5.log.sessionGone", { name: it.name });
      it.uploadId = undefined;
      it.offset = 0;
    } else {
      it.offset = at.offset;
      hooks.say?.("bk5.log.resumedAt", { name: it.name, offset: String(at.offset), size: String(it.size) });
    }
  }
  if (!it.uploadId) {
    const opened = check(await io.openUpload(it.size, it.sha256, it.mediaType));
    it.uploadId = String(opened.json?.upload_id ?? "");
    it.offset = Number(opened.json?.offset ?? 0);
    if (!it.uploadId) throw new Refused("the node opened no upload session");
    hooks.changed(q);
  }
  while (it.offset < it.size) {
    if (hooks.halt?.() || q.paused || it.status === "paused") return false;
    const end = Math.min(it.size, it.offset + (io.piece ?? PIECE));
    const bytes = await io.read(it.path, it.offset, end);
    const t0 = io.now();
    const a = await io.patch(it.uploadId, it.offset, bytes);
    if (a.status === 409 && typeof a.json?.offset === "number") {
      // the node is somewhere else: from there, no guessing
      it.offset = a.json.offset as number;
      hooks.changed(q);
      continue;
    }
    check(a);
    hooks.sent?.(bytes.byteLength, io.now() - t0);
    it.offset = typeof a.json?.offset === "number" ? (a.json.offset as number) : end;
    it.attempts = 0;
    hooks.changed(q);
    if (a.json?.complete) { it.offset = it.size; break; }
  }
  return true;
}

/** One object: bytes (whole or in pieces) or the record alone, then the
 *  stamp, then the citation. Throws Transient / Refused. Returns false when
 *  halted mid-file (its state is kept). */
async function sendOne(q: QueueState, it: QItem, io: QueueIO, hooks: QueueHooks): Promise<boolean> {
  let created: boolean | undefined;
  if (it.need === "bytes" && it.size <= io.singleLimit) {
    const bytes = await io.read(it.path);
    const t0 = io.now();
    const a = check(await io.door(requestFor(q.record, it, false), bytes, it.name, it.mediaType));
    hooks.sent?.(bytes.byteLength, io.now() - t0);
    created = a.json?.created !== false;
    const ref = String(a.json?.ref ?? "");
    if (ref && ref !== it.sha256) throw new Refused(`the node stored ${ref}, not ${it.sha256}`);
  } else {
    if (it.need === "bytes") {
      if (!(await sendInPieces(q, it, io, hooks))) return false;
      created = true;
    }
    const a = await io.recordAlone(requestFor(q.record, it, true));
    check(a);
    created = created ?? false;
  }
  it.uploadId = undefined;
  const bound = await io.stamp(it, q.record);
  if (bound) it.stampRef = bound.ref;
  else hooks.say?.("bk5.log.stampNotBound", { name: it.name }, "warn");
  it.cited = await io.cite(it);
  it.status = created ? "done" : "same";
  it.note = undefined;
  return true;
}

/**
 * Run the queue until nothing is left to send, or until halted. One file at a
 * time, by priority; a paused file is skipped, a paused queue stops between
 * two pieces. A transient failure waits (`backoffMs`) and tries again; the
 * MAX_ATTEMPTS-th one stops the file with its reason. A refusal fails the file
 * with the node's words, never retried and never sent another way.
 */
export async function runQueue(q: QueueState, io: QueueIO, hooks: QueueHooks): Promise<"drained" | "halted"> {
  for (;;) {
    if (hooks.halt?.() || q.paused) return "halted";
    const ready = q.items.filter((i) => i.status === "waiting");
    if (!ready.length) return "drained";
    const now = io.now();
    const it = ready.find((i) => !i.notBefore || i.notBefore <= now);
    if (!it) {
      const wait = Math.min(...ready.map((i) => (i.notBefore ?? now) - now));
      await io.sleep(Math.max(50, Math.min(wait, 1000)));
      continue;
    }
    it.status = "sending";
    it.notBefore = undefined;
    hooks.changed(q);
    try {
      const finished = await sendOne(q, it, io, hooks);
      if (!finished) {
        if (it.status === "sending") it.status = "waiting";
        hooks.changed(q);
        continue;
      }
      hooks.say?.((it.status as QStatus) === "done" ? "bk5.log.sent" : "bk5.log.same", { name: it.name });
    } catch (err) {
      const why = String(err instanceof Error ? err.message : err).slice(0, 240);
      if (err instanceof Refused) {
        it.status = "failed";
        it.note = why;
        hooks.say?.("bk5.log.refused", { name: it.name, why }, "warn");
      } else {
        // a Transient, or a throw from the network itself
        it.attempts += 1;
        if (it.attempts >= MAX_ATTEMPTS) {
          it.status = "stopped";
          it.note = why;
          hooks.say?.("bk5.log.stopped", { name: it.name, n: String(it.attempts), why }, "warn");
        } else {
          it.status = "waiting";
          it.notBefore = io.now() + backoffMs(it.attempts);
          it.note = why;
          hooks.say?.("bk5.log.retry", { name: it.name, n: String(it.attempts),
                                         s: String(Math.round(backoffMs(it.attempts) / 1000)), why }, "warn");
        }
      }
    }
    hooks.changed(q);
  }
}

/** Pause or resume one file. A stopped or failed file resumed starts its
 *  attempts again (the person asked). */
export function setPaused(it: QItem, paused: boolean): void {
  if (paused && (it.status === "waiting" || it.status === "sending")) it.status = "paused";
  else if (!paused && (it.status === "paused" || it.status === "stopped" || it.status === "failed")) {
    it.status = "waiting";
    it.attempts = 0;
    it.notBefore = undefined;
  }
}

export interface QueueTally { waiting: number; paused: number; done: number; same: number; failed: number;
                              stopped: number; bytesLeft: number }
export function tallyOf(q: QueueState): QueueTally {
  const t: QueueTally = { waiting: 0, paused: 0, done: 0, same: 0, failed: 0, stopped: 0, bytesLeft: 0 };
  for (const i of q.items) {
    if (i.status === "sending" || i.status === "waiting") t.waiting += 1;
    else t[i.status] += 1;
    if (i.need === "bytes" && !["done", "same"].includes(i.status)) t.bytesLeft += i.size - i.offset;
  }
  return t;
}

// ── E · the em.json cites the object ────────────────────────────────────────

/**
 * The resource's data once its bytes are in the room's store — the twin of
 * s3Dgraphy's `room_import.inventory.make_store_backed`, so the two writers
 * leave the same shape: `url` becomes the store's address (which names the
 * room and the digest), `checksum` and `residency: resident` are written, the
 * old locator stays as a second address of the same bytes (`addresses`); a
 * `resource_file` keeps its origin in `path` instead.
 */
/** The store's address of an object, in the shape the room importer writes
 *  (`room_import.node.asset_url`): the room, then `asset/sha256:<hex>`. */
export function objectUrlOf(base: string, room: string, sha256: string): string {
  return `${base.replace(/\/+$/, "")}/v1/rooms/${encodeURIComponent(room)}/asset/${digestKey(sha256)}`;
}

export function storeBackedData(data: Record<string, unknown>, nodeType: string,
                                storeUrl: string, sha256: string): Record<string, unknown> {
  const d: Record<string, unknown> = { ...data };
  const old = typeof d.url === "string" ? d.url : "";
  d.url = storeUrl;
  d.checksum = digestKey(sha256);
  d.residency = "resident";
  if (nodeType === "resource_file") {
    if (old && old !== storeUrl && !d.path) d.path = old;
    return d;
  }
  if (old && old !== storeUrl) {
    const listed = Array.isArray(d.addresses) ? [...(d.addresses as Array<Record<string, unknown>>)] : [];
    if (!listed.some((a) => a?.locator === storeUrl)) listed.unshift({ locator: storeUrl, residency: "resident" });
    if (!listed.some((a) => a?.locator === old)) listed.push({ locator: old });
    d.addresses = listed;
  }
  return d;
}
