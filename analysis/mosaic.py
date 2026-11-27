import json, numpy as np, cv2, sys
sys.path.insert(0,'tools')
from fitrot_lib import *
TH=np.radians(47.5); F=3890/np.tan(TH)
C=json.load(open('ref/cam_fit.json'))
PPU=48
def topdown(i,x0,x1,z0,z1,ppu=PPU):
    o=C[str(i)]
    c=cam(TH,np.radians(o['psi']),(o['gx'],o['gz']),o['d']*F/100,F)
    xs,zs=np.meshgrid(np.arange(x0,x1,1/ppu),np.arange(z0,z1,1/ppu))
    P=np.stack([xs.ravel(),np.zeros(xs.size),zs.ravel()],1)
    p=proj(c,F,P).astype(np.float32)
    im=cv2.imread('ref/all/%04d.jpg'%i)
    mx=p[:,0].reshape(xs.shape); my=p[:,1].reshape(xs.shape)
    w=cv2.remap(im,mx,my,cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0))
    valid=(mx>=0)&(mx<720)&(my>=0)&(my<1280)
    # hud
    valid&=~((mx>520)&(my<90))
    return w,valid
def median_mosaic(frames,ext):
    stack=[];vals=[]
    for i in frames:
        w,v=topdown(i,*ext); stack.append(w.astype(np.float32)); vals.append(v)
    S=np.stack(stack); V=np.stack(vals)
    S[~V]=np.nan
    med=np.nanmedian(S,axis=0); med=np.nan_to_num(med).astype(np.uint8)
    return med
def grid(img,ext,ppu=PPU):
    x0,x1,z0,z1=ext
    out=img.copy()
    for x in range(int(np.ceil(x0)),int(x1)+1):
        px=int((x-x0)*ppu); cv2.line(out,(px,0),(px,out.shape[0]),(255,255,255) if x%5 else (0,255,255),1)
        cv2.putText(out,str(x),(px+2,12),cv2.FONT_HERSHEY_SIMPLEX,0.4,(0,255,0),1)
    for z in range(int(np.ceil(z0)),int(z1)+1):
        pz=int((z-z0)*ppu); cv2.line(out,(0,pz),(out.shape[1],pz),(255,255,255) if z%5 else (0,255,255),1)
        cv2.putText(out,str(z),(2,pz-2),cv2.FONT_HERSHEY_SIMPLEX,0.4,(0,255,0),1)
    return out
if __name__=='__main__':
    ext=(-8,14,-14,9)
    m=median_mosaic(list(range(1,1381,18)),ext); cv2.imwrite('ref/mosaic_main.png',m); cv2.imwrite('ref/mosaic_main_grid.png',grid(m,ext))
    m2=median_mosaic(list(range(1501,1585,6)),ext); cv2.imwrite('ref/mosaic_base.png',m2); cv2.imwrite('ref/mosaic_base_grid.png',grid(m2,ext))
    m3=median_mosaic(list(range(1657,1700,6)),(-12,16,-18,12)); cv2.imwrite('ref/mosaic_final.png',m3); cv2.imwrite('ref/mosaic_final_grid.png',grid(m3,(-12,16,-18,12)))
    print(m.shape)
