# Design lab

Proof of concept for automating the **design** step without the generic, AI-made look.
The idea: the AI composes from a human-quality house style and the client's real material,
instead of inventing layouts from a blank page.

## What's here

| Path | What it is |
|---|---|
| `../previews/sites/savo-schalk-civic/` | Direction A, "Civic": navy and stone, Source Serif 4 + Public Sans, portrait grid in the hero. Institutional and trustworthy. |
| `../previews/sites/savo-schalk-gallery/` | Direction B, "Gallery": near-black and bone, Libre Caslon + Hanken Grotesk, warm monochrome photography, editorial type. Premium and quiet. |
| `../previews/sites/savo-schalk-main-street/` | Direction C, "Main Street": brick, forest green and sand, Zilla Slab + Work Sans, natural colour photos, "what do you need help with?" entry points. Local and approachable. |
| `pipeline/cutout.py` | Removes headshot backgrounds (rembg, `u2net_human_seg`). |
| `pipeline/headshots.py` | Finds the eyes (OpenCV YuNet), scales every face to the same eye distance and eye line, applies one grade. Turns headshots from different shoots into one set. |
| `pipeline/grade.py` | Civic photo treatment (navy-to-stone two-tone, S-curve, grain). |
| `pipeline/treatments.py` | Gallery and Main Street photo treatments, applied to the same source photos and normalized headshots. |
| `pipeline/screenshot.js` | Renders a page at desktop and phone width with Playwright, for the critique pass. |

## Running the photo pipeline

```bash
pip install "rembg[cpu]" "opencv-python-headless<5" pillow numpy
# YuNet face model (opencv_zoo, Git LFS):
curl -L -o y2.onnx https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx
python pipeline/cutout.py       # firm/*.jpg -> cut/*.png
python pipeline/headshots.py    # cut/*.png  -> norm/*.webp (600x760, eyes at y=250, 78 px apart)
python pipeline/grade.py        # stock photos -> img/*.jpg (Civic)
python pipeline/treatments.py   # stock photos + headshots -> gallery/ and mainst/
node pipeline/screenshot.js "$PWD/../previews/sites/savo-schalk-civic" out/civic
```

Paths inside the scripts point at the proof-of-concept folders; they become arguments when
this moves into the job queue.

## Three directions per client

Each client sees the same content and photos composed in three house styles. The pages live in
`previews/sites/` so the client portal serves them (concepts named Civic, Gallery and Main Street,
from `src/integrations/concepts/researched.ts`). Open each folder's `index.html` directly to view one. The styles differ in palette, type, photo grade, layout rhythm and voice of
the entry points, not just colour.

## House style tokens

Defined as CSS custom properties at the top of each `index.html`. They map 1:1
to `theme.json` (palette, font families, font sizes, spacing), so an approved concept becomes
a block theme without a redesign.

Photo credits: Wikimedia Commons contributors (CC BY / CC BY-SA). Fonts: Source Serif 4, Public Sans,
Libre Caslon Display/Text, Hanken Grotesk, Zilla Slab and Work Sans (SIL Open Font License).
