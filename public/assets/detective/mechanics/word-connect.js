/* Word Connect — ported as a MECHANIC.
 *
 * The rules are the existing engine's rules: a level is a set of letters and a
 * list of required words. A word is accepted if it can be spelled from the
 * letters (counting repeats), and the round is complete when every required
 * word has been found. Bonus words are recognised against the dictionary and
 * pay out, but they do not affect passing.
 *
 * PASS RULE FOR GATES (proposed in docs/DETECTIVE-AUDIT.md §10, as the brief
 * requires): ALL required words, no timer, unlimited guesses, hints allowed
 * but recorded in the result. Difficulty comes from the tier of the set, not
 * from a clock — a timer inside an interrogation would punish the player for
 * thinking, which is the opposite of the tone the product is aiming for.
 *
 * IT KNOWS NOTHING ABOUT THE STORY. Letters in, verdict out.
 */
(function (root) {
  'use strict';

  var MIN_WORD = 3;

  /* ------------------------------------------------------------- letter maths */

  function counts(letters) {
    var c = Object.create(null);
    for (var i = 0; i < letters.length; i++) {
      var l = String(letters[i]).toLowerCase();
      c[l] = (c[l] || 0) + 1;
    }
    return c;
  }

  function spellable(word, cnt) {
    var need = Object.create(null);
    for (var i = 0; i < word.length; i++) {
      var l = word[i];
      need[l] = (need[l] || 0) + 1;
      if (need[l] > (cnt[l] || 0)) return false;
    }
    return true;
  }

  /* --------------------------------------------------------------- render */

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }

  function shuffled(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* pickLevel(levels, opts)
   *
   * Avoids anything recently used, and prefers the tier the caller asked for.
   * A gate must not serve the same set twice in a row on a retry. */
  function pickLevel(levels, opts) {
    opts = opts || {};
    var recent = {};
    (opts.recentIds || []).forEach(function (id) { recent[id] = 1; });
    var pool = levels.filter(function (l) {
      return l && Array.isArray(l.letters) && Array.isArray(l.answers) && l.answers.length;
    });
    if (opts.tier) {
      var tiered = pool.filter(function (l) { return l.tier === opts.tier; });
      if (tiered.length) pool = tiered;
    }
    var fresh = pool.filter(function (l) { return !recent[l.id]; });
    var pickFrom = fresh.length ? fresh : pool;
    return pickFrom.length ? pickFrom[Math.floor(Math.random() * pickFrom.length)] : null;
  }

  /* mount(container, opts) → Promise<{passed, score, details}>
   *
   * opts.level     the set to play (required)
   * opts.words     dictionary for bonus recognition (optional)
   * opts.onExit()  player gave up
   */
  function mount(container, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var level = opts.level;
      if (!level) {
        container.appendChild(el('p', 'dt-empty', 'No word set was supplied.'));
        resolve({ passed: false, score: 0, details: { reason: 'no-level' } });
        return;
      }

      var required = level.answers.map(function (w) { return String(w).toLowerCase(); });
      var cnt = counts(level.letters);
      var wordList = opts.words || [];
      var found = [];
      var bonus = [];
      var hintsUsed = 0;
      var resolved = false;

      /* Bonus words: anything in the dictionary spellable from these letters
       * that is not already required. Memoised once per mount. */
      var bonusSet = Object.create(null);
      if (wordList.length) {
        for (var i = 0; i < wordList.length; i++) {
          var w = String(wordList[i]).toLowerCase();
          if (w.length < MIN_WORD || w.length > level.letters.length) continue;
          if (required.indexOf(w) !== -1) continue;
          if (spellable(w, cnt)) bonusSet[w] = 1;
        }
      }

      var root = el('div', 'dt-gate-body');

      var head = el('div', 'dt-briefing-head');
      var statusEl = el('span', 'dt-briefing-label', '');
      head.appendChild(statusEl);
      /* Pluralise. A one-word level read "1 words to find", which is the kind
       * of small wrongness that makes a finished game feel unfinished. */
      head.appendChild(el('span', 'dt-briefing-label',
        required.length + (required.length === 1 ? ' word' : ' words') + ' to find'));
      root.appendChild(head);

      /* ============================================================ THE WHEEL
       *
       * THIS IS THE WORD COOKIES INTERACTION, AND IT IS NOT AN INPUT BOX.
       *
       * The first version of this mechanic was a row of letter tiles over a
       * text field: you typed a word and pressed Enter. It worked, and it was
       * the wrong thing entirely - the game the user asked for is the one where
       * you DRAG THROUGH THE LETTERS with your thumb and the word forms under
       * your finger. That is the whole feel of Word Cookies: the trail behind
       * your thumb, the letters lighting as you pass them, the word assembling
       * in the air above the wheel.
       *
       * The implementation is lifted from assets/play-wordconnect.js, which has
       * shipped this interaction for months, so it is proven rather than
       * re-derived:
       *
       *   - `positions[]` is indexed BY RING SLOT, never by letter index. The
       *     trail, the SVG, and the win check all address slots, and one place
       *     holding letter indices instead of slots is exactly the bug the
       *     reference file's comment warns about (a level that plays fine but
       *     never matches its own answers).
       *   - Hits are resolved with document.elementFromPoint, so the geometry
       *     is the browser's problem and the ring stays correct at any size.
       *   - A letter may be used once per word; passing over it again is a
       *     no-op, not a deselect, so a shaking thumb does not break a word.
       *
       * The wheel is a real SVG with a polyline, so the trail is a stroke that
       * can be tapered and glow - not a chain of divs.
       *
       * Accessibility: the wheel is a pointer interaction, so it cannot be the
       * ONLY way in. Every letter is also a focusable button that can be
       * selected with Enter or Space, which builds the same trail; and a plain
       * text field is offered underneath for anyone who would rather type. The
       * swipe is the game; the keyboard is not a fallback that pretends to be
       * the game, it is the same mechanic driven deliberately.
       */
      var wheelWrap = el('div', 'dt-wheel-wrap');
      var wheel = el('div', 'dt-wheel');
      wheel.setAttribute('role', 'group');
      wheel.setAttribute('aria-label', 'Letters. Drag through them to spell a word.');
      wheelWrap.appendChild(wheel);

      /* The word forming under the thumb. */
      var current = el('p', 'dt-wheel-word');
      current.setAttribute('aria-live', 'polite');
      wheelWrap.appendChild(current);
      root.appendChild(wheelWrap);

      var letters = shuffled(level.letters).map(function (L) { return String(L).toLowerCase(); });
      var n = letters.length;
      var radius = n <= 3 ? 24 : n <= 4 ? 30 : n <= 5 ? 33 : n <= 6 ? 35 : 36;
      var positions = [];
      for (var slot = 0; slot < n; slot++) {
        var angle = (Math.PI * 2 * slot / n) - Math.PI / 2;
        positions.push({
          x: 50 + radius * Math.cos(angle),
          y: 50 + radius * Math.sin(angle)
        });
      }

      var NS = 'http://www.w3.org/2000/svg';
      var svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('viewBox', '0 0 100 100');
      svg.setAttribute('class', 'dt-wheel-svg');
      svg.setAttribute('aria-hidden', 'true');
      var poly = document.createElementNS(NS, 'polyline');
      poly.setAttribute('class', 'dt-trail');
      poly.setAttribute('points', '');
      svg.appendChild(poly);
      wheel.appendChild(svg);

      var nodes = [];
      letters.forEach(function (L, slot) {
        var p = positions[slot];
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'dt-node';
        b.textContent = L.toUpperCase();
        b.style.left = p.x + '%';
        b.style.top = p.y + '%';
        b.setAttribute('data-slot', String(slot));
        /* A letter is a control, so it is announced as one rather than read as
         * a stray character between two others. */
        b.setAttribute('aria-label', 'Letter ' + L.toUpperCase());
        wheel.appendChild(b);
        nodes.push(b);
      });

      var trail = [];

      function redraw() {
        poly.setAttribute('points', trail.map(function (s) {
          return positions[s].x + ' ' + positions[s].y;
        }).join(' '));
        nodes.forEach(function (nd, i) {
          nd.classList.toggle('is-on', trail.indexOf(i) !== -1);
          nd.classList.remove('is-hit');
        });
        current.textContent = trail.map(function (s) { return letters[s].toUpperCase(); }).join('');
        current.classList.toggle('is-armed', trail.length > 0);
      }

      function push(slot) {
        if (resolved) return;
        if (slot < 0 || slot >= n) return;
        if (trail.indexOf(slot) !== -1) return;   /* once per word */
        trail.push(slot);
        redraw();
        if (nodes[slot]) {
          nodes[slot].classList.add('is-hit');
        }
        if (root.BRYMESound && root.BRYMESound.play) { try { root.BRYMESound.play('tap'); } catch (e) {} }
      }

      function pop() {
        if (resolved || !trail.length) return;
        trail.pop();
        redraw();
      }

      function clearTrail() { trail = []; redraw(); }

      function slotAtPoint(x, y) {
        /* GUARD THE COORDINATES, NOT JUST THE RESULT.
         *
         * On a touch device pointerdown can carry clientX/clientY of NaN - the
         * coordinates are not finalised until the browser has resolved the
         * gesture. elementFromPoint(NaN, NaN) THROWS, and because it threw
         * inside beginDrag the first letter was never pushed and the whole drag
         * died on the first frame. On a phone the wheel simply did not work,
         * which is exactly what "not allowing me to connect words" was.
         *
         * isFinite() is the correct test here: NaN and Infinity are both
         * non-finite and both make elementFromPoint throw. A missing point is
         * "no letter", returned as -1, and the caller ignores it. */
        if (typeof x !== 'number' || typeof y !== 'number' ||
            !isFinite(x) || !isFinite(y)) return -1;
        var under = document.elementFromPoint(x, y);
        if (!under) return -1;
        var host = under.closest ? under.closest('.dt-node') : null;
        if (!host) return -1;
        var s = parseInt(host.getAttribute('data-slot'), 10);
        return isNaN(s) ? -1 : s;
      }

      /* A pointer event's coordinates, or the first touch's, or null. Pointer
       * events are the normal path, but a browser that reports the touch with a
       * NaN client position still carries a usable touches[0]. */
      function pointOf(ev) {
        if (ev && typeof ev.clientX === 'number' && isFinite(ev.clientX) &&
            typeof ev.clientY === 'number' && isFinite(ev.clientY)) {
          return { x: ev.clientX, y: ev.clientY };
        }
        var t = ev && ev.touches && ev.touches[0];
        if (t && isFinite(t.clientX) && isFinite(t.clientY)) {
          return { x: t.clientX, y: t.clientY };
        }
        var c = ev && ev.changedTouches && ev.changedTouches[0];
        if (c && isFinite(c.clientX) && isFinite(c.clientY)) {
          return { x: c.clientX, y: c.clientY };
        }
        return null;
      }

      function currentWord() {
        return trail.map(function (s) { return letters[s]; }).join('');
      }

      /* --- pointer driving ---------------------------------------------------
       * One set of handlers for mouse, pen and touch, because PointerEvents cover
       * all three and touch events do not exist on a desktop. `touch-action:
       * none` on the wheel (in CSS) is what stops the page scrolling out from
       * under a drag - without it the swipe scrolls the page on every phone. */
      var dragging = false;

      /* THE DRAG STARTS FROM THE LETTER THE THUMB IS ON.
       *
       * The pointerdown target IS the letter - that is what the browser hit -
       * so the first slot is read from the event target rather than from
       * coordinates. That makes the opening of the gesture immune to the NaN
       * position a touch pointer can carry, and it is also more forgiving: a
       * thumb that lands just off the centre of a 54px button still starts the
       * word instead of silently doing nothing. */
      function slotOfTarget(ev) {
        var n = ev && ev.target;
        while (n && n !== wheel) {
          if (n.getAttribute && n.hasAttribute('data-slot')) {
            var s = parseInt(n.getAttribute('data-slot'), 10);
            return isNaN(s) ? -1 : s;
          }
          n = n.parentNode;
        }
        return -1;
      }

      function beginDrag(ev) {
        if (resolved) return;
        dragging = true;
        trail = [];
        try { wheel.setPointerCapture && wheel.setPointerCapture(ev.pointerId); } catch (e) {}
        var s = slotOfTarget(ev);
        if (s < 0) {
          var pt = pointOf(ev);
          if (pt) s = slotAtPoint(pt.x, pt.y);
        }
        if (s >= 0) push(s);
        ev.preventDefault();
      }

      function moveDrag(ev) {
        if (!dragging || resolved) return;
        /* Sample the point the event reports. A fast thumb generates one event
         * per ~16ms and can skip clean over a letter between samples, which
         * reads to the player as the game ignoring them. */
        var pt = pointOf(ev);
        if (pt) {
          var s = slotAtPoint(pt.x, pt.y);
          if (s >= 0) push(s);
        }
        ev.preventDefault();
      }

      function endDrag(ev) {
        if (!dragging) return;
        dragging = false;
        try { wheel.releasePointerCapture && wheel.releasePointerCapture(ev.pointerId); } catch (e) {}
        /* The finger does not always lift exactly on a letter; resolve the last
         * point so a word finished at the edge of a button still counts. */
        var pt = pointOf(ev);
        if (pt) {
          var s = slotAtPoint(pt.x, pt.y);
          if (s >= 0) push(s);
        }
        submitCurrent();
      }

      if (root.PointerEvent) {
        wheel.addEventListener('pointerdown', beginDrag);
        wheel.addEventListener('pointermove', moveDrag);
        wheel.addEventListener('pointerup', endDrag);
        wheel.addEventListener('pointercancel', function () { dragging = false; clearTrail(); });
      } else {
        /* Very old browsers: tapping letters still works, one at a time. */
        wheel.addEventListener('touchstart', beginDrag, { passive: false });
        wheel.addEventListener('touchmove', moveDrag, { passive: false });
        wheel.addEventListener('touchend', endDrag);
        wheel.addEventListener('mousedown', beginDrag);
        wheel.addEventListener('mousemove', function (e) { if (dragging) moveDrag(e); });
        wheel.addEventListener('mouseup', endDrag);
      }

      /* --- the keyboard path -------------------------------------------------
       * Focus a letter, press Enter, and it is appended to the forming word;
       * press Enter on the word itself (or the button below) to submit. Same
       * trail, same rules. */
      nodes.forEach(function (nd) {
        nd.addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            push(parseInt(nd.getAttribute('data-slot'), 10));
          } else if (ev.key === 'Backspace') {
            ev.preventDefault();
            pop();
          }
        });
        /* A plain click adds the letter too - for a mouse user who would rather
         * click than drag. */
        nd.addEventListener('click', function (ev) {
          if (dragging) return;
          push(parseInt(nd.getAttribute('data-slot'), 10));
        });
      });

      var wordRow = el('div', 'dt-wheel-actions');
      var submitWord = el('button', 'dt-btn dt-btn--small', 'Say the word');
      submitWord.type = 'button';
      submitWord.setAttribute('data-wc-submit', '1');
      var clearBtn = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Clear');
      clearBtn.type = 'button';
      wordRow.appendChild(submitWord);
      wordRow.appendChild(clearBtn);
      root.appendChild(wordRow);

      /* Typed fallback: the same word, entered deliberately. */
      var inputRow = el('div', 'dt-inputrow dt-inputrow--quiet');
      var input = el('input', 'dt-input');
      input.type = 'text';
      input.setAttribute('autocomplete', 'off');
      input.setAttribute('autocapitalize', 'characters');
      input.setAttribute('autocorrect', 'off');
      input.setAttribute('spellcheck', 'false');
      input.setAttribute('enterkeyhint', 'go');
      input.setAttribute('aria-label', 'Or type a word from these letters');
      /* A dashed rule with nothing in it reads as a broken chip: on a phone the
       * fallback looked like two grey pills. It also needs to say what it is,
       * because "a word from these letters" is the only description of the
       * interaction a screen reader gets from it. */
      input.setAttribute('placeholder', 'or type a word');
      input.maxLength = level.letters.length;
      inputRow.appendChild(input);
      root.appendChild(inputRow);

      var feedback = el('p', 'dt-gate-feedback', '');
      root.appendChild(feedback);

      var foundWrap = el('div', 'dt-found');
      root.appendChild(foundWrap);

      var controls = el('div', 'dt-briefing-controls');
      var hintBtn = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Hint');
      hintBtn.type = 'button';
      var leave = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Back to suspects');
      leave.type = 'button';
      leave.addEventListener('click', function () {
        if (resolved) return;
        resolved = true;
        resolve({ passed: false, score: found.length, details: { abandoned: true } });
        if (opts.onExit) opts.onExit();
      });
      controls.appendChild(hintBtn);
      controls.appendChild(leave);
      root.appendChild(controls);

      container.appendChild(root);

      function paintFound() {
        clear(foundWrap);
        required.forEach(function (w) {
          var got = found.indexOf(w) !== -1;
          /* A FOUND WORD IS A WORD YOU COLLECTED, NOT A PILL.
           *
           * These used to be three dots in a rounded grey capsule - the same
           * chip component the rest of the app uses for "0 of 3 statements".
           * On a word game that reads as a broken control, and it hides the one
           * piece of information a solver wants from an unsolved word: its
           * length. Each slot is now a row of letter-sized boxes, empty until
           * the word is found and then filled with its letters, so "2 words to
           * find" is legible as a crossword rather than a status bar. */
          var slot = el('span', 'dt-wslot' + (got ? ' dt-wslot--done' : ''));
          slot.setAttribute('aria-label', got ? w : w.length + ' letters, not found');
          for (var bi = 0; bi < w.length; bi++) {
            slot.appendChild(el('span', 'dt-wslot-box',
              got ? w.charAt(bi).toUpperCase() : ''));
          }
          foundWrap.appendChild(slot);
        });
        statusEl.textContent = found.length + ' of ' + required.length + ' found' +
          (bonus.length ? ' · ' + bonus.length + ' bonus' : '');
      }

      function finish() {
        if (resolved) return;
        resolved = true;
        clear(container);
        var done = el('div', 'dt-gate-body');
        done.appendChild(el('p', 'dt-overlay-title', 'The words are yours.'));
        done.appendChild(el('p', 'dt-overlay-sub',
          'You found all ' + required.length +
          (required.length === 1 ? ' word' : ' words') +
          (bonus.length ? ', plus ' + bonus.length + ' extra' : '') +
          (hintsUsed ? ' (with ' + hintsUsed + ' hint' + (hintsUsed > 1 ? 's' : '') + ')' : '') + '.'));
        var row = el('div', 'dt-briefing-controls');
        var go = el('button', 'dt-btn dt-btn--small', 'Continue');
        go.type = 'button';
        done.appendChild(row);
        container.appendChild(done);
        resolve({
          passed: true,
          score: found.length,
          details: {
            levelId: level.id,
            found: found.slice(),
            bonus: bonus.slice(),
            hintsUsed: hintsUsed
          }
        });
        /* The caller closes the overlay when it receives the verdict, so the
         * button is only here for the player who wants to read the score. */
        go.addEventListener('click', function () { if (opts.onExit) opts.onExit(); });
        row.appendChild(go);
      }

      function tryWord(raw) {
        var w = String(raw || '').trim().toLowerCase();
        if (!w) return;
        if (w.length < MIN_WORD) {
          feedback.textContent = 'Three letters at least.';
          shake();
          return;
        }
        if (!spellable(w, cnt)) {
          feedback.textContent = '“' + w + '” needs letters you have not got.';
          shake();
          return;
        }
        if (found.indexOf(w) !== -1 || bonus.indexOf(w) !== -1) {
          feedback.textContent = 'You have that one already.';
          shake();
          return;
        }
        if (required.indexOf(w) !== -1) {
          found.push(w);
          feedback.textContent = 'Yes — “' + w + '”.';
          current.classList.add('is-good');
          setTimeout(function () { current.classList.remove('is-good'); }, 620);
          input.value = '';
          clearTrail();
          paintFound();
          if (found.length === required.length) { finish(); return; }
          return;
        }
        if (bonusSet[w]) {
          bonus.push(w);
          feedback.textContent = '“' + w + '” counts — a bonus word.';
          input.value = '';
          clearTrail();
          paintFound();
          return;
        }
        feedback.textContent = '“' + w + '” is not in this set.';
        shake();
      }

      /* Submitting from the wheel: the trail is the word. On a miss the letters
       * are released and the player can start again without hunting for a clear
       * button - which is exactly how Word Cookies behaves. */
      function submitCurrent() {
        var w = currentWord();
        if (!w) return;
        current.classList.remove('is-good');
        tryWord(w);
        if (w.length && found.indexOf(w) === -1 && bonus.indexOf(w) === -1) {
          setTimeout(clearTrail, 260);
        }
      }

      function shake() {
        current.classList.remove('is-bad');
        void current.offsetWidth;
        current.classList.add('is-bad');
        setTimeout(function () { current.classList.remove('is-bad'); }, 460);
        if (navigator.vibrate) { try { navigator.vibrate(18); } catch (e) {} }
      }

      submitWord.addEventListener('click', submitCurrent);
      clearBtn.addEventListener('click', function () { clearTrail(); input.value = ''; });
      input.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); tryWord(input.value); }
      });
      input.addEventListener('input', function () {
        /* Typing and dragging are the same word: keep them from disagreeing. */
        if (input.value.trim()) clearTrail();
      });

      hintBtn.addEventListener('click', function () {
        var missing = required.filter(function (w) { return found.indexOf(w) === -1; });
        if (!missing.length) return;
        hintsUsed += 1;
        /* A hint gives the FIRST LETTER and the length, never the word. A hint
         * that hands over the answer turns a gate into a formality. */
        var w = missing[0];
        feedback.textContent = 'Hint: ' + w.length + ' letters, starts with “' +
          w.charAt(0).toUpperCase() + '”.';
      });

      paintFound();
      /* NO AUTOFOCUS. This used to focus the text field on mount, which on a
       * phone immediately raised the on-screen keyboard over the wheel and made
       * the drag interaction unusable. The wheel is the way in; the field is
       * there for whoever wants it. */
      redraw();
    });
  }

  var api = { mount: mount, pickLevel: pickLevel, spellable: spellable, counts: counts };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BRYMEConnect = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
