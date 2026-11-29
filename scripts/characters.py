"""Build the four original game-ready GLBs from their registered costume sheets.

Python requirements: NumPy, SciPy and Pillow. The isosurface triangulation table
comes from the installed Three.js version. Run from any working directory.
"""
import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from cast.surfaces import Body, CAST
from cast.geometry import tables, surface_mesh, unwrap, bake, simplify
from cast.rig import Rig
from cast.export import export_actor
from cast import polish_normals, polish_hair, polish_skin, polish_eyes
from cast.compact_glb import compact
from cast.profile_shape import shape
from cast.register_profile import register
from cast.profile_texture import replace_cast
from cast.groom import build as build_groom
from cast.head_volume import refine_head
from cast.portrait_fit import fit_portrait
from cast.neck_fit import fit_neck
from cast.facial_anatomy import fit_anatomy
from cast.face_pigment import fit_face_pigment
from cast.rear_pigment import fit_rear_pigment
from cast.oral_cavity import fit_oral_cavity
from cast.shoes import make as fit_shoes

ROOT=Path(__file__).resolve().parents[1]


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('names',nargs='*',help='Cast members to rebuild (default: all four).')
    parser.add_argument('--output',type=Path,default=ROOT/'client/public/models',help='Directory for finished GLBs')
    args=parser.parse_args()
    for name in args.names:
        if name not in CAST:parser.error('Unknown cast member: '+name)
    args.output.mkdir(parents=True,exist_ok=True)
    landmarks=json.loads((ROOT/'scripts/cast/profile-registration.json').read_text())
    table=tables(ROOT)
    for name in args.names or CAST:
        body=Body(name)
        verts,normals,triangles=surface_mesh(body,table)
        source,uv,triangles=unwrap(body,verts,normals,triangles)
        rig=Rig(body)
        joints,weights=rig.bind(verts)
        keep,triangles=simplify(ROOT,verts[source],normals[source],uv,triangles,weights[source])
        source=source[keep];uv=uv[keep]
        out=args.output/(name+'.glb')
        # Keep a pristine export for passes that sample the native maps. A
        # finished actor is published only after every pass has succeeded.
        with TemporaryDirectory(dir=args.output,prefix='.'+name+'-') as workspace:
            native=Path(workspace)/'native'/out.name
            native.parent.mkdir()
            staged=Path(workspace)/out.name
            export_actor(native,body,rig,verts[source],normals[source],uv,triangles,joints[source],weights[source],bake(body))
            polish_normals.rebuild(name,native,staged)
            polish_hair.rebuild(name,staged)
            shape(name,staged)
            polish_eyes.rebuild(name,output=staged,body=body)
            polish_skin.process(name,native,staged)
            register(staged,name,write=True)
            replace_cast(name,staged,landmarks[name])
            build_groom(name,staged)
            refine_head(name,staged)
            fit_portrait(name,staged)
            fit_neck(name,staged)
            fit_shoes(staged,name)
            fit_anatomy(name,staged)
            fit_face_pigment(name,staged)
            fit_rear_pigment(name,staged)
            fit_oral_cavity(name,staged)
            compact(name,staged)
            staged.replace(out)
        print(f'{out.name}: {len(source):,} vertices, {len(triangles):,} triangles, {len(rig.names)} bones, {out.stat().st_size/1048576:.2f} MiB',flush=True)


if __name__=='__main__':
    main()
