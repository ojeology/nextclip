/* BRYME Play — Word Detective.
 *
 * TWO MODES, DELIBERATELY SEPARATE:
 *
 *   DAILY   one hidden word per Africa/Lagos day, the same for every visitor,
 *           rotating through detective.json. Opened as ?daily=1 or by default
 *           on /play/word-detective/. This is the shared daily challenge.
 *
 *   LEVELS  an ordered progression through detective-levels.json, four tiers
 *           from Beginner to Expert. Opened as ?level=N. Finishing a level
 *           never marks the daily done and never consumes the day's puzzle,
 *           because a player working through 93 levels must not be able to
 *           wipe out their own daily streak doing it.
 *
 * SCORING. The brief asks that fewer clues and fewer attempts score better, so
 * score is derived from what it actually cost:
 *
 *      base 100
 *      - 15 per extra clue revealed
 *      - 20 per wrong attempt
 *
 * and floored at 15 so a solve is never worth nothing. XP is that score scaled
 * by tier, paid on a first clear only; replays pay a decaying fraction through
 * BRYME.completeLevel, so a level cannot be farmed for XP.
 *
 * Honest note on "hiding the answer": this is a static site with no server, so
 * the puzzle data is necessarily in the browser. A determined person can open
 * devtools and read the answer. What we do instead of pretending otherwise:
 *   - the answer is never in the DOM until it is revealed,
 *   - the answer is never placed in a data attribute, URL, or comment,
 *   - the day's puzzle is chosen client-side from a day-keyed index,
 *   - the UI states plainly that the daily puzzle is local.
 */
(function () {
  'use strict';

  var D = window.BRYME_PLAY_DATA;
  var B = window.BRYME;
  if (!D || !B) return;

  var mount = document.getElementById('pl-detective');
  if (!mount) return;

  var params = new URLSearchParams(location.search);
  var LEVELS = D.detectiveLevels || [];

  // Which mode are we in? An explicit ?level=N means levels; ?daily=1 or no
  // parameter at all means the daily challenge, which is what the page has
  // always been and what a bookmark to /play/word-detective/ should give.
  var levelParam = parseInt(params.get('level'), 10);
  var LEVEL_MODE = !!LEVELS.length && levelParam > 0;
  var levelIndex = LEVEL_MODE ? Math.max(1, Math.min(LEVELS.length, levelParam)) - 1 : -1;

  var dayKey = B.dayKey();
  var puzzle = LEVEL_MODE ? LEVELS[levelIndex] : D.detective[B.dayIndex() % D.detective.length];
  if (!puzzle) return;

  var MAX_ATTEMPTS = LEVEL_MODE ? (puzzle.attempts || 3) : 4;
  var LEVEL_XP = LEVEL_MODE ? (puzzle.xp || 60) : 25;

  var state = B.state();

  // Daily progress is stored per day; level progress is stored per level, in
  // the shared levelsDone list, so the two never overwrite each other.
  var today = LEVEL_MODE ? null : (state.detective.played[dayKey] || null);

  var cluesShown = LEVEL_MODE ? 1 : Math.max(1, (today && today.clues) || 1);
  var attemptsUsed = LEVEL_MODE ? 0 : ((today && today.tries) || 0);
  var solved = LEVEL_MODE ? false : !!(today && today.solved);
  var finished = LEVEL_MODE ? false : (solved || attemptsUsed >= MAX_ATTEMPTS);

  var clueBox = document.getElementById('dt-clues');
  var input = document.getElementById('dt-input');
  var submitBtn = document.getElementById('dt-submit');
  var clueBtn = document.getElementById('dt-clue');
  var attemptsBox = document.getElementById('dt-attempts');
  var msg = document.getElementById('dt-msg');

  function render() {
    clueBox.innerHTML = '';
    for (var i = 0; i < cluesShown; i++) {
      var row = document.createElement('div');
      row.className = 'pl-clue';
      var b = document.createElement('b');
      b.textContent = 'CLUE ' + (i + 1);
      var s = document.createElement('span');
      s.textContent = puzzle.clues[i] || '';
      row.appendChild(b); row.appendChild(s);
      clueBox.appendChild(row);
    }

    attemptsBox.innerHTML = '';
    for (var a = 0; a < MAX_ATTEMPTS; a++) {
      var dot = document.createElement('i');
      if (a < attemptsUsed) dot.className = 'used';
      attemptsBox.appendChild(dot);
    }

    var more = cluesShown < puzzle.clues.length;
    clueBtn.textContent = more ? 'Next clue' : 'No more clues';
    clueBtn.disabled = !more || finished;

    // Show which puzzle this is. In level mode the player needs to know where
    // they are in the progression; in daily mode the day is the identity.
    var badge = document.getElementById('dt-badge');
    if (badge) {
      badge.textContent = LEVEL_MODE
        ? (puzzle.tier || 'Level') + ' · Level ' + (levelIndex + 1) + ' of ' + LEVELS.length
        : "Today's puzzle";
    }

    if (finished) {
      input.disabled = true;
      submitBtn.disabled = true;
      input.placeholder = solved ? 'Solved' : 'No attempts left';
      if (!document.getElementById('dt-result')) reveal(solved);
    }
  }

  /* The recap. The brief lists exactly what a completion screen must carry:
   * the correct answer, all the clues, attempts used, the score, the
   * definition, the example, and a way forward. The shipped screen showed the
   * answer, meaning, example and synonym but dropped the clues and the attempt
   * count, and offered no next level. */
  function reveal(wasSolved, info) {
    var existing = document.getElementById('dt-result');
    if (existing) existing.remove();
    // any control row left over from an earlier reveal
    Array.prototype.forEach.call(
      document.querySelectorAll('#dt-body > .pl-controls'),
      function (n) { n.remove(); });

    var box = document.createElement('div');
    box.className = 'pl-word-def';
    box.id = 'dt-result';

    var head = document.createElement('b');
    head.textContent = wasSolved ? '\u2713 ' + puzzle.answer : 'The word was \u201c' + puzzle.answer + '\u201d';
    box.appendChild(head);

    var meaning = document.createElement('div');
    meaning.textContent = puzzle.meaning;
    box.appendChild(meaning);

    var ex = document.createElement('div');
    ex.style.marginTop = '6px';
    ex.style.fontStyle = 'italic';
    ex.textContent = '\u201c' + puzzle.example + '\u201d';
    box.appendChild(ex);

    var syn = document.createElement('div');
    syn.style.marginTop = '6px';
    syn.textContent = 'Also means: ' + puzzle.synonym;
    box.appendChild(syn);

    // score line
    var scoreRow = document.createElement('div');
    scoreRow.className = 'pl-stat-row';
    scoreRow.style.margin = '14px 0 4px';
    var stats = [
      [attemptsUsed + '/' + MAX_ATTEMPTS, 'attempts'],
      [cluesShown + '/' + puzzle.clues.length, 'clues'],
    ];
    if (wasSolved && info) {
      stats.unshift([info.score, 'score']);
      if (info.xp) stats.push(['+' + info.xp, 'XP']);
    }
    stats.forEach(function (s) {
      var d = document.createElement('div'); d.className = 'pl-stat';
      var b = document.createElement('b'); b.textContent = s[0];
      var sm = document.createElement('small'); sm.textContent = s[1];
      d.appendChild(b); d.appendChild(sm); scoreRow.appendChild(d);
    });
    box.appendChild(scoreRow);

    // all the clues, so the reasoning is on the page
    var clueHead = document.createElement('div');
    clueHead.style.marginTop = '10px';
    clueHead.style.fontWeight = '700';
    clueHead.textContent = 'The clues you had';
    box.appendChild(clueHead);
    puzzle.clues.forEach(function (c, i) {
      var row = document.createElement('div');
      row.className = 'pl-clue-recap';
      var n = document.createElement('b');
      n.textContent = String(i + 1);
      row.appendChild(n);
      var t = document.createElement('span');
      t.textContent = c;
      row.appendChild(t);
      box.appendChild(row);
    });

    document.getElementById('dt-body').appendChild(box);

    // --- buttons, including a way forward ------------------------------
    var ctl = document.createElement('div');
    ctl.className = 'pl-controls';
    ctl.style.marginTop = '14px';

    if (LEVEL_MODE && levelIndex + 1 < LEVELS.length) {
      addBtn(ctl, 'Next level', 'primary', function () {
        location.href = '/play/word-detective/?level=' + (levelIndex + 2);
      });
    }
    if (LEVEL_MODE) {
      addBtn(ctl, 'Replay', LEVEL_MODE && levelIndex + 1 >= LEVELS.length ? 'primary' : '', function () {
        location.reload();
      });
      addBtn(ctl, 'All levels', '', function () {
        location.href = '/play/word-detective/#levels';
      });
    }
    addBtn(ctl, 'Share result', LEVEL_MODE ? '' : 'primary', function () {
      var st = B.state();
      B.share({
        lines: [
          LEVEL_MODE
            ? 'BRYME Word Detective \u2014 level ' + (levelIndex + 1) + ' (' + puzzle.tier + ')'
            : 'BRYME Word Detective \u2014 ' + dayKey,
          wasSolved
            ? 'Solved in ' + attemptsUsed + ' attempt(s) with ' + cluesShown + ' clue(s)'
            : 'Did not get it' + (LEVEL_MODE ? '' : ' today'),
          'Streak: ' + st.daily.streak + ' day(s)',
          '',
          'Can you get it?',
        ],
      });
    });
    // The controls live INSIDE the result box. They used to be a sibling, and
    // the "already revealed" guard only checks for #dt-result - so a second
    // render() pass appended a second set of buttons under the first.
    box.appendChild(ctl);
  }

  function addBtn(parent, label, cls, fn) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'pl-btn' + (cls ? ' ' + cls : '');
    b.textContent = label;
    b.addEventListener('click', fn);
    parent.appendChild(b);
  }

  function normalise(s) {
    return String(s || '').toLowerCase().replace(/[^a-z]/g, '');
  }

  function scoreFor() {
    var base = 100;
    var clueCost = (cluesShown - 1) * 15;
    var missCost = (attemptsUsed - 1) * 20;
    return Math.max(15, base - clueCost - missCost);
  }

  function submit() {
    if (finished) return;
    var guess = normalise(input.value);
    if (guess.length < 2) { showMsg('Type a word first.'); return; }

    attemptsUsed++;
    state.detective.attemptsTotal += 1;

    if (guess === puzzle.answer) {
      solved = true;
      finished = true;

      var score = scoreFor();

      // XP: full tier reward scaled by how clean the solve was. A solve with
      // every clue and every attempt still pays something, because the player
      // did learn the word.
      var rawXP = LEVEL_MODE ? Math.round(LEVEL_XP * (score / 100)) : score;
      var result = { score: score, xp: 0 };

      if (LEVEL_MODE) {
        var rec = B.completeLevel('detective', puzzle.id, rawXP);
        result.xp = rec.xp;
        B.recordBest('detective', puzzle.id, score);
        B.discover(puzzle.answer);
      } else {
        B.addXP(Math.max(15, score), 'detective solved');
        B.markDaily('detective', 25);
        result.xp = score;
      }

      state.detective.solved += 1;
      B.setFlag('_detective', 1);

      persist();
      B.checkAchievements();
      render();
      showMsg('Correct \u2014 +' + result.xp + ' XP', 'good');
      reveal(true, result);
    } else {
      persist();
      if (attemptsUsed >= MAX_ATTEMPTS) {
        finished = true;
        render();
        reveal(false);
      } else {
        render();
        showMsg('Not it. ' + (MAX_ATTEMPTS - attemptsUsed) + ' attempt(s) left.');
      }
    }
  }

  function persist() {
    if (LEVEL_MODE) { B.save(); return; }
    var st = B.state();
    st.detective.played[dayKey] = { solved: solved, tries: attemptsUsed, clues: cluesShown };
    B.save();
  }

  function showMsg(text, cls) {
    msg.textContent = text;
    msg.style.color = cls === 'good' ? 'var(--brass)' : 'var(--muted)';
  }

  function nextClue() {
    if (cluesShown >= puzzle.clues.length) return;
    cluesShown++;
    persist();
    render();
    showMsg('A new clue. It costs 15 points.', '');
  }

  submitBtn.addEventListener('click', submit);
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
  clueBtn.addEventListener('click', nextClue);

  render();
})();
