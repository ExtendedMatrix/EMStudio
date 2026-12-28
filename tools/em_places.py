"""MICRO-LF3 · «Dove sono i file»: the bridge's half.

The rules are s3Dgraphy's (MICRO-LF1, ``s3dgraphy.places``): in how many
places each file is (``file_places``), first the fingerprint then the path
(``propose_relinks``), the list of a fixed version (``fixed_version_manifest``).
Nothing of them is ported here: this module only carries the question from the
page and trims the answer to what the window draws (``frontend/src/where-files.ts``
shapes it).

Routes (``POST``):

* ``/places/where`` ← ``{doc, em_json?, project_root?, folders?, room?, check?,
  relink?, onedrive_root?}`` → ``{ok, summary, files, places, checked_at, check,
  relink?, node?}``. ``check`` is ``declared`` (no disk touched: the window opens
  at once), ``size`` (one stat per file, the default) or ``bytes``. ``room`` is
  ``{base, room_id, token}``: the node is asked once for the whole list
  (``POST /v1/assets/held``, stratigraph-server MICRO-LF2 p.6), file by file with
  ``HEAD`` when the node is older; ``node`` says which.
* ``/places/pin-file`` ← ``{doc, em_json, dest_dir?, name?, note?, with_files?}``
  → ``{ok, em_json, manifest, sha256sums, rebased, files, not_here, changed}``.
  The version is written BESIDE the em.json by default; anywhere else, every
  relative locator is written again from the new folder, so its links stay
  right (the copies in ``old_versions/`` lost them all: LF1 measured 0 of 882).
  The list of its files with their fingerprints goes beside it.
"""

from __future__ import annotations

import datetime
import json
import os
import posixpath
import re
import time
import urllib.parse

#: the fields of a file the window draws (the rest of ``file_places`` stays here)
_FILE_KEYS = ("key", "sha256", "size", "class", "resources", "names", "count",
              "off_computer", "safe", "remakeable", "synced_only", "certainty", "note")
_PLACE_KEYS = ("id", "kind", "role", "where", "how", "verified_at", "off_computer",
               "counts", "synced", "path", "note", "mount")
_SCHEME = re.compile(r"^[a-zA-Z][a-zA-Z0-9+.-]*://")


def _graph_of(doc, project_root=None):
    """The study as s3Dgraphy reads it: always a container (a legacy one-graph
    document becomes a container of one, ``parse_container``)."""
    from s3dgraphy.container import parse_container
    return parse_container(doc, project_root=project_root)[0]


def _store_refs(doc):
    """Every room-store address of the document: ``{(node, room): [hex…]}``."""
    from s3dgraphy.places import roles as R
    out = {}

    def walk(x):
        if isinstance(x, dict):
            for k in ("url", "locator"):
                v = x.get(k)
                if isinstance(v, str):
                    s = R.store_of(v)
                    if s:
                        out.setdefault((s["node"], s["room"]), set()).add(s["sha256"])
            for v in x.values():
                walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)
    walk(doc)
    return out


#: MICRO-PT136 · at most this many files not held are asked one by one whether
#: they are on their way (a HEAD each): the room of a big study with a field
#: node's whole campaign in transit is said by its first ones, not by thousands
TRANSIT_ASK_MAX = 300


def transit_from_headers(headers):
    """The node's «on its way» on a 404 (stratigraph-server dev181,
    ``_in_transit_404``): ``X-EM-State: in_transit`` with ``X-EM-From-Node``,
    ``X-EM-From-Room`` (absent when not said) and ``X-EM-Since`` (absent when
    not known) → ``{node, room, since}``; None for the 404 of always."""
    if headers is None:
        return None
    get = getattr(headers, "get", None)
    if get is None or str(get("X-EM-State") or "").strip() != "in_transit":
        return None
    return {"node": str(get("X-EM-From-Node") or ""), "room": (str(get("X-EM-From-Room") or "") or None),
            "since": str(get("X-EM-Since") or "")}


def node_answers(doc, room, *, urlopen=None, transit=None):
    """``(node_has, said)``: the node asked ONCE for the digests the document
    sends to its store (``POST /v1/assets/held``, 2000 a page). A node older
    than LF2 (404/405) is asked file by file with ``HEAD`` (the bridge's
    ``_room_probe`` of before); one that does not answer leaves every store
    address ``declared`` (``None``). ``said`` is ``held`` | ``head`` | ``down``
    | ``none``."""
    if not room or not room.get("base") or not room.get("room_id"):
        return None, "none"
    import urllib.request
    if urlopen is None:                              # em_net: certifi's CAs (MICRO-BRIDGE-TLS)
        import em_net
        opener = em_net.urlopen
    else:                                            # a check's own answers
        opener = urlopen
    base = str(room["base"]).rstrip("/")
    headers = {"Content-Type": "application/json"}
    if room.get("token"):
        headers["Authorization"] = f"Bearer {room['token']}"
    refs = sorted({h for hs in _store_refs(doc).values() for h in hs})
    held, mode = set(), "held"
    try:
        for i in range(0, len(refs), 2000):
            page = [f"sha256:{h}" for h in refs[i:i + 2000]]
            req = urllib.request.Request(f"{base}/v1/assets/held", method="POST", headers=headers,
                                         data=json.dumps({"refs": page}).encode("utf-8"))
            with opener(req, timeout=30) as res:
                ans = json.loads(res.read().decode("utf-8") or "{}")
            held.update(str(r.get("ref") if isinstance(r, dict) else r).split(":", 1)[-1]
                        for r in ans.get("held") or [])
    except Exception as exc:  # noqa: BLE001
        code = getattr(exc, "code", None)
        mode = "head" if code in (404, 405) else "down"
    if mode == "down":
        return None, "down"
    rid = urllib.parse.quote(str(room["room_id"]), safe="")
    head_headers = {k: v for k, v in headers.items() if k != "Content-Type"}

    def head(hexd):
        """True: here · False: not here (a transit noted in ``transit``) · None: no answer"""
        req = urllib.request.Request(f"{base}/v1/rooms/{rid}/asset/sha256:{hexd}", method="HEAD",
                                     headers=head_headers)
        try:
            with opener(req, timeout=10):
                return True
        except Exception as exc:  # noqa: BLE001 — 404, refused or down: not there for us
            on_way = transit_from_headers(getattr(exc, "headers", None)) if getattr(exc, "code", None) == 404 else None
            if on_way is not None and transit is not None:
                transit[hexd.lower()] = on_way
            return False

    if mode == "held":
        # MICRO-PT136 · «held» does not say «on its way»: the files not held are
        # asked by their HEAD, the first TRANSIT_ASK_MAX of them
        if transit is not None:
            for hexd in [h for h in refs if h.lower() not in held][:TRANSIT_ASK_MAX]:
                head(hexd)
        return (lambda node, rm, hexd: hexd.lower() in held), "held"
    asked = {}

    def by_head(node, rm, hexd):
        if hexd not in asked:
            asked[hexd] = bool(head(hexd))
        return asked[hexd]
    return by_head, "head"


def trim(answer):
    """The answer of ``file_places`` with only what the window draws."""
    files = []
    for f in answer.get("files") or []:
        row = {k: f[k] for k in _FILE_KEYS if k in f}
        row["places"] = [{k: p[k] for k in _PLACE_KEYS if k in p} for p in f.get("places") or []]
        row["references"] = len(f.get("references") or [])
        files.append(row)
    return {"summary": answer.get("summary") or {}, "files": files,
            "places": answer.get("places") or {}, "checked_at": answer.get("checked_at"),
            "check": answer.get("check")}


def where(body, *, cloud_fn=None, with_onedrive=None):
    """``/places/where``: the places of every file of the page's document."""
    from s3dgraphy import api
    doc = body["doc"]
    if body.get("onedrive_root") and with_onedrive is not None:
        doc = with_onedrive(doc, body["onedrive_root"])
    em_json = body.get("em_json") or None
    if em_json:
        em_json = os.path.abspath(os.path.expanduser(em_json))
    root = body.get("project_root") or None
    folders = [os.path.abspath(os.path.expanduser(f)) for f in body.get("folders") or [] if f]
    check = body.get("check") if body.get("check") in ("declared", "size", "bytes") else "size"
    study = _graph_of(doc)
    room = body.get("room") or None
    transit = {}
    node_has, node_said = (None, "none") if check == "declared" else node_answers(doc, room, transit=transit)
    opened = None
    if room and room.get("base") and room.get("room_id"):
        opened = {"kind": "room", "node": str(room["base"]).rstrip("/"), "room": str(room["room_id"])}
    elif em_json:
        opened = {"kind": "folder", "where": os.path.dirname(em_json)}
    places = api.study_places(study, em_json=em_json, project_root=root, opened_from=opened)
    t0 = time.time()
    kw = {"em_json": em_json, "project_root": root, "base_dirs": folders, "check": check,
          "node_has": node_has, "places": places}
    if cloud_fn is not None:
        kw["cloud_fn"] = cloud_fn
    answer = api.file_places(study, **kw)
    out = {"ok": True, **trim(answer), "node": node_said, "seconds": round(time.time() - t0, 2),
           "em_json": em_json or "", "unreachable": _unreachable(places)}
    if transit:
        # MICRO-PT136 · by digest (lowercase hex): the files the room cites and
        # whose bytes are still at another node — said apart, never «missing»
        out["transit"] = transit
    if body.get("relink") and em_json and os.path.isfile(em_json):
        rl = api.propose_relinks(study, em_json, folders=folders or None)
        out["relink"] = {"summary": rl.get("summary") or {}, "rebase": rl.get("rebase"),
                         "em_dir": rl.get("em_dir") or os.path.dirname(em_json),
                         "proposals": [{k: p.get(k) for k in ("kind", "id", "name", "locator", "to_path",
                                                              "to_locator", "how", "sure", "note",
                                                              "sha256_was", "sha256_now")
                                        if p.get(k) is not None}
                                       for p in rl.get("proposals") or []]}
    return out


def _unreachable(places):
    """The declared places that cannot be reached now: a folder or a disk whose
    path is not mounted (``where`` names a path that is not there)."""
    out = []
    for p in (places or {}).get("places") or []:
        w = str(p.get("where") or "")
        is_path = w.startswith(("/", "\\")) or bool(re.match(r"^[A-Za-z]:[\\/]", w))
        if p.get("kind") in ("folder", "disk", "volume") and is_path:
            if not os.path.isdir(w):
                out.append(p.get("id"))
    return out


# ── the fixed version of a file ────────────────────────────────────────────────

def _split_blend(loc):
    """``blend://<path>#<datablock>`` → ``(path, "#<datablock>")``; else ``(None, "")``."""
    if isinstance(loc, str) and loc.startswith("blend://"):
        body = loc[len("blend://"):]
        path, sep, frag = body.partition("#")
        return path, (sep + frag)
    return None, ""


def _is_relative(loc):
    if not isinstance(loc, str) or not loc.strip():
        return False
    s = loc.strip()
    bpath, _ = _split_blend(s)
    if bpath is not None:
        s = bpath
    if _SCHEME.match(s) or s.startswith(("/", "\\", "sha256:", "blend:")) or re.match(r"^[A-Za-z]:[\\/]", s):
        return False
    return True


def rebase_locators(doc, from_dir, to_dir):
    """A copy of ``doc`` whose RELATIVE locators (``data.url``, ``data.path``,
    ``data.addresses[i].locator``) name the same files from ``to_dir`` as they
    did from ``from_dir``. → ``(doc, n)``. Same folder: unchanged, 0."""
    a = os.path.abspath(from_dir)
    b = os.path.abspath(to_dir)
    if os.path.normcase(a) == os.path.normcase(b):
        return doc, 0
    out = json.loads(json.dumps(doc))
    n = [0]

    def move(loc):
        bpath, frag = _split_blend(loc)
        rel = bpath if bpath is not None else loc
        target = os.path.normpath(os.path.join(a, rel.replace("\\", "/")))
        new = os.path.relpath(target, b).replace(os.sep, "/")
        if bpath is not None:
            new = f"blend://{new}{frag}"
        if new != loc:
            n[0] += 1
        return new

    def walk(x):
        if isinstance(x, dict):
            data = x.get("data")
            if isinstance(data, dict):
                for k in ("url", "path"):
                    if _is_relative(data.get(k)):
                        data[k] = move(data[k])
                for ad in data.get("addresses") or []:
                    if isinstance(ad, dict) and _is_relative(ad.get("locator")):
                        ad["locator"] = move(ad["locator"])
            for k, v in x.items():
                if k != "data":
                    walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)
    walk(out)
    return out, n[0]


def _safe_name(name):
    s = re.sub(r"[^\w.@ -]+", "_", str(name or "").strip(), flags=re.UNICODE).strip(" ._")
    return s[:80]


def pin_file(body, *, today=None):
    """``/places/pin-file``: the document as it is now into a file of its own,
    beside the em.json (or in ``dest_dir``, every relative link rebased), and the
    list of its files with their fingerprints beside it."""
    from s3dgraphy import api
    from s3dgraphy.places import manifest as M
    doc = body["doc"]
    em_json = os.path.abspath(os.path.expanduser(body["em_json"]))
    if not os.path.isfile(em_json):
        raise ValueError(f"the study is not on this computer: {em_json}")
    em_dir = os.path.dirname(em_json)
    dest = os.path.abspath(os.path.expanduser(body.get("dest_dir") or em_dir))
    if not os.path.isdir(dest):
        raise ValueError(f"not a folder: {dest}")
    stem = re.sub(r"\.em\.json$", "", os.path.basename(em_json), flags=re.I)
    day = (today or datetime.date.today()).isoformat()
    label = _safe_name(body.get("name") or "")
    base = f"{stem}.fixed-{day}" + (f"-{label}" if label else "")
    target = os.path.join(dest, base + ".em.json")
    k = 2
    while os.path.exists(target):
        target = os.path.join(dest, f"{base}-{k}.em.json")
        k += 1
    pinned, n = rebase_locators(doc, em_dir, dest)
    header = pinned.setdefault("header", {}) if isinstance(pinned, dict) else {}
    if isinstance(header, dict):
        header["fixed_version"] = {"name": str(body.get("name") or ""), "note": str(body.get("note") or ""),
                                   "pinned_at": datetime.datetime.now(datetime.timezone.utc)
                                   .strftime("%Y-%m-%dT%H:%M:%SZ"),
                                   "from": os.path.basename(em_json)}
    # the list of the files: read where the study lives (the paths of the page's
    # document, from its own folder), never from the copy
    study = _graph_of(doc)
    manifest = api.fixed_version_manifest(study, em_json=em_json)
    if isinstance(manifest.get("study"), dict):
        manifest["study"]["em_json"] = os.path.basename(target)
        manifest["study"]["name"] = str(body.get("name") or "")
        manifest["study"]["note"] = str(body.get("note") or "")
    tmp = target + ".part"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(pinned, fh, ensure_ascii=False, indent=1)
    os.replace(tmp, target)
    written = M.write(manifest, dest, name=os.path.basename(target)[:-len(".em.json")] + ".files")
    totals = manifest.get("totals") or {}
    return {"ok": True, "em_json": target, "manifest": written.get("json"),
            "sha256sums": written.get("sha256sums"), "rebased": n,
            "files": totals.get("files", len(manifest.get("files") or [])),
            "not_here": totals.get("not_here", len(manifest.get("not_here") or [])),
            "changed": sum(1 for f in manifest.get("files") or [] if f.get("changed_since_stamp")),
            "outside_project": sum(1 for f in manifest.get("files") or [] if f.get("outside_project"))}


def _new_root(parent, name):
    """``<parent>/<name>`` that does not exist yet (``-2``, ``-3``…): an export
    never writes into a folder that holds something."""
    base = _safe_name(name) or "study"
    root = os.path.join(parent, base)
    k = 2
    while os.path.exists(root):
        root = os.path.join(parent, f"{base}-{k}")
        k += 1
    return root


def export_folder(body, *, today=None, cloud_fn=None):
    """``/places/export``: the study and its files into a NEW folder in the
    standard tree. From a room: ``room_export(mode="standalone")`` (LF1 p.5).
    From a folder: every cited file found here is COPIED (never moved) to the
    same place under the new project (one outside the project goes to the
    folder of its kind), each copy checked by size and, when the study recorded
    it, by fingerprint; the em.json is written in ``EM/`` with every locator
    relative to it. ``fixed``: a fixed version (its list of files beside it);
    ``zenodo``: the deposit form too (nothing is deposited)."""
    import shutil
    from s3dgraphy import api
    from s3dgraphy.places import count as C
    from s3dgraphy.places import manifest as M
    from s3dgraphy.places import tree as TR
    from s3dgraphy.project_tree import find_project_root, search_bases
    parent = os.path.abspath(os.path.expanduser(body["dest_dir"]))
    if not os.path.isdir(parent):
        raise ValueError(f"not a folder: {parent}")
    day = (today or datetime.date.today()).isoformat()
    name = str(body.get("name") or "study")
    if body.get("fixed"):
        name = f"{name}.fixed-{day}"
    room = body.get("room") or None
    root = _new_root(parent, name)
    if room and room.get("base") and room.get("room_id"):
        rep = api.room_export(str(room["base"]).rstrip("/"), str(room["room_id"]), root,
                              mode="standalone", token=room.get("token") or None)
        files = rep.get("files") or {}
        return {"ok": True, "root": root, "em_json": rep.get("em_json"),
                "files": int(files.get("downloaded", 0)) + int(files.get("here", 0)),
                "failed": len(rep.get("failed") or []), "withheld": len(rep.get("withheld") or []),
                "report": rep.get("sentence", "")}
    em_json = os.path.abspath(os.path.expanduser(body.get("em_json") or ""))
    if not os.path.isfile(em_json):
        raise ValueError("the study is not on this computer: save it first")
    doc = body["doc"]
    em_dir = os.path.dirname(em_json)
    proj = find_project_root(em_json) or em_dir
    bases = [em_dir] + list(search_bases(proj))
    TR.create(os.path.dirname(root), os.path.basename(root))
    new_em = os.path.join(root, "EM")
    os.makedirs(new_em, exist_ok=True)
    copied = {}         # abs source → abs target
    failed = []

    def target_for(src):
        rel = os.path.relpath(src, proj)
        if not rel.startswith(".."):
            return os.path.join(root, rel)
        ext = os.path.splitext(src)[1].lower()
        kind = "EM/DosCo" if ext in (".pdf", ".jpg", ".jpeg", ".png", ".tif", ".tiff", ".txt", ".docx") else "RB"
        return os.path.join(root, kind, os.path.basename(src))

    def copy_one(src, want_sha):
        if src in copied:
            return copied[src]
        dst = target_for(src)
        if os.path.exists(dst):
            stem, ext = os.path.splitext(dst)
            dst = f"{stem}.{hash(src) & 0xffffffff:08x}{ext}"
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        if os.path.isdir(src):
            shutil.copytree(src, dst)
        else:
            part = dst + ".part"
            shutil.copy2(src, part)
            if os.path.getsize(part) != os.path.getsize(src):
                os.remove(part)
                raise OSError(f"the copy of {src} is not whole")
            if want_sha and os.path.getsize(src) <= 2 << 30:
                got = C._sha256_file(part)
                if got and got.split(":")[-1] != want_sha and C._sha256_file(src).split(":")[-1] == want_sha:
                    os.remove(part)
                    raise OSError(f"the copy of {src} has other bytes")
            os.replace(part, dst)
        copied[src] = dst
        return dst

    out = json.loads(json.dumps(doc))
    n_files = [0]

    def fix(data, key, loc):
        if not isinstance(loc, str) or not loc.strip():
            return loc
        if _SCHEME.match(loc) and not loc.startswith(("file://", "blend://")):
            return loc                                  # a room, the web, the cloud: an address, not a path
        src = C._disk_path(loc[7:] if loc.startswith("file://") else loc, bases)
        if not src or (cloud_fn and os.path.isfile(src) and cloud_fn(src)):
            return loc
        want = str(data.get("checksum") or "").split(":")[-1].lower()
        try:
            dst = copy_one(src, want)
        except OSError as exc:
            failed.append({"path": src, "why": str(exc)})
            return loc
        n_files[0] += 1
        rel = os.path.relpath(dst, new_em).replace(os.sep, "/")
        _, frag = _split_blend(loc)
        return f"blend://{rel}{frag}" if loc.startswith("blend://") else rel

    def walk(x):
        if isinstance(x, dict):
            data = x.get("data")
            if isinstance(data, dict) and x.get("node_type") in ("resource", "resource_file"):
                for k in ("url", "path"):
                    if k in data:
                        data[k] = fix(data, k, data[k])
                for ad in data.get("addresses") or []:
                    if isinstance(ad, dict) and "locator" in ad:
                        ad["locator"] = fix(data, "locator", ad["locator"])
            for k, v in x.items():
                if k != "data":
                    walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)
    walk(out)
    # MICRO-PT145 · the package for an archive is public: the working notes stay
    # home unless the person asks for them
    include_notes, notes_out = bool(body.get("include_notes")), 0
    if body.get("zenodo") and not include_notes:
        from s3dgraphy.dissemination import notes_out_of_emjson
        out, notes_out = notes_out_of_emjson(out)
    target = os.path.join(new_em, os.path.basename(em_json))
    with open(target + ".part", "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, indent=1)
    os.replace(target + ".part", target)
    res = {"ok": True, "root": root, "em_json": target, "files": len(copied), "failed": len(failed),
           "failures": failed[:20], "notes_out": notes_out}
    if body.get("fixed"):
        study = _graph_of(out)
        manifest = api.fixed_version_manifest(study, em_json=target)
        if isinstance(manifest.get("study"), dict):
            manifest["study"]["name"] = str(body.get("name") or "")
            manifest["study"]["note"] = str(body.get("note") or "")
        w = M.write(manifest, new_em, name=os.path.basename(target)[:-len(".em.json")] + ".files")
        res["manifest"] = w.get("json")
        if body.get("zenodo"):
            form = api.zenodo_deposit_form(manifest, include_notes=include_notes)
            zp = os.path.join(root, "zenodo-deposit.json")
            with open(zp, "w", encoding="utf-8") as fh:
                json.dump(form, fh, ensure_ascii=False, indent=1)
            res["zenodo"] = zp
    return res


def route(handler, route_name, raw, *, cloud_fn=None, with_onedrive=None):
    try:
        body = json.loads(raw.decode("utf-8")) if raw else {}
    except Exception as exc:  # noqa: BLE001
        handler._json({"ok": False, "error": f"invalid JSON body: {exc}"}, 400)
        return
    try:
        if route_name == "/places/where":
            out = where(body, cloud_fn=cloud_fn, with_onedrive=with_onedrive)
        elif route_name == "/places/pin-file":
            out = pin_file(body)
        elif route_name == "/places/export":
            out = export_folder(body, cloud_fn=cloud_fn)
        else:
            handler._json({"ok": False, "error": f"no such route: {route_name}"}, 404)
            return
    except (ValueError, KeyError) as exc:
        handler._json({"ok": False, "error": str(exc)}, 400)
        return
    except Exception as exc:  # pragma: no cover — surface to the UI
        import traceback
        traceback.print_exc()
        handler._json({"ok": False, "error": f"places failed: {exc}"}, 500)
        return
    handler._json(out, 200)
