/**
 * Pure PKZIP Archive Writer & Nintendo 3DS Build Kit Exporter.
 *
 * Produces a standards-compliant `.zip` archive (STORE method, IEEE CRC-32,
 * UTF-8 filenames, executable UNIX permissions on build.sh) containing all
 * verified binary assets and scripts to invoke `bannertool` and `makerom`.
 */

import { crc32 } from "@/lib/binary/crc32";
import type { ForwarderCore, ForwarderRomFsFiles } from "@/lib/forwarder/config";
import type { GbaRomInfo } from "@/lib/gba/parser";
import {
  resolveStandaloneRomFsStage,
  resolveTargetElfName,
} from "@/lib/wasm/pipeline";

export interface ZipEntryInput {
  path: string;
  data: Uint8Array | string;
  executable?: boolean;
}

export interface BuildKitInput {
  romInfo: GbaRomInfo;
  titleId: string;
  productCode: string;
  uniqueIdHex: string;
  core: ForwarderCore;
  sdRomPath: string;
  iconBin: Uint8Array;
  icon48Png: Uint8Array;
  icon24Png: Uint8Array;
  bannerPng: Uint8Array;
  audioWav: Uint8Array;
  rsfText: string;
  romFsFiles: ForwarderRomFsFiles;
  customForwarderElf?: Uint8Array | null;
  embeddedRomBytes?: Uint8Array | null;
}

const textEncoder = new TextEncoder();

function toDosTimeDate(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getFullYear());
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);

  const dosTime = (hours << 11) | (minutes << 5) | seconds;
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;
  return { dosTime, dosDate };
}

/**
 * Packs a list of entries into a valid PKZIP `.zip` binary archive (STORE method).
 */
export function createZipArchive(
  entries: ZipEntryInput[],
  timestamp = new Date()
): Uint8Array {
  const { dosTime, dosDate } = toDosTimeDate(timestamp);

  interface PreparedEntry {
    nameBytes: Uint8Array;
    payload: Uint8Array;
    crc: number;
    offset: number;
    externalAttrs: number;
  }

  const prepared: PreparedEntry[] = [];
  let localOffset = 0;

  for (const entry of entries) {
    const cleanPath = entry.path.replace(/^\/+/, "");
    const nameBytes = textEncoder.encode(cleanPath);
    const payload =
      typeof entry.data === "string"
        ? textEncoder.encode(entry.data)
        : entry.data;
    const crc = crc32(payload);
    // UNIX mode stored in upper 16 bits of external file attributes (0100755 or 0100644)
    const unixMode = entry.executable ? 0o100755 : 0o100644;
    const externalAttrs = (unixMode << 16) >>> 0;

    prepared.push({
      nameBytes,
      payload,
      crc,
      offset: localOffset,
      externalAttrs,
    });

    localOffset += 30 + nameBytes.length + payload.length;
  }

  const centralDirStart = localOffset;
  let centralDirSize = 0;
  for (const item of prepared) {
    centralDirSize += 46 + item.nameBytes.length;
  }

  const totalSize = centralDirStart + centralDirSize + 22;
  const zip = new Uint8Array(totalSize);
  const view = new DataView(zip.buffer);

  // 1. Write Local File Headers + Payloads
  let cursor = 0;
  for (const item of prepared) {
    view.setUint32(cursor, 0x04034b50, true); // Local file header signature
    view.setUint16(cursor + 4, 20, true); // Version needed (2.0)
    view.setUint16(cursor + 6, 0x0800, true); // General purpose flag: UTF-8
    view.setUint16(cursor + 8, 0, true); // Compression method: 0 (STORE)
    view.setUint16(cursor + 10, dosTime, true);
    view.setUint16(cursor + 12, dosDate, true);
    view.setUint32(cursor + 14, item.crc, true);
    view.setUint32(cursor + 18, item.payload.length, true); // Compressed size
    view.setUint32(cursor + 22, item.payload.length, true); // Uncompressed size
    view.setUint16(cursor + 26, item.nameBytes.length, true);
    view.setUint16(cursor + 28, 0, true); // Extra field length

    zip.set(item.nameBytes, cursor + 30);
    cursor += 30 + item.nameBytes.length;
    zip.set(item.payload, cursor);
    cursor += item.payload.length;
  }

  // 2. Write Central Directory Entries
  for (const item of prepared) {
    view.setUint32(cursor, 0x02014b50, true); // Central directory signature
    view.setUint16(cursor + 4, (3 << 8) | 20, true); // Made by UNIX (3), spec 2.0
    view.setUint16(cursor + 6, 20, true); // Version needed
    view.setUint16(cursor + 8, 0x0800, true); // UTF-8 flag
    view.setUint16(cursor + 10, 0, true); // STORE
    view.setUint16(cursor + 12, dosTime, true);
    view.setUint16(cursor + 14, dosDate, true);
    view.setUint32(cursor + 16, item.crc, true);
    view.setUint32(cursor + 20, item.payload.length, true);
    view.setUint32(cursor + 24, item.payload.length, true);
    view.setUint16(cursor + 28, item.nameBytes.length, true);
    view.setUint16(cursor + 30, 0, true); // Extra len
    view.setUint16(cursor + 32, 0, true); // Comment len
    view.setUint16(cursor + 34, 0, true); // Disk number start
    view.setUint16(cursor + 36, 0, true); // Internal attrs
    view.setUint32(cursor + 38, item.externalAttrs, true); // External attrs
    view.setUint32(cursor + 42, item.offset, true); // Local header offset

    zip.set(item.nameBytes, cursor + 46);
    cursor += 46 + item.nameBytes.length;
  }

  // 3. End of Central Directory Record (EOCD)
  view.setUint32(cursor, 0x06054b50, true);
  view.setUint16(cursor + 4, 0, true); // Disk number
  view.setUint16(cursor + 6, 0, true); // Disk with central dir
  view.setUint16(cursor + 8, prepared.length, true);
  view.setUint16(cursor + 10, prepared.length, true);
  view.setUint32(cursor + 12, centralDirSize, true);
  view.setUint32(cursor + 16, centralDirStart, true);
  view.setUint16(cursor + 20, 0, true); // Comment length

  return zip;
}

function slugifyFileBase(name: string): string {
  return (
    name
      .replace(/[^A-Za-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 36) || "3ds_y_gba_forwarder"
  );
}

/**
 * Generates a self-contained Nintendo 3DS Forwarder Build Kit `.zip` archive
 * ready to build with `bannertool` and `makerom` on macOS, Linux, or Windows.
 */
export function buildForwarderKitZip(input: BuildKitInput): {
  zipBytes: Uint8Array;
  fileName: string;
} {
  const slug = slugifyFileBase(
    `${input.productCode}_${input.romInfo.suggestedDisplayTitle}`
  );
  const outputCiaName = `${slug}.cia`;
  const elfDefaultName = resolveTargetElfName(
    input.embeddedRomBytes ? "standalone" : "forwarder",
    input.core
  );

  const buildSh = [
    "#!/usr/bin/env bash",
    "set -euo pipefail",
    "",
    "# 3DS Y GBA — Local CIA Build Script (macOS / Linux)",
    `# Target Title ID : ${input.titleId}`,
    `# Product Code    : ${input.productCode}`,
    `# Emulator Core   : ${input.core.toUpperCase()} (NATIVE_FIRM)`,
    "",
    `ELF_PATH="\${1:-${input.customForwarderElf ? "forwarder.elf" : elfDefaultName}}"`,
    `OUT_CIA="${outputCiaName}"`,
    "",
    "if ! command -v bannertool >/dev/null 2>&1; then",
    '  echo "Error: bannertool not found in PATH." >&2',
    '  echo "Install bannertool from https://github.com/Steveice10/bannertool/releases" >&2',
    "  exit 1",
    "fi",
    "",
    "if ! command -v makerom >/dev/null 2>&1; then",
    '  echo "Error: makerom not found in PATH." >&2',
    '  echo "Install makerom from https://github.com/3DSGuy/Project_CTR/releases" >&2',
    "  exit 1",
    "fi",
    "",
    'if [ ! -f "$ELF_PATH" ]; then',
    '  echo "Error: NATIVE_FIRM forwarder ELF not found at: $ELF_PATH" >&2',
    `  echo "Place your 3DS ${input.core.toUpperCase()} forwarder stub ELF here or pass its path as argument 1." >&2`,
    "  exit 1",
    "fi",
    "",
    'echo "[1/2] Compiling 3DS Home Menu banner with bannertool..."',
    "bannertool makebanner \\",
    "  -i assets/banner_256x128.png \\",
    "  -a assets/audio.wav \\",
    "  -o banner.bin",
    "",
    'echo "[2/2] Packaging NATIVE_FIRM forwarder CIA with makerom..."',
    "makerom -f cia \\",
    '  -o "$OUT_CIA" \\',
    "  -rsf template.rsf \\",
    '  -elf "$ELF_PATH" \\',
    "  -icon icon.bin \\",
    "  -banner banner.bin \\",
    "  -exefslogo \\",
    "  -target t",
    "",
    'echo "Done! Install $OUT_CIA via FBI on your Nintendo 3DS."',
    `echo "Copy your .gba ROM to: ${input.sdRomPath}"`,
    "",
    'if [ "${2:-}" = "--serve" ] || [ "${1:-}" = "--serve" ]; then',
    '  node serve-qr.mjs "$OUT_CIA" 8080',
    "fi",
    "",
  ].join("\n");

  const buildBat = [
    "@echo off",
    "setlocal",
    "",
    "REM 3DS Y GBA - Local CIA Build Script (Windows)",
    `REM Target Title ID : ${input.titleId}`,
    `REM Product Code    : ${input.productCode}`,
    `REM Emulator Core   : ${input.core.toUpperCase()} (NATIVE_FIRM)`,
    "",
    `set "ELF_PATH=%~1"`,
    `if "%ELF_PATH%"=="" set "ELF_PATH=${input.customForwarderElf ? "forwarder.elf" : elfDefaultName}"`,
    `set "OUT_CIA=${outputCiaName}"`,
    "",
    "where bannertool >nul 2>nul || (",
    "  echo Error: bannertool not found in PATH.",
    "  exit /b 1",
    ")",
    "where makerom >nul 2>nul || (",
    "  echo Error: makerom not found in PATH.",
    "  exit /b 1",
    ")",
    'if not exist "%ELF_PATH%" (',
    '  echo Error: NATIVE_FIRM forwarder ELF not found at "%ELF_PATH%".',
    "  exit /b 1",
    ")",
    "",
    "echo [1/2] Compiling 3DS Home Menu banner with bannertool...",
    "bannertool makebanner -i assets\\banner_256x128.png -a assets\\audio.wav -o banner.bin || exit /b 1",
    "",
    "echo [2/2] Packaging NATIVE_FIRM forwarder CIA with makerom...",
    'makerom -f cia -o "%OUT_CIA%" -rsf template.rsf -elf "%ELF_PATH%" -icon icon.bin -banner banner.bin -exefslogo -target t || exit /b 1',
    "",
    'echo Done! Install "%OUT_CIA%" via FBI on your Nintendo 3DS.',
    `echo Copy your .gba ROM to: ${input.sdRomPath}`,
    "endlocal",
    "",
  ].join("\r\n");

  const manifestJson = JSON.stringify(
    {
      generator: "3DS Y GBA",
      privacy: "100% client-side local build kit",
      mode: "NATIVE_FIRM",
      core: input.core,
      titleId: input.titleId,
      uniqueId: input.uniqueIdHex,
      productCode: input.productCode,
      sdRomPath: input.sdRomPath,
      gbaHeader: {
        fileName: input.romInfo.fileName,
        fileSizeBytes: input.romInfo.fileSizeBytes,
        gameTitle: input.romInfo.gameTitle,
        gameCode: input.romInfo.gameCode,
        makerCode: input.romInfo.makerCode,
        publisherName: input.romInfo.publisherName,
        region: input.romInfo.region.label,
        checksumValid: input.romInfo.isChecksumValid,
        saveType: input.romInfo.saveType,
        hasRtc: input.romInfo.hasRtc,
        sha256: input.romInfo.sha256 ?? null,
      },
      artifacts: {
        smdhIconBinBytes: input.iconBin.byteLength,
        icon48PngBytes: input.icon48Png.byteLength,
        icon24PngBytes: input.icon24Png.byteLength,
        bannerPngBytes: input.bannerPng.byteLength,
        audioWavBytes: input.audioWav.byteLength,
        includedForwarderElf: Boolean(input.customForwarderElf),
      },
    },
    null,
    2
  );

  const readmeTxt = [
    "================================================================",
    "  3DS Y GBA — NATIVE_FIRM GBA Forwarder Build Kit",
    "================================================================",
    "",
    `Title        : ${input.romInfo.suggestedDisplayTitle}`,
    `GBA Header   : ${input.romInfo.gameTitle} [${input.romInfo.gameCode}] (Maker: ${input.romInfo.makerCode})`,
    `3DS Title ID : ${input.titleId} (UniqueId: ${input.uniqueIdHex})`,
    `Product Code : ${input.productCode}`,
    `Emulator     : ${input.core.toUpperCase()} (3DS NATIVE_FIRM — no AGB_FIRM reboot)`,
    `SD ROM Path  : ${input.sdRomPath}`,
    "",
    "Contents:",
    "  - icon.bin                0x36C0-byte SMDH (PICA200 RGB565 8x8 Morton icons + UTF-16LE titles)",
    "  - assets/icon_48x48.png   Large icon source (48x48 PNG)",
    "  - assets/icon_24x24.png   Small icon source (24x24 PNG)",
    "  - assets/banner_256x128.png HOME Menu top-screen banner (256x128 PNG)",
    "  - assets/audio.wav        HOME Menu banner jingle (16-bit PCM WAV)",
    "  - template.rsf            makerom YAML ROM Specification File",
    "  - romfs/                  NATIVE_FIRM forwarder config files",
    "  - build.sh / build.bat    Automated bannertool + makerom scripts",
    "  - serve-qr.mjs            Zero-dependency local Wi-Fi HTTP server for FBI QR install",
    "  - manifest.json           Build metadata and header verification report",
    "",
    "How to build the final .cia:",
    "  1. Ensure `bannertool` and `makerom` are installed in your PATH.",
    `  2. Place your 3DS NATIVE_FIRM forwarder stub ELF as \`${input.customForwarderElf ? "forwarder.elf" : elfDefaultName}\` (or pass its path to the script).`,
    "  3. Run `./build.sh` (macOS/Linux) or `build.bat` (Windows).",
    `  4. Copy your .gba ROM to \`${input.sdRomPath}\` on your 3DS SD card.`,
    `  5. Install \`${outputCiaName}\` with FBI — or run \`node serve-qr.mjs ${outputCiaName}\` and scan the QR code in 3DS Y GBA!`,
    "",
  ].join("\n");

  const serveQrMjs = [
    "#!/usr/bin/env node",
    'import fs from "node:fs";',
    'import http from "node:http";',
    'import os from "node:os";',
    'import path from "node:path";',
    "",
    `const filePath = path.resolve(process.argv[2] || "${outputCiaName}");`,
    "const port = Number(process.argv[3] || 8080);",
    "if (!fs.existsSync(filePath)) {",
    '  console.error("Error: .cia file not found:", filePath);',
    "  process.exit(1);",
    "}",
    "const fileName = path.basename(filePath);",
    "const stat = fs.statSync(filePath);",
    "let lanIp = '127.0.0.1';",
    "for (const entries of Object.values(os.networkInterfaces())) {",
    "  const hit = entries?.find((n) => n.family === 'IPv4' && !n.internal);",
    "  if (hit) { lanIp = hit.address; break; }",
    "}",
    "const url = `http://${lanIp}:${port}/${encodeURIComponent(fileName)}`;",
    "http.createServer((req, res) => {",
    "  res.setHeader('Access-Control-Allow-Origin', '*');",
    "  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');",
    "  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }",
    "  const reqPath = decodeURIComponent((req.url || '/').split('?')[0] || '/');",
    "  if (reqPath === `/${fileName}` || reqPath === '/game.cia') {",
    "    res.writeHead(200, {",
    "      'Content-Type': 'application/octet-stream',",
    "      'Content-Length': stat.size,",
    "      'Accept-Ranges': 'bytes',",
    "    });",
    "    if (req.method === 'HEAD') return res.end();",
    "    fs.createReadStream(filePath).pipe(res);",
    "    return;",
    "  }",
    "  res.writeHead(404);",
    "  res.end('Not Found');",
    "}).listen(port, '0.0.0.0', () => {",
    "  console.log(`Serving ${fileName} for 3DS FBI at: ${url}`);",
    "});",
    "",
  ].join("\n");

  const entries: ZipEntryInput[] = [
    { path: "icon.bin", data: input.iconBin },
    { path: "assets/icon_48x48.png", data: input.icon48Png },
    { path: "assets/icon_24x24.png", data: input.icon24Png },
    { path: "assets/banner_256x128.png", data: input.bannerPng },
    { path: "assets/audio.wav", data: input.audioWav },
    { path: "template.rsf", data: input.rsfText },
    { path: "romfs/title.txt", data: input.romFsFiles["romfs/title.txt"] },
    { path: "romfs/save_id.txt", data: input.romFsFiles["romfs/save_id.txt"] },
    { path: "romfs/path.txt", data: input.romFsFiles["romfs/path.txt"] },
    { path: "romfs/rom_path.txt", data: input.romFsFiles["romfs/rom_path.txt"] },
    { path: "romfs/forwarder.cfg", data: input.romFsFiles["romfs/forwarder.cfg"] },
    { path: "romfs/retroarch.cfg", data: input.romFsFiles["romfs/retroarch.cfg"] },
    { path: "build.sh", data: buildSh, executable: true },
    { path: "build.bat", data: buildBat },
    { path: "serve-qr.mjs", data: serveQrMjs, executable: true },
    { path: "manifest.json", data: manifestJson },
    { path: "README.txt", data: readmeTxt },
  ];

  if (input.embeddedRomBytes) {
    const stage = resolveStandaloneRomFsStage(input.core, input.romFsFiles);
    if (stage.manifestRelativePath && stage.manifestContent) {
      entries.push({
        path: stage.manifestRelativePath,
        data: stage.manifestContent,
      });
    }
    entries.push({ path: stage.romRelativePath, data: input.embeddedRomBytes });
  }

  if (input.customForwarderElf) {
    entries.push({ path: "forwarder.elf", data: input.customForwarderElf });
  }

  return {
    zipBytes: createZipArchive(entries),
    fileName: `${slug}_build_kit.zip`,
  };
}
