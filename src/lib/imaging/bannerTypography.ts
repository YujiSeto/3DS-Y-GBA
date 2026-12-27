/**
 * High-Craft Anti-Aliased Vector Typography Layer for 256x128 3DS Banners.
 *
 * Uses `OffscreenCanvas` inside the Web Worker when available so game titles
 * (e.g. "The Legend of Zelda: The Minish Cap") render with crisp Nintendo-grade
 * typography instead of blocky bitmap fonts. Falls back gracefully if unavailable.
 */

import type { ForwarderCore } from "@/lib/forwarder/config";
import {
  resolveEffectivePalette,
  type BannerThemeId,
  type RgbaImage,
} from "@/lib/imaging/composer";

export interface BannerTypographyOptions {
  title: string;
  subtitle: string;
  gameCode: string;
  publisher: string;
  core: ForwarderCore;
  themeId: BannerThemeId;
  showEngineBadge: boolean;
  customArtwork?: RgbaImage | null;
}

function wrapLines(
  ctx: OffscreenCanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return ["GBA Forwarder"];

  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  // Ellipsize last line if it still overflows maxWidth
  const lastIdx = lines.length - 1;
  if (lastIdx >= 0) {
    let last = lines[lastIdx] ?? "";
    while (last.length > 3 && ctx.measureText(last).width > maxWidth) {
      last = `${last.slice(0, -2)}…`;
    }
    lines[lastIdx] = last;
  }

  return lines;
}

function drawRoundedPill(
  ctx: OffscreenCanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Overlays crisp anti-aliased Nintendo-style typography & badges onto an existing
 * 256x128 RGBA banner image inside a browser Web Worker.
 */
export function overlayCrispBannerTypography(
  baseBanner: RgbaImage,
  options: BannerTypographyOptions
): RgbaImage {
  if (typeof OffscreenCanvas === "undefined") {
    return baseBanner;
  }

  const canvas = new OffscreenCanvas(baseBanner.width, baseBanner.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) return baseBanner;

  const copy = new Uint8ClampedArray(baseBanner.data.length);
  copy.set(baseBanner.data);
  ctx.putImageData(new ImageData(copy, baseBanner.width, baseBanner.height), 0, 0);

  const palette = resolveEffectivePalette(options.themeId, options.customArtwork);
  const accentCss = `rgb(${palette.accent[0]}, ${palette.accent[1]}, ${palette.accent[2]})`;
  const accentSoftCss = `rgb(${palette.accentSoft[0]}, ${palette.accentSoft[1]}, ${palette.accentSoft[2]})`;

  const leftX = 114;
  const maxTextW = 132;

  // 1. Top GBA Game Code pill badge
  const codeText = `GBA • ${options.gameCode.slice(0, 4).toUpperCase()}`;
  ctx.font = "700 8.5px ui-monospace, SFMono-Regular, Menlo, monospace";
  const pillW = Math.min(92, Math.ceil(ctx.measureText(codeText).width) + 12);

  drawRoundedPill(ctx, leftX, 17, pillW, 14, 4);
  ctx.fillStyle = `rgba(${palette.accent[0]}, ${palette.accent[1]}, ${palette.accent[2]}, 0.28)`;
  ctx.fill();
  ctx.strokeStyle = `rgba(${palette.accentSoft[0]}, ${palette.accentSoft[1]}, ${palette.accentSoft[2]}, 0.55)`;
  ctx.lineWidth = 0.9;
  ctx.stroke();

  ctx.fillStyle = "#F8FAFC";
  ctx.textBaseline = "middle";
  ctx.fillText(codeText, leftX + 6, 24.5);

  // 2. Crisp Anti-Aliased Main Title (auto-sizes 15px vs 12.5px depending on length)
  const rawTitle = (options.title || "GBA Forwarder").trim();
  const useCompactTitle = rawTitle.length > 14;
  ctx.font = useCompactTitle
    ? "700 12.5px system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    : "700 15px system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  const lines = wrapLines(ctx, rawTitle, maxTextW, 2);

  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.72)";
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 1;
  ctx.fillStyle = "#FFFFFF";
  ctx.textBaseline = "top";

  const lineHeight = useCompactTitle ? 14.5 : 17;
  const titleStartY = lines.length === 1 ? 43 : 37;
  lines.forEach((line, idx) => {
    ctx.fillText(line, leftX, titleStartY + idx * lineHeight);
  });
  ctx.restore();

  // 3. Publisher / Subtitle line
  const sub = (options.subtitle || options.publisher || "3DS Y GBA").trim();
  ctx.font = "500 9.5px system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  ctx.fillStyle = `rgba(${palette.textMuted[0]}, ${palette.textMuted[1]}, ${palette.textMuted[2]}, 0.95)`;
  const subY = lines.length === 1 ? 65 : 70;
  let clippedSub = sub;
  while (clippedSub.length > 3 && ctx.measureText(clippedSub).width > maxTextW) {
    clippedSub = `${clippedSub.slice(0, -2)}…`;
  }
  ctx.fillText(clippedSub, leftX, subY);

  // Subtle horizontal divider rule
  ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
  ctx.fillRect(leftX, 87, maxTextW, 1);

  // 4. Bottom NATIVE_FIRM Emulator Chip
  if (options.showEngineBadge) {
    const badgeLabel =
      options.core === "gpsp" ? "NATIVE_FIRM • gpSP" : "NATIVE_FIRM • mGBA";
    ctx.font = "600 8.5px ui-monospace, SFMono-Regular, Menlo, monospace";
    const chipW = Math.min(maxTextW, Math.ceil(ctx.measureText(badgeLabel).width) + 18);

    drawRoundedPill(ctx, leftX, 95, chipW, 16, 4);
    ctx.fillStyle = "rgba(9, 12, 22, 0.78)";
    ctx.fill();
    ctx.strokeStyle = accentCss;
    ctx.lineWidth = 0.85;
    ctx.stroke();

    // Glowing cyan status LED dot
    ctx.beginPath();
    ctx.arc(leftX + 7, 103, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = "#22D3EE";
    ctx.fill();

    ctx.fillStyle = accentSoftCss;
    ctx.textBaseline = "middle";
    ctx.fillText(badgeLabel, leftX + 13, 103.5);
  }

  const finalData = ctx.getImageData(0, 0, baseBanner.width, baseBanner.height);
  return {
    width: baseBanner.width,
    height: baseBanner.height,
    data: new Uint8ClampedArray(finalData.data),
  };
}
