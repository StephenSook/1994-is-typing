"""Where the camera stands, and how a place on the picture becomes a place in the room.

One unit is 10 cm. x goes right, y goes away from us, z goes up. The desk top is z = 0
and the glass of the monitor is the plane y = 0.

The camera looks straight ahead (no tilt) and the lens is moved down instead. So every
flat thing that faces us stays an exact rectangle on the picture: the glass, the phone
and the disk labels. That is what lets a real web page lie on them.
"""
import json
import pathlib

# Places are counted in page pixels at scale 1, from the top left of a 1440 x 900 window.
# The picture itself is bigger on every side, so a large window shows more of the room.
PLATE = (-400, -180, 2240, 1260)        # x, y, width, height
W, H = PLATE[2], PLATE[3]
F = 2720.0                # focal length in the same pixels
PX, PY = 720.0, 103.0     # where the lens axis meets the picture
EYE = (0.0, -16.0, 3.9)
LENS_MM = 36.0 * F / W
SHIFT_X = (PLATE[0] + W / 2 - PX) / W
SHIFT_Y = (PY - PLATE[1] - H / 2) / W

# The two screens: x, y, width, height, corner radius.
GLASS = (186, 162, 680, 450, 20)
PROGRAM = (206, 187, 640, 400, 0)
PHONE = (893, 62, 354, 692, 38)
PHONE_D = 8.5             # distance from the eye to the phone's screen
GLASS_D = 16.0

# Things the page writes on or lays buttons over.
PAPER = (132, 24, 430, 104)     # the strip of printer paper with the name. The cat sleeps before its right end
NAME = (150, 38, 350, 76)       # the free part of it, for the words
TAPES = (190, 610, 310, 44)     # under the glass, for the four taped buttons


def world(px, py, d):
    """The point that shows at (px, py) and stands d away from the eye."""
    return ((px - PX) * d / F + EYE[0], d + EYE[1], EYE[2] - (py - PY) * d / F)


def pixel(x, y, z):
    d = y - EYE[1]
    return (PX + F * (x - EYE[0]) / d, PY + F * (EYE[2] - z) / d)


def per_unit(d):
    """Picture pixels for one unit at distance d."""
    return F / d


STEPS = (3, 2, 1.5, 1)    # letters of 8 x 16, 12 x 24, 16 x 32 and 24 x 48: never a letter of 10.7
NEEDS = (1280, 772)       # what must stay in view: name, cat, both screens, keys and spike
TWO_SCREENS_FROM = 1100


PHONE_UNTIL = 768
PHONE_CUT = (124, 0, 760, 870)           # the part of the picture that art/build.sh cuts for phones


def clamp(v, low, high):
    return min(max(v, low), high)


def frame(w, h):
    """How the picture lies in a window of w x h: scale, and the place at the window's top left.

    The same rule is in apps/web/src/look/room/places.ts and, for the first paint, in room.css.
    """
    if w < PHONE_UNTIL:       # a phone: its own cut, with the name, the cat, the whole monitor and the keys
        return w / PHONE_CUT[2], PHONE_CUT[0], PHONE_CUT[1]
    s = next((k for k in STEPS if w / k >= NEEDS[0] and h / k >= NEEDS[1]), None)
    if s is None:           # a small window: a little smaller, but 640 pixels still fit on the glass
        s = clamp(min(h / NEEDS[1], w / 1120), .945, 1)
    s = max(s, w / PLATE[2], h / PLATE[3])
    vw, vh = w / s, h / s
    right, bottom = PLATE[0] + PLATE[2], PLATE[1] + PLATE[3]
    if w < TWO_SCREENS_FROM:
        x0 = GLASS[0] + GLASS[2] / 2 - vw / 2            # one screen only: the monitor in the middle
        y0 = clamp(GLASS[1] + GLASS[3] / 2 - vh / 2, PLATE[1], 10)
    else:
        x0 = max(702 - vw / 2, 1404 - vw)                # both screens in the middle, but never lose the spike
        x0 = clamp(x0, PLATE[0], 140)
        y0 = clamp(447 - vh / 2, PLATE[1], 10)
    return s, min(x0, right - vw), min(y0, bottom - vh)


def place(rect, w, h):
    s, x0, y0 = frame(w, h)
    x, y, rw, rh, r = rect
    box = {"x": (x - x0) * s, "y": (y - y0) * s, "width": rw * s, "height": rh * s, "radius": r * s}
    return {k: round(v, 3) for k, v in box.items()}


def write_places(path, things):
    """places.json: the camera, every named place on the picture, and both screens at three sizes."""
    sizes = {}
    for w, h in ((1280, 800), (1440, 900), (1920, 1080), (2560, 1440), (1280, 720), (1024, 768), (390, 446)):
        s, x0, y0 = frame(w, h)
        phone = place(PHONE, w, h)
        sizes[f"{w}x{h}"] = {
            "scale": round(s, 5), "left": round(x0, 3), "top": round(y0, 3),
            "glass": place(GLASS, w, h), "program": place(PROGRAM, w, h), "phone": phone,
        }
    names = ("x", "y", "width", "height", "radius")
    data = {
        "picture": dict(zip(names, PLATE)),
        "camera": {"focal": F, "axisX": PX, "axisY": PY, "eye": list(EYE), "glassDistance": GLASS_D, "phoneDistance": PHONE_D},
        "glass": dict(zip(names, GLASS)),
        "program": dict(zip(names, PROGRAM)),
        "phone": dict(zip(names, PHONE)),
        "name": dict(zip(names, NAME)),
        "tapes": dict(zip(names, TAPES)),
        "things": things,
        "sizes": sizes,
    }
    pathlib.Path(path).write_text(json.dumps(data, indent=1) + "\n")
