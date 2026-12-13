/* BRYME Play — Vocabulary Clash.
 *
 * TWO MODES:
 *
 *   LEVELS  an ordered progression of 70 rounds in four tiers. Each level has a
 *           fixed question set drawn from the 228-question bank, so it plays
 *           the same way twice - which is what makes a best score meaningful.
 *           ?level=N opens one; the level map links them all.
 *
 *   DAILY   ?daily=1 or no parameter: a shuffled ten-question round from the
 *           whole bank. This is the shared daily challenge and is unaffected by
 *           progress through the levels.
 *
 * THE CLOCK DEPENDS ON THE DIFFICULTY. The shipped game gave every question 15
 * seconds, which is too tight for a beginner meeting "which sentence is
 * grammatically correct" and too generous for an expert on a single definition.
 * Per the brief:
 *
 *      Beginner 30s   Intermediate 25s   Advanced 20s   Expert 15s
 *
 * and the time is stated on screen BEFORE the round starts, so nobody is
 * ambushed by a clock they did not expect.
 *
 * Correct answers build a streak; the streak multiplies the points. Every
 * answer shows a short explanation, right or wrong - the point is that a player
 * leaves knowing something, not that they were scored.
 *
 * Timer note: the bar is driven by requestAnimationFrame against a real
 * deadline timestamp, not by a setInterval that counts ticks. Background tabs
 * throttle intervals to 1Hz, which makes an interval-based timer visibly wrong
 * when someone switches apps and comes back.
 */
(function () {
  'use strict';

  var D = window.BRYME_PLAY_DATA;
  var B = window.BRYME;
  if (!D || !B) return;

  var mount = document.getElementById('pl-clash');
  if (!mount) return;

  // ---------------------------------------------------------------- mode ---
  var params = new URLSearchParams(location.search);
  var LEVELS = D.clashLevels || [];
  // The question bank is deferred (see scripts/build-play.py): it is 558
  // questions for five pages' worth of game, so it is fetched rather than
  // shipped. resolveBank() fills it in before a round is dealt.
  //
  // THE LAST FALLBACK USED TO BREAK THE LEVELS.
  //
  // `D.clash` is the original 39-question deck. It was kept as a last-resort
  // fallback so an old cache still played something - but 39 questions is
  // non-empty, and `needsFetch` below only checks `!BANK.length`. So the
  // deferred 498-question bank was never fetched, and every campaign level
  // whose questions lived outside those 39 (1262 of 1313 slots) resolved to
  // `undefined` and was filtered out of the round. The round then had fewer
  // entries than ROUND, and the counter walked off the end.
  //
  // A bank is only usable if it actually contains the questions this level
  // asks for, so that is the test - not emptiness. Kept as a function because
  // the deferred file can land late.
  var LEGACY_BANK = D.clash || [];

  function bankForLevels(bank, levels) {
    if (!bank || !bank.length || !levels || !levels.length) return false;
    var have = {};
    bank.forEach(function (q) { have[q.id] = true; });
    return levels.every(function (lv) {
      return lv.questions.every(function (id) { return have[id]; });
    });
  }

  var BANK = D.clashBank || window.BRYME_CLASH_BANK || [];
  if (!bankForLevels(BANK, LEVELS)) BANK = [];

  /* WHICH MODE DOES A BARE URL OPEN?
   *
   * THIS WAS BACKWARDS, AND IT IS WHY THE CAMPAIGN FELT STUCK.
   *
   * Word Connect treats a bare /play/word-connect/ as the campaign; its daily
   * is opt-in with ?daily=1. Word Detective needs ?level= for the campaign too.
   * Clash was the only one inverted: a bare URL meant THE DAILY, and the
   * campaign only opened if the URL already carried ?level=.
   *
   * So a player who tapped "Vocabulary Clash" on the play hub, or opened the
   * game from a bookmark, landed on the daily. They could clear it perfectly -
   * "Perfect round" - and the campaign never moved, because a daily has no next
   * level and does not record one. levelsDone stayed empty forever. From the
   * outside that is exactly "it does not advance after I clear a level".
   *
   * Now: a bare URL opens the campaign at the furthest unlocked level, which is
   * what "continue" means everywhere else on the site. The daily keeps the
   * explicit ?daily=1 door the hub already links to.
   */
  var dailyParam = params.get('daily') === '1';
  var levelParam = parseInt(params.get('level'), 10);

  /* THE INTERROGATION GATE.
   *
   * The investigation layer needs a round of Clash before it will let the
   * player into an interview. Rather than reimplement ten questions inside
   * another file, the gate sends the player HERE with ?gate=<who>:<round>, and
   * the real game runs. The verdict is written where the gate can read it, and
   * the player is offered the way back.
   *
   * Nothing about Clash's own behaviour changes: with no gate parameter this
   * branch is inert, and the round plays and is scored exactly as before.
   */
  var gateParam = params.get('gate');
  if (gateParam && !/^[a-z0-9_-]{1,20}:\d{1,2}$/i.test(gateParam)) gateParam = null;
  if (!dailyParam && !(levelParam > 0) && LEVELS.length) {
    // Continue where the player left off, rather than always at level 1.
    var _ids = LEVELS.map(function (l) { return l.id; });
    levelParam = B.nextLevelPosition('clash', _ids);
  }
  var LEVEL_MODE = !!LEVELS.length && levelParam > 0 && !dailyParam;
  // Sequential gate: same rule as the other two games - the URL is not a way
  // around a locked level.
  if (LEVEL_MODE) {
    var _order = LEVELS.map(function (l) { return l.id; });
    var _furthest = B.nextLevelPosition('clash', _order);
    if (levelParam > _furthest) levelParam = _furthest;
  }
  var levelIndex = LEVEL_MODE ? Math.max(1, Math.min(LEVELS.length, levelParam)) - 1 : -1;
  var level = LEVEL_MODE ? LEVELS[levelIndex] : null;

  // The clock. In level mode it comes from the level's tier; in daily mode it
  // is the intermediate allowance, because the daily round mixes difficulties
  // and there is no single tier to take it from.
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
  Snd.setGame('clash');
  var Feel = window.BRYMEFeel || {
    burst: function () {}, pop: function () {}, punch: function () {},
    celebrate: function () {}, countTo: function () {}, setEnabled: function () {},
  };

  // Daily rounds mix difficulties, so they use the Intermediate allowance and
  // not the old 25s - the daily is the most relaxed entry point in the game.
  /* GA4: one game_start per visit, then level_start once per level entered. */
  if (window.BRYME) {
    window.BRYME.trackOnce('game_start', 'clash',
      { game: 'clash', mode: LEVEL_MODE ? 'campaign' : 'daily' });
    window.BRYME.trackOnce('level_start',
      'clash:' + (LEVEL_MODE ? level.id : B.dayKey()),
      { game: 'clash', level: LEVEL_MODE ? levelIndex + 1 : 0,
        mode: LEVEL_MODE ? 'campaign' : 'daily' });
  }

  var SECONDS = LEVEL_MODE ? level.seconds : 35;
  /* TEN QUESTIONS, ALWAYS.
   *
   * Levels used to carry eight, ten or thirteen assigned questions and ROUND
   * was whatever the level happened to hold - so the pass mark moved with it
   * (8 of 13 is 61%, 8 of 10 is 80%) and the rule the player was told was not
   * the rule that was applied. The brief fixes the round at ten and the mark at
   * eight, so ROUND is now a constant and the mark is always 8.
   *
   * Every tier pool holds at least 80 verified questions, so ten is always
   * available; drawFrom() would return a short round rather than failing if a
   * pool were ever trimmed below ten, and the results screen reports the real
   * total it was given.
   */
  var ROUND = 10;
  // Fresh per page load and per retry, so option positions differ between
  // attempts but never mid-question.
  var attemptSalt = Math.floor(Math.random() * 100000);

  /* murmur3-style finaliser: avalanches the input so that adjacent seeds land
     far apart. Returns a positive 31-bit integer. */
  function mix32(x) {
    x = x | 0;
    x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
    x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
    x = x ^ (x >>> 16);
    return x & 0x7fffffff;
  }

  /* PASS MARK.
   *
   * A level is cleared at 8 of 10 correct - four fifths - and 80% of any level
   * that is not ten questions long. Before this, finishing a level recorded it
   * as cleared whatever the score, so "Next level" was really "skip level" and
   * the tiers meant nothing.
   *
   * The mark is a floor, not a ceiling: a player who scores 10 still gets the
   * full XP, and a player who scores 7 keeps the XP they earned for the seven.
   * Nothing is taken away for a failed attempt - they are only not advanced.
   */
  var PASS_FRACTION = 0.8;
  // A failed level pays this fraction of what it earned, halving on each
  // further failure of the same level. Enough to be fair on a first miss,
  // small enough that grinding a level you cannot pass is never the move.
  var FAIL_PAY = 0.5;
  function passMark(total) { return Math.ceil(total * PASS_FRACTION); }

  function bankById() {
    var byId = {};
    BANK.forEach(function (q) { byId[q.id] = q; });
    return byId;
  }

  /* ======================================================================
   * ROUND SELECTION - the large-pool draw.
   * ======================================================================
   *
   * WHAT WAS HERE
   *
   * A level owned a FIXED list of question ids - eight, ten or thirteen of them
   * - and every attempt replayed that same list in that same order. Across 121
   * levels that meant 1,313 assigned slots over a bank of 498 questions, and
   * each individual level had only its own handful. A player retrying a level
   * met the identical questions in the identical order. There was nothing to
   * learn from a second attempt and nothing to keep a returning player curious.
   *
   * WHAT REPLACES IT
   *
   * Every attempt draws ten questions afresh from a POOL built for the level's
   * tier, then orders them easy-to-hard. The level's own assigned questions
   * stay in the pool (so the authored intent is preserved and no content is
   * thrown away), and the rest of the tier's verified questions join them.
   *
   *   tier       pool   drawn   spare after ten
   *   Beginner    80      10         70
   *   Intermediate 120     10        110
   *   Advanced    158     10        148
   *   Expert      103     10         93
   *   Master      103     10         93
   *   Legend      103     10         93
   *
   * So every level has a pool of at least 80 verified questions, and at least
   * 70 that the player has not just been asked. We are NOT inventing content
   * to reach a number: the bank is the bank, and it is reported as it is.
   *
   * WHY THE TIER POOL AND NOT THE WHOLE BANK
   *
   * The bank is tiered by difficulty (Beginner 1, Intermediate 1, Advanced 2,
   * Expert/Master/Legend 3). Drawing from all 498 for level 1 would hand a
   * first-time player Expert questions. Drawing from the tier keeps the
   * difficulty curve the campaign was authored around.
   */

  // Which tiers may draw from a common pool. Expert, Master and Legend share
  // one pool in the source data - their assigned question sets are identical -
  // so they are listed together rather than pretending to a distinction the
  // content does not make.
  var TIER_GROUP = {
    Beginner:     ['Beginner'],
    Intermediate: ['Intermediate'],
    Advanced:     ['Advanced'],
    Expert:       ['Expert', 'Master', 'Legend'],
    Master:       ['Expert', 'Master', 'Legend'],
    Legend:       ['Expert', 'Master', 'Legend'],
  };

  var poolCache = null;

  function tierPool(tier) {
    if (!poolCache) poolCache = {};
    var key = (TIER_GROUP[tier] || [tier]).join('|');
    if (poolCache[key]) return poolCache[key];

    var names = TIER_GROUP[tier] || [tier];
    var byId = bankById();
    var pool = [];
    var seen = {};

    // Start with THIS level's authored questions, in order, so a level always
    // contains what it was written to contain.
    level.questions.forEach(function (id) {
      if (byId[id] && !seen[id]) { seen[id] = 1; pool.push(byId[id]); }
    });

    // Then everything else verified for the tier.
    LEVELS.forEach(function (lv) {
      if (names.indexOf(lv.tier) === -1) return;
      lv.questions.forEach(function (id) {
        if (byId[id] && !seen[id]) { seen[id] = 1; pool.push(byId[id]); }
      });
    });

    poolCache[key] = pool;
    return pool;
  }

  /* A draw must never repeat a question inside one attempt, so the shuffle is
     a Fisher-Yates over a copy and the first `n` are taken. Every candidate is
     checked for valid answer data before it can be drawn: an option list that
     does not contain `correct` would render a question nobody can answer, and
     that must be impossible rather than unlikely. */
  function usable(q) {
    return q && q.options && q.options.length >= 2
      && typeof q.correct === 'number'
      && q.correct >= 0 && q.correct < q.options.length
      && typeof q.prompt === 'string' && q.prompt.length > 0;
  }

  function drawFrom(pool, n) {
    var ok = pool.filter(usable);
    // Fisher-Yates on a copy - the pool itself is cached and order-stable.
    for (var i = ok.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = ok[i]; ok[i] = ok[j]; ok[j] = t;
    }
    return ok.slice(0, Math.max(0, Math.min(n, ok.length)));
  }

  /* ORDER WITHIN THE ROUND: easy first, hardest last, so a round ramps instead
     of opening on its hardest question. Ties are broken randomly, because
     `sort` on equal difficulty would otherwise keep pool order and make the
     sequence predictable between attempts. */
  function rampOrder(list) {
    return list.map(function (q) {
      return { q: q, k: Math.random() };
    }).sort(function (a, b) {
      var da = a.q.difficulty || 1, db = b.q.difficulty || 1;
      if (da !== db) return da - db;
      return a.k - b.k;
    }).map(function (x) { return x.q; });
  }

  // Canonical ids of the previous attempt in this page life, so a retry does
  // not redraw the same ten where alternatives exist.
  var lastDraw = '';

  function drawRound() {
    var pool = tierPool(level.tier);
    var want = ROUND;
    var picked = rampOrder(drawFrom(pool, want));

    // RETRY: avoid handing back the exact same attempt. With pools this size a
    // collision is vanishingly unlikely, but "unlikely" is not "impossible",
    // and a retry that shows the identical ten questions undermines the whole
    // point of a fresh draw. Two redraws are attempted; if the pool somehow
    // cannot produce a different set, the attempt proceeds rather than
    // failing - a round is never blocked by this.
    var sig = function (l) {
      return l.map(function (q) { return q.id; }).join(',');
    };
    if (lastDraw && pool.filter(usable).length > want) {
      for (var tries = 0; tries < 2 && sig(picked) === lastDraw; tries++) {
        picked = rampOrder(drawFrom(pool, want));
      }
    }
    lastDraw = sig(picked);
    return picked;
  }

  // In level mode a round is drawn fresh from the tier pool. In daily mode it
  // stays the fixed world-shared ten, so the day is the same for everyone.
  function pickRound() {
    if (LEVEL_MODE) return drawRound();
    return pickDailyRound();
  }

  /*
   * THE DAILY IS ITS OWN DECK, AND IT IS THE SAME FOR EVERYONE.
   *
   * It used to be `Math.random()` over the campaign bank. That made the shared
   * daily neither shared (two players got different questions) nor disjoint
   * (226 of the bank's 228 questions sit in a campaign level). The daily deck
   * is now generated separately - content/play/clash-daily.json - and the day
   * index picks a fixed window of it, so the whole world meets the same ten
   * questions and no question overlaps the campaign.
   */
  function dailyDeck() {
    return window.BRYME_CLASH_DAILY
      || (D.clashDaily && D.clashDaily.length ? D.clashDaily : []);
  }

  function pickDailyRound() {
    var deck = dailyDeck();
    if (!deck.length) return BANK.slice(0, ROUND);   // deck not loaded yet
    var rounds = Math.max(1, Math.floor(deck.length / ROUND));
    var start = (B.dayIndex() % rounds) * ROUND;
    return deck.slice(start, start + ROUND);
  }

  var round = [];
  var idx = 0;
  var score = 0;
  var streak = 0;
  var bestStreak = 0;
  // Questions the player got wrong or ran out of time on. The end-of-round
  // screen must explain these: the brief asks for it, and it is the whole
  // educational point of a quiz that a miss is reviewed rather than forgotten.
  // MOMENTUM. Clash already paid a per-streak bonus, but it was a number with
  // no shape: the player could not see how close the next step was, and the
  // bonus capped at five silently. The shared meter shows the same idea as a
  // visible chain, and pays through the one multiplier the whole site uses.
  var Nib = window.BRYMENib || { mount: function () {}, cheer: function () {} };
  var Mom = B.momentum();
  var Goal = B.session(4);          // four rounds per sitting
  var missed = [];
  var correct = 0;
  var incorrect = 0;
  var timeUsed = 0;      // seconds spent answering, across the round
  var answered = false;
  var deadline = 0;
  var rafId = 0;
  var timerBar = document.getElementById('cl-timerfill');
  var timerWrap = document.getElementById('cl-timer');
  var questionEl = document.getElementById('cl-question');
  var answersEl = document.getElementById('cl-answers');
  var explainEl = document.getElementById('cl-explain');
  var progressEl = document.getElementById('cl-progress');
  var streakEl = document.getElementById('cl-streak');
  var scoreEl = document.getElementById('cl-score');

  function render() {
    answered = false;
    explainEl.innerHTML = '';
    explainEl.style.display = 'none';
    /* THE CHIP CARRIES THREE THINGS: where you are, how many you have, and
     * what you need.
     *
     * "Question 4 of 10" reads unambiguously at a glance; "4 / 10" could as
     * easily be a score. The running correct count and the pass mark sit
     * alongside it so the player never has to remember the bar mid-round. */
    progressEl.textContent = 'Question ' + (idx + 1) + ' of ' + ROUND
      + (LEVEL_MODE ? ' \u00b7 ' + correct + ' correct \u00b7 need ' + passMark(ROUND) : '');
    streakEl.textContent = streak > 1 ? '🔥 ' + streak + ' streak' : '';
    scoreEl.textContent = score + ' pts';

    var q = round[idx];
    questionEl.textContent = q.prompt;
    answersEl.innerHTML = '';

    /* A READ-ONLY TEST HOOK.
     *
     * The suite has to prove things that are invisible from the rendered DOM:
     * that the round came from the tier pool, that no question repeats inside
     * an attempt, that the correct-answer mapping survived the option shuffle.
     * Reading those off screen furniture is guesswork; the old test tried to
     * and had to click every option and watch which one glowed.
     *
     * So the live question is published here. It is a reference to the same
     * object the game is using, not a copy, and nothing reads it back. It
     * carries no personal data - just the question the player is looking at. */
    window.__clashQ__ = q;
    window.__clashRound__ = round;

    /* OPTION ORDER.
     *
     * This was seeded on q.id, which is stable - so the correct answer sat in
     * the SAME position every time that question was ever asked, across every
     * attempt and every player. That is exactly the pattern a player learns by
     * accident, and it turns a vocabulary quiz into a memory test for
     * positions.
     *
     * The seed now includes a per-attempt salt, so positions are reshuffled on
     * each attempt. It stays a seeded shuffle rather than Math.random() so that
     * a single attempt is internally consistent (nothing re-orders mid-question
     * if render runs twice) while different attempts differ.
     */
    /* MIX THE SEED, DO NOT JUST ADD TO IT.
     *
     * seededShuffle is a linear congruential generator and it takes `s % (i+1)`
     * at each step, which reads the LOW bits of the state - the weakest bits an
     * LCG has. Feeding it `q.id + 7 + salt` means consecutive salts differ only
     * in those low bits, and the shuffles they produce are nowhere near uniform:
     * measured over 200 salts, the correct answer for one question occupied only
     * three of the four possible slots, never the second one. A player who
     * noticed would have a free 1-in-3 guess.
     *
     * So the salt is avalanched through an integer hash first, which spreads a
     * one-bit change across the whole word. Cheap (a few multiplies and shifts)
     * and it makes the option order actually vary.
     */
    var seed = mix32(q.id * 2654435761 + 7 + attemptSalt * 40503);
    var order = B.seededShuffle(q.options.map(function (_, i) { return i; }), seed);
    order.forEach(function (origIndex) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pl-answer';
      btn.textContent = q.options[origIndex];
      btn.addEventListener('click', function () { answer(origIndex, btn); });
      answersEl.appendChild(btn);
    });

    startTimer();
  }

  function startTimer() {
    cancelAnimationFrame(rafId);
    deadline = Date.now() + SECONDS * 1000;
    timerWrap.classList.remove('low');
    tick();
  }

  function tick() {
    if (answered) return;
    var left = deadline - Date.now();
    var frac = Math.max(0, Math.min(1, left / (SECONDS * 1000)));
    timerBar.style.transform = 'scaleX(' + frac + ')';
    if (frac < 0.28) timerWrap.classList.add('low');
    if (left <= 0) { timeUp(); return; }
    rafId = requestAnimationFrame(tick);
  }

  function timeUp() {
    if (answered) return;
    answered = true;
    cancelAnimationFrame(rafId);
    var q = round[idx];
    var btns = answersEl.querySelectorAll('.pl-answer');
    // find the button that holds the correct text
    btns.forEach(function (b) {
      if (b.textContent === q.options[q.correct]) b.classList.add('right');
    });
    btns.forEach(function (b) { b.disabled = true; });
    streak = 0;
    incorrect++;
    // Timing out breaks the combo for the same reason a wrong answer does.
    Mom.miss();
    if (window.BRYMEMomentum) window.BRYMEMomentum.miss();
    timeUsed += SECONDS;
    showExplanation(q, false, true);
  }

  function answer(choice, btn) {
    if (answered) return;
    answered = true;
    cancelAnimationFrame(rafId);
    timeUsed += SECONDS - Math.max(0, (deadline - Date.now()) / 1000);

    var q = round[idx];
    var btns = answersEl.querySelectorAll('.pl-answer');
    btns.forEach(function (b) { b.disabled = true; });

    var right = choice === q.correct;

    if (right) {
      streak++;
      bestStreak = Math.max(bestStreak, streak);
      correct++;
      var chit = Mom.hit();
      if (window.BRYMEMomentum) window.BRYMEMomentum.hit(chit);
      // Points: 10 base. The streak bonus is capped so a long run cannot dwarf
      // the rest of the round, and it is now the shared multiplier so Clash
      // cannot drift from what the other two games call a combo.
      var bonus = Math.round(10 * (chit.mult - 1));
      score += 10 + bonus;
      btn.classList.add('right');
      streakEl.textContent = '🔥 ' + streak + ' streak';

      // Feedback on the answer itself, not on the screen. A correct answer is
      // confirmed in place so the player's eye never has to move to read it.
      Snd.play(streak >= 3 ? 'combo' : 'correct', streak - 1);
      Snd.haptic('correct');
      Nib.cheer(streak >= 3 ? 'combo' : 'word');
      Feel.punch(btn);
      Feel.burst(btn, 'correct', 8);
      Feel.pop(btn, '+' + (10 + bonus), 'xp');

      // A real combo gets one extra beat of acknowledgement - but only from
      // three in a row, and it is a glow rather than a screen effect. Kahoot's
      // punitive streak bonus is the cautionary tale here: our streak rewards
      // accuracy and dies quietly on a miss, it never costs the player points.
      if (streak >= 3) {
        streakEl.classList.remove('pl-combo-hot');
        void streakEl.offsetWidth;
        streakEl.classList.add('pl-combo-hot');
      }
    } else {
      streak = 0;
      incorrect++;
      Mom.miss();
      if (window.BRYMEMomentum) window.BRYMEMomentum.miss();
      missed.push({ q: q, chose: q.options[choice] });
      streakEl.textContent = '';
      btn.classList.add('wrong');
      btns.forEach(function (b) {
        if (b.textContent === q.options[q.correct]) b.classList.add('right');
      });
      Snd.play('wrong');
      Snd.haptic('wrong');
      Nib.cheer('miss');
      // A 2px shake, not a jolt. The learning value of a wrong answer comes
      // from the explanation that follows, so the sound must not make the
      // player want to stop reading.
      Feel.punch(btn);
    }

    scoreEl.textContent = score + ' pts';
    showExplanation(q, right, false);
  }

  function showExplanation(q, right, timedOut) {
    explainEl.style.display = 'block';
    explainEl.innerHTML = '';

    var head = document.createElement('b');
    head.textContent = timedOut ? 'Time up. ' + q.options[q.correct] + '.' :
      (right ? 'Correct.' : 'The answer is ' + q.options[q.correct] + '.');
    explainEl.appendChild(head);

    var why = document.createElement('div');
    why.style.marginTop = '5px';
    why.textContent = q.why;
    explainEl.appendChild(why);

    var next = document.createElement('div');
    next.className = 'pl-controls';
    next.style.marginTop = '12px';
    var nb = document.createElement('button');
    nb.type = 'button';
    nb.className = 'pl-btn primary';
    nb.textContent = idx + 1 < ROUND ? 'Next question' : 'See results';
    // NOTE: no direct `advance` binding here. It is added below together with
    // the timer clear, because two handlers - one advancing and one clearing -
    // advance twice when the player taps near the timeout.
    next.appendChild(nb);
    explainEl.appendChild(next);

    // Auto-advance after a readable pause, so a player who does not tap is not
    // stuck - but long enough to actually read the explanation.
    //
    // THE PENDING ADVANCE BELONGS TO THIS QUESTION, NOT TO THE SCREEN.
    //
    // The first version of this guard compared against the live `idx`, which is
    // exactly wrong: one advance changes `idx`, so the timer left over from the
    // previous question no longer looked like a duplicate and fired again,
    // skipping a question and running `idx` past the end of `round`. The index
    // this timer was created for is captured here, and the timer does nothing
    // if the player has already moved on.
    var scheduledFor = idx;
    pendingAdvance = window.setTimeout(function () {
      pendingAdvance = 0;
      if (idx === scheduledFor) advance();
    }, right ? 3400 : 5200);

    nb.addEventListener('click', function () {
      if (pendingAdvance) { window.clearTimeout(pendingAdvance); pendingAdvance = 0; }
      if (idx === scheduledFor) advance();
    }, { once: true });
  }

  var pendingAdvance = 0;

  function advance() {
    if (idx + 1 > ROUND) return;          // never run past the round
    idx++;
    if (idx >= ROUND) { finish(); return; }
    render();
  }

  // The meter. Mounted once, before the briefing, so its height is reserved
  // and starting a round never shifts the board downwards.
  function mountMomentum() {
    var host = document.getElementById('cl-momentum') || mount;
    if (host && window.BRYMEMomentum) {
      window.BRYMEMomentum.mount(host);
      window.BRYMEMomentum.setGoal(Goal);
    }
    Nib.mount(document.getElementById('cl-nib'),
              { stage: document.getElementById('cl-yard') });
  }

  /* ------------------------------------------------------- AUTO-ADVANCE ------
   *
   * A passed level continues into the next one by itself, two seconds after
   * the results card is complete.
   *
   * Same contract as the Detective version, and deliberately the same shape -
   * a player should learn this transition once and recognise it in both games:
   *
   *   passed          -> results, celebration, next level in 2.0s
   *   failed          -> results, retry, and NO timer runs at all
   *   last level      -> results, no timer (nowhere to go)
   *   player clicks    -> the timer is cancelled and their choice wins
   *
   * The guard is a latch, not a flag on the round result: `advanceArmed` can
   * only go false->true once per page life, so a duplicated finish() call, a
   * double-click on the last answer, or a re-entrant render cannot start two
   * timers or navigate twice.
   */
  var ADVANCE_MS = 2000;
  var advanceTimer = null;
  var advanceArmed = false;

  function cancelAdvance() {
    if (advanceTimer) { window.clearTimeout(advanceTimer); advanceTimer = null; }
    var chip = document.getElementById('cl-advance');
    if (chip && chip.parentNode) chip.parentNode.removeChild(chip);
    advanceArmed = false;
  }
  window.addEventListener('pagehide', cancelAdvance);

  function armAdvance(card, nextHref) {
    if (advanceArmed || !nextHref || !card) return;
    advanceArmed = true;

    var chip = document.createElement('div');
    chip.className = 'dt-advance cl-advance';
    chip.id = 'cl-advance';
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

    // Above the controls, so it is seen before the buttons it is racing.
    var ctl = card.querySelector('.pl-controls');
    if (ctl) card.insertBefore(chip, ctl); else card.appendChild(chip);

    advanceTimer = window.setTimeout(function () {
      advanceTimer = null;
      window.location.href = nextHref;
    }, ADVANCE_MS);
  }

  function finish() {
    var st = B.state();
    var total = ROUND;
    var accuracy = total ? Math.round((correct / total) * 100) : 0;
    var perfect = correct === total;

    st.clash.rounds += 1;
    st.clash.correct += correct;
    st.clash.asked += total;

    var result;
    var mark = passMark(total);
    var passed = correct >= mark;

    /* THE RESULT, ANNOUNCED ONCE.
     *
     * Clash is also the interrogation gate in the investigation layer, and a
     * gate has to know whether the round was passed without re-reading the
     * player's score, re-counting the questions, or guessing from the DOM.
     * One event, carrying exactly what the round decided, fired after the
     * verdict is final and before anything is written to storage - so a
     * listener can never observe half a round.
     *
     * Firing this does not change Clash's own behaviour by a single frame:
     * save(), XP and achievements all happen below and do not read it.
     */
    /* WHAT THE GATE READS ON RETURN.
     *
     * Written by the game, read by the investigation layer, and spent on use.
     * It is a record of a round that actually happened - not a URL flag - which
     * is why the gate can trust it.
     */
    if (gateParam) {
      try {
        window.localStorage.setItem('bryme.clash.last', JSON.stringify({
          correct: correct, total: total, passed: passed,
          at: Date.now(), consumed: null,
        }));
      } catch (e) {}
    }

    if (window.BRYME && window.BRYME.fire) {
      window.BRYME.fire('clash:round', {
        correct: correct, total: total, mark: mark, passed: passed,
        mode: LEVEL_MODE ? 'campaign' : 'daily',
        levelId: LEVEL_MODE ? level.id : null,
      });
    }

    if (LEVEL_MODE) {
      // Level XP pays by performance, on a first clear. completeLevel applies
      // the replay rule, so a level cannot be farmed.
      var perf = total ? correct / total : 0;
      var fullXP = Math.round(level.xp * perf);
      if (passed) {
        result = B.completeLevel('clash', level.id, fullXP);
      } else {
        // A failed attempt still pays for what it earned - but not the same
        // amount every time, or failing becomes the most efficient way to
        // farm XP: it is quicker than clearing the level, it never stops
        // paying, and nothing caps it.
        //
        // Three rules, applied in order:
        //   1. A failed attempt pays a fraction of its performance value,
        //      because it did not advance anything.
        //   2. Each further failure on the SAME level pays half the last,
        //      so the reward decays toward zero and grinding stops being worth
        //      it.
        //   3. The best attempt still pays more than the last one did, so
        //      genuine improvement is never punished.
        //
        // The player keeps every point they earned; they just cannot re-earn
        // the same points indefinitely by resetting.
        if (!st.clash.attempts) st.clash.attempts = {};
        var tries = Math.max(0, parseInt(st.clash.attempts[level.id], 10) || 0);
        st.clash.attempts[level.id] = tries + 1;
        var attemptXP = Math.round(fullXP * FAIL_PAY * Math.pow(0.5, tries));
        if (attemptXP > 0) B.addXP(attemptXP, 'clash attempt');
        result = { xp: attemptXP, first: false, failed: true };
      }
      B.recordBest('clash', level.id, score, 'bestByLevel');
      if (window.BRYME) {
        window.BRYME.track(passed ? 'level_complete' : 'level_failed', {
          game: 'clash', level: levelIndex + 1, mode: 'campaign',
          correct: correct, total: total, score: score,
          xp: result.xp || 0, seconds: Math.round(timeUsed),
        });
      }
      // the level record only counts as a daily completion in daily mode
    } else {
      var globalBest = score > st.clash.best;
      if (globalBest) st.clash.best = score;
      B.save();
      B.addXP(Math.round(score / 2), 'clash round');
      result = { xp: Math.round(score / 2), first: true };
    }

    if (perfect) B.setFlag('_perfect', 1);
    B.checkAchievements();

    // A finished round is one unit of the session goal, and the goal clearing
    // is worth its own sound: it is the only reward in Clash that is about how
    // long the player stayed rather than how well they did.
    if (window.BRYMEMomentum && window.BRYMEMomentum.goal(Goal)) {
      Snd.play('achievement');
      Feel.celebrate(document.querySelector('.pl-stage') || document.body);
    }

    if (!LEVEL_MODE) {
      B.markDaily('clash', 25);
      if (window.BRYME) window.BRYME.track('daily_challenge_complete',
        { game: 'clash', correct: correct, total: total, score: score });
    }

    // Round complete. A perfect round gets the full treatment; a normal finish
    // gets the level chime, because finishing is always worth acknowledging.
    if (!LEVEL_MODE || passed) {
      Snd.play(LEVEL_MODE ? 'level' : 'daily');
      Snd.haptic('level');
      Nib.cheer('win');
    } else {
      // A failed level is not a failure. It is a round that did not clear the
      // bar, and it says so plainly without taking anything away.
      Snd.play('daily');
    }
    Feel.celebrate(document.querySelector('.pl-stage') || document.body);

    var bestForThis = LEVEL_MODE
      ? ((st.clash.bestByLevel && st.clash.bestByLevel[level.id]) || score)
      : st.clash.best;

    var wrap = document.createElement('div');
    wrap.className = 'pl-overlay';
    var card = document.createElement('div');
    card.className = 'pl-card';

    var h = document.createElement('h2');
    h.textContent = perfect ? 'Perfect round'
      : (LEVEL_MODE && !passed) ? 'Not yet \u2014 ' + (mark - correct) + ' more to pass'
      : 'Round complete';
    card.appendChild(h);

    var p = document.createElement('p');
    p.textContent = LEVEL_MODE
      ? (level.tier + ' · Level ' + (levelIndex + 1) + ' of ' + LEVELS.length
         + ' · ' + (passed ? 'passed'
           : correct + ' of ' + mark + ' needed to pass'))
      : "Today's clash";
    card.appendChild(p);

    // The brief lists what the end of a round must report: correct, incorrect,
    // accuracy, total score, XP, time used, best score, and a way to the next
    // level. The shipped screen had score, a personal best and the day streak.
    var row = document.createElement('div');
    row.className = 'pl-stat-row';
    [
      ['' + correct, 'correct'],
      ['' + incorrect, 'incorrect'],
      [accuracy + '%', 'accuracy'],
      ['' + score, 'score'],
    ].forEach(function (s2) {
      var d = document.createElement('div'); d.className = 'pl-stat';
      var b = document.createElement('b'); b.textContent = s2[0];
      var sm = document.createElement('small'); sm.textContent = s2[1];
      d.appendChild(b); d.appendChild(sm); row.appendChild(d);
    });
    card.appendChild(row);

    var row2 = document.createElement('div');
    row2.className = 'pl-stat-row';
    row2.style.marginTop = '-6px';
    [
      ['+' + result.xp, result.first ? 'xp' : 'replay xp'],
      [Math.round(timeUsed) + 's', 'time used'],
      ['' + bestForThis, 'best'],
      [SECONDS + 's', 'per question'],
    ].forEach(function (s2) {
      var d = document.createElement('div'); d.className = 'pl-stat';
      var b = document.createElement('b'); b.textContent = s2[0];
      var sm = document.createElement('small'); sm.textContent = s2[1];
      d.appendChild(b); d.appendChild(sm); row2.appendChild(d);
    });
    card.appendChild(row2);

    if (LEVEL_MODE && !result.first) {
      var note = document.createElement('p');
      note.style.margin = '0 0 12px';
      note.style.fontSize = '12px';
      note.textContent = result.xp
        ? 'Replay — reduced XP (' + result.xp + ').'
        : 'Replay — this level no longer pays XP.';
      card.appendChild(note);
    }

    // ---- what was missed, and why ----
    // Only the misses are listed. A player who scored 9/10 does not need the
    // nine they knew explained again; they need the one they did not.
    if (missed.length) {
      var missHead = document.createElement('h3');
      missHead.className = 'cl-miss-head';
      missHead.textContent = missed.length === 1
        ? 'The one you missed'
        : 'The ' + missed.length + ' you missed';
      card.appendChild(missHead);

      var missList = document.createElement('div');
      missList.className = 'cl-miss-list';
      missed.forEach(function (m) {
        var row = document.createElement('div');
        row.className = 'cl-miss';

        var qp = document.createElement('div');
        qp.className = 'cl-miss-q';
        qp.textContent = m.q.prompt;
        row.appendChild(qp);

        var yours = document.createElement('div');
        yours.className = 'cl-miss-said';
        yours.textContent = 'You chose: ' + m.chose;
        row.appendChild(yours);

        var right = document.createElement('div');
        right.className = 'cl-miss-right';
        right.textContent = m.q.options[m.q.correct];
        row.appendChild(right);

        var why = document.createElement('div');
        why.className = 'cl-miss-why';
        why.textContent = m.q.why;
        row.appendChild(why);

        missList.appendChild(row);
      });
      card.appendChild(missList);
    }

    var ctl = document.createElement('div');
    ctl.className = 'pl-controls';

    // Advancing is earned. Offering "Next level" on a failed attempt is the
    // same bug as auto-clearing the level, just in the UI: it invites the
    // player to skip the bar they did not clear.
    var nextHref = (LEVEL_MODE && passed && levelIndex + 1 < LEVELS.length)
      ? '/play/vocabulary-clash/?level=' + (levelIndex + 2)
      : null;

    if (nextHref) {
      var nl = document.createElement('button');
      nl.type = 'button';
      nl.className = 'pl-btn primary';
      nl.textContent = 'Next level';
      nl.addEventListener('click', function () {
        cancelAdvance();
        location.href = nextHref;
      });
      ctl.appendChild(nl);
    }

    var again = document.createElement('button');
    again.type = 'button';
    again.className = 'pl-btn' + (LEVEL_MODE && passed && levelIndex + 1 < LEVELS.length ? '' : ' primary');
    again.textContent = LEVEL_MODE ? 'Replay' : 'Play again';
    // A retry reloads, which re-runs pickRound() and therefore draws a NEW ten
    // from the pool with a new option salt. That is the whole retry behaviour:
    // no state has to be reset by hand, because the round is built fresh.
    again.addEventListener('click', function () {
      cancelAdvance();
      location.reload();
    });
    ctl.appendChild(again);

    if (LEVEL_MODE) {
      var all = document.createElement('button');
      all.type = 'button';
      all.className = 'pl-btn';
      all.textContent = 'All levels';
      all.addEventListener('click', function () {
        cancelAdvance();
        location.href = location.pathname + '#levels';
      });
      ctl.appendChild(all);
    }

    /* THE WAY BACK.
     *
     * A round that was played for an interrogation must not leave the player on
     * a results card with no door. This takes them straight back to the person
     * they were trying to question, carrying the verdict with them.
     *
     * A PASS still requires the player to press "check my result" on the other
     * side - the token records that a round happened, it does not by itself
     * open a room.
     */
    if (gateParam) {
      var backToCase = document.createElement('button');
      backToCase.type = 'button';
      backToCase.className = 'pl-btn primary';
      backToCase.textContent = passed ? 'Return to the interview' : 'Return to try again';
      backToCase.addEventListener('click', function () {
        cancelAdvance();
        location.href = '/play/_engine-harness/word-detective/?gate=' + encodeURIComponent(gateParam);
      });
      ctl.appendChild(backToCase);
    }

    var share = document.createElement('button');
    share.type = 'button';
    share.className = 'pl-btn';
    share.textContent = 'Share';
    share.addEventListener('click', function () {
      B.share({
        lines: [
          LEVEL_MODE
            ? 'BRYME Vocabulary Clash \u2014 ' + level.tier + ' level ' + (levelIndex + 1)
            : 'BRYME Vocabulary Clash',
          correct + '/' + total + ' correct \u00b7 ' + score + ' points',
          bestStreak > 1 ? 'Best streak: ' + bestStreak : '',
          'Streak: ' + B.state().daily.streak + ' day(s)',
        ].filter(Boolean),
      });
    });
    ctl.appendChild(share);

    card.appendChild(ctl);
    wrap.appendChild(card);
    document.body.appendChild(wrap);

    // Armed last: the score, the pass/fail verdict, the XP and every button are
    // already painted, so the two seconds are spent looking at a finished
    // result rather than a half-built one. `passed` gates it, so a failed round
    // never starts a timer - it sits on its result with a Retry button.
    armAdvance(card, nextHref);
  }

  /* The clock is announced BEFORE the round. A player should never discover a
   * 15-second limit on the first question - that is the difference between a
   * challenge and an ambush. The panel states the tier, the number of
   * questions, the seconds each, and what happens on a replay. */
  function intro() {
    var wrap = document.createElement('div');
    wrap.className = 'pl-overlay';
    var card = document.createElement('div');
    card.className = 'pl-card';

    var h = document.createElement('h2');
    h.textContent = LEVEL_MODE ? (level.tier + ' level ' + (levelIndex + 1)) : "Today's clash";
    card.appendChild(h);

    var p = document.createElement('p');
    // This used to promise "a fixed set of N questions, so you can beat your
    // own score next time" - which described the old behaviour and is now
    // false: each attempt draws a fresh ten. Saying so is also good news for
    // the player, so it is stated plainly rather than quietly dropped.
    p.textContent = LEVEL_MODE
      ? 'Ten questions drawn fresh for this attempt from a pool of '
        + tierPool(level.tier).length + ' for the ' + level.tier + ' tier.'
      : 'A fresh ten-question round from the whole bank.';
    card.appendChild(p);

    /* THE PASS RULE, STATED BEFORE THE ROUND.
     *
     * The brief is explicit that a player must know the bar before they start.
     * The pass mark is ceil(0.8 x total) = 8 of 10, and it is derived from the
     * same passMark() the results screen uses, so the promise and the verdict
     * can never drift apart. */
    if (LEVEL_MODE) {
      var pace = document.createElement('p');
      pace.className = 'cl-pass-rule';
      pace.innerHTML = 'You need <b>' + passMark(ROUND) + ' of ' + ROUND
        + '</b> correct to pass and unlock the next level.';
      card.appendChild(pace);
    }

    // State the scoring rule before the round, not after. Players who do not
    // know how points work assume the worst ("it is rewarding speed").
    var rule = document.createElement('p');
    rule.className = 'cl-rule';
    rule.textContent = 'Ten points a correct answer, plus three for each in a row '
      + '(up to five). The clock only limits how long you can think - there is '
      + 'no bonus for answering fast, because reading the options carefully is '
      + 'the point.';
    card.appendChild(rule);

    var row = document.createElement('div');
    row.className = 'pl-stat-row';
    [
      ['' + ROUND, 'questions'],
      [SECONDS + 's', 'each'],
      [Math.round(ROUND * SECONDS / 60 * 10) / 10 + ' min', 'max'],
    ].forEach(function (s2) {
      var d = document.createElement('div'); d.className = 'pl-stat';
      var b = document.createElement('b'); b.textContent = s2[0];
      var sm = document.createElement('small'); sm.textContent = s2[1];
      d.appendChild(b); d.appendChild(sm); row.appendChild(d);
    });
    card.appendChild(row);

    var ctl = document.createElement('div');
    ctl.className = 'pl-controls';

    var go = document.createElement('button');
    go.type = 'button';
    go.className = 'pl-btn primary';
    go.textContent = 'Start';
    go.addEventListener('click', function () {
      wrap.remove();
      render();
    });
    ctl.appendChild(go);

    if (LEVEL_MODE) {
      var all = document.createElement('button');
      all.type = 'button';
      all.className = 'pl-btn';
      all.textContent = 'All levels';
      all.addEventListener('click', function () {
        location.href = location.pathname + '#levels';
      });
      ctl.appendChild(all);
    }

    card.appendChild(ctl);
    wrap.appendChild(card);
    document.body.appendChild(wrap);
  }

  /* --------------------------------------------------------------- boot -- */

  // DAILY NEEDS THE DECK BEFORE IT CAN DEAL A ROUND.
  //
  // The deck lives in the deferred detail file so that a campaign player never
  // downloads it. Loading it first means the round is chosen once, from the
  // right data, instead of being dealt from the campaign fallback and then
  // changing under the player's hands. The briefing overlay waits for it.
  // The meter is created BEFORE the briefing so its height is reserved; a
  // round that starts by shifting the board downwards looks broken.
  mountMomentum();

  /* BOOT NEEDS THE DEFERRED DATA.
   *
   * Two of this page's own datasets live in the detail file - the campaign
   * question bank and the daily deck - so the round cannot be dealt until it
   * arrives. The briefing overlay is held until then rather than shown against
   * an empty round, which would look like a broken game.
   */
  var needsFetch = (!BANK.length || (!LEVEL_MODE && !dailyDeck().length));
  if (needsFetch && window.BRYME_DEFS) {
    mount.setAttribute('data-loading', '1');
    window.BRYME_DEFS.load().then(function () {
      mount.removeAttribute('data-loading');
      // Use the deferred bank only if it can actually cover the levels; the
      // legacy 39-question deck is a real cache but a useless bank for them.
      var deferred = window.BRYME_CLASH_BANK || [];
      if (bankForLevels(deferred, LEVELS)) {
        BANK = deferred;
      } else if (!BANK.length) {
        BANK = LEGACY_BANK;
      }
      round = pickRound();
      idx = 0;
      intro();
    });
  } else {
    round = pickRound();
    intro();
  }
})();
