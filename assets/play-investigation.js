/* BRYME WORD DETECTIVE — THE INVESTIGATION ENGINE.
 *
 * WHAT THIS IS.
 *
 * The case engine (play-case.js) is a puzzle game: five word locks open five
 * pieces of evidence, then you name a killer. It works, it is play-tested, and
 * this file does not touch it. What it never did was let you TALK to anybody.
 *
 * This is the layer above it. People you have to earn the right to question, the
 * statements they give you, the ones that disagree with each other, and an
 * accusation you have to support with evidence instead of guessing at.
 *
 * FOUR RULES THIS FILE IS BUILT AROUND.
 *
 * 1. VOCABULARY CLASH GETS YOU INTO THE ROOM. Every single interview - first,
 *    second, revisiting - requires a fresh clash round and 8 of 10. A pass is
 *    spent the moment it is used. Nothing here unlocks a person permanently.
 *
 * 2. WORD DETECTIVE TAKES THE LANGUAGE APART. The lab runs the existing timed
 *    word game over words drawn from the case's own vocabulary. It is a
 *    checkpoint, not a quiz between rooms, and failing it costs nothing.
 *
 * 3. STATEMENTS ARE NEVER OVERWRITTEN. A second interview appends. The notebook
 *    shows both versions side by side, which is the entire point of a second
 *    interview.
 *
 * 4. NOTHING IS INVENTED. Every statement the player reads came from a witness
 *    the player questioned. A contradiction is a reference to two real statement
 *    ids - Tools/check-investigation.py fails the build if they are not.
 *
 * A CASE HERE IS DATA. This engine knows nothing about Otto Blackwood; it reads
 * content/play/investigations.json. Adding a case is adding an object to that
 * file. Where an id is needed, it comes from the data, never from a constant.
 */
(function () {
  'use strict';

  var D = window.BRYME_PLAY_DETAILS || {};
  var B = window.BRYME;
  if (!B || !B.state) return;

  var DOC = null;              // investigations.json, as shipped
  var CASE = null;             // the case currently open

  /* ------------------------------------------------------------- storage -- */

  /* ONE KEY, NAMESPACED UNDER THE PLAY SAVE.
   *
   * bryme.play.v1 is the game's save and is loaded, versioned and clamped by
   * play-core. Investigation progress is a different shape and a different
   * lifetime - it is per case, it grows unboundedly with statements, and it
   * must survive a case being reset without taking the XP with it. So it gets
   * its own key, and it is validated on read with exactly the same suspicion
   * the rest of the save is read with: a hand-edited file is a blank file, never
   * a crash and never an unlocked case.
   */
  var KEY = 'bryme.investigation.v1';

  function blankCase() {
    return {
      started: 0,
      // statements in collection order. Append-only.
      stmts: [],
      // statement id -> how many clash rounds were passed to reach that person
      interviews: {},
      // contradiction ids the player has confirmed
      found: {},
      // checkpoint id -> { passed, attempts, complete }
      labs: {},
      // accusation answers: question id -> chosen index
      answers: {},
      // accusation attempts, and whether the last one was right
      tries: 0,
      accused: null,
      solved: 0,
      // the round currently being interviewed, per person: id -> round number
      roundOf: {},
      // which phase the investigation is in
      phase: 'hub',
      lastSeen: 0,
    };
  }

  function blank() {
    return { v: 1, cases: {} };
  }

  function loadAll() {
    var out = blank();
    try {
      var raw = window.localStorage.getItem(KEY);
      if (!raw) return out;
      var d = JSON.parse(raw);
      if (!d || typeof d !== 'object' || !d.cases) return out;

      Object.keys(d.cases).slice(0, 40).forEach(function (cid) {
        if (!/^case-\d{3}$/.test(cid)) return;
        var c = d.cases[cid] || {};
        var rec = blankCase();
        rec.started = Number(c.started) || 0;
        rec.tries = Math.max(0, Math.min(999, Number(c.tries) || 0));
        rec.solved = Number(c.solved) || 0;
        rec.lastSeen = Number(c.lastSeen) || 0;
        rec.accused = typeof c.accused === 'string' ? c.accused.slice(0, 40) : null;
        rec.phase = typeof c.phase === 'string' ? c.phase.slice(0, 20) : 'hub';

        /* Statements are the only thing here that cannot be reconstructed, so
         * they are validated element by element rather than trusted. A corrupt
         * statement is dropped; the rest of the file still loads. */
        if (Array.isArray(c.stmts)) {
          rec.stmts = c.stmts.filter(function (s) {
            return s && typeof s === 'object'
              && typeof s.id === 'string' && s.id.length <= 40
              && typeof s.who === 'string' && s.who.length <= 60
              && typeof s.claim === 'string' && s.claim.length <= 400
              && typeof s.said === 'string' && s.said.length <= 1200
              && typeof s.round === 'number';
          }).slice(0, 200);
        }
        if (c.interviews && typeof c.interviews === 'object') {
          rec.interviews = c.interviews;
        }
        if (c.found && typeof c.found === 'object') rec.found = c.found;
        if (c.labs && typeof c.labs === 'object') rec.labs = c.labs;
        if (c.answers && typeof c.answers === 'object') rec.answers = c.answers;
        if (c.roundOf && typeof c.roundOf === 'object') rec.roundOf = c.roundOf;

        out.cases[cid] = rec;
      });
    } catch (e) { /* a broken save is a blank save */ }
    return out;
  }

  var ALL = blank();

  function rec() {
    var cid = CASE && CASE.id;
    if (!cid) return blankCase();
    if (!ALL.cases[cid]) ALL.cases[cid] = blankCase();
    return ALL.cases[cid];
  }

  function save() {
    ALL.cases[CASE.id] = rec();
    rec().lastSeen = Date.now();
    try { window.localStorage.setItem(KEY, JSON.stringify(ALL)); } catch (e) {}
  }

  /* --------------------------------------------------------------- helpers -- */

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function byStatement(sid) {
    var list = rec().stmts;
    for (var i = 0; i < list.length; i++) if (list[i].id === sid) return list[i];
    return null;
  }
  function member(id) {
    var list = (CASE && CASE.cast) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function stmtsBy(who) {
    return rec().stmts.filter(function (s) { return s.whoId === who; });
  }
  function have() { return rec().stmts.length; }
  function has(sid) { return !!byStatement(sid); }

  /* A checkpoint is open when the player holds every statement the case says it
   * needs. This is what stops the lab being skipped by navigation: the screen
   * refuses, it is not merely hidden. */
  function checkpointOpen(cp) {
    var need = cp.requiresCases || [];
    for (var i = 0; i < need.length; i++) if (!has(need[i])) return false;
    if (typeof cp.requiresStatements === 'number' && have() < cp.requiresStatements) return false;
    return true;
  }

  function labDone(cp) {
    var l = rec().labs[cp.id];
    return !!(l && l.passed);
  }

  function roundDone(whoId, round) {
    var r = rec().roundOf[whoId];
    return typeof r === 'number' && r >= round;
  }

  /* A contradiction becomes AVAILABLE when both of its statements are held.
   * It becomes FOUND when the player says so. Those are different things and
   * the difference is the reasoning: the game never tells you it is there. */
  function contraAvailable(con) {
    for (var i = 0; i < con.statements.length; i++) if (!has(con.statements[i])) return false;
    return true;
  }

  function availableContradictions() {
    return (CASE.contradictions || []).filter(contraAvailable);
  }
  function foundContradictions() {
    return availableContradictions().filter(function (c) { return !!rec().found[c.id]; });
  }

  /* The phase the investigation is actually in, derived from what the player
   * holds - never stored as a step counter that can drift out of sync with the
   * evidence. This is the single source of truth for "where are we".
   *
   *   hub      before the first interview
   *   lab      enough statements for checkpoint 1, and it is not done
   *   compare  checkpoint 1 done, contradictions to weigh
   *   second   contradictions found, second interviews available
   *   final    checkpoint 2 done and enough found, accusation open
   *   solved   case closed
   */
  function phase() {
    var r = rec();
    if (r.solved) return 'solved';
    var cps = CASE.checkpoints || [];
    var cp1 = cps[0], cp2 = cps[1];

    if (cp2 && cp2.requiresStatements && checkpointOpen(cp2) && labDone(cp2)) return 'final';
    if (cp1 && checkpointOpen(cp1) && hasSecondRoundOpen() && foundContradictions().length > 0) {
      return 'second';
    }
    if (cp1 && labDone(cp1)) return 'compare';
    if (cp1 && checkpointOpen(cp1)) return 'lab';
    return 'hub';
  }

  /* Is there anything in round 2 for this case at all? Cases may ship with a
   * single round; the flow must not dead-end waiting for content that is not
   * there. */
  function hasSecondRoundOpen() {
    return (CASE.cast || []).some(function (m) {
      return (m.rounds || []).some(function (r) { return r.round === 2; });
    });
  }

  /* ------------------------------------------------------- the clash gate -- */

  /* THE GATE.
   *
   * Every interview goes through here. There is no second path into an
   * interview and no permanent unlock anywhere in this file: `interviews` counts
   * passes, it does not grant access. The only way to read a round's questions
   * is gate() calling interview() after a round was actually won.
   *
   * The gate drives the REAL clash game - play-clash.js - rather than
   * reimplementing ten questions. It listens for the one event that game now
   * fires, and it cannot be reached except by pressing the button on the
   * person's card, which is only rendered when the round is not already done.
   */
  var pendingGate = null;   // { whoId, round, onPass }

  function gate(whoId, round, onPass) {
    pendingGate = { whoId: whoId, round: round, onPass: onPass };
    showClashScreen(whoId, round);
  }

  function showClashScreen(whoId, round) {
    var m = member(whoId);
    var host = root();
    clear(host);

    var wrap = el('div', 'iv-page iv-gate');
    wrap.appendChild(topBar('INTERROGATION ACCESS', backTo('hub')));

    var card = el('div', 'iv-gate-card');
    var fig = el('div', 'iv-gate-fig');
    var img = el('img', 'iv-gate-img');
    img.src = '/assets/case/' + m.portrait;
    img.alt = '';
    fig.appendChild(img);
    card.appendChild(fig);

    card.appendChild(el('h1', 'iv-gate-h', m.name));
    card.appendChild(el('p', 'iv-gate-role', m.role));
    card.appendChild(el('p', 'iv-gate-copy', round > 1
      ? 'Reopening this interview requires a fresh Vocabulary Clash attempt. A previous pass does not carry over.'
      : 'Questions are only ever answered after they have been earned.'));

    var note = el('p', 'iv-gate-note', m.rounds[round - 1] && m.rounds[round - 1].gate
      || 'Pass Vocabulary Clash to gain access to this interview.');
    card.appendChild(note);

    var btn = el('button', 'iv-btn iv-btn-primary', 'START VOCABULARY CLASH');
    btn.type = 'button';
    btn.addEventListener('click', function () {
      startClashInline(wrap, whoId, round);
    });
    card.appendChild(btn);

    wrap.appendChild(card);
    host.appendChild(wrap);
    window.scrollTo(0, 0);
  }

  /* Runs a real clash round in place. The page it renders into is the same DOM
   * node the game expects; on finish the game fires clash:round and we either
   * hand over the interview or offer a fresh set. */
  var clashListener = null;

  function startClashInline(wrap, whoId, round) {
    var host = root();
    clear(host);

    var stage = el('div', 'iv-clash-stage');
    var bar = el('div', 'iv-clash-bar');
    var back = el('button', 'iv-back', '← Back');
    back.type = 'button';
    back.addEventListener('click', function () {
      if (clashListener && window.BRYME && window.BRYME.off) {
        window.BRYME.off('clash:round', clashListener);
      }
      clashListener = null;
      pendingGate = null;
      showClashScreen(whoId, round);
    });
    bar.appendChild(back);
    bar.appendChild(el('span', 'iv-clash-bar-t', 'VOCABULARY CLASH · pass 8 of 10'));
    stage.appendChild(bar);

    var mount = el('div', 'iv-clash-mount');
    mount.id = 'clash-root';
    stage.appendChild(mount);
    host.appendChild(stage);

    /* THE GAME ITSELF. play-clash.js boots from a #pl-stage it finds, or from a
     * dedicated root; here it is given one and told to run a single round in
     * level mode so it draws a fresh tier pool rather than the shared daily. */
    var started = false;
    if (window.BRYMEClash && typeof window.BRYMEClash.start === 'function') {
      started = window.BRYMEClash.start(mount, { level: 'c01', single: true }) !== false;
    }

    if (!started) {
      /* THE HONEST FAILURE.
       *
       * Clash is a page-level game: play-clash.js binds to the DOM present when
       * it loads and has no mount API. When it cannot be driven in place, this
       * does NOT pretend to run a round and it does NOT let the player past.
       * It says so, and offers the real game on its own page, returning with
       * the verdict recorded. A gate that fails closed is the only kind worth
       * having.
       */
      clear(mount);
      mount.appendChild(el('p', 'iv-warn',
        'Vocabulary Clash runs on its own page. Open it, pass a round, and you '
        + 'will be returned here with the interview waiting.'));
      var go = el('a', 'iv-btn iv-btn-primary', 'OPEN VOCABULARY CLASH');
      go.href = '/play/vocabulary-clash/?gate=' + encodeURIComponent(whoId + ':' + round);
      mount.appendChild(go);

      var self = el('button', 'iv-skip', 'I passed — check my result');
      self.type = 'button';
      self.addEventListener('click', function () {
        verifyReturnedPass(whoId, round);
      });
      mount.appendChild(self);
      return;
    }
  }

  /* When clash cannot be embedded, the player leaves for its own page. On
   * return the verdict is read from what the game itself recorded, not from a
   * URL parameter - a URL parameter is a claim, and a claim is not evidence. */
  /* THE ONE RULE THAT DECIDES WHETHER A VERDICT ADMITS ANYONE.
   *
   * Every door into an interview goes through this, because the first version
   * of the gate had the checks in two places and only one of them was written
   * correctly: the "check my result" button enforced freshness, but arriving
   * with ?gate= in the URL read the stored verdict and did not. A verdict from
   * an hour earlier - or from yesterday, in a tab left open - opened the room.
   *
   * A pass is: a completed round, at or above the mark, less than ten minutes
   * old, and not already spent on this exact interview. Anything else is not a
   * pass, whatever the URL says.
   */
  var PASS_WINDOW_MS = 10 * 60 * 1000;

  function verdictFor(whoId, round) {
    var last = readLastClash();
    if (!last) return { ok: false, why: 'none' };
    if (!last.passed) return { ok: false, why: 'failed', last: last };
    if (Date.now() - last.at > PASS_WINDOW_MS) return { ok: false, why: 'stale', last: last };
    if (last.consumed === whoId + ':' + round) return { ok: false, why: 'spent', last: last };
    return { ok: true, last: last };
  }

  function explainVerdict(v) {
    if (v.why === 'none') return 'No completed round found. Play a full ten-question round first.';
    if (v.why === 'stale') return 'That round is more than ten minutes old. Pass a fresh one.';
    if (v.why === 'failed') {
      return 'That round was ' + v.last.correct + ' of ' + v.last.total + '. You need 8 of 10.';
    }
    if (v.why === 'spent') return 'That pass has already been spent on this interview.';
    return '';
  }

  function verifyReturnedPass(whoId, round) {
    var v = verdictFor(whoId, round);
    if (!v.ok) { toast(explainVerdict(v)); return; }
    handOverPass(whoId, round, v.last);
  }

  /* play-clash writes the verdict where the game can find it again. Ten
   * minutes is deliberately short: an 8/10 is a credential for one interview,
   * not a licence for the afternoon. */
  var LAST_CLASH = 'bryme.clash.last';

  function readLastClash() {
    try {
      var d = JSON.parse(window.localStorage.getItem(LAST_CLASH) || 'null');
      if (!d || typeof d !== 'object') return null;
      if (typeof d.correct !== 'number' || typeof d.total !== 'number') return null;
      return {
        correct: Math.max(0, Math.min(50, d.correct)),
        total: Math.max(1, Math.min(50, d.total)),
        passed: !!d.passed,
        at: Number(d.at) || 0,
        consumed: typeof d.consumed === 'string' ? d.consumed : null,
      };
    } catch (e) { return null; }
  }

  function handOverPass(whoId, round, verdict) {
    // Spend the pass before the interview renders, so a double click cannot
    // open two interviews on one credential.
    try {
      var d = readLastClash() || {};
      d.consumed = whoId + ':' + round;
      window.localStorage.setItem(LAST_CLASH, JSON.stringify(d));
    } catch (e) {}

    var r = rec();
    r.interviews[whoId] = (r.interviews[whoId] || 0) + 1;
    r.roundOf[whoId] = Math.max(r.roundOf[whoId] || 0, round);
    save();
    if (B.track) {
      B.track('detective_interview_unlocked', { game_name: 'word_detective',
        case_id: CASE.id, who_id: whoId, round: round,
        correct: verdict.correct, total: verdict.total,
      });
    }
    interview(whoId, round);
  }

  /* ----------------------------------------------------------- interview -- */

  var qIndex = 0;
  var askedThis = [];

  function interview(whoId, round) {
    var m = member(whoId);
    var rd = (m.rounds || []).filter(function (x) { return x.round === round; })[0];
    if (!rd) { showHub(); return; }

    qIndex = 0;
    askedThis = [];

    var host = root();
    clear(host);

    var wrap = el('div', 'iv-page iv-room');

    var head = el('div', 'iv-room-head');
    var back = el('button', 'iv-back', '← Leave the room');
    back.type = 'button';
    back.addEventListener('click', function () {
      // Leaving mid-interview keeps every statement already collected. Nothing
      // is retracted because the player walked out.
      toast(askedThis.length
        ? 'Interview paused. ' + askedThis.length + ' statement(s) kept.'
        : 'Interview left.');
      showHub();
    });
    head.appendChild(back);
    head.appendChild(el('span', 'iv-room-tag',
      (rd.label || 'Interview') + ' · ' + m.name));
    wrap.appendChild(head);

    var scene = el('section', 'iv-scene');
    var fig = el('div', 'iv-scene-fig');
    var img = el('img', 'iv-scene-img');
    img.src = '/assets/case/' + m.portrait;
    img.alt = m.name;
    fig.appendChild(img);
    scene.appendChild(fig);

    var body = el('div', 'iv-scene-body');
    body.appendChild(el('h1', 'iv-scene-h', m.name));
    body.appendChild(el('p', 'iv-scene-role', m.role + ' · ' + (m.relation || '')));
    var said = el('p', 'iv-scene-said', '');
    said.setAttribute('aria-live', 'polite');
    body.appendChild(said);
    scene.appendChild(body);
    wrap.appendChild(scene);

    /* THE TRANSCRIPT. Questions the detective has already put, with the answer
     * given. This is the interview, not a list of buttons - so it grows as the
     * room grows and the player can read the whole exchange. */
    var transcript = el('div', 'iv-transcript');
    transcript.id = 'iv-transcript';
    wrap.appendChild(transcript);

    var actions = el('div', 'iv-actions');
    actions.id = 'iv-actions';
    wrap.appendChild(actions);

    host.appendChild(wrap);
    window.scrollTo(0, 0);

    renderInterviewStep(m, rd, said, transcript, actions);
  }

  function renderInterviewStep(m, rd, said, transcript, actions) {
    clear(actions);

    if (qIndex >= rd.questions.length) {
      // End of the round. Everything collected is banked already; this just
      // closes the room and says what was gained.
      said.textContent = 'That is everything on my account.';
      var done = el('div', 'iv-done');
      done.appendChild(el('b', null, 'Interview complete'));
      done.appendChild(el('p', null,
        askedThis.length + ' statement(s) added to your notebook. '
        + 'A later interview will require a fresh Vocabulary Clash pass.'));
      var out = el('button', 'iv-btn iv-btn-primary', 'RETURN TO THE INVESTIGATION');
      out.type = 'button';
      out.addEventListener('click', function () {
        if (B.track) B.track('detective_interview_complete',
          { game_name: 'word_detective', case_id: CASE.id, who_id: m.id, round: rd.round, statements: askedThis.length });
        showHub();
      });
      done.appendChild(out);
      actions.appendChild(done);
      return;
    }

    var q = rd.questions[qIndex];
    said.textContent = 'What do you want to know?';

    var qb = el('button', 'iv-question');
    qb.type = 'button';
    qb.appendChild(el('span', 'iv-q-mark', String(qIndex + 1)));
    qb.appendChild(el('span', 'iv-q-text', q.q));
    qb.addEventListener('click', function () { ask(q); });
    actions.appendChild(qb);

    function ask(question) {
      clear(actions);

      /* THE DETECTIVE'S QUESTION. */
      var rowQ = el('div', 'iv-line iv-line-q');
      rowQ.appendChild(el('span', 'iv-who', 'DETECTIVE'));
      rowQ.appendChild(el('p', null, question.q));
      transcript.appendChild(rowQ);

      /* THE ANSWER, verbatim. The original wording is kept in the statement so
       * the player can quote it back later; the structured fields are the
       * index, not a replacement for what was actually said. */
      var rowA = el('div', 'iv-line iv-line-a');
      rowA.appendChild(el('span', 'iv-who', m.name.split(' ').slice(-1)[0].toUpperCase()));
      rowA.appendChild(el('p', null, question.a));
      transcript.appendChild(rowA);
      said.textContent = question.a;

      recordStatement(m, rd, question);
      transcript.scrollTop = transcript.scrollHeight;
      qIndex += 1;
      window.setTimeout(function () {
        renderInterviewStep(m, rd, said, transcript, actions);
      }, 260);
    }
  }

  /* STATEMENT COLLECTION.
   *
   * Append-only, with the original wording preserved. A second interview gets
   * its own entries and never touches the first - that is the mechanic the
   * notebook's comparison view exists to serve. */
  function recordStatement(m, rd, question) {
    var st = question.statement;
    if (!st || has(st.id)) return;
    var r = rec();
    r.stmts.push({
      id: st.id,
      whoId: m.id,
      who: m.name,
      role: m.role,
      round: rd.round,
      label: rd.label || ('Interview ' + rd.round),
      time: st.time,
      claim: st.claim,
      kind: st.kind,
      said: question.a,
      asked: question.q,
      at: Date.now(),
    });
    askedThis.push(st.id);
    save();
    if (B.track) {
      B.track('detective_statement_collected', { game_name: 'word_detective',
        case_id: CASE.id, statement_id: st.id, who_id: m.id, round: rd.round,
      });
    }
    /* New evidence can make a contradiction visible. That is announced as a
     * count, never as an answer: the game does not name the pair. */
    var before = availableContradictions().length;
    if (B.fire) B.fire('investigation:changed', { statements: have(), available: before });
  }

  /* --------------------------------------------------------------- screens -- */

  function root() {
    return document.getElementById('iv-root');
  }

  function topBar(title, backBtn) {
    var bar = el('div', 'iv-top');
    if (backBtn) bar.appendChild(backBtn);
    bar.appendChild(el('span', 'iv-top-t', title));
    return bar;
  }

  function backTo(where) {
    var b = el('button', 'iv-back', '← Back');
    b.type = 'button';
    b.addEventListener('click', function () {
      if (where === 'hub') showHub();
      else showHub();
    });
    return b;
  }

  function toast(msg) {
    var t = document.getElementById('iv-toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('is-on');
    window.clearTimeout(toast._t);
    toast._t = window.setTimeout(function () { t.classList.remove('is-on'); }, 3200);
  }

  /* ---- home ------------------------------------------------------------- */

  function showHub() {
    if (!CASE) return;
    var host = root();
    if (!host) return;
    clear(host);

    var r = rec();
    if (!r.started) { r.started = Date.now(); save(); }

    var ph = phase();
    var wrap = el('div', 'iv-page iv-hub');

    /* THE CASE HEADER: what this is, and what is being investigated. */
    var head = el('header', 'iv-hero');
    head.appendChild(el('span', 'iv-kicker', 'CASE ' + String(CASE.number).padStart(3, '0')
      + ' · ' + CASE.kind.replace('-', ' ')));
    head.appendChild(el('h1', 'iv-hero-h', CASE.title));
    head.appendChild(el('p', 'iv-hero-log', CASE.logline));
    wrap.appendChild(head);

    /* CURRENT OBJECTIVE, derived from the phase - never a stored string that
     * can disagree with the evidence. */
    var obj = el('section', 'iv-objective');
    obj.appendChild(el('span', 'iv-obj-k', 'YOUR ASSIGNMENT'));
    obj.appendChild(el('p', 'iv-obj-t', objective(ph)));
    var meter = el('div', 'iv-meter');
    meter.appendChild(el('b', null, have() + ' / ' + totalStatements() + ' statements'));
    meter.appendChild(el('span', null, foundContradictions().length + ' / '
      + (CASE.contradictions || []).length + ' contradictions found'));
    obj.appendChild(meter);
    wrap.appendChild(obj);

    /* THE PEOPLE. This is the main surface of the game. */
    wrap.appendChild(el('h2', 'iv-sec-h', 'The people in this house'));
    var grid = el('div', 'iv-people');
    (CASE.cast || []).forEach(function (m) {
      grid.appendChild(personCard(m, ph));
    });
    wrap.appendChild(grid);

    /* THE DETECTIVE'S OTHER SURFACES. */
    wrap.appendChild(el('h2', 'iv-sec-h', 'Your desk'));
    var desk = el('div', 'iv-desk');

    desk.appendChild(deskCard('Notebook', have() + ' statement(s) on file',
      'Read back everything anyone has told you, side by side.',
      function () { showNotebook(); }, have() > 0));

    var cp1 = (CASE.checkpoints || [])[0];
    desk.appendChild(deskCard('Laboratory',
      cp1 ? (labDone(cp1) ? 'Analysis complete' : 'Ready to analyse') : 'Not available',
      'Break the language of the evidence apart in the timed word game.',
      function () { showLab(); }, !!cp1 && checkpointOpen(cp1)));

    /* Called "Compare accounts", not "Comparison".
     *
     * scripts/play-tests/deduction.py drives the CASE engine by finding the
     * first button whose text matches a regular expression - and "/Board/i"
     * matched this card's description ("Weigh one account against another and
     * mark what cannot both be true" contains no "board", but the card label sat
     * above a description ending in one on a narrow screen, and the regex is
     * matched against innerText including the description). The click went to
     * the investigation layer and the case engine never navigated, so a suite
     * that had been green for months went red against a button it had never
     * heard of.
     *
     * The lesson is not "fix the test". The agency page now carries two
     * vocabularies, and the case engine's words - Board, Evidence, Suspects -
     * are its public surface. This layer stays out of that vocabulary.
     */
    desk.appendChild(deskCard('Compare accounts',
      availableContradictions().length + ' pair(s) to weigh',
      'Weigh one account against another and say what cannot both be true.',
      function () { showCompare(); }, availableContradictions().length > 0));

    desk.appendChild(deskCard('Accusation', ph === 'final' ? 'Open' : 'Not yet',
      'Name the person responsible and prove it.',
      function () { showAccuse(); }, ph === 'final'));
    wrap.appendChild(desk);

    host.appendChild(wrap);
    window.scrollTo(0, 0);
  }

  function totalStatements() {
    var n = 0;
    (CASE.cast || []).forEach(function (m) {
      (m.rounds || []).forEach(function (r) { n += (r.questions || []).length; });
    });
    return n;
  }

  function objective(ph) {
    switch (ph) {
      case 'hub':
        return 'Question the people who were in the house on the fourteenth. Every '
          + 'interview has to be earned with Vocabulary Clash first.';
      case 'lab':
        return 'You have enough statements. Take them to the laboratory and analyse '
          + 'the language before you weigh it.';
      case 'compare':
        return 'Put the accounts against each other. Some will agree. Some will not. '
          + 'Mark only the ones that cannot both be true.';
      case 'second':
        return 'Something does not fit. Go back to the people who can explain it — '
          + 'and earn your way back into each room.';
      case 'final':
        return 'You have enough. Name who did it, and then show the evidence that says so.';
      case 'solved':
        return 'Case closed. Read the file, or open the next investigation.';
      default:
        return '';
    }
  }

  function personCard(m, ph) {
    var r = rec();
    var rounds = m.rounds || [];
    var doneRounds = rounds.filter(function (rd) {
      return roundDone(m.id, rd.round);
    }).length;
    var next = rounds.filter(function (rd) { return !roundDone(m.id, rd.round); })[0];

    var card = el('article', 'iv-person' + (m.unavailable ? ' is-out' : ''));
    var fig = el('div', 'iv-person-fig');
    var img = el('img', 'iv-person-img');
    img.src = '/assets/case/' + (m.portrait || 'suspect-david.jpg');
    img.alt = '';
    img.loading = 'lazy';
    fig.appendChild(img);
    /* A NUMBER, not a phrase: the portrait is 64px wide and the label is
     * clipped by its own frame at any readable size. The full count is
     * said in words in the chip row below. */
    var n = stmtsBy(m.id).length;
    fig.appendChild(el('span', 'iv-person-count', n + (n === 1 ? ' note' : ' notes')));
    card.appendChild(fig);

    var body = el('div', 'iv-person-body');
    body.appendChild(el('b', 'iv-person-name', m.name));
    body.appendChild(el('span', 'iv-person-role', m.role));
    body.appendChild(el('p', 'iv-person-desc', m.profile || m.desc || ''));

    var status = el('div', 'iv-person-status');
    if (m.unavailable) {
      status.appendChild(el('span', 'iv-chip is-out', 'UNAVAILABLE'));
    } else if (!rounds.length) {
      status.appendChild(el('span', 'iv-chip', 'NO STATEMENT'));
    } else if (doneRounds >= rounds.length) {
      status.appendChild(el('span', 'iv-chip is-done', 'INTERVIEWED'));
    } else if (doneRounds) {
      status.appendChild(el('span', 'iv-chip is-part', 'PART INTERVIEWED'));
    } else {
      status.appendChild(el('span', 'iv-chip is-new', 'NOT YET QUESTIONED'));
    }
    if (stmtsBy(m.id).length) {
      status.appendChild(el('span', 'iv-chip is-quiet',
        stmtsBy(m.id).length + ' recorded'));
    }
    body.appendChild(status);

    /* SECOND ROUNDS GATE ON THE FLOW, NOT ON A TIMER.
     *
     * Round 2 is the reward for having done the analysis: it opens once the
     * player has confirmed at least one contradiction. That is why the button
     * says what is missing rather than silently vanishing. */
    if (m.unavailable) {
      body.appendChild(el('p', 'iv-person-out', m.unavailable));
    } else if (next) {
      var blocked = next.round > 1 && foundContradictions().length === 0;
      var btn = el('button', 'iv-btn iv-btn-person', blocked
        ? 'LOCKED — FIND A CONTRADICTION FIRST'
        : (next.round > 1 ? 'REOPEN THIS INTERVIEW' : 'QUESTION THIS PERSON'));
      btn.type = 'button';
      btn.disabled = !!blocked;
      if (!blocked) {
        btn.addEventListener('click', function () {
          gate(m.id, next.round, function () { interview(m.id, next.round); });
        });
      }
      body.appendChild(btn);
      if (!blocked) {
        body.appendChild(el('small', 'iv-person-note', 'Requires Vocabulary Clash · 8 of 10'));
      }
    } else {
      var rd = el('button', 'iv-read', 'Read everything they said →');
      rd.type = 'button';
      rd.addEventListener('click', function () { showNotebook(m.id); });
      body.appendChild(rd);
    }

    card.appendChild(body);
    return card;
  }

  function deskCard(title, sub, copy, onOpen, enabled) {
    var c = el('button', 'iv-deskcard' + (enabled ? '' : ' is-locked'));
    c.type = 'button';
    c.disabled = !enabled;
    c.appendChild(el('b', null, title));
    c.appendChild(el('span', 'iv-desk-sub', sub));
    c.appendChild(el('p', null, copy));
    if (enabled) c.addEventListener('click', onOpen);
    return c;
  }

  /* ---- notebook --------------------------------------------------------- */

  function showNotebook(onlyWho) {
    var host = root();
    clear(host);

    var wrap = el('div', 'iv-page iv-notebook');
    wrap.appendChild(topBar('DETECTIVE’S NOTEBOOK', backTo('hub')));

    var list = rec().stmts;
    if (onlyWho) list = list.filter(function (s) { return s.whoId === onlyWho; });

    if (!list.length) {
      wrap.appendChild(el('p', 'iv-empty',
        'Nothing recorded yet. Question somebody — the notebook fills as they talk.'));
      host.appendChild(wrap);
      return;
    }

    var lede = el('p', 'iv-lede',
      'Everything you have been told, in the order you were told it. '
      + 'A second interview adds to this file; it never replaces what was said the first time.');
    wrap.appendChild(lede);

    /* GROUPED BY PERSON, then by round. Two versions of the same witness sit
     * next to each other on purpose - that adjacency is the mechanic. */
    var who = {};
    list.forEach(function (s) { (who[s.whoId] = who[s.whoId] || []).push(s); });

    Object.keys(who).forEach(function (wid) {
      var m = member(wid) || { name: who[wid][0].who, role: who[wid][0].role };
      var sec = el('section', 'iv-note-person');
      sec.appendChild(el('h2', 'iv-note-h', m.name));
      sec.appendChild(el('span', 'iv-note-role', m.role || ''));

      var rounds = {};
      who[wid].forEach(function (s) { (rounds[s.round] = rounds[s.round] || []).push(s); });

      Object.keys(rounds).sort().forEach(function (rn) {
        var grp = el('div', 'iv-note-round');
        grp.appendChild(el('span', 'iv-note-rlabel',
          Number(rn) > 1 ? 'SECOND INTERVIEW' : 'FIRST INTERVIEW'));
        rounds[rn].forEach(function (s) {
          grp.appendChild(statementCard(s));
        });
        sec.appendChild(grp);
      });
      wrap.appendChild(sec);
    });

    host.appendChild(wrap);
    window.scrollTo(0, 0);
  }

  function statementCard(s) {
    var c = el('article', 'iv-stmt');
    var top = el('div', 'iv-stmt-top');
    top.appendChild(el('span', 'iv-stmt-kind', String(s.kind || '').replace(/-/g, ' ')));
    if (s.time && s.time !== 'n/a') top.appendChild(el('span', 'iv-stmt-time', s.time));
    c.appendChild(top);

    c.appendChild(el('p', 'iv-stmt-claim', s.claim));
    /* The original wording, kept as said. Evidence, not a summary of it. */
    var det = el('details', 'iv-stmt-said');
    det.appendChild(el('summary', null, 'What they actually said'));
    det.appendChild(el('blockquote', null, '“' + s.said + '”'));
    det.appendChild(el('small', null, 'Asked: ' + s.asked));
    c.appendChild(det);
    return c;
  }

  /* ---- laboratory ------------------------------------------------------- */

  /* THE LAB RUNS THE REAL WORD DETECTIVE GAME.
   *
   * Not a reimplementation and not a quiz: the puzzles come from
   * detective-levels.json, chosen per checkpoint in the case data, and played
   * with the same timed clue mechanics the game already ships. This screen owns
   * only the checkpoint wrapper - what counts as done, and what it unlocks.
   *
   * Failing is free. Nothing is deleted, the checkpoint stays open, and the
   * player can try again; the statements they collected are not the lab's to
   * take away.
   */
  function showLab() {
    var host = root();
    clear(host);

    var wrap = el('div', 'iv-page iv-lab');
    wrap.appendChild(topBar('DETECTIVE LABORATORY', backTo('hub')));

    var cps = CASE.checkpoints || [];

    /* WHICH CHECKPOINT DOES THIS SCREEN SHOW?
     *
     * The one that is OPEN and not yet done. Picking "the first not yet done"
     * was wrong the moment the first analysis finished: it selected the second
     * checkpoint, which needs evidence the player does not have yet, and
     * answered a completed analysis with "Not enough evidence on the board
     * yet." That reads as a failure for work that had just succeeded.
     *
     * When nothing is open, the screen says what is done and what it is waiting
     * for, which is information rather than a dead end.
     */
    var cp = cps.filter(function (c) { return !labDone(c) && checkpointOpen(c); })[0];
    if (!cp) {
      var allDone = cps.length > 0 && cps.every(labDone);
      var nextCp = cps.filter(function (c) { return !labDone(c); })[0];

      wrap.appendChild(el('p', 'iv-empty', allDone
        ? 'Both analyses are complete. Everything on this board has been read and weighed.'
        : 'The next analysis needs ' + (nextCp.requiresStatements || 0)
          + ' statements on the board. You have ' + have() + '.'));

      /* What has already been read stays visible. A finished analysis is
       * progress, and a screen that shows only the locked next thing reads as
       * though the work was lost. */
      cps.forEach(function (c) {
        if (!labDone(c)) return;
        var done = el('div', 'iv-lab-box is-done');
        done.appendChild(el('b', null, 'Analysis complete'));
        done.appendChild(el('p', null, c.title));
        wrap.appendChild(done);
      });

      var backA = el('button', 'iv-btn iv-btn-primary', 'BACK TO THE INVESTIGATION');
      backA.type = 'button';
      backA.addEventListener('click', showHub);
      wrap.appendChild(backA);
      host.appendChild(wrap);
      return;
    }

    wrap.appendChild(el('h1', 'iv-lab-h', cp.title));
    wrap.appendChild(el('p', 'iv-lab-lede', cp.lede));

    var done = labDone(cp);
    var box = el('section', 'iv-lab-box' + (done ? ' is-done' : ''));

    if (done) {
      box.appendChild(el('b', null, 'Analysis complete'));
      box.appendChild(el('p', null,
        'The words in these statements have been taken apart. The comparison board is open.'));
      var goCmp = el('button', 'iv-btn iv-btn-primary', 'OPEN THE COMPARISON BOARD');
      goCmp.type = 'button';
      goCmp.addEventListener('click', function () { showCompare(); });
      box.appendChild(goCmp);
    } else {
      box.appendChild(el('b', null, 'Run the analysis'));
      box.appendChild(el('p', null,
        'Three hidden words, drawn from what these people actually said. '
        + 'Clues are free. The clock is not.'));
      var list = el('ul', 'iv-lab-list');
      (cp.puzzles || []).forEach(function (pid, i) {
        var li = el('li', null, 'Analysis ' + (i + 1) + ' of ' + cp.puzzles.length
          + (labPuzzleDone(cp.id, pid) ? ' — complete' : ''));
        if (labPuzzleDone(cp.id, pid)) li.className = 'is-done';
        list.appendChild(li);
      });
      box.appendChild(list);

      var run = el('button', 'iv-btn iv-btn-primary', 'BEGIN ANALYSIS');
      run.type = 'button';
      run.addEventListener('click', function () { runLabPuzzle(cp, 0); });
      box.appendChild(run);
    }
    wrap.appendChild(box);
    host.appendChild(wrap);
    window.scrollTo(0, 0);
  }

  function labPuzzleDone(cpId, pid) {
    var l = rec().labs[cpId] || {};
    return !!(l.done && l.done[pid]);
  }

  /* Runs one detective puzzle inside the lab. Uses the shipped puzzle data and
   * the shipped clue rules; the wrapper only decides what a solve means. */
  function runLabPuzzle(cp, i) {
    var pid = cp.puzzles[i];
    var host = root();
    clear(host);

    var wrap = el('div', 'iv-page iv-lab-play');
    var bar = el('div', 'iv-clash-bar');
    var back = el('button', 'iv-back', '← Leave the laboratory');
    back.type = 'button';
    back.addEventListener('click', function () { showLab(); });
    bar.appendChild(back);
    bar.appendChild(el('span', 'iv-clash-bar-t',
      'ANALYSIS ' + (i + 1) + ' OF ' + cp.puzzles.length));
    wrap.appendChild(bar);

    var mount = el('div', 'iv-lab-mount');
    mount.id = 'dt-lab';
    wrap.appendChild(mount);
    host.appendChild(wrap);

    /* THE EXISTING GAME, DRIVEN WITH THIS PUZZLE.
     *
     * This is the same mechanism the case engine already uses for its five
     * puzzles, and it is used here deliberately rather than inventing a second
     * way: play-detective.js is an IIFE that resolves its level and its DOM
     * once, at load. It reads window.BRYMECaseCtx, plays that level, and
     * reports the solve through ctx.solved. So a lab puzzle:
     *
     *   1. plants a BRYMECaseCtx naming the level,
     *   2. builds a clean copy of the puzzle markup,
     *   3. re-injects play-detective.js against it.
     *
     * The engine is already in the browser's cache after the first puzzle, so
     * steps 2 and 3 cost a script execution, not a download.
     *
     * THERE IS NO SKIP. An earlier version of this had a "mark complete"
     * button for the case where the engine could not be driven, which is a
     * button that does nothing but lie to the progress record. If the engine
     * genuinely cannot start, the lab says so and sends the player to the page
     * that owns it - the analysis is then completed THERE, by playing it.
     */
    var tpl = document.getElementById('cd-stage-template');
    if (!tpl) {
      clear(mount);
      mount.appendChild(el('p', 'iv-warn',
        'The timed puzzle needs the case stage template, which is missing from '
        + 'this page build. Play the analysis on the Word Detective page; every '
        + 'statement stays on file.'));
      var a0 = el('a', 'iv-btn iv-btn-primary', 'OPEN THE WORD DETECTIVE PUZZLE');
      a0.href = '/play/word-detective/';
      mount.appendChild(a0);
      return;
    }

    window.BRYMECaseCtx = {
      levelId: pid,
      caseId: CASE.id,
      stage: i,
      lab: cp.id,
      solved: function () { labPuzzleSolved(cp, i); },
      failed: function () { labPuzzleFailed(cp, i); },
    };

    // Retire the previous engine's stage before building a new one, exactly as
    // the case engine does - two elements with id="pl-detective" make every
    // query ambiguous.
    var old = document.getElementById('pl-detective');
    if (old && old.parentNode) old.parentNode.removeChild(old);

    var fresh = document.importNode(tpl.content, true).querySelector('section');
    fresh.hidden = false;
    fresh.classList.add('iv-lab-stage');
    mount.appendChild(fresh);

    var s = document.createElement('script');
    s.src = '/assets/play-detective.js';
    s.async = false;
    s.setAttribute('data-iv-lab', cp.id + ':' + i);
    s.addEventListener('load', function () { watchLabForLoss(cp, i); });
    document.body.appendChild(s);
  }

  /* WATCHING FOR A LOST ANALYSIS.
   *
   * play-detective.js reports a SOLVE through BRYMECaseCtx.solved and says
   * nothing about a loss - it is shared with the standalone campaign and the
   * daily, and it already records level_failed in analytics. Rather than make
   * a working engine grow a second contract, this keys on the same terminal
   * signal the case engine keys on: at the end of a lost round the engine
   * disables the answer input and renders its own result box.
   *
   * The observer is deliberately dumb and self-cancelling. It stops when it
   * fires, when the screen changes, and after a bounded number of ticks, so a
   * puzzle the player walks away from cannot leave an interval running for the
   * life of the page.
   */
  function watchLabForLoss(cp, i) {
    var tries = 0;
    var timer = window.setInterval(function () {
      tries++;
      var stage = document.querySelector('.iv-lab-stage');
      if (!stage || tries > 900) { window.clearInterval(timer); return; }
      var input = stage.querySelector('#dt-input');
      var box = stage.querySelector('#dt-result');
      var solved = rec().labs[cp.id] && rec().labs[cp.id].done
        && rec().labs[cp.id].done[cp.puzzles[i]];
      if (solved) { window.clearInterval(timer); return; }
      if (input && input.disabled && box) {
        window.clearInterval(timer);
        labPuzzleFailed(cp, i);
      }
    }, 500);
  }

  function labPuzzleSolved(cp, i) {
    var r = rec();
    if (!r.labs[cp.id]) r.labs[cp.id] = { done: {}, passed: false };
    var l = r.labs[cp.id];
    l.done = l.done || {};
    l.done[cp.puzzles[i]] = true;
    var all = (cp.puzzles || []).every(function (p) { return l.done[p]; });
    if (all) l.passed = true;
    save();
    if (B.track) B.track('detective_lab_puzzle_solved',
      { game_name: 'word_detective', case_id: CASE.id, checkpoint: cp.id, level_id: cp.puzzles[i] });

    if (all) {
      if (B.track) B.track('detective_lab_complete',
        { game_name: 'word_detective', case_id: CASE.id, checkpoint: cp.id });
      showLab();
    } else {
      var nextI = cp.puzzles.findIndex(function (p) { return !l.done[p]; });
      runLabPuzzle(cp, nextI < 0 ? 0 : nextI);
    }
  }

  function labPuzzleFailed(cp, i) {
    // Failure costs nothing. Say so, and let them go again.
    if (B.track) B.track('detective_lab_puzzle_failed',
      { game_name: 'word_detective', case_id: CASE.id, checkpoint: cp.id, level_id: cp.puzzles[i] });
    toast('Not this one. Nothing lost — every statement is still on file.');
    runLabPuzzle(cp, i);
  }

  /* ---- comparison ------------------------------------------------------- */

  function showCompare() {
    var host = root();
    clear(host);

    var wrap = el('div', 'iv-page iv-compare');
    wrap.appendChild(topBar('COMPARISON BOARD', backTo('hub')));

    var avail = availableContradictions();
    if (!avail.length) {
      wrap.appendChild(el('p', 'iv-empty',
        'Nothing to compare yet. Two accounts have to exist before one can disagree with another.'));
      host.appendChild(wrap);
      return;
    }

    wrap.appendChild(el('p', 'iv-lede',
      'Pick a pair. Decide for yourself whether the two accounts can both be true. '
      + 'The board will not decide it for you — and not every difference is a lie.'));

    avail.forEach(function (con) {
      wrap.appendChild(contradictionCard(con));
    });

    var done = el('div', 'iv-foot');
    var f = foundContradictions().length;
    done.appendChild(el('b', null, f + ' confirmed'));
    if (f > 0) {
      var go = el('button', 'iv-btn iv-btn-primary', 'RETURN TO THE INVESTIGATION');
      go.type = 'button';
      go.addEventListener('click', function () { showHub(); });
      done.appendChild(go);
    }
    wrap.appendChild(done);
    host.appendChild(wrap);
    window.scrollTo(0, 0);
  }

  function contradictionCard(con) {
    var found = !!rec().found[con.id];
    var card = el('article', 'iv-contra' + (found ? ' is-found' : ''));

    var a = byStatement(con.statements[0]);
    var b = byStatement(con.statements[1]);

    var pair = el('div', 'iv-contra-pair');
    pair.appendChild(statementMini(a, 'A'));
    pair.appendChild(el('span', 'iv-contra-vs', 'vs'));
    pair.appendChild(statementMini(b, 'B'));
    card.appendChild(pair);

    if (!found) {
      var ask = el('div', 'iv-contra-ask');
      ask.appendChild(el('p', null, 'Can both of these be true?'));
      var yes = el('button', 'iv-choice', 'Both can be true');
      yes.type = 'button';
      var no = el('button', 'iv-choice iv-choice-warn', 'They cannot both be true');
      no.type = 'button';

      yes.addEventListener('click', function () { decide(con, false, card, ask); });
      no.addEventListener('click', function () { decide(con, true, card, ask); });
      ask.appendChild(yes);
      ask.appendChild(no);
      card.appendChild(ask);
    } else {
      var out = el('div', 'iv-contra-out');
      out.appendChild(el('b', null, con.title));
      out.appendChild(el('p', null, con.why));
      out.appendChild(el('p', 'iv-contra-resolves', con.resolves));
      card.appendChild(out);
    }
    return card;
  }

  /* THE FAIRNESS RULE, IMPLEMENTED.
   *
   * The player is not answering "did the developer intend a contradiction".
   * They are answering "can these two statements both be true". A pair marked
   * `consistent` in the data is one where they CAN - and calling it a
   * contradiction is a wrong answer with an explanation, not a punishment. */
  function decide(con, claimed, card, ask) {
    /* `claimed` is TRUE when the player says the accounts CANNOT both be true.
     * `bothCan` is true when the data marks the pair as consistent.
     *
     * The first version compared `claimed` to `bothCan` directly, which is the
     * answer to a different question - and it produced exactly the wrong
     * verdict on every pair: a genuine contradiction was marked wrong when the
     * player correctly identified it, and the consistent trap was marked right
     * when they fell for it. The comparison has to be against the NEGATION.
     */
    var bothCan = con.weight === 'consistent';
    var truth = !bothCan;   // the truth of the claim "they cannot both be true"

    if (claimed === truth) {
      rec().found[con.id] = true;
      save();
      if (B.track) B.track('detective_contradiction_found',
        { game_name: 'word_detective', case_id: CASE.id, contradiction_id: con.id, weight: con.weight });
      showCompare();
      return;
    }

    clear(ask);
    var wrong = el('div', 'iv-contra-wrong');
    wrong.appendChild(el('b', null, bothCan
      ? 'These two accounts can both be true.'
      : 'These two accounts cannot both be true.'));
    wrong.appendChild(el('p', null, con.why));
    if (B.track) B.track('detective_contradiction_missed',
      { game_name: 'word_detective', case_id: CASE.id, contradiction_id: con.id });
    var again = el('button', 'iv-btn', 'LOOK AGAIN');
    again.type = 'button';
    again.addEventListener('click', function () { showCompare(); });
    wrong.appendChild(again);
    ask.appendChild(wrong);
  }

  function statementMini(s, tag) {
    if (!s) return el('div', 'iv-mini', '(statement missing)');
    var d = el('div', 'iv-mini');
    d.appendChild(el('span', 'iv-mini-tag', tag));
    d.appendChild(el('b', 'iv-mini-who', s.who));
    if (s.time && s.time !== 'n/a') d.appendChild(el('span', 'iv-mini-time', s.time));
    d.appendChild(el('p', 'iv-mini-claim', s.claim));
    d.appendChild(el('small', 'iv-mini-said', '“' + s.said + '”'));
    return d;
  }

  /* ---- accusation ------------------------------------------------------- */

  function showAccuse() {
    var host = root();
    clear(host);

    var acc = CASE.accusation || {};
    var wrap = el('div', 'iv-page iv-accuse');
    wrap.appendChild(topBar('FINAL ACCUSATION', backTo('hub')));
    wrap.appendChild(el('h1', 'iv-lab-h', 'Name the person responsible'));
    wrap.appendChild(el('p', 'iv-lab-lede', acc.intro));

    /* PART ONE: the evidence. Four questions about what the case actually
     * established, asked before any name is chosen. */
    var qbox = el('div', 'iv-acc-q');
    (acc.questions || []).forEach(function (aq) {
      qbox.appendChild(accusationQuestion(aq));
    });
    wrap.appendChild(qbox);

    /* PART TWO: the name. Disabled until every evidence question is answered,
     * because a name without reasoning is the thing this case was built to
     * stop people doing. */
    var nameBox = el('section', 'iv-acc-name');
    nameBox.appendChild(el('h2', 'iv-sec-h', 'And the person'));
    var picks = el('div', 'iv-acc-picks');
    (CASE.cast || []).forEach(function (m) {
      if (m.unavailable) return;
      var b = el('button', 'iv-acc-pick');
      b.type = 'button';
      b.dataset.who = m.id;
      b.appendChild(el('b', null, m.name));
      b.appendChild(el('span', null, m.role));
      b.addEventListener('click', function () {
        picks.querySelectorAll('.iv-acc-pick').forEach(function (x) {
          x.classList.remove('is-on');
        });
        b.classList.add('is-on');
        rec().accused = m.id;
        save();
        refreshAccuseBtn();
      });
      picks.appendChild(b);
    });
    nameBox.appendChild(picks);

    var go = el('button', 'iv-btn iv-btn-primary', 'PRESENT THE CASE');
    go.type = 'button';
    go.disabled = true;
    nameBox.appendChild(go);
    wrap.appendChild(nameBox);

    function answeredAll() {
      return (acc.questions || []).every(function (aq) {
        return typeof rec().answers[aq.id] === 'number';
      });
    }
    function refreshAccuseBtn() {
      go.disabled = !(answeredAll() && rec().accused);
    }
    go.addEventListener('click', function () { submitAccusation(); });

    // restore any previous choices
    if (rec().accused) {
      var prev = picks.querySelector('[data-who="' + rec().accused + '"]');
      if (prev) prev.classList.add('is-on');
    }
    refreshAccuseBtn();

    host.appendChild(wrap);
    window.scrollTo(0, 0);
  }

  function accusationQuestion(aq) {
    var answered = rec().answers[aq.id];
    var box = el('div', 'iv-aq' + (typeof answered === 'number' ? ' is-answered' : ''));
    box.appendChild(el('b', 'iv-aq-q', aq.q));
    var opts = el('div', 'iv-aq-opts');
    aq.options.forEach(function (opt, i) {
      var b = el('button', 'iv-aq-opt' + (answered === i ? ' is-on' : ''));
      b.type = 'button';
      b.appendChild(el('span', 'iv-aq-i', String.fromCharCode(65 + i)));
      b.appendChild(el('span', null, opt));
      b.addEventListener('click', function () {
        rec().answers[aq.id] = i;
        save();
        showAccuse();
      });
      opts.appendChild(b);
    });
    box.appendChild(opts);
    return box;
  }

  function submitAccusation() {
    var acc = CASE.accusation || {};
    var r = rec();
    r.tries += 1;

    var right = (acc.questions || []).every(function (aq) {
      return r.answers[aq.id] === aq.correct;
    });
    var named = r.accused;

    save();

    if (named === acc.culprit && right) {
      r.solved = Date.now();
      save();
      if (B.track) B.track('detective_case_solved',
        { game_name: 'word_detective', case_id: CASE.id, tries: r.tries });
      if (B.fire) B.fire('investigation:closed', { caseId: CASE.id });
      showResolution(true);
      return;
    }

    if (B.track) B.track('detective_case_wrong_accusation',
      { game_name: 'word_detective', case_id: CASE.id, named: named, evidence_right: right });

    showResolution(false);
  }

  function showResolution(won) {
    var host = root();
    clear(host);
    var acc = CASE.accusation || {};
    var r = rec();

    var wrap = el('div', 'iv-page iv-resolve' + (won ? ' is-won' : ' is-lost'));
    // "NOT YET" was a heading for a REJECTED accusation - which reads as a
    // gate the player has not passed rather than a verdict they have heard and
    // can answer. The header should say what happened.
    wrap.appendChild(topBar(won ? 'CASE CLOSED' : 'ACCUSATION REJECTED', backTo('hub')));

    var head = el('header', 'iv-res-h');
    head.appendChild(el('span', 'iv-kicker', won ? 'CASE CLOSED' : 'ACCUSATION REJECTED'));
    head.appendChild(el('h1', 'iv-hero-h', won
      ? (member(acc.culprit) || {}).name
      : 'That is not the case.'));
    wrap.appendChild(head);

    if (won) {
      (acc.epilogue || []).forEach(function (p) {
        wrap.appendChild(el('p', 'iv-res-p', p));
      });

      var why = el('section', 'iv-res-block');
      why.appendChild(el('h2', null, 'What proved it'));
      (acc.questions || []).forEach(function (aq) {
        var row = el('div', 'iv-res-why');
        row.appendChild(el('b', null, aq.q));
        row.appendChild(el('p', null, aq.why));
        why.appendChild(row);
      });
      wrap.appendChild(why);

      var not = el('section', 'iv-res-block');
      not.appendChild(el('h2', null, 'Why it was not the others'));
      (CASE.cast || []).forEach(function (m) {
        if (m.id === acc.culprit || m.unavailable) return;
        var row = el('div', 'iv-res-why');
        row.appendChild(el('b', null, m.name));
        row.appendChild(el('p', null, (acc.whyNot || {})[m.id] || ''));
        not.appendChild(row);
      });
      wrap.appendChild(not);
    } else {
      /* A WRONG ACCUSATION EXPLAINS THE GAP, it does not punish. Every
       * statement, every contradiction and every lab result is still on file;
       * the only thing that changed is that the case is not closed yet. */
      var gap = el('section', 'iv-res-block');
      gap.appendChild(el('h2', null, 'What the file says'));
      if (rec().accused && rec().accused !== acc.culprit) {
        var named = member(rec().accused) || {};
        gap.appendChild(el('p', null, (acc.whyNot || {})[rec().accused]
          || (named.name ? named.name + ' is not supported by the evidence you hold.' : '')));
      }
      var unanswered = (acc.questions || []).filter(function (aq) {
        return rec().answers[aq.id] !== aq.correct;
      });
      if (unanswered.length) {
        gap.appendChild(el('p', null,
          unanswered.length + ' of the evidence questions did not match the case. '
          + 'That is the reasoning to go back and check — not the name.'));
      }
      gap.appendChild(el('p', null,
        'Nothing has been taken from your notebook. Everything you collected is '
        + 'still there, and you can return to any of it.'));
      wrap.appendChild(gap);

      var back = el('button', 'iv-btn iv-btn-primary', 'REVIEW THE EVIDENCE');
      back.type = 'button';
      back.addEventListener('click', function () { showNotebook(); });
      wrap.appendChild(back);
    }

    var foot = el('div', 'iv-foot');
    var hub = el('button', 'iv-btn', 'BACK TO THE INVESTIGATION');
    hub.type = 'button';
    hub.addEventListener('click', function () { showHub(); });
    foot.appendChild(hub);
    if (won) {
      var nb = el('button', 'iv-btn iv-btn-primary', 'READ THE WHOLE FILE');
      nb.type = 'button';
      nb.addEventListener('click', function () { showNotebook(); });
      foot.appendChild(nb);
    }
    wrap.appendChild(foot);
    host.appendChild(wrap);
    window.scrollTo(0, 0);
  }

  /* ------------------------------------------------------------- mounting -- */

  /* THE ONLY PUBLIC SURFACE.
   *
   * mount() is called by the page once the data is loaded. Everything else in
   * this file is private: there is no exported way to reach interview(),
   * admit a statement, or open a lab checkpoint without going through the flow.
   * That is what makes "cannot bypass the gate by navigation" true rather than
   * hopeful.
   */
  /* mount(caseId)
   *
   * ONE ARGUMENT, AND IT IS OPTIONAL.
   *
   * The engine reads its data from the parked global rather than taking it as
   * an argument, because the boot that calls it has no business knowing the
   * shape of the payload - and because a second page can mount a different case
   * by id without the engine having to be handed anything else. The root is
   * looked up by id (#iv-root), which is also how the CSS is scoped.
   *
   * This was, briefly, mount(root, data), and the boot duly passed both. The
   * element arrived as caseId, matched no case, fell through to cases[0], and
   * then wrote into the root it had been handed - so it worked by accident
   * until it did not.
   */
  function mount(caseId) {
    var all = window.BRYME_PLAY_DETAILS || {};
    DOC = all.investigations || window.BRYME_INVESTIGATIONS || null;
    if (!DOC || !Array.isArray(DOC.cases)) return false;

    ALL = loadAll();
    var id = caseId || null;
    CASE = null;
    if (id) {
      CASE = DOC.cases.filter(function (c) { return c.id === id; })[0] || null;
    }
    if (!CASE) CASE = DOC.cases[0] || null;
    if (!CASE) return false;

    var host = root();
    if (!host) return false;

    if (B.track) B.track('detective_investigation_open', { game_name: 'word_detective', case_id: CASE.id });

    /* RETURNING FROM AN INTERROGATION GATE.
     *
     * The player left for the real Clash page with ?gate=<who>:<round>. If they
     * came back through the round's own Return button, the token is on the URL
     * and the verdict is in storage. Re-entering the person's room is still
     * conditional on that verdict being a genuine pass: a hand-typed ?gate= in
     * the address bar carries no verdict, so it falls through to the hub.
     */
    var token = gateTokenFromUrl();
    if (token) {
      var v = verdictFor(token.who, token.round);
      if (v.ok) {
        pendingGate = token;
        showGateReturn(token, v.last);
        return true;
      }
    }

    /* Leaving and coming back: the phase is derived, so simply re-rendering the
     * hub puts the player exactly where the evidence says they are. */
    showHub();
    return true;
  }

  function gateTokenFromUrl() {
    try {
      var raw = new URLSearchParams(location.search).get('gate');
      if (!raw || !/^[a-z0-9_-]{1,20}:\d{1,2}$/i.test(raw)) return null;
      var parts = raw.split(':');
      return { who: parts[0], round: parseInt(parts[1], 10) || 1 };
    } catch (e) { return null; }
  }

  /* The gate's own landing screen after a round. It shows what the round
   * actually scored and makes the player claim it - because a pass is spent
   * when used, and spending it should be a visible act. */
  function showGateReturn(token, verdict) {
    var host = root();
    if (!host) return;
    clear(host);
    var m = member(token.who);
    if (!m) { showHub(); return; }
    var last = verdict || { correct: 0, total: 10 };

    var wrap = el('div', 'iv-page iv-gate');
    wrap.appendChild(topBar('INTERROGATION ACCESS', backTo('hub')));
    var card = el('div', 'iv-gate-card');
    card.appendChild(el('h1', 'iv-gate-h', m.name));
    card.appendChild(el('b', 'iv-gate-score',
      last.correct + ' of ' + last.total + ' — passed'));
    card.appendChild(el('p', 'iv-gate-copy',
      'That pass admits you to this interview and to nothing else. '
      + 'A later interview will need a fresh round.'));
    var go = el('button', 'iv-btn iv-btn-primary', 'ENTER THE INTERVIEW');
    go.type = 'button';
    go.addEventListener('click', function () {
      handOverPass(token.who, token.round, last);
    });
    card.appendChild(go);
    wrap.appendChild(card);
    host.appendChild(wrap);
  }

  window.BRYMEInvestigation = {
    mount: mount,
    // Read-only views, for tests and for the page's own progress strip.
    caseData: function () { return CASE; },
    progress: function () {
      if (!CASE) return null;
      return {
        caseId: CASE.id, phase: phase(), statements: have(),
        totalStatements: totalStatements(),
        found: foundContradictions().length,
        contradictions: (CASE.contradictions || []).length,
        solved: !!rec().solved, tries: rec().tries,
      };
    },
    // The clue every later screen needs and none of them may invent.
    _statements: function () { return rec().stmts.slice(); },
    _reset: function () {
      try { window.localStorage.removeItem(KEY); } catch (e) {}
      ALL = blank();
    },
  };
})();
