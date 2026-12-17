#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p private/instrument assets/instrument
embree="${EMBREE_PREFIX:?Set EMBREE_PREFIX to your Embree 4 installation root}"
tbb="${TBB_PREFIX:?Set TBB_PREFIX to your oneTBB installation root}"
"${CXX:-c++}" -O3 -std=c++20 -pthread -Wall -Wextra \
    -I"$embree/include" -L"$embree/lib" -Wl,-rpath,"$(cd "$embree/lib" && pwd)" -Wl,-rpath,"$(cd "$tbb/lib" && pwd)" \
    tools/instrument-light.cpp -lembree4 -o private/instrument/light
node tools/instrument-shade.mjs
node tools/instrument-pack.mjs
node tools/motion.mjs
