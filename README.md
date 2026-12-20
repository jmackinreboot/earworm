# Earworm

Turn song lyrics, or any text, into a word search you can play in a browser or print.

**Play:** https://jmackinreboot.github.io/earworm/

- Type a song name, paste a link, or paste the words themselves. For web pages, tick the sections you want.
- Only words with 5 or more letters are used. Repeated words go on the list; words used once can be hidden bonus words, worth double points and a free hint.
- Easy: across and down, 5 hints. Medium: adds diagonals, 3 hints. Hard: adds backward words, 1 hint.
- Grids from 10 × 10 to 25 × 25. Reshuffle the layout, pick new words, clear your progress, save layouts you like (in your browser), or print with an answer key.

Click **Earworm** for the home page, with the rules and color choices.

## How it works

Plain HTML, CSS and JavaScript in `docs/`, no build step. `docs/engine.js` makes the puzzles; `docs/pages.js` finds the main text of a web page; `docs/app.js` is the page.

Run the tests with `node --test test/`. When you change a file in `docs/`, bump its `?v=` number in `docs/index.html`.

Song lookups go to [LRCLIB](https://lrclib.net). Other links are read through [r.jina.ai](https://jina.ai/reader), or allorigins.win as a backup, so those services see the address you paste. Pasted text stays in your browser. No lyrics are stored in this project.
