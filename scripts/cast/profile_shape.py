"""One mild, smooth pass toward a human sagittal profile — v2.

v1 compounded four heavy pullbacks, jagged per-band interpolation and a
static hair shell: the face wall sank under the wig and the silhouette went
kinked and hollow. This version, from pristine geometry:

* measures the current curve on fine bands and gaussian-smooths it, so the
  delta curve has no steps;
* blends only 55% toward the human template (suggestive, not overdone);
* runs ONE pass with a hard +-9 mm travel limit;
* moves the hair shell with the skin above the hairline, so cards can never
  float off the face;
* damps displacement in the eye and mouth bands where cards are anchored.
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from profile_sculpt import read_glb, skinned_head_points, node_mesh_index

MODELS = os.environ.get("CAST_MODELS", "/home/kali/Desktop/game/client/public/models")
CASTS = sys.argv[1:] or ["joel", "toto", "mother", "father"]

FINE = np.linspace(0, 1, 41)                     # chin -> skull top
BANDS = np.array([.02, .08, .16, .24, .32, .40, .46, .52, .58, .66, .76, .86, 1.00])
ADULT = np.array([.40, .58, .74, .83, .70, .68, .74, 1.00, .92, .80, .78, .72, .55])
CHILD = np.array([.46, .60, .70, .74, .66, .66, .74, 1.00, .90, .82, .82, .78, .62])
STRENGTH = .55
MAX_OUT, MAX_IN = .009, .010                     # one pass, millimetre scale
CARD_RADIUS = .008


def gauss(x, c, s):
    return np.exp(-((x - c) / s) ** 2)


def smooth_grid(vals, sigma):
    k = np.arange(-6, 7)
    w = gauss(k, 0, sigma)
    w /= w.sum()
    pad = np.concatenate([np.repeat(vals[0], 6), vals, np.repeat(vals[-1], 6)])
    return np.convolve(pad, w, "valid")


def frame(doc, buf, bs, cast):
    body = next(i for i, m in enumerate(doc["meshes"]) if m["name"] == cast.capitalize())
    P, sel, M, pos_all = skinned_head_points(doc, buf, bs, body)
    eye, _, _, _ = skinned_head_points(doc, buf, bs, node_mesh_index(doc, "Eyes"))
    lid, _, _, _ = skinned_head_points(doc, buf, bs, node_mesh_index(doc, "Eyelids"))
    oral, _, _, _ = skinned_head_points(doc, buf, bs, node_mesh_index(doc, "OralAperture"))
    centre = P.mean(0)
    up = np.array([0., 1., 0.])
    fwd = eye.mean(0) - centre
    fwd -= up * fwd.dot(up)
    fwd /= np.linalg.norm(fwd)
    right = np.cross(up, fwd)
    return P, sel, M, pos_all, centre, fwd, right, up, eye, lid, oral, body


def bands_of(rel, up, fwd, right):
    hi = np.ptp(rel[:, 1])
    t = .5 + rel[:, 1] / hi
    depth = rel @ fwd / hi
    return t, depth, np.abs(rel @ right), (rel @ fwd) / (np.linalg.norm(rel, axis=1) + 1e-6), hi


def shape(cast, path=None):
    path = path or f"{MODELS}/{cast}.glb"
    buf, doc, bs = read_glb(path)
    P, sel, M, pos_all, centre, fwd, right, up, eye, lid, oral, body = frame(doc, buf, bs, cast)
    t, depth, lat, frontality, hi = bands_of(P - centre, up, fwd, right)
    te, tm = float((eye.mean(0) - centre)[1] / hi + .5), float((oral.mean(0) - centre)[1] / hi + .5)

    nose = np.max(depth[(t > .48) & (t < .60) & (lat < .1)])
    coarse = np.interp(FINE, BANDS, ADULT if cast in ("mother", "father") else CHILD)
    cur = np.zeros(len(FINE))
    for i, b in enumerate(FINE):
        m = (lat < .06) & (np.abs(t - b) < .03)
        cur[i] = depth[m].max() if m.sum() > 10 else np.nan
    for i in np.where(np.isnan(cur))[0]:
        cur[i] = cur[int(np.nanargmin(np.abs(FINE - FINE[i])))]
    cur = smooth_grid(cur, 2.5)

    # template (fraction of nose protrusion) into the same hi-normalised units as cur
    nose_frac = nose                                       # depth was normalised by hi already
    delta = STRENGTH * (coarse * nose_frac - cur) * hi
    delta = np.clip(delta, -MAX_IN, MAX_OUT)
    delta = smooth_grid(delta, 2.0)               # kill any residual steps
    delta *= 1 - .75 * gauss(FINE, te, .05) - .6 * gauss(FINE, tm, .04)

    disp = np.interp(t, FINE, delta)
    width = (.07 + .09 * np.abs(t - .5)) * hi
    lateral = np.exp(-(lat / width) ** 2)
    frontal = np.clip((frontality - .28) / .45, 0, 1)
    keep = np.ones(len(P))
    cards = np.vstack([eye, lid, oral])
    cards = cards[np.linspace(0, len(cards) - 1, min(len(cards), 2400)).astype(int)]
    for i in range(0, len(P), 640):
        d = np.linalg.norm(P[i:i + 640, None, :] - cards[None, :, :], axis=2).min(1)
        keep[i:i + 640] = np.clip((d - CARD_RADIUS * .4) / (CARD_RADIUS * .8), 0, 1)
    d_body = np.clip(disp * lateral * frontal * keep, -MAX_IN, MAX_OUT)

    def write_mesh(mi, delta_fn):
        acc = doc["accessors"][doc["meshes"][mi]["primitives"][0]["attributes"]["POSITION"]]
        view = doc["bufferViews"][acc["bufferView"]]
        off = bs + view["byteOffset"] + acc.get("byteOffset", 0)
        pos = np.frombuffer(buf, dtype=np.float32, count=acc["count"] * 3, offset=off).reshape(-1, 3).copy()
        pos += delta_fn
        buf[off:off + pos.nbytes] = pos.astype(np.float32).tobytes()

    delta_local = np.zeros_like(pos_all)
    delta_local[sel] = (np.linalg.inv(M[:3, :3]) @ (d_body[:, None] * fwd[None, :]).T).T
    write_mesh(body, delta_local)

    # hair follows the forehead/brow zone of the same field, no floating shell
    try:
        hmi = node_mesh_index(doc, "Combed hair")
        HP, hsel, HM, hpos = skinned_head_points(doc, buf, bs, hmi)
    except StopIteration:
        HP = None
    if HP is not None and len(HP) > 100:
        ht, hd, hlat, hf, hhi = bands_of(HP - centre, up, fwd, right)
        hdisp = np.interp(ht, FINE, delta)
        band = gauss(ht, .62, .16)                # brow/forehead crown contact zone
        hh = np.clip(hdisp * np.exp(-(hlat / (.10 * hhi)) ** 2) * np.clip((hf - .2) / .4, 0, 1) * band * 1.25, -MAX_IN, MAX_OUT)
        hdl = np.zeros_like(hpos)
        hdl[hsel] = (np.linalg.inv(HM[:3, :3]) @ (hh[:, None] * fwd[None, :]).T).T
        hacc = doc["accessors"][doc["meshes"][hmi]["primitives"][0]["attributes"]["POSITION"]]
        hv = doc["bufferViews"][hacc["bufferView"]]
        hoff = bs + hv["byteOffset"] + hacc.get("byteOffset", 0)
        hpos = np.frombuffer(buf, dtype=np.float32, count=hacc["count"] * 3, offset=hoff).reshape(-1, 3).copy()
        hpos += hdl
        buf[hoff:hoff + hpos.nbytes] = hpos.astype(np.float32).tobytes()

    open(path, "wb").write(bytes(buf))
    return dict(max_mm=round(float(np.abs(d_body).max() * 1000), 1),
                nose_cm=round(nose * hi * 100, 1), eye_band=round(te, 2), mouth_band=round(tm, 2))


if __name__ == "__main__":
    for cast in CASTS:
        print(cast, "->", shape(cast))
