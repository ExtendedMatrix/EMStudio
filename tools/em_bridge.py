#!/usr/bin/env python3
"""Local dev bridge: em.json (from the EMStudio frontend) → GraphML (yEd).

The frontend cannot run s3Dgraphy (ADR-001 invariant 2: batch interop stays
in Python), so the "Export GraphML" button POSTs the current .em.json to this
tiny localhost server, which runs the s3Dgraphy exporter in-process and
returns the yEd GraphML for download. Dev-only, single-user, no auth.

**Who may call it (S6).** No authentication, but not open either: a request
carrying an `Origin` that is not localhost (or the desktop app's own
`tauri://localhost`) is refused with 403 before dispatch, and the CORS header
reflects the vetted origin instead of `*`. Requests with no `Origin` at all —
curl, the CLI, any non-browser tool — still pass. This matters because the
bridge can hold an API key in memory (S3): without the gate, any page open in
the same browser could spend it. `Origin: null` (a page opened from `file://`,
but also a sandboxed iframe anywhere) is refused; override with
`EM_BRIDGE_ALLOW_ORIGIN=<origin>[,<origin>]`.

Endpoints:
    GET  /health           → {"ok": true, ...}
    POST /graphml          ← em.json body   → GraphML (text/xml), downloadable
    POST /import-graphml   ← GraphML (XML)  → em.json dict (application/json)
    POST /export-ttl       ← em.json body   → Turtle (text/turtle), downloadable
                             (RDF/CIDOC projection via s3Dgraphy rdf_exporter;
                             needs rdflib bundled — 501 if unavailable)
    POST /proxy-status     ← {doc, base?, mode list|unit|scout|ai, unit?, units?}
                           → the units to draw, a unit's proxy state, the
                           scouting of the sources (MICRO-LG12, s3Dgraphy
                           proxy_status; nothing written)
    POST /obliteration     ← {doc, unit}    → {unit, diary, hints} (MICRO-LG6 —
                             the diary of obliteration of a unit, s3Dgraphy
                             obliteration.obliteration_windows, and its hints
                             of coherence; /visibility, MICRO-LG5, answers the
                             same, deprecated)
    POST /chronology       ← em.json body   → {chronology: {node_id: {start, end,
                             start_source, end_source, rule, start_rule,
                             end_rule, start_relation, end_relation,
                             contained?}}, warnings: [...]}
                             (MICRO-cronologia — s3Dgraphy api.chronology: the
                             propagated chronology COMPUTED on the document and
                             returned; nothing is written, nothing goes back into
                             the document. 501 if the active s3dgraphy predates it)
    GET  /fs/list?path=<dir>  → {roots|path, parent, entries: [{name, type,
                                 size, mtime, ext}]}  (dirs first, then files)
    GET  /fs/checksum?path=<file> → {checksum: "sha256:<hex>", bytes[, exif: {camera, takenAt}]}
                             (SHELF1 — the digest a browser cannot compute. It
                             is what makes the shelf a curated LIST: the same
                             photograph dragged twice from two folders is ONE
                             resource, and only the content knows it.)
    GET  /fs/roots            → {roots, persisted}
    POST /fs/roots            ← {action: "add"|"remove", path}
                             (DS4 — adding a served folder from the UI, saved to
                             ~/.config/emstudio/fs_roots.json. Granting access to
                             a folder is explicit and narrow by design: one
                             folder at a time, named by a person. Startup roots
                             (--fs-root / env) are a SEPARATE channel and cannot
                             be removed from the interface.)
                             ⚠ ALL `/fs/*` need an allowed `Origin` or
                             `Sec-Fetch-Site: same-origin` — stricter than the
                             other routes, because these read the disk.
    GET  /fs/at/<path>        → the same bytes, the path IN the URL path, so a
                             tileset's relative tiles resolve (MICRO-3DTILES)
    GET  /fs/file?path=<file> → the BYTES, with the right Content-Type
                             (W1 — a browser cannot read a disk path: served over
                             http, `/Users/…/x.jpg` resolves against the origin and
                             Vite answers 200 text/html, so an <img> gets no honest
                             error at all. These two routes are how a window sees a
                             file: the bridge reads the disk, the page reads the
                             bridge. Confined to the ALLOWED ROOTS (`--fs-root` /
                             `EM_BRIDGE_FS_ROOTS`, default: the EMStudio checkout);
                             anything resolving outside them is 403, symlinks
                             included. With no `path`, /fs/list answers with the
                             roots themselves, so the UI never has to guess one.)
    GET  /fs/places        → where a file PICKER starts: Home and its folders, the
                             mounted volumes, and the served roots as bookmarks —
                             each with `served`, so a UI can offer the grant
                             instead of letting a click 403. The same sidebar
                             Blender's File View has, computed from the machine.
                             ⚠ scope: `roots` by default, `whole-disk` with
                             --fs-all (EM_BRIDGE_FS_ALL=1) — reported here, by
                             /health and by /fs/roots, never a silent default.
    GET  /resolve-authority?term=&facet=     → ranked authority candidates (JSON)
    POST /resolve-authority ← {term, facet}  → ranked authority candidates (JSON)
                             (offline resolver — s3Dgraphy authorities; P1-D)
    GET  /orcid-name?orcid=                  → {orcid, name, source, online} the name
                             of an ORCID iD: the local cache of the authorities,
                             then the public ORCID registry once — only with
                             «Consenti l'accesso in rete» on (s3Dgraphy
                             authorities.people; MICRO-PT50, PT51)
    POST /scan-resources   ← {folder, doc?}  → {shelf: [orphans + stable IDs]}
    POST /list-resources   ← {doc}           → {resources: [...]}
    POST /resolve-resource ← {doc, resource_id} → {location: {kind,value,exists}}
                             (Resource layer — s3Dgraphy resources; R0/R1/R5;
                             501 if the active s3dgraphy predates it)
    POST /read-shift       ← {text}  → {epsg, shift_x, shift_y, shift_z}
                             (dev29 · s3Dgraphy api.read_shift on a SHIFT.txt)
    POST /reproject        ← {x, y, epsg_source, epsg_target?}  → {lon, lat}
                           ← {points: [[x,y], …], epsg_source, …} → {points: […]}
                             (G1 — EPSG → WGS84 via s3Dgraphy api.reproject, i.e.
                             pyproj. Excavation coordinates are normally PROJECTED
                             (UTM, national grids) and a web map needs degrees;
                             this is the ONLY place that conversion happens, and
                             it is not going to be reimplemented in TypeScript.
                             The batch form builds one transformer for a whole
                             footprint. 501 when the [geo] extra is not bundled —
                             the map then refuses honestly rather than guessing.)
    POST /georeference-scene
                           ← {doc, points_local?, epsg_target?}
                           → {points, centroid?, extent?, rotation, shift, …}
                             (G3 — poses the scene on the ground: rotate by the
                             graph's azimuth, add the shift, reproject. With no
                             `points_local` it uses the extent DERIVED from the
                             graph's own spatial proxies (SemanticShapeNode) and
                             returns the four corners plus the centroid; with no
                             proxies it returns extent=null and invents nothing.)
    POST /annotate         ← {doc, image_id, region, interpretation,
                              property_type, target_unit_id?, author?}
                           → {region_id, property_id, extractor_id,
                              source_document_id, created, warnings,
                              nodes: [...], edges: [...]}
                             (2D annotator: THE bridge to
                              s3dgraphy.annotation.create_annotation_paradata —
                              no model logic here. Answers with the DELTA (the
                              nodes and edges that appeared), not the whole
                              document: the canvas inserts them in one undo step
                              instead of replacing its store and losing the
                              layout. Ids are deterministic upstream, so
                              re-sending the same annotation adds nothing.)
    POST /resource-preview ← {resource_id, folder?, doc?, max_bytes?}
                           → {resource_type, media_type, data_url|url|...}
                             (N10 — bytes for a THUMBNAIL, by stable ID only. A
                             browser cannot read a local file, and the Shelf must
                             not learn filesystem paths: this resolves the id the
                             same way everything else does — the folder manifest
                             (R1) or the graph's resolver — and returns the bytes
                             inline. The path is NEVER echoed back. Only images
                             travel as bytes; anything else answers with its type
                             so the UI can draw a typed placeholder, and remote
                             resources answer with their URL so the browser
                             fetches them directly.)
    POST /ingest-s3        ← {path, resource_id?} → {id, object_key, s3_uri}
    POST /presign          ← {id|object_key} → {object_key, http_url}
                             (shared S3 object store — s3Dgraphy R2; config from
                             the S3_* env, same store Heriverse uses; resource_id
                             keeps a resource's stable ID on "promote"; 501 if the
                             optional [s3] extra is not bundled)
    POST /generate-narrative-draft
                           ← {doc, activity_id, provider?, model?, instruction?}
                           → {doc, narrative_id, chapter_title, author_id,
                              prompt_id, status, sent}
                             (EM Narrative N5: s3Dgraphy builds the briefing,
                              the selected LLMProvider writes the prose, s3Dgraphy
                              writes it back attributed to the AI author with the
                              prompt as a source and UNENDORSED. Provider from
                              `provider` or $EM_LLM_PROVIDER, default claude.
                              501 when unconfigured, 502 when the model call fails.)
    GET  /llm-models?source=node|openai|ollama[&base=]
                           → {ok, source, address, models, excluded, roles?}
                             (MICRO-AI2 — the models that are there, asked here
                              so the key never leaves the bridge; a list that
                              does not arrive: ok false + its sentence)
    POST /set-llm-node     ← {base_url, token} → {base_url, token: bool}
                             (MICRO-AI2 — the node and the person's token in
                              memory, for the list and for `stratigraph-node`)
    GET  /llm-key-status   → {set: bool, source: "session"|"env"|"none"}
    POST /set-llm-key      ← {key}  → {set, source}
    POST /clear-llm-key    →         {set, source}
                             (S3 — the browser-dev half of the key story. No
                              keychain in a browser, so the pasted key lives in
                              a MODULE VARIABLE for this process's lifetime:
                              never on disk, never in the environment, never in
                              a log, never in a response. The session key wins
                              over $ANTHROPIC_API_KEY. There is deliberately NO
                              route that returns a key — only one that says
                              whether there is one and where it came from.)
    POST /detach-dtc       ← {graph, process_id} → {record}   (read-only)
    POST /inject-dtc       ← {graph, record}     → {…ids, graph}
    POST /bake-dtc         ← {graph, injector_id} → {report, graph}
                             (DTC residency — s3Dgraphy R3; inject/bake return the
                             mutated em.json; 501 if the op is unavailable)

Run it via ``dev.sh``, or standalone:
    python3 tools/em_bridge.py --port 8765 --s3dgraphy ~/GitHub/s3Dgraphy/src
Needs s3Dgraphy importable (pandas + lxml) — use its checkout's venv python.
"""

from __future__ import annotations

import argparse
import base64
import errno
import hashlib
import inspect
import io
import json
import os
import pathlib
import re
import shutil
import sys
import tempfile
import threading
import time
import urllib.parse
import uuid
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import em_net
import em_graphwork
from html.parser import HTMLParser


class _MetaReader(HTMLParser):
    """The <head> of a page, for what it says of itself (MICRO-ARCHIVIO-1)."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.meta = {}
        self.title = ""
        self._in_title = False
        self._in_ld = False
        self._ld = []
        self.icon = ""

    def handle_starttag(self, tag, attrs):
        a = {k.lower(): (v or "") for k, v in attrs}
        if tag == "meta":
            key = (a.get("property") or a.get("name") or "").lower()
            if key and a.get("content") and key not in self.meta:
                self.meta[key] = a["content"].strip()
        elif tag == "title":
            self._in_title = True
        elif tag == "script" and "ld+json" in a.get("type", "").lower():
            self._in_ld = True
            self._ld.append("")
        elif tag == "link" and "icon" in a.get("rel", "").lower() and not self.icon:
            self.icon = a.get("href", "")

    def handle_endtag(self, tag):
        if tag == "title":
            self._in_title = False
        elif tag == "script":
            self._in_ld = False

    def handle_data(self, data):
        if self._in_title and not self.title:
            self.title = data.strip()
        elif self._in_ld:
            self._ld[-1] += data


def _page_meta(text: str, base: str) -> dict:
    """Title, description, picture and source of an HTML page: OpenGraph first,
    then Twitter's cards, then JSON-LD, then the <title>. Relative pictures are
    made absolute against the page's own address."""
    r = _MetaReader()
    try:
        r.feed(text[:600_000])
    except Exception:  # a broken page still says what it said before breaking
        pass
    m = r.meta
    ld = {}
    for block in r._ld:
        try:
            v = json.loads(block)
        except ValueError:
            continue
        for item in (v if isinstance(v, list) else v.get("@graph", [v]) if isinstance(v, dict) else []):
            if isinstance(item, dict) and (item.get("name") or item.get("headline")):
                ld = item
                break
        if ld:
            break
    img = ld.get("image") if isinstance(ld, dict) else None
    if isinstance(img, list):
        img = img[0] if img else None
    if isinstance(img, dict):
        img = img.get("url") or img.get("contentUrl")
    image = m.get("og:image") or m.get("og:image:url") or m.get("twitter:image") or img or ""
    out = {
        "title": m.get("og:title") or m.get("twitter:title") or ld.get("name") or ld.get("headline") or r.title,
        "description": m.get("og:description") or m.get("twitter:description") or m.get("description")
                       or (ld.get("description") if isinstance(ld.get("description"), str) else ""),
        "image": urllib.parse.urljoin(base, image) if image else "",
        "site": m.get("og:site_name") or m.get("application-name") or urllib.parse.urlparse(base).hostname or "",
    }
    if ld.get("@type"):
        out["type"] = ld["@type"] if isinstance(ld["@type"], str) else ", ".join(map(str, ld["@type"]))
    return {k: (re.sub(r"\s+", " ", v).strip() if isinstance(v, str) else v) for k, v in out.items() if v}


#: Extra origins the operator vouches for, comma-separated in
#: `EM_BRIDGE_ALLOW_ORIGIN`. The gate below is deliberately strict — it refuses
#: `Origin: null`, which is what a page opened straight from disk sends — and
#: this is the way out that does not require weakening it for everybody.
_ALLOWED_EXTRA_ORIGINS = {
    o.strip() for o in os.environ.get("EM_BRIDGE_ALLOW_ORIGIN", "").split(",")
    if o.strip()
}


# L1 (MICRO-ASSET-VERSIONI, 3 Oct 2026) · the lot rule needs WHO took a photo
# and WHEN: `/fs/checksum` answers them beside the digest, read here from the
# EXIF header without a library (the frozen bridge carries no Pillow). The same
# reader as EMtools' `sync_manager/exif_lite.py`.
_EXIF_PHOTO_EXT = (".jpg", ".jpeg", ".tif", ".tiff", ".dng", ".cr2", ".nef",
                   ".arw", ".orf", ".rw2", ".raf")


def _photo_exif(path):
    """L1 · a photo's camera and time from its EXIF, without a library.

    → ``{"camera": "<make> <model>[ #<serial>]", "taken_at": "YYYY:MM:DD HH:MM:SS"}``
    with None where the file says nothing, or None for a file that is not a
    photo this reads (JPEG's APP1, or a TIFF-based raw: DNG, CR2, NEF, ARW…).
    Reads the header only, never the image."""
    import struct

    if not str(path).lower().endswith(_EXIF_PHOTO_EXT):
        return None
    try:
        with open(path, "rb") as fh:
            head = fh.read(4)
            if head[:2] == b"\xff\xd8":
                fh.seek(2)
                tiff = None
                for _ in range(64):
                    marker = fh.read(2)
                    if len(marker) < 2 or marker[0] != 0xFF or marker[1] in (0xDA, 0xD9):
                        break
                    size = struct.unpack(">H", fh.read(2))[0]
                    data = fh.read(size - 2)
                    if marker[1] == 0xE1 and data[:6] == b"Exif\x00\x00":
                        tiff = data[6:]
                        break
                if tiff is None:
                    return None
            elif head in (b"II*\x00", b"MM\x00*"):
                fh.seek(0)
                tiff = fh.read(1 << 20)
            else:
                return None
    except OSError:
        return None
    if len(tiff) < 8 or tiff[:2] not in (b"II", b"MM"):
        return None
    end = "<" if tiff[:2] == b"II" else ">"

    def ifd(offset):
        out = {}
        if offset <= 0 or offset + 2 > len(tiff):
            return out
        count = struct.unpack(end + "H", tiff[offset:offset + 2])[0]
        for k in range(min(count, 512)):
            at = offset + 2 + 12 * k
            if at + 12 > len(tiff):
                break
            tag, kind, n = struct.unpack(end + "HHI", tiff[at:at + 8])
            raw = tiff[at + 8:at + 12]
            if kind == 2:                                   # ASCII
                if n > 4:
                    ptr = struct.unpack(end + "I", raw)[0]
                    raw = tiff[ptr:ptr + n]
                out[tag] = raw[:n].split(b"\x00", 1)[0].decode("latin-1").strip()
            elif kind == 4:                                 # LONG
                out[tag] = struct.unpack(end + "I", raw)[0]
        return out

    zero = ifd(struct.unpack(end + "I", tiff[4:8])[0])
    sub = ifd(zero[0x8769]) if isinstance(zero.get(0x8769), int) else {}
    make, model = str(zero.get(0x010F) or ""), str(zero.get(0x0110) or "")
    if make and model.lower().startswith(make.lower()):
        make = ""                                  # «Canon Canon EOS R5»
    camera = " ".join(x for x in (make, model) if x).strip()
    serial = str(sub.get(0xA431) or "").strip()
    if camera and serial:
        camera = f"{camera} #{serial}"
    taken = str(sub.get(0x9003) or zero.get(0x0132) or "").strip()
    return {"camera": camera or None, "taken_at": taken or None}


def _fs_at_path(url_path):
    """MICRO-3DTILES · `/fs/at/<path>` → the path it names.

    `/fs/at/Users/x/t/tileset.json` is `/Users/x/t/tileset.json`; a `~` or a
    drive letter (`C:/…`) first stays as it is. Percent-decoded once. The gate
    is `_fs_resolve`'s, the same as `/fs/file`: realpath inside the roots."""
    raw = urllib.parse.unquote(url_path[len("/fs/at/"):])
    # MICRO-PERCORSI-WINDOWS · a share (`\\server\share\…`) arrives marked by
    # its two backslashes (the page's `paths.fsAtPath`): it stays a share
    if raw.startswith("~") or re.match(r"^[A-Za-z]:", raw) or raw.startswith("\\\\"):
        return raw
    return "/" + raw


# ── MICRO-PERCORSI-WINDOWS (21 Oct 2026) · Windows' paths, read as they are ──
#
# Measured on the Templu Mare dataset: its absolute paths reach 335 characters
# on the Mac, past Windows' classic MAX_PATH (260). Python opens such a path only
# if the system's LongPathsEnabled is on AND the executable says it is long-path
# aware; the `\\?\` prefix needs neither. So every call that touches the disk
# for a /fs route goes through `_long_path`, and every comparison with the
# roots through `_short_path` (the prefix off, the case folded by `normcase`).

#: Windows' MAX_PATH, less the 12 a folder keeps for an 8.3 name: from here on
#: a path is handed to the OS with the `\\?\` prefix
_WIN_LONG_FROM = 248


def _long_path(path, *, nt=None, always=False):
    """A path the OS calls can reach past MAX_PATH: on Windows, a long one as
    `\\\\?\\C:\\…` (a share as `\\\\?\\UNC\\server\\share\\…`), normalised first
    (the prefix turns off the OS's own `/` and `..` handling). Anything else —
    a short path, another OS — as it is. `always`: a folder that will be WALKED
    (what lies under it may be long, the folder itself short)."""
    import ntpath
    nt = (os.name == "nt") if nt is None else nt
    if not nt or not path:
        return path
    p = str(path)
    if p.startswith("\\\\?\\") or (len(p) < _WIN_LONG_FROM and not always):
        return p
    p = ntpath.normpath(p)
    if p.startswith("\\\\"):
        return "\\\\?\\UNC\\" + p[2:]
    return "\\\\?\\" + p


def _short_path(path):
    """The `\\\\?\\` prefix off again (what `realpath` may hand back for a long
    path on Windows), so the path compares with the roots and reads as written."""
    p = str(path)
    if p.startswith("\\\\?\\UNC\\"):
        return "\\\\" + p[8:]
    if p.startswith("\\\\?\\"):
        return p[4:]
    return p


def _out_path(path, *, nt=None):
    """A path as the page keeps it: `/`-shaped on Windows too (`C:/Users/…`,
    paths.ts) — the page compares the paths a listing gives with the ones it
    holds, and this bridge reads `C:/…` as well as `C:\\…`."""
    nt = (os.name == "nt") if nt is None else nt
    return _short_path(path).replace("\\", "/") if nt and path else path


#: a file that is THERE but whose bytes are in the cloud. Windows (OneDrive
#: Files On-Demand, the cloud-files API): FILE_ATTRIBUTE_OFFLINE 0x1000,
#: RECALL_ON_OPEN 0x40000, RECALL_ON_DATA_ACCESS 0x400000. macOS (File
#: Provider, OneDrive in ~/Library/CloudStorage): SF_DATALESS 0x40000000 in
#: st_flags — measured on this Mac: `ls -lO` says «compressed,dataless», st_flags
#: 0x40000060, st_blocks 0.
_WIN_CLOUD_ATTRS = 0x1000 | 0x40000 | 0x400000
_SF_DATALESS = 0x40000000


def _cloud_only(st) -> bool:
    """Is a stat'ed file a cloud placeholder (bytes not on this computer)?"""
    attrs = getattr(st, "st_file_attributes", 0) or 0
    flags = getattr(st, "st_flags", 0) or 0
    return bool(attrs & _WIN_CLOUD_ATTRS) or bool(flags & _SF_DATALESS)


#: MICRO-TESTATA-CLOUD · where a file whose st_blocks is 0 (size > 0) is a
#: cloud placeholder too: the File Provider folders (OneDrive, Google Drive…),
#: iCloud Drive, Dropbox. Outside them a 0-block file is a sparse one, read.
_CLOUD_DIRS = ("/Library/CloudStorage/", "/Library/Mobile Documents/", "/Dropbox/", "\\OneDrive")


#: MICRO-TESTATA-CLOUD · TESTS ONLY: ``EM_BRIDGE_FAKE_CLOUD=<regex>`` makes the
#: files whose path matches it «in the cloud» (a simulated stat) until «Scarica»
#: reads them; ``EM_BRIDGE_FAKE_CLOUD_DELAY`` seconds per file downloaded
_FAKE_CLOUD = os.environ.get("EM_BRIDGE_FAKE_CLOUD") or ""
_FAKE_HYDRATED = set()


def _is_cloud_placeholder(path) -> bool:
    """MICRO-TESTATA-CLOUD · a file whose bytes are only in a cloud (OneDrive,
    iCloud, Dropbox «online only»), from a stat — never a read, which would
    download it. macOS: SF_DATALESS, or 0 blocks for a size > 0 in a cloud
    folder; Windows: OFFLINE / RECALL_ON_*; Linux: none (False)."""
    if _FAKE_CLOUD and re.search(_FAKE_CLOUD, str(path)) and os.path.isfile(str(path)):
        return os.path.realpath(str(path)) not in _FAKE_HYDRATED
    try:
        st = os.stat(_long_path(str(path)))
    except (OSError, ValueError):
        return False
    import stat as _stat
    if not _stat.S_ISREG(st.st_mode):
        return False
    if _cloud_only(st):
        return True
    blocks = getattr(st, "st_blocks", None)
    return bool(blocks == 0 and st.st_size > 0 and any(d in str(path) for d in _CLOUD_DIRS))


def _cloud_safe_hasher(hasher):
    """A hasher that refuses a file in the cloud (the resolver says «not
    hashed»), for an s3dgraphy whose resolver has no ``cloud``."""
    def guarded(path):
        if _is_cloud_placeholder(path):
            raise OSError("in the cloud, not downloaded: not read")
        return hasher(path)
    return guarded


def _resolve_cloud_safe(fn, *args, **kw):
    """``fn`` (s3Dgraphy's ``resolve_files`` / ``resolve_graph`` /
    ``resolve``) told which files are in the cloud (``cloud=``, s3dgraphy ≥
    1.6.0.dev84: never read, state ``in_cloud``); an older one gets at least a
    hasher that does not read them (its zero probe still reads 4 KB)."""
    if kw.get("hasher") is not None:
        kw["hasher"] = _cloud_safe_hasher(kw["hasher"])
    try:
        return fn(*args, cloud=_is_cloud_placeholder, **kw)
    except TypeError as exc:
        if "cloud" not in str(exc):
            raise
        return fn(*args, **kw)


#: what the page says of a cloud-only file, instead of «not found»
CLOUD_ONLY_MESSAGE = ("the file is in OneDrive (online only): download it, or make it "
                      "«always available on this device»")


def _file_state(path) -> str:
    """`ok`, `cloud-only`, `folder` or `missing` — from a stat, never a read
    (reading a placeholder would start its download)."""
    try:
        st = os.stat(_long_path(path))
    except OSError:
        return "missing"
    if os.path.isdir(_long_path(path)):
        return "folder"
    # MICRO-DROP-3TZ-GRANDE · the same rule as the resolver's (a 0-block file in
    # a cloud folder, the tests' EM_BRIDGE_FAKE_CLOUD): `X-EM-File` on /fs/file
    # is what the page's Log blames OneDrive on, and nothing else
    return "cloud-only" if _cloud_only(st) or _is_cloud_placeholder(path) else "ok"


#: how far above the em.json's folder its relative locators may open a folder
#: (`../RB/…` is one: the study's folder, where EM/, RB/, SB/ live)
_DOC_ROOT_UP = 2


def _doc_roots(em_json, locators, *, pathmod=os.path, home=None):
    """MICRO-PERCORSI-WINDOWS · the folders an open em.json may always read:
    its own, and the one its relative locators climb to (`../RB/x.glb` → the
    study's folder), at most `_DOC_ROOT_UP` levels above it, never a whole disk
    nor the home folder itself. Pure: `check-bridge-paths.mjs` asks it with
    `ntpath` for Windows."""
    folder = pathmod.dirname(pathmod.normpath(em_json))
    if not folder:
        return []
    out = [folder]
    top = folder
    for loc in locators or ():
        loc = str(loc or "")
        if not loc or re.match(r"^[A-Za-z][A-Za-z0-9+.-]+:", loc) or pathmod.isabs(loc) \
                or re.match(r"^[A-Za-z]:", loc) or loc.startswith(("/", "\\")):
            continue                       # a scheme, an absolute path: not the study's
        target = pathmod.normpath(pathmod.join(folder, loc))
        try:
            common = pathmod.commonpath([folder, target])
        except ValueError:                 # another drive
            continue
        rel = pathmod.relpath(folder, common) if common != folder else ""
        ups = len([x for x in rel.replace("\\", "/").split("/") if x]) if rel else 0
        # a locator that climbs further is not the study's: it opens nothing
        if ups <= _DOC_ROOT_UP and len(common) < len(top):
            top = common
    home = pathmod.normpath(home or str(pathlib.Path.home()))
    if top != folder and not _is_whole_disk(top) and pathmod.normcase(top) != pathmod.normcase(home):
        out.append(top)
    return out


#: the folders granted because a document was opened from them — this session
#: only, never written to fs_roots.json
_FS_ROOTS_DOC: list = []

# ── MICRO-WINDOWS-MODELLI p.5 · «Raccogli le risorse…» (Maya's «Collect Files»,
# Blender's «Pack») ──────────────────────────────────────────────────────────
#
# The page names the files of a study that live OUTSIDE its folder and where
# each goes inside it; the bridge works out what each one needs (an OBJ: its
# mtl and the textures the mtl names; a glTF: its buffers and images; a folder:
# its files, not the backups), COPIES — never moves — verifies every copy by
# its sha256, and says what it did. Nothing is overwritten: a file already at
# the destination with the same bytes is «there», with other bytes a conflict.

#: what a collected folder leaves behind: Blender's backups (.blend1, .blend2…),
#: an editor's `~`, the system's litter, the hidden
_COLLECT_SKIP = re.compile(r"(\.blend\d+|~)$|^(\.ds_store|thumbs\.db|desktop\.ini)$|^\.", re.I)
#: the texture statements of an .mtl
_MTL_MAP = re.compile(r"^\s*(map_\w+|bump|disp|decal|norm|refl)\s+(.+?)\s*$", re.M | re.I)


def _mtl_texture_names(text):
    """The files an .mtl names, options (`-s 1 1 1`, `-clamp on`, `-bm 0.5`)
    skipped; a name may hold spaces."""
    out = []
    for m in _MTL_MAP.finditer(text or ""):
        toks = m.group(2).split()
        i = 0
        while i < len(toks) and toks[i].startswith("-") and not re.match(r"^-?\d", toks[i]):
            i += 1
            while i < len(toks) and (re.match(r"^-?\d+(\.\d+)?$", toks[i]) or toks[i] in ("on", "off")):
                i += 1
        name = " ".join(toks[i:]).strip()
        if name and name not in out:
            out.append(name)
    return out


def _read_text(path):
    try:
        with open(_long_path(path), "r", encoding="utf-8", errors="replace") as fh:
            return fh.read()
    except OSError:
        return ""


#: what a set of images / of documents holds (a folder resource's `url_type`)
_COLLECT_OF_TYPE = {
    "image": re.compile(r"\.(jpe?g|png|tiff?|webp|gif|bmp|heic|exr|hdr|svg)$", re.I),
    "document": re.compile(r"\.(pdf|docx?|odt|rtf|txt|md|xlsx?|ods|csv|tsv|pptx?)$", re.I),
}


def _collect_set(src, *, packaging="", url_type=""):
    """The files `src` needs, as `(absolute source, path under its destination)`,
    and the notes (a companion named and not there).

    A folder that is a `directory` (a tileset, a whole folder): all of it,
    the backups left. A folder that is a `file_set` (EM Tools' «the renders of
    TM015»): its OWN files, not its subfolders — measured on Templu Mare, the
    blocks' folders hold `old/` with intermediate meshes up to 1.1 GB, 6.3 GB
    in all for 44 references — and, for a set of images or documents, only
    those. An OBJ: + the .mtl it calls + the textures the .mtl names; a glTF:
    + its buffers and images; anything else: itself."""
    files, notes = [], []
    seen = set()

    def add(f, rel):
        key = os.path.normcase(os.path.normpath(f))
        if key not in seen:
            seen.add(key)
            files.append((os.path.normpath(f), rel.replace("\\", "/")))

    disk = _long_path(src, always=True)
    if os.path.isdir(disk):
        whole = str(packaging or "").lower() == "directory"
        only = _COLLECT_OF_TYPE.get(str(url_type or "").lower())
        for here, dirs, names in os.walk(disk):
            dirs[:] = sorted(d for d in dirs if not d.startswith(".")) if whole else []
            for n in sorted(names):
                if _COLLECT_SKIP.search(n) or (only and not only.search(n)):
                    continue
                full = _short_path(os.path.join(here, n))
                add(full, os.path.relpath(full, src))
        return files, notes
    base = os.path.dirname(src)

    def beside(name, folder):
        f = os.path.normpath(os.path.join(folder, name.replace("\\", "/")))
        if not os.path.isfile(_long_path(f)):
            notes.append(f"{os.path.basename(src)}: «{name}» is named and not there")
            return None
        inside = os.path.normcase(f).startswith(os.path.normcase(base + os.sep))
        return f, (os.path.relpath(f, base) if inside else os.path.basename(f))

    add(src, os.path.basename(src))
    ext = os.path.splitext(src)[1].lower()
    if ext == ".obj":
        for m in re.finditer(r"^\s*mtllib\s+(.+?)\s*$", _read_text(src), re.M):
            whole = m.group(1)
            names = [whole] if os.path.isfile(_long_path(os.path.join(base, whole))) else whole.split()
            for name in names:
                got = beside(name, base)
                if not got:
                    continue
                add(*got)
                for tex in _mtl_texture_names(_read_text(got[0])):
                    t = beside(tex, os.path.dirname(got[0]))
                    if t:
                        add(*t)
    elif ext == ".gltf":
        try:
            g = json.loads(_read_text(src) or "{}")
        except ValueError:
            g = {}
        for part in list(g.get("buffers") or []) + list(g.get("images") or []):
            uri = str((part or {}).get("uri") or "")
            if uri and not re.match(r"^[a-z][a-z0-9+.-]*:", uri, re.I):
                got = beside(urllib.parse.unquote(uri), base)
                if got:
                    add(*got)
    return files, notes


def _sha256_of(path, chunk=1 << 20):
    h = hashlib.sha256()
    with open(_long_path(path), "rb") as fh:
        for b in iter(lambda: fh.read(chunk), b""):
            h.update(b)
    return h.hexdigest()


def _inside(child, parent):
    c, p = os.path.normcase(os.path.normpath(child)), os.path.normcase(os.path.normpath(parent))
    try:
        return os.path.commonpath([c, p]) == p
    except ValueError:
        return False


#: MICRO-CONSOLIDA-2 · sha256 of the files already hashed, by (real path,
#: size, mtime): «Consolida per…» and the check verify every version's file
#: against its stamp, and a file hashed once is not hashed again until it changes
_SHA_MEMO = {}


def _sha256_memo(path):
    st = os.stat(path)
    key = (os.path.realpath(path), st.st_size, st.st_mtime_ns)
    hit = _SHA_MEMO.get(key)
    if hit is None:
        h = hashlib.sha256()
        with open(path, "rb") as fh:
            for chunk in iter(lambda: fh.read(1 << 20), b""):
                h.update(chunk)
        hit = _SHA_MEMO[key] = h.hexdigest()
    return hit


#: MICRO-ARCHIVE-ASSET · the measures of the versions' glTF / glb by the
#: file's sha256 (and its path, for a .gltf whose textures sit beside it):
#: measured once, kept between calls — a list asked again is immediate.
_MEASURE_MEMO = {}
#: MICRO-ARCHIVE-ASSET-2 · where each ``POST /assets/list`` is, by the page's
#: token: ``{phase, n, total, at}`` (``GET /assets/progress``)
_ASSET_PROGRESS = {}
#: MICRO-ASSETS-3TZ · when the page last asked GET /assets/progress, by token:
#: a measure of tiles no page asks after any more stops
_ASSET_SEEN = {}


def _asset_progress(token, phase, n=0, total=0, **more):
    """``more``: the phase's words (``tiles``: ``name`` of the tileset)."""
    if not token:
        return
    import time as _t
    _ASSET_PROGRESS[str(token)] = {"phase": phase, "n": int(n), "total": int(total), "at": _t.time(), **more}
    # the old ones go (a page that never asked again)
    for k in [k for k, v in _ASSET_PROGRESS.items() if _t.time() - v["at"] > 600]:
        _ASSET_PROGRESS.pop(k, None)


#: MICRO-TESTATA-CLOUD · «Scarica e misura»: the downloads asked by the page,
#: by token — ``{state, n, total, bytes, bytes_total, current, errors,
#: cancel}`` (``GET /fs/hydrate?token=``)
_HYDRATE = {}


def _hydrate_plan(paths):
    """The files of ``paths`` that are in the cloud, each with its size (a
    stat: nothing is read) → ``{files: [{path, bytes}], n, bytes}``."""
    files, seen = [], set()
    for raw in paths:
        full = _short_path(os.path.realpath(_long_path(os.path.expanduser(str(raw)))))
        if full in seen or not _is_cloud_placeholder(full):
            continue
        seen.add(full)
        try:
            size = os.stat(_long_path(full)).st_size
        except OSError:
            continue
        files.append({"path": full, "bytes": size})
    return {"files": files, "n": len(files), "bytes": sum(f["bytes"] for f in files)}


def _hydrate_run(token, files):
    """Download ``files`` by reading them through (the cloud's provider
    fetches the bytes on the first read), one at a time; ``cancel`` is looked
    at between chunks — a provider that fetches a whole file on the first
    read finishes that file first."""
    job = _HYDRATE[token]
    for f in files:
        if job["cancel"]:
            break
        job["current"] = os.path.basename(f["path"])
        try:
            complete = False
            with open(_long_path(f["path"]), "rb") as fh:
                while not job["cancel"]:
                    chunk = fh.read(1 << 20)
                    if not chunk:
                        complete = True
                        break
                    job["bytes"] += len(chunk)
            if complete and _FAKE_CLOUD:
                import time as _t
                _t.sleep(float(os.environ.get("EM_BRIDGE_FAKE_CLOUD_DELAY") or 0))
                _FAKE_HYDRATED.add(os.path.realpath(f["path"]))
            # read to its end: its bytes are here, even when a cancel came meanwhile
            if complete:
                job["n"] += 1
                job["done_paths"].append(f["path"])
        except OSError as exc:
            job["errors"].append({"path": f["path"], "error": str(exc)})
    job["current"] = ""
    job["state"] = "cancelled" if job["cancel"] else "done"


def _measure_by_sha(resolved, progress=None):
    """A ``measure`` for s3Dgraphy's ``consolidate`` / ``asset_list`` from the
    resolver's answers on this computer: each version's .glb / .gltf measured
    (``measure_gltf``) once per sha256 (``_sha256_memo``: by path, size and
    time), the result kept in ``_MEASURE_MEMO``. ``progress(n, total)``: told
    at each file measured for the first time (MICRO-ARCHIVE-ASSET-2)."""
    from s3dgraphy.resources.use_profiles import measure_gltf
    paths = {str(r.get("id")): r.get("path") for r in resolved or [] if r.get("path")}
    total = len({p for p in paths.values() if str(p).lower().endswith((".glb", ".gltf"))})
    seen = set()

    def measure(entry):
        path = paths.get(str(entry.get("id")))
        if not path or not os.path.isfile(path) or not path.lower().endswith((".glb", ".gltf")):
            return None
        # MICRO-TESTATA-CLOUD · never by itself on a file not downloaded
        if _is_cloud_placeholder(path):
            return None
        if progress is not None and path not in seen:
            seen.add(path)
            progress(len(seen), total)
        try:
            key = (_sha256_memo(path), path if path.lower().endswith(".gltf") else "")
        except OSError:
            return None
        if key not in _MEASURE_MEMO:
            try:
                _MEASURE_MEMO[key] = measure_gltf(path)
            except Exception:  # noqa: BLE001 — unreadable: the graph's estimate
                _MEASURE_MEMO[key] = None
        return _MEASURE_MEMO[key]
    return measure


#: MICRO-ARCHIVE-ASSET-3 · a tileset's tiles measured by their heads, by
#: (path, size, mtime) of its root (tileset.json or .3tz)
_TILES_MEMO = {}
#: MICRO-ASSETS-3TZ · over this many tiles a tileset is measured on a sample
#: stratified by level and the rest estimated («stimato»): Metashape's 3tz of
#: Templu Mare has 236.608 tiles; «Misura tutto» (``tiles_full``) reads them all
TILES_SAMPLE_OVER = int(os.environ.get("EM_TILES_SAMPLE_OVER") or 50000)
#: the tiles of the sample (each level has at least TILES_SAMPLE_MIN, or all its own)
TILES_SAMPLE_N = int(os.environ.get("EM_TILES_SAMPLE_N") or 4000)
TILES_SAMPLE_MIN = 64
#: a measure no page asks after for this long stops (the page closed, or asked again)
TILES_ABANDON_S = float(os.environ.get("EM_TILES_ABANDON_S") or 20)
#: one measure per tileset at a time: a lock per memo key, the tokens waiting
_TILES_GUARD = threading.Lock()
_TILES_LOCKS = {}
_TILES_WAIT = {}


class _TilesAbandoned(Exception):
    """No page waits for this measure any more."""


def _tiles_disk_dir() -> pathlib.Path:
    return pathlib.Path(os.environ.get("EM_BRIDGE_STATE_DIR")
                        or (pathlib.Path.home() / ".config" / "emstudio")) / "cache" / "tiles"


def _tiles_disk_file(key) -> pathlib.Path:
    return _tiles_disk_dir() / (hashlib.sha1(json.dumps(list(key)).encode("utf-8")).hexdigest() + ".json")


def _tiles_disk_get(key):
    """MICRO-ASSETS-3TZ · the measure kept on disk for (path, size, mtime): a
    restart of EMStudio does not measure a 3tz of 6,5 GB again."""
    try:
        with open(_tiles_disk_file(key), encoding="utf-8") as fh:
            got = json.load(fh)
        return got["stats"] if got.get("key") == list(key) else None
    except (OSError, ValueError, KeyError, TypeError):
        return None


def _tiles_disk_put(key, stats):
    try:
        f = _tiles_disk_file(key)
        f.parent.mkdir(parents=True, exist_ok=True)
        tmp = f.with_suffix(".tmp")
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump({"key": list(key), "stats": stats}, fh)
        os.replace(tmp, f)
    except OSError:
        pass


class _TileReader:
    """``read_at(p, offset, length)`` for the files of a tileset: in its
    folder (beside ``tileset.json``) or the members of a ``.3tz`` through ONE
    ``ZipFile`` (its central directory read once). A STORED member is read at
    its bytes; a DEFLATED one (Metashape's 3tz) is inflated as a stream up to
    the bytes asked — never whole, never twice: the bytes inflated of the
    member being read are kept until another member is asked. ``opens``
    counts the members opened, ``inflated`` the bytes inflated (MICRO-ASSETS-3TZ)."""

    def __init__(self, path):
        self.path = path
        self.opens = 0
        self.inflated = 0
        self.zf = None
        self._raw = None
        self._cur = None          # (member name, its stream, its bytes so far)
        if path.lower().endswith(".3tz"):
            self.zf = zipfile.ZipFile(_long_path(path))
            self.infos = {i.filename: i for i in self.zf.infolist()}
            self._starts = {}
        else:
            self.folder = os.path.dirname(path) if path.lower().endswith(".json") else path

    def load_json(self, p):
        if self.zf is None:
            try:
                with open(_long_path(os.path.join(self.folder, *p.split("/"))), "rb") as fh:
                    return json.loads(fh.read().decode("utf-8"))
            except OSError:
                return None
        i = self.infos.get(p)
        return json.loads(self.zf.read(i).decode("utf-8")) if i is not None else None

    def size_of(self, p):
        if self.zf is None:
            try:
                return os.path.getsize(_long_path(os.path.join(self.folder, *p.split("/"))))
            except OSError:
                return None
        i = self.infos.get(p)
        return int(i.file_size) if i is not None else None

    def read_at(self, p, off, n):
        if self.zf is None:
            with open(_long_path(os.path.join(self.folder, *p.split("/"))), "rb") as fh:
                fh.seek(off)
                return fh.read(n)
        import struct
        i = self.infos.get(p)
        if i is None:
            raise OSError(f"{p}: not in the archive")
        if i.compress_type == zipfile.ZIP_STORED:
            if self._raw is None:
                self._raw = open(_long_path(self.path), "rb")
            if p not in self._starts:
                self.opens += 1
                self._raw.seek(i.header_offset)
                nlen, xlen = struct.unpack("<HH", self._raw.read(30)[26:30])
                self._starts[p] = i.header_offset + 30 + nlen + xlen
            n = max(0, min(n, i.file_size - off))
            self._raw.seek(self._starts[p] + off)
            return self._raw.read(n)
        if self._cur is None or self._cur[0] != p:
            self._close_member()
            self.opens += 1
            self._cur = (p, self.zf.open(i), bytearray())
        _p, stream, buf = self._cur
        want = min(off + n, i.file_size)
        while len(buf) < want:
            chunk = stream.read(max(want - len(buf), 4096))
            if not chunk:
                break
            self.inflated += len(chunk)
            buf += chunk
        return bytes(buf[off:off + n])

    def _close_member(self):
        if self._cur is not None:
            try:
                self._cur[1].close()
            except Exception:  # noqa: BLE001
                pass
            self._cur = None

    def close(self):
        self._close_member()
        for h in (self._raw, self.zf):
            if h is not None:
                try:
                    h.close()
                except Exception:  # noqa: BLE001
                    pass
        self._raw = self.zf = None


def _tile_range_reader(path):
    """``(read_at, closer)`` for the files of a tileset (:class:`_TileReader`)."""
    r = _TileReader(path)
    return r.read_at, r


def _tiles_sample(tree, names, size_of=None):
    """MICRO-ASSETS-3TZ · the tiles to read of ``names``: all of them up to
    TILES_SAMPLE_OVER, else a sample stratified by level (each level its share
    of TILES_SAMPLE_N, at least TILES_SAMPLE_MIN or all its own, evenly spaced
    in the tree's order) and, with ``size_of`` (the central directory's sizes:
    nothing read), the level's largest files too — the heaviest tiles, that
    an even sample misses (Templu Mare 2013: 8.474 triangles at most in the
    even sample, 15.134 in all; MEASURED 11 Nov 2026) → ``(picked, {depth:
    [tiles of the level, the even ones]}, the even ones)``; the second None
    when all are read."""
    if len(names) <= TILES_SAMPLE_OVER:
        return names, None, set(names)
    depth = {n["uri"]: int(n.get("depth") or 0) for n in tree["nodes"].values() if n.get("uri")}
    by = {}
    for u in names:
        by.setdefault(depth.get(u, 0), []).append(u)
    picked, strata, even = [], {}, set()
    for d in sorted(by):
        lv = by[d]
        k = min(len(lv), max(TILES_SAMPLE_MIN, round(TILES_SAMPLE_N * len(lv) / len(names))))
        ev = [lv[int((j + 0.5) * len(lv) / k)] for j in range(k)]
        even.update(ev)
        big = []
        if size_of is not None and k < len(lv):
            big = sorted(lv, key=lambda u: -(size_of(u) or 0))[:max(TILES_SAMPLE_MIN // 4, k // 4)]
        seen = set(ev)
        picked += ev + [u for u in big if u not in seen]
        strata[d] = [len(lv), k]
    return picked, strata, even


def _tiles_measure(tree, reader, *, full=False, progress=None, alive=None):
    """The tiles of ``tree`` read by their heads (s3Dgraphy's ``tile_head``)
    → the stats of ``tileset_fit.measure_tiles`` (``tiles, read, per_tile,
    max_triangles, max_texture_side``); over TILES_SAMPLE_OVER (and not
    ``full``) a sample stratified by level, the rest estimated level by level
    (each tile read standing for its share of its level): ``estimated``,
    ``sampled``. ``progress(n, total)`` every 200 tiles; ``alive()`` False
    stops it (:class:`_TilesAbandoned`)."""
    from s3dgraphy.resources import tileset_fit as F
    names = F.tiles_of(tree)
    picked, strata, even = (names, None, None) if full else _tiles_sample(tree, names, getattr(reader, "size_of", None))
    depth = {n["uri"]: int(n.get("depth") or 0) for n in tree["nodes"].values() if n.get("uri")} if strata else {}
    per, by = [], {}
    for j, p in enumerate(picked):
        if j % 200 == 0:
            if alive is not None and not alive():
                raise _TilesAbandoned()
            if progress is not None:
                progress(j, len(picked))
        h = F.tile_head(reader.read_at, p)
        if h is not None:
            rec = [int(h["triangles"]), int(h["texture_side"])]
            per.append(rec)
            if strata and p in even:
                by.setdefault(depth.get(p, 0), []).append(rec)
    if progress is not None:
        progress(len(picked), len(picked))
    out = {"tiles": len(names), "read": len(per), "per_tile": per,
           "max_triangles": max((x[0] for x in per), default=0),
           "max_texture_side": max((x[1] for x in per), default=0)}
    if strata:
        # the rest estimated from the even ones (the largest are not its
        # share of the level: they say the most, not how many)
        est = []
        for d, (n_lv, k) in strata.items():
            recs = by.get(d) or []
            want = round(n_lv * len(recs) / k) if k else 0
            est += [recs[int(j * len(recs) / want)] for j in range(want)] if recs else []
        # the most of one tile said by every tile read, the largest too
        top = sorted(per, key=lambda x: (-x[0], -x[1]))[:1] + sorted(per, key=lambda x: (-x[1], -x[0]))[:1]
        extra = [x for i, x in enumerate(top) if x not in est and x not in top[:i]]
        est = est[:max(0, len(est) - len(extra))] + extra
        out.update({"read": len(est), "per_tile": est, "estimated": True,
                    "sampled": len(picked), "sample_read": len(per)})
    return out


def _tiles_alive(key, started):
    """Does a page still wait for the measure of ``key``? A caller with no
    token always does; a page's token while it asks GET /assets/progress."""
    toks = _TILES_WAIT.get(key) or {}
    if not toks or "" in toks:
        return True
    now = time.time()
    return any(now - _ASSET_SEEN.get(t, started) < TILES_ABANDON_S for t in toks)


def _tiles_by_path(resolved, token="", full=False):
    """A ``tiles`` for s3Dgraphy's ``asset_list`` (MICRO-ARCHIVE-ASSET-3): a
    tileset version's tiles, each measured by its head (``tileset_fit``:
    the wrapper, the glb's JSON, the first bytes of its images — never the
    geometry), from its tileset.json or .3tz on this computer; None when the
    file is not here, is in the cloud, or the s3dgraphy has no tileset_fit.

    MICRO-ASSETS-3TZ: the tree and the heads through one ZipFile (a deflated
    member inflated only up to its head); over TILES_SAMPLE_OVER tiles a
    sample, the rest estimated (``full``: all); the phase ``tiles`` said to
    every page waiting (``{n, total, name}``); one measure per (path, size,
    mtime) at a time — a second asking waits for the first and takes its memo
    —, kept on disk; a measure no page waits for any more stops.
    ``tiles.estimated``: the ids whose stats are a sample's."""
    try:
        from s3dgraphy.resources import detail as D
        from s3dgraphy.resources import tileset_fit as F  # noqa: F401
    except ImportError:
        return None
    paths = {str(r.get("id")): r.get("path") for r in resolved or [] if r.get("path")}
    estimated = {}

    def usable(stats):
        return stats is not None and (not full or not stats.get("estimated"))

    def tiles(entry):
        path = paths.get(str(entry.get("id")))
        if not path or not os.path.exists(path) or _is_cloud_placeholder(path):
            return None
        try:
            st = os.stat(path)
            key = (os.path.realpath(path), st.st_size, st.st_mtime)
        except OSError:
            return None
        with _TILES_GUARD:
            lock = _TILES_LOCKS.setdefault(key, threading.Lock())
            w = _TILES_WAIT.setdefault(key, {})
            w[token] = w.get(token, 0) + 1
        try:
            with lock:
                got = _TILES_MEMO.get(key)
                if not usable(got):
                    disk = _tiles_disk_get(key)
                    if usable(disk):
                        got = _TILES_MEMO[key] = disk
                if not usable(got):
                    name = os.path.basename(path.rstrip("/\\")) if not path.lower().endswith(".json") \
                        else os.path.basename(os.path.dirname(path))
                    started = time.time()

                    def say(n, total):
                        for t in list(_TILES_WAIT.get(key) or {}):
                            _asset_progress(t, "tiles", n, total, name=name)
                    reader = None
                    try:
                        say(0, 0)
                        reader = _TileReader(path)
                        tree = D.read_tileset(reader.load_json, "tileset.json", size_of=reader.size_of)
                        got = _tiles_measure(tree, reader, full=full, progress=say,
                                             alive=lambda: _tiles_alive(key, started))
                        _TILES_MEMO[key] = got
                        _tiles_disk_put(key, got)
                    except _TilesAbandoned:
                        got = None
                    except Exception:  # noqa: BLE001 — unreadable: not known
                        got = _TILES_MEMO[key] = None
                    finally:
                        if reader is not None:
                            reader.close()
        finally:
            with _TILES_GUARD:
                w = _TILES_WAIT.get(key) or {}
                w[token] = w.get(token, 1) - 1
                if w.get(token, 0) <= 0:
                    w.pop(token, None)
        if got and got.get("estimated"):
            estimated[str(entry.get("id"))] = got
        return got
    tiles.estimated = estimated
    tiles.paths = paths
    return tiles


def _tiles_estimated_on(out, estimated):
    """MICRO-ASSETS-3TZ · s3Dgraphy's ``asset_list`` keeps the tiles' counts
    only: a tileset measured on a sample says it («stimato») in its version
    and in each target's cell that loads it."""
    if not estimated:
        return
    for a in out.get("assets") or []:
        for v in a.get("versions") or []:
            st = estimated.get(str(v.get("id")))
            if st and isinstance(v.get("tiles"), dict):
                v["tiles"].update({"estimated": True, "sampled": st.get("sampled"), "sample_read": st.get("sample_read")})
        for c in (a.get("targets") or {}).values():
            st = estimated.get(str((c or {}).get("loads") or ""))
            if st and isinstance(c.get("tiles"), dict):
                c["tiles"].update({"estimated": True, "sampled": st.get("sampled")})
                c["why"] = f"{c.get('why') or ''} (stimato su un campione di {st.get('sampled')} tile)".strip()


def _cloud_paths_on_versions(graph, out, cloud):
    """MICRO-TESTATA-CLOUD · each version of ``asset_list`` whose file (or
    one of its files) is in the cloud gets ``in_cloud``, ``cloud_paths`` and
    ``cloud_bytes`` (a stat), so the page can say «nel cloud» and ask
    «Scarica e misura» for a row, a group or a selection."""
    from s3dgraphy.resources import consolidate as C
    for a in out.get("assets") or []:
        for v in a.get("versions") or []:
            try:
                ids = [v["id"]] + [f["id"] for f in C._files(graph, {"id": v["id"], "url": v.get("url")})]
            except Exception:  # noqa: BLE001
                ids = [v["id"]]
            paths = sorted({cloud[i] for i in ids if i in cloud})
            if not paths:
                continue
            size = 0
            for p in paths:
                try:
                    size += os.stat(_long_path(p)).st_size
                except OSError:
                    pass
            v.update({"in_cloud": True, "state": "in_cloud", "cloud_paths": paths, "cloud_bytes": size})
    out.setdefault("counts", {})["in_cloud"] = sum(1 for a in out.get("assets") or []
                                                   for v in a.get("versions") or [] if v.get("in_cloud"))


def _before_after_now(handler, GC, graph, objs, body, em_folder):
    """``graph_compose.before_after`` with the sha256 of TODAY of the versions
    the objects show (MICRO-CONSOLIDA-2: a version modified after its stamp is
    said); an s3dgraphy without ``files_now`` gives the before/after as before."""
    want = set()
    for o in objs or []:
        props = (o.get("tags") or o.get("props") or {}) if isinstance(o, dict) else {}
        if props.get("em_version_id"):
            want.add(str(props["em_version_id"]))
    files_now = {}
    if want:
        try:
            from s3dgraphy.project_tree import find_project_root
            from s3dgraphy.resources import locate as L
            root = find_project_root(em_folder) if em_folder else None
            for e in L.entries_of(graph):
                if e["id"] in want:
                    r = _resolve_cloud_safe(L.resolve, e, project_root=root,
                                            base_dirs=[em_folder] if em_folder else [],
                                            hasher=_sha256_memo, verify=True)
                    if r.get("changed"):
                        files_now[e["id"]] = str(r.get("sha256_now") or "")
        except Exception:  # noqa: BLE001 — no radar, the before/after stays
            files_now = {}
    try:
        return GC.before_after(graph, objs, files_now=files_now)
    except TypeError:
        return GC.before_after(graph, objs)


def _real_dest(path):
    """A destination that may not exist yet, resolved as the disk will: its
    nearest existing folder through `realpath` (a link, `/tmp` → `/private/tmp`
    on the Mac, a junction on Windows), the rest as written. Measured: without
    it a study under /tmp refused every destination as «not inside» its own
    (realpath'd) folder."""
    p = os.path.normpath(os.path.expanduser(path))
    rest = []
    while p and not os.path.exists(_long_path(p)):
        p, tail = os.path.split(p)
        if not tail:
            break
        rest.insert(0, tail)
    base = _short_path(os.path.realpath(_long_path(p))) if p else p
    return os.path.join(base, *rest) if rest else base


def _collect(root, items, *, run=False):
    """The plan of «Raccogli le risorse…» (`run` False) or its copy (`run`
    True). `root`: the study's folder, every destination inside it; `items`:
    `{id, src, dest}`, `dest` the folder the set goes to. Per item its files
    (`new` / `there` / `conflict`), their bytes, after a run each copy's
    sha256 checked against its source's."""
    out, total, copied = [], 0, 0
    planned = set()           # a file two items share (an OBJ and its folder): counted once
    for it in items:
        rid = str(it.get("id") or "")
        src = _short_path(os.path.realpath(_long_path(os.path.expanduser(str(it.get("src") or "")))))
        dest = _real_dest(str(it.get("dest") or "")) if it.get("dest") else ""
        rec = {"id": rid, "src": _out_path(src), "dest": _out_path(dest), "files": [], "notes": [], "ok": False}
        out.append(rec)
        if not src or not os.path.exists(_long_path(src)):
            rec["error"] = "not on this computer"
            continue
        if not _fs_inside_roots(src):
            rec["error"] = "outside the served folders"
            continue
        if not dest or not _inside(dest, root):
            rec["error"] = "the destination is not inside the study's folder"
            continue
        files, rec["notes"] = _collect_set(src, packaging=str(it.get("packaging") or ""),
                                           url_type=str(it.get("url_type") or ""))
        ok = True
        for f, rel in files:
            to = os.path.normpath(os.path.join(dest, rel))
            try:
                size = os.stat(_long_path(f)).st_size
            except OSError:
                rec["notes"].append(f"{os.path.basename(f)}: cannot be read")
                ok = False
                continue
            row = {"src": _out_path(f), "dest": _out_path(to), "bytes": size}
            key = os.path.normcase(to)
            if not run and key in planned:
                row["state"] = "shared"
                rec["files"].append(row)
                continue
            planned.add(key)
            if os.path.exists(_long_path(to)):
                same = os.stat(_long_path(to)).st_size == size and _sha256_of(to) == _sha256_of(f)
                row["state"] = "there" if same else "conflict"
                ok = ok and same
            else:
                row["state"] = "new"
                total += size
            if run and row["state"] == "new":
                part = to + ".em-part"
                try:
                    os.makedirs(_long_path(os.path.dirname(to), always=True), exist_ok=True)
                    h = hashlib.sha256()
                    with open(_long_path(f), "rb") as a, open(_long_path(part), "wb") as b:
                        for chunk in iter(lambda: a.read(1 << 20), b""):
                            h.update(chunk)
                            b.write(chunk)
                    # the copy read back from the disk, not the bytes we wrote
                    if _sha256_of(part) != h.hexdigest():
                        raise OSError(0, "the copy's sha256 differs from its source's")
                    try:
                        st = os.stat(_long_path(f))
                        os.utime(_long_path(part), (st.st_atime, st.st_mtime))
                    except OSError:
                        pass
                    os.replace(_long_path(part), _long_path(to))
                    row["state"], row["sha256"] = "copied", h.hexdigest()
                    copied += size
                except OSError as exc:
                    try:
                        os.remove(_long_path(part))      # only the half-copy this call made
                    except OSError:
                        pass
                    row["state"], row["error"] = "failed", exc.strerror or str(exc)
                    ok = False
            rec["files"].append(row)
        rec["ok"] = ok and bool(files)
    return {"ok": True, "items": out, "bytes": total, "copied": copied}


#: Directories `/fs/list` and `/fs/file` may reach (W1), from `--fs-root`
#: (repeatable) or `EM_BRIDGE_FS_ROOTS` (os.pathsep- or comma-separated).
#:
#: The default is the EMStudio checkout — one project folder, not the disk. This
#: is the whole security story of the two routes and it is deliberately dull:
#: there is no "browse anywhere" mode to turn on by accident, so the way to see
#: another folder is to NAME it at launch. A path that resolves (realpath, so
#: symlinks are followed BEFORE the check) outside every root is 403 — the same
#: confinement `_manifest_rel_path` already applies to a scanned folder, hoisted
#: to a place two public routes can share.
_FS_ROOTS: list[str] = []

#: WHOLE-DISK mode — opt-in, and the opposite of an accident.
#:
#: The sandbox above exists for a real reason: an `<img src>` from any page in the
#: same browser is a no-cors request, and a folder of excavation data is not
#: something to hand out on the strength of "the page cannot read the pixels
#: back". So confinement to named roots stays the DEFAULT.
#:
#: But a single-user desktop run has a different shape of problem: the person is
#: the operator, the machine is theirs, and a file picker that cannot leave two
#: bookmarked folders is a picker that cannot do its job (E.D., 2026-08-24 — "deve
#: pescare tutti i percorsi del computer"). So there is now a switch, and it is a
#: switch: `--fs-all` / `EM_BRIDGE_FS_ALL=1`, announced at startup, reported by
#: `/health` and by `/fs/roots`, so it can never be a surprise or a default
#: somebody inherited. The Origin gate is UNCHANGED — this widens WHAT is
#: reachable, never WHO may ask.
_FS_ALL = False


#: Where a browser-picked file is staged, and how big it may be. Under the state
#: directory so it lives with the bridge's other remembered things, and cleanable
#: by hand — nothing here deletes a file somebody may still be mapping.
_STAGE_MAX = int(os.environ.get("EM_BRIDGE_STAGE_MAX") or (64 * 1024 * 1024))


def _stage_dir() -> pathlib.Path:
    return pathlib.Path(
        os.environ.get("EM_BRIDGE_STAGE_DIR")
        or (pathlib.Path(os.environ.get("EM_BRIDGE_STATE_DIR")
                         or (pathlib.Path.home() / ".config" / "emstudio"))
            / "staged"))


def _fs_all_from_env() -> bool:
    return (os.environ.get("EM_BRIDGE_FS_ALL") or "").strip().lower() in (
        "1", "true", "yes", "on")


def _fs_scope() -> str:
    """`whole-disk` or `roots` — the word `/health` and the UI both print."""
    return "whole-disk" if _FS_ALL else "roots"


def _fs_places() -> list:
    """The PLACES a file picker starts from — the same idea as Blender's File
    View sidebar: Home and its usual folders, plus the mounted volumes.

    Computed, never configured: these are facts about the machine. Each one says
    whether it is currently `served`, because in the default (confined) mode a
    place is a *destination* only once somebody has granted it — and a picker that
    offered a row leading to a 403 would be a dead end with a nice icon.
    """
    home = pathlib.Path.home()
    out = []

    seen = set()

    def add(label, path, kind):
        full = os.path.realpath(str(path))
        if not os.path.isdir(full) or full in seen:
            # de-duplicated by REALPATH: on macOS `/Volumes/Macintosh HD` and `/`
            # are the same volume, and a sidebar that lists it twice looks like a
            # bug in the sidebar (measured — it did).
            return
        seen.add(full)
        out.append({"label": label, "path": full, "kind": kind,
                    "served": _fs_inside_roots(full)})

    add("Home", home, "home")
    for name in ("Desktop", "Documents", "Downloads", "Pictures", "Movies",
                 "Music"):
        add(name, home / name, "user")
    # the volumes, per platform. macOS mounts under /Volumes, Linux under
    # /media/<user> or /mnt; on Windows the drive letters are the volumes.
    if sys.platform == "darwin":
        add("Macintosh HD", "/", "volume")
        for entry in sorted(_listdir_safe("/Volumes")):
            add(entry, os.path.join("/Volumes", entry), "volume")
    elif sys.platform.startswith("win"):
        import string
        for letter in string.ascii_uppercase:
            add(f"{letter}:", f"{letter}:\\", "volume")
    else:
        add("/", "/", "volume")
        for base in ("/media", "/mnt", f"/media/{os.environ.get('USER', '')}"):
            for entry in sorted(_listdir_safe(base)):
                add(entry, os.path.join(base, entry), "volume")
    return out


def _listdir_safe(path: str) -> list:
    try:
        return [e for e in os.listdir(path) if not e.startswith(".")]
    except OSError:
        return []


# ── CAMPAGNA · the header row of a spreadsheet ──────────────────────────────

def _is_sheet(path: str) -> bool:
    return str(path).lower().endswith((".xlsx", ".xlsm", ".xls"))


def _sheet_header(api, path: str, sheet=None) -> dict:
    """The PROPOSED header row of a sheet, and its first rows — s3Dgraphy's
    `api.sheet_header` (dev26: the rule the bridge used to compute here, moved
    into the library with a guard on the expected names), in the wire shape
    the mapping editor already reads."""
    if hasattr(api, "sheet_header"):
        r = api.sheet_header(path, sheet)
        preview = [[str(v)[:40] for v in row] for row in (r.get("preview") or [])[:8]]
        return {"header_proposal": int(r.get("proposal") or r.get("header_row") or 1),
                "header_preview": preview,
                "header_columns": max((len(row) for row in preview), default=0),
                "header_reason": r.get("reason") or "",
                # DEV29 B7 · the registered mappings this sheet looks like
                # (s3Dgraphy dev29 A7: sheet_header tries them when nothing is
                # expected), best first — the editor proposes the first
                "header_recognised": list(r.get("recognised") or [])}
    return {"header_proposal": 1, "header_preview": [], "header_columns": 0,
            "header_reason": "this s3dgraphy has no api.sheet_header"}


def _sheet_fields(path: str, sheet, header_row: int, samples: int) -> dict:
    """The fields of a sheet whose header is on `header_row` — s3Dgraphy's own
    field form (`_field`), read from that row instead of the first."""
    import pandas as pd
    from s3dgraphy.mappings.authoring import _field
    book = pd.ExcelFile(path)
    sheets = list(book.sheet_names)
    chosen = sheet if sheet in sheets else sheets[0]
    frame = book.parse(chosen, header=header_row - 1, nrows=samples)
    frame = frame.loc[:, [c for c in frame.columns if not str(c).startswith("Unnamed:")
                          or frame[c].notna().any()]]
    return {"format": "xlsx", "source": path, "table": chosen, "tables": sheets,
            # an empty cell is empty, not the word «nan»
            "fields": [_field(str(c), [None if pd.isna(v) else v for v in frame[c].values])
                       for c in frame.columns]}


def _compose_resources(targets, inputs):
    """The outputs and the declared inputs of a composed step as em.json nodes
    and edges, each resource made by ``api.add_resource`` (RISORSA-FILE).

    What the bridge wrote by hand until 1.6.17 — ``checksum``, ``media_type``,
    ``packaging``, ``tier``, ``size_bytes``, ``primitives``, ``format`` on an
    output; ``checksum`` and ``size_bytes`` on an input — goes where
    ``add_resource`` puts it. An output with ``files`` (``[{path, digest,
    size_bytes, media_type, role}]``, the entry point first) becomes a resource
    of several files; its own ``digest`` is then the digest of the members
    (dtcstamp ``members_digest``) and stays on the resource as ``checksum``.
    """
    from s3dgraphy import api
    from s3dgraphy.graph import Graph

    tiers = ("master", "distribution")
    packagings = ("file", "directory", "archive", "file_set", "datablock")
    scratch = Graph("compose")
    for out, _full, _sp in targets:
        extra = {"checksum": out.get("digest")}
        for key in ("media_type", "format"):
            if out.get(key) not in (None, "", {}):
                extra[key] = out[key]
        members = [
            {k: v for k, v in (("path", f.get("path")), ("checksum", f.get("digest")),
                               ("size_bytes", f.get("size_bytes")),
                               ("media_type", f.get("media_type")),
                               ("role", f.get("role"))) if v not in (None, "")}
            for f in (out.get("files") or [])]
        kw = {}
        if out.get("packaging") in packagings:
            kw["packaging"] = out["packaging"]
        elif out.get("packaging") not in (None, ""):
            extra["packaging"] = out["packaging"]
        if out.get("tier") in tiers:
            kw["tier"] = out["tier"]
        elif out.get("tier") not in (None, ""):
            extra["tier"] = out["tier"]
        # CATENA · the stamp's title and description (dtcstamp 46b3b78):
        # emit_stamp writes self.label from the name and self.description
        # from the description — both optional, both a courtesy
        api.add_resource(scratch, resource_id=out["resource_id"],
                         name=out.get("name") or out["resource_id"],
                         description=str(out.get("description") or ""),
                         files=members,
                         size_bytes=out.get("size_bytes"),
                         primitives=out.get("primitives") or None,
                         data=extra, **kw)
    for inp in inputs:
        if scratch.find_node_by_id(inp["resource_id"]) is not None:
            continue
        declared = inp.get("declared")
        if isinstance(declared, dict):
            # RISORSA-FILE · a parent DECLARED and not stamped: an object of a
            # .blend (packaging datablock, a blend:// locator), a file nobody
            # stamped, a set of sources (a folder, or only a label). It enters
            # the graph so the step can name it; the stamp names it by id and
            # label only (`from` carries no path: the locator is private).
            kind = declared.get("kind")
            files, kw = [], {}
            if kind == "datablock" and declared.get("blend_file") and declared.get("datablock"):
                files = [{"blend_file": declared["blend_file"],
                          "datablock": declared["datablock"]}]
                kw = {"packaging": "datablock", "tier": "master"}
            elif kind == "file" and declared.get("path"):
                files = [{"path": declared["path"]}]
                kw = {"packaging": "file"}
            elif kind == "sources":
                if declared.get("path"):
                    files = [{"path": str(declared["path"]).rstrip("/") + "/"}]
                kw = {"packaging": "directory"}
            api.add_resource(scratch, resource_id=inp["resource_id"],
                             name=inp.get("label") or inp["resource_id"],
                             size_bytes=inp.get("size_bytes") or declared.get("size_bytes"),
                             files=files, data={"declared_only": True}, **kw)
            continue
        api.add_resource(scratch, resource_id=inp["resource_id"],
                         name=inp.get("label") or inp["resource_id"],
                         size_bytes=inp.get("size_bytes"),
                         data={"checksum": inp.get("digest")})
    em = api.graph_to_emjson(scratch)["graph"]
    nodes = [n for n in em["nodes"] if n.get("node_type") != "geo_position"]
    for n in nodes:
        # the top-level description the editor reads, next to data.description
        n.setdefault("description", (n.get("data") or {}).get("description", ""))
    return nodes, list(em["edges"])


def _scan_notes(api, folder: str) -> dict:
    """DEV29 B6 · what the orphan scan leaves out, said instead of dropped: the
    files whose name carries NO EM id (`photo_2022-02-07_11-47-54.jpg`, which the
    DosCo convention ignores — measured: it vanished from the scan of San
    Pietro), and the ids carried by more than one file (D.04, D.11). The id is
    read with s3Dgraphy's own DosCo prefix (`resources.fs_backend`), never a
    second rule here; an s3dgraphy without it says nothing.

    DEV30 A2 · through the public `s3dgraphy.resources.em_id_of` (dev30); an
    s3dgraphy older than that still has the private prefix it wraps."""
    try:
        from s3dgraphy.resources import em_id_of
    except Exception:
        try:
            from s3dgraphy.resources.fs_backend import _EM_ID_PREFIX
        except Exception:
            return {}

        def em_id_of(name):
            m = _EM_ID_PREFIX.match(name or "")
            return m.group(1) if m else None
    by_id: dict = {}
    no_id: list = []
    try:
        entries = api.scan_fs_resources(folder)
    except Exception:
        return {}
    for e in entries:
        file = os.path.basename(str(e.get("rel_path") or "")) or str(e.get("name") or "")
        name = str(e.get("name") or file)
        if not file or file.startswith(".") or e.get("present") is False:
            continue
        em_id = em_id_of(name)             # the same field the orphan scan reads
        if not em_id:
            no_id.append(file)
        else:
            by_id.setdefault(em_id, []).append(file)
    dup = {k: sorted(v) for k, v in sorted(by_id.items()) if len(v) > 1}
    return {"no_id": sorted(no_id), "duplicate_ids": dup}


def _room_fetch(room, sha256, dest):
    """The bytes of ``sha256`` from the room's store into ``dest``, checked
    against their digest before they are kept («Keep it on the disk too», and
    «Componi un .blend dal grafo» from the room). A ``dest`` already holding
    those bytes is ``already``; one holding others is never overwritten.
    → ``{path, bytes, already}``."""
    import urllib.request
    hexd = str(sha256).split(":")[-1].lower()
    if os.path.exists(dest):
        if _sha256_path(dest) == hexd:
            return {"path": dest, "bytes": os.path.getsize(dest), "already": True}
        raise FileExistsError(f"{dest} exists with other bytes: nothing is overwritten")
    base = str(room["base"]).rstrip("/")
    rid = urllib.parse.quote(str(room["room_id"]), safe="")
    headers = {"Authorization": f"Bearer {room['token']}"} if room.get("token") else {}
    req = urllib.request.Request(f"{base}/v1/rooms/{rid}/asset/sha256:{hexd}", headers=headers)
    with em_net.urlopen(req, timeout=600) as answer:
        data = answer.read()
    if hashlib.sha256(data).hexdigest() != hexd:
        raise ValueError("the bytes from the node are not the ones the graph names")
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    tmp = dest + ".part"
    with open(tmp, "wb") as fh:
        fh.write(data)
    os.replace(tmp, dest)
    return {"path": dest, "bytes": len(data), "already": False}


def _room_probe(room):
    """``on_node(hex)`` for a room ``{base, room_id, token}`` — the store's HEAD —
    or None when no room was given. The token stays in this call."""
    if not room or not room.get("base") or not room.get("room_id"):
        return None
    import urllib.request
    base = str(room["base"]).rstrip("/")
    rid = urllib.parse.quote(str(room["room_id"]), safe="")
    headers = {"Authorization": f"Bearer {room['token']}"} if room.get("token") else {}

    def on_node(hexd):
        req = urllib.request.Request(f"{base}/v1/rooms/{rid}/asset/sha256:{hexd}",
                                     method="HEAD", headers=headers)
        try:
            with em_net.urlopen(req, timeout=10):
                return True
        except Exception:  # noqa: BLE001 — 404, refused or down: not there for us
            return False
    return on_node


def _graph_names(doc):
    """The name of each graph of a container, in the order of `doc['graphs']`: its
    own name when it has one, else its key («shelf», or the graph's id)."""
    out = []
    for key, sec in (doc.get("graphs") or {}).items():
        name = sec.get("name") if isinstance(sec, dict) else None
        if not name and isinstance(sec, dict):
            name = (sec.get("data") or {}).get("name") if isinstance(sec.get("data"), dict) else None
        if isinstance(name, dict):
            name = next(iter(name.values()), "")
        out.append(str(name or key))
    return out


def _graphs_of(doc):
    from s3dgraphy import api
    sections = (list((doc.get("graphs") or {}).values())
                if isinstance(doc, dict) and doc.get("graphs") else None)
    return ([api.load_emjson({"header": doc.get("header") or {}, "graph": sec})[0]
             for sec in sections] if sections else [api.load_emjson(doc)[0]])


def _sha256_path(path):
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _object_store():
    """B1 · the bucket: any S3-compatible store, named by the S3_* environment
    (the same variables Heriverse uses). The reason it is not there is the answer."""
    from s3dgraphy import api
    if not hasattr(api, "open_object_store"):
        raise ValueError("this s3Dgraphy is too old for the bucket tools")
    if not (os.environ.get("S3_ENDPOINT") and os.environ.get("S3_BUCKET")):
        raise ValueError("no bucket configured: the bridge's environment has no S3_ENDPOINT / S3_BUCKET / "
                         "S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY (the variables Heriverse uses)")
    return api.open_object_store()


BUCKET_WHERE = ("the bridge's environment: S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, "
                "S3_SECRET_ACCESS_KEY (and S3_PREFIX) — the variables Heriverse uses; "
                "for the dev stack EMStudio/dev-stack/.env")


def _bucket_list(q):
    """MICRO-F p.1 · ``GET /bucket/list?prefix=&token=&limit=&q=``: the folders
    and the objects of the configured bucket, each with its ``s3://`` address.
    Not configured or not reachable is an answer (``configured``, ``reachable``,
    ``error``, ``where``), never a 500."""
    import time
    one = lambda k, d="": (q.get(k) or [d])[0]
    try:
        store = _object_store()
    except Exception as exc:  # noqa: BLE001 — not configured / s3dgraphy too old
        return {"ok": False, "configured": False, "error": str(exc), "where": BUCKET_WHERE}
    cfg = getattr(store, "config", None)
    base = (getattr(cfg, "prefix", "") or "").strip("/")
    prefix = one("prefix").lstrip("/")
    if base and not (prefix + "/").startswith(base + "/"):
        prefix = f"{base}/{prefix}" if prefix else f"{base}/"
    t0 = time.perf_counter()
    try:
        r = store.listing(prefix, token=one("token") or None, limit=int(one("limit", "500") or 500),
                          search=one("q").strip())
    except Exception as exc:  # noqa: BLE001 — StoreError / StoreUnavailable / network
        return {"ok": False, "configured": True, "reachable": False, "bucket": getattr(cfg, "bucket", ""),
                "endpoint": getattr(cfg, "endpoint", ""), "error": str(exc), "where": BUCKET_WHERE}
    ms = round((time.perf_counter() - t0) * 1000, 1)
    objs = [{**o, "name": o["key"].rsplit("/", 1)[-1], "address": store.locator(o["key"])}
            for o in r["objects"]]
    return {"ok": True, "configured": True, "reachable": True, "bucket": getattr(cfg, "bucket", ""),
            "endpoint": getattr(cfg, "endpoint", ""), "base": f"{base}/" if base else "", "prefix": prefix,
            "folders": r["folders"], "objects": objs, "next_token": r["next_token"],
            "truncated": r["truncated"], "scanned": r["scanned"], "ms": ms}


def _bucket_route(route, body):
    """B1 · disk ↔ bucket. The library compares, plans and frees; the bridge
    carries the question. A free is checked again byte for byte just before each
    file goes, whatever the page says."""
    from s3dgraphy import api
    store = _object_store()
    if route == "/bucket-check":
        folders = [os.path.abspath(os.path.expanduser(f)) for f in body.get("folders") or [] if f]
        root = body.get("project_root") or None
        rows = []
        for graph in _graphs_of(body["doc"]):
            part = _resolve_cloud_safe(api.resolve_files, graph, project_root=root, base_dirs=folders,
                                       cache_dirs=[], hasher=lambda p: _sha256_path(p) if os.path.getsize(p) <= 512 << 20 else "")
            rows += api.bucket_alignment(graph, part, store, deep=bool(body.get("deep")),
                                         hasher=_sha256_path)
        tally = {}
        for r in rows:
            tally[r["state"]] = tally.get(r["state"], 0) + 1
        return {"ok": True, "rows": rows, "summary": tally}
    if route == "/bucket-promote":
        for graph in _graphs_of(body["doc"]):
            if graph.find_node_by_id(body["resource_id"]) is not None:
                out = api.promote_to_bucket(graph, body["resource_id"],
                                            os.path.abspath(os.path.expanduser(body["path"])), store,
                                            hasher=_sha256_path)
                data = graph.find_node_by_id(body["resource_id"]).data
                return {"ok": True, **out, "data": {k: data.get(k) for k in ("url", "addresses", "checksum")}}
        raise ValueError("no such resource in the document")
    if route == "/files-free-plan":
        rows = body.get("rows") or []
        root = body.get("project_root")
        protect = [os.path.join(os.path.expanduser(root), ".em_cache")] if root else []
        plan = []
        for graph in _graphs_of(body["doc"]):
            plan += api.plan_free_local(graph, rows, protect=protect)
        return {"ok": True, "plan": plan}
    # /files-free-local
    root = body.get("project_root")
    allowed = [os.path.abspath(os.path.expanduser(f)) for f in ([root] if root else []) + (body.get("folders") or []) if f]
    plan = [p for p in body.get("plan") or []
            if any(os.path.abspath(p["path"]).startswith(a + os.sep) for a in allowed)]
    if len(plan) != len(body.get("plan") or []):
        raise ValueError("a file of the plan is outside the project's folders: nothing was freed")
    import time
    quarantine = os.path.join(os.path.expanduser(root or allowed[0]), ".em_freed",
                              time.strftime("%Y-%m-%d_%H%M%S")) if allowed else ""
    report = api.free_local_copies(plan, store, confirm_masters=body.get("confirm_masters") is True,
                                   permanent=body.get("permanent") is True, quarantine=quarantine,
                                   hasher=_sha256_path)
    return {"ok": True, "report": report, "quarantine": quarantine}


def _with_onedrive(doc, root):
    """MICRO-PERCORSI-WINDOWS p.4 · a copy of the document whose `onedrive://`
    locators name this computer's OneDrive folder (`root`, a setting of the
    machine, never of the study): `onedrive://Dottorato Bucarest/x.obj` →
    `<root>/Dottorato Bucarest/x.obj`. The library then finds them as any file.
    The page's document keeps its `onedrive://` — only the question changes."""
    root = str(root or "").strip()
    if not root or not isinstance(doc, (dict, list)):
        return doc
    out = json.loads(json.dumps(doc))

    def walk(x):
        if isinstance(x, dict):
            url = x.get("url")
            if isinstance(url, str) and url.lower().startswith("onedrive://"):
                x["url"] = os.path.join(root, *[p for p in url[len("onedrive://"):].split("/") if p])
            for v in x.values():
                walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)
    walk(out)
    return out


def _onedrive_candidates(names=(), *, home=None, env=None):
    """MICRO-PERCORSI-WINDOWS p.4 · where OneDrive is on this computer: macOS
    `~/Library/CloudStorage/OneDrive-*`, Windows' own variables (OneDriveCommercial,
    OneDrive, OneDriveConsumer) and `~/OneDrive*`. Each says how many of `names`
    (the first folders the study's `onedrive://` name) it holds — the one that
    holds them is the one to propose."""
    home = pathlib.Path(home or pathlib.Path.home())
    env = os.environ if env is None else env
    seen, out = set(), []

    def add(p):
        p = str(p)
        if not p or not os.path.isdir(p):
            return
        key = os.path.normcase(os.path.realpath(p))
        if key in seen:
            return
        seen.add(key)
        out.append({"path": _out_path(p), "has": sum(1 for n in names if n and os.path.isdir(os.path.join(p, n)))})
    for var in ("OneDriveCommercial", "OneDrive", "OneDriveConsumer"):
        add(env.get(var) or "")
    for parent in (home / "Library" / "CloudStorage", home):
        try:
            for name in sorted(os.listdir(parent)):
                if name.startswith("OneDrive"):
                    add(parent / name)
        except OSError:
            pass
    out.sort(key=lambda c: -c["has"])
    return out


def _files_route(route, body):
    # MICRO-PERCORSI-WINDOWS p.4 · `onedrive://` under this computer's OneDrive
    if body.get("onedrive_root") and "doc" in body:
        body = {**body, "doc": _with_onedrive(body["doc"], body["onedrive_root"])}
    """R1/R2/C1 · the bridge's half of the files: the library answers, the
    bridge only carries the question (the page never sees a filesystem path it
    did not already name)."""
    from s3dgraphy import api
    from s3dgraphy.project_tree import find_project_root, reorder_plan, apply_plan
    if route == "/files-state":
        doc = body["doc"]
        # a container holds several graphs: every one of them is resolved
        sections = (list((doc.get("graphs") or {}).values())
                    if isinstance(doc, dict) and doc.get("graphs") else None)
        graphs = ([api.load_emjson({"header": doc.get("header") or {}, "graph": sec})[0]
                   for sec in sections] if sections else [api.load_emjson(doc)[0]])
        gnames = _graph_names(doc) if sections else [""]
        folders = [os.path.abspath(os.path.expanduser(f)) for f in body.get("folders") or [] if f]
        root = body.get("project_root") or next(
            (r for r in (find_project_root(f) for f in folders) if r), None)
        # R3 · what «Keep on this computer» copied: the project's cache, by sha256
        caches = [d for d in body.get("cache_dirs") or [] if d]
        if root and os.path.isdir(os.path.join(root, ".em_cache")):
            caches.append(os.path.join(root, ".em_cache"))
        # MICRO-BLEND-OFFICINA-3 · where «Componi un .blend dal grafo» puts
        # what it fetched from the room (EM Tools' em_cache/files, by sha256)
        if root and os.path.isdir(os.path.join(root, "em_cache", "files")):
            caches.append(os.path.join(root, "em_cache", "files"))
        results, rows = [], []
        for graph, gname in zip(graphs, gnames):
            part = _resolve_cloud_safe(api.resolve_files, graph, project_root=root, base_dirs=folders,
                                     cache_dirs=caches,
                                     on_node=_room_probe(body.get("room")),
                                     hasher=lambda path: hashlib.sha256(
                                         pathlib.Path(path).read_bytes()).hexdigest()
                                     if os.path.getsize(path) <= 512 * 1024 * 1024 else "")
            results += part
            # S1 · the Storage list: the library groups (asset, versions, uses, RMs);
            # an older library has no rows and the page shows the plain list
            if hasattr(api, "storage_rows"):
                rows += api.storage_rows(graph, part, gname)
        from s3dgraphy.resources.locate import summary
        return {"ok": True, "project_root": root or "", "results": results,
                "rows": rows, "summary": summary(results)}
    if route in ("/bucket-check", "/bucket-promote", "/files-free-plan", "/files-free-local"):
        return _bucket_route(route, body)
    if route == "/files-find-moved":
        # S1 · «Find moved files»: where did the files that are missing go? The
        # library looks (sha256, then name and size) and proposes; nothing changes
        doc = body["doc"]
        sections = (list((doc.get("graphs") or {}).values())
                    if isinstance(doc, dict) and doc.get("graphs") else None)
        graphs = ([api.load_emjson({"header": doc.get("header") or {}, "graph": sec})[0]
                   for sec in sections] if sections else [api.load_emjson(doc)[0]])
        folders = [os.path.abspath(os.path.expanduser(f)) for f in body.get("folders") or [] if f]
        if body.get("project_root"):
            folders.append(os.path.abspath(os.path.expanduser(body["project_root"])))
        # MICRO-PERCORSI-WINDOWS · walked with the \\?\ prefix on Windows: a file
        # deep in the folder may pass MAX_PATH (the page drops the prefix again)
        folders = [_long_path(f, always=True) for f in folders]
        if not hasattr(api, "find_moved_files"):
            raise ValueError("this s3Dgraphy is too old for «Find moved files»")
        found = []
        for graph in graphs:
            found += api.find_moved_files(
                graph, body.get("results") or [], list(dict.fromkeys(folders)),
                hasher=lambda path: hashlib.sha256(pathlib.Path(path).read_bytes()).hexdigest(),
                max_hash_bytes=2 << 30)
        return {"ok": True, "found": found, "searched": folders}
    if route == "/project-new":
        return {"ok": True, **api.create_em_project(body["parent"], body["name"])}
    if route == "/project-tree":
        # MICRO-ARCHIVIO-2 · V4: the «Progetto» group of the File window's places
        root = os.path.abspath(os.path.expanduser(body["root"]))
        if not os.path.isdir(root):
            raise ValueError(f"not a folder: {root}")
        if not hasattr(api, "em_project_tree"):
            raise ValueError("this s3dgraphy has no project tree (api.em_project_tree): "
                             "it comes after 1.6.0.dev67")
        return {"ok": True, **api.em_project_tree(root)}
    if route == "/project-reorder":
        root = os.path.abspath(os.path.expanduser(body["root"]))
        plan = body.get("plan") if body.get("apply") else reorder_plan(root)
        if body.get("apply"):
            return {"ok": True, "done": apply_plan(root, plan or [],
                                                   confirmed=body.get("confirm") is True)}
        return {"ok": True, "root": root, "plan": plan}
    if route == "/file-reveal":
        import subprocess
        path = os.path.abspath(os.path.expanduser(body["path"]))
        if not os.path.exists(path):
            raise ValueError(f"not here any more: {path}")
        import em_optimize as _O   # spawned, never forked (MICRO-BLENDER-SIDECAR)
        if body.get("project_root"):
            # MICRO-COR04 E2 · «Open the project folder» opens the PROJECT'S
            # ROOT (the folder that holds EM/, s3Dgraphy `find_project_root`),
            # not the em.json's own folder (EM/). An em.json outside any
            # project tree: its folder, and the answer says there was no root.
            from s3dgraphy.project_tree import find_project_root
            root = find_project_root(path)
            folder = root or (path if os.path.isdir(path) else os.path.dirname(path))
            if sys.platform == "darwin":
                subprocess.Popen(["/usr/bin/open", folder], **_O.popen_kw())
            elif os.name == "nt":
                subprocess.Popen(["explorer", folder], **_O.popen_kw())
            else:
                subprocess.Popen(_O.child_argv(["xdg-open", folder]), **_O.popen_kw())
            return {"ok": True, "path": folder, "project_root": bool(root)}
        if sys.platform == "darwin":
            subprocess.Popen(["/usr/bin/open", "-R", path], **_O.popen_kw())
        elif os.name == "nt":
            subprocess.Popen(["explorer", "/select,", path], **_O.popen_kw())
        else:
            subprocess.Popen(_O.child_argv(["xdg-open", os.path.dirname(path)]), **_O.popen_kw())
        return {"ok": True, "path": path}
    if route == "/file-keep":
        # «Keep it on the disk too»: the node's bytes copied into the project's
        # tree, checked against their sha256 before they are kept
        import urllib.request
        room, hexd = body.get("room") or {}, str(body["sha256"]).split(":")[-1].lower()
        if body.get("project_root"):
            # R3 · into the project's cache, named by the sha256 (the resolver
            # tries the cache first), the extension kept for whoever opens it
            ext = os.path.splitext(str(body.get("name") or ""))[1][:8]
            dest = os.path.join(os.path.abspath(os.path.expanduser(body["project_root"])),
                                ".em_cache", hexd[:2], hexd + ext)
            if os.path.exists(dest):
                return {"ok": True, "path": dest, "bytes": os.path.getsize(dest), "already": True}
        else:
            dest = os.path.abspath(os.path.expanduser(body["dest"]))
        if os.path.exists(dest):
            raise FileExistsError(f"{dest} exists: nothing is overwritten")
        return {"ok": True, **_room_fetch(room, hexd, dest)}
    if route == "/nodes":
        # N1 · the same finder EM Tools asks (s3dgraphy tools.node_finder)
        from s3dgraphy.tools.node_finder import find_nodes
        return {"ok": True, **find_nodes(saved=body.get("saved") or [],
                                          typed=str(body.get("typed") or ""),
                                          lang=str(body.get("lang") or "en"))}
    if route == "/node/personal":
        return _personal_node(body)
    raise ValueError(f"unknown route {route}")


def _personal_node(body):
    """N2 · «Turn on a node on this computer»: the server's own launcher
    (`stratigraph-server/scripts/personal_node.py`), found next door, run with
    the server's interpreter. One JSON line back."""
    import subprocess
    here = pathlib.Path(__file__).resolve().parents[2]
    server = pathlib.Path(os.environ.get("EM_SERVER_CHECKOUT") or here / "stratigraph-server")
    script = server / "scripts" / "personal_node.py"
    if not script.is_file():
        raise ValueError(f"no StratiGraph server next door ({server}): install one to turn "
                         f"on a node on this computer")
    py = server / ".venv" / "bin" / "python"
    py = str(py) if py.is_file() else sys.executable
    action = str(body.get("action") or "status")
    if action not in ("start", "stop", "status"):
        raise ValueError(f"unknown action {action}")
    cmd = [py, str(script), action]
    if action == "start":
        root = str(body.get("root") or "").strip()
        if not root:
            raise ValueError("which project? a personal node references the files of "
                             "one project tree (open the em.json from its project)")
        cmd += ["--root", root] + (["--lan"] if body.get("lan") else [])
    import em_optimize as _O   # spawned, never forked (MICRO-BLENDER-SIDECAR)
    done = subprocess.run(_O.child_argv(cmd), capture_output=True, text=True, timeout=90, **_O.popen_kw())
    try:
        return json.loads(done.stdout.strip().splitlines()[-1])
    except (ValueError, IndexError):
        raise ValueError(f"the launcher said: {(done.stderr or done.stdout)[-300:]}") from None


def _resolve_on_folder(locator: str, folder: str):
    """DEV29 B6 · a study-relative locator (`/DosCo/D.02.jpg`, `DosCo\\D.02.jpg`,
    `D.02.jpg`) resolved on an indexed folder: the folder may BE `DosCo` (then
    the part after it), contain it, or hold the file by its name. None when no
    candidate is a file. A double slash reads as one (`//DosCo/D.33.jpg`)."""
    parts = [p for p in re.split(r"[\\/]+", str(locator or "")) if p and p != "."]
    if not parts or not folder:
        return None
    base = os.path.abspath(os.path.expanduser(folder))
    name = os.path.basename(base.rstrip(os.sep))
    cands = []
    if name in parts:
        cands.append(os.path.join(base, *parts[parts.index(name) + 1:]))
    cands.append(os.path.join(base, *parts))
    cands.append(os.path.join(base, parts[-1]))
    for c in cands:
        if os.path.isfile(c):
            return c
    return None


def _gltfpack_tool():
    """MICRO-ARCHIVIO-2 · gltfpack (meshoptimizer, MIT) where it is: ``EM_GLTFPACK``,
    the PATH, or beside the bridge (the desktop's sidecar folder). → ``{path,
    version}`` or None."""
    import shutil as _sh
    import subprocess
    # MICRO-OTTIMIZZA-1 · the add-on downloaded on request (Settings › Third-party tools)
    # comes right after the explicit EM_GLTFPACK
    import em_optimize
    try:
        addon = em_optimize.tool_path("gltfpack") or ""
    except Exception:  # noqa: BLE001 — a broken add-ons folder is no tool
        addon = ""
    cands = [os.environ.get("EM_GLTFPACK") or "", addon, _sh.which("gltfpack") or ""]
    here = os.path.dirname(os.path.abspath(sys.executable if getattr(sys, "frozen", False) else __file__))
    cands += [os.path.join(here, n) for n in ("gltfpack", "gltfpack.exe")]
    for c in cands:
        if c and os.path.isfile(c) and os.access(c, os.X_OK):
            version = ""
            try:
                run = subprocess.run([c, "-h"], capture_output=True, text=True, timeout=10,
                                     **em_optimize.popen_kw())
                head = (run.stdout or run.stderr or "").strip().splitlines()
                version = head[0].strip() if head else ""
            except (OSError, subprocess.TimeoutExpired):
                pass
            return {"path": c, "version": version, "addon": bool(addon) and c == addon}
    return None


def _master_of(graph, source: str, em_json: str) -> str:
    """The resource of ``graph`` whose file is ``source`` (see /graph/add-version)."""
    if not source:
        return ""
    real = os.path.realpath(source)
    base = os.path.dirname(os.path.abspath(em_json)) if em_json else ""
    digests = set()
    try:
        digests.add("sha256:" + _sha256_path(source))
    except OSError:
        pass
    try:
        import dtcstamp
        followed = dtcstamp.follow_references(source)
        if len(followed["members"]) > 1:
            digests.add(str(dtcstamp.members_digest(followed["members"])))
    except Exception:  # noqa: BLE001 — a file dtcstamp cannot read is one file
        pass
    by_sum = ""
    for n in graph.nodes:
        if getattr(n, "node_type", None) != "resource":
            continue
        data = getattr(n, "data", None) or {}
        url = str(data.get("url") or "")
        if url and "://" not in url:
            full = url if os.path.isabs(url) else (os.path.join(base, url) if base else "")
            if full and os.path.realpath(full) == real:
                return n.node_id
        if not by_sum and data.get("checksum") in digests:
            by_sum = n.node_id
    return by_sum


def _norm_level(level) -> str:
    """«LOD2», 2, "lod2" → "lod2" (3DSC names its levels as it likes)."""
    s = str(level or "").strip().lower()
    if not s:
        return ""
    return s if s.startswith("lod") else f"lod{s}"


def _variant_parameters(params: dict) -> dict:
    """The parameters a variant's stamp and its ``lod_generation`` step say."""
    return {"lod": params["lod"], "destination": params["destination"], "ratio": params["ratio"],
            "quantization": bool(params.get("quantize")),
            "compression": "meshopt" if params.get("meshopt") else None,
            "textures": ("ktx2" if params.get("ktx2") else "as they are"),
            "max_texture_px": int(params.get("texture_px") or 0) or None,
            "use": list(params.get("use") or []), "preset": params.get("preset") or None}


def _stamp_superseded(stamp_path: str, out: dict) -> bool:
    """MICRO-CODA-VISTA-2 · the stamp beside a file made again («Sostituisci»):
    when it names OTHER bytes than the output's digest, it is moved aside
    (``<file>.stamp.json.superseded-<UTC>``, never deleted nor modified) → True;
    a stamp of these very bytes, or one that cannot be read, stays → False."""
    import time as _time
    try:
        with open(stamp_path, encoding="utf-8") as fh:
            old = json.load(fh)
    except (OSError, ValueError):
        return False
    had = str(((old or {}).get("self") or {}).get("digest") or "")
    now = str((out or {}).get("digest") or "")
    if not now or not had or had == now:
        return False
    os.replace(stamp_path, f"{stamp_path}.superseded-{_time.strftime('%Y%m%dT%H%M%SZ', _time.gmtime())}")
    return True


def _variant_stem_source(path: str) -> str:
    """MICRO-CODA-VISTA-2 · a variant is named after its MASTER, with its own
    level and use: a source that is itself a version
    (``Architrave_1_BAKE_SM_Architrave_1_BAKE@lod0-aton-heriverse.glb``)
    gives ``…_BAKE@lod4-mobile.glb``, never the chain of its sources' names
    (``…@lod0-aton-heriverse@lod4-mobile.glb``). → the path ``variant_path``
    names from (the same folder, the model's name, the source's extension);
    a source that is not a version is returned as it is. The files already
    made keep their names."""
    base = os.path.basename(path)
    if "@" not in base:
        return path
    stem, ext = os.path.splitext(base)
    model = stem.split("@", 1)[0]
    return os.path.join(os.path.dirname(path), model + ext) if model else path


def _variant_write(item: dict, params: dict, tool: dict, job=None) -> dict:
    """ONE variant by gltfpack, never over a file that exists. With a job the
    tool runs as the job's process (cancel ends it); without, synchronously.
    → the item with ``state`` (written · exists · error), its bytes, sha256,
    seconds, command, and what the glb holds (faces, textures, extensions)."""
    import subprocess
    import time as _time
    import em_optimize as O
    if item.get("error") or item.get("exists"):
        return {**item, "state": "error" if item.get("error") else "exists"}
    os.makedirs(os.path.dirname(item["path"]), exist_ok=True)
    cmd = O.gltfpack_command(tool["path"], item["source"], item["path"],
                             {**params, "threads": int(getattr(job, "threads", 0) or 0)})
    t0 = _time.time()
    if job:
        job.say(" ".join([os.path.basename(cmd[0])] + cmd[1:]))
    try:
        run = (job.run_process(cmd, timeout=3600) if job
               else subprocess.run(O.child_argv(cmd), capture_output=True, text=True, timeout=1800,
                                   **O.popen_kw()))
    except (OSError, subprocess.TimeoutExpired, TimeoutError) as exc:
        return {**item, "state": "error", "error": str(exc)}
    except O._Cancelled:
        if os.path.exists(item["path"]):
            try:
                os.remove(item["path"])
            except OSError:
                pass
        raise
    if run.returncode != 0 or not os.path.isfile(item["path"]):
        return {**item, "state": "error", "error": (run.stderr or run.stdout or "").strip()[-600:]}
    facts = O.glb_facts(item["path"])
    if job:
        job.say(f"{os.path.basename(item['path'])}: {os.path.getsize(item['path'])} bytes, "
                f"{facts['faces']} faces, {facts['texture_count']} textures")
    return {**item, "state": "written", "bytes": os.path.getsize(item["path"]),
            "sha256": "sha256:" + _sha256_path(item["path"]),
            "seconds": round(_time.time() - t0, 2), "facts": facts,
            "command": " ".join(os.path.basename(c) if i == 0 else c for i, c in enumerate(cmd))}


def _fs_inside_roots(full: str) -> bool:
    """Is this path reachable right now? True everywhere in whole-disk mode."""
    if _FS_ALL:
        return True
    # MICRO-PERCORSI-WINDOWS · `\\?\` off, and Windows' case folded (C:\Users
    # and c:\users are one folder there; on POSIX normcase changes nothing)
    f = os.path.normcase(_short_path(full))
    for root in _FS_ROOTS:
        r = os.path.normcase(root)
        if f == r or f.startswith(r.rstrip(os.sep) + os.sep):
            return True
    return False

#: The roots given at startup (flag + environment). Kept apart from the ones the
#: UI persists so that removing a folder from the interface can never delete what
#: the operator asked for on the command line — two channels, two owners.
_FS_ROOTS_STARTUP: list[str] = []


#: MICRO-FOTO-DOCUMENTI-BBOX B2.6 · the thumbnails' cache SHARED with EM Tools
#: (`EM-blender-tools/unit_images`: `cache_root`, `core.thumb_path`, THUMB_SIZE)
_THUMB_SIZE = 256


def _thumbs_root() -> str:
    return os.path.expanduser(os.environ.get("EM_THUMBS_DIR") or os.path.join("~", ".em_cache", "thumbs"))


def _thumb_path(hexd: str, size: int = _THUMB_SIZE) -> str:
    """``<cache>/ab/abcdef…_256.png`` — EM Tools' `core.thumb_path`."""
    return os.path.join(_thumbs_root(), hexd[:2], f"{hexd}_{size}.png")


def _fs_roots_from_env() -> list[str]:
    raw = os.environ.get("EM_BRIDGE_FS_ROOTS", "")
    parts = [p for chunk in raw.split(os.pathsep) for p in chunk.split(",")]
    return [p.strip() for p in parts if p.strip()]


#: Where the roots the user adds from the UI are remembered. The env var and
#: `--fs-root` stay the operator's channel; this file is the PERSON's — a folder
#: added from the interface must still be there tomorrow, and asking somebody to
#: edit an environment variable to keep their own photo library is not an answer.
_FS_ROOTS_FILE = pathlib.Path(
    os.environ.get("EM_BRIDGE_STATE_DIR")
    or (pathlib.Path.home() / ".config" / "emstudio")
) / "fs_roots.json"


def _fs_roots_persisted() -> list:
    """The roots saved from the UI (as written, before existence filtering)."""
    try:
        with open(_FS_ROOTS_FILE, encoding="utf-8") as fh:
            data = json.load(fh)
        roots = data.get("roots") if isinstance(data, dict) else data
        return [str(r) for r in roots if isinstance(r, str)] if isinstance(roots, list) else []
    except FileNotFoundError:
        return []
    except Exception as exc:  # pragma: no cover — a corrupt file must not kill the bridge
        sys.stderr.write(f"  [bridge] fs roots file unreadable, ignored: {exc}\n")
        return []


def _is_whole_disk(path: str) -> bool:
    """CAMPAGNA (difetto 10) · `/` or a drive root (`C:\\`): the whole disk."""
    p = str(path).rstrip("/\\")
    return p == "" or bool(re.match(r"^[A-Za-z]:$", p))


def _fs_whole_disk_confirmed() -> list:
    """The whole-disk roots a person CONFIRMED from the interface (a second
    list in the same file). A `/` in `roots` without its confirmation — the
    «Macintosh HD» row of the places menu, one click, before tonight — is kept
    in the file and NOT served: the whole disk is never served by accident."""
    try:
        with open(_FS_ROOTS_FILE, encoding="utf-8") as fh:
            data = json.load(fh)
        got = data.get("whole_disk") if isinstance(data, dict) else None
        return [str(r) for r in got if isinstance(r, str)] if isinstance(got, list) else []
    except Exception:
        return []


def _fs_roots_servable(persisted) -> list:
    """The persisted roots that are served: all of them, but a whole disk only
    when it was confirmed."""
    ok = {os.path.realpath(os.path.expanduser(p)) for p in _fs_whole_disk_confirmed()}
    return [p for p in persisted
            if not _is_whole_disk(os.path.realpath(os.path.expanduser(p)))
            or os.path.realpath(os.path.expanduser(p)) in ok]


def _fs_roots_suspended() -> list:
    persisted = _fs_roots_persisted()
    served = set(_fs_roots_servable(persisted))
    return [p for p in persisted if p not in served]


def _write_fs_roots_persisted(roots, whole_disk=None) -> None:
    _FS_ROOTS_FILE.parent.mkdir(parents=True, exist_ok=True)
    keep = _fs_whole_disk_confirmed() if whole_disk is None else list(whole_disk)
    with open(_FS_ROOTS_FILE, "w", encoding="utf-8") as fh:
        json.dump({"roots": list(roots), **({"whole_disk": keep} if keep else {})}, fh, indent=1)


def _set_fs_roots(paths) -> None:
    """Normalise, de-duplicate and keep only roots that exist.

    A root that is not there is dropped with a warning rather than kept as a
    string that will 403 every request: the operator asked for a folder, and
    "your root does not exist" said once at startup is worth more than a
    refusal per click with no explanation.
    """
    seen, roots = set(), []
    for p in paths:
        full = os.path.realpath(os.path.expanduser(p))
        if full in seen:
            continue
        seen.add(full)
        if not os.path.isdir(full):
            sys.stderr.write(f"  [bridge] fs root does not exist, ignored: {full}\n")
            continue
        roots.append(full)
    _FS_ROOTS[:] = roots


def _pid_alive(pid: int, *, nt=None) -> bool:
    """Is process `pid` still running? MICRO-WINDOWS-MODELLI p.3: on Windows
    `os.getppid()` never changes (Windows does not re-parent an orphan), so the
    watch below never fired there; a process is asked about by its handle."""
    nt = (os.name == "nt") if nt is None else nt
    if pid <= 0:
        return False
    if nt:
        import ctypes
        from ctypes import wintypes
        k32 = ctypes.WinDLL("kernel32", use_last_error=True)
        k32.OpenProcess.restype = wintypes.HANDLE
        k32.OpenProcess.argtypes = (wintypes.DWORD, wintypes.BOOL, wintypes.DWORD)
        k32.WaitForSingleObject.restype = wintypes.DWORD
        k32.WaitForSingleObject.argtypes = (wintypes.HANDLE, wintypes.DWORD)
        k32.CloseHandle.argtypes = (wintypes.HANDLE,)
        SYNCHRONIZE, WAIT_TIMEOUT, ERROR_ACCESS_DENIED = 0x00100000, 0x102, 5
        h = k32.OpenProcess(SYNCHRONIZE, False, pid)
        if not h:
            # refused is alive (another session's, an elevated one): only a
            # process that is not there ends the watch
            return ctypes.get_last_error() == ERROR_ACCESS_DENIED
        try:
            return k32.WaitForSingleObject(h, 0) == WAIT_TIMEOUT
        finally:
            k32.CloseHandle(h)
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def _exit_when_pid_gone(pid: int, poll: float = 1.0) -> None:
    """MICRO-WINDOWS-MODELLI p.3 · terminate once the APP that spawned this
    bridge is gone, named by its pid (`--parent-pid`, the desktop shell passes
    its own). Not the direct parent: a PyInstaller-onefile bridge is two
    processes, and the bootloader between this one and the app outlives an app
    that exits without killing it — measured in the code: on Windows the
    updater ends the app with `std::process::exit(0)` before installing
    (tauri-plugin-updater 2.12 updater.rs:882), no `RunEvent::Exit`, so the
    sidecar was never killed and kept port 8765."""
    def _watch() -> None:
        while True:
            time.sleep(poll)
            if not _pid_alive(pid):
                os._exit(0)

    threading.Thread(target=_watch, daemon=True).start()


class _SafeStream:
    """A stdout/stderr that never raises. MICRO-WINDOWS-MODELLI p.3: once the
    app that read the sidecar's pipes is gone, every write fails (EPIPE /
    EINVAL), and the request handler that logs its line dies before it
    answers — the orphan kept the port and answered NOTHING, so the next app
    could not even recognise it as a bridge («La porta 8765 è occupata da un
    processo che non risponde come il bridge di EMStudio», E.D., 21 Oct)."""

    def __init__(self, stream):
        self._s = stream

    def write(self, data):
        try:
            return self._s.write(data)
        except (OSError, ValueError):
            return len(data) if hasattr(data, "__len__") else 0

    def flush(self):
        try:
            self._s.flush()
        except (OSError, ValueError):
            pass

    def __getattr__(self, name):
        return getattr(self._s, name)


def _exit_when_orphaned(poll: float = 1.0) -> None:
    """Terminate the process once the parent that spawned it is gone.

    The EMStudio desktop shell spawns this bridge and kills it on exit, but a
    PyInstaller-onefile child re-parents to launchd (PPID 1) and can outlive
    that kill, leaving a stale server holding the port. A daemon thread here
    watches the parent PID and exits the process as soon as it changes (parent
    died → re-parented), so the port is always freed. Enabled with
    --exit-with-parent; harmless when run under a shell (./dev.sh).
    """
    parent = os.getppid()

    def _watch() -> None:
        while True:
            time.sleep(poll)
            if os.getppid() != parent:
                os._exit(0)

    threading.Thread(target=_watch, daemon=True).start()


def _ensure_proj_data() -> None:
    """Point PROJ at its data directory when running FROZEN, if it needs help.

    pyproj bundles PROJ inside its wheel and finds `proj_dir/share/proj` next to
    its own package — which works in a PyInstaller build too, because
    pyinstaller-hooks-contrib's `hook-pyproj` collects that directory. This is the
    belt for the cases the hook cannot predict: an old hooks-contrib, or a
    repackaged pyproj (Conda, Debian) that de-vendors the data elsewhere.

    Two properties matter here. It **does not import pyproj** — that import is
    lazy on purpose, and paying ~1 s of cold start on every launch to check a
    directory would undo the reason it is lazy. And it **never overrides** a
    PROJ_DATA the operator set deliberately.

    Failure mode without this, when it is needed: reprojection works in dev and
    fails only in the packaged app, with a PROJ error about missing datum grids —
    the worst kind of difference to debug remotely. `docs/DEVELOPMENT.md` has the
    post-build verification step that catches it.
    """
    if not getattr(sys, "frozen", False):
        return
    if os.environ.get("PROJ_DATA") or os.environ.get("PROJ_LIB"):
        return
    base = getattr(sys, "_MEIPASS", None) or os.path.dirname(sys.executable)
    for rel in (
        os.path.join("pyproj", "proj_dir", "share", "proj"),  # pip wheel layout
        os.path.join("share", "proj"),                        # de-vendored (hook)
        os.path.join("Library", "share", "proj"),             # de-vendored, Windows
    ):
        candidate = os.path.join(base, rel)
        # proj.db is the file PROJ actually needs; a directory without it would
        # be a worse answer than leaving the variable unset.
        if os.path.isfile(os.path.join(candidate, "proj.db")):
            os.environ["PROJ_DATA"] = candidate
            os.environ.setdefault("PROJ_LIB", candidate)  # PROJ < 9 reads this
            return


def _load_s3dgraphy(s3dgraphy_src: "pathlib.Path | None"):
    """Put s3dgraphy on sys.path and return its access-API surface module
    (``s3dgraphy.api``, P1-F). All endpoints drive this surface — the bridge is
    a thin HTTP adapter over the named ops, no ad-hoc s3dgraphy imports."""
    if s3dgraphy_src:
        sys.path.insert(0, str(s3dgraphy_src))
    else:
        sibling = pathlib.Path(__file__).resolve().parents[2] / "s3Dgraphy" / "src"
        if sibling.is_dir():
            sys.path.insert(0, str(sibling))
    from s3dgraphy import api
    return api


#: DEV30 U9 · the level of the routes this bridge serves. Raise it when a route
#: the editor depends on is added; the editor names an older bridge for what it
#: is instead of failing with WebKit's «Load failed». 30 = /read-shift and the
#: JSON+CORS answer of an unknown route. 31 = /property-source and the
#: `reasoning` records of /validate (la proprietà come fonte, 9 Oct 2026).
#: 32 = /room-import, «Bring into a room…» through s3Dgraphy's engine (16 Oct 2026).
#: 33 = /fs/write, a sketched proxy's glb beside the em.json (MICRO-SPAZIO-3D).
#: 34 = /fs/doc (the open em.json's folders always served) and /fs/probe (a
#: file there, online only in OneDrive, or missing) — MICRO-PERCORSI-WINDOWS.
#: 35 = /fs/collect («Raccogli le risorse…»: what a study's outside files need,
#: copied inside, every copy checked by sha256) and /health's `pid` / `sidecar`
#: — MICRO-WINDOWS-MODELLI.
#: 36 = /tiles/* and /geo/* (MICRO-GEOGLOBO): the globe's tiles (packages,
#: cache, sources), «Estrai area», the globe minimum, the site frame, rasters.
#: 37 = every HTTPS request through `em_net` (certifi's CAs: the packaged
#: bridge verified nothing), a failed tile's reason in X-EM-Tile, and
#: /tiles/failures for the «Livelli» panel — MICRO-BRIDGE-CERTIFICATI.
#: 38 = /geo/crs-info (a CRS as PROJ's database knows it: its name, a deprecated
#: code and its replacement, the accuracy of the operation to WGS 84 at the
#: shift) and /geo/convert-shift — MICRO-GEOREF-GRAFO.
#: 39 = /fs/pack-3tz takes ``root``: the RealityScan form, X.json beside X/
#: packed as one tree — MICRO-TILESET-CARTELLA.
#: 40 = /geo/tileset-frame: a tileset written with shifted coordinates declared
#: in a CRS, relocated by s3Dgraphy's ``geometry.frame.relocate_transform``
#: (the file is never rewritten) — MICRO tileset, shift e epoche.
#: 41 = /web-meta: what a web address says of itself (its title, description,
#: picture and source — OpenGraph, JSON-LD, a IIIF manifest, an image), read
#: here because a page cannot read another site — MICRO-ARCHIVIO-1, the
#: Shelf's previews of remote resources.
#: 42 = /project-tree (the project's standard tree, folder by folder: there or
#: to be made — s3Dgraphy's ``project_tree.describe_tree``, with GIS/ and the
#: ``versions/`` folders, V4) and /fs/optimize (the Ottimizza tab: a model's
#: variant by gltfpack, named and placed by s3Dgraphy's ``variant_path``;
#: experimental) — MICRO-ARCHIVIO-2.
#: 43 = the Ottimizza tab's engine room (``em_optimize``): ``GET /addons`` and
#: ``POST /jobs`` (``kind: addon``) — gltfpack downloaded on request, version
#: and sha256 pinned, into the app's data folder; ``POST /jobs`` (``variants``,
#: ``pack3tz``), ``GET /jobs?id=…&since=N``, ``{step: cancel}`` — every
#: optimisation a background job; ``/fs/optimize`` takes a ``preset`` (meshopt
#: and KTX2 for the web, the Viewer reads them); ``POST /graph/add-version``
#: — a variant registered as a version of its asset (s3Dgraphy's
#: ``api.add_version``) — MICRO-OTTIMIZZA-1.
#: 44 = a tileset from a textured mesh: Obj2Tiles (OpenDroneMap, AGPL-3.0) and
#: Cesium's 3d-tiles-validator as add-ons; ``POST /fs/tileset`` (the plan of a
#: batch: depth from the model's size, the memory each file asks, the ceiling,
#: how many side by side; what RealityScan or Metashape already made) and
#: ``POST /jobs {kind: tileset}`` — one heavy job, its files in parallel under
#: the ceiling, each validated then packed as .3tz, cancel by file
#: (``{step: cancel, id, item}``) — MICRO-OTTIMIZZA-2.
#: 45 = Blender as the second way (``em_blender``): ``GET /blender`` (the
#: Blenders found, the one used, its last probe) and ``POST /blender`` (the
#: one chosen in Settings); ``POST /jobs {kind: blender, op: probe | objects |
#: lod_set | atlas | prepare}`` — the probe says what loads and why not, the
#: experiences' LOD set and an atlas by 3D Survey Collection, a .blend's
#: object, EM Tools' «Prepare for a use» on the open graph — MICRO-OTTIMIZZA-3.
#: 46 = preparing a model for a use (MICRO-PREPARA-DIAGNOSI): ``GET
#: /optimize/profiles`` (s3Dgraphy's table of profiles), ``POST
#: /optimize/diagnose`` (the pure diagnosis of glTF files or of a .blend's
#: measurement, the grid, the estimate for the rows ticked), ``GET
#: /optimize/versions`` and ``POST /optimize/versions/remove`` (the versions in
#: versions/, removed with a dry run that names files and nodes); ``POST /jobs
#: {kind: blender, op: measure | apply_use}`` — the .blend measured by EM Tools,
#: the ticks applied by EM Tools in Blender.
#: 47 = MICRO-PREPARA-RITOCCHI: the profiles with E.D.'s names (desktop
#: realtime, webXR, mobile webXR, archive, preview/catalogue, offline
#: rendering, 3D printing), the grid in groups with per-row ``params``
#: (``POST /optimize/diagnose`` and ``apply_use`` take them), a tileset
#: suggested; ``/addons`` says what each add-on serves, Node.js is an add-on of
#: its own and the validator installs WITH it; Obj2Tiles from E.D.'s fork.
#: 48 = MICRO-BLEND-OFFICINA-1: the .blend as a folder — ``POST /jobs {kind:
#: blender, op: inventory}`` (EM Tools reads it headless; s3Dgraphy's
#: inventory, tree and «Check against the graph»), ``{op: blend_apply}`` (the
#: ticked rows applied by a background Blender, only when none has it open,
#: confirmed), ``GET /blend/session`` (open in a Blender? unsaved changes? who
#: may save) and ``POST /blend/open`` (Blender with its interface, as a sidecar
#: of the graph open in EMStudio).
#: 49 = MICRO-INGRESSO-ASSET-1: «Fai entrare un asset», the frame by points —
#: ``POST /geo/fit-points`` (the rototranslation, the scale only when asked,
#: each point's residual, the mean error and the RMS: s3Dgraphy's
#: ``geometry.registration.fit_points``, and the two nodes the graph holds
#: when ``crs`` and ids are given) and ``POST /geo/parse-points`` (the points
#: of a total station's or a CSV file, by ``text`` or ``path``; with
#: ``local`` the pairs by name). Neither needs pyproj.
#: 50 = MICRO-BLEND-OFFICINA-2: ``POST /blend/compose-plan`` (a working
#: .blend for a profile: s3Dgraphy's ``blend_room.compose_plan``, the default
#: path never over a file) and ``POST /jobs {kind: blender, op: compose}``
#: (EM Tools' ``blend_compose`` in an empty Blender); ``POST
#: /blend/master-place`` (D5); ``{op: blend_apply}`` in the background now
#: also exports masters and registers versions/resources on a COPY of the
#: graph beside the em.json and returns the ``delta``; ``/blend/open`` takes
#: ``readonly`` (held in the room by someone else).
#: 51 = MICRO-BLEND-OFFICINA-3: ``POST /consolidate`` («Consolida per…»
#: Heriverse / ATON / web: s3Dgraphy's ``consolidate``, one row per published
#: model with the floor, the best, the opportune, the sufficient and the
#: presence, the resolver's states given by the page or resolved here);
#: ``POST /graph/compose-plan`` («Componi un .blend dal grafo»: s3Dgraphy's
#: ``graph_compose.compose_from_graph``, working profiles only, the default
#: path never over a file) and ``POST /jobs {kind: blender, op:
#: compose_graph}`` (the files only in the room fetched by sha256 into the
#: project's ``em_cache/files``, then EM Tools' ``blend_compose`` in an empty
#: Blender); ``POST /graph/before-after`` (the before/after of «Controlla col
#: grafo», also in the inventory job's check) and the row ``update_version``
#: in the background; ``POST /graph/tileset-whole`` (a tileset as the level
#: «Intero» of a container under its document, as a delta; several documents
#: → ``ask``).
#: 52 = MICRO-CONSOLIDA-2: ``/consolidate`` measures the versions' files on
#: this computer (the real textures, the same image once in the scene) and
#: says the files modified after their stamp (each file hashed once, kept by
#: path, size and time); lightness by default (s3Dgraphy's ``web_choice``);
#: ``/graph/before-after`` says a version modified after its stamp; ``POST
#: /graph/register-new-version`` («Registra come nuova versione») and ``POST
#: /graph/tileset-master`` («Dichiara il master…» of a tileset: its
#: candidates, the meshes declared, or «non disponibile» with a note) answer
#: a DELTA, as /graph/tileset-whole.
#: 53 = MICRO-ARCHIVE-ASSET: ``POST /assets/list`` (Archive › Asset, the
#: list in place of the dialog «Consolida per…»: s3Dgraphy's ``asset_list``,
#: each asset with its versions and their textures, the state and the
#: proposal per target, the study's textures once, the totals against the
#: bands), the versions' files measured on this computer with a cache by
#: sha256 kept between calls.
#: 54 = MICRO-CODA-MULTICORE: a scheduler in place of the one heavy job at a
#: time — each job (each file of a tileset batch) declares its tool, cores,
#: memory and the files it reads and writes, and starts when cores and memory
#: are free under the ceiling, an instance of its tool is free and no other
#: touches its files; ``GET /jobs/scheduler`` (also in ``GET /jobs``) says it,
#: ``POST /jobs {step: share, share: all | half | one}`` sets how much of the
#: machine the queue uses; a job's view says why it waits (``wait``).
#: 55 = MICRO-ARCHIVE-ASSET-2: ``POST /assets/list`` takes a ``progress``
#: token and ``GET /assets/progress?token=`` says where it is (the graph
#: read, the files found, the files measured n/N, the textures) — the first
#: opening of Archive › Asset on a large study is never a mute empty list.
#: 56 = MICRO-TESTATA-CLOUD: a file in OneDrive / iCloud / Dropbox «online
#: only» is never read by the resolver (``cloud=``: state ``in_cloud``, not
#: hashed, not measured — the graph's estimate); ``POST /fs/hydrate {paths,
#: plan}`` says how many files and MB, ``{paths}`` downloads them (by token,
#: ``GET /fs/hydrate?token=``), ``{cancel}`` stops; ``/assets/list``'s
#: versions carry ``cloud_paths`` / ``cloud_bytes``.
#: 57 = MICRO-ARCHIVE-ASSET-3: ``/assets/list`` reads a tileset's tiles by
#: their heads (tileset.json or the stored members of a .3tz, never the
#: geometry) and passes them to s3Dgraphy (``tiles=``): a tileset «ok» for a
#: target only if its tiles fit the band, and then it covers its meshes.
#: 65 = MICRO-ASSETS-3TZ: ``/assets/list`` reads a tileset's tree and heads
#: through ONE ZipFile (Metashape's 3tz is DEFLATED: a member inflated as a
#: stream up to its head, never whole); the phase ``tiles`` (n/N, the
#: tileset's name) before the files measured; over TILES_SAMPLE_OVER tiles a
#: sample by level (and the largest of each level), the rest estimated
#: (``estimated``), ``{tiles_full: true}`` reads all; one measure per (path,
#: size, mtime) at a time, kept on disk, stopped when no page waits for it.
#: 97 = POST /gis/store?sha256=&ext=: a room's GIS file (a GeoJSON plan, a GeoTIFF, a GeoPackage, a DXF at …/asset/sha256:…) handed over by the page, which fetched it with its own token — checked against its sha256, kept in ~/.em_cache/gis (EM_GIS_STORE_DIR) by it, an empty body asks whether it is there; /gis/features, /gis/raster-grid, /gis/surface and /geo/raster-preview read from that cache as from the served roots (MICRO-FILE-DELLA-STANZA, EMStudio#2)
#: 96 = POST /proxy-status {doc, base?, mode list|unit|scout|ai}: the PROXY NOT DRAWN YET (s3Dgraphy proxy_status, MICRO-LG12) — the units to draw (the drawable first, by the strength of their candidate sources), a unit's state, the deterministic scouting (the documents its extractors cite, the models of its epochs whose footprint meets its neighbours') and the AI scouting through llm_provider; nothing written
#: 95 = POST /obliteration {doc, unit}: the diary of OBLITERATION of a unit (s3Dgraphy obliteration.obliteration_windows: own, inherited from its containers with their origin and paradata, the members not reached; NO state derived from the stratigraphy) and its hints of coherence (obliteration_hints, the physical cover read as information), for the section «Obliterazione» of the Inspector (MICRO-LG6); /visibility answers the same, deprecated
#: 94 = POST /visibility {doc, unit}: the diary of visibility of a unit (s3Dgraphy visibility.visibility_windows: own, inherited from its containers with their origin and paradata, derived from the stratigraphy), for the section «Visibilità» of the Inspector (MICRO-LG5)
#: 93 = Python as in Blender (MICRO-SEG02): POST /py/session takes the page's `commands` (script-commands.json: every command's params and form, the named actions), POST /py/complete answers `items` [{text, kind, label, detail}], `tail` and the open call's `signature` beside `matches`, a run may ask the page `app` requests (em.app.space layers / epoch / profile, em.app.workspaces, em.app.windows), em.app.view takes console and script (the levels of before on the next line)
#: 98 = /geo/tileset-frame takes ecef_heights, a TRUE ECEF root's heights declared ellipsoidal or orthometric, and answers both readings (MICRO-PF3b)
#: 110 = GET /llm-models?source=node|openai|ollama[&base=]: the models a source offers, asked by the bridge so the key never leaves it — a StratiGraph node's manifest (GET /v1/models with the person's token: roles, runs_at, licence, sovereign), an OpenAI-compatible provider's GET {base}/models (ids as they arrive, max_input_tokens), a local Ollama (/models, else /api/tags); the Qwen family apart in `excluded` with its reason (by name, or declared by LiteLLM's /model/info or Ollama's family); POST /set-llm-node {base_url, token}: the node and the token in memory for llm_provider's `stratigraph-node` (POST /v1/ask by role); /llm-endpoint answers node {base_url, token: bool} (MICRO-AI2)
#: 100 = GET /llm-endpoint, POST /set-llm-endpoint {base_url}: the address of an OpenAI-compatible model (Ollama, llama.cpp, vLLM, LiteLLM, PSNC) held in memory for llm_provider's `openai-compatible`, its attribution «model @ address · non validato» (MICRO-AI1)
#: 99 = /fs/pack-3tz (and POST /jobs {kind: pack3tz}) takes textures {ktx2, side 4096|2048}: the tiles' pictures as KTX2 (Basis ETC1S, mipmaps, gltfpack -tc) into <name>_ktx2_<side>.3tz, the leaves ≤ side and the coarser ≤ 2048; answers textures (what was done) and source_content_digest (the folder's own) (MICRO-ME3)
def _top_level_spans(text):
    """``{key: (start, end)}`` of the VALUE of each top-level key of a JSON
    object written with an indent (``\n  "key": value``)."""
    import re as _re
    dec = json.JSONDecoder()
    spans = {}
    for m in _re.finditer(r'\n  "((?:[^"\\]|\\.)*)": ', text):
        key = json.loads('"' + m.group(1) + '"')
        try:
            _value, end = dec.raw_decode(text, m.end())
        except ValueError:
            continue
        spans.setdefault(key, (m.end(), end))
    return spans


def _keep_unchanged_blocks(old_text, old, new_text, new):
    """MICRO-PT68 · a mapping written back keeps the LAYOUT of the blocks it did
    not change (pyArchInit's compact footprint_layers): each top-level value
    equal to the file's is the file's own text."""
    old_spans, new_spans = _top_level_spans(old_text), _top_level_spans(new_text)
    out = new_text
    for key in sorted(new_spans, key=lambda k: new_spans[k][0], reverse=True):
        if key in old_spans and key in old and old.get(key) == new.get(key):
            a, b = new_spans[key]
            c, d = old_spans[key]
            out = out[:a] + old_text[c:d] + out[b:]
    if json.loads(out) != new:
        return new_text
    return out


# 104 = POST /mapping-desk (what the editor of a mapping file draws: the counters, the arrivals by
# family, the connectors with status and transformations, the band «Relazioni» —
# api.mapping_desk), /mapping-propose (a mapping drafted from an example, its connectors by equal
# name to validate), /mapping-rank (the mappings that cover most of a source, best first),
# /mapping-plan (rows, graphs and their names, coverage before an import), /mapping-preview (a
# small graph and its triples from the first rows), /mapping-home (a mapping file in its package
# or a copy outside, and the package's file), /mapping-write takes create (a new mapping file)
# (MICRO-PT83)
# 105 = POST /work-lives: each work's life (declared, else the proposal from its members: s3Dgraphy functional_units / functional_relations), the epochs it lives in, its members (MICRO-PT92)
# 107 = POST /training/open takes {url, sha256} (a download that is not the package the catalogue names is refused and said) and reads the .emtraining of format 2; POST /training/check takes {sale, bravo} for a sealed step: the student's facts in s3Dgraphy's canonical form fingerprinted and compared, the lesson's «correggi» and «bravo» opened by the fact that makes them appear (tools/em_training.py, MICRO-PT95)
# 114 = POST /training/check reads a temporal condition as true with a relation that IMPLIES it (the
# connections datamodel's implies: abuts, cuts, fills, overlies → is_after; bonded_to, equals →
# has_same_time), a node of one of several types (`una`), and answers `drawn`: the edges as the
# student drew them between the units of a wrong act (MICRO-PT105)
# 109 = POST /validate answers chain_reversed: the changed_from drawn the other way (the node written as
# the new one born earlier than the original), each with the proposal to turn the arrow — s3Dgraphy
# functional_units.changed_from_reversed, connections 1.6.80 (MICRO-PT98); never converted
# 108 = POST /work-lives gives each work's evidence (s3Dgraphy functional_units.work_evidence, sub-works
# included): the border of a work's frame and of its closed node in the Matrix (MICRO-PT96)
# 115 = POST /training/open takes {id} (the path of em-training's catalogue, its sha256 checked) and every training answer says its engine (tools/em_training.py ENGINE_VERSION, the same file the node runs: MICRO-PT110)
BRIDGE_LEVEL = 125   # 125 = POST /validate answers `records` (s3Dgraphy api.validate records, MICRO-WRN1: the relations in time that cannot be true together, with the whole chain and the remedies, and the dates outside the first epoch; null with a library that has none), /import-graphml takes X-EM-Filename, /notes/plan and /notes/recover take `filename` and /notes/recover answers `imported_notes` (MICRO-COL12) (MICRO-PT153); 124 = POST /undeclared/move, the undeclared keys that have a place moved into nodes and edges, and `movable` in /undeclared/list (tools/em_undeclared.py, MICRO-PYA8); 123 = POST /undeclared/list, /undeclared/remove, the keys of node.data the datamodel does not declare (tools/em_undeclared.py, MICRO-PYA4); 122 = POST /export-ttl takes a project of the study and its periodizations: the ones the study uses go out with it when s3Dgraphy knows how (project_ttl_with_report container=, MICRO-CID4), else the study alone as before (MICRO-PT150); 121 = POST /simulation/pieces (the bodies of an event's simulation by their names: found, hypothesised, still, missing, api.simulation_pieces; tools/em_simulation.py, MICRO-PT146); 120 = POST /notes/export (the table of the working notes, xlsx or csv, api.write_notes), /notes/plan and /notes/recover (the notes of a GraphML for a study already open: the plan, then what is added), /import-graphml answers `note_boxes` beside the document, /export-ttl takes ?include_notes=1, /places/export include_notes for the Zenodo package (tools/em_notes.py, MICRO-PT145); 119 = POST /places/where (in how many places each file is, s3Dgraphy places.count.file_places + places.relink.propose; the node asked once by POST /v1/assets/held), /places/pin-file (a fixed version beside the study, or elsewhere with its relative links rebased, its list of files with fingerprints beside it), /places/export (the study and its files into a NEW folder in the standard tree: from a room by places.room_export, from a folder by copy) — tools/em_places.py, MICRO-LF3; 118 = POST /repair/check and /repair/make: s3Dgraphy's repairer (s3dgraphy.repair, MICRO-RIP1) on the bytes of a file the page sends, its findings, the repaired bytes with the person's choices and a good copy beside, what they hold per graph — nothing written (tools/em_repair.py, MICRO-RIP3); 117 = the four routes that write the model's key, address and node ask for the bridge's secret when it has one, as the Python routes do; the AI routes stop the work of a page that has gone; the refusal of the permission models is one code, no_models_permission (MICRO-PT119); 116 = the texts that reach the screen say «log in» for the node, never «sign in» (llm_provider, em_ai: MICRO-PT117), the routes unchanged; 114 = MICRO-PT105; 113 = the person's «yes» to a third party's service (MICRO-PT101): the AI routes take ai_consent {given, study, material} — counted only with the bridge's secret — and answer a 409 with the question as `consent`; POST /ai-consent/no writes the no in the local receipts; /py/* take consents; em.ai asks the permission «models» of a plugin; 112 = POST /graph/source-list: the list of the sources (source_list.xlsx) as a way in — {plan} new / same / different field by field, the rows skipped, the columns that do not enter, the DosCo beside it; without plan the import as a delta with its DTC naming the file, take_sheet the conflicts the person gives to the sheet (s3Dgraphy importer.source_list, MICRO-PT99); 111 = em.ai in /py/* — the models from EM Python, the node's /v1/ask, jobs and deposit through the bridge, /py/session takes room and ai (MICRO-AI3); 110 = GET /llm-models, POST /set-llm-node: the models that are there (MICRO-AI2); 109 = see the lines above (MICRO-PT98); 108 = MICRO-PT96; 107 = MICRO-PT95; 106 = POST /mapping-apply takes options {site_code | site_codes} for a table mapping: the site's code given once at import, the first part of the composed label and the code of the study (s3Dgraphy mapping grammar 1.9, MICRO-PT94); /mapping-desk answers label; 103 = POST /mapping-open ({path} or {name} of the registry: the mapping FILE as it is, the shape verdict, the contract's targets and notes, the stamp, what s3Dgraphy can do with its classes and properties, what is still open — api.mapping_open), POST /mapping-write ({path, mapping}: written back onto a file that already holds a mapping, nothing else), /mapping-validate answers capabilities, open_items, targets (MICRO-PT68); 102 = POST /training/open (a .emtraining package — its bytes or {url} — read into the percorso, its lessons, their starting graphs and images; YAML by PyYAML or tools/em_training.py's reader) and POST /training/check ({doc, conditions, selected}: the seven conditions of a training step asked of s3Dgraphy — nodo, arco and arco_assente read canonically, in_epoca and vive_in by unit_life, catena, selezione) (MICRO-PT61); 101 = GET /orcid-name?orcid=: the name of an ORCID iD, the local cache of the authorities then the public ORCID registry once (s3Dgraphy authorities.people, MICRO-PT50); 100 = GET /llm-endpoint, POST /set-llm-endpoint {base_url}: the OpenAI-compatible model's address in memory, llm_provider `openai-compatible` (MICRO-AI1); 99 = /fs/pack-3tz textures (MICRO-ME3); 95 = POST /obliteration, the diary of obliteration of a unit and its hints (MICRO-LG6); 94 = POST /visibility (MICRO-LG5); 92 = POST /graph/door takes acquisition {name, dtc_kind} (the survey that produced the GIS sheets stamps them: a DTC acquisition in the same delta) and, for the site of «Funzioni sperimentali», attach_to / site_name (the sheets hang from the site, made when the graph has none) — what the lab's door did, now at «Porta dentro…» (MICRO-COR11); 91 = POST /graph/door-dosco: a DosCo folder through «Porta dentro…» — {plan} its files with an EM id not yet documents, one row each (s3Dgraphy door.dosco_plan) and what the scan leaves out; {rows} each file into its document D.nn adopting the file's stable id, its date always, licence, role (door.bring_in_dosco), a delta (MICRO-COR06: the «Resources» window absorbed into the door); 90 = the pictures of a plugin's layer of the Space (MICRO-GEO11, row G10 of the geophysics plan): GET /py/layer-image?plugin=&path= (the secret as every /py route) serves a PNG, JPEG, WebP or the .stamp.json beside one ONLY from the plugin's own data folder (plugins-data/<id>/, real path checked, a link out refused) — the image and stamp of the planes of space.layer@1 (s3dgraphy em.plugins.shape); /py/plugins carries a layer's kind; 89 = the signature of a repository (MICRO-PL28, X8): POST /extensions/repos/add and /extensions/repos/update take keys (the repository's minisign public keys; with them its index.json must come with index.json.minisig and every archive with <archive>.minisig naming its id, version and archive_hash, or nothing is taken — s3dgraphy.extensions.signing); /extensions/repos and /extensions/available answer signed, keys (key_id, key), signed_by; a preview answers signature (signed | unknown_key | bad: refused) and repository.signed; an installed row carries signed {key_id, repos}; 88 = the slots of phase 2 (MICRO-PL25, X5): POST /py/compute (many read-only commands of the plugins at once — an Inspector section, a column of the Tabular, the status bar, a panel's value — each in the shape its slot draws, s3dgraphy em.plugins.compute); /py/plugins carries the declarative panels and each command's primitive, icon, buttons, view; 87 = the list of the reviewed (MICRO-PL24, X4): POST /extensions/repos/add and /extensions/repos/update take trust_reviews (a repository's reviews count here: the official index's by default), /extensions/repos/sync and /extensions/repos/update answer reviews (installed codes whose review arrived or was withdrawn); a code reviewed in such a repository installs without the trust question, verified, with reviewed {by, on, as, repo} in every answer that carries the code (s3dgraphy.extensions.review); 86 = the updates of this machine's extensions (MICRO-PL23, X3): GET /extensions/versions (data and code versions side by side, the active one), /extensions/leftovers; POST /extensions/updates («Controlla aggiornamenti», each with whether it asks the trust again), /extensions/update-all («Aggiorna tutto»: one that asks the trust again waits unless named in trust), /extensions/use (an older code active again, no download), /extensions/prune, /extensions/clean, /extensions/remove part code + version, purge_user_data; POST /profiles/redeclare and /profiles/overlay's newer («questo file usa stat 1.0.0, c'è la 1.1.0», a major with its CHANGELOG); only this machine's wheels installed, a repository's archive per platform picked (s3dgraphy.extensions.lifecycle); 85 = the repositories of this machine (MICRO-PL22, X2): GET /extensions/repos, /extensions/available; POST /extensions/online («Consenti l'accesso in rete», off by default), /extensions/repos/add|update|remove|sync|preview|install — an index.json by https, file:// or a folder (a NAS), its token as Authorization: Bearer to its own host only and never given back, every archive checked against archive_hash before it is opened, the blocklist respected, [requires] resolved through the repositories, tier C fetched with the switch on (s3dgraphy.extensions.remote); 84 = the trust from disk (MICRO-PL18, W15a): POST /py/plugins takes dev (the page's «Funzioni sperimentali»): the plugins of the development folder (plugins_dev_dir, ~/.s3dgraphy/plugins/dev.json) loaded where they are, source dev, not verified, with the folder said (dev); POST /py/plugins/dev sets the folder, POST /py/plugins/reload reads a development plugin again; 83 = the plugins loaded from disk (MICRO-PL17, W14): POST /py/plugins (the plugins active for EMStudio, loaded in the bridge — state, problems EN + IT, commands with their slots), POST /py/invoke (a plugin's command through the contract, its writes as the plugin, each one undo step with the act's DTC naming the plugin, unverified), POST /py/checks (the check@1 commands: warnings), the plugins' listeners counted with the session's; 82 = the console's history of this machine (POST /py/history: ~/.s3dgraphy/console_history, each /py/run appended) and a run's `proofs` (every em.write that ended as a proof — dry_run or the console's «try» — with what it would have written) (MICRO-PL16); 81 = the Python session behind /py/* (em_py: /py/session, /py/run, /py/resume, /py/complete, /py/events, /py/close — the EMStudio host of s3Dgraphy's em, each em.write a delta for ONE undo step with its DTC process and the code that ran), only with the secret the desktop shell gives the bridge (EM_BRIDGE_TOKEN → Authorization: Bearer; no secret, the routes stay closed); the routes of before untouched; a table of routes consulted before the chains of `if` (MICRO-PL15); 80 = POST /profiles/overlay verifies a package's compiled sheets (stratigraph-templates packages.verify_compiled: the file's digest against forms[].digest, header.digest against the content, id, version) and gives `compiled_doc` only to a verified one, with `verified`, `compiled_problems` and `vocabularies` (the package's own schemes the sheet names, their concepts from this machine's vocabulary manager); /extensions/preview and /extensions/install run the same check on the archive (a sheet edited after compiling: data not installable, install refused) (MICRO-PL11); 79 = POST /pose/points, /pose/extractor, /pose/landmark, /pose/compute: an extractor of a community package placed on a model and a landmark set placed point by point (s3dgraphy.annotation.extractors, W3), the declared combiners computed (annotation.combiners, W4), each a delta of the em.json sent (MICRO-PL10); 78 = the extensions of this machine behind /extensions/* (s3dgraphy.extensions, W21: installed with the code's activation, preview, install by parts with the trust answer, install-code, enable, disable, removal-plan, remove code|data|all) and /profiles/* (installed; POST /profiles/overlay: the overlay of a document's header.profiles + the packages installed here, missing, problems) (MICRO-PL09); 77 = the vocabulary MANAGER behind /vocab/* (s3dgraphy.vocabularies, MICRO-PL02): /vocab/installed with versions side by side, carriers and owner; POST /vocab/install takes {path} and a package with em-extension.toml (its [[data.vocabularies]]), answers warnings (duplicates); /vocab/remove {id, version?}; /vocab/fetch-local {file_b64|path} (tier C, the file downloaded by hand, digest checked); POST /vocab/release; GET /vocab/log, /vocab/carried-only-by, /vocab/alignments, POST /vocab/alignments/install|remove; /vocab/concepts answers `aligned` (the concepts a person VERIFIED as matching); 76 = POST /sheet/render takes `records` (a batch: `htmls`, one A4 page per record, and `pdfs` with WeasyPrint) and answers `sides` (MICRO-PL002); 75 = GET /vocab/installed, /vocab/search, /vocab/concepts, /vocab/catalog, /vocab/updates, POST /vocab/install, /vocab/remove, /vocab/fetch-local — the vocabularies installed on this machine, s3dgraphy.authorities.packages (MICRO-U-VOCABOLARI-COME-FONT); 74 = GET /geo/crs-search (a CRS by its code or the words of its name: «Stereo 70» → 3844), GET /geo/datum (the datum of a CRS, the same as another's or not, PROJ's operations to WGS 84 with their accuracy and area, the best at a point), GET /geo/datum-check (s3Dgraphy's normalise_datum_operation and PROJ), POST /geo/frame-fit (a model in its own CRS into its graph's: the affine transform and its residual) (MICRO-P-GEOREF-PER-GRAFO); 73 = POST /sheet/render (the A4 of a recording sheet: stratigraph-templates' render.sheet_html(mode="print") on the compiled definition the page vendors, the PDF when WeasyPrint is here) (MICRO-G-SCHEDE); 72 = GET /bucket/list (Archive ▸ Files ▸ Bucket: the folders and objects of the configured bucket, a page at a time, a search by name; not configured / not reachable said) and /graph/door takes a tileset dropped (its packaging, digest, size; name_only for a drop with no path) (MICRO-F-BUCKET-E-TILESET); 71 = POST /graph/door («Porta dentro…»: files into one document, its date always, the epoch it represents to the models — s3Dgraphy door.bring_in, a delta) and POST /graph/master (a model's master replaced — the DTC records it with a transformation, the old master stays with its documents, its versions «da rigenerare» — or a version promoted to master: s3Dgraphy resources.master_swap, a delta) (MICRO-E-PORTA-VERSIONI-COLORI); 70 = POST /gis/raster-grid (a georeferenced picture — GeoTIFF, JPEG/PNG with a world file — laid in the scene's CRS: its grid of nodes converted by PROJ, «convertito da EPSG:a a EPSG:b»), /gis/features takes shift and group_key (a DXF: its frame's shift, its layers as groups), POST /graph/gis-document (files brought in as the SHEETS of one document: a new D.nn or an existing one, its RMDoc, the licence on the document — s3Dgraphy gis.add_gis_document, a delta), /gis/inspect reads a DXF and a picture with a world file, /graph/publishable (the nodes «uso di studio, non pubblicabile», own or inherited) (MICRO-D-GIS-DOCUMENTI); 69 = POST /graph/epoch-move (a selection moved or extended to an epoch: s3Dgraphy epoch_scope.plan_epoch_move, the plan for the page to write), POST /graph/model-kind (RM · RMDoc · RMSF: plan_model_kind), POST /graph/container-links (the four bonds and their suggestions), /graph/containers ops leave, unpublish, unalternative, subcontainer (MICRO-TESTATE-COERENTI); 68 = GET /fs/thumb?path=&sha256=: a picture's (or a PDF's first page) thumbnail from the cache shared with EM Tools (~/.em_cache/thumbs, EM_THUMBS_DIR; sha256 key, PNG fitted 256 px), made there when missing; X-EM-Thumb cached|made (MICRO-FOTO-DOCUMENTI-BBOX); 67 = POST /graph/containers takes new_document (a Document born with the container: name, what it documents, date, author, epoch), op document (a Document publishing a container already there) and op align {group, dry_run} (the members' epochs aligned to the container's); /assets/list says each container's check (its document, its epochs, the members out of step) (MICRO-SPAZIO-CONTAINER); 66 = POST /graph/containers (the containers by hand: member, alternative, create, rename, empty, remove, the active alternative — s3Dgraphy's, as a delta) and POST /assets/versions/remove (versions removed where the graph cites them, their textures shared by sha256 kept) (MICRO-ASSETS-LIVELLI); 65 = /assets/list reads a tileset through one ZipFile, a deflated 3tz member inflated only up to its head; the phase «tiles» n/N with its name; over 50.000 tiles a sample by level (the largest too), «estimated», {tiles_full} reads all; one measure per tileset at a time, kept on disk, stopped when no page waits (MICRO-ASSETS-3TZ); 64 = /geo/tileset-frame and /geo/frame take datum_operation: the GeoPositionNode's declared WGS 84 operation (Metashape: EPSG:1645), said in the answer's datum {operation, declared}, refused when PROJ does not know it; no EGM2008 grid (or ±Infinity) is a refusal (MICRO-DATUM-DICHIARATO); 63 = /geo/tileset-frame takes frame EPSG:4978: a TRUE ECEF root into the study's CRS, datum shift and EGM2008 geoid, orthometric heights (MICRO-RIFINITURE); 62 = GET /machine/memory: the machine's memory, in all and free — the guard of memory before a model is loaded (MICRO-MEMORIA-SESSIONE); 61 = /gis/inspect, /gis/features, /gis/surface, /graph/gis-ingest, /graph/landscape-surface, /graph/gis-contours — the four base GIS formats as resources, drawn in the Space, the ground of the landscape and its contours (MICRO-GIS-BASE); 60 = /graph/add-version takes {profile, use_params}: a version made for a use, named by it (s3Dgraphy ≥ MICRO-VERSIONI-PER-USO), apply_use names its file <model>@<use>[-<n>k] (MICRO-VERSIONI-PER-USO); 59 = a version already in versions/ refused with its path and name (409), POST /jobs {kind: variants, replace}, a variant named after its master — never the chain of its sources' names (MICRO-CODA-VISTA-2); 58 = POST /jobs {step: cancel, by} and a job's cancel_by: who cancelled it (MICRO-CODA-VISTA); 30 also = /validate



def _online_access() -> bool:
    """«Consenti l'accesso in rete» (Strumenti ▸ Estensioni): the same reading
    the https repositories of the extensions use (s3dgraphy.extensions
    .online_access — the environment S3DGRAPHY_ONLINE_ACCESS wins, then the
    machine's switch, off by default). Unreadable = off (MICRO-PT51)."""
    try:
        from s3dgraphy import extensions as _ext
        return bool(_ext.online_access())
    except Exception:
        return False


def _orcid_name_for(orcid: str) -> dict:
    """GET /orcid-name (MICRO-PT50, PT51): the local cache of the authorities
    always; the public ORCID registry only when online access is on. Off and
    not in the cache = no name and no error: the page keeps the bare iD."""
    from s3dgraphy import api
    online = _online_access()
    try:
        got = api.orcid_name(orcid, online=online)
    except Exception as exc:  # an s3Dgraphy without it: no name
        got = {"orcid": None, "name": None, "source": None, "error": str(exc)}
    return {"ok": bool(got.get("name")), **got, "online": online}

def _s3dgraphy_resources_dir() -> str:
    """The folder of the bridge's ``s3dgraphy.resources``: a Blender whose
    bundled s3dgraphy predates the profiles of use reads them from here (the
    runner adds it to that package's path), so EM Tools and EMStudio compute
    with the same table."""
    try:
        import s3dgraphy.resources as R
        return os.path.dirname(os.path.abspath(R.__file__))
    except Exception:  # noqa: BLE001
        return ""


#: the files of a tileset a server may send gzipped (MICRO-TILESET-CARTELLA)
_GZIPPED_TILE = re.compile(r"\.(b3dm|i3dm|pnts|cmpt|glb|json|subtree)$", re.IGNORECASE)

#: MICRO-OTTIMIZZA-3 · the DTC stamps beside served files, read once per stamp
#: mtime: (stamp path, its mtime_ns) → (sha256 hex, size_bytes) or None
_STAMP_SEEN: dict = {}


def _stamp_digest(full, st):
    """MICRO-OTTIMIZZA-3 · the sha256 the DTC stamp beside ``full``
    (``<file>.stamp.json``, dtcstamp's sidecar) gives these bytes — when it
    still speaks of them: an ARTIFACT stamp (``self.digest`` a sha256, not a
    members or emstruct digest), its ``measures.size_bytes`` the file's size,
    written after the file was. Else None: not stamped, or stamped before the
    file changed (a copy is newer than its stamp: not trusted). The stamp is
    read once per its mtime — a .3tz asks this at every tile."""
    sp = full + ".stamp.json"
    try:
        sst = os.stat(_long_path(sp))
    except OSError:
        return None
    key = (sp, sst.st_mtime_ns)
    if key not in _STAMP_SEEN:
        got = None
        try:
            with open(_long_path(sp), "r", encoding="utf-8") as fh:
                itself = (json.load(fh) or {}).get("self") or {}
            digest = str(itself.get("digest") or "")
            size = (itself.get("measures") or {}).get("size_bytes")
            if (itself.get("digest_covers") or "artifact") == "artifact" \
                    and re.fullmatch(r"sha256:[0-9a-f]{64}", digest):
                got = (digest[7:], size)
        except (OSError, ValueError, AttributeError):
            got = None
        if len(_STAMP_SEEN) > 512:
            _STAMP_SEEN.clear()
        _STAMP_SEEN[key] = got
    got = _STAMP_SEEN[key]
    if not got or sst.st_mtime_ns < st.st_mtime_ns \
            or (got[1] is not None and int(got[1]) != st.st_size):
        return None
    return got[0]


def _file_validators(full, st):
    """MICRO-OTTIMIZZA-3 · ``(etag, last_modified, cache_control)`` of a served
    file. The ETag is the stamp's sha256 when the file is stamped
    (``"sha256-<hex>"``: the page keys its tile cache on it, `tile-cache.ts`),
    else its mtime and size — strong either way, so a Range is cached and
    resumed on it. A stamped .3tz is IMMUTABLE (a published archive whose bytes
    the stamp names); everything else — a folder being worked on — stays
    revalidated after 60 s, now answered 304 instead of the bytes again."""
    import email.utils

    digest = _stamp_digest(full, st)
    etag = f'"sha256-{digest}"' if digest else f'"{st.st_mtime_ns:x}-{st.st_size:x}"'
    last_modified = email.utils.formatdate(st.st_mtime, usegmt=True)
    if digest and full.lower().endswith(".3tz"):
        return etag, last_modified, "public, max-age=31536000, immutable"
    return etag, last_modified, "max-age=60, must-revalidate"


def _not_modified(headers, etag, mtime):
    """RFC 9110 §13.1: If-None-Match first (weak comparison, ``*``); only
    without it, If-Modified-Since against the mtime in whole seconds."""
    import email.utils

    inm = headers.get("If-None-Match")
    if inm:
        bare = lambda t: t[2:] if t.startswith("W/") else t  # noqa: E731
        tags = [t.strip() for t in inm.split(",")]
        return "*" in tags or any(bare(t) == bare(etag) for t in tags)
    ims = headers.get("If-Modified-Since")
    if ims:
        try:
            return int(mtime) <= int(email.utils.parsedate_to_datetime(ims).timestamp())
        except (TypeError, ValueError, IndexError, OverflowError):
            return False
    return False


def _range_still_valid(headers, etag, last_modified):
    """If-Range: the Range only when the client holds this very entity (the
    strong ETag, or the exact date); else the whole file (RFC 9110 §13.1.5)."""
    ir = (headers.get("If-Range") or "").strip()
    if not ir:
        return True
    return ir == etag if ir.startswith(('"', "W/")) else ir == last_modified


def _stage_tileset_pair(root_json: str, folder: str) -> str:
    """MICRO-TILESET-CARTELLA · a folder with ``tileset.json`` at its root made
    of the RealityScan pair (X.json beside X/), for a writer that packs
    folders: hard links where the disk allows, copies otherwise; beside the
    pair (never inside the originals), hidden, removed by the caller."""
    parent = os.path.dirname(folder.rstrip(os.sep))
    name = os.path.basename(folder.rstrip(os.sep))
    stage = tempfile.mkdtemp(prefix=".em-tileset-", dir=parent)

    def put(src, dst):
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        try:
            os.link(src, dst)
        except OSError:
            shutil.copy2(src, dst)

    put(root_json, os.path.join(stage, "tileset.json"))
    for d, dirs, files in os.walk(folder):
        dirs.sort()
        for f in files:
            if f in (".DS_Store", "Thumbs.db"):
                continue
            src = os.path.join(d, f)
            put(src, os.path.join(stage, name, os.path.relpath(src, folder)))
    return stage


# ── FONTE · the rules of «la proprietà come fonte», asked of the library ──────
#
# Who leans on a node, what a cascade removes, the two cures of two undeclared
# owners: s3Dgraphy decides (`s3dgraphy.property_source`), EMStudio applies.
# The answer of a writing operation is a DELTA of the em.json the editor sent —
# nodes and edges added and removed, the fields and the edge attributes that
# changed — computed by serialising the graph before and after with the same
# exporter, so nothing the operation did not touch can look changed. The editor
# applies it through its store (one undo step, one burst of CRDT operations).

#: the operations a client may ask, and what each needs
PROPERTY_SOURCE_OPS = {
    "dependents": ("node",),
    "cascade": ("node",),
    "declare": ("property", "owner"),
    "duplicate": ("property",),
}


def _emjson_maps(api, graph):
    em = api.graph_to_emjson(graph)["graph"]
    nodes = {n["id"]: n for n in em.get("nodes", []) if n.get("id")}
    edges = {e["id"]: e for e in em.get("edges", []) if e.get("id")}
    return nodes, edges


def _node_field_changes(before: dict, after: dict) -> list:
    """The fields of one node that changed: `name`, `description`, and every
    `data.<key>` (a key gone travels as `null`, like an emptied field)."""
    out = []
    for k in ("name", "description"):
        if before.get(k) != after.get(k):
            out.append({"field": k, "value": after.get(k)})
    bd, ad = before.get("data") or {}, after.get("data") or {}
    for k in sorted(set(bd) | set(ad)):
        if bd.get(k) != ad.get(k):
            out.append({"field": f"data.{k}", "value": ad.get(k)})
    return out


def property_source_op(doc: dict, op: str, args: dict) -> dict:
    """``{result, delta}`` of one operation of `s3dgraphy.property_source` on
    the em.json `doc`. `dependents` is read-only (empty delta)."""
    from s3dgraphy import api
    if op not in PROPERTY_SOURCE_OPS:
        raise ValueError(f"unknown operation {op!r}")
    for k in PROPERTY_SOURCE_OPS[op]:
        if not args.get(k):
            raise ValueError(f"{op} needs {k!r}")
    graph, _warnings = api.load_emjson(doc)
    if op == "dependents":
        return {"result": api.dependents_of(graph, args["node"]), "delta": None}
    nodes0, edges0 = _emjson_maps(api, graph)
    if op == "cascade":
        result = api.remove_cascade(graph, args["node"])
    elif op == "declare":
        result = api.declare_inheritance(graph, args["property"], args["owner"])
    else:
        result = api.duplicate_per_owner(graph, args["property"])
    nodes1, edges1 = _emjson_maps(api, graph)
    delta = {
        "add_nodes": [nodes1[i] for i in nodes1 if i not in nodes0],
        "remove_nodes": [i for i in nodes0 if i not in nodes1],
        "set_fields": [{"node": i, **c} for i in nodes1 if i in nodes0
                       for c in _node_field_changes(nodes0[i], nodes1[i])],
        "add_edges": [edges1[i] for i in edges1 if i not in edges0],
        "remove_edges": [edges0[i] for i in edges0 if i not in edges1],
        "edge_attributes": [{"edge": edges1[i], "attributes": edges1[i].get("attributes") or {},
                             "before": edges0[i].get("attributes") or {}}
                            for i in edges1 if i in edges0
                            and (edges0[i].get("attributes") or {}) != (edges1[i].get("attributes") or {})],
    }
    return {"result": result, "delta": delta}


def chain_reversed_records(graph) -> list:
    """MICRO-PT98 · the ``changed_from`` drawn the other way (s3Dgraphy
    ``functional_units.changed_from_reversed``: the node written as the new one
    is born earlier than the original), each a proposal to turn the arrow; an
    older library has no such reading: none."""
    try:
        from s3dgraphy import functional_units as FU
    except Exception:  # noqa: BLE001
        return []
    reader = getattr(FU, "changed_from_reversed", None)
    return list(reader(graph)) if reader else []


def reasoning_records(graph) -> list:
    """The library's diagnostics of the reasoning between properties, as
    records (`code` = the key of their words in the translations), each with
    the English sentence `api.validate` puts among its warnings — so the
    editor shows the record once, with its cures, and not its sentence too."""
    from s3dgraphy import api
    if not hasattr(api, "reasoning_diagnostics"):
        return []
    from s3dgraphy.property_source import message
    return [{**r, "message": message(r)} for r in api.reasoning_diagnostics(graph)]
#: MICRO-PT119 · the work of /proxy-status shared by what it asks (the body's
#: digest): a page that asks what another is already computing waits for it; an
#: answer is reused for a while; a page that has gone starts nothing.
_SHARED_WORK: dict = {}
_SHARED_LOCK = threading.Lock()
_SHARED_KEEP_S = 20.0
#: one computation at a time: they are Python under one GIL, six in parallel are
#: not faster than one after the other — and a page waiting its turn that goes
#: away is dropped before its work starts (it does not queue)
_SHARED_SLOT = threading.Semaphore(1)


def _py_secret() -> bool:
    try:
        import em_py
        return em_py.has_token()
    except Exception:  # noqa: BLE001
        return False


_STARTED_AT = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
#: MICRO-WINDOWS-MODELLI p.3 · who this bridge is, for the app that finds it on
#: its port: a desktop's sidecar (and whose), or one started by hand (./dev.sh)
_SIDECAR = {"sidecar": False, "parent_pid": None}


def _s3dgraphy_identity() -> dict:
    """Which s3dgraphy this process imported: its version and its folder."""
    try:
        import s3dgraphy
        return {"version": getattr(s3dgraphy, "__version__", None),
                "path": os.path.dirname(getattr(s3dgraphy, "__file__", "") or "")}
    except Exception:  # noqa: BLE001
        return {}


# ── «Bring into a room…» through the ONE engine (MICRO-PORTA-IN-STANZA-DAL-
# MOTORE, 16 Oct 2026) ─────────────────────────────────────────────────────────
#
# Until today EMStudio carried a study into a room by itself, in TypeScript: its
# own inventory, its own uploads, the graph seated FIRST through the socket. The
# room importer of s3Dgraphy (`s3dgraphy.room_import`, «un motore, tre porte»)
# is the one implementation now, and this is EMStudio's door to it: the page
# sends the study it holds, the folders its paths start from and the session's
# token; the engine creates (or takes up) the room, makes the plan, and — after
# the person's choices in the dialog, which stays the page's — sends the files,
# hosts the resources, seats the graph LAST and sets `study-access`. The page
# enters the room after, with `connectToHub`.
#
# ONE RUN AT A TIME, IN A THREAD: a plan of Templu Mare takes ~11 s and its
# uploads minutes, longer than a request should wait. The page polls
# `GET /room-import?job=…&since=…` for the engine's own lines (`[room-import] …`
# on stderr, teed here), the bytes, the plan and the report.
#
# THE TOKEN lives in the job, in memory: it arrives in the body of a request to
# this LOCAL bridge and is handed to the engine; it is never written to disk
# (the journal and the report do not carry it), never logged.
#
# THE JOURNAL AND THE REPORT go in the bridge's state folder, one per study
# (`<state>/room-import/<key>/`), not beside the em.json as the command and EM
# Tools do: EMStudio does not write into a study's folder without a Save, and a
# delivered dataset is read-only. The journal never decides what the room has
# (the node's HEAD does): another door's journal only means hashing again.

_RI_LOCK = threading.RLock()
_RI_JOBS: dict = {}
_RI_ACTIVE: list = [None]        # the job whose engine lines are being collected
_RI_KEEP_LINES = 2000


class _RoomImportTee:
    """stderr as it was, plus the engine's `[room-import]` lines for the job
    that runs. Its workers print too, so it is the stream and not a thread that
    says whose line it is: one run at a time makes that true."""

    def __init__(self, stream):
        self.stream = stream
        self.buf = ""

    def write(self, text):
        out = self.stream.write(text)
        with _RI_LOCK:
            self.buf += text
            while "\n" in self.buf:
                line, self.buf = self.buf.split("\n", 1)
                job = _RI_ACTIVE[0]
                if job is not None and line.startswith("[room-import]"):
                    job.say(line[len("[room-import]"):].strip(), echo=False)
        return out

    def flush(self):
        self.stream.flush()

    def __getattr__(self, name):
        return getattr(self.stream, name)


def _ri_state_dir() -> pathlib.Path:
    return (pathlib.Path(os.environ.get("EM_BRIDGE_STATE_DIR")
                         or (pathlib.Path.home() / ".config" / "emstudio"))
            / "room-import")


#: what the page draws of a row of the plan — no more (no token, no journal)
_RI_ROW_KEYS = ("id", "graph_id", "name", "locator", "group", "choice", "size",
                "sha256", "home", "note", "path", "media_type", "tree",
                "batch_id", "batch_name", "batch_proposed")


class _RoomImportJob:
    def __init__(self, body):
        self.id = uuid.uuid4().hex[:12]
        self.state = "planning"          # planning · planned · running · done · failed
        self.lines = []                  # [(n, text)]
        self.n = 0
        self.error = ""
        self.status = None
        self.run = None
        self.lots = []
        self.plan = None
        self.report = None
        self.sent = 0
        self.total = 0
        self.go = threading.Event()
        self.go.set()
        self.holding = 0
        self.body = body
        self.started = time.time()

    def say(self, text, echo=True):
        with _RI_LOCK:
            self.n += 1
            self.lines.append((self.n, text))
            del self.lines[:-_RI_KEEP_LINES]
        if echo:
            # past the tee: it would collect the line a second time
            print(f"[room-import] {text}", file=getattr(sys.stderr, "stream", sys.stderr), flush=True)

    def hold(self):
        """The page's «Pause»: the engine waits here between two files or two
        pieces. → True when it waited."""
        if self.go.is_set():
            return False
        with _RI_LOCK:
            first = not self.holding       # the workers wait together: said once
            self.holding += 1
        if first:
            self.say("paused")
        self.go.wait()
        with _RI_LOCK:
            self.holding -= 1
            last = self.holding == 0
        if last:
            self.say("resumed")
        return True

    def view(self, since=0):
        with _RI_LOCK:
            out = {"ok": True, "job": self.id, "state": self.state,
                   "lines": [t for n, t in self.lines if n > since], "next": self.n,
                   "sent": self.sent, "total": self.total,
                   "paused": not self.go.is_set(),
                   "seconds": round(time.time() - self.started, 1)}
        if self.error:
            out["error"] = self.error
            out["status"] = self.status
        if self.plan is not None and self.state in ("planned", "running", "done"):
            out["plan"] = self.plan
        if self.report is not None:
            out["report"] = self.report
        return out


def _ri_key(body) -> str:
    """One state folder per study: its em.json's path, or (never saved) its
    graphs' ids."""
    doc = body.get("doc") if isinstance(body.get("doc"), dict) else {}
    seed = str(body.get("em_json") or "") or ",".join(sorted((doc.get("graphs") or {}).keys()))
    return hashlib.sha256(seed.encode("utf-8")).hexdigest()[:16]


def _ri_container(body, folder):
    """The study the page holds (`doc`, a container), or its em.json (`em_json`).
    Read without a project root: a load-time migration that writes beside the
    study (a 3D reading's .glb) must not write into a read-only dataset."""
    from s3dgraphy.container import load_container_file, parse_container
    if isinstance(body.get("doc"), dict):
        container, warnings = parse_container(body["doc"])
        return container, list(warnings or [])
    path = str(body.get("em_json") or "")
    if not path or not os.path.isfile(path):
        raise ValueError("room-import wants the study: `doc` (the container) or `em_json` (a path)")
    container, warnings = load_container_file(path)
    return container, list(warnings or [])


def _ri_rows(rows):
    return [{k: r.get(k) for k in _RI_ROW_KEYS if r.get(k) not in (None, "")} for r in rows]


def _ri_plan_view(job, run):
    from s3dgraphy.room_import import engine, inventory
    summary = engine.summarise_plan(run["plan"])
    rows = run["plan"]["rows"]
    lots = []
    for lot in job.lots:
        lots.append({k: lot.get(k) for k in ("key", "name", "ids", "camera", "from", "to",
                                              "graph_id", "confirmed")})
    # the lots the GRAPH already declares (an acquisition's outputs): confirmed
    declared = {}
    for r in rows:
        if r.get("batch_id") and not r.get("batch_proposed"):
            d = declared.setdefault(r["batch_id"], {"key": r["batch_id"], "name": r.get("batch_name") or r["batch_id"],
                                                    "ids": [], "graph_id": r.get("graph_id"),
                                                    "confirmed": True, "declared": True})
            d["ids"].append(r["id"])
    return {"rows": _ri_rows(rows), "summary": summary, "lots": lots + list(declared.values()),
            "where": run.get("where") or {}, "room": run["room"], "title": run["title"],
            "groups": list(inventory.GROUPS), "warnings": list(run.get("warnings") or [])[:20]}


def _ri_plan(job, body):
    from s3dgraphy.room_import import engine, inventory
    try:
        node = str(body.get("node") or "").strip().rstrip("/")
        room = str(body.get("room") or "").strip()
        if not node or not room:
            raise ValueError("room-import wants `node` and `room`")
        folder = _ri_state_dir() / _ri_key(body)
        folder.mkdir(parents=True, exist_ok=True)
        bases = [os.path.abspath(os.path.expanduser(str(b))) for b in body.get("base_dirs") or [] if b]
        bases = [b for b in dict.fromkeys(bases) if os.path.isdir(b) and _fs_inside_roots(b)]
        container, warnings = _ri_container(body, str(folder))
        job.say(f"the study: {len(container.graphs)} graph(s)"
                + (", and the shelf" if container.shelf is not None else "")
                + f"; its files looked for in {', '.join(bases) or '(no folder)'}")
        run = engine.prepare(container=container, node=node, room=room,
                             title=str(body.get("title") or "") or None,
                             base_dirs=bases or [str(folder)],
                             token=body.get("token") or None,
                             dry_run=bool(body.get("dry_run")),
                             pack_tilesets=body.get("pack_tilesets") or None,
                             journal_path=str(folder / engine.JOURNAL_NAME),
                             work_dir=str(folder / "packs"),
                             workers=int(body.get("workers") or 4))
        run["warnings"] = list(warnings) + list(run.get("warnings") or [])
        # L1 · the photo sessions, PROPOSED (one acquisition each only after a
        # yes in the dialog), read from the EXIF by this bridge's reader
        lots = []
        gap = float(body.get("lot_gap_seconds") or inventory.SESSION_GAP_SECONDS)
        least = int(body.get("lot_min_photos") or inventory.SESSION_MIN_PHOTOS)

        def exif_of(path):
            got = _photo_exif(path) or {}
            return {"camera": got.get("camera"), "taken_at": got.get("taken_at")} if got else None

        for gid, _graph in engine._members(container):
            for lot in inventory.propose_sessions(
                    [r for r in run["plan"]["rows"] if r.get("graph_id") == gid],
                    exif_of=exif_of, dosco_dirs=body.get("dosco_dirs") or [],
                    gap_seconds=gap, min_photos=least):
                lot["graph_id"] = gid
                lot["source"] = "EMStudio · bring into a room"
                lots.append(lot)
        job.run, job.lots = run, lots
        job.plan = _ri_plan_view(job, run)
        s = job.plan["summary"]
        job.say(f"the plan: {s['resources']} resource(s) — "
                + ", ".join(f"{g} {n}" for g, n in s["groups"].items())
                + f"; to send {s['upload']['files']} file(s), {inventory.human_size(s['upload']['bytes'])}")
        job.state = "planned"
    except Exception as exc:  # noqa: BLE001 — every failure is the job's answer
        job.error = str(exc)
        job.status = getattr(exc, "status", None)
        job.state = "failed"
        job.say(f"failed: {exc}")
    finally:
        with _RI_LOCK:
            if _RI_ACTIVE[0] is job:
                _RI_ACTIVE[0] = None


def _ri_execute(job, body):
    from s3dgraphy.room_import import engine, inventory
    run = job.run
    try:
        if body.get("token"):
            run["token"] = body["token"]     # the session's, fresh: it may have been renewed
        engine.apply_choices(run, per_group=body.get("per_group") or None,
                             per_batch=body.get("per_batch") or None,
                             per_item=body.get("per_item") or None)
        todo = [u for u in run["plan"]["units"].values() if not u["present"]]
        job.total = sum(int(u.get("size") or 0) for u in todo)
        confirmed = {str(k) for k in body.get("lots") or []}
        lots = [dict(lot, confirmed=True) for lot in job.lots if lot["key"] in confirmed]

        def on_bytes(n):
            with _RI_LOCK:
                job.sent += n

        report = engine.execute(run, visibility=str(body.get("visibility") or "restricted"),
                                elsewhere=str(body.get("elsewhere") or "host"),
                                move=[str(x) for x in body.get("move") or []],
                                lots=lots, report_dir=os.path.dirname(run["journal_path"]),
                                hold=job.hold, on_bytes=on_bytes)
        job.report = json.loads(json.dumps(report, default=str))
        job.say(report.get("sentence") or "done")
        job.state = "done"
    except Exception as exc:  # noqa: BLE001 — every failure is the job's answer
        import traceback
        traceback.print_exc()
        job.error = str(exc)
        job.status = getattr(exc, "status", None)
        job.state = "failed"
        job.say(f"failed: {exc}")
    finally:
        job.run = None if job.state == "done" else job.run
        with _RI_LOCK:
            if _RI_ACTIVE[0] is job:
                _RI_ACTIVE[0] = None


def _ri_start(job, target, body):
    with _RI_LOCK:
        if not isinstance(sys.stderr, _RoomImportTee):
            sys.stderr = _RoomImportTee(sys.stderr)
        _RI_ACTIVE[0] = job
    threading.Thread(target=target, args=(job, body), daemon=True,
                     name=f"room-import-{job.id}").start()


def _ri_upload(body):
    """ONE file into a room, through the engine's door (`node.upload_asset`:
    HEAD by sha256 first, one streamed PUT or the resumable `uploads`, the
    digest declared and checked) — the Files panel's «Upload». Synchronous."""
    from s3dgraphy.room_import import inventory, node as nodeio
    from s3dgraphy.room_import.errors import RoomError
    node = str(body.get("node") or "").strip().rstrip("/")
    room = str(body.get("room") or "").strip()
    path = os.path.abspath(os.path.expanduser(str(body.get("path") or "")))
    if not node or not room:
        return 400, {"ok": False, "error": "upload wants `node`, `room` and `path`"}
    if not _fs_inside_roots(path):
        return 403, {"ok": False, "error": "outside the folders this bridge serves"}
    if not os.path.isfile(path):
        return 404, {"ok": False, "error": f"not a file: {path}"}
    sha = str(body.get("sha256") or "") or None
    try:
        info = nodeio.upload_asset(node, room, path, sha,
                                   str(body.get("media_type") or "") or inventory.media_type_for(path),
                                   body.get("token") or None)
    except RoomError as exc:
        return int(exc.status or 502), {"ok": False, "error": str(exc)}
    return 200, {"ok": True, "already": bool(info.get("already")), "ref": info.get("ref"),
                 "size": info.get("size"), "url": info.get("url")}


def room_import_post(body):
    """`POST /room-import` → `(status, payload)`. `step`:

    - `plan` — `{node, room, title, token, doc | em_json, base_dirs, dosco_dirs,
      dry_run, pack_tilesets, lot_gap_seconds, lot_min_photos}`: the room
      created (or taken up), the plan made, in a thread → `{job}`;
    - `execute` — `{job, token, per_group, per_batch, per_item, move, lots
      (the keys the person confirmed), visibility, elsewhere}`;
    - `pause` · `resume` · `forget` — `{job}`;
    - `upload` — `{node, room, token, path, sha256, media_type}`: ONE file,
      now (the Files panel), no job.
    """
    step = str(body.get("step") or "plan")
    if step == "upload":
        return _ri_upload(body)
    with _RI_LOCK:
        busy = next((j for j in _RI_JOBS.values() if j.state in ("planning", "running")), None)
        job = _RI_JOBS.get(str(body.get("job") or ""))
    if step == "plan":
        if busy is not None:
            return 409, {"ok": False, "error": f"a room import is running ({busy.id}, {busy.state})"}
        job = _RoomImportJob({k: v for k, v in body.items() if k not in ("token", "doc")})
        with _RI_LOCK:
            for old in [k for k, j in _RI_JOBS.items() if j.state in ("planned", "done", "failed")]:
                _RI_JOBS.pop(old, None)
            _RI_JOBS[job.id] = job
        _ri_start(job, _ri_plan, body)
        return 202, {"ok": True, "job": job.id}
    if job is None:
        return 404, {"ok": False, "error": "no such room import (the bridge was restarted?)"}
    if step == "execute":
        if job.state != "planned" or job.run is None:
            return 409, {"ok": False, "error": f"the room import is {job.state}, not planned"}
        if job.run.get("dry_run"):
            return 409, {"ok": False, "error": "a dry run is not executed: plan it again"}
        job.state = "running"
        _ri_start(job, _ri_execute, body)
        return 202, {"ok": True, "job": job.id}
    if step in ("pause", "resume"):
        (job.go.clear if step == "pause" else job.go.set)()
        return 200, job.view()
    if step == "forget":
        job.go.set()
        with _RI_LOCK:
            if job.state not in ("planning", "running"):
                _RI_JOBS.pop(job.id, None)
        return 200, {"ok": True}
    return 400, {"ok": False, "error": f"unknown step {step!r}"}


def room_import_get(query):
    job = _RI_JOBS.get(str((query.get("job") or [""])[0]))
    if job is None:
        return 404, {"ok": False, "error": "no such room import"}
    try:
        since = int((query.get("since") or ["0"])[0] or 0)
    except ValueError:
        since = 0
    return 200, job.view(since)


def _py_route(handler, route, raw):
    """MICRO-PL15 (W12) · /py/* — Python executed in this process: the
    secret first (em_py.gate: 503 with none configured, 401 a wrong one),
    then the session's routes."""
    import em_py
    refused = em_py.gate(handler.headers.get("Authorization"))
    if refused is not None:
        handler._json(refused[1], refused[0])
        return
    try:
        body = json.loads(raw.decode("utf-8")) if raw else {}
    except Exception as exc:
        handler._fail(400, f"bad JSON: {exc}")
        return
    try:
        status, out = em_py.post(route, body if isinstance(body, dict) else {},
                                 _emjson_maps, _node_field_changes)
    except Exception as exc:  # pragma: no cover — surface to the UI
        import traceback
        traceback.print_exc()
        status, out = 500, {"ok": False, "error": f"python session failed: {exc}"}
    handler._json(out, status)


#: MICRO-FILE-DELLA-STANZA (EMStudio#2) · the GIS files of a ROOM, kept by the
#: bridge by their sha256: a plan another tool uploaded (pyArchInit's GeoJSON,
#: EPSG:3004) lives at `…/v1/rooms/<room>/asset/sha256:<hex>`, an address the
#: bridge cannot read (no file there, and the node answers only to the token).
#: The page fetches the bytes with ITS token and hands them here; the bridge
#: checks them against the sha256 the graph says, keeps them under
#: `<root>/ab/abcdef….<ext>` and reads them with the pipeline of always (the
#: reprojection included). A second opening finds them here: nothing is
#: downloaded again, no temporary file per view, no token ever reaches the bridge.
_GIS_STORE_EXT = {"geojson", "json", "gpkg", "tif", "tiff", "dxf"}
_GIS_STORE_MAX = 1 << 30


def _gis_store_root() -> str:
    return os.path.realpath(os.path.expanduser(
        os.environ.get("EM_GIS_STORE_DIR") or os.path.join("~", ".em_cache", "gis")))


def _in_gis_store(full: str) -> bool:
    root = os.path.normcase(_gis_store_root())
    f = os.path.normcase(_short_path(full))
    return f.startswith(root.rstrip(os.sep) + os.sep)


def _gis_store_route(handler, route, raw):
    """``POST /gis/store?sha256=<hex>&ext=<geojson|gpkg|tif|dxf>``: an empty
    body ASKS (200 {path, cached: true} or 404 {missing: true}); a body is the
    file's bytes, kept when their sha256 is the one named (422 otherwise)."""
    if not handler._fs_gate():
        return
    q = urllib.parse.parse_qs(urllib.parse.urlparse(handler.path).query)
    hexd = (q.get("sha256", [""])[0] or "").strip().lower().split(":")[-1]
    ext = (q.get("ext", [""])[0] or "").strip().lower().lstrip(".")
    if not re.fullmatch(r"[0-9a-f]{64}", hexd):
        handler._json({"ok": False, "error": "sha256 wanted: 64 hexadecimal digits"}, 400)
        return
    if ext not in _GIS_STORE_EXT:
        handler._json({"ok": False, "error": f"not a GIS file the bridge reads from a room: .{ext or '?'} "
                                             f"(it reads {', '.join(sorted(_GIS_STORE_EXT))}; a shapefile "
                                             "is several files and stays on disk)"}, 400)
        return
    dest = os.path.join(_gis_store_root(), hexd[:2], f"{hexd}.{ext}")
    if os.path.isfile(dest):
        handler._json({"ok": True, "path": dest, "cached": True, "bytes": os.path.getsize(dest)})
        return
    if not raw:
        handler._json({"ok": False, "missing": True, "error": "not in the bridge's cache"}, 404)
        return
    if len(raw) > _GIS_STORE_MAX:
        handler._json({"ok": False, "error": "over 1 GB: not kept"}, 413)
        return
    got = hashlib.sha256(raw).hexdigest()
    if got != hexd:
        handler._json({"ok": False, "error": f"the bytes are sha256:{got[:12]}…, the graph says "
                                             f"sha256:{hexd[:12]}…: not kept"}, 422)
        return
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    tmp = f"{dest}.{uuid.uuid4().hex}.part"
    with open(tmp, "wb") as fh:
        fh.write(raw)
    os.replace(tmp, dest)
    handler._json({"ok": True, "path": dest, "cached": False, "bytes": len(raw)})



def _ttl_container(api, doc) -> dict:
    """MICRO-PT150 · ``{"container": <periodizations>}`` for the Turtle of a study
    sent with its periodizations, when this s3Dgraphy takes it (MICRO-CID4: after
    1.6.0.dev251); ``{}`` otherwise, and the study goes out alone as before."""
    import inspect
    if not isinstance(doc.get("graphs"), dict) \
            or "container" not in inspect.signature(api.project_ttl_with_report).parameters:
        return {}
    member = getattr(api.load_container(doc)[0], "periodizations", None)
    return {} if member is None else {"container": member}


def _export_report_header(report) -> str:
    """MICRO-PT144 (EXT2) · the library's ExportReport as a header value: ASCII
    JSON (a header is latin-1), read by the page for «Non portato: …»."""
    try:
        return json.dumps(report.as_dict(), ensure_ascii=True, separators=(",", ":"))
    except Exception:                    # noqa: BLE001 — a report never fails an export
        return "{}"

#: MICRO-PL15 · the table of POST routes: route → fn(handler, route, raw).
#: New routes enter here; the chains of `if` below keep the routes of before.
POST_ROUTES = {r: _py_route for r in ("/py/session", "/py/run", "/py/resume",
                                      "/py/complete", "/py/events", "/py/close",
                                      "/py/history", "/py/plugins", "/py/invoke", "/py/checks",
                                      "/py/plugins/dev", "/py/plugins/reload", "/py/compute")}
POST_ROUTES["/gis/store"] = _gis_store_route


def crowns_answer(body):
    """MICRO-PT88 · ``{doc}`` → ``(status, {ok, crowned: [{work, kinds}]})``:
    the CROWNED works of the document, computed by s3Dgraphy
    (``heritage.crowned_works``: at least one HC10 valuation in force) and the
    natures of the valuations that crown each — what the public Work facet
    draws on the works (the visual rules' ``render_modes.work_crown``).
    Nothing is written. 501 with an s3Dgraphy older than MICRO-PT42."""
    doc = body.get("doc") if isinstance(body, dict) else None
    if not isinstance(doc, dict):
        return 400, {"ok": False, "error": "{doc} wanted: the em.json of the graph"}
    try:
        from s3dgraphy import heritage as HE  # noqa: PLC0415
    except ImportError:
        return 501, {"ok": False, "error": "this s3Dgraphy has no `heritage` (older than MICRO-PT42)"}
    from s3dgraphy import api  # noqa: PLC0415
    graph, _warnings = api.load_emjson(doc)
    out = []
    for c in HE.crowned_works(graph):
        live = set(c["in_force"])
        kinds = sorted({v["kind"] for v in c["valuations"] if v["id"] in live and v.get("kind")})
        out.append({"work": c["work"], "kinds": kinds})
    return 200, {"ok": True, "crowned": out}


def _crowns_route(handler, route, raw):
    try:
        body = json.loads(raw.decode("utf-8")) if raw else {}
    except Exception as exc:
        handler._json({"ok": False, "error": f"invalid JSON body: {exc}"}, 400)
        return
    try:
        status, out = crowns_answer(body)
    except Exception as exc:  # pragma: no cover — surface to the UI
        status, out = 500, {"ok": False, "error": f"crowns failed: {exc}"}
    handler._json(out, status)


POST_ROUTES["/crowns"] = _crowns_route


def _repair_route(handler, route, raw):
    """MICRO-RIP3 · «Repair the file…»: s3Dgraphy's repairer on the bytes the
    page sends (tools/em_repair.py). Writes nothing."""
    import em_repair  # noqa: PLC0415
    em_repair.route(handler, route, raw)


POST_ROUTES["/repair/check"] = _repair_route
POST_ROUTES["/repair/make"] = _repair_route


def work_lives_answer(body):
    """MICRO-PT92 · F4 · ``{doc}`` → ``(status, {ok, lanes, works})``: the
    works of the document IN TIME, for the Work facet's bands — computed by
    s3Dgraphy, nothing here: the lanes are the Matrix's top epochs, newest
    first (``functional_matrix.matrix_lanes``); a work's life is its DECLARED
    one (``functional_units.declared_life``: ``has_first_epoch`` …
    ``survive_in_epoch``, its own dates), else the PROPOSAL from its members
    and sub-works (``functional_relations.proposed_life``), and the lanes it
    meets (``functional_matrix.lanes_of_life``); its members with their home
    lane (``functional_matrix.home_lane``); the crown (``heritage.crowned_works``
    when present). Nothing is written."""
    doc = body.get("doc") if isinstance(body, dict) else None
    if not isinstance(doc, dict):
        return 400, {"ok": False, "error": "{doc} wanted: the em.json of the graph"}
    try:
        from s3dgraphy import functional_matrix as FM  # noqa: PLC0415
        from s3dgraphy import functional_relations as FR  # noqa: PLC0415
        from s3dgraphy import functional_units as FU  # noqa: PLC0415
    except ImportError:
        return 501, {"ok": False, "error": "this s3Dgraphy has no functional units"}
    from s3dgraphy import api  # noqa: PLC0415
    graph, _warnings = api.load_emjson(doc)
    lanes = FM.matrix_lanes(graph)
    intervals = graph.epoch_intervals()
    chron = graph.chronology()
    try:
        from s3dgraphy import heritage as HE  # noqa: PLC0415
        crowned = {c["work"] for c in HE.crowned_works(graph)}
    except Exception:  # an s3Dgraphy older than MICRO-PT42: no crown
        crowned = set()
    works = []
    for fu in FU.functional_units_of(graph):
        fid = fu.node_id
        declared = FU.declared_life(graph, fid, epoch_intervals=intervals)
        span, origin, used = declared, "declared", []
        if declared == (None, None):
            prop = FR.proposed_life(graph, fid, chronology=chron, epoch_intervals=intervals)
            if prop:
                span, origin, used = (prop["life"][0], prop["life"][1]), "proposed", list(prop.get("from") or [])
            else:
                origin = None
        first = [e.edge_target for e in graph.edges if e.edge_source == fid and e.edge_type == "has_first_epoch"]
        survive = [e.edge_target for e in graph.edges if e.edge_source == fid and e.edge_type == "survive_in_epoch"]
        met = FM.lanes_of_life(span, lanes) if span != (None, None) else []
        # a declared epoch that is a lane counts even when the life is open on a side
        for x in first + survive:
            if x in {ln["id"] for ln in lanes} and x not in met:
                met.append(x)
        order = [ln["id"] for ln in lanes]
        met.sort(key=lambda x: order.index(x) if x in order else len(order))
        members = []
        for m in FU.members(graph, fid):
            node = graph.find_node_by_id(m)
            if node is None or FU.is_functional_unit(node):
                continue
            members.append({"id": m, "name": getattr(node, "name", None) or m,
                            "lane": FM.home_lane(graph, m, lanes, chronology=chron)})
        # MICRO-PT96 · the work's evidence (its members', sub-works included), the border's colour
        if hasattr(FU, "work_evidence"):
            evidence = FU.work_evidence(graph, fid)
        else:  # an s3Dgraphy before MICRO-PT96: the same rule from its parts
            evidence = FU.evidence(graph, FU.members(graph, fid, recursive=True))
        works.append({"work": fid, "name": fu.name or fid, "evidence": evidence,
                      "life": [span[0], span[1]], "from": origin, "proposed_from": used,
                      "first": first, "survive": survive, "lanes": met,
                      "children": FU.children(graph, fid), "members": members,
                      "crowned": fid in crowned})
    return 200, {"ok": True, "lanes": lanes, "works": works}


def _work_lives_route(handler, route, raw):
    try:
        body = json.loads(raw.decode("utf-8")) if raw else {}
    except Exception as exc:
        handler._json({"ok": False, "error": f"invalid JSON body: {exc}"}, 400)
        return
    try:
        status, out = work_lives_answer(body)
    except Exception as exc:  # pragma: no cover — surface to the UI
        status, out = 500, {"ok": False, "error": f"work lives failed: {exc}"}
    handler._json(out, status)


POST_ROUTES["/work-lives"] = _work_lives_route


def _places_route(handler, route, raw):
    """MICRO-LF3 · «Dove sono i file» (tools/em_places.py): s3Dgraphy's
    `file_places` / `propose_relinks` / `fixed_version_manifest` on the page's
    document. `/places/where` writes nothing; `/places/pin-file` writes the
    fixed version beside the study (or where asked, its links rebased)."""
    import em_places  # noqa: PLC0415
    em_places.route(handler, route, raw, cloud_fn=_is_cloud_placeholder, with_onedrive=_with_onedrive)


POST_ROUTES["/places/where"] = _places_route
POST_ROUTES["/places/pin-file"] = _places_route
POST_ROUTES["/places/export"] = _places_route


def _takes(fn, **kw):
    """The arguments an older s3Dgraphy does not know are left out."""
    import inspect  # noqa: PLC0415
    known = inspect.signature(fn).parameters
    return {k: v for k, v in kw.items() if v is not None and k in known}


def _notes_route(handler, route, raw):
    """MICRO-PT145 · the working notes: their table in a file, their recovery
    from a GraphML (tools/em_notes.py)."""
    import em_notes  # noqa: PLC0415
    em_notes.route(handler, route, raw)


POST_ROUTES["/notes/export"] = _notes_route
POST_ROUTES["/notes/plan"] = _notes_route
POST_ROUTES["/notes/recover"] = _notes_route


def _simulation_route(handler, route, raw):
    """MICRO-PT146 · the pieces of the simulation of an event (tools/em_simulation.py)."""
    import em_simulation  # noqa: PLC0415
    em_simulation.route(handler, route, raw)


POST_ROUTES["/simulation/pieces"] = _simulation_route


def _undeclared_route(handler, route, raw):
    """MICRO-PYA4 · the keys of node.data nobody declares (tools/em_undeclared.py). Writes nothing."""
    import em_undeclared  # noqa: PLC0415
    em_undeclared.route(handler, route, raw, _emjson_maps, _node_field_changes)


POST_ROUTES["/undeclared/list"] = _undeclared_route
POST_ROUTES["/undeclared/remove"] = _undeclared_route
POST_ROUTES["/undeclared/move"] = _undeclared_route   # MICRO-PYA8


def _training_route(handler, route, raw):
    """MICRO-PT61 · the training of EMStudio: ``/training/open`` reads a
    ``.emtraining`` package (its bytes, or ``{url}``), ``/training/check`` asks
    s3Dgraphy the seven conditions of a step (tools/em_training.py)."""
    import em_training

    def fetch(url: str) -> bytes:
        return em_training.fetch_package(url, opener=em_net.urlopen)

    def resolve(pid: str):
        import urllib.request
        # MICRO-PT110 · {id}: the path of em-training's catalogue online, its sha256 checked
        req = urllib.request.Request(em_training.CATALOGUE_URL, headers={"User-Agent": "EMStudio-training"})
        with em_net.urlopen(req, timeout=20) as res:
            cat = json.loads(res.read(2 * 1024 * 1024).decode("utf-8"))
        e = em_training.entry_of(cat, pid)
        if not e or not e.get("url"):
            return None
        return fetch(str(e["url"])), e.get("sha256")

    em_training.route(handler, route, raw, fetch=fetch, resolve=resolve)


POST_ROUTES["/training/open"] = _training_route
POST_ROUTES["/training/check"] = _training_route
# MICRO-MF01 · the routes of the functions under embargo live in em_py_lab,
# which the community sidecar does not contain: there they do not exist (404)
try:
    import em_py_lab as _em_py_lab  # noqa: E402 — absent from the community sidecar
    POST_ROUTES.update(getattr(_em_py_lab, "POST_ROUTES", {}))
except ImportError:
    pass


def make_handler(api):
    class Handler(BaseHTTPRequestHandler):
        def send_error(self, code, message=None, explain=None):
            """DEV30 U9 · an unknown route answers JSON, WITH the CORS headers.

            The stock `send_error` writes an HTML page and no
            `Access-Control-Allow-Origin`, so a page on another origin (the
            desktop's `tauri://localhost`) never sees the 404: WebKit rejects the
            fetch with «Load failed» and the reason is lost. Measured on the
            desktop dev.15: «Read a SHIFT.txt…» against a bridge without
            /read-shift said exactly that."""
            body = json.dumps({"ok": False, "error": message or "error",
                               "bridge_level": BRIDGE_LEVEL}).encode()
            self.send_response(code, message)
            self._cors()
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Connection", "close")
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)

        # Per-process id → S3 object_key map, populated by /ingest-s3 so a
        # later /presign can accept the stable {id} (transport-layer convenience;
        # callers may also presign an {object_key} directly, statelessly).
        _s3_keys: dict = {}

        # Quieter, dev-friendly logging.
        def log_message(self, fmt, *args):
            sys.stderr.write("  [bridge] " + (fmt % args) + "\n")

        # ── who may talk to this bridge ─────────────────────────────────
        #
        # The bridge listens on loopback with no auth, which was tolerable while
        # it only transformed documents. Since S3 it can hold an API key in
        # memory, and `Access-Control-Allow-Origin: *` meant any page you
        # happened to have open could spend that key, or overwrite it.
        #
        # A browser sets `Origin` itself and a page cannot forge it, so checking
        # it is enough to keep other sites out. Requests with NO Origin — curl,
        # the CLI, anything not a browser — still pass: they are not the threat,
        # and blocking them would break every local tool for nothing.

        def _origin_allowed(self, origin):
            if origin in _ALLOWED_EXTRA_ORIGINS:
                return True
            # Tauri's own protocol: the packaged desktop app serves from
            # `tauri://localhost` (macOS/Linux) or `http://tauri.localhost`
            # (Windows), NOT from an http://localhost port. Leaving these out
            # would have blocked the desktop app on the first packaged build,
            # while the dev flow kept working — the exact shape of bug that
            # ships.
            if origin in ("tauri://localhost", "http://tauri.localhost",
                          "https://tauri.localhost"):
                return True
            try:
                parsed = urllib.parse.urlparse(origin)
            except ValueError:
                return False
            return (parsed.scheme in ("http", "https")
                    and parsed.hostname in ("localhost", "127.0.0.1", "::1"))

        def _gate(self):
            """False → the request was refused and answered; stop handling it.

            `Origin: null` is refused deliberately. It is what a `file://` page
            sends — and also what a sandboxed iframe on any site sends, so
            allowing it would hand the key back to the thing this gate exists to
            stop. Serve the frontend over http://localhost instead, or name the
            origin in EM_BRIDGE_ALLOW_ORIGIN.
            """
            origin = self.headers.get("Origin")
            if origin is None or self._origin_allowed(origin):
                return True
            # The refused value is NOT echoed — not in the body, not in a log
            # line. It is attacker-controlled text and this message is read by
            # a human.
            self._fail(403, "origin not allowed: em-bridge answers only the "
                            "local EMStudio (localhost, or the desktop app). "
                            "Serve the frontend from http://localhost, or set "
                            "EM_BRIDGE_ALLOW_ORIGIN.")
            return False

        def _llm_write_gate(self):
            """MICRO-PT119 · who may change the model's key, address or node.

            The Origin gate keeps other SITES out, but it lets in a page served
            by another port of localhost and a program with no Origin. When this
            bridge has the secret the desktop shell gives it (EM_BRIDGE_TOKEN,
            as every /py/* route), writing the key, the address of the model or
            the node asks for it too. A bridge with no secret (started by hand,
            the browser's development) keeps the Origin gate alone: it has no
            other way to tell its own page from another local one.
            """
            try:
                import em_py
            except Exception:  # noqa: BLE001
                return True
            if not em_py.has_token():
                return True
            refused = em_py.gate(self.headers.get("Authorization"))
            if refused is None:
                return True
            status, body = refused
            self._json(body, status)
            return False

        def _fs_gate(self):
            """The STRICTER gate for `/fs/*`: these routes read the disk.

            The ordinary `_gate` lets a request with NO `Origin` through, because
            curl and the CLI send none and they are local processes that could
            read the file anyway. That reasoning does not hold here, and the hole
            it leaves is concrete: `<img src="http://127.0.0.1:8765/fs/file?…">`
            on any page in the same browser is a no-cors request — it carries NO
            Origin at all — and before this it was served. The page could not
            READ the pixels back, but a folder of real excavation data is not
            something to hand out on the strength of that.

            So: an Origin in the allowlist, or `Sec-Fetch-Site: same-origin`.
            The second header is the one that actually catches the attack: every
            modern browser sends it on every request, `no-cors` included, and it
            says `cross-site` precisely in the case that matters. A caller with
            neither header (curl, the CLI) is refused too — the prompt asks for
            it, and a rule that is easy to state ("/fs needs an origin") is
            easier to keep than one with an exception for the tools we happen to
            use.

            Only `/fs/*` is tightened. The other routes keep the old rule on
            purpose: the desktop sidecar and the CLI call them without an Origin,
            and breaking that to close a hole that is not there would be a
            regression paid for nothing.
            """
            origin = self.headers.get("Origin")
            if origin is not None:
                if self._origin_allowed(origin):
                    return True
                self._fail(403, "origin not allowed for /fs")
                return False
            site = (self.headers.get("Sec-Fetch-Site") or "").lower()
            if site == "same-origin":
                return True
            self._fail(403, "the /fs routes need an allowed Origin (or a "
                            "same-origin request): they read the disk, and a "
                            "cross-origin fetch with no Origin is exactly what "
                            "this refuses. Call them from the local EMStudio, "
                            "or send Origin: http://localhost:<port>.")
            return False

        def _cors(self):
            # Reflect the caller's origin instead of `*`, so the browser only
            # ever hands a response to the origin we vetted. `Vary: Origin`
            # keeps a cache from serving one origin's response to another.
            origin = self.headers.get("Origin")
            if origin and self._origin_allowed(origin):
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            # `X-EM-Filename` rides with a staged upload (/fs/stage). A custom
            # header makes the request non-simple, so the browser sends a
            # PREFLIGHT first — and a preflight that does not list the header
            # fails the real request before it leaves. Measured: the staging call
            # died in the browser with a bare network error while the same call
            # from curl worked, which is exactly what an unlisted header looks
            # like from the page's side.
            # RISORSA-FILE · `Range` (a .3tz read from its end, then each tile at
            # its offset) and the headers a partial answer is read by.
            # MICRO-SPAZIO-3D · `X-EM-Path` / `X-EM-Overwrite` ride with /fs/write
            # MICRO-OTTIMIZZA-3 · the conditionals a page may set itself
            self.send_header("Access-Control-Allow-Headers",
                             "Content-Type, X-EM-Filename, Range, X-EM-Path, X-EM-Overwrite, "
                             "If-None-Match, If-Modified-Since, If-Range, Authorization")
            # MICRO-PERCORSI-WINDOWS · `X-EM-File: cloud-only` (a placeholder)
            # MICRO-OTTIMIZZA-3 · `ETag`: the tile cache's key of an archive
            self.send_header("Access-Control-Expose-Headers",
                             "Content-Range, Accept-Ranges, Content-Length, X-EM-File, X-EM-Tile, "
                             "ETag, Last-Modified, X-EM-Thumb, X-EM-Export-Report")

        def do_OPTIONS(self):
            if not self._gate():
                return
            self.send_response(204)
            self._cors()
            self.end_headers()

        def do_GET(self, body=True):
            if not self._gate():
                return
            parsed = urllib.parse.urlparse(self.path)
            route = parsed.path.rstrip("/")
            if route == "/health":
                # the SCOPE travels with the health probe: "can this bridge see
                # my whole disk?" must be answerable without reading its argv
                # DEV30 U9 · …and WHICH bridge this is. Measured on 2 Oct: the
                # desktop dev.15 talked to a `./dev.sh` bridge started the night
                # before /read-shift existed, and the page could not tell. The
                # level says what routes it has, `s3dgraphy` which library it
                # imported (the working tree in dev: `--s3dgraphy` / the sibling
                # checkout go first on sys.path), `started_at` since when.
                body = json.dumps({"ok": True, "service": "em_bridge",
                                   "fs_scope": _fs_scope(),
                                   "bridge_level": BRIDGE_LEVEL,
                                   "started_at": _STARTED_AT,
                                   "pid": os.getpid(),
                                   "sidecar": _SIDECAR["sidecar"],
                                   "parent_pid": _SIDECAR["parent_pid"],
                                   # MICRO-BRIDGE-CERTIFICATI · where its HTTPS trust comes from
                                   "tls_ca": "certifi" if em_net.ca_file() else "system",
                                   "s3dgraphy": _s3dgraphy_identity(),
                                   # MICRO-TIL03 · the process that loads whole graphs
                                   # (/geometry-summary), none = inline
                                   "graph_worker": em_graphwork.worker_pid(),
                                   # MICRO-PL15 · the Python routes are open only with a secret
                                   "py": {"secret": _py_secret()}}).encode()
                self.send_response(200)
                self._cors()
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            elif route == "/room-import":
                # MICRO-PORTA-IN-STANZA-DAL-MOTORE · a room import's lines, bytes,
                # plan and report, read at intervals by the page
                status, payload = room_import_get(urllib.parse.parse_qs(parsed.query))
                self._json(payload, status)
            elif route == "/py/layer-image":
                # MICRO-GEO11 · a picture of a plugin's layer of the Space
                # (space.layer@1): only from plugins-data/<id>/, the secret first
                self._py_layer_image(parsed)
            elif route == "/llm-key-status":
                self._llm_key_status()
            elif route == "/llm-endpoint":
                # MICRO-AI1 · the OpenAI-compatible address this process holds
                self._llm_endpoint(None)
            elif route == "/llm-models":
                # MICRO-AI2 · the models that are there, asked here so the
                # key never leaves the bridge
                self._llm_models(urllib.parse.parse_qs(parsed.query))
            elif route.startswith("/vocab/"):
                # MICRO-U · the vocabularies installed on this machine (em_vocab)
                import em_vocab
                status, payload = em_vocab.get(route, urllib.parse.parse_qs(parsed.query))
                self._json(payload, status)
            elif route.startswith(("/extensions/", "/profiles/")):
                # MICRO-PL09 (W6) · the extensions of this machine and the
                # packages' overlay (em_extensions over s3dgraphy.extensions)
                import em_extensions
                status, payload = em_extensions.get(route, urllib.parse.parse_qs(parsed.query))
                self._json(payload, status)
            elif route == "/resolve-authority":
                q = urllib.parse.parse_qs(parsed.query)
                self._resolve_authority(
                    (q.get("term") or [""])[0], (q.get("facet") or [""])[0])
            elif route == "/orcid-name":
                # MICRO-PT50 · the name of an ORCID iD for the dashboard of a
                # study: offline first (the local authorities' cache), the
                # public registry once; no name = the page keeps the iD
                # MICRO-PT51 · the registry only with «Consenti l'accesso in
                # rete» (Strumenti ▸ Estensioni, off by default): off = the
                # cache alone, else the bare iD, without an error
                q = urllib.parse.parse_qs(parsed.query)
                self._json(_orcid_name_for((q.get("orcid") or [""])[0]))
            elif route == "/web-meta":
                q = urllib.parse.parse_qs(parsed.query)
                self._web_meta((q.get("url") or [""])[0])
            elif route == "/blender":
                # MICRO-OTTIMIZZA-3 · the Blenders found, the one used, its last probe
                import em_blender as BL
                self._json(BL.state())
            elif route == "/blend/session":
                # MICRO-BLEND-OFFICINA-1 · is this .blend open in a Blender, with
                # unsaved changes? who may save it (``blend_folder.save_rule``)
                if not self._fs_gate():
                    return
                q = urllib.parse.parse_qs(parsed.query)
                blend, err = self._blend_of({"blend": (q.get("path") or [""])[0]})
                if err:
                    self._fail(400, err)
                    return
                from s3dgraphy.resources import blend_folder as BF
                self._json({"ok": True, **BF.session_state(blend)})
            elif route == "/optimize/profiles":
                # MICRO-PREPARA-DIAGNOSI · s3Dgraphy's table, the one EM Tools reads
                try:
                    from s3dgraphy.resources import use_profiles as UP
                except ImportError as exc:
                    self._fail(501, f"this s3dgraphy has no profiles of use: {exc}")
                    return
                self._json({"ok": True, "profiles": UP.profiles(),
                            "engines": {k: {kk: list(vv) for kk, vv in v.items()}
                                        for k, v in UP.ENGINE_CAN.items()}})
            elif route == "/optimize/versions":
                if not self._fs_gate():
                    return
                q = urllib.parse.parse_qs(parsed.query)
                status, payload = self._optimize_versions((q.get("folder") or [""])[0],
                                                          (q.get("model") or [""])[0])
                self._json(payload, status)
            elif route == "/addons":
                # MICRO-OTTIMIZZA-1 · the add-ons: what is pinned, what is here
                import em_optimize as O
                self._json({"ok": True, "addons": O.all_addons(), "platform": O.platform_key(),
                            "folder": str(O.addons_dir()), "machine": O.machine()})
            elif route == "/fs/hydrate":
                # MICRO-TESTATA-CLOUD · where a «Scarica e misura» is
                if not self._fs_gate():
                    return
                q = urllib.parse.parse_qs(parsed.query)
                job = _HYDRATE.get((q.get("token") or [""])[0])
                if job is None:
                    self._fail(404, "no such download (the bridge was restarted?)")
                    return
                self._json({"ok": True, **{k: v for k, v in job.items() if k != "cancel"},
                            "cancelled": job["cancel"]})
            elif route == "/assets/progress":
                # MICRO-ARCHIVE-ASSET-2 · where a POST /assets/list is
                q = urllib.parse.parse_qs(parsed.query)
                tok = (q.get("token") or [""])[0]
                if tok:
                    _ASSET_SEEN[tok] = time.time()
                    for k in [k for k, v in _ASSET_SEEN.items() if time.time() - v > 600]:
                        _ASSET_SEEN.pop(k, None)
                self._json({"ok": True, **(_ASSET_PROGRESS.get(tok) or {"phase": "", "n": 0, "total": 0})})
            elif route == "/jobs/scheduler":
                # MICRO-CODA-MULTICORE · the scheduler: per tool, the cores and
                # memory in use against the ceiling, who waits and why
                import em_optimize as O
                self._json(O.SCHED.view())
            elif route == "/jobs":
                # MICRO-OTTIMIZZA-1 · one job (its new lines since N), or them all
                import em_optimize as O
                q = urllib.parse.parse_qs(parsed.query)
                jid = (q.get("id") or [""])[0]
                if not jid:
                    self._json({"ok": True, "jobs": O.listing(), "scheduler": O.SCHED.view()})
                else:
                    job = O.get(jid)
                    if job is None:
                        self._fail(404, "no such job (the bridge was restarted?)")
                    else:
                        try:
                            since = int((q.get("since") or ["0"])[0] or 0)
                        except ValueError:
                            since = 0
                        self._json(job.view(since))
            elif route == "/fs/list":
                if not self._fs_gate():
                    return
                q = urllib.parse.parse_qs(parsed.query)
                self._fs_list((q.get("path") or [""])[0])
            elif route == "/fs/file":
                if not self._fs_gate():
                    return
                q = urllib.parse.parse_qs(parsed.query)
                self._fs_file((q.get("path") or [""])[0], body=body)
            elif route.startswith("/fs/at/"):
                # MICRO-3DTILES · the same bytes as /fs/file, the path IN the
                # URL's path, so what a file names relatively resolves beside
                # it (a tileset's tiles, a .gltf's .bin)
                if not self._fs_gate():
                    return
                self._fs_file(_fs_at_path(parsed.path), body=body)
            elif route == "/master/mark":
                # MICRO-TIMBRA-MASTER p.1 · the sign of a master file — «master
                # not stamped · very high resolution» — asked of s3Dgraphy
                # (resources.master_stamp), never decided here
                if not self._fs_gate():
                    return
                q = urllib.parse.parse_qs(parsed.query)
                self._master_mark((q.get("path") or [""])[0], (q.get("tier") or [""])[0] or None,
                                  (q.get("kind") or [""])[0] or None)
            elif route == "/fs/checksum":
                if not self._fs_gate():
                    return
                q = urllib.parse.parse_qs(parsed.query)
                self._fs_checksum((q.get("path") or [""])[0])
            elif route == "/fs/thumb":
                # MICRO-FOTO-DOCUMENTI-BBOX B2.6 · the thumbnail of a picture
                # from the cache SHARED with EM Tools (~/.em_cache/thumbs or
                # EM_THUMBS_DIR, keyed by sha256, PNG fitted in 256 px), made
                # there when missing — never in the project
                if not self._fs_gate():
                    return
                q = urllib.parse.parse_qs(parsed.query)
                self._fs_thumb((q.get("path") or [""])[0], (q.get("sha256") or [""])[0])
            elif route == "/fs/places":
                # WHERE A PICKER STARTS — Home and its folders, the volumes, and
                # the served roots as bookmarks. The same sidebar Blender's File
                # View has, computed from the machine instead of configured.
                if not self._fs_gate():
                    return
                self._json({"ok": True, "scope": _fs_scope(),
                            "places": _fs_places(),
                            "bookmarks": [
                                {"label": os.path.basename(r) or r, "path": r,
                                 "kind": "bookmark", "served": True}
                                for r in _FS_ROOTS]})
            elif route.startswith("/tiles/") or route.startswith("/geo/"):
                # MICRO-GEOGLOBO · the globe's tiles and rasters (`em_geotiles`)
                if not self._fs_gate():
                    return
                self._geo_get(parsed, route, body=body)
            elif route == "/gis/inspect":
                # MICRO-GIS-BASE · what a GIS file is: format, CRS from the file, bbox (+ WGS 84)
                if not self._fs_gate():
                    return
                q = urllib.parse.parse_qs(parsed.query)
                path = self._geo_inside((q.get("path") or [""])[0])
                if not path or not os.path.exists(_long_path(path)):
                    self._fail(404, "no such file (or outside the served roots)")
                    return
                try:
                    from s3dgraphy.gis import inspect_layer
                except ImportError as exc:
                    self._fail(501, f"this s3dgraphy has no gis.inspect_layer (MICRO-GIS-BASE): {exc}")
                    return
                try:
                    ins = inspect_layer(path, layer=(q.get("layer") or [None])[0] or None,
                                        z_field=(q.get("z_field") or [None])[0] or None)
                except Exception as exc:  # noqa: BLE001 — a file it cannot read is said
                    self._json({"ok": False, "error": f"{type(exc).__name__}: {exc}"}, 422)
                    return
                self._json({"ok": True, **ins})
            elif route == "/machine/memory":
                # MICRO-MEMORIA-SESSIONE p.1 · the guard of memory: what this
                # machine has in all and free now, before a page loads a model
                import em_optimize as O
                self._json({"ok": True, "total_mb": O.memory_total_mb(),
                            "available_mb": O.memory_available_mb()})
            elif route == "/bucket/list":
                # MICRO-F-BUCKET-E-TILESET p.1 · Archive ▸ Files ▸ Bucket: what the
                # bucket the bridge is configured with holds (the S3_* environment,
                # the same Heriverse uses — no secret travels: the bucket, the
                # endpoint, the prefix only), one level a page, or a search by name
                if not self._fs_gate():
                    return
                self._json(_bucket_list(urllib.parse.parse_qs(parsed.query)))
            elif route == "/fs/roots":
                if not self._fs_gate():
                    return
                self._json({"ok": True, "roots": _FS_ROOTS,
                            "persisted": _fs_roots_persisted(),
                            "suspended": _fs_roots_suspended()})
            else:
                self.send_error(404, "unknown endpoint")

        def do_HEAD(self):
            # `curl -I` is how anyone checks a byte route, and a handler that
            # answers GET but 501s HEAD makes the route look broken when it is
            # not. Only the byte route is served headers-only: replying to HEAD
            # from the JSON routes would leave a body in the socket that the
            # client is entitled to ignore, and a keep-alive connection would
            # then read it as the NEXT response.
            if not self._gate():
                return
            parsed = urllib.parse.urlparse(self.path)
            if parsed.path.rstrip("/") == "/fs/file":
                if not self._fs_gate():
                    return
                q = urllib.parse.parse_qs(parsed.query)
                self._fs_file((q.get("path") or [""])[0], body=False)
            elif parsed.path.startswith("/fs/at/"):
                if not self._fs_gate():
                    return
                self._fs_file(_fs_at_path(parsed.path), body=False)
            elif parsed.path.startswith("/tiles/archive/"):
                if not self._fs_gate():
                    return
                self._fs_file(_fs_at_path("/fs/at/" + parsed.path[len("/tiles/archive/"):]), body=False)
            else:
                self.send_error(405, "HEAD is served only for /fs/file and /fs/at/")

        def do_POST(self):
            if not self._gate():
                return
            route = urllib.parse.urlparse(self.path).path.rstrip("/")
            length = int(self.headers.get("Content-Length", 0))
            raw = self.rfile.read(length) if length else b""
            # MICRO-PL15 (W12) · the TABLE of routes, consulted before the
            # chains of `if` (the start of the migration G11/G15 ask for; the
            # routes of before stay where they are)
            entry = POST_ROUTES.get(route)
            if entry is not None:
                entry(self, route, raw)
                return
            if route == "/graphml":
                self._export_graphml(raw)
            elif route == "/import-graphml":
                self._import_graphml(raw)
            elif route == "/export-ttl":
                self._export_ttl(raw)
            elif route == "/chronology":
                self._chronology(raw)
            elif route in ("/obliteration", "/visibility"):
                self._obliteration(raw)
            elif route == "/proxy-status":
                try:
                    _pbody = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception:                    # noqa: BLE001 — the route says it
                    _pbody = {}
                with self._ai_consent(route, _pbody if isinstance(_pbody, dict) else {}):   # MICRO-PT101
                    self._proxy_status(raw)
            elif route.startswith("/vocab/"):
                # MICRO-U · install, remove, fetch locally (em_vocab)
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"bad JSON: {exc}")
                    return
                import em_vocab
                status, out = em_vocab.post(route, body if isinstance(body, dict) else {})
                self._json(out, status)
            elif route.startswith("/pose/"):
                # MICRO-PL10 (W7) · an extractor of a package placed on a model,
                # a landmark set's points one by one, the declared combiners:
                # the library writes (em_pose), the page applies the delta
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"bad JSON: {exc}")
                    return
                import em_pose
                try:
                    status, out = em_pose.post(route, body if isinstance(body, dict) else {},
                                               _emjson_maps, _node_field_changes)
                except Exception as exc:  # pragma: no cover — surface to the UI
                    import traceback
                    traceback.print_exc()
                    status, out = 500, {"ok": False, "error": f"pose failed: {exc}"}
                self._json(out, status)
            elif route.startswith(("/extensions/", "/profiles/")):
                # MICRO-PL09 (W6) · preview, install by parts, enable, remove;
                # the overlay of a document (em_extensions)
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"bad JSON: {exc}")
                    return
                import em_extensions
                status, out = em_extensions.post(route, body if isinstance(body, dict) else {})
                self._json(out, status)
            elif route == "/sheet/render":
                # MICRO-G-SCHEDE · the A4 of a sheet: stratigraph-templates'
                # renderer on the compiled definition the page vendors
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"bad JSON: {exc}")
                    return
                import em_sheet
                status, out = em_sheet.render_sheet(body if isinstance(body, dict) else {})
                self._json(out, status)
            elif route == "/geometry-proxies":
                # P1 · bind proxy files to units, each chain written by the
                # library (`api.create_geometry_proxy`) and sent back as a DELTA
                self._geometry_proxies(raw)
            elif route == "/geometry-summary":
                # SPAZIO · what of the graph's 3D can be fetched, asked of the
                # library that owns the rule (`store_backed.geometry_summary`)
                self._geometry_summary(raw)
            elif route == "/validate":
                # DEV30 D6 · the library's own warnings on the document the
                # editor holds (`api.validate`): «license name and type
                # disagree», «download without origin», «georeferenced only by
                # camera GPS» and whatever s3Dgraphy adds — read here, never
                # rewritten in TypeScript
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                    doc = body.get("doc") if isinstance(body, dict) and "doc" in body else body
                    graph, load_warnings = api.load_emjson(doc)
                    out = api.validate(graph)
                    self._json({"ok": True, "warnings": list(out.get("warnings") or []),
                                "issues": list(out.get("issues") or []),
                                "info": list(out.get("info") or []),
                                # MICRO-PT153 · null: this library has no records
                                "records": out.get("records"),
                                "load_warnings": list(load_warnings or []),
                                # FONTE · the same diagnostics as records
                                "reasoning": reasoning_records(graph),
                                # MICRO-PT98 · the changed_from drawn the other
                                # way, a proposal to turn the arrow (the page
                                # turns it as one undo step when asked)
                                "chain_reversed": chain_reversed_records(graph)})
                except Exception as exc:  # pragma: no cover — surface to the UI
                    self._fail(400, f"validate failed: {exc}")
            elif route == "/property-source":
                # FONTE · {doc, op, args} → {result, delta}: who leans on a
                # node, the cascade, the two cures of two undeclared owners —
                # the library's rules (`property_source_op`), never TypeScript
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                    self._json({"ok": True, **property_source_op(
                        body.get("doc") or {}, str(body.get("op") or ""), body.get("args") or {})})
                except (ValueError, KeyError) as exc:
                    self._fail(400, f"property-source: {exc}")
                except Exception as exc:  # pragma: no cover — surface to the UI
                    import traceback
                    traceback.print_exc()
                    self._fail(500, f"property-source failed: {exc}")
            elif route == "/narrative-report":
                # COLLEGARE · the coverage the Index shows, asked of the library
                # that owns the rules (`s3dgraphy.narrative.query`): derived now,
                # from the document the client sends, never stored.
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                    doc = body.get("doc") if isinstance(body, dict) and "doc" in body else body
                    graph, _warnings = api.load_emjson(doc)
                    self._json({"ok": True, **api.narrative_report(graph)})
                except Exception as exc:  # pragma: no cover — surface to the UI
                    self._fail(500, f"narrative report failed: {exc}")
            elif route == "/export-narrative":
                self._export_narrative(raw, urllib.parse.parse_qs(
                    urllib.parse.urlparse(self.path).query))
            elif route == "/resolve-authority":
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                self._resolve_authority(body.get("term", ""), body.get("facet", ""))
            elif route in ("/scan-resources", "/list-resources", "/resolve-resource"):
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                self._resources(route, body)
            elif route == "/fs/roots":
                if not self._fs_gate():
                    return
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                self._fs_roots_edit(body)
            elif route == "/fs/hydrate":
                # MICRO-TESTATA-CLOUD · «Scarica e misura»: {paths, plan: true}
                # says which are in the cloud and how many MB (a stat); {paths}
                # downloads them (a thread, by token); {cancel: token} stops
                if not self._fs_gate():
                    return
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                body = body if isinstance(body, dict) else {}
                if body.get("cancel"):
                    job = _HYDRATE.get(str(body["cancel"]))
                    if job is not None:
                        job["cancel"] = True
                    self._json({"ok": job is not None})
                    return
                asked = [str(x) for x in (body.get("paths") or []) if isinstance(x, str)][:20000]
                inside = [p for p in asked
                          if _fs_inside_roots(_short_path(os.path.realpath(_long_path(os.path.expanduser(p)))))]
                plan = _hydrate_plan(inside)
                plan["outside"] = len(asked) - len(inside)
                if body.get("plan"):
                    self._json({"ok": True, **plan})
                    return
                import threading
                import uuid
                token = uuid.uuid4().hex[:12]
                _HYDRATE[token] = {"state": "running", "n": 0, "total": plan["n"], "bytes": 0,
                                   "bytes_total": plan["bytes"], "current": "", "errors": [],
                                   "done_paths": [], "cancel": False}
                threading.Thread(target=_hydrate_run, args=(token, plan["files"]), daemon=True).start()
                self._json({"ok": True, "token": token, **plan})
            elif route in ("/fs/doc", "/fs/probe", "/fs/onedrive", "/fs/collect"):
                # MICRO-PERCORSI-WINDOWS · the open document's folders, and the
                # state of its files (there, online only, missing)
                if not self._fs_gate():
                    return
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                if route == "/fs/onedrive":
                    names = [str(x) for x in (body.get("names") or []) if isinstance(x, str)][:50]
                    self._json({"ok": True, "candidates": _onedrive_candidates(names)})
                    return
                if route == "/fs/collect":
                    # MICRO-WINDOWS-MODELLI p.5 · the study's folder must be one
                    # this bridge serves (the open em.json's, `/fs/doc`)
                    root = _short_path(os.path.realpath(_long_path(os.path.expanduser(str(body.get("root") or "")))))
                    if not root or not os.path.isdir(_long_path(root)) or not _fs_inside_roots(root) or _is_whole_disk(root):
                        self._fail(403, "the study's folder is not one this bridge serves")
                        return
                    items = [x for x in (body.get("items") or []) if isinstance(x, dict)][:5000]
                    self._json(_collect(root, items, run=bool(body.get("run"))))
                    return
                (self._fs_doc if route == "/fs/doc" else self._fs_probe)(body)
            elif route.startswith("/tiles/") or route.startswith("/geo/"):
                # MICRO-GEOGLOBO · extract, globe minimum, cache, site frame, raster import
                if not self._fs_gate():
                    return
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                self._geo_post(route, body if isinstance(body, dict) else {})
            elif route == "/annotate":
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                self._annotate(body)
            elif route in ("/files-state", "/files-find-moved", "/bucket-check", "/bucket-promote",
                           "/files-free-plan", "/files-free-local", "/project-new", "/project-reorder",
                           "/project-tree", "/file-reveal", "/file-keep", "/nodes", "/node/personal"):
                # R1/R2/C1 (E.D., 4 Oct 2026) · where each file is, with
                # s3dgraphy's ONE resolver; the standard tree of a project
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                try:
                    self._json(_files_route(route, body))
                except (ValueError, FileExistsError, PermissionError) as exc:
                    self._fail(400, str(exc))
                except Exception as exc:  # noqa: BLE001
                    self._fail(500, f"{type(exc).__name__}: {exc}")
            elif route == "/resource-preview":
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                self._resource_preview(body)
            elif route == "/reproject":
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                self._reproject(body)
            elif route == "/read-shift":
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                self._read_shift(body)
            elif route == "/georeference-scene":
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                self._georeference_scene(body)
            elif route in ("/ingest-s3", "/presign"):
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                self._s3(route, body)
            elif route == "/generate-narrative-draft":
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                with self._ai_consent(route, body):     # MICRO-PT101
                    self._generate_narrative_draft(body)
            elif route == "/propose-reading":
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                with self._ai_consent(route, body):     # MICRO-PT101
                    self._propose_reading(body)
            elif route == "/propose-translation":
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                with self._ai_consent(route, body):     # MICRO-PT101
                    self._propose_translation(body)
            elif route == "/place-reading":
                # LUOGO · a reading's place, and for a point, a line or a
                # polyline its glb WRITTEN in the project: it touches the disk,
                # so the stricter gate of /fs applies
                if not self._fs_gate():
                    return
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                self._place_reading(body)
            elif route in ("/stratiminer-prompt", "/stratiminer-extract",
                           "/import-em-data"):
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                with self._ai_consent(route, body):     # MICRO-PT101
                    self._stratiminer(route, body)
            elif route in ("/set-llm-key", "/clear-llm-key"):
                if not self._llm_write_gate():
                    return
                self._llm_key_write(route, raw)
            elif route == "/set-llm-endpoint":
                if not self._llm_write_gate():
                    return
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception:
                    self._fail(400, "invalid JSON body")
                    return
                self._llm_endpoint(body if isinstance(body, dict) else {})
            elif route == "/ai-consent/no":
                # MICRO-PT101 · the person said «Cancel» in the page's window:
                # the no is written in the local receipts (it opens nothing)
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception:
                    self._fail(400, "invalid JSON body")
                    return
                self._ai_consent_no(body if isinstance(body, dict) else {})
            elif route == "/set-llm-node":
                # MICRO-AI2 · the node's address and the person's token, in memory
                if not self._llm_write_gate():
                    return
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception:
                    self._fail(400, "invalid JSON body")
                    return
                self._llm_node(body if isinstance(body, dict) else {})
            elif route in ("/detach-dtc", "/inject-dtc", "/bake-dtc"):
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                self._dtc(route, body)
            elif route == "/fs/write":
                # MICRO-SPAZIO-3D · a sketched proxy's glb beside the em.json
                # (`proxies/<unit>.glb`, EM Tools' rule): the bytes to a path
                # INSIDE the served roots, never over an existing file unless
                # asked (`X-EM-Overwrite: 1`)
                if not self._fs_gate():
                    return
                self._fs_write(raw)
            elif route == "/fs/move":
                # MICRO-PX10 · a proxy file moved when the graph's code changes
                # (proxies/<old>/x.glb → proxies/<new>/x.glb): both paths INSIDE
                # the served roots, never over a file that is there
                if not self._fs_gate():
                    return
                self._fs_move(raw)
            elif route == "/fs/stage":
                # THE OS DIALOG'S OTHER HALF. A browser file input opens the
                # system picker — which reaches every corner of the machine —
                # and then hands back BYTES and a name, never a location. So the
                # bytes are staged here and the caller gets the one thing it
                # needs: a real path, inside a folder this bridge already serves.
                if not self._fs_gate():
                    return
                self._fs_stage(raw)
            elif route == "/stamp/identity":
                # DTCEMS1 · how strong an identity is — `verifiable` /
                # `comparable` / `unknown`. The rule lives in s3Dgraphy and is
                # ASKED: a second implementation in TypeScript would be two
                # sources for one fact, and for this fact above all, because an
                # interface that writes «verified» where the library says
                # `comparable` is lying on somebody else's behalf.
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                self._stamp_identity(body)
            elif route == "/stamp/photogrammetry-chain":
                # MICRO-TIMBRA-MASTER p.2 · the whole photogrammetric chain of a
                # Metashape project, one stamp per step (s3Dgraphy's
                # importer.metashape_chain): the plan, or the stamps written
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                self._photogrammetry_chain(body)
            elif route == "/stamp/emit":
                # DTCEMS2 · COMPORRE UN PASSO E TIMBRARLO. Tutto il lavoro lo fa
                # s3Dgraphy attraverso `api`: qui si monta un grafo minuscolo con
                # i suoi stessi scrittori e gli si chiede il timbro. La regola di
                # emissione NON è riscritta da nessuna parte — né qui né, tanto
                # meno, in TypeScript.
                if not self._fs_gate():
                    return
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                self._stamp_emit(body)
            elif route == "/stamp/members":
                # RISORSA-FILE · the members of a file set, found by following
                # the references of its entry point (dtcstamp
                # `follow_references`: obj → mtllib → map_*, gltf → buffers,
                # images). The folder does not delimit the asset: what the door
                # calls does. Read-only, on the served folders.
                if not self._fs_gate():
                    return
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                self._stamp_members(body)
            elif route in ("/stamp/verify", "/stamp/tree"):
                # CAMPAGNA · a stamp checked against its bytes by the kind of
                # thing it stamped (members, a tree, a file), and a tree — a
                # tileset folder or a .3tz — as one resource. Read-only.
                if not self._fs_gate():
                    return
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                (self._stamp_verify if route == "/stamp/verify" else self._stamp_tree)(body)
            elif route == "/room-import":
                # MICRO-PORTA-IN-STANZA-DAL-MOTORE · «Bring into a room…» is the
                # ENGINE's (`s3dgraphy.room_import`): plan, the person's choices,
                # execution — see `room_import_post`. It reads the disk.
                if not self._fs_gate():
                    return
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                status, payload = room_import_post(body if isinstance(body, dict) else {})
                self._json(payload, status)
            elif route == "/fs/pack-3tz":
                # RISORSA-FILE · «Impacchetta un tileset in .3tz» (the desktop):
                # the folder's tileset, written BESIDE it under the same name, in
                # the one canonical profile — dtcstamp's writer
                # (`dtcstamp.write_canonical_3tz`, taken from 3D Survey Collection).
                if not self._fs_gate():
                    return
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                self._pack_3tz(body)
            elif route == "/fs/tileset":
                # MICRO-OTTIMIZZA-2 · the plan of a batch of tilesets (dry run)
                if not self._fs_gate():
                    return
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                self._json(self._tileset_plan(body if isinstance(body, dict) else {}))
            elif route == "/fs/optimize":
                # MICRO-ARCHIVIO-2 · the Ottimizza tab: a variant of a model,
                # by gltfpack (the round-0 verdict: experimental), in the
                # ``versions/`` of its part of the tree, named as Templu Mare's
                # — both decided by s3Dgraphy (`project_tree.variant_path`)
                if not self._fs_gate():
                    return
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                self._optimize(body if isinstance(body, dict) else {})
            elif route == "/jobs":
                # MICRO-OTTIMIZZA-1 · a background job (variants, .3tz, an add-on)
                if not self._fs_gate():
                    return
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                self._jobs_post(body if isinstance(body, dict) else {})
            elif route == "/blender":
                # MICRO-OTTIMIZZA-3 · the Blender chosen in Settings ("" = the newest found)
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                import em_blender as BL
                out = BL.choose(str((body or {}).get("path") or ""))
                self._json({**BL.state(), **out}, 200 if out.get("ok") else 400)
            elif route in ("/blend/compose-plan", "/blend/master-place"):
                # MICRO-BLEND-OFFICINA-2 · s3Dgraphy's blend_room: the plan of a
                # working .blend for a profile; where a master goes (D5)
                if not self._fs_gate():
                    return
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                try:
                    from s3dgraphy.resources import blend_room as BR  # noqa: F401
                except ImportError as exc:
                    self._fail(501, f"this s3dgraphy has no blend_room: {exc}")
                    return
                fn = self._compose_plan if route == "/blend/compose-plan" else self._master_place
                status, out = fn(body if isinstance(body, dict) else {})
                self._json(out, status)
            elif route in ("/gis/features", "/gis/surface", "/graph/gis-ingest", "/graph/site-footprint",
                           "/graph/pattern-representation", "/graph/pattern-from-geometry", "/graph/pattern-clip",
                           "/graph/patterns-from-layer",
                           "/graph/paleosurface", "/graph/paleo-interpolate", "/graph/paleo-surface-import",
                           "/graph/boreholes-table", "/graph/boreholes-import",
                           "/graph/paleo-dem-export", "/graph/paleo-contours", "/graph/paleo-mesh",
                           "/graph/paleo-burial", "/graph/paleo-calibrate",
                           "/graph/extractors-space",
                           "/graph/landscape-surface", "/graph/gis-contours", "/gis/raster-grid",
                           "/graph/gis-document", "/graph/publishable", "/graph/door",
                           "/graph/door-dosco", "/graph/source-list"):
                # MICRO-GIS-BASE · the GIS layers: read (s3Dgraphy, no GDAL),
                # drawn in the scene's CRS, brought into the graph as a delta
                if not self._fs_gate():
                    return
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                try:
                    from s3dgraphy.gis import inspect_layer as _il  # noqa: F401
                except ImportError as exc:
                    self._fail(501, f"this s3dgraphy reads no GeoPackage/GeoJSON/GeoTIFF "
                                    f"(MICRO-GIS-BASE is needed): {exc}")
                    return
                status, out = self._gis_post(route, body if isinstance(body, dict) else {})
                self._json(out, status)
            elif route in ("/consolidate", "/graph/compose-plan", "/graph/before-after", "/graph/tileset-whole",
                           "/graph/register-new-version", "/graph/tileset-master", "/assets/list",
                           "/graph/containers", "/assets/versions/remove", "/assets/textures/remove",
                           "/graph/epoch-move", "/graph/model-kind", "/graph/container-links", "/graph/master"):
                # MICRO-BLEND-OFFICINA-3 · s3Dgraphy's consolidate and
                # graph_compose: «Consolida per…», «Componi un .blend dal
                # grafo», the before/after of the check, the tileset «Intero»
                if not self._fs_gate():
                    return
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                try:
                    from s3dgraphy.resources import consolidate as _C  # noqa: F401
                    from s3dgraphy.resources import graph_compose as _GC  # noqa: F401
                except ImportError as exc:
                    self._fail(501, f"this s3dgraphy has no consolidate / graph_compose "
                                    f"(s3dgraphy ≥ 1.6.0.dev80 is needed): {exc}")
                    return
                body = body if isinstance(body, dict) else {}
                if not isinstance(body.get("doc"), dict):
                    self._fail(400, "the graph open in EMStudio is wanted ('doc')")
                    return
                fn = {"/consolidate": self._consolidate, "/graph/compose-plan": self._graph_compose_plan,
                      "/graph/before-after": self._before_after,
                      "/graph/tileset-whole": self._tileset_whole,
                      "/graph/register-new-version": self._register_new_version,
                      "/graph/tileset-master": self._tileset_master,
                      "/assets/list": self._asset_list,
                      "/graph/containers": self._containers,
                      "/graph/epoch-move": self._epoch_move,
                      "/graph/model-kind": self._model_kind,
                      "/graph/container-links": self._container_links,
                      "/graph/master": self._master,
                      "/assets/versions/remove": self._asset_versions_remove,
                      "/assets/textures/remove": self._asset_texture_remove}[route]
                try:
                    status, out = fn(body)
                except ValueError as exc:
                    status, out = 400, {"ok": False, "error": str(exc)}
                self._json(out, status)
            elif route == "/blend/open":
                if not self._fs_gate():
                    return
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                status, out = self._blend_open(body if isinstance(body, dict) else {})
                self._json(out, status)
            elif route in ("/optimize/diagnose", "/optimize/versions/remove"):
                # MICRO-PREPARA-DIAGNOSI · the diagnosis, and the versions removed
                if not self._fs_gate():
                    return
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                body = body if isinstance(body, dict) else {}
                status, payload = (self._optimize_diagnose(body) if route == "/optimize/diagnose"
                                   else self._optimize_versions_remove(body))
                self._json(payload, status)
            elif route == "/graph/add-version":
                # MICRO-OTTIMIZZA-1 · a variant, registered as a version of its asset
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                self._add_version(body if isinstance(body, dict) else {})
            elif route == "/stamp/retitle":
                # RIFINITURE · the stamp's TITLE and DESCRIPTION, rewritten in
                # its sidecar. They are a courtesy, not substance (dtcstamp
                # `substance`, test_the_title_is_not_substance): the act is not
                # touched, and the endpoint proves it before it writes.
                if not self._fs_gate():
                    return
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                self._stamp_retitle(body)
            elif route == "/stamp/hints":
                # …e l'unica scrittura della notte. `<asset>.hints.json`, mai un
                # `.stamp.json`: il rifiuto è QUI oltre che nel frontend, perché
                # un invariante custodito in un posto solo è custodito finché
                # qualcuno non scrive un secondo chiamante.
                if not self._fs_gate():
                    return
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                self._stamp_hints(body)
            elif route in ("/mapping-fields", "/mapping-catalog",
                           "/mapping-edges", "/mapping-validate",
                           "/mapping-apply", "/mapping-save",
                           "/mapping-open", "/mapping-write",
                           # MICRO-PT83 · the mapper in two windows
                           "/mapping-desk", "/mapping-propose", "/mapping-rank",
                           "/mapping-plan", "/mapping-preview", "/mapping-home",
                           "/spot-heights-source", "/spot-heights-preview"):
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                self._mapping(route, body)
            elif route in ("/shelf-table", "/shelf-add-uri", "/shelf-hat",
                           "/shelf-facets"):
                try:
                    body = json.loads(raw.decode("utf-8")) if raw else {}
                except Exception as exc:
                    self._fail(400, f"invalid JSON body: {exc}")
                    return
                self._shelf(route, body)
            else:
                self.send_error(404, "unknown endpoint")

        # ── DTCEMS1 · il timbro: si LEGGE, e l'unica scrittura è una pista ──

        def _master_mark(self, raw, tier=None, kind=None):
            """``{ok, mark}``: s3Dgraphy's ``master_stamp.mark`` of a file —
            None when it is not a master; 501 on an s3dgraphy before it."""
            full, err = self._fs_resolve(raw, want="file")
            if err:
                self._fail(*err)
                return
            try:
                from s3dgraphy.resources import master_stamp as MS
            except ImportError:
                self._fail(501, "this s3dgraphy has no resources.master_stamp (MICRO-TIMBRA-MASTER, "
                                "6 Nov 2026): point the bridge at a newer checkout")
                return
            try:
                self._json({"ok": True, "mark": MS.mark(full, tier=tier, declared_kind=kind)})
            except Exception as exc:  # noqa: BLE001 — a file that cannot be read is said
                self._json({"ok": False, "error": str(exc)})

        def _photogrammetry_chain(self, body):
            """``POST /stamp/photogrammetry-chain`` ``{psx, chunk?, write?,
            operator?}`` → ``{ok, chunk, steps: [{step, label, name, folder,
            inputs, master_kind}], pending, warnings, written?}``. Without
            ``write`` nothing is hashed (the plan); with it every image set and
            mesh is hashed and the stamps are written beside the photographs'
            folders and the .psx — never over a stamp already there."""
            full, err = self._fs_resolve(str(body.get("psx") or ""), want="file")
            if err:
                self._fail(*err)
                return
            try:
                from s3dgraphy.importer.metashape_chain import photogrammetric_chain, write_chain
                from s3dgraphy.importer.metashape_project import read_metashape_project
            except ImportError:
                self._fail(501, "this s3dgraphy has no importer.metashape_chain (MICRO-TIMBRA-MASTER, "
                                "6 Nov 2026): point the bridge at a newer checkout")
                return
            write = bool(body.get("write"))
            op = body.get("operator") if isinstance(body.get("operator"), dict) else None
            try:
                project = read_metashape_project(full)
                chain = photogrammetric_chain(project, chunk=body.get("chunk") or None, operator=op,
                                              digests=write)
                out = {"ok": True, "chunk": chain["chunk"], "pending": chain["pending"],
                       "warnings": chain["warnings"],
                       "steps": [{"step": st["step"], "label": st["label"], "name": st["name"],
                                  "folder": st["folder"], "inputs": st["inputs"],
                                  "resource_id": st["stamp"]["self"]["resource_id"],
                                  "master_kind": st["stamp"]["self"].get("master_kind")}
                                 for st in chain["steps"]]}
                if write:
                    out["written"] = write_chain(chain)
                self._json(out)
            except LookupError as exc:
                self._fail(404, str(exc))
            except Exception as exc:  # noqa: BLE001
                self._json({"ok": False, "error": str(exc)})

        def _stamp_identity(self, body):
            """The strength of one or more identities, asked of s3Dgraphy.

            It goes through `api.stamp_identity`, the access surface — not an ad
            hoc import of `s3dgraphy.stamp.identity` — because the head of
            `_load_s3dgraphy` says every endpoint drives that one. The bare value
            is wrapped in the minimal stamp that function wants: an adaptation of
            shape, not a rule.

            A value the library cannot classify comes back with
            `strength: "unknown"` — an answer, not an error, and the third of
            the three: «an identity with no declared algorithm» is neither
            verifiable nor comparable, and promoting it would mean guessing the
            algorithm and then asserting it.
            """
            values = body.get("values")
            if not isinstance(values, list):
                self._fail(400, "POST /stamp/identity wants {\"values\": [...]}")
                return
            ask = getattr(api, "stamp_identity", None)
            if not callable(ask):
                self._fail(501,
                           "this s3dgraphy has no `stamp_identity` on its access "
                           "surface: the stamp landed on 14-09-2026 "
                           "(s3dgraphy.stamp). Point the bridge at a newer "
                           "checkout with --s3dgraphy.")
                return
            out = {}
            for value in values[:256]:
                text = str(value or "")
                out[text] = ask({"stamp": 1,
                                 "self": {"resource_id": "ask", "digest": text}})
            self._json({"ok": True, "identities": out})

        def _pack_3tz(self, body):
            status, payload = self._pack_3tz_core(body)
            self._json(payload, status)

        def _pack_3tz_core(self, body, job=None):
            """``{"folder": <dir with tileset.json>}`` → the ``.3tz`` beside it.

            The writer is dtcstamp's (`dtcstamp.write_canonical_3tz`, taken
            from 3D Survey Collection's `cesium_exporter/archive_3tz.py`; until
            16 Oct 2026 a third copy lived here as `tools/archive_3tz.py`): the
            profile of dtcstamp (`profiles/3tz.md`) — stored, in path order,
            1980-01-01, `0o100644`, names NFC with `0x800` only on the
            non-ASCII ones, the index last — and the `content_digest` hashed
            from the same blocks. An archive already there is never
            overwritten: the new one is written aside and compared; the same
            bytes say «already there», different bytes are a refusal that names
            both digests."""
            folder = os.path.abspath(os.path.expanduser(str(body.get("folder") or "")))
            full, err = self._fs_resolve(folder, want="dir")
            if err:
                return err[0], {"ok": False, "error": err[1]}
            # MICRO-TILESET-CARTELLA · the RealityScan form: ``root`` is X.json
            # BESIDE the folder X/ (its contents written ``X/Geometry/…``); the
            # two are packed as one tree, X.json as tileset.json, into X.3tz
            # beside them. A staging folder of hard links (no byte copied, the
            # originals untouched) is what the writer packs, then removed.
            root_json = None
            if body.get("root"):
                rj = os.path.abspath(os.path.expanduser(str(body.get("root"))))
                root_json, err = self._fs_resolve(rj, want="file")
                if err:
                    return err[0], {"ok": False, "error": err[1]}
                if os.path.dirname(root_json) != os.path.dirname(full.rstrip(os.sep)):
                    return 400, {"ok": False, "error": f"{rj} is not beside {folder}: the RealityScan form is X.json beside X/"}
            elif not os.path.isfile(os.path.join(full, "tileset.json")):
                return 400, {"ok": False, "error": f"{folder}: no tileset.json at its root — not a tileset folder"}
            # MICRO-ME3 · «texture compresse KTX2»: the pictures of the tiles
            # converted (em_tiles_ktx2) in a staging copy beside the target —
            # hard links for everything else — and THAT packed, under its own
            # name (the plain .3tz of the same folder stays what it was)
            tex = body.get("textures") if isinstance(body.get("textures"), dict) else {}
            ktx2 = bool(tex.get("ktx2"))
            side = 0
            if ktx2:
                import em_optimize as O
                import em_tiles_ktx2 as KTX
                try:
                    side = int(tex.get("side") or 4096)
                    KTX.sides_for(side)
                except (TypeError, ValueError):
                    return 400, {"ok": False, "error": f"textures.side must be one of {list(KTX.SIDES)}"}
            target = full.rstrip(os.sep) + (f"_ktx2_{side}.3tz" if ktx2 else ".3tz")
            if not _fs_inside_roots(target):
                return 403, {"ok": False, "error": f"{target} is outside the folders this bridge serves"}
            gp = None
            if ktx2:
                gp = _gltfpack_tool()
                if not gp:
                    return 501, {"ok": False, "error": "KTX2 textures need gltfpack: install it from Settings › Third-party tools, or pack without KTX2"}
            try:
                import dtcstamp
                write = dtcstamp.write_canonical_3tz
            except (ImportError, AttributeError) as exc:
                return 501, {"ok": False, "error": f"dtcstamp with write_canonical_3tz (0.1.5) is not importable here: {exc}"}
            aside = target + ".new" if os.path.exists(target) else target
            stage = None
            conv = None
            textures = None
            source_cd = None
            try:
                src = full
                if root_json:
                    stage = _stage_tileset_pair(root_json, full)
                    src = stage
                if ktx2:
                    if job is not None:
                        job.stage = "KTX2"
                    source_cd = dtcstamp.content_digest_block(src, computed_by="stamper")
                    conv = tempfile.mkdtemp(prefix=".em-ktx2-", dir=os.path.dirname(target))
                    shutil.rmtree(conv)
                    cores = (job.threads if job is not None and job.threads else O.performance_cores())
                    threads = 2
                    facts = KTX.convert_tree(src, conv, side, gp["path"], workers=max(1, cores // threads),
                                             threads=threads, job=job,
                                             cancelled=(job.cancel.is_set if job is not None else None))
                    textures = KTX.describe(facts, gp.get("version", ""))
                    src = conv
                    if job is not None:
                        job.stage = ".3tz"
                out = write(src, aside)
            except Exception as exc:
                return 400, {"ok": False, "error": f"cannot pack {folder}: {exc}"}
            finally:
                if stage:
                    shutil.rmtree(stage, ignore_errors=True)
                if conv:
                    shutil.rmtree(conv, ignore_errors=True)
            hexd = str(out["sha256"]).split(":")[-1]
            state = "written"
            if aside != target:
                before = _sha256_path(target)
                os.remove(aside)
                if before != hexd:
                    return 409, {"ok": False, "error": f"{os.path.basename(target)} is already there with other "
                                    f"bytes (sha256 {before[:12]}…, the folder packs to "
                                    f"{hexd[:12]}…): not overwritten"}
                state = "same"
            canonical = None
            try:
                canonical = dtcstamp.is_canonical_3tz(target)
            except Exception as exc:
                canonical = {"error": str(exc)}
            return 200, {"ok": True, "state": state, "path": target,
                        "sha256": "sha256:" + hexd, "bytes": out["bytes"],
                        "entries": out["entries"], "seconds": out["seconds"],
                        "content_digest": out["content_digest"],
                        "canonical": canonical,
                        "writer": {"module": "dtcstamp.write_canonical_3tz",
                                   "version": str(getattr(dtcstamp, "__version__", ""))},
                        **({"textures": textures, "source_content_digest": source_cd} if ktx2 else {})}

        def _optimize_params(self, body):
            """The parameters of a variant: a preset of ``em_optimize.PRESETS``
            (``preset``), each field overridable by the body (``lod``,
            ``destination``, ``ratio``, ``texture_px``, ``ktx2``, ``meshopt``,
            ``quantize``). Without a preset and without the compression fields
            the variant is the one of level 42: simplified, NOT quantised, NOT
            compressed."""
            import em_optimize as O
            base = dict(O.PRESETS.get(str(body.get("preset") or ""), {}))
            if not base:
                base = {"lod": "lod4", "destination": "web", "ratio": 0.1, "texture_px": 0,
                        "ktx2": False, "meshopt": False, "quantize": False, "use": []}
            for k in ("lod", "destination"):
                if body.get(k):
                    base[k] = str(body[k])
            if "ratio" in body:
                try:
                    base["ratio"] = float(body["ratio"])
                except (TypeError, ValueError):
                    pass
            base["ratio"] = min(1.0, max(0.001, float(base.get("ratio") or 1.0)))
            if "texture_px" in body:
                try:
                    base["texture_px"] = max(0, int(body["texture_px"] or 0))
                except (TypeError, ValueError):
                    pass
            for k in ("ktx2", "meshopt", "quantize"):
                if k in body:
                    base[k] = bool(body[k])
            base["preset"] = str(body.get("preset") or "")
            return base

        def _optimize_plan(self, body, params):
            """Where each variant goes (s3Dgraphy's ``variant_path``), or why not."""
            from s3dgraphy.project_tree import variant_path, find_project_root
            planned = []
            for raw_path in (body.get("sources") or [])[:64]:
                full, err = self._fs_resolve(os.path.abspath(os.path.expanduser(str(raw_path))), want="file")
                if err:
                    planned.append({"source": str(raw_path), "error": err[1]})
                    continue
                if not full.lower().endswith((".glb", ".gltf", ".obj")):
                    planned.append({"source": full, "error": "gltfpack reads .glb, .gltf and .obj"})
                    continue
                out = variant_path(_variant_stem_source(full), params["lod"], params["destination"],
                                   root=find_project_root(full))
                if not _fs_inside_roots(out):
                    planned.append({"source": full, "error": f"{out} is outside the folders this bridge serves"})
                    continue
                # MICRO-CODA-VISTA-2 · «Sostituisci» (asked and confirmed in
                # the page): gltfpack writes over the file there
                planned.append({"source": full, "path": out, "name": os.path.basename(out),
                                "exists": os.path.exists(out) and not body.get("replace"),
                                "replace": bool(body.get("replace")) and os.path.exists(out),
                                "bytes_in": os.path.getsize(full)})
            return planned

        def _optimize(self, body):
            """``{"sources": [path…], "preset" | "lod", "destination", "ratio",
            "texture_px", "ktx2", "meshopt", "quantize", "dry_run"}`` →
            ``{tool, outputs: [{source, path, name, exists, …}], command}``.

            A dry run says only where each variant would go, whether gltfpack
            is here (``EM_GLTFPACK``, the add-on, the PATH, or beside the
            bridge) and the command it would run. The run writes, never over a
            file that exists, synchronously — the Ottimizza tab asks the same
            through ``POST /jobs`` (``kind: variants``), in the background.
            Stamping the variant is the page's: it is a derived step, and a
            stamp is emitted by /stamp/emit like every other."""
            try:
                from s3dgraphy.project_tree import variant_path, find_project_root  # noqa: F401
            except ImportError as exc:
                self._fail(501, f"s3dgraphy with project_tree.variant_path is not importable here: {exc}")
                return
            import em_optimize as O
            params = self._optimize_params(body)
            tool = _gltfpack_tool()
            planned = self._optimize_plan(body, params)
            if body.get("dry_run"):
                self._json({"ok": True, "tool": tool, "outputs": planned, "parameters": _variant_parameters(params),
                            "command": " ".join(O.gltfpack_command("gltfpack", "‹in›", "‹out›", params)[1:])})
                return
            if not tool:
                self._fail(501, "gltfpack is not here: install it from Settings › Third-party tools, set EM_GLTFPACK to its path, or put it on the PATH")
                return
            done = [_variant_write(item, params, tool) for item in planned]
            self._json({"ok": True, "tool": tool, "outputs": done, "parameters": _variant_parameters(params)})

        def _tileset_plan(self, body):
            """``{sources: [obj or folder…]}`` → what each OBJ will be (its
            folder and archive in the ``versions/`` of its part of the tree,
            named by s3Dgraphy: ``<model>@tiles`` and ``<model>@tiles.3tz``),
            the levels and depth, the memory each asks, the ceiling and how
            many run side by side; Obj2Tiles and the validator as they are
            here; what a photogrammetry program already made (``recognized``).
            A folder brings the OBJ files at its top."""
            import em_optimize as O
            try:
                from s3dgraphy.project_tree import variant_path, find_project_root
            except ImportError as exc:
                return {"ok": False, "error": f"s3dgraphy with project_tree.variant_path is not importable here: {exc}"}
            items, recognized = [], []
            tool = O.obj2tiles_tool()
            for raw_path in (body.get("sources") or [])[:256]:
                full, err = self._fs_resolve(os.path.abspath(os.path.expanduser(str(raw_path))), want="any")
                if err:
                    items.append({"source": str(raw_path), "name": os.path.basename(str(raw_path)), "error": err[1]})
                    continue
                if os.path.isdir(full):
                    rec = O.recognize(full)
                    if rec:
                        recognized.append({"path": full, **rec})
                        continue
                    objs = sorted(os.path.join(full, n) for n in os.listdir(full)
                                  if n.lower().endswith(".obj") and not n.startswith("."))
                    if not objs:
                        items.append({"source": full, "name": os.path.basename(full),
                                      "error": "no .obj at the top of this folder"})
                else:
                    objs = [full]
                for src in objs:
                    if not src.lower().endswith(".obj"):
                        items.append({"source": src, "name": os.path.basename(src),
                                      "error": "Obj2Tiles reads a textured .obj"})
                        continue
                    out = variant_path(src, "", "tiles", root=find_project_root(src), ext="")
                    if not _fs_inside_roots(out):
                        items.append({"source": src, "name": os.path.basename(out),
                                      "error": f"{out} is outside the folders this bridge serves"})
                        continue
                    it = O.tileset_plan_one(src, out)
                    it["command"] = " ".join(O.obj2tiles_command(
                        "Obj2Tiles", os.path.basename(src), os.path.basename(out), it,
                        progress=bool(tool and tool.get("progress")))[1:])
                    items.append(it)
            combined = self._tileset_combined(body, items) if body.get("combine") else None
            ceiling = O.memory_ceiling_mb()
            # MICRO-CODA-MULTICORE · as many side by side as the scheduler
            # lets Obj2Tiles run (shared with the other batches)
            workers = O.SCHED.budget()["tools"]["obj2tiles"]["max"]
            val = O.validator_tool()
            node = O.node_tool()
            return {"ok": True, "tool": tool, "items": items, "recognized": recognized, "combined": combined,
                    "ceiling_mb": ceiling, "memory_mb": O.memory_total_mb(), "workers": workers,
                    "validator": {"name": val["version"]} if val else
                                 {"name": "EMStudio structural check", "node": node["version"] if node else None},
                    "command": " ".join(O.obj2tiles_command("Obj2Tiles", "‹in.obj›", "‹out›",
                                                            {"lods": 3, "divisions": 0},
                                                            progress=bool(tool and tool.get("progress")))[1:])}

        def _tileset_combined(self, body, items):
            """MICRO-OTTIMIZZA-3 p.3 · ``combine``: the OBJ of the batch as the
            parts of ONE tileset — ``<name>@tiles/`` in the ``versions/`` of the
            first part's tree, each part tiled into ``<name>@tiles/<part>/``,
            the parent written over them and the whole packed into
            ``<name>@tiles.3tz``. ``<name>`` is ``combine_name`` (the page
            gives the open document's) with the parts' common ending
            (``_LOD0``), else the project's folder with it. The items are
            rewritten to their part folders; ``exists`` when the archive is
            already there. None when fewer than two parts can be made."""
            import re
            from s3dgraphy.project_tree import variant_path, find_project_root
            live = [it for it in items if not it.get("error") and it.get("source", "").lower().endswith(".obj")]
            if len(live) < 2:
                return None
            stems = [os.path.splitext(os.path.basename(it["source"]))[0] for it in live]
            tail = os.path.commonprefix([x[::-1] for x in stems])[::-1]
            tail = tail if re.fullmatch(r"[_\-.]\w*", tail or "") else ""
            root = find_project_root(live[0]["source"])
            base = str(body.get("combine_name") or "") or os.path.basename(root or os.path.dirname(live[0]["source"]))
            base = re.sub(r"\.em\.json$|\.json$", "", os.path.basename(base))
            name = re.sub(r"[^\w.\-]+", "_", base + (tail if not base.endswith(tail) else "")).strip("_") or "survey"
            folder = variant_path(os.path.join(os.path.dirname(live[0]["source"]), name + ".obj"), "", "tiles",
                                  root=root, ext="")
            if not _fs_inside_roots(folder):
                return {"name": os.path.basename(folder), "error": f"{folder} is outside the folders this bridge serves"}
            exists = os.path.exists(folder + ".3tz")
            if not exists and os.path.exists(folder):
                return {"name": os.path.basename(folder), "folder": folder, "path": folder + ".3tz",
                        "error": f"{os.path.basename(folder)}/ is there without its .3tz: move it away to make it again"}
            for it, stem in zip(live, stems):
                it["folder"] = os.path.join(folder, stem)
                it["name"] = stem
                it["path"] = None
                it["exists"] = exists
                it.pop("error", None)
            return {"name": os.path.basename(folder), "folder": folder, "path": folder + ".3tz", "exists": exists,
                    "parts": len(live), "estimate_mb": sum(it.get("estimate_mb") or 0 for it in live)}

        def _jobs_post(self, body):
            """``POST /jobs``: ``{kind: "variants", sources, preset…}`` ·
            ``{kind: "pack3tz", folder, root?}`` · ``{kind: "addon", id,
            step: install}`` → 202 ``{job}``; ``{step: "cancel", id}``."""
            import em_optimize as O
            if body.get("step") == "share":
                # MICRO-CODA-MULTICORE · «quanto della macchina usare»
                share = str(body.get("share") or "")
                if share not in O.SHARES:
                    self._fail(400, f"share is one of {', '.join(O.SHARES)}")
                    return
                O.SCHED.set_share(share)
                self._json(O.SCHED.view())
                return
            if body.get("step") == "cancel":
                ok = O.cancel(str(body.get("id") or ""), body.get("item"), str(body.get("by") or ""))
                self._json({"ok": ok} if ok else {"ok": False, "error": "no such job"}, 200 if ok else 404)
                return
            kind = str(body.get("kind") or "")
            if kind == "blender":
                self._blender_job(body)
                return
            if kind == "tileset":
                plan = self._tileset_plan(body)
                if not plan.get("tool"):
                    self._fail(501, "Obj2Tiles is not here: install it from Settings › Third-party tools")
                    return
                todo = plan["items"]
                if not any(not it.get("error") and not it.get("exists") for it in todo):
                    self._fail(400, "nothing to make: every file is refused or already made")
                    return

                def pack(folder):
                    status, payload = self._pack_3tz_core({"folder": folder})
                    if status != 200:
                        raise RuntimeError(payload.get("error") or status)
                    return payload

                combined = plan.get("combined")
                if combined and combined.get("error"):
                    self._fail(400, combined["error"])
                    return

                def target(job):
                    return O.run_tileset_batch(job, todo, plan["tool"], pack,
                                               ceiling_mb=plan["ceiling_mb"], workers=plan["workers"],
                                               combine=combined)
                total = sum(it.get("estimate_mb") or 0 for it in todo if not it.get("error") and not it.get("exists"))
                job = O.submit("tileset", {"sources": [it["source"] for it in todo], "combine": bool(combined)}, target,
                               heavy=True, estimate_mb=min(total, plan["ceiling_mb"]),
                               label=f"Obj2Tiles · {combined['name']}" if combined else
                                     f"Obj2Tiles · {len(todo)} tileset" if len(todo) != 1 else f"Obj2Tiles · {todo[0]['name']}")
                self._json({"ok": True, "job": job.id, "plan": plan}, 202)
                return
            if kind == "variants":
                try:
                    from s3dgraphy.project_tree import variant_path  # noqa: F401
                except ImportError as exc:
                    self._fail(501, f"s3dgraphy with project_tree.variant_path is not importable here: {exc}")
                    return
                params = self._optimize_params(body)
                tool = _gltfpack_tool()
                if not tool:
                    self._fail(501, "gltfpack is not here: install it from Settings › Third-party tools")
                    return
                planned = self._optimize_plan(body, params)

                def target(job):
                    done = []
                    for i, item in enumerate(planned):
                        job.stage = item.get("name") or os.path.basename(item["source"])
                        job.progress = i / max(1, len(planned))
                        done.append(_variant_write(item, params, tool, job))
                        job.result = {"tool": tool, "outputs": done, "parameters": _variant_parameters(params)}
                    return {"tool": tool, "outputs": done, "parameters": _variant_parameters(params)}
                live = [p for p in planned if not p.get("error") and not p.get("exists")]
                job = O.submit("variants", {"sources": [p["source"] for p in planned], **params}, target,
                               label=f"gltfpack · {params['destination']}",
                               tool="ktx2" if params.get("ktx2") else "gltfpack",
                               estimate_mb=max([O.gltfpack_memory_mb(p.get("bytes_in") or 0, bool(params.get("ktx2")))
                                                for p in live] or [0]) or None,
                               reads=[p["source"] for p in live], writes=[p["path"] for p in live])
                self._json({"ok": True, "job": job.id}, 202)
            elif kind == "pack3tz":
                if not body.get("folder"):
                    self._fail(400, "pack3tz wants a folder")
                    return

                def target(job):
                    job.stage = os.path.basename(str(body.get("folder")).rstrip("/\\"))
                    status, payload = self._pack_3tz_core(body, job)
                    if status != 200:
                        raise RuntimeError(payload.get("error") or status)
                    return payload
                folder = str(body["folder"]).rstrip("/\\")
                tx = body.get("textures") if isinstance(body.get("textures"), dict) else {}
                side = int(tx.get("side") or 4096) if tx.get("ktx2") else 0
                out_name = folder + (f"_ktx2_{side}.3tz" if side else ".3tz")
                job = O.submit("pack3tz", {"folder": str(body["folder"]), **({"textures": tx} if side else {})}, target,
                               label=".3tz · KTX2" if side else ".3tz", heavy=bool(side),
                               tool="ktx2_tiles" if side else "pack", reads=[folder], writes=[out_name])
                self._json({"ok": True, "job": job.id}, 202)
            elif kind == "addon":
                aid = str(body.get("id") or "")
                if aid not in O.ADDONS:
                    self._fail(404, f"unknown add-on {aid!r}")
                    return
                if body.get("step") == "remove":
                    self._json({"ok": True, "addon": O.remove(aid)})
                    return
                job = O.submit("addon", {"id": aid}, lambda j: O.install(aid, j),
                               label=f"{O.ADDONS[aid]['name']} {O.addon_state(aid)['version'] or ''}".strip(),
                               tool="addon", writes=[str(O.addons_dir() / aid)])
                self._json({"ok": True, "job": job.id}, 202)
            else:
                self._fail(400, f"unknown job kind {kind!r}")

        # ── MICRO-PREPARA-DIAGNOSI · a model prepared for a use ──────────────

        def _optimize_diagnose(self, body):
            """``{paths: [glTF…], profile, engine?, checked?}`` or ``{measured:
            {objects, textures}, profile, …}`` (a .blend measured by EM Tools in
            Blender: ``POST /jobs {kind: blender, op: measure}``) → s3Dgraphy's
            diagnosis (``use_profiles.diagnose``: the same function and table
            EM Tools uses), with ``after`` for the rows ``checked`` when given.
            → ``(status, payload)``."""
            try:
                from s3dgraphy.resources import use_profiles as UP
            except ImportError as exc:
                return 501, {"ok": False, "error": f"this s3dgraphy has no profiles of use: {exc}"}
            prof = str(body.get("profile") or "webxr")
            engine = str(body.get("engine") or "blender")
            try:
                UP.profile(prof)
            except ValueError as exc:
                return 400, {"ok": False, "error": str(exc)}
            if isinstance(body.get("measured"), dict):
                m = body["measured"]
                d = UP.diagnose_keep(m.get("objects") or [], m.get("textures") or {}, prof,
                                     engine=engine)
                d["source"] = "blend"
            else:
                paths = []
                for raw_p in body.get("paths") or []:
                    full, err = self._fs_resolve(str(raw_p), want="file")
                    if err:
                        return err[0], {"ok": False, "error": err[1]}
                    if not full.lower().endswith((".glb", ".gltf")):
                        return 400, {"ok": False, "error": "a diagnosis reads .glb or .gltf files (or a .blend through Blender)"}
                    paths.append(full)
                if not paths:
                    return 400, {"ok": False, "error": "which files?"}
                try:
                    d = UP.diagnose_files(paths, prof, engine=engine)
                except (OSError, ValueError, KeyError) as exc:
                    return 400, {"ok": False, "error": f"could not read the glTF: {exc}"}
                d["source"] = "files"
            params = body.get("params") if isinstance(body.get("params"), dict) else None
            if isinstance(body.get("checked"), list) or params:
                checked = [str(x) for x in body["checked"]] if isinstance(body.get("checked"), list) else None
                try:
                    d["after"] = UP.estimate(d, checked, params=params)
                except TypeError:  # an s3dgraphy before MICRO-PREPARA-RITOCCHI
                    d["after"] = UP.estimate(d, checked)
                if hasattr(UP, "groups"):
                    d["groups"] = UP.groups(d, checked)
            d.pop("_objects", None)
            d.pop("_textures", None)
            d["ok"] = True
            return 200, d

        def _optimize_versions(self, folder, model=""):
            """The versions in ``folder`` (``versions/`` beside a .blend, or the
            folder given): s3Dgraphy's ``list_versions``."""
            try:
                from s3dgraphy.resources import use_profiles as UP
            except ImportError as exc:
                return 501, {"ok": False, "error": f"this s3dgraphy has no profiles of use: {exc}"}
            full, err = self._fs_resolve(folder, want="any")
            if err:
                if err[0] == 404:
                    return 200, {"ok": True, "folder": folder, "versions": []}
                return err[0], {"ok": False, "error": err[1]}
            if os.path.isfile(full):
                full = UP.versions_folder(full)
            elif os.path.basename(full.rstrip(os.sep)) != "versions" and os.path.isdir(os.path.join(full, "versions")):
                full = os.path.join(full, "versions")
            # MICRO-TESTATA-CLOUD · a version in the cloud is listed, not measured
            try:
                rows = UP.list_versions(full, model or None, cloud=_is_cloud_placeholder)
            except TypeError:
                rows = UP.list_versions(full, model or None)
            return 200, {"ok": True, "folder": full, "versions": rows}

        def _optimize_versions_remove(self, body):
            """``{folder, names: [...], doc?, dry_run}`` → what goes: every file of
            each version (its .bin, textures, stamp) and the nodes of ``doc``
            (the document open in EMStudio) that name those files by locator or
            sha256. Without ``dry_run`` the files are deleted; the page removes
            the nodes from its document (it owns it)."""
            status, listing = self._optimize_versions(str(body.get("folder") or ""))
            if status != 200:
                return status, listing
            want = {str(x) for x in body.get("names") or []}
            rows = [r for r in listing["versions"] if r["name"] in want]
            if not rows:
                return 400, {"ok": False, "error": "none of those versions is in the folder"}
            nodes = {}
            doc = body.get("doc") if isinstance(body.get("doc"), dict) else None
            if doc:
                g = doc.get("graph") if isinstance(doc.get("graph"), dict) else doc
                for r in rows:
                    bases = {os.path.basename(f) for f in r["files"] if not f.endswith(".stamp.json")}
                    try:
                        import em_blender as BL
                        sha = "sha256:" + BL._sha256(r["entry"])
                    except OSError:
                        sha = ""
                    hits = []
                    for n in g.get("nodes") or []:
                        d = n.get("data") or {}
                        url = str(d.get("url") or n.get("url") or "")
                        if (sha and d.get("checksum") == sha) or (url and os.path.basename(url.replace("\\", "/")) in bases):
                            hits.append({"id": n.get("id"), "name": n.get("name") or n.get("id")})
                    nodes[r["name"]] = hits
            plan = [{"name": r["name"], "files": r["files"], "bytes": r["bytes"],
                     "nodes": nodes.get(r["name"], [])} for r in rows]
            if body.get("dry_run"):
                return 200, {"ok": True, "dry_run": True, "plan": plan}
            import shutil as _sh
            deleted, failed = [], []
            for r in rows:
                for f in [r["path"]] + list(r["files"]):
                    if not _fs_inside_roots(f):
                        failed.append({"path": f, "error": "outside the bridge's folders"})
                        continue
                    try:
                        if os.path.isdir(f):
                            _sh.rmtree(f)
                            deleted.append(f)
                        elif os.path.isfile(f):
                            os.remove(f)
                            deleted.append(f)
                    except OSError as exc:
                        failed.append({"path": f, "error": str(exc)})
            return 200, {"ok": True, "plan": plan, "deleted": deleted, "failed": failed}

        def _blender_plan(self, body):
            """MICRO-OTTIMIZZA-3 · what a Blender job will make, before it starts:
            ``{op, source | blend + object, levels?, size?, use?}`` → ``{ok,
            op, blender, outputs: [{path, name, exists, level}], estimate_mb,
            heavy}`` or ``{ok: false, error}``. The names are s3Dgraphy's
            (``variant_path``): ``<model>@lodN-realtime.glb`` for the
            experiences' set, ``<model>@atlas.glb`` for a re-baked atlas, the
            object's name for a datablock of a .blend."""
            import em_blender as BL
            import em_optimize as O
            from s3dgraphy.project_tree import variant_path, find_project_root
            op = str(body.get("op") or "")
            if op in ("measure", "apply_use"):
                return self._use_plan(body, op)
            if op not in ("probe", "objects", "lod_set", "atlas", "prepare"):
                return {"ok": False, "error": f"unknown Blender operation {op!r}"}
            blender = str(body.get("blender") or "") or BL.current()
            if not blender or not os.path.isfile(blender):
                return {"ok": False, "error": "Blender is not here: choose it in Settings › Third-party tools"}
            if op == "probe":
                return {"ok": True, "op": op, "blender": blender, "outputs": [], "estimate_mb": 400, "heavy": False}
            blend = ""
            if body.get("blend"):
                blend, err = self._fs_resolve(os.path.abspath(os.path.expanduser(str(body["blend"]))), want="file")
                if err:
                    return {"ok": False, "error": err[1]}
                if not blend.lower().endswith(".blend"):
                    return {"ok": False, "error": "a .blend is wanted"}
            if op == "objects":
                if not blend:
                    return {"ok": False, "error": "objects wants a .blend"}
                return {"ok": True, "op": op, "blender": blender, "blend": blend, "outputs": [],
                        "estimate_mb": BL.memory_mb(op, os.path.getsize(blend)), "heavy": False}
            obj = str(body.get("object") or "")
            if blend:
                if not obj:
                    return {"ok": False, "error": "which object of the .blend?"}
                source = os.path.join(os.path.dirname(blend), obj)
                bytes_in, tex = os.path.getsize(blend), 0
            else:
                source, err = self._fs_resolve(os.path.abspath(os.path.expanduser(str(body.get("source") or ""))), want="file")
                if err:
                    return {"ok": False, "error": err[1]}
                if not source.lower().endswith((".obj", ".glb", ".gltf")):
                    return {"ok": False, "error": "Blender reads here a .obj, .glb or .gltf (or an object of a .blend)"}
                bytes_in, tex = O._set_bytes(source)
            if op == "prepare" and not blend:
                return {"ok": False, "error": "«Prepare for a use» works on an object of a .blend"}
            root = find_project_root(source)
            outputs = []
            if op == "lod_set":
                levels = max(1, min(4, int(body.get("levels") or 3)))
                for i in range(1, levels + 1):
                    outputs.append({"level": f"lod{i}", "path": variant_path(_variant_stem_source(source), f"lod{i}", "realtime", root=root)})
            elif op == "atlas":
                outputs.append({"level": "", "path": variant_path(_variant_stem_source(source), "", "atlas", root=root)})
            else:
                use = [u for u in (body.get("use") or ["realtime"]) if isinstance(u, str)]
                outputs.append({"level": str(body.get("level") or "lod3"),
                                "path": variant_path(_variant_stem_source(source), str(body.get("level") or "lod3"), use[0] if use else "realtime", root=root)})
            for o in outputs:
                o["name"] = os.path.basename(o["path"])
                o["exists"] = os.path.exists(o["path"])
                if not _fs_inside_roots(o["path"]):
                    o["error"] = f"{o['path']} is outside the folders this bridge serves"
            return {"ok": True, "op": op, "blender": blender, "blend": blend, "object": obj, "source": source,
                    "outputs": outputs, "estimate_mb": BL.memory_mb(op, bytes_in, tex), "heavy": True,
                    "ceiling_mb": O.memory_ceiling_mb()}

        def _use_plan(self, body, op):
            """MICRO-PREPARA-DIAGNOSI · a .blend measured (``measure``, light)
            or the ticks applied (``apply_use``, heavy) by EM Tools in Blender.
            The version goes in ``versions/`` beside the .blend under its
            canonical name, never over a file there unless ``replace``."""
            import em_blender as BL
            import em_optimize as O
            blender = str(body.get("blender") or "") or BL.current()
            if not blender or not os.path.isfile(blender):
                return {"ok": False, "error": "Blender is not here: choose it in Settings › Third-party tools"}
            blend, err = self._fs_resolve(os.path.abspath(os.path.expanduser(str(body.get("blend") or ""))), want="file")
            if err or not blend.lower().endswith(".blend"):
                return {"ok": False, "error": (err[1] if err else "a .blend is wanted")}
            plan = {"ok": True, "op": op, "blender": blender, "blend": blend, "object": "",
                    "source": blend, "outputs": [], "heavy": op == "apply_use",
                    "estimate_mb": BL.memory_mb("objects" if op == "measure" else "prepare_blend",
                                                os.path.getsize(blend)),
                    "ceiling_mb": O.memory_ceiling_mb()}
            if op == "apply_use":
                try:
                    from s3dgraphy.resources import use_profiles as UP
                    prof = UP.profile(str(body.get("profile") or "webxr"))
                except (ImportError, ValueError) as exc:
                    return {"ok": False, "error": str(exc)}
                model = str(body.get("model") or os.path.splitext(os.path.basename(blend))[0])
                level = str(body.get("level") or "lod0")
                folder = UP.versions_folder(blend)
                # MICRO-VERSIONI-PER-USO · a use's name (``mobile-webxr-2k``)
                # is the file's: ``<model>@mobile-webxr-2k.glb``
                name = UP.version_file_name(model, level, prof)
                path = os.path.join(folder, name[:-5] if name.endswith(".gltf") else name)
                exists = os.path.exists(path)
                plan["outputs"] = [{"level": level, "path": path, "name": name, "exists": exists}]
                if not _fs_inside_roots(path):
                    return {"ok": False, "error": f"{path} is outside the folders this bridge serves"}
                if exists and not body.get("replace"):
                    # MICRO-CODA-VISTA-2 · the file there, said with its path:
                    # the page offers «Sostituisci» / «Usa quello che c'è»
                    return {"ok": False, "error": f"{name} is already in versions/ (made before)",
                            "exists": True, "path": path, "name": os.path.basename(path)}
            return plan

        def _use_job(self, body, plan):
            import em_blender as BL
            import em_optimize as O
            op, blender = plan["op"], plan["blender"]
            args = {"op": op, "objects": [str(x) for x in body.get("objects") or []],
                    "container": str(body.get("container") or ""),
                    "s3dgraphy_resources": _s3dgraphy_resources_dir()}
            if op == "apply_use":
                args.update({"profile": str(body.get("profile") or "webxr"),
                             "checked": [str(x) for x in body.get("checked") or []],
                             "params": body.get("params") if isinstance(body.get("params"), dict) else {},
                             "model": str(body.get("model") or ""), "level": str(body.get("level") or "lod0"),
                             "replace": bool(body.get("replace"))})

            def target(job):
                job.stage = os.path.basename(plan["blend"])
                run = BL.run_op(job, blender, args, plan["blend"], timeout=900 if op == "measure" else 4 * 3600)
                res = run["result"] or {}
                return {"op": op, "blender": blender, "seconds": run["seconds"], "peak_mb": run["peak_mb"],
                        "result": res, "outputs": plan["outputs"]}
            what = {"measure": "measure for a use", "apply_use": "prepare for a use"}[op]
            job = O.submit("blender", {"op": op, "sources": [plan["blend"]]}, target,
                           heavy=plan["heavy"], estimate_mb=plan["estimate_mb"],
                           label=f"Blender · {what} · {os.path.basename(plan['blend'])}",
                           tool="blender" if op == "apply_use" else "blender_read", reads=[plan["blend"]],
                           writes=[o["path"] for o in plan.get("outputs") or [] if o.get("path")])
            self._json({"ok": True, "job": job.id, "plan": plan}, 202)

        # ── MICRO-BLEND-OFFICINA-1 · the .blend as a folder, checked ─────────

        def _blend_of(self, body):
            """(path of the .blend asked, error)."""
            blend, err = self._fs_resolve(os.path.abspath(os.path.expanduser(str(body.get("blend") or ""))),
                                          want="file")
            if err:
                return "", err[1]
            if not blend.lower().endswith(".blend"):
                return "", "a .blend is wanted"
            return blend, ""

        def _officina_job(self, body):
            """``POST /jobs {kind: blender, op: inventory, blend, doc?, doc_path?,
            source?}`` → a LIGHT job: Blender headless reads the .blend (EM Tools'
            ``blend_officina.collect``), the bridge answers s3Dgraphy's inventory
            (``blend_folder.normalize``), its tree, the session rule
            (``session_state``) and, with the document open in EMStudio,
            «Check against the graph» (``blend_folder.check`` on the disk's
            stamps beside the em.json ``doc_path``).

            ``{op: blend_apply, blend, rows, doc?, doc_path?, confirm}`` → the
            ticked rows applied by a BACKGROUND Blender that saves — only when no
            Blender has the file open (else 409 ``{route: session}``: the page
            sends them to that Blender through the sidecar), only with
            ``confirm``, and only if the file did not change since it was read."""
            import tempfile
            import em_blender as BL
            import em_optimize as O
            try:
                from s3dgraphy.resources import blend_folder as BF
            except ImportError as exc:
                self._fail(501, f"this s3dgraphy cannot read a .blend as a folder: {exc}")
                return
            op = str(body.get("op"))
            blender = str(body.get("blender") or "") or BL.current()
            if not blender or not os.path.isfile(blender):
                self._fail(400, "Blender is not here: choose it in Settings › Third-party tools")
                return
            blend, err = self._blend_of(body)
            if err:
                self._fail(400, err)
                return
            doc = body.get("doc") if isinstance(body.get("doc"), dict) else None
            em_folder = os.path.dirname(str(body.get("doc_path") or "")) if body.get("doc_path") else ""
            rule = BF.session_state(blend, read_mtime=body.get("read_mtime"))
            if op == "blend_apply":
                if rule["route"] != "background":
                    self._json({"ok": False, "route": rule["route"], "error": rule["say"], "session": rule}, 409)
                    return
                if not body.get("confirm"):
                    self._json({"ok": False, "route": "confirm", "error": "a background Blender saves this .blend: "
                                "confirm first", "session": rule}, 409)
                    return
            em_json = ""
            if doc is not None and op != "compose":
                # the COPY of the graph a background Blender works on. For
                # «Apply» it sits BESIDE the em.json open in EMStudio (hidden,
                # removed at the end), so what EM Tools writes relative to it —
                # a master's url, a version's — holds for the original too;
                # Blender never writes the original (MICRO-BLEND-OFFICINA-2, 4)
                beside = os.path.dirname(str(body.get("doc_path") or "")) if op == "blend_apply" else ""
                if beside and not os.path.isdir(beside):
                    beside = ""
                fd, em_json = tempfile.mkstemp(prefix=".emstudio-officina-", suffix=".em.json",
                                               dir=beside or None)
                with os.fdopen(fd, "w", encoding="utf-8") as fh:
                    json.dump(doc, fh)
            args = {"op": op}
            run_blend = blend
            if op == "compose":
                # «Compose a .blend for…» (point 2): s3Dgraphy's plan, EM Tools'
                # hands, an EMPTY Blender saved as ``out`` — never over a file
                plan = body.get("plan") if isinstance(body.get("plan"), dict) else None
                out_path = os.path.abspath(os.path.expanduser(str(body.get("out") or "")))
                if not plan or not plan.get("sources"):
                    self._fail(400, "compose wants the plan (POST /blend/compose-plan)")
                    return
                if not out_path.lower().endswith(".blend") or os.path.exists(out_path):
                    self._fail(400, "the working .blend must be a new .blend file")
                    return
                if not _fs_inside_roots(os.path.dirname(out_path)):
                    self._fail(403, "outside the bridge's folders")
                    return
                args.update({"plan": plan, "out": out_path})
                run_blend = ""
            if op == "blend_apply":
                args.update({"rows": [r for r in body.get("rows") or [] if isinstance(r, dict)],
                             "em_json": em_json, "em_folder": em_folder, "save": True,
                             "read_mtime": rule.get("mtime") if body.get("read_mtime") is None
                             else body.get("read_mtime")})

            def target(job):
                job.stage = os.path.basename(blend)
                try:
                    run = BL.run_op(job, blender, args, run_blend, timeout=900 if op == "inventory" else 4 * 3600)
                finally:
                    if em_json:
                        try:
                            os.remove(em_json)
                        except OSError:
                            pass
                res = run["result"] or {}
                out = {"op": op, "blend": blend, "seconds": run["seconds"], "peak_mb": run["peak_mb"]}
                if op in ("blend_apply", "compose"):
                    out["result"] = res
                    return out
                inv = BF.normalize(res)
                out.update({"inventory": inv, "tree": BF.tree(inv),
                            "session": BF.session_state(blend), "dirty_in_session": bool(rule.get("dirty"))})
                if doc is not None:
                    files = BF.disk_files(doc, em_folder) if em_folder else {}
                    chk = BF.check(inv, doc, files=files, source="disk", em_folder=em_folder)
                    chk["nodes"] = BF.node_states(chk)
                    # MICRO-BLEND-OFFICINA-3 (3) · each object with the graph's
                    # tags: the version in the scene against the last registered
                    try:
                        from s3dgraphy.resources import graph_compose as GC
                        from s3dgraphy import api as _api
                        chk["before_after"] = _before_after_now(None, GC, _api.load_emjson(doc)[0],
                                                                inv.get("objects") or [], {}, em_folder)
                    except ImportError:
                        chk["before_after_missing"] = "s3dgraphy ≥ 1.6.0.dev80"
                    except Exception as exc:  # noqa: BLE001 — the check stands without it
                        chk["before_after_error"] = str(exc)
                    out["check"] = chk
                return out
            what = {"inventory": "the .blend as a folder", "blend_apply": "apply to the .blend",
                    "compose": "compose a working .blend"}[op]
            heavy = op in ("blend_apply", "compose")
            job = O.submit("blender", {"op": op, "sources": [blend]}, target, heavy=heavy,
                           estimate_mb=BL.memory_mb("objects" if op == "inventory" else "prepare",
                                                    os.path.getsize(blend)),
                           label=f"Blender · {what} · {os.path.basename(blend)}",
                           # blend_apply saves the .blend: it writes it; compose writes a new one
                           tool="blender" if heavy else "blender_read",
                           reads=[blend] if op != "blend_apply" else [],
                           writes=[blend] if op == "blend_apply" else [out_path] if op == "compose" else [])
            self._json({"ok": True, "job": job.id, "session": rule}, 202)

        def _compose_plan(self, body):
            """``POST /blend/compose-plan {blend, inventory, profile, how,
            only_needed, names?}`` → s3Dgraphy's ``blend_room.compose_plan`` on
            the inventory the page holds, plus the working .blend's default
            path beside the .blend (``<stem>_<profile>.blend``, ``-2``… never
            over a file) and the profiles."""
            from s3dgraphy.resources import blend_room as BR
            blend, err = self._blend_of(body)
            if err:
                return 400, {"ok": False, "error": err}
            inv = body.get("inventory")
            if not isinstance(inv, dict) or not isinstance(inv.get("objects"), list):
                return 400, {"ok": False, "error": "the .blend's inventory is wanted (read it as a folder first)"}
            profile = str(body.get("profile") or "modelling")
            how = "append" if body.get("how") == "append" else "link"
            names = body.get("names") if isinstance(body.get("names"), list) else None
            try:
                plan = BR.compose_plan(inv, profile, how=how, only_needed=body.get("only_needed", True) is not False,
                                       names=names)
            except ValueError as exc:
                return 400, {"ok": False, "error": str(exc)}
            stem = os.path.splitext(blend)[0]
            out = f"{stem}_{profile}.blend"
            n = 2
            while os.path.exists(out):
                out = f"{stem}_{profile}-{n}.blend"
                n += 1
            return 200, {"ok": True, "plan": plan, "out": out, "profiles": list(BR.PROFILE_KINDS),
                         "kinds": {k: list(v) for k, v in BR.PROFILE_KINDS.items()}}

        def _master_place(self, body):
            """``POST /blend/master-place {doc_path, container, branch?,
            registered?, blend?}`` → s3Dgraphy's ``blend_room.master_place``
            (D5): ``master/`` in the container's folder, ``_master/<container>/``
            beside the em.json when it has none, a registered master respected."""
            from s3dgraphy.resources import blend_room as BR
            from s3dgraphy.resources import blend_folder as BF
            doc_path = str(body.get("doc_path") or "")
            em_folder = os.path.dirname(doc_path) if doc_path else ""
            root = ""
            try:
                from s3dgraphy.project_tree import find_project_root
                root = find_project_root(doc_path or str(body.get("blend") or "")) or ""
            except Exception:  # noqa: BLE001
                root = ""
            if not root and em_folder:
                root = os.path.dirname(em_folder)
            branch = str(body.get("branch") or "") or (BF.branch_of(str(body.get("blend") or ""), root)
                                                         if body.get("blend") else "")
            got = BR.master_place(project_root=root, em_folder=em_folder or root,
                                  container=str(body.get("container") or ""), branch=branch,
                                  registered=str(body.get("registered") or ""))
            return 200, {"ok": True, **got, "versions": BR.versions_place(got["folder"]),
                         "root": root, "branch": branch}

        # ── MICRO-BLEND-OFFICINA-3 · Consolida per… / Componi dal grafo ───────

        def _graph_of(self, body):
            """The graph of ``doc`` (the one open in EMStudio) and the folder
            of its em.json (``doc_path``), "" in a browser without a path."""
            from s3dgraphy import api
            doc = body["doc"]
            # MICRO-PT102 · a graph born with File ▸ New has no header yet (the
            # page writes it on Save): it is an em.json all the same, so the
            # doors (source list, DosCo, «Porta dentro…», GIS) read it instead
            # of refusing «not an em.json document (format=None)»
            if isinstance(doc, dict) and "graph" in doc and not (doc.get("header") or {}).get("format"):
                from s3dgraphy.exporter.emjson_exporter import FORMAT_VERSION
                doc = {**doc, "header": {**(doc.get("header") or {}),
                                         "format": "em.json", "version": FORMAT_VERSION}}
            graph, _w = api.load_emjson(doc)
            doc_path = str(body.get("doc_path") or "")
            return graph, (os.path.dirname(os.path.abspath(os.path.expanduser(doc_path))) if doc_path else "")

        def _resolved_for(self, graph, body, em_folder):
            """The resolver's answers (``locate``: id, state, path) the page
            sent — those the Archive already has — else asked here as
            /files-state asks them (the project's tree, the em.json's folder,
            the cache by sha256, the room's store when a room is given)."""
            got = body.get("resolved")
            if isinstance(got, list) and got:
                return [r for r in got if isinstance(r, dict) and r.get("id")], False
            states = body.get("states")
            if isinstance(states, dict) and states:
                return [{"id": str(k), "state": str(v), "path": ""} for k, v in states.items()], False
            from s3dgraphy import api
            from s3dgraphy.project_tree import find_project_root
            folders = [em_folder] if em_folder else []
            folders += [os.path.abspath(os.path.expanduser(f)) for f in body.get("folders") or [] if f]
            root = str(body.get("project_root") or "") or next(
                (r for r in (find_project_root(f) for f in folders) if r), None)
            caches = [d for d in ((os.path.join(root, ".em_cache"), os.path.join(root, "em_cache", "files"))
                                  if root else ()) if os.path.isdir(d)]
            res = _resolve_cloud_safe(api.resolve_files, graph, project_root=root, base_dirs=folders,
                                      cache_dirs=caches, on_node=_room_probe(body.get("room")))
            return res, True

        def _disk_resolved(self, graph, body, em_folder, ids=None):
            """The resolver on THIS computer only (no room), each file found
            hashed and verified against its stamp (``verify``): the paths to
            measure and the files modified after their stamp. ``ids``: only
            those resources. The hashes are kept by path, size and time."""
            from s3dgraphy.project_tree import find_project_root
            from s3dgraphy.resources import locate as L
            folders = [em_folder] if em_folder else []
            folders += [os.path.abspath(os.path.expanduser(f)) for f in body.get("folders") or [] if f]
            root = str(body.get("project_root") or "") or next(
                (r for r in (find_project_root(f) for f in folders) if r), None)
            kw = dict(project_root=root, base_dirs=folders, hasher=_sha256_memo)
            try:
                # MICRO-TESTATA-CLOUD · a file in the cloud is never read: not
                # hashed, not measured — «in_cloud», estimated from the graph
                if ids is None:
                    return _resolve_cloud_safe(L.resolve_graph, graph, verify=True, **kw)
                want = set(ids)
                return [_resolve_cloud_safe(L.resolve, e, verify=True, **kw)
                        for e in L.entries_of(graph) if e["id"] in want]
            except TypeError:          # an s3dgraphy without verify
                return L.resolve_graph(graph, **kw) if ids is None else []

        def _consolidate(self, body):
            """``POST /consolidate {doc, doc_path?, platform, states? | resolved?,
            in_room?, models?}`` → s3Dgraphy's ``consolidate``: one row per
            published model (the floor mobile webXR, the best for the platform,
            the opportune, the sufficient, the presence), the totals, the counts.
            Nothing is written."""
            from s3dgraphy.resources import consolidate as C
            graph, em_folder = self._graph_of(body)
            res, here = self._resolved_for(graph, body, em_folder)
            states = {str(r["id"]): str(r.get("state") or "") for r in res if r.get("state")}
            models = body.get("models") if isinstance(body.get("models"), list) else None
            extra = {}
            if hasattr(C, "measure_from_disk") and body.get("measure", True) is not False:
                # MICRO-CONSOLIDA-2 · the files on this computer measured, and
                # verified against their stamps (hashed once per path/size/time)
                disk = self._disk_resolved(graph, body, em_folder)
                # MICRO-ASSETS-3TZ · the measures of /assets/list (by sha256,
                # kept between calls, never a file in the cloud), not again
                extra = {"measure": _measure_by_sha(disk), "changed": C.changed_from(disk)}
            out = C.consolidate(graph, str(body.get("platform") or "heriverse"), models=models,
                                states=states, in_room=bool(body.get("in_room")), **extra)
            out["platforms"] = [{"id": k, "label": v.get("label"), "label_it": v.get("label_it")}
                                for k, v in C.PLATFORMS.items()]
            out["resolved_here"] = here
            return 200, {"ok": True, **out}

        def _asset_list(self, body):
            """``POST /assets/list {doc, doc_path?, states? | resolved?, in_room?,
            models?, measure?}`` → s3Dgraphy's ``asset_list`` (Archive › Asset,
            MICRO-ARCHIVE-ASSET): each asset with its versions and textures,
            state and proposal per target, the study's textures once, the
            totals. The files on this computer measured (a cache by sha256)
            and verified against their stamps. Nothing is written."""
            try:
                from s3dgraphy.resources import asset_list as AL
            except ImportError as exc:
                return 501, {"ok": False, "error": f"this s3dgraphy has no asset_list "
                                                   f"(s3dgraphy ≥ 1.6.0.dev82 is needed): {exc}"}
            from s3dgraphy.resources import consolidate as C
            # MICRO-ARCHIVE-ASSET-2 · where it is, for the page that waits
            token = str(body.get("progress") or "")
            _asset_progress(token, "graph", 0, 0)
            graph, em_folder = self._graph_of(body)
            _asset_progress(token, "resolve", 0, len(getattr(graph, "nodes", []) or []))
            res, here = self._resolved_for(graph, body, em_folder)
            states = {str(r["id"]): str(r.get("state") or "") for r in res if r.get("state")}
            models = body.get("models") if isinstance(body.get("models"), list) else None
            extra = {}
            disk = []
            tiles = None
            if body.get("measure", True) is not False:
                disk = self._disk_resolved(graph, body, em_folder)
                # MICRO-ARCHIVE-ASSET-3 · a tileset's tiles against each band;
                # MICRO-ASSETS-3TZ · measured first, in their own phase
                # («3. tileset… n di N tile»), a sample over TILES_SAMPLE_OVER
                # unless «Misura tutto» (``tiles_full``)
                tiles = _tiles_by_path(disk, token=token, full=bool(body.get("tiles_full")))
                if tiles is not None and "tiles" in getattr(AL.asset_list, "__code__").co_varnames:
                    extra["tiles"] = tiles
                    for r in disk:
                        p = str(r.get("path") or "")
                        if p.lower().endswith(".3tz") or os.path.basename(p).lower() == "tileset.json":
                            tiles({"id": r.get("id")})
                _asset_progress(token, "measure", 0, len({r.get("path") for r in disk if str(r.get("path") or "").lower().endswith((".glb", ".gltf"))}))
                extra.update({"measure": _measure_by_sha(disk, progress=lambda n, t: _asset_progress(token, "measure", n, t)),
                              "changed": C.changed_from(disk)})
                for r in disk:
                    states.setdefault(str(r.get("id")), str(r.get("state") or ""))
            # MICRO-TESTATA-CLOUD · what this computer says now of a file in
            # the cloud wins over a state the page sent (from an older look)
            cloud = {str(r.get("id")): r["cloud_path"] for r in (disk if extra else []) if r.get("cloud_path")}
            for rid in cloud:
                states[rid] = "in_cloud"
            out = AL.asset_list(graph, models=models, states=states, in_room=bool(body.get("in_room")), **extra)
            if cloud:
                _cloud_paths_on_versions(graph, out, cloud)
            if "tiles" in extra:
                _tiles_estimated_on(out, tiles.estimated)
            _asset_progress(token, "done", out.get("counts", {}).get("assets", 0), out.get("counts", {}).get("assets", 0))
            out["resolved_here"] = here
            return 200, {"ok": True, **out}

        def _graph_compose_plan(self, body):
            """``POST /graph/compose-plan {doc, doc_path, profile, how,
            containers?, epochs?, models?, resolved?, in_room?, prefer?}`` →
            s3Dgraphy's ``compose_from_graph`` (working profiles only: a
            publication profile answers ``go: consolidate``), the working
            .blend's default path in the project's folder (``<em.json
            stem>_<profile>.blend``, ``-2``… never over a file) and the working
            profiles."""
            from s3dgraphy.resources import graph_compose as GC
            graph, em_folder = self._graph_of(body)
            if not em_folder:
                return 400, {"ok": False, "error": "the em.json's folder is wanted (doc_path): "
                                                   "a study with no file cannot say where its files are"}
            res, here = self._resolved_for(graph, body, em_folder)
            from s3dgraphy.project_tree import find_project_root
            project = str(body.get("project_root") or "") or find_project_root(em_folder) or os.path.dirname(em_folder)
            lst = lambda k: [str(x) for x in body[k]] if isinstance(body.get(k), list) and body[k] else None  # noqa: E731
            how = "append" if body.get("how") == "append" else "link"
            plan = GC.compose_from_graph(graph, str(body.get("profile") or "modelling"), em_folder=em_folder,
                                         project_folder=project, containers=lst("containers"), epochs=lst("epochs"),
                                         models=lst("models"), how=how, resolved=res,
                                         in_room=bool(body.get("in_room")), prefer=str(body.get("prefer") or ""))
            stem = os.path.basename(str(body.get("doc_path") or "study")).split(".")[0] or "study"
            out = os.path.join(project, f"{stem}_{plan['profile']}.blend")
            n = 2
            while os.path.exists(out):
                out = os.path.join(project, f"{stem}_{plan['profile']}-{n}.blend")
                n += 1
            return 200, {"ok": True, "plan": plan, "out": out, "project": project, "resolved_here": here,
                         "profiles": [{"id": k, "label_it": GC.LABELS_IT.get(k, k)} for k in GC.WORK_PROFILES]}

        def _before_after(self, body):
            """``POST /graph/before-after {doc, doc_path?, objects}`` → for each object that
            carries the graph's tags (``{name, props}`` of the inventory) the
            version in the scene, the last in the graph, who and when, the
            action (s3Dgraphy's ``graph_compose.before_after``)."""
            from s3dgraphy.resources import graph_compose as GC
            graph, em_folder = self._graph_of(body)
            objs = [o for o in body.get("objects") or [] if isinstance(o, dict)]
            rows = _before_after_now(self, GC, graph, objs, body, em_folder)
            return 200, {"ok": True, "rows": rows,
                         "counts": {k: sum(1 for r in rows if r["state"] == k)
                                    for k in ("aligned", "newer", "revised", "modified", "unknown")}}

        def _containers(self, body):
            """MICRO-ASSETS-LIVELLI · ``POST /graph/containers {doc, op, …}`` —
            the containers by hand in Archive › Assets, each gesture one of
            s3Dgraphy's (``resources.alternatives``), answered as a delta the
            page applies in one undo step: ``member {ids, group, move_from?}``
            (a piece of the group: m:n, a move with ``move_from``),
            ``alternative {ids, group}`` (it replaces the whole group:
            ``declare_alternative``), ``create {label, epoch?, document?,
            ids?}``, ``rename {group, label}``, ``empty {group}``, ``remove
            {group}`` (an empty one), ``active {group, which, use}`` (the
            alternative lit, kept in the graph). The files never move."""
            from s3dgraphy.resources import alternatives as ALT

            def _publish(graph, group, body):
                nd = body.get("new_document") if isinstance(body.get("new_document"), dict) else None
                epoch = str(body.get("epoch") or "") or None
                did = ALT.new_document(graph, str(nd.get("name") or ""), description=str(nd.get("description") or ""),
                                       date=nd.get("date"), author_id=nd.get("author") or None,
                                       epoch_id=epoch) if nd else str(body.get("document") or "")
                if did and graph.find_node_by_id(did) is None:
                    raise ValueError(f"{did!r} is not a node of this graph")
                if not did and not epoch:
                    raise ValueError("no document nor epoch to give the container")
                # the edges create_container writes: Document → container, Epoch → container
                for src in (did, epoch):
                    if src and not any(e.edge_type == "has_representation_model" and e.edge_source == src and e.edge_target == group for e in graph.edges):
                        graph.add_edge(f"{src}_has_representation_model_{group}", src, group, "has_representation_model")
                return {"group": group, "document": did, "born": bool(nd)}
            def _card(graph, group, steps):
                """MICRO-TESTATE-COERENTI p.9 · the bonds of a container, in order:
                publish / unpublish {document}, epoch {epoch, mode} / unepoch
                {epoch}, alternative / unalternative {id}, member / leave {id},
                rename {label}, into {parent} — s3Dgraphy's rules only."""
                from s3dgraphy import epoch_scope as ES
                done = []
                for st in steps if isinstance(steps, list) else []:
                    k = str(st.get("op") or "")
                    if k == "publish":
                        d = str(st.get("document") or "")
                        if graph.find_node_by_id(d) is None:
                            raise ValueError(f"{d!r} is not a node of this graph")
                        if not any(e.edge_type == "has_representation_model" and e.edge_source == d and e.edge_target == group for e in graph.edges):
                            graph.add_edge(f"{d}_has_representation_model_{group}", d, group, "has_representation_model")
                    elif k == "unpublish":
                        ALT.unpublish_container(graph, group, str(st.get("document") or ""))
                    elif k == "epoch":
                        ES.move_to_epoch(graph, [group], str(st.get("epoch") or ""), mode=str(st.get("mode") or "extend"))
                    elif k == "unepoch":
                        for e in list(graph.edges):
                            if e.edge_type == "has_representation_model" and e.edge_target == group and e.edge_source == st.get("epoch"):
                                graph.remove_edge(e.edge_id)
                    elif k == "alternative":
                        ALT.declare_alternative(graph, str(st.get("id") or ""), group)
                    elif k == "unalternative":
                        ALT.remove_alternative(graph, group, str(st.get("id") or ""))
                    elif k == "member":
                        ALT.put_in_container(graph, str(st.get("id") or ""), group)
                    elif k == "leave":
                        ALT.leave_container(graph, str(st.get("id") or ""), group)
                    elif k == "rename":
                        ALT.rename_container(graph, group, str(st.get("label") or ""))
                    elif k == "into":
                        ALT.put_in_container(graph, group, str(st.get("parent") or ""))
                    else:
                        raise ValueError(f"unknown step of the card {k!r}")
                    done.append(k)
                return {"group": group, "done": done}
            graph, _f = self._graph_of(body)
            op = str(body.get("op") or "")
            ids = [str(x) for x in body.get("ids") or [] if x]
            group = str(body.get("group") or "")
            fns = {
                "member": lambda: [ALT.put_in_container(graph, i, group, move_from=str(body.get("move_from") or "") or None)
                                   for i in ids],
                "alternative": lambda: [ALT.declare_alternative(graph, i, group) for i in ids],
                "create": lambda: ALT.create_container(graph, str(body.get("label") or ""),
                                                       epoch_id=str(body.get("epoch") or "") or None,
                                                       document_id=str(body.get("document") or "") or None,
                                                       members=ids,
                                                       **({"document": body["new_document"]} if isinstance(body.get("new_document"), dict) else {})),
                # MICRO-SPAZIO-CONTAINER · a Document born for a container already there,
                # publishing it (Document → container), and the members' epochs aligned
                "document": lambda: _publish(graph, group, body),
                "align": lambda: ALT.align_member_epochs(graph, group, dry_run=bool(body.get("dry_run"))),
                "rename": lambda: ALT.rename_container(graph, group, str(body.get("label") or "")),
                "empty": lambda: ALT.empty_container(graph, group),
                "remove": lambda: ALT.remove_container(graph, group),
                "active": lambda: ALT.set_active_alternative(graph, group, body.get("which") or None,
                                                             use=str(body.get("use") or "*")),
                # MICRO-TESTATE-COERENTI p.9/p.10 · a bond taken off, a member out,
                # a container inside another
                "leave": lambda: [ALT.leave_container(graph, i, group) for i in ids],
                "unpublish": lambda: ALT.unpublish_container(graph, group, str(body.get("document") or "")),
                "unalternative": lambda: [ALT.remove_alternative(graph, group, i) for i in ids],
                "subcontainer": lambda: ALT.put_in_container(graph, group, str(body.get("parent") or "")),
                # p.9 · the card «Completa il container»: several bonds in ONE delta (one undo)
                "card": lambda: _card(graph, group, body.get("steps") or []),
            }
            if op not in fns:
                return 400, {"ok": False, "error": f"unknown container gesture {op!r}"}
            names = {n.node_id: n.name for n in graph.nodes}
            got, delta = self._gis_delta(graph, fns[op])
            delta["nodes_renamed"] = [{"id": n.node_id, "name": n.name} for n in graph.nodes
                                      if n.node_id in names and names[n.node_id] != n.name]
            warnings = [w for x in (got if isinstance(got, list) else [got]) if isinstance(x, dict)
                        for w in x.get("warnings") or []]
            return 200, {"ok": True, "op": op, "got": got, "warnings": warnings, "delta": delta}

        def _master(self, body):
            """MICRO-E-PORTA-VERSIONI-COLORI p.2/p.3 · ``POST /graph/master {doc,
            op, model, …}`` — a model's master by hand (s3Dgraphy's
            ``resources.master_swap``), answered as a delta the page applies in
            one undo step: ``replace {model, resource | path, why?, by?}`` (a new
            master: a resource of the graph, or a file named by its path, made a
            resource here; the DTC records the replacement, the old master stays
            with its documents, its versions «da rigenerare»), ``promote {model,
            version?, by?}`` (a version promoted to master: the richest when not
            named). The files never move."""
            from s3dgraphy.resources import master_swap as MS
            from s3dgraphy.resources.files import add_resource
            graph, _f = self._graph_of(body)
            op = str(body.get("op") or "")
            model = str(body.get("model") or "")
            if graph.find_node_by_id(model) is None:
                return 400, {"ok": False, "error": f"{model!r} is not a node of this graph"}
            by = str(body.get("by") or "") or None

            def _replace():
                rid = str(body.get("resource") or "")
                path = str(body.get("path") or "").strip()
                if not rid and path:
                    name = os.path.basename(path.rstrip("/")) or path
                    res = add_resource(graph, name=name, kind="3d_model", tier="master",
                                       files=[{"path": path}])
                    rid = res.node_id if hasattr(res, "node_id") else str(res)
                if not rid:
                    raise ValueError("the new master is wanted: a resource or a path")
                return MS.replace_master(graph, model, rid, by=by, why=str(body.get("why") or ""))
            fns = {"replace": _replace,
                   "promote": lambda: MS.promote_version(graph, model, str(body.get("version") or "") or None, by=by)}
            if op not in fns:
                return 400, {"ok": False, "error": f"unknown master gesture {op!r}"}
            got, delta = self._gis_delta(graph, fns[op])
            return 200, {"ok": True, "op": op, "got": got, "warnings": [], "delta": delta}

        def _epoch_move(self, body):
            """MICRO-TESTATE-COERENTI p.12 · ``POST /graph/epoch-move {doc, ids,
            epoch, mode: move|extend, with_own?}`` — s3Dgraphy's
            ``epoch_scope.plan_epoch_move`` for the selection: per node from
            where to where, the nodes excluded with the reason, the chronology
            warnings, and the edges to add and remove. Nothing is written
            here: the page writes the plan in its document in one step."""
            from s3dgraphy import epoch_scope as ES
            graph, _f = self._graph_of(body)
            ids = [str(x) for x in body.get("ids") or [] if x]
            plan = ES.plan_epoch_move(graph, ids, str(body.get("epoch") or ""),
                                      mode=str(body.get("mode") or "move"), with_own=bool(body.get("with_own")))
            return 200, {"ok": True, "plan": plan}

        def _model_kind(self, body):
            """MICRO-TESTATE-COERENTI p.8 · ``POST /graph/model-kind {doc, id,
            kind: RM|RMDoc|RMSF, document?, unit?}`` — s3Dgraphy's
            ``epoch_scope.plan_model_kind``: the new node_type and the edges
            (who publishes it, whom it represents, its epochs) as the
            connections datamodel wants them. The page writes it."""
            from s3dgraphy import epoch_scope as ES
            graph, _f = self._graph_of(body)
            plan = ES.plan_model_kind(graph, str(body.get("id") or ""), str(body.get("kind") or ""),
                                      document_id=str(body.get("document") or "") or None,
                                      unit_id=str(body.get("unit") or "") or None)
            return 200, {"ok": True, "plan": plan}

        def _container_links(self, body):
            """MICRO-TESTATE-COERENTI p.9 · ``POST /graph/container-links {doc,
            group}`` — the four bonds of a container and a suggestion for each
            empty one (s3Dgraphy ``alternatives.container_links``)."""
            from s3dgraphy.resources import alternatives as ALT
            graph, _f = self._graph_of(body)
            return 200, {"ok": True, "links": ALT.container_links(graph, str(body.get("group") or ""))}

        def _asset_versions_remove(self, body):
            """MICRO-ASSETS-LIVELLI · ``POST /assets/versions/remove {doc,
            doc_path?, ids, keep_sha?, keep_textures?, dry_run}`` — versions
            removed WHERE THE GRAPH CITES THEM (not only in a ``versions/``
            folder): each id resolved on this computer, its files
            (s3Dgraphy's ``use_profiles.version_files``: the glb, or the
            glTF with its .bin and textures, the stamp and hints) and the
            nodes of the graph that go with it (the version, its
            ``resource_file`` nodes). A texture file whose sha256 is in
            ``keep_sha`` (another geometry uses it) stays, and is said; with
            ``keep_textures`` no image goes. Without ``dry_run`` the files
            are deleted (inside the bridge's folders only); the page removes
            the nodes from its document in one step."""
            from s3dgraphy.resources import use_profiles as UP
            graph, em_folder = self._graph_of(body)
            ids = [str(x) for x in body.get("ids") or [] if x]
            if not ids:
                return 400, {"ok": False, "error": "no version to remove"}
            keep_sha = {str(x).replace("sha256:", "") for x in body.get("keep_sha") or [] if x}
            keep_tex = bool(body.get("keep_textures"))
            found = {str(r.get("id")): r for r in self._disk_resolved(graph, body, em_folder, ids=ids)}
            import em_blender as BL
            plan = []
            for vid in ids:
                node = graph.find_node_by_id(vid)
                name = str(getattr(node, "name", "") or vid)
                r = found.get(vid) or {}
                path = str(r.get("path") or "")
                nodes = [{"id": vid, "name": name}] if node is not None else []
                for e in graph.edges:
                    if e.edge_source == vid and e.edge_type == "has_file":
                        f = graph.find_node_by_id(e.edge_target)
                        if f is not None and not any(x["id"] == f.node_id for x in nodes):
                            nodes.append({"id": f.node_id, "name": str(getattr(f, "name", "") or f.node_id)})
                if not path or not os.path.exists(path):
                    plan.append({"id": vid, "name": name, "files": [], "bytes": 0, "kept": [], "nodes": nodes,
                                 "where": "", "note": "not on this computer: only the graph's nodes go"})
                    continue
                vf = UP.version_files(path)
                kept = []
                files = list(vf["files"])
                for img in vf["images"]:
                    sha = ""
                    if keep_sha and not keep_tex:
                        try:
                            sha = BL._sha256(img)
                        except OSError:
                            sha = ""
                    if keep_tex or (sha and sha in keep_sha):
                        files.remove(img)
                        kept.append({"path": img, "shared": not keep_tex})
                plan.append({"id": vid, "name": name, "where": vf["path"], "files": files,
                             "bytes": sum(os.path.getsize(f) for f in files if os.path.isfile(f)),
                             "kept": kept, "nodes": nodes})
            if body.get("dry_run"):
                return 200, {"ok": True, "dry_run": True, "plan": plan}
            deleted, failed = [], []
            for p in plan:
                bad = 0
                for f in p["files"]:
                    # the roots are real paths (/private/tmp on macOS): so is the file
                    if not _fs_inside_roots(os.path.realpath(f)):
                        failed.append({"path": f, "error": "outside the bridge's folders"})
                        bad += 1
                        continue
                    try:
                        if os.path.isfile(f):
                            os.remove(f)
                            deleted.append(f)
                    except OSError as exc:
                        failed.append({"path": f, "error": str(exc)})
                        bad += 1
                # the page takes the version out of the graph only when its files went
                p["done"] = bad == 0
                where = p.get("where") or ""
                if where and os.path.isdir(where) and not p["kept"]:
                    # a glTF folder emptied of its files goes too (empty folders only)
                    for root, dirs, fs in sorted(os.walk(where), key=lambda x: -len(x[0])):
                        if not fs and not os.listdir(root):
                            try:
                                os.rmdir(root)
                            except OSError:
                                pass
            return 200, {"ok": True, "plan": plan, "deleted": deleted, "failed": failed}

        def _asset_texture_remove(self, body):
            """MICRO-ASSETS-LIVELLI · ``POST /assets/textures/remove {doc,
            doc_path?, ids, sha256, dry_run?}`` — a texture deleted: among the
            files of the versions ``ids`` (those that use it), the image files
            whose sha256 is ``sha256``. A texture INSIDE a .glb cannot be taken
            out from here: its version is named in ``embedded``. The page has
            already said which geometries are left without it."""
            from s3dgraphy.resources import use_profiles as UP
            import em_blender as BL
            graph, em_folder = self._graph_of(body)
            ids = [str(x) for x in body.get("ids") or [] if x]
            want = str(body.get("sha256") or "").replace("sha256:", "")
            if not ids or not want:
                return 400, {"ok": False, "error": "which texture, used by which versions?"}
            found = {str(r.get("id")): r for r in self._disk_resolved(graph, body, em_folder, ids=ids)}
            hits, embedded = [], []
            for vid in ids:
                path = str((found.get(vid) or {}).get("path") or "")
                if not path or not os.path.exists(path):
                    continue
                vf = UP.version_files(path)
                mine = []
                for img in vf["images"]:
                    try:
                        if BL._sha256(img) == want:
                            mine.append(img)
                    except OSError:
                        pass
                if mine:
                    hits += [m for m in mine if m not in hits]
                elif path.lower().endswith(".glb"):
                    embedded.append(vid)
            if body.get("dry_run"):
                return 200, {"ok": True, "dry_run": True, "files": hits, "embedded": embedded}
            deleted, failed = [], []
            for f in hits:
                if not _fs_inside_roots(os.path.realpath(f)):
                    failed.append({"path": f, "error": "outside the bridge's folders"})
                    continue
                try:
                    os.remove(f)
                    deleted.append(f)
                except OSError as exc:
                    failed.append({"path": f, "error": str(exc)})
            return 200, {"ok": True, "deleted": deleted, "embedded": embedded, "failed": failed}

        def _delta_of(self, graph, fn):
            """Run ``fn`` on the graph (a copy of the page's) and answer what
            changed as a DELTA the page applies in one undo step."""
            from s3dgraphy import api
            before_n = {n.node_id for n in graph.nodes}
            before_e = {getattr(e, "edge_id", None) for e in graph.edges}
            before_d = {n.node_id: json.dumps(getattr(n, "data", None) or {}, sort_keys=True, default=str)
                        for n in graph.nodes}
            got = fn()
            after_e = {getattr(e, "edge_id", None) for e in graph.edges}
            after_n = {n.node_id for n in graph.nodes}
            projected = api.graph_to_emjson(graph)
            g = projected["graph"] if "graph" in projected else projected
            changed = [n for n in g["nodes"] if n.get("id") in before_n
                       and json.dumps(n.get("data") or {}, sort_keys=True, default=str) != before_d.get(n.get("id"))]
            return got, {"nodes_added": [n for n in g["nodes"] if n.get("id") not in before_n],
                         "edges_added": [e for e in g["edges"] if e.get("id") not in before_e],
                         "edges_removed": sorted(x for x in before_e - after_e if x),
                         "nodes_removed": sorted(before_n - after_n),
                         "nodes_changed": [{"id": n["id"], "data": n.get("data") or {}} for n in changed]}

        def _register_new_version(self, body):
            """``POST /graph/register-new-version {doc, resource_id,
            checksum_now?, doc_path?}`` → «Registra come nuova versione»: the
            version's file was modified after its stamp; a revision at the same
            level with today's sha256 (s3Dgraphy's ``register_new_version``),
            answered as a delta. Without ``checksum_now`` the file is hashed
            here."""
            from s3dgraphy.resources import graph_compose as GC
            graph, em_folder = self._graph_of(body)
            rid = str(body.get("resource_id") or "")
            now = str(body.get("checksum_now") or "")
            size = None
            if not now:
                got = self._disk_resolved(graph, body, em_folder, ids=[rid])
                hit = next((r for r in got if r.get("changed")), None)
                if hit is None:
                    return 409, {"ok": False, "error": "the file is not modified after its stamp (or not here)"}
                now = str(hit.get("sha256_now") or "")
                try:
                    size = os.path.getsize(hit["path"])
                except OSError:
                    size = None
            try:
                got, delta = self._delta_of(graph, lambda: GC.register_new_version(
                    graph, rid, checksum=now, size_bytes=size, author=str(body.get("author") or "") or None))
            except ValueError as exc:
                return 400, {"ok": False, "error": str(exc)}
            return 200, {"ok": True, "version_id": got.get("version_id"), "level": got.get("level"),
                         "revises": got.get("revises"), "delta": delta}

        def _tileset_master(self, body):
            """``POST /graph/tileset-master {doc, tileset_id, container_id?,
            sources? | unavailable?}`` → the master of a tileset: with neither,
            what it is (``tileset_master``) and the candidates (the meshes of
            the container's members); with ``sources`` (resource ids) the
            ``tiling`` step from them, with ``unavailable`` the note — as a
            delta."""
            from s3dgraphy.resources import graph_compose as GC
            graph, _f = self._graph_of(body)
            tid = str(body.get("tileset_id") or "")
            cid = str(body.get("container_id") or "") or None
            srcs = [str(x) for x in body.get("sources") or [] if str(x)]
            note = str(body.get("unavailable") or "").strip()
            try:
                if not srcs and not note:
                    return 200, {"ok": True, "master": GC.tileset_master(graph, tid),
                                 "candidates": GC.master_candidates(graph, tid, cid)}
                got, delta = self._delta_of(graph, lambda: GC.declare_tileset_master(
                    graph, tid, srcs, unavailable=note or None, author=str(body.get("author") or "") or None))
            except ValueError as exc:
                return 400, {"ok": False, "error": str(exc)}
            return 200, {"ok": True, "said": got.get("say_it") or "", "declared": got.get("declared"),
                         "master": GC.tileset_master(graph, tid), "delta": delta}

        def _tileset_whole(self, body):
            """``POST /graph/tileset-whole {doc, tileset_id, container_id,
            document_id?}`` → s3Dgraphy's ``register_tileset_whole`` on a copy of
            the graph, answered as a DELTA the page applies in one undo step
            (edges and nodes added, edges and nodes removed: the hats the
            tileset had before lose it). Several documents → ``ask`` (the page
            asks which, then sends ``document_id``)."""
            from s3dgraphy import api
            from s3dgraphy.resources import graph_compose as GC
            graph, _f = self._graph_of(body)
            before_n = {n.node_id for n in graph.nodes}
            before_e = {getattr(e, "edge_id", None) for e in graph.edges}
            doc_id = str(body.get("document_id") or "") or None
            got = GC.register_tileset_whole(graph, str(body.get("tileset_id") or ""),
                                            str(body.get("container_id") or ""), document_id=doc_id)
            after_e = {getattr(e, "edge_id", None) for e in graph.edges}
            after_n = {n.node_id for n in graph.nodes}
            projected = api.graph_to_emjson(graph)
            g = projected["graph"] if "graph" in projected else projected
            delta = {"nodes_added": [n for n in g["nodes"] if n.get("id") not in before_n],
                     "edges_added": [e for e in g["edges"] if e.get("id") not in before_e],
                     "edges_removed": sorted(x for x in before_e - after_e if x),
                     "nodes_removed": sorted(before_n - after_n)}
            hat = got.get("hat") or {}
            return 200, {"ok": True, "document": got.get("document"), "ask": got.get("ask") or [],
                         "said": got.get("said") or "", "delta": delta,
                         "removed_hats": list(hat.get("removed_hats") or []),
                         "dropped_rm": list(hat.get("dropped_rm") or []),
                         "warnings": [str(w) for w in hat.get("warnings") or []]}

        def _compose_graph_job(self, body):
            """``POST /jobs {kind: blender, op: compose_graph, plan, out, room?}``
            → «Componi un .blend dal grafo»: the files the plan fetches from the
            room (``plan.fetch``: sha256 → ``<project>/em_cache/files/…``) are
            fetched first by the bridge, checked against their sha256 — the
            room's token stays here —, then EM Tools composes the plan in an
            EMPTY Blender (``blend_compose.compose_from_graph``), saved as
            ``out``: a new .blend, never over a file."""
            import em_blender as BL
            import em_optimize as O
            blender = str(body.get("blender") or "") or BL.current()
            if not blender or not os.path.isfile(blender):
                self._fail(400, "Blender is not here: choose it in Settings › Third-party tools")
                return
            plan = body.get("plan") if isinstance(body.get("plan"), dict) else None
            if not plan or not plan.get("ok") or not isinstance(plan.get("items"), list) or not plan["items"]:
                self._fail(400, "compose_graph wants the plan (POST /graph/compose-plan) with something to compose")
                return
            # resolved as the disk will (/tmp → /private/tmp): the roots are realpath'd
            out_path = _real_dest(os.path.abspath(os.path.expanduser(str(body.get("out") or ""))))
            if not out_path.lower().endswith(".blend") or os.path.exists(out_path):
                self._fail(400, "the working .blend must be a new .blend file")
                return
            if not _fs_inside_roots(os.path.dirname(out_path)):
                self._fail(403, "outside the bridge's folders")
                return
            fetch, seen = [], set()
            for f in plan.get("fetch") or []:
                if not isinstance(f, dict) or not f.get("sha256") or not f.get("to") or f["to"] in seen:
                    continue
                seen.add(f["to"])
                to = _real_dest(os.path.abspath(str(f["to"])))
                if os.sep + "em_cache" + os.sep not in to or not _fs_inside_roots(os.path.dirname(os.path.dirname(to))):
                    self._fail(403, f"a file of the room would go outside the project's cache: {to}")
                    return
                fetch.append({"sha256": str(f["sha256"]), "to": to})
            room = body.get("room") if isinstance(body.get("room"), dict) else None
            if fetch and not (room and room.get("base") and room.get("room_id")):
                self._fail(400, "the plan fetches files from the room, and no room was given")
                return
            size = sum(int((i.get("entry") or {}).get("size_bytes") or 0) for i in plan["items"]
                       if isinstance((i.get("entry") or {}).get("size_bytes"), (int, float)))

            def target(job):
                fetched = []
                for k, f in enumerate(fetch):
                    job.stage = "room"
                    job.progress = 0.5 * k / max(1, len(fetch))
                    got = _room_fetch(room, f["sha256"], f["to"])
                    fetched.append(got)
                    job.say(f"{os.path.basename(f['to'])}: {'already here' if got.get('already') else 'from the room'}")
                run = BL.run_op(job, blender, {"op": "compose_graph", "plan": plan, "out": out_path}, "")
                return {"op": "compose_graph", "out": out_path, "seconds": run["seconds"], "peak_mb": run["peak_mb"],
                        "fetched": len([x for x in fetched if not x.get("already")]),
                        "fetched_bytes": sum(int(x.get("bytes") or 0) for x in fetched if not x.get("already")),
                        "result": run["result"] or {}}

            job = O.submit("blender", {"op": "compose_graph", "sources": [out_path]}, target, heavy=True,
                           tool="blender", writes=[out_path],
                           estimate_mb=BL.memory_mb("prepare", size),
                           label=f"Blender · compose from the graph · {os.path.basename(out_path)}")
            self._json({"ok": True, "job": job.id, "fetch": len(fetch)}, 202)

        def _blend_open(self, body):
            """``POST /blend/open {blend, doc_path?, sidecar?}`` → Blender WITH
            its interface on the .blend, EM Tools on the em.json open in
            EMStudio and its Sidecar started (point 6). A .blend already open
            in a Blender is not opened twice: answered ``{already: true}``."""
            import em_blender as BL
            from s3dgraphy.resources import blend_folder as BF
            blender = str(body.get("blender") or "") or BL.current()
            if not blender or not os.path.isfile(blender):
                return 400, {"ok": False, "error": "Blender is not here: choose it in Settings › Third-party tools"}
            blend, err = self._blend_of(body)
            if err:
                return 400, {"ok": False, "error": err}
            rule = BF.session_state(blend)
            if rule["live"]:
                return 200, {"ok": True, "already": True, "session": rule}
            em_json = str(body.get("doc_path") or "")
            if em_json:
                full, e2 = self._fs_resolve(os.path.abspath(os.path.expanduser(em_json)), want="file")
                em_json = full if not e2 else ""
            ro = body.get("readonly") if isinstance(body.get("readonly"), dict) else None
            out = BL.open_gui(blender, blend, em_json, bool(body.get("sidecar", True)), ro)
            out["session"] = rule
            return 200, out

        def _blender_job(self, body):
            """``POST /jobs {kind: blender, op, …}`` (see :meth:`_blender_plan`);
            ``dry_run`` answers the plan. probe and objects are light jobs; a
            LOD set, an atlas and «Prepare» are HEAVY (one at a time, the
            memory said before). The outputs land in ``versions/`` under
            s3Dgraphy's names, never over a file that exists."""
            import shutil as _sh
            import tempfile
            import em_blender as BL
            import em_optimize as O
            if str(body.get("op") or "") in ("inventory", "blend_apply", "compose"):
                self._officina_job(body)
                return
            if str(body.get("op") or "") == "compose_graph":
                self._compose_graph_job(body)
                return
            try:
                plan = self._blender_plan(body)
            except ImportError as exc:
                self._fail(501, f"s3dgraphy with project_tree.variant_path is not importable here: {exc}")
                return
            if not plan.get("ok"):
                if plan.get("exists"):
                    self._json({"ok": False, "error": plan.get("error"), "exists": True,
                                "path": plan.get("path"), "name": plan.get("name")}, 409)
                    return
                self._fail(400, plan.get("error") or "no plan")
                return
            if body.get("dry_run"):
                self._json(plan)
                return
            if plan["op"] in ("measure", "apply_use"):
                self._use_job(body, plan)
                return
            op, blender = plan["op"], plan["blender"]
            todo = [o for o in plan["outputs"] if not o.get("exists") and not o.get("error")]
            if plan["outputs"] and not todo:
                self._fail(400, "nothing to make: every output is refused or already made")
                return
            if plan["heavy"] and plan["estimate_mb"] > plan.get("ceiling_mb", 1 << 30):
                self._fail(400, f"this job asks about {plan['estimate_mb']} MB, over the ceiling of {plan['ceiling_mb']} MB")
                return
            em_json = ""
            if op == "prepare" and isinstance(body.get("doc"), dict):
                fd, em_json = tempfile.mkstemp(prefix="emstudio-prepare-", suffix=".em.json")
                with os.fdopen(fd, "w", encoding="utf-8") as fh:
                    json.dump(body["doc"], fh)

            def target(job):
                if op == "probe":
                    job.stage = "probe"
                    out = BL.probe(blender, job)
                    if not out.get("ok"):
                        raise RuntimeError(out.get("error") or "Blender did not answer")
                    return out
                if op == "objects":
                    job.stage = os.path.basename(plan["blend"])
                    return BL.run_op(job, blender, {"op": "objects"}, plan["blend"], timeout=900)
                stage_dir = tempfile.mkdtemp(prefix=f"emstudio-blender-{op}-")
                args = {"op": op, "source": plan["source"], "object": plan["object"] or None}
                if op == "lod_set":
                    args.update({"out_dir": stage_dir, "levels": len(plan["outputs"])})
                elif op == "atlas":
                    args.update({"out_path": os.path.join(stage_dir, plan["outputs"][0]["name"]),
                                 "size": int(body.get("size") or 4096)})
                else:
                    args.update({"em_json": em_json, "use": body.get("use") or ["realtime"]})
                    # MICRO-ASSETS-LIVELLI · min_triangles: under it EM Tools does not reduce
                    for k in ("ratio", "max_texture", "draco", "min_triangles"):
                        if k in body:
                            args[k] = body[k]
                if body.get("options"):
                    args["options"] = body["options"]
                job.stage = plan["outputs"][0]["name"] if plan["outputs"] else op
                try:
                    run = BL.run_op(job, blender, args, plan["blend"])
                    res = run["result"]
                    if op == "prepare" and isinstance(res, dict):
                        made = [p for p in (res.get("path"), res.get("filepath"), res.get("glb")) if p]
                        res = {"outputs": [{"path": made[0], "level": res.get("level") or plan["outputs"][0]["level"],
                                            "prepared": res}]} if made else res
                    found = BL.outputs_of(res)
                    written = []
                    for i, o in enumerate(found):
                        want = next((p for p in todo if p["level"] and p["level"] == _norm_level(o.get("level"))), None)
                        if want is None and i < len(todo):
                            want = todo[i]
                        if want is None:
                            continue
                        os.makedirs(os.path.dirname(want["path"]), exist_ok=True)
                        if os.path.exists(want["path"]):
                            written.append({**want, "state": "exists"})
                            continue
                        _sh.copyfile(o["path"], want["path"])
                        written.append({**want, "state": "written", "source": plan["source"],
                                        "bytes": o["bytes"], "sha256": o["sha256"], "facts": o["facts"],
                                        "textures": o.get("textures"), "texture_px": o.get("texture_px"),
                                        "triangles": o.get("triangles")})
                    if not written:
                        raise RuntimeError("Blender ended without a glb to keep")
                    return {"op": op, "blender": blender, "outputs": written, "seconds": run["seconds"],
                            "peak_mb": run["peak_mb"], "raw": res if op != "lod_set" else None}
                finally:
                    _sh.rmtree(stage_dir, ignore_errors=True)
                    if em_json:
                        try:
                            os.remove(em_json)
                        except OSError:
                            pass
            what = {"probe": "probe", "objects": "objects", "lod_set": "LOD set", "atlas": "atlas", "prepare": "Prepare"}[op]
            name = os.path.basename(plan.get("source") or plan.get("blend") or blender)
            job = O.submit("blender", {"op": op, "sources": [plan.get("source") or plan.get("blend") or ""]}, target,
                           heavy=plan["heavy"], estimate_mb=plan["estimate_mb"],
                           # a probe asks nothing (no file, a few seconds); the
                           # objects of a .blend read it; the ways write versions
                           tool=None if op == "probe" else "blender_read" if op == "objects" else "blender",
                           reads=[x for x in (plan.get("source"), plan.get("blend")) if x],
                           writes=[o["path"] for o in plan.get("outputs") or [] if o.get("path")],
                           label=f"Blender · {what}" + (f" · {name}" if op != "probe" else ""))
            self._json({"ok": True, "job": job.id, "plan": plan}, 202)

        def _add_version(self, body):
            """``{doc, source, em_json, master_id?, locator, sha256, bytes,
            level, destination, use, measures, primitives, parameters,
            software, author, at}`` → the version of the asset in ``doc``
            (s3Dgraphy's ``api.add_version``: the version resource, the
            ``lod_generation`` step from the master) as a DELTA of nodes and
            edges, as /annotate answers.

            The master is ``master_id`` when the page knows it, else the
            resource of the graph whose file is ``source``: its ``url``
            resolved beside ``em_json``, or its checksum — the file's sha256,
            or the members digest of the set it opens (an obj with its mtl and
            textures, Templu Mare's ``LODn (OBJ)``). A source the graph does
            not hold answers ``registered: false`` and why: the variant stays
            stamped, out of the graph."""
            doc = body.get("doc")
            if not isinstance(doc, dict):
                self._fail(400, "add-version needs the current 'doc' (em.json)")
                return
            if not hasattr(api, "add_version"):
                self._fail(501, "s3dgraphy is out of date: no api.add_version")
                return
            try:
                graph, warnings = api.load_emjson(doc)
            except Exception as exc:
                self._fail(400, f"em.json not readable: {exc}")
                return
            if isinstance(body.get("sources"), list) and len(body["sources"]) > 1:
                self._add_survey_view(body, graph, warnings)
                return
            source = os.path.abspath(os.path.expanduser(str(body.get("source") or "")))
            master = str(body.get("master_id") or "")
            node_ids = {n.node_id for n in graph.nodes}
            if master not in node_ids:
                master = _master_of(graph, source, str(body.get("em_json") or ""))
            if not master:
                self._json({"ok": True, "registered": False,
                            "reason": f"{os.path.basename(source)} is not a resource of this graph"})
                return
            before_nodes = node_ids
            before_edges = {getattr(e, "edge_id", None) for e in graph.edges}
            sha = str(body.get("sha256") or "")
            # MICRO-OTTIMIZZA-2 · a tileset's version is a .3tz (an archive)
            files = [{"path": str(body.get("locator") or ""), "checksum": sha or None,
                      "size_bytes": body.get("bytes"),
                      "media_type": str(body.get("media_type") or "model/gltf-binary")}]
            kwargs = dict(
                    level=str(body.get("level") or "") or None,
                    purpose=str(body.get("destination") or ""),
                    use=[u for u in (body.get("use") or []) if isinstance(u, str)] or None,
                    measures={k: v for k, v in (body.get("measures") or {}).items() if v is not None} or None,
                    primitives=body.get("primitives") or None,
                    files=files, size_bytes=body.get("bytes"),
                    technique=str(body.get("technique") or "decimation"),
                    parameters=body.get("parameters") or None,
                    tool=str(body.get("tool") or "gltfpack"),
                    packaging=str(body.get("packaging") or "") or None,
                    software=body.get("software") or None,
                    author=str(body.get("author") or "") or None,
                    at=str(body.get("at") or "") or None)
            # MICRO-VERSIONI-PER-USO · a version made for a use: its profile and
            # numbers (s3Dgraphy names it by its use — never a revision of
            # another use's version at the same «lodN»)
            if body.get("profile"):
                import inspect
                from s3dgraphy.resources import versions as _V
                if "profile" in inspect.signature(_V.add_version).parameters:
                    kwargs["profile"] = str(body["profile"])
                    up = body.get("use_params")
                    kwargs["use_params"] = up if isinstance(up, dict) else None
            try:
                try:
                    out = api.add_version(graph, master, **kwargs)
                except ValueError as exc:
                    # the level holds other bytes (Templu Mare's lod4-web by EM
                    # Tools): the same version made again with another recipe
                    # is a REVISION of it (E.D., 6 Oct 2026; s3Dgraphy `revise`)
                    if "already has a version" not in str(exc) and "holds other bytes" not in str(exc):
                        raise
                    graph, _w = api.load_emjson(doc)
                    out = api.add_version(graph, master, revise=True, **kwargs)
            except ValueError as exc:
                self._json({"ok": True, "registered": False, "reason": str(exc)})
                return
            projected = api.graph_to_emjson(graph)
            g = projected["graph"] if "graph" in projected else projected
            nodes = [n for n in g["nodes"] if n.get("id") not in before_nodes]
            edges = [e for e in g["edges"] if e.get("id") not in before_edges]
            self._json({"ok": True, "registered": True, "master_id": master, **out,
                        "nodes": nodes, "edges": edges, "warnings": [str(w) for w in warnings]})

        def _add_survey_view(self, body, graph, warnings):
            """MICRO-OTTIMIZZA-3 p.3 · ONE tileset of a survey's parts,
            registered as an alternative visualisation of the WHOLE document:
            a resource of its own (``tier: distribution``, the .3tz, its uses)
            and ONE step with N inputs — the resources of the parts, found as
            /graph/add-version finds a master (``s3dgraphy``'s
            ``declare_derivation``: ``dtc_had_input`` each, ``dtc_derived_from``
            each). Parts the graph does not hold are said, not invented; none
            at all answers ``registered: false``."""
            from s3dgraphy.dtc.ingest import declare_derivation
            em_json = str(body.get("em_json") or "")
            sources = [os.path.abspath(os.path.expanduser(str(x))) for x in body["sources"]]
            masters, missing = [], []
            for src in sources:
                m = _master_of(graph, src, em_json)
                (masters if m and m not in masters else missing).append(m or os.path.basename(src))
            if not masters:
                self._json({"ok": True, "registered": False,
                            "reason": "none of the parts is a resource of this graph"})
                return
            sha = str(body.get("sha256") or "")
            locator = str(body.get("locator") or "")
            for n in graph.nodes:
                d = getattr(n, "data", None) or {}
                if getattr(n, "node_type", "") == "resource" and sha and d.get("checksum") == sha:
                    self._json({"ok": True, "registered": False, "reason": f"{n.name} already holds these bytes"})
                    return
            before_nodes = {n.node_id for n in graph.nodes}
            before_edges = {getattr(e, "edge_id", None) for e in graph.edges}
            uses = [u for u in (body.get("use") or []) if isinstance(u, str)]
            name = str(body.get("name") or "") or os.path.splitext(os.path.basename(locator))[0]
            res = api.add_resource(graph, name=name, kind="3d_model", tier="distribution",
                                   packaging=str(body.get("packaging") or "archive"),
                                   files=[{"path": locator, "checksum": sha or None, "size_bytes": body.get("bytes"),
                                           "media_type": str(body.get("media_type") or "application/vnd.maxar.archive.3tz+zip")}],
                                   size_bytes=body.get("bytes"),
                                   description=str(body.get("description") or ""),
                                   data={k: v for k, v in {
                                       "use": uses or None, "level": str(body.get("level") or "tiles"),
                                       "purpose": str(body.get("destination") or "tileset"), "represents": "document",
                                       "measures": {k: v for k, v in (body.get("measures") or {}).items() if v is not None} or None,
                                       "author": str(body.get("author") or "") or None}.items() if v})
            step = declare_derivation(graph, res.node_id, masters, dtc_kind="lod_generation",
                                      technique=str(body.get("technique") or "tiling"),
                                      parameters=body.get("parameters") or None,
                                      tool=str(body.get("tool") or "") or None,
                                      software=body.get("software") or None,
                                      author=str(body.get("author") or "") or None,
                                      at=str(body.get("at") or "") or None)
            projected = api.graph_to_emjson(graph)
            g = projected["graph"] if "graph" in projected else projected
            self._json({"ok": True, "registered": True, "version_id": res.node_id,
                        "process_id": step.get("process_id") if isinstance(step, dict) else None,
                        "inputs": masters, "missing": missing, "revises": None,
                        "nodes": [n for n in g["nodes"] if n.get("id") not in before_nodes],
                        "edges": [e for e in g["edges"] if e.get("id") not in before_edges],
                        "warnings": [str(w) for w in warnings]})

        def _stamp_members(self, body):
            """``{"paths": [...]}`` → ``{"sets": {path: {members, digest,
            warnings, missing, outside}}}``. A path that calls nothing is a set
            of one (itself); a path dtcstamp cannot read answers ``error``."""
            try:
                import dtcstamp
            except Exception as exc:
                self._fail(501, f"dtcstamp is not importable here: {exc}")
                return
            out = {}
            for path in (body.get("paths") or [])[:512]:
                full = os.path.abspath(os.path.expanduser(str(path)))
                if not _fs_inside_roots(full):
                    out[path] = {"error": "outside the folders this bridge serves"}
                    continue
                try:
                    followed = dtcstamp.follow_references(full)
                    members = followed["members"]
                    out[path] = {"members": members,
                                 "digest": dtcstamp.members_digest(members),
                                 "warnings": followed["warnings"],
                                 "missing": followed["missing"],
                                 "outside": followed["outside"],
                                 "ceiling": dtcstamp.MAX_FILE_SET_MEMBERS}
                except Exception as exc:
                    out[path] = {"error": str(exc)}
            self._json({"ok": True, "sets": out})

        def _stamp_verify(self, body):
            """CAMPAGNA · ``{"path"}`` → is the stamp beside these bytes still
            true of them? Asked of dtcstamp, by the kind of thing it stamped:

            * a FILE SET (``digest_covers: members``, a door with its mtl and
              textures): :func:`dtcstamp.verify_members` — every member's sha256
              against its file, the list against ``self.digest``. The door's own
              sha256 is NOT the stamp's digest, and comparing the two was the
              false «the file changed» of the campaign (1 Oct, difetto 1);
            * a TREE (``packaging: directory`` or ``archive``):
              :func:`dtcstamp.verify_tree` — the content digest recomputed;
            * one file: its sha256 against ``self.digest``.

            ``{ok, kind, stamp_path, digest, result: {ok, missing, changed, …}}``;
            ``ok: false`` with ``error`` when there is no stamp to verify."""
            try:
                import dtcstamp
            except Exception as exc:
                self._fail(501, f"dtcstamp is not importable here: {exc}")
                return
            full = os.path.abspath(os.path.expanduser(str(body.get("path") or "")))
            if not _fs_inside_roots(full):
                self._fail(403, "outside the folders this bridge serves")
                return
            stamp_path = full.rstrip("/") + ".stamp.json"
            if not os.path.isfile(stamp_path):
                self._json({"ok": False, "error": "no stamp beside this path"})
                return
            try:
                stamp = dtcstamp.read_stamp(stamp_path)
            except Exception as exc:
                self._json({"ok": False, "error": f"unreadable stamp: {exc}"})
                return
            itself = stamp.get("self") or {}
            packaging = itself.get("packaging")
            try:
                if itself.get("digest_covers") == "members" and packaging == "file_set":
                    kind, result = "members", dtcstamp.verify_members(stamp, full)
                elif packaging in ("directory", "archive") or itself.get("content_digest"):
                    kind, result = "tree", dtcstamp.verify_tree(stamp, full)
                elif os.path.isfile(full):
                    now = dtcstamp.file_digest(full)
                    kind, result = "file", {"ok": now == itself.get("digest"),
                                            "digest": now}
                else:
                    kind, result = "missing", {"ok": False, "missing": [full]}
            except Exception as exc:
                self._json({"ok": False, "error": str(exc)})
                return
            self._json({"ok": True, "kind": kind, "stamp_path": stamp_path,
                        "digest": itself.get("digest"), "packaging": packaging,
                        "digest_covers": itself.get("digest_covers"),
                        "result": result})

        def _stamp_tree(self, body):
            """CAMPAGNA · ``{"path"}`` → a TREE as one resource: a folder with a
            ``tileset.json`` (``packaging: directory``) or a ``.3tz``
            (``packaging: archive``). ``{packaging, digest, digest_covers,
            content_digest, files, size_bytes, canonical?}`` — the ``self`` the
            stamp would carry (dtcstamp :func:`new_tree_stamp`, nothing written).

            With ``stamp: true`` and a stamp beside it, also whether that stamp
            already says so: an archive stamped as ``packaging: file`` with no
            ``content_digest`` (stamped before the 3tz profile) is ``stale`` and
            the answer carries the proposed ``self`` — the stamp is never
            rewritten here: a correction is a new act."""
            try:
                import dtcstamp
            except Exception as exc:
                self._fail(501, f"dtcstamp is not importable here: {exc}")
                return
            full = os.path.abspath(os.path.expanduser(str(body.get("path") or ""))).rstrip("/")
            if not _fs_inside_roots(full):
                self._fail(403, "outside the folders this bridge serves")
                return
            is_dir = os.path.isdir(full)
            if is_dir and not os.path.isfile(os.path.join(full, "tileset.json")):
                self._json({"ok": False, "error": "a folder is one resource here only when it is a tileset (tileset.json at its root)"})
                return
            if not is_dir and not full.lower().endswith(".3tz"):
                self._json({"ok": False, "error": "not a tileset folder nor a .3tz"})
                return
            try:
                proposed = dtcstamp.new_tree_stamp(full, "res:tree")["self"]
                proposed.pop("resource_id", None)
                members = (proposed.get("content_digest") or {}).get("files")
                if not isinstance(members, int):
                    members = len(dtcstamp.tree_members(full))
                files = members
                size = (proposed.get("measures") or {}).get("size_bytes")
                if size is None:
                    size = sum(os.path.getsize(os.path.join(d, n)) for d, _s, ns in os.walk(full) for n in ns)
                out = {"ok": True, "path": full, "packaging": proposed["packaging"],
                       "digest": proposed["digest"], "digest_covers": proposed["digest_covers"],
                       "content_digest": proposed["content_digest"], "files": files,
                       "size_bytes": size, "proposed_self": proposed}
                if not is_dir:
                    canon = dtcstamp.is_canonical_3tz(full)
                    out["canonical"] = bool(canon.get("canonical"))
                    out["canonical_reasons"] = canon.get("reasons") or []
            except Exception as exc:
                self._json({"ok": False, "error": str(exc)})
                return
            sp = full + ".stamp.json"
            if body.get("stamp") and os.path.isfile(sp):
                try:
                    have = dtcstamp.read_stamp(sp).get("self") or {}
                except Exception as exc:
                    have = {}
                    out["stamp_error"] = str(exc)
                # codes, not sentences: the interface says them in its language
                why = []
                if have.get("packaging") != proposed["packaging"]:
                    why.append({"code": "packaging", "have": have.get("packaging"),
                                "want": proposed["packaging"]})
                if not (have.get("content_digest") or {}).get("digest") and proposed["packaging"] == "archive":
                    why.append({"code": "no-content-digest"})
                if have.get("digest") and have.get("digest") != proposed["digest"]:
                    why.append({"code": "digest"})
                out["stamp"] = {"path": sp, "stale": bool(why), "why": why,
                                "self": have}
            self._json(out)

        def _stamp_emit(self, body):
            """Compone un passo e ne emette i timbri — **via s3Dgraphy, sempre**.

            Il giro, e ogni anello è una funzione che esiste già sulla superficie
            d'accesso:

              1. i file diventano un em.json minuscolo  → `api.load_emjson`
              2. l'atto diventa un evento del substrato → `api.bucket_acquisition`
                 (origine: una campagna che ha prodotto quei file) oppure
                 `api.declare_derivation` (un passo con degli ingressi)
              3. ogni uscita diventa un verbale          → `api.emit_stamp`

            **Un solo `process_id` per tutte le uscite** (A4): un processo che
            produce N artefatti dà N timbri che lo citano, ed è lecito perché il
            processo è immutabile. Per l'acquisizione lo fa già `bucket_acquisition`
            (l'id è derivato dal NOME della campagna, così un secondo drop si
            aggiunge invece di gemmare un secondo evento); per la derivazione lo
            impongo passando lo stesso `process_id` a ogni chiamata.

            **Tre rifiuti, e tutti e tre sono decisioni scritte nel prompt:**

            * `dtc_kind` fuori dal vocabolario → 400. Un vocabolario controllato
              non si allarga da un'interfaccia, e nemmeno da un corpo JSON
              arrivato da fuori.
            * `at` assente → 400. La data dell'atto non è `now()` per difetto:
              se il processo la mettesse da sé, nessuno la vedrebbe mai.
            * un `.stamp.json` che esiste già → rifiutato per NOME, prima di
              comporre qualunque cosa. Un timbro emesso non si modifica: la
              correzione è un'errata, non una riscrittura.
            """
            outputs = body.get("outputs")
            act = body.get("act") or {}
            if not isinstance(outputs, list) or not outputs:
                self._fail(400, "POST /stamp/emit wants at least one output")
                return

            # ── il vocabolario NON si allarga da qui ─────────────────────────
            kind = str(act.get("dtc_kind") or "").strip()
            try:
                from s3dgraphy.utils.utils import get_dtc_kinds
                vocab = get_dtc_kinds()
            except Exception as exc:        # pragma: no cover — build senza dati
                self._fail(501, f"cannot read the dtc_kinds vocabulary: {exc}")
                return
            origin = bool(act.get("origin"))
            axis = "acquisition" if origin else "process"
            allowed = list(vocab.get(axis) or ())
            # An origin names what it was: a CAPTURE (photo, laser scan,
            # survey…) or a RETRIEVAL (download, import…). Since s3Dgraphy's
            # em_visual_rules 1.6.22 both are families of the `acquisition`
            # axis, and the capture is the act's `dtc_kind` itself (the
            # definitive form, `how.dtc_kind = "<capture>"`); the provisional
            # `local_import` + `how.acquisition.capture` is no longer written.
            if kind not in allowed:
                self._fail(400,
                           f"dtc_kind {kind!r} is not in the {axis} vocabulary "
                           f"{allowed}. A controlled vocabulary is widened in "
                           f"s3Dgraphy's em_visual_rules.json and synced — never "
                           f"from an interface, and never by a JSON body.")
                return

            # ── la data dell'atto, che deve essere DETTA ─────────────────────
            at = str(act.get("at") or "").strip()
            if not at:
                self._fail(400,
                           "the act needs an `at`: the date of the act is not "
                           "now() by default. An act that happened last March "
                           "must be able to say so, and a default nobody sees is "
                           "a date nobody chose.")
                return

            # ── un timbro che c'è già non si tocca ───────────────────────────
            refused = []
            targets = []
            for out in outputs:
                path = str((out or {}).get("path") or "").strip()
                if not path:
                    # UN'USCITA SENZA PERCORSO È LEGITTIMA QUANDO NON SI SCRIVE
                    # UN FILE, e il caso è l'ingestione: i byte sono già nello
                    # store della stanza, il timbro serve per accompagnarli, e
                    # sul disco di chi carica non c'è nessun «accanto» dove
                    # metterlo. Chiedere un percorso avrebbe voluto dire
                    # depositare i byte una seconda volta solo per avere un nome
                    # di cartella da dare via.
                    #
                    # La decisione di scrivere è PER USCITA e non per lotto: una
                    # consegna mista — qualche file trascinato dal disco, qualche
                    # altro lasciato cadere dal desktop — è il caso normale, e
                    # rifiutarla tutta per la metà che non ha un percorso
                    # sarebbe rifiutare il caso normale. Chi non ha un accanto
                    # esce timbrato e **non scritto**, e la nota lo dice invece
                    # di tacerlo.
                    targets.append((out, None, None))
                    continue
                full = os.path.abspath(os.path.expanduser(path))
                if not _fs_inside_roots(full):
                    self._fail(403, f"{path} is outside the folders this bridge serves")
                    return
                stamp_path = full + ".stamp.json"
                if os.path.exists(stamp_path) and body.get("replacing") and _stamp_superseded(stamp_path, out):
                    # MICRO-CODA-VISTA-2 · «Sostituisci», asked and confirmed:
                    # the file was made again, its old stamp names bytes that
                    # are gone. It is not modified: it is kept beside, renamed
                    # (``….stamp.json.superseded-<UTC>``), and the new bytes
                    # get their own stamp.
                    pass
                elif os.path.exists(stamp_path):
                    refused.append({"path": path, "why": "already stamped"})
                    continue
                targets.append((out, full, stamp_path))
            if not targets:
                self._json({"ok": True, "stamps": [], "written": [],
                            "refused": refused,
                            "note": "every output was already stamped: a stamp is "
                                    "not modified, and a correction is an erratum"})
                return

            operator = body.get("operator") or {}
            orcid = str(operator.get("id") or "").rsplit("/", 1)[-1] or None

            # ── 1 · i file diventano un grafo ────────────────────────────────
            # RISORSA-FILE · every resource of the step is made by
            # `api.add_resource`, the one constructor (s3Dgraphy 1.6.17): an
            # output of ONE file is the implicit form; an output that carries
            # `files` (a file_set: the obj, the mtl it calls, the textures) is a
            # resource with one resource_file per member, reached by has_file.
            # The stamp itself stays the business of dtcstamp (`emit_stamp`).
            nodes, edges = _compose_resources(targets, body.get("inputs") or [])
            label = str(operator.get("label") or "").strip()
            if label in (orcid or "", f"https://orcid.org/{orcid}"):
                # UN'ETICHETTA CHE RIPETE L'IDENTIFICATORE NON È UN'ETICHETTA.
                # Misurato leggendo un timbro emesso: `by.operator.label` diceva
                # «0000-0002-5065-7970», cioè l'id un'altra volta. `label` è la
                # cortesia per un lettore umano — un NOME — e quando il nome non
                # si sa la risposta onesta è tacere, non ripetersi.
                label = ""
            if orcid and label:
                # L'AUTORE COME NODO **SOLO SE HA UN NOME**, e la ragione è che
                # è l'unica cosa che quel nodo aggiunge: l'identità la porta già
                # il timbro editoriale (`created_by`), e `by.operator.label` è la
                # cortesia per un lettore umano. Senza un nome vero il nodo non
                # tace — `_author_of` ripiega sull'id del nodo e l'etichetta
                # diventa «author:0000-…», cioè l'identificatore una terza volta.
                # Quindi non lo si crea, e l'operatore esce col solo `id`.
                nodes.append({"id": f"author:{orcid}", "node_type": "author",
                              "name": label, "data": {"orcid": orcid}})
            from s3dgraphy.exporter.emjson_exporter import FORMAT_VERSION
            doc = {"header": {"format": "em.json", "version": FORMAT_VERSION},
                   "graph": {"graph_id": str((body.get("registry") or {})
                                             .get("graph_id") or "compose"),
                             "nodes": nodes, "edges": edges}}
            try:
                graph, warnings = api.load_emjson(doc)
            except Exception as exc:
                self._fail(400, f"the composed step is not a readable graph: {exc}")
                return

            # ── 2 · l'atto ───────────────────────────────────────────────────
            out_ids = [o["resource_id"] for o, _f, _s in targets]
            if origin:
                acq = act.get("acquisition") or {}
                # DEV29 B5 · the act's name (`act.name`, the compositor's
                # required field for N outputs) names the lot when the
                # acquisition block does not
                report = api.bucket_acquisition(
                    graph, out_ids,
                    name=acq.get("name") or str(act.get("name") or "").strip() or None,
                    dtc_kind=kind, metadata=acq.get("metadata") or None,
                    author=orcid, at=at)
                process_id = report.get("acquisition_id")
                warnings.extend(report.get("warnings") or [])
            else:
                inputs = [i["resource_id"] for i in (body.get("inputs") or [])]
                if not inputs:
                    self._fail(400,
                               "a step that is not an origin needs at least one "
                               "input. An artifact with no parents and no act is "
                               "«I do not know how this was made», which is the "
                               "opposite of «born here».")
                    return
                process_id = str(act.get("process_id") or "").strip() or None
                act_name = str(act.get("name") or "").strip() or None
                import inspect
                if "outputs" in inspect.signature(api.declare_derivation).parameters:
                    # DEV29 B5 · ONE act, N outputs (s3Dgraphy dev29 A2): one
                    # call, one DTCProcessNode with N dtc_had_output, its id
                    # derived from the act's name (graph-scoped) — so the same
                    # act declared again lands on the same event, and the N
                    # stamps share one how.process_id by construction
                    report = api.declare_derivation(
                        graph, inputs=inputs, outputs=out_ids, act_name=act_name,
                        process_id=process_id, dtc_kind=kind,
                        technique=act.get("technique") or None,
                        parameters=act.get("parameters") or None,
                        software=act.get("software") or None,
                        name=act.get("technique") or act_name, author=orcid, at=at)
                    process_id = report["process_id"]
                    warnings.extend(report.get("warnings") or [])
                else:
                    # an s3dgraphy before dev29: one call per output, the same
                    # process_id imposed on every call
                    for out_id in out_ids:
                        report = api.declare_derivation(
                            graph, out_id, inputs, process_id=process_id,
                            name=act.get("technique") or None, author=orcid, at=at)
                        # …e da qui in poi TUTTE le uscite citano lo stesso processo
                        process_id = report["process_id"]
                        warnings.extend(report.get("warnings") or [])

            # ── i campi dell'atto che `api` non sa ancora portare ────────────
            #
            # DICHIARATO: `api.declare_derivation` non inoltra `dtc_kind`,
            # `technique`, `parameters` né `software`, mentre la funzione sotto
            # accetta già `dtc_kind`. Non è una regola riscritta — la REGOLA è
            # come un grafo diventa un timbro, e quella resta in `emit_stamp` —
            # ma sono campi che il formato nomina e che qui vanno scritti a mano
            # sul nodo. La porta pulita sarebbe inoltrarli da `api`, e questa
            # notte non tocca s3Dgraphy.
            process = graph.find_node_by_id(process_id) if process_id else None
            if process is None:
                self._fail(500, "the act produced no event node; nothing to stamp")
                return
            if not isinstance(getattr(process, "data", None), dict):
                process.data = {}
            process.data["dtc_kind"] = kind
            for key in ("technique", "parameters"):
                if act.get(key) not in (None, "", {}):
                    process.data[key] = act[key]
            software = act.get("software")
            if isinstance(software, list) and software:
                process.data["software"] = software
            if orcid and label:
                try:
                    graph.add_edge(f"edge:author:{process_id}", process_id,
                                   f"author:{orcid}", "has_author")
                except Exception as exc:    # una connessione rifiutata è un fatto
                    warnings.append(f"author not attached to the act: {exc}")

            # ── 2b · i diritti DICHIARATI da chi deposita (MICRO-BK1) ────────
            #
            # Licenza ed embargo erano detti nel modulo di consegna e scritti
            # nel corpus e nel registro, ma il grafo minuscolo composto qui non
            # li conteneva — quindi il blocco `declared` del timbro usciva
            # vuoto. Ora si scrivono come un'ATTRIBUZIONE firmata dall'operatore
            # (`api.enrich_asset_dtc`, l'attributore è chi deposita: è vero), e
            # `emit_stamp` li legge da lì con il suo `_declared_block`. Senza un
            # ORCID non si scrive niente: un'attribuzione non firmata è una voce.
            declared = body.get("declared") or {}
            if isinstance(declared, dict) and declared and orcid:
                for out, _full, _stamp in targets:
                    digest = str(out.get("digest") or "").strip()
                    if not digest:
                        continue
                    try:
                        api.enrich_asset_dtc(
                            graph, digest, attributor=orcid,
                            license=declared.get("license") or None,
                            embargo=declared.get("embargo") or None,
                            reason=declared.get("reason") or None,
                            author=declared.get("author") or None,
                            author_name=declared.get("author_name") or None)
                    except Exception as exc:   # un rifiuto è un fatto, detto
                        warnings.append(f"rights not declared on {digest[:19]}: {exc}")

            # ── 3 · ogni uscita diventa un verbale ───────────────────────────
            registry = body.get("registry") or {}
            written, stamps = [], []
            for out, _full, stamp_path in targets:
                try:
                    stamp = api.emit_stamp(
                        graph, out["resource_id"],
                        revision=registry.get("revision"),
                        room=registry.get("room") or None)
                except Exception as exc:
                    refused.append({"path": out.get("path"), "why": str(exc)})
                    continue
                clean = {k: v for k, v in stamp.items() if not str(k).startswith("_")}
                notes = list(stamp.get("_notes") or [])
                # RISORSA-FILE · a FILE SET is stamped by dtcstamp, on the blocks
                # s3Dgraphy emitted (`from`, `how`, `by`, …): `self` carries
                # `packaging: file_set`, `digest_covers: members`, the members
                # digest and the list. The members are followed AGAIN here, from
                # the door on disk, and must be the ones the person composed:
                # a texture changed in between is a refusal, not a silent swap.
                if out.get("files") and out.get("packaging") == "file_set" and _full:
                    try:
                        import dtcstamp
                        blocks = {k: v for k, v in clean.items() if k != "self"}
                        own = {k: clean["self"][k] for k in ("label", "description",
                                                             "tier", "media_type")
                               if k in (clean.get("self") or {})}
                        fs = dtcstamp.new_file_set_stamp(_full, out["resource_id"],
                                                         self=own, **blocks)
                    except Exception as exc:
                        refused.append({"path": out.get("path"), "why": f"file set: {exc}"})
                        continue
                    followed = fs.pop("_followed", {}) or {}
                    if out.get("digest") and fs["self"].get("digest") != out["digest"]:
                        refused.append({"path": out.get("path"),
                                        "why": "the members changed since the step was "
                                               "composed: compose it again"})
                        continue
                    notes.extend(followed.get("warnings") or [])
                    clean = {k: v for k, v in fs.items() if not str(k).startswith("_")}
                # CAMPAGNA · a TREE — a tileset folder (`packaging: directory`)
                # or a .3tz (`packaging: archive`) — is stamped by dtcstamp on the
                # same blocks: `new_tree_stamp` writes the content digest, the
                # same for the two forms of one tileset (difetto 8). The digest
                # the person composed must still be the one on disk.
                elif out.get("packaging") in ("directory", "archive") and _full:
                    try:
                        import dtcstamp
                        blocks = {k: v for k, v in clean.items() if k != "self"}
                        own = {k: clean["self"][k] for k in ("label", "description", "tier")
                               if k in (clean.get("self") or {})}
                        tree = dtcstamp.new_tree_stamp(_full, out["resource_id"], self=own, **blocks)
                    except Exception as exc:
                        refused.append({"path": out.get("path"), "why": f"tree: {exc}"})
                        continue
                    if tree["self"].get("packaging") != out["packaging"]:
                        refused.append({"path": out.get("path"),
                                        "why": f"this is a {tree['self'].get('packaging')}, not a {out['packaging']}"})
                        continue
                    if out.get("digest") and tree["self"].get("digest") != out["digest"]:
                        refused.append({"path": out.get("path"),
                                        "why": "the tree changed since the step was composed: compose it again"})
                        continue
                    clean = {k: v for k, v in tree.items() if not str(k).startswith("_")}
                # AUDIT N3 · an operator known BY NAME only (the form takes «a
                # name or an ORCID»): no author node can carry it without an id
                # (`_author_of` would fall back to the node id as a label), so
                # the name is written where the format puts it, `by.operator`,
                # and nothing is invented for the id. DECLARED, like the act's
                # fields above: the clean door is `api` carrying a label.
                if label and not orcid:
                    by = clean.setdefault("by", {})
                    if isinstance(by, dict) and not by.get("operator"):
                        by["operator"] = {"label": label}
                if stamp_path is None:
                    notes.append(
                        "emitted and not written: these bytes have no path on "
                        "this disk, so there is no file to put a courtesy copy "
                        "beside. The stamp travels with the object instead.")
                # the RECEIPT a shelf keeps: dtcstamp's one form, never rebuilt
                try:
                    from dtcstamp import receipt as _receipt
                    rec = _receipt(clean)
                except Exception as exc:     # an older dtcstamp: no receipt()
                    rec = None
                    notes.append(f"no receipt: {exc}")
                stamps.append({"path": out.get("path"), "stamp_path": stamp_path,
                               "stamp": clean, "notes": notes, "receipt": rec})
                if stamp_path and body.get("write", True):
                    try:
                        with open(stamp_path, "w", encoding="utf-8") as fh:
                            # LEGGIBILE e non compatto: il lettore di ultima
                            # istanza è un umano con un editor, fra trent'anni.
                            json.dump(clean, fh, ensure_ascii=False, indent=1)
                            fh.write("\n")
                    except OSError as exc:
                        refused.append({"path": out.get("path"), "why": str(exc)})
                        continue
                    written.append(stamp_path)
            self._json({"ok": True, "process_id": process_id, "stamps": stamps,
                        "written": written, "refused": refused,
                        "warnings": warnings})

        def _stamp_retitle(self, body):
            """Riscrive `self.label` / `self.description` di un timbro emesso.

            **Non è una modifica dell'atto**, ed è l'endpoint a dimostrarlo prima
            di scrivere: il timbro nuovo deve avere la STESSA sostanza del vecchio
            (`dtcstamp.stamps_agree`) — le impronte, la provenienza, il come e il
            chi restano quelli. Titolo e descrizione sono una cortesia per chi
            legge (dtcstamp 46b3b78), fuori da `substance` per definizione: due
            persone che chiamano diversamente gli stessi byte non si
            contraddicono. Qualunque altro campo resta com'è; chi volesse
            correggere un fatto emette un'errata, non passa da qui.

            Risponde con il timbro e la sua RICEVUTA (`dtcstamp.receipt`), così
            la copia sullo shelf si aggiorna con la stessa forma di sempre.
            """
            import copy
            path = str(body.get("path") or "").strip()
            if not path:
                self._fail(400, "POST /stamp/retitle wants {path, label?, description?}")
                return
            full = os.path.abspath(os.path.expanduser(path))
            if not _fs_inside_roots(full):
                self._fail(403, f"{path} is outside the folders this bridge serves")
                return
            stamp_path = full if full.endswith(".stamp.json") else full + ".stamp.json"
            try:
                with open(stamp_path, encoding="utf-8") as fh:
                    old = json.load(fh)
            except FileNotFoundError:
                self._fail(404, f"{path} has no stamp to retitle")
                return
            except Exception as exc:
                self._fail(422, f"the stamp is not readable: {exc}")
                return
            try:
                import dtcstamp as S
                S.validate_stamp(old)
            except Exception as exc:
                self._fail(422, f"not a valid stamp: {exc}")
                return
            new = copy.deepcopy(old)
            itself = new.setdefault("self", {})
            for key in ("label", "description"):
                if key not in body:
                    continue
                text = str(body.get(key) or "").strip()
                if text:
                    itself[key] = text
                else:
                    itself.pop(key, None)
            if not S.stamps_agree(old, new) or S.substance(old) != S.substance(new):
                self._fail(409, "the retitled stamp would not say the same thing: "
                                "only the title and the description may change here")
                return
            try:
                S.validate_stamp(new)
                rec = S.receipt(new)
            except Exception as exc:
                self._fail(422, f"the retitled stamp is not valid: {exc}")
                return
            if new != old:
                tmp = stamp_path + ".tmp"
                try:
                    with open(tmp, "w", encoding="utf-8") as fh:
                        json.dump(new, fh, ensure_ascii=False, indent=1)
                        fh.write("\n")
                    os.replace(tmp, stamp_path)
                except OSError as exc:
                    self._fail(500, f"cannot write the stamp: {exc}")
                    return
            self._json({"ok": True, "stamp_path": stamp_path, "changed": new != old,
                        "stamp": new, "receipt": rec})

        def _stamp_hints(self, body):
            """Scrive `<asset>.hints.json`. **L'unica scrittura, e mai un timbro.**

            Tre rifiuti, e tutti e tre sono la stessa frase detta a tre livelli:

            * il nome DEVE finire in `.hints.json`. Un `.stamp.json` è respinto
              per nome, prima di guardare qualunque altra cosa — un timbro è un
              verbale immutabile e questo processo non ha una rotta per
              modificarne uno;
            * il percorso deve stare dentro le radici servite, come ogni `/fs/*`;
            * il corpo deve essere un registro di piste (`hints: 1`), non un
              JSON qualunque: questa non è una rotta per scrivere file.
            """
            raw_path = str(body.get("path") or "").strip()
            payload = body.get("hints")
            if not raw_path.endswith(".hints.json"):
                self._fail(400,
                           "this route writes `<asset>.hints.json` and nothing "
                           "else. A stamp is the immutable record of a step: "
                           "there is no route here that modifies one, and that "
                           "is deliberate.")
                return
            if not isinstance(payload, dict) or payload.get("hints") != 1:
                self._fail(400, "the body must be a hints register: {hints: 1, ...}")
                return
            full = os.path.abspath(os.path.expanduser(raw_path))
            if not _fs_inside_roots(full):
                self._fail(403, "that path is outside the folders this bridge serves")
                return
            try:
                with open(full, "w", encoding="utf-8") as fh:
                    json.dump(payload, fh, ensure_ascii=False, indent=1)
                    fh.write("\n")
            except OSError as exc:
                self._fail(500, f"cannot write the hints: {exc}")
                return
            self._json({"ok": True, "path": full})

        # ── STAGING: what the OS dialog can give a web page ─────────────────
        #
        # `<input type="file">` opens the SYSTEM picker, so a person can reach
        # anything they can see — and then the browser withholds the location by
        # design and hands over bytes. Neither half is enough on its own: the
        # dialog knows where the file is and cannot say, the bridge can read any
        # path and is not told one.
        #
        # So the bytes are written into a staging folder the bridge serves, and
        # the caller gets a path. What the tools then read is a COPY, and that is
        # said out loud rather than hidden: a mapping authored against it applies
        # to the original later, because a mapping records a SHAPE (format, sheet,
        # record path) and not a location.
        #
        # Bounded on purpose. A picker is for choosing a source, not for moving a
        # 4 GB database through a browser — over the cap the refusal names the
        # number and points at the two paths that do not copy anything (the
        # desktop app's native dialog, or Browse… on a served folder).
        def _fs_write(self, raw):
            target = urllib.parse.unquote(self.headers.get("X-EM-Path") or "").strip()
            if not target:
                self._fail(400, "this route needs an X-EM-Path header")
                return
            full = os.path.realpath(os.path.expanduser(target))
            if not _fs_inside_roots(os.path.dirname(full)) and not _fs_inside_roots(full):
                self._fail(403, "path outside the allowed roots")
                return
            if os.path.exists(full) and (self.headers.get("X-EM-Overwrite") or "") != "1":
                self._fail(409, "a file is already there: not overwritten")
                return
            try:
                os.makedirs(os.path.dirname(full), exist_ok=True)
                with open(full, "wb") as fh:
                    fh.write(raw or b"")
            except OSError as exc:
                self._fail(500, f"cannot write the file: {exc.strerror}")
                return
            self._json({"ok": True, "path": full, "size": len(raw or b""),
                        "sha256": hashlib.sha256(raw or b"").hexdigest()})

        def _fs_move(self, raw):
            try:
                body = json.loads(raw.decode("utf-8")) if raw else {}
            except Exception as exc:  # noqa: BLE001
                self._fail(400, f"invalid JSON body: {exc}")
                return
            src = os.path.realpath(os.path.expanduser(str(body.get("from") or "")))
            dst = os.path.realpath(os.path.expanduser(str(body.get("to") or "")))
            if not body.get("from") or not body.get("to"):
                self._fail(400, "this route needs «from» and «to»")
                return
            if not _fs_inside_roots(src) or not _fs_inside_roots(os.path.dirname(dst)) and not _fs_inside_roots(dst):
                self._fail(403, "path outside the allowed roots")
                return
            if not os.path.isfile(src):
                self._fail(404, "no file there")
                return
            if os.path.exists(dst):
                self._fail(409, "a file is already there: not overwritten")
                return
            # the files that travel with a proxy's glb: its stamp, hints and
            # previous stamps, by its name or dtcstamp's safe spelling of it
            sibs = []
            if body.get("siblings"):
                name = os.path.basename(src)
                safe = "".join(c if c.isalnum() or c in "-_." else "_" for c in name)
                heads = (name + ".", safe + ".")
                try:
                    sibs = [f for f in os.listdir(os.path.dirname(src))
                            if f.startswith(heads)]
                except OSError:
                    sibs = []
            try:
                os.makedirs(os.path.dirname(dst), exist_ok=True)
                os.replace(src, dst)
                for f in sibs:
                    t = os.path.join(os.path.dirname(dst), f)
                    if not os.path.exists(t):
                        os.replace(os.path.join(os.path.dirname(src), f), t)
                folder = os.path.dirname(src)
                if body.get("prune") and os.path.isdir(folder) and not os.listdir(folder):
                    os.rmdir(folder)
            except OSError as exc:
                self._fail(500, f"cannot move the file: {exc.strerror}")
                return
            self._json({"ok": True, "from": src, "to": dst, "siblings": len(sibs)})

        def _fs_stage(self, raw):
            name = urllib.parse.unquote(
                self.headers.get("X-EM-Filename") or "").strip()
            if not raw:
                self._fail(400, "empty body: there is nothing to stage")
                return
            if len(raw) > _STAGE_MAX:
                self._fail(413,
                           f"that file is {len(raw) // (1024 * 1024)} MB and the "
                           f"staging cap is {_STAGE_MAX // (1024 * 1024)} MB "
                           f"(EM_BRIDGE_STAGE_MAX). A browser upload is for "
                           f"choosing a source, not for moving a database: use "
                           f"the desktop app's native dialog, or Browse… a folder "
                           f"the bridge already serves — neither copies anything.")
                return
            safe = "".join(c if (c.isalnum() or c in "-_.") else "_"
                           for c in (name or "source"))[-80:] or "source"
            digest = hashlib.sha256(raw).hexdigest()[:12]
            folder = _stage_dir()
            try:
                folder.mkdir(parents=True, exist_ok=True)
                target = folder / f"{digest}-{safe}"
                # content-addressed by prefix: the same file staged twice is one
                # file, so re-picking it does not fill the folder with copies
                if not target.exists():
                    target.write_bytes(raw)
            except OSError as exc:
                self._fail(500, f"cannot stage the file: {exc}")
                return
            # …and the staging folder is served, or the path we just returned
            # would 403 on the very next call
            if str(folder) not in _FS_ROOTS:
                _set_fs_roots(_FS_ROOTS + [str(folder)])
            self._json({"ok": True, "path": str(target), "name": name or safe,
                        "size": len(raw), "staged": True,
                        "folder": str(folder)})

        # ── THE MAPPING EDITOR (StratiMiner family) ──────────────────────────
        #
        # Six routes, and one rule: **the mapping semantics stay in s3Dgraphy.**
        # What a field may become, which CIDOC class resolves to which EM type,
        # which edge the datamodel allows between two types, whether a mapping is
        # coherent — all answered by `api.mapping_*`. EMStudio draws the table and
        # takes the choice. A picker that carried its own list of node types would
        # be a second datamodel, and the one thing this editor exists to produce
        # is a file that agrees with the first.
        #
        # `/mapping-fields` READS THE DISK, so it goes through the same stricter
        # gate as `/fs/*`: a source table is a folder of excavation data, and the
        # reason that gate exists does not stop applying because the route has a
        # different prefix.
        def _mapping(self, route, body):
            needed = ("mapping_source_fields", "mapping_target_catalog",
                      "mapping_allowed_edges", "mapping_validate", "mapping_apply")
            for op in needed:
                if not hasattr(api, op):
                    self._fail(501, f"the mapping editor needs a newer s3dgraphy "
                                    f"(api.{op} is missing)")
                    return
            if route in ("/mapping-fields", "/mapping-apply",
                         "/spot-heights-source", "/spot-heights-preview",
                         "/mapping-open", "/mapping-write",
                         "/mapping-propose", "/mapping-rank", "/mapping-plan",
                         "/mapping-preview", "/mapping-home") \
                    and not self._fs_gate():
                return                             # _fail already answered
            if route.startswith("/spot-heights-") and not hasattr(api, "spot_heights_preview"):
                self._fail(501, "spot-height tables need s3dgraphy >= 1.6.0.dev168 "
                                "(api.spot_heights_preview is missing)")
                return
            try:
                if route in ("/spot-heights-source", "/spot-heights-preview"):
                    # MICRO-PT16 · A TABLE OF SPOT HEIGHTS (cores, map readings,
                    # testimonies). What the table holds, the repeated groups
                    # proposed, the first rows read → the nodes that WILL be born:
                    # all of it s3Dgraphy's (importer.spot_heights). The bridge
                    # reads the disk behind the fs gate and carries the answer.
                    payload = self._spot_heights(route, body)
                    if payload is None:
                        return
                elif route == "/mapping-fields":
                    path = str(body.get("path") or "").strip()
                    if not path:
                        self._fail(400, "mapping-fields needs a 'path'")
                        return
                    if not os.path.isfile(path):
                        self._fail(404, f"no such file: {path}")
                        return
                    header_row = int(body.get("header_row") or 0)
                    if _is_sheet(path) and header_row > 1:
                        payload = {"ok": True, **_sheet_fields(
                            path, body.get("table"), header_row,
                            int(body.get("samples") or 3))}
                    else:
                        payload = {"ok": True, **api.mapping_source_fields(
                            path, format_type=body.get("format_type"),
                            table=body.get("table"),
                            record_path=body.get("record_path"),
                            samples=int(body.get("samples") or 3))}
                    # CAMPAGNA (difetto 15) · WHICH ROW is the header, proposed:
                    # the first row whose every column is filled (San Pietro:
                    # row 1 is the title «San Pietro», row 2 the header)
                    if _is_sheet(path):
                        payload.update(_sheet_header(api, path, payload.get("table") or body.get("table")))
                        payload["header_row"] = header_row or 1
                elif route == "/mapping-catalog":
                    payload = {"ok": True,
                               "catalog": api.mapping_target_catalog(),
                               # …and the SAME catalogue grouped by the ontology
                               # each class belongs to, with the version the
                               # datamodel declares. The picker draws the groups;
                               # nothing about which class is whose is decided on
                               # that side.
                               "groups": (api.mapping_target_groups()
                                          if hasattr(api, "mapping_target_groups")
                                          else []),
                               "ontologies": (api.mapping_ontologies()
                                              if hasattr(api, "mapping_ontologies")
                                              else {}),
                               "formats": list(api.mapping_formats()),
                               # …and the node type a PROPERTY column produces,
                               # so the editor can ask for a property end's legal
                               # edges without a class name written in a UI
                               # …and which files are mappable at all, so a
                               # native dialog's filter and a file browser's
                               # greying come from the library and not from a
                               # list written beside them
                               "extensions": (
                                   api.mapping_source_extensions()
                                   if hasattr(api, "mapping_source_extensions")
                                   else {}),
                               "property_type": (
                                   api.mapping_property_node_type()
                                   if hasattr(api, "mapping_property_node_type")
                                   else None),
                               "schema_version": api.mapping_schema_version(),
                               # DEV29 B7 · «A registered mapping» lists them
                               "registered": (api.registered_mappings()
                                              if hasattr(api, "registered_mappings")
                                              else [])}
                elif route == "/mapping-edges":
                    payload = {"ok": True,
                               "edges": api.mapping_allowed_edges(
                                   body.get("source_type") or None,
                                   body.get("target_type") or None),
                               "groups": (api.mapping_edge_groups(
                                   body.get("source_type") or None,
                                   body.get("target_type") or None)
                                   if hasattr(api, "mapping_edge_groups") else [])}
                elif route == "/mapping-validate":
                    mapping = body.get("mapping")
                    if not isinstance(mapping, dict):
                        self._fail(400, "mapping-validate needs a 'mapping' object")
                        return
                    payload = {"ok": True,
                               "verdict": api.mapping_validate(mapping),
                               "normalized": api.mapping_normalize(mapping)}
                    # MICRO-PT68 · the contract (targets AND notes), what
                    # s3Dgraphy can do with each class / property, what is open
                    if hasattr(api, "mapping_capabilities"):
                        from s3dgraphy.mappings.contract import check_targets
                        cols = body.get("source_columns")
                        payload.update(
                            targets=check_targets(mapping),
                            capabilities=api.mapping_capabilities(mapping),
                            open_items=api.mapping_open_items(
                                mapping, cols if isinstance(cols, list) else None))
                elif route == "/mapping-open":
                    payload = self._mapping_open(body)
                    if payload is None:
                        return
                elif route == "/mapping-write":
                    payload = self._mapping_write(body)
                    if payload is None:
                        return
                elif route in ("/mapping-desk", "/mapping-propose", "/mapping-rank",
                               "/mapping-plan", "/mapping-preview", "/mapping-home"):
                    payload = self._mapping_pt83(route, body)
                    if payload is None:
                        return
                elif route == "/mapping-apply":
                    payload = self._mapping_apply(body)
                    if payload is None:
                        return                     # _fail already answered
                else:                              # /mapping-save
                    payload = self._mapping_save(body)
                    if payload is None:
                        return
            except Exception as exc:  # pragma: no cover — surface to the UI
                import traceback
                traceback.print_exc()
                self._fail(500, f"{route} failed: {exc}")
                return
            out = json.dumps(payload).encode()
            self.send_response(200)
            self._cors()
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(out)))
            self.end_headers()
            self.wfile.write(out)

        def _spot_heights(self, route, body):
            path = str(body.get("path") or "").strip()
            if not path:
                self._fail(400, f"{route[1:]} needs a 'path'")
                return None
            if not os.path.isfile(path):
                self._fail(404, f"no such file: {path}")
                return None
            if route == "/spot-heights-source":
                return {"ok": True, **api.spot_heights_source(
                    path, body.get("settings") or None)}
            mapping = body.get("mapping")
            if not isinstance(mapping, dict):
                self._fail(400, "spot-heights-preview needs a 'mapping' object")
                return None
            host = None
            doc = body.get("doc")
            if doc is not None:
                try:
                    container, _w = api.load_container(doc)
                except Exception as exc:               # noqa: BLE001
                    self._fail(400, f"the 'doc' is not a readable em.json: {exc}")
                    return None
                gid = str(body.get("graph_id") or "").strip() or None
                host = (container.graphs.get(gid) if gid
                        else next(iter(container.graphs.values()), None))
            preview = api.spot_heights_preview(
                mapping, path, graph=host, rows=int(body.get("rows") or 5),
                epochs=body.get("epochs") or None,
                positions=body.get("positions") or None,
                lang=str(body.get("lang") or "it"))
            # the epochs of the graph a category may be mapped on, for the table
            # category → epoch the editor draws
            graph_epochs = api.spot_heights_epochs(host) if host is not None else []
            return {"ok": True, "preview": preview, "graph_epochs": graph_epochs}

        def _mapping_apply(self, body):
            """Run a mapping over a source and hand back the em.json it made —
            or, given a host graph, only what it ADDED to it.

            Two modes of loading, one endpoint, because they are one act with two
            targets:

            * **a new graph** (no `doc`). The graph goes out as a DOCUMENT, not
              as an object: the caller decides what to do with it (adopt it as a
              volatile auxiliary, keep it as a new graph, throw it away).
              `mode: volatile` marks every node it added with `aux_volatile` —
              the same marker EMStudio's own auxiliaries carry, so an existing
              bake promotes them and nothing needed a second concept;
            * **this graph** (`doc` + optional `graph_id`). The bridge is
              stateless — it holds no open documents — so "the graph already
              open" arrives the way it does on every other route here: the
              container travels in the body and the id picks the graph inside it.
              What comes back is then the **delta**, the nodes and edges this
              call added, because that is what the caller injects; sending the
              host graph back would make the caller re-adopt a copy of what it
              already has.

            `attach_only` is the third thing, and it is about neither target: it
            says whether a row that matches NO node may create one. On, it may
            not, and the keys that found nothing come back in
            `report.unmatched` — without which "attach" is a quiet way of
            inventing stratigraphic units out of typos.
            """
            mapping = body.get("mapping")
            mapping_path = str(body.get("mapping_path") or "").strip()
            if not isinstance(mapping, dict) and mapping_path:
                # THE ORDINARY CASE for a partner's descriptor: it lives beside
                # the dataset, not in the registry. Reading it here (behind the
                # same filesystem gate as `path`) is what makes "pick the json
                # next to the csv" a first-class way to import.
                if not os.path.isfile(mapping_path):
                    self._fail(404, f"no such mapping file: {mapping_path}")
                    return None
                try:
                    with open(mapping_path, encoding="utf-8-sig") as handle:
                        mapping = json.load(handle)
                except Exception as exc:               # noqa: BLE001
                    self._fail(400, f"{os.path.basename(mapping_path)} is not "
                                    f"readable as a mapping: {exc}")
                    return None
                if not isinstance(mapping, dict):
                    self._fail(400, f"{os.path.basename(mapping_path)} is not a "
                                    f"mapping object")
                    return None
            registry_name = str(body.get("mapping_name") or "").strip()
            if not isinstance(mapping, dict) and registry_name:
                # …and the third way in: a mapping already FILED, named. Loaded
                # here rather than by the importer because `apply_mapping` works
                # on the mapping OBJECT — it hands the name to the table
                # importers and then overwrites what they loaded with the object
                # it was given, so a name with no object behind it would apply an
                # empty mapping and report ok.
                try:
                    from s3dgraphy.mappings import mapping_registry
                    for kind in ("generic", "pyarchinit", "emdb", "source_list",
                                 "spot_heights"):
                        mapping = mapping_registry.load_mapping(registry_name,
                                                                kind)
                        if mapping:
                            break
                except Exception as exc:               # noqa: BLE001
                    self._fail(400, f"the registry could not load "
                                    f"{registry_name!r}: {exc}")
                    return None
                if not isinstance(mapping, dict) or not mapping:
                    self._fail(404, f"no mapping named {registry_name!r} in the "
                                    f"s3Dgraphy registry — save it first, or "
                                    f"point at the file itself")
                    return None
            path = str(body.get("path") or "").strip()
            if not isinstance(mapping, dict) or not path:
                self._fail(400, "mapping-apply needs a 'mapping' (or a "
                                "'mapping_path', or a registered "
                                "'mapping_name') and a 'path'")
                return None
            if not os.path.isfile(path):
                self._fail(404, f"no such file: {path}")
                return None
            mode = str(body.get("mode") or "volatile")
            if mode not in ("volatile", "bake"):
                self._fail(400, f"mode must be 'volatile' or 'bake', got {mode!r}")
                return None
            # `attach_only` is the wire name (the UI's word: attach this table to
            # this graph); `enrich_only` is the library's, and it is the one the
            # importers already used. One flag, and the two names are accepted
            # here rather than renamed on either side.
            attach_only = bool(body.get("attach_only",
                                        body.get("enrich_only", False)))

            host = None
            doc = body.get("doc")
            graph_id = str(body.get("graph_id") or "").strip() or None
            if doc is not None:
                try:
                    container, warnings = api.load_container(doc)
                except Exception as exc:               # noqa: BLE001
                    self._fail(400, f"the 'doc' is not a readable em.json: {exc}")
                    return None
                for w in warnings:
                    sys.stderr.write(f"  [bridge] warning: {w}\n")
                host = (container.graphs.get(graph_id) if graph_id
                        else next(iter(container.graphs.values()), None))
                if host is None:
                    self._fail(400,
                               f"no graph {graph_id!r} in this container"
                               if graph_id else
                               "this container has no graph to apply onto")
                    return None
            elif attach_only:
                # Refused rather than silently downgraded: attach-only against a
                # graph that was not sent would skip EVERY row and report a
                # cheerful ok over an empty result.
                self._fail(400, "attach_only needs the host graph — send the "
                                "current 'doc' (and a 'graph_id' when the "
                                "container holds more than one)")
                return None

            if attach_only and "enrich_only" not in inspect.signature(
                    api.mapping_apply).parameters:
                self._fail(501, "attaching a table to an existing graph needs a "
                                "newer s3dgraphy (api.mapping_apply has no "
                                "enrich_only). Point the bridge at a newer "
                                "checkout with --s3dgraphy.")
                return None

            before_nodes = ({n.node_id for n in host.nodes} if host is not None
                            else set())
            before_edges = ({e.edge_id for e in host.edges} if host is not None
                            else set())
            extra = {"enrich_only": True} if attach_only else {}
            injector = str(body.get("injector") or "").strip()
            if injector:
                extra["injector"] = injector
            # The header row and the language of the source go to s3Dgraphy
            # (dev26: `mapping_apply(header_row=, source_lang=)`). Until dev25
            # the bridge handed the importer a COPY of the workbook starting at
            # the chosen row; the copy is gone, the file is read where it is.
            header_row = int(body.get("header_row") or 0) or None
            source_lang = str(body.get("source_lang") or "").strip() or None
            params = inspect.signature(api.mapping_apply).parameters
            if header_row and header_row > 1 and "header_row" not in params:
                self._fail(501, "a header that is not on row 1 needs s3dgraphy "
                                ">= 1.6.0.dev26 (api.mapping_apply has no header_row)")
                return None
            if header_row and "header_row" in params:
                extra["header_row"] = header_row
            if source_lang and "source_lang" in params:
                extra["source_lang"] = source_lang
            # A mapping WRITTEN in the editor, over a sheet: s3Dgraphy's table
            # importers load their mapping from the registry BY NAME
            # (`apply_mapping`: «a xlsx source needs mapping_name»), and the
            # editor holds an object. Measured 1 Oct 2026 on San Pietro: an
            # authored mapping over an xlsx never reached the importer, saved or
            # not. The object is filed in the stage's own registry folder, under
            # its name, and applied by that name — the same object, nothing
            # rewritten.
            mapping_name = str(body.get("mapping_name") or "").strip() or None
            # MICRO-PT16 · a SPOT-HEIGHT mapping goes to s3Dgraphy's own importer
            # as an object (it needs no registry name), with what is decided at
            # import time: the category → epoch table, the CRS, the positions a
            # caller computed (a polygon layer's centroids are not s3Dgraphy's).
            is_spot = isinstance(mapping, dict) and str(mapping.get("kind") or "") == "spot_heights"
            if is_spot:
                if "options" not in params:
                    self._fail(501, "spot-height tables need s3dgraphy >= 1.6.0.dev168 "
                                    "(api.mapping_apply has no options)")
                    return None
                opts = body.get("options") if isinstance(body.get("options"), dict) else {}
                extra["options"] = {k: v for k, v in opts.items()
                                    if k in ("epochs", "crs", "positions", "stratigraphy", "lang")}
            elif isinstance(body.get("options"), dict) and "options" in params:
                # MICRO-PT94 · the site's code, given once at import: the first
                # part of the label (mapping grammar 1.9, name_compose) and the
                # code of the study (s3dgraphy ≥ 1.6.0.dev225)
                opts = body["options"]
                picked = {k: opts[k] for k in ("site_code", "site_codes") if k in opts}
                if picked:
                    extra["options"] = picked
            if mapping_name is None and _is_sheet(path) and isinstance(mapping, dict) and not is_spot:
                try:
                    from s3dgraphy.mappings import mapping_registry
                    folder = _stage_dir() / "mappings"
                    folder.mkdir(parents=True, exist_ok=True)
                    raw_name = str(mapping.get("name") or "editor")
                    safe = "".join(c if (c.isalnum() or c in "-_") else "_" for c in raw_name) or "editor"
                    mapping_name = f"{safe}_mapping"
                    with open(folder / f"{mapping_name}.json", "w", encoding="utf-8") as handle:
                        json.dump(mapping, handle, ensure_ascii=False, indent=1)
                    mapping_registry.add_mapping_directory("generic", str(folder))
                except Exception as exc:               # noqa: BLE001
                    self._fail(500, f"the mapping could not be filed for the sheet importer: {exc}")
                    return None
            report = api.mapping_apply(mapping, path, mode=mode, graph=host,
                                       mapping_name=mapping_name,
                                       **extra)
            graph = report.pop("graph", None)
            # MICRO-PT79 · a pyArchInit database with several sites, as a NEW
            # graph: one graph per site in one container (s3Dgraphy answers
            # `container`). The whole container goes out, flagged, and the
            # caller opens it as a project of N graphs.
            container = report.pop("container", None)
            out = {"ok": bool(report.get("ok")), "report": report}
            if container is not None and host is None and report.get("ok"):
                out["graph"] = api.container_to_emjson(container)
                out["container"] = True
                return out
            if graph is not None and report.get("ok"):
                document = api.graph_to_emjson(graph)
                if host is not None:
                    # THE DELTA. The caller asked to add to a graph it is holding
                    # in memory; handing it the whole graph back would be handing
                    # it its own document to merge with itself.
                    g = document.get("graph") or {}
                    g["nodes"] = [n for n in (g.get("nodes") or [])
                                  if n.get("id") not in before_nodes]
                    g["edges"] = [e for e in (g.get("edges") or [])
                                  if e.get("id") not in before_edges]
                    out["delta"] = True
                    out["graph_id"] = str(getattr(host, "graph_id", "") or "")
                out["graph"] = document
            return out

        def _mapping_open(self, body):
            """MICRO-PT68 · a mapping FILE on the mapper's desk: by path, or by a
            name of the registry (resolved to its file, so it can be written
            back). The file as it is, and what s3Dgraphy says of it."""
            if not hasattr(api, "mapping_open"):
                self._fail(501, "opening a mapping file needs s3dgraphy with "
                                "api.mapping_open (MICRO-PT68)")
                return None
            path = str(body.get("path") or "").strip()
            name = str(body.get("name") or "").strip()
            if not path and name:
                from s3dgraphy.mappings import mapping_registry
                for kind in ("pyarchinit", "emdb", "generic", "source_list"):
                    found = mapping_registry.find_mapping_file(name, kind)
                    if found:
                        path = found
                        break
                if not path:
                    self._fail(404, f"no mapping named {name!r} in the registry")
                    return None
            if not path:
                self._fail(400, "mapping-open needs a 'path' or a 'name'")
                return None
            if not os.path.isfile(path):
                self._fail(404, f"no such file: {path}")
                return None
            cols = body.get("source_columns")
            try:
                out = api.mapping_open(path, cols if isinstance(cols, list) and cols else None)
            except ValueError as exc:
                self._fail(400, f"{path} is not a mapping: {exc}")
                return None
            out["writable"] = os.access(path, os.W_OK)
            return {"ok": True, **out}

        def _mapping_write(self, body):
            """MICRO-PT68 · the mapping written back onto the file it was opened
            from. Not a write-anywhere endpoint: the target must be an EXISTING
            .json that already holds a mapping (column_mappings or records), and
            what is written must be one too."""
            path = str(body.get("path") or "").strip()
            mapping = body.get("mapping")
            if not path or not isinstance(mapping, dict):
                self._fail(400, "mapping-write needs a 'path' and a 'mapping'")
                return None
            # MICRO-PT83 · «Nuovo da file d'esempio»: a NEW mapping file, asked
            # with create: a .json that does not exist yet, in a folder that does
            # (the fs gate already passed), and a mapping as content
            if (body.get("create") and path.endswith(".json") and not os.path.exists(path)
                    and os.path.isdir(os.path.dirname(path) or ".")):
                if not (isinstance(mapping.get("column_mappings"), dict)
                        or isinstance(mapping.get("records"), list)):
                    self._fail(409, "only a mapping is written as a mapping file")
                    return None
                with open(path, "w", encoding="utf-8") as handle:
                    handle.write(json.dumps(mapping, ensure_ascii=False, indent=2) + "\n")
                return {"ok": True, "path": path, "created": True,
                        "verdict": api.mapping_validate(mapping)}
            if not path.endswith(".json") or not os.path.isfile(path):
                self._fail(404, f"no mapping file to write back to: {path}")
                return None

            def _is_mapping(m):
                return isinstance(m, dict) and (isinstance(m.get("column_mappings"), dict)
                                                or isinstance(m.get("records"), list))
            try:
                with open(path, encoding="utf-8") as handle:
                    current = json.load(handle)
            except Exception as exc:                     # noqa: BLE001
                self._fail(409, f"{path} is not a JSON mapping: {exc}")
                return None
            if not _is_mapping(current) or not _is_mapping(mapping):
                self._fail(409, f"{path}: only a mapping is written over a mapping")
                return None
            text = json.dumps(mapping, ensure_ascii=False, indent=2) + "\n"
            try:
                with open(path, encoding="utf-8") as handle:
                    old_text = handle.read()
                # MICRO-PT83 · the file's own indentation kept (em-profiles'
                # mappings are written with one space): a file opened and saved
                # without a change comes back byte for byte
                lead = re.match(r"\{\r?\n([ \t]+)\"", old_text)
                if lead and lead.group(1) != "  ":
                    unit = lead.group(1)
                    text = json.dumps(mapping, ensure_ascii=False,
                                      indent=unit if "\t" in unit else len(unit))
                    text += "\n" if old_text.endswith("\n") else ""
                text = _keep_unchanged_blocks(old_text, current, text, mapping)
            except Exception:                            # noqa: BLE001 — the plain dump is right too
                pass
            with open(path, "w", encoding="utf-8") as handle:
                handle.write(text)
            return {"ok": True, "path": path,
                    "verdict": api.mapping_validate(mapping)}

        # ── MICRO-PT83 · the mapper in two windows ─────────────────────────
        #
        # The editor of a mapping FILE and the small «import with a mapping»
        # window ask s3Dgraphy (api.mapping_desk, mapping_propose, mapping_rank,
        # mapping_import_plan, mapping_preview); the bridge reads the disk behind
        # the fs gate, resolves a mapping given by path or by registered name,
        # and says whether a file is the copy IN its package or one outside.
        def _pt83_mapping_of(self, body):
            """The mapping a request names: inline, by path, or by registered
            name. ``(mapping, path)``; ``(None, why)`` when it cannot be read."""
            m = body.get("mapping")
            if isinstance(m, dict):
                return m, str(body.get("mapping_path") or "")
            path = str(body.get("mapping_path") or "").strip()
            name = str(body.get("mapping_name") or "").strip()
            if not path and name:
                from s3dgraphy.mappings import mapping_registry
                for kind in ("pyarchinit", "emdb", "generic", "source_list"):
                    found = mapping_registry.find_mapping_file(name, kind)
                    if found:
                        path = found
                        break
            if not path or not os.path.isfile(path):
                return None, f"no mapping file: {path or name}"
            try:
                with open(path, encoding="utf-8") as handle:
                    return json.load(handle), path
            except Exception as exc:                     # noqa: BLE001
                return None, f"{path} is not a JSON mapping: {exc}"

        def _pt83_package_dirs(self):
            """``[(package, folder)]`` where the mappings of a PACKAGE live: the
            library's own registry folders, the development checkout of
            em-profiles (EM_PROFILES_DIR, else the sibling of the s3Dgraphy
            checkout the bridge imports), then the profiles installed here."""
            out = []
            try:
                import s3dgraphy
                lib = os.path.dirname(os.path.abspath(s3dgraphy.__file__))
                out.append(("s3dgraphy", os.path.join(lib, "mappings")))
            except Exception:                            # noqa: BLE001
                lib = ""
            roots = [os.environ.get("EM_PROFILES_DIR") or ""]
            if lib:
                # <checkout>/src/s3dgraphy → <checkout>/../em-profiles
                roots.append(os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(lib))),
                                          "em-profiles"))
            for root in roots:
                prof = os.path.join(root, "profiles") if root else ""
                if prof and os.path.isdir(prof):
                    for name in sorted(os.listdir(prof)):
                        d = os.path.join(prof, name, "data", "mappings")
                        if os.path.isdir(d):
                            out.append((f"em-profiles/{name}", d))
            try:
                from s3dgraphy.mappings.registry import profile_mapping_dirs
                for d in profile_mapping_dirs(None):
                    out.append(("installed", d))
            except Exception:                            # noqa: BLE001
                pass
            return out

        def _pt83_home(self, path):
            """Is *path* the file IN its package, or a copy outside? And where
            the package's file is (by file name; the s3Dgraphy registry's,
            em-profiles' development checkout before an installed copy)."""
            real = os.path.realpath(path)
            base = os.path.basename(path)
            dirs = self._pt83_package_dirs()
            inside = None
            home = None
            package = None
            for pkg, d in dirs:
                rd = os.path.realpath(d)
                if real.startswith(rd + os.sep):
                    inside = pkg
                    break
            if inside:
                return {"inside": True, "package": inside, "home": path}
            for pkg, d in dirs:
                for dirpath, _dirs, filenames in os.walk(d):
                    if base in filenames:
                        home = os.path.join(dirpath, base)
                        package = pkg
                        break
                if home:
                    break
            return {"inside": False, "package": package, "home": home}

        def _mapping_pt83(self, route, body):
            if not hasattr(api, "mapping_desk"):
                self._fail(501, "the mapper in two windows needs s3dgraphy with "
                                "api.mapping_desk (MICRO-PT83, 1.6.0.dev211)")
                return None
            if route == "/mapping-desk":
                mapping, why = self._pt83_mapping_of(body)
                if mapping is None:
                    self._fail(400, why)
                    return None
                from s3dgraphy.mappings.contract import check_targets
                return {"ok": True, **api.mapping_desk(mapping, str(body.get("lang") or "en")),
                        "targets": check_targets(mapping),
                        "verdict": api.mapping_validate(mapping)}
            if route == "/mapping-home":
                path = str(body.get("path") or "").strip()
                if not path:
                    self._fail(400, "mapping-home needs a 'path'")
                    return None
                return {"ok": True, **self._pt83_home(path)}
            path = str(body.get("path") or "").strip()
            if not path or not os.path.isfile(path):
                self._fail(404, f"no such file: {path}")
                return None
            if route == "/mapping-propose":
                got = api.mapping_source_fields(path, table=body.get("table") or None,
                                                record_path=body.get("record_path") or None)
                mapping = api.mapping_propose(got.get("fields") or [], fmt=got.get("format") or "",
                                              source=path, table=got.get("table"),
                                              record_path=got.get("record_path"),
                                              author=str(body.get("author") or ""))
                return {"ok": True, "mapping": mapping, **got}
            if route == "/mapping-rank":
                cands = []
                for row in api.registered_mappings():
                    m, p = self._pt83_mapping_of({"mapping_name": row.get("name")})
                    if m is not None:
                        cands.append((p, m))
                for extra in body.get("extra_paths") or []:
                    m, p = self._pt83_mapping_of({"mapping_path": extra})
                    if m is not None and all(p != c[0] for c in cands):
                        cands.append((p, m))
                ranked = api.mapping_rank(path, cands)
                names = {p: r.get("name") for r in api.registered_mappings()
                         for p in [self._pt83_mapping_of({"mapping_name": r.get("name")})[1]]}
                for r in ranked:
                    r["path"] = r.pop("label")
                    r["registered"] = names.get(r["path"])
                return {"ok": True, "ranked": ranked}
            mapping, why = self._pt83_mapping_of(body)
            if mapping is None:
                self._fail(400, why)
                return None
            if route == "/mapping-plan":
                return {"ok": True, **api.mapping_import_plan(mapping, path)}
            return {"ok": True, **api.mapping_preview(
                mapping, path, rows=int(body.get("rows") or 3),
                triples=bool(body.get("triples")))}

        def _mapping_save(self, body):
            """File the mapping where the registry can find it.

            Gated on `EM_USER_MAPPINGS`, and that is deliberate: a bridge that
            wrote JSON wherever a browser asked would be a write-anywhere
            endpoint on localhost. With the variable unset the refusal names it
            and the editor falls back to a plain DOWNLOAD, which needs no new
            write surface at all."""
            root = (os.environ.get("EM_USER_MAPPINGS") or "").strip()
            if not root:
                self._fail(501,
                           "saving into the registry needs EM_USER_MAPPINGS "
                           "(a directory this bridge may write mappings into). "
                           "Unset, the editor downloads the JSON instead — which "
                           "needs no write access at all.")
                return None
            mapping = body.get("mapping")
            name = str(body.get("name") or (mapping or {}).get("name") or "").strip()
            if not isinstance(mapping, dict) or not name:
                self._fail(400, "mapping-save needs a 'mapping' and a 'name'")
                return None
            safe = "".join(c if (c.isalnum() or c in "-_") else "_" for c in name)
            if not safe:
                self._fail(400, f"the name {name!r} has nothing usable in it")
                return None
            os.makedirs(root, exist_ok=True)
            # The house convention is `<name>_mapping.json` (pyarchinit_usr_mapping,
            # usm_mapping, …) and the registry looks a mapping up by its FILE name
            # without the extension. So the loadable name is `<name>_mapping`, and
            # that — not `<name>` — is what goes back: measured, a mapping saved as
            # "round2xlsx" could not be applied as "round2xlsx", which reads as a
            # broken save rather than as a naming convention.
            registered = f"{safe}_mapping"
            target = os.path.join(root, f"{registered}.json")
            with open(target, "w", encoding="utf-8") as handle:
                json.dump(mapping, handle, ensure_ascii=False, indent=1)
            # …and register the directory so `load_mapping(name)` finds it in this
            # process too, not only after a restart
            try:
                from s3dgraphy.mappings import mapping_registry
                mapping_registry.add_mapping_directory("generic", root)
            except Exception as exc:  # noqa: BLE001 — saving worked either way
                sys.stderr.write(f"  [bridge] mapping saved, not registered: {exc}\n")
            return {"ok": True, "path": target,
                    # the name to APPLY it by — `mapping_name` on /mapping-apply
                    "name": registered,
                    "verdict": api.mapping_validate(mapping)}

        # ── THE SHELF, as the library sees it (Traccia B) ────────────────────
        #
        # Three routes, and one rule behind all three: **the shelf's semantics
        # stay in s3Dgraphy**. EMStudio draws the table and takes the gesture;
        # what a row MEANS — where the bytes are, whether it is in use, which
        # roles exist, what a URI acquisition produces — is answered here by
        # `api.shelf_table` / `api.resource_roles` / `api.uri_acquisition_record`,
        # because a second implementation in TypeScript is a second answer, and a
        # shelf with two answers to "is this in use?" is worse than no badge.
        #
        # Every route takes the CONTAINER (`doc`), not one graph: a resource sits
        # on the ShelfGraph and is hatted into a STUDY graph, so asking one graph
        # alone gets the mode wrong half the time.
        def _shelf(self, route, body):
            for op in ("shelf_table", "shelf_table_columns", "resource_roles"):
                if not hasattr(api, op):
                    self._fail(501, f"the shelf table needs a newer s3dgraphy "
                                    f"(api.{op} is missing)")
                    return
            doc = body.get("doc")
            if doc is None:
                self._fail(400, f"{route} needs the current 'doc' (em.json)")
                return
            try:
                container, warnings = api.load_container(doc)
                for w in warnings:
                    sys.stderr.write(f"  [bridge] warning: {w}\n")
                payload = {"ok": True}
                if route == "/shelf-add-uri":
                    uri = str(body.get("uri") or "").strip()
                    if not uri:
                        self._fail(400, "shelf-add-uri needs a 'uri'")
                        return
                    payload.update(self._shelf_add_uri(container, body, uri))
                elif route == "/shelf-hat":
                    outcome = self._shelf_hat(container, body)
                    if outcome is None:
                        return                       # _fail already answered
                    payload.update(outcome)
                elif route == "/shelf-facets":
                    # WHERE a promotion may land, per facet — from the CONNECTIONS
                    # DATAMODEL (`api.attach_candidates`), never from a list in
                    # the UI. This is what makes the dialog honest about
                    # something surprising: a **Document does not attach to an
                    # Epoch**. "Put it in time" is the RM facet's business
                    # (has_first_epoch / survive_in_epoch); a Document attaches to
                    # what it DOCUMENTS. A picker that offered epochs for a
                    # Document would offer an edge the datamodel refuses.
                    graph_id = body.get("graph_id")
                    target = (container.graphs.get(graph_id) if graph_id
                              else container.active())
                    if target is None:
                        self._fail(404,
                                   f"no graph {graph_id!r} in this container"
                                   if graph_id else
                                   "this project has no study graph yet — open "
                                   "or create one to promote into")
                        return
                    payload["facets"] = list(api.hat_facets())
                    payload["candidates"] = {
                        facet: api.attach_candidates(facet, target)
                        for facet in api.hat_facets()}
                    payload["graph_id"] = str(
                        getattr(target, "graph_id", "") or "")
                    payload["graph_ids"] = list(container.graphs)
                # …and every route answers with the TABLE, so a caller never has
                # to ask twice and can never render a stale row beside a fresh
                # one. The vocabularies travel with it for the same reason: a UI
                # that hardcoded the two roles would be a third place they live.
                payload.update({
                    "columns": list(api.shelf_table_columns()),
                    "rows": api.shelf_table(container),
                    "roles": list(api.resource_roles()),
                    "access_modes": list(api.access_modes())
                    if hasattr(api, "access_modes") else [],
                    "shelf": (api.graph_to_emjson(container.shelf)["graph"]
                              if getattr(container, "shelf", None) else None),
                })
            except Exception as exc:  # pragma: no cover — surface to the UI
                import traceback
                traceback.print_exc()
                self._fail(500, f"{route} failed: {exc}")
                return
            out = json.dumps(payload).encode()
            self.send_response(200)
            self._cors()
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(out)))
            self.end_headers()
            self.wfile.write(out)

        def _shelf_add_uri(self, container, body, uri):
            """Paste a link → a shelf entry that is the URI and nothing else.

            No bytes are copied and no object store is touched (that is the point
            of the `uri` mapping), and the resource id comes from the URI — so
            pasting the same link twice does not grow the shelf. The idempotence
            is the library's; this route only carries the gesture."""
            if not hasattr(api, "uri_acquisition_record"):
                raise RuntimeError("this s3dgraphy has no URI acquisition "
                                   "(api.uri_acquisition_record)")
            if container.shelf is None:
                container.shelf = api.new_shelf()
            before = {e["id"] for e in api.list_shelf(container.shelf)}
            record = api.uri_acquisition_record(
                uri, access=body.get("access") or "open")
            descriptor = api.apply_acquisition_mapping("uri", record)
            role = body.get("role")
            if role:
                descriptor.setdefault("asset", {})["role"] = role
            info, _shelf = api.acquire_from_descriptor(descriptor, container.shelf)
            return {"resource_id": info["resource_id"],
                    "acquisition_id": info["acquisition_id"],
                    "entry": info["entry"],
                    # SAID, because silence here reads as a failed add: a link
                    # already on the shelf is one entry, not two.
                    "created": info["resource_id"] not in before}

        def _shelf_hat(self, container, body):
            """Promote a shelf entry into a study graph through a FACET.

            The facets and their targets are the library's (`hat_as_document` /
            `hat_as_representation_model` / …) — this picks the member graph and
            passes the arguments through. Returns the updated study graph so the
            caller can adopt it."""
            rid = str(body.get("resource_id") or "")
            if not rid:
                self._fail(400, "shelf-hat needs a 'resource_id'")
                return None
            facet = str(body.get("facet") or "document").lower()
            ops = {"document": "hat_as_document",
                   "rm": "hat_as_representation_model",
                   "rmsf": "hat_as_rmsf",
                   "rmdoc": "hat_as_rmdoc"}
            if facet not in ops:
                self._fail(400, f"unknown facet {facet!r}; expected one of "
                                f"{sorted(ops)}")
                return None
            graph_id = body.get("graph_id")
            target = (container.graphs.get(graph_id) if graph_id
                      else container.active())
            if target is None:
                # …and say WHICH of the two things is missing: a project with no
                # study graph at all is a different problem from a graph_id that
                # does not name one, and "no graph None" helps nobody.
                self._fail(404,
                           f"no graph {graph_id!r} in this container to promote "
                           f"into" if graph_id else
                           "this project has no study graph yet — open or create "
                           "one, then promote into it")
                return None
            if container.shelf is None:
                self._fail(400, "this project has no shelf to promote from")
                return None
            kwargs = {"shelf": container.shelf}
            if body.get("name"):
                kwargs["name"] = body["name"]
            if body.get("attach_to"):
                kwargs["attach_to"] = body["attach_to"]
            if facet == "rm" and body.get("epochs"):
                kwargs["epochs"] = list(body["epochs"])
            if facet == "document":
                # canonical by default: "promote to Document" means make it the
                # document of record for this resource, which is what
                # `mark_as_canonical` says.
                kwargs["mark_as_canonical"] = bool(body.get("canonical", True))
            try:
                result = getattr(api, ops[facet])(target, rid, **kwargs)
            except ValueError as exc:
                self._fail(400, str(exc))
                return None
            return {"facet": facet, "result": result,
                    "graph_id": str(getattr(target, "graph_id", "") or ""),
                    "graph": api.graph_to_emjson(target)}

        # term + facet → ranked offline authority candidates (P1-D).
        # The resolver is pure Python (no rdflib/network); imported lazily so a
        # slimmed sidecar still serves it. Returns 400 on a bad facet.
        def _web_meta(self, url):
            """MICRO-ARCHIVIO-1 · what a web address says of itself, for the
            Shelf's preview: ``{ok, kind, url, title, description, image, site,
            media_type, json?}``. ``kind`` is ``image`` / ``pdf`` (the address IS
            the thing), ``json`` (a IIIF manifest, a catalogue's record — handed
            back for the page to read), or ``page`` (an HTML page, read for its
            OpenGraph / Twitter / JSON-LD / <title>). Only http(s); at most
            1.5 MB read; nothing is kept."""
            if not re.match(r"^https?://", url or "", re.I):
                self._fail(400, "web-meta needs an http(s) 'url'")
                return
            import urllib.request
            req = urllib.request.Request(url, headers={
                "User-Agent": "EMStudio-bridge/1 (shelf preview)",
                "Accept": "text/html,application/ld+json,application/json;q=0.9,image/*;q=0.8,*/*;q=0.5"})
            try:
                with em_net.urlopen(req, timeout=12) as res:
                    final = res.geturl() or url
                    ctype = (res.headers.get("Content-Type") or "").split(";")[0].strip().lower()
                    if ctype.startswith("image/"):
                        self._json({"ok": True, "kind": "image", "url": final, "media_type": ctype})
                        return
                    if ctype == "application/pdf":
                        self._json({"ok": True, "kind": "pdf", "url": final, "media_type": ctype})
                        return
                    raw = res.read(1_500_000)
            except Exception as exc:
                self._json({"ok": False, "url": url, "error": em_net.reason(exc)})
                return
            text = raw.decode("utf-8", errors="replace")
            if "json" in ctype or text.lstrip()[:1] in ("{", "["):
                try:
                    self._json({"ok": True, "kind": "json", "url": final, "media_type": ctype,
                                "json": json.loads(text)})
                    return
                except ValueError:
                    pass
            self._json({"ok": True, "kind": "page", "url": final, "media_type": ctype,
                        **_page_meta(text, final)})

        def _resolve_authority(self, term, facet):
            facets = api.authority_facets()
            if not facets:  # resolver/authorities unavailable in this build
                self._fail(501, "authority resolver unavailable")
                return
            if (facet or "").upper() not in facets:
                self._fail(
                    400,
                    f"unknown facet {facet!r}; expected one of {sorted(facets)}")
                return
            candidates = api.resolve_authority(term, facet)
            out = json.dumps(
                {"ok": True, "term": term, "facet": (facet or "").upper(),
                 "candidates": candidates}).encode()
            self.send_response(200)
            self._cors()
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(out)))
            self.end_headers()
            self.wfile.write(out)

        # The session API key (S3). Three routes, and note the shape of the set:
        # you can PUT a key and you can DELETE it, but there is nothing that
        # GIVES one back. `/llm-key-status` answers "is there one, and where
        # from" — never "which one". That asymmetry is the invariant; it is the
        # same one the desktop shell keeps in Rust.
        #
        # The key exists in a module variable for the life of this process. It
        # is not written to disk, not put in the environment, not echoed in a
        # response, and not logged: the access log prints the request LINE only
        # (method + path), never the body, and the failure paths below say what
        # went wrong without quoting what was sent.
        def _llm_key_status(self):
            try:
                _here = str(pathlib.Path(__file__).resolve().parent)
                if _here not in sys.path:
                    sys.path.insert(0, _here)
                from llm_provider import api_key_source
            except ImportError as exc:
                self._fail(501, f"LLM seam unavailable: {exc}")
                return
            source = api_key_source()
            self._json({"ok": True, "set": source != "none", "source": source})

        def _llm_endpoint(self, body):
            """MICRO-AI1 · GET /llm-endpoint, POST /set-llm-endpoint {base_url}:
            the address of the OpenAI-compatible model (Ollama, llama.cpp,
            vLLM, LiteLLM, PSNC) held in memory, like the session key, so every
            AI route that names `openai-compatible` reaches it without each
            request carrying it. Not a secret: it is returned. Whether the
            endpoint has a key of its own is said; the key never is."""
            try:
                _here = str(pathlib.Path(__file__).resolve().parent)
                if _here not in sys.path:
                    sys.path.insert(0, _here)
                import llm_provider as _lp
            except ImportError as exc:
                self._fail(501, f"LLM seam unavailable: {exc}")
                return
            if body is not None:
                url = str(body.get("base_url") or "").strip()
                if url and not url.startswith(("http://", "https://")):
                    self._fail(400, f"«{url}» is not an http(s) address")
                    return
                _lp.set_endpoint(url)
            self._json({"ok": True, "base_url": _lp.endpoint_url(),
                        "key": bool(_lp._openai_key()),
                        # MICRO-AI2 · the node asked by role: its address, and
                        # whether a token is held — never the token
                        "node": {"base_url": _lp.node_url(),
                                 "token": bool(_lp._node_token())},
                        "sovereignty": {n: getattr(_lp._PROVIDERS[n], "sovereignty", "")
                                        for n in _lp.available_providers()}})

        def _llm_node(self, body):
            """MICRO-AI2 · POST /set-llm-node {base_url, token}: the StratiGraph
            node EMStudio is connected to and the person's token, held in memory
            for `GET /llm-models?source=node` and the `stratigraph-node`
            provider (`POST /v1/ask`, by role). The token is never returned,
            never written, never logged; an empty body forgets both."""
            try:
                _here = str(pathlib.Path(__file__).resolve().parent)
                if _here not in sys.path:
                    sys.path.insert(0, _here)
                import llm_provider as _lp
            except ImportError as exc:
                self._fail(501, f"LLM seam unavailable: {exc}")
                return
            url = str(body.get("base_url") or "").strip()
            if url and not url.startswith(("http://", "https://")):
                self._fail(400, f"«{url}» is not an http(s) address")
                return
            _lp.set_node(url, str(body.get("token") or ""))
            self._json({"ok": True, "base_url": _lp.node_url(),
                        "token": bool(_lp._node_token())})

        def _llm_models(self, qs):
            """MICRO-AI2 · GET /llm-models?source=node|openai|ollama[&base=]:
            the list of models the source offers, normalised (id exactly as it
            arrives, roles, runs_at, provider, licence, sovereign/standing,
            note, max_input_tokens) with the Qwen family apart in `excluded`,
            each with its reason. A list that does not arrive answers 200 with
            ok false and its sentence: the field stays writable by hand."""
            try:
                _here = str(pathlib.Path(__file__).resolve().parent)
                if _here not in sys.path:
                    sys.path.insert(0, _here)
                import llm_provider as _lp
            except ImportError as exc:
                self._fail(501, f"LLM seam unavailable: {exc}")
                return
            source = (qs.get("source") or [""])[0]
            base = (qs.get("base") or [""])[0].strip() or None
            self._json(_lp.list_models(source, base))

        def _llm_key_write(self, route, raw):
            try:
                _here = str(pathlib.Path(__file__).resolve().parent)
                if _here not in sys.path:
                    sys.path.insert(0, _here)
                from llm_provider import (api_key_source, clear_session_key,
                                          set_session_key)
            except ImportError as exc:
                self._fail(501, f"LLM seam unavailable: {exc}")
                return

            if route == "/clear-llm-key":
                clear_session_key()
                source = api_key_source()
                self._json({"ok": True, "set": source != "none",
                            "source": source})
                return

            try:
                body = json.loads(raw.decode("utf-8")) if raw else {}
            except Exception:
                # deliberately not `{exc}`: a decoder message can carry a
                # fragment of the document, and this document is a key
                self._fail(400, "invalid JSON body")
                return
            key = (body.get("key") or "").strip() if isinstance(body, dict) else ""
            if not key:
                self._fail(400, "no key in the request body")
                return
            set_session_key(key)
            del key, body, raw
            self._json({"ok": True, "set": True, "source": api_key_source()})

        def _py_layer_image(self, parsed):
            """MICRO-GEO11 · GET /py/layer-image?plugin=&path=: em_py.layer_image
            behind the secret (em_py.gate, as every /py route)."""
            import em_py
            refused = em_py.gate(self.headers.get("Authorization"))
            if refused is not None:
                self._json(refused[1], refused[0])
                return
            q = urllib.parse.parse_qs(parsed.query)
            try:
                status, out, media = em_py.layer_image((q.get("plugin") or [""])[0], (q.get("path") or [""])[0],
                                                       (q.get("lang") or [""])[0] or None)
            except Exception as exc:  # noqa: BLE001 — an older s3Dgraphy
                self._json({"ok": False, "error": f"no layer image: {exc}"}, 501)
                return
            if status != 200:
                self._json(out, status)
                return
            import hashlib
            etag = '"' + hashlib.sha256(out).hexdigest()[:32] + '"'
            self._send_bytes(out, media, cache="no-cache", etag=etag)

        def _fs_thumb(self, raw, sha):
            """The thumbnail of a picture (or of a PDF's first page) in the
            cache EM Tools writes (`unit_images.blender.make_thumb`): the same
            folder, the same key (`<cache>/ab/abcdef…_256.png`, the file's
            sha256), the same format (Pillow `ImageOps.fit` 256×256, PNG), so
            a thumbnail made by one is read by the other. Made when missing,
            written atomically. ``X-EM-Thumb: cached | made``. Without Pillow a
            501: the page then shows the file itself."""
            import hashlib
            import re as _re
            full, err = self._fs_resolve(raw, want="file")
            if err:
                self._fail(*err)
                return
            hexd = str(sha or "").split(":", 1)[-1].lower()
            if not _re.fullmatch(r"[0-9a-f]{64}", hexd):
                digest = hashlib.sha256()
                try:
                    with open(_long_path(full), "rb") as fh:
                        for block in iter(lambda: fh.read(1024 * 1024), b""):
                            digest.update(block)
                except OSError as exc:
                    self._fail(403, f"cannot read that file: {exc.strerror}")
                    return
                hexd = digest.hexdigest()
            dst = _thumb_path(hexd)
            if os.path.isfile(dst):
                with open(dst, "rb") as fh:
                    self._send_bytes(fh.read(), "image/png", extra={"X-EM-Thumb": "cached"})
                return
            try:
                from PIL import Image, ImageOps
            except ImportError:
                self._fail(501, "no Pillow in the bridge: no thumbnail")
                return
            try:
                import io
                if full.lower().endswith(".pdf"):
                    page = self._pdf_first_page(full, 512)
                    if page is None:
                        self._fail(415, "no PDF engine in the bridge: no first page")
                        return
                    src = io.BytesIO(page[0])
                else:
                    src = _long_path(full)
                with Image.open(src) as img:
                    img = img.convert("RGB")
                    thumb = ImageOps.fit(img, (_THUMB_SIZE, _THUMB_SIZE))
                buf = io.BytesIO()
                thumb.save(buf, "PNG")
                data = buf.getvalue()
                os.makedirs(os.path.dirname(dst), exist_ok=True)
                tmp = f"{dst}.{os.getpid()}.tmp"
                with open(tmp, "wb") as fh:
                    fh.write(data)
                os.replace(tmp, dst)
            except Exception as exc:  # noqa: BLE001 — an undecodable picture
                self._fail(415, f"no thumbnail: {exc}")
                return
            self._send_bytes(data, "image/png", extra={"X-EM-Thumb": "made"})

        def _fs_checksum(self, raw):
            """sha256 of a file, as ``sha256:<hex>`` — the計算 a browser cannot do.

            The digest is what makes the shelf a curated LIST rather than a pile:
            the same photograph dragged twice from two folders is one resource,
            and only the content can say so. Streamed in blocks, because a
            resource can be an orthophoto and reading it whole to hash it would
            cost the memory of the file for no reason.

            The algorithm travels WITH the value (`sha256:`), so the string stays
            readable when something else replaces sha256.
            """
            import hashlib

            full, err = self._fs_resolve(raw, want="file")
            if err:
                self._fail(*err)
                return
            digest = hashlib.sha256()
            try:
                with open(_long_path(full), "rb") as fh:
                    for block in iter(lambda: fh.read(1024 * 1024), b""):
                        digest.update(block)
            except OSError as exc:
                if _file_state(full) == "cloud-only":
                    self._json({"ok": False, "code": "cloud-only", "error": CLOUD_ONLY_MESSAGE},
                               status=409, headers={"X-EM-File": "cloud-only"})
                    return
                self._fail(403, f"cannot read that file: {exc.strerror}")
                return
            exif = _photo_exif(full)
            self._json({"ok": True, "checksum": f"sha256:{digest.hexdigest()}",
                        "bytes": os.path.getsize(_long_path(full)),
                        **({"exif": {"camera": exif["camera"],
                                     "takenAt": exif["taken_at"]}} if exif else {})})

        def _fs_roots_edit(self, body):
            """Add or remove a served folder — the UI's channel (DS4).

            Adding a root is granting access to a folder, so it is deliberately
            explicit and deliberately narrow: one folder at a time, named by the
            person, remembered on disk. There is no "serve everything" here and
            there will not be one — the whole point of the sandbox is that the
            browser sees a library or a DOSCO folder and nothing else.
            """
            action = (body.get("action") or "add").strip().lower()
            raw = str(body.get("path") or "").strip()
            if not raw:
                self._fail(400, "roots needs a 'path'")
                return
            full = os.path.realpath(os.path.expanduser(raw))
            persisted = _fs_roots_persisted()
            whole = _fs_whole_disk_confirmed()
            if action == "add":
                if not os.path.isdir(full):
                    self._fail(400, "that path is not a directory")
                    return
                # CAMPAGNA · the WHOLE DISK is a choice said twice: the person
                # confirms it, and the confirmation is written beside it
                if _is_whole_disk(full) and not body.get("confirm_whole_disk"):
                    self._json({"ok": False, "code": "whole-disk",
                                "error": "this is the whole disk: confirm it to serve it"}, status=409)
                    return
                if full not in persisted:
                    persisted.append(full)
                if _is_whole_disk(full) and full not in whole:
                    whole.append(full)
            elif action == "remove":
                persisted = [p for p in persisted
                             if os.path.realpath(os.path.expanduser(p)) != full]
                whole = [p for p in whole if os.path.realpath(os.path.expanduser(p)) != full]
            else:
                self._fail(400, "action must be 'add' or 'remove'")
                return
            try:
                _write_fs_roots_persisted(persisted, whole)
            except OSError as exc:
                self._fail(500, f"cannot save the roots: {exc.strerror}")
                return
            # Re-resolve the live set from the same three sources as at startup,
            # so what /fs serves and what was saved can never drift apart.
            _set_fs_roots(list(_FS_ROOTS_STARTUP) + _fs_roots_servable(persisted) + _FS_ROOTS_DOC)
            self._json({"ok": True, "roots": _FS_ROOTS, "persisted": persisted,
                        "suspended": _fs_roots_suspended(), "scope": _fs_scope()})

        def _fs_doc(self, body):
            """MICRO-PERCORSI-WINDOWS · «the folder of the open em.json is always
            served». The page names the em.json it opened from the disk and its
            relative locators; the bridge serves, for this session only (nothing
            written to fs_roots.json), the em.json's folder and the study's
            folder its `../` climb to (`_doc_roots`). Measured: on a desktop
            whose fs_roots.json was empty — a fresh Windows install — the em.json's
            own folder was outside every root and every model answered 403.
            Only a file that is there and is an em.json opens anything."""
            raw = str(body.get("em_json") or "").strip()
            if not raw:
                self._fail(400, "/fs/doc needs `em_json`")
                return
            full = _short_path(os.path.realpath(_long_path(os.path.expanduser(raw))))
            if not os.path.isfile(_long_path(full)) or not re.search(r"\.(em\.json|emj|json)$", full, re.I):
                self._fail(404, "not an em.json on this computer")
                return
            locs = [str(x) for x in (body.get("locators") or []) if isinstance(x, str)][:20000]
            granted = [d for d in _doc_roots(full, locs) if os.path.isdir(_long_path(d))]
            # p.4 · this computer's OneDrive folder, named in the settings: the
            # study's `onedrive://` files are read there (never a whole disk nor
            # the home folder itself)
            od = str(body.get("onedrive_root") or "").strip()
            if od:
                od = _short_path(os.path.realpath(_long_path(os.path.expanduser(od))))
                if os.path.isdir(_long_path(od)) and not _is_whole_disk(od) \
                        and os.path.normcase(od) != os.path.normcase(str(pathlib.Path.home())):
                    granted.append(od)
            added = [d for d in granted if not _fs_inside_roots(d)]
            for d in added:
                if d not in _FS_ROOTS_DOC:
                    _FS_ROOTS_DOC.append(d)
            if added:
                _set_fs_roots(list(_FS_ROOTS) + added)
                print(f"  [bridge] serving the open document's folder(s): {', '.join(added)}",
                      file=sys.stderr)
            self._json({"ok": True, "folders": [_out_path(d) for d in granted],
                        "added": [_out_path(d) for d in added]})

        def _fs_probe(self, body):
            """MICRO-PERCORSI-WINDOWS · the state of files from a stat, never a
            read: `ok`, `folder`, `cloud-only` (there, its bytes in OneDrive),
            `missing`, or `outside` (not in a served folder: not asked)."""
            out = []
            for raw in [str(x) for x in (body.get("paths") or []) if isinstance(x, str)][:5000]:
                full = _short_path(os.path.realpath(_long_path(os.path.expanduser(raw))))
                out.append({"path": raw, "state": _file_state(full) if _fs_inside_roots(full) else "outside"})
            self._json({"ok": True, "files": out, "cloud_only_message": CLOUD_ONLY_MESSAGE})

        # ── W1 · the filesystem as two routes ──────────────────────────────
        #
        # A window cannot read a disk path. Served over http, `/Users/…/x.jpg`
        # is not even a path — the browser resolves it against the origin, and
        # the dev server answers 200 text/html (its SPA fallback), so an <img>
        # fails in DECODE with no honest network error to catch. Measured, and
        # the reason these two routes exist: the bridge reads the disk because
        # it is the only side that can, and the page addresses a URL.
        #
        # Two rules keep it dull. Everything resolves through `_fs_resolve`
        # (realpath first, so a symlink cannot walk out of a root), and nothing
        # here interprets a file: `/fs/list` names, `/fs/file` streams.

        def _fs_resolve(self, raw, *, want="any"):
            """A caller-supplied path → an absolute path inside a root, or None.

            Returns `(full, None)` when allowed and `(None, (status, message))`
            when not, so the caller answers with one branch. The refusal never
            echoes the requested path: it is caller-controlled text and this
            message is read by a human.
            """
            if not raw:
                return None, (400, "this route needs a 'path' query parameter")
            full = _short_path(os.path.realpath(_long_path(os.path.expanduser(raw))))
            if not _fs_inside_roots(full):
                return None, (403, "path outside the allowed roots. em-bridge "
                                   "serves only the folders named at launch "
                                   "(--fs-root / EM_BRIDGE_FS_ROOTS) or added "
                                   "from the interface. To browse the whole "
                                   "machine, start it with --fs-all "
                                   "(EM_BRIDGE_FS_ALL=1) — one switch, announced, "
                                   "never a default.")
            disk = _long_path(full)
            if want == "dir" and not os.path.isdir(disk):
                return None, (404, "not a directory")
            if want == "file" and not os.path.isfile(disk):
                return None, (404, "not a file")
            if not os.path.exists(disk):
                return None, (404, "no such path")
            return full, None

        @staticmethod
        def _fs_entry(full, name):
            """One directory entry, or None if it cannot be stat'ed.

            A broken symlink or a file whose permissions changed between
            `listdir` and `stat` drops out of the listing instead of failing
            it: one unreadable entry must not cost the other ninety-nine.
            """
            try:
                st = os.stat(_long_path(full))
            except OSError:
                return None
            is_dir = os.path.isdir(_long_path(full))
            entry = {
                "name": name,
                "type": "dir" if is_dir else "file",
                "size": 0 if is_dir else st.st_size,
                "mtime": int(st.st_mtime),
                "ext": "" if is_dir
                       else os.path.splitext(name)[1].lower().lstrip("."),
            }
            # MICRO-PERCORSI-WINDOWS · there, but its bytes are in the cloud
            if not is_dir and _cloud_only(st):
                entry["cloud_only"] = True
            # A symlink pointing out of the roots is REAL content of this
            # folder, so it is listed — but it will 403 when opened, and a UI
            # that only learns this from the refusal offers a dead end. Say so
            # here instead, the same way `parent: null` says "no '..' from a
            # root": the listing knows where the fence is, the caller shouldn't
            # have to discover it by walking into it.
            if not _fs_inside_roots(os.path.realpath(full)):
                entry["outside"] = True
            return entry

        def _fs_list(self, raw):
            # No path → the roots themselves, so a UI opening for the first time
            # has somewhere to start without inventing a path and getting a 403
            # for its trouble.
            if not raw:
                # In whole-disk mode the roots list is not the useful start —
                # HOME is. A picker that opened on "one bookmarked folder" when
                # the whole machine is reachable would hide what it can do.
                starts = ([str(pathlib.Path.home())] if _FS_ALL and not _FS_ROOTS
                          else list(_FS_ROOTS))
                if _FS_ALL:
                    starts = [str(pathlib.Path.home())] + [
                        r for r in _FS_ROOTS
                        if r != str(pathlib.Path.home())]
                entries = [e for e in (self._fs_entry(r, os.path.basename(r) or r)
                                       for r in starts) if e]
                for entry, root in zip(entries, starts):
                    entry["path"] = _out_path(root)
                self._json({"ok": True, "roots": True, "path": "",
                            "parent": None, "scope": _fs_scope(),
                            "entries": entries})
                return
            full, err = self._fs_resolve(raw, want="dir")
            if err:
                self._fail(*err)
                return
            try:
                names = os.listdir(_long_path(full))
            except OSError as exc:
                self._fail(403, f"cannot read that directory: {exc.strerror}")
                return
            entries = []
            for name in names:
                if name.startswith("."):        # dotfiles are noise, not content
                    continue
                entry = self._fs_entry(os.path.join(full, name), name)
                if entry:
                    entry["path"] = _out_path(os.path.join(full, name))
                    entries.append(entry)
            # Dirs first, then files, each by name folded to lower case — the
            # order a file manager gives, and stable across platforms because it
            # does not depend on the order the filesystem hands back.
            entries.sort(key=lambda e: (e["type"] != "dir", e["name"].lower()))
            # `parent` is null AT a root: the UI must not offer a ".." that
            # would 403. The listing knows where the fence is; the caller
            # should not have to work it out.
            parent = os.path.dirname(full)
            at_root = any(full == root for root in _FS_ROOTS)
            self._json({"ok": True, "roots": False, "path": _out_path(full),
                        "name": os.path.basename(full) or full,
                        "parent": None if at_root else _out_path(parent),
                        "entries": entries})

        # ── MICRO-GEOGLOBO · the globe (`em_geotiles.py`) ───────────────

        def _gis_delta(self, graph, fn):
            """``_delta_of`` kept to what ``fn`` touched: that one compares the
            EXPORTED data with the data in memory, and on Templu Mare v6 a layer
            brought in came back with 783 nodes «changed» by the export's own
            normalisation (measured 6 Nov 2026) — a change nobody made."""
            dump = lambda n: json.dumps(getattr(n, "data", None) or {}, sort_keys=True, default=str)
            before = {n.node_id: dump(n) for n in graph.nodes}
            got, delta = self._delta_of(graph, fn)
            touched = {n.node_id for n in graph.nodes if n.node_id in before and dump(n) != before[n.node_id]}
            delta["nodes_changed"] = [c for c in delta.get("nodes_changed") or [] if c.get("id") in touched]
            return got, delta

        def _source_list_post(self, body, graph):
            """``POST /graph/source-list {doc, path, plan?, mapping?, take_sheet?}``
            (MICRO-PT99): the plan, or the import as a delta. The delta carries
            the documents whose description, url or data changed (``description``
            beside ``data``: the description is not in ``data``)."""
            try:
                from s3dgraphy.importer import source_list as SLI
            except ImportError as exc:
                return 501, {"ok": False, "error": f"this s3dgraphy reads no source list (MICRO-PT99): {exc}"}
            uploaded = False
            if body.get("file_b64"):
                # a file dropped in a browser: its bytes, kept in a folder of their own
                import base64, tempfile
                leaf = os.path.basename(str(body.get("name") or "source_list.xlsx")) or "source_list.xlsx"
                try:
                    data = base64.b64decode(str(body["file_b64"]), validate=True)
                except Exception as exc:                  # noqa: BLE001
                    return 400, {"ok": False, "error": f"file_b64: not base64 ({exc})"}
                path = os.path.join(tempfile.mkdtemp(prefix="em-source-list-"), leaf)
                with open(path, "wb") as fh:
                    fh.write(data)
                uploaded = True
            else:
                path = self._geo_inside(body.get("path"))
                if not path or not os.path.isfile(_long_path(path)):
                    # 400, not 404: the page reads a 404 as an old bridge
                    return 400, {"ok": False, "error": f"{body.get('path')}: no such file (or outside the served roots)"}
            mapping = str(body.get("mapping") or "").strip() or None
            try:
                if body.get("plan"):
                    return 200, {"ok": True, "path": path, "uploaded": uploaded,
                                 **SLI.plan(graph, path, mapping_name=mapping)}
                state = lambda n: (json.dumps(getattr(n, "data", None) or {}, sort_keys=True, default=str),
                                   str(getattr(n, "description", "") or ""), str(getattr(n, "url", "") or ""))
                before = {n.node_id: state(n) for n in graph.nodes}
                take = [t for t in (body.get("take_sheet") or []) if isinstance(t, (str, list))]
                got, delta = self._delta_of(graph, lambda: SLI.apply(
                    graph, path, mapping_name=mapping, take_sheet=take, host="emstudio"))
            except ValueError as exc:
                return 400, {"ok": False, "error": str(exc)}
            touched = {n.node_id: n for n in graph.nodes if n.node_id in before and state(n) != before[n.node_id]}
            if touched:
                from s3dgraphy import api
                projected = api.graph_to_emjson(graph)
                g = projected["graph"] if "graph" in projected else projected
                delta["nodes_changed"] = [{"id": n["id"], "data": n.get("data") or {},
                                           "description": str(n.get("description") or "")}
                                          for n in g["nodes"] if n.get("id") in touched]
            else:
                delta["nodes_changed"] = []
            return 200, {"ok": True, "path": path, **got, "delta": delta}

        def _gis_path_of(self, graph, rid, em_folder):
            """The file of a gis_layer resource on this disk: its url (or its
            entry point's) against the em.json's folder."""
            n = graph.find_node_by_id(rid)
            if n is None:
                raise ValueError(f"{rid!r} is not a node of this graph")
            d = getattr(n, "data", {}) or {}
            url = str(d.get("url") or "")
            if not url:
                for e in graph.edges:
                    if e.edge_type == "has_file" and e.edge_source == rid:
                        f = graph.find_node_by_id(e.edge_target)
                        fd = getattr(f, "data", {}) or {}
                        if fd.get("role", "") in ("entry_point", "") or str(fd.get("url", "")).lower().endswith(".shp"):
                            url = str(fd.get("url") or fd.get("path") or "")
                            if url.lower().endswith(".shp") or fd.get("role") == "entry_point":
                                break
            if not url:
                raise ValueError(f"{rid} names no file")
            full = url if os.path.isabs(os.path.expanduser(url)) else os.path.join(em_folder or "", url)
            full = self._geo_inside(os.path.normpath(os.path.expanduser(full)))
            if not full or not os.path.exists(_long_path(full)):
                raise FileNotFoundError(f"{url}: not on this disk (or outside the served roots)")
            return full, d

        def _gis_post(self, route, body):
            """MICRO-GIS-BASE · ``/gis/features {path, scene_crs, layer?,
            z_field?, feature_key?, crs?}`` → the features in the scene's CRS;
            ``/gis/surface {dem, image?, scene_crs, step?}`` → the ground as a
            grid of heights (and the image's texture coordinates);
            ``/graph/gis-ingest {doc, doc_path, path, layer?, z_field?,
            feature_key?, crs?, attach_to?, site_name?, acquisition?}`` → the
            layer as a resource, a delta (experimental · the site's door: a site
            named when the graph has none, the capture that stamps the layer);
            ``/graph/site-footprint {doc, doc_path, site_id, units}`` →
            (experimental) the site's footprint from the proxies of the units, a delta;
            ``/graph/landscape-surface {doc, dem_id, image_id?, site_id?,
            step_m?}`` → the LandscapeSurfaceNode, a delta;
            ``/graph/gis-contours {doc, doc_path, dem_id, interval, base?}`` →
            the contours written beside the DEM (a name never taken), the
            derived layer and its DTC step, a delta, and its stamp beside it."""
            import em_gis as GI
            try:
                if route == "/gis/features":
                    path = self._geo_inside(body.get("path"))
                    if not path or not os.path.exists(_long_path(path)):
                        return 404, {"ok": False, "error": "no such file (or outside the served roots)"}
                    sh = body.get("shift") if isinstance(body.get("shift"), list) else None
                    return 200, GI.features_in(path, body.get("scene_crs"), layer=body.get("layer") or None,
                                               z_field=body.get("z_field") or None,
                                               feature_key=body.get("feature_key") or None,
                                               crs=body.get("crs") or None, shift=sh,
                                               group_key=body.get("group_key") or None)
                if route == "/gis/raster-grid":
                    # MICRO-D-GIS-DOCUMENTI · a sheet laid in the scene's CRS, its nodes converted
                    path = self._geo_inside(body.get("path"))
                    if not path or not os.path.isfile(_long_path(path)):
                        return 404, {"ok": False, "error": "no such picture (or outside the served roots)"}
                    return 200, GI.raster_grid(path, body.get("scene_crs"), crs=body.get("crs") or None,
                                               n=int(body.get("n") or 16))
                if route == "/gis/surface":
                    dem = self._geo_inside(body.get("dem"))
                    img = self._geo_inside(body.get("image")) if body.get("image") else None
                    if not dem or not os.path.isfile(_long_path(dem)):
                        return 404, {"ok": False, "error": "no such DEM (or outside the served roots)"}
                    if body.get("image") and (not img or not os.path.isfile(_long_path(img))):
                        return 404, {"ok": False, "error": "no such image (or outside the served roots)"}
                    step = float(body["step"]) if body.get("step") else None
                    return 200, GI.surface_grid(dem, body.get("scene_crs"), image_path=img, step=step,
                                                dem_crs=body.get("dem_crs") or None,
                                                image_crs=body.get("image_crs") or None)
                if not isinstance(body.get("doc"), dict):
                    return 400, {"ok": False, "error": "the graph open in EMStudio is wanted ('doc')"}
                from s3dgraphy import gis as SG
                graph, em_folder = self._graph_of(body)
                if route == "/graph/extractors-space":
                    # MICRO-PT14 · the extractors placed in the world, for the Space
                    return self._extractors_space_post(body, graph)
                if route.startswith(("/graph/paleo", "/graph/boreholes")):
                    # MICRO-PT9 · the palaeosurface of an epoch, the spot heights, the
                    # interpolation, the boreholes table (s3dgraphy.paleosurface)
                    return self._paleo_post(route, body, graph, em_folder)
                if route == "/graph/gis-ingest":
                    path = self._geo_inside(body.get("path"))
                    if not path or not os.path.exists(_long_path(path)):
                        return 404, {"ok": False, "error": "no such file (or outside the served roots)"}
                    # the locator: relative to the em.json's folder (both real paths: /tmp is
                    # /private/tmp on macOS, and a relpath across the two climbed to the root)
                    em_real = os.path.realpath(em_folder) if em_folder else ""
                    url = os.path.relpath(os.path.realpath(path), em_real) if em_real else os.path.basename(path)
                    if url.startswith(".." + os.sep + ".." + os.sep + ".."):
                        url = path
                    # (experimental · the site's door) a site named here is made in the
                    # same delta when the graph has none, and the capture that produced
                    # the layer stamps it (`acquisition`): one undo step for the act
                    def _ingest():
                        attach = body.get("attach_to") or None
                        made = None
                        if not attach and str(body.get("site_name") or "").strip():
                            made = SG.site_of(graph) or SG.add_site(graph, str(body["site_name"]).strip())
                            attach = made.node_id
                        out = SG.add_gis_layer(
                            graph, path, url=url.replace(os.sep, "/"), layer=body.get("layer") or None,
                            z_field=body.get("z_field") or None, feature_key=body.get("feature_key") or None,
                            crs=body.get("crs") or None, attach_to=attach,
                            acquisition=body.get("acquisition") if isinstance(body.get("acquisition"), dict) else None)
                        if made is not None:
                            out["site_id"], out["site_name"] = made.node_id, made.name
                        return out
                    got, delta = self._gis_delta(graph, _ingest)
                    return 200, {"ok": True, "resource_id": got["resource_id"], "warnings": got["warnings"],
                                 "inspect": {k: v for k, v in got["inspect"].items() if k != "features"},
                                 **({"site_id": got["site_id"], "site_name": got["site_name"]} if got.get("site_id") else {}),
                                 "delta": delta}
                if route == "/graph/door":
                    # MICRO-E-PORTA-VERSIONI-COLORI p.1 · «Porta dentro…»: files into ONE
                    # document (a new D.nn or one there), its date ALWAYS, the epoch it
                    # represents to the models, never to the document; GIS sheets as
                    # MICRO-D; a file of a bucket (an address) cited as it is. One delta
                    from s3dgraphy.door import bring_in
                    em_real = os.path.realpath(em_folder) if em_folder else ""
                    files, gurls = [], {}
                    for f in body.get("files") or []:
                        if not isinstance(f, dict):
                            continue
                        raw_p = str(f.get("path") or "")
                        addr = str(f.get("address") or "")
                        if addr:
                            # a bucket's file (S3 / rustfs): it stays there, the graph cites its address
                            files.append({**f, "path": addr, "url": addr})
                            continue
                        if f.get("name_only") and f.get("kind") == "tileset":
                            # MICRO-F p.2 · a tileset dropped from the system in a browser: no
                            # path, its name only (the resource says so, as «aggancia» did)
                            nm = str(f.get("url") or f.get("name") or "")
                            if nm:
                                files.append({**f, "path": nm, "url": nm})
                            continue
                        pth = self._geo_inside(raw_p)
                        if not pth or not os.path.exists(_long_path(pth)):
                            return 400, {"ok": False, "error": f"{raw_p}: no such file (or outside the served roots)"}
                        # MICRO-F p.2 · a graph not saved yet: the path as the page gave it (as
                        # «aggancia» wrote it), not a bare name nobody can find again
                        u = os.path.relpath(os.path.realpath(pth), em_real) if em_real else raw_p
                        if u.startswith(".." + os.sep + ".." + os.sep + ".."):
                            u = pth
                        u = u.replace(os.sep, "/")
                        gurls[pth] = u
                        files.append({**f, "path": pth, "url": u})
                    if not files:
                        return 400, {"ok": False, "error": "no file to bring in ('files')"}
                    gis_b = {"urls": gurls}
                    if isinstance(body.get("crs"), (str, dict)):
                        gis_b["crs"] = body["crs"]
                    if isinstance(body.get("shift"), (list, dict)):
                        gis_b["shift"] = body["shift"]
                    acq_b = body.get("acquisition") if isinstance(body.get("acquisition"), dict) else None

                    def _door():
                        out = bring_in(
                            graph, files, document_id=body.get("document_id") or None, title=str(body.get("title") or ""),
                            name=str(body.get("name") or "") or None,
                            date=body.get("date") if body.get("date") not in ("", None) else None,
                            epoch_id=body.get("epoch") or None, license=body.get("license") or None,
                            author_id=body.get("author_id") or None, gis=gis_b)
                        # MICRO-COR11 · what the lab's door did for a GIS layer, now at this
                        # door, in the SAME delta (one undo step): the survey that produced
                        # the sheets stamps their layer (a DTC acquisition, dtc_had_output to
                        # the document's gis_layer resource — the sheets are its files, and
                        # the connections want a ResourceNode), and — «Funzioni sperimentali»,
                        # the site — the layer hangs from the site (has_linked_resource), the
                        # site made with the name given when the graph has none
                        g_out = out.get("gis") or {}
                        layer_ids = [str(g_out["set_id"])] if g_out.get("set_id") and g_out.get("sheets") else []
                        if layer_ids and acq_b and str(acq_b.get("name") or "").strip():
                            from s3dgraphy.dtc.ingest import bucket_acquisition
                            a = bucket_acquisition(graph, layer_ids, name=str(acq_b["name"]).strip(),
                                                   dtc_kind=acq_b.get("dtc_kind") or "topographic")
                            out["acquisition_id"] = a.get("acquisition_id")
                            out.setdefault("warnings", []).extend(a.get("warnings") or [])
                        attach = body.get("attach_to") or None
                        if layer_ids and not attach and str(body.get("site_name") or "").strip():
                            from s3dgraphy import gis as SGs
                            made = SGs.site_of(graph) or SGs.add_site(graph, str(body["site_name"]).strip())
                            attach = made.node_id
                            out["site_id"], out["site_name"] = made.node_id, made.name
                        if layer_ids and attach:
                            for rid in layer_ids:
                                eid = f"{attach}__has_linked_resource__{rid}"
                                if graph.find_edge_by_id(eid) is None:
                                    graph.add_edge(eid, attach, rid, "has_linked_resource")
                        return out
                    got, delta = self._gis_delta(graph, _door)
                    for sh in ((got.get("gis") or {}).get("sheets") or []):
                        cv = sh.get("convert")
                        sh["said"] = f"convertito da {cv['from']} a {cv['to']}" if cv else ""
                    return 200, {"ok": True, **got, "delta": delta}
                if route == "/graph/door-dosco":
                    # MICRO-COR06 · a DosCo folder through «Porta dentro…» (the
                    # «Resources» window absorbed): {plan: true} reads the folder —
                    # its files with an EM id not yet documents, one row each
                    # (s3Dgraphy door.dosco_plan) and what the scan leaves out —;
                    # {rows} brings them in, each file a document D.nn adopting the
                    # file's stable id, its date ALWAYS, licence, role (door.bring_in_dosco).
                    # One delta, one undo step
                    try:
                        from s3dgraphy.door import bring_in_dosco, dosco_plan
                    except ImportError as exc:
                        return 501, {"ok": False, "error": f"this s3dgraphy reads no DosCo folder at the door: {exc}"}
                    folder = self._geo_inside(body.get("folder"))
                    if not folder or not os.path.isdir(_long_path(folder)):
                        return 400, {"ok": False, "error": f"{body.get('folder')}: no such folder (or outside the served roots)"}
                    if body.get("plan"):
                        shelf = api.shelf_resources(body.get("doc"), folder)
                        return 200, {"ok": True, "folder": folder, "rows": dosco_plan(shelf, graph),
                                     **_scan_notes(api, folder)}
                    em_real = os.path.realpath(em_folder) if em_folder else ""
                    rows = []
                    for r in body.get("rows") or []:
                        if not isinstance(r, dict):
                            continue
                        pth = self._geo_inside(os.path.join(folder, str(r.get("rel_path") or "")))
                        if not pth or not os.path.exists(_long_path(pth)):
                            return 400, {"ok": False, "error": f"{r.get('rel_path')}: no such file in {folder}"}
                        u = os.path.relpath(os.path.realpath(pth), em_real) if em_real else pth
                        if u.startswith(".." + os.sep + ".." + os.sep + ".."):
                            u = pth
                        rows.append({"path": pth, "url": u.replace(os.sep, "/"), "name": r.get("filename") or None,
                                     **{k: r[k] for k in ("key_id", "resource_id", "date", "license", "role", "kind") if r.get(k)}})
                    if not rows:
                        return 400, {"ok": False, "error": "no file to bring in ('rows')"}
                    got, delta = self._gis_delta(graph, lambda: bring_in_dosco(
                        graph, rows, epoch_id=body.get("epoch") or None, author_id=body.get("author_id") or None))
                    return 200, {"ok": True, **got, "delta": delta}
                if route == "/graph/source-list":
                    # MICRO-PT99 · the list of the sources (source_list.xlsx) as a way
                    # in: {plan: true} reads it against the graph open — new, same,
                    # different field by field, the rows skipped, the columns that do
                    # not enter, the DosCo beside it (s3Dgraphy importer.source_list);
                    # without plan it is imported: new documents, gaps filled, the
                    # graph kept on a conflict unless take_sheet names the entry, the
                    # act a DTC naming the file. One delta, one undo step
                    return self._source_list_post(body, graph)
                if route == "/graph/gis-document":
                    # MICRO-D-GIS-DOCUMENTI · the files as the SHEETS of one document (a new
                    # D.nn or an existing one), its set, its RMDoc, the licence on the
                    # document; the date a date, never an epoch. One delta, one undo step
                    paths, urls = [], {}
                    em_real = os.path.realpath(em_folder) if em_folder else ""
                    for raw_p in body.get("paths") or []:
                        pth = self._geo_inside(raw_p)
                        if not pth or not os.path.exists(_long_path(pth)):
                            return 404, {"ok": False, "error": f"{raw_p}: no such file (or outside the served roots)"}
                        u = os.path.relpath(os.path.realpath(pth), em_real) if em_real else os.path.basename(pth)
                        if u.startswith(".." + os.sep + ".." + os.sep + ".."):
                            u = pth
                        paths.append(pth)
                        urls[pth] = u.replace(os.sep, "/")
                    if not paths:
                        return 400, {"ok": False, "error": "no file to bring in ('paths')"}
                    crs_b = body.get("crs") if isinstance(body.get("crs"), (str, dict)) else None
                    sh_b = body.get("shift") if isinstance(body.get("shift"), (list, dict)) else None
                    if isinstance(crs_b, dict) or isinstance(sh_b, dict):
                        # keyed by the page's path: re-keyed by the real path
                        keymap = {str(r): self._geo_inside(r) for r in body.get("paths") or []}
                        if isinstance(crs_b, dict):
                            crs_b = {keymap.get(k, k): v for k, v in crs_b.items()}
                        if isinstance(sh_b, dict):
                            sh_b = {keymap.get(k, k): v for k, v in sh_b.items()}
                    got, delta = self._gis_delta(graph, lambda: SG.add_gis_document(
                        graph, paths, document_id=body.get("document_id") or None,
                        name=body.get("name") or None, description=str(body.get("description") or ""),
                        date=body.get("date") if body.get("date") not in ("", None) else None,
                        license=body.get("license") or None, crs=crs_b, shift=sh_b, urls=urls,
                        author_id=body.get("author_id") or None))
                    for sh in got["sheets"]:
                        cv = sh.get("convert")
                        sh["said"] = f"convertito da {cv['from']} a {cv['to']}" if cv else ""
                    return 200, {"ok": True, **got, "delta": delta}
                if route == "/graph/publishable":
                    # MICRO-D-GIS-DOCUMENTI · what may not go out: «uso di studio, non
                    # pubblicabile», own or inherited (the resolver of provenance)
                    from s3dgraphy.rights import study_only_nodes
                    held = study_only_nodes(graph)
                    return 200, {"ok": True, "withheld": [{"id": k, "name": str(getattr(graph.find_node_by_id(k), "name", "") or k),
                                                           **v} for k, v in held.items()]}
                if route == "/graph/site-footprint":
                    # (experimental) the site's footprint: the convex hull in plan of the
                    # proxies of the units named (s3Dgraphy's footprint_from_glbs), its
                    # chain to their geometry properties (set_footprint)
                    site_id = str(body.get("site_id") or "")
                    if graph.find_node_by_id(site_id) is None:
                        return 404, {"ok": False, "error": "no such site in this graph"}
                    if not em_folder:
                        return 422, {"ok": False, "error": "the em.json has no folder on this disk: save it first"}
                    names = [str(u) for u in (body.get("units") or [])]
                    got, delta = self._gis_delta(graph, lambda: GI.site_footprint(
                        graph, site_id, names, em_folder, inside=self._geo_inside))
                    return 200, {"ok": True, **got, "delta": delta}
                if route == "/graph/pattern-representation":
                    # MICRO-PT7 · the DECLARED representation of a pattern (a point clicked
                    # in the Space, a polygon of a GIS layer, a sketch): s3Dgraphy's
                    # pattern_representation writes the quale footprint on the pattern with
                    # its source; {remove: true} takes it away. One delta, one undo step.
                    try:
                        from s3dgraphy import pattern_representation as PRp
                    except ImportError as exc:
                        return 501, {"ok": False, "error": f"this s3dgraphy has no pattern_representation (MICRO-PT7): {exc}"}
                    fu_id = str(body.get("fu_id") or "")
                    if graph.find_node_by_id(fu_id) is None:
                        return 404, {"ok": False, "error": "no such pattern in this graph"}
                    try:
                        if body.get("remove"):
                            got, delta = self._gis_delta(graph, lambda: {"removed": PRp.remove_declared(graph, fu_id)})
                        elif body.get("derived"):
                            # MICRO-PT8 · «Make the derived representation declared»: the hull the
                            # Space derived (wkt), else s3Dgraphy's automatic point; one step
                            if not hasattr(PRp, "declare_derived"):
                                return 501, {"ok": False, "error": "this s3dgraphy cannot declare a derived representation (MICRO-PT8)"}
                            got, delta = self._gis_delta(graph, lambda: PRp.declare_derived(
                                graph, fu_id, str(body.get("wkt") or ""), source=body.get("source") or None,
                                author=body.get("author") or None))
                        else:
                            got, delta = self._gis_delta(graph, lambda: PRp.write_declared(
                                graph, fu_id, str(body.get("wkt") or ""), method=str(body.get("method") or "other"),
                                source=body.get("source") or None, feature=body.get("feature"),
                                feature_key=body.get("feature_key") or None, author=body.get("author") or None))
                    except (PRp.RepresentationRefused, KeyError, ValueError) as exc:
                        return 422, {"ok": False, "error": str(exc)}
                    return 200, {"ok": True, **(got or {}), "delta": delta}
                if route == "/graph/pattern-clip":
                    # MICRO-PT10 · «Clip with…»: from two DECLARED areals (the city, the
                    # walls) the inside (∩) and the outside (−) as new patterns, each
                    # citing the sources of both (s3Dgraphy clip_areals; shapely, the
                    # geo extra); {dry: true} answers the areals without writing. One delta.
                    try:
                        from s3dgraphy import pattern_representation as PRp
                        PRp.clip_areals  # noqa: B018 — MICRO-PT10 or later
                    except (ImportError, AttributeError) as exc:
                        return 501, {"ok": False, "error": f"this s3dgraphy cannot clip areals (MICRO-PT10): {exc}"}
                    a_id, b_id = str(body.get("a") or ""), str(body.get("b") or "")
                    kw = dict(inside_name=body.get("inside_name") or None, outside_name=body.get("outside_name") or None,
                              parent=body.get("parent", "a"), scale=body.get("scale") or None, author=body.get("author") or None)
                    # MICRO-PT13 · the first epoch of the two new patterns (the dialog proposes the walls')
                    if body.get("epoch"):
                        import inspect as _insp
                        if "epoch" in _insp.signature(PRp.clip_areals).parameters:
                            kw["epoch"] = str(body["epoch"])
                    try:
                        if body.get("dry"):
                            got, delta = PRp.clip_areals(graph, a_id, b_id, write=False, **kw), None
                        else:
                            got, delta = self._gis_delta(graph, lambda: PRp.clip_areals(graph, a_id, b_id, write=True, **kw))
                    except (PRp.RepresentationRefused, KeyError, ValueError) as exc:
                        return 422, {"ok": False, "error": str(exc)}
                    except Exception as exc:  # noqa: BLE001 — shapely missing (MissingDependency) and its kin
                        return 501, {"ok": False, "error": str(exc)}
                    return 200, {"ok": True, **got, "delta": delta}
                if route == "/graph/pattern-from-geometry":
                    # MICRO-PT8 · a NEW pattern whose declared representation is a geometry
                    # (a feature of a layer, a sketch, a point), the scale proposed from the
                    # size (s3Dgraphy pattern_representation.pattern_from_geometry); one delta
                    try:
                        from s3dgraphy import pattern_representation as PRp
                        PRp.pattern_from_geometry  # noqa: B018 — MICRO-PT8 or later
                    except (ImportError, AttributeError) as exc:
                        return 501, {"ok": False, "error": f"this s3dgraphy cannot make a pattern from a geometry (MICRO-PT8): {exc}"}
                    try:
                        got, delta = self._gis_delta(graph, lambda: PRp.pattern_from_geometry(
                            graph, str(body.get("wkt") or ""), name=str(body.get("name") or ""),
                            scale=body.get("scale") or None, role=str(body.get("role") or "exemplar"),
                            parent=body.get("parent") or None, epoch=body.get("epoch") or None,
                            method=str(body.get("method") or "gis_layer"), source=body.get("source") or None,
                            feature=body.get("feature"), feature_key=body.get("feature_key") or None,
                            author=body.get("author") or None))
                    except (PRp.RepresentationRefused, KeyError, ValueError) as exc:
                        return 422, {"ok": False, "error": str(exc)}
                    return 200, {"ok": True, **got, "delta": delta}
                if route == "/graph/patterns-from-layer":
                    # MICRO-PT8 · «Create a pattern for every feature…»: the layer's file read
                    # here, its features carried into the scene's CRS (em_gis.transformer:
                    # one grid = untouched, else pyproj), one pattern each; {dry: true}
                    # answers the fields, the count and the scales the sizes propose
                    try:
                        from s3dgraphy import pattern_representation as PRp
                        PRp.patterns_from_features  # noqa: B018
                        from s3dgraphy.gis import read_features
                    except (ImportError, AttributeError) as exc:
                        return 501, {"ok": False, "error": f"this s3dgraphy cannot make patterns from a layer (MICRO-PT8): {exc}"}
                    lid = str(body.get("layer_id") or "")
                    path, ld = self._gis_path_of(graph, lid, em_folder)
                    got0 = read_features(path, layer=ld.get("layer") or None, z_field=ld.get("z_field") or None)
                    src_crs = body.get("crs") or ld.get("crs") or got0.get("crs")
                    scene_crs = body.get("scene_crs") or src_crs
                    fn, how = GI.transformer(src_crs, scene_crs)

                    def carried(c):
                        if c and isinstance(c[0], (int, float)):
                            X, Y = fn([c[0]], [c[1]])
                            return [X[0], Y[0]] + list(c[2:3])
                        if c and c and isinstance(c[0], list) and c[0] and isinstance(c[0][0], (int, float)):
                            X, Y = fn([p[0] for p in c], [p[1] for p in c])
                            return [[x, y] for x, y in zip(X, Y)]
                        return [carried(p) for p in c]
                    feats = [{**f, "coords": carried(f.get("coords") or [])} for f in got0.get("features") or []]
                    fields = sorted({k for f in feats for k in (f.get("attributes") or {})})
                    layer_name = str(body.get("layer_name") or "") or str(graph.find_node_by_id(lid).name or lid)
                    if body.get("dry"):
                        sizes = []
                        for f in feats[:2000]:
                            w = PRp._feature_wkt(f, scene_crs)
                            sizes.append(PRp.scale_from_size(PRp.extent_m(w)) if w else None)
                        counts = {}
                        for sc in sizes:
                            counts[sc or "none"] = counts.get(sc or "none", 0) + 1
                        return 200, {"ok": True, "fields": fields, "count": len(feats), "scales": counts,
                                     "feature_key": ld.get("feature_key"), "crs": src_crs, "how": how,
                                     "geometry_type": got0.get("geometry_type"), "layer_name": layer_name}
                    try:
                        got, delta = self._gis_delta(graph, lambda: PRp.patterns_from_features(
                            graph, feats, crs=scene_crs, layer_name=layer_name,
                            name_field=body.get("name_field") or None, scale=body.get("scale") or None,
                            parent=body.get("parent") or None, source=lid,
                            feature_key=ld.get("feature_key") or None, epoch=body.get("epoch") or None,
                            author=body.get("author") or None))
                    except (PRp.RepresentationRefused, KeyError, ValueError) as exc:
                        return 422, {"ok": False, "error": str(exc)}
                    return 200, {"ok": True, "made": [{k: m[k] for k in ("fu_id", "name", "scale", "scale_proposed", "extent_m")}
                                                      for m in got["made"]],
                                 "skipped": got["skipped"], "how": how, "delta": delta}
                if route == "/graph/landscape-surface":
                    step = float(body["step_m"]) if body.get("step_m") else None
                    got, delta = self._gis_delta(graph, lambda: SG.add_landscape_surface(
                        graph, str(body.get("dem_id") or ""), image_id=body.get("image_id") or None,
                        site_id=body.get("site_id") or None, step_m=step))
                    return 200, {"ok": True, **got, "delta": delta}
                if route == "/graph/gis-contours":
                    dem_id = str(body.get("dem_id") or "")
                    interval = float(body.get("interval") or 0)
                    if not interval > 0:
                        return 400, {"ok": False, "error": "the interval must be a positive number of metres"}
                    dem_path, dd = self._gis_path_of(graph, dem_id, em_folder)
                    rows, aff, nodata, crs = GI.dem_rows(dem_path)
                    out_path = GI.contours_beside(dem_path, interval)
                    url = (os.path.relpath(os.path.realpath(out_path), os.path.realpath(em_folder)).replace(os.sep, "/")
                           if em_folder else os.path.basename(out_path))
                    sw = [{"name": "EMStudio em-bridge", "version": str(BRIDGE_LEVEL)},
                          {"name": "s3dgraphy", "version": str(getattr(__import__("s3dgraphy"), "__version__", ""))}]
                    got, delta = self._gis_delta(graph, lambda: SG.add_contours(
                        graph, dem_id, rows, aff, interval=interval, out_path=out_path, url=url,
                        crs=dd.get("crs") or crs, nodata=nodata, base=float(body.get("base") or 0),
                        author=str(body.get("author") or "") or None, software=sw))
                    stamp_path = None
                    try:
                        from s3dgraphy import api as _api
                        stamp = _api.emit_stamp(graph, got["resource_id"])
                        clean = {k: v for k, v in stamp.items() if not str(k).startswith("_")}
                        stamp_path = out_path + ".stamp.json"
                        with open(stamp_path, "w", encoding="utf-8") as fh:
                            json.dump(clean, fh, ensure_ascii=False, indent=2)
                    except Exception as exc:  # noqa: BLE001 — the layer stays, the stamp is said missing
                        got["warnings"].append(f"no stamp written: {exc}")
                    return 200, {"ok": True, "resource_id": got["resource_id"], "process_id": got["process_id"],
                                 "lines": got["lines"], "levels": got["levels"], "path": out_path,
                                 "stamp": stamp_path, "warnings": got["warnings"], "delta": delta}
                return 404, {"ok": False, "error": "unknown gis route"}
            except FileNotFoundError as exc:
                return 404, {"ok": False, "error": str(exc)}
            except ImportError as exc:
                return 501, {"ok": False, "error": f"a dependency is missing in this bridge ({exc})"}
            except ValueError as exc:
                return 422, {"ok": False, "error": str(exc)}

        def _extractors_space_post(self, body, graph):
            """MICRO-PT14 (E.D., 8 Dec 2026: «dentro lo Spazio, dentro l'Outliner,
            devo poter accendere e spegnere gli estrattori, filtrandoli») ·
            ``/graph/extractors-space {doc, scene_crs}`` → the extractors with a
            place (s3dgraphy.extractors_space.placed_extractors, nothing written):
            a region in the WORLD carried into the scene's CRS (``scene``: its
            vertices [X, Y, Z] there, Z the height), a region on a MODEL left in
            the model's frame (the scene's: the client draws it as the marks of
            «Estrattori 3D»); with the documents, campaigns and kinds for the
            Outliner's tree and the filters, and the visual rule."""
            try:
                from s3dgraphy import extractors_space as XS
            except ImportError as exc:
                return 501, {"ok": False, "error": f"this s3dgraphy has no extractors_space (MICRO-PT14): {exc}"}
            import em_gis as GI
            scene_crs = body.get("scene_crs") or None
            out = XS.placed_extractors(graph)
            by_crs = {}
            for it in out["items"]:
                if it["frame"] == "world":
                    by_crs.setdefault(it["crs"], []).append(it)
            unplaced = 0
            for crs, its in by_crs.items():
                if not scene_crs:
                    for it in its:
                        it["scene"] = None
                    unplaced += len(its)
                    continue
                try:
                    fn, how = GI.transformer(crs, scene_crs)
                except Exception as exc:  # a CRS pyproj does not know
                    for it in its:
                        it["scene"] = None
                        it["scene_error"] = str(exc)
                    unplaced += len(its)
                    continue
                xs = [v[0] for it in its for v in it["vertices"]]
                ys = [v[1] for it in its for v in it["vertices"]]
                X, Y = fn(xs, ys)
                k = 0
                for it in its:
                    n = len(it["vertices"])
                    it["scene"] = [[X[k + i], Y[k + i], it["vertices"][i][2]] for i in range(n)]
                    it["how"] = how
                    k += n
            rules = {}
            try:
                import json as _j
                import s3dgraphy as _s
                cfg = os.path.join(os.path.dirname(_s.__file__), "JSON_config")
                with open(os.path.join(cfg, "em_visual_rules.json"), encoding="utf-8") as fh:
                    rules = (_j.load(fh).get("render_modes") or {}).get("extractors_in_space") or {}
                with open(os.path.join(cfg, "em_color_ramps.json"), encoding="utf-8") as fh:
                    ramps = _j.load(fh).get("ramps") or {}
                fam, _, name = str(rules.get("kind_palette") or "").partition(".")
                rules = {**rules, "palette": ((ramps.get(fam) or {}).get(name) or {}).get("colors") or []}
            except Exception:
                pass
            return 200, {"ok": True, **out, "scene_crs": scene_crs, "unplaced": unplaced, "rules": rules}

        #: MICRO-PT17 · what a route that computes says when the plugin is missing
        _QUOTE_MISSING = {
            "en": "the palaeosurfaces are computed by the plugin of the profile «quote»: install the profile "
                  "with its code (Settings ▸ Extensions); s3Dgraphy reads them, it does not compute them",
            "it": "le paleosuperfici le calcola il plugin del profilo «quote»: installa il profilo con il suo "
                  "codice (Impostazioni ▸ Estensioni); s3Dgraphy le legge, non le calcola"}

        @staticmethod
        def _quote_plugin():
            """MICRO-PT17 · the library of the plugin of the profile «quote» (``quote.paleo``,
            ``quote.boreholes``; its numbers are ``quote_core``), or (None, None). Where: already
            importable; the code of the INSTALLED package active for emstudio
            (``s3dgraphy.extensions.active_code``); the development folder of the plugins
            (``dev_code``, «Funzioni sperimentali»); ``EM_PROFILES_SRC``; the em-profiles beside
            this checkout. The same library the em plugin runtime loads (``quote:plugin``)."""
            import importlib
            try:
                return importlib.import_module("quote.paleo"), importlib.import_module("quote.boreholes")
            except ImportError:
                pass
            folders = []
            try:
                from s3dgraphy.extensions import active_code
                folders += [e.get("folder") for e in active_code("emstudio") if str(e.get("id")) == "quote"]
            except Exception:  # noqa: BLE001 — an s3dgraphy before W21: no register
                pass
            try:
                from s3dgraphy.extensions.dev import dev_code
                folders += [e.get("folder") for e in dev_code("emstudio") if str(e.get("id")) == "quote"]
            except Exception:  # noqa: BLE001
                pass
            if os.environ.get("EM_PROFILES_SRC"):
                folders.append(os.path.join(os.environ["EM_PROFILES_SRC"], "profiles", "quote", "code"))
            folders.append(os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
                                        "em-profiles", "profiles", "quote", "code"))
            for f in folders:
                if f and os.path.isfile(os.path.join(str(f), "quote", "paleo.py")):
                    if str(f) not in sys.path:
                        sys.path.insert(0, str(f))
                    try:
                        return importlib.import_module("quote.paleo"), importlib.import_module("quote.boreholes")
                    except ImportError:
                        continue
            return None, None

        def _paleo_post(self, route, body, graph, em_folder):
            """MICRO-PT9 (E.D., 7 Dec 2026) · the palaeosurface and the gradient of evidence.

            ``/graph/paleosurface {doc, doc_path, epoch, scene_crs}`` → the
            palaeosurface of the epoch (DERIVED, nothing written): its portions
            by family, the spot heights of its units, the surfaces of its USV/s
            produced by a combiner (the grid, the cited and the excluded points),
            the boreholes as cores (a render mode: every tract, from the table),
            the categories with their PQ codes, the render modes of the visual
            rules. Positions are carried into the scene's CRS (em_gis.transformer).
            ``/graph/paleo-interpolate {doc, extractors | category, admitted,
            method, params, epoch, name, polygons_layer?, dry?}`` → a combiner +
            its USV/s, one delta (dry: the cross-validation and the checks only).
            ``/graph/paleo-surface-import {doc, doc_path, path, category, epoch,
            tool, params, admitted}`` → a surface computed elsewhere, declared.
            ``/graph/boreholes-table {path}`` → the fields, the guessed categories,
            the count; ``/graph/boreholes-import {doc, path, mapping, crs}`` → the
            documents, extractors and USD, one delta.

            MICRO-PT12 (E.D., 8 Dec 2026): the provisional keys of PT9 are
            MIGRATED (``PS.migrate_provisional``: in memory for an answer, inside
            the delta of a write) — and since MICRO-PT18 the facts PT9–PT17 kept
            in ``data`` (spot_height, refers_to, collar_elevation, interpolation,
            burial_map) become properties the same way (``readings.migrate``); the table's CRS is PROPOSED from its .prj when
            coherent with the coordinates (``prj``), the import refuses none;
            the acronyms are labelled and their epochs proposed; the import
            writes the stratigraphy inside the cores (``stratigraphy``). The
            chain that leaves EMStudio, one delta each: ``/graph/paleo-dem-export
            {doc, doc_path, unit}`` (GeoTIFF beside the em.json, the combiner's
            output resource), ``/graph/paleo-contours {…, unit, interval}``,
            ``/graph/paleo-mesh {…, unit, url}`` (the USV/s's proxy). The
            answer of ``/graph/paleosurface`` carries ``anchors``: the points
            of the gradient of evidence of every USV/s born from USD through a
            combiner, for the vertex colours of its PROXY."""
            try:
                from s3dgraphy import paleosurface as PS
            except ImportError as exc:
                return 501, {"ok": False, "error": f"this s3dgraphy has no paleosurface (MICRO-PT9): {exc}"}
            # MICRO-PT17 · the GRAMMAR is s3Dgraphy's (PS: read, write, query, validate);
            # the COMPUTATION is the plugin of the profile «quote» (Q: interpolation, DEM,
            # contours, mesh, carta degli interri, calibration; QB: the Metro C tables).
            # Without it the palaeosurface still READS (no grid drawn: it is computed);
            # every route that computes answers 501 with its reason, in both languages.
            Q, QB = self._quote_plugin()
            if Q is None and route != "/graph/paleosurface":
                return 501, {"ok": False, "needs": "quote", "error": self._QUOTE_MISSING["en"],
                             "messages": dict(self._QUOTE_MISSING)}
            import em_gis as GI
            scene_crs = body.get("scene_crs") or None
            _mig12 = getattr(PS, "migrate_provisional", None) or (lambda g: None)
            try:   # MICRO-PT18 · the facts in data become properties (s3dgraphy.readings.migrate)
                from s3dgraphy import readings as _RD
                _mig18 = _RD.migrate
            except ImportError:
                _mig18 = lambda g: None  # noqa: E731

            def migrate(g):
                """PT9's provisional keys (PT12), then the keys that left data with PT18"""
                _mig12(g)
                _mig18(g)
            if route == "/graph/paleosurface":
                migrate(graph)

            def write(fn):
                """one delta: the migration of PT9's keys (if any) and the write"""
                return self._gis_delta(graph, lambda: (migrate(graph), fn())[1])

            def carry(crs):
                """(x, y) → the scene's CRS, from ``crs`` (identity when one is missing)"""
                if not scene_crs or not crs:
                    return (lambda xs, ys: (list(xs), list(ys))), "same"
                return GI.transformer(crs, scene_crs)

            def spots_by_category():
                cats = {}
                for s in PS.spot_heights(graph):
                    c = cats.setdefault(str(s.get("category") or "—"), {"key": str(s.get("category") or "—"), "n": 0, "codes": {}, "extractors": []})
                    c["n"] += 1
                    code = s.get("code") or "—"
                    c["codes"][code] = c["codes"].get(code, 0) + 1
                    c["extractors"].append(s["extractor"])
                return cats

            if route == "/graph/paleosurface":
                epoch = str(body.get("epoch") or "")
                if graph.find_node_by_id(epoch) is None:
                    return 404, {"ok": False, "error": f"no epoch {epoch!r} in this graph"}
                ans = PS.epoch_paleosurface(graph, epoch)
                fam = {p["unit"]: p["family"] for p in ans["portions"]}
                all_spots = PS.spot_heights(graph)
                in_view = {p["unit"] for p in ans["portions"]}
                surfaces, cited_any, excluded_of = [], set(), {}
                # MICRO-PT13 · the cartes degli interri, by their TOP surface's combiner
                burial_by_top = {}
                for b in (PS.burial_maps(graph) if hasattr(PS, "burial_maps") else []):
                    if b:
                        burial_by_top.setdefault(b.get("top"), []).append(b)
                for p in ans["portions"]:
                    if p.get("role") != "surface":
                        continue
                    it = PS.interpolation_of(graph, p["interpolation"]["combiner"])
                    grid = Q.surface_of(graph, p["unit"], base_dir=em_folder) if Q is not None else None
                    if not grid:
                        continue
                    fn, how = carry(it.get("crs"))
                    nx, ny, c = int(grid["nx"]), int(grid["ny"]), float(grid["cell"])
                    # the grid's nodes carried into the scene's CRS (a reprojection bends the grid: every node)
                    xs = [grid["origin"][0] + i * c for j in range(ny) for i in range(nx)]
                    ys = [grid["origin"][1] + j * c for j in range(ny) for i in range(nx)]
                    X, Y = fn(xs, ys) if how == "reprojected" else (None, None)
                    cited = list(it.get("cited") or [])
                    cited_any.update(cited)
                    for x in (it.get("filter") or {}).get("excluded_extractors") or []:
                        excluded_of.setdefault(x, []).append(p["unit"])
                    surfaces.append({"unit": p["unit"], "name": p["name"], "combiner": it["combiner"],
                                     "combiner_name": it.get("name"), "method": it.get("method"), "tool": it.get("tool"),
                                     "params": it.get("params"), "filter": it.get("filter"), "category": it.get("category"),
                                     "cross_validation": it.get("cross_validation"), "checks": it.get("checks"),
                                     "unstable": it.get("unstable"), "overshoot_m": it.get("overshoot_m"),
                                     "result": it.get("result"), "cited": cited,
                                     "phi_per_m": it.get("phi_per_m"), "external": bool(it.get("external")),
                                     "dem": PS.dem_of(graph, p["unit"]) if hasattr(PS, "dem_of") else None,
                                     # MICRO-PT13 · the DTC card (method, tool, version, parameters
                                     # with their origin, validation) and the cartes degli interri
                                     "card": PS.dtc_card(graph, it["combiner"]) if hasattr(PS, "dtc_card") else None,
                                     "burial": [self._burial_view(PS, Q, graph, b, em_folder)
                                                for b in burial_by_top.get(it["combiner"], [])],
                                     "grid": {"origin": grid["origin"], "cell": c, "nx": nx, "ny": ny, "z": grid["z"],
                                              "x": X, "y": Y, "step": grid.get("step")}, "how": how})
                pts = []
                for s in all_spots:
                    mine = [u for u in s["units"] if u in in_view]
                    if not mine and s["extractor"] not in cited_any:
                        continue
                    fn, how = carry(s.get("crs"))
                    X, Y = fn([s["position"][0]], [s["position"][1]])
                    pts.append({**s, "x": X[0], "y": Y[0], "family": fam.get(mine[0]) if mine else "documentary",
                                "cited": s["extractor"] in cited_any, "excluded_from": excluded_of.get(s["extractor"], [])})
                # the cores: every borehole document with its tracts (a render mode, from the table)
                # MICRO-PT21 · each tract at ITS place: the ends s3dgraphy reads on the axis of the
                # sounding (spot_heights → readings.reading_position: top / bottom [E, N, Z], an
                # inclined sounding's tracts are not under its head), the head where the record
                # reads it (readings.head_of) — nothing computed here, only carried to the scene's CRS
                try:
                    from s3dgraphy.readings import head_of as _head_of
                except ImportError:
                    _head_of = None
                cores = {}
                for s in all_spots:
                    if not s.get("document"):
                        continue
                    fn, how = carry(s.get("crs"))
                    X, Y = fn([s["position"][0]], [s["position"][1]])
                    k = cores.get(s["document"])
                    if k is None:
                        hd = None
                        try:
                            h = _head_of(graph, s["document"]) if _head_of else None
                            if h and h.get("position") and h["position"][0] is not None:
                                hx, hy = carry(h.get("crs") or s.get("crs"))[0]([h["position"][0]], [h["position"][1]])
                                hd = [hx[0], hy[0]]
                        except Exception:  # noqa: BLE001 — a record without a head: the core as before
                            hd = None
                        k = cores[s["document"]] = {"document": s["document"], "name": s.get("document_name"),
                                                    "x": X[0], "y": Y[0], "head": hd, "collar": s.get("collar"), "tracts": []}
                    top = s.get("z_max") if s.get("z_max") is not None else s.get("z_min")
                    bot = s.get("z_min") if s.get("z_min") is not None else top

                    def _xy(e):
                        if not e or e[0] is None or e[1] is None:
                            return None
                        ex, ey = fn([e[0]], [e[1]])
                        return [ex[0], ey[0]]
                    k["tracts"].append({"extractor": s["extractor"], "category": s.get("category"), "top": top, "bottom": bot,
                                        "at_top": _xy(s.get("top")), "at_bottom": _xy(s.get("bottom")),
                                        "units": s["units"], "in_view": any(u in in_view for u in s["units"]),
                                        "code_top": s.get("type_max"), "code_bottom": s.get("type_min"),
                                        "relation": s.get("relation"), "group": s.get("group")})
                # MICRO-PT12 · the anchors of the gradient for the PROXIES: every USV/s born
                # from USD through a combiner (the wall that goes on from the geophysics too)
                anchors = []
                for n in graph.nodes:
                    if getattr(n, "node_type", "") not in ("USVs", "USVn", "serUSVs", "serUSVn", "VSF", "SF"):
                        continue
                    a = PS.evidence_anchor(graph, n.node_id)
                    if not a or not a.get("points"):
                        continue
                    fn, how = carry(a.get("crs"))
                    X, Y = fn([p[0] for p in a["points"]], [p[1] for p in a["points"]])
                    anchors.append({"unit": n.node_id, "combiner": a["combiner"], "cited": a["cited"],
                                    "points": [[x, y, p[2]] for x, y, p in zip(X, Y, a["points"])]})
                from s3dgraphy.nodes.base_node import load_json_mapping
                rules = load_json_mapping("em_visual_rules.json")
                try:
                    ramps = load_json_mapping("em_color_ramps.json")
                except Exception:  # noqa: BLE001 — an older s3dgraphy: no ramp file
                    ramps = {}
                rr = ((((ramps.get("ramps") or ramps).get("sequential") or {}).get("burial")) if isinstance(ramps, dict) else None)
                burial_ramp = rr.get("colors") if isinstance(rr, dict) else rr
                anomalies = PS.core_anomalies(graph) if hasattr(PS, "core_anomalies") else []
                camps = PS.campaigns(graph) if hasattr(PS, "campaigns") else []
                return 200, {"ok": True, "epoch": epoch, "name": ans["name"], "horizon": ans["horizon"],
                             "portions": ans["portions"], "covered": ans["covered"], "undated": len(ans["undated"]),
                             "points": pts, "surfaces": surfaces, "cores": list(cores.values()), "anchors": anchors,
                             "categories": list(spots_by_category().values()), "scene_crs": scene_crs,
                             "render_modes": rules.get("render_modes") or {}, "rules_version": rules.get("version"),
                             "spot_types": PS.SPOT_TYPES, "spot_types_version": PS.SPOT_TYPES_VERSION,
                             "burial_ramp": burial_ramp, "anomalies": anomalies, "campaigns": camps,
                             # MICRO-PT17 · the surfaces are computed by the plugin «quote»
                             "plugin": {"quote": Q is not None,
                                        "version": getattr(sys.modules.get("quote"), "__version__", None)},
                             "issues": PS.check(graph) if hasattr(PS, "check") else []}
            if route == "/graph/paleo-interpolate":
                ids = [str(x) for x in body.get("extractors") or []]
                if not ids and body.get("category"):
                    ids = spots_by_category().get(str(body["category"]), {}).get("extractors", [])
                if not ids:
                    return 422, {"ok": False, "error": "no spot height to interpolate (a category, or extractors)"}
                polys, psrc = None, None
                if body.get("polygons_layer"):
                    lid = str(body["polygons_layer"])
                    from s3dgraphy.gis import read_features
                    path, ld = self._gis_path_of(graph, lid, em_folder)
                    got0 = read_features(path, layer=ld.get("layer") or None)
                    polys = [{"id": (f.get("attributes") or {}).get(ld.get("feature_key") or "") or str(i + 1),
                              "rings": f.get("coords")} for i, f in enumerate(got0.get("features") or [])
                             if str(f.get("type") or got0.get("geometry_type") or "").endswith("Polygon")]
                    psrc = lid
                kw = dict(method=str(body.get("method") or "rst"), params=body.get("params") or None,
                          admitted=body.get("admitted") or None, category=body.get("category") or None,
                          epoch=body.get("epoch") or None, name=body.get("name") or None, polygons=polys,
                          polygons_source=psrc, author=body.get("author") or None)
                try:
                    if body.get("dry"):
                        import copy
                        g2 = copy.deepcopy(graph)
                        got = Q.write_interpolation(g2, ids, **kw)
                        return 200, {"ok": True, "dry": True, "cited": got["cited"], "excluded": got["excluded"],
                                     "cross_validation": {k: v for k, v in got["cross_validation"].items() if k != "residuals"},
                                     "checks": got["checks"], "unstable": got["unstable"], "overshoot_m": got["overshoot_m"]}
                    got, delta = write(lambda: Q.write_interpolation(graph, ids, **kw))
                except (KeyError, ValueError, RuntimeError) as exc:
                    return 422, {"ok": False, "error": str(exc)}
                return 200, {"ok": True, "combiner_id": got["combiner_id"], "unit_id": got["unit_id"],
                             "cited": got["cited"], "excluded": got["excluded"],
                             "cross_validation": {k: v for k, v in got["cross_validation"].items() if k != "residuals"},
                             "checks": got["checks"], "unstable": got["unstable"], "delta": delta}
            if route == "/graph/paleo-surface-import":
                path = self._geo_inside(body.get("path"))
                if not path or not os.path.isfile(_long_path(path)):
                    return 404, {"ok": False, "error": "no such raster (or outside the served roots)"}
                ids = [str(x) for x in body.get("extractors") or []]
                if not ids and body.get("category"):
                    ids = spots_by_category().get(str(body["category"]), {}).get("extractors", [])
                try:
                    got, delta = write(lambda: Q.import_surface(
                        graph, path, extractor_ids=ids, tool=str(body.get("tool") or "v.surf.rst (GRASS)"),
                        params=body.get("params") or None, admitted=body.get("admitted") or None,
                        category=body.get("category") or None, epoch=body.get("epoch") or None,
                        name=body.get("name") or None, crs=body.get("crs") or None, base_dir=em_folder or None))
                except (KeyError, ValueError) as exc:
                    return 422, {"ok": False, "error": str(exc)}
                return 200, {"ok": True, **{k: got[k] for k in ("combiner_id", "unit_id", "cited", "fit_on_cited", "checks")},
                             "delta": delta}
            if route in ("/graph/boreholes-table", "/graph/boreholes-import"):
                path = self._geo_inside(body.get("path"))
                if not path or not os.path.isfile(_long_path(path)):
                    return 404, {"ok": False, "error": "no such table (or outside the served roots)"}
                tab = QB.read_table(path)
                if route == "/graph/boreholes-table":
                    cats = QB.guess_categories(tab["fields"], rows=tab["rows"])
                    lang = str(body.get("lang") or "it")
                    if hasattr(QB, "category_label"):
                        prop = QB.propose_epochs(graph, [c["key"] for c in cats])
                        for c in cats:
                            c["label"] = QB.category_label(c["key"], lang)
                            c["epoch_proposed"] = prop.get(c["key"])
                    # MICRO-PT12 · the CRS: what the .prj (or the .qpj) says, and whether the
                    # coordinates agree — proposed when coherent, asked otherwise
                    from s3dgraphy.gis import crs as GC
                    xs = [r.get("_x") for r in tab["rows"] if isinstance(r.get("_x"), (int, float))]
                    ys = [r.get("_y") for r in tab["rows"] if isinstance(r.get("_y"), (int, float))]
                    bbox = [min(xs), min(ys), max(xs), max(ys)] if xs and ys else None
                    prj = {"file": None, "crs": None, "coherent": None, "why": None}
                    base = os.path.splitext(path)[0]
                    for ext in (".qpj", ".prj", ".QPJ", ".PRJ"):
                        if os.path.isfile(_long_path(base + ext)):
                            with open(_long_path(base + ext), "r", encoding="utf-8", errors="replace") as fh:
                                txt = fh.read()
                            c = GC.crs_of_prj(txt)
                            prj["file"] = os.path.basename(base + ext)
                            if c:
                                prj["crs"] = c
                                why = GC.coherence(c, bbox) if hasattr(GC, "coherence") else None
                                prj["coherent"], prj["why"] = why is None, why
                                # which way it fails, for the page's own words
                                prj["geographic"] = bool(GC.is_geographic(c)) if hasattr(GC, "is_geographic") else None
                                break
                    if body.get("check_crs"):
                        why = GC.coherence(str(body["check_crs"]), bbox) if hasattr(GC, "coherence") else None
                        prj["checked"] = {"crs": body["check_crs"], "coherent": why is None, "why": why}
                    # MICRO-PT13 · the campaign's field (proposed by its name) and the epoch of
                    # the present ground (the collar as a point of the present surface)
                    camp = next((f for f in tab["fields"] if str(f).strip().upper() in ("CAMPAGNA", "CAMPAIGN", "CAMP")), None) \
                        or next((f for f in tab["fields"] if "CAMPAG" in str(f).upper() or "CAMPAIGN" in str(f).upper()), None)
                    present = QB.propose_epochs(graph, [QB.PRESENT_CATEGORY]).get(QB.PRESENT_CATEGORY) \
                        if hasattr(QB, "PRESENT_CATEGORY") else None
                    return 200, {"ok": True, "fields": tab["fields"], "count": len(tab["rows"]),
                                 "has_geometry": tab["has_geometry"], "categories": cats, "prj": prj, "bbox": bbox,
                                 "campaign_field": camp, "present_epoch": present,
                                 "present_supported": hasattr(QB, "PRESENT_CATEGORY"),
                                 "sample": [{k: v for k, v in r.items() if not str(k).startswith("_")} for r in tab["rows"][:3]]}
                mapping = body.get("mapping") if isinstance(body.get("mapping"), dict) else {}
                try:
                    got, delta = write(lambda: QB.import_boreholes(
                        graph, tab["rows"], mapping, crs=body.get("crs") or None,
                        prefix=str(body.get("prefix") or "sond"), table=os.path.basename(path),
                        stratigraphy=body.get("stratigraphy", True) is not False, lang=str(body.get("lang") or "it")))
                except (KeyError, ValueError) as exc:
                    return 422, {"ok": False, "error": str(exc)}
                st = got.get("stratigraphy") or {}
                return 200, {"ok": True, "documents": len(set(got["documents"])), "extractors": len(got["extractors"]),
                             "units": len(got["units"]), "regions": len(got.get("regions") or []),
                             "skipped": got["skipped"], "stratigraphy": {k: v for k, v in st.items() if k != "edges" and k != "anomalies"},
                             "anomalies": got.get("anomalies") or st.get("anomalies") or [],
                             "campaigns": [{k: c.get(k) for k in ("acquisition_id", "name", "count")} for c in got.get("campaigns") or []],
                             "delta": delta}
            if route in ("/graph/paleo-dem-export", "/graph/paleo-contours", "/graph/paleo-mesh"):
                # MICRO-PT12 · the chain that leaves EMStudio: files beside the em.json, each
                # a resource with its DTC; one delta each
                if not em_folder:
                    return 422, {"ok": False, "error": "save the em.json first: the DEM, its contours and the mesh are written beside it"}
                unit = str(body.get("unit") or "")
                if graph.find_node_by_id(unit) is None:
                    return 404, {"ok": False, "error": f"no unit {unit!r} in this graph"}
                it = PS.interpolation_of(graph, PS._combiner_of(graph, unit) or "") or {}
                slug = "".join(ch if ch.isalnum() or ch in "-_" else "_" for ch in str(it.get("name") or unit))[:60]
                who = body.get("author") or None
                import datetime as _dt
                at = _dt.date.today().isoformat()
                try:
                    if route == "/graph/paleo-dem-export":
                        rel = f"{PS.CHAIN_FOLDER}/{slug}.tif"
                        got, delta = write(lambda: Q.export_dem(graph, unit, os.path.join(em_folder, rel), url=rel,
                                                                  base_dir=em_folder, author=who, at=at))
                        return 200, {"ok": True, "resource_id": got["resource_id"], "process_id": got["process_id"],
                                     "url": rel, "grid": got["grid"], "warnings": got["warnings"], "delta": delta}
                    if route == "/graph/paleo-contours":
                        iv = float(body.get("interval") or 1.0)
                        rel = f"{PS.CHAIN_FOLDER}/{slug}_curve_{iv:g}m.geojson"
                        got, delta = write(lambda: Q.palaeo_contours(graph, unit, os.path.join(em_folder, rel),
                                                                       interval=iv, base_dir=em_folder, url=rel,
                                                                       author=who, at=at))
                        return 200, {"ok": True, "resource_id": got["resource_id"], "process_id": got["process_id"],
                                     "lines": got["lines"], "levels": len(got["levels"]), "url": rel,
                                     "warnings": got["warnings"], "delta": delta}
                    rel = str(body.get("url") or f"proxies/{slug}.glb")
                    if rel.startswith(("/", "..")) or "/../" in rel:
                        return 422, {"ok": False, "error": "the mesh goes beside the em.json"}
                    got, delta = write(lambda: Q.surface_mesh(graph, unit, os.path.join(em_folder, rel), url=rel,
                                                                base_dir=em_folder, author=who, at=at))
                    return 200, {"ok": True, "unit_id": got["unit_id"], "resource_id": got["resource_id"],
                                 "triangles": got["triangles"], "url": rel, "warnings": got["warnings"], "delta": delta}
                except (KeyError, ValueError, RuntimeError, OSError) as exc:
                    return 422, {"ok": False, "error": str(exc)}
            if route == "/graph/paleo-burial":
                # MICRO-PT13 · «Carta degli interri…»: the thickness between two palaeosurfaces,
                # the output of a combiner with its DTC; raster + classes (GPKG, GeoJSON) beside the em.json
                if not em_folder:
                    return 422, {"ok": False, "error": "save the em.json first: the carta degli interri is written beside it"}
                top, bottom = str(body.get("top") or ""), str(body.get("bottom") or "")
                try:
                    step = float(body.get("step") or Q.DEFAULT_CLASS_STEP)
                    start = float(body.get("start") or 0.0)
                    if step <= 0:
                        raise ValueError("the class step must be positive")
                    import datetime as _dt
                    got, delta = write(lambda: Q.write_burial_map(
                        graph, top, bottom, os.path.join(em_folder, PS.CHAIN_FOLDER), step=step, start=start,
                        base_dir=em_folder, author=body.get("author") or None, at=_dt.date.today().isoformat()))
                except (KeyError, ValueError, RuntimeError, OSError) as exc:
                    return 422, {"ok": False, "error": str(exc)}
                return 200, {"ok": True, "combiner_id": got["combiner_id"], "raster_id": got["raster_id"],
                             "classes": got["classes"], "grid": got["grid"], "stats": got["stats"],
                             "rows": got["classes_rows"], "warnings": got["warnings"], "delta": delta}
            if route == "/graph/paleo-calibrate":
                # MICRO-PT13 · the tension CALIBRATED on a reference (contour lines: their vertices),
                # minimum of the metric, smoothing 0; the remembered values kept beside it
                unit = str(body.get("unit") or "")
                path = self._geo_inside(body.get("path"))
                if not path or not os.path.isfile(_long_path(path)):
                    return 404, {"ok": False, "error": "no such reference (or outside the served roots)"}
                field = str(body.get("level_field") or "")
                try:
                    ref = PS.contour_vertices(path, field) if hasattr(PS, "contour_vertices") else self._contour_vertices(path, field)
                    if not ref:
                        raise ValueError(f"no vertex with a level in {os.path.basename(path)} ({field or 'no field'})")
                    rem = [float(x) for x in body.get("remembered") or []] or None
                    got, delta = write(lambda: Q.calibrate_combiner(
                        graph, unit, ref, reference_name=os.path.basename(path), remembered=rem,
                        remembered_note=body.get("remembered_note") or None, metric=str(body.get("metric") or "rmse")))
                except (KeyError, ValueError, RuntimeError, OSError) as exc:
                    return 422, {"ok": False, "error": str(exc)}
                cal = got["calibration"]
                return 200, {"ok": True, "tension": got["tension"], "phi_per_m": got["phi_per_m"],
                             "best": cal["best"], "curve": cal["curve"], "reference": cal["reference"],
                             "cross_validation": got["cross_validation"], "card": PS.dtc_card(graph, unit), "delta": delta}
            return 404, {"ok": False, "error": "unknown paleosurface route"}

        def _burial_view(self, PS, Q, graph, b, em_folder):
            """MICRO-PT13 · a carta degli interri as the Space draws it: its thickness on
            the TOP surface's grid (the same nodes), the classes, the DTC card"""
            out = {k: b.get(k) for k in ("combiner", "name", "top", "bottom", "top_unit", "bottom_unit", "stats",
                                         "classes", "ramp", "result")}
            try:
                if Q is None:
                    raise RuntimeError("the plugin of the profile «quote» computes the thickness (MICRO-PT17)")
                g = Q.thickness_grid(graph, b["top"], b["bottom"], base_dir=em_folder)
                out["z"] = g["z"]
            except Exception as exc:  # noqa: BLE001 — the card stays, the grid is said missing
                out["z"], out["error"] = None, str(exc)
            out["card"] = PS.dtc_card(graph, b["combiner"]) if hasattr(PS, "dtc_card") else None
            return out

        @staticmethod
        def _contour_vertices(path, field):
            """The vertices of contour lines with their level: [[x, y, z], …]"""
            from s3dgraphy.gis import read_features
            got = read_features(path)
            pts = []

            def walk(c, z):
                if isinstance(c, (list, tuple)) and c and isinstance(c[0], (int, float)):
                    pts.append([float(c[0]), float(c[1]), z])
                elif isinstance(c, (list, tuple)):
                    for x in c:
                        walk(x, z)
            for f in got.get("features") or []:
                v = (f.get("attributes") or {}).get(field)
                try:
                    z = float(v)
                except (TypeError, ValueError):
                    continue
                walk(f.get("coords"), z)
            return pts

        def _geo_inside(self, raw):
            """A folder or file named by the page, inside the served roots."""
            if not raw:
                return None
            full = _short_path(os.path.realpath(_long_path(os.path.expanduser(str(raw)))))
            # MICRO-FILE-DELLA-STANZA · …or a room's GIS file the bridge keeps (`/gis/store`)
            return full if _fs_inside_roots(full) or _in_gis_store(full) else None

        def _send_bytes(self, data, media, *, cache="max-age=86400", extra=None, body=True, etag=None):
            # MICRO-OTTIMIZZA-3 · with an ETag, revalidated: a 304, not the bytes again
            if etag and self.headers.get("If-None-Match") and _not_modified(self.headers, etag, 0):
                self.send_response(304)
                self._cors()
                self.send_header("ETag", etag)
                self.send_header("Cache-Control", cache)
                self.end_headers()
                return
            self.send_response(200)
            self._cors()
            self.send_header("Content-Type", media)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", cache)
            if etag:
                self.send_header("ETag", etag)
            for k, v in (extra or {}).items():
                self.send_header(k, v)
            self.end_headers()
            if body:
                try:
                    self.wfile.write(data)
                except (BrokenPipeError, ConnectionResetError):
                    pass

        def _geo_get(self, parsed, route, *, body=True):
            import em_geotiles as G
            q = urllib.parse.parse_qs(parsed.query)
            one = lambda k, d="": (q.get(k) or [d])[0]
            parts = route.split("/")
            try:
                if route.startswith("/tiles/xyz/") and len(parts) == 7:
                    # /tiles/xyz/<source>/<z>/<x>/<y>: package, globe minimum, cache, online
                    sid, z, x, y = parts[3], int(parts[4]), int(parts[5]), int(re.sub(r"\.\w+$", "", parts[6]))
                    src = G.SOURCES.get(sid)
                    if src is None:
                        self._fail(404, f"unknown source {sid!r}")
                        return
                    pkgs = [p for p in (self._geo_inside(v) for v in q.get("pkg", [])) if p]
                    try:
                        data, where = G.tile_for(sid, z, x, y, pkg_dirs=pkgs, online=one("offline") != "1")
                    except Exception as exc:  # noqa: BLE001 — offline, refused, timeout
                        # the reason in words (MICRO-BRIDGE-CERTIFICATI), not «URLError»
                        data, where = None, "failed: " + (str(exc) if isinstance(exc, G.FetchFailed) else em_net.reason(exc))
                    if not data:
                        if src.get("encoding") == "terrarium":
                            # no terrain here: the page draws the flat surface (a 404,
                            # never a picture an elevation decoder would read as −32768 m)
                            self.send_response(404)
                            self._cors()
                            self.send_header("X-EM-Tile", where or "empty")
                            self.send_header("Content-Length", "0")
                            self.end_headers()
                            return
                        self._send_bytes(G.EMPTY_PNG, "image/png", cache="max-age=60",
                                         extra={"X-EM-Tile": where or "empty"}, body=body)
                        return
                    media = G.TYPE_MEDIA[G.TILE_TYPES[src["type"]]]
                    self._send_bytes(data, media, extra={"X-EM-Tile": where}, body=body)
                elif route.startswith("/tiles/pm/") and len(parts) == 6:
                    # /tiles/pm/<z>/<x>/<y>?path=<a package>: a raster made at import, a project's extract
                    path = self._geo_inside(one("path"))
                    a = G.open_pmtiles(path) if path else None
                    if a is None:
                        self._fail(404, "no such package (or outside the served roots)")
                        return
                    z, x, y = int(parts[3]), int(parts[4]), int(re.sub(r"\.\w+$", "", parts[5]))
                    data = a.get(z, x, y)
                    if not data:
                        self._send_bytes(G.EMPTY_PNG, "image/png", extra={"X-EM-Tile": "empty"}, body=body)
                        return
                    # MICRO-OTTIMIZZA-3 · the tile's ETag: its package's mtime and size, its address
                    pst = os.stat(_long_path(path))
                    self._send_bytes(data, G.TYPE_MEDIA.get(a.tile_type, "application/octet-stream"),
                                     cache="max-age=60, must-revalidate", extra={"X-EM-Tile": "package"}, body=body,
                                     etag=f'"{pst.st_mtime_ns:x}-{pst.st_size:x}-{z}-{x}-{y}"')
                elif route.startswith("/tiles/archive/"):
                    # a package's own bytes, by range (a PMTiles reader in the page)
                    self._fs_file(_fs_at_path("/fs/at/" + parsed.path[len("/tiles/archive/"):]), body=body)
                elif route == "/tiles/cache":
                    self._json({"ok": True, **G.cache().stats()})
                elif route == "/tiles/failures":
                    self._json(G.failures())
                elif route == "/tiles/job":
                    status, payload = G.job_get(one("id"))
                    self._json(payload, status)
                elif route == "/tiles/globe-min":
                    self._json(G.globe_min_state())
                elif route == "/tiles/packages":
                    d = self._geo_inside(one("dir"))
                    if not d:
                        self._fail(403, "the folder is not one this bridge serves")
                        return
                    out = []
                    for a, sid in G.packages_in(d):
                        m = a.metadata()
                        out.append({"path": a.path, "source": sid, "bytes": os.path.getsize(a.path),
                                    "min_zoom": a.min_zoom, "max_zoom": a.max_zoom, "bounds": list(a.bounds),
                                    "kind": m.get("kind"), "name": m.get("name"), "original": m.get("original")})
                    self._json({"ok": True, "packages": out})
                elif route == "/geo/raster-info":
                    path = self._geo_inside(one("path"))
                    if not path or not os.path.isfile(_long_path(path)):
                        self._fail(404, "no such raster (or outside the served roots)")
                        return
                    epsg = int(one("epsg")) if one("epsg") else None
                    target = int(one("target")) if one("target") else None
                    info = G.raster_info(path, epsg, target)
                    self._json(info, 200 if info.get("ok") else 422)
                elif route == "/geo/crs-info":
                    # MICRO-GEOREF-GRAFO · the georeference's CRS, read from PROJ's database
                    x = float(one("x")) if one("x") else None
                    y = float(one("y")) if one("y") else None
                    info = G.crs_info(int(one("epsg")), x, y)
                    self._json(info, 200 if info.get("ok") else 422)
                elif route == "/geo/crs-search":
                    # MICRO-P-GEOREF-PER-GRAFO · a CRS by its code or by words of its name
                    self._json(G.crs_search(one("q"), int(one("limit", "20") or 20)))
                elif route == "/geo/datum":
                    # MICRO-P-GEOREF-PER-GRAFO · the datum of a CRS, whether another is on
                    # the same one, the operations to WGS 84 with their accuracy, the best
                    x = float(one("x")) if one("x") else None
                    y = float(one("y")) if one("y") else None
                    info = G.datum_info(int(one("epsg")), one("other") or None, x, y)
                    self._json(info, 200 if info.get("ok") else 422)
                elif route == "/geo/datum-check":
                    # …a declared operation, as s3Dgraphy's normalise_datum_operation writes it
                    info = G.check_datum_operation(one("op"))
                    self._json(info, 200 if info.get("ok") else 422)
                elif route == "/geo/raster-preview":
                    path = self._geo_inside(one("path"))
                    if not path or not os.path.isfile(_long_path(path)):
                        self._fail(404, "no such raster (or outside the served roots)")
                        return
                    mx = max(64, min(8192, int(one("max", "2048"))))
                    epsg = int(one("epsg")) if one("epsg") else None
                    self._send_bytes(G.raster_preview(path, mx, epsg), "image/png", cache="max-age=60", body=body)
                else:
                    self._fail(404, "unknown geo route")
            except ImportError as exc:
                self._fail(501, f"geo: a dependency is missing in this bridge ({exc.name}: pyproj or Pillow)")
            except ValueError as exc:
                self._fail(400, str(exc))

        def _geo_points(self, route, body):
            from s3dgraphy.geometry import registration as REG
            try:
                if route == "/geo/parse-points":
                    text = body.get("text")
                    if text is None and body.get("path"):
                        path = self._geo_inside(body.get("path"))
                        if not path or not os.path.isfile(_long_path(path)):
                            self._fail(404, "no such file (or outside the served roots)")
                            return
                        if os.path.getsize(_long_path(path)) > 8 * 1024 * 1024:
                            self._fail(413, "a file of points is not 8 MB")
                            return
                        with open(_long_path(path), "rb") as fh:
                            raw = fh.read()
                        try:
                            text = raw.decode("utf-8-sig")
                        except UnicodeDecodeError:
                            text = raw.decode("latin-1")
                    out = REG.parse_points(str(text or ""))
                    if isinstance(body.get("local"), list):
                        out["pairing"] = REG.pair_by_name(body["local"], out["points"])
                    self._json({"ok": True, **out})
                    return
                pts = [p for p in (body.get("points") or []) if isinstance(p, dict)]
                fit = REG.fit_points([p.get("local") for p in pts], [p.get("world") for p in pts],
                                     scale=bool(body.get("scale")),
                                     ids=[str(p.get("id") or f"P{i + 1}") for i, p in enumerate(pts)],
                                     use=[p.get("use", True) is not False for p in pts])
                if body.get("transform_id") and body.get("gcp_id"):
                    fit["graph"] = REG.registration_nodes(
                        fit, pts, crs=body.get("crs") or None, transform_id=str(body["transform_id"]),
                        gcp_id=str(body["gcp_id"]), name=str(body.get("name") or "Registration"),
                        gcp_name=str(body.get("gcp_name") or "Control points"))
                self._json(fit)
            except REG.RegistrationError as exc:
                self._json({"ok": False, "error": str(exc)}, 422)
            except Exception as exc:  # noqa: BLE001
                self._json({"ok": False, "error": f"{type(exc).__name__}: {exc}"}, 422)

        def _geo_post(self, route, body):
            # MICRO-INGRESSO-ASSET-1 · the frame by points: pure s3Dgraphy, no
            # pyproj — answered before em_geotiles is imported
            if route in ("/geo/fit-points", "/geo/parse-points"):
                self._geo_points(route, body)
                return
            import em_geotiles as G
            inside = lambda p: bool(self._geo_inside(p))
            try:
                if route == "/tiles/extract":
                    if body.get("dest"):
                        body = {**body, "dest": self._geo_inside(body["dest"]) or body["dest"]}
                    status, payload = G.start_extract(body, inside)
                    self._json(payload, status)
                elif route == "/tiles/globe-min":
                    status, payload = G.start_globe_min(body)
                    self._json(payload, status)
                elif route == "/tiles/job":
                    status, payload = G.job_cancel(str(body.get("id") or ""))
                    self._json(payload, status)
                elif route == "/tiles/cache":
                    c = G.cache()
                    if body.get("clear"):
                        c.clear()
                    if body.get("limit_mb") is not None:
                        c.set_limit_mb(max(0.0, float(body["limit_mb"])))
                    self._json({"ok": True, **c.stats()})
                elif route == "/geo/frame":
                    # MICRO-DATUM-DICHIARATO · the GeoPositionNode's declared
                    # datum operation, the same one /geo/tileset-frame uses
                    out = G.site_frame(int(body["epsg"]), float(body["x"]), float(body["y"]),
                                       float(body.get("z") or 0), float(body.get("rotation") or 0),
                                       datum_operation=body.get("datum_operation"))
                    self._json(out, 200 if out.get("ok") else 422)
                elif route == "/geo/tileset-frame":
                    # MICRO tileset, shift e epoche (E.D. 25 Oct 2026) · «the
                    # coordinates of this file are CRS X minus shift S»: the
                    # root.transform read back to the shifted coordinates by the
                    # inverse of the same projection, the shift added, the true
                    # transform fitted (to ECEF, or to a study's CRS − shift)
                    from s3dgraphy.geometry.frame import normalise_crs, relocate_transform
                    import em_gis as _gis
                    # MICRO-FIT-AFFINE-SENZA-NUMPY · s3Dgraphy's fit carries no
                    # numpy: the loan of MICRO-ANTEPRIMA-AGGANCIATA is gone
                    if normalise_crs((body.get("frame") or {}).get("crs")) == "EPSG:4978":
                        # MICRO-RIFINITURE p.7 · a TRUE ECEF root (RealityScan,
                        # Metashape): into the study's CRS with the datum shift
                        # and the geoid, orthometric heights (em_gis)
                        # MICRO-DATUM-DICHIARATO · the datum operation the
                        # GeoPositionNode declares (Metashape: EPSG:1645), else PROJ's best
                        declared = body.get("datum_operation", (body.get("target") or {}).get("datum_operation"))
                        # MICRO-PF3b · and what its heights are (RealityScan's «Altitude:
                        # Unmodified» writes orthometric ones), declared on the tileset
                        out = _gis.relocate_true_ecef(body.get("transform"), body.get("bounding_volume") or {},
                                                      body.get("target") or {}, datum_operation=declared,
                                                      ecef_heights=body.get("ecef_heights"))
                        self._json(out, 200 if out.get("ok") else 422)
                        return
                    out = relocate_transform(body.get("transform"), body.get("frame") or {},
                                             bounding_volume=body.get("bounding_volume"),
                                             target=body.get("target") or None)
                    if out.get("ok"):
                        # shifted coordinates read back on their own grid: no
                        # datum operation is involved, whatever is declared
                        out["datum"] = {"operation": None, "declared": False, "code": None,
                                        "why": "a file of shifted coordinates: read back on its own grid, no datum operation"}
                    self._json(out, 200 if out.get("ok") else 422)
                elif route == "/geo/frame-fit":
                    # MICRO-P-GEOREF-PER-GRAFO · a model in its own CRS (data.frame) into
                    # its graph's: the affine transform PROJ's points are fitted on
                    out = G.frame_fit(body.get("frame") or {}, body.get("target") or {})
                    self._json(out, 200 if out.get("ok") else 422)
                elif route == "/geo/convert-shift":
                    # MICRO-GEOREF-GRAFO · a shift to another CRS (the same grid: the same numbers)
                    out = G.convert_point(int(body["from"]), int(body["to"]), float(body["x"]), float(body["y"]))
                    self._json(out, 200 if out.get("ok") else 422)
                elif route == "/geo/raster-import":
                    path = self._geo_inside(body.get("path"))
                    if not path or not os.path.isfile(_long_path(path)):
                        self._fail(404, "no such raster (or outside the served roots)")
                        return
                    epsg = int(body["epsg"]) if body.get("epsg") else None
                    job = G.Job("raster-import", 1)
                    with G._JOBS_LOCK:
                        G._JOBS[job.id] = job

                    def run():
                        try:
                            def prog(d, t):
                                job.done, job.total = d, t
                            job.result = G.import_raster(path, epsg_override=epsg, progress=prog, cancel=job.cancel)
                            job.state = "done"
                        except InterruptedError:
                            job.state = "cancelled"
                        except Exception as exc:  # noqa: BLE001
                            job.state = "failed"
                            job.error = str(exc)
                    threading.Thread(target=run, daemon=True).start()
                    self._json(job.view(), 202)
                else:
                    self._fail(404, "unknown geo route")
            except ImportError as exc:
                self._fail(501, f"geo: a dependency is missing in this bridge ({exc.name}: pyproj or Pillow)")
            except (KeyError, ValueError, TypeError) as exc:
                self._fail(400, f"geo: {exc}")

        def _fs_file(self, raw, *, body=True):
            import mimetypes

            full, err = self._fs_resolve(raw, want="file")
            if err:
                if not body:
                    # A HEAD is a QUESTION ("can you serve this?"), and the
                    # status is the whole answer. Writing an explanatory body
                    # to a HEAD would leave bytes in the socket for the next
                    # response to be read as.
                    self.send_response(err[0])
                    self._cors()
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
                self._fail(*err)
                return
            media, _ = mimetypes.guess_type(full)
            disk = _long_path(full)
            # MICRO-PERCORSI-WINDOWS · a cloud placeholder: a HEAD says so in a
            # header (the bytes may still come: reading starts the download); a
            # read that fails on one says so instead of «cannot read»
            cloud = _file_state(full) == "cloud-only"
            fh = None
            try:
                st = os.stat(disk)
                size = st.st_size
                # MICRO-OTTIMIZZA-3 · its validators (ETag, Last-Modified): a
                # request that holds this very file — a Range too — is
                # answered 304 before the file is opened
                etag, last_modified, cache_control = _file_validators(full, st)
                fresh = _not_modified(self.headers, etag, st.st_mtime)
                if not fresh and body:
                    fh = open(disk, "rb")
            except OSError as exc:
                if cloud:
                    self._json({"ok": False, "code": "cloud-only", "error": CLOUD_ONLY_MESSAGE},
                               status=409, headers={"X-EM-File": "cloud-only"})
                    return
                self._fail(403, f"cannot read that file: {exc.strerror}")
                return
            if fresh:
                self.send_response(304)
                self._cors()
                self.send_header("ETag", etag)
                self.send_header("Last-Modified", last_modified)
                self.send_header("Cache-Control", cache_control)
                self.end_headers()
                return
            # RISORSA-FILE · ONE byte range (`bytes=a-b`, `a-`, `-n`), answered
            # 206: a .3tz is read without extracting it — its central directory
            # from the end, then each tile at its offset. Measured before: the
            # bridge answered 200 and the whole 199 MB archive to `bytes=0-9`.
            # Several ranges in one request are not served (200, the whole file:
            # the answer HTTP allows); an impossible one is 416.
            start, end = 0, size - 1
            partial = False
            rng = (self.headers.get("Range") or "").strip()
            m = re.fullmatch(r"bytes=(\d*)-(\d*)", rng) if rng else None
            # If-Range: a Range of an entity the client no longer has is the whole file
            if m and (m.group(1) or m.group(2)) and _range_still_valid(self.headers, etag, last_modified):
                if m.group(1):
                    start = int(m.group(1))
                    end = min(int(m.group(2)), size - 1) if m.group(2) else size - 1
                else:
                    start = max(0, size - int(m.group(2)))
                if start >= size or start > end:
                    if fh is not None:
                        fh.close()
                    self.send_response(416)
                    self._cors()
                    self.send_header("Content-Range", f"bytes */{size}")
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
                partial = True
            try:
                self.send_response(206 if partial else 200)
                self._cors()
                self.send_header("Content-Type",
                                 media or "application/octet-stream")
                self.send_header("Accept-Ranges", "bytes")
                if cloud:
                    self.send_header("X-EM-File", "cloud-only")
                if partial:
                    self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
                elif fh is not None and _GZIPPED_TILE.search(full):
                    # MICRO-TILESET-CARTELLA · RealityScan writes its tiles
                    # GZIPPED (the Basilica Iulia's b3dm begin 1f 8b), for a
                    # server that says so: this one says so, and the window
                    # inflates them as any browser does
                    head = fh.read(3)
                    fh.seek(0)
                    if head == b"\x1f\x8b\x08":
                        self.send_header("Content-Encoding", "gzip")
                self.send_header("Content-Length", str(end - start + 1))
                # Mild, and REVALIDATED: a folder being worked on changes under
                # the window, so a long cache would show yesterday's photo with
                # no way to tell. Long enough to survive a gallery scrolling
                # back and forth. MICRO-OTTIMIZZA-3 · revalidated on the ETag
                # (a 304, not the bytes again); a stamped .3tz, immutable
                self.send_header("ETag", etag)
                self.send_header("Last-Modified", last_modified)
                self.send_header("Cache-Control", cache_control)
                self.end_headers()
                if fh is not None:
                    # Streamed in chunks: a 200 MB orthophoto must not be read
                    # into memory to be handed to the socket.
                    fh.seek(start)
                    left = end - start + 1
                    while left > 0:
                        chunk = fh.read(min(256 * 1024, left))
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                        left -= len(chunk)
            except (BrokenPipeError, ConnectionResetError):
                pass  # the window navigated away mid-image; not an error
            finally:
                if fh is not None:
                    fh.close()

        def _json(self, payload, status=200, headers=None):
            out = json.dumps(payload).encode()
            # MICRO-PT140 p.9e · a page gone before its answer (its tab closed) is
            # not an error of the route: no traceback in the log, on any route
            try:
                self.send_response(status)
                self._cors()
                for k, v in (headers or {}).items():
                    self.send_header(k, v)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(out)))
                self.end_headers()
                self.wfile.write(out)
            except (BrokenPipeError, ConnectionResetError):
                self.close_connection = True

        # EM Narrative — generate one chapter's prose from an activity (N5).
        #
        # The whole flow, and every step is somebody's job:
        #   s3Dgraphy   builds the briefing from the graph      (pure, no network)
        #   LLMProvider turns the briefing into prose           (the only network)
        #   s3Dgraphy   writes it back, attributed, UNENDORSED  (pure)
        #
        # The bridge only wires them together. It never validates anything —
        # endorsement is an act by a named person (N4) and pressing "generate"
        # is not one — and the API key never leaves this process: not into the
        # response, not into the returned em.json, not into the log.
        def _generate_narrative_draft(self, body):
            if not hasattr(api, "build_narrative_generation_context"):
                self._fail(501, "this s3dgraphy has no narrative generation "
                                "seam (needs N5)")
                return
            doc = body.get("doc") or body.get("graph")
            activity_id = body.get("activity_id")
            if not isinstance(doc, dict):
                self._fail(400, "/generate-narrative-draft needs the em.json "
                                "as 'doc'")
                return
            if not activity_id:
                self._fail(400, "/generate-narrative-draft needs an "
                                "'activity_id': generation is anchored to an "
                                "activity, which is where the actions are")
                return
            try:
                # sibling module; sys.path[0] is this file's directory when the
                # bridge runs as a script, but be explicit so an embedded import
                # works too
                _here = str(pathlib.Path(__file__).resolve().parent)
                if _here not in sys.path:
                    sys.path.insert(0, _here)
                from llm_provider import (LLMError, SYSTEM_PROMPT, build_prompt,
                                          describe_payload, get_provider)
            except ImportError as exc:
                self._fail(501, f"LLM seam unavailable: {exc}")
                return

            try:
                graph, _warnings = api.load_emjson(doc)
                context = api.build_narrative_generation_context(
                    graph, activity_id)
            except Exception as exc:
                self._fail(400, f"could not build the generation context: {exc}")
                return

            prompt = build_prompt(context, body.get("instruction", "") or "")
            try:
                # a model override is per-request; the provider's own default
                # (a Sonnet, see llm_provider.py) applies when it is empty
                opts = {}
                if (body.get("model") or "").strip():
                    opts["model"] = body["model"].strip()
                provider = get_provider(body.get("provider"), **opts)
                text = provider.generate(SYSTEM_PROMPT, prompt, context)
            except LLMError as exc:
                # 501 = not configured (no key, unknown provider); 502 = the
                # model was reached and something went wrong. Different problems,
                # different fixes.
                self._fail(exc.status, str(exc))
                return
            except Exception as exc:
                self._fail(502, f"generation failed: {exc}")
                return

            try:
                written = api.write_ai_draft(
                    graph, activity_id, text,
                    model=getattr(provider, "model", "") or provider.name,
                    version=body.get("model_version", "") or "",
                    date=body.get("date"),
                    prompt=prompt,
                    narrative_id=body.get("narrative_id"))
            except Exception as exc:
                self._fail(400, f"could not write the draft back: {exc}")
                return

            out = json.dumps({
                "ok": True,
                "provider": provider.name,
                "model": getattr(provider, "model", ""),
                "sent": describe_payload(context),
                # the prose itself, so the caller can show it without digging
                # it back out of the returned document
                "text": text,
                **written,
                "doc": api.graph_to_emjson(graph),
            }).encode()
            self.send_response(200)
            self._cors()
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(out)))
            self.end_headers()
            self.wfile.write(out)

        # ── StratiMiner: assisted graph creation from a folder of sources ─────
        #
        # Three routes for a pipeline with a deliberate seam in the middle:
        #
        #   /stratiminer-prompt   → the prompt, for the user to run in Cowork
        #   /stratiminer-extract  → Path A: the bridge calls a model and writes
        #                           em_data.xlsx from the rows it returns
        #   /import-em-data       → em_data.xlsx → em.json (no model involved)
        #
        # The two paths converge on a FILE the archaeologist can open. The model
        # never writes the graph — it returns table rows, `api.write_em_data`
        # materialises the workbook, and only the deterministic importer turns
        # that into em.json. Splitting it this way is the point, not a
        # limitation: canonisation stays reviewable while it is still a table.
        #
        # Text-extraction honesty: the bridge reads what it can decode as text
        # and tells the model, in the prompt, which files it could NOT read.
        # PDFs need an extractor this build does not bundle, so for a folder of
        # PDFs Path B (Cowork, where the agent has the filesystem) is the real
        # answer today — and the response says so rather than quietly returning
        # a table built from filenames.
        #: Per file, and in total, so one large folder cannot turn a request into
        #: an unbounded upload. Generous enough for excavation notes.
        _TEXT_BYTES_PER_FILE = 200_000
        _TEXT_BYTES_TOTAL = 800_000

        def _stratiminer_catalog(self, folder, *, skip=()):
            """Inventory a source folder: every file named, the readable ones also
            read. Returns the dict `build_stratiminer_prompt` expects.

            **Which suffixes are readable, and how a PDF is read, is s3Dgraphy's
            decision** (`api.source_text`) — not this file's. The rule is the same
            wherever StratiMiner runs, and a copy kept here would be a second rule
            free to drift from the one the library tests.

            ``skip`` excludes StratiMiner's OWN output. The default out_path is
            ``<folder>/em_data.xlsx``, so on a second run the table would be
            catalogued as one of its own sources — harmless (it reports as
            unreadable) but confusing exactly when the user is trying to work out
            why a run looks different from the last one.
            """
            entries, total = [], 0
            for name in sorted(os.listdir(folder)):
                full = os.path.join(folder, name)
                if not os.path.isfile(full) or name.startswith("."):
                    continue
                if name in skip:
                    continue
                entry = {
                    "name": name,
                    "kind": os.path.splitext(name)[1].lower().lstrip(".")
                            or "file",
                    "bytes": os.path.getsize(full),
                }
                if total < self._TEXT_BYTES_TOTAL:
                    read = api.source_text(
                        full, max_chars=min(
                            self._TEXT_BYTES_PER_FILE,
                            self._TEXT_BYTES_TOTAL - total))
                    if read.get("text"):
                        entry["text"] = read["text"]
                        total += len(read["text"])
                    # The REASON travels with the entry, so the prompt can tell the
                    # model "this one was not read, and why" instead of leaving it
                    # to guess from a bare filename.
                    if read.get("note"):
                        entry["note"] = read["note"]
                else:
                    entry["note"] = ("budget for source text exhausted — this "
                                     "file was not read")
                entries.append(entry)
            return {
                "folder": folder,
                "files": entries,
                "sheets": list(api.em_data_sheets()),
                "columns": {k: list(v)
                            for k, v in api.em_data_columns().items()},
                # Stated once, before the work: with no extractor a folder of PDFs
                # yields filenames only, and the user has to know that BEFORE
                # reading a suspiciously thin table.
                "pdf_text": api.pdf_text_available(),
                "extractor": api.source_text_extractor(),
            }

        def _place_reading(self, body):
            """LUOGO · `api.place_reading` for EMStudio. Body {doc, extractor_id,
            on_id, geometry: {geometry_kind, …, vertices?}, project_root} →
            {ok, region_id, shape_id, glb_url, glb_path, warnings, measure}.

            The client has ALREADY made the nodes (the same uuid5 ids, in its own
            undo step); what it cannot do in a browser is write a file. So this
            replays the placement on the document it sends — idempotent, the
            nodes are found, not doubled — with the project folder, and the glb
            lands at <project_root>/readings/<region id>.glb. The folder must be
            inside the served roots, like every other /fs path; nothing is
            written anywhere else."""
            if not hasattr(api, "place_reading"):
                self._fail(501, "this s3dgraphy has no place_reading (needs node datamodel 1.6.10)")
                return
            root_raw = str(body.get("project_root") or "")
            if not root_raw:
                self._fail(400, "place-reading needs a project_root")
                return
            root, err = self._fs_resolve(root_raw, want="dir")
            if err:
                self._fail(*err)
                return
            try:
                doc = body.get("doc") or {}
                graph, _warnings = api.load_emjson(doc)
                res = api.place_reading(graph, str(body.get("extractor_id") or ""),
                                        body.get("on_id") or None,
                                        dict(body.get("geometry") or {}),
                                        project_root=root)
                out = res.as_dict()
                out["measure"] = api.measure(graph, res.region_id, project_root=root)
                self._json({"ok": True, **out})
            except Exception as exc:  # pragma: no cover — surface to the UI
                self._fail(400, f"place-reading failed: {exc}")

        def _propose_reading(self, body):
            """CATENA · «Proponi con AI» on a text document: which passage states
            this property, and what value. Body {text, property, unit?, question?,
            provider?, model?} → {ok, start, end, quote, value, why, provider,
            model}. The quote is CHECKED to be a substring of the text (an
            invented citation is refused, 502). Nothing is written here: the
            frontend makes the proposal a reading marked ai_assisted, signed by
            the person, and it stays among the warnings until verified."""
            text = str(body.get("text") or "")
            prop = str(body.get("property") or "").strip()
            if not text or not prop:
                self._fail(400, "/propose-reading needs 'text' and 'property'")
                return
            try:
                _here = str(pathlib.Path(__file__).resolve().parent)
                if _here not in sys.path:
                    sys.path.insert(0, _here)
                from llm_provider import (LLMError, READING_SYSTEM_PROMPT,
                                          build_reading_prompt, get_provider,
                                          parse_reading_reply)
            except ImportError as exc:
                self._fail(501, f"LLM seam unavailable: {exc}")
                return
            reading = {"text": text, "property": prop,
                       "unit": str(body.get("unit") or ""),
                       "question": str(body.get("question") or "")}
            try:
                opts = {}
                if (body.get("model") or "").strip():
                    opts["model"] = body["model"].strip()
                provider = get_provider(body.get("provider"), **opts)
                reply = provider.generate(READING_SYSTEM_PROMPT,
                                          build_reading_prompt(reading),
                                          {"reading": reading})
                out = parse_reading_reply(reply, text)
            except LLMError as exc:
                self._fail(exc.status, str(exc))
                return
            except Exception as exc:
                self._fail(502, f"reading proposal failed: {exc}")
                return
            self._json({"ok": True, **out,
                        "provider": getattr(provider, "name", ""),
                        "model": getattr(provider, "model", "")})

        def _propose_translation(self, body):
            """TRADUZIONI · «Proponi con l'AI» in the facing-text window: body
            {text, from_lang, to_lang, provider?, model?} → {ok, text, provider,
            model}. Nothing is written here: the frontend makes the proposal a
            TranslationNode with method «ai» and the ai_assisted marker, signed
            by the person, among the warnings until somebody verifies it."""
            text = str(body.get("text") or "")
            src = str(body.get("from_lang") or "").strip()
            dst = str(body.get("to_lang") or "").strip()
            if not text.strip() or not src or not dst:
                self._fail(400, "/propose-translation needs 'text', 'from_lang' and 'to_lang'")
                return
            try:
                _here = str(pathlib.Path(__file__).resolve().parent)
                if _here not in sys.path:
                    sys.path.insert(0, _here)
                from llm_provider import (LLMError, TRANSLATION_SYSTEM_PROMPT,
                                          build_translation_prompt, get_provider)
            except ImportError as exc:
                self._fail(501, f"LLM seam unavailable: {exc}")
                return
            job = {"text": text, "from_lang": src, "to_lang": dst}
            try:
                opts = {}
                if (body.get("model") or "").strip():
                    opts["model"] = body["model"].strip()
                provider = get_provider(body.get("provider"), **opts)
                reply = provider.generate(TRANSLATION_SYSTEM_PROMPT,
                                          build_translation_prompt(job),
                                          {"translation": job}).strip()
            except LLMError as exc:
                self._fail(exc.status, str(exc))
                return
            except Exception as exc:                   # noqa: BLE001
                self._fail(502, f"translation proposal failed: {exc}")
                return
            if not reply:
                self._fail(502, "the model answered with an empty translation")
                return
            self._json({"ok": True, "text": reply,
                        "provider": getattr(provider, "name", ""),
                        "model": getattr(provider, "model", "")})

        def _stratiminer(self, route, body):
            for need in ("em_data_sheets", "import_em_data"):
                if not hasattr(api, need):
                    self._fail(501, "StratiMiner unavailable — this s3dgraphy "
                                    "has no em_data surface (needs SM1)")
                    return

            if route == "/import-em-data":
                path = (body.get("path") or "").strip()
                if not path:
                    self._fail(400, "/import-em-data needs the 'path' of an "
                                    "em_data.xlsx")
                    return
                if not os.path.isfile(path):
                    self._fail(400, f"no such file: {path}")
                    return
                graph_id = (body.get("graph_id") or "").strip() or None
                # AUX-COMPLETE (2026-08-06): the AUX2 aux types that are NOT already
                # in em_data shape (emdb_xlsx / pyarchinit / source_list) carry a
                # `mapping` name — the s3Dgraphy registry mapping (DP-61) that turns
                # their sheet into nodes. When present, route through xlsx_to_graph
                # (MappedXLSXImporter, uuid on its own ids); otherwise read the
                # canonical em_data.xlsx (UnifiedXLSXImporter, uuid5). Same {doc}
                # shape either way, so the frontend injects the result as volatile
                # regardless of the source type.
                mapping = (body.get("mapping") or "").strip() or None
                try:
                    if mapping:
                        graph, warnings = api.xlsx_to_graph(
                            path, mapping_name=mapping,
                            graph_id=graph_id or "imported_graph")
                        stats = {"nodes_total": len(graph.nodes),
                                 "edges_total": len(graph.edges),
                                 "mapping": mapping}
                    else:
                        graph, warnings, stats = api.em_data_to_graph(
                            path, graph_id=graph_id)
                except ImportError as exc:
                    # pandas/openpyxl absent (a slimmed sidecar): the request was
                    # valid, this build cannot serve it. 501, never 500.
                    self._fail(501, f"em_data import needs pandas/openpyxl, "
                                    f"absent from this build: {exc}")
                    return
                except FileNotFoundError as exc:
                    self._fail(400, str(exc))
                    return
                except Exception as exc:
                    # A malformed workbook (or unknown mapping) is the user's file,
                    # not our bug — 400 with the importer's own message.
                    self._fail(400, f"could not read xlsx: {exc}")
                    return
                self._json({"ok": True, "stats": stats, "warnings": warnings,
                            "doc": api.graph_to_emjson(graph)})
                return

            folder = (body.get("folder") or "").strip()
            if not folder:
                self._fail(400, f"{route} needs a source 'folder'")
                return
            if not os.path.isdir(folder):
                self._fail(400, f"not a folder: {folder}")
                return

            try:
                spec = api.stratiminer_prompt(
                    language=(body.get("language") or "").strip() or None,
                    documents_folder=folder,
                    dosco_in_place=bool(body.get("dosco_in_place", True)),
                    ai_has_filesystem_access=bool(
                        body.get("ai_has_filesystem_access",
                                 route == "/stratiminer-prompt")),
                )
            except FileNotFoundError as exc:
                self._fail(501, f"the StratiMiner prompt template is missing "
                                f"from this s3dgraphy: {exc}")
                return

            if route == "/stratiminer-prompt":
                # Path B. The prompt goes to the user, who runs it where the
                # agent CAN read the folder. Nothing is sent anywhere from here.
                self._json({"ok": True, "prompt": spec,
                            "chars": len(spec), "folder": folder})
                return

            # Path A — the bridge does the model call itself.
            try:
                _here = str(pathlib.Path(__file__).resolve().parent)
                if _here not in sys.path:
                    sys.path.insert(0, _here)
                from llm_provider import (LLMError, STRATIMINER_SYSTEM_PROMPT,
                                          build_stratiminer_prompt,
                                          get_provider, model_for_task,
                                          parse_stratiminer_reply)
            except ImportError as exc:
                self._fail(501, f"LLM seam unavailable: {exc}")
                return

            # Resolved BEFORE the catalogue, so the file we are about to write is
            # the one we exclude from the sources.
            out_path = (body.get("out_path") or "").strip() or os.path.join(
                folder, "em_data.xlsx")
            catalog = self._stratiminer_catalog(
                folder, skip=(os.path.basename(out_path),))
            if not catalog["files"]:
                self._fail(400, f"no files to read in {folder}")
                return
            prompt = build_stratiminer_prompt(
                spec, catalog, body.get("instruction", "") or "")

            try:
                # Per-request model wins; otherwise the per-TASK default, which
                # for extraction is a frontier model rather than the prose
                # default (see llm_provider.TASK_MODELS).
                opts = {}
                chosen = ((body.get("model") or "").strip()
                          or model_for_task("stratiminer"))
                if chosen:
                    opts["model"] = chosen
                # A table is many rows; the prose default would truncate it.
                opts["max_tokens"] = int(body.get("max_tokens") or 16000)
                provider = get_provider(body.get("provider"), **opts)
                reply = provider.generate(
                    STRATIMINER_SYSTEM_PROMPT, prompt, catalog)
                sheets = parse_stratiminer_reply(reply)
            except LLMError as exc:
                self._fail(exc.status, str(exc))
                return
            except Exception as exc:
                self._fail(502, f"extraction failed: {exc}")
                return

            try:
                report = api.write_em_data(sheets, out_path)
            except ImportError as exc:
                self._fail(501, f"writing em_data.xlsx needs openpyxl, absent "
                                f"from this build: {exc}")
                return
            except Exception as exc:
                self._fail(502, f"could not write em_data.xlsx: {exc}")
                return

            # Name AND reason: "report.pdf" alone tells the user nothing about
            # whether to install an extra, fix a scan, or accept the gap.
            unread = [{"name": e["name"], "why": e.get("note", "not read")}
                      for e in catalog["files"] if not e.get("text")]
            self._json({
                "ok": True,
                "provider": provider.name,
                "model": getattr(provider, "model", ""),
                "xlsx_path": report["path"],
                "rows": report["rows"],
                # Two kinds of warning, kept apart: what the writer refused
                # (invented columns) and what the bridge could not read at all.
                "warnings": report["warnings"],
                "unread_files": unread,
                # So the UI can say "no PDF extractor in this build" once, rather
                # than the user inferring it from a suspiciously thin table.
                "pdf_text": catalog["pdf_text"],
                "extractor": catalog["extractor"],
                "sent": {"folder": folder,
                         "files": len(catalog["files"]),
                         "files_with_text": len(catalog["files"]) - len(unread),
                         "excludes": ["the graph", "credentials",
                                      "anything outside the named folder"]},
            })

        # Shared S3 object store (R2 + connective tissue): ingest a local file
        # into the SAME S3 store Heriverse provisions (config read from the S3_* env
        # by s3dgraphy.api), and presign an object key → a fetchable http_url.
        # Thin adapter over the api ops; 501 if the [s3] extra is absent (like
        # TTL without rdflib) or the op is missing (stale s3dgraphy). A small
        # per-process id→object_key cache lets /presign accept {id} across requests.
        def _s3(self, route, body):
            need = "ingest_s3_resource" if route == "/ingest-s3" \
                else "presign_s3_resource"
            if not hasattr(api, need):
                self._fail(501, "S3 ops unavailable — s3dgraphy is out of date")
                return
            try:
                if route == "/ingest-s3":
                    path = body.get("path", "")
                    if not path:
                        self._fail(400, "ingest-s3 needs a local file 'path'")
                        return
                    if not os.path.isfile(path):
                        self._fail(400, f"no such file: {path}")
                        return
                    # optional resource_id → "promote" keeps the resource's stable
                    # ID (same id whether FS or S3 — one ID space)
                    rid = body.get("resource_id") or None
                    res = api.ingest_s3_resource(path, resource_id=rid)
                    Handler._s3_keys[res["id"]] = res["object_key"]
                    payload = {"ok": True, **res}
                else:  # /presign
                    key = body.get("object_key")
                    if not key and body.get("id"):
                        key = Handler._s3_keys.get(body["id"])
                        if not key:
                            self._fail(404, "unknown id — ingest first, or pass object_key")
                            return
                    if not key:
                        self._fail(400, "presign needs 'object_key' (or a known 'id')")
                        return
                    expires = int(body.get("expires_seconds", 3600))
                    res = api.presign_s3_resource(key, expires_seconds=expires)
                    payload = {"ok": True, **res}
            except ImportError as exc:  # api.MissingDependency (boto3 SDK absent)
                self._fail(501,
                           f"S3 backend unavailable — the 's3' extra is not "
                           f"bundled ({exc})")
                return
            except Exception as exc:  # pragma: no cover — surface to the UI
                import traceback
                traceback.print_exc()
                self._fail(500, f"{route} failed: {exc}")
                return
            out = json.dumps(payload).encode()
            self.send_response(200)
            self._cors()
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(out)))
            self.end_headers()
            self.wfile.write(out)

        # DTC residency (R3): detach a DTC to a portable record, inject a record
        # into a graph (nodes tagged injected_by = temporary), or bake it in
        # (promote to persistent — e.g. for publication). Thin adapter over the
        # s3dgraphy.api DTC ops. detach is read-only; inject/bake mutate the loaded
        # graph, so they return the updated em.json alongside the result. 501 if
        # the op is unavailable (stale s3dgraphy).
        def _dtc(self, route, body):
            op = {"/detach-dtc": "detach_dtc", "/inject-dtc": "inject_dtc",
                  "/bake-dtc": "bake_dtc"}[route]
            if not hasattr(api, op):
                self._fail(501, "DTC ops unavailable — s3dgraphy is out of date")
                return
            doc = body.get("graph")
            if doc is None:
                self._fail(400, f"{route} needs the 'graph' (em.json)")
                return
            try:
                graph, warnings = api.load_emjson(doc)
                for w in warnings:
                    sys.stderr.write(f"  [bridge] warning: {w}\n")
                if route == "/detach-dtc":
                    pid = body.get("process_id")
                    if not pid:
                        self._fail(400, "detach-dtc needs a 'process_id'")
                        return
                    try:
                        record = api.detach_dtc(graph, pid)
                    except ValueError as exc:  # not a DTC process node
                        self._fail(404, str(exc))
                        return
                    payload = {"ok": True, "record": record}
                elif route == "/inject-dtc":
                    record = body.get("record")
                    if not isinstance(record, dict):
                        self._fail(400, "inject-dtc needs a DTC 'record'")
                        return
                    result = api.inject_dtc(graph, record)
                    # inject mutates the graph → return the updated em.json too
                    payload = {"ok": True, **result,
                               "graph": api.graph_to_emjson(graph)}
                else:  # /bake-dtc
                    injector_id = body.get("injector_id")
                    if not injector_id:
                        self._fail(400, "bake-dtc needs an 'injector_id'")
                        return
                    report = api.bake_dtc(graph, injector_id)
                    payload = {"ok": True, "report": report,
                               "graph": api.graph_to_emjson(graph)}
            except Exception as exc:  # pragma: no cover — surface to the UI
                import traceback
                traceback.print_exc()
                self._fail(500, f"{route} failed: {exc}")
                return
            out = json.dumps(payload).encode()
            self.send_response(200)
            self._cors()
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(out)))
            self.end_headers()
            self.wfile.write(out)

        # Resource layer (R0/R1/R5): a thin adapter over the s3dgraphy.api
        # resource ops. All three take/return JSON; the FS-index scan needs a
        # server-visible folder path. 501 if the active s3dgraphy predates the
        # resource layer (op missing).
        # ── 2D annotation → the paradata chain (the canvas's one call) ──────
        #
        # A bridge to the s3Dgraphy API and NOTHING more: the semantics of an
        # annotation — which nodes, which edges, the deterministic ids, the
        # promotion of a resource to a source — all live in
        # `s3dgraphy.annotation` and are tested there. This endpoint loads the
        # document, calls that one function, and answers with what appeared.
        #
        # It returns a DELTA (the new nodes and edges), not the whole document.
        # Sending the graph back would make the canvas replace its own store
        # wholesale, losing the layout and the undo history for a gesture that
        # added four nodes; with a delta the frontend inserts them the way it
        # inserts anything else, in one undo step.
        def _annotate(self, body):
            if not hasattr(api, "create_annotation_paradata"):
                self._fail(501, "annotation layer unavailable — s3dgraphy is out "
                                "of date (needs the 2D annotator semantics)")
                return
            doc = body.get("doc")
            if doc is None:
                self._fail(400, "annotate needs the current 'doc' (em.json)")
                return
            image_id = body.get("image_id") or ""
            region = body.get("region")
            if not image_id or not isinstance(region, dict):
                self._fail(400, "annotate needs an 'image_id' and a 'region' "
                                "{shape_kind, rect|points, page}")
                return
            interpretation = body.get("interpretation") or ""
            property_type = body.get("property_type") or ""
            if not property_type:
                self._fail(400, "annotate needs a 'property_type' — what is being "
                                "extracted is part of the annotation, not a default")
                return

            try:
                graph, warnings = api.load_emjson(doc)
            except Exception as exc:
                self._fail(400, f"em.json not readable: {exc}")
                return
            for w in warnings:
                sys.stderr.write(f"  [bridge] warning: {w}\n")

            before_nodes = {n.node_id for n in graph.nodes}
            before_edges = {getattr(e, "edge_id", None) for e in graph.edges}

            try:
                result = api.create_annotation_paradata(
                    graph, image_id, region,
                    interpretation=interpretation,
                    property_type=property_type,
                    target_unit_id=body.get("target_unit_id") or None,
                    author=body.get("author") or None,
                )
            except Exception as exc:
                # A region whose geometry cannot be read is a 400, not a 500: the
                # caller sent something the model refuses, and it should be told
                # WHAT rather than shown a traceback.
                self._fail(400, f"annotation refused: {exc}")
                return

            projected = api.graph_to_emjson(graph)
            nodes = [n for n in projected["graph"]["nodes"]
                     if n.get("id") not in before_nodes]
            edges = [e for e in projected["graph"]["edges"]
                     if e.get("id") not in before_edges]
            payload = result.as_dict() if hasattr(result, "as_dict") else dict(result)
            payload.update({"ok": True, "nodes": nodes, "edges": edges})
            self._json(payload)

        def _resources(self, route, body):
            op = {"/scan-resources": "shelf_resources",
                  "/list-resources": "list_resources",
                  "/resolve-resource": "resolve_resource"}[route]
            if not hasattr(api, op) or not hasattr(api, "scan_fs_resources"):
                self._fail(501, "resource layer unavailable — s3dgraphy is out of date")
                return
            try:
                if route == "/scan-resources":
                    folder = body.get("folder", "")
                    if not folder:
                        self._fail(400, "scan-resources needs a 'folder'")
                        return
                    shelf = api.shelf_resources(
                        body.get("doc"), folder,
                        graph_code=body.get("graph_code"))
                    payload = {"ok": True, "folder": folder, "shelf": shelf,
                               **_scan_notes(api, folder)}
                else:
                    doc = body.get("doc")
                    if doc is None:
                        self._fail(400, f"{route} needs the current 'doc' (em.json)")
                        return
                    graph, warnings = api.load_emjson(doc)
                    for w in warnings:
                        sys.stderr.write(f"  [bridge] warning: {w}\n")
                    if route == "/list-resources":
                        payload = {"ok": True, "resources": api.list_resources(graph)}
                    else:  # /resolve-resource
                        rid = body.get("resource_id", "")
                        if not rid:
                            self._fail(400, "resolve-resource needs a 'resource_id'")
                            return
                        payload = {"ok": True, "resource_id": rid,
                                   "location": api.resolve_resource(graph, rid)}
            except Exception as exc:  # pragma: no cover — surface to the UI
                import traceback
                traceback.print_exc()
                self._fail(500, f"{route} failed: {exc}")
                return
            out = json.dumps(payload).encode()
            self.send_response(200)
            self._cors()
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(out)))
            self.end_headers()
            self.wfile.write(out)

        # ── coordinate reprojection (G1) ─────────────────────────────────────
        # A thin adapter over s3Dgraphy's api.reproject / api.reproject_many.
        #
        # Why it is here at all: excavation coordinates are PROJECTED (a UTM zone,
        # a national grid) with an EPSG code, and the OSM map wants degrees. That
        # conversion needs PROJ, PROJ lives in pyproj, and pyproj is Python — so
        # the map asks, and nothing about datums gets reimplemented in TypeScript
        # where a wrong guess would put a site in the wrong hemisphere and look
        # authoritative doing it.
        #
        # Two shapes, one op: a single point, or a batch (a footprint is four
        # corners plus a centroid, and one transformer serves them all). 501 when
        # the [geo] extra is absent, which the map turns into an honest refusal.
        # DEV29 B8 · «Read a SHIFT.txt…»: the text of a SHIFT.txt
        # (`EPSG::3004 2355500 4617500 0`) → {epsg, shift_x, shift_y, shift_z},
        # read by s3Dgraphy's api.read_shift (dev29 A6) — the format has one
        # reader, and it is not in TypeScript. 501 when s3dgraphy predates it.
        def _read_shift(self, body):
            if not hasattr(api, "read_shift"):
                self._fail(501, "reading a SHIFT.txt needs s3dgraphy 1.6.0.dev29 (api.read_shift)")
                return
            text = body.get("text") if isinstance(body, dict) else None
            if not isinstance(text, str) or not text.strip():
                self._fail(400, "read-shift needs {text: <the SHIFT.txt content>}")
                return
            try:
                out = api.read_shift(text)
            except Exception as exc:  # noqa: BLE001 — the reader says why
                self._fail(400, f"not a SHIFT.txt: {exc}")
                return
            self._json(out)

        def _reproject(self, body):
            if not hasattr(api, "reproject_many"):
                self._fail(501, "reprojection unavailable — s3dgraphy is out of date")
                return
            try:
                epsg_source = int(body["epsg_source"])
            except (KeyError, TypeError, ValueError):
                self._fail(400, "reproject needs an integer 'epsg_source'")
                return
            epsg_target = body.get("epsg_target", 4326)
            try:
                epsg_target = int(epsg_target)
            except (TypeError, ValueError):
                self._fail(400, "'epsg_target' must be an integer EPSG code")
                return

            batch = body.get("points")
            if batch is None:
                if "x" not in body or "y" not in body:
                    self._fail(400, "reproject needs {x, y} or {points: [[x, y], …]}")
                    return
                try:
                    pts = [(float(body["x"]), float(body["y"]))]
                except (TypeError, ValueError):
                    self._fail(400, "'x' and 'y' must be numbers")
                    return
            else:
                if not isinstance(batch, list) or not batch:
                    self._fail(400, "'points' must be a non-empty list of [x, y]")
                    return
                if len(batch) > 512:
                    # A footprint is a handful of corners. A cap keeps one request
                    # from turning into a projection service by accident.
                    self._fail(400, "at most 512 points per request")
                    return
                try:
                    pts = [(float(p[0]), float(p[1])) for p in batch]
                except (TypeError, ValueError, IndexError):
                    self._fail(400, "each point must be a [x, y] pair of numbers")
                    return

            try:
                out = api.reproject_many(pts, epsg_source, epsg_target)
            except api.MissingDependency as exc:
                self._fail(501,
                           f"reprojection unavailable — the 'geo' extra (pyproj) "
                           f"is not bundled ({exc})")
                return
            except ValueError as exc:
                # An unknown EPSG or a point outside the frame's domain: the
                # client asked something impossible, and should hear which.
                self._fail(400, f"reproject failed: {exc}")
                return
            except Exception as exc:  # pragma: no cover — surface to the UI
                import traceback
                traceback.print_exc()
                self._fail(500, f"reproject failed: {exc}")
                return

            payload = {"ok": True, "epsg_source": epsg_source,
                       "epsg_target": epsg_target,
                       "points": [[x, y] for x, y in out]}
            if batch is None:
                # Single-point convenience: name the axes, so no caller has to
                # remember whether [0] was longitude (it is).
                x, y = out[0]
                if epsg_target == 4326:
                    payload["lon"], payload["lat"] = x, y
                else:
                    payload["x"], payload["y"] = x, y
            self._json(payload)

        # ── georeferencing a whole scene (G3) ────────────────────────────────
        # Where /reproject answers "this point in degrees", this answers "the
        # scene, posed": rotate by the graph's azimuth, add the origin, reproject.
        # The extent it rotates is either given by the caller or DERIVED from the
        # graph's own spatial proxies — never made up, so a graph with no geometry
        # gets `extent: null` and the map draws a marker and nothing else.
        def _georeference_scene(self, body):
            if not hasattr(api, "georeference_scene"):
                self._fail(501, "scene georeferencing unavailable — s3dgraphy is "
                                "out of date")
                return
            doc = body.get("doc")
            if doc is None:
                self._fail(400, "georeference-scene needs the current 'doc' (em.json)")
                return
            try:
                graph, warnings = api.load_emjson(doc)
            except Exception as exc:
                self._fail(400, f"em.json non leggibile: {exc}")
                return
            for w in warnings:
                sys.stderr.write(f"  [bridge] warning: {w}\n")

            epsg_target = body.get("epsg_target", 4326)
            try:
                epsg_target = int(epsg_target)
            except (TypeError, ValueError):
                self._fail(400, "'epsg_target' must be an integer EPSG code")
                return

            extent = None
            points = body.get("points_local")
            if points is None:
                # No explicit extent: derive one from the graph. The corners come
                # back in a documented winding (SW, SE, NE, NW) and the centroid
                # LAST, so the caller reads them positionally without a schema.
                extent = api.scene_extent(graph)
                if extent is None:
                    self._json({"ok": True, "extent": None, "points": [],
                                "hint": "il grafo non porta geometria (nessun "
                                        "SemanticShapeNode): niente impronta"})
                    return
                points = list(extent["corners"]) + [extent["centroid"]]
            if not isinstance(points, list) or not points:
                self._fail(400, "'points_local' must be a non-empty list of [x, y]")
                return
            if len(points) > 512:
                self._fail(400, "at most 512 points per request")
                return
            try:
                pts = [(float(p[0]), float(p[1])) for p in points]
            except (TypeError, ValueError, IndexError):
                self._fail(400, "each point must be a [x, y] pair of numbers")
                return

            try:
                out = api.georeference_scene(graph, pts, epsg_target=epsg_target)
            except api.MissingDependency as exc:
                self._fail(501,
                           f"reprojection unavailable — the 'geo' extra (pyproj) "
                           f"is not bundled ({exc})")
                return
            except ValueError as exc:
                self._fail(400, f"georeference-scene failed: {exc}")
                return
            except Exception as exc:  # pragma: no cover — surface to the UI
                import traceback
                traceback.print_exc()
                self._fail(500, f"georeference-scene failed: {exc}")
                return

            payload = {"ok": True, **out}
            if extent is not None:
                # The LOCAL extent travels too: the UI shows the scene's size in
                # metres, which degrees cannot state legibly.
                payload["extent"] = extent
                payload["centroid"] = out["points"][-1]
                payload["corners"] = out["points"][:-1]
            self._json(payload)

        # ── resource previews (N10) ──────────────────────────────────────────
        # Bytes for ONE resource's thumbnail, addressed by its STABLE ID.
        #
        # Why this exists at all: a browser cannot read a local file, and the
        # Shelf must not learn filesystem paths — the whole point of the resource
        # layer is that a resource is an id and a locator is an implementation
        # detail. So the id comes in, the bytes go out, and the path is never in
        # the response. What the page can address, it cannot enumerate: only ids
        # the folder manifest or the posted graph already own resolve at all.
        #
        # Two resolutions, mirroring the two ID spaces that are really one:
        #   · a scanned library/DosCo FOLDER — its `.em_resources_manifest.json`
        #     (the record s3Dgraphy R1 writes and EMTools R4 shares) maps id →
        #     rel_path. Read as the documented on-disk artefact it is, NOT by
        #     importing s3dgraphy internals: this handler stays a thin adapter.
        #     This is also how a HATTED Document previews — its node id IS the FS
        #     stable id, so adoption pays off here for free.
        #   · the GRAPH — `api.resolve_resource` (the resolver seam) for a
        #     LinkNode, which may answer with a local path, an http URL, or s3.
        #
        # Only images travel as bytes. Everything else answers with its type and
        # lets the UI draw a typed placeholder — a "preview" that shipped 40 MB of
        # point cloud to draw a grey box would be worse than the grey box.
        _PREVIEW_MAX_BYTES = 6 * 1024 * 1024
        _MANIFEST_NAME = ".em_resources_manifest.json"
        #: Longest edge of a generated thumbnail, in pixels (G2). 512 covers a
        #: retina 52-pixel chip and a larger card without a second size.
        _THUMB_PX = 512

        def _manifest_rel_path(self, folder, rid):
            """id → (abs_path, filename, resource_type) from the folder manifest,
            or None. The path is confined to the folder: a manifest is data, and
            data does not get to point outside its own directory."""
            mpath = os.path.join(folder, Handler._MANIFEST_NAME)
            if not os.path.isfile(mpath):
                return None
            try:
                with open(mpath, encoding="utf-8") as fh:
                    manifest = json.load(fh)
            except Exception:
                return None
            for entry in manifest.get("entries", []):
                if entry.get("id") != rid:
                    continue
                rel = entry.get("rel_path") or ""
                full = os.path.realpath(os.path.join(folder, rel))
                if not full.startswith(os.path.realpath(folder) + os.sep):
                    return None
                if not os.path.isfile(full):
                    return None
                return full, os.path.basename(full), entry.get("resource_type")
            return None

        def _resource_preview(self, body):
            import mimetypes

            rid = body.get("resource_id", "")
            if not rid:
                self._fail(400, "resource-preview needs a 'resource_id'")
                return
            max_bytes = int(body.get("max_bytes") or Handler._PREVIEW_MAX_BYTES)
            max_bytes = max(1024, min(max_bytes, 32 * 1024 * 1024))
            folder = body.get("folder") or ""
            payload = {"ok": True, "resource_id": rid}
            local = None

            try:
                if folder:
                    hit = self._manifest_rel_path(folder, rid)
                    if hit:
                        local, filename, res_type = hit
                        payload["filename"] = filename
                        if res_type:
                            payload["resource_type"] = res_type

                if local is None and body.get("doc") is not None:
                    if not hasattr(api, "resolve_resource"):
                        self._fail(501, "resource layer unavailable — s3dgraphy "
                                        "is out of date")
                        return
                    # A document the importer refuses is not a server error: it
                    # is one row that cannot show a thumbnail. Failing the whole
                    # request with a 500 would paint a red box over a picture.
                    try:
                        graph, warnings = api.load_emjson(body["doc"])
                    except Exception as exc:
                        payload["unresolved"] = True
                        payload["hint"] = f"em.json non leggibile dal bridge: {exc}"
                        self._json(payload)
                        return
                    for w in warnings:
                        sys.stderr.write(f"  [bridge] warning: {w}\n")
                    # DEV30 A1 · a DOCUMENT answers through the same seam
                    # (s3dgraphy dev30 reads its url as the locator): the bridge
                    # no longer reads a document's url by itself
                    loc = api.resolve_resource(graph, rid) or {}
                    kind, value = loc.get("kind"), loc.get("value") or ""
                    if kind == "http_url":
                        # Remote already: hand back the URL and let the browser
                        # fetch it — proxying bytes we do not have to touch would
                        # only add a hop and a copy.
                        payload["url"] = value
                        payload["filename"] = os.path.basename(
                            value.split("?")[0].rstrip("/"))
                        self._json(payload)
                        return
                    if kind == "s3_uri":
                        # MICRO-PT123 p.7 · the signed link of an s3:// address only
                        # when the page asks for it (Settings ▸ Advanced ▸ the old view
                        # of the object store, off): the node's address replaces it
                        url = self._presign_s3(value) if body.get("old_store") else None
                        if url:
                            payload["url"] = url
                        else:
                            payload["needs_presign"] = True
                        payload["filename"] = os.path.basename(value.rstrip("/"))
                        self._json(payload)
                        return
                    if kind in ("local_path", "file_uri") and value:
                        path = value[7:] if value.startswith("file://") else value
                        if not os.path.isfile(path) and folder:
                            # DEV29 B6 · «/DosCo/D.02.jpg» is a path of the
                            # STUDY'S folder, not of the disk. R1 (4 Oct 2026):
                            # read by s3dgraphy's ONE resolver, the same reading
                            # EMtools and StratiField make
                            try:
                                from s3dgraphy.resources.locate import local_candidates
                                from s3dgraphy.project_tree import (find_project_root,
                                                                    search_bases)
                                root = find_project_root(folder)
                                bases = (search_bases(root) if root else []) + [folder]
                                path = next((c for c in local_candidates(path, bases)
                                             if os.path.isfile(c)), path)
                            except ImportError:
                                path = _resolve_on_folder(path, folder) or path
                        if os.path.isfile(path):
                            local = path
                            payload["filename"] = os.path.basename(path)

                if local is None:
                    payload["unresolved"] = True
                    payload["hint"] = (
                        "l'id non risolve: se è una risorsa di cartella, fai "
                        "prima Scan; se è del grafo, controlla il locator."
                    )
                    self._json(payload)
                    return

                media, _ = mimetypes.guess_type(local)
                payload["media_type"] = media or "application/octet-stream"
                size = os.path.getsize(local)
                payload["bytes"] = size
                # C3 · a file whose bytes are all zeros is not «an image the
                # browser cannot decode»: it is an incomplete copy, and that is
                # what is said (measured: 22 of the 35 files of San Pietro's
                # DosCo begin with 4 KiB of zeros — the size is right, the
                # content is not there)
                if size:
                    with open(local, "rb") as fh:
                        head = fh.read(4096)
                    if not any(head):
                        payload["zeroed"] = True
                        payload["hint"] = ("the file's bytes are zeros: an incomplete "
                                           "copy (a cloud placeholder, an interrupted "
                                           "transfer) — copy it again from the original")
                        self._json(payload)
                        return
                thumb_px = int(body.get("thumb_px") or Handler._THUMB_PX)

                if (media or "").startswith("image/"):
                    # G2 — with Pillow, a real THUMBNAIL: the resize happens here
                    # and only the small image travels, so a 7 MB orthophoto costs
                    # a few tens of kB instead of 9 MB of base64. Without Pillow,
                    # exactly the previous behaviour.
                    thumb = self._thumbnail(local, thumb_px)
                    if thumb is not None:
                        raw, thumb_media, dims = thumb
                        payload["media_type"] = thumb_media
                        payload["thumbnail"] = True
                        payload["thumb_bytes"] = len(raw)
                        payload["dimensions"] = list(dims)
                        payload["data_url"] = (
                            f"data:{thumb_media};base64,"
                            + base64.b64encode(raw).decode("ascii"))
                        self._json(payload)
                        return
                    if size > max_bytes:
                        # No thumbnail and the file is big: the honest answer is
                        # the size, not a truncated image file that would decode to
                        # garbage. Two reasons land here and they are not the same
                        # thing — say which, or the hint sends the user to install
                        # something they already have.
                        payload["too_large"] = True
                        payload["hint"] = (
                            "il file non è decodificabile come immagine"
                            if self._has_pillow()
                            else "installa Pillow nel bridge per avere la "
                                 "miniatura di immagini grandi")
                        self._json(payload)
                        return
                    with open(local, "rb") as fh:
                        raw = fh.read()
                    payload["data_url"] = (
                        f"data:{payload['media_type']};base64,"
                        + base64.b64encode(raw).decode("ascii"))
                    self._json(payload)
                    return

                if (media or "") == "application/pdf":
                    # G2 — the first page, if a PDF engine happens to be present.
                    page = self._pdf_first_page(local, thumb_px)
                    if page is not None:
                        raw, page_media = page
                        payload["media_type"] = page_media
                        payload["thumbnail"] = True
                        payload["first_page"] = True
                        payload["thumb_bytes"] = len(raw)
                        payload["data_url"] = (
                            f"data:{page_media};base64,"
                            + base64.b64encode(raw).decode("ascii"))
                        self._json(payload)
                        return

                # Not an image (and no page raster): the type is the preview.
                payload["no_inline"] = True
            except Exception as exc:  # pragma: no cover — surface to the UI
                import traceback
                traceback.print_exc()
                self._fail(500, f"resource-preview failed: {exc}")
                return
            self._json(payload)

        # ── thumbnails from OPTIONAL engines (G2) ─────────────────────────────
        # Both of these return None when their library is absent, and the caller
        # falls back to exactly what it did before. That is the whole contract: a
        # bridge without Pillow behaves like yesterday's bridge, and one with it
        # moves LESS data — which is the unusual and pleasant part. A 7 MB
        # orthophoto used to be refused as "too large"; now it arrives as a ~40 kB
        # JPEG, so adding the dependency reduces bandwidth instead of adding a
        # feature at a cost.
        @staticmethod
        def _has_pillow():
            try:
                import PIL  # noqa: F401
                return True
            except ImportError:
                return False

        def _thumbnail(self, path, max_px):
            """(bytes, media_type, (w, h)) downscaled with Pillow, or None."""
            try:
                from PIL import Image, ImageOps
            except ImportError:
                return None
            try:
                import io
                with Image.open(path) as im:
                    # EXIF orientation applied: a portrait photo from a camera is
                    # stored landscape with a flag, and ignoring it shows every
                    # field photo on its side.
                    im = ImageOps.exif_transpose(im)
                    im.thumbnail((max_px, max_px))
                    dims = im.size
                    buf = io.BytesIO()
                    # Alpha survives as PNG; everything else becomes JPEG, which
                    # for a photographic thumbnail is several times smaller.
                    if im.mode in ("RGBA", "LA", "P"):
                        im.convert("RGBA").save(buf, format="PNG", optimize=True)
                        return buf.getvalue(), "image/png", dims
                    im.convert("RGB").save(buf, format="JPEG", quality=82,
                                           optimize=True)
                    return buf.getvalue(), "image/jpeg", dims
            except Exception as exc:
                # A file Pillow cannot decode (a TIFF variant, a truncated scan)
                # is not an error here: the caller draws a typed placeholder.
                sys.stderr.write(f"  [bridge] thumbnail failed: {exc}\n")
                return None

        def _pdf_first_page(self, path, max_px):
            """(bytes, media_type) raster of page 1, or None when no engine is
            installed. PyMuPDF is tried first (one call), then pdf2image."""
            try:
                import fitz  # PyMuPDF
            except ImportError:
                fitz = None
            if fitz is not None:
                try:
                    import io
                    with fitz.open(path) as doc:
                        if not doc.page_count:
                            return None
                        page = doc.load_page(0)
                        rect = page.rect
                        longest = max(rect.width, rect.height) or 1
                        zoom = min(2.0, max_px / longest)
                        pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom))
                        return pix.tobytes("png"), "image/png"
                except Exception as exc:
                    sys.stderr.write(f"  [bridge] pdf first page failed: {exc}\n")
                    return None
            return None

        def _presign_s3(self, s3_uri):
            """s3://bucket/key → a temporary http URL, or None when the S3
            extra is not bundled / the store is unreachable. Best effort: a
            missing signature is a placeholder, not an error."""
            if not hasattr(api, "presign_s3_resource"):
                return None
            rest = s3_uri[5:] if s3_uri.startswith("s3://") else s3_uri
            key = rest.split("/", 1)[1] if "/" in rest else ""
            if not key:
                return None
            try:
                return api.presign_s3_resource(key, expires_seconds=3600).get(
                    "http_url")
            except Exception:
                return None

        # em.json (JSON body) → GraphML (yEd), downloadable
        # No EMStudio gesture calls this any more (GraphML deprecated 4 Oct 2026); kept for a possible explicit compatibility export, to be decided.
        def _export_graphml(self, raw):
            try:
                doc = json.loads(raw.decode("utf-8"))
            except Exception as exc:
                self._fail(400, f"invalid JSON body: {exc}")
                return
            try:
                graph, warnings = api.load_emjson(doc)
                for w in warnings:
                    sys.stderr.write(f"  [bridge] warning: {w}\n")
                # MICRO-PT144 (EXT2) · what GraphML did not carry, said by the library
                graphml, report = api.graph_to_graphml_with_report(graph)
                graphml = graphml.encode("utf-8")
            except Exception as exc:  # pragma: no cover — surface to the UI
                import traceback
                traceback.print_exc()
                self._fail(500, f"export failed: {exc}")
                return

            gid = (doc.get("graph") or {}).get("graph_id") or "graph"
            filename = f"{gid}.graphml".replace("/", "_")
            self.send_response(200)
            self._cors()
            self.send_header("Content-Type", "application/xml")
            self.send_header(
                "Content-Disposition", f'attachment; filename="{filename}"')
            self.send_header("X-EM-Export-Report", _export_report_header(report))
            self.send_header("Content-Length", str(len(graphml)))
            self.end_headers()
            self.wfile.write(graphml)

        # em.json (JSON body) + ?format=latex|docx|html → the narrative, rendered.
        #
        # DP-79 P1 · one route, three formats, because they are three renderings
        # of ONE bake (`api.bake_narrative`): the moment they became three routes
        # somebody would add a fourth traversal of the graph and the formats
        # would start disagreeing about what the narrative said.
        #
        # Invariant 2 holds here as everywhere: the exporters live in s3Dgraphy
        # and this is transport. Nothing about a narrative is decided in the
        # bridge, and nothing is re-stamped — the truth stays in the
        # NarrativeNode, and an export is a reading of it.
        FORMATS = {
            "latex": ("application/x-tex", "tex"),
            "docx": ("application/vnd.openxmlformats-officedocument"
                     ".wordprocessingml.document", "docx"),
            "html": ("text/html; charset=utf-8", "html"),
            # DP-79 P4 · the fourth rendering, and the only LIVE one: the
            # notebook holds the QUESTIONS and the reader runs them. Same
            # route, because it is the same NarrativeNode read a fourth way.
            "ipynb": ("application/x-ipynb+json", "ipynb"),
        }

        # ── the figures a CLIENT rendered, converted for the format ──────
        #
        # The client renders SVG (its layout engine drew the matrix; ours would be
        # a second engine that drifts — see s3dgraphy.narrative.bake.figure_key).
        # What each format can EMBED differs, so the conversion happens here, in
        # the transport, and s3Dgraphy stays pure:
        #
        #   html   · SVG as-is (a data URI in one file)
        #   ipynb  · SVG as-is (inline in a markdown cell)
        #   docx   · PNG — python-docx embeds raster only
        #   latex  · PDF — `\includegraphics` under pdflatex takes PDF/PNG/JPG
        #
        # Rasterising needs a library, and this one is OPTIONAL by the same rule
        # as rdflib/pyproj: `cairosvg` when it is there, the `inkscape`/
        # `rsvg-convert` binary when it is not, and otherwise the figure is simply
        # not supplied — which the exporters already degrade to a placeholder,
        # per figure. An export never fails over a picture.
        def _convert_svg(self, svg, target):
            """SVG text → bytes in `target` ("svg" | "png" | "pdf"), or None."""
            data = svg.encode("utf-8") if isinstance(svg, str) else bytes(svg)
            if target == "svg":
                return data
            # cairosvg first, and EVERY way it can be unusable is the same answer:
            # try the next converter. Measured on this machine — the import itself
            # raises `OSError: no library called "cairo-2" was found` when the
            # wheel is installed and the native libcairo is not on the loader's
            # path (Homebrew's cairo present, a non-Homebrew python looking
            # elsewhere). Treating that as fatal skipped the fallback and lost the
            # figures on a machine that had inkscape sitting right there.
            try:
                import cairosvg  # type: ignore
            except Exception as exc:              # ImportError, OSError, anything
                if not getattr(self.server, "_cairo_noted", False):
                    why = f"{type(exc).__name__}: {str(exc).splitlines()[0]}"
                    sys.stderr.write(f"  [bridge] cairosvg unusable ({why}) — "
                                     f"trying a system converter\n")
                    try:
                        self.server._cairo_noted = True
                    except Exception:
                        pass
            else:
                try:
                    if target == "png":
                        return cairosvg.svg2png(bytestring=data)
                    return cairosvg.svg2pdf(bytestring=data)
                except Exception as exc:
                    sys.stderr.write(
                        f"  [bridge] cairosvg failed on a figure ({exc}) — "
                        f"trying a system converter\n")
            # cairosvg absent or unusable: a system converter, if there is one
            import shutil
            import subprocess
            import tempfile
            for tool in ("rsvg-convert", "inkscape"):
                binary = shutil.which(tool)
                if not binary:
                    continue
                with tempfile.TemporaryDirectory() as tmp:
                    src = os.path.join(tmp, "figure.svg")
                    out = os.path.join(tmp, f"figure.{target}")
                    with open(src, "wb") as fh:
                        fh.write(data)
                    argv = ([binary, "-f", target, "-o", out, src]
                            if tool == "rsvg-convert"
                            else [binary, src, f"--export-filename={out}"])
                    try:
                        import em_optimize as _O   # never a fork (MICRO-BLENDER-SIDECAR)
                        subprocess.run(_O.child_argv(argv), check=True, capture_output=True,
                                       timeout=60, **_O.popen_kw())
                        with open(out, "rb") as fh:
                            return fh.read()
                    except Exception as exc:
                        sys.stderr.write(
                            f"  [bridge] {tool} failed on a figure: {exc}\n")
                        return None
            sys.stderr.write(
                "  [bridge] no SVG converter (pip install cairosvg, or install "
                "rsvg-convert/inkscape): the figures stay placeholders\n")
            return None

        def _figures_for(self, body, target):
            """`{key: bytes}` in `target`'s format, from the client's SVGs.

            A figure that will not convert is DROPPED rather than faked: the
            exporters fall back to the placeholder for that block, so the reader
            sees a caption and a note instead of a broken image.
            """
            raw = (body.get("figures") if isinstance(body, dict) else None) or {}
            if not isinstance(raw, dict):
                return {}
            out = {}
            for key, svg in raw.items():
                if not isinstance(svg, str) or not svg.strip():
                    continue
                converted = self._convert_svg(svg, target)
                if converted:
                    out[str(key)] = converted
            if raw and not out:
                sys.stderr.write(
                    f"  [bridge] {len(raw)} figure(s) offered, none converted to "
                    f"{target}: exporting with placeholders\n")
            return out

        def _export_narrative(self, raw, query):
            fmt = (query.get("format") or ["html"])[0].lower()
            if fmt not in self.FORMATS:
                self._fail(400, f"unknown format {fmt!r} — "
                                f"expected one of {', '.join(self.FORMATS)}")
                return
            try:
                body = json.loads(raw.decode("utf-8"))
            except Exception as exc:
                self._fail(400, f"invalid JSON body: {exc}")
                return
            doc = body.get("doc") if isinstance(body, dict) and "doc" in body else body
            narrative_id = (body.get("narrative_id")
                            if isinstance(body, dict) else "") or ""
            # WHAT NO PERSON VALIDATED IS NOT PRINTED (E.D., 29 set 2026): left
            # out by s3Dgraphy unless the caller forces it in, for THIS export
            # only — a choice made in the dialog, never a setting that stays.
            force = bool(body.get("include_unvalidated")) if isinstance(body, dict) else False
            try:
                graph, warnings = api.load_emjson(doc)
                for w in warnings:
                    sys.stderr.write(f"  [bridge] warning: {w}\n")
                if not narrative_id:
                    # No id given: if the graph holds exactly ONE narrative that
                    # is unambiguous, and asking the user to name it would be
                    # ceremony. More than one and we refuse rather than guess —
                    # exporting the wrong story is worse than an error.
                    found = [n.node_id for n in graph.nodes
                             if getattr(n, "node_type", "") == "narrative"]
                    if len(found) == 1:
                        narrative_id = found[0]
                    elif not found:
                        self._fail(404, "this graph holds no narrative to export")
                        return
                    else:
                        self._fail(400, "this graph holds several narratives — "
                                        "say which one (narrative_id)")
                        return
                # A format normally answers with its own mime/suffix; LaTeX
                # WITH figures answers with a ZIP instead (see below), so the two
                # are variables rather than a lookup at the end.
                mime_override = ""
                suffix_override = ""
                if fmt == "latex":
                    # `?fragment=1` asks for the BODY, to \input{} into one's own
                    # preamble. The default is a COMPLETE document, because the
                    # default has to compile: a .tex that opens as "Missing
                    # \begin{document}" is not an export of anything (measured on
                    # 20 Aug 2026, next to an HTML export that opened fine).
                    fragment = (query.get("fragment") or ["0"])[0].lower() in (
                        "1", "true", "yes", "on")
                    figures = self._figures_for(body, "pdf")
                    parts = api.export_narrative_latex(
                        graph, narrative_id, fragment=fragment, figures=figures,
                        figure_suffix=".pdf", include_unvalidated=force)
                    tex = parts.get("tex", "")
                    bib = parts.get("bib", "")
                    if figures:
                        # THE ONE FORMAT THAT CANNOT BE A SINGLE FILE. A `.tex`
                        # references its images, so with figures the answer is a
                        # ZIP: main.tex + main.bib + fig/*.pdf, laid out exactly
                        # as the `\includegraphics{fig/…}` paths expect. Said in
                        # the UI too ("LaTeX + figure (.zip)"), because a
                        # download that changes kind without saying so is a
                        # download somebody unzips by accident.
                        from s3dgraphy.exporter.latex_exporter import figure_file
                        buffer = io.BytesIO()
                        with zipfile.ZipFile(buffer, "w",
                                             zipfile.ZIP_DEFLATED) as zf:
                            zf.writestr("main.tex", tex)
                            if bib:
                                zf.writestr("main.bib", bib)
                            for key, data in figures.items():
                                view, _, ref = str(key).partition(":")
                                zf.writestr(figure_file(view, ref, ".pdf"), data)
                        payload = buffer.getvalue()
                        mime_override = "application/zip"
                        suffix_override = "zip"
                        bib = ""            # it is in the archive
                    else:
                        payload = tex.encode("utf-8")
                elif fmt == "docx":
                    payload = api.export_narrative_docx(
                        graph, narrative_id,
                        figures=self._figures_for(body, "png"),
                        figure_suffix=".png", include_unvalidated=force)
                    bib = ""
                elif fmt == "ipynb":
                    # `emjson_url` goes into the loader cell so the notebook can
                    # fetch the study rather than carry it. Passed by the caller
                    # when it knows one (the Catalog's /emjson); otherwise the
                    # cell names a local file and the reader edits one line.
                    payload = api.export_narrative_ipynb(
                        graph, narrative_id,
                        emjson_url=(body.get("emjson_url")
                                    if isinstance(body, dict) else None),
                        # SVG as-is: a notebook is one file, and an .ipynb whose
                        # figures live in a sibling folder arrives broken the
                        # first time somebody emails it
                        figures=self._figures_for(body, "svg"),
                        figure_suffix=".svg",
                        include_unvalidated=force,
                    ).encode("utf-8")
                    bib = ""
                else:
                    payload = api.export_narrative_html(
                        graph, narrative_id,
                        figures=self._figures_for(body, "svg"),
                        figure_suffix=".svg",
                        include_unvalidated=force).encode("utf-8")
                    bib = ""
            except KeyError:
                self._fail(404, f"no narrative {narrative_id!r} in this graph")
                return
            except ImportError as exc:
                # python-docx missing: a 501 rather than a 500, because the
                # request was fine and this build simply cannot do that one.
                self._fail(501, f"{fmt} export unavailable in this build ({exc})")
                return
            except Exception as exc:  # pragma: no cover — surface to the UI
                import traceback
                traceback.print_exc()
                self._fail(500, f"narrative export failed: {exc}")
                return

            mime, suffix = self.FORMATS[fmt]
            mime = mime_override or mime
            suffix = suffix_override or suffix
            safe = "".join(c if c.isalnum() or c in "-_" else "_"
                           for c in (narrative_id or "narrative"))
            self.send_response(200)
            self._cors()
            self.send_header("Content-Type", mime)
            self.send_header(
                "Content-Disposition", f'attachment; filename="{safe}.{suffix}"')
            # The .bib travels in a header rather than a second request: a
            # citation file that has to be fetched separately is a citation file
            # somebody forgets to fetch.
            if bib:
                self.send_header("X-EM-Bib", base64.b64encode(
                    bib.encode("utf-8")).decode("ascii"))
                self.send_header("Access-Control-Expose-Headers", "X-EM-Bib")
            # …and how many paragraphs stayed out, so the UI can say it after
            # the fact too (the dialog said it before)
            try:
                excluded = 0 if force else len(api.narrative_unvalidated(graph, narrative_id))
            except Exception:
                excluded = 0
            self.send_header("X-EM-Excluded", str(excluded))
            # CATENA · the NODES the bake left out (baked.excluded_nodes: the
            # rows of api.unvalidated_ai), 0 when forced in
            try:
                excluded_nodes = 0 if force else len(api.unvalidated_ai(graph))
            except Exception:
                excluded_nodes = 0
            self.send_header("X-EM-Excluded-Nodes", str(excluded_nodes))
            self.send_header("Access-Control-Expose-Headers",
                             "X-EM-Bib, X-EM-Excluded, X-EM-Excluded-Nodes")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

        # em.json (JSON body) → Turtle (RDF/CIDOC projection), downloadable.
        # rdflib is imported lazily: the sidecar still starts and serves GraphML
        # even if rdflib was not bundled — TTL then fails with a clear 501.
        # The propagated chronology, computed on request (MICRO-cronologia,
        # E.D. 29 set 2026). It is DERIVED state: the document sends itself, the
        # bridge answers with the map, and the map lives in the client's memory.
        # Nothing is written into the document, ever: the provenance of a
        # propagated date is the stratigraphic relation it travels along, which
        # the document already holds (E.D., «cronologia calcolata implicita»).
        def _chronology(self, raw):
            try:
                doc = json.loads(raw.decode("utf-8"))
            except Exception as exc:
                self._fail(400, f"invalid JSON body: {exc}")
                return
            if not hasattr(api, "chronology"):
                self._fail(501, "this s3dgraphy has no `chronology` on its access "
                                "API — point the bridge at a newer s3Dgraphy")
                return
            try:
                graph, warnings = api.load_emjson(doc)
                for w in warnings:
                    sys.stderr.write(f"  [bridge] warning: {w}\n")
                out = api.chronology(graph)
            except Exception as exc:  # pragma: no cover — surface to the UI
                import traceback
                traceback.print_exc()
                self._fail(500, f"chronology failed: {exc}")
                return
            self._json(out)

        def _obliteration(self, raw):
            """MICRO-LG6 · ``{doc, unit}`` → ``{unit, diary, hints}``: the
            DIARY of obliteration of one unit — s3Dgraphy's
            ``obliteration_windows`` (its own windows, the ones INHERITED from
            its containers with their origin and paradata, the members a
            container's window does not reach, conflicts; between the windows
            nothing is said) — and its HINTS of coherence
            (``obliteration_hints``: the physical cover as information, never
            a state). Computed here, never written; the Inspector draws it.
            The old route /visibility (MICRO-LG5) answers the same."""
            try:
                body = json.loads(raw.decode("utf-8"))
            except Exception as exc:
                self._fail(400, f"invalid JSON body: {exc}")
                return
            try:
                from s3dgraphy import obliteration as _ob
            except Exception:  # noqa: BLE001
                _ob = None
            if _ob is None or not hasattr(_ob, "obliteration_hints"):
                self._fail(501, "this s3dgraphy has no obliteration (MICRO-LG6) — "
                                "point the bridge at a newer s3Dgraphy")
                return
            unit = str(body.get("unit") or "")
            try:
                graph, warnings = api.load_emjson(body.get("doc") or {})
                for w in warnings:
                    sys.stderr.write(f"  [bridge] warning: {w}\n")
                if graph.find_node_by_id(unit) is None:
                    self._fail(404, f"no node {unit!r} in the document")
                    return
                chron = graph.chronology()
                diary = _ob.obliteration_windows(graph, unit, chronology=chron)
                hints = _ob.obliteration_hints(graph, chronology=chron, units=[unit])
            except Exception as exc:  # pragma: no cover — surface to the UI
                import traceback
                traceback.print_exc()
                self._fail(500, f"obliteration failed: {exc}")
                return
            self._json({"unit": unit, "diary": diary, "hints": hints})

        def _client_gone(self):
            """MICRO-PT119 · the page that asked has gone (its tab closed, the
            request cancelled): the socket reads as closed. A page has sent its
            whole request already, so nothing readable but the end."""
            try:
                import select as _select
                import socket as _socket
                ready, _w, _x = _select.select([self.connection], [], [], 0)
                if not ready:
                    return False
                return self.connection.recv(1, _socket.MSG_PEEK) == b""
            except (BlockingIOError, InterruptedError):
                return False
            except OSError:
                return True

        def _shared_work(self, key, compute):
            """MICRO-PT119 · ``compute()`` → ``(status, payload)``, done ONCE for
            the pages asking the same thing at the same time and reused for
            ``_SHARED_KEEP_S`` seconds; None when this page has gone (nothing is
            started for it, nothing waited for)."""
            with _SHARED_LOCK:
                now = time.time()
                for k in [k for k, v in _SHARED_WORK.items()
                          if v["result"] is not None and now - v["at"] > _SHARED_KEEP_S]:
                    del _SHARED_WORK[k]
                w = _SHARED_WORK.get(key)
                lead = w is None
                if lead:
                    w = _SHARED_WORK[key] = {"ev": threading.Event(), "result": None, "at": now}
            if lead:
                # its turn, checking all the while that somebody still waits
                while not _SHARED_SLOT.acquire(timeout=0.25):
                    if self._client_gone():
                        break
                else:
                    if not self._client_gone():
                        result = (500, {"ok": False, "error": "proxy status failed"})
                        try:
                            result = compute()
                        finally:
                            _SHARED_SLOT.release()
                            with _SHARED_LOCK:
                                w["result"], w["at"] = result, time.time()
                                if result[0] != 200:
                                    _SHARED_WORK.pop(key, None)   # a failure is not kept
                            w["ev"].set()
                        return result
                    _SHARED_SLOT.release()
                with _SHARED_LOCK:
                    _SHARED_WORK.pop(key, None)
                w["ev"].set()
                return None
            while not w["ev"].wait(0.5):
                if self._client_gone():
                    return None
            if w["result"] is None:          # its first asker went before starting
                return self._shared_work(key, compute)
            return w["result"]

        def _answer_if_here(self, status, payload):
            """the answer, unless the page has gone (no BrokenPipeError in the log)"""
            if self._client_gone():
                return
            try:
                self._json(payload, status)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def _proxy_status(self, raw):
            """MICRO-LG12 · the PROXY NOT DRAWN YET (s3Dgraphy
            ``proxy_status``). ``{doc, base?, mode, unit?, units?, provider?,
            model?, date?, lang?, instruction?}``:

            * ``mode: "list"`` → ``{to_draw, hints}`` — the units to draw
              (the drawable first, by the strength of their sources), those
              not drawn by choice, the hints of coherence;
            * ``mode: "unit"`` → ``{status}`` of one unit;
            * ``mode: "scout"`` → the DETERMINISTIC scouting: the documents
              the unit's extractors cite, the models of its epochs whose
              footprint meets the area of its neighbours (read from the
              proxies and models beside ``base``, inside the served roots);
            * ``mode: "ai"`` → the AI scouting: the briefing (the units, their
              texts, the deterministic candidates, the documents and models
              — no path, no functional unit) to the model the Narrative's
              drafts use (``llm_provider``); its reply read by
              ``parse_ai_reply``. 501 = no key.

            Nothing is written: a proposal enters the graph when a person
            accepts it, in the page (one undo step, with its paradata)."""
            try:
                body = json.loads(raw.decode("utf-8")) if raw else {}
            except Exception as exc:
                self._fail(400, f"invalid JSON body: {exc}")
                return
            try:
                from s3dgraphy import proxy_status as _ps
            except Exception:  # noqa: BLE001
                self._fail(501, "this s3dgraphy has no proxy_status (MICRO-LG12) — "
                                "point the bridge at a newer s3Dgraphy")
                return
            mode = str(body.get("mode") or "list")
            base = body.get("base")
            doc_dir = os.path.dirname(str(base)) if isinstance(base, str) and base else None
            if doc_dir:
                doc_dir = self._geo_inside(doc_dir)
            units = body.get("units") if isinstance(body.get("units"), list) and body.get("units") else None
            if mode not in ("unit", "list", "scout", "ai"):
                self._fail(400, f"unknown mode {mode!r}")
                return
            # MICRO-PT119 · the deterministic modes: one computation for the
            # pages asking the same, reused a while, never for a page gone
            # (measured: six closed pages cost six scoutings, 51 s of CPU)
            if mode in ("unit", "list", "scout"):
                def _work():
                    try:
                        graph, warnings = api.load_emjson(body.get("doc") or {})
                        for w in warnings:
                            sys.stderr.write(f"  [bridge] warning: {w}\n")
                        if mode == "unit":
                            unit = str(body.get("unit") or "")
                            if graph.find_node_by_id(unit) is None:
                                return 404, {"ok": False, "error": f"no node {unit!r} in the document"}
                            return 200, {"ok": True, "status": _ps.status(graph, unit, doc_dir=doc_dir)}
                        if mode == "list":
                            return 200, {"ok": True, "to_draw": _ps.to_draw(graph, doc_dir=doc_dir, units=units),
                                         "hints": _ps.hints(graph, doc_dir=doc_dir)}
                        det = _ps.scout_deterministic(graph, units=units, doc_dir=doc_dir,
                                                      inside=self._geo_inside)
                        return 200, {"ok": True, "mode": "scout", **det}
                    except Exception as exc:  # pragma: no cover — surface to the UI
                        import traceback
                        traceback.print_exc()
                        return 500, {"ok": False, "error": f"proxy status failed: {exc}"}
                key = hashlib.sha256(b"proxy-status\0" + raw).hexdigest()
                got = self._shared_work(key, _work)
                if got is not None:
                    self._answer_if_here(*got)
                return
            try:
                graph, warnings = api.load_emjson(body.get("doc") or {})
                for w in warnings:
                    sys.stderr.write(f"  [bridge] warning: {w}\n")
                det = _ps.scout_deterministic(graph, units=units, doc_dir=doc_dir,
                                              inside=self._geo_inside)
            except Exception as exc:  # pragma: no cover — surface to the UI
                import traceback
                traceback.print_exc()
                self._fail(500, f"proxy status failed: {exc}")
                return
            # MICRO-PT119 · nobody is waiting for the model's answer any more:
            # nothing is asked (nor paid)
            if self._client_gone():
                return
            try:
                from llm_provider import LLMError, get_provider
            except ImportError as exc:
                self._fail(501, f"LLM seam unavailable: {exc}")
                return
            lang = "it" if str(body.get("lang") or "en").lower().startswith("it") else "en"
            context = _ps.ai_context(graph, units=units, deterministic=det, lang=lang)
            prompt = _ps.build_ai_prompt(context, str(body.get("instruction") or ""))
            try:
                opts = {"max_tokens": 4000}
                if str(body.get("model") or "").strip():
                    opts["model"] = str(body["model"]).strip()
                try:
                    provider = get_provider(body.get("provider"), **opts)
                except TypeError:
                    provider = get_provider(body.get("provider"))
                text = provider.generate(_ps.AI_SYSTEM_PROMPT, prompt, context)
            except LLMError as exc:
                self._json({"ok": False, "error": str(exc),
                            **({"consent": exc.consent} if getattr(exc, "consent", None) else {})}, exc.status)
                return
            except Exception as exc:  # noqa: BLE001
                self._json({"ok": False, "error": f"the model failed: {exc}"}, 502)
                return
            model = getattr(provider, "model", "") or provider.name
            try:
                read = _ps.parse_ai_reply(graph, text, model=model,
                                          date=str(body.get("date") or "") or None)
            except ValueError as exc:
                self._json({"ok": False, "error": f"the model's reply could not be read: {exc}"}, 502)
                return
            self._json({"ok": True, "mode": "ai", "provider": provider.name, "model": model,
                        "scope": context["scope"],
                        "sent": {"units": len(context["units"]), "documents": len(context["documents"]),
                                 "models": len(context["models"]),
                                 "deterministic": len(det["proposals"])},
                        **read})

        def _geometry_proxies(self, raw):
            """P1 · ``{doc, items: [{unit_id, url, points?, document_id?, semantic?}]}`` → ``{nodes, edges}``: the
            nodes and edges `create_geometry_proxy` adds, as em.json, for the
            editor to merge (`addSubgraph`). Nothing of the chain is written in
            TypeScript: the ids are the library's (uuid5 of unit and payload)."""
            try:
                body = json.loads(raw.decode("utf-8"))
            except Exception as exc:
                self._fail(400, f"invalid JSON body: {exc}")
                return
            try:
                graph, _warnings = api.load_emjson(body.get("doc") or {})
                before_n = {n.node_id for n in graph.nodes}
                before_e = {e.edge_id for e in graph.edges}
                done, warnings, paradata = [], [], []
                semantic, updated_ids = [], set()
                for item in body.get("items") or []:
                    uid, url = str(item.get("unit_id") or ""), str(item.get("url") or "")
                    if not uid or not url:
                        continue
                    out = api.create_geometry_proxy(graph, uid, {"url": url})
                    warnings.extend(getattr(out, "warnings", []) or [])
                    done.append(uid)
                    # MICRO-PX1 · a proxy drawn from points («Muro da pianta»): its
                    # paradata, the chain EM Tools' Proxy Box writes — one extractor
                    # per point from the document it fell on, a combiner, the unit's
                    # «Proxy Geometry» — written by the library (`proxy_from_points`)
                    points = item.get("points")
                    # MICRO-PX1c · the proxy's document: the proxy as a whole extracted
                    # from it (one extractor when no point reads it); a point's
                    # annotation travels as its `description`
                    doc_id = item.get("document_id") or None
                    # MICRO-PT14 · the extractors a drawing tool snapped to: combined, not written again
                    cited = [str(x) for x in item.get("cited_extractors") or [] if x]
                    if points or doc_id or cited:
                        if not hasattr(api, "proxy_from_points"):
                            raise RuntimeError("this s3dgraphy has no `proxy_from_points` (MICRO-PX1): "
                                               "point the bridge at a newer s3Dgraphy")
                        kw = {}
                        if doc_id:
                            import inspect
                            if "document_id" not in inspect.signature(api.proxy_from_points).parameters:
                                raise RuntimeError("this s3dgraphy's `proxy_from_points` has no document_id (MICRO-PX1c): "
                                                   "point the bridge at a newer s3Dgraphy")
                            kw = {"document_id": str(doc_id),
                                  "document_extractor_name": item.get("document_extractor_name") or None,
                                  "document_extractor_description": item.get("document_extractor_description") or None}
                            # MICRO-PX3 · an areal («Annota superficie»): the extractor of the whole
                            # surface with its point_type, attributes and place (the contour)
                            if isinstance(item.get("document_reading"), dict):
                                if "document_reading" not in inspect.signature(api.proxy_from_points).parameters:
                                    raise RuntimeError("this s3dgraphy's `proxy_from_points` has no document_reading (MICRO-PX3): "
                                                       "point the bridge at a newer s3Dgraphy")
                                kw["document_reading"] = item["document_reading"]
                        if cited:
                            import inspect
                            if "cited_extractors" not in inspect.signature(api.proxy_from_points).parameters:
                                raise RuntimeError("this s3dgraphy's `proxy_from_points` has no cited_extractors (MICRO-PT14): "
                                                   "point the bridge at a newer s3Dgraphy")
                            kw["cited_extractors"] = cited
                        # MICRO-PT130 · the measures of the object the proxy reads, its drawing
                        # choices (proxy_construction) and the answers to a conflict (MICRO-MIS1)
                        if item.get("measures") or item.get("parameters") or item.get("decisions"):
                            import inspect
                            if "measures" not in inspect.signature(api.proxy_from_points).parameters:
                                raise RuntimeError("this s3dgraphy's `proxy_from_points` has no measures (MICRO-MIS1): "
                                                   "point the bridge at s3dgraphy 1.6.0.dev247 or newer")
                            kw["measures"] = list(item.get("measures") or [])
                            kw["parameters"] = dict(item.get("parameters") or {})
                            kw["decisions"] = dict(item.get("decisions") or {})
                            if item.get("read_at"):
                                kw["read_at"] = str(item["read_at"])
                        pp = api.proxy_from_points(graph, uid, list(points or []),
                                                   purpose=str(item.get("purpose") or "proxy_box_creator"),
                                                   property_description=item.get("property_description") or None,
                                                   combiner_description=item.get("combiner_description") or None,
                                                   author=item.get("author") or None, **kw)
                        warnings.extend(pp.warnings)
                        rec = {"unit_id": uid, **pp.as_dict()}
                        if kw.get("measures") is not None and not pp.written:
                            # a conflict the page did not answer: nothing of the proxy's chain is written
                            raise RuntimeError("a measure differs from the unit's and no way was chosen: "
                                               + "; ".join(f"{c['quale']} {c['unit_value']} {c['unit_unit']} ≠ "
                                                           f"{c['drawing_value']} {c['drawing_unit']}" for c in pp.conflicts))
                        # MICRO-PT130 · the measures born from the points (the seven-point box's
                        # length, thickness, height; an elevation's depth from a clicked point):
                        # written on the unit by write_measure, each with the extractors of the
                        # roles it comes from — never combined by the proxy (rule 7)
                        wm = list(item.get("write_measures") or [])
                        if wm:
                            recipe = api.proxy_recipe(graph, uid)
                            by_role = {}
                            for p0 in recipe["points"]:
                                by_role.setdefault(p0["role"], [])
                                if p0["extractor_id"] not in by_role[p0["role"]]:
                                    by_role[p0["role"]].append(p0["extractor_id"])
                            box = api.box_measures(graph, uid) if any(m.get("from_box") for m in wm) else None
                            written_m = []
                            for m in wm:
                                q = str(m.get("quale") or "")
                                if m.get("from_box"):
                                    prop = next((x for x in (box or {}).get("proposals", []) if x["quale"] == q), None)
                                    if prop is None:
                                        raise RuntimeError(f"the box proposes no {q}: {(box or {}).get('error')}")
                                    meas = {k: prop[k] for k in ("quale", "value", "unit", "source")}
                                else:
                                    ids = []
                                    for r in m.get("roles") or []:
                                        ids.extend(x for x in by_role.get(r, []) if x not in ids)
                                    if not ids:
                                        raise RuntimeError(f"the measure {q}: no extractor of the roles {m.get('roles')}")
                                    meas = {"quale": q, "value": m.get("value"), "unit": m.get("unit") or "m",
                                            "source": {"kind": "points", "extractor_ids": ids}}
                                out_m = api.write_measure(graph, uid, meas, decision=m.get("decision") or None,
                                                          author=item.get("author") or None)
                                if out_m.get("conflicts"):
                                    raise RuntimeError(f"the measure {q} differs from the unit's and no way was chosen")
                                rec["detached"] = list(rec.get("detached") or []) + list(out_m.get("detached") or [])
                                written_m.append({"quale": q, "value": meas["value"], "unit": meas["unit"], **out_m})
                            rec["written_measures"] = written_m
                        # MICRO-MIS2 · the old source a correction left detached: which nodes serve nobody now
                        if rec.get("detached") and hasattr(api, "unused_detached"):
                            rec["unused_detached"] = api.unused_detached(graph, rec["detached"])
                        paradata.append(rec)
                    # MICRO-PX1c · a SEMANTIC SHAPE, no document: no extractor; the
                    # unit's proxy_status says «to refine» (s3Dgraphy proxy_status,
                    # em_qualia_types 1.6.21) — a property updated is sent back too
                    if item.get("semantic"):
                        from s3dgraphy import proxy_status as _ps
                        if "to_refine" not in getattr(_ps, "STATES", ()):
                            raise RuntimeError("this s3dgraphy's proxy_status has no «to_refine» (MICRO-PX1c): "
                                               "point the bridge at a newer s3Dgraphy")
                        dec = _ps.declare(graph, uid, "to_refine",
                                          placeholder=str(item.get("semantic_placeholder") or "") or None,
                                          author_id=item.get("author") or None)
                        semantic.append({"unit_id": uid, **dec})
                        if dec.get("property_id") in before_n:
                            updated_ids.add(dec["property_id"])
                em = api.graph_to_emjson(graph)["graph"]
                nodes = [n for n in em.get("nodes", []) if n.get("id") not in before_n]
                edges = [e for e in em.get("edges", []) if e.get("id") not in before_e]
                # MICRO-PT130 · a measure corrected: the unit's property changed in place,
                # its old provenance's edges detached — sent back so the page applies them
                # in the same step (the nodes stay: the person decides)
                for pd0 in paradata:
                    for q, pid in (pd0.get("measure_properties") or {}).items():
                        if pid in before_n:
                            updated_ids.add(pid)
                    for wm0 in pd0.get("written_measures") or []:
                        if wm0.get("property_id") in before_n:
                            updated_ids.add(wm0["property_id"])
                updated = [n for n in em.get("nodes", []) if n.get("id") in updated_ids]
                after_e = {e.edge_id for e in graph.edges}
                removed_edges = sorted(before_e - after_e)
            except Exception as exc:  # pragma: no cover — surface to the UI
                import traceback
                traceback.print_exc()
                self._fail(500, f"geometry proxies failed: {exc}")
                return
            self._json({"ok": True, "units": done, "nodes": nodes, "edges": edges,
                        "warnings": warnings, "paradata": paradata,
                        "semantic": semantic, "updated": updated, "removed_edges": removed_edges})

        def _geometry_summary(self, raw):
            # the body is parsed in the worker (a bad one is still a 400)
            if not hasattr(api, "geometry_summary"):
                self._fail(501, "this s3dgraphy has no `geometry_summary` on its "
                                "access API — point the bridge at a newer s3Dgraphy")
                return
            # MICRO-TIL03 (T2) · loaded and computed in the graph worker, a
            # process of its own: here the GIL stayed taken ~1 s (8.5 s before
            # TIL02) and the /fs/at ranges of the tiles fell from 2000+/s to ~10/s
            try:
                out, warnings = em_graphwork.run(em_graphwork.geometry_summary_of, raw)
                for w in warnings:
                    sys.stderr.write(f"  [bridge] warning: {w}\n")
            except em_graphwork.BadRequest as exc:
                self._fail(400, str(exc))
                return
            except Exception as exc:  # pragma: no cover — surface to the UI
                import traceback
                traceback.print_exc()
                self._fail(500, f"geometry summary failed: {exc}")
                return
            self._json(out)

        def _export_ttl(self, raw):
            try:
                doc = json.loads(raw.decode("utf-8"))
            except Exception as exc:
                self._fail(400, f"invalid JSON body: {exc}")
                return
            try:
                graph, warnings = api.load_emjson(doc)
                for w in warnings:
                    sys.stderr.write(f"  [bridge] warning: {w}\n")
                # api.project_ttl raises MissingDependency (ImportError) if rdflib
                # is not bundled — map that to a clear 501, everything else 500.
                # MICRO-PT144 (EXT2) · …and what RDF did not carry (the working
                # notes are left out by choice: the report says it as a choice)
                # MICRO-PT145 · ?include_notes=1: the person asked for them
                import urllib.parse as _up
                q = _up.parse_qs(_up.urlsplit(self.path).query)
                ttl, report = api.project_ttl_with_report(
                    graph, include_notes=q.get("include_notes", [""])[0] == "1",
                    **_ttl_container(api, doc))
                ttl = ttl.encode("utf-8")
            except ImportError as exc:
                self._fail(
                    501, f"TTL export unavailable — rdflib not bundled in the bridge ({exc})")
                return
            except Exception as exc:  # pragma: no cover — surface to the UI
                import traceback
                traceback.print_exc()
                self._fail(500, f"TTL export failed: {exc}")
                return

            gid = (doc.get("graph") or {}).get("graph_id") or doc.get("active_graph_id") or "graph"
            filename = f"{gid}.ttl".replace("/", "_")
            self.send_response(200)
            self._cors()
            self.send_header("Content-Type", "text/turtle")
            self.send_header(
                "Content-Disposition", f'attachment; filename="{filename}"')
            self.send_header("X-EM-Export-Report", _export_report_header(report))
            self.send_header("Content-Length", str(len(ttl)))
            self.end_headers()
            self.wfile.write(ttl)

        # GraphML (yEd XML body) → em.json dict, returned as JSON for loadDocument
        def _import_graphml(self, raw):
            try:
                # MICRO-COL12 · its notes keep the name of the file
                name = urllib.parse.unquote(self.headers.get("X-EM-Filename") or "") or None
                graph, warnings = api.graphml_to_graph(raw, **_takes(api.graphml_to_graph, filename=name))
                for w in warnings:
                    sys.stderr.write(f"  [bridge] warning: {w}\n")
                doc = api.graph_to_emjson(graph)  # layout=None → EMStudio re-lays-out
                # MICRO-PT145 · where the notes were drawn, BESIDE the document
                # (the page takes it out before opening it): a position in the
                # em.json would say it is already laid out
                boxes = api.note_boxes(graph)
                if boxes:
                    doc["note_boxes"] = boxes
            except Exception as exc:  # pragma: no cover — surface to the UI
                import traceback
                traceback.print_exc()
                self._fail(500, f"import failed: {exc}")
                return
            body = json.dumps(doc).encode("utf-8")
            self.send_response(200)
            self._cors()
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def _ai_consent(self, route, body):
            """MICRO-PT101 · the consent scope of one AI action: the person's
            yeses the page hands in (``ai_consent: {given, study, material}``)
            count only with the bridge's SECRET when this bridge has one — so no
            plugin and no script, which run in this process without it, can
            give a yes through a route. A yes that sent a call is written in
            the local receipts."""
            import contextlib
            import llm_provider as _L
            c = body.get("ai_consent") if isinstance(body.get("ai_consent"), dict) else {}
            given = c.get("given") if isinstance(c.get("given"), list) else []
            if given:
                import em_py
                if em_py.has_token() and em_py.gate(self.headers.get("Authorization")) is not None:
                    given = []                   # without the secret a yes is not the page's
            scope = _L.consent_scope(given, study=str(c.get("study") or ""),
                                     material=c.get("material") if isinstance(c.get("material"), list) else [])

            @contextlib.contextmanager
            def run():
                with scope:
                    yield scope
                if scope.used:
                    try:
                        import em_ai
                        em_ai.record_consent("yes", scope.used, called_by=route,
                                             call_ref=str(getattr(scope, "used_call_ref", "") or ""))
                    except Exception:            # noqa: BLE001 — the receipt is a record, not a gate
                        pass
            return run()

        def _ai_consent_no(self, body):
            """MICRO-PT101 · «Cancel»: the no, in the local receipts. With the
            secret when this bridge has one, like the yes."""
            import em_py
            if em_py.has_token():
                refused = em_py.gate(self.headers.get("Authorization"))
                if refused is not None:
                    self._json(refused[1], refused[0])
                    return
            req = body.get("consent") if isinstance(body.get("consent"), dict) else None
            if not req:
                self._fail(400, "/ai-consent/no wants the question as `consent`")
                return
            import em_ai
            ref = em_ai.record_consent("no", req, called_by=str(body.get("called_by") or "page"))
            self._json({"ok": True, "recorded": ref})

        def _fail(self, code, msg):
            out = {"ok": False, "error": msg}
            if code == 409:
                # MICRO-PT101 · the node's question nobody answered yet: the
                # page opens its window with it (llm_provider.consent_request)
                try:
                    import llm_provider as _L
                    asked = _L._scope().asked
                except Exception:                    # noqa: BLE001
                    asked = None
                if asked:
                    out["consent"] = asked
            body = json.dumps(out).encode()
            try:
                self.send_response(code)
                self._cors()
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):   # MICRO-PT140 p.9e
                self.close_connection = True

    return Handler


def _warm_s3dgraphy() -> dict:
    """MICRO-PT20 · import every module of s3dgraphy now, in the main thread,
    so that no route imports one for the first time while another thread
    imports a module of the same cycle (importlib's per-module locks then
    raise _DeadlockError). Its tests and __main__ are skipped; a module that
    does not import (an optional dependency missing) is counted and left: its
    route says so when called, as before. EM_BRIDGE_WARM=0 skips it."""
    out: dict = {"modules": 0, "failed": [], "ms": 0}
    if os.environ.get("EM_BRIDGE_WARM", "1") == "0":
        return out
    import importlib
    import pkgutil
    import time as _t
    t0 = _t.perf_counter()
    try:
        import s3dgraphy  # noqa: PLC0415
        names = [m.name for m in pkgutil.walk_packages(s3dgraphy.__path__, "s3dgraphy.", onerror=lambda _n: None)]
    except Exception:  # noqa: BLE001 — a frozen build without a walkable path: nothing to warm
        names = []
    for name in names:
        if ".tests" in name or name.endswith(".__main__"):
            continue
        try:
            importlib.import_module(name)
            out["modules"] += 1
        except BaseException as exc:  # noqa: BLE001 — SystemExit from a script module too
            out["failed"].append(f"{name}: {type(exc).__name__}")
    out["ms"] = round((_t.perf_counter() - t0) * 1000)
    print(f"  [bridge] s3dgraphy warmed: {out['modules']} modules in {out['ms']} ms"
          + (f", {len(out['failed'])} not importable" if out["failed"] else ""), file=sys.stderr)
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--s3dgraphy", type=pathlib.Path, default=None,
                    help="path to a s3Dgraphy 'src' dir (default: sibling checkout)")
    ap.add_argument("--exit-with-parent", action="store_true",
                    help="terminate when the spawning process exits "
                         "(used by the EMStudio desktop shell)")
    ap.add_argument("--parent-pid", type=int, metavar="PID",
                    default=int(os.environ.get("EM_BRIDGE_PARENT_PID") or 0) or None,
                    help="terminate when process PID exits (the desktop shell "
                         "passes its own in EM_BRIDGE_PARENT_PID — an environment "
                         "variable, so an older sidecar binary is not refused an "
                         "argument it does not know: it works on Windows and "
                         "through a PyInstaller bootloader)")
    ap.add_argument("--fs-root", action="append", default=None, metavar="DIR",
                    help="a folder /fs/list and /fs/file may reach; repeatable. "
                         "Default: the EMStudio checkout. Also EM_BRIDGE_FS_ROOTS.")
    ap.add_argument("--fs-all", action="store_true",
                    help="serve the WHOLE filesystem to /fs/* instead of the "
                         "named roots. For a single-user desktop run where the "
                         "person is the operator and a file picker has to reach "
                         "the whole machine. Announced at startup and reported "
                         "by /health (fs_scope) — never a silent default. "
                         "Also EM_BRIDGE_FS_ALL=1.")
    ap.add_argument("--tls-check", action="store_true",
                    help="print where this bridge's HTTPS trust comes from and exit "
                         "(non-zero without certifi's bundle): build-bridge.sh asks "
                         "it of the frozen binary, on every OS it builds")
    args = ap.parse_args()

    if args.tls_check:
        ca = em_net.ca_file()
        have = bool(ca and os.path.isfile(ca))
        print(json.dumps({"certifi": ca, "present": have, "frozen": bool(getattr(sys, "frozen", False))}))
        return 0 if have else 3

    # MICRO-WINDOWS-MODELLI p.3 · a sidecar's pipes may close under it: its
    # writes must never cost an answer
    sys.stdout = _SafeStream(sys.stdout)
    sys.stderr = _SafeStream(sys.stderr)
    # MICRO-PL15 (W12) · the secrets are read ONCE and taken out of the
    # environment, so code run in this process (the console, a plugin) does
    # not find them by printing os.environ: the bridge's secret for /py/*,
    # the LLM key (llm_provider keeps it in memory)
    import em_py
    import llm_provider
    llm_provider.take_env_key()
    if em_py.take_token():
        print("  [bridge] /py/* (Python): open to the holder of the secret", file=sys.stderr)
    else:
        print("  [bridge] /py/* (Python): CLOSED — no secret (EM_BRIDGE_TOKEN)", file=sys.stderr)
    _SIDECAR["sidecar"] = bool(args.exit_with_parent or args.parent_pid)
    _SIDECAR["parent_pid"] = args.parent_pid
    if args.parent_pid:
        _exit_when_pid_gone(args.parent_pid)
    elif args.exit_with_parent:
        _exit_when_orphaned()

    # Roots: the flag wins over the environment, and the fallback is the
    # checkout this file lives in — a project folder, not the disk. Named at
    # startup so the operator sees what the two file routes can reach.
    _FS_ROOTS_STARTUP[:] = [
        str(p) for p in (list(args.fs_root or []) + _fs_roots_from_env()
                         or [pathlib.Path(__file__).resolve().parent.parent])
    ]
    # The live set is the startup roots PLUS whatever the UI has saved (DS4).
    _set_fs_roots(_FS_ROOTS_STARTUP + _fs_roots_servable(_fs_roots_persisted()))
    for held in _fs_roots_suspended():
        print(f"  [bridge] fs root {held!r} is the whole disk and was never "
              f"confirmed: kept in {_FS_ROOTS_FILE}, not served", file=sys.stderr)

    # …and the SCOPE. Said out loud, because "this process can read my whole
    # disk" is not a thing to learn from a 200.
    global _FS_ALL
    _FS_ALL = bool(args.fs_all or _fs_all_from_env())
    if _FS_ALL:
        print("  [bridge] /fs/* scope: WHOLE DISK (--fs-all). Every folder this "
              "user can read is reachable by a page with an allowed Origin. "
              "Drop the flag to go back to the named roots.", file=sys.stderr)
    else:
        print(f"  [bridge] /fs/* scope: {len(_FS_ROOTS)} root(s) — "
              f"--fs-all serves the whole disk instead.", file=sys.stderr)

    _ensure_proj_data()
    # MICRO-BRIDGE-CERTIFICATI · every HTTPS request of this process, the
    # library's too, verifies with certifi's CAs (the frozen interpreter has none)
    em_net.install_default()
    if not em_net.ca_file():
        print("  [bridge] https: certifi missing — the interpreter's own CAs only",
              file=sys.stderr)

    try:
        api = _load_s3dgraphy(args.s3dgraphy)
    except ImportError as exc:
        print(
            f"error: cannot import s3dgraphy ({exc}).\n"
            "Run this bridge with a Python that has s3Dgraphy + its deps "
            "(pandas, lxml) — e.g. the checkout's .venv — or pass "
            "--s3dgraphy pointing at its src/.",
            file=sys.stderr,
        )
        return 1

    # MICRO-PT20 · the library imported whole BEFORE the first request: the
    # routes import parts of it lazily, and two threads importing a cycle of
    # its packages at the same cold moment (s3dgraphy.gis → geometry →
    # geometry.migrate, from /landscape-cube, while another route came through
    # the importer) raised importlib's _DeadlockError → a 500 (verifica PT10/11)
    _warm_s3dgraphy()
    # MICRO-TIL03 (T2) · the graph worker starts now and imports s3dgraphy in
    # the background (the same sys.path as this process: --s3dgraphy first)
    em_graphwork.start(list(sys.path))
    handler = make_handler(api)
    # A socket left in TIME_WAIT by a Ctrl-C should not lock the port for the
    # next run. This does NOT help against a bridge that is still alive — for
    # that there is the message below, and dev.sh frees the port up front.
    ThreadingHTTPServer.allow_reuse_address = True
    # MICRO-OTTIMIZZA-3 · a tileset's page opens six connections at once (and
    # two windows twelve): the listen backlog of 5 refused some (ECONNRESET,
    # measured in check-tile-cache)
    ThreadingHTTPServer.request_queue_size = 128
    # MICRO-PF5 · the warm-up of a document: its tileset's reads (a range of
    # the .3tz, 1 ms on an idle bridge) and its relocation (/geo/tileset-frame,
    # 12 ms) waited 0.4-2.4 s behind the routes that compute in Python at the
    # same moment (/files-state, /validate, /vocab/concepts, /proxy-status):
    # a thread that wants the GIL waits for the switch interval, 5 ms by
    # default, at every step of its request. At 0.2 ms the tileset's first
    # tile came 1.5 s after the graph instead of 6.8 s (Templu Mare 2013,
    # measured), and those routes did not end later. EM_BRIDGE_SWITCH_MS
    # gives another value (0 = Python's own).
    try:
        _sw = float(os.environ.get("EM_BRIDGE_SWITCH_MS", "0.2"))
        if _sw > 0:
            sys.setswitchinterval(_sw / 1000.0)
    except ValueError:
        pass
    try:
        httpd = ThreadingHTTPServer((args.host, args.port), handler)
    except OSError as exc:
        if exc.errno != errno.EADDRINUSE:
            raise
        # A traceback here says "something went wrong in the socket module".
        # What the reader actually needs is the one command that fixes it.
        print(
            f"error: port {args.port} is already in use — a previous em-bridge "
            f"is probably still running.\n"
            f"Free it with:\n"
            f"    lsof -ti tcp:{args.port} | xargs kill\n"
            f"or start this one elsewhere with --port <n>.",
            file=sys.stderr,
        )
        return 2
    print(f"em_bridge listening on http://{args.host}:{args.port} "
          f"(POST /graphml, /import-graphml, /export-ttl, /resolve-authority, "
          f"/scan-resources, /list-resources, /resolve-resource, "
          f"/resource-preview, /reproject, /georeference-scene, /ingest-s3, "
          f"/presign, /detach-dtc, /inject-dtc, /bake-dtc, /annotate; "
          f"GET /health, /resolve-authority, /fs/list, /fs/file, /fs/checksum, /fs/roots) — Ctrl-C to stop")
    print("  fs roots (all /fs/* is confined to these): "
          + (", ".join(_FS_ROOTS) or "NONE — /fs/* will refuse every path"))
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nem_bridge stopped")
    return 0


if __name__ == "__main__":
    # MICRO-TIL03 · the frozen sidecar starts the graph worker by running
    # itself again: this line makes that run the worker, not a second bridge
    import multiprocessing
    multiprocessing.freeze_support()
    raise SystemExit(main())
