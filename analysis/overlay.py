import cv2, numpy as np, json, sys
sys.path.insert(0,'/agent/work/tools')
from fitrot_lib import *
TH=np.radians(47.5); F=3890/np.tan(TH)
CF=json.load(open('/agent/work/app/src/data/camera.json'))['cam']
def camf(i):
    psi,gx,gz,d=CF[i-1]; return cam(TH,np.radians(psi),(gx,gz),d*F/100,F)
def P(c,pts): return proj(c,F,np.array(pts,float))
def draw(frame,out=None):
    L=json.load(open('/agent/work/app/src/data/layout.json'))
    im=cv2.imread('/agent/work/ref/all/%04d.jpg'%frame); c=camf(frame)
    def poly(pts,col,closed=False,th=2):
        p=P(c,pts).round().astype(np.int32)
        cv2.polylines(im,[p],closed,col,th,cv2.LINE_AA)
        for q in p: cv2.circle(im,tuple(int(v) for v in q),3,col,-1)
    poly(L['path'],(255,255,0))
    poly([[x,0,z] for x,z in L['wall']],(0,255,0))
    low=[]
    for x,z in L['wall']:
        low.append([x,-0.6 if x<1.5 else max(-1.05,-0.6-(x-1.5)*0.15),z])
    poly(low,(0,160,0),th=1)
    poly([[x,y,z] for x,z,y in L['rim']],(255,0,255))
    for k in ['house','barracks1','barracks2','tower1','tower2']:
        x,z=L[k]; s=0.4; poly([[x-s,0,z-s],[x+s,0,z-s],[x+s,0,z+s],[x-s,0,z+s]],(0,0,255),True,1)
    x,z=L['enemyMain']; s=0.7; poly([[x-s,-1.05,z-s],[x+s,-1.05,z-s],[x+s,-1.05,z+s],[x-s,-1.05,z+s]],(0,0,255),True,1)
    for x,z in L['enemyHuts']:
        s=0.4; poly([[x-s,-1.05,z-s],[x+s,-1.05,z-s],[x+s,-1.05,z+s],[x-s,-1.05,z+s]],(0,128,255),True,1)
    for x,y,z,s in L['cacti']:
        p=P(c,[[x,y,z]])[0]; cv2.circle(im,(int(p[0]),int(p[1])),6,(0,255,255),2)
    if out: cv2.imwrite(out,im)
    return im
if __name__=='__main__':
    frames=[int(a) for a in sys.argv[1:]] or [1,600,1300,1441,1531,1690]
    tiles=[cv2.resize(draw(f),None,fx=0.6,fy=0.6,interpolation=cv2.INTER_AREA) for f in frames]
    rows=[np.hstack(tiles[i:i+3]) for i in range(0,len(tiles),3)]
    cv2.imwrite('/agent/work/ref/overlay.png',np.vstack(rows))
