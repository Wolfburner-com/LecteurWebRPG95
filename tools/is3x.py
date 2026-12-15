import struct,sys,os
sys.path.insert(0,os.path.dirname(__file__))
from blast import blast
f,outd=sys.argv[1],sys.argv[2]
d=open(f,'rb').read()
off=struct.unpack_from('<I',d,0x29)[0]; nd=struct.unpack_from('<H',d,0x31)[0]
p=off; dirs=[]
for i in range(nd):
    fc,es,nl=struct.unpack_from('<HHH',d,p); dirs.append((fc,d[p+6:p+6+nl].decode())); p+=es
for fc,dn in dirs:
    for j in range(fc):
        osz,csz,o,dt,at,el=struct.unpack_from('<IIIIIH',d,p+3); nl=d[p+29]; name=d[p+30:p+30+nl].decode('latin1')
        data,_=blast(d,o)
        assert len(data)==osz,(name,len(data),osz)
        od=os.path.join(outd,dn); os.makedirs(od,exist_ok=True)
        open(os.path.join(od,name),'wb').write(data); print(dn,name,osz)
        p+=el
