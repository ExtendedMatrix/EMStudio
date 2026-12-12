// MICRO-PT49 (E.D., 12 Dec 2026) · the lines that sit INSIDE a gated spread.
//
// The static rules of the embargo checks look 40 lines up for their switch
// (`FM_ON`, `LM_ON`, …). A big gated object — the test hooks of main.ts,
// `...(FM_ON ? { … } : {})` — outgrows that window as hooks are added, and a
// call that IS behind the switch reads as not behind it. This finds, for a
// gate, every spread `(GATE ? {` and its closing `} : {})` by counting braces
// (strings, template literals, regex literals and comments skipped roughly:
// a block whose close is not `} : {}` is NOT counted — never a false «behind»).
//
//   import { gatedLines } from "./gate-blocks.mjs";
//   const inside = gatedLines(lines, "FM_ON");   // Set of 0-based line indices
export function gatedLines(lines, gate) {
  const src = lines.join("\n");
  const starts = lineStarts(src);
  const out = new Set();
  const open = new RegExp(`\\(\\s*${gate}\\s*\\?\\s*\\{`, "g");
  for (let m; (m = open.exec(src)); ) {
    const end = closeOf(src, m.index + m[0].length - 1);
    if (end < 0 || !/^\}\s*:\s*\{\s*\}/.test(src.slice(end, end + 12))) continue;
    for (let l = lineOf(starts, m.index); l <= lineOf(starts, end); l++) out.add(l);
  }
  return out;
}

function lineStarts(s) { const a = [0]; for (let i = 0; i < s.length; i++) if (s[i] === "\n") a.push(i + 1); return a; }
function lineOf(starts, pos) { let lo = 0, hi = starts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= pos) lo = mid; else hi = mid - 1; } return lo; }

// the index of the `}` that closes the `{` at `at`, or -1
function closeOf(s, at) {
  let depth = 0;
  for (let i = at; i < s.length; i++) {
    const c = s[i];
    if (c === "/" && s[i + 1] === "/") { i = s.indexOf("\n", i); if (i < 0) return -1; continue; }
    if (c === "/" && s[i + 1] === "*") { i = s.indexOf("*/", i + 2); if (i < 0) return -1; i++; continue; }
    if (c === '"' || c === "'") { i = skipQuoted(s, i, c); if (i < 0) return -1; continue; }
    if (c === "`") { i = skipTemplate(s, i); if (i < 0) return -1; continue; }
    if (c === "{") depth++;
    else if (c === "}") { depth--; if (depth === 0) return i; }
  }
  return -1;
}
function skipQuoted(s, i, q) { for (let j = i + 1; j < s.length; j++) { if (s[j] === "\\") { j++; continue; } if (s[j] === q) return j; if (s[j] === "\n") return j; } return -1; }
function skipTemplate(s, i) {
  for (let j = i + 1; j < s.length; j++) {
    if (s[j] === "\\") { j++; continue; }
    if (s[j] === "`") return j;
    if (s[j] === "$" && s[j + 1] === "{") { const e = closeOf(s, j + 1); if (e < 0) return -1; j = e; }
  }
  return -1;
}
