import cv2, numpy as np, json, sys
sys.path.insert(0,'tools')
from fitrot_lib import *
from scipy.optimize import minimize
TH=np.radians(47.5); F=3890/np.tan(TH)
C=json.load(open('ref/cam_fit.json'))
ext=(-8,14,-14,9); PPU=48
mos=cv2.imread('ref/mosaic_main.png')
valid=(mos.sum(2)>0)
D=1.308
xs,ys=np.meshgrid(np.arange(0,720,2),np.arange(100,1000,2))
pix=np.c_[xs.ravel(),ys.ravel()].astype(np.float64)
gx,gz=np.meshgrid(np.arange(ext[0],ext[1],1/PPU),np.arange(ext[2],ext[3],1/PPU))
GP=np.stack([gx.ravel(),np.zeros(gx.size),gz.ravel()],1)
def synth(x,mosg,vf):
    c=cam(TH,0,(x[0],x[1]),D*F/100,F)
    G=unproj(c,F,pix)
    mx=((G[:,0]-ext[0])*PPU).reshape(xs.shape).astype(np.float32); my=((G[:,2]-ext[2])*PPU).reshape(xs.shape).astype(np.float32)
    return cv2.remap(mosg,mx,my,cv2.INTER_LINEAR), cv2.remap(vf,mx,my,cv2.INTER_LINEAR)
def cost(x,img,imask,mosg,vf):
    s,v=synth(x,mosg,vf)
    m=(v>0.99)&imask
    if m.sum()<3000: return 1e9
    a=s[m]; b=img[m]; a=a-a.mean(); b=b-b.mean()
    return -float((a*b).sum()/np.sqrt((a*a).sum()*(b*b).sum()+1e-9))
out={}
prev=np.array([0.624,-0.752]); vel=np.array([0.0,0.0])
for f in range(1381,1588,3):
    im=cv2.imread('ref/all/%04d.jpg'%f)
    hsv=cv2.cvtColor(im,cv2.COLOR_BGR2HSV); h,s,v=cv2.split(hsv)
    bad=((((h<8)|(h>172))&(s>150)&(v>120))|((h>100)&(h<130)&(s>120))).astype(np.uint8)
    bad=cv2.dilate(bad,np.ones((25,25),np.uint8))
    g=cv2.GaussianBlur(cv2.cvtColor(im,cv2.COLOR_BGR2GRAY).astype(np.float32),(0,0),2.0)[100:1000:2,0:720:2]
    imask=(bad[100:1000:2,0:720:2]==0)
    mosg=cv2.cvtColor(mos,cv2.COLOR_BGR2GRAY).astype(np.float32); vf=valid.astype(np.float32)
    x0=prev+vel
    r=minimize(cost,x0,args=(g,imask,mosg,vf),method='Nelder-Mead',options=dict(xatol=0.002,fatol=1e-6,initial_simplex=x0+np.array([[0,0],[0.1,0],[0,0.1]])))
    vel=r.x-prev; prev=r.x
    out[f]=[float(r.x[0]),float(r.x[1]),D]
    # extend mosaic
    c=cam(TH,0,(r.x[0],r.x[1]),D*F/100,F)
    p=proj(c,F,GP).astype(np.float32)
    mx=p[:,0].reshape(gx.shape); my=p[:,1].reshape(gx.shape)
    w=cv2.remap(im,mx,my,cv2.INTER_LINEAR)
    inside=(mx>=4)&(mx<716)&(my>=110)&(my<1000)&~((mx>500)&(my<110))
    new=inside&~valid
    mos[new]=w[new]; valid|=new
    if (f-1381)%15==0: print(f,'g=(%.3f,%.3f) ncc=%.3f'%(r.x[0],r.x[1],-r.fun),'chain (%.2f,%.2f)'%(C[str(f)]['gx'],C[str(f)]['gz']) if str(f) in C else '')
json.dump(out,open('ref/cam_pan.json','w'))
cv2.imwrite('ref/mosaic_prog.png',mos)
