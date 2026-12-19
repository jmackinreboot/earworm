const { test } = require('node:test');
const assert = require('node:assert');
const P = require('../docs/pages.js');

const PAGE = `* [Read](https://x.example/read)
* [Store](https://x.example/store)

Welcome visitors, please subscribe today

# The River Song

1 The river([A](https://x.example/?q=a&v=1#c "See cross-reference A")) wanders [slowly](https://x.example/Slow_(speed)) onward,[[a](https://x.example/#f "See footnote a")]
**Silver** water\\[3\\] flowing

## Second verse

Mountains answer gently

#### Footnotes

1. River something

## Our Store

Wonderful bargains available

## Cookie List

Necessary cookies everywhere`;

test('finds the main text and drops menus, references and cookie notices', () => {
  const s = P.sections(PAGE, 'The River Song | Example');
  assert.deepStrictEqual(s.filter((p) => p.main).map((p) => p.heading), ['The River Song', 'Second verse']);
  assert.strictEqual(s.find((p) => p.main).text, '1 The river wanders slowly onward,\nSilver water flowing');
  assert.ok(s.some((p) => p.heading === 'Our Store' && !p.main));
  assert.ok(!s.some((p) => /cookie/i.test(p.heading)));
  assert.ok(!s.some((p) => /Store\n|^Read/.test(p.text)));
});

test('known sites and titles', () => {
  assert.ok(P.siteFor(new URL('https://www.biblegateway.com/passage/?search=psalm%2023')));
  assert.ok(!P.siteFor(new URL('https://notbiblegateway.com/')));
  assert.strictEqual(P.cleanTitle('Bible Gateway passage: Psalm 23 - New International Version'), 'Psalm 23 - New International Version');
});
