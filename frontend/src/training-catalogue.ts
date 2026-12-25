/**
 * MICRO-PT92 T1 (E.D., 21 Dec 2026: «dalle Porte, "Percorsi di training" apre
 * una finestra a due colonne: a sinistra i percorsi già nell'app, a destra il
 * catalogo online di em-academy, scaricabili con un clic, e il collegamento al
 * catalogo sul sito»).
 *
 * The LEFT column: the paths this computer has opened (remembered at each
 * opening, with where they came from) and their progress (`training.ts`
 * `loadProgress`); one opened from an address opens again with a click, one
 * from a file asks for the file again.
 *
 * The RIGHT column: em-academy's catalogue. em-academy publishes today the
 * paths as YAML (`training/percorsi/<id>.yaml`) and builds the `.emtraining`
 * with `impacchetta.py`, but no catalogue an app can read and no package at a
 * stable address. So the column reads `catalogo.json` at
 * `TRAINING_CATALOGUE_URL` when it answers, else the list carried here (built
 * from `training/percorsi/` on 21 Dec 2026), each entry downloadable from
 * the release address `TRAINING_RELEASE`. What em-academy needs to publish is
 * written in the MICRO-PT92 report.
 *
 * MICRO-PT93 (22 Dec 2026) · em-academy publishes it: `impacchetta.py` writes
 * `training/catalogo.json` in the form `catalogueOf` reads (committed on its
 * branch `master`); the packages are the assets of its latest release (built
 * into `training/dist/`, not committed, the release made from the chat).
 *
 * MICRO-PT95 (E.D., 22 Dec 2026) · em-academy is PRIVATE: EMStudio downloads
 * nothing from it. The catalogue and the packages move to the PUBLIC
 * repository `ExtendedMatrix/em-training`: `catalogo.json` on its branch
 * `main`, the packages as the assets of a release tagged
 * `training-YYYY-MM-DD` (never «latest»: a release with one path does not
 * break the others). Each entry carries its package's `sha256`: the bridge
 * checks the download against it and says so when it does not match. When the
 * catalogue does not answer the window says it in one line and its «Download»
 * buttons do not pretend: they are off.
 */
import { tn } from "./i18n";

export type Txt2 = { it?: string; en?: string };
export interface CatalogueEntry {
  id: string;
  title: Txt2;
  em?: string;
  lessons?: number;
  /** where the `.emtraining` is downloaded from (a release with its tag) */
  url: string;
  /** MICRO-PT95 · the package's sha256: the download is checked against it */
  sha256?: string;
  /** MICRO-PT95 · the release that carries it (`training-YYYY-MM-DD`) */
  release?: string;
}
export interface KnownPath {
  id: string;
  title: Txt2;
  lessons: number;
  /** an address (reopens with a click) or a file name (asks for the file) */
  source: string;
  when: string;
  /** MICRO-PT95 · the catalogue's sha256 of a package downloaded from it */
  sha256?: string;
}

/** the site's catalogue (StratiGraph Academy, the em-academy courses) */
export const TRAINING_SITE = "https://academy.stratigraph-eccch.eu";
/** the public repository of the training paths (MICRO-PT95) */
export const TRAINING_REPOSITORY = "ExtendedMatrix/em-training";
/** the catalogue an app reads: em-training's `catalogo.json` on `main`,
 *  written by em-academy's `impacchetta.py --pubblica` (MICRO-PT95) */
export const TRAINING_CATALOGUE_URL = `https://raw.githubusercontent.com/${TRAINING_REPOSITORY}/main/catalogo.json`;
/** the release of the packages carried here (the tag, never «latest») */
export const TRAINING_RELEASE_TAG = "training-2026-12-23";
export const TRAINING_RELEASE = `https://github.com/${TRAINING_REPOSITORY}/releases/download/${TRAINING_RELEASE_TAG}`;

/** the paths of em-training's catalogue on 23 Dec 2026, as `impacchetta.py
 *  --pubblica --data 2026-12-23` writes them (same lessons and date, same bytes):
 *  MICRO-PT108, the ABC of PT105 and PT107, in a form the engine of PT95
 *  (dev.217, dev.218) reads too */
export const TRAINING_CATALOGUE: readonly CatalogueEntry[] = [
  { id: "vr2dch-2027", title: { it: "Extended Matrix, l'ABC", en: "Extended Matrix, the ABC" }, em: "1.6", lessons: 4,
    url: `${TRAINING_RELEASE}/vr2dch-2027.emtraining`, release: TRAINING_RELEASE_TAG,
    sha256: "c41c9095e0ef575b2aa782035aad4f9efe4442724b51ea8d9bb474785fd0cabf" },
];

const KNOWN_KEY = "emstudio.training.known";

function store(): Storage | null {
  try { return typeof localStorage !== "undefined" ? localStorage : null; } catch { return null; }
}

export function knownPaths(): KnownPath[] {
  try {
    const v = JSON.parse(store()?.getItem(KNOWN_KEY) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is KnownPath => !!x && typeof (x as KnownPath).id === "string") : [];
  } catch {
    return [];
  }
}

/** a path opened: first in the list (one entry per path, the last source wins) */
export function rememberPath(p: Omit<KnownPath, "when">, when: Date = new Date()): void {
  const rest = knownPaths().filter((x) => x.id !== p.id);
  try { store()?.setItem(KNOWN_KEY, JSON.stringify([{ ...p, when: when.toISOString().slice(0, 10) }, ...rest].slice(0, 30))); } catch { /* */ }
}

export function isAddress(source: string): boolean {
  return /^https?:\/\//i.test(source);
}

/** a catalogue as em-academy would publish it: `{paths: [{id, title, em, lessons, url}]}` */
export function catalogueOf(raw: unknown): CatalogueEntry[] | null {
  const r = raw as { paths?: unknown } | null;
  if (!r || !Array.isArray(r.paths)) return null;
  const out: CatalogueEntry[] = [];
  for (const p of r.paths as Array<Record<string, unknown>>) {
    if (!p || typeof p.id !== "string" || typeof p.url !== "string") continue;
    out.push({ id: p.id, title: (p.title ?? {}) as Txt2, em: typeof p.em === "string" ? p.em : undefined,
      lessons: typeof p.lessons === "number" ? p.lessons : undefined, url: p.url,
      sha256: typeof p.sha256 === "string" && /^[0-9a-f]{64}$/i.test(p.sha256) ? p.sha256.toLowerCase() : undefined,
      release: typeof p.release === "string" ? p.release : undefined });
  }
  return out;
}

/** the online catalogue; when it does not answer, `unreachable` with the
 *  paths carried here (shown, not downloadable) and why */
export async function fetchCatalogue(timeoutMs = 4000, url = TRAINING_CATALOGUE_URL):
    Promise<{ from: "online"; paths: CatalogueEntry[] } | { from: "unreachable"; paths: CatalogueEntry[]; why: string }> {
  let why = "";
  try {
    const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : 0;
    const res = await fetch(url, { signal: ctl?.signal, cache: "no-store" });
    if (timer) clearTimeout(timer);
    if (res.ok) {
      const c = catalogueOf(await res.json());
      if (c && c.length) return { from: "online", paths: c };
      why = "no paths";
    } else why = `HTTP ${res.status}`;
  } catch (e) { why = e instanceof Error ? (e.name === "AbortError" ? "timeout" : e.message) : String(e); }
  return { from: "unreachable", paths: [...TRAINING_CATALOGUE], why };
}

export interface TrainingWindowInput {
  t: (k: string, v?: Record<string, string | number>) => string;
  lang: "it" | "en";
  known: KnownPath[];
  /** lessons done on this computer, by path */
  done: (pathId: string) => number;
  /** MICRO-PT110 · `node`: the online catalogue did not answer, the node's copy did (`takenAt`) */
  catalogue: { from: "online" | "unreachable" | "asking" | "node"; paths: CatalogueEntry[]; why?: string; takenAt?: string };
  /** an address to open; `sha256` = the catalogue's, checked by the bridge */
  openAddress: (url: string, source: string, sha256?: string) => void;
  openFile: () => void;
  openDialog: () => void;
  site: () => void;
  close: () => void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function titleIn(x: Txt2, lang: "it" | "en", id: string): string {
  return x[lang] || x.en || x.it || id;
}

/** the two columns, into `host` (emptied) */
export function renderTrainingWindow(host: HTMLElement, a: TrainingWindowInput): void {
  host.textContent = "";
  host.dataset.trainingWindow = "1";
  const head = el("div", "trw-head");
  head.appendChild(el("h2", "trw-title", a.t("pt92.trw.title")));
  const x = el("button", "trw-close", "×");
  x.type = "button";
  x.title = a.t("pt92.trw.close");
  x.dataset.trwClose = "1";
  x.addEventListener("click", () => a.close());
  head.appendChild(x);
  host.appendChild(head);
  const cols = el("div", "trw-cols");
  // LEFT · the paths in the app
  const left = el("section", "trw-col");
  left.dataset.trwCol = "app";
  left.appendChild(el("h3", "trw-col-title", a.t("pt92.trw.inApp")));
  if (!a.known.length) left.appendChild(el("p", "trw-empty", a.t("pt92.trw.inAppNone")));
  for (const k of a.known) {
    const row = el("div", "trw-row");
    row.dataset.trwKnown = k.id;
    const name = el("div", "trw-name", titleIn(k.title, a.lang, k.id));
    const done = Math.min(a.done(k.id), k.lessons);
    const meta = el("div", "trw-meta", [tn("pt92.trw.progress", k.lessons, { done }, a.t), k.when].join(" · "));
    const go = el("button", "insp-btn trw-go", isAddress(k.source) ? a.t("pt92.trw.open") : a.t("pt92.trw.openFile"));
    go.type = "button";
    go.title = k.source;
    go.dataset.trwOpen = k.id;
    go.addEventListener("click", () => { if (isAddress(k.source)) a.openAddress(k.source, k.source, k.sha256); else a.openFile(); });
    row.append(name, meta, go);
    left.appendChild(row);
  }
  const more = el("div", "trw-more");
  const f = el("button", "insp-btn", a.t("pt92.trw.fromFile"));
  f.type = "button";
  f.dataset.trwFromFile = "1";
  f.addEventListener("click", () => a.openFile());
  const u = el("button", "insp-btn", a.t("pt92.trw.fromAddress"));
  u.type = "button";
  u.dataset.trwFromAddress = "1";
  u.addEventListener("click", () => a.openDialog());
  more.append(f, u);
  left.appendChild(more);
  // RIGHT · em-academy's catalogue
  const right = el("section", "trw-col");
  right.dataset.trwCol = "catalogue";
  right.appendChild(el("h3", "trw-col-title", a.t("pt92.trw.catalogue")));
  const off = a.catalogue.from !== "online" && a.catalogue.from !== "node";
  const src = el("p", "trw-src", a.catalogue.from === "asking" ? a.t("pt92.trw.asking")
    : a.catalogue.from === "online" ? a.t("pt92.trw.fromOnline")
    : a.catalogue.from === "node" ? a.t("pt110.trw.desktopFromNode", { date: a.catalogue.takenAt || "—" })
    : a.t("pt95.trw.unreachable", { why: a.catalogue.why || "—" }));
  src.dataset.trwFrom = a.catalogue.from;
  right.appendChild(src);
  const knownIds = new Set(a.known.map((k) => k.id));
  for (const p of a.catalogue.paths) {
    const row = el("div", "trw-row");
    row.dataset.trwPath = p.id;
    row.appendChild(el("div", "trw-name", titleIn(p.title, a.lang, p.id)));
    const bits = [p.id, p.em ? `EM ${p.em}` : "", p.lessons ? tn("pt92.trw.lessons", p.lessons, undefined, a.t) : "", knownIds.has(p.id) ? a.t("pt92.trw.already") : ""];
    row.appendChild(el("div", "trw-meta", bits.filter(Boolean).join(" · ")));
    const dl = el("button", "insp-btn trw-go", a.t("pt92.trw.download"));
    dl.type = "button";
    dl.dataset.trwDownload = p.id;
    // MICRO-PT95 · the catalogue not answering: the button does not pretend
    dl.disabled = off;
    dl.title = off ? a.t(a.catalogue.from === "asking" ? "pt92.trw.asking" : "pt95.trw.downloadOff") : a.t("pt92.trw.downloadTitle", { url: p.url });
    dl.addEventListener("click", () => { if (!dl.disabled) a.openAddress(p.url, p.url, p.sha256); });
    row.appendChild(dl);
    right.appendChild(row);
  }
  const site = el("a", "trw-site", a.t("pt92.trw.site"));
  site.href = TRAINING_SITE;
  site.dataset.trwSite = "1";
  site.addEventListener("click", (e) => { e.preventDefault(); a.site(); });
  right.appendChild(site);
  cols.append(left, right);
  host.appendChild(cols);
}

/**
 * MICRO-PT110 · THE WEB'S WINDOW: one column, the paths that ARE there (the
 * node's copy), each with its title, its lessons, its progress in this browser
 * and ONE button, «Start» or «Continue». No «Download», no «computer», no
 * «From a file…» in front: opening a package of one's own is a small line at
 * the bottom. A discreet line says where the paths come from and of when the
 * copy is; a node before the contract is said in one line, and the buttons do
 * not pretend.
 */
export type WebState = "asking" | "node" | "old" | "none" | "unreachable";
export interface TrainingWebInput {
  t: (k: string, v?: Record<string, string | number>) => string;
  lang: "it" | "en";
  known: KnownPath[];
  done: (pathId: string) => number;
  state: WebState;
  /** the node's paths (state `node`), else the ones this version knows */
  paths: Array<CatalogueEntry & { newer?: { release?: string; sha256?: string } }>;
  /** the copy's date, already in words */
  takenAt?: string;
  why?: string;
  start: (p: CatalogueEntry) => void;
  openFile: () => void;
  site: () => void;
  close: () => void;
}

export function renderTrainingWeb(host: HTMLElement, a: TrainingWebInput): void {
  host.textContent = "";
  host.dataset.trainingWindow = "1";
  host.dataset.trwWeb = "1";
  const head = el("div", "trw-head");
  head.appendChild(el("h2", "trw-title", a.t("pt92.trw.title")));
  const x = el("button", "trw-close", "×");
  x.type = "button";
  x.title = a.t("pt92.trw.close");
  x.dataset.trwClose = "1";
  x.addEventListener("click", () => a.close());
  head.appendChild(x);
  host.appendChild(head);
  const col = el("section", "trw-col trw-web");
  col.dataset.trwCol = "web";
  const live = a.state === "node";
  const line = el("p", "trw-src", a.state === "asking" ? a.t("pt110.trw.asking")
    : live ? a.t("pt110.trw.fromNode", { date: a.takenAt || "—" })
    : a.state === "old" ? a.t("pt110.trw.nodeOld")
    : a.state === "none" ? a.t("pt110.trw.noNode")
    : a.t("pt110.trw.nodeDown", { why: a.why || "—" }));
  line.dataset.trwFrom = a.state;
  col.appendChild(line);
  const newer = a.paths.filter((p) => p.newer);
  if (live && newer.length) {
    const n = el("p", "trw-src trw-newer", a.t("pt110.trw.newer", { release: newer.map((p) => p.newer?.release || "—").join(", ") }));
    n.dataset.trwNewer = newer.map((p) => p.id).join(",");
    col.appendChild(n);
  }
  const knownById = new Map(a.known.map((k) => [k.id, k]));
  for (const p of a.paths) {
    const row = el("div", "trw-row");
    row.dataset.trwPath = p.id;
    row.appendChild(el("div", "trw-name", titleIn(p.title, a.lang, p.id)));
    const n = p.lessons ?? knownById.get(p.id)?.lessons ?? 0;
    const done = Math.min(a.done(p.id), n || Infinity);
    // MICRO-PT119 · one count, not two («4 lessons · 0 of 4 lessons»): the lessons until one is done, then the progress
    const bits = [n ? (done > 0 ? tn("pt92.trw.progress", n, { done }, a.t) : tn("pt92.trw.lessons", n, undefined, a.t)) : ""];
    row.appendChild(el("div", "trw-meta", bits.filter(Boolean).join(" · ")));
    const go = el("button", "insp-btn trw-go trw-start", a.t(done > 0 || knownById.has(p.id) ? "pt110.trw.continue" : "pt110.trw.start"));
    go.type = "button";
    go.dataset.trwStart = p.id;
    go.disabled = !live;
    if (!live) go.title = a.t(a.state === "asking" ? "pt110.trw.asking" : "pt110.trw.startOff");
    go.addEventListener("click", () => { if (!go.disabled) a.start(p); });
    row.appendChild(go);
    col.appendChild(row);
  }
  // the paths opened here from a package of one's own: asked again from their file
  for (const k of a.known) {
    if (a.paths.some((p) => p.id === k.id) || isAddress(k.source)) continue;
    const row = el("div", "trw-row");
    row.dataset.trwKnown = k.id;
    row.appendChild(el("div", "trw-name", titleIn(k.title, a.lang, k.id)));
    row.appendChild(el("div", "trw-meta", tn("pt92.trw.progress", k.lessons, { done: Math.min(a.done(k.id), k.lessons) }, a.t)));
    const go = el("button", "insp-btn trw-go", a.t("pt92.trw.openFile"));
    go.type = "button";
    go.dataset.trwOpen = k.id;
    go.addEventListener("click", () => a.openFile());
    row.appendChild(go);
    col.appendChild(row);
  }
  const foot = el("div", "trw-web-foot");
  const own = el("button", "trw-own", a.t("pt110.trw.ownPackage"));
  own.type = "button";
  own.dataset.trwOwnFile = "1";
  own.addEventListener("click", () => a.openFile());
  const site = el("a", "trw-site", a.t("pt92.trw.site"));
  site.href = TRAINING_SITE;
  site.dataset.trwSite = "1";
  site.addEventListener("click", (e) => { e.preventDefault(); a.site(); });
  foot.append(own, site);
  col.appendChild(foot);
  host.appendChild(col);
}
