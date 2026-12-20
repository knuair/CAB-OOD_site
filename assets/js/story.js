(() => {
  'use strict';
  const story = document.querySelector('.story');
  if (!story) return;
  const find = selector => story.querySelector(selector);
  const attr = (node, name, value) => node.setAttribute(name, value);
  const opacity = (node, value) => attr(node, 'opacity', value);
  const transform = (node, value) => attr(node, 'transform', value);
  const clamp = n => Math.max(0, Math.min(1, n));
  const ease = n => n * n * (3 - 2 * n);

  const scene = find('#aprons'), letters = find('.cab-letters');
  const emblem = find('.cab-emblem'), cap = find('.cap');
  const labels = story.querySelectorAll('.labels');
  const exchange = find('.exchange'), tips = find('.tips');
  const paths = exchange.querySelectorAll(':scope > path');
  const training = find('.training'), feedback = find('.feedback');
  const loop = feedback.querySelector('path'), tip = feedback.querySelector('.tip');
  const hbox = find('.target-h'), point = find('.target-p'), unified = find('.target-u');

  function render(fraction) {
    const elapsed = fraction * 5400;
    const progress = (at, length) => ease(clamp((elapsed - at) / length));
    opacity(scene, 1 - progress(3540, 800));
    const flow = progress(540, 1270);
    labels.forEach((label, i) => opacity(label,
      (.35 + .65 * progress(165 * i, 440)) * (1 - .55 * flow)));
    opacity(exchange, 1 - progress(2030, 710));
    paths.forEach(path => attr(path, 'stroke-dashoffset', (1 - flow) * 100));
    opacity(tips, progress(1620, 230));
    opacity(hbox, progress(615, 890));
    opacity(point, progress(920, 850));
    opacity(training, progress(1850, 680));
    opacity(unified, progress(2210, 700));
    const back = progress(2610, 725);
    opacity(feedback, back);
    attr(loop, 'stroke-dashoffset', (1 - back) * 100);
    opacity(tip, progress(3200, 175));

    // Keep the center aircraft in place while its rotated box becomes the O.
    const logo = progress(3850, 1200);
    const scale = (1 - logo) * .64 / .38 + logo;
    opacity(emblem, progress(3540, 710));
    transform(emblem, 'translate(' + (500 + 49 * logo) + ' ' + (120 + 20 * logo) + ') scale(' + scale + ')');
    const reveal = progress(4080, 1020);
    opacity(letters, reveal);
    transform(letters, 'translate(0 ' + 16 * (1 - reveal) + ')');
    const land = progress(4550, 850);
    opacity(cap, land);
    transform(cap, 'translate(195 ' + (14 + 50 * land) + ') rotate(' + (-45 + 22 * land) + ' 42 32) scale(.64)');
  }

  // Run once, then keep the wordmark still.
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const duration = 4600;
  const start = performance.now();
  let frame;

  function tick(now) {
    const elapsed = Math.max(0, now - start);
    render(Math.min(1, elapsed / duration));
    if (elapsed < duration) frame = requestAnimationFrame(tick);
    else reduced.removeEventListener('change', finish);
  }

  function finish() {
    cancelAnimationFrame(frame);
    reduced.removeEventListener('change', finish);
    render(1);
  }

  if (reduced.matches) {
    render(1);
  } else {
    reduced.addEventListener('change', finish);
    tick(start);
  }
})();
