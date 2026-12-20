#!/bin/bash
# Pass the optional output directory and .component to test without installation.
set -eu
base="$(cd "$(dirname "$0")" && pwd)"
out="${1:-$base/build/verify}"
mkdir -p "$out"
xcrun clang++ -std=c++17 -Wall -Wextra -O3 "$base/verify.mm" -framework AudioToolbox -framework CoreFoundation -o "$out/verify"
"$out/verify" "$out/Afterlight.wav" "${@:2}"
