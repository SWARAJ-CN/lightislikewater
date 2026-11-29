"""Break the airbrush flatness of cast skin albedo and add oily roughness zones.

AAA skin sells on chroma variation: red/yellow blotches at several scales,
fine pore grain, slightly desaturated base, an oily T-zone that reads glossier
in the roughness map. This pass only touches the two body textures inside the
detected face island (all math runs on that local window, not the full atlas),
through a skin-gamut mask so hair, brows and saturated lips keep their values.
"""
import io
import json
import struct

import numpy as np
from PIL import Image, ImageFilter

if __package__:
    from .polish_normals import bytes_of_image, smooth, bands, find_face, OUT
else:
    from polish_normals import bytes_of_image, smooth, bands, find_face, OUT

MODELS = "/home/kali/Desktop/game/client/public/models"
ORIG = "/tmp/opencode/glb-backup"
import os
MODELS = os.environ.get("CAST_MODELS", MODELS)
CASTS = ["joel", "toto", "mother", "father"]


def split(path):
    buf = open(path, "rb").read()
    length = struct.unpack_from("<I", buf, 12)[0]
    doc = json.loads(buf[20:20 + length])
    pad = (4 - (20 + length + 8) % 4) % 4
    return bytearray(buf), doc, 20 + length + 8 + pad


def noise(rng, grid, upscale, sigma, amp):
    small = np.clip(rng.standard_normal(grid).astype(np.float32) * amp + 128, 0, 255)
    big = np.asarray(Image.fromarray(np.uint8(small)).resize(upscale, Image.BILINEAR), dtype=np.float32)
    return smooth(big, sigma) / amp - 128 / amp


def process(cast, original=None, output=None):
    original = original or f"{ORIG}/{cast}.orig.glb"
    output = output or f"{MODELS}/{cast}.glb"
    obuf, odoc, ooff = split(original)
    obin = bytes(obuf[ooff:])
    body = next(i for i, m in enumerate(odoc["materials"]) if m["name"].startswith("Skin"))
    base_ref = odoc["materials"][body]["pbrMetallicRoughness"]["baseColorTexture"]["index"]
    rough_ref = odoc["materials"][body]["pbrMetallicRoughness"]["metallicRoughnessTexture"]["index"]
    full = Image.open(io.BytesIO(bytes_of_image(odoc, obin, base_ref))).convert("RGB")
    W, H = full.size
    base = np.asarray(full, dtype=np.float32)

    # face window (detected in normal-atlas space, lifted to native texels)
    lum_o = np.asarray(Image.fromarray(np.uint8(base)).convert("L").resize(OUT, Image.LANCZOS), dtype=np.float32)
    band_b, band_h = bands(lum_o, OUT)
    fy, fx = find_face(smooth(np.abs(band_h) * 255 + np.abs(band_b) * 120, 30))
    y0 = max(int(fy * H / OUT[1]) - 40, 0)
    x0 = max(int(fx * W / OUT[0]) - 40, 0)
    y1 = min(y0 + int(512 * H / OUT[1]) + 80, H)
    x1 = min(x0 + int(512 * W / OUT[0]) + 80, W)
    win = base[y0:y1, x0:x1]
    h, w = win.shape[:2]

    rgb = win / 255
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    l = rgb.mean(2)
    # adaptive skin seed: median colour of the central face band (nose/cheeks)
    seed = np.median(rgb[int(h * .40):int(h * .62), int(w * .38):int(w * .62)].reshape(-1, 3), 0)
    dist = np.sqrt(((rgb - seed) ** 2).sum(2))
    skin = (dist < .135) & (l > .20) & (r > g) & (g >= b - .06) & (rgb[..., 0] - rgb[..., 2] > .02)
    skin = np.asarray(Image.fromarray(np.uint8(skin * 255)).filter(ImageFilter.GaussianBlur(2))) > 40

    rng = np.random.default_rng(sum(ord(c) for c in cast) * 17 + 3)
    blot_l = noise(rng, (h // 2, w // 2), (w, h), 8, 24)
    blot_c = noise(rng, (h // 2, w // 2), (w, h), 22, 24)
    grain = noise(rng, (h, w), (w, h), .8, 32)
    cool = noise(rng, (h // 4, w // 4), (w, h), 14, 24)
    warmth = .022 * blot_c + .013 * blot_l + .012 * grain
    bright = .020 * blot_l + .014 * grain
    yy = np.linspace(0, 1, h)[:, None]
    cheek = np.exp(-((yy - .55) / .22) ** 2) * .02

    out = rgb.copy()
    mixed = np.dstack([
        out[..., 0] * (1 + warmth + bright + cheek) - cool * .006,
        out[..., 1] * (1 + bright) + cool * .0015,
        out[..., 2] * (1 - warmth * .5 + bright) + cool * .0045])
    grey = mixed.mean(2, keepdims=True)
    mixed = grey + (mixed - grey) * .96
    out = np.where(skin[..., None], np.clip(mixed, 0, 1), rgb)

    base[y0:y1, x0:x1] = out * 255
    enc = io.BytesIO()
    Image.fromarray(np.uint8(np.clip(base, 0, 255))).save(enc, "JPEG", quality=90, optimize=True)
    base_data = enc.getvalue()
    del base, full

    # roughness (ORM: G channel), same window lifted to its resolution
    rimg = Image.open(io.BytesIO(bytes_of_image(odoc, obin, rough_ref))).convert("RGB")
    RW, RH = rimg.size
    rough = np.asarray(rimg, dtype=np.float32)
    wx0, wx1 = int(x0 * RW / W), int(x1 * RW / W)
    wy0, wy1 = int(y0 * RH / H), int(y1 * RH / H)
    wh, ww = wy1 - wy0, wx1 - wx0
    blot_r = np.asarray(Image.fromarray(np.uint8(np.clip(blot_l * 2 + 128, 0, 255))).resize((ww, wh), Image.BILINEAR), dtype=np.float32) / 2 - 64
    mask_r = np.asarray(Image.fromarray(np.uint8(np.clip(skin * 255, 0, 255))).resize((ww, wh), Image.BILINEAR), dtype=np.float32) > 60
    tzone = (np.exp(-((np.arange(wh) - wh * .42) / (wh * .12)) ** 2)[:, None]
             * np.exp(-((np.arange(ww) - ww * .5) / (ww * .06)) ** 2))
    rough[wy0:wy1, wx0:wx1, 1] = np.clip(rough[wy0:wy1, wx0:wx1, 1] + (blot_r * .3 - 9 * tzone) * mask_r, 0, 255)
    enc = io.BytesIO()
    Image.fromarray(np.uint8(rough)).save(enc, "JPEG", quality=92, subsampling=0, optimize=True)
    rough_data = enc.getvalue()

    buf, doc, off = split(output)
    cur_body = next(i for i, m2 in enumerate(doc["materials"]) if m2["name"].startswith("Skin"))
    tex_base = doc["materials"][cur_body]["pbrMetallicRoughness"]["baseColorTexture"]["index"]
    tex_rough = doc["materials"][cur_body]["pbrMetallicRoughness"]["metallicRoughnessTexture"]["index"]

    def append(data, name, mime):
        offset = (len(buf) - off + 3) & ~3
        doc["bufferViews"].append({"buffer": 0, "byteOffset": offset, "byteLength": len(data)})
        doc["images"].append({"name": name, "mimeType": mime, "bufferView": len(doc["bufferViews"]) - 1})
        buf.extend(b"\x00" * (offset + off - len(buf)))
        buf.extend(data)
        return len(doc["images"]) - 1

    doc["textures"][tex_base]["source"] = append(base_data, "Base color", "image/jpeg")
    doc["textures"][tex_rough]["source"] = append(rough_data, "Material roughness", "image/jpeg")
    doc["buffers"][0]["byteLength"] = len(buf) - off
    head = json.dumps(doc, separators=(",", ":")).encode()
    head += b" " * ((4 - len(head) % 4) % 4)
    binchunk = bytes(buf[off:])
    binchunk += b"\x00" * ((4 - len(binchunk) % 4) % 4)
    outb = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(head) + 8 + len(binchunk))
    outb += struct.pack("<II", len(head), 0x4E4F534A) + head
    outb += struct.pack("<II", len(binchunk), 0x004E4942) + binchunk
    open(output, "wb").write(outb)
    return dict(skin_px=int(skin.sum()), base_kb=len(base_data) // 1024, rough_kb=len(rough_data) // 1024)


if __name__ == "__main__":
    for cast in CASTS:
        print(cast, "->", process(cast))
