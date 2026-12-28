/**
 * Pure Color-Contrast & Transparent Logo Analysis Engine for Realistic
 * Nintendo Game Boy Advance Cartridge Labels.
 *
 * Automatically detects transparent clear logos (from Libretro `Named_Logos`
 * or user-uploaded transparent PNGs), trims empty alpha margins, extracts the
 * game's signature colorful hue from its box art, and computes a vivid,
 * high-contrast metallic-foil backdrop so the game logo pops with authentic
 * GBA cartridge realism.
 */

import {
  BANNER_THEMES,
  type BannerThemeId,
  type RgbaImage,
} from "@/lib/imaging/composer";

export type RgbColor = [number, number, number];

export interface AlphaBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ArtworkMetrics {
  /** Fraction of pixels with alpha < 32 (0..1) */
  transparentRatio: number;
  /** True when the image is a transparent clear logo rather than an opaque sticker/photo */
  isTransparentLogo: boolean;
  /** Tight bounding box around opaque foreground pixels (alpha >= 24) */
  opaqueBounds: AlphaBounds;
  /** Weighted average relative luminance (0..1) of opaque pixels */
  avgLuminance: number;
  /** Dominant vibrant RGB of opaque foreground pixels */
  dominantRgb: RgbColor;
  /** Dominant hue in degrees (0..360) and saturation (0..1) */
  dominantHue: number;
  dominantSat: number;
}

export interface CartridgeBackdropSpec {
  /** Primary vibrant corner / outer color of the cartridge label foil */
  bgPrimary: RgbColor;
  /** Secondary contrasting deep/bright corner color */
  bgSecondary: RgbColor;
  /** Luminous center radial sunburst highlight behind the logo */
  bgGlow: RgbColor;
  /** Subtle metallic diagonal sheen stripe accent */
  foilStripe: RgbColor;
  /** True when backdrop is bright/light (e.g. for dark ink logos) */
  isLightBackdrop: boolean;
  /** Recommended drop shadow RGBA CSS string behind the logo */
  logoShadowCss: string;
  /** Subtle rim highlight color around the logo */
  logoRimCss: string;
  /** Relative contrast ratio achieved against the logo's average luminance */
  contrastRatio: number;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

export function rgbToHsl(rgb: RgbColor): [number, number, number] {
  const r = rgb[0] / 255;
  const g = rgb[1] / 255;
  const b = rgb[2] / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;

  if (max === min) {
    return [0, 0, l];
  }

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) {
    h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  } else if (max === g) {
    h = ((b - r) / d + 2) * 60;
  } else {
    h = ((r - g) / d + 4) * 60;
  }

  return [h % 360, s, l];
}

export function hslToRgb(h: number, s: number, l: number): RgbColor {
  const hue = ((h % 360) + 360) % 360;
  const sat = clamp01(s);
  const lig = clamp01(l);

  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lig - c / 2;

  let r1 = 0;
  let g1 = 0;
  let b1 = 0;

  if (hue < 60) {
    r1 = c;
    g1 = x;
  } else if (hue < 120) {
    r1 = x;
    g1 = c;
  } else if (hue < 180) {
    g1 = c;
    b1 = x;
  } else if (hue < 240) {
    g1 = x;
    b1 = c;
  } else if (hue < 300) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }

  return [
    clampByte((r1 + m) * 255),
    clampByte((g1 + m) * 255),
    clampByte((b1 + m) * 255),
  ];
}

/** WCAG 2.1 relative luminance (0..1) */
export function relativeLuminance(rgb: RgbColor): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return (
    0.2126 * toLinear(rgb[0]) +
    0.7152 * toLinear(rgb[1]) +
    0.0722 * toLinear(rgb[2])
  );
}

/** WCAG contrast ratio (1..21) between two relative luminances */
export function luminanceContrastRatio(lumA: number, lumB: number): number {
  const hi = Math.max(lumA, lumB);
  const lo = Math.min(lumA, lumB);
  return (hi + 0.05) / (lo + 0.05);
}

function circularHueDistance(h1: number, h2: number): number {
  const diff = Math.abs(((h1 - h2) % 360 + 360) % 360);
  return diff > 180 ? 360 - diff : diff;
}

/**
 * Extracts the signature vivid hue from an image (typically the retail Box Art)
 * via a 24-bin saturation-weighted hue histogram so single dominant colorful regions
 * win cleanly instead of muddy RGB averages.
 */
export function extractSignatureVibrantColor(
  img: RgbaImage | null | undefined
): { rgb: RgbColor; hue: number; sat: number } | null {
  if (!img || img.width === 0 || img.height === 0) return null;

  const BIN_COUNT = 24;
  const binWeight = new Float64Array(BIN_COUNT);
  const binR = new Float64Array(BIN_COUNT);
  const binG = new Float64Array(BIN_COUNT);
  const binB = new Float64Array(BIN_COUNT);

  const step = Math.max(1, Math.floor(Math.sqrt((img.width * img.height) / 2048)));
  let totalWeight = 0;

  for (let y = 0; y < img.height; y += step) {
    for (let x = 0; x < img.width; x += step) {
      const idx = (y * img.width + x) * 4;
      const a = img.data[idx + 3] ?? 255;
      if (a < 160) continue;

      const r = img.data[idx] ?? 0;
      const g = img.data[idx + 1] ?? 0;
      const b = img.data[idx + 2] ?? 0;
      const [h, s, l] = rgbToHsl([r, g, b]);

      // Emphasize vibrant mid-tone colors (skip pure white borders & pitch-black shadows)
      if (s < 0.24 || l < 0.14 || l > 0.88) continue;

      const weight = s * s * (1 - Math.abs(l - 0.5) * 1.15);
      if (weight <= 0) continue;

      const bin = Math.min(BIN_COUNT - 1, Math.floor((h / 360) * BIN_COUNT));
      binWeight[bin] = (binWeight[bin] ?? 0) + weight;
      binR[bin] = (binR[bin] ?? 0) + r * weight;
      binG[bin] = (binG[bin] ?? 0) + g * weight;
      binB[bin] = (binB[bin] ?? 0) + b * weight;
      totalWeight += weight;
    }
  }

  if (totalWeight < 0.05) return null;

  let bestBin = 0;
  for (let i = 1; i < BIN_COUNT; i++) {
    if ((binWeight[i] ?? 0) > (binWeight[bestBin] ?? 0)) {
      bestBin = i;
    }
  }

  const w = binWeight[bestBin] ?? 1;
  const rgb: RgbColor = [
    clampByte((binR[bestBin] ?? 0) / w),
    clampByte((binG[bestBin] ?? 0) / w),
    clampByte((binB[bestBin] ?? 0) / w),
  ];
  const [hue, sat] = rgbToHsl(rgb);
  return { rgb, hue, sat };
}

/**
 * Inspects an RGBA image to determine whether it is a transparent clear logo,
 * compute its tight non-transparent bounding box, and measure its foreground luminance & hue.
 */
export function analyzeRgbaArtwork(img: RgbaImage): ArtworkMetrics {
  const { width, height, data } = img;
  const totalPixels = Math.max(1, width * height);

  let transparentCount = 0;
  let opaqueCount = 0;
  let lumSum = 0;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const a = data[idx + 3] ?? 255;
      if (a < 32) {
        transparentCount++;
      }
      if (a >= 24) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      if (a >= 120) {
        const r = data[idx] ?? 0;
        const g = data[idx + 1] ?? 0;
        const b = data[idx + 2] ?? 0;
        lumSum += relativeLuminance([r, g, b]);
        opaqueCount++;
      }
    }
  }

  const transparentRatio = transparentCount / totalPixels;
  const hasOpaque = maxX >= minX && maxY >= minY;
  const opaqueBounds: AlphaBounds = hasOpaque
    ? {
        x: minX,
        y: minY,
        width: maxX - minX + 1,
        height: maxY - minY + 1,
      }
    : { x: 0, y: 0, width, height };

  const avgLuminance = opaqueCount > 0 ? lumSum / opaqueCount : 0.5;
  const dominant = extractSignatureVibrantColor(img);

  return {
    transparentRatio,
    // Clear logos typically have >= 14% transparent pixels around letters/shapes
    isTransparentLogo: transparentRatio >= 0.14 && hasOpaque,
    opaqueBounds,
    avgLuminance,
    dominantRgb: dominant?.rgb ?? [230, 234, 246],
    dominantHue: dominant?.hue ?? 220,
    dominantSat: dominant?.sat ?? 0.25,
  };
}

/**
 * Selects a vivid, colorful, high-contrast GBA cartridge sticker foil backdrop
 * tailored to both the game's theme/box art and the foreground logo's colors & luminance.
 */
export function chooseContrastingCartridgeBackdrop(options: {
  themeId: BannerThemeId;
  boxArtwork?: RgbaImage | null;
  logoMetrics?: ArtworkMetrics | null;
}): CartridgeBackdropSpec {
  const { themeId, boxArtwork, logoMetrics } = options;

  // 1. Seed base vibrant hue from chosen cartridge color OR official Box Art histogram
  let baseHue = 236; // Classic GBA Indigo fallback
  let baseSat = 0.72;

  if (themeId !== "auto-cover") {
    const theme = BANNER_THEMES[themeId];
    const [h, s] = rgbToHsl(theme.accent);
    baseHue = h;
    baseSat = Math.max(0.58, Math.min(0.88, s));
  } else {
    const boxVibrant = extractSignatureVibrantColor(boxArtwork);
    if (boxVibrant) {
      baseHue = boxVibrant.hue;
      baseSat = Math.max(0.64, Math.min(0.9, boxVibrant.sat + 0.14));
    } else if (logoMetrics && logoMetrics.dominantSat > 0.25) {
      // If no box art exists, pick a split-complementary jewel hue opposite the logo!
      baseHue = (logoMetrics.dominantHue + 165) % 360;
      baseSat = 0.74;
    }
  }

  // 2. Avoid hue clash with the logo itself (especially in auto-cover mode)
  if (logoMetrics && logoMetrics.dominantSat > 0.35) {
    const hueGap = circularHueDistance(baseHue, logoMetrics.dominantHue);
    if (hueGap < 34) {
      // Shift cleanly to an energetic split-complementary contrasting color
      // (e.g., golden-yellow logo -> royal cobalt/emerald foil; crimson logo -> deep sapphire/teal foil)
      baseHue =
        themeId === "auto-cover"
          ? (logoMetrics.dominantHue + 150) % 360
          : (baseHue + 28) % 360;
      baseSat = Math.max(baseSat, 0.72);
    }
  }

  // 3. Choose rich deep jewel-tone vs luminous pastel/bright colorful foil for high contrast
  const logoLum = logoMetrics?.avgLuminance ?? 0.65;
  // Dark logos (< 0.20 luminance, e.g. black/deep-navy ink) look killer on bright colorful metallic foil;
  // Mid-to-bright logos (>= 0.20 luminance, like Pokemon/Zelda/Metroid/Kirby) pop best on deep saturated jewel foil!
  const isLightBackdrop = logoLum < 0.2;

  let bgPrimary: RgbColor;
  let bgSecondary: RgbColor;
  let bgGlow: RgbColor;
  let foilStripe: RgbColor;

  if (isLightBackdrop) {
    // Bright, colorful metallic foil (luminous cyan / gold / emerald / coral)
    bgPrimary = hslToRgb(baseHue, Math.min(0.86, baseSat), 0.74);
    bgSecondary = hslToRgb((baseHue + 22) % 360, Math.min(0.82, baseSat), 0.56);
    bgGlow = hslToRgb((baseHue - 12 + 360) % 360, Math.min(0.92, baseSat), 0.88);
    foilStripe = [255, 255, 255];
  } else {
    // Rich, vibrant saturated jewel-tone colorful foil (NOT muted black/gray!)
    const secondaryHue = (baseHue + 26) % 360;
    const glowHue = (baseHue - 14 + 360) % 360;
    const deepLightness = logoLum < 0.38 ? 0.16 : 0.22;
    bgPrimary = hslToRgb(baseHue, Math.min(0.88, Math.max(0.68, baseSat)), deepLightness + 0.1);
    bgSecondary = hslToRgb(secondaryHue, Math.min(0.84, Math.max(0.64, baseSat)), deepLightness);
    bgGlow = hslToRgb(glowHue, Math.min(0.94, baseSat + 0.08), deepLightness + 0.24);
    foilStripe = hslToRgb(glowHue, 0.9, 0.76);
  }

  const midBgLum =
    (relativeLuminance(bgPrimary) + relativeLuminance(bgSecondary)) / 2;
  const contrastRatio = luminanceContrastRatio(logoLum, midBgLum);

  return {
    bgPrimary,
    bgSecondary,
    bgGlow,
    foilStripe,
    isLightBackdrop,
    logoShadowCss: isLightBackdrop
      ? "rgba(8, 12, 24, 0.32)"
      : "rgba(4, 6, 14, 0.78)",
    logoRimCss: isLightBackdrop
      ? "rgba(255, 255, 255, 0.65)"
      : "rgba(255, 255, 255, 0.24)",
    contrastRatio,
  };
}
