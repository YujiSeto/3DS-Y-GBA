import { describe, expect, it } from "vitest";
import {
  decodePica200Rgb565Tiles,
  decodeSmdh,
  encodePica200Rgb565Tiles,
  encodeSmdh,
  mortonIndexToXY,
  PICA200_TILE_ORDER,
  rgb565ToRgb888,
  rgb888ToRgb565,
  SMDH_APP_FLAGS,
  SMDH_LARGE_ICON_OFFSET,
  SMDH_REGION_FLAGS,
  SMDH_SMALL_ICON_OFFSET,
  SMDH_TOTAL_SIZE,
  xyToMortonIndex,
} from "@/lib/smdh/encoder";

describe("Nintendo 3DS SMDH (`icon.bin`) & PICA200 Morton RGB565 Codec", () => {
  it("verifies PICA200 8x8 tile lookup table matches Morton Z-order bit interleaving", () => {
    expect(PICA200_TILE_ORDER).toHaveLength(64);
    for (let i = 0; i < 64; i++) {
      const { x, y } = mortonIndexToXY(i);
      expect(PICA200_TILE_ORDER[i]).toBe(y * 8 + x);
      expect(xyToMortonIndex(x, y)).toBe(i);
    }
  });

  it("encodes exact 0x36C0 (14,016) bytes with magic SMDH, UTF-16LE titles, and settings", () => {
    const small = new Uint8ClampedArray(24 * 24 * 4).fill(255);
    const large = new Uint8ClampedArray(48 * 48 * 4).fill(255);

    const smdh = encodeSmdh({
      shortTitle: "Solar Drift",
      longTitle: "Solar Drift — GBA NATIVE_FIRM",
      publisher: "3DS Y GBA",
      localizedOverrides: {
        0: { shortTitle: "ソーラードリフト" },
      },
      settings: {
        regionLockout: SMDH_REGION_FLAGS.REGION_FREE,
        flags: SMDH_APP_FLAGS.VISIBLE | SMDH_APP_FLAGS.ALLOW_3D,
      },
      smallIconRgba: small,
      largeIconRgba: large,
    });

    expect(smdh.byteLength).toBe(SMDH_TOTAL_SIZE);
    expect(smdh.byteLength).toBe(14016);

    const decoded = decodeSmdh(smdh);
    expect(decoded.magic).toBe("SMDH");
    expect(decoded.version).toBe(0);
    expect(decoded.titles).toHaveLength(16);
    expect(decoded.titles[0]?.shortTitle).toBe("ソーラードリフト");
    expect(decoded.titles[1]?.shortTitle).toBe("Solar Drift");
    expect(decoded.titles[1]?.longTitle).toBe("Solar Drift — GBA NATIVE_FIRM");
    expect(decoded.titles[1]?.publisher).toBe("3DS Y GBA");
    expect(decoded.settings.regionLockout).toBe(SMDH_REGION_FLAGS.REGION_FREE);
    expect(decoded.settings.flags).toBe(
      SMDH_APP_FLAGS.VISIBLE | SMDH_APP_FLAGS.ALLOW_3D
    );
  });

  it("places Morton-swizzled RGB565 pixels at exact PICA200 byte offsets and round-trips cleanly", () => {
    // Build a 48x48 pattern where specific pixels have exact pure RGB565 primary colors
    const large = new Uint8ClampedArray(48 * 48 * 4);
    for (let i = 0; i < 48 * 48; i++) {
      large[i * 4 + 3] = 255; // opaque black background
    }

    // Pixel (1, 1) -> tile (0, 0), Morton index 3 -> red (0xF800)
    const p11 = (1 * 48 + 1) * 4;
    large[p11] = 255;
    large[p11 + 1] = 0;
    large[p11 + 2] = 0;

    // Pixel (8, 0) -> tile (1, 0), Morton index 0 -> linear tile pixel #64 -> green (0x07E0)
    const p80 = (0 * 48 + 8) * 4;
    large[p80] = 0;
    large[p80 + 1] = 255;
    large[p80 + 2] = 0;

    // Pixel (0, 8) -> tile (0, 1), tile index = 6 (since 48/8 = 6 tiles per row), Morton index 0 -> blue (0x001F)
    const p08 = (8 * 48 + 0) * 4;
    large[p08] = 0;
    large[p08 + 1] = 0;
    large[p08 + 2] = 255;

    const small = new Uint8ClampedArray(24 * 24 * 4);
    for (let i = 0; i < 24 * 24; i++) small[i * 4 + 3] = 255;
    // Pixel (1, 1) on 24x24 -> Morton index 3 -> pure red (0xF800)
    const s11 = (1 * 24 + 1) * 4;
    small[s11] = 255;

    const smdh = encodeSmdh({
      shortTitle: "Test",
      longTitle: "Test Icon",
      publisher: "Test",
      smallIconRgba: small,
      largeIconRgba: large,
      dither: false,
    });

    const view = new DataView(smdh.buffer, smdh.byteOffset, smdh.byteLength);

    // Verify exact little-endian RGB565 values at Morton offsets in 0x36C0 file
    expect(view.getUint16(SMDH_SMALL_ICON_OFFSET + 3 * 2, true)).toBe(0xf800);
    expect(view.getUint16(SMDH_LARGE_ICON_OFFSET + 3 * 2, true)).toBe(0xf800);
    expect(view.getUint16(SMDH_LARGE_ICON_OFFSET + 64 * 2, true)).toBe(0x07e0);
    expect(view.getUint16(SMDH_LARGE_ICON_OFFSET + 6 * 64 * 2, true)).toBe(0x001f);

    // Round-trip decode and check exact pixel coordinates restored
    const decoded = decodeSmdh(smdh);
    expect(Array.from(decoded.largeIconRgba.subarray(p11, p11 + 4))).toEqual([255, 0, 0, 255]);
    expect(Array.from(decoded.largeIconRgba.subarray(p80, p80 + 4))).toEqual([0, 255, 0, 255]);
    expect(Array.from(decoded.largeIconRgba.subarray(p08, p08 + 4))).toEqual([0, 0, 255, 255]);
    expect(Array.from(decoded.smallIconRgba.subarray(s11, s11 + 4))).toEqual([255, 0, 0, 255]);
  });

  it("round-trips arbitrary RGB565 color ramps cleanly", () => {
    const rgba = new Uint8ClampedArray(16 * 16 * 4);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const idx = (y * 16 + x) * 4;
        const [r, g, b] = rgb565ToRgb888(rgb888ToRgb565(x * 16, y * 16, (x + y) * 8));
        rgba[idx] = r;
        rgba[idx + 1] = g;
        rgba[idx + 2] = b;
        rgba[idx + 3] = 255;
      }
    }

    const encoded = encodePica200Rgb565Tiles(rgba, 16, 16, { dither: false });
    const decoded = decodePica200Rgb565Tiles(encoded, 16, 16);
    expect(Array.from(decoded)).toEqual(Array.from(rgba));
  });
});
