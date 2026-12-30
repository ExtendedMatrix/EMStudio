// MICRO-UX5 (E.D. 3 Dec 2026, p.68–72 and p.37) · «dove lavoro»: the moves
// between On this computer / With an app / In a room are reversible and say
// the truth.
//
//   node scripts/check-ux5.mjs
//
// Pure (`whereSteps`, the chip's model) and in the sources: no token pasted by
// hand to enter a room (the access is the node's, «Io»), Cancel / a silent node
// leave everything as it was, every place can be left whatever its state (a
// room reconnecting too), an app that is off is «waiting for», «Io» says what is
// still to do in a visible line. Every new text in English and Italian.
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
const C = await load(`export * from "./connection"; export { t, setLocale, dictionaryOf } from "./i18n";`);
const W = await load(`export * from "./who-chip";`);
const S = C.whereSteps;

// ── 1 · the moves ───────────────────────────────────────────────────────────
const HERE = { inRoom: false, paired: false, room: null, connected: false };
const APP_WAIT = { inRoom: false, paired: true, room: null, connected: false };
const ROOM_OFF = { inRoom: true, paired: false, room: "templumare", connected: false };
const ROOM_ON = { inRoom: true, paired: false, room: "templumare", connected: true };
const NODE = "https://em.localhost:8443/em";
const f = (o = {}) => ({ node: NODE, room: "templumare", reachable: true, ...o });

eq(S(HERE, "standalone"), ["nothing"], "on the computer → on the computer: nothing");
eq(S(ROOM_OFF, "standalone"), ["leave"], "p.71 · a room WITHOUT network can be left with «On this computer»");
eq(S(ROOM_ON, "standalone"), ["leave"], "a connected room is left");
eq(S(APP_WAIT, "standalone"), ["leave"], "an app waited for is left");
eq(S(HERE, "sidecar"), ["pair-app"], "with an app: paired");
eq(S(ROOM_ON, "sidecar"), ["leave", "pair-app"], "from a room to an app: the room is LEFT first, then the app");
eq(S(ROOM_OFF, "sidecar"), ["leave", "pair-app"], "…from a room without network too (dev.165 replaced it without saying)");
eq(S(APP_WAIT, "sidecar"), ["nothing"], "already with the app: nothing");

eq(S(HERE, "hub", f({ token: false, open: false })), ["enter-node"], "p.69 · no access: the node's access, never a token box");
eq(S(HERE, "hub", f({ token: false, open: true })), ["join-room"], "a node with no sign-in (dev, open): entered");
eq(S(HERE, "hub", f({ token: true })), ["join-room"], "an access: the room");
eq(S(HERE, "hub", f({ token: true, reachable: false })), ["node-silent"], "p.70 · the node silent: said, the room NOT entered");
eq(S(APP_WAIT, "hub", f({ token: false, open: false })), ["enter-node"], "nothing is left before the room is sure: the app stays");
eq(S(APP_WAIT, "hub", f({ token: true })), ["leave", "join-room"], "…and with an access, the app is left, then the room");
eq(S(HERE, "hub", f({ node: "" })), ["pick-node"], "no node: choose one");
eq(S(HERE, "hub", f({ room: "" })), ["pick-room"], "no room: choose one (Il mio spazio)");
eq(S(ROOM_ON, "hub", f({ token: true })), ["nothing"], "already in that room: nothing");
eq(S(ROOM_OFF, "hub", f({ token: true })), ["leave", "join-room"], "in that room without network: asked again");

// every place can be left, from every place: the three by three
for (const now of [HERE, APP_WAIT, ROOM_OFF, ROOM_ON]) {
  const back = S(now, "standalone");
  ok(back[0] === "nothing" ? !now.inRoom && !now.paired : back[0] === "leave", `${JSON.stringify(now)} → computer is reversible`);
}

// ── 2 · the chip: an app that is off is «waiting for» ───────────────────────
const p = W.placeModel({ mode: "sidecar", hostTool: "Blender", waiting: true });
ok(p.waiting && p.kind === "app", "p.72 · the app awaited is a waiting app in the model");
const main = readFileSync(`${SRC}main.ts`, "utf8");
ok(/p\.kind === "app" && p\.waiting \? t\("wplace\.appWaiting"/.test(main), "the chip writes «waiting for Blender», not «Blender»");
ok(/t\(p\.waiting \? "wplace\.appWaiting" : "wplace\.chipApp"/.test(main), "…and its tooltip");

// ── 3 · the sources: no token box, Cancel changes nothing ───────────────────
ok(!/hub\.tokenPrompt/.test(main), "p.69 · the «Access token for the StratiGraph Server…» box is gone");
const join = main.slice(main.indexOf("async function joinHubRoom"), main.indexOf("var roomAfterEntry"));
ok(!/askText/.test(join), "joinHubRoom asks no text");
ok(join.indexOf('"enter-node"') < join.indexOf("leavePlace()") && join.indexOf('"node-silent"') < join.indexOf("leavePlace()"),
   "nothing is left before the access and the node's answer");
ok(join.indexOf("leavePlace()") < join.indexOf("connectToHub("), "the old place is left before the room is entered");
ok(/roomAfterEntry = room;/.test(join), "the room waits for the access, and opens on the way back");
ok(/rejoin \? undefined : "space"/.test(main) && /signIntoNode\(\{ idpHint: "orcid", intent: "identity", then, rejoin \}\)/.test(main),
   "the access from «Io» comes back into the room (rejoin)");
ok(/if \(sync\.connected \|\| sync\.retrying \|\| sync\.inRoom\) sync\.disconnect\(\)/.test(main), "leaving closes a room reconnecting too");
ok(/leaveRoom: away\(\(\) => \{ if \(sync\.inRoom \|\| sync\.connected\) void leaveRoom\(\); \}\)/.test(main), "«Leave the room» works without network");
ok(/setModeIndicator\("standalone"\);\n\}/.test(main), "leaving says «On this computer» even with no socket to close");

// ── 4 · «Io»: what is to do, visible ────────────────────────────────────────
ok(/const line = el\("p", "who-todo", t\(`who\.todo\.\$\{todo\}`/.test(main), "p.37 · «Io» says what is still to do, in a line");
ok(/manage\.title = t\("who\.manageTitle"\)/.test(main), "p.37 · the nodes' link says where it goes");

// ── 5 · English and Italian ─────────────────────────────────────────────────
const en = C.dictionaryOf("en"), it = C.dictionaryOf("it");
for (const k of ["where.enterNodeFirst", "where.nodeSilentRoom", "where.pickNodeFirst", "where.pickRoomFirst", "wplace.appWaiting",
                 "who.todo.author", "who.todo.noNode", "who.todo.node", "who.manageTitle", "who.manage"]) {
  ok(en[k] && it[k] && en[k] !== it[k], `${k} in English and Italian`);
}
ok(!("hub.tokenPrompt" in en) && !("hub.tokenPrompt" in it), "the token box's text is gone in both");

console.log(`check-ux5: ${checks} checks passed`);
