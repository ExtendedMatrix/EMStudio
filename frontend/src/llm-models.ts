/**
 * MICRO-AI2 · the models that are there (E.D., 22 Dec 2026).
 *
 * Settings' «Model» stops being a text to guess: given the address, EMStudio
 * asks whoever answers for its list (through em-bridge, `GET /llm-models` — the
 * key never leaves the bridge) and shows it as a choice; writing by hand stays
 * as the fallback. Three sources, in the order they are tried:
 *
 *   node    the StratiGraph node EMStudio is connected to (its manifest: roles,
 *           runs_at, licence, sovereign) — asked by ROLE (`stratigraph-node`);
 *   openai  an OpenAI-compatible provider (PSNC, vLLM, LiteLLM);
 *   ollama  a local Ollama (`/models`, else `/api/tags`).
 *
 * Pure: no DOM, no fetch of its own (the caller hands one in), so
 * `check-llm-models.mjs` runs it as it is.
 */

export type ModelSource = "node" | "openai" | "ollama";

export interface ModelEntry {
  id: string;
  roles: string[];
  runs_at: string;
  provider: string;
  licence: string;
  sovereign: boolean;
  /** «sovereign» only when a node says so; «signalled» for all the rest;
   *  «excluded» for the Qwen family, with `excluded` saying why */
  standing: "sovereign" | "signalled" | "excluded";
  note: string;
  max_input_tokens?: number;
  excluded?: "qwen-name" | "qwen-declared";
}

export interface ModelList {
  ok: boolean;
  source: ModelSource;
  address: string;
  models?: ModelEntry[];
  excluded?: ModelEntry[];
  roles?: string[];
  code?: string;
  error?: string;
}

/** The sources a provider is listed from, in the order they are tried: the
 *  node for `stratigraph-node`; for `openai-compatible` the OpenAI list first,
 *  then Ollama's own (the same address, or Ollama's default when none). */
export function sourcesFor(provider: string): ModelSource[] {
  if (provider === "stratigraph-node") return ["node"];
  if (provider === "openai-compatible") return ["openai", "ollama"];
  return [];
}

/** The URL of the bridge's list for one source. */
export function listUrl(bridge: string, source: ModelSource, base = ""): string {
  const q = new URLSearchParams({ source });
  if (base.trim()) q.set("base", base.trim());
  return `${bridge.replace(/\/+$/, "")}/llm-models?${q}`;
}

/** Ask the sources in order and stop at the first that gives a list; the
 *  failures before it are kept, each with its sentence. */
export async function fetchModels(
  bridge: string, provider: string, base: string,
  get: (url: string) => Promise<ModelList>,
): Promise<{ list: ModelList | null; failures: ModelList[] }> {
  const failures: ModelList[] = [];
  for (const source of sourcesFor(provider)) {
    let answer: ModelList;
    try {
      answer = await get(listUrl(bridge, source, source === "node" ? "" : base));
    } catch {
      answer = { ok: false, source, address: base, code: "bridge" };
    }
    if (answer.ok) return { list: answer, failures };
    failures.push(answer);
  }
  return { list: null, failures };
}

export interface ModelOption {
  value: string;
  label: string;
  disabled: boolean;
  group: "roles" | "models" | "excluded";
}

type T = (key: string, vars?: Record<string, string | number>) => string;

/** One entry as a line: the id exactly as it arrived, its standing, its
 *  licence when the source gives one, its input size when there is one. */
export function entryLabel(e: ModelEntry, t: T): string {
  const bits = [e.id];
  if (e.standing === "excluded") {
    bits.push(t(`ai.models.excluded.${e.excluded ?? "qwen-name"}`));
    return bits.join(" · ");
  }
  bits.push(t(`ai.models.standing.${e.standing}`));
  if (e.licence) bits.push(e.licence);
  if (e.max_input_tokens) bits.push(t("ai.models.tokens", { n: e.max_input_tokens.toLocaleString("en-US") }));
  if (e.roles.length) bits.push(e.roles.map((r) => t(`ai.role.${r}`)).join(", "));
  return bits.join(" · ");
}

/** The choices, in the order they are shown: a node's roles first (asking by
 *  role is the node's way), then the models, then the excluded — last, grey,
 *  with the reason, never dropped in silence. */
export function modelOptions(list: ModelList, t: T): ModelOption[] {
  const out: ModelOption[] = [];
  if (list.source === "node") {
    for (const r of list.roles ?? []) {
      out.push({ value: `role:${r}`, label: t("ai.models.byRole", { role: t(`ai.role.${r}`) }),
                 disabled: false, group: "roles" });
    }
  }
  for (const e of list.models ?? []) {
    out.push({ value: e.id, label: entryLabel(e, t), disabled: false, group: "models" });
  }
  for (const e of list.excluded ?? []) {
    out.push({ value: e.id, label: entryLabel(e, t), disabled: true, group: "excluded" });
  }
  return out;
}

/** The line under the list: how many, from where, or why there is none. */
export function listSummary(list: ModelList | null, failures: ModelList[], t: T): string {
  const lines = failures.map((f) => f.error || t("ai.models.bridgeDown"));
  if (list) {
    lines.push(t(`ai.models.found.${list.source}`, {
      n: (list.models ?? []).length, x: (list.excluded ?? []).length, address: list.address }));
  } else if (!failures.length) {
    lines.push(t("ai.models.noSource"));
  } else {
    lines.push(t("ai.models.byHand"));
  }
  return lines.join(" ");
}
