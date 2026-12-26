/**
 * MICRO-PT127 p.6 · EMSTUDIO'S ERRORS TO THE NODE'S REGISTER, ONLY WITH CONSENT
 * (E.D., 26 Dec 2026, 8:41: «Concordo su tutto, il registro di EMStudio…»).
 *
 * stratigraph-server (MICRO-DTC8/DTC9) keeps a register of problems; a tool may
 * report its own errors to it (`POST /v1/problems/report`, a signed-in person,
 * `consent: {given: true, at}`), and take them back (`DELETE
 * /v1/problems/consent`). The node says whether it receives them, for how long,
 * and which fields, in `/v1/health` → `tool_errors`. A node without that route
 * (older, switched off, no sign-in) is asked NOTHING.
 *
 * The rules this module keeps:
 *   · at the first access to a node, ONE clear question — what is sent, to
 *     whom, for how long; «Yes» and «No» with the same weight, nothing chosen
 *     beforehand, and until it is answered nothing leaves;
 *   · the choice is per node and changes in the Settings (a «No» after a «Yes»
 *     takes back what was sent);
 *   · what is sent: the error and its trace, the version, the system, the name
 *     of the gesture. NEVER file or unit names, disk paths, the graph's
 *     contents, tokens (`scrub`, before the node's own cleaning);
 *   · «See what is sent» shows the exact message;
 *   · without network a limited number waits and goes later;
 *   · the case number the node gives back is shown in the error's notice.
 *
 * Pure parts here (the checks call them), the dialog too; the page's glue
 * (which node, the token, the notice) is main.ts's.
 */
import { t } from "./i18n";

export interface ToolErrors {
  receives: boolean; keep_days: number; report: string; withdraw: string;
  fields: string[]; consent: string; max_bytes: number; why_not: string;
}

/** the node's `tool_errors` (from `/v1/health`), or null when the node has no
 *  such route or does not receive: then nothing is asked and nothing is sent */
export function toolErrorsOf(health: unknown): ToolErrors | null {
  const te = (health && typeof health === "object" ? (health as Record<string, unknown>).tool_errors : null) as Record<string, unknown> | null;
  if (!te || typeof te !== "object" || te.receives !== true) return null;
  const s = (v: unknown, d: string): string => (typeof v === "string" && v ? v : d);
  const n = (v: unknown, d: number): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : d);
  return {
    receives: true, keep_days: n(te.keep_days, 30),
    report: s(te.report, "/v1/problems/report"), withdraw: s(te.withdraw, "/v1/problems/consent"),
    fields: Array.isArray(te.fields) ? te.fields.map(String) : ["error", "trace", "version", "system", "gesture", "tool"],
    consent: s(te.consent, "required"), max_bytes: n(te.max_bytes, 65536), why_not: s(te.why_not, ""),
  };
}

// ── the choice per node, and the waiting queue (this computer only) ─────────

export type Choice = "yes" | "no";
export interface NodeChoice { choice: Choice; at: string; withdrawPending?: boolean }
export interface Queued { node: string; body: ReportBody; at: string }
export interface ReportState { nodes: Record<string, NodeChoice>; queue: Queued[] }

/** how many reports wait without network (the oldest go first when full) */
export const QUEUE_MAX = 20;
export const STATE_KEY = "emstudio.errorReport";

export function nodeKey(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

export function loadState(storage: Pick<Storage, "getItem"> | null = typeof localStorage !== "undefined" ? localStorage : null): ReportState {
  try {
    const raw = storage?.getItem(STATE_KEY);
    const j = raw ? JSON.parse(raw) as ReportState : null;
    if (j && typeof j.nodes === "object" && Array.isArray(j.queue)) return { nodes: j.nodes ?? {}, queue: j.queue };
  } catch { /* a broken note: start again */ }
  return { nodes: {}, queue: [] };
}

export function saveState(st: ReportState, storage: Pick<Storage, "setItem"> | null = typeof localStorage !== "undefined" ? localStorage : null): void {
  try { storage?.setItem(STATE_KEY, JSON.stringify(st)); } catch { /* no storage: the choice lasts the session */ }
}

/** a report waits: at most QUEUE_MAX, the oldest dropped first */
export function enqueue(st: ReportState, q: Queued, max = QUEUE_MAX): ReportState {
  const queue = [...st.queue, q];
  return { ...st, queue: queue.slice(Math.max(0, queue.length - max)) };
}

/** a «No» (or a node forgotten): nothing of that node waits any more */
export function dropNode(st: ReportState, node: string): ReportState {
  return { ...st, queue: st.queue.filter((q) => q.node !== node) };
}

// ── what is sent ─────────────────────────────────────────────────────────────

export interface ReportBody {
  consent: { given: true; at: string };
  tool: "EMStudio"; version: string; system: string; gesture: string;
  error: string; trace: string;
}

const CODE_LEAF = /([\w.-]+\.(?:m?js|ts|tsx|html?|wasm))(:\d+(?::\d+)?)?$/i;
const DATA_EXT = "em\\.json|emj|json|graphml|xml|glb|gltf|obj|ply|las|laz|e57|tif|tiff|jpe?g|png|webp|xlsx|xls|csv|blend|pdf|docx?|zip|3tz|emc|ttl|txt|md";

/** the last piece of an address kept only when it is a file of CODE (where the
 *  error is), never a file of somebody's work */
function keepCode(x: string, mark: string): string {
  const m = CODE_LEAF.exec(x.replace(/[),.;]+$/, ""));
  return m ? `${mark}/${m[1]}${m[2] ?? ""}` : mark;
}

/**
 * Take out of a text what must never leave: the names given (units, files,
 * graphs, rooms — the open documents'), disk paths, addresses, files of work,
 * quoted pieces of content, e-mails, ORCID iDs, tokens, long opaque strings.
 * The node cleans again (DTC9 `scrub_client`): this is the first wall, not the
 * only one.
 */
export function scrub(text: string, hide: readonly string[] = []): string {
  let s = String(text ?? "");
  // the names of this session's work, the longest first (US12 before US1)
  for (const name of [...new Set(hide.map((h) => String(h ?? "").trim()).filter((h) => h.length >= 3))].sort((a, b) => b.length - a.length)) {
    s = s.split(name).join("<name>");
  }
  s = s.replace(/\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, "<token>");
  s = s.replace(/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g, "<token>");
  s = s.replace(/([?&](?:token|access_token|id_token|code|key|sig|signature)=)[^&\s#'"]+/gi, "$1<token>");
  s = s.replace(/\b((?:access_|id_|refresh_)?token|password|passwd|secret|api[_-]?key|apikey|cookie|session(?:_id)?)(\s*[=:]\s*)[^\s&'",;]+/gi, "$1$2<token>");
  s = s.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "<email>");
  s = s.replace(/\b\d{4}-\d{4}-\d{4}-\d{3}[\dX]\b/g, "<orcid>");
  // addresses of every scheme: the code file kept, the rest gone
  s = s.replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s)'"<>]+/gi, (u) => keepCode(u, "<address>"));
  // disk paths: Windows, UNC, home, and any absolute path of two pieces or more
  s = s.replace(/\b[A-Za-z]:[\\/][^\s'"()<>]*/g, (p) => keepCode(p.replace(/\\/g, "/"), "<path>"));
  s = s.replace(/\\\\[^\s'"()<>]+/g, (p) => keepCode(p.replace(/\\/g, "/"), "<path>"));
  s = s.replace(/(^|[\s('"=])(~?\/(?:[^\s/'"()<>]+\/)+[^\s'"()<>]*)/g, (_m, pre: string, p: string) => `${pre}${keepCode(p, "<path>")}`);
  // files of work by their extension
  s = s.replace(new RegExp(`[^\\s/\\\\'"()<>«»]+\\.(?:${DATA_EXT})\\b`, "gi"), "<file>");
  // quoted content: EMStudio's own «…», and the snippet a JSON error shows
  s = s.replace(/«[^»]*»/g, "«…»");
  s = s.replace(/"[^"\n]{0,200}"(\.\.\.)? is not valid JSON/g, "\"…\" is not valid JSON");
  // long opaque strings (keys, session ids)
  s = s.replace(/[A-Za-z0-9+/_=-]{40,}/g, "<opaque>");
  return s;
}

/** cut after cleaning, so a cut never leaves half a secret */
function cut(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

/** an error and its trace, from whatever was thrown */
export function errorParts(e: unknown): { error: string; trace: string } {
  if (e instanceof Error) {
    const head = `${e.name && e.name !== "Error" ? `${e.name}: ` : "Error: "}${e.message}`;
    const stack = String(e.stack ?? "");
    const trace = stack.startsWith(head) || stack.startsWith(`${e.name}: `) ? stack.split("\n").slice(1).join("\n").trim() : stack;
    return { error: head, trace };
  }
  if (e && typeof e === "object" && "message" in e) return { error: String((e as { message: unknown }).message), trace: "" };
  return { error: String(e), trace: "" };
}

/** the system in a few words: platform, browser, desktop or web — no machine's name */
export function systemOf(nav: { userAgent?: string; platform?: string } | null, desktop: boolean): string {
  const ua = nav?.userAgent ?? "";
  const os = /Mac OS X|Macintosh/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android"
    : /iPhone|iPad/.test(ua) ? "iOS" : /Linux/.test(ua) ? "Linux" : (nav?.platform || "?");
  const arch = /arm64|aarch64/i.test(ua) ? " arm64" : /x86_64|Win64|x64|amd64/i.test(ua) ? " x64" : "";
  const br = /Edg\/(\d+)/.exec(ua) ? `Edge ${/Edg\/(\d+)/.exec(ua)![1]}` : /Firefox\/(\d+)/.exec(ua) ? `Firefox ${/Firefox\/(\d+)/.exec(ua)![1]}`
    : /Chrome\/(\d+)/.exec(ua) ? `Chromium ${/Chrome\/(\d+)/.exec(ua)![1]}` : /Version\/(\d+).*Safari/.exec(ua) ? `Safari ${/Version\/(\d+)/.exec(ua)![1]}` : "WebView";
  return `${os}${arch} · ${br} · ${desktop ? "desktop" : "web"}`;
}

/** a gesture's name: a command id or a control's id, never text a person wrote */
export function gestureName(raw: string | null | undefined): string {
  return String(raw ?? "").replace(/[^\w.:-]+/g, "").slice(0, 120);
}

export interface ReportInput { error: string; trace: string; version: string; system: string; gesture: string; consentAt: string }

/** the exact message, as it leaves (the same function «See what is sent» shows) */
export function buildReport(i: ReportInput, hide: readonly string[] = []): ReportBody {
  return {
    consent: { given: true, at: i.consentAt },
    tool: "EMStudio",
    version: cut(scrub(i.version), 80),
    system: cut(scrub(i.system), 120),
    gesture: cut(gestureName(scrub(i.gesture, hide)), 120),
    error: cut(scrub(i.error, hide), 1000),
    trace: cut(scrub(i.trace, hide), 8000),
  };
}

/** what to do with the node's answer to a report */
export type SendVerdict = { kind: "kept"; problem: string } | { kind: "wait" } | { kind: "drop"; why: string };
export function verdictOf(status: number, body: unknown): SendVerdict {
  if (status === 202 || status === 200) {
    const p = (body as { problem?: unknown } | null)?.problem;
    return { kind: "kept", problem: typeof p === "string" ? p : "" };
  }
  // no network (0), the node down or busy, a sign-in to renew: it waits
  if (status === 0 || status === 401 || status === 429 || status >= 500) return { kind: "wait" };
  // 404: the node stopped receiving; 403: no consent on the node's side; 400/413: refused
  return { kind: "drop", why: String(status) };
}

// ── the question ─────────────────────────────────────────────────────────────

export interface AskOptions {
  node: string;
  keepDays: number;
  /** the exact message that would go now (the last error, else an example) */
  sample: () => ReportBody;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

/** The exact message, as a block of text (the dialog and the Settings show it). */
export function sampleBlock(body: ReportBody): HTMLPreElement {
  const pre = el("pre", "errrep-sample", JSON.stringify(body, null, 2));
  pre.dataset.errrep = "sample";
  return pre;
}

/**
 * THE QUESTION, at the first access to a node. «Yes» and «No» are the same
 * button twice (same class, same size, neither focused, neither the Enter
 * key's); Escape or ✕ leave it unanswered — nothing is sent, and it is asked
 * again at the next access. Resolves to the choice, or null.
 */
export function askConsent(o: AskOptions): Promise<Choice | null> {
  document.querySelector(".errrep-veil")?.remove();
  const veil = el("div", "errrep-veil");
  const card = el("div", "errrep-card");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.tabIndex = -1;
  card.dataset.errrep = "ask";
  const title = t("errrep.askTitle", { node: o.node });
  card.setAttribute("aria-label", title);
  const head = el("div", "errrep-head");
  head.appendChild(el("b", "", title));
  const x = el("button", "errrep-x", "×");
  x.type = "button";
  x.title = t("errrep.later");
  x.setAttribute("aria-label", t("errrep.later"));
  head.appendChild(x);
  const body = el("div", "errrep-body");
  body.appendChild(el("p", "", t("errrep.askWhy", { node: o.node })));
  const dl = el("dl", "errrep-facts");
  const fact = (k: string, v: string, key: string): void => {
    const dt = el("dt", "", k); const dd = el("dd", "", v);
    dd.dataset.errrepFact = key;
    dl.append(dt, dd);
  };
  fact(t("errrep.whatLabel"), t("errrep.what"), "what");
  fact(t("errrep.neverLabel"), t("errrep.never"), "never");
  fact(t("errrep.whoLabel"), t("errrep.who", { node: o.node }), "who");
  fact(t("errrep.howLongLabel"), t("errrep.howLong", { days: String(o.keepDays) }), "how-long");
  body.appendChild(dl);
  body.appendChild(el("p", "errrep-hint", t("errrep.until")));
  const see = el("button", "errrep-see", t("errrep.see"));
  see.type = "button";
  see.dataset.a = "errrep-see";
  see.setAttribute("aria-expanded", "false");
  let shown: HTMLPreElement | null = null;
  see.onclick = () => {
    if (shown) { shown.remove(); shown = null; see.setAttribute("aria-expanded", "false"); return; }
    shown = sampleBlock(o.sample());
    see.after(shown);
    see.setAttribute("aria-expanded", "true");
  };
  body.appendChild(see);
  const foot = el("div", "errrep-foot");
  const yes = el("button", "errrep-answer", t("errrep.yes"));
  const no = el("button", "errrep-answer", t("errrep.no"));
  yes.type = "button"; no.type = "button";
  yes.dataset.errrepAnswer = "yes"; no.dataset.errrepAnswer = "no";
  foot.append(no, yes);
  card.append(head, body, foot);
  veil.appendChild(card);
  document.body.appendChild(veil);
  card.focus();
  return new Promise((resolve) => {
    const done = (c: Choice | null): void => { document.removeEventListener("keydown", key, true); veil.remove(); resolve(c); };
    const key = (e: KeyboardEvent): void => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); done(null); }
      // Enter answers nothing by itself: there is no default
      else if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); e.stopPropagation(); }
    };
    document.addEventListener("keydown", key, true);
    x.onclick = () => done(null);
    yes.onclick = () => done("yes");
    no.onclick = () => done("no");
  });
}
