import cv2, numpy as np, sys
sys.path.insert(0,'tools')
from track import feat, bf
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
def pairs(a,b):
    pa,da=feat(a); pb,db=feat(b)
    mm=bf.knnMatch(da,db,k=2)
    good=[m for m,n in mm if m.distance<0.8*n.distance]
    src=pa[[m.queryIdx for m in good]]; dst=pb[[m.trainIdx for m in good]]
    H,inl=cv2.findHomography(src,dst,cv2.RANSAC,4.0)
    inl=inl.ravel()>0
    return src[inl],dst[inl],len(good)
for a,b in [(1561,1621),(1561,1651),(1561,1681),(1591,1681),(1501,1681)]:
    try:
        A,B,ng=pairs(a,b)
    except Exception as e:
        print(a,b,'fail',e); continue
    print(a,b,'good',ng,'inl',len(A))
    if len(A)<25: continue
    for freeF in [False,True]:
        def res(x):
            th=x[0]; F=x[5] if freeF else 3890/np.tan(th)
            cA=cam(th,0,(0,0),F/100,F)   # gauge: d = F/100 => 100px per unit at center
            cB=cam(th,x[1],(x[2],x[3]),x[4]*F/100,F)
            G=unproj(cA,F,A)
            return (proj(cB,F,G)-B).ravel()
        best=None
        for th0 in [0.7,0.85,1.0]:
          for psi0 in [-0.9,0.9]:
            x0=[th0,psi0,0,0,1.5]+([3000] if freeF else [])
            r=least_squares(res,x0,loss='soft_l1',f_scale=2.0)
            if best is None or r.cost<best.cost: best=r
        x=best.x
        print('  freeF',freeF,'theta=%.1f deg psi=%.1f deg g=(%.2f,%.2f) dscale=%.3f'%(np.degrees(x[0]),np.degrees(x[1]),x[2],x[3],x[4]),('F=%.0f'%x[5] if freeF else 'F=%.0f'%(3890/np.tan(x[0]))),'rms=%.2f'%np.sqrt(np.mean(best.fun**2)))
