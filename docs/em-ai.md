# Talking to models from EM Python (`em.ai`)

*MICRO-AI3 and MICRO-PT101, 22 December 2026. Italian: [em-ai.it.md](em-ai.it.md).*

`em.ai` is part of `em` **1.3.0** (`em.API_VERSION`): a new public name.

`em.ai` lets a script in EMStudio's Python console, or a plugin, ask a language
model **without a client of its own, without a key, and without writing into
the graph by itself**. It was made so that StratiMiner (Luca Dini, CNR-ILC) can
be born as an EMStudio extension. Any other extension can use it the same way.

Five rules hold everywhere:

- **The plugin asks, the bridge calls.** The node's token and the providers'
  keys stay in EMStudio's bridge. No result, error or `repr` carries them. A
  plugin that uses `em.ai` declares **no `network` permission**.
- **A plugin declares `models`.** `em.ai.ask`, `em.ai.job` and
  `em.ai.deposit` need the permission `models` in the manifest's
  `[code.permissions]`; the trust window says it: «may send text to the
  language models». Without it the call is refused with a sentence
  (`code: "no_models_permission"`). `em.ai.sources()` and `em.ai.models()`
  stay free, and the person's own code (the console, the Script Editor) needs
  no permission. A plugin that adds `models` later is asked the trust again,
  as for any other permission.
- **The «yes» to a third party's service is the person's** (see below): no
  argument of `em.ai`, nothing a plugin or a script can call gives it.
- **The Qwen family is never asked.** It appears in `em.ai.models()` with
  `standing: "excluded"` and its reason. If a script names a Qwen model,
  `em.ai.ask` refuses it.
- **Nothing is written from `em.ai`.** What a model produced reaches the graph
  as an `em.write` of the script or the plugin: one undo step, or a
  **proposal** when the session is bound to a room of the node. That act's DTC
  names the model, where it ran and its receipt, with no extra code: the host
  keeps the calls of the run. **What a model writes into a room stays a
  proposal**, out of the saved file, until a person accepts it.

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
| a third party's service | the node answers 409. Without the person's yes `em.ai` raises an error with the node's sentence and EMStudio opens its window (below); with it, the call goes | goes, with the warning said **before the first call of the session**: the person chose that provider, with their own key |
| `job` | `POST /v1/ask/jobs`; the node refuses the call that would exceed the ceiling | the same fence, kept by the bridge while it runs |
| `usage` | `GET /v1/ask/usage` (this person's) | this bridge's count since it started, and its jobs |
| `deposit` | `POST /v1/rooms/{room}/objects`: the record first, then the file | refused: depositing needs a node, a room, and a receipt of the node |
| writing in the graph | an `em.write(..., volatile=True)`: a **proposal** in the room | an `em.write`: **one undo step** |

## The person's «yes» to a third party's service

*MICRO-PT101 (E.D., 22 December 2026).* When the model that covers a role is a
third party's service, the node answers 409 before calling it. EMStudio then
shows the node's sentence in a window of its own: the service, where it runs,
the material of the study under embargo and who deposited it. Two choices:
**Send** and **Cancel** (the default: Enter and Escape cancel).

- The yes is given **once per session and per service**. It holds until the
  session closes (EMStudio's memory: a reload, another node or another
  sign-in close it), only for **that node, that service and that study**.
  When the list of the material under embargo changes, it is asked again.
- It holds for EMStudio's AI actions (the narrative's draft, the reading of a
  value, the translation, StratiMiner's extraction, the AI scouting of the
  proxies) and for `em.ai`.
- **A plugin or a script cannot give it.** `em.ai` has no argument for it; no
  route of the bridge opens it; the page hands its yeses to the bridge only
  with the bridge's secret. `em.ai.ask` without the yes stays an error with
  the node's sentence (`code: "external"`), and the page opens the window:
  after «Send», run the script or the command again.
- The yes (or the no) is written in the receipt or in the DTC, with nothing
  more: `consent: "yes"` among the act's `model_calls`, and a line
  `kind: "consent"` in `~/.s3dgraphy/ai/receipts.jsonl` (the node, the service,
  the study, the embargo's list, who asked, when).
- On this machine (Claude, an OpenAI-compatible server) nothing is asked: the
  warning of today is said before the first call of the session.

The keys stay in the bridge's process, where the console and the plugins run
too: separating them is the next step, before the extensions open to third
parties (a project note of MICRO-PT101).

## The example: `stratiminer-skeleton`

`examples/stratiminer-skeleton` is a complete extension package, but it is
not StratiMiner. It is the smallest extension that walks the whole path:

1. it reads a source, a text file the person chooses (a `path` slot; the
   `files` permission says why; `models` says it sends text to a model);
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

The skeleton is **GPL-3.0-or-later**, like EMStudio and s3Dgraphy (its
`LICENSE`, the manifest's `license`, the header of its module).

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
- the person's yes: a plugin that tries to give it, a plugin without `models`,
  a yes that does not pass to another service or study, the no, the session
  closed;
- the skeleton, as a step and as a proposal;
- the token absent from every answer and from the bridge's log.
