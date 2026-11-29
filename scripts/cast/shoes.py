"""Fit leather lace-ups to the existing body and transfer its foot/toe skin weights.

Usage: python -m scripts.cast.shoes --models path/to/staged/models [toto joel ...]
"""
import argparse
import io
import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

from .profile_sculpt import accessor_array, node_matrices, read_glb

CAST = {
    # Leather, lacing, collar height at tongue/side/heel, heel thickness.
    'toto': ((102,53,34),(115,82,51),(.56,.38,.46),.055),
    'joel': ((66,43,34),(88,64,47),(.56,.37,.48),.055),
    'mother': ((69,38,29),(74,47,35),(.49,.32,.40),.091),
    'father': ((83,44,32),(65,42,31),(.415,.255,.295),.065)
}


def unit(a):
    return a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1.e-10)


def ramp(x,a,b):
    q=np.clip((x-a)/(b-a),0,1)
    return q*q*(3-2*q)


def rgb(color):
    value=np.clip(np.asarray(color)/255,0,1)
    return np.where(value<=.04045,value/12.92,((value+.055)/1.055)**2.4)


class Surface:
    def __init__(self):
        self.pos=[];self.norm=[];self.color=[];self.uv=[];self.tris=[];self.count=0

    def patch(self,p,out,color,uv=None):
        # Geometry is indexed so material edges remain sharp and curved
        # highlights remain continuous around the uppers and round laces.
        a=np.gradient(p,axis=0);b=np.gradient(p,axis=1)
        normal=unit(np.cross(a,b))
        flip=(normal*out).sum(axis=-1).mean()<0
        if flip:normal=-normal
        # Across the tread's front and rear tips, successive transverse rows
        # meet at one point. Keep their shading continuous with the sole.
        normal=np.where((np.linalg.norm(normal,axis=-1)<.5)[...,None],unit(out),normal)
        ids=np.arange(p.shape[0]*p.shape[1]).reshape(p.shape[:2])+self.count
        A,B,C,D=ids[:-1,:-1],ids[1:,:-1],ids[1:,1:],ids[:-1,1:]
        face=np.stack([A,C,B,A,D,C] if flip else [A,B,C,A,C,D],axis=-1)
        self.pos.append(p.reshape(-1,3));self.norm.append(normal.reshape(-1,3))
        self.color.append(np.broadcast_to(rgb(color),p.shape).reshape(-1,3))
        self.tris.append(face.ravel())
        if uv is None:uv=np.zeros((*p.shape[:2],2))
        self.uv.append(uv.reshape(-1,2))
        self.count+=ids.size

    def tube(self,points,radius,color,sides=6):
        if len(points)<2:return
        tangent=unit(np.gradient(points,axis=0))
        # Parallel transport the section to avoid twisting tube rims.
        A=np.zeros_like(tangent)
        seed=np.eye(3)[np.argmin(abs(tangent[0]))]
        A[0]=unit(np.cross(tangent[0],seed))
        for i in range(1,len(A)):
            A[i]=unit(A[i-1]-tangent[i]*np.dot(A[i-1],tangent[i]))
        B=unit(np.cross(tangent,A))
        phi=np.linspace(0,2*np.pi,sides+1)
        n=A[:,None]*np.cos(phi)[None,:,None]+B[:,None]*np.sin(phi)[None,:,None]
        self.patch(points[:,None]+radius*n,n,color)


class Last:
    def __init__(self,cast,ankle,toe,side,pos,indices):
        self.cast=cast
        self.ankle=ankle
        self.sign=side
        self.front=unit(np.array([(toe[0]-ankle[0])*.65,0,toe[2]-ankle[2]]))
        self.right=np.array([self.front[2],0,-self.front[0]])
        mask=(pos[:,0]*side>0)&(pos[:,1]<ankle[1]*1.7)
        points=pos[mask]
        self.floor=points[:,1].min()
        bottom=points[points[:,1]<self.floor+.045]
        z=(bottom-ankle)@self.front
        self.rear=np.quantile(z,.002)-.0006
        self.length=np.quantile(z,.998)-self.rear+.001
        x=(bottom-ankle)@self.right
        self.width=np.clip(np.ptp(x)/self.length*.5,.161,.219)
        self.mesh=pos[indices[np.all(mask[indices],axis=1)]]
        self.angle=np.linspace(-np.pi,np.pi,73)
        self.top_y,self.top_xz=self.fit_collar(self.angle)

    def collar_height(self,theta):
        tongue,side,heel=CAST[self.cast][2]
        c=np.cos(theta)
        ratio=side+(tongue-side)*np.maximum(c,0)**2+(heel-side)*np.maximum(-c,0)**2
        return self.floor+self.length*ratio

    def fit_collar(self,theta):
        # Intersect a ray at the actual ankle opening with the source triangles.
        # Each sample hugs the existing socks, bare ankle or trouser cuff.
        h=self.collar_height(theta)
        ring=[]
        tri=self.mesh
        e1=tri[:,1]-tri[:,0];e2=tri[:,2]-tri[:,0]
        for t,y in zip(theta,h):
            direction=self.right*np.sin(t)+self.front*np.cos(t)
            origin=np.array([self.ankle[0],y,self.ankle[2]])
            hvec=np.cross(direction,e2);det=np.einsum('ij,ij->i',e1,hvec)
            inv=np.divide(1.,det,out=np.zeros_like(det),where=abs(det)>1e-11)
            s=origin-tri[:,0];u=np.einsum('ij,ij->i',s,hvec)*inv
            q=np.cross(s,e1);v=(q@direction)*inv;d=np.einsum('ij,ij->i',e2,q)*inv
            pick=d[(u>=-.00001)&(v>=-.00001)&(u+v<1.00001)&(d>0)]
            distance=(np.min(pick) if len(pick) else self.length*.15)+.0013
            ring.append(origin+direction*distance)
        return h,np.asarray(ring)

    def sole(self,t):
        longitudinal=(1+np.cos(t))*.5
        half=(.91+.19*longitudinal-.18*np.exp(-((longitudinal-.36)/.16)**2))*self.width
        x=self.length*half*np.sign(np.sin(t))*abs(np.sin(t))**.67
        z=self.rear+self.length*longitudinal
        # The medial waist tucks under the arch. The toe tip turns slightly
        # inward, giving the two lasts distinct left/right outlines.
        x+=self.sign*self.length*(-.034*longitudinal**3+.015*np.sin(np.pi*longitudinal))
        p=self.ankle+self.right*x[...,None]+self.front*z[...,None]
        heel=CAST[self.cast][3]*self.length
        arch=ramp(longitudinal,.235,.306)*(1-ramp(longitudinal,.43,.64))*heel*.86
        bottom=self.floor+.0006+arch+self.length*.021*ramp(longitudinal,.85,1)
        top=self.floor+.010+heel*(1-ramp(longitudinal,.28,.68))+self.length*.021*ramp(longitudinal,.85,1)
        return p,bottom,top

    def point(self,t,s):
        t,s=np.broadcast_arrays(t,s)
        sole,_,y0=self.sole(t)
        top=np.stack([np.interp(t,self.angle,axis) for axis in self.top_xz.T],axis=-1)
        fraction=s**1.56
        p=sole*(1-fraction[...,None])+top*fraction[...,None]
        p[...,1]=y0+(top[...,1]-y0)*s
        # The toe box is lasted rounder than the waist, with two shallow,
        # asymmetric compression folds where the metatarsals flex.
        fore=ramp(np.cos(t),.05,.78)
        p[...,1]+=self.length*.036*np.sin(np.pi*s)**1.5*fore
        fold=s-.39-.14*abs(np.sin(t))+.022*np.sin(2*t)*self.sign
        crease=-.011*np.exp(-(fold/.030)**2)+.004*np.exp(-((fold-.044)/.036)**2)
        crease-=.005*np.exp(-((fold-.11)/.028)**2)
        p[...,1]+=self.length*crease*fore
        return p

    def normal(self,t,s):
        a=self.point(t+.0005,s)-self.point(t-.0005,s)
        b=self.point(t,np.minimum(1,s+.0005))-self.point(t,np.maximum(0,s-.0005))
        return unit(np.cross(a,b))

    def path(self,t,s,lift):
        return self.point(t,s)+lift*self.normal(t,s)

    def add(self,upper,soling,cord,metal):
        leather,lace,_,_=CAST[self.cast]
        leather=np.array(leather); lace=np.array(lace)
        length=self.length
        th=self.angle
        t,s=np.meshgrid(th,np.linspace(0,1,28))
        p=self.point(t,s)
        wear=(1-s)*(.5+.5*np.cos(t))**3
        children=self.cast in ('toto','joel')
        toe=ramp(np.cos(t),.5,.97)*(1-ramp(s,.23,.61))
        mottling=.5+.26*np.sin(t*11.4+s*13)+.24*np.sin(17.8*s-t*19)
        rub=toe*mottling*(.32 if children else .11)
        color=leather*(.96+wear[...,None]*.14)+rub[...,None]*[58,46,31]
        # Smooth saddle finish and worn patina at the toes. The UVs are in
        # approximate leather-sheet metres so both shoes share one grain map.
        upper.patch(p,self.normal(t,s),color,np.stack([t*1.6,s*1.7],axis=-1))

        outline,bottom,top=self.sole(th)
        pivot=(self.ankle+self.front*(self.rear+length*.5))
        layers=[(0,.979,[45,36,31]),(.065,1.005,[53,40,32]),(.31,1.008,[59,44,35]),
                (.46,1.004,[66,46,35]),(.51,1.009,[74,50,37]),(.70,1.012,[83,57,41]),
                (.81,1.021,[58,40,32]),(.94,1.020,[103,76,53]),(1,1.004,[82,57,41])]
        rows=[];colors=[]
        for h,scale,col in layers:
            ring=pivot+(outline-pivot)*scale
            ring[:,1]=bottom+(top-bottom)*h
            rows.append(ring);colors.append(col)
        base=np.array(rows);radial=outline-pivot;radial[:,1]=0
        soling.patch(base,unit(radial),np.array(colors)[:,None])
        # Close the tread with transverse strips to retain the real heel arch.
        widths=np.linspace(0,1,7)[:,None,None]
        middle=len(th)//2;back=base[0,:middle+1];across=base[0,middle:][::-1]
        under=back*(1-widths)+across*widths
        soling.patch(under,np.array([0,-1,0]),[49,39,32])
        edge=base[-2]
        # A stitched welt has individual interrupted lock stitches rather
        # than a continuous white stripe around the sole.
        for k in range(1,len(edge)-2,2):
            start=edge[k]+[0,.00025,0];end=edge[k+1]+[0,.00025,0]
            cord.tube(np.linspace(start,end,3),length*.0024,[145,112,80],5)

        def stroke(t,s,r,c,target,lift=.00065):
            points=self.path(t,s,lift);target.tube(points,r,c);return points
        def seams(t,s):
            path=stroke(t,s,length*.0041,leather*.71,upper)
            # Thinner waxed thread sits in the channel of the leather seam.
            for i in range(0,len(t)-3,4):
                seg=path[i:i+3]+self.normal(t[i:i+3],s[i:i+3])*.0007
                cord.tube(seg,length*.0018,leather*1.35,5)
        # Toe cap and heel-counter panel seams, plus collar binding.
        ts=np.linspace(-1.37,1.37,57)
        seams(ts,.075+.40*np.maximum(0,np.cos(ts/1.37*np.pi*.5))**.82)
        for sign in (-1,1):
            ts=sign*np.linspace(1.55,np.pi,33)
            seams(ts,.12+.48*ramp(abs(ts),1.55,2.69))
            ss=np.linspace(.09,.96,28)
            seams(sign*np.full_like(ss,np.pi-.082),ss)
        stroke(th,np.full_like(th,.992),length*.006,leather*.76,upper,.0003)

        pairs=3 if self.cast=='father' else 4
        rows=np.linspace(.49,.875,pairs)
        # Each facing is a shaped leather panel with a sewn edge, above the
        # vamp. The eyelets and lace use exactly the same curved instep.
        def eye_angle(s):return .34+.24*(s-.49)/.405
        tt,ss=np.meshgrid(np.linspace(-1,1,12),np.linspace(.41,.983,15))
        ts=tt*(eye_angle(ss)-.088)
        puff=.0008+.0013*(1-tt**2)
        tongue=self.point(ts,ss)+self.normal(ts,ss)*puff[...,None]
        upper.patch(tongue,self.normal(ts,ss),leather*.89,np.stack([ts*1.6,ss*1.7],axis=-1))
        for sign in (-1,1):
            ss,across=np.meshgrid(np.linspace(.423,.983,13),np.linspace(0,1,5),indexing='ij')
            ts=sign*(eye_angle(ss)-.13+across*(.42+.28*(1-ss)))
            pos=self.path(ts,ss,.00125)
            upper.patch(pos,self.normal(ts,ss),leather*.97,np.stack([ts*1.6,ss*1.7],axis=-1))
            ss=np.linspace(.43,.97,29);ts=sign*(eye_angle(ss)+.26+.28*(1-ss))
            seams(ts,ss)
            for h in rows:
                t=eye_angle(h)*sign
                n=self.normal(t,h);centre=self.path(t,h,.0025)
                axis=unit(self.point(t+.001,h)-self.point(t-.001,h));other=unit(np.cross(n,axis))
                q=np.linspace(0,2*np.pi,17);radius=length*.013
                ring=centre+radius*(axis*np.cos(q)[:,None]+other*np.sin(q)[:,None])
                metal.tube(ring,.00064,[133,96,56],5)
        # Flat waxed cords pass over then under on successive crossovers.
        f=np.linspace(0,1,13)
        for i in range(pairs-1):
            for sign in [-1,1]:
                a,b=rows[i:i+2];ss=a+(b-a)*f
                ts=sign*(1-2*f)*eye_angle(ss)
                arch=(.0026+(.0015 if sign==1 else 0)*np.sin(np.pi*f))
                points=self.point(ts,ss)+self.normal(ts,ss)*arch[:,None]
                cord.tube(points,length*.0058,lace*(1+.045*sign),7)
        ss=np.full(24,rows[0]);ts=np.linspace(-eye_angle(rows[0]),eye_angle(rows[0]),24)
        stroke(ts,ss,length*.0055,lace,cord,.0028)
        for sign in (-1,1):
            f=np.linspace(0,1,30)
            ts=sign*(.035+.79*np.sin(f*np.pi)**1.2)
            ss=.91+.065*np.sin(2*np.pi*f)
            points=self.path(ts,ss,.003)+self.normal(ts,ss)*(.0025*np.sin(np.pi*f))[:,None]
            cord.tube(points,length*.0055,lace,7)
            ts=sign*(.045+.71*f);ss=.905-.24*f+.033*np.sin(f*np.pi)
            stroke(ts,ss,length*.0054,lace,cord,.003)
        cord.tube(np.array([self.path(t,.904,.0033) for t in np.linspace(-.07,.07,7)]),length*.009,lace*.88,8)

    def tuck(self,pos):
        # The original photographed shoe becomes a hidden inner volume below
        # the opening, leaving the sock/leg/cuff intact at the binding.
        rel=pos-self.ankle
        t=np.arctan2(rel@self.right,rel@self.front)
        h=self.collar_height(t)
        weight=ramp(h-pos[:,1],.0008,.024)*(pos[:,0]*self.sign>0)
        inset=np.column_stack([self.ankle[0]+.4*rel[:,0],np.maximum(self.floor+.026,pos[:,1]),self.ankle[2]+.4*rel[:,2]])
        return pos+(inset-pos)*weight[:,None]


def leather_images():
    # Tileable multi-scale grain for the close-up leather finish. Only normal
    # and albedo are required, shared across both shoes and all leather panels.
    rng=np.random.default_rng(873)
    size=384
    source=rng.normal(0,1,(size,size))
    pores=gaussian_filter(source,.7,mode='wrap')
    cloud=gaussian_filter(source,7,mode='wrap')
    cloud/=max(cloud.std(),.001)
    pores/=max(pores.std(),.001)
    grain=gaussian_filter(source,(1.45,.7),mode='wrap')
    grain/=max(grain.std(),.001)
    lum=np.uint8(np.clip(234+5.6*cloud+4*pores+2.7*grain,194,255))
    gx=(np.roll(pores,-1,1)-np.roll(pores,1,1))*.06
    gy=(np.roll(pores,-1,0)-np.roll(pores,1,0))*.06
    normal=unit(np.dstack([-gx,gy,np.ones_like(gx)]))
    maps=[Image.fromarray(lum).convert('RGB'),Image.fromarray(np.uint8((normal*.5+.5)*255))]
    result=[]
    for im in maps:
        out=io.BytesIO();im.save(out,'JPEG',quality=90,subsampling=0);result.append(out.getvalue())
    return result


def make(path,cast):
    buf,doc,bs=read_glb(path)
    if any(m.get('name')=='Benchmade shoes' for m in doc['meshes']):return
    raw=bytearray(buf[bs:])
    def view(blob):
        raw.extend(b'\0'*(-len(raw)%4));off=len(raw);raw.extend(blob)
        doc['bufferViews'].append({'buffer':0,'byteOffset':off,'byteLength':len(blob)})
        return len(doc['bufferViews'])-1
    def acc(x,dtype,kind,norm=False,bounds=False):
        arr=np.asarray(x,dtype=dtype)
        a={'componentType':{'u1':5121,'<u2':5123,'<f4':5126}[dtype],'type':kind,
           'bufferView':view(arr.tobytes()),'count':len(arr)}
        if norm:a['normalized']=True
        if bounds:a.update(min=arr.min(0).tolist(),max=arr.max(0).tolist())
        doc['accessors'].append(a);return len(doc['accessors'])-1
    prim=doc['meshes'][0]['primitives'][0];attrs=prim['attributes']
    def get(k):return accessor_array(buf,doc,bs,attrs[k])[0]
    pos=get('POSITION');jj=get('JOINTS_0');ww=get('WEIGHTS_0')
    indices=accessor_array(buf,doc,bs,prim['indices'])[0].reshape(-1,3)
    upper,base,lace,metal=[Surface() for _ in range(4)]
    source=pos.copy()
    skin=next(n['skin'] for n in doc['nodes'] if n.get('mesh')==0)
    joint_names=[doc['nodes'][i]['name'] for i in doc['skins'][skin]['joints']]
    lasts=[]
    world=node_matrices(doc,buf,bs)
    for s,sign in [('Left',1),('Right',-1)]:
        def joint(name):return world(next(i for i,n in enumerate(doc['nodes']) if n.get('name')==s+name))[:3,3]
        last=Last(cast,joint('Foot'),joint('Toe'),sign,pos,indices)
        lasts.append((s,last))
        last.add(upper,base,lace,metal)
        source=last.tuck(source)
    a=doc['accessors'][attrs['POSITION']]
    off=doc['bufferViews'][a['bufferView']]['byteOffset']+a.get('byteOffset',0)
    raw[off:off+pos.nbytes]=source.astype('<f4').tobytes();a['min']=source.min(0).tolist();a['max']=source.max(0).tolist()
    def shoe_weights(p):
        weights=np.zeros((len(p),len(joint_names)))
        for side,last in lasts:
            mask=p[:,0]*last.sign>0
            relative=p[mask]-last.ankle
            z=relative@last.front
            theta=np.arctan2(relative@last.right,z)
            h=last.collar_height(theta)
            # Bend at the toe joint. A leather heel counter follows the foot;
            # a small shin influence softens only the rim against the ankle.
            toe=ramp((z-last.rear)/last.length,.51,.86)
            shin=.12*ramp(p[mask,1]-h,-.021,.004)
            weights[mask,joint_names.index(side+'Toe')]=toe*(1-shin)
            weights[mask,joint_names.index(side+'Foot')]=(1-toe)*(1-shin)
            weights[mask,joint_names.index(side+'Shin')]=shin
        return weights

    def pack(weights):
        j=np.argsort(-weights,axis=1)[:,:4]
        values=np.take_along_axis(weights,j,axis=1)
        v=np.rint(255*values/values.sum(1,keepdims=True)).astype(int)
        v[:,0]+=255-v.sum(1)
        return j,v

    # Blend the last few sock/cuff loops to the collar binding, then return to
    # their original leg influences. This prevents a bent ankle opening a gap.
    for side,last in lasts:
        rel=pos-last.ankle
        theta=np.arctan2(rel@last.right,rel@last.front)
        dist=pos[:,1]-last.collar_height(theta)
        which=(pos[:,0]*last.sign>0)&(dist<.042)
        q=ramp(dist[which],0,.042)
        weights=shoe_weights(pos[which])*(1-q[:,None])
        for k in range(4):
            weights[np.arange(len(q)),jj[which,k]]+=ww[which,k]/255*q
        jj[which],ww[which]=pack(weights)
    for key,array in [('JOINTS_0',jj),('WEIGHTS_0',ww)]:
        accdata=doc['accessors'][attrs[key]]
        offset=doc['bufferViews'][accdata['bufferView']]['byteOffset']+accdata.get('byteOffset',0)
        raw[offset:offset+array.nbytes]=array.tobytes()
    prims=[]
    sampler=len(doc['samplers']);doc['samplers'].append({'magFilter':9729,'minFilter':9987,'wrapS':10497,'wrapT':10497})
    tex=[]
    for i,blob in enumerate(leather_images()):
        im=len(doc['images']);doc['images'].append({'name':['Calfskin grain','Calfskin pores'][i],'mimeType':'image/jpeg','bufferView':view(blob)})
        tex.append(len(doc['textures']));doc['textures'].append({'sampler':sampler,'source':im})
    leather_roughness=.61 if cast in ('toto','joel') else .47
    for detail,name,r,m in [(upper,'Hand-finished calfskin',leather_roughness,.0),(base,'Stacked sole and welt',.78,.0),(lace,'Waxed cord and thread',.87,.0),(metal,'Burnished eyelets',.45,.56)]:
        p=np.vstack(detail.pos);norm=unit(np.vstack(detail.norm));cols=np.vstack(detail.color)
        j,v=pack(shoe_weights(p))
        if detail.count>=65535:raise ValueError('shoe primitive exceeds uint16 indices')
        at={'POSITION':acc(p,'<f4','VEC3',bounds=True),'NORMAL':acc(norm,'<f4','VEC3'),
            'COLOR_0':acc(np.column_stack([np.rint(cols*255),np.full(len(cols),255)]),'u1','VEC4',True),'JOINTS_0':acc(j,'u1','VEC4'),'WEIGHTS_0':acc(v,'u1','VEC4',True)}
        pbr={'metallicFactor':m,'roughnessFactor':r}
        mat={'name':name,'pbrMetallicRoughness':pbr}
        if detail is upper:
            pbr['baseColorTexture']={'index':tex[0]};mat['normalTexture']={'index':tex[1],'scale':.45}
            at['TEXCOORD_0']=acc(np.vstack(detail.uv),'<f4','VEC2')
        mi=len(doc['materials']);doc['materials'].append(mat)
        prims.append({'attributes':at,'material':mi,'indices':acc(np.concatenate(detail.tris),'<u2','SCALAR')})
    mesh=len(doc['meshes']);doc['meshes'].append({'name':'Benchmade shoes','primitives':prims})
    node=len(doc['nodes']);doc['nodes'].append({'name':'Fitted leather shoes','mesh':mesh,'skin':skin})
    doc['scenes'][doc.get('scene',0)]['nodes'].append(node)
    raw.extend(b'\0'*(-len(raw)%4));doc['buffers'][0]['byteLength']=len(raw)
    head=json.dumps(doc,separators=(',',':')).encode();head+=b' '*(-len(head)%4)
    out=struct.pack('<4sII',b'glTF',2,28+len(head)+len(raw))+struct.pack('<I4s',len(head),b'JSON')+head+struct.pack('<I4s',len(raw),b'BIN\0')+raw
    tmp=path.with_suffix('.shoes.tmp');tmp.write_bytes(out);tmp.replace(path)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--models',type=Path,default=Path(__file__).resolve().parents[2]/'client/public/models')
    parser.add_argument('cast',nargs='*');args=parser.parse_args()
    for name in args.cast or CAST:
        make(args.models/(name+'.glb'),name)
        print(name,flush=True)
