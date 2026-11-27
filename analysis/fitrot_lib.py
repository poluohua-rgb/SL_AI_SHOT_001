import cv2, numpy as np, sys
sys.path.insert(0,'tools')
from scipy.optimize import least_squares
def cam(theta,psi,g,d,F):
    f=np.array([-np.sin(psi)*np.cos(theta), -np.sin(theta), -np.cos(psi)*np.cos(theta)])
    r=np.array([np.cos(psi),0,-np.sin(psi)])
    u=np.cross(r,f)
    pos=np.array([g[0],0,g[1]])-d*f
    return pos,r,u,f
def proj(c,F,P):
    pos,r,u,f=c
    Q=P-pos
    z=Q@f
    return np.stack([360+F*(Q@r)/z, 640-F*(Q@u)/z],1)
def unproj(c,F,p):
    pos,r,u,f=c
    dirs=((p[:,0:1]-360)/F)*r+(-(p[:,1:2]-640)/F)*u+f
    t=-pos[1]/dirs[:,1]
    return pos+dirs*t[:,None]
