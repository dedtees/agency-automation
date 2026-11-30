from rembg import remove, new_session
from PIL import Image
import sys,glob,os
s=new_session("u2net_human_seg")
os.makedirs("cut",exist_ok=True)
for f in sorted(glob.glob("/mnt/user-data/uploads/central-jersey-assets/firm/*.jpg")):
    n=os.path.basename(f)
    if 'banner' in n: continue
    im=Image.open(f).convert("RGB")
    out=remove(im,session=s,alpha_matting=True)
    out.save("cut/"+n.replace('.jpg','.png')); print(n, im.size)
