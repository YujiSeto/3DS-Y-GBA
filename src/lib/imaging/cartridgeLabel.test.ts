import { describe, expect, it } from "vitest";
import {
  analyzeRgbaArtwork,
  chooseContrastingCartridgeBackdrop,
  extractSignatureVibrantColor,
  relativeLuminance,
  rgbToHsl,
} from "@/lib/imaging/cartridgeLabel";
import type { RgbaImage } from "@/lib/imaging/composer";

function makeSolidImage(
  width: number,
  height: number,
  rgba: [number, number, number, number]
): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = rgba[0];
    data[i * 4 + 1] = rgba[1];
    data[i * 4 + 2] = rgba[2];
    data[i * 4 + 3] = rgba[3];
  }
  return { width, height, data };
}

function makeCenteredLogoImage(
  width: number,
  height: number,
  box: { x: number; y: number; w: number; h: number },
  rgb: [number, number, number]
): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = box.y; y < box.y + box.h; y++) {
    for (let x = box.x; x < box.x + box.w; x++) {
      const idx = (y * width + x) * 4;
      data[idx] = rgb[0];
      data[idx + 1] = rgb[1];
      data[idx + 2] = rgb[2];
      data[idx + 3] = 255;
    }
  }
  return { width, height, data };
}

describe("GBA Cartridge Logo Analysis & Contrasting Foil Backdrop", () => {
  it("detects transparent logos, computes tight opaque bounds, and distinguishes opaque stickers", () => {
    const logo = makeCenteredLogoImage(
      200,
      100,
      { x: 40, y: 20, w: 120, h: 60 },
      [250, 210, 45]
    );
    const metrics = analyzeRgbaArtwork(logo);
    expect(metrics.isTransparentLogo).toBe(true);
    expect(metrics.transparentRatio).toBeCloseTo(0.64, 2);
    expect(metrics.opaqueBounds).toEqual({ x: 40, y: 20, width: 120, height: 60 });
    expect(metrics.avgLuminance).toBeGreaterThan(0.6);

    const opaqueSticker = makeSolidImage(128, 64, [30, 120, 80, 255]);
    const stickerMetrics = analyzeRgbaArtwork(opaqueSticker);
    expect(stickerMetrics.isTransparentLogo).toBe(false);
    expect(stickerMetrics.transparentRatio).toBe(0);
  });

  it("picks a rich colorful dark-jewel backdrop for bright logos and shifts hue when logo & box clash", () => {
    // Bright golden-yellow logo on a golden-yellow box -> should shift to contrasting colorful hue
    const brightYellowLogo = makeCenteredLogoImage(
      128,
      64,
      { x: 20, y: 12, w: 88, h: 40 },
      [255, 224, 52]
    );
    const yellowBox = makeSolidImage(64, 64, [240, 200, 35, 255]);

    const logoMetrics = analyzeRgbaArtwork(brightYellowLogo);
    const backdrop = chooseContrastingCartridgeBackdrop({
      themeId: "auto-cover",
      boxArtwork: yellowBox,
      logoMetrics,
    });

    expect(backdrop.isLightBackdrop).toBe(false);
    expect(backdrop.contrastRatio).toBeGreaterThan(4.0);
    // Must stay colorful (saturated), never dull gray
    const [bgHue, bgSat] = rgbToHsl(backdrop.bgPrimary);
    expect(bgSat).toBeGreaterThan(0.6);
    // Should shift away from yellow (~50 deg)
    expect(Math.abs(bgHue - 50)).toBeGreaterThan(45);
  });

  it("picks a bright luminous colorful foil backdrop for very dark ink logos", () => {
    const darkInkLogo = makeCenteredLogoImage(
      128,
      64,
      { x: 24, y: 14, w: 80, h: 36 },
      [18, 22, 34]
    );
    const emeraldBox = makeSolidImage(64, 64, [18, 175, 112, 255]);

    const logoMetrics = analyzeRgbaArtwork(darkInkLogo);
    const backdrop = chooseContrastingCartridgeBackdrop({
      themeId: "auto-cover",
      boxArtwork: emeraldBox,
      logoMetrics,
    });

    expect(backdrop.isLightBackdrop).toBe(true);
    expect(relativeLuminance(backdrop.bgPrimary)).toBeGreaterThan(0.45);
    expect(backdrop.contrastRatio).toBeGreaterThan(6.0);
  });

  it("extracts signature vibrant color from box art via saturation-weighted hue histogram", () => {
    const emeraldBox = makeSolidImage(64, 64, [24, 188, 118, 255]);
    const sig = extractSignatureVibrantColor(emeraldBox);
    expect(sig).not.toBeNull();
    expect(sig!.hue).toBeGreaterThan(130);
    expect(sig!.hue).toBeLessThan(175);
    expect(sig!.sat).toBeGreaterThan(0.6);
  });
});
