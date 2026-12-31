"""Where the camera stands, and how a place on the picture becomes a place in the room.

One unit is 10 cm. x goes right, y goes away from us, z goes up. The desk top is z = 0
and the glass of the monitor is the plane y = 0.

The camera looks straight ahead (no tilt) and the lens is moved down instead. So every
flat thing that faces us stays an exact rectangle on the picture: the glass, the phone
and the disk labels. That is what lets a real web page lie on them.
"""
import json
import pathlib

W, H = 1440, 900          # the picture, in page pixels at scale 1
F = 2720.0                # focal length in the same pixels
PX, PY = 720.0, 103.0     # where the lens axis meets the picture
EYE = (0.0, -16.0, 3.9)
LENS_MM = 36.0 * F / W
SHIFT_Y = (PY - H / 2) / W

# The two screens, in picture pixels: x, y, width, height, corner radius.
GLASS = (186, 162, 680, 450, 20)
PROGRAM = (206, 187, 640, 400, 0)
PHONE = (893, 71, 352, 680, 38)
PHONE_D = 8.5             # distance from the eye to the phone's screen
GLASS_D = 16.0


def world(px, py, d):
    """The point that shows at (px, py) and stands d away from the eye."""
    return ((px - PX) * d / F + EYE[0], d + EYE[1], EYE[2] - (py - PY) * d / F)


def pixel(x, y, z):
    d = y - EYE[1]
    return (PX + F * (x - EYE[0]) / d, PY + F * (EYE[2] - z) / d)


def per_unit(d):
    """Picture pixels for one unit at distance d."""
    return F / d


def frame(w, h):
    """How the picture lies in a window of w x h: scale, and the picture point at the top left.

    Letters of the old program are 8 px wide at scale 1, so the scale never goes under .95,
    where 640 px still fits on the glass. It never cuts the phone or the monitor in height
    until the window is lower than 700 px. The same rule is in apps/web/src/look/room/places.ts.
    """
    s = max(w / W, h / H)
    s = min(s, h / 730)
    s = max(s, 0.95)
    vw, vh = w / s, h / s
    if w < 1100:
        # one screen only: the monitor in the middle, the form goes under it
        x0 = GLASS[0] + GLASS[2] / 2 - vw / 2
        x0 = min(max(x0, 0), max(0, W - vw))
    else:
        x0 = (W - vw) * (0.2 if vw < W else 0.5)
    y0 = min(max(H - vh, 0), 28) if vh < H else (H - vh) / 2
    return s, x0, y0


def place(rect, w, h):
    s, x0, y0 = frame(w, h)
    x, y, rw, rh, r = rect
    box = {"x": (x - x0) * s, "y": (y - y0) * s, "width": rw * s, "height": rh * s, "radius": r * s}
    return {k: round(v, 3) for k, v in box.items()}


def write_places(path, things):
    """places.json: the camera, every named place on the picture, and both screens at three sizes."""
    sizes = {}
    for w, h in ((1440, 900), (1280, 720), (1024, 768)):
        s, x0, y0 = frame(w, h)
        phone = place(PHONE, w, h)
        sizes[f"{w}x{h}"] = {
            "scale": round(s, 5), "left": round(x0, 3), "top": round(y0, 3),
            "glass": place(GLASS, w, h), "program": place(PROGRAM, w, h), "phone": phone,
            "wholePhone": phone["x"] >= 0 and phone["x"] + phone["width"] <= w and phone["y"] + phone["height"] <= h,
        }
    data = {
        "picture": {"width": W, "height": H},
        "camera": {"focal": F, "axisX": PX, "axisY": PY, "eye": list(EYE), "glassDistance": GLASS_D, "phoneDistance": PHONE_D},
        "glass": dict(zip(("x", "y", "width", "height", "radius"), GLASS)),
        "program": dict(zip(("x", "y", "width", "height", "radius"), PROGRAM)),
        "phone": dict(zip(("x", "y", "width", "height", "radius"), PHONE)),
        "things": things,
        "sizes": sizes,
    }
    pathlib.Path(path).write_text(json.dumps(data, indent=1) + "\n")
