"""Blender가 뽑은 정지 그림(PNG)을 웹용 WebP로 줄인다. Pillow 필요."""
import os
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JOBS = (("poster.png", "poster.webp", (1200, 675), 26),      # PC용
        ("poster-m.png", "poster-m.webp", (540, 960), 40))   # 휴대폰용
for src, dst, size, quality in JOBS:
    out = os.path.join(ROOT, "public", "static", "hero", dst)
    Image.open(os.path.join(ROOT, "blender", "out", src)).convert("RGB").resize(size, Image.LANCZOS).save(out, "WEBP", quality=quality, method=6)
    print(dst, os.path.getsize(out), "bytes")
