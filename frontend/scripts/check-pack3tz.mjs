// NIGHT-RISORSA-FILE · parte 4 · executable check of «Impacchetta un tileset in
// .3tz» and of the two forms of one content.
//
//   node scripts/check-pack3tz.mjs
//
//   · the writer is dtcstamp's (`dtcstamp.write_canonical_3tz`, taken from 3D
//     Survey Collection; until 16 Oct 2026 a third copy lived in
//     `tools/archive_3tz.py`), and 3DSC's own gives the same bytes;
//   · dtcstamp's conformance cases 20 and 23 («EVERY WRITER reproduces this case
//     byte for byte»): the tree materialised, packed, the sha256 and the
//     content_digest the case pins — 23 also from the folder written in NFD;
//   · the same through the bridge's route (`BRIDGE`, default :8791), and
//     TempluMare's tileset → `232dfcbc…`, 3DSC's digest;
//   · the graph: the folder and the archive are two forms of one content.
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { part } from "./esito.mjs";
import { ponte, PY as PONTE_PY } from "./ponte.mjs";

const HERE = new URL("../", import.meta.url).pathname;
const TOOLS = new URL("../../tools/", import.meta.url).pathname;
const SRC = `${HERE}src/`;
const CONF = process.env.DTCSTAMP_CONFORMANCE ?? new URL("../../../dtcstamp/conformance/", import.meta.url).pathname;
const DSC = process.env.DSC_ARCHIVE ?? new URL("../../../3D-survey-collection/cesium_exporter/archive_3tz.py", import.meta.url).pathname;
const REPORT_FS = process.env.FS_ROOT ?? new URL("../../.claude/wip/reports/2026-10-22-risorsa-file/fs", import.meta.url).pathname;

let checks = 0;
const fails = [];
const ok = (c, what) => { checks++; if (!c) fails.push(what); };
const eq = (a, b, what) => {
  checks++;
  try { assert.deepStrictEqual(a, b); } catch { fails.push(`${what}\n      got ${JSON.stringify(a)}\n      want ${JSON.stringify(b)}`); }
};
const sha = (b) => "sha256:" + createHash("sha256").update(b).digest("hex");

// ── the writer is dtcstamp's ────────────────────────────────────────────────
const S3D = new URL("../../../s3Dgraphy/", import.meta.url).pathname;
const DTC = new URL("../../../dtcstamp/", import.meta.url).pathname;
const PY = process.env.PYTHON ?? (existsSync(`${S3D}.venv/bin/python`) ? `${S3D}.venv/bin/python` : "python3");
const PYENV = { ...process.env, PYTHONPATH: `${DTC}:${process.env.PYTHONPATH ?? ""}` };
ok(!existsSync(`${TOOLS}archive_3tz.py`), "tools/archive_3tz.py is gone: dtcstamp.write_canonical_3tz is the one writer");

/** a case's tree into a folder; `form` NFC or NFD for the names */
function materialise(c, dir, form = "NFC") {
  rmSync(dir, { recursive: true, force: true });
  for (const [name, f] of Object.entries(c.tree.files)) {
    const path = `${dir}/${name.normalize(form)}`;
    mkdirSync(path.replace(/\/[^/]*$/, ""), { recursive: true });
    writeFileSync(path, f.base64 !== undefined ? Buffer.from(f.base64, "base64") : Buffer.from(f.text, "utf8"));
  }
}
function pack(dir, out, writer = "dtcstamp") {
  const r = execFileSync(PY, ["-c", `
import sys, json, importlib.util
if sys.argv[1] == "dtcstamp":
    import dtcstamp
    r = dtcstamp.write_canonical_3tz(sys.argv[2], sys.argv[3])
    sha = r["sha256"]
else:
    spec = importlib.util.spec_from_file_location("archive_3tz", sys.argv[1])
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    r = m.write_3tz(sys.argv[2], sys.argv[3])
    sha = "sha256:" + r["sha256"]
print(json.dumps({"sha256": sha, "content_digest": r["content_digest"]["digest"], "files": r["content_digest"]["files"]}))`,
    writer, dir, out], { env: PYENV });
  return JSON.parse(r.toString());
}

// ── the conformance cases ───────────────────────────────────────────────────
const TMP = `${tmpdir()}/emstudio-pack3tz-${process.pid}`;
for (const [file, forms] of [["20-tileset-folder-and-3tz.json", ["NFC"]], ["23-tileset-non-ascii-name.json", ["NFC", "NFD"]]]) {
  if (!existsSync(CONF + file)) { part("sibling", `dtcstamp's conformance case ${file}`); continue; }
  const c = JSON.parse(readFileSync(CONF + file, "utf8"));
  for (const form of forms) {
    const dir = `${TMP}/${file.slice(0, 2)}-${form}/tileset`;
    materialise(c, dir, form);
    const got = pack(dir, `${dir}.3tz`);
    eq([got.sha256, got.content_digest, got.files], [c.expect.archive_sha256, c.expect.content_digest, c.expect.files],
      `case ${file.slice(0, 2)} (${form} on disk): dtcstamp's writer gives the case's sha256 and content_digest`);
    if (!existsSync(DSC)) part("sibling", "3D Survey Collection's own writer");
    else eq(pack(dir, `${dir}.dsc.3tz`, DSC).sha256, got.sha256,
      `case ${file.slice(0, 2)} (${form}): …and 3D Survey Collection's own writer the same bytes`);
  }
}

// ── through the bridge ──────────────────────────────────────────────────────
const WORKFS = realpathSync(mkdtempSync(`${tmpdir()}/em-pack3tz-fs-`));
mkdirSync(`${WORKFS}/vuota`, { recursive: true });
const live = existsSync(`${CONF}20-tileset-folder-and-3tz.json`) ? await ponte([WORKFS], { PYTHONPATH: PYENV.PYTHONPATH }) : null;
const BRIDGE = live?.url;
const post = (route, body) => fetch(`${BRIDGE}${route}`, { method: "POST",
  headers: { "content-type": "application/json", origin: "http://localhost:5231" }, body: JSON.stringify(body) })
  .then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));
if (live) {
  const c20 = JSON.parse(readFileSync(CONF + "20-tileset-folder-and-3tz.json", "utf8"));
  const dir = `${WORKFS}/conf20/tileset`;
  materialise(c20, dir);
  rmSync(`${dir}.3tz`, { force: true });
  const a = await post("/fs/pack-3tz", { folder: dir });
  eq([a.status, a.body?.state, a.body?.sha256, a.body?.content_digest?.digest, a.body?.canonical?.canonical],
    [200, "written", c20.expect.archive_sha256, c20.expect.content_digest, true],
    "the bridge's route: case 20 written beside its folder, canonical by dtcstamp");
  const b = await post("/fs/pack-3tz", { folder: dir });
  eq([b.status, b.body?.state], [200, "same"], "…packed again: «already there, the same bytes», nothing rewritten");
  writeFileSync(`${dir}/tileset.json`, "{\"asset\":{\"version\":\"1.0\"},\"changed\":1}");
  const d = await post("/fs/pack-3tz", { folder: dir });
  ok(d.status === 409 && /not overwritten/.test(JSON.stringify(d.body)), "…the folder changed: the old archive is not overwritten (409)");
  const nt = await post("/fs/pack-3tz", { folder: `${WORKFS}/vuota` });
  eq(nt.status, 400, "a folder without tileset.json is not a tileset");
  // TempluMare, into a fresh copy (APFS clone) so the archive is really written
  const tm = `${REPORT_FS}/base/RM/TempluMare_cesium`;
  if (existsSync(tm)) {
    const copy = `${WORKFS}/TempluMare_cesium`;
    rmSync(copy, { recursive: true, force: true }); rmSync(`${copy}.3tz`, { force: true });
    execFileSync("cp", ["-cR", tm, copy]);
    const t0 = Date.now();
    const r = await post("/fs/pack-3tz", { folder: copy });
    const ms = Date.now() - t0;
    eq([r.body?.state, r.body?.sha256, r.body?.content_digest?.digest, r.body?.content_digest?.files, r.body?.canonical?.canonical],
      ["written", "sha256:232dfcbc148f30e52098fef9c83606a3e1638a106fc0678563e909cde1db0c17",
       "sha256:8aa6fbd3e5847e9f8c2e219fb4305d9a3ad52e41135120e79bb8c3d18b67caed", 7302, true],
      `TempluMare_cesium packed through the bridge (dtcstamp): 3DSC's sha256 (232dfcbc…) and content_digest (${ms} ms, ${r.body?.seconds} s in the writer)`);
    console.log(`  TempluMare: ${r.body?.bytes} B, ${r.body?.entries} entries, ${r.body?.seconds} s in the writer, ${ms} ms round trip`);
  } else part("private", "TempluMare_cesium packed through the bridge");
  live.stop();
  rmSync(WORKFS, { recursive: true, force: true });
} else part([!existsSync(PONTE_PY) && "venv", !existsSync(`${CONF}20-tileset-folder-and-3tz.json`) && "sibling"], "the bridge's route, on dtcstamp's case 20");

// ── the graph: two forms of one content ─────────────────────────────────────
{
  const bundle = await esbuild.build({ stdin: { contents: `export * from "./pack3tz"; export * from "./resources";`,
    resolveDir: SRC, loader: "ts" }, bundle: true, format: "esm", write: false });
  const P = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
  const G = { nodes: [], edges: [] };
  const g = P.plainGraph(G);
  // the folder was already in the graph (the _link form EMtools writes)
  P.addResource(g, { resourceId: "ts_link", name: "TempluMare_cesium", packaging: "directory",
    files: [{ path: "RM/TempluMare_cesium/tileset.json" }] });
  const out = { ok: true, path: "RM/TempluMare_cesium.3tz", bytes: 199378562,
    sha256: "sha256:232dfcbc148f30e52098fef9c83606a3e1638a106fc0678563e909cde1db0c17",
    content_digest: { digest: "sha256:8aa6fbd3e5847e9f8c2e219fb4305d9a3ad52e41135120e79bb8c3d18b67caed", files: 7302, computed_by: "producer" } };
  const ids = P.landPack(g, "RM/TempluMare_cesium", out, { folder: "TempluMare_cesium", archive: "TempluMare_cesium.3tz" });
  eq(ids.folderId, "ts_link", "the folder already in the graph is found by its url, not made twice");
  const arch = G.nodes.find((n) => n.id === ids.archiveId);
  eq([arch.data.packaging, arch.data.checksum, arch.data.url], ["archive", out.sha256, out.path], "the archive: packaging archive, its sha256, its path");
  eq(P.formsOf(g, "ts_link").map((n) => n.id), ["ts_link", ids.archiveId], "the two FORMS: recognised by their equal content_digest");
  const f = P.foldForms(G.nodes, G.edges, new Set());
  eq([f.nodes.length, f.forms.get("ts_link")], [1, 2], "the drawing: ONE resource, «2 forme», the folder standing for both");
  eq(P.foldForms(G.nodes, G.edges, new Set(["ts_link"])).nodes.length, 2, "…opened: both forms");
  eq(P.pickRepresentation(g, "ts_link", ["archive"]).picked?.id, ids.archiveId, "a reader that opens archives is handed the .3tz from the folder");
  P.landPack(g, "RM/TempluMare_cesium", out, { folder: "x", archive: "y" });
  eq(G.nodes.length, 2, "packing again changes nothing in the graph");
}

// ── MICRO-ME3 · KTX2 textures while packing ─────────────────────────────────
{
  const bundle = await esbuild.build({ stdin: { contents: `export * from "./pack3tz"; export * from "./resources";`,
    resolveDir: SRC, loader: "ts" }, bundle: true, format: "esm", write: false });
  const P = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
  eq(P.packTexturesOf(null), { ktx2: true, side: 4096 }, "KTX2: on by default, 4096");
  eq(P.packTexturesOf({ ktx2: false, side: 2048 }), { ktx2: false, side: 2048 }, "KTX2: a stored choice read back");
  eq(P.packTexturesOf({ ktx2: "yes", side: 1000 }), { ktx2: true, side: 4096 }, "KTX2: what is not understood is the default");
  eq([P.packedName("/a/Bas/"), P.packedName("/a/Bas", { ktx2: true, side: 2048 }), P.packedName("/a/Bas", { ktx2: false, side: 2048 })],
    ["/a/Bas.3tz", "/a/Bas_ktx2_2048.3tz", "/a/Bas.3tz"], "KTX2: the archive's name says it, the plain one keeps its name");
  eq([P.isPackOf("Bas.3tz", "Bas"), P.isPackOf("bas_KTX2_4096.3tz", "Bas"), P.isPackOf("Bas_ktx2_1024.3tz", "Bas"), P.isPackOf("Basx.3tz", "Bas")],
    [true, true, false, false], "KTX2: the Assets row knows both archives of its folder");
  const G = { nodes: [], edges: [] };
  const g = P.plainGraph(G);
  const out = { ok: true, path: "RB/Bas_ktx2_4096.3tz", bytes: 1, sha256: "sha256:" + "a".repeat(64),
    content_digest: { digest: "sha256:" + "b".repeat(64), files: 3, computed_by: "producer" },
    source_content_digest: { digest: "sha256:" + "c".repeat(64), files: 3, computed_by: "stamper" },
    textures: { format: "ktx2", pictures: 2 } };
  const ids = P.landPack(g, "RB/Bas", out, { folder: "Bas", archive: "Bas_ktx2_4096.3tz" });
  const cdOf = (id) => G.nodes.find((n) => n.id === id).data.content_digest.digest;
  eq([cdOf(ids.folderId).slice(7, 9), cdOf(ids.archiveId).slice(7, 9)], ["cc", "bb"],
    "KTX2: the folder keeps its own content digest, the archive its own");
  eq(P.formsOf(g, ids.folderId).length, 1, "KTX2: the converted archive is NOT a form of the folder (another content)");
  ok(G.edges.some((e) => e.source === ids.archiveId && e.target === ids.folderId), "KTX2: the archive still derives from the folder");
}

rmSync(TMP, { recursive: true, force: true });
if (fails.length) {
  console.error(fails.map((f) => `  ✗ ${f}`).join("\n"));
  console.error(`pack3tz: ${fails.length} of ${checks} checks FAILED`);
  process.exit(1);
}
console.log(`pack3tz: ${checks} checks passed`);
