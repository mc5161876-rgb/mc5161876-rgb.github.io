# Fetch the elevation tiles covering the map square and resample them onto the game's grid.
import numpy as np, io, sys, urllib.request, os
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
from rasterio.warp import transform
from scipy.ndimage import map_coordinates
Z=12; E0,N1=float(sys.argv[1]),float(sys.argv[2]); S=65536.; n=int(sys.argv[3]); os.makedirs('t',exist_ok=True)
c=(np.arange(n)+.5)*S/n; X,Y=np.meshgrid(E0+c,N1-c)
g=np.linspace(0,S,65); gx,gy=np.meshgrid(E0+g,N1-g); lo,la=transform('EPSG:32634','EPSG:4326',gx.ravel(),gy.ravel()); lo=np.array(lo);la=np.radians(np.array(la))
tx=(lo+180)/360*2**Z*256; ty=(1-np.arcsinh(np.tan(la))/np.pi)/2*2**Z*256
x0,x1,y0,y1=int(tx.min()//256),int(tx.max()//256),int(ty.min()//256),int(ty.max()//256); print('tiles',x0,x1,y0,y1,(x1-x0+1)*(y1-y0+1),'lon',lo.min(),lo.max(),'lat',np.degrees(la.min()),np.degrees(la.max()))
def get(p):
    x,y=p; f=f't/{Z}_{x}_{y}.png'
    if not os.path.exists(f):
        for k in range(4):
            try: d=urllib.request.urlopen(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png',timeout=30).read(); open(f,'wb').write(d); break
            except Exception as e: err=e
        else: raise err
    a=np.asarray(Image.open(f).convert('RGB')).astype(np.float32); return x,y,a[...,0]*256+a[...,1]+a[...,2]/256-32768
M=np.zeros(((y1-y0+1)*256,(x1-x0+1)*256),np.float32)
with ThreadPoolExecutor(24) as ex:
    for x,y,a in ex.map(get,[(x,y) for x in range(x0,x1+1) for y in range(y0,y1+1)]): M[(y-y0)*256:(y-y0+1)*256,(x-x0)*256:(x-x0+1)*256]=a
f=(np.arange(n)+.5)/n*64; ff=np.meshgrid(f,f,indexing='ij'); px=map_coordinates(tx.reshape(65,65),ff,order=3); py=map_coordinates(ty.reshape(65,65),ff,order=3)
H=map_coordinates(M,[py-y0*256-.5,px-x0*256-.5],order=3,mode='nearest').astype(np.float32); np.save('dem.npy',H); print(H.min(),H.max(),H.shape)
