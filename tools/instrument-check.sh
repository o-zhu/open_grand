#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p private/instrument assets/instrument
embree="${EMBREE_PREFIX:?Set EMBREE_PREFIX to your Embree 4 installation root}"
tbb="${TBB_PREFIX:?Set TBB_PREFIX to your oneTBB installation root}"
"${CXX:-c++}" -O3 -std=c++20 -pthread -Wall -Wextra \
    -I"$embree/include" -L"$embree/lib" -Wl,-rpath,"$(cd "$embree/lib" && pwd)" -Wl,-rpath,"$(cd "$tbb/lib" && pwd)" \
    tools/instrument-clearance.cpp -lembree4 -o private/instrument/clearance
for shift in 0 1 1.275 2.55; do
  echo "Action shift $shift mm"
  SHIFT_MM=$shift node tests/instrument-clearance.mjs
done
