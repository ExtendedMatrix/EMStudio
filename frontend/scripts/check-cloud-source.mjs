// MICRO-UX4 p.52–53, 58 · «ma da dove?»: a file «in the cloud» names the cloud
// client of this computer it belongs to, read from its path (cloud-source.ts).
//
//   node scripts/check-cloud-source.mjs
import * as esbuild from "esbuild";

const SRC = new URL("../src/", import.meta.url).pathname;
const b = await esbuild.build({ entryPoints: [`${SRC}cloud-source.ts`], bundle: true, format: "esm", write: false });
const C = await import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
let n = 0; const fails = [];
const ok = (cond, what) => { n++; if (!cond) { fails.push(what); console.log(`  ✗ ${what}`); } else console.log(`  ✓ ${what}`); };
const s = (p) => C.cloudSourceOf(p);
ok(s("/Users/x/Library/CloudStorage/OneDrive-CNR/Dottorato/RB/T.blend").label === "OneDrive (CNR)", "macOS OneDrive of an organisation → «OneDrive (CNR)»");
ok(s("/Users/x/Library/CloudStorage/OneDrive-CNR/a.glb").short === "OneDrive", "its short name «OneDrive»");
ok(s("/Users/x/Library/CloudStorage/OneDrive-Personal/a.glb").label === "OneDrive", "OneDrive personal → «OneDrive»");
ok(s("/Users/x/Library/Mobile Documents/com~apple~CloudDocs/a.glb").kind === "icloud", "iCloud Drive");
ok(s("/Users/x/Library/CloudStorage/Dropbox/a.glb").label === "Dropbox", "Dropbox");
ok(s("/Users/x/Library/CloudStorage/GoogleDrive-me@x.org/My Drive/a.glb").label === "Google Drive (me@x.org)", "Google Drive with its account");
ok(s("C:\\Users\\x\\OneDrive - CNR\\RB\\a.glb").label === "OneDrive (CNR)", "Windows «OneDrive - CNR»");
ok(s("C:\\Users\\x\\iCloudDrive\\a.glb").kind === "icloud", "Windows iCloudDrive");
ok(s("/tmp/ux4/T/RB/T.blend").kind === "other" && s("/tmp/ux4/T/RB/T.blend").label === "", "a path naming no client: none named (the page says «the cloud folder»)");
ok(C.cloudSourcesOf(["/Users/x/Library/CloudStorage/OneDrive-CNR/a", "/Users/x/Library/CloudStorage/OneDrive-CNR/b", "/Users/x/Library/CloudStorage/Dropbox/c"]).map((x) => x.label).join("|") === "OneDrive (CNR)|Dropbox", "each client once, in order");
console.log(`\n${n - fails.length}/${n} ok`);
process.exit(fails.length ? 1 : 0);
