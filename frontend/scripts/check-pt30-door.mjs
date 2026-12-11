// MICRO-PT30 (E.D. and Simone Berto, 9 Dec 2026) · «Open with EMStudio»: no
// entry into a room without an identity the node has verified and the person
// has seen. Pure (`roomDoor`, the ticket's grammar) and in the sources: the
// handoff goes through the door, the sign-in is shown and never started behind
// the person's back, the entry ticket is spent once and written nowhere. Every
// new text in English and Italian.
//
//   node scripts/check-pt30-door.mjs
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = new URL("../src/", import.meta.url).pathname;
let checks = 0;
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; };
const ok = (cond, what) => { assert.ok(cond, what); checks++; };
const load = async (what) => {
  const b = await esbuild.build({ stdin: { contents: what, resolveDir: SRC, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent" });
  return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
};
const H = await load(`export * from "./handoff";`);
const PEOPLE = JSON.parse(readFileSync(new URL("../testdata/pt30-door-people.json", import.meta.url), "utf8")).people;
const [UNO, DUE, TRE] = PEOPLE.map((p) => p.orcid);
ok(PEOPLE.every((p) => p.orcid.startsWith("0000-0000-")), "the test people are in the range ORCID never issues");

// ── 1 · the door ────────────────────────────────────────────────────────────
const F = (o = {}) => ({ reachable: true, enforcing: true, token: true, access: "yes", nodeOrcid: UNO, myOrcid: UNO, ...o });
eq(H.roomDoor(F({ reachable: false })), "node-silent", "a node that does not answer: nothing changes");
eq(H.roomDoor(F({ enforcing: false, token: false })), "open-node", "an open node: entered, and said");
eq(H.roomDoor(F({ token: false })), "sign-in", "no access to the node: its sign-in (the case of 9 Dec)");
eq(H.roomDoor(F({ access: "unauthenticated" })), "sign-in", "a token the node refuses: its sign-in again");
eq(H.roomDoor(F({ nodeOrcid: DUE, myOrcid: null, access: "no" })), "no-access", "signed in, no grant in the room: said");
eq(H.roomDoor(F({ nodeOrcid: UNO, myOrcid: TRE })), "wrong-user", "signed in as another person than who signs: said");
eq(H.roomDoor(F({ nodeOrcid: UNO, myOrcid: `https://orcid.org/${UNO}` })), "enter", "the same iD in its URL form is the same person");
eq(H.roomDoor(F({ nodeOrcid: UNO, myOrcid: TRE, acceptedOther: true })), "enter", "…unless «Enter as» was said for that node user");
eq(H.roomDoor(F({ myOrcid: null })), "enter", "nobody signs yet in EMStudio: the node's verified person enters");
eq(H.roomDoor(F({ access: null })), "enter", "an old node that cannot say (no /open): the socket decides, and refuses a non-member (4403)");

// ── 2 · the ticket ──────────────────────────────────────────────────────────
const T = "pt30TicketAbcdefghijklmnop_0123456789";
const L = `stratigraph://open?server=https%3A%2F%2Fnode.example&room=templumare`;
eq(H.parseHandoff(`${L}&ticket=${T}`).ticket, T, "a room link may carry an entry ticket");
eq(H.withoutTicket(H.parseHandoff(`${L}&ticket=${T}`)).ticket, undefined, "…taken off before anything is kept");
assert.throws(() => H.parseHandoff(`${L}&ticket=abc`), /entry ticket of this link is not one/); checks++;
assert.throws(() => H.parseHandoff(`stratigraph://open?study=s1&catalog=https://c.example&ticket=${T}`), /opens a ROOM/); checks++;
assert.throws(() => H.parseHandoff(`${L}&token=eyJ.x.y`), /carries token/); checks++;
ok(!H.buildHandoff(H.parseHandoff(`${L}&ticket=${T}`)).includes("ticket"), "a link this app builds never carries a ticket");
try { H.parseHandoff(`stratigraph://nope?room=x&ticket=${T}`); } catch (e) { ok(!String(e.message).includes(T), "an error quoting the link hides the ticket"); }
eq(H.redactLink(`${L}&ticket=${T}&node=n`), `${L}&ticket=…&node=n`, "redactLink hides the value only");
eq(H.handoffFromLocation(`?server=https%3A%2F%2Fnode.example&room=templumare&ticket=${T}`)?.ticket, T, "the web form reads the ticket too");

// ── 3 · the sources ─────────────────────────────────────────────────────────
const main = readFileSync(`${SRC}main.ts`, "utf8");
const handoff = readFileSync(`${SRC}handoff.ts`, "utf8");
const i18n = readFileSync(`${SRC}i18n.ts`, "utf8");
const open = main.slice(main.indexOf("export async function openHandoff("), main.indexOf("async function redeemEntryTicket("));
ok(/handoff = withoutTicket\(handoff\)/.test(open), "openHandoff takes the ticket off the handoff at once");
ok(/await joinHubRoom\(handoff\.room\)/.test(open), "the link enters through the room's door (joinHubRoom)");
ok(!/signIntoNode\(/.test(open) && !/authorizeUrl\(/.test(open), "the link never starts a sign-in by itself (the 9 Dec case)");
const join = main.slice(main.indexOf("async function joinHubRoom("), main.indexOf("var roomAfterEntry"));
ok(join.indexOf("roomDoorCheck(node, room)") > 0 && join.indexOf("roomDoorCheck(node, room)") < join.indexOf("leavePlace()"),
   "the door is asked BEFORE anything is left");
const redeem = main.slice(main.indexOf("async function redeemEntryTicket("), main.indexOf("const doorAccepted"));
ok(/\/v1\/handoff\/redeem/.test(redeem) && /credentials: "omit"/.test(redeem), "the ticket is spent on its node, without cookies");
ok(!/log(Info|Warn)\([^)]*ticket\b/.test(redeem) && !/toast\([^)]*ticket\b/.test(redeem), "the ticket's value is never logged nor shown");
ok(!/sessionStorage\.setItem\(HANDOFF_KEY/.test(main), "no handoff (and no ticket) is written to sessionStorage any more");
ok(/TICKET_KEY,/.test(handoff.slice(handoff.indexOf("export function clearHandoffFromLocation"))), "the ticket leaves the address bar");
const check = main.slice(main.indexOf("async function roomDoorCheck("), main.indexOf("/** MICRO-PT30 · the open nodes already said"));
ok(/\/v1\/rooms\/\$\{encodeURIComponent\(room\)\}\/open/.test(check) && /askNodeWhoIAm/.test(check), "the door asks the node: may this person open the room, and who is it");
ok(/signIntoNode\(\{ fresh: true, rejoin: room \}\)/.test(check), "«Sign in as another user» asks the node's login afresh, then the room");
for (const k of ["otherNode", "ticketSilent", "ticketUnsupported", "ticketRefused", "ticketSpent", "entering", "noAccess", "wrongUser", "enterAs", "switchUser", "openNode"])
  eq([...i18n.matchAll(new RegExp(`"rdoor\\.${k}":`, "g"))].length, 2, `rdoor.${k} in English and Italian`);

console.log(`check-pt30-door: ${checks} checks passed`);
