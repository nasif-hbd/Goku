"""Reads one page of a PDF: its drawing, as shapes with page coordinates.

Coordinates are in points from the top left of the page.
"""
import logging

from pypdf.generic import ContentStream

logging.getLogger("pypdf").setLevel(logging.ERROR)


def _mul(a, b):
    return [
        a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3],
        a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3],
        a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5],
    ]


def _colour(values):
    v = [float(x) for x in values]
    if len(v) == 1:
        v = v * 3
    if len(v) == 4:
        v = [(1 - v[i]) * (1 - v[3]) for i in range(3)]
    return "#%02x%02x%02x" % tuple(round(max(0, min(1, x)) * 255) for x in v)


def shapes(reader, page, resources=None, state=None, out=None, stream=None):
    """Every painted path on the page, in painting order.

    Each is a dict: path (segments M/L/C/Z), fill, stroke, width, cap, join,
    dash, opacity and box (left, top, right, bottom).
    """
    top = float(page.mediabox.top)
    out = [] if out is None else out
    resources = resources or page["/Resources"]
    s = dict(state or dict(m=[1, 0, 0, 1, 0, 0], fill="#000000", stroke="#000000", width=1.0,
                           cap=0, join=0, dash=None, fa=1.0, sa=1.0))
    stack, path, here = [], [], (0, 0)
    source = stream if stream is not None else page.get_contents()

    def at(x, y):
        m = s["m"]
        return (m[0] * x + m[2] * y + m[4], top - (m[1] * x + m[3] * y + m[5]))

    for args, op in ContentStream(source, reader).operations:
        op = op.decode() if isinstance(op, bytes) else op
        if op == "q":
            stack.append(dict(s))
        elif op == "Q":
            s = stack.pop() if stack else s
        elif op == "cm":
            s["m"] = _mul([float(x) for x in args], s["m"])
        elif op == "w":
            s["width"] = float(args[0])
        elif op == "J":
            s["cap"] = int(args[0])
        elif op == "j":
            s["join"] = int(args[0])
        elif op == "d":
            s["dash"] = [float(x) for x in args[0]] or None
        elif op in ("rg", "g", "k", "sc", "scn"):
            if args and not isinstance(args[-1], str):
                s["fill"] = _colour(args)
        elif op in ("RG", "G", "K", "SC", "SCN"):
            if args and not isinstance(args[-1], str):
                s["stroke"] = _colour(args)
        elif op == "gs":
            g = resources["/ExtGState"][args[0]].get_object()
            for key, name, kind in (("/ca", "fa", float), ("/CA", "sa", float), ("/LW", "width", float),
                                    ("/LC", "cap", int), ("/LJ", "join", int)):
                if key in g:
                    s[name] = kind(g[key])
            if "/D" in g:
                s["dash"] = [float(x) for x in g["/D"][0]] or None
        elif op in ("m", "l"):
            here = [float(x) for x in args]
            path.append(("M" if op == "m" else "L", at(*here)))
        elif op in ("c", "v", "y"):
            v = [float(x) for x in args]
            if op == "v":
                v = list(here) + v
            if op == "y":
                v = v + v[2:4]
            path.append(("C", at(*v[0:2]), at(*v[2:4]), at(*v[4:6])))
            here = v[4:6]
        elif op == "h":
            path.append(("Z",))
        elif op == "re":
            x, y, w, h = [float(v) for v in args]
            path += [("M", at(x, y)), ("L", at(x + w, y)), ("L", at(x + w, y + h)), ("L", at(x, y + h)), ("Z",)]
        elif op in ("n", "S", "s", "f", "F", "f*", "B", "B*", "b", "b*"):
            points = [p for seg in path for p in seg[1:]]
            if op != "n" and points:
                if op in ("s", "b", "b*"):
                    path.append(("Z",))
                filled = op[0] in "fFBb"
                stroked = op[0] in "SsBb"
                scale = abs(s["m"][0] * s["m"][3] - s["m"][1] * s["m"][2]) ** 0.5
                xs, ys = [p[0] for p in points], [p[1] for p in points]
                out.append(dict(
                    path=path, fill=s["fill"] if filled else None, stroke=s["stroke"] if stroked else None,
                    width=s["width"] * scale, cap=s["cap"], join=s["join"],
                    dash=[d * scale for d in s["dash"]] if s["dash"] else None,
                    opacity=s["fa"] if filled else s["sa"], box=(min(xs), min(ys), max(xs), max(ys)),
                ))
            path = []
        elif op == "Do":
            inner = resources["/XObject"][args[0]].get_object()
            if inner["/Subtype"] == "/Form":
                m = [float(x) for x in inner.get("/Matrix", [1, 0, 0, 1, 0, 0])]
                shapes(reader, page, inner.get("/Resources", resources), dict(s, m=_mul(m, s["m"])), out, inner)
            else:
                raise ValueError("this page has a photo or bitmap, which the tools don't handle")
    return out


FONTS = {
    "DMSans9pt-Regular": "regular", "DMSans9pt-Medium": "medium", "DMSans9pt-SemiBold": "semibold",
    "DMSans9pt-Bold": "bold", "Lora-MediumItalic": "serif",
    "HindSiliguri-Regular": "bangla", "HindSiliguri-Medium": "bangla-medium",
}


def words(plumber_page):
    """Every word: dict of text, x0, x1, base (baseline), size and font."""
    box = plumber_page.mediabox  # pdfplumber moves the page so that its bottom edge is 0
    top = float(box[3]) - float(box[1])
    out = []
    for w in plumber_page.extract_words(extra_attrs=["fontname", "size"], x_tolerance=1.5, return_chars=True):
        out.append(dict(text=w["text"], x0=w["x0"], x1=w["x1"], size=round(w["size"], 1),
                        base=top - w["chars"][0]["matrix"][5], font=FONTS[w["fontname"].split("+")[-1]]))
    return out


def rows(found):
    """Words grouped into lines by baseline, top to bottom, each left to right."""
    lines = []
    for w in sorted(found, key=lambda w: (w["base"], w["x0"])):
        if lines and abs(lines[-1][0]["base"] - w["base"]) < 1.2:
            lines[-1].append(w)
        else:
            lines.append([w])
    return [sorted(line, key=lambda w: w["x0"]) for line in lines]


def links(page):
    """Every link on the page: (left, top, right, bottom, name or address)."""
    top = float(page.mediabox.top)
    out = []
    for a in page.get("/Annots", []) or []:
        a = a.get_object()
        if a.get("/Subtype") == "/Link":
            action = a.get("/A") or {}
            x0, y0, x1, y1 = [float(v) for v in a["/Rect"]]
            target = action.get("/URI") or a.get("/Dest") or action.get("/D")
            out.append((min(x0, x1), top - max(y0, y1), max(x0, x1), top - min(y0, y1), str(target)))
    return out
