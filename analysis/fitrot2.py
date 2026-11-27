import json, numpy as np, sys
sys.path.insert(0,'tools')
from fitrot_lib import *
from scipy.optimize import least_squares
T=json.load(open('ref/track_homo.json'))
def ap(H,p):
    q=np.c_[p,np.ones(len(p))]@H.T; return q[:,:2]/q[:,2:3]
for a,b in [(1561,1621),(1561,1639),(1561,1651),(1561,1681),(1501,1681),(1321,1681),(1,1681)]:
    Ha=np.array(T[str(a)]); Hb=np.array(T[str(b)])
    Hba=np.linalg.inv(Ha)@Hb   # b -> a
    xs,ys=np.meshgrid(np.linspace(40,680,12),np.linspace(150,1000,16))
    B=np.c_[xs.ravel(),ys.ravel()]
    A=ap(Hba,B)
    ok=(A[:,0]>-200)&(A[:,0]<920)&(A[:,1]>-100)&(A[:,1]<1300)
    A=A[ok]; B=B[ok]
    for freeF in [False,True]:
        def res(x):
            th=x[0]; F=x[5] if freeF else 3890/np.tan(th)
            cA=cam(th,0,(0,0),F/100,F)
            cB=cam(th,x[1],(x[2],x[3]),x[4]*F/100,F)
            G=unproj(cA,F,A)
            return (proj(cB,F,G)-B).ravel()
        best=None
        for th0 in [0.7,0.85,1.0]:
          for psi0 in [-0.9,0.0,0.9]:
            x0=[th0,psi0,0,0,1.5]+([3000] if freeF else [])
            r=least_squares(res,x0)
            if best is None or r.cost<best.cost: best=r
        x=best.x
        print(a,b,len(A),'freeF',freeF,'theta=%.1f psi=%.1f g=(%.2f,%.2f) dscale=%.3f'%(np.degrees(x[0]),np.degrees(x[1]),x[2],x[3],x[4]),('F=%.0f'%x[5] if freeF else 'F=%.0f'%(3890/np.tan(x[0]))),'rms=%.2f'%np.sqrt(np.mean(best.fun**2)))
