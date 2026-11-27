"""Register the canonical MediaPipe facial surface to an actor's front and profile views."""
from pathlib import Path
import numpy as np
from scipy import ndimage
from scipy.interpolate import LinearNDInterpolator, RegularGridInterpolator

# Midline, outer-eye half span, forehead, eye line, nose tip, lips and chin.
FITS={
    'toto':(294,27.5,63,94,117,135,161),
    'joel':(293,31,66,106,132,151,185),
    'mother':(280.5,25.8,49,85,107,124,151),
    'father':(273.5,25.5,41,80,101,118,146),
}


def fit_face(body,name):
    points=np.loadtxt(Path(__file__).with_name('face-landmarks.xyz'))
    mx,span,forehead,eyes,nose,lips,chin=FITS[name]
    view=body.front
    xscale=span/(4.445859*view.height)
    zscale=xscale*1.12
    vx=(mx-view.center)/view.height+points[:,0]*xscale
    heights=[chin,lips,nose,eyes,forehead]
    vy=(np.interp(points[:,1],[-9.403378,-4.1,-1.126865,2.663991,8.261778],heights)-view.top)/view.height
    interp=LinearNDInterpolator(np.stack([vx,vy],axis=1),points[:,2]*zscale)
    yy=np.linspace(0,.25,220)
    xx=np.linspace(-.13,.13,200)
    x,v=np.meshgrid(xx,yy)
    sampled=interp(x,v)
    valid=np.isfinite(sampled)
    idx=ndimage.distance_transform_edt(~valid,return_distances=False,return_indices=True)
    skin=ndimage.gaussian_filter(sampled[tuple(idx)],.70)
    center=np.argmin(abs(xx-(mx-view.center)/view.height))
    # Fit one smoothly varying depth offset to the measured sagittal profile.
    profile=np.interp(yy,np.linspace(0,1,len(body.zhi)),body.zhi)
    offset=ndimage.gaussian_filter1d(profile-skin[:,center],6.2)
    target=skin+offset[:,None]
    coverage=np.minimum(ndimage.distance_transform_edt(valid)/11.,1)
    cx,rx,cz,rz=body.section(0,v)
    u=np.clip((x-cx)/rx,-1,1)
    frontal=cz+rz*np.maximum(0,1-u*u)**.375
    delta=(target-frontal)*coverage
    return RegularGridInterpolator((yy,xx),delta,bounds_error=False,fill_value=0)
