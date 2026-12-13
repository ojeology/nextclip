/* Evidence comparison.
 *
 * The player picks statements, says how they relate, and is told whether that
 * reading holds. The classifications are the brief's five:
 *
 *   Consistent · Contradiction · Incomplete · Unverified · Needs more questions
 *
 * TWO THINGS THIS MUST NEVER DO.
 *
 * It never auto-labels anyone guilty. A contradiction is a fact about two
 * accounts, not a verdict about a person - people misremember, round times, and
 * describe the same event from different rooms. The screen says so, in the
 * feedback, every time.
 *
 * It never confirms a contradiction the case data does not support. The rules
 * live in case-001.json under conflictRules; this module reads them and nothing
 * else. Adding a case adds its own rules and this file does not change.
 */
(function (root) {
  'use strict';

  var State = root.BRYMEDetectiveState;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }

  /* Times are stored as "19:15". A player comparing a timeline should read
   * "7:15 PM" - and a RAW 24-hour value was leaking onto these cards. */
  function humanClock(v) {
    var m = /(\d{1,2}):(\d{2})/.exec(String(v || ''));
    if (!m) return String(v || '');
    var h = parseInt(m[1], 10), min = parseInt(m[2], 10);
    if (isNaN(h) || isNaN(min) || h > 23 || min > 59) return String(v);
    var h12 = h % 12; if (h12 === 0) h12 = 12;
    return h12 + ':' + (min < 10 ? '0' + min : min) + ' ' + (h < 12 ? 'AM' : 'PM');
  }

  var CLASSES = [
    { id: 'consistent', label: 'Consistent' },
    { id: 'contradiction', label: 'Contradiction' },
    { id: 'incomplete', label: 'Incomplete' },
    { id: 'unverified', label: 'Unverified' },
    { id: 'more', label: 'Needs more questions' }
  ];

  /* Every statement the player holds, flattened, with the suspect it belongs
   * to. This is the table they choose from. */
  function collectedRows(CASE) {
    var rows = [];
    var byId = {};
    State.allStatements().forEach(function (st) { byId[st.id] = st; });
    (CASE.suspects || []).forEach(function (sus) {
      ["first", "second"].forEach(function (r) {
        ((sus.interviews && sus.interviews[r]) || []).forEach(function (q) {
          var st = byId[q.id];
          if (!st) return;
          var facts = q.facts || [];
          var times = facts.filter(function (f) { return f.kind === 'time'; });
          /* The EARLIEST time a statement fixes is what places it in the evening.
           * A statement can fix several; the first is what a reader would use to
           * put it in order, and ordering by it is the whole difference between a
           * table of seventeen quotations and a timeline of one night. */
          var mins = [];
          times.forEach(function (f) {
            var m = /(\d{1,2}):(\d{2})/.exec(String(f.value));
            if (m) mins.push(parseInt(m[1], 10) * 60 + parseInt(m[2], 10));
          });
          rows.push({
            id: q.id,
            witness: sus.name,
            suspectId: sus.id,
            round: r === 'second' ? 2 : 1,
            question: q.q,
            answer: q.a,
            facts: facts,
            timeMins: mins.length ? Math.min.apply(null, mins) : null,
            timeText: times.length
              ? times.map(function (f) { return humanClock(f.value); }).join(' · ')
              : ''
          });
        });
      });
    });

    /* TIME ORDER. A case about when things happened should not present its
     * evidence alphabetically by whoever was asked first. Statements that fix no
     * time fall to the end, where they belong - they describe rather than place. */
    rows.sort(function (a, b) {
      var at = a.timeMins === null ? Infinity : a.timeMins;
      var bt = b.timeMins === null ? Infinity : b.timeMins;
      if (at !== bt) return at - bt;
      return a.witness.localeCompare(b.witness);
    });
    return rows;
  }

  /* judge(selectedIds, choice, rules)
   *
   * The single place a classification is scored. It is deliberately narrow:
   * a CONTRADICTION is right only if a rule names exactly these statements
   * (or a superset that the player has selected). Being right about a
   * contradiction the case does not contain would teach the wrong lesson. */
  function judge(selectedIds, choice, rules, alreadyFound) {
    var set = {};
    selectedIds.forEach(function (id) { set[id] = 1; });
    var found = alreadyFound || {};

    /* MATCHING, AND WHY "ALREADY FOUND" MATTERS.
     *
     * A rule fires when the player has selected everything it names; extra
     * selections are allowed, because a player who picks the whole board and
     * says "contradiction" has still found the contradiction.
     *
     * That leniency created a bug: once one rule had been found, any LARGER
     * selection still matched it first, so the player could never discover a
     * second contradiction - every attempt was answered with the one they
     * already had. Rules that are already in the notebook are therefore
     * matched only if nothing new can be. */
    var match = null, fallback = null;
    (rules || []).forEach(function (rule) {
      var ids = rule.compare || [];
      if (!ids.length) return;
      if (!ids.every(function (id) { return set[id]; })) return;
      if (found[rule.id]) { if (!fallback) fallback = rule; return; }
      if (!match) match = rule;
    });
    match = match || fallback;

    if (choice === 'contradiction') {
      if (match) {
        return {
          correct: true,
          ruleId: match.id,
          explain: match.explain
        };
      }
      return {
        correct: false,
        explain: 'Those accounts do not conflict in a way the evidence supports. ' +
          'Two people can describe the same evening from different rooms without ' +
          'either of them lying. Look for a time, a number or a place that cannot ' +
          'both be true.'
      };
    }

    if (choice === 'consistent') {
      if (match) {
        return {
          correct: false,
          explain: 'There is something here that cannot both be true: ' + match.prompt +
            ' Look again at the times.'
        };
      }
      return {
        correct: true,
        explain: 'No conflict between these accounts. That is worth knowing - ' +
          'it means neither of them is where the lie lives.'
      };
    }

    /* Incomplete / unverified / needs-more are never WRONG - they are honest
     * readings of a partial board. The feedback says what would settle it. */
    return {
      correct: null,
      explain: choice === 'more'
        ? 'Then go and ask. A second interview is earned, not given.'
        : 'Fair. A statement on its own proves very little. Put it beside another one.'
    };
  }

  function show(opt, shell) {
    opt = opt || {};
    var CASE = shell.caseData();
    var s = State.state();
    var round = opt.round === 2 ? 2 : 1;

    if (!State.canEnter('compare', { round: round })) {
      shell.toast('The laboratory has not finished.');
      shell.show('suspects');
      return;
    }

    var mount = document.getElementById('dt-root');
    clear(mount);

    var wrap = el('div', 'dt-shell');
    var head = el('div', 'dt-screen-head');
    head.appendChild(el('h1', 'dt-screen-title', 'Weigh the statements'));
    head.appendChild(el('p', 'dt-screen-lede',
      'Choose what to compare, then say how they relate. A discrepancy is not proof of a lie.'));
    wrap.appendChild(head);

    var rows = collectedRows(CASE);
    var selected = {};
    var found = {};
    (s.contradictions || []).forEach(function (id) { found[id] = 1; });

    var table = el('div', 'dt-cmp-table');
    wrap.appendChild(table);

    rows.forEach(function (r) {
      var card = el('button', 'dt-cmp-card' + (r.timeMins !== null ? ' has-time' : ''));
      card.type = 'button';
      card.setAttribute('data-stmt', r.id);
      /* THE TIME LEADS. Seventeen quotations in a column is a filing cabinet; the
       * same seventeen stamped with the hour they describe is a night. A player
       * scanning for a clash should be able to see 7:15 and 7:20 next to each
       * other without reading a word. */
      if (r.timeText) {
        var stamp = el('p', 'dt-cmp-stamp');
        stamp.appendChild(el('span', 'dt-cmp-hour', r.timeText));
        card.appendChild(stamp);
      }
      card.appendChild(el('p', 'dt-cmp-who', r.witness + ' · ' +
        (r.round === 2 ? 'second interview' : 'first interview')));
      card.appendChild(el('p', 'dt-cmp-say', '“' + r.answer + '”'));
      if (found[r.id]) card.classList.add('is-used');
      card.addEventListener('click', function () {
        if (selected[r.id]) { delete selected[r.id]; card.classList.remove('is-picked'); }
        else { selected[r.id] = 1; card.classList.add('is-picked'); }
        paintBar();
      });
      table.appendChild(card);
    });

    var bar = el('div', 'dt-cmp-bar');
    var countEl = el('p', 'dt-cmp-count', 'Choose two or more statements.');
    bar.appendChild(countEl);
    var classes = el('div', 'dt-cmp-classes');
    CLASSES.forEach(function (c) {
      var b = el('button', 'dt-chip dt-cmp-class', c.label);
      b.type = 'button';
      b.disabled = true;
      b.setAttribute('data-class', c.id);
      b.addEventListener('click', function () { classify(c.id); });
      classes.appendChild(b);
    });
    bar.appendChild(classes);
    wrap.appendChild(bar);

    var result = el('div', 'dt-cmp-result');
    wrap.appendChild(result);

    /* The shortlist lives here and is never cleared by a verdict. */
    var narrowSlot = el('div', 'dt-cmp-narrow');
    wrap.appendChild(narrowSlot);

    /* THE WAY OUT. There was none: the only button on this screen was "Open the
     * notebook", so a player weighing statements had no route back to the people
     * they might want to question next. Every screen with a decision on it needs
     * a door. */
    var exitRow = el('div', 'dt-cmp-exit');
    var toBoard = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Back to the case');
    toBoard.type = 'button';
    toBoard.addEventListener('click', function () { shell.show('suspects'); });
    exitRow.appendChild(toBoard);
    var toEv = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'The evidence board');
    toEv.type = 'button';
    toEv.addEventListener('click', function () { shell.show('evidence'); });
    exitRow.appendChild(toEv);
    wrap.appendChild(exitRow);

    function paintBar() {
      var n = Object.keys(selected).length;
      countEl.textContent = n === 0 ? 'Choose two or more statements.'
        : n + ' selected.' + (n === 1 ? ' One more.' : '');
      classes.querySelectorAll('button').forEach(function (b) { b.disabled = n < 2; });
    }

    function classify(choice) {
      var ids = Object.keys(selected);
      var verdict = judge(ids, choice, CASE.conflictRules, found);
      clear(result);

      /* THE SOUNDS OF THIS SCREEN.
       *
       * A confirmed contradiction is the win condition of the whole middle of
       * the game and it fired in total silence. A wrong call is soft and falls.
       * The distinction matters: this screen is the one place where being wrong
       * is supposed to sting a little, and where being right should feel like
       * the floor moving. */
      var CS = root.BRYMECaseSound;
      if (CS) {
        if (verdict.correct === true && choice === 'contradiction') CS.contradiction();
        else if (verdict.correct === true) CS.finding();
        else if (verdict.correct === false) CS.miss();
      }

      /* IS THIS A NEW DISCOVERY?
       *
       * Finding a contradiction is the biggest thing that happens in this game,
       * and it used to be reported by the same grey "AGREED" box as confirming
       * that two accounts agree, followed by a footnote saying it had been
       * recorded. A player could not tell the moment of discovery from the
       * paperwork afterwards. The discovery now gets its own shape: the two
       * accounts that cannot both be true, named, side by side, and said out
       * loud.
       *
       * It is computed BEFORE the box is built so the box can be the discovery
       * rather than a receipt for one. */
      var isDiscovery = verdict.correct === true && !!verdict.ruleId && !found[verdict.ruleId];

      var box = el('div', 'dt-hook' + (isDiscovery ? ' is-find'
        : verdict.correct === true ? ' is-good'
        : verdict.correct === false ? ' is-bad' : ''));
      box.appendChild(el('p', 'dt-hook-label',
        isDiscovery ? 'A contradiction'
        : verdict.correct === true ? 'Agreed'
        : verdict.correct === false ? 'Not that' : 'Noted'));

      if (isDiscovery) {
        /* The two accounts, as they were selected, so the player sees exactly
         * what they put together rather than being told they got it right. */
        var rows = collectedRows(CASE).filter(function (r) {
          return ids.indexOf(r.id) !== -1;
        });
        if (rows.length) {
          var pair = el('div', 'dt-find-pair');
          rows.forEach(function (r) {
            var side = el('div', 'dt-find-side');
            if (r.timeText) side.appendChild(el('p', 'dt-find-hour', r.timeText));
            side.appendChild(el('p', 'dt-find-name', r.witness));
            side.appendChild(el('p', 'dt-find-words', '“' + r.answer + '”'));
            pair.appendChild(side);
          });
          box.appendChild(pair);
        }
        box.appendChild(el('p', 'dt-find-verdict', 'These cannot both be true.'));
      }

      box.appendChild(el('p', 'dt-answer-text', verdict.explain));

      if (isDiscovery) {
        found[verdict.ruleId] = 1;
        s.contradictions = Object.keys(found);
        s.comparisons.push({ ruleId: verdict.ruleId, round: round, at: Date.now() });
        s.stage = 'compare';
        State.save();
        box.appendChild(el('p', 'dt-vo-note', 'Saved to the evidence board and the notebook.'));
      }

      result.appendChild(box);
      result.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      maybeNarrow();
    }

    /* Narrowing the field: the brief asks for five suspects to become a
     * shortlist once enough has been found. The threshold is in case data. */
    function maybeNarrow() {
      var needCmp = (CASE.config && CASE.config.comparisonsToNarrow) || 2;
      if ((s.comparisons || []).length < needCmp) return;
      if ((s.shortlist || []).length) return;

      var box = el('div', 'dt-hook');
      box.appendChild(el('p', 'dt-hook-label', 'Narrow the field'));
      box.appendChild(el('p', 'dt-answer-text',
        'You have enough to stop asking everyone everything. Which three still need closer questioning?'));

      var list = el('div', 'dt-cmp-list');
      var picked = {};
      var size = (CASE.config && CASE.config.shortlistSize) || 3;

      (CASE.suspects || []).forEach(function (sus) {
        var b = el('button', 'dt-chip dt-cmp-class', sus.name);
        b.type = 'button';
        b.addEventListener('click', function () {
          if (picked[sus.id]) { delete picked[sus.id]; b.classList.remove('is-picked'); }
          else if (Object.keys(picked).length < size) { picked[sus.id] = 1; b.classList.add('is-picked'); }
          go.disabled = Object.keys(picked).length !== size;
        });
        list.appendChild(b);
      });
      box.appendChild(list);

      var go = el('button', 'dt-btn dt-btn--small', 'These three');
      go.type = 'button';
      go.disabled = true;
      go.addEventListener('click', function () {
        s.shortlist = Object.keys(picked);
        s.stage = 'second';
        State.save();
        shell.show('suspects');
      });
      box.appendChild(go);
      /* INTO ITS OWN SLOT, NOT THE RESULT BOX.
       *
       * This was appended to `result`, which classify() clears at the top of
       * every attempt - so the shortlist appeared for exactly as long as it took
       * the player to try one more comparison, and then vanished mid-decision.
       * A choice the player is part-way through making is not a verdict about the
       * last comparison and must not be cleared like one. */
      narrowSlot.appendChild(box);
    }

    var row = el('div', 'dt-briefing-controls');
    var nb = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Open the notebook');
    nb.type = 'button';
    nb.addEventListener('click', function () { shell.show('notebook'); });
    row.appendChild(nb);
    wrap.appendChild(row);

    paintBar();
    mount.appendChild(wrap);
  }

  var api = { show: show, judge: judge, collectedRows: collectedRows, CLASSES: CLASSES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BRYMECompare = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
