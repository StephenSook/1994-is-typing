"""Builds the back room, and makes everything the site needs from it.

  blender -b -P art/room.py -- look     OUT.png [--px 1440] [--samples 64] [--lamp off]   one picture to judge
  blender -b -P art/room.py -- stills   OUT_DIR                 the still picture at 2880 px, lamp on and off
  blender -b -P art/room.py -- bake     OUT_DIR                 light in textures, lamp on and off, and the .glb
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
    cam.shift_y = view.SHIFT_Y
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
    still += pr + things.clock(look)
    info["slips"], info["paper"] = slips, paper
    if dense:
        c = cat.body("cat_dense", .0125, cat.fur_mat())
        cat.fur(c, 700000, .105)
        info["cat"] = c
    if live:
        c = cat.body("cat", .02, cat.fur_mat(), 5200)
        things.move("cat", c)
        info["cat_live"] = c
        from shape import join
        things.move("cat_eyes", join("cat_eyes", cat.open_eyes()))
    if dense or live:
        from shape import join
        lines, lids = cat.face_lines(look)
        things.move("cat_lines", join("cat_lines", lines))
        things.move("cat_lids", join("cat_lids", lids))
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
        if opt("--lamp", "on") == "off":
            dark(sc, made, info)
        if "--only" in argv:
            for k, o in made.items():
                if k not in opt("--only", "").split(","):
                    o.data.energy = 0
            sc.world.node_tree.nodes["Background"].inputs[1].default_value = 0
        if "--crop" in argv:
            x0, y0, x1, y1 = (float(v) for v in opt("--crop", "").split(","))
            r = sc.render
            r.use_border = r.use_crop_to_border = True
            r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = x0 / 1440, x1 / 1440, 1 - y1 / 900, 1 - y0 / 900
        shoot(sc, target, int(opt("--px", 1440)), int(opt("--samples", 64)))


    if what == "stills":
        stills(pathlib.Path(target), int(opt("--px", 2880)), int(opt("--samples", 320)))
    if what == "bake":
        live(pathlib.Path(target), int(opt("--size", 2048)), int(opt("--samples", 256)))
    if what == "places":
        write_places(pathlib.Path(target))
    if what == "blend":
        sc, info = build()
        for o in info["slips"]:
            o.hide_render = True
        trim_paper(info, REST_PAPER)
        lights(sc, info["lamp"])
        bpy.ops.wm.save_as_mainfile(filepath=str(pathlib.Path(target).resolve()), compress=True)


def dark(sc, made, info):
    for k in ("lamp", "back", "slots"):
        made[k].data.energy = 0
    bpy.data.materials["bulb"].node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = .02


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


def light_the_phone(a):
    """The phone's empty page has the exact colour of the real page, so the form comes in without a flash."""
    k = a.shape[1] / view.W
    x, y, w, h, r = (v * k for v in view.PHONE)
    yy, xx = np.mgrid[0:a.shape[0], 0:a.shape[1]].astype(np.float32) + .5
    dx = np.maximum(np.abs(xx - x - w / 2) - (w / 2 - r), 0)
    dy = np.maximum(np.abs(yy - y - h / 2) - (h / 2 - r), 0)
    cover = np.clip(r + .5 - np.hypot(dx, dy), 0, 1)[..., None]
    a[..., :3] += (np.array(PAGE, np.float32) - a[..., :3]) * cover
    return a


PAGE = (0xF6 / 255, 0xF5 / 255, 0xF0 / 255)
REST_PAPER = 1.15


def stills(out, px, samples):
    """The picture everybody sees first, and how much of its light comes from the old screen."""
    out.mkdir(parents=True, exist_ok=True)
    sc, info = build()
    for o in info["slips"]:
        o.hide_render = True            # the spike is empty until a real job waits
    trim_paper(info, REST_PAPER)
    made = lights(sc, info["lamp"])
    sc.render.dither_intensity = 1.0
    ratio = []
    for lamp in ("on", "off"):
        if lamp == "off":
            dark(sc, made, info)
        shoot(sc, out / f"raw-{lamp}.png", px, samples)
        save(light_the_phone(pixels(out / f"raw-{lamp}.png")), out / f"still-{lamp}.png")
        watts = made["screen"].data.energy
        shoot(sc, out / f"a-{lamp}.png", 480, 128)
        made["screen"].data.energy = 0
        shoot(sc, out / f"b-{lamp}.png", 480, 128)
        made["screen"].data.energy = watts
        a, b = pixels(out / f"a-{lamp}.png")[..., :3], pixels(out / f"b-{lamp}.png")[..., :3]
        ratio.append(np.clip((b + .012) / (a + .012), 0, 1))
    save(np.concatenate(ratio, 0), out / "glow.png")          # upper half: lamp on. lower half: lamp off


def live(out, size, samples):
    """Light into textures, twice, then everything into one .glb."""
    import bake
    out.mkdir(parents=True, exist_ok=True)
    sc, info = build(dense=False, live=True)
    # the pattern of the paper moves in the live room, so only the light on it is measured
    white = mats.Mat("white_paper")
    white.set(Base_Color=PAPER_WHITE, Roughness=.85, Specular_IOR_Level=.2)
    info["paper"].data.materials[0] = white.m
    drawer = things.MOVES["drawer"]
    drawer.data.transform(Matrix.Translation((0, -DRAWER_OUT, 0)))      # open while the light is measured, so its inside is lit
    made = lights(sc, info["lamp"])
    room, parts = bake.merge(list(things.MOVES))
    bake.unwrap(room)
    pictures = []
    for lamp in ("on", "off"):
        if lamp == "off":
            dark(sc, made, info)
        t = time.time()
        bake.bake(room, size, samples, out / f"light-{lamp}.png")
        print(f"bake {lamp} {time.time() - t:.0f}s")
        bake.webp(out / f"light-{lamp}.png", out / f"light-{lamp}.webp", 72)
        pictures.append((f"light-{lamp}", out / f"light-{lamp}.webp"))
    bake.write_glb(room, parts, {"drawer": (0, DRAWER_OUT, 0)}, pictures, out / "room-plain.glb")


DRAWER_OUT = .52
PAPER_WHITE = (.847, .82, .694)      # the same white that form_paper() starts from, as light


def write_places(path):
    """The camera and every place, for the page. The numbers come from the same meshes that are drawn."""
    from ink import A
    sc, info = build(dense=False, live=True)
    def box(names, grow=3):
        pts = [view.pixel(*v.co) for n in names for o in bpy.data.objects if o.name == n or o.name.startswith(n + ".") for v in o.data.vertices]
        x0, y0, x1, y1 = min(p[0] for p in pts) - grow, min(p[1] for p in pts) - grow, max(p[0] for p in pts) + grow, max(p[1] for p in pts) + grow
        x0, y0, x1, y1 = max(0, x0), max(0, y0), min(view.W, x1), min(view.H, y1)
        return {"x": round(x0, 1), "y": round(y0, 1), "width": round(x1 - x0, 1), "height": round(y1 - y0, 1)}
    k = things.CLOCK["d"] / view.F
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
    s["width"], s["x"] = round(min(s["x"] + s["width"], view.W) - max(s["x"], left), 1), max(s["x"], left)
    extra = {
        "clockFace": {"x": things.CLOCK["px"], "y": things.CLOCK["py"], "radius": things.CLOCK["r"]},
        "diskLabels": info["disks"], "restPaper": round(REST_PAPER / info["paper_length"], 4), "paperLength": round(info["paper_length"], 4),
        "drawerOut": DRAWER_OUT, "catHead": [round(v, 4) for v in cat.HEAD],
    }
    view.write_places(path, {**spots, **extra})
    here = pathlib.Path(__file__).resolve().parent.parent / "apps/web/src/look/room"
    (here / "places.data.json").write_text(path.read_text())
    (here / "letters.json").write_text(json.dumps(A, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
