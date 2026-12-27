# 3DS Y GBA

**3DS Y GBA** is a 100% client-side web studio for creating Nintendo 3DS `.cia` GBA forwarders with custom icons and banners that run in **`NATIVE_FIRM`** mode via **gpSP** or **mGBA** — without rebooting your console into `AGB_FIRM`.

## Highlights

- **Absolute Client-Side Privacy:** Your `.gba` ROMs, artwork, and audio clips never leave your browser. No server upload routes exist, strict CSP headers (`connect-src 'self' blob: data: https://raw.githubusercontent.com`) allow only optional read-only cover lookups by 4-char Game Code, and heavy work executes locally inside a dedicated Web Worker.
- **Instant Drop-to-Build Flow & Auto Cover Art:** Drop a `.gba` ROM to automatically read its header, resolve the official commercial title & retail box art directly in the browser (via `GameDB-GBA` + `libretro-thumbnails`), render the live 3DS HOME Menu icon/banner, and export in one click — with all advanced SMDH/RSF/audio tools neatly tucked under **Customize & Advanced Settings**.
- **Authentic GBA Header Parser:** Reads Game Title (`0xA0–0xAB`), Game Code (`0xAC–0xAF`), Maker Code (`0xB0–0xB1`), Nintendo logo presence, complement checksum (`0xBD`), save-type markers (`EEPROM`, `SRAM`, `FLASH512`, `FLASH1M`), and RTC detection (`SIIRTC_V`).
- **Byte-Accurate SMDH (`icon.bin`) Encoder & Decoder:** Produces exact `0x36C0`-byte (14,016-byte) Nintendo 3DS SMDH files with UTF-16LE localized titles and **PICA200 RGB565 8×8 Morton/Z-order swizzled** `48×48` and `24×24` icons, plus live binary round-trip verification in the Dual-Screen 3DS HOME Menu Preview.
- **Icon, Banner & Audio Studio:** Generates custom `48×48` / `24×24` icons, `256×128` 3DS HOME Menu banners, and 16-bit PCM `.wav` jingles completely offline.
- **Real `bannertool` & `makerom` Orchestration:** Never hand-rolls NCCH/CIA containers in JavaScript. Supports both in-browser Emscripten WASM execution (`/public/wasm/`) and zero-dependency **Build Kit `.zip`** export with ready-to-run `build.sh` (macOS/Linux) and `build.bat` (Windows) scripts.

## Project Structure

```text
src/
├── app/                     # Next.js App Router layout, styles, entry page
├── components/              # Decoupled presentation & studio UI components
├── lib/                     # Pure, framework-agnostic TypeScript modules
│   ├── audio/               # 16-bit PCM WAV synthesizer & validator
│   ├── buildkit/            # Deterministic ZIP writer & Build Kit exporter
│   ├── forwarder/           # NATIVE_FIRM gpSP / mGBA romfs config generator
│   ├── gba/                 # GBA ROM header parser, publisher map, demo ROM builder
│   ├── imaging/             # Pure RGBA pixel buffer composer & PNG encoder
│   ├── rsf/                 # makerom YAML RSF generator & validator
│   ├── smdh/                # 0x36C0 SMDH binary encoder/decoder & PICA200 Morton codec
│   ├── wasm/                # Emscripten bannertool + makerom pipeline orchestrator
│   └── worker/              # Typed Web Worker RPC client
└── workers/
    └── pipeline.worker.ts   # Dedicated background Web Worker
docs/
└── SPECIFICATION.md         # Full binary & architectural technical specification
public/wasm/
└── README.md                # Guide to drop Emscripten WASM binaries for in-browser CIA builds
scripts/
└── build-wasm.sh            # Reference Emscripten build script for bannertool & makerom
```

## Getting Started

```bash
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). You can drop any local `.gba` ROM or click **Load Demo ROM** to synthesize a valid test ROM in memory and explore the entire pipeline immediately.

## Quality Checks

```bash
pnpm test       # Run Vitest unit suite (GBA parser, SMDH PICA200 round-trip, RSF, ZIP, PNG, WAV)
pnpm typecheck  # Strict TypeScript check
pnpm lint       # ESLint check
pnpm build      # Production Next.js build
```

## Enabling In-Browser `.cia` Compilation (WASM)

See [public/wasm/README.md](public/wasm/README.md) and [scripts/build-wasm.sh](scripts/build-wasm.sh) for instructions on compiling `bannertool` and `makerom` to Emscripten WebAssembly and placing the resulting artifacts in `public/wasm/`. Even without WASM binaries installed, **Export Build Kit `.zip`** works out of the box and generates all verified binary assets (`icon.bin`, `banner_256x128.png`, `audio.wav`, `template.rsf`, `romfs/*`, `build.sh`, `build.bat`).

## Technical Specification

Read the full binary and architectural documentation in [docs/SPECIFICATION.md](docs/SPECIFICATION.md).
