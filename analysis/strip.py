import cv2,numpy as np,sys
# strip.py out.jpg x0 y0 x1 y1 scale f1 f2 ...  -> two rows: reference / recreation crops
import os
MINE=os.environ.get('MINE','out/full')
out=sys.argv[1]; x0,y0,x1,y1=map(int,sys.argv[2:6]); sc=float(sys.argv[6]); fr=[int(v) for v in sys.argv[7:]]
rows=[]
for d in ['ref/all',sys.argv[1] if False else MINE]:
    t=[]
    for f in fr:
        im=cv2.imread('%s/%04d.jpg'%(d,f))[y0:y1,x0:x1]
        im=cv2.resize(im,None,fx=sc,fy=sc,interpolation=cv2.INTER_AREA)
        cv2.putText(im,str(f),(4,16),0,0.5,(0,0,0),3); cv2.putText(im,str(f),(4,16),0,0.5,(255,255,255),1)
        t.append(im)
    rows.append(np.hstack(t))
cv2.imwrite(out,np.vstack(rows),[cv2.IMWRITE_JPEG_QUALITY,88])
