"""EMBARGO (MICRO-SEG30, E.D. 22 Nov 2026) · the ``em.app`` APIs of the functions
under embargo — EMStudio LAB only.

The embargo is of the BUILD, not of the code: this file is in the public
repository, and the community sidecar does not contain it
(``apps/desktop/build-bridge.sh`` passes ``--exclude-module em_py_lab`` unless
``EM_LAB=1``; the release guard ``frontend/scripts/embargo-guard.mjs`` looks
for this module's name in the binary). In the bridge of the dev stack it is
importable, and still nothing attaches unless the PAGE — whose build decides —
lists the function as ``embargo`` and on (``Session.features``, sent by
``features.ts featuresWire``): a community page never does.

An API is registered with its function's id and the attribute it takes on
``em.app``::

    @lab_api("functional-matrix", "functional_matrix")
    class FunctionalMatrix:
        def __init__(self, app): ...

PUBLISHING a function moves its API out of here, into ``em_py.EMStudioApp``.
"""
from __future__ import annotations

from typing import Any, Callable, Dict, Tuple

#: what the release guard looks for in a binary, besides the module's name
SENTINEL = "em-embargo:em.app"

#: attribute on em.app → (the function's id in features.ts, factory(app) → object)
APIS: Dict[str, Tuple[str, Callable[[Any], Any]]] = {}


def lab_api(feature_id: str, name: str) -> Callable[[Callable[[Any], Any]], Callable[[Any], Any]]:
    """Register ``factory`` as ``em.app.<name>`` for the function ``feature_id``."""
    def deco(factory: Callable[[Any], Any]) -> Callable[[Any], Any]:
        APIS[name] = (feature_id, factory)
        return factory
    return deco


def attach(app: Any, name: str) -> Any:
    """``em.app.<name>`` if it is an embargo API whose function the page lists
    as ``embargo`` and on; else None."""
    entry = APIS.get(name)
    if entry is None:
        return None
    feature_id, factory = entry
    for f in app.features():
        if f.get("id") == feature_id and f.get("state") == "embargo" and f.get("on"):
            return factory(app)
    return None


# ── MICRO-MF01 · the Functional Matrix ───────────────────────────────────────
#
# The page's «Matrix funzionale» (frontend/src/functional-matrix.ts) asks the
# bridge what to draw: ``POST /functional-matrix`` with ``{doc, lanes?, lang?}``
# → s3Dgraphy's ``functional_matrix.functional_matrix`` (lanes, braces,
# instances, readers, the changed_from chain, coherence, the cards «how we
# know it»). Computed, never written. The route lives HERE, so the community
# sidecar — which does not contain this module — has no such route (404), and
# the page of the community build never asks it (featureOn is off there).

def functional_matrix_answer(body: Dict[str, Any]) -> Tuple[int, Dict[str, Any]]:
    """``{doc, lanes?, lang?}`` → ``(status, answer)``."""
    try:
        from s3dgraphy import api  # noqa: PLC0415 — the bridge's s3Dgraphy
        from s3dgraphy import functional_matrix as FM  # noqa: PLC0415
    except ImportError as exc:
        return 501, {"ok": False, "error": f"this s3dgraphy has no functional_matrix: {exc}"}
    doc = body.get("doc")
    if not isinstance(doc, dict):
        return 400, {"ok": False, "error": "doc (an em.json) is required"}
    lanes = body.get("lanes")
    lang = "it" if str(body.get("lang") or "en").lower().startswith("it") else "en"
    graph, warnings = api.load_emjson(doc)
    # MICRO-PT8 · the steps of the transitive order (relations_depth) and the
    # scene's CRS the declared representations are carried into — asked of an
    # s3Dgraphy that knows them, else the answer of before
    import inspect  # noqa: PLC0415
    kw: Dict[str, Any] = {}
    params = inspect.signature(FM.functional_matrix).parameters
    if "relations_depth" in params and body.get("relations_depth"):
        try:
            kw["relations_depth"] = max(1, int(body.get("relations_depth")))
        except (TypeError, ValueError):
            pass
    if "scene_crs" in params and body.get("scene_crs"):
        kw["scene_crs"] = str(body.get("scene_crs"))
    out = FM.functional_matrix(graph, lanes=lanes if isinstance(lanes, list) and lanes else None, lang=lang, **kw)
    # MICRO-PT43 · the CROWN of the works (s3Dgraphy heritage.crowned_works,
    # computed, never written): the Palimpsest and the Matrix draw the HC1
    # glyph on them, the HDT filter keeps only them. Absent with an s3Dgraphy
    # older than PT42.
    out["crowned"] = crowned_summary(graph)
    out["ok"] = True
    out["warnings"] = [w for w in warnings if "functional" in str(w).lower()]
    return 200, out


def crowned_summary(graph: Any) -> Any:
    """``[{work, kinds}]`` — the crowned works and the natures of the
    valuations in force that crown them; None when this s3Dgraphy has no
    ``heritage`` (older than MICRO-PT42)."""
    try:
        from s3dgraphy import heritage as HE  # noqa: PLC0415
    except ImportError:
        return None
    out = []
    for c in HE.crowned_works(graph):
        live = set(c["in_force"])
        kinds = sorted({v["kind"] for v in c["valuations"] if v["id"] in live and v["kind"]})
        out.append({"work": c["work"], "kinds": kinds})
    return out


def _functional_matrix_route(handler: Any, route: str, raw: bytes) -> None:
    import json  # noqa: PLC0415
    try:
        body = json.loads(raw.decode("utf-8")) if raw else {}
    except Exception as exc:  # noqa: BLE001
        handler._fail(400, f"bad JSON: {exc}")
        return
    try:
        status, out = functional_matrix_answer(body if isinstance(body, dict) else {})
    except Exception as exc:  # pragma: no cover — surface to the UI
        import traceback  # noqa: PLC0415
        traceback.print_exc()
        status, out = 500, {"ok": False, "error": f"functional matrix failed: {exc}"}
    handler._json(out, status)


# ── MICRO-MF03 · the Landscape Matrix and the semantic zoom ─────────────────
#
# ``POST /landscape-matrix`` → s3Dgraphy's ``functional_zoom``: the page sends
# the LANDSCAPE's graph (its em.json with the header: the composition and the
# bonds graph ↔ site are there), the lanes (the container's horizons, newest
# first), the graphs it has open (fresher than their files) and the path of
# the landscape file on disk (a cited graph not open is read from its
# composition path, relative to it). ``mode: identities`` answers step 2 of
# the zoom for ONE graph no landscape binds. Computed, never written.

def landscape_matrix_answer(body: Dict[str, Any]) -> Tuple[int, Dict[str, Any]]:
    """``{mode?, landscape | graph, lanes?, sources?, base?, sites?, focus?,
    lang?}`` → ``(status, answer)``."""
    import os  # noqa: PLC0415
    try:
        from s3dgraphy import api  # noqa: PLC0415
        from s3dgraphy import functional_zoom as Z  # noqa: PLC0415
    except ImportError as exc:
        return 501, {"ok": False, "error": f"this s3dgraphy has no functional_zoom: {exc}"}
    lang = "it" if str(body.get("lang") or "en").lower().startswith("it") else "en"
    lanes = body.get("lanes") if isinstance(body.get("lanes"), list) else None
    if body.get("mode") == "observations":
        # MICRO-PT34 · the Landscape Matrix of a STUDY (no landscape file): the
        # graph read as its own landscape — its UT and −UT (and its works, the
        # handles) by lane; the lanes the page's, else the graph's epochs (so a
        # drop on a lane is «Move here»: has_first_epoch)
        doc = body.get("graph")
        if not isinstance(doc, dict):
            return 400, {"ok": False, "error": "graph (an em.json) is required"}
        graph, _w = api.load_emjson(doc)
        if not lanes:
            from s3dgraphy.functional_matrix import matrix_lanes  # noqa: PLC0415
            lanes = [dict(ln) for ln in matrix_lanes(graph, None)]
        out = Z.landscape_view(graph, header={}, lanes=lanes, sources=[], base_dir=None,
                               read_missing=False, lang=lang)
        # the frame of the question: the districts (the trays) of the graph
        from s3dgraphy import landscape as LS  # noqa: PLC0415
        out["districts"] = [{"id": n.node_id, "name": n.name,
                             "kind": (getattr(n, "data", None) or {}).get("district_kind")}
                            for n in LS.landscape_units_of(graph) if LS.kind_of(n) == "district"]
        out["types"] = {r["id"]: getattr(graph.find_node_by_id(r["id"]), "node_type", None) for r in out["rows"]}
        out["ok"] = True
        return 200, out
    if body.get("mode") == "identities":
        doc = body.get("graph")
        if not isinstance(doc, dict):
            return 400, {"ok": False, "error": "graph (an em.json) is required"}
        graph, _w = api.load_emjson(doc)
        out = Z.identities_view(graph, lanes=lanes or None, lang=lang)
        out["ok"] = True
        return 200, out
    doc = body.get("landscape")
    if not isinstance(doc, dict):
        return 400, {"ok": False, "error": "landscape (an em.json) is required"}
    landscape, _w = api.load_emjson(doc)
    sources = []
    for item in body.get("sources") or []:
        sdoc = item.get("doc") if isinstance(item, dict) else None
        if isinstance(sdoc, dict):
            g, _sw = api.load_emjson(sdoc)
            sources.append((str(item.get("origin") or "open"), g))
    base = body.get("base")
    base_dir = os.path.dirname(base) if isinstance(base, str) and base else None
    sites = body.get("sites") if isinstance(body.get("sites"), list) else None
    out = Z.landscape_view(landscape, header=doc.get("header") or {}, lanes=lanes or [],
                           sources=sources, sites=sites, focus=body.get("focus"),
                           base_dir=base_dir, read_missing=base_dir is not None, lang=lang)
    out["ok"] = True
    return 200, out


def _landscape_matrix_route(handler: Any, route: str, raw: bytes) -> None:
    import json  # noqa: PLC0415
    try:
        body = json.loads(raw.decode("utf-8")) if raw else {}
    except Exception as exc:  # noqa: BLE001
        handler._fail(400, f"bad JSON: {exc}")
        return
    try:
        status, out = landscape_matrix_answer(body if isinstance(body, dict) else {})
    except Exception as exc:  # pragma: no cover — surface to the UI
        import traceback  # noqa: PLC0415
        traceback.print_exc()
        status, out = 500, {"ok": False, "error": f"landscape matrix failed: {exc}"}
    handler._json(out, status)


# ── MICRO-MF04 · the Cube: the real footprints stacked by horizon ───────────
#
# ``POST /landscape-cube`` → s3Dgraphy's ``functional_cube``. ``mode
# building`` (default): the ACTIVE graph (``doc``) and the path of its file
# (``base``: its proxies are read beside it, ``proxies/<unit>.glb``), the lanes
# the Matrix reads by → ``cube_view`` with the LOD0 footprints computed from
# the proxies (``gis.proxy_footprint``, cached by the file's signature in the
# bridge's process). ``mode landscape``: as ``/landscape-matrix`` (the
# landscape's graph with its header, the open sources, ``base``) →
# ``landscape_cube``: the presences of the handles, symbols for the others.
# Every path passes through the bridge's sandbox (``_geo_inside``: inside the
# served roots); only ``.glb`` files are read. Computed, never written.

def landscape_cube_answer(body: Dict[str, Any], inside: Any = None) -> Tuple[int, Dict[str, Any]]:
    """``{mode?, doc | landscape, base?, lanes?, sources?, lang?}`` →
    ``(status, answer)``."""
    import os  # noqa: PLC0415
    try:
        from s3dgraphy import api  # noqa: PLC0415
        from s3dgraphy import functional_cube as CU  # noqa: PLC0415
        from s3dgraphy.gis import proxy_footprint as PF  # noqa: PLC0415
    except ImportError as exc:
        return 501, {"ok": False, "error": f"this s3dgraphy has no functional_cube: {exc}"}
    lang = "it" if str(body.get("lang") or "en").lower().startswith("it") else "en"
    lanes = body.get("lanes") if isinstance(body.get("lanes"), list) and body.get("lanes") else None
    base = body.get("base")
    base_dir = os.path.dirname(base) if isinstance(base, str) and base else None
    if base_dir and inside is not None:
        base_dir = inside(base_dir)
    if body.get("mode") == "landscape":
        doc = body.get("landscape")
        if not isinstance(doc, dict):
            return 400, {"ok": False, "error": "landscape (an em.json) is required"}
        landscape, _w = api.load_emjson(doc)
        sources, dirs = [], {}
        for item in body.get("sources") or []:
            sdoc = item.get("doc") if isinstance(item, dict) else None
            if isinstance(sdoc, dict):
                g, _sw = api.load_emjson(sdoc)
                sources.append((str(item.get("origin") or "open"), g))
                p = item.get("path")
                if isinstance(p, str) and p:
                    d = os.path.dirname(p)
                    dirs[g.graph_id] = inside(d) if inside is not None else d
        out = CU.landscape_cube(landscape, header=doc.get("header") or {}, lanes=lanes or [],
                                sources=sources, base_dir=base_dir, read_missing=base_dir is not None,
                                proxy_dirs=dirs, lang=lang)
        out["ok"] = True
        return 200, out
    doc = body.get("doc")
    if not isinstance(doc, dict):
        return 400, {"ok": False, "error": "doc (an em.json) is required"}
    graph, _w = api.load_emjson(doc)
    fps = PF.proxy_footprints(graph, base_dir, inside=inside) if base_dir else {}
    # MICRO-MF07 · the layer «RM»: the models of each epoch in plan (.glb /
    # .gltf bounds, beside the em.json, through the same sandbox); an older
    # s3Dgraphy without rm_footprints still answers the other three layers
    rms, unread = ({}, [])
    if base_dir and hasattr(PF, "rm_footprints"):
        try:
            rms, unread = PF.rm_footprints(graph, base_dir, inside=inside)
        except Exception:  # noqa: BLE001 — the RM layer is said empty, the cube still answers
            rms, unread = ({}, [])
    try:
        out = CU.cube_view(graph, proxy_footprints=fps, lanes=lanes, lang=lang,
                           rm_footprints=rms, rm_unread=unread)
    except TypeError:  # s3Dgraphy before MF07
        out = CU.cube_view(graph, proxy_footprints=fps, lanes=lanes, lang=lang)
    out["ok"] = True
    out["proxies"] = {"folder": base_dir, "read": len(fps),
                      "stale": sorted(u for u, f in fps.items() if f.get("stale"))}
    out["models"] = {"read": len(rms), "unread": len(unread)}
    return 200, out


def _landscape_cube_route(handler: Any, route: str, raw: bytes) -> None:
    import json  # noqa: PLC0415
    try:
        body = json.loads(raw.decode("utf-8")) if raw else {}
    except Exception as exc:  # noqa: BLE001
        handler._fail(400, f"bad JSON: {exc}")
        return
    try:
        status, out = landscape_cube_answer(body if isinstance(body, dict) else {},
                                            inside=getattr(handler, "_geo_inside", None))
    except Exception as exc:  # pragma: no cover — surface to the UI
        import traceback  # noqa: PLC0415
        traceback.print_exc()
        status, out = 500, {"ok": False, "error": f"cube failed: {exc}"}
    handler._json(out, status)


# ── MICRO-MF07 · the proposals of functional units ──────────────────────────
#
# ``POST /functional-proposals`` → s3Dgraphy's ``functional_proposals``.
# ``mode activities`` (default): one brace per activity, deterministic.
# ``mode ai``: the briefing (``ai_context``: the units — the selection when
# ``units`` is given —, their descriptions, activities, first epochs, the
# nearness of their footprints read from the proxies beside ``base``, the
# Narrative's prose, the identities of the Landscape Matrix the page sends)
# goes to the model the AI drafts of the Narrative use (``llm_provider``:
# ``provider`` / ``model`` of the request, the key in the bridge's memory); the
# reply is read by ``parse_ai_reply`` (only what the graph can hold). Nothing
# is written: the page writes an ACCEPTED proposal, with its paradata. 501 =
# the AI is not configured (no key): the page says it and keeps «from the
# activities».

def area_proposals(graph: Any, lang: str = "en") -> Dict[str, Any]:
    """MICRO-PT47 · the PROPOSALS BY AREA (s3Dgraphy ``pattern_representation.
    propose_members_by_area``, MICRO-PT46): for every work with an AREAL
    (declared, or derived from three places or more), the works that fall
    inside it and are not nested in it yet. Never written: the page accepts
    them one by one (``is_in_functional_unit``, member → container).
    ``{area: [{key, member, member_name, container, container_name, scale,
    relation, representation, why}], area_straddling: [...], area_engine}``;
    an older s3dgraphy (no ``propose_members_by_area``) answers ``area: None``."""
    try:
        from s3dgraphy import functional_units as FU  # noqa: PLC0415
        from s3dgraphy import pattern_representation as PR  # noqa: PLC0415
    except ImportError:
        return {"area": None}
    if not hasattr(PR, "propose_members_by_area"):
        return {"area": None}
    out: list = []
    straddling: list = []
    engine = None
    for fu in FU.functional_units_of(graph):
        try:
            got = PR.propose_members_by_area(graph, fu.node_id, lang=lang)
        except Exception:  # noqa: BLE001 — no areal (a point, nothing): nothing to propose
            continue
        engine = engine or got.get("engine")
        for p in got.get("proposals", []):
            out.append({**p, "key": f"area:{p['member']}>{p['container']}"})
        for s in got.get("straddling", []):
            straddling.append({**s, "container": fu.node_id, "container_name": fu.name})
    # a work inside several areals (the temple in the town AND in the
    # province) is proposed in the NARROWEST one only — nesting it there puts
    # it in the wider ones by containment; the others are said (`also`)
    rank = {fu.node_id: FU.scale_rank(FU.scale_of(fu)) for fu in FU.functional_units_of(graph)}
    best: Dict[str, Dict[str, Any]] = {}
    for p in out:
        r = rank.get(p["container"])
        cur = best.get(p["member"])
        if cur is None or (r if r is not None else -1) > (rank.get(cur["container"]) if rank.get(cur["container"]) is not None else -1):
            best[p["member"]] = p
    kept = []
    for p in out:
        if best.get(p["member"]) is not p:
            continue
        also = [q["container_name"] for q in out if q["member"] == p["member"] and q is not p]
        kept.append({**p, "also": also})
    return {"area": kept, "area_straddling": straddling, "area_engine": engine}


def functional_proposals_answer(body: Dict[str, Any], inside: Any = None) -> Tuple[int, Dict[str, Any]]:
    """``{mode?, doc, base?, lanes?, units?, identities?, provider?, model?,
    instruction?, date?, lang?}`` → ``(status, answer)``."""
    import os  # noqa: PLC0415
    try:
        from s3dgraphy import api  # noqa: PLC0415
        from s3dgraphy import functional_proposals as FP  # noqa: PLC0415
    except ImportError as exc:
        return 501, {"ok": False, "error": f"this s3dgraphy has no functional_proposals: {exc}"}
    doc = body.get("doc")
    if not isinstance(doc, dict):
        return 400, {"ok": False, "error": "doc (an em.json) is required"}
    lang = "it" if str(body.get("lang") or "en").lower().startswith("it") else "en"
    lanes = body.get("lanes") if isinstance(body.get("lanes"), list) and body.get("lanes") else None
    graph, _w = api.load_emjson(doc)
    if body.get("mode", "activities") != "ai":
        return 200, {"ok": True, "mode": "activities",
                     "proposals": FP.from_activities(graph, lanes=lanes, lang=lang),
                     **area_proposals(graph, lang)}
    try:
        import pathlib  # noqa: PLC0415
        import sys  # noqa: PLC0415
        here = str(pathlib.Path(__file__).resolve().parent)
        if here not in sys.path:
            sys.path.insert(0, here)
        from llm_provider import LLMError, get_provider  # noqa: PLC0415
    except ImportError as exc:
        return 501, {"ok": False, "error": f"LLM seam unavailable: {exc}"}
    fps: Dict[str, Any] = {}
    base = body.get("base")
    base_dir = os.path.dirname(base) if isinstance(base, str) and base else None
    if base_dir and inside is not None:
        base_dir = inside(base_dir)
    if base_dir:
        try:
            from s3dgraphy import functional_cube as CU  # noqa: PLC0415
            from s3dgraphy.gis import proxy_footprint as PF  # noqa: PLC0415
            fps = CU.unit_footprints(graph, PF.proxy_footprints(graph, base_dir, inside=inside))
        except Exception:  # noqa: BLE001 — without footprints the briefing says no nearness
            fps = {}
    units = body.get("units") if isinstance(body.get("units"), list) and body.get("units") else None
    idents = body.get("identities") if isinstance(body.get("identities"), list) else None
    context = FP.ai_context(graph, units=units, footprints=fps, identities=idents, lanes=lanes, lang=lang)
    prompt = FP.build_ai_prompt(context, str(body.get("instruction") or ""))
    try:
        opts = {"max_tokens": 4000}
        if str(body.get("model") or "").strip():
            opts["model"] = str(body["model"]).strip()
        provider = get_provider(body.get("provider"), **opts)
        text = provider.generate(FP.AI_SYSTEM_PROMPT, prompt, context)
    except LLMError as exc:
        return exc.status, {"ok": False, "error": str(exc)}
    except TypeError:
        provider = get_provider(body.get("provider"))
        text = provider.generate(FP.AI_SYSTEM_PROMPT, prompt, context)
    except Exception as exc:  # noqa: BLE001
        return 502, {"ok": False, "error": f"the model failed: {exc}"}
    model = getattr(provider, "model", "") or provider.name
    try:
        read = FP.parse_ai_reply(graph, text, lanes=lanes, model=model,
                                 date=str(body.get("date") or "") or None, lang=lang)
    except ValueError as exc:
        return 502, {"ok": False, "error": f"the model's reply could not be read: {exc}"}
    return 200, {"ok": True, "mode": "ai", "provider": provider.name, "model": model,
                 "scope": context["scope"], "sent": {"units": len(context["units"]),
                                                     "activities": len(context["activities"]),
                                                     "narrative_chars": len(context["narrative"]),
                                                     "identities": len(context["identities"]),
                                                     "footprints": sum(1 for u in context["units"] if u.get("footprint"))},
                 **read}


def _functional_proposals_route(handler: Any, route: str, raw: bytes) -> None:
    import json  # noqa: PLC0415
    try:
        body = json.loads(raw.decode("utf-8")) if raw else {}
    except Exception as exc:  # noqa: BLE001
        handler._fail(400, f"bad JSON: {exc}")
        return
    try:
        status, out = functional_proposals_answer(body if isinstance(body, dict) else {},
                                                  inside=getattr(handler, "_geo_inside", None))
    except Exception as exc:  # pragma: no cover — surface to the UI
        import traceback  # noqa: PLC0415
        traceback.print_exc()
        status, out = 500, {"ok": False, "error": f"proposals failed: {exc}"}
    handler._json(out, status)


# ── MICRO-PT34 · «Read as…»: a free geometry becomes an observation or an extent ─
#
# ``POST /read-as {doc, doc_path?, kind: UT|UT0|district, name, wkt, epoch?,
# source?, district_kind?}`` → a NEW landscape unit of the datamodel
# (s3Dgraphy ``landscape.add_topographic_unit`` / ``add_negative_topographic_unit``
# / ``add_district``), the geometry its representation: the quale footprint
# (``gis.footprint.write_footprint``, a vector: the boundaries are vectors), its
# source the document chosen; its first epoch (``has_first_epoch``) when given.
# The work is not here: it is ``/graph/pattern-from-geometry`` (MICRO-PT8).
# One delta, one undo step. Nothing new in the grammar.

READ_AS_KINDS = ("UT", "UT0", "district")


def read_as_answer(handler: Any, body: Dict[str, Any]) -> Tuple[int, Dict[str, Any]]:
    try:
        from s3dgraphy import landscape as LS  # noqa: PLC0415
        from s3dgraphy.gis import footprint as FP  # noqa: PLC0415
    except ImportError as exc:
        return 501, {"ok": False, "error": f"this s3dgraphy has no landscape units: {exc}"}
    kind = str(body.get("kind") or "")
    if kind not in READ_AS_KINDS:
        return 400, {"ok": False, "error": f"kind must be one of {', '.join(READ_AS_KINDS)}"}
    if not isinstance(body.get("doc"), dict):
        return 400, {"ok": False, "error": "doc (an em.json) is required"}
    wkt = str(body.get("wkt") or "")
    if not wkt:
        return 400, {"ok": False, "error": "wkt (the geometry) is required"}
    name = str(body.get("name") or "").strip() or kind
    graph, _folder = handler._graph_of(body)
    epoch = str(body.get("epoch") or "") or None
    if epoch and getattr(graph.find_node_by_id(epoch), "node_type", None) != "EpochNode":
        return 422, {"ok": False, "error": f"{epoch!r} is not an epoch of this graph"}
    source = str(body.get("source") or "") or None
    if source and graph.find_node_by_id(source) is None:
        return 422, {"ok": False, "error": f"{source!r} is not a node of this graph"}

    def write() -> Dict[str, Any]:
        if kind == "UT":
            node = LS.add_topographic_unit(graph, name)
        elif kind == "UT0":
            node = LS.add_negative_topographic_unit(graph, name)
        else:
            node = LS.add_district(graph, name, district_kind=body.get("district_kind") or None)
        fp = FP.write_footprint(graph, node.node_id, wkt, sources=[source] if source else (),
                                method="sketch", note="Footprint drawn in EMStudio's Space and read as this unit")
        if epoch:
            graph.add_edge(f"{node.node_id}__has_first_epoch__{epoch}", node.node_id, epoch, "has_first_epoch")
        return {"id": node.node_id, "node_type": node.node_type, "footprint": fp.get("property_id")}

    try:
        got, delta = handler._gis_delta(graph, write)
    except (FP.FootprintRefused, ValueError, KeyError) as exc:
        return 422, {"ok": False, "error": str(exc)}
    return 200, {"ok": True, **got, "delta": delta}


def _read_as_route(handler: Any, route: str, raw: bytes) -> None:
    import json  # noqa: PLC0415
    try:
        body = json.loads(raw.decode("utf-8")) if raw else {}
    except Exception as exc:  # noqa: BLE001
        handler._fail(400, f"bad JSON: {exc}")
        return
    try:
        status, out = read_as_answer(handler, body if isinstance(body, dict) else {})
    except Exception as exc:  # pragma: no cover — surface to the UI
        import traceback  # noqa: PLC0415
        traceback.print_exc()
        status, out = 500, {"ok": False, "error": f"read as failed: {exc}"}
    handler._json(out, status)


# ── MICRO-PT43 · the HDT panel and the objects of the study ──────────────────
#
# ``POST /heritage`` with ``{doc, work?, lang?}`` → what EMStudio's HDT panel
# and the Study setup show (s3Dgraphy ``heritage``, MICRO-PT42/PT43): every
# work with its crown, its valuations (with who wrote them and the source of
# their dates) and its twins; HP3 derived; the coherence of the crown; the
# objects the study declares (HP23 main, HP26 specific) and the candidates
# the graph proposes; with ``work``, how its HDT stands towards the others
# (identities on the same object, part of, came before in the same place).
# Computed, never written: the page writes the nodes and edges through its
# store, one undo step per gesture.

def _names_out(graph: Any, nid: str, edge_type: str) -> list:
    out = []
    for e in graph.edges:
        if e.edge_source == nid and e.edge_type == edge_type:
            n = graph.find_node_by_id(e.edge_target)
            out.append({"id": e.edge_target, "name": (getattr(n, "name", None) or e.edge_target)})
    return out


def _date_sources(graph: Any, owner: str) -> list:
    """The documents the DATES of an act are read from: its
    ``absolute_time_start`` / ``_end`` properties → ``has_data_provenance`` →
    extractor (or combiner → ``combines`` → extractor) → ``extracted_from``."""
    out: list = []
    seen = set()
    for p in _names_out(graph, owner, "has_property"):
        todo = [x["id"] for x in _names_out(graph, p["id"], "has_data_provenance")]
        while todo:
            cur = todo.pop(0)
            if cur in seen:
                continue
            seen.add(cur)
            todo += [x["id"] for x in _names_out(graph, cur, "combines")]
            for d in _names_out(graph, cur, "extracted_from"):
                if d["id"] not in [o["id"] for o in out]:
                    out.append(d)
    return out


def heritage_answer(body: Dict[str, Any]) -> Tuple[int, Dict[str, Any]]:
    """``{doc, work?, lang?}`` → ``(status, answer)``."""
    try:
        from s3dgraphy import api  # noqa: PLC0415
        from s3dgraphy import functional_units as FU  # noqa: PLC0415
        from s3dgraphy import heritage as HE  # noqa: PLC0415
    except ImportError as exc:
        return 501, {"ok": False, "error": f"this s3dgraphy has no heritage: {exc}"}
    doc = body.get("doc")
    if not isinstance(doc, dict):
        return 400, {"ok": False, "error": "doc (an em.json) is required"}
    lang = "it" if str(body.get("lang") or "en").lower().startswith("it") else "en"
    graph, _warnings = api.load_emjson(doc)
    crowned = {c["work"]: c for c in HE.crowned_works(graph)}
    twins = getattr(HE, "twins_of", None)
    works = []
    ident = getattr(HE, "identifications", None)
    for fu in FU.functional_units_of(graph):
        # MICRO-PT45 · the valuations of an HC1 identified with the work are the
        # work's too (their record says `via`); older s3dgraphy: the work's own
        try:
            recs = HE.valuations_of(graph, fu.node_id, identified=True)
        except TypeError:
            recs = HE.valuations_of(graph, fu.node_id)
        for r in recs:
            r["authors"] = _names_out(graph, r["id"], "has_author")
            r["sources"] = _date_sources(graph, r["id"])
            for act in r["initiated_by"] + r["terminated_by"]:
                act["sources"] = _date_sources(graph, act["id"])
        works.append({"id": fu.node_id, "name": fu.name, "scale": FU.scale_of(fu),
                      "crowned": fu.node_id in crowned,
                      "in_force": (crowned.get(fu.node_id) or {}).get("in_force", []),
                      "valuations": recs,
                      "identified": ident(graph, work_id=fu.node_id) if ident else [],
                      "twins": twins(graph, fu.node_id) if twins else []})
    out: Dict[str, Any] = {
        "ok": True, "works": works,
        "components": HE.hdt_components(graph),
        "coherence": HE.heritage_coherence(graph, lang=lang),
    }
    if hasattr(HE, "study_objects"):
        out["study"] = HE.study_objects(graph)
        out["candidates"] = HE.study_candidates(graph)
    work = str(body.get("work") or "")
    if work and hasattr(HE, "hdt_neighbours"):
        try:
            out["neighbours"] = HE.hdt_neighbours(graph, work)
        except KeyError as exc:
            return 422, {"ok": False, "error": str(exc)}
    return 200, out


def _heritage_route(handler: Any, route: str, raw: bytes) -> None:
    import json  # noqa: PLC0415
    try:
        body = json.loads(raw.decode("utf-8")) if raw else {}
    except Exception as exc:  # noqa: BLE001
        handler._fail(400, f"bad JSON: {exc}")
        return
    try:
        status, out = heritage_answer(body if isinstance(body, dict) else {})
    except Exception as exc:  # pragma: no cover — surface to the UI
        import traceback  # noqa: PLC0415
        traceback.print_exc()
        status, out = 500, {"ok": False, "error": f"heritage failed: {exc}"}
    handler._json(out, status)


# ── MICRO-PT52 · an HDT on its own ──────────────────────────────────────────
#
# ``POST /hdt-view`` with ``{doc, target?, lang?}`` → the HDT-O view of one HC1
# (s3Dgraphy ``heritage.hdt_view``): the valuations with who wrote them and
# the source of their dates, the crown, the declarations, the twins, the
# identifications, the studies, HP3 — and the RING of nodes and edges the page
# keeps when it cuts a light document out of a study. ``only`` says whether the
# document is already an HDT on its own (``heritage.hdt_only``). Computed,
# never written.

def hdt_view_answer(body: Dict[str, Any]) -> Tuple[int, Dict[str, Any]]:
    """``{doc, target?, lang?}`` → ``(status, answer)``."""
    try:
        from s3dgraphy import api  # noqa: PLC0415
        from s3dgraphy import heritage as HE  # noqa: PLC0415
    except ImportError as exc:
        return 501, {"ok": False, "error": f"this s3dgraphy has no heritage: {exc}"}
    if not hasattr(HE, "hdt_view"):
        return 501, {"ok": False, "error": "this s3dgraphy has no heritage.hdt_view (older than MICRO-PT52)"}
    doc = body.get("doc")
    if not isinstance(doc, dict):
        return 400, {"ok": False, "error": "doc (an em.json) is required"}
    graph, _warnings = api.load_emjson(doc)
    only = HE.hdt_only(graph)
    target = str(body.get("target") or "") or only["centre"]
    if not target:
        return 200, {"ok": True, "only": False, "centre": None, "view": None,
                     "outside": len(only["outside"])}
    try:
        view = HE.hdt_view(graph, target)
    except KeyError as exc:
        return 422, {"ok": False, "error": str(exc)}
    for r in view["valuations"]:
        r["authors"] = _names_out(graph, r["id"], "has_author")
        r["sources"] = _date_sources(graph, r["id"])
        for act in r["initiated_by"] + r["terminated_by"]:
            act["sources"] = _date_sources(graph, act["id"])
    return 200, {"ok": True, "only": only["only"], "centre": target, "view": view,
                 "outside": len(only["outside"])}


def _hdt_view_route(handler: Any, route: str, raw: bytes) -> None:
    import json  # noqa: PLC0415
    try:
        body = json.loads(raw.decode("utf-8")) if raw else {}
    except Exception as exc:  # noqa: BLE001
        handler._fail(400, f"bad JSON: {exc}")
        return
    try:
        status, out = hdt_view_answer(body if isinstance(body, dict) else {})
    except Exception as exc:  # pragma: no cover — surface to the UI
        import traceback  # noqa: PLC0415
        traceback.print_exc()
        status, out = 500, {"ok": False, "error": f"hdt view failed: {exc}"}
    handler._json(out, status)


# ── MICRO-PT47 · the literature of a work ───────────────────────────────────
#
# ``POST /work-bibliography`` with ``{doc, work}`` → what the Inspector of a
# work shows (s3Dgraphy ``bibliography``, MICRO-PT46): its own entries with
# the annotation on the bond, the entries INHERITED from the works that
# contain it (the nearest first, with the path: the temple from the town, the
# town from the province), and the CASCADING view from the highest work that
# contains it (``bibliography_tree``). Computed, never written.

def work_bibliography_answer(body: Dict[str, Any]) -> Tuple[int, Dict[str, Any]]:
    """``{doc, work}`` → ``(status, answer)``."""
    try:
        from s3dgraphy import api  # noqa: PLC0415
        from s3dgraphy import bibliography as BI  # noqa: PLC0415
    except ImportError as exc:
        return 501, {"ok": False, "error": f"this s3dgraphy has no bibliography: {exc}"}
    doc = body.get("doc")
    if not isinstance(doc, dict):
        return 400, {"ok": False, "error": "doc (an em.json) is required"}
    work = str(body.get("work") or "")
    graph, _warnings = api.load_emjson(doc)
    try:
        inherited = BI.inherited_bibliography(graph, work)
    except KeyError as exc:
        return 422, {"ok": False, "error": str(exc)}
    ancestors = BI.ancestors(graph, work)
    # the root of the cascade: the farthest container (the first of the
    # deepest, in the order s3Dgraphy climbs), else the work itself
    root = max(ancestors, key=lambda a: a["depth"])["id"] if ancestors else work
    return 200, {"ok": True, "work": work, "own": BI.bibliography(graph, work),
                 "inherited": inherited, "ancestors": ancestors, "root": root,
                 "tree": BI.bibliography_tree(graph, root)}


def _work_bibliography_route(handler: Any, route: str, raw: bytes) -> None:
    import json  # noqa: PLC0415
    try:
        body = json.loads(raw.decode("utf-8")) if raw else {}
    except Exception as exc:  # noqa: BLE001
        handler._fail(400, f"bad JSON: {exc}")
        return
    try:
        status, out = work_bibliography_answer(body if isinstance(body, dict) else {})
    except Exception as exc:  # pragma: no cover — surface to the UI
        import traceback  # noqa: PLC0415
        traceback.print_exc()
        status, out = 500, {"ok": False, "error": f"bibliography failed: {exc}"}
    handler._json(out, status)


#: the bridge's POST routes this module adds (em_bridge.py merges them into
#: POST_ROUTES when this module is importable: the dev stack and the lab sidecar)
POST_ROUTES: Dict[str, Callable[[Any, str, bytes], None]] = {
    "/work-bibliography": _work_bibliography_route,
    "/functional-matrix": _functional_matrix_route,
    "/landscape-matrix": _landscape_matrix_route,
    "/landscape-cube": _landscape_cube_route,
    "/functional-proposals": _functional_proposals_route,
    "/read-as": _read_as_route,
    "/heritage": _heritage_route,
    "/hdt-view": _hdt_view_route,
}


@lab_api("landscape-matrix", "landscape_matrix")
class LandscapeMatrix:
    """``em.app.landscape_matrix`` — the Landscape Matrix from a script:
    ``em.app.landscape_matrix.compute(landscape_graph, header=…, lanes=…,
    sources=[…])`` answers what the page draws (s3Dgraphy
    ``functional_zoom.landscape_view``); ``bind(header, graph_id, site_id)``
    the header with the bond graph ↔ site (``functional_zoom.bind_site``)."""

    def __init__(self, app: Any) -> None:
        self._app = app

    def compute(self, landscape: Any, **kw: Any) -> Dict[str, Any]:
        from s3dgraphy import functional_zoom as Z  # noqa: PLC0415
        return Z.landscape_view(landscape, **kw)

    def bind(self, header: Any, graph_id: str, site_id: Any) -> Dict[str, Any]:
        from s3dgraphy import functional_zoom as Z  # noqa: PLC0415
        return Z.bind_site(header, graph_id, site_id)


@lab_api("landscape-cube", "landscape_cube")
class LandscapeCube:
    """``em.app.landscape_cube`` — the Cube from a script:
    ``em.app.landscape_cube.compute(graph, folder)`` answers what the page
    draws at the scale of the building (s3Dgraphy ``functional_cube.cube_view``
    with the footprints of the proxies beside ``folder``);
    ``footprints(graph, folder)`` the LOD0 footprints alone
    (``gis.proxy_footprint.proxy_footprints``)."""

    def __init__(self, app: Any) -> None:
        self._app = app

    def footprints(self, graph: Any, folder: str) -> Dict[str, Any]:
        from s3dgraphy.gis import proxy_footprint as PF  # noqa: PLC0415
        return PF.proxy_footprints(graph, folder)

    def compute(self, graph: Any, folder: Any = None, lanes: Any = None, lang: str = "en") -> Dict[str, Any]:
        from s3dgraphy import functional_cube as CU  # noqa: PLC0415
        return CU.cube_view(graph, proxy_footprints=self.footprints(graph, folder) if folder else {},
                            lanes=lanes, lang=lang)


@lab_api("functional-matrix", "functional_matrix")
class FunctionalMatrix:
    """``em.app.functional_matrix`` — the Functional Matrix from a script:
    ``em.app.functional_matrix.compute(graph, lang="it")`` answers what the
    page draws (s3Dgraphy ``functional_matrix.functional_matrix``)."""

    def __init__(self, app: Any) -> None:
        self._app = app

    def compute(self, graph: Any, lanes: Any = None, lang: str = "en") -> Dict[str, Any]:
        from s3dgraphy import functional_matrix as FM  # noqa: PLC0415
        return FM.functional_matrix(graph, lanes=lanes, lang=lang)
