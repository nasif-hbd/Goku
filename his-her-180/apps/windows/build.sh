#!/bin/sh
# Makes his-her-180.exe here, and his-her-180-pc.zip with it inside, as many places let no one download an .exe. Needs gcc-mingw-w64-x86-64, and Python with Pillow for the icon.
set -eu
cd "$(dirname "$0")"
made=$(mktemp -d)
trap 'rm -r "$made"' EXIT
python3 -c 'import sys; from PIL import Image
Image.open("../../public/icons/his-her-512.png").save(sys.argv[1], sizes=[(n, n) for n in (16, 20, 24, 32, 40, 48, 64, 128, 256)])' "$made/app.ico"
x86_64-w64-mingw32-windres -I "$made" app.rc "$made/app.o"
x86_64-w64-mingw32-gcc -municode -mwindows -O2 -s -Wall -Wextra -Wno-unused-parameter -static \
  -Wl,--dynamicbase,--nxcompat,--high-entropy-va main.c "$made/app.o" -o his-her-180.exe -lshlwapi
python3 -m zipfile -c his-her-180-pc.zip his-her-180.exe
