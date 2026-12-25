"""Checks private/his.json and private/her.json against the PDFs.

    python3 tools/check.py --his HIS.pdf --her HER.pdf

Reads the PDFs with poppler (books.py uses pdfplumber), so the two can't share
a mistake. Fails if a word, link, line of a drawing or kind of night is missing,
added or changed, or if the parts of a page are in another order. Bangla is listed for checking by eye: these PDFs store it in
drawing order, so it can't be compared as text.
"""
import argparse
import contextlib
import io
import json
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from collections import Counter
from multiprocessing import Pool

import pypdf

from pdfpage import shapes

HEADER, FOOTER = 118, 532
BANGLA = re.compile(r"[\u0980-\u09f1\u09f4-\u09ff\ufffd\uf000-\uf8ff]")
WEEKDAYS = ["Fri", "Sat", "Sun", "Mon", "Tue", "Wed", "Thu"]


def squash(text):
    return re.sub(r"\s+", "", text)


def pdf_pages(path):
    """For each page, its text split into runs: (x, y, text). A wide gap starts a new run."""
    xml = subprocess.run(["pdftotext", "-bbox-layout", path, "-"], capture_output=True, check=True).stdout.decode()
    xml = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", xml)
    root = ET.fromstring(xml)
    ns = "{http://www.w3.org/1999/xhtml}"
    pages = []
    for page in root.iter(ns + "page"):
        runs = []
        for line in page.iter(ns + "line"):
            run, right = None, None
            for w in line.iter(ns + "word"):
                x0, x1 = float(w.get("xMin")), float(w.get("xMax"))
                if run is None or x0 - right > 5:
                    run = [x0, (float(w.get("yMin")) + float(w.get("yMax"))) / 2, ""]
                    runs.append(run)
                run[2] += w.text or ""
                right = x1
        pages.append([tuple(r) for r in runs])
    return pages


def plain(inline):
    return "".join(i if isinstance(i, str) else i.get("x", i.get("b", "")) for i in inline)


def block_text(blocks):
    """Every piece of text in a list of blocks, in order. Mirrors the format in books.py."""
    for b in blocks:
        kind = b["t"]
        if kind in ("p", "small"):
            yield plain(b["x"])
        elif kind == "h":
            yield b["x"]
        elif kind in ("ul", "ol"):
            yield from (plain(i) for i in b["items"])
        elif kind in ("card", "say"):
            yield b["title"]
            yield from block_text(b["blocks"])
        elif kind == "rows":
            for head, text in b["items"]:
                yield head
                yield plain(text)
        elif kind in ("prices", "swatches"):
            for item in b["items"]:
                yield item[0]
                if kind == "prices":
                    yield item[1]
        elif kind == "fig":
            yield from (w["t"] for w in b["svg"]["words"])
            yield b.get("head", "")
            yield plain(b.get("x", []))
        elif kind == "fill":
            yield from b["cols"]
        elif kind != "nights":
            raise ValueError(f"unknown block {kind}")


def links_in(value):
    """Every link in the page as (target, text)."""
    if isinstance(value, list):
        for v in value:
            yield from links_in(v)
    elif isinstance(value, dict):
        target = value.get("to") or value.get("url")
        if target and "x" in value:
            yield target, squash(value["x"])
        else:
            for v in value.values():
                yield from links_in(v)


class Book:
    def __init__(self, who, path):
        self.who, self.path, self.faults, self.by_eye = who, path, [], []
        self.data = json.load(open(f"private/{who}.json", encoding="utf-8"))
        self.runs = pdf_pages(path)
        self.reader = pypdf.PdfReader(path)

    def fault(self, page, text):
        self.faults.append(f"{self.who} p{page}: {text}")

    def compare(self, number, texts, furniture=()):
        """The page's text and the JSON's text must match, piece by piece and letter by letter."""
        mine = [squash(t) for t in texts if t]
        joined = "\n".join(mine)
        spare = Counter(squash(f) for f in furniture)
        letters, left = Counter(), []
        for x, y, text in self.runs[number - 1]:
            text = squash(text)
            if spare[text] > 0:
                spare[text] -= 1
                continue
            if BANGLA.search(text):
                self.by_eye.append(number)
                continue
            letters.update(text)
            if text not in joined:
                self.fault(number, f"in the PDF, not in the JSON: {text!r}")
            else:
                left.append((x, y, text))
        # Down the left edge, the page and the JSON must run in the same order.
        starts = [(y, text) for x, y, text in left
                  if x < 60 and not any(x2 < x and abs(y2 - y) < 4 for x2, y2, _ in left)]
        place = 0
        for y, text in sorted(starts):
            found = joined.find(text, place)
            if found < 0:
                self.fault(number, f"out of order: {text!r}")
            else:
                place = found
        for f, n in spare.items():
            if n > 0:
                self.fault(number, f"expected page furniture not found: {f!r}")
        extra = Counter("".join(mine))
        extra.subtract(letters)
        extra = {c: n for c, n in extra.items() if n}
        if extra and number not in self.by_eye:
            self.fault(number, f"letters differ (JSON minus PDF): {extra}")

    def compare_links(self, number, value, ignore=(), icon=None):
        """Same targets. A link broken over two lines is one link in the JSON. An icon can be a link too."""
        want, icons = set(), []
        for a in self.reader.pages[number - 1].get("/Annots", []) or []:
            a = a.get_object()
            if a.get("/Subtype") != "/Link":
                continue
            action = a.get("/A") or {}
            target = action.get("/URI") or str(a.get("/Dest") or action.get("/D")).lstrip("/")
            target = re.sub(r"^([dw])(\d+)$", lambda m: ("day-" if m[1] == "d" else "week-") + m[2], str(target))
            if target in ignore:
                continue
            if max(float(a["/Rect"][0]), float(a["/Rect"][2])) < 50:
                icons.append(target)
            else:
                want.add(target)
        if icons != ([icon] if icon else []):
            self.fault(number, f"the icon links to {icons}, not {icon}")
        have = {t for t, _ in links_in(value)}
        for target in want:
            if target not in have:
                self.fault(number, f"link to {target} is missing")
        for target in have:
            if target not in want:
                self.fault(number, f"link to {target} is not in the PDF")

    def run(self):
        d = self.data
        used = [1, 3, 4, 5, d["closing"]["pdf"]]
        ids = set(d["pages"])
        if len(d["days"]) != 180 or len(d["weeks"]) != 26 or sorted(d["order"]) != sorted(ids):
            self.fault(0, "wrong number of days, weeks or pages")
        for target, _ in links_in(d):
            ok = target.startswith("https://") or target in ids or re.fullmatch(r"(day|week)-\d+", target)
            if not ok:
                self.fault(0, f"link to nowhere: {target}")

        c = d["cover"]
        self.compare(1, [c["brand"], c["tag"], c["kicker"], *c["title"], *c["lines"], c["foot"]])
        self.compare(3, [" ".join(d["flower"])], [str(n) for n in range(1, 181)] + ["180"])
        self.compare(4, [d["contents"]["kicker"], " ".join(d["contents"]["title"]), *(t for t, _ in d["contents"]["items"])], ["The flower"])
        self.compare(5, [d["weekList"]["kicker"], " ".join(d["weekList"]["title"]),
                         *(f"{i}. {' '.join(w['title'])}" for i, w in enumerate(d["weeks"], 1)),
                         *(f"Day {i * 7 + 1}" for i in range(26))], ["The flower"])
        self.compare(d["closing"]["pdf"], [d["closing"]["text"]], ["The flower"])

        for name, page in d["pages"].items():
            n = page["pdf"]
            used.append(n)
            numbers = [str(i + 1) for b in page["blocks"] if b["t"] == "ol" for i in range(len(b["items"]))]
            furniture = ["The flower"] + numbers
            if any(b["t"] == "nights" for b in page["blocks"]):
                legend = next(b["legend"] for b in page["blocks"] if b["t"] == "nights")
                furniture += legend + WEEKDAYS + [f"Week {w}" for w in range(1, 27)]
                self.nights(n)
            texts = [page["kicker"], *page["title"], *block_text(page["blocks"])]
            for gone in page.get("leftOut", []):
                print(f"  {self.who} p{n}, left out on purpose: {gone}")
                texts.append(gone)
            if len(page.get("leftOut", [])) > 1 or any("Adobe Reader" not in g for g in page.get("leftOut", [])):
                self.fault(n, "only the sentence about Adobe Reader may be left out")
            self.compare(n, texts if not page.get("leftOut") else [page["kicker"], *page["title"], "".join(texts[3:])], furniture)
            self.compare_links(n, page["blocks"], ignore=("flower",))
            self.figures(n, page["blocks"])

        for i, week in enumerate(d["weeks"], 1):
            n = week["pdf"]
            used.append(n)
            days = [str(x) for x in range(i * 7 - 6, min(i * 7, 180) + 1)]
            self.compare(n, [f"Week {i}", week["dates"], *week["title"], plain(week["intro"]),
                             *(t for row in week["rows"] for t in row), *week["ask"]],
                         ["The flower"] + days + WEEKDAYS[:len(days)])

        for i, day in enumerate(d["days"], 1):
            n = day["pdf"]
            used.append(n)
            texts = [day["date"], f"Day {i}", day["title"], plain(day["body"])]
            for part in ("tonight", "move", "mind"):
                texts += [day[part]["head"], *(c for c, _ in day[part].get("chips", [])), plain(day[part].get("text", []))]
            self.compare(n, texts, ["The flower", f"Week {(i + 6) // 7}"])
            linked = [day["body"], day["tonight"], day["mind"], day["move"].get("text", [])]
            self.compare_links(n, linked, ignore=("flower", f"week-{(i + 6) // 7}"), icon=day["move"].get("to"))

        if sorted(used) != list(range(1, len(self.reader.pages) + 1)):
            self.fault(0, f"pages not used once each: {sorted(set(range(1, len(self.reader.pages) + 1)) ^ set(used))}")
        return self

    def figures(self, number, blocks):
        """Each white card that holds a drawing must have become one figure, with every line of it."""
        drawn = shapes(self.reader, self.reader.pages[number - 1])
        cards = {s["box"] for s in drawn if s["fill"] == "#ffffff" and s["box"][2] - s["box"][0] > 100 and s["box"][3] - s["box"][1] > 50}
        want = []
        for left, top, right, bottom in sorted(cards, key=lambda c: (round(c[1]), c[0])):
            inside = [s for s in drawn if s["box"] not in cards
                      and left < (s["box"][0] + s["box"][2]) / 2 < right and top < (s["box"][1] + s["box"][3]) / 2 < bottom]
            if sum(1 for s in inside if s["stroke"]) >= 3:
                want.append(len(inside))
        figures = [b["svg"] for b in blocks if b["t"] == "fig"]
        have = [len(f["shapes"]) for f in figures if not f.get("open")]
        if want != have:
            self.fault(number, f"lines per drawing are {want} in the PDF, {have} in the JSON")

    def nights(self, number):
        """The all-nights page has a full dot, a ring or a small dot per day. The day pages must agree."""
        accent = {"his": "#f5dc4b", "her": "#c2255c"}[self.who]
        kinds = {accent: "full", "#ffffff": "ring", "#a3b8ae": "small"}
        found = {}
        for s in shapes(self.reader, self.reader.pages[number - 1]):
            left, top, right, bottom = s["box"]
            x, y = (left + right) / 2, (top + bottom) / 2
            if s["fill"] in kinds and 165 < y < 525 and right - left < 12:
                column, row = round((x - 75) / 32), round((y - 176) / 12.985)
                found.setdefault(row * 7 + column + 1, kinds[s["fill"]])
        days = self.data["days"]
        wrong = [i for i, d in enumerate(days, 1) if found.get(i) != d["night"]]
        # On the day pages, full and ring nights have a highlighted step, and each kind has one heading of its own.
        wrong += [i for i, d in enumerate(days, 1) if (d["night"] == "small") == any(strong for _, strong in d["tonight"]["chips"])]
        heads = {k: {d["tonight"]["head"] for d in days if d["night"] == k} for k in ("full", "ring", "small")}
        if wrong or len(found) != 180 or len(heads["full"]) != 1 or len(heads["ring"]) != 1 or heads["ring"] & heads["small"] or heads["full"] & heads["small"]:
            self.fault(number, f"nights differ from the day pages: {sorted(set(wrong))[:12]} (found {len(found)}, headings {[len(h) for h in heads.values()]})")


def check(job):
    who, path = job
    said = io.StringIO()
    with contextlib.redirect_stdout(said):
        book = Book(who, path).run()
        print(f"{who}: {len(book.reader.pages)} pages, {len(book.faults)} differences, Bangla to check by eye on {sorted(set(book.by_eye))}")
    return said.getvalue(), book.faults


def main():
    args = argparse.ArgumentParser()
    args.add_argument("--his", required=True)
    args.add_argument("--her", required=True)
    paths = args.parse_args()
    with Pool(2) as pool:
        results = pool.map(check, [("his", paths.his), ("her", paths.her)])
    faults = [f for _, found in results for f in found]
    print("".join(said for said, _ in results), end="")
    for f in faults[:60]:
        print(" ", f)
    sys.exit(1 if faults else 0)


if __name__ == "__main__":
    main()
