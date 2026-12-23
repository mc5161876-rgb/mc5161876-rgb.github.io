import numpy as np,glob,os
from PIL import Image
from scipy.ndimage import gaussian_filter as G
Image.MAX_IMAGE_PIXELS=None
H='/home/claude/'
def src():
    S={}
    F=H+'racerretrocoder/flightgear-f-22a-raptor/Models/'
    for p in ['','Liveries/','Liveries/maps/']:
        for f in glob.glob(F+p+'*'): S.setdefault(os.path.basename(f),f)
    S.update({'f16.png':H+'nikolaivchr/f16/Models/f16.png','A-10-000.png':H+'l0k1/a-10/Models/A-10-000.png','A-10-000B.png':H+'l0k1/a-10/Models/A-10-000B.png','Default.png':H+'shfsn/su-57/Models/Default.png','f-14b-all-atlas-0.jpg':H+'zaretto/f-14b/Models/f-14b-all-atlas-0.jpg'})
    for k in ['side1','side2','topbottom1','topbottom2']: S[k+'.nasa.png']=H+f'zaretto/f-14b/Models/Liveries/{k}.jollyrogers.png'
    return S
S=src()
WIPE={'side1.nasa.png':(98,850,214,994),'side2.nasa.png':(790,850,918,994)}
def cover(name,size,uvs):
    from PIL import ImageDraw
    w,h=size;im=Image.new('L',size,0);d=ImageDraw.Draw(im)
    for t in uvs: d.polygon([(u*w,(1-v)*h) for u,v in t],fill=255,outline=255)
    return np.asarray(im)>0
def detail(name,size,uvs):
    im=Image.open(S[name]).convert('RGB'); 
    if im.size!=size: im=im.resize(size,Image.LANCZOS)
    a=np.asarray(im).astype(np.float32)/255
    if name in WIPE: # plain fin where the squadron badge was: the game paints the American flag there (js/jet.js)
        x0,y0,x1,y1=WIPE[name]; a=a.copy(); r=a[y0:y1,x0:x1]; from scipy.ndimage import binary_dilation as D,distance_transform_edt as E
        k=D(r.max(2)>.06,iterations=5); q=E(k,return_distances=False,return_indices=True); r[:]=np.where(k[...,None],G(r[q[0],q[1]],(9,9,0)),r)
    if name=='Default.png': # yellow primer and blue-grey paint: pick the grey axis on which both match
        s=a.max(2)-a.min(2); yel=(a[...,0]-a[...,2]>.18); Y=a[yel].mean(0); B=a[(~yel)&(a.mean(2)>.45)].mean(0); print('yellow',Y,'blue',B)
        w=np.array([.3,.59,.11]); D=Y-B; w=w-D*(w@D)/(D@D); w/=w.sum(); L=a@w
    else: L=a@np.array([.3,.59,.11])
    L=np.clip(L,.02,1); m=cover(name,size,uvs)
    from scipy.ndimage import distance_transform_edt as E
    ix=E(~m,return_distances=False,return_indices=True); L=L[ix[0],ix[1]]; a=a[ix[0],ix[1]]      # carry edge colours outward so seams never show
    M=m.astype(np.float32)+1e-3; g=lambda s:G(L*M,s)/np.maximum(G(M,s),1e-6)
    B=np.maximum(g(22),.05); f=np.maximum(g(150),.05)
    d=np.clip(.5*(L/B),0,1); raw=np.clip(.5*L/f,0,1); return np.stack([d,raw,L],2)
def pack(items,W,HH): # items: name->(w,h); lowest-position skyline packing
    sk=np.zeros(W,int);R={}
    for n,(w,h) in sorted(items.items(),key=lambda t:-t[1][1]*1000-t[1][0]):
        xs=sorted({0,*(np.flatnonzero(np.diff(sk))+1)}); c=[(sk[x:x+w].max(),x) for x in xs if x+w<=W]; y,x=min(c)
        assert y+h<=HH,(n,y,h,HH); R[n]=(int(x),int(y),w,h); sk[x:x+w]=y+h
    return R
LAY={
 'falcon':((2048,2048),{'f16.png':(2048,2048)}),
 'warthog':((2048,1024),{'A-10-000.png':(1024,1024),'A-10-000B.png':(1024,1024)}),
 'felon':((1024,1024),{'Default.png':(1024,1024)}),
 'tomcat':((3072,2048),{'side1.nasa.png':(1024,1024),'side2.nasa.png':(1024,1024),'topbottom1.nasa.png':(1024,1024),'topbottom2.nasa.png':(1024,1024),'f-14b-all-atlas-0.jpg':(1024,1024)}),
 'raptor':((3072,2048),{'newbody.png':(700,2048),'bottom.dds':(512,512),'SIDER.png':(420,840),'SIDEL.dds':(420,840),'abovecpt.dds':(420,420),'undercpt.dds':(420,420),'leftwingbottom.dds':(512,512),'wingdefault.dds':(512,512),'defaultwingright.dds':(512,512),'flaps.png':(260,996),'Map__20_Mix.png':(300,300),'Map__9_Mix.png':(300,300),'leftelev-default.dds':(400,400),'rightelev-deafult.dds':(400,400),'defaultnose.dds':(400,400),'attemptnose.dds':(400,400),'INNER-TAIL.png':(300,300),'Map__2_Mix.png':(300,300),'underelev.png':(500,290)}),
}
def atlas(j,out,uvs):
    (W,h),it=LAY[j]; R=pack(it,W,h); A=np.full((h,W,3),.5,np.float32); pass
    for n,(x,y,w,q) in R.items(): A[y:y+q,x:x+w]=detail(n,(w,q),uvs[n])
    im=Image.fromarray((A*255+.5).astype(np.uint8)); im.save(f'{out}/{j}.webp',quality=86,method=6); print(j,'atlas',im.size,os.path.getsize(f'{out}/{j}.webp')//1024,'KB'); im.save(f'/home/claude/out/{j}_atlas.png')
    return {n:(x/W,y/h,w/W,q/h,.75/W,.75/h) for n,(x,y,w,q) in R.items()}
