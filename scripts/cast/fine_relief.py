"""Bake millimetre-scale alar, philtral and labial relief on the cast's existing skin chart."""
import numpy as np
from scipy.interpolate import PchipInterpolator

from .portrait_fit import raster


def nostril(fit, index):
    # Use the actual nostril opening in the frontal portrait for the center,
    # width and slant. A tilted pore cannot be recovered from frontal luminance
    # gradients alone; the dark opening is a cavity, surrounded by a soft rim.
    unit = fit.scale
    cx,cy = fit.lm[index,:2]
    rx,ry = .0057/unit,.0036/unit
    x0,x1 = int(cx-rx*1.4),int(cx+rx*1.4)+1
    y0,y1 = int(cy-ry*1.7),int(cy+ry*1.2)+1
    yy,xx = np.mgrid[y0:y1,x0:x1]
    dark = fit.lateral.face[y0:y1,x0:x1] @ np.array([.3,.6,.1])
    threshold = np.percentile(dark, 70)*.71
    weight = np.maximum(0, threshold-dark)*np.exp(-.52*((xx-cx)/rx)**2-.48*((yy-cy)/ry)**2)
    total = weight.sum()
    if total < 1e-6:
        # A fully lit opening in a replacement portrait still has a landmark.
        return np.array([cx,cy]), np.array([[0.,1.],[1.,0.]]), np.array([.0016,.0033])/unit
    weight /= total
    center = np.array([np.sum(weight*xx),np.sum(weight*yy)])
    dx,dy = xx-center[0], yy-center[1]
    cov = np.array([[np.sum(weight*dx*dx),np.sum(weight*dx*dy)],
                    [np.sum(weight*dx*dy),np.sum(weight*dy*dy)]])
    variance, axes = np.linalg.eigh(cov)
    radii = np.clip(np.sqrt(np.maximum(0,variance))*1.82,
                    [.00112/unit,.00215/unit],[.00235/unit,.00485/unit])
    return center,axes,radii


def height_field(fit,x,y):
    lm = fit.lm
    h = np.zeros_like(x)
    for i in (60,290):
        center,axes,radii = nostril(fit,i)
        axes = axes/radii[None,:]
        a = (x-center[0])*axes[0,0]+(y-center[1])*axes[1,0]
        b = (x-center[0])*axes[0,1]+(y-center[1])*axes[1,1]
        r = np.hypot(a,b)
        rim = .00028*(.70+.30*np.tanh((center[1]-y)*fit.scale/.0016))
        h += rim*np.exp(-((r-1.10)/.36)**2)-.00082*np.exp(-1.45*r*r)

    # The columella meets the central trough, and two small skin ridges
    # diverge towards the high points of the cupid's bow.
    top = lm[2,1]+1.2
    bottom = .5*(lm[37,1]+lm[267,1])
    depth = np.clip((y-top)/(bottom-top),0,1)
    center = lm[2,0]*(1-depth)+lm[0,0]*depth
    span = (lm[267,0]-lm[37,0])*.5
    taper = np.sin(np.pi*depth)**1.15
    half = span*(.43+.57*depth)
    ridges = np.exp(-(((np.abs(x-center)-half)*fit.scale)/.0022)**2)
    trough = np.exp(-((x-center)/np.maximum(half*.75,1))**2)
    # The father's moustache softens relief in the skin directly beneath it.
    h += (.00041*ridges-.00022*trough)*taper*(.38 if fit.name=='father' else 1.)

    def arch(indices):
        line = lm[indices,:2]
        order = np.argsort(line[:,0])
        u,v = line[order].T
        return PchipInterpolator(u,v)(x.clip(u[0],u[-1]))

    upper = arch([61,40,39,37,0,267,269,270,291])
    seam = arch([61,80,81,82,13,312,311,310,291])
    lower = arch([61,91,181,84,17,314,405,321,291])
    u = (x-lm[61,0])/(lm[291,0]-lm[61,0])
    ends = np.sin(np.pi*u.clip(0,1))**.85
    upper_roll = np.sin(np.pi*((y-upper)/np.maximum(seam-upper,2)).clip(0,1))**1.35
    lower_roll = np.sin(np.pi*((y-seam)/np.maximum(lower-seam,2)).clip(0,1))**1.23
    return h+ends*(.00043*upper_roll+.00058*lower_roll)


def fine_relief(fit,positions,faces,source_uv,relief):
    """Blend physical height slopes in UV0; the color chart can be different."""
    h,w = relief.shape[:2]
    lm = fit.lm
    x,y = fit.image_xy(positions)
    roi = ((x>lm[61,0]-11)&(x<lm[291,0]+11)&
           (y>lm[1,1]-19)&(y<lm[17,1]+21)&(positions[:,2]>fit.ear_depth+.040))
    faces = faces[np.any(roi[faces],axis=1)]
    if not len(faces):
        return relief
    uv = source_uv*[w,h]-.5
    lo = np.maximum(0,np.floor(uv[faces].min(axis=(0,1))).astype(int)-1)
    hi = np.minimum([w,h],np.ceil(uv[faces].max(axis=(0,1))).astype(int)+2)
    points = raster(uv-lo,positions,faces,tuple((hi-lo)[::-1]))
    valid = np.isfinite(points[:,:,0])
    q = np.nan_to_num(points).reshape(-1,3)
    u,v = fit.image_xy(q)
    surface = height_field(fit,u,v).reshape(valid.shape)
    dh_y,dh_x = np.gradient(surface)
    p_y,p_x = np.gradient(np.nan_to_num(points),axis=(0,1))
    world_u = np.linalg.norm(p_x,axis=2).clip(.00012)
    world_v = np.linalg.norm(p_y,axis=2).clip(.00012)
    # A frontal glTF chart grows to the right and down the face. Bound the
    # tangent slopes at the alar edge to keep highlights stable across mips.
    sx = np.clip(-dh_x/world_u,-.44,.44)
    sy = np.clip(-dh_y/world_v,-.44,.44)
    y0,y1 = lo[1],hi[1]
    x0,x1 = lo[0],hi[0]
    tile = relief[y0:y1,x0:x1]
    active = valid & ((np.abs(sx)+np.abs(sy))>.0001)
    base = tile[active]/127.5-1
    base[:,:2] += np.column_stack([sx[active],sy[active]])*base[:,2:3]
    base /= np.maximum(np.linalg.norm(base,axis=1,keepdims=True),1e-6)
    tile[active] = np.clip((base+1)*127.5,0,255)
    return relief
