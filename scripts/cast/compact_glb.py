"""Compact cast GLBs: drop bufferViews no longer referenced by any image.

polish_normals / polish_hair / polish_eyes each append a replacement image and
leave the superseded bytes orphaned in the BIN chunk. This rewrites the chunk
keeping only referenced views, rebasing accessor and bufferView offsets.
"""
import json
import os
import struct
import sys

MODELS = os.environ.get("CAST_MODELS", "/home/kali/Desktop/game/client/public/models")
CASTS = sys.argv[1:] or ["joel", "toto", "mother", "father"]


def compact(cast, path=None):
    path = path or f"{MODELS}/{cast}.glb"
    buf = open(path, "rb").read()
    length = struct.unpack_from("<I", buf, 12)[0]
    doc = json.loads(buf[20:20 + length])
    pad = (4 - (20 + length + 8) % 4) % 4
    bin_ = buf[20 + length + 8 + pad:]

    # A polish pass can replace a texture's source while its old image and BIN
    # view still exist. Include optional alternate image formats in this remap.
    sources = []
    for texture in doc["textures"]:
        sources.extend(slot for slot in [texture, *texture.get("extensions", {}).values()]
                       if isinstance(slot, dict) and "source" in slot)
    live = sorted({slot["source"] for slot in sources})
    index = {old: new for new, old in enumerate(live)}
    doc["images"] = [doc["images"][old] for old in live]
    for slot in sources:
        slot["source"] = index[slot["source"]]

    used = set()
    for acc in doc["accessors"]:
        if "bufferView" in acc:
            used.add(acc["bufferView"])
        sp = acc.get("sparse")
        if sp:                                            # morph deltas live in sparse views
            used.add(sp["indices"]["bufferView"])
            used.add(sp["values"]["bufferView"])
    for img in doc.get("images", []):
        used.add(img["bufferView"])
    for v in doc["bufferViews"]:                    # meshext views hang off extensions
        e = v.get("extensions", {}).get("EXT_meshopt_compression")
        if e:
            used.add(e["bufferView"])
    keep = sorted(used)
    remap = {old: i for i, old in enumerate(keep)}
    new_bin = bytearray()
    views = []
    for old in keep:
        v = json.loads(json.dumps(doc["bufferViews"][old]))
        raw = bin_[doc["bufferViews"][old]["byteOffset"]: doc["bufferViews"][old]["byteOffset"] + doc["bufferViews"][old]["byteLength"]]
        v["byteOffset"] = len(new_bin)
        new_bin += raw
        new_bin += b"\x00" * ((4 - len(new_bin) % 4) % 4)
        views.append(v)
    for v in views:
        e = v.get("extensions", {}).get("EXT_meshopt_compression")
        if e:
            e["bufferView"] = remap[e["bufferView"]]
    for acc in doc["accessors"]:
        if "bufferView" in acc and acc["bufferView"] in remap:
            acc["bufferView"] = remap[acc["bufferView"]]
        sp = acc.get("sparse")
        if sp:
            sp["indices"]["bufferView"] = remap[sp["indices"]["bufferView"]]
            sp["values"]["bufferView"] = remap[sp["values"]["bufferView"]]
    for img in doc.get("images", []):
        img["bufferView"] = remap[img["bufferView"]]
    doc["bufferViews"] = views
    doc["buffers"][0]["byteLength"] = len(new_bin)

    head = json.dumps(doc, separators=(",", ":")).encode()
    head += b" " * ((4 - len(head) % 4) % 4)
    out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(head) + 8 + len(new_bin))
    out += struct.pack("<II", len(head), 0x4E4F534A) + head
    out += struct.pack("<II", len(new_bin), 0x004E4942) + bytes(new_bin)
    open(path, "wb").write(out)
    return len(buf), len(out)


if __name__ == "__main__":
    for cast in CASTS:
        a, b = compact(cast)
        print(cast, f"{a/1048576:.1f} MB -> {b/1048576:.1f} MB")
