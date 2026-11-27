import sys, cv2, numpy as np
sys.path.insert(0,'tools')
import mosaic as M
def grid2(img,ext,ppu):
    x0,x1,z0,z1=ext
    out=img.copy()
    v=np.arange(np.ceil(x0*2)/2,x1+1e-6,0.5)
    for x in v:
        px=int(round((x-x0)*ppu)); major=abs(x-round(x))<1e-6
        cv2.line(out,(px,0),(px,out.shape[0]),(255,255,255) if major else (190,190,190),1)
        if major: cv2.putText(out,'%d'%x,(px+2,12),cv2.FONT_HERSHEY_SIMPLEX,0.45,(0,255,0),1)
    for z in np.arange(np.ceil(z0*2)/2,z1+1e-6,0.5):
        pz=int(round((z-z0)*ppu)); major=abs(z-round(z))<1e-6
        cv2.line(out,(0,pz),(out.shape[1],pz),(255,255,255) if major else (190,190,190),1)
        if major: cv2.putText(out,'%d'%z,(2,pz-2),cv2.FONT_HERSHEY_SIMPLEX,0.45,(0,255,0),1)
    return out
def make(name,frames,ext,ppu=96):
    stack=[];vals=[]
    for i in frames:
        w,v=M.topdown(i,*ext,ppu=ppu); stack.append(w.astype(np.float32)); vals.append(v)
    S=np.stack(stack); V=np.stack(vals); S[~V]=np.nan
    med=np.nan_to_num(np.nanmedian(S,axis=0)).astype(np.uint8)
    cv2.imwrite('ref/%s.png'%name,med); cv2.imwrite('ref/%s_grid.png'%name,grid2(med,ext,ppu))
make('mosA',list(range(1,1381,24)),(-5,3.5,-6,4.5))
make('mosB',list(range(1501,1585,6)),(2,10.5,-7,3.5))
make('mosC',list(range(601,1381,30)),(-6.5,6.5,-13.5,-4.5),ppu=72)
make('mosD',list(range(1,400,12)),(-5,3.5,-6,4.5))
