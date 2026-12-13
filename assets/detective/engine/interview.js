/* The interview room.
 *
 * One suspect, one round, a list of questions the player chooses from. Tapping
 * a question tells the answer and saves a statement. Already-asked questions
 * stay visible but marked: the player should be able to see what they have
 * covered without having to remember it.
 *
 * ROUND 2 IS FILTERED BY WHAT THE PLAYER FOUND. A second-round question only
 * appears once the conflict it depends on has been confirmed in the comparison
 * screen - which is what makes the second interview feel like a consequence of
 * the first rather than a rerun with harder words.
 *
 * LEAVING CONSUMES THE UNLOCK. It is consumed on ENTRY, in state.consumeUnlock,
 * so a player who leaves and presses back is refused by the guard and has to
 * earn a new gate. That is deliberate: a gate that can be re-entered for free
 * is not a gate.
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

  function typeOut(node, text, done) {
    /* A short typewriter for dialogue. It respects prefers-reduced-motion by
     * appearing instantly, which is the only correct behaviour for a player
     * who has asked the OS for less motion. */
    var reduce = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || text.length > 260) { node.textContent = text; if (done) done(); return; }
    var i = 0;
    node.textContent = '';
    var t = setInterval(function () {
      i += 2;
      node.textContent = text.slice(0, i);
      if (i >= text.length) { clearInterval(t); if (done) done(); }
    }, 16);
  }

  function show(opt, shell) {
    opt = opt || {};
    var CASE = shell.caseData();
    var sus = shell.suspectById(opt.suspectId);
    if (!sus) { shell.show('suspects'); return; }

    var round = opt.round === 2 ? 2 : 1;

    /* Guard first, consume second. Asking permission and then consuming in the
     * same call would let a refused player lose their unlock for nothing. */
    if (!State.canEnter('interview', { suspectId: sus.id, round: round })) {
      shell.toast('That interview is not open.');
      shell.show('suspects');
      return;
    }
    /* Resume if already inside this exact interview; otherwise spend the
     * unlock and mark it in progress. */
    var resuming = State.state().inInterview &&
      State.state().inInterview.suspectId === sus.id &&
      State.state().inInterview.round === round;
    if (!resuming) {
      State.consumeUnlock();
      State.enterInterview(sus.id, round);
    }

    var s = State.state();
    s.stage = round === 2 ? 'second' : 'interview';
    State.save();

    var questions = (sus.interviews && sus.interviews[round === 2 ? 'second' : 'first']) || [];
    if (round === 2) {
      var found = {};
      (s.contradictions || []).forEach(function (id) { found[id] = 1; });
      questions = questions.filter(function (q) {
        var need = q.unlockedBy || [];
        if (!need.length) return true;
        return need.some(function (u) {
          if (u.indexOf('conflict:') === 0) return found[u.split(':')[1]] === 1;
          return true;      /* a statement-id trigger is always satisfiable */
        });
      });
    }

    var mount = document.getElementById('dt-root');
    clear(mount);

    var wrap = el('div', 'dt-shell');
    var head = el('div', 'dt-suspect-head');

    var avatar = el('div', 'dt-suspect-initial', (sus.initial || sus.name || '?').charAt(0));
    head.appendChild(avatar);

    var meta = el('div');
    meta.appendChild(el('h1', 'dt-screen-title', sus.name));
    meta.appendChild(el('p', 'dt-suspect-role', sus.role));
    head.appendChild(meta);
    wrap.appendChild(head);

    var statLine = el('p', 'dt-screen-lede',
      round === 2 ? 'Second interview · the questions they hoped you would not ask.'
                  : 'First interview · ask what you can.');
    wrap.appendChild(statLine);

    var list = el('div', 'dt-questions');
    var answerBox = el('div', 'dt-answer');
    var asked = {};
    State.statementsFor(sus.id, round).forEach(function (st) { asked[st.id] = 1; });

    /* One answer at a time, above the question list, so the dialogue reads like
     * a conversation and not like a form submission. */
    wrap.appendChild(answerBox);

    function ask(q) {
      if (asked[q.id]) return;
      clear(answerBox);
      var a = el('p', 'dt-answer-text');
      answerBox.appendChild(el('p', 'dt-answer-q', '“' + q.q + '”'));
      answerBox.appendChild(a);
      answerBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

      typeOut(a, q.a, function () {
        /* The statement is saved when the answer has been READ, not when the
         * question was tapped - the record should exist only once the player
         * has actually received it. */
        var saved = State.saveStatement({
          id: q.id,
          witness: sus.id,
          date: (CASE.claim && CASE.claim.date) || '',
          time: (firstTime(q.facts) || ''),
          claim: q.a,
          question: q.q,
          answer: q.a,
          source: round === 2 ? 'second' : 'first',
          round: round
        });
        asked[q.id] = 1;
        paintQuestions();
        if (!saved) shell.toast('That statement was already on record.');

        var doneNow = questions.every(function (x) { return asked[x.id]; });
        if (doneNow) showHook();
      });
    }

    function firstTime(facts) {
      if (!facts) return '';
      for (var i = 0; i < facts.length; i++) {
        if (facts[i].kind === 'time' && facts[i].value) return facts[i].value;
      }
      return '';
    }

    function paintQuestions() {
      clear(list);
      questions.forEach(function (q) {
        var done = !!asked[q.id];
        var b = el('button', 'dt-question' + (done ? ' is-done' : ''), q.q);
        b.type = 'button';
        b.setAttribute('data-q', q.id);
        if (done) b.disabled = true;
        else b.addEventListener('click', function () { ask(q); });
        list.appendChild(b);
      });
    }

    wrap.appendChild(list);
    paintQuestions();
    wrap.appendChild(answerBox);

    function showHook() {
      /* The questions STAY on screen, marked as asked. Clearing them would
       * leave the player looking at a summary with no record of what they
       * actually covered - the notebook has it, but the room should too. */
      clear(answerBox);
      var hook = el('div', 'dt-hook');
      hook.appendChild(el('p', 'dt-hook-label', 'Noted'));
      hook.appendChild(el('p', 'dt-answer-text', sus.hook || 'That is everything they will say for now.'));
      var row = el('div', 'dt-briefing-controls');

      var next = el('button', 'dt-btn dt-btn--small',
        round === 2 ? 'Back to the case' : 'Back to the suspects');
      next.type = 'button';
      next.addEventListener('click', function () {
        shell.show(round === 2 ? 'suspects' : 'suspects');
      });
      row.appendChild(next);

      var nb = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Open the notebook');
      nb.type = 'button';
      nb.addEventListener('click', function () { shell.show('notebook'); });
      row.appendChild(nb);

      hook.appendChild(row);
      answerBox.appendChild(hook);
      answerBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    /* THE NOTEBOOK IS REACHABLE FROM HERE, ALWAYS.
     *
     * It used to appear only after every question had been asked, which is the
     * one moment a player is least likely to want it: mid-interview is exactly
     * when you want to check what somebody else already said. The notebook is
     * read-only and could never let anyone skip a stage, so there is no reason
     * to withhold it.
     */
    var pad = el('div', 'dt-briefing-controls');
    var nbAlways = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Open the notebook');
    nbAlways.type = 'button';
    nbAlways.setAttribute('data-dt', 'notebook');
    nbAlways.addEventListener('click', function () {
      shell.show('notebook', { from: 'interview', fromOpts: { suspectId: sus.id, round: round } });
    });
    pad.appendChild(nbAlways);
    var back = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Leave the room');
    back.type = 'button';
    back.addEventListener('click', function () {
      State.leaveInterview();
      shell.show('suspects');
    });
    pad.appendChild(back);
    wrap.appendChild(pad);

    mount.appendChild(wrap);
  }

  var api = { show: show };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BRYMEInterview = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
