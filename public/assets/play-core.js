/* BRYME Play — shared core.
 *
 * Everything that is not a specific game lives here: the saved-progress store,
 * XP and levels, streaks, achievements, the daily-key calculation and sharing.
 *
 * Design notes that matter:
 *
 * 1. STORAGE IS VERSIONED AND MIGRATED, not just read. A player who has earned
 *    progress should not lose it because we added a field. Every load runs
 *    through migrate(), which upgrades old shapes forward. There is no path
 *    that writes an older version than it read.
 *
 * 2. IT IS DEFENSIVE ABOUT WHAT IT FINDS. localStorage is user-editable, and a
 *    corrupted or hand-edited value must not crash the page or inflate a
 *    leaderboard. Every numeric field is clamped to a sane range on read.
 *
 * 3. LOCAL MEANS LOCAL. Progress lives in this browser on this device. There is
 *    no account, no sync, no server. The UI says so plainly rather than
 *    implying otherwise. The shape is deliberately account-shaped (a single
 *    `player` record keyed by nothing) so a future server can adopt it.
 *
 * 4. THE DAY IS AFRICA/LAGOS FOR EVERYONE. A daily puzzle that flips at
 *    midnight in each visitor's own timezone means one player's "today" is
 *    another's "yesterday", streaks break on flights, and two people comparing
 *    scores are not comparing the same puzzle. We compute one day key, UTC+1,
 *    for every visitor in the world.
 */
(function () {
  'use strict';

  var KEY = 'bryme.play.v1';
  var VERSION = 1;

  /* ---------------------------------------------------------------- time -- */

  // Africa/Lagos is UTC+1 all year - Nigeria does not observe DST. So the day
  // key is simply local time shifted by one hour, which needs no Intl support
  // and behaves identically in every browser.
  function dayKey(d) {
    var t = (d ? d.getTime() : Date.now()) + 60 * 60 * 1000;
    return new Date(t).toISOString().slice(0, 10); // YYYY-MM-DD
  }

  function dayIndex() {
    return Math.floor(Date.parse(dayKey() + 'T00:00:00Z') / 86400000);
  }

  // "how many whole days between two day keys" - computed on the date strings,
  // never on wall-clock hours, so a streak cannot break because someone played
  // at 23:59 one day and 00:01 the next.
  function daysBetween(a, b) {
    var A = Date.parse(a + 'T00:00:00Z');
    var B = Date.parse(b + 'T00:00:00Z');
    if (isNaN(A) || isNaN(B)) return 0;
    return Math.round((B - A) / 86400000);
  }

  /* ------------------------------------------------------------- storage -- */

  function blank() {
    return {
      v: VERSION,
      xp: 0,
      created: dayKey(),
      // per-game
      connect: { level: 1, bestLevel: 1, wordsFound: 0, levelsDone: [] },
      detective: { played: {}, solved: 0, attemptsTotal: 0 },
      clash: { best: 0, rounds: 0, correct: 0, asked: 0 },
      // daily + retention
      daily: { done: {}, streak: 0, longest: 0, lastDay: null },
      achievements: {},
      totals: { games: 0, daysPlayed: 0 },
    };
  }

  function num(v, lo, hi, dflt) {
    var n = typeof v === 'number' ? v : parseInt(v, 10);
    if (!isFinite(n)) return dflt;
    return Math.max(lo, Math.min(hi, n));
  }

  // Every read goes through this. Anything unrecognised is replaced, not trusted.
  function sanitise(raw) {
    var b = blank();
    if (!raw || typeof raw !== 'object') return b;
    b.xp = num(raw.xp, 0, 10000000, 0);
    b.created = /^\d{4}-\d{2}-\d{2}$/.test(raw.created || '') ? raw.created : b.created;

    var c = raw.connect || {};
    b.connect.level = num(c.level, 1, 9999, 1);
    b.connect.bestLevel = num(c.bestLevel, 1, 9999, 1);
    b.connect.wordsFound = num(c.wordsFound, 0, 10000000, 0);
    b.connect.levelsDone = Array.isArray(c.levelsDone)
      ? c.levelsDone.filter(function (x) { return typeof x === 'string' && x.length < 12; }).slice(0, 999)
      : [];

    var d = raw.detective || {};
    b.detective.solved = num(d.solved, 0, 100000, 0);
    b.detective.attemptsTotal = num(d.attemptsTotal, 0, 1000000, 0);
    b.detective.played = {};
    if (d.played && typeof d.played === 'object') {
      Object.keys(d.played).slice(0, 4000).forEach(function (k) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(k)) {
          var e = d.played[k] || {};
          b.detective.played[k] = {
            solved: !!e.solved,
            tries: num(e.tries, 0, 20, 0),
            clues: num(e.clues, 0, 5, 0),
          };
        }
      });
    }

    var cl = raw.clash || {};
    b.clash.best = num(cl.best, 0, 100000, 0);
    b.clash.rounds = num(cl.rounds, 0, 100000, 0);
    b.clash.correct = num(cl.correct, 0, 1000000, 0);
    b.clash.asked = num(cl.asked, 0, 1000000, 0);

    var dl = raw.daily || {};
    b.daily.streak = num(dl.streak, 0, 100000, 0);
    b.daily.longest = num(dl.longest, 0, 100000, 0);
    b.daily.lastDay = /^\d{4}-\d{2}-\d{2}$/.test(dl.lastDay || '') ? dl.lastDay : null;
    b.daily.done = {};
    if (dl.done && typeof dl.done === 'object') {
      Object.keys(dl.done).slice(0, 4000).forEach(function (k) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(k)) {
          var e = dl.done[k] || {};
          b.daily.done[k] = {
            connect: !!e.connect,
            detective: !!e.detective,
            clash: !!e.clash,
            xp: num(e.xp, 0, 100000, 0),
          };
        }
      });
    }

    if (raw.achievements && typeof raw.achievements === 'object') {
      Object.keys(raw.achievements).slice(0, 200).forEach(function (k) {
        if (/^[a-z0-9_]{2,40}$/i.test(k)) b.achievements[k] = num(raw.achievements[k], 0, 9999999999, 0);
      });
    }

    var t = raw.totals || {};
    b.totals.games = num(t.games, 0, 1000000, 0);
    b.totals.daysPlayed = num(t.daysPlayed, 0, 100000, 0);
    return b;
  }

  function migrate(obj) {
    // No v0 payloads ever shipped, so there is exactly one shape. The hook
    // exists so the next version has somewhere to go instead of wiping.
    return sanitise(obj);
  }

  var state = null;
  var storeWorks = true;

  function load() {
    if (state) return state;
    var raw = null;
    try {
      var s = window.localStorage.getItem(KEY);
      raw = s ? JSON.parse(s) : null;
    } catch (e) {
      // Private mode, disabled storage, or corrupt JSON. Fall back to
      // in-memory so the games remain playable for this session.
      storeWorks = false;
    }
    state = migrate(raw);
    return state;
  }

  function save() {
    if (!state) return;
    try {
      window.localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      storeWorks = false;
    }
    fire('change');
  }

  /* ------------------------------------------------------------- events --- */

  var listeners = {};
  function on(evt, fn) {
    (listeners[evt] = listeners[evt] || []).push(fn);
  }
  function fire(evt, detail) {
    (listeners[evt] || []).forEach(function (fn) {
      try { fn(detail); } catch (e) { /* a bad listener must not break a game */ }
    });
  }

  /* ----------------------------------------------------------- progression - */

  // Titles are earned by XP thresholds, not by time spent. Tuned so the first
  // one arrives during the first session and the last one takes real play.
  var TITLES = [
    { at: 0, name: 'Beginner' },
    { at: 150, name: 'Word Explorer' },
    { at: 500, name: 'Word Builder' },
    { at: 1200, name: 'Vocabulary Pro' },
    { at: 2500, name: 'Word Master' },
  ];

  function titleFor(xp) {
    var out = TITLES[0].name;
    for (var i = 0; i < TITLES.length; i++) if (xp >= TITLES[i].at) out = TITLES[i].name;
    return out;
  }

  function nextTitle(xp) {
    for (var i = 0; i < TITLES.length; i++) {
      if (xp < TITLES[i].at) return { name: TITLES[i].name, at: TITLES[i].at, remaining: TITLES[i].at - xp };
    }
    return null;
  }

  function addXP(n, reason) {
    load();
    var amount = Math.max(0, Math.min(2000, Math.round(n || 0)));
    if (!amount) return 0;
    var before = titleFor(state.xp);
    state.xp += amount;
    var after = titleFor(state.xp);
    save();
    if (after !== before) fire('levelup', { title: after, xp: state.xp });
    fire('xp', { amount: amount, reason: reason || '' });
    return amount;
  }

  /* ------------------------------------------------------------- daily ---- */

  function dailyStatus() {
    load();
    var k = dayKey();
    var rec = state.daily.done[k] || null;
    return {
      key: k,
      connect: !!(rec && rec.connect),
      detective: !!(rec && rec.detective),
      clash: !!(rec && rec.clash),
      xp: rec ? rec.xp : 0,
      complete: !!(rec && rec.connect && rec.detective && rec.clash),
      streak: state.daily.streak,
      longest: state.daily.longest,
    };
  }

  function markDaily(which, xp) {
    load();
    var k = dayKey();
    var rec = state.daily.done[k] || { connect: false, detective: false, clash: false, xp: 0 };
    if (rec[which]) return false; // already counted today; no double XP
    rec[which] = true;
    rec.xp += Math.max(0, Math.min(1000, Math.round(xp || 0)));
    state.daily.done[k] = rec;

    // Streak: extended only on a genuinely consecutive day. If the player
    // missed a day the streak resets to 1 - it is never quietly padded.
    if (state.daily.lastDay !== k) {
      var gap = state.daily.lastDay ? daysBetween(state.daily.lastDay, k) : 999;
      state.daily.streak = (gap === 1) ? state.daily.streak + 1 : 1;
      state.daily.lastDay = k;
      if (state.daily.streak > state.daily.longest) state.daily.longest = state.daily.streak;
      state.totals.daysPlayed += 1;
    }

    // prune entries older than 120 days so the store cannot grow forever
    var cutoff = dayIndex() - 120;
    Object.keys(state.daily.done).forEach(function (dk) {
      var idx = Math.floor(Date.parse(dk + 'T00:00:00Z') / 86400000);
      if (idx < cutoff) delete state.daily.done[dk];
    });

    save();
    checkAchievements();
    return true;
  }

  /* -------------------------------------------------------- achievements -- */

  var ACH = [
    { id: 'first_words', name: 'First Five Words', desc: 'Find five words in Word Connect.',
      test: function (s) { return s.connect.wordsFound >= 5; } },
    { id: 'perfect_round', name: 'Perfect Round', desc: 'Finish a Vocabulary Clash round with every answer right.',
      test: function (s) { return !!s.achievements._perfect; } },
    { id: 'ten_levels', name: 'Ten Levels Completed', desc: 'Clear ten Word Connect levels.',
      test: function (s) { return s.connect.levelsDone.length >= 10; } },
    { id: 'daily_challenger', name: 'Daily Challenger', desc: 'Complete every challenge in one day.',
      test: function (s) { return !!s.achievements._dailyAll; } },
    { id: 'vocab_explorer', name: 'Vocabulary Explorer', desc: 'Answer twenty Vocabulary Clash questions correctly.',
      test: function (s) { return s.clash.correct >= 20; } },
    { id: 'seven_streak', name: 'Seven-Day Streak', desc: 'Play on seven consecutive days.',
      test: function (s) { return s.daily.streak >= 7; } },
    { id: 'word_master', name: 'Word Master', desc: 'Reach 2,500 XP.',
      test: function (s) { return s.xp >= 2500; } },
    { id: 'detective_solved', name: 'Case Closed', desc: 'Solve a Word Detective puzzle.',
      test: function (s) { return s.detective.solved >= 1; } },
  ];

  function checkAchievements() {
    load();
    var unlocked = [];
    ACH.forEach(function (a) {
      if (!state.achievements[a.id] && a.test(state)) {
        state.achievements[a.id] = Date.now();
        unlocked.push(a);
      }
    });
    if (unlocked.length) {
      save();
      unlocked.forEach(function (a) { fire('achievement', a); });
    }
    return unlocked;
  }

  // Internal flags that are conditions but are not themselves achievements.
  function setFlag(name, value) {
    load();
    state.achievements[name] = value ? Date.now() : 0;
    save();
  }

  /* -------------------------------------------------------------- share --- */

  function shareText(lines) {
    return lines.join('\n') + '\n\n' + location.origin + '/play/';
  }

  function share(data) {
    var text = shareText(data.lines || []);
    var url = location.origin + '/play/';
    if (navigator.share) {
      return navigator.share({ title: data.title || 'BRYME Word Games', text: text, url: url })
        .catch(function () { /* user dismissed - not an error */ });
    }
    // WhatsApp is the dominant share channel in our largest markets, so it gets
    // a first-class fallback rather than being buried.
    var wa = 'https://wa.me/?text=' + encodeURIComponent(text);
    window.open(wa, '_blank', 'noopener');
    return Promise.resolve();
  }

  /* ------------------------------------------------------------ helpers --- */

  function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  // A tiny deterministic shuffle so a level's letters are scrambled the same
  // way for everyone who loads it (server-render and client must agree).
  function seededShuffle(arr, seed) {
    var a = arr.slice();
    var s = seed || 1;
    for (var i = a.length - 1; i > 0; i--) {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      var j = s % (i + 1);
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  window.BRYME = {
    dayKey: dayKey,
    dayIndex: dayIndex,
    daysBetween: daysBetween,
    load: load,
    save: save,
    state: function () { return load(); },
    storageAvailable: function () { load(); return storeWorks; },
    addXP: addXP,
    titleFor: titleFor,
    nextTitle: nextTitle,
    TITLES: TITLES,
    dailyStatus: dailyStatus,
    markDaily: markDaily,
    checkAchievements: checkAchievements,
    setFlag: setFlag,
    ACHIEVEMENTS: ACH,
    achievementsFor: function (s) {
      return ACH.map(function (a) {
        return { id: a.id, name: a.name, desc: a.desc, unlocked: !!s.achievements[a.id] };
      });
    },
    share: share,
    shareText: shareText,
    fmt: fmt,
    el: el,
    seededShuffle: seededShuffle,
    on: on,
    fire: fire,
  };
})();
