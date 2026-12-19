#!/bin/bash
# يبني ملف التثبيت لويندوز من لينكس. يحتاج: g++-mingw-w64-x86-64, unzip, python3, nsis.
set -euo pipefail
export LC_ALL=C.UTF-8
cd "$(dirname "$0")/.."
VER=32.2.2
SUM=4d6e40e3ab155f56b30de517380566a206d74b63cdf5ad49aa596924768f97e1
W=${OBS_WORK:-$PWD/vendor/work}; mkdir -p "$W/x" "$W/inc" vendor
[ -f "$W/obs.zip" ] || curl -fL -o "$W/obs.zip" "https://github.com/obsproject/obs-studio/releases/download/$VER/OBS-Studio-$VER-Windows-x64.zip"
echo "$SUM  $W/obs.zip" | sha256sum -c -
[ -d "$W/src/libobs" ] || GIT_LFS_SKIP_SMUDGE=1 git clone -q --depth 1 --branch $VER https://github.com/obsproject/obs-studio "$W/src"
unzip -qo "$W/obs.zip" -d "$W/x"

# القطع المطلوبة فقط: بلا واجهة OBS ولا المتصفح ولا خادم التحكم عن بعد.
O=vendor/obs; mkdir -p $O/bin/64bit $O/obs-plugins/64bit $O/data/obs-plugins
for f in obs libobs-d3d11 libobs-winrt w32-pthreads zlib libcurl libx264-164 srt librist datachannel avcodec-62 avdevice-62 avfilter-11 avformat-62 avutil-60 swresample-6 swscale-9; do cp "$W/x/bin/64bit/$f.dll" $O/bin/64bit/; done
for f in obs-ffmpeg-mux obs-nvenc-test obs-qsv-test obs-amf-test; do cp "$W/x/bin/64bit/$f.exe" $O/bin/64bit/; done
for m in image-source obs-ffmpeg obs-filters obs-outputs obs-transitions obs-x264 obs-nvenc obs-qsv11 rtmp-services win-dshow win-wasapi win-capture; do
  cp "$W/x/obs-plugins/64bit/$m.dll" $O/obs-plugins/64bit/
  [ ! -d "$W/x/data/obs-plugins/$m" ] || (cd "$W/x/data/obs-plugins" && find "$m" -type f ! -path '*/locale/*' ! -name '*.pdb') | while read -r f; do install -D -m 644 "$W/x/data/obs-plugins/$f" "$O/data/obs-plugins/$f"; done
  [ ! -f "$W/x/data/obs-plugins/$m/locale/en-US.ini" ] || install -D -m 644 "$W/x/data/obs-plugins/$m/locale/en-US.ini" "$O/data/obs-plugins/$m/locale/en-US.ini"
done
cp -r "$W/x/data/libobs" $O/data/

x86_64-w64-mingw32-objdump -p "$W/x/bin/64bit/obs.dll" | python3 -c "
import re,sys
t=sys.stdin.read(); t=t[t.index('[Ordinal/Name Pointer] Table'):]
print('LIBRARY obs.dll\nEXPORTS'); print('\n'.join(re.findall(r'^\s*\[\s*\d+\]\s+(?:\+base\[\s*\d+\]\s+[0-9a-f]+\s+)?(\S+)\$',t,re.M)))" > "$W/obs.def"
x86_64-w64-mingw32-dlltool -d "$W/obs.def" -l "$W/libobs.a"
printf '#pragma once\n#define OBS_RELEASE_CANDIDATE 0\n#define OBS_BETA 0\n' > "$W/inc/obsconfig.h"
(cd engine && x86_64-w64-mingw32-windres engine.rc -O coff -o "$W/engine.res")
x86_64-w64-mingw32-g++-posix -std=c++17 -O2 -s -static -I"$W/inc" -I"$W/src/libobs" -o $O/bin/64bit/studio-engine.exe engine/engine.cpp "$W/engine.res" -L"$W" -lobs
[ "${1:-}" != engine ] || exit 0
npx electron-builder --win dir --x64 --publish never
APP=$(sed -n "s/.*APP = '\(.*\)'.*/\1/p" src/shared/brand.js); V=$(node -p "require('./package.json').version"); E="$(node -p "require('./package.json').build.productName || require('./package.json').productName").exe"
(cd build && makensis -V2 -INPUTCHARSET UTF8 -DAPPNAME="$APP" -DVERSION="$V" -DEXE="$E" -DSRC="$PWD/../dist/win-unpacked" -DOUT="$PWD/../dist/Broadcast-Studio-Setup-$V.exe" installer.nsi)
ls -la dist/*.exe
