#pragma once

#include <cstdio>
#include <cwchar>

// Keep the path from wmain intact through the file open on Windows.
#ifdef _WIN32
inline bool readModel(const wchar_t* path, void* data, std::size_t bytes) {
    auto* file = _wfopen(path, L"rb");
#else
inline bool readModel(const char* path, void* data, std::size_t bytes) {
    auto* file = std::fopen(path, "rb");
#endif
    const bool ok = file && std::fread(data, 1, bytes, file) == bytes;
    if (file) std::fclose(file);
    if (!ok) {
#ifdef _WIN32
        std::fwprintf(stderr, L"Failed to read %zu bytes from %ls\n", bytes, path);
#else
        std::fprintf(stderr, "Failed to read %zu bytes from %s\n", bytes, path);
#endif
    }
    return ok;
}
