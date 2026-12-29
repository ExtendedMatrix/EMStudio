// MICRO-PT147 p.5–10 (E.D., 28 Dec 2026) · the page a node serves, in the BUILT page behind a
// fake node and a fake realm (fake-node.mjs), Chromium and WebKit side by side:
//
//   5 · no call to this computer: every workspace walked, a unit edited, the 30 s round (made
//       short here), the Settings opened → ZERO requests to localhost; what needs the local
//       service says why it is not here; Settings ▸ Connections looks for it by hand, and only
//       then it is used, in this tab;
//   6 · without a session «Accedi…» leads, «Crea una stanza» is secondary;
//   7 · the role is written smaller than the room's name, readable in light and dark;
//   8 · «Dove lavori» in a room: one «Apri altrove…», one «Condividi…»;
//   9 · «Chi firma?»: who came in is proposed (ORCID and name; name alone), nothing is signed;
//  10 · «Accedi» for the node, «Entra» for rooms.
// Screenshots in .claude/wip/reports/pt147/ (IT/EN, light/dark, 1440 and iPad).
//
//   PT142_DIST=<a build> node scripts/check-node-page.mjs [chromium|webkit]   (fresh-dist.mjs without it)
import fs from "node:fs";
import path from "node:path";
import { APP, ORIGIN, fakeNode, newState, relay } from "./fake-node.mjs";
import { skip } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const FE = new URL("..", import.meta.url).pathname;
const DIST = process.env.PT142_DIST || freshDist();
const SHOTS = process.env.SHOTS === "0" ? null : path.join(FE, "../.claude/wip/reports/pt147");
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let checks = 0;
const failures = [];
const ok = (c, what, d) => { checks++; console.log(`  ${c ? "✓" : "✗"} ${what}${!c && d !== undefined ? ` — ${JSON.stringify(d).slice(0, 700)}` : ""}`); if (!c) failures.push(what); };
async function loadPw() {
  for (const t of [process.env.PLAYWRIGHT_CORE, "playwright-core",
    new URL("../../.claude/wip/reports/2026-10-08-audit-interazioni/node_modules/playwright-core/index.js", import.meta.url).pathname]) {
    if (!t) continue;
    try { const m = await import(t); return m.chromium ? m : m.default; } catch { /* next */ }
  }
  return null;
}
const pw = await loadPw();
const built = fs.existsSync(path.join(DIST, "index.html"));
if (!pw || !built) skip([!pw && "playwright", !built && "build"], "the whole check");
const CHR = `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
const MAC = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
const IPAD = { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true, isMobile: false,
  userAgent: "Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1" };

async function engine(name) {
  const browser = name === "webkit" ? await pw.webkit.launch()
    : await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  /** `local`: what answers on this computer (null: nobody) */
  const open = async (st, { ctxOpts = MAC, lang = "it", theme = "light", local = null, url = APP } = {}) => {
    const ctx = await browser.newContext({ ...ctxOpts, ignoreHTTPSErrors: true });
    const asked = [];
    await ctx.route(`${ORIGIN}/**`, fakeNode(DIST, st));
    await ctx.route(/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])/, (r) => {
      asked.push(r.request().url().replace(/\?.*/, ""));
      return local ? r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "content-type": "application/json" }, body: JSON.stringify(local) }) : r.abort();
    });
    await ctx.routeWebSocket(/nodo\.test/, relay(st));
    await ctx.routeWebSocket(/localhost|127\.0\.0\.1/, (ws) => { asked.push(ws.url()); ws.close(); });
    await ctx.addInitScript(([lang, theme]) => {
      window.__EM_DOORS__ = true;
      const every = window.setInterval.bind(window);
      window.setInterval = (f, ms, ...a) => every(f, ms === 30000 ? 1500 : ms, ...a);   // the 30 s round, short
      try { if (!sessionStorage.getItem("pt147")) { localStorage.clear(); localStorage.setItem("emstudio.locale", lang); localStorage.setItem("emstudio.theme", theme); sessionStorage.setItem("pt147", "1"); } } catch { /* */ }
    }, [lang, theme]);
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
    await page.goto(url);
    return { ctx, page, errors, asked };
  };
  const start = (page, kind) => page.waitForSelector(`[data-node-start='${kind}']`, { timeout: 30000 });
  const shot = async (page, n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${n}.png`) }); };
  const T = (s) => `${name} · ${s}`;
  const enter = async (page) => {
    await start(page, "rooms");
    await page.click("#doors-overlay .conn-room-pick >> text=Scavo 1");
    await page.waitForFunction(() => (window.__EM_SCENE__?.()?.nodes?.length ?? 0) > 0, null, { timeout: 30000 });
  };
  const whoTab = async (page, re) => {
    await page.evaluate(() => { if (!document.getElementById("who-menu")) document.getElementById("ns-who-chip")?.click(); });
    await page.waitForTimeout(250);
    await page.evaluate((re) => [...document.querySelectorAll("#who-menu button")].find((b) => new RegExp(re).test(b.textContent))?.click(), re);
    await page.waitForTimeout(350);
  };

  const parts = {
    // ── 5 · nothing goes to this computer ───────────────────────────────────
    async quiet() {
      const st = newState();
      const { ctx, page, errors, asked } = await open(st);
      await enter(page);
      const wrong = [];
      const words = async (where) => {
        const t = await page.evaluate(() => document.body.innerText);
        for (const l of t.split("\n")) if (/bridge|chiudi EMStudio|il ponte|localhost|servizio locale di EMStudio/i.test(l)) wrong.push(`${where}: ${l.trim().slice(0, 160)}`);
      };
      const tabs = await page.evaluate(() => [...document.querySelectorAll("#workspace-bar .ws-tab[data-ws]")].map((b) => b.dataset.ws));
      for (const w of tabs) {
        await page.evaluate((w) => document.querySelector(`#workspace-bar .ws-tab[data-ws="${w}"]`)?.click(), w);
        await page.waitForTimeout(500);
        await words(w);
      }
      await page.evaluate((w) => document.querySelector(`#workspace-bar .ws-tab[data-ws="${w}"]`)?.click(), tabs[1] ?? tabs[0]);
      await page.waitForTimeout(400);
      // the graph changes: `/validate`, the overlays, the measures were asked at every change
      await page.evaluate(() => { window.__EM_DRAG__.select?.("US1"); });
      await page.evaluate(() => { const n = document.querySelector(".insp-name-input"); if (n) { n.value = "US1b"; n.dispatchEvent(new Event("change", { bubbles: true })); } });
      await page.waitForTimeout(2200);
      for (const f of ["graph", "hdt", "dtc", "matrix"]) { await page.evaluate((f) => document.querySelector(`.win-facets .facet-chip[data-facet="${f}"]`)?.click(), f); await page.waitForTimeout(300); }
      await page.evaluate(() => document.querySelector("#btn-settings, [data-cmd='settings']")?.click());
      await page.waitForTimeout(700);
      for (const tab of await page.evaluate(() => [...document.querySelectorAll("[data-settings-go], .settings-tab, [role=tab][data-tab]")].map((_, i) => i))) {
        await page.evaluate((i) => [...document.querySelectorAll("[data-settings-go], .settings-tab, [role=tab][data-tab]")][i]?.click(), tab);
        await page.waitForTimeout(120);
      }
      ok(tabs.length > 5 && asked.length === 0, T(`5 · ${tabs.length} workspaces, an edit, the facets, the settings, the round: ZERO requests to localhost`), [...new Set(asked)]);
      ok(!wrong.length, T("5 · no sentence sends to a bridge or to «chiudi EMStudio e riaprilo»"), [...new Set(wrong)]);
      ok(!errors.length, T("5 · no page error"), errors);
      await ctx.close();
    },
    // ── 5 · by hand, from Settings ▸ Connections ────────────────────────────
    async byHand() {
      const st = newState();
      const { ctx, page, asked } = await open(st, { local: { service: "em_bridge", bridge_level: 123, s3dgraphy: { version: "1.6.0.dev251" } } });
      await enter(page);
      const box = () => page.evaluate(() => { const b = document.getElementById("set-local-service"); return { state: b?.dataset.localService, shown: !!b && !b.classList.contains("hidden"), text: b?.textContent }; });
      const settings = () => page.evaluate(() => window.__EM_DRAG__.openSettings?.("settings-sect-sync"));
      await settings();
      await page.waitForTimeout(500);
      const b0 = await box();
      ok(b0.shown && b0.state === "off" && !asked.length, T("5 · Settings ▸ Connections: «Servizio locale», off, and nothing asked"), { b0, asked });
      if (name === "chromium") { await page.evaluate(() => document.getElementById("set-local-service")?.scrollIntoView({ block: "center" })); await shot(page, "5-impostazioni-servizio-locale"); }
      await page.evaluate(() => document.querySelector("[data-act='local-service']")?.click());
      await page.waitForTimeout(2500);
      const b1 = await box();
      if (name === "webkit") {   // WebKit does not let an https page ask http://localhost: said, no call, nothing used
        ok(b1.state === "none" && /Safari/.test(b1.text) && !asked.length, T("5 · «Cerca il servizio…»: the browser does not let the page ask, and the line says so"), { b1, asked });
        return ctx.close();
      }
      ok(b1.state === "on" && asked.some((u) => /8765\/health/.test(u)), T("5 · «Cerca il servizio…»: it answers, this tab uses it"), { b1, asked: asked.slice(0, 3) });
      await page.evaluate(() => document.querySelector("[data-act='local-service']")?.click());
      await page.waitForTimeout(600);
      const n = asked.length;
      await page.waitForTimeout(3500);
      ok((await box()).state === "off" && asked.length === n, T("5 · «Smetti di usarlo»: the round stops too"), asked.slice(n));
      await ctx.close();
    },
    // ── 6, 10 · without a session ───────────────────────────────────────────
    async enterScreen() {
      const looks = name === "chromium" ? [["it", "light", MAC, "1440"], ["en", "dark", MAC, "1440"]] : [["it", "dark", IPAD, "ipad"], ["en", "light", IPAD, "ipad"]];
      await Promise.all(looks.map(async ([lang, theme, ctxOpts, size]) => {
        const { ctx, page, asked } = await open(newState({ alive: false }), { lang, theme, ctxOpts });
        await start(page, "enter");
        await page.waitForTimeout(400);
        const s = await page.evaluate(() => {
          const e = document.querySelector("[data-nstart-enter]"), c = document.querySelector("[data-nstart-create]");
          return { enter: e.textContent, create: c.textContent, primary: [...document.querySelectorAll("#doors-overlay .insp-btn-primary")].map((b) => b.textContent),
            bg: [getComputedStyle(e).backgroundColor, getComputedStyle(c).backgroundColor], line: document.querySelector(".nstart-enter-line").textContent };
        });
        ok(s.primary.length === 1 && s.primary[0] === s.enter && s.bg[0] !== s.bg[1], T(`6 · ${lang} ${size} ${theme}: «${s.enter}» leads, «${s.create}» is secondary`), s);
        ok(lang === "it" ? s.enter === "Accedi…" && s.line === "Per vedere le tue stanze, accedi." : s.enter === "Log in…" && s.line === "To see your rooms, log in.", T(`10 · ${lang}: «${s.line}»`), s);
        ok(!asked.length, T(`5 · ${lang} ${size}: nothing asked of this computer`), asked);
        await shot(page, `6-senza-accesso-${lang}-${size}-${theme}`);
        await ctx.close();
      }));
    },
    // ── 7 · the role beside the room ────────────────────────────────────────
    async role() {
      const looks = name === "chromium" ? [["it", "light", MAC, "1440"], ["it", "dark", MAC, "1440"]] : [["it", "dark", IPAD, "ipad"], ["en", "light", IPAD, "ipad"]];
      await Promise.all(looks.map(async ([lang, theme, ctxOpts, size]) => {
        const { ctx, page } = await open(newState(), { lang, theme, ctxOpts });
        await start(page, "rooms");
        await page.waitForTimeout(400);
        const s = await page.evaluate(() => {
          const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]; };
          const li = document.querySelector("li[data-room='rilievo-portico']"), n = li.querySelector(".conn-room-pick"), r = li.querySelector(".conn-role");
          let bg = r; while (bg && /rgba\(0, 0, 0, 0\)|transparent/.test(getComputedStyle(bg).backgroundColor)) bg = bg.parentElement;
          const a = lum(getComputedStyle(r).color), b = lum(getComputedStyle(bg).backgroundColor);
          return { room: parseFloat(getComputedStyle(n).fontSize), role: Math.max(...[...li.querySelectorAll(".conn-role-wrap, .conn-role-wrap *")].map((e) => parseFloat(getComputedStyle(e).fontSize))),
            word: r.textContent, contrast: Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 10) / 10 };
        });
        ok(s.role < s.room && s.role >= 10, T(`7 · ${lang} ${size} ${theme}: «${s.word}» at ${s.role} px beside the room at ${s.room} px`), s);
        ok(s.contrast >= 4.5, T(`7 · …readable (${s.contrast}:1)`), s);
        await shot(page, `7-ruolo-${lang}-${size}-${theme}`);
        await ctx.close();
      }));
    },
    // ── 8 · in a room ───────────────────────────────────────────────────────
    async room() {
      await Promise.all(["owner", "editor"].map(async (role) => {
        const { ctx, page, asked } = await open(newState({ role }));
        await enter(page);
        await page.waitForTimeout(800);
        await whoTab(page, "Dove lavori");
        const b = await page.evaluate(() => [...document.querySelectorAll("#who-menu [data-sect='room'] .conn-acts button")].map((x) => x.textContent));
        ok(b.filter((x) => /^Condividi/.test(x)).join() === "Condividi…" && b.filter((x) => /^Apri altrove/.test(x)).length === 1 && !b.some((x) => /questa stanza/.test(x)) && b.some((x) => /Blender/.test(x)), T(`8 · ${role}: ${b.join(" · ")}`), b);
        await shot(page, `8-dove-lavori-${role}-${name}`);
        const [pop] = await Promise.all([role === "editor" ? ctx.waitForEvent("page", { timeout: 6000 }).catch(() => null) : null, page.click("#who-menu [data-act='share']")]);
        await page.waitForTimeout(500);
        if (role === "editor") ok(!!pop, T("8 · an editor's «Condividi…» opens the room's page on the node"));
        else {
          const p = await page.evaluate(() => ({ back: !!document.querySelector("#who-menu .who-back"), text: document.getElementById("who-menu")?.textContent }));
          ok(p.back && ctx.pages().length === 1, T("8 · the owner's «Condividi…» opens the room's panel here"), p);
        }
        ok(!asked.length, T(`5 · in a room as ${role}: nothing asked of this computer`), asked);
        await ctx.close();
      }));
    },
    // ── 9 · who signs ───────────────────────────────────────────────────────
    async signs() {
      const chip = (page) => page.evaluate(() => ({ name: document.querySelector("#ns-who-chip .who-name").textContent, dot: document.getElementById("ns-who-chip").dataset.dot, kept: Object.keys(localStorage).filter((k) => /0000-0002-0000-0001|Prova Persona/.test(localStorage.getItem(k))) }));
      await Promise.all([["orcid", undefined], ["name", { orcid: null, name: "Prova Persona" }]].map(async ([kind, who]) => {
        const { ctx, page } = await open(newState(who ? { who } : {}));
        await enter(page);
        await page.waitForTimeout(800);
        const c = await chip(page);
        ok(c.name === "Firmi come Prova Persona?" && c.dot === "none", T(`9 · ${kind}: the chip proposes («${c.name}»)`), c);
        ok(!c.kept.length, T(`9 · ${kind}: …and nothing is signed nor kept`), c);
        await whoTab(page, "^Io$");
        if (name === "chromium") await shot(page, `9-chi-firma-${kind === "orcid" ? "orcid" : "solo-nome"}`);
        await page.click("#who-menu [data-who='author-propose']");
        await page.waitForTimeout(700);
        const d = await chip(page);
        if (kind === "orcid") ok(d.name === "Prova Persona" && d.dot === "node", T("9 · orcid: one click, and it signs"), d);
        else {
          const f = await page.evaluate(() => ({ name: document.querySelector("[data-idp-name]")?.value, orcid: document.querySelector("[data-idp-orcid]")?.value }));
          ok(f.name === "Prova Persona" && f.orcid === "" && d.name === "Firmi come Prova Persona?", T("9 · a name alone does not sign: the panel opens with the name in, the ORCID asked"), { f, d });
        }
        await ctx.close();
      }));
    },
  };
  await Promise.all([parts.quiet(), parts.byHand()]);
  await Promise.all([parts.enterScreen(), parts.role()]);
  await Promise.all([parts.room(), parts.signs()]);
  await browser.close();
}
const only = process.argv[2];
await Promise.all(["chromium", "webkit"].filter((e) => !only || e === only).map((e) => engine(e).catch((x) => { ok(false, `${e} · the run ended early: ${String(x).slice(0, 400)}`); })));
if (failures.length) { console.log(`check-node-page: ${failures.length} FAILED of ${checks}`); process.exit(1); }
console.log(`check-node-page: ${checks} checks passed`);
process.exit(0);
