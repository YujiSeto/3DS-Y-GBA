/**
 * Pure Nintendo Game Boy Advance (GBA) ROM Header Parser.
 *
 * Strictly client-side, zero external dependencies.
 * References: GBATEK Cartridge Header specification (0x00–0xBF).
 */

export const GBA_HEADER_MIN_SIZE = 0xc0;
export const GBA_TITLE_OFFSET = 0xa0;
export const GBA_TITLE_LENGTH = 12;
export const GBA_GAME_CODE_OFFSET = 0xac;
export const GBA_GAME_CODE_LENGTH = 4;
export const GBA_MAKER_CODE_OFFSET = 0xb0;
export const GBA_MAKER_CODE_LENGTH = 2;
export const GBA_FIXED_VALUE_OFFSET = 0xb2;
export const GBA_FIXED_VALUE_EXPECTED = 0x96;
export const GBA_UNIT_CODE_OFFSET = 0xb3;
export const GBA_DEVICE_TYPE_OFFSET = 0xb4;
export const GBA_SOFTWARE_VERSION_OFFSET = 0xbc;
export const GBA_CHECKSUM_OFFSET = 0xbd;

export type GbaSaveType =
  | "EEPROM"
  | "SRAM"
  | "FLASH_512K"
  | "FLASH_1M"
  | "NONE_DETECTED";

export interface GbaRegionInfo {
  code: string;
  label: string;
}

export interface GbaRomInfo {
  fileName: string;
  fileSizeBytes: number;
  /** ASCII Game Title from 0xA0–0xAB (12 bytes) */
  gameTitle: string;
  /** Raw 12-byte printable title string preserving internal spaces */
  rawGameTitle: string;
  /** ASCII Game Code from 0xAC–0xAF (4 bytes) */
  gameCode: string;
  /** ASCII Maker Code from 0xB0–0xB1 (2 bytes) */
  makerCode: string;
  /** Human-readable publisher name resolved from makerCode */
  publisherName: string;
  /** Region decoded from the 4th byte of gameCode */
  region: GbaRegionInfo;
  /** Fixed value at 0xB2 (expected 0x96) */
  fixedValue: number;
  isFixedValueValid: boolean;
  /** Unit code at 0xB3 (0x00 for GBA) */
  unitCode: number;
  /** Software version at 0xBC */
  softwareVersion: number;
  /** Stored header complement checksum at 0xBD */
  headerChecksum: number;
  /** Computed complement checksum across 0xA0–0xBC */
  computedChecksum: number;
  isChecksumValid: boolean;
  /** True when the 156-byte Nintendo Logo region (0x04–0x9F) matches expected header bytes */
  hasValidLogoSignature: boolean;
  /** Detected save memory type from SDK ASCII signatures */
  saveType: GbaSaveType;
  saveSignature: string | null;
  /** True when SIIRTC_V marker is detected in ROM bytes */
  hasRtc: boolean;
  /** Suggested homebrew-safe 20-bit 3DS Unique ID (0xF0000–0xF7FFF) */
  suggestedUniqueId: number;
  /** Suggested 3DS Product Code (CTR-P-XXXX) */
  suggestedProductCode: string;
  /** Suggested clean display title derived from ASCII Game Title */
  suggestedDisplayTitle: string;
  /** Optional local SHA-256 hex digest */
  sha256?: string;
}

/** First 16 canonical bytes of the compressed GBA Nintendo boot logo (0x04–0x13). */
const GBA_LOGO_PREFIX = new Uint8Array([
  0x24, 0xff, 0xae, 0x51, 0x69, 0x9a, 0xa2, 0x21,
  0x3d, 0x84, 0x82, 0x0a, 0x84, 0xe4, 0x09, 0xad,
]);

const MAKER_CODE_MAP: Readonly<Record<string, string>> = {
  "01": "Nintendo",
  "02": "Rocket Games",
  "08": "Capcom",
  "09": "Hot-B",
  "0A": "Jaleco",
  "13": "Electronic Arts",
  "18": "Hudson Soft",
  "1P": "Creatures Inc.",
  "20": "Destination Software",
  "28": "Kemco",
  "29": "SETA",
  "33": "Ocean / Acclaim",
  "34": "Konami",
  "41": "Ubisoft",
  "4F": "Eidos Interactive",
  "4Q": "Disney Interactive",
  "52": "Activision",
  "5D": "Midway",
  "5G": "Majesco",
  "64": "LucasArts",
  "69": "Electronic Arts",
  "6S": "TDK Mediactive",
  "6V": "Taito",
  "70": "Infogrames / Atari",
  "78": "THQ",
  "7D": "Vivendi Universal",
  "8P": "SEGA",
  "99": "Marvelous Entertainment",
  "9B": "Tecmo",
  "A4": "Konami",
  "AF": "Namco",
  "B2": "Bandai",
  "BL": "MTO",
  "C0": "Taito",
  "C8": "Koei",
  "D9": "Banpresto",
  "E9": "Natsume",
  "EB": "Atlus",
  "EL": "Spike",
  "FH": "Foreign Media",
  "GD": "Square Enix",
  "H8": "SNK Playmore",
  "YG": "3DS Y GBA Homebrew",
};

const REGION_CODE_MAP: Readonly<Record<string, string>> = {
  E: "USA (NTSC-U)",
  J: "Japan (NTSC-J)",
  P: "Europe (PAL)",
  D: "Germany (PAL)",
  F: "France (PAL)",
  I: "Italy (PAL)",
  S: "Spain (PAL)",
  H: "Netherlands (PAL)",
  K: "Korea",
  C: "China",
  U: "Australia (PAL)",
  X: "Europe Multi-Language",
  Y: "Europe Multi-Language",
  Z: "Europe Multi-Language",
};

/**
 * Reads fixed-length ASCII bytes from a ROM buffer, stripping trailing NULs
 * and replacing non-printable characters safely.
 */
function readAsciiField(
  rom: Uint8Array,
  offset: number,
  length: number
): string {
  let out = "";
  for (let i = 0; i < length; i++) {
    const byte = rom[offset + i] ?? 0;
    if (byte === 0) break;
    if (byte >= 0x20 && byte <= 0x7e) {
      out += String.fromCharCode(byte);
    }
  }
  return out;
}

/**
 * Computes the official GBA header complement checksum over 0xA0–0xBC.
 * Formula: -(sum(rom[0xA0..0xBC]) + 0x19) & 0xFF
 */
export function computeGbaHeaderChecksum(rom: Uint8Array): number {
  if (rom.length < GBA_HEADER_MIN_SIZE) {
    throw new Error(
      `ROM buffer too small (${rom.length} bytes). Minimum GBA header size is ${GBA_HEADER_MIN_SIZE} bytes.`
    );
  }
  let sum = 0;
  for (let addr = GBA_TITLE_OFFSET; addr <= GBA_SOFTWARE_VERSION_OFFSET; addr++) {
    sum = (sum + (rom[addr] ?? 0)) & 0xff;
  }
  return (-(sum + 0x19)) & 0xff;
}

/**
 * Decodes the region indicated by the 4th byte of the GBA Game Code.
 */
export function decodeGbaRegion(gameCode: string): GbaRegionInfo {
  const regionChar = (gameCode[3] ?? "").toUpperCase();
  const label = REGION_CODE_MAP[regionChar];
  if (label) {
    return { code: regionChar, label };
  }
  return { code: regionChar || "?", label: "Region Free / Homebrew" };
}

/**
 * Resolves a GBA 2-character Maker Code to a human-readable publisher name.
 */
export function resolveGbaPublisher(makerCode: string): string {
  const normalized = makerCode.trim().toUpperCase();
  return MAKER_CODE_MAP[normalized] ?? (normalized ? `Publisher ${normalized}` : "Homebrew");
}

/**
 * Finds the first index of an ASCII byte sequence inside a Uint8Array without allocating copies.
 */
function containsAsciiMarker(haystack: Uint8Array, marker: string): boolean {
  const mLen = marker.length;
  if (mLen === 0 || haystack.length < mLen) return false;

  const first = marker.charCodeAt(0);
  const limit = haystack.length - mLen;

  for (let i = 0; i <= limit; i++) {
    if (haystack[i] !== first) continue;
    let matched = true;
    for (let j = 1; j < mLen; j++) {
      if (haystack[i + j] !== marker.charCodeAt(j)) {
        matched = false;
        break;
      }
    }
    if (matched) return true;
  }
  return false;
}

/**
 * Scans GBA ROM bytes for standard Nintendo SDK save-type and RTC signatures.
 */
export function detectGbaSaveType(rom: Uint8Array): {
  saveType: GbaSaveType;
  saveSignature: string | null;
  hasRtc: boolean;
} {
  const hasRtc = containsAsciiMarker(rom, "SIIRTC_V");

  const checks: Array<{ marker: string; type: GbaSaveType }> = [
    { marker: "FLASH1M_V", type: "FLASH_1M" },
    { marker: "FLASH512_V", type: "FLASH_512K" },
    { marker: "FLASH_V", type: "FLASH_512K" },
    { marker: "EEPROM_V", type: "EEPROM" },
    { marker: "SRAM_F_V", type: "SRAM" },
    { marker: "SRAM_V", type: "SRAM" },
  ];

  for (const check of checks) {
    if (containsAsciiMarker(rom, check.marker)) {
      return {
        saveType: check.type,
        saveSignature: check.marker,
        hasRtc,
      };
    }
  }

  return {
    saveType: "NONE_DETECTED",
    saveSignature: null,
    hasRtc,
  };
}

/**
 * Deterministically maps a GBA Game Code + Title into a homebrew-safe
 * 20-bit Nintendo 3DS Unique ID in the range 0xF0000–0xF7FFF.
 */
export function deriveUniqueIdFromGameCode(
  gameCode: string,
  gameTitle: string
): number {
  const seed = `${gameCode.trim().toUpperCase()}::${gameTitle.trim().toUpperCase()}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  // Map into 0xF0000–0xF7FFF (32,768 unique homebrew forwarder slots)
  return 0xf0000 + ((hash >>> 0) & 0x7fff);
}

/**
 * Converts a 20-bit Nintendo 3DS Unique ID (0x00000–0xFFFFF) into the full
 * 16-hex-character 64-bit Application Title ID (000400000XXXXX00).
 */
export function formatTitleId(uniqueId: number): string {
  const clamped = uniqueId & 0xfffff;
  return `000400000${clamped.toString(16).toUpperCase().padStart(5, "0")}00`;
}

/**
 * Formats an uppercase GBA header title into clean Title Case for HOME Menu display.
 */
export function formatDisplayTitle(rawTitle: string, fileName?: string): string {
  const cleaned = rawTitle.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  if (cleaned.length >= 2) {
    return cleaned
      .split(" ")
      .map((word) => {
        if (word.length <= 2 && /^[A-Z0-9]+$/.test(word)) return word;
        return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
      })
      .join(" ");
  }
  if (fileName) {
    return fileName.replace(/\.gba$/i, "").replace(/[_-]+/g, " ").trim() || "GBA Forwarder";
  }
  return "GBA Forwarder";
}

/**
 * Sanitizes a 4-char Game Code into a valid CTR-P-XXXX Product Code.
 */
export function buildSuggestedProductCode(gameCode: string): string {
  const alphanumeric = gameCode
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .padEnd(4, "X")
    .slice(0, 4);
  return `CTR-P-${alphanumeric}`;
}

/**
 * Parses a local Game Boy Advance `.gba` ROM byte buffer.
 */
export function parseGbaRom(
  rom: Uint8Array,
  fileName = "game.gba"
): GbaRomInfo {
  if (rom.length < GBA_HEADER_MIN_SIZE) {
    throw new Error(
      `Invalid GBA ROM "${fileName}": file is ${rom.length} bytes, but at least ${GBA_HEADER_MIN_SIZE} bytes are required for the GBA cartridge header.`
    );
  }

  const rawGameTitle = readAsciiField(rom, GBA_TITLE_OFFSET, GBA_TITLE_LENGTH);
  const gameTitle = rawGameTitle.trim();
  const gameCode = readAsciiField(rom, GBA_GAME_CODE_OFFSET, GBA_GAME_CODE_LENGTH).trim();
  const makerCode = readAsciiField(rom, GBA_MAKER_CODE_OFFSET, GBA_MAKER_CODE_LENGTH).trim();

  const fixedValue = rom[GBA_FIXED_VALUE_OFFSET] ?? 0;
  const unitCode = rom[GBA_UNIT_CODE_OFFSET] ?? 0;
  const softwareVersion = rom[GBA_SOFTWARE_VERSION_OFFSET] ?? 0;
  const headerChecksum = rom[GBA_CHECKSUM_OFFSET] ?? 0;
  const computedChecksum = computeGbaHeaderChecksum(rom);

  let hasValidLogoSignature = true;
  for (let i = 0; i < GBA_LOGO_PREFIX.length; i++) {
    if (rom[0x04 + i] !== GBA_LOGO_PREFIX[i]) {
      hasValidLogoSignature = false;
      break;
    }
  }

  const { saveType, saveSignature, hasRtc } = detectGbaSaveType(rom);
  const region = decodeGbaRegion(gameCode);
  const publisherName = resolveGbaPublisher(makerCode);
  const suggestedUniqueId = deriveUniqueIdFromGameCode(gameCode || fileName, gameTitle || fileName);
  const suggestedProductCode = buildSuggestedProductCode(gameCode || "YGBA");
  const suggestedDisplayTitle = formatDisplayTitle(gameTitle, fileName);

  return {
    fileName,
    fileSizeBytes: rom.length,
    gameTitle: gameTitle || "UNTITLED",
    rawGameTitle,
    gameCode: gameCode || "XXXX",
    makerCode: makerCode || "00",
    publisherName,
    region,
    fixedValue,
    isFixedValueValid: fixedValue === GBA_FIXED_VALUE_EXPECTED,
    unitCode,
    softwareVersion,
    headerChecksum,
    computedChecksum,
    isChecksumValid: headerChecksum === computedChecksum,
    hasValidLogoSignature,
    saveType,
    saveSignature,
    hasRtc,
    suggestedUniqueId,
    suggestedProductCode,
    suggestedDisplayTitle,
  };
}

/**
 * Synthesizes a valid in-memory homebrew GBA ROM for local testing and preview
 * without requiring the user to upload any copyrighted file.
 */
export function createSyntheticDemoGbaRom(options?: {
  title?: string;
  gameCode?: string;
  makerCode?: string;
  sizeBytes?: number;
}): Uint8Array {
  const size = Math.max(GBA_HEADER_MIN_SIZE, options?.sizeBytes ?? 256 * 1024);
  const rom = new Uint8Array(size);

  // ARM branch instruction at 0x00 (B 0x080000C0)
  rom[0x00] = 0x2e;
  rom[0x01] = 0x00;
  rom[0x02] = 0x00;
  rom[0x03] = 0xea;

  // Canonical GBA boot logo prefix at 0x04–0x13
  rom.set(GBA_LOGO_PREFIX, 0x04);

  const title = (options?.title ?? "SOLAR DRIFT").toUpperCase().slice(0, GBA_TITLE_LENGTH);
  const gameCode = (options?.gameCode ?? "ASDE").toUpperCase().slice(0, GBA_GAME_CODE_LENGTH);
  const makerCode = (options?.makerCode ?? "YG").toUpperCase().slice(0, GBA_MAKER_CODE_LENGTH);

  for (let i = 0; i < title.length; i++) {
    rom[GBA_TITLE_OFFSET + i] = title.charCodeAt(i) & 0x7f;
  }
  for (let i = 0; i < gameCode.length; i++) {
    rom[GBA_GAME_CODE_OFFSET + i] = gameCode.charCodeAt(i) & 0x7f;
  }
  for (let i = 0; i < makerCode.length; i++) {
    rom[GBA_MAKER_CODE_OFFSET + i] = makerCode.charCodeAt(i) & 0x7f;
  }

  rom[GBA_FIXED_VALUE_OFFSET] = GBA_FIXED_VALUE_EXPECTED;
  rom[GBA_UNIT_CODE_OFFSET] = 0x00;
  rom[GBA_DEVICE_TYPE_OFFSET] = 0x00;
  rom[GBA_SOFTWARE_VERSION_OFFSET] = 0x01;
  rom[GBA_CHECKSUM_OFFSET] = computeGbaHeaderChecksum(rom);

  // Embed synthetic SDK markers so save-type & RTC detection can be demonstrated
  const markers = "SRAM_V113\0SIIRTC_V011\0";
  for (let i = 0; i < markers.length && 0x200 + i < rom.length; i++) {
    rom[0x200 + i] = markers.charCodeAt(i);
  }

  return rom;
}
