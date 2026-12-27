/**
 * Pure Nintendo 3DS CGFX (`cartridge3d.cgfx`) Runtime TXOB Texture Patcher.
 *
 * Patches PICA200 8x8 Morton/Z-order swizzled textures (RGB565 and RGBA4444,
 * stored bottom-row-first per pycgfx) directly inside an animated 3D `.cgfx`
 * banner template before passing `-ci cartridge3d.cgfx` into `bannertool.wasm`.
 */

import { PICA200_TILE_ORDER } from "@/lib/smdh/encoder";

export const CGFX_FORMAT_RGB565 = 3;
export const CGFX_FORMAT_RGBA4444 = 4;

const BAYER_4X4: readonly (readonly number[])[] = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

export interface TxobLocation {
  txobOffset: number;
  dataOffset: number;
  width: number;
  height: number;
  format: number;
  byteSize: number;
}

export interface Cartridge3dTextures {
  /** 256x128 RGBA8888 front GBA cartridge sticker artwork */
  label256x128: Uint8ClampedArray;
  /** 256x64 RGBA8888 transparent camera-facing floating title strip */
  name256x64: Uint8ClampedArray;
  /** Main cartridge plastic shell RGB color (16x16 BODY TXOB) */
  shellRgb: [number, number, number];
  /** Top overhanging GBA shoulder lip & rim RGB color (8x8 LIP TXOB) */
  lipRgb: [number, number, number];
}

/**
 * Locates a PICA200 `TXOB` texture entry inside an uncompressed `.cgfx` buffer
 * by its exact (width, height) dimensions.
 */
export function findTxobBySize(
  cgfx: Uint8Array,
  width: number,
  height: number
): TxobLocation | null {
  const view = new DataView(cgfx.buffer, cgfx.byteOffset, cgfx.byteLength);
  const expectedBytes = width * height * 2;

  for (let i = 0; i + 0x48 <= cgfx.length; i += 4) {
    if (
      cgfx[i] !== 0x54 || // 'T'
      cgfx[i + 1] !== 0x58 || // 'X'
      cgfx[i + 2] !== 0x4f || // 'O'
      cgfx[i + 3] !== 0x42 // 'B'
    ) {
      continue;
    }

    const h = view.getUint32(i + 0x14, true);
    const w = view.getUint32(i + 0x18, true);
    const fmt = view.getUint32(i + 0x30, true);
    const size = view.getUint32(i + 0x40, true);

    if (
      w === width &&
      h === height &&
      (fmt === CGFX_FORMAT_RGB565 || fmt === CGFX_FORMAT_RGBA4444) &&
      size === expectedBytes
    ) {
      const relOffset = view.getInt32(i + 0x44, true);
      const dataOffset = i + 0x44 + relOffset;
      if (dataOffset >= i && dataOffset + expectedBytes <= cgfx.length) {
        return {
          txobOffset: i,
          dataOffset,
          width: w,
          height: h,
          format: fmt,
          byteSize: size,
        };
      }
    }
  }

  return null;
}

/**
 * Encodes linear RGBA8888 pixels into PICA200 8x8 Morton-tiled RGB565 LE
 * (bottom-row-first when `flipY` is true, matching `pycgfx` CGFX UV layout).
 */
export function encodeCgfxRgb565(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  flipY = true
): Uint8Array {
  const out = new Uint8Array(width * height * 2);
  let cursor = 0;

  for (let tileY = 0; tileY < height; tileY += 8) {
    for (let tileX = 0; tileX < width; tileX += 8) {
      for (let i = 0; i < 64; i++) {
        const localPos = PICA200_TILE_ORDER[i] ?? 0;
        const x = tileX + (localPos & 7);
        const y = tileY + (localPos >> 3);
        const srcY = flipY ? height - 1 - y : y;
        const pIdx = (srcY * width + x) * 4;
        const d = BAYER_4X4[y & 3]?.[x & 3] ?? 0;

        const r = Math.min(31, Math.floor(((rgba[pIdx] ?? 0) * 31 + d * 16) / 255));
        const g = Math.min(63, Math.floor(((rgba[pIdx + 1] ?? 0) * 63 + d * 16) / 255));
        const b = Math.min(31, Math.floor(((rgba[pIdx + 2] ?? 0) * 31 + d * 16) / 255));
        const packed = (r << 11) | (g << 5) | b;

        out[cursor++] = packed & 0xff;
        out[cursor++] = (packed >> 8) & 0xff;
      }
    }
  }

  return out;
}

/**
 * Encodes linear RGBA8888 pixels into PICA200 8x8 Morton-tiled RGBA4444 LE
 * (with ordered Bayer dithering and bottom-row-first `flipY` for `pycgfx`).
 */
export function encodeCgfxRgba4444(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  flipY = true
): Uint8Array {
  const out = new Uint8Array(width * height * 2);
  let cursor = 0;

  for (let tileY = 0; tileY < height; tileY += 8) {
    for (let tileX = 0; tileX < width; tileX += 8) {
      for (let i = 0; i < 64; i++) {
        const localPos = PICA200_TILE_ORDER[i] ?? 0;
        const x = tileX + (localPos & 7);
        const y = tileY + (localPos >> 3);
        const srcY = flipY ? height - 1 - y : y;
        const pIdx = (srcY * width + x) * 4;
        const d = BAYER_4X4[y & 3]?.[x & 3] ?? 0;

        const r = Math.min(15, Math.floor(((rgba[pIdx] ?? 0) * 15 + d * 16) / 255));
        const g = Math.min(15, Math.floor(((rgba[pIdx + 1] ?? 0) * 15 + d * 16) / 255));
        const b = Math.min(15, Math.floor(((rgba[pIdx + 2] ?? 0) * 15 + d * 16) / 255));
        const a = Math.min(15, Math.floor(((rgba[pIdx + 3] ?? 0) * 15 + 127) / 255));
        const packed = (r << 12) | (g << 8) | (b << 4) | a;

        out[cursor++] = packed & 0xff;
        out[cursor++] = (packed >> 8) & 0xff;
      }
    }
  }

  return out;
}

function makeSolidRgba(
  width: number,
  height: number,
  rgb: [number, number, number]
): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = rgb[0];
    data[i * 4 + 1] = rgb[1];
    data[i * 4 + 2] = rgb[2];
    data[i * 4 + 3] = 255;
  }
  return data;
}

function writeTxobTexture(
  cgfx: Uint8Array,
  loc: TxobLocation,
  rgba: Uint8ClampedArray
): void {
  const encoded =
    loc.format === CGFX_FORMAT_RGB565
      ? encodeCgfxRgb565(rgba, loc.width, loc.height, true)
      : encodeCgfxRgba4444(rgba, loc.width, loc.height, true);
  cgfx.set(encoded, loc.dataOffset);
}

/**
 * Patches all 4 PICA200 textures inside `cartridge3d.cgfx` (LABEL, NAME, BODY, LIP)
 * returning a fresh CGFX byte array ready for `bannertool makebanner -ci`.
 */
export function patchCartridge3dCgfx(
  templateCgfx: Uint8Array,
  textures: Cartridge3dTextures
): Uint8Array {
  const out = new Uint8Array(templateCgfx.byteLength);
  out.set(templateCgfx);

  const labelLoc = findTxobBySize(out, 256, 128);
  if (!labelLoc) {
    throw new Error("cartridge3d.cgfx is missing the 256x128 LABEL TXOB.");
  }
  writeTxobTexture(out, labelLoc, textures.label256x128);

  const nameLoc = findTxobBySize(out, 256, 64);
  if (!nameLoc) {
    throw new Error("cartridge3d.cgfx is missing the 256x64 NAME TXOB.");
  }
  writeTxobTexture(out, nameLoc, textures.name256x64);

  const bodyLoc = findTxobBySize(out, 16, 16);
  if (bodyLoc) {
    writeTxobTexture(out, bodyLoc, makeSolidRgba(16, 16, textures.shellRgb));
  }

  const lipLoc = findTxobBySize(out, 8, 8);
  if (lipLoc) {
    writeTxobTexture(out, lipLoc, makeSolidRgba(8, 8, textures.lipRgb));
  }

  return out;
}
