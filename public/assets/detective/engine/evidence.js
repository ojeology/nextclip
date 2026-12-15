/* The evidence board.
 *
 * WHY THIS EXISTS
 *
 * Every statement in the case carries `facts`: a time, a place, an object, a
 * person. Thirty-seven of them in episode one. Until now NOTHING in the game
 * ever displayed them. A player read "about 7:15 PM" in one room and "at
 * approximately 7:20 PM" in another, twenty minutes of play apart, and had to
 * hold both numbers in their head to notice they disagreed - which is exactly
 * the thing the case is about.
 *
 * That is not deduction. That is memory. The game was asking the player to be a
 * witness to its own screenplay rather than a detective reading a board.
 *
 * This module takes the statements the player has actually collected, pulls the
 * facts out of them, and groups the facts BY EVENT - so every account of "when
 * Otto left" lands in one place, from every witness, at once. Where the accounts
 * disagree the group says so and says by how much. Where they agree it says
 * that too, because "these three agree" is information: it rules a thread out.
 *
 * THE RULE THIS MUST NEVER BREAK
 *
 * Only collected statements. buildEvidence() reads State.statementsFor() and
 * nothing else - same contract as the laboratory's buildPool(). A player who has
 * spoken to nobody has an empty board.
 *
 * AND IT DOES NOT SOLVE THE CASE FOR YOU
 *
 * Showing that two people disagree about a time is not the same as calling
 * either of them a liar. A five-minute gap can be an estimate, a clock, or a
 * lie, and the board is careful to say so - the wording of a conflict group is
 * "accounts differ", never "one of these is false". The actual contradiction
 * rules in the case data remain the only thing that confirms a lie, and
 * compare.js remains the only place they fire.
 */
(function (root) {
  'use strict';

  var State = root.BRYMEDetectiveState;

  /* Human labels for the event keys used in the case data. An unknown key is
   * not an error - it is title-cased and shown anyway, so a case written later
   * still works without touching this file. */
  var EVENT_LABELS = {
    otto_left: 'When Otto Blackwood left the house',
    otto_home: 'When Otto Blackwood was at home',
    otto_wore: 'What Otto Blackwood was wearing',
    otto_at: 'Where Otto Blackwood was',
    dinner_served: 'When dinner was served',
    dispute_dinner: 'What happened at dinner',
    tray_up: 'When the tray went up to the study',
    glasses_up: 'How many glasses went up',
    glasses_down: 'How many glasses came down',
    glasses_set: 'How many places were set',
    second_glass: 'The second glass',
    two_glasses_ordered: 'Who ordered the second place set',
    butler_at: 'Where Mr. Adeyemi was',
    butler_alone: 'Whether Mr. Adeyemi was alone',
    butler_corridor: 'When the butler was seen in the corridor',
    sink_state: 'The state of the butler\'s sink',
    car_engine: 'The car outside',
    car_started: 'When the car started',
    visitors: 'Whether there were visitors',
    study_access: 'Who could enter the study',
    study_light: 'The light in the study',
    wife_at: 'Where Mrs. Blackwood was',
    sarah_at: 'Where Sarah was',
    daughter_at: 'Where his daughter was',
    face_seen: 'Whether Sarah saw the face',
    told_to_set_two: 'Who told Sarah to set two places',
    voices_in_study: 'How many voices were in the study',
    voices_heard: 'When the voices were heard',
    second_voice: 'Who the second voice was'
  };

  function labelFor(event) {
    if (EVENT_LABELS[event]) return EVENT_LABELS[event];
    var s = String(event || '').replace(/[_-]+/g, ' ').trim();
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Something unrecorded';
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }

  /* ---------------------------------------------------------------- times -- */

  /* Facts store times as "19:15". That is a database value, not English, and it
   * should never be shown to a player raw. This turns it back into something a
   * person would say - but keeps 24-hour alongside, because the ambiguity of
   * "at about seven" is the whole point of the puzzle and a reader comparing
   * 7:15 with 7:20 wants to be certain about the order. */
  function clockText(v) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(v || '').trim());
    if (!m) return String(v || '');
    var h = parseInt(m[1], 10), min = parseInt(m[2], 10);
    if (isNaN(h) || isNaN(min) || h > 23 || min > 59) return String(v);
    var ampm = h < 12 ? 'AM' : 'PM';
    var h12 = h % 12; if (h12 === 0) h12 = 12;
    return h12 + ':' + (min < 10 ? '0' + min : min) + ' ' + ampm;
  }

  /* Minutes since midnight, or null. Used to measure how far apart two times
   * are - "five minutes apart" is a far more damning sentence than two clock
   * readings sitting in separate columns. */
  function minutesOf(v) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(v || '').trim());
    if (!m) return null;
    var h = parseInt(m[1], 10), min = parseInt(m[2], 10);
    if (isNaN(h) || isNaN(min) || h > 23 || min > 59) return null;
    return h * 60 + min;
  }

  function spanText(a, b) {
    var gap = Math.abs(a - b);
    if (!gap) return 'no gap at all';
    if (gap < 60) return gap + (gap === 1 ? ' minute' : ' minutes') + ' apart';
    var h = Math.floor(gap / 60), m = gap % 60;
    var out = h + (h === 1 ? ' hour' : ' hours');
    if (m) out += ' ' + m + (m === 1 ? ' minute' : ' minutes');
    return out + ' apart';
  }

  /* A value, said in English. Times get the clock treatment; everything else is
   * shown as written, because "pantry 20:00-21:00" and "dark coat" are already
   * the way a witness would say them. */
  /* CASE DATA STORES PEOPLE AS IDS JOINED WITH COMMAS - "butler,wife,marcus".
   * That is a database value, and it was reaching the board as an answer. A
   * person is "the butler", "his wife" and "Mr. Marcus" in English. */
  var NAMES = {
    butler: 'the butler',
    wife: 'his wife',
    marcus: 'Mr. Marcus',
    sarah: 'Sarah',
    son: 'his son',
    daughter: 'his daughter',
    otto: 'Otto Blackwood',
    nobody: 'nobody',
    none: 'nobody'
  };

  function peopleText(v) {
    var parts = String(v).split(/\s*,\s*/).filter(Boolean);
    var named = parts.map(function (p) {
      var k = p.toLowerCase().trim();
      return NAMES[k] || p;
    });
    if (named.length === 1) return named[0];
    if (named.length === 2) return named[0] + ' and ' + named[1];
    return named.slice(0, -1).join(', ') + ' and ' + named[named.length - 1];
  }

  function valueText(kind, value) {
    var v = String(value);
    if (kind === 'person' && /,/.test(v)) return peopleText(v);
    /* A time fact is USUALLY a bare "19:50", but the case data also writes
     * "absent at 19:50" - a clock with a sentence around it. Cleaning only bare
     * values left the raw 24-hour string visible on the board, which is exactly
     * the kind of thing a player reads as a machine leaking through. */
    if (kind === 'time') {
      return v.replace(/\b(\d{1,2}):(\d{2})\b/g, function (m) { return clockText(m); });
    }
    /* Some place values carry a time inside them - "pantry 20:00-21:00". A raw
     * database clock has no business on a board a person reads, so every clock
     * pattern is rewritten in place, ranges included. */
    /* A RANGE IS ONE READING, NOT TWO. Mapping each clock through clockText
     * gave "8:00 PM-9:00 PM", which is not how anyone writes a range. If both
     * ends share a meridiem, it belongs once, at the end. */
    var range = /^(.*?)\b(\d{1,2}):?(\d{2})?\s*[-–—]\s*(\d{1,2}):(\d{2})\b(.*)$/.exec(v);
    if (kind === 'place' && range) {
      var a = clockText(range[2] + ':' + range[3]);
      var bEnd = clockText(range[4] + ':' + range[5]);
      var tailA = (a.match(/\s(AM|PM)$/i) || [])[1];
      var tailB = (bEnd.match(/\s(AM|PM)$/i) || [])[1];
      if (tailA && tailA === tailB) {
        var joined = a.replace(/\s(AM|PM)$/i, '') + '–' + bEnd;
        return (range[1] + joined + range[6]).trim();
      }
    }
    return v.replace(/\b(\d{1,2}):(\d{2})\b/g, function (m) { return clockText(m); });
  }

  /* -------------------------------------------------------------- collect -- */

  /* buildEvidence(CASE)
   *
   * Returns groups, one per event, each holding every account of that event
   * from a statement the player holds. Sorted so that the groups where accounts
   * DISAGREE come first - the board leads with what is wrong, because that is
   * what a detective is looking for. */
  function buildEvidence(CASE, stateOverride) {
    var State = stateOverride || root.BRYMEDetectiveState;
    var held = {};
    State.allStatements().forEach(function (st) { held[st.id] = st; });

    var byEvent = {};
    (CASE.suspects || []).forEach(function (sus) {
      ['first', 'second'].forEach(function (roundKey) {
        ((sus.interviews && sus.interviews[roundKey]) || []).forEach(function (q) {
          var st = held[q.id];
          if (!st) return;                      /* not collected -> not on the board */
          (q.facts || []).forEach(function (f) {
            var key = f.event || (f.kind + ':' + f.value);
            if (!byEvent[key]) byEvent[key] = { event: key, kind: f.kind, rows: [] };
            byEvent[key].rows.push({
              witness: sus.name,
              suspectId: sus.id,
              statementId: q.id,
              round: roundKey === 'second' ? 2 : 1,
              kind: f.kind,
              value: String(f.value),
              display: valueText(f.kind, f.value),
              minutes: f.kind === 'time' ? minutesOf(f.value) : null,
              said: q.a
            });
          });
        });
      });
    });

    var groups = Object.keys(byEvent).map(function (k) { return byEvent[k]; });

    groups.forEach(function (g) {
      /* The distinct values, in the order they were first heard. Deduplicating
       * matters: three people agreeing is one finding, not three. */
      var seen = {}, distinct = [];
      g.rows.forEach(function (r) {
        var dk = String(r.value).toLowerCase();
        if (seen[dk]) { seen[dk].count += 1; seen[dk].rows.push(r); return; }
        var entry = { value: r.value, display: r.display, minutes: r.minutes, count: 1, rows: [r] };
        seen[dk] = entry; distinct.push(entry);
      });
      g.distinct = distinct;
      g.witnesses = g.rows.reduce(function (acc, r) {
        if (acc.indexOf(r.witness) === -1) acc.push(r.witness);
        return acc;
      }, []);
      /* A DISAGREEMENT NEEDS TWO PEOPLE.
       *
       * The first version called any group with two values a conflict, which
       * flagged "Where Mr. Adeyemi was" - the main gate at 7:20 and the pantry
       * from eight to nine. That is one man at two places at two different
       * times: a timeline, not a contradiction. Telling a player they had found
       * a conflict there would teach them to distrust the board.
       *
       * A group only differs if two ACCOUNTS from TWO DIFFERENT WITNESSES
       * disagree about the same thing. If every differing value comes from the
       * same person, it is a sequence and the board says nothing about it. */
      var byWitness = {};
      distinct.forEach(function (d) {
        d.rows.forEach(function (r) { byWitness[r.witness] = 1; });
      });
      g.giverCount = Object.keys(byWitness).length;
      g.conflict = distinct.length > 1 && g.giverCount > 1;

      /* Time groups get a measured gap between the earliest and latest reading.
       * This is the sentence the whole board is built to be able to say. */
      if (g.conflict && g.kind === 'time') {
        var mins = g.rows.map(function (r) { return r.minutes; })
          .filter(function (m) { return m !== null; });
        if (mins.length > 1) {
          g.gap = Math.max.apply(null, mins) - Math.min.apply(null, mins);
          g.gapText = spanText(Math.min.apply(null, mins), Math.max.apply(null, mins));
        }
      }
    });

    /* Conflicts first, then time-based groups, then the rest by label. A player
     * opening the board should meet the problem before the paperwork. */
    groups.sort(function (a, b) {
      if (a.conflict !== b.conflict) return a.conflict ? -1 : 1;
      var at = a.kind === 'time' ? 0 : 1, bt = b.kind === 'time' ? 0 : 1;
      if (at !== bt) return at - bt;
      return labelFor(a.event).localeCompare(labelFor(b.event));
    });

    return {
      groups: groups,
      conflicts: groups.filter(function (g) { return g.conflict; }),
      totalFacts: groups.reduce(function (n, g) { return n + g.rows.length; }, 0),
      witnesses: groups.reduce(function (acc, g) {
        g.witnesses.forEach(function (w) { if (acc.indexOf(w) === -1) acc.push(w); });
        return acc;
      }, []).length
    };
  }

  /* ---------------------------------------------------------------- render -- */

  /* A single group, as it appears on the board. */
  function groupEl(g, opt) {
    opt = opt || {};
    var card = el('article', 'dt-ev' + (g.conflict ? ' is-conflict' : ''));

    var head = el('div', 'dt-ev-head');
    head.appendChild(el('h3', 'dt-ev-title', labelFor(g.event)));
    if (g.conflict) head.appendChild(el('span', 'dt-ev-flag', 'accounts differ'));
    card.appendChild(head);

    /* THE SENTENCE THIS SCREEN EXISTS FOR. When two times are given and they are
     * not the same time, say the number of minutes out loud. */
    if (g.conflict && g.gapText) {
      card.appendChild(el('p', 'dt-ev-gap', g.gapText));
    }

    var list = el('ul', 'dt-ev-list');
    g.distinct.forEach(function (d) {
      var li = el('li', 'dt-ev-claim' + (g.conflict ? ' is-var' : ''));
      var top = el('div', 'dt-ev-claim-top');
      top.appendChild(el('span', 'dt-ev-value', d.display));
      top.appendChild(el('span', 'dt-ev-count',
        d.count > 1 ? d.count + ' accounts' : '1 account'));
      li.appendChild(top);

      /* ONE NAME PER PERSON. The same witness can give the same fact in two
       * separate statements, and listing them twice reads as two corroborating
       * voices - which is the opposite of what the board is for. */
      var who = el('p', 'dt-ev-who');
      var printed = {};
      d.rows.forEach(function (r) {
        if (printed[r.witness]) {                 /* add the round marker instead */
          var existing = who.querySelector('[data-w="' + r.witness + '"]');
          if (r.round === 2 && existing && !existing.querySelector('.dt-ev-r2')) {
            existing.appendChild(el('span', 'dt-ev-r2', '2nd'));
          }
          return;
        }
        printed[r.witness] = 1;
        if (who.childNodes.length) who.appendChild(document.createTextNode(' · '));
        var w = el('span', 'dt-ev-witness', r.witness);
        w.setAttribute('data-w', r.witness);
        if (r.round === 2) w.appendChild(el('span', 'dt-ev-r2', '2nd'));
        who.appendChild(w);
      });
      li.appendChild(who);

      /* The words the fact came out of. A number on a board with no sentence
       * behind it is a spreadsheet; the quote is what makes it testimony. */
      if (opt.quotes !== false) {
        var q = d.rows[0];
        li.appendChild(el('blockquote', 'dt-ev-said', '“' + q.said + '”'));
      }
      list.appendChild(li);
    });
    card.appendChild(list);

    if (g.conflict && opt.note !== false) {
      card.appendChild(el('p', 'dt-ev-note',
        'Two accounts of one event. That is not proof either of them is lying - ' +
        'people estimate, and clocks disagree. It is a place to press.'));
    }

    return card;
  }

  /* A second finding read out of a statement that is already on the board. It is
   * appended under that statement's quotation as one more line, without repeating
   * the words. */
  function appendFinding(card, g) {
    var list = card.querySelector('.dt-ev-extra');
    if (!list) {
      list = el('ul', 'dt-ev-list dt-ev-extra');
      card.appendChild(list);
    }
    g.distinct.forEach(function (d) {
      var li = el('li', 'dt-ev-claim is-var');
      var top = el('div', 'dt-ev-claim-top');
      top.appendChild(el('span', 'dt-ev-value', d.display));
      top.appendChild(el('span', 'dt-ev-count', labelFor(g.event)));
      li.appendChild(top);
      list.appendChild(li);
    });
    if (g.conflict && !card.classList.contains('is-conflict')) {
      card.classList.add('is-conflict');
      var head = card.querySelector('.dt-ev-head');
      if (head && !head.querySelector('.dt-ev-flag')) {
        head.appendChild(el('span', 'dt-ev-flag', 'accounts differ'));
      }
    }
  }

  /* mount(container, CASE, opt) - renders the whole board into a node. */
  function mount(container, CASE, opt) {
    opt = opt || {};
    clear(container);
    var ev = buildEvidence(CASE);

    if (!ev.groups.length) {
      container.appendChild(el('p', 'dt-empty',
        'No evidence on the board yet. Statements carry the times, places and ' +
        'objects - interview someone and their account will appear here.'));
      return ev;
    }

    var sum = el('p', 'dt-ev-sum');
    sum.appendChild(el('strong', 'dt-ev-sum-n', String(ev.totalFacts)));
    sum.appendChild(document.createTextNode(
      ' findings from ' + ev.witnesses +
      (ev.witnesses === 1 ? ' witness' : ' witnesses') +
      (ev.conflicts.length
        ? ' · ' + ev.conflicts.length + ' where accounts differ'
        : ' · nothing contradicts yet')));
    container.appendChild(sum);

    /* ONE QUOTATION, ONE PLACE ON THE BOARD.
     *
     * A single answer can establish several things: "Two glasses went up to the
     * study at a quarter to nine, and I heard one come down" fixes a time AND
     * two separate counts. Shown per-finding, that sentence appeared three times
     * in a row with a different number above it - which reads as the board
     * repeating itself rather than as three things learnt from one sentence.
     *
     * Consecutive groups quoting the same statement are drawn as one card with
     * its findings listed under a single quotation: the sentence is the evidence,
     * and everything read out of it belongs to it. */
    var shown = {};
    ev.groups.forEach(function (g) {
      if (opt.limit && container.querySelectorAll('.dt-ev').length >= opt.limit) return;
      var key = (g.rows[0] && g.rows[0].statementId) || g.event;
      if (shown[key]) { appendFinding(shown[key], g); return; }
      var card = groupEl(g, opt);
      shown[key] = card;
      container.appendChild(card);
    });
    return ev;
  }

  var api = {
    buildEvidence: buildEvidence,
    mount: mount,
    groupEl: groupEl,
    labelFor: labelFor,
    clockText: clockText,
    minutesOf: minutesOf,
    spanText: spanText
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BRYMEEvidence = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
