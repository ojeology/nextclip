/* Word Detective — the timed hidden-word guessing engine, ported as a MECHANIC.
 *
 * PORTED, NOT REDESIGNED. The original (assets/play-detective.js) works like
 * this, and so does this:
 *
 *   a level has one answer, three clues and an attempt budget
 *   clue 1 is shown at once; further clues are revealed on a timer and cost
 *   the player nothing but time
 *   a wrong guess burns an attempt and shows how close they were
 *   the round ends when the answer is typed or the attempts run out
 *
 * What changes is only the entry point: it is handed a word and its clues and
 * a container, and returns a verdict. It has never heard of Otto Blackwood.
 *
 * THE WORD SOURCE IS THE CALLER'S PROBLEM, AND THAT IS THE POINT. The lab
 * builds its pool from the words attached to statements the player actually
 * collected. This engine will happily analyse any word it is given; it cannot
 * reach for an unrelated one, because it has no word list of its own.
 */
(function (root) {
  'use strict';

  var CLUE_WAIT_MS = 9000;   /* same cadence as the original */

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }

  /* closeness: a hint about HOW WRONG, never the answer. Same shape as the
   * original's feedback, which told the player whether the word was close in
   * length or not at all. */
  function closeness(guess, answer) {
    if (!guess) return '';
    var g = guess.toLowerCase(), a = answer.toLowerCase();
    if (g === a) return '';
    if (a.indexOf(g) === 0) return 'You have the opening.';
    if (Math.abs(g.length - a.length) === 0) return 'Right length.';
    if (Math.abs(g.length - a.length) <= 2) return 'Nearly the right length.';
    return 'Not that one.';
  }

  /* mount(container, opts) → Promise<{passed, score, details}>
   *
   * opts.challenge = { answer, clues:[], meaning, synonym, attempts }
   * opts.statement = the statement this word came from, for context
   */
  function mount(container, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var ch = opts.challenge;
      if (!ch || !ch.answer) {
        container.appendChild(el('p', 'dt-empty', 'No challenge was supplied.'));
        resolve({ passed: false, score: 0, details: { reason: 'no-challenge' } });
        return;
      }

      var answer = String(ch.answer).toLowerCase();
      var clues = (ch.clues && ch.clues.length) ? ch.clues.slice() : ['Another word for “' + answer + '”.'];
      var attempts = typeof ch.attempts === 'number' ? ch.attempts : 3;
      var used = 0;
      var cluesShown = 1;
      var clueTimer = null;
      var done = false;

      var root = el('div', 'dt-lab-challenge');

      /* The statement this word came from, so the player is analysing a thing
       * somebody actually said rather than an abstract vocabulary item. */
      if (opts.statement) {
        var quote = el('blockquote', 'dt-lab-quote');
        quote.appendChild(el('p', 'dt-stmt-a', '“' + opts.statement.answer + '”'));
        quote.appendChild(el('p', 'dt-stmt-meta', '— ' + (opts.statement.witnessName || 'a witness')));
        root.appendChild(quote);
      }

      var head = el('div', 'dt-briefing-head');
      var clockEl = el('span', 'dt-briefing-label', attempts + ' attempts');
      head.appendChild(clockEl);
      head.appendChild(el('span', 'dt-briefing-label', answer.length + ' letters'));
      root.appendChild(head);

      var clueList = el('ul', 'dt-lab-clues');
      root.appendChild(clueList);

      var inputRow = el('div', 'dt-inputrow');
      var input = el('input', 'dt-input');
      input.type = 'text';
      input.setAttribute('autocomplete', 'off');
      input.setAttribute('autocapitalize', 'none');
      input.setAttribute('autocorrect', 'off');
      input.setAttribute('spellcheck', 'false');
      input.setAttribute('enterkeyhint', 'go');
      input.setAttribute('aria-label', 'Type the word');
      var submit = el('button', 'dt-btn dt-btn--small', 'Enter');
      submit.type = 'button';
      inputRow.appendChild(input);
      inputRow.appendChild(submit);
      root.appendChild(inputRow);

      var feedback = el('p', 'dt-gate-feedback', '');
      root.appendChild(feedback);

      container.appendChild(root);

      function paintClues() {
        clear(clueList);
        for (var i = 0; i < cluesShown && i < clues.length; i++) {
          clueList.appendChild(el('li', null, clues[i]));
        }
      }

      /* The timer only runs while the player has not finished. Every exit path
       * clears it: a timer that outlives the challenge would reveal a clue
       * over whatever screen came next. */
      function armTimer() {
        if (done || cluesShown >= clues.length) return;
        clearTimeout(clueTimer);
        clueTimer = setTimeout(function () {
          if (done) return;
          cluesShown += 1;
          paintClues();
          feedback.textContent = 'Another clue.';
          armTimer();
        }, CLUE_WAIT_MS);
      }

      function teardown() {
        done = true;
        clearTimeout(clueTimer);
      }

      function end(passed, reason) {
        if (done) return;
        teardown();
        resolve({
          passed: passed,
          score: passed ? Math.max(1, attempts - used) : 0,
          details: {
            answer: answer,
            attemptsUsed: used,
            cluesShown: cluesShown,
            reason: reason || (passed ? 'solved' : 'exhausted')
          }
        });
      }

      function guess(raw) {
        if (done) return;
        var g = String(raw || '').trim().toLowerCase();
        if (!g) return;
        if (g === answer) {
          input.disabled = true;
          submit.disabled = true;
          feedback.textContent = 'That is the word.';
          clear(clueList);
          clueList.appendChild(el('li', null, '“' + ch.answer + '” — ' +
            (ch.meaning || ch.synonym || 'you had it.')));
          end(true);
          return;
        }
        used += 1;
        clockEl.textContent = Math.max(0, attempts - used) + ' attempts';
        feedback.textContent = '“' + g + '”. ' + closeness(g, answer);
        input.value = '';
        if (used >= attempts) {
          input.disabled = true;
          submit.disabled = true;
          /* A failed challenge NEVER erases anything: the statement above stays
           * on the screen, and the lab replaces the word with another one. */
          feedback.textContent = 'Out of attempts. The word was “' + ch.answer + '”.';
          end(false, 'exhausted');
        }
      }

      submit.addEventListener('click', function () { guess(input.value); });
      input.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); guess(input.value); }
      });

      paintClues();
      armTimer();
      input.focus();
    });
  }

  var api = { mount: mount, closeness: closeness, CLUE_WAIT_MS: CLUE_WAIT_MS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BRYMEDetectiveLab = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
