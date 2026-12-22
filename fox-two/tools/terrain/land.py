# Build the game's land files: heights (4096 grid, 16 m) and de-lit satellite albedo.
import numpy as np,rasterio,zlib,struct,json
from PIL import Image
from rasterio.windows import from_bounds
from rasterio.enums import Resampling
from scipy.ndimage import gaussian_filter as G, distance_transform_edt as E, label
E0,N1,S,n,VX=430000,7757536,65536,4096,1.32
def band(b):
    with rasterio.open(b+'.tif') as f: return f.read(1,window=from_bounds(E0,N1-S,E0+S,N1,f.transform),out_shape=(n,n),resampling=Resampling.lanczos if b!='SCL' else Resampling.nearest).astype(np.float32)/(1 if b=='SCL' else 1e4)
r,g,b,ni,sw=[band(x) for x in('B04','B03','B02','B08','B11')]
H=np.load('dem.npy'); H[H<-50]=0
ndwi=(g-ni)/(g+ni+1e-4); w=(ndwi>.05)&(ni<.06)&(H<12); L,k=label(w); sz=np.bincount(L.ravel()); sz[0]=0; sea=np.isin(L,np.flatnonzero(sz>4000)); print('sea',sea.mean())
d=E(sea)*16-E(~sea)*16; d=G(d,1.0)                                       # signed distance to the shore in metres, positive at sea
land=np.maximum(H*VX,1.2+np.clip(-d,0,60)*.05); land=G(land,.55)
Z=np.where(d>0,-np.minimum(d*.16,90)-.4,np.maximum(land,.35+np.clip(-d*.06,0,3)))
Q=np.round(Z*4).astype(np.int32); print('height',Q.min()/4,Q.max()/4)
P=np.zeros_like(Q); P[1:,1:]=Q[1:,:-1]+Q[:-1,1:]-Q[:-1,:-1]; P[0,1:]=Q[0,:-1]; P[1:,0]=Q[:-1,0]; e=Q-P; z=((e<<1)^(e>>31)).astype(np.uint16)
open('/home/claude/out/land.bin','wb').write(zlib.compress((z&255).astype(np.uint8).tobytes()+(z>>8).astype(np.uint8).tobytes(),9))
# de-light: divide by the modelled sun and sky on the real slopes at the moment of capture
gy,gx=np.gradient(G(H,.6),16.); nn=1/np.sqrt(1+gx*gx+gy*gy); az,el=np.radians(183),np.radians(43.6); s=np.array([np.sin(az)*np.cos(el),np.sin(el),-np.cos(az)*np.cos(el)]); c=(-gx*s[0]+s[1]-gy*s[2])*nn
C=np.stack([r,g,b],2); ill=lambda c,k:(np.clip(c,0,1)*(1-k)+k*(.5+.5*nn))
ndsi=(g-sw)/(g+sw+1e-4); snow=np.clip((ndsi-.22)/.36,0,1)*np.clip((g-.045)/.13,0,1); snow=G(snow,.6)
for i,k in enumerate((.10,.14,.20)): C[...,i]*=np.clip(ill(s[1],k)/np.maximum(ill(c,k),.27),.5,1.9)
lum=C@np.array([.3,.59,.11]); 
sn=np.clip(np.nan_to_num(lum)/G(np.where(snow>.5,lum,0),14)*G((snow>.5).astype(np.float32),14)*.80,.52,.95) ; sn=np.where(G((snow>.5).astype(np.float32),14)>.02,sn,.8); snc=np.stack([sn*.985,sn*.995,sn*1.02],2)
ground=np.clip(C,.004,1); gl=ground@np.array([.3,.59,.11]); ground=gl[...,None]+(ground-gl[...,None])*.92; ground=np.clip(ground*np.array([1.50,1.46,1.30])*1.10,.008,.6)
A=ground*(1-snow[...,None])+snc*snow[...,None]
A[sea]=np.array([.02,.05,.06]); m=G((~sea).astype(np.float32),2); 
o=np.where(A<=.0031308,A*12.92,1.055*np.clip(A,1e-6,1)**(1/2.4)-.055); im=Image.fromarray((np.clip(o,0,1)*255+.5).astype(np.uint8)); im.save('/home/claude/out/albedo.png')
import os
for q in(86,): im.save(f'/home/claude/out/land.webp',quality=q,method=6); print(q,os.path.getsize('/home/claude/out/land.webp')/1e6)
print('bin',os.path.getsize('/home/claude/out/land.bin')/1e6); np.save('Z.npy',Z.astype(np.float32))
