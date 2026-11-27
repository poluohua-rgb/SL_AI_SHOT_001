import cv2, numpy as np, json, sys
sys.path.insert(0,'tools')
from fitrot_lib import *
from scipy.optimize import least_squares
from scipy.sparse import lil_matrix
TH=np.radians(47.5); F=3890/np.tan(TH)
C=json.load(open('ref/cam_fit.json'))
START=1573; END=1672; STEP=3
o=C[str(START)]
x0cam=[0.0,5.76,-3.0,1.308]
c0=cam(TH,*[x0cam[0]],(x0cam[1],x0cam[2]),x0cam[3]*F/100,F)
def gray(i): return cv2.cvtColor(cv2.imread('ref/all/%04d.jpg'%i),cv2.COLOR_BGR2GRAY)
g0=gray(START)
mask=np.ones(g0.shape,np.uint8)*255; mask[:100,480:]=0; mask[1050:]=0
pts=cv2.goodFeaturesToTrack(g0,2500,0.004,7,mask=mask)
N=len(pts)
alive=np.ones(N,bool); cur=pts.copy(); prev=g0
lk=dict(winSize=(21,21),maxLevel=3,criteria=(cv2.TERM_CRITERIA_EPS|cv2.TERM_CRITERIA_COUNT,30,0.01))
obs={START:(np.arange(N),pts.reshape(-1,2).copy())}
for i in range(START+1,END+1):
    g=gray(i)
    nxt,st,err=cv2.calcOpticalFlowPyrLK(prev,g,cur,None,**lk)
    back,st2,_=cv2.calcOpticalFlowPyrLK(g,prev,nxt,None,**lk)
    fb=np.linalg.norm((back-cur).reshape(-1,2),axis=1)
    p=nxt.reshape(-1,2)
    ok=(st.ravel()==1)&(st2.ravel()==1)&(fb<0.8)&(p[:,0]>2)&(p[:,0]<718)&(p[:,1]>2)&(p[:,1]<1278)
    alive&=ok
    idx=np.where(alive)[0]
    Hm,inl=cv2.findHomography(cur.reshape(-1,2)[idx],p[idx],cv2.RANSAC,5.0)
    alive[idx[inl.ravel()==0]]=False
    cur=nxt; prev=g
    if (i-START)%STEP==0:
        idx=np.where(alive)[0]; obs[i]=(idx.copy(),p[idx].copy())
frames=sorted(obs)
# keep points seen in >= 12 frames
cnt=np.zeros(N,int)
for f in frames: cnt[obs[f][0]]+=1
keep=np.where(cnt>=12)[0]; remap=-np.ones(N,int); remap[keep]=np.arange(len(keep))
print('points',len(keep),'frames',len(frames))
W0=unproj(c0,F,pts.reshape(-1,2)[keep].astype(np.float64))
fi=[];pi=[];uv=[]
for k,f in enumerate(frames):
    idx,p=obs[f]; m=remap[idx]>=0
    fi+= [k]*int(m.sum()); pi+=list(remap[idx][m]); uv+=list(p[m])
fi=np.array(fi);pi=np.array(pi);uv=np.array(uv)
nf=len(frames); npnt=len(keep)
def unpack(v):
    cams=v[:4*(nf-1)].reshape(nf-1,4); P=v[4*(nf-1):].reshape(npnt,3); return cams,P
def project_all(v):
    cams,P=unpack(v)
    out=np.zeros((len(fi),2))
    for k in range(nf):
        cp=x0cam if k==0 else cams[k-1]
        cc=cam(TH,cp[0],(cp[1],cp[2]),cp[3]*F/100,F)
        m=fi==k
        out[m]=proj(cc,F,P[pi[m]])
    return out
PW=0.5
def res(v):
    cams,P=unpack(v)
    r=(project_all(v)-uv).ravel()
    return np.concatenate([r,PW*P[:,1]])
v0=np.concatenate([np.tile(x0cam,nf-1),W0.ravel()])
A=lil_matrix((2*len(fi)+npnt,len(v0)),dtype=int)
for j in range(len(fi)):
    k=fi[j]
    for a in range(2):
        if k>0: A[2*j+a,4*(k-1):4*k]=1
        A[2*j+a,4*(nf-1)+3*pi[j]:4*(nf-1)+3*pi[j]+3]=1
for q in range(npnt): A[2*len(fi)+q,4*(nf-1)+3*q+1]=1
# init cams from klt fit
K=json.load(open('ref/klt_cam_1573.json')); SC=1.308/1.394
for k,f in enumerate(frames[1:]):
    oo=K[str(f)]; v0[4*k:4*k+4]=[np.radians(oo['psi']-1.7),5.76+(oo['gx']-6.19)*SC,-3.0+(oo['gz']+2.88)*SC,oo['d']*SC]
r=least_squares(res,v0,jac_sparsity=A,loss='soft_l1',f_scale=1.5,max_nfev=200,verbose=0,x_scale='jac')
cams,P=unpack(r.x)
rr=(project_all(r.x)-uv); print('rms px',np.sqrt((rr**2).mean()),'median',np.median(np.abs(rr)))
for k,f in enumerate(frames[1:]):
    if k%3==2 or k==nf-2: print(f,'psi=%.1f g=(%.2f,%.2f) d=%.3f'%(np.degrees(cams[k][0]),cams[k][1],cams[k][2],cams[k][3]))
h=P[:,1]
print('height hist:'); 
hist,edges=np.histogram(h,bins=np.arange(-2,4.01,0.25))
for a,b in zip(edges,hist): print(' %5.2f %s'%(a,'#'*int(b)))
json.dump(dict(frames=frames,cams=cams.tolist(),P=P.tolist(),p0=pts.reshape(-1,2)[keep].tolist()),open('ref/sfm2.json','w'))
# visualize heights on start frame
im=cv2.imread('ref/all/%04d.jpg'%START)
for (x,y),hh in zip(pts.reshape(-1,2)[keep],h):
    col=(0,255,0) if abs(hh)<0.2 else ((255,0,0) if hh<-0.2 else (0,0,255))
    cv2.circle(im,(int(x),int(y)),3,col,-1)
    cv2.putText(im,'%.1f'%hh,(int(x)+3,int(y)-3),cv2.FONT_HERSHEY_SIMPLEX,0.33,col,1)
cv2.imwrite('ref/sfm2_heights.jpg',im)
