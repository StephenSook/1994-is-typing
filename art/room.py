"""Builds the back room, and makes everything the site needs from it.

  blender -b -P art/room.py -- look     OUT.png [--px 1440] [--samples 64] [--light night] [--window 1280x800]   one picture to judge
  blender -b -P art/room.py -- stills   OUT_DIR                 the still pictures: day, night, and the old screen's light alone
  blender -b -P art/room.py -- bake     OUT_DIR                 the same three lights in textures, and the .glb
  blender -b -P art/room.py -- bits     OUT_DIR                 small pictures for the room without 3D
  blender -b -P art/room.py -- places   apps/web/public/room/places.json
  blender -b -P art/room.py -- blend    art/room.blend

art/build.sh runs all of them in order and packs the results.
"""
import json
import math
import pathlib
import sys
import time

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import cat  # noqa: E402
import mats  # noqa: E402
import things  # noqa: E402
import view  # noqa: E402


def clean():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    r = sc.render
    r.engine = "CYCLES"
    pf = bpy.context.preferences.addons["cycles"].preferences
    try:
        pf.compute_device_type = "METAL"
        pf.get_devices()
        for d in pf.devices:
            d.use = d.type == "METAL"
        sc.cycles.device = "GPU"
    except TypeError:
        sc.cycles.device = "CPU"
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 7
    sc.cycles.diffuse_bounces = 4
    sc.cycles.glossy_bounces = 3
    sc.cycles.sample_clamp_indirect = 6
    sc.cycles.blur_glossy = 1
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Punchy"
    sc.view_settings.exposure = 0
    r.image_settings.file_format = "PNG"
    r.image_settings.color_depth = "16"
    return sc


def camera(sc):
    cam = bpy.data.cameras.new("eye")
    o = bpy.data.objects.new("eye", cam)
    sc.collection.objects.link(o)
    sc.camera = o
    o.location = view.EYE
    o.rotation_euler = (math.pi / 2, 0, 0)
    cam.lens, cam.sensor_width, cam.sensor_fit = view.LENS_MM, 36, "HORIZONTAL"
    cam.shift_x, cam.shift_y = view.SHIFT_X, view.SHIFT_Y
    return o


def aim(o, to):
    o.rotation_euler = (Vector(to) - o.location).to_track_quat("-Z", "Y").to_euler()


def area(name, at, to, size, watts, colour, size_y=None, spread=180):
    l = bpy.data.lights.new(name, "AREA")
    l.energy, l.color, l.size, l.spread = watts, colour, size, math.radians(spread)
    if size_y:
        l.shape, l.size_y = "RECTANGLE", size_y
    o = bpy.data.objects.new(name, l)
    bpy.context.scene.collection.objects.link(o)
    o.location = at
    aim(o, to)
    return o


def lights(sc, lamp):
    """Evening. The last sun comes through the shop's door, the sky fills in blue, and the lamp does the rest."""
    made = {}
    w = sc.world = bpy.data.worlds.new("room")
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (.20, .27, .40, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = .085
    # the sun, low and red, through a door with four panes
    s = bpy.data.lights.new("sun", "SUN")
    s.energy, s.color, s.angle = 9.0, (1, .52, .24), .016
    sun = bpy.data.objects.new("sun", s)
    sc.collection.objects.link(sun)
    sun.location = (-8, -14, 9)
    hit = Vector((3.5, 6.2, 2.45))
    way = Vector((.50, 1.0, -.235)).normalized()
    sun.rotation_euler = way.to_track_quat("-Z", "Y").to_euler()
    made["sun"] = sun
    side = way.cross(Vector((0, 0, 1))).normalized()
    up = side.cross(way).normalized()
    at = hit - way * 26
    solid = mats.flat("gobo", (0, 0, 0), 1, 0)
    def plate(a, b, w_, h_):
        from shape import mesh
        c = at + side * a + up * b
        v = [c + side * (sx * w_ / 2) + up * (sz * h_ / 2) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        o = mesh("gobo", v, [(0, 1, 2, 3)], solid, 0)
        o.visible_camera = o.visible_glossy = o.visible_diffuse = o.visible_transmission = False
        return o
    W, H, bar = 4.9, 4.3, .17
    for a, b, w_, h_ in ((-22 - W / 2, 0, 44, 60), (22 + W / 2, 0, 44, 60), (0, 22 + H / 2, W, 44), (0, -22 - H / 2, W, 44), (0, 0, bar, H), (0, .45, W, bar), (0, -.95, W, bar * .6), (-W / 4 - .02, 0, bar * .5, H), (W / 4 + .02, 0, bar * .5, H)):
        plate(a, b, w_, h_)
    made["sky"] = area("sky", (-7.5, -9, 7.5), (-.5, 0, 1.6), 5, 700, (.50, .64, 1.0), 4)
    made["front"] = area("front", (3.2, -15, 7.6), (-.6, -1, 1.8), 4.5, 295, (1.0, .80, .60), 3)
    if lamp:
        c, k = lamp["middle"], lamp["k"]
        b = bpy.data.lights.new("lamp", "POINT")
        b.energy, b.color, b.shadow_soft_size = 1300, (1, .57, .25), .12
        o = bpy.data.objects.new("lamp", b)
        sc.collection.objects.link(o)
        o.location = c + Vector((0, -.05, -14 * k))
        made["lamp"] = o
        # light that comes back from the rack and the bench to the wall, and out of the slots on top of the shade
        for name, at, watts, soft in (("back", (-5.0, 3.1, 1.9), 85, .8), ("slots", tuple(c + Vector((.35, .25, 1.15))), 34, .25)):
            b = bpy.data.lights.new(name, "POINT")
            b.energy, b.color, b.shadow_soft_size = watts, (1, .56, .25), soft
            o = bpy.data.objects.new(name, b)
            sc.collection.objects.link(o)
            o.location = at
            o.visible_glossy = False
            made[name] = o
    # a little more light for the paper with the name, and for nothing else: it is the first thing to read
    made["name"] = area("name", (-2.6, -7, 5.6), (-2.1, 1.6, 4.1), 2.2, NAME_LIGHT, (1, .86, .68))
    only = bpy.data.collections.new("name_only")
    for o in bpy.data.objects:
        if o.name.startswith(("name_strip", "clip")):
            only.objects.link(o)
    made["name"].light_linking.receiver_collection = only
    # what the two screens give to the room. The camera does not see these
    gx = (view.GLASS[0] + view.GLASS[2] / 2 - view.PX) / view.per_unit(16)
    gz = view.EYE[2] - (view.GLASS[1] + view.GLASS[3] / 2 - view.PY) / view.per_unit(16)
    made["screen"] = area("screen", (gx, -.115, gz), (gx, -9, gz), 3.9, 34, (.30, .78, .84), 2.55)
    px, py, pw, ph, _ = view.PHONE
    cx, _, cz = view.world(px + pw / 2, py + ph / 2, view.PHONE_D)
    made["phone"] = area("phone", (cx, view.PHONE_D + view.EYE[1] - .02, cz), (cx, -30, cz), 1.05, 11, (.86, .93, 1), 2.05)
    for k in ("screen", "phone"):
        made[k].visible_camera = made[k].visible_glossy = False
    return made


NAME_LIGHT = 700


def set_light(sc, made, which):
    """day: evening with the lamp on. night: lamp off, the moon in the same window. glow: only the old screen."""
    if which == "day":
        made["screen"].data.energy = 0          # the page brings this light by itself, with a value from 0 to 1
        return
    bulb = bpy.data.materials["bulb"].node_tree.nodes["Principled BSDF"].inputs["Emission Strength"]
    sky = sc.world.node_tree.nodes["Background"].inputs[1]
    for k in ("lamp", "back", "slots"):
        made[k].data.energy = 0
    if which == "night":
        bulb.default_value = .02
        sky.default_value = .06
        made["screen"].data.energy = 0
        for k, watts, colour in (("sun", 1.5, (.40, .58, 1)), ("sky", 330, (.36, .52, 1)), ("front", 72, (.55, .68, 1)), ("name", NAME_LIGHT * .42, (.74, .85, 1))):
            made[k].data.energy, made[k].data.color = watts, colour
    if which == "glow":
        bulb.default_value = 0
        sky.default_value = 0
        for k, o in made.items():
            o.data.energy = 0
        made["screen"].data.energy = 420
        made["screen"].visible_glossy = True
        for m in ("phone_light", "iris", "glint", "amber"):
            if m in bpy.data.materials:
                bpy.data.materials[m].node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 0


def build(dense=True, live=False):
    """All objects. dense: the cat with fur for the still. live: the light cat for the web."""
    sc = clean()
    camera(sc)
    look = things.Look()
    still, info = [], {}
    still += things.bench(look) + things.wall(look) + things.monitor(look) + things.computer(look) + things.sticky(look)
    still += things.keyboard(look)
    ph, stand = things.phone(look)
    still += ph + things.cabinet(look, stand)
    r, info["disks"] = things.rack(look)
    still += r
    l, info["lamp"] = things.lamp(look)
    still += l + things.strip(look)
    sp, slips = things.spike(look)
    still += sp + things.bell(look)
    pr, paper, info["paper_length"] = things.printer(look)
    still += pr + things.clock(look) + things.name_strip(look) + things.far_ends(look)
    info["slips"], info["paper"] = slips, paper
    if dense:
        c = cat.body("cat_dense", .0125, cat.fur_mat())
        cat.fur(c, 700000, .062).matrix_world = cat.PLACE
        c.data.transform(cat.PLACE)
        info["cat"] = c
    if live:
        c = cat.body("cat", .02, cat.fur_mat(), 5200)
        things.move("cat", c)
        info["cat_live"] = c
        from shape import join
        c.data.transform(cat.PLACE)
        things.move("cat_eyes", join("cat_eyes", cat.open_eyes())).data.transform(cat.PLACE)
    if dense or live:
        from shape import join
        lines, lids = cat.face_lines(look)
        things.move("cat_lines", join("cat_lines", lines)).data.transform(cat.PLACE)
        things.move("cat_lids", join("cat_lids", lids)).data.transform(cat.PLACE)
    return sc, info


def trim_paper(info, length):
    """The still shows only the paper that is out before anything was printed."""
    o = info["paper"]
    import bmesh
    b = bmesh.new()
    b.from_mesh(o.data)
    lay = b.loops.layers.uv.active
    gone = [f for f in b.faces if min(l[lay].uv.y for l in f.loops) > length]
    bmesh.ops.delete(b, geom=gone, context="FACES")
    b.to_mesh(o.data)
    b.free()


def shoot(sc, path, px, samples):
    sc.render.resolution_x, sc.render.resolution_y = px, round(px * view.H / view.W)
    sc.cycles.samples = samples
    sc.render.filepath = str(path)
    t = time.time()
    bpy.ops.render.render(write_still=True)
    print(f"render {path} {time.time() - t:.0f}s")


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else ["look", "/tmp/room.png"]
    what, target = argv[0], argv[1]
    def opt(name, default):
        return argv[argv.index(name) + 1] if name in argv else default
    if what == "look":
        sc, info = build()
        for o in info["slips"]:
            o.hide_render = "--slips" not in argv
        trim_paper(info, REST_PAPER)
        made = lights(sc, info["lamp"])
        set_light(sc, made, opt("--light", "day"))
        if "--only" in argv:
            for k, o in made.items():
                if k not in opt("--only", "").split(","):
                    o.data.energy = 0
            sc.world.node_tree.nodes["Background"].inputs[1].default_value = 0
        px = int(opt("--px", view.W))
        cut = [float(v) for v in opt("--crop", "").split(",") if v]
        if "--window" in argv:                 # what a window of this size shows
            w, h = (int(v) for v in opt("--window", "").split("x"))
            k, x0, y0 = view.frame(w, h)
            cut, px = [x0, y0, x0 + w / k, y0 + h / k], round(view.W * k)
        if cut:
            r = sc.render
            r.use_border = r.use_crop_to_border = True
            ox, oy, pw, ph = view.PLATE
            r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = (cut[0] - ox) / pw, (cut[2] - ox) / pw, 1 - (cut[3] - oy) / ph, 1 - (cut[1] - oy) / ph
        shoot(sc, target, px, int(opt("--samples", 64)))

    if what == "stills":
        stills(pathlib.Path(target), int(opt("--px", 4480)), int(opt("--samples", 200)))
    if what == "bake":
        live(pathlib.Path(target), int(opt("--size", 2048)), int(opt("--samples", 256)))
    if what == "bits":
        bits(pathlib.Path(target), int(opt("--samples", 160)))
    if what == "places":
        write_places(pathlib.Path(target))
    if what == "blend":
        sc, info = build()
        for o in info["slips"]:
            o.hide_render = True
        trim_paper(info, REST_PAPER)
        lights(sc, info["lamp"])
        bpy.ops.wm.save_as_mainfile(filepath=str(pathlib.Path(target).resolve()), compress=True)


def pixels(path):
    img = bpy.data.images.load(str(path))
    img.colorspace_settings.name = "Non-Color"
    a = np.empty(img.size[0] * img.size[1] * 4, np.float32)
    img.pixels.foreach_get(a)
    a = a.reshape(img.size[1], img.size[0], 4)[::-1].copy()
    bpy.data.images.remove(img)
    return a


def save(a, path):
    h, w = a.shape[:2]
    img = bpy.data.images.new("out", w, h, float_buffer=False)
    img.colorspace_settings.name = "Non-Color"
    if a.shape[2] == 3:
        a = np.concatenate((a, np.ones((h, w, 1), np.float32)), 2)
    img.pixels.foreach_set(np.clip(a[::-1], 0, 1).astype(np.float32).ravel())
    img.filepath_raw = str(path)
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


def light_the_phone(a, colour):
    """The phone's empty page has the exact colour of the real page, so the form comes in without a flash."""
    k = a.shape[1] / view.W
    x, y, w, h, r = (v * k for v in (view.PHONE[0] - view.PLATE[0], view.PHONE[1] - view.PLATE[1], *view.PHONE[2:]))
    yy, xx = np.mgrid[0:a.shape[0], 0:a.shape[1]].astype(np.float32) + .5
    dx = np.maximum(np.abs(xx - x - w / 2) - (w / 2 - r), 0)
    dy = np.maximum(np.abs(yy - y - h / 2) - (h / 2 - r), 0)
    cover = np.clip(r + .5 - np.hypot(dx, dy), 0, 1)[..., None]
    a[..., :3] += (np.array(colour, np.float32) - a[..., :3]) * cover
    return a


PAGE = (0xF6 / 255, 0xF5 / 255, 0xF0 / 255)
REST_PAPER = 1.15
LIGHTS = ("day", "night", "glow")


def stills(out, px, samples):
    """The picture everybody sees first, by day and by night, and the light of the old screen alone."""
    out.mkdir(parents=True, exist_ok=True)
    sc, info = build()
    for o in info["slips"]:
        o.hide_render = True            # the spike is empty until a real job waits
    trim_paper(info, REST_PAPER)
    made = lights(sc, info["lamp"])
    sc.render.dither_intensity = 1.0
    for which in LIGHTS:
        set_light(sc, made, which)
        shoot(sc, out / f"raw-{which}.png", px if which != "glow" else px // 2, samples)
        save(light_the_phone(pixels(out / f"raw-{which}.png"), PAGE if which != "glow" else (0, 0, 0)), out / f"still-{which}.png")


# ---- small pictures for the room without 3D: papers on the spike, and what changes when the power is cut

LOW = ("cat", "catDay", "note", "rocker")         # the last row of the sheet


def bits_plan(info):
    """Where the small pictures lie in the room, and where in their own sheet. All in points."""
    def around(points, grow):
        pts = [view.pixel(*p) for p in points]
        x0, y0 = math.floor(min(p[0] for p in pts) - grow), math.floor(min(p[1] for p in pts) - grow)
        return [x0, y0, math.ceil(max(p[0] for p in pts) + grow) - x0, math.ceil(max(p[1] for p in pts) + grow) - y0]
    slips = info["slips"]
    spots = {"spike": around([v.co for o in slips for v in o.data.vertices], 16)}
    left = math.ceil(view.PHONE[0] + view.PHONE[2] + 1)      # up to the glass of the phone
    x, y, w, h = spots["spike"]
    spots["spike"] = [max(x, left), y, x + w - max(x, left), h]
    def name(n):
        return next(o for o in bpy.data.objects if o.name == n)
    note = name("note")
    shift = note_down(note)
    spots["note"] = around([v.co for v in note.data.vertices] + [shift @ v.co for v in note.data.vertices], 14)
    spots["rocker"] = around([v.co for v in name("rocker").data.vertices], 8)
    lids = [v.co for v in name("cat_lids").data.vertices]
    mid = sum((Vector(p) for p in lids), Vector()) / len(lids)
    x, y = (round(v) for v in view.pixel(*mid))
    spots["cat"] = [x - 92, y - 104, 216, 158]      # her head, asleep and awake, and the neck that follows it
    wide = spots["spike"][2] * len(slips)
    sheet, x = {}, 0
    spots["catDay"] = spots["cat"]
    for n in LOW:
        sheet[n] = {"at": spots[n], "sheet": [x, spots["spike"][3] * 2]}
        x += spots[n][2]
    sheet["spike"] = {"at": spots["spike"], "sheet": [0, 0]}
    return {**sheet, "count": len(slips), "width": max(wide, x), "height": spots["spike"][3] * 2 + max(spots[n][3] for n in LOW)}


# The page turns things in the directions of three.js: x right, y up, z to us.
TURNED = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))


def turned_about(point, turns, shift):
    m = Matrix.Identity(4)
    for axis, angle in turns:
        m = Matrix.Rotation(angle, 4, axis) @ m
    p = (TURNED @ point.to_4d()).to_3d()
    whole = Matrix.Translation(Vector(shift)) @ Matrix.Translation(p) @ m @ Matrix.Translation(-p)
    return TURNED.inverted() @ whole @ TURNED


def note_down(note):
    """The same fall as in scene.ts."""
    vs = [v.co for v in note.data.vertices]
    mid = Vector([(min(v[i] for v in vs) + max(v[i] for v in vs)) / 2 for i in range(3)])
    return turned_about(mid, [("Z", -.24)], (.05, -.25, .05))


def wake(info):
    """The cat lifts her head, by the same turn as in scene.ts."""
    head = turned_about(cat.PLACE @ cat.HEAD + Vector((.3, .12, -.2)) * cat.SIZE, [("Z", -.20), ("Y", .34), ("X", -.10)], (-.02, .15, .04))
    back = cat.PLACE.inverted()
    def follow(data, inside):
        n = len(data)
        p = np.empty(n * 3, np.float32)
        data.foreach_get("vector" if inside else "co", p)
        p = p.reshape(n, 3)
        local = p if inside else p @ np.array(back.to_3x3(), np.float32).T + np.array(back.translation, np.float32)
        m = back @ head @ cat.PLACE if inside else head
        w = cat.weights(local)[:, :1]
        p += (p @ np.array(m.to_3x3(), np.float32).T + np.array(m.translation, np.float32) - p) * w
        data.foreach_set("vector" if inside else "co", p.ravel())
    follow(info["cat"].data.vertices, False)
    for o in bpy.data.objects:
        if o.type == "CURVES":
            follow(o.data.attributes["position"].data, True)
            o.data.update_tag()
        if o.name in ("cat_lines", "cat_eyes"):
            o.data.transform(head)
        if o.name == "cat_lids":
            o.hide_render = True
    info["cat"].data.update()


def bits(out, samples):
    """Papers one by one, then the cut, each only where something changed. room-bits.png holds them all."""
    from shape import join
    out.mkdir(parents=True, exist_ok=True)
    sc, info = build()
    trim_paper(info, REST_PAPER)
    plan = bits_plan(info)
    made = lights(sc, info["lamp"])
    k = 2
    sheet = np.zeros((plan["height"] * k, plan["width"] * k, 4), np.float32)
    def take(name, x, y):
        ax, ay, w, h = plan[name]["at"]
        r = sc.render
        r.use_border = r.use_crop_to_border = True
        ox, oy, pw, ph = view.PLATE
        r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = (ax - ox) / pw, (ax + w - ox) / pw, 1 - (ay + h - oy) / ph, 1 - (ay - oy) / ph
        shoot(sc, out / "bit.png", view.W * k, samples)
        a = pixels(out / "bit.png")[:h * k, :w * k]
        a[..., 3] = 1             # the page makes the edges soft
        sheet[y * k:y * k + a.shape[0], x * k:x * k + a.shape[1]] = a
    def by_day():
        """Remembers the day, to come back to it after the night."""
        bulb = bpy.data.materials["bulb"].node_tree.nodes["Principled BSDF"].inputs["Emission Strength"]
        sky = sc.world.node_tree.nodes["Background"].inputs[1]
        was = [(o.data, o.data.energy, tuple(o.data.color)) for o in made.values()], bulb.default_value, sky.default_value
        def back():
            for d, energy, colour in was[0]:
                d.energy, d.color = energy, colour
            bulb.default_value, sky.default_value = was[1:]
        return back
    for row, which in enumerate(("day", "night")):
        set_light(sc, made, which)
        if which == "day":
            day_again = by_day()
        for n in range(len(info["slips"])):
            for i, o in enumerate(info["slips"]):
                o.hide_render = i > n
            take("spike", n * plan["spike"]["at"][2], row * plan["spike"]["at"][3])
    join("cat_eyes", cat.open_eyes()).data.transform(cat.PLACE)
    wake(info)
    note = next(o for o in bpy.data.objects if o.name == "note")
    note.data.transform(note_down(note))
    bpy.data.materials["amber"].node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 0
    for name in LOW:
        if name != "catDay":
            take(name, *plan[name]["sheet"])
    day_again()
    take("catDay", *plan["catDay"]["sheet"])
    save(sheet, out / "room-bits.png")


def live(out, size, samples):
    """Light into textures, three times, then everything into one .glb."""
    import bake
    out.mkdir(parents=True, exist_ok=True)
    sc, info = build(dense=False, live=True)
    bake.no_holes(sc)
    # the pattern of the paper moves in the live room, so only the light on it is measured
    white = mats.Mat("white_paper")
    white.set(Base_Color=PAPER_WHITE, Roughness=.85, Specular_IOR_Level=.2)
    info["paper"].data.materials[0] = white.m
    drawer = things.MOVES["drawer"]
    drawer.data.transform(Matrix.Translation((0, -DRAWER_OUT, 0)))      # open while the light is measured, so its inside is lit
    things.MOVES["note"].data.transform(Matrix.Translation((0, -NOTE_OUT, 0)))         # away from the case, so the case behind it is lit
    no_shadow(things.MOVES["note"])
    no_shadow(bpy.data.objects["bulb"])       # one object can be told so, but the bake makes one object of everything
    made = lights(sc, info["lamp"])
    room, parts = bake.merge(list(things.MOVES))
    bake.unwrap(room)
    pictures = []
    for which in LIGHTS:
        set_light(sc, made, which)
        t = time.time()
        bake.bake(room, size if which != "glow" else size // 2, samples, out / f"light-{which}.png")
        print(f"bake {which} {time.time() - t:.0f}s")
        bake.webp(out / f"light-{which}.png", out / f"light-{which}.webp", 72)
        pictures.append((f"light-{which}", out / f"light-{which}.webp"))
    bake.write_glb(room, parts, {"drawer": (0, DRAWER_OUT, 0), "note": (0, NOTE_OUT, 0)}, pictures, out / "room-plain.glb")


def no_shadow(o):
    """Light goes through it, so it is lit itself but darkens nothing behind it."""
    for m in o.data.materials:
        t = m.node_tree
        end = next(n for n in t.nodes if n.type == "OUTPUT_MATERIAL").inputs["Surface"]
        ray, either, clear, mix = (t.nodes.new(k) for k in ("ShaderNodeLightPath", "ShaderNodeMath", "ShaderNodeBsdfTransparent", "ShaderNodeMixShader"))
        either.operation = "MAXIMUM"
        t.links.new(ray.outputs["Is Shadow Ray"], either.inputs[0])
        t.links.new(ray.outputs["Is Diffuse Ray"], either.inputs[1])
        t.links.new(either.outputs[0], mix.inputs[0])
        t.links.new(end.links[0].from_socket, mix.inputs[1])
        t.links.new(clear.outputs[0], mix.inputs[2])
        t.links.new(mix.outputs[0], end)


DRAWER_OUT = .52
NOTE_OUT = 2.2
PAPER_WHITE = (.847, .82, .694)      # the same white that form_paper() starts from, as light


def write_places(path):
    """The camera and every place, for the page. The numbers come from the same meshes that are drawn."""
    from ink import A
    sc, info = build(dense=False, live=True)
    def box(names, grow=3):
        pts = [view.pixel(*v.co) for n in names for o in bpy.data.objects if o.name == n or o.name.startswith(n + ".") for v in o.data.vertices]
        x0, y0, x1, y1 = min(p[0] for p in pts) - grow, min(p[1] for p in pts) - grow, max(p[0] for p in pts) + grow, max(p[1] for p in pts) + grow
        ox, oy, pw, ph = view.PLATE
        x0, y0, x1, y1 = max(ox, x0), max(oy, y0), min(ox + pw, x1), min(oy + ph, y1)
        far = [v.co.y for n in names for o in bpy.data.objects if o.name == n or o.name.startswith(n + ".") for v in o.data.vertices]
        return {"x": round(x0, 1), "y": round(y0, 1), "width": round(x1 - x0, 1), "height": round(y1 - y0, 1), "distance": round((min(far) + max(far)) / 2 - view.EYE[1], 2)}
    def keys():
        """What we see of each key: its top and its front, down to the key before it."""
        me = next(o for o in bpy.data.objects if o.name == "keys").data
        n = np.empty(len(me.vertices), np.int32)
        me.attributes["key"].data.foreach_get("value", n)
        pts = np.array([view.pixel(*v.co) for v in me.vertices])
        far = np.array([v.co.y for v in me.vertices]) - view.EYE[1]
        found = {}
        for i, name in enumerate(things.KEYS, 1):
            mine = pts[n == i]
            found[name] = [*mine.min(0), *mine.max(0), far[n == i].mean()]
        for k in found.values():
            for o in found.values():
                if o[1] > k[1] + 4 and o[0] < k[2] - 2 and o[2] > k[0] + 2:
                    k[3] = min(k[3], o[1])
        return {name: {"x": round(k[0], 1), "y": round(k[1], 1), "width": round(k[2] - k[0], 1), "height": round(k[3] - k[1], 1), "distance": round(float(k[4]), 2)} for name, k in found.items()}
    spots = {
        "cat": box(["cat"]), "clock": box(["clock"]), "lamp": box(["shade", "chain"]), "strip": box(["strip", "plug"]),
        "spike": box(["spike", "slip_6"]), "bell": box(["bellbase", "bell_dome", "bell_pin"]), "printer": box(["printer", "paper"]),
        "drawer": box(["cab_top", "drawer"]), "note": box(["note"]), "monitor": box(["monitor"]), "keyboard": box(["kb"]), "phone": box(["phone"]),
    }
    # the printer hides behind the phone, so only its free part can be touched
    p = spots["printer"]
    left = view.PHONE[0] + view.PHONE[2] + 10
    p["width"], p["x"] = round(p["x"] + p["width"] - left, 1), left
    s = spots["spike"]
    s["width"], s["x"] = round(s["x"] + s["width"] - max(s["x"], left), 1), max(s["x"], left)
    extra = {
        "clockFace": {"x": things.CLOCK["px"], "y": things.CLOCK["py"], "radius": things.CLOCK["r"]},
        "clockDistance": things.CLOCK["d"], "diskLabels": info["disks"], "diskDistance": things.RACK["d"], "diskStep": things.RACK["step"],
        "monitorLight": box(["led_monitor"], 0), "machineLight": box(["led_power"], 0), "diskLight": box(["led_disk"], 0),
        "keyLight": box(["led_keys"], 0), "printerLight": box(["led_printer"], 0), "rocker": box(["rocker"], 5),
        "keys": keys(), "bits": bits_plan(info), "restPaper": round(REST_PAPER / info["paper_length"], 4), "paperLength": round(info["paper_length"], 4), "paperWidth": round(things.PRINTER["x1"] - things.PRINTER["x0"] - 1.04, 4),
        "spikeFoot": [round(things.px_x(things.SPIKE["px"], things.SPIKE["d"]), 4), round(things.SPIKE["d"] + view.EYE[1], 4)],
        "drawerOut": DRAWER_OUT, "catHead": [round(v, 4) for v in cat.PLACE @ cat.HEAD], "catSize": cat.SIZE, "chainTop": [round(v, 4) for v in info["lamp"]["chain"]],
    }
    view.write_places(path, {**spots, **extra})
    here = pathlib.Path(__file__).resolve().parent.parent / "apps/web/src/look/room"
    (here / "places.data.json").write_text(path.read_text())
    (here / "letters.json").write_text(json.dumps(A, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
