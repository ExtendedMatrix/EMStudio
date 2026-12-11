// MICRO-PT38 · executable check of «which s3Dgraphy is behind this EMStudio»:
// the pin read from tools/requirements.txt, the comparison with the version the
// bridge imported, the words of the status bar. Pure (s3d-version.ts), and the
// pin the build inlines is the one tools/requirements.txt says.
//
//   node scripts/check-s3d-version.mjs
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = new URL("../src/", import.meta.url).pathname;
const REQ = readFileSync(new URL("../../tools/requirements.txt", import.meta.url), "utf8");
const bundle = await esbuild.build({
  stdin: { contents: `export * from "./s3d-version";`, resolveDir: SRC, loader: "ts" },
  bundle: true, format: "esm", write: false,
  define: { __S3DGRAPHY_PIN__: JSON.stringify("1.6.0.dev189") },
});
const M = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
let n = 0;
const eq = (a, b, what) => { assert.deepEqual(a, b, `${what} — got ${JSON.stringify(a)}`); n++; };

const pin = M.pinOf(REQ);
assert.ok(/^\d+\.\d+\.\d+/.test(pin ?? ""), `tools/requirements.txt pins an exact s3dgraphy (${pin})`); n++;
eq(M.pinOf("s3dgraphy[geo,rdf]==1.6.0.dev189\nlxml>=4.9"), "1.6.0.dev189", "the pin with extras");
eq(M.pinOf("# s3dgraphy==9.9\ns3dgraphy == 1.6.1 ; python_version>'3'"), "1.6.1", "a comment is not the pin; spaces and markers allowed");
eq(M.pinOf("lxml>=4.9"), null, "no pin: null");
eq(M.S3D_PINNED, "1.6.0.dev189", "the build's define is read");
eq(M.s3dVersionState("1.6.0.dev189"), { loaded: "1.6.0.dev189", pinned: "1.6.0.dev189", differs: false }, "the same: not orange");
eq(M.s3dVersionState("1.6.0.dev150").differs, true, "another version: orange");
eq(M.s3dVersionState("1.6.0-dev.189").differs, false, "1.6.0-dev.189 and 1.6.0.dev189 are one version");
eq(M.s3dVersionState(null), { loaded: null, pinned: "1.6.0.dev189", differs: false }, "no bridge: nothing loaded, nothing differs");
eq(M.s3dVersionState("1.6.0.dev150", null).differs, false, "no pin known: nothing to differ from");
eq(M.s3dFooterText(M.s3dVersionState("1.6.0.dev189")), "· s3Dgraphy 1.6.0.dev189", "the status bar's words");
eq(M.s3dFooterText(M.s3dVersionState(null)), "", "no bridge: the bar says nothing");
// the build reads the same line (vite.config.ts readS3dPin)
const cfg = readFileSync(new URL("../vite.config.ts", import.meta.url), "utf8");
assert.ok(cfg.includes("__S3DGRAPHY_PIN__") && cfg.includes("../tools/requirements.txt"), "vite.config.ts inlines the pin of tools/requirements.txt"); n++;
console.log(`check-s3d-version: ${n} checks ✓`);
