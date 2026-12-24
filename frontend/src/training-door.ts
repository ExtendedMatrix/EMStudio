/**
 * MICRO-PT110 (E.D., 23 Dec 2026, from the iPad on `/em/studio/`: «non ha
 * molto senso che nella versione web di EMStudio non mi trovo i training path,
 * quelli non vanno scaricati, li trovo perché siamo online»).
 *
 * THE ONE DOOR of the training: `/training/open` and `/training/check` are
 * asked here, and here only, of the house that can answer — the desktop's
 * bridge (`{bridge}/training/…`) or the StratiGraph node (`{node}/v1/training/…`),
 * with the SAME shapes of request and answer (tools/em_training.py `answer`,
 * the same file in both; the common fixture frontend/testdata/
 * training-contract.json). The page never reads a package itself and never
 * sees a correction in clear: a sealed step goes out as fingerprints and comes
 * back as the lesson's words for the fact the student drew.
 *
 * WHICH FIRST. On the web the node (the page was served by it; there is no
 * bridge on an iPad), then the bridge (a developer's). On the desktop the
 * bridge, then the node (a field node with the copy when the network is
 * gone). The house that answered is remembered for the next ask; one that
 * does not answer (a TypeError: refused, offline) is passed; a node that
 * answers 404 WITHOUT the engine's word is a node before the contract («old»):
 * said in one line by the window, never a button that pretends.
 *
 * The bearer, when there is one, travels only to the session's node, in the
 * header (`headersFor`), never in an address. Reading is public on the node
 * (as the vocabularies of tiers A and B): no sign-in is needed to learn.
 */
import type { CatalogueEntry } from "./training-catalogue";

export type House = "bridge" | "node";
export type NodeState = "unknown" | "serves" | "old" | "absent" | "unreachable";

export interface DoorHost {
  /** the page in a browser (not the desktop's shell) */
  web: boolean;
  /** the bridge's base (`http://localhost:8765`) */
  bridge(): Promise<string>;
  /** the node's base (`https://host/em`), or null when there is none */
  node(): string | null;
  /** headers for a request to `url` (the bearer only to the session's node) */
  headersFor?(url: string): Record<string, string>;
  fetch?: typeof fetch;
}

/** the node's catalogue (`GET {node}/v1/training/catalog`): em-training's shape
 *  with the copy's date and, per path, whether the network has a newer one */
export interface NodeCatalogue {
  paths: Array<CatalogueEntry & { newer?: { release?: string; sha256?: string } }>;
  taken_at?: string | null;
  source?: string;
  engine?: string;
}

export class DoorDown extends Error {
  constructor(readonly tried: House[], readonly nodeOld: boolean) {
    super(nodeOld ? "training door: node-old" : "training door: down");   // the words are the page's (trainingDownWords)
  }
}

export class TrainingDoor {
  /** the house that answered last */
  last: House | null = null;
  nodeState: NodeState = "unknown";
  constructor(private host: DoorHost) {}

  /** the host's fetch, or the window's — called as a function of its own
   *  (a `fetch` taken off `window` and called as a method of this class is an
   *  «Illegal invocation» in every browser) */
  private f(url: string, init?: RequestInit): Promise<Response> {
    const own = this.host.fetch;
    return own ? own(url, init) : globalThis.fetch(url, init);
  }

  /** the order of the houses for this page */
  order(): House[] {
    const node = this.host.node();
    const both: House[] = this.host.web ? ["node", "bridge"] : ["bridge", "node"];
    const houses = both.filter((h) => h === "bridge" || (!!node && this.nodeState !== "old"));
    if (this.last && houses.includes(this.last)) return [this.last, ...houses.filter((h) => h !== this.last)];
    return houses;
  }

  private nodeUrl(route: string): string | null {
    const n = this.host.node();
    return n ? `${n.replace(/\/+$/, "")}/v1${route}` : null;
  }

  private headers(url: string, ctype: string): Record<string, string> {
    return { "Content-Type": ctype, ...(this.host.headersFor?.(url) ?? {}) };
  }

  /**
   * POST a route of the contract to the first house that answers. `body(house)`
   * gives the body for that house (an open by an entry of a catalogue is
   * `{url, sha256}` for the bridge, `{id, sha256}` for the node). The answer is
   * the house's JSON with its status; a house down is passed.
   */
  async post<T = Record<string, unknown>>(route: "/training/open" | "/training/check",
      body: (h: House) => { data: BodyInit; ctype: string }): Promise<{ house: House; status: number; json: T }> {
    const tried: House[] = [];
    for (const h of this.order()) {
      const url = h === "bridge" ? `${(await this.host.bridge()).replace(/\/+$/, "")}${route}` : this.nodeUrl(route);
      if (!url) continue;
      tried.push(h);
      const b = body(h);
      let r: Response;
      try {
        r = await this.f(url, { method: "POST", headers: this.headers(url, b.ctype), body: b.data });
      } catch {
        if (h === "node") this.nodeState = "unreachable";
        continue;
      }
      let j: (T & { engine?: string }) | null = null;
      try { j = await r.json() as T & { engine?: string }; } catch { j = null; }
      // a node before the contract: its 404 is FastAPI's, without the engine's word
      if (h === "node" && r.status === 404 && !(j && typeof j.engine === "string")) {
        this.nodeState = "old";
        continue;
      }
      if (h === "node") this.nodeState = "serves";
      this.last = h;
      return { house: h, status: r.status, json: (j ?? { ok: false, error: `HTTP ${r.status}` }) as T };
    }
    throw new DoorDown(tried, this.nodeState === "old");
  }

  /** the node's catalogue; `old` (404), `absent` (no node), `unreachable` */
  async nodeCatalogue(timeoutMs = 5000): Promise<{ state: "serves"; cat: NodeCatalogue } | { state: Exclude<NodeState, "serves" | "unknown">; why?: string }> {
    const url = this.nodeUrl("/training/catalog");
    if (!url) { this.nodeState = "absent"; return { state: "absent" }; }
    try {
      const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : 0;
      const r = await this.f(url, { cache: "no-store", signal: ctl?.signal, headers: this.host.headersFor?.(url) ?? {} });
      if (timer) clearTimeout(timer);
      if (r.status === 404) { this.nodeState = "old"; return { state: "old" }; }
      if (!r.ok) { this.nodeState = "unreachable"; return { state: "unreachable", why: `HTTP ${r.status}` }; }
      const j = await r.json() as NodeCatalogue;
      if (!j || !Array.isArray(j.paths)) { this.nodeState = "old"; return { state: "old" }; }
      this.nodeState = "serves";
      return { state: "serves", cat: j };
    } catch (e) {
      this.nodeState = "unreachable";
      return { state: "unreachable", why: e instanceof Error ? (e.name === "AbortError" ? "timeout" : e.message) : String(e) };
    }
  }
}

/** an open by a catalogue's entry: the bridge downloads its address, the node
 *  opens it from its own store by id; both check the sha256 */
export function openBodyOf(e: { id?: string; url: string; sha256?: string }): (h: House) => { data: string; ctype: string } {
  return (h) => ({
    ctype: "application/json",
    data: JSON.stringify(h === "node" && e.id ? { id: e.id, ...(e.sha256 ? { sha256: e.sha256 } : {}) }
      : { url: e.url, ...(e.sha256 ? { sha256: e.sha256 } : {}) }),
  });
}

/** «copy of 23 Dec» — the date of the node's copy, in the page's language */
export function copyDate(iso: string | null | undefined, lang: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  try { return d.toLocaleDateString(lang, { day: "numeric", month: "short", year: "numeric" }); } catch { return d.toISOString().slice(0, 10); }
}
