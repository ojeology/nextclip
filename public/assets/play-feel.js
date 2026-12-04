/* BRYME Play — game feel.
 *
 * WHAT THIS IS
 * ------------
 * The small, cheap, high-value layer that makes an action *land*: a score pop
 * where the word appeared, a short particle burst, a brief scale-punch on the
 * element that was hit. Nothing here changes game rules; it only reports them.
 *
 * THE RULES THAT KEEP IT FROM BECOMING NOISE
 * ------------------------------------------
 * Research on "juice" is consistent on two points, and both are enforced here:
 *
 * 1. PROPORTIONAL. A trivial action gets almost nothing. Selecting a letter
 *    gets a 60 ms scale tick and no particles. Finding a bonus word gets a
 *    small burst. Completing a level gets a full-screen celebration. If every
 *    action is loud, no action feels loud.
 *
 * 2. OPT-OUT ALWAYS WORKS. prefers-reduced-motion is honoured *before* any
 *    element is created, and the module also exposes setEnabled(false) so the
 *    sound toggle can silence motion-adjacent effects in one place.
 *
 * WHY DOM AND NOT CANVAS
 * ----------------------
 * A canvas costs a second paint surface, needs its own rAF loop running for
 * the life of the page, and has to be resized and re-DPR'd. A dozen absolutely
 * positioned spans that animate themselves via CSS and then remove themselves
 * costs nothing when idle, and the browser can composite them off the main
 * thread. For 6-12 particles per burst - which is all the research recommends
 * - DOM is objectively the cheaper choice.
 *
 * Every element created here removes itself. Nothing accumulates.
 */
(function () {
  'use strict';

  var reduced = false;
  var enabled = true;
  try {
    reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (e) {}

  if (window.matchMedia) {
    try {
      var mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      var onChange = function (e) { reduced = e.matches; };
      if (mq.addEventListener) mq.addEventListener('change', onChange);
      else if (mq.addListener) mq.addListener(onChange);
    } catch (e) {}
  }

  function canAnimate() { return enabled && !reduced; }

  // A layer that sits above the board but ignores the pointer entirely.
  var layer = null;
  function getLayer() {
    if (layer && layer.isConnected) return layer;
    layer = document.createElement('div');
    layer.className = 'pl-fx';
    layer.setAttribute('aria-hidden', 'true');
    document.body.appendChild(layer);
    return layer;
  }

  function centre(el) {
    if (!el || !el.getBoundingClientRect) return { x: 0, y: 0 };
    var r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  /* ------------------------------------------------------------- particles -- */
  /* A burst is 6-12 small rounded dots that fly outward, decelerate and fade in
   * 320-520 ms. The counts and durations come from the game-feel literature
   * (bursts of 6-12, decay 200-400 ms) rather than from taste. */

  var PALETTE = {
    correct: ['#3f9c74', '#5fbd92', '#8fd7b6'],
    bonus: ['#b8703c', '#e0a05f', '#f4c98c'],
    wrong: ['#b4472f', '#d97a5f'],
    gold: ['#d8a93a', '#f0c95e', '#fff0b8'],
    cool: ['#4a7bb0', '#79a6d2', '#b8d4ec'],
  };

  function burst(el, kind, count) {
    if (!canAnimate()) return;
    var p = centre(el);
    var colours = PALETTE[kind] || PALETTE.correct;
    var n = Math.max(4, Math.min(14, count || 9));
    var host = getLayer();

    for (var i = 0; i < n; i++) {
      var dot = document.createElement('i');
      dot.className = 'pl-fx-dot';
      var angle = (Math.PI * 2 * i) / n + Math.random() * 0.6;
      var dist = 26 + Math.random() * 46;
      var size = 3 + Math.random() * 4;
      dot.style.cssText =
        'left:' + p.x + 'px;top:' + p.y + 'px;' +
        'width:' + size + 'px;height:' + size + 'px;' +
        'background:' + colours[i % colours.length] + ';' +
        '--dx:' + (Math.cos(angle) * dist).toFixed(1) + 'px;' +
        '--dy:' + (Math.sin(angle) * dist - 12).toFixed(1) + 'px;' +
        '--dur:' + (320 + Math.random() * 200).toFixed(0) + 'ms';
      host.appendChild(dot);
      removeAfter(dot, 620);
    }
  }

  function removeAfter(node, ms) {
    window.setTimeout(function () {
      if (node && node.parentNode) node.parentNode.removeChild(node);
    }, ms);
  }

  /* ------------------------------------------------------------ score pop -- */
  /* "+42" that springs up and drifts away. This is the single highest-value
   * effect in a game with numbers in it: it tells the player *what they just
   * earned* at the exact point of the screen their eye is already on. */

  function pop(el, text, kind) {
    if (!canAnimate() || !el) return;
    var p = centre(el);
    var node = document.createElement('span');
    node.className = 'pl-fx-pop' + (kind ? ' is-' + kind : '');
    node.textContent = text;
    node.style.cssText = 'left:' + p.x + 'px;top:' + p.y + 'px;';
    getLayer().appendChild(node);
    removeAfter(node, 1100);
  }

  /* --------------------------------------------------------------- punches -- */
  /* A one-frame scale punch on the element itself. Cheaper and less
   * distracting than a rebound animation, and it reads as the element
   * "accepting" the input. */

  function punch(el, strength) {
    if (!canAnimate() || !el) return;
    var cls = strength === 'big' ? 'pl-punch-big' : 'pl-punch';
    el.classList.remove(cls);
    // Force a reflow so that re-adding the class restarts the animation.
    void el.offsetWidth;
    el.classList.add(cls);
    window.setTimeout(function () { el.classList.remove(cls); }, 340);
  }

  /* ----------------------------------------------------------- celebration -- */
  /* Level complete. Deliberately the only full-screen effect in the product:
   * it fires once per level rather than once per action, which is what keeps
   * it meaningful. */

  function celebrate(host) {
    if (!canAnimate()) return;
    var target = host || document.querySelector('.pl-card') || document.body;
    var r = target.getBoundingClientRect();
    var cols = 3;
    for (var i = 0; i < 24; i++) {
      var dot = document.createElement('i');
      dot.className = 'pl-fx-dot is-rain';
      var x = r.left + Math.random() * r.width;
      var y = r.top + r.height * 0.25 + Math.random() * (r.height * 0.4);
      dot.style.cssText =
        'left:' + x + 'px;top:' + y + 'px;' +
        'width:' + (4 + Math.random() * 5) + 'px;height:' + (4 + Math.random() * 5) + 'px;' +
        'background:' + PALETTE.gold[i % cols] + ';' +
        '--dy:' + (-90 - Math.random() * 130).toFixed(0) + 'px;' +
        '--dur:' + (700 + Math.random() * 500).toFixed(0) + 'ms;';
      getLayer().appendChild(dot);
      removeAfter(dot, 1400);
    }
  }

  /* ------------------------------------------------------------ number tick -- */
  /* Counts a number up rather than snapping it. Used for the XP total and the
   * streak, never for anything the player must read precisely. Falls back to
   * an instant set under reduced motion or when the tab is hidden. */

  function countTo(el, from, to, ms) {
    if (!el) return;
    if (!canAnimate() || document.hidden) { el.textContent = String(to); return; }
    var dur = ms || 520;
    var t0 = (window.performance && performance.now) ? performance.now() : Date.now();
    function frame(t) {
      var k = Math.min(1, (t - t0) / dur);
      // easeOutCubic: fast start, gentle settle
      var e = 1 - Math.pow(1 - k, 3);
      el.textContent = String(Math.round(from + (to - from) * e));
      if (k < 1) window.requestAnimationFrame(frame);
    }
    window.requestAnimationFrame(frame);
  }

  window.BRYMEFeel = {
    burst: burst,
    pop: pop,
    punch: punch,
    celebrate: celebrate,
    countTo: countTo,
    setEnabled: function (on) { enabled = !!on; },
    isReduced: function () { return reduced; },
  };
})();
