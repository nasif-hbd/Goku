// A template tag that escapes every value put into it, so book text and notes
// can never turn into markup. And, at the end, a rule for where lines may end.

class Raw {
  constructor(text) { this.text = text; }
  toString() { return this.text; }
}

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function render(value) {
  if (value === null || value === undefined || value === true || value === false) return '';
  if (value instanceof Raw) return value.text;
  if (Array.isArray(value)) return value.map(render).join('');
  return String(value).replace(/[&<>"']/g, (c) => ENTITIES[c]);
}

export function html(strings, ...values) {
  let out = strings[0];
  for (let i = 0; i < values.length; i++) out += render(values[i]) + strings[i + 1];
  return new Raw(out);
}

/** Marks text as finished markup. Only for text written in this repository. */
export function raw(text) {
  return new Raw(text);
}

const MONTHS = 'January|February|March|April|May|June|July|August|September|October|November|December';
const APART = new RegExp(`(?<=\\d) (?=(?:mm|cm|ml|m|g|${MONTHS})\\b)|(?<=\\b(?:Day|Week)) (?=\\d)`, 'g');

/** Text in which no line ends between a number and its unit, or inside "1 January" or "Day 30". */
export const together = (text) => text.replace(APART, '\u00a0');
