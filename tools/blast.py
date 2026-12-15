import sys
litlen=[11,124,8,7,28,7,188,13,76,4,10,8,12,10,12,10,8,23,8,9,7,6,7,8,7,6,55,8,23,24,12,11,7,9,11,12,6,7,22,5,7,24,6,11,9,6,7,22,7,11,38,7,9,8,25,11,8,11,9,12,8,12,5,38,5,38,5,11,7,5,6,21,6,10,53,8,7,24,10,27,44,253,253,253,252,252,252,13,12,45,12,45,12,61,12,45,44,173]
lenlen=[2,35,36,53,38,23]; distlen=[2,20,53,230,247,151,248]
base=[3,2,4,5,6,7,8,9,10,12,16,24,40,72,136,264]; extra=[0,0,0,0,0,0,0,0,1,2,3,4,5,6,7,8]
def build(rep):
    L=[]
    for b in rep: L+= [b&15]*((b>>4)+1)
    cnt=[0]*14
    for l in L: cnt[l]+=1
    offs=[0]*14
    for i in range(1,13): offs[i+1]=offs[i]+cnt[i]
    sym=[0]*len(L)
    for s,l in enumerate(L):
        if l: sym[offs[l]]=s; offs[l]+=1
    return cnt,sym,len(L)
class S:
    def __init__(s,d,p): s.d=d;s.p=p;s.bb=0;s.bc=0
    def bits(s,n):
        while s.bc<n: s.bb|=s.d[s.p]<<s.bc; s.p+=1; s.bc+=8
        v=s.bb&((1<<n)-1); s.bb>>=n; s.bc-=n; return v
    def decode(s,h):
        cnt,sym,_=h; code=first=index=0
        for l in range(1,14):
            code|=s.bits(1)^1
            c=cnt[l]
            if code-c<first: return sym[index+(code-first)]
            index+=c; first+=c; first<<=1; code<<=1
        raise ValueError("bad code")
LIT,LEN,DIST=build(litlen),build(lenlen),build(distlen)
assert LIT[2]==256 and LEN[2]==16 and DIST[2]==64, (LIT[2],LEN[2],DIST[2])
def blast(d,p=0):
    s=S(d,p); lit=s.bits(8); dic=s.bits(8); out=bytearray()
    assert lit in (0,1) and dic in (4,5,6),(lit,dic)
    while True:
        if s.bits(1):
            sy=s.decode(LEN); ln=base[sy]+s.bits(extra[sy])
            if ln==519: break
            sy=2 if ln==2 else dic
            dist=(s.decode(DIST)<<sy)+s.bits(sy)+1
            for _ in range(ln): out.append(out[-dist])
        else:
            out.append(s.decode(LIT) if lit else s.bits(8))
    return bytes(out), s.p
if __name__=="__main__":
    d=open(sys.argv[1],'rb').read(); o,e=blast(d,int(sys.argv[2],0))
    open(sys.argv[3],'wb').write(o); print(len(o),"bytes, ended at",e,"of",len(d))
