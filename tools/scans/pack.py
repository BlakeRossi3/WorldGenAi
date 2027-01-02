"""Packs photo scans of surfaces (Poly Haven, CC0) into the two pictures scans.ts loads (D-102).

    node tools/scans/boughs.cjs CACHE_FOLDER meadow   # which has a picture of its own
    python3 tools/scans/pack.py CACHE_FOLDER          # needs Pillow and numpy, and api.polyhaven.com and dl.polyhaven.org

colour.webp: each colour as a share of the surface's mean, half of it at 128, so that a shader sets the mean itself.
relief.webp: which way it tilts, right and up, and how open it lies to the sky. Four scans to a row, in the order of SCANS.
"""
import io
import json
import os
import sys
import urllib.request

import numpy as np
from PIL import Image

SIZE = 256
# In the order scans.ts names them.
SCANS = [
    "medieval_blocks_03", "castle_wall_slates", "stone_wall", "medieval_red_brick",
    "medieval_wall_01", "weathered_brown_planks", "bark_brown_02", "thatch_roof_angled",
    "roof_slates_02", "clay_roof_tiles_02", "cobblestone_floor_08", "rock_face_03",
    "meadow", "rocky_terrain_02", "aerial_rocks_04", "aerial_rocks_01",
    "aerial_ground_rock", "aerial_beach_01", "snow_field_aerial", "dirt_aerial_03",
]
GROUND = 12  # from here on they are the ground from the air


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "curl/8"}), timeout=90).read()


def fetch(cache, scan):
    folder = os.path.join(cache, scan)
    os.makedirs(folder, exist_ok=True)
    files = None
    for name, keys in (("diff", ("Diffuse", "diffuse")), ("nor", ("nor_gl",)), ("ao", ("AO", "ao"))):
        path = os.path.join(folder, name + ".jpg")
        if not os.path.exists(path):
            files = files or json.loads(get("https://api.polyhaven.com/files/" + scan))
            with open(path, "wb") as f:
                f.write(get(files[next(k for k in keys if k in files)]["1k"]["jpg"]["url"]))
        yield np.asarray(Image.open(path).convert("RGB").resize((SIZE, SIZE), Image.LANCZOS), dtype=np.float32)


def main():
    rows = (len(SCANS) + 3) // 4
    colour, relief = (np.full((rows * SIZE, 4 * SIZE, 3), 128, dtype=np.float32) for _ in range(2))
    for k, scan in enumerate(SCANS):
        diff, normal, open_ = fetch(sys.argv[1], scan)
        at = np.s_[k // 4 * SIZE:(k // 4 + 1) * SIZE, k % 4 * SIZE:(k % 4 + 1) * SIZE]
        # Its broad stains go: they would show how often it repeats.
        small = Image.fromarray(np.uint8(diff)).resize((4, 4), Image.BOX)
        broad = np.asarray(Image.fromarray(np.pad(np.asarray(small), ((4, 4), (4, 4), (0, 0)), mode="wrap")).resize((SIZE * 3, SIZE * 3), Image.BICUBIC), dtype=np.float32)[SIZE:2 * SIZE, SIZE:2 * SIZE]
        mean = diff.mean(axis=(0, 1))
        even = diff * (0.35 + 0.65 * mean / np.maximum(broad, 8))
        even /= even.mean(axis=(0, 1))
        if k >= GROUND:  # moss and grass hold hardly any blue, so its share would swing wildly
            light = np.maximum(even @ np.array([0.3, 0.6, 0.1], dtype=np.float32), 0.01)
            even = light[..., None] * (1 + 0.3 * np.clip(even / light[..., None] - 1, -0.3, 0.3))
        colour[at] = 128 * even
        relief[at] = np.dstack((normal[..., 0], normal[..., 1], open_[..., 0]))
        print(k, scan, "mean", [round(float(v) / 255, 2) for v in mean])
    here = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../web/src/lib/render/scans")
    os.makedirs(here, exist_ok=True)
    for name, pixels, quality in (("colour", colour, 78), ("relief", relief, 76)):
        out = io.BytesIO()
        Image.fromarray(np.uint8(np.clip(pixels, 0, 255))).save(out, "webp", quality=quality, method=6)
        with open(os.path.join(here, name + ".webp"), "wb") as f:
            f.write(out.getvalue())
        print(name, len(out.getvalue()) // 1024, "KB")


main()
