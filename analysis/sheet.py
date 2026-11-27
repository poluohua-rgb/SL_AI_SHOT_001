import cv2, numpy as np, sys
# usage: sheet.py out start step count cols [x y w h] [scale]
out=sys.argv[1]; start=int(sys.argv[2]); step=int(sys.argv[3]); count=int(sys.argv[4]); cols=int(sys.argv[5])
x,y,w,h=(int(v) for v in sys.argv[6:10]) if len(sys.argv)>=10 else (0,0,720,1280)
sc=float(sys.argv[10]) if len(sys.argv)>10 else 0.5
src=sys.argv[11] if len(sys.argv)>11 else 'ref/all/%04d.jpg'
tiles=[]
for k in range(count):
    i=start+k*step
    im=cv2.imread(src%i)
    if im is None: continue
    im=im[y:y+h,x:x+w]
    im=cv2.resize(im,None,fx=sc,fy=sc,interpolation=cv2.INTER_AREA if sc<1 else cv2.INTER_CUBIC)
    cv2.putText(im,'%d %.2fs'%(i,(i-1)/30),(4,16),cv2.FONT_HERSHEY_SIMPLEX,0.5,(0,0,0),3)
    cv2.putText(im,'%d %.2fs'%(i,(i-1)/30),(4,16),cv2.FONT_HERSHEY_SIMPLEX,0.5,(255,255,255),1)
    tiles.append(im)
rows=[]
for r in range(0,len(tiles),cols):
    row=tiles[r:r+cols]
    while len(row)<cols: row.append(np.zeros_like(tiles[0]))
    rows.append(np.hstack(row))
cv2.imwrite(out,np.vstack(rows))
