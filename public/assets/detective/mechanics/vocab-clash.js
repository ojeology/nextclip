/* Vocabulary Clash — ported as a MECHANIC.
 *
 * This is the existing engine's rules, not a competing rewrite of them:
 *
 *   5 questions, pass at 4; includes a typed word guess and classic puzzle
 *   no duplicate question inside one attempt
 *   answer positions shuffled on every draw
 *   retries avoid recently served questions while the pool allows it
 *   recent questions are remembered across gates on this browser
 *   each round mixes case clues, meanings, synonyms, antonyms and teasers
 *
 * What is different is the ENTRY POINT. The old file was a page-level IIFE
 * that hunted for #pl-clash at load and owned the whole document. This one is
 * handed a container and returns a verdict. That difference is the whole
 * rebuild: it is what lets a gate open inside the interview scene instead of
 * navigating the player to /play/vocabulary-clash/ and back.
 *
 * IT KNOWS NOTHING ABOUT THE STORY. It is given a bank and a container. It has
 * never heard of Otto Blackwood, and a second case needs no change here.
 */
(function (root) {
  'use strict';

  var QUESTIONS_PER_ROUND = 5;
  var OPTIONS_PER_QUESTION = 4;
  var PASS_FRACTION = 0.8;
  var RECENT_KEY = 'bryme-detective-clash-recent-v1';
  var RECENT_LIMIT = 200;

  function passMark(total) { return Math.ceil(total * PASS_FRACTION); }

  /* ------------------------------------------------------------- shuffling */

  /* Fisher-Yates on a copy. The copy matters: the bank is shared state and a
   * shuffle that mutated it in place would reorder every later attempt. */
  function shuffled(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function valid(q) {
    return q && Array.isArray(q.options) && q.options.length >= 2 &&
      typeof q.correct === 'number' && q.correct >= 0 &&
      q.correct < q.options.length && (q.prompt || '').trim();
  }

  /* A question is USABLE only if it has at least four options once prepared.
   * The brief fixes four options per question; a three-option question is not
   * made to four by padding it with nothing. */
  function fourOptions(q) {
    if (q && q.kind === 'guess' && typeof q.answer === 'string' && q.answer.trim() && (q.prompt || '').trim()) {
      return {id:String(q.id),kind:'guess',prompt:q.prompt,answer:q.answer,alternatives:Array.isArray(q.alternatives)?q.alternatives.slice():[],why:q.why||''};
    }
    if (!valid(q)) return null;
    if (q.options.length !== OPTIONS_PER_QUESTION) return null;
    /* Shuffle the option ORDER and carry `correct` with it. */
    var pairs = q.options.map(function (text, i) { return { text: text, right: i === q.correct }; });
    pairs = shuffled(pairs);
    var options = [], correct = 0;
    pairs.forEach(function (p, i) { options.push(p.text); if (p.right) correct = i; });
    /* THE PROVENANCE TRAVELS WITH THE QUESTION.
     *
     * This rebuilds each question and used to copy only the four fields it
     * needed to ask it, which silently dropped the case context the gate now
     * carries: the sentence the word came from and who said it. The quotation
     * was therefore never on screen, and the screen looked exactly like the
     * generic quiz it was meant to stop being. A whitelist here is a place where
     * new fields go to die; the fields are copied explicitly but the two that
     * carry the story are named so that removing them breaks something visible. */
    return {
      id: q.id !== undefined ? String(q.id) : (q.prompt || '').slice(0, 40),
      prompt: q.prompt,
      options: options,
      correct: correct,
      why: q.why || '',
      difficulty: q.difficulty || 1,
      kind: q.kind || 'meaning',
      word: q.word || '',
      fromLine: q.fromLine || '',
      fromWho: q.fromWho || ''
    };
  }

  /* ------------------------------------------------------------- the draw */

  /* drawRound(bank, n, recentIds)
   *
   * Never repeats inside one attempt; avoids recentIds within each category
   * while that category has fresh questions. Order is shuffled. */
  function drawRound(bank, n, recentIds) {
    var recent = {};
    (recentIds || []).forEach(function (id) { recent[id] = 1; });

    var usable = [];
    for (var i = 0; i < bank.length; i++) {
      var q = fourOptions(bank[i]);
      if (q) usable.push(q);
    }
    if (usable.length < n) n = usable.length;

    var chosen = [];
    function take(kind, amount) {
      var pool = usable.filter(function (q) { return q.kind === kind && chosen.indexOf(q) === -1; });
      var fresh = shuffled(pool.filter(function (q) { return !recent[q.id]; }));
      var repeats = shuffled(pool.filter(function (q) { return !!recent[q.id]; }));
      fresh.concat(repeats).slice(0, Math.min(amount, Math.max(0, n - chosen.length))).forEach(function (q) { chosen.push(q); });
    }
    // Five-question interviews deliberately include a genuine traditional
    // brain teaser and a typed word guess, then other vocabulary types.
    // A caller's specialist-only bank (e.g. the lab) remains specialist-only.
    if (n === 5 && usable.some(function(q){return q.kind==='classic';}) && usable.some(function(q){return q.kind==='guess';})) {
      take('classic',1); take('guess',1); take('synonym',1); take('antonym',1);
      shuffled(['meaning','case']).forEach(function(kind){take(kind,1);});
    } else if (n >= 10) {
      take('logic',2); take('meaning',2); take('synonym',2); take('antonym',2); take('case',2);
    } else {
      take('synonym',1); take('antonym',1); take('meaning',1); take('logic',1); take('case',1);
    }
    var remaining=usable.filter(function(q){return chosen.indexOf(q)===-1;});
    shuffled(remaining.filter(function(q){return !recent[q.id];})).concat(shuffled(remaining.filter(function(q){return !!recent[q.id];})))
      .slice(0, Math.max(0,n-chosen.length)).forEach(function(q){chosen.push(q);});
    var drawn = shuffled(chosen).slice(0, n);
    return drawn;
  }

  // A separate, bounded history key never modifies or clears case progress.
  // Private browsing or disabled storage still leaves the current attempt and
  // in-panel retry working; only cross-gate memory becomes unavailable.
  function recentHistory() {
    try {
      var value = JSON.parse(root.localStorage.getItem(RECENT_KEY) || '[]');
      return Array.isArray(value) ? value.filter(function (id) { return typeof id === 'string'; }).slice(-RECENT_LIMIT) : [];
    } catch (e) { return []; }
  }
  function remember(ids) {
    var history = recentHistory();
    ids.forEach(function (id) {
      var at = history.indexOf(id);
      if (at !== -1) history.splice(at, 1);
      history.push(id);
    });
    try { root.localStorage.setItem(RECENT_KEY, JSON.stringify(history.slice(-RECENT_LIMIT))); } catch (e) {}
  }

  /* --------------------------------------------------------------- render */

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }

  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }

  /* mount(container, opts) → Promise<{passed, score, details}>
   *
   * opts.bank        array of questions
   * opts.onExit()    called when the player gives up or finishes
   * opts.attempt     attempt number, for the heading
   */
  var specialsPromise = null;
  function loadSpecials() {
    if (!specialsPromise) specialsPromise = root.fetch('/assets/detective/data/clash-specials.json?v=1', {credentials:'same-origin'}).then(function(r){if(!r.ok)throw new Error('specials unavailable');return r.json();}).catch(function(e){specialsPromise=null;throw e;});
    return specialsPromise;
  }
  function mount(container, opts) {
    opts=opts||{};
    if (opts.specials === false || opts.specialsLoaded) return mountPrepared(container,opts);
    clear(container);container.appendChild(el('p','dt-empty','Loading the question mix…'));
    return loadSpecials().then(function(extra){
      if (!container.isConnected) return {passed:false,score:0,details:{reason:'closed'}};
      if (!Array.isArray(extra) || !extra.some(function(q){return q.kind==='classic';}) || !extra.some(function(q){return q.kind==='guess';})) throw new Error('incomplete question mix');
      return mountPrepared(container,Object.assign({},opts,{bank:(opts.bank||[]).concat(extra),specialsLoaded:true}));
    }).catch(function(){clear(container);container.appendChild(el('p','dt-empty','The question mix could not load. Close this panel and try again.'));return {passed:false,score:0,details:{reason:'specials-unavailable'}};});
  }
  function mountPrepared(container, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var bank = opts.bank || [];
      var attempt = opts.attempt || 1;
      var recent = recentHistory().concat(opts.recentIds || []);
      var questions = drawRound(bank, QUESTIONS_PER_ROUND, recent);
      if (questions.length === QUESTIONS_PER_ROUND) remember(questions.map(function (q) { return q.id; }));
      var idx = 0;
      var score = 0;
      var mark = passMark(questions.length);
      var resolved = false;

      function finish(passed, note) {
        if (resolved) return;
        resolved = true;
        var details = {
          total: questions.length,
          correct: score,
          mark: mark,
          attempt: attempt,
          ids: questions.map(function (q) { return q.id; }),
          note: note || ''
        };
        clear(container);
        var done = el('div', 'dt-gate-body');
        var title = el('p', 'dt-overlay-title',
          passed ? 'You have their attention.' : 'Not this time.');
        done.appendChild(title);
        if (!passed && opts.suspect) {
          var refusal = el('div', 'dt-refusal');
          if (opts.suspect.portrait) { var portrait = el('img', 'dt-refusal-face'); portrait.src = opts.suspect.portrait; portrait.alt = ''; refusal.appendChild(portrait); }
          var spoken = el('div'); spoken.appendChild(el('b', 'dt-refusal-name', opts.suspect.name));
          spoken.appendChild(el('p', 'dt-refusal-quote', '“I prefer not to speak.”'));
          refusal.appendChild(spoken); done.appendChild(refusal);
        }
        var sub = el('p', 'dt-overlay-sub',
          'You answered ' + score + ' of ' + questions.length + '. ' +
          (passed ? 'The interview is open.' : 'You need ' + mark + ' to pass.'));
        done.appendChild(sub);

        var row = el('div', 'dt-briefing-controls');
        var back = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Back to suspects');
        back.type = 'button';
        back.addEventListener('click', function () {
          resolve({ passed: false, score: score, details: details });
          if (opts.onExit) opts.onExit();
        });
        row.appendChild(back);
        if (!passed) {
          var retry = el('button', 'dt-btn dt-btn--small', 'Try a new set');
          retry.type = 'button';
          retry.addEventListener('click', function () {
            /* A FRESH DRAW, not the same ten again. recentIds carries what was
             * just asked so the retry genuinely differs. */
            mount(container, {
              bank: bank, specialsLoaded: true, specials: opts.specials,
              suspect: opts.suspect,
              attempt: attempt + 1,
              recentIds: recent.concat(details.ids),
              onExit: opts.onExit
            }).then(resolve);
          });
          row.appendChild(retry);
        }
        done.appendChild(row);
        container.appendChild(done);
        /* Keep the original gate promise pending after a miss. Resolving it
         * here would detach the shell from the retry, so even a later pass
         * could never open the interview. The retry settles this same promise. */
        if (passed) resolve({ passed: true, score: score, details: details });
      }

      /* ============================================ READING THE STATEMENT
       *
       * WHAT WAS WRONG.
       *
       * This gate was a ten-question multiple-choice vocabulary quiz with a
       * heading that said "Vocabulary Clash". The questions came from a general
       * dictionary bank - "which word fits this meaning: the savage and
       * excessive killing of many people" - so the player was pulled out of a
       * murder investigation to answer a word test, and then dropped back in.
       * That is a standalone mini-game wearing the case as a hat, which is
       * exactly what the brief said not to build.
       *
       * WHAT IT IS NOW.
       *
       * The case data has always carried labClues: words taken FROM each
       * suspect's own statement, with the meaning they carry IN that statement.
       * "Departed - another word for left", from Mrs. Blackwood's account of her
       * husband going out. "Solitary - alone, with no one to confirm it", from
       * the butler's pantry alibi. The vocabulary IS the testimony.
       *
       * So the gate is reframed as what it actually is: you are being asked to
       * read a statement carefully before you are allowed to sit opposite the
       * person who made it. The heading says so. The clue is quoted from the
       * sentence they said. And the feedback - right or wrong - tells you what
       * the word means in the case, so a miss teaches you something about the
       * night rather than just costing you a point.
       *
       * The current rule is 4 of 5, no timer, retry free. The mechanic
       * is unchanged. Only the fiction around it moved, which was the point. */
      function renderQuestion() {
        clear(container);
        if (idx >= questions.length) { finish(score >= mark, 'complete'); return; }
        var q = questions[idx];

        var head = el('div', 'dt-briefing-head');
        head.appendChild(el('span', 'dt-briefing-label',
          'Question ' + (idx + 1) + ' of ' + questions.length + ' · score ' + score));
        head.appendChild(el('span', 'dt-briefing-label', 'Pass ' + mark));
        container.appendChild(head);

        var bar = el('div', 'dt-gate-progress');
        var fill = el('i');
        fill.style.width = Math.round((idx / questions.length) * 100) + '%';
        bar.appendChild(fill);
        container.appendChild(bar);

        /* THE SENTENCE THIS WORD CAME FROM. Set as a quotation, attributed, so
         * the player is reading evidence and not a test item. */
        if (q.fromLine) {
          var src = el('blockquote', 'dt-vc-source');
          src.appendChild(el('span', 'dt-vc-source-q', '\u201c' + q.fromLine + '\u201d'));
          if (q.fromWho) {
            src.appendChild(el('span', 'dt-vc-source-who', '\u2014 ' + q.fromWho));
          }
          container.appendChild(src);
        }

        /* The ask and the clue are two different kinds of sentence - an
         * instruction and an explanation - so they are two elements rather
         * than one paragraph with a line break in it. That lets the ask stay
         * small and constant and the clue carry the weight in the evidence
         * serif, which is where the player's eye should go. */
        if(q.kind==='classic'||q.kind==='guess')container.appendChild(el('p','dt-briefing-label',q.kind==='classic'?'CLASSIC BRAIN TEASER':'GUESS THE WORD'));
        var parts = String(q.prompt || '').split('\n\n');
        container.appendChild(el('p', 'dt-gate-ask', parts[0] || ''));
        if (parts[1]) container.appendChild(el('p', 'dt-gate-prompt', parts[1]));

        if (q.kind === 'guess') {
          var row=el('div','dt-inputrow'), input=el('input','dt-input');
          input.type='text';input.autocomplete='off';input.setAttribute('autocapitalize','none');input.setAttribute('spellcheck','false');input.setAttribute('aria-label','Type your word guess');input.setAttribute('enterkeyhint','done');
          var submit=el('button','dt-btn dt-btn--small','Submit guess');submit.type='button';row.appendChild(input);row.appendChild(submit);container.appendChild(row);
          function guess(){var value=String(input.value||'').trim().toLocaleLowerCase();if(!value)return;input.disabled=true;submit.disabled=true;var accepted=[q.answer].concat(q.alternatives||[]).map(function(x){return String(x).trim().toLocaleLowerCase();});var right=accepted.indexOf(value)!==-1;if(right)score++;var fb=el('div','dt-feedback '+(right?'is-right':'is-wrong'));fb.appendChild(el('p','dt-feedback-h',right?'Correct':'The word was “'+q.answer+'”'));if(q.why)fb.appendChild(el('p','dt-feedback-why',q.why));var next=el('button','dt-btn dt-btn--small',idx+1>=questions.length?'See result':'Next question');next.type='button';next.addEventListener('click',function(){idx++;renderQuestion();});fb.appendChild(next);container.appendChild(fb);next.focus();}
          submit.addEventListener('click',guess);input.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();guess();}});return;
        }
        var list = el('div', 'dt-gate-options');
        var buttons = [];
        q.options.forEach(function (text, i) {
          var b = el('button', 'dt-option', text);
          b.type = 'button';
          b.setAttribute('data-i', String(i));
          b.addEventListener('click', function () { choose(i, buttons, q); });
          buttons.push(b);
          list.appendChild(b);
        });
        container.appendChild(list);
      }

      function choose(i, buttons, q) {
        /* One answer per question: the handler is replaced by disabling, not by
         * a flag that could be raced by a double tap. */
        buttons.forEach(function (b) { b.disabled = true; });
        var right = i === q.correct;
        if (right) score += 1;
        buttons[q.correct].classList.add('is-right');
        if (!right) buttons[i].classList.add('is-wrong');

        var fb = el('div', 'dt-feedback ' + (right ? 'is-right' : 'is-wrong'));
        /* On a miss the heading says what the word actually means in this case,
         * so the loss is information rather than a scolding. */
        fb.appendChild(el('p', 'dt-feedback-h',
          right ? 'Correct' : (q.word ? 'The word was “' + q.word + '”' : 'Not quite')));
        if (q.why) fb.appendChild(el('p', 'dt-feedback-why', q.why));
        var next = el('button', 'dt-btn dt-btn--small',
          idx + 1 >= questions.length ? 'See result' : 'Next question');
        next.type = 'button';
        next.addEventListener('click', function () { idx += 1; renderQuestion(); });
        fb.appendChild(next);
        container.appendChild(fb);
        next.focus();
      }

      if (questions.length < QUESTIONS_PER_ROUND) {
        container.appendChild(el('p', 'dt-empty', 'Not enough questions loaded. Close this panel and try again.'));
        resolve({ passed: false, score: 0, details: { total: 0, reason: 'no-questions' } });
        return;
      }
      renderQuestion();
    });
  }

  var api = {
    mount: mount,
    drawRound: drawRound,
    recentHistory: recentHistory,
    passMark: passMark,
    QUESTIONS_PER_ROUND: QUESTIONS_PER_ROUND,
    PASS_FRACTION: PASS_FRACTION
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BRYMEClash = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
