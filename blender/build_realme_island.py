"""
realme 16 Series island counter inside a phone shop.

Dimensions are reconstructed from the reference photo, not from a measured
drawing. The floor tiles read as 600 mm, the island front spans about three
tiles, and the depth is about one and a half. Counter height is the standard
1000 mm, which lines up with the hip height of the people standing beside it.

    Overall          1800 x 900 x 1000 mm
    Top slab         48 mm, 30 mm overhang on the long sides
    Front lightbox   1480 x 662 mm (aspect taken from the photo panel)
    Rear header      1180 x 300 mm
    LED slot         under the top lip, all four sides

Run:
    blender -b -P build_realme_island.py
    BOOTH_MODE=build|preview|final
"""

import array
import math
import os
import random

import bmesh
import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.abspath(__file__))
TEX_DIR = os.path.join(ROOT, "textures")
RENDER_DIR = os.path.join(ROOT, "renders")
BLEND_PATH = os.path.join(ROOT, "realme16_island_store.blend")
PHOTO = r"C:\Users\Docker\.cursor\projects\C-agent-repos-3D-booth-ai\assets\587a7ad0-66c6-4462-bb24-482488804428.jpg"

# Metres. Origin is the centre of the island on the floor.
# Front of the counter faces -Y (the aisle).
W = 1.80
D = 0.90
H = 1.00
TOP_T = 0.048
BODY_W = 1.74
BODY_D = 0.84
BODY_BOTTOM = 0.030
BODY_TOP = 0.932
SCREEN_W = 1.48
SCREEN_H = 1.48 / 2.236
SCREEN_Z = 0.155 + SCREEN_H / 2.0

MODE = os.environ.get("BOOTH_MODE", "preview")


def new_mat(name):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        out = nt.nodes.get("Material Output")
        if out is None:
            out = nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat, nt, bsdf


def set_in(node, name, value):
    sock = node.inputs.get(name)
    if sock is not None:
        sock.default_value = value


def make_principled(name, color, metallic=0.0, roughness=0.5, emission=0.0, emit_color=None, coat=0.0, transmission=0.0):
    mat, _nt, bsdf = new_mat(name)
    set_in(bsdf, "Base Color", (*color, 1.0))
    set_in(bsdf, "Metallic", metallic)
    set_in(bsdf, "Roughness", roughness)
    set_in(bsdf, "Coat Weight", coat)
    set_in(bsdf, "Transmission Weight", transmission)
    if emission > 0.0:
        set_in(bsdf, "Emission Strength", emission)
        set_in(bsdf, "Emission Color", (*(emit_color or color), 1.0))
    return mat


def mesh_object(name, bm):
    me = bpy.data.meshes.new(name + "_mesh")
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    return bpy.data.objects.new(name, me)


def box(name, center, dims, bevel=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    sx, sy, sz = dims
    for v in bm.verts:
        v.co.x *= sx
        v.co.y *= sy
        v.co.z *= sz
    if bevel > 0.0:
        limit = min(dims) * 0.45
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=min(bevel, limit),
            segments=1,
            profile=0.5,
            affect="EDGES",
            clamp_overlap=True,
        )
    ob = mesh_object(name, bm)
    ob.location = Vector(center)
    return ob


def cylinder(name, radius, depth, axis="Z", segments=20):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segments,
        radius1=radius,
        radius2=radius,
        depth=depth,
    )
    if axis == "Y":
        for v in bm.verts:
            y, z = v.co.y, v.co.z
            v.co.y = z
            v.co.z = -y
    elif axis == "X":
        for v in bm.verts:
            x, z = v.co.x, v.co.z
            v.co.x = z
            v.co.z = -x
    return mesh_object(name, bm)


def link(ob, coll, mat=None, parent=None, keep_world=True):
    coll.objects.link(ob)
    if mat is not None:
        if ob.data.materials:
            ob.data.materials[0] = mat
        else:
            ob.data.materials.append(mat)
    if parent is not None:
        ob.parent = parent
        if keep_world:
            bpy.context.view_layer.update()
            ob.matrix_parent_inverse = parent.matrix_world.inverted()
    return ob


def shade_smooth(ob):
    for poly in ob.data.polygons:
        poly.use_smooth = True


def assign_face_uv(ob, axis="-Y", u0=0.0, u1=1.0, v0=0.0, v1=1.0):
    """Project one face of a box onto the lightbox artwork."""
    me = ob.data
    if not me.uv_layers:
        me.uv_layers.new(name="UVMap")
    uv_data = me.uv_layers.active.data
    axis_index = {"X": 0, "-X": 0, "Y": 1, "-Y": 1, "Z": 2, "-Z": 2}[axis]
    sign = -1.0 if axis.startswith("-") else 1.0
    for poly in me.polygons:
        normal = poly.normal[axis_index]
        hits = normal * sign > 0.5
        if not hits:
            for li in poly.loop_indices:
                uv_data[li].uv = (0.0, 0.0)
            continue
        coords = [me.vertices[i].co for i in poly.vertices]
        xs = [c.x for c in coords]
        zs = [c.z for c in coords]
        minx, maxx = min(xs), max(xs)
        minz, maxz = min(zs), max(zs)
        spanx = maxx - minx or 1.0
        spanz = maxz - minz or 1.0
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            u = u0 + (co.x - minx) / spanx * (u1 - u0)
            v = v0 + (co.z - minz) / spanz * (v1 - v0)
            uv_data[li].uv = (u, v)


def look_at(obj, target):
    direction = Vector(target) - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def load_font():
    path = r"C:\Windows\Fonts\segoeui.ttf"
    if os.path.exists(path):
        return bpy.data.fonts.load(path)
    return None


def add_text(name, body, loc, size, rot, coll, mat, parent=None, extrude=0.004):
    curve = bpy.data.curves.new(name, "FONT")
    curve.body = body
    curve.size = size
    curve.extrude = extrude
    curve.align_x = "CENTER"
    curve.align_y = "CENTER"
    curve.resolution_u = 8
    font = load_font()
    if font is not None:
        curve.font = font
    ob = bpy.data.objects.new(name, curve)
    ob.location = loc
    ob.rotation_euler = rot
    return link(ob, coll, mat, parent)


# --- artwork sampled off the reference lightbox ---------------------------

# Quad of the front lightbox in the 2880x2160 photo. Blender image pixels
# are bottom-left origin. Corners were measured off the white panel edges.
SCREEN_QUAD = (
    (828.0, 514.0),    # bottom left
    (2126.0, 522.0),   # bottom right
    (2232.0, 1138.0),  # top right
    (774.0, 1138.0),   # top left
)


def warp_lightbox(src_img, quad, out_w, out_h, name):
    sw, sh = src_img.size
    src = array.array("f", [0.0]) * (sw * sh * 4)
    src_img.pixels.foreach_get(src)
    dst = bpy.data.images.new(name, out_w, out_h, alpha=True)
    buf = array.array("f", [0.0]) * (out_w * out_h * 4)
    bl, br, tr, tl = [Vector(p) for p in quad]
    # Pull the sample 1.2% toward the centre so the metal frame stays out.
    centre = (bl + br + tr + tl) / 4.0
    bl = centre + (bl - centre) * 0.988
    br = centre + (br - centre) * 0.988
    tr = centre + (tr - centre) * 0.988
    tl = centre + (tl - centre) * 0.988

    def sample(x, y):
        x = min(max(x, 0.0), sw - 1.001)
        y = min(max(y, 0.0), sh - 1.001)
        x0 = int(x)
        y0 = int(y)
        x1 = x0 + 1 if x0 + 1 < sw else x0
        y1 = y0 + 1 if y0 + 1 < sh else y0
        tx = x - x0
        ty = y - y0
        i00 = (y0 * sw + x0) * 4
        i10 = (y0 * sw + x1) * 4
        i01 = (y1 * sw + x0) * 4
        i11 = (y1 * sw + x1) * 4
        out = []
        for k in range(3):
            c0 = src[i00 + k] * (1.0 - tx) + src[i10 + k] * tx
            c1 = src[i01 + k] * (1.0 - tx) + src[i11 + k] * tx
            out.append(c0 * (1.0 - ty) + c1 * ty)
        return out

    for v in range(out_h):
        fv = (v + 0.5) / out_h
        row = v * out_w
        for u in range(out_w):
            fu = (u + 0.5) / out_w
            p = (
                bl * ((1.0 - fu) * (1.0 - fv))
                + br * (fu * (1.0 - fv))
                + tr * (fu * fv)
                + tl * ((1.0 - fu) * fv)
            )
            r, g, b = sample(p.x, p.y)
            i = (row + u) * 4
            buf[i] = r
            buf[i + 1] = g
            buf[i + 2] = b
            buf[i + 3] = 1.0
        if v % 80 == 0:
            print(f"warp {name} {v}/{out_h}")
    # Set the colorspace before writing. Changing it afterwards reallocates
    # the buffer and wipes the pixels. Values are already scene-linear.
    dst.colorspace_settings.name = "Non-Color"
    dst.pixels.foreach_set(buf)
    dst.update()
    dst.pack()
    return dst


def save_srgb_preview(linear_img, path):
    w, h = linear_img.size
    src = array.array("f", [0.0]) * (w * h * 4)
    linear_img.pixels.foreach_get(src)

    def enc(c):
        if c <= 0.0031308:
            return 12.92 * c
        return 1.055 * (c ** (1.0 / 2.4)) - 0.055

    preview = bpy.data.images.new(linear_img.name + "_preview", w, h, alpha=True)
    preview.colorspace_settings.name = "Non-Color"
    out = array.array("f", [0.0]) * (w * h * 4)
    for i in range(0, len(src), 4):
        out[i] = enc(src[i])
        out[i + 1] = enc(src[i + 1])
        out[i + 2] = enc(src[i + 2])
        out[i + 3] = 1.0
    preview.pixels.foreach_set(out)
    preview.filepath_raw = path
    preview.file_format = "PNG"
    preview.save()
    bpy.data.images.remove(preview)


def mosaic_image():
    rng = random.Random(16)
    palette = (
        (0.85, 0.25, 0.30),
        (0.95, 0.75, 0.20),
        (0.20, 0.55, 0.85),
        (0.15, 0.65, 0.35),
        (0.95, 0.95, 0.95),
        (0.10, 0.10, 0.12),
        (0.95, 0.45, 0.15),
        (0.55, 0.30, 0.75),
    )
    cols, rows = 6, 12
    w, h = cols * 8, rows * 8
    img = bpy.data.images.new("case_mosaic", w, h, alpha=True)
    buf = array.array("f", [0.0]) * (w * h * 4)
    cells = [palette[rng.randrange(len(palette))] for _ in range(cols * rows)]
    for y in range(h):
        for x in range(w):
            r, g, b = cells[(y // 8) * cols + (x // 8)]
            i = (y * w + x) * 4
            buf[i] = r
            buf[i + 1] = g
            buf[i + 2] = b
            buf[i + 3] = 1.0
    img.colorspace_settings.name = "Non-Color"
    img.pixels.foreach_set(buf)
    img.pack()
    return img


def image_material(name, image, emission, roughness=0.32, coat=0.22):
    mat, nt, bsdf = new_mat(name)
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = image
    tex.location = (-360, 0)
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if "Emission Color" in bsdf.inputs:
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
    set_in(bsdf, "Emission Strength", emission)
    set_in(bsdf, "Roughness", roughness)
    set_in(bsdf, "Coat Weight", coat)
    return mat


def floor_material():
    mat, nt, bsdf = new_mat("FloorTiles")
    coord = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (10.0 / 0.6, 9.0 / 0.6, 1.0)
    brick = nt.nodes.new("ShaderNodeTexBrick")
    brick.offset = 0.0
    brick.squash = 0.0
    set_in(brick, "Color1", (0.82, 0.76, 0.68, 1.0))
    set_in(brick, "Color2", (0.76, 0.70, 0.62, 1.0))
    set_in(brick, "Mortar", (0.62, 0.58, 0.53, 1.0))
    set_in(brick, "Scale", 1.0)
    set_in(brick, "Mortar Size", 0.014)
    set_in(brick, "Mortar Smooth", 0.2)
    set_in(brick, "Bias", 0.0)
    set_in(brick, "Brick Width", 0.5)
    set_in(brick, "Row Height", 0.5)
    nt.links.new(coord.outputs["Generated"], mapping.inputs["Vector"])
    nt.links.new(mapping.outputs["Vector"], brick.inputs["Vector"])
    nt.links.new(brick.outputs["Color"], bsdf.inputs["Base Color"])
    set_in(bsdf, "Roughness", 0.26)
    set_in(bsdf, "Specular IOR Level", 0.45)
    return mat


def wood_material():
    mat, nt, bsdf = new_mat("Wood")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    set_in(noise, "Scale", 7.0)
    set_in(noise, "Detail", 4.0)
    ramp_a = (0.42, 0.24, 0.11)
    ramp_b = (0.28, 0.15, 0.07)
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    set_in(mix, "A", (*ramp_b, 1.0))
    set_in(mix, "B", (*ramp_a, 1.0))
    nt.links.new(noise.outputs["Fac"], mix.inputs["Factor"])
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    set_in(bsdf, "Roughness", 0.52)
    return mat


# --- booth ----------------------------------------------------------------

def build_booth(coll, mats, artwork):
    root = bpy.data.objects.new("IslandBooth", None)
    coll.objects.link(root)
    root.empty_display_type = "PLAIN_AXES"
    root.empty_display_size = 0.4
    root["width_m"] = W
    root["depth_m"] = D
    root["height_m"] = H
    root["screen_m"] = (SCREEN_W, round(SCREEN_H, 3))
    root["note"] = (
        "Reconstructed from the shop photo. Tiles 600 mm, "
        "front about 3 tiles, depth about 1.5 tiles, top at 1000 mm."
    )

    metal = mats["metal"]
    top_mat = mats["top"]
    feet_mat = mats["feet"]
    bezel = mats["bezel"]
    screen = mats["screen"]
    led = mats["led"]

    body = box("Carcass", (0.0, 0.0, (BODY_BOTTOM + BODY_TOP) / 2.0), (BODY_W, BODY_D, BODY_TOP - BODY_BOTTOM), bevel=0.010)
    link(body, coll, metal, root)

    top = box("TopSlab", (0.0, 0.0, H - TOP_T / 2.0), (W, D, TOP_T), bevel=0.003)
    link(top, coll, top_mat, root)

    # Corner feet, slightly inset.
    foot_dx = W / 2.0 - 0.09
    foot_dy = D / 2.0 - 0.08
    for i, (fx, fy) in enumerate(((-1, -1), (1, -1), (1, 1), (-1, 1))):
        foot = box(f"Foot_{i}", (fx * foot_dx, fy * foot_dy, 0.016), (0.10, 0.07, 0.032), bevel=0.002)
        link(foot, coll, feet_mat, root)

    def add_screen(name, y_face, y_sign, width, height, zc, v0=0.0, v1=1.0):
        # y_sign is -1 for the aisle face and +1 for the back face.
        bezel_ob = box(
            name + "_bezel",
            (0.0, y_face + y_sign * 0.003, zc),
            (width + 0.018, 0.006, height + 0.018),
        )
        link(bezel_ob, coll, bezel, root)
        panel = box(
            name,
            (0.0, y_face + y_sign * 0.008, zc),
            (width, 0.008, height),
        )
        face = "-Y" if y_sign < 0 else "Y"
        assign_face_uv(panel, face, v0=v0, v1=v1)
        link(panel, coll, screen, root)

    front_y = -BODY_D / 2.0
    add_screen("FrontLightbox", front_y, -1, SCREEN_W, SCREEN_H, SCREEN_Z)
    add_screen("BackLightbox", BODY_D / 2.0, 1, SCREEN_W, SCREEN_H, SCREEN_Z)

    # LED channel in the shadow gap under the top lip.
    led_z = (BODY_TOP + (H - TOP_T)) / 2.0
    led_t = 0.009
    strips = (
        ("LED_Front", (0.0, -D / 2.0 + 0.014, led_z), (W - 0.10, 0.012, led_t)),
        ("LED_Back", (0.0, D / 2.0 - 0.014, led_z), (W - 0.10, 0.012, led_t)),
        ("LED_Left", (-W / 2.0 + 0.014, 0.0, led_z), (0.012, D - 0.10, led_t)),
        ("LED_Right", (W / 2.0 - 0.014, 0.0, led_z), (0.012, D - 0.10, led_t)),
    )
    for name, loc, dims in strips:
        link(box(name, loc, dims), coll, led, root)

    # Rear header lightbox sitting on the top, toward the back.
    header_w, header_h, header_d = 1.18, 0.30, 0.040
    header_z = H + header_h / 2.0
    header_y = 0.30
    link(box("HeaderFrame", (0.0, header_y, header_z), (header_w, header_d, header_h), bevel=0.003), coll, metal, root)
    header_screen = box(
        "HeaderScreen",
        (0.0, header_y - header_d / 2.0 - 0.004, header_z),
        (header_w - 0.06, 0.008, header_h - 0.045),
    )
    # Wide banner crop of the same campaign art, so it is not stretched.
    assign_face_uv(header_screen, "-Y", v0=0.06, v1=0.98)
    link(header_screen, coll, screen, root)

    build_phones(coll, mats, root)
    build_tray(coll, mats, root)
    link(
        box("WordmarkPlate", (0.10, 0.145, H + 0.048), (0.34, 0.006, 0.095)),
        coll,
        mats["bezel"],
        root,
    )
    add_text(
        "Wordmark",
        "realme 16",
        (0.10, 0.136, H + 0.048),
        0.055,
        (math.radians(90), 0.0, 0.0),
        coll,
        mats["letters"],
        root,
        extrude=0.004,
    )
    return root


def build_phones(coll, mats, root):
    specs = (
        ("Phone_White", -0.60, 0.00, 0.0, "white"),
        ("Phone_Mosaic", -0.38, 0.04, 0.04, "mosaic"),
        ("Phone_Lilac", -0.16, 0.02, -0.03, "lilac"),
        ("Phone_Blue", 0.68, 0.00, 0.0, "blue"),
    )
    for name, x, y, yaw, style in specs:
        pivot = bpy.data.objects.new(name + "_pivot", None)
        pivot.location = (x, y, H)
        pivot.rotation_euler = (math.radians(-8), 0.0, yaw)
        link(pivot, coll, None, root)
        add_phone(name, style, coll, mats, pivot)
        add_stand(name, coll, mats, pivot)
        tag = box(name + "_tag", (0.0, -0.03, 0.014), (0.038, 0.004, 0.022))
        link(tag, coll, mats["tag"], pivot, keep_world=False)


def add_phone(name, style, coll, mats, pivot):
    pw, pt, ph = 0.074, 0.0082, 0.158
    body_mat = {
        "white": mats["phone_white"],
        "mosaic": mats["phone_dark"],
        "lilac": mats["phone_lilac"],
        "blue": mats["phone_blue"],
    }[style]
    body = box(name, (0.0, 0.0, ph / 2.0 + 0.006), (pw, pt, ph), bevel=0.003)
    shade_smooth(body)
    link(body, coll, body_mat, pivot, keep_world=False)

    # Back cover faces the aisle (-Y).
    if style == "mosaic":
        cover = box(name + "_case", (0.0, -pt / 2.0 - 0.0008, ph / 2.0 + 0.006), (pw - 0.004, 0.0012, ph - 0.006))
        assign_face_uv(cover, "-Y")
        link(cover, coll, mats["mosaic"], pivot, keep_world=False)

    # Screen on the far side, in case the wide camera sees it.
    glass = box(name + "_glass", (0.0, pt / 2.0 + 0.0006, ph / 2.0 + 0.006), (pw - 0.006, 0.0008, ph - 0.010))
    link(glass, coll, mats["glass"], pivot, keep_world=False)

    cam_mat = mats["camera"]
    lens_mat = mats["lens"]
    z_cam = ph - 0.028
    if style == "lilac":
        island = box(name + "_cam", (-0.012, -pt / 2.0 - 0.0016, z_cam - 0.01), (0.020, 0.0016, 0.052), bevel=0.001)
        link(island, coll, cam_mat, pivot, keep_world=False)
        for k, dz in enumerate((-0.016, 0.0, 0.016)):
            lens = cylinder(name + f"_lens{k}", 0.0042, 0.0012, axis="Y", segments=16)
            lens.location = (-0.012, -pt / 2.0 - 0.0026, z_cam - 0.01 + dz)
            link(lens, coll, lens_mat, pivot, keep_world=False)
    elif style == "blue":
        island = box(name + "_cam", (0.016, -pt / 2.0 - 0.0016, z_cam), (0.026, 0.0016, 0.026), bevel=0.001)
        link(island, coll, cam_mat, pivot, keep_world=False)
        for k, (dx, dz) in enumerate(((-0.006, 0.005), (0.006, -0.005))):
            lens = cylinder(name + f"_lens{k}", 0.0045, 0.0012, axis="Y", segments=16)
            lens.location = (0.016 + dx, -pt / 2.0 - 0.0026, z_cam + dz)
            link(lens, coll, lens_mat, pivot, keep_world=False)
        for k, dz in enumerate((0.02, -0.03)):
            bubble = cylinder(name + f"_bubble{k}", 0.012, 0.0008, axis="Y", segments=20)
            bubble.location = (0.0, -pt / 2.0 - 0.0014, ph * 0.45 + dz)
            link(bubble, coll, mats["bubble"], pivot, keep_world=False)
    else:
        island = box(name + "_cam", (-pw / 2.0 + 0.020, -pt / 2.0 - 0.0016, z_cam), (0.024, 0.0016, 0.026), bevel=0.001)
        link(island, coll, cam_mat, pivot, keep_world=False)
        for k, (dx, dz) in enumerate(((-0.005, 0.005), (0.005, -0.005))):
            lens = cylinder(name + f"_lens{k}", 0.004, 0.0012, axis="Y", segments=16)
            lens.location = (-pw / 2.0 + 0.020 + dx, -pt / 2.0 - 0.0026, z_cam + dz)
            link(lens, coll, lens_mat, pivot, keep_world=False)


def add_stand(name, coll, mats, pivot):
    base = box(name + "_stand_base", (0.0, 0.004, 0.002), (0.048, 0.032, 0.003))
    link(base, coll, mats["acrylic"], pivot, keep_world=False)
    back = box(name + "_stand_back", (0.0, 0.014, 0.048), (0.042, 0.0025, 0.088))
    link(back, coll, mats["acrylic"], pivot, keep_world=False)


def build_tray(coll, mats, root):
    tray = box("InfoTray", (0.12, -0.20, H + 0.007), (0.46, 0.20, 0.012), bevel=0.002)
    link(tray, coll, mats["tray"], root)
    card_colors = (
        mats["card_green"],
        mats["card_yellow"],
        mats["card_orange"],
        mats["card_white"],
        mats["card_green"],
    )
    for i, mat in enumerate(card_colors):
        x = 0.12 - 0.16 + i * 0.08
        card = box(f"InfoCard_{i}", (x, -0.20, H + 0.015), (0.062, 0.11, 0.004))
        link(card, coll, mat, root)


# --- shop -----------------------------------------------------------------

def build_store(coll, mats):
    floor = box("Floor", (0.0, -0.4, -0.02), (10.0, 9.0, 0.04))
    link(floor, coll, mats["floor"])

    wall_mat = mats["wall"]
    dark = mats["darkwall"]
    wood = mats["wood"]

    # Back wall close behind the island, the way the aisle photo reads.
    link(box("BackWall", (0.0, 1.78, 1.52), (8.6, 0.12, 3.04)), coll, dark)
    link(box("LeftWall", (-4.15, -0.2, 1.52), (0.12, 4.6, 3.04)), coll, wall_mat)
    link(box("RightWall", (4.15, -0.2, 1.52), (0.12, 4.6, 3.04)), coll, wall_mat)
    link(box("Ceiling", (0.0, -0.2, 3.06), (8.8, 5.0, 0.08)), coll, mats["ceiling"])

    # Wood cabinet under a peg wall of accessory packs.
    link(box("BackCabinet", (0.0, 1.48, 0.42), (6.4, 0.42, 0.84)), coll, wood)
    link(box("BackCabinetTop", (0.0, 1.48, 0.855), (6.5, 0.46, 0.03)), coll, wood)
    product_grid(coll, mats, x0=-2.9, x1=2.9, y=1.22, z0=1.05, z1=2.35, cols=14, rows=4)

    # Side bays. Packs sit on the face that looks into the aisle.
    link(box("LeftCabinet", (-3.55, 0.15, 0.42), (0.55, 2.4, 0.84)), coll, wood)
    product_grid(coll, mats, x0=-3.22, x1=-3.22, y=0.0, z0=1.05, z1=2.15, cols=5, rows=3, along="Y", y0=-0.85, y1=1.15, face="X")
    link(box("RightCabinet", (3.55, 0.15, 0.42), (0.55, 2.4, 0.84)), coll, wood)
    product_grid(coll, mats, x0=3.22, x1=3.22, y=0.0, z0=1.05, z1=2.15, cols=5, rows=3, along="Y", y0=-0.85, y1=1.15, face="-X")

    # Empty accessory hooks on the right, like the open rail in the photo.
    for i in range(7):
        z = 1.25 + (i % 3) * 0.28
        y = -0.55 + (i // 3) * 0.45
        hook = cylinder(f"Hook_{i}", 0.004, 0.16, axis="X", segments=8)
        hook.location = (3.55, y, z)
        link(hook, coll, mats["metal"])

    add_text(
        "StoreSign",
        "mylo",
        (1.85, 1.70, 2.42),
        0.34,
        (math.radians(90), 0.0, 0.0),
        coll,
        mats["sign"],
        extrude=0.012,
    )

    # A second, smaller run of the word on the left of the dark wall.
    add_text(
        "StoreSignLeft",
        "mylo",
        (-1.85, 1.70, 2.42),
        0.34,
        (math.radians(90), 0.0, 0.0),
        coll,
        mats["sign"],
        extrude=0.012,
    )


def product_grid(coll, mats, x0, x1, y, z0, z1, cols, rows, along="X", y0=None, y1=None, face="-Y"):
    palette = [mats[n] for n in ("pack_green", "pack_black", "pack_orange", "pack_blue", "pack_white", "pack_red")]
    if along == "X":
        xs = [x0 + (x1 - x0) * (i + 0.5) / cols for i in range(cols)]
        ys = [y] * cols
    else:
        ys = [y0 + (y1 - y0) * (i + 0.5) / max(cols, 1) for i in range(max(cols, 4))]
        xs = [x0] * len(ys)
        cols = len(xs)
    zs = [z0 + (z1 - z0) * (r + 0.5) / rows for r in range(rows)]
    idx = 0
    for x, py in zip(xs, ys):
        for z in zs:
            mat = palette[idx % len(palette)]
            if face == "-Y":
                dims = (0.13, 0.025, 0.17)
                loc = (x, y, z)
            elif face == "X":
                dims = (0.025, 0.13, 0.17)
                loc = (x, py, z)
            else:
                dims = (0.025, 0.13, 0.17)
                loc = (x, py, z)
            link(box(f"Pack_{idx}", loc, dims, bevel=0.002), coll, mat)
            idx += 1


def add_light(name, loc, size, power, color, coll, target):
    light_data = bpy.data.lights.new(name, "AREA")
    light_data.energy = power
    light_data.color = color
    light_data.shape = "RECTANGLE"
    light_data.size = size[0]
    light_data.size_y = size[1]
    ob = bpy.data.objects.new(name, light_data)
    ob.location = loc
    coll.objects.link(ob)
    look_at(ob, target)
    return ob


def build_lights(coll):
    warm = (1.0, 0.94, 0.86)
    cool = (0.90, 0.95, 1.0)
    # Ceiling troffers, the even retail wash in the photo.
    positions = (
        (-2.2, -1.3),
        (0.0, -1.3),
        (2.2, -1.3),
        (-2.2, 0.35),
        (0.0, 0.35),
        (2.2, 0.35),
        (-1.6, 1.35),
        (1.6, 1.35),
    )
    for i, (x, y) in enumerate(positions):
        add_light(f"Troffer_{i}", (x, y, 2.96), (1.15, 0.42), 26.0, warm, coll, (x, y, 0.5))
    # Soft aisle fill so the metal front is not a black mirror.
    add_light("AisleFill", (0.35, -2.55, 1.85), (2.4, 1.1), 14.0, cool, coll, (0.0, 0.1, 0.7))
    # A tighter pool on the island top, where the phones sit.
    add_light("TopSpot", (0.2, -0.85, 2.7), (0.7, 0.45), 18.0, warm, coll, (0.05, 0.05, 1.05))


def build_cameras(coll):
    def camera(name, loc, target, lens):
        data = bpy.data.cameras.new(name)
        data.lens = lens
        data.clip_end = 40.0
        data.dof.use_dof = False
        ob = bpy.data.objects.new(name, data)
        ob.location = loc
        coll.objects.link(ob)
        look_at(ob, target)
        return ob

    # Three-quarter from the aisle, close to the reference photo.
    camera("CAM_Hero", (1.28, -2.35, 1.16), (0.02, 0.12, 0.68), 28)
    # Pulled back so the shop reads around the island.
    camera("CAM_Store", (2.35, -3.35, 1.72), (0.0, 0.40, 1.05), 24)
    camera("CAM_Front", (0.0, -2.55, 1.12), (0.0, 0.05, 0.72), 34)
    camera("CAM_Detail", (0.28, -1.05, 1.52), (0.02, 0.10, 1.06), 42)


def setup_world(scene):
    world = scene.world
    if world is None:
        world = bpy.data.worlds.new("ShopWorld")
        scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg is None:
        bg = world.node_tree.nodes.new("ShaderNodeBackground")
    bg.inputs[0].default_value = (0.62, 0.70, 0.78, 1.0)
    bg.inputs[1].default_value = 0.08


def setup_render(scene):
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 3
    scene.cycles.transmission_bounces = 2
    scene.cycles.transparent_max_bounces = 4
    scene.cycles.caustics_reflective = False
    scene.cycles.caustics_refractive = False
    scene.cycles.samples = 32 if MODE == "preview" else 80
    scene.cycles.adaptive_threshold = 0.04 if MODE == "preview" else 0.02
    if MODE == "preview":
        scene.render.resolution_x = 960
        scene.render.resolution_y = 540
    else:
        scene.render.resolution_x = 1600
        scene.render.resolution_y = 900
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.film_transparent = False
    try:
        scene.view_settings.view_transform = "AgX"
    except TypeError:
        pass
    scene.view_settings.exposure = -0.15
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    scene.camera = bpy.data.objects["CAM_Hero"]


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    for block in (bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.cameras, bpy.data.images, bpy.data.curves):
        for item in list(block):
            if item.users == 0:
                block.remove(item)


def write_notes():
    text = bpy.data.texts.new("DIMENSIONS")
    text.write(
        "\n".join(
            [
                "realme 16 Series island — reconstructed from the shop photo",
                "",
                "Overall counter     1800 x 900 x 1000 mm",
                "Top slab            48 mm thick, sits proud of the carcass",
                "Front lightbox      1480 x 662 mm",
                "Rear header         1180 x 300 x 40 mm",
                "LED                 continuous slot under the top lip",
                "",
                "How the size was read:",
                "  floor tiles in the photo are the usual 600 mm shop tile,",
                "  the front covers about three tiles (1800 mm),",
                "  the visible end is about one and a half tiles (900 mm),",
                "  the top sits at hip height, taken as 1000 mm.",
                "",
                "The lightbox artwork is the panel from the reference photo,",
                "straightened onto the screen. The same campaign panel is on",
                "the back face so the island reads from both aisles.",
                "",
                "Cameras: CAM_Hero (the photo angle), CAM_Store, CAM_Front.",
                "Units are metres. The IslandBooth empty carries the sizes.",
            ]
        )
    )


def main():
    os.makedirs(TEX_DIR, exist_ok=True)
    os.makedirs(RENDER_DIR, exist_ok=True)
    clear_scene()
    scene = bpy.context.scene

    print("loading reference photo")
    src = bpy.data.images.load(PHOTO)
    artwork = warp_lightbox(src, SCREEN_QUAD, 1400, 626, "LightboxArt")
    save_srgb_preview(artwork, os.path.join(TEX_DIR, "lightbox_front.png"))
    bpy.data.images.remove(src)
    mosaic = mosaic_image()

    mats = {
        "metal": make_principled("MetalFrame", (0.34, 0.35, 0.37), metallic=0.92, roughness=0.30, coat=0.12),
        "top": make_principled("TopLaminate", (0.50, 0.51, 0.53), metallic=0.55, roughness=0.36),
        "feet": make_principled("Feet", (0.18, 0.18, 0.19), metallic=0.7, roughness=0.45),
        "bezel": make_principled("Bezel", (0.08, 0.08, 0.09), metallic=0.4, roughness=0.4),
        "screen": image_material("Lightbox", artwork, emission=0.65, roughness=0.35, coat=0.18),
        "led": make_principled("LED", (0.75, 0.88, 1.0), roughness=0.4, emission=40.0, emit_color=(0.75, 0.88, 1.0)),
        "letters": make_principled("Letters", (0.96, 0.96, 0.97), roughness=0.25, emission=1.4, emit_color=(1.0, 1.0, 1.0)),
        "phone_white": make_principled("PhoneWhite", (0.90, 0.90, 0.91), roughness=0.22, coat=0.4),
        "phone_dark": make_principled("PhoneDark", (0.07, 0.07, 0.08), roughness=0.28, coat=0.2),
        "phone_lilac": make_principled("PhoneLilac", (0.70, 0.66, 0.80), roughness=0.22, coat=0.45),
        "phone_blue": make_principled("PhoneBlue", (0.72, 0.84, 0.93), roughness=0.20, coat=0.5),
        "camera": make_principled("CameraIsland", (0.04, 0.04, 0.045), roughness=0.25, metallic=0.3),
        "lens": make_principled("Lens", (0.02, 0.03, 0.05), roughness=0.08, metallic=0.1, coat=0.6),
        "bubble": make_principled("Bubble", (0.85, 0.92, 0.98), roughness=0.15, coat=0.5),
        "glass": make_principled("PhoneGlass", (0.02, 0.02, 0.025), roughness=0.08, coat=0.3),
        "acrylic": make_principled("Acrylic", (0.92, 0.95, 0.97), roughness=0.04, transmission=0.96),
        "tray": make_principled("Tray", (0.86, 0.80, 0.68), roughness=0.45),
        "tag": make_principled("PriceTag", (0.95, 0.72, 0.08), roughness=0.4, emission=0.35, emit_color=(0.95, 0.72, 0.08)),
        "card_green": make_principled("CardGreen", (0.20, 0.62, 0.38), roughness=0.45),
        "card_yellow": make_principled("CardYellow", (0.93, 0.78, 0.22), roughness=0.45),
        "card_orange": make_principled("CardOrange", (0.90, 0.42, 0.16), roughness=0.45),
        "card_white": make_principled("CardWhite", (0.94, 0.94, 0.93), roughness=0.45),
        "floor": floor_material(),
        "wood": wood_material(),
        "wall": make_principled("Wall", (0.78, 0.76, 0.72), roughness=0.7),
        "darkwall": make_principled("DarkWall", (0.045, 0.05, 0.09), roughness=0.55),
        "ceiling": make_principled("Ceiling", (0.90, 0.90, 0.91), roughness=0.8),
        "sign": make_principled("Sign", (0.93, 0.90, 0.96), roughness=0.35, emission=0.8, emit_color=(0.93, 0.90, 0.96)),
        "pack_green": make_principled("PackGreen", (0.15, 0.55, 0.28), roughness=0.55),
        "pack_black": make_principled("PackBlack", (0.06, 0.06, 0.07), roughness=0.5),
        "pack_orange": make_principled("PackOrange", (0.86, 0.38, 0.12), roughness=0.5),
        "pack_blue": make_principled("PackBlue", (0.16, 0.38, 0.75), roughness=0.5),
        "pack_white": make_principled("PackWhite", (0.92, 0.92, 0.93), roughness=0.45),
        "pack_red": make_principled("PackRed", (0.70, 0.12, 0.16), roughness=0.5),
        "mosaic": image_material("MosaicCase", mosaic, emission=0.0, roughness=0.35, coat=0.15),
    }

    booth = bpy.data.collections.new("Booth")
    store = bpy.data.collections.new("Store")
    lights = bpy.data.collections.new("Lights")
    cameras = bpy.data.collections.new("Cameras")
    for c in (booth, store, lights, cameras):
        scene.collection.children.link(c)

    print("building booth")
    build_booth(booth, mats, artwork)
    print("building store")
    build_store(store, mats)
    build_lights(lights)
    build_cameras(cameras)
    setup_world(scene)
    setup_render(scene)
    write_notes()

    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    print("saved", BLEND_PATH)

    if MODE == "build":
        return

    shots = [("CAM_Hero", os.path.join(RENDER_DIR, "hero.png"))]
    if MODE == "final":
        shots.append(("CAM_Store", os.path.join(RENDER_DIR, "store.png")))
        shots.append(("CAM_Detail", os.path.join(RENDER_DIR, "detail.png")))
        shots.append(("CAM_Front", os.path.join(RENDER_DIR, "front.png")))
    elif MODE == "preview":
        shots.append(("CAM_Store", os.path.join(RENDER_DIR, "store.png")))
    for cam, path in shots:
        print("rendering", cam, path)
        scene.camera = bpy.data.objects[cam]
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        print("wrote", path)


if __name__ == "__main__":
    main()
