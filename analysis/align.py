import cv2, numpy as np, json, sys
sys.path.insert(0,'tools')
from fitrot_lib import *
from scipy.optimize import minimize
TH=np.radians(47.5); F=3890/np.tan(TH)
C=json.load(open('ref/cam_fit.json'))
ext=(-8,14,-14,9); PPU=48
mos=cv2.imread('ref/mosaic_main.png')
mosg=cv2.cvtColor(mos,cv2.COLOR_BGR2GRAY).astype(np.float32)
valid=(mos.sum(2)>0).astype(np.float32)
xs,ys=np.meshgrid(np.arange(0,720,2),np.arange(100,1000,2))
pix=np.c_[xs.ravel(),ys.ravel()].astype(np.float64)
def synth(x):
    c=cam(TH,0,(x[0],x[1]),x[2]*F/100,F)
    G=unproj(c,F,pix)
    mx=((G[:,0]-ext[0])*PPU).reshape(xs.shape).astype(np.float32); my=((G[:,2]-ext[2])*PPU).reshape(xs.shape).astype(np.float32)
    s=cv2.remap(mosg,mx,my,cv2.INTER_LINEAR); v=cv2.remap(valid,mx,my,cv2.INTER_LINEAR)
    return s,v
def cost(x,img):
    s,v=synth(x)
    m=(v>0.99)&(xs<XMAX)
    if m.sum()<2000: return 1e9
    a=s[m]; b=img[m]
    a=a-a.mean(); b=b-b.mean()
    return -float((a*b).sum()/np.sqrt((a*a).sum()*(b*b).sum()+1e-9))
for f,XMAX in [(1381,720),(1411,720),(1429,500),(1441,330),(1447,300),(1453,260),(1459,230),(1465,200),(1471,170)]:
    im=cv2.imread('ref/all/%04d.jpg'%f); g=cv2.cvtColor(im,cv2.COLOR_BGR2GRAY).astype(np.float32)
    g=cv2.GaussianBlur(g,(0,0),2.0)[100:1000:2,0:720:2]
    o=C[str(f)]
    best=None
    for dx in [0,-0.3,-0.6]:
        x0=np.array([o['gx']+dx,o['gz'],1.313])
        r=minimize(cost,x0,args=(g,),method='Nelder-Mead',options=dict(xatol=0.003,fatol=1e-5,initial_simplex=x0+np.array([[0,0,0],[0.15,0,0],[0,0.15,0],[0,0,0.04]])))
        if best is None or r.fun<best.fun: best=r
    print(f,'chain g=(%.2f,%.2f) d=%.3f'%(o['gx'],o['gz'],o['d']),'-> aligned g=(%.3f,%.3f) d=%.3f ncc=%.3f'%(best.x[0],best.x[1],best.x[2],-best.fun))
