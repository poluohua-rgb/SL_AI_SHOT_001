import cv2, numpy as np, json, sys
sys.path.insert(0,'tools')
import track as T
def info(a,b):
    for mode in ['sim','homo']:
        H,ng,ni=T.match(a,b,mode)
        if H is None: print(a,b,mode,'fail',ng,ni); continue
        H=H/H[2,2]
        c=H@np.array([360,640,1.0]); c/=c[2]
        J=np.array([(H@np.array([370,640,1.0]))[:2]/(H@np.array([370,640,1.0]))[2]-c[:2], (H@np.array([360,650,1.0]))[:2]/(H@np.array([360,650,1.0]))[2]-c[:2]])/10
        print(a,'->',b,mode,'good',ng,'inl',ni,'center',c[:2].round(1),'Jx',J[0].round(3),'Jy',J[1].round(3))
for a,b in [(1441,1381),(1456,1381),(1456,1411),(1501,1441),(1501,1456),(1531,1456),(1561,1471),(1591,1501),(1561,1441)]:
    info(a,b)
