/**
 * MICRO-PYA4 (E.D., 29 Dec 2026) · the data nobody declared.
 *
 * A key in `node.data` the datamodel does not list for that type of node is read by no
 * other tool, may be cleaned elsewhere and may not come back. WHICH keys they are is
 * s3Dgraphy's to say (`s3dgraphy.undeclared`, MICRO-PYA1), through the bridge
 * (tools/em_undeclared.py): there is no copy of its rule here, and without the bridge
 * nothing is said. This module holds the words, the window and the choice; the keys are
 * taken out by the store (`DocumentStore.clearDataKeys`), as one step of undo.
 *
 * MICRO-PYA8 (E.D., 29 Dec 2026) · a key the library can bring into nodes and edges
 * (`movable`, s3dgraphy.data_to_nodes) is never proposed for deletion: it is MOVED.
 */
import { askConfirm, openDialog, tell } from "./app-dialog";
import { t, tn } from "./i18n";

/** one row of the bridge's answer: a graph, a type of node, a key */
export interface UndeclaredRow { graph: string; node_type: string; key: string; nodes: string[]; names: string[]; movable?: boolean }
/** one line of the window: a type of node and a key, over the graphs of the file */
export interface UndeclaredEntry { node_type: string; key: string; count: number; names: string[]; ours: boolean; movable: boolean }

/**
 * The keys EMStudio itself reads on a node and s3Dgraphy does not list yet, MEASURED on
 * 29 Dec 2026 on the em.json of the repositories. «No other tool reads it» is false for
 * these: the opening does not warn about them, and the window says what they are. A debt
 * towards the datamodel, as the library's `LIBRARY_KEYS`: once a key is declared there
 * the library stops listing it, and its line here does nothing.
 */
const READ_HERE: Record<string, readonly string[]> = {
  document: ["is_master", "filename", "text"],
  representation_model: ["checksum", "media_type", "residency", "is_publishable"],
  resource: ["filename", "container", "represents", "camera_label", "taken_at"],
};
/**
 * MICRO-PYA8 · the keys the library can move and EMStudio still reads in the OLD place
 * (geo.ts and model.ts, model.ts and narrative-query.ts, card-facts.ts), measured on 29 Dec
 * 2026: moving them loses nothing, and changes what EMStudio shows until it reads the
 * nodes. A debt of EMStudio's: a line goes when its reader follows.
 */
const READ_AT_OLD_PLACE: Record<string, readonly string[]> = {
  graph: ["site_position"],
  study: ["authors", "date"],
  dtc_acquisition: ["operator"],
  dtc_process: ["operator"],
};
export const readHere = (nodeType: string, key: string): boolean =>
  !!READ_HERE[nodeType]?.includes(key) || !!READ_AT_OLD_PLACE[nodeType]?.includes(key);

export function entriesOf(rows: UndeclaredRow[]): UndeclaredEntry[] {
  const by = new Map<string, UndeclaredEntry>();
  for (const r of rows) {
    const id = JSON.stringify([r.node_type, r.key]);
    let e = by.get(id);
    if (!e) by.set(id, e = { node_type: r.node_type, key: r.key, count: 0, names: [], ours: readHere(r.node_type, r.key), movable: !!r.movable });
    e.count += r.nodes.length;
    e.names.push(...r.names);
  }
  // what nobody reads first; then by type and key, as the library sorts
  const order = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
  return [...by.values()].sort((a, b) => Number(a.ours) - Number(b.ours) || Number(b.movable) - Number(a.movable) || order(a.node_type, b.node_type) || order(a.key, b.key));
}

/** how many different keys: one on two types of node is one, as the library counts them */
const keysIn = (rows: UndeclaredRow[]): string => tn("und.keys", new Set(rows.map((r) => r.key)).size);
/** how many different nodes the rows touch */
export const nodesIn = (rows: UndeclaredRow[]): number => new Set(rows.flatMap((r) => r.nodes.map((n) => `${r.graph}\n${n}`))).size;

/** the rows the opening warns about */
export const alarming = (rows: UndeclaredRow[]): UndeclaredRow[] => rows.filter((r) => !readHere(r.node_type, r.key));

const values = (n: number): string => tn("und.values", n);
const nodes = (n: number): string => tn("und.nodes", n);

/** «US · saggio (12 nodes)», the first ones, and how many are left */
export function summaryWords(rows: UndeclaredRow[], max = 4): string {
  const all = entriesOf(rows);
  const said = all.slice(0, max).map((e) => `${e.node_type} · ${e.key} (${nodes(e.count)})`).join("; ");
  return all.length > max ? `${said}; ${tn("und.more", all.length - max)}` : said;
}

/** the sentence of the opening */
export const openingWords = (rows: UndeclaredRow[]): string =>
  t("und.opening", { keys: keysIn(rows), nodes: nodes(nodesIn(rows)) })
  + (rows.some((r) => r.movable) ? ` ${tn("und.openingMove", new Set(rows.filter((r) => r.movable).map((r) => r.key)).size)}` : "");

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

/**
 * The window: the list, the choice, the confirmation. Resolves with the entries the
 * person chose AND confirmed (to move the `movable` ones, to take out the others), null when none. Nothing is ticked to
 * begin with. `locked`: why this graph cannot be written (the list is still shown).
 */
export async function askUndeclared(name: string, rows: UndeclaredRow[], locked: string | null): Promise<UndeclaredEntry[] | null> {
  if (!rows.length) {
    await tell(t("und.none", { name }), { title: t("und.title"), kind: "undeclared" });
    return null;
  }
  const entries = entriesOf(rows);
  const chosen = new Set<UndeclaredEntry>();
  for (;;) {
    const body = el("div", "und-body");
    if (entries.some((e) => !e.ours)) body.append(el("p", "und-why", t("und.why")));
    if (entries.some((e) => e.movable)) body.append(el("p", "und-hint", t("und.moveWhy")));
    if (entries.some((e) => e.ours)) body.append(el("p", "und-hint", t("und.oursWhy")));
    const box = el("div", "und-scroll");
    const table = el("table", "und-table");
    // no filters (table-tools.ts): a ticked row must not be out of sight
    table.dataset.noTableTools = "1";
    const head = el("tr");
    const boxes: Array<{ e: UndeclaredEntry; cb: HTMLInputElement }> = [];
    const free = entries.filter((e) => !e.ours);
    const all = el("input");
    const settle = (): void => {
      const n = free.filter((e) => chosen.has(e)).length;
      all.checked = !!free.length && n === free.length;
      all.indeterminate = n > 0 && n < free.length;
      const err = body.parentElement?.querySelector(".app-dialog-err");
      if (err && chosen.size) err.textContent = "";
    };
    if (!locked) {
      const th = el("th");
      all.type = "checkbox";
      all.dataset.undAll = "1";
      all.disabled = !free.length;
      all.title = t("und.all");
      all.setAttribute("aria-label", t("und.all"));
      all.onchange = () => {
        for (const { e, cb } of boxes) if (!e.ours) { cb.checked = all.checked; if (all.checked) chosen.add(e); else chosen.delete(e); }
        settle();
      };
      th.append(all);
      head.append(th);
    }
    for (const k of ["und.col.type", "und.col.key", "und.col.nodes", "und.col.what", "und.col.where"]) head.append(el("th", "", t(k)));
    const thead = el("thead");
    thead.append(head);
    const tbody = el("tbody");
    for (const e of entries) {
      const tr = el("tr");
      tr.dataset.undType = e.node_type;
      tr.dataset.undKey = e.key;
      if (!locked) {
        const td = el("td");
        const cb = el("input");
        cb.type = "checkbox";
        cb.checked = chosen.has(e);
        cb.setAttribute("aria-label", `${e.node_type} · ${e.key}`);
        cb.onchange = () => { if (cb.checked) chosen.add(e); else chosen.delete(e); settle(); };
        boxes.push({ e, cb });
        td.append(cb);
        tr.append(td);
      }
      const key = el("td");
      key.append(el("code", "", e.key));
      if (e.ours) key.append(el("span", "und-ours", t("und.ours")));
      const where = el("td", "und-where", e.names.slice(0, 3).join(", ") + (e.names.length > 3 ? "…" : ""));
      where.title = e.names.slice(0, 60).join(", ") + (e.names.length > 60 ? "…" : "");
      const what = el("td", "und-act", t(e.movable ? "und.act.move" : "und.act.remove"));
      what.dataset.undAct = e.movable ? "move" : "remove";
      tr.append(el("td", "", e.node_type), key, el("td", "und-n", String(e.count)), what, where);
      tbody.append(tr);
    }
    settle();
    table.append(thead, tbody);
    box.append(table);
    body.append(box);
    if (locked) body.append(el("p", "und-hint", locked));
    const a = await openDialog({
      title: t("und.title"), kind: "undeclared", body,
      message: t("und.head", { name, keys: keysIn(rows), nodes: nodes(nodesIn(rows)) }),
      ...(locked ? { cancel: null } : { ok: t(entries.some((e) => e.movable) ? "und.go" : "und.remove"), cancel: t("notice.close"),
        danger: entries.every((e) => !e.movable),
        validate: () => (chosen.size ? null : t("und.pick")) }),
    });
    if (!a.ok || locked) return null;
    const picked = entries.filter((e) => chosen.has(e));
    // what is moved and what is taken out, each with its own words: a removal is never
    // hidden behind a move
    const out = [picked.filter((e) => e.movable), picked.filter((e) => !e.movable)];
    const words = out.map((some, i) => {
      if (!some.length) return "";
      const hit = rows.filter((r) => some.some((e) => e.node_type === r.node_type && e.key === r.key));
      const list = some.slice(0, 12).map((e) => `· ${e.node_type} · ${e.key} (${nodes(e.count)})${e.ours ? ` — ${t("und.ours")}` : ""}`);
      if (some.length > 12) list.push(`· ${tn("und.more", some.length - 12)}`);
      return `${t(i ? "und.confirm" : "und.confirmMove", { values: values(some.reduce((k, e) => k + e.count, 0)), nodes: nodes(nodesIn(hit)) })}\n\n${list.join("\n")}`;
    }).filter(Boolean);
    const sure = await askConfirm(`${words.join("\n\n")}\n\n${t("und.confirmAfter")}`,
      { title: t("und.title"), ok: t(out[0].length ? (out[1].length ? "und.confirmBothOk" : "und.confirmMoveOk") : "und.confirmOk"),
        danger: !!out[1].length, kind: "undeclared-confirm" });
    if (sure) return picked;
    // «Cancel» goes back to the list, the choice as it was
  }
}
