import cv2, numpy as np, json, sys
sys.path.insert(0,'tools')
from fitrot_lib import *
from scipy.optimize import least_squares
TH=np.radians(47.5); F=3890/np.tan(TH)
C=json.load(open('ref/cam_fit.json'))
START=int(sys.argv[1]) if len(sys.argv)>1 else 1573
END=1700
o=C[str(START)]
c0=cam(TH,np.radians(o['psi']),(o['gx'],o['gz']),o['d']*F/100,F)
def gray(i): return cv2.cvtColor(cv2.imread('ref/all/%04d.jpg'%i),cv2.COLOR_BGR2GRAY)
g0=gray(START)
im0=cv2.imread('ref/all/%04d.jpg'%START); hsv=cv2.cvtColor(im0,cv2.COLOR_BGR2HSV)
mask=np.ones(g0.shape,np.uint8)*255; mask[:100,480:]=0; mask[1000:]=0
pts=cv2.goodFeaturesToTrack(g0,1500,0.005,8,mask=mask)
W=unproj(c0,F,pts.reshape(-1,2).astype(np.float64))
alive=np.ones(len(pts),bool); cur=pts.copy(); prev=g0
lk=dict(winSize=(21,21),maxLevel=3,criteria=(cv2.TERM_CRITERIA_EPS|cv2.TERM_CRITERIA_COUNT,30,0.01))
x=np.array([np.radians(o['psi']),o['gx'],o['gz'],o['d']])
res_out={}
for i in range(START+1,END+1):
    g=gray(i)
    nxt,st,err=cv2.calcOpticalFlowPyrLK(prev,g,cur,None,**lk)
    back,st2,_=cv2.calcOpticalFlowPyrLK(g,prev,nxt,None,**lk)
    fb=np.linalg.norm((back-cur).reshape(-1,2),axis=1)
    ok=(st.ravel()==1)&(st2.ravel()==1)&(fb<1.0)
    p=nxt.reshape(-1,2)
    ok&=(p[:,0]>2)&(p[:,0]<718)&(p[:,1]>2)&(p[:,1]<1278)
    alive&=ok
    # RANSAC homography between cur and nxt on alive
    idx=np.where(alive)[0]
    if len(idx)>20:
        H,inl=cv2.findHomography(cur.reshape(-1,2)[idx],p[idx],cv2.RANSAC,2.0)
        alive[idx[inl.ravel()==0]]=False
    cur=nxt; prev=g
    idx=np.where(alive)[0]
    def res(v,th=TH):
        cc=cam(th,v[0],(v[1],v[2]),v[3]*F/100,F)
        return (proj(cc,F,W[idx])-p[idx]).ravel()
    r=least_squares(res,x,loss='soft_l1',f_scale=3.0); x=r.x
    def res2(v): return res(v[:4],v[4])
    r2=least_squares(res2,list(x)+[TH],loss='soft_l1',f_scale=3.0)
    res_out[i]=dict(psi=float(np.degrees(x[0])),gx=float(x[1]),gz=float(x[2]),d=float(x[3]),n=int(len(idx)),rms=float(np.sqrt(np.mean(r.fun**2))))
    if (i-START)%6==0 or i==END:
        print(i,'n',len(idx),'psi=%.1f g=(%.2f,%.2f) d=%.3f rms=%.1f'%(np.degrees(x[0]),x[1],x[2],x[3],np.sqrt(np.mean(r.fun**2))),'| free th: psi=%.1f g=(%.2f,%.2f) d=%.3f th=%.1f rms=%.1f'%(np.degrees(r2.x[0]),r2.x[1],r2.x[2],r2.x[3],np.degrees(r2.x[4]),np.sqrt(np.mean(r2.fun**2))))
json.dump(res_out,open('ref/klt_cam_%d.json'%START,'w'))
