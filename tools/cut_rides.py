"""Cut extra rides (ATV, jet ski, plane) from a ride sheet laid on a light grey page.

Usage (from the repository folder; needs Pillow, NumPy and SciPy):
    python3 tools/cut_rides.py [assets/reference/ride-sheet-2.png]

Each ride in ROWS is a band of the sheet with the side view on the left half and the top view on the right half.
It writes assets/cars/<id>-side.png, -top.png and their -mask.png files, the same kind of files cut_cars.py makes:
the painted parts turned grey, and a mask marking them so the game can paint any colour.
The painted parts are the most colourful hue of each picture (yellow on the ATV, blue on the jet ski, red on the plane).
"""
import sys, numpy as np
from PIL import Image
from scipy import ndimage as ndi
SRC = sys.argv[1] if len(sys.argv) > 1 else 'assets/reference/ride-sheet-2.png'
ROWS = {'atv': (899, 1057), 'jetski': (1065, 1197), 'plane': (1201, 1383)}   # top and bottom of each band, in sheet pixels
OUT = 'assets/cars/'
a = np.asarray(Image.open(SRC).convert('RGB')).astype(np.float32)
H, W, _ = a.shape

def cut(img):
    """Picture with the page and its soft shadows made see-through. Returns RGBA floats 0..1, cropped."""
    bgc = np.median(np.r_[img[0], img[-1], img[:, 0], img[:, -1]], axis=0)
    img = np.pad(img, ((6, 6), (6, 6), (0, 0)), mode='edge')   # a border of page all round, so every bit of page reaches the edge
    img[:6], img[-6:], img[:, :6], img[:, -6:] = bgc, bgc, bgc, bgc
    diff = np.abs(img - bgc).max(2)
    mx, mn = img.max(2), img.min(2); sat = (mx - mn) / np.maximum(mx, 1)
    page = diff < 5
    # shadows: grey, darker than the page, touching it, in the lower half (side views sit on their shadow)
    low = np.zeros(diff.shape, bool); low[int(diff.shape[0] * 0.55):] = True
    shadow = (sat < 0.05) & (img.mean(2) < bgc.mean() - 1) & (img.mean(2) > 150) & low
    lab, _ = ndi.label(page | shadow)
    edge = set(np.unique(np.r_[lab[0], lab[-1], lab[:, 0], lab[:, -1]])) - {0}
    bg = np.isin(lab, list(edge))
    obj = ~bg
    lab2, n2 = ndi.label(obj); sz = ndi.sum(obj, lab2, range(1, n2 + 1))
    keep = np.isin(lab2, [i + 1 for i, s in enumerate(sz) if s > 0.02 * sz.max()])   # the ride, plus separate parts like a propeller
    m = ndi.binary_fill_holes(ndi.binary_closing(keep, iterations=2))
    ys, xs = np.where(m); y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    rgb = img[y0:y1, x0:x1] / 255; mm = m[y0:y1, x0:x1]
    soft = ndi.gaussian_filter(mm.astype(np.float32), 0.6)
    alpha = np.where(mm, np.maximum(soft, 0.5), soft * 0.6)
    return np.dstack([rgb, alpha])

report = []
for rid, (t, b) in ROWS.items():
    for view, (x0, x1) in (('side', (0, W // 2)), ('top', (W // 2, W))):
        im = cut(a[t:b, x0:x1])
        if rid == 'plane' and view == 'top': im = np.rot90(im, -1).copy()   # the sheet shows it nose up; the game wants every ride facing right
        im = np.asarray(Image.fromarray((im * 255).astype(np.uint8), 'RGBA').resize((im.shape[1] * 2, im.shape[0] * 2), Image.LANCZOS)).astype(np.float32) / 255
        rgb, al = im[..., :3], im[..., 3]
        mx, mn = rgb.max(2), rgb.min(2); d = np.maximum(mx - mn, 1e-6); S = np.where(mx > 0, d / np.maximum(mx, 1e-6), 0)
        r, g, bb = rgb[..., 0], rgb[..., 1], rgb[..., 2]
        hue = np.where(mx == r, ((g - bb) / d) % 6, np.where(mx == g, (bb - r) / d + 2, (r - g) / d + 4)) * 60
        solid = al > 0.9; sat = solid & (S > 0.35) & (mx > 0.25)
        h, _ = np.histogram(hue[sat], bins=36, range=(0, 360)); hs = np.convolve(np.r_[h[-1], h, h[0]], [1, 1, 1], 'valid')
        h0 = (np.argmax(hs) + .5) * 10; dh = np.abs((hue - h0 + 180) % 360 - 180)
        w = np.clip(1 - (dh - 24) / 12, 0, 1) * np.clip((S - 0.25) / 0.08, 0, 1) * np.clip((mx - 0.18) / 0.08, 0, 1) * solid
        w = ndi.binary_opening(w > 0.5, iterations=1) * w
        bm = ndi.gaussian_filter(w.astype(np.float32), 0.7)
        L = 0.299 * r + 0.587 * g + 0.114 * bb; body = bm > 0.5
        ref = np.percentile(L[body], 85) if body.any() else 1
        grey = np.clip(L / ref * 0.9, 0, 1)
        base = rgb * (1 - bm[..., None]) + grey[..., None] * bm[..., None]
        tw = 560 if view == 'side' else 360
        def save(arr, fn):
            o = Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8), 'RGBA'); o = o.resize((tw, round(o.height * tw / o.width)), Image.LANCZOS); o.save(fn, optimize=True)
        save(np.dstack([base, al]), OUT + f'{rid}-{view}.png'); save(np.dstack([np.ones_like(rgb), bm * al]), OUT + f'{rid}-{view}-mask.png')
        report.append(f'{rid} {view} hue {h0:.0f} painted {100 * body.sum() / max(1, solid.sum()):.0f}%')
print('\n'.join(report))
