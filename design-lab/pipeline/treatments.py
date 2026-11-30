"""Photo treatments per house style. Same source photos, three looks.
civic   : navy-to-stone two-tone (grade.py)
gallery : warm monochrome, deep blacks, high contrast, heavy grain
mainst  : natural colour, warmed, lifted shadows, slightly muted
"""
import numpy as np, glob, os
from PIL import Image, ImageOps

def _arr(im): return np.asarray(im.convert('RGB')).astype(np.float32) / 255
def _img(a): return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))
def _lum(a): return 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]

def gallery(a, grain=0.03):
    l = _lum(a)
    l = np.clip((l - 0.06) / 0.86, 0, 1)
    l = l * l * (3 - 2 * l) * 0.85 + l * 0.15          # strong S-curve
    l = l ** 1.15                                         # sink the mids
    tint_lo, tint_hi = np.array([0.06, 0.055, 0.05]), np.array([0.93, 0.91, 0.87])
    out = tint_lo + (tint_hi - tint_lo) * l[..., None]
    out += np.random.default_rng(3).normal(0, grain, out.shape[:2])[..., None]
    return out

def mainst(a):
    out = a.copy()
    l = _lum(out)[..., None]
    out = l + (out - l) * 0.82                            # mute saturation
    out = out * np.array([1.04, 1.0, 0.92]) + np.array([0.02, 0.01, 0.0])  # warm
    out = 0.05 + out * 0.93                               # lift shadows, soften whites
    return out

def photo(fn, src, dst, size, cy=0.5, box=None):
    im = Image.open(src).convert('RGB')
    if box: im = im.crop(box)
    im = ImageOps.fit(im, size, Image.LANCZOS, centering=(0.5, cy))
    _img(fn(_arr(im))).save(dst, quality=84)

def portraits(fn, outdir, crop=(120, 40, 480, 470)):
    os.makedirs(outdir, exist_ok=True)
    for f in glob.glob('norm/*.webp'):
        im = Image.open(f).convert('RGBA')
        al = im.getchannel('A')
        rgb = _img(fn(_arr(im)) if fn is not gallery else gallery(_arr(im), 0.012))
        rgb = rgb.convert('RGBA'); rgb.putalpha(al)
        n = os.path.basename(f)
        rgb.crop(crop).save(os.path.join(outdir, n), quality=86)
        if n.startswith('kelly'):
            rgb.crop((40, 30, 560, 720)).save(os.path.join(outdir, 'kelly-feature.webp'), quality=88)

S = '/mnt/user-data/uploads/central-jersey-assets/stock/'
D = '/mnt/project-files/figma-v2/directions/img/'
if __name__ == '__main__':
    # Gallery
    photo(gallery, S + 'somerset-county-courthouse-somerville-nj-front-view-jpg.jpg', 'gallery/img/columns.jpg', (1800, 1200), 0.5, box=(560, 380, 1500, 1100))
    photo(gallery, S + 'old-somerset-county-courthouse-somerville-nj-july-2026-jpg.jpg', 'gallery/img/old-courthouse.jpg', (1600, 1000), 0.45)
    photo(gallery, D + 'main-street.jpg', 'gallery/img/main-street.jpg', (1200, 800), 0.55)
    photo(gallery, S + 'raritan-river-nj-south-branch-and-north-branch-confluence-jp.jpg', 'gallery/img/raritan.jpg', (1800, 800), 0.5)
    portraits(gallery, 'gallery/people')
    # Main Street
    photo(mainst, D + 'main-street.jpg', 'mainst/img/main-street.jpg', (1800, 1200), 0.6)
    photo(mainst, S + 'old-somerset-county-courthouse-somerville-nj-july-2026-jpg.jpg', 'mainst/img/old-courthouse.jpg', (1400, 900), 0.5)
    photo(mainst, D + 'family.jpg', 'mainst/img/family.jpg', (900, 700), 0.35)
    photo(mainst, D + 'capitol.jpg', 'mainst/img/capitol.jpg', (900, 700), 0.5)
    photo(mainst, S + 'raritan-river-nj-south-branch-and-north-branch-confluence-jp.jpg', 'mainst/img/raritan.jpg', (1600, 900), 0.5)
    portraits(mainst, 'mainst/people')
    print('ok')
