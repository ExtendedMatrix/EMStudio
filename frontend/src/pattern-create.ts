/**
 * MICRO-PT5 (E.D., 7 Dec 2026, dev.169 on Templu Mare v13: «Come posso creare
 * nuovi pattern o scale più alte? Ad esempio "Tempio", Città, Provincia
 * Romana») · CREATING A PATTERN, OF A WIDER SCALE TOO.
 *
 *   · «Group into a pattern…»: patterns or units selected → a NEW pattern
 *     (name, scale, role, epoch, the pattern it is inside) with the
 *     memberships `is_in_functional_unit` from each of them (a pattern in
 *     several patterns: a network, never a tree);
 *   · «New pattern…»: the same dialog with no member — a pattern drawn from
 *     above, its content not known (the «descending» identity, the circle «?»);
 *   · a pattern put inside another one afterwards (a circle dropped on a
 *     circle, the Inspector's «Part of…») and taken out (the Inspector).
 *
 * The scale is DECLARED (decision «il pattern è la chiave della scala», 5 Dec
 * 2026: «come si attribuisce un elemento a un'epoca»), never derived: the form
 * only PROPOSES the step above the widest scale of the members.
 *
 * EMBARGO (MICRO-SEG30): part of the function `functional-matrix`. Reached
 * ONLY through `FM_ON` in main.ts; its texts (`pt5.*`) live in the
 * `LAB_TEXTS` blocks of i18n.ts. What is here is PURE (no store; no DOM but
 * the dialog's body): main.ts writes the plan as ONE step of the store.
 */
import { FU_TYPE, MEMBER_EDGE, SCALES, type JarDoc, type JarNode } from "./functional-jar";

/** the roles of a pattern (node datamodel 1.6.61 `pattern_role`, an OPEN
 *  vocabulary), the exemplar first: the default of a new pattern */
export const ROLES = ["exemplar", "type", "variety", "variant"] as const;

const isFu = (n: JarNode | undefined): boolean => n?.node_type === FU_TYPE;
const scaleOf = (n: JarNode | undefined): string | null => {
  const s = (n?.data as { scale?: unknown } | undefined)?.scale;
  return typeof s === "string" && (SCALES as readonly string[]).includes(s) ? s : null;
};

/**
 * The scale a new pattern over `members` is PROPOSED with: the step above the
 * widest scale its members declare (six rooms → building); the widest of the
 * vocabulary («territory») when they already are there — nothing above it to
 * propose (MICRO-PT5 p.4: the question for E.D.); «room» when no member says
 * a scale (units: the jar's default, MF05); `fallback` for a pattern with no
 * member at all.
 */
export function proposedScale(doc: JarDoc, members: readonly string[], fallback = "building"): string {
  const by = new Map(doc.nodes.map((n) => [n.id, n]));
  if (!members.length) return fallback;
  const idx = members.map((id) => scaleOf(by.get(id))).filter((s): s is string => !!s)
    .map((s) => (SCALES as readonly string[]).indexOf(s));
  if (!idx.length) return "room";
  const widest = Math.min(...idx);
  return SCALES[Math.max(0, widest - 1)];
}

/** the patterns `unit` is directly inside (its memberships toward a pattern) */
export function parentsOf(doc: JarDoc, unit: string): string[] {
  const by = new Map(doc.nodes.map((n) => [n.id, n]));
  return doc.edges.filter((e) => e.edge_type === MEMBER_EDGE && e.source === unit && isFu(by.get(e.target))).map((e) => e.target);
}

/** the patterns nested in `unit` (itself included), by the membership */
export function nestedIn(doc: JarDoc, unit: string): Set<string> {
  const by = new Map(doc.nodes.map((n) => [n.id, n]));
  const out = new Set<string>();
  const todo = [unit];
  while (todo.length) {
    const cur = todo.pop()!;
    if (out.has(cur)) continue;
    out.add(cur);
    for (const e of doc.edges) if (e.edge_type === MEMBER_EDGE && e.target === cur && isFu(by.get(e.source))) todo.push(e.source);
  }
  return out;
}

/**
 * The patterns a node may be put INSIDE (the Inspector's «Part of…», the
 * dialog's «Inside», the menu's «Put inside…»): every pattern but the node
 * itself, ALL those nested in it (a cycle) and those it is already in. Sorted
 * by scale (the widest first), then by name.
 *
 * MICRO-PT10 (E.D., 7 Dec 2026, Templu v14: «Fa parte di» offered Columnade,
 * Courtyard, Temple… — patterns inside TempluMare, which the new pattern
 * holds: a cycle) · `higherThan`: by default only the patterns of a strictly
 * WIDER scale than that one (a pattern that declares no scale stays offered:
 * nothing to compare [scelta PT10]); `banned`: more nodes whose descendants
 * are excluded too (the members of a pattern being made).
 */
export function parentChoices(doc: JarDoc, node: string | null,
                              o: { higherThan?: string | null; banned?: readonly string[] } = {}): Array<{ id: string; name: string; scale: string | null }> {
  const banned = node ? nestedIn(doc, node) : new Set<string>();
  for (const b of o.banned ?? []) for (const x of nestedIn(doc, b)) banned.add(x);
  const already = new Set(node ? parentsOf(doc, node) : []);
  const rank = (s: string | null) => (s ? (SCALES as readonly string[]).indexOf(s) : SCALES.length);
  const by = new Map(doc.nodes.map((n) => [n.id, n]));
  const floor = o.higherThan !== undefined ? o.higherThan : node ? scaleOf(by.get(node)) : null;
  const fr = floor ? (SCALES as readonly string[]).indexOf(floor) : -1;
  return doc.nodes.filter((n) => isFu(n) && !banned.has(n.id) && !already.has(n.id))
    .map((n) => ({ id: n.id, name: String(n.name ?? n.id), scale: scaleOf(n) }))
    .filter((c) => fr < 0 || !c.scale || rank(c.scale) < fr)
    .sort((a, b) => rank(a.scale) - rank(b.scale) || a.name.localeCompare(b.name));
}

/** MICRO-PT10 · would `member` inside `into` close a cycle (into is member, or nested in it)? */
export function wouldCycle(doc: JarDoc, member: string, into: string): boolean {
  return nestedIn(doc, member).has(into);
}

/** the first match of `q` among `choices` (by name, then by scale's word) */
export function searchChoices<T extends { name: string; scale: string | null }>(choices: readonly T[], q: string,
                                                                             scaleWord: (s: string) => string): T[] {
  const s = q.trim().toLocaleLowerCase();
  if (!s) return [...choices];
  return choices.filter((c) => c.name.toLocaleLowerCase().includes(s) || (!!c.scale && scaleWord(c.scale).toLocaleLowerCase().includes(s)));
}

/** the name of a new pattern when none is written: «Pattern <n>» (free) */
export function freeName(doc: JarDoc, stem: string): string {
  const used = new Set(doc.nodes.filter(isFu).map((n) => String(n.name ?? "")));
  let n = 1;
  while (used.has(`${stem} ${n}`)) n++;
  return `${stem} ${n}`;
}

// ── the dialog's body ─────────────────────────────────────────────────────────

export interface GroupChoice {
  name: string;
  scale: string;
  role: string;
  epoch: string | null;
  parent: string | null;
}

export interface GroupForm {
  body: HTMLElement;
  /** what the form says now (read at «OK») */
  choice(): GroupChoice;
  /** the name field (focused when the dialog opens) */
  nameInput: HTMLInputElement;
}

/**
 * The body of «Group into a pattern…» / «New pattern…»: who (the members,
 * those left out and why; none: «its content is not known»), the name, the
 * scale (proposed: `scale`), the role (exemplar by default), the first epoch
 * (none by default for a pattern over patterns: its life is its members'),
 * the pattern it is inside. The datamodel's terms; the words are `t`'s.
 */
export function groupForm(o: {
  doc: Document;
  t: (k: string, v?: Record<string, string | number>) => string;
  members: Array<{ id: string; name: string }>;
  refused: Array<{ id: string; name: string; why: string }>;
  scale: string;
  /** the scales the members declare (the form says them beside the proposal) */
  memberScales: string[];
  epochs: Array<{ id: string; name: string }>;
  epoch: string | null;
  parents: Array<{ id: string; name: string; scale: string | null }>;
  namePlaceholder: string;
}): GroupForm {
  const { doc, t } = o;
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const body = el("div", "jar-form pt5-form");
  body.dataset.pt5Form = o.members.length ? "group" : "new";
  const who = el("p", "jar-who", o.members.length
    ? t("pt5.form.members", { n: o.members.length,
      list: o.members.slice(0, 12).map((m) => m.name).join(", ") + (o.members.length > 12 ? "…" : "") })
    : t("pt5.form.empty"));
  who.dataset.pt5Who = String(o.members.length);
  body.appendChild(who);
  if (o.refused.length) {
    const r = el("p", "jar-refused", t("pt5.form.refused", { n: o.refused.length,
      list: o.refused.slice(0, 8).map((x) => `${x.name} (${t(`jar.why.${x.why}`)})`).join(", ") }));
    r.dataset.pt5Refused = String(o.refused.length);
    body.appendChild(r);
  }
  const grid = el("div", "jar-grid");
  const field = (label: string, input: HTMLElement, key: string): HTMLElement => {
    const l = el("label", "jar-field");
    l.dataset.pt5Field = key;
    l.append(el("span", "jar-k", label), input);
    grid.appendChild(l);
    return l;
  };
  const name = el("input");
  name.type = "text"; name.dataset.pt5Name = "1"; name.placeholder = o.namePlaceholder;
  field(t("pt5.form.name"), name, "name");
  const scale = el("select");
  scale.dataset.pt5Scale = "1";
  for (const s of SCALES) { const op = el("option", undefined, t(`fm.scale.${s}`)); op.value = s; scale.appendChild(op); }
  scale.value = o.scale;
  field(t("pt5.form.scale"), scale, "scale");
  if (o.memberScales.length) {
    const from = el("p", "jar-epoch-from", t("pt5.form.scaleFrom", {
      scales: o.memberScales.map((s) => t(`fm.scale.${s}`)).join(", "), scale: t(`fm.scale.${o.scale}`) }));
    from.dataset.pt5ScaleFrom = o.memberScales.join(",");
    grid.appendChild(from);
  }
  const role = el("select");
  role.dataset.pt5Role = "1";
  for (const r of ROLES) { const op = el("option", undefined, t(`fm.role.${r}`)); op.value = r; role.appendChild(op); }
  role.value = "exemplar";
  role.title = t("fm.role.hint");
  field(t("pt5.form.role"), role, "role");
  const epoch = el("select");
  epoch.dataset.pt5Epoch = "1";
  { const op = el("option", undefined, t(o.members.length ? "jar.form.noEpoch" : "pt5.form.noEpochEmpty")); op.value = ""; epoch.appendChild(op); }
  for (const e of o.epochs) { const op = el("option", undefined, e.name); op.value = e.id; epoch.appendChild(op); }
  epoch.value = o.epoch ?? "";
  field(t("pt5.form.epoch"), epoch, "epoch");
  const parent = el("select");
  parent.dataset.pt5Parent = "1";
  // MICRO-PT10 · «Part of» offers only the patterns of a WIDER scale than the
  // one chosen (the list follows the scale select); the descendants of the
  // members are never in `parents` (a cycle)
  const rankOf = (s: string | null): number => (s ? (SCALES as readonly string[]).indexOf(s) : -1);
  const fillParents = (): void => {
    const keep = parent.value;
    parent.textContent = "";
    { const op = el("option", undefined, t("jar.form.noParent")); op.value = ""; parent.appendChild(op); }
    const fr = rankOf(scale.value);
    for (const u of o.parents) {
      if (fr >= 0 && u.scale && rankOf(u.scale) >= fr) continue;
      const op = el("option", undefined, `${u.name}${u.scale ? ` · ${t(`fm.scale.${u.scale}`)}` : ""}`);
      op.value = u.id;
      parent.appendChild(op);
    }
    parent.value = [...parent.options].some((x) => x.value === keep) ? keep : "";
    parent.dataset.pt10Higher = scale.value;
  };
  fillParents();
  scale.addEventListener("change", fillParents);
  field(t("pt5.form.parent"), parent, "parent");
  body.appendChild(grid);
  body.appendChild(el("p", "jar-note", t(o.members.length ? "pt5.form.note" : "pt5.form.noteEmpty")));
  return {
    body,
    nameInput: name,
    choice: () => ({
      name: name.value.trim(),
      scale: scale.value,
      role: role.value,
      epoch: epoch.value || null,
      parent: parent.value || null,
    }),
  };
}
