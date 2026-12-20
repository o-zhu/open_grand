#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
# Use a Clang toolchain with wasm-ld. Keep the shipped module on build failure.
cc="${WASM_CC:-clang}"
tmp=$(mktemp src/audio/physical.wasm.XXXXXX)
trap 'rm -f "$tmp"' EXIT
"$cc" --target=wasm32 -std=c23 -O3 -nostdlib -msimd128 -ffast-math -fno-math-errno -fno-builtin -Wall -Wno-unused-variable -Wl,--no-entry -Wl,--strip-all -Wl,--export-dynamic -Wl,--allow-undefined -o "$tmp" src/audio/core.c
node --input-type=module -e "import fs from 'node:fs';const m=new WebAssembly.Module(fs.readFileSync(process.argv[1]));console.log(WebAssembly.Module.imports(m));new WebAssembly.Instance(m,{env:Math})" "$tmp"
chmod 644 "$tmp"
mv "$tmp" src/audio/physical.wasm
