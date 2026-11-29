"""Sagittal profile audit: measure each head's silhouette outline and compare
against a canonical human infant/adult profile curve."""
import os
import sys

import numpy as np

sys.path.insert(0, "/home/kali/Desktop/game/scripts/cast")
from profile_sculpt import read_glb, skinned_head_points, node_mesh_index

MODELS = os.environ.get("CAST_MODELS", "/home/kali/Desktop/game/client/public/models")
CASTS = ["joel", "toto", "mother", "father"]

# Canonical human profile, depth as a fraction of skull radius vs height band
# (1 = skull top, 0 = chin). Infant/child heads keep a tall forehead and a
# receding chin; adults reverse that.
HUMAN = {
    "child": [(1.0, .98), (.86, .95), (.74, .90), (.62, .86), (.52, .93),
              (.44, .84), (.34, .72), (.24, .70), (.14, .74), (.05, .62)],
    "adult": [(1.0, .98), (.86, .93), (.74, .86), (.62, .84), (.52, .94),
              (.44, .82), (.34, .74), (.24, .80), (.14, .80), (.05, .66)]
}
KIND = {"joel": "child", "toto": "child", "mother": "adult", "father": "adult"}


def outline(doc, buf, bs, cast):
    body = next(i for i, m in enumerate(doc["meshes"]) if m["name"] == cast.capitalize())
    P, sel, M, pos_all = skinned_head_points(doc, buf, bs, body)
    eye, _, _, _ = skinned_head_points(doc, buf, bs, node_mesh_index(doc, "Eyes"))
    centre = P.mean(0)
    up = np.array([0., 1., 0.])
    fwd = eye.mean(0) - centre
    fwd -= up * fwd.dot(up)
    fwd /= np.linalg.norm(fwd)
    right = np.cross(up, fwd)
    rel = P - centre
    hi = np.ptp(rel[:, 1])
    depth = rel @ fwd
    lat = rel @ right
    t = .5 + rel[:, 1] / hi                     # 1 top, 0 chin
    radius = np.median(np.abs(depth))
    # silhouette = the outermost forward point of the near-midline slab
    slab = np.abs(lat) < radius * .18
    edges = np.linspace(0, 1, 21)
    prof = []
    for lo, hi_ in zip(edges[:-1], edges[1:]):
        m = slab & (t >= lo) & (t < hi_)
        prof.append(depth[m].max() / radius if m.any() else np.nan)
    return np.array(prof), radius, np.nanmean([np.ptp(rel[:, 0]), np.ptp(rel[:, 1]), np.ptp(rel[:, 2])])


def report(cast):
    buf, doc, bs = read_glb(f"{MODELS}/{cast}.glb")
    prof, radius, mean_extent = outline(doc, buf, bs, cast)
    tmpl = HUMAN[KIND[cast]]
    ty = np.array([p[0] for p in tmpl])[::-1]
    td = np.array([p[1] for p in tmpl])[::-1]
    # our band axis runs 0(chin)->1(top) like the template's height fraction
    ours = np.interp(ty, np.linspace(0, 1, len(prof)), np.nan_to_num(prof, nan=0.))
    print(f"\n{cast}  (skull radius {radius*100:.1f} cm, {KIND[cast]})")
    print("  band%:", "".join(f"{v:>5.0f}" for v in ty * 100))
    print("  human:", "".join(f"{v:5.2f}" for v in td))
    print("  ours  :", "".join(f"{v:5.2f}" for v in ours))
    dev = ours - td
    worst = int(np.argmax(np.abs(dev)))
    print(f"  worst deviation {dev[worst]:+.2f} radius at band {int(ty[worst]*100)}% "
          f"({'recessed' if dev[worst] < 0 else 'bulging'})")
    return dev, ty


for cast in CASTS:
    report(cast)
