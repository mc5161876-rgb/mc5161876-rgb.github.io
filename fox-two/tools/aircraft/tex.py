import os,glob
from PIL import Image
Image.MAX_IMAGE_PIXELS=None
H='/home/claude/';out=H+'out/tex/';os.makedirs(out,exist_ok=True)
F=H+'racerretrocoder/flightgear-f-22a-raptor/Models/'
S={}
for p in ['','Liveries/','Liveries/maps/']:
    for f in glob.glob(F+p+'*'): S[os.path.basename(f)]=f
def sv(src,name=None,mx=2048):
    im=Image.open(src); im=im.convert('RGBA') if 'A' in im.mode else im.convert('RGB')
    if im.mode=='RGBA': # keep colour under transparent texels
        im=im.convert('RGB') 
    if max(im.size)>mx: k=mx/max(im.size); im=im.resize((round(im.width*k),round(im.height*k)),Image.LANCZOS)
    n=(name or os.path.basename(src)).rsplit('.',1)[0]; im.save(out+n+'.webp',quality=88); print(n,im.size,os.path.getsize(out+n+'.webp')//1024)
for m in ['nozzle.png','Map__9_Mix.png','flaps.png','leftwingbottom.dds','Map__20_Mix.png','vectorin.dds','leftelev-default.dds','underelev.png','wingdefault.dds','rightelev-deafult.dds','INNER-TAIL.png','Map__2_Mix.png','defaultwingright.dds','attemptnose.dds','defaultnose.dds','abovecpt.dds','nozzle2.png','SIDER.png','SIDEL.dds','undercpt.dds','bottom.dds','newbody.png']: 
    if m in S: sv(S[m])
    else: print('missing',m)
sv(H+'nikolaivchr/f16/Models/f16.png');sv(H+'nikolaivchr/f16/Models/nozzle-ring.png')
D=H+'zaretto/f-14b/Models/'; sv(D+'f-14b-all-atlas-0.jpg'); sv(D+'fx.png')
for k in ['side1','side2','topbottom1','topbottom2']: sv(D+f'Liveries/{k}.nasa.png')
D=H+'l0k1/a-10/Models/'; sv(D+'A-10-000B.png'); sv(D+'A-10-000.png'); sv(H+'shfsn/su-57/Models/Default.png')
