/* Vocabulary Clash — ported as a MECHANIC.
 *
 * This is the existing engine's rules, not a competing rewrite of them:
 *
 *   10 questions, 4 options, pass at 8 (ceil(10 * 0.8), same PASS_FRACTION)
 *   no duplicate question inside one attempt
 *   answer positions shuffled on every draw
 *   a failed attempt draws a FRESH set, never the same ten again
 *   recently-served questions are avoided while the pool allows it
 *   questions ordered easy to hard
 *
 * What is different is the ENTRY POINT. The old file was a page-level IIFE
 * that hunted for #pl-clash at load and owned the whole document. This one is
 * handed a container and returns a verdict. That difference is the whole
 * rebuild: it is what lets a gate open inside the interview scene instead of
 * navigating the player to /play/vocabulary-clash/ and back.
 *
 * IT KNOWS NOTHING ABOUT THE STORY. It is given a bank and a container. It has
 * never heard of Otto Blackwood, and a second case needs no change here.
 */
(function (root) {
  'use strict';

  var QUESTIONS_PER_ROUND = 10;
  var OPTIONS_PER_QUESTION = 4;
  var PASS_FRACTION = 0.8;

  function passMark(total) { return Math.ceil(total * PASS_FRACTION); }

  /* ------------------------------------------------------------- shuffling */

  /* Fisher-Yates on a copy. The copy matters: the bank is shared state and a
   * shuffle that mutated it in place would reorder every later attempt. */
  function shuffled(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function valid(q) {
    return q && Array.isArray(q.options) && q.options.length >= 2 &&
      typeof q.correct === 'number' && q.correct >= 0 &&
      q.correct < q.options.length && (q.prompt || '').trim();
  }

  /* A question is USABLE only if it has at least four options once prepared.
   * The brief fixes four options per question; a three-option question is not
   * made to four by padding it with nothing. */
  function fourOptions(q) {
    if (!valid(q)) return null;
    if (q.options.length !== OPTIONS_PER_QUESTION) return null;
    /* Shuffle the option ORDER and carry `correct` with it. */
    var pairs = q.options.map(function (text, i) { return { text: text, right: i === q.correct }; });
    pairs = shuffled(pairs);
    var options = [], correct = 0;
    pairs.forEach(function (p, i) { options.push(p.text); if (p.right) correct = i; });
    return {
      id: q.id !== undefined ? String(q.id) : (q.prompt || '').slice(0, 40),
      prompt: q.prompt,
      options: options,
      correct: correct,
      why: q.why || '',
      difficulty: q.difficulty || 1,
      kind: q.kind || 'meaning'
    };
  }

  /* ------------------------------------------------------------- the draw */

  /* drawRound(bank, n, recentIds)
   *
   * Never repeats inside one attempt; avoids anything in recentIds while the
   * pool is big enough to do so; orders easy to hard. */
  function drawRound(bank, n, recentIds) {
    var recent = {};
    (recentIds || []).forEach(function (id) { recent[id] = 1; });

    var usable = [];
    for (var i = 0; i < bank.length; i++) {
      var q = fourOptions(bank[i]);
      if (q) usable.push(q);
    }
    if (usable.length < n) n = usable.length;

    var fresh = usable.filter(function (q) { return !recent[q.id]; });
    var pickFrom = fresh.length >= n ? fresh : usable;
    var drawn = shuffled(pickFrom).slice(0, n);
    drawn.sort(function (a, b) { return a.difficulty - b.difficulty; });
    return drawn;
  }

  /* --------------------------------------------------------------- render */

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }

  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }

  /* mount(container, opts) → Promise<{passed, score, details}>
   *
   * opts.bank        array of questions
   * opts.onExit()    called when the player gives up or finishes
   * opts.attempt     attempt number, for the heading
   */
  function mount(container, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var bank = opts.bank || [];
      var attempt = opts.attempt || 1;
      var recent = opts.recentIds || [];
      var questions = drawRound(bank, QUESTIONS_PER_ROUND, recent);
      var idx = 0;
      var score = 0;
      var mark = passMark(questions.length);
      var resolved = false;

      function finish(passed, note) {
        if (resolved) return;
        resolved = true;
        var details = {
          total: questions.length,
          correct: score,
          mark: mark,
          attempt: attempt,
          ids: questions.map(function (q) { return q.id; }),
          note: note || ''
        };
        clear(container);
        var done = el('div', 'dt-gate-body');
        var title = el('p', 'dt-overlay-title',
          passed ? 'You have their attention.' : 'Not this time.');
        done.appendChild(title);
        var sub = el('p', 'dt-overlay-sub',
          'You answered ' + score + ' of ' + questions.length + '. ' +
          (passed ? 'The interview is open.' : 'You need ' + mark + ' to pass.'));
        done.appendChild(sub);

        var row = el('div', 'dt-briefing-controls');
        var back = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Back to suspects');
        back.type = 'button';
        back.addEventListener('click', function () { if (opts.onExit) opts.onExit(); });
        row.appendChild(back);
        if (!passed) {
          var retry = el('button', 'dt-btn dt-btn--small', 'Try a new set');
          retry.type = 'button';
          retry.addEventListener('click', function () {
            /* A FRESH DRAW, not the same ten again. recentIds carries what was
             * just asked so the retry genuinely differs. */
            mount(container, {
              bank: bank,
              attempt: attempt + 1,
              recentIds: recent.concat(details.ids),
              onExit: opts.onExit
            }).then(resolve);
          });
          row.appendChild(retry);
        }
        done.appendChild(row);
        container.appendChild(done);
        resolve({ passed: passed, score: score, details: details });
      }

      function renderQuestion() {
        clear(container);
        if (idx >= questions.length) { finish(score >= mark, 'complete'); return; }
        var q = questions[idx];

        var head = el('div', 'dt-briefing-head');
        head.appendChild(el('span', 'dt-briefing-label',
          'Question ' + (idx + 1) + ' of ' + questions.length + ' · score ' + score));
        head.appendChild(el('span', 'dt-briefing-label', 'Pass ' + mark));
        container.appendChild(head);

        var bar = el('div', 'dt-gate-progress');
        var fill = el('i');
        fill.style.width = Math.round((idx / questions.length) * 100) + '%';
        bar.appendChild(fill);
        container.appendChild(bar);

        var prompt = el('p', 'dt-gate-prompt', q.prompt);
        container.appendChild(prompt);

        var list = el('div', 'dt-gate-options');
        var buttons = [];
        q.options.forEach(function (text, i) {
          var b = el('button', 'dt-option', text);
          b.type = 'button';
          b.setAttribute('data-i', String(i));
          b.addEventListener('click', function () { choose(i, buttons, q); });
          buttons.push(b);
          list.appendChild(b);
        });
        container.appendChild(list);
      }

      function choose(i, buttons, q) {
        /* One answer per question: the handler is replaced by disabling, not by
         * a flag that could be raced by a double tap. */
        buttons.forEach(function (b) { b.disabled = true; });
        var right = i === q.correct;
        if (right) score += 1;
        buttons[q.correct].classList.add('is-right');
        if (!right) buttons[i].classList.add('is-wrong');

        var fb = el('div', 'dt-feedback ' + (right ? 'is-right' : 'is-wrong'));
        fb.appendChild(el('p', 'dt-feedback-h', right ? 'Correct' : 'Not quite'));
        if (q.why) fb.appendChild(el('p', 'dt-feedback-why', q.why));
        var next = el('button', 'dt-btn dt-btn--small',
          idx + 1 >= questions.length ? 'See result' : 'Next question');
        next.type = 'button';
        next.addEventListener('click', function () { idx += 1; renderQuestion(); });
        fb.appendChild(next);
        container.appendChild(fb);
        next.focus();
      }

      if (!questions.length) {
        container.appendChild(el('p', 'dt-empty', 'The question bank did not load.'));
        resolve({ passed: false, score: 0, details: { total: 0, reason: 'no-questions' } });
        return;
      }
      renderQuestion();
    });
  }

  var api = {
    mount: mount,
    drawRound: drawRound,
    passMark: passMark,
    QUESTIONS_PER_ROUND: QUESTIONS_PER_ROUND,
    PASS_FRACTION: PASS_FRACTION
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BRYMEClash = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
