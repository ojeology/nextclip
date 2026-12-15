/* THE TRIAL: reading the accounts against each other.
 *
 * WHAT THIS REPLACES AND WHY.
 *
 * The middle of the case used to be a comparison screen where the player
 * selected statements from a table and chose a label for the pair - Correct /
 * Contradiction / Incomplete / Unverified / Needs more questions. It was honest
 * work and it was the wrong work. A detective does not classify quotations; a
 * detective reads them closely enough to know whether two people used the same
 * word for the same thing. The five labels were a taxonomy the player had to be
 * taught, and the case was decided by a procedure rather than by reading.
 *
 * So the trial asks the question the case is actually about, in the vocabulary
 * the witnesses actually used: here is a word from that statement - did they
 * mean the SAME as this, or the OPPOSITE? Ten of them. Eight to pass.
 *
 * WHY SYNONYMS AND ANTONYMS ARE NOT A SIDE-GAME.
 *
 * The whole case turns on two words. Sarah says she SERVED a man and could not
 * see his face; the butler says the service was LAID for two. The wife says her
 * husband DEPARTED at 7:15; the butler says he opened the gate at APPROXIMATELY
 * 7:20. "Departed" and "left" are the same claim. "Approximately" and "precisely"
 * are opposite kinds of claim, and one of these men has a watch and the other has
 * an opinion. A player who cannot separate a word from its opposite cannot read
 * the contradiction that closes the case - so the trial is not vocabulary
 * practice, it is the reading the accusation will be built on.
 *
 * THE QUESTIONS ARE DRAWN FROM THE STATEMENTS THE PLAYER TOOK.
 *
 * A trial question quotes the sentence the word came from, attributed to the
 * witness who said it. The bank lives in the case file and names a statement id
 * per item; anything unattributable is dropped rather than shown, and if too few
 * survive the screen says so instead of inventing a paper. Nothing here can leak
 * evidence the player has not collected: `from` is checked against State.
 *
 * PASSING IS THE ONLY WAY THROUGH, AND FAILING COSTS NOTHING BUT TIME.
 *
 * A fail re-serves the paper with the wrong answers explained. Every explanation
 * is written as a small piece of reading skill - "approximately is the opposite
 * of precisely" - so a second attempt is not the same guess made twice. There is
 * no timer and no failing out, because the case cannot proceed without this and
 * a player stuck behind a lottery is a player who closes the tab.
 */
(function (root) {
  'use strict';

  /* Looked up at call time: this file may execute before state.js. */
  function stateApi() { return root.BRYMEDetectiveState; }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }

  /* A stable shuffle seeded from the case id, so two players comparing notes on
   * the same attempt see the same paper - and so a reload mid-trial does not
   * silently reorder the options under the player's thumb. */
  function seededOrder(list, seed) {
    var out = list.slice();
    var s = seed || 7;
    for (var i = out.length - 1; i > 0; i--) {
      s = (s * 1103515245 + 12345) % 2147483648;
      var j = s % (i + 1);
      var tmp = out[i]; out[i] = out[j]; out[j] = tmp;
    }
    return out;
  }

  /* THE PAPER.
   *
   * Ten items: at least four of each kind, the rest filled from whatever the
   * player's collected statements can attribute. Both halves matter - a paper
   * that happened to be all "opposite" would teach half the skill the case
   * needs, and the whole point is that the player must notice WHICH question is
   * being asked, because the case turns on exactly that distinction.
   */
  function buildPaper(CASE, state, total) {
    var items = ((CASE && CASE.trial && CASE.trial.items) || []).slice();
    var held = {};
    ((state && state.statements) ? Object.keys(state.statements) : []).forEach(function (id) {
      held[id] = 1;
    });

    var usable = items.filter(function (it) {
      return it && it.from && held[it.from] &&
             Array.isArray(it.options) && it.options.length === 4;
    });

    var same = usable.filter(function (it) { return it.ask === 'same'; });
    var opp = usable.filter(function (it) { return it.ask === 'opposite'; });
    var need = total || 10;
    var wantSame = Math.max(4, Math.floor(need / 2));
    var wantOpp = Math.max(4, need - wantSame);

    var carved = [];
    seededOrder(same, 11).slice(0, wantSame).forEach(function (x) { carved.push(x); });
    seededOrder(opp, 23).slice(0, wantOpp).forEach(function (x) { carved.push(x); });
    /* Top up from whatever is left, both kinds, in a fixed order. */
    var seen = {};
    carved.forEach(function (x) { seen[x.id] = 1; });
    var rest = seededOrder(usable, 37).filter(function (x) { return !seen[x.id]; });
    for (var i = 0; i < rest.length && carved.length < need; i++) carved.push(rest[i]);

    return seededOrder(carved, 53).slice(0, need);
  }

  /* Where in the offered list the right answer sits, after the options are
   * shuffled. Returned with the shuffled options so the caller never has to
   * remap an index - the classic way a shuffle silently breaks a correct answer. */
  function present(item, seed) {
    var opts = (item.options || []).map(function (text, i) {
      return { text: text, right: i === item.correct };
    });
    var mixed = seededOrder(opts, seed || 5);
    var at = -1;
    mixed.forEach(function (o, i) { if (o.right) at = i; });
    return {
      id: item.id,
      word: item.word,
      ask: item.ask,
      from: item.from,
      why: item.why,
      options: mixed.map(function (o) { return o.text; }),
      correct: at
    };
  }

  function show(opt, shell) {
    opt = opt || {};
    var CASE = shell.caseData();
    var State = stateApi();
    var s = State.state();

    if (!State.canEnter('trial')) {
      shell.toast('The statements are not all in yet.');
      shell.show('suspects');
      return;
    }

    var mount = document.getElementById('dt-root');
    clear(mount);

    var paper = buildPaper(CASE, s, (CASE.trial && CASE.trial.total) || 10)
      .map(function (it, i) { return present(it, 71 + i * 13); });

    if (paper.length < 10) {
      /* A paper cannot be set from what the player holds. This is a real
       * possibility if a save predates the statements, so it says so plainly and
       * offers the only exit that helps. */
      var short = el('div', 'dt-shell');
      short.appendChild(el('h1', 'dt-screen-title', 'Not enough to read'));
      var box = el('div', 'dt-hook is-bad');
      box.appendChild(el('p', 'dt-hook-label', 'The statements are not in'));
      box.appendChild(el('p', 'dt-answer-text',
        'The trial reads your own statements back to you, and there are too few ' +
        'to set a paper. Take the remaining interviews first.'));
      short.appendChild(box);
      var backRow = el('div', 'dt-briefing-controls');
      var back = el('button', 'dt-btn dt-btn--small', 'Back to the case');
      back.type = 'button';
      back.addEventListener('click', function () { shell.show('suspects'); });
      backRow.appendChild(back);
      short.appendChild(backRow);
      mount.appendChild(short);
      return;
    }

    var passMark = Math.min((CASE.trial && CASE.trial.passMark) || 8, paper.length);
    var answers = {};       /* id -> chosen index */
    var cursor = 0;

    var wrap = el('div', 'dt-shell dt-trial');

    var head = el('div', 'dt-screen-head');
    head.appendChild(el('p', 'dt-kicker', 'The laboratory'));
    head.appendChild(el('h1', 'dt-screen-title', 'Well done, Detective.'));
    head.appendChild(el('hr', 'dt-rule'));
    head.appendChild(el('p', 'dt-screen-lede',
      'Every first statement is in. Analyse ten words from what ' +
      'they said to you. Say whether the offered word means the SAME as theirs, ' +
      'or the OPPOSITE.'));
    wrap.appendChild(head);
    if (root.BRYMEStory) wrap.appendChild(root.BRYMEStory.blackwood('first'));

    var meter = el('div', 'dt-trial-meter');
    var progress = el('p', 'dt-trial-progress', '');
    meter.appendChild(progress);
    var dots = el('div', 'dt-trial-dots');
    meter.appendChild(dots);
    wrap.appendChild(meter);

    var stage = el('div', 'dt-trial-stage');
    wrap.appendChild(stage);

    function paintProgress() {
      progress.textContent = 'Question ' + Math.min(cursor + 1, paper.length) +
        ' of ' + paper.length + ' · pass ' + passMark;
      clear(dots);
      paper.forEach(function (q, i) {
        var d = el('span', 'dt-trial-dot' +
          (answers[q.id] === undefined ? '' :
           answers[q.id] === q.correct ? ' is-right' : ' is-wrong') +
          (i === cursor ? ' is-here' : ''));
        dots.appendChild(d);
      });
    }

    function witnessOf(stmtId) {
      var list = (CASE.suspects || []);
      for (var i = 0; i < list.length; i++) {
        var rounds = list[i].interviews || {};
        var keys = ['first', 'second'];
        for (var r = 0; r < keys.length; r++) {
          var qs = rounds[keys[r]] || [];
          for (var j = 0; j < qs.length; j++) {
            if (qs[j].id === stmtId) return { name: list[i].name, q: qs[j] };
          }
        }
      }
      return null;
    }

    function renderQuestion() {
      clear(stage);
      var q = paper[cursor];
      if (!q) { renderResult(); return; }

      var who = witnessOf(q.from);
      var card = el('div', 'dt-trial-card');

      /* THE EVIDENCE FIRST. The player is being asked about a word inside a
       * sentence they have already heard once; showing the sentence again is the
       * difference between a reading test and a vocabulary quiz. The word itself
       * is marked, not hidden - this is not a guessing game. */
      if (who && who.q) {
        var src = el('blockquote', 'dt-vc-source');
        src.appendChild(el('span', 'dt-vc-source-q', '\u201c' + who.q.a + '\u201d'));
        src.appendChild(el('span', 'dt-vc-source-who', '\u2014 ' + who.name));
        card.appendChild(src);
      }

      var askRow = el('div', 'dt-trial-ask');
      askRow.appendChild(el('span', 'dt-trial-word', q.word));
      askRow.appendChild(el('span', 'dt-trial-type',
        q.ask === 'same' ? 'means the same as' : 'means the opposite of'));
      card.appendChild(askRow);

      var list = el('div', 'dt-trial-options');
      q.options.forEach(function (text, i) {
        var b = el('button', 'dt-trial-option', text);
        b.type = 'button';
        b.setAttribute('data-trial-option', String(i));
        b.addEventListener('click', function () { choose(i); });
        list.appendChild(b);
      });
      card.appendChild(list);

      stage.appendChild(card);
      paintProgress();
    }

    function choose(i) {
      var q = paper[cursor];
      if (!q || answers[q.id] !== undefined) return;
      answers[q.id] = i;

      var buttons = stage.querySelectorAll('.dt-trial-option');
      buttons.forEach(function (b, bi) {
        b.disabled = true;
        if (bi === q.correct) b.classList.add('is-right');
        if (bi === i && i !== q.correct) b.classList.add('is-wrong');
      });

      var CS = root.BRYMECaseSound;
      if (CS) { if (i === q.correct) CS.finding(); else CS.miss(); }

      var box = el('div', 'dt-hook ' + (i === q.correct ? 'is-good' : 'is-bad'));
      box.appendChild(el('p', 'dt-hook-label', i === q.correct ? 'Yes' : 'Not quite'));
      box.appendChild(el('p', 'dt-answer-text', q.why || ''));
      stage.appendChild(box);

      var row = el('div', 'dt-briefing-controls');
      var next = el('button', 'dt-btn dt-btn--small',
        cursor + 1 < paper.length ? 'Next' : 'Mark the paper');
      next.type = 'button';
      next.setAttribute('data-trial-next', '1');
      next.addEventListener('click', function () {
        cursor += 1;
        if (cursor >= paper.length) renderResult();
        else renderQuestion();
      });
      row.appendChild(next);
      stage.appendChild(row);
      paintProgress();
      try { next.focus({ preventScroll: true }); } catch (e) {}
    }

    function renderResult() {
      clear(stage);
      var right = 0;
      paper.forEach(function (q) {
        if (answers[q.id] === q.correct) right += 1;
      });
      var passed = right >= passMark;

      var box = el('div', 'dt-hook ' + (passed ? 'is-good' : 'is-bad'));
      box.appendChild(el('p', 'dt-hook-label', passed ? 'Passed' : 'Not yet'));
      box.appendChild(el('h2', 'dt-trial-score', right + ' of ' + paper.length));

      if (passed) {
        // Commit the pass as soon as the result is known, not after an extra
        // button: returning players must never lose a completed laboratory.
        s.trial = { passed: true, score: right, of: paper.length, at: Date.now() };
        s.labPassed.r1 = true;
        s.stage = 'suspects';
        State.save();
        box.appendChild(el('p', 'dt-answer-text',
          'Word analysis complete. Now compare the statements before the investigation narrows.'));
      } else {
        box.appendChild(el('p', 'dt-answer-text',
          'You need ' + passMark + '. Read the explanations below and sit the ' +
          'paper again - the words are the same words, and no one is timing you.'));
      }
      stage.appendChild(box);

      /* THE REVIEW. Every missed question is shown with its own sentence and the
       * reason, because a retry that is identical to the first attempt is a
       * lottery rather than a lesson. */
      var missed = paper.filter(function (q) { return answers[q.id] !== q.correct; });
      if (missed.length) {
        var review = el('div', 'dt-nb-section');
        review.appendChild(el('h2', 'dt-nb-h', 'What to look at again'));
        missed.forEach(function (q) {
          var blk = el('div', 'dt-trial-miss');
          var who = witnessOf(q.from);
          if (who && who.q) blk.appendChild(el('p', 'dt-stmt-a', '\u201c' + who.q.a + '\u201d'));
          blk.appendChild(el('p', 'dt-trial-miss-q',
            q.word + ' ' + (q.ask === 'same' ? 'means the same as' : 'means the opposite of') +
            ' \u2192 ' + q.options[q.correct]));
          blk.appendChild(el('p', 'dt-stmt-meta', q.why || ''));
          review.appendChild(blk);
        });
        stage.appendChild(review);
      }

      var row = el('div', 'dt-briefing-controls');
      if (passed) {
        var go = el('button', 'dt-btn dt-btn--small', 'Compare the evidence');
        go.type = 'button';
        go.setAttribute('data-trial-pass', '1');
        go.addEventListener('click', function () { shell.show('compare'); });
        row.appendChild(go);
      } else {
        var again = el('button', 'dt-btn dt-btn--small', 'Sit the paper again');
        again.type = 'button';
        again.setAttribute('data-trial-retry', '1');
        again.addEventListener('click', function () {
          /* A fresh paper from the same bank, reshuffled - not the identical
           * order, so a player who memorised positions has to read instead. */
          answers = {};
          cursor = 0;
          paper = buildPaper(CASE, State.state(), (CASE.trial && CASE.trial.total) || 10)
            .map(function (it, i) { return present(it, 97 + i * 29 + Date.now() % 100); });
          var missBox = stage.querySelector('.dt-trial-miss');
          renderQuestion();
        });
        row.appendChild(again);
      }
      var back = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Back to the case');
      back.type = 'button';
      back.addEventListener('click', function () { shell.show('suspects'); });
      row.appendChild(back);
      stage.appendChild(row);
    }

    wrap.appendChild(stage);
    mount.appendChild(wrap);
    renderQuestion();
  }

  var api = { show: show, buildPaper: buildPaper, present: present };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BRYMETrial = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
