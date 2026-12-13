/* The final accusation.
 *
 * Two branches, and both have to be worth playing:
 *
 *   WRONG  - say which evidence was overlooked, and put the player back in the
 *            notebook. Never a dead end, never a punishment beyond the wait the
 *            audit found already working (the two-minute cooldown).
 *   RIGHT  - explain how every clue connects, and only after the player has
 *            committed. The answer is never revealed before the commitment,
 *            because a verdict that was telegraphed is not a verdict.
 *
 * THE COOLDOWN IS THE EXISTING ONE. The audit found a persisted two-minute
 * wrong-answer wait in the old case engine and the brief says keep it only if
 * it works. It does, so it is kept - but it is stored in the case's own key
 * here, so it cannot be cleared by clearing an unrelated game.
 */
(function (root) {
  'use strict';

  var State = root.BRYMEDetectiveState;
  var COOLDOWN_MS = 2 * 60 * 1000;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }

  function cooldownLeft(s) {
    if (!s.accusation || !s.accusation.lockedUntil) return 0;
    return Math.max(0, s.accusation.lockedUntil - Date.now());
  }

  function show(opt, shell) {
    var CASE = shell.caseData();
    var s = State.state();

    if (!State.canEnter('accuse')) {
      shell.toast('There is more to do before you can accuse anyone.');
      shell.show('suspects');
      return;
    }

    var mount = document.getElementById('dt-root');
    clear(mount);

    var wrap = el('div', 'dt-shell');
    var head = el('div', 'dt-screen-head');
    head.appendChild(el('h1', 'dt-screen-title', 'Name the person responsible'));
    head.appendChild(el('p', 'dt-screen-lede',
      (CASE.accusation && CASE.accusation.intro) || ''));
    wrap.appendChild(head);

    /* An existing wrong verdict puts the screen in a waiting state until the
     * cooldown expires. It counts down in place; there is nothing to reload. */
    var locked = cooldownLeft(s);
    if (locked > 0) {
      var wait = el('div', 'dt-hook is-bad');
      wait.appendChild(el('p', 'dt-hook-label', 'Not yet'));
      var tick = el('p', 'dt-answer-text', '');
      wait.appendChild(tick);
      function paint() {
        var left = cooldownLeft(s);
        if (left <= 0) { tick.textContent = 'You may accuse again.'; show(opt, shell); return; }
        var secs = Math.ceil(left / 1000);
        tick.textContent = 'Review the notebook. You can accuse again in ' +
          Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0') + '.';
        setTimeout(paint, 1000);
      }
      paint();
      var row = el('div', 'dt-briefing-controls');
      var nb = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Open the notebook');
      nb.type = 'button';
      nb.addEventListener('click', function () { shell.show('notebook'); });
      row.appendChild(nb);
      wait.appendChild(row);
      wrap.appendChild(wait);
      mount.appendChild(wrap);
      return;
    }

    var chose = null;

    var grid = el('div', 'dt-suspects');
    (CASE.suspects || []).forEach(function (sus) {
      var b = el('button', 'dt-suspect');
      b.type = 'button';
      b.setAttribute('data-accuse', sus.id);
      /* THE SAME FACE AS EVERY OTHER SCREEN.
       *
       * The accusation listed five grey letter tiles - W, B, S, S, D - while the
       * board the player had just come from showed five engraved portraits.
       * Naming a killer off a monogram after twenty minutes of looking at a
       * person is a needless break, and it is the last screen: the one place the
       * faces should be most present.
       *
       * Falls back to the initial if a portrait is missing, so a case with no
       * art still renders. */
      var face = el('span', 'dt-suspect-initial');
      if (sus.portrait) {
        var im = el('img', 'dt-suspect-initial');
        im.src = sus.portrait;
        im.alt = '';
        im.setAttribute('aria-hidden', 'true');
        im.addEventListener('error', function () {
          im.remove();
          face.textContent = (sus.initial || sus.name || '?').charAt(0);
        });
        b.appendChild(im);
      } else {
        face.textContent = (sus.initial || sus.name || '?').charAt(0);
        b.appendChild(face);
      }
      var body = el('div', 'dt-suspect-body');
      body.appendChild(el('span', 'dt-suspect-name', sus.name));
      body.appendChild(el('span', 'dt-suspect-role', sus.role));
      b.appendChild(body);
      b.addEventListener('click', function () {
        chose = sus.id;
        grid.querySelectorAll('button').forEach(function (x) { x.classList.remove('is-picked'); });
        b.classList.add('is-picked');
        go.disabled = false;
        go.textContent = 'Accuse ' + sus.name;
      });
      grid.appendChild(b);
    });
    wrap.appendChild(grid);

    var go = el('button', 'dt-btn dt-btn--wide', 'Choose a suspect');
    go.type = 'button';
    go.disabled = true;
    go.addEventListener('click', function () { if (chose) commit(chose); });
    wrap.appendChild(go);

    mount.appendChild(wrap);

    function commit(id) {
      var sol = CASE.solution || {};
      var correct = (sol.culprit === id);
      var sus = shell.suspectById(id);

      /* Committing to an accusation is the heaviest thing the player does and it
       * made no sound - the summary simply appeared. One low tone either way, a
       * different one for each. */
      if (root.BRYMECaseSound) root.BRYMECaseSound.accusation();

      clear(mount);
      var w = el('div', 'dt-shell');

      if (correct) {
        s.accusation = { suspectId: id, correct: true, at: Date.now() };
        s.stage = 'complete';
        State.save();

        /* THE ONE FUNNEL EVENT THE SHELL CANNOT SEE.
         *
         * The shell records a step each time it routes to a screen, but the
         * case-complete summary is rendered in THIS file rather than routed
         * through it - so "did they finish?" has to be recorded here, at the
         * moment the verdict is accepted, or the funnel simply ends at the
         * accusation and 100% of accusers look like drop-offs.
         *
         * Same consent position as every other event: the site's gtag consent
         * defaults decide whether Google records it. A missing gtag is a no-op. */
        try {
          if (typeof window.gtag === 'function') {
            window.gtag('event', 'detective_case_solved',
                        { case: s.caseId || 'case-001', screen: 'complete' });
          }
        } catch (e) { /* never break a game over a counter */ }

        w.appendChild(el('h1', 'dt-screen-title', 'The case closes.'));
        var body = el('div', 'dt-hook is-good');
        body.appendChild(el('p', 'dt-hook-label', 'Correct'));
        body.appendChild(el('p', 'dt-answer-text', sol.summary || ''));
        w.appendChild(body);

        var evidence = el('div', 'dt-nb-section');
        evidence.appendChild(el('h2', 'dt-nb-h', 'The evidence that proved it'));
        (sol.evidence || []).forEach(function (sid) {
          var rec = State.state().statements[sid];
          if (!rec) return;
          var blk = el('div', 'dt-stmt');
          blk.appendChild(el('p', 'dt-stmt-a', '“' + rec.answer + '”'));
          blk.appendChild(el('p', 'dt-stmt-meta', 'Statement ' + sid));
          evidence.appendChild(blk);
        });
        w.appendChild(evidence);

        var stats = el('div', 'dt-nb-section');
        stats.appendChild(el('h2', 'dt-nb-h', 'Case complete'));
        var count = State.allStatements().length;
        var cmps = (s.comparisons || []).length;
        stats.appendChild(el('p', 'dt-answer-text',
          count + ' statements gathered · ' + cmps + ' contradiction' +
          (cmps === 1 ? '' : 's') + ' confirmed.'));
        w.appendChild(stats);

        var teaser = el('div', 'dt-hook');
        teaser.appendChild(el('p', 'dt-hook-label', 'Next'));
        teaser.appendChild(el('p', 'dt-answer-text',
          'Episode 2 is on its way. Somewhere in this case is a name you have not heard yet.'));
        w.appendChild(teaser);

        /* Ads are allowed on the case-complete screen. The band is injected by
         * the site's own ad code, not drawn here. */
        var band = el('div');
        band.setAttribute('data-adstate', 'case-complete');
        w.appendChild(band);

      } else {
        var hint = (sol.wrongVerdictHints || {})[id] || 'That is not where the evidence points.';
        s.accusation = {
          suspectId: id,
          correct: false,
          at: Date.now(),
          lockedUntil: Date.now() + COOLDOWN_MS
        };
        s.stage = 'accuse';
        State.save();

        w.appendChild(el('h1', 'dt-screen-title', 'That is not it.'));
        var wrong = el('div', 'dt-hook is-bad');
        wrong.appendChild(el('p', 'dt-hook-label', 'Look again'));
        wrong.appendChild(el('p', 'dt-answer-text', hint));
        w.appendChild(wrong);

        w.appendChild(el('p', 'dt-vo-note',
          'Nothing is lost. Every statement is still in your notebook, and the case is still open.'));

        var buttons = el('div', 'dt-briefing-controls');
        var nb2 = el('button', 'dt-btn dt-btn--small', 'Open the notebook');
        nb2.type = 'button';
        nb2.addEventListener('click', function () { shell.show('notebook'); });
        buttons.appendChild(nb2);
        var back = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Back to the suspects');
        back.type = 'button';
        back.addEventListener('click', function () { shell.show('suspects'); });
        buttons.appendChild(back);
        w.appendChild(buttons);
      }

      mount.appendChild(w);
    }
  }

  var api = { show: show, COOLDOWN_MS: COOLDOWN_MS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BRYMEAccuse = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
