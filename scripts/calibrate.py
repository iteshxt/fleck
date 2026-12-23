"""Measures the logo's opacity masks and writes src/engine/masks.ts.

Usage: python3 scripts/calibrate.py black.png fade.mp4 [--check]

black.png  an original Gemini image that is pure black (logo 96px, 64px from the corner)
fade.mp4   an original 1280x720 Gemini video of one flat colour fading from black to white
--check    compare with the current file instead of writing it

Needs numpy, Pillow and ffmpeg.
"""
import base64
import re
import subprocess
import sys

import numpy as np
from PIL import Image

TARGET = "src/engine/masks.ts"


def image_mask(path):
    im = np.asarray(Image.open(path).convert("RGB")).astype(float).mean(2)
    h, w = im.shape
    a = im[h - 160 : h - 64, w - 160 : w - 64] / 255  # white over black: value = opacity * 255
    a[a < 0.006] = 0
    return a


def video_mask(path):
    w, h = 1280, 720
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-f", "rawvideo", "-pix_fmt", "yuv420p", "-"], capture_output=True, check=True).stdout
    luma = np.frombuffer(raw, np.uint8).reshape(-1, w * h * 3 // 2)[:, : w * h].reshape(-1, h, w)
    roi = luma[:, h - 160 : h - 80, w - 160 : w - 80].astype(float)
    yy, xx = (np.indices((80, 80)) - 39.5) / 40
    around = np.ones((80, 80), bool)
    around[12:68, 12:68] = False
    plane = np.c_[yy.ravel(), xx.ravel(), np.ones(6400)]
    solve = np.linalg.pinv(plane[around.ravel()])
    background = np.stack([(plane @ (solve @ f[around])).reshape(80, 80) for f in roi])
    # Per pixel over time: seen = (1 - a) * background + a * white, so the slope is 1 - a
    x = background - background.mean(0)
    slope = (x * (roi - roi.mean(0))).sum(0) / (x * x).sum(0)
    a = np.clip(1 - slope, 0, 1)[16:64, 16:64]
    a = a.astype(np.float32)
    a[a < 0.004] = 0
    return a


def encode(a):
    return base64.b64encode(a.astype("<f4").tobytes()).decode()


def main():
    paths = [p for p in sys.argv[1:] if not p.startswith("--")]
    masks = {"IMAGE_MASK": image_mask(paths[0]), "VIDEO_MASK": video_mask(paths[1])}
    source = open(TARGET).read()
    for name, mask in masks.items():
        pattern = rf'({name} = {{[^}}]*b64: ")([^"]*)(")'
        if "--check" in sys.argv:
            current = np.frombuffer(base64.b64decode(re.search(pattern, source)[2]), "<f4").reshape(mask.shape)
            print(name, "largest difference", float(abs(current - mask).max()))
        source = re.sub(pattern, lambda m: m[1] + encode(mask) + m[3], source)
    if "--check" not in sys.argv:
        open(TARGET, "w").write(source)


main()
