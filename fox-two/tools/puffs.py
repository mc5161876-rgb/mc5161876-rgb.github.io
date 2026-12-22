# Smoke puff sheet: 8 lumpy volumes, each lit from six sides by marching light through the volume.
import numpy as np
from scipy import ndimage as nd
from PIL import Image
from multiprocessing import Pool
S=136
def fbm(n,r,base,octs,g=.5):
    o=np.zeros((n,n,n),np.float32);a=1.
    for k in range(octs):
        f=base*2**k
        if f>n//2: break
        c=r.normal(size=(f+3,)*3).astype(np.float32); z=nd.zoom(c,(n+3*n//f)/ (f+3),order=3) if False else nd.zoom(c,n/f,order=2)[:n,:n,:n]
        o+=z*a; a*=g
    return o/o.std()
def puff(i):
    r=np.random.default_rng(40+i); n=S; g=np.linspace(-1,1,n,dtype=np.float32); z,y,x=np.meshgrid(g,g,g,indexing='ij')
    w=[fbm(n,r,3,3)*.055 for _ in range(3)]; X,Y,Z=x+w[0],y+w[1],z+w[2]
    d=np.full((n,)*3,9.,np.float32)
    k=9+i%4*3
    for j in range(k): # lumps around a core
        v=r.normal(size=3); v/=np.linalg.norm(v); q=r.uniform(.12,.50)*(j>0); c=v*q; s=r.uniform(.17,.34)*(1.15 if j==0 else 1)*(1-.35*q); e=np.sqrt((X-c[0])**2+(Y-c[1])**2+(Z-c[2])**2)-s; h=np.clip(.5+.5*(d-e)/.07,0,1); d=d*(1-h)+e*h-.07*h*(1-h)
    f=fbm(n,r,8,4,.62); b=np.abs(fbm(n,r,6,4,.6)); d=d+f*.022-.050+b*.055
    den=np.clip(-d/.10,0,1)**1.1; den*=np.clip((1-np.sqrt(x*x+y*y))/.12,0,1)
    dl=2/n; kx=26.
    def lit(ax,rev):
        a=np.flip(den,ax) if rev else den; t=np.cumsum(a,ax)*dl*kx; t=np.flip(t,ax) if rev else t
        return np.exp(-t)*.62+np.exp(-t*.28)*.30+np.exp(-t*.07)*.13
    # rows run downward in the picture, so -y is up; the viewer looks along +z
    L=[lit(2,True),lit(2,False),lit(1,False),lit(1,True),lit(0,False),lit(0,True)] # right,left,top,bottom,front,back
    tv=np.exp(-(np.cumsum(den,0)-den*.5)*dl*kx); al=1-np.exp(-den*dl*kx); W=(tv*al); A=W.sum(0); out=[(W*l).sum(0)/np.maximum(A,1e-4) for l in L]
    core=np.clip(-d/.24,0,1); H=(W*core).sum(0)/np.maximum(A,1e-4); H=np.clip(H*2.2+(f[n//2]*.05),0,1)
    m=A>.02; idx=nd.distance_transform_edt(~m,return_distances=False,return_indices=True); out=[nd.gaussian_filter(o[tuple(idx)],.6) for o in out]; H=nd.gaussian_filter(H[tuple(idx)],.8)
    return out+[A,H]
if __name__=='__main__':
    with Pool(4) as p: P=p.map(puff,range(8))
    T=256; im=np.zeros((3*2*T,4*T,3),np.float32); 
    for i,o in enumerate(P):
        o=[np.asarray(Image.fromarray(np.clip(c,0,1).astype(np.float32)).resize((T,T),Image.BICUBIC)) for c in o]; x=(i%4)*T; y=(i//4)*T
        for s,(a,b,c) in enumerate([(0,1,2),(3,4,5),(6,7,6)]): im[s*2*T+y:s*2*T+y+T,x:x+T]=np.dstack([o[a],o[b],o[c]])
    im=(np.clip(im,0,1)**.75*255).astype(np.uint8); I=Image.fromarray(im); I.save('/home/claude/out/puffs.png'); I.save('/home/claude/mc5161876-rgb.github.io/fox-two/assets/puffs.webp',quality=90,method=6)
    # preview: lit from upper right and slightly behind
    q=(im/255.)**(1/.75); a=q[4*T:,:,0:1]; c=q[:2*T,:,0:1]*.35+q[:2*T,:,2:3]*.3+q[2*T:4*T,:,2:3]*.2+q[2*T:4*T,:,1:2]*.1; Image.fromarray((np.clip(c**.6*a+(1-a)*np.array([.35,.5,.7]),0,1)*255).astype(np.uint8)).save('/home/claude/out/puffs_prev.png')
