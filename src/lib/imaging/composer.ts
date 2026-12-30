/**
 * Pure RGBA8888 Image Composer for Nintendo 3DS Icons (48x48, 24x24)
 * and HOME Menu Banners (256x128).
 *
 * Features:
 * - True area-averaged supersampled downscaling for razor-sharp 48x48 icons
 * - Automatic dominant palette extraction from game box art ("auto-cover")
 * - Distinct visual modes for Retail Box Art ("box-art") vs GBA Cartridge ("cartridge")
 *   vs 3DS Virtual Console ("vc-glass") vs Full Bleed ("full-bleed")
 * - Completely DOM-free so it executes identically in Web Workers and Node tests
 */

import type { ForwarderCore } from "@/lib/forwarder/config";

export type IconFramePreset = "box-art" | "cartridge" | "vc-glass" | "full-bleed";
export type ScalingFilter = "smooth" | "pixel-crisp";
export type BannerThemeId =
  | "auto-cover"
  | "indigo-sp"
  | "emerald-leaf"
  | "famicom-crimson"
  | "cobalt-3ds"
  | "glacier-ice"
  | "obsidian-pro";

export interface RgbaImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface BannerThemePalette {
  id: BannerThemeId;
  name: string;
  shortName: string;
  translucentShell?: boolean;
  bgStart: [number, number, number];
  bgEnd: [number, number, number];
  accent: [number, number, number];
  accentSoft: [number, number, number];
  cartridgeShell: [number, number, number];
  textPrimary: [number, number, number];
  textMuted: [number, number, number];
}

export const BANNER_THEMES: Readonly<Record<BannerThemeId, BannerThemePalette>> = {
  "auto-cover": {
    id: "auto-cover",
    name: "Auto Cover Match",
    shortName: "Auto",
    translucentShell: false,
    bgStart: [26, 30, 62],
    bgEnd: [11, 13, 24],
    accent: [110, 106, 222],
    accentSoft: [56, 189, 248],
    cartridgeShell: [70, 74, 122],
    textPrimary: [246, 248, 255],
    textMuted: [176, 188, 218],
  },
  "indigo-sp": {
    id: "indigo-sp",
    name: "GBA Indigo SP",
    shortName: "Indigo",
    translucentShell: false,
    bgStart: [30, 30, 74],
    bgEnd: [12, 13, 28],
    accent: [114, 108, 232],
    accentSoft: [125, 211, 252],
    cartridgeShell: [74, 72, 138],
    textPrimary: [244, 246, 255],
    textMuted: [172, 180, 216],
  },
  "emerald-leaf": {
    id: "emerald-leaf",
    name: "Emerald Crystal",
    shortName: "Emerald",
    translucentShell: true,
    bgStart: [12, 56, 44],
    bgEnd: [9, 20, 20],
    accent: [34, 211, 152],
    accentSoft: [134, 239, 172],
    cartridgeShell: [30, 126, 92],
    textPrimary: [242, 255, 250],
    textMuted: [164, 218, 198],
  },
  "famicom-crimson": {
    id: "famicom-crimson",
    name: "Ruby Crimson",
    shortName: "Ruby",
    translucentShell: true,
    bgStart: [68, 18, 30],
    bgEnd: [18, 10, 15],
    accent: [244, 63, 94],
    accentSoft: [253, 186, 116],
    cartridgeShell: [152, 34, 54],
    textPrimary: [255, 247, 245],
    textMuted: [232, 182, 188],
  },
  "cobalt-3ds": {
    id: "cobalt-3ds",
    name: "Sapphire Cobalt",
    shortName: "Sapphire",
    translucentShell: true,
    bgStart: [16, 42, 86],
    bgEnd: [10, 16, 32],
    accent: [59, 130, 246],
    accentSoft: [56, 189, 248],
    cartridgeShell: [38, 86, 162],
    textPrimary: [244, 249, 255],
    textMuted: [168, 196, 232],
  },
  "glacier-ice": {
    id: "glacier-ice",
    name: "Glacier Ice",
    shortName: "Glacier",
    translucentShell: true,
    bgStart: [34, 48, 72],
    bgEnd: [14, 18, 28],
    accent: [125, 211, 252],
    accentSoft: [203, 213, 225],
    cartridgeShell: [136, 156, 184],
    textPrimary: [248, 250, 252],
    textMuted: [182, 196, 216],
  },
  "obsidian-pro": {
    id: "obsidian-pro",
    name: "Obsidian Matte",
    shortName: "Obsidian",
    translucentShell: false,
    bgStart: [28, 32, 42],
    bgEnd: [10, 12, 18],
    accent: [34, 211, 238],
    accentSoft: [148, 163, 184],
    cartridgeShell: [52, 58, 72],
    textPrimary: [248, 250, 252],
    textMuted: [158, 170, 188],
  },
};

export interface IconComposeOptions {
  title: string;
  gameCode: string;
  preset: IconFramePreset;
  themeId: BannerThemeId;
  scaling: ScalingFilter;
  backgroundHex: string;
  customArtwork?: RgbaImage | null;
  /** Optional 3:2 widescreen artwork (e.g. Title Screen) used specifically on GBA Cartridge labels */
  cartridgeArtwork?: RgbaImage | null;
}

export interface BannerComposeOptions {
  title: string;
  subtitle: string;
  gameCode: string;
  publisher: string;
  core: ForwarderCore;
  preset: IconFramePreset;
  themeId: BannerThemeId;
  showEngineBadge: boolean;
  scaling: ScalingFilter;
  customArtwork?: RgbaImage | null;
  /** Optional 3:2 widescreen artwork (e.g. Title Screen) used specifically on GBA Cartridge labels */
  cartridgeArtwork?: RgbaImage | null;
  /** When true, skips built-in pixel text so OffscreenCanvas vector typography can render over it */
  skipText?: boolean;
}

/** Compact 5x7 ASCII bitmap font (pure fallback when OffscreenCanvas is unavailable) */
const FONT_5X7: Readonly<Record<string, readonly string[]>> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11100", "10010", "10001", "10001", "10001", "10010", "11100"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01110"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["01110", "10000", "11110", "10001", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "_": ["00000", "00000", "00000", "00000", "00000", "00000", "11111"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ":": ["00000", "00100", "00100", "00000", "00100", "00100", "00000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function parseHexRgb(hex: string): [number, number, number] {
  const cleaned = hex.replace(/^#/, "").trim();
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return [
      parseInt(cleaned.slice(0, 2), 16),
      parseInt(cleaned.slice(2, 4), 16),
      parseInt(cleaned.slice(4, 6), 16),
    ];
  }
  return [16, 19, 28];
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  return [
    clampByte(a[0] * (1 - t) + b[0] * t),
    clampByte(a[1] * (1 - t) + b[1] * t),
    clampByte(a[2] * (1 - t) + b[2] * t),
  ];
}

/**
 * Extracts a harmonious dark backdrop + vibrant accent + cartridge shell palette
 * directly from a game cover image using saturation-weighted sampling.
 */
export function resolveEffectivePalette(
  themeId: BannerThemeId,
  artwork?: RgbaImage | null
): BannerThemePalette {
  const base = BANNER_THEMES[themeId];
  if (themeId !== "auto-cover" || !artwork) {
    return base;
  }

  let avgR = 0;
  let avgG = 0;
  let avgB = 0;
  let avgCount = 0;

  let vibR = 0;
  let vibG = 0;
  let vibB = 0;
  let vibWeight = 0;

  const step = Math.max(1, Math.floor(Math.sqrt((artwork.width * artwork.height) / 1024)));

  for (let y = 0; y < artwork.height; y += step) {
    for (let x = 0; x < artwork.width; x += step) {
      const idx = (y * artwork.width + x) * 4;
      const a = artwork.data[idx + 3] ?? 255;
      if (a < 128) continue;

      const r = artwork.data[idx] ?? 0;
      const g = artwork.data[idx + 1] ?? 0;
      const b = artwork.data[idx + 2] ?? 0;

      avgR += r;
      avgG += g;
      avgB += b;
      avgCount++;

      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

      // Favor saturated, mid-bright pixels as the signature accent color
      if (sat > 0.25 && lum > 0.18 && lum < 0.88) {
        const w = sat * sat * (1 - Math.abs(lum - 0.55));
        vibR += r * w;
        vibG += g * w;
        vibB += b * w;
        vibWeight += w;
      }
    }
  }

  if (avgCount === 0) return base;

  const mean: [number, number, number] = [
    avgR / avgCount,
    avgG / avgCount,
    avgB / avgCount,
  ];
  const vibrant: [number, number, number] =
    vibWeight > 0.01
      ? [clampByte(vibR / vibWeight), clampByte(vibG / vibWeight), clampByte(vibB / vibWeight)]
      : mixRgb(mean, [110, 120, 235], 0.45);

  const bgStart = mixRgb(vibrant, [14, 17, 28], 0.72);
  const bgEnd = mixRgb(mean, [9, 11, 18], 0.88);
  const accentSoft = mixRgb(vibrant, [245, 250, 255], 0.42);
  const cartridgeShell = mixRgb(vibrant, [26, 30, 44], 0.34);

  return {
    ...base,
    bgStart,
    bgEnd,
    accent: vibrant,
    accentSoft,
    cartridgeShell,
  };
}

function blendPixel(
  dst: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  a = 255
): void {
  if (x < 0 || y < 0 || x >= width || y >= height || a <= 0) return;
  const idx = (y * width + x) * 4;
  if (a >= 255) {
    dst[idx] = clampByte(r);
    dst[idx + 1] = clampByte(g);
    dst[idx + 2] = clampByte(b);
    dst[idx + 3] = 255;
    return;
  }
  const alpha = a / 255;
  const inv = 1 - alpha;
  dst[idx] = clampByte(r * alpha + (dst[idx] ?? 0) * inv);
  dst[idx + 1] = clampByte(g * alpha + (dst[idx + 1] ?? 0) * inv);
  dst[idx + 2] = clampByte(b * alpha + (dst[idx + 2] ?? 0) * inv);
  dst[idx + 3] = clampByte(Math.min(255, (dst[idx + 3] ?? 255) + a * inv));
}

function fillRect(
  img: RgbaImage,
  x: number,
  y: number,
  w: number,
  h: number,
  color: [number, number, number, number?]
): void {
  const [r, g, b, a = 255] = color;
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(img.width, Math.floor(x + w));
  const y1 = Math.min(img.height, Math.floor(y + h));
  for (let py = y0; py < y1; py++) {
    for (let px = x0; px < x1; px++) {
      blendPixel(img.data, img.width, img.height, px, py, r, g, b, a);
    }
  }
}

function fillRoundedRect(
  img: RgbaImage,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  color: [number, number, number, number?]
): void {
  const [r, g, b, a = 255] = color;
  const rad = Math.min(radius, Math.floor(w / 2), Math.floor(h / 2));
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.floor(x + w);
  const y1 = Math.floor(y + h);

  for (let py = y0; py < y1; py++) {
    for (let px = x0; px < x1; px++) {
      let inside = true;
      if (px < x0 + rad && py < y0 + rad) {
        const dx = px - (x0 + rad);
        const dy = py - (y0 + rad);
        inside = dx * dx + dy * dy <= rad * rad;
      } else if (px >= x1 - rad && py < y0 + rad) {
        const dx = px - (x1 - rad - 1);
        const dy = py - (y0 + rad);
        inside = dx * dx + dy * dy <= rad * rad;
      } else if (px < x0 + rad && py >= y1 - rad) {
        const dx = px - (x0 + rad);
        const dy = py - (y1 - rad - 1);
        inside = dx * dx + dy * dy <= rad * rad;
      } else if (px >= x1 - rad && py >= y1 - rad) {
        const dx = px - (x1 - rad - 1);
        const dy = py - (y1 - rad - 1);
        inside = dx * dx + dy * dy <= rad * rad;
      }
      if (inside) {
        blendPixel(img.data, img.width, img.height, px, py, r, g, b, a);
      }
    }
  }
}

function strokeRect(
  img: RgbaImage,
  x: number,
  y: number,
  w: number,
  h: number,
  color: [number, number, number, number?]
): void {
  fillRect(img, x, y, w, 1, color);
  fillRect(img, x, y + h - 1, w, 1, color);
  fillRect(img, x, y, 1, h, color);
  fillRect(img, x + w - 1, y, 1, h, color);
}

function drawPixelText(
  img: RgbaImage,
  text: string,
  startX: number,
  startY: number,
  scale: number,
  color: [number, number, number, number?],
  maxWidth?: number
): void {
  const [r, g, b, a = 255] = color;
  const upper = text.toUpperCase();
  const charAdvance = 6 * scale;
  let cursorX = startX;

  for (let idx = 0; idx < upper.length; idx++) {
    if (maxWidth !== undefined && cursorX + 5 * scale > startX + maxWidth) {
      break;
    }
    const ch = upper[idx] ?? " ";
    const glyph = FONT_5X7[ch] ?? FONT_5X7[" "];
    if (glyph) {
      for (let row = 0; row < glyph.length; row++) {
        const line = glyph[row] ?? "";
        for (let col = 0; col < line.length; col++) {
          if (line[col] === "1") {
            fillRect(
              img,
              cursorX + col * scale,
              startY + row * scale,
              scale,
              scale,
              [r, g, b, a]
            );
          }
        }
      }
    }
    cursorX += charAdvance;
  }
}

/**
 * Resizes an RGBA image (center-crop cover) using true area-averaged supersampling
 * when downscaling in "smooth" mode, producing dramatically crisper 48x48 icons.
 */
export function resizeRgbaCover(
  src: RgbaImage,
  dstW: number,
  dstH: number,
  filter: ScalingFilter
): RgbaImage {
  const dstData = new Uint8ClampedArray(dstW * dstH * 4);
  const srcAspect = src.width / src.height;
  const dstAspect = dstW / dstH;

  let cropW = src.width;
  let cropH = src.height;
  let cropX = 0;
  let cropY = 0;

  if (srcAspect > dstAspect) {
    cropW = src.height * dstAspect;
    cropX = (src.width - cropW) / 2;
  } else {
    cropH = src.width / dstAspect;
    cropY = (src.height - cropH) / 2;
  }

  const scaleX = cropW / dstW;
  const scaleY = cropH / dstH;
  const useAreaAverage = filter === "smooth" && (scaleX > 1.35 || scaleY > 1.35);

  for (let y = 0; y < dstH; y++) {
    for (let x = 0; x < dstW; x++) {
      const dstIdx = (y * dstW + x) * 4;

      if (filter === "pixel-crisp") {
        const sx = cropX + ((x + 0.5) / dstW) * cropW - 0.5;
        const sy = cropY + ((y + 0.5) / dstH) * cropH - 0.5;
        const ix = Math.max(0, Math.min(src.width - 1, Math.round(sx)));
        const iy = Math.max(0, Math.min(src.height - 1, Math.round(sy)));
        const sIdx = (iy * src.width + ix) * 4;
        dstData[dstIdx] = src.data[sIdx] ?? 0;
        dstData[dstIdx + 1] = src.data[sIdx + 1] ?? 0;
        dstData[dstIdx + 2] = src.data[sIdx + 2] ?? 0;
        dstData[dstIdx + 3] = src.data[sIdx + 3] ?? 255;
      } else if (useAreaAverage) {
        // Exact box-area averaging over the mapped pixel footprint
        const sx0 = Math.max(0, Math.floor(cropX + x * scaleX));
        const sx1 = Math.min(src.width, Math.ceil(cropX + (x + 1) * scaleX));
        const sy0 = Math.max(0, Math.floor(cropY + y * scaleY));
        const sy1 = Math.min(src.height, Math.ceil(cropY + (y + 1) * scaleY));

        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let aSum = 0;
        let count = 0;

        for (let py = sy0; py < sy1; py++) {
          for (let px = sx0; px < sx1; px++) {
            const sIdx = (py * src.width + px) * 4;
            rSum += src.data[sIdx] ?? 0;
            gSum += src.data[sIdx + 1] ?? 0;
            bSum += src.data[sIdx + 2] ?? 0;
            aSum += src.data[sIdx + 3] ?? 255;
            count++;
          }
        }

        if (count > 0) {
          dstData[dstIdx] = clampByte(rSum / count);
          dstData[dstIdx + 1] = clampByte(gSum / count);
          dstData[dstIdx + 2] = clampByte(bSum / count);
          dstData[dstIdx + 3] = clampByte(aSum / count);
        }
      } else {
        const sx = cropX + ((x + 0.5) / dstW) * cropW - 0.5;
        const sy = cropY + ((y + 0.5) / dstH) * cropH - 0.5;
        const x0 = Math.max(0, Math.min(src.width - 1, Math.floor(sx)));
        const y0 = Math.max(0, Math.min(src.height - 1, Math.floor(sy)));
        const x1 = Math.min(src.width - 1, x0 + 1);
        const y1 = Math.min(src.height - 1, y0 + 1);
        const fx = Math.max(0, Math.min(1, sx - x0));
        const fy = Math.max(0, Math.min(1, sy - y0));

        const i00 = (y0 * src.width + x0) * 4;
        const i10 = (y0 * src.width + x1) * 4;
        const i01 = (y1 * src.width + x0) * 4;
        const i11 = (y1 * src.width + x1) * 4;

        for (let c = 0; c < 4; c++) {
          const top =
            (src.data[i00 + c] ?? 0) * (1 - fx) + (src.data[i10 + c] ?? 0) * fx;
          const bottom =
            (src.data[i01 + c] ?? 0) * (1 - fx) + (src.data[i11 + c] ?? 0) * fx;
          dstData[dstIdx + c] = clampByte(top * (1 - fy) + bottom * fy);
        }
      }
    }
  }

  return { width: dstW, height: dstH, data: dstData };
}

function blitRgba(
  dst: RgbaImage,
  src: RgbaImage,
  dx: number,
  dy: number,
  opacity = 1
): void {
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < src.width; x++) {
      const sIdx = (y * src.width + x) * 4;
      const a = Math.round((src.data[sIdx + 3] ?? 255) * opacity);
      blendPixel(
        dst.data,
        dst.width,
        dst.height,
        dx + x,
        dy + y,
        src.data[sIdx] ?? 0,
        src.data[sIdx + 1] ?? 0,
        src.data[sIdx + 2] ?? 0,
        a
      );
    }
  }
}

/**
 * Generates deterministic geometric cover art when no custom or fetched artwork is present.
 */
function generateProceduralCoverArt(
  width: number,
  height: number,
  title: string,
  gameCode: string,
  palette: BannerThemePalette
): RgbaImage {
  const img: RgbaImage = {
    width,
    height,
    data: new Uint8ClampedArray(width * height * 4),
  };

  for (let y = 0; y < height; y++) {
    const ty = y / Math.max(1, height - 1);
    for (let x = 0; x < width; x++) {
      const tx = x / Math.max(1, width - 1);
      const diag = (tx * 0.6 + ty * 0.8) % 1;
      const r =
        palette.bgStart[0] * (1 - ty) +
        palette.accent[0] * (0.48 * diag) +
        palette.bgEnd[0] * ty * 0.52;
      const g =
        palette.bgStart[1] * (1 - ty) +
        palette.accent[1] * (0.48 * diag) +
        palette.bgEnd[1] * ty * 0.52;
      const b =
        palette.bgStart[2] * (1 - ty) +
        palette.accent[2] * (0.48 * diag) +
        palette.bgEnd[2] * ty * 0.52;
      blendPixel(img.data, width, height, x, y, r, g, b, 255);
    }
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if ((x + y) % 8 === 0) {
        blendPixel(
          img.data,
          width,
          height,
          x,
          y,
          palette.accentSoft[0],
          palette.accentSoft[1],
          palette.accentSoft[2],
          36
        );
      }
    }
  }

  const monogram = (
    title.replace(/[^A-Za-z0-9]/g, "").slice(0, 2) ||
    gameCode.slice(0, 2) ||
    "GB"
  ).toUpperCase();
  const scale = width >= 48 ? 2 : 1;
  const textW = monogram.length * 6 * scale - scale;
  const textH = 7 * scale;
  drawPixelText(
    img,
    monogram,
    Math.floor((width - textW) / 2),
    Math.floor((height - textH) / 2),
    scale,
    [palette.textPrimary[0], palette.textPrimary[1], palette.textPrimary[2], 240]
  );

  return img;
}

/**
 * Draws an authentic WIDE Game Boy Advance Cartridge (real ~1.62:1 hardware aspect ratio)
 * with overhanging curved top shoulder lip, embossed GBA grip groove, side grip notches,
 * wide recessed horizontal sticker label, `AGB-XXXX` cartridge serial stripe,
 * translucent inner PCB & gold pins (on crystal shells), and bottom insertion triangle.
 */
function drawDetailedGbaCartridge(
  dst: RgbaImage,
  x: number,
  y: number,
  w: number,
  h: number,
  palette: BannerThemePalette,
  labelArt: RgbaImage,
  gameCode: string
): void {
  const shell = palette.cartridgeShell;
  const shellDark = mixRgb(shell, [6, 8, 14], 0.54);
  const shellMid = shell;
  const shellLight = mixRgb(shell, [255, 255, 255], 0.36);
  const isCrystal = Boolean(palette.translucentShell);
  const isLarge = w >= 72;

  // Multi-layer soft ambient drop shadow
  fillRoundedRect(dst, x + 2, y + 4, w, h, isLarge ? 5 : 3, [0, 0, 0, 120]);

  // 1. Iconic overhanging wide GBA top lip / curved grip shoulder (+2px wider on each side!)
  const lipH = isLarge ? 12 : 6;
  fillRoundedRect(dst, x - 3, y, w + 6, lipH + 2, isLarge ? 4 : 2, [
    shellDark[0],
    shellDark[1],
    shellDark[2],
    255,
  ]);
  fillRoundedRect(dst, x - 2, y + 1, w + 4, lipH, isLarge ? 3 : 2, [
    shellLight[0],
    shellLight[1],
    shellLight[2],
    255,
  ]);

  // 2. Main horizontal cartridge shell body (narrower below top lip, matching real GBA plastic)
  fillRoundedRect(dst, x, y + lipH - 2, w, h - lipH + 2, isLarge ? 4 : 2, [
    shellDark[0],
    shellDark[1],
    shellDark[2],
    255,
  ]);
  fillRoundedRect(dst, x + 1, y + lipH - 1, w - 2, h - lipH, isLarge ? 3 : 2, [
    shellMid[0],
    shellMid[1],
    shellMid[2],
    255,
  ]);

  // Side recessed grip notches (classic GBA cartridge left & right edge indents)
  if (isLarge) {
    fillRect(dst, x, y + lipH + 4, 2, h - lipH - 12, [
      shellDark[0],
      shellDark[1],
      shellDark[2],
      180,
    ]);
    fillRect(dst, x + w - 2, y + lipH + 4, 2, h - lipH - 12, [
      shellDark[0],
      shellDark[1],
      shellDark[2],
      180,
    ]);
  }

  // Translucent crystal shell details: inner dark green PCB + gold edge connector contacts + gloss band
  if (isCrystal) {
    const pcbH = isLarge ? 11 : 5;
    fillRect(dst, x + 4, y + h - pcbH - 2, w - 8, pcbH, [18, 46, 36, 115]);
    const pinStep = isLarge ? 4 : 3;
    for (let px = x + 6; px < x + w - 7; px += pinStep) {
      fillRect(dst, px, y + h - (isLarge ? 7 : 4), isLarge ? 2 : 1, isLarge ? 4 : 2, [
        230,
        190,
        88,
        145,
      ]);
    }
    fillRect(dst, x - 1, y + 2, w + 2, 2, [255, 255, 255, 78]);
  } else {
    fillRect(dst, x - 1, y + 2, w + 2, 1, [255, 255, 255, 48]);
  }

  // 3. Top embossed oval groove ("GAME BOY ADVANCE" plastic indentation on the top lip)
  const ovalW = Math.round(w * 0.68);
  const ovalX = x + Math.round((w - ovalW) / 2);
  const ovalH = isLarge ? 6 : 3;
  fillRoundedRect(dst, ovalX, y + (isLarge ? 3 : 2), ovalW, ovalH, isLarge ? 3 : 1, [
    shellDark[0],
    shellDark[1],
    shellDark[2],
    185,
  ]);
  fillRect(dst, ovalX + 3, y + (isLarge ? 5 : 3), ovalW - 6, 1, [
    shellLight[0],
    shellLight[1],
    shellLight[2],
    120,
  ]);

  // 4. Recessed WIDE horizontal cartridge label sticker well (~1.65:1)
  const padX = isLarge ? 7 : 4;
  const labelX = x + padX;
  const labelY = y + lipH + (isLarge ? 2 : 1);
  const labelW = w - padX * 2;
  const labelH = h - lipH - (isLarge ? 11 : 7);

  fillRoundedRect(dst, labelX - 1, labelY - 1, labelW + 2, labelH + 2, 2, [
    shellDark[0],
    shellDark[1],
    shellDark[2],
    255,
  ]);

  // Render the wide horizontal sticker artwork (uses 3:2 Title Screen when available!)
  const artResized = resizeRgbaCover(labelArt, labelW, labelH, "smooth");
  blitRgba(dst, artResized, labelX, labelY);

  // Authentic GBA cartridge label bottom micro-bar (AGB-XXXX serial code + seal dot)
  if (isLarge && labelH >= 28) {
    const stripH = 8;
    const stripY = labelY + labelH - stripH;
    fillRect(dst, labelX, stripY, labelW, stripH, [10, 13, 20, 195]);
    drawPixelText(
      dst,
      `AGB-${gameCode.slice(0, 4)}`,
      labelX + 3,
      stripY + 1,
      1,
      [236, 242, 255, 235],
      labelW - 14
    );
    // Tiny golden Nintendo Seal emblem on bottom-right corner of the cartridge sticker
    fillRoundedRect(dst, labelX + labelW - 10, stripY + 1, 7, 5, 2, [
      245,
      202,
      86,
      235,
    ]);
  }

  // Glossy paper sticker rim highlight
  fillRect(dst, labelX, labelY, labelW, 1, [255, 255, 255, 72]);
  strokeRect(dst, labelX, labelY, labelW, labelH, [255, 255, 255, 42]);

  // 5. Classic GBA bottom downward insertion triangle ▼
  const triCx = x + Math.floor(w / 2);
  const triY = y + h - (isLarge ? 6 : 4);
  if (isLarge) {
    fillRect(dst, triCx - 5, triY, 10, 1, [shellDark[0], shellDark[1], shellDark[2], 225]);
    fillRect(dst, triCx - 3, triY + 1, 6, 1, [shellDark[0], shellDark[1], shellDark[2], 225]);
    fillRect(dst, triCx - 1, triY + 2, 2, 1, [shellDark[0], shellDark[1], shellDark[2], 225]);
  } else {
    fillRect(dst, triCx - 2, triY, 4, 1, [shellDark[0], shellDark[1], shellDark[2], 225]);
    fillRect(dst, triCx - 1, triY + 1, 2, 1, [shellDark[0], shellDark[1], shellDark[2], 225]);
  }
}

/**
 * Draws a crisp 3D retail GBA Game Box Case showcase on the banner left stage.
 */
function drawRetailBoxCase(
  dst: RgbaImage,
  x: number,
  y: number,
  size: number,
  palette: BannerThemePalette,
  coverArt: RgbaImage
): void {
  // Multi-layer soft ambient drop shadow
  fillRoundedRect(dst, x + 4, y + 6, size, size, 5, [0, 0, 0, 95]);
  fillRoundedRect(dst, x + 2, y + 3, size, size, 4, [0, 0, 0, 125]);

  // Subtle 3D left spine edge (cardboard GBA retail box depth)
  const spineW = 4;
  fillRect(dst, x - spineW, y + 2, spineW, size - 4, [
    palette.accent[0],
    palette.accent[1],
    palette.accent[2],
    220,
  ]);
  fillRect(dst, x - spineW, y + 2, 1, size - 4, [255, 255, 255, 90]);
  fillRect(dst, x - 1, y + 1, 1, size - 2, [0, 0, 0, 140]);

  // Outer crisp case border
  fillRect(dst, x, y, size, size, [24, 28, 40, 255]);
  const innerArt = resizeRgbaCover(coverArt, size - 2, size - 2, "smooth");
  blitRgba(dst, innerArt, x + 1, y + 1);

  // Specular edge sheen along top and left edge of the box cover
  fillRect(dst, x + 1, y + 1, size - 2, 2, [255, 255, 255, 58]);
  fillRect(dst, x + 1, y + 1, 2, size - 2, [255, 255, 255, 42]);
  strokeRect(dst, x, y, size, size, [255, 255, 255, 72]);
}

/**
 * Trims transparent outer padding, uniform scanner margins, and faint 1-2px
 * retail box-scan edges from cover art so 48x48 3DS icons render strictly
 * edge-to-edge with zero artificial border.
 */
export function trimArtworkForFullBleedIcon(src: RgbaImage): RgbaImage {
  const { width, height, data } = src;
  if (width < 32 || height < 32) return src;

  // 1. Trim transparent/semi-transparent outer margins (alpha < 210)
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = data[(y * width + x) * 4 + 3] ?? 255;
      if (a >= 210) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) return src;

  // 2. Trim uniform solid scanner borders (up to 6% per edge) if outer rows/cols are flat
  const isFlatRow = (y: number, x0: number, x1: number): boolean => {
    const refIdx = (y * width + x0) * 4;
    const r0 = data[refIdx] ?? 0;
    const g0 = data[refIdx + 1] ?? 0;
    const b0 = data[refIdx + 2] ?? 0;
    const step = Math.max(1, Math.floor((x1 - x0) / 32));
    for (let x = x0; x <= x1; x += step) {
      const idx = (y * width + x) * 4;
      if (
        Math.abs((data[idx] ?? 0) - r0) +
          Math.abs((data[idx + 1] ?? 0) - g0) +
          Math.abs((data[idx + 2] ?? 0) - b0) >
        28
      ) {
        return false;
      }
    }
    return true;
  };

  const isFlatCol = (x: number, y0: number, y1: number): boolean => {
    const refIdx = (y0 * width + x) * 4;
    const r0 = data[refIdx] ?? 0;
    const g0 = data[refIdx + 1] ?? 0;
    const b0 = data[refIdx + 2] ?? 0;
    const step = Math.max(1, Math.floor((y1 - y0) / 32));
    for (let y = y0; y <= y1; y += step) {
      const idx = (y * width + x) * 4;
      if (
        Math.abs((data[idx] ?? 0) - r0) +
          Math.abs((data[idx + 1] ?? 0) - g0) +
          Math.abs((data[idx + 2] ?? 0) - b0) >
        28
      ) {
        return false;
      }
    }
    return true;
  };

  const maxTrimY = Math.floor((maxY - minY + 1) * 0.06);
  const maxTrimX = Math.floor((maxX - minX + 1) * 0.06);

  let trimmedTop = 0;
  while (trimmedTop < maxTrimY && minY < maxY && isFlatRow(minY, minX, maxX)) {
    minY++;
    trimmedTop++;
  }
  let trimmedBot = 0;
  while (trimmedBot < maxTrimY && maxY > minY && isFlatRow(maxY, minX, maxX)) {
    maxY--;
    trimmedBot++;
  }
  let trimmedLeft = 0;
  while (trimmedLeft < maxTrimX && minX < maxX && isFlatCol(minX, minY, maxY)) {
    minX++;
    trimmedLeft++;
  }
  let trimmedRight = 0;
  while (trimmedRight < maxTrimX && maxX > minX && isFlatCol(maxX, minY, maxY)) {
    maxX--;
    trimmedRight++;
  }

  // 3. Subtle 2.5% bleed-in overscan on high-res retail scans (>= 64px) to remove faint scan edges
  let cropW = maxX - minX + 1;
  let cropH = maxY - minY + 1;
  if (width >= 64 && height >= 64 && cropW >= 64 && cropH >= 64) {
    const bleedX = Math.max(1, Math.round(cropW * 0.025));
    const bleedY = Math.max(1, Math.round(cropH * 0.025));
    minX += bleedX;
    maxX -= bleedX;
    minY += bleedY;
    maxY -= bleedY;
    cropW = maxX - minX + 1;
    cropH = maxY - minY + 1;
  }

  if (minX === 0 && minY === 0 && cropW === width && cropH === height) {
    return src;
  }

  const out = new Uint8ClampedArray(cropW * cropH * 4);
  for (let y = 0; y < cropH; y++) {
    const srcStart = ((minY + y) * width + minX) * 4;
    const dstStart = y * cropW * 4;
    out.set(data.subarray(srcStart, srcStart + cropW * 4), dstStart);
  }
  return { width: cropW, height: cropH, data: out };
}

/**
 * Composes a 48x48 Nintendo 3DS HOME Menu large icon and its 24x24 small icon companion.
 */
export function compose3dsIcons(options: IconComposeOptions): {
  icon48: RgbaImage;
  icon24: RgbaImage;
} {
  const palette = resolveEffectivePalette(options.themeId, options.customArtwork);
  const bgRgb = parseHexRgb(options.backgroundHex);

  const icon48: RgbaImage = {
    width: 48,
    height: 48,
    data: new Uint8ClampedArray(48 * 48 * 4),
  };

  fillRect(icon48, 0, 0, 48, 48, [bgRgb[0], bgRgb[1], bgRgb[2], 255]);

  const sourceArt =
    options.customArtwork ??
    generateProceduralCoverArt(96, 96, options.title, options.gameCode, palette);

  if (options.preset === "full-bleed" || options.preset === "box-art") {
    // True edge-to-edge full-cover artwork (trimmed of scan/alpha margins) — 3DS HOME Menu adds its own glossy tile frame
    const trimmed = options.customArtwork
      ? trimArtworkForFullBleedIcon(sourceArt)
      : sourceArt;
    const art = resizeRgbaCover(trimmed, 48, 48, options.scaling);
    blitRgba(icon48, art, 0, 0);
  } else if (options.preset === "vc-glass") {
    // Authentic Nintendo 3DS Virtual Console rounded glass bezel
    fillRoundedRect(icon48, 2, 2, 44, 44, 7, [
      palette.accent[0],
      palette.accent[1],
      palette.accent[2],
      255,
    ]);
    fillRoundedRect(icon48, 4, 4, 40, 40, 5, [15, 18, 26, 255]);
    const art = resizeRgbaCover(sourceArt, 36, 36, options.scaling);
    blitRgba(icon48, art, 6, 6);
    fillRect(icon48, 6, 6, 36, 5, [255, 255, 255, 44]);
    fillRect(icon48, 6, 11, 36, 2, [255, 255, 255, 18]);
  } else {
    // "cartridge": Authentic WIDE GBA Cartridge centered inside 48x48 tile (40x28 body + 46px top shoulders!)
    for (let y = 0; y < 48; y++) {
      const ty = y / 47;
      for (let x = 0; x < 48; x++) {
        blendPixel(
          icon48.data,
          48,
          48,
          x,
          y,
          palette.bgStart[0] * (1 - ty) + palette.bgEnd[0] * ty,
          palette.bgStart[1] * (1 - ty) + palette.bgEnd[1] * ty,
          palette.bgStart[2] * (1 - ty) + palette.bgEnd[2] * ty,
          255
        );
      }
    }
    const cartArt = options.cartridgeArtwork ?? sourceArt;
    drawDetailedGbaCartridge(
      icon48,
      4,
      10,
      40,
      28,
      palette,
      cartArt,
      options.gameCode
    );
  }

  const icon24 = resizeRgbaCover(icon48, 24, 24, "smooth");
  return { icon48, icon24 };
}

/**
 * Composes a 256x128 Nintendo 3DS HOME Menu top-screen banner image (`banner_256x128.png`).
 */
export function compose3dsBanner(options: BannerComposeOptions): RgbaImage {
  const width = 256;
  const height = 128;
  const palette = resolveEffectivePalette(options.themeId, options.customArtwork);
  const img: RgbaImage = {
    width,
    height,
    data: new Uint8ClampedArray(width * height * 4),
  };

  const sourceArt =
    options.customArtwork ??
    generateProceduralCoverArt(128, 128, options.title, options.gameCode, palette);

  // 1. Rich dark studio backdrop gradient
  for (let y = 0; y < height; y++) {
    const ty = y / (height - 1);
    for (let x = 0; x < width; x++) {
      const tx = x / (width - 1);
      const r = palette.bgStart[0] * (1 - ty * 0.72) + palette.bgEnd[0] * (ty * 0.72);
      const g = palette.bgStart[1] * (1 - ty * 0.72) + palette.bgEnd[1] * (ty * 0.72);
      const b = palette.bgStart[2] * (1 - ty * 0.72) + palette.bgEnd[2] * (ty * 0.72);
      const glowDist = Math.hypot((x - 58) / 72, (y - 64) / 56);
      const glow = Math.max(0, 1 - glowDist) * 0.32;
      blendPixel(
        img.data,
        width,
        height,
        x,
        y,
        r + palette.accent[0] * glow + tx * 6,
        g + palette.accent[1] * glow + tx * 4,
        b + palette.accent[2] * glow + tx * 10,
        255
      );
    }
  }

  // 2. Ambient cover-art atmospheric backdrop (downscale -> upscale creates silky natural blur!)
  if (options.customArtwork) {
    const tinyBlur = resizeRgbaCover(options.customArtwork, 24, 12, "smooth");
    const ambient = resizeRgbaCover(tinyBlur, width, height, "smooth");
    const ambientAlpha = options.preset === "full-bleed" ? 0.36 : 0.22;
    blitRgba(img, ambient, 0, 0, ambientAlpha);

    // Subtle right-side dark readability scrim so typography stays crisp over bright art
    for (let y = 0; y < height; y++) {
      for (let x = 88; x < width; x++) {
        const ramp = Math.min(1, (x - 88) / 48);
        blendPixel(img.data, width, height, x, y, 8, 10, 18, Math.round(ramp * 145));
      }
    }
  }

  // Subtle top accent stripe & sleek frame border
  fillRect(img, 0, 0, width, 3, [
    palette.accent[0],
    palette.accent[1],
    palette.accent[2],
    235,
  ]);
  strokeRect(img, 0, 0, width, height, [
    palette.accent[0],
    palette.accent[1],
    palette.accent[2],
    140,
  ]);
  strokeRect(img, 1, 1, width - 2, height - 2, [255, 255, 255, 26]);

  // 3. Left Hero Visual: WIDE GBA Cartridge (92x58) vs 3D Retail Box Case (84x84)!
  if (options.preset === "cartridge") {
    const cartArt = options.cartridgeArtwork ?? sourceArt;
    drawDetailedGbaCartridge(
      img,
      12,
      35,
      92,
      58,
      palette,
      cartArt,
      options.gameCode
    );
  } else {
    drawRetailBoxCase(img, 18, 22, 84, palette, sourceArt);
  }

  // 4. Optional pure pixel-text fallback (skipped when OffscreenCanvas renders crisp vector typography)
  if (!options.skipText) {
    fillRoundedRect(img, 114, 20, 68, 14, 3, [
      palette.accent[0],
      palette.accent[1],
      palette.accent[2],
      110,
    ]);
    drawPixelText(
      img,
      `GBA ${options.gameCode.slice(0, 4)}`,
      119,
      24,
      1,
      [palette.textPrimary[0], palette.textPrimary[1], palette.textPrimary[2], 255],
      58
    );

    const cleanTitle = (options.title || "GBA FORWARDER").trim();
    drawPixelText(
      img,
      cleanTitle.slice(0, 11),
      114,
      44,
      2,
      [palette.textPrimary[0], palette.textPrimary[1], palette.textPrimary[2], 255],
      134
    );

    const subText = (options.subtitle || options.publisher || "3DS Y GBA").trim();
    drawPixelText(
      img,
      subText.slice(0, 21),
      114,
      74,
      1,
      [palette.textMuted[0], palette.textMuted[1], palette.textMuted[2], 240],
      134
    );

    fillRect(img, 114, 88, 130, 1, [255, 255, 255, 42]);

    if (options.showEngineBadge) {
      const coreLabel = options.core === "gpsp" ? "NATIVE_FIRM GPSP" : "NATIVE_FIRM MGBA";
      fillRoundedRect(img, 114, 96, 118, 15, 3, [10, 14, 24, 195]);
      fillRect(img, 119, 102, 3, 3, [34, 211, 238, 255]);
      drawPixelText(
        img,
        coreLabel,
        125,
        100,
        1,
        [palette.textPrimary[0], palette.textPrimary[1], palette.textPrimary[2], 235],
        102
      );
    }
  }

  return img;
}
