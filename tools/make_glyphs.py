"""Make the map's label font files from the game's own Nunito font (no font server needed).

Usage (from the repository folder; needs freetype-py, fontTools with brotli, NumPy and SciPy):
    python3 tools/make_glyphs.py

MapLibre draws labels from "glyph" files: signed distance field pictures of each letter, in blocks of 256 characters.
This writes vendor/glyphs/Nunito Bold/<start>-<end>.pbf for every block. Blocks the font has no letters for are
written empty, so the map never asks a server for them. The font is licensed under the SIL Open Font License (vendor/fonts).
"""
import io, os, numpy as np, freetype
from fontTools.ttLib import TTFont
from scipy import ndimage as ndi

SRC, NAME = 'vendor/fonts/nunito-latin-700-normal.woff2', 'Nunito Bold'
SIZE, BUF, RADIUS, CUTOFF, SS = 24, 3, 8, 0.25, 4      # MapLibre's glyph size, padding and distance settings; SS = supersampling
f = TTFont(SRC); f.flavor = None; ttf = io.BytesIO(); f.save(ttf)
face = freetype.Face(io.BytesIO(ttf.getvalue())); face.set_pixel_sizes(0, SIZE * SS)
cmap = f.getBestCmap()

def varint(n):
    out = bytearray()
    while True:
        b = n & 0x7F; n >>= 7
        out.append(b | (0x80 if n else 0))
        if not n: return bytes(out)
def field(num, wire, payload):
    key = varint(num << 3 | wire)
    return key + (varint(len(payload)) + payload if wire == 2 else varint(payload))
zz = lambda n: (n << 1) ^ (n >> 31)

def glyph(cp):
    face.load_char(chr(cp), freetype.FT_LOAD_RENDER)
    g = face.glyph; bm = g.bitmap
    adv = round(g.advance.x / 64 / SS)
    if bm.width == 0 or bm.rows == 0:
        return field(1, 0, cp) + field(3, 0, 0) + field(4, 0, 0) + field(5, 0, 0) + field(6, 0, zz(-SIZE)) + field(7, 0, adv)
    a = np.array(bm.buffer, np.uint8).reshape(bm.rows, bm.pitch)[:, :bm.width] > 127
    w, h = -(-bm.width // SS), -(-bm.rows // SS)
    pad = BUF * SS
    big = np.zeros(((h + 2 * BUF) * SS, (w + 2 * BUF) * SS), bool); big[pad:pad + a.shape[0], pad:pad + a.shape[1]] = a
    d = (ndi.distance_transform_edt(~big) - ndi.distance_transform_edt(big)) / SS     # + outside, - inside, in output pixels
    d = d[SS // 2::SS, SS // 2::SS]
    v = np.clip(np.round(255 - 255 * (d / RADIUS + CUTOFF)), 0, 255).astype(np.uint8)
    left, top = round(g.bitmap_left / SS), round(g.bitmap_top / SS)
    return (field(1, 0, cp) + field(2, 2, v.tobytes()) + field(3, 0, w) + field(4, 0, h)
            + field(5, 0, zz(left)) + field(6, 0, zz(top - 27)) + field(7, 0, adv))

out = os.path.join('vendor/glyphs', NAME); os.makedirs(out, exist_ok=True)
have = 0
for start in range(0, 65536, 256):
    end = start + 255
    stack = field(1, 2, NAME.encode()) + field(2, 2, f'{start}-{end}'.encode())
    for cp in range(start, end + 1):
        if cp in cmap and cp >= 32: stack += field(3, 2, glyph(cp)); have += 1
    open(os.path.join(out, f'{start}-{end}.pbf'), 'wb').write(field(1, 2, stack))
print(have, 'letters in', NAME)
