import cv2, numpy as np, json
segs=[]; prev=None
crops=[]
for i in range(1,1801):
    im=cv2.imread('ref/all/%04d.jpg'%i)
    c=im[24:80,545:650]
    g=cv2.cvtColor(c,cv2.COLOR_BGR2GRAY)
    m=(g>175).astype(np.uint8)
    if prev is None or np.sum(m!=prev)>60:
        segs.append(i); crops.append(c.copy())
    prev=m
print(len(segs)); print(segs)
json.dump(segs,open('ref/hud_segs.json','w'))
cols=10; tiles=[]
for i,c in zip(segs,crops):
    t=cv2.resize(c,None,fx=1.0,fy=1.0)
    t=cv2.copyMakeBorder(t,14,0,0,0,cv2.BORDER_CONSTANT,value=(0,0,0))
    cv2.putText(t,str(i),(2,11),cv2.FONT_HERSHEY_SIMPLEX,0.4,(0,255,0),1)
    tiles.append(t)
rows=[]
for r in range(0,len(tiles),cols):
    row=tiles[r:r+cols]
    while len(row)<cols: row.append(np.zeros_like(tiles[0]))
    rows.append(np.hstack(row))
sheet=np.vstack(rows); cv2.imwrite('ref/hud_sheet.png',sheet); print(sheet.shape)
