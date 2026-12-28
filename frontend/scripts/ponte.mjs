// MICRO-PT141 · a bridge of the check's own (not a check): started on a free port, its
// state in a temporary folder, stopped at the end. The parts that waited for somebody to
// start one (BRIDGE=…) and were skipped by everybody run with this.
//
//   const b = await ponte([folder, …]);        // null without s3Dgraphy's venv
//   if (!b) part("venv", "the bridge's route"); else await fetch(`${b.url}/fs/…`);
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = new URL("../../", import.meta.url).pathname;
export const PY = new URL("../../../s3Dgraphy/.venv/bin/python", import.meta.url).pathname;
const freePort = () => new Promise((res) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });

/** `BRIDGE` when it is given (it must serve `roots`), else one started here. */
export async function ponte(roots, env = {}) {
  if (process.env.BRIDGE) return { url: process.env.BRIDGE.replace(/\/$/, ""), stop() {} };
  if (!existsSync(PY)) return null;
  const port = await freePort(), url = `http://127.0.0.1:${port}`;
  const child = spawn(PY, [`${ROOT}tools/em_bridge.py`, "--port", String(port), ...roots.flatMap((r) => ["--fs-root", r])],
    { cwd: ROOT, stdio: ["ignore", "ignore", "pipe"],
      env: { ...process.env, EM_BRIDGE_STATE_DIR: mkdtempSync(join(tmpdir(), "em-ponte-")), ...env } });
  let log = "";
  child.stderr.on("data", (b) => { log = (log + b).slice(-2000); });
  process.on("exit", () => child.kill());
  child.unref(); child.stderr.unref();   // a check that forgets stop() still ends
  for (let i = 0; i < 240; i++) {
    if (await fetch(`${url}/health`).then((r) => r.ok, () => false)) return { url, stop: () => child.kill() };
    if (child.exitCode !== null) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  console.error(`✗ the bridge does not start (tools/em_bridge.py):\n${log}`);
  process.exit(1);
}

/** the page's dev server: `PORT` when it is given, else a Vite of this tree on a free port → its port */
export async function vite() {
  if (process.env.PORT) return process.env.PORT;
  const port = String(await freePort()), FE = `${ROOT}frontend/`;
  const child = spawn(process.execPath, [`${FE}node_modules/vite/bin/vite.js`, "--port", port, "--strictPort"], { cwd: FE, stdio: "ignore" });
  process.on("exit", () => child.kill());
  child.unref();
  for (let i = 0; i < 240; i++) {
    if (await fetch(`http://localhost:${port}/em/studio/`).then((r) => r.ok, () => false)) return port;
    await new Promise((r) => setTimeout(r, 250));
  }
  console.error("✗ Vite does not start"); process.exit(1);
}

/** An add-on installed on this machine (Settings › Add-ons, ./em.sh gltfpack): its file, or "". */
export function addon(id) {
  try {
    const { path } = JSON.parse(readFileSync(join(process.env.EM_ADDONS_DIR ?? join(homedir(), ".config/emstudio/addons"), id, "installed.json"), "utf8"));
    return existsSync(path) ? path : "";
  } catch { return ""; }
}
