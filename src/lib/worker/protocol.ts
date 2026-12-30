/**
 * Strongly-typed RPC Protocol for the 3DS Y GBA Dedicated Web Worker.
 */

import type { BannerJinglePreset, WavMetadata } from "@/lib/audio/wav";
import type { ForwarderOptions, ForwarderRomFsFiles } from "@/lib/forwarder/config";
import type { GbaRomInfo } from "@/lib/gba/parser";
import type {
  BannerThemeId,
  IconFramePreset,
  RgbaImage,
  ScalingFilter,
} from "@/lib/imaging/composer";
import type { RsfConfig, RsfValidationResult } from "@/lib/rsf/generator";
import type { WasmToolchainStatus } from "@/lib/wasm/pipeline";

export interface StudioBuildParams {
  romInfo: GbaRomInfo;
  smdh: {
    shortTitle: string;
    longTitle: string;
    publisher: string;
    regionLockout: number;
    flags: number;
    dither: boolean;
    backgroundHex: string;
  };
  visuals: {
    iconPreset: IconFramePreset;
    bannerTheme: BannerThemeId;
    scaling: ScalingFilter;
    bannerSubtitle: string;
    showEngineBadge: boolean;
    customArtwork: RgbaImage | null;
    cartridgeArtwork: RgbaImage | null;
  };
  audio: {
    preset: BannerJinglePreset;
    customWavBytes: Uint8Array | null;
  };
  forwarder: ForwarderOptions;
  rsf: RsfConfig;
}

export interface CompiledStudioArtifacts {
  /** Exact 0x36C0-byte Nintendo 3DS SMDH binary (`icon.bin`) */
  iconBin: Uint8Array;
  /** Round-trip unswizzled 48x48 RGBA from `icon.bin` for hardware-accurate preview */
  decodedIcon48Rgba: Uint8ClampedArray;
  /** Round-trip unswizzled 24x24 RGBA from `icon.bin` */
  decodedIcon24Rgba: Uint8ClampedArray;
  /** Composed 256x128 banner RGBA for 2D fallback / Build Kit */
  bannerRgba: Uint8ClampedArray;
  /** 256x128 front cartridge label RGBA rendered onto the 3D GBA Cartridge */
  cartridgeLabelRgba: Uint8ClampedArray;
  /** 256x64 transparent GBA-outlined floating title RGBA (matches 3DS NAME TXOB 1:1) */
  nameStripRgba: Uint8ClampedArray;
  /** Resolved cartridge shell & lip RGB colors for both 3D CGFX and web 3D preview */
  shellRgb: [number, number, number];
  lipRgb: [number, number, number];
  /** Lossless PNGs ready for bannertool or Build Kit */
  icon48Png: Uint8Array;
  icon24Png: Uint8Array;
  bannerPng: Uint8Array;
  /** Verified 16-bit PCM WAV banner jingle */
  audioWav: Uint8Array;
  audioMeta: WavMetadata;
  /** Generated makerom YAML RSF */
  rsfText: string;
  rsfValidation: RsfValidationResult;
  /** NATIVE_FIRM forwarder romfs files */
  romFsFiles: ForwarderRomFsFiles;
  /** Derived 16-hex 64-bit 3DS Title ID */
  titleId: string;
  /** Canonical UniqueId hex string */
  uniqueIdHex: string;
  /** Execution duration inside the Web Worker (ms) */
  elapsedMs: number;
}

export type WorkerRequest =
  | {
      id: number;
      type: "PARSE_ROM";
      buffer: ArrayBuffer;
      fileName: string;
      computeSha256: boolean;
    }
  | {
      id: number;
      type: "SYNTHESIZE_DEMO_ROM";
      title?: string;
      gameCode?: string;
      makerCode?: string;
      fileName?: string;
    }
  | {
      id: number;
      type: "BUILD_ARTIFACTS";
      params: StudioBuildParams;
      baseUrl?: string;
    }
  | {
      id: number;
      type: "PROBE_WASM";
      baseUrl: string;
    }
  | {
      id: number;
      type: "EXPORT_BUILD_KIT";
      params: StudioBuildParams;
      baseUrl?: string;
      customForwarderElf?: Uint8Array | null;
    }
  | {
      id: number;
      type: "BUILD_CIA_WASM";
      params: StudioBuildParams;
      baseUrl: string;
      customForwarderElf?: Uint8Array | null;
    };

export interface WorkerProgressEvent {
  id: number;
  type: "PROGRESS";
  stage: string;
  message: string;
  percent: number;
}

export type WorkerResponse =
  | WorkerProgressEvent
  | {
      id: number;
      type: "PARSE_ROM_RESULT";
      romInfo: GbaRomInfo;
      elapsedMs: number;
    }
  | {
      id: number;
      type: "BUILD_ARTIFACTS_RESULT";
      artifacts: CompiledStudioArtifacts;
    }
  | {
      id: number;
      type: "PROBE_WASM_RESULT";
      status: WasmToolchainStatus;
    }
  | {
      id: number;
      type: "EXPORT_BUILD_KIT_RESULT";
      zipBytes: Uint8Array;
      fileName: string;
      elapsedMs: number;
    }
  | {
      id: number;
      type: "BUILD_CIA_WASM_RESULT";
      ciaBytes: Uint8Array;
      fileName: string;
      logs: string[];
      elapsedMs: number;
    }
  | {
      id: number;
      type: "ERROR";
      error: string;
    };
