"""The surfaces. Everything is made from noise and light, no picture from outside."""
import bpy


class Mat:
    """A small helper around a node material: values in, sockets out."""

    def __init__(self, name):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.n, self.l = self.m.node_tree.nodes, self.m.node_tree.links
        self.b = self.n["Principled BSDF"]

    def add(self, kind, **props):
        node = self.n.new("ShaderNode" + kind)
        for k, v in props.items():
            setattr(node, k, v)
        return node

    def put(self, socket, value):
        if hasattr(value, "is_output"):
            self.l.new(value, socket)
        elif isinstance(value, (tuple, list)) and len(value) == 3 and socket.type == "RGBA":
            socket.default_value = (*value, 1)
        else:
            socket.default_value = value

    def set(self, **kw):
        for k, v in kw.items():
            self.put(self.b.inputs[k.replace("_", " ")], v)
        return self

    def coord(self, kind="Object", scale=(1, 1, 1), rot=(0, 0, 0)):
        c, p = self.add("TexCoord"), self.add("Mapping")
        self.l.new(c.outputs[kind], p.inputs[0])
        p.inputs["Scale"].default_value = scale
        p.inputs["Rotation"].default_value = rot
        return p.outputs[0]

    def noise(self, scale, detail=3.0, rough=.55, vec=None, distort=0.0, w=0.0):
        t = self.add("TexNoise", noise_dimensions="4D")
        t.inputs["Scale"].default_value = scale
        t.inputs["Detail"].default_value = detail
        t.inputs["Roughness"].default_value = rough
        t.inputs["Distortion"].default_value = distort
        t.inputs["W"].default_value = w
        self.l.new(vec if vec is not None else self.coord(), t.inputs["Vector"])
        return t.outputs[0]

    def ramp(self, value, lo, hi, a=0.0, b=1.0):
        r = self.add("MapRange", interpolation_type="SMOOTHSTEP")
        self.put(r.inputs[0], value)
        for i, v in enumerate((lo, hi, a, b)):
            r.inputs[i + 1].default_value = v
        return r.outputs[0]

    def math(self, op, a, b=0.0):
        t = self.add("Math", operation=op)
        self.put(t.inputs[0], a)
        self.put(t.inputs[1], b)
        return t.outputs[0]

    def mix(self, fac, a, b, blend="MIX"):
        t = self.add("Mix", data_type="RGBA", blend_type=blend)
        self.put(t.inputs[0], fac)
        self.put(t.inputs[6], a)
        self.put(t.inputs[7], b)
        return t.outputs[2]

    def hollow(self, dist=.12, power=1.6):
        """1 in corners and seams, 0 in the open: where dirt stays."""
        t = self.add("AmbientOcclusion", samples=8)
        t.inputs["Distance"].default_value = dist
        return self.math("POWER", self.math("SUBTRACT", 1.0, t.outputs["AO"]), power)

    def edge(self, dist=.03):
        """1 on sharp outer edges: where hands and years take the paint off."""
        t = self.add("AmbientOcclusion", samples=8, inside=True, only_local=True)
        t.inputs["Distance"].default_value = dist
        return self.math("SUBTRACT", 1.0, t.outputs["AO"])

    def bump(self, height, strength=.2, dist=.004, normal=None):
        t = self.add("Bump")
        t.inputs["Strength"].default_value = strength
        t.inputs["Distance"].default_value = dist
        self.l.new(height, t.inputs["Height"])
        if normal is not None:
            self.l.new(normal, t.inputs["Normal"])
        self.l.new(t.outputs[0], self.b.inputs["Normal"])
        return t.outputs[0]

    def picture(self, img, coord="UV", ext="CLIP"):
        t = self.add("TexImage", image=img, interpolation="Cubic", extension=ext)
        c = self.add("TexCoord")
        self.l.new(c.outputs[coord], t.inputs[0])
        return t.outputs[0]


def plastic(name, base, aged, dirt=(.10, .075, .05), rough=.48, grain=260, dirt_amount=.75, aged_amount=.8):
    """Office plastic of 1994: turned yellow in patches, grey in the seams, shiny where touched."""
    m = Mat(name)
    # pale wear shows on pale plastic; on dark plastic the same amount looks like mould
    wear = .04 + .26 * min(1, sum(base) / 3 / .4)
    c = m.mix(m.math("MULTIPLY", m.ramp(m.noise(1.1, 4, w=2), .35, .68), aged_amount), base, aged)
    c = m.mix(m.ramp(m.noise(9, 6, .7, w=5), .52, .78, 0, .22), c, dirt)
    c = m.mix(m.math("MINIMUM", m.math("MULTIPLY", m.hollow(), dirt_amount), .85), c, dirt)
    c = m.mix(m.math("MULTIPLY", m.math("MULTIPLY", m.ramp(m.edge(.05), .16, .42), m.ramp(m.noise(6, 5, .7, w=8), .35, .62)), wear), c, (.93, .87, .74))
    # grey fingers and small scuffs
    c = m.mix(m.math("MULTIPLY", m.ramp(m.noise(3.1, 6, .72, w=11), .55, .74), wear), c, tuple(x * .45 for x in base))
    scuff = m.ramp(m.noise(34, 3, .6, m.coord(scale=(.25, 1, 2.2)), .6, 13), .70, .76)
    c = m.mix(m.math("MULTIPLY", scuff, .35), c, dirt)
    r = m.ramp(m.noise(4, 5, w=9), .3, .75, rough - .1, rough + .12)
    m.set(Base_Color=c, Roughness=r, Specular_IOR_Level=.42)
    m.bump(m.noise(grain, 2), .16, .003)
    return m.m


def paint(name, colour, metal=(.33, .29, .25), chips=.55, rough=.35, coat=.25, dirt=(.05, .04, .03)):
    """Painted steel with chips on the edges."""
    m = Mat(name)
    chip = m.math("MULTIPLY", m.ramp(m.edge(.045), .20, .40), m.ramp(m.noise(11, 5, .72), .47, .56))
    chip = m.math("MULTIPLY", chip, chips * 1.8)
    chip = m.math("MINIMUM", chip, 1.0)
    c = m.mix(m.ramp(m.noise(2.2, 5, .65, w=3), .4, .8, 0, .4), colour, tuple(x * .55 for x in colour))
    c = m.mix(m.math("MINIMUM", m.math("MULTIPLY", m.hollow(.1), .8), .85), c, dirt)
    c = m.mix(chip, c, metal)
    m.set(Base_Color=c, Metallic=m.math("MULTIPLY", chip, .8), Roughness=m.ramp(m.noise(7, 4, w=1), .3, .75, rough - .08, rough + .16), Coat_Weight=coat, Coat_Roughness=.2)
    m.bump(m.noise(38, 3), .12, .004)
    return m.m


def metal(name, colour=(.62, .6, .56), rough=.28, dull=.25):
    m = Mat(name)
    c = m.mix(m.ramp(m.noise(6, 6, .7), .45, .75, 0, .5), colour, tuple(x * .5 for x in colour))
    m.set(Base_Color=c, Metallic=1.0, Roughness=m.ramp(m.noise(9, 5, .7, w=4), .3, .75, rough, rough + dull))
    return m.m


def flat(name, colour, rough=.6, spec=.3, **more):
    m = Mat(name)
    m.set(Base_Color=colour, Roughness=rough, Specular_IOR_Level=spec, **more)
    return m.m


def glow(name, colour, strength):
    m = Mat(name)
    m.set(Base_Color=tuple(x * .3 for x in colour), Emission_Color=colour, Emission_Strength=strength, Roughness=.4)
    return m.m


def sheet(name, img, rough=.8, tint=(1, 1, 1), dirt=.35, coat=0.0, through=0.0):
    """Paper, card and stickers that carry one of our own drawings."""
    m = Mat(name)
    c = m.mix(1.0, m.picture(img, ext="EXTEND"), tint, "MULTIPLY")
    c = m.mix(m.math("MULTIPLY", m.ramp(m.noise(5, 5, .7), .45, .8), dirt), c, (.42, .3, .17))
    m.set(Base_Color=c, Roughness=rough, Specular_IOR_Level=.25, Coat_Weight=coat, Transmission_Weight=0.0, Subsurface_Weight=through, Subsurface_Scale=.05)
    m.bump(m.noise(60, 3), .08, .003)
    return m.m


def bench(marks):
    """The bench top: oak boards under old varnish, pale where forearms have rested for years."""
    m = Mat("bench")
    long = m.coord(scale=(.55, 5.2, 5.2))
    wide = m.noise(1.7, 5, .6, long, 1.6)
    fine = m.noise(9, 6, .65, m.coord(scale=(.35, 9, 9)), .5)
    grain = m.math("ADD", m.math("MULTIPLY", wide, .62), m.math("MULTIPLY", fine, .38))
    c = m.mix(m.ramp(grain, .33, .66), (.085, .036, .014), (.36, .175, .07))
    pores = m.ramp(m.noise(60, 2, .5, m.coord(scale=(.12, 6, 6))), .56, .66)
    c = m.mix(m.math("MULTIPLY", pores, .5), c, (.035, .014, .006))
    worn = m.picture(marks, "UV")
    sep = m.add("SeparateColor")
    m.l.new(worn, sep.inputs[0])
    # red = bare wood, green = dark stains, blue = scratches
    c = m.mix(m.math("MULTIPLY", sep.outputs[0], .62), c, m.mix(m.ramp(grain, .3, .7), (.30, .17, .085), (.56, .37, .20)))
    c = m.mix(m.math("MULTIPLY", sep.outputs[1], .72), c, (.028, .013, .007))
    c = m.mix(m.math("MULTIPLY", sep.outputs[2], .55), c, (.55, .39, .24))
    r = m.math("ADD", m.ramp(m.noise(3, 6, .7, w=2), .3, .75, .2, .42), m.math("MULTIPLY", sep.outputs[0], .25))
    m.set(Base_Color=c, Roughness=r, Coat_Weight=m.math("SUBTRACT", .35, m.math("MULTIPLY", sep.outputs[0], .35)), Coat_Roughness=.16)
    h = m.math("SUBTRACT", m.math("MULTIPLY", grain, .5), m.math("MULTIPLY", sep.outputs[2], .8))
    m.bump(h, .3, .008)
    return m.m


def wall(marks):
    """Old wall paint: two coats, a roller's texture, and the marks of what hung there before."""
    m = Mat("wall")
    c = m.mix(m.ramp(m.noise(.8, 5, .6), .3, .75), (.150, .165, .205), (.195, .205, .245))
    c = m.mix(m.ramp(m.noise(3.5, 6, .75, w=7), .56, .8, 0, .5), c, (.235, .235, .25))
    sep = m.add("SeparateColor")
    m.l.new(m.picture(marks, "UV"), sep.inputs[0])
    c = m.mix(m.math("MULTIPLY", sep.outputs[0], .30), c, (.30, .31, .34))
    c = m.mix(m.math("MULTIPLY", sep.outputs[1], .8), c, (.03, .035, .03))
    m.set(Base_Color=c, Roughness=.72, Specular_IOR_Level=.3)
    m.bump(m.math("ADD", m.noise(26, 4, .6), m.math("MULTIPLY", m.noise(3, 3), .8)), .35, .02)
    return m.m
