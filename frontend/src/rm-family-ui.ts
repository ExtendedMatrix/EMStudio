/**
 * MICRO-RS1 (E.D., 4 Dec 2026) · the «Versions» panel of an RM and of a
 * container reads the FAMILY from the resource (`rm-family.familyOf`, the twin
 * of s3Dgraphy `resources.family.family_of`): the master — confirmed, proposed
 * or absent («master not available: the head of the family is …») —, the
 * distributions with their level and uses, the alternatives (tilesets), and a
 * container's tiles with their levels. Two gestures: «Confirm as master» on the
 * proposed one, «Mark as print» on a geometry without colour. Each is ONE step
 * of undo; the names jump to the resource.
 */

import { t } from "./i18n";
import { editorHand, type DocumentStore } from "./model";
import type { VersionGraph } from "./asset-versions";
import { familyOf, planConfirmMaster, planMarkAsPrint, HAT_TYPES, type FamilyRow, type FieldWrite } from "./rm-family";

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

/** the store as a version graph, indexed once */
export function storeGraph(st: DocumentStore): VersionGraph {
  const out = new Map<string, Map<string, string[]>>();
  const into = new Map<string, Map<string, string[]>>();
  const push = (m: Map<string, Map<string, string[]>>, a: string, ty: string, b: string) => {
    let x = m.get(a); if (!x) m.set(a, x = new Map());
    let l = x.get(ty); if (!l) x.set(ty, l = []);
    l.push(b);
  };
  for (const e of st.liveEdges()) { const ty = String(e.edge_type ?? ""); push(out, e.source, ty, e.target); push(into, e.target, ty, e.source); }
  return {
    node: (id) => st.node(id) as ReturnType<VersionGraph["node"]>,
    out: (id, ty) => [...(out.get(id)?.get(ty) ?? [])],
    into: (id, ty) => [...(into.get(id)?.get(ty) ?? [])],
  };
}

function apply(st: DocumentStore, writes: FieldWrite[]): void {
  st.batch(() => {
    for (const w of writes) {
      for (const k of w.clear) st.clearField(w.id, `data.${k}`);
      for (const [k, v] of Object.entries(w.set)) st.setField(w.id, `data.${k}`, v);
    }
  });
}

const nowIso = (): string => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
const fmt = (n: number): string => Math.round(n).toLocaleString();

/** Draws the family of `nodeId` (an RM, RMDoc, RMSF or container) into
 *  `host`; false when it has no resource and no tile (nothing to say). */
export function renderFamily(host: HTMLElement, st: DocumentStore, nodeId: string,
                             onJump: (id: string) => void, onChanged: () => void): boolean {
  const n = st.node(nodeId);
  if (!n || !HAT_TYPES.includes(String(n.node_type))) return false;
  const g = storeGraph(st);
  const fam = familyOf(g, nodeId);
  if (!fam.versions.length && !fam.tiles.length) return false;
  const box = el("div", "rs1-family");
  box.dataset.rs1 = "family";
  const jump = (id: string, label: string): HTMLElement => {
    const b = el("button", "insp-link", label) as HTMLButtonElement;
    b.type = "button";
    b.addEventListener("click", () => onJump(id));
    return b;
  };
  // the master
  const m = fam.master;
  const ml = el("div", "insp-prop-row rs1-master");
  ml.dataset.rs1Master = m.state;
  ml.appendChild(el("span", "insp-prop-rule", t("rs1.master")));
  const mv = el("span", "insp-prop-value");
  if (m.state === "absent") {
    mv.textContent = fam.head ? t("rs1.absent", { head: fam.head.name || fam.head.id }) : t("rs1.absentNone");
  } else {
    mv.appendChild(jump(m.id!, m.name || m.id!));
    mv.append(` · ${t(m.state === "confirmed" ? "rs1.confirmed" : "rs1.proposed")}`);
    if (!m.color_verified) mv.append(` · ${t("rs1.colorUnknown")}`);
  }
  ml.appendChild(mv);
  box.appendChild(ml);
  if (m.state === "proposed" && m.id) {
    const b = el("button", "insp-btn", t("rs1.confirm")) as HTMLButtonElement;
    b.type = "button";
    b.dataset.rs1 = "confirm";
    b.title = t("rs1.confirmTip");
    b.addEventListener("click", () => {
      const p = planConfirmMaster(g, m.id!, editorHand().orcid ?? "", nowIso());
      if ("refused" in p) { b.title = t(`rs1.refused.${p.refused}`); b.disabled = true; return; }
      apply(st, p.writes);
      onChanged();
    });
    box.appendChild(b);
  }
  if (m.density?.polygons != null) {
    const d = m.density;
    const line = el("div", "insp-hint rs1-density",
      d.split ? (d.within_cap ? t("rs1.densitySplitArea", { tiles: String(d.rule?.tiles_needed ?? "") })
                              : t("rs1.densityOver", { n: fmt(d.polygons!) }))
              : t("rs1.densityWithin", { n: fmt(d.polygons!) }));
    line.dataset.rs1 = d.split ? "split" : "within";
    box.appendChild(line);
  }
  // the rows
  const rowOf = (r: FamilyRow): HTMLElement => {
    const row = el("div", "insp-prop-row rs1-row");
    row.dataset.rs1Class = r.class;
    row.dataset.rs1Id = r.id;
    row.appendChild(jump(r.id, r.name));
    const bits: string[] = [];
    if (r.is_master) bits.push(t("rs1.master").toLowerCase());
    else if (r.lod_level) bits.push(r.lod_level);
    if (r.class === "alternative") bits.push(t("rs1.tileset"));
    if (r.use.length) bits.push(r.use.join(", "));
    if (r.polygons != null) bits.push(t("rs1.polys", { n: fmt(r.polygons) }));
    if (r.textured === false) bits.push(t("rs1.noColour"));
    row.appendChild(el("span", "insp-prop-value", bits.join(" · ")));
    if (fam.print_candidates.includes(r.id)) {
      const b = el("button", "insp-btn insp-btn-small", t("rs1.markPrint")) as HTMLButtonElement;
      b.type = "button";
      b.dataset.rs1 = "print";
      b.title = t("rs1.markPrintTip");
      b.addEventListener("click", () => {
        const p = planMarkAsPrint(g, r.id);
        if ("refused" in p) { b.disabled = true; return; }
        apply(st, p.writes);
        onChanged();
      });
      row.appendChild(b);
    }
    return row;
  };
  const dist = fam.versions.filter((r) => r.class !== "alternative");
  if (dist.length) {
    box.appendChild(el("div", "insp-sub", t("rs1.distributions")));
    for (const r of dist) box.appendChild(rowOf(r));
  }
  if (fam.alternatives.length) {
    const h = el("div", "insp-sub", t("rs1.alternatives"));
    h.title = t("rs1.alternativesTip");
    box.appendChild(h);
    for (const r of fam.alternatives) box.appendChild(rowOf(r));
  }
  if (fam.tiles.length) {
    box.appendChild(el("div", "insp-sub", t("rs1.tiles", { n: String(fam.tiles.length) })));
    const list = el("div", "rs1-tiles");
    list.style.maxHeight = "240px";
    list.style.overflowY = "auto";
    for (const tl of fam.tiles) {
      const row = el("div", "insp-prop-row rs1-tile");
      row.dataset.rs1Tile = tl.id;
      row.appendChild(jump(tl.id, tl.name));
      const st8 = tl.master_state ? t(`rs1.state.${tl.master_state}`) : "—";
      row.appendChild(el("span", "insp-prop-value", [st8, ...tl.levels.filter((x) => /^lod\d+$/.test(x))].join(" · ")));
      list.appendChild(row);
    }
    box.appendChild(list);
  }
  host.appendChild(box);
  return true;
}
