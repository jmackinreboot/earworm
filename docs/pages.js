// Turns a web page (as markdown) into sections, and guesses which ones are the real content.
(function (root) {
  'use strict';
  const Engine = typeof module !== 'undefined' && module.exports ? require('./engine.js') : root.Engine;

  // Sites where we know exactly which part of the page holds the text.
  const SITES = [
    {
      host: /(^|\.)biblegateway\.com$/i,
      target: '.passage-text',
      remove: '.footnotes,.crossrefs,.crossreference,.footnote,.versenum,.chapternum,.publisher-info-bottom,.passage-other-trans',
    },
  ];
  const siteFor = (url) => SITES.find((s) => s.host.test(url.hostname));

  // Never worth offering.
  const LEGAL = /cookie|privacy|do not sell|opt.?out|terms of (use|service)|consent/i;
  // The main text has ended once one of these headings turns up.
  const AFTER = /^(foot ?notes?|(cross |external )?references?|see also|notes|citations?|sources|works cited|bibliography|further reading|external links|related|recommended|comments?|newsletters?|subscribe|sign up|share|social|about|help|preferences|follow us|contact)\b|^(more (on|from|like)|you (may|might) (also )?like|read (more|next))\b|recommends?$/i;

  const LINK = /\[((?:[^\[\]]|\\[\[\]]|\[[^\[\]]*\])*)\]\((?:[^()\s]|\([^()\s]*\))*(?:\s+"[^"]*")?\)/g;
  const IMAGE = new RegExp('!' + LINK.source, 'g');

  function plain(markdown) {
    return markdown
      .replace(IMAGE, '').replace(LINK, '$1')
      .replace(/\\([\[\]*_()#.\-])/g, '$1')
      .replace(/\(\[?[A-Za-z]{1,2}\]?\)|\[[a-z]\]|\[\d{1,3}\]/g, '')     // (A), [a], [12] reference marks
      .replace(/^\s*(?:[*+-]\s+)+(\[[ x]\]\s*)?/gim, '')               // bullets and checkboxes
      .replace(/^\s*>\s?/gm, '').replace(/\*+|(^|\W)_+|_+(?=\W|$)/g, '$1')
      .replace(/^[\s|:=-]+$/gm, '')
      .replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  // Lines that are nothing but links are menus, not content.
  function dropMenus(markdown) {
    return markdown.split('\n').filter((line) => {
      const bare = line.replace(IMAGE, '');
      return !(/\]\(/.test(bare) && !/[a-z0-9]/i.test(bare.replace(LINK, '')));
    }).join('\n');
  }

  function sections(markdown, title) {
    const parts = [{ heading: title || 'Start of page', level: 0, linked: false, lines: [] }];
    for (const line of markdown.split('\n')) {
      const h = line.match(/^(#{1,6})\s+(.*)$/);
      if (h) parts.push({ heading: plain(h[2]), level: h[1].length, linked: /^\[.*\]\(.*\)/.test(h[2]), lines: [] });
      else parts[parts.length - 1].lines.push(line);
    }
    const key = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const name = key(title || '');
    const isMain = (p) => p.level === 1 || (p.level > 0 && key(p.heading).length > 3 && name.includes(key(p.heading)));
    const start = Math.max(0, parts.findIndex(isMain));
    let ended = false;
    return parts.map((p, i) => {
      const text = plain(dropMenus(p.lines.join('\n'))), words = Engine.countWords(text).size;
      // A linked heading with little under it is a teaser for another page; book chapters have real text.
      if (i > start && ((p.linked && words < 20) || AFTER.test(p.heading) || LEGAL.test(p.heading))) ended = true;
      return { heading: p.heading, text, words, main: i >= start && !ended };
    }).filter((p) => p.words > 0 && !LEGAL.test(p.heading));
  }

  const cleanTitle = (t) => t.replace(/^Bible Gateway passage:\s*/i, '').replace(/\s+\|.*$/, '').trim();

  const api = { siteFor, sections, plain, cleanTitle };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Pages = api;
})(this);
