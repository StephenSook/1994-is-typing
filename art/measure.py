"""Writes the brightness along a few lines of the packed picture, for apps/web/test/room/places.test.ts.

The test finds the edges of both screens on these lines and compares them with places.json, so the
numbers and the picture cannot drift apart. Needs ImageMagick.   python3 art/measure.py
"""
import hashlib
import json
import pathlib
import subprocess

here = pathlib.Path(__file__).resolve().parent.parent
picture = here / "apps/web/public/room/room-day-2240.webp"
places = json.loads((here / "apps/web/public/room/places.json").read_text())
ox, oy = places["picture"]["x"], places["picture"]["y"]


def line(x, y, w, h):
    """Mean brightness over a thin band, 0 to 255. The band is in points of the room."""
    size = f"{w}x{h}+{x - ox}+{y - oy}"
    out = f"{w}x1!" if w > h else f"1x{h}!"
    raw = subprocess.run(["magick", str(picture), "-crop", size, "+repage", "-colorspace", "Gray", "-scale", out, "-depth", "8", "gray:-"], check=True, capture_output=True).stdout
    return list(raw)


def middle(name):
    b = places[name]
    return round(b["x"] + b["width"] / 2), round(b["y"] + b["height"] / 2)


_, gy = middle("glass")
gx, _ = middle("glass")
px, py = middle("phone")
found = {
    "from": hashlib.sha256(picture.read_bytes()).hexdigest(),
    "x": ox, "y": oy,
    "across": {"at": gy, "values": line(ox, gy - 2, places["picture"]["width"], 4)},
    "downGlass": {"at": gx, "values": line(gx - 2, oy, 4, places["picture"]["height"])},
    "downPhone": {"at": px, "values": line(px - 2, oy, 4, places["picture"]["height"])},
}
out = here / "apps/web/test/room/lines.json"
out.write_text(json.dumps(found, separators=(",", ":")) + "\n")
print(out.name, out.stat().st_size)
