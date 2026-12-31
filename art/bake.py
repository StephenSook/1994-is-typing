"""The light, put into one picture for the lamp on and one for the lamp off, and the room as a .glb.

Only faces that can ever be seen get a place in the picture. The eye moves on a straight
line between two points, so a face that looks away from both ends is never seen."""
import json
import math
import pathlib
import struct
import subprocess

import bpy
import numpy as np

import things
import view
from mathutils import Vector

CLOSE_EYE = ((view.GLASS[0] + view.GLASS[2] / 2 - view.PX) / view.per_unit(16), -7.0, view.EYE[2] - (view.GLASS[1] + view.GLASS[3] / 2 - view.PY) / view.per_unit(16))
# how sharp each kind of thing is in the picture, compared with the monitor's front
SHARE = {"wall": .22, "bench": .30, "paper": .55, "cat": 1.2, "drawer": .8, "slip": .1}
ALWAYS = ("paper", "cat_lines", "cat_lids", "cat_eyes")
LOOSE = ("cat", "cat_lines", "cat_lids", "cat_eyes", "drawer", "note", "chain")       # these turn, so keep a little more of them


def grab(me):
    n = len(me.vertices)
    p = np.empty(n * 3, np.float32)
    me.vertices.foreach_get("co", p)
    return p.reshape(-1, 3)


def seen(me, slack):
    """For each face: can the eye ever see its front?"""
    c = np.empty(len(me.polygons) * 3, np.float32)
    n = np.empty(len(me.polygons) * 3, np.float32)
    me.polygons.foreach_get("center", c)
    me.polygons.foreach_get("normal", n)
    c, n = c.reshape(-1, 3), n.reshape(-1, 3)
    ok = np.zeros(len(c), bool)
    for eye in (view.EYE, CLOSE_EYE):
        d = np.asarray(eye, np.float32) - c
        ok |= (d * n).sum(1) / np.linalg.norm(d, axis=1) > -slack
    return ok


def no_holes(sc):
    """Blender draws both sides of a face, the page only the front. Stop if the eye meets a back."""
    bpy.context.view_layer.update()
    now = bpy.context.evaluated_depsgraph_get()
    for eye in (Vector(view.EYE), Vector(CLOSE_EYE)):
        backs, rays = {}, 0
        for px in range(-380, 1840, 8):
            for py in range(-170, 1080, 8):
                to = Vector(((px - view.PX) / view.per_unit(16), 0, view.EYE[2] - (py - view.PY) / view.per_unit(16)))
                way = (to - eye).normalized()
                hit, _, normal, _, o, _ = sc.ray_cast(now, eye, way)
                rays += hit
                if hit and normal.dot(way) > .02:
                    backs[o.name] = backs.get(o.name, 0) + 1
        bad = {name: n for name, n in backs.items() if n > 60}
        if bad or rays < 30000:
            raise SystemExit(f"faces turned away from the eye: {bad}, {rays} rays")


def merge(moving):
    """Everything becomes one mesh, so the light is measured once. Each face remembers its part."""
    from shape import join
    for o in list(bpy.data.objects):
        if o.type == "MESH" and o.modifiers:
            bpy.context.view_layer.objects.active = o
            for m in list(o.modifiers):
                bpy.ops.object.modifier_apply(modifier=m.name)
    parts = ["static"] + moving
    all_of_them = [o for o in bpy.data.objects if o.type == "MESH" and not o.name.startswith("gobo")]
    for o in all_of_them:
        me, name = o.data, o.name
        n = len(me.polygons)
        kind = next((k for k in SHARE if name.startswith(k)), "")
        me.attributes.new("share", "FLOAT", "FACE").data.foreach_set("value", np.full(n, SHARE.get(kind, 1.0), np.float32))
        me.attributes.new("part", "INT", "FACE").data.foreach_set("value", np.full(n, parts.index(name) if name in parts else 0, np.int32))
        turns = name in LOOSE or name.startswith("slip")
        keep = np.ones(n, bool) if name in ALWAYS or name.startswith("slip") else seen(me, .3 if turns else .002)
        me.attributes.new("keep", "BOOLEAN", "FACE").data.foreach_set("value", keep)
    return join("room", all_of_them), parts


def face_values(me, name, kind):
    out = np.empty(len(me.polygons), kind)
    me.attributes[name].data.foreach_get("value", out)
    return out


def loop_uv(me, layer):
    uv = np.empty(len(me.loops) * 2, np.float32)
    me.uv_layers[layer].data.foreach_get("uv", uv)
    return uv.reshape(-1, 2)


def unwrap(o):
    me = o.data
    lay = me.uv_layers.new(name="Light")
    me.uv_layers["UVMap"].active_render = True
    me.uv_layers.active = lay
    keep, share = face_values(me, "keep", bool), face_values(me, "share", np.float32)
    me.polygons.foreach_set("select", keep)
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.context.tool_settings.mesh_select_mode = (False, False, True)
    bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0, area_weight=0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    # near things and important things get more room
    size = np.empty(len(me.polygons), np.int32)
    me.polygons.foreach_get("loop_total", size)
    face_of = np.repeat(np.arange(len(me.polygons)), size)
    c = np.empty(len(me.polygons) * 3, np.float32)
    me.polygons.foreach_get("center", c)
    d = np.maximum(c.reshape(-1, 3)[:, 1] - view.EYE[1], 6)
    factor = share * np.where(d < 11, 1.7, np.where(d < 18.2, 1.0, .75))
    uv = loop_uv(me, "Light") * factor[face_of][:, None]
    uv[~keep[face_of]] = 0
    me.uv_layers["Light"].data.foreach_set("uv", uv.ravel())
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method="ADD", margin=.0011, shape_method="CONCAVE")
    bpy.ops.object.mode_set(mode="OBJECT")
    uv = loop_uv(me, "Light").copy()
    uv[~keep[face_of]] = 0
    me.uv_layers["Light"].data.foreach_set("uv", uv.ravel())


def bake(o, size, samples, path):
    sc = bpy.context.scene
    img = bpy.data.images.new("light", size, size, float_buffer=True)
    img.colorspace_settings.name = "Linear Rec.709"
    used = {m for m in o.data.materials if m}
    marks = []
    for m in used:
        t = m.node_tree.nodes.new("ShaderNodeTexImage")
        t.image = img
        m.node_tree.nodes.active = t
        marks.append((m, t))
    sc.cycles.samples = samples
    sc.render.bake.view_from = "ACTIVE_CAMERA"
    sc.render.bake.margin = 6
    sc.render.bake.use_clear = True
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.bake(type="COMBINED")
    for m, t in marks:
        m.node_tree.nodes.remove(t)
    st = sc.render.image_settings
    st.file_format, st.color_depth, st.color_mode = "PNG", "8", "RGB"
    img.save_render(str(path), scene=sc)
    bpy.data.images.remove(img)


def primitive(o, part, name, shift):
    """Corner data of one part's seen faces, with equal corners joined."""
    me = o.data
    me.calc_loop_triangles()
    t = np.empty(len(me.loop_triangles) * 3, np.int32)
    me.loop_triangles.foreach_get("loops", t)
    poly = np.empty(len(me.loop_triangles), np.int32)
    me.loop_triangles.foreach_get("polygon_index", poly)
    mine = face_values(me, "keep", bool) & (face_values(me, "part", np.int32) == part)
    t = t.reshape(-1, 3)[mine[poly]].ravel()
    lv = np.empty(len(me.loops), np.int32)
    me.loops.foreach_get("vertex_index", lv)
    p = grab(me)[lv[t]] + np.asarray(shift, np.float32)
    cols = [np.stack((p[:, 0], p[:, 2], -p[:, 1]), 1)]
    for layer in ("Light", "UVMap"):
        uv = loop_uv(me, layer)[t].copy()
        uv[:, 1] = 1 - uv[:, 1]
        cols.append(uv)
    sizes = [3, 2, 2]
    names = ["POSITION", "TEXCOORD_0", "TEXCOORD_1"]
    if name != "paper":
        cols, sizes, names = cols[:2], sizes[:2], names[:2]
    if name == "keys":
        n = np.empty(len(me.vertices), np.int32)
        me.attributes["key"].data.foreach_get("value", n)
        cols.append(n[lv[t]].astype(np.float32)[:, None] / 128)        # between 0 and 1, or the packer leaves it out
        sizes.append(1)
        names.append("_KEY")
    if name == "cat":
        w = np.empty(len(me.vertices) * 3, np.float32)
        me.attributes["_cat"].data.foreach_get("vector", w)
        cols.append(w.reshape(-1, 3)[lv[t]])
        sizes.append(3)
        names.append("_CAT")
    full = np.concatenate(cols, 1).astype(np.float32)
    key = np.round(full * 20000).astype(np.int64)
    _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True)
    full, idx = full[first], back.ravel().astype(np.uint32)
    tri = idx.reshape(-1, 3)
    tri = tri[(tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])]
    out, at = {}, 0
    for n, s in zip(names, sizes):
        out[n] = full[:, at:at + s]
        at += s
    return out, tri.ravel()


def write_glb(o, parts, shifts, pictures, path):
    """A plain .glb: one node for each thing, one picture for each state of the lamp."""
    blob, views, acc, meshes, nodes = bytearray(), [], [], [], []
    def add(data, target=None):
        while len(blob) % 4:
            blob.append(0)
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(data), **({"target": target} if target else {})})
        blob.extend(data)
        return len(views) - 1
    total = 0
    for part, name in enumerate(parts):
        at, idx = primitive(o, part, name, shifts.get(name, (0, 0, 0)))
        total += len(idx) // 3
        attr = {}
        for n, a in at.items():
            acc.append({"bufferView": add(a.tobytes(), 34962), "componentType": 5126, "count": len(a), "type": "SCALAR" if a.shape[1] == 1 else f"VEC{a.shape[1]}", **({"min": a.min(0).tolist(), "max": a.max(0).tolist()} if n == "POSITION" else {})})
            attr[n] = len(acc) - 1
        small = len(at["POSITION"]) < 65535
        acc.append({"bufferView": add(idx.astype(np.uint16 if small else np.uint32).tobytes(), 34963), "componentType": 5123 if small else 5125, "count": len(idx), "type": "SCALAR"})
        meshes.append({"name": name, "primitives": [{"attributes": attr, "indices": len(acc) - 1, "material": 0}]})
        nodes.append({"name": name, "mesh": len(meshes) - 1})
        print(f"part {name}: {len(idx) // 3} triangles, {len(at['POSITION'])} points")
    images = []
    for name, file in pictures:
        images.append({"name": name, "mimeType": "image/webp", "bufferView": add(pathlib.Path(file).read_bytes())})
    doc = {
        "asset": {"version": "2.0", "generator": "art/room.py"},
        "extensionsUsed": ["EXT_texture_webp", "KHR_materials_unlit"], "extensionsRequired": ["EXT_texture_webp"],
        "scene": 0, "scenes": [{"nodes": list(range(len(nodes)))}], "nodes": nodes, "meshes": meshes, "accessors": acc, "bufferViews": views,
        "images": images, "samplers": [{"magFilter": 9729, "minFilter": 9729, "wrapS": 33071, "wrapT": 33071}],
        "textures": [{"sampler": 0, "extensions": {"EXT_texture_webp": {"source": i}}} for i in range(len(images))],
        "materials": [{"name": "light", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}}, "emissiveTexture": {"index": 1}, "occlusionTexture": {"index": 2}, "extensions": {"KHR_materials_unlit": {}}}],
        "buffers": [{"byteLength": 0}],
    }
    while len(blob) % 4:
        blob.append(0)
    doc["buffers"][0]["byteLength"] = len(blob)
    js = json.dumps(doc, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob)))
        f.write(struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(blob), 0x004E4942) + bytes(blob))
    print(f"glb {path}: {total} triangles, {len(blob)} bytes before packing")


def webp(src, dst, quality):
    subprocess.run(["cwebp", "-quiet", "-m", "6", "-q", str(quality), "-sharp_yuv", str(src), "-o", str(dst)], check=True)
