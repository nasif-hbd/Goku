#!/bin/sh
# Makes his-her-180.exe here, its installer his-her-180-setup.exe, and his-her-180-pc-setup.zip with the installer inside,
# as many places let no one download an .exe. Needs gcc-mingw-w64-x86-64, nsis, and Python with Pillow for the icon.
set -eu
cd "$(dirname "$0")"
made=$(mktemp -d)
trap 'rm -r "$made"' EXIT
python3 -c 'import sys; from PIL import Image
Image.open("../../public/icons/his-her-512.png").save(sys.argv[1], sizes=[(n, n) for n in (16, 20, 24, 32, 40, 48, 64, 128, 256)])' "$made/app.ico"
# The flower at the side of the installer's window, on the colour of its own icon.
python3 -c 'import sys; from PIL import Image
flower = Image.open("../../public/icons/his-her-maskable-512.png").convert("RGB").resize((328, 328), Image.LANCZOS)
picture = Image.new("RGB", (328, 628), flower.getpixel((2, 2)))
picture.paste(flower, (0, 150))
picture.save(sys.argv[1])' "$made/side.bmp"
x86_64-w64-mingw32-windres -I "$made" app.rc "$made/app.o"
x86_64-w64-mingw32-gcc -municode -mwindows -O2 -s -Wall -Wextra -Wno-unused-parameter -static \
  -Wl,--dynamicbase,--nxcompat,--high-entropy-va main.c "$made/app.o" -o his-her-180.exe -lshlwapi
makensis -V2 -WX -DICON="$made/app.ico" -DPICTURE="$made/side.bmp" setup.nsi
python3 -m zipfile -c his-her-180-pc-setup.zip his-her-180-setup.exe
