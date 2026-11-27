import cv2, numpy as np, json, sys
sys.path.insert(0,'tools')
import track as T
T.step=1
def chain(frames,mode):
    H=np.eye(3); out={frames[0]:H.copy()}
    for a,b in zip(frames[1:],frames[:-1]):
        h,ng,ni=T.match(a,b,mode)
        if h is None: print('fail',a); h=np.eye(3)
        H=H@h; out[a]=H.copy()
        if ni<60: print('low',a,ng,ni)
    return out
for step in [3,6]:
  for mode in ['homo','sim']:
    fr=list(range(1381,1592,step))
    o=chain(fr,mode)
    H=o[fr[-1]]; H=H/H[2,2]
    c=H@np.array([360,640,1.0]); c/=c[2]
    sc=np.sqrt(abs(np.linalg.det(H[:2,:2])))
    print(step,mode,'center',c[:2].round(1),'scale',round(sc,4),'rot',round(np.degrees(np.arctan2(H[1,0],H[0,0])),2),'persp',H[2,:2])
