# Design lab

Proof of concept for automating the **design** step without the generic, AI-made look.
The idea: the AI composes from a human-quality house style and the client's real material,
instead of inventing layouts from a blank page.

## What's here

| Path | What it is |
|---|---|
| `savo-schalk-civic/` | Savo Schalk homepage built in the "Civic" house style. Open `index.html` directly. |
| `pipeline/cutout.py` | Removes headshot backgrounds (rembg, `u2net_human_seg`). |
| `pipeline/headshots.py` | Finds the eyes (OpenCV YuNet), scales every face to the same eye distance and eye line, applies one grade. Turns headshots from different shoots into one set. |
| `pipeline/grade.py` | One photographic treatment for every location photo (navy-to-stone two-tone, S-curve, grain). |
| `pipeline/screenshot.js` | Renders a page at desktop and phone width with Playwright, for the critique pass. |

## Running the photo pipeline

```bash
pip install "rembg[cpu]" "opencv-python-headless<5" pillow numpy
# YuNet face model (opencv_zoo, Git LFS):
curl -L -o y2.onnx https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx
python pipeline/cutout.py       # firm/*.jpg -> cut/*.png
python pipeline/headshots.py    # cut/*.png  -> norm/*.webp (600x760, eyes at y=250, 78 px apart)
python pipeline/grade.py        # stock photos -> img/*.jpg
node pipeline/screenshot.js "$PWD/savo-schalk-civic" out/civic
```

Paths inside the scripts point at the proof-of-concept folders; they become arguments when
this moves into the job queue.

## House style "Civic" tokens

Defined as CSS custom properties at the top of `savo-schalk-civic/index.html`. They map 1:1
to `theme.json` (palette, font families, font sizes, spacing), so an approved concept becomes
a block theme without a redesign.

Photo credits: Wikimedia Commons contributors (CC BY / CC BY-SA). Fonts: Source Serif 4 and
Public Sans (SIL Open Font License).
