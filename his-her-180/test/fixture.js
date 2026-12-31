// Two made-up books in the format of tools/README.md, with every kind of block
// and markup hidden in the text. The real books never go in this repository.

import { dateOf } from '../src/calendar.js';

/** "29 January to 4 February", as the books have it for a week. */
const datesOf = (week) => {
  const [from, to] = [dateOf(week * 7 - 6), dateOf(Math.min(week * 7, 180))];
  return `${from.date}${from.month === to.month ? '' : ` ${from.month}`} to ${to.date} ${to.month}`;
};

const range = (n) => Array.from({ length: n }, (_, i) => i + 1);

/** Text that would run as a script if it were ever printed unescaped. */
const X = (where) => `<script>alert("${where}")</script> & 'more'`;

const drawing = (extra = {}) => ({
  w: 130, h: 68,
  shapes: [
    { d: 'M10 60L120 60', s: '#c3d2ca', w: 1.5, cap: 'round' },
    { c: [60, 20, 5], f: '#11302a' },
    { d: 'M60 25L60 50', s: '#11302a', w: 6, cap: 'round', join: 'round', dash: '1 3', o: 0.5 },
  ],
  words: [
    { t: X('word'), x: 12, y: 64, z: 9.4 },
    { t: 'right side', x: 120, y: 64, z: 12, bold: true, dark: true, end: true },
  ],
  ...extra,
});

function everyBlock(who) {
  return [
    { t: 'p', x: ['Plain, ', { b: X('bold') }, ' and ', { to: 'second', x: X('link') }, '.'] },
    { t: 'small', x: [X('small'), { url: 'https://example.com/?a=1&b="2"', x: 'outside' }] },
    { t: 'h', x: X('heading') },
    { t: 'ul', items: [[X('ul')], ['Second point']] },
    { t: 'ol', items: [[{ b: 'First.' }, X('ol')], ['Second step']] },
    { t: 'card', title: X('card'), blocks: [{ t: 'p', x: ['Inside a card'] }] },
    { t: 'say', lang: 'en', title: X('say'), blocks: [{ t: 'p', x: ['Say this'] }] },
    { t: 'say', lang: 'bn', title: 'বাংলায়', blocks: [{ t: 'p', x: ['একটা বাক্য।'] }] },
    { t: 'rows', items: [[X('row'), [X('row text')]], ['Head', ['Text']]] },
    { t: 'rows', side: true, items: [['Friday', ['Something long']]] },
    { t: 'prices', items: [[X('price'), '৳1,200']] },
    { t: 'swatches', cols: 2, items: [[X('swatch'), '#117a7a', false], ['Struck', '#b9b8dc', true]] },
    { t: 'swatches', cols: 4, items: [['Aquamarine', '#7fdcc4', false], ['Periwinkle', '#9a9ae0', false], ['Chartreuse', '#c9e265', false], ['Strawberry', '#e2506a', false]] },
    { t: 'fig', svg: drawing(), head: X('figure'), x: ['What it shows'], half: true },
    { t: 'fig', svg: drawing(), x: ['Beside the one before'], half: true },
    { t: 'fig', svg: drawing(), head: 'Across the page' },
    { t: 'fig', svg: drawing({ open: true }) },
    { t: 'nights', legend: [X('legend'), 'Ring kind', 'Small kind'] },
    ...(who === 'her' ? [{ t: 'fill', cols: [X('column'), 'Second column', 'Third column'], rows: 3 }] : []),
  ];
}

function book(who) {
  const own = who === 'her' ? 'hers-only' : 'his-only';
  const night = (day) => (day % 3 === 0 ? 'full' : day % 7 === 0 ? 'ring' : 'small');
  return {
    who,
    cover: { brand: `${who}180`, tag: `${who} tag`, kicker: `${who} kicker`, title: [`${who} cover`, 'accent.'], lines: [`${who} first line`, 'second'], foot: `${who} foot` },
    flower: [`${who} tap a dot.`, `${who} colour it in.`, `${who} photo dots.`],
    contents: { kicker: `${who} contents`, title: ['Find', 'something.'], items: [[`${who} opening`, 'opening'], [`${who} own page`, own]] },
    weekList: { kicker: `${who} weeks`, title: ['Find', 'a stretch.'] },
    // Only one of the two says which parts the menu shows.
    ...(who === 'her' ? { sections: ['opening', own], pictures: { opening: 'sparkles', [own]: 'no such picture' } } : {}),
    // A period tracker, also for one of the two only.
    ...(who === 'her' ? { cycle: { page: 'second' } } : {}),
    // Private questions about a day. Only one of the two has any.
    ...(who === 'her' ? { questions: { title: 'Weather notes', line: 'If you like, for yourself.', page: 'second', list: [
      { id: 'rain', ask: 'Did it start to rain?', answers: ['Yes'], since: 'days after the one before' },
      { id: 'much', ask: 'How much?', answers: ['A little', 'A lot'] },
    ] } } : {}),
    order: ['how', 'before', 'opening', 'second', own],
    pages: {
      how: { pdf: 2, kicker: `${who} start`, title: ['One', 'a day.'], blocks: [{ t: 'p', x: [`${who} how text`] }] },
      before: { pdf: 6, kicker: `${who} before kicker`, title: [`${who} few`, 'jobs.'], blocks: [{ t: 'p', x: [`${who} before text`] }] },
      opening: { pdf: 7, kicker: X('kicker'), title: [X('title'), X('accent')], blocks: everyBlock(who) },
      second: { pdf: 8, kicker: `${who} second`, title: ['Two', 'of two.'], blocks: [{ t: 'p', x: ['Back to ', { to: 'opening', x: 'the opening' }, '.'] }] },
      [own]: { pdf: 9, kicker: `${who} own kicker`, title: ['Only', 'here.'], blocks: [{ t: 'p', x: [`${who} private words`] }] },
    },
    weeks: range(26).map((week) => ({
      pdf: 9 + week, dates: datesOf(week), title: [X(`week ${week}`), 'week.'], intro: [`${who} week intro ${week} `, X('intro')],
      rows: [['Skin', X('skin row')], ['Strength', 'Twice'], ['Walks', 'Some'], ['Mind', 'Still']],
      ask: ['Together', `${who} question ${week}?`],
    })),
    days: range(180).map((day) => ({
      pdf: 40 + day, date: dateOf(day).long, title: { 1: X('day title'), 30: `${who} consideration`, 100: 'Walk a half-mile further' }[day] ?? `${who} title ${day}`,
      body: [`${who} body ${day}, see `, { to: day % 2 ? 'second' : own, x: 'that page' }, day === 1 ? X('body') : '.'],
      night: night(day),
      tonight: { head: day === 1 ? X('tonight') : `${who} tonight ${day}`, chips: [[day === 1 ? X('chip') : 'First step', false], ['Special step', night(day) !== 'small'], ['First step', false]] },
      move: { head: day === 1 ? X('move') : `${who} move ${day}`, text: [day === 1 ? X('move text') : `Go ${day}`], ...(day % 2 ? { to: 'opening' } : {}) },
      mind: { head: day === 1 ? X('mind') : `${who} mind ${day}`, text: [day === 1 ? X('mind text') : `Think ${day}`] },
    })),
    closing: { pdf: 256, text: `${who} closing words, after a half-year. Take a break.` },
  };
}

export const books = { his: book('his'), her: book('her') };

