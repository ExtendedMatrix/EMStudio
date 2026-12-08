// MICRO-PT15 · the bubble «Cosa stai estraendo?» (reading-bubble.ts, opened by
// «Interpretazione» in the Inspector and by a trace in the Viewer) follows the
// theme: its rules in style.css read only tokens that BOTH themes declare (it
// read --panel-solid / --bg / --line / --sel-bg, declared nowhere, so it fell
// back to #fff — light ink on white in dark), it sets its own ink and the ink
// of its options and fields, and the ink on its ground passes AA in light and dark.
//
//   node scripts/check-reading-bubble.mjs
import assert from "node:assert/strict";
import fs from "node:fs";

const css = fs.readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };

/** the declarations of the first block opened by `head` (no nesting in these blocks) */
const block = (head) => {
  const i = css.indexOf(`${head} {`);
  assert.ok(i >= 0, `no block ${head}`);
  const body = css.slice(css.indexOf("{", i) + 1, css.indexOf("\n}", i));
  return new Map([...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
};
const light = block(":root"), dark = block('[data-theme="dark"]');

// every rule of the bubble
const rules = [...css.matchAll(/^([^{}\n]*\.rd-bubble[^{}\n]*)\{([^}]*)\}/gm)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
ok(rules.length >= 8, `the bubble's rules are found (${rules.length})`);
const used = new Set(rules.flatMap((r) => [...r.body.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1])));
for (const v of used) ok(light.has(v), `${v}: declared by the light theme (:root)`);
const colourTokens = [...used].filter((v) => v !== "--radius");
for (const v of colourTokens) ok(dark.has(v), `${v}: declared by the dark theme too`);

const rule = (sel) => rules.find((r) => r.sel === sel)?.body ?? "";
const pop = rule(".rd-bubble");
ok(/background:\s*var\(--bg-elevated\)/.test(pop), ".rd-bubble: its ground is the theme's elevated surface");
ok(/(^|[\s;])color:\s*var\(--text\)/.test(pop), ".rd-bubble: it sets its own ink");
ok(/color:\s*var\(--text\)/.test(rules.find((r) => r.sel.startsWith(".rd-bubble-opt {") || r.sel === ".rd-bubble-opt")?.body ?? ""), ".rd-bubble-opt: the options take the theme's ink");
ok(rules.some((r) => r.sel.includes(".rd-bubble-q") && /background:\s*var\(--bg-panel\)/.test(r.body) && /color:\s*var\(--text\)/.test(r.body)),
   "the search, the unit and the name fields take the theme's ground and ink");
ok(!/var\(--(panel-solid|bg|line|sel-bg)\b[,)]/.test(rules.map((r) => r.body).join("\n")), "no token that no theme declares");

// AA on the bubble's ground, both themes
const rgb = (hex) => { let h = hex.replace("#", ""); if (h.length === 3) h = [...h].map((c) => c + c).join(""); return [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16) / 255); };
const lum = (hex) => { const [r, g, b] = rgb(hex).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
for (const [name, th] of [["light", light], ["dark", dark]]) {
  for (const ink of ["--text", "--text-muted"]) {
    for (const ground of ["--bg-elevated", "--bg-panel", "--bg-hover"]) {
      const r = ratio(th.get(ink), th.get(ground));
      ok(r >= 4.5, `${name}: ${ink} on ${ground} = ${r.toFixed(2)} ≥ 4.5`);
    }
  }
}
console.log(`check-reading-bubble: ${checks} checks passed`);
