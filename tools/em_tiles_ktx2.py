"""MICRO-ME3 · a tileset's textures as KTX2 (Basis Universal) while it is packed
into a .3tz.

A copy of the tree where every tile's JPEG/PNG pictures become KTX2 textures
(``KHR_texture_basisu``, ETC1S + BasisLZ, sRGB, a full chain of mipmaps), each
reduced to at most a side: the GPU keeps them compressed (4–8 times less video
memory than the same picture decoded) and no decoding is left to do but the
Basis transcoding, in the transcoder's own worker.

What is left untouched: the tree (``tileset.json`` and the nested ones), the
geometry, the errors, the b3dm/glb wrappers and their tables, every file that
is not a tile — those are HARD LINKS of the originals in the staging folder
(no byte copied, the originals never written). Only the pictures are taken out
of each glb and put back as KTX2, the samplers asked to use the mipmaps
(``LINEAR_MIPMAP_LINEAR``).

The sides (E.D., MICRO-ME3 «riduzione al massimo scelto (4096/2048)»), the
rule of the 3DSC exporter and of the manual (MICRO-DC1): with 4096 the leaves
≤ 4096 and the coarser tiles ≤ 2048 (PF1's V1); with 2048 every tile ≤ 2048
(PF1's V2). A picture already smaller keeps its size.

The encoder is gltfpack's (``-tc``, BasisU built in; EMStudio installs it from
Settings ▸ Third-party tools, MIT), handed a small glTF of one triangle per
picture: the geometry of the tile never goes through it. No other dependency
(no Pillow: gltfpack decodes and reduces).

Pure but for :func:`convert_tree` / :func:`convert_tile` (files, a process).
``python tools/em_tiles_ktx2.py SRC_DIR OUT_DIR [SIDE] [WORKERS]`` converts a
tree by hand.
"""
from __future__ import annotations

import base64
import json
import os
import posixpath
import shutil
import struct
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor

#: the extensions of the tile contents whose pictures are converted (glTF
#: binary, alone or inside a b3dm); i3dm / cmpt / pnts are linked as they are
TILE_EXT = (".b3dm", ".glb")
#: the sides a choice may ask (the dialog offers the two of the MICRO)
SIDES = (4096, 2048)
#: the coarser tiles' ceiling when the leaves have 4096 (3DSC «Coarse tile max texture»)
COARSE_SIDE = 2048
#: the KTX2 identifier (12 bytes)
KTX2_MAGIC = b"\xabKTX 20\xbb\r\n\x1a\n"
#: GL LINEAR_MIPMAP_LINEAR, LINEAR
_MIP_LINEAR, _LINEAR = 9987, 9729


def sides_for(side: int) -> tuple:
    """(leaf side, coarse side) of a choice: 4096 → (4096, 2048), 2048 → (2048, 2048)."""
    side = int(side)
    if side not in SIDES:
        raise ValueError(f"side must be one of {SIDES}")
    return side, min(side, COARSE_SIDE)


def leaves_of(src: str, entry: str = "tileset.json") -> dict:
    """{relative content path: is leaf} walking the tree from ``entry``, the
    nested ``tileset.json`` followed (their content is under them). A content
    the walk does not reach is not in the answer (the caller counts it a leaf)."""
    out: dict = {}
    seen = set()

    def load(rel):
        with open(os.path.join(src, *rel.split("/")), "rb") as fh:
            return json.loads(fh.read().decode("utf-8-sig"))

    def walk(tile, base):
        kids = tile.get("children") or []
        cs = list(tile.get("contents") or []) + ([tile["content"]] if tile.get("content") else [])
        for c in cs:
            uri = (c or {}).get("uri") or (c or {}).get("url")
            if not uri or "://" in uri or "{" in uri:
                continue
            full = posixpath.normpath(posixpath.join(base, uri.split("?")[0]))
            if full.lower().endswith(".json"):
                if full in seen or not os.path.isfile(os.path.join(src, *full.split("/"))):
                    continue
                seen.add(full)
                try:
                    walk(load(full)["root"], posixpath.dirname(full))
                except (OSError, ValueError, KeyError):
                    continue
            else:
                out[full] = not kids
        for k in kids:
            walk(k, base)

    try:
        walk(load(entry)["root"], posixpath.dirname(entry))
    except (OSError, ValueError, KeyError):
        pass
    return out


# ── the glb inside a tile ────────────────────────────────────────────────────

def split_tile(data: bytes):
    """(prefix, glb, kind): a b3dm's header + tables before its glb, or b"" for
    a bare glb. None when it is neither."""
    if data[:4] == b"glTF":
        return b"", data, "glb"
    if data[:4] == b"b3dm" and len(data) >= 28:
        _m, _v, _l, ftj, ftb, btj, btb = struct.unpack("<4sIIIIII", data[:28])
        at = 28 + ftj + ftb + btj + btb
        if data[at:at + 4] == b"glTF":
            return data[:at], data[at:], "b3dm"
    return None


def read_glb(glb: bytes):
    """(json, bin) of a glb (version 2, JSON chunk then an optional BIN chunk)."""
    magic, ver, _length = struct.unpack("<4sII", glb[:12])
    if magic != b"glTF" or ver != 2:
        raise ValueError("not a glTF 2 binary")
    jl, jt = struct.unpack("<II", glb[12:20])
    if jt != 0x4E4F534A:
        raise ValueError("first chunk is not JSON")
    js = json.loads(glb[20:20 + jl].decode("utf-8"))
    binb = b""
    at = 20 + jl
    if at + 8 <= len(glb):
        bl, bt = struct.unpack("<II", glb[at:at + 8])
        if bt == 0x004E4942:
            binb = glb[at + 8:at + 8 + bl]
    return js, binb


def _pad(b: bytes, n: int, fill: bytes = b"\0") -> bytes:
    return b + fill * ((n - len(b) % n) % n)


def write_glb(js: dict, binb: bytes) -> bytes:
    jb = _pad(json.dumps(js, separators=(",", ":"), ensure_ascii=False).encode("utf-8"), 4, b" ")
    binb = _pad(binb, 4)
    body = struct.pack("<II", len(jb), 0x4E4F534A) + jb
    if binb:
        body += struct.pack("<II", len(binb), 0x004E4942) + binb
    return struct.pack("<4sII", b"glTF", 2, 12 + len(body)) + body


def join_tile(prefix: bytes, glb: bytes, kind: str) -> bytes:
    """A b3dm again: its header's byteLength said anew, the end padded so the
    tile's length is a multiple of 8 (3D Tiles). The tables untouched."""
    if kind == "glb":
        return glb
    glb = glb + b"\0" * ((8 - (len(prefix) + len(glb)) % 8) % 8)
    head = bytearray(prefix)
    struct.pack_into("<I", head, 8, len(prefix) + len(glb))
    return bytes(head) + glb


def pictures_of(js: dict) -> list:
    """The indices of the images to convert: inside the binary buffer
    (``bufferView``), JPEG or PNG, used by a texture as its plain ``source``."""
    used = {t.get("source") for t in js.get("textures") or [] if isinstance(t.get("source"), int)}
    out = []
    for i, im in enumerate(js.get("images") or []):
        if i in used and "bufferView" in im and im.get("mimeType") in ("image/jpeg", "image/png"):
            out.append(i)
    return out


def ktx2_facts(b: bytes) -> dict | None:
    """width, height, levels, supercompression of a KTX2 (its header)."""
    if b[:12] != KTX2_MAGIC or len(b) < 48:
        return None
    _fmt, _ts, w, h, _d, _layers, _faces, levels, sc = struct.unpack("<9I", b[12:48])
    return {"width": w, "height": h, "levels": levels, "supercompression": sc}


def image_side(b: bytes):
    """(w, h) of a JPEG/PNG from its header, None if not read."""
    if b[:8] == b"\x89PNG\r\n\x1a\n" and len(b) >= 24:
        return struct.unpack(">II", b[16:24])
    if b[:2] == b"\xff\xd8":
        i = 2
        while i + 9 < len(b):
            if b[i] != 0xFF:
                i += 1
                continue
            m = b[i + 1]
            if m in (0xD8, 0x01) or 0xD0 <= m <= 0xD7:
                i += 2
                continue
            ln = struct.unpack(">H", b[i + 2:i + 4])[0]
            if m in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                h, w = struct.unpack(">HH", b[i + 5:i + 9])
                return w, h
            i += 2 + ln
    return None


def gpu_bytes(w: int, h: int, compressed: bool, mips: bool) -> int:
    """Video memory of a texture: RGBA8 4 B/px, a block-compressed one 1 B/px
    (ASTC 4×4 / BC7 / ETC2 RGBA: 16 B a 4×4 block); the mip chain + 1/3."""
    px = w * h
    b = px * (1 if compressed else 4)
    return int(b * 4 / 3) if mips else b


def _encode_pictures(pictures: list, side: int, tool: str, threads: int, work: str) -> list:
    """KTX2 bytes of each picture (bytes of a JPEG/PNG), reduced to ``side``,
    by gltfpack: a glTF of one triangle per picture, materials kept by name."""
    names = []
    for i, b in enumerate(pictures):
        ext = "png" if b[:4] == b"\x89PNG" else "jpg"
        p = os.path.join(work, f"p{i}.{ext}")
        with open(p, "wb") as fh:
            fh.write(b)
        names.append(os.path.basename(p))
    n = len(names)
    tri = struct.pack("<9f", 0, 0, 0, 1, 0, 0, 0, 1, 0) + struct.pack("<6f", 0, 0, 1, 0, 0, 1)
    gl = {"asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": list(range(n))}],
          "nodes": [{"mesh": i} for i in range(n)],
          "meshes": [{"primitives": [{"attributes": {"POSITION": 0, "TEXCOORD_0": 1}, "material": i}]} for i in range(n)],
          "materials": [{"name": f"m{i}", "pbrMetallicRoughness": {"baseColorTexture": {"index": i}}} for i in range(n)],
          "textures": [{"source": i} for i in range(n)], "images": [{"uri": x} for x in names],
          "accessors": [{"bufferView": 0, "componentType": 5126, "count": 3, "type": "VEC3", "min": [0, 0, 0], "max": [1, 1, 0]},
                        {"bufferView": 1, "componentType": 5126, "count": 3, "type": "VEC2"}],
          "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": 36}, {"buffer": 0, "byteOffset": 36, "byteLength": 24}],
          "buffers": [{"byteLength": 60, "uri": "data:application/octet-stream;base64," + base64.b64encode(tri).decode()}]}
    src = os.path.join(work, "in.gltf")
    out = os.path.join(work, "out.glb")
    with open(src, "w", encoding="utf-8") as fh:
        json.dump(gl, fh)
    cmd = [tool, "-i", src, "-o", out, "-tc", "-tl", str(int(side)), "-km", "-kn", "-noq", "-tj", str(max(1, threads))]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0 or not os.path.isfile(out):
        raise RuntimeError(f"gltfpack: {(r.stderr or r.stdout or '').strip()[-400:] or r.returncode}")
    with open(out, "rb") as fh:
        oj, ob = read_glb(fh.read())
    got = [None] * n
    for m in oj.get("materials") or []:
        name = str(m.get("name") or "")
        if not (name.startswith("m") and name[1:].isdigit()):
            continue
        ti = ((m.get("pbrMetallicRoughness") or {}).get("baseColorTexture") or {}).get("index")
        tex = (oj.get("textures") or [])[ti] if isinstance(ti, int) else {}
        si = ((tex.get("extensions") or {}).get("KHR_texture_basisu") or {}).get("source")
        im = (oj.get("images") or [])[si] if isinstance(si, int) else {}
        v = (oj.get("bufferViews") or [])[im["bufferView"]] if "bufferView" in im else None
        if v is None:
            continue
        o = v.get("byteOffset", 0)
        got[int(name[1:])] = ob[o:o + v["byteLength"]]
    if any(g is None or g[:12] != KTX2_MAGIC for g in got):
        raise RuntimeError("gltfpack gave back fewer KTX2 textures than pictures")
    return got


def convert_glb(glb: bytes, side: int, tool: str, threads: int = 1) -> tuple:
    """(new glb or None when nothing to convert, facts). The pictures become
    KTX2 images (``image/ktx2``), each texture points at its own through
    ``KHR_texture_basisu`` (no fallback: the JPEG is gone, so the extension is
    REQUIRED), its sampler asks the mipmaps. Buffer views are rewritten in
    order; the other bytes are the same."""
    js, binb = read_glb(glb)
    todo = pictures_of(js)
    facts = {"pictures": 0, "bytes_before": 0, "bytes_after": 0, "gpu_before": 0, "gpu_after": 0, "sides": []}
    if not todo:
        return None, facts
    views = js["bufferViews"]
    pics = []
    for i in todo:
        v = views[js["images"][i]["bufferView"]]
        o = v.get("byteOffset", 0)
        pics.append(binb[o:o + v["byteLength"]])
    work = tempfile.mkdtemp(prefix="em-ktx2-")
    try:
        ktx = _encode_pictures(pics, side, tool, threads, work)
    finally:
        shutil.rmtree(work, ignore_errors=True)
    repl = {}
    for i, b, k in zip(todo, pics, ktx):
        im = js["images"][i]
        repl[im["bufferView"]] = k
        im["mimeType"] = "image/ktx2"
        wh = image_side(b) or (0, 0)
        kf = ktx2_facts(k) or {}
        facts["pictures"] += 1
        facts["bytes_before"] += len(b)
        facts["bytes_after"] += len(k)
        facts["gpu_before"] += gpu_bytes(wh[0], wh[1], False, False)
        facts["gpu_after"] += gpu_bytes(kf.get("width", 0), kf.get("height", 0), True, kf.get("levels", 1) > 1)
        facts["sides"].append([max(wh), max(kf.get("width", 0), kf.get("height", 0)), kf.get("levels", 0)])
    conv = set(todo)
    mip_samplers = set()
    for t in js.get("textures") or []:
        if t.get("source") in conv:
            src = t.pop("source")
            t.setdefault("extensions", {})["KHR_texture_basisu"] = {"source": src}
            if isinstance(t.get("sampler"), int):
                mip_samplers.add(t["sampler"])
            else:
                t["sampler"] = None  # a sampler of its own, below
    if any(t.get("sampler", 0) is None for t in js.get("textures") or []):
        js.setdefault("samplers", []).append({"magFilter": _LINEAR, "minFilter": _MIP_LINEAR})
        k = len(js["samplers"]) - 1
        for t in js["textures"]:
            if "sampler" in t and t["sampler"] is None:
                t["sampler"] = k
        mip_samplers.add(k)
    for k in mip_samplers:
        s = js["samplers"][k]
        if s.get("minFilter") in (None, _LINEAR, 9728):  # LINEAR / NEAREST / unset → with mipmaps
            s["minFilter"] = _MIP_LINEAR
    for key in ("extensionsUsed", "extensionsRequired"):
        lst = js.setdefault(key, [])
        if "KHR_texture_basisu" not in lst:
            lst.append("KHR_texture_basisu")
    parts, off = [], 0
    for i, v in enumerate(views):
        chunk = repl.get(i)
        if chunk is None:
            o = v.get("byteOffset", 0)
            chunk = binb[o:o + v["byteLength"]]
        v["byteOffset"] = off
        v["byteLength"] = len(chunk)
        padded = _pad(chunk, 8)
        parts.append(padded)
        off += len(padded)
    nb = b"".join(parts)
    if js.get("buffers"):
        js["buffers"][0]["byteLength"] = len(nb)
    return write_glb(js, nb), facts


def convert_tile(src_path: str, out_path: str, side: int, tool: str, threads: int = 1) -> dict:
    """One tile file: its pictures converted into ``out_path``; a tile with
    nothing to convert (or not a glb/b3dm) is hard-linked as it is."""
    with open(src_path, "rb") as fh:
        data = fh.read()
    parts = split_tile(data)
    facts = {"pictures": 0, "bytes_before": 0, "bytes_after": 0, "gpu_before": 0, "gpu_after": 0, "sides": []}
    new = None
    if parts:
        prefix, glb, kind = parts
        g, facts = convert_glb(glb, side, tool, threads)
        if g is not None:
            new = join_tile(prefix, g, kind)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    if new is None:
        _link(src_path, out_path)
        facts["linked"] = True
    else:
        with open(out_path, "wb") as fh:
            fh.write(new)
    facts["tile_before"] = len(data)
    facts["tile_after"] = len(new) if new is not None else len(data)
    return facts


def _link(src: str, dst: str) -> None:
    try:
        os.link(src, dst)
    except OSError:
        shutil.copy2(src, dst)


def convert_tree(src: str, out: str, side: int, tool: str, *, workers: int = 4, threads: int = 2,
                 entry: str = "tileset.json", job=None, cancelled=None) -> dict:
    """The tree ``src`` into ``out`` (created, must not exist): tiles converted,
    every other file hard-linked. ``job`` (em_optimize.Job) gets its stage and
    progress; ``cancelled()`` true stops between tiles. Returns the facts."""
    t0 = time.time()
    leaf_side, coarse_side = sides_for(side)
    leaves = leaves_of(src, entry)
    files = []
    for root, dirs, names in os.walk(src):
        dirs.sort()
        for n in sorted(names):
            if n in (".DS_Store", "Thumbs.db"):
                continue
            full = os.path.join(root, n)
            files.append((full, os.path.relpath(full, src).replace(os.sep, "/")))
    os.makedirs(out, exist_ok=False)
    tiles = []
    for full, rel in files:
        if rel.lower().endswith(TILE_EXT):
            tiles.append((full, rel))
        else:
            dst = os.path.join(out, *rel.split("/"))
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            _link(full, dst)
    total = {"tiles": len(tiles), "converted": 0, "pictures": 0, "bytes_before": 0, "bytes_after": 0,
             "gpu_before": 0, "gpu_after": 0, "tile_before": 0, "tile_after": 0,
             "largest_side_before": 0, "largest_side_after": 0, "levels": 0,
             "leaf_side": leaf_side, "coarse_side": coarse_side, "leaves": 0}

    def one(item):
        full, rel = item
        if cancelled and cancelled():
            raise RuntimeError("cancelled")
        is_leaf = leaves.get(rel, True)
        f = convert_tile(full, os.path.join(out, *rel.split("/")), leaf_side if is_leaf else coarse_side, tool, threads)
        f["leaf"] = is_leaf
        return rel, f

    done = 0
    with ThreadPoolExecutor(max_workers=max(1, workers)) as pool:
        for rel, f in pool.map(one, tiles):
            done += 1
            total["converted"] += 0 if f.get("linked") else 1
            total["leaves"] += 1 if f["leaf"] else 0
            for k in ("pictures", "bytes_before", "bytes_after", "gpu_before", "gpu_after", "tile_before", "tile_after"):
                total[k] += f.get(k, 0)
            for a, b, lv in f.get("sides") or []:
                total["largest_side_before"] = max(total["largest_side_before"], a)
                total["largest_side_after"] = max(total["largest_side_after"], b)
                total["levels"] = max(total["levels"], lv)
            if job is not None:
                job.stage = f"KTX2 · {done}/{len(tiles)}"
                job.progress = 0.9 * done / max(1, len(tiles))
    total["seconds"] = round(time.time() - t0, 1)
    return total


def describe(facts: dict, tool_version: str = "") -> dict:
    """What the stamp and the answer say of a conversion (no per-tile list)."""
    return {"format": "ktx2", "codec": "ETC1S + BasisLZ", "color_space": "sRGB", "mipmaps": True,
            "leaf_max_side": facts.get("leaf_side"), "coarse_max_side": facts.get("coarse_side"),
            "pictures": facts.get("pictures"), "tiles_converted": facts.get("converted"),
            "picture_bytes_before": facts.get("bytes_before"), "picture_bytes_after": facts.get("bytes_after"),
            "gpu_bytes_before": facts.get("gpu_before"), "gpu_bytes_after": facts.get("gpu_after"),
            "encoder": {"name": "gltfpack -tc", "version": tool_version}, "seconds": facts.get("seconds")}


if __name__ == "__main__":
    a = sys.argv[1:]
    if len(a) < 2:
        print(__doc__)
        sys.exit(2)
    tool = os.environ.get("EM_GLTFPACK") or shutil.which("gltfpack") or os.path.expanduser(
        "~/.config/emstudio/addons/gltfpack/1.3/gltfpack")
    res = convert_tree(a[0], a[1], int(a[2]) if len(a) > 2 else 4096, tool,
                       workers=int(a[3]) if len(a) > 3 else 4, threads=int(a[4]) if len(a) > 4 else 2)
    print(json.dumps(res, indent=1))
