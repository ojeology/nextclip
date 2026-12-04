/* BRYME Play — profile page.
 *
 * Reads the SAME versioned store the games write (bryme.play.v1, v2) and
 * presents it as one identity. It writes nothing except the share text, so it
 * cannot corrupt progress, and it never asks the player to register.
 *
 * DESIGN NOTE ON HONESTY
 * ----------------------
 * Every number here is derived from what actually happened. There is no
 * "potential XP", no streak that has been quietly padded, and no progress bar
 * that is filled to make the screen look better. If a game has never been
 * played it says so instead of showing a flattering zero row.
 */
(function () {
  'use strict';

  var B = window.BRYME;
  var D = window.BRYME_PLAY_DATA;
  var Feel = window.BRYMEFeel || { countTo: function () {} };
  var mount = document.getElementById('pl-profile-page');
  if (!B || !mount) return;

  var st = B.state();

  /* ------------------------------------------------------------- rank ---- */

  var xp = st.xp || 0;
  var titleName = B.titleFor(xp);      // a plain string
  var next = B.nextTitle(xp);          // {name, at, remaining} or null

  document.getElementById('pf-title').textContent = titleName;
  var xpEl = document.getElementById('pf-xp');
  Feel.countTo(xpEl, 0, xp, 700);

  if (next) {
    document.getElementById('pf-next').textContent =
      next.remaining + ' XP to ' + next.name;
    // The bar measures progress from the CURRENT rank's floor to the next one.
    // The floor is the highest threshold we have already passed.
    var base = 0;
    B.TITLES.forEach(function (t) { if (xp >= t.at) base = t.at; });
    var span = Math.max(1, next.at - base);
    var pct = Math.max(0, Math.min(100, ((xp - base) / span) * 100));
    document.getElementById('pf-bar').style.width = pct.toFixed(1) + '%';
  } else {
    document.getElementById('pf-next').textContent = 'Highest rank reached';
    document.getElementById('pf-bar').style.width = '100%';
  }

  /* ------------------------------------------------------------ games ---- */

  // Each game reports the same four facts, so the rows are comparable rather
  // than three bespoke layouts. `played` is what makes the row honest: a game
  // that has not been touched says "not started" instead of "0 / 100".
  var games = [
    {
      name: 'Word Connect',
      url: '/play/word-connect/',
      done: (st.connect.levelsDone || []).length,
      total: (D.levels || []).length,
      unit: 'levels',
      extra: st.connect.wordsFound + ' words found',
      started: (st.connect.played || 0) > 0 || (st.connect.levelsDone || []).length > 0,
    },
    {
      name: 'Word Detective',
      url: '/play/word-detective/',
      done: (st.detective.levelsDone || []).length,
      total: (D.detectiveLevels || []).length,
      unit: 'levels',
      extra: st.detective.solved + ' words deduced',
      started: st.detective.solved > 0 || (st.detective.levelsDone || []).length > 0,
    },
    {
      name: 'Vocabulary Clash',
      url: '/play/vocabulary-clash/',
      done: (st.clash.levelsDone || []).length,
      total: (D.clashLevels || []).length,
      unit: 'levels',
      extra: st.clash.correct + ' of ' + st.clash.asked + ' answers right',
      started: (st.clash.rounds || 0) > 0,
    },
  ];

  var gamesBox = document.getElementById('pf-games');
  games.forEach(function (g) {
    var row = document.createElement('a');
    row.className = 'pl-prof-game' + (g.started ? '' : ' is-new');
    row.href = g.url;

    var head = document.createElement('div');
    head.className = 'pl-prof-game-head';
    var nm = document.createElement('b');
    nm.textContent = g.name;
    head.appendChild(nm);
    var cnt = document.createElement('span');
    cnt.textContent = g.started ? g.done + ' / ' + g.total : 'not started';
    head.appendChild(cnt);
    row.appendChild(head);

    var bar = document.createElement('div');
    bar.className = 'pl-prof-bar';
    var fill = document.createElement('i');
    fill.style.width = (g.total ? (g.done / g.total) * 100 : 0).toFixed(1) + '%';
    bar.appendChild(fill);
    row.appendChild(bar);

    var sub = document.createElement('small');
    sub.textContent = g.started ? g.extra : 'Open it and the first level is ready.';
    row.appendChild(sub);

    gamesBox.appendChild(row);
  });

  /* -------------------------------------------------------- collection ---- */
  /*
   * What the player has actually learned, as a shelf rather than a number.
   * The band above it is the part that answers "why come back": it shows the
   * distance to the next shelf, and that distance is small on purpose.
   */
  var collBox = document.getElementById('pf-coll');
  if (collBox) {
    var coll = B.collection();
    var band = document.createElement('div');
    band.className = 'pl-coll-band';
    var top = document.createElement('div');
    top.className = 'pl-coll-top';
    var kn = document.createElement('b');
    kn.textContent = coll.known + (coll.of ? ' of ' + coll.of : '');
    var lab = document.createElement('span');
    lab.textContent = 'words collected';
    top.appendChild(kn); top.appendChild(lab);
    band.appendChild(top);

    var bar = document.createElement('div');
    bar.className = 'pl-prof-bar pl-coll-progress';
    var fill = document.createElement('i');
    fill.style.width = Math.round((coll.band.progress || 0) * 100) + '%';
    bar.appendChild(fill);
    band.appendChild(bar);

    var nextLine = document.createElement('small');
    nextLine.textContent = coll.band.to
      ? (coll.band.to - coll.known) + ' more to the next shelf'
      : 'Every shelf in the house.';
    band.appendChild(nextLine);

    if (coll.thisWeek) {
      var week = document.createElement('small');
      week.className = 'pl-coll-week';
      week.textContent = coll.thisWeek + ' new this week';
      band.appendChild(week);
    }
    collBox.appendChild(band);

    if (coll.recent.length) {
      var shelf = document.createElement('div');
      shelf.className = 'pl-coll-words';
      coll.recent.forEach(function (w) {
        var t = document.createElement('a');
        t.className = 'pl-coll-word';
        t.href = '/play/word-connect/';
        t.textContent = w;
        t.title = w;
        shelf.appendChild(t);
      });
      collBox.appendChild(shelf);
    } else {
      var empty = document.createElement('p');
      empty.className = 'pl-reason';
      empty.textContent = 'Find your first words in Word Connect and they will appear here.';
      collBox.appendChild(empty);
    }
  }

  /* ------------------------------------------------------------ stats ---- */

  var words = B.vocabCount();
  var stats = [
    [String(words), 'words discovered'],
    [String(st.daily.streak), 'day streak'],
    [String(st.daily.longest || 0), 'longest streak'],
    [String(st.totals.daysPlayed || 0), 'days played'],
    [String((st.connect.levelsDone || []).length
          + (st.detective.levelsDone || []).length
          + (st.clash.levelsDone || []).length), 'levels cleared'],
    [String(st.totals.games || 0), 'games finished'],
  ];
  var statsBox = document.getElementById('pf-stats');
  stats.forEach(function (s) {
    var d = document.createElement('div');
    d.className = 'pl-stat';
    var b = document.createElement('b');
    b.textContent = s[0];
    var sm = document.createElement('small');
    sm.textContent = s[1];
    d.appendChild(b); d.appendChild(sm);
    statsBox.appendChild(d);
  });

  /* ----------------------------------------------------- achievements ---- */

  var achBox = document.getElementById('pf-ach');
  var all = B.achievementsFor(st);
  all.forEach(function (a) {
    var row = document.createElement('div');
    row.className = 'pl-ach-row' + (a.unlocked ? ' is-on' : '');
    var mark = document.createElement('span');
    mark.className = 'pl-ach-mark';
    mark.textContent = a.unlocked ? '\u2713' : '\u00b7';
    mark.setAttribute('aria-hidden', 'true');
    var body = document.createElement('div');
    var nm = document.createElement('b');
    nm.textContent = a.name;
    var ds = document.createElement('small');
    ds.textContent = a.desc;
    body.appendChild(nm); body.appendChild(ds);
    row.appendChild(mark); row.appendChild(body);
    if (!a.unlocked) row.setAttribute('aria-label', a.name + ' — locked: ' + a.desc);
    achBox.appendChild(row);
  });

  /* ------------------------------------------------------------ share ---- */

  var shareBtn = document.getElementById('pf-share');
  if (shareBtn) {
    shareBtn.addEventListener('click', function () {
      var lines = [
        'BRYME \u2014 ' + titleName,
        stringify(xp) + ' XP · ' + words + ' words discovered',
        (st.daily.streak ? '🔥 ' + st.daily.streak + '-day streak' : ''),
        games.filter(function (g) { return g.started; })
             .map(function (g) { return g.name + ' ' + g.done + '/' + g.total; })
             .join(' · '),
      ].filter(Boolean);
      B.share({ lines: lines });
    });
  }

  function stringify(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
})();
