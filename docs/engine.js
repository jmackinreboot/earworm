// Earworm puzzle engine: text in, word-search grid out. No DOM in here, so it can be tested in Node.
(function (root) {
  'use strict';

  const MIN_LETTERS = 5;
  const SIZES = {
    10: { words: 8, bonus: 2 },
    15: { words: 16, bonus: 3 },
    20: { words: 26, bonus: 5 },
    25: { words: 36, bonus: 7 },
  };
  // Directions are [row step, column step].
  const FLAT = [[0, 1], [1, 0]];
  const DIAGONAL = [[1, 1], [-1, 1]]; // both read left to right
  const BACKWARD = [[0, -1], [-1, 0], [-1, -1], [1, -1]];
  const ALL = [...FLAT, ...DIAGONAL, ...BACKWARD];
  const LEVELS = {
    easy: { hints: 5, points: 1, dirs: FLAT },
    medium: { hints: 3, points: 2, dirs: [...FLAT, ...DIAGONAL] },
    hard: { hints: 1, points: 3, dirs: ALL },
  };

  // Words the random filler letters must never spell (ROT13, to keep them out of plain sight).
  const RUDE = ['shpx', 'fuvg', 'phag', 'qvpx', 'pbpx', 'ovgpu', 'juber', 'fyhg', 'snt', 'avttre', 'encr', 'anmv', 'gjng', 'jnax', 'cvff', 'gvgf', 'phz', 'frk']
    .map((w) => w.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 84) % 26) + 97)).toUpperCase());

  const reverse = (s) => [...s].reverse().join('');

  function shuffle(list, rng) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // Count every usable word. Returns Map of WORD -> times used.
  function countWords(text) {
    const clean = text
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[\u2018\u2019\u02bc`]/g, "'")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')          // markdown images
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')        // markdown links
      .replace(/https?:\/\/\S+/g, ' ')
      .replace(/\[[^\]\n]*\]/g, ' ')                  // [Chorus], [00:12.34]
      .replace(/^\s*\(?(pre-?chorus|chorus|verse|bridge|intro|outro|refrain|interlude)\s*\d*\)?\s*:?\s*$/gim, ' ');
    const counts = new Map();
    for (let token of clean.match(/[A-Za-z]+(?:'[A-Za-z]+)*/g) || []) {
      if (/n't$/i.test(token)) continue;              // "couldn't" looks odd as COULDNT
      token = token.replace(/'(s|re|ll|ve|d|m)$/i, '').replace(/'/g, '').toUpperCase();
      if (token.length < MIN_LETTERS || /(.)\1\1/.test(token)) continue; // short words, "ooooh"
      counts.set(token, (counts.get(token) || 0) + 1);
    }
    return counts;
  }

  // Repeated words go on the list; words used once become hidden bonus words.
  // When a text has too few repeats, some of the once-only words top up the list.
  function pickWords(text, size, rng) {
    const want = SIZES[size];
    const repeated = [], once = [];
    for (const [word, n] of countWords(text)) {
      if (word.length <= size) (n > 1 ? repeated : once).push(word);
    }
    const taken = [];
    const clashes = (w) => taken.some((t) => t.includes(w) || w.includes(t) || t.includes(reverse(w)) || w.includes(reverse(t)));
    const take = (pool, limit) => {
      const out = [];
      for (const w of pool) {
        if (out.length >= limit) break;
        if (!clashes(w)) { out.push(w); taken.push(w); }
      }
      return out;
    };
    const list = take(shuffle(repeated, rng), want.words);
    const singles = shuffle(once, rng);
    const short = list.length < want.words;
    const bonus = take(singles, short ? Math.min(want.bonus, Math.ceil(singles.length / 4)) : want.bonus);
    if (short) list.push(...take(singles, want.words - list.length));
    return { list, bonus };
  }

  function place(words, size, dirs, rng) {
    const grid = new Array(size * size).fill('');
    const placed = [], dropped = [];
    // Deal directions out evenly, so medium always has diagonals and hard always has backward words.
    let deck = [];
    for (const item of words) {
      const len = item.word.length;
      if (!deck.length) deck = shuffle(dirs, rng);
      const first = deck.pop();
      let best = null;
      for (const [dr, dc] of [first, ...shuffle(dirs.filter((d) => d !== first), rng)]) {
        const spots = [];
        for (let r = 0; r < size; r++) {
          for (let c = 0; c < size; c++) {
            const er = r + dr * (len - 1), ec = c + dc * (len - 1);
            if (er < 0 || ec < 0 || er >= size || ec >= size) continue;
            let cross = 0, ok = true;
            for (let i = 0; i < len; i++) {
              const have = grid[(r + dr * i) * size + c + dc * i];
              if (!have) continue;
              if (have !== item.word[i]) { ok = false; break; }
              cross++;
            }
            if (ok) spots.push({ r, c, dr, dc, score: rng() + cross * 0.15 });
          }
        }
        if (spots.length) { best = spots.reduce((a, b) => (b.score > a.score ? b : a)); break; }
      }
      if (!best) { dropped.push(item); continue; }
      for (let i = 0; i < len; i++) grid[(best.r + best.dr * i) * size + best.c + best.dc * i] = item.word[i];
      placed.push({ word: item.word, bonus: item.bonus, r: best.r, c: best.c, dr: best.dr, dc: best.dc });
    }
    return { grid, placed, dropped };
  }

  const cellsOf = (w, size) => Array.from({ length: w.word.length }, (_, i) => (w.r + w.dr * i) * size + w.c + w.dc * i);

  // How many different places a word can be read, in any of the 8 directions.
  function occurrences(grid, size, word) {
    const seen = new Set();
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
      if (grid[r * size + c] !== word[0]) continue;
      for (const [dr, dc] of ALL) {
        const er = r + dr * (word.length - 1), ec = c + dc * (word.length - 1);
        if (er < 0 || ec < 0 || er >= size || ec >= size) continue;
        let i = 1;
        while (i < word.length && grid[(r + dr * i) * size + c + dc * i] === word[i]) i++;
        if (i === word.length) seen.add([r * size + c, er * size + ec].sort((a, b) => a - b).join('-'));
      }
    }
    return seen.size;
  }

  // Lay out { list, bonus } on a grid. Every word ends up in exactly one place.
  function layout(picked, size, level, rng = Math.random) {
    const words = [
      ...picked.list.map((word) => ({ word, bonus: false })),
      ...picked.bonus.map((word) => ({ word, bonus: true })),
    ];
    const AZ = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    let best = null;
    for (let attempt = 0; attempt < 60; attempt++) {
      const order = shuffle(words, rng).sort((a, b) => b.word.length - a.word.length);
      const { grid, placed, dropped } = place(order, size, LEVELS[level].dirs, rng);
      if (best && best.dropped <= dropped.length) continue;
      // Easy gets random filler; the harder levels use letters from the words themselves as decoys.
      const pool = level === 'easy' ? AZ : AZ + placed.map((p) => p.word).join('');
      for (let fill = 0; fill < 25; fill++) {
        const full = grid.map((ch) => ch || pool[Math.floor(rng() * pool.length)]);
        if (placed.some((p) => occurrences(full, size, p.word) !== 1)) continue;
        if (RUDE.some((w) => occurrences(full, size, w) > occurrences(grid, size, w))) continue;
        best = { size, level, grid: full.join(''), words: placed, dropped: dropped.length };
        break;
      }
      if (best && !best.dropped) break;
    }
    return best;
  }

  const api = { MIN_LETTERS, SIZES, LEVELS, countWords, pickWords, layout, cellsOf, occurrences, reverse };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Engine = api;
})(this);
