// MICRO-LF3 · the bridge's half of «Dove sono i file» (tools/em_places.py), on a
// study made in a temporary folder — never a real one:
//   · /places/where: declared, then size; a file only here, one in the cloud
//     folder, one on an external disk is not available here so the volumes are
//     those of this computer; the relink proposals after a file is moved
//     (found by its fingerprint, «Rivedi e ricollega»);
//   · /places/pin-file: beside the study (links untouched), elsewhere (links
//     rebased — the files resolve from the new folder), the list of files with
//     their fingerprints beside it;
//   · /places/export: a NEW folder in the standard tree that opens whole (every
//     locator of its em.json resolves in it, the bytes the same).
//
//   node scripts/check-where-files-bridge.mjs
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, writeFileSync, readdirSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const TOOLS = new URL("../../tools/", import.meta.url).pathname;
const S3D = process.env.S3DGRAPHY_DIR ?? new URL("../../../s3Dgraphy/", import.meta.url).pathname;
const DTC = new URL("../../../dtcstamp/", import.meta.url).pathname;
const PY = process.env.PYTHON ?? `${S3D}.venv/bin/python`;
if (!existsSync(PY)) { console.log("where-files bridge: no s3Dgraphy checkout with its venv — SKIPPED"); process.exit(0); }

let checks = 0;
const fails = [];
const ok = (cond, what) => { checks++; if (!cond) fails.push(what); else console.log(`  ✓ ${what}`); };
const freePort = () => new Promise((res) => { const s = createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); });
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");

const dir = realpathSync(mkdtempSync(`${tmpdir()}/where-files-`));
const proj = `${dir}/Scavo`;
for (const d of ["EM/DosCo", "EM/proxies", "RB", "SB", "RM", "GIS"]) mkdirSync(`${proj}/${d}`, { recursive: true });
const put = (rel, text) => { const p = `${proj}/${rel}`; mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); return p; };
const files = {
  doc: put("EM/DosCo/D.01.pdf", "%PDF a document"),
  model: put("RB/US01.glb", "glTF the model"),
  proxy: put("EM/proxies/US01.glb", "glTF the proxy"),
  photo: put("EM/DosCo/foto/F1.jpg", "JPEG a photo"),
  blend: put("RB/scena.blend", "BLENDER a scene"),
};
const outside = `${dir}/Desktop/x.jpg`;
mkdirSync(dirname(outside), { recursive: true });
writeFileSync(outside, "JPEG outside the project");
const res = (id, name, url, file) => ({ id, name, node_type: "resource",
  data: { url, checksum: file ? `sha256:${sha(file)}` : undefined, size_bytes: file ? readFileSync(file).length : undefined } });
const doc = { header: { format: "em.json", version: "1.0", title: "Scavo" }, graph: { graph_id: "g", name: "Scavo", nodes: [
  { id: "US01", name: "US01", node_type: "US", data: {} },
  { id: "D01", name: "D.01", node_type: "document", data: {} },
  res("r-doc", "D.01.pdf", "DosCo/D.01.pdf", files.doc),
  res("r-model", "US01.glb", "../RB/US01.glb", files.model),
  res("r-proxy", "US01 proxy", "proxies/US01.glb", files.proxy),
  res("r-photo", "F1.jpg", "DosCo/foto/F1.jpg", files.photo),
  res("r-out", "x.jpg", outside, outside),
  res("r-web", "web", "https://example.org/x.jpg", null),
  { id: "r-blend", name: "M1", node_type: "resource", data: { url: "blend://../RB/scena.blend#Mesh/M1", packaging: "datablock" } },
], edges: [{ id: "e1", source: "D01", target: "r-doc", edge_type: "has_linked_resource" }] } };
const emJson = `${proj}/EM/Scavo.em.json`;
writeFileSync(emJson, JSON.stringify(doc));

const port = await freePort();
const env = { ...process.env, PYTHONPATH: `${S3D}src:${DTC}`, EM_BRIDGE_STATE_DIR: `${dir}/.state`, PATH: "/usr/bin:/bin" };
const bridge = spawn(PY, [`${TOOLS}em_bridge.py`, "--port", String(port), "--fs-root", dir], { env, stdio: ["ignore", "ignore", "inherit"] });
const B = `http://127.0.0.1:${port}`;
const post = async (route, body) => {
  const r = await fetch(`${B}${route}`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "http://localhost:5173" }, body: JSON.stringify(body) });
  return { status: r.status, j: await r.json().catch(() => ({})) };
};
try {
  for (let i = 0; i < 160; i++) { try { await fetch(`${B}/health`); break; } catch { await new Promise((r) => setTimeout(r, 250)); } }
  const health = await (await fetch(`${B}/health`)).json();
  ok(health.bridge_level >= 119, `the bridge is at level 119 or more (${health.bridge_level})`);

  // · where, declared then size
  const d0 = await post("/places/where", { doc, em_json: emJson, check: "declared" });
  ok(d0.status === 200 && d0.j.check === "declared" && d0.j.files.length >= 5, `declared: the window can open at once (${d0.j.files?.length} files)`);
  const w = await post("/places/where", { doc, em_json: emJson, check: "size", relink: true });
  ok(w.status === 200 && w.j.check === "size", "size: the places checked");
  const byRes = (id) => w.j.files.find((f) => f.resources.includes(id));
  ok(byRes("r-doc").count === 1 && byRes("r-doc").off_computer === 0 && !byRes("r-doc").safe, "a file in the project folder only: one place, on this computer, not safe");
  ok(byRes("r-web").count === 0 && byRes("r-web").references === 1, "a web address is a reference, not a place");
  ok(w.j.places.work === "folder" && w.j.places.places.some((p) => p.id === "folder" && p.role === "work"), "the folder is the work place (deduced, and said so)");
  ok(w.j.relink.summary.found_here >= 4, `relink: every path found from EM/ (${w.j.relink.summary.sentence})`);
  ok(w.j.node === "none", "no room: the node is not asked");

  // · a file moved, and found by its fingerprint
  mkdirSync(`${proj}/EM/DosCo/old`, { recursive: true });
  renameSync(files.photo, `${proj}/EM/DosCo/old/F1.jpg`);
  const m = await post("/places/where", { doc, em_json: emJson, check: "size", relink: true });
  const p = (m.j.relink?.proposals ?? []).find((x) => x.id === "r-photo");
  ok(p && ["moved", "renamed", "rebase"].includes(p.kind) && p.sure && /old\/F1\.jpg$/.test(p.to_locator ?? ""),
     `a moved file is proposed by its fingerprint: ${p?.kind} → ${p?.to_locator}`);
  const missingNow = m.j.files.find((f) => f.resources.includes("r-photo"));
  ok(missingNow.count === 0, "until relinked, the moved file is in no place");
  // the page writes the url (relinkReview) — here the same, then asked again
  const relinked = JSON.parse(JSON.stringify(doc));
  relinked.graph.nodes.find((n) => n.id === "r-photo").data.url = p?.to_locator;
  const m2 = await post("/places/where", { doc: relinked, em_json: emJson, check: "size" });
  ok(m2.j.files.find((f) => f.resources.includes("r-photo")).count === 1, "relinked: the file is in its place again");

  // · a fixed version beside the study: links untouched
  const pin = await post("/places/pin-file", { doc: relinked, em_json: emJson, name: "prima consegna", note: "per la tesi" });
  ok(pin.status === 200 && dirname(pin.j.em_json) === `${proj}/EM` && /\.fixed-\d{4}-\d\d-\d\d-prima consegna\.em\.json$/.test(pin.j.em_json),
     `fixed beside the study: ${pin.j.em_json?.split("/").pop()}`);
  ok(pin.j.rebased === 0, "beside: no link to write again");
  const man = JSON.parse(readFileSync(pin.j.manifest, "utf8"));
  ok(man.format === "em-fixed-version/1" && man.files.length >= 4 && man.files.every((f) => /^sha256:[0-9a-f]{64}$/.test(f.sha256)),
     `the list of its files with their fingerprints (${man.files.length})`);
  ok(existsSync(pin.j.sha256sums), "and the sha256sum form beside it");
  ok(man.study.name === "prima consegna" && man.study.note === "per la tesi", "the name and the note travel with it");

  // · elsewhere (old_versions/): every relative link rebased, and it resolves
  mkdirSync(`${proj}/EM/old_versions`, { recursive: true });
  const pin2 = await post("/places/pin-file", { doc: relinked, em_json: emJson, dest_dir: `${proj}/EM/old_versions`, name: "v1" });
  ok(pin2.status === 200 && pin2.j.rebased >= 4, `elsewhere: ${pin2.j.rebased} links written again from the new folder`);
  const pdoc = JSON.parse(readFileSync(pin2.j.em_json, "utf8"));
  ok(pdoc.graph.nodes.find((n) => n.id === "r-blend").data.url === "blend://../../RB/scena.blend#Mesh/M1", "a blend:// locator is rebased too, its datablock kept");
  const urls = pdoc.graph.nodes.filter((n) => n.node_type === "resource" && n.data.url && !/^(https?|blend):/.test(n.data.url) && !n.data.url.startsWith("/"));
  ok(urls.every((n) => existsSync(resolve(dirname(pin2.j.em_json), n.data.url))), "every relative link of the version in old_versions/ resolves from there (they all broke before)");
  const w2 = await post("/places/where", { doc: pdoc, em_json: pin2.j.em_json, check: "size", relink: true });
  ok((w2.j.relink.summary.missing ?? 0) === 0, `the version in old_versions/ finds its files (${w2.j.relink.summary.sentence})`);

  // · export to a new folder: the standard tree, whole
  mkdirSync(`${dir}/out`, { recursive: true });
  const ex = await post("/places/export", { doc: relinked, em_json: emJson, dest_dir: `${dir}/out`, name: "Scavo" });
  ok(ex.status === 200 && ex.j.root === `${dir}/out/Scavo` && ex.j.failed === 0, `exported into a new folder: ${ex.j.root} (${ex.j.files} files)`);
  ok(["EM", "RB", "SB", "RM", "GIS"].every((d) => existsSync(join(ex.j.root, d))), "in the standard tree");
  const xdoc = JSON.parse(readFileSync(ex.j.em_json, "utf8"));
  ok(xdoc.graph.nodes.find((n) => n.id === "r-blend").data.url === "blend://../RB/scena.blend#Mesh/M1", "exported: the blend:// locator keeps its form and datablock");
  const xr = xdoc.graph.nodes.filter((n) => n.node_type === "resource" && n.id !== "r-web" && n.id !== "r-blend");
  ok(xr.every((n) => !n.data.url.startsWith("/") && existsSync(resolve(dirname(ex.j.em_json), n.data.url))),
     "every file of the exported study is inside it, its link relative (the one from the Desktop too)");
  ok(xr.every((n) => !n.data.checksum || `sha256:${sha(resolve(dirname(ex.j.em_json), n.data.url))}` === n.data.checksum), "the same bytes");
  const reopen = await post("/places/where", { doc: xdoc, em_json: ex.j.em_json, check: "bytes", relink: true });
  ok(reopen.j.relink.summary.missing === 0 && reopen.j.files.filter((f) => !f.references).every((f) => f.count >= 1),
     "the exported folder opens whole: every file in its place, checked byte for byte");
  const again = await post("/places/export", { doc: relinked, em_json: emJson, dest_dir: `${dir}/out`, name: "Scavo" });
  ok(again.j.root === `${dir}/out/Scavo-2`, "an export never writes into a folder that holds something");
  ok(readdirSync(`${proj}/EM/DosCo/old`).includes("F1.jpg") && existsSync(files.doc), "the study's own files are where they were: copies, never moves");

  // · a fixed version as a package (Zenodo form, no deposit)
  const zen = await post("/places/export", { doc: relinked, em_json: emJson, dest_dir: `${dir}/out`, name: "Scavo", fixed: true, zenodo: true });
  ok(zen.status === 200 && existsSync(zen.j.manifest) && existsSync(zen.j.zenodo), "a fixed version with its files and the deposit form: nothing deposited");

  // · a room (a fake node on the loopback): the node asked ONCE, the room's
  //   place, a file only in the room, the export from the room opens whole
  const NPORT = await freePort();
  const N = `http://127.0.0.1:${NPORT}`;
  mkdirSync(`${dir}/store`, { recursive: true });
  for (const k of ["doc", "model", "proxy"]) writeFileSync(`${dir}/store/${k}`, readFileSync(files[k]));
  const roomDoc = JSON.parse(JSON.stringify(relinked));
  const inRoom = { "r-doc": files.doc, "r-model": files.model };
  for (const n of roomDoc.graph.nodes) {
    if (inRoom[n.id]) n.data.url = `${N}/v1/rooms/r1/asset/sha256:${sha(inRoom[n.id])}`;
    if (n.id === "r-proxy") n.data.addresses = [{ locator: `${N}/v1/rooms/r1/asset/sha256:${sha(files.proxy)}` }, { locator: n.data.url }];
  }
  roomDoc.graph.nodes = roomDoc.graph.nodes.filter((n) => !["r-out", "r-blend"].includes(n.id));
  writeFileSync(`${dir}/room-doc.json`, JSON.stringify(roomDoc));
  const node = spawn(PY, [new URL("./fake-node-lf3.py", import.meta.url).pathname, String(NPORT), `${dir}/room-doc.json`, `${dir}/store`], { stdio: "ignore" });
  try {
    for (let i = 0; i < 80; i++) { try { await fetch(`${N}/v1/rooms/r1/document`); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
    const room = { base: N, room_id: "r1", token: null };
    const wr = await post("/places/where", { doc: roomDoc, em_json: emJson, check: "size", room });
    ok(wr.status === 200 && wr.j.node === "held", `the node asked once for the whole list («which of these do you have?»: ${wr.j.node})`);
    const rid = `room:${N}|r1`;
    const rf = (id) => wr.j.files.find((f) => f.resources.includes(id));
    ok(rf("r-doc").places.some((p) => p.id === rid && p.how === "bytes" && p.counts), "a file in the room's store: the room is its place, checked by the node");
    ok(rf("r-proxy").count === 2 && rf("r-proxy").safe, "the proxy in the room AND in the folder: two places, one off the computer — safe");
    ok(rf("r-photo").count === 1 && rf("r-photo").off_computer === 0, "the photo only in the folder: only on this computer");
    ok(wr.j.places.places.some((p) => p.id === rid && p.role === "work"), `opened from the room: the room is the work place (${wr.j.places.reason})`);
    const exr = await post("/places/export", { doc: roomDoc, em_json: "", dest_dir: `${dir}/out`, name: "DallaStanza", room });
    ok(exr.status === 200 && exr.j.failed === 0 && exr.j.files >= 3, `exported from the room into a new folder: ${exr.j.root} (${exr.j.files} files)`);
    const rdoc = JSON.parse(readFileSync(exr.j.em_json, "utf8"));
    const rr = await post("/places/where", { doc: rdoc, em_json: exr.j.em_json, check: "bytes", relink: true });
    const rd = rr.j.files.find((f) => f.resources.includes("r-doc"));
    ok(rd.places.some((p) => p.kind === "volume" && p.counts && p.how === "bytes"), "the folder exported from the room opens with its files there, byte for byte");
  } finally { node.kill(); }

  const bad = await post("/places/pin-file", { doc, em_json: `${dir}/nowhere.em.json` });
  ok(bad.status === 400, "a study not on this computer is refused, with the reason");
} finally {
  bridge.kill();
}
if (fails.length) { console.error(`check-where-files-bridge: ${fails.length} of ${checks} FAILED:\n  - ${fails.join("\n  - ")}`); process.exit(1); }
console.log(`check-where-files-bridge: ${checks} checks passed`);
