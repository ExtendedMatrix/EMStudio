// MICRO-PT147 (E.D., 28 Dec 2026) · the Matrix, two retouches, on a real page:
//
//  p.1 · THE TOOLTIP IS OF WHAT IS ON TOP. Where a connector passes behind a group or a
//        node, the pointer reads the group (or the node), and the click takes it: never the
//        connector behind. A connector drawn INSIDE an open group's body (both ends there)
//        is still picked, on its line.
//  p.2 · A GROUP LEFT IN THE BAND BELOW ITS OWN does not widen its own epoch's band: the
//        bands stay, the group says «fuori dalla sua fascia», its epoch and its members'
//        stay as they were, one undo puts everything back.
//
//   node scripts/check-on-top.mjs    (PORT=<a Vite of this tree>; SHOTS=0: no pictures)
import fs from "node:fs";
import path from "node:path";
import { bench } from "./page-bench.mjs";

const SHOTS = process.env.SHOTS === "0" ? null : path.join(new URL("..", import.meta.url).pathname, "../.claude/wip/reports/pt147");
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let checks = 0;
const fails = [];
const ok = (c, what, d) => { if (c) checks++; else fails.push(what); console.log(`  ${c ? "✓" : "✗"} ${what}${!c && d !== undefined ? ` — ${JSON.stringify(d).slice(0, 1200)}` : ""}`); };
const B = await bench("check-on-top");
/** the Matrix at rest (`matrixSettled`), three readings running: a fixed wait read a group mid-slide
 *  when the computer was busy (MICRO-PT148: 4 runs in 10, on PT147's code) */
async function rest(page, ms) {
  await page.waitForTimeout(ms);
  await page.waitForFunction(() => {
    const s = window.__EM_DRAG__.matrixSettled(), still = !!s && s.view && !s.pending && !s.sliding;
    window.__still = still ? (window.__still ?? 0) + 1 : 0;
    return window.__still >= 3;
  }, null, { timeout: 30000, polling: 100 });
  await page.evaluate(() => { window.__still = 0; });
}

async function onTop() {
  const { page, errors } = await B.open({ width: 1440, height: 900 });
  const H = (fn, arg) => page.evaluate(fn, arg);
  await page.waitForTimeout(1500);
  const cvNow = () => H(() => { const c = [...document.querySelectorAll("canvas")].find((c) => c.getBoundingClientRect().width > 300); const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  /** the points of the view where a connector is near and something stands above it */
  const scan = () => H(() => {
    const c = [...document.querySelectorAll("canvas")].find((c) => c.getBoundingClientRect().width > 300).getBoundingClientRect();
    const D = window.__EM_DRAG__, groups = new Map(D.groupBoxes().map((g) => [g.id, g]));
    const behind = [], inside = [], node = [];
    for (let y = 130; y < c.height - 40; y += 7) for (let x = 170; x < c.width - 20; x += 7) {
      const a = D.edgeAt(x, y);
      if (!a?.near || !a.above) continue;
      const top = document.elementFromPoint(c.x + x, c.y + y);
      if (top?.tagName !== "CANVAS") continue;
      const g = groups.get(a.above);
      (g ? (a.answers ? inside : behind) : node).push({ x: c.x + x, y: c.y + y, id: a.above, near: a.near });
    }
    return { behind, inside, node };
  });
  const tipAt = async (p) => { await page.mouse.move(p.x + 60, p.y - 90); await page.mouse.move(p.x, p.y); await page.waitForTimeout(140);
    return H(() => { const t = document.getElementById("tooltip"); return t.classList.contains("hidden") ? "" : t.textContent; }); };
  const names = await H(() => Object.fromEntries(window.__EM_SCENE__().nodes.map((id) => [id, String(window.__EM_DRAG__.node(id)?.name ?? id)])));
  // the view of each open group in turn, until enough points of each kind were seen
  const seen = { behind: [], inside: [], node: [] };
  const groups = (await H(() => window.__EM_DRAG__.groupBoxes())).filter((g) => !g.folded && g.w > 80);
  for (const g of groups.slice(0, 14)) {
    await H(([x, y, w, h]) => window.__EM_DRAG__.frameWorld(x - 60, y - 60, w + 120, h + 120), [g.x, g.y, g.w, g.h]);
    await page.waitForTimeout(250);
    const s = await scan();
    for (const k of ["behind", "inside", "node"]) {
      const pick = s[k].filter((_, i, all) => i % Math.max(1, Math.floor(all.length / 4)) === 0).slice(0, 4);
      for (const p of pick) {
        if (seen[k].length >= 14) break;
        const tip = await tipAt(p);
        let click = null;
        if (k !== "node") {
          await H(() => window.__EM_DRAG__.select?.(null));
          await page.mouse.click(p.x, p.y);
          await page.waitForTimeout(60);
          click = await H(() => ({ node: window.__EM_DRAG__.selected()[0] ?? null }));
        }
        seen[k].push({ ...p, tip, click });
        if (SHOTS && k === "behind" && seen[k].length === 1) { await tipAt(p); await page.screenshot({ path: path.join(SHOTS, "1-suggerimento-del-gruppo.png") }); }
      }
    }
    if (seen.behind.length >= 10 && seen.inside.length >= 4 && seen.node.length >= 8) break;
  }
  const isEdgeTip = (s) => / → /.test(s) || /—▸|⟶/.test(s);
  const bad = seen.behind.filter((p) => isEdgeTip(p.tip) || (p.tip && !p.tip.includes(names[p.id])));
  ok(seen.behind.length >= 3 && !bad.length, `p.1 · ${seen.behind.length} points of groups with a connector behind: the tooltip is the group's`, bad.length ? bad.slice(0, 2) : seen.behind.length);
  const badNode = seen.node.filter((p) => isEdgeTip(p.tip) || (p.tip && !p.tip.includes(names[p.id])));
  ok(seen.node.length >= 3 && !badNode.length, `p.1 · ${seen.node.length} points of nodes with a connector near: the tooltip is the node's`, badNode.slice(0, 2));
  const badClick = seen.behind.filter((p) => p.click?.node !== p.id);
  ok(!badClick.length, "p.1 · …and the click takes the group", badClick.slice(0, 2));
  ok(seen.inside.length >= 1 && seen.inside.every((p) => p.click?.node === null), `p.1 · ${seen.inside.length} points on a connector inside an open group: still picked there`, seen.inside.slice(0, 2));
  ok(!errors.length, "p.1 · no page error", errors);
  await page.context().close();
}

/** `kind`: a container of parts (its box is its own) or an activity (an outline around its members) */
async function below(kind) {
  // the generic study has its groups in the lowest band: an older epoch is put under it,
  // with one unit (a band thinner than the group: its title stays above the line, the case
  // in which its own band grew to hold it), and the whole laid out again
  const doc0 = JSON.parse(JSON.stringify(B.doc));
  const gr = doc0.graphs ? Object.values(doc0.graphs)[0] : doc0;
  const graph = gr.graph ?? gr;
  const epochs = graph.nodes.filter((n) => n.node_type === "EpochNode");
  const start = (n) => Number(n.data?.start_time ?? n.start_time ?? 0);
  const oldest = epochs.sort((p, q) => start(p) - start(q))[0];
  const older = JSON.parse(JSON.stringify(oldest).replaceAll(oldest.id, "pt147_ep"));
  Object.assign(older, { name: "Epoca sotto" });
  Object.assign(older.data ?? older, { start_time: start(oldest) - 500, end_time: start(oldest) - 1 });
  graph.nodes.push(older);
  graph.nodes.push({ id: "pt147_u", node_type: "US", name: "US900", description: "", data: {} });
  graph.edges.push({ id: "pt147_e", source: "pt147_u", target: "pt147_ep", edge_type: "has_first_epoch" });
  const { page, errors } = await B.open({ width: 1440, height: 900, with: doc0 });
  const H = (fn, arg) => page.evaluate(fn, arg);
  await rest(page, 1200);
  await H(() => window.__EM_DRAG__.reflowAll());
  await rest(page, 2500);
  const read = () => H(() => ({ lanes: window.__EM_DRAG__.lanes().map((l) => ({ id: l.id, y: Math.round(l.y), h: Math.round(l.h) })), groups: window.__EM_DRAG__.groupBoxes() }));
  const doc = () => H(() => window.__EM_DRAG__.docJson());
  const a = await read();
  const kinds = await H(() => Object.fromEntries(window.__EM_DRAG__.groupBoxes().map((g) => [g.id, window.__EM_DRAG__.node(g.id)?.node_type])));
  // a group of a lane that has a band under it
  const laneOf = (g, L) => L.findIndex((l) => g.y >= l.y - 1 && g.y + g.h <= l.y + l.h + 1);
  const cand = a.groups.filter((g) => !g.folded && g.w > 80 && !/_PD$/.test(g.title) && (kind === "activity") === (kinds[g.id] === "ActivityNodeGroup")).map((g) => ({ g, i: laneOf(g, a.lanes) }))
    .filter(({ g, i }) => i >= 0 && i + 1 < a.lanes.length)
    .sort((p, q) => q.g.y + q.g.h - p.g.y - p.g.h)[0];   // the nearest to the band under: seen close, its title bar is a target
  ok(!!cand, `p.2 ${kind} · a group with a band under its own`, a.lanes);
  if (cand) {
    const { g, i } = cand;
    const mine = a.lanes[i], next = a.lanes[i + 1];
    const epochs = () => H((id) => { const d = JSON.parse(window.__EM_DRAG__.docJson()); const gr = Object.values(d.graphs)[0]; const E = gr.edges ?? gr.graph?.edges ?? [];
      return JSON.stringify(E.filter?.((e) => /epoch/.test(e.edge_type)).map((e) => `${e.source}|${e.edge_type}|${e.target}`).sort() ?? Object.values(E).flat().filter((e) => /epoch/.test(e.edge_type ?? "")).length); }, g.id);
    const e0 = await epochs(), d0 = await doc();
    await H(([x, y, w, h]) => window.__EM_DRAG__.frameWorld(x, y, w, h), [g.x - 100, g.y - 30, g.w + 200, next.y + next.h - g.y + 60]);
    await rest(page, 400);
    const s = (await read()).groups.find((x) => x.id === g.id);
    const vp = await H(() => window.__EM_SCENE__().vp);
    const cv = await H(() => { const c = [...document.querySelectorAll("canvas")].find((c) => c.getBoundingClientRect().width > 300).getBoundingClientRect(); return { x: c.x, y: c.y }; });
    const px = cv.x + s.sx + Math.min(18, s.sw / 3), py = cv.y + s.sy + Math.max(3, Math.min(6, s.sh / 3));
    const dy = (next.y + next.h / 2 - s.y - s.h / 2) * vp.scale;
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "2-fascia-prima.png") });
    await page.mouse.move(px, py); await page.mouse.down(); await page.keyboard.down("Alt");
    for (let k = 1; k <= 10; k++) await page.mouse.move(px, py + (dy * k) / 10);
    await page.mouse.up(); await page.keyboard.up("Alt");
    await rest(page, 600);
    const b = await read(), gb = b.groups.find((x) => x.id === g.id);
    ok(b.lanes[i].h <= mine.h + 1, `p.2 ${kind} · its own band does not grow (${mine.h} → ${b.lanes[i].h})`);
    ok(Math.abs(b.lanes[i + 1].h - next.h) <= 1 && Math.abs((b.lanes[i + 1].y - b.lanes[i].y) - b.lanes[i].h) <= 1, `p.2 ${kind} · …the band under it stays under it, as tall as before (${next.h} → ${b.lanes[i + 1].h})`, await H((y) => window.__EM_SCENE__().nodes.map((id) => ({ id, b: window.__EM_DRAG__.sceneOf(id), n: window.__EM_DRAG__.node(id) }))
      .filter((v) => v.b && v.b.y > y).sort((p, q) => q.b.y + q.b.h - p.b.y - p.b.h).slice(0, 5).map((v) => [v.n?.node_type, v.n?.name, Math.round(v.b.y), Math.round(v.b.h ?? 0), window.__EM_DRAG__.memberOf(v.id)]), next.y));
    ok(gb.y + gb.h / 2 > b.lanes[i + 1].y && gb.y + gb.h / 2 < b.lanes[i + 1].y + b.lanes[i + 1].h, `p.2 ${kind} · the group is in the band where it was left`);
    ok(!!gb.outOfLane, `p.2 ${kind} · …and warns: out of its epoch's band (${gb.outOfLane})`);
    const e1 = await epochs();
    ok(e0 === e1, `p.2 ${kind} · no epoch changed, of the group nor of the units`);
    if (SHOTS) { await page.mouse.move(px, py + dy); await page.waitForTimeout(400); await page.screenshot({ path: path.join(SHOTS, "2-fascia-dopo.png") }); }
    await H(() => window.__EM_DRAG__.undo());
    await rest(page, 600);
    const c = await read(), gc = c.groups.find((x) => x.id === g.id);
    ok(!gc.pinned && !gc.outOfLane && Math.abs(gc.y - g.y) < 1 && JSON.stringify(c.lanes) === JSON.stringify(a.lanes), `p.2 ${kind} · one undo: the group and the bands as before`, { y: [g.y, gc.y] });
    ok(d0 === await doc(), `p.2 ${kind} · …and the document is byte for byte the one of before`);
  }
  ok(!errors.length, `p.2 ${kind} · no page error`, errors);
  await page.context().close();
}

const only = process.argv[2];   // «tip», «container» or «activity»: that part alone
await Promise.all([["tip", onTop], ["container", () => below("container")], ["activity", () => below("activity")]].filter(([n]) => !only || n === only).map(([, f]) => f()));
await B.close();
if (fails.length) { console.error(`check-on-top: ${fails.length} ✗, ${checks} ✓`); process.exit(1); }
console.log(`check-on-top: ${checks} checks passed`);
process.exit(0);
