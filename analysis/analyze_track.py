import json, numpy as np
T=json.load(open('ref/track_homo.json'))
def ap(H,p):
    q=H@np.array([p[0],p[1],1.0]); return q[:2]/q[2]
for k in sorted(T,key=int):
    i=int(k)
    if (i-1)%60: continue
    H=np.array(T[k]); H/=H[2,2]
    c=ap(H,(360,640)); dx=ap(H,(370,640))-ap(H,(350,640)); dy=ap(H,(360,650))-ap(H,(360,630))
    # corners
    tl=ap(H,(0,0)); tr=ap(H,(720,0)); bl=ap(H,(0,1280)); br=ap(H,(720,1280))
    print(i,'t=%4.1f'%((i-1)/30),'c',c.round(0),'Jx',(dx/20).round(3),'Jy',(dy/20).round(3),'persp',H[2,:2].round(6),'topW',round(np.linalg.norm(tr-tl)),'botW',round(np.linalg.norm(br-bl)),'leftH',round(np.linalg.norm(bl-tl)))
