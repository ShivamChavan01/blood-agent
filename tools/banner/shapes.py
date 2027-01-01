# Makes docs/img/banner.png. Needs Python 3.13 with bpy 5.3.1, scipy, scikit-image and pillow, and DM Sans Bold
# (open font licence) here as DMSans-Bold.ttf. t3.path is the T3 logo from T3 Code (MIT).
#   python shapes.py 7 0.25 && python render.py "$PWD/banner.png" 2880 80      about 4 minutes on 4 cores
# Builds the letters, the blood and the puddle as meshes. Units: the logo's own units, x right, y up, z towards the camera.
import re, sys, numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd
from skimage import measure
rng = np.random.default_rng(int(sys.argv[1]) if len(sys.argv) > 1 else 7)
H = float(sys.argv[2]) if len(sys.argv) > 2 else 0.3
SS, PAD, CAP, DEPTH = 12, 8, 56.0, 15.0
# glyphs as a picture
toks = re.findall(r'[MLHVCZ]|-?[\d.]+', open('t3.path').read()); subs=[]; cur=[]; i=0; x=y=0; c=None
while i < len(toks):
    if toks[i].isalpha(): c=toks[i]; i+=1
    if c=='Z': subs.append(cur); cur=[]; continue
    n={'M':2,'L':2,'H':1,'V':1,'C':6}[c]; a=list(map(float,toks[i:i+n])); i+=n
    if c=='H': x=a[0]; cur.append((x,y))
    elif c=='V': y=a[0]; cur.append((x,y))
    elif c in 'ML': x,y=a; cur.append((x,y)); c='L' if c=='M' else c
    else:
        p=np.array([(x,y),a[:2],a[2:4],a[4:]])
        for t in np.linspace(0,1,40)[1:]: cur.append(tuple((1-t)**3*p[0]+3*(1-t)**2*t*p[1]+3*(1-t)*t*t*p[2]+t**3*p[3]))
        x,y=a[4:]
font=ImageFont.truetype('DMSans-Bold.ttf', round(CAP/0.7*SS)); GAP=15
W=94.394+GAP+font.getlength('Code')/SS; top=4; bot=3
img=Image.new('L',(int((W+2*PAD)*SS),int((CAP+top+bot+2*PAD)*SS)),0); d=ImageDraw.Draw(img)
base=(PAD+top+CAP)*SS
for s in subs: d.polygon([((px-15.531+PAD)*SS, base+(py-93)*SS) for px,py in s],fill=255)
d.text(((PAD+94.394+GAP)*SS,base),'Code',font=font,fill=255,anchor='ls')
m=np.array(img)>127
s2=(nd.distance_transform_edt(~m)-nd.distance_transform_edt(m))/SS
s2=nd.gaussian_filter(s2,.3*SS)
# the working grid
x0,x1=-PAD,W+PAD; y0,y1=-1.5,CAP+top+5; z0,z1=-DEPTH-4,6
X=np.arange(x0,x1,H,np.float32); Y=np.arange(y0,y1,H,np.float32); Z=np.arange(z0,z1,H,np.float32)
yy,xx=np.meshgrid(Y,X,indexing='ij')
px=(xx+PAD)*SS; py=base-yy*SS
S2=nd.map_coordinates(s2,[py,px],order=1,mode='nearest').astype(np.float32)
R=0.9 # rounded edges
q=S2+R; qz=(np.abs(Z+DEPTH/2)-DEPTH/2+R)[:,None,None]
letter=np.minimum(np.maximum(q,qz),0)+np.sqrt(np.maximum(q,0)**2+np.maximum(qz,0)**2)-R
letter=letter.astype(np.float32)
def noise(x,scales,seed):
    r=np.random.default_rng(seed); o=np.zeros_like(x,float)
    for w,a in scales: o+=a*np.sin(x*2*np.pi/w*r.uniform(.8,1.2)+r.uniform(0,7))
    return o
# how far down the film reaches, column by column from the top of each letter
ins=S2<0; has=ins.any(0); topy=np.where(has,Y[len(Y)-1-np.argmax(ins[::-1],0)],0)
idx=nd.distance_transform_edt(~has,return_distances=False,return_indices=True)[0]
topy=nd.gaussian_filter1d(topy[idx].astype(float),0.6/H)
level=topy-(13.5+noise(X,[(47,4.0),(19,3.2),(7.3,1.3)],3))
dd=yy-level[None,:]
rip=nd.gaussian_filter(rng.standard_normal(S2.shape),(3.2/H,1.6/H)); rip/=rip.std()
t=np.where(dd>0, (0.75+1.0*np.exp(-np.maximum(dd,0)/3.2))*np.sqrt(1-np.exp(-np.maximum(dd,0)/0.9)) + .16*rip*np.clip(dd/3,0,1), -0.9+0*dd)
t=np.where(dd<=0,np.maximum(-0.9,dd*1.2),t).astype(np.float32)
# ledges lower down catch some too: the top of every further stroke in a column
run=np.zeros(S2.shape,int); u=np.zeros(S2.shape); n_=np.zeros(len(X),int); prev=np.zeros(len(X),bool); tp=np.zeros(len(X))
for iy in range(len(Y)-1,-1,-1):
    new=ins[iy]&~prev; n_+=new; tp=np.where(new,Y[iy],tp); run[iy]=n_; u[iy]=tp-Y[iy]; prev=ins[iy]
deep=3.2+noise(X,[(23,3.0),(9,1.6)],11); d2=np.where(run>=2,deep[None]-u,-3)
t2=np.where(d2>0,1.25*np.sqrt(1-np.exp(-np.maximum(d2,0)/1.1)),np.maximum(-.9,d2)); t=np.maximum(t,nd.gaussian_filter(t2,(.7/H,1.3/H))).astype(np.float32)
# further back the edge of the blood wanders, so it isn't cut straight across the ledges
blood=np.empty_like(letter); row,col=np.indices(t.shape,np.float32)
for iz,zz_ in enumerate(Z):
    b_=1-np.exp(min(zz_,0)/3.5); mx=b_*(2.6*np.sin(zz_*.75+xx*.09)+1.3*np.sin(zz_*1.7+xx*.21+2)); my=b_*1.6*np.sin(zz_*.9+xx*.13)
    blood[iz]=letter[iz]-nd.map_coordinates(t,[row+my/H,col+mx/H],order=1,mode='nearest')
def smin(a,b,k):
    h=np.clip(k-np.abs(a-b),0,None)/k; return np.minimum(a,b)-h*h*k*.25
def put(f,cx,cy,cz,r,k,pts=None):
    # joins one shape given as a function of the grid into the blood, only around it
    (xa,xb),(ya,yb),(za,zb)=pts
    sl=(slice(*np.searchsorted(Z,[za,zb])),slice(*np.searchsorted(Y,[ya,yb])),slice(*np.searchsorted(X,[xa,xb])))
    zz,y_,x_=np.meshgrid(Z[sl[0]],Y[sl[1]],X[sl[2]],indexing='ij')
    if zz.size: blood[sl]=smin(blood[sl],f(x_,y_,zz).astype(np.float32),k)
# drips, starting where the film really ends: at its edge, or under the stroke if it covers all of it
r1=(run==1)&ins; under=np.where(r1,Y[:,None],99).min(0); start=np.maximum(level,np.where(r1.any(0),under,level))
drips=[]; xd=2.5
while xd<W-1:
    j=np.searchsorted(X,xd)
    if has[j] and has[max(0,j-int(1.3/H))] and has[min(len(X)-1,j+int(1.3/H))]:
        r0=rng.choice([.85,1.15,1.5,1.95],p=[.3,.32,.25,.13])*rng.uniform(.9,1.1)
        L=min(70,(rng.gamma(2.0,10)+5)*(.7+.35*r0)); drips.append((xd,start[j]+3.2,L+2,r0)); xd+=r0*2+rng.gamma(2.2,1.6)+.9
    else: xd+=.5
floor=[]; ph=rng.uniform(0,7,len(drips))
for (dx,ys,L,r0),p in zip(drips,ph):
    ye=ys-L; hit=ye<2
    if hit: ye=-3; floor.append((dx,r0))
    def f(x,y,z,dx=dx,ys=ys,ye=ye,r0=r0,hit=hit,p=p):
        yc=np.clip(y,ye,ys); u=ys-yc
        r=r0*(.62+.55*np.exp(-((u-3)/2.6)**2)+.06*np.sin(yc*.6+p))*np.sqrt(np.clip(.15+u/3.5,0,1))
        r=r+(r0*.9*np.exp(-np.maximum(yc,0)/1.6) if hit else r0*.52*np.exp(-((yc-ye)/(2.1*r0))**2))
        cx=dx+.22*np.sin(yc*.16+p)
        return (np.sqrt((x-cx)**2+(y-yc)**2+(z-(.05+.15*r0-1.1*r0*np.exp(-(u/2.2)**2)))**2)-r)*.9
    b=r0*2+3; put(f,0,0,0,0,2.1,((dx-b,dx+b),(ye-b,ys+b),(-b,b)))
    # a drop that has let go
    if not hit and rng.random()<.22:
        gy=ye-rng.uniform(5,11)
        if gy>5:
            rr=r0*.62
            def g(x,y,z,gy=gy,rr=rr,dx=dx):
                u=np.clip((y-gy)/(rr*2.6),0,1); return (np.sqrt((x-dx)**2+(z-.5)**2+np.where(y>gy,((y-gy)*.62)**2,(y-gy)**2))-rr*(1-.45*u))*.8
            put(g,0,0,0,0,.3,((dx-4,dx+4),(gy-4,gy+6),(-3,5)))
# splashes on the letters' faces
n=0
for _ in range(2600):
    sx,sy=rng.uniform(0,W),rng.uniform(1,40); ix,iy=np.searchsorted(X,sx),np.searchsorted(Y,sy)
    r=min(1.5,.24+rng.pareto(2.4)*.26)
    if S2[iy,ix]>-r-.3 or n>260: continue
    if np.sin(sx*.055+1)+np.sin(sx*.13)<rng.uniform(-1,1.6): continue
    n+=1; e=rng.uniform(.8,1.25); tail=rng.exponential(5)*(r>.85)
    def f(x,y,z,sx=sx,sy=sy,r=r,e=e,tail=tail):
        yc=np.clip(y,sy-tail,sy); rr=r*np.where(y<sy,1-.45*np.clip((sy-y)/(tail+.01),0,1)*(tail>0),1)
        return (np.sqrt(((x-sx)*e)**2+((y-yc)/e)**2+(z*2.0)**2)-rr)*.55
    put(f,0,0,0,0,.5,((sx-3,sx+3),(sy-tail-3,sy+3),(-2,3)))
def mesh(v):
    a,f,_,_=measure.marching_cubes(v,0,spacing=(H,H,H)); return np.c_[a[:,2]+X[0],a[:,1]+Y[0],a[:,0]+Z[0]].astype(np.float32),f[:,::-1].astype(np.int32)
blood[:, :, :1]=blood[:, :, -1:]=blood[:, :1]=blood[:, -1:]=3; blood[:1]=blood[-1:]=3
blood=nd.gaussian_filter(blood,.8)
lv,lf=mesh(letter); bv,bf=mesh(blood)
# the puddle, seen from above: x and z on the floor
h=.35; PX=np.arange(-60,W+60,h); PZ=np.arange(-45,80,h); pz,pxx=np.meshgrid(PZ,PX,indexing='ij')
def blob(f,cx,cz,rx,rz,k):
    dd=(np.sqrt(((pxx-cx)/rx)**2+((pz-cz)/rz)**2)-1)*min(rx,rz); h_=np.clip(k-np.abs(f-dd),0,None)/k; return np.minimum(f,dd)-h_*h_*k*.25
f=np.full(pxx.shape,50.)
for dx,r0 in floor: f=blob(f,dx+rng.uniform(-2,2),rng.uniform(3,10),rng.uniform(8,17)*r0**.5,rng.uniform(6,11)*r0**.5,7)
for _ in range(20): f=blob(f,rng.uniform(5,W-5),rng.uniform(-6,26),rng.uniform(14,34),rng.uniform(6,13),9)
w=nd.gaussian_filter(rng.standard_normal(f.shape),4/h); f+=w/w.std()*.9
for _ in range(330):
    r=min(2.6,.3+rng.pareto(2.1)*.35); f=np.minimum(f,(np.sqrt((pxx-rng.uniform(-25,W+25))**2+((pz-rng.normal(22,18))*1.0)**2)-r))
ins_=np.maximum(-f,0); ht=np.where(f<0,.95*np.sqrt(1-np.exp(-ins_/1.3)),-np.minimum(f,1)*.9)
ht=nd.gaussian_filter(ht,.9)
ny,nx=ht.shape; pv=np.c_[pxx.ravel(),ht.ravel(),pz.ravel()].astype(np.float32)
k=np.arange(ny*nx).reshape(ny,nx); keep=(np.maximum.reduce([ht[:-1,:-1],ht[1:,:-1],ht[:-1,1:],ht[1:,1:]])>-.15)
a,b,c_,e=(q[keep] for q in (k[:-1,:-1],k[1:,:-1],k[1:,1:],k[:-1,1:])); pf=np.r_[np.c_[a,b,c_],np.c_[a,c_,e]].astype(np.int32)
np.savez('mesh.npz',lv=lv,lf=lf,bv=bv,bf=bf,pv=pv,pf=pf,W=W)
print('W',W,'drips',len(drips),'to floor',len(floor),'spots',n,[len(q) for q in (lf,bf,pf)])
