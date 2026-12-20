/* CAB-OOD project page: label-it-yourself demo, clickable pipeline, figure viewer, citation copy. */
(function () {
  'use strict';

  function el(tag, attrs, text) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    if (text != null) node.textContent = text;
    return node;
  }
  function all(root, selector) { return Array.prototype.slice.call(root.querySelectorAll(selector)); }
  function fmtK(k) { return (Math.round(k * 10) / 10).toString().replace(/\.0$/, '') + 'k'; }

  /* ---------- clickable pipeline ---------- */
  // start / rampEnd are in thousands of iterations (default schedule, 120k in total).
  // nodes lists the boxes a signal passes through: the image sets, the teacher heads it reads,
  // the student head it trains and that head's card under the diagram.
  var ITEMS = {
    LH: { name: ['H'], title: 'HBox supervision', start: 0, nodes: ['in-H', 's-hbox', 'card-hbox'],
      from: 'GT HBoxes', to: 'HBox head (student)', images: 'HBox-labeled',
      text: "The HBox learner's own weakly supervised objective, trained on the annotated horizontal boxes." },
    LP: { name: ['P'], title: 'Point supervision', start: 0, nodes: ['in-H', 'in-P', 's-point', 'card-point'],
      from: 'GT points, plus the centers and classes of GT HBoxes', to: 'Point head (student)', images: 'Point-labeled and HBox-labeled',
      text: "The Point learner's own objective. HBox centers are reused as points, so it also trains on the HBox-labeled images." },
    CPF: { name: ['U', 'CPF'], title: 'Pseudo-label self-training', start: 12.8, nodes: ['in-U', 't-hbox', 't-point', 's-hbox', 's-point', 'card-hbox', 'card-point'],
      from: "Each learner's own EMA teacher, after class-agnostic pseudo-label filtering (CPF)", to: 'HBox head and Point head (students)', images: 'Unlabeled',
      text: 'On unlabeled images each learner follows pseudo labels from its own teacher.' },
    H2P: { name: ['H→P'], title: 'HBox → Point geometry', start: 12.8, weight: 'λ = 5', nodes: ['in-H', 't-hbox', 's-point', 'card-point'],
      from: "GT HBox extent + the HBox teacher's predicted angle", to: 'Point head (student)', images: 'HBox-labeled',
      text: "The HBox fixes the extent and the HBox teacher supplies the missing orientation. The resulting HBox-anchored RBox supervises the Point learner's shape and angle through the covariance term of the Gaussian Wasserstein distance." },
    P2H: { name: ['P→H'], title: 'Point → HBox classification', start: 12.8, rampEnd: 25.6, weight: 'λ = 0.5', nodes: ['in-P', 't-point', 's-hbox', 'card-hbox'],
      from: "GT class at the point + the Point teacher's predicted shape", to: 'HBox head (student)', images: 'Point-labeled',
      text: 'The point-anchored RBox marks which locations belong to the object. They become positives for a focal classification loss; the estimate is not used for box regression.' },
    RBOX: { name: ['RBox'], title: 'Unified RBox learning', start: 12.8, rampEnd: 25.6, weight: 'λ = 0.5', nodes: ['in-H', 'in-P', 'in-U', 't-hbox', 't-point', 's-unified', 'card-unified'],
      from: "HBox-anchored and point-anchored RBoxes on labeled images; each teacher's pseudo-RBoxes on unlabeled ones", to: 'Unified RBox head (student)', images: 'All three sets',
      text: "A rotated FCOS objective: focal classification, rotated-box IoU regression and centerness. The two teachers' pseudo-RBox sets are neither merged nor matched; the loss is computed for each and summed." },
    GO: { name: ['GO'], title: 'Gradient-guided orientation', start: 12.8, rampEnd: 25.6, weight: 'λ = 10', nodes: ['in-U', 't-point', 's-unified', 'card-unified'],
      from: "Image-gradient pseudo-angles inside the Point teacher's pseudo-RBoxes", to: 'Unified RBox head (student)', images: 'Unlabeled',
      text: "Refines the Unified head's orientation. It applies only where the predicted angle already agrees with the gradient angle within 4° modulo 90°." },
    R2P: { name: ['R→P'], title: 'Feedback to the Point learner', start: 32, weight: 'λ = 0.5', nodes: ['in-U', 't-unified', 's-point', 'card-point'],
      from: "The Unified teacher's detections, at positive locations only", to: 'Point head (student)', images: 'Unlabeled',
      text: 'Points carry no geometric extent, so the Unified teacher adds RBox supervision. Updated Point-teacher predictions then refresh the Point → HBox assignments, which closes the bootstrapping loop.' }
  };
  // at: the iteration (in thousands) each stage begins with
  var STAGES = [
    { at: 0, name: 'Burn-in', range: '0 – 12.8k', title: 'Each learner starts on its own labels',
      note: 'Each learner trains only on its own labels. HBox centers also serve as points, so the Point head sees both labeled sets.' },
    { at: 12.8, name: 'Exchange starts', range: '12.8k – 25.6k', title: 'Supervision begins to cross between formats',
      note: 'HBox-to-Point geometry and pseudo-label training on unlabeled images switch on. Point-to-HBox classification and the Unified RBox head ramp up linearly (shown half-faded).' },
    { at: 25.6, name: 'Full exchange', range: '25.6k – 32k', title: 'Every cross-annotation path at full weight',
      note: "The Unified RBox head now learns from both learners' targets at full weight. Only the feedback to the Point learner is still off." },
    { at: 32, name: 'Bootstrapping loop', range: '32k – 120k', title: 'The Unified head feeds the Point learner',
      note: "The Unified teacher's detections supervise the Point learner on unlabeled images. Its refreshed predictions re-assign the HBox classification targets, closing the loop." }
  ];

  function lossName(parts) {
    var span = el('span', { class: 'loss' });
    span.appendChild(document.createTextNode('ℒ'));
    span.appendChild(el('sub', {}, parts[0]));
    if (parts[1]) span.appendChild(el('sup', {}, parts[1]));
    return span;
  }

  function setupPipeline(root) {
    var stageButtons = all(root, '[data-phase]');
    var diagram = root.querySelector('[data-diagram]');
    var parts = all(diagram, '.part');
    var nodes = all(diagram, '[data-node]');
    var kicker = root.querySelector('[data-info-kicker]');
    var title = root.querySelector('[data-info-title]');
    var text = root.querySelector('[data-info-text]');
    var facts = root.querySelector('[data-info-facts]');
    var clear = root.querySelector('[data-clear]');
    var play = root.querySelector('[data-play]');
    var info = root.querySelector('[data-info]');
    var hint = root.querySelector('[data-diagram-hint]');
    var zoom = root.querySelector('[data-diagram-size]');
    var viewport = root.querySelector('.diagram-scroll');
    zoom.addEventListener('click', function () {
      var expanded = viewport.classList.toggle('expanded');
      zoom.setAttribute('aria-pressed', String(expanded));
      zoom.textContent = expanded ? 'Fit diagram' : 'Enlarge diagram';
      viewport.scrollLeft = 0;
    });

    // open on the last stage, where every signal is on and the figure reads as it does in the paper
    var selected = null, stage = STAGES.length - 1;

    function stateOf(item) {
      var t = STAGES[stage].at;
      if (t < item.start) return 'off';
      if (item.rampEnd && t < item.rampEnd) return 'ramp';
      return 'on';
    }
    function when(item) {
      var state = stateOf(item), weight = item.weight ? ' · ' + item.weight : '';
      if (state === 'off') return 'Not at this stage. Starts at ' + fmtK(item.start) + ' iterations' + weight;
      if (state === 'ramp') return 'Since ' + fmtK(item.start) + ', ramping up linearly until ' + fmtK(item.rampEnd) + weight;
      return (item.start === 0 ? 'From the first iteration' : 'Since ' + fmtK(item.start)) + weight;
    }

    // a part can serve two signals (the Unified head's label names both of its losses)
    function itemsOf(part) { return part.getAttribute('data-item').split(' '); }
    function partState(part) {
      var states = itemsOf(part).map(function (id) { return stateOf(ITEMS[id]); });
      return states.indexOf('on') !== -1 ? 'on' : states.indexOf('ramp') !== -1 ? 'ramp' : 'off';
    }

    function render(initial) {
      info.hidden = Boolean(initial);
      hint.hidden = !initial;
      diagram.setAttribute('data-focus', String(Boolean(selected)));
      parts.forEach(function (part) {
        var chosen = Boolean(selected) && itemsOf(part).indexOf(selected) !== -1;
        part.setAttribute('data-state', chosen ? stateOf(ITEMS[selected]) : partState(part));
        part.setAttribute('data-selected', String(chosen));
        if (part.hasAttribute('data-primary')) part.setAttribute('aria-pressed', String(chosen));
      });
      nodes.forEach(function (node) {
        node.setAttribute('data-lit', String(Boolean(selected) && ITEMS[selected].nodes.indexOf(node.getAttribute('data-node')) !== -1));
      });
      stageButtons.forEach(function (button) {
        button.setAttribute('aria-pressed', String(Number(button.getAttribute('data-phase')) === stage));
      });

      title.textContent = '';
      if (selected) {
        var item = ITEMS[selected];
        kicker.textContent = 'Supervision signal';
        title.appendChild(lossName(item.name));
        title.appendChild(document.createTextNode(item.title));
        text.textContent = item.text;
        facts.querySelector('[data-fact="from"]').textContent = item.from;
        facts.querySelector('[data-fact="to"]').textContent = item.to;
        facts.querySelector('[data-fact="images"]').textContent = item.images;
        facts.querySelector('[data-fact="when"]').textContent = when(item);
      } else {
        kicker.textContent = STAGES[stage].name + ' · ' + STAGES[stage].range;
        title.textContent = STAGES[stage].title;
        text.textContent = STAGES[stage].note;
      }
      facts.hidden = !selected;
      clear.hidden = !selected;
    }

    /* Play walks through the stages from the first one, a few seconds each, and stops on the last. */
    var STEP_MS = 2600, timer = null;
    function setPlaying(on) {
      diagram.setAttribute('data-playing', String(on));
      play.querySelector('[data-play-icon]').textContent = on ? '\u25a0' : '\u25b6';
      play.querySelector('[data-play-label]').textContent = on ? 'Stop' : 'Play';
    }
    function stop() {
      if (timer) { clearTimeout(timer); timer = null; }
      setPlaying(false);
    }
    function step() {
      stage += 1;
      render();
      if (stage >= STAGES.length - 1) stop(); else timer = setTimeout(step, STEP_MS);
    }
    function start() {
      selected = null; stage = 0;
      render();
      setPlaying(true);
      timer = setTimeout(step, STEP_MS);
    }
    play.addEventListener('click', function () { if (timer) stop(); else start(); });

    function select(id) { stop(); selected = selected === id ? null : id; render(); }

    function hover(id, on) {
      parts.forEach(function (part) { if (itemsOf(part)[0] === id) part.setAttribute('data-hover', String(on)); });
    }
    parts.forEach(function (part) {
      var id = itemsOf(part)[0];
      part.addEventListener('click', function (event) { event.stopPropagation(); select(id); });
      part.addEventListener('mouseenter', function () { hover(id, true); });
      part.addEventListener('mouseleave', function () { hover(id, false); });
      if (!part.hasAttribute('data-primary')) return;
      // one keyboard stop per signal
      part.setAttribute('tabindex', '0');
      part.setAttribute('role', 'button');
      part.setAttribute('aria-label', 'Loss ' + ITEMS[id].name.join(' ') + ': ' + ITEMS[id].title);
      part.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(id); }
      });
    });
    diagram.addEventListener('click', function () { if (selected) { selected = null; render(); } });
    root.addEventListener('keydown', function (event) { if (event.key === 'Escape' && selected) { selected = null; render(); } });
    clear.addEventListener('click', function () { selected = null; render(); });
    stageButtons.forEach(function (button) {
      button.addEventListener('click', function () { stop(); stage = Number(button.getAttribute('data-phase')); render(); });
    });
    render(true);
  }

  /* ---------- label it yourself ---------- */
  // The visitor labels the aircraft three ways, from a rotated box down to a point, and sees how long each took.
  // Nothing is checked: every label drawn counts, and a format is finished after as many labels as there are aircraft.
  var DOTA_INSTANCES = 188282;   // instances in DOTA-v1.0, from the DOTA paper (Xia et al., CVPR 2018)
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var FORMATS = ['rbox', 'hbox', 'point'];
  var ANNOT = {
    rbox: { name: 'RBox', plural: 'RBoxes', prompt: 'Click the four corners of each aircraft.', unit: 'clicks', per: 4 },
    hbox: { name: 'HBox', plural: 'HBoxes', prompt: 'Drag a box around each aircraft.', unit: 'drags', per: 1 },
    point: { name: 'Point', plural: 'points', prompt: 'Click each aircraft.', unit: 'clicks', per: 1 }
  };

  function setupAnnotate(root) {
    var stage = root.querySelector('[data-stage]');
    var total = Number(stage.getAttribute('data-count'));
    var layers = {};
    FORMATS.forEach(function (m) { layers[m] = stage.querySelector('[data-layer="' + m + '"]'); });
    var modeButtons = all(root, 'button[data-mode]');
    var statusText = root.querySelector('[data-annot-status]');
    var countText = root.querySelector('[data-annot-count]');
    var verdict = root.querySelector('[data-annot-verdict]');
    var verdictHint = verdict.textContent;   // shown until two formats are finished
    var mode = FORMATS[0], state = {}, drag = null, quad = null, frame = null, hintTimer = null;

    function fresh() { return { times: [], start: null, end: null }; }   // times: when each label was finished
    function draw(tag, attrs) {
      var node = document.createElementNS(SVG_NS, tag);
      Object.keys(attrs).forEach(function (k) { node.setAttribute(k, attrs[k]); });
      layers[mode].appendChild(node);
      return node;
    }
    function locate(event) {
      var p = stage.createSVGPoint();
      p.x = event.clientX; p.y = event.clientY;
      return p.matrixTransform(stage.getScreenCTM().inverse());
    }
    function seconds(ms) { return (ms / 1000).toFixed(1) + ' s'; }
    function hours(h) {
      if (h < 1) return Math.max(1, Math.round(h * 60)) + ' minutes';
      var value = h < 10 ? Math.round(h * 10) / 10 : Math.round(h);
      return value + (value === 1 ? ' hour' : ' hours');
    }
    function done(m) { return state[m].end !== null; }
    function upNext() { return FORMATS.filter(function (m) { return !done(m); })[0]; }
    function prompt() {
      if (!done(mode)) return ANNOT[mode].prompt;
      return upNext() ? 'Done. Now try ' + ANNOT[upNext()].name + '.' : 'All done.';
    }

    function showCount() {
      var s = state[mode], text = s.times.length + ' / ' + total;
      if (s.start !== null) text += ' · ' + seconds((s.end !== null ? s.end : performance.now()) - s.start);
      countText.textContent = text;
    }
    function tick() {
      showCount();
      frame = state[mode].start !== null && !done(mode) ? requestAnimationFrame(tick) : null;
    }
    function say(text, brief) {
      clearTimeout(hintTimer);
      statusText.textContent = text;
      if (brief) hintTimer = setTimeout(function () { statusText.textContent = prompt(); }, 1600);
    }

    function showResults() {
      var finished = FORMATS.filter(done);
      FORMATS.forEach(function (m) {
        var row = root.querySelector('[data-result="' + m + '"]'), s = state[m];
        row.setAttribute('data-done', String(done(m)));
        row.querySelector('dd').textContent = done(m) ? total * ANNOT[m].per + ' ' + ANNOT[m].unit + ' · ' + seconds(s.end - s.start) : '–';
      });
      modeButtons.forEach(function (b) {
        var m = b.getAttribute('data-mode');
        b.setAttribute('aria-pressed', String(m === mode));
        b.setAttribute('data-next', String(done(mode) && m === upNext()));
      });
      verdict.setAttribute('data-empty', String(finished.length < 2));
      if (finished.length < 2) { verdict.textContent = verdictHint; return; }
      // pace: the average gap between one finished label and the next
      var parts = finished.map(function (m) {
        var t = state[m].times;
        return hours((t[t.length - 1] - t[0]) / (t.length - 1) / 1000 * DOTA_INSTANCES / 3600) + ' with ' + ANNOT[m].plural;
      });
      verdict.textContent = 'At your pace, the ' + DOTA_INSTANCES.toLocaleString('en-US') + ' instances of DOTA-v1.0 would take about ' +
        parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1] + '.';
    }

    function begin() {
      if (state[mode].start !== null) return;
      state[mode].start = performance.now();
      if (!frame) frame = requestAnimationFrame(tick);
    }
    function finishLabel() {
      var s = state[mode];
      s.times.push(performance.now());
      if (s.times.length === total) { s.end = s.times[total - 1]; showResults(); }
      say(prompt());
      showCount();
    }

    // RBox, the way DOTA was labeled: four corner clicks make one box
    function corners(extra) {
      return quad.points.concat(extra ? [extra] : []).map(function (p) { return p.x + ',' + p.y; }).join(' ');
    }
    function addCorner(p) {
      if (!quad) quad = { points: [], dots: [], line: draw('polyline', { class: 'mark mark--line', points: '' }) };
      quad.points.push(p);
      quad.dots.push(draw('circle', { class: 'mark mark--corner', cx: p.x, cy: p.y, r: 0.9 }));
      if (quad.points.length < 4) { quad.line.setAttribute('points', corners()); return; }
      draw('polygon', { class: 'mark mark--rbox', points: corners() });
      quad.line.remove(); quad.dots.forEach(function (d) { d.remove(); });
      quad = null;
      finishLabel();
    }

    stage.addEventListener('pointerdown', function (event) {
      if (done(mode) || (event.pointerType === 'mouse' && event.button !== 0)) return;
      event.preventDefault();
      var p = locate(event);
      begin();
      if (mode === 'rbox') return addCorner(p);
      if (mode === 'point') { draw('circle', { class: 'mark mark--point', cx: p.x, cy: p.y, r: 1.4 }); return finishLabel(); }
      drag = { x: p.x, y: p.y, node: draw('rect', { class: 'mark mark--live', x: p.x, y: p.y, width: 0, height: 0 }) };
      // keep receiving the drag when it leaves the image; a pointer that cannot be captured still draws inside it
      try { stage.setPointerCapture(event.pointerId); } catch (error) { /* not capturable */ }
    });
    stage.addEventListener('pointermove', function (event) {
      var p = locate(event);
      if (quad) quad.line.setAttribute('points', corners(p));     // the next edge follows the pointer
      if (!drag) return;
      drag.node.setAttribute('x', Math.min(p.x, drag.x)); drag.node.setAttribute('y', Math.min(p.y, drag.y));
      drag.node.setAttribute('width', Math.abs(p.x - drag.x)); drag.node.setAttribute('height', Math.abs(p.y - drag.y));
    });
    function release(event) {
      if (!drag) return;
      var p = locate(event), node = drag.node;
      var w = Math.abs(p.x - drag.x), h = Math.abs(p.y - drag.y);
      drag = null;
      if (event.type === 'pointercancel' || w < 3 || h < 3) { node.remove(); say('Press and drag to draw a box.', true); return; }
      node.setAttribute('class', 'mark mark--box');
      finishLabel();
    }
    stage.addEventListener('pointerup', release);
    stage.addEventListener('pointercancel', release);

    function clear(m) { state[m] = fresh(); layers[m].textContent = ''; }
    function setMode(next) {
      if (!done(mode)) clear(mode);          // a half-finished pass starts again, so its time stays honest
      drag = null; quad = null;
      mode = next;
      stage.setAttribute('data-drawing', mode);
      // SVG elements have no hidden property, so the attribute is set directly
      FORMATS.forEach(function (m) { layers[m].toggleAttribute('hidden', m !== mode); });
      say(prompt()); showCount(); showResults();
    }
    modeButtons.forEach(function (b) { b.addEventListener('click', function () { setMode(b.getAttribute('data-mode')); }); });
    root.querySelector('[data-annot-reset]').addEventListener('click', function () {
      FORMATS.forEach(clear); setMode(FORMATS[0]);
    });
    FORMATS.forEach(clear);
    setMode(FORMATS[0]);
  }

  /* ---------- figure lightbox, citation ---------- */
  function setupLightbox() {
    var dialog = document.querySelector('.lightbox');
    if (!dialog || typeof dialog.showModal !== 'function') return;
    var image = dialog.querySelector('img');
    var title = dialog.querySelector('h2');
    var trigger;
    all(document, '[data-zoom]').forEach(function (link) {
      link.addEventListener('click', function (event) {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        trigger = link;
        image.src = link.href;
        image.alt = link.querySelector('img').alt;
        title.textContent = image.alt;
        dialog.showModal();
        document.body.classList.add('lightbox-open');
      });
    });
    dialog.querySelector('[data-lightbox-close]').addEventListener('click', function () { dialog.close(); });
    dialog.addEventListener('click', function (event) { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener('close', function () {
      document.body.classList.remove('lightbox-open');
      if (trigger) trigger.focus({ preventScroll: true });
    });
  }

  function setupCopy() {
    var button = document.querySelector('[data-copy]');
    var code = document.querySelector('[data-bibtex]');
    var status = document.querySelector('[data-copy-status]');
    if (!button || !code) return;
    button.addEventListener('click', function () {
      var text = code.textContent.trim();
      function fallback() {
        var selection = window.getSelection(), range = document.createRange();
        range.selectNodeContents(code); selection.removeAllRanges(); selection.addRange(range);
        status.textContent = 'Selected. Press Ctrl+C or ⌘C to copy.';
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { status.textContent = 'BibTeX copied.'; }, fallback);
      } else {
        fallback();
      }
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    all(document, '[data-pipeline]').forEach(setupPipeline);
    all(document, '[data-annot]').forEach(setupAnnotate);
    setupLightbox();
    setupCopy();
  });
})();
