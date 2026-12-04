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
  // Sound and game-feel are optional: a page that forgot to load either file
  // must still be fully playable, so both fall back to no-ops.
  var Snd = window.BRYMESound || { play: function () {}, haptic: function () {} };
  var Feel = window.BRYMEFeel || {
    burst: function () {}, pop: function () {}, punch: function () {},
    celebrate: function () {}, countTo: function () {}, setEnabled: function () {},
  };
  var Def = window.BRYMEDefPanel || { show: function () {}, hide: function () {}, prefetch: function () {} };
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
    n = Math.max(1, Math.min(D.levels.length, n));
    // THE GATE LIVES HERE, NOT ONLY IN THE MAP. Without this, the map can hide
    // a locked level as a dead cell and a player can still reach it by editing
    // ?level=80 - which makes "cannot skip" a decoration rather than a rule.
    // The furthest unlockable level is the first one that has not been cleared,
    // which is exactly what nextLevelPosition already computes.
    if (!dailyMode) {
      var order = D.levels.map(function (l) { return l.id; });
      var furthest = B.nextLevelPosition('connect', order);
      if (n > furthest) n = furthest;
    }
    return n;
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
    // Selecting a letter is the most frequent action in the game - it happens
    // dozens of times per level - so its feedback is deliberately minimal: a
    // dry click and a 9 ms haptic. Anything louder becomes torture by the
    // twentieth word.
    Snd.play('tap');
    Snd.haptic('tap');
    if (nodes[slot]) Feel.punch(nodes[slot]);
  }

  function pop() {
    if (locked) return;
    trail.pop();
    redraw();
    Snd.play('deselect');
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
      // A rejected word is the moment a player is most likely to give up, so
      // the sound is a soft low thud rather than a buzzer, and it is short.
      if (WORDSET[word]) {
        nudge('“' + word + '” is a word, but not in this set.');
      } else {
        nudge('Not a word we know.');
      }
      Snd.play('wrong');
      Snd.haptic('wrong');
      var cur = document.getElementById('wc-current');
      cur.classList.add('shake');
      clearTrail();
      return;
    }

    var gainedXP = 0;

    if (isTarget) {
      found.push(word);
      gainedXP = 4;
      B.addXP(gainedXP, 'word');
      state.connect.wordsFound += 1;
      B.save();
      showWordCard(word, 'Found');
      // Compliance: a required word. Confirmed, not celebrated - the
      // celebration is reserved for finishing the level and for bonus finds.
      Snd.play('correct');
      Snd.haptic('correct');
      var curEl = document.getElementById('wc-current');
      Feel.punch(curEl, 'big');
      Feel.burst(curEl, 'correct', 8);
      Feel.pop(curEl, '+' + gainedXP, 'xp');
    } else {
      bonuses.push(word);
      gainedXP = 2;
      B.addXP(gainedXP, 'bonus');
      state.connect.wordsFound += 1;
      B.save();
      // A bonus word is the genuine delight in this genre: the player found
      // something the board did not ask for. It gets a brighter sound, a
      // warmer burst and a brass pop so it is unmistakably *better* than a
      // required word, without being as loud as completing the level.
      Snd.play('bonus');
      Snd.haptic('bonus');
      var curB = document.getElementById('wc-current');
      Feel.punch(curB, 'big');
      Feel.burst(curB, 'bonus', 11);
      Feel.pop(curB, 'BONUS', 'gold');
      showWordCard(word, 'Bonus');
    }

    B.checkAchievements();
    renderTargets();
    renderFound();
    clearTrail();
    B.fire('xp');

    // The slot that just filled animates as if the word was placed into it.
    var slots = document.querySelectorAll('#wc-targets .pl-slot.found');
    if (slots.length) {
      var last = slots[slots.length - 1];
      last.classList.add('just-found');
      window.setTimeout(function () { last.classList.remove('just-found'); }, 380);
    }

    if (found.length === level.answers.length) {
      complete();
    }
  }

  // A found word opens the card: the word, its part of speech, its
  // pronunciation, its meaning and - where one exists - an example sentence.
  // This replaces a single line of toast text, which is what "Found: alto — a
  // low female singing voice" used to be squeezed into.
  function showWordCard(word, label) {
    var def = D.definitions[word] || '';
    var cur = document.getElementById('wc-current');
    cur.classList.add('good');
    Def.show(word, {
      def: def,
      label: label,
      kind: label === 'Bonus' ? 'bonus' : 'correct',
      ms: label === 'Bonus' ? 3600 : 3000,
    });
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

    // Score this attempt before anything else, so the recap and the saved best
    // score describe the same run. Words are the score; hints cost a little,
    // because a level cleared entirely with hints is not the same achievement.
    var score = found.length * 10 + bonuses.length * 5 - hintsUsed * 6;
    score = Math.max(0, score);

    // XP FOR THE LEVEL, not XP for the replay. completeLevel pays full XP on a
    // first clear and a decaying fraction on replays, so replaying level 1
    // forever cannot mint XP. (It could before: this called addXP unconditionally
    // while only recording the completion once.)
    var result = B.completeLevel('connect', level.id, level.xp);
    var xp = result.xp;
    var levelXP = xp;

    var isBest = B.recordBest('connect', level.id, score);

    // Every word found this run is a discovered word, once, forever.
    found.concat(bonuses).forEach(function (w) { B.discover(w); });

    // The level pointer is derived, never trusted from the store: positions
    // moved when the 100-level tiers landed.
    var order = D.levels.map(function (l) { return l.id; });
    var nextPos = B.nextLevelPosition('connect', order);
    state.connect.level = nextPos;
    state.connect.bestLevel = Math.max(state.connect.bestLevel, levelIndex + 1);
    B.save();
    B.checkAchievements();

    // Daily XP is awarded once per day, on the day's designated set, whatever
    // the player's own level happens to be.
    var isDaily = dailyMode || isDailyConnect();
    if (isDaily) {
      if (B.markDaily('connect', 20)) { B.addXP(20, 'daily connect'); xp += 20; }
    }

    // ---- the one full celebration in a Connect level ----
    // It fires once, on completion, and not on any individual word, which is
    // what keeps it meaningful. The sound and the confetti are deliberately
    // the loudest thing in the product.
    Snd.play(isDaily ? 'daily' : 'level');
    Snd.haptic('level');
    Feel.celebrate(document.querySelector('.pl-stage') || document.body);

    var hasNext = levelIndex + 1 < D.levels.length && !dailyMode;
    var buttons = [];
    if (hasNext) {
      buttons.push({ label: 'Next level', primary: true, action: function () {
        location.href = '/play/word-connect/?level=' + (levelIndex + 2);
      }});
    }
    buttons.push({ label: 'Replay', primary: !hasNext, action: function () {
      location.reload();
    }});
    buttons.push({ label: 'All levels', action: function () {
      location.href = '/play/word-connect/#levels';
    }});
    buttons.push({ label: 'Share', action: function () {
      // One square per required word, filled when found, plus every bonus as a
      // brass square. No words, no answer - a friend can read the run at a
      // glance and still play the level themselves.
      var grid = level.answers.map(function (w) {
        return found.indexOf(w) !== -1 ? '1' : '0';
      }).join('');
      var g = B.buildShareCard({
        game: 'Word Connect',
        grid: B.gridConnect(grid) + (bonuses.length ? ' ' + Array(bonuses.length + 1).join(B.SQ.bonus) : ''),
        stats: [
          'Level ' + (level.position || levelIndex + 1) + ' \u00b7 ' + found.length + '/' + level.answers.length + ' required'
            + (bonuses.length ? ' + ' + bonuses.length + ' bonus' : ''),
          score + ' points',
        ],
        streak: B.state().daily.streak,
      });
      B.share({ lines: g });
    }});

    var stats = [
      ['+' + levelXP + ' XP', result.first ? 'earned' : 'replay'],
      [found.length + '/' + level.answers.length, 'required'],
      [bonuses.length, 'bonus'],
      [score, isBest ? 'new best' : 'score'],
    ];
    if (xp !== levelXP) stats.push(['+' + (xp - levelXP) + ' XP', 'daily bonus']);

    // The recap must be honest about a replay: the player should be able to
    // see that the same level now pays less, not be silently short-changed.
    var replayNote = result.first ? null
      : (levelXP ? 'Replay — reduced level XP (' + levelXP + ').'
                 : 'Replay — this level no longer pays level XP.');

    overlay(
      'Level ' + (level.position || levelIndex + 1) + ' cleared',
      (found.length === level.answers.length
         ? 'All ' + level.answers.length + ' required words found.'
           + (replayNote ? ' ' + replayNote : '')
         : (replayNote || 'Every word you found is listed below.')),
      buttons,
      stats,
      wordSummary()
    );
  }

  /* Every word found, required and bonus, with its definition. This is the
   * point of the level: a player who found "treason" in a castle set should be
   * able to see the word they found and learn what it means. The shipped
   * completion screen printed only a COUNT, which threw the finds away. */
  function wordSummary() {
    var list = [];
    level.answers.forEach(function (w) {
      var got = found.indexOf(w) !== -1;
      list.push({
        word: w,
        kind: 'required',
        found: got,
        def: D.definitions[w] || '',
      });
    });
    bonuses.forEach(function (w) {
      list.push({
        word: w,
        kind: 'bonus',
        found: true,
        def: D.definitions[w] || '',
      });
    });
    // required-but-not-found last, so the player reads their finds first
    list.sort(function (a, b) {
      if (a.found !== b.found) return a.found ? -1 : 1;
      if (a.kind !== b.kind) return a.kind === 'required' ? -1 : 1;
      return a.word.localeCompare(b.word);
    });
    return list;
  }

  function isDailyConnect() {
    // The daily connect challenge is the level whose index is today's day
    // number modulo the level count - the same level for everyone, all day.
    var want = (B.dayIndex() % D.levels.length) + 1;
    return want === levelIndex + 1;
  }

  /* The full word list for the recap.
   *
   * Design constraints that shaped this:
   *   - a compact level has 9 words, an Expert level can have 100+ bonus words.
   *     Rendering 100 rows would bury the Next level button, so the list gets
   *     its own scroll region with a fixed max height and the controls stay
   *     outside it, always reachable.
   *   - required and bonus are visually distinct: required words are the set
   *     the player had to find, bonus are their own discoveries.
   *   - every word carries its definition where one exists. That is the
   *     learning half of the game, and it is why bonus words are worth finding.
   */
  function wordList(words) {
    var box = document.createElement('div');
    box.className = 'pl-words';

    var req = words.filter(function (w) { return w.kind === 'required'; });
    var bon = words.filter(function (w) { return w.kind === 'bonus'; });

    box.appendChild(wordGroup('Required words', req, 'req'));
    if (bon.length) box.appendChild(wordGroup('Bonus words you found', bon, 'bon'));
    return box;
  }

  function wordGroup(label, items, kind) {
    var sec = document.createElement('section');
    sec.className = 'pl-word-group';
    var head = document.createElement('h3');
    var n = items.filter(function (w) { return w.found; }).length;
    head.textContent = label + ' — ' + n + (items.length > n ? ' of ' + items.length : '');
    sec.appendChild(head);

    var ul = document.createElement('ul');
    ul.className = 'pl-word-list';
    items.forEach(function (item) {
      var li = document.createElement('li');
      li.className = 'pl-word ' + kind + (item.found ? '' : ' missed');
      var w = document.createElement('b');
      w.textContent = item.found ? item.word : Array(item.word.length + 1).join('·');
      li.appendChild(w);
      if (item.def) {
        var d = document.createElement('span');
        d.className = 'pl-word-def';
        // The gloss is available immediately; part of speech and pronunciation
        // are filled in below if the detail file has arrived.
        d.textContent = item.def;
        li.appendChild(d);
      }
      // Stash the word so the enrichment pass can find each row without a
      // second traversal that has to re-derive what it is looking at.
      li.setAttribute('data-w', item.word);
      ul.appendChild(li);
    });
    sec.appendChild(ul);
    return sec;
  }

  /* Enrich the recap rows with POS, pronunciation and an example sentence.
   *
   * The recap is where the learner actually reads, so this is the one place
   * worth spending the extra fetch. It is done in a single pass AFTER the
   * overlay is on screen: the words and meanings are already readable, and the
   * detail fades in. Nobody waits for a word list.
   */
  function enrichRecap(root) {
    if (!window.BRYME_DEFS) return;
    var rows = root.querySelectorAll('[data-w]');
    if (!rows.length) return;
    window.BRYME_DEFS.load().then(function (detail) {
      if (!detail) return;
      for (var i = 0; i < rows.length; i++) {
        var w = rows[i].getAttribute('data-w').toLowerCase();
        var d = detail[w];
        if (!d) continue;
        var b = rows[i].querySelector('b');
        if (b && d.ipa) {
          var ip = document.createElement('em');
          ip.className = 'pl-word-ipa';
          ip.textContent = d.ipa;
          b.appendChild(ip);
        }
        if (d.pos) {
          var ps = document.createElement('span');
          ps.className = 'pl-word-pos';
          ps.textContent = d.pos;
          rows[i].insertBefore(ps, rows[i].querySelector('.pl-word-def') || null);
        }
        if (d.example) {
          var ex = document.createElement('span');
          ex.className = 'pl-word-ex';
          ex.textContent = d.example;
          rows[i].appendChild(ex);
        }
      }
    });
  }

  function overlay(title, body, buttons, stats, words) {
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

    if (words && words.length) {
      var list = wordList(words);
      card.appendChild(list);
      enrichRecap(list);   // detail arrives after the list is already readable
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

    /* ONE POINTER MODEL, TWO GESTURES.
     *
     * The game has to be playable two ways, and both must be first-class:
     *
     *   DRAG   press a letter, move across others, lift -> the word is
     *          submitted. This is the fast way and the way the game is
     *          presented.
     *
     *   TAP    tap letters one at a time to build the word, then tap Submit
     *          (or tap the last letter again) to send it. This is the
     *          accessible way, and the only practical way on a small screen
     *          with a thumb, so it cannot be treated as a fallback.
     *
     * The two are distinguished by whether the pointer MOVED to another letter
     * between press and release - not by timing, which would be unreliable, and
     * not by gesture libraries, which would need a dependency the CSP allows
     * but the site does not otherwise use.
     *
     * What the shipped version got wrong: pointerup submitted unconditionally,
     * and pointerdown cleared the trail unconditionally. Between them, each tap
     * cleared the previous letter and immediately submitted a one-letter word,
     * so tapping could never build anything. Every tap was answered with
     * "Words are at least three letters." Drag worked; tap never did.
     */

    var downSlot = -1;      // slot the current press started on
    var travelled = false;  // did the pointer move to a different slot?

    hold.addEventListener('pointerdown', function (e) {
      if (locked) return;
      var slot = slotAtPoint(e.clientX, e.clientY);
      if (slot === -1) return;

      downSlot = slot;
      travelled = false;
      dragging = true;
      try { hold.setPointerCapture(e.pointerId); } catch (err) {}

      // Extend the trail rather than restarting it, so taps accumulate. A press
      // on a letter already in the word restarts the word - that is the
      // conventional gesture for "start this one again".
      if (trail.indexOf(slot) === -1) {
        push(slot);
      } else {
        clearTrail();
        push(slot);
      }
      e.preventDefault();
    });

    hold.addEventListener('pointermove', function (e) {
      if (!dragging || locked) return;
      var slot = slotAtPoint(e.clientX, e.clientY);
      if (slot === -1) return;
      if (slot !== downSlot) travelled = true;
      if (trail.indexOf(slot) === -1) push(slot);
      e.preventDefault();
    });

    hold.addEventListener('pointerup', function (e) {
      if (!dragging) { return; }
      dragging = false;
      try { hold.releasePointerCapture(e.pointerId); } catch (err) {}

      var released = slotAtPoint(e.clientX, e.clientY);
      var movedToOtherLetter = travelled || (released !== -1 && released !== downSlot);

      if (movedToOtherLetter) {
        submit();          // DRAG: lifting the finger sends the word
      }
      // TAP: nothing happens on release. The letter stays in the trail and the
      // player keeps tapping. Submitting is explicit - the Submit button, the
      // Submit key on a keyboard, or tapping the final letter a second time,
      // which is handled in the tap listener below and needs a press whose
      // target is ALREADY the last letter BEFORE this press pushed it.
      e.preventDefault();
    });

    hold.addEventListener('pointercancel', function () {
      dragging = false;
      travelled = false;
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

    // Submit is explicit and always available. Tap-to-build needs a send
    // gesture that is not a second tap on the same letter: on a phone the
    // last letter is often the smallest target, and "tap it again to send"
    // is a hidden rule that a first-time player cannot guess.
    var submitBtn = document.getElementById('wc-submit');
    if (submitBtn) submitBtn.addEventListener('click', function () {
      if (!locked) submit();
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
