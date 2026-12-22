# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 the EMStudio authors — an example of EMStudio, under the
# same licence as EMStudio and s3Dgraphy (see LICENSE beside em-extension.toml).
"""stratiminer-skeleton — an EXAMPLE for StratiMiner (MICRO-AI3, 22 Dec 2026).

Not StratiMiner: the smallest extension that walks the whole path StratiMiner
will walk, so its author starts from a path that already works.

1. **read a source** — a text file the person chooses (slot ``source``,
   kind ``path``; the manifest's permission ``files`` says why);
2. **ask a model through ``em.ai``** — with a JSON Schema for the answer,
   inside a round opened with ``em.ai.job`` (a ceiling the round cannot
   pass). The plugin has NO network permission and never sees a key; it
   declares ``models`` («may send text to the language models», MICRO-PT101),
   without which em.ai refuses it. It asks,
   EMStudio's bridge calls — the StratiGraph node by role when EMStudio is
   connected to one, else the provider chosen in Settings (``echo`` with no
   model at all);
3. **bring the rows into the graph** — ONE ``em.write`` (one undo step).
   When the session is bound to a room of the node (``em.ai.room``) it is a
   PROPOSAL (``volatile=True``: it only adds, marked, out of the saved file
   until a person bakes it); otherwise a step. The act's DTC names the model,
   where it ran and the receipt (``call_ref``) by itself: the host keeps the
   calls of the run. Nothing is written by ``em.ai``.

The unit types offered to the model are READ from the datamodel
(``em.catalogs.node_types()``: the concrete descendants of
``StratigraphicNode``), never written here.
"""
from __future__ import annotations

import os
from typing import Any, Dict, List

from s3dgraphy.em import EmError

NAME = "stratiminer-skeleton"
#: a source is a text: a field note, a description (not a library)
SOURCE_MAX = 200 * 1024
#: the relation a row's «after» becomes, when the datamodel has it
AFTER = "is_after"

_ctx: Any = None


class Said(EmError):
    """A refusal with its words in EN and IT."""

    def __init__(self, en: str, it: str):
        super().__init__({"en": en, "it": it})


def unit_types() -> List[str]:
    """The stratigraphic types of the datamodel: every concrete class that
    descends from ``StratigraphicNode`` (``US``, ``USVs``, ``SF``…)."""
    from s3dgraphy import em
    nt = em.catalogs.node_types()

    def ancestors(cls: str) -> List[str]:
        out, seen = [], set()
        while cls in nt and nt[cls].get("parent") and cls not in seen:
            seen.add(cls)
            cls = nt[cls]["parent"]
            out.append(cls)
        return out

    return sorted({v["node_type"] for k, v in nt.items()
                   if v.get("node_type") and "StratigraphicNode" in ancestors(k)})


def answer_schema(types: List[str]) -> Dict[str, Any]:
    """What the model must answer: the units it read, each with its type
    (one of the datamodel's), a description, and the units it lies above."""
    return {
        "type": "object", "required": ["units"],
        "properties": {"units": {"type": "array", "items": {
            "type": "object", "required": ["name", "type"],
            "properties": {
                "name": {"type": "string"},
                "type": {"type": "string", "enum": types},
                "description": {"type": "string"},
                "after": {"type": "array", "items": {"type": "string"}},
            }}}}}


SYSTEM = (
    "You read archaeological field notes and list the stratigraphic units they "
    "name. Use only what the text says. For each unit give its name as written "
    "(e.g. «US 2»), its type among the allowed ones, a one-line description, and "
    "in `after` the names of the units it is AFTER (it covers, fills or cuts "
    "them). Do not invent units.")


def read_source(path: str) -> str:
    if not path or not os.path.isfile(path):
        raise Said(f"{path}: not a file", f"{path}: non è un file")
    if os.path.getsize(path) > SOURCE_MAX:
        raise Said(f"{path}: over 200 kB — the skeleton reads a note, not a library",
                   f"{path}: oltre 200 kB — lo scheletro legge una nota, non una biblioteca")
    with open(path, encoding="utf-8", errors="replace") as fh:
        return fh.read()


def extract(slots: Dict[str, Any]) -> Dict[str, Any]:
    """The command ``stratiminer.skeleton.extract``: source → em.ai → rows → em.write."""
    from s3dgraphy import em
    path = str(slots.get("source") or "")
    text = read_source(path)
    types = unit_types()
    version = getattr(_ctx, "version", "?")
    by = f"{NAME} {version}"
    # 1 · the fence of the round: on the node POST /v1/ask/jobs, offline its equivalent
    job = em.ai.job(f"{by} — {os.path.basename(path)}", max_calls=2, max_tokens=20000)
    # 2 · the question, with the schema of the answer
    got = em.ai.ask(text, role="sheet_and_commands", system=SYSTEM,
                    context={"source": os.path.basename(path), "allowed_types": types},
                    job=job, json_schema=answer_schema(types))
    rows = [u for u in got["answer"].get("units") or [] if str(u.get("name") or "").strip()]
    # 3 · the rows into the graph: a proposal in a room, a step otherwise
    proposal = bool(em.ai.room)
    lang = (em.host.current().language() or "en")[:2]
    title = {"it": "Unità proposte da un modello", "en": "Units proposed by a model"}.get(lang, "Units proposed by a model")
    label = f"{title} · {os.path.basename(path)} ({by})"
    have_after = AFTER in em.catalogs.edge_types()
    ids: Dict[str, str] = {}
    with em.write(label, volatile=proposal) as tx:
        for u in rows:
            name = str(u["name"]).strip()
            desc = str(u.get("description") or "").strip()
            # the provenance in words too (the DTC carries it in data): who proposed it
            note = f"[{got['attribution']} · {got['call_ref']}]"
            ids[name] = tx.add_node(str(u["type"]), name, description=f"{desc} {note}".strip())
        if have_after:
            for u in rows:
                for below in u.get("after") or []:
                    below = str(below).strip()
                    if below in ids and below != str(u["name"]).strip():
                        tx.add_edge(ids[str(u["name"]).strip()], AFTER, ids[below])
    return {"source": os.path.basename(path), "units": len(rows), "proposal": proposal,
            "answered_by": got["answered_by"], "call_ref": got["call_ref"], "warning": got["warning"],
            "where": got.get("where"), "job": job.get("id"),
            "written": bool(tx.result and getattr(tx.result, "applied", True))}


def setup(ctx: Any) -> None:
    global _ctx
    _ctx = ctx
    ctx.command("stratiminer.skeleton.extract", extract)


def teardown(ctx: Any) -> None:
    global _ctx
    _ctx = None


plugin = type("Plugin", (), {"setup": staticmethod(setup), "teardown": staticmethod(teardown)})
