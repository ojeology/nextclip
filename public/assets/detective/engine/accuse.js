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
    /* Kept for saves written before the lockout was removed: a stored
     * lockedUntil in the future is honoured until it expires rather than being
     * ignored, so a player mid-punishment when this deploy landed is not
     * confused by the rules changing under them. New wrong verdicts never set
     * it. */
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

    /* ============================ THE FINAL TWO
     *
     * The brief: reinvestigate the people the contradictions point at "till it
     * remains two people where you'll have to choose who did it and if you
     * choose wrong you'll go again and select the right one".
     *
     * So the accusation no longer offers all five. It offers the shortlist the
     * contradictions produced - normally two - because a screen that lets you
     * name anyone after the case has narrowed to two is a screen that has thrown
     * the narrowing away. If a save has no shortlist (or the shortlist is
     * wider than two) the field is whatever survived, and the heading says which.
     */
    var finalTwo = (s.shortlist || []).slice(0, 2);
    var pool = finalTwo.length
      ? (CASE.suspects || []).filter(function (x) { return finalTwo.indexOf(x.id) !== -1; })
      : (CASE.suspects || []);

    if (finalTwo.length) {
      var kicker = el('p', 'dt-kicker', 'Two accounts left standing');
      wrap.appendChild(kicker);
    }

    var grid = el('div', 'dt-suspects' + (pool.length === 2 ? ' dt-suspects--final' : ''));
    pool.forEach(function (sus) {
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
        var tries2 = ((s.accusation && s.accusation.attempts) || 0) + 1;
        s.accusation = {
          suspectId: id,
          correct: true,
          at: Date.now(),
          attempts: tries2,
          tried: ((s.accusation && s.accusation.tried) || []).concat([id])
        };
        s.stage = 'complete';
        State.save();

        /* THE FUNNEL EVENT THE SHELL CANNOT SEE.
         *
         * The shell records a step each time it routes to a screen. The verdict
         * is not a routing, it is a decision, so "did they finish?" is recorded
         * here as well as on the ending screen. Same consent position as every
         * other event: the site's gtag consent defaults decide whether Google
         * records it, and a missing gtag is a no-op. */
        try {
          if (typeof window.gtag === 'function') {
            window.gtag('event', 'detective_case_solved',
                        { case: s.caseId || 'case-001', screen: 'complete', tries: tries2 });
          }
        } catch (e) { /* never break a game over a counter */ }

        /* HAND OFF TO THE ENDING.
         *
         * This function used to draw the case-complete card itself: a heading, a
         * paragraph, three statement ids and a grey line about episode 2. The
         * brief asks for the verdict to be followed by Otto walking out of the
         * prison, narrated, with images - which is a sequence, not a card - so
         * that lives in ending.js and this screen's only remaining job is to
         * hand over cleanly. */
        if (root.BRYMEEnding) {
          root.BRYMEEnding.show({}, shell);
          return;
        }

        /* If the ending module is missing, say the case is closed rather than
         * rendering nothing at all. */
        w.appendChild(el('h1', 'dt-screen-title', 'The case closes.'));
        var fallback = el('div', 'dt-hook is-good');
        fallback.appendChild(el('p', 'dt-hook-label', 'Correct'));
        fallback.appendChild(el('p', 'dt-answer-text', sol.summary || ''));
        w.appendChild(fallback);

      } else {
        var hint = (sol.wrongVerdictHints || {})[id] || 'That is not where the evidence points.';
        /* NO LOCKOUT ANY MORE.
         *
         * This used to set lockedUntil two minutes into the future, so a wrong
         * name cost the player a timer before they were even allowed to look at
         * the two people again. The brief asks for the opposite: "if you choose
         * wrong you'll go again and select the right one". Choosing again is the
         * mechanic. It still means something, because the wrong verdict is
         * recorded and the reasons are given, and because the correct name is
         * only ever one of the two the contradictions produced.
         *
         * attempts is kept so the ending can be honest about how many tries it
         * took, and so a player who got it second time is not told they got it
         * first time. */
        var prior = (s.accusation && s.accusation.attempts) || 0;
        s.accusation = {
          suspectId: id,
          correct: false,
          at: Date.now(),
          attempts: prior + 1,
          tried: ((s.accusation && s.accusation.tried) || []).concat([id])
        };
        s.stage = 'accuse';
        State.save();

        w.appendChild(el('h1', 'dt-screen-title', 'That is not it.'));
        var wrong = el('div', 'dt-hook is-bad');
        wrong.appendChild(el('p', 'dt-hook-label', 'Look again'));
        wrong.appendChild(el('p', 'dt-answer-text', hint));
        w.appendChild(wrong);

        w.appendChild(el('p', 'dt-vo-note',
          'Nothing is lost. The other name is still standing, and every statement ' +
          'is still in your notebook.'));

        var buttons = el('div', 'dt-briefing-controls');
        var retry = el('button', 'dt-btn dt-btn--small', 'Choose again');
        retry.type = 'button';
        retry.setAttribute('data-accuse-retry', '1');
        retry.addEventListener('click', function () { show(opt, shell); });
        buttons.appendChild(retry);
        var nb2 = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Open the notebook');
        nb2.type = 'button';
        nb2.addEventListener('click', function () { shell.show('notebook'); });
        buttons.appendChild(nb2);
        var back = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Back to the case');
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
