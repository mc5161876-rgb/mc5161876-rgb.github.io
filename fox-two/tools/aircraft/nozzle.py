import numpy as np
# Petal nozzle built in place: outer plates, seals behind the gaps, inner liner, flame holder and duct. Axis along +z from c (hinge line).
def ring(c,rs,zs,n,mat,part,flip=False,cre=40,a0=0,a1=2*np.pi,wob=0,k=0):
    T=[];A=np.linspace(a0,a1,n+1)
    P=[np.stack([c[0]+(r+wob*np.cos(A*k))*np.cos(A),c[1]+(r+wob*np.cos(A*k))*np.sin(A),np.full(n+1,c[2]+z)],1) for r,z in zip(rs,zs)]
    for i in range(len(rs)-1):
        for j in range(n):
            q=[P[i][j],P[i][j+1],P[i+1][j+1],P[i+1][j]]; q=q[::-1] if flip else q
            for t in((0,1,2),(0,2,3)): T.append((part,mat,np.array([q[x] for x in t]),np.zeros((3,2)),True,cre,'noz'))
    return T
def nozzle(c,R0,R1,L,N=15,part='noz',serr=0.0,depth=1.7,throat=.66,collar=.3):
    c=np.array(c,float);T=[];th=.016
    prof=lambda t:R0+(R1-R0)*(t**1.25)   # gently convex closing profile
    for i in range(N):
        a=2*np.pi*i/N; w=2*np.pi/N*.43; ts=np.linspace(0,1,6); us=np.linspace(-1,1,7)
        def pt(u,t,o):
            f=1-.10*t; r=prof(t)+o+.010*(abs(u)>.72)+.012*(1-u*u); ang=a+u*w*f; z=L*(t if t<1 else 1+serr*(1-abs(u))); return c+np.array([r*np.cos(ang),r*np.sin(ang),z])
        O=[[pt(u,t,0) for u in us] for t in ts]; I=[[pt(u,t,-th*2.2) for u in us] for t in ts]
        def quad(p,q,r,s,cre=28):
            for t in((p,q,r),(p,r,s)): T.append((part,'metal',np.array(t),np.zeros((3,2)),True,cre,'noz'))
        for y in range(5):
            for x in range(6): quad(O[y][x],O[y][x+1],O[y+1][x+1],O[y+1][x])
            for x,s in((0,1),(6,-1)):
                q=[O[y][x],O[y+1][x],I[y+1][x],I[y][x]]; quad(*(q if s>0 else q[::-1]))
        for x in range(6): quad(O[5][x],O[5][x+1],I[5][x+1],I[5][x])
    zs=np.linspace(0,1,5); T+=ring(c,[prof(t)-.030 for t in zs],[L*t*.985 for t in zs],N*4,'burnt',part)          # seals seen through the gaps
    rl=[prof(1)-.034,R1*(throat+.12),R1*throat,R1*(throat+.1),R0*.80,R0*.80]; zl=[L*.985,L*.45,L*.12,-.16,-.55,-depth]
    T+=ring(c,rl,zl,N*4,'burnt','body' if part=='body' else part,flip=True,cre=60,wob=.012,k=N*1.0)
    T+=ring(c,[R0*.81,R0*.62,R0*.60,R0*.34,R0*.32,.001],[-depth]*2+[-depth+.10]*2+[-depth]*2,36,'glow',part,flip=True,cre=20)
    for i in range(12):                                                                                              # flame-holder spokes
        a=2*np.pi*i/12; d=np.array([np.cos(a),np.sin(a),0]);s=np.array([-np.sin(a),np.cos(a),0])*.018;z=np.array([0,0,-depth+.12])
        q=[c+d*R0*.12-s+z,c+d*R0*.12+s+z,c+d*R0*.86+s+z,c+d*R0*.86-s+z]
        for t in((0,1,2),(0,2,3)): T.append((part,'glow',np.array([q[x] for x in t])[::-1],np.zeros((3,2)),False,1,'noz'))
    if collar: T+=ring(c,[R0+.022,R0+.03,R0+.008],[-collar,-.03,.03],N*4,'metal','body',cre=30)
    return T
