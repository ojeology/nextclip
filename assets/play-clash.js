/* BRYME Play — Vocabulary Clash.
 *
 * Ten questions, 15 seconds each, difficulty ramps from 1 to 3. Correct answers
 * build a streak; the streak multiplies the points. Every answer shows a short
 * explanation, right or wrong - the point is that a player leaves knowing
 * something, not that they were scored.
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

  var ROUND = 10;
  var SECONDS = 15;

  // Build a round: easiest three first, hardest last, so it ramps.
  function pickRound() {
    var pool = D.clash.slice();
    var byD = { 1: [], 2: [], 3: [] };
    pool.forEach(function (q) { (byD[q.difficulty] || byD[1]).push(q); });
    function take(arr, n) {
      var out = [];
      var copy = arr.slice();
      while (out.length < n && copy.length) {
        out.push(copy.splice(Math.floor(Math.random() * copy.length), 1)[0]);
      }
      return out;
    }
    var round = take(byD[1], 4).concat(take(byD[2], 4)).concat(take(byD[3], 2));
    // if any bucket was short, top up from the whole pool without duplicates
    if (round.length < ROUND) {
      var have = {};
      round.forEach(function (q) { have[q.id] = 1; });
      var rest = D.clash.filter(function (q) { return !have[q.id]; });
      while (round.length < ROUND && rest.length) {
        round.push(rest.splice(Math.floor(Math.random() * rest.length), 1)[0]);
      }
    }
    return round.slice(0, ROUND);
  }

  var round = pickRound();
  var idx = 0;
  var score = 0;
  var streak = 0;
  var bestStreak = 0;
  var correct = 0;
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
    streak = 0;
    showExplanation(q, false, true);
  }

  function answer(choice, btn) {
    if (answered) return;
    answered = true;
    cancelAnimationFrame(rafId);

    var q = round[idx];
    var btns = answersEl.querySelectorAll('.pl-answer');
    btns.forEach(function (b) { b.disabled = true; });

    var right = choice === q.correct;

    if (right) {
      // Points: 10 base, plus a streak bonus that caps so long streaks do not
      // dwarf the rest of the round.
      streak++;
      bestStreak = Math.max(bestStreak, streak);
      correct++;
      var bonus = Math.min(streak - 1, 5) * 3;
      score += 10 + bonus;
      btn.classList.add('right');
      streakEl.textContent = '🔥 ' + streak + ' streak';
    } else {
      streak = 0;
      streakEl.textContent = '';
      btn.classList.add('wrong');
      btns.forEach(function (b) {
        if (b.textContent === q.options[q.correct]) b.classList.add('right');
      });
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

  function finish() {
    var st = B.state();
    st.clash.rounds += 1;
    st.clash.correct += correct;
    st.clash.asked += ROUND;
    var pb = score > st.clash.best;
    if (pb) st.clash.best = score;
    B.save();

    B.addXP(Math.round(score / 2), 'clash round');
    var perfect = correct === ROUND;
    if (perfect) B.setFlag('_perfect', 1);
    B.checkAchievements();

    B.markDaily('clash', 25);

    // overlay
    var wrap = document.createElement('div');
    wrap.className = 'pl-overlay';
    var card = document.createElement('div');
    card.className = 'pl-card';

    var h = document.createElement('h2');
    h.textContent = perfect ? 'Perfect round' : 'Round complete';
    card.appendChild(h);

    var p = document.createElement('p');
    p.textContent = correct + ' of ' + ROUND + ' right' + (bestStreak > 1 ? ', best streak ' + bestStreak : '') + '.';
    card.appendChild(p);

    var row = document.createElement('div');
    row.className = 'pl-stat-row';
    [['' + score, 'score'], [pb ? 'New' : '' + st.clash.best, 'personal best'], ['' + st.daily.streak, 'day streak']]
      .forEach(function (s) {
        var d = document.createElement('div'); d.className = 'pl-stat';
        var b = document.createElement('b'); b.textContent = s[0];
        var sm = document.createElement('small'); sm.textContent = s[1];
        d.appendChild(b); d.appendChild(sm); row.appendChild(d);
      });
    card.appendChild(row);

    var ctl = document.createElement('div');
    ctl.className = 'pl-controls';

    var again = document.createElement('button');
    again.type = 'button';
    again.className = 'pl-btn primary';
    again.textContent = 'Play again';
    again.addEventListener('click', function () { location.reload(); });
    ctl.appendChild(again);

    var share = document.createElement('button');
    share.type = 'button';
    share.className = 'pl-btn';
    share.textContent = 'Share';
    share.addEventListener('click', function () {
      B.share({
        lines: [
          'BRYME Vocabulary Clash',
          score + ' points · ' + correct + '/' + ROUND + ' correct',
          bestStreak > 1 ? 'Best streak: ' + bestStreak : '',
          'Streak: ' + B.state().daily.streak + ' day(s)',
          '',
          'Can you beat my score?',
        ].filter(Boolean),
      });
    });
    ctl.appendChild(share);

    card.appendChild(ctl);
    wrap.appendChild(card);
    document.body.appendChild(wrap);
  }

  render();
})();
