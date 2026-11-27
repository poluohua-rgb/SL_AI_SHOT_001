import cv2,numpy as np,sys
def col(im,x,y,r=5):
    b,g,rr=im[y-r:y+r+1,x-r:x+r+1].reshape(-1,3).mean(0); return '#%02x%02x%02x'%(int(rr),int(g),int(b))
pts={1:{'sand':(450,560),'sand2':(330,330),'path':(110,640),'pathlow':(560,790),'wall':(330,725),'cliff':(330,1010),'cliff2':(520,960),'fog':(360,1250),'boulder':(245,800),'top':(380,40)},
     1300:{'sand':(300,560),'fog':(600,1100),'cliff':(330,1000),'rocktop':(600,280),'rockside':(585,420)},
     1790:{'sky':(100,100),'fog':(360,1250),'sand':(450,880),'sandlit':(430,650),'cliff':(450,1000),'path':(330,870)}}
for f,P in pts.items():
    a=cv2.imread('ref/all/%04d.jpg'%f); b=cv2.imread('out/f/%04d.jpg'%f)
    if b is None: continue
    print(f,' '.join('%s %s/%s'%(n,col(a,*p),col(b,*p)) for n,p in P.items()))
