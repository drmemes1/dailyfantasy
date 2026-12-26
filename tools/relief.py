"""Offline artwork from USGS 3DEP 1 arc-second public-domain elevation grids.
python tools/relief.py CACHE (NumPy, SciPy, Pillow). No runtime elevation queries.
"""
from pathlib import Path
import sys, urllib.request
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

def grid(name):
    path=Path(sys.argv[1])/(name+'.tif')
    if not path.exists():
        base='https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1/TIFF/current/'
        urllib.request.urlretrieve(base+name+'/USGS_1_'+name+'.tif',path)
    img=Image.open(path)
    assert img.size==(3612,3612)
    return np.asarray(img)[6:-6,6:-6]

# Project onto the same Mercator quad as the map. Heights in metres.
terrain=np.hstack([grid('n41w075'),grid('n41w074')])
west,east,north,south=-74.44,-73.84,40.82,40.52
width,height=2048,1350
lon=west+(np.arange(width)+.5)*(east-west)/width
a,b=np.arcsinh(np.tan(np.radians([north,south])))
lat=np.degrees(np.arctan(np.sinh(a+(np.arange(height)+.5)*(b-a)/height)))
x,y=np.meshgrid((lon+75)*3600-.5,(41-lat)*3600-.5)
z=map_coordinates(terrain,[y,x],order=1)
z=gaussian_filter(np.clip(z,0,400),.95)
def light(s):
    dy,dx=np.gradient(gaussian_filter(z,s))
    return np.tanh((dy-dx)*.48)
shade=.6*light(1)+.4*light(5)
# Sunlit gold and shaded spruce. Thin 20 m index contours, faded at the edges.
contour=np.exp(-((z+10)%20-10)**2/.6)*(z>10)
rgb=np.where(shade[:,:,None]>0,[255,236,157],[15,81,88])
alpha=(np.abs(shade)*112+contour*34)*np.clip(np.minimum.reduce([x-x.min(),x.max()-x,y-y.min(),y.max()-y])/50,0,1)
Image.fromarray(np.dstack([rgb,alpha]).astype('uint8')).save('assets/atlas/ridges.webp',quality=84,method=6)
