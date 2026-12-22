# Talking to models from EM Python (`em.ai`)

*MICRO-AI3, 22 December 2026. Italian: [em-ai.it.md](em-ai.it.md).*

`em.ai` lets a script in EMStudio's Python console, or a plugin, ask a language
model **without a client of its own, without a key, and without writing into
the graph by itself**. It was made so that StratiMiner (Luca Dini, CNR-ILC) can
be born as an EMStudio extension. Any other extension can use it the same way.

Three rules hold everywhere:

- **The plugin asks, the bridge calls.** The node's token and the providers'
  keys stay in EMStudio's bridge. No result, error or `repr` carries them. A
  plugin that uses `em.ai` declares **no `network` permission**.
- **The Qwen family is never asked.** It appears in `em.ai.models()` with
  `standing: "excluded"` and its reason. If a script names a Qwen model,
  `em.ai.ask` refuses it.
- **Nothing is written from `em.ai`.** What a model produced reaches the graph
  as an `em.write` of the script or the plugin: one undo step, or a
  **proposal** when the session is bound to a room of the node. That act's DTC
  names the model, where it ran and its receipt, with no extra code: the host
  keeps the calls of the run.

s3Dgraphy stays pure. It only *declares* the interface (`s3dgraphy.em.host.AI`,
and `em.ai` forwards to the current host). EMStudio provides it through its
bridge. A notebook or a node could provide their own. Where nobody provides
it, `em.ai.available` is `False` and every call raises `em.NotAvailable`.

## The calls

| Call | Returns |
|---|---|
| `em.ai.sources()` | The sources (node, OpenAI-compatible server, Ollama, the local provider chosen in Settings), and which one `ask` uses now (`asks`). |
| `em.ai.models(role=None)` | The models available: `id`, `roles`, `standing` (`sovereign` · `signalled` · `excluded`), `licence`, `max_input_tokens`… With `role`, only the models that cover that role. |
| `em.ai.ask(text, role=None, model=None, system=None, context=None, job=None, json_schema=None)` | `{answer, text, answered_by, attribution, call_ref, seconds, tokens, warning, where, role, job}`. With `json_schema`, `answer` is the parsed JSON, checked against the schema. |
| `em.ai.job(name, max_calls=0, max_tokens=0)` | The fence of one round of work. Pass it (or its `id`) as `job=` to each ask of the round. Once the ceiling is reached, the next ask is refused with a sentence. |
| `em.ai.usage()` | How much was asked, and of which models. |
| `em.ai.deposit(path, dtc, call_ref)` | Deposits a file a model produced on the node (profile `em-bucket-dtc/1`, the receipt in `transformation.model_call`). |
| `em.ai.where`, `em.ai.room`, `em.ai.calls` | `"node"` or `"local"`; the room the session is bound to; the calls of this run. |

`warning` is the sentence to show before an answer travels further. It covers
two cases:

- a model nobody has validated;
- a third party's service.

The sentence is stronger when the document holds material still under embargo:
it names who deposited it. For a sovereign model, `warning` is `None`.

## What goes through the node, and what stays local

When EMStudio is connected to a StratiGraph node and signed in, every call
goes through the node. Otherwise it goes through the provider chosen in
**Settings ▸ Advanced ▸ AI provider** (`echo` needs no model at all).

| | Connected to a node | Not connected (local) |
|---|---|---|
| `ask` | `POST /v1/ask` by **role** (in the room's name when the session is bound to one); the node picks the model, sovereign first, and counts the call | the provider of Settings (`llm_provider`): Claude, OpenAI-compatible, Ollama, `echo` |
| who answered | `answered_by` from the node (`id`, `runs_at`, `sovereign`, `provider`) | the provider and the model, `sovereign: false` |
| receipt (`call_ref`) | the node's (`2026-11-30:9f2c…`): the deposit door writes the provenance from it | a local one (`local:<day>:<hex>`) in `~/.s3dgraphy/ai/receipts.jsonl` (the model, who called, the tokens, the prompt's sha256, never the prompt) |
| tokens | counted by the node | **estimated** (4 characters ≈ 1 token), marked `estimated` |
| `warning` | the node's `caveat` (a model that runs on this side but is not validated) | unvalidated (OpenAI-compatible) or third party (Claude); none for `echo` |
| a third party's service | the node answers 409. `em.ai` raises an error with the node's sentence: **the «yes» is the person's**, and a script never gives it on their behalf | goes, with the warning: the person chose that provider, with their own key |
| `job` | `POST /v1/ask/jobs`; the node refuses the call that would exceed the ceiling | the same fence, kept by the bridge while it runs |
| `usage` | `GET /v1/ask/usage` (this person's) | this bridge's count since it started, and its jobs |
| `deposit` | `POST /v1/rooms/{room}/objects`: the record first, then the file | refused: depositing needs a node, a room, and a receipt of the node |
| writing in the graph | an `em.write(..., volatile=True)`: a **proposal** in the room | an `em.write`: **one undo step** |

## The example: `stratiminer-skeleton`

`examples/stratiminer-skeleton` is a complete extension package, but it is
not StratiMiner. It is the smallest extension that walks the whole path:

1. it reads a source, a text file the person chooses (a `path` slot; the
   `files` permission says why);
2. it opens a round with `em.ai.job`;
3. it asks with a JSON Schema. The unit types allowed are read from the
   datamodel (`em.catalogs.node_types()`), never written by hand;
4. it brings the rows into the graph with one `em.write`.

```python
job = em.ai.job(f"{by} — {name}", max_calls=2, max_tokens=20000)
got = em.ai.ask(text, role="sheet_and_commands", system=SYSTEM,
                context={"source": name, "allowed_types": types},
                job=job, json_schema=answer_schema(types))
with em.write(label, volatile=bool(em.ai.room)) as tx:   # a proposal in a room
    for u in got["answer"]["units"]:
        ids[u["name"]] = tx.add_node(u["type"], u["name"], description=u.get("description", ""))
    ...
```

**To try it:**

1. Turn on **Settings ▸ Experimental features**.
2. In the **Extensions** window, set the plugins' development folder to
   `examples/` of this repository.
3. Run **Tools ▸ Plugin ▸ StratiMiner skeleton** on
   `testdata/scheda-esempio.txt`.

With the `echo` provider the path runs with no model and no key. `echo` writes
one obviously machine-made unit per line of the text.

To deposit a file the round produced, the session must be bound to a room of
the node:

```python
d = em.ai.deposit("righe.csv", {"who": {...}, "when": {...},
                  "source": {"dtc_kind": "..."}, "rights": {"license": "CC-BY-4.0"}},
                  got["call_ref"])
```

## Verified by

`frontend/scripts/check-em-ai.mjs` runs a real bridge, the `echo` provider
and a fake node, with no real provider:

- offline;
- through the node: the role, the room, the job, the 409, the deposit;
- the skeleton, as a step and as a proposal;
- the token absent from every answer and from the bridge's log.
