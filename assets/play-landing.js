/* BRYME Play — landing / daily-challenge wiring.
 *
 * Fills the three live regions the HTML ships empty: the HUD chips, the daily
 * challenge status and the profile panel. Everything it renders comes from the
 * real store; nothing here invents a number.
 */
(function () {
  // The landing page is the one place that should feel like a room rather than
  // a game in progress, so it gets the slowest theme.
  if (window.BRYMESound && window.BRYMESound.setGame) window.BRYMESound.setGame('menu');
  'use strict';

  var B = window.BRYME;
  var D = window.BRYME_PLAY_DATA || {};
  if (!B) return;

  var state = B.state();

  /* ---------------------------------------------------------------- HUD -- */

  function renderHud() {
    var hud = document.getElementById('pl-hud');
    if (!hud) return;
    hud.innerHTML = '';

    var xp = document.createElement('span');
    xp.className = 'pl-chip';
    xp.innerHTML = '<b>' + B.fmt(state.xp) + '</b> XP';
    hud.appendChild(xp);

    var st = B.dailyStatus();
    if (st.streak > 0) {
      var fire = document.createElement('span');
      fire.className = 'pl-chip fire';
      fire.innerHTML = '<b>' + st.streak + '</b> day' + (st.streak === 1 ? '' : 's');
      hud.appendChild(fire);
    }
  }

  /* -------------------------------------------------------------- daily -- */

  function renderDaily() {
    var box = document.getElementById('pl-daily');
    if (!box) return;

    var st = B.dailyStatus();
    var dateEl = document.getElementById('daily-date');
    if (dateEl) {
      // Show the puzzle day, and say which zone it is, because "today" is
      // genuinely ambiguous on a site read from Lagos, London and Los Angeles.
      var d = new Date(st.key + 'T12:00:00Z');
      dateEl.textContent = d.toLocaleDateString('en-GB', {
        weekday: 'short', day: 'numeric', month: 'short',
      }) + ' · Lagos time';
    }

    [['daily-connect', st.connect], ['daily-detective', st.detective], ['daily-clash', st.clash]]
      .forEach(function (pair) {
        var row = document.getElementById(pair[0]);
        if (!row) return;
        var tick = row.querySelector('.pl-daily-tick');
        if (tick) tick.classList.toggle('done', !!pair[1]);
        var small = row.querySelector('small');
        if (small && pair[1]) small.textContent = 'done';
      });

    var summary = document.getElementById('daily-summary');
    if (summary) {
      if (st.complete) {
        summary.textContent = 'All three done today — ' + st.xp + ' XP earned. ' +
          (st.streak > 1 ? 'Your streak is ' + st.streak + ' days.' : 'Come back tomorrow for a fresh set.');
      } else {
        var left = 3 - [st.connect, st.detective, st.clash].filter(Boolean).length;
        summary.textContent = left + ' challenge' + (left === 1 ? '' : 's') +
          ' left today' + (st.streak ? ' · streak ' + st.streak : '') + '.';
      }
    }
  }

  /* ------------------------------------------------------------ profile -- */

  function renderProfile() {
    var host = document.getElementById('pl-profile');
    if (!host) return;
    host.innerHTML = '';

    var next = B.nextTitle(state.xp);
    var title = B.titleFor(state.xp);

    var head = document.createElement('div');
    head.className = 'pl-progress-head';
    var b = document.createElement('b');
    b.textContent = title;
    var small = document.createElement('small');
    small.textContent = next
      ? B.fmt(next.remaining) + ' XP to ' + next.name
      : 'Highest title reached';
    head.appendChild(b); head.appendChild(small);
    host.appendChild(head);

    var bar = document.createElement('div');
    bar.className = 'pl-xp-bar';
    var fill = document.createElement('i');
    var lo = 0;
    for (var i = 0; i < B.TITLES.length; i++) if (state.xp >= B.TITLES[i].at) lo = B.TITLES[i].at;
    var hi = next ? next.at : lo || 1;
    var pct = next ? Math.max(2, Math.min(100, ((state.xp - lo) / (hi - lo)) * 100)) : 100;
    fill.style.width = pct + '%';
    bar.appendChild(fill);
    host.appendChild(bar);

    /* ---------------------------------------------------- per-game ----------
     * One BRYME profile, three independent progressions, one XP total. The
     * brief asks for exactly this, and asks that it be visible, so each game
     * gets a line showing how far that game has been taken.
     *
     * "Levels completed", not "highest level reached": the two disagree the
     * moment someone clears level 1 out of order, and a tile reading
     * "not started" next to "3 words found" is true to a variable and a lie to
     * the player.
     */
    // The page already carries an <h2>Your progress</h2> above this mount
    // point; adding another here printed the heading twice.
    var ladder = document.createElement('div');
    ladder.className = 'pl-ladder';
    [
      ['Word Connect', 'connect', D.levels, '/play/word-connect/'],
      ['Word Detective', 'detective', D.detectiveLevels || [], '/play/word-detective/'],
      ['Vocabulary Clash', 'clash', D.clashLevels || [], '/play/vocabulary-clash/'],
    ].forEach(function (row) {
      var name = row[0], key = row[1], levels = row[2], url = row[3];
      var bag = state[key] || {};
      var done = Array.isArray(bag.levelsDone) ? bag.levelsDone.length : 0;
      var total = levels.length;
      var nextPos = B.nextLevelPosition(key, levels.map(function (l) { return l.id; }));

      var a = document.createElement('a');
      a.className = 'pl-ladder-row';
      a.href = url + (done < total ? '?level=' + nextPos : '');

      var label = document.createElement('span');
      label.className = 'pl-ladder-name';
      label.textContent = name;
      a.appendChild(label);

      var count = document.createElement('b');
      count.textContent = done + ' / ' + total;
      a.appendChild(count);

      var bar = document.createElement('i');
      bar.className = 'pl-ladder-bar';
      var fill = document.createElement('u');
      fill.style.width = (total ? Math.min(100, (done / total) * 100) : 0) + '%';
      bar.appendChild(fill);
      a.appendChild(bar);

      var go = document.createElement('small');
      go.textContent = done >= total ? 'complete' : (done ? 'continue' : 'start');
      a.appendChild(go);

      ladder.appendChild(a);
    });
    host.appendChild(ladder);

    // A way through to the full profile. The summary above is deliberately
    // compact; the profile page holds the achievements, the per-game detail
    // and the words-learned list.
    var more = document.createElement('a');
    more.className = 'pl-prof-link';
    more.href = '/play/profile/';
    more.textContent = 'Open your full profile \u2192';
    host.appendChild(more);

    // The facts, plainly stated.
    var stats = document.createElement('div');
    stats.className = 'pl-ach';
    [
      ['Words found', B.fmt(state.connect.wordsFound)],
      ['Vocabulary discovered', B.fmt(B.vocabCount())],
      ['Clash best', state.clash.best ? state.clash.best + ' pts' : '—'],
      ['Detective solved', B.fmt(state.detective.solved)],
      ['Games played', B.fmt(state.totals.games || 0)],
      ['Longest streak', state.daily.longest + ' day' + (state.daily.longest === 1 ? '' : 's')],
      ['Total XP', B.fmt(state.xp)],
      ['Daily XP', B.fmt(B.dailyStatus().xp)],
    ].forEach(function (pair) {
      var d = document.createElement('div');
      d.className = 'on';
      var t = document.createElement('b'); t.textContent = pair[1];
      var s2 = document.createElement('small'); s2.textContent = pair[0];
      d.appendChild(t); d.appendChild(s2);
      stats.appendChild(d);
    });
    host.appendChild(stats);

    // Achievements
    var ah = document.createElement('h2');
    ah.className = 'pl-section-h';
    ah.textContent = 'Achievements';
    host.appendChild(ah);

    var grid = document.createElement('div');
    grid.className = 'pl-ach';
    B.achievementsFor(state).forEach(function (a) {
      var d = document.createElement('div');
      if (a.unlocked) d.className = 'on';
      var t = document.createElement('b');
      t.textContent = (a.unlocked ? '✓ ' : '') + a.name;
      var s = document.createElement('small');
      s.textContent = a.desc;
      d.appendChild(t); d.appendChild(s);
      grid.appendChild(d);
    });
    host.appendChild(grid);

    // Honest note about what local storage is.
    var note = document.createElement('p');
    note.className = 'pl-note';
    note.textContent = B.storageAvailable()
      ? 'Your progress is saved in this browser on this device. It does not sync to other devices, and clearing site data will erase it. There is no account to make.'
      : 'This browser is blocking local storage, so your progress will be lost when you close the tab. A private window is usually the cause.';
    host.appendChild(note);
  }

  function renderAll() {
    state = B.state();
    renderHud();
    renderDaily();
    renderProfile();
  }

  B.on('change', renderAll);
  B.on('levelup', function (e) {
    var t = document.getElementById('pl-toast');
    if (!t) return;
    t.textContent = 'New title: ' + e.title;
    t.classList.add('show');
    setTimeout(function () { t.classList.remove('show'); }, 2600);
  });
  B.on('achievement', function (a) {
    var t = document.getElementById('pl-toast');
    if (!t) return;
    t.textContent = 'Achievement: ' + a.name;
    t.classList.add('show');
    setTimeout(function () { t.classList.remove('show'); }, 2600);
  });

  renderAll();

  // NIB ON THE LANDING PAGE.
  //
  // He is the site's character, so the first page a new player sees is where
  // they meet him. The greeting fires after the page has painted rather than on
  // load: an animation that starts before layout settles judders on a slow
  // connection, and the one impression he must not make is "broken".
  // The hero used to carry the character in a floating slot beside the copy.
  // The flagship hero is centred and type-led, so there is no side slot to put
  // him in; mounting into a missing node is a no-op, which is why this is
  // guarded rather than removed - if a future layout brings the slot back, the
  // character comes back with it.
  var nibHost = document.getElementById('pl-nib-hero');
  if (window.BRYMENib && nibHost) {
    window.BRYMENib.mount(nibHost);
    window.setTimeout(function () { window.BRYMENib.cheer('word'); }, 900);
  }

  /* BRYME HOUSE PROMOTIONS ON THE HUB.
   *
   * The hub is a discovery surface, not a waiting screen, so it carries exactly
   * one house promotion and it sits below the games - never above them, where
   * it would compete with the flagship. It is not advertising: see
   * bryme-promo.js. If no promotion is eligible the slot stays empty and the
   * page simply has one fewer block. */
  if (window.BRYMEPromo) {
    window.BRYMEPromo.mount('#pl-promo-slot', 'landing');
  }

  /* THE VISIT EVENT IS NOT PART OF THE PROMOTION.
   *
   * It used to sit inside the BRYMEPromo guard above, which meant a missing or
   * broken promotion module silently took the hub's own page-view event with
   * it - the two have nothing to do with each other. Measuring the landing
   * must not depend on whether a card happened to mount. */
  if (window.BRYME && window.BRYME.track) {
    window.BRYME.track('word_detective_landing_visit', {
      game_name: 'word_games_hub', page: 'play_hub',
    });
  }
})();
