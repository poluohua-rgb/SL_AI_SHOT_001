import json, numpy as np
TH=np.radians(47.5)
C=json.load(open('ref/cam_fit.json')); P=json.load(open('ref/cam_pan.json')); S=json.load(open('ref/sfm2.json'))
HU=0.42
kf={}
for k,o in C.items():
    k=int(k)
    if k<=1381: kf[k]=[0.0,o['gx'],o['gz'],o['d']]
for k,v in P.items():
    k=int(k)
    if k>1381: kf[k]=[0.0,v[0],v[1],v[2]]
for f,c in zip(S['frames'][1:],S['cams']):
    if f<1588: continue
    psi=c[0]; sh=HU/np.tan(TH)
    gx=c[1]+sh*np.sin(psi); gz=c[2]+sh*np.cos(psi)-sh; d=c[3]-HU/np.sin(TH)/35.645
    kf[f]=[float(np.degrees(psi)),float(gx),float(gz),float(d)]
frames=sorted(kf)
arr=np.array([[f]+kf[f] for f in frames])
# resample to every frame 1..1800 with linear interp, then light smoothing
fs=np.arange(1,1801)
out=np.stack([np.interp(fs,arr[:,0],arr[:,j]) for j in range(1,5)],1)
def smooth(a,w):
    k=np.ones(w)/w; pad=np.pad(a,(w//2,w//2),mode='edge'); return np.convolve(pad,k,mode='valid')
for j in range(4): out[:,j]=smooth(smooth(out[:,j],5),5)
json.dump(dict(frames=fs.tolist(),cam=out.round(4).tolist()),open('ref/cam_final.json','w'))
for f in [1,151,301,601,901,1201,1381,1441,1501,1585,1600,1621,1636,1672,1800]:
    print(f,out[f-1].round(3))
