cmake_minimum_required(VERSION 3.22)
project(OpenGrandNative VERSION 0.2.0 LANGUAGES C CXX)
if(APPLE)
    enable_language(OBJC OBJCXX)
endif()
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

option(OPEN_GRAND_AVX2 "Enable AVX2 instructions on MSVC x64" ON)

if(MSVC)
    add_compile_options(
        $<$<CONFIG:Release>:/O2>
        $<$<CONFIG:Release>:/Oi>
        $<$<CONFIG:Release>:/Ot>
        /fp:precise
    )
    if(OPEN_GRAND_AVX2)
        add_compile_options(/arch:AVX2)
    endif()
    add_compile_definitions(_CRT_SECURE_NO_WARNINGS)
endif()

set(JUCE_DIR "" CACHE PATH "Optional local checkout of JUCE 8.0.10")
if(JUCE_DIR)
    add_subdirectory("${JUCE_DIR}" juce)
else()
    include(FetchContent)
    FetchContent_Declare(JUCE GIT_REPOSITORY https://github.com/juce-framework/JUCE.git GIT_TAG 8.0.10 GIT_SHALLOW TRUE)
    FetchContent_MakeAvailable(JUCE)
endif()

find_package(Python3 REQUIRED COMPONENTS Interpreter)
set(AUDIO ${CMAKE_CURRENT_SOURCE_DIR}/../src/audio)
file(GLOB_RECURSE solver CONFIGURE_DEPENDS "${AUDIO}/lune/*.h" "${AUDIO}/lune/*.c")

add_custom_command(
    OUTPUT ${CMAKE_CURRENT_BINARY_DIR}/Lune.inc
    COMMAND Python3::Interpreter ${CMAKE_CURRENT_SOURCE_DIR}/adapt.py ${CMAKE_CURRENT_BINARY_DIR}/Lune.inc
    DEPENDS adapt.py simd.h ${solver}
    VERBATIM
)

juce_add_binary_data(GrandData SOURCES EbonyGrand.png ../src/audio/lune.bin ../LICENSE ../NOTICE.txt)

if(APPLE)
    set(GRAND_FORMATS AU VST3 Standalone)
else()
    set(GRAND_FORMATS VST3 Standalone)
endif()

juce_add_plugin(Grand
    COMPANY_NAME "Open Grand"
    BUNDLE_ID org.opengrand.instrument
    PLUGIN_MANUFACTURER_CODE OZhu
    PLUGIN_CODE Ogpn
    FORMATS ${GRAND_FORMATS}
    ICON_BIG ../src/apple-touch-icon.png
    PRODUCT_NAME "Open Grand"
    IS_SYNTH TRUE
    NEEDS_MIDI_INPUT TRUE
    VST3_CATEGORIES Instrument Piano
    AU_SANDBOX_SAFE TRUE
    AU_MAIN_TYPE kAudioUnitType_MusicDevice
)

target_sources(Grand PRIVATE Processor.cpp ${CMAKE_CURRENT_BINARY_DIR}/Lune.inc)
target_include_directories(Grand PRIVATE ${CMAKE_CURRENT_BINARY_DIR} ${CMAKE_CURRENT_SOURCE_DIR})
target_compile_definitions(Grand PUBLIC JUCE_WEB_BROWSER=0 JUCE_USE_CURL=0 JUCE_VST3_CAN_REPLACE_VST2=0 JUCE_DISPLAY_SPLASH_SCREEN=0)
target_link_libraries(Grand PRIVATE GrandData juce::juce_audio_utils PUBLIC juce::juce_recommended_config_flags)

add_executable(GrandCheck EXCLUDE_FROM_ALL check.cpp)
target_link_libraries(GrandCheck PRIVATE Grand)
target_include_directories(GrandCheck PRIVATE $<TARGET_PROPERTY:Grand,INCLUDE_DIRECTORIES>)
target_compile_definitions(GrandCheck PRIVATE $<TARGET_PROPERTY:Grand,COMPILE_DEFINITIONS>)

if(MSVC)
    set(GEN_REF_SCRIPT ${CMAKE_CURRENT_BINARY_DIR}/gen_ref_msvc.py)
    file(WRITE ${GEN_REF_SCRIPT} [===[
import pathlib, re, sys
audio_dir = pathlib.Path(sys.argv[1])
out_path = pathlib.Path(sys.argv[2])

def read(rel):
    return (audio_dir / rel).read_text(encoding='utf-8')

def inline_includes(src, base):
    def repl(m):
        inc = m.group(1)
        p = base / inc
        if p.exists():
            return inline_includes(p.read_text(encoding='utf-8'), p.parent)
        return m.group(0)
    return re.sub(r'^\s*#include\s+"([^"]+)"\s*$', repl, src, flags=re.M)

piano = inline_includes(read('lune/piano.c'), audio_dir / 'lune')
# Strip Clang-specific pragmas and attributes
piano = re.sub(r'^\s*#pragma\s+clang\b.*$', '', piano, flags=re.M)
piano = piano.replace('__attribute__((always_inline))', '__forceinline')
piano = piano.replace('__attribute__((visibility("default")))', '')
piano = piano.replace('__builtin_fabsf', 'fabsf')
# Replace GCC/Clang vector typedefs with a tiny exact-math C++ struct
piano = piano.replace('typedef float Vec __attribute__((vector_size(16)));', 'typedef RefVec4 Vec;')
piano = piano.replace('typedef float room_vec __attribute__((vector_size(16)));', 'typedef RefVec4 room_vec;')
piano = piano.replace('typedef float Slice __attribute__((vector_size(16),aligned(1),may_alias));', 'typedef RefVec4 Slice;')
# Replace C99 compound literals (Vec){0} / (room_vec){0} / Vec proj={0};
piano = piano.replace('(Vec){0}', 'RefVec4{}')
piano = piano.replace('(room_vec){0}', 'RefVec4{}')
piano = piano.replace('Vec proj={0};', 'RefVec4 proj{};')
# Slice unaligned loads/stores on float* inside room_block
piano = piano.replace('*(Slice*)(l+t+1)', 'RefVec4::loadu(l+t+1)')
piano = piano.replace('*(Slice*)(r+t+1)', 'RefVec4::loadu(r+t+1)')
piano = piano.replace('*(Slice*)(l+t)', 'RefVec4::loadu(l+t)')
piano = piano.replace('*(Slice*)(r+t)', 'RefVec4::loadu(r+t)')
piano = piano.replace('*(Slice*)(dst+t)+=u*a+v*b+p*c+q*e;', 'RefVec4::add_storeu(dst+t, u*a+v*b+p*c+q*e);')
# Remove conflicting C extern math declarations in C++
piano = re.sub(r'^extern\s+double\s+[^;]+;\s*$', '', piano, flags=re.M)
# Avoid C++ reserved name collision with `new` or global `init` - wrap internals in anonymous namespace
header = r'''// Auto-generated MSVC-compatible wrapper around untouched src/audio/lune/piano.c
#include <cmath>
#include <cstring>
#define ROOM
namespace ref_impl {
static inline double sin(double x) { return ::sin(x); }
static inline double cos(double x) { return ::cos(x); }
static inline double exp(double x) { return ::exp(x); }
static inline double sqrt(double x) { return ::sqrt(x); }
struct RefVec4 {
    float v[4]{};
    float& operator[](int i) { return v[i]; }
    float operator[](int i) const { return v[i]; }
    static RefVec4 loadu(const float* p) { return {{p[0], p[1], p[2], p[3]}}; }
    static void add_storeu(float* p, const RefVec4& a) {
        p[0] += a.v[0]; p[1] += a.v[1]; p[2] += a.v[2]; p[3] += a.v[3];
    }
    RefVec4 operator+(const RefVec4& o) const { return {{v[0]+o.v[0], v[1]+o.v[1], v[2]+o.v[2], v[3]+o.v[3]}}; }
    RefVec4 operator-(const RefVec4& o) const { return {{v[0]-o.v[0], v[1]-o.v[1], v[2]-o.v[2], v[3]-o.v[3]}}; }
    RefVec4 operator*(const RefVec4& o) const { return {{v[0]*o.v[0], v[1]*o.v[1], v[2]*o.v[2], v[3]*o.v[3]}}; }
    RefVec4 operator+(float s) const { return {{v[0]+s, v[1]+s, v[2]+s, v[3]+s}}; }
    RefVec4 operator*(float s) const { return {{v[0]*s, v[1]*s, v[2]*s, v[3]*s}}; }
    RefVec4& operator+=(const RefVec4& o) {
        v[0]+=o.v[0]; v[1]+=o.v[1]; v[2]+=o.v[2]; v[3]+=o.v[3];
        return *this;
    }
};
'''
footer = r'''
extern "C" void alignFlight(void){
    for(int j=0;j<5;j++) for(int i=0;i<88;i++){
        Strike* s=&bank.model.branch[j][i];
        s->life-=s->flight;
        s->flight=0;
    }
}
} // namespace ref_impl
'''
# Mark the API functions extern "C" so parity.cpp links cleanly
for sig in [
    'API int parameterBytes(void)',
    'API int immutableBytes(void)',
    'API void controls(float voice,float room,float reflection,int stop)',
    'API void* params(void)',
    'API void space(int on)',
    'API void reset(void)',
    'API void init(int hz)',
    'API void event(int kind,int m,float v)',
    'API int motion(int m)',
    'API int ringing(void)',
    'API float* render(int n)',
]:
    piano = piano.replace(sig, 'extern "C" ' + sig)

out_path.write_text(header + piano + footer, encoding='utf-8')
]===])
    set(REF_MSVC_CPP ${CMAKE_CURRENT_BINARY_DIR}/reference_msvc.cpp)
    add_custom_command(
        OUTPUT ${REF_MSVC_CPP}
        COMMAND Python3::Interpreter ${GEN_REF_SCRIPT} ${AUDIO} ${REF_MSVC_CPP}
        DEPENDS ${GEN_REF_SCRIPT} ${solver}
        VERBATIM
    )
    add_executable(GrandParity EXCLUDE_FROM_ALL parity.cpp ${REF_MSVC_CPP} ${CMAKE_CURRENT_BINARY_DIR}/Lune.inc)
else()
    add_executable(GrandParity EXCLUDE_FROM_ALL parity.cpp reference.c ${CMAKE_CURRENT_BINARY_DIR}/Lune.inc)
endif()
target_include_directories(GrandParity PRIVATE ${CMAKE_CURRENT_BINARY_DIR} ${CMAKE_CURRENT_SOURCE_DIR})

add_executable(GrandBench EXCLUDE_FROM_ALL bench.cpp ${CMAKE_CURRENT_BINARY_DIR}/Lune.inc)
target_include_directories(GrandBench PRIVATE ${CMAKE_CURRENT_BINARY_DIR} ${CMAKE_CURRENT_SOURCE_DIR})

if(MINGW)
    target_link_options(GrandParity PRIVATE -municode)
    target_link_options(GrandBench PRIVATE -municode)
endif()

enable_testing()
add_test(NAME SolverParity COMMAND GrandParity ${AUDIO}/lune.bin)
add_test(NAME PluginChecks COMMAND GrandCheck)
if(WIN32)
    # A single legacy code page cannot represent both scripts.
    set(UNICODE_MODEL "${CMAKE_CURRENT_BINARY_DIR}/Piano 한글 ไทย/lune.bin")
    configure_file("${AUDIO}/lune.bin" "${UNICODE_MODEL}" COPYONLY)
    add_test(NAME SolverParityUnicodePath COMMAND GrandParity "${UNICODE_MODEL}")
endif()
