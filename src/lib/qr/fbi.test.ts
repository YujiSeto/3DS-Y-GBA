import { describe, expect, it } from "vitest";
import { resolveEffectivePalette } from "@/lib/imaging/composer";
import {
  buildCiaFileName,
  buildLocalFbiUrl,
  generateFbiQrSvg,
  validateFbiUrl,
} from "@/lib/qr/fbi";

describe("FBI Local Wi-Fi QR Code & Auto-Cover Palette", () => {
  it("builds clean FBI plain-HTTP LAN URLs and validates warnings", () => {
    const file = buildCiaFileName("CTR-P-BPEE", "Pokemon: Emerald Version");
    expect(file).toBe("CTR_P_BPEE_Pokemon_Emerald_Version.cia");

    const url = buildLocalFbiUrl("192.168.1.42", 8080, file);
    expect(url).toBe(
      "http://192.168.1.42:8080/CTR_P_BPEE_Pokemon_Emerald_Version.cia"
    );
    expect(validateFbiUrl(url)).toEqual({ valid: true });

    expect(validateFbiUrl("https://example.com/a.cia").warning).toMatch(/TLS/i);
    expect(validateFbiUrl("http://localhost:8080/a.cia").warning).toMatch(/LAN IP/i);
    expect(validateFbiUrl("ftp://bad").valid).toBe(false);
  });

  it("generates a high-contrast black-on-white SVG QR code client-side", async () => {
    const svg = await generateFbiQrSvg("http://192.168.1.42:8080/game.cia");
    expect(svg).toContain("<svg");
    expect(svg).toContain('fill="#FFFFFF"');
    expect(svg).toContain('stroke="#000000"');
  });

  it("extracts vibrant dominant palette from cover art in auto-cover mode", () => {
    // Solid emerald green test cover (16x16)
    const emerald = new Uint8ClampedArray(16 * 16 * 4);
    for (let i = 0; i < 16 * 16; i++) {
      emerald[i * 4] = 20;
      emerald[i * 4 + 1] = 205;
      emerald[i * 4 + 2] = 110;
      emerald[i * 4 + 3] = 255;
    }

    const palette = resolveEffectivePalette("auto-cover", {
      width: 16,
      height: 16,
      data: emerald,
    });

    // Extracted accent should be strongly green-dominant
    expect(palette.accent[1]).toBeGreaterThan(palette.accent[0] + 100);
    expect(palette.accent[1]).toBeGreaterThan(palette.accent[2] + 50);
  });
});
