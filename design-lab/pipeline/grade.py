"""One photographic treatment for every image on the site: a two-tone grade
from the brand navy (shadows) to warm stone (highlights), a soft S-curve and fine grain.
Snapshot-quality stock stops looking like snapshots once it shares one grade."""
import numpy as np, os
from PIL import Image, ImageOps

SH = np.array([12, 31, 56]) / 255      # navy shadows
MID = np.array([70, 96, 124]) / 255    # slate mids
HI = np.array([236, 232, 224]) / 255   # stone highlights

def grade(src, dst, size, crop_y=0.5, gamma=1.0):
    im = Image.open(src).convert('RGB')
    im = ImageOps.fit(im, size, Image.LANCZOS, centering=(0.5, crop_y))
    a = np.asarray(im).astype(np.float32) / 255
    l = (0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]) ** gamma
    l = np.clip((l - 0.04) / 0.92, 0, 1)
    l = l * l * (3 - 2 * l) * 0.65 + l * 0.35   # gentle S-curve
    l = l[..., None]
    out = np.where(l < 0.5, SH + (MID - SH) * (l / 0.5), MID + (HI - MID) * ((l - 0.5) / 0.5))
    rng = np.random.default_rng(7)
    out = out + rng.normal(0, 0.018, out.shape[:2])[..., None]
    Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)).save(dst, quality=84)

S = '/mnt/user-data/uploads/central-jersey-assets/stock/'
D = '/mnt/project-files/figma-v2/directions/img/'
os.makedirs('img', exist_ok=True)
grade(S + 'somerset-county-courthouse-somerville-nj-front-view-jpg.jpg', 'img/courthouse.jpg', (1600, 1100), 0.45)
grade(D + 'main-street.jpg', 'img/main-street.jpg', (900, 600), 0.55)
grade(D + 'capitol.jpg', 'img/capitol.jpg', (900, 600), 0.5)
grade(D + 'family.jpg', 'img/family.jpg', (900, 600), 0.35)
grade(S + 'raritan-river-nj-south-branch-and-north-branch-confluence-jp.jpg', 'img/raritan.jpg', (1600, 700), 0.5, 1.1)
print('ok')
