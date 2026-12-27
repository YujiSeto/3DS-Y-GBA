#!/usr/bin/env python3
"""
Builds the animated 3D Game Boy Advance Cartridge CGFX banner template
(`public/wasm/cartridge3d.cgfx`) for Nintendo 3DS HOME Menu.

Follows every real-hardware constraint verified by bheppe/iconmaker-3ds & pycgfx:
- Clean box/quad geometry (zero crash-prone animated rounded triangle fans)
- Every material carries a PICA200 texture (untextured materials crash HOME Menu)
- Every mesh bound to its node's bone, zero skinning, matte materials
- Node `Cartridge` smoothly bobs vertically (4.0s loop) while HOME Menu rotates it in 3D
- Node `Name` uses `BillboardMode.YAxial` so the floating game title always faces the player

Swappable TXOB textures (unambiguously identified by exact dimensions):
- 256x128 RGB565   -> LABEL (front cartridge sticker artwork)
- 256x64  RGBA4444 -> NAME  (transparent camera-facing title strip below cartridge)
- 16x16   RGB565   -> BODY  (main GBA cartridge plastic shell color)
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


CARTRIDGE_Y = 2.5
NAME_W = 24.0
NAME_Y = -7.9
BOB_AMP = 0.42
BOB_SECONDS = 4.0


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


def build_cartridge_gltf() -> dict:
    b = GltfBuilder()

    # 1. Main wide horizontal GBA Cartridge body (13.6 x 7.4 x 1.45, authentic ~1.65:1 ratio)
    body_quads = box_quads(-6.8, 6.8, -4.1, 3.3, -0.725, 0.725)
    # Recessed bottom edge connector block
    body_quads.extend(box_quads(-5.9, 5.9, -4.45, -4.1, -0.58, 0.58))
    prim_body = b.prim(body_quads, material=1)

    # 2. Iconic GBA overhanging top shoulder grip lip (+0.55 wider each side, thicker front/back)
    lip_quads = box_quads(-7.35, 7.35, 3.05, 4.9, -0.92, 0.92)
    # Subtle side grip rails & embossed back plate so rear view looks molded when turning in 3D
    lip_quads.extend(box_quads(-7.05, -6.78, -2.8, 3.05, -0.62, 0.62))
    lip_quads.extend(box_quads(6.78, 7.05, -2.8, 3.05, -0.62, 0.62))
    lip_quads.extend(box_quads(-5.6, 5.6, -2.9, 2.3, -0.82, -0.725))
    prim_lip = b.prim(lip_quads, material=2)

    # 3. Wide horizontal front cartridge sticker label (11.6 x 5.8, exact 2:1 matching 256x128 LABEL)
    label_uv = [(0.0, 1.0), (1.0, 1.0), (1.0, 0.0), (0.0, 0.0)]
    label_quads = [
        ([(-5.8, -3.15, 0.77), (5.8, -3.15, 0.77), (5.8, 2.65, 0.77), (-5.8, 2.65, 0.77)], (0, 0, 1), label_uv),
    ]
    prim_label = b.prim(label_quads, material=0)

    # 4. Camera-facing floating game title strip (24.0 x 6.0, exact 4:1 matching 256x64 NAME)
    nx0, nx1, ny0, ny1 = -NAME_W / 2.0, NAME_W / 2.0, NAME_Y, NAME_Y + NAME_W / 4.0
    prim_name = b.prim(
        [([(nx0, ny0, 0.0), (nx1, ny0, 0.0), (nx1, ny1, 0.0), (nx0, ny1, 0.0)], (0, 0, 1), label_uv)],
        material=3,
    )

    # Smooth 4.0-second vertical floating bob animation (all TRS channels explicitly supplied)
    n_keys = 33
    times = [BOB_SECONDS * i / (n_keys - 1) for i in range(n_keys)]
    trans = [(0.0, CARTRIDGE_Y + BOB_AMP * math.sin(2.0 * math.pi * t / BOB_SECONDS), 0.0) for t in times]
    # Gentle continuous subtle tilt oscillation along X & Y so the 3D bevel catches light smoothly
    rots = []
    for t in times:
        ang_y = math.radians(16.0 * math.sin(2.0 * math.pi * t / BOB_SECONDS))
        ang_x = math.radians(6.0 * math.cos(2.0 * math.pi * t / BOB_SECONDS))
        cy, sy = math.cos(ang_y * 0.5), math.sin(ang_y * 0.5)
        cx, sx = math.cos(ang_x * 0.5), math.sin(ang_x * 0.5)
        # q = q_y * q_x
        rots.append((cy * sx, sy * cx, -sy * sx, cy * cx))

    t_acc = b.add(b"".join(struct.pack("<f", t) for t in times), 5126, "SCALAR", n_keys, None, ([0.0], [BOB_SECONDS]))
    p_acc = b.add(b"".join(struct.pack("<3f", *v) for v in trans), 5126, "VEC3", n_keys)
    r_acc = b.add(b"".join(struct.pack("<4f", *q) for q in rots), 5126, "VEC4", n_keys)
    s_acc = b.add(struct.pack("<3f", 1.0, 1.0, 1.0) * n_keys, 5126, "VEC3", n_keys)

    # Distinct texture dimensions guarantee unambiguous TXOB lookup in TypeScript!
    images = [
        ("LABEL", noise_png(256, 128)),
        ("BODY", solid_png(16, 16, (68, 72, 132))),
        ("LIP", solid_png(8, 8, (96, 102, 166))),
        ("NAME", noise_png(256, 64)),
    ]

    return {
        "asset": {"version": "2.0", "generator": "3DS Y GBA make-cartridge3d.py"},
        "scene": 0,
        "scenes": [{"nodes": [0, 1]}],
        "nodes": [
            {"name": "Cartridge", "mesh": 0, "translation": [0.0, CARTRIDGE_Y, 0.0]},
            {"name": "Name", "mesh": 1},
        ],
        "meshes": [
            {"name": "Cartridge", "primitives": [prim_label, prim_body, prim_lip]},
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
                "name": "Float",
                "samplers": [
                    {"input": t_acc, "output": p_acc, "interpolation": "LINEAR"},
                    {"input": t_acc, "output": r_acc, "interpolation": "LINEAR"},
                    {"input": t_acc, "output": s_acc, "interpolation": "LINEAR"},
                ],
                "channels": [
                    {"sampler": 0, "target": {"node": 0, "path": "translation"}},
                    {"sampler": 1, "target": {"node": 0, "path": "rotation"}},
                    {"sampler": 2, "target": {"node": 0, "path": "scale"}},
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
