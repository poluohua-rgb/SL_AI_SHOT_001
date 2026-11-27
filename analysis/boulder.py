import cv2, numpy as np, json, sys
sys.path.insert(0,'tools')
from fitrot_lib import *
TH=np.radians(47.5); F=3890/np.tan(TH)
C=json.load(open('ref/cam_fit.json'))
keys=sorted(int(k) for k in C)
def camat(i):
    # interpolate cam params
    j=np.searchsorted(keys,i)
    if j>=len(keys): j=len(keys)-1
    k1=keys[j]; k0=keys[max(j-1,0)] if keys[j]!=i else k1
    if k0==k1: o=C[str(k1)]; return o
    a=(i-k0)/(k1-k0); o0=C[str(k0)]; o1=C[str(k1)]
    return {k:o0[k]*(1-a)+o1[k]*a for k in ['psi','gx','gz','d']}
out=[]
for i in range(1,1561):
    im=cv2.imread('ref/all/%04d.jpg'%i)
    hsv=cv2.cvtColor(im,cv2.COLOR_BGR2HSV)
    h,s,v=cv2.split(hsv)
    m=((s<74)&(v>115)&(v<205)).astype(np.uint8)
    m[0:100,500:]=0
    m=cv2.morphologyEx(m,cv2.MORPH_OPEN,np.ones((21,21),np.uint8))
    n,lab,st,cen=cv2.connectedComponentsWithStats(m)
    if n<2: out.append(None); continue
    j=1+np.argmax(st[1:,cv2.CC_STAT_AREA])
    area=st[j,cv2.CC_STAT_AREA]
    ys,xs=np.where(lab==j)
    cnt=np.c_[xs,ys].astype(np.float32)
    (cx,cy),r=cv2.minEnclosingCircle(cnt)
    o=camat(i)
    c=cam(TH,np.radians(o['psi']),(o['gx'],o['gz']),o['d']*F/100,F)
    R=r*o['d']/100
    # unproject to plane y=0.77
    pos,rr,u,f=c
    d=((cx-360)/F)*rr+(-(cy-640)/F)*u+f
    t=(0.77-pos[1])/d[1]
    P=pos+d*t
    out.append(dict(i=i,cx=float(cx),cy=float(cy),r=float(r),area=int(area),R=float(R),x=float(P[0]),z=float(P[2])))
json.dump(out,open('ref/boulder.json','w'))
for o in out[::30]:
    if o: print(o['i'],'px(%.0f,%.0f) r=%.0f area=%d fill=%.2f R=%.2f world(%.2f,%.2f)'%(o['cx'],o['cy'],o['r'],o['area'],o['area']/(np.pi*o['r']**2),o['R'],o['x'],o['z']))
