/**
 * MICRO-U-VOCABOLARI-COME-FONT (E.D., 18 Nov 2026) · the vocabularies in the
 * page: what this machine has installed (asked of the bridge, never read from
 * the disk), the window «Vocabolari», the sign beside a controlled value in the
 * Inspector and the guided link «Collega a vocabolario…».
 *
 * Nothing here knows `main.ts`: the host (`VocabHost`) gives the bridge, the
 * file, the store's writes and the words. The logic of the double value is
 * `vocab-terms.ts`; the folder and the index are s3Dgraphy's
 * (`authorities.packages`, through the bridge's /vocab/* routes).
 */
import {
  RULE_MISSING, labelIn, qualeOf, sameText, termOf, valueLabel,
  type AlignedConcept, type ConceptEntry, type Term, type ValueLabel, type VocabSection, type VocabSummary,
} from "./vocab-terms";

/** what the bridge answers for one URI (/vocab/concepts) */
type Looked = { concept: ConceptEntry; vocab: VocabSummary; aligned?: AlignedConcept[] };

export interface Candidate {
  uri: string;
  label: string;
  lang: string;
  match: "exact" | "close";
  vocabulary: string;
  version?: string;
  attribution?: string;
  tier?: string;
  broader?: string[];
  /** MICRO-PT72 · a package's vocabulary (`package`, its id) or an authority */
  origin?: "package" | "authority";
  package?: string | null;
}

export interface VocabHost {
  t(key: string, vars?: Record<string, string>): string;
  /** the interface language (the label shown) */
  lang(): string;
  bridge(): Promise<string>;
  toast(msg: string): void;
  /** the open file's declaration and whether its terms travel in it */
  file(): { name: string; vocabularies: VocabSection | null } | null;
  setEmbed(on: boolean): void;
  /** the live nodes of the graph shown */
  nodes(): Array<{ id: string; node_type?: string; name?: unknown; description?: unknown; data?: Record<string, unknown> | null }>;
  /** write terms on nodes: ONE undo step, a line in the Log */
  link(nodeIds: string[], term: Term, message: string): void;
  /** the vocabularies changed (installed / removed): warnings and labels again */
  changed(): void;
  /** a .emvocab.zip chosen by the person, as bytes (null: none) */
  pickZip(doc: Document): Promise<Uint8Array | null>;
  /** any file chosen by the person (`accept` as an <input type=file>), as bytes (MICRO-PL02) */
  pickFile?(doc: Document, accept: string): Promise<Uint8Array | null>;
  /** open an address outside the page (a vocabulary's terms of use) */
  openExternal?(url: string): void;
  /** a line in the Log */
  log?(msg: string): void;
  /** the StratiGraph node's base (`<hub>`), when one is configured: the READ routes
   *  are asked there (`<hub>/v1/vocab/*`) when the bridge does not answer — the web
   *  page without a bridge (MICRO-PL02; the node serves tiers A/B only) */
  nodeBase?(): string | null;
  /** the page's own dialog with a body of ours */
  dialog(o: { title: string; body: HTMLElement; ok: string; kind: string; notice?: boolean }): Promise<boolean>;
  /** the central catalogue's address (settings), default the release of ExtendedMatrix/vocabularies */
  catalogUrl(): string;
  /** the StratiGraph node's catalogue, when one is configured */
  nodeCatalogUrl(): string | null;
}

/** what the page knows of the machine's vocabularies */
export class VocabState {
  installed: VocabSummary[] | null = null;
  dir = "";
  error: string | null = null;
  /** MICRO-PL02 · the alignments installed here and the manager's last decisions */
  alignments: Array<{ name: string; rows: number; verified: number }> = [];
  log: Array<Record<string, unknown>> = [];
  private concepts = new Map<string, Looked | null>();
  private asking = new Set<string>();
  rev = 0;
  constructor(private host: VocabHost) {}

  installedIds(): Set<string> | null {
    return this.installed ? new Set(this.installed.filter((s) => s.status === "ready").map((s) => s.id)) : null;
  }
  installedMap(): Map<string, VocabSummary> {
    return new Map((this.installed ?? []).map((s) => [s.id, s]));
  }
  conceptMap(): Map<string, ConceptEntry> {
    const m = new Map<string, ConceptEntry>();
    for (const [k, v] of this.concepts) if (v) m.set(k, v.concept);
    return m;
  }
  lookup = (uri: string): Looked | null => this.concepts.get(uri) ?? null;

  /** where the read routes answered last: the bridge, or the node (`from`) */
  from: "bridge" | "node" = "bridge";
  private async get<T>(path: string): Promise<T | null> {
    const ask = async (base: string): Promise<T | null> => {
      const r = await fetch(`${base}${path}`, { cache: "no-store" });
      const j = await r.json() as T & { ok?: boolean; error?: string };
      if (!r.ok || j.ok === false) { this.error = j.error ?? `HTTP ${r.status}`; return null; }
      return j;
    };
    try {
      const got = await ask(await this.host.bridge());
      this.from = "bridge";
      return got;
    } catch (e) {
      this.error = String(e);
      const node = this.host.nodeBase?.();
      if (!node) return null;
      try {
        const got = await ask(`${node.replace(/\/$/, "")}/v1`);
        this.from = "node";
        return got;
      } catch (e2) { this.error = String(e2); return null; }
    }
  }
  async post<T>(path: string, body: unknown): Promise<T | null> {
    try {
      const r = await fetch(`${await this.host.bridge()}${path}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json() as T & { ok?: boolean; error?: string };
      if (!r.ok || j.ok === false) { this.error = j.error ?? `HTTP ${r.status}`; return null; }
      this.error = null;
      return j;
    } catch (e) { this.error = String(e); return null; }
  }

  async refresh(): Promise<void> {
    const j = await this.get<{ installed: VocabSummary[]; dir: string }>("/vocab/installed");
    if (j) { this.installed = j.installed; this.dir = j.dir; this.error = null; }
    if (j) {
      const a = await this.get<{ alignments: VocabState["alignments"] }>("/vocab/alignments");
      this.alignments = a?.alignments ?? [];
      const l = await this.get<{ log: VocabState["log"] }>("/vocab/log?limit=20");
      this.log = l?.log ?? [];
      this.error = null;
    }
    this.concepts.clear();
    this.rev++;
    await this.prefetch();
    this.host.changed();
  }

  /** the concepts of the terms on the graph shown, asked once */
  async prefetch(): Promise<void> {
    const want = [...new Set(this.host.nodes().map((n) => termOf(n)?.concept).filter((u): u is string => !!u))]
      .filter((u) => !this.concepts.has(u) && !this.asking.has(u));
    if (!want.length || !this.installed) return;
    want.forEach((u) => this.asking.add(u));
    for (let i = 0; i < want.length; i += 40) {
      const part = want.slice(i, i + 40);
      const j = await this.get<{ concepts: Record<string, Looked> }>(
        `/vocab/concepts?${part.map((u) => `uri=${encodeURIComponent(u)}`).join("&")}`);
      for (const u of part) { this.concepts.set(u, j?.concepts[u] ?? null); this.asking.delete(u); }
    }
    this.rev++;
    this.host.changed();
  }

  async search(text: string, lang: string, serves: string | null): Promise<Candidate[]> {
    const q = new URLSearchParams({ text, lang, limit: "12" });
    if (serves) q.set("serves", serves);
    const j = await this.get<{ candidates: Candidate[] }>(`/vocab/search?${q}`);
    return j?.candidates ?? [];
  }

  label(n: Parameters<typeof valueLabel>[0]): ValueLabel {
    return valueLabel(n, this.host.lang(), this.lookup, this.host.file()?.vocabularies ?? null);
  }
}

// ── the sign beside a value (Inspector) ─────────────────────────────────────

/** «◆ calcare · iccd-ra-materia» — or «◇ non controllato» with its gesture */
export function valueTermEl(doc: Document, host: VocabHost, state: VocabState,
                            node: Parameters<typeof valueLabel>[0] & { id: string },
                            controlled: boolean, openLink: (id: string) => void,
                            openVocabularies?: () => void): HTMLElement | null {
  const t = host.t;
  const term = termOf(node);
  if (!term && !controlled) return null;
  const row = doc.createElement("div");
  row.className = "vt-row";
  row.dataset.valueTerm = node.id;
  const sign = doc.createElement("span");
  sign.className = "vt-sign";
  const words = doc.createElement("span");
  words.className = "vt-words";
  if (term) {
    const lab = state.label(node);
    row.dataset.state = lab.missingVocabulary ? "missing" : "linked";
    sign.textContent = "◆";
    words.textContent = lab.missingVocabulary
      ? t("vt.missing", { label: lab.text, v: term.vocabulary ?? "?" })
      : t("vt.linked", { label: lab.text, lang: lab.lang ?? "", v: lab.vocabulary ?? term.vocabulary ?? "" });
    row.title = [t("vt.code", { uri: term.concept }),
      term.label ? t("vt.written", { label: term.label, lang: term.lang || "?" }) : "",
      term.version ? t("vt.version", { v: term.version }) : "",
      lab.via ? t("vt.via", { v: lab.via.vocabulary, match: lab.via.match }) : "",
      lab.attribution ?? "", lab.via?.attribution ?? ""].filter(Boolean).join("\n");
    if (lab.via) row.dataset.via = lab.via.vocabulary;
    if (lab.attribution) {
      const a = doc.createElement("div");
      a.className = "vt-attr";
      a.textContent = lab.attribution;
      row.append(sign, words, a);
    } else row.append(sign, words);
  } else {
    row.dataset.state = "uncontrolled";
    sign.textContent = "◇";
    words.textContent = t("vt.uncontrolled");
    row.title = t("vt.uncontrolledTip");
    const b = doc.createElement("button");
    b.type = "button";
    b.className = "tv-act";
    b.dataset.vtLink = node.id;
    b.textContent = t("vt.link");
    b.addEventListener("click", () => openLink(node.id));
    row.append(sign, words, b);
  }
  // MICRO-SEG29 · from the Inspector's picker to the vocabularies themselves
  // (Preferences ▸ Vocabularies; it was the window of Tools ▸ Vocabularies…)
  if (openVocabularies) {
    const e = doc.createElement("button");
    e.type = "button";
    e.className = "tv-act vt-edit";
    e.dataset.vtEdit = node.id;
    e.textContent = t("vt.editVocab");
    e.title = t("vt.editVocabTitle");
    e.addEventListener("click", (ev) => { ev.stopPropagation(); openVocabularies(); });
    row.appendChild(e);
  }
  return row;
}

// ── «Collega a vocabolario…» ────────────────────────────────────────────────

/** The guided link: the candidates the installed vocabularies propose for
 *  the text (exact before close, in the text's language), the person chooses
 *  one or refuses; for this value or for every value with the same text (how
 *  many, said). Nothing is written without that choice. */
export async function linkDialog(host: VocabHost, state: VocabState, nodeId: string,
                                 textLang: string): Promise<boolean> {
  const t = host.t;
  const nodes = host.nodes();
  const node = nodes.find((n) => n.id === nodeId);
  if (!node) return false;
  const text = String((node.data && "value" in (node.data ?? {}) ? node.data!.value : node.description) ?? "").trim();
  const same = sameText(nodes, node);
  const name = String(node.name ?? "");
  const cands = await state.search(text, textLang, qualeOf(name));
  const doc = document;
  const body = doc.createElement("div");
  body.className = "vl-body";
  body.dataset.vocabLink = nodeId;
  const lead = doc.createElement("p");
  lead.textContent = t("vl.lead", { name, text });
  body.appendChild(lead);
  if (!cands.length) {
    const p = doc.createElement("p");
    p.className = "vl-none";
    p.textContent = state.installed && state.installed.length ? t("vl.none") : t("vl.noneInstalled");
    body.appendChild(p);
    await host.dialog({ title: t("vl.title"), body, ok: t("vl.close"), kind: "vocab-link", notice: true });
    return false;
  }
  const list = doc.createElement("div");
  list.className = "vl-list";
  list.setAttribute("role", "radiogroup");
  cands.forEach((c, i) => {
    const lab = doc.createElement("label");
    lab.className = "vl-cand";
    lab.dataset.match = c.match;
    const r = doc.createElement("input");
    r.type = "radio"; r.name = "vl-cand"; r.value = String(i); r.dataset.vlCand = c.uri;
    if (i === 0) r.checked = true;
    const w = doc.createElement("span");
    w.className = "vl-w";
    w.textContent = `${c.label}${c.lang ? ` (${c.lang})` : ""}`;
    const m = doc.createElement("span");
    m.className = `vl-m ${c.match}`;
    m.textContent = t(`vl.match.${c.match}`);
    const v = doc.createElement("span");
    v.className = "vl-v";
    v.textContent = `${c.vocabulary} ${c.version ?? ""}`.trim();
    v.title = `${c.uri}\n${c.attribution ?? ""}`;
    lab.append(r, w, m, v);
    list.appendChild(lab);
  });
  body.appendChild(list);
  const scope = doc.createElement("div");
  scope.className = "vl-scope";
  const one = doc.createElement("label");
  const r1 = doc.createElement("input"); r1.type = "radio"; r1.name = "vl-scope"; r1.value = "one"; r1.checked = true;
  one.append(r1, ` ${t("vl.one")}`);
  const all = doc.createElement("label");
  const r2 = doc.createElement("input"); r2.type = "radio"; r2.name = "vl-scope"; r2.value = "all"; r2.dataset.vlAll = String(same.length);
  all.append(r2, ` ${t("vl.all", { n: String(same.length), text })}`);
  if (same.length < 2) { r2.disabled = true; all.classList.add("dim"); }
  scope.append(one, all);
  body.appendChild(scope);
  const note = doc.createElement("p");
  note.className = "vl-note";
  note.textContent = t("vl.note");
  body.appendChild(note);
  const ok = await host.dialog({ title: t("vl.title"), body, ok: t("vl.ok"), kind: "vocab-link" });
  if (!ok) return false;
  const pick = cands[Number(body.querySelector<HTMLInputElement>("input[name=vl-cand]:checked")?.value ?? 0)];
  const toAll = body.querySelector<HTMLInputElement>("input[name=vl-scope]:checked")?.value === "all";
  const ids = toAll ? same.map((n) => String(n.id)) : [nodeId];
  // an EXACT candidate is the same word: its language is the word's (a lone
  // «Limestone» says no language of its own); else the language guessed
  const lang = pick.match === "exact" && pick.lang ? pick.lang : textLang;
  const term: Term = { concept: pick.uri, label: text, lang, vocabulary: pick.vocabulary,
                       ...(pick.version ? { version: pick.version } : {}) };
  host.link(ids, term, t("vl.done", { n: String(ids.length), text, label: pick.label, v: pick.vocabulary }));
  return true;
}

// ── the window «Vocabolari» ─────────────────────────────────────────────────

const trTitle = (s: VocabSummary, lang: string): string =>
  (s.title && (s.title[lang] ?? s.title.en ?? Object.values(s.title)[0])) || s.id;

/** MICRO-UX6 (E.D., 2 Dec 2026, p.62–63: «non possiamo avere un sistema simile a
 *  quello delle estensioni? con depositi?», «Install va in alto», «non posso
 *  installare tutto il vocabolario?») · the page has the Extensions' form: a head
 *  with the repository and the install gestures, a search, All · Installed ·
 *  Available, one row per vocabulary, a status line. What a repository offers is
 *  asked only on a gesture (the page never goes to the network by itself) and
 *  each package is installed WHOLE, by its own button. */
let vocShow: "all" | "installed" | "available" = "all";
let vocSearch = "";
let vocRepo: "central" | "node" = "central";
let vocRoot: HTMLElement | null = null;
type CatalogPkg = { id: string; url: string; version: string; tier?: string; title?: Record<string, string>; bytes?: number;
  languages?: string[]; license?: string; attribution?: string; snapshot_date?: string; serves?: string[] };
/** the repositories' catalogues asked in this session, by address */
const vocCatalogs = new Map<string, { packages: CatalogPkg[] | null; error: string | null; asking: boolean }>();

/** The window's content, rebuilt whole on every change. */
export function vocabContent(doc: Document, host: VocabHost, state: VocabState): HTMLElement {
  const t = host.t;
  const lang = host.lang();
  const root = doc.createElement("div");
  root.className = "voc-root ext-page voc-page";
  /** MICRO-PT149 · how a vocabulary asks to be cited: its publisher's words, as they
   *  are, in their own language whatever the interface's (a citation is not translated) */
  const citation = (words: string, id: string): HTMLElement => {
    const c = el("div", "vt-attr ext-row-sub", words);
    c.dataset.citation = id;
    c.translate = false;
    return c;
  };
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", txt?: string): HTMLElementTagNameMap[K] => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  };
  const h = (txt: string): HTMLElement => el("div", "ext-eyebrow voc-eyebrow", txt);
  const btn = (txt: string, key: string, fn: () => void, tip = "", cls = ""): HTMLButtonElement => {
    const b = el("button", cls, txt);
    b.type = "button"; b.dataset.vw = key;
    if (tip) b.title = tip;
    b.addEventListener("click", (e) => { e.stopPropagation(); fn(); });
    return b;
  };
  const busy = async (fn: () => Promise<unknown>, done: string): Promise<void> => {
    const r = await fn();
    if (r) { host.toast(done); await state.refresh(); }
    else host.toast(t("vw.failed", { why: state.error ?? "?" }));
  };
  // the page drawn LAST (a later answer — the repository's list — must repaint
  // it, not the one its button was in, already replaced)
  vocRoot = root;
  const repaint = (focusSearch = false): void => {
    const cur = vocRoot;
    if (!cur?.isConnected) return;
    const top = cur.querySelector(".ext-scroll")?.scrollTop ?? 0;
    const next = vocabContent(doc, host, state);
    cur.replaceWith(next);
    next.querySelector(".ext-scroll")?.scrollTo({ top });
    if (focusSearch) {
      const i = next.querySelector<HTMLInputElement>("[data-vw-search]");
      i?.focus();
      i?.setSelectionRange(i.value.length, i.value.length);
    }
  };
  const nodeCat = host.nodeCatalogUrl();
  if (vocRepo === "node" && !nodeCat) vocRepo = "central";
  const repoUrl = vocRepo === "node" && nodeCat ? nodeCat : host.catalogUrl();
  const cat = vocCatalogs.get(repoUrl) ?? null;
  const browse = (): void => {
    vocCatalogs.set(repoUrl, { packages: cat?.packages ?? null, error: null, asking: true });
    repaint();
    void fetchCatalog(host, repoUrl).then((r) => {
      vocCatalogs.set(repoUrl, { packages: r.packages, error: r.error, asking: false });
      repaint();
    });
  };
  const match = (...words: Array<string | undefined | null>): boolean => {
    const q = vocSearch.trim().toLowerCase();
    return !q || words.some((w) => (w ?? "").toLowerCase().includes(q));
  };

  // ── the head: title, the repository, the install gestures ──
  const head = el("div", "ext-head");
  const h1 = el("div", "ext-head-row");
  h1.append(el("h3", "ext-title", t("vw.title")), el("span", "ext-sub", t("vw.subtitle")), el("span", "ext-grow"));
  const repoSel = el("select", "voc-repo-sel");
  repoSel.dataset.vw = "repo";
  repoSel.title = t("vw.repoTip");
  repoSel.setAttribute("aria-label", t("vw.repoTip"));
  for (const [v, k] of [["central", "vw.repo.central"], ["node", "vw.repo.node"]] as const) {
    if (v === "node" && !nodeCat) continue;
    const o = el("option", "", t(k));
    o.value = v;
    o.selected = vocRepo === v;
    repoSel.appendChild(o);
  }
  repoSel.addEventListener("change", () => { vocRepo = repoSel.value === "node" ? "node" : "central"; repaint(); });
  h1.appendChild(repoSel);
  h1.appendChild(btn(cat?.packages ? t("vw.browseAgain") : t("vw.browse"), "browse", browse, repoUrl));
  h1.appendChild(btn(t("vw.fromFile"), "file", () => void (async () => {
    const bytes = await host.pickZip(doc);
    if (!bytes) return;
    // an .emvocab.zip, or a community package: the bridge hands its [[data.vocabularies]] to the manager
    const r = await state.post<InstallAnswer>("/vocab/install", { zip_b64: b64(bytes) });
    if (!r) { host.toast(t("vw.failed", { why: state.error ?? "?" })); return; }
    host.toast(r.extension ? t("vw.installedFrom", { n: String((r.installed as VocabSummary[]).length), pkg: r.extension })
                           : t("vw.installedOk"));
    sayWarnings(host, r.warnings);
    await state.refresh();
  })(), t("vw.fromFileTip")));
  h1.appendChild(btn(t("vw.updates"), "updates", () => void (async () => {
    const q = new URLSearchParams({ url: repoUrl });
    const r = await fetch(`${await host.bridge()}/vocab/updates?${q}`).then((x) => x.json(), () => null) as { updates?: Array<{ id: string; url: string; available: { version: string } }> } | null;
    if (!r?.updates) { host.toast(t("vw.failed", { why: state.error ?? "?" })); return; }
    if (!r.updates.length) { host.toast(t("vw.upToDate")); return; }
    for (const u of r.updates) await busy(() => state.post("/vocab/install", { url: u.url }), t("vw.updated", { id: u.id, v: u.available.version }));
  })()));
  head.appendChild(h1);
  const h2 = el("div", "ext-head-row");
  const sl = el("label", "ext-search");
  const si = el("input");
  si.type = "search";
  si.placeholder = t("vw.searchPh");
  si.setAttribute("aria-label", t("vw.searchPh"));
  si.value = vocSearch;
  si.dataset.vwSearch = "1";
  si.addEventListener("input", () => { vocSearch = si.value; repaint(true); });
  sl.append(el("span", "ext-search-ic", "⌕"), si);
  const seg = el("div", "ext-seg");
  seg.setAttribute("role", "group");
  for (const s of ["all", "installed", "available"] as const) {
    const b = el("button", "", t(`vw.show.${s}`));
    b.type = "button";
    b.dataset.vwShow = s;
    b.setAttribute("aria-pressed", String(vocShow === s));
    b.addEventListener("click", () => { vocShow = s; repaint(); });
    seg.appendChild(b);
  }
  h2.append(sl, seg);
  head.appendChild(h2);
  root.appendChild(head);

  const scroll = el("div", "ext-scroll");
  root.appendChild(scroll);
  const have = state.installedIds();

  // ── this file: what it uses, a missing vocabulary installed WHOLE ──
  const file = host.file();
  const used = file?.vocabularies?.used ?? {};
  const ids = new Set<string>(Object.keys(used));
  for (const n of host.nodes()) { const tt = termOf(n); if (tt?.vocabulary) ids.add(tt.vocabulary); }
  const fileBox = el("div", "voc-file");
  fileBox.appendChild(h(t("vw.thisFile", { name: file?.name ?? "—" })));
  if (!ids.size) fileBox.appendChild(el("p", "voc-note", t("vw.fileNone")));
  let missingHere = 0;
  for (const id of [...ids].sort()) {
    const row = el("div", "voc-used");
    row.dataset.used = id;
    const ok = have ? have.has(id) : null;
    if (ok === false) missingHere++;
    row.dataset.state = ok === null ? "unknown" : ok ? "installed" : "missing";
    const d = used[id] as Record<string, unknown> | undefined;
    const line = el("span", "voc-used-line", t(ok === false ? "vw.usedMissing" : "vw.used", {
      id, v: String((d?.versions_used as string[] | undefined)?.join(", ") ?? d?.version ?? ""),
      n: String(d?.concepts_used ?? "") }));
    row.appendChild(line);
    if (ok === false) {
      const pkg = cat?.packages?.find((p) => p.id === id);
      const size = pkg?.bytes ? ` · ${mbOf(pkg.bytes)}` : "";
      row.appendChild(btn(t("vw.installWhole", { size }), "install-missing",
        () => void installFromCatalog(host, state, repoUrl, id), t("vw.installWholeTip", { id }), "primary"));
    }
    fileBox.appendChild(row);
  }
  const emb = el("label", "voc-embed");
  const cb = el("input");
  cb.type = "checkbox";
  cb.dataset.vw = "embed";
  cb.checked = !!file?.vocabularies?.embed;
  cb.disabled = !file;
  cb.addEventListener("change", () => host.setEmbed(cb.checked));
  emb.append(cb, ` ${t("vw.embed")}`);
  emb.title = t("vw.embedTip");
  fileBox.appendChild(emb);
  if (missingHere) fileBox.dataset.missing = String(missingHere);
  scroll.appendChild(fileBox);

  // ── installed on this machine ──
  if (vocShow !== "available") {
    const list = (state.installed ?? []).filter((s) => match(s.id, trTitle(s, lang), s.attribution));
    scroll.appendChild(h(`${t("vw.installed")} · ${state.installed?.length ?? "…"}`));
    if (state.installed === null) scroll.appendChild(el("p", "voc-note", state.error ? t("vw.noBridge", { why: state.error }) : t("vw.asking")));
    else if (!state.installed.length) scroll.appendChild(el("p", "voc-note", t("vw.none")));
    else if (!list.length) scroll.appendChild(el("p", "voc-note", t("vw.noMatch")));
    for (const s of list) scroll.appendChild(installedRow(s));
  }

  // ── available in the repository (asked on a gesture) ──
  if (vocShow !== "installed") {
    const repoName = t(vocRepo === "node" ? "vw.repo.node" : "vw.repo.central");
    const avail = el("div", "voc-avail");
    avail.dataset.vwAvail = vocRepo;
    avail.appendChild(h(t("vw.available", { repo: repoName })));
    if (!cat) {
      const p = el("p", "voc-note", t("vw.availableAsk"));
      p.appendChild(btn(t("vw.browse"), "browse-central", browse, repoUrl, "link"));
      avail.appendChild(p);
    } else if (cat.asking) avail.appendChild(el("p", "voc-note", t("vw.availableAsking")));
    else if (!cat.packages) avail.appendChild(el("p", "cw-warn", t("vw.failed", { why: cat.error ?? "?" })));
    else {
      const inst = state.installedMap();
      const rows = cat.packages.filter((p) => match(p.id, p.title?.[lang] ?? p.title?.en, p.attribution));
      if (!rows.length) avail.appendChild(el("p", "voc-note", t(cat.packages.length ? "vw.noMatch" : "vw.availableNone")));
      for (const p of rows) avail.appendChild(availableRow(p, inst.get(p.id) ?? null));
    }
    scroll.appendChild(avail);
  }

  // — alignments (MICRO-PL02): a label through a concept a person VERIFIED
  scroll.appendChild(h(t("vw.alignments")));
  const al = el("div", "voc-alignments");
  if (!state.alignments.length) al.appendChild(el("p", "voc-note", t("vw.alignmentsNone")));
  for (const a of state.alignments) {
    const row = el("div", "voc-used");
    row.dataset.alignment = a.name;
    row.textContent = t("vw.alignment", { name: a.name, n: String(a.rows), v: String(a.verified) });
    row.appendChild(btn(t("vw.remove"), "remove-alignment", () => void busy(() => state.post("/vocab/alignments/remove", { name: a.name }), t("vw.removed", { id: a.name }))));
    al.appendChild(row);
  }
  const alActs = el("div", "voc-acts");
  alActs.appendChild(btn(t("vw.alignmentsFromFile"), "alignments-file", () => void (async () => {
    const bytes = await (host.pickFile ? host.pickFile(doc, ".yaml,.yml,.json") : host.pickZip(doc));
    if (!bytes) return;
    await busy(() => state.post("/vocab/alignments/install", { file_b64: b64(bytes) }), t("vw.alignmentsOk"));
  })(), t("vw.alignmentsTip")));
  al.appendChild(alActs);
  scroll.appendChild(al);

  // — what the manager decided (duplicates, a copy replaced by its owner, a package gone)
  const said = state.log.filter((e) => e.kind === "duplicate_kept" || e.kind === "replaced_by_owner").slice(-5);
  if (said.length) {
    scroll.appendChild(h(t("vw.log")));
    for (const e of said) {
      const p = el("p", "voc-note");
      p.dataset.vwLog = String(e.kind);
      p.textContent = String((lang.startsWith("it") ? e.message_it : e.message) ?? e.kind);
      scroll.appendChild(p);
    }
  }

  // ── the status line, as the Extensions' ──
  const status = el("div", "ext-status voc-status");
  status.append(el("span", "", t("vw.statusInstalled", { n: String(state.installed?.length ?? 0) })),
    el("span", "", t("vw.statusFile", { n: String(ids.size), m: String(missingHere) })));
  if (cat?.packages) status.appendChild(el("span", "", t("vw.statusAvail", { n: String(cat.packages.length) })));
  if (state.dir) { const f = el("span", "ext-folders", t("vw.folder")); f.title = state.dir; status.appendChild(f); }
  root.appendChild(status);
  return root;

  function installedRow(s: VocabSummary): HTMLElement {
    const card = el("div", "voc-card ext-row");
    card.dataset.vocab = s.id;
    card.dataset.status = s.status ?? "";
    const rh = el("div", "ext-row-h");
    const idc = el("div", "ext-row-id");
    const title = el("div", "ext-row-title");
    title.append(el("span", "voc-title ext-name", trTitle(s, lang)), el("span", "ext-ver ext-mono", s.version ?? ""));
    const meta = el("div", "voc-meta ext-row-sub", t("vw.meta", {
      id: s.id, v: s.version ?? "?", date: s.snapshot_date ?? "?",
      langs: (s.languages ?? []).length > 8 ? t("vw.nLangs", { n: String(s.languages!.length) }) : (s.languages ?? []).join(", "),
      tier: s.tier ?? "?", lic: s.license ?? "?" }));
    idc.append(title, meta, citation(s.attribution ?? "", s.id));
    // MICRO-PL02 · every version side by side, who brought each, who owns the scheme
    const vers = s.versions ?? [];
    if (vers.length > 1 || (s.carriers ?? []).length) {
      const v = el("div", "voc-meta ext-row-sub", t("vw.vocVersions", { list: versionsLine(s, t) }));
      v.dataset.vwVersions = String(vers.length || 1);
      idc.appendChild(v);
    }
    if (s.owner) {
      const o = el("div", "voc-meta ext-row-sub", t("vw.owner", { who: whoName(s.owner, t) }));
      o.dataset.vwOwner = s.owner;
      idc.appendChild(o);
    }
    if (s.orphan) {
      card.dataset.orphan = "1";
      idc.appendChild(el("p", "voc-note", t("vw.orphan", { who: (s.removed_carriers ?? []).map((c) => whoName(c, t)).join(", ") })));
    }
    if (s.status === "stub") idc.appendChild(el("p", "voc-note", t("vw.stub")));
    if (s.local_copy) idc.appendChild(el("p", "voc-note", t("vw.localCopy")));
    const stc = el("div", "ext-row-state");
    stc.appendChild(el("span", "ext-state", s.status === "stub" ? t("vw.stateStub") : t("vw.stateReady")));
    rh.append(idc, stc);
    card.appendChild(rh);
    const acts = el("div", "voc-acts ext-acts");
    if (s.status === "stub") {
      // tier C, phase 1: the source's terms page, then the file downloaded by hand (its digest checked)
      const page = s.fetch?.terms ?? s.fetch?.url;
      if (page && host.openExternal) acts.appendChild(btn(t("vw.openTerms"), "open-terms", () => host.openExternal!(page), page));
      acts.appendChild(btn(t("vw.fetchByHand"), "fetch-by-hand", () => void (async () => {
        const bytes = await (host.pickFile ? host.pickFile(doc, "*/*") : host.pickZip(doc));
        if (!bytes) return;
        await busy(() => state.post("/vocab/fetch-local", { id: s.id, version: s.version, file_b64: b64(bytes) }),
                   t("vw.fetched", { id: s.id }));
      })(), t("vw.fetchByHandTip")));
      acts.appendChild(btn(t("vw.fetchLocal"), "fetch-local", () => void busy(() => state.post("/vocab/fetch-local", { id: s.id }), t("vw.fetched", { id: s.id })), t("vw.fetchLocalTip")));
    }
    if (vers.length > 1)
      for (const v of vers)
        acts.appendChild(btn(t("vw.removeVersion", { v: v.version ?? "?" }), "remove-version",
          () => void busy(() => state.post("/vocab/remove", { id: s.id, version: v.version }), t("vw.removed", { id: `${s.id} ${v.version ?? ""}` }))));
    acts.appendChild(btn(t("vw.remove"), "remove", () => void busy(() => state.post("/vocab/remove", { id: s.id }), t("vw.removed", { id: s.id })), "", "danger"));
    card.appendChild(acts);
    return card;
  }

  function availableRow(p: CatalogPkg, here: VocabSummary | null): HTMLElement {
    const row = el("div", "voc-card ext-row voc-avail-row");
    row.dataset.vwPkg = p.id;
    row.dataset.state = here ? (here.version === p.version ? "installed" : "older") : "absent";
    const rh = el("div", "ext-row-h");
    const idc = el("div", "ext-row-id");
    const title = el("div", "ext-row-title");
    title.append(el("span", "ext-name", (p.title && (p.title[lang] ?? p.title.en)) || p.id), el("span", "ext-ver ext-mono", p.version));
    const langs = p.languages ?? [];
    idc.append(title, el("div", "ext-row-sub", t("vw.meta", {
      id: p.id, v: p.version, date: p.snapshot_date ?? p.version,
      langs: langs.length > 8 ? t("vw.nLangs", { n: String(langs.length) }) : langs.join(", "),
      tier: p.tier ?? "?", lic: p.license ?? "?" }) + (p.bytes ? ` · ${mbOf(p.bytes)}` : "")));
    if (p.attribution) idc.appendChild(citation(p.attribution, p.id));
    const stc = el("div", "ext-row-state");
    if (here && here.version === p.version) stc.appendChild(el("span", "ext-state", t("vw.stateInstalled")));
    else stc.appendChild(btn(here ? t("vw.updateTo", { v: p.version }) : t("vw.installPkg"), "install-pkg",
      () => void installFromCatalog(host, state, repoUrl, p.id), t("vw.installWholeTip", { id: p.id }), "primary"));
    rh.append(idc, stc);
    row.appendChild(rh);
    return row;
  }
}

const mbOf = (b: number): string => b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} kB`;

async function fetchCatalog(host: VocabHost, url: string): Promise<{ packages: CatalogPkg[] | null; error: string | null }> {
  const q = new URLSearchParams({ url });
  try {
    const r = await fetch(`${await host.bridge()}/vocab/catalog?${q}`).then((x) => x.json()) as { packages?: CatalogPkg[]; error?: string };
    return r?.packages ? { packages: r.packages, error: null } : { packages: null, error: r?.error ?? "?" };
  } catch (e) { return { packages: null, error: String(e) }; }
}

async function installFromCatalog(host: VocabHost, state: VocabState, url: string, only?: string): Promise<void> {
  const t = host.t;
  const q = new URLSearchParams({ url });
  let r: { packages?: Array<{ id: string; url: string; version: string; tier?: string }>; error?: string } | null = null;
  try { r = await fetch(`${await host.bridge()}/vocab/catalog?${q}`).then((x) => x.json()); } catch (e) { r = { error: String(e) }; }
  if (!r?.packages) { host.toast(t("vw.failed", { why: r?.error ?? "?" })); return; }
  const want = r.packages.filter((p) => !only || p.id === only);
  if (!want.length) { host.toast(t("vw.notInCatalog", { id: only ?? "" })); return; }
  for (const p of want) {
    const got = await state.post<InstallAnswer>("/vocab/install", { url: p.url });
    host.toast(got ? t("vw.updated", { id: p.id, v: p.version }) : t("vw.failed", { why: state.error ?? "?" }));
    if (got) sayWarnings(host, got.warnings);
  }
  await state.refresh();
}

type InstallAnswer = { installed: VocabSummary | VocabSummary[]; extension?: string;
                       warnings?: Array<{ kind: string; message: string; message_it: string }> };

function b64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** a duplicate said where the person looks: a toast and a line in the Log, in the interface's language */
function sayWarnings(host: VocabHost, warnings: InstallAnswer["warnings"]): void {
  for (const w of warnings ?? []) {
    const msg = host.lang().startsWith("it") ? w.message_it : w.message;
    host.toast(msg);
    host.log?.(msg);
  }
}

/** who brought a vocabulary, in words: the central repository, a node, a package, the person, this machine */
export function whoName(c: string, t: VocabHost["t"]): string {
  if (c === "vocabularies") return t("vw.who.central");
  if (c === "user") return t("vw.who.user");
  if (c === "local") return t("vw.who.local");
  if (c.startsWith("node:")) return t("vw.who.node", { host: c.slice(5) });
  if (c.startsWith("extension:")) return c.slice(10);
  return c;
}

/** «0.1.0 (statuaria) · 0.2.0 (ritratti)» — s3dgraphy.vocabularies.versions_line */
export function versionsLine(s: VocabSummary, t: VocabHost["t"]): string {
  const rows = s.versions?.length ? s.versions : [s];
  return rows.map((v) => {
    const who = (v.carriers ?? []).map((c) => whoName(c, t)).join(", ");
    return who ? `${v.version ?? "?"} (${who})` : String(v.version ?? "?");
  }).join(" · ");
}

/** the label of a concept in the interface language, for whoever lists terms */
export function conceptLabel(c: ConceptEntry | null | undefined, lang: string): string | null {
  return labelIn(c ?? null, lang)?.[0] ?? labelIn(c ?? null, "en")?.[0] ?? null;
}

export { RULE_MISSING };
