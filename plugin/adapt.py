"""Compile the repository's scalar/WASM translation unit as a per-instance C++ type."""
import re
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]/"src/audio/lune"

def inline(path):
    return re.sub(r'^#include "(.+)"', lambda m: inline(path.parent/m[1]),
                  path.read_text(), flags=re.M)

src = inline(root/"piano.c")
def replace(old, new):
    global src
    if src.count(old) != 1:
        raise ValueError("Review native adapter after solver change: " + old)
    src = src.replace(old,new)

src = re.sub(r"^extern double .*;$", "", src, flags=re.M)
src = re.sub(r"^static const ", "inline static const ",src,flags=re.M)
src = re.sub(r"^static ", "", src, flags=re.M)
replace('#define API __attribute__((visibility("default")))','#define API')
replace('v->age=-(int)(p->flight*rate+.5);','v->age=0;')
# Precomputation, grouping, damper updates and vectorized reflections now
# belong to the shared C engine. Native instances only change strike timing.
# C declares these as double functions. C++ <math.h> would silently
# pick float overloads for loss coefficients and change long decays.
src = "".join(f"static double {fn}(double x) {{ return ::{fn}(x); }}\n"
              for fn in ("sin","cos","exp","sqrt")) + src
macros = re.findall(r'^#define (\w+)', src, flags=re.M)
Path(sys.argv[1]).write_text("#include <math.h>\n#define ROOM\nstruct Lune {\n"+src+
    "\n};\n#undef ROOM\n"+''.join('#undef '+m+'\n' for m in macros))
