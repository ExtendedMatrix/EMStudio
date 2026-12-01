// NM1 · executable check of src/roster.ts — who is in the room, drawn with a name.
//
//   node scripts/check-roster.mjs
//
// Pure DOM through linkedom, the translator passed in: what is checked is what a
// person reads in the room's panel — an identifier never dressed as a name, a
// node-supplied name marked, unknown badges silent, quiet ≠ in, who left apart.
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { parseHTML } from "linkedom";

const SRC = new URL("../src/", import.meta.url).pathname;
const load = async (entry) => {
  const b = await esbuild.build({ entryPoints: [`${SRC}${entry}`], bundle: true,
                                  format: "esm", write: false });
  return import("data:text/javascript;base64," +
    Buffer.from(b.outputFiles[0].text).toString("base64"));
};
const H = await load("hub.ts");
const R = await load("roster.ts");

let checks = 0;
const ok = (cond, what) => { assert.ok(cond, what); checks++; };
const eq = (got, want, what) => {
  assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++;
};

const t = (key, vars) => vars
  ? `${key}(${Object.entries(vars).map(([k, v]) => `${k}=${v}`).join(",")})` : key;
const { document } = parseHTML("<!doctype html><html><body><div id=h></div></body></html>");
const host = document.getElementById("h");

const ORCID = "0000-0002-1825-0097";
let state = H.reducePresence(H.emptyPresence(), { type: "host_info", connection_id: "c1" });
state = H.reducePresence(state, { type: "presence",
  members: [
    { id: "c1", author: "x", display: "Anna", display_from: "token", selection: [],
      badges: [{ badge: "offline_password", state: "yes", from: "keycloak" }],
      role: "editor", can_write: true, state: "in" },
    { id: "c2", author: ORCID, display: ORCID, display_from: "id", selection: ["US1"],
      badges: [{ badge: "offline_password", state: "no", from: "keycloak" },
               { badge: "photo", state: "yes" },
               { badge: "offline_password", state: "maybe" }],
      role: "viewer", can_write: false, state: "quiet",
      quiet_since: "2026-12-01T10:42:00Z", silent_for: "00:03" },
    { id: "c3", author: null, display: "Carla", display_from: "register", selection: [],
      badges: [] }],
  left: [{ author: "y", display: "Dario", left_at: "2026-12-01T11:00:00Z", was_quiet: true },
         { author: "z", display: "Elena", left_at: "2026-12-01T11:05:00Z", was_quiet: false }] });
R.renderPeople(host, state, t);

const rows = [...host.querySelectorAll(".roster-here > li")];
eq(rows.length, 3, "one row per person present");
const [anna, bruno, carla] = rows;

// the identifier
const idName = bruno.querySelector(".roster-name");
ok(idName.classList.contains("is-id"), "an id name is marked as such");
eq(idName.querySelector(".roster-noname").textContent, "roster.noName",
   "…under the words «no name»");
eq(idName.querySelector("code.roster-id").textContent, "…1825-0097",
   "…monospaced and shortened");
ok(idName.querySelector("code.roster-id").title.includes(ORCID), "…whole on hover");
ok(!bruno.querySelector(".roster-display"), "…and never in the slot of a person's name");

// the register mark
ok(carla.querySelector(".roster-from-register")?.title === "roster.fromRegister",
   "a node-supplied name carries a discreet mark with its sentence");
ok(!anna.querySelector(".roster-from-register"), "a token name carries none");

// badges
eq([...anna.querySelectorAll(".roster-badge")].map((b) => b.dataset.state), ["yes"],
   "offline_password yes is drawn");
eq([...bruno.querySelectorAll(".roster-badge")].map((b) => `${b.dataset.badge}:${b.dataset.state}`),
   ["offline_password:no"],
   "unknown badge and unknown state are skipped in silence");
ok(!host.textContent.includes("?"), "…no question mark anywhere");
eq(carla.querySelectorAll(".roster-badge").length, 0, "no badge, nothing drawn");

// role, quiet
eq(bruno.querySelector(".roster-readonly")?.textContent, "roster.readOnly",
   "can_write false is said");
ok(!anna.querySelector(".roster-readonly"), "…and not for a writer");
eq(bruno.dataset.state, "quiet", "quiet is a state of the row");
ok(bruno.querySelector(".roster-quiet").textContent.startsWith("roster.quietSince(at="),
   "…said with the time it began");
ok(!anna.querySelector(".roster-quiet"), "in is not quiet");
ok(!carla.querySelector(".roster-role"), "a role the frame did not carry is not drawn");
ok(anna.classList.contains("is-me"), "my own row is marked");

// left, apart
const left = [...host.querySelectorAll(".roster-left > li")];
eq(left.length, 2, "who left is a list apart");
ok(left[0].querySelector(".roster-left-when").textContent.startsWith("roster.leftDropped"),
   "left while quiet: the network dropped");
ok(left[1].querySelector(".roster-left-when").textContent.startsWith("roster.leftClosed"),
   "left talking: closed");
ok(!host.querySelector(".roster-here").textContent.includes("Dario"),
   "nobody who left is among the present");

// the table is the extension point
eq(Object.keys(R.BADGES), ["offline_password"], "one badge known today, in a table");

console.log(`roster: ${checks} checks passed`);
