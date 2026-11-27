import cv2, numpy as np, json, sys
sys.path.insert(0,'tools')
from fitrot_lib import *
TH=np.radians(47.5); F=3890/np.tan(TH)
CF=json.load(open('ref/cam_final.json'))['cam']
def camf(i):
    psi,gx,gz,d=CF[i-1]; return cam(TH,np.radians(psi),(gx,gz),d*F/100,F)
def topdown(i,ext,ppu,Y=0.0):
    c=camf(i)
    xs,zs=np.meshgrid(np.arange(ext[0],ext[1],1/ppu),np.arange(ext[2],ext[3],1/ppu))
    P=np.stack([xs.ravel(),np.full(xs.size,Y),zs.ravel()],1)
    p=proj(c,F,P).astype(np.float32)
    im=cv2.imread('ref/all/%04d.jpg'%i)
    mx=p[:,0].reshape(xs.shape); my=p[:,1].reshape(xs.shape)
    w=cv2.remap(im,mx,my,cv2.INTER_LINEAR)
    valid=(mx>=0)&(mx<720)&(my>=0)&(my<1280)&~((mx>520)&(my<90))
    return w,valid
def med(frames,ext,ppu,Y=0.0):
    st=[];vs=[]
    for i in frames:
        w,v=topdown(i,ext,ppu,Y); st.append(w.astype(np.float32)); vs.append(v)
    S=np.stack(st); V=np.stack(vs); S[~V]=np.nan
    import warnings
    with warnings.catch_warnings():
        warnings.simplefilter('ignore'); m=np.nanmedian(S,axis=0)
    return np.nan_to_num(m).astype(np.uint8)
def grid(img,ext,ppu,step=1.0):
    out=img.copy(); x0,x1,z0,z1=ext
    for x in np.arange(np.ceil(x0/step)*step,x1+1e-6,step):
        px=int(round((x-x0)*ppu)); major=abs(x-round(x))<1e-6
        cv2.line(out,(px,0),(px,out.shape[0]),(0,255,255) if (major and int(round(x))%5==0) else ((255,255,255) if major else (185,185,185)),1)
        if major: cv2.putText(out,'%d'%round(x),(px+2,12),cv2.FONT_HERSHEY_SIMPLEX,0.45,(0,255,0),1)
    for z in np.arange(np.ceil(z0/step)*step,z1+1e-6,step):
        pz=int(round((z-z0)*ppu)); major=abs(z-round(z))<1e-6
        cv2.line(out,(0,pz),(out.shape[1],pz),(0,255,255) if (major and int(round(z))%5==0) else ((255,255,255) if major else (185,185,185)),1)
        if major: cv2.putText(out,'%d'%round(z),(2,pz-2),cv2.FONT_HERSHEY_SIMPLEX,0.45,(0,255,0),1)
    return out
if __name__=='__main__':
    e=(2,10.5,-7.5,3); m=med(list(range(1501,1585,6)),e,96); cv2.imwrite('ref/mapB.png',m); cv2.imwrite('ref/mapB_grid.png',grid(m,e,96,0.5))
    e=(-9,15,-15,8); m=med(list(range(1660,1695,5)),e,40); cv2.imwrite('ref/mapF.png',m); cv2.imwrite('ref/mapF_grid.png',grid(m,e,40))
    e=(-9,15,-15,8); m=med(list(range(1660,1695,5)),e,40,-0.8); cv2.imwrite('ref/mapF_low.png',m); cv2.imwrite('ref/mapF_low_grid.png',grid(m,e,40))
