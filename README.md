# 3DS Y GBA

**Create self-contained Nintendo 3DS `.cia` GBA games right in your browser — 100% client-side, with animated 3D GBA cartridges, full-cover HOME Menu icons, and zero console reboots.**

[![Live App](https://img.shields.io/badge/Live_App-yujiseto.github.io%2F3DS--Y--GBA-6366f1?style=for-the-badge)](https://yujiseto.github.io/3DS-Y-GBA/)
[![Privacy](https://img.shields.io/badge/Privacy-100%25_Client--Side-10b981?style=for-the-badge)](#privacy--security)
[![Sponsor](https://img.shields.io/badge/GitHub-Sponsor-ea4aaa?style=for-the-badge&logo=githubsponsors&logoColor=white)](https://github.com/sponsors/YujiSeto)
[![Buy Me a Coffee](https://img.shields.io/badge/Buy_Me_a_Coffee-yujiseto-ffdd00?style=for-the-badge&logo=buy-me-a-coffee&logoColor=000000)](https://buymeacoffee.com/yujiseto)

---

## Why 3DS Y GBA?

Unlike traditional `AGB_FIRM` Virtual Console injectors that reboot your Nintendo 3DS into GBA hardware mode (disabling sleep mode, HOME Menu suspend, save states, and fast-forward), **3DS Y GBA** builds self-contained **`NATIVE_FIRM`** `.cia` packages powered by **gpSP 3D** or **mGBA 0.11.0** — directly in your browser using Emscripten-compiled `bannertool` and `makerom`.

### Key Features

- **100% Client-Side Privacy** — Your `.gba` ROMs, artwork, and audio never leave your computer. All parsing, texture encoding, and `.cia` compilation run locally inside a Web Worker.
- **Automatic Artwork & Animated 3D GBA Cartridge** — Reads the GBA cartridge header (`0xA0–0xBD`) to automatically fetch:
  - Official retail **Box Art** cropped cleanly edge-to-edge (`48×48` & `24×24` **PICA200 RGB565 8×8 Morton** `icon.bin` SMDH).
  - Official transparent **Clear Logo** composited over a contrasting metallic-foil sticker on a stepped **3D GBA Cartridge** (`cartridge3d.cgfx`), paired with a transparent **GBA-outlined floating title** and custom chime audio.
- **Two Real `NATIVE_FIRM` Emulators Built In:**
  - **gpSP 3D** *(Old 3DS & New 3DS)* — ARM JIT recompiler for locked 60fps gameplay and high-speed Fast Forward.
  - **mGBA 0.11.0** *(Recommended for New 3DS / New 2DS XL)* — High audio & hardware timing accuracy (ideal for GAX Sound Engine games, RTC titles, and tricky ROM hacks) using 804 MHz CPU, L2 Cache, and Core 2 threaded video.
- **Minimalist Virtual Console Companion UI (Both Engines)** — Clean, single-layer touch deck on the bottom screen during gameplay:
  - Instant zero-pause **Save / Load / Slot 1–3** switcher with live status toast
  - Live **Fast Forward** toggle (synced with New 3DS **`ZR`**)
  - Reliable **Screen Off** backlight toggle (tap anywhere to wake without accidental clicks)
  - Always-visible **Controls** reference card + clean **Settings** overlay (**Screen Size**, **Controls `A/B` vs `B/Y`**, **Reset**, **Exit to HOME**)
- **Official 3DS Build Toolchain** — Never hand-rolls NCCH/CIA containers in JavaScript; orchestrates official `bannertool.wasm` and `makerom.wasm` compiled in CI.

---

## How to Use

1. Open **[https://yujiseto.github.io/3DS-Y-GBA/](https://yujiseto.github.io/3DS-Y-GBA/)**.
2. Drop any local `.gba` ROM — the title, 3D cartridge logo, shell color, and full-cover HOME Menu icon populate automatically.
3. Choose **gpSP** (Fast) or **mGBA** (High Accuracy — great on New 3DS/2DS XL) and click **Download .cia**.
4. Copy the `.cia` to `sdmc:/cias/` (or send wirelessly via FTPD / FBI Remote Install) and install it with **FBI**.

### Where Saves Are Stored on Your SD Card

- **gpSP 3D:** `sdmc:/3ds/gpsp3d/saves/`
- **mGBA 0.11:** `sdmc:/mGBA/forwarders/`

Each game gets an isolated save filename based on its GBA Game Code & Title, so games never overwrite one another's `.sav` or save state slots.

---

## Privacy & Security

- Zero backend upload endpoints — the site is a pure static export deployed on GitHub Pages.
- Optional cover/logo lookups only request public game metadata by 4-character GBA Game Code from `raw.githubusercontent.com` (`GameDB-GBA` & `libretro-thumbnails`).
- Every byte of your `.gba` ROM stays strictly in local browser memory.

---

## Architecture & Development

```text
src/
├── app/                     # Next.js App Router layout, styles, entry page
├── components/              # Decoupled studio UI components
├── lib/                     # Pure, framework-agnostic TypeScript modules
│   ├── audio/               # 16-bit 32 kHz stereo PCM WAV synthesizer & validator
│   ├── boxart/              # Game Code lookup + Libretro Box Art & Clear Logo resolver
│   ├── buildkit/            # Pure PKZIP writer & local Build Kit exporter
│   ├── cgfx/                # Animated 3D GBA Cartridge CGFX binary texture patcher
│   ├── forwarder/           # NATIVE_FIRM romfs metadata & save ID generator
│   ├── gba/                 # GBA header parser (0xA0–0xBD), checksum & save detector
│   ├── imaging/             # Full-bleed icon composer, GBA typography & foil label renderer
│   ├── rsf/                 # makerom YAML RSF generator with full gpSP & mGBA permissions
│   ├── smdh/                # Byte-accurate 0x36C0 SMDH & PICA200 RGB565 Morton codec
│   ├── wasm/                # Emscripten bannertool.wasm + makerom.wasm pipeline orchestrator
│   └── worker/              # Typed Web Worker RPC client
└── workers/
    └── pipeline.worker.ts   # Dedicated background Web Worker
scripts/
├── build-wasm.sh            # Emscripten build script for bannertool.wasm & makerom.wasm
├── make-cartridge3d.py      # Builds watertight stepped 3D GBA cartridge CGFX via pycgfx
├── patch-gpsp-romfs.py      # Patches gpSP 3D for standalone romfs boot + minimalist VC UI
└── patch-mgba-romfs.py      # Patches mGBA 0.11.0 for standalone romfs boot + minimalist VC UI
```

### Local Setup & Quality Checks

```bash
pnpm install
pnpm dev          # Start local dev server at http://localhost:3000

pnpm test         # Run Vitest unit suite
pnpm typecheck    # Strict TypeScript check
pnpm lint         # ESLint check
pnpm build        # Production static export
```

See [docs/SPECIFICATION.md](docs/SPECIFICATION.md) for the full Nintendo 3DS binary and architectural specification, and [.github/workflows/deploy-pages.yml](.github/workflows/deploy-pages.yml) for the automated CI toolchain (`emscripten`, `pycgfx`, `devkitARM`, and GitHub Pages deploy).

---

## Support the Project

If **3DS Y GBA** helped bring your GBA library to your Nintendo 3DS HOME Menu, consider supporting development:

- **GitHub Sponsors:** [github.com/sponsors/YujiSeto](https://github.com/sponsors/YujiSeto)
- **Buy Me a Coffee:** [buymeacoffee.com/yujiseto](https://buymeacoffee.com/yujiseto)
