"""Bake the fine hair ribbons. Their vertex colours already carry the cast pigment."""
import argparse
import io
import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image

SIZE = (512, 1024)


def fibre_maps(name):
    width, height = SIZE
    y, x = np.mgrid[:height, :width].astype('f')
    x = (x + .5) / width
    y = (y + .5) / height
    rng = np.random.default_rng(101 + sum(map(ord, name)))
    coverage = np.zeros_like(x)
    relief = np.zeros_like(x)
    value = np.zeros_like(x)
    # The shafts overlap at the root, then fan and separate at the tip.
    # Keep opaque cores broader than the gaps so the mip chain retains coverage.
    for i in range(17):
        phase = rng.uniform(-np.pi, np.pi)
        center = (i + .5) / 17 + .009 * np.sin(y * 7 + phase) + .013 * np.sin(y * 3.5 + i * .19)
        radius = rng.uniform(.033, .045) * (1 - .48 * y**3)
        lateral = (x - center) / radius
        shaft = np.clip((1 - np.abs(lateral)) * 4.0, 0, 1)
        end = rng.uniform(.84, 1.04)
        shaft *= np.clip((end - y) / .07, 0, 1)
        value += shaft * (.81 + .15 * rng.random() + .035 * np.cos(lateral * 2.5))
        relief += shaft * np.sqrt(np.maximum(0, 1 - lateral**2))
        coverage += shaft
    modulation = value / np.maximum(coverage, .001)
    silhouette = np.clip(np.minimum(x, 1-x) / .09, 0, 1)
    alpha = np.clip(coverage, 0, 1) * silhouette
    # Leave highlights to the moving light. Encode only relative fibre colour,
    # root darkening and longitudinal striations atop the per-lock pigmentation.
    grain = .023 * np.sin(2*np.pi*(x*48 + .28*np.sin(y*8 + x*2)))
    pigment = np.where(coverage > .01, modulation + grain - .10*np.exp(-y*8), .85)
    rgb = np.clip(pigment[..., None] * [250, 248, 245], 0, 255)
    color = np.uint8(np.dstack([rgb, 255*alpha]))
    dv, du = np.gradient(relief)
    normal = np.stack([-du*2.6, dv*1.2, np.ones_like(x)], axis=-1)
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
    out = io.BytesIO()
    Image.fromarray(color).save(out, 'PNG', optimize=True)
    normal_out = io.BytesIO()
    Image.fromarray(np.uint8((normal*.5+.5)*255)).save(normal_out,'JPEG',quality=94,subsampling=0,optimize=True)
    return out.getvalue(), normal_out.getvalue()


def rebuild(name, path):
    path = Path(path)
    raw = path.read_bytes()
    length = struct.unpack_from('<I', raw, 12)[0]
    doc = json.loads(raw[20:20+length])
    binary = bytearray(raw[28+length:])
    mat = next(m for m in doc['materials'] if m['name']=='Combed hair')
    color, normal = fibre_maps(name)
    def append_image(label, data, mime):
        binary.extend(bytes(-len(binary)%4))
        view = len(doc['bufferViews'])
        doc['bufferViews'].append({'buffer':0,'byteOffset':len(binary),'byteLength':len(data)})
        binary.extend(data)
        doc['images'].append({'name':label,'mimeType':mime,'bufferView':view})
        return len(doc['images'])-1

    base = mat['pbrMetallicRoughness']['baseColorTexture']['index']
    doc['textures'][base]['source'] = append_image('Hair fibres',color,'image/png')
    relief = append_image('Hair normal',normal,'image/jpeg')
    if 'normalTexture' in mat:
        doc['textures'][mat['normalTexture']['index']]['source'] = relief
    else:
        mat['normalTexture']={'index':len(doc['textures']),'scale':.72}
        doc['textures'].append({'source':relief,'sampler':0})
    mat.update(alphaCutoff=.34)
    mat['normalTexture']['scale']=.72
    binary.extend(bytes(-len(binary)%4))
    doc['buffers'][0]['byteLength']=len(binary)
    header=json.dumps(doc,separators=(',',':')).encode()
    header+=b' '*(-len(header)%4)
    path.write_bytes(struct.pack('<4sII',b'glTF',2,28+len(header)+len(binary))+
                     struct.pack('<I4s',len(header),b'JSON')+header+
                     struct.pack('<I4s',len(binary),b'BIN\0')+binary)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('models', type=Path, nargs='+')
    for path in parser.parse_args().models:
        rebuild(path.stem, path)
