"""Building blocks for the things in the room: lofts, boxes, tubes and turned shapes."""
import math

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector


def mesh(name, verts, faces, mat, smooth=38, uvs=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.validate()
    lay = me.uv_layers.new(name="UVMap")      # always there: joining keeps only what the first mesh has
    if uvs:
        for loop in me.loops:
            lay.data[loop.index].uv = uvs[loop.vertex_index]
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    if mat:
        me.materials.append(mat)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
        me.set_sharp_from_angle(angle=math.radians(smooth))
    return o


def rounded(w, h, r, n=4):
    """Points of a rectangle with round corners, middle at 0, going anticlockwise."""
    r = max(1e-4, min(r, w / 2 - 1e-4, h / 2 - 1e-4))
    out = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n)
            out.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return out


def loft(name, rings, mat, cap0=True, cap1=True, smooth=38, flip=False, inside=False):
    """Join rings of equal length. Ring order from outside to outside gives outward faces.
    inside: a tube that we look into, like the rim round the glass."""
    n = len(rings[0])
    verts = [Vector(p) for ring in rings for p in ring]
    faces = []
    for k in range(len(rings) - 1):
        for i in range(n):
            j = (i + 1) % n
            f = (k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i)
            faces.append(f[::-1] if flip else f)
    if cap0:
        f = tuple(range(n))
        faces.append(f if flip else f[::-1])
    if cap1:
        f = tuple((len(rings) - 1) * n + i for i in range(n))
        faces.append(f[::-1] if flip else f)
    o = outward(mesh(name, verts, faces, mat, smooth))
    if inside:
        o.data.flip_normals()
    return o


def outward(o):
    """Make every face look away from the inside."""
    b = bmesh.new()
    b.from_mesh(o.data)
    bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    b.to_mesh(o.data)
    b.free()
    return o


def facing(cx, cz, w, h, r, y, n=4):
    """A rounded rectangle that faces us, at depth y."""
    return [(cx + a, y, cz + b) for a, b in rounded(w, h, r, n)]


def lying(cx, cy, w, h, r, z, n=4):
    return [(cx + a, cy + b, z) for a, b in rounded(w, h, r, n)]


def block(name, size, at, mat, bevel=.02, seg=2, rot=(0, 0, 0)):
    """A box with rounded edges. `at` is its middle."""
    x, y, z = (s / 2 for s in size)
    b = min(bevel, x * .95, y * .95, z * .95)
    rings = []
    steps = [(math.sin(math.radians(90 * i / seg)), math.cos(math.radians(90 * i / seg))) for i in range(seg + 1)]
    for s, c in steps:
        rings.append(lying(0, 0, 2 * (x - b + b * s), 2 * (y - b + b * s), b * max(s, .02), -z + b - b * c, seg))
    for s, c in reversed(steps):
        rings.append(lying(0, 0, 2 * (x - b + b * s), 2 * (y - b + b * s), b * max(s, .02), z - b + b * c, seg))
    o = loft(name, rings, mat)
    o.matrix_world = Matrix.Translation(at) @ Euler(rot).to_matrix().to_4x4()
    settle(o)
    return o


def turned(name, profile, mat, at=(0, 0, 0), n=40, rot=(0, 0, 0), smooth=38, cap0=True, cap1=True):
    """A shape made on a lathe: profile is a list of (radius, height)."""
    rings = [[(r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n), z) for i in range(n)] for r, z in profile]
    o = loft(name, rings, mat, cap0, cap1, smooth)
    o.matrix_world = Matrix.Translation(at) @ Euler(rot).to_matrix().to_4x4()
    settle(o)
    return o


def bend(points, steps=6):
    """A smooth line through the points (Catmull-Rom)."""
    p = [Vector(q) for q in points]
    p = [2 * p[0] - p[1]] + p + [2 * p[-1] - p[-2]]
    out = []
    for i in range(1, len(p) - 2):
        a, b, c, d = p[i - 1:i + 3]
        for s in range(steps):
            t = s / steps
            out.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [p[-2]]


def tube(name, points, radius, mat, n=8, steps=6, smooth=60, wave=None):
    """A cord or a wire along a smooth line. `wave(t)` may change the radius."""
    line = bend(points, steps) if steps else [Vector(p) for p in points]
    rings, up = [], Vector((0, 0, 1))
    side = None
    for i, p in enumerate(line):
        d = (line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)]).normalized()
        side = (side - d * side.dot(d)).normalized() if side else d.cross(up if abs(d.z) < .95 else Vector((1, 0, 0))).normalized()
        other = d.cross(side)
        r = (radius[0] + (radius[1] - radius[0]) * i / (len(line) - 1)) if isinstance(radius, tuple) else radius
        r *= wave(i / (len(line) - 1)) if wave else 1
        rings.append([p + side * r * math.cos(2 * math.pi * k / n) + other * r * math.sin(2 * math.pi * k / n) for k in range(n)])
    return loft(name, rings, mat, smooth=smooth, flip=True)


def card(name, corners, mat, uv=((0, 0), (1, 0), (1, 1), (0, 1)), n=1, lift=None):
    """A flat piece with a picture on it. Corners: left bottom, right bottom, right top, left top."""
    a, b, c, d = (Vector(p) for p in corners)
    verts, uvs, faces = [], [], []
    for j in range(n + 1):
        for i in range(n + 1):
            u, v = i / n, j / n
            p = (a * (1 - u) + b * u) * (1 - v) + (d * (1 - u) + c * u) * v
            if lift:
                p = p + lift(u, v)
            verts.append(p)
            uvs.append((uv[0][0] + (uv[1][0] - uv[0][0]) * u, uv[0][1] + (uv[3][1] - uv[0][1]) * v))
    for j in range(n):
        for i in range(n):
            k = j * (n + 1) + i
            faces.append((k, k + 1, k + n + 2, k + n + 1))
    return mesh(name, verts, faces, mat, 60, uvs)


def settle(o):
    """Move the object's place into its points, so every mesh lives in room coordinates."""
    o.data.transform(o.matrix_world)
    o.matrix_world = Matrix.Identity(4)


def flat_uv(o, axis_u, axis_v, box):
    """Lay a picture over a mesh from one side: box is (u0, v0, u1, v1) in room units."""
    me = o.data
    lay = me.uv_layers.get("UVMap") or me.uv_layers.new(name="UVMap")
    for loop in me.loops:
        p = me.vertices[loop.vertex_index].co
        lay.data[loop.index].uv = ((p[axis_u] - box[0]) / (box[2] - box[0]), (p[axis_v] - box[1]) / (box[3] - box[1]))


def join(name, objects):
    objects = [o for o in objects if o]
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    o.data.name = name
    return o
