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
 */

export type Txt2 = { it?: string; en?: string };
export interface CatalogueEntry {
  id: string;
  title: Txt2;
  em?: string;
  lessons?: number;
  /** where the `.emtraining` is downloaded from */
  url: string;
}
export interface KnownPath {
  id: string;
  title: Txt2;
  lessons: number;
  /** an address (reopens with a click) or a file name (asks for the file) */
  source: string;
  when: string;
}

/** the site's catalogue (StratiGraph Academy, the em-academy courses) */
export const TRAINING_SITE = "https://academy.stratigraph-eccch.eu";
/** the catalogue an app reads: em-academy's `training/catalogo.json`, written
 *  by `impacchetta.py` (MICRO-PT93). Its branch is `master` (the repository's
 *  default, origin/HEAD on 22 Dec 2026), not `main` as PT92 had guessed */
export const TRAINING_CATALOGUE_URL = "https://raw.githubusercontent.com/zalmoxes-laran/em-academy/master/training/catalogo.json";
/** where a path's package is downloaded from (a release of em-academy) */
export const TRAINING_RELEASE = "https://github.com/zalmoxes-laran/em-academy/releases/latest/download";

/** the paths of em-academy `training/percorsi/` (21 Dec 2026) */
export const TRAINING_CATALOGUE: readonly CatalogueEntry[] = [
  { id: "vr2dch-2027", title: { it: "Extended Matrix, l'ABC", en: "Extended Matrix, the ABC" }, em: "1.6", lessons: 4,
    url: `${TRAINING_RELEASE}/vr2dch-2027.emtraining` },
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
      lessons: typeof p.lessons === "number" ? p.lessons : undefined, url: p.url });
  }
  return out;
}

/** the online catalogue, else the one carried here (`from` says which) */
export async function fetchCatalogue(timeoutMs = 4000): Promise<{ from: "online" | "carried"; paths: CatalogueEntry[] }> {
  try {
    const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : 0;
    const res = await fetch(TRAINING_CATALOGUE_URL, { signal: ctl?.signal, cache: "no-store" });
    if (timer) clearTimeout(timer);
    if (res.ok) {
      const c = catalogueOf(await res.json());
      if (c && c.length) return { from: "online", paths: c };
    }
  } catch { /* offline, or not published */ }
  return { from: "carried", paths: [...TRAINING_CATALOGUE] };
}

export interface TrainingWindowInput {
  t: (k: string, v?: Record<string, string | number>) => string;
  lang: "it" | "en";
  known: KnownPath[];
  /** lessons done on this computer, by path */
  done: (pathId: string) => number;
  catalogue: { from: "online" | "carried" | "asking"; paths: CatalogueEntry[] };
  openAddress: (url: string, source: string) => void;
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
    const meta = el("div", "trw-meta", [a.t("pt92.trw.progress", { done, n: k.lessons }), k.when].join(" · "));
    const go = el("button", "insp-btn trw-go", isAddress(k.source) ? a.t("pt92.trw.open") : a.t("pt92.trw.openFile"));
    go.type = "button";
    go.title = k.source;
    go.dataset.trwOpen = k.id;
    go.addEventListener("click", () => { if (isAddress(k.source)) a.openAddress(k.source, k.source); else a.openFile(); });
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
  const src = el("p", "trw-src", a.catalogue.from === "asking" ? a.t("pt92.trw.asking")
    : a.catalogue.from === "online" ? a.t("pt92.trw.fromOnline") : a.t("pt92.trw.fromCarried"));
  src.dataset.trwFrom = a.catalogue.from;
  right.appendChild(src);
  const knownIds = new Set(a.known.map((k) => k.id));
  for (const p of a.catalogue.paths) {
    const row = el("div", "trw-row");
    row.dataset.trwPath = p.id;
    row.appendChild(el("div", "trw-name", titleIn(p.title, a.lang, p.id)));
    const bits = [p.id, p.em ? `EM ${p.em}` : "", p.lessons ? a.t("pt92.trw.lessons", { n: p.lessons }) : "", knownIds.has(p.id) ? a.t("pt92.trw.already") : ""];
    row.appendChild(el("div", "trw-meta", bits.filter(Boolean).join(" · ")));
    const dl = el("button", "insp-btn trw-go", a.t("pt92.trw.download"));
    dl.type = "button";
    dl.title = a.t("pt92.trw.downloadTitle", { url: p.url });
    dl.dataset.trwDownload = p.id;
    dl.addEventListener("click", () => a.openAddress(p.url, p.url));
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
