/**
 * MICRO-PT58 (E.D., 14 Dec 2026, sheet p. 1 of the Study panel: «manca un
 * search anche per questa finestra», «manca il triangolo per collassare le
 * sezioni») · THE SECTIONS OF THE STUDY WINDOW, closed and opened, and its
 * SEARCH.
 *
 * The Study window is drawn by several renderers (the card and the dashboard,
 * the Study setup, the bibliography, the study panel with the georeference):
 * each one writes its headings (`h3.insp-sect`, `.insp-section-title`) and,
 * inside the study's part, its group titles (`.insp-group-title`: This study,
 * Where it took place, The thing in the world, The project). Rather than
 * teaching five renderers to fold, this pass reads what they drew:
 *
 *   · every run of siblings that starts at a heading becomes a section
 *     (`.study-sect[data-study-sect=<key>]`), its heading a toggle with the
 *     triangle (▾ open, ▸ closed); inside a section, a run that starts at a
 *     group title becomes a sub-section, folded the same way;
 *   · the key is the heading's `data-study-sect` when its renderer gave one,
 *     else its words made into a slug — the state of each key is remembered
 *     (`emstudio.study.closed`, one list for the window);
 *   · the SEARCH hides what does not match: a section whose heading matches
 *     shows whole; otherwise its fields are kept or hidden one by one (a field
 *     is its label with what follows it up to the next label; a line of the
 *     card, a row of the dashboard); a section with nothing left is hidden; a
 *     closed section that matches is opened while the query lasts. The words
 *     behind a «?» count too: the explanations moved into the tooltips are
 *     still found (MICRO-PT58 point 3).
 *
 * Pure DOM, no store: the caller hands the closed keys and saves them.
 */

const HEAD = "h3.insp-sect, .insp-section-title";
const SUB = ".insp-group-title";
const STORE_KEY = "emstudio.study.closed";

export function loadClosed(): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(STORE_KEY) ?? "[]");
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  } catch { return new Set(); }
}
export function saveClosed(s: Set<string>): void {
  try { localStorage.setItem(STORE_KEY, JSON.stringify([...s])); } catch { /* private mode */ }
}

/** a heading's key: its renderer's, else its words (the «?» and the triangle left out) */
export function sectKey(h: HTMLElement): string {
  if (h.dataset.studySect) return h.dataset.studySect;
  const words = [...h.childNodes].filter((n) => n.nodeType === 3 || !(n as HTMLElement).matches?.(".help-glyph, .win-help, .study-tri"))
    .map((n) => n.textContent ?? "").join(" ");
  return words.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "section";
}

function matchesHead(el: Element): boolean {
  return el.matches(HEAD);
}

/** wrap the runs of `parent`'s children that start at a heading (`isHead`) */
function wrapRuns(parent: Element, isHead: (e: Element) => boolean, cls: string, closed: Set<string>,
                  onToggle: (key: string, closed: boolean) => void): HTMLElement[] {
  const kids = [...parent.children];
  const out: HTMLElement[] = [];
  let cur: { sect: HTMLElement; body: HTMLElement } | null = null;
  for (const k of kids) {
    // a block that opens with its own heading (the georeference's box, the
    // objects of the study) is a section of its own, folded inside itself:
    // it ends the run before it, it does not join it
    if (!isHead(k) && k.firstElementChild && isHead(k.firstElementChild)) { cur = null; continue; }
    if (isHead(k)) {
      const h = k as HTMLElement;
      const key = sectKey(h);
      const sect = document.createElement("div");
      sect.className = cls;
      sect.dataset.studySect = key;
      const body = document.createElement("div");
      body.className = "study-sect-body";
      parent.insertBefore(sect, h);
      sect.append(h, body);
      h.classList.add("study-sect-head");
      h.dataset.studySectHead = key;
      h.setAttribute("role", "button");
      h.tabIndex = 0;
      const tri = document.createElement("span");
      tri.className = "study-tri";
      tri.setAttribute("aria-hidden", "true");
      h.prepend(tri);
      const paint = (shut: boolean) => {
        sect.classList.toggle("study-sect-closed", shut);
        tri.textContent = shut ? "▸" : "▾";
        h.setAttribute("aria-expanded", String(!shut));
      };
      paint(closed.has(key));
      const toggle = (e: Event) => {
        // a «?», a button, a field inside the heading keep their own click
        const own = (e.target as HTMLElement).closest?.(".help-glyph, .win-help, button, input, select, textarea, a");
        if (own && own !== h && h.contains(own)) return;
        const shut = !sect.classList.contains("study-sect-closed");
        paint(shut);
        onToggle(key, shut);
      };
      h.addEventListener("click", toggle);
      h.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(e); } });
      cur = { sect, body };
      out.push(sect);
    } else if (cur) {
      cur.body.appendChild(k);
    }
  }
  return out;
}

/**
 * Fold the Study window drawn in `root`: the sections (headings) and, inside
 * them, the sub-sections (group titles). Idempotent on a fresh render only
 * (the window is drawn anew at every refresh).
 */
export function sectionize(root: HTMLElement, closed: Set<string>, onToggle: (key: string, closed: boolean) => void): HTMLElement[] {
  // the containers that hold headings among their children
  const parents = new Set<Element>();
  for (const h of root.querySelectorAll(HEAD)) if (h.parentElement && !h.closest(".study-sect")) parents.add(h.parentElement);
  const sects: HTMLElement[] = [];
  for (const p of parents) sects.push(...wrapRuns(p, matchesHead, "study-sect", closed, onToggle));
  for (const s of sects) {
    const body = s.querySelector(":scope > .study-sect-body");
    if (body && body.querySelector(`:scope > ${SUB}`))
      wrapRuns(body, (e) => e.matches(SUB), "study-sect study-sub", closed, onToggle);
  }
  return sects;
}

/** the words of an element a search reads: its text, the values and
 *  placeholders of its fields, the tooltips of its «?» */
function wordsOf(e: Element): string {
  const parts: string[] = [e.textContent ?? ""];
  const all = [e, ...e.querySelectorAll("input, textarea, select, [title], [aria-label]")];
  for (const x of all) {
    const h = x as HTMLInputElement;
    if ((h.tagName === "INPUT" || h.tagName === "TEXTAREA") && h.value) parts.push(h.value);
    if (h.tagName === "INPUT" && h.placeholder) parts.push(h.placeholder);
    if (h.tagName === "SELECT") parts.push((h as unknown as HTMLSelectElement).selectedOptions?.[0]?.textContent ?? "");
    // a «?»: its words (its title is moved to data-help-tip at the first hover, help-tip.ts)
    if (x.classList?.contains("help-glyph") || x.classList?.contains("win-help"))
      parts.push(x.getAttribute("title") || (x as HTMLElement).dataset.helpTip || x.getAttribute("aria-label") || "");
  }
  return parts.join(" ").toLowerCase();
}

/** a section's body, cut into its fields: a label with what follows it up to
 *  the next label; the card's lines (key + value); every other child alone */
function fieldsOf(body: Element): Element[][] {
  const out: Element[][] = [];
  const kids = [...body.children];
  let cur: Element[] | null = null;
  for (const k of kids) {
    if (k.classList.contains("desk-card-grid")) {
      const cells = [...k.children];
      for (let i = 0; i < cells.length; i += 2) out.push(cells.slice(i, i + 2));
      cur = null;
      continue;
    }
    if (k.matches("label.insp-field-label, .insp-field-label")) { cur = [k]; out.push(cur); continue; }
    if (cur && !k.matches(".study-sect, .desk-row, .georef-grid, .insp-canvas")) { cur.push(k); continue; }
    if (k.classList.contains("georef-grid")) { for (const c of k.children) out.push([c]); cur = null; continue; }
    cur = null;
    out.push([k]);
  }
  return out;
}

const show = (e: Element, on: boolean) => { (e as HTMLElement).classList.toggle("study-hit-hidden", !on); };

/** apply the query (empty: everything back as the user left it) */
export function filterStudy(root: HTMLElement, query: string): { sections: number; shown: number } {
  const q = query.trim().toLowerCase();
  for (const e of root.querySelectorAll(".study-hit-hidden")) e.classList.remove("study-hit-hidden");
  for (const e of root.querySelectorAll(".study-sect-search-open")) e.classList.remove("study-sect-search-open");
  root.classList.toggle("study-searching", !!q);
  // the outermost sections (one nested in a field — the objects inside the
  // HDT of the study — is read with that field)
  const top = ([...root.querySelectorAll(".study-sect:not(.study-sub)")] as HTMLElement[])
    .filter((s) => !s.parentElement?.closest(".study-sect"));
  if (!q) return { sections: top.length, shown: top.length };
  const terms = q.split(/\s+/).filter(Boolean);
  const hit = (s: string) => terms.every((t) => s.includes(t));
  const doSect = (s: Element): boolean => {
    const head = s.querySelector(":scope > .study-sect-head");
    const body = s.querySelector(":scope > .study-sect-body");
    if (head && hit(wordsOf(head))) return true;   // the heading matches: the whole section
    let any = false;
    if (body) for (const f of fieldsOf(body)) {
      const sub = f.length === 1 && f[0].classList.contains("study-sect") ? f[0] : null;
      const on = sub ? doSect(sub) : hit(f.map(wordsOf).join(" "));
      for (const e of f) show(e, on);
      any ||= on;
    }
    return any;
  };
  let shown = 0;
  for (const s of top) {
    const on = doSect(s);
    show(s, on);
    if (on) { shown++; s.classList.add("study-sect-search-open"); for (const x of s.querySelectorAll(".study-sect")) x.classList.add("study-sect-search-open"); }
  }
  // what stands outside every section, beside them (a note after a block
  // folded inside itself): kept only if it matches
  const parents = new Set(top.map((s) => s.parentElement).filter((p): p is HTMLElement => !!p));
  for (const p of parents) for (const k of p.children)
    if (!k.classList.contains("study-sect") && !k.querySelector(".study-sect")) show(k, hit(wordsOf(k)));
  return { sections: top.length, shown };
}
