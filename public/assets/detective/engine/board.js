/* The investigation board - the room the laboratory has been standing in all
 * along.
 *
 * WHAT WAS HERE
 *
 * The laboratory was a stack of four-choice questions. Asking a player to read
 * an account correctly is good; presenting that as "the laboratory" is a lie
 * about what a laboratory looks like. A detective's room is not a quiz. It is a
 * wall: photographs of the people, photographs of the things, the same three or
 * four facts written up in grease pencil, and string.
 *
 * WHAT THIS IS
 *
 * A cork board. Every suspect is pinned on it, from the moment the case opens -
 * look at the wrong person and you learn nothing, but you are allowed to look.
 * As the case progresses, evidence cards appear: a statement's finding, written
 * up as a card, connected by string to the person who said it and to whatever it
 * speaks to. Findings that two people disagree about are joined by a red thread
 * and the disagreement is written on it in the middle.
 *
 * AND THE MAN ALREADY CONVICTED
 *
 * Otto Blackwood is on the board with a heavy red cross through his portrait.
 * He was convicted. The case says so. The whole game is about the fact that he
 * might not have been there when it happened, and the board should never let you
 * forget that the law has already made up its mind.
 *
 * THE RULE, STATED ONCE
 *
 * The board shows only what the player has. It is built from State - the same
 * contract as the laboratory and the evidence screen - and cannot leak a card
 * the player has not earned. What it adds is not information, it is SHAPE: it
 * puts the sentence that gave up the fact next to the face that said it, which
 * is how a detective thinks and how a list cannot.
 */
(function (root) {
  'use strict';

  /* GLOBALS ARE LOOKED UP AT CALL TIME, NOT AT LOAD TIME.
   *
   * The first version captured `root.BRYMEEvidence` when this file executed.
   * board.js is listed BEFORE evidence.js in the build, so that capture was
   * `undefined` on every page load and the board quietly rendered an empty wall
   * with no error at all - the worst kind of bug, because it looks like "the
   * player hasn't found anything yet". Functions here ask the root every time. */
  function stateApi() { return root.BRYMEDetectiveState; }
  function evidenceApi() { return root.BRYMEEvidence; }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function svgEl(tag, attrs) {
    var n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    return n;
  }

  /* ------------------------------------------------------------ the positions --
   *
   * THE BOARD IS A FIXED STAGE, NOT A FLOWING LAYOUT.
   *
   * String between elements only means anything if the elements are at known
   * coordinates, so the board is laid out on a percentage grid inside a fixed
   * aspect box: the five suspects around the edge, the evidence cards down the
   * middle. Everything else is drawn in a viewBox="0 0 100 100" SVG stretched
   * over the top, which is why the threads meet the pins at every screen size
   * without a single pixel measurement in JavaScript.
   *
   * The arrangement is deliberately not a circle. A circle is a diagram; a real
   * board is people around the edges and the work in the middle. */
  var SUSPECT_SEATS = [
    { x: 9,  y: 15 },     /* wife - left of the lamp */
    { x: 91, y: 15 },     /* butler - right of the lamp */
    { x: 9,  y: 56 },     /* sarah */
    { x: 91, y: 56 },     /* son */
    { x: 50, y: 89 }      /* daughter, under the work */
  ];

  /* THE PHONE WALL IS A DIFFERENT ARRANGEMENT, NOT A SQUEEZE.
   *
   * Shrinking the desktop positions produced a board where the finding cards
   * sat on top of three faces and the pin badges fell off the right edge. At
   * 390px there is simply not enough cork to ring the work, so the people move
   * to a tight column down each side and the cards take the bottom third,
   * below every face. `y` values are tuned to the 3:4 phone board. */
  var SUSPECT_SEATS_NARROW = [
    { x: 14, y: 15 },     /* wife */
    { x: 86, y: 15 },     /* butler */
    { x: 14, y: 37 },     /* sarah */
    { x: 86, y: 37 },     /* son */
    { x: 50, y: 55 }      /* daughter */
  ];
  var OTTO_SEAT_NARROW = { x: 50, y: 4 };

  /* Where the finding cards go, as a fraction of the middle column. Cards are
   * dealt into three loose columns and drift down; a card's position is stable
   * for a given index so the board does not reshuffle when a new one arrives. */
  /* THE GRID HAS TO BE HONEST ABOUT HOW MANY CARDS THERE ARE.
   *
   * The first pass dealt every finding into three loose columns at fixed
   * percentages. Since a card is 29% wide, three columns at 36/50/64 sat
   * *directly on top of each other* the moment a fifth card arrived, and by
   * twenty cards the middle was a pile of overlapping paper with suspects
   * hidden behind it. Percentages that look right for three cards are not a
   * layout.
   *
   * The board now only ever shows what fits: the most consequential findings,
   * capped, laid on a grid wide enough for the cards that are actually drawn.
   * The full list is directly underneath the board in "In full" - nothing is
   * lost, it is simply not all pinned to one wall. */
  var MAX_CARDS = 8;
  var MAX_CARDS_NARROW = 4;

  /* HOW MANY CARDS THE WALL CAN HOLD DEPENDS ON THE WALL.
   *
   * 390px of cork fits four readable cards in two columns; 1100px fits eight in
   * three. The first version used one number for both and the phone turned into
   * a pile of paper with type running off the edge - the classic responsive
   * failure of designing the wide case and letting the narrow one inherit it.
   * The count is decided from the measured width at mount, and the "in full"
   * list under the board carries everything either way. */
  function cardBudget(width) { return width < 620 ? MAX_CARDS_NARROW : MAX_CARDS; }

  function cardSeat(n, total, width) {
    if (width < 620) {
      /* Two columns under every face, in the bottom third of the wall. */
      var x = [32, 68][n % 2];
      var rows = Math.ceil(total / 2);
      var row = Math.floor(n / 2);
      var y0 = 70, y1 = 88;
      var yy = rows <= 1 ? (y0 + y1) / 2 : y0 + (row * (y1 - y0)) / (rows - 1);
      return { x: x, y: yy };
    }
    /* Two columns when there are few cards, three when there are many, and the
     * rows always divide the middle band evenly so they cannot overlap. */
    var cols = total > 4 ? 3 : 2;
    var rows = Math.ceil(total / cols);
    var col = n % cols;
    var row = Math.floor(n / cols);
    /* 15% wide cards need centres 17.5% apart. 34/50/66 leaves a 1.5% gutter,
     * which is the smallest gap that still reads as separate pieces of paper. */
    var x = cols === 2 ? [41, 59][col] : [34, 50, 66][col];
    var yTop = 28, yBot = 66;
    var y = rows <= 1 ? (yTop + yBot) / 2 : yTop + (row * (yBot - yTop)) / (rows - 1);
    return { x: x, y: y };
  }

  /* Which findings earn a nail. A disagreement is the thing the game is about,
   * so conflicts always come first; the rest are taken in the order a detective
   * would care about them (the board's own sort already puts them first). */
  function chooseCards(groups, width) {
    var ordered = groups.slice();
    var clash = ordered.filter(function (g) { return g.conflict; });
    var rest = ordered.filter(function (g) { return !g.conflict; });
    return clash.concat(rest).slice(0, cardBudget(width || 1100));
  }

  /* Otto is pinned top-centre, above the work, because he is the subject. */
  var OTTO_SEAT = { x: 50, y: 9 };

  /* --------------------------------------------------------------- the board -- */

  function mount(container, CASE, opt) {
    opt = opt || {};
    clear(container);

    var Ev = evidenceApi();
    var St = opt.state || stateApi();
    var ev = Ev ? Ev.buildEvidence(CASE, St) : { groups: [], conflicts: [], totalFacts: 0 };
    var st = St ? St.state() : { contradictions: [] };

    var board = el('div', 'dt-board2');
    board.setAttribute('data-board', '1');

    /* Measure once, up front: the people and the cards both lay themselves out
     * from this width, and a board that measures after placing people gets a
     * phone laid out as if it were a desktop. */
    var hostW = (container.getBoundingClientRect &&
                 container.getBoundingClientRect().width) || root.innerWidth || 1100;
    var narrow = hostW < 620;
    var seatSet = narrow ? SUSPECT_SEATS_NARROW : SUSPECT_SEATS;

    /* A phone cannot hold an absolutely-positioned wall.
     *
     * At 390px the cork is 366px wide and a readable card is 110px, so two
     * columns plus five 56px portraits and Otto cannot all sit at fixed
     * percentages without covering each other - which is exactly what the
     * first attempt did: cards on top of faces, names cut to "Mrs. Blac...".
     *
     * So below 620px the wall switches to FLOW: Otto and the five faces in a
     * real grid at the top, the finding cards in a real column underneath,
     * nothing absolute, nothing that can collide. The string is then drawn from
     * MEASURED rectangles after the browser has laid the wall out - the same
     * idea as the desktop viewBox, but in pixels rather than percentages,
     * because flow has no fixed coordinates to divide.
     *
     * The two paths share every piece of markup and every class; only the
     * positioning differs. */
    if (narrow) board.className += ' dt-board2--flow';

    /* --- the suspects, pinned ------------------------------------------------ */
    var people = (CASE.suspects || []).slice(0, 5);
    people.forEach(function (p, n) {
      var seat = seatSet[n] || { x: 50, y: 50 };
      var pin = el('button', 'dt-pin dt-pin--person');
      pin.type = 'button';
      pin.setAttribute('data-pin', p.id);
      if (!narrow) {
        pin.style.left = seat.x + '%';
        pin.style.top = seat.y + '%';
      }

      var frame = el('span', 'dt-pin-frame');
      if (p.portrait) {
        var im = el('img', 'dt-pin-face');
        im.src = p.portrait;
        im.alt = '';
        im.setAttribute('aria-hidden', 'true');
        frame.appendChild(im);
      }
      pin.appendChild(frame);
      pin.appendChild(el('span', 'dt-pin-name', p.name));
      pin.appendChild(el('span', 'dt-pin-role', p.role || ''));

      /* How many of this person's statements are on the board. The number is a
       * reason to go and talk to them again, not a score. */
      var mine = (ev.groups || []).reduce(function (n2, g) {
        return n2 + ((g.rows || []).filter(function (r) { return r.suspectId === p.id; }).length ? 1 : 0);
      }, 0);
      if (mine) pin.appendChild(el('span', 'dt-pin-count', String(mine)));

      /* The culprit is NOT marked. Nothing on this board names a guilty party -
       * the player does that at the end. */
      board.appendChild(pin);
    });

    /* --- Otto, convicted ----------------------------------------------------- */
    var claim = CASE.claim || {};
    if (claim.who) {
      var otto = el('div', 'dt-pin dt-pin--otto');
      if (!narrow) {
        otto.style.left = OTTO_SEAT.x + '%';
        otto.style.top = OTTO_SEAT.y + '%';
      }
      var of = el('span', 'dt-pin-frame dt-pin-frame--otto');
      if (claim.portrait) {
        var oi = el('img', 'dt-pin-face');
        oi.src = claim.portrait;
        oi.alt = claim.who;
        of.appendChild(oi);
      }
      /* THE CROSS. He was convicted, so the case file marks him. This is the one
       * piece of the board that is about the state's opinion rather than the
       * evidence, and it is drawn as an opinion: heavy, red, over the face. */
      of.appendChild(svgEl('svg', {
        class: 'dt-pin-cross', viewBox: '0 0 100 100',
        preserveAspectRatio: 'none', 'aria-hidden': 'true'
      }));
      otto.appendChild(of);
      otto.appendChild(el('span', 'dt-pin-name', claim.who));
      otto.appendChild(el('span', 'dt-pin-role dt-pin-role--convicted', 'Convicted'));
      board.appendChild(otto);

      /* Draw the cross's two strokes into the svg we just added. */
      var cross = of.querySelector('.dt-pin-cross');
      if (cross) {
        cross.appendChild(svgEl('line', { x1: 8, y1: 8, x2: 92, y2: 92, class: 'dt-cross-line' }));
        cross.appendChild(svgEl('line', { x1: 92, y1: 8, x2: 8, y2: 92, class: 'dt-cross-line' }));
      }
    }

    /* --- the findings, as cards --------------------------------------------- */
    var cards = [];
    /* Measure before placing. offsetWidth is 0 if the host is still detached,
     * so fall back to the window - a board that guesses 1100 on a phone is a
     * board that will overlap. */
    var shown = chooseCards(ev.groups || [], hostW);
    var overflow = (ev.groups || []).length - shown.length;
    shown.forEach(function (g, n) {
      var seat = cardSeat(n, shown.length, hostW);
      var card = el('div', 'dt-card' + (g.conflict ? ' is-clash' : ''));
      card.setAttribute('data-card', g.event);
      if (!narrow) {
        card.style.left = seat.x + '%';
        card.style.top = seat.y + '%';
      }

      /* What was established, in the fewest words that are still English. */
      var head = el('p', 'dt-card-h', Ev && Ev.labelFor ? Ev.labelFor(g.event) : g.event);
      card.appendChild(head);

      var vals = el('p', 'dt-card-v');
      g.distinct.forEach(function (d, i) {
        if (i) vals.appendChild(document.createTextNode('  ·  '));
        vals.appendChild(el('span', 'dt-card-val', d.display));
      });
      card.appendChild(vals);

      board.appendChild(card);
      cards.push({ node: card, group: g, seat: seat });
    });

    /* --- string -------------------------------------------------------------- */
    var threads = svgEl('svg', {
      class: 'dt-threads', viewBox: '0 0 100 100',
      preserveAspectRatio: 'none', 'aria-hidden': 'true'
    });
    board.appendChild(threads);

    /* Which witnesses gave which card, worked out once and used by both the
     * percentage path and the measured path. */
    function giversOf(c) {
      var who = {};
      (c.group.rows || []).forEach(function (r) { who[r.suspectId] = 1; });
      return who;
    }

    if (!narrow) {
      /* DESKTOP: percentages straight into the viewBox. */
      cards.forEach(function (c) {
        var who = giversOf(c);
        people.forEach(function (p, idx) {
          if (!who[p.id]) return;
          var seat = seatSet[idx] || { x: 50, y: 50 };
          threads.appendChild(svgEl('line', {
            x1: seat.x, y1: seat.y, x2: c.seat.x, y2: c.seat.y + 3,
            class: 'dt-thread' + (c.group.conflict ? ' dt-thread--red' : '')
          }));
        });
      });

      /* And the disagreements: two cards that cannot both be true are joined to
       * each other, not to a person - the conflict is between the FACTS, and
       * the board should show the argument rather than accusing anyone of it. */
      var clash = cards.filter(function (c) { return c.group.conflict; });
      for (var i = 0; i < clash.length - 1; i++) {
        threads.appendChild(svgEl('line', {
          x1: clash[i].seat.x, y1: clash[i].seat.y + 3,
          x2: clash[i + 1].seat.x, y2: clash[i + 1].seat.y + 3,
          class: 'dt-thread dt-thread--red dt-thread--dashed'
        }));
      }
    }

    container.appendChild(board);

    /* THE FLOW WALL'S STRING IS MEASURED, NOT COMPUTED.
     *
     * Flow layout decides where things are; percentages cannot describe it. So
     * after the board is in the document the pins and cards are read back as
     * rectangles and the same SVG is redrawn in pixel coordinates. This runs
     * once at mount and again on resize/orientation, because a phone rotating
     * to landscape crosses the 620px line and the whole wall changes shape. */
    if (narrow) {
      var drawMeasured = function () {
        var bb = board.getBoundingClientRect();
        if (!bb.width) return;
        threads.setAttribute('viewBox', '0 0 ' + Math.round(bb.width) + ' ' + Math.round(bb.height));
        while (threads.firstChild) threads.removeChild(threads.firstChild);
        var centre = function (n) {
          var r = n.getBoundingClientRect();
          return { x: r.left - bb.left + r.width / 2, y: r.top - bb.top + r.height / 2 };
        };
        var pinNodes = {}, cardNodes = {};
        Array.prototype.forEach.call(board.querySelectorAll('.dt-pin'), function (n) {
          pinNodes[n.getAttribute('data-pin') || 'otto'] = n;
        });
        cards.forEach(function (c) {
          var node = board.querySelector('[data-card="' + c.group.event + '"]');
          if (node) cardNodes[c.group.event] = node;
        });
        cards.forEach(function (c) {
          var node = cardNodes[c.group.event];
          if (!node) return;
          var to = centre(node);
          var who = giversOf(c);
          Object.keys(who).forEach(function (sid) {
            var pn = pinNodes[sid];
            if (!pn) return;
            var from = centre(pn);
            threads.appendChild(svgEl('line', {
              x1: from.x, y1: from.y, x2: to.x, y2: to.y,
              class: 'dt-thread' + (c.group.conflict ? ' dt-thread--red' : '')
            }));
          });
        });
      };
      drawMeasured();
      try {
        root.addEventListener('resize', drawMeasured);
        root.addEventListener('orientationchange', drawMeasured);
      } catch (e) {}
    }

    container.appendChild(board);

    /* --- the readout --------------------------------------------------------- */
    var legend = el('div', 'dt-board2-legend');
    var found = (st.contradictions || []).length;
    legend.appendChild(el('p', 'dt-board2-stat',
      (cards.length || 0) + ' finding' + (cards.length === 1 ? '' : 's') +
      ' pinned · ' + found + ' contradiction' + (found === 1 ? '' : 's') + ' proved'));

    if (overflow > 0) {
      legend.appendChild(el('p', 'dt-board2-more',
        '\u002b' + overflow + ' more pinned below, in full'));
    }

    var key = el('p', 'dt-board2-key');
    key.appendChild(el('span', 'dt-key dt-key--thread', 'said by'));
    key.appendChild(el('span', 'dt-key dt-key--red', 'accounts differ'));
    key.appendChild(el('span', 'dt-key dt-key--cross', 'already convicted'));
    legend.appendChild(key);
    container.appendChild(legend);

    return { groups: ev.groups, conflicts: ev.conflicts, cards: cards.length };
  }

  var api = { mount: mount, SUSPECT_SEATS: SUSPECT_SEATS, cardSeat: cardSeat };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BRYMEBoard = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
