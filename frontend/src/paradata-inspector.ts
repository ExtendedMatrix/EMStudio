/**
 * CATENA · the paradata chain in the Inspector — the property card.
 *
 * For a unit (or a document, or an epoch: every node `has_property` admits) one
 * card per property: name and value, the chain DOCUMENT → PLACE → EXTRACTOR
 * (→ COMBINER) → PROPERTY with every link clickable (the place opens the
 * document on it), each reading's result and geometry badge,
 * its description (editable here, the SECONDARY place; the document's window is
 * the main one), «Usa come valore», and — for a property with more than one owner
 * — «condivisa con X» / «ereditata da X». «Eredita da…» opens the link component
 * on the properties of the other units. Nothing here is automatic.
 *
 * For an EXTRACTOR: its place in the chain and its description. For a DOCUMENT:
 * the readings of it. The logic lives in `paradata-chain.ts`; this file only
 * draws and calls back.
 */
import { t } from "./i18n";
import { typeKeyOf } from "./file-type";
import { glyphByKey, glyphSvg } from "./glyphs";
import { propertyLabel } from "./rules";
import type { DocumentStore } from "./model";
import {
  extractorsOfProperty,
  geometryOf,
  geometryValueOf,
  isGeometryProperty,
  restoreGeometryValue,
  takesReadingAsValue,
  measureText,
  ownersOf,
  propertiesOf,
  propertyOfExtractor,
  propertyValue,
  provenanceOf,
  readingsOfDocument,
  resultOf,
  setReadingDescription,
  sourceOf,
  type Geometry,
} from "./paradata-chain";
import type { EmNode } from "./types";
import { mediumOfFile, type Medium } from "./doc-form";

export interface ChainUi {
  store: DocumentStore;
  isUnit: (nodeType: string | undefined) => boolean;
  /** may this node own a property (has_property from the datamodel)? */
  canOwnProperty: (nodeType: string | undefined) => boolean;
  jump: (id: string) => void;
  /** «Eredita da…» — open the link component for this owner */
  inherit: (ownerId: string, anchor: HTMLElement) => void;
  /** «+ lettura» — from where, then the document's window */
  addReading?: (propertyId: string, anchor: HTMLElement) => void;
  /** FONTE · «Prendi da un'altra proprietà…» — the unit, then its property */
  takeFromProperty?: (propertyId: string, anchor: HTMLElement) => void;
  /** FONTE · «US 12 · essenza»: a property named with its unit */
  composedName?: (propertyId: string) => string;
  /** open the document's window on this reading */
  openReading?: (extractorId: string) => void;
  /** LUOGO · open the document on the reading's place (shown, not re-armed) */
  openPlace?: (extractorId: string) => void;
  /** AUDIT N8 · the words of «Leggi» — «Leggi → Fonti» when it changes space */
  readLabel?: () => string;
  /** «Usa come valore» */
  useAsValue: (extractorId: string) => void;
  /** the AI chip of a node ("" when the node is not AI-assisted) */
  aiChip?: (nodeId: string) => HTMLElement | null;
  /** the extra rows a document shows (dating, phase 6) */
  documentExtras?: (host: HTMLElement, documentId: string) => void;
  /** MICRO-VIEWER-UNICO p.4 · «Interpretazione» on an extraction that feeds no
   *  property yet (born in the Viewer): which property it reads */
  linkExtraction?: (extractorId: string, anchor: HTMLElement) => void;
  /** MICRO-UX2 p.09 · is this document graphic (an image, a 3D model)? Its
   *  readings are always places on it: one without a place is «not placed yet» */
  graphicDoc?: (documentId: string) => boolean;
  /** MICRO-UX2 p.18 · open a document in the Viewer with its extractions */
  openDocument?: (documentId: string) => void;
}

/** MICRO-UX2 p.18–21 (E.D., dev.163, combiner: «Molto importante aggiungere
 *  pulsante che apre il viewer del documento con gli estrattori dentro») · one
 *  button per document the node's readings come from */
function viewerButtons(ui: ChainUi, docIds: string[]): HTMLElement | null {
  if (!ui.openDocument || !docIds.length) return null;
  const bar = el("div", "chain-card-acts chain-viewer-acts");
  for (const d of [...new Set(docIds)]) {
    const b = el("button", "insp-btn chain-open-viewer");
    b.type = "button";
    b.dataset.openViewer = d;
    b.innerHTML = VIEW_ICON;
    b.append(" ", t("ux2.openViewer", { doc: String(ui.store.node(d)?.name ?? d) }));
    b.title = t("ux2.openViewerTitle");
    b.addEventListener("click", () => ui.openDocument!(d));
    bar.appendChild(b);
  }
  return bar;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

const MEDIUM_ICON: Record<string, string> = { image: "▣", text: "¶", "3d": "⬡" };

/** The medium of a document, read off the file it points at (its own
 *  `data.url|filename|path`, else a linked resource's) with `mediumOfFile` —
 *  never stored as a field of its own (doc-form: no «supporto» in EM). A
 *  document with its text inline (`data.text`, e.g. from a Tropy note) is text. */
export function mediumOf(doc: EmNode | undefined, resolve: (id: string) => EmNode | undefined,
                         linked: (id: string) => string[]): Medium | null {
  if (!doc) return null;
  const d = (doc.data ?? {}) as Record<string, unknown>;
  // MICRO-FILE-DELLA-STANZA · the first that has a file (the document, else a
  // linked resource), its type from media_type → name → addresses → url
  const hasFile = (n: EmNode | undefined): boolean => {
    const nd = (n?.data ?? {}) as Record<string, unknown>;
    return [nd.url, nd.filename, nd.path].some((x) => typeof x === "string" && x);
  };
  const holder = [doc, ...linked(doc.id).map(resolve)].find(hasFile);
  if (holder) return mediumOfFile(typeKeyOf(holder).split(/[?#]/)[0]);
  if (typeof d.text === "string" && d.text) return "text";
  return null;
}

/** MICRO-UX1 p.9 · «visualizza»: an eye (currentColor, 14 px) */
const VIEW_ICON = `<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/></svg>`;

const GEO_ICON: Record<string, string> = { region2d: "▭", passage: "¶", point: "⌖", line: "⟷", polyline: "⌇" };

/** The badge of a reading's place: its kind, and for a measure its length. */
export function geometryBadge(g: Geometry | null): HTMLElement {
  if (!g) return el("span", "chain-geo none", t("chain.geo.none"));
  const m = measureText(g);
  const b = el("span", `chain-geo ${g.kind}`, `${GEO_ICON[g.kind] ?? "·"} ${t(`chain.geo.${g.kind}`)}${m ? ` · ${m}` : ""}`);
  b.dataset.kind = g.kind;
  if (m) b.dataset.measure = m;
  return b;
}

function linkBtn(ui: ChainUi, id: string, cls = ""): HTMLButtonElement {
  const n = ui.store.node(id);
  // MICRO-BADGE-PD · a property says its readable label, and its technical
  // name beside it, smaller (`rules.propertyLabel`)
  const pl = n?.node_type === "property" ? propertyLabel(n) : null;
  const b = el("button", `tv-link chain-link ${cls}`.trim(), pl ? pl.label : String(n?.name || id));
  if (pl && pl.term && pl.label !== pl.technical) b.appendChild(el("small", "prop-tech", pl.technical));
  b.type = "button";
  b.title = pl ? `${n?.node_type ?? ""} · ${pl.technical}` : `${n?.node_type ?? ""}`;
  b.addEventListener("click", () => ui.jump(id));
  return b;
}

/**
 * MICRO-PROPRIETA-PARADATI p.3 · the value of a GEOMETRY property, said: its
 * semantic shape (the value is the reference to it, s3Dgraphy `geometry.proxy`),
 * a link to it; an empty shape is «— no value», and where the reading is is
 * said beside it — the reading of an extractor («height 492.771 m») is never
 * shown as the geometry's value. A reading copied into the value field before
 * is shown as such, with «Remove it». Read-only: a geometry is not typed.
 */
export function geometryValueEl(store: DocumentStore, propertyId: string, jump: (id: string) => void): HTMLElement {
  const doc = store.doc;
  const g = geometryValueOf(doc, propertyId);
  const box = el("div", "chain-geo-value");
  box.dataset.geoValue = propertyId;
  const line = el("div", "chain-geo-line");
  if (g.empty) {
    line.appendChild(el("span", "chain-geo-none", t("chain.geoNoValue")));
    const xs = extractorsOfProperty(doc, propertyId).map((x) => String(store.node(x)?.name ?? x));
    if (xs.length) line.appendChild(el("span", "chain-geo-where",
      `; ${t(xs.length === 1 ? "chain.geoReadingIn" : "chain.geoReadingsIn", { x: xs.join(", ") })}`));
    box.dataset.empty = "1";
  }
  if (g.shape) {
    const b = el("button", "tv-link chain-link shape", g.empty ? t("chain.geoEmptyShape", { s: g.shapeName })
      : t("chain.geoShape", { s: g.shapeName }));
    b.type = "button";
    b.title = t("chain.geoShapeTitle");
    b.dataset.shape = g.shape;
    b.addEventListener("click", () => jump(g.shape!));
    if (g.empty) line.append(" · ");
    line.appendChild(b);
    if (g.file) line.appendChild(el("span", "chain-geo-file", ` · ${g.file}`));
  }
  box.appendChild(line);
  if (g.stray) {
    const n = el("div", "chain-note chain-geo-stray", t("chain.geoStray", { v: g.stray.length > 60 ? `${g.stray.slice(0, 60)}…` : g.stray }));
    if (g.shape) {
      const r = el("button", "tv-act", t("chain.geoStrayRemove"));
      r.type = "button";
      r.dataset.geoStray = propertyId;
      r.addEventListener("click", () => { restoreGeometryValue(store, propertyId); });
      n.append(" ", r);
    }
    box.appendChild(n);
  }
  return box;
}

/** One reading, in the order of the argument (LUOGO):
 *  `└ D.2 ⬡ → [⌇ polilinea · 4.031 m] → D.2.01 (→ height)` — the document, the
 *  PLACE in it (its kind, and for a measure its length; a click opens the
 *  document on that place), the extractor that read it, the property. A reading
 *  from a unit: `└ USM101 → D.2.01`. */
function readingRow(ui: ChainUi, x: string, depth: number, withProperty = false): HTMLElement {
  const doc = ui.store.doc;
  const wrap = el("div", "chain-reading");
  wrap.dataset.extractor = x;
  wrap.style.setProperty("--depth", String(depth));
  const row = el("div", "chain-row");
  // MICRO-UX1 p.7 (E.D., dev.163 p.03/25–26: «la definizione viene
  // dall'estrattore che prende l'informazione dal documento … incolonnare una
  // sopra l'altra») · the reading in the ORDER OF THE REASONING, under the
  // value it gives: `↑ D.01.24 ← text only ← D.01 👁` — the extractor, the place
  // it looked at, the document; each reading a line of its own under the card
  // (it read `└ D.01 → text only → D.01.24`, the source first)
  const src = sourceOf(doc, x);
  const from: HTMLElement[] = [];      // the place and the source, read from right to left
  if (src) {
    const link = linkBtn(ui, src.id, src.kind);
    if (src.kind === "document") {
      const g = geometryOf(doc, x);
      const badge = geometryBadge(g);
      // MICRO-UX2 p.09 (E.D., dev.163: «Questa parte è sempre grafica: immagine o
      // 3D, hanno sempre estrattori visivi») · on an image or a 3D model a
      // reading without a place is not «text only»: it is not placed yet
      if (!g && ui.graphicDoc?.(src.id)) { badge.textContent = t("ux2.geoUnplaced"); badge.classList.add("unplaced"); badge.title = t("ux2.geoUnplacedTitle"); }
      badge.classList.add("chain-place");
      if (g && ui.openPlace) {
        const b = el("button", badge.className);
        b.type = "button";
        b.textContent = badge.textContent;
        Object.assign(b.dataset, badge.dataset);
        b.dataset.place = g.regionId ?? "";
        b.title = t("chain.openPlace");
        b.addEventListener("click", () => ui.openPlace!(x));
        from.push(b);
      } else from.push(badge);
      const docBox = el("span", "chain-doc");
      docBox.appendChild(link);
      const m = mediumOf(ui.store.node(src.id), (id) => ui.store.node(id),
        (id) => doc.graph.edges.filter((e) => e.source === id && e.edge_type === "has_linked_resource").map((e) => e.target));
      if (m) {
        const tag = el("span", "chain-medium", MEDIUM_ICON[m]);
        tag.title = t(`chain.medium.${m}`);
        docBox.appendChild(tag);
      }
      // MICRO-UX1 p.9 (E.D., dev.163 p.04/30: «se clicco su scritto apro il
      // nodo, se clicco su Read espongo il contenuto del documento … accanto a
      // ogni scritto un pulsante con icona "visualizza"») · «Read» is the eye
      // beside the document's name: the name selects the document, the eye
      // shows the passage in the Viewer
      if (ui.openReading) {
        const a = el("button", "chain-view");
        a.type = "button";
        a.innerHTML = VIEW_ICON;
        const words = ui.readLabel?.() ?? t("chain.read");
        a.title = `${words} — ${t("chain.readHint")}`;
        a.setAttribute("aria-label", words);
        a.dataset.view = x;
        a.addEventListener("click", () => ui.openReading!(x));
        docBox.appendChild(a);
      }
      from.push(docBox);
    } else if (src.kind === "property") {
      // FONTE · the reading of another unit's property: the master, named
      // with its unit, and what was read (a click on it reaches the master)
      if (ui.composedName) link.textContent = ui.composedName(src.id);
      const read = (ui.store.node(x)?.data as Record<string, unknown> | undefined)?.read_value;
      from.push(el("span", "chain-medium unit", read == null ? t("fonte.fromProperty")
        : t("fonte.readAs", { v: String(read) })), link);
    } else from.push(el("span", "chain-medium unit", t("chain.fromUnit")), link);
  } else from.push(el("span", "chain-nosrc", t("chain.noSource")));
  if (withProperty) {
    const p = propertyOfExtractor(doc, x);
    if (p) row.append(linkBtn(ui, p, "p"), el("span", "chain-ar", "←"));
  } else row.appendChild(el("span", "chain-ar chain-up", "↑"));
  row.appendChild(linkBtn(ui, x, "x"));
  const chip = ui.aiChip?.(x);
  if (chip) row.appendChild(chip);
  for (const f of from) row.append(el("span", "chain-ar", "←"), f);
  wrap.appendChild(row);

  const desc = el("div", "chain-desc");
  const x0 = ui.store.node(x);
  const ta = el("span", "chain-desc-text");
  ta.contentEditable = "true";
  ta.dataset.xdesc = x;
  ta.dataset.ph = t("chain.descPh");
  ta.textContent = String(x0?.description ?? "");
  ta.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ta.blur(); }
    e.stopPropagation();
  });
  ta.addEventListener("blur", () => setReadingDescription(ui.store, x, (ta.textContent ?? "").trim()));
  desc.appendChild(ta);
  const res = resultOf(doc, x);
  if (res) desc.appendChild(el("b", "chain-result", res.length > 80 ? `${res.slice(0, 80)}…` : res));
  const acts = el("span", "chain-acts");
  // MICRO-VIEWER-UNICO p.4 · an extraction of the document that feeds nothing
  // yet: «Interpretazione» says which property it reads
  if (!propertyOfExtractor(doc, x) && ui.linkExtraction) {
    const b = el("button", "tv-act chain-interpret", t("chain.addReading"));
    const xg = glyphByKey("extractor");
    if (xg) { const ic = el("span", "chain-glyph"); ic.innerHTML = glyphSvg(xg, null, 14); b.prepend(ic); }
    b.type = "button";
    b.title = t("chain.linkExtractionTitle");
    b.dataset.linkExtraction = x;
    b.addEventListener("click", () => ui.linkExtraction!(x, b));
    acts.appendChild(b);
  }
  // MICRO-PROPRIETA-PARADATI p.3 · the reading becomes the value only by this
  // explicit gesture, and never on a geometry (its value is its shape)
  const fed = propertyOfExtractor(doc, x);
  if (res && fed && !takesReadingAsValue(ui.store.node(fed))) desc.title = t("chain.geoUseValueNo");
  if (res && fed && takesReadingAsValue(ui.store.node(fed))) {
    const u = el("button", "tv-act", t("chain.useValue"));
    u.type = "button";
    u.title = res;
    u.addEventListener("click", () => ui.useAsValue(x));
    acts.appendChild(u);
  }
  if (acts.childNodes.length) desc.appendChild(acts);
  wrap.appendChild(desc);
  return wrap;
}

/** The card of one property, as seen from `ownerId`. */
export function propertyCard(ui: ChainUi, propertyId: string, ownerId: string | null): HTMLElement {
  const store = ui.store;
  const doc = store.doc;
  const p = store.node(propertyId);
  const card = el("div", "chain-card");
  card.dataset.property = propertyId;
  const owners = ownersOf(doc, propertyId);
  const orig = owners.find((o) => o.original)?.owner ?? null;
  const heir = !!ownerId && owners.length > 1 && orig !== ownerId
    && !!owners.find((o) => o.owner === ownerId)?.inherited;
  if (owners.length > 1) {
    const tag = el("div", "chain-shared");
    tag.appendChild(el("span", "", heir ? `⟲ ${t("chain.inheritedFrom")} ` : `⟲ ${t("chain.sharedWith")} `));
    const others = heir && orig ? [orig] : owners.map((o) => o.owner).filter((o) => o !== ownerId);
    others.forEach((o, i) => {
      if (i) tag.append(" · ");
      tag.appendChild(linkBtn(ui, o));
    });
    card.appendChild(tag);
    if (heir) card.classList.add("heir");
  }
  const head = el("div", "chain-prop");
  head.appendChild(linkBtn(ui, propertyId, "p"));
  if (isGeometryProperty(p)) {
    const chip0 = ui.aiChip?.(propertyId);
    if (chip0) head.appendChild(chip0);
    card.appendChild(head);
    card.appendChild(geometryValueEl(store, propertyId, ui.jump));
    return chainBody(ui, card, propertyId, heir);
  }
  const val = el("input", "chain-value");
  val.value = propertyValue(p);
  val.placeholder = t("chain.valuePh");
  // an heir instances the property: the value is corrected where it was made
  if (heir) { val.readOnly = true; val.title = t("chain.heirValue"); }
  val.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") val.blur(); });
  val.addEventListener("change", () => {
    if (val.value.trim() !== propertyValue(store.node(propertyId))) store.setPropertyValue(propertyId, val.value);
  });
  head.appendChild(val);
  const chip = ui.aiChip?.(propertyId);
  if (chip) head.appendChild(chip);
  card.appendChild(head);
  return chainBody(ui, card, propertyId, heir);
}

/** The card's chain under its head: the combiners and readings, the gestures. */
function chainBody(ui: ChainUi, card: HTMLElement, propertyId: string, heir: boolean): HTMLElement {
  const store = ui.store;
  const doc = store.doc;
  const prov = provenanceOf(doc, propertyId);
  for (const c of prov.combiners) {
    const row = el("div", "chain-row comb");
    row.append(el("span", "chain-ar chain-up", "↑"), linkBtn(ui, c, "c"));
    const d = String(store.node(c)?.description ?? "");
    if (d) row.appendChild(el("span", "chain-d", d));
    card.appendChild(row);
    for (const x of prov.combined.get(c) ?? []) card.appendChild(readingRow(ui, x, 1));
  }
  for (const x of prov.direct) card.appendChild(readingRow(ui, x, 0));
  if (!extractorsOfProperty(doc, propertyId).length)
    card.appendChild(el("p", "chain-note", t("chain.noReading")));
  if (ui.addReading && !heir) {
    const acts = el("div", "chain-card-acts");
    // MICRO-PULIZIA p.6 · «Reading» is «Interpretation»: the button carries the
    // EXTRACTOR's glyph (the visual rules', the one the canvas draws) because
    // what it makes is an extractor; the second source keeps its sentence
    const second = prov.direct.length > 0 && !prov.combiners.length;
    const b = el("button", "insp-btn", second ? t("chain.addSource") : t("chain.addReading"));
    const xg = glyphByKey("extractor");
    if (xg && !second) {
      const ic = el("span", "chain-glyph");
      ic.innerHTML = glyphSvg(xg, null, 16);
      b.prepend(ic);
    }
    b.title = second ? t("chain.combinerHint") : t("chain.addReadingTitle");
    b.type = "button";
    b.dataset.addReading = propertyId;
    b.addEventListener("click", () => ui.addReading!(propertyId, b));
    acts.appendChild(b);
    if (ui.takeFromProperty) {
      const tb = el("button", "insp-btn", t("fonte.take"));
      tb.type = "button";
      tb.dataset.takeFrom = propertyId;
      tb.title = t("fonte.takeHint");
      tb.addEventListener("click", () => ui.takeFromProperty!(propertyId, tb));
      acts.appendChild(tb);
    }
    card.appendChild(acts);
    if (prov.direct.length && !prov.combiners.length)
      card.appendChild(el("p", "chain-note", t("chain.combinerHint")));
  }
  return card;
}

/** MICRO-UX2 p.30 · the act that made a proxy: the shape (the proxy), and the
 *  documents it was made on — one (the extractor's words the comment) or
 *  several together (the combiner's words the comment, in the chain below) —
 *  each with what it is and «Open in the Viewer». Nothing said yet: said so. */
function creationAct(ui: ChainUi, propertyId: string): HTMLElement {
  const doc = ui.store.doc;
  const box = el("div", "chain-creation");
  box.dataset.creationAct = propertyId;
  const prov = provenanceOf(doc, propertyId);
  const xs = [...prov.direct, ...prov.combiners.flatMap((c) => prov.combined.get(c) ?? [])];
  const docs: string[] = [];
  for (const x of xs) { const s0 = sourceOf(doc, x); if (s0?.kind === "document" && !docs.includes(s0.id)) docs.push(s0.id); }
  box.appendChild(el("div", "chain-creation-says", !docs.length ? t("ux2.creationNone")
    : prov.combiners.length ? t("ux2.creationMany", { n: String(docs.length) }) : t("ux2.creationOne")));
  for (const d of docs) {
    const n = ui.store.node(d);
    const row = el("div", "chain-creation-doc");
    row.dataset.madeOn = d;
    const m = mediumOf(n, (id) => ui.store.node(id),
      (id) => doc.graph.edges.filter((e) => e.source === id && e.edge_type === "has_linked_resource").map((e) => e.target));
    const rms = doc.graph.edges.filter((e) => e.source === d && (e.edge_type === "has_representation_model" || e.edge_type === "has_representation_model_doc")).length;
    const glyph = el("span", "chain-creation-glyph", rms ? MEDIUM_ICON["3d"] : m ? MEDIUM_ICON[m] : "▧");
    row.appendChild(glyph);
    row.appendChild(linkBtn(ui, d));
    const facts = [rms ? t("ux2.creationModels", { n: String(rms) }) : m ? t(`chain.medium.${m}`) : "",
      String(n?.description ?? "").slice(0, 70)].filter(Boolean).join(" · ");
    if (facts) row.appendChild(el("span", "chain-creation-facts", facts));
    if (ui.openDocument) {
      const b = el("button", "chain-view");
      b.type = "button";
      b.innerHTML = VIEW_ICON;
      b.dataset.openViewer = d;
      b.title = t("ux2.openViewer", { doc: String(n?.name ?? d) });
      b.setAttribute("aria-label", b.title);
      b.addEventListener("click", () => ui.openDocument!(d));
      row.appendChild(b);
    }
    box.appendChild(row);
  }
  return box;
}

/**
 * Draw the chain section for the selected node into the inspector host, just
 * before «Connections». Returns false when the node has no chain to show.
 */
export function renderChainSection(host: HTMLElement, ui: ChainUi, nodeId: string): boolean {
  host.querySelector(".insp-chain")?.remove();
  const store = ui.store;
  const node = store.node(nodeId);
  if (!node) return false;
  const sec = el("section", "insp-chain");
  const doc = store.doc;
  const docOf = (x: string): string[] => { const s0 = sourceOf(doc, x); return s0?.kind === "document" ? [s0.id] : []; };
  if (node.node_type === "extractor") {
    sec.appendChild(el("h3", "insp-sect", t("chain.reading")));
    sec.appendChild(readingRow(ui, nodeId, 0, true));
    const vb = viewerButtons(ui, docOf(nodeId));
    if (vb) sec.appendChild(vb);
  } else if (node.node_type === "combiner") {
    sec.appendChild(el("h3", "insp-sect", t("chain.reasoning")));
    // the documents its readings come from: open in the Viewer, with the extractors
    const reads = doc.graph.edges.filter((e) => e.source === nodeId && e.edge_type === "combines").map((e) => e.target);
    const vb = viewerButtons(ui, reads.flatMap(docOf));
    if (vb) sec.appendChild(vb);
    const p = doc.graph.edges.find((e) => e.target === nodeId && e.edge_type === "has_data_provenance")?.source;
    if (p) sec.appendChild(propertyCard(ui, p, null));
  } else if (node.node_type === "property") {
    const geo = isGeometryProperty(node);
    // MICRO-UX2 p.30 (E.D., dev.163: «Un caso DAVVERO importante da mostrare:
    // l'atto di creazione di un proxy») · a geometry's chain IS the act that
    // made the proxy: titled so, opened by the documents it was made on
    const ch = el("h3", "insp-sect", t(geo ? "ux2.creationSect" : "chain.chain"));
    if (geo) { ch.dataset.sect = "creation"; ch.title = t("ux2.creationTip"); }
    sec.appendChild(ch);
    if (geo) sec.appendChild(creationAct(ui, nodeId));
    // MICRO-UX2 p.25 (E.D., dev.163: the card's head circled with the Inspector's
    // head, «ridondanza») · on the property's own Inspector its card does not
    // say its name and value again: the head says them; the chain starts at ↑
    const own = propertyCard(ui, nodeId, null);
    own.classList.add("chain-own");
    sec.appendChild(own);
  } else if (ui.canOwnProperty(node.node_type)) {
    const props = propertiesOf(doc, nodeId);
    // MICRO-UX1 p.12 (E.D., dev.163 p.07/09: «PARADATA · 0 · No property yet»
    // on an author, a document: «Non ha senso») · an empty Paradata is drawn
    // only on a unit, where «Inherit from…» gives it its first property
    const unit = ui.isUnit(node.node_type);
    if (props.length || unit) {
      const ph = el("h3", "insp-sect", t("chain.paradata", { n: String(props.length) }));
      ph.dataset.sect = "paradata";
      sec.appendChild(ph);
    }
    if (!props.length && unit) sec.appendChild(el("p", "chain-note", t("chain.noProperty")));
    for (const p of props) sec.appendChild(propertyCard(ui, p, nodeId));
    if (ui.isUnit(node.node_type)) {
      const acts = el("div", "chain-card-acts");
      const b = el("button", "insp-btn", t("chain.inherit"));
      b.type = "button";
      b.title = t("chain.inheritHint");
      b.dataset.inherit = nodeId;
      b.addEventListener("click", () => ui.inherit(nodeId, b));
      acts.appendChild(b);
      sec.appendChild(acts);
    }
    if (node.node_type === "document") {
      const reads = readingsOfDocument(doc, nodeId);
      // MICRO-VIEWER-UNICO p.5 · «Estrazioni da questo documento»: each one goes
      // to its place in the Viewer (the badge of its place), the free ones say
      // «Interpretazione»
      const h = el("h3", "insp-sect", t("chain.extractionsOf", { n: String(reads.length) }));
      h.dataset.sect = "extractions";
      sec.appendChild(h);
      if (reads.length && ui.graphicDoc?.(nodeId)) { const vb = viewerButtons(ui, [nodeId]); if (vb) sec.appendChild(vb); }
      if (!reads.length) sec.appendChild(el("p", "chain-note", t("chain.noExtraction")));
      for (const x of reads) sec.appendChild(readingRow(ui, x, 0, true));
      ui.documentExtras?.(sec, nodeId);
    }
  } else return false;
  if (!sec.childElementCount) return false;
  // before «Connections» (found by its mark: its words are the language's)
  const conn = host.querySelector("h3.insp-sect[data-sect=connections]")
    ?? [...host.querySelectorAll("h3.insp-sect")].find((h) => h.textContent === "Connections");
  if (conn) conn.before(sec);
  else host.appendChild(sec);
  return true;
}
