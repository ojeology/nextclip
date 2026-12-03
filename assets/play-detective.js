/* BRYME Play — Word Detective.
 *
 * One hidden word per Africa/Lagos day, the same for every visitor. Clues are
 * revealed one at a time; each clue used costs score. Four attempts.
 *
 * Honest note on "hiding the answer": this is a static site with no server, so
 * the puzzle data is necessarily in the browser. A determined person can open
 * devtools and read the answer. What we do instead of pretending otherwise:
 *   - the answer is never in the DOM until it is revealed,
 *   - the answer is never placed in a data attribute, URL, or comment,
 *   - the day's puzzle is chosen client-side from a day-keyed index, so there
 *     is no "answer of the day" sitting in a predictable asset,
 *   - the UI states plainly that the daily puzzle is local.
 * A genuinely unguessable daily puzzle needs server-side validation; that is
 * documented in the handover, not faked here.
 */
(function () {
  'use strict';

  var D = window.BRYME_PLAY_DATA;
  var B = window.BRYME;
  if (!D || !B) return;

  var mount = document.getElementById('pl-detective');
  if (!mount) return;

  var MAX_ATTEMPTS = 4;
  var dayKey = B.dayKey();
  var puzzle = D.detective[B.dayIndex() % D.detective.length];

  var state = B.state();
  var today = state.detective.played[dayKey] || { solved: false, tries: 0, clues: 0 };

  var cluesShown = Math.max(1, today.clues || 1);
  var attemptsUsed = today.tries || 0;
  var solved = today.solved;
  var finished = solved || attemptsUsed >= MAX_ATTEMPTS;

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

    if (finished) {
      input.disabled = true;
      submitBtn.disabled = true;
      input.placeholder = solved ? 'Solved' : 'No attempts left';
      reveal(solved);
    }
  }

  function reveal(wasSolved) {
    var existing = document.getElementById('dt-result');
    if (existing) existing.remove();

    var box = document.createElement('div');
    box.className = 'pl-word-def';
    box.id = 'dt-result';

    var b = document.createElement('b');
    b.textContent = wasSolved ? '✓ ' + puzzle.answer : 'The word was “' + puzzle.answer + '”';
    box.appendChild(b);

    var meaning = document.createElement('div');
    meaning.textContent = puzzle.meaning;
    box.appendChild(meaning);

    var ex = document.createElement('div');
    ex.style.marginTop = '6px';
    ex.style.fontStyle = 'italic';
    ex.textContent = '“' + puzzle.example + '”';
    box.appendChild(ex);

    var syn = document.createElement('div');
    syn.style.marginTop = '6px';
    syn.textContent = 'Also means: ' + puzzle.synonym;
    box.appendChild(syn);

    document.getElementById('dt-body').appendChild(box);

    var share = document.createElement('div');
    share.className = 'pl-controls';
    share.style.marginTop = '14px';
    var sb = document.createElement('button');
    sb.type = 'button';
    sb.className = 'pl-btn primary';
    sb.textContent = 'Share result';
    sb.addEventListener('click', function () {
      var st = B.state();
      B.share({
        lines: [
          'BRYME Word Detective — ' + dayKey,
          solved ? 'Solved in ' + attemptsUsed + ' attempt(s)' : 'Did not get it today',
          'Streak: ' + st.daily.streak + ' day(s)',
          '',
          'Can you get today’s word?',
        ],
      });
    });
    share.appendChild(sb);
    document.getElementById('dt-body').appendChild(share);
  }

  function normalise(s) {
    return String(s || '').toLowerCase().replace(/[^a-z]/g, '');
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

      // Score: more clues used costs points; each wrong attempt costs more.
      var base = 100;
      var clueCost = (cluesShown - 1) * 15;
      var missCost = (attemptsUsed - 1) * 20;
      var xp = Math.max(15, base - clueCost - missCost);

      B.addXP(xp, 'detective solved');
      state.detective.solved += 1;
      B.setFlag('_detective', 1);

      var wasDaily = true;
      if (wasDaily) { B.markDaily('detective', 25); B.addXP(25, 'daily detective'); }

      persist();
      B.checkAchievements();
      render();
      showMsg('Correct — +' + xp + ' XP', 'good');
    } else {
      persist();
      if (attemptsUsed >= MAX_ATTEMPTS) {
        finished = true;
        render();
      } else {
        render();
        showMsg('Not it. ' + (MAX_ATTEMPTS - attemptsUsed) + ' attempt(s) left.');
      }
    }
  }

  function persist() {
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
    showMsg('A new clue.', '');
  }

  submitBtn.addEventListener('click', submit);
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
  clueBtn.addEventListener('click', nextClue);

  render();
})();
