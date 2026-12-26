#!/bin/bash
# Build Chop's standalone media executables for Linux or Windows from the same
# pinned sources as build-media.sh. Run on x86-64 Linux or WSL:
#   bash build-media-linux.sh linux /path/to/output
#   bash build-media-linux.sh win32 /path/to/output
# Needs gcc, g++, make, nasm, cmake, pkg-config and zlib headers. The Windows
# target also needs mingw-w64 with POSIX threads and its zlib. On Ubuntu:
#   apt install build-essential nasm cmake pkg-config zlib1g-dev \
#     gcc-mingw-w64-x86-64-posix g++-mingw-w64-x86-64-posix libz-mingw-w64-dev
set -euo pipefail
target=${1:?Pass linux or win32}
sources=$(cd "$(dirname "$0")" && pwd)
script=$(basename "$0")
out=${2:?Pass an output directory}
case $target in linux | win32) ;; *) echo "Unknown target $target" >&2 && exit 1 ;; esac
mkdir -p "$out/bin" "$out/sources"
out=$(cd "$out" && pwd)
work=$(mktemp -d /tmp/chop-media.XXXXXXXX)
trap 'rm -rf "$work"' EXIT
cd "$work"
fetch() {
  local name=$1 url=$2 digest=$3 archive="$out/sources/$1"
  if [[ -f "$sources/$name" ]]; then
    [[ "$sources/$name" -ef "$archive" ]] || cp "$sources/$name" "$archive"
  elif [[ ! -f "$archive" ]]; then
    curl -fsSL --proto '=https' --retry 3 "$url" -o "$archive"
  fi
  echo "$digest  $archive" | sha256sum -c -
  mkdir "${name%%.*}"
  tar -xf "$archive" --strip-components 1 -C "${name%%.*}"
}
# Keep these in step with build-media.sh.
fetch x264.tar.gz https://codeload.github.com/mirror/x264/tar.gz/c24e06c2e184345ceb33eb20a15d1024d9fd3497 \
  090d730e867fc63631782a1287974635d1237d0fa7c6fd1d09fd543620a56689
fetch ffmpeg.tar.xz https://ffmpeg.org/releases/ffmpeg-8.1.4.tar.xz \
  8155bdaf6640bfcec206d543a152832d1737a225eb64edf7d9e4f912f0f04bac
fetch whisper.tar.gz https://codeload.github.com/ggml-org/whisper.cpp/tar.gz/refs/tags/v1.9.6 \
  7ab15dc88022d2425ad94dcffd8abbf1b6d7018089b4e48d6b40780738e0b445
[[ "$sources/$script" -ef "$out/sources/$script" ]] || cp "$sources/$script" "$out/sources/"
cp ffmpeg/COPYING.GPLv2 "$out/sources/FFmpeg-GPLv2.txt"
cp x264/COPYING "$out/sources/x264-COPYING.txt"
cp whisper/LICENSE "$out/sources/whisper.cpp-LICENSE.txt"

export PKG_CONFIG_LIBDIR="$work/deps/lib/pkgconfig"
unset PKG_CONFIG_PATH CPATH LIBRARY_PATH
jobs=$(nproc)
x264=() ffmpeg=() whisper=() suffix=""
if [[ $target == win32 ]]; then
  cross=x86_64-w64-mingw32-
  suffix=.exe
  x264=(--host=x86_64-w64-mingw32 --cross-prefix=$cross)
  # Schannel ships with Windows. Everything else is linked into the binaries.
  ffmpeg=(--arch=x86_64 --target-os=mingw32 --cross-prefix=$cross
    --pkg-config=pkg-config --extra-ldflags=-static --enable-schannel)
  whisper=(-DCMAKE_SYSTEM_NAME=Windows -DCMAKE_SYSTEM_PROCESSOR=x86_64
    -DCMAKE_C_COMPILER=${cross}gcc-posix -DCMAKE_CXX_COMPILER=${cross}g++-posix
    -DCMAKE_RC_COMPILER=${cross}windres -DCMAKE_EXE_LINKER_FLAGS=-static)
  # ggml asks Windows 11 not to park its threads. Older mingw-w64 headers, as in
  # Ubuntu 22.04, don't declare that API yet.
  if ! printf '#include <windows.h>\nTHREAD_POWER_THROTTLING_STATE t;\n' |
    ${cross}gcc-posix -D_WIN32_WINNT=0x0A00 -fsyntax-only -x c - 2>/dev/null; then
    cat >"$work/threads.h" <<'HEADER'
#pragma once
#ifndef _WIN32_WINNT
#define _WIN32_WINNT 0x0A00
#endif
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#define THREAD_POWER_THROTTLING_CURRENT_VERSION 1
#define THREAD_POWER_THROTTLING_EXECUTION_SPEED 0x1
#define ThreadPowerThrottling 3
typedef struct {
  ULONG Version, ControlMask, StateMask;
} THREAD_POWER_THROTTLING_STATE;
HEADER
    whisper+=("-DCMAKE_C_FLAGS=-include $work/threads.h")
  fi
else
  # glibc and zlib come from the system. Don't depend on its C++ runtime.
  whisper=("-DCMAKE_EXE_LINKER_FLAGS=-static-libstdc++ -static-libgcc")
fi
(
  cd x264
  ./configure --prefix="$work/deps" --enable-static --enable-pic --disable-cli --disable-opencl "${x264[@]}"
  make -j"$jobs" install
)
(
  cd ffmpeg
  ./configure --disable-autodetect --disable-debug --disable-doc --disable-ffplay \
    --enable-gpl --enable-libx264 --enable-zlib --pkg-config-flags=--static "${ffmpeg[@]}" ||
    { tail -40 ffbuild/config.log && exit 1; }
  make -j"$jobs" ffmpeg$suffix ffprobe$suffix
  cp ffmpeg$suffix ffprobe$suffix "$out/bin/"
)
cmake -S whisper -B build -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF \
  -DGGML_NATIVE=OFF -DGGML_BLAS=OFF -DGGML_OPENMP=OFF -DGGML_CCACHE=OFF \
  -DWHISPER_BUILD_TESTS=OFF "${whisper[@]}"
cmake --build build --target whisper-cli --parallel "$jobs"
cp build/bin/whisper-cli$suffix "$out/bin/"

# Keep toolchain libraries out of the binaries.
for tool in "$out/bin/"*; do
  if [[ $target == win32 ]]; then
    ${cross}strip "$tool"
    extra=$(${cross}objdump -p "$tool" | sed -n 's/.*DLL Name: //p' |
      grep -iE '^(lib|zlib)' || true)
  else
    strip "$tool"
    extra=$(objdump -p "$tool" | sed -n 's/.*NEEDED *//p' |
      grep -vE '^(ld-linux-x86-64\.so\.2|lib(c|m|z|dl|rt|pthread)\.so\.[0-9]+)$' || true)
  fi
  if [[ -n $extra ]]; then
    echo "Unexpected library dependency in $tool: $extra" >&2
    exit 1
  fi
done
