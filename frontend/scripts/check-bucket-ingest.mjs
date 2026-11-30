// MICRO-BK5 · the ingestion of the bucket, PURE: `bucket-ingest.ts` through
// esbuild, against a fake node that keeps its offsets and can be cut.
//
//   node scripts/check-bucket-ingest.mjs
//
//   A · the inventory: one row per digest (dedup), the family's versions, the
//       priority (masters not elsewhere first, versions last), what is not
//       readable here, the node's word from a HEAD, what each row needs;
//   B · the gate: own / bound / unstamped; the record pre-filled from the
//       em.json (licence normalised, an author with a well-formed iD);
//   C · the plan: local node, durations, advice;
//   D · the queue: a small file through the door, a big one in pieces; a cut
//       network retried with a growing wait; the app «closed» mid-file and
//       reopened from the Storage, resuming at the node's offset with no byte
//       sent twice; a refusal never retried; five failures stop and say; a
//       file present without a stamp gets its record alone and no bytes;
//   E · the resource's data once store-backed (the room importer's shape).
//
// Plus STRUCTURAL reads of main.ts and i18n.ts (comments blanked).
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const SRC = new URL("../src/", import.meta.url).pathname;
async function load(entry) {
  const bundle = await esbuild.build({
    entryPoints: [`${SRC}${entry}`], bundle: true, format: "esm", write: false, loader: { ".svg": "text" },
  });
  return await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
}
const K = await load("bucket-ingest.ts");
const modText = await readFile(`${SRC}bucket-ingest.ts`, "utf8");

let n = 0;
const fails = [];
async function test(what, fn) {
  try { await fn(); n += 1; console.log(`PASS ${what}`); }
  catch (e) { fails.push(what); console.log(`FAIL ${what}\n   ${e.stack?.split("\n").slice(0, 3).join("\n   ")}`); }
}
const sha = (c) => `sha256:${c.repeat(64)}`;

// ── A ─────────────────────────────────────────────────────────────────────
const file = (o) => ({ id: o.id, name: o.name ?? o.id, state: o.state ?? "found", path: o.path ?? `/d/${o.id}`,
  kind: o.kind ?? "file", assetId: o.assetId ?? "", asset: "", level: o.level ?? "", use: [],
  mediaType: o.mediaType ?? "application/octet-stream", graphSize: null, graphDigest: o.graphDigest ?? "",
  elsewhere: !!o.elsewhere });
const files = [
  file({ id: "M1", kind: "master", assetId: "A1", level: "lod0" }),
  file({ id: "V1", kind: "version", assetId: "A1", level: "lod1" }),
  file({ id: "V2", kind: "version", assetId: "A1", level: "lod2" }),
  file({ id: "P1", kind: "link", graphDigest: sha("9") }),
  file({ id: "P2", kind: "link" }),                       // same bytes as P1
  file({ id: "X1", state: "missing" }),
  file({ id: "C1", state: "in_cloud" }),
  file({ id: "W1", kind: "master", elsewhere: true }),
];
const measured = new Map([
  ["M1", { sha256: sha("a"), size: 900 }], ["V1", { sha256: sha("b"), size: 300 }],
  ["V2", { sha256: sha("c"), size: 100 }], ["P1", { sha256: sha("d"), size: 50 }],
  ["P2", { sha256: "D".repeat(64), size: 50 }], ["W1", { sha256: sha("e"), size: 70 }],
]);

await test("A · one row per digest: P1 and P2 are the same bytes, cited twice", () => {
  const { items, notHere } = K.inventoryOf(files, measured);
  assert.equal(items.length, 5);
  const p = items.find((i) => i.sha256 === sha("d"));
  assert.deepEqual([p.id, ...p.alsoCitedBy], ["P1", "P2"]);
  assert.deepEqual(notHere.map((f) => f.id).sort(), ["C1", "X1"]);
});
await test("A · the family: the master knows its versions; the em.json's stale digest is said", () => {
  const { items } = K.inventoryOf(files, measured);
  const m = items.find((i) => i.id === "M1");
  assert.equal(m.family, 3);
  assert.deepEqual(m.levels, ["lod0", "lod1", "lod2"]);
  assert.equal(items.find((i) => i.id === "P1").changed, true, "the em.json said sha(9), the disk sha(d)");
  assert.equal(m.changed, false);
});
await test("A · priority: master not elsewhere, then unique data, then versions (and a master already elsewhere)", () => {
  const { items } = K.inventoryOf(files, measured);
  assert.deepEqual(items.map((i) => [i.id, i.priority]),
    [["M1", 0], ["P1", 1], ["V1", 2], ["V2", 2], ["W1", 2]]);
});
await test("A · the node's word from a HEAD: present, elsewhere, absent, unknown", () => {
  const h = (o) => (k) => o[k] ?? null;
  assert.deepEqual(K.nodeWordFromHead(200, "r1", h({ "X-EM-Home-Room": "r1", "X-EM-Author": "0000-0002-1825-0097" })),
    { state: "present", home: "r1", author: "0000-0002-1825-0097" });
  assert.equal(K.nodeWordFromHead(200, "r1", h({ "X-EM-Home-Room": "r2" })).state, "elsewhere");
  assert.equal(K.nodeWordFromHead(404, "r1", h({})).state, "absent");
  assert.equal(K.nodeWordFromHead(401, "r1", h({})).state, "unknown");
  assert.equal(K.nodeWordFromHead(0, "r1", h({})).state, "unknown");
});
await test("A · what each row needs: absent → bytes; present without stamp → record; with → nothing (dedup by digest)", () => {
  const words = new Map([[sha("a"), { state: "present", stampRef: "sha256:" + "f".repeat(64) }],
                         [sha("b"), { state: "present", stampRef: null }],
                         [sha("e"), { state: "elsewhere", home: "r9" }]]);
  const { items } = K.inventoryOf(files, measured, words, new Map([[sha("c"), "own"]]));
  const need = Object.fromEntries(items.map((i) => [i.id, K.needOf(i)]));
  assert.deepEqual(need, { M1: "nothing", P1: "bytes", V1: "record", W1: "record", V2: "bytes" });
  assert.equal(items.find((i) => i.id === "M1").stamp, "bound");
  assert.equal(items.find((i) => i.id === "V2").stamp, "own");
});
await test("A · digests in any spelling; nonsense is no digest", () => {
  assert.equal(K.digestKey("A".repeat(64)), sha("a"));
  assert.equal(K.digestKey(" sha256:" + "B".repeat(64)), sha("b"));
  assert.equal(K.digestKey("sha256:xyz"), "");
  assert.equal(K.digestKey(null), "");
});

// ── B ─────────────────────────────────────────────────────────────────────
await test("B · the gate splits own / bound / unstamped", () => {
  const words = new Map([[sha("a"), { state: "present", stampRef: "sha256:" + "f".repeat(64) }]]);
  const { items } = K.inventoryOf(files, measured, words, new Map([[sha("c"), "own"]]));
  const g = K.gateOf(items);
  assert.deepEqual([g.own.map((i) => i.id), g.bound.map((i) => i.id), g.unstamped.map((i) => i.id).sort()],
    [["V2"], ["M1"], ["P1", "V1", "W1"]]);
});
await test("B · licence ids: CC-BY-NC → CC-BY-NC-4.0, CC0 → CC0-1.0, «LI.» is not a licence", () => {
  assert.equal(K.licenseId("CC-BY-NC"), "CC-BY-NC-4.0");
  assert.equal(K.licenseId("cc by sa 3.0"), "CC-BY-SA-3.0");
  assert.equal(K.licenseId("CC0"), "CC0-1.0");
  assert.equal(K.licenseId("ODbL"), "ODBL-1.0");
  assert.equal(K.licenseId("LI."), "");
  assert.equal(K.licenseId(""), "");
});
await test("B · the record pre-filled from the em.json (Templu Mare's facts): licence, author with an iD, kind ingest, the lot", () => {
  const r = K.prefillRecord({ graphId: "g1", graphName: "Temple", licenses: ["LI.", "CC-BY-NC"],
    authors: [{ name: "Alexandru Diaconescu", orcid: "noorcid" }, { name: "Emanuel Demetrescu", orcid: "0000-0002-5065-7970" }] },
    "room-1", "2026-11-30");
  assert.equal(r.rights.license, "CC-BY-NC-4.0");
  assert.deepEqual(r.who, { author: "Emanuel Demetrescu", authorOrcid: "0000-0002-5065-7970" });
  assert.equal(r.source.kind, "ingest");
  assert.deepEqual(r.target, { room: "room-1", graphId: "g1", lotName: "Temple · bucket · 2026-11-30" });
});
await test("B · with no licence in the em.json nothing is pre-filled (no licence nobody said), unless the own stamps say one", () => {
  assert.equal(K.prefillRecord({ licenses: ["LI."], authors: [] }, "r", "d").rights.license, "");
  assert.equal(K.prefillRecord({ licenses: [], authors: [], stampLicenses: ["CC-BY-4.0"] }, "r", "d").rights.license, "CC-BY-4.0");
  const r = K.prefillRecord({ licenses: [], authors: [{ name: "Anna", orcid: "" }] }, "r", "d");
  assert.deepEqual(r.who, { author: "Anna", authorOrcid: undefined });
});

// ── C ─────────────────────────────────────────────────────────────────────
await test("C · local nodes: localhost, *.localhost, 127/10/192.168/172.16–31, *.local; not a public host", () => {
  for (const u of ["https://em.localhost:8443/em", "http://localhost:8000", "http://127.0.0.1", "http://10.1.2.3",
                   "http://192.168.1.20:9000", "http://172.20.0.5", "http://nas.local"]) assert.ok(K.isLocalNode(u), u);
  for (const u of ["https://node.stratigraph.eu", "http://172.32.0.1", "http://8.8.8.8", "nonsense"]) assert.ok(!K.isLocalNode(u), u);
});
await test("C · durations: «circa 8 ore», «12 minuti», under a minute, unknown", () => {
  assert.deepEqual(K.sayDuration(8 * 3600 + 200), { key: "bk5.time.hours", n: 8 });
  assert.deepEqual(K.sayDuration(12 * 60 + 10), { key: "bk5.time.minutes", n: 12 });
  assert.deepEqual(K.sayDuration(20), { key: "bk5.time.underMinute", n: 0 });
  assert.deepEqual(K.sayDuration(null), { key: "bk5.time.unknown", n: 0 });
  assert.equal(K.bandwidthOf([{ bytes: 1e6, ms: 500 }, { bytes: 3e6, ms: 1500 }]), 2e6);
  assert.equal(K.bandwidthOf([]), null);
});
await test("C · the plan: groups, seconds at the measured speed, advice (night / first then night / all now; local → all now)", () => {
  const big = (id, kind, size, elsewhere = false) => ({ ...file({ id, kind, elsewhere }), sha256: sha(id.toLowerCase()[0]),
    size, changed: false, node: { state: "absent" }, stamp: "none", family: 1, levels: [], alsoCitedBy: [],
    priority: K.priorityOf({ kind, elsewhere }) });
  const items = [big("M", "master", 28.8e9), big("F", "file", 1e9), big("V", "version", 3.6e9)];
  const bps = 1e6;                                     // 1 MB/s
  const p = K.planOf(items, bps, false);
  assert.deepEqual(p.lines.map((l) => [l.group, l.files, l.bytes]), [["masters", 1, 28.8e9], ["unique", 1, 1e9], ["versions", 1, 3.6e9]]);
  assert.equal(K.sayDuration(p.lines[0].seconds).n, 8, "the masters: about 8 hours");
  assert.equal(p.advice, "night");
  assert.equal(K.planOf([big("F", "file", 1e9), big("V", "version", 72e9)], bps, false).advice, "firstThenNight");
  assert.equal(K.planOf([big("V", "version", 720e6)], bps, false).advice, "allNow", "12 minutes: now");
  assert.equal(K.sayDuration(K.planOf([big("V", "version", 720e6)], bps, false).total.seconds).n, 12);
  assert.equal(K.planOf(items, bps, true).advice, "allNow", "a local node: everything now");
  const present = { ...big("R", "file", 5e9), node: { state: "present", stampRef: null } };
  const pr = K.planOf([present], bps, false);
  assert.deepEqual([pr.total.files, pr.total.bytes], [1, 0], "a record alone moves no byte");
});

// ── D · the fake node ─────────────────────────────────────────────────────
function fakeNode({ limit = 1000, piece = 400 } = {}) {
  const store = new Map();          // sha → bytes length
  const sessions = new Map();       // id → {size, sha, offset}
  const log = [];
  let clock = 1_000_000;
  let cut = null;                   // (kind, ctx) → Answer|throw|null
  const contents = new Map();       // path → Uint8Array
  const io = {
    singleLimit: limit, piece,
    async read(path, start = 0, end) {
      const b = contents.get(path);
      log.push(["read", path, start, end ?? b.length]);
      return b.slice(start, end ?? b.length).buffer;
    },
    async door(req, bytes, name) {
      const c = cut?.("door", { name }); if (c) return c;
      log.push(["door", name, bytes.byteLength, req.object.sha256 ?? null]);
      const s = req.__sha; const created = !store.has(s); store.set(s, bytes.byteLength);
      return { status: 200, json: { ref: s, created } };
    },
    async recordAlone(req) {
      const c = cut?.("record", req); if (c) return c;
      log.push(["record", req.object.name, req.object.sha256]);
      if (!store.has(req.object.sha256)) return { status: 404, json: { detail: "this node holds no " + req.object.sha256 } };
      return { status: 200, json: { ref: req.object.sha256, created: false } };
    },
    async openUpload(size, s) {
      const id = `u${sessions.size + 1}`; sessions.set(id, { size, sha: s, offset: 0 });
      log.push(["open", id, size]); return { status: 201, json: { upload_id: id, offset: 0 } };
    },
    async uploadOffset(id) {
      log.push(["status", id]);
      const s = sessions.get(id); return s ? { status: 200, offset: s.offset } : { status: 404, offset: null };
    },
    async patch(id, offset, bytes) {
      const c = cut?.("patch", { id, offset }); if (c instanceof Error) throw c; if (c) return c;
      const s = sessions.get(id);
      if (offset !== s.offset) return { status: 409, json: { offset: s.offset } };
      s.offset += bytes.byteLength; log.push(["patch", id, offset, bytes.byteLength]);
      if (s.offset >= s.size) { store.set(s.sha, s.size); sessions.delete(id); return { status: 200, json: { offset: s.offset, complete: true } }; }
      return { status: 200, json: { offset: s.offset } };
    },
    async stamp(it) { log.push(["stamp", it.name, it.stamp]); return { ref: "sha256:" + "5".repeat(64) }; },
    async cite(it) { log.push(["cite", it.name, it.resources.join(",")]); return true; },
    async sleep(ms) { log.push(["sleep", ms]); clock += ms; },
    now: () => clock,
  };
  return { io, store, sessions, log, contents, setCut: (f) => { cut = f; } };
}
// the door's request carries no digest; the fake node needs to know what it got
function withSha(io, items) {
  const door = io.door;
  io.door = (req, bytes, name, mt) => door({ ...req, __sha: items.find((i) => i.name === name).sha256 }, bytes, name, mt);
}
function memStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
}
const record = K.prefillRecord({ licenses: ["CC-BY-4.0"], authors: [] }, "room-1", "2026-11-30");
function queueOf(rows) {
  const q = { v: 1, node: "https://em.localhost:8443/em", room: "room-1", record, confirmedAt: "now", paused: false, items: [], updatedAt: "" };
  K.enqueue(q, rows);
  return q;
}
const row = (id, size, extra = {}) => ({ ...file({ id, kind: extra.kind ?? "file" }), name: `${id}.bin`, sha256: extra.sha ?? sha(id.toLowerCase()[0]),
  size, changed: false, node: extra.node ?? { state: "absent" }, stamp: extra.stamp ?? "none", family: 1, levels: [],
  alsoCitedBy: extra.also ?? [], priority: extra.priority ?? 1 });

await test("D · a small file through the door (record then bytes, no digest in the record), a big one in pieces then its record ALONE", async () => {
  const f = fakeNode();
  const rows = [row("s", 300, { also: ["S2"] }), row("b", 1000 + 600)];
  f.contents.set("/d/s", new Uint8Array(300)); f.contents.set("/d/b", new Uint8Array(1600));
  const q = queueOf(rows); withSha(f.io, q.items);
  const said = [];
  const out = await K.runQueue(q, f.io, { changed() {}, say: (k, v) => said.push(k) });
  assert.equal(out, "drained");
  const kinds = f.log.filter((l) => l[0] !== "read").map((l) => l.slice(0, 2).join(" "));
  assert.deepEqual(kinds, ["door s.bin", "stamp s.bin", "cite s.bin", "open u1", "patch u1", "patch u1", "patch u1", "patch u1",
                           "record b.bin", "stamp b.bin", "cite b.bin"]);
  assert.equal(f.log.find((l) => l[0] === "door")[3], null, "a door deposit names no digest: the node computes it");
  assert.equal(f.log.find((l) => l[0] === "cite")[2], "s,S2", "both resources citing the bytes cite the object");
  assert.deepEqual(q.items.map((i) => i.status), ["done", "done"]);
  assert.ok(q.items.every((i) => i.cited && i.stampRef));
  assert.deepEqual(said, ["bk5.log.sent", "bk5.log.sent"]);
});
await test("D · a cut network mid-file: retried after 2 s, resumed from the node's offset, no byte twice", async () => {
  const f = fakeNode();
  const rows = [row("b", 2000)];
  f.contents.set("/d/b", new Uint8Array(2000));
  const q = queueOf(rows);
  let cuts = 0;
  f.setCut((kind, ctx) => (kind === "patch" && ctx.offset === 800 && cuts++ === 0 ? new TypeError("Failed to fetch") : null));
  await K.runQueue(q, f.io, { changed() {} });
  assert.equal(q.items[0].status, "done");
  assert.ok(f.log.some((l) => l[0] === "sleep"), "it waited before retrying");
  const sent = f.log.filter((l) => l[0] === "patch").reduce((s, l) => s + l[3], 0);
  assert.equal(sent, 2000, "every byte once");
  assert.deepEqual(f.log.filter((l) => l[0] === "status").length, 1, "after the cut it asked the node where it is");
});
await test("D · the app closed mid-file: the queue from the Storage resumes at the node's offset (sending → waiting)", async () => {
  const f = fakeNode();
  const st = memStorage();
  const rows = [row("b", 2000), row("c", 200)];
  f.contents.set("/d/b", new Uint8Array(2000)); f.contents.set("/d/c", new Uint8Array(200));
  const q = queueOf(rows); withSha(f.io, q.items);
  let pieces = 0;
  const out = await K.runQueue(q, f.io, { changed: (x) => K.saveQueue(st, x), halt: () => f.log.filter((l) => l[0] === "patch").length >= 2 && ++pieces > 0 });
  assert.equal(out, "halted");
  const saved = JSON.parse(st.getItem(K.queueKey(q.node, q.room)));
  assert.equal(saved.items[0].offset, 800);
  assert.equal(saved.items[0].uploadId, "u1");
  // …reopened
  const again = K.loadQueue(st, q.node + "/", q.room);
  assert.ok(again, "found by node (trailing slash or not) and room");
  assert.equal(again.items[0].status, "waiting", "a file cut while sending waits again");
  assert.equal(K.unfinished(again), 2);
  const f2 = { ...f.io };
  await K.runQueue(again, f2, { changed: (x) => K.saveQueue(st, x) });
  assert.deepEqual(again.items.map((i) => i.status), ["done", "done"]);
  const patches = f.log.filter((l) => l[0] === "patch");
  assert.deepEqual(patches.map((l) => l[2]), [0, 400, 800, 1200, 1600], "resumed at 800, nothing sent twice");
  assert.equal(f.log.filter((l) => l[0] === "open").length, 1, "the same session, not a new one");
  assert.equal(K.unfinished(K.loadQueue(st, q.node, q.room)), 0);
});
await test("D · the session gone on the node (404): a new one, from zero, said", async () => {
  const f = fakeNode();
  f.contents.set("/d/b", new Uint8Array(1200));
  const q = queueOf([row("b", 1200)]);
  q.items[0].uploadId = "lost"; q.items[0].offset = 800;
  const said = [];
  await K.runQueue(q, f.io, { changed() {}, say: (k) => said.push(k) });
  assert.equal(q.items[0].status, "done");
  assert.ok(said.includes("bk5.log.sessionGone"));
  assert.deepEqual(f.log.filter((l) => l[0] === "patch").map((l) => l[2]), [0, 400, 800]);
});
await test("D · the node elsewhere in its offset (409): the queue goes on from there, no guessing", async () => {
  const f = fakeNode();
  f.contents.set("/d/b", new Uint8Array(1200));
  const q = queueOf([row("b", 1200)]);
  await f.io.openUpload(1200, sha("b"));
  f.sessions.get("u1").offset = 400;           // the node got a piece the client never heard answered
  q.items[0].uploadId = "u1"; q.items[0].offset = 0;
  f.io.uploadOffset = async () => ({ status: 200, offset: 0 });   // a stale answer
  await K.runQueue(q, f.io, { changed() {} });
  assert.equal(q.items[0].status, "done");
  assert.deepEqual(f.log.filter((l) => l[0] === "patch").map((l) => l[2]), [400, 800]);
});
await test("D · a refusal (422) fails the file with the node's words — never retried, never another way", async () => {
  const f = fakeNode();
  f.contents.set("/d/s", new Uint8Array(10));
  const q = queueOf([row("s", 10)]);
  f.setCut((kind) => (kind === "door" ? { status: 422, json: { detail: "rights.license is missing" } } : null));
  await K.runQueue(q, f.io, { changed() {} });
  assert.equal(q.items[0].status, "failed");
  assert.match(q.items[0].note, /422 rights.license is missing/);
  assert.ok(!f.log.some((l) => l[0] === "sleep" || l[0] === "open"));
});
await test("D · five transient failures (503 / network) stop the file and say why; resumed by the person, it starts again", async () => {
  const f = fakeNode();
  f.contents.set("/d/s", new Uint8Array(10));
  const q = queueOf([row("s", 10)]);
  f.setCut((kind) => (kind === "door" ? { status: 503, json: { detail: "the store is not answering" } } : null));
  const said = [];
  await K.runQueue(q, f.io, { changed() {}, say: (k) => said.push(k) });
  assert.equal(q.items[0].status, "stopped");
  assert.equal(q.items[0].attempts, K.MAX_ATTEMPTS);
  assert.match(q.items[0].note, /503/);
  assert.deepEqual(f.log.filter((l) => l[0] === "sleep").reduce((s, l) => s + l[1], 0) >= 2000 + 4000 + 8000 + 16000, true,
    "waits 2, 4, 8, 16 s");
  assert.deepEqual(said.filter((k) => k === "bk5.log.retry").length, 4);
  assert.ok(said.includes("bk5.log.stopped"));
  assert.deepEqual([1, 2, 3, 4, 5, 9].map(K.backoffMs), [2000, 4000, 8000, 16000, 32000, 60000]);
  K.setPaused(q.items[0], false);
  f.setCut(null); withSha(f.io, q.items);
  await K.runQueue(q, f.io, { changed() {} });
  assert.equal(q.items[0].status, "done");
});
await test("D · pause: a paused file is skipped, a paused queue halts between pieces and keeps its offset", async () => {
  const f = fakeNode();
  f.contents.set("/d/b", new Uint8Array(1600)); f.contents.set("/d/c", new Uint8Array(100));
  const q = queueOf([row("b", 1600), row("c", 100)]); withSha(f.io, q.items);
  K.setPaused(q.items[1], true);
  const out = await K.runQueue(q, f.io, { changed() {}, sent: () => { q.paused = true; } });
  assert.equal(out, "halted");
  assert.equal(q.items[0].status, "waiting");
  assert.equal(q.items[0].offset, 400);
  assert.equal(q.items[1].status, "paused");
  q.paused = false;
  assert.equal(await K.runQueue(q, f.io, { changed() {} }), "drained");
  assert.deepEqual(q.items.map((i) => i.status), ["done", "paused"]);
  assert.deepEqual(K.tallyOf(q), { waiting: 0, paused: 1, done: 1, same: 0, failed: 0, stopped: 0, bytesLeft: 100 });
});
await test("D · present without a stamp: the record alone and the stamp — no byte read; present with a stamp: not queued", async () => {
  const f = fakeNode();
  f.store.set(sha("r"), 5000);
  const q = queueOf([row("r", 5000, { node: { state: "present", stampRef: null } }),
                     row("k", 5000, { node: { state: "present", stampRef: "sha256:" + "1".repeat(64) }, stamp: "bound" })]);
  assert.equal(q.items.length, 1, "the stamped one is reused as it is");
  await K.runQueue(q, f.io, { changed() {} });
  assert.deepEqual(f.log.map((l) => l[0]), ["record", "stamp", "cite"]);
  assert.equal(q.items[0].status, "same");
});
await test("D · an own stamp travels as the file's (stamp «own»), others get an ingestion stamp", () => {
  const q = queueOf([row("o", 10, { stamp: "own" }), row("i", 10)]);
  assert.deepEqual(q.items.map((i) => i.stamp), ["own", "ingest"]);
  assert.equal(K.enqueue(q, [row("o", 10, { stamp: "own" })]), 0, "the same digest is not queued twice");
});
await test("D · a record names the object; the door's does not carry the digest, the record alone does", () => {
  const it = { name: "a.glb", mediaType: "model/gltf-binary", size: 10, sha256: sha("a") };
  const door = K.requestFor(record, it, false);
  const alone = K.requestFor(record, it, true);
  assert.equal(door.profile, "em-bucket-dtc/1");
  assert.equal(door.object.sha256, undefined);
  assert.equal(alone.object.sha256, sha("a"));
  assert.equal(alone.rights.license, "CC-BY-4.0");
  assert.equal(alone.target.lot_name, "em.json · bucket · 2026-11-30");
});

// ── E ─────────────────────────────────────────────────────────────────────
await test("E · store-backed: url = the store (room + digest), checksum, resident, the old path a second address", () => {
  const url = K.objectUrlOf("https://n/em/", "room 1", "A".repeat(64));
  assert.equal(url, `https://n/em/v1/rooms/room%201/asset/${sha("a")}`);
  const d = K.storeBackedData({ url: "../RM/x.glb", description: "x" }, "resource", url, sha("a"));
  assert.deepEqual(d, { url, description: "x", checksum: sha("a"), residency: "resident",
    addresses: [{ locator: url, residency: "resident" }, { locator: "../RM/x.glb" }] });
  const again = K.storeBackedData(d, "resource", url, sha("a"));
  assert.deepEqual(again, d, "idempotent");
  const rf = K.storeBackedData({ url: "DosCo/a.pdf" }, "resource_file", url, sha("a"));
  assert.deepEqual(rf, { url, checksum: sha("a"), residency: "resident", path: "DosCo/a.pdf" });
});

// ── structural ────────────────────────────────────────────────────────────
const blank = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
const main = blank(await readFile(`${SRC}main.ts`, "utf8"));
const i18n = await readFile(`${SRC}i18n.ts`, "utf8");
await test("S · main.ts runs the queue through the module and writes the em.json through storeBackedData", () => {
  assert.match(main, /from "\.\/bucket-ingest"/);
  assert.match(main, /runQueue\(/);
  assert.match(main, /storeBackedData\(/);
  assert.match(main, /saveQueue\(localStorage/);
  assert.match(main, /loadQueue\(localStorage/);
  assert.match(main, /\/uploads/, "the resumable door");
  assert.match(main, /"Upload-Offset"/);
});
await test("S · nothing is queued before the record is confirmed (the gate)", () => {
  const fn = main.slice(main.indexOf("function bk5Enqueue"), main.indexOf("function bk5Enqueue") + 1500);
  assert.ok(fn.length > 100, "bk5Enqueue exists");
  assert.match(fn, /confirmed/);
  assert.match(fn, /dtcProblem\(/);
});
await test("S · every bk5.* key used exists in EN and IT", () => {
  const used = new Set([...main.matchAll(/["'`](bk5\.[a-zA-Z0-9_.]+)["'`]/g)].map((m) => m[1]));
  const mod = [...blank(modText).matchAll(/["'`](bk5\.[a-zA-Z0-9_.]+)["'`]/g)].map((m) => m[1]);
  for (const k of mod) used.add(k);
  const en = i18n.slice(i18n.indexOf("const EN"), i18n.indexOf("const IT"));
  const it = i18n.slice(i18n.indexOf("const IT"));
  const missing = [...used].filter((k) => !en.includes(`"${k}"`) || !it.includes(`"${k}"`));
  assert.deepEqual(missing, []);
  assert.ok(used.size > 30, `${used.size} keys`);
});

console.log(`\n${n} passed, ${fails.length} failed`);
if (fails.length) { console.log(fails.map((f) => `  - ${f}`).join("\n")); process.exit(1); }
