"""Every object in the room except the cat. Places come from view.py, so what we draw is
where the page expects it. Each function returns the objects it made; `move` names the ones
that the live room moves by themselves."""
import math
import random

import bpy
from mathutils import Vector

import mats
from ink import Sheet
from shape import bend, block, card, facing, flat_uv, join, loft, lying, mesh, tube, turned
from view import EYE, F, GLASS, PAPER, PHONE, PHONE_D, PX, PY, world

INK = (.09, .10, .20)
BLACK = (.05, .045, .05)
MOVES = {}          # name in the live room -> object


def px_x(px, d):
    return (px - PX) * d / F


def px_z(py, d):
    return EYE[2] - (py - PY) * d / F


def move(name, o):
    o.name = name
    MOVES[name] = o
    return o


class Look:
    """All materials, made once."""

    def __init__(self):
        self.beige = mats.plastic("beige", (.58, .505, .375), (.60, .43, .22))
        self.beige2 = mats.plastic("beige2", (.43, .375, .285), (.45, .33, .18))
        self.smoke = mats.plastic("smoke", (.105, .095, .085), (.10, .085, .065), rough=.5, dirt_amount=.4)
        self.black = mats.flat("black", (.012, .012, .013), .42)
        self.hole = mats.flat("hole", (.004, .004, .004), .9, 0)
        self.rubber = mats.flat("rubber", (.022, .021, .021), .62, .35)
        self.steel = mats.metal("steel")
        self.brass = mats.metal("brass", (.72, .50, .22), .2, .3)
        self.key = mats.plastic("key", (.66, .60, .475), (.66, .52, .32), rough=.38, dirt_amount=.5)
        self.keydark = mats.plastic("keydark", (.35, .315, .25), (.37, .30, .19), rough=.4, dirt_amount=.5)
        self.keynew = mats.plastic("keynew", (.80, .79, .75), (.78, .76, .70), rough=.3, dirt_amount=.2)
        self.green = mats.paint("green", (.018, .105, .070), chips=.8, rough=.24, coat=.55)
        self.cream = mats.paint("cream", (.78, .70, .54), chips=.3, rough=.4)
        self.cabinet = mats.paint("cabinet", (.155, .185, .155), chips=.9, rough=.42, coat=.15)
        self.wood = mats.paint("wood", (.40, .24, .115), (.55, .38, .22), .5, .55, .1)
        self.led = mats.flat("led", (.035, .060, .038), .25, .5)          # out: the page lights it when the machine runs
        self.amber = mats.glow("amber", (1, .25, .02), 1.5)
        self.enamel = mats.flat("enamel", (.105, .075, .040), .4, .3)     # dark for its white, because the bulb is so near
        self.bulb = mats.glow("bulb", (1, .70, .36), 30)
        self.phone = mats.flat("phone_body", (.018, .019, .022), .18, .5, Coat_Weight=.8)


# ---------------------------------------------------------------- bench and wall

def bench(look):
    s = Sheet(2048, 1024, (0, 0, 0))
    rnd = random.Random(7)
    # u runs over x -5.5..5.5, v over y -4.5..6.5 (front edge at the bottom)
    def at(x, y):
        return ((x + 5.5) / 11 * s.w, (y + 4.5) / 11 * s.h)
    for x, y, n, spread in ((-1.2, -2.7, 420, 2.1), (-3.6, -1.6, 90, .7), (3.6, -1.7, 160, .9)):
        for _ in range(n):
            a, b = at(rnd.gauss(x, spread), rnd.gauss(y, .42))
            s.stroke([(a, b), (a + rnd.uniform(-60, 60), b + rnd.uniform(-3, 3))], rnd.uniform(5, 26), (1, 0, 0), .045)
    for _ in range(170):
        a, b = at(rnd.uniform(-5, 5), rnd.uniform(-3, 2))
        ang, ln = rnd.gauss(0, .5), rnd.uniform(8, 120)
        s.stroke([(a, b), (a + ln * math.cos(ang), b + ln * .5 * math.sin(ang))], rnd.uniform(.7, 1.7), (0, 0, 1), rnd.uniform(.2, .8))
    for x, y, r, st in ((3.05, -1.95, .42, .75), (3.35, -1.72, .42, .5), (-4.35, -1.1, .40, .5)):
        a, b = at(x, y)
        s.ring(a, b * 1.0, r / 11 * s.w, 5, (0, 1, 0), st, uneven=1.0, seed=int(x * 10))
    for _ in range(26):
        a, b = at(rnd.uniform(-5, 5), rnd.uniform(-2.6, 1))
        s.stroke([(a, b), (a + rnd.uniform(-3, 3), b)], rnd.uniform(3, 12), (0, 1, 0), rnd.uniform(.2, .7))
    img = s.image("bench_marks")
    img.colorspace_settings.name = "Non-Color"
    top = block("bench", (24, 12.5, .5), (0, .25, -.25), mats.bench(img), .03, 2)
    flat_uv(top, 0, 1, (-5.5, -4.5, 5.5, 6.5))
    return [top]


def wall(look):
    y, x0, x1, z0, z1 = 6.2, -11.5, 11.5, -2.0, 8.0
    s = Sheet(1840, 800, (0, 0, 0))
    def at(px, py):
        d = y - EYE[1]
        return ((px_x(px, d) - x0) / (x1 - x0) * s.w, (px_z(py, d) - z0) / (z1 - z0) * s.h)
    # the pale place of a calendar that hung here for years, and its nail
    a, b = at(1500, 212)
    c, d = at(1622, 42)
    s.box(a, b, c, d, (1, 0, 0), .85)
    m = at(1561, 34)
    s.stroke([m, (m[0], m[1] + 1)], 5, (0, 1, 0), 1)
    # yellow tape corners that stayed
    img = s.image("wall_marks")
    img.colorspace_settings.name = "Non-Color"
    w = card("wall", ((x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)), mats.wall(img))
    return [w]


# ---------------------------------------------------------------- the old computer

def monitor(look):
    d = 15.9
    w, h = 752 * d / F, 518 * d / F
    cx, cz = px_x(526, d), px_z(393, d)
    gx, gz = px_x(GLASS[0] + GLASS[2] / 2, 16), px_z(GLASS[1] + GLASS[3] / 2, 16)
    gw, gh = GLASS[2] * 16 / F, GLASS[3] * 16 / F
    top = cz + h / 2
    rings = []
    def back(y, kw, kh, r, drop=0.0):
        hh = h * kh
        rings.append(facing(cx, top - .05 - drop - hh / 2, w * kw, hh, r, y, 9))
    back(3.5, .60, .60, .25, .42)
    back(3.42, .64, .64, .28, .36)
    back(2.55, .86, .84, .22, .02)
    back(.62, .955, .955, .14, 0)
    rings.append(facing(cx, cz, w - .13, h - .13, .13, .60, 9))
    rings.append(facing(cx, cz, w - .13, h - .13, .13, .54, 9))
    rings.append(facing(cx, cz, w, h, .15, .52, 9))
    rings.append(facing(cx, cz, w, h, .15, -.02, 9))
    rings.append(facing(cx, cz, w - .025, h - .025, .145, -.07, 9))
    rings.append(facing(cx, cz, w - .09, h - .09, .13, -.10, 9))
    ox, oz = gw + .19, gh + .15
    rings.append(facing(gx, gz, ox, oz, .20, -.10, 9))
    body = loft("monitor", rings, look.beige, cap1=False)
    lip = loft("lip", [facing(gx, gz, ox, oz, .20, -.10, 9), facing(gx, gz, ox - .03, oz - .03, .19, -.09, 9),
                       facing(gx, gz, gw + .015, gh + .015, .135, .0, 9), facing(gx, gz, gw - .01, gh - .01, .125, .035, 9)], look.smoke, cap0=False, cap1=False, inside=True)
    glass = mats.Mat("glass")
    glass.set(Base_Color=(.006, .010, .011), Roughness=.13, Specular_IOR_Level=.32, Coat_Weight=.25, Coat_Roughness=.05)
    rings = []
    for k in (1.0, .85, .6, .3, .02):
        rings.append(facing(gx, gz, gw * k + .01, gh * k + .01, .13 * k + .02, .02 - .045 * (1 - k * k), 9))
    tube_glass = loft("glass", rings, glass.m, cap0=False, smooth=80)
    # chin: three flat buttons and a light, no knobs
    zc = px_z(633, d)
    bits = []
    for i in range(3):
        bits.append(block("btn", (.19, .06, .075), (px_x(700 + i * 44, d), -.115, zc), look.beige2, .018))
    bits.append(block("lampseat", (.12, .04, .07), (px_x(846, d), -.105, zc), look.smoke, .012))
    led = block("led_monitor", (.07, .03, .035), (px_x(846, d), -.125, zc), look.led, .008)
    foot = loft("foot", [lying(cx, 1.6, 2.4, 2.4, .5, .66, 9), lying(cx, 1.6, 2.7, 2.7, .55, .70, 9), lying(cx, 1.55, 2.9, 2.9, .6, .76, 9)], look.beige2)
    return [body, lip, tube_glass, foot, *bits, led]


def computer(look):
    d = 15.8
    x0, x1 = px_x(146, d), px_x(906, d)
    cx, w, h = (x0 + x1) / 2, x1 - x0, px_z(662, d)
    y0 = -.2
    parts = [loft("case", [lying(cx, 1.75, w - .10, 3.7, .06, .0), lying(cx, 1.75, w - .03, 3.76, .08, .03), lying(cx, 1.75, w - .03, 3.76, .08, h - .05),
                           lying(cx, 1.75, w - .08, 3.70, .07, h - .012), lying(cx, 1.75, w - .16, 3.62, .06, h)], look.beige)]
    # front plate, a finger wide in front of the metal box
    parts.append(loft("plate", [facing(cx, h / 2, w - .1, h - .06, .05, .02), facing(cx, h / 2, w, h, .06, -.0), facing(cx, h / 2, w, h, .06, -.15),
                                facing(cx, h / 2, w - .02, h - .02, .055, -.185), facing(cx, h / 2, w - .07, h - .07, .045, -.2)], look.beige))
    def P(px, py):
        return px_x(px, d), px_z(py, d)
    def bay(px, py, pw, ph, mat, deep=.03, r=.02):
        x, z = P(px + pw / 2, py + ph / 2)
        return block("bay", (pw * d / F, deep * 2, ph * d / F), (x, y0, z), mat, r)
    parts += [bay(612, 676, 178, 34, look.beige2), bay(620, 684, 148, 9, look.hole, .034, .004), bay(766, 694, 16, 9, look.beige, .055, .006)]
    parts += [bay(612, 716, 178, 38, look.beige2), bay(618, 733, 166, 4, look.hole, .034, .003), bay(694, 727, 12, 16, look.beige, .06, .008)]
    for i in range(8):
        parts.append(bay(172, 684 + i * 8.5, 150, 3.4, look.hole, .012, .003))
    parts += [bay(520, 684, 34, 22, look.beige2, .045, .01), bay(520, 719, 13, 13, look.smoke, .02, .01)]
    leds = [bay(570, 688, 11, 6, look.led, .03, .004), bay(622, 699, 9, 5, look.led, .036, .003)]
    leds[0].name, leds[1].name = "led_power", "led_disk"
    parts.append(bay(570, 702, 11, 6, look.smoke, .025, .004))
    # inventory sticker, half scraped off
    s = Sheet(256, 96, (.86, .84, .76))
    s.box(0, 74, 256, 96, (.55, .16, .12))
    s.write("ITEM 0417", 22, 20, 34, 5, (.12, .11, .12), seed=3)
    s.specks(60, (.86, .84, .76), (4, 12), .9, 4)
    x, z = P(808, 736)
    tag = card("tag", ((x, y0 - .004, z), (x + .42, y0 - .004, z + .006), (x + .418, y0 - .004, z + .166), (x - .002, y0 - .004, z + .16)), mats.sheet("tag", s.image("tag"), .5))
    return [*parts, tag, *leds]


def sticky(look):
    s = Sheet(512, 512, (.97, .80, .24))
    s.box(0, 440, 512, 512, (.92, .73, .18), .6)
    s.blotch(150, .22, (.80, .58, .10), 2)
    for i, (t, x) in enumerate((("DO NOT", 52), ("TURN", 104), ("OFF", 134))):
        s.write(t, x, 322 - i * 132, 86, 17, INK, .10, .10, 5 + i, dry=.12)
    s.stroke([(120, 40), (250, 30), (392, 46)], 13, INK, .95, .1)
    d = 15.55
    x0, x1, z1, z0 = px_x(352, d), px_x(440, d), px_z(668, d), px_z(754, d)
    y = -.225
    def lift(u, v):
        return Vector((0, -.16 * (1 - v) ** 2.2 - .02 * u * (1 - v), .012 * (1 - v)))
    o = card("note", ((x0 + .02, y, z0), (x1 + .02, y, z0 + .02), (x1, y, z1 + .012), (x0, y, z1)), mats.sheet("note", s.image("note"), .8, dirt=.12), n=6, lift=lift)
    return [move("note", o)]


# ---------------------------------------------------------------- keyboard

ROWS = [
    [("ESC", 1, 1), (None, .5, 0), ("F1", 1, 1), ("F2", 1, 1), ("F3", 1, 1), ("F4", 1, 1), (None, .5, 0), ("F5", 1, 0), ("F6", 1, 0), ("F7", 1, 0), ("F8", 1, 0), (None, .5, 0), ("F9", 1, 1), ("F10", 1, 1), ("F11", 1, 1), ("F12", 1, 1)],
    [(c, 1, 0) for c in "'1234567890-="] + [("<-", 2, 1)],
    [("TAB", 1.5, 1)] + [(c, 1, 0) for c in "QWERTYUIOP[]"] + [("*", 1.5, 1)],
    [("CAPS", 1.75, 1)] + [(c, 1, 0) for c in "ASDFGHJKL;'"] + [("ENTER", 2.25, 1)],
    [("SHIFT", 2.25, 1)] + [(c, 1, 0) for c in "ZXCVBNM,./"] + [("SHIFT", 2.75, 1)],
    [("CTRL", 1.5, 1), (None, 1, 0), ("ALT", 1.5, 1), ("", 7, 0), ("ALT", 1.5, 1), (None, 1, 0), ("CTRL", 1.5, 1)],
]
PAD = [None, "789", "456", "123", "0.+", None]
KEYS = {}           # name of a key -> the outline of its top, in the order of their numbers
SPELLED = {"ESC": "Esc", "'": "`", "<-": "Bs", "TAB": "Tab", "*": "\\", "CAPS": "Caps", "ENTER": "Enter", "SHIFT": "Shift", "CTRL": "Ctrl", "ALT": "Alt", "": "Space"}


def key_name(label, pad, seen):
    """The names the page uses: what is printed on the key, N for the number block, R for the second of a pair."""
    if pad:
        return "N" + label
    seen[label] = seen.get(label, 0) + 1
    if label == "'" and seen[label] == 2:
        return "'"
    name = SPELLED.get(label, label)
    return "R" + name if seen[label] == 2 else name


def keyboard(look):
    x0, x1, yb, yf = -3.07, .665, -1.0, -2.5
    slope = .115
    def top(y):
        return .125 + (y - yf) * slope
    cx = (x0 + x1) / 2
    base = [loft("kb", [
        lying(cx, (yb + yf) / 2, x1 - x0 - .06, yb - yf - .06, .06, 0),
        lying(cx, (yb + yf) / 2, x1 - x0, yb - yf, .09, .035),
        [(x, y, top(y) - .03) for x, y, _ in lying(cx, (yb + yf) / 2, x1 - x0, yb - yf, .09, 0)],
        [(x, y, top(y)) for x, y, _ in lying(cx, (yb + yf) / 2, x1 - x0 - .06, yb - yf - .06, .07, 0)],
        [(x, y, top(y)) for x, y, _ in lying(cx, (yb + yf) / 2 - .0, x1 - x0 - .16, yb - yf - .18, .05, 0)],
        [(x, y, top(y) - .05) for x, y, _ in lying(cx, (yb + yf) / 2 - .0, x1 - x0 - .19, yb - yf - .21, .05, 0)],
    ], look.beige)]
    u = .1905
    left, first = x0 + .105, yb - .125
    legends = Sheet(2048, 832, (1, 1, 1))
    sx, sy = legends.w / (x1 - x0), legends.h / (yb - yf)
    keys = {"key": [], "keydark": [], "keynew": []}
    names, tops, seen_labels = [], [], {}
    rnd = random.Random(11)
    def one(label, x, y, wide, kind, pad=False):
        w, h, z = wide * u - .018, u - .018, top(y) - .035
        lean = Vector((0, 0, 0))
        rings = []
        for k, (inset, up, r) in enumerate(((0, 0, .02), (.012, .055, .022), (.030, .108, .026), (.037, .117, .026))):
            rings.append([(px, py, z + up + (py - y) * slope) for px, py, _ in lying(x, y + .004 * k, w - 2 * inset, h - 2 * inset, r, 0, 2)])
        o = loft("k", rings, None, cap0=False, smooth=50)
        keys[kind].append(o)
        names.append(key_name(label, pad, seen_labels))
        tops.append([tuple(v) for v in rings[-1]])
        o.data.attributes.new("key", "INT", "POINT").data.foreach_set("value", [len(names)] * len(o.data.vertices))
        if label:
            size = 21 if len(label) == 1 else 13
            lx, ly = (x - w / 2 + .043 - x0) * sx, (y + h / 2 - .052 - yf) * sy - size
            fade = .35 if label in "EASTNOR" and len(label) == 1 else .9
            ink = (.13, .11, .10) if kind != "keydark" else (.10, .085, .07)
            legends.write(label, lx, ly, size, 3.1 if len(label) == 1 else 2.3, ink, strength=fade, seed=ord(label[0]))
    for r, row in enumerate(ROWS):
        x, y = left, first - r * u - (.045 if r else 0)
        for label, wide, dark in row:
            if label is not None:
                kind = "keydark" if dark else "key"
                if label == "K":
                    kind = "keynew"       # one key came from another keyboard
                one(label, x + wide * u / 2, y, wide, kind)
            x += wide * u
        if PAD[r]:
            for i, c in enumerate(PAD[r]):
                one(c, left + (15.32 + i + .5) * u, y, 1, "keydark" if c == "+" else "key", True)
    img = legends.image("legends")
    out = []
    for kind, made in keys.items():
        o = join(kind, made)
        flat_uv(o, 0, 1, (x0, yf, x1, yb))
        src = {"key": ((.66, .60, .475), (.66, .50, .29)), "keydark": ((.35, .315, .25), (.37, .30, .19)), "keynew": ((.80, .79, .75), (.78, .76, .70))}[kind]
        m = mats.plastic(kind + "_l", *src, rough=.36, dirt_amount=.55)
        n, l = m.node_tree.nodes, m.node_tree.links
        old = n["Principled BSDF"].inputs["Base Color"].links[0].from_socket
        t, mul = n.new("ShaderNodeTexImage"), n.new("ShaderNodeMix")
        t.image, t.interpolation = img, "Cubic"
        mul.data_type, mul.blend_type = "RGBA", "MULTIPLY"
        mul.inputs[0].default_value = 1
        l.new(old, mul.inputs[6]); l.new(t.outputs[0], mul.inputs[7]); l.new(mul.outputs[2], n["Principled BSDF"].inputs["Base Color"])
        o.data.materials.clear()
        o.data.materials.append(m)
        out.append(o)
    out = [move("keys", join("keys", out))]
    KEYS.update(zip(names, tops))
    lights = [block("kl", (.05, .03, .012), (left + (15.5 + i) * u, first - .02, top(first) + .002), look.led if i == 1 else look.smoke, .004, 1) for i in range(3)]
    lights[1].name = "led_keys"
    cord = tube("cord", [(-.4, -.98, .16), (-.35, -.75, .10), (-.1, -.55, .035), (.55, -.40, .03), (1.25, -.1, .03), (1.5, .9, .03)], .032, look.beige2, 6, 5)
    return [*base, *out, *lights, cord]


# ---------------------------------------------------------------- phone, its stand, and the disk drawer under it

CAB = {"d0": 8.15, "d1": 9.45, "x0": .441, "x1": 1.705}


def phone(look):
    px, py, pw, ph, pr = PHONE
    s = PHONE_D / F
    cx, cz = px_x(px + pw / 2, PHONE_D), px_z(py + ph / 2, PHONE_D)
    w, h, r = (pw + 16) * s, (ph + 16) * s, (pr + 8) * s
    y = PHONE_D + EYE[1]
    body = loft("phone", [facing(cx, cz, w - .035, h - .035, r - .015, y + .235, 8), facing(cx, cz, w - .008, h - .008, r, y + .222, 8), facing(cx, cz, w, h, r, y + .19, 8),
                          facing(cx, cz, w, h, r, y + .045, 8), facing(cx, cz, w - .008, h - .008, r, y + .013, 8), facing(cx, cz, w - .03, h - .03, r - .012, y, 8)], look.phone, smooth=50)
    side = block("side", (.012, .05, .30), (cx + w / 2 + .002, y + .115, cz + .55), look.phone, .005)
    face = mats.glow("phone_light", (.93, .925, .90), 1.0)
    screen = loft("phone_screen", [facing(cx, cz, pw * s, ph * s, pr * s, y - .002, 8), facing(cx, cz, pw * s * .5, ph * s * .5, pr * s * .5, y - .002, 8)], face, cap0=False, smooth=0)
    return [body, side, screen], (cx, y, cz - h / 2)


def cabinet(look, stand):
    y0, y1, x0, x1 = CAB["d0"] + EYE[1], CAB["d1"] + EYE[1], CAB["x0"], CAB["x1"]
    cx, base, topz = (x0 + x1) / 2, stand[2], stand[2] - .062
    out = []
    # an open steel box: sides, back, top with a rolled edge, and a dark inside
    t = .045
    front = topz - .075
    out.append(block("cab_top", (x1 - x0, y1 - y0, .06), (cx, (y0 + y1) / 2, topz - .03), look.cabinet, .02, 3))
    for x in (x0 + t / 2, x1 - t / 2):
        out.append(block("cab_side", (t, y1 - y0 - .01, 1.8), (x, (y0 + y1) / 2, topz - .95), look.cabinet, .012))
    out.append(block("cab_back", (x1 - x0, t, 1.8), (cx, y1 - t / 2, topz - .95), look.cabinet, .012))
    out.append(block("cab_floor", (x1 - x0 - .05, y1 - y0 - .05, .03), (cx, (y0 + y1) / 2, front - 1.09), look.hole, .005))
    # the phone's stand: a scrap of wood with a saw cut
    lip = [(-.0, 0), (.0, .068), (.105, .068), (.105, .012), (.365, .012), (.365, .115), (.52, .115), (.52, 0)]
    yb = stand[1] - .13
    prof = [(yb + a, topz + b) for a, b in lip]
    n = len(prof)
    xs = (stand[0] - .50, stand[0] + .50)
    verts = [(x, a, b) for x in xs for a, b in prof]
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
    from shape import outward
    wood = outward(mesh("stand", verts, faces, look.wood, 0))
    bev = wood.modifiers.new("b", "BEVEL")
    bev.width, bev.segments = .008, 1
    out.append(wood)
    # the drawer, one piece that slides towards us
    w, h = x1 - x0 - .10, 1.06
    fz = front - h / 2
    parts = [block("face", (w, .055, h), (cx, y0 + .012, fz), look.cabinet, .02, 3)]
    deep = y1 - y0 - .16
    for x in (cx - w / 2 + .04, cx + w / 2 - .04):
        parts.append(block("ds", (.022, deep, h - .12), (x, y0 + deep / 2, fz - .03), look.cabinet, .005, 1))
    parts.append(block("db", (w - .08, deep, .02), (cx, y0 + deep / 2, fz - h / 2 + .03), look.cabinet, .004, 1))
    s = Sheet(512, 128, (.90, .86, .74))
    s.blotch(90, .25, (.62, .46, .24), 5)
    s.write("OLD COPIES", 256, 34, 58, 9.5, INK, .08, .06, 8, centre=True, dry=.1)
    lw, lh, lz = .56, .115, front - .105
    ly = y0 - .02
    parts.append(card("dl", ((cx - lw / 2, ly, lz - lh / 2), (cx + lw / 2, ly, lz - lh / 2), (cx + lw / 2, ly, lz + lh / 2), (cx - lw / 2, ly, lz + lh / 2)), mats.sheet("dl", s.image("dl"), .7)))
    for dx, dz, a, b in ((0, lh / 2, lw + .05, .022), (0, -lh / 2, lw + .05, .022), (-lw / 2, 0, .022, lh), (lw / 2, 0, .022, lh)):
        parts.append(block("lf", (a, .03, b), (cx + dx, ly - .004, lz + dz), look.brass, .006, 1))
    parts.append(block("pull", (.40, .075, .045), (cx, ly - .035, lz - .092), look.brass, .02, 3))
    # copies of the shop's files on disks. One of them matters
    notes = ["DO NOT LOSE", "", "", ""]
    colours = [(.15, .16, .19), (.10, .22, .42), (.17, .17, .17), (.40, .10, .09)]
    for i, c in enumerate(colours):
        parts.append(disk(look, (cx - .03 + .03 * (i % 2), y0 + .16 + i * .17, fz - h / 2 + .08), .86, c, notes[i], .10, f"copy{i}"))
    out.append(move("drawer", join("drawer", parts)))
    return out


# ---------------------------------------------------------------- disks and their rack

def disk(look, at, size, colour, text, lean, name, paper=(.92, .90, .83), band=None):
    """A 3.5 inch disk standing on its edge, label up. `at` is the middle of its lower edge."""
    m = mats.plastic("disk_" + name, colour, tuple(c * .8 for c in colour), rough=.42, dirt_amount=.3)
    s = Sheet(420, 300, paper)
    if band:
        s.box(0, 272, 420, 300, band)
    s.blotch(110, .22, (.66, .52, .30), len(name) + 3)
    for i in range(3):
        s.box(22, 52 + i * 46, 398, 54 + i * 46, (.55, .62, .72), .6)
    if text:
        s.write(text, 210, 204, 44, 9, (.62, .08, .07), .10, .05, 4, centre=True)
    x, y, z = at
    k = size / .9
    th = .045
    parts = [block("d", (size, th, size), (x, y, z + size / 2), m, .012, 1)]
    lw, lh = .72 * k, .56 * k
    lz = z + size - .03 * k - lh
    f = y - th / 2 - .003
    parts.append(card("l", ((x - lw / 2, f, lz), (x + lw / 2, f, lz), (x + lw / 2, f, lz + lh), (x - lw / 2, f, lz + lh)), mats.sheet("lab_" + name, s.image("lab_" + name), .75, dirt=.2)))
    parts.append(block("sh", (.50 * k, th + .012, .25 * k), (x + .04 * k, y, z + .125 * k), look.steel, .006, 1))
    o = join("disk_" + name, parts)
    if lean:
        from mathutils import Matrix
        o.data.transform(Matrix.Translation((x, y, z)) @ Matrix.Rotation(-lean, 4, "X") @ Matrix.Translation((-x, -y, -z)))
    return o


RACK = {"px": 73, "d": 16.15, "step": .185, "size": .90, "rise": 36}
BANDS = [(.72, .16, .12), (.13, .35, .55), (.83, .58, .12), (.16, .44, .30), (.45, .22, .46)]
SHELLS = [(.030, .032, .038), (.045, .075, .16), (.24, .235, .225), (.03, .032, .035), (.20, .045, .04)]


def rack(look):
    """Five steps of wood. Each disk stands a little higher and further back, so its label's head shows."""
    out, places = [], []
    for i in range(5):
        d = RACK["d"] + i * RACK["step"]
        x = px_x(RACK["px"], d)
        front_top = px_z(588 - i * RACK["rise"], d)
        z = front_top - RACK["size"]
        o = disk(look, (x, d + EYE[1], z), RACK["size"], SHELLS[i], "", 0, f"p{i}", band=BANDS[i])
        move(f"disk_{i}", o)
        out.append(o)
        s = F / d
        lw = .72
        places.append({"x": round(RACK["px"] - lw / 2 * s, 2), "y": round(588 - i * RACK["rise"] + .03 * s, 2), "width": round(lw * s, 2), "height": round((RACK["rise"] - 7) if i else .56 * s, 2)})
        zb = max(.12, z + .10)
        out.append(block("step", (.98, .055, zb), (x, d + EYE[1] + .075, zb / 2), look.wood, .012, 1))
    d = RACK["d"]
    out.append(block("rackfront", (.98, .06, .20), (px_x(RACK["px"], d), d + EYE[1] - .085, .10), look.wood, .015))
    return out, places


# ---------------------------------------------------------------- lamp, strip, spike, bell, printer, clock

def lamp(look):
    d = 15.25
    c = Vector((px_x(34, d), d + EYE[1], px_z(196, d)))
    tilt = math.radians(-21)
    k = d / F
    prof = [(12, 58), (20, 57), (25, 50), (30, 34), (52, 16), (72, -14), (80, -36), (81.5, -38), (80, -38.5), (78.5, -36), (70, -14), (50, 13), (27, 30)]
    shade = turned("shade", [(r * k, z * k) for r, z in prof[:8]], look.green, c, 44, (tilt, math.radians(-6), 0), cap1=False)
    inner = turned("shade_in", [(r * k, z * k) for r, z in prof[7:]], look.enamel, c, 44, (tilt, math.radians(-6), 0), cap0=False)
    from mathutils import Euler
    R = Euler((tilt, math.radians(-6), 0)).to_matrix()
    bulb = turned("bulb", [(5 * k, 30 * k), (13 * k, 22 * k), (21 * k, 4 * k), (24 * k, -10 * k), (20 * k, -22 * k), (10 * k, -30 * k), (2 * k, -32 * k)], look.bulb, c, 20, (tilt, 0, 0), 60)
    bulb.visible_shadow = False           # the real light sits inside it
    neck = c + R @ Vector((0, 0, 58 * k))
    pts = [neck, neck + Vector((.02, .10, .30)), Vector((px_x(46, 16.2), .35, px_z(44, 16.2))), Vector((px_x(76, 17.6), 1.6, px_z(36, 17.6))), Vector((px_x(104, 18.8), 2.9, px_z(140, 18.8))), Vector((px_x(112, 19.4), 3.6, .05))]
    n = 26 * (len(pts) - 1)
    goose = tube("goose", pts, .056, look.brass, 9, 26, 20, lambda t: 1.06 if round(t * n) % 2 else .92)
    cap = turned("lampcap", [(13 * k, 0), (15 * k, 3 * k), (14 * k, 13 * k), (8 * k, 17 * k)], look.brass, c + R @ Vector((0, 0, 55 * k)), 20, (tilt, 0, 0))
    foot = turned("lampfoot", [(.6, 0), (.6, .08), (.2, .14)], look.green, (px_x(112, 19.4), 3.6, 0), 24)
    # pull chain: small beads and a wooden drop
    top = c + R @ Vector((34 * k, -44 * k, -26 * k))
    beads = []
    for i in range(11):
        beads.append(turned("bead", [(.004, -.018), (.017, 0), (.004, .018)], look.brass, top - Vector((0, 0, .045 * i + .02)), 6))
    beads.append(turned("drop", [(.012, .055), (.034, .02), (.045, -.05), (.03, -.085), (.008, -.092)], look.wood, top - Vector((0, 0, .56)), 12))
    chain = move("chain", join("chain", beads))
    return [shade, inner, bulb, goose, cap, foot, chain], {"middle": c, "tilt": tilt, "k": k, "chain": top}


def strip(look):
    """Power strip with a lit switch, and one real plug in it."""
    x, y0, y1, z = -3.44, -2.55, -.55, .13
    body = loft("strip", [lying(x, (y0 + y1) / 2, .56, y1 - y0, .10, 0), lying(x, (y0 + y1) / 2, .58, y1 - y0 + .02, .11, .03), lying(x, (y0 + y1) / 2, .58, y1 - y0 + .02, .11, z - .04), lying(x, (y0 + y1) / 2, .52, y1 - y0 - .04, .09, z)], look.cream)
    out = [body]
    sw = y0 + .30
    out.append(block("seat", (.30, .24, .03), (x, sw, z + .005), look.smoke, .012))
    out.append(move("rocker", block("rocker", (.22, .17, .06), (x, sw, z + .03), look.amber, .015, 2, (math.radians(9), 0, 0))))
    for i in range(3):
        cy = sw + .45 + i * .44
        out.append(block("sock", (.34, .32, .012), (x, cy, z + .003), look.beige2, .006, 1))
        for dx, dy, a, b in ((-.055, .03, .018, .09), (.055, .03, .018, .075), (0, -.075, .045, .045)):
            out.append(block("slot", (a, b, .012), (x + dx, cy + dy, z + .008), look.hole, .003, 1))
    cy = sw + .45 + .44
    out.append(block("plug", (.25, .25, .23), (x, cy, z + .125), look.rubber, .05, 3))
    out.append(turned("plugneck", [(.075, 0), (.06, .12), (.045, .2)], look.rubber, (x, cy, z + .22), 14))
    out.append(tube("plugcord", [(x, cy, z + .38), (x + .02, cy + .02, z + .62), (x + .16, cy + .16, z + .70), (x + .34, cy + .46, z + .42), (x + .42, cy + .85, .10), (x + .55, cy + 1.3, .04), (x + .85, 1.6, .04)], .038, look.rubber, 8, 7))
    c2 = cy + .44
    out.append(block("plug2", (.20, .20, .17), (x, c2, z + .09), look.rubber, .04, 2))
    out.append(tube("lampcord", [(x, c2, z + .16), (x - .02, c2 + .03, z + .34), (x - .16, c2 + .22, z + .36), (x - .34, c2 + .55, .10), (x - .42, c2 + 1.2, .035), (x - .3, 3.4, .035)], .028, look.rubber, 7, 6))
    out.append(tube("stripcord", [(x, y1 - .02, .06), (x - .05, y1 + .3, .04), (x - .4, y1 + .7, .04), (x - 1.6, y1 + 1.3, .04), (x - 4.2, y1 + 2.1, .04), (x - 8, y1 + 2.4, .04)], .045, look.cream, 8, 6))
    return out


SPIKE = {"px": 1322, "d": 15.0, "height": 1.62}


def spike(look):
    x, y = px_x(SPIKE["px"], SPIKE["d"]), SPIKE["d"] + EYE[1]
    base = turned("spikebase", [(.30, 0), (.315, .02), (.31, .05), (.27, .075), (.10, .09), (.03, .12)], look.brass, (x, y, 0), 36)
    pin = turned("pin", [(.017, .1), (.017, SPIKE["height"] - .16), (.002, SPIKE["height"])], look.steel, (x, y, 0), 8)
    base = move("spike", join("spike", [base, pin]))
    slips = []
    rnd = random.Random(21)
    papers = [(.93, .91, .85), (.95, .86, .55), (.93, .91, .85), (.84, .90, .93), (.93, .91, .85), (.95, .80, .74), (.93, .91, .85), (.95, .86, .55)]
    for i, p in enumerate(papers):
        s = Sheet(256, 180, p)
        s.blotch(70, .15, (.6, .5, .35), i)
        for k in range(4):
            q = [(24 + j * 7, 140 - k * 34 + rnd.uniform(-7, 7)) for j in range(rnd.randint(12, 26))]
            s.stroke(q, 3.4, INK, .85)          # a scribble. It says nothing on purpose
        turn = rnd.uniform(-.5, .5)
        roll, nod = rnd.uniform(-.16, .16), rnd.uniform(.30, .52)
        ca, sa = math.cos(turn), math.sin(turn)
        w, h = .78, .54
        z = .26 + i * .115
        def P(u, v, ca=ca, sa=sa, roll=roll, nod=nod, z=z):
            a, b = (u - .5) * w, (v - .42) * h
            sag = -.10 * (abs(u - .5) * 2) ** 2 - .05 * (abs(v - .42) * 2) ** 2
            return Vector((x + a * ca - b * sa, y + (a * sa + b * ca) * math.cos(nod), z + b * nod * .9 + a * roll + sag))
        n = 5
        verts = [P(u / n, v / n) for v in range(n + 1) for u in range(n + 1)]
        uvs = [(u / n, v / n) for v in range(n + 1) for u in range(n + 1)]
        faces = [(j * (n + 1) + k, j * (n + 1) + k + 1, (j + 1) * (n + 1) + k + 1, (j + 1) * (n + 1) + k) for j in range(n) for k in range(n)]
        o = mesh("slip", verts, faces, mats.sheet(f"slip{i}", s.image(f"slip{i}"), .85, dirt=.15), 60, uvs)
        slips.append(move(f"slip_{i}", o))
    return [base], slips


BELL = {"px": 1380, "d": 14.0}


def bell(look):
    x, y = px_x(BELL["px"], BELL["d"]), BELL["d"] + EYE[1]
    base = turned("bellbase", [(.37, 0), (.385, .02), (.38, .05), (.33, .07), (.05, .08)], look.black, (x, y, 0), 40)
    r, z0 = .345, .10
    prof = [(r + .012, z0 - .012), (r + .016, z0), (r, z0 + .012)] + [(r * math.cos(math.radians(a)), z0 + .012 + r * .86 * math.sin(math.radians(a))) for a in range(12, 84, 9)] + [(.03, z0 + .012 + r * .86)]
    dome = turned("belldome", prof, mats.metal("chrome", (.78, .76, .72), .07, .2), (x, y, 0), 48, smooth=50)
    top = z0 + .012 + r * .86
    pin = turned("bellpin", [(.018, top - .01), (.018, top + .065), (.05, top + .07), (.06, top + .085), (.05, top + .105), (.01, top + .115)], look.brass, (x, y, 0), 18)
    return [base, move("bell_dome", dome), move("bell_pin", pin)]


def name_strip(look):
    """A length of printer paper on two clips. The page writes the name on it, the cat sleeps in front."""
    d = 17.6
    px, py, pw, ph = PAPER
    k = d / F
    y = d + EYE[1]
    s = Sheet(pw * 4, ph * 4, (.945, .94, .89))
    for i in range(2):
        s.box(0, (20 + i * 38) * 4, s.w, (39 + i * 38) * 4, (.80, .885, .82), .8)
    s.blotch(240, .10, (.80, .72, .52), 4)
    for v in (9, ph - 9):
        x = 9
        while x < pw:
            s.stroke([(x * 4, v * 4), (x * 4 + .2, v * 4)], 6.4 * 4, (.13, .15, .15), .97)
            x += 17.2
        n = 0
        while n < pw:
            s.box(n * 4, (17 if v < 20 else ph - 17.6) * 4, (n + 2.2) * 4, (17.6 if v < 20 else ph - 17) * 4, (.62, .64, .60), .9)
            n += 4.4
    a, b, z0, z1 = px_x(px, d), px_x(px + pw, d), px_z(py + ph, d), px_z(py, d)
    def lift(u, v):
        # it hangs from two clips and was folded for years: a slow wave, never enough to bend a line of text
        return Vector((0, .045 * math.sin(u * 7.2 + .6) * (1.15 - v) + .02 * math.cos(u * 19), .010 * math.sin(math.pi * min(1, max(0, (u - .11) / .7))) * -v))
    paper = card("name_strip", ((a, y, z0), (b, y, z0), (b, y, z1), (a, y, z1)), mats.sheet("name_strip", s.image("name_strip"), .8, dirt=.05), n=28, lift=lift)
    out = [paper]
    for u in (.105, .80):
        x = a + (b - a) * u
        out.append(block("clip", (.17, .07, .10), (x, y + .01, z1 + .005), look.black, .018, 2))
        out.append(tube("clipwire", [(x - .045, y, z1 + .05), (x - .05, y, z1 + .13), (x, y, z1 + .17), (x + .05, y, z1 + .13), (x + .045, y, z1 + .05)], .009, look.steel, 5, 5))
        out.append(tube("string", [(x, y, z1 + .16), (x + .004, y + .02, z1 + 1.4), (x, y + .05, z1 + 2.9)], .008, look.beige2, 4, 3))
    return out


def far_ends(look):
    """What a large window shows more of: the calendar and the files on the left, boxes on the right."""
    out = []
    # December 1994, on the wall
    d = 22.1
    s = Sheet(640, 860, (.90, .88, .80))
    s.box(0, 560, 640, 860, (.17, .30, .30))
    s.blotch(300, .2, (.62, .52, .34), 6)
    s.write("1994", 320, 640, 150, 26, (.90, .88, .80), .04, .03, 2, centre=True)
    s.write("DECEMBER", 320, 478, 48, 8, INK, .03, .03, 3, centre=True)
    for n in range(31):
        row, col = divmod(n + 4, 7)            # the first was a Thursday
        s.write(str(n + 1), 62 + col * 86, 398 - row * 84, 30, 4.4, (.60, .10, .09) if col == 0 else INK, .03, .03, n, centre=True)
    s.stroke([(560, 60), (610, 100), (596, 40), (548, 78)], 6, (.60, .08, .07), .9, .2)
    x0, x1, z0, z1 = px_x(-214, d), px_x(-60, d), px_z(262, d), px_z(56, d)
    y = d + EYE[1]
    out.append(card("calendar", ((x0, y, z0), (x1, y, z0), (x1, y + .03, z1), (x0, y + .03, z1)), mats.sheet("calendar", s.image("calendar"), .8, dirt=.2), n=8, lift=lambda u, v: Vector((0, -.10 * (1 - v) ** 3 * (.4 + u), 0))))
    # ledgers and box files behind the disks
    d, x = 19.6, px_x(-330, 19.6)
    tones = [(.30, .055, .045), (.06, .10, .20), (.30, .26, .19), (.055, .13, .10), (.30, .26, .19), (.09, .08, .075)]
    for i, (t, wide, high) in enumerate(zip(tones, (.40, .34, .46, .40, .46, .36), (2.15, 2.05, 2.2, 2.1, 2.2, 1.95))):
        m = mats.paint(f"file{i}", t, (.55, .47, .34), .7, .6, .05)
        o = block("file", (wide - .02, 1.7, high), (x + wide / 2, d + EYE[1] + .85, high / 2), m, .03, 2)
        out.append(o)
        q = Sheet(160, 320, (.88, .85, .75))
        q.write(str(89 + i), 80, 190, 70, 12, INK, .05, .05, i, centre=True)
        f = d + EYE[1] - .004
        lw, lz = wide * .56, high * .70
        out.append(card("filelabel", ((x + wide / 2 - lw / 2, f, lz - lw * .9), (x + wide / 2 + lw / 2, f, lz - lw * .9), (x + wide / 2 + lw / 2, f, lz + lw * .9), (x + wide / 2 - lw / 2, f, lz + lw * .9)), mats.sheet(f"filelabel{i}", q.image(f"filelabel{i}"), .75)))
        x += wide
    # a mug that has seen many mornings
    d = 15.6
    at = (px_x(-168, d), d + EYE[1], 0)
    mug = mats.plastic("mug", (.62, .58, .50), (.55, .46, .34), rough=.22, dirt_amount=.5)
    out.append(turned("mug", [(.02, .02), (.23, .02), (.25, .05), (.25, .60), (.24, .62), (.225, .60), (.22, .12), (.02, .10)], mug, at, 36))
    out.append(turned("coffee", [(.0, .44), (.222, .44)], mats.flat("coffee", (.018, .008, .004), .12, .5), at, 28))
    out.append(tube("mughandle", [(at[0] - .24, at[1], .50), (at[0] - .40, at[1], .48), (at[0] - .42, at[1], .28), (at[0] - .25, at[1], .16)], .035, mug, 8, 6))
    # boxes on the right, from another delivery
    card_ = mats.paint("carton", (.36, .235, .125), (.46, .33, .20), .5, .8, 0)
    for px_, d, w, h, dep in ((1822, 19.6, 1.9, 1.35, 1.5), (1800, 19.9, 1.5, 1.05, 1.3)):
        zb = 0 if h > 1.2 else 1.35
        c = (px_x(px_, d), d + EYE[1] + dep / 2, zb + h / 2)
        out.append(block("carton", (w, dep, h), c, card_, .025, 2))
        out.append(block("cartontape", (.26, dep + .006, h + .006), c, mats.flat("packtape", (.42, .29, .15), .3, .5), .02, 1))
    return out


PRINTER = {"x0": 3.02, "x1": 6.4, "y0": 1.15, "y1": 3.6, "h": 1.02}


HOLE_STEP, LINE_STEP = .127, .0635


def form_paper(w, length):
    """Fan-fold paper: green bars, feed holes on both sides, a fold every eleven inches."""
    k = 300
    s = Sheet(int(w * k), int(length * k), (.93, .915, .85))
    n = 0
    while n * .19 < length:
        if n % 2:
            s.box(.17 * k, n * .19 * k, (w - .17) * k, (n + 1) * .19 * k, (.70, .84, .73), .75)
        n += 1
    for x in (.075, w - .075):
        y = .06
        while y < length:
            s.stroke([(x * k, y * k), (x * k, y * k + .1)], .062 * k, (.10, .09, .08), .95)
            y += HOLE_STEP
    for x in (.15, w - .15):
        y = 0
        while y < length:
            s.stroke([(x * k, y * k), (x * k, (y + .012) * k)], 1.6, (.62, .60, .54), .9)
            y += .03
    for x in range(0, s.w, 9):
        s.box(x, 1.12 * k, x + 5, 1.12 * k + 2, (.62, .60, .54))
    return s.image("form_paper")


def printer(look):
    p = PRINTER
    cx, w = (p["x0"] + p["x1"]) / 2, p["x1"] - p["x0"]
    cy, dep = (p["y0"] + p["y1"]) / 2, p["y1"] - p["y0"]
    out = [loft("printer", [lying(cx, cy, w - .08, dep - .08, .08, .0), lying(cx, cy, w, dep, .11, .05), lying(cx, cy, w, dep, .11, .52), lying(cx, cy, w - .03, dep - .03, .10, .545),
                            lying(cx, cy, w - .03, dep - .03, .10, .565), lying(cx, cy + .06, w, dep - .12, .12, .585), lying(cx, cy + .16, w - .04, dep - .40, .14, p["h"] - .08), lying(cx, cy + .20, w - .14, dep - .55, .12, p["h"])], look.beige)]
    # paper slot, tear bar, tractor wheels, small panel
    ys = p["y0"] + .88
    out.append(block("slot", (w - .5, .34, .05), (cx, ys, p["h"] - .012), look.hole, .015))
    out.append(block("tear", (w - .55, .05, .09), (cx, ys - .15, p["h"] + .03), look.smoke, .012))
    px0, px1 = p["x0"] + .52, p["x1"] - .52
    for x in (px0 + .06, px1 - .06):
        out.append(turned("wheel", [(.10, -.05), (.115, -.03), (.115, .03), (.10, .05)], look.smoke, (x, ys + .02, p["h"] + .03), 16, (0, math.pi / 2, 0)))
    out.append(block("panel", (.62, .03, .16), (p["x0"] + .56, p["y0"] - .003, .30), look.smoke, .012))
    for i in range(3):
        out.append(block("pb", (.12, .04, .055), (p["x0"] + .38 + i * .18, p["y0"] - .02, .285), look.beige2, .012))
    out.append(block("led_printer", (.04, .03, .02), (p["x0"] + .32, p["y0"] - .02, .35), look.led, .005, 1))
    s = Sheet(512, 110, (.80, .71, .50))
    s.blotch(60, .3, (.60, .48, .28), 9)
    s.write("GO EASY. JAMS.", 26, 32, 40, 7, INK, .10, .08, 12, dry=.15, gap=.18)
    x, y, z = px_x(1268, 17.1), p["y0"] - .012, px_z(604, 17.1)
    out.append(card("tape", ((x, y, z), (x + .98, y, z + .02), (x + .985, y, z + .225), (x - .01, y, z + .21)), mats.sheet("tape", s.image("tape"), .8)))
    # the paper's whole way: out of the slot, up, and back over. The live room shows only a part of it
    n, top = 44, []
    line = bend([(0, ys + .02, p["h"] - .05), (0, ys + .03, p["h"] + .35), (0, ys + .10, p["h"] + .85), (0, ys + .32, p["h"] + 1.32), (0, ys + .72, p["h"] + 1.58), (0, ys + 1.18, p["h"] + 1.50), (0, ys + 1.5, p["h"] + 1.18)], 8)
    acc = [0.0]
    for a, b in zip(line, line[1:]):
        acc.append(acc[-1] + (b - a).length)
    verts, uvs = [], []
    for q, s in zip(line, acc):
        for i in range(3):
            verts.append((px0 + (px1 - px0) * i / 2, q.y, q.z))
            uvs.append((i / 2, s))
    faces = [(j * 3 + i, j * 3 + i + 1, (j + 1) * 3 + i + 1, (j + 1) * 3 + i) for j in range(len(line) - 1) for i in range(2)]
    uvs = [(u, v / acc[-1]) for u, v in uvs]
    o = move("paper", mesh("paper", verts, faces, mats.sheet("paper", form_paper(px1 - px0, acc[-1]), .85, dirt=.1), 60, uvs))
    return out, o, acc[-1]


CLOCK = {"px": 1334, "py": 112, "r": 46, "d": 22.05}       # on the wall


def clock(look):
    c = CLOCK
    k = c["d"] / F
    x, y, z = px_x(c["px"], c["d"]), c["d"] + EYE[1], px_z(c["py"], c["d"])
    w = h = 126 * k
    out = [loft("clock", [facing(x, z, w - .1, h - .1, .10, y + .42), facing(x, z, w, h, .13, y + .36), facing(x, z, w, h, .13, y + .03), facing(x, z, w - .02, h - .02, .125, y - .005), facing(x, z, w - .07, h - .07, .11, y - .02)], look.cream)]
    s = Sheet(512, 512, (.93, .90, .80))
    s.blotch(170, .25, (.70, .56, .32), 3)
    for i in range(60):
        a = math.radians(i * 6)
        r0, r1, th = (206, 236, 9) if i % 5 == 0 else (222, 234, 3)
        s.stroke([(256 + r0 * math.sin(a), 256 + r0 * math.cos(a)), (256 + r1 * math.sin(a), 256 + r1 * math.cos(a))], th, BLACK)
    for t, a in (("12", 0), ("3", 90), ("6", 180), ("9", 270)):
        a = math.radians(a)
        s.write(t, 256 + 160 * math.sin(a), 256 + 160 * math.cos(a) - 31, 62, 11, BLACK, centre=True)
    r = c["r"] * k
    n = 40
    ring = [(x + r * math.cos(2 * math.pi * i / n), y - .022, z + r * math.sin(2 * math.pi * i / n)) for i in range(n)]
    face = mesh("clockface", ring, [tuple(range(n))], mats.sheet("clockface", s.image("clockface"), .5, dirt=.1), 0)
    flat_uv(face, 0, 2, (x - r, z - r, x + r, z + r))
    rim = turned("clockrim", [(r + .001, .0), (r + .012, .035), (r + .034, .03), (r + .042, .0)], look.brass, (x, y - .018, z), 40, (math.pi / 2, 0, 0), cap0=False, cap1=False)
    return [*out, face, rim]
