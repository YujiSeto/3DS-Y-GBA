#!/usr/bin/env bash
set -euo pipefail

# Verified Emscripten build script compiling pinned upstream versions of
# carstene1ns/3ds-bannertool and 3DSGuy/Project_CTR (makerom) into /public/wasm/.
#
# Prerequisites:
#   - Emscripten SDK (emcc / em++) in PATH
#   - git
#
# Usage:
#   ./scripts/build-wasm.sh

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_DIR="${ROOT_DIR}/public/wasm"
WORK_DIR="${ROOT_DIR}/.wasm-build"

BANNERTOOL_REF="734d33be79fd3f8c29c6296158f06ac7c5ca9dcb"
PROJECT_CTR_REF="d52c2b0e788c2d085763d7c5dcc4b2edd9ffb7d8"

if ! command -v emcc >/dev/null 2>&1; then
  echo "Error: emcc not found. Activate Emscripten SDK or use 'pnpm wasm:docker'." >&2
  exit 1
fi

mkdir -p "${OUT_DIR}" "${WORK_DIR}"

COMMON_FLAGS=(
  "-O3"
  "-sMODULARIZE=1"
  "-sEXPORT_ES6=1"
  "-sINVOKE_RUN=0"
  "-sEXIT_RUNTIME=1"
  "-sALLOW_MEMORY_GROWTH=1"
  "-sMAXIMUM_MEMORY=512MB"
  "-sSTACK_SIZE=4MB"
  "-sFORCE_FILESYSTEM=1"
  "-sEXPORTED_RUNTIME_METHODS=['FS','callMain']"
)

echo "==> [1/2] Compiling bannertool (pinned ${BANNERTOOL_REF:0:8}) to WebAssembly..."
if [ ! -d "${WORK_DIR}/3ds-bannertool" ]; then
  git clone https://github.com/carstene1ns/3ds-bannertool.git "${WORK_DIR}/3ds-bannertool"
fi
git -C "${WORK_DIR}/3ds-bannertool" checkout -q "${BANNERTOOL_REF}"

pushd "${WORK_DIR}/3ds-bannertool" >/dev/null
# Clang/Emscripten forbids initializing a VLA (`u8 pad[padLength] = {0};` where padLength <= 4)
sed -i.bak 's/u8 pad\[padLength\] = {0};/u8 pad[4] = {0};/g' source/3ds/lz11.cpp
em++ -std=c++17 \
  -DVERSION=\"1.2.3\" \
  -DSTBI_ONLY_PNG -DSTBI_NO_LINEAR -DSTBI_NO_STDIO \
  -DSTB_VORBIS_NO_PUSHDATA_API -DSTB_VORBIS_NO_STDIO \
  -DDR_WAV_NO_STDIO \
  -Isource -Isource/pc \
  source/main.cpp source/log.cpp source/types.cpp source/utils.cpp \
  source/3ds/cbmd.cpp source/3ds/cwav.cpp source/3ds/lz11.cpp \
  source/pc/stb_image.cpp source/pc/stb_vorbis.cpp source/pc/dr_wav.cpp \
  "${COMMON_FLAGS[@]}" \
  -sEXPORT_NAME=createBannertool \
  -o "${OUT_DIR}/bannertool.js"
popd >/dev/null

echo "==> [2/2] Compiling makerom (pinned ${PROJECT_CTR_REF:0:8}) to WebAssembly..."
if [ ! -d "${WORK_DIR}/Project_CTR" ]; then
  git clone https://github.com/3DSGuy/Project_CTR.git "${WORK_DIR}/Project_CTR"
fi
git -C "${WORK_DIR}/Project_CTR" checkout -q "${PROJECT_CTR_REF}"

pushd "${WORK_DIR}/Project_CTR/makerom" >/dev/null
emcc -std=c11 -D_GNU_SOURCE \
  -Wno-unused-value -Wno-unused-but-set-variable -Wno-deprecated-non-prototype \
  -Isrc \
  -Ideps/libmbedtls/include \
  -Ideps/libblz/include \
  -Ideps/libyaml/include \
  src/*.c \
  deps/libmbedtls/src/*.c \
  deps/libblz/src/*.c \
  deps/libyaml/src/*.c \
  "${COMMON_FLAGS[@]}" \
  -sEXPORT_NAME=createMakerom \
  -o "${OUT_DIR}/makerom.js"
popd >/dev/null

echo "==> Built WebAssembly modules in ${OUT_DIR}:"
ls -lh "${OUT_DIR}/bannertool.js" "${OUT_DIR}/bannertool.wasm" "${OUT_DIR}/makerom.js" "${OUT_DIR}/makerom.wasm"
