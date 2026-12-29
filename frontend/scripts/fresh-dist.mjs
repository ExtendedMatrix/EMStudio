// MICRO-PT149 (E.D., 29 Dec 2026) · the built page a check opens is a build of the code it
// proves (not a check itself). `frontend/dist` is shared and stays as the last build left it:
// three checks were red on 28 Dec only because it was older than the code, and one that is
// green on an old page proves nothing.
//
//   import { freshDist } from "./fresh-dist.mjs";
//   const DIST = path.join(freshDist(), "index.html");
//
// The folder, in this order:
//   · EM_DIST: a build given by who runs the check (battery.mjs gives the same one to all);
//   · frontend/dist, when nothing the page is made of changed after it;
//   · else a build made now, in the system's temp (one per checkout, used again until the
//     code changes). `frontend/dist` itself is never written: somebody may be serving it.
// It says which, on one line. A build that fails is RED: the code does not build.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const FE = fileURLToPath(new URL("..", import.meta.url));
/** what the page is made of (vite.config.ts reads the pin in tools/requirements.txt) */
const MADE_OF = ["src", "public", "index.html", "package.json", "vite.config.ts", "tsconfig.json", "../tools/requirements.txt"];

/** the last change of what the page is made of: ms, folders too (a file taken away) */
export function lastChange(roots = MADE_OF.map((p) => join(FE, p))) {
  let last = 0;
  const look = (p) => {
    if (!existsSync(p)) return;
    const s = statSync(p);
    last = Math.max(last, s.mtimeMs);
    if (s.isDirectory()) for (const f of readdirSync(p)) if (f !== ".DS_Store") look(join(p, f));
  };
  roots.forEach(look);
  return last;
}
/** is the page in `dist` newer than `change`? */
export const isFresh = (dist, change) => existsSync(join(dist, "index.html")) && statSync(join(dist, "index.html")).mtimeMs > change;

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const wait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

let answer = null;
export function freshDist() {
  if (answer) return answer;
  const say = (dir, why) => { console.log(`  the page: ${dir} (${why})`); return (answer = dir); };
  if (process.env.EM_DIST) {
    if (!existsSync(join(process.env.EM_DIST, "index.html"))) { console.error(`✗ EM_DIST has no index.html: ${process.env.EM_DIST}`); process.exit(1); }
    return say(process.env.EM_DIST, "given by EM_DIST");
  }
  const change = lastChange(), shared = join(FE, "dist");
  if (isFresh(shared, change)) return say(shared, "newer than the code");
  const base = join(realpathSync(tmpdir()), `em-fresh-dist-${createHash("sha1").update(realpathSync(FE)).digest("hex").slice(0, 10)}`);
  const at = join(base, "dist"), stamp = join(base, "stamp"), lock = join(base, "lock");
  const ready = () => existsSync(stamp) && readFileSync(stamp, "utf8") === String(change) && existsSync(join(at, "index.html"));
  mkdirSync(base, { recursive: true });
  // one build, also when many checks ask at the same time
  for (;;) {
    if (ready()) return say(at, "built from this code");
    try { mkdirSync(lock); break; } catch {
      const by = existsSync(join(lock, "pid")) ? Number(readFileSync(join(lock, "pid"), "utf8")) : 0;
      if (by ? !alive(by) : existsSync(lock) && Date.now() - statSync(lock).mtimeMs > 10000) rmSync(lock, { recursive: true, force: true });
      else wait(300);
    }
  }
  try {
    writeFileSync(join(lock, "pid"), String(process.pid));
    if (ready()) return say(at, "built from this code");
    rmSync(at, { recursive: true, force: true }); rmSync(stamp, { force: true });
    // the files beside the page that builds of their own make (reader.html, engine3d.js…) are the shared ones
    if (existsSync(shared)) cpSync(shared, at, { recursive: true, filter: (f) => !/\/dist\/index\.html$/.test(f) });
    const r = spawnSync(process.execPath, [join(FE, "node_modules/vite/bin/vite.js"), "build", "--outDir", at, "--logLevel", "warn"],
      { cwd: FE, encoding: "utf8", env: { ...process.env, EM_PROFILE: "community", EM_ENTRY: "" } });
    if (r.status !== 0 || !existsSync(join(at, "index.html"))) { console.error(`✗ the page does not build from this code\n${(r.stderr || r.stdout || "").slice(-1500)}`); process.exitCode = 1; throw new Error("fresh-dist: the build failed"); }
    writeFileSync(stamp, String(change));
    return say(at, "built now: frontend/dist is older than the code");
  } finally { rmSync(lock, { recursive: true, force: true }); }
}
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) freshDist();
