// MICRO-PT156 (E.D., 29 Dec 2026) · how long an access lasts, and who renews it. Pure, but
// for the two things of the browser that make several tabs one: a lock and a channel. The
// tokens stay in memory, here as in `oidc.ts`: a tab hands them to its sisters, never to disk.
//
// A real node gives 15 minutes. EMStudio renewed only when a request of its own was about to
// leave, and a room is one socket opened once: nothing asked, the token ran out, and the first
// edit after it was refused.

/** what a token says of itself (decoded, not verified: the node verifies) */
export interface TokenFacts { exp: number | null; iat: number | null; sid: string | null; sub: string | null; iss: string | null }

export function tokenFacts(token: string | null | undefined): TokenFacts {
  const none: TokenFacts = { exp: null, iat: null, sid: null, sub: null, iss: null };
  const part = token?.split(".")[1];
  if (!part) return none;
  try {
    const j = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat(-part.length & 3))) as Record<string, unknown>;
    const num = (x: unknown): number | null => (typeof x === "number" ? x : null);
    const str = (x: unknown): string | null => (typeof x === "string" && x ? x : null);
    return { exp: num(j.exp), iat: num(j.iat), sid: str(j.sid), sub: str(j.sub), iss: str(j.iss) };
  } catch { return none; }
}

/** a life of a token on THIS computer's clock, ms */
export interface Span { from: number; to: number }

/**
 * When a token JUST RECEIVED ends, on this computer's clock. A clock ten minutes behind read
 * the node's `exp` as still to come, one ten minutes ahead as gone: what counts is how long the
 * token lasts (`exp − iat`), from now.
 */
export function spanOfNew(token: string, now: number, expiresIn?: number | null): Span | null {
  const f = tokenFacts(token);
  const life = f.exp !== null && f.iat !== null && f.exp > f.iat ? f.exp - f.iat : expiresIn ?? null;
  if (life) return { from: now, to: now + life * 1000 };
  return f.exp === null ? null : { from: now, to: f.exp * 1000 };
}

/** how long before the end it is renewed: 90 s, or a third of a short life */
export function leadOf(s: Span): number {
  return Math.min(90_000, Math.max(1000, (s.to - s.from) / 3));
}
export const dueAt = (s: Span | null): number | null => (s ? s.to - leadOf(s) : null);

// ── one renewal at a time, in every tab ──────────────────────────────────────

/** `run` alone among the tabs of this browser. `waited`: another one was at it */
export async function alone<T>(name: string, run: (waited: boolean) => Promise<T>): Promise<T> {
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (!locks) return await run(false);
  const free = await locks.request(name, { ifAvailable: true }, async (l) => (l ? { got: await run(false) } : null));
  return free ? free.got : await locks.request(name, async () => await run(true)) as T;
}

/** what a tab says to its sisters when it has renewed */
export interface Renewed { token: string; refresh: string | null; id: string | null; expiresIn: number | null }

/** Is `theirs` a newer token of the SAME log-in as mine (same realm, session and person)? */
export function sameLogin(mine: string | null, theirs: string): boolean {
  const a = tokenFacts(mine), b = tokenFacts(theirs);
  return !!a.sid && a.sid === b.sid && a.sub === b.sub && a.iss === b.iss && (b.iat ?? 0) > (a.iat ?? 0);
}

export class Sisters {
  private ch: BroadcastChannel | null = null;
  constructor(hear: (r: Renewed) => void) {
    try {
      this.ch = new BroadcastChannel("emstudio.access");
      this.ch.onmessage = (ev) => { const r = ev.data as Renewed | null; if (r && typeof r.token === "string") hear(r); };
    } catch { /* an old browser: each tab renews for itself */ }
  }
  say(r: Renewed): void { try { this.ch?.postMessage(r); } catch { /* closed */ } }
}

// ── logging in again without leaving the page ────────────────────────────────
//
// The log-in of the web build is a navigation: the page went, and with it the edits that were
// waiting for the room. In a room it opens in a small window of its own; the realm sends THAT
// one back here, it hands over the answer and closes. The code is worth nothing without the
// verifier, which never left the first window.

const POPUP_MARK = "emstudio.signin.window";
const POPUP_CHANNEL = "emstudio.signin.answer";

/** Call it in the click itself (after an `await` a browser blocks it). null: blocked */
export function openLoginWindow(): Window | null {
  try {
    const w = window.open("about:blank", "", "popup,width=520,height=720");
    w?.sessionStorage.setItem(POPUP_MARK, "1");
    return w;
  } catch { return null; }
}

/** In the small window, back from the realm: true = the answer was handed over */
function handLoginAnswer(): boolean {
  try {
    const q = new URLSearchParams(location.search);
    if (sessionStorage.getItem(POPUP_MARK) !== "1" || !q.has("state") || !(q.has("code") || q.has("error"))) return false;
    sessionStorage.removeItem(POPUP_MARK);
    const ch = new BroadcastChannel(POPUP_CHANNEL);
    ch.postMessage({ search: location.search, state: q.get("state") });
    history.replaceState(null, "", location.pathname);
    window.setTimeout(() => { ch.close(); window.close(); }, 50);
    return true;
  } catch { return false; }
}

/** …as soon as this module is read, before the rest of the page starts */
export const loginWindow = handLoginAnswer();

/** In the page: the answer to the log-in whose `state` is this one */
export function hearLoginAnswer(state: () => string | null, take: (search: string) => void): void {
  try {
    new BroadcastChannel(POPUP_CHANNEL).onmessage = (ev) => {
      const d = ev.data as { search?: unknown; state?: unknown } | null;
      if (typeof d?.search === "string" && d.state && d.state === state()) take(d.search);
    };
  } catch { /* no channel: `openLoginWindow` is not used without one */ }
}
export const canUseLoginWindow = (): boolean => typeof BroadcastChannel !== "undefined";
