/* The Detective Notebook.
 *
 * READ-ONLY BY DESIGN. Nothing here can change the case: the player can read
 * their statements, the timeline and the contradictions they have confirmed,
 * and can add a private note to a statement which is stored separately from
 * the record itself. That separation is the whole point - a notebook you can
 * edit is a notebook that can be made to agree with a bad theory.
 *
 * The TIMELINE is built from the facts, not written by hand. Every statement
 * carries machine-readable facts; the time facts are collected and sorted. So
 * the timeline cannot drift from the statements - if a statement changes, the
 * timeline follows.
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

  function hhmm(v) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(v || ''));
    if (!m) return null;
    return (parseInt(m[1], 10) * 60) + parseInt(m[2], 10);
  }

  function buildTimeline(CASE) {
    var rows = [];
    var stmts = State.allStatements();
    var byId = {};
    var all = {};
    /* Index every question in the case so a fact can name its source question
     * without the statement having to carry it redundantly. */
    (CASE.suspects || []).forEach(function (sus) {
      ["first", "second"].forEach(function (r) {
        ((sus.interviews && sus.interviews[r]) || []).forEach(function (q) {
          all[q.id] = { sus: sus, q: q, round: r };
        });
      });
    });
    stmts.forEach(function (st) { byId[st.id] = st; });

    for (var id in all) {
      if (!Object.prototype.hasOwnProperty.call(all, id)) continue;
      if (!byId[id]) continue;                    /* not collected yet */
      var entry = all[id];
      (entry.q.facts || []).forEach(function (f) {
        if (f.kind !== 'time') return;
        var mins = hhmm(f.value);
        if (mins === null) return;
        rows.push({
          mins: mins,
          value: f.value,
          event: f.event || '',
          who: entry.sus.name,
          claim: entry.q.a
        });
      });
    }
    rows.sort(function (a, b) { return a.mins - b.mins; });
    return rows;
  }

  function show(opt, shell) {
    var CASE = shell.caseData();
    var s = State.state();
    var mount = document.getElementById('dt-root');

    /* WHERE TO RETURN TO. The notebook is a detour: opening it must not move
     * the player. We remember the stage they came from and send them back. */
    /* Remember WHERE they were, including which suspect they were talking to -
     * returning from the notebook to the suspect LIST would throw away the
     * interview they were in the middle of. */
    var cameFrom = opt.from || s.stage || 'suspects';
    if (cameFrom === 'complete') cameFrom = 'ending';
    var fromOpts = opt.fromOpts || null;

    clear(mount);
    var wrap = el('div', 'dt-shell');

    var head = el('div', 'dt-screen-head');
    head.appendChild(el('h1', 'dt-screen-title', 'Detective notebook'));
    var count = State.allStatements().length;
    head.appendChild(el('p', 'dt-screen-lede',
      count === 0 ? 'Nothing on record yet.'
                  : count + ' statement' + (count === 1 ? '' : 's') + ' on record.'));
    wrap.appendChild(head);

    var nb = el('div', 'dt-notebook dt-field-notebook');
    var cover = el('div', 'dt-nb-cover');
    cover.appendChild(el('p', 'dt-nb-cover-kicker', 'BRYME DETECTIVE AGENCY'));
    cover.appendChild(el('h2', 'dt-nb-cover-title', 'BLACKWOOD / CASE 01'));
    cover.appendChild(el('p', 'dt-nb-cover-meta', 'Field notes · private to this browser'));
    nb.appendChild(cover);
    var tabs = el('nav', 'dt-nb-tabs');
    tabs.setAttribute('aria-label', 'Notebook sections');
    [['Claim','claim'], ['Statements','statements'], ['Timeline','timeline'], ['Findings','findings']].forEach(function (pair) {
      var tab = el('button', 'dt-nb-tab', pair[0]); tab.type = 'button';
      tab.addEventListener('click', function () {
        var target = nb.querySelector('[data-nb-section="' + pair[1] + '"]');
        if (target) target.scrollIntoView({behavior:'smooth', block:'start'});
      }); tabs.appendChild(tab);
    });
    nb.appendChild(tabs);

    /* ---- Otto's claim --------------------------------------------------- */
    var sec = el('section', 'dt-nb-section');
    sec.setAttribute('data-nb-section', 'claim');
    sec.appendChild(el('h2', 'dt-nb-h', 'The claim'));
    var c = CASE.claim || {};
    var st = el('div', 'dt-stmt');
    st.appendChild(el('p', 'dt-stmt-q', (c.who || '') + ', ' + (c.date || '')));
    st.appendChild(el('p', 'dt-stmt-a', '“' + (c.text || '') + '”'));
    st.appendChild(el('p', 'dt-stmt-meta',
      (c.from || '') + '–' + (c.to || '') + ' · the hour in question'));
    sec.appendChild(st);
    nb.appendChild(sec);

    /* ---- Statements ------------------------------------------------------ */
    var ssec = el('section', 'dt-nb-section');
    ssec.setAttribute('data-nb-section', 'statements');
    ssec.appendChild(el('h2', 'dt-nb-h', 'Statements'));
    var any = false;
    (CASE.suspects || []).forEach(function (sus) {
      var mine = State.statementsFor(sus.id);
      if (!mine.length) return;
      any = true;
      ssec.appendChild(el('h3', 'dt-nb-h', sus.name + ' · ' + sus.role));
      mine.sort(function (a, b) { return a.round - b.round; }).forEach(function (rec) {
        var blk = el('div', 'dt-stmt');
        blk.appendChild(el('p', 'dt-stmt-q', '“' + rec.question + '”'));
        blk.appendChild(el('p', 'dt-stmt-a', '“' + rec.answer + '”'));
        blk.appendChild(el('p', 'dt-stmt-meta',
          (rec.source === 'second' ? 'Second interview' : 'First interview') +
          (rec.time ? ' · ' + rec.time : '') + ' · ' + sus.name));
        blk.setAttribute('data-stmt', rec.id);
        var label = el('label', 'dt-nb-note-label', 'Your note');
        var note = el('textarea', 'dt-nb-note');
        note.rows = 2; note.maxLength = 2000;
        note.setAttribute('aria-label', 'Your note on ' + sus.name + ' statement ' + rec.id);
        note.placeholder = 'Write a thought or question…';
        note.value = (s.notes && s.notes[rec.id]) || '';
        note.addEventListener('input', function () {
          if (!s.notes || typeof s.notes !== 'object') s.notes = {};
          s.notes[rec.id] = note.value; State.save();
        });
        label.appendChild(note); blk.appendChild(label);
        ssec.appendChild(blk);
      });
    });
    if (!any) ssec.appendChild(el('p', 'dt-empty', 'No statements yet. Question someone.'));
    nb.appendChild(ssec);

    /* ---- Timeline -------------------------------------------------------- */
    var tsec = el('section', 'dt-nb-section');
    tsec.setAttribute('data-nb-section', 'timeline');
    tsec.appendChild(el('h2', 'dt-nb-h', 'Timeline'));
    var rows = buildTimeline(CASE);
    if (!rows.length) {
      tsec.appendChild(el('p', 'dt-empty', 'The timeline builds itself as you collect statements.'));
    } else {
      rows.forEach(function (r) {
        var row = el('div', 'dt-tl-row');
        row.appendChild(el('span', 'dt-tl-time', r.value));
        var body = el('span');
        body.appendChild(el('span', 'dt-tl-event', r.claim));
        body.appendChild(el('span', 'dt-tl-who', ' — ' + r.who));
        row.appendChild(body);
        tsec.appendChild(row);
      });
    }
    nb.appendChild(tsec);

    /* ---- Contradictions -------------------------------------------------- */
    var csec = el('section', 'dt-nb-section');
    csec.setAttribute('data-nb-section', 'findings');
    csec.appendChild(el('h2', 'dt-nb-h', 'Findings'));
    var found = s.contradictions || [];
    if (!found.length) {
      csec.appendChild(el('p', 'dt-empty', 'None confirmed yet.'));
    } else {
      found.forEach(function (rid) {
        var rule = (CASE.conflictRules || []).filter(function (x) { return x.id === rid; })[0];
        if (!rule) return;
        var blk = el('div', 'dt-stmt');
        blk.appendChild(el('p', 'dt-stmt-q', rule.label));
        blk.appendChild(el('p', 'dt-stmt-a', rule.explain));
        csec.appendChild(blk);
      });
    }
    nb.appendChild(csec);

    wrap.appendChild(nb);

    var row = el('div', 'dt-briefing-controls');
    var back = el('button', 'dt-btn dt-btn--small', 'Back');
    back.type = 'button';
    back.addEventListener('click', function () {
      /* Return to exactly where they were. The guard on the way in still
       * applies, so this cannot be used to skip a stage. */
      if (cameFrom === 'interview' && fromOpts) shell.show('interview', fromOpts);
      else shell.show(cameFrom === 'notebook' ? 'suspects' : cameFrom);
    });
    row.appendChild(back);

    if (s.introSeen) {
      var evb = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'The evidence board');
      evb.type = 'button';
      evb.addEventListener('click', function () { shell.show('evidence'); });
      row.appendChild(evb);
      var lab = el('button', 'dt-btn dt-btn--ghost dt-btn--small', 'Go to the laboratory');
      lab.type = 'button';
      lab.addEventListener('click', function () { shell.show('trial'); });
      if (!s.trial || !s.trial.passed) row.appendChild(lab);
    }
    wrap.appendChild(row);

    mount.appendChild(wrap);
  }

  var api = { show: show, buildTimeline: buildTimeline };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BRYMENotebook = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
