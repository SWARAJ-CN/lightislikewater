"""Read packed glTF textures and replace their bytes while retaining accessor layouts."""
import io
import json
import struct

from PIL import Image


def texture_view(doc, slot):
    image = doc['images'][doc['textures'][slot['index']]['source']]
    return image['bufferView']


def read_image(binary, doc, start, view_id):
    view = doc['bufferViews'][view_id]
    offset = start+view['byteOffset']
    return Image.open(io.BytesIO(binary[offset:offset+view['byteLength']]))


def write_views(path, binary, doc, start, replacements):
    payload = bytearray()
    for i,view in enumerate(doc['bufferViews']):
        offset = start+view['byteOffset']
        data = replacements[i] if i in replacements else binary[offset:offset+view['byteLength']]
        view.update(byteOffset=len(payload),byteLength=len(data))
        payload.extend(data)
        payload.extend(b'\0'*(-len(payload)%4))
    doc['buffers'][0]['byteLength'] = len(payload)
    header = json.dumps(doc,separators=(',',':')).encode()
    header += b' '*(-len(header)%4)
    stage = path.with_suffix('.pigment.tmp')
    stage.write_bytes(struct.pack('<4sII',b'glTF',2,28+len(header)+len(payload))+
                     struct.pack('<I4s',len(header),b'JSON')+header+
                     struct.pack('<I4s',len(payload),b'BIN\0')+payload)
    stage.replace(path)
