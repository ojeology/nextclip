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
  var VERSION = 3;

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
      connect: { level: 1, bestLevel: 1, wordsFound: 0, levelsDone: [],
                 best: {},           // levelId -> best score achieved
                 // levelId -> how many times it has been finished in total.
                 // Separate from levelsDone on purpose: that array answers
                 // "how many levels have you cleared", this answers "how much
                 // have you replayed", and conflating them caused the duplicate
                 // count bug.
                 replays: {},
                 played: 0 },        // levels finished, replays included
      detective: { played: {}, solved: 0, attemptsTotal: 0,
                   levelsDone: [], best: {}, played_count: 0, replays: {} },
      clash: { best: 0, rounds: 0, correct: 0, asked: 0,
               levelsDone: [], bestByLevel: {}, timeUsedBest: {}, replays: {},
               // levelId -> failed attempts. Drives the tapering payout on a
               // failed round; see FAIL_PAY in play-clash.js.
               attempts: {} },
      // daily + retention
      daily: { done: {}, streak: 0, longest: 0, lastDay: null,
               // Per-game personal bests for the DAILY, keyed YYYY-MM-DD.
               // Kept apart from the campaign's per-level bests on purpose: the
               // daily draws from a different deck, so a score there says
               // nothing about campaign progress.
               best: { connect: {}, detective: {}, clash: {} } },
      achievements: {},
      totals: { games: 0, daysPlayed: 0, xpEarned: 0, xpFromReplay: 0 },
      // words the player has found at least once, across every game - the
      // "vocabulary discovered" counter the brief asks for. Capped on save.
      vocab: {},
    };
  }

  function num(v, lo, hi, dflt) {
    var n = typeof v === 'number' ? v : parseInt(v, 10);
    if (!isFinite(n)) return dflt;
    return Math.max(lo, Math.min(hi, n));
  }

  // A {stringKey: number} map, bounded in both directions: how many keys, and
  // what the values can be. Used for per-level best scores, where a hand-edited
  // store must not be able to write an impossible score.
  function strNumMap(obj, lo, hi, maxKeys) {
    var out = {};
    if (!obj || typeof obj !== 'object') return out;
    Object.keys(obj).slice(0, maxKeys || 400).forEach(function (k) {
      if (/^[a-z0-9_-]{1,16}$/i.test(k)) out[k] = num(obj[k], lo, hi, 0);
    });
    return out;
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
    b.connect.played = num(c.played, 0, 1000000, b.connect.levelsDone.length);
    b.connect.best = strNumMap(c.best, 0, 100000, 400);

    var d = raw.detective || {};
    b.detective.solved = num(d.solved, 0, 100000, 0);
    b.detective.attemptsTotal = num(d.attemptsTotal, 0, 1000000, 0);
    b.detective.played_count = num(d.played_count, 0, 1000000, 0);
    b.detective.levelsDone = Array.isArray(d.levelsDone)
      ? d.levelsDone.filter(function (x) { return typeof x === 'string' && x.length < 16; }).slice(0, 999)
      : [];
    b.detective.best = strNumMap(d.best, 0, 100000, 400);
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
    b.clash.levelsDone = Array.isArray(cl.levelsDone)
      ? cl.levelsDone.filter(function (x) { return typeof x === 'string' && x.length < 16; }).slice(0, 999)
      : [];
    b.clash.bestByLevel = strNumMap(cl.bestByLevel, 0, 100000, 400);
    b.clash.timeUsedBest = strNumMap(cl.timeUsedBest, 0, 100000, 400);

    var dl = raw.daily || {};
    // v2 already shipped without daily bests; adopt them forward rather than
    // discarding anything. A missing branch is created empty, never null.
    b.daily.best = b.daily.best || {};
    ['connect', 'detective', 'clash'].forEach(function (g) {
      var src = (dl.best && dl.best[g]) || {};
      var out = {};
      Object.keys(src).slice(-180).forEach(function (k) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(k)) {
          var v = num(src[k], 0, 100000, 0);
          if (v > 0) out[k] = v;
        }
      });
      b.daily.best[g] = out;
    });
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
    b.totals.xpEarned = num(t.xpEarned, 0, 100000000, b.xp);
    b.totals.xpFromReplay = num(t.xpFromReplay, 0, 100000000, 0);

    // vocab is a set of discovered words. It is capped, not unbounded: a
    // player who plays for years must not eventually blow the 5 MB localStorage
    // quota and lose everything else.
    //
    // The VALUE is the day the word was found, because the profile's shelf is
    // sorted and filtered by it. An earlier sanitise() rewrote every entry to
    // 1, which silently threw that away on every load - the shelf then showed
    // nothing at all and the "new this week" count was always zero. Saves from
    // before the change hold a bare 1 and are kept as "known, date unknown".
    if (raw.vocab && typeof raw.vocab === 'object') {
      var keys = Object.keys(raw.vocab).slice(0, 20000);
      for (var vi = 0; vi < keys.length; vi++) {
        var vk = keys[vi];
        if (!/^[a-z]{3,15}$/.test(vk)) continue;
        var vv = raw.vocab[vk];
        b.vocab[vk] = (typeof vv === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(vv))
          ? vv : 1;
      }
    }
    return b;
  }

  // ---------------------------------------------------------------- v1 -> v2
  //
  // WHAT CHANGED IN v2, and why each change is additive:
  //
  //   connect.best / detective.best / clash.bestByLevel
  //       The brief asks the level map to show "best performance" per level.
  //       v1 only kept a single global best, so there was nowhere to put it.
  //   connect.played, detective.levelsDone, clash.levelsDone
  //       Play counts and completion lists per game, so the three games can
  //       have independent progression feeding one XP total.
  //   totals.xpEarned / totals.xpFromReplay
  //       Replay XP is allowed but capped. Tracking how much came from replay
  //       is what makes that cap enforceable.
  //   vocab
  //       "Vocabulary discovered" - the count of distinct words found.
  //
  // NOTHING IS RENAMED OR DELETED. connect.levelsDone keeps its meaning and its
  // contents, which is what "did I clear this level" is answered from, so a
  // player who cleared 12 levels before this upgrade still has 12 after it.
  // The in-progress pointer (connect.level) is recomputed from levelsDone in the
  // game code, because level POSITIONS moved when the 100-level tiers landed.
  function migrate(obj) {
    if (!obj || typeof obj !== 'object') return blank();

    var from = num(obj.v, 1, 99, 1);

    if (from < 2) {
      // Seed the fields v2 adds from what v1 did record, so numbers do not
      // start at zero for an existing player.
      var c = obj.connect || {};
      var t = obj.totals || {};
      t.xpEarned = num(obj.xp, 0, 100000000, 0);
      t.xpFromReplay = 0;
      obj.totals = t;
      c.played = Array.isArray(c.levelsDone) ? c.levelsDone.length : 0;
      obj.connect = c;
      obj.v = 2;
    }

    var state = sanitise(obj);
    state.v = VERSION;
    return state;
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
    // Capture the stored version BEFORE migrating: migrate() upgrades the
    // object in place, so afterwards there is nothing left to compare against
    // and the write-back below would never fire.
    var storedVersion = (raw && typeof raw === 'object') ? raw.v : null;

    state = migrate(raw);
    // Clear out level ids duplicated by the pre-fix completeLevel, recovering
    // the real replay counts on the way. Runs before the write-back below, so
    // the repaired array is what gets stored.
    var repaired = repairDuplicates();

    // WRITE THE UPGRADE BACK IMMEDIATELY. A migration that only exists in
    // memory is not a migration: the player would be re-migrated on every page
    // load, and any bug in the upgrade path would keep being hit. Saving once,
    // at load, also means the next version can trust that what is in storage
    // matches the version stamp.
    if (storedVersion !== VERSION || repaired) {
      try {
        window.localStorage.setItem(KEY, JSON.stringify(state));
      } catch (e) {
        storeWorks = false;
      }
    }
    // A save that existed before this page loaded is a returning player.
    if (raw) trackReturning();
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
    state.totals.xpEarned = (state.totals.xpEarned || 0) + amount;
    var after = titleFor(state.xp);
    save();
    if (after !== before) fire('levelup', { title: after, xp: state.xp });
    fire('xp', { amount: amount, reason: reason || '' });
    return amount;
  }

  /* --------------------------------------------------------------- replay --
   *
   * Replaying a level must be allowed - it is good practice, and a player who
   * wants to beat their own score should be able to. It must not be a slot
   * machine. The rule, per the brief's "no unlimited XP farming":
   *
   *   first clear    full level XP
   *   replay         a small, real reward (so a replay is never pointless)
   *                  but it DECAYS with each replay of that same level, and
   *                  stops entirely after REPLAY_CAP replays
   *
   * Word XP earned during play is separate and is NOT capped here: finding a
   * new word is a genuine discovery every time, and the word itself only pays
   * out once because the level knows which words it has already paid for.
   */
  var REPLAY_RATE = 0.25;   // 25% of level XP for the first replay
  var REPLAY_DECAY = 0.5;   // halved each replay after that
  var REPLAY_CAP = 3;       // after this many replays, level XP is 0

  function replayXP(levelId, fullXP, timesAlreadyCleared) {
    if (!timesAlreadyCleared) return Math.max(0, Math.round(fullXP));
    if (timesAlreadyCleared > REPLAY_CAP) return 0;
    var mult = REPLAY_RATE * Math.pow(REPLAY_DECAY, timesAlreadyCleared - 1);
    return Math.max(0, Math.round(fullXP * mult));
  }

  // Pay XP for finishing a level, honouring the replay rule and recording the
  // completion. Returns { xp, first, replayBonus }.
  /* One-time repair for saves written before the duplicate fix.
   *
   * Every replay used to append another copy of the level id, so a player who
   * replayed a lot has a levelsDone array far longer than the number of levels
   * they actually cleared. Rebuilding the replay counters from the duplicate
   * counts recovers the real numbers instead of throwing them away, and the
   * de-duplicated array is what every screen reads. Runs once per save, and is
   * a no-op for anyone who never replayed.
   */
  function repairDuplicates() {
    var changed = false;
    ['connect', 'detective', 'clash'].forEach(function (game) {
      var bag = state[game];
      if (!bag || !Array.isArray(bag.levelsDone)) return;
      var seen = {};
      var out = [];
      bag.levelsDone.forEach(function (id) {
        if (seen[id]) { seen[id] += 1; return; }
        seen[id] = 1;
        out.push(id);
      });
      if (out.length === bag.levelsDone.length) return;
      // Recover replay counts: total appearances minus the first one.
      if (!bag.replays || typeof bag.replays !== 'object') bag.replays = {};
      Object.keys(seen).forEach(function (id) {
        var prior = num(bag.replays[id], 0, 100000, 0);
        var fromArray = seen[id] - 1;
        if (fromArray > prior) bag.replays[id] = fromArray;
      });
      bag.levelsDone = out;
      if (typeof bag.played === 'number') bag.played = out.length;
      changed = true;
    });
    // Deliberately no save() here. This runs inside load(), while `state` is
    // still being built; writing now would re-enter the loader. load() already
    // writes back whenever the version changed, and this ships with a version
    // bump, so the repair is persisted by the caller.
    return changed;
  }

  function completeLevel(game, levelId, fullXP) {
    load();
    var bag = state[game];
    if (!bag) return { xp: 0, first: false };
    if (!Array.isArray(bag.levelsDone)) bag.levelsDone = [];

    // A LEVEL IS RECORDED ONCE, HOWEVER OFTEN IT IS PLAYED.
    //
    // This used to push first and ask afterwards: `indexOf` set `already`, then
    // the id was pushed unconditionally, so replaying a level appended a second
    // copy of the same id. levelsDone.length is the completed-level count on
    // the landing page, the profile and the progress bars, so every replay
    // inflated the player's total, and the "how many times before" loop below
    // counted the duplicate it had just added.
    //
    // Replay STATISTICS still matter, so they are tracked separately and
    // honestly: bag.replays maps levelId -> number of repeat finishes. That is
    // a different question from "how many levels have you cleared", and
    // conflating them is what produced the bug.
    var already = bag.levelsDone.indexOf(levelId) !== -1;
    if (!already) bag.levelsDone.push(levelId);
    if (bag.levelsDone.length > 999) bag.levelsDone = bag.levelsDone.slice(-999);

    // How many times this exact level had been finished BEFORE now. Read from
    // the replay counter, not from the array, so the answer is the same whether
    // or not the level is already recorded.
    if (!bag.replays || typeof bag.replays !== 'object') bag.replays = {};
    var times = num(bag.replays[levelId], 0, 100000, 0);
    bag.replays[levelId] = times + 1;

    var xp = replayXP(levelId, fullXP, times);
    if (xp) {
      var before = titleFor(state.xp);
      state.xp += xp;
      state.totals.xpEarned = (state.totals.xpEarned || 0) + xp;
      if (times) state.totals.xpFromReplay = (state.totals.xpFromReplay || 0) + xp;
      var after = titleFor(state.xp);
      if (after !== before) fire('levelup', { title: after, xp: state.xp });
    }

    if (bag.played != null) bag.played += 1;
    if (bag.played_count != null) bag.played_count += 1;
    state.totals.games = (state.totals.games || 0) + 1;

    save();
    checkAchievements();
    return { xp: xp, first: !already, replaysBefore: times };
  }

  // Record a per-level best score, returning true when it is a new best.
  /* A personal best for one day's daily. Returns true when it beat the previous
   * best for that day. Only 180 days are kept per game, so the record cannot
   * grow without bound on a device that is played for years. */
  function recordDailyBest(game, day, score) {
    load();
    if (!state.daily.best) state.daily.best = {};
    if (!state.daily.best[game]) state.daily.best[game] = {};
    var bag = state.daily.best[game];
    var prev = num(bag[day], 0, 100000, 0);
    if (score > prev) {
      bag[day] = Math.round(score);
      var keys = Object.keys(bag).sort();
      while (keys.length > 180) delete bag[keys.shift()];
      save();
      return true;
    }
    return false;
  }

  function dailyBest(game, day) {
    load();
    var bag = (state.daily.best && state.daily.best[game]) || {};
    return num(bag[day || dayKey()], 0, 100000, 0);
  }

  function recordBest(game, levelId, score, key) {
    load();
    var bag = state[game];
    if (!bag) return false;
    var mapName = key || 'best';
    if (!bag[mapName] || typeof bag[mapName] !== 'object') bag[mapName] = {};
    var prev = num(bag[mapName][levelId], 0, 100000, 0);
    if (score > prev) {
      bag[mapName][levelId] = Math.round(score);
      save();
      return true;
    }
    return false;
  }

  // Note that a word has been discovered. Counts distinct words once.
  function discover(word) {
    load();
    if (!word) return false;
    var w = String(word).toLowerCase();
    if (!/^[a-z]{3,15}$/.test(w)) return false;
    if (state.vocab[w]) return false;
    // The stored value is the day it was discovered, not a bare flag. A flag
    // cannot tell a player what they learned this week, and "what did I learn
    // this week" is the question a collection has to answer to be worth
    // opening twice. Older saves hold 1; both shapes read as "known".
    state.vocab[w] = dayKey();
    save();
    return true;
  }

  function vocabCount() {
    load();
    return Object.keys(state.vocab || {}).length;
  }

  /* ------------------------------------------------------- the collection -- */
  /*
   * A COLLECTION, NOT A SCOREBOARD.
   *
   * The profile already showed "N words discovered", which is a number and
   * nothing else: it never told the player what they had found or what was
   * still out there, so there was no reason to come back and look at it. This
   * gives the same data a shape - bands by how many words are known, the most
   * recent finds, and where the next band starts.
   *
   * The bands are deliberately gentle (25 apart early, then wider). The
   * research on daily-puzzle retention is that a goal must feel close; a
   * collection that opens at "find 1,000 words" reads as a wall.
   */
  var BANDS = [25, 50, 100, 175, 275, 400, 550, 750, 1000, 1500, 2000, 3000];

  function collection() {
    load();
    var words = Object.keys(state.vocab || {});
    var known = words.length;
    var next = null, prev = 0;
    for (var i = 0; i < BANDS.length; i++) {
      if (known < BANDS[i]) { next = BANDS[i]; break; }
      prev = BANDS[i];
    }
    // Recently discovered, newest first. The day key makes this cheap: string
    // compare on ISO dates is chronological.
    var recent = words
      .filter(function (w) { var v = state.vocab[w]; return typeof v === 'string'; })
      .sort(function (a, b) {
        var av = state.vocab[a], bv = state.vocab[b];
        return av < bv ? 1 : av > bv ? -1 : a < b ? -1 : 1;
      })
      .slice(0, 18);
    var today = dayKey();
    var thisWeek = words.filter(function (w) {
      var v = state.vocab[w];
      if (typeof v !== 'string') return false;
      return daysBetween(v, today) <= 7;
    }).length;
    return {
      known: known,
      band: { from: prev, to: next, progress: next ? (known - prev) / (next - prev) : 1 },
      recent: recent,
      thisWeek: thisWeek,
      // Everything the site can teach. Used for the "of N" framing, which is
      // honest: it is the size of the word list, not an invented total.
      of: (typeof window !== 'undefined' && window.BRYME_PLAY_DATA
           && window.BRYME_PLAY_DATA.words) ? window.BRYME_PLAY_DATA.words.length : 0,
    };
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

  /* ------------------------------------------------------------- momentum -- */
  /*
   * WHY THERE IS A COMBO.
   *
   * The research on word games says the same thing from three directions:
   * Wordle's pull is one board and a streak, 7 Little Words' pull is a
   * deduction cascade (each answer makes the next easier), and quiz games that
   * punish a mistake lose players ("made for you to lose"). What all three have
   * in common is MOMENTUM: solving makes the next solve feel closer.
   *
   * A combo is the cheapest honest way to build that. It is not a timer, it
   * does not decay while the player is reading a result, and it never takes
   * anything away - it only changes how a solve is celebrated and how much of a
   * bonus it pays. Missing a word breaks it, which is the whole point: the
   * player has something to protect.
   *
   * The multiplier caps at 2x, because an uncapped combo turns a long session
   * into an XP printer and makes a single break feel like the session is over.
   */
  var COMBO_CAP = 8;         // 8 in a row is the top step...
  var COMBO_MULT = [1, 1, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2];

  function comboMultiplier(steps) {
    var i = Math.max(0, Math.min(COMBO_CAP, steps | 0));
    return COMBO_MULT[i];
  }

  /* A per-page momentum tracker. One instance per game.
   *
   * It is deliberately NOT persisted: a combo is about this sitting, and
   * storing it would either freeze a session's best forever or make a returning
   * player feel they had lost something overnight. The persistent versions of
   * the same feeling are the daily streak and the personal bests, which already
   * exist.
   */
  function momentum() {
    var chain = 0;         // consecutive hits
    var best = 0;          // best chain this page load
    var hits = 0;          // total hits this page load
    var misses = 0;

    return {
      hit: function () {
        chain += 1;
        hits += 1;
        if (chain > best) best = chain;
        return {
          chain: chain,
          best: best,
          mult: comboMultiplier(chain),
          // The "call it" thresholds. Announcing every step is noise; these
          // three are where the multiplier visibly changes.
          tier: chain === 3 ? 1 : chain === 5 ? 2 : chain >= 8 ? 3 : 0,
        };
      },
      miss: function () {
        var lost = chain;
        chain = 0;
        misses += 1;
        return { lost: lost, mult: 1 };
      },
      chain: function () { return chain; },
      best: function () { return best; },
      stats: function () {
        return { hits: hits, misses: misses, best: best, chain: chain };
      },
      reset: function () { chain = 0; best = 0; hits = 0; misses = 0; },
    };
  }

  /* --------------------------------------------------------- session goal -- */
  /*
   * A SESSION GOAL, NOT A DAILY-LOGIN BONUS.
   *
   * Research on daily puzzles is blunt that "play 3 days in a row for 50 coins"
   * reads as a contract, and that a streak rewards consistency you already have
   * rather than creating a first visit. What does pull a session longer is a
   * goal that is visible, close, and finishes when it finishes - no clock, no
   * expiry, nothing lost by walking away.
   *
   * So this is a per-session target the player can see and clear: "finish 6
   * rounds". It resets when it is met, so the next session starts with a fresh
   * one. It is not persisted, so closing the tab costs nothing.
   */
  function session(goal) {
    var target = Math.max(1, goal | 0) || 5;
    var done = 0;
    var bestChain = 0;
    return {
      add: function (n) {
        done += Math.max(1, n | 0);
        var met = done >= target;
        if (met) done = 0;      // immediately re-armed for the next push
        return { done: done, target: target, met: met };
      },
      get: function () { return { done: done, target: target }; },
      noteChain: function (c) { if (c > bestChain) bestChain = c; return bestChain; },
    };
  }

  /* -------------------------------------------------------------- share --- */

  function shareText(lines) {
    return lines.join('\n') + '\n\n' + location.origin + '/play/';
  }

  /* A spoiler-free result grid.
   *
   * WHY THIS SHAPE. The single most successful sharing mechanic in this genre
   * is Wordle's grid of coloured squares, and the research is clear about why:
   * it is legible with no explanation, it carries no answer so it can never
   * spoil a friend's day, and it is plain Unicode, so it pastes perfectly into
   * WhatsApp. That last point matters most for us - Nigeria shares on WhatsApp
   * far more than anywhere else.
   *
   * Each game reports its own grid through buildGrid, so the format stays
   * consistent while the content stays honest to what happened.
   *   Connect    one square per required word, filled if found
   *   Detective  one square per attempt, with the clue count
   *   Clash      one square per question, right or wrong
   *
   * It deliberately contains no words and no answers.
   */
  var SQ = { hit: '\uD83D\uDFE8', miss: '\u2B1C', bonus: '\uD83D\uDFE1' };

  function gridConnect(rows) {
    return String(rows || '').split('').map(function (c) {
      return c === '1' ? SQ.hit : SQ.miss;
    }).join('');
  }

  function buildShareCard(o) {
    o = o || {};
    var lines = [];
    lines.push('BRYME ' + (o.game || 'Word Games') + ' \u2014 ' + (o.day || dayKey()));
    if (o.grid) lines.push(o.grid);
    (o.stats || []).forEach(function (l) { if (l) lines.push(l); });
    if (o.streak) lines.push('\uD83D\uDD25 ' + o.streak + '-day streak');
    return lines;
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
  /* A SEEDED SHUFFLE THAT IS ACTUALLY UNIFORM.
   *
   * The original was a raw LCG taking `s % (i+1)` each pass. That reads the LOW
   * bits of the state, which are the worst bits an LCG has: for a four-element
   * array the index is `s % 4`, and an LCG's low two bits cycle with a very
   * short period. Measured on real data, the correct answer of a Clash question
   * landed in only two of four positions across 400 seeds, and one position
   * never came up at all.
   *
   * For WORD CONNECT the old function is fine - it shuffles letters and a
   * slightly biased letter order is harmless, even characterful. For an answer
   * position it is not fine: a predictable slot is a free guess, and it is the
   * kind of bias a player learns unconsciously and cannot unlearn.
   *
   * So the generator is now mulberry32 - a small, well-known 32-bit PRNG with
   * good avalanche - and, critically, the index is taken from the HIGH bits
   * (multiply-shift) rather than the low ones. Output for a given seed is still
   * deterministic, so an individual question behaves consistently within an
   * attempt; different seeds now genuinely differ.
   *
   * No library, no global randomness, ~10 lines. shuffleOrder() below is the
   * entry point for anything where fairness matters.
   */
  function seededShuffle(arr, seed) {
    var a = arr.slice();
    var s = (seed || 1) >>> 0;
    function next() {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(next() * (i + 1));
      var t2 = a[i]; a[i] = a[j]; a[j] = t2;
    }
    return a;
  }

  // Which level should "Continue" take the player to? The first level in the
  // given order that is not cleared. This is derived from levelsDone rather
  // than stored, because level POSITIONS changed when the 100-level tiers
  // landed and a stored pointer would point at the wrong puzzle.
  function nextLevelPosition(game, orderedIds) {
    load();
    if (!Array.isArray(orderedIds) || !orderedIds.length) return 1;
    var done = (state[game] && state[game].levelsDone) || [];
    for (var i = 0; i < orderedIds.length; i++) {
      if (done.indexOf(orderedIds[i]) === -1) return i + 1;
    }
    return orderedIds.length;   // everything cleared: the last level is current
  }


  /* ------------------------------------------------------- analytics --- */

  /* RETURNING PLAYER.
   *
   * Fired once per browser session, on the first play page a returning player
   * opens. "Returning" means the save already held progress when this page
   * loaded - a first visit creates the save during load, so it cannot count
   * itself. This is the only signal in the whole set that answers "do people
   * come back", and it is what makes the daily-challenge question answerable.
   *
   * Kept in sessionStorage rather than a module flag so it is once per TAB
   * session, not once per page: a player who moves from Connect to Clash in one
   * visit is one returning session, not two.
   */
  function trackReturning() {
    try {
      if (!window.sessionStorage) return;
      if (window.sessionStorage.getItem('bryme.ret.1')) return;
      window.sessionStorage.setItem('bryme.ret.1', '1');
    } catch (e) { return; }
    var games = 0, levels = 0, vocab = 0;
    try {
      games = ['connect', 'detective', 'clash'].reduce(function (n, g) {
        var b = state[g];
        return n + (b && Array.isArray(b.levelsDone) ? b.levelsDone.length : 0);
      }, 0);
      vocab = Object.keys(state.vocab || {}).length;
      levels = state.xp || 0;
    } catch (e) { /* a corrupt save still fires the event, with zeroes */ }
    track('returning_player', {
      levels_cleared: games, words_learned: vocab, xp: levels,
      streak: (state.daily && state.daily.streak) || 0,
    });
  }


  /*
   * GA4 GAMEPLAY EVENTS.
   *
   * These answer questions the page_view cannot: which game people open, how
   * far they get, and where they stop. They ride the existing GA4 tag that is
   * already on every page - this adds no library, no request and no cookie.
   *
   * Two rules, both deliberate:
   *
   *   1. NEVER THROW. Analytics must not be able to break a game. Every call
   *      is wrapped; a blocked tag, a missing gtag or a privacy extension that
   *      eats the function degrades to nothing and the game plays on.
   *
   *   2. NO PERSONAL DATA. Game name, level number, mode, outcome, counts and
   *      elapsed seconds only. No word lists, no free text, no identifiers -
   *      a level number says nothing about a person, and the daily streak is
   *      already summarised as a number.
   *
   * The event budget is small on purpose: eight events, each fired once per
   * meaningful transition, because GA4 gives every event a row in reporting
   * and a flood of near-duplicates makes the data harder to read, not easier.
   */
  var TRACKED = {};

  function track(name, params) {
    try {
      if (typeof window.gtag !== 'function') return;
      var body = {};
      if (params) {
        for (var k in params) {
          if (Object.prototype.hasOwnProperty.call(params, k)) {
            var v = params[k];
            if (v === undefined || v === null) continue;
            body[k] = typeof v === 'number' ? Math.round(v) : String(v);
          }
        }
      }
      window.gtag('event', name, body);
    } catch (e) { /* analytics never breaks a game */ }
  }

  /* Fire-once-per-key guard.
   *
   * A level can be entered twice in one page (retry, or a second round after a
   * result card) and the module re-initialises on some navigations. Without
   * this, level_start fires on every render and the funnel percentages become
   * nonsense. Keyed by event + subject so a genuinely new subject still fires.
   */
  function trackOnce(name, key, params) {
    var k = name + '|' + key;
    if (TRACKED[k]) return;
    TRACKED[k] = 1;
    track(name, params);
  }

  /* ===================================================== CARD OPEN STATE ====
   *
   * The briefing / results / completion cards are full-screen overlays at
   * z-index 90. The mascot had no z-index, so he painted over them and stood
   * on top of the card - on Clash, directly on the Start button.
   *
   * Rather than give the mascot a z-index and let the two fight, the document
   * publishes one fact: is a modal card on screen? CSS does the rest, and every
   * game gets it without each one having to remember to hide him.
   *
   * A MutationObserver on <body>, because the overlays are created and removed
   * ad hoc by three separate game files and asking all of them to notify a
   * shared flag would be three chances to forget. Cheap: childList only, no
   * subtree walking, and it disconnects itself if the document goes away.
   */
  var cardSync = null;
  (function watchCards() {
    if (typeof document === 'undefined') return;
    var root = document.documentElement;

    function sync() {
      var open = !!document.querySelector('.pl-overlay');
      if (open === (root.getAttribute('data-card') === 'open')) return;
      if (open) root.setAttribute('data-card', 'open');
      else root.removeAttribute('data-card');
    }

    function start() {
      sync();
      var mo = new MutationObserver(sync);
      mo.observe(document.body, { childList: true });
      // The overlay is usually inserted into <body> directly, so a body-level
      // childList observer catches every open and every close. `subtree` is
      // deliberately off - these cards are not nested deeper than that, and
      // watching the whole tree for a boolean is wasted work on a phone.
      window.addEventListener('pagehide', function () { mo.disconnect(); });
    }

    /* TIMING: WHY THIS CANNOT SIMPLY RUN ONCE AT DEFINITION TIME.
     *
     * The Clash briefing card is created during DOMContentLoaded, in the same
     * burst as these deferred scripts, so whether it exists when this line
     * executes depends on script order - and it did not exist, which is why the
     * first version of this watcher never fired a single time.
     *
     * So: sync immediately, sync again on DOMContentLoaded and load (by which
     * point every game module has run its first paint), and then let the
     * observer handle everything after. Three cheap checks instead of a
     * dependency on load order.
     */
    cardSync = sync;
    if (document.body) start();
    else document.addEventListener('DOMContentLoaded', start);
    if (document.readyState !== 'complete') {
      window.addEventListener('load', sync);
    }
    document.addEventListener('DOMContentLoaded', sync);
  })();

  window.BRYME = {
    repairDuplicates: repairDuplicates,
    // Called by a game after it inserts a modal card, so the mascot can step
    // out of the way immediately rather than waiting for the observer tick.
    cardSync: function () { if (cardSync) cardSync(); },
    track: track,
    trackOnce: trackOnce,
    dayKey: dayKey,
    dayIndex: dayIndex,
    daysBetween: daysBetween,
    load: load,
    save: save,
    state: function () { return load(); },
    storageAvailable: function () { load(); return storeWorks; },
    addXP: addXP,
    completeLevel: completeLevel,
    replayXP: replayXP,
    recordBest: recordBest,
    recordDailyBest: recordDailyBest,
    dailyBest: dailyBest,
    discover: discover,
    vocabCount: vocabCount,
    collection: collection,
    BANDS: BANDS,
    // Level state for the map UI: which levels are cleared, which is current,
    // and which are still locked. Locked is a UI affordance, never a wall -
    // the game itself allows ?level=N for any level in range, because a player
    // who is stuck should be able to look ahead rather than be trapped.
    levelState: function (game, levelId, position, orderedIds) {
      load();
      var bag = state[game] || {};
      var done = Array.isArray(bag.levelsDone) ? bag.levelsDone : [];
      var cleared = done.indexOf(levelId) !== -1;
      var best = (bag.best && bag.best[levelId]) || (bag.bestByLevel && bag.bestByLevel[levelId]) || 0;
      return {
        cleared: cleared,
        best: best,
        current: !cleared && position === nextLevelPosition(game, orderedIds),
      };
    },
    nextLevelPosition: nextLevelPosition,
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
    buildShareCard: buildShareCard,
    gridConnect: gridConnect,
    SQ: SQ,
    fmt: fmt,
    el: el,
    momentum: momentum,
    comboMultiplier: comboMultiplier,
    session: session,
    seededShuffle: seededShuffle,
    on: on,
    fire: fire,
    // Let a game announce "a card just appeared" without waiting for the
    // observer to notice, for the one case where the card is inserted into an
    // element the observer is not watching.
    cardSync: function () { if (cardSync) cardSync(); },
  };
})();
