# Getting the books into the site

The two books are PDFs. The site reads them as `private/his.json` and
`private/her.json`. This repository is public, so `private/` is ignored by git:
the books' text never goes in here.

```bash
pip install pypdf pdfplumber        # and poppler (pdftotext)
python3 tools/books.py --his HIS.pdf --her HER.pdf
python3 tools/check.py --his HIS.pdf --her HER.pdf
```

`check.py` reads the PDFs with a different program than `books.py` does, and
must print `0 differences` for both books.

`flower.py` prints the flower's shape; its numbers are in `src/flower.js`.

With `holy-glow-up-site.zip` at hand none of this is needed: `npm run unpack` takes both
books out of it again.

## The menu

The PDFs don't say which pages belong in the menu at the side. That is chosen by hand in
`private/menu.json`, and `books.py` puts it into both books:

```json
{ "his": { "sections": ["page id"], "pictures": { "page id": "sun" } }, "her": {} }
```

`sections` are the pages in the menu and at the end of each day's page. They are on the
screen all the time, so leave out whatever nobody else should see over a shoulder. The
list of all pages has them anyway. `pictures` gives a page its icon, by its name in
`src/icons.js`; without one it gets a book. Where the file is missing, the menu has the
first pages of the book's own contents.

## A period tracker

A book with `cycle` in the same file gets one, at `/cycle` and on the page of every day. `page` is the
page of the book that belongs to it, and can be left out:

```json
{ "her": { "cycle": { "page": "page id" } } }
```

If the book had private questions called `start`, `flow` and `pain` before, their answers are taken over.

## Private questions

The same file can give a book questions about a day, for its own reader. They are folded
away on the day's page, and nobody else hears of them:

```json
{ "her": { "questions": { "title": "Weather notes", "line": "If you like.", "page": "page id", "list": [
  { "id": "rain", "ask": "Did it start to rain?", "answers": ["Yes"], "since": "days after the one before" }
] } } }
```

`page` is the page of the book that belongs to them. A question with `since` counts the days
from the last time it was answered.

## Bangla

The PDFs store Bangla in drawing order, so it can't be copied out. It is typed
by hand into `private/bangla.json`, by page number, and compared with the page
by eye:

```json
{ "her": { "24": { "title": "…", "paragraphs": ["…", "…"] } }, "his": {} }
```

## Format

```
{ who, order: [page id], pages: {id: {pdf, kicker, title: [plain, accent], blocks, leftOut?}},
  cover: {brand, tag, kicker, title, lines, foot}, flower: [sentence], closing: {pdf, text},
  contents: {kicker, title, items: [[label, page id]]}, weekList: {kicker, title},
  sections?: [page id], pictures?: {page id: icon},
  cycle?: {page?: page id},
  questions?: {title, line, page?: page id, list: [{id, ask, answers: [text], since?: words}]},
  weeks: 26 × {pdf, dates, title, intro: Inline, rows: [[label, text]], ask: [label, question]},
  days: 180 × {pdf, date, title, body: Inline, night: "full" | "ring" | "small",
               tonight: {head, chips: [[text, highlighted]]},
               move: {head, text: Inline, to?}, mind: {head, text: Inline}} }

Inline: a list of plain strings, {b: bold}, {to: page id | day-N | week-N, x: text} and {url, x: text}
```

| Block | Fields |
|---|---|
| `p`, `small` | `x`: Inline |
| `h` | `x`: text |
| `ul`, `ol` | `items`: [Inline] |
| `card` | `title`, `blocks` |
| `say` (dark card) | `title`, `lang`, `blocks` |
| `rows` | `items`: [[head, Inline]], `side`: head and text share a line |
| `prices` | `items`: [[name, price]] |
| `swatches` | `items`: [[name, colour, struck out]], `cols`: how many in a row |
| `fig` | `svg`, `head`?, `x`?: Inline, `half`: two fit side by side |
| `nights` | `legend`: names for full, ring and small |
| `fill` | `cols`, `rows`: a table to fill in |

`svg` is `{w, h, open?, shapes, words}`. A shape has a path `d` or a circle
`c: [x, y, r]`, then fill `f`, stroke `s`, width `w`, `cap`, `join`, `dash` and
opacity `o`. A word has text `t`, place `x` `y`, size `z`, and `bold`, `dark` or
`end` (its place is its right edge). `open` means it isn't on a card.
