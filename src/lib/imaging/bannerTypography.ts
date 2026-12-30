/**
 * High-Craft Anti-Aliased Vector Typography Layer for 256x128 3DS Banners.
 *
 * Uses `OffscreenCanvas` inside the Web Worker when available so game titles
 * (e.g. "The Legend of Zelda: The Minish Cap") render with crisp Nintendo-grade
 * typography instead of blocky bitmap fonts. Falls back gracefully if unavailable.
 */

import type { ForwarderCore } from "@/lib/forwarder/config";
import {
  analyzeRgbaArtwork,
  chooseContrastingCartridgeBackdrop,
  type CartridgeBackdropSpec,
} from "@/lib/imaging/cartridgeLabel";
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
  if (maxLines <= 1) {
    let single = words.join(" ");
    while (single.length > 3 && ctx.measureText(single).width > maxWidth) {
      single = `${single.slice(0, -2)}…`;
    }
    return [single];
  }

  const lines: string[] = [];
  let idx = 0;

  while (idx < words.length && lines.length < maxLines) {
    // On the final allowed line, keep all remaining words and only ellipsize if needed
    if (lines.length === maxLines - 1) {
      let rest = words.slice(idx).join(" ");
      while (rest.length > 3 && ctx.measureText(rest).width > maxWidth) {
        rest = `${rest.slice(0, -2)}…`;
      }
      lines.push(rest);
      break;
    }

    let current = words[idx] ?? "";
    idx++;
    while (idx < words.length) {
      const candidate = `${current} ${words[idx]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
        idx++;
      } else {
        break;
      }
    }
    lines.push(current);
  }

  return lines;
}

/** Font family registered from `/public/fonts/gba-display.ttf` (Chakra Petch Bold Italic) inside the Web Worker */
export const GBA_DISPLAY_FONT_FAMILY =
  "'GbaDisplay', 'Chakra Petch', system-ui, -apple-system, sans-serif";

const ORPHAN_LINE_END_WORDS = new Set([
  "THE",
  "OF",
  "A",
  "AN",
  "IN",
  "ON",
  "TO",
  "FOR",
  "AND",
  "WITH",
]);

/**
 * Pure balanced 2-line splitter for Game Boy Advance floating titles.
 * Minimizes the wider line's width while strongly favoring natural subtitle breaks (`:`, `-`, `&`)
 * and avoiding orphan articles/prepositions at the end of line 1
 * so long titles (e.g. "Dragon Ball Z: The Legacy of Goku II") split cleanly
 * without ever dropping words.
 */
export function chooseBalancedTwoLineSplit(
  text: string,
  measureWidth: (segment: string) => number
): [string, string] | null {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return null;

  let bestSplit: [string, string] = [words[0]!, words.slice(1).join(" ")];
  let bestScore = Number.POSITIVE_INFINITY;

  for (let i = 1; i < words.length; i++) {
    const left = words.slice(0, i).join(" ");
    const right = words.slice(i).join(" ");
    const wLeft = measureWidth(left);
    const wRight = measureWidth(right);

    let score = Math.max(wLeft, wRight) + Math.abs(wLeft - wRight) * 0.12;

    // Strongly favor natural subtitle breaks after ':', '–', '—', or standalone '-' / '&'
    const lastLeftWord = words[i - 1] ?? "";
    const firstRightWord = words[i] ?? "";
    if (lastLeftWord.endsWith(":")) {
      score *= 0.72;
    } else if (/[\-–—]$/.test(lastLeftWord) && firstRightWord !== "-") {
      score *= 0.82;
    } else if (lastLeftWord === "-" || lastLeftWord === "–" || lastLeftWord === "&") {
      score *= 0.84;
    }

    // Penalize leaving dangling articles/prepositions like "THE" or "OF" at the end of line 1
    const cleanLast = lastLeftWord.replace(/[^A-Z0-9]/g, "");
    if (ORPHAN_LINE_END_WORDS.has(cleanLast)) {
      score *= 1.18;
    }

    if (score < bestScore) {
      bestScore = score;
      bestSplit = [left, right];
    }
  }

  return bestSplit;
}

/**
 * Computes optimal single-line or balanced two-line layout + font size
 * for a Game Boy Advance title inside a given box width without losing words.
 */
export function layoutGbaTitle(
  text: string,
  maxWidth: number,
  measureAtSize: (segment: string, fontSize: number) => number,
  options: {
    maxSingleSize?: number;
    minSingleSize?: number;
    maxTwoLineSize?: number;
    minTwoLineSize?: number;
  } = {}
): { lines: string[]; fontSize: number; scaleX: number } {
  const clean = (text || "GBA GAME").trim().replace(/\s+/g, " ").toUpperCase();
  const maxSingle = options.maxSingleSize ?? 19.5;
  const minSingle = options.minSingleSize ?? 17.5;
  const maxTwo = options.maxTwoLineSize ?? 16.5;
  const minTwo = options.minTwoLineSize ?? 10.5;

  const words = clean.split(" ").filter(Boolean);

  // 1. Prefer crisp single line when it fits boldly without cramping
  if (!clean.includes(":") || clean.length <= 14) {
    for (let size = maxSingle; size >= minSingle; size -= 0.5) {
      if (measureAtSize(clean, size) <= maxWidth) {
        return { lines: [clean], fontSize: size, scaleX: 1 };
      }
    }
  }

  // 2. Single very long word (no spaces): shrink down or lightly condense horizontally
  if (words.length < 2) {
    for (let size = minSingle - 0.5; size >= minTwo; size -= 0.5) {
      if (measureAtSize(clean, size) <= maxWidth) {
        return { lines: [clean], fontSize: size, scaleX: 1 };
      }
    }
    const w = measureAtSize(clean, minTwo);
    return {
      lines: [clean],
      fontSize: minTwo,
      scaleX: w > maxWidth ? Math.max(0.76, maxWidth / w) : 1,
    };
  }

  // 3. Multi-word title: pick the most symmetric 2-line split and maximize font size
  const split = chooseBalancedTwoLineSplit(clean, (seg) =>
    measureAtSize(seg, 16)
  )!;
  const [line1, line2] = split;

  for (let size = maxTwo; size >= minTwo; size -= 0.5) {
    if (
      measureAtSize(line1, size) <= maxWidth &&
      measureAtSize(line2, size) <= maxWidth
    ) {
      return { lines: [line1, line2], fontSize: size, scaleX: 1 };
    }
  }

  // 4. Extreme length fallback: condense horizontally down to 0.82x before ever truncating
  const widest = Math.max(
    measureAtSize(line1, minTwo),
    measureAtSize(line2, minTwo)
  );
  if (widest * 0.82 <= maxWidth) {
    return {
      lines: [line1, line2],
      fontSize: minTwo,
      scaleX: maxWidth / widest,
    };
  }

  // Last resort for >60-char titles: trim tail of line 2 cleanly at 0.82x width
  let trimmed2 = line2;
  while (
    trimmed2.length > 4 &&
    measureAtSize(`${trimmed2}…`, minTwo) * 0.82 > maxWidth
  ) {
    trimmed2 = trimmed2.slice(0, -1).trimEnd();
  }
  return {
    lines: [line1, `${trimmed2}…`],
    fontSize: minTwo,
    scaleX: 0.82,
  };
}

/**
 * Draws crisp Game Boy Advance style outlined letters:
 *   Pass 1: hard dark 3D drop border (+1.2px X, +2.4px Y) for punchy depth on RGBA4444
 *   Pass 2: thick dark GBA indigo outer border (drawn strictly BEHIND the fill)
 *   Pass 3: bright silver-white metallic gradient interior fill
 */
function drawGbaOutlinedText(
  ctx: OffscreenCanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  fontSize: number,
  scaleX = 1
): void {
  const borderW = Math.max(2.8, Math.min(4.8, fontSize * 0.26));
  const dropY = Math.max(1.5, fontSize * 0.11);
  const dropX = Math.max(0.8, fontSize * 0.055);

  ctx.save();
  ctx.translate(cx, cy);
  if (scaleX !== 1) {
    ctx.scale(scaleX, 1);
  }
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.miterLimit = 2;

  // Pass 1: crisp 3D extrusion shadow (zero blur so RGBA4444 stays razor-sharp)
  ctx.lineWidth = borderW;
  ctx.strokeStyle = "#060812";
  ctx.fillStyle = "#060812";
  ctx.strokeText(text, dropX, dropY);
  ctx.fillText(text, dropX, dropY);

  // Pass 2: iconic thick GBA indigo-navy letter border
  ctx.lineWidth = borderW;
  ctx.strokeStyle = "#18204A";
  ctx.strokeText(text, 0, 0);

  // Pass 3: crisp bright metallic silver-white fill
  const fillGrad = ctx.createLinearGradient(0, -fontSize * 0.55, 0, fontSize * 0.5);
  fillGrad.addColorStop(0, "#FFFFFF");
  fillGrad.addColorStop(0.58, "#F2F6FF");
  fillGrad.addColorStop(1, "#C6D5FF");
  ctx.fillStyle = fillGrad;
  ctx.fillText(text, 0, 0);

  ctx.restore();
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

  // 2. Crisp Anti-Aliased GBA-style Main Title
  const rawTitle = (options.title || "GBA Forwarder").trim().toUpperCase();
  const useCompactTitle = rawTitle.length > 13;
  ctx.font = useCompactTitle
    ? `italic 700 12.5px ${GBA_DISPLAY_FONT_FAMILY}`
    : `italic 700 15px ${GBA_DISPLAY_FONT_FAMILY}`;
  const lines = wrapLines(ctx, rawTitle, maxTextW - 2, 2);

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

function paintMetallicFoilBackdrop(
  ctx: OffscreenCanvasRenderingContext2D,
  width: number,
  height: number,
  backdrop: CartridgeBackdropSpec
): void {
  // 1. Rich diagonal colorful base gradient
  const baseGrad = ctx.createLinearGradient(0, 0, width, height);
  baseGrad.addColorStop(0, `rgb(${backdrop.bgPrimary.join(",")})`);
  baseGrad.addColorStop(0.55, `rgb(${backdrop.bgSecondary.join(",")})`);
  baseGrad.addColorStop(1, `rgb(${backdrop.bgPrimary.join(",")})`);
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, width, height);

  // 2. Centered luminous radial sunburst glow behind the game logo
  const radial = ctx.createRadialGradient(
    width * 0.5,
    height * 0.44,
    8,
    width * 0.5,
    height * 0.44,
    width * 0.58
  );
  radial.addColorStop(0, `rgba(${backdrop.bgGlow.join(",")}, 0.82)`);
  radial.addColorStop(0.58, `rgba(${backdrop.bgPrimary.join(",")}, 0.25)`);
  radial.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, width, height);

  // 3. Subtle radial starburst rays (classic Nintendo GBA metallic sticker energy)
  ctx.save();
  ctx.translate(width * 0.5, height * 0.44);
  const rayCount = 16;
  for (let i = 0; i < rayCount; i++) {
    const a0 = (i / rayCount) * Math.PI * 2;
    const a1 = a0 + (Math.PI / rayCount) * 0.65;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, width * 0.72, a0, a1);
    ctx.closePath();
    ctx.fillStyle = backdrop.isLightBackdrop
      ? "rgba(255, 255, 255, 0.11)"
      : `rgba(${backdrop.foilStripe.join(",")}, 0.065)`;
    ctx.fill();
  }
  ctx.restore();

  // 4. Authentic holographic diagonal foil sheen bands
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(width * 0.06, 0);
  ctx.lineTo(width * 0.26, 0);
  ctx.lineTo(width * 0.02, height);
  ctx.lineTo(-width * 0.18, height);
  ctx.closePath();
  ctx.fillStyle = "rgba(255, 255, 255, 0.09)";
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(width * 0.62, 0);
  ctx.lineTo(width * 0.74, 0);
  ctx.lineTo(width * 0.5, height);
  ctx.lineTo(width * 0.38, height);
  ctx.closePath();
  ctx.fillStyle = "rgba(255, 255, 255, 0.075)";
  ctx.fill();
  ctx.restore();

  // 5. Subtle outer vignette so edges seat naturally into the recessed cartridge bezel
  const vig = ctx.createRadialGradient(
    width * 0.5,
    height * 0.46,
    width * 0.26,
    width * 0.5,
    height * 0.46,
    width * 0.66
  );
  vig.addColorStop(0, "rgba(0, 0, 0, 0)");
  vig.addColorStop(
    1,
    backdrop.isLightBackdrop ? "rgba(0, 0, 0, 0.16)" : "rgba(0, 0, 0, 0.42)"
  );
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);
}

/**
 * Renders the 256x128 RGB565 front sticker texture (`LABEL` TXOB) applied directly
 * onto the animated 3D GBA Cartridge model on the Nintendo 3DS top screen.
 *
 * - Transparent game logos (`Named_Logos` or custom transparent PNGs) are auto-trimmed
 *   and composited cleanly over a vivid, high-contrast metallic-foil GBA backdrop.
 * - Opaque user-uploaded sticker images fill the label edge-to-edge.
 * - Missing logos fall back to a colorful foil emblem with bold embossed game title
 *   (never a pixelated title-screen screenshot).
 */
export function render3dCartridgeLabelTexture(options: {
  artwork: RgbaImage | null;
  boxArtwork?: RgbaImage | null;
  title: string;
  gameCode: string;
  themeId: BannerThemeId;
}): Uint8ClampedArray {
  const width = 256;
  const height = 128;
  const artMetrics = options.artwork ? analyzeRgbaArtwork(options.artwork) : null;
  const isTransparentLogo = Boolean(artMetrics?.isTransparentLogo);

  const backdrop = chooseContrastingCartridgeBackdrop({
    themeId: options.themeId,
    boxArtwork: options.boxArtwork,
    logoMetrics: isTransparentLogo ? artMetrics : null,
  });

  if (typeof OffscreenCanvas === "undefined") {
    // Pure fallback for Node unit tests
    const out = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      out[i * 4] = backdrop.bgPrimary[0];
      out[i * 4 + 1] = backdrop.bgPrimary[1];
      out[i * 4 + 2] = backdrop.bgPrimary[2];
      out[i * 4 + 3] = 255;
    }
    return out;
  }

  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d");
  if (!ctx) return new Uint8ClampedArray(width * height * 4);

  const serialStripH = 16;

  if (options.artwork && !isTransparentLogo) {
    // Opaque user-uploaded sticker image -> clean aspect-fill edge-to-edge
    paintMetallicFoilBackdrop(ctx, width, height, backdrop);
    const srcCanvas = new OffscreenCanvas(
      options.artwork.width,
      options.artwork.height
    );
    const sCtx = srcCanvas.getContext("2d");
    if (sCtx) {
      const copy = new Uint8ClampedArray(options.artwork.data.length);
      copy.set(options.artwork.data);
      sCtx.putImageData(
        new ImageData(copy, options.artwork.width, options.artwork.height),
        0,
        0
      );
      const srcAspect = options.artwork.width / options.artwork.height;
      const dstAspect = width / height;
      let sw = options.artwork.width;
      let sh = options.artwork.height;
      let sx = 0;
      let sy = 0;
      if (srcAspect > dstAspect) {
        sw = options.artwork.height * dstAspect;
        sx = (options.artwork.width - sw) / 2;
      } else {
        sh = options.artwork.width / dstAspect;
        sy = (options.artwork.height - sh) / 2;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, width, height);
    }
  } else if (options.artwork && isTransparentLogo && artMetrics) {
    // Official transparent Clear Logo over vivid contrasting metallic-foil GBA backdrop!
    paintMetallicFoilBackdrop(ctx, width, height, backdrop);

    const srcCanvas = new OffscreenCanvas(
      options.artwork.width,
      options.artwork.height
    );
    const sCtx = srcCanvas.getContext("2d");
    if (sCtx) {
      const copy = new Uint8ClampedArray(options.artwork.data.length);
      copy.set(options.artwork.data);
      sCtx.putImageData(
        new ImageData(copy, options.artwork.width, options.artwork.height),
        0,
        0
      );

      // Crop tight transparent margins so the game logo fills the cartridge generously
      const { x: bx, y: by, width: bw, height: bh } = artMetrics.opaqueBounds;
      const safePadX = 14;
      const safeTop = 7;
      const safeBottom = serialStripH + 5;
      const maxW = width - safePadX * 2;
      const maxH = height - safeTop - safeBottom;

      const scale = Math.min(maxW / Math.max(1, bw), maxH / Math.max(1, bh));
      const drawW = Math.round(bw * scale);
      const drawH = Math.round(bh * scale);
      const drawX = Math.round((width - drawW) / 2);
      const drawY = Math.round(safeTop + (maxH - drawH) / 2);

      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.shadowColor = backdrop.logoShadowCss;
      ctx.shadowBlur = backdrop.isLightBackdrop ? 5 : 8;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 2.5;
      ctx.drawImage(srcCanvas, bx, by, bw, bh, drawX, drawY, drawW, drawH);
      ctx.restore();
    }
  } else {
    // Stylized colorful foil cartridge label fallback (never a pixelated screen capture)
    paintMetallicFoilBackdrop(ctx, width, height, backdrop);

    // Subtle soft ghosted box art watermark blended into the colorful foil when available
    if (options.boxArtwork) {
      const boxCanvas = new OffscreenCanvas(
        options.boxArtwork.width,
        options.boxArtwork.height
      );
      const bCtx = boxCanvas.getContext("2d");
      if (bCtx) {
        const copy = new Uint8ClampedArray(options.boxArtwork.data.length);
        copy.set(options.boxArtwork.data);
        bCtx.putImageData(
          new ImageData(copy, options.boxArtwork.width, options.boxArtwork.height),
          0,
          0
        );
        ctx.save();
        ctx.globalAlpha = 0.16;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        const srcAspect = options.boxArtwork.width / options.boxArtwork.height;
        const dstAspect = width / height;
        let sw = options.boxArtwork.width;
        let sh = options.boxArtwork.height;
        let sx = 0;
        let sy = 0;
        if (srcAspect > dstAspect) {
          sw = options.boxArtwork.height * dstAspect;
          sx = (options.boxArtwork.width - sw) / 2;
        } else {
          sh = options.boxArtwork.width / dstAspect;
          sy = (options.boxArtwork.height - sh) / 2;
        }
        ctx.drawImage(boxCanvas, sx, sy, sw, sh, 0, 0, width, height);
        ctx.restore();
      }
    }

    // Crisp embossed Game Boy Advance geometric title emblem centered on the metallic foil
    const cleanTitle = (options.title || "GBA Game").trim().toUpperCase();
    const layout = layoutGbaTitle(
      cleanTitle,
      width - 34,
      (seg, sz) => {
        ctx.font = `italic 700 ${sz}px ${GBA_DISPLAY_FONT_FAMILY}`;
        return ctx.measureText(seg).width;
      },
      { maxSingleSize: 23, minSingleSize: 16, maxTwoLineSize: 20, minTwoLineSize: 12 }
    );
    ctx.save();
    ctx.font = `italic 700 ${layout.fontSize}px ${GBA_DISPLAY_FONT_FAMILY}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const centerY = (height - serialStripH) / 2;
    if (layout.lines.length === 1) {
      drawGbaOutlinedText(
        ctx,
        layout.lines[0] ?? "",
        width / 2,
        centerY,
        layout.fontSize,
        layout.scaleX
      );
    } else {
      const gap = Math.round(layout.fontSize * 0.62);
      drawGbaOutlinedText(
        ctx,
        layout.lines[0] ?? "",
        width / 2,
        centerY - gap,
        layout.fontSize,
        layout.scaleX
      );
      drawGbaOutlinedText(
        ctx,
        layout.lines[1] ?? "",
        width / 2,
        centerY + gap,
        layout.fontSize,
        layout.scaleX
      );
    }
    ctx.restore();
  }

  // Authentic GBA cartridge sticker bottom serial strip (`AGB-XXXX` + gold seal)
  ctx.fillStyle = "rgba(8, 10, 18, 0.72)";
  ctx.fillRect(0, height - serialStripH, width, serialStripH);

  ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
  ctx.fillRect(0, height - serialStripH, width, 1);

  ctx.fillStyle = "rgba(241, 245, 249, 0.94)";
  ctx.font = "700 9px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(
    `AGB-${options.gameCode.slice(0, 4).toUpperCase()}`,
    8,
    height - serialStripH / 2 + 0.5
  );

  // Subtle gold official-style oval seal on bottom right
  const sealY = height - serialStripH / 2 + 0.5;
  ctx.beginPath();
  ctx.ellipse(width - 18, sealY, 9.5, 5, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(245, 200, 76, 0.94)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 248, 215, 0.9)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // Subtle top glossy plastic reflection + clean sticker border rim
  const gloss = ctx.createLinearGradient(0, 0, 0, 26);
  gloss.addColorStop(0, "rgba(255, 255, 255, 0.16)");
  gloss.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = gloss;
  ctx.fillRect(0, 0, width, 26);

  ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, width - 2, height - 2);

  return new Uint8ClampedArray(ctx.getImageData(0, 0, width, height).data);
}

/**
 * Composites the edge-to-edge 256x128 RGB565 GBA Cartridge faceplate mapped cleanly
 * onto the true stepped 3D GBA cartridge mesh (`cartridge3d.cgfx` `LABEL` TXOB):
 * - Top overhanging lip (`px: 0..256, py: 0..28`): shaded `lipRgb -> shellRgb` +
 *   recessed dark rounded `"GAME BOY ADVANCE"` pill groove + top plastic highlight
 * - Main lower body (`px: 10..246, py: 28..128`): shaded `shellRgb -> darkShellRgb` +
 *   overhang cast shadow + molded side grip channels + inset dark sticker bezel +
 *   metallic game logo sticker + centered downward insertion triangle (`▼`)
 */
export function compose3dCartridgeBodyFaceTexture(
  stickerRgba256x128: Uint8ClampedArray,
  shellRgb: [number, number, number],
  lipRgb: [number, number, number]
): Uint8ClampedArray {
  const width = 256;
  const height = 128;

  if (typeof OffscreenCanvas === "undefined") {
    return stickerRgba256x128;
  }

  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d");
  if (!ctx) return stickerRgba256x128;

  const darkShellRgb: [number, number, number] = [
    Math.max(0, shellRgb[0] - 34),
    Math.max(0, shellRgb[1] - 34),
    Math.max(0, shellRgb[2] - 34),
  ];
  const grooveRgb: [number, number, number] = [
    Math.max(0, shellRgb[0] - 46),
    Math.max(0, shellRgb[1] - 46),
    Math.max(0, shellRgb[2] - 46),
  ];

  // Exact UV split matching `V_SPLIT = 28 / 128`, `U_BODY_L = 10 / 256`, `U_BODY_R = 246 / 256`
  const lipH = 28;
  const bodyX = 10;
  const bodyW = 236;
  const bodyH = height - lipH;

  // 1. Main horizontal GBA cartridge body edge-to-edge (`py: 28..128`)
  // Fill full width so bilinear edge filtering along x=10 / x=246 never samples black!
  const bodyGrad = ctx.createLinearGradient(0, lipH, 0, height);
  bodyGrad.addColorStop(0, `rgb(${shellRgb.join(",")})`);
  bodyGrad.addColorStop(1, `rgb(${darkShellRgb.join(",")})`);
  ctx.fillStyle = bodyGrad;
  ctx.fillRect(0, lipH, width, bodyH);

  // Cast shadow directly beneath the physically overhanging top shoulder lip
  const lipShadow = ctx.createLinearGradient(0, lipH, 0, lipH + 8);
  lipShadow.addColorStop(0, "rgba(0, 0, 0, 0.52)");
  lipShadow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = lipShadow;
  ctx.fillRect(0, lipH, width, 8);

  // Molded side grip channels right inside the physical lower body edges (`px: 10..246`)
  ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
  ctx.fillRect(bodyX, lipH + 6, 5, 76);
  ctx.fillRect(bodyX + bodyW - 5, lipH + 6, 5, 76);
  ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
  ctx.fillRect(bodyX + 5, lipH + 6, 1.5, 76);
  ctx.fillRect(bodyX + bodyW - 6.5, lipH + 6, 1.5, 76);

  // Crisp subtle bottom edge bevel shadow along the bottom of the cartridge
  ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
  ctx.fillRect(0, height - 2, width, 2);

  // 2. Iconic overhanging wider GBA top shoulder grip lip edge-to-edge (`px: 0..256, py: 0..28`)
  const lipGrad = ctx.createLinearGradient(0, 0, 0, lipH);
  lipGrad.addColorStop(0, `rgb(${lipRgb.join(",")})`);
  lipGrad.addColorStop(1, `rgb(${shellRgb.join(",")})`);
  ctx.fillStyle = lipGrad;
  ctx.fillRect(0, 0, width, lipH);

  // Crisp top specular plastic highlight rim & subtle lower lip edge bevel
  ctx.fillStyle = "rgba(255, 255, 255, 0.34)";
  ctx.fillRect(0, 0, width, 2.5);
  ctx.fillStyle = "rgba(255, 255, 255, 0.18)";
  ctx.fillRect(0, lipH - 1.5, width, 1.5);
  ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
  ctx.fillRect(0, 0, 2, lipH);
  ctx.fillRect(width - 2, 0, 2, lipH);

  // Recessed dark rounded `"GAME BOY ADVANCE"` pill groove in the top lip
  drawRoundedPill(ctx, 42, 6, 172, 16, 8);
  ctx.fillStyle = `rgb(${grooveRgb.join(",")})`;
  ctx.fill();
  ctx.strokeStyle = "rgba(0, 0, 0, 0.48)";
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(52, 21.5);
  ctx.lineTo(204, 21.5);
  ctx.stroke();

  ctx.fillStyle = "rgba(255, 255, 255, 0.6)";
  ctx.font = `italic 700 8.5px ${GBA_DISPLAY_FONT_FAMILY}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("GAME BOY ADVANCE", width / 2, 14.3);

  // 3. Recessed dark sticker bezel well (`x: 23..233, y: 34..110`)
  const wellX = 23;
  const wellY = 34;
  const wellW = 210;
  const wellH = 76;

  drawRoundedPill(ctx, wellX - 2, wellY - 2, wellW + 4, wellH + 4, 5);
  ctx.fillStyle = "rgba(8, 10, 16, 0.90)";
  ctx.fill();

  ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
  ctx.fillRect(wellX + 4, wellY + wellH + 2.5, wellW - 8, 1.2);

  // 4. Composite the metallic game logo sticker crisply inside the recessed well
  const srcCanvas = new OffscreenCanvas(width, height);
  const sCtx = srcCanvas.getContext("2d");
  if (sCtx) {
    const copy = new Uint8ClampedArray(stickerRgba256x128.length);
    copy.set(stickerRgba256x128);
    sCtx.putImageData(new ImageData(copy, width, height), 0, 0);

    ctx.save();
    drawRoundedPill(ctx, wellX, wellY, wellW, wellH, 4);
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(srcCanvas, 0, 0, width, height, wellX, wellY, wellW, wellH);
    ctx.restore();
  }

  // 5. Centered downward embossed insertion triangle right below the sticker (`y: 114.5..122`)
  const triY = 114.5;
  ctx.beginPath();
  ctx.moveTo(width / 2 - 7.5, triY);
  ctx.lineTo(width / 2 + 7.5, triY);
  ctx.lineTo(width / 2, triY + 7.5);
  ctx.closePath();
  ctx.fillStyle = "rgba(0, 0, 0, 0.56)";
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(width / 2 - 6.5, triY + 1);
  ctx.lineTo(width / 2, triY + 8.2);
  ctx.lineTo(width / 2 + 6.5, triY + 1);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
  ctx.lineWidth = 0.9;
  ctx.stroke();

  return new Uint8ClampedArray(ctx.getImageData(0, 0, width, height).data);
}

/**
 * Renders the 256x64 transparent RGBA4444 camera-facing floating title (`NAME` TXOB)
 * displayed underneath the 3D GBA Cartridge on the Nintendo 3DS top screen:
 *   - 100% transparent background (no boxy pill behind the letters)
 *   - Authentic bold GBA-outlined italic geometric lettering (crisp on Light & Dark 3DS themes)
 *   - Balanced 1- or 2-line auto-sizing that never awkwardly chops or drops long game titles
 */
export function render3dNameStripTexture(title: string): Uint8ClampedArray {
  const width = 256;
  const height = 64;

  if (typeof OffscreenCanvas === "undefined") {
    return new Uint8ClampedArray(width * height * 4);
  }

  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d");
  if (!ctx) return new Uint8ClampedArray(width * height * 4);

  // Strictly transparent background so outlined GBA letters float directly in 3D
  ctx.clearRect(0, 0, width, height);

  const layout = layoutGbaTitle(
    title || "GBA Game",
    width - 30,
    (seg, sz) => {
      ctx.font = `italic 700 ${sz}px ${GBA_DISPLAY_FONT_FAMILY}`;
      return ctx.measureText(seg).width;
    },
    {
      maxSingleSize: 19.5,
      minSingleSize: 17.5,
      maxTwoLineSize: 16.5,
      minTwoLineSize: 10.5,
    }
  );

  ctx.font = `italic 700 ${layout.fontSize}px ${GBA_DISPLAY_FONT_FAMILY}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  if (layout.lines.length === 1) {
    drawGbaOutlinedText(
      ctx,
      layout.lines[0] ?? "",
      width / 2,
      height / 2,
      layout.fontSize,
      layout.scaleX
    );
  } else {
    const halfStep = Math.min(12.5, Math.max(8.5, layout.fontSize * 0.66));
    drawGbaOutlinedText(
      ctx,
      layout.lines[0] ?? "",
      width / 2,
      height / 2 - halfStep,
      layout.fontSize,
      layout.scaleX
    );
    drawGbaOutlinedText(
      ctx,
      layout.lines[1] ?? "",
      width / 2,
      height / 2 + halfStep,
      layout.fontSize,
      layout.scaleX
    );
  }

  return new Uint8ClampedArray(ctx.getImageData(0, 0, width, height).data);
}
