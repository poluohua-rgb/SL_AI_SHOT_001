import json, numpy as np, sys
sys.path.insert(0,'tools')
from fitrot_lib import *
from scipy.optimize import least_squares
TH=np.radians(47.5); F=3890/np.tan(TH)
T=json.load(open('ref/track_homo.json'))
def ap(H,p):
    q=np.c_[p,np.ones(len(p))]@H.T; return q[:,:2]/q[:,2:3]
cA=cam(TH,0,(0,0),F/100,F)
xs,ys=np.meshgrid(np.linspace(40,680,10),np.linspace(150,1000,14))
B=np.c_[xs.ravel(),ys.ravel()]
for k in [1501,1597,1609,1621,1633,1651,1681]:
    H=np.array(T[str(k)]); A=ap(H,B); G=unproj(cA,F,A)
    for mode in ['fixed','theta','theta+F']:
        def res(x):
            th=x[4] if mode!='fixed' else TH
            Fx=x[5] if mode=='theta+F' else F
            cB=cam(th,x[0],(x[1],x[2]),x[3]*Fx/100,Fx)
            return (proj(cB,Fx,G)-B).ravel()
        best=None
        for psi0 in [0,-0.5,-1.0]:
            x0=[psi0,3,-3,1.8,TH,F][:4+(mode!='fixed')+(mode=='theta+F')]
            r=least_squares(res,x0)
            if best is None or r.cost<best.cost: best=r
        x=best.x
        print(k,mode,'psi=%.1f g=(%.2f,%.2f) d=%.3f'%(np.degrees(x[0]),x[1],x[2],x[3]),('th=%.1f'%np.degrees(x[4]) if len(x)>4 else ''),('F=%.0f'%x[5] if len(x)>5 else ''),'rms=%.1f'%np.sqrt(np.mean(best.fun**2)))
