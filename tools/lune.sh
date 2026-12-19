#!/bin/sh
# Requires Zig 0.14.1. ZIG may also be an absolute path to the compiler.
set -eu
cd "$(dirname "$0")/.."
zig=${ZIG:-zig}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
compile(){
  "$zig" cc -target wasm32-freestanding -O3 -ffast-math -fno-builtin -nostdlib \
    -msimd128 "$3" -c "src/audio/$2" -o "$tmp/$1.o"
  "$zig" wasm-ld --no-entry --export-dynamic --allow-undefined --strip-all \
    "$tmp/$1.o" -o "$tmp/$1.wasm"
  node -e 'new WebAssembly.Instance(new WebAssembly.Module(require("node:fs").readFileSync(process.argv[1])),{env:Math})' "$tmp/$1.wasm"
}
compile lune lune/piano.c -DROOM
compile mechanism core.c -DMECHANISM_ONLY
for name in lune mechanism; do
  cp "$tmp/$name.wasm" src/audio/
  chmod 644 "src/audio/$name.wasm"
done
