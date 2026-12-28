#!/usr/bin/env python3
"""
Builds the animated 3D Game Boy Advance Cartridge CGFX banner template
(`public/wasm/cartridge3d.cgfx`) for Nintendo 3DS HOME Menu.

Strictly follows every real-hardware constraint verified on real Nintendo 3DS
hardware (bheppe/iconmaker-3ds & pycgfx):
- Flat 1-level 2-bone skeleton directly under Scene root (`Cartridge` + `Name`, ZERO nested parent bones)
- Clean box/quad geometry (zero crash-prone animated rounded triangle fans)
- Every material carries a PICA200 texture (untextured materials crash HOME Menu)
- Every mesh bound to its node's bone, zero skinning, matte materials
- Node `Cartridge` smoothly bobs vertically (4.0s, 33 keyframes, calm upright rotation)
  while HOME Menu orbits it cleanly in 3D, with sculpted front GBA face + game logo
  on BOTH sides (+Z and -Z, non-mirrored) so the front cartridge is always visible!
- Node `Name` uses `BillboardMode.YAxial` so the floating game title always faces the player

Swappable TXOB textures (4 slots, unambiguously identified by exact dimensions):
- 256x128 RGB565   -> LABEL (full front GBA cartridge body face + recessed logo sticker + bottom triangle)
- 256x64  RGBA4444 -> NAME  (transparent camera-facing title strip below cartridge)
- 16x16   RGB565   -> BODY  (shaded 3D cartridge plastic side walls & recessed top pill groove)
- 8x8     RGB565   -> LIP   (bright overhanging GBA top shoulder grip lip)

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
NAME_Y = -7.95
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

    # 1. Main wide horizontal GBA Cartridge shell body (14.4 x 7.2 x 1.54, exact 2:1 front face!)
    body_quads = box_quads(-7.2, 7.2, -4.15, 3.05, -0.77, 0.77)
    # Recessed bottom edge connector block
    body_quads.extend(box_quads(-6.2, 6.2, -4.52, -4.15, -0.62, 0.62))
    # Sculpted 3D dark inset pill groove bar on BOTH front & back of the overhanging top lip
    body_quads.extend(box_quads(-4.65, 4.65, 3.58, 4.36, -1.02, 1.02))
    prim_body = b.prim(body_quads, material=1)

    # 2. Iconic overhanging GBA top shoulder grip lip (+0.6 wider each side, thicker front/back)
    lip_quads = box_quads(-7.8, 7.8, 3.02, 4.95, -0.97, 0.97)
    # Subtle molded side grip rails
    lip_quads.extend(box_quads(-7.48, -7.18, -2.95, 3.02, -0.64, 0.64))
    lip_quads.extend(box_quads(7.18, 7.48, -2.95, 3.02, -0.64, 0.64))
    prim_lip = b.prim(lip_quads, material=2)

    # 3. Full sculpted GBA cartridge front body faceplate (overhang shadow + side channels +
    #    recessed dark sticker bezel + glossy game logo sticker + bottom downward triangle)
    #    Placed on BOTH +Z and -Z with non-mirrored left-to-right UVs so the front cartridge
    #    and logo stay cleanly visible throughout the HOME Menu's entire 3D rotation!
    label_uv = [(0.0, 1.0), (1.0, 1.0), (1.0, 0.0), (0.0, 0.0)]
    label_quads = [
        # Front (+Z) full 2:1 body faceplate
        ([(-7.15, -4.12, 0.805), (7.15, -4.12, 0.805), (7.15, 3.03, 0.805), (-7.15, 3.03, 0.805)], (0, 0, 1), label_uv),
        # Rear (-Z) matching non-mirrored 2:1 body faceplate so there is never a blank backside
        ([(7.15, -4.12, -0.805), (-7.15, -4.12, -0.805), (-7.15, 3.03, -0.805), (7.15, 3.03, -0.805)], (0, 0, -1), label_uv),
    ]
    prim_label = b.prim(label_quads, material=0)

    # 4. Camera-facing floating game title strip (24.0 x 6.0, exact 4:1 matching 256x64 NAME)
    nx0, nx1, ny0, ny1 = -NAME_W / 2.0, NAME_W / 2.0, NAME_Y, NAME_Y + NAME_W / 4.0
    prim_name = b.prim(
        [([(nx0, ny0, 0.0), (nx1, ny0, 0.0), (nx1, ny1, 0.0), (nx0, ny1, 0.0)], (0, 0, 1), label_uv)],
        material=3,
    )

    # Smooth 4.0-second vertical bob (33 keyframes; calm upright rotation & unit scale
    # matching bheppe/iconmaker-3ds real-hardware-verified animation channels!)
    n_keys = 33
    times = [BOB_SECONDS * i / (n_keys - 1) for i in range(n_keys)]
    trans = [(0.0, CARTRIDGE_Y + BOB_AMP * math.sin(2.0 * math.pi * t / BOB_SECONDS), 0.0) for t in times]

    t_acc = b.add(b"".join(struct.pack("<f", t) for t in times), 5126, "SCALAR", n_keys, None, ([0.0], [BOB_SECONDS]))
    p_acc = b.add(b"".join(struct.pack("<3f", *v) for v in trans), 5126, "VEC3", n_keys)
    r_acc = b.add(struct.pack("<4f", 0.0, 0.0, 0.0, 1.0) * n_keys, 5126, "VEC4", n_keys)
    s_acc = b.add(struct.pack("<3f", 1.0, 1.0, 1.0) * n_keys, 5126, "VEC3", n_keys)

    # Distinct texture dimensions guarantee unambiguous TXOB lookup in TypeScript!
    images = [
        ("LABEL", noise_png(256, 128)),
        ("BODY", solid_png(16, 16, (54, 58, 112))),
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
