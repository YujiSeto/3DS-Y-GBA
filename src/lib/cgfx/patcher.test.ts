import { describe, expect, it } from "vitest";
import {
  CGFX_FORMAT_RGB565,
  CGFX_FORMAT_RGBA4444,
  encodeCgfxRgb565,
  encodeCgfxRgba4444,
  findTxobBySize,
  patchCartridge3dCgfx,
} from "@/lib/cgfx/patcher";

function buildMockCgfxWithTxobs(
  specs: Array<{ w: number; h: number; fmt: number }>
): Uint8Array {
  const headerSize = specs.length * 0x48;
  let totalData = 0;
  for (const s of specs) totalData += s.w * s.h * 2;

  const buf = new Uint8Array(headerSize + totalData);
  const view = new DataView(buf.buffer);
  let dataCursor = headerSize;

  specs.forEach((s, idx) => {
    const off = idx * 0x48;
    buf.set([0x54, 0x58, 0x4f, 0x42], off); // "TXOB"
    view.setUint32(off + 0x14, s.h, true);
    view.setUint32(off + 0x18, s.w, true);
    view.setUint32(off + 0x30, s.fmt, true);
    view.setUint32(off + 0x40, s.w * s.h * 2, true);
    view.setInt32(off + 0x44, dataCursor - (off + 0x44), true);
    dataCursor += s.w * s.h * 2;
  });

  return buf;
}

describe("Nintendo 3DS 3D Cartridge CGFX TXOB Patcher", () => {
  it("locates TXOB textures unambiguously by dimensions and patches all 5 slots", () => {
    const mockCgfx = buildMockCgfxWithTxobs([
      { w: 256, h: 128, fmt: CGFX_FORMAT_RGB565 },
      { w: 256, h: 64, fmt: CGFX_FORMAT_RGBA4444 },
      { w: 128, h: 128, fmt: CGFX_FORMAT_RGB565 },
      { w: 16, h: 16, fmt: CGFX_FORMAT_RGB565 },
      { w: 8, h: 8, fmt: CGFX_FORMAT_RGB565 },
    ]);

    const label = new Uint8ClampedArray(256 * 128 * 4).fill(255);
    const front = new Uint8ClampedArray(128 * 128 * 4).fill(255);
    const name = new Uint8ClampedArray(256 * 64 * 4);
    for (let i = 0; i < 256 * 64; i++) {
      name[i * 4] = 255;
      name[i * 4 + 1] = 255;
      name[i * 4 + 2] = 255;
      name[i * 4 + 3] = 255;
    }

    const patched = patchCartridge3dCgfx(mockCgfx, {
      label256x128: label,
      name256x64: name,
      front128x128: front,
      shellRgb: [30, 140, 95],
      lipRgb: [70, 190, 140],
    });

    const labelLoc = findTxobBySize(patched, 256, 128);
    const nameLoc = findTxobBySize(patched, 256, 64);
    const frontLoc = findTxobBySize(patched, 128, 128);
    const bodyLoc = findTxobBySize(patched, 16, 16);
    const lipLoc = findTxobBySize(patched, 8, 8);

    expect(labelLoc).not.toBeNull();
    expect(nameLoc).not.toBeNull();
    expect(frontLoc).not.toBeNull();
    expect(bodyLoc).not.toBeNull();
    expect(lipLoc).not.toBeNull();

    // Pure white RGB565 = 0xFFFF; pure white RGBA4444 = 0xFFFF
    const view = new DataView(patched.buffer);
    expect(view.getUint16(labelLoc!.dataOffset, true)).toBe(0xffff);
    expect(view.getUint16(nameLoc!.dataOffset, true)).toBe(0xffff);
    expect(view.getUint16(frontLoc!.dataOffset, true)).toBe(0xffff);
    expect(view.getUint16(bodyLoc!.dataOffset, true)).not.toBe(0);
    expect(view.getUint16(lipLoc!.dataOffset, true)).not.toBe(0);
  });

  it("encodes PICA200 RGB565 and RGBA4444 bottom-row-first Morton tiles accurately", () => {
    const rgba = new Uint8ClampedArray(8 * 8 * 4);
    // Bottom-left pixel (x=0, y=7) -> after flipY=true maps to tile (0,0) Morton index 0!
    const bottomLeft = (7 * 8 + 0) * 4;
    rgba[bottomLeft] = 255;
    rgba[bottomLeft + 1] = 0;
    rgba[bottomLeft + 2] = 0;
    rgba[bottomLeft + 3] = 255;

    const rgb565 = encodeCgfxRgb565(rgba, 8, 8, true);
    const rgba4444 = encodeCgfxRgba4444(rgba, 8, 8, true);
    const v565 = new DataView(rgb565.buffer);
    const v4444 = new DataView(rgba4444.buffer);

    expect(v565.getUint16(0, true)).toBe(0xf800); // Pure red RGB565
    expect(v4444.getUint16(0, true)).toBe(0xf00f); // Pure opaque red RGBA4444
  });
});
