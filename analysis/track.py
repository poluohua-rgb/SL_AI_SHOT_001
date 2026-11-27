import cv2, numpy as np, json, sys
D='/agent/work/ref/all/%04d.jpg'
step=6
idxs=list(range(1,1801,step))
sift=cv2.SIFT_create(nfeatures=4000, contrastThreshold=0.01)
def load(i):
    im=cv2.imread(D%i)
    return im
def mask_for(im):
    hsv=cv2.cvtColor(im,cv2.COLOR_BGR2HSV)
    h,s,v=cv2.split(hsv)
    m=np.ones(im.shape[:2],np.uint8)*255
    # exclude saturated red/blue units
    red=((h<8)|(h>172))&(s>150)&(v>120)
    blue=((h>100)&(h<130))&(s>120)
    bad=(red|blue).astype(np.uint8)*255
    bad=cv2.dilate(bad,np.ones((15,15),np.uint8))
    m[bad>0]=0
    m[0:90,520:720]=0   # HUD
    return m
feats={}
def feat(i):
    if i not in feats:
        im=load(i)
        g=cv2.cvtColor(im,cv2.COLOR_BGR2GRAY)
        clahe=cv2.createCLAHE(3.0,(8,8)); g=clahe.apply(g)
        kp,des=sift.detectAndCompute(g,mask_for(im))
        feats[i]=(np.float32([k.pt for k in kp]),des)
    return feats[i]
bf=cv2.BFMatcher()
def match(a,b,mode='homo'):
    pa,da=feat(a); pb,db=feat(b)
    if da is None or db is None or len(da)<10 or len(db)<10: return None,0,0
    mm=bf.knnMatch(da,db,k=2)
    good=[m for m,n in mm if m.distance<0.75*n.distance]
    if len(good)<8: return None,len(good),0
    src=pa[[m.queryIdx for m in good]]; dst=pb[[m.trainIdx for m in good]]
    if mode=='homo':
        H,inl=cv2.findHomography(src,dst,cv2.RANSAC,3.0)
    else:
        A,inl=cv2.estimateAffinePartial2D(src,dst,method=cv2.RANSAC,ransacReprojThreshold=3.0)
        H=None if A is None else np.vstack([A,[0,0,1]])
    return H,len(good),int(inl.sum()) if inl is not None else 0
if __name__=='__main__':
    mode=sys.argv[1] if len(sys.argv)>1 else 'homo'
    out={}
    anchor=idxs[0]; Hanchor=np.eye(3); out[anchor]=np.eye(3).tolist()
    for i in idxs[1:]:
        H,ng,ni=match(i,anchor,mode)
        ok = H is not None and ni>=40
        if not ok:
            # new anchor = previous frame
            prev=i-step
            anchor=prev; Hanchor=np.array(out[prev])
            H,ng,ni=match(i,anchor,mode)
            print('reanchor at',prev)
        if H is None:
            print('FAIL',i,ng,ni); out[i]=out[i-step]; continue
        Ht=Hanchor@H
        out[i]=Ht.tolist()
        c=Ht@np.array([360,640,1.0]); c/=c[2]
        sc=np.sqrt(abs(np.linalg.det(Ht[:2,:2]/Ht[2,2])))
        print(i,'t=%.2f'%((i-1)/30),'good',ng,'inl',ni,'center->',c[:2].round(1),'scale',round(sc,3))
    json.dump(out,open('/agent/work/ref/track_%s.json'%mode,'w'))
