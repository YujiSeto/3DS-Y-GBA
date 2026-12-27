#!/usr/bin/env bash
set -euo pipefail

# Turnkey Docker build for ALL browser CIA packaging artifacts:
#   1. bannertool.js + bannertool.wasm (Emscripten)
#   2. makerom.js + makerom.wasm       (Emscripten)
#   3. gpsp_standalone.elf             (devkitARM: patched bheppe/gpsp-3d auto-booting romfs:/game.gba)
#   4. forwarder_gpsp.elf              (devkitARM: bheppe/iconmaker-3ds forwarder)
#
# Usage:
#   pnpm wasm:docker

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
EMSDK_IMAGE="${EMSDK_IMAGE:-emscripten/emsdk:3.1.74}"
DEVKITARM_IMAGE="${DEVKITARM_IMAGE:-devkitpro/devkitarm:latest}"

if ! command -v docker >/dev/null 2>&1; then
  echo "Error: docker not found in PATH." >&2
  exit 1
fi

if ! docker info >/dev/null 2>&1; then
  echo "Error: Docker daemon is not running. Start Docker Desktop and re-run 'pnpm wasm:docker'." >&2
  exit 1
fi

echo "==> [1/2] Compiling bannertool.wasm & makerom.wasm inside ${EMSDK_IMAGE}..."
docker run --rm \
  -v "${ROOT_DIR}:/workspace" \
  -w /workspace \
  "${EMSDK_IMAGE}" \
  bash -c "./scripts/build-wasm.sh"

echo "==> [2/2] Compiling gpsp_standalone.elf & forwarder_gpsp.elf inside ${DEVKITARM_IMAGE}..."
docker run --rm \
  -v "${ROOT_DIR}:/workspace" \
  -w /workspace \
  "${DEVKITARM_IMAGE}" \
  bash -c '
    set -euo pipefail
    export DEVKITPRO=/opt/devkitpro
    export DEVKITARM=$DEVKITPRO/devkitARM
    export CTRULIB=$DEVKITPRO/libctru
    export PATH="$DEVKITPRO/tools/bin:$DEVKITARM/bin:$PATH"

    dkp-pacman -S --needed --noconfirm 3ds-curl >/dev/null

    WORK="/workspace/.wasm-build"
    mkdir -p "$WORK" /workspace/public/wasm

    if [ ! -d "$WORK/gpsp-3d" ]; then
      git clone --depth 1 https://github.com/bheppe/gpsp-3d.git "$WORK/gpsp-3d"
    fi
    python3 /workspace/scripts/patch-gpsp-romfs.py "$WORK/gpsp-3d/gpsp3ds/source/main.c"

    make -C "$WORK/gpsp-3d" platform=ctr PROFILE=1 -j$(nproc)
    mkdir -p "$WORK/gpsp-3d/gpsp3ds/lib/lib" "$WORK/gpsp-3d/gpsp3ds/gen"
    cp "$WORK/gpsp-3d/gpsp_libretro_ctr.a" "$WORK/gpsp-3d/gpsp3ds/lib/lib/libgpsp.a"

    pushd "$WORK/gpsp-3d/gpsp3ds" >/dev/null
    picasso -o gen/uishader.shbin -h gen/uishader.shbin.h res/uishader.v.pica res/uishader.g.pica
    (cd gen && raw2c uishader.shbin)
    make -f gpsp3d.mk CORE=.. -j$(nproc)
    cp gpsp3d.elf /workspace/public/wasm/gpsp_standalone.elf
    popd >/dev/null

    if [ ! -d "$WORK/iconmaker-3ds" ]; then
      git clone --depth 1 https://github.com/bheppe/iconmaker-3ds.git "$WORK/iconmaker-3ds"
    fi
    make -C "$WORK/iconmaker-3ds/forwarder"
    cp "$WORK/iconmaker-3ds/forwarder/forwarder.elf" /workspace/public/wasm/forwarder_gpsp.elf
  '

echo "==> All browser CIA toolchain artifacts are ready in public/wasm/:"
ls -lh "${ROOT_DIR}/public/wasm/"
