/* BRYME Detective Games - the one store.
 *
 * Everything the case remembers lives in this object and in exactly one
 * localStorage key. There is no second source of truth: the screens read from
 * here, the guards read from here, and a refresh reloads from here.
 *
 * Why one object and not several: the previous build kept progress in
 * `bryme.investigation.v1` and used `bryme.case.v1` for a parallel copy of
 * the same facts, so a player could be at different stages in each. One key
 * cannot disagree with itself.
 *
 * STORAGE IS TREATED AS HOSTILE. Private modes throw on read, Safari throws
 * on write when quota is full, and some in-app browsers return null from
 * getItem forever. Every access is wrapped and the store keeps working in
 * memory when persistence is unavailable - a player with storage disabled
 * can still finish the case, they just lose it on refresh. Losing progress is
 * recoverable; a white screen is not.
 */
(function (root) {
  'use strict';

  var KEY = 'bryme-detective-case-001';

  function blank(caseId) {
    return {
      caseId: caseId || 'case-001',
      version: 1,
      introSeen: false,
      /* Has the player met Otto? The prologue scene. Not a gate - the case does
       * not open until the household has been met (that is introSeen) - but it
       * is what tells the shell whether a returning player needs the prologue
       * again. */
      ottoSeen: false,
      stage: 'landing',
      /* The single interview unlock the player currently holds. Consumed on
       * entry: leaving the room requires earning another gate. */
      unlockedInterview: null,
      /* The interview the player is CURRENTLY inside. Separate from
       * unlockedInterview because the unlock is consumed on entry: without
       * this, opening the notebook mid-interview would cost the player the
       * interview they had already paid for with a gate. */
      inInterview: null,
      /* Statements are keyed by id and are APPEND-ONLY. Nothing in this file
       * can edit an existing record - saveStatement refuses to overwrite. */
      statements: {},
      suspectsActive: [],
      labPassed: {},
      /* THE TRIAL. The endgame opens with a ten-question synonym/antonym reading
       * of the player's own statements; eight passes. Recorded in full rather
       * than as a bare boolean because the score is worth showing back to the
       * player on the case-complete screen, and because a retry should be able to
       * say what the last attempt scored. */
      trial: null,
      evidenceChecks: {},
      comparisons: [],
      contradictions: [],
      shortlist: [],
      accusation: null,
      notes: {},
      startedAt: 0,
      updatedAt: 0
    };
  }

  var storageOk = true;

  function readRaw() {
    if (!storageOk) return null;
    try {
      var s = root.localStorage.getItem(KEY);
      return s ? JSON.parse(s) : null;
    } catch (e) {
      /* A corrupt value is worse than no value: it would throw on every read
       * for the rest of the session. Drop it and start clean. */
      try { root.localStorage.removeItem(KEY); } catch (e2) {}
      return null;
    }
  }

  function writeRaw(state) {
    if (!storageOk) return false;
    try {
      root.localStorage.setItem(KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      /* Quota or private mode. Keep running in memory. */
      storageOk = false;
      return false;
    }
  }

  var state = null;

  function load(caseId) {
    if (state) return state;
    var saved = readRaw();
    state = blank(caseId);
    if (saved && typeof saved === 'object') {
      /* Merge field by field rather than spreading the saved object over the
       * blank: an old save from a previous build may be missing keys the new
       * screens require, and a missing key must fall back to its default
       * rather than to `undefined`. */
      for (var k in state) {
        if (Object.prototype.hasOwnProperty.call(state, k) &&
            Object.prototype.hasOwnProperty.call(saved, k) &&
            saved[k] !== null && saved[k] !== undefined) {
          state[k] = saved[k];
        }
      }
      state.caseId = saved.caseId || state.caseId;
      // Older versions cleared people immediately. Preserve progress for a
      // returning player rather than suddenly locking interviews already earned.
      if (!Object.prototype.hasOwnProperty.call(saved, 'evidenceChecks') && saved.trial && saved.trial.passed) {
        state.evidenceChecks = { first: true };
        var group = caseData && caseData.storyFlow && caseData.storyFlow.secondRound || [];
        var done = group.length && group.every(function (id) {
          var person = (caseData.suspects || []).filter(function (x) { return x.id === id; })[0];
          return person && person.interviews.second.every(function (q) { return !!state.statements[q.id]; });
        });
        if (done || (saved.accusation && saved.accusation.correct)) state.evidenceChecks.second = true;
      }
    }
    if (!state.startedAt) state.startedAt = Date.now();
    return state;
  }

  function save() {
    if (!state) return false;
    state.updatedAt = Date.now();
    var saved = writeRaw(state);
    if (saved && state.accusation && state.accusation.correct && root.BRYMEProgress) root.BRYMEProgress.markFirst();
    return saved;
  }

  function reset(caseId) {
    if (state && state.accusation && state.accusation.correct && root.BRYMEProgress) root.BRYMEProgress.markFirst();
    state = blank(caseId);
    state.startedAt = Date.now();
    try { root.localStorage.removeItem(KEY); } catch (e) { storageOk = false; }
    save();
    return state;
  }

  /* ---------------------------------------------------------------- statements */

  /* Append-only. A repeated id is REFUSED, not overwritten: the whole point of
   * the notebook is that a second interview adds to the record and never
   * rewrites it. Returning false lets the caller notice and log, where silently
   * merging would lose the earlier statement with no trace. */
  function saveStatement(rec) {
    if (!rec || !rec.id) return false;
    if (state.statements[rec.id]) return false;
    state.statements[rec.id] = {
      id: rec.id,
      witness: rec.witness,
      date: rec.date || '',
      time: rec.time || '',
      claim: rec.claim || '',
      question: rec.question || '',
      answer: rec.answer || '',
      source: rec.source === 'second' ? 'second' : 'first',
      round: rec.round === 2 ? 2 : 1,
      timestamp: Date.now()
    };
    save();
    return true;
  }

  function statementsFor(witness, round) {
    var out = [];
    for (var id in state.statements) {
      if (!Object.prototype.hasOwnProperty.call(state.statements, id)) continue;
      var s = state.statements[id];
      if (witness && s.witness !== witness) continue;
      if (round && s.round !== round) continue;
      out.push(s);
    }
    return out;
  }

  function allStatements() {
    return statementsFor(null, null);
  }

  /* HAVE ALL THE FIRST STATEMENTS BEEN TAKEN FROM EVERYONE?
   *
   * The case file is the authority on how many there are - not the save, which
   * only knows what has been collected. `caseData` is handed in by the shell at
   * boot and kept here, so the guard can answer "is the evidence complete?"
   * without the shell having to pass the case on every call.
   *
   * A missing case file returns false: a guard that says yes when it cannot see
   * the evidence is a guard that opens the endgame on an empty notebook. */
  function allRoundsComplete(round) {
    if (!caseData || !caseData.suspects) return false;
    var want = round === 'second' ? 'second' : 'first';
    for (var i = 0; i < caseData.suspects.length; i++) {
      var sus = caseData.suspects[i];
      var qs = (sus.interviews && sus.interviews[want]) || [];
      for (var j = 0; j < qs.length; j++) {
        if (!state.statements[qs[j].id]) return false;
      }
    }
    return true;
  }

  var caseData = null;
  function setCase(c) { caseData = c || null; }

  /* The story's cast narrows from five to three after the reading laboratory,
   * and from three to two after every second interview. Derive this from saved
   * statements, so old saves migrate without deleting or rewriting evidence. */
  function storyPhase() {
    var f = (caseData && caseData.storyFlow) || {};
    if (!state || !state.trial || !state.trial.passed || !allRoundsComplete('first')) return 1;
    if (!state.evidenceChecks || !state.evidenceChecks.first) return 1.5;
    var roundTwo = f.secondRound || [];
    if (!roundTwo.length) return 1;
    var finished = roundTwo.every(function (id) {
      var person = (caseData.suspects || []).filter(function (x) { return x.id === id; })[0];
      var questions = person && person.interviews && person.interviews.second;
      return questions && questions.length && questions.every(function (q) { return !!state.statements[q.id]; });
    });
    if (!finished) return 2;
    return state.evidenceChecks.second ? 3 : 2.5;
  }

  function isCleared(suspectId) {
    var f = (caseData && caseData.storyFlow) || {};
    var phase = storyPhase();
    if (phase < 2) return false;
    if ((f.afterLabCleared || []).indexOf(suspectId) !== -1) return true;
    return phase === 3 && (f.finalTwo || []).indexOf(suspectId) === -1;
  }

  function canReinterview(suspectId) {
    var f = (caseData && caseData.storyFlow) || {};
    return storyPhase() === 2 && (f.secondRound || []).indexOf(suspectId) !== -1;
  }

  /* ------------------------------------------------------------------- gates */

  function grantUnlock(suspectId, round) {
    state.unlockedInterview = { suspectId: suspectId, round: round === 2 ? 2 : 1 };
    save();
  }

  function consumeUnlock() {
    var u = state.unlockedInterview;
    state.unlockedInterview = null;
    save();
    return u;
  }

  /* Entering the room marks it in progress; LEAVING it clears. The notebook is
   * neither, which is why a player can read their notes and come back. */
  function enterInterview(suspectId, round) {
    state.inInterview = { suspectId: suspectId, round: round === 2 ? 2 : 1 };
    save();
  }

  function leaveInterview() {
    state.inInterview = null;
    save();
  }

  /* ------------------------------------------------------------------ guard */

  /* THE ANTI-BYPASS GUARD.
   *
   * Every screen asks permission before it renders. The rules are deliberately
   * conservative: they only allow what the case's own data can prove the
   * player has earned. Anything else - a typed URL, a hash change, a back
   * button, a stale link - is refused and redirected to the last legitimate
   * screen.
   *
   * This is the one place these rules exist. Phase Six had them spread across
   * three functions in two files, and the version comparison that mattered
   * (lab before comparison) was missing from one of them.
   */
  function canEnter(screen, opt) {
    opt = opt || {};
    /* No state means no case is loaded. Refuse everything except the landing -
     * a guard that throws is a guard that can be skipped by whoever catches
     * the exception. */
    if (!state) return screen === 'landing';
    var s = state;

    switch (screen) {
      case 'landing':
        return true;

      case 'suspects':
        return s.introSeen === true;

      case 'gate':
        /* A gate may only be mounted for the suspect and round the player is
         * actually at. Without opt.suspectId this refuses, because a gate
         * with no target is a gate that could open anyone's interview. */
        if (!opt.suspectId) return false;
        if (opt.suspectId === 'any') return false;
        if (isCleared(opt.suspectId) || (storyPhase() !== 1 && storyPhase() !== 2)) return false;
        if (canReinterview(opt.suspectId)) return true;
        if (s.suspectsActive.length === 0) return false;
        if (s.suspectsActive.indexOf(opt.suspectId) === -1) return false;
        return true;

      case 'interview': {
        var want = opt.round === 2 ? 2 : 1;
        if (!opt.suspectId || isCleared(opt.suspectId) || (storyPhase() !== 1 && storyPhase() !== 2)) return false;
        if (want === 2 && !canReinterview(opt.suspectId)) return false;
        if (want === 1 && storyPhase() !== 1) return false;
        /* RESUME: an interview already entered may be re-entered. The unlock
         * was spent getting in; it is not spent again by reading the notebook
         * and coming back. Leaving the room (not the notebook) clears this. */
        if (s.inInterview &&
            s.inInterview.suspectId === opt.suspectId &&
            s.inInterview.round === want) return true;
        var u = s.unlockedInterview;
        if (!u) return false;
        if (u.suspectId !== opt.suspectId) return false;
        if (u.round !== want) return false;
        return true;
      }

      case 'notebook':
        /* Read-only, so it is always allowed - but only once the player is
         * inside the case at all. A player on the landing has no notebook. */
        return s.introSeen === true;

      case 'otto':
        /* The prologue. Always enterable, for the same reason the household is:
         * it is the material the detective was handed, not a stage they can
         * cheat through by watching it again. */
        return true;

      case 'meet':
        /* The introductions. Always enterable - it is the opening of the case,
         * not a stage of it, and a player who wants to meet the household again
         * has every right to. */
        return true;

      case 'evidence':
        /* Read-only, like the notebook: it shows what has already been said and
         * can never be used to skip a stage. Available as soon as the case has
         * begun, because a board with nothing on it is an honest answer. */
        return s.introSeen === true;

      case 'lab':
        // The old analysis module is retired; the ten-word laboratory is trial.
        return false;

      case 'trial': {
        /* THE TRIAL OPENS WHEN THE STATEMENTS ARE IN.
         *
         * The player asked for this explicitly: once every statement has been
         * taken, the screen should say "well done, now let us compare
         * statements" and the comparison should be a reading trial rather than
         * a classification exercise. So the trial's only precondition is the
         * evidence - every first-round statement from the five people.
         *
         * Deliberately NOT gated on the laboratory. The lab is a different kind
         * of reading (the words inside one statement); the trial is reading the
         * statements against each other, and the player's whole point was that
         * the comparison should not be unlocked by yet more hoops. */
        var need = 0, got = 0;
        return allStatements().length > 0 &&
               allRoundsComplete('first');
      }

      case 'compare':
        return storyPhase() === 1.5 || storyPhase() === 2.5;
      case 'second':
        return false;

      case 'accuse':
        return storyPhase() === 3;

      case 'ending':
        /* THE ENDING BELONGS TO A CLOSED CASE AND TO NOTHING ELSE.
         *
         * It reveals who did it, so a player who has not named the right person
         * must not be able to read it by typing the hash - the accusation is the
         * only door in. Once the verdict is correct it is always reusable, which
         * is what lets a returning player reopen the file on the ending rather
         * than on a board of interviews already taken. */
        return !!(s.accusation && s.accusation.correct);

      default:
        return false;
    }
  }

  /* ---------------------------------------------------------------- exports */

  var api = {
    KEY: KEY,
    load: load,
    save: save,
    reset: reset,
    state: function () { return state; },
    storageAvailable: function () { return storageOk; },
    saveStatement: saveStatement,
    statementsFor: statementsFor,
    allStatements: allStatements,
    /* beginCase()
     *
     * Called when the household scene finishes. Marks the case as open and
     * hands the player their first interview, so arriving at the suspect board
     * is a choice rather than a grid of locks. Idempotent: meeting the household
     * twice does not hand out two unlocks. */
    beginCase: function (suspectIds) {
      if (!state.introSeen) {
        state.introSeen = true;
        state.startedAt = Date.now();
      }

      /* THE CAST HAS TO BE ON THE BOARD.
       *
       * This function used to open the case without ever filling
       * `suspectsActive` - the array the suspect board and the gate both read to
       * decide who exists. The result was a case that began with five portraits
       * and five locks: the household finished, the player arrived at the board,
       * and no one could be interviewed at all. The old `beginInvestigation()`
       * in the shell did this correctly, which is why the pre-household flow
       * worked and the new one did not.
       *
       * Idempotent and ADDITIVE: a returning player who has already met three
       * people keeps the three they have; the cast is set once, never trimmed. */
      if (Object.prototype.toString.call(suspectIds) === '[object Array]' &&
          suspectIds.length && !state.suspectsActive.length) {
        state.suspectsActive = suspectIds.slice();
      }
      /* If a caller could not supply the cast (the household module does not
       * hold the case data), fall back to the saved roster rather than leaving
       * the board locked. */
      if (!state.suspectsActive.length && state.pendingCast &&
          state.pendingCast.length) {
        state.suspectsActive = state.pendingCast.slice();
      }

      if (!state.unlockedInterview) {
        state.unlockedInterview = { suspectId: 'wife', round: 1 };
      }
      state.stage = 'suspects';
      state.updatedAt = Date.now();
      writeRaw(state);
      return state;
    },
    grantUnlock: grantUnlock,
    consumeUnlock: consumeUnlock,
    enterInterview: enterInterview,
    leaveInterview: leaveInterview,
    canEnter: canEnter,
    allRoundsComplete: allRoundsComplete,
    canReinterview: canReinterview,
    storyPhase: storyPhase,
    isCleared: isCleared,
    setCase: setCase,
    blank: blank
  };

  /* Node can require this file for the guard tests; the browser gets a global.
   * One implementation, so a test can never pass against a copy. */
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.BRYMEDetectiveState = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
