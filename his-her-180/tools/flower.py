"""Prints the flower's geometry from a book's flower page, for src/flower.js.

    python3 tools/flower.py BOOK.pdf
"""
import re
import sys

import pdfplumber
import pypdf

from pdfpage import shapes

FLOWER_PAGE = 3


def main(path):
    reader = pypdf.PdfReader(path)
    drawn = shapes(reader, reader.pages[FLOWER_PAGE - 1])
    with pdfplumber.open(path, pages=[FLOWER_PAGE]) as pdf:
        numbers = [w for w in pdf.pages[0].extract_words() if re.fullmatch(r"\d{1,3}", w["text"])]

    def circle(s):
        left, top, right, bottom = s["box"]
        return ((left + right) / 2, (top + bottom) / 2, (right - left) / 2)

    fills = [s for s in drawn if s["fill"]]
    dots = [circle(s) for s in fills if 8 < s["box"][2] - s["box"][0] < 20]
    found = {}
    for x, y, r in dots:
        inside = [w for w in numbers if abs((w["x0"] + w["x1"]) / 2 - x) < 2 and abs((w["top"] + w["bottom"]) / 2 - y) < 4]
        assert len(inside) == 1, (x, y, inside)
        found[int(inside[0]["text"])] = (x, y, r)
    assert sorted(found) == list(range(1, 181)), len(found)

    shift_x, shift_y = 14.0, 6.08
    print("radius", sorted({round(r, 2) for *_, r in found.values()}))
    print("DOTS")
    for start in range(1, 181, 10):
        print("  " + " ".join("[%.1f, %.1f]," % (found[d][0] - shift_x, found[d][1] - shift_y) for d in range(start, start + 10)))
    print("OTHER SHAPES")
    for s in fills:
        left, top, right, bottom = s["box"]
        if right - left > 20 and right - left < 300:
            line = ""
            for seg in s["path"]:
                line += seg[0] + " ".join("%.1f %.1f" % (x - shift_x, y - shift_y) for x, y in seg[1:])
            print(" box %.1f %.1f %.1f %.1f" % (left - shift_x, top - shift_y, right - shift_x, bottom - shift_y), s["fill"],
                  line if len(s["path"]) < 8 else "%d segments" % len(s["path"]))


if __name__ == "__main__":
    main(sys.argv[1])
