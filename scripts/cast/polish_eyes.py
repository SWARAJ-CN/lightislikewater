"""Bake movable iris/sclera plates in the same projection as the fitted lids."""
import argparse
import io
import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import map_coordinates

from .eyelids import EYES
from .portrait_fit import LIDS
from .surfaces import Body, CAST, between

ROOT = Path(__file__).resolve().parents[2]
FITS = Path(__file__).with_name('references') / 'facial-fit.npz'


def ocular_plate(portrait, xs, ys, iris, margins, seed):
    center = iris[0]
    rx, ry = np.ptp(iris[1:], axis=0) * .5
    x, y = (xs-center[0])/rx, (ys-center[1])/ry
    radius = np.hypot(x, y)
    angle = np.arctan2(y, x)

    # Recover this person's brown/hazel pigment from the exposed lower iris.
    # Reconstruct the unobserved part of the globe for sideways glances.
    arcs = np.linspace(.20, np.pi-.20, 64)
    rings = np.linspace(.52,.82,7)[:,None]
    samples = [map_coordinates(channel, [center[1]+ry*rings*np.sin(arcs),
               center[0]+rx*rings*np.cos(arcs)], order=1)
               for channel in portrait.transpose(2,0,1)]
    pigment = np.median(samples, axis=(1,2))
    rng = np.random.default_rng(seed)
    # Smooth, irregular stromal fibres fade into the pupil and limbus.
    grain = np.zeros_like(radius)
    for frequency, amplitude in [(17,.055), (29,.040), (47,.033), (79,.025)]:
        phase, bend = rng.uniform(0, 2*np.pi, 2)
        grain += amplitude*np.sin(angle*frequency + phase + 2.3*radius*np.sin(3*angle+bend))
    radial = 1.05 + .14*np.exp(-((radius-.53)/.14)**2) - .26*between(radius,.80,1)
    stroma = pigment * (radial + grain)[...,None]
    pupil = between(radius,.35,.41)[...,None]
    disc = np.array([20, 16, 14])*(1-pupil) + stroma*pupil

    # Off-white sclera extends beyond the aperture, so a saccade never
    # drags a photographed lid edge or a second pupil across the eye.
    corner = between(np.abs(x),1.20,2.55)
    sclera = np.array([186,171,162]) + corner[...,None]*np.array([-22,-35,-34])
    limbus = between(radius,.93,1.035)[...,None]
    globe = disc*(1-limbus) + sclera*limbus

    # Keep the actual portrait inside the aperture. Its upper-lid shadow,
    # limbal pigment and small window reflections distinguish the four faces.
    # Feather *inside* the lash margins to leave lashes attached to the lids.
    top, bottom = margins
    left, right = top[0,0], top[-1,0]
    at_x = np.clip(xs,left,right)
    top_y = PchipInterpolator(top[:,0],top[:,1])(at_x)
    bottom_y = PchipInterpolator(bottom[:,0],bottom[:,1])(at_x)
    inset = np.minimum.reduce([xs-left,right-xs,ys-top_y,bottom_y-ys])
    observed = between(inset, -.04*ry, .16*ry)
    rgb = np.stack([map_coordinates(channel, [ys,xs], order=1, mode='nearest')
                    for channel in portrait.transpose(2,0,1)], axis=-1)
    return globe + (rgb-globe)*observed[...,None]


def eye_image(cast, body):
    left, right, height, half_width = EYES[cast]
    start, extent = body.portrait_crop
    gain = len(body.portrait)/extent
    with np.load(FITS) as fits:
        points = fits[cast].astype(float)[:,:2] * (len(body.portrait)/16384)
    u, v = np.meshgrid(np.linspace(-1.28,1.28,512), np.linspace(-1.35,1.35,256))
    plates = []
    for i, center in enumerate((left, right)):
        xs = (center + half_width*u - start)*gain
        ys = (height + 4.9*v)*gain
        iris = points[468+5*i:473+5*i]
        margins = [points[ids] for ids in LIDS[i]]
        plates.append(ocular_plate(body.portrait, xs, ys, iris, margins, 691+i))
    out = io.BytesIO()
    Image.fromarray(np.uint8(np.clip(np.concatenate(plates,axis=1),0,255))).save(
        out,'JPEG',quality=95,subsampling=0,optimize=True)
    return out.getvalue()


def rebuild(cast, output=None, body=None):
    # Read the portrait source, including on a repeat run over a finished GLB.
    output = Path(output or ROOT/'client/public/models'/(cast+'.glb'))
    data = eye_image(cast, body if body is not None else Body(cast))
    buf = output.read_bytes()
    header_length = struct.unpack_from('<I',buf,12)[0]
    doc = json.loads(buf[20:20+header_length])
    binary = bytearray(buf[28+header_length:])
    material = next(m for m in doc['materials'] if m['name']=='Corneal film')
    tex = material['pbrMetallicRoughness']['baseColorTexture']['index']
    image = doc['images'][doc['textures'][tex]['source']]
    old = doc['bufferViews'][image['bufferView']]
    if data == binary[old.get('byteOffset',0):old.get('byteOffset',0)+old['byteLength']]:
        return
    doc['bufferViews'].append({'buffer':0,'byteOffset':len(binary),'byteLength':len(data)})
    image['bufferView'] = len(doc['bufferViews'])-1
    binary.extend(data)
    binary.extend(b'\0'*(-len(binary)%4))
    doc['buffers'][0]['byteLength'] = len(binary)
    head = json.dumps(doc,separators=(',',':')).encode()
    head += b' '*(-len(head)%4)
    output.write_bytes(struct.pack('<4sII',b'glTF',2,28+len(head)+len(binary)) +
                       struct.pack('<I4s',len(head),b'JSON')+head+
                       struct.pack('<I4s',len(binary),b'BIN\0')+binary)


if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('names',nargs='*')
    parser.add_argument('--output',type=Path,default=ROOT/'client/public/models')
    args=parser.parse_args()
    for name in args.names or CAST:
        if name not in CAST: parser.error('Unknown cast member: '+name)
        rebuild(name,output=args.output/(name+'.glb'))
