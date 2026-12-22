/**
 * MICRO-PT101 (E.D., 22 Dec 2026) · the person's «yes» to a third party's
 * service.
 *
 * When the StratiGraph node answers 409 — the role is covered by a service
 * that leaves the ecosystem — EMStudio shows the node's sentence in a window
 * of its own: the service, where it runs, the material under embargo and who
 * deposited it, with «Send» and «Cancel» (the default). The yes is given ONCE
 * PER SESSION AND PER SERVICE: it holds until the session closes (this page's
 * memory: never written, gone at a reload, at a change of node or sign-in),
 * only for that node, that service and that study; when the list of the
 * material under embargo changes it is asked again. It holds for the AI
 * actions of EMStudio and for `em.ai`.
 *
 * A plugin or a script cannot give it: `em.ai` has no argument for it, no
 * route of the bridge opens one, and the page hands its yeses in only with
 * the bridge's secret (on /py/* and on the AI routes). `em.ai.ask` without
 * the yes stays an error with the node's sentence; the page opens the window
 * when it sees the question (`consent`) in the answer.
 *
 * Pure: no DOM, no fetch — `scripts/check-ai-consent.mjs` drives it in node.
 */

/** What the bridge asks (llm_provider.consent_request) and the page sends back after «Send». */
export interface ConsentRequest {
  node: string;
  service: { model: string; provider: string; runs_at: string };
  study: string;
  embargo: { holders: string[]; material: string[] };
  sentence: string;
}

/** The identity of a yes — the same as the bridge's `consent_key`. */
export function consentKey(c: ConsentRequest): string {
  const sv = c.service ?? { model: "", provider: "", runs_at: "" };
  const em = c.embargo ?? { holders: [], material: [] };
  const sorted = (a: unknown[] | undefined) => [...new Set((a ?? []).map(String))].sort();
  return JSON.stringify([String(c.node ?? "").replace(/\/+$/, ""), String(sv.provider ?? ""), String(sv.model ?? ""),
    String(c.study ?? ""), sorted(em.holders), sorted(em.material)]);
}

/** Is it a question the window can show (the bridge's 409 answer)? */
export function isConsentRequest(v: unknown): v is ConsentRequest {
  const c = v as ConsentRequest | null;
  return !!c && typeof c === "object" && typeof c.node === "string" && !!c.service && typeof c.service === "object";
}

/** The yeses of this session. In memory only. */
export class ConsentBook {
  private given = new Map<string, ConsentRequest>();
  private refused = new Set<string>();
  /** what the session is bound to: a change of node or sign-in closes it */
  private boundTo = "";

  give(c: ConsentRequest): void { const k = consentKey(c); this.given.set(k, c); this.refused.delete(k); }
  refuse(c: ConsentRequest): void { this.refused.add(consentKey(c)); }
  has(c: ConsentRequest): boolean { return this.given.has(consentKey(c)); }
  list(): ConsentRequest[] { return [...this.given.values()]; }
  size(): number { return this.given.size; }
  /** the session closes: every yes is gone */
  clear(): void { this.given.clear(); this.refused.clear(); }
  /** a change of node or of sign-in closes the session (returns true when it did) */
  bind(node: string, signIn: string): boolean {
    const key = `${node.replace(/\/+$/, "")}|${signIn}`;
    if (key === this.boundTo) return false;
    const had = this.boundTo !== "";
    this.boundTo = key;
    if (had) this.clear();
    return had;
  }
}

/** WHAT of the document is under embargo — the ids of the nodes whose
 *  `embargo_until` (declared, or in data) is still to come: the same rule as
 *  the bridge's `em_ai.embargo_material`, so a yes given from em.ai holds for
 *  an AI action of the same study and the other way round. */
export function embargoMaterial(nodes: ReadonlyArray<{ id: string; data?: unknown }>, today: string): string[] {
  const active = (v: unknown): boolean => {
    if (v == null || v === "" || v === false) return false;
    const m = /(\d{4})-(\d{2})-(\d{2})/.exec(String(v));
    return !!m && `${m[1]}-${m[2]}-${m[3]}` > today;
  };
  const out = new Set<string>();
  for (const n of nodes) {
    const d = (n.data ?? {}) as Record<string, unknown>;
    const declared = (d.declared && typeof d.declared === "object" ? d.declared : {}) as Record<string, unknown>;
    if (active(declared.embargo_until ?? d.embargo_until)) out.add(String(n.id));
  }
  return [...out].sort();
}

/** What an AI route takes (`ai_consent`): the yeses, the study, the material. */
export function consentWire(book: ConsentBook, study: string, material: string[]): {
  given: ConsentRequest[]; study: string; material: string[] } {
  return { given: book.list(), study, material };
}

/** The lines of the window, in the interface's language: the node's sentence,
 *  then the service, where it runs, the material under embargo and who
 *  deposited it, and how long the yes holds. */
export function consentLines(c: ConsentRequest, t: (k: string, v?: Record<string, string | number>) => string): string[] {
  const lines: string[] = [];
  if (c.sentence) lines.push(c.sentence);
  const sv = c.service;
  lines.push(t("ai.consent.service", { model: sv.model || "?", provider: sv.provider || "?" }));
  lines.push(t("ai.consent.where", { where: sv.runs_at || sv.provider || "?", node: c.node }));
  const holders = c.embargo?.holders ?? [];
  const material = c.embargo?.material ?? [];
  if (holders.length || material.length) {
    lines.push(t("ai.consent.embargo", { n: material.length, holders: holders.join(", ") || "?" }));
  } else {
    lines.push(t("ai.consent.noEmbargo"));
  }
  lines.push(t("ai.consent.holds", { study: c.study || "?" }));
  return lines;
}
