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
  const toggle = find('.story-toggle');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const end = 5400;
  let elapsed = 0, start = 0, frame = 0;

  const scene = find('#aprons'), letters = find('.cab-letters');
  const emblem = find('.cab-emblem'), cap = find('.cap');
  const labels = story.querySelectorAll('.labels');
  const exchange = find('.exchange'), tips = find('.tips');
  const paths = exchange.querySelectorAll(':scope > path');
  const training = find('.training'), feedback = find('.feedback');
  const loop = feedback.querySelector('path'), tip = feedback.querySelector('.tip');
  const hbox = find('.target-h'), point = find('.target-p'), unified = find('.target-u');

  function draw(progress) {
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
    const scale = (1 - logo) / .38 + logo;
    opacity(emblem, progress(3540, 710));
    transform(emblem, 'translate(' + (500 + 49 * logo) + ' 140) scale(' + scale + ')');
    const reveal = progress(4080, 1020);
    opacity(letters, reveal);
    transform(letters, 'translate(0 ' + 16 * (1 - reveal) + ')');
    const land = progress(4550, 850);
    opacity(cap, land);
    transform(cap, 'translate(195 ' + (14 + 50 * land) + ') rotate(' + (-45 + 22 * land) + ' 42 32) scale(.64)');
  }

  function render(t) {
    elapsed = Math.min(end, Math.max(0, t));
    const progress = (at, duration) => ease(clamp((elapsed - at) / duration));
    draw(progress);
  }

  function updateButton(running) {
    const done = elapsed >= end;
    const label = running ? 'Pause animation' : done ? 'Replay animation' : 'Resume animation';
    attr(toggle, 'aria-label', label);
    toggle.title = label;
    attr(toggle.querySelector('path'), 'd', running ? 'M8 5v14M16 5v14' :
      done ? 'M3 4v6h6M3.5 10a9 9 0 1 1 2.1 8' : 'M6 4L19 12L6 20Z');
  }

  function pause() {
    cancelAnimationFrame(frame);
    frame = 0;
    updateButton(false);
  }

  function tick(time) {
    render(time - start);
    if (elapsed >= end) pause();
    else frame = requestAnimationFrame(tick);
  }

  function play() {
    if (elapsed >= end) elapsed = 0;
    render(elapsed);
    start = performance.now() - elapsed;
    updateButton(true);
    frame = requestAnimationFrame(tick);
  }

  toggle.addEventListener('click', () => frame ? pause() : play());
  reduced.addEventListener('change', () => { render(end); pause(); });
  toggle.hidden = false;
  if (reduced.matches) { render(end); pause(); }
  else play();
})();
