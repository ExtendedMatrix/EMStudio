// MICRO-UI3 (E.D. 1 Dec 2026) · «chi sono e dove lavoro»: one door, one sign,
// a panel in three tabs; Publish… opens its own flow.
//
//   node scripts/check-ui3.mjs
//
// Pure and in linkedom: the tab a section lands on, the dot of each tab; the
// place's sign (computer · app by name · room with its faces and «+n»); «Dove
// lavoro» drawing only what the chosen place needs; what publishing still
// needs, in order, and the embargo date. And in the sources: the status bar's
// second chip with the name is gone, the panel has tabs and no step-chips,
// «Publish…» opens the flow and never the «who I am» panel, every new text is
// in English and Italian.
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseHTML } from "linkedom";

const SRC = new URL("../src/", import.meta.url).pathname;
let checks = 0;
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; };
const ok = (cond, what) => { assert.ok(cond, what); checks++; };

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { window: win, document: doc } = parseHTML("<!doctype html><html><body></body></html>");
globalThis.window = win; globalThis.document = doc;
const load = async (what) => {
  const b = await esbuild.build({ stdin: { contents: what, resolveDir: SRC, loader: "ts" }, bundle: true, format: "esm", write: false });
  return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
};
const W = await load(`export * from "./who-chip";`);
const P = await load(`export * from "./publish-flow";`);
const C = await load(`export * from "./connection"; export { t, setLocale, dictionaryOf } from "./i18n";`);

// ── 1 · three tabs; a section lands on the tab that holds it ────────────────
eq([...W.WHO_TABS], ["me", "where", "space"], "three tabs: Io, Dove lavoro, Il mio spazio");
eq(["author", "node", "where", "space", null].map(W.tabOfSection), ["me", "me", "where", "space", null],
   "author and node live together in «Io»");

// ── 2 · the dot in each tab's title ─────────────────────────────────────────
const author = { name: "Emanuel Demetrescu", orcid: "0000-0003-1234-5678", state: "verified" };
const NODE = "https://strativerse-test.example/em";
const ts = (f, h = "ok") => Object.entries(W.tabStates(f, h)).map(([k, v]) => `${k}:${v}`).join(" ");
eq(ts({ author: null, node: "", signedIn: false }), "me:todo where:done space:todo", "nobody, no node: Io to do, always somewhere");
eq(ts({ author, node: NODE, signedIn: false, reach: "reachable" }), "me:todo where:done space:todo", "an author, not entered: Io still to do");
eq(ts({ author, node: NODE, signedIn: true, reach: "reachable" }), "me:done where:done space:done", "an author, entered: all done");
eq(ts({ author, node: NODE, signedIn: true, reach: "reachable", mismatch: true }), "me:warn where:done space:done", "the node knows somebody else: Io warns");
eq(ts({ author, node: NODE, signedIn: true, reach: "unreachable" }, "bad"), "me:warn where:warn space:warn", "the node silent: three warnings");
eq(ts({ author, node: NODE, signedIn: true, reach: "reachable" }, "warn"), "me:done where:warn space:done", "an app awaited: Dove lavoro warns");

// ── 3 · the place's sign ────────────────────────────────────────────────────
eq(W.placeModel({ mode: "standalone" }), { kind: "computer", label: "", labelKey: "wplace.computer", faces: [], more: 0, waiting: false },
   "on the computer: its sign and «On this computer»");
eq(W.placeModel({ mode: "sidecar", hostTool: "Blender", waiting: true }).label, "Blender", "with an app: the app by its name");
ok(W.placeModel({ mode: "sidecar", hostTool: "Blender", waiting: true }).waiting, "…awaited, said");
const people = [
  { display: "Emanuel Demetrescu", me: true },
  { display: "Bruno Fanini", state: "quiet" },
  { display: "Ana Pop" },
  { display: "0000-0000-0000-001X", display_from: "id" },
  { display: "Dorin Ionescu" },
];
const room = W.placeModel({ mode: "hub", room: "r1", roomTitle: "Sarmizegetusa" }, people);
eq(room.kind, "room", "in a room: the room");
eq(room.label, "Sarmizegetusa", "…by its title");
eq(room.faces.map((f) => f.initials), ["AP", "#", "DI"], "the faces: present first, an identifier is «#», never two digits");
eq(room.more, 2, "…the others counted: «+2» (the quiet one, me last)");
eq(W.placeModel({ mode: "hub", room: "r1" }, []).label, "r1", "no title: the room's id");
eq(W.placeModel({ mode: "hub", room: null }).kind, "computer", "the room mode with no room: still the computer");

// ── 4 · «Dove lavoro»: one choice, then only what the place needs ───────────
const g = { setMode() {}, openNodeSettings() {}, openRoomSettings() {}, openOnNode() {}, leaveRoom() {},
  findApp: async () => null, openMyRooms: () => calls.push("my-rooms") };
const calls = [];
const host = doc.createElement("div");
doc.body.appendChild(host);
const base = { mode: "standalone", node: NODE, access: "none", reach: "reachable", room: null,
  service: { url: "http://localhost:8765", reach: "reachable", name: "em_bridge", level: 97, s3dgraphy: "1.6.0.dev152", sidecar: true } };
const sects = () => [...host.querySelectorAll(":scope > .conn-sect")].map((s) => s.dataset.sect);
C.renderWhereSection(host, base, g);
eq(sects(), ["mode", "service"], "on the computer: the choice and the local service");
ok(/97/.test(host.querySelector(".conn-service").textContent) && /1\.6\.0\.dev152/.test(host.querySelector(".conn-service").textContent),
   "…the service's level and version");
eq(host.querySelector(".conn-modes").getAttribute("role"), "radiogroup", "the three modes are ONE choice (a radio group)");
eq([...host.querySelectorAll(".conn-mode")].map((b) => b.getAttribute("aria-checked")), ["true", "false", "false"], "…the computer checked");
host.textContent = "";
C.renderWhereSection(host, { ...base, mode: "sidecar", hostTool: "Blender" }, g);
eq(sects(), ["mode", "apps"], "with an app: the apps and «Find»");
ok(host.querySelector('[data-act="find-app"]'), "…«Find»");
host.textContent = "";
C.renderWhereSection(host, { ...base, mode: "hub", room: null }, g);
eq(sects(), ["mode", "no-room"], "the room mode with no room yet: one line");
host.querySelector('[data-act="my-rooms"]').dispatchEvent(new win.Event("click"));
eq(calls.at(-1), "my-rooms", "…and the way to «Il mio spazio»");
host.textContent = "";
const peopleEl = doc.createElement("div"); peopleEl.className = "roster-probe";
C.renderWhereSection(host, { ...base, mode: "hub", room: "r1", roomTitle: "Foro" }, g, { people: peopleEl });
eq(sects(), ["mode", "room"], "in a room: the room");
ok(host.querySelector('[data-sect="room"] .roster-probe'), "…with NM1's roster in it");

// ── 5 · what publishing still needs, in order ───────────────────────────────
const pn = (f) => P.publishNeeds({ document: true, verified: true, room: "r1", reach: "reachable", ...f });
eq(pn({ author: null, node: "", signedIn: false, document: false, room: null }), ["document", "author", "node", "login"],
   "nothing: a document, who signs, a node, sign in (the room only once the node can be asked)");
eq(pn({ author: { ...author, state: "declared" }, node: NODE, signedIn: true, verified: false }), ["verify"], "declared: verify the ORCID");
eq(pn({ author, node: NODE, signedIn: false }), ["login"], "not entered: sign in");
eq(pn({ author, node: NODE, signedIn: true, room: null }), ["room"], "entered: choose the room");
eq(pn({ author, node: NODE, signedIn: true }), [], "complete: it may go");
eq(pn({ author, node: NODE, signedIn: true, reach: "unreachable", room: null }), ["node"], "the node silent: the node, not the room");
eq([P.embargoUntil("2027-06-01", "2026-12-01"), P.embargoUntil("2026-01-01", "2026-12-01"), P.embargoUntil("", "2026-12-01")],
   ["2027-06-01", null, null], "the embargo: a future date, else none");

// ── 6 · the sources ─────────────────────────────────────────────────────────
const main = readFileSync(`${SRC}main.ts`, "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
ok(!/id="footer-identity"/.test(html), "A · the status bar's second chip with the name is gone");
ok(/id="mode-indicator"/.test(html) && /function toggleConnectionPanel\([^)]*\): void \{\s*toggleWhoMenu\("where"\);/.test(main),
   "A · the status bar keeps the place, and it opens the panel on «Dove lavoro»");
ok(/class="who-place"/.test(html) && /function paintChipPlace\(\)/.test(main), "A · the chip carries the place's sign");
ok(/renderPeople\(hubPeopleEl[^\n]*\n[^\n]*\n\s*paintChipPlace\(\);/.test(main), "A · the chip's faces follow the roster");
ok(!/who-steps|data-who-steps|who-step-n/.test(main), "B · no step-chips any more");
ok(/who-tabs/.test(main) && /dataset\.whoTab = key/.test(main) && /role", "tab"/.test(main), "B · tabs, with a state dot each");
eq((main.match(/t\("who\.tie"\)/g) ?? []).length, 1, "C · the ORCID tie said once (in «Io»)");
const pub = main.slice(main.indexOf("function publishToStratiGraph(): void {"), main.indexOf("function finishPublish("));
ok(/openPublishFlow\(\)/.test(pub) && !/goToPairStep|openWhoMenu|needSigner/.test(pub), "E · Publish… opens its flow, never the «who I am» panel");
ok(/btn\("publish", t\("strip\.publish"\), \(\) => \{ closeWhoMenu\(\); openPublishFlow\(\); \}\)/.test(main), "E · «Pubblica» in Il mio spazio opens the same flow");
ok(/remembered\.then === "publish"\) openPublishFlow\(\)/.test(main), "E · back from signing in, the flow again");
ok(!/id="ns-publish"[^>]*aria-disabled/.test(html), "E · «Publish…» is not a grey door any more");
// every new text, in English and in Italian
const en = C.dictionaryOf("en"), it = C.dictionaryOf("it");
// every quoted key of the families, wherever it is written (a t() call, a table of options)
const used = new Set([...main.matchAll(/"((?:who\.tab|wplace|pubflow|conn\.serviceHead|conn\.serviceAsking|conn\.noRoomYet|who\.space(?:Out|NoNode|Down))[\w.]*)"/g)].map((m) => m[1]));
ok(!/"pub\.embargo/.test(main), "no key of the flow left in the old «pub.» family");
for (const k of ["who.tab.me.done", "who.tab.where.warn", "who.tab.space.todo", "pubflow.need.room", "conn.serviceHead", "conn.noRoomYet"]) used.add(k);
// MICRO-PT125 · a plural key (tn: «.one» / «.other», pubflow.whatLine) is said by its two forms
const said = (d, k) => d[k] ?? d[`${k}.other`];
const missing = [...used].filter((k) => !said(en, k) || !said(it, k) || said(en, k) === said(it, k) && !/^\{/.test(said(en, k)));
eq(missing, [], `every MICRO-UI3 text in EN and IT (${used.size} keys)`);

console.log(`check-ui3: ${checks} checks passed`);
