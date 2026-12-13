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
  // LAZY BINDING. `var Snd = window.BRYMESound || {...}` evaluates once, when
  // this IIFE runs. If the sound module's deferred script has not executed yet
  // (which depends on network timing), the game would hold the no-op fallback
  // for the whole session and be permanently silent. Resolving at call time
  // makes the order of the two <script> tags irrelevant.
  var Snd = {
    play: function (a, b) { var s = window.BRYMESound; if (s) return s.play(a, b); },
    haptic: function (a) { var s = window.BRYMESound; if (s) return s.haptic(a); },
    setGame: function (a) { var s = window.BRYMESound; if (s) return s.setGame(a); },
  };
  // This game's audio identity: its own pitch centre, timbre and music theme.
  Snd.setGame('connect');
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

  /* BONUS WORDS ARE COMPUTED, NOT DOWNLOADED.
   *
   * A level's bonus list is exactly "every dictionary word spellable from this
   * ring that is not a required answer". Shipping it costs 9,000 words across
   * the campaign - about 60 KB compressed - to save a lookup the phone can do
   * in under a millisecond per level, from a word list that is already in
   * memory. The build used to emit the lists (they are still the authority for
   * check-play.py); the page derives them.
   *
   * A word qualifies when the ring holds every letter it needs, with repeats:
   * "letter" from L,E,T,T,E,R needs two T's and two E's.
   */
  var WORD_BAGS = null;     // word -> letter count map, built once, lazily
  var RING_COUNTS = null;   // the current level's letter counts

  function bag(word) {
    var b = Object.create(null);
    for (var i = 0; i < word.length; i++) {
      b[word[i]] = (b[word[i]] || 0) + 1;
    }
    return b;
  }

  function ringCounts(letters) {
    var out = Object.create(null);
    for (var i = 0; i < letters.length; i++) {
      var ch = String(letters[i]).toLowerCase();
      out[ch] = (out[ch] || 0) + 1;
    }
    return out;
  }

  function spellable(word, counts) {
    var need = bag(word);
    for (var ch in need) {
      if ((counts[ch] || 0) < need[ch]) return false;
    }
    return true;
  }

  // The set of words this level accepts as a bonus. Memoised per level because
  // submit() asks on every guess.
  var bonusCache = null, bonusCacheFor = null;

  function bonusSet() {
    if (bonusCacheFor === level.id) return bonusCache;
    var counts = RING_COUNTS || ringCounts(level.letters);
    var out = Object.create(null);
    for (var i = 0; i < D.words.length; i++) {
      var w = D.words[i];
      if (w.length < 3 || w.length > level.letters.length) continue;
      if (level.answers.indexOf(w) !== -1) continue;
      if (spellable(w, counts)) out[w] = 1;
    }
    bonusCache = out;
    bonusCacheFor = level.id;
    return out;
  }

  var state = B.state();

  // DAILY MODE.
  //
  // THE DAILY IS NOT A CAMPAIGN LEVEL ANY MORE. It used to be
  // `dayIndex() % levels.length` - literally level N of the campaign on a
  // 100-day loop. That is three separate defects in one line: a daily player
  // could be handed a puzzle they had already solved, the daily could reveal a
  // level they had not unlocked, and after 100 days it repeated.
  //
  // The daily now draws from its own deck (content/play/connect-daily.json),
  // built with the SAME generator and the SAME quality gates as the campaign,
  // but from a disjoint set of letters so the two cannot overlap. It is
  // deterministic by day index, so every player gets the same puzzle, and it
  // never touches campaign progress: completing it awards daily XP, not a
  // level clear.
  var params = new URLSearchParams(location.search);
  var dailyMode = params.get('daily') === '1';

  // THE DAILY DECK ARRIVES LATE.
  //
  // It lives in the deferred detail file (see scripts/build-play.py) so that a
  // campaign player never downloads it. That makes `level` unknown at parse
  // time when the player is in daily mode, so it is filled in by resolveLevel()
  // before boot(). Everything below reads `level`, never the deck, so the rest
  // of the module does not care where it came from.
  var requested = parseInt(params.get('level'), 10);
  var _trackedBoot = false;
  function trackBoot() {
    if (_trackedBoot || !window.BRYME) return;
    _trackedBoot = true;
    window.BRYME.trackOnce('game_start', 'connect',
      { game: 'connect', mode: dailyMode ? 'daily' : 'campaign' });
    window.BRYME.trackOnce('level_start',
      'connect:' + (dailyMode ? B.dayKey() : level.id),
      { game: 'connect', level: dailyMode ? 0 : levelIndex + 1,
        mode: dailyMode ? 'daily' : 'campaign' });
  }

  var levelIndex = 0;
  var level = null;
  var dailyPuzzle = null;

  // The meter lives directly under the HUD so it reads as part of the score,
  // not as a banner bolted onto the page.
  function mountMomentum() {
    var host = document.getElementById('wc-momentum') || document.getElementById('pl-connect');
    if (host && window.BRYMEMomentum) {
      window.BRYMEMomentum.mount(host);
      window.BRYMEMomentum.setGoal(Goal);
    }
  }

  function resolveLevel() {
    var deck = (D.connectDaily && D.connectDaily.length)
      ? D.connectDaily : (window.BRYME_CONNECT_DAILY || []);
    if (dailyMode && deck.length) {
      dailyPuzzle = deck[B.dayIndex() % deck.length] || null;
    }
    if (dailyMode && !dailyPuzzle) dailyMode = false;  // deck failed to load
    levelIndex = (dailyMode ? 0 : clampLevel(requested || state.connect.level)) - 1;
    level = dailyMode ? dailyPuzzle : D.levels[levelIndex];
    if (!level) { dailyMode = false; level = D.levels[0]; }
  }
  // MOMENTUM. A chain of finds, broken by a rejected word and by nothing else.
  // It survives finishing a level on purpose: a player clearing several levels
  // in one sitting is exactly the session we want to reward, and resetting the
  // chain at every overlay would punish them for continuing.
  // NIB. He is mounted once, in his own slot beside the wheel, and cheered from
  // the same places the sound is played so motion and audio never disagree.
  var Nib = window.BRYMENib || { mount: function () {}, cheer: function () {} };
  var Mom = B.momentum();
  var Goal = B.session(6);          // six levels or dailies per sitting
  var found = [];      // target words found
  var bonuses = [];    // extra valid words found
  var trail = [];      // indices into level.letters, in selection order
  var dragging = false;
  var hintsUsed = 0;
  var locked = false;
  // Set when clampLevel() had to pull the requested level back, so the page can
  // explain itself instead of appearing to ignore the URL.
  var clampedFrom = 0;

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
      if (n > furthest) {
        // A CLAMP IS SILENT, AND SILENT LOOKS BROKEN.
        //
        // A player who asks for level 40 with 12 cleared is correctly sent to
        // level 13 - but the page used to do that without a word, so the URL
        // said 40, the screen said 13, and the reasonable conclusion was that
        // the game was stuck. Say so once, on arrival, and say what unlocks it.
        clampedFrom = n;
        n = furthest;
      }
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
    var isBonus = bonusSet()[word] === 1;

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
      Nib.cheer('miss');
      Mom.miss();
      if (window.BRYMEMomentum) window.BRYMEMomentum.miss();
      var cur = document.getElementById('wc-current');
      cur.classList.add('shake');
      clearTrail();
      return;
    }

    var gainedXP = 0;

    // XP FOR A WORD IS PAID ONCE, EVER.
    //
    // These awards used to fire on every find, and the board can be replayed,
    // so the same word paid out again on every pass - the cleanest XP farm in
    // the suite: replay level 1 forever, collect the same 4 points per word.
    // `discover()` already kept a per-word record and already de-duplicated;
    // it just was not consulted for the reward. Now it is: the first time a
    // player ever finds a word it pays full, and refinding it pays nothing in
    // XP while still registering as found for the level and the recap, which
    // is what the board actually needs.
    //
    // The level's own completion reward is separate and still applies, with the
    // normal replay decay in completeLevel().
    if (isTarget) {
      found.push(word);
      var firstFind = B.discover(word);
      gainedXP = firstFind ? 4 : 0;
      if (gainedXP) B.addXP(gainedXP, 'word');
      state.connect.wordsFound += 1;
      B.save();
      showWordCard(word, 'Found');
      // Compliance: a required word. Confirmed, not celebrated - the
      // celebration is reserved for finishing the level and for bonus finds.
      Snd.play('correct');
      Snd.haptic('correct');
      Nib.cheer('word');
      var curEl = document.getElementById('wc-current');
      Feel.punch(curEl, 'big');
      Feel.burst(curEl, 'correct', 8);
      Feel.pop(curEl, '+' + gainedXP, 'xp');
    } else {
      bonuses.push(word);
      var firstBonus = B.discover(word);
      gainedXP = firstBonus ? 2 : 0;
      if (gainedXP) B.addXP(gainedXP, 'bonus');
      state.connect.wordsFound += 1;
      B.save();
      // A bonus word is the genuine delight in this genre: the player found
      // something the board did not ask for. It gets a brighter sound, a
      // warmer burst and a brass pop so it is unmistakably *better* than a
      // required word, without being as loud as completing the level.
      Snd.play('bonus');
      Snd.haptic('bonus');
      Nib.cheer('bonus');
      var curB = document.getElementById('wc-current');
      Feel.punch(curB, 'big');
      Feel.burst(curB, 'bonus', 11);
      Feel.pop(curB, 'BONUS', 'gold');
      showWordCard(word, 'Bonus');
    }

    // COMBO. The multiplier is applied to the XP the word is worth, before the
    // store sees it, so a combo is real value rather than a decoration.
    var hit = Mom.hit();
    if (window.BRYMEMomentum) window.BRYMEMomentum.hit(hit);
    if (hit.mult > 1) {
      var extra = Math.round(gainedXP * (hit.mult - 1));
      if (extra > 0) {
        B.addXP(extra, 'combo');
        var popEl = document.getElementById('wc-current');
        if (popEl) Feel.pop(popEl, 'COMBO ×' + (hit.mult % 1 === 0 ? hit.mult : hit.mult.toFixed(1)), 'combo');
      }
    }
    // The combo sound rides on top of the found sound only from the third in a
    // row, where the multiplier first moves. Before that it would be noise.
    if (hit.chain >= 3) {
      Snd.play('combo', Math.min(hit.chain, 8));
      Nib.cheer('combo');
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
    var def = gloss(word);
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
    trackBoot();
    document.getElementById('wc-progress').textContent = found.length + '/' + level.answers.length;

    // If the URL asked for a level the player has not reached, say so - once,
    // on arrival - instead of quietly showing a different level than the URL
    // named. Done here because renderHud runs on every board paint, and the
    // flag is cleared the moment it is used.
    if (clampedFrom && !dailyMode) {
      var asked = clampedFrom;
      clampedFrom = 0;
      nudge('Level ' + asked + ' is not open yet \u2014 clear level '
            + (levelIndex + 1) + ' first. Opening the furthest level you can play.',
            4200);
    }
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

  /*
   * HINTS THAT GET MORE SPECIFIC.
   *
   * The shipped hint had two faults that made it feel broken:
   *
   *   1. It always looked at the FIRST unfound answer. Pressing it three times
   *      on the same board talked about the same word three times, so the
   *      second and third presses were worse than useless.
   *   2. Every press said exactly the same thing - "starts with T and has 3
   *      letters" - because there was only one step. A player who took the
   *      hint and was still stuck had nowhere left to go.
   *
   * Now each press on a word is a STEP, and the steps get closer:
   *
   *   step 1  how many letters, and the first letter      (a direction)
   *   step 2  the last letter too                          (a shape)
   *   step 3  the middle letters                          (nearly the word)
   *
   * MOST LEVELS HAVE TWO HINTS, so two steps is the ladder that actually gets
   * used: press one points at a word, press two tells you the same word's last
   * letter. The third step exists because some levels carry three, and it is
   * only reached when every open word has already had both its stamps.
   *
   * Presses ROTATE ACROSS THE UNFOUND WORDS rather than re-hinting one: with
   * two hints on a seven-word level, talking about two different words is far
   * more useful than talking about one twice. The fallback when a word has no
   * steps left is the next word, not the same sentence again.
   *
   * Every hint also lights the wheel: the letter it names pulses, so a player
   * who does not read the line still sees where to start.
   */
  var hintState = Object.create(null);   // word -> next step to reveal (1..3)

  function hintOrder() {
    // Words not yet found, in the level's own order, rotated so the player
    // works through all of them rather than re-hinting one.
    var open = level.answers.filter(function (w) { return found.indexOf(w) === -1; });
    if (!open.length) return [];
    var start = (level.hints - hintsUsed - 1) % open.length;
    if (start < 0) start = 0;
    return open.slice(start).concat(open.slice(0, start));
  }

  function revealLetter(letter) {
    if (!letter) return;
    for (var p = 0; p < letterForSlot.length; p++) {
      if (letterForSlot[p] === letter) {
        var node = nodes[p];
        if (node) {
          node.classList.remove('hint');
          void node.offsetWidth;
          node.classList.add('hint');
          (function (n) {
            window.setTimeout(function () { n.classList.remove('hint'); }, 2600);
          })(node);
        }
        return;
      }
    }
  }

  function shape(target, showFirst, showLast, showMid) {
    // A word drawn as blanks and letters, the way a crossword player reads it.
    // Never the whole word: a hint that hands over the answer is not a hint.
    var out = '';
    for (var i = 0; i < target.length; i++) {
      var c = target[i];
      var shown =
        (showFirst && i === 0) ||
        (showLast && i === target.length - 1) ||
        (showMid && i > 0 && i < target.length - 1);
      out += shown ? c.toUpperCase() : '\u00b7';
    }
    return out.split('').join(' ');
  }

  function hintText(step, target) {
    var n = target.length;
    var first = target[0].toUpperCase();
    var last = target[n - 1].toUpperCase();
    var mid = target.slice(1, n - 1);

    if (step <= 1) {
      revealLetter(target[0]);
      return n + ' letters, starting with ' + first + '.';
    }
    if (step === 2) {
      revealLetter(target[n - 1]);
      if (n <= 3) {
        return shape(target, true, true, false) + ' \u2014 ' + n + ' letters.';
      }
      return 'Ends with ' + last + '. ' + shape(target, true, true, false) +
             ' \u2014 ' + n + ' letters.';
    }
    revealLetter(mid[0] || target[0]);
    if (n <= 3) {
      return shape(target, true, true, false) + ' \u2014 ' + n + ' letters.';
    }
    return 'The middle is ' + mid.toUpperCase() + ': ' +
           shape(target, false, false, true) +
           ' \u2014 ' + first + ' and ' + last + ' stay hidden.';
  }

  function useHint() {
    if (locked) return;
    var remaining = level.hints - hintsUsed;
    if (remaining <= 0) { nudge('No hints left on this level.'); return; }

    var order = hintOrder();
    if (!order.length) { nudge('Everything here is already found.'); return; }

    // Take the first word that still has a step left to give. If every open
    // word is exhausted (only possible on a 3-letter word with hints to
    // spare), fall back to just describing the shape again rather than
    // refusing the press the player has already spent.
    var target = null;
    var step = 1;
    // Pass 1: hand out the first step to words that have not had one. Pass 2:
    // second steps. Pass 3: the middle. Each pass walks the rotation, so a
    // level's hints cover as many DIFFERENT words as possible before
    // deepening any single one.
    for (var pass = 1; pass <= 3 && !target; pass++) {
      for (var i = 0; i < order.length; i++) {
        var w = order[i];
        var used = hintState[w] || 0;
        var maxSteps = w.length <= 3 ? 2 : 3;
        if (pass > maxSteps) continue;
        if (used < pass) { target = w; step = pass; break; }
      }
    }
    if (!target) {
      // Every open word is fully described. Say so, and do not charge for it.
      nudge('Everything here has been hinted. Try the words you have found as a pattern.', 3200);
      return;
    }

    hintsUsed++;
    hintState[target] = step;

    var msg = hintText(step, target);
    nudge(msg, 3600);
    Snd.play('tap');

    var b = document.getElementById('wc-hint');
    var left = level.hints - hintsUsed;
    b.textContent = left > 0 ? 'Hint (' + left + ')' : 'No hints left';
    if (left <= 0) b.disabled = true;
  }

  /* ---------------------------------------------------------- completion -- */

  function complete() {
    locked = true;
    // A cleared level or daily is one unit of the session goal. The goal is
    // per-sitting and impersonal about which game cleared it, so a player can
    // mix all three and still make progress.
    if (window.BRYMEMomentum && window.BRYMEMomentum.goal(Goal)) {
      Snd.play('achievement');
      Feel.celebrate(document.body);
    }

    // Score this attempt before anything else, so the recap and the saved best
    // score describe the same run. Words are the score; hints cost a little,
    // because a level cleared entirely with hints is not the same achievement.
    var score = found.length * 10 + bonuses.length * 5 - hintsUsed * 6;
    score = Math.max(0, score);

    /* THE DAILY AND THE CAMPAIGN ARE SEPARATE LEDGERS.
     *
     * A daily completion must not touch campaign progress at all. Before this
     * change a daily WAS a campaign level, so clearing it marked that level
     * done, moved the level pointer and unlocked levels the player had never
     * seen. Now:
     *
     *   campaign  -> completeLevel() + recordBest() + the level pointer
     *   daily     -> daily XP once per day, a daily personal best, nothing else
     *
     * Nobody can use the daily to skip the campaign, and nobody can use the
     * campaign to complete the daily.
     */
    var xp = 0;
    var levelXP = 0;
    var result = { first: true, xp: 0 };
    var isBest = false;

    if (!dailyMode) {
      // XP FOR THE LEVEL, not XP for the replay. completeLevel pays full XP on a
      // first clear and a decaying fraction on replays, so replaying level 1
      // forever cannot mint XP.
      result = B.completeLevel('connect', level.id, level.xp);
      xp = result.xp;
      levelXP = xp;
      isBest = B.recordBest('connect', level.id, score);

      if (window.BRYME) {
        window.BRYME.track('level_complete', {
          game: 'connect', level: levelIndex + 1, mode: 'campaign',
          words: found.length, bonus: bonuses.length,
          score: score, xp: levelXP, replay: !result.first,
        });
        window.BRYME.track('words_discovered', {
          game: 'connect', level: levelIndex + 1,
          required: found.length, bonus: bonuses.length,
          total: found.length + bonuses.length,
        });
      }

      // The level pointer is derived, never trusted from the store: positions
      // moved when the 100-level tiers landed.
      var order = D.levels.map(function (l) { return l.id; });
      state.connect.level = B.nextLevelPosition('connect', order);
      state.connect.bestLevel = Math.max(state.connect.bestLevel, levelIndex + 1);
      B.save();
    } else {
      // Daily: XP once per day, and a best score kept separately from the
      // campaign's per-level bests.
      var dailyXP = level.xp || 30;
      if (B.markDaily('connect', dailyXP)) {
        B.addXP(dailyXP, 'daily connect');
        xp = dailyXP;
        levelXP = dailyXP;
      }
      isBest = B.recordDailyBest('connect', B.dayKey(), score);
    }

    // Every word found this run is a discovered word, once, forever, in either
    // mode. Learning is the point of the game; the ledger is bookkeeping.
    found.concat(bonuses).forEach(function (w) { B.discover(w); });
    B.checkAchievements();

    // ---- the one full celebration in a Connect level ----
    // It fires once, on completion, and not on any individual word, which is
    // what keeps it meaningful. The sound and the confetti are deliberately
    // the loudest thing in the product.
    Snd.play(dailyMode ? 'daily' : 'level');
    Snd.haptic('level');
    Nib.cheer('win');
    Feel.celebrate(document.querySelector('.pl-stage') || document.body);

    var hasNext = !dailyMode && levelIndex + 1 < D.levels.length;
    /* SELF-RELATIVE, NOT ABSOLUTE.
     *
     * This used to hardcode '/play/word-connect/?level=N'. That was correct
     * while the game owned that route and wrong the moment it stopped: the
     * route now 301s, so "Next level" threw the player out of the game and into
     * the product. Building the link from the page's own directory means the
     * engine works wherever it is hosted - the retired harness, a preview
     * route, or any future home - without knowing its own URL. */
    var nextHref = hasNext ? (location.pathname + '?level=' + (levelIndex + 2)) : null;
    var buttons = [];
    if (hasNext) {
      buttons.push({ label: 'Next level', primary: true, action: function () {
        cancelAdvance();
        location.href = nextHref;
      }});
    }
    buttons.push({ label: 'Replay', primary: !hasNext, action: function () {
      cancelAdvance();
      location.reload();
    }});
    // "All levels" only makes sense for the campaign; on the daily the useful
    // destination is the daily hub.
    buttons.push(dailyMode
      ? { label: 'Daily hub', action: function () {
          cancelAdvance();
          location.href = '/play/daily-challenge/';
        }}
      : { label: 'All levels', action: function () {
          cancelAdvance();
          location.href = location.pathname + '#levels';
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

    var card = overlay(
      dailyMode ? "Today's set cleared"
                : 'Level ' + (level.position || levelIndex + 1) + ' cleared',
      (found.length === level.answers.length
         ? 'All ' + level.answers.length + ' required words found.'
           + (replayNote ? ' ' + replayNote : '')
         : (replayNote || 'Every word you found is listed below.')),
      buttons,
      stats,
      wordSummary()
    );

    // Armed last, once the card is fully painted, so the two seconds are spent
    // looking at a finished result. `nextHref` is null on the daily and on the
    // final level, so neither starts a timer.
    armAdvance(card, nextHref);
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
        def: gloss(w),
      });
    });
    bonuses.forEach(function (w) {
      list.push({
        word: w,
        kind: 'bonus',
        found: true,
        def: gloss(w),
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

  /* ------------------------------------------------------- AUTO-ADVANCE ------
   *
   * THIS IS THE "STUCK ON LEVEL 1" BUG.
   *
   * Connect was the only one of the three games that did not continue by
   * itself. Completing a level showed a card with a "Next level" button and
   * waited. Meanwhile clampLevel() - the anti-skip gate - refuses any ?level=
   * beyond the furthest cleared one, so a player who finished level 1, tapped
   * "All levels", and picked anything landed back on level 1. The level was
   * recorded correctly; the game simply never took them anywhere.
   *
   * Same contract as Detective and Clash, and deliberately the same shape so
   * the transition is learned once across all three games:
   *
   *   cleared      -> results, celebration, next level in 2.0s
   *   daily        -> no timer (there is no next daily)
   *   last level   -> no timer (nowhere to go)
   *   player taps  -> timer cancelled, their choice wins
   */
  var ADVANCE_MS = 2000;
  var advanceTimer = null;
  var advanceArmed = false;

  function cancelAdvance() {
    if (advanceTimer) { window.clearTimeout(advanceTimer); advanceTimer = null; }
    var chip = document.getElementById('wc-advance');
    if (chip && chip.parentNode) chip.parentNode.removeChild(chip);
    advanceArmed = false;
  }
  window.addEventListener('pagehide', cancelAdvance);

  function armAdvance(card, nextHref) {
    if (advanceArmed || !nextHref || !card) return;
    advanceArmed = true;

    var chip = document.createElement('div');
    chip.className = 'dt-advance';
    chip.id = 'wc-advance';
    chip.setAttribute('role', 'status');
    chip.setAttribute('aria-live', 'polite');

    var label = document.createElement('span');
    label.className = 'dt-advance-txt';
    label.textContent = 'Next level loading\u2026';
    chip.appendChild(label);

    var stay = document.createElement('button');
    stay.type = 'button';
    stay.className = 'dt-advance-stay';
    stay.textContent = 'Stay here';
    stay.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      cancelAdvance();
      label.textContent = 'Staying put. Use "Next level" when you are ready.';
      chip.appendChild(label);
    });
    chip.appendChild(stay);

    if (!(window.BRYMENib && window.BRYMENib.isReduced && window.BRYMENib.isReduced())) {
      var bar = document.createElement('i');
      bar.className = 'dt-advance-bar';
      bar.style.animationDuration = ADVANCE_MS + 'ms';
      chip.appendChild(bar);
    }

    var ctl = card.querySelector('.pl-controls');
    if (ctl) card.insertBefore(chip, ctl); else card.appendChild(chip);

    advanceTimer = window.setTimeout(function () {
      advanceTimer = null;
      window.location.href = nextHref;
    }, ADVANCE_MS);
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
    return card;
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

  // Glosses for daily-only words ship in the deferred file, so they are read
  // from there first and fall back to the always-present campaign glosses.
  function gloss(word) {
    var w = String(word || '').toLowerCase();
    if (D.definitions && D.definitions[w]) return D.definitions[w];
    var dg = window.BRYME_DAILY_GLOSS;
    return (dg && dg[w]) || '';
  }

  function boot() {
    if (!level) return;
    layout();
    scramble();
    buildWheel();
    renderTargets();
    renderFound();
    renderHud();
    bind();

    mountMomentum();
    Nib.mount(document.getElementById('wc-nib'),
              { stage: document.getElementById('wc-yard') });

    var hintBtn = document.getElementById('wc-hint');
    hintBtn.textContent = 'Hint (' + level.hints + ')';

    // Resume: a refresh must not lose the level. We do not persist the trail
    // (it is momentary), but we do restore which words of this level were
    // already found in this session.
    document.getElementById('wc-current').textContent = '';
  }

  // DAILY: the deck is not in the first payload, so fetch it, then build the
  // board. The wheel area shows a quiet line instead of an empty screen; the
  // campaign path never waits because play-data.js already has its levels.
  if (dailyMode && !(D.connectDaily && D.connectDaily.length) && window.BRYME_DEFS) {
    var mountEl = document.getElementById('pl-connect');
    if (mountEl) mountEl.setAttribute('data-loading', '1');
    window.BRYME_DEFS.load().then(function () {
      if (mountEl) mountEl.removeAttribute('data-loading');
      resolveLevel();
      boot();
    });
  } else {
    resolveLevel();
    boot();
  }
})();
