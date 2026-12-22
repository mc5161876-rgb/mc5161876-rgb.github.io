import shlex,math,numpy as np,re
class O: pass
def parse(path):
    L=open(path,errors='replace').read().split('\n'); i=[0]; mats=[]; objs=[]
    def rd():
        s=L[i[0]]; i[0]+=1; return s
    def obj(M,parent):
        o=O(); o.name='';o.tex=None;o.verts=[];o.surfs=[];o.parent=parent;o.texrep=(1,1);o.texoff=(0,0);o.crease=None; loc=np.zeros(3);rot=np.eye(3)
        while i[0]<len(L):
            s=rd().strip()
            if not s: continue
            k=s.split(None,1); a=k[1] if len(k)>1 else ''; k=k[0]
            if k=='name': o.name=a.strip('"')
            elif k=='data': 
                n=int(a); c=0
                while c<n: c+=len(rd())+1
            elif k=='texture': o.tex=a.strip().strip('"')
            elif k=='texrep': o.texrep=tuple(map(float,a.split()))
            elif k=='texoff': o.texoff=tuple(map(float,a.split()))
            elif k=='rot': rot=np.array(list(map(float,a.split()))).reshape(3,3)
            elif k=='loc': loc=np.array(list(map(float,a.split())))
            elif k=='crease': o.crease=float(a)
            elif k=='numvert':
                for _ in range(int(a)): o.verts.append(list(map(float,rd().split()[:3])))
            elif k=='numsurf':
                for _ in range(int(a)):
                    f=0;m=0;refs=[]
                    while True:
                        t=rd().split()
                        if not t: continue
                        if t[0]=='SURF': f=int(t[1],16)
                        elif t[0]=='mat': m=int(t[1])
                        elif t[0]=='refs':
                            for _ in range(int(t[1])):
                                q=rd().split(); refs.append((int(q[0]),float(q[1]),float(q[2])))
                            break
                    o.surfs.append((f,m,refs))
            elif k=='kids':
                R=M[0]@rot.T; T=M[1]+M[0]@loc
                v=np.array(o.verts) if o.verts else np.zeros((0,3)); w=v@R.T+T
                o.v=np.stack([-w[:,2],w[:,1],w[:,0]],1) if len(w) else w
                o.path=(parent.path+'/' if parent else '')+o.name; objs.append(o)
                for _ in range(int(a)):
                    s=rd()
                    while not s.startswith('OBJECT'): s=rd()
                    obj((R,T),o)
                return
    while i[0]<len(L):
        s=rd()
        if s.startswith('MATERIAL'):
            m=re.match(r'MATERIAL "([^"]*)" rgb (\S+) (\S+) (\S+).*spec (\S+) (\S+) (\S+)\s+shi (\S+)\s+trans (\S+)',s); mats.append((m[1],tuple(map(float,m.groups()[1:4])),float(m[8]),float(m[9])) if m else ('?',(1,1,1),0,0))
        elif s.startswith('OBJECT'): obj((np.eye(3),np.zeros(3)),None)
    return mats,objs
