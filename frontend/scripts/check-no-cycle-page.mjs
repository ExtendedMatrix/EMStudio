// MICRO-PT124 · the built page (dist/index.html), EN and IT — called by
// check-no-cycle.mjs. No bridge (:8765 refused), no room. The fixture is
// TempluMare: SU020 → SU019 → SU001 → SU050 («→» comes after).
//
// Every road of MICRO §2 that a person can take in the page without a bridge:
//   · the maniglia «↓ below» over a target that closes a cycle: ⊘ before
//     letting go, the hint says it; released: nothing written, the sentence,
//     «Show the road» (the road's units selected), the Log;
//   · the maniglia «↑ above» the same way round;
//   · a direct contradiction: «Turn it round», ONE step, Undo brings it back;
//   · the plain connector (a level drag): the edge menu without the relations
//     that close the cycle;
//   · «Add ▸ link to an existing node» from the maniglia: the closing entry
//     not offered, others are;
//   · the sheet (posteriore a): refused, said; a good one written;
//   · a script (em.app.commands.run("connect")): the sentence as its error;
//   · `addEdgeRaw` (the store alone, the last line): refused and said;
//   · a file with a cycle OPENS, its warning leads to the relations, one taken
//     away; Undo / Redo never blocked; on a graph with a knot, work goes on.
import { createServer } from "node:http";
import fs from "node:fs";
import path from "node:path";

export async function pageChecks({ pw, DIST, FE, ok, eq }) {
  let n0 = 0;
  const OK = (c, what, info) => { ok(c, what, info); n0++; console.log(`  ✓ ${what}`); };
  const html = fs.readFileSync(DIST);
  const server = createServer((req, res) => { res.writeHead(200, { "Content-Type": "text/html" }); res.end(html); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const PORT = server.address().port;
  const DOC = JSON.parse(fs.readFileSync(path.join(FE, "testdata/TempluMare.em.json"), "utf8"));
  const id = (nm) => DOC.graph.nodes.find((n) => n.name === nm)?.id;
  const [S20, S19, S01, S50] = ["SU020", "SU019", "SU001", "SU050"].map(id);
  const CHR = `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
  const browser = await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined });
  const W = {
    en: { road: "SU050 cannot come after SU020: SU020 already comes after SU050 — SU020 → SU019 → SU001 → SU050",
          direct: "SU019 cannot come after SU020: SU020 already comes after SU019", drag: "would close a cycle",
          show: "Show the road", turn: "Turn it round: SU019 after SU020" },
    it: { road: "SU050 non può venire dopo SU020: SU020 viene già dopo SU050 — SU020 → SU019 → SU001 → SU050",
          direct: "SU019 non può venire dopo SU020: SU020 viene già dopo SU019", drag: "chiuderebbe un ciclo",
          show: "Mostra la strada", turn: "Invertila: SU019 dopo SU020" },
  };
  const shots = path.join(FE, "../.claude/wip/reports/pt124");
  fs.mkdirSync(shots, { recursive: true });
  for (const lang of ["en", "it"]) {
    const w = W[lang];
    console.log(`· ${lang}`);
    const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
    await ctx.route(/:(8765)\//, (r) => r.abort());
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
    await page.addInitScript((l) => { localStorage.clear(); localStorage.setItem("emstudio.locale", l); }, lang);
    await page.goto(`http://127.0.0.1:${PORT}/`);
    await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });
    await page.evaluate((d) => window.__EM_DRAG__.openAt(d, "/tmp/pt124/TempluMare.em.json"), DOC);
    await page.waitForTimeout(2500);
    const D = (fn, arg) => page.evaluate(fn, arg);
    const edges = () => D(() => JSON.parse(window.__EM_DRAG__.graphJson()).edges);
    const has = async (s, t, et = "is_after") => (await edges()).some((e) => e.source === s && e.target === t && e.edge_type === et);
    const toast = () => D(() => ({ text: document.getElementById("toast")?.textContent ?? "", hidden: document.getElementById("toast")?.classList.contains("hidden"),
      buttons: [...document.querySelectorAll("#toast .toast-action")].map((b) => b.textContent) }));
    const press = (label) => D((l) => { const b = [...document.querySelectorAll("#toast .toast-action")].find((x) => x.textContent === l); b?.click(); return !!b; }, label);
    const n0e = (await edges()).length;

    // ① the maniglia «↓ below» from SU050 over SU020 (SU050 after SU020 — a cycle)
    const hover = await D(([a, b]) => window.__EM_DRAG__.connectAt(a, b, "down", false), [S50, S20]);
    OK(hover && hover.target === S20 && hover.validity === "invalid" && hover.cycle, `${lang} · ① ↓ over SU020: not admitted before letting go`, hover);
    OK(hover.hint?.includes("⊘") && hover.hint.includes(w.drag), `${lang} · ① the hint: «${hover.hint}»`);
    await D(([a, b]) => window.__EM_DRAG__.connectAt(a, b, "down", true), [S50, S20]);
    await page.waitForTimeout(300);
    OK(!(await has(S50, S20)) && (await edges()).length === n0e, `${lang} · ① released: nothing written`);
    const m1 = await D(() => [...document.querySelectorAll("button[data-edge]")].filter((b) => b.offsetParent).map((b) => b.dataset.edge));
    OK(!m1.some((e) => ["is_after", "cuts", "overlies", "fills", "abuts"].includes(e)), `${lang} · ① the menu left holds only what orders nothing in time (${m1.join(", ") || "none"})`, m1);
    const t1 = await toast();
    OK(t1.text.includes(w.road), `${lang} · ① the sentence with the road`, t1);
    OK(t1.buttons.includes(w.show) && !t1.buttons.some((b) => b.startsWith(w.turn.split(":")[0])), `${lang} · ① «${w.show}», no turn (the road is long)`, t1);
    await page.screenshot({ path: path.join(shots, `${lang}-1-refused.png`) });
    await D(() => { document.querySelectorAll(".edge-menu-cancel").forEach((b) => b.click()); });
    OK(await press(w.show), `${lang} · ① «${w.show}» pressed`);
    await page.waitForTimeout(500);
    const sel = await D(() => window.__EM_DRAG__.selected());
    eq([...sel].sort(), [S20, S19, S01, S50].sort(), `${lang} · ① the road's units selected`);
    await page.screenshot({ path: path.join(shots, `${lang}-1-road.png`) });
    n0++;

    // ② the maniglia «↑ above» from SU020 over SU050 (SU050 → SU020 written as «SU050 above SU020»)
    const up = await D(([a, b]) => window.__EM_DRAG__.connectAt(a, b, "up", false), [S20, S50]);
    OK(up && up.validity === "invalid" && up.cycle && up.dir === "up", `${lang} · ② ↑ over SU050: not admitted`, up);
    const okUp = await D(([a, b]) => window.__EM_DRAG__.connectAt(a, b, "up", false), [S50, S20]);
    OK(okUp && okUp.validity === "valid" && !okUp.cycle, `${lang} · ② ↑ from SU050 over SU020 (the order that is): admitted`, okUp);

    // ③ a direct contradiction: «Turn it round», one step, Undo
    await D(([a, b]) => window.__EM_DRAG__.connectAt(a, b, "down", true), [S19, S20]);
    await page.waitForTimeout(300);
    const t3 = await toast();
    OK(t3.text.includes(w.direct) && t3.buttons.includes(w.turn), `${lang} · ③ direct: the sentence and «${w.turn}»`, t3);
    await D(() => { document.querySelectorAll(".edge-menu-cancel").forEach((b) => b.click()); });
    OK(await press(w.turn), `${lang} · ③ turned`);
    await page.waitForTimeout(300);
    OK((await has(S19, S20)) && !(await has(S20, S19)), `${lang} · ③ SU019 now after SU020, the old relation gone`);
    await D(() => window.__EM_DRAG__.undo());
    await page.waitForTimeout(300);
    OK(!(await has(S19, S20)) && (await has(S20, S19)), `${lang} · ③ ONE Undo brings it back`);
    await D(() => window.__EM_DRAG__.redo());
    await page.waitForTimeout(200);
    OK(await has(S19, S20), `${lang} · ③ Redo, never blocked`);
    await D(() => window.__EM_DRAG__.undo());
    await page.waitForTimeout(200);

    // ④ the plain connector (a level drag): the edge menu without what closes
    await D(() => { document.querySelectorAll(".edge-menu-cancel").forEach((b) => b.click()); });
    const plain = await D(([a, b]) => window.__EM_DRAG__.connectAt(a, b, null, true), [S50, S20]);
    await page.waitForTimeout(300);
    const menu = await D(() => [...document.querySelectorAll("button[data-edge]")].filter((b) => b.offsetParent).map((b) => b.dataset.edge));
    const t4 = await toast();
    OK(plain && !menu.includes("is_after") && !menu.includes("cuts") && !menu.includes("has_same_time"),
       `${lang} · ④ level drag: no relation that closes the cycle is offered (${menu.join(", ") || "none: the sentence"})`, { plain, menu, t4 });
    OK(menu.length > 0 || t4.text.includes(w.road.split(" —")[0]), `${lang} · ④ …what is left is offered, or the refusal said`, { menu, t4 });
    await D(() => { document.querySelectorAll(".edge-menu-cancel").forEach((b) => b.click()); });
    OK(!(await has(S50, S20)), `${lang} · ④ nothing written`);

    // ⑤ «Add ▸ link to an existing node» from SU050's maniglia «↓ below»
    await D((a) => window.__EM_DRAG__.handleMenu(a, "down", 600, 400), S50);
    await page.waitForTimeout(500);
    const keys = await D(() => [...document.querySelectorAll("[data-key^='ex|']")].map((x) => x.dataset.key));
    OK(keys.length > 0, `${lang} · ⑤ the existing list is there (${keys.length} entries)`);
    // the list is sorted by name and cut at 6 per group: a unit sorted AFTER
    // SU020 is shown, so SU001, SU019 and SU020 are missing because they are
    // refused (they come after SU050), not because the list was cut
    const nameOf = (k) => DOC.graph.nodes.find((n) => n.id === k.split("|")[1])?.name ?? "";
    const shown = keys.map(nameOf);
    OK(shown.some((x) => x.localeCompare("SU020", undefined, { numeric: true }) > 0 && /^(SU|T|USM)/.test(x)),
       `${lang} · ⑤ a unit sorted after SU020 is shown (${shown.filter(Boolean).slice(0, 8).join(", ")}…)`, shown);
    OK(!shown.some((x) => ["SU001", "SU019", "SU020"].includes(x)), `${lang} · ⑤ SU001, SU019, SU020 not offered below SU050`, shown);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);

    // ⑥ the sheet: SU050 «posteriore a» SU020
    await D((a) => window.__EM_DRAG__.select(a), S50);
    await page.waitForTimeout(300);
    const r6 = await D(() => window.__EM_DRAG__.sheetRefAdd("posteriore_a", "SU020"));
    await page.waitForTimeout(200);
    const t6 = await toast();
    OK(r6 === false && !(await has(S50, S20)), `${lang} · ⑥ the sheet: refused, nothing written`, { r6 });
    OK(t6.text.includes(w.road), `${lang} · ⑥ the sheet: the sentence`, t6);
    const r6b = await D(() => window.__EM_DRAG__.sheetRefAdd("anteriore_a", "SU020"));
    OK(r6b === true && (await has(S20, S50)), `${lang} · ⑥ the sheet: «anteriore a SU020» (the order that is) written`);
    await D(() => window.__EM_DRAG__.undo());
    await page.waitForTimeout(200);

    // ⑦ a script: em.app.commands.run("connect")
    const r7 = await D(async ([a, b]) => { try { await window.__EM_PY__.runCommand("connect", { source: a, target: b, edge_type: "is_after" }); return { ok: true }; }
      catch (e) { return { ok: false, msg: String(e?.message ?? e) }; } }, [S50, S20]);
    OK(!r7.ok && r7.msg.includes(w.road.split(" —")[0]) && !(await has(S50, S20)), `${lang} · ⑦ a script: the sentence as its error, nothing written`, r7);

    // ⑧ the store alone (the last line): addEdgeRaw
    await D(([a, b]) => window.__EM_DRAG__.addEdgeRaw(a, b, "overlies"), [S50, S20]);
    await page.waitForTimeout(200);
    const t8 = await toast();
    OK(!(await has(S50, S20, "overlies")) && t8.text.includes(w.road.split(" —")[0]), `${lang} · ⑧ the store's own guardian: refused and said`, t8);
    // contemporaneity between ordered units, and a unit with itself
    await D(([a, b]) => window.__EM_DRAG__.addEdgeRaw(a, b, "has_same_time"), [S50, S20]);
    await D(([a]) => window.__EM_DRAG__.addEdgeRaw(a, a, "is_after"), [S50]);
    OK(!(await has(S50, S20, "has_same_time")) && !(await has(S50, S50)), `${lang} · ⑧ «contemporary» between ordered units, a unit after itself: refused`);
    OK((await edges()).length === n0e, `${lang} · nothing of all this left in the graph (${n0e} edges)`);

    // ⑨ a file with a cycle OPENS; its warning leads to the relations; work goes on beside it
    const bad = JSON.parse(JSON.stringify(DOC));
    bad.graph.edges.push({ id: "pt124_bad", source: S50, target: S20, edge_type: "is_after" });
    await D((d) => window.__EM_DRAG__.openAt(d, "/tmp/pt124/TempluMare-cycle.em.json"), bad);
    await page.waitForTimeout(2500);
    OK(await has(S50, S20), `${lang} · ⑨ a file with a cycle opens, the relation kept`);
    const iss = await D(() => window.__EM_DRAG__.issues().filter((i) => i.rule === "cycle"));
    OK(iss.length >= 1 && iss[0].fix?.kind === "pick" && iss[0].fix.options.includes("pt124_bad"), `${lang} · ⑨ the warning offers the relations of the cycle`, iss);
    // work beside the knot (a new relation elsewhere) — SU001 after a unit not on the road
    const other = DOC.graph.nodes.find((n) => n.node_type === "US" && ![S20, S19, S01, S50].includes(n.id) && !DOC.graph.edges.some((e) => (e.source === n.id || e.target === n.id) && e.edge_type === "is_after"));
    if (other) {
      await D(([a, b]) => window.__EM_DRAG__.addEdgeRaw(a, b, "is_after"), [other.id, S50]);
      OK(await has(other.id, S50), `${lang} · ⑨ beside the knot, work goes on (${other.name} after SU050)`);
    }
    const run = await D(([node, has0]) => window.__EM_DRAG__.runIssueFix(node, has0, "pt124_bad"), [iss[0].node, iss[0].txt.slice(0, 20)]);
    await page.waitForTimeout(300);
    OK(run && !(await has(S50, S20)), `${lang} · ⑨ the wrong relation taken away from the warning`);
    await D(() => window.__EM_DRAG__.undo());
    await page.waitForTimeout(300);
    OK(await has(S50, S20), `${lang} · ⑨ Undo brings the cycle back (never blocked)`);
    await page.screenshot({ path: path.join(shots, `${lang}-9-file-with-cycle.png`) });

    OK(!errors.length, `${lang} · no page error`, errors);
    await ctx.close();
  }
  await browser.close();
  server.close();
  return n0;
}
