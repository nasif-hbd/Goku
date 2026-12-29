"""Turns the two books into private/his.json and private/her.json.

    python3 tools/books.py --his HIS.pdf --her HER.pdf

private/ is ignored by git, because this repository is public. The format is
described in tools/README.md; run tools/check.py afterwards.
"""
import argparse
import json
import logging
import os
import re
from multiprocessing import Pool

import pdfplumber
import pypdf

from pdfpage import links, rows, shapes, words

logging.getLogger("pdfminer").setLevel(logging.ERROR)

ACCENT = {"his": "#f5dc4b", "her": "#c2255c"}
BANGLA_FILE = "private/bangla.json"
MENU_FILE = "private/menu.json"


# ---------- reading pages ----------

def read(job):
    path, numbers = job
    reader, out = pypdf.PdfReader(path), {}
    with pdfplumber.open(path, pages=numbers) as pdf:
        for p in pdf.pages:
            page = reader.pages[p.page_number - 1]
            found, taps = words(p), links(page)
            for w in found:
                x, y = (w["x0"] + w["x1"]) / 2, w["base"] - w["size"] / 3
                for left, top, right, bottom, to in taps:
                    if left - 1 < x < right + 1 and top - 1 < y < bottom + 1:
                        w["link"] = target(to)
            # Only the reference pages have drawings that matter here.
            plain = any(w["size"] in (31.5, 33.0) for w in found)
            out[p.page_number] = dict(words=found, links=taps, shapes=[] if plain else shapes(reader, page))
    return out


def target(name):
    name = name.lstrip("/")
    return re.sub(r"^([dw])(\d+)$", lambda m: ("day-" if m[1] == "d" else "week-") + m[2], name)


# ---------- text ----------

def is_bold(w):
    return w["font"] in ("bold", "semibold")


def glue(before, w, new_line):
    """What goes between two words: nothing, or a space."""
    if new_line:
        return "" if before["text"].endswith("-") else " "
    return " " if w["x0"] - before["x1"] > 1 else ""


def text(lines):
    return "".join(i if isinstance(i, str) else i.get("x", i.get("b")) for i in inline(lines))


def inline(lines):
    """Lines of words as a list of plain strings, {b: bold} and {to/url, x: link}."""
    parts, before = [], None
    for line in lines:
        for i, w in enumerate(line):
            gap = glue(before, w, i == 0) if before else ""
            kind = None
            if is_bold(w):
                kind = ("link", w["link"]) if w.get("link") else ("bold",)
            if parts and parts[-1][0] == kind:
                parts[-1][1] += gap + w["text"]
            else:
                if gap and parts and parts[-1][0] is None:
                    parts[-1][1] += gap
                elif gap:
                    if kind is None:
                        w = dict(w, text=gap + w["text"])
                    else:
                        parts.append([None, gap])
                parts.append([kind, w["text"]])
            before = w
    out = []
    for kind, t in parts:
        if kind is None:
            out.append(t)
        elif kind[0] == "bold":
            out.append({"b": t})
        else:
            out.append({"url" if kind[1].startswith("https://") else "to": kind[1], "x": t})
    return out


def paragraphs(lines):
    """Splits lines where the gap between them is wider than normal line spacing."""
    out = []
    for line in lines:
        if out and line[0]["base"] - out[-1][-1][0]["base"] < 1.75 * line[0]["size"]:
            out[-1].append(line)
        else:
            out.append([line])
    return out


def split(line, gap=9):
    """One line as separate runs wherever there is a wide gap."""
    runs = [[line[0]]]
    for a, b in zip(line, line[1:]):
        if b["x0"] - a["x1"] > gap:
            runs.append([])
        runs[-1].append(b)
    return runs


def title_of(lines, size):
    big = [w for line in lines for w in line if w["size"] == size]
    plain = [[w for w in line if w["font"] == "bold" and w["size"] == size] for line in lines]
    accent = [[w for w in line if w["font"] == "serif" and w["size"] == size] for line in lines]
    assert big, "no title"
    return [text([l for l in plain if l]), text([l for l in accent if l])]


# ---------- drawings ----------

def figure(box, shape_list, lines, open_=False):
    """The shapes and words inside a box, relative to its corner."""
    left, top, right, bottom = box
    at = lambda p: "%s %s" % (num(p[0] - left), num(p[1] - top))
    out = []
    for s in shape_list:
        d, circle = "", None
        points = [p for seg in s["path"] for p in seg[1:]]
        x0, y0, x1, y1 = s["box"]
        cx, cy, r = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2
        ends = [seg[-1] for seg in s["path"] if len(seg) > 1]
        if len(ends) > 7 and abs((x1 - x0) - (y1 - y0)) < 0.15 and r > 1 and \
                all(abs(((x - cx) ** 2 + (y - cy) ** 2) ** 0.5 - r) < 0.12 for x, y in ends):
            circle = [num(cx - left), num(cy - top), num(r)]
        else:
            for seg in s["path"]:
                d += seg[0] + " ".join(at(p) for p in seg[1:])
        item = {"c": circle} if circle else {"d": d}
        if s["fill"]:
            item["f"] = s["fill"]
        if s["stroke"]:
            item.update(s=s["stroke"], w=num(s["width"]))
            if s["cap"]:
                item["cap"] = ["butt", "round", "square"][s["cap"]]
            if s["join"]:
                item["join"] = ["miter", "round", "bevel"][s["join"]]
            if s["dash"]:
                item["dash"] = " ".join(str(num(v)) for v in s["dash"])
        if s["opacity"] < 1:
            item["o"] = num(s["opacity"])
        out.append(item)
    labels = []
    for line in lines:
        for run in split(line, 5):
            end = run[-1]["x1"] > right - 9
            item = dict(t=text([run]), x=num((run[-1]["x1"] if end else run[0]["x0"]) - left), y=num(run[0]["base"] - top), z=run[0]["size"])
            if end:
                item["end"] = True
            if is_bold(run[0]):
                item["bold"] = True
                if run[0]["size"] > 11:
                    item["dark"] = True
            labels.append(item)
    svg = dict(w=num(right - left), h=num(bottom - top), shapes=out, words=labels)
    if open_:
        svg["open"] = True
    return svg


def num(v):
    v = round(v, 2)
    return int(v) if v == int(v) else v


# ---------- pages of the book that aren't days or weeks ----------

class Reference:
    def __init__(self, who, number, page, bangla):
        self.who, self.number, self.bangla = who, number, bangla.get(who, {}).get(str(number))
        lines = rows([w for w in page["words"] if w["base"] < 537])
        self.kicker = text([lines[0]])
        self.title = title_of(lines, 26.2)
        header = max(l[0]["base"] for l in lines if l[0]["size"] == 26.2) + 10
        self.lines = [l for l in lines if l[0]["base"] > header]
        body = [s for s in page["shapes"] if s["box"][1] > header and s["box"][3] < 531 and s["box"][2] - s["box"][0] < 300]
        self.drawn = body
        size = lambda s: (s["box"][2] - s["box"][0], s["box"][3] - s["box"][1])
        filled = [s for s in body if s["fill"]]
        self.rules = [s["box"][1] for s in filled if size(s)[0] > 250 and size(s)[1] < 1.2]
        self.bullets = [(s["box"][1] + s["box"][3]) / 2 for s in filled if 4 < size(s)[0] < 6.5 and 4 < size(s)[1] < 6.5 and s["box"][0] < 24]
        self.white = [s["box"] for s in filled if s["fill"] == "#ffffff" and size(s)[0] > 100 and size(s)[1] > 50]
        self.dark = [s["box"] for s in filled if s["fill"] == "#11302a" and size(s)[0] > 250 and size(s)[1] > 50]
        self.swatches = [s for s in filled if 55 < size(s)[0] < 136 and 15 < size(s)[1] < 42]
        self.blocks, self.left_out = [], []

    def inside(self, box, lines=None):
        return [l for l in (self.lines if lines is None else lines)
                if box[0] - 1 < l[0]["x0"] and l[-1]["x1"] < box[2] + 1 and box[1] < l[0]["base"] < box[3]]

    def add(self, kind, item, **more):
        """Adds to the list block being built, or starts one."""
        if self.blocks and self.blocks[-1]["t"] == kind and all(self.blocks[-1].get(k) == v for k, v in more.items()):
            self.blocks[-1]["items"].append(item)
        else:
            self.blocks.append(dict(t=kind, items=[item], **more))

    def parse(self):
        first = self.lines[0][0]
        if first["size"] == 9.7:
            self.timeline()
        if any(b["size"] == 9.4 and b["text"] == "Fri" for l in self.lines for b in l):
            self.night_grid()
        queue = [(b[1], "white", b) for b in self.white if b[3] - b[1] > 50 and b[1] > self.lines_from()] + [(b[1], "dark", b) for b in self.dark]
        queue.sort(key=lambda q: (round(q[0]), q[2][0]))
        while self.lines or queue:
            if queue and (not self.lines or queue[0][0] < self.lines[0][0]["base"]):
                _, kind, box = queue.pop(0)
                self.dark_card(box) if kind == "dark" else self.white_card(box)
            else:
                self.flow()
        page = dict(pdf=self.number, kicker=self.kicker, title=self.title, blocks=self.blocks)
        if self.left_out:
            page["leftOut"] = self.left_out
        return page

    def lines_from(self):
        return getattr(self, "used_to", 0)

    # --- boxes ---

    def dark_card(self, box):
        lines = self.inside(box)
        self.lines = [l for l in self.lines if l not in lines]
        if any(w["font"].startswith("bangla") for l in lines for w in l):
            assert self.bangla, f"{self.who} p{self.number}: type the Bangla into {BANGLA_FILE}"
            self.blocks.append(dict(t="say", lang="bn", title=self.bangla["title"],
                                    blocks=[dict(t="p", x=[p]) for p in self.bangla["paragraphs"]]))
        else:
            self.blocks.append(dict(t="say", lang="en", title=text([lines[0]]),
                                    blocks=[dict(t="p", x=inline(p)) for p in paragraphs(lines[1:])]))

    def white_card(self, box):
        lines = self.inside(box)
        head = lines[0][0] if lines else None
        if head and head["size"] == 13.5 and head["font"] == "bold":
            self.lines = [l for l in self.lines if l not in lines]
            self.blocks.append(dict(t="card", title=text([lines[0]]), blocks=[dict(t="p", x=inline(p)) for p in paragraphs(lines[1:])]))
        elif head and head["size"] == 10.1:
            self.lines = [l for l in self.lines if l not in lines]
            count = len({round(s["box"][1]) for s in self.drawn if s["fill"] == "#d8e2dc" and s["box"][3] - s["box"][1] < 1.2 and box[1] < s["box"][1] < box[3]})
            self.blocks.append(dict(t="fill", cols=[text([r]) for r in split(lines[0])], rows=count))
        else:
            self.drawing(box, lines)

    def drawing(self, box, lines):
        self.lines = [l for l in self.lines if l not in lines]
        # By its middle, because a line may run past the edge of the card, which cuts it off.
        middle = lambda s: ((s["box"][0] + s["box"][2]) / 2, (s["box"][1] + s["box"][3]) / 2)
        inside = [s for s in self.drawn if s["box"] != box and box[0] < middle(s)[0] < box[2] and box[1] < middle(s)[1] < box[3]]
        block = dict(t="fig", svg=figure(box, inside, lines))
        half = box[2] - box[0] < 200
        # A caption under the drawing: a bold name, then smaller text, in the same column.
        column = lambda w: not half or (w["x0"] < 158) == (box[0] < 158)
        below = [[w for w in l if column(w)] for l in self.lines if l[0]["base"] > box[3]]
        below = [l for l in below if l]
        name = 11.2 if half else 13.5
        if below and below[0][0]["size"] == name and below[0][0]["font"] == "bold" and below[0][0]["base"] - box[3] < 30:
            caption, words_used = [], list(below[0])
            for l in below[1:]:
                last = words_used[-1]["base"]
                if l[0]["size"] not in (11.4, 10.3) or l[0]["base"] - last > 1.75 * l[0]["size"]:
                    break
                caption.append(l)
                words_used += l
            block.update(head=text([below[0]]), x=inline(caption))
            ids = {id(w) for w in words_used}
            self.lines = [l for l in ([w for w in l if id(w) not in ids] for l in self.lines) if l]
        if half:
            block["half"] = True
        self.blocks.append(block)

    def timeline(self):
        """The one drawing that isn't on a card: from its first small label to its last."""
        small = [l for l in self.lines if l[0]["size"] == 9.7]
        box = (21, small[0][0]["base"] - 12, 296, small[-1][0]["base"] + 6)
        lines = [l for l in self.lines if box[1] < l[0]["base"] < box[3]]
        inside = [s for s in self.drawn if box[1] <= s["box"][1] and s["box"][3] <= box[3]]
        self.lines = [l for l in self.lines if l not in lines]
        self.blocks.append(dict(t="fig", svg=figure(box, inside, lines, open_=True)))
        self.used_to = box[3]

    def night_grid(self):
        legend = [text([r]) for r in split(self.lines[0])]
        self.blocks.append(dict(t="nights", legend=legend))
        self.lines = [l for l in self.lines[1:] if l[0]["size"] != 9.4]
        kinds = {ACCENT[self.who]: "full", "#ffffff": "ring", "#a3b8ae": "small"}
        self.nights = {}
        for s in self.drawn:
            x0, y0, x1, y1 = s["box"]
            if s["fill"] in kinds and x1 - x0 < 12 and y0 > 165 and x0 > 60:
                self.nights[round(((y0 + y1) / 2 - 176) / 12.985) * 7 + round(((x0 + x1) / 2 - 75) / 32) + 1] = kinds[s["fill"]]
        assert sorted(self.nights) == list(range(1, 181))
        self.swatches, self.white = [], []

    # --- running text ---

    def take(self, n):
        taken, self.lines = self.lines[:n], self.lines[n:]
        return taken

    def follow(self, test, size=None):
        """Takes the lines after this one that belong to it."""
        out = []
        while self.lines:
            l = self.lines[0]
            before = out[-1] if out else self.last
            if not test(l) or l[0]["base"] - before[0]["base"] > 1.75 * l[0]["size"]:
                break
            out += self.take(1)
        return out

    def flow(self):
        swatch = [s for s in self.swatches if s["box"][1] < self.lines[0][0]["base"]]
        if swatch:
            return self.swatch_row(swatch)
        line = self.take(1)[0]
        self.last = line
        first = line[0]
        size, x = first["size"], first["x0"]
        body = lambda l: l[0]["size"] == size or l[0]["font"] == "bangla"

        if size == 12.7 and first["text"].isdigit():
            rest = [line[1:]] + self.follow(lambda l: l[0]["x0"] > 38 and l[0]["size"] != 12.7)
            self.add("ol", inline(rest))
        elif size == 13.5:
            self.blocks.append(dict(t="h", x=text([line])))
        elif 30 < x < 38:
            centre = first["base"] - size / 3
            assert any(abs(centre - b) < 5 for b in self.bullets), (self.number, text([line]))
            starts = lambda l: any(abs(l[0]["base"] - size / 3 - b) < 5 for b in self.bullets)
            self.add("ul", inline([line] + self.follow(lambda l: 30 < l[0]["x0"] < 38 and not starts(l))))
        elif size == 11.2:
            lines = [line] + self.follow(lambda l: l[0]["size"] == 11.2 and not any(line[0]["base"] < r < l[0]["base"] for r in self.rules))
            cost = lambda w: w["x0"] > 200 and w["font"] in ("semibold", "bangla-medium")
            self.add("prices", [text([[w for w in l if not cost(w)] for l in lines]), text([[w for w in l if cost(w)] for l in lines if any(map(cost, l))])])
        elif first["font"] == "bold" and len(split(line)) == 2:
            head, rest = split(line)
            lines = [rest] + self.follow(lambda l: l[0]["x0"] > 100)
            self.add("rows", [text([head]), inline(lines)], side=True)
        elif first["font"] == "bold" and all(w["font"] == "bold" for w in line):
            lines = self.follow(lambda l: l[0]["font"] != "bold" and l[0]["size"] == size)
            assert lines, (self.number, text([line]))
            self.add("rows", [text([line]), inline(lines)])
        else:
            lines = [line] + self.follow(body)
            self.blocks.append(dict(t="small" if size == 10.5 else "p", x=inline(lines)))
        self.trim_rows()

    def trim_rows(self):
        """Drops the one sentence that is only true of a PDF."""
        b = self.blocks[-1]
        if b["t"] != "rows":
            return
        item = b["items"][-1]
        if len(item[1]) == 1 and isinstance(item[1][0], str):
            m = re.search(r" [^.]*Adobe Reader\.$", item[1][0])
            if m:
                self.left_out.append(m[0].strip())
                item[1][0] = item[1][0][:m.start()]

    def swatch_row(self, found):
        self.swatches = [s for s in self.swatches if s not in found]
        labels = self.take(1)[0]
        for s in sorted(found, key=lambda s: (round(s["box"][1]), s["box"][0])):
            x0, y0, x1, y1 = s["box"]
            name = text([[w for w in labels if x0 - 2 < (w["x0"] + w["x1"]) / 2 < x1 + 2]])
            assert name, (self.number, s["box"])
            marks = [t for t in self.drawn if t["stroke"] and not t["fill"] and x0 - 1 <= t["box"][0] and t["box"][2] <= x1 + 1 and y0 - 1 <= t["box"][1] and t["box"][3] <= y1 + 1]
            struck = any(len(t["path"]) == 2 for t in marks)
            self.add("swatches", [name, s["fill"], struck], cols=len(found))


# ---------- days, weeks and the pages around them ----------

def day_page(number, page):
    lines = rows([w for w in page["words"] if w["base"] < 535])
    at = lambda size: [l for l in lines if l[0]["size"] == size]
    parts = []
    for l in lines:
        first = l[0]
        if first["size"] == 10.9 and first["x0"] > 50 and first["font"] == "bold":
            parts.append(dict(head=text([l]), lines=[], top=first["base"]))
        elif first["size"] == 9.9:
            parts[-1].setdefault("chips", []).extend([text([r]), r[0]["font"] == "semibold"] for r in split(l, 8))
        elif first["size"] == 10.9 and first["x0"] > 50:
            parts[-1]["lines"].append(l)
    assert len(parts) == 3, (number, parts)
    body = at(13.7)
    assert len(paragraphs(body)) == 1, number
    day = dict(pdf=number, date=text(at(10.9)[:1]), title=text(at(20.2)), body=inline(body))
    for name, p in zip(("tonight", "move", "mind"), parts):
        day[name] = dict(head=p["head"])
        if "chips" in p:
            day[name]["chips"] = p["chips"]
        if p["lines"]:
            day[name]["text"] = inline(p["lines"])
    # The footprints beside "move" are a link with no words on it.
    for left, top, right, bottom, to in page["links"]:
        covered = [w for w in page["words"] if left - 1 < (w["x0"] + w["x1"]) / 2 < right + 1 and top - 1 < w["base"] - w["size"] / 3 < bottom + 1]
        if not covered:
            assert "to" not in day["move"] and abs((top + bottom) / 2 - parts[1]["top"]) < 30, number
            day["move"]["to"] = target(to)
    known = {10.9, 31.5, 20.2, 13.7, 9.9}
    assert all(l[0]["size"] in known for l in lines), number
    n = int(re.fullmatch(r"Day (\d+)", text(at(31.5)))[1])
    return n, day


def week_page(number, page):
    lines = rows([w for w in page["words"] if w["base"] < 535])
    head = split(lines[0])
    at = lambda size: [l for l in lines if l[0]["size"] == size]
    table = []
    for l in at(11.2):
        if l[0]["x0"] < 25:
            label, *rest = split(l)
            table.append([text([label]), [rest[0]]])
        else:
            table[-1][1].append(l)
    n = int(re.fullmatch(r"Week (\d+)", text([head[0]]))[1])
    assert all(l[0]["size"] in (10.9, 33.0, 12.4, 9.4, 11.6, 11.2, 10.5, 17.2) for l in lines), number
    return n, dict(pdf=number, dates=text([head[1]]), title=title_of(lines, 33.0), intro=inline(at(12.4)),
                   rows=[[label, text(ls)] for label, ls in table], ask=[text(at(10.5)), text(at(17.2))])


def book(who, path, bangla):
    reader = pypdf.PdfReader(path)
    count = len(reader.pages)
    step = 16
    with Pool(min(4, os.cpu_count() or 1)) as pool:
        pages = {}
        for part in pool.imap_unordered(read, [(path, list(range(a, min(a + step, count + 1)))) for a in range(1, count + 1, step)]):
            pages.update(part)

    where = {p.indirect_reference.idnum: i for i, p in enumerate(reader.pages, 1)}
    names = {}
    for name, dest in reader.named_destinations.items():
        name = target(name)
        if not re.fullmatch(r"(day|week)-\d+", name):
            names[where[dest.raw_get("/Page").idnum]] = name

    top = lambda n: rows([w for w in pages[n]["words"] if w["base"] < 535])
    days, weeks, reference, order, nights = {}, {}, {}, [], {}
    base, extra = None, 1
    for n in range(2, count):
        sizes = {w["size"] for w in pages[n]["words"]}
        if n in (3, 4, 5):
            continue
        if 31.5 in sizes:
            k, days_k = day_page(n, pages[n])
            days[k] = days_k
        elif 33.0 in sizes:
            k, week_k = week_page(n, pages[n])
            weeks[k] = week_k
        else:
            if n in names:
                base, extra, name = names[n], 1, names[n]
            else:
                extra += 1
                name = f"{base}-{extra}"
            r = Reference(who, n, pages[n], bangla)
            reference[name] = r.parse()
            nights.update(getattr(r, "nights", {}))
            order.append(name)

    for k, kind in nights.items():
        days[k]["night"] = kind

    cover = top(1)
    big = [l for l in cover if l[0]["size"] == 42.7]
    sized = lambda s, lines=cover: [l for l in lines if l[0]["size"] == s]
    contents = top(4)
    items = []
    for l in contents:
        if l[0]["size"] == 11.2:
            items.append([text([l]), l[0]["link"]])
    result = dict(
        who=who,
        cover=dict(brand=text(sized(17.2)), tag=text(sized(9.7)), kicker=text(sized(10.9)[:1]), title=title_of(big, 42.7),
                   lines=[text([l]) for l in sized(13.5)], foot=text(sized(10.9)[1:])),
        flower=re.findall(r"[^.]+\.", text([l for l in rows(pages[3]["words"]) if l[0]["size"] == 10.9])),
        contents=dict(kicker=text([contents[0]]), title=title_of(contents, 26.2), items=items),
        weekList=dict(kicker=text([top(5)[0]]), title=title_of(top(5), 26.2)),
        order=order, pages=reference,
        weeks=[weeks[i] for i in range(1, 27)], days=[days[i] for i in range(1, 181)],
        closing=dict(pdf=count, text=text([l for l in top(count) if l[0]["font"] == "serif"])),
    )
    result["flower"] = [s.strip() for s in result["flower"]]
    return result


def main():
    args = argparse.ArgumentParser()
    args.add_argument("--his", required=True)
    args.add_argument("--her", required=True)
    paths = args.parse_args()
    typed = lambda path: json.load(open(path, encoding="utf-8")) if os.path.exists(path) else {}
    bangla, menu = typed(BANGLA_FILE), typed(MENU_FILE)
    os.makedirs("private", exist_ok=True)
    for who in ("his", "her"):
        data = book(who, getattr(paths, who), bangla) | menu.get(who, {})
        with open(f"private/{who}.json", "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=1)
        print(f"private/{who}.json: {len(data['days'])} days, {len(data['weeks'])} weeks, {len(data['pages'])} other pages")


if __name__ == "__main__":
    main()
