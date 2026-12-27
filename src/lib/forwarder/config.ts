/**
 * Pure Nintendo 3DS NATIVE_FIRM GBA Forwarder Configuration Generator.
 *
 * Produces RomFS configuration payloads for gpSP and mGBA forwarder stubs
 * running natively inside 3DS NATIVE_FIRM (no AGB_FIRM console reboot).
 */

export type ForwarderCore = "gpsp" | "mgba";
export type PackagingMode = "standalone" | "forwarder";
export type DisplayScalingMode = "pixel-perfect" | "fit-3-2" | "stretch";

export interface ForwarderOptions {
  /** Self-contained embeds game.gba into romfs; forwarder launches ROM from SD card */
  packagingMode: PackagingMode;
  /** Target emulator core running under 3DS NATIVE_FIRM */
  core: ForwarderCore;
  /** Target ROM location on the Nintendo 3DS SD card (e.g. sdmc:/roms/gba/game.gba) */
  sdRomPath: string;
  /** Optional GBA BIOS path on SD card (required for optimal gpSP compatibility) */
  biosPath: string;
  /** Save file directory on the 3DS SD card */
  saveDirectory: string;
  /** Screen scaling preset */
  scalingMode: DisplayScalingMode;
  /** Enable dynamic recompiler (gpSP) */
  enableDynarec: boolean;
  /** Enable audio synchronization */
  audioSync: boolean;
  /** Enable frame rewind buffer (higher RAM usage on Old 3DS) */
  enableRewind: boolean;
  /** Fast-forward target multiplier (0 = unlimited) */
  fastForwardRatio: number;
  /** Enable Real-Time Clock emulation */
  enableRtc: boolean;
  /** Enable RetroArch / emulator FPS overlay */
  showFps: boolean;
}

export interface ForwarderRomFsFiles {
  /** Human-readable game title displayed in the minimalist 3DS bottom screen (`romfs:/title.txt`) */
  "romfs/title.txt": string;
  /** Unique save filename stem consumed by self-contained gpSP 3D (`romfs:/save_id.txt`) */
  "romfs/save_id.txt": string;
  /** Plaintext single-line ROM path consumed by gpSP 3D forwarder stubs (`romfs:/path.txt`) */
  "romfs/path.txt": string;
  /** Alias ROM path file consumed by RetroArch / custom forwarder stubs */
  "romfs/rom_path.txt": string;
  /** Structured key=value forwarder launcher config */
  "romfs/forwarder.cfg": string;
  /** RetroArch 3DS core override config */
  "romfs/retroarch.cfg": string;
}

/**
 * Sanitizes a user-supplied filename into a clean SDMC ROM path.
 */
export function buildDefaultSdRomPath(fileName: string): string {
  const safeBase = fileName
    .replace(/^.*[\\/]/, "")
    .replace(/[^\w.\- ()]/g, "_")
    .trim();
  const finalName = safeBase.toLowerCase().endsWith(".gba")
    ? safeBase
    : `${safeBase || "game"}.gba`;
  return `sdmc:/roms/gba/${finalName}`;
}

/**
 * Normalizes an SDMC path ensuring the `sdmc:/` prefix and forward slashes.
 */
export function normalizeSdmcPath(rawPath: string): string {
  const trimmed = rawPath.trim().replace(/\\/g, "/");
  if (!trimmed) return "sdmc:/roms/gba/game.gba";
  if (trimmed.startsWith("sdmc:/")) return trimmed;
  if (trimmed.startsWith("/")) return `sdmc:${trimmed}`;
  return `sdmc:/${trimmed}`;
}

/**
 * Generates the complete set of RomFS configuration files for a NATIVE_FIRM GBA forwarder.
 */
export function generateForwarderRomFsFiles(
  options: ForwarderOptions,
  metadata: {
    gameTitle: string;
    gameCode: string;
    titleId: string;
  }
): ForwarderRomFsFiles {
  const romPath = normalizeSdmcPath(options.sdRomPath);
  const biosPath = normalizeSdmcPath(options.biosPath);
  const saveDir = normalizeSdmcPath(options.saveDirectory);

  const corePath =
    options.core === "gpsp"
      ? "sdmc:/retroarch/cores/gpsp_libretro.cia"
      : "sdmc:/retroarch/cores/mgba_libretro.cia";

  const core3dsxPath =
    options.core === "gpsp"
      ? "sdmc:/retroarch/cores/gpsp_libretro.3dsx"
      : "sdmc:/retroarch/cores/mgba_libretro.3dsx";

  const integerScale = options.scalingMode === "pixel-perfect";
  const aspectRatioIndex =
    options.scalingMode === "stretch"
      ? "23" // Custom / full 400x240 stretch
      : "22"; // Core provided (GBA 3:2)

  const forwarderCfg = [
    "# 3DS Y GBA — NATIVE_FIRM GBA Forwarder Configuration",
    `# Title: ${metadata.gameTitle} (${metadata.gameCode})`,
    `# TitleID: ${metadata.titleId}`,
    "",
    "mode = NATIVE_FIRM",
    `core = ${options.core}`,
    `core_cia = ${corePath}`,
    `core_3dsx = ${core3dsxPath}`,
    `rom_path = ${romPath}`,
    `bios_path = ${biosPath}`,
    `save_dir = ${saveDir}`,
    `scaling = ${options.scalingMode}`,
    `dynarec = ${options.enableDynarec ? "true" : "false"}`,
    `rtc = ${options.enableRtc ? "true" : "false"}`,
    `audio_sync = ${options.audioSync ? "true" : "false"}`,
    `rewind = ${options.enableRewind ? "true" : "false"}`,
    `fast_forward_ratio = ${options.fastForwardRatio.toFixed(1)}`,
    `show_fps = ${options.showFps ? "true" : "false"}`,
    "",
  ].join("\n");

  const retroarchCfg = [
    "# 3DS Y GBA — RetroArch 3DS NATIVE_FIRM Override",
    `system_directory = "${biosPath.replace(/\/[^/]+$/, "")}"`,
    `savefile_directory = "${saveDir}"`,
    `savestate_directory = "${saveDir}/states"`,
    `video_scale_integer = "${integerScale ? "true" : "false"}"`,
    `aspect_ratio_index = "${aspectRatioIndex}"`,
    `video_smooth = "${options.scalingMode === "pixel-perfect" ? "false" : "true"}"`,
    `audio_sync = "${options.audioSync ? "true" : "false"}"`,
    `rewind_enable = "${options.enableRewind ? "true" : "false"}"`,
    `fastforward_ratio = "${options.fastForwardRatio.toFixed(6)}"`,
    `fps_show = "${options.showFps ? "true" : "false"}"`,
    options.core === "gpsp"
      ? `gpsp_drc = "${options.enableDynarec ? "enabled" : "disabled"}"`
      : `mgba_use_bios = "ON"`,
    options.core === "gpsp"
      ? `gpsp_bios = "official"`
      : `mgba_frameskip = "0"`,
    "",
  ].join("\n");

  const safeSaveStem =
    `${metadata.gameCode}_${metadata.gameTitle}`
      .replace(/[^A-Za-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 48) || "gba_game";

  const cleanDisplayTitle =
    metadata.gameTitle.replace(/[\r\n]+/g, " ").trim().slice(0, 64) ||
    "GBA Game";

  return {
    "romfs/title.txt": `${cleanDisplayTitle}\n`,
    "romfs/save_id.txt": `${safeSaveStem}\n`,
    "romfs/path.txt": `${romPath}\n`,
    "romfs/rom_path.txt": `${romPath}\n`,
    "romfs/forwarder.cfg": forwarderCfg,
    "romfs/retroarch.cfg": retroarchCfg,
  };
}
