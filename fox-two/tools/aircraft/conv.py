import sys,re,json,os,zlib,struct,numpy as np, mapbox_earcut as ec, trimesh
from PIL import Image
from ac import parse
Image.MAX_IMAGE_PIXELS=None
H='/home/claude/'
def tri(poly): # polygon verts (n,3) -> index triples
    n=len(poly)
    if n==3: return [(0,1,2)]
    if n==4:
        a=np.cross(poly[1]-poly[0],poly[2]-poly[0]);b=np.cross(poly[2]-poly[0],poly[3]-poly[0])
        if a@b>0: return [(0,1,2),(0,2,3)]
        return [(0,1,3),(1,2,3)]
    N=np.zeros(3)
    for i in range(n): N+=np.cross(poly[i],poly[(i+1)%n])
    k=np.argmax(abs(N)); ax=[(1,2),(2,0),(0,1)][k]; p2=poly[:,ax]
    if N[k]<0: p2=p2[:,::-1]
    t=ec.triangulate_float64(p2.astype(float),np.array([n],np.uint32)).reshape(-1,3)
    out=[]
    for a,b,c in t:
        if np.cross(poly[b]-poly[a],poly[c]-poly[a])@N<0: a,c=c,a
        out.append((a,b,c))
    return out
def cap(o,off): # close an open bay: triangulate the longest boundary loop of the object
    from collections import Counter
    v=np.round(o.v,4); _,first,inv=np.unique(v,axis=0,return_index=True,return_inverse=True); inv=inv.reshape(-1); E=Counter()
    for f,mi,refs in o.surfs:
        if f&15: continue
        r=[inv[q[0]] for q in refs]
        for i in range(len(r)): E[tuple(sorted((r[i],r[(i+1)%len(r)])))]+=1
    nb={}
    for (p,q),c in E.items():
        if c==1 and p!=q: nb.setdefault(p,[]).append(q); nb.setdefault(q,[]).append(p)
    seen=set();best=None;bl=0
    for s0 in nb:
        if s0 in seen: continue
        loop=[s0];seen.add(s0);cur=s0
        while True:
            n=[x for x in nb[cur] if x not in seen]
            if not n: break
            cur=n[0];seen.add(cur);loop.append(cur)
        P=o.v[first[loop]]; L=np.linalg.norm(P-np.roll(P,1,0),axis=1).sum()
        if L>bl: bl=L;best=P
    return best
def load(cfg):
    mats,objs=parse(H+cfg['file']); T=[]  # list of (part,mat,P(3,3),UV(3,2),smoothflag,crease)
    off=np.array(cfg.get('off',(0,0,0)),float); sc=cfg.get('scale',1)
    seen={}
    for o in objs:
        if not len(o.v) or not o.surfs: continue
        nm=o.name; key=nm; seen[nm]=seen.get(nm,0)+1
        if cfg.get('only') and not re.search(cfg['only'],nm): continue
        if re.search(cfg['skip'],nm): continue
        tex=(o.tex or '').split('/')[-1]
        part='body'
        for p,rx in cfg['parts'].items():
            if re.search(rx,nm): part=p;break
        m=tex or 'paint'
        for a,b in cfg.get('mat',{}).items():
            if re.search(a,nm): m=b;break
        v=o.v
        if any(re.search(r,nm) for r in cfg.get('cap',[])):
            P=cap(o,off)+off; print('  cap',nm,len(P),P.min(0).round(2),P.max(0).round(2)); c=P.mean(0); n=np.zeros(3)
            for i in range(len(P)): n+=np.cross(P[i]-c,P[(i+1)%len(P)]-c)
            Q=P if n[1]<0 else P[::-1]
            for a_,b_,c_ in tri(Q): T.append(('body','paint',Q[[a_,b_,c_]],np.full((3,2),-9.),True,30,nm))
            continue
        for rx,(pv,ax,deg) in cfg.get('pose',{}).items():
            if re.search(rx,nm):
                a=np.radians(deg);k=np.array(ax,float);k/=np.linalg.norm(k);q=v-np.array(pv);v=q*np.cos(a)+np.cross(k,q)*np.sin(a)+np.outer(q@k,k)*(1-np.cos(a))+np.array(pv)
        if 'fix' in cfg: v=cfg['fix'](nm,v)
        v=(v+off)*sc
        for f,mi,refs in o.surfs:
            if f&15 or len(refs)<3: continue
            P=v[[r[0] for r in refs]]; uv=np.array([[r[1]*o.texrep[0]+o.texoff[0],r[2]*o.texrep[1]+o.texoff[1]] for r in refs])
            mm=m
            if False: pass
            for a,b,c in tri(P):
                T.append((part,mm,P[[a,b,c]],uv[[a,b,c]],bool(f&16),o.crease or 45,nm))
    for z in cfg.get('noz',[]): T+=__import__('nozzle').nozzle(z[0],z[1],z[2],z[3],N=z[4],serr=z[5] if len(z)>5 else 0,collar=z[6] if len(z)>6 else .3,part='noz'+('L' if z[0][0]<0 else 'R'))
    return T
def split(P,U,meta,L):
    # split long edges consistently until all are under L
    for _ in range(6):
        e=np.linalg.norm(P-np.roll(P,-1,1),axis=2); k=e.argmax(1); mx=e.max(1); bad=mx>L
        if not bad.any(): break
        # split by longest-edge bisection only when edge is longer than L: edges shared by neighbours are both >L so both get split (eventually)
        oP,oU,oM=[P[~bad]],[U[~bad]],[meta[~bad]]
        i=np.where(bad)[0]; kk=k[i]; a=P[i,kk];b=P[i,(kk+1)%3];c=P[i,(kk+2)%3]; ua=U[i,kk];ub=U[i,(kk+1)%3];uc=U[i,(kk+2)%3]; m=(a+b)/2;um=(ua+ub)/2
        oP+= [np.stack([a,m,c],1),np.stack([m,b,c],1)]; oU+=[np.stack([ua,um,uc],1),np.stack([um,ub,uc],1)]; oM+=[meta[i],meta[i]]
        P=np.concatenate(oP);U=np.concatenate(oU);meta=np.concatenate(oM)
    return P,U,meta
def normals(P,crease,groups):
    fn=np.cross(P[:,1]-P[:,0],P[:,2]-P[:,0]); ar=np.linalg.norm(fn,axis=1,keepdims=True); un=fn/np.maximum(ar,1e-12)
    key=np.round(P.reshape(-1,3)*400).astype(np.int64); g=np.repeat(groups,3)[:,None]; key=np.concatenate([key,g],1)
    _,inv=np.unique(key,axis=0,return_inverse=True); inv=inv.reshape(-1); order=np.argsort(inv,kind='stable'); st=np.flatnonzero(np.r_[True,np.diff(inv[order])>0]); en=np.r_[st[1:],len(order)]
    N=np.zeros((len(P)*3,3)); cs=np.cos(np.radians(np.repeat(crease,3)))
    # angle weights
    A=np.zeros((len(P),3))
    for j in range(3):
        a=P[:,(j+1)%3]-P[:,j]; b=P[:,(j+2)%3]-P[:,j]; A[:,j]=np.arccos(np.clip((a*b).sum(1)/np.maximum(np.linalg.norm(a,axis=1)*np.linalg.norm(b,axis=1),1e-12),-1,1))
    A=A.reshape(-1); F=np.repeat(un,3,0)
    for s,e in zip(st,en):
        ix=order[s:e]; f=F[ix]; w=A[ix]; D=f@f.T; M=(D>cs[ix][:,None]); n=(M*w[None,:])@f; N[ix]=n
    N/=np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-9); bad=np.linalg.norm(N,axis=1)<.5; N[bad]=F[bad]
    return N.reshape(-1,3,3)
def ao(P,N,occ,rays=96,R=5.0):
    mesh=trimesh.Trimesh(occ.reshape(-1,3),np.arange(len(occ)*3).reshape(-1,3),process=False)
    from trimesh.ray.ray_pyembree import RayMeshIntersector
    rm=RayMeshIntersector(mesh)
    V=np.concatenate([P.reshape(-1,3),N.reshape(-1,3)],1); q=np.round(V*np.array([200,200,200,12,12,12])).astype(np.int64)
    _,first,inv=np.unique(q,axis=0,return_index=True,return_inverse=True); inv=inv.reshape(-1); p=V[first,:3];n=V[first,3:]
    rng=np.random.default_rng(1); acc=np.zeros(len(p))
    t=np.where(abs(n[:,[1]])<.9,[[0,1,0]],[[1,0,0]]); t=np.cross(n,t); t/=np.linalg.norm(t,axis=1,keepdims=True); b=np.cross(n,t)
    g=(np.sqrt(5)-1)/2
    for i in range(rays):
        r=np.sqrt((i+.5)/rays); ph=2*np.pi*((i*g+rng.random(len(p))*.999)%1); d=t*(r*np.cos(ph))[:,None]+b*(r*np.sin(ph))[:,None]+n*np.sqrt(1-r*r)
        o=p+n*.03+d*.02; loc,ir,_=rm.intersects_location(o,d,multiple_hits=False); dist=np.full(len(p),np.inf); dist[ir]=np.linalg.norm(loc-o[ir],axis=1); acc+=np.where(dist<R,1-np.exp(-1.2/np.maximum(dist,.02)*0)*np.clip(dist/R,0,1)**.8,0)
    return (1-acc/rays)[inv].reshape(-1,3)
def hinge(P,kind): # leading edge line of a control surface
    v=P.reshape(-1,3); 
    ax=0 if kind=='x' else 1; lo,hi=v[:,ax].min(),v[:,ax].max(); d=hi-lo
    a=v[v[:,ax]<lo+.2*d]; b=v[v[:,ax]>hi-.2*d]; a=a[a[:,2]<a[:,2].min()+.04].mean(0); b=b[b[:,2]<b[:,2].min()+.04].mean(0)
    return a,(b-a)/np.linalg.norm(b-a)
MATS=['paint','metal','burnt','dark','frame','glow','glass']
def build(name,cfg,out):
    from atlas import LAY,atlas
    T=load(cfg); lay=LAY[name][1]; parts=['body']+[p for p in dict.fromkeys(t[0] for t in T) if p!='body']; uvs={k:[] for k in lay}; tx=set()
    for t in T:
        u=t[3]; 
        if t[1] in lay: u-=np.floor(u.mean(0)); uvs[t[1]].append(np.clip(u,0,1))
        elif t[1] not in MATS: tx.add(t[1])
    if tx: print('  unmapped',tx)
    R=atlas(name,out,uvs); P=np.array([t[2] for t in T]);U=np.zeros((len(T),3,2)); mt=[]
    for i,t in enumerate(T):
        if t[1] in lay:
            x,y,w,h,ex,ey=R[t[1]]; u=np.clip(t[3],0,1); U[i,:,0]=x+np.clip(u[:,0]*w,ex,w-ex); U[i,:,1]=y+np.clip((1-u[:,1])*h,ey,h-ey); mt.append(0)
        else: U[i]=1; mt.append(MATS.index(t[1]) if t[1] in MATS else 0)
    meta=np.array([[parts.index(t[0]),m,t[4],t[5]] for t,m in zip(T,mt)],float)
    ar=np.linalg.norm(np.cross(P[:,1]-P[:,0],P[:,2]-P[:,0]),axis=1); k=ar>1e-7; P,U,meta=P[k],U[k],meta[k]
    P,U,meta=split(P,U,meta,cfg.get('L',.45)); print(name,'tris',len(P),'bbox',P.reshape(-1,3).min(0).round(2),P.reshape(-1,3).max(0).round(2))
    g=meta[:,1]==6; cr=np.where(meta[:,2]>0,np.clip(meta[:,3],20,50),1.0); grp=meta[:,0]*2+g
    N=normals(P,cr,grp); A=np.ones((len(P),3)); A[~g]=ao(P[~g],N[~g],P[~g])
    info={'name':name,'parts':[],'groups':[],'noz':[[*z[0],z[1],z[3]] for z in cfg.get('noz',[])],'exits':[[z[0][0],z[0][1],z[0][2]+z[3],z[2],z[2]] for z in cfg.get('noz',[])] or [list(z) for z in cfg['exits']],'pilot':cfg['pilot'],'box':[P.reshape(-1,3).min(0).round(3).tolist(),P.reshape(-1,3).max(0).round(3).tolist()]}
    for pi,pn in enumerate(parts):
        s=meta[:,0]==pi; pv=np.zeros(3);ax=np.array([1.,0,0]); h=cfg.get('hinge',{}).get(pn)
        if h in('x','y'): pv,ax=hinge(P[s],h)
        elif h: pv=(np.array(h[0])+0.0); ax=np.array(h[1],float);ax/=np.linalg.norm(ax)
        info['parts'].append({'name':pn,'pivot':pv.round(4).tolist(),'axis':ax.round(5).tolist()})
    V=[];I=[];nv=ni=0
    for mi in range(7):
        t=meta[:,1]==mi
        if not t.any(): continue
        p=P[t].reshape(-1,3);u=U[t].reshape(-1,2);n=N[t].reshape(-1,3);a=A[t].reshape(-1);pp=np.repeat(meta[t,0],3)
        q=np.zeros((len(p),10),np.int64); q[:,:3]=np.round(p/16*32767); q[:,3:5]=np.round(np.clip(u,0,1)*65535); q[:,5:8]=np.round(n*127); q[:,8]=np.round(np.clip(a,0,1)*255); q[:,9]=pp
        uq,first,inv=np.unique(q,axis=0,return_index=True,return_inverse=True); inv=inv.reshape(-1); od=np.argsort(first); rk=np.empty(len(od),int); rk[od]=np.arange(len(od)); inv=rk[inv]; uq=uq[od]
        info['groups'].append([MATS[mi],nv,len(uq),ni,len(inv)]); V.append(uq);I.append(inv+nv);nv+=len(uq);ni+=len(inv)
    V=np.concatenate(V);I=np.concatenate(I); info['nv']=nv;info['ni']=ni
    planes=[]
    for c in range(5): d=np.diff(V[:,c],prepend=0)&0xffff; planes+= [(d&255).astype(np.uint8),(d>>8).astype(np.uint8)]
    for c in range(5,10): planes.append((np.diff(V[:,c],prepend=0)&255).astype(np.uint8))
    hw=np.maximum.accumulate(np.r_[0,I[:-1]+1]); code=(hw-I).astype(np.int64); assert (code>=0).all(); planes+=[(code>>s&255).astype(np.uint8) for s in(0,8,16)]
    hd=json.dumps(info).encode(); hd+=b' '*(-len(hd)%4); c=zlib.compressobj(9); blob=c.compress(struct.pack('<I',len(hd))+hd+b''.join(x.tobytes() for x in planes))+c.flush(); os.makedirs(out,exist_ok=True); open(f'{out}/{name}.bin','wb').write(blob); print(' verts',nv,'tris',ni//3,'KB',len(blob)//1024,[g[0] for g in info['groups']],parts)
