// The worm in the header. Click it and it inches off the right edge, then back in from the left and home.
'use strict';
(function () {
  const logo = document.getElementById('worm');
  const LENGTH = 128, SHORT = 54, LONG = 126; // pixels: body, bunched up, stretched out
  let crawling = false;

  logo.onclick = () => {
    if (crawling) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      toast('The worm waves hello. (Your device is set to reduce motion, so it is staying put.)');
      return;
    }
    crawl();
  };

  function crawl() {
    crawling = true;
    // Seconds per half-step: about 9 seconds for the whole trip, but never frantic or sleepy.
    const step = Math.min(0.36, Math.max(0.2, 4.5 / ((innerWidth + 250) / (LONG - SHORT))));
    const box = logo.querySelector('svg').getBoundingClientRect();
    const stage = el('svg', { class: 'crawler', 'aria-hidden': 'true' });
    const body = el('path', { fill: 'none', stroke: '#ff8fab', 'stroke-width': 12, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    const eye = el('circle', { r: 2, fill: '#152b25' });
    const height = 64, ground = height - 8;
    stage.append(body, eye);
    stage.style.top = `${box.bottom + scrollY - height + 4}px`;
    stage.style.height = `${height}px`;
    document.body.append(stage);
    logo.style.visibility = 'hidden';

    let tail = box.left + 6, head = tail + SHORT, reaching = true, t = 0, wrapped = false, last = performance.now();
    const ease = (v) => (1 - Math.cos(Math.PI * v)) / 2;

    function draw(a, b) {
      const span = b - a, hump = Math.sqrt(Math.max(0, LENGTH ** 2 - span ** 2)) * 0.4;
      const lift = ground - hump * 1.33;
      body.setAttribute('d', `M${a} ${ground}C${a + span * .06} ${lift} ${b - span * .06} ${lift} ${b} ${ground}`);
      eye.setAttribute('cx', b + 2);
      eye.setAttribute('cy', ground - 2);
    }

    function frame(now) {
      t += Math.min(0.25, (now - last) / 1000) / step;
      last = now;
      if (t >= 1) {
        t = 0;
        if (reaching) head = tail + LONG; else tail = head - SHORT;
        reaching = !reaching;
        if (reaching && !wrapped && tail > innerWidth + 10) { wrapped = true; tail = -LENGTH - 10; head = tail + SHORT; }
        if (reaching && wrapped && tail >= logo.getBoundingClientRect().left - 30) {
          stage.remove();
          logo.style.visibility = '';
          crawling = false;
          return;
        }
      }
      // Reach: tail stays put while the head stretches out. Pull: head stays put while the tail catches up.
      if (reaching) draw(tail, tail + SHORT + (LONG - SHORT) * ease(t));
      else draw(head - LONG + (LONG - SHORT) * ease(t), head);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
})();
