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
out={}
x=np.array([0,0,0,1.0])
for k in sorted(T,key=int):
    H=np.array(T[k])
    A=ap(H,B)
    G=unproj(cA,F,A)
    def res(x):
        cB=cam(TH,x[0],(x[1],x[2]),x[3]*F/100,F)
        return (proj(cB,F,G)-B).ravel()
    r=least_squares(res,x)
    x=r.x
    out[int(k)]=dict(t=(int(k)-1)/30,psi=float(np.degrees(x[0])),gx=float(x[1]),gz=float(x[2]),d=float(x[3]),rms=float(np.sqrt(np.mean(r.fun**2))))
json.dump(out,open('ref/cam_fit.json','w'),indent=0)
for k in sorted(out):
    if (k-1)%30==0 or k>1380:
        o=out[k]; print(k,'t=%5.2f psi=%6.2f g=(%6.3f,%6.3f) d=%.3f rms=%.1f'%(o['t'],o['psi'],o['gx'],o['gz'],o['d'],o['rms']))
