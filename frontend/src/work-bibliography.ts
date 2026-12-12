/**
 * MICRO-PT47 (E.D., 12 Dec 2026: «bibliografia a due livelli: si aggancia sia
 * allo studio sia al work»; «viste bibliografiche a cascata, tassonomiche: la
 * Dacia con dentro i works, fino al tempio») · THE LITERATURE OF A WORK, in its
 * Inspector:
 *
 *   · its OWN entries, each with the annotation on the bond (why that text
 *     matters for THIS work: the same publication says different things on the
 *     temple and on the province);
 *   · below, attenuated, the entries INHERITED from the works that contain it,
 *     with the path («from the province of Dacia», «through Sarmizegetusa») —
 *     computed, never copied;
 *   · the CASCADING view from the highest work that contains it, opened from
 *     the work: the annotated bibliography, work by work, down to this one.
 *
 * EMBARGO (MICRO-SEG30): works are under the embargo of the lab
 * (`functional-workspace`): main.ts reaches this module only through `FM_ON`,
 * its texts live in the `LAB_TEXTS` blocks of i18n.ts, and the bridge's route
 * `POST /work-bibliography` is in tools/em_py_lab.py (s3Dgraphy `bibliography`,
 * MICRO-PT46: `bibliography`, `inherited_bibliography`, `bibliography_tree`).
 * NOTHING IS COMPUTED HERE: the inheritance and the cascade are the bridge's;
 * every gesture is main.ts's (the store, one undo step).
 */
import { fmSignature } from "./functional-matrix";
import { helpGlyph } from "./help-glyph";
import { bibAddForm, bibRow, type BibActions, type BibEntry, type BibSource } from "./study-desk";
import type { EmEdge } from "./types";

export interface WbEntry { document: string; name: string; url: string | null; publication: boolean; dataset?: boolean; annotation: string | null; of: string; edge: string }
export interface WbInherited extends WbEntry { from: string; from_name: string; depth: number; path: string[]; also_own: boolean }
export interface WbTree { id: string; name: string; scale: string | null; entries: WbEntry[]; children: WbTree[]; total: number; repeated?: boolean }
export interface WbAnswer {
  ok: boolean; work: string; own: WbEntry[]; inherited: WbInherited[];
  ancestors: Array<{ id: string; name: string; scale: string | null; depth: number; path: string[] }>;
  root: string; tree: WbTree;
}
type Status = "idle" | "loading" | "ok" | "off" | "missing" | "error";

export interface WbHost {
  bridge(): Promise<string>;
  doc(): { owner: object; json: () => string; nodes: ReadonlyArray<{ id: string; node_type?: string; name?: string | null; data?: unknown; description?: string | null }>;
           edges: ReadonlyArray<{ edge_type?: string; source: string; target: string }> } | null;
  lang(): string;
  changed(): void;
}
let host: WbHost | null = null;
export function setWbHost(h: WbHost): void { host = h; }

const answers = new Map<string, { status: Status; answer: WbAnswer | null; error?: string; sig: string | null }>();
let seq = 0;
/** the answer for a work, as it stands (null: never asked) */
export function wbState(work: string): { status: Status; answer: WbAnswer | null; error?: string } | null {
  return answers.get(work) ?? null;
}
export function wbReset(): void { answers.clear(); seq++; }

/** Ask the literature of `work` when the document changed (cheap when it did not). */
export function wbAsk(work: string): void {
  if (!host) return;
  const doc = host.doc();
  if (!doc) return;
  const sig = fmSignature(doc, null, "en");
  const cur = answers.get(work);
  if (cur && cur.sig === sig && cur.status !== "off" && cur.status !== "error") return;
  answers.set(work, { status: cur?.answer ? "ok" : "loading", answer: cur?.answer ?? null, sig });
  const mine = ++seq;
  const body = `{"doc":${doc.json()},"work":${JSON.stringify(work)}}`;
  void (async () => {
    let next: { status: Status; answer: WbAnswer | null; error?: string; sig: string | null };
    try {
      const res = await fetch(`${await host!.bridge()}/work-bibliography`, { method: "POST", headers: { "Content-Type": "application/json" }, body });
      if (res.status === 404) next = { status: "missing", answer: null, sig };
      else if (!res.ok) {
        let msg = `bridge error ${res.status}`;
        try { const j = await res.json(); if (j?.error) msg = String(j.error); } catch { /* not JSON */ }
        next = { status: "error", answer: null, error: msg, sig };
      } else next = { status: "ok", answer: (await res.json()) as WbAnswer, sig };
    } catch {
      next = { status: "off", answer: null, sig };
    }
    if (mine < seq && answers.get(work)?.sig !== sig) return;
    answers.set(work, next);
    host?.changed();
  })();
}

export interface WbActions extends Omit<BibActions, "add" | "remove" | "annotate"> {
  add(work: string, source: BibSource, annotation: string): void;
  annotate(edgeId: string, text: string): void;
  remove(work: string, document: string): void;
  /** the edge of the store (to annotate it), by its id */
  edge(id: string): EmEdge | null;
  /** «Copy as text»: the annotated bibliography of the cascade */
  copy(text: string): void;
}

function el(tag: string, cls?: string, text?: string): HTMLElement {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}
const asEntry = (e: WbEntry, edge: EmEdge | null): BibEntry =>
  ({ document: e.document, name: e.name, url: e.url, publication: e.publication, dataset: !!e.dataset, annotation: e.annotation, edge });   // dataset: MICRO-PT50

/** «from the province of Dacia» · «through Sarmizegetusa»: the path of an inherited entry */
export function inheritedNote(e: WbInherited, names: (id: string) => string, t: WbActions["t"]): string {
  const via = e.path.slice(1, -1).map(names);
  return via.length ? t("wb.fromVia", { name: e.from_name, via: via.join(" › ") }) : t("wb.from", { name: e.from_name });
}

/** the annotated bibliography of a cascade, as text (a work per heading, its entries with their notes) */
export function cascadeText(tree: WbTree, scaleWord: (s: string | null) => string): string {
  const lines: string[] = [];
  const walk = (n: WbTree, depth: number) => {
    if (n.repeated) return;
    lines.push(`${"#".repeat(Math.min(6, depth + 1))} ${n.name}${n.scale ? ` (${scaleWord(n.scale)})` : ""}`);
    for (const e of n.entries) {
      lines.push(`- ${e.name}${e.url ? ` — ${e.url}` : ""}`);
      if (e.annotation) lines.push(`  ${e.annotation}`);
    }
    lines.push("");
    for (const c of n.children) if (c.total) walk(c, depth + 1);
  };
  walk(tree, 0);
  return lines.join("\n").trim() + "\n";
}

/** is `id` the node or below it in the cascade? */
const holds = (n: WbTree, id: string): boolean => n.id === id || n.children.some((c) => holds(c, id));

/** The literature of `workId` in its Inspector. */
export function renderWorkBibliography(root: HTMLElement, workId: string, a: WbActions, scaleWord: (s: string | null) => string): HTMLElement {
  const t = a.t;
  const box = el("div", "insp-canvas work-bib");
  box.dataset.workBib = workId;
  const head = el("h3", "insp-sect", t("wb.title"));
  head.appendChild(document.createTextNode(" "));
  head.appendChild(helpGlyph(t("wb.help"), "work-bib"));
  box.appendChild(head);
  const st = answers.get(workId);
  if (!st || !st.answer) {
    const key = !st || st.status === "loading" || st.status === "idle" ? "wb.loading" : st.status === "missing" ? "wb.missing" : st.status === "off" ? "wb.off" : "wb.error";
    const p = el("div", "insp-hint", t(key, { why: st?.error ?? "" }));
    p.dataset.wbState = st?.status ?? "idle";
    box.appendChild(p);
    root.appendChild(box);
    return box;
  }
  const ans = st.answer;
  box.dataset.wbOwn = String(ans.own.length);
  box.dataset.wbInherited = String(ans.inherited.length);
  const bibA = { t, select: a.select };

  // its own entries, with the annotation on the bond
  const own = el("div", "bib-list");
  own.dataset.bibList = "own";
  own.appendChild(el("div", "setup-obj-head", t("wb.own")));
  if (!ans.own.length) own.appendChild(el("div", "insp-hint", t("wb.ownNone")));
  for (const e of ans.own)
    own.appendChild(bibRow(asEntry(e, a.edge(e.edge)), bibA, { probe: "own", remove: () => a.remove(workId, e.document),
      annotate: (text) => a.annotate(e.edge, text) }));
  own.appendChild(bibAddForm(a, `work:${workId}`, true, (src, ann) => a.add(workId, src, ann)));
  box.appendChild(own);

  // inherited, attenuated, with the path
  const inh = el("div", "bib-list bib-inh");
  inh.dataset.bibList = "inherited";
  const ih = el("div", "setup-obj-head", t("wb.inherited"));
  ih.appendChild(document.createTextNode(" "));
  ih.appendChild(helpGlyph(t("wb.inheritedHelp"), "work-bib-inherited"));
  inh.appendChild(ih);
  const names = (id: string) => ans.ancestors.find((x) => x.id === id)?.name ?? id;
  if (!ans.inherited.length) inh.appendChild(el("div", "insp-hint", ans.ancestors.length ? t("wb.inheritedNone") : t("wb.noContainer")));
  for (const e of ans.inherited) {
    const r = bibRow(asEntry(e, null), bibA, { probe: "inherited", muted: true,
      note: inheritedNote(e, names, t) + (e.also_own ? ` · ${t("wb.alsoOwn")}` : "") });
    r.dataset.from = e.from;
    r.dataset.depth = String(e.depth);
    inh.appendChild(r);
  }
  box.appendChild(inh);

  // the cascade, from the highest work
  const cas = el("details", "bib-cascade");
  cas.dataset.wbCascade = ans.root;
  const rootName = ans.root === workId ? ans.tree.name : names(ans.root);
  cas.appendChild(el("summary", "", t("wb.cascade", { name: rootName, n: ans.tree.total })));
  const draw = (n: WbTree, depth: number, into: HTMLElement) => {
    const w = el("div", `bib-node${n.id === workId ? " bib-here" : ""}`);
    w.dataset.wbNode = n.id;
    w.dataset.depth = String(depth);
    w.style.marginLeft = `${depth * 14}px`;
    const h = el("div", "bib-node-head");
    const nm = el("a", "hdt-link", n.name);
    nm.addEventListener("click", () => a.select(n.id));
    h.append(nm, document.createTextNode(`${n.scale ? ` · ${scaleWord(n.scale)}` : ""} · ${t("wb.entries", { n: n.entries.length })}`));
    if (n.repeated) h.appendChild(el("span", "insp-hint", ` · ${t("wb.repeated")}`));
    w.appendChild(h);
    for (const e of n.entries) {
      const r = el("div", "bib-row bib-casc-row");
      r.dataset.wbEntry = `${n.id}:${e.document}`;
      const c = el("a", "hdt-link bib-cit", e.name);
      c.addEventListener("click", () => a.select(e.document));
      r.appendChild(c);
      if (e.url) r.appendChild(el("span", "bib-url", ` · ${e.url}`));
      if (e.annotation) r.appendChild(el("div", "bib-ann-text", e.annotation));
      w.appendChild(r);
    }
    into.appendChild(w);
    for (const k of n.children) if (k.total || holds(k, workId)) draw(k, depth + 1, into);
  };
  const tree = el("div", "bib-tree");
  draw(ans.tree, 0, tree);
  const cp = el("button", "insp-btn", t("wb.copy")) as HTMLButtonElement;
  cp.type = "button";
  cp.dataset.wbCopy = ans.root;
  cp.title = t("wb.copyTitle");
  cp.addEventListener("click", () => a.copy(cascadeText(ans.tree, scaleWord)));
  cas.append(tree, cp);
  box.appendChild(cas);
  root.appendChild(box);
  return box;
}
