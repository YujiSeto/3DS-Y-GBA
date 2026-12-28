#!/usr/bin/env python3
"""
Builds the animated 3D Game Boy Advance Cartridge CGFX banner template
(`public/wasm/cartridge3d.cgfx`) for Nintendo 3DS HOME Menu.

Follows every real-hardware constraint verified by bheppe/iconmaker-3ds & pycgfx:
- Clean box/quad geometry (zero crash-prone animated rounded triangle fans)
- Every material carries a PICA200 texture (untextured materials crash HOME Menu)
- Every mesh bound to its node's bone, zero skinning, matte materials
- Node `Stage` uses `BillboardMode.YAxial` so the cartridge always faces the player
- Child node `Cartridge` smoothly floats and gently pans +/-20 deg (lingering squarely front)
- Node `Name` uses `BillboardMode.YAxial` so the floating game title always faces the player

Swappable TXOB textures (unambiguously identified by exact dimensions):
- 256x128 RGB565   -> LABEL (front cartridge sticker artwork)
- 256x64  RGBA4444 -> NAME  (transparent camera-facing title strip below cartridge)
- 128x128 RGB565   -> FRONT (detailed shaded front GBA shell faceplate with embossed groove & triangle)
- 16x16   RGB565   -> BODY  (shaded 3D cartridge side/back plastic shell)
- 8x8     RGB565   -> LIP   (top overhanging GBA shoulder lip & back detail highlight)

Usage:
  python3 scripts/make-cartridge3d.py <path/to/pycgfx> <output/cartridge3d.cgfx>
"""

import base64
import io
import json
import math
import os
import random
import struct
import sys
import tempfile


CARTRIDGE_Y = 2.55
NAME_W = 24.0
NAME_Y = -8.05
BOB_AMP = 0.38
SWAY_MAX_DEG = 16.0
TILT_BASE_DEG = 4.5
TILT_AMP_DEG = 2.0
LOOP_SECONDS = 5.6

# Front silhouette UV bounds for the 128x128 FRONT faceplate texture
FRONT_X0, FRONT_X1 = -8.35, 8.35
FRONT_Y0, FRONT_Y1 = -4.55, 5.15


def noise_png(w: int, h: int) -> bytes:
    from PIL import Image

    rnd = random.Random(w * 1000 + h)
    im = Image.frombytes(
        "RGBA",
        (w, h),
        bytes(rnd.randrange(256) for _ in range(w * h * 4)),
    )
    buf = io.BytesIO()
    im.save(buf, "PNG")
    return buf.getvalue()


def solid_png(w: int, h: int, rgb: tuple[int, int, int]) -> bytes:
    from PIL import Image

    buf = io.BytesIO()
    Image.new("RGBA", (w, h), rgb + (255,)).save(buf, "PNG")
    return buf.getvalue()


class GltfBuilder:
    def __init__(self) -> None:
        self.buf = bytearray()
        self.views: list[dict] = []
        self.accessors: list[dict] = []

    def add(self, data: bytes, comp: int, typ: str, count: int, target=None, minmax=None) -> int:
        while len(self.buf) % 4:
            self.buf.append(0)
        view: dict = {"buffer": 0, "byteOffset": len(self.buf), "byteLength": len(data)}
        if target:
            view["target"] = target
        self.buf += data
        self.views.append(view)
        acc: dict = {
            "bufferView": len(self.views) - 1,
            "componentType": comp,
            "count": count,
            "type": typ,
        }
        if minmax:
            acc["min"], acc["max"] = minmax
        self.accessors.append(acc)
        return len(self.accessors) - 1

    def prim(self, quads: list, material: int) -> dict:
        pos, nrm, uvs, idx = [], [], [], []
        for quad in quads:
            verts, normal = quad[0], quad[1]
            uv = quad[2] if len(quad) > 2 else [(0.0, 1.0), (1.0, 1.0), (1.0, 0.0), (0.0, 0.0)]
            base = len(pos)
            pos.extend(verts)
            nrm.extend([normal] * 4)
            uvs.extend(uv)
            idx.extend([base, base + 1, base + 2, base, base + 2, base + 3])

        p = self.add(
            b"".join(struct.pack("<3f", *v) for v in pos),
            5126,
            "VEC3",
            len(pos),
            34962,
            (
                [min(v[i] for v in pos) for i in range(3)],
                [max(v[i] for v in pos) for i in range(3)],
            ),
        )
        n = self.add(
            b"".join(struct.pack("<3f", *v) for v in nrm),
            5126,
            "VEC3",
            len(nrm),
            34962,
        )
        t = self.add(
            b"".join(struct.pack("<2f", *v) for v in uvs),
            5126,
            "VEC2",
            len(uvs),
            34962,
        )
        i = self.add(
            b"".join(struct.pack("<H", v) for v in idx),
            5123,
            "SCALAR",
            len(idx),
            34963,
        )
        return {
            "attributes": {"POSITION": p, "NORMAL": n, "TEXCOORD_0": t},
            "indices": i,
            "material": material,
        }


def box_quads(x0: float, x1: float, y0: float, y1: float, z0: float, z1: float) -> list:
    """Six outward-facing CCW quads forming a clean solid 3D box."""
    return [
        # Front (+Z)
        ([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], (0, 0, 1)),
        # Back (-Z)
        ([(x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0)], (0, 0, -1)),
        # Right (+X)
        ([(x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1)], (1, 0, 0)),
        # Left (-X)
        ([(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)], (-1, 0, 0)),
        # Top (+Y)
        ([(x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)], (0, 1, 0)),
        # Bottom (-Y)
        ([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], (0, -1, 0)),
    ]


def front_face_quad(x0: float, x1: float, y0: float, y1: float, z: float) -> tuple:
    """Front (+Z) quad with exact linear UVs mapped into the 128x128 FRONT faceplate texture."""
    u0 = (x0 - FRONT_X0) / (FRONT_X1 - FRONT_X0)
    u1 = (x1 - FRONT_X0) / (FRONT_X1 - FRONT_X0)
    v_bot = (FRONT_Y1 - y0) / (FRONT_Y1 - FRONT_Y0)
    v_top = (FRONT_Y1 - y1) / (FRONT_Y1 - FRONT_Y0)
    uv = [(u0, v_bot), (u1, v_bot), (u1, v_top), (u0, v_top)]
    return ([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], (0, 0, 1), uv)


def box_quads_without_front(x0: float, x1: float, y0: float, y1: float, z0: float, z1: float) -> list:
    """Five outward-facing CCW quads (back, right, left, top, bottom) omitting the front (+Z) face."""
    return box_quads(x0, x1, y0, y1, z0, z1)[1:]


def build_cartridge_gltf() -> dict:
    b = GltfBuilder()

    # 1. Main wide horizontal GBA Cartridge body (15.4 x 7.65 x 1.64, authentic ~1.74:1 GBA silhouette)
    body_side_quads = box_quads_without_front(-7.7, 7.7, -4.55, 3.1, -0.82, 0.82)
    # Recessed bottom edge connector block
    body_side_quads.extend(box_quads(-6.6, 6.6, -4.92, -4.55, -0.66, 0.66))
    prim_body = b.prim(body_side_quads, material=1)

    # 2. Iconic GBA overhanging top shoulder grip lip (+0.65 wider each side, projects forward +0.22)
    lip_side_quads = box_quads_without_front(-8.35, 8.35, 3.1, 5.15, -1.04, 1.04)
    # Subtle side grip rails & embossed back plate
    lip_side_quads.extend(box_quads(-7.96, -7.68, -3.15, 3.1, -0.68, 0.68))
    lip_side_quads.extend(box_quads(7.68, 7.96, -3.15, 3.1, -0.68, 0.68))
    lip_side_quads.extend(box_quads(-6.2, 6.2, -3.2, 2.5, -0.92, -0.82))
    prim_lip = b.prim(lip_side_quads, material=2)

    # 3. High-detail front GBA plastic faceplate (lip front + body front mapped to 128x128 FRONT texture)
    # Carries the recessed "GAME BOY ADVANCE" pill groove, lip cast shadow, side channels, sticker bezel, and bottom triangle!
    front_quads = [
        front_face_quad(-8.35, 8.35, 3.1, 5.15, 1.04),
        front_face_quad(-7.7, 7.7, -4.55, 3.1, 0.82),
    ]
    prim_front = b.prim(front_quads, material=4)

    # 4. Wide horizontal front cartridge sticker label (13.0 x 5.8, sits crisply inside the FRONT bezel)
    label_uv = [(0.0, 1.0), (1.0, 1.0), (1.0, 0.0), (0.0, 0.0)]
    label_quads = [
        ([(-6.5, -3.15, 0.865), (6.5, -3.15, 0.865), (6.5, 2.65, 0.865), (-6.5, 2.65, 0.865)], (0, 0, 1), label_uv),
    ]
    prim_label = b.prim(label_quads, material=0)

    # 5. Camera-facing floating game title strip (24.0 x 6.0, exact 4:1 matching 256x64 NAME)
    nx0, nx1, ny0, ny1 = -NAME_W / 2.0, NAME_W / 2.0, NAME_Y, NAME_Y + NAME_W / 4.0
    prim_name = b.prim(
        [([(nx0, ny0, 0.0), (nx1, ny0, 0.0), (nx1, ny1, 0.0), (nx0, ny1, 0.0)], (0, 0, 1), label_uv)],
        material=3,
    )

    # Front-focused showcase animation (5.6s loop, 49 keyframes):
    # `Stage` parent bone has BillboardMode.YAxial so the cartridge NEVER turns its back to the player.
    # `Cartridge` child gently lingers facing straight front, then smoothly pans +/-16 deg to show 3D depth.
    n_keys = 49
    times = [LOOP_SECONDS * i / (n_keys - 1) for i in range(n_keys)]
    trans = []
    rots = []
    for t in times:
        phase = 2.0 * math.pi * t / LOOP_SECONDS
        # Smooth weightless vertical float
        y_pos = CARTRIDGE_Y + BOB_AMP * math.sin(phase * 2.0)
        trans.append((0.0, y_pos, 0.0))

        # Front-lingering showcase Y-sway: spends longer facing squarely front, gently turns +/-16 deg
        front_weighted = (math.sin(phase) - 0.16 * math.sin(3.0 * phase)) / 1.16
        ang_y = math.radians(SWAY_MAX_DEG * front_weighted)
        # Gentle hero pitch so the overhanging GBA grip shoulder catches 3D depth cleanly
        ang_x = math.radians(TILT_BASE_DEG + TILT_AMP_DEG * math.cos(phase))

        cy, sy = math.cos(ang_y * 0.5), math.sin(ang_y * 0.5)
        cx, sx = math.cos(ang_x * 0.5), math.sin(ang_x * 0.5)
        # q = q_y * q_x
        rots.append((cy * sx, sy * cx, -sy * sx, cy * cx))

    t_acc = b.add(b"".join(struct.pack("<f", t) for t in times), 5126, "SCALAR", n_keys, None, ([0.0], [LOOP_SECONDS]))
    p_acc = b.add(b"".join(struct.pack("<3f", *v) for v in trans), 5126, "VEC3", n_keys)
    r_acc = b.add(b"".join(struct.pack("<4f", *q) for q in rots), 5126, "VEC4", n_keys)
    s_acc = b.add(struct.pack("<3f", 1.0, 1.0, 1.0) * n_keys, 5126, "VEC3", n_keys)

    # Distinct texture dimensions guarantee unambiguous TXOB lookup in TypeScript!
    images = [
        ("LABEL", noise_png(256, 128)),
        ("BODY", solid_png(16, 16, (52, 56, 108))),
        ("LIP", solid_png(8, 8, (96, 102, 166))),
        ("NAME", noise_png(256, 64)),
        ("FRONT", noise_png(128, 128)),
    ]

    return {
        "asset": {"version": "2.0", "generator": "3DS Y GBA make-cartridge3d.py"},
        "scene": 0,
        "scenes": [{"nodes": [0, 2]}],
        "nodes": [
            {"name": "Stage", "children": [1]},
            {"name": "Cartridge", "mesh": 0, "translation": [0.0, CARTRIDGE_Y, 0.0]},
            {"name": "Name", "mesh": 1},
        ],
        "meshes": [
            {"name": "Cartridge", "primitives": [prim_label, prim_front, prim_body, prim_lip]},
            {"name": "Name", "primitives": [prim_name]},
        ],
        "materials": [
            {
                "name": "LABEL",
                "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicFactor": 0},
            },
            {
                "name": "BODY",
                "pbrMetallicRoughness": {"baseColorTexture": {"index": 1}, "metallicFactor": 0},
            },
            {
                "name": "LIP",
                "pbrMetallicRoughness": {"baseColorTexture": {"index": 2}, "metallicFactor": 0},
            },
            {
                "name": "NAME",
                "alphaMode": "MASK",
                "alphaCutoff": 0.5,
                "doubleSided": True,
                "pbrMetallicRoughness": {"baseColorTexture": {"index": 3}, "metallicFactor": 0},
            },
            {
                "name": "FRONT",
                "pbrMetallicRoughness": {"baseColorTexture": {"index": 4}, "metallicFactor": 0},
            },
        ],
        "textures": [{"source": i, "sampler": 0} for i in range(len(images))],
        "samplers": [
            {"magFilter": 9729, "minFilter": 9729, "wrapS": 33071, "wrapT": 33071}
        ],
        "images": [
            {"name": name, "mimeType": "image/png", "uri": "data:image/png;base64," + base64.b64encode(data).decode()}
            for name, data in images
        ],
        "buffers": [
            {
                "byteLength": len(b.buf),
                "uri": "data:application/octet-stream;base64," + base64.b64encode(bytes(b.buf)).decode(),
            }
        ],
        "bufferViews": b.views,
        "accessors": b.accessors,
        "animations": [
            {
                "name": "ShowcaseFloat",
                "samplers": [
                    {"input": t_acc, "output": p_acc, "interpolation": "LINEAR"},
                    {"input": t_acc, "output": r_acc, "interpolation": "LINEAR"},
                    {"input": t_acc, "output": s_acc, "interpolation": "LINEAR"},
                ],
                "channels": [
                    {"sampler": 0, "target": {"node": 1, "path": "translation"}},
                    {"sampler": 1, "target": {"node": 1, "path": "rotation"}},
                    {"sampler": 2, "target": {"node": 1, "path": "scale"}},
                ],
            }
        ],
    }


def apply_hardware_fixes(cgfx) -> None:
    from cgfx.mtob import ColorFloat, FragmentLightingFlags
    from cgfx.primitives import VertexAttributeUsage
    from cgfx.sobj import BillboardMode

    model = cgfx.data.models["COMMON"]
    bones = list(model.skeleton.bones)
    materials = list(model.materials)

    for mesh in model.meshes.data.contents:
        owners = [bn for bn in bones if mesh.name == bn or mesh.name.startswith(bn + "_")]
        if not owners:
            sys.exit("Error: no bone owner found for mesh " + mesh.name)
        mesh.mesh_node_name = max(owners, key=len)
        mesh.name = mesh.mesh_node_name + "_" + materials[mesh.material_index]

    for shape, mesh in zip(model.shapes.data.contents, model.meshes.data.contents):
        shape.name = mesh.name

    for shape in model.shapes.data.contents:
        for ps in shape.primitive_sets.data.contents:
            if ps.skinning_mode != 0:
                sys.exit("Error: mesh is skinned: " + shape.name)
        for attr in shape.vertex_attributes.data.contents:
            streams = attr.vertex_streams.data.contents if hasattr(attr, "vertex_streams") else (attr,)
            for st in streams:
                if st.usage in (VertexAttributeUsage.BoneIndex, VertexAttributeUsage.BoneWeight):
                    sys.exit("Error: mesh has bone weights: " + shape.name)

    # Keep both the floating stage pivot and title strip Y-axial billboarded so the
    # HOME Menu turntable never hides the front GBA cartridge artwork behind its back!
    stage_bone = model.skeleton.bones["Stage"]
    cart_bone = model.skeleton.bones["Cartridge"]
    if cart_bone.parent is not stage_bone or stage_bone.joint_id >= cart_bone.joint_id:
        sys.exit("Error: Stage bone must be the topological parent of Cartridge")

    stage_bone.billboard_mode = BillboardMode.YAxial
    cart_bone.billboard_mode = BillboardMode.Off
    model.skeleton.bones["Name"].billboard_mode = BillboardMode.YAxial

    for mat_name in model.materials:
        mat = model.materials[mat_name]
        mat.material_color.constant[0] = ColorFloat(0, 0, 0, 1)
        spec = mat.fragment_shader.texture_combiners[2]
        spec.src_rgb = 0xFFF
        spec.combine_rgb = 0
        mat.fragment_shader.fragment_lighting.flags = FragmentLightingFlags(0)
        mat.fragment_shader.fragment_lighting_table.distribution_0_sampler = None


def main() -> None:
    if len(sys.argv) != 3:
        print("Usage: make-cartridge3d.py <path/to/pycgfx> <output/cartridge3d.cgfx>", file=sys.stderr)
        sys.exit(1)

    pycgfx_dir = os.path.abspath(sys.argv[1])
    out_path = os.path.abspath(sys.argv[2])
    os.makedirs(os.path.dirname(out_path), exist_ok=True)

    sys.path.insert(0, pycgfx_dir)
    import gltflib
    import main as pycgfx
    from cgfx.txob import TextureFormat

    orig_to_txob = pycgfx.swizzler.to_txob

    def patched_to_txob(im):
        # NAME (256x64) needs transparency (RGBA4); LABEL/BODY/LIP are opaque (RGB565)
        fmt = TextureFormat.RGBA4 if im.size == (256, 64) else TextureFormat.RGB565
        return orig_to_txob(im, fmt)

    pycgfx.swizzler.to_txob = patched_to_txob

    gltf = build_cartridge_gltf()
    with tempfile.TemporaryDirectory() as tmp:
        gltf_path = os.path.join(tmp, "cartridge3d.gltf")
        with open(gltf_path, "w", encoding="utf-8") as f:
            json.dump(gltf, f)
        cgfx = pycgfx.convert_gltf(gltflib.GLTF.load(gltf_path, load_file_resources=True))

    apply_hardware_fixes(cgfx)
    data = pycgfx.write(cgfx)
    if len(data) > 0x80000:
        sys.exit(f"Error: cartridge3d.cgfx too large ({len(data)} bytes > 512 KB HOME Menu limit)")

    with open(out_path, "wb") as f:
        f.write(data)
    print(f"Generated {out_path} ({len(data)} bytes)")


if __name__ == "__main__":
    main()
