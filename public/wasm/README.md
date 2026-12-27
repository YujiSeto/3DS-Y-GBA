# WebAssembly Toolchain Directory (`/public/wasm/`)

Place Emscripten-compiled `bannertool` and `makerom` artifacts here to enable **one-click in-browser `.cia` compilation** directly inside the **3DS Y GBA** Web Worker.

## Expected Files

| File | Required | Description |
| --- | --- | --- |
| `bannertool.js` | Yes (for WASM mode) | Emscripten modularized JS loader (`MODULARIZE=1`, `EXPORT_ES6=1`, `EXPORT_NAME=createBannertool`) |
| `bannertool.wasm` | Yes (for WASM mode) | WebAssembly binary for `bannertool` |
| `makerom.js` | Yes (for WASM mode) | Emscripten modularized JS loader (`MODULARIZE=1`, `EXPORT_ES6=1`, `EXPORT_NAME=createMakerom`) |
| `makerom.wasm` | Yes (for WASM mode) | WebAssembly binary for `makerom` |
| `forwarder_gpsp.elf` | Optional | Precompiled 3DS ARM11 `NATIVE_FIRM` gpSP forwarder stub ELF (can also be provided locally in the UI) |
| `forwarder_mgba.elf` | Optional | Precompiled 3DS ARM11 `NATIVE_FIRM` mGBA forwarder stub ELF (can also be provided locally in the UI) |

## Building `bannertool` and `makerom` with Emscripten

**Option A — Turnkey Docker Build (Recommended, zero local SDK setup):**

```bash
pnpm wasm:docker
```

**Option B — GitHub Actions CI Build:**
Trigger the manual workflow `.github/workflows/build-wasm.yml` in GitHub Actions and download the `3ds-y-gba-wasm-toolchain` artifact into `public/wasm/`.

**Option C — Local `emsdk` Build:**

```bash
./scripts/build-wasm.sh
```

Required Emscripten linker flags expected by `src/lib/wasm/pipeline.ts`:

```bash
-sMODULARIZE=1 \
-sEXPORT_ES6=1 \
-sINVOKE_RUN=0 \
-sEXIT_RUNTIME=1 \
-sALLOW_MEMORY_GROWTH=1 \
-sEXPORTED_RUNTIME_METHODS='["FS","callMain"]'
```

## Fallback Mode (No WASM Required)

If these files are absent, **3DS Y GBA** automatically runs in **Build Kit Mode**, allowing you to export a self-contained `.zip` archive containing:
- `icon.bin` (`0x36C0` PICA200 Morton-swizzled RGB565 SMDH)
- `assets/icon_48x48.png`, `assets/icon_24x24.png`, `assets/banner_256x128.png`, `assets/audio.wav`
- `template.rsf`
- `romfs/` (`forwarder.cfg`, `rom_path.txt`, `retroarch.cfg`)
- `build.sh` (macOS/Linux) and `build.bat` (Windows)
