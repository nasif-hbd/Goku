import test from 'node:test';
import assert from 'node:assert/strict';
import { html, raw } from '../src/html.js';

test('values are escaped in text and in attributes', () => {
  assert.equal(
    String(html`<b title="${`"<'&`}">${'<script>'}</b>`),
    '<b title="&quot;&lt;&#39;&amp;">&lt;script&gt;</b>',
  );
});

test('markup made by html or raw is kept as it is', () => {
  const inner = html`<i>${'&'}</i>`;
  assert.equal(String(html`<p>${inner}${raw('<br>')}</p>`), '<p><i>&amp;</i><br></p>');
});

test('lists are joined, and null, undefined, true and false leave nothing', () => {
  assert.equal(String(html`<p>${['a', html`<i>b</i>`, null, undefined, false, true, 0]}</p>`), '<p>a<i>b</i>0</p>');
});
