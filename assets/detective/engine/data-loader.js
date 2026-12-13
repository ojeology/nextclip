/* Mechanics data, fetched when a mechanic first needs it.
 *
 * The question bank, the connect sets and the dictionary are ~300KB together.
 * They are not needed to render the landing, the briefing, the suspect list or
 * an interview - only to run a gate. Inlining them put a quarter-megabyte in
 * front of the hero on a 3G connection for no benefit at all.
 *
 * ONE fetch per file, shared by every caller. Two gates opening in the same
 * session ask the same promise; the browser's own cache does the rest on a
 * second visit.
 */
(function (root) {
  'use strict';

  var cache = {};

  function get(url, key) {
    if (cache[key]) return cache[key];
    cache[key] = fetch(url, { credentials: 'same-origin' })
      .then(function (r) {
        if (!r.ok) throw new Error(url + ' -> HTTP ' + r.status);
        return r.json();
      })
      .catch(function (err) {
        /* A failed fetch must not poison the cache: a player who retries after
         * a dropped connection should get a real attempt, not the stored
         * rejection. */
        delete cache[key];
        throw err;
      });
    return cache[key];
  }

  var api = {
    bank: function () {
      return get('/play/detective/vocab-bank.json', 'bank').then(function (d) {
        root.BRYME_CLASH_BANK = d;
        return d;
      });
    },
    connectSets: function () {
      return get('/play/detective/connect-sets.json', 'connect').then(function (d) {
        root.BRYME_CONNECT_LEVELS = d;
        return d;
      });
    },
    words: function () {
      return get('/play/detective/words.json', 'words').then(function (d) {
        root.BRYME_WORDS = d;
        return d;
      });
    },
    /* Everything a gate might need, in parallel. */
    forGate: function (type) {
      var jobs = [];
      if (type === 'connect') {
        jobs.push(api.connectSets(), api.words());
      } else {
        jobs.push(api.bank());
      }
      return Promise.all(jobs);
    },
    /* A connect level for this round. One set is chosen per gate so the player
     * cannot see two sets and pick the easier one, and a retry is guaranteed a
     * different set by the caller passing recentIds. */
    pickConnectLevel: function (round, recentIds) {
      return api.connectSets().then(function (levels) {
        var recent = {};
        (recentIds || []).forEach(function (id) { recent[id] = 1; });
        /* Second interviews take a harder tier than first ones, so the gate
         * escalates with the round without changing the mechanic. */
        var wantTier = round === 2 ? 'Advanced' : 'Intermediate';
        var pool = levels.filter(function (l) {
          return l && Array.isArray(l.letters) && Array.isArray(l.answers) && l.answers.length;
        });
        var tiered = pool.filter(function (l) { return l.tier === wantTier; });
        if (tiered.length) pool = tiered;
        var fresh = pool.filter(function (l) { return !recent[l.id]; });
        var from = fresh.length ? fresh : pool;
        if (!from.length) return null;
        return from[Math.floor(Math.random() * from.length)];
      });
    }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BRYMEData = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
