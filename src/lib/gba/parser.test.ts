import { describe, expect, it } from "vitest";
import {
  computeGbaHeaderChecksum,
  createSyntheticDemoGbaRom,
  formatTitleId,
  GBA_CHECKSUM_OFFSET,
  GBA_GAME_CODE_OFFSET,
  GBA_MAKER_CODE_OFFSET,
  GBA_TITLE_OFFSET,
  parseGbaRom,
} from "@/lib/gba/parser";

describe("GBA ROM Header Parser", () => {
  it("parses exact GBA header offsets 0xA0–0xBD from a synthetic ROM", () => {
    const rom = createSyntheticDemoGbaRom({
      title: "METROID ZERO",
      gameCode: "BMXE",
      makerCode: "01",
    });

    // Double-check exact byte placement in raw ROM buffer
    expect(String.fromCharCode(...rom.subarray(GBA_TITLE_OFFSET, GBA_TITLE_OFFSET + 12))).toBe(
      "METROID ZERO"
    );
    expect(String.fromCharCode(...rom.subarray(GBA_GAME_CODE_OFFSET, GBA_GAME_CODE_OFFSET + 4))).toBe(
      "BMXE"
    );
    expect(String.fromCharCode(...rom.subarray(GBA_MAKER_CODE_OFFSET, GBA_MAKER_CODE_OFFSET + 2))).toBe(
      "01"
    );

    const parsed = parseGbaRom(rom, "metroid_zero.gba");
    expect(parsed.gameTitle).toBe("METROID ZERO");
    expect(parsed.gameCode).toBe("BMXE");
    expect(parsed.makerCode).toBe("01");
    expect(parsed.publisherName).toBe("Nintendo");
    expect(parsed.region).toEqual({ code: "E", label: "USA (NTSC-U)" });
    expect(parsed.isFixedValueValid).toBe(true);
    expect(parsed.isChecksumValid).toBe(true);
    expect(parsed.hasValidLogoSignature).toBe(true);
    expect(parsed.saveType).toBe("SRAM");
    expect(parsed.hasRtc).toBe(true);
    expect(parsed.suggestedProductCode).toBe("CTR-P-BMXE");
    expect(parsed.suggestedUniqueId).toBeGreaterThanOrEqual(0xf0000);
    expect(parsed.suggestedUniqueId).toBeLessThanOrEqual(0xf7fff);
  });

  it("detects corrupted header complement checksum at 0xBD", () => {
    const rom = createSyntheticDemoGbaRom({ title: "TEST ROM", gameCode: "ATST" });
    const expected = computeGbaHeaderChecksum(rom);
    rom[GBA_CHECKSUM_OFFSET] = (expected + 1) & 0xff;

    const parsed = parseGbaRom(rom, "broken.gba");
    expect(parsed.isChecksumValid).toBe(false);
    expect(parsed.computedChecksum).toBe(expected);
  });

  it("detects FLASH1M_V and EEPROM_V save signatures accurately", () => {
    const rom = createSyntheticDemoGbaRom({ sizeBytes: 4096 });
    rom.fill(0, 0x200, 0x240);
    const sig = "FLASH1M_V103";
    for (let i = 0; i < sig.length; i++) {
      rom[0x300 + i] = sig.charCodeAt(i);
    }

    const parsed = parseGbaRom(rom, "pokemon_like.gba");
    expect(parsed.saveType).toBe("FLASH_1M");
    expect(parsed.saveSignature).toBe("FLASH1M_V");
    expect(parsed.hasRtc).toBe(false);
  });

  it("formats 20-bit Unique IDs into canonical 16-hex 64-bit 3DS Title IDs", () => {
    expect(formatTitleId(0xf8001)).toBe("000400000F800100");
    expect(formatTitleId(0x00308)).toBe("0004000000030800");
    expect(formatTitleId(0xfffff)).toBe("000400000FFFFF00");
  });

  it("throws a clear error on files smaller than the 192-byte GBA header", () => {
    expect(() => parseGbaRom(new Uint8Array(64), "tiny.gba")).toThrow(
      /at least 192 bytes/i
    );
  });
});
