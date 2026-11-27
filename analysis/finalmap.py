import cv2, numpy as np, json, sys
sys.path.insert(0,'tools')
from fitrot_lib import *
TH=np.radians(47.5); F=3890/np.tan(TH)
S=json.load(open('ref/sfm.json'))
frames=S['frames']; cams=S['cams']
def topdown(i,cp,ext,ppu,Y):
    c=cam(TH,cp[0],(cp[1],cp[2]),cp[3]*F/100,F)
    xs,zs=np.meshgrid(np.arange(ext[0],ext[1],1/ppu),np.arange(ext[2],ext[3],1/ppu))
    P=np.stack([xs.ravel(),np.full(xs.size,Y),zs.ravel()],1)
    p=proj(c,F,P).astype(np.float32)
    im=cv2.imread('ref/all/%04d.jpg'%i)
    mx=p[:,0].reshape(xs.shape); my=p[:,1].reshape(xs.shape)
    return cv2.remap(im,mx,my,cv2.INTER_LINEAR)
def grid(img,ext,ppu):
    out=img.copy(); x0,x1,z0,z1=ext
    for x in range(int(np.ceil(x0)),int(x1)+1):
        px=int((x-x0)*ppu); cv2.line(out,(px,0),(px,out.shape[0]),(255,255,255) if x%5 else (0,255,255),1)
        cv2.putText(out,str(x),(px+2,12),cv2.FONT_HERSHEY_SIMPLEX,0.45,(0,255,0),1)
    for z in range(int(np.ceil(z0)),int(z1)+1):
        pz=int((z-z0)*ppu); cv2.line(out,(0,pz),(out.shape[1],pz),(255,255,255) if z%5 else (0,255,255),1)
        cv2.putText(out,str(z),(2,pz-2),cv2.FONT_HERSHEY_SIMPLEX,0.45,(0,255,0),1)
    return out
ext=(-9,15,-15,8); ppu=40
k=frames.index(1630); 
for f,Y,name in [(1630,0.45,'final_1630_up'),(1672,0.45,'final_1672_up'),(1672,-0.3,'final_1672_low')]:
    k=frames.index(f); m=topdown(f,cams[k-1],ext,ppu,Y)
    cv2.imwrite('ref/%s.png'%name,grid(m,ext,ppu))
