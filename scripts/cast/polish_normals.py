"""Rebuild the cast tangent normal maps so faces stop reading as clay.

The baked Surface normal atlases are 1024x512 low-bitrate JPEGs with almost no
relief (xy stddev ~0.007). This pass keeps UV space untouched and, per texture:

1. upscales and denoises the faint baked structure, then amplifies it;
2. embosses relief from the base colour's own painted features (brow hairs,
   nostril shade, lip seam, eye-socket AO, stubble) via band-pass gradients;
3. layers procedural skin micro-relief: pores plus anisotropic wrinkle flow;
4. finds the face island automatically, spotlights the emboss around it and
   calibrates each character until the face reaches a uniform relief target,
   because soft-painted faces (Mother) otherwise emboss far weaker than high-
   contrast ones (Father).

Reprocessing always starts from the untouched GLBs in CAST_ORIG_DIR so running
the pass twice cannot stack emboss onto emboss. The GLB is repatched append-
only: geometry, materials and every other image keep their exact bufferViews,
only the normal image index is redirected.
"""
import io
import json
import os
import struct

import numpy as np
from PIL import Image, ImageFilter

CASTS = ["joel", "toto", "mother", "father"]
MODELS = "/home/kali/Desktop/game/client/public/models"
ORIG_DIR = os.environ.get("CAST_ORIG_DIR", "/tmp/opencode/glb-backup")

OUT = 2048, 1024          # new atlas resolution (uv space unchanged)
MACRO_GAIN = 3.2          # amplify the (weak) baked structure
BAND_GAIN = .8            # painted-feature emboss, medium band
FINE_GAIN = .5            # stubble / brow hair emboss, high band
PORE_GAIN = .17           # pore dimples
FLOW_GAIN = .18           # wrinkle-flow ridges
MAX_SLOPE = .55           # clamp total xy so detail stays believable
FACE_TARGET = .066        # xy stddev the face island must reach
FACE_WINDOW = 512         # texels of the detected face island
FACE_SPOT = 300           # spotlight falloff radius around the face
JPEG_Q = 95               # subsampling off: normal data is not colour


def smooth(a, sigma):
    """Separable gaussian blur, sigma in texels (PIL, float-safe)."""
    img = Image.fromarray(np.uint8(a))
    return np.asarray(img.filter(ImageFilter.GaussianBlur(sigma)), dtype=np.float32)


def grad_xy(h):
    gy, gx = np.gradient(h)
    return gx, gy


def bands(lum, target):
    """Band-pass heights from base colour luminance in normal-texel space."""
    small = np.asarray(Image.fromarray(np.uint8(lum)).resize(target, Image.LANCZOS), dtype=np.float32) / 255
    lo = smooth(small * 255, 26) / 255
    mid = smooth(small * 255, 7) / 255
    band_b = np.clip(small - mid, -.18, .18) * -1       # raised lit areas, sunk painted shade
    band_h = np.clip(mid - lo, -.22, .22) * -1
    return band_b, band_h


def micro(target, seed):
    """Procedural pore dimples and anisotropic skin flow, uint8 transport clipped."""
    rng = np.random.default_rng(seed)
    w, h = target                           # PIL is (width, height), numpy is (rows, cols)
    pores = np.asarray(smooth(np.clip(rng.standard_normal((h, w)) * 40 + 128, 0, 255).astype(np.uint8), 1.15), dtype=np.float32) / 40
    flow = np.asarray(smooth(np.clip(rng.standard_normal((h // 3, w // 3)) * 32 + 128, 0, 255).astype(np.uint8), 2.2), dtype=np.float32) / 32
    flow = np.asarray(Image.fromarray(np.uint8(np.clip(flow * 32, 0, 255))).resize(target, Image.BILINEAR), dtype=np.float32) / 32
    return pores - pores.mean(), flow - flow.mean()     # stretched: ridges run longer than wide


def find_face(energy):
    """ brightest 512x512 feature window of the atlas: the face island."""
    step = 64
    best, score = None, -1.0
    yy, xx = np.mgrid[0:energy.shape[0]:step, 0:energy.shape[1]:step]
    for y, x in zip(yy.ravel(), xx.ravel()):
        y, x = min(int(y), energy.shape[0] - FACE_WINDOW), min(int(x), energy.shape[1] - FACE_WINDOW)
        s = energy[y:y + FACE_WINDOW, x:x + FACE_WINDOW].mean()
        if s > score:
            best, score = (y, x), s
    return best


def spotlight(face):
    y, x = face
    yy, xx = np.mgrid[0:OUT[1], 0:OUT[0]]
    d2 = (yy - (y + FACE_WINDOW / 2)) ** 2 + (xx - (x + FACE_WINDOW / 2)) ** 2
    return 1 + 1.3 * np.exp(-d2 / (2 * FACE_SPOT * FACE_SPOT))


def relief(gx0, gy0, band_b, band_h, pores, flow, focus, hf_norm, detail_scale):
    gx, gy = gx0.copy(), gy0.copy()
    for gain, h in ((BAND_GAIN * hf_norm, band_b), (FINE_GAIN * hf_norm, band_h)):
        hx, hy = grad_xy(h)
        gx += np.clip(hx * -gain * focus, -.3, .3) * detail_scale
        gy += np.clip(hy * -gain * focus, -.3, .3) * detail_scale
    for gain, h in ((PORE_GAIN, pores), (FLOW_GAIN, flow)):
        hx, hy = grad_xy(h)
        gx += np.clip(hx * -gain, -.2, .2)
        gy += np.clip(hy * -gain, -.2, .2)
    slope = np.hypot(gx, gy)
    scale = np.where(slope > MAX_SLOPE, MAX_SLOPE / np.maximum(slope, 1e-6), 1.0)
    return gx * scale, gy * scale


def encode(gx, gy):
    vec = np.stack([gx, gy, np.sqrt(np.clip(1 - gx * gx - gy * gy, .12, 1))], -1)
    vec /= np.linalg.norm(vec, axis=2, keepdims=True)
    enc = io.BytesIO()
    Image.fromarray(np.uint8((vec * .5 + .5) * 255)).save(enc, "JPEG", quality=JPEG_Q, subsampling=0, optimize=True)
    return enc.getvalue()


def read_glb(path):
    buf = open(path, "rb").read()
    length = struct.unpack_from("<I", buf, 12)[0]
    doc = json.loads(buf[20:20 + length])
    pad = (4 - (20 + length + 8) % 4) % 4
    return buf, doc, buf[20 + length + 8 + pad:]


def bytes_of_image(doc, binchunk, index):
    img = doc["images"][index]
    view = doc["bufferViews"][img["bufferView"]]
    return binchunk[view["byteOffset"]:view["byteOffset"] + view["byteLength"]]


def rebuild(cast, original=None, output=None):
    original = original or os.path.join(ORIG_DIR, f"{cast}.orig.glb")
    output = output or os.path.join(MODELS, f"{cast}.glb")
    buf, doc, bin_old = read_glb(original)
    body = next(i for i, m in enumerate(doc["materials"]) if m["name"].startswith("Skin"))
    normal_ref = doc["materials"][body]["normalTexture"]["index"]
    base_ref = doc["materials"][body]["pbrMetallicRoughness"]["baseColorTexture"]["index"]

    n = np.asarray(Image.open(io.BytesIO(bytes_of_image(doc, bin_old, normal_ref))).convert("RGB").resize(OUT, Image.LANCZOS), dtype=np.float32) / 255
    xy = n[:, :, :2] * 2 - 1
    base = np.asarray(Image.open(io.BytesIO(bytes_of_image(doc, bin_old, base_ref))).convert("L").resize(OUT, Image.LANCZOS), dtype=np.float32)
    band_b, band_h = bands(base, OUT)
    pores, flow = micro(OUT, sum(ord(c) for c in cast) % 9973 + 17)

    face = find_face(smooth(np.abs(band_h) * 255 + np.abs(band_b) * 120, 30))
    focus = spotlight(face)
    hf = max(float(np.abs(band_h).mean() + np.abs(band_b).mean()), 2e-4)
    hf_norm = float(np.clip(.028 / hf, .8, 2.4))        # equalise soft- and hard-painted faces
    gx0, gy0 = xy[:, :, 0] * MACRO_GAIN, xy[:, :, 1] * MACRO_GAIN

    scale = 1.0
    for _ in range(4):
        gx, gy = relief(gx0, gy0, band_b, band_h, pores, flow, focus, hf_norm, scale)
        y, x = face
        measured = np.stack([gx, gy], -1)[y:y + FACE_WINDOW, x:x + FACE_WINDOW].std()
        if measured >= FACE_TARGET * .98:
            break
        scale = min(scale * FACE_TARGET / max(measured, 1e-4), 2.6)
    data = encode(gx, gy)

    target = doc  # regenerate the whole file from the untouched original every pass
    normal_ref = target["materials"][body]["normalTexture"]["index"]
    offset = (len(bin_old) + 3) & ~3
    target["bufferViews"].append({"buffer": 0, "byteOffset": offset, "byteLength": len(data)})
    target["images"][normal_ref] = {"name": "Surface normal", "mimeType": "image/jpeg", "bufferView": len(target["bufferViews"]) - 1}
    body_bin = bin_old + b"\x00" * (offset - len(bin_old)) + data
    body_bin += b"\x00" * ((4 - len(body_bin) % 4) % 4)
    target["buffers"][0]["byteLength"] = len(body_bin)
    head = json.dumps(target, separators=(",", ":")).encode()
    head += b" " * ((4 - len(head) % 4) % 4)
    out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(head) + 8 + len(body_bin))
    out += struct.pack("<II", len(head), 0x4E4F534A) + head
    out += struct.pack("<II", len(body_bin), 0x004E4942) + body_bin
    open(output, "wb").write(out)
    return dict(face=face, hf=round(hf, 4), hf_norm=round(hf_norm, 2), scale=round(scale, 2),
                face_std=round(float(np.stack([gx, gy], -1)[face[0]:face[0] + FACE_WINDOW, face[1]:face[1] + FACE_WINDOW].std()), 4),
                atlas_std=round(float(np.stack([gx, gy], -1).std()), 4), kb=len(data) // 1024)


if __name__ == "__main__":
    for cast in CASTS:
        print(cast, "->", rebuild(cast))
