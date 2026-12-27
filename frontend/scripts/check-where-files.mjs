// MICRO-LF3 · executable check of `src/where-files.ts` and `src/project-folder.ts`
// — what «Dove sono i file» makes of s3Dgraphy's answer (the line, the places,
// the groups with one action, the empty groups not drawn), the page's own answer
// on the web (never «missing» for a file on the computer), the linked folder
// (EM/ chosen, paths out of EM/), the doors of before, and the words.
//
//   node scripts/check-where-files.mjs
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = new URL("../src/", import.meta.url).pathname;
const load = async (mod) => {
  const b = await esbuild.build({ stdin: { contents: `export * from "./${mod}";`, resolveDir: SRC, loader: "ts" },
    bundle: true, format: "esm", write: false, logLevel: "silent" });
  return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
};
const W = await load("where-files");
const F = await load("project-folder");

let checks = 0;
const fails = [];
const eq = (a, b, what) => {
  checks++;
  try { assert.deepStrictEqual(a, b); } catch { fails.push(`${what}\n      got ${JSON.stringify(a)}\n      want ${JSON.stringify(b)}`); }
};

// ── a study shaped as s3Dgraphy's file_places answers ─────────────────────────
const vol = (o = {}) => ({ id: "volume:uuid:A", kind: "volume", role: "work", where: "Macintosh HD", how: "size", off_computer: false, counts: true, path: "/p/EM/x", ...o });
const cloud = { id: "cloud:onedrive", kind: "cloud", role: "other", where: "onedrive", how: "size", off_computer: true, counts: true, synced: true };
const room = { id: "room:https://n|r1", kind: "room", role: "other", where: "https://n · r1", how: "bytes", off_computer: true, counts: true };
const usb = { id: "volume:uuid:USB", kind: "volume", role: "other", where: "LACIE", how: "size", off_computer: true, counts: true, path: "/Volumes/LACIE/p/x", mount: "/Volumes/LACIE" };
const file = (key, places, o = {}) => {
  const c = places.filter((p) => p.counts);
  const off = c.filter((p) => p.off_computer).length;
  return { key, sha256: key, size: 1, class: "master", resources: [`r-${key}`], names: [key], count: c.length,
           off_computer: off, safe: c.length >= 2 && off >= 1, remakeable: false, places, references: 0,
           synced_only: c.length >= 2 && off >= 1 && c.filter((p) => p.off_computer).every((p) => p.synced), ...o };
};
const A = {
  summary: {}, checked_at: "2026-12-27T10:00:00Z", check: "size", node: "held", unreachable: [],
  places: { work: "folder", places: [
    { id: "folder", kind: "folder", where: "/p", role: "work", declared: false },
    { id: "cloud:onedrive", kind: "cloud", where: "onedrive", role: "other", synced: true },
    { id: "room:https://n|r1", kind: "room", where: "https://n · r1", role: "other" },
    { id: "web:h", kind: "web", where: "h", role: "reference" },
  ] },
  files: [
    file("a", [vol({ path: "/p/EM/a" }), cloud]),                 // safe, synced only
    file("b", [vol({ path: "/p/EM/b" })]),                        // only this computer
    file("c", [vol({ path: "/p/RB/c" })], { remakeable: true, class: "remakeable" }),  // only here, remakeable
    file("d", [room]),                                            // only in the room
    file("e", []),                                                // nowhere
    file("f", [], { references: 1 }),                             // a reference only
    file("g", [vol({ path: "/p/EM/g", counts: false, note: "a file is here, but not these bytes (changed?)" }), room]), // differs
    file("h", [vol({ path: "/p/EM/h" }), usb]),                   // safe through an external disk
  ],
  relink: { summary: {}, proposals: [
    { kind: "moved", id: "r-e", name: "e", locator: "DosCo/e.pdf", to_locator: "DosCo/old/e.pdf", how: "exact", sure: true },
    { kind: "changed", id: "r-h", name: "h", sha256_was: "sha256:aaa", sha256_now: "sha256:bbb" },
  ] },
};

// 1 · the line
const H = W.headline(A);
eq([H.kept, H.single, H.multi, H.safe, H.missing, H.referenceOnly, H.remakeable, H.syncedOnly],
   [7, 3, 2, 2, 1, 1, 1, 1], "the line counts the kept files: 3 in one place (b, d, g), 2 in two or more, 1 missing, 1 reference only, 1 remakeable apart, 1 safe only through the cloud");
eq(H.green, false, "not green while a file is in one place only");
eq(H.singleIds, ["b", "d", "g"], "«show those files» lists the files in one place only");
const green = { ...A, files: [A.files[0], A.files[7], A.files[5], A.files[2]], relink: undefined };
eq(W.headline(green).green, true, "green when every file we answer for is safe (a reference is not ours, a remakeable version is not counted)");

// 2 · the places
const C = W.placeCards(A);
eq(C.map((c) => [c.id, c.role, c.kind]), [
  ["folder", "work", "folder"], ["room:https://n|r1", "other", "room"], ["volume:uuid:USB", "other", "disk"], ["cloud:onedrive", "other", "cloud"],
], "one card per place, the work place first, then by files held; the reference is not a card; an external disk the files name becomes a card");
eq(C.find((c) => c.id === "folder").files, 3, "the folder holds a, b, h — g's file there has other bytes and does not count; c is remakeable");
eq(C.find((c) => c.id === "cloud:onedrive").synced, true, "OneDrive is «synchronised»");
eq(C.every((c) => c.of === 7), true, "«n of 7»: the kept files");
const down = W.placeCards({ ...A, node: "down" }).find((c) => c.kind === "room");
eq(down.unreachable, true, "a room whose node does not answer is not reachable");
eq(W.placeCards({ ...A, unreachable: ["folder"] }).find((c) => c.id === "folder").unreachable, true, "a folder whose disk is not connected is not reachable");

// 3 · the groups
const G = W.groups(A);
eq(G.map((g) => [g.key, g.n, g.action]), [
  ["local_only", 2, "bring_to_room"], ["room_only", 2, "keep_here"], ["relink", 1, "review_relink"],
  ["differs", 2, "compare"], ["missing", 1, "search"],
], "the five groups in the MICRO's order, each with ONE action");
eq(G[0].notRemakeable, 1, "only this computer: 1 of 2 cannot be made again");
eq(G[1].keys, ["d", "g"], "only in the room: d, and g whose file here has other bytes");
eq(G.find((g) => g.key === "differs").keys, ["g", "h"], "different: a place with other bytes (g), a file changed since its stamp (h)");
eq(W.groups(green).map((g) => g.key), [], "the empty groups are not returned");
eq(W.filesOf(A, ["r-e"]).map((f) => f.key), ["e"], "a group's files, by key or by resource");

// the doors of before
eq(["graph_files", "upload_cited", "find_missing", "collect_outside", "free_local", "x"].map(W.doorGroup),
   ["all", "local_only", "missing", "local_only", "all", "all"], "each old door opens the window on its group");

// ── the page alone (the web, no bridge) ──────────────────────────────────────
const nodes = [
  { id: "r1", node_type: "resource", name: "a.glb", data: { url: "../RB/a.glb", checksum: "sha256:" + "1".repeat(64) } },
  { id: "r2", node_type: "resource", name: "b.pdf", data: { url: "DosCo/b.pdf" } },
  { id: "r3", node_type: "resource", name: "c.glb", data: { url: "https://n/v1/rooms/r1/asset/sha256:" + "3".repeat(64), checksum: "sha256:" + "3".repeat(64),
    addresses: [{ locator: "https://n/v1/rooms/r1/asset/sha256:" + "3".repeat(64) }, { locator: "../RB/c.glb" }] } },
  { id: "r4", node_type: "resource", name: "w", data: { url: "http://osiris.example/x.jpg" } },
  { id: "r5", node_type: "resource", name: "abs", data: { url: "/Users/ed/Desktop/x.jpg" } },
  { id: "u1", node_type: "US", name: "US1", data: {} },
];
const P0 = W.pageAnswer(nodes);
const H0 = W.headline(P0);
eq([H0.missing, H0.unreachable], [0, 3], "with no folder linked, a file on the computer is «not reachable from this page», NEVER missing (r1, r2, r5)");
eq(P0.files.find((f) => f.resources.includes("r3")).places.map((p) => p.kind), ["room", "page_unreachable"], "a room's store address is a place of the room; its disk path here is not reachable");
eq(P0.files.find((f) => f.resources.includes("r4")).references, 1, "a web address is a reference");
eq(W.placeWords(P0.files[0]).map((w) => w.word), ["page_unreachable"], "the row says it in words");

const PD = W.pageAnswer(nodes, { onComputer: true });
eq([W.headline(PD).unreachable, W.headline(PD).single, PD.check], [0, 3, "declared"], "the desktop before its service answers: a local path is this computer's, as declared (the line says «not checked yet»)");

// the linked folder
const files = ["TM/EM/TM.em.json", "TM/EM/DosCo/b.pdf", "TM/RB/a.glb", "TM/RB/c.glb", "TM/SB/s.glb"].map((p) => ({ webkitRelativePath: p, name: p.split("/").pop() }));
const ix = F.indexFiles(files);
eq(ix.name, "TM", "the chosen folder's name");
eq(F.emDirOf(ix.index), "EM", "its EM folder");
eq(F.chosenEM(ix.name, ix.index), false, "the project folder is the right one");
const emOnly = F.indexFiles(["EM/TM.em.json", "EM/DosCo/b.pdf"].map((p) => ({ webkitRelativePath: p, name: p.split("/").pop() })));
eq(F.chosenEM(emOnly.name, emOnly.index), true, "EM/ itself chosen: say so, the project is the folder above");
eq(F.chosenEM("06_EM", emOnly.index), true, "a numbered EM (the Basilica's 06_EM) too");
const bas = F.indexFiles(["B/06_EM/B.em.json", "B/05_RB/x.glb"].map((p) => ({ webkitRelativePath: p, name: p.split("/").pop() })));
eq(F.emDirOf(bas.index), "06_EM", "the numbered tree is recognised");
eq([F.folderPath("../RB/a.glb", "EM"), F.folderPath("DosCo/b%20c.pdf", "EM"), F.folderPath("/Users/x", "EM"),
    F.folderPath("onedrive://x", "EM"), F.folderPath("../../x", "EM")],
   ["RB/a.glb", "EM/DosCo/b c.pdf", null, null, null], "paths out of EM/ resolve in the project folder; absolute, cloud, or climbing out of the project: not the folder's");
const P1 = W.pageAnswer(nodes, { inFolder: (loc) => F.lookup(ix.index, "EM", loc), folderName: "TM" });
const H1 = W.headline(P1);
eq([H1.single, H1.unreachable], [2, 1], "with the folder linked: a, b in the folder (one place), c in the room AND the folder, the absolute path still not reachable");
eq(P1.files.find((f) => f.resources.includes("r3")).safe, true, "c: the folder and the room — two places, one off the computer: safe");
eq(F.capability({ showDirectoryPicker() {} }, {}), "readwrite", "Chrome / Edge: read and write");
eq(F.capability({ navigator: { userAgent: "Firefox" } }, { webkitdirectory: false }), "read", "Firefox / Safari: read only");
eq(F.capability({ navigator: { userAgent: "Mozilla/5.0 (iPad; CPU OS 18_0)" } }, { webkitdirectory: false }), "none", "iPad: the way is the room");

// ── the words (point 1: no «original», «copy» for files, no «bucket») ────────
const i18n = readFileSync(new URL("../src/i18n.ts", import.meta.url), "utf8");
const wf = [...i18n.matchAll(/^\s*"((?:wf\.|mode\.graphfiles)[^"]*)":\s*("(?:[^"\\]|\\.)*")/gm)].map((m) => [m[1], JSON.parse(m[2])]);
eq(wf.length > 150, true, "the window's words are in the dictionaries (both languages)");
const bad = wf.filter(([, v]) => /\b(originale?|copia|copie|copy|copies|bucket)\b/i.test(v));
eq(bad, [], "the window never says «original», «copy» or «bucket»");
const en = new Set(wf.slice(0, wf.length / 2).map(([k]) => k));
const it = new Set(wf.slice(wf.length / 2).map(([k]) => k));
eq([...en].filter((k) => !it.has(k)), [], "every English word has its Italian");

if (fails.length) {
  console.error(`check-where-files: ${fails.length} of ${checks} FAILED\n  - ${fails.join("\n  - ")}`);
  process.exit(1);
}
console.log(`check-where-files: ${checks} checks passed`);
