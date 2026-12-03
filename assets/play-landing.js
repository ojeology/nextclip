/* BRYME Play — landing / daily-challenge wiring.
 *
 * Fills the three live regions the HTML ships empty: the HUD chips, the daily
 * challenge status and the profile panel. Everything it renders comes from the
 * real store; nothing here invents a number.
 */
(function () {
  'use strict';

  var B = window.BRYME;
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

    // The facts, plainly stated.
    var stats = document.createElement('div');
    stats.className = 'pl-ach';
    [
      // "levels completed", not "highest level reached": the two disagree the
      // moment someone clears level 1, and the tile then reads "not started"
      // next to "3 words found" - true to one variable, a lie to the player.
      ['Word Connect', state.connect.levelsDone.length
        ? state.connect.levelsDone.length + ' level' + (state.connect.levelsDone.length === 1 ? '' : 's') + ' cleared'
        : 'not started'],
      ['Words found', B.fmt(state.connect.wordsFound)],
      ['Clash best', state.clash.best ? state.clash.best + ' pts' : '—'],
      ['Detective solved', B.fmt(state.detective.solved)],
      ['Longest streak', state.daily.longest + ' day' + (state.daily.longest === 1 ? '' : 's')],
      ['Daily XP', B.fmt(B.dailyStatus().xp)],
    ].forEach(function (pair) {
      var d = document.createElement('div');
      d.className = 'on';
      var t = document.createElement('b'); t.textContent = pair[1];
      var s = document.createElement('small'); s.textContent = pair[0];
      d.appendChild(t); d.appendChild(s);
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
})();
