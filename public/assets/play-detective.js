/* BRYME Play — Word Detective.
 *
 * TWO MODES, DELIBERATELY SEPARATE:
 *
 *   DAILY   one hidden word per Africa/Lagos day, the same for every visitor,
 *           rotating through detective.json. Opened as ?daily=1 or by default
 *           on /play/word-detective/. This is the shared daily challenge.
 *
 *   LEVELS  an ordered progression through detective-levels.json, four tiers
 *           from Beginner to Expert. Opened as ?level=N. Finishing a level
 *           never marks the daily done and never consumes the day's puzzle,
 *           because a player working through 93 levels must not be able to
 *           wipe out their own daily streak doing it.
 *
 * SCORING. The brief asks that fewer clues and fewer attempts score better, so
 * score is derived from what it actually cost:
 *
 *      base 100
 *      - 15 per extra clue revealed
 *      - 20 per wrong attempt
 *
 * and floored at 15 so a solve is never worth nothing. XP is that score scaled
 * by tier, paid on a first clear only; replays pay a decaying fraction through
 * BRYME.completeLevel, so a level cannot be farmed for XP.
 *
 * Honest note on "hiding the answer": this is a static site with no server, so
 * the puzzle data is necessarily in the browser. A determined person can open
 * devtools and read the answer. What we do instead of pretending otherwise:
 *   - the answer is never in the DOM until it is revealed,
 *   - the answer is never placed in a data attribute, URL, or comment,
 *   - the day's puzzle is chosen client-side from a day-keyed index,
 *   - the UI states plainly that the daily puzzle is local.
 */
(function () {
  'use strict';

  var D = window.BRYME_PLAY_DATA;
  var B = window.BRYME;
  if (!D || !B) return;

  var mount = document.getElementById('pl-detective');
  if (!mount) return;

  var params = new URLSearchParams(location.search);
  var LEVELS = D.detectiveLevels || [];

  /* ---------------------------------------------------------------- CASES --
   *
   * The case engine (play-case.js) plays real levels from this same bank, but
   * it owns the surrounding story: which level comes next, what happens after
   * a solve, and what the player sees around the puzzle. It announces that by
   * setting window.BRYMECaseCtx before injecting this script, which it does
   * once per case stage. Three things below depend on it:
   *
   *   - the level is chosen by case stage, not by ?level=N
   *   - a solve is handed back instead of auto-advancing to ?level=N+1,
   *     which would navigate away from the case entirely
   *   - the level map is never drawn (the case has its own progress)
   */
  var CASE = window.BRYMECaseCtx || null;
  var CASE_LEVEL_ID = CASE && CASE.levelId ? CASE.levelId : null;

  /* ONE ENGINE AT A TIME.
   *
   * A case stage starts a fresh engine per puzzle, so a retired instance can
   * still be holding listeners on the previous stage's nodes. The current
   * instance publishes a token here; any instance that finds itself replaced
   * refuses to score. A standalone page never replaces itself, so this is a
   * no-op there.
   */
  var ENGINE_TOKEN = {};
  window.BRYMEDetectiveEngine = ENGINE_TOKEN;
  function isCurrent() {
    return !window.BRYMEDetectiveEngine ||
           window.BRYMEDetectiveEngine === ENGINE_TOKEN;
  }

  /* WHICH MODE A PLAIN URL OPENS - THE THIRD TIME THIS BIT US.
   *
   * This used to be: an explicit ?level=N means campaign, anything else means
   * daily. The consequence was that the hub's own game tile - which links to
   * the bare address - dropped you into the daily every single time. Clear the
   * daily perfectly and nothing advances, because a daily has no next level
   * and records no progress. That is the "detective doesn't advance when you
   * clear a level" report, word for word.
   *
   * Vocabulary Clash had exactly the same fault in the opposite direction and
   * was fixed the same way. Word Connect already did this correctly. All three
   * now agree on one rule:
   *
   *     plain URL     -> campaign, at the furthest level you have unlocked
   *     ?level=N      -> that campaign level
   *     ?daily=1      -> the daily
   *
   * The daily has not gone anywhere; it just takes an explicit door now, which
   * is what the hub's dedicated "today" row already links to.
   */
  var levelParam = parseInt(params.get('level'), 10);
  var dailyParam = params.get('daily') === '1';
  if (CASE_LEVEL_ID) {
    // A case names its level outright. No clamp: case stages are unlocked by
    // the case's own progression, not by the standalone campaign's position.
    for (var _k = 0; _k < LEVELS.length; _k++) {
      if (LEVELS[_k].id === CASE_LEVEL_ID) { levelParam = _k + 1; break; }
    }
  } else if (!dailyParam && !(levelParam > 0) && LEVELS.length) {
    var _order0 = LEVELS.map(function (l) { return l.id; });
    levelParam = B.nextLevelPosition('detective', _order0);
  }
  var LEVEL_MODE = !!LEVELS.length && levelParam > 0;
  // Sequential gate: a locked level cannot be opened by URL either. The map
  // hides the link and this refuses the parameter, so "cannot skip" holds no
  // matter how the player tries to get there.
  if (LEVEL_MODE && !CASE_LEVEL_ID) {
    var _order = LEVELS.map(function (l) { return l.id; });
    var _furthest = B.nextLevelPosition('detective', _order);
    if (levelParam > _furthest) levelParam = _furthest;
  }
  var levelIndex = LEVEL_MODE ? Math.max(1, Math.min(LEVELS.length, levelParam)) - 1 : -1;

  var dayKey = B.dayKey();

  // THE DAILY IS NOW A LONG ROTATION, NOT 55 PUZZLES ON A LOOP.
  //
  // The hand-written 55 are the best clues we have, so they come first; the
  // generated pool follows. That gives 455 unique daily puzzles - well over a
  // year before anything repeats - which is what "the daily must offer
  // something genuinely new" requires. Both lists are deterministic and fixed,
  // so every player in the world gets the same puzzle on the same day.
  var DAILY_ROTA = (D.detective || []).slice();
  var puzzle = LEVEL_MODE ? LEVELS[levelIndex] : DAILY_ROTA[B.dayIndex() % DAILY_ROTA.length];

  /* GA4: must come AFTER `puzzle` exists. Placed above it, this dereferenced an
     undefined and threw on every locked-level URL - which is exactly the path a
     player takes when they try to skip ahead, so the failure hit the people
     most likely to bounce. */
  if (window.BRYME && puzzle) {
    window.BRYME.trackOnce('game_start', 'detective',
      { game: 'detective', mode: LEVEL_MODE ? 'campaign' : 'daily' });
    window.BRYME.trackOnce('level_start',
      'detective:' + (LEVEL_MODE ? puzzle.id : B.dayKey()),
      { game: 'detective', level: LEVEL_MODE ? levelIndex + 1 : 0,
        mode: LEVEL_MODE ? 'campaign' : 'daily' });
  }

  if (!puzzle) return;

  var MAX_ATTEMPTS = LEVEL_MODE ? (puzzle.attempts || 3) : 4;
  var LEVEL_XP = LEVEL_MODE ? (puzzle.xp || 60) : 25;

  var state = B.state();

  // Daily progress is stored per day; level progress is stored per level, in
  // the shared levelsDone list, so the two never overwrite each other.
  var today = LEVEL_MODE ? null : (state.detective.played[dayKey] || null);

  /* CLUE BUDGET.
   *
   * The beginner campaign introduces the mechanic with three clues; every
   * level after it opens with two, and the third becomes an earned hint.
   *
   * Why not "show three everywhere", which is what the data already holds:
   * a beginner needs the extra scaffolding and a Master player does not. The
   * third clue is still written for every level (all 250 carry three) and is
   * still reachable through the Next clue button - so nothing was deleted and
   * no content was invented. It is simply not handed over unasked once the
   * player knows how the game works.
   *
   * The daily puzzle keeps its own saved clue count, which was and remains the
   * player's choice of how many they have spent.
   */
  var START_CLUES = (LEVEL_MODE && puzzle.tier !== 'Beginner') ? 2 : 3;
  var cluesShown = LEVEL_MODE ? START_CLUES
                              : Math.max(1, (today && today.clues) || 1);
  // Words guessed that were not the answer, in order. Kept so the reveal can
  // show the player's actual reasoning path rather than just a score.
  /* THE CLUE COOLDOWN (standalone campaign and daily).
   *
   * Same rules as the in-case one: three minutes, stored as an EXPIRY
   * TIMESTAMP so a refresh cannot reset it, and completely independent of the
   * two-minute accusation cooldown in play-case.js (different key, different
   * timer, different analytics).
   *
   * One key per puzzle, because the campaign has 250 of them: sharing one key
   * would mean a wait on level 7 also locked level 8.
   */
  var CLUE_WAIT_MS = 180000;
  // Daily mode persists to the same day-record the rest of this engine uses;
  // campaign mode gets its own key. `clueReadyAt` is absolute, never a count.
  var clueReadyAt = 0;
  function clueKey() {
    return LEVEL_MODE ? ('bryme.det.clue.' + (puzzle && puzzle.answer))
                      : ('bryme.det.clue.daily.' + B.dayKey());
  }
  function clockOf(ms) {
    var secs = Math.max(0, Math.ceil(ms / 1000));
    return String(Math.floor(secs / 60)).padStart(2, '0') + ':' +
           String(secs % 60).padStart(2, '0');
  }
  /* Storage is localStorage, wrapped, and every call is allowed to fail: a
   * private window or a full quota must cost the player a cooldown, not the
   * puzzle. There is no shared store module for this engine (play-core owns
   * one key and only for progress), so this is deliberately local to the
   * clue timer rather than a new site-wide API. */
  function clueRestore() {
    try {
      var raw = window.localStorage.getItem(clueKey());
      var v = raw ? JSON.parse(raw) : null;
      if (v && typeof v.readyAt === 'number') clueReadyAt = v.readyAt;
    } catch (e) {}
  }
  function clueHold() {
    try {
      if (clueReadyAt) {
        window.localStorage.setItem(clueKey(), JSON.stringify({ readyAt: clueReadyAt }));
      } else {
        window.localStorage.removeItem(clueKey());
      }
    } catch (e) {}
  }

  var wrongGuesses = [];
  var attemptsUsed = LEVEL_MODE ? 0 : ((today && today.tries) || 0);
  // LAZY BINDING. `var Snd = window.BRYMESound || {...}` evaluates once, when
  // this IIFE runs. If the sound module's deferred script has not executed yet
  // (which depends on network timing), the game would hold the no-op fallback
  // for the whole session and be permanently silent. Resolving at call time
  // makes the order of the two <script> tags irrelevant.
  var Snd = {
    play: function (a, b) { var s = window.BRYMESound; if (s) return s.play(a, b); },
    haptic: function (a) { var s = window.BRYMESound; if (s) return s.haptic(a); },
    setGame: function (a) { var s = window.BRYMESound; if (s) return s.setGame(a); },
  };
  // This game's audio identity: its own pitch centre, timbre and music theme.
  Snd.setGame('detective');
  var Feel = window.BRYMEFeel || {
    burst: function () {}, pop: function () {}, punch: function () {},
    celebrate: function () {}, countTo: function () {}, setEnabled: function () {},
  };

  // MOMENTUM. In this game a chain is SOLVES IN A ROW, not attempts: a wrong
  // guess costs an attempt inside the puzzle, and breaking a combo on top of
  // that would punish the same mistake twice. The chain breaks when a puzzle is
  // finished unsolved, which is the honest boundary.
  // Lazy binding, like Snd above: the sprite module is a deferred script, so a
  // direct reference at IIFE time can capture a fallback and lose the mascot
  // for the whole session.
  var Nib = window.BRYMENib || {
    mount: function () {}, cheer: function () {}, think: function () {},
  };
  var Mom = B.momentum();
  var Goal = B.session(5);
  function mountMomentum() {
    var host = pick('dt-momentum') || mount;
    if (host && window.BRYMEMomentum) {
      window.BRYMEMomentum.mount(host);
      window.BRYMEMomentum.setGoal(Goal);
    }
    Nib.mount(pick('dt-nib'),
              { stage: pick('dt-yard') });
  }

  var solved = LEVEL_MODE ? false : !!(today && today.solved);
  var finished = LEVEL_MODE ? false : (solved || attemptsUsed >= MAX_ATTEMPTS);

  /* WHICH STAGE AM I PLAYING IN?
   *
   * These six nodes have always been looked up by id from the whole document.
   * That is correct when the page holds exactly one puzzle - the standalone
   * campaign and the daily - and it is what the case engine relies on when it
   * swaps one stage for another. It stops being correct the moment a SECOND
   * copy of the markup exists, which is what the investigation lab does: it
   * mounts its own puzzle while the case engine's template is still in the
   * document, and four of these ids appear twice.
   *
   * The scope is the neighbouring context clause, not a rewrite: the engine
   * looks for the nodes inside its own stage first, and only falls back to the
   * document. With one stage present the two are the same thing, so nothing
   * about the standalone game changes.
   */
  var SCOPE = (function () {
    /* The lab marks its context with `lab`, the case engine does not - so the
     * marker on the context says which of the two is asking. Falling back to
     * "is there a .iv-lab-stage somewhere" would be wrong on the agency page,
     * where the lab's stage can outlive its screen. */
    if (CASE && CASE.lab) {
      var lab = document.querySelector('.iv-lab-stage');
      if (lab) return lab;
    }
    var cd = document.getElementById('cd-puzzle-host');
    if (cd) return cd;
    return document;
  })();
  function pick(id) {
    return (SCOPE && SCOPE.querySelector) ? (SCOPE.querySelector('#' + id)
      || document.getElementById(id)) : document.getElementById(id);
  }

  var clueBox = pick('dt-clues');
  var input = pick('dt-input');
  var submitBtn = pick('dt-submit');
  var clueBtn = pick('dt-clue');
  var attemptsBox = pick('dt-attempts');
  var msg = pick('dt-msg');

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

    /* WHEN THERE IS NOTHING MORE TO GIVE, THE BUTTON SHOULD NOT PRETEND.
     *
     * The beginner tier opens with all three of its clues, so on a beginner
     * level there is never a "next" one - the button said "No more clues" and
     * sat there disabled for the whole of the first twenty levels. That reads
     * as a broken control, not as a satisfied state.
     *
     * It is now hidden in that case rather than shown dead, and the reason is
     * stated once in its place: the player learns that clue count is a
     * difficulty dial, which is exactly what it is.
     *
     * On every tier after Beginner the button is live, because those levels
     * open with two of three clues and the third is an earned hint.
     */
    var more = cluesShown < puzzle.clues.length;
    /* THE BUTTON HAS THREE STATES, NOT TWO.
     *
     * idle      -> "Next clue"
     * waiting   -> "Next clue in 02:59" (disabled, but visibly counting)
     * exhausted -> hidden, as it already was when a level has no further clue
     *
     * The old label advertised a price ("Next clue (-15)"). There is no price
     * now, so the label says what the control does and, when it is waiting,
     * exactly how long for. */
    if (!more) {
      clueBtn.hidden = true;
    } else {
      clueBtn.hidden = false;
      if (clueReadyAt > Date.now()) {
        clueBtn.disabled = true;
        clueBtn.textContent = 'Next clue in ' + clockOf(clueReadyAt - Date.now());
      } else {
        clueBtn.disabled = !!finished;
        clueBtn.textContent = 'Next clue';
      }
    }

    // Show which puzzle this is. In level mode the player needs to know where
    // they are in the progression; in daily mode the day is the identity.
    var badge = pick('dt-badge');
    if (badge) {
      badge.textContent = LEVEL_MODE
        ? (puzzle.tier || 'Level') + ' · Level ' + (levelIndex + 1) + ' of ' + LEVELS.length
        : "Today's puzzle";
    }

    if (finished) {
      input.disabled = true;
      submitBtn.disabled = true;
      input.placeholder = solved ? 'Solved' : 'No attempts left';
      if (!pick('dt-result')) reveal(solved);
    }
  }

  /* The recap. The brief lists exactly what a completion screen must carry:
   * the correct answer, all the clues, attempts used, the score, the
   * definition, the example, and a way forward. The shipped screen showed the
   * answer, meaning, example and synonym but dropped the clues and the attempt
   * count, and offered no next level. */
  function reveal(wasSolved, info) {
    /* REBUILDING THE BOX CANCELS A PENDING ADVANCE.
     *
     * reveal() is not called once. The solve path runs render() -> which
     * reveals, because `finished` is already true -> and then calls
     * reveal(true, result) itself to add the score. The first reveal armed the
     * advance and put the countdown chip inside the box; the second reveal
     * removed that box, chip and all, and the arm-latch then refused to start
     * a second timer. Net effect: the page navigated on time but the player
     * never saw why.
     *
     * Cancelling here means every rebuild starts from a clean slate, and the
     * LAST reveal - the one that actually stays on screen - is the one that
     * arms the timer.
     */
    cancelAdvance();
    var existing = pick('dt-result');
    if (existing) existing.remove();
    // any control row left over from an earlier reveal
    Array.prototype.forEach.call(
      document.querySelectorAll('#dt-body > .pl-controls'),
      function (n) { n.remove(); });

    var box = document.createElement('div');
    box.className = 'pl-word-def';
    box.id = 'dt-result';

    /* A FAILED ROUND MUST NOT HAND OVER THE ANSWER.
     *
     * This used to print "The word was \u201c<answer>\u201d" the moment you ran out
     * of attempts - and then also printed the meaning, the example sentence,
     * the synonym, and every clue you had NOT unlocked. One of those clues
     * states the length and the first letter outright ("It has 6 letters and
     * begins with H"), so a failed round was not a lesson, it was the answer
     * sheet. There was no reason to try again, because there was nothing left
     * to work out - which is the opposite of what a deduction game is for.
     *
     * The word is now only ever shown to a player who EARNED it. Failing gets
     * an honest "not this time" and a way straight back into the same puzzle.
     */
    var head = document.createElement('b');
    head.textContent = wasSolved
      ? '\u2713 ' + puzzle.answer
      : 'Not this time \u2014 have another go';
    box.appendChild(head);

    // ---- THE VERDICT. This is the part that makes a player feel clever, and
    // the shipped reveal did not have it: it printed the answer and a score and
    // left the player to work out whether they had done well.
    // A clean solve is one where they did not burn clues AND did not need the
    // last attempt - the two things this game actually measures.
    var verdict = document.createElement('div');
    verdict.className = 'dt-verdict';
    if (wasSolved) {
      var clean = (cluesShown === 1) && (attemptsUsed === 1);
      var sharp = (cluesShown === 1) && (attemptsUsed <= 2);
      if (clean) {
        verdict.textContent = 'First try, no extra clues. That was a clean read.';
        verdict.classList.add('is-gold');
      } else if (sharp) {
        verdict.textContent = 'One clue, and you got there on the '
          + (attemptsUsed === 2 ? 'second' : 'third') + ' guess.';
        verdict.classList.add('is-gold');
      } else if (cluesShown === 1) {
        verdict.textContent = 'Solved from the opening clue alone.';
      } else {
        verdict.textContent = 'Solved with ' + cluesShown + ' of '
          + puzzle.clues.length + ' clues. The later clues did the work.';
      }
    } else {
      // Name what the attempt cost and point at the next try, without a word of
      // the answer. Specific enough to be useful, silent on what to type.
      verdict.textContent = 'You used all ' + MAX_ATTEMPTS + ' attempts. '
        + 'Read the clues again \u2014 ' + (MAX_ATTEMPTS - 0)
        + ' fresh attempts are waiting.';
    }
    box.appendChild(verdict);

    /* The dictionary block is the answer in another form: "Also means: truthful,
     * candid" tells you the word as surely as printing it does. So it is shown
     * to a solver, and withheld from a player who still has a puzzle in front
     * of them. They get it the moment they solve it. */
    if (wasSolved) {
      var meaning = document.createElement('div');
      meaning.textContent = puzzle.meaning;
      box.appendChild(meaning);

      var ex = document.createElement('div');
      ex.style.marginTop = '6px';
      ex.style.fontStyle = 'italic';
      ex.textContent = '\u201c' + puzzle.example + '\u201d';
      box.appendChild(ex);

      var syn = document.createElement('div');
      syn.style.marginTop = '6px';
      syn.textContent = 'Also means: ' + puzzle.synonym;
      box.appendChild(syn);
    }

    // score line
    var scoreRow = document.createElement('div');
    scoreRow.className = 'pl-stat-row';
    scoreRow.style.margin = '14px 0 4px';
    var stats = [
      [attemptsUsed + '/' + MAX_ATTEMPTS, 'attempts'],
      [cluesShown + '/' + puzzle.clues.length, 'clues'],
    ];
    if (wasSolved && info) {
      stats.unshift([info.score, 'score']);
      if (info.xp) stats.push(['+' + info.xp, 'XP']);
    }
    stats.forEach(function (s) {
      var d = document.createElement('div'); d.className = 'pl-stat';
      var b = document.createElement('b'); b.textContent = s[0];
      var sm = document.createElement('small'); sm.textContent = s[1];
      d.appendChild(b); d.appendChild(sm); scoreRow.appendChild(d);
    });
    box.appendChild(scoreRow);

    /* THE CLUE RECAP STOPS AT WHAT THE PLAYER ACTUALLY SAW.
     *
     * This used to print ALL of a puzzle's clues, marking the ones the player
     * never unlocked as "is-unseen". On a solve that is a nice recap. On a
     * FAILURE it is a giveaway, because the locked clues are the specific ones
     * - "It has 6 letters and begins with H" - and a player who has just failed
     * could read the answer straight off them and replay for a perfect score.
     *
     * The recap now shows the clues that were on screen during the round. Extra
     * clues the player never paid for are not echoed back to them.
     */
    var seenCount = Math.min(cluesShown, puzzle.clues.length);
    var clueHead = document.createElement('div');
    clueHead.style.marginTop = '10px';
    clueHead.style.fontWeight = '700';
    clueHead.textContent = wasSolved
      ? 'The clues you had'
      : 'The clues you saw (' + seenCount + ' of ' + puzzle.clues.length + ')';
    box.appendChild(clueHead);

    // The last clue the player had is usually the one that turned the puzzle,
    // so it gets called out on a solve.
    var decidedIndex = seenCount - 1;
    puzzle.clues.slice(0, seenCount).forEach(function (c, i) {
      var row = document.createElement('div');
      row.className = 'pl-clue-recap';
      var n = document.createElement('b');
      n.textContent = String(i + 1);
      row.appendChild(n);
      var t = document.createElement('span');
      t.textContent = c;
      row.appendChild(t);
      if (i === decidedIndex && wasSolved && cluesShown > 1) {
        var tag = document.createElement('em');
        tag.className = 'dt-decisive';
        tag.textContent = 'decided it';
        row.appendChild(tag);
      }
      box.appendChild(row);
    });

    // Be honest about the rest rather than pretending the puzzle had no more to
    // give, without wording any of them.
    if (!wasSolved && puzzle.clues.length > seenCount) {
      var more = document.createElement('div');
      more.style.marginTop = '6px';
      more.style.opacity = '0.75';
      more.textContent = (puzzle.clues.length - seenCount)
        + ' more clue(s) were still locked.';
      box.appendChild(more);
    }

    // ---- 4. The player's own path. Wrong guesses are the interesting part of
    // a deduction story and they were previously thrown away. Shown only when
    // there were any, so a clean solve stays clean.
    if (wrongGuesses.length) {
      var pathHead = document.createElement('div');
      pathHead.style.marginTop = '10px';
      pathHead.style.fontWeight = '700';
      pathHead.textContent = wrongGuesses.length === 1 ? 'Your wrong guess'
                                                       : 'Your wrong guesses';
      box.appendChild(pathHead);
      var path = document.createElement('div');
      path.className = 'dt-path';
      path.textContent = wrongGuesses.join('  \u00b7  ');
      box.appendChild(path);
    }

    // Scoped: see the note on SCOPE above. Inside a lab this must land in the
    // lab's own body, not in the first #dt-body in the document.
    (pick('dt-body') || document.body).appendChild(box);

    // --- buttons, including a way forward ------------------------------
    var ctl = document.createElement('div');
    ctl.className = 'pl-controls';
    ctl.style.marginTop = '14px';

    // ADVANCING IS EARNED.
    //
    // This used to test only "is there a level after this one", so a player who
    // burned all four attempts and failed still got a prominent Next level
    // button - offering to skip the puzzle they had just lost. completeLevel()
    // was never called, so it did not actually advance their progress, but the
    // interface said otherwise, and a button that contradicts the save is worse
    // than no button.
    //
    // `wasSolved` is the outcome passed down from the guess handler, so the
    // button and the record can no longer disagree.
    if (window.BRYME) {
      if (LEVEL_MODE) {
        window.BRYME.track(wasSolved ? 'level_complete' : 'level_failed', {
          game: 'detective', level: levelIndex + 1, mode: 'campaign',
          attempts: attemptsUsed, clues: cluesShown,
        });
      } else if (wasSolved) {
        window.BRYME.track('daily_challenge_complete',
          { game: 'detective', attempts: attemptsUsed, clues: cluesShown });
      }
    }

    var canAdvance = LEVEL_MODE && wasSolved && !CASE &&
                     levelIndex + 1 < LEVELS.length;
    var nextHref = canAdvance
      ? '/play/word-detective/?level=' + (levelIndex + 2)
      : null;

    // Every manual control cancels the pending auto-advance first. If the
    // player reaches for Replay or All levels, they have made a choice and a
    // timer that yanks them onwards a moment later would be rude.
    if (canAdvance) {
      addBtn(ctl, 'Next level', 'primary', function () {
        cancelAdvance();
        location.href = nextHref;
      });
    }
    if (LEVEL_MODE && !CASE) {
      /* AFTER A FAILURE THE ONE THING OFFERED IS "TRY AGAIN", AND IT IS THE
       * PRIMARY BUTTON.
       *
       * It reloads the level with the same puzzle, all attempts restored, and
       * the clue list back to its opening count - so the player gets another
       * honest go rather than a scroll past an answer they were never shown.
       * It says "Try again" rather than "Replay" because that is the sentence
       * a person wants to read after losing, and because "Replay" implies
       * watching something back rather than attempting it properly.
       */
      var retryLabel = (!wasSolved && !canAdvance) ? 'Try again' : 'Replay';
      addBtn(ctl, retryLabel, canAdvance ? '' : 'primary', function () {
        cancelAdvance();
        location.reload();
      });
      addBtn(ctl, 'All levels', '', function () {
        cancelAdvance();
        location.href = '/play/word-detective/#levels';
      });
    }
    addBtn(ctl, 'Share result', LEVEL_MODE ? '' : 'primary', function () {
      var st = B.state();
      B.share({
        lines: [
          LEVEL_MODE
            ? 'BRYME Word Detective \u2014 level ' + (levelIndex + 1) + ' (' + puzzle.tier + ')'
            : 'BRYME Word Detective \u2014 ' + dayKey,
          wasSolved
            ? 'Solved in ' + attemptsUsed + ' attempt(s) with ' + cluesShown + ' clue(s)'
            : 'Did not get it' + (LEVEL_MODE ? '' : ' today'),
          'Streak: ' + st.daily.streak + ' day(s)',
          '',
          'Can you get it?',
        ],
      });
    });
    // The controls live INSIDE the result box. They used to be a sibling, and
    // the "already revealed" guard only checks for #dt-result - so a second
    // render() pass appended a second set of buttons under the first.
    box.appendChild(ctl);

    // Arm the auto-advance LAST, once the answer, the meaning, the XP and the
    // buttons are all on screen. The player therefore always has the full two
    // seconds looking at a finished result, never at a half-painted one.
    // `wasSolved` - the actual outcome - is what gates it, so a failed attempt
    // sits on its result screen with no timer running.
    /* IN A CASE, THE SOLVE IS HANDED BACK, NOT NAVIGATED PAST.
     *
     * The standalone campaign auto-advances to ?level=N+1, which inside the
     * agency would throw the player out of the case and onto a bare puzzle
     * page. The case engine decides what a solve means - it stamps the
     * evidence and moves to the next stage itself. Here we only report.
     */
    if (CASE && typeof CASE.solved === 'function' && wasSolved) {
      CASE.solved(puzzle.id, puzzle.answer);
    } else if (LEVEL_MODE) {
      armAdvance(nextHref, wasSolved);
    }
  }

  function addBtn(parent, label, cls, fn) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'pl-btn' + (cls ? ' ' + cls : '');
    b.textContent = label;
    b.addEventListener('click', fn);
    parent.appendChild(b);
  }

  function normalise(s) {
    return String(s || '').toLowerCase().replace(/[^a-z]/g, '');
  }

  /* ------------------------------------------------------- AUTO-ADVANCE ------
   *
   * THE COMPLAINT, IN THE PLAYER'S WORDS: solve a Detective level and nothing
   * happens. The reveal appears, and the only way onward is to notice a "Next
   * level" button and click it. The campaign stops feeling like a campaign.
   *
   * The brief is specific about the sequence and the timing, so this is built
   * to it rather than as a bare redirect:
   *
   *   1. the answer and its meaning are revealed   (already happens, in reveal())
   *   2. XP and the completion reward are paid      (already happens, in submit())
   *   3. a short success animation plays            (celebration + countdown ring)
   *   4. the next unlocked level loads              (after 2.0s)
   *
   * Two seconds, not five and not zero: long enough to read the word you just
   * earned, short enough that the campaign keeps its momentum.
   *
   * THREE THINGS THIS MUST NOT DO, all of which are tested:
   *
   *   - It must not advance after a FAILED attempt. `wasSolved` gates it, so
   *     the same flag that decides the button decides the redirect.
   *   - It must not fire twice. `advanceArmed` latches on the first call; the
   *     timer is also cleared if the player clicks a control first.
   *   - It must not steal control. The player can cancel it, and any manual
   *     navigation cancels it, so the auto-advance never fights the player.
   *
   * Reduced motion gets the same delay and the same information, just without
   * the travelling ring, because a countdown the player cannot perceive is
   * worse than no countdown.
   */
  var ADVANCE_MS = 2000;
  var advanceTimer = null;
  var advanceArmed = false;

  function cancelAdvance() {
    if (advanceTimer) { window.clearTimeout(advanceTimer); advanceTimer = null; }
    var chip = pick('dt-advance');
    if (chip && chip.parentNode) chip.parentNode.removeChild(chip);
    advanceArmed = false;
    window.removeEventListener('pagehide', cancelAdvance);
  }
  window.addEventListener('pagehide', cancelAdvance);

  function armAdvance(nextHref, solvedForReal) {
    if (advanceArmed) return;          // a second call cannot start a second timer
    if (!solvedForReal) return;        // failing never advances
    if (!nextHref) return;             // last level of the campaign
    advanceArmed = true;

    var box = pick('dt-result');
    if (!box) return;

    // The countdown lives inside the result box, under the answer, so the
    // player's eye is already there when it appears.
    var chip = document.createElement('div');
    chip.className = 'dt-advance';
    chip.id = 'dt-advance';
    chip.setAttribute('role', 'status');
    chip.setAttribute('aria-live', 'polite');

    var label = document.createElement('span');
    label.className = 'dt-advance-txt';
    label.textContent = 'Next level loading\u2026';
    chip.appendChild(label);

    var stay = document.createElement('button');
    stay.type = 'button';
    stay.className = 'dt-advance-stay';
    stay.textContent = 'Stay here';
    stay.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      cancelAdvance();
      label.textContent = 'Staying put. Use "Next level" when you are ready.';
      chip.appendChild(label);
    });
    chip.appendChild(stay);

    // The travelling bar is the only motion, and it doubles as the honest
    // indicator of how long is left. It is suppressed under reduced motion;
    // the text and the delay remain, so the behaviour is identical.
    if (!(window.BRYMENib && window.BRYMENib.isReduced && window.BRYMENib.isReduced())) {
      var bar = document.createElement('i');
      bar.className = 'dt-advance-bar';
      bar.style.animationDuration = ADVANCE_MS + 'ms';
      chip.appendChild(bar);
    }

    box.appendChild(chip);

    advanceTimer = window.setTimeout(function () {
      advanceTimer = null;
      window.location.href = nextHref;
    }, ADVANCE_MS);
  }

  /* SCORE NO LONGER CHARGES FOR CLUES.
   *
   * It used to: -15 for every clue past the first. The brief retires that
   * ("Do not apply a silent score deduction ... if it conflicts with this new
   * mechanic") because a clue now costs TIME - a three-minute wait - and
   * charging points as well is being made to pay twice for the same help.
   * Score is about the solving now: base, less a penalty for wrong attempts,
   * floored so a solve is never worth nothing. XP already scaled from this, so
   * nothing else had to change.
   */
  function scoreFor() {
    var base = 100;
    var missCost = (attemptsUsed - 1) * 20;
    return Math.max(15, base - missCost);
  }

  function submit() {
    if (!isCurrent()) return;          // a retired engine must not score
    if (finished) return;
    var guess = normalise(input.value);
    if (guess.length < 2) { showMsg('Type a word first.'); return; }

    attemptsUsed++;
    state.detective.attemptsTotal += 1;

    if (guess === puzzle.answer) {
      solved = true;
      finished = true;

      var score = scoreFor();

      // XP: full tier reward scaled by how clean the solve was. A solve with
      // every clue and every attempt still pays something, because the player
      // did learn the word.
      var rawXP = LEVEL_MODE ? Math.round(LEVEL_XP * (score / 100)) : score;
      var result = { score: score, xp: 0 };

      if (LEVEL_MODE) {
        var rec = B.completeLevel('detective', puzzle.id, rawXP);
        result.xp = rec.xp;
        B.recordBest('detective', puzzle.id, score);
        B.discover(puzzle.answer);
      } else {
        B.addXP(Math.max(15, score), 'detective solved');
        B.markDaily('detective', 25);
        result.xp = score;
      }

      state.detective.solved += 1;
      B.setFlag('_detective', 1);

      // Combo: the multiplier tops up the XP already awarded above.
      var dhit = Mom.hit();
      if (window.BRYMEMomentum) window.BRYMEMomentum.hit(dhit);
      if (dhit.mult > 1) {
        var dExtra = Math.round(result.xp * (dhit.mult - 1));
        if (dExtra > 0) {
          B.addXP(dExtra, 'combo');
          result.xp += dExtra;
          Feel.pop(pick('dt-result') || document.body,
                   'COMBO \u00d7' + (dhit.mult % 1 === 0 ? dhit.mult : dhit.mult.toFixed(1)),
                   'combo');
        }
      }
      if (dhit.chain >= 2) Snd.play('combo', Math.min(dhit.chain, 8));
      if (window.BRYMEMomentum && window.BRYMEMomentum.goal(Goal)) {
        Snd.play('achievement');
        Feel.celebrate(document.body);
      }

      persist();
      B.checkAchievements();
      render();
      // A correct solve is the emotional peak of this game - the player
      // deduced it. Full celebration, gold burst, and a rising sound that is
      // distinct from the Connect level chime so each game keeps a personality.
      Snd.play(LEVEL_MODE ? 'level' : 'daily');
      Snd.haptic('level');
      Nib.cheer('win');
      var solvedEl = pick('dt-result') || document.body;
      Feel.celebrate(document.querySelector('.pl-stage') || document.body);
      Feel.pop(solvedEl, '+' + result.xp + ' XP', 'gold');
      showMsg('Correct \u2014 +' + result.xp + ' XP', 'good');
      reveal(true, result);
    } else {
      if (wrongGuesses.indexOf(guess) === -1) wrongGuesses.push(guess);
      persist();
      if (attemptsUsed >= MAX_ATTEMPTS) {
        finished = true;
        // The puzzle is lost, so this is where the chain ends - not on each
        // wrong guess, which would punish one mistake twice.
        Mom.miss();
        if (window.BRYMEMomentum) window.BRYMEMomentum.miss();
        render();
        // Deliberately quiet: failing should end the round, not scold the
        // player. A harsh failure sound measurably reduces return visits.
        Snd.play('wrong');
        Snd.haptic('wrong');
        Nib.cheer('miss');
        reveal(false);
      } else {
        render();
        Snd.play('wrong');
        Snd.haptic('wrong');
        Nib.cheer('miss');
        if (input) {
          input.classList.remove('shake');
          void input.offsetWidth;
          input.classList.add('shake');
          window.setTimeout(function () { input.classList.remove('shake'); }, 340);
        }
        showMsg('Not it. ' + (MAX_ATTEMPTS - attemptsUsed) + ' attempt(s) left.');
        // A wrong guess is not the end of the round, so this is the moment the
        // player returns to reasoning. He mirrors it: no cheer, no bounce - he
        // settles into his thinking pose, which is what an investigator looks
        // like with the notebook open. The pair of calls is the whole point:
        // a wince first (it WAS wrong), then thoughtfulness.
        Nib.think();
      }
    }
  }

  function persist() {
    if (LEVEL_MODE) { B.save(); return; }
    var st = B.state();
    st.detective.played[dayKey] = { solved: solved, tries: attemptsUsed, clues: cluesShown };
    B.save();
  }

  function showMsg(text, cls) {
    msg.textContent = text;
    msg.style.color = cls === 'good' ? 'var(--brass)' : 'var(--muted)';
  }

  /* ASKING FOR A CLUE.
   *
   * Three outcomes, in this order:
   *   1. a wait is still running -> say how long, do nothing else;
   *   2. a wait has expired and a clue is owed -> HAND IT OVER. The player
   *      waited; making them press again to collect would be a second toll on
   *      the same three minutes;
   *   3. otherwise -> start the wait.
   *
   * The wait does not freeze anything: the input, the attempts, the clues
   * already shown and the whole board stay live. Only this one button locks.
   */
  var CLUE_TICK = null;
  function clueTick() {
    if (!isCurrent() || finished) {
      if (CLUE_TICK) { window.clearInterval(CLUE_TICK); CLUE_TICK = null; }
      return;
    }
    /* READ THE STORED EXPIRY, NOT THE IN-MEMORY COPY.
     *
     * storage is the single source of truth for when the wait ends. A second
     * tab on the same puzzle, a player who reloaded, or anything else that
     * wrote the key is authoritative over this tab's `clueReadyAt`; trusting
     * the local copy meant a tab could sit on a stale 02:57 for a wait that had
     * already expired elsewhere. */
    var stored = null;
    try {
      var raw = window.localStorage.getItem(clueKey());
      stored = raw ? JSON.parse(raw) : null;
    } catch (e) { stored = null; }
    if (stored && typeof stored.readyAt === 'number') {
      clueReadyAt = stored.readyAt;
    } else if (!stored && clueReadyAt) {
      // Another tab already claimed the clue; this one must not claim it twice.
      clueReadyAt = 0;
    }
    var st = B.state().detective;
    // An owed clue is claimed automatically, so a player who navigated away
    // mid-wait comes back to a clue rather than to a dead button.
    if (clueReadyAt && clueReadyAt <= Date.now()) {
      clueReadyAt = 0;
      clueHold();
      if (cluesShown < puzzle.clues.length) {
        cluesShown++;
        persist();
        showMsg('Your clue is ready.', 'good');
        window.BRYME.track('detective_extra_clue_revealed', {
          game_name: 'word_detective', level_id: puzzle.answer ? 'daily' : '',
          clue_number: cluesShown, mode: LEVEL_MODE ? 'campaign' : 'daily',
        });
      }
      if (CLUE_TICK) { window.clearInterval(CLUE_TICK); CLUE_TICK = null; }
      render();
      return;
    }
    render();
  }

  function nextClue() {
    if (!isCurrent() || finished) return;
    if (cluesShown >= puzzle.clues.length) return;
    if (clueReadyAt > Date.now()) {
      showMsg('Your next clue is ready in ' + clockOf(clueReadyAt - Date.now()) + '.', '');
      return;
    }
    /* Starting the wait. The three minutes are per puzzle and survive a
     * refresh: `clueReadyAt` is absolute and written to storage immediately. */
    clueReadyAt = Date.now() + CLUE_WAIT_MS;
    clueHold();
    window.BRYME.track('detective_clue_wait_started', {
      game_name: 'word_detective', mode: LEVEL_MODE ? 'campaign' : 'daily',
      clue_number: cluesShown + 1, seconds: Math.round(CLUE_WAIT_MS / 1000),
    });
    showMsg('Next clue in three minutes. You can keep playing while you wait.', '');
    render();
    /* THE TICKER IS WHAT ACTUALLY DELIVERS THE CLUE.
     *
     * Without it the countdown reached zero and then simply sat at 00:00: the
     * expiry was only noticed by clueTick(), which nothing was calling. Start
     * it here, on the press, and leave it running until it fires. */
    if (CLUE_TICK) window.clearInterval(CLUE_TICK);
    CLUE_TICK = window.setInterval(clueTick, 1000);
  }

  submitBtn.addEventListener('click', submit);
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
  clueBtn.addEventListener('click', nextClue);

  clueRestore();
  mountMomentum();
  render();
  if (clueReadyAt > Date.now()) {
    CLUE_TICK = window.setInterval(clueTick, 1000);
  }

  /* ---------------------------------------------------------- late pool --- */
  /*
   * The extended daily pool is fetched rather than shipped inline (it is 100 KB
   * of JSON for one puzzle a day). It therefore arrives AFTER first paint.
   *
   * Swapping the puzzle at that point is only safe under strict conditions, all
   * of which are checked here: this is the daily, nothing has been answered,
   * the reveal is not on screen, and the candidate is genuinely a different
   * word. If any fails we keep the hand-written puzzle we already rendered -
   * a repeated daily is a much smaller problem than a puzzle changing under a
   * player's hands.
   */
  if (!LEVEL_MODE && !finished && attemptsUsed === 0 && !solved
      && window.BRYME_DEFS) {
    window.BRYME_DEFS.load().then(function () {
      var pool = window.BRYME_DETECTIVE_POOL;
      if (!pool || !pool.length) return;
      if (attemptsUsed > 0 || solved || finished) return;
      var rota = DAILY_ROTA.concat(pool);
      var candidate = rota[B.dayIndex() % rota.length];
      if (!candidate || candidate.answer === puzzle.answer) return;

      puzzle = candidate;
      MAX_ATTEMPTS = 4;
      cluesShown = 1;
      // Re-draw the clue list and the attempt pips against the new puzzle.
      clueBox.innerHTML = '';
      var row = document.createElement('div');
      row.className = 'pl-clue';
      var n = document.createElement('b');
      n.textContent = '1';
      row.appendChild(n);
      var t = document.createElement('span');
      t.textContent = puzzle.clues[0] || '';
      row.appendChild(t);
      clueBox.appendChild(row);
      if (clueBtn) clueBtn.disabled = puzzle.clues.length <= 1;
      render();
    });
  }
})();
