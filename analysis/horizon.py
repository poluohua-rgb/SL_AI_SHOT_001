import json, numpy as np
T=json.load(open('ref/track_homo.json'))
for i in [181,301,601,721,901,1021,1201,1321,1381]:
    H=np.array(T[str(i)])
    w,v=np.linalg.eig(H)
    w=np.real(w)
    # double eigenvalue: pick the two closest
    ws=sorted(w); 
    lam = (ws[0]+ws[1])/2 if abs(ws[0]-ws[1])<abs(ws[1]-ws[2]) else (ws[1]+ws[2])/2
    M=H-lam*np.eye(3)
    U,S,Vt=np.linalg.svd(M)
    l=Vt[0]; a=U[:,0]*S[0]
    # horizon line l: l0 x + l1 y + l2 = 0 ; y at x=360
    yh=-(l[0]*360+l[2])/l[1]
    slope=-l[0]/l[1]
    print(i,'eig',np.round(ws,4),'S',S.round(4),'horizon y@360=%.0f slope=%.3f'%(yh,slope), 'a(epipole)',(a[:2]/a[2]).round(0))
