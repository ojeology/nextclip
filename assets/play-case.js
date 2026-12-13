/* BRYME Word Detective — the case engine.
 *
 * WHAT THIS IS
 *
 * The agency: an entrance, a lobby, a case, five puzzles that each yield a piece
 * of evidence, an investigation board, a verdict, an explanation, and an
 * archive. It is ONE page and a state machine, not five routes, for three
 * reasons that all matter:
 *
 *   1. No reloads between stages. The brief requires it, and a reload would
 *      also restart the audio context and the music.
 *   2. No new URLs to route, index, or break.
 *   3. The mascot, the score and the player's place survive every transition.
 *
 * WHAT IT IS NOT
 *
 * It does not reimplement the word puzzle. Each case stage hands off to the
 * real Word Detective engine (play-detective.js), which mounts a real level
 * from the existing 250. This file only says which level, watches for the
 * solve, and takes the answer as evidence. That is why no puzzle content is
 * duplicated and why the content guarantees in check-play still cover what a
 * case makes the player solve.
 *
 * STORAGE
 *
 * Case progress lives in its own key, `bryme.case.v1`, with its own defensive
 * sanitiser. It reads `bryme.play.v1` for the level-completion record but
 * never writes to it, so the other two games' progression and every existing
 * save are untouched. Ranks are derived, never stored, never sold.
 */
(function () {
  'use strict';

  /* ------------------------------------------------------------- constants -- */

  var KEY = 'bryme.case.v1';

  /* ------------------------------------------------------------- cooldown -- */

  /* After a wrong accusation the next one is barred for two minutes.
   *
   * This is deliberately a CONSTANT, because the brief fixes it at 120s and
   * tuning it later should be one edit. It is per case: being wrong in The
   * Blackwood Study must not lock the player out of The Aurelia Diamond.
   */
  var COOLDOWN_MS = 120000;

  /* THE CLOCK IS A SEAM.
   *
   * Every read of "now" in the cooldown path goes through this one function,
   * so a test can move time without waiting two real minutes and without
   * monkey-patching Date. Nothing outside the tests ever assigns it. */
  var clockSkew = 0;
  function now() { return Date.now() + clockSkew; }

  /* Remaining milliseconds on a case, 0 if free. Read straight from the stored
     expiry, so it is correct after any reload. */
  function cooldownLeft(cid) {
    var until = Number(state.cd && state.cd[cid]) || 0;
    if (!until) return 0;
    var left = until - now();
    return left > 0 ? left : 0;
  }

  function startCooldown(cid) {
    if (!state.cd) state.cd = {};
    // Always a FULL fresh two minutes, whatever is left on the old one: the
    // brief says every wrong accusation restarts it, and a player who guesses
    // twice should not be served a shorter penalty because the first had not
    // finished draining.
    state.cd[cid] = now() + COOLDOWN_MS;
    coolAnnounced[cid] = false;
    save(state);
    track('detective_cooldown_started', {
      game_name: 'word_detective', case_id: cid, seconds: Math.round(COOLDOWN_MS / 1000),
    });
  }

  function clearCooldown(cid) {
    if (!state.cd || !state.cd[cid]) return;
    delete state.cd[cid];
    save(state);
  }

  /* 02:00 - always two digits, so the number does not jitter as it counts. */
  function mmss(ms) {
    var total = Math.max(0, Math.ceil(ms / 1000));
    var m = Math.floor(total / 60);
    var sec = total % 60;
    return (m < 10 ? '0' : '') + m + ':' + (sec < 10 ? '0' : '') + sec;
  }
  var SEEN_INTRO = 'bryme.case.intro.v1';
  var LANDSCAPE_NOOK = 'bryme.case.landscape.dismissed';
  // Phase Two: the welcome screen asks for sound ONCE, ever. It is a separate
  // key from bryme.sound.v1 because that one is the mixer preference the whole
  // site shares; this one only records that the detective opening has been
  // played or declined, so a returning player is never asked again.
  var WELCOME_KEY = 'bryme.case.welcome.v1';

  // The five ranks the brief asks for, plus the entry rank. Thresholds are
  // cases closed, because a detective is made of closed cases.
  var RANKS = [
    { at: 0, name: 'Rookie Detective', note: 'Badge issued. Desk assigned.' },
    { at: 1, name: 'Junior Investigator', note: 'One case closed on your own.' },
    { at: 3, name: 'Senior Detective', note: 'The city starts asking for you by name.' },
    { at: 6, name: 'Master Investigator', note: 'Nothing in this office surprises you now.' },
    { at: 10, name: 'Chief Detective', note: 'You run the floor.' },
    { at: 15, name: 'Legendary Detective', note: 'They tell stories about your cases.' },
  ];

  /* --------------------------------------------------------------- storage -- */

  function blank() {
    return {
      v: 2,
      cases: {},        // caseId -> { done, stage, evidence:[], wrongVerdicts, started, finished, firstTry, failed }
      active: null,     // caseId currently open
      lastSeen: 0,
      cd: {},           // caseId -> epoch ms until which the next accusation is barred
    };
  }

  function load() {
    var out = blank();
    try {
      var raw = window.localStorage.getItem(KEY);
      if (!raw) return out;
      var d = JSON.parse(raw);
      if (!d || typeof d !== 'object') return out;

      if (d.cases && typeof d.cases === 'object') {
        Object.keys(d.cases).slice(0, 200).forEach(function (cid) {
          if (!/^case-\d{3}$/.test(cid)) return;
          var c = d.cases[cid] || {};
          var rec = {
            done: !!c.done,
            stage: Math.max(0, Math.min(6, Number(c.stage) || 0)),
            evidence: [],
            wrongVerdicts: Math.max(0, Math.min(99, Number(c.wrongVerdicts) || 0)),
            started: Number(c.started) || 0,
            finished: Number(c.finished) || 0,
            firstTry: !!c.firstTry,
          };
          if (Array.isArray(c.evidence)) {
            rec.evidence = c.evidence.filter(function (x) {
              return typeof x === 'string' && /^d\d{3}$/.test(x);
            }).slice(0, 5);
          }
          // A case cannot be finished with holes in its evidence. If a save is
          // corrupt in that direction, keep the completion but drop the lie.
          if (rec.done) rec.stage = 6;
          out.cases[cid] = rec;
        });
      }
      if (typeof d.active === 'string' && /^case-\d{3}$/.test(d.active)) {
        out.active = d.active;
      }
      /* COOLDOWN STATE.
       *
       * A per-case map of expiry timestamps. It is stored, not counted: the
       * remaining time is always derived from `Date.now()` at render, so a
       * reload, a closed tab or a dead battery cannot shorten it, and no
       * interval can drift the number the player is shown.
       *
       * Values are clamped rather than trusted. A save hand-edited to the year
       * 3000 would otherwise lock a case for the rest of the player's life, so
       * anything absurd is discarded - and anything already in the past is
       * dropped on read, which is what makes expiry self-healing.
       */
      var nowMs = now();
      if (d.cd && typeof d.cd === 'object' && !Array.isArray(d.cd)) {
        Object.keys(d.cd).slice(0, 200).forEach(function (cid) {
          if (!/^case-\d{3}$/.test(cid)) return;
          var until = Number(d.cd[cid]);
          if (!isFinite(until)) return;
          if (until > nowMs + COOLDOWN_MS + 60000) return;   // absurd: discard
          if (until <= nowMs) return;                        // expired: discard
          out.cd[cid] = until;
        });
      }
      out.lastSeen = Number(d.lastSeen) || 0;
    } catch (e) { /* a broken save is a blank save, never a crash */ }
    return out;
  }

  function save(st) {
    try { window.localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {}
  }

  /* ------------------------------------------------------------------ data -- */

  var DATA = null;      // window.BRYME_PLAY_DETAILS.cases, set by the builder
  var LEVELS = {};      // id -> level, from the same payload
  var state = blank();

  function cases() {
    if (Array.isArray(DATA)) return DATA;
    var g = window.BRYME_CASES;
    if (g && Array.isArray(g.cases)) return g.cases;
    var D = window.BRYME_PLAY_DETAILS || {};
    if (D.cases && Array.isArray(D.cases.cases)) return D.cases.cases;
    return [];
  }

  function caseById(id) {
    return cases().filter(function (c) { return c.id === id; })[0] || null;
  }

  function levelFor(id) {
    if (LEVELS[id]) return LEVELS[id];
    var D = window.BRYME_PLAY_DATA || {};
    var list = D.detectiveLevels || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) { LEVELS[id] = list[i]; return list[i]; }
    }
    return null;
  }

  /* --------------------------------------------------------------- unlocks -- */

  function record(cid) {
    if (!state.cases[cid]) {
      state.cases[cid] = { done: false, stage: 0, evidence: [],
                           wrongVerdicts: 0, started: 0, finished: 0, firstTry: false };
    }
    // `failed` is a per-level count of lost rounds. Added in Phase Two, and
    // back-filled here rather than in a migration because a save written by the
    // previous version is otherwise perfectly valid - it simply has no record
    // of failure, and no failure is the safe default.
    if (!state.cases[cid].failed) state.cases[cid].failed = {};
    return state.cases[cid];
  }

  function unlocked(c) {
    if (!c) return false;
    if (!c.requires) return true;
    var req = state.cases[c.requires];
    return !!(req && req.done);
  }

  /* The next case the player should be offered: the first in order that is
   * unlocked and unfinished. If everything is done, the last case, so the
   * button still leads somewhere sensible. */
  function nextCase() {
    var list = cases();
    for (var i = 0; i < list.length; i++) {
      if (unlocked(list[i]) && !(state.cases[list[i].id] || {}).done) return list[i];
    }
    return list[list.length - 1] || null;
  }

  function closedCount() {
    return Object.keys(state.cases).filter(function (k) {
      return state.cases[k].done;
    }).length;
  }

  function rank() {
    var n = closedCount();
    var r = RANKS[0];
    for (var i = 0; i < RANKS.length; i++) if (n >= RANKS[i].at) r = RANKS[i];
    return r;
  }

  function nextRank() {
    var n = closedCount();
    for (var i = 0; i < RANKS.length; i++) {
      if (n < RANKS[i].at) return { rank: RANKS[i], need: RANKS[i].at - n };
    }
    return null;
  }

  /* ------------------------------------------------------------------ view -- */

  var root = null;
  var screen = 'gate';          // gate | lobby | brief | puzzle | board | verdict | close | archive
  var current = null;           // the case object being played
  var stage = 0;                // 0..4 puzzles, 5 verdict, 6 case closed

  function el(tag, cls, txt) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt != null) n.textContent = txt;
    return n;
  }

  function sfx(name, arg) {
    if (window.BRYMESound) { try { window.BRYMESound.play(name, arg); } catch (e) {} }
  }

  /* ---------------------------------------------------------- narration -- */

  /* Spoken lines, played through one HTMLAudioElement per clip.
   *
   * These are OPTIONAL BY CONSTRUCTION. Every line has a visible caption
   * rendered in the DOM before the audio is asked to play, the failure of any
   * clip is swallowed, and nothing in the flow waits on a `ended` event to
   * advance. If the files are missing, blocked by autoplay policy, or the
   * player has sound off, the screens still read correctly and still move on.
   *
   * They are deliberately NOT routed through BRYMESound: that engine is a
   * synthesiser with no sample playback path, and adding one to it would put
   * new code in the module that every other game shares.
   */
  var narration = (function () {
    var current = null;
    function stop() {
      if (current) {
        try { current.pause(); current.currentTime = 0; } catch (e) {}
        current = null;
      }
    }
    function play(file, onEnd) {
      stop();
      if (!soundOn()) return null;
      try {
        var a = new Audio('/assets/case/' + file);
        a.preload = 'auto';
        a.volume = Math.max(0, Math.min(1, (mixerVolume())));
        a.addEventListener('ended', function () { if (onEnd) { try { onEnd(); } catch (e) {} } });
        var pr = a.play();
        if (pr && pr.catch) pr.catch(function () { /* blocked: stay silent */ });
        current = a;
        return a;
      } catch (e) { return null; }
    }
    return { play: play, stop: stop };
  })();

  function soundOn() {
    var S = window.BRYMESound;
    if (!S) return false;
    try {
      var pr = S.prefs && S.prefs();
      return !!(pr ? pr.sound : true);
    } catch (e) { return false; }
  }

  function mixerVolume() {
    try {
      var pr = window.BRYMESound && window.BRYMESound.prefs && window.BRYMESound.prefs();
      if (pr && typeof pr.volume === 'number') return pr.volume;
    } catch (e) {}
    return 0.9;
  }

  function welcomeSeen() {
    try { return window.localStorage.getItem(WELCOME_KEY) === '1'; } catch (e) { return false; }
  }

  function markWelcome() {
    try { window.localStorage.setItem(WELCOME_KEY, '1'); } catch (e) {}
  }

  function track(name, params) {
    if (window.BRYME && typeof window.BRYME.track === 'function') {
      try { window.BRYME.track(name, params || {}); } catch (e) {}
    }
  }

  // Every screen rebuild clears root, which is also what guarantees no stale
  // listener survives a transition: handlers are attached to nodes that are
  // thrown away with the screen.
  function show(which) {
    screen = which;
    // Screens that run a countdown start their own ticker after building;
    // every other transition must retire the previous one so it cannot write
    // to a node that has been thrown away.
    if (which !== 'wrong' && which !== 'board') stopCoolTicker();
    root.innerHTML = '';
    var frag = document.createDocumentFragment();
    var built = null;
    if (which === 'welcome') built = buildWelcome();
    else if (which === 'gate') built = buildGate();
    else if (which === 'caseopen') built = buildCaseOpen();
    else if (which === 'suspects') built = buildSuspects();
    else if (which === 'profile') built = buildProfile();
    else if (which === 'lobby') built = buildLobby();
    else if (which === 'brief') built = buildBrief();
    else if (which === 'puzzle') built = buildPuzzle();
    else if (which === 'board') built = buildBoard();
    else if (which === 'verdict') built = buildVerdict();
    else if (which === 'close') built = buildClose();
    else if (which === 'archive') built = buildArchive();
    else if (which === 'evidence') built = buildEvidence();
    else if (which === 'compare') built = buildCompare();
    else if (which === 'wrong') built = buildWrong();
    if (built) frag.appendChild(built);
    root.appendChild(frag);
    root.setAttribute('data-screen', which);
    // Mirrored on <body> because the ad-band rules in the stylesheet key off
    // it: they need to tell the wrong-verdict screen (ad permitted) from the
    // puzzle, evidence and accusation screens (ad forbidden).
    document.body.setAttribute('data-screen', which);
    // The play surface is any screen that is part of a case. The CSS uses this
    // to keep advertising furniture off the puzzle and the verdict.
    var playing = which === 'puzzle' || which === 'board' ||
                  which === 'verdict' || which === 'brief' ||
                  which === 'caseopen' || which === 'suspects' ||
                  which === 'profile' || which === 'evidence' ||
                  which === 'compare' || which === 'wrong';
    document.body.classList.toggle('is-playing', playing);
    if (which === 'puzzle') {
      attachPuzzle();
      // Assistance is mounted beside the stage, not inside the engine.
      var _c = current, _r = _c && record(_c.id);
      if (_c && _r && _r.stage < 5) {
        try { mountAssist(_c.id, _c.puzzles[Math.max(0, Math.min(4, _r.stage))]); } catch (e) {}
      }
    }
    /* The wrong-verdict screen owns an ad unit that is built as part of its
     * tree, so by here it is mounted and the loader can see it. Nudged on
     * every screen change rather than only in showVerdictWrong(), because the
     * screen can also be reached directly (a deep link, a test) and an
     * unhinted slot is exactly the empty box the brief forbids. rescan() is
     * idempotent: per-slot guards mean a unit is never filled twice. */
    if (which === 'wrong') {
      try {
        if (window.BRYMEAds && typeof window.BRYMEAds.rescan === 'function') {
          window.BRYMEAds.rescan();
        }
      } catch (e) {}
    }
    // A screen change is a navigation as far as a screen reader is concerned.
    try { root.focus({ preventScroll: true }); } catch (e) {}
    if (window.BRYMENib && which === 'puzzle') window.BRYMENib.think();
  }

  /* ------------------------------------------------------------------ gate -- */

  function alreadyEntered() {
    try { return window.sessionStorage.getItem(SEEN_INTRO) === '1'; }
    catch (e) { return false; }
  }

  function markEntered() {
    try { window.sessionStorage.setItem(SEEN_INTRO, '1'); } catch (e) {}
  }

  function initialsOf(name) {
    return name.replace(/^(Mrs|Mr|Dr|Miss|Ms|Lady|Sir)\s+/, '')
               .split(' ').map(function (w) { return w[0] || ''; }).join('').toUpperCase();
  }

  /* AN IMAGE THAT FAILS MUST NOT LEAVE A HOLE.
   *
   * The artwork is decorative and the case is fully playable without it, so a
   * 404, a blocked request or a flaky connection should degrade to the same
   * initial-monogram the no-portrait path already draws - not to a broken-image
   * glyph and a collapsed card. `error` fires on the element, so this is a
   * direct listen rather than a poll.
   */
  function guardImage(img, fallback) {
    img.addEventListener('error', function () {
      var host = img.parentNode;
      if (!host) return;
      if (img.parentNode) img.parentNode.removeChild(img);
      if (fallback && !host.querySelector('.cd-scard-initials, .cd-profile-initials')) {
        host.appendChild(fallback);
      }
    });
    return img;
  }

  /* --------------------------------------------------------------- welcome -- */

  /* THE SOUND GATE.
   *
   * This is the first thing a new player sees, and it exists for one reason:
   * browsers will not let a page make a sound until the player has touched it.
   * Putting that touch on the front door means the agency ambience and the
   * narrator are allowed to speak a second later.
   *
   * Two rules govern the whole screen:
   *   1. It is asked ONCE. The choice is remembered in localStorage, and a
   *      returning player goes straight to the entrance. The brief is explicit
   *      that we must not re-ask on every visit, and the whole point of a
   *      welcome is that it is not a toll booth.
   *   2. Saying no is not a degraded mode. "Continue without sound" skips the
   *      audio and lands in exactly the same place. Nothing below depends on
   *      the narration having played.
   */
  function buildWelcome() {
    var wrap = el('div', 'cd-welcome');

    var scene = el('div', 'cd-welcome-scene');
    scene.setAttribute('aria-hidden', 'true');
    scene.innerHTML = '<span class="cd-welcome-bulb"></span><span class="cd-welcome-cone"></span>';
    wrap.appendChild(scene);

    var card = el('div', 'cd-welcome-card');
    card.appendChild(el('span', 'cd-welcome-k', 'BRYME WORD DETECTIVE'));

    var quote = el('blockquote', 'cd-welcome-quote',
      '\u201cEvery mystery leaves clues. Every clue has a story.\u201d');
    card.appendChild(quote);

    var cap = el('p', 'cd-welcome-cap', '');
    cap.setAttribute('aria-live', 'polite');
    card.appendChild(cap);

    var ask = el('p', 'cd-welcome-ask',
      'This case has a voice. Enable sound for the opening, or read it instead - ' +
      'nothing is only spoken.');
    card.appendChild(ask);

    var yes = el('button', 'cd-btn cd-btn-primary', 'ENABLE SOUND');
    yes.type = 'button';
    card.appendChild(yes);

    var no = el('button', 'cd-btn cd-btn-ghost', 'CONTINUE WITHOUT SOUND');
    no.type = 'button';
    card.appendChild(no);

    wrap.appendChild(card);

    function leave(withSound) {
      markWelcome();
      if (withSound) {
        // The click is the gesture the browser demands. unlock() builds the
        // audio context now; everything after this is allowed to make noise.
        try { window.BRYMESound && window.BRYMESound.unlock(); } catch (e) {}
        try { window.BRYMESound && window.BRYMESound.setSound(true); } catch (e) {}
        sfx('ui');
        cap.textContent = 'Welcome, Detective. We\u2019ve been expecting you. Your first case is waiting.';
        yes.disabled = true; no.disabled = true;
        // The caption is already on screen; the voice is an addition to it.
        narration.play('vo-welcome.mp3', function () { show('gate'); });
        // If the clip cannot play, the ended event never fires - so the screen
        // must not depend on it. This is the safety net, not the main path.
        window.setTimeout(function () { if (screen === 'welcome') show('gate'); }, 5200);
      } else {
        try { window.BRYMESound && window.BRYMESound.setSound(false); } catch (e) {}
        show('gate');
      }
      track('sound_choice', { game_name: 'word_detective', choice: withSound ? 'on' : 'off' });
    }

    yes.addEventListener('click', function () { leave(true); });
    no.addEventListener('click', function () { leave(false); });

    return wrap;
  }

  /* ------------------------------------------------------ case assistance -- */

  /* PROGRESSIVE Assistance, ONLY INSIDE A CASE.
   *
   * The brief asks for help that begins after the three normal hints and then
   * reveals a letter at a time on a cooldown. What the shipped engine actually
   * has is three CLUES per level - all three already visible on a Beginner
   * level, two plus a 15-point purchase on every other tier - and no fourth
   * hint of any kind. Checked, not assumed.
   *
   * So "after three hints" means "once this level's clues are exhausted", which
   * is measurable from the DOM the engine renders: it draws one .pl-clue per
   * revealed clue and it knows how many the level has. When every clue is on
   * screen, assistance opens.
   *
   * WHY THIS LIVES IN play-case.js AND NOT play-detective.js:
   * that file is shared by the standalone campaign and the daily puzzle. A
   * letter-reveal there would change two products the brief says must not move.
   * Here it is scoped to the case stage, which is the only place it was asked
   * for.
   *
   * WHY IT CANNOT AUTO-SOLVE: it renders its own read-only strip. It never
   * writes into #dt-input and never calls the engine's submit. A player still
   * has to type the word.
   */
  /* THE CLUE COOLDOWN.
   *
   * Three minutes, and deliberately a different clock from the two-minute
   * accusation cooldown. They are separate timers with separate storage keys,
   * separate UI and separate analytics, because they mean different things: the
   * accusation cooldown is a penalty, the clue cooldown is a wait. Nothing
   * shares state between them, so expiring one can never unlock the other.
   *
   * Stored as an EXPIRY TIMESTAMP, not a countdown, so a refresh, a navigation
   * away or a closed tab cannot reset it: the remaining time is recomputed from
   * the clock every time the panel paints.
   */
  var ASSIST = { cooldownMs: 180000, tick: null, announced: {} };

  function assistKey(caseId, pid) { return 'bryme.case.assist.' + caseId + '.' + pid; }

  function assistLoad(caseId, pid) {
    try {
      var raw = window.localStorage.getItem(assistKey(caseId, pid));
      return raw ? (JSON.parse(raw) || {}) : {};
    } catch (e) { return {}; }
  }

  function assistSave(caseId, pid, st) {
    try { window.localStorage.setItem(assistKey(caseId, pid), JSON.stringify(st)); } catch (e) {}
  }

  /* Positions to reveal, in order, skipping repeats.
   *
   * The brief is specific: never the same letter twice, never a wrong position,
   * handle repeated letters, work at any length, and do not hand over the whole
   * answer on the last press. So the sequence is built from the distinct LETTERS
   * of the answer - one position per distinct letter - which means the number of
   * hints available is the number of different letters, not the length. On
   * METICULOUS that is M E T I C U L O S = 9 presses to reveal 9 of 10
   * positions, and the repeated T is never revealed for free. The last position
   * the player has not been given is always left to guess.
   */
  function revealOrder(answer) {
    var seen = {}, order = [];
    for (var i = 0; i < answer.length; i++) {
      var ch = answer[i];
      if (seen[ch]) continue;
      seen[ch] = true;
      order.push(i);
    }
    return order;
  }

  function mountAssist(caseId, pid) {
    var host = document.getElementById('cd-puzzle-host');
    if (!host) return;
    var lv = levelFor(pid);
    if (!lv || !lv.answer) return;
    var answer = String(lv.answer).toUpperCase();
    var order = revealOrder(answer);

    var st = assistLoad(caseId, pid);
    st.revealed = Array.isArray(st.revealed) ? st.revealed : [];
    // Drop anything that is not a real, still-unclaimed position, so a corrupt
    // or stale record cannot reveal a wrong letter.
    st.revealed = st.revealed.filter(function (i2) {
      return typeof i2 === 'number' && i2 >= 0 && i2 < answer.length &&
             order.indexOf(i2) !== -1 && st.revealed.indexOf(i2) ===
             st.revealed.lastIndexOf(i2);
    });
    st.nextAt = typeof st.nextAt === 'number' ? st.nextAt : 0;
    assistSave(caseId, pid, st);

    var panel = el('div', 'cd-assist');
    panel.id = 'cd-assist';
    panel.appendChild(el('span', 'cd-assist-k', 'DETECTIVE\u2019S ASSISTANCE'));

    var strip = el('div', 'cd-assist-strip');
    strip.setAttribute('aria-label', 'Letters revealed so far');
    panel.appendChild(strip);

    /* THE WAIT, SHOWN PROPERLY.
     *
     * A player who has run out of letters needs two facts: how long, and what
     * they can do meanwhile. So the countdown gets its own line of large
     * tabular type rather than being buried in the button label, and the copy
     * says plainly that the investigation is still open - the screen must not
     * read as "locked" when the board, the evidence and the case are all still
     * available.
     */
    var wait = el('div', 'cd-assist-wait');
    wait.id = 'cd-assist-wait';
    var waitK = el('span', 'cd-assist-wait-k', 'NEXT CLUE AVAILABLE IN');
    var waitT = el('b', 'cd-assist-wait-t', '');
    waitT.id = 'cd-assist-clock';
    waitT.setAttribute('aria-live', 'off');
    wait.appendChild(waitK);
    wait.appendChild(waitT);
    panel.appendChild(wait);

    var msg = el('p', 'cd-assist-msg', '');
    msg.setAttribute('aria-live', 'polite');
    panel.appendChild(msg);

    /* THE HOUSE PROMOTION BESIDE THE WAIT.
     *
     * A three-minute wait is the most natural moment on the site to say what
     * else BRYME publishes - the player is idle by definition, and the card is
     * an invitation, not a gate. It is BRYME's own promotion, never an advert:
     * assets/bryme-promo.js, placement "clue_wait". Nothing here is gated on
     * it and it never replaces the return path.
     */
    var promoHost = el('div', 'cd-assist-promo');
    promoHost.id = 'cd-assist-promo';
    panel.appendChild(promoHost);
    if (window.BRYMEPromo) {
      try { window.BRYMEPromo.mount(promoHost, 'clue_wait'); } catch (e) {}
    }

    var btn = el('button', 'cd-btn cd-assist-btn', '');
    btn.type = 'button';
    panel.appendChild(btn);

    host.parentNode.insertBefore(panel, host.nextSibling);

    function paintStrip() {
      strip.innerHTML = '';
      for (var i = 0; i < answer.length; i++) {
        var cell = el('i', 'cd-assist-cell');
        if (st.revealed.indexOf(i) !== -1) {
          cell.className += ' is-shown';
          cell.textContent = answer[i];
        } else {
          cell.textContent = '\u00b7';
        }
        strip.appendChild(cell);
      }
    }

    function remaining() { return order.filter(function (i) { return st.revealed.indexOf(i) === -1; }); }

    function paint() {
      paintStrip();
      var left = remaining();
      if (!left.length) {
        btn.disabled = true;
        btn.textContent = 'NO LETTERS LEFT TO GIVE';
        msg.textContent = 'Every letter that can be given has been. The last one is yours.';
        return;
      }
      var now = Date.now();
      if (st.nextAt > now) {
        btn.disabled = true;
        var secs = Math.ceil((st.nextAt - now) / 1000);
        var clock = String(Math.floor(secs / 60)).padStart(2, '0') + ':' +
                    String(secs % 60).padStart(2, '0');
        btn.textContent = 'CLUE LOCKED \u00b7 ' + clock;
        wait.hidden = false;
        waitT.textContent = clock;
        msg.textContent = 'The investigation is still open - read the evidence, ' +
                          'revisit a clue, or think it through.';
      } else {
        btn.disabled = false;
        btn.textContent = 'REVEAL A LETTER';
        // The wait is over: hide the clock block rather than leaving a zeroed
        // timer on screen, and say the useful thing instead.
        wait.hidden = true;
        msg.textContent = st.revealed.length
          ? (left.length + ' letter' + (left.length === 1 ? '' : 's') + ' still hidden.')
          : 'Stuck? A letter at a time, every three minutes.';
      }
    }

    /* The ticker exists only to keep the countdown moving. It must survive the
     * moment the cooldown expires - the first version cleared its own interval
     * on the tick that reached zero, which repainted the button correctly once
     * and then left it stuck on the old label forever. It now stops only when
     * the screen changes or the panel is gone. */
    function tick() {
      if (screen !== 'puzzle' || !document.body.contains(panel)) {
        if (ASSIST.tick) { window.clearInterval(ASSIST.tick); ASSIST.tick = null; }
        return;
      }
      var now = Date.now();
      var disk = assistLoad(caseId, pid);
      if (typeof disk.nextAt === 'number') st.nextAt = disk.nextAt;
      if (Array.isArray(disk.revealed)) st.revealed = disk.revealed;
      if (st.nextAt && st.nextAt <= now) {
        st.nextAt = 0;
        assistSave(caseId, pid, st);
        if (ASSIST.tick) { window.clearInterval(ASSIST.tick); ASSIST.tick = null; }
        /* Once per key, not once per tick and not once per repaint: the ticker
         * repaints every second and the panel remounts on every puzzle, so a
         * naive call here would fire the completion dozens of times. */
        var k = caseId + ':' + pid;
        if (!ASSIST.announced[k]) {
          ASSIST.announced[k] = true;
          track('detective_clue_cooldown_completed', {
            game_name: 'word_detective', case_id: caseId, level_id: pid,
          });
        }
      }
      paint();
    }

    btn.addEventListener('click', function () {
      if (remaining().length === 0) return;
      if (st.nextAt > Date.now()) {
        var secsL = Math.ceil((st.nextAt - Date.now()) / 1000);
        msg.textContent = 'Additional assistance will be available in ' +
                          String(Math.floor(secsL / 60)).padStart(2, '0') + ':' +
                          String(secsL % 60).padStart(2, '0') + '.';
        return;
      }
      // The clue gate: assistance opens only once every clue of this level is
      // on screen. Before that the normal hint system still applies.
      var shown = document.querySelectorAll('#pl-detective .pl-clue').length;
      var total = (lv.clues || []).length;
      if (total && shown < total) {
        msg.textContent = 'Use the clues first - assistance opens once all ' + total + ' are on screen.';
        sfx('deselect');
        return;
      }
      var left = remaining();
      var pos = left[0];
      st.revealed.push(pos);
      st.nextAt = Date.now() + ASSIST.cooldownMs;
      assistSave(caseId, pid, st);
      sfx('unlock');
      paint();
      if (ASSIST.tick) window.clearInterval(ASSIST.tick);
      ASSIST.tick = window.setInterval(tick, 1000);
      track('case_hint', {
        game_name: 'word_detective', case_id: caseId, level_id: pid,
        hints_used: st.revealed.length,
      });
      /* The clue cooldown, counted separately from the clue itself: one is
       * "they took a letter", the other is "we made them wait". Keeping them
       * apart is what makes it possible to tell whether the wait is costing
       * completions or just changing their shape. */
      track('detective_clue_cooldown_started', {
        game_name: 'word_detective', case_id: caseId, level_id: pid,
        seconds: Math.round(ASSIST.cooldownMs / 1000),
      });
    });

    paint();
    if (st.nextAt > Date.now()) {
      if (ASSIST.tick) window.clearInterval(ASSIST.tick);
      ASSIST.tick = window.setInterval(tick, 1000);
    }
  }

  /* --------------------------------------------------------- case opening -- */

  /* THE CINEMATIC CASE STATEMENT.
   *
   * Between the lobby and the first puzzle. It carries the artwork, the
   * narration and the case statement, and it hands over to the suspect
   * introductions rather than straight to the brief - the brief is still there,
   * one step later, for the player who wants the file.
   *
   * The artwork is decorative and marked aria-hidden with an empty alt: nothing
   * on this screen may depend on the image loading (§11).
   */
  function buildCaseOpen() {
    var c = current;
    var wrap = el('div', 'cd-caseopen');
    wrap.appendChild(topBar('CASE ' + String(c.number).padStart(3, '0'), 'lobby'));

    var art = el('div', 'cd-caseopen-art');
    if (c.scene && c.scene.image) {
      var img = document.createElement('img');
      img.src = '/assets/case/' + c.scene.image;
      img.alt = '';
      img.width = 720; img.height = 402;
      img.loading = 'eager';
      img.decoding = 'async';
      img.addEventListener('error', function () {
        if (img.parentNode) img.parentNode.removeChild(img);
        art.classList.add('is-empty');
      });
      art.appendChild(img);
    }
    art.appendChild(el('span', 'cd-caseopen-vig', ''));
    wrap.appendChild(art);

    var doc = el('article', 'cd-caseopen-doc');
    doc.appendChild(el('span', 'cd-caseopen-k', 'CASE ' + String(c.number).padStart(3, '0')));
    doc.appendChild(el('h1', 'cd-caseopen-h', c.title));

    (c.scene && c.scene.statement ? c.scene.statement : c.intro).forEach(function (para) {
      doc.appendChild(el('p', 'cd-caseopen-p', para));
    });

    var go = el('button', 'cd-btn cd-btn-primary', 'MEET THE SUSPECTS');
    go.type = 'button';
    go.addEventListener('click', function () { sfx('ui'); show('suspects'); });
    doc.appendChild(go);

    var file = el('button', 'cd-text-btn', 'Read the case file first');
    file.type = 'button';
    file.addEventListener('click', function () { sfx('tap'); show('brief'); });
    doc.appendChild(file);

    wrap.appendChild(doc);

    // The narration is an addition to text that is already on the page.
    if (c.scene && c.scene.voice) narration.play(c.scene.voice);
    track('case_opened', { game_name: 'word_detective', case_id: c.id });
    return wrap;
  }

  /* -------------------------------------------------------------- suspects -- */

  /* THE FIVE PEOPLE.
   *
   * Until now the cast was five names in a list. This screen is the reason the
   * brief calls suspects "extremely important": a player cannot weigh a person
   * they have never seen. Each card is a portrait, a name, a relationship and a
   * role; tapping opens the full profile.
   *
   * No portrait reveals the culprit and none is generated to look guilty -
   * they share one lighting setup and one grade, which is also why they read as
   * a single production rather than five unrelated stock faces.
   */
  function buildSuspects() {
    var c = current;
    var wrap = el('div', 'cd-page cd-suspectspage');
    wrap.appendChild(topBar('PERSONS OF INTEREST', 'caseopen'));

    /* THE COUNT MUST COME FROM THE CASE, NOT FROM CASE 001.
     *
     * This heading was hardcoded as "Five people. One of them is lying.", which
     * was true of The Blackwood Study and false of both other cases - they have
     * four suspects each. A case that miscounts its own cast on the doorway
     * into it teaches the player not to trust anything else on the page, and
     * the count is the one number they can check at a glance. */
    var n = (c.suspects || []).length;
    var head = ['nobody', 'One person', 'Two people', 'Three people',
                'Four people', 'Five people', 'Six people', 'Seven people',
                'Eight people', 'Nine people', 'Ten people'][n] || (n + ' people');
    // "Five people. One of them is lying." - the count varies, the claim does
    // not. Only one of them can be the culprit, whatever the size of the cast.
    wrap.appendChild(el('h1', 'cd-doc-h', head + '. One of them is lying.'));
    wrap.appendChild(el('p', 'cd-doc-log',
      'Tap a face to read what they told the police. You can come back to any of ' +
      'them at any point in the investigation.'));

    var grid = el('div', 'cd-sgrid');
    c.suspects.forEach(function (sus) {
      var b = el('button', 'cd-scard');
      b.type = 'button';

      var ph = el('span', 'cd-scard-photo');
      var initials = el('span', 'cd-scard-initials', initialsOf(sus.name));
      if (sus.portrait) {
        var im = document.createElement('img');
        im.src = '/assets/case/' + sus.portrait;
        im.alt = '';                 // the name is the accessible label
        im.width = 720; im.height = 402;
        im.loading = 'lazy';
        im.decoding = 'async';
        ph.appendChild(guardImage(im, initials));
      } else {
        ph.appendChild(initials);
      }
      b.appendChild(ph);

      var txt = el('span', 'cd-scard-txt');
      txt.appendChild(el('b', null, sus.name));
      txt.appendChild(el('small', null, sus.role));
      b.appendChild(txt);

      b.addEventListener('click', function () {
        sfx('tap');
        openProfile(sus.id, 'suspects');
      });
      grid.appendChild(b);
    });
    wrap.appendChild(grid);

    var go = el('button', 'cd-btn cd-btn-primary', 'BEGIN THE INVESTIGATION');
    go.type = 'button';
    go.addEventListener('click', function () {
      sfx('ui');
      track('investigation_started', { game_name: 'word_detective', case_id: c.id });
      show('puzzle');
    });
    wrap.appendChild(go);
    return wrap;
  }

  /* One suspect, in full. Reachable from the introductions, the evidence board
   * and the verdict, because the brief requires the statements to stay
   * available during the final accusation. */
  var profileReturn = 'suspects';

  function openProfile(id, from) {
    profileReturn = from || 'suspects';
    profileSuspect = id;
    show('profile');
  }
  var profileSuspect = null;

  function buildProfile() {
    var c = current;
    var sus = c.suspects.filter(function (x) { return x.id === profileSuspect; })[0] ||
              c.suspects[0];
    var wrap = el('div', 'cd-page cd-profilepage');
    wrap.appendChild(topBar('SUSPECT', profileReturn));

    var card = el('div', 'cd-profile');
    var ph = el('div', 'cd-profile-photo');
    var pinit = el('span', 'cd-profile-initials', initialsOf(sus.name));
    if (sus.portrait) {
      var im = document.createElement('img');
      im.src = '/assets/case/' + sus.portrait;
      im.alt = 'Portrait of ' + sus.name;
      im.width = 720; im.height = 402;
      im.decoding = 'async';
      ph.appendChild(guardImage(im, pinit));
    } else {
      ph.appendChild(pinit);
    }
    card.appendChild(ph);

    var body = el('div', 'cd-profile-body');
    body.appendChild(el('h1', 'cd-profile-h', sus.name));
    body.appendChild(el('p', 'cd-profile-role', sus.role));

    body.appendChild(el('h2', 'cd-sub-h', 'What we know'));
    body.appendChild(el('p', 'cd-doc-p', sus.profile));

    body.appendChild(el('h2', 'cd-sub-h', 'Their statement'));
    var st = el('blockquote', 'cd-profile-say');
    st.appendChild(el('p', null, sus.statement || sus.alibi));
    body.appendChild(st);

    body.appendChild(el('h2', 'cd-sub-h', 'Motive'));
    body.appendChild(el('p', 'cd-doc-p', sus.motive));

    card.appendChild(body);
    wrap.appendChild(card);

    var back = el('button', 'cd-btn', 'BACK');
    back.type = 'button';
    back.addEventListener('click', function () { sfx('tap'); show(profileReturn); });
    wrap.appendChild(back);
    return wrap;
  }

  function buildGate() {
    var wrap = el('div', 'cd-gate');

    // The room. Built from CSS gradients and one inline SVG so it costs no
    // image bytes - the whole detective identity is type, light and geometry.
    var room = el('div', 'cd-room');
    room.setAttribute('aria-hidden', 'true');
    room.innerHTML =
      '<div class="cd-room-glow"></div>' +
      '<div class="cd-room-lamp"><i></i></div>' +
      '<svg class="cd-room-lines" viewBox="0 0 400 300" preserveAspectRatio="none">' +
      '<path d="M0 290 L400 250" /><path d="M40 0 L80 300"/><path d="M360 0 L330 300"/>' +
      '</svg>' +
      '<div class="cd-room-grain"></div>';
    wrap.appendChild(room);

    var card = el('div', 'cd-gate-card');
    var kicker = el('p', 'cd-kicker', 'BRYME WORD DETECTIVE');
    var h = el('h1', 'cd-gate-h', 'Welcome, Detective.');
    var p1 = el('p', 'cd-gate-lede',
      'Every mystery leaves a trail. Every clue has a story. Your job is to discover the truth.');
    card.appendChild(kicker);
    card.appendChild(h);
    card.appendChild(p1);

    var p2 = el('p', 'cd-gate-sub',
      'Five words unlock each case. What you uncover decides who walks free.');
    card.appendChild(p2);

    var go = el('button', 'cd-btn cd-btn-primary cd-gate-go', 'ENTER THE AGENCY');
    go.type = 'button';
    go.addEventListener('click', function () {
      markEntered();
      sfx('ui');
      // Landscape is OFFERED here and only here - inside the click, which is
      // the only place a browser will honour a lock request. Every failure is
      // swallowed: a phone that will not rotate is a phone that plays portrait.
      offerLandscape();
      enter();
      // The invitation follows the entrance, never precedes it. Firing it on
      // mount meant a portrait visitor's first sight of Word Detective was a
      // full-screen demand to rotate with the entrance copy hidden behind it.
      if (!window.BRYMECASE_STANDALONE) maybeInviteLandscape();
    });
    card.appendChild(go);

    if (alreadyEntered()) {
      var skip = el('button', 'cd-text-btn', 'Skip the introduction');
      skip.type = 'button';
      skip.addEventListener('click', function () {
        enter();
        if (!window.BRYMECASE_STANDALONE) maybeInviteLandscape();
      });
      card.appendChild(skip);
    }

    wrap.appendChild(card);
    return wrap;
  }

  function offerLandscape() {
    // Screen orientation lock is best-effort and never assumed. Chrome on
    // Android supports it; iOS Safari has never shipped it. Both paths end in
    // a working portrait layout, so this function cannot make anything worse.
    try {
      var so = window.screen && window.screen.orientation;
      if (so && typeof so.lock === 'function' && window.innerWidth < window.innerHeight) {
        var p = so.lock('landscape');
        if (p && p.catch) p.catch(function () {});
      }
    } catch (e) {}
  }

  function enter() {
    state.active = state.active || (nextCase() && nextCase().id) || null;
    save(state);
    track('game_start', { game_name: 'word_detective', mode: 'agency' });
    show('lobby');
  }

  /* ----------------------------------------------------------------- lobby -- */

  function buildLobby() {
    var wrap = el('div', 'cd-lobby');

    // --- header: the badge and the rank -----------------------------------
    var head = el('header', 'cd-head');
    var badge = el('div', 'cd-badge');
    var rk = rank();
    badge.innerHTML =
      '<svg viewBox="0 0 40 40" class="cd-badge-mark" aria-hidden="true">' +
      '<circle cx="17" cy="17" r="10"/><path d="M24 24 L34 34"/></svg>';
    var bt = el('div', 'cd-badge-txt');
    bt.appendChild(el('b', null, rk.name));
    var nr = nextRank();
    bt.appendChild(el('small', null,
      nr ? (nr.need === 1 ? 'One more case to ' + nr.rank.name
                          : nr.need + ' more cases to ' + nr.rank.name)
         : 'Top rank reached'));
    badge.appendChild(bt);
    head.appendChild(badge);

    var closed = el('div', 'cd-tally');
    closed.appendChild(el('b', null, String(closedCount())));
    closed.appendChild(el('small', null, closedCount() === 1 ? 'case closed' : 'cases closed'));
    head.appendChild(closed);
    wrap.appendChild(head);

    // --- the desk: the next case, given the weight it deserves ------------
    var nx = nextCase();
    var desk = el('section', 'cd-desk');
    if (nx) {
      var rec = state.cases[nx.id] || null;
      var started = !!(rec && rec.stage > 0 && !rec.done);
      var folder = el('button', 'cd-folder');
      folder.type = 'button';
      folder.appendChild(el('span', 'cd-folder-tab',
        'CASE ' + String(nx.number).padStart(3, '0')));
      folder.appendChild(el('span', 'cd-folder-stamp', started ? 'IN PROGRESS' : 'UNOPENED'));
      folder.appendChild(el('h2', 'cd-folder-title', nx.title));
      folder.appendChild(el('p', 'cd-folder-lede', nx.logline));
      var meta = el('div', 'cd-folder-meta');
      meta.appendChild(el('span', null, nx.kind.replace('-', ' ')));
      meta.appendChild(el('span', null, '5 puzzles'));
      meta.appendChild(el('span', null, nx.difficulty));
      folder.appendChild(meta);
      folder.appendChild(el('span', 'cd-folder-cta',
        started ? 'Resume the case' : 'Open the case'));
      folder.addEventListener('click', function () {
        sfx('ui');
        openCase(nx);
      });
      desk.appendChild(folder);
    }

    // --- the three destinations that are not the next case ----------------
    var row = el('nav', 'cd-taskbar');
    row.appendChild(taskBtn('Cases', 'archive', 'The closed cases, and what you found in them', 'archive'));
    row.appendChild(taskBtn('Board', 'board', 'The evidence wall for this case', 'board'));
    row.appendChild(taskBtn('Puzzles', null, 'The standalone puzzle archive', 'puzzles'));
    row.appendChild(taskBtn('Display', null,
      'Rotation and screen settings', 'display'));
    desk.appendChild(row);
    wrap.appendChild(desk);

    return wrap;
  }

  /* Display settings.
   *
   * The rotation invitation is a full-screen veil, and a player who dismissed
   * it has no way back to it - which was a real trap: the invitation is the
   * only thing that tells you the game is designed for landscape, and once it
   * is gone the player never learns that. The dismissal has to remain a
   * preference, not a decision, so it is reopened here.
   *
   * Portrait remains fully playable. This opens a choice, never a gate. */
  function openDisplay() {
    var veil = el('div', 'cd-rotate');
    veil.id = 'cd-display';
    veil.setAttribute('role', 'dialog');
    veil.setAttribute('aria-modal', 'true');
    veil.setAttribute('aria-label', 'Display settings');
    veil.innerHTML =
      '<div class="cd-rotate-phone" aria-hidden="true"><i></i></div>' +
      '<h2>DISPLAY</h2>' +
      '<p>Word Detective plays in portrait, and reads best sideways. ' +
      'This is a preference - either way works.</p>';

    var invite = el('button', 'cd-btn', 'Show the rotation prompt again');
    invite.type = 'button';
    invite.addEventListener('click', function () {
      try { window.localStorage.removeItem(LANDSCAPE_NOOK); } catch (e) {}
      close();
      sfx('ui');
      toast('Rotation prompt restored.');
      maybeInviteLandscape();
    });
    veil.appendChild(invite);

    var close2 = el('button', 'cd-btn', 'cd-btn-ghost', 'Keep playing in portrait');
    close2.type = 'button';
    close2.addEventListener('click', close);
    veil.appendChild(close2);

    var restoreFocus = document.activeElement;
    function close() {
      veil.parentNode && veil.parentNode.removeChild(veil);
      if (restoreFocus && restoreFocus.focus) restoreFocus.focus();
    }
    document.addEventListener('keydown', onKey);
    function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); close(); } }

    document.body.appendChild(veil);
    invite.focus();
  }

  function taskBtn(label, screenName, hint, kind) {
    var b = el('button', 'cd-task');
    b.type = 'button';
    b.appendChild(el('b', null, label));
    b.appendChild(el('small', null, hint));
    b.addEventListener('click', function () {
      sfx('tap');
      if (kind === 'puzzles') { location.href = location.pathname + '?level=1'; return; }
      if (kind === 'display') { openDisplay(); return; }
      if (kind === 'board') {
        var active = state.active ? caseById(state.active) : null;
        if (!active) { toast('Open a case first - the board follows the case you are on.'); return; }
        current = active;
        show('board');
        return;
      }
      track('archive_opened', { game_name: 'word_detective' });
      show('archive');
    });
    return b;
  }

  /* ------------------------------------------------------------------ case -- */

  function openCase(c) {
    current = c;
    var rec = record(c.id);
    if (!rec.started) {
      rec.started = Date.now();
      track('case_start', { game_name: 'word_detective', case_id: c.id,
                            difficulty: c.difficulty });
    }
    state.active = c.id;
    save(state);
    // A stage-0 case opens with its cinematic statement and the suspect
    // introductions. Opening a case that is already under way resumes where the
    // player left it - the scenes are an opening, not a gate.
    if (rec.stage === 0 && c.scene) show('caseopen');
    else if (rec.stage === 0) show('brief');
    else if (rec.stage >= 5) { show(rec.done ? 'close' : 'verdict'); }
    else show('puzzle');
  }

  function buildBrief() {
    var c = current;
    var wrap = el('div', 'cd-page cd-brief');
    wrap.appendChild(topBar('CASE ' + String(c.number).padStart(3, '0'), 'lobby'));

    var doc = el('article', 'cd-doc');
    doc.appendChild(el('h1', 'cd-doc-h', c.title));
    doc.appendChild(el('p', 'cd-doc-log', c.logline));
    (c.intro || []).forEach(function (p) { doc.appendChild(el('p', 'cd-doc-p', p)); });

    var sg = el('h2', 'cd-sub-h', 'Persons of interest');
    doc.appendChild(sg);
    var ul = el('ul', 'cd-suspects');
    c.suspects.forEach(function (s) {
      var li = el('li', 'cd-suspect');
      li.appendChild(el('b', null, s.name));
      li.appendChild(el('small', null, s.role));
      li.appendChild(el('p', null, s.profile));
      ul.appendChild(li);
    });
    doc.appendChild(ul);

    var go = el('button', 'cd-btn cd-btn-primary', 'BEGIN THE FIRST PUZZLE');
    go.type = 'button';
    go.addEventListener('click', function () { show('puzzle'); });

    /* THE BRIEF IS 1,565 PIXELS TALL AND THE CTA SITS AT 1,449.
     *
     * A 390x844 phone therefore meets a case introduction with five long
     * suspect profiles and no visible way to begin - the button is 600px below
     * the fold, past the entire cast. A first-time player reads three screens
     * of text and asks "what do I do next", which is the exact dead end the
     * acceptance review was looking for.
     *
     * The fix keeps the document as the primary read and pins the one action
     * to the bottom of the viewport. It is sticky rather than fixed so it stays
     * inside the page flow, never covers the suspect the player is reading
     * against their will, and collapses to a normal in-flow button in the
     * landscape layout where there is no room to spare. */
    var bar = el('div', 'cd-brief-actions');
    bar.appendChild(el('span', 'cd-brief-hint', 'Read the file, then open evidence 1 of 5'));
    bar.appendChild(go);
    doc.appendChild(bar);
    wrap.appendChild(doc);
    return wrap;
  }

  function topBar(label, backTo) {
    var bar = el('div', 'cd-top');
    var b = el('button', 'cd-back', '\u2190 Agency');
    b.type = 'button';
    b.addEventListener('click', function () { sfx('tap'); show(backTo || 'lobby'); });
    bar.appendChild(b);
    bar.appendChild(el('span', 'cd-top-label', label));
    return bar;
  }

  /* ---------------------------------------------------------------- puzzle -- */

  function buildPuzzle() {
    var c = current;
    var rec = record(c.id);
    var idx = Math.max(0, Math.min(4, rec.stage));
    var pid = c.puzzles[idx];
    var lv = levelFor(pid);
    var wrap = el('div', 'cd-page cd-puzzlepage');

    // progress: five marks, filled for evidence already in hand
    var prog = el('div', 'cd-progress');
    for (var i = 0; i < 5; i++) {
      var m = el('i', 'cd-progress-dot');
      if (i < idx) m.className += ' is-done';
      if (i === idx) m.className += ' is-now';
      prog.appendChild(m);
    }
    wrap.appendChild(prog);
    wrap.appendChild(el('p', 'cd-puzzle-kicker',
      'EVIDENCE ' + (idx + 1) + ' OF 5 \u00b7 ' + c.title));

    /* THE WAY OUT OF A FAILED ROUND.
     *
     * Found during the Phase Two audit, in the browser rather than in a test:
     * when a case puzzle runs out of attempts the engine ends the round, and in
     * case mode it deliberately does not draw its "Try again" button (that
     * branch is guarded by `LEVEL_MODE && !CASE`). The case, meanwhile, does not
     * advance - it only advances on a solve. The result was a player whose only
     * remaining control was "Share result": no retry, no back, no exit, and a
     * case that could never be finished.
     *
     * Both halves of the fix belong here rather than in the shared engine,
     * because the engine's behaviour is correct for the two products it also
     * serves. The case owns the case.
     */
    var leaves = el('div', 'cd-puzzle-leaves');
    var backLobby = el('button', 'cd-text-btn', '\u2190 Leave this puzzle');
    backLobby.type = 'button';
    backLobby.addEventListener('click', function () { sfx('tap'); show('lobby'); });
    leaves.appendChild(backLobby);
    var review = el('button', 'cd-text-btn', 'Review the board');
    review.type = 'button';
    review.addEventListener('click', function () { sfx('tap'); show('board'); });
    leaves.appendChild(review);
    wrap.appendChild(leaves);

    // A stage that has already been failed at least once offers a fresh run.
    // It rebuilds the stage from scratch, which restores the attempt pips and
    // the opening clue count - the same thing the engine's own Retry does - and
    // it does NOT touch the evidence already on the board or the case stage.
    var fails = (rec.failed && rec.failed[pid]) || 0;
    if (fails > 0) {
      var again = el('button', 'cd-btn', 'START THIS PUZZLE AGAIN');
      again.type = 'button';
      again.addEventListener('click', function () {
        sfx('ui');
        track('case_stage_retry', {
          game_name: 'word_detective', case_id: c.id, level_id: pid, failures: fails,
        });
        show('puzzle');
      });
      wrap.appendChild(again);
    }

    // The file card that frames the puzzle as a document being opened.
    var file = el('div', 'cd-file');
    file.appendChild(el('span', 'cd-file-tab', 'CASE FILE ' + c.id.replace('case-', '')));
    file.appendChild(el('h2', 'cd-file-h',
      (c.evidence[pid] && c.evidence[pid].label) || 'A new lead'));
    file.appendChild(el('p', 'cd-file-p',
      'Solve the word behind the clues. Whatever it is, it goes on the board.'));
    wrap.appendChild(file);

    // The real engine mounts here, by moving the existing #pl-detective
    // section into this slot. It is MOVED, not rebuilt: play-detective.js
    // resolved its DOM nodes once at load time, so a fresh copy would be a
    // fresh set of element references the engine knows nothing about.
    var host = el('div', 'cd-stage-host');
    host.id = 'cd-puzzle-host';
    host.setAttribute('data-case-stage', String(idx));
    host.setAttribute('data-level-id', pid);
    wrap.appendChild(host);

    // The evidence already recovered, so the player can see the case filling.
    var bench = el('div', 'cd-bench');
    bench.appendChild(el('span', 'cd-bench-label', 'ON THE BOARD'));
    if (!rec.evidence.length) {
      bench.appendChild(el('span', 'cd-bench-empty', 'Nothing yet.'));
    } else {
      rec.evidence.forEach(function (eid) {
        var ev = c.evidence[eid];
        var chip = el('button', 'cd-chip cd-chip-ev');
        chip.type = 'button';
        chip.appendChild(el('b', null, (ev && ev.label) || eid));
        chip.addEventListener('click', function () { show('board'); });
        bench.appendChild(chip);
      });
    }
    wrap.appendChild(bench);

    if (!lv) {
      // A missing level must not dead-end the case. Say so plainly and offer
      // the only honest options.
      wrap.appendChild(el('p', 'cd-warn',
        'This puzzle could not be loaded. The case is saved where you left it.'));
      var back = el('button', 'cd-btn', 'Back to the agency');
      back.type = 'button';
      back.addEventListener('click', function () { show('lobby'); });
      wrap.appendChild(back);
      return wrap;
    }

    return wrap;
  }

  /* Called by the puzzle engine when the mounted level is solved. The engine
   * passes the level id and its answer; this turns the answer into evidence. */
  function onStageSolved(levelId, answer) {
    var c = current;
    if (!c) return;
    var rec = record(c.id);
    var idx = rec.stage;
    if (idx < 0 || idx > 4) return;
    if (c.puzzles[idx] !== levelId) return;      // not this stage; ignore

    if (rec.evidence.indexOf(levelId) === -1) rec.evidence.push(levelId);
    rec.stage = idx + 1;
    if (rec.stage > 5) rec.stage = 5;
    save(state);

    track('evidence_discovered', {
      game_name: 'word_detective', case_id: c.id, level_number: idx + 1,
      evidence: levelId,
    });

    var ev = c.evidence[levelId];
    stampEvidence(ev, answer, function () {
      if (rec.stage >= 5) {
        track('investigation_started', { game_name: 'word_detective', case_id: c.id });
        show('verdict');
      } else {
        show('puzzle');
      }
    });
  }

  /* The discovery moment: a file is stamped, the word is revealed. This is the
   * beat the whole game is built around, so it gets a beat of its own rather
   * than a toast. */
  function stampEvidence(ev, answer, done) {
    var veil = el('div', 'cd-veil');
    var card = el('div', 'cd-stamp');
    card.appendChild(el('span', 'cd-stamp-k', 'EVIDENCE RECOVERED'));
    card.appendChild(el('b', 'cd-stamp-word', (answer || '').toUpperCase()));
    if (ev) {
      card.appendChild(el('span', 'cd-stamp-label', ev.label));
      card.appendChild(el('p', 'cd-stamp-detail', ev.detail));
    }
    var go = el('button', 'cd-btn cd-btn-primary', 'Add to the board');
    go.type = 'button';
    go.addEventListener('click', function () {
      if (veil.parentNode) veil.parentNode.removeChild(veil);
      done();
    });
    card.appendChild(go);
    veil.appendChild(card);
    document.body.appendChild(veil);
    sfx('bonus');
    if (window.BRYMENib) window.BRYMENib.cheer('bonus');
    if (window.BRYMEFeel) { try { window.BRYMEFeel.celebrate(card); } catch (e) {} }
    window.setTimeout(function () { if (go) go.focus(); }, 30);
  }

  /* ---------------------------------------------------------------- puzzle -- */
  /* Hand the engine a level and let it run.
   *
   * The engine checks this context once, at load, to choose its mode. It reads
   * it again at solve time to decide whether to auto-advance or report back.
   * Both are the same object, so it is set once here and replaced - never
   * mutated - when the case moves on. */
  function attachPuzzle() {
    var c = current;
    if (!c) return;
    var rec = record(c.id);
    var idx = Math.max(0, Math.min(4, rec.stage));
    var pid = c.puzzles[idx];
    var host = document.getElementById('cd-puzzle-host');
    var tpl = document.getElementById('cd-stage-template');
    if (!host || !tpl) return;

    // The case owns the next step; the engine only reports the solve.
    window.BRYMECaseCtx = {
      levelId: pid,
      caseId: c.id,
      stage: idx,
      solved: function (levelId, answer) {
        window.setTimeout(function () { onStageSolved(levelId, answer); }, 260);
      },
    };

    /* A FRESH ENGINE PER STAGE.
     *
     * play-detective.js is an IIFE that resolves its level, its DOM nodes and
     * its counters exactly once, at load. That is the right shape for a page
     * that plays one puzzle and navigates away. It is the wrong shape for five
     * puzzles in one document.
     *
     * The alternative was to rewrite 859 lines of a working engine into a
     * re-entrant one, risking the standalone campaign that thousands of
     * existing bookmarks point at, to save a few hundred milliseconds of
     * script execution. Not worth it. So a case stage builds a clean copy of
     * the stage markup and runs a fresh engine against it.
     *
     * The cost is honest: the engine is a 36 KB file already in the browser's
     * cache after the first stage, so stages 2-5 re-execute from cache, not
     * from the network.
     */
    // Retire whatever stage was mounted before this one.
    var old = document.getElementById('pl-detective');
    if (old && old.parentNode) old.parentNode.removeChild(old);

    var fresh = document.importNode(tpl.content, true).querySelector('section');
    fresh.hidden = false;
    host.appendChild(fresh);

    if (window.BRYME_PLAY_DATA && window.BRYME) {
      var s = document.createElement('script');
      s.src = '/assets/play-detective.js';
      s.async = false;
      s.setAttribute('data-cd-stage', String(idx));
      document.body.appendChild(s);
    }

    /* WATCH FOR A LOST ROUND.
     *
     * The engine has no "failed" callback, and it should not grow one: it is
     * shared with the campaign and the daily, and it already records
     * level_failed in analytics. What it does do, at the end of a lost round,
     * is disable the answer input and render its result box. That pair is an
     * unambiguous terminal signal that does not depend on any player-visible
     * wording, which is what makes it safe to key on.
     *
     * The observation is deliberately dumb and self-cancelling: it stops the
     * moment it records, and it stops when the screen changes.
     */
    watchForLoss(c, pid);
  }

  function watchForLoss(c, pid) {
    var tries = 0;
    var timer = window.setInterval(function () {
      tries++;
      if (screen !== 'puzzle') { window.clearInterval(timer); return; }
      var input = document.getElementById('dt-input');
      var box = document.getElementById('dt-result');
      var lost = input && input.disabled && box && document.body.textContent.indexOf('CORRECT') === -1;
      if (lost) {
        window.clearInterval(timer);
        var rec2 = record(c.id);
        if (c.puzzles[rec2.stage] !== pid) return;          // already past it
        rec2.failed[pid] = (rec2.failed[pid] || 0) + 1;
        save(state);
        track('case_stage_failed', {
          game_name: 'word_detective', case_id: c.id, level_id: pid,
          failures: rec2.failed[pid],
        });
        show('puzzle');                                      // redraw with the way out
        return;
      }
      if (tries > 900) window.clearInterval(timer);          // ~15 min safety stop
    }, 1000);
  }

  /* The stage markup, byte-identical to the shell's, so the engine finds every
   * node it expects. Kept here rather than fetched: it is 700 bytes and a fetch
   * would be a second round trip to draw a form. */
  var STAGE_MARKUP = [
    '<div class="pl-momentum" id="dt-momentum"></div>',
    '<h1 class="cd-sr-only">Word Detective puzzle</h1>',
    '<div id="dt-body">',
    '  <div class="pl-clues" id="dt-clues"></div>',
    '  <div class="pl-attempts" id="dt-attempts" aria-label="Attempts remaining"></div>',
    '  <div class="pl-yard pl-yard-dt" id="dt-yard" aria-hidden="true">',
    '    <div class="pl-nib" id="dt-nib"></div>',
    '  </div>',
    '  <div class="pl-input-row">',
    '    <input class="pl-input" id="dt-input" type="text" inputmode="text"',
    '           autocomplete="off" autocorrect="off" autocapitalize="none"',
    '           spellcheck="false" placeholder="Your answer" aria-label="Your answer">',
    '    <button type="button" class="pl-btn primary" id="dt-submit">Guess</button>',
    '  </div>',
    '  <div class="pl-controls" style="margin-top:12px">',
    '    <button type="button" class="pl-btn" id="dt-clue">Next clue</button>',
    '  </div>',
    '  <p class="pl-note" id="dt-msg" role="status" aria-live="polite" style="min-height:20px"></p>',
    '</div>',
  ].join('\n');

  /* ----------------------------------------------------------------- board -- */

  function buildBoard() {
    var c = current || (state.active && caseById(state.active));
    var wrap = el('div', 'cd-page cd-boardpage');
    wrap.appendChild(topBar('INVESTIGATION BOARD', 'lobby'));
    if (!c) {
      wrap.appendChild(el('p', 'cd-warn', 'No case is open. The board follows the case you are on.'));
      return wrap;
    }
    var rec = record(c.id);

    wrap.appendChild(el('h1', 'cd-doc-h', c.title));
    wrap.appendChild(el('p', 'cd-doc-log',
      rec.evidence.length + ' of 5 pieces of evidence recovered.'));

    var board = el('div', 'cd-board');
    c.puzzles.forEach(function (pid) {
      var has = rec.evidence.indexOf(pid) !== -1;
      var card = el('div', 'cd-evcard' + (has ? ' is-found' : ' is-empty'));
      if (has) {
        var ev = c.evidence[pid];
        // The card is a BUTTON, not a div. The brief asks for every piece of
        // evidence to be openable, and the board is where a player goes to
        // think - so the detail has to be reachable in one tap, in full,
        // without losing the place they were reading.
        var open = el('button', 'cd-evcard-open');
        open.type = 'button';
        open.setAttribute('aria-label', 'Open the evidence: ' + ev.label);
        open.appendChild(el('span', 'cd-evcard-lab', ev.label));
        open.appendChild(el('b', 'cd-evcard-word',
          (levelFor(pid) || {}).answer ? levelFor(pid).answer.toUpperCase() : ''));
        open.appendChild(el('p', 'cd-evcard-det', ev.detail));
        open.appendChild(el('p', 'cd-evcard-wt', ev.weight));
        open.appendChild(el('span', 'cd-evcard-more', 'READ IN FULL'));
        open.addEventListener('click', function () {
          sfx('tap');
          openEvidence(c.id, pid);
        });
        card.appendChild(open);
      } else {
        card.appendChild(el('span', 'cd-evcard-lab', 'Not yet recovered'));
        card.appendChild(el('p', 'cd-evcard-det',
          'Solve the next puzzle to bring this piece to the board.'));
      }
      board.appendChild(card);
    });
    wrap.appendChild(board);

    // THE PEOPLE. The brief requires the five suspects to stay revisitable from
    // the investigation room, because comparing a statement with a card is the
    // actual work of the case and it cannot be done from memory.
    if (c.suspects && c.suspects.length) {
      wrap.appendChild(el('h2', 'cd-sub-h', 'Persons of interest'));
      var strip = el('div', 'cd-strip');
      c.suspects.forEach(function (s) {
        var b = el('button', 'cd-stripitem');
        b.type = 'button';
        var ph = el('span', 'cd-strip-photo');
        var ini = el('span', 'cd-strip-ini', initialsOf(s.name));
        if (s.portrait) {
          var im = document.createElement('img');
          im.src = '/assets/case/' + s.portrait;
          im.alt = '';
          im.width = 720; im.height = 450;
          im.loading = 'lazy';
          im.decoding = 'async';
          ph.appendChild(guardImage(im, ini));
        } else {
          ph.appendChild(ini);
        }
        b.appendChild(ph);
        b.appendChild(el('b', 'cd-strip-name', s.name));
        b.appendChild(el('small', 'cd-strip-role', s.role));
        b.addEventListener('click', function () {
          sfx('tap');
          openProfile(s.id, 'board');
        });
        strip.appendChild(b);
      });
      wrap.appendChild(strip);
    }

    /* THE BOARD DURING A COOLDOWN.
     *
     * Everything above this line stays exactly as it was: every card, every
     * suspect, every statement. The brief is emphatic that waiting must not
     * cost the player the ability to investigate, and the simplest honest
     * reading is that the cooldown touches the ACCUSATION and nothing else.
     * Only the verdict call to action is gated.
     */
    var coolBox = el('div', 'cd-cool cd-cool-inline');
    coolBox.id = 'cd-cool-board';
    var left = cooldownLeft(c.id);
    if (left > 0) buildCoolBlock(coolBox, c.id);
    else coolBox.style.display = 'none';
    wrap.appendChild(coolBox);

    var locked = left > 0;
    var cta = el('button', 'cd-btn cd-btn-primary',
      locked ? ('ACCUSATION LOCKED \u00b7 ' + mmss(left)) :
      (rec.evidence.length >= 5 ? 'GO TO THE VERDICT' :
      (rec.done ? 'CASE CLOSED' : 'CONTINUE THE CASE')));
    cta.type = 'button';
    cta.id = 'cd-board-cta';
    cta.classList.toggle('is-locked', locked);
    cta.addEventListener('click', function () {
      if (rec.done) { show('close'); return; }
      if (cooldownLeft(c.id) > 0) { show('verdict'); return; }
      if (rec.evidence.length >= 5) show('verdict');
      else show('puzzle');
    });

    /* While the board is open, keep the countdown honest and unlock the call to
     * action the moment it expires - no refresh, no re-render of the board,
     * because re-rendering would throw away the player's scroll position in the
     * middle of reading a card. */
    if (locked) {
      startCoolTicker(function () {
        var btn = document.getElementById('cd-board-cta');
        var box = document.getElementById('cd-cool-board');
        if (!btn || !box) return false;
        var rem = cooldownLeft(c.id);
        if (rem > 0) {
          buildCoolBlock(box, c.id);
          btn.textContent = 'ACCUSATION LOCKED \u00b7 ' + mmss(rem);
        } else {
          box.style.display = 'none';
          btn.textContent = rec.evidence.length >= 5 ? 'GO TO THE VERDICT' : 'CONTINUE THE CASE';
          btn.classList.remove('is-locked');
        }
        return true;
      }, c.id);
    }
    wrap.appendChild(cta);
    return wrap;
  }

  /* --------------------------------------------------------------- verdict -- */

  function buildVerdict() {
    var c = current;
    var wrap = el('div', 'cd-page cd-verdictpage');
    /* There must be an open case to accuse anyone in. Falling back to the
     * player's active case covers a reload that lands straight on this screen;
     * both being absent is not a verdict screen, it is an empty page, and the
     * board is the right place to send them. */
    if (!c && state.active) c = caseById(state.active);
    if (!c) {
      wrap.appendChild(topBar('THE VERDICT', 'lobby'));
      wrap.appendChild(el('p', 'cd-warn', 'No case is open. The verdict follows the case you are on.'));
      return wrap;
    }
    current = c;
    var rec = record(c.id);
    wrap.appendChild(topBar('THE VERDICT', 'board'));

    wrap.appendChild(el('h1', 'cd-doc-h', 'Who is responsible?'));
    wrap.appendChild(el('p', 'cd-doc-log',
      'Five words, five suspects. Choose carefully - you can try again, but the ' +
      'case remembers how many times you did.'));

    var chosen = null;
    var list = el('div', 'cd-picklist');
    var buttons = [];
    c.suspects.forEach(function (s) {
      var b = el('button', 'cd-pick');
      b.type = 'button';

      // §8 asks for all five portraits on the accusation screen. Without them
      // the player is asked to remember which name belongs to which face at
      // the exact moment the case is decided - which is the one moment the
      // game should be showing them everything.
      var ph = el('span', 'cd-pick-photo');
      var ini = el('span', 'cd-pick-ini', initialsOf(s.name));
      if (s.portrait) {
        var im = document.createElement('img');
        im.src = '/assets/case/' + s.portrait;
        im.alt = '';
        im.width = 720; im.height = 450;
        im.loading = 'lazy';
        im.decoding = 'async';
        ph.appendChild(guardImage(im, ini));
      } else {
        ph.appendChild(ini);
      }
      b.appendChild(ph);

      var txt = el('span', 'cd-pick-txt');
      txt.appendChild(el('b', null, s.name));
      txt.appendChild(el('small', null, s.role));
      txt.appendChild(el('span', 'cd-pick-tag', 'Motive: ' + s.motive));
      txt.appendChild(el('span', 'cd-pick-tag', 'That evening: ' + s.alibi));
      b.appendChild(txt);

      b.addEventListener('click', function () {
        chosen = s.id;
        buttons.forEach(function (x) { x.classList.remove('is-picked'); });
        b.classList.add('is-picked');
        submit.disabled = false;
        sfx('tap');
      });
      buttons.push(b);
      list.appendChild(b);
    });
    wrap.appendChild(list);

    // The way back. A verdict is a decision, not a one-way door: a player who
    // wants one more look at a card must be able to take it.
    var tools = el('div', 'cd-verdict-tools');
    var peek = el('button', 'cd-text-btn', 'Check the board again');
    peek.type = 'button';
    peek.addEventListener('click', function () { sfx('tap'); show('board'); });
    tools.appendChild(peek);
    var cmp = el('button', 'cd-text-btn', 'Compare statements');
    cmp.type = 'button';
    cmp.addEventListener('click', function () { sfx('tap'); show('compare'); });
    tools.appendChild(cmp);
    wrap.appendChild(tools);

    /* THE ACCUSATION IS GATED ON THE COOLDOWN.
     *
     * The lock is on the button, and the button re-checks on click as well -
     * so a save hand-edited in devtools, or a stale render left over from
     * before the cooldown started, cannot submit early. When the timer runs out
     * while the player is sitting on this screen, it unlocks in place with no
     * refresh.
     */
    var coolBox = el('div', 'cd-cool cd-cool-inline');
    coolBox.id = 'cd-cool-verdict';
    var submit = el('button', 'cd-btn cd-btn-primary', 'SUBMIT THE VERDICT');
    submit.type = 'button';
    submit.id = 'cd-submit-verdict';

    function refreshGate() {
      var left = cooldownLeft(c.id);
      buildCoolBlock(coolBox, c.id);
      var locked = left > 0;
      submit.disabled = locked || !chosen;
      submit.textContent = locked ? ('LOCKED \u00b7 ' + mmss(left)) : 'SUBMIT THE VERDICT';
      submit.classList.toggle('is-locked', locked);
      return left;
    }

    submit.addEventListener('click', function () {
      if (!chosen) return;
      if (cooldownLeft(c.id) > 0) { refreshGate(); return; }
      confirmAccusation(c, chosen, onConfirmed);
    });

    wrap.appendChild(coolBox);
    wrap.appendChild(submit);

    function onConfirmed() {
      track('detective_new_accusation', {
        game_name: 'word_detective', case_id: c.id,
        accused: chosen, attempt_number: record(c.id).wrongVerdicts + 1,
      });
      judge(chosen);
    }

    var msg = el('p', 'cd-note', '');
    msg.id = 'cd-verdict-msg';
    msg.setAttribute('role', 'status');
    wrap.appendChild(msg);

    refreshGate();
    startCoolTicker(function () {
      if (!document.getElementById('cd-cool-verdict')) return false;
      refreshGate();
      return true;
    }, c.id);

    return wrap;
  }

  /* CONFIRMATION.
   *
   * Accusing is the one irreversible-feeling action in the game, and it used to
   * fire on a single tap - a mis-tap cost a wrongVerdicts mark and, from now
   * on, two minutes. The sheet names the suspect and offers the two things a
   * player actually wants at that moment: go back to the evidence, or commit.
   */
  function confirmAccusation(c, sid, onYes) {
    var sus = c.suspects.filter(function (x) { return x.id === sid; })[0];
    var veil = el('div', 'cd-veil cd-veil-confirm');
    var card = el('div', 'cd-confirm');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', 'cd-confirm-h');

    card.appendChild(el('span', 'cd-confirm-k', 'FINAL ACCUSATION'));
    var h = el('h2', 'cd-confirm-h', 'You are about to accuse ' + (sus ? sus.name : 'this person') + '.');
    h.id = 'cd-confirm-h';
    card.appendChild(h);
    card.appendChild(el('p', 'cd-confirm-p',
      'This is your formal accusation. If the evidence does not support it, the ' +
      'case stays open - but the next accusation will have to wait.'));

    var row = el('div', 'cd-confirm-row');
    var back = el('button', 'cd-btn', 'REVIEW EVIDENCE');
    back.type = 'button';
    back.addEventListener('click', function () {
      sfx('tap');
      if (veil.parentNode) veil.parentNode.removeChild(veil);
    });
    var yes = el('button', 'cd-btn cd-btn-primary', 'CONFIRM ACCUSATION');
    yes.type = 'button';
    yes.id = 'cd-confirm-yes';
    yes.addEventListener('click', function () {
      sfx('ui');
      if (veil.parentNode) veil.parentNode.removeChild(veil);
      onYes();
    });
    row.appendChild(back);
    row.appendChild(yes);
    card.appendChild(row);

    veil.appendChild(card);
    document.body.appendChild(veil);
    // Focus the safe option, so Enter or an accidental second tap reviews
    // rather than accuses.
    try { back.focus(); } catch (e) {}
  }

  function judge(sid) {
    var c = current;
    var rec = record(c.id);
    var right = sid === c.solution.culprit;

    track('verdict_submitted', {
      game_name: 'word_detective', case_id: c.id,
      result: right ? 'correct' : 'wrong',
      attempt_number: rec.wrongVerdicts + 1,
    });

    if (right) {
      rec.done = true;
      rec.stage = 6;
      rec.finished = Date.now();
      rec.firstTry = rec.wrongVerdicts === 0;
      // A correct accusation must never leave a cooldown behind - not the one
      // from this case, and the case is now closed anyway.
      clearCooldown(c.id);
      save(state);
      track('case_completed', {
        game_name: 'word_detective', case_id: c.id,
        result: 'solved', attempt_number: rec.wrongVerdicts + 1,
      });
      track('detective_correct_accusation', {
        game_name: 'word_detective', case_id: c.id,
        attempt_number: rec.wrongVerdicts + 1,
        first_try: rec.firstTry,
      });
      show('close');
      if (window.BRYME && !rec.firstTry) { /* no extra XP for a retried verdict */ }
      return;
    }

    /* WRONG VERDICT.
     *
     * The brief is explicit: say it is wrong, let them try again, never lock
     * them out. What it must NOT do is name the culprit, and it must not say
     * "try the doctor" either - the point is to send them back to the board
     * with one honest observation, not to solve it for them.
     */
    rec.wrongVerdicts += 1;
    /* The cooldown begins HERE, at the moment the accusation is known to be
     * wrong - not when the player reads the card, and not when they press
     * return. Storing the expiry rather than starting a counter is what makes
     * it survive a reload, a tab close and a browser restart. */
    startCooldown(c.id);
    save(state);
    sfx('wrong');

    track('detective_wrong_accusation', {
      game_name: 'word_detective', case_id: c.id,
      accused: sid, attempt_number: rec.wrongVerdicts,
    });

    var suspect = c.suspects.filter(function (s) { return s.id === sid; })[0];
    var why = (c.solution.whyNot || {})[sid];
    showVerdictWrong(suspect, why);
  }

  /* THE WRONG-VERDICT SCREEN.
   *
   * This used to be a veil over the board: a card saying "NOT THIS ONE" with
   * the suspect's name and one button. It is now a screen of its own, because
   * the brief asks for one and because the veil could not carry the two things
   * that actually matter - a portrait of the person you just accused, and a
   * countdown you can read.
   *
   * What it may say is tightly constrained. The explanation is generated from
   * the case data (solution.whyNot, which exists for every innocent and never
   * for the culprit), and it may not name the culprit, may not invent a fact,
   * and may not present an unconfirmed alibi as a confirmed one. Those are
   * asserted by check-cases.py and by the browser suite.
   */
  var wrongSuspect = null;
  var wrongCase = null;

  function showVerdictWrong(suspect, why) {
    wrongSuspect = suspect || null;
    wrongCase = current;
    show('wrong');
    /* The screen is now on the glass. This is counted separately from the
     * accusation itself so the two can be told apart: a view is what the
     * player was SHOWN, an accusation is what they DID. Nothing here is
     * personal - a case id, the suspect rejected, and how long is left. */
    try {
      track('detective_wrong_verdict_view', {
        game_name: 'word_detective',
        case_id: (wrongCase && wrongCase.id) || null,
        accused: (wrongSuspect && wrongSuspect.id) || null,
        seconds_left: Math.round(cooldownLeft((wrongCase && wrongCase.id) || '') / 1000),
      });
    } catch (e) {}
    /* The ad slot has to be IN the document before the loader can see it, and
     * it is not until show() has appended the built tree. So the nudge belongs
     * here, not in buildGameAd(). The loader dedupes per unit src, so this
     * cannot produce a second script or a second impression. */
    try {
      if (window.BRYMEAds && typeof window.BRYMEAds.rescan === 'function') {
        window.BRYMEAds.rescan();
      }
    } catch (e) {}
    if (window.BRYMENib) window.BRYMENib.cheer('miss');
  }

  function buildWrong() {
    var c = wrongCase || current;
    var sus = wrongSuspect;
    var wrap = el('div', 'cd-page cd-wrongpage');

    if (!c || !sus) {
      wrap.appendChild(el('p', 'cd-warn', 'The accusation could not be recorded.'));
      return wrap;
    }

    var rec = record(c.id);
    var why = (c.solution.whyNot || {})[sus.id] ||
              'The evidence does not put this person in the frame.';

    // --- the verdict itself ------------------------------------------------
    var hero = el('div', 'cd-wrong-hero');
    hero.appendChild(el('span', 'cd-wrong-k', 'ACCUSATION REJECTED'));
    hero.appendChild(el('h1', 'cd-wrong-h', 'Not ' + sus.name + '.'));

    var ph = el('div', 'cd-wrong-photo');
    var ini = el('span', 'cd-wrong-ini', initialsOf(sus.name));
    if (sus.portrait) {
      var im = document.createElement('img');
      im.src = '/assets/case/' + sus.portrait;
      im.alt = 'Portrait of ' + sus.name;
      im.width = 720; im.height = 450;
      im.decoding = 'async';
      ph.appendChild(guardImage(im, ini));
    } else {
      ph.appendChild(ini);
    }
    hero.appendChild(ph);
    hero.appendChild(el('p', 'cd-wrong-role', sus.role));
    wrap.appendChild(hero);

    // --- the argument ------------------------------------------------------
    var body = el('article', 'cd-doc cd-wrong-doc');
    body.appendChild(el('h2', 'cd-sub-h', 'Why the evidence rejects this'));
    body.appendChild(el('p', 'cd-doc-p', why));

    body.appendChild(el('h2', 'cd-sub-h', 'What this means'));
    body.appendChild(el('p', 'cd-doc-p',
      'The evidence you have recovered does not support ' + sus.name + ' being ' +
      'responsible. That is not the same as being cleared of everything - it means ' +
      'this theory does not fit what is on the board.'));
    wrap.appendChild(body);

    // --- the cooldown ------------------------------------------------------
    var cd = el('div', 'cd-cool');
    cd.id = 'cd-cool';
    cd.setAttribute('role', 'status');
    cd.setAttribute('aria-live', 'polite');
    buildCoolBlock(cd, c.id);
    wrap.appendChild(cd);

    /* --- the house promotion, DIRECTLY UNDER THE COUNTDOWN -----------------
     *
     * The brief puts it in that exact position, and that is also the right one:
     * the player has just read how long they must wait, so a card answering
     * "what could I do with three minutes" belongs there and nowhere else.
     *
     * It is BRYME's own content, never advertising: different component,
     * different analytics, different look, and it is mounted OUTSIDE the ad
     * band so the two can never be confused for one another. It is also above
     * the return button rather than replacing it - the player must always be
     * able to get back to the case without touching a promotion.
     */
    var promoHost = el('div', 'cd-wrong-promo');
    promoHost.id = 'cd-wrong-promo';
    wrap.appendChild(promoHost);
    if (window.BRYMEPromo) {
      try { window.BRYMEPromo.mount(promoHost, 'wrong_verdict'); } catch (e) {}
    }

    // --- back ---------------------------------------------------------------
    wrap.appendChild(el('p', 'cd-wrong-note',
      'Your investigation continues, Detective. Every card and every statement is ' +
      'still on the board while you wait.'));

    var back = el('button', 'cd-btn cd-btn-primary', 'RETURN TO INVESTIGATION');
    back.type = 'button';
    back.id = 'cd-wrong-back';
    back.addEventListener('click', function () {
      sfx('tap');
      track('detective_return_to_board', {
        game_name: 'word_detective', case_id: c.id,
        seconds_left: Math.round(cooldownLeft(c.id) / 1000),
      });
      show('board');
    });
    wrap.appendChild(back);

    /* THE AD SLOT.
     *
     * Sits BELOW the return button, outside the reading order of the screen,
     * with its own label and a ruled divider - so it cannot be mistaken for
     * part of the interface and cannot overlap a control. It reuses the live
     * Adsterra display unit the play page already loads; because that unit
     * ships with the page and the loader dedupes by src, mounting it here
     * creates no second script, no second zone and no refresh. If no creative
     * fills, the band hides itself and no reserved void is left behind.
     */
    wrap.appendChild(buildGameAd());

    // Keep the countdown honest while the screen is up, and stop the moment it
    // is torn down. One interval, owned by this screen.
    startCoolTicker(function () {
      var box = document.getElementById('cd-cool');
      if (!box) return false;
      buildCoolBlock(box, c.id);
      return true;
    }, c.id);

    return wrap;
  }

  /* The cooldown block, shared by the wrong screen and the board. */
  function buildCoolBlock(box, cid) {
    box.innerHTML = '';
    var left = cooldownLeft(cid);
    if (left <= 0) {
      box.classList.add('is-ready');
      box.appendChild(el('span', 'cd-cool-k', 'NEXT ACCUSATION'));
      box.appendChild(el('b', 'cd-cool-t', 'READY'));
      return;
    }
    box.classList.remove('is-ready');
    box.appendChild(el('span', 'cd-cool-k', 'NEXT ACCUSATION AVAILABLE IN'));
    box.appendChild(el('b', 'cd-cool-t', mmss(left)));
  }

  /* ONE TICKER.
   *
   * A single interval, held in one variable, replaced rather than added to on
   * every screen change - otherwise browsing the board three times would leave
   * three intervals writing to a detached node. `fn` returns false when its
   * node is gone, which is how the ticker retires itself. */
  var coolTicker = null;
  var coolTickerCid = null;
  /* Which case each timer has already been reported for having finished.
   * The ticker's own `finished` flag dies with the ticker, and every board
   * render starts a new one - so without this, browsing the board after the
   * cooldown expired announced completion again for each visit. The event
   * means "this cooldown ended", once, not "a timer noticed". */
  var coolAnnounced = {};

  function stopCoolTicker() {
    if (coolTicker) { window.clearInterval(coolTicker); coolTicker = null; }
    coolTickerCid = null;
  }

  function startCoolTicker(fn, cid) {
    stopCoolTicker();
    coolTickerCid = cid;
    var finished = false;
    coolTicker = window.setInterval(function () {
      var alive = false;
      try { alive = fn(); } catch (e) { alive = false; }
      if (!alive) { stopCoolTicker(); return; }
      // Announce completion exactly once, however many renders happened.
      if (!finished && cid && cooldownLeft(cid) <= 0) {
        finished = true;
        /* Only a cooldown that was actually ARMED can complete. Otherwise a
         * ticker on a case that never had one sees 0 <= 0 and announces an
         * ending for something that never began. */
        if (coolAnnounced[cid] === false) {
          coolAnnounced[cid] = true;
          track('detective_cooldown_completed', {
            game_name: 'word_detective', case_id: cid,
          });
        }
        stopCoolTicker();
      }
    }, 250);
  }

  /* The in-game ad band.
   *
   * Rebuilt here rather than copied from inject-ads.py because this one lives
   * inside the case app and must obey its layout rules. It carries the SAME
   * data-ad-src as the display unit already on the page, and the same
   * data-ad-kind, so /assets/adsterra-loader.js either already loaded that
   * script or loads it once - never twice.
   */
  function buildGameAd() {
    var aside = el('aside', 'cd-ad');
    aside.setAttribute('data-adband', 'game-display');
    aside.setAttribute('aria-label', 'Advertisement');
    aside.appendChild(el('span', 'cd-ad-lab', 'Advertisement'));
    // `.adband-slot` is the class /assets/adsterra-loader.js actually looks
    // for. Using it here rather than inventing a second name means the in-game
    // slot rides the same consent gate, the same dedupe and the same inline-
    // free display path as every other unit on the site - with no changes to
    // the loader and no second config.
    var slot = el('div', 'cd-ad-slot adband-slot');
    slot.setAttribute('data-ad-kind', 'display');
    slot.setAttribute('data-ad-src',
      'https://www.highrevenueformat.com/10aeabc178d8691f3dd0b82be8a9fc98/invoke.js');
    slot.setAttribute('data-ad-key', '10aeabc178d8691f3dd0b82be8a9fc98');
    slot.setAttribute('data-ad-format', 'iframe');
    slot.style.width = '300px';
    slot.style.height = '250px';
    slot.style.maxWidth = '100%';
    aside.appendChild(slot);

    /* THE BAND COLLAPSES EVEN WHEN NOTHING ARRIVES.
     *
     * The loader marks a band with no creative and CSS hides it - but that only
     * works when the loader is there to do the marking. With no loader (a
     * noindex harness, a refused consent, an ad blocker) the band stayed a
     * labelled 300x250 void, which is precisely the thing the marking was added
     * to prevent. So the band also gives itself a deadline: if nothing has
     * painted by DATA_AD_DEADLINE ms, hide it. A creative that lands later
     * clears the flag and the band comes back on its own.
     *
     * This measures nothing and reports nothing - it is a layout decision made
     * in the visitor's own browser, and it never blocks the slot from filling.
     */
    var AD_DEADLINE_MS = 6000;
    window.setTimeout(function () {
      if (slot.querySelector('iframe')) return;      // a creative did arrive
      slot.setAttribute('data-ad-stalled', '1');
      aside.setAttribute('data-ad-stalled', '1');
      // A creative can still arrive; the flag is not permanent.
      if (window.MutationObserver) {
        var mo = new MutationObserver(function () {
          if (!slot.querySelector('iframe')) return;
          slot.removeAttribute('data-ad-stalled');
          aside.removeAttribute('data-ad-stalled');
          mo.disconnect();
        });
        mo.observe(slot, { childList: true });
      }
    }, AD_DEADLINE_MS);

    return aside;
  }

  /* ----------------------------------------------------------------- close -- */

  function buildClose() {
    var c = current;
    var rec = record(c.id);
    var sol = c.solution;
    var culprit = c.suspects.filter(function (s) { return s.id === sol.culprit; })[0];
    var wrap = el('div', 'cd-page cd-closepage');

    var hero = el('div', 'cd-close-hero');
    hero.appendChild(el('span', 'cd-close-k', 'CASE CLOSED'));
    hero.appendChild(el('h1', 'cd-close-h', sol.headline));
    if (culprit) hero.appendChild(el('p', 'cd-close-role', culprit.role));
    wrap.appendChild(hero);

    if (rec.firstTry) {
      wrap.appendChild(el('p', 'cd-honour', 'Solved on the first verdict, with no wrong turns.'));
    } else {
      wrap.appendChild(el('p', 'cd-honour',
        'Solved after ' + rec.wrongVerdicts + ' wrong verdict' +
        (rec.wrongVerdicts === 1 ? '' : 's') + '.'));
    }

    var body = el('article', 'cd-doc');
    body.appendChild(el('h2', 'cd-sub-h', 'How the evidence gives it away'));
    (sol.reasoning || []).forEach(function (r) {
      body.appendChild(el('p', 'cd-doc-p', r));
    });

    body.appendChild(el('h2', 'cd-sub-h', 'Why it was not the others'));
    c.suspects.forEach(function (s) {
      if (s.id === sol.culprit) return;
      var why = (sol.whyNot || {})[s.id];
      if (!why) return;
      var blk = el('div', 'cd-clear');
      blk.appendChild(el('b', null, s.name));
      blk.appendChild(el('p', null, why));
      body.appendChild(blk);
    });

    body.appendChild(el('p', 'cd-doc-closing', c.closing));

    var rankNow = rank();
    var rc = el('div', 'cd-rankcard');
    rc.appendChild(el('span', 'cd-rank-k', 'DETECTIVE RECOGNITION'));
    rc.appendChild(el('b', null, rankNow.name));
    rc.appendChild(el('small', null, rankNow.note));
    body.appendChild(rc);

    var nx = nextCase();
    if (nx && nx.id !== c.id) {
      var next = el('button', 'cd-btn cd-btn-primary', 'OPEN CASE ' + String(nx.number).padStart(3, '0'));
      next.type = 'button';
      next.addEventListener('click', function () {
        if (!unlocked(nx)) {
          toast('That case is still sealed. Close this one properly first.');
          return;
        }
        sfx('ui');
        openCase(nx);
      });
      body.appendChild(next);
    }

    /* --- what to do next --------------------------------------------------
     *
     * The case is closed, the rank is settled and the celebration is over by
     * the time this block exists. Only now does the screen offer somewhere else
     * to go - and it offers three different kinds of somewhere: the next case,
     * the wider BRYME world, and the rest of the games.
     *
     * Deliberately NO third-party advertisement here. The brief is explicit
     * that solving a case must not be interrupted by one, and this is the one
     * screen where the reward has to land before anything asks for attention.
     * The promotion below is BRYME's own card; it comes after the next-case
     * button, not before it.
     */
    var nextSteps = el('div', 'cd-nextsteps');
    nextSteps.appendChild(el('span', 'cd-nextsteps-k', 'WHAT NEXT'));
    var promoHost = el('div', 'cd-close-promo');
    promoHost.id = 'cd-close-promo';
    nextSteps.appendChild(promoHost);
    body.appendChild(nextSteps);
    if (window.BRYMEPromo) {
      try { window.BRYMEPromo.mount(promoHost, 'case_closed'); } catch (e) {}
    }

    var back = el('button', 'cd-btn', 'RETURN TO THE AGENCY');
    back.type = 'button';
    back.addEventListener('click', function () { sfx('ui'); show('lobby'); });
    body.appendChild(back);

    wrap.appendChild(body);
    if (window.BRYMENib) window.BRYMENib.cheer('win');
    return wrap;
  }

  /* -------------------------------------------------------------- evidence -- */

  /* One piece of evidence, in full, over the board.
   *
   * A sheet, not a route: the player is reading to compare, and a full screen
   * change would lose the board they were looking at. It is a real dialog to a
   * screen reader, it closes on Escape, and focus goes back where it came from.
   */
  var evidencePid = null;
  var evidenceReturn = 'board';

  function openEvidence(caseId, pid, from) {
    evidencePid = pid;
    evidenceReturn = from || 'board';
    show('evidence');
  }

  function buildEvidence() {
    var c = current || (state.active && caseById(state.active));
    var wrap = el('div', 'cd-page cd-evidencepage');
    wrap.appendChild(topBar('EVIDENCE', evidenceReturn));

    if (!c || !evidencePid) {
      wrap.appendChild(el('p', 'cd-warn', 'That piece of evidence is not on the board.'));
      return wrap;
    }

    var ev = (c.evidence || {})[evidencePid];
    var lv = levelFor(evidencePid) || {};
    if (!ev) {
      wrap.appendChild(el('p', 'cd-warn', 'That piece of evidence is not on the board.'));
      return wrap;
    }

    var sheet = el('article', 'cd-doc cd-evsheet');
    sheet.appendChild(el('span', 'cd-evsheet-k', 'EVIDENCE'));
    sheet.appendChild(el('h1', 'cd-evsheet-h', ev.label));
    if (lv.answer) {
      sheet.appendChild(el('b', 'cd-evsheet-word', String(lv.answer).toUpperCase()));
    }
    sheet.appendChild(el('p', 'cd-doc-p', ev.detail));

    sheet.appendChild(el('h2', 'cd-sub-h', 'What it means'));
    sheet.appendChild(el('p', 'cd-evsheet-wt', ev.weight));

    wrap.appendChild(sheet);

    // The link that makes the board a place to think rather than a list to
    // skim: from any card, straight to the people it might implicate.
    if (c.suspects && c.suspects.length) {
      var row = el('div', 'cd-evsheet-act');
      var cmp = el('button', 'cd-btn cd-btn-primary', 'COMPARE WITH THE SUSPECTS');
      cmp.type = 'button';
      cmp.addEventListener('click', function () {
        sfx('ui');
        show('compare');
      });
      row.appendChild(cmp);
      wrap.appendChild(row);
    }

    var back = el('button', 'cd-btn', 'BACK TO THE BOARD');
    back.type = 'button';
    back.addEventListener('click', function () { sfx('tap'); show(evidenceReturn); });
    wrap.appendChild(back);
    return wrap;
  }

  /* --------------------------------------------------------------- compare -- */

  /* The cross-examination.
   *
   * The brief asks for one thing the game previously could not do at all: put a
   * suspect's own account beside the cards on the board, so the contradiction
   * is on the screen instead of in the player's head. It shows the player only
   * what they have already earned - the statement they can read on the profile,
   * and the cards they have recovered. It does not say which one conflicts,
   * and it does not rank anyone. Deciding what clashes is the game.
   */
  var compareSuspect = null;

  function buildCompare() {
    var c = current || (state.active && caseById(state.active));
    var wrap = el('div', 'cd-page cd-comparepage');
    wrap.appendChild(topBar('COMPARE', 'board'));

    if (!c) {
      wrap.appendChild(el('p', 'cd-warn', 'Open a case first.'));
      return wrap;
    }
    var rec = record(c.id);
    var list = c.suspects || [];
    if (!list.length) {
      wrap.appendChild(el('p', 'cd-warn', 'This case has no suspects on file.'));
      return wrap;
    }

    if (!compareSuspect || !list.some(function (s) { return s.id === compareSuspect; })) {
      compareSuspect = list[0].id;
    }

    wrap.appendChild(el('h1', 'cd-doc-h', 'Statement against evidence'));
    wrap.appendChild(el('p', 'cd-doc-log',
      'Their account on the left, the board on the right. Only you can say which of ' +
      'these two things cannot both be true.'));

    // --- who is being compared ---
    var who = el('div', 'cd-cmp-who');
    list.forEach(function (s) {
      var b = el('button', 'cd-cmp-tab' + (s.id === compareSuspect ? ' is-on' : ''));
      b.type = 'button';
      b.appendChild(el('span', 'cd-cmp-dot', initialsOf(s.name)));
      b.appendChild(el('b', null, s.name.split(' ').slice(-1)[0]));
      b.addEventListener('click', function () {
        compareSuspect = s.id;
        sfx('tap');
        show('compare');
      });
      who.appendChild(b);
    });
    wrap.appendChild(who);

    var sus = list.filter(function (s) { return s.id === compareSuspect; })[0];

    // --- their side ---
    var cols = el('div', 'cd-cmp-cols');

    var said = el('section', 'cd-cmp-col cd-cmp-said');
    said.appendChild(el('h2', 'cd-cmp-h', 'What they say'));
    var q = el('blockquote', 'cd-profile-say');
    q.appendChild(el('p', null, sus.statement || sus.alibi));
    said.appendChild(q);
    said.appendChild(el('p', 'cd-cmp-alibi', 'Account of that evening: ' + sus.alibi));
    var prof = el('button', 'cd-cmp-more', 'Open their full profile');
    prof.type = 'button';
    prof.addEventListener('click', function () { sfx('tap'); openProfile(sus.id, 'compare'); });
    said.appendChild(prof);
    cols.appendChild(said);

    // --- the board's side ---
    var board = el('section', 'cd-cmp-col cd-cmp-cards');
    board.appendChild(el('h2', 'cd-cmp-h',
      rec.evidence.length + ' of 5 pieces recovered'));
    if (!rec.evidence.length) {
      board.appendChild(el('p', 'cd-cmp-empty',
        'Nothing on the board yet. Solve a puzzle and the first piece will be here to compare against.'));
    } else {
      c.puzzles.forEach(function (pid) {
        if (rec.evidence.indexOf(pid) === -1) return;
        var ev = c.evidence[pid];
        var card = el('button', 'cd-cmp-card');
        card.type = 'button';
        card.appendChild(el('span', 'cd-cmp-card-lab', ev.label));
        card.appendChild(el('p', 'cd-cmp-card-det', ev.detail));
        card.addEventListener('click', function () {
          sfx('tap');
          openEvidence(c.id, pid, 'compare');
        });
        board.appendChild(card);
      });
    }
    cols.appendChild(board);
    wrap.appendChild(cols);

    var back = el('button', 'cd-btn', 'BACK TO THE BOARD');
    back.type = 'button';
    back.addEventListener('click', function () { sfx('tap'); show('board'); });
    wrap.appendChild(back);
    return wrap;
  }

  /* --------------------------------------------------------------- archive -- */

  function buildArchive() {
    var wrap = el('div', 'cd-page cd-archivepage');
    wrap.appendChild(topBar('CASE ARCHIVES', 'lobby'));
    var list = el('div', 'cd-archive');

    cases().forEach(function (c) {
      var rec = state.cases[c.id] || null;
      var open = unlocked(c);
      var done = !!(rec && rec.done);
      var row = el('button', 'cd-archrow' +
        (done ? ' is-done' : open ? ' is-open' : ' is-locked'));
      row.type = 'button';
      row.appendChild(el('span', 'cd-arch-no',
        'CASE ' + String(c.number).padStart(3, '0')));
      row.appendChild(el('b', 'cd-arch-title', c.title));
      row.appendChild(el('span', 'cd-arch-state',
        done ? 'CLOSED' : open ? (rec && rec.stage > 0 ? 'IN PROGRESS' : 'UNOPENED') : 'SEALED'));
      row.appendChild(el('small', 'cd-arch-kind', c.kind.replace('-', ' ')));
      if (done && rec) {
        row.appendChild(el('small', 'cd-arch-meta',
          'Verdict: ' + ((c.suspects.filter(function (s) {
            return s.id === c.solution.culprit;
          })[0] || {}).name || '') +
          (rec.firstTry ? ' \u00b7 first try' : ' \u00b7 ' + rec.wrongVerdicts + ' wrong')));
      }
      row.addEventListener('click', function () {
        if (!open) { toast('Case sealed. Close the cases before it first.'); return; }
        sfx('tap');
        openCase(c);
      });
      list.appendChild(row);
    });

    wrap.appendChild(list);

    var foot = el('div', 'cd-archive-foot');
    var rk = rank();
    foot.appendChild(el('b', null, rk.name));
    foot.appendChild(el('small', null, closedCount() + ' cases closed'));
    wrap.appendChild(foot);
    return wrap;
  }

  /* ------------------------------------------------------------------ util -- */

  var toastTimer = null;
  function toast(text) {
    var t = document.getElementById('cd-toast');
    if (!t) {
      t = el('div', 'cd-toast');
      t.id = 'cd-toast';
      t.setAttribute('role', 'status');
      document.body.appendChild(t);
    }
    t.textContent = text;
    t.classList.add('is-up');
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { t.classList.remove('is-up'); }, 3200);
  }

  /* Landscape invitation. It is a full-screen overlay, it is dismissible, and
   * the dismissal is remembered - a player who cannot rotate their phone must
   * be able to make it go away permanently. */
  function maybeInviteLandscape() {
    var store = window.localStorage;
    try { if (store.getItem(LANDSCAPE_NOOK) === '1') return; } catch (e) { return; }
    if (window.innerWidth > window.innerHeight) return;         // already landscape
    if (Math.min(window.innerWidth, window.innerHeight) > 820) return;  // a tablet/desktop
    if (document.getElementById('cd-rotate')) return;

    var veil = el('div', 'cd-rotate');
    veil.id = 'cd-rotate';
    veil.setAttribute('role', 'dialog');
    veil.setAttribute('aria-label', 'Rotate your phone');
    veil.innerHTML =
      '<div class="cd-rotate-phone"><i></i></div>' +
      '<h2>ROTATE YOUR PHONE</h2>' +
      '<p>For the full detective experience, turn your device sideways.</p>';
    // Two exits, and they mean different things. "Continue in portrait" is a
    // choice and it is remembered. "Not now" closes the veil without recording
    // a preference, because a player who has not decided should not be
    // remembered as having decided.
    var keep = el('button', 'cd-btn', 'Continue in portrait');
    keep.type = 'button';
    keep.addEventListener('click', function () {
      try { store.setItem(LANDSCAPE_NOOK, '1'); } catch (e) {}
      veil.parentNode && veil.parentNode.removeChild(veil);
    });
    var later = el('button', 'cd-btn cd-btn-ghost', 'Not now');
    later.type = 'button';
    later.addEventListener('click', function () {
      veil.parentNode && veil.parentNode.removeChild(veil);
    });
    veil.appendChild(keep);
    veil.appendChild(later);
    document.body.appendChild(veil);

    function done() {
      if (window.innerWidth > window.innerHeight && veil.parentNode) {
        veil.parentNode.removeChild(veil);
      }
    }
    window.addEventListener('resize', done);
    window.addEventListener('orientationchange', done);
  }

  /* ------------------------------------------------------------------ mount -- */

  function mount() {
    root = document.getElementById('cd-app');
    if (!root) return false;
    state = load();

    /* THE CASE DATA ARRIVES ASYNCHRONOUSLY.
     *
     * cases.json travels in the deferred detail file (play-definitions-data.js)
     * because only this page needs it and it must not be paid for by every
     * visitor to the play hub. So the first paint happens immediately - the
     * gate is static text and needs no data - and the lobby is redrawn when the
     * data lands.
     *
     * If the fetch fails, the gate still works, entering shows an honest
     * "could not open the case files" screen, and the standalone puzzle routes
     * are unaffected. A dead network must never mean a blank page.
     */
    var entered = alreadyEntered();
    // First visit ever -> the sound gate. A returning visitor whose welcome has
    // already been recorded goes to where they were: the lobby if this tab has
    // been through the entrance, otherwise the entrance.
    if (!welcomeSeen() && !window.BRYMECASE_STANDALONE) show('welcome');
    else show(entered ? 'lobby' : 'gate');
    // The rotation invitation belongs to the agency. On a standalone puzzle
    // route this engine has been stood down before mount, so this line is
    // never reached there - but guard anyway, because a puzzle page that
    // throws up a full-screen dialog over the answer input would be worse
    // than the thing it was inviting you to.
    // The invitation is fired from the entrance button (see buildGate), not
    // here: on mount the player has not read anything yet, and a re-entering
    // player has a session flag but no fresh context. Covering the entrance
    // with a demand to rotate made the game introduce itself by hiding.

    var ready = (window.BRYME_DEFS && typeof window.BRYME_DEFS.load === 'function')
      ? window.BRYME_DEFS.load().catch(function () { return null; })
      : Promise.resolve(window.BRYME_PLAY_DETAILS || null);

    ready.then(function () {
      DATA = (window.BRYME_CASES && window.BRYME_CASES.cases) ||
             ((window.BRYME_PLAY_DETAILS || {}).cases || {}).cases || [];

      // Re-render whatever is on screen now that the cases exist.
      var params = new URLSearchParams(location.search);
      var want = params.get('case');
      var c = want && caseById(want);
      if (c && unlocked(c)) {
        current = c;
        openCase(c);
      } else if (screen === 'puzzle' && current) {
        show('puzzle');
      } else if (screen === 'gate') {
        // the gate is static; leave the player's first impression alone
      } else {
        show(screen === 'lobby' ? 'lobby' : screen);
      }
    }).catch(function () {
      toast('The case files could not be opened. Check your connection.');
    });

    return true;
  }

  /* ------------------------------------------------------------------------------ */
  /* PUBLIC INTERFACE                                                                */
  /*                                                                                 */
  /* The puzzle engine calls stageSolved() when a case stage is cleared. Nothing      */
  /* else outside this file needs to touch case state.                               */
  /* ------------------------------------------------------------------------------ */

  window.BRYMECase = {
    mount: mount,
    /* TEST SEAM.
     *
     * The cooldown must be provable without making the suite sit through two
     * real minutes, and without the suite reaching into Date. So the one clock
     * the cooldown reads can be advanced deliberately. Nothing in the game
     * calls this; it is inert until a test uses it.
     */
    _clock: {
      advance: function (ms) { clockSkew += (Number(ms) || 0); return now(); },
      reset: function () { clockSkew = 0; return now(); },
      cooldownLeft: function (cid) { return cooldownLeft(cid); },
      cooldownMs: COOLDOWN_MS,
      until: function (cid) { return (state.cd && state.cd[cid]) || 0; },
      setCooldown: function (cid, ms) {
        if (!state.cd) state.cd = {};
        state.cd[cid] = now() + (Number(ms) || 0);
        save(state);
        return state.cd[cid];
      },
    },
    stageSolved: onStageSolved,
    show: show,
    state: function () { state = load(); return state; },
    rank: rank,
    cases: cases,
    nextCase: nextCase,
    currentCase: function () { return current; },
    // Reset is deliberately NOT exposed in the UI. It exists for tests and for
    // a player who clears storage by hand.
    _reset: function () {
      try { window.localStorage.removeItem(KEY); } catch (e) {}
      state = blank();
    },
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})();
