"""Modela, exporta y renderiza el bento de sushiDuo.

  blender --background --python art/build_sushi.py -- [--no-render] [--samples N] [--only entry,peek]

Toda la geometría y las texturas salen de este archivo (semilla fija): no hay
modelos ni imágenes de terceros. Produce:
  art/out/sushi.glb          piezas, caja y texturas
  art/out/<plano>.png        fotogramas de Cycles para el fallback sin WebGL
  art/sushiduo.blend         escena editable
"""
import bpy, bmesh, math, os, random, sys
import numpy as np
from mathutils import Matrix, Vector, noise

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "out")
os.makedirs(OUT, exist_ok=True)
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
SAMPLES = int(ARGS[ARGS.index("--samples") + 1]) if "--samples" in ARGS else 220
random.seed(26)
rng = np.random.default_rng(26)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def srgb(hex_):
    c = [int(hex_[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def hex8(hex_):
    return np.array([int(hex_[i:i + 2], 16) / 255 for i in (1, 3, 5)])


# ---------------------------------------------------------------- texturas

def smooth_noise(w, h, cells_x, cells_y, octaves=4, wrap_y=False):
    """Ruido de valor con interpolación suave; periódico en y si se pide."""
    total, amp, norm = np.zeros((h, w)), 1.0, 0.0
    for _ in range(octaves):
        gx, gy = cells_x + 1, cells_y + 1
        grid = rng.random((gy, gx))
        if wrap_y:
            grid[-1] = grid[0]
        x = np.linspace(0, cells_x, w, endpoint=False)
        y = np.linspace(0, cells_y, h, endpoint=False)
        xi, yi = x.astype(int), y.astype(int)
        fx, fy = x - xi, y - yi
        fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
        fx, fy = fx[None, :], fy[:, None]
        a = grid[yi][:, xi] * (1 - fx) + grid[yi][:, xi + 1] * fx
        b = grid[yi + 1][:, xi] * (1 - fx) + grid[yi + 1][:, xi + 1] * fx
        total += amp * (a * (1 - fy) + b * fy)
        norm += amp
        amp *= 0.5
        cells_x *= 2
        cells_y *= 2
    return total / norm


def mix(a, b, t):
    t = np.clip(t, 0, 1)[..., None]
    return a * (1 - t) + b * t


def save_image(name, rgb):
    h, w, _ = rgb.shape
    img = bpy.data.images.new(name, w, h)
    img.colorspace_settings.name = "sRGB"
    px = np.ones((h, w, 4), dtype=np.float32)
    px[..., :3] = np.clip(rgb, 0, 1)
    img.pixels.foreach_set(px.ravel())
    img.pack()
    return img


def fish_coords(size=768):
    """u a lo largo de la loncha; s a lo ancho, continuo por arriba y por abajo."""
    u = np.linspace(0, 1, size, endpoint=False)[None, :].repeat(size, 0)
    th = np.linspace(0, 1, size, endpoint=False)[:, None].repeat(size, 1)
    s = -np.cos(th * 2 * np.pi)
    return u, s, th


def salmon_texture():
    u, s, _ = fish_coords()
    n = smooth_noise(768, 768, 5, 4, 4, True)
    fine = smooth_noise(768, 768, 40, 10, 3, True)
    base = mix(hex8("#f4622c"), hex8("#ff8a4e"), n * 1.5 - 0.3)
    base = mix(base, hex8("#e94f22"), (fine - 0.55) * 1.2)
    # Vetas de grasa: arcos paralelos que se abren hacia un borde.
    phase = u * 8.6 + 0.95 * s + 0.42 * s * s + (n - 0.5) * 0.55
    d = np.abs((phase % 1) - 0.5) * 2
    width = 0.17 + 0.10 * smooth_noise(768, 768, 9, 3, 2, True) + 0.05 * s
    vein = np.clip((d - (1 - width)) / 0.16, 0, 1)
    base = mix(base, hex8("#ffe0c4"), vein * 0.93)
    d2 = np.abs(((phase * 2 + 0.5) % 1) - 0.5) * 2
    base = mix(base, hex8("#ffb583"), np.clip((d2 - 0.93) / 0.07, 0, 1) * 0.35)
    return save_image("salmon", base)


def tuna_texture():
    u, s, _ = fish_coords()
    n = smooth_noise(768, 768, 4, 3, 5, True)
    base = mix(hex8("#a3122a"), hex8("#cf2a3c"), n * 1.6 - 0.3)
    phase = u * 6.4 - 0.8 * s + (n - 0.5) * 0.7
    d = np.abs((phase % 1) - 0.5) * 2
    base = mix(base, hex8("#e7707a"), np.clip((d - 0.93) / 0.07, 0, 1) * 0.55)
    fine = smooth_noise(768, 768, 60, 8, 3, True)
    base = mix(base, hex8("#7d0b20"), (fine - 0.6) * 1.1)
    return save_image("tuna", base)


def ebi_texture():
    u, s, _ = fish_coords()
    n = smooth_noise(768, 768, 8, 6, 4, True)
    base = mix(hex8("#fff1e2"), hex8("#ffd9bd"), n * 1.2 - 0.2)
    phase = u * 5.6 + 0.32 * np.abs(s) + (n - 0.5) * 0.35
    d = np.abs((phase % 1) - 0.5) * 2
    band = np.clip((d - 0.35) / 0.42, 0, 1)
    edge = np.clip((np.abs(s) - 0.25) / 0.6, 0, 1)
    base = mix(base, hex8("#f4622f"), band * (0.35 + 0.65 * edge))
    base = mix(base, hex8("#ea4a1f"), np.clip((np.abs(s) - 0.8) / 0.2, 0, 1) * 0.6)
    base = mix(base, hex8("#e98a5c"), np.clip(1 - np.abs(s) / 0.045, 0, 1) * 0.65)
    return save_image("ebi", base)


def tamago_texture():
    u, s, th = fish_coords(512)
    n = smooth_noise(512, 512, 7, 6, 4, True)
    base = mix(hex8("#f8bf2a"), hex8("#ffd85c"), n * 1.5 - 0.3)
    side = np.clip((np.abs(s) - 0.72) / 0.1, 0, 1)
    layers = 0.5 + 0.5 * np.sin(np.sin(th * 2 * np.pi) * 22)
    base = mix(base, hex8("#e59a17"), side * layers * 0.5)
    spots = smooth_noise(512, 512, 12, 10, 3, True)
    base = mix(base, hex8("#d98a1c"), np.clip((spots - 0.62) / 0.2, 0, 1) * 0.45)
    return save_image("tamago", base)


def nori_texture():
    a = smooth_noise(512, 512, 90, 22, 3, True)
    b = smooth_noise(512, 512, 10, 10, 4, True)
    base = mix(hex8("#0d1f18"), hex8("#2c4a37"), a * 0.9 + b * 0.6 - 0.45)
    return save_image("nori", base)


# ---------------------------------------------------------------- materiales

def material(name, color=None, image=None, rough=0.5, coat=0.0, coat_rough=0.1, vcol=False,
             sss=0.0, sss_radius=(1, 0.3, 0.15), double=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = not double
    nt = m.node_tree
    p = nt.nodes["Principled BSDF"]
    if color:
        p.inputs["Base Color"].default_value = (*srgb(color), 1)
    if image:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = image
        nt.links.new(t.outputs["Color"], p.inputs["Base Color"])
    if vcol:
        v = nt.nodes.new("ShaderNodeVertexColor")
        v.layer_name = "Color"
        nt.links.new(v.outputs["Color"], p.inputs["Base Color"])
    p.inputs["Roughness"].default_value = rough
    p.inputs["Coat Weight"].default_value = coat
    p.inputs["Coat Roughness"].default_value = coat_rough
    p.inputs["Subsurface Weight"].default_value = sss
    p.inputs["Subsurface Radius"].default_value = sss_radius
    p.inputs["Subsurface Scale"].default_value = 0.12
    return m


MAT = {
    "rice": material("Rice", vcol=True, rough=0.42, coat=0.25, coat_rough=0.3, sss=0.35, sss_radius=(1, 0.85, 0.65)),
    "salmon": material("Salmon", image=salmon_texture(), rough=0.34, coat=0.85, coat_rough=0.16, sss=0.35),
    "tuna": material("Tuna", image=tuna_texture(), rough=0.3, coat=0.9, coat_rough=0.14, sss=0.3),
    "ebi": material("Ebi", image=ebi_texture(), rough=0.38, coat=0.6, coat_rough=0.2, sss=0.3),
    "tail": material("EbiTail", color="#e23f17", rough=0.28, coat=0.8, double=True),
    "tamago": material("Tamago", image=tamago_texture(), rough=0.5, coat=0.25, coat_rough=0.35, sss=0.25, sss_radius=(1, 0.7, 0.2)),
    "nori": material("Nori", image=nori_texture(), rough=0.5, coat=0.3, coat_rough=0.35, double=True),
    "ikura": material("Ikura", vcol=True, rough=0.08, coat=1.0, coat_rough=0.03, sss=0.55, sss_radius=(1, 0.35, 0.08)),
    "filling": material("Filling", vcol=True, rough=0.35, coat=0.5, coat_rough=0.2, sss=0.2),
    "wasabi": material("Wasabi", vcol=True, rough=0.82, sss=0.2),
    "leaf": material("Leaf", color="#2f8f4e", rough=0.4, coat=0.35, double=True),
    "sleeve": material("Sleeve", color="#FFC22E", rough=0.62, coat=0.12, coat_rough=0.4),
    "drawer": material("Drawer", color="#3A1742", rough=0.55, coat=0.2, coat_rough=0.35),
    "drawerIn": material("DrawerInside", color="#FFB9B4", rough=0.7),
    "strike": material("Strike", color="#4a2230", rough=0.95),
    "label": material("Label", color="#ffd8d4", rough=0.6, coat=0.1),
}


def link(name, mesh, mats, collection="Pieces"):
    ob = bpy.data.objects.new(name, mesh)
    for m in mats:
        mesh.materials.append(MAT[m])
    col = bpy.data.collections.get(collection)
    if not col:
        col = bpy.data.collections.new(collection)
        scene.collection.children.link(col)
    col.objects.link(ob)
    return ob


def shade_smooth(mesh):
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))


def apply_modifier(ob, name):
    with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]):
        bpy.ops.object.modifier_apply(modifier=name)


# ---------------------------------------------------------------- arroz

def spow(x, e):
    return math.copysign(abs(x) ** e, x)


def grain_template(seg=6, rings=4):
    """Cápsula alargada en X, cerrada con un vértice en cada polo."""
    verts, faces = [Vector((1, 0, 0))], []
    for r in range(1, rings):
        a = math.pi * r / rings
        w = math.sin(a) ** 0.8
        for s in range(seg):
            b = 2 * math.pi * s / seg
            verts.append(Vector((math.cos(a), w * math.cos(b), w * math.sin(b))))
    verts.append(Vector((-1, 0, 0)))
    last = len(verts) - 1
    for s in range(seg):
        n = (s + 1) % seg
        faces.append((0, 1 + s, 1 + n))
        for r in range(rings - 2):
            o = 1 + r * seg
            faces.append((o + s, o + seg + s, o + seg + n, o + n))
        o = 1 + (rings - 2) * seg
        faces.append((o + s, last, o + n))
    return verts, faces


GRAIN_V, GRAIN_F = grain_template()


class MeshBuilder:
    def __init__(self):
        self.v, self.f, self.mi, self.c = [], [], [], []

    def add(self, verts, faces, mat=0, colors=None):
        o = len(self.v)
        self.v += [tuple(v) for v in verts]
        self.f += [tuple(i + o for i in f) for f in faces]
        self.mi += [mat] * len(faces)
        self.c += colors if colors else [(1, 1, 1)] * len(verts)

    def build(self, name):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        me.polygons.foreach_set("material_index", self.mi)
        attr = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
        attr.data.foreach_set("color", np.array([(*c, 1) for c in self.c], dtype=np.float32).ravel())
        shade_smooth(me)
        me.update()
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
        return me


RICE_LIT, RICE_DEEP = Vector(srgb("#fffdf6")), Vector(srgb("#cdb99c"))


def add_grain(mb, pos, normal, length, radius, mat=0):
    tangent = normal.orthogonal().normalized()
    tangent = Matrix.Rotation(random.uniform(0, math.tau), 3, normal) @ tangent
    tilt = random.gauss(0, 0.28)
    axis = (tangent * math.cos(tilt) + normal * math.sin(tilt)).normalized()
    side = axis.cross(normal).normalized()
    up = side.cross(axis)
    L, R = length * random.uniform(0.86, 1.12), radius * random.uniform(0.9, 1.1)
    bend = random.uniform(-0.12, 0.12) * L
    tint = random.uniform(0.93, 1.0)
    vs, cs = [], []
    for v in GRAIN_V:
        p = axis * (v.x * L) + side * (v.y * R + bend * (v.x * v.x - 0.4)) + up * (v.z * R * 0.92)
        depth = p.dot(normal) / R  # -1 hundido, +1 fuera
        t = max(0, min(1, (depth + 0.75) / 1.35))
        t = t * t * (3 - 2 * t)
        vs.append(pos + p)
        cs.append(tuple(RICE_DEEP.lerp(RICE_LIT, t) * tint))
    mb.add(vs, GRAIN_F, mat, cs)


def superellipsoid(a, b, c, e1, e2, seg=28, rings=14):
    verts, faces = [Vector((0, 0, -c))], []
    for r in range(1, rings):
        phi = -math.pi / 2 + math.pi * r / rings
        for s in range(seg):
            t = math.tau * s / seg
            verts.append(Vector((a * spow(math.cos(phi), e1) * spow(math.cos(t), e2),
                                 b * spow(math.cos(phi), e1) * spow(math.sin(t), e2),
                                 c * spow(math.sin(phi), e1))))
    verts.append(Vector((0, 0, c)))
    last = len(verts) - 1
    for s in range(seg):
        n = (s + 1) % seg
        faces.append((0, 1 + n, 1 + s))
        for r in range(rings - 2):
            o = 1 + r * seg
            faces.append((o + s, o + n, o + seg + n, o + seg + s))
        o = 1 + (rings - 2) * seg
        faces.append((o + s, o + n, last))
    return verts, faces


def rice_block(mb, a=0.47, b=0.98, c=0.33, z=0.33, mat=0, spacing=0.1, top_limit=0.75):
    """Bloque de shari: núcleo mate y granos repartidos por la superficie."""
    e1, e2 = 0.62, 0.75
    vs, fs = superellipsoid(a * 0.95, b * 0.97, c * 0.95, e1, e2)
    mb.add([v + Vector((0, 0, z)) for v in vs], fs, mat, [tuple(RICE_DEEP)] * len(vs))
    pts = []
    for _ in range(9000):
        phi, t = math.asin(random.uniform(-0.8, 1)), random.uniform(0, math.tau)
        p = Vector((a * spow(math.cos(phi), e1) * spow(math.cos(t), e2),
                    b * spow(math.cos(phi), e1) * spow(math.sin(t), e2),
                    c * spow(math.sin(phi), e1)))
        if p.z / c < -0.5:
            continue  # apoyado en la caja
        if p.z / c > top_limit and abs(p.x) < a * 0.7 and abs(p.y) < b * 0.8:
            continue  # queda bajo el pescado: no se ve
        if any((p - q).length_squared < spacing ** 2 for q in pts):
            continue
        pts.append(p)
        n = Vector((spow(p.x / a, 1.6) / a, spow(p.y / b, 1.6) / b, spow(p.z / c, 1.9) / c)).normalized()
        add_grain(mb, p + Vector((0, 0, z)), n, 0.108, 0.048, mat)


# ---------------------------------------------------------------- lonchas

def slab(half_len, half_w, half_t, z, drape_end, drape_side, taper=0.25, sx=56, sr=32,
         square=0.55, skew=0.0, wobble=0.012):
    """Loncha barrida a lo largo de Y, apoyada sobre el arroz. UV = (largo, anillo)."""
    verts, faces, uvs = [], [], []
    for i in range(sx + 1):
        t = i / sx
        u = -1 + 2 * t
        end = max(0.0, 1 - abs(u) ** 7) ** 0.5
        w = half_w * (1 - taper * abs(u) ** 3) * max(end, 0.02)
        h = half_t * (0.3 + 0.7 * end) * max(end, 0.05) ** 0.4
        for j in range(sr + 1):
            a = math.tau * j / sr
            x = -w * spow(math.cos(a), square)
            zz = h * spow(math.sin(a), 0.8)
            y = u * half_len + skew * x
            n = noise.noise(Vector((x * 2.3, y * 1.7, zz + half_len * 9)))
            drop = drape_end * abs(u) ** 3.2 + drape_side * (abs(x) / half_w) ** 2.4
            verts.append(Vector((x, y, z + zz - drop + n * wobble)))
            uvs.append((t, j / sr))
    ring = sr + 1
    for i in range(sx):
        for j in range(sr):
            faces.append((i * ring + j, i * ring + j + 1, (i + 1) * ring + j + 1, (i + 1) * ring + j))
    return verts, faces, uvs


def set_uv(me, per_vertex):
    layer = me.uv_layers.get("UVMap") or me.uv_layers.new(name="UVMap")
    for loop in me.loops:
        layer.data[loop.index].uv = per_vertex[loop.vertex_index]


def slab_mesh(name, data):
    verts, faces, uvs = data
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    set_uv(me, uvs)
    shade_smooth(me)
    me.update()
    # La cara superior central debe mirar hacia arriba.
    top = max(me.polygons, key=lambda f: f.center.z)
    if top.normal.z < 0:
        me.flip_normals()
    return me


def join(name, objects):
    with bpy.context.temp_override(active_object=objects[0], selected_editable_objects=objects,
                                   selected_objects=objects, object=objects[0]):
        bpy.ops.object.join()
    objects[0].name = objects[0].data.name = name
    return objects[0]


def rice_object(name, **kw):
    mb = MeshBuilder()
    rice_block(mb, **kw)
    me = mb.build(name)
    me.uv_layers.new(name="UVMap")
    return link(name, me, ["rice"])


def make_salmon():
    r = rice_object("r")
    t = link("t", slab_mesh("t", slab(1.2, 0.56, 0.105, 0.735, 0.3, 0.15, taper=0.22, skew=0.12)), ["salmon"])
    return join("Salmon", [r, t])


def make_tuna():
    r = rice_object("r")
    t = link("t", slab_mesh("t", slab(1.16, 0.55, 0.115, 0.745, 0.25, 0.13, taper=0.12, skew=-0.14)), ["tuna"])
    return join("Tuna", [r, t])


def make_ebi():
    r = rice_object("r")
    verts, faces, uvs = slab(1.1, 0.53, 0.085, 0.73, 0.22, 0.16, taper=0.1, square=0.8)
    for v in verts:  # se afila hacia la cola y lleva el surco central
        k = max(0.0, (v.y + 0.25) / 1.35)
        v.x *= 1 - 0.58 * k ** 1.7
        v.z += 0.035 * math.cos(v.y * 15) * (1 - abs(v.x)) * 0.4
        if v.z > 0.6:
            v.z -= 0.05 * math.exp(-(v.x / 0.05) ** 2)
    t = link("t", slab_mesh("t", (verts, faces, uvs)), ["ebi"])
    parts = [r, t]
    for side in (-1, 1):
        vs, fs = [], []
        n, m = 12, 8
        for i in range(n + 1):
            u = i / n
            width = 0.05 + 0.2 * math.sin(math.pi * min(1, u * 0.86 + 0.08)) ** 1.1
            for j in range(m + 1):
                w = -1 + 2 * j / m
                x = side * (0.05 + 0.26 * u ** 1.1) + w * width * 0.62
                y = 1.0 + 0.56 * u - 0.1 * w * w * u
                z = 0.55 + 0.2 * u + 0.05 * (1 - w * w) + 0.03 * math.sin(u * 5)
                vs.append((x, y, z))
        for i in range(n):
            for j in range(m):
                a = i * (m + 1) + j
                fs.append((a, a + 1, a + m + 2, a + m + 1))
        me = bpy.data.meshes.new("tail")
        me.from_pydata(vs, [], fs)
        me.uv_layers.new(name="UVMap")
        shade_smooth(me)
        ob = link("tail", me, ["tail"])
        mod = ob.modifiers.new("s", "SOLIDIFY")
        mod.thickness = 0.035
        apply_modifier(ob, "s")
        parts.append(ob)
    return join("Ebi", parts)


def band(name, rx, z0, z1, width, thickness=0.018, seg=48, e=0.45, y=0.0):
    """Cinta de nori cerrada alrededor de la pieza, en el plano XZ."""
    zc, rz = (z0 + z1) / 2, (z1 - z0) / 2
    vs, fs, uv = [], [], []
    for i in range(seg + 1):
        a = math.tau * i / seg
        for k, yy in enumerate((-width / 2, width / 2)):
            wav = 0.008 * math.sin(a * 5 + k * 2)
            vs.append((rx * spow(math.cos(a), e) * (1 + wav), y + yy + wav, zc + rz * spow(math.sin(a), e)))
            uv.append((i / seg * 1.5, k * 0.3))
    for i in range(seg):
        a = i * 2
        fs.append((a, a + 1, a + 3, a + 2))
    me = bpy.data.meshes.new(name)
    me.from_pydata(vs, [], fs)
    set_uv(me, uv)
    shade_smooth(me)
    ob = link(name, me, ["nori"])
    mod = ob.modifiers.new("s", "SOLIDIFY")
    mod.thickness = thickness
    mod.offset = 1
    apply_modifier(ob, "s")
    return ob


def make_tamago():
    r = rice_object("r")
    verts, faces, uvs = slab(1.1, 0.52, 0.19, 0.83, 0.03, 0.015, taper=0.02, square=0.28, wobble=0.02)
    t = link("t", slab_mesh("t", (verts, faces, uvs)), ["tamago"])
    b = band("b", 0.555, 0.0, 1.045, 0.34)
    return join("Tamago", [r, t, b])


def ring_wall(name, rx, ry, h, thickness, seg=72, wave=0.012):
    vs, fs, uv = [], [], []
    rows = 5
    for k in range(rows + 1):
        z = h * k / rows
        for i in range(seg + 1):
            a = math.tau * i / seg
            w = 1 + wave * math.sin(a * 7 + 1.3) * (0.4 + k / rows)
            top = 0.018 * math.sin(a * 9) if k == rows else 0
            vs.append((rx * w * math.cos(a), ry * w * math.sin(a), z + top))
            uv.append((i / seg * 2, k / rows * 0.6))
    n = seg + 1
    for k in range(rows):
        for i in range(seg):
            a = k * n + i
            fs.append((a, a + 1, a + n + 1, a + n))
    me = bpy.data.meshes.new(name)
    me.from_pydata(vs, [], fs)
    set_uv(me, uv)
    shade_smooth(me)
    ob = link(name, me, ["nori"])
    mod = ob.modifiers.new("s", "SOLIDIFY")
    mod.thickness = thickness
    apply_modifier(ob, "s")
    return ob


def disc_with_grains(rx, ry, z, hole, spacing=0.083, rim=0.045):
    mb = MeshBuilder()
    seg = 40
    vs = [Vector((0, 0, z - 0.04))]
    vs += [Vector((rx * math.cos(math.tau * i / seg), ry * math.sin(math.tau * i / seg), z - 0.04)) for i in range(seg)]
    mb.add(vs, [(0, 1 + i, 1 + (i + 1) % seg) for i in range(seg)], 0, [tuple(RICE_DEEP)] * len(vs))
    pts = []
    for _ in range(9000):
        a, r = random.uniform(0, math.tau), math.sqrt(random.random())
        p = Vector((r * (rx - rim) * math.cos(a), r * (ry - rim) * math.sin(a), z + random.uniform(-0.015, 0.02)))
        if hole(p) or any((p - q).length_squared < spacing ** 2 for q in pts):
            continue
        pts.append(p)
        add_grain(mb, p, Vector((random.gauss(0, 0.2), random.gauss(0, 0.2), 1)).normalized(), 0.088, 0.042)
    return mb


def blob(mb, cx, cy, hx, hy, z0, z1, color, square=0.5, seg=20):
    """Relleno del maki: prisma redondeado con la cara superior abombada."""
    c = Vector(srgb(color))
    vs, cs, fs = [], [], []
    rows = [(1.0, z0), (1.0, z1 - 0.03), (0.9, z1), (0.5, z1 + 0.012), (0.02, z1 + 0.014)]
    for s, z in rows:
        for i in range(seg):
            a = math.tau * i / seg
            x, y = cx + hx * s * spow(math.cos(a), square), cy + hy * s * spow(math.sin(a), square)
            shade = 0.86 + 0.28 * noise.noise(Vector((x * 9, y * 9, z)))
            vs.append(Vector((x, y, z)))
            cs.append(tuple(min(1, v) for v in c * shade))
    for k in range(len(rows) - 1):
        for i in range(seg):
            n = (i + 1) % seg
            fs.append((k * seg + i, k * seg + n, (k + 1) * seg + n, (k + 1) * seg + i))
    mb.add(vs, fs, 0, cs)


def make_maki(name, fillings):
    R, H = 0.53, 0.82
    wall = ring_wall("w", R, R, H, 0.022, seg=56)

    def hole(p):
        return any(abs(p.x - cx) < hx + 0.045 and abs(p.y - cy) < hy + 0.045 for cx, cy, hx, hy, _ in fillings)

    rice = link("r", disc_with_grains(R - 0.01, R - 0.01, H - 0.05, hole).build("r"), ["rice"])
    rice.data.uv_layers.new(name="UVMap")
    mb = MeshBuilder()
    for cx, cy, hx, hy, color in fillings:
        blob(mb, cx, cy, hx, hy, H - 0.3, H, color)
    f = link("f", mb.build("f"), ["filling"])
    f.data.uv_layers.new(name="UVMap")
    return join(name, [wall, rice, f])


def make_gunkan():
    rx, ry, H = 0.5, 0.92, 0.82
    wall = ring_wall("w", rx, ry, H, 0.022)
    rice = link("r", disc_with_grains(rx - 0.02, ry - 0.02, H - 0.2, lambda p: False).build("r"), ["rice"])
    rice.data.uv_layers.new(name="UVMap")
    mb = MeshBuilder()
    eggs = []
    for _ in range(6000):
        a, r = random.uniform(0, math.tau), math.sqrt(random.random())
        x, y = r * (rx - 0.14) * math.cos(a), r * (ry - 0.14) * math.sin(a)
        R = random.uniform(0.118, 0.135)
        p = Vector((x, y, H - 0.1 + 0.13 * (1 - r * r) + random.uniform(-0.02, 0.05)))
        if any((p - q).length < (R + s) * 0.74 for q, s in eggs):
            continue
        eggs.append((p, R))
    lit, deep, core = Vector(srgb("#ff7a1c")), Vector(srgb("#d8320a")), Vector(srgb("#b81e05"))
    for p, R in eggs:
        vs, fs = superellipsoid(R, R, R, 1, 1, seg=16, rings=10)
        yolk = Vector((random.uniform(-0.5, 0.5), random.uniform(-0.5, 0.5), 0.75)).normalized()
        cs = []
        for v in vs:
            d = v.normalized()
            c = deep.lerp(lit, 0.5 + 0.5 * d.z)
            c = c.lerp(core, max(0, min(1, (d.dot(yolk) - 0.86) / 0.1)) * 0.75)
            cs.append(tuple(c))
        mb.add([v + p for v in vs], fs, 0, cs)
    e = link("e", mb.build("e"), ["ikura"])
    e.data.uv_layers.new(name="UVMap")
    return join("Ikura", [wall, rice, e])


def make_wasabi():
    """Montoncito de wasabi con el surco de la cuchara."""
    vs, fs = superellipsoid(0.4, 0.44, 0.3, 1, 1, seg=48, rings=24)
    out, cs = [], []
    lit, deep = Vector(srgb("#a9cf5d")), Vector(srgb("#6f9d35"))
    for v in vs:
        swirl = math.atan2(v.y, v.x) * 2 + v.z * 9
        k = 1 + 0.07 * math.sin(swirl) + 0.05 * noise.noise(v * 9)
        p = Vector((v.x * k * (1 - v.z * 0.9), v.y * k * (1 - v.z * 0.9), max(0, v.z + 0.16) * 1.5))
        out.append(p)
        cs.append(tuple(deep.lerp(lit, 0.5 + 0.5 * math.sin(swirl + 0.7))))
    mb = MeshBuilder()
    mb.add(out, fs, 0, cs)
    ob = link("Wasabi", mb.build("Wasabi"), ["wasabi"])
    ob.data.uv_layers.new(name="UVMap")
    return ob


# ---------------------------------------------------------------- caja

IN_X, IN_Y, IN_H = 6.5, 4.9, 1.0   # interior del cajón
T = 0.09


def box_object(name, parts, mats, collection="Box"):
    me = bpy.data.meshes.new(name)
    out = bmesh.new()
    for size, center, mat, bevel in parts:
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        bmesh.ops.scale(bm, vec=size, verts=bm.verts)
        bmesh.ops.translate(bm, vec=center, verts=bm.verts)
        if bevel:
            bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=3, affect="EDGES", profile=0.5)
        for f in bm.faces:
            f.material_index = mat
        tmp = bpy.data.meshes.new("tmp")
        bm.to_mesh(tmp)
        bm.free()
        out.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
    out.to_mesh(me)
    out.free()
    me.uv_layers.new(name="UVMap")
    ob = link(name, me, mats, collection)
    with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob], selected_editable_objects=[ob]):
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35))
    return ob


def make_box():
    X, Y, H = IN_X, IN_Y, IN_H
    drawer = box_object("Drawer", [
        ((X + 2 * T, Y + 2 * T, T), (0, 0, -T / 2), 0, 0.02),
        ((X, Y, 0.02), (0, 0, 0.01), 1, 0),
        ((T, Y + 2 * T, H + T), (-(X + T) / 2, 0, (H - T) / 2), 0, 0.03),
        ((T, Y + 2 * T, H + T), ((X + T) / 2, 0, (H - T) / 2), 0, 0.03),
        ((X + 2 * T, T, H + T), (0, -(Y + T) / 2, (H - T) / 2), 0, 0.03),
        ((X + 2 * T, T, H + T), (0, (Y + T) / 2, (H - T) / 2), 0, 0.03),
    ], ["drawer", "drawerIn"])
    g, S = 0.05, 0.1
    ox, oy = X + 2 * T + 0.04, Y + 2 * T + 2 * g
    z0, z1 = -T - g, 1.42
    sleeve = box_object("Sleeve", [
        ((ox, oy + 2 * S, S), (0, 0, z1 + S / 2), 0, 0.035),
        ((ox, oy + 2 * S, S), (0, 0, z0 - S / 2), 0, 0.035),
        ((ox, S, z1 - z0 + 2 * S), (0, -(oy + S) / 2, (z0 + z1) / 2), 0, 0.035),
        ((ox, S, z1 - z0 + 2 * S), (0, (oy + S) / 2, (z0 + z1) / 2), 0, 0.035),
        ((ox - 0.16, 0.02, (z1 - z0) * 0.62), (0, -(oy / 2 + S) - 0.004, (z0 + z1) / 2), 1, 0),
        ((ox - 0.16, 0.02, (z1 - z0) * 0.62), (0, (oy / 2 + S) + 0.004, (z0 + z1) / 2), 1, 0),
    ], ["sleeve", "strike"])
    lw, lh = ox - 0.34, oy + 2 * S - 0.34
    me = bpy.data.meshes.new("Label")
    z = z1 + S + 0.006
    me.from_pydata([(-lw / 2, -lh / 2, z), (lw / 2, -lh / 2, z), (lw / 2, lh / 2, z), (-lw / 2, lh / 2, z)], [], [(0, 1, 2, 3)])
    set_uv(me, [(0, 0), (1, 0), (1, 1), (0, 1)])
    label = link("Label", me, ["label"], "Box")
    print("LABEL_ASPECT", lw / lh, "BOTTOM", z0 - S)

    # Baran: la hoja dentada de plástico que separa las filas.
    vs, fs = [], []
    n, w, yy = 44, IN_X - 0.16, -0.16
    for i in range(n + 1):
        x = -w / 2 + w * i / n
        tooth = 0.34 * abs(((i / 2) % 1) - 0.5) * 2 + 0.16 * math.sin(i * 0.55) ** 2
        y = yy + 0.035 * math.sin(i * 0.7)
        vs += [(x, y, 0.03), (x, y + 0.02, 0.36), (x, y + 0.05 + 0.04 * tooth, 0.44 + tooth)]
    for i in range(n):
        a = i * 3
        fs += [(a, a + 3, a + 4, a + 1), (a + 1, a + 4, a + 5, a + 2)]
    me = bpy.data.meshes.new("Leaf")
    me.from_pydata(vs, [], fs)
    me.uv_layers.new(name="UVMap")
    leaf = link("Leaf", me, ["leaf"], "Box")
    leaf.parent = drawer
    label.parent = sleeve
    return drawer, sleeve


pieces = {
    "Salmon": make_salmon(), "Tuna": make_tuna(), "Ebi": make_ebi(), "Tamago": make_tamago(), "Ikura": make_gunkan(),
    "MakiSalmon": make_maki("MakiSalmon", [(0, 0.0, 0.17, 0.17, "#ff6a35")]),
    "MakiKappa": make_maki("MakiKappa", [(-0.085, 0.07, 0.075, 0.1, "#7fc257"), (0.085, 0.07, 0.075, 0.1, "#9bd46a"), (0.0, -0.1, 0.15, 0.065, "#e9f3c4")]),
    "MakiTuna": make_maki("MakiTuna", [(0, 0, 0.165, 0.165, "#b5172f")]),
}
pieces["Wasabi"] = make_wasabi()
drawer, sleeve = make_box()

tris = {}
for ob in scene.objects:
    ob.data.calc_loop_triangles()
    tris[ob.name] = len(ob.data.loop_triangles)
print("TRIS", tris, sum(tris.values()))
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "sushi.glb"), export_format="GLB", export_yup=True,
                          export_apply=True, export_materials="EXPORT", export_vertex_color="MATERIAL",
                          export_image_format="WEBP", export_image_quality=88, export_animations=False)

# ---------------------------------------------------------------- composición
# La misma disposición vive en src/three/layout.ts; si cambia una, cambia la otra.
LAYOUT = [
    ("Salmon", -2.6, 1.2, 4), ("Tuna", -1.3, 1.18, -3), ("Ebi", 0.0, 1.12, 2), ("Tamago", 1.3, 1.2, -2), ("Salmon", 2.6, 1.2, 5),
    ("MakiSalmon", -2.62, -0.8, 20), ("MakiKappa", -2.6, -1.9, 70), ("MakiTuna", -1.46, -0.79, 130), ("MakiSalmon", -1.45, -1.9, 200),
    ("Ikura", -0.41, -1.36, 3), ("Ikura", 0.62, -1.37, -3),
    ("MakiKappa", 1.66, -0.8, 15), ("MakiTuna", 1.66, -1.9, 260), ("MakiSalmon", 2.71, -0.8, 100), ("Wasabi", 2.68, -1.88, 0),
]
# Solo para los fotogramas: en la app la etiqueta se dibuja en un canvas.
brand = os.path.join(ROOT, "brand-label.png")
if os.path.exists(brand):
    nodes = MAT["label"].node_tree
    tex = nodes.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(brand)
    nodes.links.new(tex.outputs["Color"], nodes.nodes["Principled BSDF"].inputs["Base Color"])

stage = bpy.data.collections.new("Stage")
scene.collection.children.link(stage)
for i, (kind, x, y, rot) in enumerate(LAYOUT):
    ob = bpy.data.objects.new(f"slot{i:02d}", pieces[kind].data)
    ob.location = (x, y, 0.03)
    ob.rotation_euler.z = math.radians(rot)
    ob.parent = drawer
    stage.objects.link(ob)
for ob in pieces.values():
    ob.hide_render = ob.hide_viewport = True

scene.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
for backend in ("OPTIX", "CUDA", "HIP", "ONEAPI"):
    try:
        prefs.compute_device_type = backend
        prefs.get_devices()
        if any(d.type == backend for d in prefs.devices):
            for d in prefs.devices:
                d.use = d.type == backend
            scene.cycles.device = "GPU"
            print("GPU", backend)
            break
    except Exception:
        continue
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True
scene.render.film_transparent = True
# El mismo mapeo de tonos que NeutralToneMapping en three.js.
scene.view_settings.view_transform = "Khronos PBR Neutral"
scene.view_settings.exposure = 0.0

world = bpy.data.worlds.new("W")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (1.0, 0.86, 0.83, 1)
world.node_tree.nodes["Background"].inputs[1].default_value = 0.55


def area(loc, target, size, energy, color):
    data = bpy.data.lights.new("L", "AREA")
    data.shape = "RECTANGLE"
    data.size, data.size_y = size
    data.energy, data.color = energy, color
    o = bpy.data.objects.new("L", data)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    stage.objects.link(o)


area((-5.5, 6.5, 8.5), (0, 0, 0), (5, 3), 1150, (1.0, 0.95, 0.88))     # principal, alta y por detrás
area((7, -2, 6), (0, 0, 0.3), (3, 5), 420, (1.0, 0.82, 0.74))          # relleno cálido
area((-7, -5, 4), (0, 0, 0.3), (3, 3), 220, (0.85, 0.92, 1.0))         # contra fría para el brillo

cam = bpy.data.cameras.new("Cam")
cam_ob = bpy.data.objects.new("Cam", cam)
stage.objects.link(cam_ob)
scene.camera = cam_ob

bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, -0.25))
floor = bpy.context.object
floor.name = "ShadowCatcher"
floor.is_shadow_catcher = True


def shoot(name, res, pos, target, fov, drawer_x, sleeve_x, sleeve_visible=True):
    drawer.location.x, sleeve.location.x = drawer_x, sleeve_x
    sleeve.hide_render = not sleeve_visible
    for c in sleeve.children:
        c.hide_render = not sleeve_visible
    cam_ob.location = pos
    cam_ob.rotation_euler = (Vector(target) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
    cam.sensor_fit = "VERTICAL"
    cam.angle = math.radians(fov)
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.render.filepath = os.path.join(OUT, name + ".png")
    bpy.ops.render.render(write_still=True)


bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, "sushiduo.blend"), compress=True)
if "--no-render" not in ARGS:
    # Los mismos planos que SHOTS en src/three/layout.ts.
    SHOTS = {
        "open": ((0, -8.6, 10.2), (0, -0.4, 0.1), 25, 0, -10),
        "closed": ((0, -7.4, 11.4), (0, -0.05, 0.6), 31, 0, 0),
        "peek": ((0, -8.2, 12.4), (0, -0.05, 0.4), 34, 1.5, -1.9),
        "entry": ((-0.35, -8.6, 12.6), (-0.35, -0.1, 0.4), 37, 2, -2.9),
    }
    ONLY = ARGS[ARGS.index("--only") + 1].split(",") if "--only" in ARGS else list(SHOTS)
    for name in ONLY:
        shoot(name, (1200, 750), *SHOTS[name])
print("DONE")
