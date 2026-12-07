"""Cut the Groo car sheet into the game's car pictures.

Usage (from the repository folder; needs Pillow, NumPy and SciPy):
    python3 tools/cut_cars.py [assets/reference/car-sheet.png]

The sheet is five white cards, one per car, with the side view on the left and the top view on the right,
in the order sedan, hatchback, SUV, pickup, van (see assets/reference/car-sheet.png).
For each car it writes assets/cars/<shape>-side.png and -top.png with the paintwork turned grey,
and a matching -mask.png whose transparency marks the painted panels. The game paints the car in any colour from these.
If new art paints a window or a wheel, tune OV (light-coloured bodies) or VMIN (darker windows) below for that view.
"""
import sys, numpy as np
from PIL import Image
from scipy import ndimage as ndi
src=np.asarray(Image.open(sys.argv[1] if len(sys.argv)>1 else 'assets/reference/car-sheet.png').convert('RGB')).astype(np.float32)
H,W,_=src.shape
# the white cards: rows of pure white on the grey page
white=(src.min(axis=2)>250)
rows=white[:,60:1440].mean(axis=1)>0.5
runs=[];on=False
for y in range(H):
    if rows[y] and not on:on=True;s=y
    if not rows[y] and on:
        on=False
        if y-s>150:runs.append((s,y))
print('cards',runs)
crops=[]
for (y0,y1) in runs:
    for (x0,x1) in ((60,750),(750,1440)):
        a=src[y0+55:y1-8,x0:x1]
        bgc=(a.min(axis=2)>238)
        lab,n=ndi.label(bgc)
        edge=set(np.unique(np.concatenate([lab[0],lab[-1],lab[:,0],lab[:,-1]])))-{0}
        bg=np.isin(lab,list(edge))
        obj=~bg
        lab2,n2=ndi.label(obj);sz=ndi.sum(obj,lab2,range(1,n2+1));k=int(np.argmax(sz))+1
        m=ndi.binary_fill_holes(lab2==k)
        ys,xs=np.where(m);yy0,yy1,xx0,xx1=ys.min(),ys.max()+1,xs.min(),xs.max()+1
        rgb=a[yy0:yy1,xx0:xx1];mm=m[yy0:yy1,xx0:xx1]
        # soft edge: blend factor from how far a pixel is from white, on the outline only
        dist=np.clip((255-rgb.min(axis=2))/40,0,1)
        edgeband=mm&~ndi.binary_erosion(mm,iterations=2)
        alpha=np.where(edgeband,np.maximum(dist,0.0),mm.astype(float))
        # un-premultiply against white for edge pixels
        al=np.maximum(alpha,1e-3)[...,None]
        rgbu=np.clip((rgb-255*(1-al))/al,0,255)
        rgbu=np.where(edgeband[...,None],rgbu,rgb)
        img=Image.fromarray(np.dstack([rgbu,alpha*255]).astype(np.uint8),'RGBA')
        img=img.resize((img.width*2,img.height*2),Image.LANCZOS)
        crops.append(img);print(img.size)
# lay them out: one row per car, side then top, rows 400 px apart
sheet=Image.new('RGBA',(1400,400*5),(0,0,0,0))
for i in range(5):
    sheet.paste(crops[2*i],(40,400*i+40));sheet.paste(crops[2*i+1],(760,400*i+40))
SHEET=sheet;OUT='assets/cars/'
sheet=np.asarray(SHEET).astype(np.float32)/255
A=sheet[...,3];lab,n=ndi.label(A>0.3);objs=ndi.find_objects(lab);sizes=ndi.sum(A>0.3,lab,range(1,n+1))
big=sorted([(o[0].start,o[1].start,i+1,o) for i,o in enumerate(objs) if sizes[i]>15000],key=lambda c:(round(c[0]/200),c[1]))
names=['sedan','hatch','suv','pickup','van'];report=[]
for k,(_,_,i,sl) in enumerate(big):
    name=names[k//2];view='side' if k%2==0 else 'top'
    y0,y1,x0,x1=max(0,sl[0].start-4),sl[0].stop+4,max(0,sl[1].start-4),sl[1].stop+4
    rgb=sheet[y0:y1,x0:x1,:3];al=sheet[y0:y1,x0:x1,3]*(ndi.binary_dilation(lab[y0:y1,x0:x1]==i,iterations=2))
    mx=rgb.max(2);mn=rgb.min(2);V=mx;S=np.where(mx>0,(mx-mn)/np.maximum(mx,1e-6),0);d=np.maximum(mx-mn,1e-6)
    r,g,b=rgb[...,0],rgb[...,1],rgb[...,2]
    hue=np.where(mx==r,((g-b)/d)%6,np.where(mx==g,(b-r)/d+2,(r-g)/d+4))*60
    solid=al>0.9;L=0.299*r+0.587*g+0.114*b
    VMIN={('hatch','side'):0.5,('suv','side'):0.3,('suv','top'):0.3}
    OV={('hatch','top'):'light',('van','top'):'light',('pickup','top'):0.10}
    ov=OV.get((name,view));smin=ov if isinstance(ov,float) else 0.28
    sat=solid&(S>smin)&(V>0.25)
    # dominant hue among saturated pixels (36 bins, circular)
    h,_=np.histogram(hue[sat],bins=36,range=(0,360));hs=np.convolve(np.r_[h[-1],h,h[0]],[1,1,1],'valid')
    if ov!='light' and (sat.sum()>0.25*solid.sum() or isinstance(ov,float)):
        h0=(np.argmax(hs)+.5)*10;dh=np.abs((hue-h0+180)%360-180)
        w=np.clip(1-(dh-24)/12,0,1)*np.clip((S-min(0.22,smin*0.6))/0.08,0,1)*np.clip((V-VMIN.get((name,view),0.18))/0.08,0,1);kind='colour %d'%h0
    else:  # a light, nearly white body
        w=np.clip((L-0.68)/0.08,0,1)*np.clip((0.22-S)/0.06,0,1);kind='light'
    w=w*solid
    w=ndi.binary_opening(w>0.5,iterations=1)*w  # drop specks
    bm=ndi.gaussian_filter(w.astype(np.float32),0.7)
    body=bm>0.5;ref=np.percentile(L[body],85) if body.any() else 1
    grey=np.clip(L/ref*0.9,0,1)
    base=rgb*(1-bm[...,None])+grey[...,None]*bm[...,None]
    tw=560 if view=='side' else 360
    def save(arr,fn):
        im=Image.fromarray((np.clip(arr,0,1)*255).astype(np.uint8),'RGBA');im=im.resize((tw,round(im.height*tw/im.width)),Image.LANCZOS);im.save(fn,optimize=True)
    save(np.dstack([base,al]),OUT+f'{name}-{view}.png');save(np.dstack([np.ones_like(rgb),bm*al]),OUT+f'{name}-{view}-mask.png')
    report.append(f'{name} {view} {kind} body {100*body.sum()/max(1,solid.sum()):.0f}%')
print('\n'.join(report))
