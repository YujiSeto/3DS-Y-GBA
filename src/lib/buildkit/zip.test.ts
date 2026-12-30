import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { inspectWavBuffer, synthesizeBannerWav } from "@/lib/audio/wav";
import { buildForwarderKitZip } from "@/lib/buildkit/zip";
import { generateForwarderRomFsFiles } from "@/lib/forwarder/config";
import { createSyntheticDemoGbaRom, formatTitleId, parseGbaRom } from "@/lib/gba/parser";
import { compose3dsBanner, compose3dsIcons } from "@/lib/imaging/composer";
import { encodeRgbaToPng } from "@/lib/imaging/png";
import { generateRsf, validateRsfConfig } from "@/lib/rsf/generator";
import { encodeSmdh, SMDH_TOTAL_SIZE } from "@/lib/smdh/encoder";
import {
  resolveStandaloneRomFsStage,
  resolveTargetElfName,
} from "@/lib/wasm/pipeline";

describe("RSF, PNG, WAV, and Build Kit ZIP Pipeline", () => {
  it("generates a valid makerom RSF and catches invalid identity inputs", () => {
    const invalid = validateRsfConfig({
      title: "",
      companyCode: "INVALID",
      productCode: "BAD",
      uniqueId: 0x1fffff,
      systemMode: "64MB",
      systemModeExt: "124MB",
      saveDataSize: "0K",
    });
    expect(invalid.valid).toBe(false);
    expect(invalid.errors.length).toBeGreaterThanOrEqual(4);

    const rsf = generateRsf({
      title: "Solar Drift",
      companyCode: "YG",
      productCode: "CTR-P-ASDE",
      uniqueId: 0xf1234,
      systemMode: "64MB",
      systemModeExt: "124MB",
      saveDataSize: "0K",
      enableNew3dsSpeedup: true,
    });

    expect(rsf).toContain('ProductCode             : "CTR-P-ASDE"');
    expect(rsf).toContain("UniqueId                : 0xF1234");
    expect(rsf).toContain("- DirectSdmc");
    expect(rsf).toContain("- dsp::DSP");
    expect(rsf).toContain("- mcu::HWC");
    expect(rsf).toContain("- cam:u");
    expect(rsf).toContain("ControlProcessMemory  : 112");
    expect(rsf).toContain("CpuSpeed                : 804MHz");
  });

  it("resolves distinct standalone ELF and RomFS boot staging for gpSP and mGBA", () => {
    expect(resolveTargetElfName("standalone", "gpsp")).toBe("gpsp_standalone.elf");
    expect(resolveTargetElfName("standalone", "mgba")).toBe("mgba_standalone.elf");
    expect(resolveTargetElfName("forwarder", "gpsp")).toBe("forwarder_gpsp.elf");
    expect(resolveTargetElfName("forwarder", "mgba")).toBe("forwarder_mgba.elf");

    const romFs = generateForwarderRomFsFiles(
      {
        packagingMode: "standalone",
        core: "mgba",
        sdRomPath: "sdmc:/roms/gba/beyblade.gba",
        biosPath: "sdmc:/retroarch/cores/system/gba_bios.bin",
        saveDirectory: "sdmc:/roms/gba/saves",
        scalingMode: "fit-3-2",
        enableDynarec: true,
        audioSync: true,
        enableRewind: false,
        fastForwardRatio: 0,
        enableRtc: true,
        showFps: false,
      },
      {
        gameTitle: "Beyblade G-Revolution",
        gameCode: "BBGE",
        titleId: "000400000F123400",
      }
    );

    const gpspStage = resolveStandaloneRomFsStage("gpsp", romFs);
    expect(gpspStage).toEqual({ romRelativePath: "romfs/game.gba" });

    const mgbaStage = resolveStandaloneRomFsStage("mgba", romFs);
    expect(mgbaStage).toEqual({
      romRelativePath: "romfs/BBGE_Beyblade_G_Revolution.gba",
      manifestRelativePath: "romfs/filename",
      manifestContent: "BBGE_Beyblade_G_Revolution.gba\n",
    });
  });

  it("synthesizes valid 16-bit PCM WAV banner jingles <= 3.0 seconds", () => {
    for (const preset of ["gba-chime", "3ds-sparkle", "retro-arpeggio", "silent"] as const) {
      const wav = synthesizeBannerWav(preset);
      const meta = inspectWavBuffer(wav);
      expect(meta.valid).toBe(true);
      expect(meta.bitsPerSample).toBe(16);
      expect(meta.channels).toBe(2);
      expect(meta.sampleRate).toBe(32000);
      expect(meta.durationSeconds).toBeLessThanOrEqual(3.0);
    }
  });

  it("encodes valid PNG headers and packages a complete Build Kit .zip archive", () => {
    const rom = createSyntheticDemoGbaRom();
    const romInfo = parseGbaRom(rom, "solar_drift_demo.gba");

    const { icon48, icon24 } = compose3dsIcons({
      title: romInfo.suggestedDisplayTitle,
      gameCode: romInfo.gameCode,
      preset: "cartridge",
      themeId: "indigo-sp",
      scaling: "smooth",
      backgroundHex: "#10131C",
    });
    const banner = compose3dsBanner({
      title: romInfo.suggestedDisplayTitle,
      subtitle: romInfo.publisherName,
      gameCode: romInfo.gameCode,
      publisher: romInfo.publisherName,
      core: "gpsp",
      preset: "box-art",
      themeId: "indigo-sp",
      showEngineBadge: true,
      scaling: "smooth",
    });

    const iconBin = encodeSmdh({
      shortTitle: romInfo.suggestedDisplayTitle,
      longTitle: `${romInfo.suggestedDisplayTitle} Forwarder`,
      publisher: romInfo.publisherName,
      smallIconRgba: icon24.data,
      largeIconRgba: icon48.data,
    });
    expect(iconBin.byteLength).toBe(SMDH_TOTAL_SIZE);

    const icon48Png = encodeRgbaToPng(icon48.data, 48, 48);
    const icon24Png = encodeRgbaToPng(icon24.data, 24, 24);
    const bannerPng = encodeRgbaToPng(banner.data, 256, 128);

    // Check PNG signature (89 50 4E 47 0D 0A 1A 0A) & IHDR dimensions
    expect(Array.from(bannerPng.subarray(0, 8))).toEqual([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    const bannerView = new DataView(bannerPng.buffer, bannerPng.byteOffset, bannerPng.byteLength);
    expect(bannerView.getUint32(16, false)).toBe(256);
    expect(bannerView.getUint32(20, false)).toBe(128);

    // Verify IDAT zlib stream decompresses cleanly via Node zlib to exact scanline byte length
    const idatOffset = 8 + (12 + 13); // PNG sig + IHDR chunk
    const idatLen = bannerView.getUint32(idatOffset, false);
    const idatPayload = bannerPng.subarray(idatOffset + 8, idatOffset + 8 + idatLen);
    const inflated = inflateSync(idatPayload);
    expect(inflated.byteLength).toBe((256 * 4 + 1) * 128);

    const audioWav = synthesizeBannerWav("gba-chime");
    const titleId = formatTitleId(romInfo.suggestedUniqueId);
    const rsfText = generateRsf({
      title: romInfo.suggestedDisplayTitle,
      companyCode: "YG",
      productCode: romInfo.suggestedProductCode,
      uniqueId: romInfo.suggestedUniqueId,
      systemMode: "64MB",
      systemModeExt: "124MB",
      saveDataSize: "0K",
    });
    const romFsFiles = generateForwarderRomFsFiles(
      {
        packagingMode: "standalone",
        core: "gpsp",
        sdRomPath: "sdmc:/roms/gba/solar_drift_demo.gba",
        biosPath: "sdmc:/retroarch/cores/system/gba_bios.bin",
        saveDirectory: "sdmc:/roms/gba/saves",
        scalingMode: "fit-3-2",
        enableDynarec: true,
        audioSync: true,
        enableRewind: false,
        fastForwardRatio: 0,
        enableRtc: true,
        showFps: false,
      },
      {
        gameTitle: romInfo.gameTitle,
        gameCode: romInfo.gameCode,
        titleId,
      }
    );
    expect(romFsFiles["romfs/path.txt"]).toBe("sdmc:/roms/gba/solar_drift_demo.gba\n");
    expect(romFsFiles["romfs/save_id.txt"]).toContain("ASDE_SOLAR_DRIFT");
    expect(romFsFiles["romfs/title.txt"]).toBe("SOLAR DRIFT\n");

    const { zipBytes, fileName } = buildForwarderKitZip({
      romInfo,
      titleId,
      productCode: romInfo.suggestedProductCode,
      uniqueIdHex: `0x${romInfo.suggestedUniqueId.toString(16).toUpperCase()}`,
      core: "gpsp",
      sdRomPath: "sdmc:/roms/gba/solar_drift_demo.gba",
      iconBin,
      icon48Png,
      icon24Png,
      bannerPng,
      audioWav,
      rsfText,
      romFsFiles,
    });

    expect(fileName).toMatch(/_build_kit\.zip$/);
    const zipView = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
    // Local file header signature (PK\x03\x04)
    expect(zipView.getUint32(0, true)).toBe(0x04034b50);
    // End of Central Directory signature at last 22 bytes (PK\x05\x06)
    expect(zipView.getUint32(zipBytes.length - 22, true)).toBe(0x06054b50);
    // Expected 17 files packaged in Build Kit (includes romfs/title.txt, romfs/save_id.txt, romfs/path.txt, serve-qr.mjs)
    expect(zipView.getUint16(zipBytes.length - 12, true)).toBe(17);
  });
});
