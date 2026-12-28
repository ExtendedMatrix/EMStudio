// MICRO-PT142 · opened from a node, EMStudio starts from the rooms — in the
// BUILT page served at https://nodo.test/em/studio/ by a FAKE node of this
// check (its card, its auth-config, its rooms, the door of a room, the room's
// socket) and a FAKE realm (prompt=none answered from a session switch, the
// token endpoint, the logout). No real credential, no real room.
//
//   1 · a live session → the room opens with no question, one silent round;
//   2 · no session → ONE question (the chip's menu on the node, or the start
//       screen's «Log in»), no loop: the realm asked silently once, then never;
//   3 · «Log out of the node» → this tab stays out (the realm here KEEPS its
//       session, the worst case: the flag alone must hold), also after a reload;
//   4 · an open node (dev-no-auth) → no question, the rooms at once;
//   5 · the start screen: «Your rooms on …», «Create a room», «Open a file of
//       this computer» and what it means online; «With an app» not offered,
//       the local service's box not drawn; in a room «Open in Blender…» copies
//       the node's link for EM Tools;
//   6 · MEASURED, not asserted: what «With an app» does today from a node's
//       page (the build of `PT142_OLD_DIST`, when given) in Chrome and Safari
//       (WebKit): a listener on localhost:8788 counts what really arrives.
// Screenshots: .claude/wip/reports/pt142/ (IT/EN, light/dark, 1440 and iPad).
//
//   PT142_DIST=/tmp/pt142/dist [PT142_OLD_DIST=dist] node scripts/check-node-start.mjs
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import { container } from "./pt109-fixture.mjs";
import { skip } from "./esito.mjs";

const FE = new URL("..", import.meta.url).pathname;
const DIST = process.env.PT142_DIST || path.join(FE, "dist");
const OLD = process.env.PT142_OLD_DIST || "";
const SHOTS = path.join(FE, "../.claude/wip/reports/pt142");
fs.mkdirSync(SHOTS, { recursive: true });
let checks = 0;
const failures = [];
const ok = (c, what, detail) => { checks++; console.log(`  ${c ? "✓" : "✗"} ${what}${!c && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 500)}` : ""}`); if (!c) failures.push(what); };

async function loadPw() {
  for (const t of [process.env.PLAYWRIGHT_CORE, "playwright-core",
    new URL("../../.claude/wip/reports/2026-10-08-audit-interazioni/node_modules/playwright-core/index.js", import.meta.url).pathname]) {
    if (!t) continue;
    try { const m = await import(t); return m.chromium ? m : m.default; } catch { /* next */ }
  }
  return null;
}
const pw = await loadPw();
if (!pw || !fs.existsSync(path.join(DIST, "index.html"))) skip([!pw && "playwright", !fs.existsSync(path.join(DIST, "index.html")) && "build"], "the whole check");

const ORIGIN = "https://nodo.test";
const NODE = `${ORIGIN}/em`;
const APP = `${NODE}/studio/`;
const REALM = `${ORIGIN}/realms/em-dev/protocol/openid-connect`;
const ROOMS = [
  { room_id: "scavo-1", title: "Scavo 1", owner: "0000-0002-0000-0001", your_role: "owner" },
  { room_id: "rilievo-portico", title: "Rilievo del portico", owner: "0000-0002-0000-0009", your_role: "editor" },
];
const graph = { graph_id: "scavo-1", name: "Scavo 1", nodes: [{ id: "US1", node_type: "US", name: "US1", description: "" }], edges: [] };
const fakeJwt = (o) => `x.${Buffer.from(JSON.stringify(o)).toString("base64url")}.y`;

/** a redirect as a page that leaves (a 302 fulfilled to a navigation ends in
 *  chrome-error in the headless shell) */
const goTo = (r, url) => r.fulfill({ status: 200, headers: { "content-type": "text/html" },
  body: `<!doctype html><script>location.replace(${JSON.stringify(url)})</script>` });
/** the node and its realm; `st` is the state the check turns: session alive, enforcing */
function fakeNode(dist, st) {
  const h = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,OPTIONS" };
  return async (r) => {
    const req = r.request();
    const u = new URL(req.url());
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: h });
    if (u.pathname.startsWith("/em/studio")) {
      let p = u.pathname.replace(/^\/em\/studio\/?/, "/");
      if (p === "/") p = "/index.html";
      const f = path.join(dist, path.normalize(p));
      if (!f.startsWith(dist) || !fs.existsSync(f)) return r.fulfill({ status: 404, body: "" });
      return r.fulfill({ status: 200, headers: { "content-type": f.endsWith(".html") ? "text/html" : "text/javascript" }, body: fs.readFileSync(f) });
    }
    if (u.pathname.startsWith("/realms/")) {
      if (u.pathname.endsWith("/auth")) {
        const prompt = u.searchParams.get("prompt") || "";
        st.auth.push(prompt || "interactive");
        const back = new URL(u.searchParams.get("redirect_uri"));
        back.searchParams.set("state", u.searchParams.get("state"));
        if (prompt === "none" || st.alive) {
          if (st.alive) back.searchParams.set("code", `C-${st.auth.length}`); else back.searchParams.set("error", "login_required");
          return goTo(r, back.toString());
        }
        return r.fulfill({ status: 200, headers: { "content-type": "text/html" }, body: "<!doctype html><title>realm</title><h1>REALM LOGIN FORM</h1>" });
      }
      if (u.pathname.endsWith("/token")) {
        st.tokens++;
        return r.fulfill({ status: 200, headers: { ...h, "content-type": "application/json" }, body: JSON.stringify({
          access_token: "AT-good", refresh_token: "RT-good", expires_in: 900, token_type: "Bearer",
          id_token: fakeJwt({ sub: "p1", name: "Prova Persona" }) }) });
      }
      if (u.pathname.endsWith("/logout")) {
        st.logouts++;
        // the WORST case: the realm keeps its session — the tab's own flag must hold
        return goTo(r, u.searchParams.get("post_logout_redirect_uri"));
      }
      return r.fulfill({ status: 404, body: "" });
    }
    const p = u.pathname.replace(/^\/em/, "");
    const auth = req.headers().authorization ?? "";
    const good = !st.enforcing || auth === "Bearer AT-good";
    const json = (status, body) => r.fulfill({ status, headers: { ...h, "content-type": "application/json" }, body: JSON.stringify(body) });
    if (p === "/v1/health") return json(200, { service: "stratigraph-server", version: "1.6.0.dev300", auth: st.enforcing ? "keycloak" : "dev-no-auth" });
    if (p === "/v1/node") return json(200, { service: "stratigraph-server", name: "nodo-di-prova", kind: "field", profile: "node", auth: st.enforcing ? "keycloak" : "dev-no-auth" });
    if (p === "/v1/auth-config") return json(200, st.enforcing
      ? { issuer: `${ORIGIN}/realms/em-dev`, client_id: "em-console", authorization_endpoint: `${REALM}/auth`, token_endpoint: `${REALM}/token`, end_session_endpoint: `${REALM}/logout`, enforcing: true }
      : { issuer: "", client_id: "", authorization_endpoint: "", token_endpoint: "", end_session_endpoint: "", enforcing: false });
    if (p === "/v1/whoami") return good ? json(200, { orcid: "0000-0002-0000-0001", name: "Prova Persona", enforcing: st.enforcing }) : json(401, { detail: "no token" });
    if (p === "/v1/rooms") { st.roomLists++; return good ? json(200, ROOMS) : json(401, { detail: "no token" }); }
    const mOpen = /^\/v1\/rooms\/([^/]+)\/open$/.exec(p);
    if (mOpen) {
      const room = decodeURIComponent(mOpen[1]);
      const link = `stratigraph://open?server=${encodeURIComponent(NODE)}&room=${encodeURIComponent(room)}`;
      return good ? json(200, { room, server: NODE, scheme: link, web: `${NODE}/open?room=${room}`, your_role: "owner",
        tools: { emstudio: { label: "EMStudio", scheme: link, web: `${NODE}/open?room=${room}` }, blender: { label: "EMtools (Blender)", paste: link, web: `${NODE}/open?room=${room}` } } })
        : json(401, { detail: "no token" });
    }
    if (/^\/v1\/rooms\/[^/]+\/(document|members|people)$/.test(p)) return json(404, {});
    return json(404, {});
  };
}
function relay(st) {
  return (ws) => {
    st.sockets.push(ws.url());
    const host = { tool: "stratigraph-server", file: "scavo-1", room: "scavo-1", connection_id: "c1", role: "owner", can_write: true };
    ws.onMessage((raw) => {
      let m; try { m = JSON.parse(String(raw)); } catch { return; }
      if (m.type === "client_info") ws.send(JSON.stringify({ v: 2, type: "host_info", source: "em-server", payload: host }));
      if (m.type === "request_snapshot") ws.send(JSON.stringify({ v: 2, type: "snapshot", source: "em-server", payload: { doc: container(graph), host } }));
    });
    ws.send(JSON.stringify({ v: 2, type: "snapshot", source: "em-server", payload: { doc: container(graph), host } }));
  };
}

const CHR = `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
const IPAD = { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true, isMobile: false,
  userAgent: "Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1" };
const MAC = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
const browsers = {};
async function browserOf(engine) {
  browsers[engine] ??= engine === "webkit" ? await pw.webkit.launch()
    : await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  return browsers[engine];
}

/** one session: a context (its own storage), the node in the state `st` */
async function open(engine, ctxOpts, st, { lang = "it", theme = "light", dist = DIST } = {}) {
  const b = await browserOf(engine);
  const ctx = await b.newContext({ ...ctxOpts, ignoreHTTPSErrors: true });
  await ctx.route(`${ORIGIN}/**`, fakeNode(dist, st));
  await ctx.route(/localhost:8765|127\.0\.0\.1:8765/, (r) => r.abort());
  await ctx.routeWebSocket(/nodo\.test/, relay(st));
  await ctx.addInitScript(([lang, theme]) => {
    window.__EM_DOORS__ = true;
    try { if (!sessionStorage.getItem("pt142")) { localStorage.clear(); localStorage.setItem("emstudio.locale", lang); localStorage.setItem("emstudio.theme", theme); sessionStorage.setItem("pt142", "1"); } } catch { /* */ }
  }, [lang, theme]);
  const page = await ctx.newPage();
  const errors = [];
  // the bridge on this computer, asked by the page as before (not by PT142):
  // WebKit raises its refusals as page errors — kept apart, and said in the report
  page.on("pageerror", (e) => { const m = String(e).slice(0, 300); if (/localhost:8765/.test(m)) bridgeRefusals.add(m.replace(/^.*?(localhost:8765\/[\w/-]*).*$/, "$1")); else errors.push(m); });
  return { ctx, page, errors };
}
const bridgeRefusals = new Set();
const newState = (o = {}) => ({ alive: true, enforcing: true, auth: [], tokens: 0, logouts: 0, roomLists: 0, sockets: [], ...o });
const settle = (page, ms = 2500) => page.waitForTimeout(ms);
const startKind = (page) => page.evaluate(() => document.querySelector("#doors-overlay:not(.hidden) [data-node-start]")?.getAttribute("data-node-start") ?? null);
const whoAsks = (page) => page.evaluate(() => { const m = document.getElementById("who-menu"); return m ? m.textContent.slice(0, 400) : null; });
const inRoom = (page) => page.evaluate(() => document.getElementById("footer-mode")?.textContent ?? document.body.innerText.match(/In una stanza[^\n]*|In a room[^\n]*/)?.[0] ?? "");
async function shot(page, name) { await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); }

const roomLink = `${APP}?server=${encodeURIComponent(NODE)}&room=scavo-1`;

for (const engine of ["chromium", "webkit"]) {
  const E = engine === "webkit" ? "safari" : "chrome";
  console.log(`· ${E} (${engine})`);
  // ── 1 · a live session, a room from the console → no question ─────────────
  {
    const st = newState();
    const { ctx, page, errors } = await open(engine, MAC, st);
    await page.goto(roomLink);
    await page.waitForFunction(() => (window.__EM_SCENE__?.()?.nodes?.length ?? 0) > 0, null, { timeout: 60000 }).catch(() => {});
    await settle(page);
    const asked = await whoAsks(page);
    ok(st.auth.length === 1 && st.auth[0] === "none" && st.tokens === 1, `${E} · live session: one silent round (prompt=none), one token`, st.auth);
    ok(st.sockets.some((s) => s.includes("scavo-1")) && !asked && !(await startKind(page)), `${E} · …the room opens by itself, nothing asked`, { sockets: st.sockets, asked });
    ok(!/[?&](code|state|token)=/.test(page.url()), `${E} · …no code, no token on the address`, page.url());
    ok(!errors.length, `${E} · no page error`, errors);
    await ctx.close();
  }
  // ── 1b · a live session, the bare page → the rooms, no question ──────────
  {
    const st = newState();
    const { ctx, page } = await open(engine, MAC, st);
    await page.goto(APP);
    await page.waitForFunction(() => document.querySelector("[data-node-start='rooms']"), null, { timeout: 30000 }).catch(() => {});
    ok(st.auth.join(",") === "none" && (await startKind(page)) === "rooms", `${E} · bare page, live session: one silent round, then «Le tue stanze»`, { auth: st.auth, kind: await startKind(page) });
    const rows = await page.evaluate(() => [...document.querySelectorAll("#doors-overlay .conn-room-pick")].map((b) => b.textContent));
    ok(rows.includes("Scavo 1") && rows.includes("Rilievo del portico"), `${E} · …the node's rooms listed (mine and shared)`, rows);
    const has = await page.evaluate(() => ({ create: !!document.querySelector("[data-nstart-create]"), local: document.querySelector("[data-nstart-local]")?.textContent, why: document.querySelector(".nstart-local .nstart-dim")?.textContent }));
    ok(has.create && /questo computer/.test(has.local ?? "") && /il nodo non lo vede/.test(has.why ?? ""), `${E} · …«Crea una stanza», then «Apri un file di questo computer» and what it means online`, has);
    // a room picked from the list: entered, no question
    await page.click("#doors-overlay .conn-room-pick >> text=Scavo 1");
    await page.waitForFunction(() => (window.__EM_SCENE__?.()?.nodes?.length ?? 0) > 0, null, { timeout: 30000 }).catch(() => {});
    await settle(page, 1500);
    ok(st.sockets.some((s) => s.includes("scavo-1")) && st.auth.length === 1, `${E} · …a room picked opens, still one round`, { sockets: st.sockets, auth: st.auth });
    // the where-section in the room: no «With an app», the local line, «Apri in Blender…»
    await page.evaluate(() => document.getElementById("ns-who-chip")?.click());
    await page.waitForTimeout(300);
    await page.evaluate(() => { const b = [...document.querySelectorAll("#who-menu [role=tab], #who-menu .who-tab, #who-menu button")].find((x) => /Dove lavori|Where you work/.test(x.textContent)); b?.click(); });
    await page.waitForTimeout(400);
    const where = await page.evaluate(() => ({
      modes: [...document.querySelectorAll("#who-menu .conn-mode")].map((b) => b.dataset.mode),
      local: !!document.querySelector("#who-menu [data-sect='local-online']"),
      service: !!document.querySelector("#who-menu [data-sect='service']"),
      blender: !!document.querySelector("#who-menu [data-act='room-to-blender']"),
    }));
    ok(where.modes.join(",") === "hub,standalone", `${E} · «Dove lavori»: la stanza, poi «Sul computer»; «Con un'app» non c'è`, where);
    ok(where.local && !where.service, `${E} · …«Sul computer» dice che cosa vuol dire online; nessun riquadro del servizio locale`, where);
    ok(where.blender, `${E} · …in a room, «Apri in Blender…»`, where);
    if (engine === "chromium") await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: ORIGIN }).catch(() => {});
    await page.click("#who-menu [data-act='room-to-blender']").catch(() => {});
    await page.waitForTimeout(800);
    const said = await page.evaluate(() => document.getElementById("toast")?.textContent ?? "");
    const clip = engine === "chromium" ? await page.evaluate(() => navigator.clipboard.readText().catch(() => "")) : "";
    ok(/Open room from link/.test(said) && (engine !== "chromium" || clip === `stratigraph://open?server=${encodeURIComponent(NODE)}&room=scavo-1`),
      `${E} · «Apri in Blender…»: the node's link for EM Tools${engine === "chromium" ? " copied" : ""}, the sentence says where it goes`, { said: said.slice(0, 300), clip });
    await ctx.close();
  }
  // ── 2 · no session, a room → ONE question, no loop ───────────────────────
  {
    const st = newState({ alive: false });
    const { ctx, page, errors } = await open(engine, MAC, st);
    await page.goto(roomLink);
    await page.waitForFunction(() => document.getElementById("who-menu"), null, { timeout: 30000 }).catch(() => {});
    await settle(page, 4000);
    const asked = await whoAsks(page);
    ok(st.auth.join(",") === "none", `${E} · no session: the realm asked silently ONCE, then never again`, st.auth);
    ok(!!asked && /scavo-1/.test(asked) && !(await startKind(page)), `${E} · …and then one question: the chip's menu on the node, naming the room`, asked);
    ok(!st.sockets.length, `${E} · …nothing entered without an access`, st.sockets);
    await page.reload();
    await settle(page, 4000);
    ok(st.auth.join(",") === "none", `${E} · …a reload asks the realm no more (no loop)`, st.auth);
    ok((await startKind(page)) === "enter", `${E} · …the start screen asks to log in (the one question)`, await startKind(page));
    ok(!errors.length, `${E} · no page error`, errors);
    if (engine === "chromium") await shot(page, "it-1440-light-2-nessuna-sessione");
    await ctx.close();
  }
  // ── 3 · «Log out of the node» → stays out ────────────────────────────────
  {
    const st = newState();
    const { ctx, page } = await open(engine, MAC, st);
    await page.goto(APP);
    await page.waitForFunction(() => document.querySelector("[data-node-start='rooms']"), null, { timeout: 30000 }).catch(() => {});
    await page.evaluate(() => document.querySelector("[data-nstart-close]")?.click());
    await page.evaluate(() => document.getElementById("ns-who-chip")?.click());
    await page.waitForTimeout(400);
    const hasOut = await page.evaluate(() => !!document.querySelector("#who-menu [data-act='sign-out-node']"));
    await page.evaluate(() => document.querySelector("#who-menu [data-act='sign-out-node']")?.click());
    await page.waitForURL((u) => !String(u).includes("/realms/"), { timeout: 15000 }).catch(() => {});
    await settle(page, 4000);
    ok(hasOut && st.logouts === 1, `${E} · «Esci dal nodo»: the realm's logout asked`, { hasOut, logouts: st.logouts });
    ok(st.auth.join(",") === "none" && (await startKind(page)) === "enter", `${E} · …back: no silent round (the realm kept its session), the start screen asks`, { auth: st.auth, kind: await startKind(page) });
    await page.reload();
    await settle(page, 4000);
    ok(st.auth.join(",") === "none", `${E} · …a reload does not enter by itself either`, st.auth);
    await ctx.close();
  }
  // ── 4 · an open node (dev-no-auth) → no question ─────────────────────────
  {
    const st = newState({ enforcing: false, alive: false });
    const { ctx, page } = await open(engine, MAC, st);
    await page.goto(APP);
    await page.waitForFunction(() => document.querySelector("[data-node-start='rooms']"), null, { timeout: 30000 }).catch(() => {});
    const open_ = await page.evaluate(() => !!document.querySelector(".nstart-open"));
    ok(!st.auth.length && (await startKind(page)) === "rooms" && open_, `${E} · open node: no round to a realm, the rooms at once, said open`, { auth: st.auth, kind: await startKind(page) });
    await page.click("#doors-overlay .conn-room-pick >> text=Scavo 1");
    await settle(page, 2500);
    ok(st.sockets.some((s) => s.includes("scavo-1")) && !(await whoAsks(page)), `${E} · …a room opens with no question`, st.sockets);
    await ctx.close();
  }
}

// ── 5 · the screenshots: IT/EN, light/dark, 1440 and iPad ──────────────────
for (const [engine, ctxOpts, size] of [["chromium", MAC, "1440"], ["webkit", IPAD, "ipad"]]) {
  for (const lang of ["it", "en"]) for (const theme of ["light", "dark"]) {
    const st = newState();
    const { ctx, page } = await open(engine, ctxOpts, st, { lang, theme });
    await page.goto(APP);
    await page.waitForFunction(() => document.querySelector("[data-node-start='rooms']"), null, { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(500);
    await shot(page, `${lang}-${size}-${theme}-1-le-tue-stanze`);
    if (theme === "light") {
      await page.click("#doors-overlay .conn-room-pick >> text=Scavo 1").catch(() => {});
      await page.waitForFunction(() => (window.__EM_SCENE__?.()?.nodes?.length ?? 0) > 0, null, { timeout: 30000 }).catch(() => {});
      await page.waitForTimeout(1200);
      await page.evaluate(() => document.getElementById("ns-who-chip")?.click());
      await page.waitForTimeout(300);
      await page.evaluate(() => { const b = [...document.querySelectorAll("#who-menu button")].find((x) => /Dove lavori|Where you work/.test(x.textContent)); b?.click(); });
      await page.waitForTimeout(500);
      await shot(page, `${lang}-${size}-${theme}-3-dove-lavori-in-stanza`);
    }
    await ctx.close();
  }
}
{
  const st = newState({ alive: false });
  const { ctx, page } = await open("chromium", MAC, st, { lang: "en", theme: "dark" });
  await page.goto(APP);
  await page.waitForFunction(() => document.querySelector("[data-node-start='enter']"), null, { timeout: 30000 }).catch(() => {});
  await shot(page, "en-1440-dark-2-no-session");
  await ctx.close();
}

// ── 6 · MEASURED: «With an app» from a node's page, today and now ──────────
const measures = {};
for (const [label, dist] of [["today", OLD], ["now", DIST]]) {
  if (!dist || !fs.existsSync(path.join(dist, "index.html"))) { console.log(`  · «With an app» ${label}: no build given — not measured`); continue; }
  for (const engine of ["chromium", "webkit"]) {
    const hits = [];
    const srv = net.createServer((s) => { s.once("data", (d) => { hits.push(String(d).split("\r\n").filter((l) => /^(GET|Origin|Host)/i.test(l)).join(" · ")); s.destroy(); }); });
    const listening = await new Promise((res) => { srv.once("error", () => res(false)); srv.listen(8788, "127.0.0.1", () => res(true)); });
    const st = newState();
    const { ctx, page } = await open(engine, MAC, st, { dist });
    const logs = [];
    page.on("console", (m) => { if (/localhost|8788|insecure|mixed|WebSocket/i.test(m.text())) logs.push(m.text().slice(0, 200)); });
    const wsSeen = [];
    page.on("websocket", (w) => { if (!/nodo\.test/.test(w.url())) wsSeen.push(w.url()); });
    await page.goto(APP);
    await settle(page, 4000);
    await page.evaluate(() => document.querySelectorAll("#doors-overlay [data-nstart-close], #doors-overlay [data-doors-close]").forEach((b) => b.click()));
    await page.evaluate(() => document.getElementById("ns-who-chip")?.click());
    await page.waitForTimeout(300);
    await page.evaluate(() => { const b = [...document.querySelectorAll("#who-menu button")].find((x) => /Dove lavori|Where you work/.test(x.textContent)); b?.click(); });
    await page.waitForTimeout(300);
    const offered = await page.evaluate(() => !!document.querySelector("#who-menu .conn-mode[data-mode='sidecar']"));
    if (offered) await page.click("#who-menu .conn-mode[data-mode='sidecar']");
    else await page.evaluate(() => window.__EM_DRAG__?.setMode?.("sidecar"));
    await settle(page, 5000);
    const after = await page.evaluate(() => ({ line: document.getElementById("info")?.textContent ?? "", toast: [...document.querySelectorAll(".toast")].map((x) => x.textContent).join(" | ") }));
    measures[`${label}.${engine}`] = { offered, listener: listening, reached: hits.length, hits: hits.slice(0, 2), websockets: [...new Set(wsSeen)], console: logs.slice(0, 3), said: (after.toast || after.line).slice(0, 220) };
    console.log(`  · «With an app» ${label} · ${engine}: ${JSON.stringify(measures[`${label}.${engine}`])}`);
    await ctx.close();
    await new Promise((r) => srv.close(r));
  }
}
if (measures["now.chromium"]) ok(!measures["now.chromium"].offered && !measures["now.webkit"].offered && !measures["now.chromium"].reached && !measures["now.webkit"].reached,
  "now · «Con un'app» is not offered from a node's page, nothing goes to localhost", measures);
measures.bridgeRefusalsWebKit = [...bridgeRefusals];
fs.writeFileSync(path.join(SHOTS, "misure-con-un-app.json"), JSON.stringify(measures, null, 2));

for (const b of Object.values(browsers)) await b.close();
if (failures.length) { console.log(`check-node-start: ${failures.length} FAILED of ${checks}`); process.exit(1); }
console.log(`check-node-start: ${checks} checks passed`);
