const { test } = require('node:test');
const assert = require('node:assert');
const E = require('../docs/engine.js');
const fs = require('fs');
const SAMPLE = fs.readFileSync(__dirname + '/../docs/app.js', 'utf8').match(/const SAMPLE = `([^`]*)`/)[1];

// A long made-up text with plenty of repeated and once-only words.
const syl = ['ba', 'ce', 'di', 'fo', 'gu', 'ka', 'le', 'mi', 'no', 'pu', 'ra', 'se', 'ti', 'vo', 'zu'];
const fake = (n) => syl[n % 15] + syl[(n * 7 + 3) % 15] + syl[Math.floor(n / 15) % 15] + (n % 3 ? 'n' : 'ster');
const LONG = Array.from({ length: 150 }, (_, i) => (i < 80 ? `${fake(i)} ${fake(i)}` : fake(i))).join(' ');

test('only words of 5+ letters, cleaned up', () => {
  const c = E.countWords("[Chorus]\nVerse 1\nThe love that's hidden, hidden! They're couldn't don’t mother's café Señor ooooh night-train\nhttps://foo.example/thing");
  assert.deepStrictEqual([...c].sort(), [['HIDDEN', 2], ['MOTHER', 1], ['NIGHT', 1], ['SENOR', 1], ['TRAIN', 1]]);
});

test('bonus words are used once, and never listed', () => {
  for (const text of [SAMPLE, LONG]) for (const size of [10, 15, 20, 25]) {
    const counts = E.countWords(text), { list, bonus } = E.pickWords(text, size, Math.random);
    assert.ok(bonus.length > 0);
    for (const w of bonus) { assert.strictEqual(counts.get(w), 1); assert.ok(!list.includes(w)); }
    if (text === LONG) for (const w of list) assert.ok(counts.get(w) > 1);
  }
});

test('layouts obey the level, and every word is in exactly one place', () => {
  const seen = { easy: new Set(), medium: new Set(), hard: new Set() };
  let dropped = 0, worst = 0;
  for (const text of [SAMPLE, LONG]) for (const size of [10, 15, 20, 25]) for (const level of ['easy', 'medium', 'hard']) {
    for (let i = 0; i < 25; i++) {
      const t = performance.now();
      const p = E.layout(E.pickWords(text, size, Math.random), size, level);
      worst = Math.max(worst, performance.now() - t);
      assert.ok(p && p.grid.length === size * size && /^[A-Z]+$/.test(p.grid));
      dropped += p.dropped;
      for (const w of p.words) {
        assert.strictEqual(E.cellsOf(w, size).map((c) => p.grid[c]).join(''), w.word);
        assert.strictEqual(E.occurrences(p.grid, size, w.word), 1);
        seen[level].add(`${w.dr},${w.dc}`);
      }
    }
  }
  assert.deepStrictEqual([...seen.easy].sort(), ['0,1', '1,0']);
  assert.deepStrictEqual([...seen.medium].sort(), ['-1,1', '0,1', '1,0', '1,1']);
  assert.strictEqual(seen.hard.size, 8);
  console.log(`dropped words: ${dropped} in 600 puzzles; slowest ${worst.toFixed(0)} ms`);
  assert.strictEqual(dropped, 0);
});

test('starting hints', () => {
  assert.deepStrictEqual(Object.values(E.LEVELS).map((l) => l.hints), [5, 3, 1]);
});
