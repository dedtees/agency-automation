"""Normalize attorney headshots so they read as one photo shoot.

1. Background already removed (rembg) -> cut/<name>.png
2. Find the eyes, scale so the distance between the eyes is the same for everyone,
   and put the eye line at the same height on the same canvas.
3. Apply one shared colour grade.
"""
import cv2, numpy as np, glob, os, json, sys
from PIL import Image, ImageEnhance

casc = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_frontalface_default.xml')
eyes = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_eye_tree_eyeglasses.xml')
os.makedirs('norm', exist_ok=True)
W, H = 600, 760
IOD = 78      # px between eye centres
EYEY = 250    # eye line from top
meta = {}
override = json.load(open('override.json')) if os.path.exists('override.json') else {}
only = sys.argv[1] if len(sys.argv) > 1 else '*'
for f in sorted(glob.glob('cut/' + only + '.png')):
    n = os.path.basename(f)[:-4]
    im = Image.open(f).convert('RGBA')
    a = np.array(im)
    g = cv2.cvtColor(np.ascontiguousarray(a[..., :3]), cv2.COLOR_RGB2GRAY)
    if n in override:
        (lx, ly), (rx, ry) = override[n]
    else:
        bgr = cv2.cvtColor(np.ascontiguousarray(a[..., :3]), cv2.COLOR_RGB2BGR)
        det = cv2.FaceDetectorYN.create('y2.onnx', '', (bgr.shape[1], bgr.shape[0]), 0.6)
        _, faces = det.detect(bgr)
        if faces is None:
            print('noface', n); continue
        fc = max(faces, key=lambda r: r[2] * r[3])
        (lx, ly), (rx, ry) = sorted([(fc[4], fc[5]), (fc[6], fc[7])])
    iod = np.hypot(rx - lx, ry - ly)
    s = IOD / iod
    im2 = im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))), Image.LANCZOS)
    mx, my = (lx + rx) / 2 * s, (ly + ry) / 2 * s
    canvas = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    canvas.paste(im2, (int(W / 2 - mx), int(EYEY - my)), im2)
    al = np.array(canvas.getchannel('A'))
    rows = np.where((al > 128).sum(1) > W * 0.25)[0]
    bottom = int(rows.max()) if len(rows) else 0
    rgb = canvas.convert('RGB')
    rgb = ImageEnhance.Color(rgb).enhance(0.85)
    out = rgb.convert('RGBA')
    out.putalpha(canvas.getchannel('A'))
    out.save('norm/' + n + '.webp', quality=90)
    meta[n] = {'scale': round(float(s), 2), 'bottom': bottom, 'iod_src': round(float(iod))}
    print(n, meta[n])
old = json.load(open('meta.json')) if os.path.exists('meta.json') and only != '*' else {}
old.update(meta)
json.dump(old, open('meta.json', 'w'), indent=1)
