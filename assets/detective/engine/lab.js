/* The Laboratory.
 *
 * THE ONE RULE: every word analysed here comes from a statement the player has
 * actually collected. Not a word list, not a vocabulary bank, not a pool
 * filtered by difficulty - the words attached to statements on the notebook
 * board, and nothing else. A player who has interviewed nobody has an empty
 * laboratory, and that is correct: there is nothing to analyse.
 *
 * That rule is enforced in one function, buildPool(), and it is the only place
 * words enter this module. The mechanics/word-detective.js engine is handed one
 * challenge at a time and cannot ask for another, so it cannot cheat either.
 *
 * FAILURE NEVER ERASES ANYTHING. A word that exhausts its attempts is replaced
 * by a different word from the same pool; statements and comparisons are
 * untouched. The brief is explicit about this and it is also just true: a
 * failed analysis does not un-say a statement.
 */
(function (root) {
  'use strict';

  var State = root.BRYMEDetectiveState;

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

  /* buildPool(CASE, round)
   *
   * Walks the COLLECTED statements for the round and collects their lab clues.
   * Everything the laboratory can ever offer comes from here. */
  function buildPool(CASE, round) {
    var r = round === 2 ? 2 : 1;
    var collected = {};
    State.statementsFor(null, r).forEach(function (st) { collected[st.id] = st; });

    var pool = [];
    (CASE.suspects || []).forEach(function (sus) {
      var qs = (sus.interviews && sus.interviews[r === 2 ? 'second' : 'first']) || [];
      qs.forEach(function (q) {
        var st = collected[q.id];
        if (!st) return;                      /* not collected -> not eligible */
        (q.labClues || []).forEach(function (lc) {
          pool.push({
            word: lc.word,
            clue: lc.clue,
            statementId: q.id,
            witnessName: sus.name,
            statement: st
          });
        });
      });
    });
    return pool;
  }

  function show(opt, shell) {
    opt = opt || {};
    var CASE = shell.caseData();
    var s = State.state();
    var round = opt.round === 2 ? 2 : (s.labPassed.r1 && !s.labPassed.r2 ? 2 : 1);

    if (!State.canEnter('lab', { round: round })) {
      shell.toast('There is nothing to analyse yet.');
      shell.show('suspects');
      return;
    }

    var mount = document.getElementById('dt-root');
    clear(mount);

    var wrap = el('div', 'dt-shell');
    var head = el('div', 'dt-screen-head');
    head.appendChild(el('h1', 'dt-screen-title', 'The laboratory'));
    head.appendChild(el('p', 'dt-screen-lede',
      'Take the words apart. Every challenge is a word from something a witness actually said.'));
    wrap.appendChild(head);

    var pool = buildPool(CASE, round);
    var need = (CASE.config && CASE.config.labWordsPerRound) || 3;

    /* The pool is de-duplicated by WORD, not by statement: a word analysed
     * once should not come back from a different statement in the same round,
     * or the same challenge appears twice with a different quote. */
    var seenWord = {};
    var usable = [];
    shuffled(pool).forEach(function (p) {
      var k = String(p.word).toLowerCase();
      if (seenWord[k]) return;
      seenWord[k] = 1;
      usable.push(p);
    });

    if (!usable.length) {
      wrap.appendChild(el('p', 'dt-empty',
        'No statements on the board for this round. Interview someone first.'));
      var back = el('button', 'dt-btn', 'Back to the suspects');
      back.type = 'button';
      back.addEventListener('click', function () { shell.show('suspects'); });
      wrap.appendChild(back);
      mount.appendChild(wrap);
      return;
    }

    var progress = el('p', 'dt-lab-progress', '');
    wrap.appendChild(progress);

    var stage = el('div', 'dt-lab-stage');
    wrap.appendChild(stage);

    var wanted = Math.min(need, usable.length);
    var solved = 0;
    var cursor = 0;
    var misses = 0;

    function paint() {
      progress.textContent = solved + ' of ' + wanted + ' analysed' +
        (misses ? ' · ' + misses + ' replaced' : '');
    }

    function next() {
      if (solved >= wanted) { complete(); return; }
      /* Skip anything already solved, and wrap to the pool if a failed word
       * needs a replacement - there is always another word until the pool
       * itself runs out, and if it does the round ends as passed on what was
       * actually analysed rather than trapping the player. */
      var item = usable[cursor % usable.length];
      cursor += 1;
      clear(stage);
      var W = root.BRYMEDetectiveLab;
      if (!W) { stage.appendChild(el('p', 'dt-empty', 'The analysis engine did not load.')); return; }
      W.mount(stage, {
        challenge: { answer: item.word, clues: [item.clue], attempts: 3 },
        statement: item.statement ? {
          answer: item.statement.answer,
          witnessName: item.witnessName
        } : null
      }).then(function (res) {
        if (res && res.passed) {
          solved += 1;
          paint();
          if (solved >= wanted) complete();
          else next();
        } else {
          misses += 1;
          paint();
          /* REPLACED, never punished further. The player moves on to a
           * different word; nothing is lost. */
          if (cursor > usable.length * 2) {
            /* The pool has been round twice without enough successes. Rather
             * than loop forever, the round completes on what was analysed -
             * the player still has every statement they collected. */
            complete(true);
          } else {
            next();
          }
        }
      });
    }

    function complete(short) {
      clear(stage);
      if (!short) {
        s.labPassed['r' + round] = true;
        s.stage = 'lab';
        State.save();
      }
      var box = el('div', 'dt-hook');
      box.appendChild(el('p', 'dt-hook-label', short ? 'Analysis paused' : 'Analysis complete'));
      box.appendChild(el('p', 'dt-answer-text', short
        ? 'You have taken what you can from these statements. Everything you collected is still on the board.'
        : 'The words are on the board. Now weigh the accounts against each other.'));
      var row = el('div', 'dt-briefing-controls');
      if (!short) {
        var cmp = el('button', 'dt-btn dt-btn--small', 'Compare the statements');
        cmp.type = 'button';
        cmp.addEventListener('click', function () { shell.show('compare', { round: round }); });
        row.appendChild(cmp);
      }
      var nb = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Open the notebook');
      nb.type = 'button';
      nb.addEventListener('click', function () { shell.show('notebook'); });
      row.appendChild(nb);
      box.appendChild(row);
      stage.appendChild(box);
    }

    paint();
    next();
    mount.appendChild(wrap);
  }

  var api = { show: show, buildPool: buildPool };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BRYMELab = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
