/**
 * MICRO-PT117 (E.D., 25 Dec 2026: «Nessun Dev User. Il nome dell'utente di
 * sviluppo non deve finire mai come autore in un file») · THE FILE'S BORDER.
 *
 * Where it came from (read on 25 Dec 2026): the login with the node's password
 * to a development node (`em.localhost:8443`, `192.168.1.214:8443`, the `dev`
 * user of stratigraph-server's dev-stack) gives the iD of «Dev User» (`test-identities.ts`),
 * «Dev User». Out of a room it already signed nothing (MICRO-PT58,
 * `model.ts editorHand`); INSIDE a room the session signs with the token's iD,
 * because the relay decides between two copies by those clocks — and that is
 * not changed: the live room keeps its protocol.
 *
 * What changes is the border of the FILE: Save, Save as, the autosave and its
 * recovery, «Export a copy», what the bridge writes from that text, the Turtle
 * and the narrative exports, a training attempt. There a signature of a test
 * identity (`TEST_ORCIDS`) that is NEW — not in the document as it was opened
 * into its store — is not written: the operation keeps its date (`*_at`) and
 * loses its hand (`*_by`, `*_auth`). The store in memory, and so the room,
 * keep it.
 *
 * Signatures ALREADY in the opened file: E.D. decided (25 Dec 2026, 07:49,
 * MICRO-PT119 §4) that they go too, at the next save — the hand and its
 * `*_auth` go, the date stays — and the AuthorNode of a test identity goes
 * with its edges; what cited it as its author loses that link, and the save
 * says so. Opening a file changes nothing (the border is applied on the way
 * out, the store is never touched): the file is not marked modified, Undo and
 * a cancelled save are as before, a live room keeps its copy. A person's
 * signature is never touched.
 *
 * Pure: no DOM, no store; `main.ts` calls it, `check-dev-signatures` proves it.
 */
import { isTestOrcid, TEST_ORCIDS } from "./test-identities";

/** The test signatures a file ALREADY carries: `false` = they go at the next
 *  save like the new ones (E.D., 25 Dec 2026, 07:49 — MICRO-PT119 §4). */
export const KEEP_TEST_SIGNATURES_ALREADY_IN_THE_FILE = false;

/** what the border took away from one document, for the save's line and the Log */
export interface DroppedSignatures {
  /** hands taken (`*_by` with its `*_auth`, a clock's `by`) */
  dropped: number;
  /** per test identity (its name): how many hands */
  who: Map<string, number>;
  /** one entry per hand: `<owner> · <field> · <name>` */
  list: string[];
  /** the AuthorNodes of a test identity left out, with their edges */
  authors: { id: string; name: string }[];
  /** what cited one of them as its author: the link that fell */
  links: { owner: string; via: string; author: string }[];
}
const AUTHOR_TYPE = "author";
const testName = (v: unknown): string => {
  const id = String(v).trim().replace(/^https?:\/\/orcid\.org\//, "");
  return TEST_ORCIDS.get(id) ?? id;
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** the time beside a hand: `created_by` → `created_at`; a clock's `by` → its
 *  `ts` (crdt.ts `Clock`), else an `at` */
function whenOf(o: Obj, key: string): string {
  if (key === "by") return String(o.ts ?? o.at ?? "");
  return key.endsWith("_by") ? String(o[key.slice(0, -3) + "_at"] ?? "") : "";
}

/**
 * Every test-identity signature of a document, as keys
 * `<owner>|<path>|<who>|<when>` — owner `n:<id>`, `e:<id>` or `graph`; `when`
 * the sibling time (a later edit by the same hand is a NEW signature). For a
 * single-graph document (`graph`) or a container (`graphs`).
 */
export function testSignatureKeys(doc: unknown): Set<string> {
  const out = new Set<string>();
  for (const g of graphsOf(doc)) walkGraph(g, (k) => { out.add(k); return false; });
  return out;
}

/**
 * The document as the FILE gets it: the test signatures taken away — a copy
 * where something goes, the input untouched. `baseline` = the keys of the
 * document as it was opened (`testSignatureKeys`), kept only while
 * `KEEP_TEST_SIGNATURES_ALREADY_IN_THE_FILE`. The AuthorNodes of a test
 * identity go with their edges (unless kept by the same constant), and a value
 * that named one of them (`validated_by`…) goes with the link.
 */
export function withoutNewTestSignatures<T>(doc: T, baseline: ReadonlySet<string> | null): { doc: T } & DroppedSignatures {
  const keep = KEEP_TEST_SIGNATURES_ALREADY_IN_THE_FILE ? (baseline ?? new Set<string>()) : new Set<string>();
  const out: DroppedSignatures = { dropped: 0, who: new Map(), list: [], authors: [], links: [] };
  // a cheap first pass: most documents carry none, and are returned as they are
  let any = false;
  for (const g of graphsOf(doc)) {
    if (!KEEP_TEST_SIGNATURES_ALREADY_IN_THE_FILE && testAuthorsOf(g).size) any = true;
    walkGraph(g, (k) => { if (!keep.has(k)) any = true; return false; });
  }
  if (!any) return { doc, ...out };
  const copy = JSON.parse(JSON.stringify(doc)) as T;
  for (const g of graphsOf(copy)) {
    const gone = KEEP_TEST_SIGNATURES_ALREADY_IN_THE_FILE ? new Map<string, string>() : testAuthorsOf(g);
    if (gone.size) dropAuthors(g, gone, out);
    walkGraph(g, (k) => {
      if (keep.has(k)) return false;
      const [owner, path, who] = k.split("|");
      out.dropped++;
      const name = testName(who);
      out.who.set(name, (out.who.get(name) ?? 0) + 1);
      out.list.push(`${owner} · ${path} · ${name}`);
      return true;
    });
  }
  return { doc: copy, ...out };
}

/** the AuthorNodes of a graph whose iD is a test identity: id → its name */
function testAuthorsOf(g: Obj): Map<string, string> {
  const out = new Map<string, string>();
  for (const n of Array.isArray(g.nodes) ? g.nodes : []) {
    if (!isObj(n) || n.node_type !== AUTHOR_TYPE) continue;
    const orcid = isObj(n.data) ? n.data.orcid : undefined;
    if (isTestOrcid(orcid)) out.set(String(n.id), String(n.name ?? testName(orcid)));
  }
  return out;
}

/** the test AuthorNodes leave the graph with their edges; a value elsewhere
 *  that named one of them (`validated_by` in a narrative's block…) goes too */
function dropAuthors(g: Obj, gone: Map<string, string>, out: DroppedSignatures): void {
  const nodes = (Array.isArray(g.nodes) ? g.nodes : []) as Obj[];
  const edges = (Array.isArray(g.edges) ? g.edges : []) as Obj[];
  for (const [id, name] of gone) out.authors.push({ id, name });
  g.nodes = nodes.filter((n) => !gone.has(String(n.id)));
  g.edges = edges.filter((e) => {
    const s = String(e.source), t = String(e.target);
    if (!gone.has(s) && !gone.has(t)) return true;
    const other = gone.has(s) ? t : s;
    if (!gone.has(other)) out.links.push({ owner: other, via: String(e.edge_type ?? ""), author: gone.get(gone.has(s) ? s : t)! });
    return false;
  });
  const scrub = (v: unknown, owner: string, path: string): void => {
    if (Array.isArray(v)) { v.forEach((x, i) => scrub(x, owner, `${path}[${i}]`)); return; }
    if (!isObj(v)) return;
    for (const [k, x] of Object.entries(v)) {
      if (typeof x === "string" && gone.has(x)) {
        delete v[k];
        out.links.push({ owner, via: path ? `${path}.${k}` : k, author: gone.get(x)! });
      } else scrub(x, owner, path ? `${path}.${k}` : k);
    }
  };
  for (const n of g.nodes as Obj[]) if (isObj(n.data)) scrub(n.data, String(n.id), "data");
}

/** MICRO-PT119 · the save's one line: how many hands and whose, and the
 *  authors and links that fell (empty when nothing went) */
export function summarizeDropped(d: DroppedSignatures): { who: string; authors: string; links: number } {
  return {
    who: [...d.who.entries()].map(([name, n]) => `${name} (${n})`).join(", "),
    authors: d.authors.map((a) => a.name).join(", "),
    links: d.links.length,
  };
}

function graphsOf(doc: unknown): Obj[] {
  const d = isObj(doc) ? doc : {};
  if (isObj(d.graphs)) return Object.values(d.graphs).filter(isObj);
  return isObj(d.graph) ? [d.graph] : [];
}

/** visit every test signature of a graph; `drop` answers true to take it away */
function walkGraph(g: Obj, drop: (key: string) => boolean): void {
  const nodes = Array.isArray(g.nodes) ? g.nodes : [];
  const edges = Array.isArray(g.edges) ? g.edges : [];
  for (const n of nodes) if (isObj(n)) walkObj(n, `n:${String(n.id)}`, "", drop, true);
  for (const e of edges) if (isObj(e)) walkObj(e, `e:${String(e.id ?? `${String(e.source)}>${String(e.edge_type)}>${String(e.target)}`)}`, "", drop, true);
  for (const [k, v] of Object.entries(g)) {
    if (k === "nodes" || k === "edges") continue;
    if (isObj(v) || Array.isArray(v)) walkValue(g, k, v, "graph", k, drop);
    else if (isTestOrcid(v) && drop(`graph|${k}|${String(v)}|${whenOf(g, k)}`)) dropKey(g, k);
  }
}

function walkObj(o: Obj, owner: string, path: string, drop: (key: string) => boolean, top = false): void {
  for (const [k, v] of Object.entries(o)) {
    if (top && (k === "id" || k === "source" || k === "target")) continue;
    const p = path ? `${path}.${k}` : k;
    if (typeof v === "string") {
      if (isTestOrcid(v) && drop(`${owner}|${p}|${v}|${whenOf(o, k)}`)) dropKey(o, k);
    } else walkValue(o, k, v, owner, p, drop);
  }
}

function walkValue(parent: Obj, key: string, v: unknown, owner: string, path: string, drop: (key: string) => boolean): void {
  if (isObj(v)) { walkObj(v, owner, path, drop); return; }
  if (!Array.isArray(v)) return;
  for (let i = v.length - 1; i >= 0; i--) {
    const x = v[i];
    if (isObj(x)) walkObj(x, owner, `${path}[${i}]`, drop);
    else if (isTestOrcid(x) && drop(`${owner}|${path}[]|${String(x)}|`)) v.splice(i, 1);
  }
  void parent; void key;
}

/** the hand goes, and how it had entered with it; the time stays */
function dropKey(o: Obj, k: string): void {
  delete o[k];
  if (k.endsWith("_by")) delete o[k.slice(0, -3) + "_auth"];
}
