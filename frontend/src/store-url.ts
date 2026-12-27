/**
 * MICRO-STORE-PERCORSO · where the bytes of a room's resource are, whatever
 * host wrote its `url`.
 *
 * Measured in `tavolo-2026-10-12` (13 ott 2026): the resident resources carry
 * the host of the client that wrote them — `http://localhost:8000/v1/rooms/…`,
 * `https://em.localhost:8443/em/v1/rooms/…`, `http://<mac>.local:8000/v1/rooms/…`
 * — and one checksum has no `sha256:` prefix. A URL on a host that is not the
 * one EMStudio is connected to went unsigned (401) or nowhere. Here, in one
 * place, used by the scene, the Doc's viewer and the Storage:
 *
 *  - a digest is `sha256:` + lowercase hex (`normDigest`);
 *  - in a room, a resource WITH a checksum is read from the room's store,
 *    `<store>/sha256:<hex>`; its written `url` counts only when there is no
 *    checksum or the resource is a reference (`storeAddress`);
 *  - a URL `…/v1/rooms/<this room>/asset(-home)/<digest>` is the node's on
 *    ANY host, and is rewritten on the current base (`rebaseRoomUrl`).
 *
 * Pure: `main.ts` passes the base (`assetStoreBase()`) and the room.
 */

/** `sha256:<hex>` (lowercase), from a digest with or without the prefix; null
 *  when it is not a sha256. */
export function normDigest(d: string | null | undefined): string | null {
  const s = String(d ?? "").trim().toLowerCase();
  if (!s) return null;
  const hex = s.replace(/^sha256(:|%3a)/, "");
  return /^[0-9a-f]{64}$/.test(hex) ? `sha256:${hex}` : null;
}

/** MICRO-PT113 · a locator that is only a digest — `sha256:<hex>` (the asset
 *  layer's) or `asset/sha256:<hex>` (the photogrammetry's) — as its digest;
 *  null for any other locator. */
export function digestLocator(loc: string | null | undefined): string | null {
  const m = /^(?:asset\/)?(sha256:[0-9a-f]{64})$/i.exec(String(loc ?? "").trim());
  return m ? normDigest(m[1]) : null;
}

/** The store URL of a digest: `<base>sha256:<hex>` (the hex needs no escaping,
 *  the colon is legal in a path — the form EMtools writes). */
export function storeUrlOf(base: string, digest: string): string {
  const d = normDigest(digest);
  return `${base}${d ?? encodeURIComponent(digest)}`;
}

const ROOM_URL = /^[a-z][a-z0-9+.-]*:\/\/[^/]+(?:\/[^?#]*?)?\/v1\/rooms\/([^/?#]+)\/(asset|asset-home)\/([^?#]*)([?#].*)?$/i;

/** Is this URL `…/v1/rooms/<room>/asset(-home)/…` of THIS room, any host? */
export function isRoomUrl(url: string | null | undefined, room: string | null | undefined): boolean {
  if (!url || !room) return false;
  const m = ROOM_URL.exec(url.trim());
  if (!m) return false;
  let r: string;
  try { r = decodeURIComponent(m[1]); } catch { r = m[1]; }
  return r === room;
}

/**
 * A URL of this room's store written by any host → the same path on the
 * current base (`base` = `…/v1/rooms/<room>/asset/`). Its digest is normalized
 * when it is one. Anything else (another room, a web locator) is returned as
 * it is.
 */
export function rebaseRoomUrl(url: string, base: string | null | undefined, room: string | null | undefined): string {
  if (!base || !isRoomUrl(url, room)) return url;
  const m = ROOM_URL.exec(url.trim())!;
  const kind = m[2].toLowerCase();
  let ref = m[3];
  try { ref = normDigest(decodeURIComponent(ref)) ?? ref; } catch { /* as written */ }
  const tail = m[4] ?? "";
  if (kind === "asset") return `${base}${ref}${tail}`;
  // asset-home: the room's root is the base without its `asset/`
  const root = /\/asset\/$/.test(base) ? base.replace(/asset\/$/, "") : null;
  return root ? `${root}asset-home/${ref}${tail}` : url;
}

/** A remote locator (a web URI, not `file:`). */
const isRemote = (url: string): boolean => /^[a-z][a-z0-9+.-]*:\/\//i.test(url) && !/^file:/i.test(url);

/**
 * Where a resource's bytes are read. In a room (`base` set): a resource with a
 * checksum that is not a reference → the room's store by its digest; else its
 * url, rebased when it is this room's store on another host. Offline (`base`
 * null): the url as written.
 */
export function storeAddress(
  res: { url?: unknown; checksum?: unknown; residency?: unknown } | null | undefined,
  base: string | null | undefined,
  room: string | null | undefined,
): string | null {
  if (!res) return null;
  const url = typeof res.url === "string" ? res.url.trim() : "";
  if (!base) return url || null;
  const residency = typeof res.residency === "string" ? res.residency.trim() : "";
  // as `space.ts recordedState` reads it: a residency other than resident is a
  // reference; none recorded, a remote url is one unless it is this room's store
  const reference = residency ? residency !== "resident"
    : !!url && isRemote(url) && !isRoomUrl(url, room);
  // MICRO-PT109 · an address that is only a digest (`sha256:<hex>`, the asset
  // layer's; `asset/sha256:<hex>`, the photogrammetry's) IS its checksum when
  // none is written: it was a relative path looked for on the disk
  const digest = normDigest(typeof res.checksum === "string" ? res.checksum : null) ?? digestLocator(url);
  if (digest && !reference) return storeUrlOf(base, digest);
  return url ? rebaseRoomUrl(url, base, room) : null;
}

/** MICRO-PT109 · is this locator only a digest (no path, no host)? Such a
 *  locator names bytes of a room's store, never a file on this computer. */
export function isDigestOnly(loc: string | null | undefined): boolean {
  return /^(?:asset\/)?sha256:/i.test(String(loc ?? "").trim());
}

/** MICRO-PT109 · the store base of a room on a node: `<node>/v1/rooms/<room>/asset/`
 *  (`node` the node's API root, as `connectToHub` is given it). */
export function roomStoreBase(node: string | null | undefined, room: string | null | undefined): string | null {
  const n = String(node ?? "").trim().replace(/\/+$/, "");
  const r = String(room ?? "").trim();
  return n && r ? `${n}/v1/rooms/${encodeURIComponent(r)}/asset/` : null;
}

/** MICRO-PT109 · a resource's locator, digest forms included (url, filename,
 *  path: the Viewer's order). */
export function locatorOf(data: Record<string, unknown> | null | undefined): string {
  const d = data ?? {};
  for (const k of ["url", "filename", "path"]) {
    const v = d[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
}

/** MICRO-PT109 · why the bytes of a room's file did not come, from the node's
 *  answer: the token is over (401), an embargo (403 that says it), the room
 *  does not open them to this person (403), not in the store — withdrawn or
 *  never arrived (404/410) — or the node did not answer (0). */
export type AssetWhy = "expired" | "embargo" | "refused" | "missing" | "unreachable" | "transit";
export function assetWhy(status: number, detail = ""): AssetWhy {
  if (status === 401) return "expired";
  if (status === 403) return /embargo/i.test(detail) ? "embargo" : "refused";
  if (status === 404 || status === 410) return "missing";
  return status ? "missing" : "unreachable";
}
/** the date an embargo's refusal names («under embargo until 2027-06-30»), or "" */
export function embargoUntil(detail: string): string {
  const m = /embargo until ([^\s—,;]+)/i.exec(detail);
  return m ? m[1] : "";
}

/**
 * MICRO-PT136 · THE FILE ON ITS WAY (stratigraph-server dev181, handoff of 27 Dec
 * 2026). With the policy «only the graph, with little line» a node gets the room
 * and its graph first and the bytes of its files at the next full delivery: in
 * between the room CITES a file this node does not have yet. The node still
 * answers 404 — the byte is not here, the status does not lie — but the body
 * says what is happening: `state: "in_transit"`, `room` (this node's room that
 * waits), `home: {node, room, since}` (`room` may be null, `since` empty). HEAD
 * has no body: `X-EM-State`, `X-EM-From-Node`, `X-EM-From-Room`, `X-EM-Since`.
 * The prose of `detail` is NOT read: it may change. A file truly missing, held
 * or in the bin answers the 404 of always, without `state`.
 */
export interface Transit {
  /** the node that has the bytes now (as this node names it) */
  node: string;
  /** their room there, or null when the sender did not say it */
  room: string | null;
  /** since when (UTC, ISO 8601), "" when not known */
  since: string;
  /** this node's room that waits for them */
  waiting: string | null;
}
type HeaderBag = { get(name: string): string | null } | null | undefined;
/** a 404 that says «on its way» → where the bytes are; null for any other answer */
export function transitOf(status: number, body: unknown, headers?: HeaderBag): Transit | null {
  if (status !== 404) return null;
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  if (b.state === "in_transit") {
    const home = (b.home && typeof b.home === "object" ? b.home : {}) as Record<string, unknown>;
    const node = typeof home.node === "string" ? home.node : "";
    return { node, room: typeof home.room === "string" && home.room ? home.room : null,
             since: typeof home.since === "string" ? home.since : "", waiting: typeof b.room === "string" ? b.room : null };
  }
  if (headers && (headers.get("X-EM-State") ?? "").trim() === "in_transit") {
    return { node: headers.get("X-EM-From-Node") ?? "", room: headers.get("X-EM-From-Room") || null,
             since: headers.get("X-EM-Since") ?? "", waiting: null };
  }
  return null;
}
/** beyond this many days on its way the words change: the full delivery is not passing */
export const TRANSIT_LONG_DAYS = 3;
/** how long it has been on its way: whole days (null when `since` is not known), and whether it is long */
export function transitAge(since: string, now = Date.now()): { days: number | null; long: boolean } {
  const t = since ? Date.parse(since) : NaN;
  if (!Number.isFinite(t)) return { days: null, long: false };
  const days = Math.max(0, Math.floor((now - t) / 86400000));
  return { days, long: days > TRANSIT_LONG_DAYS };
}
/** the words of a file on its way, as keys and values for `t`: the line
 *  («On its way from {node}») and the smaller one under it (the room there,
 *  since when — or «on its way for N days» when it is long) */
export function transitPhrase(tr: Transit, now = Date.now()): { head: [string, Record<string, string | number>]; sub: Array<[string, Record<string, string | number>]>; long: boolean } {
  const age = transitAge(tr.since, now);
  const sub: Array<[string, Record<string, string | number>]> = [];
  if (tr.room) sub.push(["pt136.transit.room", { room: tr.room }]);
  if (age.long) sub.push(["pt136.transit.long", { n: age.days! }]);
  else if (age.days !== null) sub.push(["pt136.transit.since", { date: tr.since.slice(0, 10) }]);
  return { head: ["pt136.transit.from", { node: tr.node || "?" }], sub, long: age.long };
}
