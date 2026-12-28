#!/usr/bin/env python3
"""
Builds the animated 3D Game Boy Advance Cartridge CGFX banner template
(`public/wasm/cartridge3d.cgfx`) for Nintendo 3DS HOME Menu.

Follows the EXACT real-3DS-hardware-verified topology of bheppe/iconmaker-3ds
(`square_tile`, 6 quads / 24 vertices on Tile + 1 quad / 4 vertices on Name,
3 materials, 3 textures, flat 2-bone skeleton, 33-keyframe 4.0s vertical bob):
- The wide 15.0 x 9.4 front & rear faces carry an RGBA4444 alpha-masked
  sculpted GBA cartridge silhouette (overhanging top shoulder lip, rounded corners,
  step-in shoulder notches, recessed logo sticker, and bottom insertion triangle).
- The 4 side rim quads give solid 3D plastic cartridge thickness in BODY color.
- Node `Name` uses `BillboardMode.YAxial` so the floating game title always faces the player.

Swappable TXOB textures (3 slots, unambiguously identified by exact dimensions):
- 256x128 RGBA4444 -> LABEL (alpha-masked full GBA cartridge silhouette + metallic logo sticker)
- 256x64  RGBA4444 -> NAME  (transparent camera-facing title strip below cartridge)
- 8x8     RGB565   -> BODY  (3D cartridge plastic side rim color)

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


# Hardware-verified 3DS HOME Menu viewport fits roughly y -8..9 around x = 0
CART_W = 15.0
CART_H = 9.4
CART_D = 0.96
TILE_Y = 2.85
NAME_W = 25.0
NAME_Y = -7.9
BOB = 0.4
SECONDS = 4.0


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


class Builder:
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
            uv = quad[2] if len(quad) > 2 else [(0.0, 0.0)] * 4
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


def gba_cartridge_box(b: Builder):
    """Exact 6-quad (24-vertex) hardware-proven box topology matching iconmaker-3ds:
    - Front & rear faces (2 quads, material 0 `Label`, alpha-masked GBA cartridge silhouette)
    - 4 side rim quads (material 1 `Body`), inset to the straight body edges so no corner
      sticks out past the alpha-masked shoulder overhang or rounded corners!
    """
    hx, hy, hz = CART_W / 2.0, CART_H / 2.0, CART_D / 2.0
    uv = [(0.0, 1.0), (1.0, 1.0), (1.0, 0.0), (0.0, 0.0)]
    front = ([(-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz)], (0, 0, 1), uv)
    rear = ([(hx, -hy, -hz), (-hx, -hy, -hz), (-hx, hy, -hz), (hx, hy, -hz)], (0, 0, -1), uv)

    # Side walls tucked slightly inside the lower GBA body silhouette (x: +/-6.75, y: -4.45..+4.45)
    sx = hx * 0.895
    sy_bot = -hy * 0.92
    sy_top = hy * 0.90
    top_x = hx * 0.86
    sides = [
        # Right (+X)
        ([(sx, sy_bot, hz), (sx, sy_bot, -hz), (sx, sy_top, -hz), (sx, sy_top, hz)], (1, 0, 0)),
        # Left (-X)
        ([(-sx, sy_bot, -hz), (-sx, sy_bot, hz), (-sx, sy_top, hz), (-sx, sy_top, -hz)], (-1, 0, 0)),
        # Top (+Y)
        ([(-top_x, hy * 0.96, hz), (top_x, hy * 0.96, hz), (top_x, hy * 0.96, -hz), (-top_x, hy * 0.96, -hz)], (0, 1, 0)),
        # Bottom (-Y)
        ([(-top_x, -hy * 0.96, -hz), (top_x, -hy * 0.96, -hz), (top_x, -hy * 0.96, hz), (-top_x, -hy * 0.96, hz)], (0, -1, 0)),
    ]
    return b.prim([front, rear], 0), b.prim(sides, 1)


def build_cartridge_gltf() -> dict:
    b = Builder()
    faces, body = gba_cartridge_box(b)

    nx0, nx1, ny0, ny1 = -NAME_W / 2.0, NAME_W / 2.0, NAME_Y, NAME_Y + NAME_W / 4.0
    name = b.prim(
        [([(nx0, ny0, 0.0), (nx1, ny0, 0.0), (nx1, ny1, 0.0), (nx0, ny1, 0.0)], (0, 0, 1), [(0.0, 1.0), (1.0, 1.0), (1.0, 0.0), (0.0, 0.0)])],
        2,
    )

    # Smooth 4.0-second vertical bob (33 keyframes; exact channel layout proven on real 3DS hardware)
    n = 33
    times = [SECONDS * i / (n - 1) for i in range(n)]
    trans = [(0.0, TILE_Y + BOB * math.sin(2.0 * math.pi * t / SECONDS), 0.0) for t in times]
    t_acc = b.add(b"".join(struct.pack("<f", t) for t in times), 5126, "SCALAR", n, None, ([0.0], [SECONDS]))
    p_acc = b.add(b"".join(struct.pack("<3f", *v) for v in trans), 5126, "VEC3", n)
    r_acc = b.add(struct.pack("<4f", 0.0, 0.0, 0.0, 1.0) * n, 5126, "VEC4", n)
    s_acc = b.add(struct.pack("<3f", 1.0, 1.0, 1.0) * n, 5126, "VEC3", n)

    images = [
        ("LABEL", noise_png(256, 128)),
        ("BODY", solid_png(8, 8, (54, 58, 112))),
        ("NAME", noise_png(256, 64)),
    ]

    return {
        "asset": {"version": "2.0", "generator": "3DS Y GBA make-cartridge3d.py"},
        "scene": 0,
        "scenes": [{"nodes": [0, 1]}],
        "nodes": [
            {"name": "Tile", "mesh": 0, "translation": [0.0, TILE_Y, 0.0]},
            {"name": "Name", "mesh": 1},
        ],
        "meshes": [
            {"name": "Tile", "primitives": [faces, body]},
            {"name": "Name", "primitives": [name]},
        ],
        "materials": [
            {
                "name": "Label",
                "alphaMode": "MASK",
                "alphaCutoff": 0.5,
                "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicFactor": 0},
            },
            {
                "name": "Body",
                "pbrMetallicRoughness": {"baseColorTexture": {"index": 1}, "metallicFactor": 0},
            },
            {
                "name": "NameText",
                "alphaMode": "MASK",
                "alphaCutoff": 0.5,
                "doubleSided": True,
                "pbrMetallicRoughness": {"baseColorTexture": {"index": 2}, "metallicFactor": 0},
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
                "name": "Bob",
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
        # LABEL (256x128) and NAME (256x64) use RGBA4 for alpha-masked silhouette/pill;
        # BODY (8x8) is opaque RGB565
        fmt = TextureFormat.RGBA4 if im.size in ((256, 128), (256, 64)) else TextureFormat.RGB565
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
