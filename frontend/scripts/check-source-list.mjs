// MICRO-PT99 (22 Dec 2026) — the list of the sources (source_list.xlsx) as a way in.
// MICRO-PT102 (23 Dec 2026) — original id., Notes, Type as E.D. decided.
//
//   node scripts/check-source-list.mjs
//
// Static part: the command in File ▸ Import, the texts EN + IT, the aux row of
// type source_list on the same road, the drop of an .xlsx, the bridge's route
// and level, no list of columns written in TypeScript (the mapping is
// s3Dgraphy's). Live part (when a bridge is reachable at BRIDGE, e.g.
// http://127.0.0.1:9691 started with --fs-root over SL_DIR): the plan of a
// list written here, the import as a delta with its DTC, the re-import that
// changes nothing.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { part } from "./esito.mjs";
import { ponte } from "./ponte.mjs";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const main = read("frontend/src/main.ts"), menu = read("frontend/src/menu-table.ts"), i18n = read("frontend/src/i18n.ts");
const bridge = read("tools/em_bridge.py");

ok(/cmd\("importSourceList", "slist\.menu", "btn-import-source-list"/.test(menu), "File ▸ Import ▸ Source list… is a command");
ok(/getElementById\("btn-import-source-list"\)\?\.addEventListener\("click", \(\) => \{ void sourceListFromMenu\(\); \}\)/.test(main), "the menu entry opens the picker");
ok(/registerScriptForm\("importSourceList"/.test(main), "a script can run it (em.app.commands.run)");
for (const k of ["slist.menu", "slist.title", "slist.counts", "slist.secDifferent", "slist.takeSheet", "slist.skip.no_id",
  "slist.skip.duplicate", "slist.skip.example", "slist.skip.ambiguous", "slist.excludedCol", "slist.doscoWith", "slist.nothing", "slist.done"]) {
  const c = i18n.split(`"${k}":`).length - 1;
  ok(c === 2, `${k}: EN and IT (${c})`);
}
ok(!/A dedicated source list → Documents mapping is not in the s3Dgraphy registry yet/.test(i18n), "aux.mapNote.source_list no longer says the mapping is missing");
ok(/if \(f\.fileType === "source_list"\) \{ void openSourceListDoor\(\{ path: f\.locator \}\); return null; \}/.test(main), "the aux row of type source_list takes the same road");
ok(/f && store && isSourceListName\(f\.name\)\) \{ void openSourceListDoor\(\{ file: f \}\); return; \}/.test(main), "an .xlsx dropped in the browser on a graph");
ok(/isSourceListName\(items\[0\]\.path\)\) \{\s*await openSourceListDoor\(\{ path: items\[0\]\.path \}\);/.test(main), "an .xlsx dropped on the desktop app");
ok(/applyBridgeDelta\(st, j\.delta\);[\s\S]{0,400}toastUndo\(msg, st\);/.test(main.slice(main.indexOf("async function openSourceListDoor"))), "written as ONE step with its undo");
ok(/typeof n\.description === "string" \? \{ description: n\.description \}/.test(main), "a delta's description is applied (it is not in data)");
const door = main.slice(main.indexOf("async function openSourceListDoor"), main.indexOf("document.getElementById(\"btn-import-source-list\")"));
ok(!/"Property that can validate"|"Description"|"Nome"|"Descrizione"/.test(door), "no column of the sheet is named in TypeScript: the mapping is s3Dgraphy's");
ok(/"\/graph\/door-dosco", "\/graph\/source-list"\)/.test(bridge) && /def _source_list_post\(self, body, graph\)/.test(bridge), "the bridge's route");
ok(/from s3dgraphy\.importer import source_list as SLI/.test(bridge), "the bridge asks s3Dgraphy's importer");
const lv = [Number(/^BRIDGE_LEVEL = (\d+)/m.exec(bridge)?.[1]), Number(/const BRIDGE_LEVEL_WANTED = (\d+)/.exec(main)?.[1]),
  Number(/^LEVEL = (\d+)/m.exec(read("tools/em_py.py"))?.[1])];
ok(lv[0] >= 112 && lv[0] === lv[1] && lv[1] === lv[2], `bridge level ≥ 112, the same in bridge, page, em_py (${lv})`);

// MICRO-PT102 (23 Dec 2026) · the columns decided by E.D.: the new fields have
// their words, a Type without correspondence is listed and never guessed
for (const k of ["slist.field.inventory_number", "slist.field.content_nature", "slist.field.document_type",
  "slist.field.document_subtype", "slist.secUnmapped", "slist.unmappedVal", "slist.unmappedHow"]) {
  const c = i18n.split(`"${k}":`).length - 1;
  ok(c === 2, `${k}: EN and IT (${c})`);
}
ok(/unmapped_terms\?: \{ column: string; value: string; count: number; names: string\[\] \}\[\]/.test(main), "the plan's unmapped values are typed");
ok(/details\(t\("slist\.secUnmapped"/.test(door), "the preview lists the values without a correspondence");
ok(!/"3d_object"|"2d_object"|"engraving"|"Photo"/.test(door), "no correspondence written in TypeScript: the table is the mapping's");

const SL_DIR = process.env.SL_DIR ?? realpathSync(mkdtempSync(join(tmpdir(), "em-slist-")));
const live = await ponte([SL_DIR]);
if (!live) part("venv", "the plan and the import through a live bridge");
else {
  const BRIDGE = live.url;
  const dir = mkdtempSync(join(SL_DIR, "slist-"));
  const xlsx = join(dir, "source_list.xlsx");
  const py = process.env.PY ?? new URL("../../../s3Dgraphy/.venv/bin/python", import.meta.url).pathname;
  execFileSync(py, ["-c", `import openpyxl,sys
wb=openpyxl.Workbook(); ws=wb.active; ws.title="sources"
for r in (["Name","Description","Url","Type"],["D.01","Model",None,"3D"],["D.02","Engraving","Cifarelli 2004",None],[None,"no id",None,None]): ws.append(r)
wb.save(sys.argv[1])`, xlsx]);
  const doc = { header: { format: "em.json", version: "1.0" }, graph: { graph_id: "slc", name: "slc", nodes: [], edges: [] } };
  const post = async (body) => (await fetch(`${BRIDGE}/graph/source-list`, { method: "POST",
    headers: { "Content-Type": "application/json", Origin: "http://localhost:5173" }, body: JSON.stringify(body) })).json();
  const plan = await post({ doc, path: xlsx, plan: true });
  ok(plan.ok && plan.counts.new === 2 && plan.skipped.length === 1 && plan.skipped[0].reason === "no_id", "the plan: 2 new, the row without its id skipped");
  // MICRO-PT102 · Type enters through the mapping's table: 3D → the document's closed fields
  ok(!plan.excluded.some((e) => e.column === "Type"), "the column Type is read through the mapping's table");
  const got = await post({ doc, path: xlsx });
  ok(got.ok && got.delta.nodes_added.filter((x) => x.node_type === "document").length === 2, "the import: two documents in the delta");
  ok(got.delta.nodes_added.some((x) => x.node_type === "dtc_process" && /source_list\.xlsx/.test(x.name)), "its DTC names the file");
  const d01 = got.delta.nodes_added.find((x) => x.node_type === "document" && x.name === "D.01");
  ok(d01?.data?.content_nature === "3d_object" && d01?.data?.document_subtype === "3d_model", "D.01 «3D» → 3d_object · 3d_model");
  const doc2 = { ...doc, graph: { ...doc.graph, nodes: got.delta.nodes_added } };
  const again = await post({ doc: doc2, path: xlsx, plan: true });
  ok(again.ok && again.counts.new === 0 && again.counts.same === 2 && again.counts.different === 0, "imported again: nothing changes");
  // MICRO-PT102 · a graph born with File ▸ New has no header yet: the door reads it
  const fresh = await post({ doc: { graph: { graph_id: "new", name: "untitled graph", nodes: [], edges: [] } }, path: xlsx, plan: true });
  ok(fresh.ok && fresh.counts.new === 2, "a graph just made with File ▸ New (no header yet) is read, not refused");
  live.stop();
}
console.log(`✓ check-source-list: ${n} checks passed`);
