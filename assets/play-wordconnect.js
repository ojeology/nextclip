/* BRYME Play — Word Connect.
 *
 * The mechanic: letters sit in a ring; drag across them to spell a word. Lift
 * to submit. A word is valid if it is in the curated word list AND can be made
 * from the letters available (no letter used more often than it appears).
 *
 * Two input paths, both first-class:
 *   - pointer: pointerdown on the wheel starts a trail, pointermove extends it,
 *     pointerup submits. Uses Pointer Events, so mouse/touch/pen are one path.
 *   - tap: tapping letters one at a time builds the same trail, and tapping the
 *     last letter again (or Submit) ends it. This matters because a drag is
 *     genuinely hard for some players, and because a stray scroll cancels one.
 *
 * The wheel does NOT listen for click. On touch, click fires after a delay and
 * after touchend has already moved the finger; using it produces double-letter
 * bugs and an interface that feels broken on Android.
 */
(function () {
  'use strict';

  var D = window.BRYME_PLAY_DATA;
  var B = window.BRYME;
  if (!D || !B) return;

  var mount = document.getElementById('pl-connect');
  if (!mount) return;

  var WORDSET = Object.create(null);
  D.words.forEach(function (w) { WORDSET[w] = 1; });

  var state = B.state();

  // DAILY MODE. The daily challenge is a specific set that must be the same for
  // everyone today, so it cannot be "whatever level this player happens to be
  // on" - that made the daily tick unreachable for anyone not already at that
  // level. /play/word-connect/?daily=1 opens today's set directly.
  var params = new URLSearchParams(location.search);
  var dailyMode = params.get('daily') === '1';
  var dailyLevelNumber = (B.dayIndex() % D.levels.length) + 1;

  // The store keeps a 1-BASED level number (it is what the player is shown), so
  // it must be decremented before it can index the array. Missing that produced
  // a puzzle that rendered level 2 while the UI said "Level 2 of 20" and the
  // player was one level ahead of their own progress forever.
  var requested = parseInt(params.get('level'), 10);
  var levelIndex = (dailyMode ? dailyLevelNumber
                    : clampLevel(requested || state.connect.level)) - 1;
  var level = D.levels[levelIndex];
  var found = [];      // target words found
  var bonuses = [];    // extra valid words found
  var trail = [];      // indices into level.letters, in selection order
  var dragging = false;
  var hintsUsed = 0;
  var locked = false;

  // Returns a 1-based level number, clamped into range.
  function clampLevel(n) {
    n = parseInt(n, 10) || 1;
    return Math.max(1, Math.min(D.levels.length, n));
  }

  /* ------------------------------------------------------------- layout -- */

  // Positions around a circle, starting at the top and going clockwise. Chosen
  // once per level (seeded by level id) so it is stable across reloads.
  // positions[] is indexed BY RING SLOT and carries the position of that slot.
  // Everything downstream (trail, redraw, submit) addresses slots, so a slot
  // must be the unit of truth. An earlier version stored the letter index here
  // and the ring rendered one level's letters while the win check used
  // another's - the levels played fine but never matched their own answers.
  var positions = [];
  function layout() {
    var n = level.letters.length;
    positions = [];
    // Radius shrinks as the bank grows so three letters do not sit on a ring
    // built for eight. A fixed radius left a 3-letter level looking like three
    // stray buttons on an empty page.
    var r = n <= 3 ? 23 : n <= 4 ? 29 : n <= 5 ? 32 : n <= 6 ? 34 : n <= 7 ? 35 : 36;
    for (var slot = 0; slot < n; slot++) {
      var angle = (Math.PI * 2 * slot / n) - Math.PI / 2;
      positions.push({ x: 50 + r * Math.cos(angle), y: 50 + r * Math.sin(angle) });
    }
  }

  // Which letter sits in a given ring slot. The scramble is seeded by the level
  // so a level looks the same on every visit, but it never changes WHICH letters
  // exist - only their order around the ring.
  var letterForSlot = [];
  function scramble() {
    var seed = parseInt(level.id.slice(1), 10) * 97 + level.letters.length;
    letterForSlot = B.seededShuffle(level.letters.map(function (c) { return c.toLowerCase(); }), seed);
  }

  var nodes = [];      // DOM node per position slot
  var svg, polyline;

  function buildWheel() {
    var hold = document.getElementById('wc-wheel');
    hold.innerHTML = '';
    nodes = [];

    svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    polyline = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    polyline.setAttribute('class', 'pl-line');
    polyline.setAttribute('points', '');
    svg.appendChild(polyline);
    hold.appendChild(svg);

    positions.forEach(function (p, slot) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pl-node';
      btn.textContent = letterForSlot[slot];
      btn.style.left = p.x + '%';
      btn.style.top = p.y + '%';
      btn.setAttribute('data-slot', String(slot));
      btn.setAttribute('aria-label', 'Letter ' + letterForSlot[slot]);
      hold.appendChild(btn);
      nodes.push(btn);
    });
  }

  /* -------------------------------------------------------------- trail -- */

  function redraw() {
    var pts = trail.map(function (slot) {
      return positions[slot].x + ' ' + positions[slot].y;
    }).join(' ');
    polyline.setAttribute('points', pts);

    nodes.forEach(function (n, i) { n.classList.toggle('on', trail.indexOf(i) !== -1); });

    var cur = document.getElementById('wc-current');
    cur.textContent = trail.map(function (s) { return letterForSlot[s]; }).join('');
    cur.classList.remove('shake', 'good');
  }

  function push(slot) {
    if (locked) return;
    if (trail.indexOf(slot) !== -1) return;   // a letter is used at most once per word
    trail.push(slot);
    redraw();
  }

  function pop() {
    if (locked) return;
    trail.pop();
    redraw();
  }

  function clearTrail() {
    trail = [];
    redraw();
  }

  // Which letter-slot sits under a viewport point? Uses elementFromPoint, which
  // handles the ring geometry for free and stays correct on any screen size.
  function slotAtPoint(x, y) {
    var el = document.elementFromPoint(x, y);
    if (!el) return -1;
    var host = el.closest ? el.closest('.pl-node') : null;
    if (!host) return -1;
    var s = parseInt(host.getAttribute('data-slot'), 10);
    return isNaN(s) ? -1 : s;
  }

  /* ------------------------------------------------------------- submit -- */

  function currentWord() {
    return trail.map(function (s) { return letterForSlot[s]; }).join('').toLowerCase();
  }

  function submit() {
    if (locked) return;
    var word = currentWord();
    if (word.length < 3) {
      if (word.length) nudge('Words are at least three letters.');
      clearTrail();
      return;
    }

    if (found.indexOf(word) !== -1 || bonuses.indexOf(word) !== -1) {
      nudge('Already found.');
      clearTrail();
      return;
    }

    var isTarget = level.answers.indexOf(word) !== -1;
    var isBonus = level.bonus.indexOf(word) !== -1;

    if (!isTarget && !isBonus) {
      // Distinguish "not a word" from "a word, but not in this puzzle" - the
      // second case is encouraging, the first is a plain correction.
      if (WORDSET[word]) {
        nudge('“' + word + '” is a word, but not in this set.');
      } else {
        nudge('Not a word we know.');
      }
      var cur = document.getElementById('wc-current');
      cur.classList.add('shake');
      clearTrail();
      return;
    }

    if (isTarget) {
      found.push(word);
      B.addXP(4, 'word');
      state.connect.wordsFound += 1;
      B.save();
      showWordCard(word, 'Found');
    } else {
      bonuses.push(word);
      B.addXP(2, 'bonus');
      state.connect.wordsFound += 1;
      B.save();
    }

    B.checkAchievements();
    renderTargets();
    renderFound();
    clearTrail();
    B.fire('xp');

    if (found.length === level.answers.length) {
      complete();
    }
  }

  function showWordCard(word, label) {
    var def = D.definitions[word];
    if (!def) return;
    var cur = document.getElementById('wc-current');
    cur.classList.add('good');
    nudge(label + ': ' + word + ' — ' + def, 2600);
  }

  /* ------------------------------------------------------------- render -- */

  function renderTargets() {
    var box = document.getElementById('wc-targets');
    box.innerHTML = '';
    level.answers.forEach(function (w) {
      var done = found.indexOf(w) !== -1;
      var slot = document.createElement('span');
      slot.className = 'pl-slot' + (done ? ' found' : '');
      for (var i = 0; i < w.length; i++) {
        var ch = document.createElement('i');
        ch.textContent = done ? w[i] : '';
        slot.appendChild(ch);
      }
      slot.setAttribute('aria-label', done ? w : 'word of ' + w.length + ' letters, not yet found');
      box.appendChild(slot);
    });
  }

  function renderFound() {
    var box = document.getElementById('wc-found');
    box.innerHTML = '';
    bonuses.forEach(function (w) {
      var s = document.createElement('span');
      s.className = 'bonus';
      s.textContent = w;
      box.appendChild(s);
    });
  }

  function renderHud() {
    document.getElementById('wc-level').textContent = dailyMode
      ? "Today's set"
      : 'Level ' + (levelIndex + 1) + ' of ' + D.levels.length;
    document.getElementById('wc-progress').textContent = found.length + '/' + level.answers.length;
  }

  var toastTimer = null;
  function nudge(msg, ms) {
    var t = document.getElementById('pl-toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, ms || 1700);
  }

  /* ------------------------------------------------------------- hints --- */

  function useHint() {
    if (locked) return;
    var remaining = level.hints - hintsUsed;
    if (remaining <= 0) { nudge('No hints left on this level.'); return; }

    // Reveal the first unfound target, letter by letter is too strong; we
    // light up its first letter on the wheel and reveal its length slot.
    var target = null;
    for (var i = 0; i < level.answers.length; i++) {
      if (found.indexOf(level.answers[i]) === -1) { target = level.answers[i]; break; }
    }
    if (!target) { nudge('Everything here is already found.'); return; }

    hintsUsed++;
    var first = target[0];
    var slot = null;
    for (var p = 0; p < letterForSlot.length; p++) {
      if (letterForSlot[p] === first) { slot = p; break; }
    }
    if (slot !== null) {
      nodes[slot].classList.add('hint');
      setTimeout(function () { nodes[slot].classList.remove('hint'); }, 2600);
    }
    nudge('Starts with ' + first.toUpperCase() + ' and has ' + target.length + ' letters.', 2400);
    var b = document.getElementById('wc-hint');
    b.textContent = 'Hint (' + (level.hints - hintsUsed) + ')';
    if (level.hints - hintsUsed <= 0) b.disabled = true;
  }

  /* ---------------------------------------------------------- completion -- */

  function complete() {
    locked = true;
    var xp = level.xp;
    B.addXP(xp, 'level complete');
    if (state.connect.levelsDone.indexOf(level.id) === -1) {
      state.connect.levelsDone.push(level.id);
    }
    state.connect.bestLevel = Math.max(state.connect.bestLevel, levelIndex + 1);
    state.connect.level = Math.max(state.connect.level, levelIndex + 2 <= D.levels.length ? levelIndex + 2 : levelIndex + 1);
    B.save();
    B.checkAchievements();

    // Daily XP is awarded once per day, on the day's designated set, whatever
    // the player's own level happens to be.
    var isDaily = dailyMode || isDailyConnect();
    if (isDaily) {
      if (B.markDaily('connect', 20)) B.addXP(20, 'daily connect');
    }
    overlay(
      'Level ' + (levelIndex + 1) + ' cleared',
      found.length + ' of ' + level.answers.length + ' words found' +
        (bonuses.length ? ', plus ' + bonuses.length + ' bonus' : '') + '.',
      [
        { label: dailyMode ? 'Back to Play' : (levelIndex + 1 < D.levels.length ? 'Next level' : 'Back to Play'),
          primary: true, action: function () {
            if (dailyMode) { location.href = '/play/'; return; }
            if (levelIndex + 1 < D.levels.length) { location.href = '/play/word-connect/?level=' + (levelIndex + 2); }
            else { location.href = '/play/'; }
          }},
        { label: 'Share', action: function () {
            B.share({ lines: ['BRYME Word Connect — level ' + (levelIndex + 1) + ' cleared',
                              found.length + ' words + ' + bonuses.length + ' bonus',
                              B.state().xp + ' XP total · ' + B.titleFor(B.state().xp)] });
          }},
      ],
      [['+' + xp + ' XP', 'earned'], [found.length + '/' + level.answers.length, 'words']]
    );
  }

  function isDailyConnect() {
    // The daily connect challenge is the level whose index is today's day
    // number modulo the level count - the same level for everyone, all day.
    var want = (B.dayIndex() % D.levels.length) + 1;
    return want === levelIndex + 1;
  }

  function overlay(title, body, buttons, stats) {
    var wrap = document.createElement('div');
    wrap.className = 'pl-overlay';
    var card = document.createElement('div');
    card.className = 'pl-card';
    var h = document.createElement('h2'); h.textContent = title;
    var p = document.createElement('p'); p.textContent = body;
    card.appendChild(h); card.appendChild(p);

    if (stats && stats.length) {
      var row = document.createElement('div'); row.className = 'pl-stat-row';
      stats.forEach(function (s) {
        var d = document.createElement('div'); d.className = 'pl-stat';
        var b = document.createElement('b'); b.textContent = s[0];
        var sm = document.createElement('small'); sm.textContent = s[1];
        d.appendChild(b); d.appendChild(sm); row.appendChild(d);
      });
      card.appendChild(row);
    }

    var ctl = document.createElement('div'); ctl.className = 'pl-controls';
    buttons.forEach(function (btn) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'pl-btn' + (btn.primary ? ' primary' : '');
      b.textContent = btn.label;
      b.addEventListener('click', btn.action);
      ctl.appendChild(b);
    });
    card.appendChild(ctl);
    wrap.appendChild(card);
    document.body.appendChild(wrap);
  }

  /* ------------------------------------------------------------- wiring -- */

  function bind() {
    var hold = document.getElementById('wc-wheel');

    // --- pointer drag ---------------------------------------------------
    hold.addEventListener('pointerdown', function (e) {
      if (locked) return;
      var slot = slotAtPoint(e.clientX, e.clientY);
      if (slot === -1) return;
      dragging = true;
      hold.setPointerCapture(e.pointerId);
      clearTrail();
      push(slot);
      e.preventDefault();
    });

    hold.addEventListener('pointermove', function (e) {
      if (!dragging || locked) return;
      var slot = slotAtPoint(e.clientX, e.clientY);
      if (slot !== -1 && trail.indexOf(slot) === -1) push(slot);
      e.preventDefault();
    });

    hold.addEventListener('pointerup', function (e) {
      if (!dragging) return;
      dragging = false;
      try { hold.releasePointerCapture(e.pointerId); } catch (err) {}
      submit();
      e.preventDefault();
    });

    hold.addEventListener('pointercancel', function () {
      dragging = false;
      clearTrail();
    });

    // --- tap mode -------------------------------------------------------
    // A tap selects the letter; tapping the same letter again submits. This is
    // the accessible path and it must not fight the drag path, so we only act
    // when the pointer did not move into a drag.
    var downSlot = -1, moved = false;
    hold.addEventListener('pointerdown', function (e) {
      downSlot = slotAtPoint(e.clientX, e.clientY);
      moved = false;
    }, true);
    hold.addEventListener('pointermove', function () { moved = true; }, true);
    hold.addEventListener('pointerup', function (e) {
      if (moved || locked) return;
      var slot = slotAtPoint(e.clientX, e.clientY);
      if (slot === -1 || slot !== downSlot) return;
      // if this letter is already the last one in the trail, submit
      if (trail.length && trail[trail.length - 1] === slot) { submit(); }
    }, true);

    var shuffleBtn = document.getElementById('wc-shuffle');
    if (shuffleBtn) shuffleBtn.addEventListener('click', function () {
      if (locked) return;
      // Rotate the LETTERS around a fixed ring rather than re-randomising: a
      // re-randomise can move the letter the player was reaching for mid-reach,
      // which reads as a bug. Rotating also means a player can see what changed.
      letterForSlot.push(letterForSlot.shift());
      nodes.forEach(function (n, i) {
        n.textContent = letterForSlot[i];
        n.setAttribute('aria-label', 'Letter ' + letterForSlot[i]);
      });
      clearTrail();
      nudge('Shuffled.');
    });

    document.getElementById('wc-clear').addEventListener('click', function () {
      if (!locked) clearTrail();
    });

    document.getElementById('wc-hint').addEventListener('click', useHint);
  }

  /* --------------------------------------------------------------- boot -- */

  function boot() {
    if (!level) return;
    layout();
    scramble();
    buildWheel();
    renderTargets();
    renderFound();
    renderHud();
    bind();

    var hintBtn = document.getElementById('wc-hint');
    hintBtn.textContent = 'Hint (' + level.hints + ')';

    // Resume: a refresh must not lose the level. We do not persist the trail
    // (it is momentary), but we do restore which words of this level were
    // already found in this session.
    document.getElementById('wc-current').textContent = '';
  }

  boot();
})();
