/**
 * MICRO-PT111 · A LONG TABLE ARRIVES IN SLICES.
 *
 * Measured on 23–24 Dec 2026 with the Basilica (2993 nodes): the Tabular wrote
 * every row of its sheet at once — 149 000 elements — and the page stood still
 * for 10 s on a Mac (Chromium, no slowdown) while the browser parsed them and
 * then laid them out again at every measure the windows take. With the same
 * table cut to its first rows the same open took 2.8 s.
 *
 * So the renderers keep writing their whole HTML (one string, as before), and
 * this module cuts the LONGEST `<tbody>` of that string: the first rows go into
 * the page, the others wait as strings and are added when somebody needs them —
 * scrolling near the end, a sort, a column filter, a node selected whose row is
 * further down, ↓ on the last row. Nothing is dropped: the rows that wait are
 * the very strings the renderer wrote, added in their order.
 *
 * Pure: it reads and returns strings, the page is `emdata.ts`'s.
 */

/** a sheet with more rows than this is cut */
export const SLICE_THRESHOLD = 400;
/** the rows written at once */
export const SLICE_FIRST = 200;
/** the rows added each time more are needed */
export const SLICE_CHUNK = 300;

export interface RowSlices {
  /** the HTML with the first rows of the longest body only */
  html: string;
  /** the rows that wait, each the renderer's own `<tr>…</tr>` (an attached row —
   *  a full-width form or note after its row — travels in the same string) */
  rest: string[];
  /** which `<tbody>` of the HTML (in document order) the rows belong to */
  tbodyIndex: number;
  /** the rows in all */
  total: number;
}

interface Body { index: number; inner0: number; inner1: number; rows: Array<[number, number]> }

/** a row that belongs to the one before it: one cell spanning the table (table-tools' rule) */
function attached(row: string): boolean {
  const cells = row.match(/<t[dh][\s>]/g)?.length ?? 0;
  return cells === 1 && /\bcolspan\s*=/.test(row);
}

/** the bodies of the tables in `html`, each with its top-level rows */
export function tableBodies(html: string): Body[] {
  const re = /<(\/?)(table|tbody|tr)\b[^>]*>/gi;
  const out: Body[] = [];
  // per open table: the body open in it, and the row open in that body
  const stack: Array<{ body: Body | null; rowStart: number }> = [];
  let index = 0;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    const close = m[1] === "/";
    const tag = m[2].toLowerCase();
    const top = stack[stack.length - 1];
    if (tag === "table") {
      if (close) stack.pop(); else stack.push({ body: null, rowStart: -1 });
    } else if (tag === "tbody" && top) {
      if (!close) top.body = { index: index++, inner0: m.index + m[0].length, inner1: -1, rows: [] };
      else if (top.body) { top.body.inner1 = m.index; out.push(top.body); top.body = null; }
    } else if (tag === "tr" && top?.body) {
      if (!close) top.rowStart = m.index;
      else if (top.rowStart >= 0) { top.body.rows.push([top.rowStart, m.index + m[0].length]); top.rowStart = -1; }
    }
  }
  return out;
}

/**
 * Cut the longest body of `html` when it holds more than `threshold` rows: the
 * first `first` rows stay (and the rows attached to the last of them), the
 * others are returned grouped as the table groups them. Null: nothing to cut.
 */
export function sliceRows(html: string, threshold = SLICE_THRESHOLD, first = SLICE_FIRST): RowSlices | null {
  if (html.length < 20000) return null;          // a short table: not worth a look
  const bodies = tableBodies(html);
  let best: Body | null = null;
  for (const b of bodies) if (b.inner1 >= 0 && (!best || b.rows.length > best.rows.length)) best = b;
  if (!best || best.rows.length <= threshold) return null;
  const rows = best.rows.map(([a, z]) => html.slice(a, z));
  // the groups: a row and the full-width rows attached to it
  const groups: string[] = [];
  for (const r of rows) {
    if (groups.length && attached(r)) groups[groups.length - 1] += r;
    else groups.push(r);
  }
  if (groups.length <= threshold) return null;
  const cut = best.rows[0][0];
  const keep = groups.slice(0, first).join("");
  const end = best.rows[best.rows.length - 1][1];
  return {
    html: html.slice(0, cut) + keep + html.slice(end),
    rest: groups.slice(first),
    tbodyIndex: best.index,
    total: groups.length,
  };
}

/** the index in `rest` of the group that holds the row of `id` (`data-row`/`data-id`), or −1 */
export function restIndexOf(rest: string[], id: string, escapeAttr: (s: string) => string): number {
  const a = `data-row="${escapeAttr(id)}"`, b = `data-id="${escapeAttr(id)}"`;
  for (let i = 0; i < rest.length; i++) {
    const head = rest[i].slice(0, rest[i].indexOf(">") + 1);
    if (head.includes(a) || head.includes(b)) return i;
  }
  return -1;
}
