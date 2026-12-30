/**
 * WebAssembly Pipeline Orchestrator for `bannertool` and `makerom`.
 *
 * Strictly complies with the architectural rule:
 * NEVER construct raw NCCH/CIA containers manually in JavaScript.
 * Always orchestrate official `bannertool` and `makerom` binaries compiled
 * via Emscripten inside `/public/wasm/`.
 */

import { patchCartridge3dCgfx, type Cartridge3dTextures } from "@/lib/cgfx/patcher";
import type {
  ForwarderCore,
  ForwarderRomFsFiles,
  PackagingMode,
} from "@/lib/forwarder/config";

export interface EmscriptenFS {
  mkdir(path: string): void;
  writeFile(path: string, data: Uint8Array | string): void;
  readFile(path: string): Uint8Array;
  analyzePath?(path: string): { exists: boolean };
}

export interface EmscriptenModule {
  FS: EmscriptenFS;
  callMain(args: string[]): number;
}

export type EmscriptenFactory = (options: {
  locateFile?: (file: string) => string;
  print?: (text: string) => void;
  printErr?: (text: string) => void;
  noInitialRun?: boolean;
}) => Promise<EmscriptenModule>;

export interface WasmToolchainStatus {
  bannertoolJs: boolean;
  bannertoolWasm: boolean;
  makeromJs: boolean;
  makeromWasm: boolean;
  cartridge3dCgfx: boolean;
  gpspStandaloneElf: boolean;
  mgbaStandaloneElf: boolean;
  forwarderGpspElf: boolean;
  forwarderMgbaElf: boolean;
  isWasmReady: boolean;
}

/**
 * Resolves the exact 3DS ARM11 executable filename in `/public/wasm/`
 * for the selected packaging mode and emulator core.
 */
export function resolveTargetElfName(
  packagingMode: PackagingMode,
  core: ForwarderCore
): string {
  if (packagingMode === "standalone") {
    return core === "mgba" ? "mgba_standalone.elf" : "gpsp_standalone.elf";
  }
  return core === "gpsp" ? "forwarder_gpsp.elf" : "forwarder_mgba.elf";
}

/**
 * Resolves where the embedded `.gba` ROM and any boot manifest must be staged
 * inside `/work/romfs/` for the chosen standalone emulator core:
 * - `gpsp`: `romfs/game.gba` (reads `romfs/save_id.txt` and `romfs/title.txt`)
 * - `mgba`: `romfs/filename` -> `romfs/<save_id>.gba` (official mGBA 0.11+ `mGUIGetRom` protocol)
 */
export function resolveStandaloneRomFsStage(
  core: ForwarderCore,
  romFsFiles: ForwarderRomFsFiles
): {
  romRelativePath: string;
  manifestRelativePath?: string;
  manifestContent?: string;
} {
  if (core === "mgba") {
    const rawStem = (romFsFiles["romfs/save_id.txt"] ?? "").trim();
    const safeStem =
      rawStem
        .replace(/[^A-Za-z0-9_]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 48) || "gba_game";
    const romFileName = `${safeStem}.gba`;
    return {
      romRelativePath: `romfs/${romFileName}`,
      manifestRelativePath: "romfs/filename",
      manifestContent: `${romFileName}\n`,
    };
  }

  return {
    romRelativePath: "romfs/game.gba",
  };
}

export interface WasmCiaBuildRequest {
  packagingMode: PackagingMode;
  core: ForwarderCore;
  /** Encoded 0x36C0 SMDH binary (`icon.bin`) */
  iconBin: Uint8Array;
  /** 256x128 PNG fallback banner image */
  bannerPng: Uint8Array;
  /** Dynamic textures patched into the animated 3D GBA Cartridge CGFX model */
  cartridge3dTextures?: Cartridge3dTextures | null;
  /** 16-bit Stereo PCM WAV banner audio */
  audioWav: Uint8Array;
  /** Generated makerom YAML RSF */
  rsfText: string;
  /** RomFS text config files */
  romFsFiles: ForwarderRomFsFiles;
  /** Embedded `.gba` ROM payload staged into `romfs/game.gba` in standalone mode */
  embeddedRomBytes?: Uint8Array | null;
  /** Optional user-supplied local `.elf` binary */
  customForwarderElf?: Uint8Array | null;
  /** Base URL including GitHub Pages basePath (e.g. https://user.github.io/3DS-Y-GBA) */
  baseUrl: string;
  onLog?: (line: string) => void;
}

export interface WasmCiaBuildResult {
  ciaBytes: Uint8Array;
  bannerBinBytes: Uint8Array;
  logs: string[];
}

async function checkPublicAssetExists(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { method: "HEAD", cache: "no-store" });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Probes `${baseUrl}/wasm/` for Emscripten-compiled `bannertool`, `makerom`,
 * the self-contained `gpsp_standalone.elf`, and optional forwarder stubs.
 */
export async function probeWasmToolchain(
  baseUrl: string
): Promise<WasmToolchainStatus> {
  const base = baseUrl.replace(/\/$/, "");
  const [
    bannertoolJs,
    bannertoolWasm,
    makeromJs,
    makeromWasm,
    cartridge3dCgfx,
    gpspStandaloneElf,
    mgbaStandaloneElf,
    forwarderGpspElf,
    forwarderMgbaElf,
  ] = await Promise.all([
    checkPublicAssetExists(`${base}/wasm/bannertool.js`),
    checkPublicAssetExists(`${base}/wasm/bannertool.wasm`),
    checkPublicAssetExists(`${base}/wasm/makerom.js`),
    checkPublicAssetExists(`${base}/wasm/makerom.wasm`),
    checkPublicAssetExists(`${base}/wasm/cartridge3d.cgfx`),
    checkPublicAssetExists(`${base}/wasm/gpsp_standalone.elf`),
    checkPublicAssetExists(`${base}/wasm/mgba_standalone.elf`),
    checkPublicAssetExists(`${base}/wasm/forwarder_gpsp.elf`),
    checkPublicAssetExists(`${base}/wasm/forwarder_mgba.elf`),
  ]);

  return {
    bannertoolJs,
    bannertoolWasm,
    makeromJs,
    makeromWasm,
    cartridge3dCgfx,
    gpspStandaloneElf,
    mgbaStandaloneElf,
    forwarderGpspElf,
    forwarderMgbaElf,
    isWasmReady: bannertoolJs && bannertoolWasm && makeromJs && makeromWasm,
  };
}

/**
 * Loads an ES6 modularized Emscripten factory dynamically from `${baseUrl}/wasm/*.js`
 * without bundler static-analysis failures when optional WASM binaries are absent.
 */
async function loadEmscriptenFactory(moduleUrl: string): Promise<EmscriptenFactory> {
  const dynamicImport = new Function("u", "return import(u);") as (
    url: string
  ) => Promise<{ default?: EmscriptenFactory; [key: string]: unknown }>;

  const mod = await dynamicImport(moduleUrl);
  if (typeof mod.default === "function") {
    return mod.default;
  }
  const factoryCandidate = Object.values(mod).find(
    (entry) => typeof entry === "function"
  );
  if (typeof factoryCandidate === "function") {
    return factoryCandidate as EmscriptenFactory;
  }
  throw new Error(
    `Loaded "${moduleUrl}" did not export an Emscripten factory function.`
  );
}

function ensureDir(fs: EmscriptenFS, dirPath: string): void {
  try {
    fs.mkdir(dirPath);
  } catch {
    // Directory already exists in MEMFS
  }
}

/**
 * Runs the full in-browser WebAssembly pipeline:
 *   1. `bannertool makebanner` -> `banner.bin`
 *   2. `makerom -f cia` -> `output.cia` (self-contained with `romfs/game.gba` or lightweight forwarder)
 */
export async function executeWasmCiaPipeline(
  request: WasmCiaBuildRequest
): Promise<WasmCiaBuildResult> {
  const base = request.baseUrl.replace(/\/$/, "");
  const logs: string[] = [];
  const log = (line: string) => {
    logs.push(line);
    request.onLog?.(line);
  };

  const status = await probeWasmToolchain(base);
  if (!status.isWasmReady) {
    throw new Error(
      "WASM toolchain not installed in /public/wasm/. Provide bannertool.{js,wasm} and makerom.{js,wasm} or use Export Build Kit (.zip)."
    );
  }

  // Resolve 3DS ARM11 executable ELF (user local file takes precedence over /public/wasm/)
  let elfBytes = request.customForwarderElf ?? null;
  if (!elfBytes) {
    const elfName = resolveTargetElfName(request.packagingMode, request.core);
    const elfUrl = `${base}/wasm/${elfName}`;
    log(`[wasm] Fetching 3DS NATIVE_FIRM executable: ${elfName}`);
    const elfResp = await fetch(elfUrl, { cache: "no-store" });
    if (!elfResp.ok) {
      throw new Error(
        `Missing 3DS NATIVE_FIRM executable (${elfName}) in /public/wasm/.`
      );
    }
    elfBytes = new Uint8Array(await elfResp.arrayBuffer());
  }

  // Stage 1: bannertool makebanner
  log("[bannertool] Loading Emscripten WebAssembly module...");
  const createBannertool = await loadEmscriptenFactory(`${base}/wasm/bannertool.js`);
  const bannertool = await createBannertool({
    locateFile: (file) => `${base}/wasm/${file}`,
    noInitialRun: true,
    print: (line) => log(`[bannertool] ${line}`),
    printErr: (line) => log(`[bannertool:err] ${line}`),
  });

  ensureDir(bannertool.FS, "/work");
  bannertool.FS.writeFile("/work/audio.wav", request.audioWav);

  let bannerArgs: string[];
  if (status.cartridge3dCgfx && request.cartridge3dTextures) {
    log("[bannertool] Patching animated 3D GBA Cartridge CGFX textures (LABEL, NAME, BODY, LIP)...");
    const cgfxResp = await fetch(`${base}/wasm/cartridge3d.cgfx`, {
      cache: "no-store",
    });
    if (!cgfxResp.ok) {
      throw new Error("Failed to fetch /wasm/cartridge3d.cgfx template.");
    }
    const templateCgfx = new Uint8Array(await cgfxResp.arrayBuffer());
    const patchedCgfx = patchCartridge3dCgfx(
      templateCgfx,
      request.cartridge3dTextures
    );
    bannertool.FS.writeFile("/work/cartridge3d.cgfx", patchedCgfx);
    log(
      "[bannertool] Executing: bannertool makebanner -ci /work/cartridge3d.cgfx -a /work/audio.wav -o /work/banner.bin"
    );
    bannerArgs = [
      "makebanner",
      "-ci",
      "/work/cartridge3d.cgfx",
      "-a",
      "/work/audio.wav",
      "-o",
      "/work/banner.bin",
    ];
  } else {
    bannertool.FS.writeFile("/work/banner_256x128.png", request.bannerPng);
    log(
      "[bannertool] Executing: bannertool makebanner -i /work/banner_256x128.png -a /work/audio.wav -o /work/banner.bin"
    );
    bannerArgs = [
      "makebanner",
      "-i",
      "/work/banner_256x128.png",
      "-a",
      "/work/audio.wav",
      "-o",
      "/work/banner.bin",
    ];
  }

  const bannerExit = bannertool.callMain(bannerArgs);
  if (bannerExit !== 0) {
    throw new Error(`bannertool exited with non-zero code ${bannerExit}.`);
  }

  const rawBannerBytes = new Uint8Array(bannertool.FS.readFile("/work/banner.bin"));
  // Ensure CWAV audio block offset (CBMD header +0x84) is 32-byte aligned for real 3DS DSP hardware
  let bannerBinBytes = rawBannerBytes;
  if (rawBannerBytes.byteLength >= 0x88) {
    const bView = new DataView(
      rawBannerBytes.buffer,
      rawBannerBytes.byteOffset,
      rawBannerBytes.byteLength
    );
    const cwavOff = bView.getUint32(0x84, true);
    const padNeeded = (32 - (cwavOff & 31)) & 31;
    if (padNeeded > 0 && cwavOff >= 0x88 && cwavOff < rawBannerBytes.byteLength) {
      const aligned = new Uint8Array(rawBannerBytes.byteLength + padNeeded);
      aligned.set(rawBannerBytes.subarray(0, cwavOff), 0);
      aligned.set(rawBannerBytes.subarray(cwavOff), cwavOff + padNeeded);
      new DataView(aligned.buffer).setUint32(0x84, cwavOff + padNeeded, true);
      bannerBinBytes = aligned;
    }
  }
  log(`[bannertool] Generated banner.bin (${bannerBinBytes.byteLength} bytes).`);

  // Stage 2: makerom -f cia
  log("[makerom] Loading Emscripten WebAssembly module...");
  const createMakerom = await loadEmscriptenFactory(`${base}/wasm/makerom.js`);
  const makerom = await createMakerom({
    locateFile: (file) => `${base}/wasm/${file}`,
    noInitialRun: true,
    print: (line) => log(`[makerom] ${line}`),
    printErr: (line) => log(`[makerom:err] ${line}`),
  });

  ensureDir(makerom.FS, "/work");
  ensureDir(makerom.FS, "/work/romfs");

  const stagedRsf = request.rsfText.replace(
    /RootPath\s*:\s*"[^"]*"/,
    'RootPath                : "/work/romfs"'
  );

  makerom.FS.writeFile("/work/template.rsf", stagedRsf);
  makerom.FS.writeFile("/work/app.elf", elfBytes);
  makerom.FS.writeFile("/work/icon.bin", request.iconBin);
  makerom.FS.writeFile("/work/banner.bin", bannerBinBytes);

  for (const [relPath, content] of Object.entries(request.romFsFiles)) {
    makerom.FS.writeFile(`/work/${relPath}`, content);
  }

  // Self-contained mode (Option A): embed the .gba ROM into RomFS using the core's boot protocol
  if (request.packagingMode === "standalone") {
    if (!request.embeddedRomBytes || request.embeddedRomBytes.byteLength < 0xc0) {
      throw new Error(
        "Self-contained mode requires the loaded .gba ROM buffer inside the Web Worker."
      );
    }
    const stage = resolveStandaloneRomFsStage(request.core, request.romFsFiles);
    if (stage.manifestRelativePath && stage.manifestContent) {
      makerom.FS.writeFile(
        `/work/${stage.manifestRelativePath}`,
        stage.manifestContent
      );
    }
    log(
      `[makerom] Embedding GBA ROM into /work/${stage.romRelativePath} (${(request.embeddedRomBytes.byteLength / (1024 * 1024)).toFixed(2)} MB)...`
    );
    makerom.FS.writeFile(
      `/work/${stage.romRelativePath}`,
      request.embeddedRomBytes
    );
  }

  log(
    "[makerom] Executing: makerom -f cia -o /work/output.cia -rsf /work/template.rsf -elf /work/app.elf -icon /work/icon.bin -banner /work/banner.bin -exefslogo -target t"
  );
  const makeromExit = makerom.callMain([
    "-f",
    "cia",
    "-o",
    "/work/output.cia",
    "-rsf",
    "/work/template.rsf",
    "-elf",
    "/work/app.elf",
    "-icon",
    "/work/icon.bin",
    "-banner",
    "/work/banner.bin",
    "-exefslogo",
    "-target",
    "t",
  ]);
  if (makeromExit !== 0) {
    throw new Error(`makerom exited with non-zero code ${makeromExit}.`);
  }

  const ciaBytes = new Uint8Array(makerom.FS.readFile("/work/output.cia"));
  log(
    `[makerom] Packaged output.cia (${(ciaBytes.byteLength / (1024 * 1024)).toFixed(2)} MB).`
  );

  return {
    ciaBytes,
    bannerBinBytes,
    logs,
  };
}
