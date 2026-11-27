import cv2, numpy as np, json, sys
sys.path.insert(0,'tools')
from fitrot_lib import *
from scipy.optimize import least_squares
TH=np.radians(47.5); F0=3890/np.tan(TH)
C=json.load(open('ref/cam_fit.json'))
ext=(-8,14,-14,9); PPU=48
A=cv2.imread('ref/mosaic_main.png'); B=cv2.imread('ref/mosaic_base.png')
mos=A.copy(); hole=(A.sum(2)==0); mos[hole]=B[hole]
cv2.imwrite('ref/mosaic_all.png',mos)
def render(c,F):
    # for each output pixel, unproject to ground, sample mosaic
    xs,ys=np.meshgrid(np.arange(720),np.arange(1280))
    p=np.c_[xs.ravel(),ys.ravel()].astype(np.float64)
    G=unproj(c,F,p)
    mx=((G[:,0]-ext[0])*PPU).reshape(1280,720).astype(np.float32); my=((G[:,2]-ext[2])*PPU).reshape(1280,720).astype(np.float32)
    return cv2.remap(mos,mx,my,cv2.INTER_LINEAR), G.reshape(1280,720,3)
sift=cv2.SIFT_create(nfeatures=6000,contrastThreshold=0.008)
def fit(frame, x0, iters=3, free=('psi','gx','gz','d')):
    im=cv2.imread('ref/all/%04d.jpg'%frame)
    x=dict(x0)
    for it in range(iters):
        c=cam(x['th'],np.radians(x['psi']),(x['gx'],x['gz']),x['d']*x['F']/100,x['F'])
        syn,G=render(c,x['F'])
        cv2.imwrite('ref/syn_%d_%d.jpg'%(frame,it),np.hstack([syn,im]))
        g1=cv2.cvtColor(syn,cv2.COLOR_BGR2GRAY); g2=cv2.cvtColor(im,cv2.COLOR_BGR2GRAY)
        m1=(syn.sum(2)>0).astype(np.uint8)*255; m1=cv2.erode(m1,np.ones((9,9),np.uint8))
        k1,d1=sift.detectAndCompute(g1,m1); k2,d2=sift.detectAndCompute(g2,None)
        mm=cv2.BFMatcher().knnMatch(d1,d2,k=2)
        good=[m for m,n in mm if m.distance<0.8*n.distance]
        p1=np.float32([k1[m.queryIdx].pt for m in good]); p2=np.float32([k2[m.trainIdx].pt for m in good])
        d=np.linalg.norm(p1-p2,axis=1); keep=d<120
        p1=p1[keep]; p2=p2[keep]
        H,inl=cv2.findHomography(p1,p2,cv2.RANSAC,5.0); inl=inl.ravel()>0
        p1=p1[inl]; p2=p2[inl]
        W=G[np.clip(p1[:,1].round().astype(int),0,1279),np.clip(p1[:,0].round().astype(int),0,719)]
        names=list(free)
        def res(v):
            y=dict(x); 
            for n,val in zip(names,v): y[n]=val
            if 'th' in names and 'F' not in names: y['F']=3890/np.tan(y['th'])
            cc=cam(y['th'],np.radians(y['psi']),(y['gx'],y['gz']),y['d']*y['F']/100,y['F'])
            return (proj(cc,y['F'],W)-p2).ravel()
        r=least_squares(res,[x[n] for n in names],loss='soft_l1',f_scale=3)
        for n,val in zip(names,r.x): x[n]=float(val)
        if 'th' in names and 'F' not in names: x['F']=3890/np.tan(x['th'])
        print(frame,'it',it,'matches',len(p1),'rms %.2f'%np.sqrt(np.mean(r.fun**2)),{k:round(v,3) for k,v in x.items()},'th_deg %.1f'%np.degrees(x['th']))
    return x
o=C['1681']
x0=dict(th=TH,F=F0,psi=o['psi'],gx=o['gx'],gz=o['gz'],d=o['d'])
x=fit(1681,x0,3)
x=fit(1681,x,2,free=('psi','gx','gz','d','th'))
x2=fit(1681,x,2,free=('psi','gx','gz','d','th','F'))
json.dump(dict(fixed=x,freeF=x2),open('ref/finalcam.json','w'))
