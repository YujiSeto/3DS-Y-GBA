/// <reference lib="webworker" />

/**
 * 3DS Y GBA Dedicated Web Worker.
 *
 * Isolates all binary parsing, cryptographic hashing, PICA200 RGB565 Morton
 * icon encoding, PNG/WAV synthesis, ZIP packaging, and Emscripten WASM
 * `bannertool`/`makerom` execution off the main UI thread.
 */

import { inspectWavBuffer, synthesizeBannerWav } from "@/lib/audio/wav";
import { buildForwarderKitZip } from "@/lib/buildkit/zip";
import { generateForwarderRomFsFiles } from "@/lib/forwarder/config";
import {
  createSyntheticDemoGbaRom,
  formatTitleId,
  parseGbaRom,
} from "@/lib/gba/parser";
import {
  compose3dCartridgeBodyFaceTexture,
  overlayCrispBannerTypography,
  render3dCartridgeLabelTexture,
  render3dNameStripTexture,
} from "@/lib/imaging/bannerTypography";
import {
  compose3dsBanner,
  compose3dsIcons,
  resolveEffectivePalette,
} from "@/lib/imaging/composer";
import { encodeRgbaToPng } from "@/lib/imaging/png";
import {
  formatUniqueIdHex,
  generateRsf,
  validateRsfConfig,
} from "@/lib/rsf/generator";
import { decodeSmdh, encodeSmdh } from "@/lib/smdh/encoder";
import {
  executeWasmCiaPipeline,
  probeWasmToolchain,
} from "@/lib/wasm/pipeline";
import type {
  CompiledStudioArtifacts,
  StudioBuildParams,
  WorkerRequest,
  WorkerResponse,
} from "@/lib/worker/protocol";

const workerScope = self as unknown as DedicatedWorkerGlobalScope;

/** Keeps the currently loaded local .gba ROM strictly inside Worker RAM for self-contained CIA packaging. */
let activeRomBytes: Uint8Array | null = null;

/** Cached promise that loads `/fonts/gba-display.ttf` into WorkerGlobalScope.fonts once. */
let gbaFontLoadPromise: Promise<void> | null = null;

async function ensureGbaFontLoaded(baseUrl?: string): Promise<void> {
  if (!baseUrl || typeof FontFace === "undefined") return;
  const workerFonts = (
    workerScope as unknown as { fonts?: { add: (face: FontFace) => void } }
  ).fonts;
  if (!workerFonts) return;

  if (!gbaFontLoadPromise) {
    const url = `${baseUrl.replace(/\/$/, "")}/fonts/gba-display.ttf`;
    gbaFontLoadPromise = (async () => {
      try {
        const resp = await fetch(url);
        if (!resp.ok) return;
        const buf = await resp.arrayBuffer();
        const face = new FontFace("GbaDisplay", buf, {
        weight: "700",
        style: "italic",
      });
        await face.load();
        workerFonts.add(face);
      } catch {
        // Fallback gracefully to system geometric font if offline/unavailable
      }
    })();
  }
  await gbaFontLoadPromise;
}

function post(message: WorkerResponse, transfer?: Transferable[]): void {
  if (transfer && transfer.length > 0) {
    workerScope.postMessage(message, transfer);
  } else {
    workerScope.postMessage(message);
  }
}

function emitProgress(
  id: number,
  stage: string,
  message: string,
  percent: number
): void {
  post({ id, type: "PROGRESS", stage, message, percent });
}

async function computeSha256Hex(bytes: Uint8Array): Promise<string | undefined> {
  if (typeof crypto === "undefined" || !crypto.subtle) return undefined;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", copy);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function compileStudioArtifacts(
  id: number,
  params: StudioBuildParams,
  emitSteps: boolean
): CompiledStudioArtifacts {
  const start = performance.now();

  // Render 3D Cartridge CGFX textures (256x128 LABEL with transparent logo + contrasting foil backdrop)
  const effectivePalette = resolveEffectivePalette(
    params.visuals.bannerTheme,
    params.visuals.customArtwork ?? params.visuals.cartridgeArtwork
  );
  const shellRgb = effectivePalette.cartridgeShell;
  const lipRgb: [number, number, number] = [
    Math.min(255, shellRgb[0] + 34),
    Math.min(255, shellRgb[1] + 34),
    Math.min(255, shellRgb[2] + 34),
  ];
  const cartridgeLabelRgba = render3dCartridgeLabelTexture({
    artwork: params.visuals.cartridgeArtwork,
    boxArtwork: params.visuals.customArtwork,
    title: params.smdh.shortTitle || params.romInfo.suggestedDisplayTitle,
    gameCode: params.romInfo.gameCode,
    themeId: params.visuals.bannerTheme,
  });
  const renderedCartridgeLabelImg = {
    width: 256,
    height: 128,
    data: cartridgeLabelRgba,
  };
  const nameStripRgba = render3dNameStripTexture(
    params.smdh.shortTitle || params.romInfo.suggestedDisplayTitle
  );

  if (emitSteps) {
    emitProgress(id, "icons", "Composing 48x48 and 24x24 Nintendo 3DS icons...", 15);
  }
  const { icon48, icon24 } = compose3dsIcons({
    title: params.smdh.shortTitle || params.romInfo.suggestedDisplayTitle,
    gameCode: params.romInfo.gameCode,
    preset: params.visuals.iconPreset,
    themeId: params.visuals.bannerTheme,
    scaling: params.visuals.scaling,
    backgroundHex: params.smdh.backgroundHex,
    customArtwork: params.visuals.customArtwork,
    cartridgeArtwork: renderedCartridgeLabelImg,
  });

  if (emitSteps) {
    emitProgress(
      id,
      "smdh",
      "Encoding 0x36C0 SMDH (UTF-16LE + PICA200 RGB565 8x8 Morton tiles)...",
      38
    );
  }
  const iconBin = encodeSmdh({
    shortTitle: params.smdh.shortTitle,
    longTitle: params.smdh.longTitle,
    publisher: params.smdh.publisher,
    settings: {
      regionLockout: params.smdh.regionLockout,
      flags: params.smdh.flags,
    },
    smallIconRgba: icon24.data,
    largeIconRgba: icon48.data,
    backgroundHex: params.smdh.backgroundHex,
    dither: params.smdh.dither,
  });

  // Round-trip decode directly from the binary SMDH to guarantee hardware-accurate preview
  const decoded = decodeSmdh(iconBin);

  if (emitSteps) {
    emitProgress(id, "banner", "Rendering 256x128 3DS HOME Menu banner & PNGs...", 60);
  }
  const hasOffscreenCanvas = typeof OffscreenCanvas !== "undefined";
  const baseBannerImg = compose3dsBanner({
    title: params.smdh.shortTitle || params.romInfo.suggestedDisplayTitle,
    subtitle: params.visuals.bannerSubtitle,
    gameCode: params.romInfo.gameCode,
    publisher: params.smdh.publisher,
    core: params.forwarder.core,
    preset: params.visuals.iconPreset,
    themeId: params.visuals.bannerTheme,
    showEngineBadge: params.visuals.showEngineBadge,
    scaling: params.visuals.scaling,
    customArtwork: params.visuals.customArtwork,
    cartridgeArtwork: renderedCartridgeLabelImg,
    skipText: hasOffscreenCanvas,
  });
  const bannerImg = hasOffscreenCanvas
    ? overlayCrispBannerTypography(baseBannerImg, {
        title: params.smdh.shortTitle || params.romInfo.suggestedDisplayTitle,
        subtitle: params.visuals.bannerSubtitle,
        gameCode: params.romInfo.gameCode,
        publisher: params.smdh.publisher,
        core: params.forwarder.core,
        themeId: params.visuals.bannerTheme,
        showEngineBadge: params.visuals.showEngineBadge,
        customArtwork: params.visuals.customArtwork,
      })
    : baseBannerImg;

  const icon48Png = encodeRgbaToPng(icon48.data, 48, 48);
  const icon24Png = encodeRgbaToPng(icon24.data, 24, 24);
  const bannerPng = encodeRgbaToPng(bannerImg.data, 256, 128);

  if (emitSteps) {
    emitProgress(id, "audio", "Preparing 16-bit PCM WAV banner jingle...", 78);
  }
  const audioWav =
    params.audio.customWavBytes ?? synthesizeBannerWav(params.audio.preset);
  const audioMeta = inspectWavBuffer(audioWav);

  if (emitSteps) {
    emitProgress(id, "rsf", "Generating makerom RSF and NATIVE_FIRM romfs config...", 92);
  }
  const titleId = formatTitleId(params.rsf.uniqueId);
  const uniqueIdHex = formatUniqueIdHex(params.rsf.uniqueId);
  const rsfValidation = validateRsfConfig(params.rsf);
  const rsfText = rsfValidation.valid ? generateRsf(params.rsf) : "";

  const romFsFiles = generateForwarderRomFsFiles(params.forwarder, {
    gameTitle: params.smdh.shortTitle || params.romInfo.suggestedDisplayTitle,
    gameCode: params.romInfo.gameCode,
    titleId,
  });

  const elapsedMs = Math.round(performance.now() - start);

  return {
    iconBin,
    decodedIcon48Rgba: decoded.largeIconRgba,
    decodedIcon24Rgba: decoded.smallIconRgba,
    bannerRgba: bannerImg.data,
    cartridgeLabelRgba,
    nameStripRgba,
    shellRgb,
    lipRgb,
    icon48Png,
    icon24Png,
    bannerPng,
    audioWav,
    audioMeta,
    rsfText,
    rsfValidation,
    romFsFiles,
    titleId,
    uniqueIdHex,
    elapsedMs,
  };
}

workerScope.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;

  try {
    switch (req.type) {
      case "PARSE_ROM": {
        const start = performance.now();
        emitProgress(req.id, "parse", "Inspecting GBA cartridge header (0x00–0xBF)...", 25);
        const bytes = new Uint8Array(req.buffer);
        const romInfo = parseGbaRom(bytes, req.fileName);
        activeRomBytes = bytes;

        if (req.computeSha256) {
          emitProgress(req.id, "hash", "Computing local SHA-256 fingerprint...", 75);
          romInfo.sha256 = await computeSha256Hex(bytes);
        }

        const elapsedMs = Math.round(performance.now() - start);
        emitProgress(req.id, "done", "GBA header verified locally.", 100);
        post({
          id: req.id,
          type: "PARSE_ROM_RESULT",
          romInfo,
          elapsedMs,
        });
        break;
      }

      case "SYNTHESIZE_DEMO_ROM": {
        const start = performance.now();
        emitProgress(req.id, "demo", "Synthesizing valid homebrew GBA demo ROM in memory...", 35);
        const demoBytes = createSyntheticDemoGbaRom({
          title: req.title,
          gameCode: req.gameCode,
          makerCode: req.makerCode,
        });
        activeRomBytes = demoBytes;
        const romInfo = parseGbaRom(
          demoBytes,
          req.fileName ?? "sample_gba_rom.gba"
        );
        romInfo.sha256 = await computeSha256Hex(demoBytes);
        const elapsedMs = Math.round(performance.now() - start);
        emitProgress(req.id, "done", "Synthetic GBA demo ROM ready.", 100);
        post({
          id: req.id,
          type: "PARSE_ROM_RESULT",
          romInfo,
          elapsedMs,
        });
        break;
      }

      case "BUILD_ARTIFACTS": {
        await ensureGbaFontLoaded(req.baseUrl);
        const artifacts = compileStudioArtifacts(req.id, req.params, false);
        post(
          {
            id: req.id,
            type: "BUILD_ARTIFACTS_RESULT",
            artifacts,
          },
          [
            artifacts.iconBin.buffer,
            artifacts.decodedIcon48Rgba.buffer,
            artifacts.decodedIcon24Rgba.buffer,
            artifacts.bannerRgba.buffer,
            artifacts.cartridgeLabelRgba.buffer,
            artifacts.nameStripRgba.buffer,
            artifacts.icon48Png.buffer,
            artifacts.icon24Png.buffer,
            artifacts.bannerPng.buffer,
            artifacts.audioWav.buffer,
          ]
        );
        break;
      }

      case "PROBE_WASM": {
        const status = await probeWasmToolchain(req.baseUrl);
        post({
          id: req.id,
          type: "PROBE_WASM_RESULT",
          status,
        });
        break;
      }

      case "EXPORT_BUILD_KIT": {
        const start = performance.now();
        await ensureGbaFontLoaded(req.baseUrl);
        const artifacts = compileStudioArtifacts(req.id, req.params, true);
        if (!artifacts.rsfValidation.valid) {
          throw new Error(
            `Cannot export Build Kit: ${artifacts.rsfValidation.errors.join(" ")}`
          );
        }
        emitProgress(req.id, "zip", "Packaging self-contained Build Kit (.zip)...", 95);

        const { zipBytes, fileName } = buildForwarderKitZip({
          romInfo: req.params.romInfo,
          titleId: artifacts.titleId,
          productCode: req.params.rsf.productCode,
          uniqueIdHex: artifacts.uniqueIdHex,
          core: req.params.forwarder.core,
          sdRomPath: req.params.forwarder.sdRomPath,
          iconBin: artifacts.iconBin,
          icon48Png: artifacts.icon48Png,
          icon24Png: artifacts.icon24Png,
          bannerPng: artifacts.bannerPng,
          audioWav: artifacts.audioWav,
          rsfText: artifacts.rsfText,
          romFsFiles: artifacts.romFsFiles,
          customForwarderElf: req.customForwarderElf,
          embeddedRomBytes:
            req.params.forwarder.packagingMode === "standalone"
              ? activeRomBytes
              : null,
        });

        const elapsedMs = Math.round(performance.now() - start);
        emitProgress(req.id, "done", `Build Kit ready (${fileName}).`, 100);
        post(
          {
            id: req.id,
            type: "EXPORT_BUILD_KIT_RESULT",
            zipBytes,
            fileName,
            elapsedMs,
          },
          [zipBytes.buffer]
        );
        break;
      }

      case "BUILD_CIA_WASM": {
        const start = performance.now();
        await ensureGbaFontLoaded(req.baseUrl);
        const artifacts = compileStudioArtifacts(req.id, req.params, true);
        if (!artifacts.rsfValidation.valid) {
          throw new Error(
            `Cannot compile CIA: ${artifacts.rsfValidation.errors.join(" ")}`
          );
        }
        if (!artifacts.audioMeta.valid) {
          throw new Error(
            `Invalid WAV audio for bannertool: ${artifacts.audioMeta.error ?? "unknown error"}`
          );
        }

        emitProgress(
          req.id,
          "wasm",
          "Launching Emscripten bannertool + makerom pipeline...",
          85
        );

        const bodyFaceLabel256x128 = compose3dCartridgeBodyFaceTexture(
          artifacts.cartridgeLabelRgba,
          artifacts.shellRgb,
          artifacts.lipRgb
        );

        const wasmResult = await executeWasmCiaPipeline({
          packagingMode: req.params.forwarder.packagingMode,
          core: req.params.forwarder.core,
          iconBin: artifacts.iconBin,
          bannerPng: artifacts.bannerPng,
          cartridge3dTextures: {
            label256x128: bodyFaceLabel256x128,
            name256x64: artifacts.nameStripRgba,
            shellRgb: artifacts.shellRgb,
            lipRgb: artifacts.lipRgb,
          },
          audioWav: artifacts.audioWav,
          rsfText: artifacts.rsfText,
          romFsFiles: artifacts.romFsFiles,
          embeddedRomBytes:
            req.params.forwarder.packagingMode === "standalone"
              ? activeRomBytes
              : null,
          customForwarderElf: req.customForwarderElf,
          baseUrl: req.baseUrl,
          onLog: (line) => emitProgress(req.id, "wasm-log", line, 92),
        });

        const safeName =
          `${req.params.rsf.productCode}_${req.params.romInfo.suggestedDisplayTitle}`
            .replace(/[^A-Za-z0-9]+/g, "_")
            .replace(/^_+|_+$/g, "")
            .slice(0, 36) || "3ds_y_gba";

        const elapsedMs = Math.round(performance.now() - start);
        emitProgress(req.id, "done", `Compiled ${safeName}.cia in browser.`, 100);
        post(
          {
            id: req.id,
            type: "BUILD_CIA_WASM_RESULT",
            ciaBytes: wasmResult.ciaBytes,
            fileName: `${safeName}.cia`,
            logs: wasmResult.logs,
            elapsedMs,
          },
          [wasmResult.ciaBytes.buffer]
        );
        break;
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    post({
      id: req.id,
      type: "ERROR",
      error: message,
    });
  }
};
