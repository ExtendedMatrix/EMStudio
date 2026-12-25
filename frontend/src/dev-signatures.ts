/**
 * MICRO-PT117 (E.D., 25 Dec 2026: «Nessun Dev User. Il nome dell'utente di
 * sviluppo non deve finire mai come autore in un file») · THE FILE'S BORDER.
 *
 * Where it came from (read on 25 Dec 2026): the login with the node's password
 * to a development node (`em.localhost:8443`, `192.168.1.214:8443`, the `dev`
 * user of stratigraph-server's dev-stack) gives the iD `0000-0002-1825-0097`,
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
 * Signatures ALREADY in the opened file are an open question for E.D.: for now
 * they are kept as before (`KEEP_TEST_SIGNATURES_ALREADY_IN_THE_FILE`), and
 * that constant is the one place the answer goes.
 *
 * Pure: no DOM, no store; `main.ts` calls it, `check-dev-signatures` proves it.
 */
import { isTestOrcid } from "./test-identities";

/** E.D.'s open question (25 Dec 2026): what to do with the test signatures a
 *  file ALREADY carries. `true` = kept as they are (today's behaviour). The
 *  one place to change when he decides: `false` drops them at the next save. */
export const KEEP_TEST_SIGNATURES_ALREADY_IN_THE_FILE = true;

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
 * The document as the FILE gets it: the new test signatures taken away — a
 * copy where something goes, the input untouched. `baseline` = the keys of the
 * document as it was opened (`testSignatureKeys`), kept while
 * `KEEP_TEST_SIGNATURES_ALREADY_IN_THE_FILE`. `dropped` counts the hands taken.
 */
export function withoutNewTestSignatures<T>(doc: T, baseline: ReadonlySet<string> | null): { doc: T; dropped: number } {
  const keep = KEEP_TEST_SIGNATURES_ALREADY_IN_THE_FILE ? (baseline ?? new Set<string>()) : new Set<string>();
  let dropped = 0;
  // a cheap first pass: most documents carry none, and are returned as they are
  let any = false;
  for (const g of graphsOf(doc)) walkGraph(g, (k) => { if (!keep.has(k)) any = true; return false; });
  if (!any) return { doc, dropped: 0 };
  const copy = JSON.parse(JSON.stringify(doc)) as T;
  for (const g of graphsOf(copy)) walkGraph(g, (k) => {
    if (keep.has(k)) return false;
    dropped++;
    return true;
  });
  return { doc: copy, dropped };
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
