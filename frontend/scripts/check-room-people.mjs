// MICRO-PT140 · two contracts without a page.
//   p.8  the names of a room's people (room-people.ts) against a FAKE node over real http:
//        200 with every case of stratigraph-server 107ed07, `stamps_unread`, 404, 403, no network;
//        one reading at the entrance, another only for an unknown author, with a limit.
//   p.7a «⌖» and the dotted line on a turned and scaled block (transform3d.ts), 9c «-0.000».
//
//   node scripts/check-room-people.mjs
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { createServer } from "node:http";

const SRC = new URL("../src/", import.meta.url).pathname;
const load = async (f) => {
  const b = await esbuild.build({ entryPoints: [`${SRC}${f}`], bundle: true, format: "esm", write: false, platform: "browser" });
  return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
};
let checks = 0;
const ok = (c, what) => { checks++; assert.ok(c, what); };
const eq = (a, b, what) => { checks++; assert.deepEqual(a, b, `${what} — got ${JSON.stringify(a)}`); };
const P = await load("room-people.ts");
const T = await load("transform3d.ts");

const ANNA = "0000-0002-1361-0014", BRUNO = "0000-0003-4477-2013", CARLA = "0000-0002-1825-0097", DARIO = "0000-0001-5109-3700", NEW = "0000-0002-1694-233X";
const PEOPLE = [
  { orcid: ANNA, name: "Anna Prima", verification: "orcid", member: true },
  { orcid: BRUNO, name: "Bruno Secondo", verification: "unverified", member: true },
  { orcid: CARLA, name: "Carla Terza", verification: "attested", member: false },
  { orcid: DARIO, verification: "unknown", member: true },
  // MICRO-PT144 · the iD was wrong: the node gives the right one
  { orcid: "0000-0002-1111-2222", name: "Ezio Quinto", verification: "corrected", corrected_to: "https://orcid.org/0000-0002-1111-2223", member: true },
];
let mode = "ok", people = PEOPLE, unread = false;
const seen = [];
const server = createServer((req, res) => {
  seen.push({ url: req.url, auth: req.headers.authorization ?? null });
  const json = (c, o) => { res.writeHead(c, { "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
  if (mode !== "ok") return json(Number(mode), { detail: "no" });
  json(200, { room: "scavo", people, ...(unread ? { stamps_unread: true, operations_unread: "the register" } : {}) });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;
const turn = () => new Promise((r) => setTimeout(r, 40));
const make = (url = base) => {
  const s = { drawn: 0, said: 0, now: 0, queue: [] };
  const rp = new P.RoomPeople({
    ask: async (room) => { const r = await fetch(`${url}/v1/rooms/${room}/people`, { headers: { Authorization: "Bearer tok" } }); if (!r.ok) throw new Error(String(r.status)); return r.json(); },
    changed: () => { s.drawn++; }, stampsUnread: () => { s.said++; }, operationsUnread: () => { s.ops = (s.ops ?? 0) + 1; }, now: () => s.now, later: (fn, ms) => { s.queue.push([fn, ms]); } });
  const go = async () => { const q = s.queue.splice(0); for (const [fn, ms] of q) { s.now += ms; fn(); } await turn(); return q.map((x) => x[1]); };
  return { rp, s, go };
};
try {
  {
    const { rp, s, go } = make();
    rp.enter("scavo"); rp.enter("scavo"); await turn();
    eq(seen.length, 1, "one reading at the entrance, the same room again asks nothing");
    ok(seen[0].auth === "Bearer tok" && !/tok/.test(seen[0].url), "the token is in the header, never in the URL");
    eq([ANNA, BRUNO, CARLA].map((x) => rp.name(x)), ["Anna Prima", "Bruno Secondo", "Carla Terza"], "the names");
    eq(rp.name(`https://orcid.org/${ANNA}`), "Anna Prima", "an iD written as a URI is the same person");
    eq([rp.name(DARIO), rp.of(DARIO)?.verification], [null, "unknown"], "no name in the answer: null, so the page writes the iD");
    eq([rp.of(BRUNO).verification, rp.of(CARLA).member], ["unverified", false], "unverified and no longer a member are kept as said");
    eq([rp.of("0000-0002-1111-2222").verification, rp.of("0000-0002-1111-2222").corrected_to], ["corrected", "0000-0002-1111-2223"], "PT144 · corrected, with the right iD the node gives");
    eq(rp.of(ANNA).corrected_to, undefined, "…and none where the node gives none");
    eq([s.drawn, s.said], [1, 0], "drawn again once; nothing in the Log");
    rp.unknown(ANNA); rp.unknown(DARIO); rp.unknown("not an iD"); eq(s.queue.length, 0, "a known person, one without a name, a word: no reading");
    people = [...PEOPLE, { orcid: NEW, name: "Nuova Voce", verification: "orcid", member: true }];
    for (let i = 0; i < 20; i++) rp.unknown(NEW);
    eq(await go(), [P.PEOPLE_GAP_MS], "an unknown author: ONE more reading, not before the gap");
    eq([rp.name(NEW), seen.length], ["Nuova Voce", 2], "…and now it has a name");
    rp.unknown("0000-0002-0000-0001"); await go(); rp.unknown("0000-0002-0000-0001");
    eq([s.queue.length, seen.length], [0, 3], "an author the node does not know either is asked once");
    for (let i = 2; i < 12; i++) { rp.unknown(`0000-0002-0000-000${i % 10}`); rp.unknown(`0000-0003-0000-00${10 + i}`); await go(); }
    eq(seen.length, 1 + P.PEOPLE_MORE, "never more than the limit in one stay");
    rp.leave(); eq([rp.name(ANNA), rp.state().room], [null, null], "out of the room: its people are forgotten");
  }
  {
    seen.length = 0; people = PEOPLE; unread = true;
    const { rp, s, go } = make();
    rp.enter("scavo"); await turn(); rp.unknown(NEW); await go();
    eq([s.said, seen.length], [1, 2], "stamps_unread: said once, not at each reading");
    eq(s.ops, 1, "PT144 · operations_unread: said once too");
    unread = false;
  }
  for (const m of ["404", "403", "401"]) {
    seen.length = 0; mode = m;
    const { rp, s, go } = make();
    rp.enter("scavo"); await turn(); for (let i = 0; i < 9; i++) { rp.unknown(NEW); await go(); }
    eq([seen.length, s.drawn, s.said, rp.name(ANNA), rp.state().silent], [1, 0, 0, null, true], `${m}: silence, one request in all, the iD stays`);
  }
  mode = "ok";
  {
    const { rp, s, go } = make("http://127.0.0.1:9");
    rp.enter("scavo"); await turn(); rp.unknown(NEW); await go();
    eq([s.drawn, s.said, rp.state().silent], [0, 0, true], "no network: silence too");
    // left while the node was answering: the answer of the room left is dropped
    const b = make(); b.rp.enter("scavo"); b.rp.leave(); await turn();
    eq([b.s.drawn, b.rp.name(ANNA)], [0, null], "an answer arriving after the exit is dropped");
  }
} finally { server.close(); }

// ── p.7a · the centre of a turned and scaled block ──
{
  const near = (a, b, what) => { checks++; assert.ok(a.every((v, i) => Math.abs(v - b[i]) < 1e-9), `${what} — ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`); };
  const xf = (o = {}) => ({ position: [6, 0, 0], scale: [1, 1, 1], up_axis: "Z", ...o, rotation: (o.rotation ?? [0, 0, 0]).map((d) => d * Math.PI / 180) });
  const c = [1, -0.5, 0.25];
  near(T.centreAt(xf(), c), [7, -0.5, 0.25], "moved only");
  near(T.centreAt(xf({ rotation: [0, 0, 90] }), c), [6.5, 1, 0.25], "turned 90° about Z");
  near(T.centreAt(xf({ rotation: [0, 0, 90], scale: [2, 2, 2] }), c), [7, 2, 0.5], "turned and twice as large");
  for (const o of [{}, { rotation: [0, 0, 90], scale: [2, 2, 2] }, { rotation: [30, -20, 145], scale: [0.5, 2, 1.5] }, { up_axis: "Y", rotation: [10, 40, 0] }]) {
    const w = T.withCentreAt(xf(o), c, [9, -3, 1.5]);
    near(T.centreAt(w, c), [9, -3, 1.5], `«⌖» puts the centre on the cursor (${JSON.stringify(o)})`);
    eq([w.rotation, w.scale], [xf(o).rotation, xf(o).scale], "…rotation and scale as they were");
  }
  eq([T.fixed(-0.0001, 3), T.fixed(-0, 2), T.fixed(-0.0006, 3), T.fixed(1.5, 2)], ["0.000", "0.00", "-0.001", "1.50"], "never «-0.000»");
}
console.log(`check-room-people: ${checks} checks passed`);
