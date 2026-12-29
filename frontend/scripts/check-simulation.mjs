// MICRO-PT146 (E.D., 28 Dec 2026) · the simulation of an event (SE), watched in the Space.
//
//  1. src/simulation.ts: the shape of an event, direct and under a `geometry`
//     property (a converted graph); the head of a .glb; what goes with a link;
//     an event is never a proxy of the Space;
//  2. s3Dgraphy: its own example (event_with_simulation.py) read by the page's
//     reader, the bridge's answer equal to `api.simulation_pieces`, from the head
//     of the file alone; the parameters of the kind `simulation`;
//  3. the page: the bar, the motion (starts by itself, rests on the end, all the
//     animations together, not twice), the pieces told apart, a click on a find,
//     the Space as it was; reduced motion; the .glb linked and unlinked in the
//     Inspector; no bridge, an old bridge, an iPad; the form of the stamp's kind.
//
// Every .glb and every name is generated here: no excavation data.
// Run: node scripts/check-simulation.mjs     (SHOTS=<folder>: its screenshots)
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { basename, dirname, join } from "node:path";
import { bench, V9, REAL } from "./page-bench.mjs";
import { graphOf, studio } from "./studio-generico.mjs";
import { part } from "./esito.mjs";

const SRC = new URL("../src/", import.meta.url).pathname;
let checks = 0;
const fails = [];
const ok = (c, what, got) => { if (c) { checks++; console.log(`  ✓ ${what}`); } else { fails.push(what); console.log(`  ✗ ${what}${got === undefined ? "" : ` — ${JSON.stringify(got).slice(0, 600)}`}`); } };
const eq = (a, b, what) => { let same = true; try { assert.deepEqual(a, b); } catch { same = false; } ok(same, what, same ? undefined : a); };

// ── the file: blocks that fall, each in its own time, and a floor ───────────
export function fallGlb({ pieces, floor = "floor", animated = true }) {
  const chunks = [], views = [], accessors = [];
  let off = 0;
  const acc = (arr, type, extra = {}) => {
    const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), pad = Buffer.alloc((4 - (b.length % 4)) % 4);
    views.push({ buffer: 0, byteOffset: off, byteLength: b.length }); chunks.push(b, pad); off += b.length + pad.length;
    accessors.push({ bufferView: views.length - 1, componentType: arr instanceof Uint16Array ? 5123 : 5126, count: arr.length / { SCALAR: 1, VEC3: 3, VEC4: 4 }[type], type, ...extra });
    return accessors.length - 1;
  };
  const box = (w, h, d) => {
    const P = [], N = [], I = [];
    for (const [n, u, v] of [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]]]) {
      const k = P.length / 3;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { [0, 1, 2].forEach((i) => P.push((n[i] + u[i] * a + v[i] * b) * [w, h, d][i] / 2)); N.push(...n); }
      I.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
    return { attributes: { POSITION: acc(new Float32Array(P), "VEC3", { min: [-w / 2, -h / 2, -d / 2], max: [w / 2, h / 2, d / 2] }), NORMAL: acc(new Float32Array(N), "VEC3") }, indices: acc(new Uint16Array(I), "SCALAR") };
  };
  const meshes = [{ primitives: [box(0.9, 0.28, 0.9)] }, { primitives: [box(6, 0.1, 3)] }];
  const nodes = [], animations = [];
  pieces.forEach(([name, seconds], i) => {
    const x = i * 1.1 - (pieces.length - 1) * 0.55, tilt = (i % 2 ? 1 : -1) * 0.18;
    nodes.push({ name, mesh: 0, translation: [x, 3, 0] });
    if (!animated) return;
    const input = acc(new Float32Array([0, seconds]), "SCALAR", { min: [0], max: [seconds] });
    animations.push({ name: `${name}Action`, samplers: [{ input, output: acc(new Float32Array([x, 3, 0, x, 0.25, (i % 3) * 0.4 - 0.4]), "VEC3") }, { input, output: acc(new Float32Array([0, 0, 0, 1, 0, 0, Math.sin(tilt / 2), Math.cos(tilt / 2)]), "VEC4") }],
      channels: [{ sampler: 0, target: { node: i, path: "translation" } }, { sampler: 1, target: { node: i, path: "rotation" } }] });
  });
  if (floor) nodes.push({ name: floor, mesh: 1 });
  const js0 = Buffer.from(JSON.stringify({ asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes, accessors, bufferViews: views, buffers: [{ byteLength: off }], ...(animations.length ? { animations } : {}) }));
  const js = Buffer.concat([js0, Buffer.alloc((4 - (js0.length % 4)) % 4, 0x20)]), bin = Buffer.concat(chunks);
  const h = Buffer.alloc(20), t = Buffer.alloc(8);
  h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + js.length + bin.length, 8); h.writeUInt32LE(js.length, 12); h.writeUInt32LE(0x4e4f534a, 16);
  t.writeUInt32LE(bin.length, 0); t.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([h, js, t, bin]);
}
// a name with a dot and a space: three.js rewrites it, the file's own counts
const PIECES = [["SF A.1", 1.2], ["SF B", 1.8], ["SF C", 2.4], ["chunk_a", 2.0], ["chunk_b", 1.5]];
const GLB = fallGlb({ pieces: PIECES });

// ── 1 · the reader ──────────────────────────────────────────────────────────
console.log("1 · simulation.ts");
const load = async (contents) => { const b = await esbuild.build({ stdin: { contents, resolveDir: SRC, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", loader: { ".json": "json" } });
  return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64")); };
const S = await load(`export * from "./simulation"; export { buildSpace } from "./space"; export { dtcKindsFor } from "./rules"; export { isStratigraphicType } from "./rules";`);
const ab = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
const direct = { nodes: [{ id: "se", node_type: "SE", name: "SE1", data: {} }, { id: "us", node_type: "US", name: "US1", data: {} }, { id: "sh", node_type: "semantic_shape", name: "s", data: {} }, { id: "r", node_type: "resource", name: "fall.glb", data: { url: "fall.glb" } }, { id: "d", node_type: "document", name: "D.01", data: {} }],
  edges: [{ id: "1", source: "se", target: "sh", edge_type: "has_semantic_shape" }, { id: "2", source: "sh", target: "r", edge_type: "has_linked_resource" }, { id: "3", source: "d", target: "r", edge_type: "has_linked_resource" }] };
const converted = { nodes: [...direct.nodes, { id: "p", node_type: "property", name: "geometry", data: { property_type: "geometry", value: "sh" } }],
  edges: [{ id: "0", source: "se", target: "p", edge_type: "has_property" }, { id: "1", source: "p", target: "sh", edge_type: "has_semantic_shape" }, ...direct.edges.slice(1)] };
const brief = (s) => s && [s.shapeId, s.propertyId, s.resource?.id, s.url];
eq(brief(S.eventShape(direct, "se")), ["sh", null, "r", "fall.glb"], "the direct shape");
eq(brief(S.eventShape(converted, "se")), ["sh", "p", "r", "fall.glb"], "…and the one a converted graph has under a property");
eq(S.eventShape(direct, "us"), null, "only of an event");
eq(S.eventShapeParts(direct, S.eventShape(direct, "se"), true), { nodes: ["sh"], edges: ["2"] }, "unlinked: the shape goes, the document's file stays");
eq(S.eventShapeParts({ ...converted, edges: converted.edges.filter((e) => e.id !== "3") }, S.eventShape(converted, "se"), true).nodes, ["r", "sh", "p"], "…a file nobody else has goes too, and the converted property");
const epo = { nodes: [...converted.nodes, { id: "e", node_type: "EpochNode", name: "E", data: { start_time: 1, end_time: 2 } }], edges: [...converted.edges, { id: "9", source: "se", target: "e", edge_type: "has_first_epoch" }, { id: "8", source: "us", target: "e", edge_type: "has_first_epoch" }] };
{ const sp = S.buildSpace({ graph: epo }, { isUnit: S.isStratigraphicType, resident: null, notFound: new Set(), refused: new Set() });
  eq([[...sp.proxies.keys()], sp.summary("e").units], [[], ["us"]], "an event is no unit of the Space: no still proxy, not counted among the units to draw"); }
const head = S.glbHead(ab(GLB));
ok(head && S.isAnimated(head.json) && head.head.length < GLB.length, "the head of a .glb, shorter than the file");
eq([S.glbHead(ab(Buffer.from("not a glb, whatever its name says"))), S.isAnimated(S.glbHead(ab(fallGlb({ pieces: PIECES, animated: false }))).json)], [null, false], "not a .glb; a .glb with no animation");
eq(["-9.81", "0,6", "1/240 s", " "].map(S.parameterValue), [-9.81, 0.6, "1/240 s", null], "a parameter typed: a number when it is one");

// ── 2 · the library ─────────────────────────────────────────────────────────
console.log("2 · s3Dgraphy");
const LIB = new URL("../../../s3Dgraphy", import.meta.url).pathname, PY = join(LIB, ".venv/bin/python");
ok(S.dtcKindsFor("process").some((k) => k.kind === "simulation"), "`simulation` among the processes, from the vocabulary");
{ const words = JSON.parse(readFileSync(new URL("../src/assets/em_visual_rules.json", import.meta.url), "utf8")).dtc_kinds.process.simulation.description;
  eq(S.SIMULATION_PARAMETERS.filter((k) => !words.includes(k)), [], "each parameter of the form is named by the library's description"); }
if (!existsSync(PY)) part("venv", "the comparison with s3Dgraphy");
else {
  const code = `
import sys, json, base64
sys.path[:0] = [${JSON.stringify(join(LIB, "src"))}, ${JSON.stringify(join(LIB, "tests/fixtures"))}, ${JSON.stringify(new URL("../../tools", import.meta.url).pathname)}]
import event_with_simulation as F, em_simulation
from s3dgraphy import api
g, glb = F.graph(), F.animated_glb()
doc = api.graph_to_emjson(g)
head = base64.b64decode(sys.stdin.read()) if len(sys.argv) > 1 else glb
print(json.dumps({"doc": doc, "glb": base64.b64encode(glb).decode(), "lib": api.simulation_pieces(g, "SE1", glb), "parameters": list(F.PARAMETERS),
  "route": em_simulation.pieces({"doc": doc, "event": "SE1", "glb": base64.b64encode(head).decode()})["pieces"]}))`;
  const run = (input) => JSON.parse(execFileSync(PY, ["-B", "-c", code, ...(input ? ["head"] : [])], { input: input ?? "", encoding: "utf8", maxBuffer: 1 << 26 }));
  const a = run(null);
  const h = S.glbHead(ab(Buffer.from(a.glb, "base64")));
  eq(run(S.base64Of(h.head)).route, a.lib, "the bridge, given the head alone, answers what the library says of the whole file");
  eq([...S.SIMULATION_PARAMETERS].sort(), a.parameters.sort(), "the parameters are the ones its example writes");
  const s = S.eventShape(a.doc.graph ?? a.doc.graphs[a.doc.active_graph_id], "SE1");
  eq(brief(s), ["SS1", null, "R3", "simulation.glb"], "the page finds the shape in the library's example");
}

// ── 3 · the page ────────────────────────────────────────────────────────────
console.log("3 · the page");
const SHOTS = process.env.SHOTS || null;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const B = await bench("simulation", { only: "the page", bridge: true });
if (B && REAL) part("option", "the page (EM_V9 is a real study: this check only opens its own)");
if (B && !REAL) {
  const doc = studio(), g = graphOf(doc);
  const AD2 = g.nodes.find((n) => n.name === "II A.D.").id;
  const N = (id, node_type, name, data = {}) => g.nodes.push({ id, node_type, name, description: "", data });
  const E = (s, t, o) => g.edges.push({ id: `${s}_${t}_${o}`, source: s, target: o, edge_type: t });
  const start = Object.values(doc.graphs)[0].layout.positions;
  N("t_VSF", "VSF", "VSF ceiling"); N("t_SE", "SE", "SE fall"); N("t_US", "US", "US rubble");
  E("t_VSF", "has_first_epoch", AD2); E("t_SE", "has_first_epoch", AD2); E("t_US", "has_first_epoch", AD2);
  E("t_US", "is_after", "t_SE"); E("t_SE", "is_after", "t_VSF"); E("t_US", "changed_from", "t_VSF");
  for (const [k, name] of [["A", "SF A.1"], ["B", "SF B"], ["C", "SF C"], ["D", "SF D"]]) { N(`t_SF${k}`, "SF", name); E(`t_SF${k}`, "is_part_of", "t_US"); E(`t_SF${k}`, "has_first_epoch", AD2); }
  N("t_D", "document", "D.90"); N("t_R", "resource", "fall.glb", { url: "proxies/fall.glb", url_type: "proxy_model", tier: "distribution", media_type: "model/gltf-binary" });
  E("t_D", "has_linked_resource", "t_R");
  // the bodies are placed by the shape's transform: here, in front of the walls
  N("t_SS", "semantic_shape", "bodies of the fall", { transform: { position: [4, -6, 0], rotation: [0, 0, 0], rotation_order: "XYZ", angle_unit: "deg", scale: [1, 1, 1], up_axis: "Z" } });
  E("t_SE", "has_semantic_shape", "t_SS"); E("t_SS", "has_linked_resource", "t_R");
  Object.keys({ t_VSF: 0, t_SE: 0, t_US: 0 }).forEach((id, i) => { start[id] = { x: 80 + i * 120, y: 300, w: 90, h: 32 }; });
  const dir = dirname(V9);
  mkdirSync(join(dir, "proxies"), { recursive: true });
  writeFileSync(join(dir, "proxies/fall.glb"), GLB);
  const still = join(dir, "still.glb"), fake = join(dir, "fake.glb"), other = join(dir, "other.glb");
  writeFileSync(still, fallGlb({ pieces: PIECES, animated: false })); writeFileSync(fake, "not a glb, whatever its name says"); writeFileSync(other, fallGlb({ pieces: PIECES.slice(0, 2), floor: null }));

  const open = async ({ w = 1440, h = 900, lang = "it", dark = false, touch = false, reduce = false, bridge = true, study = doc, prep = null } = {}) => {
    const cx = await B.browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: touch, isMobile: touch, reducedMotion: reduce ? "reduce" : "no-preference", colorScheme: dark ? "dark" : "light" });
    const page = await cx.newPage(), errors = [];
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
    await page.addInitScript(([lang, dark]) => { localStorage.setItem("emstudio.locale", lang); localStorage.setItem("emstudio.theme", dark ? "dark" : "light"); }, [lang, dark]);
    if (prep) await prep(page);
    await page.goto(bridge ? B.url : B.url.split("?")[0]);
    await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });
    await page.evaluate(([d, p]) => window.__EM_DRAG__.openAt(d, p), [study, bridge ? V9 : ""]);
    await page.waitForFunction(() => (window.__EM_SCENE__?.()?.nodes?.length ?? 0) > 50, null, { timeout: 90000 });
    return { page, errors, cx };
  };
  const pick = (page, id) => page.evaluate((id) => window.__EM_DRAG__.select(id), id);
  const sim = (page) => page.evaluate(() => document.querySelector(".scn-host[data-scn]:not(.vw-scene)")?.__spaceSim?.() ?? null);
  const until = async (page, f, ms = 30000) => { const t0 = Date.now(); let x; while (Date.now() - t0 < ms) { x = await sim(page); if (x && f(x)) return x; await page.waitForTimeout(100); } return x; };
  const panel = (page) => page.locator('.insp-sim[data-sim-of="t_SE"]').first();
  const graph = async (page) => JSON.parse(await page.evaluate(() => window.__EM_DRAG__.graphJson()));
  const cam = (page) => page.evaluate(() => document.querySelector(".scn-host[data-scn]").__spaceCamState());
  const space = async (page) => { await page.evaluate(() => document.querySelector('#workspace-bar .ws-tab[data-ws="space"]')?.click()); await page.waitForFunction(() => !!document.querySelector(".scn-host[data-scn]")?.__spaceCamState, null, { timeout: 60000 }); await page.waitForTimeout(2500); };
    /** the found pieces in the PICTURE, not in the scene's memory: the colour at the centre of each
   *  (a software GPU draws late); true with the seconds it took, false when it never came */
  const seen = async (page, ms = 20000) => {
    const t0 = Date.now();
    for (;;) {
      const pts = (await sim(page)).bodies.filter((b) => b.cls === "found").map((b) => b.screen);
      const png = (await page.screenshot()).toString("base64");
      const rgb = await page.evaluate(async ([png, pts]) => {
        const im = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
        const c = new OffscreenCanvas(im.width, im.height).getContext("2d"); c.drawImage(im, 0, 0);
        return pts.map((p) => p && [...c.getImageData(Math.round(p.x), Math.round(p.y), 1, 1).data].slice(0, 3));
      }, [png, pts]);
      if (rgb.length && rgb.every((c) => c && c[0] - c[2] > 80 && c[1] - c[2] > 60)) return { drawn: true, s: (Date.now() - t0) / 1000 };
      if (Date.now() - t0 > ms) return { drawn: false, rgb, rest: await page.evaluate(() => document.querySelector(".scn-host[data-scn]:not(.vw-scene)").__spaceRest()) };
      await page.waitForTimeout(250);
    }
  };
  const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) }); };

  // each section has its own page; four at a time
  const sections = [];
  const all = async (list, side) => { const q = [...list]; await Promise.all(Array.from({ length: side }, async () => { while (q.length) { const f = q.shift(); try { await f(); } catch (e) { ok(false, `a section stopped: ${String(e).slice(0, 400)}`); } } })); };
  try {
    sections.push(async () => { // the desk: Italian, light, 1440
      const { page, errors, cx } = await open();
      await space(page);
      const before = { cam: await cam(page), bars: await page.locator(".scn-sim:not(.hidden)").count() };
      eq([before.bars, (await sim(page)).drawn], [0, false], "no event selected: no bar, no body");
      await pick(page, "t_SE");
      let x = await until(page, (s) => s.playing);
      ok(x?.playing && x.at < x.dur, "it starts by itself", x && [x.state, x.at, x.dur]);
      ok(Math.abs(x.dur - 2.4) < 1e-5, "it lasts as its longest animation", x?.dur);
      x = await until(page, (s) => s.state === "ready" && !s.playing);
      await page.waitForTimeout(1200);
      const rest = await sim(page);
      ok(!rest.playing && rest.at === rest.dur, "it rests on the end, and does not start again", [rest.at, rest.dur]);
      x = await until(page, (s) => s.bodies.every((b) => b.cls));
      eq(x.bodies.map((b) => [b.name, b.cls, b.line, b.opacity === 1]), [["SF A.1", "found", "solid", true], ["SF B", "found", "solid", true], ["SF C", "found", "solid", true], ["chunk_a", "hypothesised", "dashed", false], ["chunk_b", "hypothesised", "dashed", false], ["floor", "still", null, false]], "the pieces as s3Dgraphy says, told apart by the line too");
      const y = (s, n) => s.bodies.find((b) => b.name === n).centre[1];
      const z = (s, n) => s.bodies.find((b) => b.name === n).centre;
      ok(Math.abs(z(x, "floor")[0] - 4) < 1e-6 && Math.abs(z(x, "floor")[2] - 6) < 1e-6, "placed by the shape's transform", z(x, "floor"));
      const at = async (v) => { await page.locator('.scn-sim [data-sim="at"]').evaluate((r, v) => { r.value = v; r.dispatchEvent(new Event("input", { bubbles: true })); }, String(v)); await page.waitForTimeout(150); return sim(page); };
      let s = await at(0);
      ok(PIECES.every(([n]) => Math.abs(y(s, n) - 3) < 1e-5), "at the start all of them are up");
      s = await at(1.2);
      ok(Math.abs(y(s, "SF A.1") - y(rest, "SF A.1")) < 1e-5 && y(s, "SF C") > 1 && y(s, "chunk_b") < y(s, "chunk_a"), "every animation at the same second: one has landed, the others are falling", s.bodies.map((b) => [b.name, b.centre[1]]));
      await page.locator('.scn-sim [data-sim="play"]').click();
      await page.waitForTimeout(250);
      await page.locator('.scn-sim [data-sim="play"]').click();
      const p1 = await sim(page); await page.waitForTimeout(400); const p2 = await sim(page);
      ok(!p1.playing && p1.at > 1.2 && p1.at < 2.4 && p1.at === p2.at, "play goes on from there, pause holds it", [p1.at, p2.at]);
      await page.locator('.scn-sim [data-sim="start"]').click();
      eq((await sim(page)).at, 0, "back to the start");
      eq((await page.locator(".scn-sim [data-piece].sim-chip").allTextContents()).map((v) => v.trim()), ["3 ritrovati", "2 ipotizzati", "1 fermo", "1 mancante dalla simulazione"], "the bar says how many of each");
      // ⤢, and the camera back at the exit
      await page.locator('.scn-sim [data-sim="frame"]').click();
      await page.waitForTimeout(500);
      ok(JSON.stringify(await cam(page)) !== JSON.stringify(before.cam), "⤢ frames it");
      s = await at(1.0);
      ok(s.bodies.every((b) => b.screen), "…every body is in front of the camera");
      { const v = await seen(page); ok(v.drawn, "…and the found ones are in the picture", v); }
      await shot(page, "1-mezza-caduta-it-chiaro-1440");
      const lists = await panel(page).locator(".insp-sim-list").evaluateAll((els) => els.map((e) => [e.dataset.pieces, [...e.querySelectorAll("li")].map((l) => l.textContent.trim())]));
      eq(lists, [["found", ["SF A.1", "SF B", "SF C"]], ["hypothesised", ["chunk_a", "chunk_b"]], ["still", ["floor"]], ["missing", ["SF D"]]], "the lists of the Inspector");
      eq(await page.locator(".insp-proxy").count(), 0, "an event has no «Proxy» section");
      // a click in the scene: a hypothesis says what it is, a find opens its SF
      s = await at(2.4);
      const click = async (n) => { const b = (await sim(page)).bodies.find((q) => q.name === n); await page.mouse.click(b.screen.x, b.screen.y); await page.waitForTimeout(700); };
      await click("chunk_a");
      eq([await page.locator('.scn-sim [data-sim="say"]').textContent(), (await sim(page)).event], ["chunk_a: ipotizzato, mai ritrovato", "t_SE"], "a click on a hypothesised piece says so, the event stays");
      await click("SF B");
      eq(await page.evaluate(() => window.__EM_DRAG__.selected()), ["t_SFB"], "a click on a find: its SF");
      ok((await page.locator("textarea.insp-name-input, input.insp-name-input").evaluateAll((q) => q.map((i) => i.value))).includes("SF B"), "…in the Inspector");
      const after = await sim(page);
      const camNow = await cam(page), same = (a, b) => [...a.pos, ...a.target].every((v, i) => Math.abs(v - [...b.pos, ...b.target][i]) < 1e-3);
      eq([after.event, after.drawn, after.bodies.length, await page.locator(".scn-sim:not(.hidden)").count(), same(camNow, before.cam)], [null, false, 0, 0, true], "out of the event the Space is as it was: no body, no bar, the camera back");
      // the Inspector: unlink, a .glb of the study, one of the computer
      await pick(page, "t_SE");
      await until(page, (q) => q.state === "ready");
      await panel(page).locator('[data-sim="unlink"]').click();
      await page.waitForTimeout(900);
      let gr = await graph(page);
      eq([gr.nodes.some((n) => n.id === "t_SS"), gr.nodes.some((n) => n.id === "t_R"), (await sim(page)).drawn], [false, true, false], "unlinked: the shape goes, the document's file stays, the Space empties");
      await panel(page).locator('[data-sim="pick"]').selectOption("t_R");
      await page.waitForTimeout(900);
      gr = await graph(page);
      const shapeOf = (gr) => gr.edges.find((e) => e.source === "t_SE" && e.edge_type === "has_semantic_shape")?.target;
      const fileOf = (gr) => gr.nodes.find((n) => n.id === gr.edges.find((e) => e.source === shapeOf(gr) && e.edge_type === "has_linked_resource")?.target);
      ok(fileOf(gr)?.id === "t_R" && !gr.edges.some((e) => e.source === "t_SE" && e.edge_type === "has_property"), "a .glb of the study, linked directly to the event");
      ok((await until(page, (q) => q.state === "ready"))?.state === "ready", "…and played");
      const mine = shapeOf(gr);
      await panel(page).locator('input[data-sim="file"]').setInputFiles(fake);
      await page.waitForTimeout(600);
      eq(fileOf(await graph(page))?.id, "t_R", "a file that is no .glb is refused");
      await panel(page).locator('input[data-sim="file"]').setInputFiles(other);
      await page.waitForTimeout(1500);
      gr = await graph(page);
      const r = fileOf(gr);
      eq([shapeOf(gr), r?.data.url_type, r?.data.media_type, r?.data.tier, r?.data.size_bytes, existsSync(join(dir, r?.data.url ?? "-"))], [mine, "proxy_model", "model/gltf-binary", "distribution", readFileSync(other).length, true], "one of the computer: the same shape, the file copied beside the study");
      eq((await until(page, (q) => q.state === "ready" && q.bodies.length === 2)).bodies.length, 2, "…the new one is played");
      await page.evaluate(() => window.__EM_DRAG__.undo?.());
      await panel(page).locator('input[data-sim="file"]').setInputFiles(still);
      const q0 = await until(page, (q) => q.state === "ready" && q.dur === 0);
      ok(q0?.dur === 0 && await page.locator('.scn-sim [data-sim="play"]').isDisabled(), "a .glb with no animation: drawn, nothing to play");
      eq(errors, [], "no error in the page");
      await cx.close();
    });
    sections.push(async () => { // reduced motion; the converted graph
      const conv = structuredClone(doc), cg = graphOf(conv);
      cg.nodes.push({ id: "t_P", node_type: "property", name: "geometry", description: "", data: { property_type: "geometry", value: "t_SS" } });
      cg.edges = cg.edges.filter((e) => !(e.source === "t_SE" && e.edge_type === "has_semantic_shape"));
      cg.edges.push({ id: "c1", source: "t_SE", target: "t_P", edge_type: "has_property" }, { id: "c2", source: "t_P", target: "t_SS", edge_type: "has_semantic_shape" });
      const { page, cx } = await open({ reduce: true, study: conv });
      await space(page); await pick(page, "t_SE");
      const x = await until(page, (s) => s.state === "ready"); await page.waitForTimeout(600);
      const y = await sim(page);
      eq([x.playing, y.playing, y.at === y.dur, y.bodies.length], [false, false, true, 6], "«reduce motion»: it does not start, the end is shown (a converted graph)");
      await page.locator('.scn-sim [data-sim="play"]').click(); await page.waitForTimeout(200);
      ok((await sim(page)).playing, "…and it plays when asked");
      await cx.close();
    });
    // the pieces cannot be asked: the fall plays, the lists say why
    sections.push(async () => {
      const { page, cx } = await open({ prep: (p) => p.route("**/simulation/pieces", (r) => r.fulfill({ status: 404, headers: { "Access-Control-Allow-Origin": "*" }, body: "{}" })) });
      await space(page); await pick(page, "t_SE");
      const x = await until(page, (s) => s.state === "ready" && !s.playing);
      eq([x.state, x.dur > 2, x.bodies.every((b) => b.own && !b.cls)], ["ready", true, true], "an old bridge: the fall plays, the bodies as the file draws them");
      ok((await panel(page).locator('[data-sim="why"]').textContent()).includes("più vecchio") && (await page.locator('.scn-sim [data-sim="say"]').textContent()).includes("più vecchio"), "…the Inspector and the bar say why the pieces are not told apart");
      await cx.close();
    });
    sections.push(async () => { // the stamp of a simulation: its parameters, one field each
      const signer = JSON.stringify({ current: "0000-0002-1825-0098", known: [{ orcid: "0000-0002-1825-0098", name: "Mario", surname: "Rossi", verified: false }] });
      const { page, cx } = await open({ prep: (p) => p.addInitScript((v) => localStorage.setItem("emstudio.identities", v), signer) });
      await page.evaluate(() => document.querySelector('#workspace-bar .ws-tab[data-ws="assets"]')?.click());
      const row = (n) => page.locator(".storage-row", { has: page.locator(".storage-name", { hasText: new RegExp(`^${n.replace(".", "\\.")}$`) }) }).first();
      for (const n of [basename(dirname(dir)), basename(dir), "proxies", "fall.glb"]) { const r = row(n); if (await r.waitFor({ timeout: 6000 }).then(() => true, () => false)) { await r.click(); await page.waitForTimeout(700); } }
      await page.locator("button[data-action=compose-one]").first().click({ timeout: 8000 });
      const box = page.locator(".stamp-compose").first();
      await box.waitFor({ timeout: 8000 });
      const road = box.locator('.stamp-road:not([data-mode="origin"])').first();
      if (await box.getAttribute("data-road") === "origin") { await road.click(); await page.waitForTimeout(400); }
      const kind = box.locator('select[data-field="kind"]');
      const v = await kind.evaluate((q) => [...q.options].find((o) => o.textContent === "Simulazione")?.value ?? null);
      ok(v, "«Simulazione» is offered among the processes");
      await kind.selectOption(v); await page.waitForTimeout(400);
      eq(await box.locator('.stamp-sim-params input').evaluateAll((q) => q.map((i) => i.dataset.field)), [...S.SIMULATION_PARAMETERS, "note"].map((k) => `param-${k}`), "the form asks its parameters, one by one");
      await box.locator('[data-field="param-gravity"]').fill("-9.81"); await box.locator('[data-field="param-step"]').fill("1/240 s");
      eq([await box.locator('[data-field="param-gravity"]').inputValue(), await box.locator('[data-field="param-step"]').inputValue()], ["-9.81", "1/240 s"], "…and keeps what is typed");
      await box.locator('[data-field="param-seed"]').scrollIntoViewIfNeeded();
      await shot(page, "6-timbro-simulazione-it-chiaro-1440");
      await box.locator('[data-field="declared"] button', { hasText: "Dichiara un padre" }).click(); await page.waitForTimeout(400);
      await box.locator('select[data-declared="parent-kind"]').first().selectOption("file");
      await page.waitForTimeout(300);
      await box.locator('input[data-declared="path"]').first().fill("sources/fall.blend");
      await box.locator('input[data-declared="label"]').first().fill("fall.blend");
      const run = box.locator('input[data-field="software"]'); if (await run.count()) await run.fill("Blender 4.5");
      await box.locator('button[data-field="today"]').click();
      const answers = [];
      page.on("response", async (r) => { if (r.request().method() === "POST") answers.push([r.url().replace(/^.*?\/\/[^/]+/, ""), r.status(), (await r.text().catch(() => "")).slice(0, 200)]); });
      await box.locator('button[data-action="stamp"]').click(); await page.waitForTimeout(2500);
      const f = join(dir, "proxies/fall.glb.stamp.json");
      const written = existsSync(f) ? readFileSync(f, "utf8") : "";
      ok(/"gravity":\s*-9\.81/.test(written) && /"step":\s*"1\/240 s"/.test(written) && /simulation/.test(written), "the stamp written has them, a number as a number", written ? written.slice(0, 500) : { answers, focus: await page.evaluate(() => document.activeElement?.dataset.field ?? null) });
      await cx.close();
    });
    sections.push(async () => { // an iPad with no bridge at all: the file from the web
      const web = structuredClone(doc); graphOf(web).nodes.find((n) => n.id === "t_R").data.url = "https://files.example.test/fall.glb";
      const prep = async (p) => {
        await p.route(/localhost:8765|127\.0\.0\.1:8765/, (r) => r.abort());
        await p.route("https://files.example.test/**", (r) => r.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*", "Content-Type": "model/gltf-binary" }, body: GLB }));
      };
      const { page, cx, errors } = await open({ w: 1024, h: 1366, touch: true, bridge: false, study: web, prep });
      await space(page); await pick(page, "t_SE");
      const x = await until(page, (s) => s.state === "ready" && !s.playing);
      eq([x.state, Math.abs(x.dur - 2.4) < 1e-5], ["ready", true], "an iPad with no bridge: the fall plays");
      await page.waitForFunction(() => /bridge/.test(document.querySelector('.scn-sim [data-sim="say"]')?.textContent ?? ""), null, { timeout: 20000 }).catch(() => {});
      ok((await page.locator('.scn-sim [data-sim="say"]').textContent()).includes("non risponde"), "…the bar says what is missing");
      const sizes = await page.locator(".scn-sim .eb-btn").evaluateAll((b) => b.map((q) => { const r = q.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }));
      ok(sizes.every(([w, h]) => w >= 44 && h >= 44), "…its buttons are a finger's size", sizes);
      eq(errors, [], "…no error in the page");
      await page.locator('.scn-sim [data-sim="frame"]').click(); await page.waitForTimeout(500);
      if (SHOTS) await page.waitForTimeout(9000);   // the software GPU, late
      await shot(page, "4-senza-bridge-it-chiaro-ipad");
      await cx.close();
    });
    if (SHOTS) for (const lang of ["it", "en"]) for (const dark of [false, true]) for (const [dev, w, h] of [["1440", 1440, 900], ["ipad", 1024, 1366]]) sections.push(async () => {
      const { page, cx } = await open({ w, h, lang, dark, touch: dev === "ipad", reduce: true });
      await space(page); await pick(page, "t_SE");
      await until(page, (s) => s.state === "ready" && s.bodies.every((b) => b.cls));
      await page.locator('.scn-sim [data-sim="frame"]').click(); await page.waitForTimeout(500);
      const v1 = await seen(page), tag = `${lang}-${dark ? "scuro" : "chiaro"}-${dev}`;
      await shot(page, `2-riposo-${tag}`);
      await page.locator('.scn-sim [data-sim="at"]').evaluate((r) => { r.value = "1"; r.dispatchEvent(new Event("input", { bubbles: true })); });
      await page.waitForTimeout(500);
      const v2 = await seen(page);
      ok(v1.drawn && v2.drawn, `the pieces are in the picture, at rest and halfway (${tag}: ${v1.s} s, ${v2.s} s)`, [v1, v2]);
      await shot(page, `3-caduta-${tag}`);
      const over = await page.locator(".scn-sim").evaluate((b) => b.scrollWidth - b.clientWidth);
      ok(over <= 0, `the bar fits (${tag})`, over);
      if (dev === "1440") { await panel(page).evaluate((q) => q.scrollIntoView({ block: "start" })); await page.waitForTimeout(300); await shot(page, `5-ispettore-${tag}`); }
      await cx.close();
    });
    await all(sections, 4);
  } finally { await B.close(); }
}
console.log(fails.length ? `\n✗ ${fails.length} failed, ${checks} passed:\n  - ${fails.join("\n  - ")}` : `\n✓ ${checks} checks`);
process.exitCode = fails.length ? 1 : process.exitCode;
