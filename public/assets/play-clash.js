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
  var BANK = D.clashBank || window.BRYME_CLASH_BANK || D.clash || [];

  var levelParam = parseInt(params.get('level'), 10);
  var dailyParam = params.get('daily') === '1';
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
  var SECONDS = LEVEL_MODE ? level.seconds : 35;
  var ROUND = LEVEL_MODE ? level.questions.length : 10;

  function bankById() {
    var byId = {};
    BANK.forEach(function (q) { byId[q.id] = q; });
    return byId;
  }

  // In level mode the questions are fixed and known. In daily mode a round is
  // built fresh: easiest first, hardest last, so it ramps.
  function pickRound() {
    if (LEVEL_MODE) {
      var byId = bankById();
      return level.questions.map(function (id) { return byId[id]; }).filter(Boolean);
    }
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
    progressEl.textContent = (idx + 1) + ' / ' + ROUND;
    streakEl.textContent = streak > 1 ? '🔥 ' + streak + ' streak' : '';
    scoreEl.textContent = score + ' pts';

    var q = round[idx];
    questionEl.textContent = q.prompt;
    answersEl.innerHTML = '';

    // Deterministic per question: same option order every time it is seen, so
    // the correct answer is not always in the same position.
    var order = B.seededShuffle(q.options.map(function (_, i) { return i; }), q.id + 7);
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
    nb.addEventListener('click', advance);
    next.appendChild(nb);
    explainEl.appendChild(next);

    // Auto-advance after a readable pause so a player who does not tap is not
    // stuck, but long enough to actually read the explanation.
    var wait = setTimeout(advance, right ? 3400 : 5200);
    nb.addEventListener('click', function () { clearTimeout(wait); }, { once: true });
  }

  function advance() {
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
    Nib.mount(document.getElementById('cl-nib'));  // no yard: he stays put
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
    if (LEVEL_MODE) {
      // Level XP pays by performance, on a first clear. completeLevel applies
      // the replay rule, so a level cannot be farmed.
      var perf = total ? correct / total : 0;
      var fullXP = Math.round(level.xp * perf);
      result = B.completeLevel('clash', level.id, fullXP);
      B.recordBest('clash', level.id, score, 'bestByLevel');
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

    if (!LEVEL_MODE) B.markDaily('clash', 25);

    // Round complete. A perfect round gets the full treatment; a normal finish
    // gets the level chime, because finishing is always worth acknowledging.
    Snd.play(LEVEL_MODE ? 'level' : 'daily');
    Snd.haptic('level');
    Nib.cheer('win');
    Feel.celebrate(document.querySelector('.pl-stage') || document.body);

    var bestForThis = LEVEL_MODE
      ? ((st.clash.bestByLevel && st.clash.bestByLevel[level.id]) || score)
      : st.clash.best;

    var wrap = document.createElement('div');
    wrap.className = 'pl-overlay';
    var card = document.createElement('div');
    card.className = 'pl-card';

    var h = document.createElement('h2');
    h.textContent = perfect ? 'Perfect round' : 'Round complete';
    card.appendChild(h);

    var p = document.createElement('p');
    p.textContent = LEVEL_MODE
      ? (level.tier + ' · Level ' + (levelIndex + 1) + ' of ' + LEVELS.length)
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

    if (LEVEL_MODE && levelIndex + 1 < LEVELS.length) {
      var nl = document.createElement('button');
      nl.type = 'button';
      nl.className = 'pl-btn primary';
      nl.textContent = 'Next level';
      nl.addEventListener('click', function () {
        location.href = '/play/vocabulary-clash/?level=' + (levelIndex + 2);
      });
      ctl.appendChild(nl);
    }

    var again = document.createElement('button');
    again.type = 'button';
    again.className = 'pl-btn' + (LEVEL_MODE && levelIndex + 1 < LEVELS.length ? '' : ' primary');
    again.textContent = LEVEL_MODE ? 'Replay' : 'Play again';
    again.addEventListener('click', function () { location.reload(); });
    ctl.appendChild(again);

    if (LEVEL_MODE) {
      var all = document.createElement('button');
      all.type = 'button';
      all.className = 'pl-btn';
      all.textContent = 'All levels';
      all.addEventListener('click', function () {
        location.href = '/play/vocabulary-clash/#levels';
      });
      ctl.appendChild(all);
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
    p.textContent = LEVEL_MODE
      ? 'A fixed set of ' + ROUND + ' questions, so you can beat your own score next time.'
      : 'A fresh ten-question round from the whole bank.';
    card.appendChild(p);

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
        location.href = '/play/vocabulary-clash/#levels';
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
      if (!BANK.length) BANK = window.BRYME_CLASH_BANK || [];
      round = pickRound();
      idx = 0;
      intro();
    });
  } else {
    round = pickRound();
    intro();
  }
})();
