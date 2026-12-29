// What the pages of a book are called, which of them belong together, and which of them the menu shows.

/** What the book's own list calls a page. Pages it doesn't list go by their title. */
export function labelOf(book, id) {
  const listed = book.contents.items.find(([, to]) => to === id);
  return listed ? listed[0] : book.pages[id].title.join(' ');
}

const SHOWN = 8;

/** A page as the menu and the cards show it. Its picture is the name of one in src/icons.js. */
export const entryOf = (book, id) =>
  ({ id, art: book.pictures?.[id] ?? 'book', label: labelOf(book, id), line: book.pages[id].title.join(' ') });

/** The pages in the menu: the book's own choice, or the first eight of its list. */
export const sectionsOf = (book) => (book.sections ?? book.contents.items.slice(0, SHOWN).map(([, id]) => id)).map((id) => entryOf(book, id));

/** The pages that belong together with this one: from a page in the book's list to the last before the next one. */
export function groupOf({ order, contents }, id) {
  const listed = new Set(contents.items.map(([, to]) => to));
  let from = order.indexOf(id);
  let to = from + 1;
  while (from > 0 && !listed.has(order[from])) from--;
  while (to < order.length && !listed.has(order[to])) to++;
  return order.slice(from, to);
}
