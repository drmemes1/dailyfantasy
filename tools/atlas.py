"""Rebuild the fixed public map, offline from Groo. pip install mapbox-vector-tile
Run python tools/atlas.py CACHE (first run downloads public OpenFreeMap tiles).
Data © OpenStreetMap contributors, ODbL 1.0. Schema © OpenMapTiles.
"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import gzip, json, math, struct, sys, urllib.request
from mapbox_vector_tile.Mapbox.vector_tile_pb2 import tile

source = 'https://tiles.openfreemap.org/planet/20261220_080001_pt'
out = Path('assets/atlas')
cache = Path(sys.argv[1])
cache.mkdir(exist_ok=True)
ids = set()
for west,east,north,south in [(4805,4830,6155,6169),(2616,2622,6327,6333)]:
    for x in range(west,east+1):
        for y in range(north,south+1):
            for a in range(6):
                ids.add((14-a,x>>a,y>>a))

def read(key):
    path=cache/('%d-%d-%d'%key)
    if not path.exists():
        with urllib.request.urlopen(source+'/%d/%d/%d.pbf'%key,timeout=30) as resp:
            data=resp.read()
            path.write_bytes(gzip.decompress(data) if data.startswith(b'\x1f\x8b') else data)
    return tile.FromString(path.read_bytes())

# Re-index the smaller property table. Preserve geometry, including tile buffers.
def trim(layer):
    keys,values={},{}
    for f in layer.features:
        tags=[]
        for i,j in zip(f.tags[::2],f.tags[1::2]):
            if layer.keys[i] in ('name','name_en','class','subclass','render_height','render_min_height','brunnel','oneway','rank','pylon','ref','capital','iata','icao'):
                tags.extend([keys.setdefault(i,len(keys)),values.setdefault(j,len(values))])
        f.tags[:]=tags
        f.ClearField('id')
    layer.keys[:]=[layer.keys[i] for i in keys]
    keep=[layer.values[i] for i in values]
    del layer.values[:]
    layer.values.extend(keep)

def unpack(n):
    return (n>>1)^-(n&1)

places=set()
def index(layer,x,y):
    for f in layer.features:
        if f.type!=1 or len(f.geometry)<3: continue
        props={layer.keys[i]:layer.values[j].string_value for i,j in zip(f.tags[::2],f.tags[1::2])}
        name=props.get('name_en') or props.get('name')
        kind=props.get('class','')
        if not name or not kind or kind in ('address','atm','bus','bus_stop','entrance','platform'): continue
        a,b=map(unpack,f.geometry[1:3])
        if not (0<=a<layer.extent and 0<=b<layer.extent): continue
        lon=(x+a/layer.extent)/16384*360-180
        lat=math.degrees(math.atan(math.sinh(math.pi*(1-2*(y+b/layer.extent)/16384))))
        places.add((name,kind,round(lon,5),round(lat,5)))

with ThreadPoolExecutor(4) as pool, (out/'metro-v1.bin').open('wb') as atlas:
    for key,t in zip(sorted(ids),pool.map(read,sorted(ids))):
        z,x,y=key
        for i in reversed(range(len(t.layers))):
            l=t.layers[i]
            if l.name not in ('place','poi','water','water_name','waterway','park','landcover','landuse','building','transportation','transportation_name','aerodrome_label'):
                del t.layers[i]
                continue
            # OpenMapTiles groups matching building parts into a multipolygon.
            # Keep the two East River bridges' pylons out of the windowed buildings.
            if z==14 and l.name=='building':
                for f in l.features:
                    props={l.keys[i]:l.values[j] for i,j in zip(f.tags[::2],f.tags[1::2])}
                    if 'colour' not in props: continue
                    colour=props['colour'].string_value
                    a,b=map(unpack,f.geometry[1:3])
                    lon=(x+a/l.extent)/16384*360-180
                    lat=math.degrees(math.atan(math.sinh(math.pi*(1-2*(y+b/l.extent)/16384))))
                    for u,v,tint in [(-73.99847,40.70721,'#d8d5ca'),(-73.98963,40.70509,'#8eb4d2')]:
                        if colour==tint and math.hypot(lon-u,lat-v)<.0001:
                            f.tags.extend([len(l.keys),len(l.values)])
                            l.keys.append('pylon')
                            l.values.add().string_value=tint
            trim(l)
            if z==14 and l.name in ('place','poi','aerodrome_label'): index(l,x,y)
        chunk=gzip.compress(t.SerializeToString(),compresslevel=6,mtime=0)
        atlas.write(struct.pack('<HHHI',z,x,y,len(chunk)))
        atlas.write(chunk)
(out/'places-v1.json').write_text(json.dumps(sorted(places),ensure_ascii=False,separators=(',',':')))
