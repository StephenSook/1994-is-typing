"""The shop cat, asleep on the warm monitor.

Her shape is a sum of soft solids (a distance field), turned into a mesh. Her coat is
painted on the points of that mesh, and short fur is grown on it for the still picture.
The live room gets a lighter mesh with three weights on each point: head, belly, tail."""
import math

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

import mats
from shape import mesh, tube

TOP = 3.722            # the warm place: top of the monitor
HEAD = Vector((-2.70, .38, 4.03))
TURN = Euler((math.radians(-9), math.radians(13), math.radians(-14))).to_matrix()


# She was drawn at the left end of the monitor. This puts her at the right end, before the paper.
SIZE = .84
PLACE = Matrix.Translation((-1.365, 0, TOP)) @ Matrix.Scale(SIZE, 4) @ Matrix.Translation((3.168, 0, -TOP))


def smin(a, b, k):
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def ball(p, c, r, turn=None):
    q = p - np.asarray(c, np.float32)
    if turn is not None:
        q = q @ np.asarray(turn, np.float32)
    r = np.asarray(r, np.float32)
    k0 = np.linalg.norm(q / r, axis=-1)
    k1 = np.linalg.norm(q / (r * r), axis=-1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)


def bone(p, a, b, ra, rb):
    a, b = np.asarray(a, np.float32), np.asarray(b, np.float32)
    ab = b - a
    t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm(p - a - t[..., None] * ab, axis=-1) - (ra + (rb - ra) * t)


TAIL = [(-.98, 1.05, 3.90), (-.62, .80, 3.86), (-.50, .42, 3.83), (-.72, .16, 3.815), (-1.10, .075, 3.81), (-1.50, .06, 3.805), (-1.78, .09, 3.80)]


def field(p):
    """Distance to the cat's skin at the points p."""
    d = ball(p, (-1.74, 1.10, TOP + .28), (.80, .56, .36))                       # belly and ribs
    d = smin(d, ball(p, (-1.16, 1.00, TOP + .33), (.42, .50, .37)), .12)          # haunch
    d = smin(d, ball(p, (-1.06, .72, TOP + .22), (.33, .34, .27)), .07)           # thigh in front
    d = smin(d, ball(p, (-2.30, .98, TOP + .31), (.36, .44, .33)), .13)           # shoulders
    d = smin(d, bone(p, (-2.40, .80, 4.06), (-2.62, .52, 4.05), .24, .20), .14)   # neck
    d = smin(d, bone(p, (-1.05, .46, TOP + .085), (-1.40, .36, TOP + .08), .095, .082), .05)   # hind paw
    d = smin(d, bone(p, (-2.20, .70, TOP + .13), (-2.42, .13, TOP + .092), .125, .088), .07)   # near front leg
    d = smin(d, bone(p, (-2.42, .13, TOP + .092), (-2.45, -.12, TOP + .055), .088, .086), .05)  # paw over the edge
    d = smin(d, bone(p, (-2.55, .70, TOP + .12), (-2.96, .16, TOP + .085), .12, .086), .07)    # far front leg, under the chin
    t = None
    for i, (a, b) in enumerate(zip(TAIL, TAIL[1:])):
        s = bone(p, a, b, .100 - i * .005, .095 - i * .005 if i < len(TAIL) - 2 else .040)
        t = s if t is None else smin(t, s, .03)
    d = smin(d, t, .035)
    # head, in its own turned frame: x to the side, -y to us, z up
    R = np.asarray(TURN.transposed(), np.float32)
    q = (p - np.asarray(HEAD, np.float32)) @ R.T
    h = ball(q, (0, .03, .02), (.285, .245, .225))
    h = smin(h, ball(q, (.15, -.07, -.06), (.135, .13, .115)), .08)               # cheeks
    h = smin(h, ball(q, (-.15, -.07, -.06), (.135, .13, .115)), .08)
    h = smin(h, ball(q, (.052, -.205, -.075), (.078, .075, .060)), .035)          # muzzle, two pads
    h = smin(h, ball(q, (-.052, -.205, -.075), (.078, .075, .060)), .035)
    h = smin(h, ball(q, (0, -.17, -.125), (.075, .075, .045)), .04)               # chin
    h = smin(h, bone(q, (0, -.13, .09), (0, -.225, -.028), .085, .042), .05)      # bridge of the nose
    for s in (-1, 1):
        ear = None
        base, tip = np.array((s * .165, .055, .155), np.float32), np.array((s * .238, .035, .385), np.float32)
        qq = q.copy()
        # flatten the ear from front to back
        qq[..., 1] = (qq[..., 1] - .05) * 2.1 + .05
        ear = bone(qq, base, tip, .115, .014) / 1.35
        cup = bone(qq + np.array((0, .17, 0), np.float32), base + np.array((s * .006, 0, .03), np.float32), tip - np.array((s * .012, 0, .05), np.float32), .088, .010) / 1.35
        ear = np.maximum(ear, -cup)
        h = smin(h, ear, .035)
    # closed eyes sit in soft hollows
    for s in (-1, 1):
        h = -smin(-h, ball(q, (s * .118, -.205, .035), (.055, .030, .030)), .05)
    d = smin(d, h, .07)
    return np.maximum(d, (TOP - .004 - p[..., 2]) - 5.0 * (p[..., 1] < .0))


def skin(voxel):
    import openvdb
    lo, hi = np.array((-3.3, -.35, 3.55)), np.array((-.25, 1.95, 4.75))
    n = ((hi - lo) / voxel).astype(int)
    out = np.empty(n, np.float32)
    ys, zs = lo[1] + np.arange(n[1]) * voxel, lo[2] + np.arange(n[2]) * voxel
    yy, zz = np.meshgrid(ys, zs, indexing="ij")
    for i in range(n[0]):
        pts = np.stack((np.full_like(yy, lo[0] + i * voxel), yy, zz), -1).astype(np.float32)
        out[i] = field(pts)
    g = openvdb.FloatGrid(background=1.0)
    g.copyFromArray(np.clip(out, -1, 1))
    v, _, q = g.convertToPolygons(isovalue=0.0, adaptivity=0.0) if hasattr(g, "convertToPolygons") else (*g.convertToQuads(isovalue=0.0)[:1], None, g.convertToQuads(isovalue=0.0)[1])
    return v * voxel + lo, q         # already turned outwards


def wave(x, *k):
    return sum(a * np.sin(f * x + p) for a, f, p in k)


def coat(p, normal):
    """Ginger tabby with a white chin, chest and socks. Returns linear colours."""
    n = len(p)
    ginger, dark, pale, white, pink = (np.array(c, np.float32) for c in ((.60, .235, .052), (.27, .078, .014), (.78, .44, .165), (.84, .77, .66), (.70, .30, .24)))
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    wob = wave(z, (.05, 9, 0), (.02, 23, 1)) + wave(y, (.04, 7, 2), (.015, 19, 0))
    s = np.sin((x + wob) * 21.0) * .5 + .5
    stripe = np.clip((s - .60) / .22, 0, 1)
    fade = np.clip((z - (TOP + .16)) / .25, 0, 1)
    c = ginger[None] * (1 - .0) + 0
    c = np.repeat(ginger[None], n, 0)
    c += (pale - ginger)[None] * (np.clip(1 - (z - TOP) / .34, 0, 1) * .55)[:, None]
    c += (dark - c) * (stripe * fade * .85)[:, None]
    back = np.clip((z - (TOP + .56)) / .10, 0, 1) * np.clip((x + 2.5) / .3, 0, 1)
    c += (dark - c) * (back * .55)[:, None]
    # tail rings
    tl = np.array(TAIL, np.float32)
    best, along, acc = np.full(n, 9.0, np.float32), np.zeros(n, np.float32), 0.0
    for a, b in zip(tl, tl[1:]):
        ab = b - a
        L = float(np.linalg.norm(ab))
        t = np.clip(((p - a) @ ab) / (L * L), 0, 1)
        dd = np.linalg.norm(p - a - t[:, None] * ab, axis=1)
        near = dd < best
        best[near], along[near] = dd[near], (acc + t * L)[near]
        acc += L
    on = (best < .125) & (along > .28)
    ring = np.clip((np.sin(along * 26) - .1) / .3, 0, 1)
    c[on] = (pale + (dark - pale) * (.25 + .75 * ring[:, None]))[on]
    tip = np.clip((along - acc + .24) / .10, 0, 1) * on
    c += (dark - c) * tip[:, None]
    # head
    q = (p - np.asarray(HEAD, np.float32)) @ np.asarray(TURN, np.float32)
    head = np.clip((.36 - np.linalg.norm(q * np.array((1, 1, .95)), axis=1)) / .05, 0, 1)
    ears = (q[:, 2] > .17) & (np.abs(q[:, 0]) > .07) & (np.abs(q[:, 1]) < .13) & (np.linalg.norm(q, axis=1) < .52)
    hc = np.repeat(ginger[None], n, 0)
    m = np.clip((np.sin((np.abs(q[:, 0]) * 1.0 + .06 * q[:, 2]) * 46 + .9) - .35) / .3, 0, 1) * np.clip((q[:, 2] - .055) / .05, 0, 1)
    hc += (dark - hc) * (m * .85)[:, None]
    cheek = np.clip((np.sin((q[:, 2] + .5 * np.abs(q[:, 0])) * 52) - .45) / .3, 0, 1) * np.clip((np.abs(q[:, 0]) - .17) / .05, 0, 1)
    hc += (dark - hc) * (cheek * .7)[:, None]
    ring = np.exp(-(((np.abs(q[:, 0]) - .118) / .075) ** 2 + ((q[:, 2] - .035) / .045) ** 2)) * (q[:, 1] < -.1)
    hc += (pale - hc) * (ring * .75)[:, None]
    muz = np.clip(1.25 - np.sqrt((q[:, 0] / .125) ** 2 + ((q[:, 2] + .115) / .085) ** 2), 0, 1) * (q[:, 1] < -.06)
    hc += (white - hc) * np.clip(muz * 2.2, 0, 1)[:, None]
    c += (hc - c) * head[:, None]
    c[ears] = ginger * .8
    # pink only in the hollow of the ear, with a ginger edge all round it
    side = np.abs(np.abs(q[:, 0]) - .15 - (q[:, 2] - .15) * .30)
    inner = ears & (normal @ np.asarray(TURN, np.float32) @ np.array((0, 1, 0), np.float32) < -.45) & (side < .052 - (q[:, 2] - .15) * .16) & (q[:, 2] > .20)
    c[inner] = pink * .85 + ginger * .1
    # white socks and bib
    edge = .33 + wave(x, (.03, 31, 0), (.015, 67, 1))
    sock = np.clip((edge - y) / .13, 0, 1) * np.clip((TOP + .25 - z) / .08, 0, 1) * np.clip((-2.12 - x) / .10, 0, 1)
    bib = np.clip((TOP + .30 - z) / .10, 0, 1) * np.clip((.62 - y) / .12, 0, 1) * np.clip((-2.10 - x) / .12, 0, 1)
    c += (white - c) * np.maximum(sock, bib * .9)[:, None]
    return np.clip(c, 0, 1)


def weights(p):
    """head, belly, tail: how much each point follows that part, 0 to 1."""
    h = np.linalg.norm((p - np.array(HEAD, np.float32)) * np.array((1, .9, 1)), axis=1)
    head = 1 - np.clip((h - .34) / .34, 0, 1)
    head = head * head * (3 - 2 * head)
    head *= np.clip((p[:, 2] - (TOP + .10)) / .12, 0, 1)
    belly = np.exp(-(((p[:, 0] + 1.65) / .62) ** 2 + ((p[:, 1] - 1.0) / .75) ** 2)) * np.clip((p[:, 2] - TOP) / .30, 0, 1)
    tip = np.array(TAIL[-1], np.float32)
    tail = 1 - np.clip(np.linalg.norm(p - tip, axis=1) / .62, 0, 1)
    near = np.min([np.linalg.norm(p - np.array(t, np.float32), axis=1) for t in TAIL[3:]], axis=0) < .20
    return np.stack((head, belly * (1 - head), tail * near), 1).astype(np.float32)


def fur_mat():
    m = mats.Mat("fur")
    a = m.add("Attribute", attribute_name="coat")
    v = m.noise(30, 3, .6)
    c = m.mix(m.ramp(v, .3, .7, 0, .3), a.outputs["Color"], (.9, .62, .34), "SOFT_LIGHT")
    m.set(Base_Color=c, Roughness=.62, Specular_IOR_Level=.22, Sheen_Weight=.35, Sheen_Roughness=.4)
    return m.m


def body(name, voxel, mat, faces=None):
    v, q = skin(voxel)
    o = mesh(name, v, [tuple(int(i) for i in f) for f in q], mat, 180)
    sm = o.modifiers.new("s", "SMOOTH")
    sm.factor, sm.iterations = .5, 3
    if faces:
        tri = o.modifiers.new("t", "TRIANGULATE")
        dec = o.modifiers.new("d", "DECIMATE")
        dec.ratio = faces / (len(q) * 2)
    bpy.context.view_layer.objects.active = o
    for md in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=md.name)
    me = o.data
    p = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", p)
    nn = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("normal", nn)
    p, nn = p.reshape(-1, 3), nn.reshape(-1, 3)
    c = coat(p, nn)
    at = me.color_attributes.new("coat", "FLOAT_COLOR", "POINT")
    at.data.foreach_set("color", np.concatenate((c, np.ones((len(c), 1), np.float32)), 1).ravel())
    me.color_attributes.active_color = at
    w = me.attributes.new("_cat", "FLOAT_VECTOR", "POINT")
    w.data.foreach_set("vector", weights(p).ravel())
    return o


def face_lines(look):
    """Eyes shut, nose and mouth: thin lines that follow the head."""
    dark = mats.flat("lines", (.035, .014, .008), .7, .1)
    pink = mats.flat("nose", (.42, .13, .10), .45, .4)
    def H(x, y, z):
        return HEAD + TURN @ Vector((x, y, z))
    def onto(x, z, out=.006):
        """The skin point in front, seen from us."""
        ys = np.linspace(-.42, .1, 260, dtype=np.float32)
        pts = np.array([H(x, float(y), z) for y in ys], np.float32)
        hit = np.argmax(field(pts) < 0)
        return H(x, float(ys[hit]) - out, z)
    parts, lids = [], []
    for s in (-1, 1):
        lid = [onto(s * a, b) for a, b in ((.060, .012), (.088, -.012), (.122, -.016), (.155, .004), (.176, .034))]
        lids.append(tube("lid", lid, (.0085, .006), dark, 5, 4))
    parts.append(tube("mouthl", [onto(0, -.082), onto(-.022, -.108), onto(-.055, -.106)], .0045, dark, 5, 4))
    parts.append(tube("mouthr", [onto(0, -.082), onto(.022, -.108), onto(.055, -.106)], .0045, dark, 5, 4))
    n = onto(0, -.045, 0)
    from shape import turned
    nose = turned("nose", [(.004, -.022), (.018, -.012), (.030, .006), (.026, .017), (.006, .020)], pink, (0, 0, 0), 10, smooth=80)
    nose.data.transform(Matrix.Translation(n) @ TURN.to_4x4() @ Matrix.Diagonal((1, .6, 1, 1)))
    parts.append(nose)
    return parts, lids


def open_eyes():
    """For the moment the power is cut. Hidden in the still picture."""
    rim = mats.flat("eyerim", (.02, .008, .005), .5, .2)
    iris = mats.glow("iris", (.62, .36, .05), .35)
    dark = mats.flat("pupil", (.002, .002, .002), .3, .1)
    glint = mats.glow("glint", (1, .95, .85), 1.0)
    parts = []
    for s in (-1, 1):
        for w, h, out, dx, dz, m in ((.066, .050, .012, 0, 0, rim), (.055, .040, .016, 0, 0, iris), (.024, .037, .020, 0, 0, dark), (.010, .010, .024, .016, .016, glint)):
            pts = []
            for i in range(18):
                a = 2 * math.pi * i / 18
                x, z = s * .118 + dx + w * math.cos(a), .016 + dz + h * math.sin(a) + .10 * s * w * math.cos(a) * (0 if m is glint else 1)
                pts.append(HEAD + TURN @ Vector((x, -.262 - out + .28 * abs(abs(x) - .06) ** 1.0 * .5, z)))
            o = mesh("eye", pts, [tuple(range(18))], m, 0)
            parts.append(o)
    return parts


def fur(o, count, length, seed=3):
    """Short fur, combed the way it grows: from the nose back, along the body, down to the toes."""
    rng = np.random.default_rng(seed)
    me = o.data
    me.calc_loop_triangles()
    tri = np.empty(len(me.loop_triangles) * 3, np.int32)
    me.loop_triangles.foreach_get("vertices", tri)
    tri = tri.reshape(-1, 3)
    p = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", p)
    nn = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("normal", nn)
    p, nn = p.reshape(-1, 3), nn.reshape(-1, 3)
    a, b, c = p[tri[:, 0]], p[tri[:, 1]], p[tri[:, 2]]
    size = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    pick = rng.choice(len(tri), count, p=size / size.sum())
    u, v = rng.random(count), rng.random(count)
    over = u + v > 1
    u[over], v[over] = 1 - u[over], 1 - v[over]
    w = np.stack((1 - u - v, u, v), 1).astype(np.float32)
    root = (p[tri[pick]] * w[..., None]).sum(1)
    n = (nn[tri[pick]] * w[..., None]).sum(1)
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    # which way the hair lies
    way = np.tile(np.array((1.0, -.10, -.30), np.float32), (count, 1))
    tl = np.array(TAIL, np.float32)
    best = np.full(count, 9.0, np.float32)
    for q0, q1 in zip(tl, tl[1:]):
        ab = q1 - q0
        t = np.clip(((root - q0) @ ab) / (ab @ ab), 0, 1)
        dd = np.linalg.norm(root - q0 - t[:, None] * ab, axis=1)
        near = dd < best
        best[near] = dd[near]
        on = near & (dd < .13)
        way[on] = ab / np.linalg.norm(ab)
    legs = (root[:, 1] < .55) & (root[:, 2] < TOP + .24) & (root[:, 0] < -2.1)
    way[legs] = (-.25, -1, -.15)
    T = np.asarray(TURN, np.float32)
    q = (root - np.asarray(HEAD, np.float32)) @ T
    head = np.linalg.norm(q, axis=1) < .44
    away = q - np.array((0, -.27, -.03), np.float32)
    way[head] = (away @ T.T)[head]
    ears = head & (q[:, 2] > .19) & (np.abs(q[:, 0]) > .08)
    way[ears] = (np.stack((np.sign(q[:, 0]) * .25, np.zeros(count), np.ones(count)), 1).astype(np.float32) @ T.T)[ears]
    way += rng.normal(0, .16, way.shape).astype(np.float32)
    way /= np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-5)
    way -= n * (way * n).sum(1, keepdims=True)
    flat = np.linalg.norm(way, axis=1)          # small where the skin turns towards the way the hair lies: toes, nose, tail tip
    way /= np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-5)
    k = np.ones(count, np.float32)
    k[head] = .62
    # hardly any on the face, or it hides the eyes and the mouth
    face = np.clip((-.06 - q[:, 1]) / .12, 0, 1) * head
    k *= 1 - .86 * face
    k[ears] = .20
    k[legs] = .20
    ruff = (~head) & (np.linalg.norm(q, axis=1) < .72)
    k[ruff & ~legs] = 1.25
    k *= np.clip(flat * 1.25, .30, 1)
    k[face > .9] = np.minimum(k[face > .9], .09)
    k *= length * rng.uniform(.65, 1.2, count).astype(np.float32)
    lift = rng.uniform(.18, .42, count).astype(np.float32)[:, None]
    # each hair is three pieces that bend down to the skin
    pts = np.empty((count, 4, 3), np.float32)
    pts[:, 0] = root - n * .006
    for i, (along, up) in enumerate(((.30, .85), (.66, 1.25), (1.0, 1.35)), 1):
        pts[:, i] = root + way * (along * k)[:, None] + n * (up * lift[:, 0] * k)[:, None]
    # colour from the skin under the root, a little different for each hair
    tone = coat(root, n)
    tone *= rng.uniform(.80, 1.18, (count, 1)).astype(np.float32)
    data = bpy.data.hair_curves.new("fur")
    data.add_curves([4] * count)
    data.attributes["position"].data.foreach_set("vector", pts.ravel())
    r = data.attributes.get("radius") or data.attributes.new("radius", "FLOAT", "POINT")
    r.data.foreach_set("value", np.tile(np.array((.0017, .0016, .0012, .0003), np.float32), count))
    col = data.attributes.new("coat", "FLOAT_COLOR", "CURVE")
    col.data.foreach_set("color", np.concatenate((np.clip(tone, 0, 1), np.ones((count, 1), np.float32)), 1).ravel())
    hair = bpy.data.objects.new("fur", data)
    bpy.context.scene.collection.objects.link(hair)
    m = mats.Mat("fur_hair")
    at = m.add("Attribute", attribute_name="coat")
    m.set(Base_Color=at.outputs["Color"], Roughness=.55, Specular_IOR_Level=.25)
    data.materials.append(m.m)
    return hair
