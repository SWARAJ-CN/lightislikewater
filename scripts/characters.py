"""Build the four original game-ready GLBs from their registered costume sheets.

Python requirements: NumPy, SciPy and Pillow. The isosurface triangulation table
comes from the installed Three.js version. Run from any working directory.
"""
import argparse
from pathlib import Path
from cast.surfaces import Body, CAST
from cast.geometry import tables, surface_mesh, unwrap, bake, simplify
from cast.rig import Rig
from cast.export import export_actor

ROOT=Path(__file__).resolve().parents[1]


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('names',nargs='*',help='Cast members to rebuild (default: all four).')
    args=parser.parse_args()
    table=tables(ROOT)
    for name in args.names or CAST:
        if name not in CAST:parser.error('Unknown cast member: '+name)
        body=Body(name)
        verts,normals,triangles=surface_mesh(body,table)
        source,uv,triangles=unwrap(body,verts,normals,triangles)
        rig=Rig(body)
        joints,weights=rig.bind(verts)
        keep,triangles=simplify(ROOT,verts[source],normals[source],uv,triangles,weights[source])
        source=source[keep];uv=uv[keep]
        out=ROOT/'client'/'public'/'models'/(name+'.glb')
        export_actor(out,body,rig,verts[source],normals[source],uv,triangles,joints[source],weights[source],bake(body))
        print(f'{out.name}: {len(source):,} vertices, {len(triangles):,} triangles, {len(rig.names)} bones, {out.stat().st_size/1048576:.2f} MiB',flush=True)


if __name__=='__main__':
    main()
