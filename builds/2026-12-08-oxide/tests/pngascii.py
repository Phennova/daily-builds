import zlib,struct,sys
def load(p):
    d=open(p,'rb').read(); pos=8; idat=b''; 
    while pos<len(d):
        l,=struct.unpack('>I',d[pos:pos+4]); t=d[pos+4:pos+8]; c=d[pos+8:pos+8+l]; pos+=12+l
        if t==b'IHDR': w,h,bd,ct=struct.unpack('>IIBB',c[:10])
        elif t==b'IDAT': idat+=c
    raw=zlib.decompress(idat); bpp={2:3,6:4}[ct]; stride=w*bpp; rows=[]; prev=bytearray(stride); i=0
    for y in range(h):
        f=raw[i]; line=bytearray(raw[i+1:i+1+stride]); i+=1+stride
        for x in range(stride):
            a=line[x-bpp] if x>=bpp else 0; b=prev[x]; c=prev[x-bpp] if x>=bpp else 0
            if f==1: line[x]=(line[x]+a)&255
            elif f==2: line[x]=(line[x]+b)&255
            elif f==3: line[x]=(line[x]+(a+b)//2)&255
            elif f==4:
                pa=abs(b-c); pb=abs(a-c); pc=abs(a+b-2*c)
                pr=a if pa<=pb and pa<=pc else (b if pb<=pc else c)
                line[x]=(line[x]+pr)&255
        rows.append(line); prev=line
    return w,h,bpp,rows
w,h,bpp,rows=load(sys.argv[1]); cw=int(sys.argv[2]) if len(sys.argv)>2 else 10; ch=cw*2
y0=int(sys.argv[3]) if len(sys.argv)>3 else 0; y1=int(sys.argv[4]) if len(sys.argv)>4 else h
print(w,h)
for y in range(y0,min(h,y1),ch):
    s=''
    for x in range(0,w,cw):
        r=g=b=0;n=0
        for yy in range(y,min(y+ch,h),3):
            for xx in range(x,min(x+cw,w),2):
                p=rows[yy][xx*bpp:xx*bpp+3]; r+=p[0];g+=p[1];b+=p[2];n+=1
        r//=n;g//=n;b//=n; l=(r+g+b)/3
        if l<28: c=' '
        elif r>g+30 and r>b+30: c='R' if g<110 else 'A'
        elif g>r+20 and g>b: c='G'
        elif b>r+20: c='B'
        elif l>150: c='#'
        elif l>80: c='+'
        else: c='.'
        s+=c
    print(s)
