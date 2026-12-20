'use strict';
const $ = (id) => document.getElementById(id);
const STORE = 'earworm-v1';
const LOOK = 'earworm-look-v1';
// Backgrounds are all dark enough for white text; highlighters are all light enough for dark letters.
const BACKGROUNDS = {
  garden: ['Garden', '#17594a'], ocean: ['Ocean', '#14507a'], midnight: ['Midnight', '#1f2547'],
  plum: ['Plum', '#5a2a63'], berry: ['Berry', '#86234a'], cocoa: ['Cocoa', '#633a24'],
};
const PENS = {
  rainbow: { name: 'Rainbow', colors: ['#5cc8f2', '#8fd14f', '#b79cf5', '#ff9d5c', '#3fcfb4', '#ff8fab'], bonus: '#ffc53d' },
  neon: { name: 'Neon', colors: ['#f2ff3d', '#5dff8f', '#4df3ff', '#ff8df4'], bonus: '#ffa83d' },
  marker: { name: 'Yellow marker', colors: ['#ffe94d'], bonus: '#ff9ec4' },
  sea: { name: 'Sea glass', colors: ['#7fd6f5', '#8ee3c8', '#a5b8ff', '#9fd0c9'], bonus: '#ffc53d' },
  candy: { name: 'Candy', colors: ['#ff9fbe', '#d7a6f5', '#ffb3a1', '#f58fd0'], bonus: '#ffd84d' },
};

const SAMPLE_TITLE = 'Pancake Town';
const SAMPLE = `Midnight train to Pancake Town
Rolling over mountains, rolling down
Maple rivers, butter streams
Pancake people share their dreams

Ring the silver breakfast bell
Every whistle casts a spell
Dancing spoons and dancing plates
Breakfast never, never waits

Midnight train to Pancake Town
Maple rivers rolling down
Silver whistle, butter moon
Morning comes to breakfast soon

Penguin waiters, purple skates
Juggling waffles, juggling plates
Giggling children climb aboard
Syrup is their sweet reward

Midnight train, the mountains gleam
Children sleeping, children dream
Morning people, gather round
Morning comes to Pancake Town`;

// ---------- state ----------
let game = null;      // { title, text, picked, puzzle, score, hints }
let previous = null;  // the game before a reshuffle, for Undo
let picked = null;    // word chosen in the list for the next hint
let anchor = null;    // first letter, when tapping instead of dragging
let cursor = 0;       // keyboard position
let keyboard = false;

function save() {
  try { localStorage.setItem(STORE, JSON.stringify({ game, key: $('key').checked })); } catch { /* private mode */ }
}

// Saved layouts are kept without progress, so opening one starts it fresh.
const SHELF = 'earworm-saved-v1';
function shelf() {
  try { return JSON.parse(localStorage.getItem(SHELF)) || []; } catch { return []; }
}
function setShelf(items) {
  try { localStorage.setItem(SHELF, JSON.stringify(items)); return true; } catch { return false; }
}
function fresh(g) {
  const words = g.puzzle.words.map(({ word, bonus, r, c, dr, dc }) => ({ word, bonus, r, c, dr, dc }));
  return { ...g, puzzle: { ...g.puzzle, words }, score: 0, hints: Engine.LEVELS[g.puzzle.level].hints };
}
const isSaved = (g) => shelf().some((s) => s.game.puzzle.grid === g.puzzle.grid);

// ---------- colors ----------
let look = { bg: 'garden', pen: 'rainbow' };
try { look = { ...look, ...JSON.parse(localStorage.getItem(LOOK)) }; } catch { /* defaults */ }
if (!BACKGROUNDS[look.bg]) look.bg = 'garden';
if (!PENS[look.pen]) look.pen = 'rainbow';

function colorOf(w) {
  const pen = PENS[look.pen];
  return w.bonus ? pen.bonus : pen.colors[(w.tint ?? game.puzzle.words.indexOf(w)) % pen.colors.length];
}
function applyLook() {
  const style = document.documentElement.style, color = BACKGROUNDS[look.bg][1];
  style.setProperty('--garden', color);
  style.setProperty('--bonus', PENS[look.pen].bonus);
  document.querySelector('meta[name=theme-color]').content = color;
}
function drawLooks() {
  const choice = (group, id, name, colors) => {
    const label = document.createElement('label'), input = document.createElement('input'), span = document.createElement('span');
    const strip = document.createElement('i'), b = document.createElement('b');
    input.type = 'radio'; input.name = group; input.value = id; input.checked = look[group] === id;
    input.onchange = () => {
      look[group] = id;
      try { localStorage.setItem(LOOK, JSON.stringify(look)); } catch { /* private mode */ }
      applyLook();
    };
    for (const c of colors) { const u = document.createElement('u'); u.style.background = c; strip.append(u); }
    b.textContent = name;
    span.append(strip, b); label.append(input, span);
    return label;
  };
  $('bgs').replaceChildren(...Object.entries(BACKGROUNDS).map(([id, [name, color]]) => choice('bg', id, name, [color])));
  $('pens').replaceChildren(...Object.entries(PENS).map(([id, p]) => choice('pen', id, p.name, [...p.colors, p.bonus])));
}

// ---------- drawing ----------
const NS = 'http://www.w3.org/2000/svg';
function el(tag, attrs = {}, text) {
  const node = document.createElementNS(NS, tag);
  for (const k in attrs) node.setAttribute(k, attrs[k]);
  if (text !== undefined) node.textContent = text;
  return node;
}
const mid = (i, size) => [(i % size) * 10 + 5, Math.floor(i / size) * 10 + 5];

function worm(from, to, size, attrs) {
  const [x1, y1] = mid(from, size), [x2, y2] = mid(to, size);
  return el('line', { x1, y1, x2, y2, 'stroke-linecap': 'round', 'stroke-width': 8, ...attrs });
}

// Screen and printout share this. mode: 'play' or 'blank' or 'answers'
function drawGrid(svg, puzzle, mode) {
  const { size, grid, words } = puzzle;
  svg.replaceChildren();
  svg.setAttribute('viewBox', `0 0 ${size * 10} ${size * 10}`);
  if (mode === 'blank' || mode === 'answers') {
    svg.append(el('rect', { x: .25, y: .25, width: size * 10 - .5, height: size * 10 - .5, fill: 'none', stroke: '#000', 'stroke-width': .5 }));
  }
  for (const w of words) {
    const cells = Engine.cellsOf(w, size), head = cells[0], tail = cells[cells.length - 1];
    if (mode === 'answers') {
      svg.append(worm(head, tail, size, { stroke: '#000', 'stroke-width': 8.6 }), worm(head, tail, size, { stroke: w.bonus ? '#bbb' : '#e8e8e8' }));
    }
    if (mode !== 'play') continue;
    if (w.found) {
      svg.append(worm(head, tail, size, { stroke: colorOf(w), 'stroke-opacity': .8 }));
    } else if (w.hint) {
      for (const i of w.hint > 1 ? [head, tail] : [head]) {
        const [cx, cy] = mid(i, size);
        svg.append(el('circle', { cx, cy, r: 4.2, fill: '#ffe9a8', stroke: '#b36b00', 'stroke-width': .8, class: w.fresh ? 'hinted' : '' }));
      }
    }
  }
  svg.append(el('g', { class: 'marks' }));
  for (let i = 0; i < grid.length; i++) {
    const [x, y] = mid(i, size);
    svg.append(el('text', { x, y: y + 2.25 }, grid[i]));
  }
}

function drawMarks(from, to) {
  const g = $('grid').querySelector('.marks'), size = game.puzzle.size;
  g.replaceChildren();
  if (from !== null && from !== undefined) g.append(worm(from, to ?? from, size, { stroke: '#152b25', 'stroke-opacity': .22 }));
  if (keyboard && document.activeElement === $('grid')) {
    const [x, y] = mid(cursor, size);
    g.append(el('rect', { x: x - 4.5, y: y - 4.5, width: 9, height: 9, rx: 1.5, fill: 'none', stroke: '#1769d6', 'stroke-width': 1 }));
  }
}

function render() {
  const { puzzle } = game;
  const list = puzzle.words.filter((w) => !w.bonus).sort((a, b) => a.word.localeCompare(b.word));
  const bonus = puzzle.words.filter((w) => w.bonus);
  const left = list.filter((w) => !w.found).length;
  const bonusLeft = bonus.filter((w) => !w.found).length;
  drawGrid($('grid'), puzzle, 'play');
  drawMarks(anchor);
  $('name').textContent = game.title || 'Untitled puzzle';
  showSavedState();
  $('clear').disabled = !puzzle.words.some((w) => w.found || w.hint);
  $('score').textContent = game.score;
  $('left').textContent = left;
  $('hints').textContent = game.hints;
  $('hint').disabled = !game.hints || !hintable().length;
  $('words').replaceChildren(...list.map((w) => {
    const li = document.createElement('li'), b = document.createElement('button');
    b.type = 'button';
    b.textContent = w.word;
    b.disabled = !!w.found;
    b.setAttribute('aria-pressed', String(picked === w.word));
    if (w.found) { b.style.textDecorationColor = colorOf(w); b.setAttribute('aria-label', w.word + ', found'); }
    b.onclick = () => {
      picked = picked === w.word ? null : w.word;
      for (const other of $('words').querySelectorAll('button')) other.setAttribute('aria-pressed', String(other.textContent === picked));
    };
    li.append(b);
    return li;
  }));
  $('bonuscount').textContent = bonus.length ? `(${bonus.length - bonusLeft} of ${bonus.length} found)` : '';
  $('bonusnote').textContent = bonus.length
    ? 'Hidden in the grid but not listed. Each one earns double points and a free hint.'
    : 'None in this one. The text needs more words that appear only once.';
  $('bonus').replaceChildren(...bonus.map((w) => {
    const li = document.createElement('li');
    li.textContent = w.found ? w.word : '?';
    if (!w.found) { li.className = 'unknown'; li.setAttribute('aria-label', 'Not found yet'); }
    return li;
  }));
  $('win').hidden = left > 0;
  $('winmore').textContent = bonusLeft ? `${bonusLeft} bonus ${bonusLeft === 1 ? 'word is' : 'words are'} still hiding.` : bonus.length ? 'And every bonus word too.' : '';
}

// ---------- making puzzles ----------
function startGame(title, text, words, size, level) {
  const puzzle = Engine.layout(words, size, level);
  if (!puzzle || !puzzle.words.some((w) => !w.bonus)) return false;
  game = { title, text, picked: words, puzzle, score: 0, hints: Engine.LEVELS[level].hints };
  picked = null; anchor = null; cursor = 0;
  save();
  return true;
}

function show(view) {
  $('home').hidden = view !== 'home';
  $('setup').hidden = view !== 'setup';
  $('homecontinue').hidden = !game;
  if (game) $('homecontinue').textContent = `Continue ${game.title || 'your puzzle'}`;
  $('play').hidden = view !== 'play';
  $('saved').hidden = view !== 'saved';
  $('back').hidden = !game;
  showSavedState();
  hideToast();
  if (view === 'play') render();
  scrollTo(0, 0);
}

$('form').onsubmit = (e) => {
  e.preventDefault();
  $('error').textContent = '';
  const text = $('text').value;
  const size = +new FormData($('form')).get('size'), level = new FormData($('form')).get('level');
  if (!text.trim()) {
    $('error').textContent = 'Add some words first: look up a song, paste text, or use the sample.';
    return;
  }
  const words = Engine.pickWords(text, size, Math.random);
  if (words.list.length < 3) {
    $('error').textContent = `That text doesn't have enough words that are 5 to ${size} letters long. Try a longer piece of text.`;
    return;
  }
  if (!startGame($('title').value.trim(), text, words, size, level)) {
    $('error').textContent = "Those words wouldn't fit together. Try again, or pick a bigger grid.";
    return;
  }
  previous = null;
  show('play');
};

function redo(words, message) {
  const before = game;
  if (!startGame(game.title, game.text, words, game.puzzle.size, game.puzzle.level)) return;
  previous = before;
  render();
  toast(message, true);
}
$('reshuffle').onclick = () => redo(game.picked, 'Same words, new layout.');
$('newwords').onclick = () => redo(Engine.pickWords(game.text, game.puzzle.size, Math.random), 'New set of words.');
$('clear').onclick = () => swapGame(fresh(game), 'Cleared. Same layout, fresh start.');

// Replace the current game, keeping the old one for Undo.
function swapGame(next, message) {
  const before = game;
  game = next; picked = null; anchor = null; cursor = 0;
  save();
  show('play');
  previous = before;
  toast(message, !!before);
}

// ---------- saved puzzles ----------
function showSavedState() {
  const count = shelf().length, saved = !!game && isSaved(game);
  $('savedcount').textContent = count;
  $('homesaved').hidden = !count;
  $('showsaved').hidden = !count || !$('saved').hidden || !$('home').hidden;
  $('save').textContent = saved ? 'Saved' : 'Save';
  $('save').disabled = saved;
}

$('save').onclick = () => {
  const ok = setShelf([{ at: Date.now(), game: fresh(game) }, ...shelf()]);
  showSavedState();
  toast(ok ? 'Saved. Find it under "Saved puzzles" at the top.' : "Couldn't save: this browser's storage is full or turned off.");
};

function drawSaved() {
  const items = shelf();
  $('savedlist').replaceChildren(...items.map((item) => {
    const { game: g, at } = item, name = g.title || 'Untitled puzzle';
    const li = document.createElement('li'), div = document.createElement('div'), small = document.createElement('small');
    div.textContent = name;
    small.textContent = `${g.puzzle.size} × ${g.puzzle.size}, ${g.puzzle.level}, saved ${new Date(at).toLocaleDateString()}`;
    div.append(small);
    const button = (text, run) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = text; b.setAttribute('aria-label', `${text} ${name}`); b.onclick = run;
      return b;
    };
    li.append(div,
      button('Open', () => swapGame(fresh(g), `Opened ${name}.`)),
      button('Remove', () => {
        if (!confirm(`Remove "${name}" from your saved puzzles?`)) return;
        setShelf(shelf().filter((s) => s.at !== at));
        drawSaved();
      }));
    return li;
  }));
  if (!items.length) {
    const li = document.createElement('li');
    li.textContent = 'Nothing saved yet.';
    $('savedlist').append(li);
  }
}
let cameFrom = 'home';
$('showsaved').onclick = $('homesaved').onclick = () => {
  cameFrom = ['home', 'setup', 'play'].find((id) => !$(id).hidden);
  drawSaved();
  show('saved');
};
$('closesaved').onclick = () => show(cameFrom);

$('change').onclick = () => { fillForm(); show('setup'); };
$('back').onclick = $('homecontinue').onclick = () => show('play');
$('homenew').onclick = () => show('setup');
$('homelink').onclick = () => show('home');

function fillForm() {
  if (!game) return;
  $('text').value = game.text;
  $('title').value = game.title;
  document.querySelector(`[name=size][value="${game.puzzle.size}"]`).checked = true;
  document.querySelector(`[name=level][value="${game.puzzle.level}"]`).checked = true;
  updateCount();
}

// ---------- toast ----------
let toastTimer;
function toast(message, undo) {
  $('toast').querySelector('span').textContent = message;
  $('toast').querySelector('button').hidden = !undo;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, undo ? 8000 : 4000);
}
function hideToast() { clearTimeout(toastTimer); $('toast').hidden = true; }
$('toast').querySelector('button').onclick = () => {
  if (!previous) return;
  game = previous; previous = null; picked = null; anchor = null;
  save(); hideToast(); render();
};

// ---------- finding words ----------
// Snap any end point to the nearest of the 8 directions, staying on the grid.
function snap(from, to) {
  const n = game.puzzle.size;
  const r = Math.floor(from / n), c = from % n, dr = Math.floor(to / n) - r, dc = to % n - c;
  if (!dr && !dc) return from;
  const turn = Math.round(Math.atan2(dr, dc) / (Math.PI / 4)) * Math.PI / 4;
  const sr = Math.round(Math.sin(turn)), sc = Math.round(Math.cos(turn));
  let len = Math.max(Math.abs(dr), Math.abs(dc));
  const inside = (v) => v >= 0 && v < n;
  while (!inside(r + sr * len) || !inside(c + sc * len)) len--;
  return (r + sr * len) * n + c + sc * len;
}

function attempt(from, to) {
  const { puzzle } = game, n = puzzle.size;
  to = snap(from, to);
  const hit = puzzle.words.find((w) => {
    const cells = Engine.cellsOf(w, n), a = cells[0], b = cells[cells.length - 1];
    return (a === from && b === to) || (a === to && b === from);
  });
  anchor = null;
  if (!hit || hit.found) {
    drawMarks(from, to);
    const mark = $('grid').querySelector('.marks line');
    mark.classList.add('miss');
    mark.onanimationend = () => mark.remove();
    $('live').textContent = hit ? 'Already found.' : 'Not a word on the list.';
    return;
  }
  hit.found = true;
  hit.tint = puzzle.words.filter((w) => w.found && !w.bonus).length - 1;
  const points = hit.word.length * 10 * Engine.LEVELS[puzzle.level].points * (hit.bonus ? 2 : 1);
  game.score += points;
  if (picked === hit.word) picked = null;
  if (hit.bonus) {
    game.hints++;
    previous = null;
    toast(`Bonus word: ${hit.word}! ${points} points and a free hint.`);
  } else {
    if (previous) { previous = null; hideToast(); } // moving on with the new layout
    const left = puzzle.words.filter((w) => !w.bonus && !w.found).length;
    $('live').textContent = `Found ${hit.word}, ${points} points. ${left ? left + ' to go.' : 'You found every word!'}`;
  }
  save();
  render();
}

// Hints go to listed words first. Once those are all found, spare hints point to bonus words.
function hintable() {
  const left = game.puzzle.words.filter((w) => !w.found), listed = left.filter((w) => !w.bonus);
  return (listed.length ? listed : left).filter((w) => (w.hint || 0) < 2);
}

$('hint').onclick = () => {
  const open = hintable();
  if (!game.hints || !open.length) return;
  let target = open.find((w) => w.word === picked);
  if (!target) {
    const least = Math.min(...open.map((w) => w.hint || 0));
    const pool = open.filter((w) => (w.hint || 0) === least);
    target = pool[Math.floor(Math.random() * pool.length)];
  }
  target.hint = (target.hint || 0) + 1;
  game.hints--;
  picked = target.bonus ? null : target.word;
  target.fresh = true;
  render();
  delete target.fresh;
  save();
  const n = game.puzzle.size, cells = Engine.cellsOf(target, n), at = cells[target.hint > 1 ? cells.length - 1 : 0];
  toast(`${target.bonus ? 'A bonus word' : target.word} ${target.hint > 1 ? 'ends' : 'starts'} at row ${Math.floor(at / n) + 1}, column ${at % n + 1}.`);
};

// ---------- mouse, touch and keyboard ----------
let drag = null;
function cellAt(e) {
  const box = $('grid').getBoundingClientRect(), n = game.puzzle.size;
  const at = (v, start, span) => Math.max(0, Math.min(n - 1, Math.floor((v - start) / span * n)));
  return at(e.clientY, box.top, box.height) * n + at(e.clientX, box.left, box.width);
}
$('grid').onpointerdown = (e) => {
  if (e.button || drag) return;
  keyboard = false;
  $('grid').setPointerCapture(e.pointerId);
  const cell = cellAt(e);
  drag = { id: e.pointerId, from: cell, moved: false };
  drawMarks(anchor ?? cell, anchor === null ? cell : snap(anchor, cell));
};
$('grid').onpointermove = (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const cell = cellAt(e);
  if (cell !== drag.from) { drag.moved = true; anchor = null; }
  if (drag.moved) drawMarks(drag.from, snap(drag.from, cell));
};
$('grid').onpointerup = (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const { from, moved } = drag, cell = cellAt(e);
  drag = null;
  if (moved) {
    if (cell !== from) attempt(from, cell); else drawMarks(null);
  } else tap(cell);
};
$('grid').onpointercancel = () => { drag = null; drawMarks(anchor); };

function tap(cell) {
  if (anchor !== null && anchor !== cell) return attempt(anchor, cell);
  anchor = anchor === cell ? null : cell;
  drawMarks(anchor);
}

$('grid').onkeydown = (e) => {
  const n = game.puzzle.size, step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
  if (step) {
    const r = Math.max(0, Math.min(n - 1, Math.floor(cursor / n) + step[0])), c = Math.max(0, Math.min(n - 1, cursor % n + step[1]));
    cursor = r * n + c;
    $('live').textContent = `${game.puzzle.grid[cursor]}, row ${r + 1}, column ${c + 1}`;
  } else if (e.key === 'Enter' || e.key === ' ') {
    keyboard = true; e.preventDefault(); tap(cursor); return;
  } else if (e.key === 'Escape') anchor = null;
  else return;
  e.preventDefault();
  keyboard = true;
  drawMarks(anchor, anchor === null ? undefined : snap(anchor, cursor));
};
$('grid').onfocus = () => { keyboard = $('grid').matches(':focus-visible'); if (!drag) drawMarks(anchor); };
$('grid').onblur = () => drawMarks(anchor);

// ---------- printing ----------
function buildSheet() {
  const sheet = $('sheet');
  sheet.replaceChildren();
  if (!game) return;
  const { puzzle } = game, title = game.title || 'Word Search';
  const listed = (bonus) => {
    const ul = document.createElement('ul');
    for (const word of puzzle.words.filter((w) => !!w.bonus === bonus).map((w) => w.word).sort()) {
      const li = document.createElement('li');
      li.textContent = word;
      ul.append(li);
    }
    return ul;
  };
  // Nobody can discover a secret word on paper, so the printout lists the bonus words too.
  const page = (heading, mode, bonusHeading) => {
    const section = document.createElement('section'), h2 = document.createElement('h2'), svg = el('svg'), bonus = listed(true);
    h2.textContent = heading;
    drawGrid(svg, puzzle, mode);
    section.append(h2, svg, listed(false));
    if (bonus.children.length) {
      const h3 = document.createElement('h3');
      h3.textContent = bonusHeading;
      section.append(h3, bonus);
    }
    sheet.append(section);
  };
  page(title, 'blank', 'Bonus words');
  if ($('key').checked) page(`${title}: answers`, 'answers', 'Bonus words (darker)');
}
addEventListener('beforeprint', buildSheet);
$('print').onclick = () => { buildSheet(); window.print(); };
$('key').onchange = save;

// ---------- looking up songs and pages ----------
const status = (text) => { $('status').textContent = text; };

async function get(url, headers) {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res;
}

async function searchSongs(query) {
  const rows = await (await get('https://lrclib.net/api/search?q=' + encodeURIComponent(query))).json();
  const seen = new Set();
  return rows.filter((s) => {
    const id = `${s.artistName}|${s.trackName}`.toLowerCase();
    if (!s.plainLyrics || seen.has(id)) return false;
    return seen.add(id);
  }).slice(0, 6);
}

// Lyric sites mostly block automated reading, but their addresses name the song.
function songFromUrl(url) {
  if (!/genius|lyric|letras|musixmatch/i.test(url.hostname)) return null;
  const parts = decodeURIComponent(url.pathname).replace(/\.html?$/i, '').split('/').filter((p) => p && !/^(\d+|lyrics?)$/i.test(p));
  return parts.slice(-2).join(' ').replace(/[-_+]+/g, ' ').replace(/\blyrics\b.*$/i, '').trim() || null;
}

async function readPage(url) {
  const read = async (headers) => {
    const raw = await (await get('https://r.jina.ai/' + url.href, headers)).text();
    return { title: (raw.match(/^Title: (.*)$/m) || [])[1] || '', text: raw.split('Markdown Content:').slice(1).join('') || raw };
  };
  const site = Pages.siteFor(url);
  if (site) {
    try {
      const page = await read({ 'X-Target-Selector': site.target, 'X-Remove-Selector': site.remove });
      if (Engine.countWords(page.text).size >= 3) return { ...page, exact: true };
    } catch { /* fall through to the whole page */ }
  }
  try { return await read(); } catch {
    const html = await (await get('https://api.allorigins.win/raw?url=' + encodeURIComponent(url.href))).text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script,style,noscript,nav,header,footer,aside,form').forEach((n) => n.remove());
    doc.querySelectorAll('br,p,div,li').forEach((n) => n.append('\n'));
    doc.querySelectorAll('h1,h2,h3,h4').forEach((n) => { n.textContent = `\n${'#'.repeat(+n.tagName[1])} ${n.textContent.replace(/\s+/g, ' ').trim()}\n`; });
    return { title: doc.title, text: doc.body.textContent.replace(/^[ \t]+/gm, '') };
  }
}

function usePage(page) {
  const title = Pages.cleanTitle(page.title), parts = Pages.sections(page.text, title);
  if (!parts.length) throw new Error('empty page');
  if (page.exact || parts.length === 1) {
    useText(title, parts.map((p) => p.text).join('\n\n'), page.exact ? 'Got the passage.'
      : 'Got the page. If there is extra text below, highlight the part you want and choose "Keep only highlighted".');
    return;
  }
  if (!parts.some((p) => p.main)) parts.reduce((a, b) => (b.words > a.words ? b : a)).main = true;
  const boxes = parts.map((p) => {
    const label = document.createElement('label'), box = document.createElement('input'), span = document.createElement('span'), small = document.createElement('small');
    box.type = 'checkbox'; box.checked = p.main;
    box.onchange = fill;
    span.textContent = p.heading;
    small.textContent = `${p.words} ${p.words === 1 ? 'word' : 'words'}: ${p.text.replace(/\s+/g, ' ').slice(0, 90)}`;
    span.append(small); label.append(box, span);
    return { box, label, text: p.text };
  });
  function fill() {
    $('text').value = boxes.filter((b) => b.box.checked).map((b) => b.text).join('\n\n');
    toggle.textContent = boxes.some((b) => b.box.checked) ? 'Untick all' : 'Tick all';
    updateCount();
  }
  const toggle = document.createElement('button');
  toggle.type = 'button'; toggle.className = 'link';
  toggle.onclick = () => {
    const on = !boxes.some((b) => b.box.checked);
    for (const b of boxes) b.box.checked = on;
    fill();
  };
  useText(title, '', 'Got the page. Tick the parts you want in your puzzle:');
  fill();
  $('parts').replaceChildren(toggle, ...boxes.map((b) => b.label));
  $('parts').hidden = false;
  $('parts').scrollTop = 0;
  const first = boxes.find((b) => b.box.checked);
  if (first) $('parts').scrollTop = first.label.offsetTop - 48;
}

function sourceLink(href) {
  const a = document.createElement('a');
  a.href = href; a.textContent = href.replace(/^https?:\/\/(www\.)?/, '');
  a.target = '_blank'; a.rel = 'noopener noreferrer';
  return a;
}
function showSource(href) {
  $('source').replaceChildren('Source: ', sourceLink(href));
  $('source').hidden = false;
}

function useText(title, text, note) {
  $('source').hidden = true;
  $('title').value = title.slice(0, 80);
  $('text').value = text;
  $('matches').hidden = true;
  $('parts').hidden = true;
  updateCount();
  status(note);
}

function offerSongs(songs, url) {
  $('matches').replaceChildren(...songs.map((s) => {
    const b = document.createElement('button'), small = document.createElement('small');
    b.type = 'button';
    b.textContent = s.trackName;
    small.textContent = s.artistName;
    b.append(small);
    const href = 'https://lrclib.net/api/get/' + s.id, row = document.createElement('div');
    b.onclick = () => {
      useText(`${s.trackName} by ${s.artistName}`, s.plainLyrics, 'Got it. Choose a size and difficulty, then make the puzzle.');
      showSource(href);
    };
    row.append(b, sourceLink(href));
    return row;
  }));
  $('matches').hidden = false;
  status(`${url ? 'Lyric sites usually block automatic reading, so these lyrics' : 'These lyrics'} come from LRCLIB, a free lyrics database. Pick the right song:`);
}

$('lookup').onclick = async () => {
  const value = $('link').value.trim();
  if (!value) { status('Type a song name or paste a link first.'); return; }
  $('matches').hidden = true;
  $('parts').hidden = true;
  $('source').hidden = true;
  $('error').textContent = '';
  let url = null;
  if (/^https?:\/\//i.test(value) || /^[\w-]+(\.[\w-]+)+\/\S*$/.test(value)) {
    try { url = new URL(/^https?:/i.test(value) ? value : 'https://' + value); } catch { /* treat as a song name */ }
  }
  if (url && /(^|\.)(youtube\.com|youtu\.be|spotify\.com|music\.apple\.com)$/i.test(url.hostname)) {
    status("Music and video links don't include the words. Type the song title and artist instead.");
    return;
  }
  $('lookup').disabled = true;
  status('Looking...');
  try {
    const query = url ? songFromUrl(url) : value;
    const songs = query ? await searchSongs(query).catch((e) => { if (url) return []; throw e; }) : [];
    if (songs.length) offerSongs(songs, url);
    else if (url) { usePage(await readPage(url)); showSource(url.href); }
    else status('No lyrics found for that. Check the spelling, add the artist, or paste the words below.');
  } catch {
    status(url ? "Couldn't read that page; some sites block it. Type the song title and artist, or paste the words below."
      : "Couldn't reach the lyrics search. Try again in a minute, or paste the words below.");
  } finally { $('lookup').disabled = false; }
};
$('link').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); if (!$('lookup').disabled) $('lookup').click(); } };
$('sample').onclick = () => useText(SAMPLE_TITLE, SAMPLE, '');

function updateCount() {
  const counts = [...Engine.countWords($('text').value).values()], once = counts.filter((n) => n === 1).length;
  $('count').textContent = counts.length
    ? `${counts.length} usable words (5 letters or more): ${counts.length - once} repeated, ${once} used once.`
    : 'Only words with 5 letters or more are used.';
}
// Typing over the text takes over from the tick boxes, so they can't wipe out edits.
$('text').oninput = () => {
  if (!$('parts').hidden) { $('parts').hidden = true; status(''); }
  updateCount();
};
const highlighted = () => $('text').value.slice($('text').selectionStart, $('text').selectionEnd).trim();
document.addEventListener('selectionchange', () => { if (document.activeElement === $('text')) $('keep').hidden = !highlighted(); });
$('text').addEventListener('select', () => { $('keep').hidden = !highlighted(); });
$('keep').onclick = () => {
  const part = highlighted();
  if (part) useText($('title').value, part, '');
  $('keep').hidden = true;
};
$('wipe').onclick = () => { useText('', '', ''); $('keep').hidden = true; $('link').value = ''; $('text').focus(); };

// ---------- start ----------
try {
  const saved = JSON.parse(localStorage.getItem(STORE));
  if (saved) { game = saved.game; $('key').checked = !!saved.key; }
} catch { /* nothing saved */ }
fillForm();
updateCount();
applyLook();
drawLooks();
show(game ? 'play' : 'home');
