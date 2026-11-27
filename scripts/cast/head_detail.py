"""Surface-following hair locks and sculpted pinnae for the four head bones."""
import numpy as np
from io import BytesIO
from PIL import Image


def unit(v):
    return v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-9)


def scalp(body,t,v):
    cx,rx,cz,rz=body.section(0,v)
    x=cx+rx*np.sin(t)
    z=cz+body.radius_z(0,v,np.sin(t),np.cos(t),rz)
    return np.stack([x,1-v,z],axis=-1)


def hair(body):
    rng=np.random.default_rng(731+sum(map(ord,body.name)))
    n=1300
    a=rng.uniform(-np.pi,np.pi,(n,1)); start=rng.uniform(.002,.85*body.a.chin,(n,1))
    length=rng.uniform(.010,.036,(n,1))
    curl={'toto':.19,'joel':.32,'mother':.08,'father':.07}[body.name]
    f=np.linspace(0,1,9)[None,:]
    angle=a+f*(.34*np.cos(a)+.22)+curl*np.sin(f*np.pi*1.8+a*2)
    v=start+f*length
    color=body.sample(0,angle,v)
    front=np.cos(angle)
    # Stay inside the reference hairline, including temples and the nape.
    limit=body.a.chin*(.35+.55*(1-np.maximum(0,front))**1.5)
    keep=np.all((v<limit)&(color[:,:,0]<142)&(color[:,:,1]<100),axis=1)
    angle,v,color=angle[keep],v[keep],color[keep]
    base=scalp(body,angle,v)
    tangent=unit(np.gradient(base,axis=1))
    normal=unit(np.cross(scalp(body,angle+.001,v)-scalp(body,angle-.001,v),
                        scalp(body,angle,v-.0001)-scalp(body,angle,v+.0001)))
    width=unit(np.cross(normal,tangent))
    # Each lock has a rounded ridge, converging tip, and distinct root pigment.
    lift=.00031+np.sin(np.pi*f)*rng.uniform(.0004,.0012,(len(v),1))
    mid=base+normal*lift[:,:,None]
    span=(.00012+.00074*np.sin(np.pi*(.08+.92*f)))*rng.uniform(.55,1.15,(len(v),1))
    verts=np.stack([mid-width*span[:,:,None],mid+normal*.00017,mid+width*span[:,:,None]],axis=2)
    pigment=np.clip(color*rng.uniform(.80,1.13,(len(v),1,1))+[9,6,3],5,212)/255
    colors=np.stack([pigment*.81,pigment*1.03,pigment*.91],axis=2)
    ns=np.stack([unit(normal-width*.5),normal,unit(normal+width*.5)],axis=2)
    ix=np.arange(verts.shape[0]*verts.shape[1]*3).reshape(verts.shape[:3])
    a,b,c,d=ix[:,:-1,:-1],ix[:,1:,:-1],ix[:,1:,1:],ix[:,:-1,1:]
    inds=np.stack([a,b,c,a,c,d],axis=-1).ravel()
    return verts.reshape(-1,3),ns.reshape(-1,3),colors.reshape(-1,3),inds


def ears(body):
    verts=[];normals=[];colors=[];faces=[]
    rr,tt=np.meshgrid(np.linspace(.01,1,22),np.linspace(0,2*np.pi,65),indexing='ij')
    u=rr*np.cos(tt);v=rr*np.sin(tt)
    # The side-view ear centres and radii are measured on each costume sheet.
    ex,ey,ew,eh={'toto':(772,110,13.3,17.5),'joel':(776,121,14.2,18.0),
                 'mother':(768,102,12.3,16.0),'father':(757,91,12.7,16.7)}[body.name]
    for sign in [-1,1]:
        px=ex-ew*(u*(1-.13*np.maximum(-v,0))-.18*v)
        level=(ey-eh*v-body.side.top)/body.side.height
        cx,rx,cz,rz=body.section(0,level)
        z=(body.depth_origin-px)/body.side.height
        base=rx*np.sqrt(np.maximum(.01,1-(abs((z-cz)/rz))**(2/.75)))
        anchor=np.median(base[(abs(v)<.25)&(abs(u)<.5)])
        helix=np.exp(-((rr-.80)/.13)**2)
        antihelix=np.exp(-((u+.21-.22*v-.29*np.maximum(v,0)**2)/.14)**2)*np.exp(-((v-.015)/.64)**4)
        fork=np.exp(-((u+.17+.50*v)/.12)**2)*np.exp(-((v-.36)/.25)**4)
        tragus=np.exp(-((u-.44)/.19)**2-((v+.1)/.23)**2)
        bowl=np.exp(-((u-.12)/.30)**2-((v+.04)/.36)**2)
        relief=.0022+.0034*helix+.0016*(antihelix+.65*fork)+.0023*tragus-.0011*bowl
        # Hold the pinna upright; roll its outermost edge back into the cheek.
        forward=np.maximum(base,anchor-.002+.001*v)+relief
        outer=np.clip((rr-.84)/.16,0,1)**2
        depth=forward*(1-outer)+(base-.0010)*outer
        p=np.stack([cx+sign*depth,1-level,z],axis=-1)
        normal=unit(np.cross(np.gradient(p,axis=0),np.gradient(p,axis=1)))
        normal*=np.where(normal[:,:,0:1]*sign<0,-1,1)
        pigment=np.clip(body.side.pixels(px,level)*(1+.035*helix-.075*bowl)[:,:,None],0,255)/255
        ix=np.arange(rr.size).reshape(rr.shape)+sum(len(a) for a in verts)
        a,b,c,d=ix[:-1,:-1],ix[1:,:-1],ix[1:,1:],ix[:-1,1:]
        winding=[a,c,b,a,d,c] if sign>0 else [a,b,c,a,c,d]
        faces.extend(np.stack(winding,axis=-1).ravel())
        verts.append(p.reshape(-1,3));normals.append(normal.reshape(-1,3));colors.append(pigment.reshape(-1,3))
    return np.concatenate(verts),np.concatenate(normals),np.concatenate(colors),faces


def add_head_detail(model,glb,body,rig):
    joint=rig.names.index('Head')
    for name,build,rough in [('Combed hair',hair,.56),('Ear cartilage',ears,.67)]:
        pos,norm,srgb,idx=build(body)
        linear=np.where(srgb<=.04045,srgb/12.92,((srgb+.055)/1.055)**2.4)
        rgba=np.column_stack([np.clip(linear*255,0,255).round(),np.full(len(pos),255)])
        attr={'POSITION':glb.accessor(pos*body.a.height-rig.points[joint],'<f4','VEC3',True),
              'NORMAL':glb.accessor(norm,'<f4','VEC3'),
              'COLOR_0':glb.accessor(rgba,'u1','VEC4',normalized=True)}
        mat=len(model['materials'])
        model['materials'].append({'name':name,'doubleSided':True,'pbrMetallicRoughness':{'roughnessFactor':rough,'metallicFactor':0}})
        if build is hair:
            # A cutout ribbon carries individual fibres; mipmapping merges them at distance.
            y,x=np.mgrid[0:128,0:64];x=(x+.5)/64;y=(y+.5)/128
            density=np.zeros_like(x)
            for k in range(8):
                strand=(k+.52)/8+.018*np.sin(y*6+k*1.38)
                density=np.maximum(density,np.exp(-((x-strand)/(.026+.006*np.sin(k)))**2))
            rgba=np.empty((128,64,4),dtype='B');rgba[:,:,:3]=255
            rgba[:,:,3]=np.uint8(np.clip(density*1.50,0,1)*255)
            out=BytesIO();Image.fromarray(rgba).save(out,format='PNG')
            image_id=len(model['images'])
            model['images'].append({'name':'Hair fibres','bufferView':glb.view(out.getvalue()),'mimeType':'image/png'})
            tex=len(model['textures'])
            model['textures'].append({'source':image_id,'sampler':0})
            model['materials'][mat]['alphaMode']='MASK'
            model['materials'][mat]['alphaCutoff']=.35
            model['materials'][mat]['pbrMetallicRoughness']['baseColorTexture']={'index':tex}
            uv=np.array([(u,v) for v in np.linspace(0,1,9) for u in [0,.5,1]])
            attr['TEXCOORD_0']=glb.accessor(np.tile(uv,(len(pos)//27,1)),'<f4','VEC2')
        mesh=len(model['meshes'])
        primitive={'attributes':attr,'material':mat,'indices':glb.accessor(idx,'<u2','SCALAR')}
        mesh_data={'name':name,'primitives':[primitive]}
        if build is hair:
            locks=pos.reshape(-1,9,3,3)*body.a.height
            arc=np.linalg.norm(locks[:,-1,1]-locks[:,0,1],axis=1)
            tip=arc[:,None,None,None]*np.linspace(0,1,9)[None,:,None,None]**2
            phase=np.sin(locks[:,0,1,0]*93+locks[:,0,1,2]*71)[:,None,None,None]
            outward=unit(norm.reshape(locks.shape)[:,:,1,:])[:,:,None,:]
            targets=[tip*(outward*.21+[0,.45,0]),tip*(np.array([.42,0,0])+outward*.09*phase),
                     tip*(np.array([0,0,.38])+outward*.08*phase)]
            primitive['targets']=[{'POSITION':glb.sparse_delta(np.broadcast_to(d,locks.shape).reshape(-1,3))} for d in targets]
            mesh_data.update(weights=[0,0,0],extras={'targetNames':['Float','Sway','Trail']})
        model['meshes'].append(mesh_data)
        model['nodes'][joint].setdefault('children',[]).append(len(model['nodes']))
        model['nodes'].append({'name':name,'mesh':mesh})
