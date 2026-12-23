"""Makes tests/browser/clip.mp4: a small moving pattern with the logo blended in and a tone as sound.

Usage: python3 scripts/make-test-clip.py    (needs numpy and ffmpeg)
"""
import base64
import re
import subprocess

import numpy as np

W, H, N = 640, 720, 60
source = open("src/engine/masks.ts").read()
mask = np.frombuffer(base64.b64decode(re.search(r'VIDEO_MASK = .*?b64: "([^"]*)"', source)[1]), "<f4").reshape(48, 48)
chroma = mask.reshape(24, 2, 24, 2).mean((1, 3))
yy, xx = np.indices((H, W))
frames = bytearray()
for n in range(N):
    y = 90 + 40 * np.sin((xx + n * 4) / 31) + 25 * np.cos((yy - n * 2) / 23)
    u, v = np.full((H // 2, W // 2), 118.0), np.full((H // 2, W // 2), 136.0)
    box = np.s_[H - 144 : H - 96, W - 144 : W - 96]
    half = np.s_[(H - 144) // 2 : (H - 96) // 2, (W - 144) // 2 : (W - 96) // 2]
    y[box] = y[box] * (1 - mask) + 235 * mask
    for plane in (u, v):
        plane[half] = plane[half] * (1 - chroma) + 128 * chroma
    for plane in (y, u, v):
        frames += np.round(plane).astype(np.uint8).tobytes()
subprocess.run(
    ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "yuv420p", "-s", f"{W}x{H}", "-r", "24", "-i", "-",
     "-f", "lavfi", "-i", f"sine=440:duration={N / 24}", "-c:v", "libx264", "-crf", "20", "-c:a", "aac", "-b:a", "64k",
     "-metadata", "title=made for tests", "-movflags", "+faststart", "tests/browser/clip.mp4"],
    input=bytes(frames), check=True)
