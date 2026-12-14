/* BRYME Detective Games — the shell.
 *
 * One page, one entrance, and a router that asks the guard before it shows
 * anything. Every screen in the product is reachable from here, and nothing is
 * reachable without permission (engine/state.js canEnter).
 *
 * This file owns three things and nothing else:
 *   1. the landing and the voiced briefing
 *   2. suspect selection
 *   3. the router that mounts the other screens
 *
 * The mechanics are NOT here. A gate is mounted by engine/gate.js, which is the
 * only module that talks to Vocabulary Clash or Word Connect. Keeping the story
 * out of the mechanics is the architecture, not a style preference: it is what
 * lets a second case ship as a JSON file.
 */
(function (root) {
  'use strict';

  var State = root.BRYMEDetectiveState;
  var VO = root.BRYMEVoiceover;

  var el = root.document;
  if (!el || !State) return;

  var CASE = null;
  var mount = null;
  var toastTimer = null;
  var briefingHandle = null;

  /* ------------------------------------------------------------------ util -- */

  function $(sel, ctx) { return (ctx || el).querySelector(sel); }

  function node(tag, cls, text) {
    var n = el.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }

  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }

  function toast(msg) {
    var t = $('#dt-toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('is-up');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('is-up'); }, 2600);
  }

  function suspectById(id) {
    var list = (CASE && CASE.suspects) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  /* A player who lands with a half-finished case goes back to where they were
   * rather than to the landing. The stage is the resume pointer; the guard
   * decides whether it is still legal. */
  /* WHICH SCREEN DO WE OPEN ON.
   *
   * Two things compete: the link the player arrived on, and the progress they
   * left behind. Both used to be resolved as "progress wins, always", which
   * meant every address on the site - a shared link, a browser bookmark, the
   * back button after a refresh - landed on the suspect board no matter what it
   * said. Every hash a player can produce was either ignored or a lie.
   *
   * The order is now: the address if it is a place they are allowed to be, and
   * the saved stage otherwise. The guard is NOT relaxed to make this work -
   * `#/lab` for a player who has not finished round one still falls through to
   * the board, because a URL is a request, not a key. */
  function screenFromHash() {
    var h = String((root.location && root.location.hash) || '');
    var m = /^#\/?([a-z-]+)/.exec(h);
    if (!m) return null;
    var name = m[1];
    if (name === 'landing' || name === 'otto' || name === 'meet' || name === 'briefing' ||
        name === 'suspects' || name === 'interview' || name === 'notebook' ||
        name === 'evidence' || name === 'lab' || name === 'trial' ||
        name === 'compare' || name === 'accuse' || name === 'ending') return name;
    return null;
  }

  function resumeStage() {
    var s = State.state();
    var asked = screenFromHash();

    /* `#/landing` IS NOT A REQUEST TO GO BACK TO THE START.
     *
     * show() writes the hash of every screen it renders, so a player who was
     * last on the landing reloads with `#/landing` in the address bar. Honouring
     * that literally pins them to the landing forever: the guard always allows
     * it, so the hash wins on every boot and progress is never resumed. The
     * landing is the absence of a request, not a destination - so it is dropped
     * here and the saved stage decides, exactly as it did before deep links were
     * wired up. An explicit `#/suspects`, `#/evidence` and so on still wins. */
    if (asked === 'landing') asked = null;

    if (asked && canShow(asked)) return asked;
    if (!s.introSeen) return 'landing';
    /* A CLOSED CASE REOPENS ON ITS ENDING.
     *
     * Once the verdict is in, the case is over - sending the player back to a
     * board of interviews they have already taken is asking them to wander
     * around a finished game. They get the ending again, which is where the
     * "episode 2" door lives. */
    if (s.accusation && s.accusation.correct) return 'ending';
    if (s.accusation) return 'suspects';
    if (canShow('accuse')) return s.stage === 'accuse' ? 'accuse' : 'suspects';
    if (s.stage === 'second') return 'suspects';
    return 'suspects';
  }

  function canShow(screen, opt) {
    return State.canEnter(screen, opt || {});
  }

  /* ---------------------------------------------------------------- landing -- */

  function renderLanding() {
    var s = State.state();
    var returning = !!s.introSeen;
    var wrap = node('div', 'dt-shell');
    var hero = node('div', 'dt-hero');

    hero.appendChild(node('p', 'dt-kicker', 'Episode 1 · The Blackwood Case'));
    var h1 = node('h1', 'dt-title', 'BRYME Detective Games');
    hero.appendChild(h1);
    hero.appendChild(node('p', 'dt-subtitle', 'The Blackwood Case'));
    hero.appendChild(node('hr', 'dt-rule'));

    var pitch = node('p', 'dt-pitch');
    pitch.appendChild(node('strong', null, 'Think beyond the obvious.'));
    pitch.appendChild(el.createTextNode(' Every statement matters. Every clue tells a story.'));
    hero.appendChild(pitch);

    if (returning) {
      var acts = node('div', 'dt-actions');
      var go = node('button', 'dt-btn dt-btn--wide', 'Go to the suspects');
      go.type = 'button';
      go.addEventListener('click', function () { show('suspects'); });
      var replay = node('button', 'dt-btn dt-btn--ghost dt-btn--wide', 'Replay briefing');
      replay.type = 'button';
      replay.addEventListener('click', function () { show('briefing'); });
      acts.appendChild(go);
      acts.appendChild(replay);
      hero.appendChild(acts);
    } else {
      var enter = node('button', 'dt-btn dt-btn--wide', 'Enter the agency');
      enter.type = 'button';
      enter.setAttribute('data-dt', 'enter');
      enter.addEventListener('click', function () {
        /* THE TAP IS THE USER GESTURE. Mobile browsers refuse to speak before
         * one, so the household starts - and speaks - inside this handler and
         * nowhere else. */
        show('otto');
      });
      var actsWrap = node('div', 'dt-actions');
      actsWrap.appendChild(enter);
      hero.appendChild(actsWrap);
    }

    wrap.appendChild(hero);

    /* THE CAST, ON THE LANDING.
     *
     * Five names and five one-line hooks, straight from the case file. This is
     * the page's argument: it is not a word game that happens to have a story,
     * it is a case with five specific people in it. Without them the landing was
     * a headline, a button and a paragraph - which is what it looked like, and
     * what "images and all are still missing" meant.
     *
     * They are NOT buttons here. The suspects screen is where you choose who to
     * question; the landing is where you find out there is anyone to choose.
     * Tappable cards would let a player skip the briefing, which is the one
     * thing the gate exists to prevent. */
    if (CASE.suspects && CASE.suspects.length) {
      var cast = node('div', 'dt-cast');
      cast.appendChild(node('h2', 'dt-cast-h', 'The household'));
      var grid = node('div', 'dt-cast-grid');
      CASE.suspects.forEach(function (sus) {
        var card = node('div', 'dt-cast-card');
        card.setAttribute('data-cast', sus.id);
        card.appendChild(portrait(sus, 'dt-cast-face'));
        var who = node('span', 'dt-cast-who');
        who.appendChild(node('span', 'dt-cast-name', sus.name));
        who.appendChild(node('span', 'dt-cast-role', sus.role));
        card.appendChild(who);
        var hook = sus.hook || '';
        if (hook) card.appendChild(node('p', 'dt-cast-hook', hook));
        grid.appendChild(card);
      });
      cast.appendChild(grid);
      wrap.appendChild(cast);
    }

    return wrap;
  }

  /* --------------------------------------------------------------- briefing -- */

  function renderBriefing() {
    var wrap = node('div', 'dt-shell');
    var head = node('div', 'dt-hero');
    head.appendChild(node('p', 'dt-kicker', 'The briefing'));
    head.appendChild(node('h1', 'dt-title', 'Before you begin'));
    head.appendChild(node('hr', 'dt-rule'));
    wrap.appendChild(head);

    var panel = node('div', 'dt-briefing');
    var headRow = node('div', 'dt-briefing-head');
    headRow.appendChild(node('span', 'dt-briefing-label', 'Spoken briefing'));

    var muteBtn = node('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Briefing sound on');
    muteBtn.type = 'button';
    /* Named for the BRIEFING, not for the site: the HUD already has a "Sound
     * on" control for game audio, and two identically labelled buttons on one
     * screen is a coin toss for the player. */
    muteBtn.setAttribute('data-dt', 'briefing-mute');
    muteBtn.setAttribute('aria-pressed', 'false');
    headRow.appendChild(muteBtn);
    panel.appendChild(headRow);

    /* THE HOUSEHOLD, WHILE YOU ARE TOLD ABOUT IT.
     *
     * The briefing names five people and, until now, showed none of them - a
     * player heard "his wife, his butler, a household employee, his son and his
     * daughter" while looking at text. A row of faces here means the five are
     * established before the suspect board asks the player to choose between
     * them, and it costs one row of small images that are already in cache from
     * the landing in the returning-player case.
     *
     * Purely decorative: the names are in the spoken line and the caption, so
     * the faces carry aria-hidden rather than repeating five alts. */
    if (CASE.suspects && CASE.suspects.length) {
      var strip = node('div', 'dt-briefing-cast');
      strip.setAttribute('aria-hidden', 'true');
      CASE.suspects.forEach(function (sus) {
        strip.appendChild(portrait(sus, 'dt-briefing-face'));
      });
      panel.appendChild(strip);
    }

    var list = node('ul', 'dt-briefing-lines');
    panel.appendChild(list);

    var controls = node('div', 'dt-briefing-controls');
    var skip = node('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Skip briefing');
    skip.type = 'button';
    skip.setAttribute('data-dt', 'skip');
    var startBtn = node('button', 'dt-btn dt-btn--small', 'Start your first investigation');
    startBtn.type = 'button';
    startBtn.setAttribute('data-dt', 'start');
    startBtn.disabled = true;
    startBtn.addEventListener('click', beginInvestigation);
    controls.appendChild(skip);
    controls.appendChild(startBtn);
    panel.appendChild(controls);

    var note = node('p', 'dt-vo-note', '');
    panel.appendChild(note);
    wrap.appendChild(panel);

    var lines = (CASE.briefing || []);
    var spoken = 0;

    /* Build the caption list up front, hidden. A line is revealed when it is
     * spoken, so the caption always matches the voice - the failure mode of
     * the old recorded clips was that the two could disagree. */
    lines.forEach(function (text) {
      var li = node('li', null, text);
      list.appendChild(li);
    });

    function reveal(i) {
      var li = list.children[i];
      if (li) li.classList.add('is-spoken');
      spoken = Math.max(spoken, i + 1);
    }

    function finishBriefing() {
      for (var i = 0; i < lines.length; i++) reveal(i);
      startBtn.disabled = false;
      skip.textContent = 'Skip briefing';
    }

    function play() {
      if (briefingHandle) briefingHandle.stop();
      if (muteBtn.getAttribute('aria-pressed') === 'true') {
        /* Muted: reveal on a timer so the briefing still paces itself. */
        var i = 0;
        (function step() {
          if (i >= lines.length) { finishBriefing(); return; }
          reveal(i++);
          briefingHandle = { stop: function () {} , _t: setTimeout(step, 2200) };
        })();
        return;
      }
      briefingHandle = VO.speak(lines, {
        onLine: reveal,
        onDone: finishBriefing
      });
    }

    muteBtn.addEventListener('click', function () {
      var muted = muteBtn.getAttribute('aria-pressed') === 'true';
      muteBtn.setAttribute('aria-pressed', muted ? 'false' : 'true');
      muteBtn.textContent = muted ? 'Briefing sound on' : 'Briefing sound off';
      if (briefingHandle) { try { briefingHandle.stop(); } catch (e) {} }
      VO.stopAll();
      play();
    });

    skip.addEventListener('click', function () {
      if (briefingHandle) { try { briefingHandle.stop(); } catch (e) {} }
      VO.stopAll();
      finishBriefing();
    });

    /* Start it. The click that got us here is the gesture; this runs in the
     * same frame chain, which is what makes it legal on iOS. */
    play();

    if (!VO.available()) {
      note.textContent = 'Your browser has no speech support, so the briefing is shown as captions.';
      muteBtn.classList.add('dt-hide');
    } else {
      note.textContent = 'You can skip the briefing or turn sound off at any time.';
    }

    return wrap;
  }

  function beginInvestigation() {
    var s = State.state();
    if (!s.introSeen) {
      s.introSeen = true;
      s.stage = 'suspects';
      var ids = [];
      (CASE.suspects || []).forEach(function (x) { ids.push(x.id); });
      s.suspectsActive = ids;
      State.save();
    }
    VO.stopAll();
    show('suspects');
  }

  /* --------------------------------------------------------------- suspects -- */

  /* WHICH ROUND A SUSPECT IS AT.
   *
   * This used to be hardcoded to 1 on every card, so after the player narrowed
   * the field and earned a second interview, tapping a shortlisted suspect
   * started their FIRST interview again - spending a gate to be told what they
   * already knew. The round is now derived from the case state: once the
   * player has narrowed the field, a shortlisted suspect gets their second
   * interview, and one whose second round is already complete gets none.
   */
  function roundFor(sus) {
    var s = State.state();
    var inShortlist = (s.shortlist || []).indexOf(sus.id) !== -1;
    if (!inShortlist) return 1;
    var firstDone = State.statementsFor(sus.id, 1).length > 0;
    var secondDone = State.statementsFor(sus.id, 2).length > 0;
    if (firstDone && !secondDone) return 2;
    /* A second interview with every reachable question already answered is
     * done; the card shows as complete rather than opening an empty room. */
    var secondQs = (sus.interviews && sus.interviews.second) || [];
    if (secondDone && secondQs.length && secondDone >= secondQs.length) return 0;
    return secondDone ? 2 : 1;
  }

  /* A FACE, OR AN HONEST STAND-IN.
   *
   * Every suspect has a portrait. If the file is ever missing the card must not
   * collapse or show a broken-image glyph, so the fallback is the initial in the
   * brass ring the cards used before there were portraits - the same object,
   * not a different idea. loading="lazy" because the landing shows five of these
   * below the fold and the case screen can show more.
   */
  function portrait(sus, cls) {
    var face = sus.portrait ? node('img', cls + ' dt-face') : node('span', cls + ' dt-face');
    if (sus.portrait) {
      face.src = sus.portrait;
      face.alt = '';
      face.width = 200;
      face.height = 200;
      face.loading = 'lazy';
      face.decoding = 'async';
      face.addEventListener('error', function () {
        /* The promise above, kept: swap in the ring rather than show a hole. */
        var ring = node('span', cls + ' dt-face');
        ring.setAttribute('aria-hidden', 'true');
        ring.textContent = (sus.initial || sus.name || '?').charAt(0);
        if (face.parentNode) face.parentNode.replaceChild(ring, face);
      });
    } else {
      face.setAttribute('aria-hidden', 'true');
      face.textContent = (sus.initial || sus.name || '?').charAt(0);
    }
    return face;
  }

  /* How many first-round statements exist in the case - the denominator for
   * "12 of 17 are in". */
  function totalFirstStatements() {
    var n = 0;
    (CASE.suspects || []).forEach(function (sus) {
      n += ((sus.interviews && sus.interviews.first) || []).length;
    });
    return n;
  }

  function renderSuspects() {
    var s = State.state();
    var wrap = node('div', 'dt-shell');

    var head = node('div', 'dt-screen-head');
    head.appendChild(node('h1', 'dt-screen-title', 'Who do you want to question?'));
    var lede = node('p', 'dt-screen-lede',
      'Each of them will test you before they talk. Pass, and the interview is yours.');
    head.appendChild(lede);
    wrap.appendChild(head);

    var list = node('div', 'dt-suspects');
    (CASE.suspects || []).forEach(function (sus) {
      var round = roundFor(sus);
      var first = State.statementsFor(sus.id, 1);
      var second = State.statementsFor(sus.id, 2);
      var total = (sus.interviews && sus.interviews.first ? sus.interviews.first.length : 0);
      var done = first.length >= total && total > 0;

      var card = node('button', 'dt-suspect');
      card.type = 'button';
      card.setAttribute('data-suspect', sus.id);

      card.appendChild(portrait(sus, 'dt-suspect-initial'));
      /* A DIV, NOT A BARE SPAN. The name and role inside it are block-level, and
       * a <span> parent makes them inline - so "The butler" and "MR. DAVID
       * ADEYEMI" ran together on one line, and on a narrow phone the role
       * wrapped awkwardly around the name. The class also gives the column a
       * min-width of 0 so a long name shrinks instead of pushing the card wide. */
      var body = node('div', 'dt-suspect-body');
      body.appendChild(node('span', 'dt-suspect-name', sus.name));
      body.appendChild(node('span', 'dt-suspect-role', sus.role));

      var meta = node('span', 'dt-suspect-meta');
      var label;
      if (round === 2) {
        label = 'Shortlisted · second interview' + (second.length ? ' (' + second.length + ' taken)' : '');
      } else if (done) {
        label = 'All statements taken';
      } else {
        label = first.length + ' of ' + total + ' statements';
      }
      meta.appendChild(node('span', 'dt-chip' + (done && round !== 2 ? ' dt-chip--done' : ''),
        label));

      if (round > 0) {
        /* THE CARD DESCRIBES WHAT YOU DO, NOT WHICH MINI-GAME IT IS.
         *
         * It used to advertise "Vocabulary Clash" or "Word Connect" by name -
         * two product labels sitting on a suspect's photograph, which is the
         * single clearest way to make a murder case look like an arcade menu.
         * The chip now says what the meeting will actually be: reading their
         * account before they will talk, or piecing their words together. Same
         * mechanics, described in the fiction. */
        var gateType = round === 2 ? sus.gate2 : sus.gate1;
        meta.appendChild(node('span', 'dt-chip dt-chip--gate',
          gateType === 'connect' ? 'Earn their words' : 'Read their account'));
      }
      body.appendChild(meta);

      card.appendChild(body);
      if (round === 0) {
        card.disabled = true;
        card.style.opacity = '0.6';
      } else {
        card.addEventListener('click', function () { startGate(sus.id, round); });
      }
      list.appendChild(card);
    });

    wrap.appendChild(list);

    /* ---------------------------------------------------------- the way on ---
     *
     * THIS WAS A DEAD END AND IT WAS THE WORST BUG IN THE PRODUCT.
     *
     * The board offered exactly one control - "Open the notebook" - and the
     * laboratory could only be reached from INSIDE the notebook, behind a ghost
     * button at the bottom. So a player finished the interviews, looked at five
     * cards that all said "all statements taken", and had nothing to do. The
     * second half of the game - analysis, comparison, the second interviews, the
     * accusation - was reachable only by guessing that a notebook they had no
     * reason to open was secretly the door.
     *
     * Every test passed through this, because every test knew where the door was.
     *
     * Now the board says what is available and what is not, and it says it in
     * the order the case is played. A step that is not ready explains what would
     * open it, rather than being absent - a player should be able to see the
     * shape of the rest of the game.
     */
    var board = node('div', 'dt-board');
    board.appendChild(node('h2', 'dt-board-h', 'The case'));

    var collected = State.allStatements().length;
    var contradictions = (State.state().contradictions || []).length;
    var canLab = collected > 0;
    var canCompare = contradictions > 0 || collected >= 2;

    function step(cls, title, blurb, ready, why, act) {
      var b = node('button', 'dt-step ' + (ready ? 'is-ready' : 'is-locked'));
      b.type = 'button';
      b.setAttribute('data-step', cls);
      var head = node('span', 'dt-step-head');
      head.appendChild(node('span', 'dt-step-title', title));
      if (!ready) head.appendChild(node('span', 'dt-step-lock', 'Not yet'));
      b.appendChild(head);
      b.appendChild(node('span', 'dt-step-blurb', ready ? blurb : why));
      if (ready && act) b.addEventListener('click', act);
      else b.disabled = true;
      return b;
    }

    board.appendChild(step('evidence', 'The evidence board',
      collected + ' findings gathered by event' + (contradictions ? ' · ' + contradictions + ' contradiction' + (contradictions === 1 ? '' : 's') + ' found' : '') + '.',
      collected > 0, 'The board fills as you take statements.',
      function () { show('evidence'); }));

    board.appendChild(step('lab', 'The laboratory',
      collected + ' statement' + (collected === 1 ? '' : 's') + ' to analyse.',
      canLab, 'Question someone first - analysis needs words they actually said.',
      function () { show('lab', { round: State.state().labPassed && State.state().labPassed.r1 ? 2 : 1 }); }));

    /* THE TRIAL IS THE DOOR THE PLAYER ASKED FOR.
     *
     * "Once all statements has been gotten the screen should say detective well
     * done now let's compare statements" - so the reading trial is a step of its
     * own, it opens the moment the evidence is complete, and it is the only way
     * into the comparison. It sits between the interviews and the weighing
     * because that is the order a detective actually works in: collect, read
     * closely, then hold one account against another.
     *
     * Its title says what is about to happen rather than naming a mechanic. */
    var evidenceIn = State.allRoundsComplete('first');
    var trialPassed = !!(State.state().trial && State.state().trial.passed);
    var trialScore = State.state().trial && State.state().trial.score;
    board.appendChild(step('trial',
      trialPassed ? 'The trial · passed' : 'The trial',
      trialPassed
        ? 'Read correctly' + (typeof trialScore === 'number' ? ' (' + trialScore + ' of 10)' : '') +
          '. Now weigh one account against another.'
        : 'Ten words from their statements. Say which mean the same and which mean the opposite.',
      evidenceIn,
      collected === 0
        ? 'Question someone first - the trial reads your statements back to you.'
        : 'Take the rest of the statements first. ' + collected + ' of ' +
          totalFirstStatements() + ' are in.',
      function () { show('trial'); }));

    board.appendChild(step('compare', 'Compare the statements',
      contradictions ? contradictions + ' contradiction' +
        (contradictions === 1 ? '' : 's') + ' found.' : 'Weigh one account against another.',
      canCompare && trialPassed,
      !trialPassed ? 'Pass the trial first - it is how you earn the reading.'
                   : 'Collect at least two statements to put side by side.',
      function () { show('compare', { round: 1 }); }));

    /* THE LAST STEP HAD NO DOOR EITHER.
     *
     * canEnter('accuse') has been satisfied by labPassed.r2 + a comparison since
     * the accusation screen was written, and nothing in the game ever offered to
     * open it. A player who reached the end of the second round - every
     * statement, both laboratories, the shortlist - was left on a board with no
     * way to name anyone. The case simply stopped one screen short of its ending.
     *
     * It is a step on the board now, locked until the case is actually ready, so
     * a player can always see how far away the ending is. */
    var ready2 = (State.state().labPassed && State.state().labPassed.r2) && contradictions > 0;
    board.appendChild(step('accuse', 'Name the killer',
      'Put the contradiction in front of the person it belongs to.',
      ready2,
      !State.state().labPassed || !State.state().labPassed.r1
        ? 'Analyse the first statements before you can close this.'
        : 'Finish the second interviews and weigh what they said.',
      function () { show('accuse'); }));

    var nbBtn = step('notebook', 'The notebook',
      'Every statement, in the order you took them.',
      true, '', function () { show('notebook'); });
    nbBtn.setAttribute('data-dt', 'notebook');
    board.appendChild(nbBtn);

    wrap.appendChild(board);

    return wrap;
  }

  /* ------------------------------------------------------------------ gates -- */

  function startGate(suspectId, round) {
    var sus = suspectById(suspectId);
    if (!sus) return;
    var type = round === 2 ? sus.gate2 : sus.gate1;
    if (!canShow('gate', { suspectId: suspectId })) {
      toast('That interview is not open yet.');
      return;
    }
    var Gate = root.BRYMEGate;
    if (!Gate) {
      toast('The gate engine is still loading.');
      return;
    }
    /* Set by whichever happens first: the player closing the gate, or the gate
     * being passed. The other path stands down, so a Close during the last
     * question can never open an interview the player walked out of. */
    var gateResolved = false;
    /* Closing the gate is leaving the attempt: the inline panel is cleared, the
     * board is restored, and the unlock the player came in with is NOT spent -
     * they walked away rather than failed, and the gate is still theirs to try
     * again. */
    var overlay = buildOverlay(
      'Earning an interview',
      sus.name + ' will talk once you prove you are paying attention.',
      function () {
        if (gateResolved) return;
        gateResolved = true;
        show('suspects');
      }
    );
    var body = $('.dt-gate-body', overlay);
    Gate.mount({
      type: type,
      suspectId: suspectId,
      round: round,
      suspect: sus,
      container: body,
      config: CASE.config || {},
      onExit: function () { closeOverlay(overlay); show('suspects'); }
    }).then(function (res) {
      if (gateResolved) return;                    /* Close beat us to it */
      if (!res || !res.passed) return;             /* the gate draws its own retry UI */
      gateResolved = true;
      /* The gate opening is the one moment in the game allowed to sound pleased
       * with the player. It had no sound at all. */
      if (root.BRYMECaseSound) root.BRYMECaseSound.gateOpened();
      State.grantUnlock(suspectId, round);
      closeOverlay(overlay);
      show('interview', { suspectId: suspectId, round: round });
    });
  }

  /* buildOverlay(title, sub, onClose)
   *
   * THE CLOSE BUTTON HAS TO END THE THING IT CLOSES.
   *
   * It used to remove the overlay from the DOM and nothing else. The gate's own
   * exit path - which resolves its promise, clears the inline panel and returns
   * the player to the board - was a separate function that Close never called.
   * So pressing Close on a gate made the panel disappear and left the screen
   * exactly as it was, with the interview still unlocked and nothing to show
   * for it: from the player's side the button did not work.
   *
   * onClose is that exit path. When it is supplied, Close runs it FIRST and the
   * overlay is removed here as a backstop, so a close can never leave a live
   * panel behind even if the caller's handler throws. */
  function buildOverlay(title, sub, onClose) {
    var o = node('div', 'dt-overlay');
    o.setAttribute('role', 'dialog');
    o.setAttribute('aria-modal', 'true');
    var inner = node('div', 'dt-overlay-inner');
    var head = node('div', 'dt-overlay-head');
    var left = node('div');
    left.appendChild(node('h2', 'dt-overlay-title', title));
    left.appendChild(node('p', 'dt-overlay-sub', sub || ''));
    head.appendChild(left);
    var close = node('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Close');
    close.type = 'button';
    close.setAttribute('data-dt', 'gate-close');
    /* A dialog with no label of its own needs a name for the button. */
    close.setAttribute('aria-label', 'Close and go back to the suspects');
    close.addEventListener('click', function () {
      try { if (onClose) onClose(); } catch (e) {}
      closeOverlay(o);
    });
    head.appendChild(close);
    inner.appendChild(head);
    inner.appendChild(node('div', 'dt-gate-body'));
    o.appendChild(inner);
    el.body.appendChild(o);
    return o;
  }

  function closeOverlay(o) {
    if (o && o.parentNode) o.parentNode.removeChild(o);
  }

  /* ----------------------------------------------------------------- router -- */

  var SCREENS = {
    landing: renderLanding,
    briefing: renderBriefing,
    suspects: renderSuspects
  };

  /* WHICH STAGES ARE SAFE FOR A FLOATING AD.
   *
   * The brief bans ads during an interview, a gate, a timed analysis, the
   * comparison and the accusation. Those are exactly the screens where the
   * player is reading under time pressure. Landing, the suspect list and the
   * case-complete summary are safe: the player is browsing, not playing.
   *
   * The flag is set on <html> so the ad loader, which is a separate file and
   * has no access to this module, can see it. One attribute, one meaning. */
  var FLOATING_AD_SAFE = {
    landing: true,
    suspects: true,
    complete: true
  };

  function setAdHold(screen) {
    try {
      var de = el.documentElement;
      if (!de) return;
      var safe = !!FLOATING_AD_SAFE[screen];
      if (safe) de.removeAttribute('data-ad-hold');
      else de.setAttribute('data-ad-hold', 'on');
    } catch (e) {}
  }

  /* THE FUNNEL, MEASURED ONCE PER PLAYER PER STAGE.
   *
   * The rebuild has a shape worth knowing about: how many people who read the
   * briefing reach the first interview, and where the rest stop. That question
   * is answered by five events, not by a dozen, and each one fires on the
   * screen the player actually reached.
   *
   * CONSENT IS ALREADY HANDLED and this does not re-implement it. The site
   * sends gtag consent-mode defaults scoped to the EEA/UK/CH with
   * analytics_storage=denied, so a tag called before the visitor chooses is
   * dropped by Google's own gate rather than by us. Sending the event anyway is
   * correct: outside those regions it is recorded immediately, and inside them
   * it is recorded only after consent, with no branch in this file to get wrong.
   *
   * A missing gtag (blocked, offline, no-script) is a no-op. Analytics never
   * touches the game loop.
   */
  var TRACKED = {};
  function track(name, params) {
    try {
      if (typeof window.gtag !== 'function') return;
      var body = { case: 'case-001' };
      if (params) { for (var k in params) if (params.hasOwnProperty(k)) body[k] = params[k]; }
      window.gtag('event', name, body);
    } catch (e) { /* never break a game over a counter */ }
  }
  function trackOnce(name, key, params) {
    var k = name + '|' + key;
    if (TRACKED[k]) return;
    TRACKED[k] = 1;
    track(name, params);
  }

  /* Screen name -> funnel event. Anything not listed is not a funnel step;
   * the notebook, for one, is a utility the player can open at any time and
   * treating it as a step would put a spike in the middle of the path. */
  var FUNNEL = {
    /* The household is the real first screen now: the landing's Enter leads
     * here, and this is where a player commits to the story. It was missing
     * from the funnel, so the single most important step of the whole game -
     * five portraits and five voices - recorded nothing at all. */
    otto: 'detective_otto',
    meet: 'detective_meet',
    briefing: 'detective_briefing_start',
    suspects: 'detective_suspects',
    interview: 'detective_interview',
    lab: 'detective_lab',
    compare: 'detective_compare',
    accuse: 'detective_accuse',
    complete: 'detective_case_solved'
  };

  function show(screen, opt) {
    opt = opt || {};
    if (briefingHandle) { try { briefingHandle.stop(); } catch (e) {} }
    VO.stopAll();
    setAdHold(screen);

    /* The guard is asked for EVERY screen that is not the landing or the
     * briefing itself. The briefing is a presentation of the landing, not a
     * game stage, so it is not gated - but it cannot be used to skip ahead
     * either, because Start only ever leads to the suspects. */
    if (screen !== 'landing' && screen !== 'briefing') {
      if (!State.canEnter(screen, opt)) {
        toast('You have not earned that yet.');
        screen = State.state().introSeen ? 'suspects' : 'landing';
        opt = {};
      }
    }

    /* Recorded AFTER the guard, never before: a screen the player did not
     * reach is not a funnel step, and counting the attempt would describe a
     * path nobody walked. Keyed per screen so re-opening the notebook, or
     * losing and retrying a gate, does not inflate the numbers. */
    if (FUNNEL[screen]) {
      trackOnce(FUNNEL[screen], screen, { screen: screen });
    }

    /* Screens owned by other modules. If the module is not present yet, say so
     * honestly rather than rendering an empty page. */
    /* THE HOUSEHOLD. The scene between the landing and the first question.
     *
     * It replaces the old spoken briefing, which read the case out over a blank
     * panel. Now the five people introduce themselves - in their own words, in
     * their own rooms, in their own voices - and nobody is a name on a lock
     * before you have heard them say something. */
    if (screen === 'otto') {
      if (!root.BRYMEOtto) return notReady('otto');
      return root.BRYMEOtto.show(opt, api);
    }
    if (screen === 'meet') {
      if (!root.BRYMEMeet) return notReady('meet');
      return root.BRYMEMeet.show(opt, api);
    }
    if (screen === 'interview') {
      if (!root.BRYMEInterview) return notReady('interview');
      return root.BRYMEInterview.show(opt, api);
    }
    if (screen === 'notebook') {
      if (!root.BRYMENotebook) return notReady('notebook');
      return root.BRYMENotebook.show(opt, api);
    }
    if (screen === 'evidence') {
      if (!root.BRYMEEvidence) return notReady('evidence');
      return screenEvidence(opt);
    }
    if (screen === 'lab') {
      if (!root.BRYMELab) return notReady('lab');
      return root.BRYMELab.show(opt, api);
    }
    if (screen === 'trial') {
      if (!root.BRYMETrial) return notReady('trial');
      return root.BRYMETrial.show(opt, api);
    }
    if (screen === 'compare') {
      if (!root.BRYMECompare) return notReady('compare');
      return root.BRYMECompare.show(opt, api);
    }
    if (screen === 'accuse') {
      if (!root.BRYMEAccuse) return notReady('accuse');
      return root.BRYMEAccuse.show(opt, api);
    }
    /* THE ENDING. Otto walking out, narrated, with the door to episode 2 on it. */
    if (screen === 'ending') {
      if (!root.BRYMEEnding) return notReady('ending');
      return root.BRYMEEnding.show(opt, api);
    }

    var render = SCREENS[screen] || SCREENS.landing;
    clear(mount);
    mount.appendChild(render());

    /* Every screen change is a new position in history, so the Android back
     * button behaves like a back button instead of leaving the site. The
     * screen itself is still guarded on the way in, so back cannot skip. */
    try {
      var url = '#/' + screen;
      if (root.location.hash !== url) history.pushState({ screen: screen }, '', url);
    } catch (e) {}
  }

  /* ------------------------------------------------------------------ evidence -- */

  /* The evidence board. Plain DOM here rather than in a module of its own because
   * it has no mechanics: it is a view over state that cannot be won or lost. */
  function screenEvidence(opt) {
    var mount = document.getElementById('dt-root');
    clear(mount);
    var wrap = node('div', 'dt-shell');
    var head = node('div', 'dt-screen-head');
    head.appendChild(node('h1', 'dt-screen-title', 'The board'));
    head.appendChild(node('p', 'dt-screen-lede',
      'Everyone in the house, and everything that has been said. Where two ' +
      'accounts cannot both be true, the thread between them is red.'));
    wrap.appendChild(head);

    /* THE WALL, FIRST. The pinboard is what a detective actually looks at; the
     * written-up findings underneath are the same information in a form you can
     * read. The board comes first because it is what the room is for. It draws
     * only from State, so it cannot show a card the player has not earned. */
    var wall = node('div', 'dt-board2-host');
    wrap.appendChild(wall);
    if (root.BRYMEBoard && root.BRYMEBoard.mount(wall, CASE, {})) {
      wrap.appendChild(node('h2', 'dt-board-sub', 'In full'));
    }

    var board = node('div', 'dt-ev-board');
    wrap.appendChild(board);
    var ev = root.BRYMEEvidence.mount(board, CASE, { quotes: true });

    /* Collecting is the only way to fill this board, so if it is thin the way
     * out is back to the people, not to the laboratory. */
    var row = node('div', 'dt-briefing-controls');
    row.style.marginTop = '22px';
    var sus = node('button', 'dt-btn dt-btn--small', 'Back to the suspects');
    sus.type = 'button';
    sus.addEventListener('click', function () { show('suspects'); });
    row.appendChild(sus);
    if (ev && ev.conflicts.length) {
      var cmp = node('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Weigh them in the comparison');
      cmp.type = 'button';
      cmp.addEventListener('click', function () { show('compare', { round: 1 }); });
      row.appendChild(cmp);
    }
    wrap.appendChild(row);
    mount.appendChild(wrap);
  }

  function notReady(what) {
    clear(mount);
    var w = node('div', 'dt-shell');
    w.appendChild(node('h1', 'dt-screen-title', 'Not ready yet'));
    w.appendChild(node('p', 'dt-screen-lede',
      'The ' + what + ' screen is not in this build. Everything so far is saved.'));
    var back = node('button', 'dt-btn', 'Back to the suspects');
    back.type = 'button';
    back.addEventListener('click', function () { show('suspects'); });
    w.appendChild(back);
    mount.appendChild(w);
  }

  /* Synthetic clicks from tests and from a typing user hit the same handler as
   * a tap, because it IS the same handler. Nothing here is fake. */
  function boot() {
    mount = $('#dt-root');
    if (!mount) return;

    /* THE CASE HAS ITS OWN SCORE, AND NOBODY EVER ASKED FOR IT.
     *
     * play-music.js has shipped a "detective" theme since the play pages were
     * built - D minor at 62 BPM, a flat-VII in the B section, explicitly written
     * as "one clue at a time". The detective page never called setGame(), so it
     * fell through to the menu theme and this track had never been heard on the
     * page it was written for. One line, and the house has a soundtrack.
     *
     * setGame only records the preference; music still does not start until the
     * player's Music toggle or their first gesture asks for it, so this cannot
     * cause an autoplay. */
    if (root.BRYMESound && root.BRYMESound.setGame) root.BRYMESound.setGame('detective');

    /* THE CASE IS FETCHED, NOT INLINED.
     *
     * The site sends script-src 'self' https: with no 'unsafe-inline', so an
     * inline data block is blocked in production - and only in production,
     * because the local test server sends no CSP. A same-origin fetch is the
     * correct way to get 24KB of JSON into a page that forbids inline script,
     * and it is cacheable, which the inline copy was not. */
    var url = '/play/detective/case-001.json';
    fetch(url, { credentials: 'same-origin' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (doc) { start(doc); })
      .catch(function (err) {
        clear(mount);
        var w = node('div', 'dt-shell');
        w.appendChild(node('h1', 'dt-screen-title', 'The case file did not load.'));
        w.appendChild(node('p', 'dt-screen-lede',
          'This is usually a connection problem. Reload to try again - nothing has been lost.'));
        var again = node('button', 'dt-btn', 'Reload');
        again.type = 'button';
        again.addEventListener('click', function () { root.location.reload(); });
        w.appendChild(again);
        mount.appendChild(w);
        if (root.console) root.console.warn('[detective] case fetch failed', err);
      });
  }

  function start(payload) {
    CASE = payload;
    /* THE SHELL IS IN CHARGE NOW.
     *
     * Styles keyed on this flag do two things: hide the crawler-facing intro
     * paragraph (which a real player does not need to read twice, having just
     * been told the same thing by the hero) and drop the empty-shell height
     * guard. Set before the first screen renders, so there is never a frame
     * where a player sees the placeholder. */
    try { document.documentElement.setAttribute('data-dt-booted', ''); } catch (e) {}
    /* THE GUARD NEEDS THE CASE FILE, NOT JUST THE SAVE.
     *
     * canEnter('trial') has to answer "has every first-round statement been
     * taken?", and only the case file knows how many there are. The save knows
     * what was collected; the case knows the target. Passing it once at boot
     * keeps the guard self-contained instead of making every caller supply it. */
    try { State.setCase(CASE); } catch (e) {}
    State.load(CASE.id);
    try { State.setCase(CASE); } catch (e) {}

    /* Back button, forward button, and a hand-typed hash all re-enter here -
     * and all of them meet the guard. */
    root.addEventListener('popstate', function (ev) {
      var st = (ev.state && ev.state.screen) || 'landing';
      show(st);
    });

    var initial = resumeStage();
    show(initial);
  }

  /* Public surface for the other engine modules: they navigate through this,
   * so the guard is never bypassed by a module calling a render function
   * directly. */
  var api = {
    show: show,
    toast: toast,
    caseData: function () { return CASE; },
    suspectById: suspectById,
    refresh: function () { show(State.state().stage || 'suspects'); }
  };
  root.BRYMEDetective = api;

  if (el.readyState === 'loading') {
    el.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
