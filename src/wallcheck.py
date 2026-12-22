import lessons_all, content, json, sys
def doors(s):
    out=[]
    if not s: return out
    for d in s.split(','):
        side,r=d.split(':'); a,b=map(float,r.split('-')); out.append((side,min(a,b),max(a,b)))
    return out
def segs_of(S):
    W=[]
    for r in S.get('rooms',[]):
        x,y,w,h=r[:4]; ds=doors(r[4] if len(r)>4 else '')
        sides={'t':((x,y),(x+w,y),'x'),'b':((x,y+h),(x+w,y+h),'x'),'l':((x,y),(x,y+h),'y'),'r':((x+w,y),(x+w,y+h),'y')}
        for k,(p0,p1,ax) in sides.items():
            lo,hi=(p0[0],p1[0]) if ax=='x' else (p0[1],p1[1])
            cuts=sorted([(a,b) for (sd,a,b) in ds if sd==k]); cur=lo
            for a,b in cuts+[(hi,hi)]:
                if a>cur:
                    W.append(((cur,p0[1]),(a,p0[1])) if ax=='x' else ((p0[0],cur),(p0[0],a)))
                cur=max(cur,b)
    for w in S.get('walls',[]):
        if len(w)>4 and w[4] and w[4]<=2: continue
        W.append(((w[0],w[1]),(w[2],w[3])))
    return W
def inter(p1,p2,q1,q2):
    def o(a,b,c): return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
    d1,d2,d3,d4=o(q1,q2,p1),o(q1,q2,p2),o(p1,p2,q1),o(p1,p2,q2)
    return (d1*d2<0) and (d3*d4<0)
def dist(p,a,b):
    ax,ay=a;bx,by=b;px,py=p; dx,dy=bx-ax,by-ay; L=dx*dx+dy*dy
    t=0 if L==0 else max(0,min(1,((px-ax)*dx+(py-ay)*dy)/L)); return ((ax+t*dx-px)**2+(ay+t*dy-py)**2)**.5
def check(S):
    W=segs_of(S); bad=[]
    for ai,a in enumerate(S.get('actors',[])):
        if a.get('drone') or a.get('heli') or a.get('lv'): continue
        P=a.get('p') or []
        for i in range(len(P)-1):
            p,q=P[i][1:3],P[i+1][1:3]
            for w in W:
                if inter(p,q,w[0],w[1]): bad.append((ai,a.get('n'),'cross',P[i][0],P[i+1][0])); break
        for k in P:
            for w in W:
                if dist(k[1:3],w[0],w[1])<5: bad.append((ai,a.get('n'),'inwall',k[0])); break
    return bad
if len(sys.argv)>1:
    L=json.load(open(sys.argv[1]))['L']
else:
    out,cases,refs=lessons_all.load()
    L=list(content.LESSONS)+[l for n,(ls,t) in sorted(out.items()) for l in ls]+cases
seen=set(); total=0
for l in L:
    if l['id'] in seen: continue
    seen.add(l['id'])
    for i,s in enumerate(l['scenes']):
        for tag,S in (('2d',s.get('s') if s['d']=='plan' else None),('s3',s.get('s3') or (getattr(content,'S3',{}) or {}).get((l['id'],i)))):
            if not S: continue
            b=check(S)
            if b: total+=1; print(l['id'],i,tag,b[:6])
print('scenes with issues',total)
