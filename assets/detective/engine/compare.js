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

    /* ============================ WHO THE CONTRADICTIONS ARE ABOUT
     *
     * WHAT WAS HERE: a free-choice shortlist. Once the player had confirmed two
     * comparisons the screen offered all five people and asked them to pick
     * three, which was a coin toss dressed as deduction - nothing about the
     * evidence decided it, and a player could shortlist the two people whose
     * accounts agreed with each other while leaving the liar at home.
     *
     * WHAT THE PLAYER ASKED FOR: "you are shown people which statements
     * contradicting so the remaining people you investigate them again till it
     * remains two people". So the contradictions DO the choosing. Every rule the
     * player has confirmed names the statements it compares; the statements name
     * the people who said them. Those people have contradicted themselves or each
     * other, and they are the ones who get questioned again.
     *
     * The screen shows the accusation each contradiction makes, in the words of
     * the two accounts, and then names the people it implicates. Nobody is
     * labelled guilty - a contradiction is still a fact about two accounts, not a
     * verdict about a person - but it is now the evidence, not the player's
     * hunch, that decides who comes back.
     */
    function contradictionWitnesses() {
      var byId = {};
      collectedRows(CASE).forEach(function (r) { byId[r.id] = r; });
      var people = [];
      var seen = {};
      var entries = [];

      (CASE.conflictRules || []).forEach(function (rule) {
        if (!found[rule.id]) return;
        var rows = (rule.compare || []).map(function (id) { return byId[id]; })
          .filter(Boolean);
        if (!rows.length) return;
        /* The LEFT and RIGHT of the contradiction, as they will be drawn. */
        entries.push({ rule: rule, rows: rows });
        rows.forEach(function (r) {
          if (seen[r.suspectId]) return;
          seen[r.suspectId] = 1;
          people.push(r.suspectId);
        });
      });
      return { entries: entries, people: people };
    }

    function paintContradictions() {
      clear(narrowSlot);
      var found_ = contradictionWitnesses();
      if (!found_.entries.length) return;

      var box = el('div', 'dt-hook is-find');
      box.appendChild(el('p', 'dt-hook-label', 'What the statements prove'));

      var wrap2 = el('div', 'dt-reveal');
      found_.entries.forEach(function (e) {
        var row = el('div', 'dt-reveal-row');
        var head = el('p', 'dt-reveal-head');
        head.appendChild(el('span', 'dt-reveal-name', e.rule.label || 'A contradiction'));
        row.appendChild(head);

        var pair = el('div', 'dt-reveal-pair');
        e.rows.forEach(function (r) {
          var side = el('div', 'dt-reveal-side');
          if (r.timeText) side.appendChild(el('p', 'dt-find-hour', r.timeText));
          side.appendChild(el('p', 'dt-find-name', r.witness));
          side.appendChild(el('p', 'dt-find-words', '\u201c' + r.answer + '\u201d'));
          pair.appendChild(side);
        });
        row.appendChild(pair);
        row.appendChild(el('p', 'dt-reveal-explain', e.rule.explain || ''));
        wrap2.appendChild(row);
      });
      box.appendChild(wrap2);

      /* THE PEOPLE. Faces, not a checklist - the same portraits as the board and
       * the accusation, because these are the people the player is about to sit
       * down with again. */
      var whoBox = el('div', 'dt-reveal-who');
      whoBox.appendChild(el('p', 'dt-hook-label', 'Question these again'));
      var faces = el('div', 'dt-reveal-faces');
      found_.people.forEach(function (id) {
        var sus = shell.suspectById(id);
        if (!sus) return;
        var face = el('div', 'dt-reveal-face');
        if (sus.portrait) {
          var im = el('img');
          im.src = sus.portrait;
          im.alt = sus.name;
          face.appendChild(im);
        }
        face.appendChild(el('span', 'dt-reveal-face-name', sus.name));
        faces.appendChild(face);
      });
      whoBox.appendChild(faces);
      box.appendChild(whoBox);

      /* TWO LEFT, AND YOU CHOOSE.
       *
       * The brief is explicit: keep reinvestigating the contradicted people
       * until two remain, then name one and live with it. If the contradictions
       * implicate more than two, the field is still too wide and the game says
       * so. If they implicate one, that is a case that has already collapsed in
       * on itself and there is nothing left to weigh. */
      if (found_.people.length > 2) {
        box.appendChild(el('p', 'dt-answer-text',
          found_.people.length + ' accounts still clash. Find the contradictions ' +
          'that survive the second interviews before you narrow this.'));
      } else if (found_.people.length === 2) {
        box.appendChild(el('p', 'dt-answer-text',
          'Two of them cannot both be telling the truth. Question them again, ' +
          'then take what you have to the accusation and name one.'));

        /* Round 2 for the two who contradicted themselves, and only them. Every
         * person implicated by a confirmed contradiction is activated for a
         * second interview; the rest of the household is not. */
        var already = (s.suspectsActive || []).slice();
        found_.people.forEach(function (id) {
          if (already.indexOf(id) === -1) already.push(id);
        });

        var size = 2;
        var picked = {};
        var list = el('div', 'dt-cmp-list');
        found_.people.forEach(function (id) {
          var sus = shell.suspectById(id);
          if (!sus) return;
          var b = el('button', 'dt-chip dt-cmp-class', sus.name);
          b.type = 'button';
          b.setAttribute('data-narrow', id);
          b.addEventListener('click', function () {
            if (picked[id]) { delete picked[id]; b.classList.remove('is-picked'); }
            else if (Object.keys(picked).length < size) { picked[id] = 1; b.classList.add('is-picked'); }
            go.disabled = Object.keys(picked).length !== size;
          });
          list.appendChild(b);
        });
        box.appendChild(list);

        var go = el('button', 'dt-btn dt-btn--small', 'These two, again');
        go.type = 'button';
        go.setAttribute('data-narrow-go', '1');
        go.disabled = true;
        go.addEventListener('click', function () {
          s.shortlist = Object.keys(picked);
          s.suspectsActive = already;
          s.stage = 'second';
          State.save();
          shell.show('suspects');
        });
        box.appendChild(go);
      } else {
        box.appendChild(el('p', 'dt-answer-text',
          'Only one account can still be wrong. Question them again.'));
      }

      /* THE DOOR TO THE ACCUSATION.
       *
       * The board has an "accuse" step, but a player who has just narrowed the
       * field here should not have to go back to the board to find the ending.
       * Once two people are left, this screen offers the last step directly -
       * and it says who those two are, because that is the whole point of the
       * narrowing.
       *
       * It is drawn here rather than inside the else-branches so it appears in
       * exactly one place, gated on the same condition the board uses. */
      var canAccuse = (s.labPassed && s.labPassed.r2) &&
                      (s.shortlist || []).length === 2;
      if (canAccuse) {
        var door = el('div', 'dt-reveal-door');
        var names = (s.shortlist || []).map(function (id) {
          var sus = shell.suspectById(id);
          return sus ? sus.name : id;
        }).join(' or ');
        door.appendChild(el('p', 'dt-answer-text',
          'Two names are left: ' + names + '. One of them is lying about where he was.'));
        var toAcc = el('button', 'dt-btn dt-btn--small', 'Name the person responsible');
        toAcc.type = 'button';
        toAcc.setAttribute('data-to-accuse', '1');
        toAcc.addEventListener('click', function () { shell.show('accuse'); });
        door.appendChild(toAcc);
        box.appendChild(door);
      }

      narrowSlot.appendChild(box);
    }

    /* Called after every verdict, and on mount if contradictions already exist,
     * so a player returning to this screen sees what they have proved rather
     * than an empty page. */
    function maybeNarrow() {
      paintContradictions();
    }

    maybeNarrow();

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
