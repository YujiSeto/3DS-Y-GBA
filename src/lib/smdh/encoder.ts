/**
 * Pure Nintendo 3DS SMDH (`icon.bin`) Binary Encoder & Decoder.
 *
 * Exact specification compliance:
 * - Fixed total size: 0x36C0 bytes (14,016 bytes)
 * - Magic: "SMDH" at 0x0000
 * - 16 localized title blocks (0x0008–0x2007), UTF-16LE encoded
 * - Application Settings (0x2008–0x2037) + 8-byte reserved padding (0x2038–0x203F)
 * - Small Icon 24x24 at 0x2040 (0x480 bytes): RGB565 LE + 8x8 Morton/Z-order tiles
 * - Large Icon 48x48 at 0x24C0 (0x1200 bytes): RGB565 LE + 8x8 Morton/Z-order tiles
 */

export const SMDH_TOTAL_SIZE = 0x36c0; // 14,016 bytes
export const SMDH_MAGIC = "SMDH";
export const SMDH_TITLES_OFFSET = 0x0008;
export const SMDH_TITLE_ENTRY_SIZE = 0x0200; // 512 bytes
export const SMDH_TITLE_SLOTS = 16;
export const SMDH_SHORT_DESC_BYTES = 0x0080; // 64 UTF-16LE code units
export const SMDH_LONG_DESC_BYTES = 0x0100; // 128 UTF-16LE code units
export const SMDH_PUBLISHER_BYTES = 0x0080; // 64 UTF-16LE code units
export const SMDH_SETTINGS_OFFSET = 0x2008;
export const SMDH_SMALL_ICON_OFFSET = 0x2040;
export const SMDH_SMALL_ICON_SIZE = 0x0480; // 24 * 24 * 2 = 1,152 bytes
export const SMDH_LARGE_ICON_OFFSET = 0x24c0;
export const SMDH_LARGE_ICON_SIZE = 0x1200; // 48 * 48 * 2 = 4,608 bytes

export const SMDH_REGION_FLAGS = {
  JAPAN: 0x00000001,
  NORTH_AMERICA: 0x00000002,
  EUROPE: 0x00000004,
  AUSTRALIA: 0x00000008,
  CHINA: 0x00000010,
  KOREA: 0x00000020,
  TAIWAN: 0x00000040,
  REGION_FREE: 0x7fffffff,
} as const;

export const SMDH_APP_FLAGS = {
  VISIBLE: 0x00000001,
  AUTO_BOOT: 0x00000002,
  ALLOW_3D: 0x00000004,
  REQUIRE_EULA: 0x00000008,
  AUTO_SAVE_ON_EXIT: 0x00000010,
  EXTENDED_BANNER: 0x00000020,
  REGION_RATING_REQUIRED: 0x00000040,
  USES_SAVE_DATA: 0x00000080,
  RECORD_USAGE: 0x00000100,
  DISABLE_SAVE_BACKUP: 0x00000400,
  NEW_3DS_EXCLUSIVE: 0x00001000,
} as const;

export const SMDH_LANGUAGE_NAMES = [
  "Japanese",
  "English",
  "French",
  "German",
  "Italian",
  "Spanish",
  "Simplified Chinese",
  "Korean",
  "Dutch",
  "Portuguese",
  "Russian",
  "Traditional Chinese",
  "Reserved 12",
  "Reserved 13",
  "Reserved 14",
  "Reserved 15",
] as const;

/**
 * Canonical PICA200 8x8 Morton (Z-order) tile lookup table.
 * For linear output pixel index `i` in [0..63], `PICA200_TILE_ORDER[i]` yields
 * `localY * 8 + localX` within the 8x8 pixel block.
 */
export const PICA200_TILE_ORDER: readonly number[] = [
  0, 1, 8, 9, 2, 3, 10, 11,
  16, 17, 24, 25, 18, 19, 26, 27,
  4, 5, 12, 13, 6, 7, 14, 15,
  20, 21, 28, 29, 22, 23, 30, 31,
  32, 33, 40, 41, 34, 35, 42, 43,
  48, 49, 56, 57, 50, 51, 58, 59,
  36, 37, 44, 45, 38, 39, 46, 47,
  52, 53, 60, 61, 54, 55, 62, 63,
] as const;

export interface SmdhTitleEntry {
  shortTitle: string;
  longTitle: string;
  publisher: string;
}

export interface SmdhSettingsInput {
  regionLockout?: number;
  flags?: number;
  matchMakerId?: number;
  matchMakerBitId?: bigint;
  eulaVersionMinor?: number;
  eulaVersionMajor?: number;
  optimalAnimDefaultFrame?: number;
  cecId?: number;
}

export interface SmdhBuildInput {
  shortTitle: string;
  longTitle: string;
  publisher: string;
  /** Optional per-language title overrides keyed by slot index 0..15 */
  localizedOverrides?: Partial<Record<number, Partial<SmdhTitleEntry>>>;
  settings?: SmdhSettingsInput;
  /** 24x24 RGBA8888 pixel buffer (24 * 24 * 4 = 2,304 bytes) */
  smallIconRgba: Uint8ClampedArray;
  /** 48x48 RGBA8888 pixel buffer (48 * 48 * 4 = 9,216 bytes) */
  largeIconRgba: Uint8ClampedArray;
  /** Background color hex used when compositing translucent pixels into opaque RGB565 */
  backgroundHex?: string;
  /** Enables Floyd-Steinberg error diffusion prior to RGB565 quantization */
  dither?: boolean;
}

export interface DecodedSmdh {
  magic: string;
  version: number;
  byteLength: number;
  titles: SmdhTitleEntry[];
  settings: {
    regionLockout: number;
    flags: number;
    matchMakerId: number;
    eulaVersionMinor: number;
    eulaVersionMajor: number;
    optimalAnimDefaultFrame: number;
    cecId: number;
  };
  smallIconRgba: Uint8ClampedArray;
  largeIconRgba: Uint8ClampedArray;
}

/**
 * Bit-deinterleaving helper converting a Morton Z-order index [0..63] to (x, y) inside an 8x8 tile.
 */
export function mortonIndexToXY(index: number): { x: number; y: number } {
  const x = (index & 0x01) | ((index & 0x04) >> 1) | ((index & 0x10) >> 2);
  const y = ((index & 0x02) >> 1) | ((index & 0x08) >> 2) | ((index & 0x20) >> 3);
  return { x, y };
}

/**
 * Bit-interleaving helper converting (x, y) inside an 8x8 tile into its Morton Z-order index [0..63].
 */
export function xyToMortonIndex(x: number, y: number): number {
  const bx = x & 0x07;
  const by = y & 0x07;
  return (
    (bx & 1) |
    ((by & 1) << 1) |
    ((bx & 2) << 1) |
    ((by & 2) << 2) |
    ((bx & 4) << 2) |
    ((by & 4) << 3)
  );
}

/**
 * Packs 8-bit RGB channels into 16-bit RGB565.
 */
export function rgb888ToRgb565(r: number, g: number, b: number): number {
  const r5 = (Math.max(0, Math.min(255, Math.round(r))) >> 3) & 0x1f;
  const g6 = (Math.max(0, Math.min(255, Math.round(g))) >> 2) & 0x3f;
  const b5 = (Math.max(0, Math.min(255, Math.round(b))) >> 3) & 0x1f;
  return (r5 << 11) | (g6 << 5) | b5;
}

/**
 * Unpacks 16-bit RGB565 back to 8-bit RGB channels with full-range bit replication.
 */
export function rgb565ToRgb888(pixel565: number): [number, number, number] {
  const r5 = (pixel565 >> 11) & 0x1f;
  const g6 = (pixel565 >> 5) & 0x3f;
  const b5 = pixel565 & 0x1f;
  const r = (r5 << 3) | (r5 >> 2);
  const g = (g6 << 2) | (g6 >> 4);
  const b = (b5 << 3) | (b5 >> 2);
  return [r, g, b];
}

function parseHexColor(hex: string): [number, number, number] {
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

/**
 * Converts a linear RGBA8888 image into PICA200 native RGB565 LE 8x8 Morton-tiled bytes.
 */
export function encodePica200Rgb565Tiles(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options?: { backgroundHex?: string; dither?: boolean }
): Uint8Array {
  if (width % 8 !== 0 || height % 8 !== 0) {
    throw new Error(`PICA200 tiled icons must have dimensions divisible by 8 (got ${width}x${height}).`);
  }
  if (rgba.length !== width * height * 4) {
    throw new Error(
      `Expected RGBA buffer of length ${width * height * 4} for ${width}x${height} icon, got ${rgba.length}.`
    );
  }

  const [bgR, bgG, bgB] = parseHexColor(options?.backgroundHex ?? "#10131C");
  const dither = options?.dither ?? false;

  // Composite onto opaque background into float RGB scratch buffer (for optional dithering)
  const rgb = new Float32Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    const srcIdx = i * 4;
    const dstIdx = i * 3;
    const alpha = (rgba[srcIdx + 3] ?? 255) / 255;
    const invAlpha = 1 - alpha;
    rgb[dstIdx] = (rgba[srcIdx] ?? 0) * alpha + bgR * invAlpha;
    rgb[dstIdx + 1] = (rgba[srcIdx + 1] ?? 0) * alpha + bgG * invAlpha;
    rgb[dstIdx + 2] = (rgba[srcIdx + 2] ?? 0) * alpha + bgB * invAlpha;
  }

  // Quantize to linear RGB565 values first (allowing Floyd-Steinberg error diffusion in 2D image space)
  const linear565 = new Uint16Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const pIdx = idx * 3;
      const oldR = rgb[pIdx] ?? 0;
      const oldG = rgb[pIdx + 1] ?? 0;
      const oldB = rgb[pIdx + 2] ?? 0;

      const packed = rgb888ToRgb565(oldR, oldG, oldB);
      linear565[idx] = packed;

      if (dither) {
        const [newR, newG, newB] = rgb565ToRgb888(packed);
        const errR = oldR - newR;
        const errG = oldG - newG;
        const errB = oldB - newB;

        const spread = (nx: number, ny: number, factor: number) => {
          if (nx < 0 || nx >= width || ny < 0 || ny >= height) return;
          const nIdx = (ny * width + nx) * 3;
          rgb[nIdx] = (rgb[nIdx] ?? 0) + errR * factor;
          rgb[nIdx + 1] = (rgb[nIdx + 1] ?? 0) + errG * factor;
          rgb[nIdx + 2] = (rgb[nIdx + 2] ?? 0) + errB * factor;
        };

        spread(x + 1, y, 7 / 16);
        spread(x - 1, y + 1, 3 / 16);
        spread(x, y + 1, 5 / 16);
        spread(x + 1, y + 1, 1 / 16);
      }
    }
  }

  // Swizzle linear RGB565 pixels into 8x8 Morton/Z-order tiles (little-endian uint16)
  const output = new Uint8Array(width * height * 2);
  let outByteOffset = 0;

  for (let tileY = 0; tileY < height; tileY += 8) {
    for (let tileX = 0; tileX < width; tileX += 8) {
      for (let i = 0; i < 64; i++) {
        const localPos = PICA200_TILE_ORDER[i] ?? 0;
        const localX = localPos & 7;
        const localY = localPos >> 3;
        const srcX = tileX + localX;
        const srcY = tileY + localY;
        const pixel565 = linear565[srcY * width + srcX] ?? 0;

        output[outByteOffset++] = pixel565 & 0xff;
        output[outByteOffset++] = (pixel565 >> 8) & 0xff;
      }
    }
  }

  return output;
}

/**
 * Decodes PICA200 RGB565 LE 8x8 Morton-tiled bytes back into a linear RGBA8888 pixel buffer.
 */
export function decodePica200Rgb565Tiles(
  swizzled: Uint8Array,
  width: number,
  height: number
): Uint8ClampedArray {
  if (width % 8 !== 0 || height % 8 !== 0) {
    throw new Error(`Dimensions must be divisible by 8 (got ${width}x${height}).`);
  }
  const expectedBytes = width * height * 2;
  if (swizzled.length !== expectedBytes) {
    throw new Error(`Expected ${expectedBytes} swizzled bytes for ${width}x${height}, got ${swizzled.length}.`);
  }

  const rgba = new Uint8ClampedArray(width * height * 4);
  let inByteOffset = 0;

  for (let tileY = 0; tileY < height; tileY += 8) {
    for (let tileX = 0; tileX < width; tileX += 8) {
      for (let i = 0; i < 64; i++) {
        const lo = swizzled[inByteOffset++] ?? 0;
        const hi = swizzled[inByteOffset++] ?? 0;
        const pixel565 = lo | (hi << 8);
        const [r, g, b] = rgb565ToRgb888(pixel565);

        const localPos = PICA200_TILE_ORDER[i] ?? 0;
        const localX = localPos & 7;
        const localY = localPos >> 3;
        const dstX = tileX + localX;
        const dstY = tileY + localY;
        const dstIdx = (dstY * width + dstX) * 4;

        rgba[dstIdx] = r;
        rgba[dstIdx + 1] = g;
        rgba[dstIdx + 2] = b;
        rgba[dstIdx + 3] = 255;
      }
    }
  }

  return rgba;
}

/**
 * Writes a JavaScript string into a fixed-length UTF-16LE buffer region,
 * truncating safely and NUL-padding remaining bytes.
 */
function writeUtf16LeField(
  view: DataView,
  byteOffset: number,
  maxBytes: number,
  value: string
): void {
  const maxCodeUnits = Math.floor(maxBytes / 2);
  // Reserve the final code unit as NUL terminator when truncating long strings
  const maxChars = Math.max(0, maxCodeUnits - 1);
  const len = Math.min(value.length, maxChars);

  for (let i = 0; i < len; i++) {
    view.setUint16(byteOffset + i * 2, value.charCodeAt(i), true);
  }
  for (let i = len; i < maxCodeUnits; i++) {
    view.setUint16(byteOffset + i * 2, 0, true);
  }
}

/**
 * Reads a NUL-terminated UTF-16LE string from a fixed-length SMDH field.
 */
function readUtf16LeField(
  view: DataView,
  byteOffset: number,
  maxBytes: number
): string {
  const maxCodeUnits = Math.floor(maxBytes / 2);
  const codes: number[] = [];
  for (let i = 0; i < maxCodeUnits; i++) {
    const unit = view.getUint16(byteOffset + i * 2, true);
    if (unit === 0) break;
    codes.push(unit);
  }
  return String.fromCharCode(...codes);
}

/**
 * Encodes a complete, hardware-accurate 0x36C0-byte (14,016-byte) Nintendo 3DS SMDH (`icon.bin`).
 */
export function encodeSmdh(input: SmdhBuildInput): Uint8Array {
  const buffer = new ArrayBuffer(SMDH_TOTAL_SIZE);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  // 0x0000–0x0003: Magic "SMDH"
  bytes[0] = 0x53; // 'S'
  bytes[1] = 0x4d; // 'M'
  bytes[2] = 0x44; // 'D'
  bytes[3] = 0x48; // 'H'

  // 0x0004–0x0005: Version = 0x0000
  view.setUint16(0x0004, 0x0000, true);
  // 0x0006–0x0007: Reserved = 0x0000
  view.setUint16(0x0006, 0x0000, true);

  // 0x0008–0x2007: 16 Localized Application Title structures (512 bytes each)
  for (let slot = 0; slot < SMDH_TITLE_SLOTS; slot++) {
    const entryOffset = SMDH_TITLES_OFFSET + slot * SMDH_TITLE_ENTRY_SIZE;
    const override = input.localizedOverrides?.[slot];
    const shortTitle = override?.shortTitle ?? input.shortTitle;
    const longTitle = override?.longTitle ?? input.longTitle;
    const publisher = override?.publisher ?? input.publisher;

    writeUtf16LeField(view, entryOffset + 0x000, SMDH_SHORT_DESC_BYTES, shortTitle);
    writeUtf16LeField(view, entryOffset + 0x080, SMDH_LONG_DESC_BYTES, longTitle);
    writeUtf16LeField(view, entryOffset + 0x180, SMDH_PUBLISHER_BYTES, publisher);
  }

  // 0x2008–0x2037: Application Settings (48 bytes)
  const settings = input.settings ?? {};
  // 0x2008–0x2017: 16 bytes game ratings (0x00 = unrated / homebrew)
  // 0x2018–0x201B: Region Lockout (default: Region Free 0x7FFFFFFF)
  view.setUint32(
    SMDH_SETTINGS_OFFSET + 0x10,
    settings.regionLockout ?? SMDH_REGION_FLAGS.REGION_FREE,
    true
  );
  // 0x201C–0x201F: Match Maker ID
  view.setUint32(SMDH_SETTINGS_OFFSET + 0x14, settings.matchMakerId ?? 0, true);
  // 0x2020–0x2027: Match Maker BIT ID (uint64 LE)
  const bitId = settings.matchMakerBitId ?? BigInt(0);
  view.setUint32(SMDH_SETTINGS_OFFSET + 0x18, Number(bitId & BigInt(0xffffffff)), true);
  view.setUint32(
    SMDH_SETTINGS_OFFSET + 0x1c,
    Number((bitId >> BigInt(32)) & BigInt(0xffffffff)),
    true
  );
  // 0x2028–0x202B: Application Flags (default: Visible + Record Usage)
  view.setUint32(
    SMDH_SETTINGS_OFFSET + 0x20,
    settings.flags ?? (SMDH_APP_FLAGS.VISIBLE | SMDH_APP_FLAGS.RECORD_USAGE),
    true
  );
  // 0x202C–0x202D: EULA Version (minor, major)
  bytes[SMDH_SETTINGS_OFFSET + 0x24] = (settings.eulaVersionMinor ?? 0) & 0xff;
  bytes[SMDH_SETTINGS_OFFSET + 0x25] = (settings.eulaVersionMajor ?? 0) & 0xff;
  // 0x202E–0x202F: Reserved (0x0000)
  view.setUint16(SMDH_SETTINGS_OFFSET + 0x26, 0, true);
  // 0x2030–0x2033: Optimal Animation Default Frame (float32 LE)
  view.setFloat32(
    SMDH_SETTINGS_OFFSET + 0x28,
    settings.optimalAnimDefaultFrame ?? 0,
    true
  );
  // 0x2034–0x2037: CEC (StreetPass) ID
  view.setUint32(SMDH_SETTINGS_OFFSET + 0x2c, settings.cecId ?? 0, true);

  // 0x2038–0x203F: Reserved (8 zero bytes, already initialized to 0)

  // 0x2040–0x24BF: Small Icon 24x24 (0x480 bytes)
  const smallSwizzled = encodePica200Rgb565Tiles(input.smallIconRgba, 24, 24, {
    backgroundHex: input.backgroundHex,
    dither: input.dither,
  });
  bytes.set(smallSwizzled, SMDH_SMALL_ICON_OFFSET);

  // 0x24C0–0x36BF: Large Icon 48x48 (0x1200 bytes)
  const largeSwizzled = encodePica200Rgb565Tiles(input.largeIconRgba, 48, 48, {
    backgroundHex: input.backgroundHex,
    dither: input.dither,
  });
  bytes.set(largeSwizzled, SMDH_LARGE_ICON_OFFSET);

  return bytes;
}

/**
 * Decodes and validates a 0x36C0-byte Nintendo 3DS SMDH (`icon.bin`) file,
 * unswizzling both 24x24 and 48x48 PICA200 RGB565 icons back into RGBA8888.
 */
export function decodeSmdh(bytes: Uint8Array): DecodedSmdh {
  if (bytes.length !== SMDH_TOTAL_SIZE) {
    throw new Error(
      `Invalid SMDH size: expected 0x${SMDH_TOTAL_SIZE.toString(16).toUpperCase()} (${SMDH_TOTAL_SIZE}) bytes, got ${bytes.length}.`
    );
  }

  const magic = String.fromCharCode(
    bytes[0] ?? 0,
    bytes[1] ?? 0,
    bytes[2] ?? 0,
    bytes[3] ?? 0
  );
  if (magic !== SMDH_MAGIC) {
    throw new Error(`Invalid SMDH magic: expected "SMDH", got "${magic}".`);
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = view.getUint16(0x0004, true);

  const titles: SmdhTitleEntry[] = [];
  for (let slot = 0; slot < SMDH_TITLE_SLOTS; slot++) {
    const entryOffset = SMDH_TITLES_OFFSET + slot * SMDH_TITLE_ENTRY_SIZE;
    titles.push({
      shortTitle: readUtf16LeField(view, entryOffset + 0x000, SMDH_SHORT_DESC_BYTES),
      longTitle: readUtf16LeField(view, entryOffset + 0x080, SMDH_LONG_DESC_BYTES),
      publisher: readUtf16LeField(view, entryOffset + 0x180, SMDH_PUBLISHER_BYTES),
    });
  }

  const settings = {
    regionLockout: view.getUint32(SMDH_SETTINGS_OFFSET + 0x10, true),
    flags: view.getUint32(SMDH_SETTINGS_OFFSET + 0x20, true),
    matchMakerId: view.getUint32(SMDH_SETTINGS_OFFSET + 0x14, true),
    eulaVersionMinor: bytes[SMDH_SETTINGS_OFFSET + 0x24] ?? 0,
    eulaVersionMajor: bytes[SMDH_SETTINGS_OFFSET + 0x25] ?? 0,
    optimalAnimDefaultFrame: view.getFloat32(SMDH_SETTINGS_OFFSET + 0x28, true),
    cecId: view.getUint32(SMDH_SETTINGS_OFFSET + 0x2c, true),
  };

  const smallIconSlice = bytes.subarray(
    SMDH_SMALL_ICON_OFFSET,
    SMDH_SMALL_ICON_OFFSET + SMDH_SMALL_ICON_SIZE
  );
  const largeIconSlice = bytes.subarray(
    SMDH_LARGE_ICON_OFFSET,
    SMDH_LARGE_ICON_OFFSET + SMDH_LARGE_ICON_SIZE
  );

  return {
    magic,
    version,
    byteLength: bytes.length,
    titles,
    settings,
    smallIconRgba: decodePica200Rgb565Tiles(smallIconSlice, 24, 24),
    largeIconRgba: decodePica200Rgb565Tiles(largeIconSlice, 48, 48),
  };
}

/**
 * Formats a clean classic hex + ASCII dump slice for binary inspection in the UI.
 */
export function formatHexDump(
  bytes: Uint8Array,
  startOffset = 0,
  length = 128
): string {
  const safeStart = Math.max(0, Math.min(bytes.length, startOffset));
  const safeEnd = Math.min(bytes.length, safeStart + length);
  const lines: string[] = [];

  for (let addr = safeStart; addr < safeEnd; addr += 16) {
    const rowEnd = Math.min(safeEnd, addr + 16);
    const hexParts: string[] = [];
    let ascii = "";

    for (let i = addr; i < addr + 16; i++) {
      if (i < rowEnd) {
        const b = bytes[i] ?? 0;
        hexParts.push(b.toString(16).toUpperCase().padStart(2, "0"));
        ascii += b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : ".";
      } else {
        hexParts.push("  ");
        ascii += " ";
      }
    }

    const offsetHex = addr.toString(16).toUpperCase().padStart(4, "0");
    lines.push(
      `0x${offsetHex}  ${hexParts.slice(0, 8).join(" ")}  ${hexParts.slice(8).join(" ")}  |${ascii}|`
    );
  }

  return lines.join("\n");
}
