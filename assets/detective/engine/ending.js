/* THE ENDING: Otto Blackwood walks out.
 *
 * WHY THIS IS A SCREEN OF ITS OWN.
 *
 * The case used to end in a card. You named the butler, the card said "Correct",
 * printed the solution's summary in a paragraph, listed three statement ids and
 * offered Episode 2 as a line of grey text. Twenty minutes of reading, and then
 * a receipt.
 *
 * The brief is explicit about what the end is: "the voice over explains
 * everything in the end and otto blackwood was freed with images showing his
 * freedom then the next level awaits". So the ending is a sequence, not a
 * summary:
 *
 *   1. THE VERDICT.  The contradiction, in the two accounts that could not both
 *                    be true, with the culprit named underneath it.
 *   2. THE RELEASE.  Otto at the prison gate - in daylight, out of the dark the
 *                    prologue put him in - walking out with his coat over his
 *                    arm.
 *   3. THE HOUSE.    The trial the player just won, replayed as the thing that
 *                    freed him: the words that did the work.
 *   4. WHAT NEXT.    Episode 2, with a door rather than a teaser line.
 *
 * NARRATION DRIVES IT.
 *
 * The lines rendered as captions ARE the lines spoken - the same array goes to
 * VO.speak() and to the caption list, so a player with sound off reads exactly
 * what a player with sound on hears, and neither can be out of step with the
 * other. That was the defect that shipped in round 3 (a joined string handed to
 * a function that slices arrays, so it spoke one letter at a time); the array is
 * built once, here, before anything renders.
 *
 * NOTHING IN THE ENDING IS INTERACTIVE UNTIL IT IS FINISHED. A player should not
 * be able to skip past the one screen the whole case was for by tapping twice,
 * but they must be able to leave - so the only control before the last line is
 * "Skip the narration", which jumps to the finished state rather than away.
 */
(function (root) {
  'use strict';

  function stateApi() { return root.BRYMEDetectiveState; }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }

  /* THE NARRATION, AS ONE ARRAY.
   *
   * Written in the detective's voice, past tense, addressed to the player. The
   * case data's summary is used verbatim where it fits because it was written
   * for exactly this moment. */
  /* "The butler" -> "the butler"; "Sarah" stays "Sarah"; "Mr. Adeyemi" stays. */
  function speakable(name) {
    var n = String(name || 'the man who lied').trim();
    var words = n.split(/\s+/);
    if (words.length > 1 && /^(the|a|an)$/i.test(words[0])) {
      words[0] = words[0].toLowerCase();
      return words.join(' ');
    }
    return n;
  }

  /* A complete reconstruction, not just the identity of the attacker. Marcus
   * is the visitor: the original file named him as a person with study access
   * and established that the poisoned visitor survived. */
  var reconstruction = [
    'Before the attack, Mr. Marcus, a business associate of Otto Blackwood, had come to the house with a ledger. He had discovered money missing from Otto’s accounts and wanted an explanation. David Adeyemi, the butler, feared Marcus would expose what he had been doing.',
    'Otto left for a private meeting earlier than he later admitted. At the house, David arranged a tray with two glasses. During the visit he poisoned Marcus’s drink, then hid the second glass. Marcus became gravely ill, but he received emergency treatment and survived.',
    'Police investigated the attempted murder. Otto’s false claim about being at home, his secrecy about the meeting and the confused accounts of dinner helped place him under suspicion. He was convicted, while David kept quiet. Otto spent six years in prison insisting that he had not attacked Marcus.',
    'The new interviews did not prove the poisoning by themselves. They exposed questions about the tray, the missing glass and David’s movements. Investigators returned to Marcus, who described the ledger and his confrontation with David. When confronted with the renewed inquiry, David admitted what he had done.',
    'The case against Otto was reopened and his conviction was overturned. David was convicted and sent to prison. Marcus survived the poisoning and recovered; Otto returned to his wife and children. His lie about the private meeting had made the original investigation harder, but he was not the man who poisoned Marcus.'
  ];

  function buildScript(CASE, s, culpritName, tries) {
    var lines = ['The case against Otto Blackwood was built in an evening and it took six years to undo.'];
    reconstruction.forEach(function (line) { lines.push(line); });
    var sol = (CASE && CASE.solution) || {};
    if (sol.confession) { lines.push('In prison, David Adeyemi explained why he framed Otto.'); lines.push(sol.confession); }
    lines.push('Otto Blackwood walked out of that prison on a Tuesday morning with his coat over his arm.');
    lines.push('He stood in the light for a while, then returned home to the family he had been separated from for six years.');
    lines.push('Otto turned to you. Thank you, Detective. You listened when nobody else would, and you gave me my life back.');
    lines.push('The Blackwood case is closed. Another investigation awaits: the Lagos Star has vanished. The agency needs you again.');
    return lines;
  }

  function show(opt, shell) {
    opt = opt || {};
    var CASE = shell.caseData();
    var State = stateApi();
    var s = State.state();

    if (!s.accusation || !s.accusation.correct) {
      shell.toast('The case is not closed yet.');
      shell.show('suspects');
      return;
    }

    var mount = document.getElementById('dt-root');
    clear(mount);

    var culprit = shell.suspectById(s.accusation.suspectId) ||
                  shell.suspectById((CASE.solution || {}).culprit) || {};
    var tries = s.accusation.attempts || 1;
    var lines = buildScript(CASE, s, culprit.name || 'the man who lied', tries);

    var wrap = el('div', 'dt-shell dt-ending');

    /* ---- 1. the verdict ------------------------------------------------- */
    var head = el('div', 'dt-screen-head');
    head.appendChild(el('p', 'dt-kicker', 'The case closes'));
    head.appendChild(el('h1', 'dt-screen-title', 'Otto Blackwood is free.'));
    head.appendChild(el('hr', 'dt-rule'));
    wrap.appendChild(head);

    /* The contradiction that did it, drawn as two accounts that cannot both be
     * true - the same shape the comparison screen used for a discovery, so the
     * player recognises their own work at the moment it pays off. */
    var key = null;
    (CASE.conflictRules || []).forEach(function (r) {
      if (r.id === (CASE.solution || {}).keyContradiction) key = r;
    });
    if (key) {
      var verdict = el('div', 'dt-hook is-good dt-end-verdict');
      verdict.appendChild(el('p', 'dt-hook-label', key.label || 'The contradiction'));
      var pair = el('div', 'dt-reveal-pair');
      (key.compare || []).forEach(function (sid) {
        var found = null;
        (CASE.suspects || []).forEach(function (sus) {
          ['first', 'second'].forEach(function (rk) {
            ((sus.interviews && sus.interviews[rk]) || []).forEach(function (q) {
              if (q.id === sid) found = { name: sus.name, q: q };
            });
          });
        });
        if (!found) return;
        var side = el('div', 'dt-reveal-side');
        side.appendChild(el('p', 'dt-find-name', found.name));
        side.appendChild(el('p', 'dt-find-words', '\u201c' + found.q.a + '\u201d'));
        pair.appendChild(side);
      });
      verdict.appendChild(pair);
      verdict.appendChild(el('p', 'dt-reveal-explain', key.explain || ''));
      verdict.appendChild(el('p', 'dt-end-named',
        'Named: ' + (culprit.name || '') + (culprit.role ? ' \u00b7 ' + culprit.role : '')));
      wrap.appendChild(verdict);
    }

    /* Full visible account, also included in spoken narration. */
    var outcome = el('section', 'dt-story-chapter dt-end-reconstruction');
    outcome.setAttribute('data-end-reconstruction','1');
    outcome.appendChild(el('p','dt-story-chapter-kicker','THE COMPLETE STORY'));
    outcome.appendChild(el('h2','dt-story-chapter-title','What happened to Marcus?'));
    reconstruction.forEach(function (line) { outcome.appendChild(el('p','dt-story-chapter-text',line)); });
    wrap.appendChild(outcome);
    if (root.BRYMEStory) {
      var chapters = el('details', 'dt-story-archive');
      chapters.setAttribute('data-story-archive','1');
      chapters.appendChild(el('summary', null, 'Read the earlier story chapters'));
      chapters.appendChild(root.BRYMEStory.blackwood('first'));
      chapters.appendChild(root.BRYMEStory.blackwood('second'));
      wrap.appendChild(chapters);
    }

    // The fictional confession explains the motive in the culprit's words.
    var confession = el('section', 'dt-end-scene dt-end-confession');
    confession.setAttribute('data-end-confession', '1');
    var prison = el('img', 'dt-end-scene-image');
    prison.src = '/assets/detective/scenes/adeyemi-prison.webp';
    prison.alt = 'David Adeyemi alone in a prison cell.'; prison.loading = 'lazy';
    confession.appendChild(prison);
    var confessionText = el('div', 'dt-end-scene-copy');
    confessionText.appendChild(el('p', 'dt-hook-label', 'The butler’s confession'));
    confessionText.appendChild(el('p', 'dt-answer-text', '“' + ((CASE.solution || {}).confession || '') + '”'));
    confessionText.appendChild(el('p', 'dt-end-art-credit', 'Fictional scene · AI-generated illustration'));
    confession.appendChild(confessionText); wrap.appendChild(confession);

    /* ---- 2. the release ------------------------------------------------ */
    /* THE IMAGE. The portrait is Otto as the prologue showed him - in the dark,
     * under the conviction stamp. Here he is treated as free: the frame is
     * daylight, the stamp is gone, and the caption says what he is doing. If the
     * art is missing the panel still renders with his name, because an ending
     * that breaks on a 404 is worse than one without a picture. */
    /* THE ENDING IS A SEQUENCE, NOT A PAGE.
     *
     * A screenshot of the live ending during narration showed the verdict and
     * the portrait at the top, one line of narration under them, and then a
     * very long empty stretch to the "skip" button - a wall of night with a
     * paragraph stuck to the top of it. Everything was working and it looked
     * broken, because the screen had nothing to show between lines.
     *
     * So the release photograph and the house scene arrive as the narration
     * reaches them: the verdict first, then Otto at the gate when the script
     * says he walked out, then the closing lines. `is-due` is the reveal, and
     * it fires on a specific line index rather than on a timer, so it cannot
     * drift out of step with the voice. */
    var release = el('div', 'dt-end-release is-due-off');
    var RELEASE_AT = lines.findIndex(function (line) { return line.indexOf('Otto Blackwood walked out') === 0; });
    if (RELEASE_AT < 0) RELEASE_AT = 0;
    var frame = el('div', 'dt-end-frame');
    /* OTTO. Specifically Otto - not the culprit, not the currently-named
     * suspect. The first version of this screen rendered `culprit.name` next to
     * the portrait slot and a screenshot showed the butler's face under the
     * word FREE, which is the one image the whole ending must not produce. The
     * portrait is the man walking out, so it is hard-coded to him and falls
     * back to his initial rather than to anyone else's face. */
    var pic = el('img', 'dt-end-portrait');
    /* The SAME asset the prologue uses, so the face a player met in the cold
     * open is the face walking out at the end. (The full-size colour PNG beside
     * it is 2.3 MB - not a thing to put in front of a phone on a prison door.) */
    pic.src = (CASE.claim && CASE.claim.portrait) ||
              '/assets/detective/portraits/otto.webp';
    pic.alt = 'Otto Blackwood, released.';
    pic.addEventListener('error', function () {
      pic.remove();
      frame.appendChild(el('div', 'dt-end-portrait-fallback', 'O'));
    });
    frame.appendChild(pic);
    frame.appendChild(el('span', 'dt-end-datestamp', 'Tuesday \u00b7 released'));
    release.appendChild(frame);

    var cap = el('div', 'dt-end-caption');
    cap.appendChild(el('p', 'dt-end-free', 'FREE'));
    cap.appendChild(el('p', 'dt-end-sub',
      'Otto Blackwood \u00b7 convicted 9 May \u00b7 released after six years'));
    if (tries > 1) {
      cap.appendChild(el('p', 'dt-end-tries',
        'You named ' + tries + ' people before you named the right one. The case ' +
        'does not record that. It records that you were right in the end.'));
    }
    release.appendChild(cap);
    wrap.appendChild(release);
    var reunion = el('section', 'dt-end-scene dt-end-family');
    reunion.setAttribute('data-end-family', '1');
    var family = el('img', 'dt-end-scene-image');
    family.src = '/assets/detective/scenes/blackwood-reunion.webp';
    family.alt = 'Otto Blackwood is reunited with his wife and children.'; family.loading = 'lazy';
    reunion.appendChild(family);
    var familyText = el('div', 'dt-end-scene-copy');
    familyText.appendChild(el('p', 'dt-hook-label', 'Home again'));
    familyText.appendChild(el('p', 'dt-answer-text', 'Otto returns to his family after six years away.'));
    familyText.appendChild(el('p', 'dt-end-art-credit', 'Fictional scene · AI-generated illustration'));
    reunion.appendChild(familyText); wrap.appendChild(reunion);


    /* ---- 3. the narration ---------------------------------------------- */
    var narr = el('div', 'dt-end-narration');
    var list = el('ul', 'dt-briefing-lines dt-end-lines');
    lines.forEach(function (text) {
      list.appendChild(el('li', null, text));
    });
    narr.appendChild(list);
    wrap.appendChild(narr);

    var controls = el('div', 'dt-briefing-controls');
    var skip = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Skip the narration');
    skip.type = 'button';
    skip.setAttribute('data-end-skip', '1');
    controls.appendChild(skip);
    wrap.appendChild(controls);

    /* ---- 4. what next -------------------------------------------------- */
    var next = el('div', 'dt-end-next');
    next.appendChild(el('p', 'dt-hook-label', 'Case closed'));
    next.appendChild(el('p', 'dt-answer-text',
      'The Blackwood file is closed. Case 002 is unlocked on your case map.'));
    var nextRow = el('div', 'dt-briefing-controls');
    var newCase = el('a', 'dt-btn dt-btn--small', 'Continue to the case map');
    newCase.href = '/play/detective/map/';
    nextRow.appendChild(newCase);
    var meetAgain = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Meet the household again');
    meetAgain.type = 'button'; meetAgain.setAttribute('data-end-review-household','1');
    meetAgain.addEventListener('click', function () { shell.show('meet', {review:true, returnTo:'ending'}); });
    nextRow.appendChild(meetAgain);
    var again = el('button', 'dt-btn dt-btn--small', 'Play the case again');
    again.type = 'button';
    again.setAttribute('data-end-again', '1');
    again.addEventListener('click', function () {
      /* A fresh case: the save is cleared, not the page. Resetting state and
       * routing to the landing is the only clean way to start over, and it is
       * what a player means by "again". */
      if (!root.confirm('Play Blackwood again? Its saved statements and notes will be reset. Your other case and unlocked levels will stay safe.')) return;
      if (root.BRYMEProgress && !root.BRYMEProgress.markFirst()) { root.alert('This browser could not preserve your completed case. Replay was cancelled.'); return; }
      State.reset(CASE.id);
      shell.show('landing');
    });
    nextRow.appendChild(again);
    var nb = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Read the notebook');
    nb.type = 'button';
    nb.addEventListener('click', function () { shell.show('notebook', { from: 'ending' }); });
    nextRow.appendChild(nb);
    var replayVoice = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Hear the narration again');
    replayVoice.type = 'button';
    replayVoice.addEventListener('click', function () {
      if (handle) { try { handle.stop(); } catch (e) {} }
      var voice = root.BRYMEVoiceover;
      if (voice && voice.available()) handle = voice.speak(lines, { onLine: reveal });
      else shell.toast('Speech is unavailable on this device; the captions are shown above.');
    });
    nextRow.appendChild(replayVoice);
    var story = el('a', 'dt-btn dt-btn--ghost dt-btn--small', 'How detective fiction taught us to hunt for clues');
    story.href = '/writers/articles/how-detective-fiction-taught-us-to-hunt-for-clues/';
    nextRow.appendChild(story);
    var crossword = el('a', 'dt-btn dt-btn--ghost dt-btn--small', 'Meet the crossword setters');
    crossword.href = '/writers/articles/the-people-behind-the-crossword/';
    nextRow.appendChild(crossword);
    next.appendChild(nextRow);
    next.hidden = true;
    wrap.appendChild(next);

    var band = el('div');
    band.setAttribute('data-adstate', 'case-complete');
    wrap.appendChild(band);

    mount.appendChild(wrap);

    /* ---- the playback --------------------------------------------------- */
    var items = list.querySelectorAll('li');
    var handle = null;
    var finished = false;

    function reveal(i) {
      if (items[i]) items[i].classList.add('is-spoken');
      /* The photograph appears with the line that describes it. If a script is
       * ever written shorter than RELEASE_AT, the last line takes it - a reveal
       * that never fires would leave the picture out of the ending entirely. */
      if (i >= Math.min(RELEASE_AT, items.length - 1) && release.classList.contains('is-due-off')) {
        release.classList.remove('is-due-off');
        release.classList.add('is-due');
      }
    }

    function finish() {
      if (finished) return;
      finished = true;
      for (var i = 0; i < items.length; i++) reveal(i);
      release.classList.remove('is-due-off');
      release.classList.add('is-due');
      skip.remove();
      next.hidden = false;
      try { next.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {}
    }

    skip.addEventListener('click', function () {
      if (handle) { try { handle.stop(); } catch (e) {} }
      finish();
    });

    /* Sound off, or no speech engine: the captions still pace themselves, so the
     * ending reads as an ending rather than a wall of text. ~14 characters a
     * second is the same budget the briefing uses. */
    /* THE FIRST LINE IS ON SCREEN BEFORE THE VOICE STARTS.
     *
     * The caption list starts fully transparent and is revealed line by line as
     * it is spoken. With speech off - or a voice that takes a moment to load -
     * that produced several seconds of a completely blank ending below the
     * portrait, which a screenshot showed as a broken panel. The first line is
     * now painted at once; the rest still wait their turn. */
    reveal(0);

    var VO = root.BRYMEVoiceover;
    if (VO && VO.available()) {
      handle = VO.speak(lines, {
        onLine: reveal,
        onDone: finish
      });
    } else {
      var i = 0;
      (function step() {
        if (i >= lines.length) { finish(); return; }
        reveal(i++);
        handle = { stop: function () {}, _t: setTimeout(step, Math.max(1800, (lines[i - 1] || '').length * 55)) };
      })();
    }

    /* THE FUNNEL. Reaching the ending IS finishing the case; it is recorded here
     * as well as at the verdict, because a player can close the tab on the
     * narration and the funnel should still know they got there. */
    try {
      if (typeof window.gtag === 'function') {
        window.gtag('event', 'detective_case_solved',
                    { case: s.caseId || 'case-001', screen: 'ending', tries: tries });
      }
    } catch (e) {}
  }

  var api = { show: show, buildScript: buildScript };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BRYMEEnding = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
