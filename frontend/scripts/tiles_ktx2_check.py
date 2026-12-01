"""MICRO-ME3 · executable check of tools/em_tiles_ktx2.py (a tileset's pictures
as KTX2 while it is packed).

    ../s3Dgraphy/.venv/bin/python frontend/scripts/tiles_ktx2_check.py

A tree made here (no lab data): a root tile (coarse) and a nested tileset
with a leaf; each tile a b3dm whose glb carries a PNG 4096×16 and a PNG 64×64
(made with zlib, no Pillow). Checks: the leaf keeps 4096, the coarse tile goes
to 2048 (choice 4096) — with 2048 both 2048; the small picture keeps 64; every
texture is KTX2 with mipmaps; KHR_texture_basisu used AND required; the
sampler asks the mipmaps; the geometry bytes are the same; the b3dm's length
is said anew and a multiple of 8, its tables untouched; tileset.json and the
other files are hard links of the originals; the originals are not written.
The bridge's packing with textures is measured on the bench (report ME3).
Needs gltfpack (EM_GLTFPACK, PATH, or EMStudio's add-on): skipped without.
"""
import json
import os
import shutil
import struct
import sys
import tempfile
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "tools"))
import em_tiles_ktx2 as K  # noqa: E402

checks, fails = 0, []


def ok(c, what):
    global checks
    checks += 1
    if not c:
        fails.append(what)


def png(w, h, seed):
    rows = b"".join(b"\0" + bytes(((x * 7 + y * 3 + seed) % 256) for x in range(w) for _ in range(3)) for y in range(h))
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(rows, 6)) + chunk(b"IEND", b""))


def tile(seed):
    pos = struct.pack("<9f", 0, 0, 0, 1, 0, 0, 0, 1, 0)
    uv = struct.pack("<6f", 0, 0, 1, 0, 0, 1)
    idx = struct.pack("<3H", 0, 1, 2) + b"\0\0"
    a, b = png(4096, 16, seed), png(64, 64, seed + 1)
    parts = [pos, uv, idx, a, b]
    views, off, blob = [], 0, b""
    for p in parts:
        views.append({"buffer": 0, "byteOffset": off, "byteLength": len(p)})
        p2 = K._pad(p, 4)
        blob += p2
        off += len(p2)
    js = {"asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"mesh": 0}],
          "meshes": [{"primitives": [{"attributes": {"POSITION": 0, "TEXCOORD_0": 1}, "indices": 2, "material": 0},
                                     {"attributes": {"POSITION": 0, "TEXCOORD_0": 1}, "indices": 2, "material": 1}]}],
          "materials": [{"pbrMetallicRoughness": {"baseColorTexture": {"index": 0}}},
                        {"pbrMetallicRoughness": {"baseColorTexture": {"index": 1}}}],
          "textures": [{"sampler": 0, "source": 0}, {"source": 1}],
          "samplers": [{"minFilter": 9729, "magFilter": 9729}],
          "images": [{"bufferView": 3, "mimeType": "image/png"}, {"bufferView": 4, "mimeType": "image/png"}],
          "accessors": [{"bufferView": 0, "componentType": 5126, "count": 3, "type": "VEC3", "min": [0, 0, 0], "max": [1, 1, 0]},
                        {"bufferView": 1, "componentType": 5126, "count": 3, "type": "VEC2"},
                        {"bufferView": 2, "componentType": 5123, "count": 3, "type": "SCALAR"}],
          "bufferViews": views, "buffers": [{"byteLength": len(blob)}]}
    glb = K.write_glb(js, blob)
    ft = b'{"BATCH_LENGTH":0}'
    ft += b" " * ((8 - (28 + len(ft)) % 8) % 8)  # the body starts on 8 bytes
    head = struct.pack("<4sIIIIII", b"b3dm", 1, 28 + len(ft) + len(glb), len(ft), 0, 0, 0) + ft
    return head + glb, pos + uv + idx


def build(root):
    os.makedirs(os.path.join(root, "Data", "sub"))
    t0, g0 = tile(1)
    t1, g1 = tile(9)
    open(os.path.join(root, "Data", "root.b3dm"), "wb").write(t0)
    open(os.path.join(root, "Data", "sub", "leaf.b3dm"), "wb").write(t1)
    open(os.path.join(root, "Data", "readme.txt"), "w").write("not a tile\n")
    box = {"box": [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]}
    json.dump({"asset": {"version": "1.1"}, "geometricError": 10, "root": {"boundingVolume": box,
               "geometricError": 1, "content": {"uri": "Data/root.b3dm"},
               "children": [{"boundingVolume": box, "geometricError": 0.5, "content": {"uri": "Data/sub/tileset.json"}}]}},
              open(os.path.join(root, "tileset.json"), "w"))
    json.dump({"asset": {"version": "1.1"}, "geometricError": 0.5, "root": {"boundingVolume": box,
               "geometricError": 0, "content": {"uri": "leaf.b3dm"}}}, open(os.path.join(root, "Data", "sub", "tileset.json"), "w"))
    return g0, g1


def read(path):
    d = open(path, "rb").read()
    prefix, glb, kind = K.split_tile(d)
    js, binb = K.read_glb(glb)
    return d, prefix, js, binb


def ktx_of(js, binb, i):
    v = js["bufferViews"][js["images"][i]["bufferView"]]
    return K.ktx2_facts(binb[v["byteOffset"]:v["byteOffset"] + v["byteLength"]])


def main():
    tool = os.environ.get("EM_GLTFPACK") or shutil.which("gltfpack") or os.path.expanduser(
        "~/.config/emstudio/addons/gltfpack/1.3/gltfpack")
    if not os.path.isfile(tool):
        print("tiles_ktx2: skipped (no gltfpack)")
        return 0
    tmp = tempfile.mkdtemp(prefix="ktx2-check-")
    try:
        src = os.path.join(tmp, "Bas")
        geo0, geo1 = build(src)
        before = {p: open(os.path.join(src, p), "rb").read() for p in ("Data/root.b3dm", "Data/sub/leaf.b3dm")}
        ok(K.leaves_of(src) == {"Data/root.b3dm": False, "Data/sub/leaf.b3dm": True}, "leaves through the nested tileset")
        for side, want_leaf, want_root in ((4096, 4096, 2048), (2048, 2048, 2048)):
            out = os.path.join(tmp, f"out{side}")
            f = K.convert_tree(src, out, side, tool, workers=2, threads=1)
            ok(f["tiles"] == 2 and f["converted"] == 2 and f["pictures"] == 4, f"{side}: 2 tiles, 4 pictures ({f})")
            for rel, want, geo in (("Data/sub/leaf.b3dm", want_leaf, geo1), ("Data/root.b3dm", want_root, geo0)):
                d, prefix, js, binb = read(os.path.join(out, rel))
                big, small = ktx_of(js, binb, 0), ktx_of(js, binb, 1)
                ok(big and big["width"] == want and big["height"] == 16 * want // 4096, f"{side} {rel}: {want} px ({big})")
                ok(small and small["width"] == 64, f"{side} {rel}: the small picture keeps 64 ({small})")
                ok(big and big["levels"] > 1 and small["levels"] > 1, f"{side} {rel}: mipmaps")
                ok(all(im["mimeType"] == "image/ktx2" for im in js["images"]), f"{side} {rel}: image/ktx2")
                ok("KHR_texture_basisu" in js.get("extensionsRequired", []) and "KHR_texture_basisu" in js.get("extensionsUsed", []),
                   f"{side} {rel}: KHR_texture_basisu used and required")
                ok(all("source" not in t and t["extensions"]["KHR_texture_basisu"]["source"] in (0, 1) for t in js["textures"]),
                   f"{side} {rel}: textures point at their KTX2")
                ok(all(js["samplers"][t["sampler"]]["minFilter"] == 9987 for t in js["textures"]), f"{side} {rel}: samplers with mipmaps")
                g = b"".join(binb[v["byteOffset"]:v["byteOffset"] + v["byteLength"]] for v in js["bufferViews"][:3])
                ok(g == geo, f"{side} {rel}: geometry bytes the same")
                ok(len(d) % 8 == 0 and struct.unpack("<I", d[8:12])[0] == len(d), f"{side} {rel}: b3dm length said anew, multiple of 8")
                ok(prefix[12:] == before[rel][12:len(prefix)], f"{side} {rel}: b3dm tables untouched")
            for rel in ("tileset.json", "Data/sub/tileset.json", "Data/readme.txt"):
                ok(os.stat(os.path.join(out, rel)).st_ino == os.stat(os.path.join(src, rel)).st_ino, f"{side}: {rel} hard-linked")
        ok(all(open(os.path.join(src, p), "rb").read() == b for p, b in before.items()), "originals not written")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    if fails:
        print("\n".join(f"  ✗ {x}" for x in fails))
        print(f"tiles_ktx2: {len(fails)} of {checks} checks FAILED")
        return 1
    print(f"tiles_ktx2: {checks} checks passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
