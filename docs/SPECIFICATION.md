# 3DS Y GBA — Technical Specification

## 1. Overview & Purpose

**3DS Y GBA** is a 100% client-side web studio for creating Nintendo 3DS `.cia` (CTR Importable Archive) forwarders for Game Boy Advance (`.gba`) ROMs.

Unlike Virtual Console injects that reboot the console into legacy `AGB_FIRM` hardware mode, **3DS Y GBA** targets **`NATIVE_FIRM` forwarders** powered by **gpSP** or **mGBA** (via RetroArch 3DS or standalone forwarder stubs). Running under `NATIVE_FIRM` keeps the 3DS operating system active — preserving instant HOME Menu suspension, sleep mode, save states, fast-forward, custom shaders/scaling, and direct SD card save access without rebooting the console.

---

## 2. Architecture & Privacy Guarantees

### 2.1 Absolute Client-Side Privacy Model
- **Zero ROM or Asset Uploads:** No `.gba` ROM, artwork image, audio clip, `.elf` stub, or generated binary is ever transmitted to any server.
- **No Upload Endpoints:** The Next.js application contains zero API routes or Server Actions that accept user files.
- **Optional Read-Only Cover Art Lookup:** When Auto-Fetch Cover Art is enabled, the browser queries only the public 4-character GBA Game Code (`0xAC–0xAF`, e.g., `BPEE`) against read-only GitHub repositories (`niemasd/GameDB-GBA` and `libretro-thumbnails/Nintendo_-_Game_Boy_Advance`) via CORS to auto-fill the official title and retail cover art. Users may disable this toggle at any time for strictly air-gapped offline execution.
- **Strict Content Security Policy (CSP):** Runtime HTTP headers enforce `connect-src 'self' blob: data: https://raw.githubusercontent.com` and `form-action 'none'`, blocking arbitrary third-party connections.
- **Web Worker Isolation:** All CPU-intensive binary tasks — GBA ROM scanning, SHA-256 hashing, PICA200 Morton/Z-order RGB565 icon swizzling, SMDH encoding, PNG/WAV synthesis, Emscripten WASM orchestration (`bannertool` / `makerom`), and `.zip` Build Kit packaging — execute inside a dedicated Web Worker (`src/workers/pipeline.worker.ts`) using zero-copy `Transferable` `ArrayBuffer` messages where applicable.

### 2.2 Module Boundary Design
Responsibilities are strictly decoupled between pure, framework-agnostic TypeScript modules under `src/lib/` and presentation components under `src/components/`:

| Layer | Directory | Responsibility |
| --- | --- | --- |
| GBA Parser | `src/lib/gba/` | Parse ROM header fields (`0xA0–0xBD`), verify complement checksum, detect save type & RTC markers, map maker/region codes, generate deterministic synthetic demo ROMs |
| SMDH Codec | `src/lib/smdh/` | Encode and decode exact `0x36C0`-byte Nintendo 3DS `icon.bin` files with UTF-16LE localized titles and PICA200 RGB565 8x8 Morton-swizzled icons |
| Imaging & Audio | `src/lib/imaging/`, `src/lib/audio/` | Pure pixel-buffer scaling, GBA cartridge/banner composition (`48x48`, `24x24`, `256x128`), pure PNG encoding, and 16-bit PCM WAV jingle synthesis/validation |
| RSF Generator | `src/lib/rsf/` | Validate Title IDs / Product Codes and emit `makerom`-compatible YAML ROM Specification Files |
| Forwarder Config | `src/lib/forwarder/` | Generate `NATIVE_FIRM` `romfs/` files (`forwarder.cfg`, `rom_path.txt`, `retroarch.cfg`) for gpSP and mGBA |
| WASM Pipeline | `src/lib/wasm/` | Probe `/public/wasm/` for `bannertool` and `makerom` Emscripten builds and orchestrate virtual filesystem compilation without hand-rolling NCCH/CIA binaries |
| Build Kit Exporter | `src/lib/buildkit/` | Package a self-contained `.zip` archive with `icon.bin`, PNG/WAV assets, `template.rsf`, `romfs/`, and executable `build.sh` / `build.bat` scripts for local `bannertool` + `makerom` compilation |
| Web Worker Bridge | `src/workers/`, `src/lib/worker/` | Typed request/progress/response RPC bridge keeping UI rendering at 60 FPS |
| Studio UI | `src/components/`, `src/app/` | Decoupled React components, dual-screen 3DS HOME Menu live preview, binary inspectors, and interactive workbench |

---

## 3. Nintendo 3DS & GBA Binary Specifications

### 3.1 GBA ROM Header (`0x00–0xBF`)

| Offset | Length | Field | Format / Notes |
| --- | --- | --- | --- |
| `0x00–0x03` | 4 B | ROM Entry Point | 32-bit ARM branch instruction |
| `0x04–0x9F` | 156 B | Nintendo Logo | Compressed bitmap verified by GBA BIOS |
| `0xA0–0xAB` | 12 B | **Game Title** | Uppercase ASCII, zero-padded |
| `0xAC–0xAF` | 4 B | **Game Code** | 4-byte ASCII (`[Type][ShortTitle(2)][Region]`) |
| `0xB0–0xB1` | 2 B | **Maker Code** | 2-byte ASCII publisher identifier (e.g., `01` = Nintendo) |
| `0xB2` | 1 B | Fixed Value | Must equal `0x96` on valid GBA ROMs |
| `0xB3` | 1 B | Main Unit Code | `0x00` for GBA |
| `0xB4` | 1 B | Device Type | Usually `0x00` |
| `0xBC` | 1 B | Software Version | Revision byte (typically `0x00`) |
| `0xBD` | 1 B | Header Checksum | Complement check: `(-(sum(rom[0xA0..0xBC]) + 0x19)) & 0xFF` |

#### Save Type Heuristic Signatures
To assist forwarder configuration, the parser scans ROM bytes locally for Nintendo SDK ASCII markers:
- `EEPROM_V` -> EEPROM (4 Kbit / 64 Kbit)
- `SRAM_V`, `SRAM_F_V` -> SRAM (256 Kbit)
- `FLASH_V`, `FLASH512_V` -> Flash 512 Kbit (64 KB)
- `FLASH1M_V` -> Flash 1 Mbit (128 KB)
- `SIIRTC_V` -> Real-Time Clock (RTC) hardware support

---

### 3.2 SMDH (`icon.bin`) Binary Format (`0x36C0` Bytes)

An SMDH file has an exact, immutable size of **`0x36C0` bytes (14,016 bytes)**, little-endian throughout:

| Offset | Size | Section | Details |
| --- | --- | --- | --- |
| `0x0000` | `0x0004` (4 B) | Magic | ASCII `"SMDH"` (`53 4D 44 48`) |
| `0x0004` | `0x0002` (2 B) | Version | `uint16` (`0x0000`) |
| `0x0006` | `0x0002` (2 B) | Reserved | `uint16` (`0x0000`) |
| `0x0008` | `0x2000` (8,192 B) | Application Titles | 16 language entries × `0x200` (512) bytes each |
| `0x2008` | `0x0030` (48 B) | Application Settings | Ratings (16 B), Region Lockout (`uint32`), Match Maker IDs (12 B), Flags (`uint32`), EULA Version (2 B), Reserved (2 B), Default Animation Frame (`float32`), CEC ID (`uint32`) |
| `0x2038` | `0x0008` (8 B) | Reserved | Zero-padded |
| `0x2040` | `0x0480` (1,152 B) | Small Icon (`24×24`) | 3×3 grid of 8×8 Morton-tiled RGB565 blocks |
| `0x24C0` | `0x1200` (4,608 B) | Large Icon (`48×48`) | 6×6 grid of 8×8 Morton-tiled RGB565 blocks |

#### Application Title Entry (`0x200` bytes each, 16 slots)
Slots map to: Japanese (0), English (1), French (2), German (3), Italian (4), Spanish (5), Simplified Chinese (6), Korean (7), Dutch (8), Portuguese (9), Russian (10), Traditional Chinese (11), and 4 reserved slots (12–15).

| Relative Offset | Size | Field | Encoding |
| --- | --- | --- | --- |
| `+0x000` | `0x080` (128 B) | Short Description | UTF-16LE, max 64 code units, zero-padded |
| `+0x080` | `0x100` (256 B) | Long Description | UTF-16LE, max 128 code units, zero-padded |
| `+0x180` | `0x080` (128 B) | Publisher | UTF-16LE, max 64 code units, zero-padded |

#### PICA200 RGB565 Encoding & 8×8 Morton (Z-Order) Tiling
1. **Color Conversion (RGBA8888 → RGB565 LE):**
   Alpha pixels are premultiplied/composited onto an opaque background color (default `#10131C`). Optional Floyd-Steinberg error diffusion may be applied prior to quantization:
   ```text
   rgb565 = ((R >> 3) << 11) | ((G >> 2) << 5) | (B >> 3)
   byte[0] = rgb565 & 0xFF
   byte[1] = (rgb565 >> 8) & 0xFF
   ```
2. **Tile Swizzling (8×8 Morton Z-Curve):**
   The image (width $W \in \{24, 48\}$, height $H = W$) is divided into $(W/8) \times (H/8)$ macro-tiles scanned left-to-right, top-to-bottom. Within each 8×8 tile, linear output index $i \in [0, 63]$ maps to intra-tile coordinates $(x, y)$ by de-interleaving the bits of $i$:
   ```text
   x = (i & 1) | ((i & 4) >> 1) | ((i & 16) >> 2)
   y = ((i & 2) >> 1) | ((i & 8) >> 2) | ((i & 32) >> 3)
   pixel = image[(tileY * 8 + y) * W + (tileX * 8 + x)]
   ```
   This produces the canonical PICA200 tile order sequence `[0, 1, 8, 9, 2, 3, 10, 11, 16, 17, 24, 25, ...]`.

---

## 4. CIA Packaging Architecture (`bannertool` + `makerom`)

**3DS Y GBA never constructs raw NCCH, ExeFS, RomFS, TMD, Ticket, or CIA headers manually in JavaScript.** All CIA archives are produced exclusively by orchestrating official Nintendo 3DS homebrew build utilities:

1. **`bannertool`**
   - Compiles the `256×128` PNG banner artwork and 16-bit PCM WAV audio jingle (≤ 3.0 s) into a valid `banner.bin` (CBMD/CGFX + BCWAV):
     ```bash
     bannertool makebanner -i banner_256x128.png -a audio.wav -o banner.bin
     ```
   - `icon.bin` (`0x36C0` SMDH) is encoded directly by the pure TypeScript SMDH encoder (or optionally cross-generated with `bannertool makesmdh`).

2. **`makerom`**
   - Packages the `NATIVE_FIRM` forwarder ELF executable (`forwarder.elf`), `romfs/` directory, `icon.bin`, `banner.bin`, and generated `template.rsf` into an installable `.cia`:
     ```bash
     makerom -f cia -o output.cia -rsf template.rsf -elf forwarder.elf -icon icon.bin -banner banner.bin -exefslogo -target t
     ```

### Dual Delivery Modes
- **Mode A — In-Browser WebAssembly Pipeline (`/public/wasm/`):**
  When Emscripten builds of `bannertool` and `makerom` (`bannertool.js`, `bannertool.wasm`, `makerom.js`, `makerom.wasm`) plus a `NATIVE_FIRM` forwarder `.elf` (either in `/public/wasm/` or supplied locally by the user) are available, the Web Worker mounts all assets into Emscripten MEMFS, runs `bannertool` and `makerom`, and yields a downloadable `.cia` directly in the browser.
- **Mode B — Offline Build Kit Export (`.zip`):**
  Always available with zero external dependencies. Exports a complete directory archive containing `icon.bin`, `assets/` (`icon_48x48.png`, `icon_24x24.png`, `banner_256x128.png`, `audio.wav`), `template.rsf`, `romfs/` (`forwarder.cfg`, `rom_path.txt`, `retroarch.cfg`), `manifest.json`, `build.sh` (macOS/Linux), and `build.bat` (Windows).

---

## 5. NATIVE_FIRM Forwarder Configuration

Forwarders keep ROMs on the Nintendo 3DS SD card (e.g., `sdmc:/roms/gba/<game>.gba`) so the CIA remains lightweight and saves live directly on the SD card alongside your emulator configuration.

Supported engines:
- **`gpSP` (`NATIVE_FIRM` via RetroArch 3DS / gpSP forwarder):** Dynamic recompiler (dynarec) delivering full-speed GBA gameplay on both Old 3DS and New 3DS without leaving `NATIVE_FIRM`.
- **`mGBA` (`NATIVE_FIRM` via RetroArch 3DS or standalone mGBA forwarder):** Cycle-accurate emulation recommended for New 3DS / New 2DS XL systems and ROM hacks requiring strict hardware accuracy.
