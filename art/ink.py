"""Our own lettering, drawn as pen strokes, and the small pictures made with it.

No font file is used for anything in the room. Each letter is a few lines inside a box
that is .6 wide and 1 high. A thick, slightly unsteady pen makes handwriting; a thin and
steady one makes the letters on the keys.
"""
import math
import random

import numpy as np

A = {
    "A": [[(0, 0), (.3, 1), (.6, 0)], [(.12, .36), (.48, .36)]],
    "B": [[(0, 0), (0, 1), (.38, 1), (.52, .88), (.52, .66), (.36, .54), (0, .54)], [(.36, .54), (.57, .4), (.57, .14), (.4, 0), (0, 0)]],
    "C": [[(.57, .82), (.42, 1), (.2, 1), (.03, .8), (0, .5), (.03, .2), (.2, 0), (.42, 0), (.58, .17)]],
    "D": [[(0, 0), (0, 1), (.28, 1), (.5, .84), (.58, .5), (.5, .16), (.28, 0), (0, 0)]],
    "E": [[(.54, 1), (0, 1), (0, 0), (.56, 0)], [(0, .53), (.42, .53)]],
    "F": [[(.55, 1), (0, 1), (0, 0)], [(0, .53), (.42, .53)]],
    "G": [[(.56, .84), (.4, 1), (.2, 1), (.03, .8), (0, .5), (.03, .2), (.2, 0), (.42, 0), (.58, .15), (.58, .45), (.34, .45)]],
    "H": [[(0, 0), (0, 1)], [(.57, 0), (.57, 1)], [(0, .52), (.57, .52)]],
    "I": [[(.3, 0), (.3, 1)], [(.14, 1), (.46, 1)], [(.14, 0), (.46, 0)]],
    "J": [[(.5, 1), (.5, .22), (.38, 0), (.16, 0), (.02, .2)]],
    "K": [[(0, 0), (0, 1)], [(.54, 1), (0, .42)], [(.17, .58), (.58, 0)]],
    "L": [[(0, 1), (0, 0), (.54, 0)]],
    "M": [[(0, 0), (.03, 1), (.3, .36), (.57, 1), (.6, 0)]],
    "N": [[(0, 0), (0, 1), (.56, 0), (.56, 1)]],
    "O": [[(.3, 1), (.09, .88), (0, .5), (.09, .12), (.3, 0), (.51, .12), (.6, .5), (.51, .88), (.3, 1)]],
    "P": [[(0, 0), (0, 1), (.38, 1), (.55, .86), (.55, .62), (.38, .48), (0, .48)]],
    "Q": [[(.3, 1), (.09, .88), (0, .5), (.09, .12), (.3, 0), (.51, .12), (.6, .5), (.51, .88), (.3, 1)], [(.36, .24), (.62, -.05)]],
    "R": [[(0, 0), (0, 1), (.38, 1), (.55, .86), (.55, .64), (.38, .5), (0, .5)], [(.3, .5), (.58, 0)]],
    "S": [[(.54, .85), (.4, 1), (.17, 1), (.03, .84), (.05, .64), (.3, .52), (.53, .38), (.56, .16), (.4, 0), (.15, 0), (0, .16)]],
    "T": [[(.3, 0), (.3, 1)], [(0, 1), (.6, 1)]],
    "U": [[(0, 1), (0, .24), (.12, .04), (.3, 0), (.46, .04), (.57, .24), (.57, 1)]],
    "V": [[(0, 1), (.3, 0), (.6, 1)]],
    "W": [[(0, 1), (.13, 0), (.3, .62), (.47, 0), (.6, 1)]],
    "X": [[(0, 1), (.58, 0)], [(.56, 1), (.02, 0)]],
    "Y": [[(0, 1), (.3, .5), (.6, 1)], [(.3, .5), (.3, 0)]],
    "Z": [[(.02, 1), (.56, 1), (0, 0), (.58, 0)]],
    "0": [[(.3, 1), (.09, .88), (0, .5), (.09, .12), (.3, 0), (.51, .12), (.6, .5), (.51, .88), (.3, 1)]],
    "1": [[(.1, .8), (.32, 1), (.32, 0)], [(.12, 0), (.52, 0)]],
    "2": [[(.03, .8), (.18, 1), (.4, 1), (.55, .82), (.5, .58), (0, 0), (.57, 0)]],
    "3": [[(.04, .9), (.2, 1), (.4, 1), (.53, .84), (.48, .62), (.24, .54), (.5, .44), (.57, .2), (.42, 0), (.16, 0), (0, .14)]],
    "4": [[(.42, 0), (.42, 1), (0, .3), (.58, .3)]],
    "5": [[(.52, 1), (.08, 1), (.04, .56), (.3, .62), (.53, .48), (.56, .2), (.4, 0), (.15, 0), (0, .12)]],
    "6": [[(.5, .92), (.32, 1), (.1, .84), (0, .4), (.1, .08), (.3, 0), (.5, .1), (.56, .32), (.44, .54), (.24, .56), (.03, .38)]],
    "7": [[(0, 1), (.57, 1), (.2, 0)]],
    "8": [[(.3, .54), (.08, .68), (.08, .88), (.3, 1), (.5, .88), (.5, .68), (.3, .54), (.04, .36), (.04, .12), (.3, 0), (.55, .12), (.55, .36), (.3, .54)]],
    "9": [[(.54, .62), (.32, .46), (.1, .54), (.02, .74), (.12, .94), (.3, 1), (.5, .9), (.56, .6), (.48, .16), (.28, 0), (.08, .06)]],
    "-": [[(.1, .48), (.48, .48)]],
    ".": [[(.26, .02), (.3, .02)]],
    ",": [[(.3, .06), (.22, -.14)]],
    "!": [[(.3, 1), (.3, .3)], [(.3, .03), (.3, .05)]],
    "/": [[(.05, -.05), (.55, 1.05)]],
    "'": [[(.3, 1), (.27, .76)]],
    "?": [[(.04, .82), (.18, 1), (.4, 1), (.54, .82), (.48, .62), (.3, .48), (.29, .3)], [(.29, .03), (.29, .05)]],
    ";": [[(.3, .06), (.22, -.14)], [(.3, .55), (.3, .57)]],
    "=": [[(.08, .62), (.5, .62)], [(.08, .34), (.5, .34)]],
    "+": [[(.06, .48), (.52, .48)], [(.29, .72), (.29, .24)]],
    "*": [[(.3, .8), (.3, .3)], [(.1, .68), (.5, .42)], [(.5, .68), (.1, .42)]],
    "[": [[(.42, 1.05), (.2, 1.05), (.2, -.05), (.42, -.05)]],
    "]": [[(.18, 1.05), (.4, 1.05), (.4, -.05), (.18, -.05)]],
    "<": [[(.5, .85), (.1, .48), (.5, .1)]],
    ">": [[(.1, .85), (.5, .48), (.1, .1)]],
    "^": [[(.1, .4), (.3, .85), (.5, .4)]],
    "_": [[(0, 0), (.6, 0)]],
    " ": [],
}


def width(text, size, gap=.22):
    return sum(.6 * size for _ in text) + max(0, len(text) - 1) * gap * size


def lines_of(text, x, y, size, shake=0.0, slant=0.0, seed=1, gap=.22):
    """The strokes of a text whose left bottom corner is (x, y). y grows upwards."""
    rnd = random.Random(seed)
    out = []
    for ch in text.upper():
        up = rnd.uniform(-1, 1) * shake * size * .5
        big = 1 + rnd.uniform(-1, 1) * shake * .6
        for line in A.get(ch, []):
            pts = [(x + (px + py * slant) * size * big + rnd.uniform(-1, 1) * shake * size * .22,
                    y + up + py * size * big + rnd.uniform(-1, 1) * shake * size * .22) for px, py in line]
            out.append(round_off(pts))
        x += (.6 + gap) * size
    return out


def round_off(pts):
    """Cut each corner twice, so a pen line bends as a hand does."""
    for _ in range(2):
        if len(pts) < 3:
            return pts
        new = [pts[0]]
        for a, b in zip(pts, pts[1:]):
            new.append((a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25))
            new.append((a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75))
        pts = new + [pts[-1]]
    return pts


class Sheet:
    """A picture in memory, rows from the bottom up as Blender keeps them. Colours are sRGB, 0 to 1."""

    def __init__(self, w, h, colour):
        self.w, self.h = w, h
        self.a = np.ones((h, w, 4), np.float32)
        self.a[..., :3] = colour

    def _mix(self, y0, y1, x0, x1, cover, colour):
        part = self.a[y0:y1, x0:x1, :3]
        part += (np.asarray(colour, np.float32) - part) * cover[..., None]

    def stroke(self, pts, thick, colour, strength=1.0, dry=0.0, seed=0):
        r = thick / 2
        rng = np.random.default_rng(seed)
        for (ax, ay), (bx, by) in zip(pts, pts[1:]):
            x0, x1 = max(0, int(min(ax, bx) - r - 2)), min(self.w, int(max(ax, bx) + r + 3))
            y0, y1 = max(0, int(min(ay, by) - r - 2)), min(self.h, int(max(ay, by) + r + 3))
            if x1 <= x0 or y1 <= y0:
                continue
            yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32) + .5
            dx, dy = bx - ax, by - ay
            t = np.clip(((xx - ax) * dx + (yy - ay) * dy) / max(1e-6, dx * dx + dy * dy), 0, 1)
            dist = np.hypot(xx - ax - t * dx, yy - ay - t * dy)
            cover = np.clip(r + .5 - dist, 0, 1) * strength
            if dry:
                cover = cover * (1 - dry * rng.random(cover.shape))
            self._mix(y0, y1, x0, x1, cover, colour)

    def write(self, text, x, y, size, thick, colour, shake=0.0, slant=0.0, seed=1, centre=False, strength=1.0, dry=0.0, gap=.22):
        if centre:
            x -= width(text, size, gap) / 2
        for n, line in enumerate(lines_of(text, x, y, size, shake, slant, seed, gap)):
            self.stroke(line, thick, colour, strength, dry, seed + n)

    def box(self, x0, y0, x1, y1, colour, strength=1.0):
        x0, x1, y0, y1 = max(0, int(x0)), min(self.w, int(x1)), max(0, int(y0)), min(self.h, int(y1))
        self._mix(y0, y1, x0, x1, np.full((y1 - y0, x1 - x0), strength, np.float32), colour)

    def ring(self, cx, cy, r, thick, colour, strength=1.0, start=0.0, end=2 * math.pi, uneven=0.0, seed=0):
        yy, xx = np.mgrid[0:self.h, 0:self.w].astype(np.float32)
        ang = np.arctan2(yy - cy, xx - cx) % (2 * math.pi)
        rnd = random.Random(seed)
        waves = [(rnd.randint(1, 7), rnd.uniform(0, 6.3), rnd.uniform(.3, 1)) for _ in range(5)]
        w = sum(k * np.sin(n * ang + p) for n, p, k in waves) / 3
        dist = np.abs(np.hypot(xx - cx, yy - cy) - r * (1 + .012 * uneven * w))
        cover = np.clip((thick * (1 + .5 * uneven * w) / 2 + .5 - dist), 0, 1) * ((ang >= start) & (ang <= end))
        self._mix(0, self.h, 0, self.w, cover * strength * np.clip(1 - uneven * .35 * (1 + w) , 0, 1), colour)

    def specks(self, count, colour, size=(1, 3), strength=.5, seed=0):
        rnd = random.Random(seed)
        for _ in range(count):
            x, y = rnd.uniform(0, self.w), rnd.uniform(0, self.h)
            self.stroke([(x, y), (x + rnd.uniform(-2, 2), y + rnd.uniform(-2, 2))], rnd.uniform(*size), colour, strength * rnd.random())

    def blotch(self, scale, amount, colour, seed=0):
        """Large soft stains: random values on a coarse grid, spread smoothly."""
        rng = np.random.default_rng(seed)
        gh, gw = max(2, self.h // scale + 2), max(2, self.w // scale + 2)
        g = rng.random((gh, gw)).astype(np.float32)
        yi, xi = np.linspace(0, gh - 1.001, self.h), np.linspace(0, gw - 1.001, self.w)
        y0, x0 = yi.astype(int), xi.astype(int)
        fy, fx = (yi - y0)[:, None], (xi - x0)[None, :]
        fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
        v = (g[y0][:, x0] * (1 - fx) + g[y0][:, x0 + 1] * fx) * (1 - fy) + (g[y0 + 1][:, x0] * (1 - fx) + g[y0 + 1][:, x0 + 1] * fx) * fy
        self._mix(0, self.h, 0, self.w, np.clip(v - .35, 0, 1) * amount, colour)

    def image(self, name):
        import bpy
        img = bpy.data.images.new(name, self.w, self.h)
        img.colorspace_settings.name = "sRGB"
        img.pixels.foreach_set(np.clip(self.a, 0, 1).ravel())
        img.pack()
        return img
