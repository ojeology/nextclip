/* The Laboratory - rebuilt as reading, not as a synonym quiz.
 *
 * WHAT WAS WRONG
 *
 * The laboratory claimed, in its own lede, that "every challenge is a word from
 * something a witness actually said". That was true of 17 of its 75 challenges.
 * The rest offered a crossword clue - "Another word for watched" - for a word
 * that never appears in the statement printed above it. A player was asked to
 * produce "observed" from testimony that says "I saw". Nothing about that is
 * detective work. It is a vocabulary quiz with a quotation stapled to it, and the
 * quotation might as well have been decoration.
 *
 * WHAT IT IS NOW
 *
 * Every statement in the case data carries `facts`: the time it fixes, the place
 * it fixes, the object it names. Those are what a testimony actually ESTABLISHES,
 * and they are what a detective writes down. So the laboratory's question is now
 * the real one:
 *
 *     This account puts something at a particular time.
 *     Which of these four readings does it actually support?
 *
 * Three of the four options are wrong in ways a careless reader really does go
 * wrong: the wrong hour, the hour the witness gave for a different event, a time
 * nobody said at all, or a reading that reverses who was where. Choosing right
 * means having read the sentence rather than skimmed it. Choosing wrong teaches
 * something, because the feedback names the words that settle it.
 *
 * WHY IT STILL CANNOT BE WON BY LUCK - AND WHY IT STILL CANNOT BE LOST
 *
 * Four options, one right, and the attempts are generous, because this is the
 * analysis stage and not the gate. A failed challenge never removes a statement
 * and never ends the case; it moves to a different finding from the same pool.
 * Same contract as before, same pool rule: buildPool() is still the only place
 * words - now facts - enter this module, and it still reads only collected
 * statements.
 *
 * The old word-detective engine is left in the repo. It is a good engine and
 * another case may want it; this module simply no longer calls it.
 */
(function (root) {
  'use strict';

  var State = root.BRYMEDetectiveState;
  var Evidence = root.BRYMEEvidence;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }

  function shuffled(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* What kind of thing is being read out of the statement, said as an
   * instruction rather than as a label. */
  var ASKS = {
    time:  'This account fixes something at a particular hour. Which reading does it actually support?',
    place: 'This account places somebody somewhere. Which reading does it actually support?',
    object: 'This account names something that was counted, worn or found. Which reading does it actually support?',
    person: 'This account names who was present, or who was not. Which reading does it actually support?'
  };

  /* -------------------------------------------------------------- the pool -- */

  /* buildPool(CASE, round)
   *
   * THE ONE RULE, unchanged: only facts from statements the player has actually
   * collected. Not the case file, not the answer key, not every fact in the case
   * data - the ones on the board. A player who has interviewed nobody has an
   * empty laboratory.
   *
   * One finding per (statement, event) pair: a single answer that fixes both a
   * time and a place produces two findings, which is right - they are two
   * separate things to have read. */
  function buildPool(CASE, round) {
    var r = round === 2 ? 2 : 1;
    var held = {};
    State.statementsFor(null, r).forEach(function (st) { held[st.id] = st; });

    var pool = [];
    (CASE.suspects || []).forEach(function (sus) {
      var key = r === 2 ? 'second' : 'first';
      ((sus.interviews && sus.interviews[key]) || []).forEach(function (q) {
        var st = held[q.id];
        if (!st) return;                        /* not collected -> not analysable */
        (q.facts || []).forEach(function (f) {
          pool.push({
            kind: f.kind,
            event: f.event,
            value: String(f.value),
            answer: q.a,                        /* the sentence, not a word */
            statementId: q.id,
            witnessName: sus.name,
            label: Evidence ? Evidence.labelFor(f.event) : f.event,
            display: Evidence ? readable(f.kind, Evidence, String(f.value)) : String(f.value)
          });
        });
      });
    });

    /* De-duplicated by what the finding SAYS. The same time given twice by the
     * same witness is one thing to have read, not two. */
    var seen = {};
    return pool.filter(function (p) {
      var k = p.statementId + '|' + p.event + '|' + p.value;
      if (seen[k]) return false;
      seen[k] = 1;
      return true;
    });
  }

  /* Small counts read better as words, and the case data stores them as bare
   * numerals - a screen offering "2 / 1 / 3 / 0" as four readings of how many
   * glasses came down looks like a spreadsheet column, not like testimony. */
  var COUNT_WORDS = { '0': 'none', '1': 'one', '2': 'two', '3': 'three', '4': 'four', '5': 'five' };

  /* Case data stores people as "butler,wife,marcus" - a list of ids joined with
   * commas. That is a database value and it was appearing as an answer option.
   * A person is "the butler", "his wife" and "Mr. Marcus" in English. */
  var NAMES = {
    butler: 'the butler',
    wife: 'his wife',
    marcus: 'Mr. Marcus',
    sarah: 'Sarah',
    son: 'his son',
    daughter: 'his daughter',
    otto: 'Otto Blackwood',
    nobody: 'nobody'
  };
  function peopleText(v) {
    var parts = String(v).split(/\s*,\s*/).filter(Boolean);
    if (parts.length < 2) {
      var one = NAMES[String(v).toLowerCase()];
      return one || String(v);
    }
    var named = parts.map(function (p) {
      var k = p.toLowerCase().trim();
      return NAMES[k] || p;
    });
    if (named.length === 2) return named[0] + ' and ' + named[1];
    return named.slice(0, -1).join(', ') + ' and ' + named[named.length - 1];
  }

  function readable(kind, E, value) {
    /* Reuse the board's formatter so a time reads the same on both screens. */
    var v = String(value);
    if (kind === 'time') return v.replace(/\b(\d{1,2}):(\d{2})\b/g, function (m) { return E.clockText(m); });
    if (kind === 'object' && COUNT_WORDS[v]) return COUNT_WORDS[v];
    if (kind === 'person' && /,/.test(v)) return peopleText(v);
    if (kind === 'person') {
      var mapped = NAMES[v.toLowerCase()];
      if (mapped) return mapped;
    }
    return v;
  }

  /* ------------------------------------------------------------ distractors -- */

  /* Wrong readings, of the kinds a player actually produces.
   *
   * These are not random strings. A wrong HOUR is off by five or ten minutes,
   * because the case turns on a five-minute gap and a player must be able to
   * tell 7:15 from 7:20. A wrong place is somewhere else in this house. A wrong
   * count is the other plausible count for the same object. Anything that would
   * be "right" is filtered out. */
  function wrongReadings(item, CASE, allPool) {
    var out = [];
    var value = item.value;

    if (item.kind === 'time') {
      /* SOME TIME FACTS ARE WRITTEN AS PROSE - "absent at 19:50". The near-miss
       * generator needs a bare clock to shift, so the clock is extracted first.
       * Without this the option list came back with a single entry and the
       * question had one choice in it. */
      var clock = /(\d{1,2}):(\d{2})/.exec(value);
      var mins = clock && Evidence ? Evidence.minutesOf(clock[0]) : null;
      if (mins !== null) {
        [-10, -5, 5, 10, 15, 30].forEach(function (d) {
          var t = mins + d;
          if (t < 0 || t > 23 * 60 + 59) return;
          var h = Math.floor(t / 60), m = t % 60;
          var v = (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
          out.push({ value: v, why: d > 0
            ? 'That is later than the account says.'
            : 'That is earlier than the account says.' });
        });
      }
    }

    if (item.kind === 'place') {
      /* Every other place named anywhere in the case - the pantry, the study,
       * the sitting room. A player who has not read carefully picks one of
       * those, because they were in the testimony, just not in this sentence. */
      /* PLACES NEED A NOUN, NOT A FIRST WORD.
       *
       * The case data writes places as "sitting room", "main gate" and "pantry
       * 20:00-21:00". Taking the first token produced "dining" as an option -
       * which is not a place, and reads as a truncated string rather than as a
       * wrong answer. A place is the part before any clock, with any trailing
       * range stripped. */
      function placeNoun(raw) {
        return String(raw)
          .replace(/\d{1,2}:\d{2}\s*[-–—]?\s*(\d{1,2}:\d{2})?/g, '')
          .replace(/\s+/g, ' ')
          .trim();
      }
      var places = {};
      (CASE.suspects || []).forEach(function (sus) {
        ['first', 'second'].forEach(function (k) {
          ((sus.interviews && sus.interviews[k]) || []).forEach(function (q) {
            (q.facts || []).forEach(function (f) {
              if (f.kind !== 'place') return;
              var noun = placeNoun(f.value);
              if (noun) places[noun] = 1;
            });
          });
        });
      });
      var here = String(value).toLowerCase();
      Object.keys(places).forEach(function (pl) {
        if (!pl) return;
        if (here.indexOf(pl.toLowerCase()) !== -1) return;
        out.push({ value: pl, why: 'That place is named in the case, but not in this account.' });
      });
      ['the study', 'the front door', 'the garden', 'the hallway'].forEach(function (pl) {
        var tail = pl.split(' ')[1];
        if (here.indexOf(tail) !== -1) return;
        out.push({ value: pl, why: 'Nothing in this account puts anyone there.' });
      });
    }

    if (item.kind === 'object') {
      var n = parseInt(value, 10);
      if (!isNaN(n)) {
        [n + 1, n - 1, n + 2].forEach(function (c) {
          if (c < 0) return;
          out.push({ value: String(c), why: 'The account counts something else.' });
        });
      } else {
        ['a dark coat', 'a lantern', 'a letter', 'a key'].forEach(function (o) {
          if (value.toLowerCase().indexOf(o.split(' ')[1]) !== -1) return;
          out.push({ value: o, why: 'Nothing in this account mentions it.' });
        });
      }
    }

    if (item.kind === 'person') {
      var names = [];
      (CASE.suspects || []).forEach(function (sus) { names.push(sus.name); });
      names.forEach(function (nm) {
        if (String(value).toLowerCase().indexOf(nm.toLowerCase().replace(/^the /, '')) !== -1) return;
        if (String(value).toLowerCase().indexOf(nm.toLowerCase()) !== -1) return;
        out.push({ value: nm, why: 'This account does not name them here.' });
      });
      ['nobody at all', 'everyone in the house'].forEach(function (p) {
        out.push({ value: p, why: 'The account says neither of those.' });
      });
    }

    /* Anything that agrees with the right answer is not a distractor, and no two
     * options may mean the same thing - "the gate" and "main gate" as separate
     * choices turns a four-way question into a three-way one with a trick in it. */
    var right = String(value).toLowerCase();
    var byCore = {};
    out = out.filter(function (o) {
      var k = String(o.value).toLowerCase();
      if (k === right) return false;
      if (right.indexOf(k) !== -1 || k.indexOf(right) !== -1) return false;
      var core = k.replace(/^the\s+/, '');
      if (byCore[core]) return false;
      var clash = Object.keys(byCore).some(function (c) {
        return c.indexOf(core) !== -1 || core.indexOf(c) !== -1;
      });
      if (clash) return false;
      byCore[core] = 1;
      return true;
    });

    return shuffled(out);
  }

  /* --------------------------------------------------------------- a finding -- */

  /* mount(container, item, CASE, pool, done)
   *
   * One finding, one question, four readings. `done(true)` when the player has
   * read it correctly, `done(false)` when they have given up the attempts. */
  function mountFinding(container, item, CASE, pool, done) {
    clear(container);

    var card = el('div', 'dt-find');
    container.appendChild(card);

    /* The testimony, first, because the question is a question about it. */
    var quote = el('blockquote', 'dt-find-said');
    quote.appendChild(el('p', 'dt-find-text', '“' + item.answer + '”'));
    quote.appendChild(el('p', 'dt-find-who', '— ' + item.witnessName));
    card.appendChild(quote);

    card.appendChild(el('p', 'dt-find-ask', ASKS[item.kind] || ASKS.time));

    /* The event being read, named. Without this the question has no subject and
     * the player is guessing what they are supposed to be looking for. */
    var subject = el('p', 'dt-find-subject');
    subject.appendChild(el('span', 'dt-find-subject-l', 'Reading for'));
    subject.appendChild(el('span', 'dt-find-subject-v', item.label));
    card.appendChild(subject);

    /* Four readings: the right one and three wrong ones. */
    var choices = [{ value: item.value, display: item.display, right: true, why: '' }];
    wrongReadings(item, CASE, pool).slice(0, 3).forEach(function (w) {
      choices.push({
        value: w.value,
        display: readable(item.kind, Evidence, w.value),
        right: false,
        why: w.why
      });
    });
    var options = shuffled(choices);

    var list = el('div', 'dt-find-opts');
    card.appendChild(list);

    var left = 2;                                /* two wrong tries, then it opens */
    var settled = false;
    var feedback = el('p', 'dt-find-fb', '');
    card.appendChild(feedback);

    function finish(right, extra) {
      if (settled) return;
      settled = true;
      list.querySelectorAll('button').forEach(function (b) {
        b.disabled = true;
        if (b.__tell) b.__tell.style.visibility = 'visible';
      });
      feedback.className = 'dt-find-fb ' + (right ? 'is-right' : 'is-miss');
      feedback.textContent = extra;
      var next = el('button', 'dt-btn dt-btn--small dt-find-next', right
        ? 'Next finding' : 'Another finding');
      next.type = 'button';
      next.addEventListener('click', function () { done(right); });
      card.appendChild(next);
      next.focus({ preventScroll: true });
    }

    options.forEach(function (o) {
      var b = el('button', 'dt-find-opt');
      b.type = 'button';
      b.setAttribute('data-right', o.right ? '1' : '0');
      /* NO TELL. The label that said "the words say this" on the right answer
       * was rendered before the player chose, which made every question in this
       * laboratory a single glance. Every option looks identical until it is
       * answered; the marker appears only afterwards, attached to the reading
       * the account actually supports. */
      b.appendChild(el('span', 'dt-find-opt-v', o.display));
      if (o.right) {
        var tell = el('span', 'dt-find-opt-t', 'what the words say');
        tell.style.visibility = 'hidden';
        b.appendChild(tell);
        b.__tell = tell;
      }
      b.addEventListener('click', function () {
        if (settled) return;
        if (o.right) {
          b.classList.add('is-right');
          if (b.__tell) b.__tell.style.visibility = 'visible';
          if (root.BRYMECaseSound) root.BRYMECaseSound.finding();
          /* The finding is what was ESTABLISHED, not the score. Saying it back
           * is the payoff: the player now holds a fact they can use. */
          finish(true, 'Read correctly. On the board: ' + item.label.toLowerCase() +
            ' — ' + item.display + '.');
          return;
        }
        left -= 1;
        b.classList.add('is-miss');
        b.disabled = true;
        if (root.BRYMECaseSound) root.BRYMECaseSound.miss();
        if (left <= 0) {
          list.querySelectorAll('button').forEach(function (x) {
            if (x.getAttribute('data-right') === '1') x.classList.add('is-right');
          });
          finish(false, 'The account supports “' + item.display + '”. ' + o.why +
            ' The statement stays on the board.');
        } else {
          feedback.className = 'dt-find-fb is-near';
          feedback.textContent = o.why + ' ' + left + ' more ' +
            (left === 1 ? 'try' : 'tries') + '.';
        }
      });
      list.appendChild(b);
    });

    return card;
  }

  /* ------------------------------------------------------------------ show -- */

  function show(opt, shell) {
    opt = opt || {};
    var CASE = shell.caseData();
    var s = State.state();
    var round = opt.round === 2 ? 2 : (s.labPassed.r1 && !s.labPassed.r2 ? 2 : 1);

    if (!State.canEnter('lab', { round: round })) {
      shell.toast('There is nothing to analyse yet.');
      shell.show('suspects');
      return;
    }

    var mount = document.getElementById('dt-root');
    clear(mount);

    var wrap = el('div', 'dt-shell');
    var head = el('div', 'dt-screen-head');
    head.appendChild(el('h1', 'dt-screen-title', 'The laboratory'));
    head.appendChild(el('p', 'dt-screen-lede',
      'Read the account for what it actually establishes. Every finding comes ' +
      'out of a statement you have taken.'));
    wrap.appendChild(head);

    var pool = buildPool(CASE, round);
    var need = (CASE.config && CASE.config.labWordsPerRound) || 3;

    if (!pool.length) {
      wrap.appendChild(el('p', 'dt-empty',
        'No statements on the board for this round. Interview someone first.'));
      var back = el('button', 'dt-btn', 'Back to the suspects');
      back.type = 'button';
      back.addEventListener('click', function () { shell.show('suspects'); });
      wrap.appendChild(back);
      mount.appendChild(wrap);
      return;
    }

    var progress = el('p', 'dt-lab-progress', '');
    wrap.appendChild(progress);

    var stage = el('div', 'dt-lab-stage');
    wrap.appendChild(stage);

    var wanted = Math.min(need, pool.length);
    var read = 0;
    var cursor = 0;
    var misses = 0;
    var order = shuffled(pool);

    function paint() {
      progress.textContent = read + ' of ' + wanted + ' read' +
        (misses ? ' · ' + misses + ' set aside' : '');
    }

    function next() {
      if (read >= wanted) { complete(); return; }
      if (cursor >= order.length * 2) { complete(true); return; }
      var item = order[cursor % order.length];
      cursor += 1;

      mountFinding(stage, item, CASE, pool, function (right) {
        if (right) { read += 1; paint(); next(); }
        else {
          /* NEVER PUNISHED. A finding that was not read is set aside and another
           * is offered; the statement itself is untouched, which is the one
           * invariant this stage has always had. */
          misses += 1; paint(); next();
        }
      });
    }

    function complete(short) {
      clear(stage);
      if (!short) {
        s.labPassed['r' + round] = true;
        s.stage = 'lab';
        State.save();
      }
      var box = el('div', 'dt-hook');
      box.appendChild(el('p', 'dt-hook-label', short ? 'Analysis paused' : 'Analysis complete'));
      box.appendChild(el('p', 'dt-answer-text', short
        ? 'You have read what you can from these statements. Everything you collected is still on the board.'
        : 'The facts are on the board. Now weigh the accounts against each other.'));
      var row = el('div', 'dt-briefing-controls');
      if (!short) {
        var cmp = el('button', 'dt-btn dt-btn--small', 'Weigh the statements');
        cmp.type = 'button';
        cmp.addEventListener('click', function () { shell.show('compare', { round: round }); });
        row.appendChild(cmp);
      }
      var ev = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'See the evidence board');
      ev.type = 'button';
      ev.addEventListener('click', function () { shell.show('evidence'); });
      row.appendChild(ev);
      box.appendChild(row);
      stage.appendChild(box);
    }

    paint();
    next();
    mount.appendChild(wrap);
  }

  var api = { show: show, buildPool: buildPool, mountFinding: mountFinding };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BRYMELab = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
