// MICRO-RIFINITURE p.2 (E.D., 1 Nov 2026) · «Condividi con…» inside EMStudio:
// the room's invitations and permissions (the chip's room panel, the node's
// API), only for whoever manages the room — owner or admin; an editor or a
// viewer does not see it. MICRO-PT147 p.8: one «Condividi…» for all, which opens that
// panel for who manages, the node's page for the others.
//
//   node scripts/check-share-with.mjs
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseHTML } from "linkedom";

const SRC = new URL("../src/", import.meta.url).pathname;
let checks = 0;
const ok = (cond, what) => { assert.ok(cond, what); checks++; };
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { window: win, document: doc } = parseHTML("<!doctype html><html><body></body></html>");
globalThis.window = win; globalThis.document = doc;
const b = await esbuild.build({ stdin: { contents: `export * from "./connection"; export { setLocale } from "./i18n";`, resolveDir: SRC, loader: "ts" },
  bundle: true, format: "esm", write: false });
const C = await import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
C.setLocale?.("it");

const state = (role) => ({ mode: "hub", node: "https://node.example/em", room: "cantiere", role, access: "entered",
  hostFile: null, notice: null, misaligned: false, reconnecting: false, waitingOps: 0, readOnly: false, sync: "aligned", who: null, nodes: [], appUrl: "" });
const draw = (role, gestures) => {
  const host = doc.createElement("div");
  doc.body.appendChild(host);
  C.renderWhereSection(host, state(role), gestures);
  return host;
};
// MICRO-PT147 p.8 · «Apri questa stanza in…», «Condividi con…», «Condividi questa stanza…» are
// two: «Apri altrove…» and «Condividi…», which goes where whoever clicks can act
let here = 0, page = 0, other = 0;
const g = { shareWith: () => { here++; }, shareRoom: () => { page++; }, openOther: () => { other++; }, leave: () => {} };
const buttons = (h) => [...h.querySelectorAll('[data-sect="room"] .conn-acts button')];
for (const role of ["owner", "admin", "editor", "viewer", null]) {
  const h = draw(role, g);
  const words = buttons(h).map((b) => b.textContent);
  ok(words.filter((w) => /^Condividi/.test(w)).length === 1 && words.filter((w) => /^Apri altrove/.test(w)).length === 1, `${role}: one «Condividi…», one «Apri altrove…» (${words.join(" · ")})`);
  h.querySelector('[data-act="share"]').dispatchEvent(new win.Event("click"));
  h.querySelector('[data-act="open-other"]').dispatchEvent(new win.Event("click"));
}
ok(here === 2, "who manages the room (owner, admin): its panel in EMStudio (invitations, roles)");
ok(page === 3, "the others: the room's page on the node, as «Condividi questa stanza…» did");
ok(other === 5, "«Apri altrove…»: the round trip of «Apri questa stanza in…»");
{
  const h = draw("owner", { ...g, openOnNode: () => {} });
  ok(buttons(h).some((b) => /Apri sul nodo/.test(b.textContent)), "the node's page stays one click away for who manages: «Apri sul nodo»");
  ok(/Apri sul nodo/.test(h.querySelector('[data-act="share"]').title), "…and «Condividi…» says so");
}
const h = draw("owner", { shareRoom: () => {}, leave: () => {} });
ok(h.querySelector('[data-act="share"]').dataset.shareWhere === "node", "no panel here (no gesture): the node's page, never a dead button");
ok(!draw("owner", { leave: () => {} }).querySelector('[data-act="share"], [data-act="open-other"]'), "no gesture at all: nothing");
const main = readFileSync(`${SRC}main.ts`, "utf8");
ok(/shareWith: sync\.connected && sync\.room \? \(\) => openRoomPanel\(sync\.room!\)/.test(main), "main.ts: the gesture opens the chip's room panel, in a room only");
const conn = readFileSync(`${SRC}connection.ts`, "utf8");
ok(/const manager = info\.your_role === "owner" \|\| info\.your_role === "admin";/.test(conn), "the panel itself draws members, ORCID and link only for a manager (the node refuses the rest)");
console.log(`check-share-with: ${checks} checks passed`);
