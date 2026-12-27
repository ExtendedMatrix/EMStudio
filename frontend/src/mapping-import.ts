/**
 * MICRO-PT83 (E.D., 19 Dec 2026) · IMPORT WITH A MAPPING — window 2 of the
 * mapper in two windows: File ▸ Importa ▸ Tabella con mappatura…, a small window.
 *
 *   · B1 the file chosen, it proposes the mapping that covers most of its fields,
 *     with the share; another JSON can be chosen. It is the same file the
 *     automatic importers use (pyArchInit's sync): the registry's;
 *   · B2 it says beforehand how many graphs are born and where they go (new graphs
 *     in a Multigraph, or the study open now); a graph's name is its site's;
 *   · B3 a mapping that does not cover everything imports all the same, lists the
 *     fields left out and offers «Apri nell'editor di mapping». It never changes
 *     the mapping by itself.
 *
 * The import itself is the one of before (`applyImportDoor` in main.ts, the
 * library's `apply_mapping`): one graph per site, the rapporti, the landing. This
 * module only draws the questions and hands the answers back. Pure: no fetch.
 */
import { t } from "./i18n";

export interface Ranked { path: string; name?: string; version?: string; ratio: number; covered: number; total: number; table?: string; registered?: string | null }
export interface ImportPlan {
  format: string; table?: string | null; rows?: number | null;
  graphs: Array<{ name: string | null; id: string | null; rows?: number | null }>;
  per_site: boolean;
  coverage: { covered: string[]; excluded: string[]; out: string[]; total: number; ratio: number };
  /** MICRO-PT94 · what the label asks at import (the site's code) and how it
   *  reads on the first rows, the code still empty */
  asks?: string[];
  label_sample?: string[] | null;
}
export type ImportLanding = "volatile" | "baked" | "attached";
export interface ImportState {
  path: string;
  ranked: Ranked[] | null;
  /** the mapping chosen: a file (path) — the registry's or another */
  mapping: Ranked | null;
  plan: ImportPlan | null;
  target: "new" | "this";
  landing: ImportLanding;
  hostLabel?: string;
  changing: boolean;
  busy: string;
  note: string;
  preview?: { nodes: number; edges: number; site?: string | null } | null;
  /** after an import: what was made, and the fields left out */
  done?: { nodes: number; edges: number; graphs: number } | null;
  /** MICRO-PT94 · the site's code chosen once at import, by site ("" = the
   *  one graph); proposed from the code the graph already keeps */
  siteCodes?: Record<string, string>;
  /** MICRO-PT138 · the file follows a registered format whose header is not on
   *  the first row (the EM source list): its name and the row. The plan reads
   *  the first row, so it is not asked and its counts are not shown */
  recognised?: { name: string; row: number } | null;
}
export const EMPTY_IMPORT: ImportState = {
  path: "", ranked: null, mapping: null, plan: null, target: "new", landing: "baked",
  changing: false, busy: "", note: "", preview: null, done: null,
};
export interface ImportHandlers {
  pickFile(): void;
  pickMapping(): void;
  chooseRanked(path: string): void;
  setTarget(target: "new" | "this"): void;
  setLanding(l: ImportLanding): void;
  toggleChange(): void;
  openInEditor(): void;
  preview(): void;
  cancel(): void;
  importNow(): void;
  /** MICRO-PT94 · the site's code for a site ("" = the one graph) */
  setSiteCode(site: string, code: string): void;
}

/** MICRO-PT94 · the options of the import for the site's code: `site_codes` by
 *  site, `site_code` for one graph; empty codes are not sent. */
export function siteCodeOptions(s: ImportState): Record<string, unknown> {
  const codes = Object.fromEntries(Object.entries(s.siteCodes ?? {}).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
  if (!Object.keys(codes).length) return {};
  const one = codes[""];
  delete codes[""];
  return { ...(Object.keys(codes).length ? { site_codes: codes } : {}), ...(one ? { site_code: one } : {}) };
}

const pct = (r: number): string => `${Math.round(r * 100)}%`;
const base = (p: string): string => p.split(/[\\/]/).pop() ?? p;

/** «where it goes», in words: one graph per site (N found) → new graphs in a
 *  Multigraph, or the graph open now */
export function whereText(s: ImportState): string {
  const p = s.plan;
  if (s.target === "this") return t("mi.whereThis", { graph: s.hostLabel ?? "" });
  if (!p) return t("mi.whereNew");
  if (p.per_site) return t("mi.wherePerSite", { n: String(p.graphs.length) });
  return t("mi.whereOne");
}

export function renderImport(host: HTMLElement, s: ImportState, h: ImportHandlers): void {
  const d = host.ownerDocument;
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
    const e = d.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const btn = (label: string, act: string, fn: () => void, primary = false): HTMLButtonElement => {
    const b = el("button", primary ? "ms-btn primary" : "ms-btn", label);
    b.type = "button";
    b.dataset.mi = act;
    b.disabled = !!s.busy;
    b.addEventListener("click", fn);
    return b;
  };
  const root = el("div", "mi-root");
  const row = (label: string, value: string, action: HTMLElement | null, key: string): void => {
    const r = el("div", "mi-row");
    r.dataset.miRow = key;
    const v = el("span", "mi-value", value);
    v.title = value;
    r.append(el("span", "mi-label", label), v);
    if (action) r.appendChild(action);
    root.appendChild(r);
  };
  row(t("mi.file"), s.path ? `${base(s.path)}${s.plan?.table ? ` · ${s.plan.table}` : ""}` : t("mi.noFile"),
      btn(t("mi.choose"), "pick-file", () => h.pickFile()), "file");
  const m = s.mapping;
  row(t("mi.mapping"), m ? `${base(m.path)} · v${m.version ?? "?"}${s.recognised ? "" : ` · ${t("mi.covers", { pct: pct(m.ratio) })}`}${s.recognised || (s.ranked?.[0]?.path === m.path && m.ratio > 0) ? ` · ${t("mi.proposed")}` : ""}`
                         : s.path ? (s.busy === "rank" ? t("mi.looking") : t("mi.noMapping")) : "—",
      btn(t("mi.choose"), "pick-mapping", () => h.pickMapping()), "mapping");
  if (s.ranked && s.ranked.length > 1) {
    const alt = el("div", "mi-alts");
    for (const r of s.ranked.slice(0, 4)) {
      const b = btn(`${base(r.path)} · ${pct(r.ratio)}`, "ranked", () => h.chooseRanked(r.path));
      b.setAttribute("aria-pressed", String(m?.path === r.path));
      b.title = r.path;
      alt.appendChild(b);
    }
    root.appendChild(alt);
  }
  row(t("mi.where"), whereText(s), btn(t("mi.change"), "change", () => h.toggleChange()), "where");
  if (s.changing) {
    const box = el("div", "mi-change");
    for (const tg of ["new", "this"] as const) {
      const lab = el("label", "");
      const r = el("input");
      r.type = "radio"; r.name = "mi-target"; r.value = tg; r.checked = s.target === tg;
      r.disabled = tg === "this" && !s.hostLabel;
      r.addEventListener("change", () => h.setTarget(tg));
      lab.append(r, d.createTextNode(` ${tg === "new" ? t("mi.targetNew") : t("mi.targetThis", { graph: s.hostLabel ?? "—" })}`));
      box.appendChild(lab);
    }
    const sel = el("select");
    sel.dataset.mi = "landing";
    for (const l of ["baked", "volatile", "attached"] as const) {
      const o = el("option", "", t(`land.${l}`));
      o.value = l; o.selected = s.landing === l;
      sel.appendChild(o);
    }
    sel.addEventListener("change", () => h.setLanding(sel.value as ImportLanding));
    box.appendChild(sel);
    root.appendChild(box);
  }
  if (s.plan?.asks?.includes("site_code")) {
    // MICRO-PT94 · the site's code, chosen once: the first part of every label
    const box = el("div", "mi-codes");
    box.dataset.mi = "site-codes";
    const head = el("div", "mi-label", t("mi.siteCode"));
    head.title = t("mi.siteCodeTip");
    box.appendChild(head);
    const sites = s.plan.per_site && s.target === "new" ? s.plan.graphs.map((g) => g.name ?? "") : [""];
    for (const site of sites) {
      const lab = el("label", "mi-code");
      const inp = el("input");
      inp.value = s.siteCodes?.[site] ?? "";
      inp.placeholder = "GT16";
      inp.size = 8;
      inp.dataset.miSiteCode = site;
      inp.title = t("mi.siteCodeTip");
      inp.addEventListener("change", () => h.setSiteCode(site, inp.value.trim()));
      lab.append(d.createTextNode(site ? `${t("mi.siteCodeFor", { site })} ` : ""), inp);
      box.appendChild(lab);
    }
    if (s.plan.label_sample?.length) {
      // the library's labels of the first rows, the code still empty
      box.appendChild(el("div", "mi-sample", t("mi.labelSample", { list: s.plan.label_sample.join(" · ") })));
    }
    root.appendChild(box);
  }
  if (s.plan?.per_site) {
    const names = el("div", "mi-graphs");
    names.dataset.mi = "graphs";
    names.textContent = s.plan.graphs.map((g) => `${g.name}${g.rows != null ? ` (${g.rows})` : ""}`).join(" · ");
    root.appendChild(names);
  }
  const info = el("div", "mi-info");
  info.dataset.mi = "info";
  const p = s.plan;
  if (p) {
    const cov = p.coverage;
    const out = cov.out;
    info.appendChild(d.createTextNode(t("mi.summary", {
      rows: String(p.rows ?? "?"), covered: String(cov.covered.length), total: String(cov.total),
      excluded: String(cov.excluded.length), out: String(out.length) })));
    if (out.length) {
      const list = el("div", "mi-out", t("mi.outList", { list: out.slice(0, 12).join(", ") + (out.length > 12 ? " …" : "") }));
      list.dataset.mi = "out";
      info.appendChild(list);
    }
    if (cov.excluded.length) {
      const ex = el("div", "mi-excl", t("mi.excludedList", { n: String(cov.excluded.length), list: cov.excluded.slice(0, 6).join(", ") + (cov.excluded.length > 6 ? " …" : "") }));
      ex.dataset.mi = "excluded";
      info.appendChild(ex);
    }
    const link = el("button", "mi-link", t("mi.openInEditor"));
    link.type = "button";
    link.dataset.mi = "open-in-editor";
    link.addEventListener("click", () => h.openInEditor());
    info.appendChild(link);
  } else if (s.recognised && s.mapping) info.textContent = t("mi.recognised", { name: s.recognised.name, n: String(s.recognised.row) });
  else info.textContent = s.path ? (s.busy ? t("mi.looking") : t("mi.chooseMapping")) : t("mi.chooseFile");
  root.appendChild(info);
  if (s.preview) {
    const pv = el("div", "mi-preview", t("mi.previewText", { nodes: String(s.preview.nodes), edges: String(s.preview.edges),
                                                           site: s.preview.site ?? "" }));
    pv.dataset.mi = "preview";
    root.appendChild(pv);
  }
  if (s.done) {
    const dn = el("div", "mi-done", t("mi.done", { nodes: String(s.done.nodes), edges: String(s.done.edges), graphs: String(s.done.graphs) }));
    dn.dataset.mi = "done";
    root.appendChild(dn);
  }
  if (s.note) { const n = el("div", "ms-note", s.note); n.dataset.mi = "note"; root.appendChild(n); }
  const foot = el("div", "mi-foot");
  const go = btn(t("mi.import"), "import", () => h.importNow(), true);
  go.disabled = !!s.busy || !s.path || !s.mapping;
  const pvb = btn(t("mi.preview"), "preview", () => h.preview());
  pvb.disabled = !!s.busy || !s.path || !s.mapping;
  foot.append(pvb, btn(t("mi.cancel"), "cancel", () => h.cancel()), go);
  root.appendChild(foot);
  host.replaceChildren(root);
}
