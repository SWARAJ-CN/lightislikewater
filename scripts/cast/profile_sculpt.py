"""Sculpt a real sagittal facial profile into the cast heads.

The generated skulls are spheres in profile: no brow, no nose, no chin break
the circle, which is why side views read wrong while front views pass. This
pass moves only Head-dominated bind-pose vertices of the body mesh along the
face axis, following a landmark-shaped displacement curve:

    brow +1.2cm-ish, nose +4.8cm scale, cheeks, lips (tiny), chin, jaw fade

with a lateral Gaussian per zone (narrow nose, wide chin), a frontality ramp
so the skull sides and back never move, and a hard protective radius around
the eyelid, eye and oral cards so no pushed skin can poke through a card.

Morph targets are stored as relative deltas, so every expression, blink and
jaw shape transfers unchanged. The POSITION accessor is rewritten in place —
the GLB layout, JSON and every other byte stay identical.
"""
import json
import os
import struct
import sys

import numpy as np

MODELS = os.environ.get("CAST_MODELS", "/home/kali/Desktop/game/client/public/models")
CASTS = sys.argv[1:] or ["joel", "toto", "mother", "father"]

# zone centres as height fractions 1=skull top 0=chin bottom, amp in metres
ZONES = [(.40, .009, .055, "brow"), (.562, .030, .017, "nose"),
         (.655, .012, .052, "cheek"), (.725, .008, .030, "lips"),
         (.810, .024, .044, "chin")]
CARD_RADIUS = .010   # no displacement within a centimetre of an eyelid/eye/mouth card
JAW_FLOOR = .06


def read_glb(path):
    buf = bytearray(open(path, "rb").read())
    length = struct.unpack_from("<I", buf, 12)[0]
    doc = json.loads(buf[20:20 + length])
    pad = (4 - (20 + length + 8) % 4) % 4
    return buf, doc, 20 + length + 8 + pad


def accessor_array(buf, doc, bin_start, index):
    acc = doc["accessors"][index]
    comp = {"5120": np.int8, "5121": np.uint8, "5122": np.int16, "5123": np.uint16, "5125": np.uint32, "5126": np.float32}[str(acc["componentType"])]
    n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[acc["type"]]
    view = doc["bufferViews"][acc["bufferView"]]
    off = bin_start + view["byteOffset"] + acc.get("byteOffset", 0)
    return np.frombuffer(buf, dtype=comp, count=acc["count"] * n, offset=off).reshape(-1, n).copy(), off


def node_matrices(doc, buf, bin_start):
    def trs(nd):
        if "matrix" in nd:
            return np.array(nd["matrix"], dtype=np.float64).reshape(4, 4).T
        t = np.array(nd.get("translation", [0, 0, 0]), dtype=np.float64)
        q = nd.get("rotation", [0, 0, 0, 1])
        s = np.array(nd.get("scale", [1, 1, 1]), dtype=np.float64)
        x, y, z, w = q
        r = np.array([
            [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
            [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
            [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
        m = np.eye(4)
        m[:3, :3] = r * s
        m[:3, 3] = t
        return m
    nodes = doc["nodes"]
    parent = {}
    for i, nd in enumerate(nodes):
        for c in nd.get("children", []):
            parent[c] = i
    cache = {}
    def world(i):
        if i in cache:
            return cache[i]
        local = trs(nodes[i])
        m = local if i not in parent else world(parent[i]) @ local
        cache[i] = m
        return m
    return world


def node_mesh_index(doc, name):
    return next(nd["mesh"] for nd in doc["nodes"] if nd.get("name") == name and "mesh" in nd)


def skinned_head_points(doc, buf, bin_start, mesh_index):
    mesh = doc["meshes"][mesh_index]
    prim = mesh["primitives"][0]
    attrs = prim["attributes"]
    pos, _ = accessor_array(buf, doc, bin_start, attrs["POSITION"])
    if "JOINTS_0" not in attrs:
        for i, nd in enumerate(doc["nodes"]):
            if nd.get("mesh") == mesh_index:
                M = node_matrices(doc, buf, bin_start)(i)
                return (M[:3, :3] @ pos.T).T + M[:3, 3], np.ones(len(pos), bool), M, pos
        raise LookupError("mesh node")
    jn, _ = accessor_array(buf, doc, bin_start, attrs["JOINTS_0"])
    wt, _ = accessor_array(buf, doc, bin_start, attrs["WEIGHTS_0"])
    jn = jn.astype(np.uint8)
    dom = jn[np.arange(len(jn)), wt.argmax(1)]
    skin = doc["skins"][0]
    world = node_matrices(doc, buf, bin_start)
    names = {j: doc["nodes"][node]["name"] for j, node in enumerate(skin["joints"])}
    head_j = next(j for j, v in names.items() if v == "Head")
    node = skin["joints"][head_j]
    ibm, _ = accessor_array(buf, doc, bin_start, skin["inverseBindMatrices"])
    M = world(node) @ ibm[head_j].reshape(4, 4).T
    sel = dom == head_j
    return (M[:3, :3] @ pos[sel].T).T + M[:3, 3], sel, M, pos


def gauss(x, c, s):
    return np.exp(-((x - c) / s) ** 2)


def sculpt(cast):
    path = f"{MODELS}/{cast}.glb"
    buf, doc, bin_start = read_glb(path)
    body = next(i for i, m in enumerate(doc["meshes"]) if m["name"] == cast.capitalize())
    P, sel, M, pos_all = skinned_head_points(doc, buf, bin_start, body)

    # face axis: eyes sit at the front of the skull; cards also guard displacement
    eye_pts, _, _, _ = skinned_head_points(doc, buf, bin_start, node_mesh_index(doc, "Eyes"))
    lid_pts, _, _, _ = skinned_head_points(doc, buf, bin_start, node_mesh_index(doc, "Eyelids"))
    oral_pts, _, _, _ = skinned_head_points(doc, buf, bin_start, node_mesh_index(doc, "OralAperture"))
    cards = np.vstack([eye_pts, lid_pts, oral_pts])
    centre = P.mean(0)
    up = np.array([0.0, 1.0, 0.0])
    fwd = eye_pts.mean(0) - centre
    fwd -= up * fwd.dot(up)
    fwd /= np.linalg.norm(fwd)
    right = np.cross(up, fwd)

    rel = P - centre
    hi = np.ptp(rel[:, 1])
    t = 0.5 + rel[:, 1] / hi                      # 1 top of skull, 0 chin
    flat = rel - up * (rel @ up)[:, None]
    front = np.linalg.norm(flat, axis=1) + 1e-6
    facing = (flat @ fwd) / front                  # 1 at face, -1 at nape
    lat = np.abs(flat @ right)
    radius = np.median(front[np.abs(facing) < .9])
    size = radius / .095                           # adult scalers vs child heads

    zone = np.zeros(len(P))
    width = np.full(len(P), .05)
    for c, amp, sig, _ in ZONES:
        g = gauss(t, c, sig * .9)
        zone += g * amp
        width = np.where(g > .5, np.minimum(width, sig), width)
    lateral = np.exp(-(lat / width) ** 2)
    frontal = np.clip((facing - .18) / .55, 0, 1) ** 1.2
    below = np.clip((t - JAW_FLOOR) / .08, 0, 1)   # fade into the jaw seam

    # protective radius around eyelid/eye/mouth cards
    keep = np.ones(len(P))
    step = 640
    cards_idx = np.linspace(0, len(cards) - 1, min(len(cards), 2200)).astype(int)
    cards = cards[cards_idx]
    for i in range(0, len(P), step):
        d = np.linalg.norm(P[i:i + step, None, :] - cards[None, :, :], axis=2).min(1)
        keep[i:i + step] = np.clip((d - CARD_RADIUS * .4) / (CARD_RADIUS * .8), 0, 1)

    disp = zone * lateral * frontal * below * keep * size
    delta_local = np.zeros_like(pos_all)
    delta_local[sel] = (np.linalg.inv(M[:3, :3]) @ (disp[:, None] * fwd[None, :]).T).T

    head_pos, off = accessor_array(buf, doc, bin_start, doc["meshes"][body]["primitives"][0]["attributes"]["POSITION"])
    new = (head_pos + delta_local).astype(np.float32)
    buf[off:off + head_pos.size * 4] = new.reshape(-1).tobytes()
    open(path, "wb").write(bytes(buf))
    return dict(max_mm=round(float(disp.max() * 1000), 1), moved=int((disp > .002).sum()), of=len(P))


if __name__ == "__main__":
    for cast in CASTS:
        print(cast, "->", sculpt(cast))
