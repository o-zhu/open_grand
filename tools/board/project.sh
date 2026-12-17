#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
cc="${WASM_CC:-clang}"
"$cc" --target=wasm32 -O3 -nostdlib -msimd128 -ffast-math -fno-builtin -Wall -Wextra \
  -Wl,--no-entry -Wl,--strip-all -Wl,--export-dynamic -o src/board/project.wasm src/board/project.c
chmod 644 src/board/project.wasm
