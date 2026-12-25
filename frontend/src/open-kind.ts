/**
 * MICRO-PT111 · WHAT A CHOSEN FILE IS, READ FROM ITS CONTENT.
 *
 * On an iPad the picker greys out what `accept` names by an extension iPadOS
 * does not know (measured on 23 Dec 2026: every `.graphml`), so the web page
 * lets every file be chosen there and decides here, by the first characters,
 * what it was given: an em.json (an object), a GraphML (XML), an EM path (an
 * object of kind «em-path»), an empty file (a OneDrive or iCloud file not yet
 * downloaded arrives with 0 bytes), or something EMStudio does not open.
 *
 * Pure: a name and the first characters in, a kind out.
 */
import { isEmPathName } from "./em-path";

export type OpenKind = "emjson" | "graphml" | "empath" | "empty" | "other";

export function sniffOpenKind(name: string, head: string): OpenKind {
  const s = head.replace(/^﻿/, "").trimStart();
  if (!s) return "empty";
  if (s.startsWith("<")) return "graphml";       // the importer says what XML is not a GraphML
  if (s.startsWith("{")) {
    if (isEmPathName(name) || /^\{\s*"kind"\s*:\s*"em-path"/.test(s) || /"kind"\s*:\s*"em-path"/.test(s.slice(0, 400)))
      return "empath";
    return "emjson";
  }
  return "other";
}

/** a name that says GraphML before it is read (the Sidecar's question is not asked for it) */
export const graphmlByName = (name: string): boolean => /\.(graphml|xml)$/i.test(name);

/** iPadOS / iOS: the picker that greys out unknown extensions (an iPad says «Macintosh» with touch) */
export function greysUnknownExtensions(nav: { userAgent: string; maxTouchPoints?: number }): boolean {
  return /iPad|iPhone|iPod/.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && (nav.maxTouchPoints ?? 0) > 1);
}

/** the addresses of a graph that point beside its file (a relative or a local
 *  path: a proxy, a photo, a model) — what a page opened from a picked file
 *  cannot reach, having no folder. Web addresses and inline data are not counted. */
export function localLocators(nodes: Array<{ data?: unknown }>): number {
  let n = 0;
  for (const nd of nodes) {
    const url = (nd.data as Record<string, unknown> | undefined)?.["url"];
    if (typeof url !== "string" || !url.trim()) continue;
    if (/^(https?:|data:|blob:|urn:|doi:|mailto:)/i.test(url.trim())) continue;
    n++;
  }
  return n;
}
