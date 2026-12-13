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
      head.appendChild(el('span', 'dt-briefing-label', required.length + ' words to find'));
      root.appendChild(head);

      var tray = el('div', 'dt-tiles');
      var tileEls = [];
      shuffled(level.letters).forEach(function (L) {
        var t = el('span', 'dt-tile', String(L).toUpperCase());
        tileEls.push(t);
        tray.appendChild(t);
      });
      root.appendChild(tray);

      var inputRow = el('div', 'dt-inputrow');
      var input = el('input', 'dt-input');
      input.type = 'text';
      input.setAttribute('autocomplete', 'off');
      input.setAttribute('autocapitalize', 'characters');
      input.setAttribute('autocorrect', 'off');
      input.setAttribute('spellcheck', 'false');
      input.setAttribute('enterkeyhint', 'go');
      input.setAttribute('aria-label', 'Type a word from these letters');
      input.maxLength = level.letters.length;
      var submit = el('button', 'dt-btn dt-btn--small', 'Enter');
      submit.type = 'button';
      inputRow.appendChild(input);
      inputRow.appendChild(submit);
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
          var chip = el('span', 'dt-chip' + (got ? ' dt-chip--done' : ''),
            got ? w : '· · ·');
          foundWrap.appendChild(chip);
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
          'You found all ' + required.length + ' words' +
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
        if (w.length < MIN_WORD) { feedback.textContent = 'Three letters at least.'; return; }
        if (!spellable(w, cnt)) {
          feedback.textContent = '“' + w + '” needs letters you have not got.';
          return;
        }
        if (found.indexOf(w) !== -1 || bonus.indexOf(w) !== -1) {
          feedback.textContent = 'You have that one already.';
          return;
        }
        if (required.indexOf(w) !== -1) {
          found.push(w);
          feedback.textContent = 'Yes — “' + w + '”.';
          input.value = '';
          paintFound();
          if (found.length === required.length) { finish(); return; }
          return;
        }
        if (bonusSet[w]) {
          bonus.push(w);
          feedback.textContent = '“' + w + '” counts — a bonus word.';
          input.value = '';
          paintFound();
          return;
        }
        feedback.textContent = '“' + w + '” is not in this set.';
      }

      submit.addEventListener('click', function () { tryWord(input.value); });
      input.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); tryWord(input.value); }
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
      input.focus();
    });
  }

  var api = { mount: mount, pickLevel: pickLevel, spellable: spellable, counts: counts };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BRYMEConnect = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
